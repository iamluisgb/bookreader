// Género y popularidad de la biblioteca libre → assets/muestra/generos.json (fuente commiteada).
//
// La materia LoCC (PA, PQ, PZ…) sirve para clasificar en una biblioteca, no para que un lector
// elija qué leer: nadie busca «Literatura románica», busca novela, poesía o misterio. Este script
// recoge de cada fuente su propia etiqueta de género y la reduce a un vocabulario común (GENEROS),
// y también una señal de «destacado» para que la lista no abra en orden alfabético.
//
//   - Project Gutenberg: del CSV (`Bookshelves` «Category: …» y `Subjects`), con la LoCC de reserva.
//     Destacado: sus estanterías curadas (Classics of Literature, Best Books Ever, Harvard Classics,
//     Best Loved Spanish Literary Classics…). No hay descargas: gutendex.com (la única API con ellas)
//     dejó de contestar el 29-nov-2026 a los 60 s, y gutenberg.org da 503; el CSV sale del espejo.
//   - Standard Ebooks: sus 20 etiquetas (/subjects/<tag>) y su orden por popularidad.
//   - Elejandría: sus categorías (/categorias/…/<id>), una página por categoría con todas las fichas.
//
//   node scripts/catalogo-generos.mjs --csv ~/pg_catalog.csv.gz         todo
//   node scripts/catalogo-generos.mjs --csv … --sin-red                 solo Gutenberg desde el CSV
//   node scripts/catalogo-generos.mjs --solo se|el                      una fuente de red; el resto se conserva
//
// Después, `node scripts/catalogo-libros.mjs --sin-red` lo funde en el catálogo.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const OUT = new URL('../assets/muestra/generos.json', import.meta.url);
const UA = 'BookReader catalog builder (+https://bookreader.raiatech.com/samples/)';
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const valor = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : null);
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dec = (t) =>
  t
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

// Vocabulario común. El orden es la PRIORIDAD: una obra con varias etiquetas se queda con la
// primera que case (un «Dracula» etiquetado ficción + terror es terror; «La isla del tesoro»,
// aventura + juvenil, es aventura). Cada obra tiene un solo género para que los contadores sumen
// el total, que es el oráculo de los tests.
// El humor va detrás de la novela a propósito: Gutenberg pone «Humour» a «Emma», y una novela con
// gracia sigue siendo novela; solo es humor lo que no es otra cosa. Y el teatro va antes que la
// poesía, porque el teatro en verso («Hamlet») se busca como teatro. Historia va detrás de filosofía y
// religión porque Gutenberg usa «History - <época>» como sello de periodo, no de género (el Nuevo
// Testamento de Reina Valera lleva «History - Early Modern»).
export const GENEROS = [
  'cf',
  'mis',
  'ter',
  'ave',
  'inf',
  'tea',
  'poe',
  'mit',
  'cue',
  'nov',
  'hum',
  'bio',
  'via',
  'fil',
  'rel',
  'his',
  'ens',
  'cie',
  'soc',
  'art',
  'len',
  'lit',
];

