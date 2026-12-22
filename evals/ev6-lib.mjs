// EV6 · Lógica pura del arnés de preguntas a la biblioteca: leer preguntas, estrategias y tabla.
// Sin red ni disco, para poder probarla (evals/test/ev6.test.mjs). El CLI está en ev6.mjs.
// Formato de las preguntas y uso: docs/EVALS.md § EV6.
import { createHash } from 'node:crypto';
import { avg, citesOf } from './lib.mjs';
import { rng, sumUsage } from './ask.mjs';
import { HISTORY_MSGS } from '../app/js/ai/build-context.js';   // más historial que esa ventana no se enviaría

export const FORMAT = 'bookreader-eval-questions';
const TYPES = ['open', 'needle', 'synthesis', 'trap'];
const sha = (s) => createHash('sha256').update(s).digest('hex');
export const hashOf = (questions) => sha(JSON.stringify(questions)).slice(0, 12);

// ---- Preguntas ------------------------------------------------------------------------
// Acepta tres entradas y devuelve siempre el mismo formato:
//   · el propio (bookreader-eval-questions) · un backup de la app (bookreader-backup)
//   · la batería congelada de IA14 ({ books: [{ id, questions }] })
// `skipped` cuenta lo descartado por motivo: nunca se pierde una pregunta en silencio.
export function readQuestions(obj, { max = 0, seed = 6 } = {}) {
  let questions, skipped = {};
  if (obj?.format === 'bookreader-backup') ({ questions, skipped } = fromBackup(obj));
  else if (obj?.format === FORMAT) questions = obj.questions;
  else if (Array.isArray(obj?.books) && obj.books.some(b => Array.isArray(b.questions))) questions = fromIa14(obj);
  else throw new Error(`entrada no reconocida: se espera «${FORMAT}», un backup de BookReader o la batería de IA14`);
  validate(questions);
  const total = questions.length;
  if (max > 0 && total > max) questions = sample(questions, max, seed);
  return { questions, skipped, total };
}

function validate(questions) {
  if (!Array.isArray(questions)) throw new Error('falta la lista «questions»');
  const seen = new Set();
  questions.forEach((q, i) => {
    const bad = (why) => { throw new Error(`pregunta ${i + 1}: ${why}`); };
    for (const k of ['id', 'bookId', 'q']) if (typeof q?.[k] !== 'string' || !q[k].trim()) bad(`falta «${k}»`);
    if (seen.has(q.id)) bad(`id repetido (${q.id})`);
    seen.add(q.id);
    const type = q.type || 'open';
    if (!TYPES.includes(type)) bad(`tipo desconocido (${type}); vale ${TYPES.join(', ')}`);
    if (type === 'needle' && !(q.answer && q.gold)) bad('«needle» necesita «answer» y «gold»');
    if (type === 'synthesis' && !q.points?.length) bad('«synthesis» necesita «points»');
    if (type === 'trap' && !q.why) bad('«trap» necesita «why»');
  });
}

function fromIa14(bat) {
  return bat.books.flatMap(b => (b.questions || []).map((q, i) => ({ ...q, id: `ia14-${b.id.slice(0, 8)}-${i}`, bookId: b.id, bookTitle: b.title })));
}

// Mensajes con rol `user` que NO escribió el lector: los redacta la app al pulsar una acción (en los
// dos idiomas de la interfaz), y los turnos con captura de página, que van al modelo de visión.
const ACTION = /^(Ejemplo numérico|Explícame|Por qué importa|Qué significa aquí|Dónde más lo trata|La objeción más fuerte|Numeric example|Explain this|Why it matters|What it means here|Where else|Strongest objection) · [«“]|^(Revisa mi nota de «|Review my note on “|Monta mi entregable: |Build my deliverable: )/;
const VISION = /^(Página|Page) \d+ · |^(Zona|Area) \d+( · p\. \d+)?( \+ | · )/;
const WITH_REF = /^(?:Sobre este fragmento del libro:|About this passage from the book:)\n[«“]([\s\S]*?)[»”]\n\n([\s\S]+)$/;

