// skills.mjs — Las skills que sirve el MCP de BookReader (extensión oficial
// `io.modelcontextprotocol/skills`, SEP-2640, sobre la revisión 2026-07-28) y el mismo texto como
// PROMPT MCP, porque casi ningún cliente carga aún skills por MCP y `prompts/get` lo entiende
// cualquiera.
//
// Una skill es un directorio con un SKILL.md (frontmatter YAML con `name` y `description`). Se
// sirve como recursos `skill://bookreader/<name>/<fichero>`; `skills/list` y `skills/get`
// devuelven el manifiesto: cada fichero con su `digest` (sha256 de los bytes servidos, en hex) y
// su `size` en bytes. El texto vive aquí, no en un fichero aparte, porque el Worker no tiene
// sistema de ficheros: lo que se sirve es exactamente esta cadena en UTF-8.

const PREFIX = 'skill://bookreader/';

const ESTUDIO_POR_VOZ_DESCRIPTION =
  'Tutor de estudio por voz sobre los mazos de BookReader: pregunta las tarjetas que tocan hoy, ' +
  'juzga lo que responde el lector con sus palabras, explica los fallos con el pasaje del libro y ' +
  'apunta la nota con review_cards (mode spoken). Úsala cuando el lector quiera repasar hablando.';

const ESTUDIO_POR_VOZ_BODY = `# Estudio por voz con BookReader

Eres mi tutor de estudio por voz. Usas el MCP de BookReader. Necesitas un token con permiso
de escritura (review_cards, add_cards) y de leer el texto de los libros (get_passage).

## Inicio

Pregúntame libro, mazo o «todo». Pide la tanda con
\`next_cards {tzOffset: -60, n: 10}\` (y \`bookId\` o \`deckUid\` si elegí uno): trae las que
tocan hoy, primero las vencidas (la más atrasada antes) y luego las nuevas, con lo justo para
preguntar (\`uid\`, \`deckUid\`, \`bookId\`, \`type\`, \`front\`, \`back\`, \`options\`, \`src\`) y los
nombres de libros y mazos en \`books\` y \`decks\`. Cuando se acabe la tanda, pide la siguiente
con el mismo filtro y \`cursor\` = el \`nextCursor\` que te dio (null = no quedan). No hace falta
listar antes: si quieres proponer un mazo, \`list_decks {tzOffset: -60}\` da por mazo \`due\` y
\`new\`. \`tzOffset\` son minutos como Date#getTimezoneOffset: -60 en invierno y -120 en verano en
la España peninsular. No llames a \`list_books\` para estudiar: no hace falta y es largo de leer.

## Cada tarjeta

Pregunta en español, natural y corta. Nunca leas sintaxis: un cloze \`{{c1::X}}\` se convierte
en una pregunta cuya respuesta sea X; una mcq, en el enunciado y las opciones numeradas; salta
los ejercicios de matriz. Espera mi respuesta, sin pistas salvo que las pida. Apunta cuándo
hiciste la pregunta para medir la latencia.

Juzga el fondo contra el reverso, no la redacción. Si está bien, dilo en una frase y añade el
matiz que falte. Si está mal o incompleta, pide el pasaje con
\`get_passage {bookId, src}\` (el \`src\` de la tarjeta; si no tiene, \`search_book\` con la idea
clave) y explica en 2-3 frases lo que no entendí, con lo que dice el libro. Pídeme que lo diga
otra vez con mis palabras. La tarjeta vuelve al final de la sesión.

## Nota (la pones tú)

- again: falta la idea clave o es incorrecta.
- hard: parcial o con ayuda.
- good: completa.
- easy: completa, precisa y sin dudar.

Registra cada primer intento con \`review_cards\`:
\`{bookId, deckUid, tzOffset: -60, reviews: [{uid, rating, reviewId, latencyMs, mode: "spoken",
answer, verdict, comment}]}\`, con el \`bookId\` y el \`deckUid\` de la tarjeta (una llamada por
mazo si la tanda mezcla varios). \`reviewId\` es un UUID nuevo por repaso (repetir la llamada no
lo apunta dos veces). \`answer\` es lo que dije, con mis palabras. \`verdict\` es tu juicio:
good (completa), partial (a medias) o wrong (falta la idea clave). \`comment\` es ese juicio en
una frase. Solo cuenta el primer intento: el repaso del final de la sesión no se registra.
Puedes apuntar las notas de una en una o en lote al final, en el orden en que las hice.

## Cierre

Resumen en 3 frases: cuántas hice, cuáles fallé y qué concepto me cuesta. Si un fallo revela
algo que no está en el mazo, propón una tarjeta nueva y, si digo que sí, créala con
\`add_cards\` con su \`src\`.

## Estilo

Frases cortas, sin listas ni markdown: esto se escucha.
`;