// ── Gutenberg ───────────────────────────────────────────────────────────────────────────
// Las «Category: …» de Gutenberg (2024) son el eje más limpio; las materias LCSH cubren el resto.
const PG_CAT = [
  [/science.?fiction|fantasy/i, 'cf'],
  [/crime|thriller|mystery|detective/i, 'mis'],
  [/horror/i, 'ter'],
  [/adventure/i, 'ave'],
  [/children|young adult/i, 'inf'],
  [/mythology|legends|folklore|fairy/i, 'mit'],
  [/humou?r/i, 'hum'],
  [/poetry/i, 'poe'],
  [/plays|drama/i, 'tea'],
  [/short stories/i, 'cue'],
  [/novels|romance/i, 'nov'],
  [/biograph|memoir|autobiograph/i, 'bio'],
  [/travel/i, 'via'],
  [/history - religious/i, 'rel'], // la Biblia de Reina Valera venía como historia
  [/history|archaeology|war\b/i, 'his'],
  [/philosophy|ethics/i, 'fil'],
  [/religio|spiritual|bible/i, 'rel'],
  [/essays|letters|speeches|literature - criticism|journalism/i, 'ens'],
  [
    /science|mathematic|physics|chemistry|biology|nature|medicine|health|engineering|technology|botany|zoology|astronomy|geology|agricultur|cooking|crafts|how to/i,
    'cie',
  ],
  [
    /politic|economic|law|social|sociology|psychology|business|education|women|gender|sexuality/i,
    'soc',
  ],
  [/art\b|music|architecture|fashion|photograph/i, 'art'],
  [/language|reference|dictionar|grammar|encyclop|periodical|journals/i, 'len'],
];
const PG_SUBJ = [
  [/science fiction|fantasy fiction|fantasía/i, 'cf'],
  [/detective and mystery|mystery|crime -- fiction|policiac/i, 'mis'],
  // Solo terror declarado: «ghost stories» y «gothic» meten a «Cuento de Navidad» y a «La abadía de
  // Northanger», que no lo son.
  [/horror|vampires|werewolves/i, 'ter'],
  [/adventure stories|sea stories|aventuras/i, 'ave'],
  [/juvenile|children's|infantil/i, 'inf'],
  [/mythology|legends|folklore|fairy tales|fables|fábulas|leyendas/i, 'mit'],
  [/humor|satire|wit and humor|parodies/i, 'hum'],
  [/poetry|poems|poesía|sonnets|ballads|verse/i, 'poe'],
  [/drama|comedies|tragedies|plays|teatro|one-act/i, 'tea'],
  [/short stories|cuentos/i, 'cue'],
  [/fiction|novela|novels/i, 'nov'],
  [/biography|autobiograph|memoirs|diaries|correspondence|biografía/i, 'bio'],
  [/description and travel|voyages and travels|travel/i, 'via'],
  [/history|historia|antiquities|wars?\b/i, 'his'],
  [/philosophy|ethics|filosofía/i, 'fil'],
  [/religion|bible|theology|christian|sermons|church|catholic|mysticism/i, 'rel'],
  [/essays|ensayos|criticism|literature -- history/i, 'ens'],
  [
    /science|mathematics|physics|chemistry|biology|natural history|medicine|botany|zoology|astronomy|geology|agriculture|cookery|technology|engineering|birds|insects|animals|plants/i,
    'cie',
  ],
  [
    /politic|economics|law|social|sociology|psychology|education|women|slavery|socialism|commerce/i,
    'soc',
  ],
  [/art\b|music|architecture|painting|sculpture/i, 'art'],
  [/language|grammar|dictionar|readers|encyclopedias|periodicals/i, 'len'],
];
// Reserva por LoCC cuando ni estanterías ni materias dicen nada.
export function porLocc(c) {
  if (!c) return null;
  if (c === 'PZ') return 'nov';
  if (c === 'PN') return 'ens';
  // PB y PE son lengua; el resto de P mezcla lengua y literatura (PG = rusa, PH = finesa): literatura.
  if (c === 'PB' || c === 'PE') return 'len';
  if (c[0] === 'P') return 'lit';
  if (/^B[L-X]$/.test(c)) return 'rel';
  if (c[0] === 'B') return 'fil';
  if (c[0] === 'C' || c[0] === 'D' || c[0] === 'E' || c[0] === 'F') return 'his';
  if (c[0] === 'G') return 'via';
  if ('QRST'.includes(c[0])) return 'cie';
  if ('HJKLUV'.includes(c[0])) return 'soc';
  if ('MN'.includes(c[0])) return 'art';
  if ('AZ'.includes(c[0])) return 'len';
  return null;
}
function primero(reglas, textos) {
  let mejor = null;
  for (const t of textos) {
    for (let i = 0; i < reglas.length; i++) {
      if (reglas[i][0].test(t)) {
        const g = reglas[i][1];
        if (mejor === null || GENEROS.indexOf(g) < GENEROS.indexOf(mejor)) mejor = g;
        break;
      }
    }
  }
  return mejor;
}
export function generoPg(bookshelves, subjects, locc) {
  const cats = bookshelves
    .filter((b) => /^Category:/i.test(b))
    .map((b) => b.replace(/^Category:\s*/i, ''));
  // «Classics of Literature» y «<país> Literature» no dicen género: se ignoran.
  const utiles = cats.filter((c) => !/classics of literature|^[a-z ]+ literature$/i.test(c));
  const g1 = primero(PG_CAT, utiles);
  const g2 = primero(PG_SUBJ, subjects);
  // La categoría manda, salvo que la materia afine dentro de la ficción (una «Novel» que la materia
  // dice de detectives es misterio).
  const FIC = ['cf', 'mis', 'ter', 'ave', 'inf', 'mit'];
  if (g1 === 'nov' && g2 && FIC.includes(g2)) return g2;
  const c = ((locc || '')
    .trim()
    .toUpperCase()
    .match(/^[A-Z]{1,2}/) || [''])[0];
  return g1 || g2 || porLocc(c) || null;
}

// El CSV trae campos con saltos de línea entre comillas: se recorre respetando comillas.
function* csv(texto) {
  let fila = [],
    campo = '',
    q = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (q) {
      if (ch === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else q = false;
      } else campo += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      fila.push(campo);
      campo = '';
    } else if (ch === '\n') {
      fila.push(campo);
      yield fila;
      fila = [];
      campo = '';
    } else if (ch !== '\r') campo += ch;
  }
  if (campo || fila.length) {
    fila.push(campo);
    yield fila;
  }
}