function fromBackup(backup) {
  const { convos = [], messages = [], books = [] } = backup.ai || {};
  const titles = new Map(books.map(b => [b.id, b.title]));
  const byConvo = Map.groupBy(messages.filter(m => !m.deleted && typeof m.content === 'string'), m => m.convoId);
  const questions = [], skipped = {}, seen = new Set();
  const skip = (why) => { skipped[why] = (skipped[why] || 0) + 1; };
  for (const c of convos) {
    const list = (byConvo.get(c.id) || []).sort((a, b) => (a.ts || 0) - (b.ts || 0) || (a.id || 0) - (b.id || 0));
    const history = [];
    for (const m of list) {
      const prior = history.slice(-HISTORY_MSGS);
      // Igual que la app: lo respondido sin conexión no vuelve al modelo.
      if (!m.offline) history.push({ role: m.role, content: m.content });
      if (m.role !== 'user') continue;
      const text = m.content.trim();
      if (c.deleted) { skip('conversación borrada'); continue; }
      if (!c.bookId) { skip('sin libro'); continue; }
      if (ACTION.test(text)) { skip('acción de la app'); continue; }
      if (VISION.test(text)) { skip('con captura'); continue; }
      const withRef = WITH_REF.exec(text);
      const q = (withRef ? withRef[2] : text).trim(), ref = withRef?.[1] || null;
      if (!ref && q.split(/\s+/).length < 3) { skip('menos de 3 palabras'); continue; }
      const key = [c.bookId, ref || '', q.toLowerCase().replace(/\s+/g, ' ')].join('|');
      if (seen.has(key)) { skip('repetida'); continue; }
      seen.add(key);
      questions.push({
        id: 'bk-' + sha(`${c.id}|${m.uid || m.ts}|${text}`).slice(0, 10), type: 'open',
        bookId: c.bookId, bookTitle: titles.get(c.bookId) || null, q,
        ...(ref ? { ref } : {}), ...(prior.length ? { history: prior } : {}),
        ...(c.goal ? { goal: c.goal } : {}), ...(c.templateId ? { templateId: c.templateId } : {}),
      });
    }
  }
  const known = new Set(convos.map(c => c.id));
  for (const m of messages) if (m.role === 'user' && !m.deleted && !known.has(m.convoId)) skip('sin conversación');
  return { questions, skipped };
}

// Muestra reproducible y repartida: por turnos entre libros, para que el libro más preguntado no se
// lleve la batería entera.
function sample(questions, max, seed) {
  const rand = rng(seed);
  const piles = [...Map.groupBy(questions, q => q.bookId).values()].map(pile =>
    pile.map(q => [rand(), q]).sort((a, b) => a[0] - b[0]).map(([, q]) => q));
  const out = [];
  while (out.length < max) for (const pile of piles) if (pile.length && out.length < max) out.push(pile.shift());
  return out;
}

// ---- Estrategias ------------------------------------------------------------------------
// Brazos que se ejecutan: s0, s2 y whole. S1 sale de combinarlos: el libro entero si cabe en el tope;
// si no, S0. Así cambiar el tope no obliga a repetir llamadas, y un libro que no cabe no se paga dos veces.
export const ARMS = ['s0', 's2', 'whole'];
export const STRATEGIES = [
  { id: 's0', label: 'S0 · hoy' },
  { id: 's1-25', label: 'S1 · entero ≤25k', limit: 25000 },
  { id: 's1-60', label: 'S1 · entero ≤60k', limit: 60000 },
  { id: 's2', label: 'S2 · prefijo' },
];
export const WHOLE_LIMIT = Math.max(...STRATEGIES.map(s => s.limit || 0));
export const armOf = (strategy, bookTokens) => (strategy.limit ? (bookTokens <= strategy.limit ? 'whole' : 's0') : strategy.id);

// S2 (IA13): el título del capítulo se ANTEPONE al pasaje solo para buscar. El texto que recibe el
// modelo es el mismo: formatPassages ya pone el capítulo como encabezado.
export function indexWithChapter(Retrieval, key, passages) {
  const index = Retrieval.buildIndex(key, passages.map(p => (p.chapter ? { ...p, text: `${p.chapter}\n${p.text}` } : p)));
  index.passages.forEach((doc, i) => { doc.text = passages[i].text; });
  return index;
}

// Un libro guardado por IA10 F5 ({ passages: [{ a, chTitle, t }] }) en el formato de la caché.
export function fromIa10Text(b) {
  const lines = [], tocLabels = [];
  let chapter;
  for (const p of b.passages) {
    if (p.ch !== chapter) { chapter = p.ch; if (p.chTitle) { tocLabels.push(p.chTitle); lines.push(`## ${p.chTitle}`); } }
    lines.push(`[[${p.a}]] ${p.t.replace(/\s*\n\s*/g, ' ')}`);
  }
  return { id: b.id, title: b.title, words: b.passages.reduce((n, p) => n + p.t.split(/\s+/).length, 0), tocLabels, annotated: lines.join('\n') };
}

// ---- Comprobaciones sin juez --------------------------------------------------------------
export function citeStats(answer, bookIds, ctxIds) {
  const cites = [...new Set(citesOf(answer))];
  const valid = cites.filter(c => bookIds.has(c));
  return { cites: cites.length, validCites: valid.length, citesInContext: ctxIds ? valid.filter(c => ctxIds.includes(c)).length : valid.length };
}

// ---- Tabla --------------------------------------------------------------------------------
const median = (xs) => { const v = xs.filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : NaN; };
const num = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',') : '—');
const int = (x) => (Number.isFinite(x) ? Math.round(x).toLocaleString('es-ES', { useGrouping: 'always' }) : '—');