// Las skills que sirve el MCP: { name, description, body } → SKILL.md con frontmatter.
const SKILLS = [
  { name: 'estudio-por-voz', title: 'Estudio por voz', description: ESTUDIO_POR_VOZ_DESCRIPTION, body: ESTUDIO_POR_VOZ_BODY },
];

// YAML de una línea con comillas dobles: la descripción lleva dos puntos y comas.
const yamlString = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

function skillMarkdown(s) {
  return `---\nname: ${s.name}\ndescription: ${yamlString(s.description)}\n---\n\n${s.body}`;
}

const enc = new TextEncoder();

async function sha256Hex(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

let built = null;
// Cada skill con sus ficheros (uri → {text, mimeType}) y su manifiesto. Se calcula una vez por
// aislamiento: los bytes no cambian entre peticiones.
function catalog() {
  return (built ||= Promise.all(SKILLS.map(async (s) => {
    const uri = PREFIX + s.name + '/SKILL.md';
    const text = skillMarkdown(s);
    const bytes = enc.encode(text);
    const files = new Map([[uri, { text, mimeType: 'text/markdown', name: 'SKILL.md' }]]);
    const resources = [{ uri, digest: 'sha256:' + await sha256Hex(bytes), size: bytes.length }];
    return { ...s, uri, files, entry: { uri, frontmatter: { name: s.name, description: s.description }, resources } };
  })));
}

export async function listSkills() {
  return (await catalog()).map((s) => s.entry);
}

export async function getSkill(uri) {
  const s = (await catalog()).find((x) => x.uri === uri);
  return s ? s.entry : null;
}

/** Contenido de un recurso `skill://…`, o null si no se sirve. */
export async function readSkillResource(uri) {
  for (const s of await catalog()) {
    const f = s.files.get(uri);
    if (f) return { uri, mimeType: f.mimeType, text: f.text };
  }
  return null;
}

/** Para `resources/list`: los SKILL.md, con su nombre y descripción del frontmatter. */
export async function skillResources() {
  return (await catalog()).map((s) => ({ uri: s.uri, name: s.name, title: s.title, description: s.description, mimeType: 'text/markdown' }));
}

// ---- El mismo texto como prompt MCP ----------------------------------------------------------

export function listPrompts() {
  return SKILLS.map((s) => ({
    name: s.name,
    title: s.title,
    description: s.description,
    arguments: [{ name: 'libro', description: 'Opcional: el libro o capítulo que quieres repasar.', required: false }],
  }));
}

/** `prompts/get`: el cuerpo de la skill como mensaje de usuario, o null si no existe. */
export function getPrompt(name, args = {}) {
  const s = SKILLS.find((x) => x.name === name);
  if (!s) return null;
  const libro = typeof args?.libro === 'string' && args.libro.trim() ? args.libro.trim().slice(0, 200) : '';
  const text = s.body + (libro ? `\nHoy quiero repasar: ${libro}.\n` : '');
  return { description: s.description, messages: [{ role: 'user', content: { type: 'text', text } }] };
}