// Destacado: cuánto señalan las estanterías curadas de Gutenberg una obra. Es una cifra pequeña y
// relativa (0 = nada), no una medida de lectura; sirve para que la vista inicial abra con «Don
// Quijote» y no con «!Tention». Los números bajos de Gutenberg son el canon que se digitalizó
// primero, y suman un poco.
const DESTACADO = [
  [/^Category: Classics of Literature$/i, 4],
  [/^Best Books Ever Listings$/i, 5],
  [/Best Loved Spanish Literary Classics/i, 5],
  [/^Harvard Classics$/i, 3],
  [/^Banned Books/i, 2],
  [/^Nobel Prizes in Literature$/i, 2],
  [/^Bestsellers, American/i, 1],
  [/^Classical Antiquity$/i, 1],
];
export function destacado(id, bookshelves) {
  let s = 0;
  for (const [re, n] of DESTACADO) if (bookshelves.some((b) => re.test(b))) s += n;
  const num = Number(id);
  if (num < 1000) s += 2;
  else if (num < 5000) s += 1;
  return s;
}

function gutenbergDesdeCsv(ruta) {
  const bruto = readFileSync(ruta);
  const texto = (ruta.endsWith('.gz') ? gunzipSync(bruto) : bruto).toString('utf8');
  const out = {};
  const dest = {};
  let cab = null;
  for (const f of csv(texto)) {
    if (!cab) {
      cab = f;
      continue;
    }
    const r = Object.fromEntries(cab.map((k, i) => [k, f[i] || '']));
    if (r.Type !== 'Text') continue;
    const estantes = r.Bookshelves.split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    const g = generoPg(
      estantes,
      r.Subjects.split(';')
        .map((s) => s.trim())
        .filter(Boolean),
      r.LoCC,
    );
    if (g) out[r['Text#']] = g;
    const d = destacado(r['Text#'], estantes);
    if (d) dest[r['Text#']] = d;
  }
  return { genero: out, dest };
}

async function html(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } });
      if (r.ok) return r.text();
      if (r.status === 404) return '';
    } catch {
      // red caída o corte: se reintenta abajo
    }
    await pausa(2000 * (i + 1));
  }
  throw new Error('no responde: ' + url);
}