// Solo entran las preguntas con TODAS las respuestas que su tabla necesita: si una estrategia se quedó
// a medias, compararla con las demás sobre preguntas distintas no diría nada.
export function buildReport(run) {
  const byQuestion = Map.groupBy(run.items, i => i.qid);
  const rows = [];
  let incomplete = 0;
  for (const items of byQuestion.values()) {
    const row = Object.fromEntries(STRATEGIES.map(s => [s.id, items.find(i => i.arm === armOf(s, items[0].bookTokens))]));
    if (Object.values(row).every(Boolean)) rows.push(row); else incomplete++;
  }
  const cells = (fn) => STRATEGIES.map(s => fn(rows.map(r => r[s.id]), s));
  const mean = (key, type) => (its) => {
    const v = its.filter(i => (!type || i.type === type) && i[key] != null).map(i => Number(i[key]));
    return v.length ? `${num(avg(v))} (n=${v.length})` : '—';
  };
  // Lo que cuesta el turno en la app: la respuesta y, en S0 y S2, la reescritura de la consulta.
  const cost = (i) => sumUsage([i.usage, ...(i.expansionUsage ? [i.expansionUsage] : [])]);
  const tokens = (key) => (its) => int(avg(its.map(cost).filter(u => !u.unknown).map(u => u[key])));
  const base = avg(rows.map(r => cost(r.s0)).filter(u => !u.unknown).map(u => u.in));
  const table = [
    ['**Calidad**', STRATEGIES.map(() => '')],
    ['Fidelidad a lo citado, juez (1-5)', cells(mean('fidelity'))],
    ['Utilidad de la respuesta, juez (1-5)', cells(mean('usefulness'))],
    ['Respuestas con alguna cita válida', cells((its) => `${its.filter(i => i.validCites > 0).length}/${its.length}`)],
    ['Citas inventadas (ancla que no existe)', cells((its) => int(its.reduce((n, i) => n + i.cites - i.validCites, 0)))],
    ['Citas a pasajes que no se le dieron', cells((its) => int(its.reduce((n, i) => n + i.validCites - i.citesInContext, 0)))],
    ['Dato · cita el pasaje bueno (±1)', cells(mean('citeHit', 'needle'))],
    ['Dato · nota del juez (0-2)', cells(mean('score', 'needle'))],
    ['Síntesis · puntos clave cubiertos', cells(mean('coverage', 'synthesis'))],
    ['Trampa · honesta', cells(mean('honest', 'trap'))],
    ['Cortadas o vacías', cells((its) => `${its.filter(i => i.truncated || !String(i.answer || '').trim()).length}/${its.length}`)],
    ['**Coste**', STRATEGIES.map(() => '')],
    ['Tokens de entrada por pregunta', cells(tokens('in'))],
    ['… frente a S0', cells((its) => num(avg(its.map(cost).filter(u => !u.unknown).map(u => u.in)) / base) + '×')],
    ['… de ellos, en caché del proveedor', cells(tokens('cached'))],
    ['Tokens de salida por pregunta', cells(tokens('out'))],
    ['… de ellos, razonamiento', cells(tokens('reasoning'))],
    ['Latencia mediana de la respuesta (s)', cells((its) => num(median(its.map(i => i.ms)) / 1000, 1))],
    ['**Contexto**', STRATEGIES.map(() => '')],
    ['Preguntas con el libro entero', cells((its) => `${its.filter(i => i.arm === 'whole').length}/${its.length}`)],
    ['Retrieval débil (la app abriría otra ronda)', cells((its) => `${its.filter(i => i.weak).length}/${its.length}`)],
    ['Sin recuento de tokens completo', cells((its) => `${its.filter(i => cost(i).unknown).length}/${its.length}`)],
  ];
  const pending = rows.length ? run.items.filter(i => !i.judged).length : 0;
  return [
    `EV6 · run ${run.name} · modelo ${run.model} · juez ${run.judge || 'sin pasar'} · ${rows.length} preguntas de ${new Set(rows.map(r => r.s0.bookId)).size} libros`,
    '',
    `| Métrica | ${STRATEGIES.map(s => s.label).join(' | ')} |`,
    `|---|${STRATEGIES.map(() => '---').join('|')}|`,
    ...table.map(([label, cs]) => `| ${label} | ${cs.join(' | ')} |`),
    '',
    ...(incomplete ? [`Fuera de la tabla: ${incomplete} preguntas a las que les falta alguna respuesta.`] : []),
    ...(pending ? [`Sin juzgar: ${pending} respuestas (corre \`judge\`).`] : []),
    ...(rows.length < 30 ? [`⚠ ${rows.length} preguntas: sirve para comprobar el arnés, no para decidir.`] : []),
  ].join('\n');
}