// ── Standard Ebooks ─────────────────────────────────────────────────────────────────────
const SE_TAG = {
  'science-fiction': 'cf',
  fantasy: 'cf',
  mystery: 'mis',
  horror: 'ter',
  adventure: 'ave',
  childrens: 'inf',
  comedy: 'hum',
  satire: 'hum',
  poetry: 'poe',
  drama: 'tea',
  shorts: 'cue',
  fiction: 'nov',
  autobiography: 'bio',
  biography: 'bio',
  memoir: 'bio',
  travel: 'via',
  philosophy: 'fil',
  spirituality: 'rel',
  nonfiction: 'ens',
};
async function listadoSe(base) {
  const rutas = [];
  for (let n = 1, ultima = 1; n <= ultima; n++) {
    const h = await html(`${base}${base.includes('?') ? '&' : '?'}per-page=48&page=${n}`);
    for (const m of h.matchAll(/<li typeof="schema:Book" about="\/ebooks\/([^"]+)">/g))
      rutas.push(m[1]);
    ultima = Math.max(n, ...[...h.matchAll(/[?&]page=(\d+)/g)].map((x) => +x[1]));
    await pausa(1500);
  }
  return rutas;
}
async function standardEbooks() {
  const tags = {};
  for (const tag of Object.keys(SE_TAG)) {
    const rutas = await listadoSe(`https://standardebooks.org/subjects/${tag}`);
    for (const r of rutas) (tags[r] = tags[r] || []).push(SE_TAG[tag]);
    console.log(`Standard Ebooks: ${tag} ${rutas.length}`);
  }
  const genero = {};
  for (const [r, gs] of Object.entries(tags)) {
    // «fiction» es la etiqueta de casi todo: solo cuenta si no hay otra de ficción más precisa.
    genero[r] = gs.sort((a, b) => GENEROS.indexOf(a) - GENEROS.indexOf(b))[0];
  }
  const orden = await listadoSe('https://standardebooks.org/ebooks?sort=popularity');
  const rank = {};
  orden.forEach((r, i) => {
    if (!(r in rank)) rank[r] = i + 1;
  });
  console.log(
    `Standard Ebooks: ${Object.keys(genero).length} con género, ${orden.length} en el orden de popularidad`,
  );
  return { genero, rank };
}

// ── Elejandría ──────────────────────────────────────────────────────────────────────────
const EL_CAT = {
  'accion-y-aventura': 'ave',
  'ciencia-ficcion': 'cf',
  fantasia: 'cf',
  'misterio-y-novela-negra': 'mis',
  terror: 'ter',
  'infantil-y-juvenil': 'inf',
  'mitos-leyendas-y-sagas': 'mit',
  'humor-y-satira': 'hum',
  poesia: 'poe',
  teatro: 'tea',
  cuentos: 'cue',
  'novela-corta': 'nov',
  'novela-historica': 'nov',
  romantica: 'nov',
  'ficcion-literaria': 'nov',
  'ficcion-erotica': 'nov',
  'ficcion-religiosa-y-espiritual': 'rel',
  'literatura-de-viaje': 'via',
  'historia-teoria-literaria-y-critica': 'ens',
  'biografias-diarios-y-hechos-reales': 'bio',
  historia: 'his',
  filosofia: 'fil',
  religion: 'rel',
  ensayos: 'ens',
  'ciencias-tecnologia-y-medicina': 'cie',
  'informatica-internet-y-medios-digitales': 'cie',
  'ocio-y-aficiones': 'cie',
  politica: 'soc',
  derecho: 'soc',
  'economia-y-empresa': 'soc',
  'sociedad-y-ciencias-sociales': 'soc',
  psicologia: 'soc',
  'autoayuda-y-superacion-personal': 'soc',
  'arte-cine-y-fotografia': 'art',
  'lengua-linguistica-y-redaccion': 'len',
};
async function elejandria() {
  const raiz = await Promise.all(
    ['literatura-y-ficcion/13', 'no-ficcion/19'].map((p) =>
      html('https://www.elejandria.com/categorias/' + p),
    ),
  );
  const cats = new Set();
  for (const h of raiz)
    for (const m of h.matchAll(
      /href="(https:\/\/www\.elejandria\.com\/categorias\/[^/"]+\/([^/"]+)\/\d+)"/g,
    ))
      cats.add(m[1] + '|' + m[2]);
  const porId = {};
  // El título y el autor tal como los escribe la ficha («La República», «Platón»): el catálogo los
  // reconstruía desde la URL y salían sin tildes y con el autor del revés («Platon», «Dostoyevski
  // Fiodor»).
  const nombres = {};
  // Ojo: entre «Libros de» y el nombre va un espacio duro (U+00A0); `\s` lo cubre, un espacio no.
  const leerNombres = (h) => {
    for (const m of h.matchAll(
      /href="https:\/\/www\.elejandria\.com\/libro\/[^"]+\/(\d+)" class="primary-text-color" title="Libro\s+([^"]+)"[\s\S]{0,600}?title="Libros\s+de\s+([^"]+)"/g,
    )) {
      if (!nombres[m[1]]) nombres[m[1]] = [dec(m[2]).trim(), dec(m[3]).trim()];
    }
  };
  for (const c of cats) {
    const [url, slug] = c.split('|');
    const g = EL_CAT[slug];
    if (!g) {
      console.warn('categoría de Elejandría sin mapear: ' + slug);
      continue;
    }
    const h = await html(url);
    leerNombres(h);
    for (const m of h.matchAll(/href="https:\/\/www\.elejandria\.com\/libro\/[^"]+\/(\d+)"/g)) {
      const id = m[1];
      if (!porId[id] || GENEROS.indexOf(g) < GENEROS.indexOf(porId[id])) porId[id] = g;
    }
    console.log(`Elejandría: ${slug} · ${Object.keys(porId).length}`);
    await pausa(1200);
  }
  // Sus listas de lo más descargado (50 libros y 20 autores, sin paginar): es la única señal de
  // demanda en español, y la que hace que /es/muestra/ abra con «El principito» y no con un ignoto.
  const top = await html('https://www.elejandria.com/libros-mas-descargados');
  leerNombres(top);
  const rank = {};
  let i = 0;
  for (const m of top.matchAll(/href="https:\/\/www\.elejandria\.com\/libro\/[^"]+\/(\d+)"/g))
    if (!(m[1] in rank)) rank[m[1]] = ++i;
  const au = await html('https://www.elejandria.com/autores-mas-descargados');
  const autores = [];
  for (const m of au.matchAll(/href="https:\/\/www\.elejandria\.com\/autor\/([^/"]+)\/\d+"/g)) {
    const nombre = m[1].replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    if (!autores.includes(nombre) && nombre !== 'Anonimo') autores.push(nombre);
  }
  console.log(
    `Elejandría: ${Object.keys(rank).length} libros y ${autores.length} autores en sus listas de más descargados`,
  );
  console.log(`Elejandría: ${Object.keys(nombres).length} fichas con título y autor de la ficha`);
  return { genero: porId, rank, autores, nombres };
}

// ── principal ───────────────────────────────────────────────────────────────────────────
// Cada fuente se guarda en cuanto termina, fundida con lo que ya había: si una web se cae a mitad,
// lo bajado de las otras no se pierde.
if (import.meta.url === `file://${process.argv[1]}`) {
  const datos = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
  delete datos.pgPop;
  const guardar = () =>
    writeFileSync(
      OUT,
      JSON.stringify({
        updated: new Date().toISOString().slice(0, 10),
        note:
          'Género (vocabulario común de scripts/catalogo-generos.mjs) y señal de destacado de la biblioteca libre. ' +
          'pg: id de Gutenberg → género (Bookshelves/Subjects/LoCC del CSV); pgDest: id → puntos de sus estanterías curadas; ' +
          'se: ruta de Standard Ebooks → género (sus etiquetas); seRank: puesto en su orden de popularidad; el: id de Elejandría → género (sus categorías); ' +
          'elRank: puesto en sus 50 libros más descargados; elAutores: sus 20 autores más descargados (nombre como en elejandria.json); ' +
          'elNombres: id → [título, autor] tal como los escribe la ficha.',
        pg: datos.pg || {},
        pgDest: datos.pgDest || {},
        se: datos.se || {},
        seRank: datos.seRank || {},
        el: datos.el || {},
        elRank: datos.elRank || {},
        elAutores: datos.elAutores || [],
        elNombres: datos.elNombres || {},
      }) + '\n',
    );
  const ruta = valor('--csv');
  if (ruta) {
    const { genero, dest } = gutenbergDesdeCsv(ruta);
    datos.pg = genero;
    datos.pgDest = dest;
    console.log(
      `Gutenberg: ${Object.keys(genero).length} obras con género, ${Object.keys(dest).length} con algún destacado`,
    );
    guardar();
  }
  const solo = valor('--solo');
  if (!flag('--sin-red')) {
    const tareas = [];
    if (!solo || solo === 'se')
      tareas.push(
        standardEbooks().then((s) => {
          datos.se = s.genero;
          datos.seRank = s.rank;
          guardar();
        }),
      );
    if (!solo || solo === 'el')
      tareas.push(
        elejandria().then((el) => {
          datos.el = el.genero;
          datos.elRank = el.rank;
          datos.elAutores = el.autores;
          datos.elNombres = el.nombres;
          console.log(`Elejandría: ${Object.keys(el.genero).length} fichas con categoría`);
          guardar();
        }),
      );
    const r = await Promise.allSettled(tareas);
    for (const x of r) if (x.status === 'rejected') console.error('fallo: ' + x.reason.message);
  }
  guardar();
}
