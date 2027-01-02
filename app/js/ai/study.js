// P10 · Modo Estudiar — sesión de repaso con repetición espaciada sobre los mazos de
// flashcards que ya viven en IndexedDB (store `decks`). Overlay a pantalla completa
// (misma familia visual que el modal de flashcards); ver decisiones en BACKLOG · P10.
//
// Dos puertas, misma UI: un mazo concreto (desde el modal de flashcards) o la cola
// del día con lo vencido de TODOS los mazos (chip en la estantería).
//
// El estado de scheduling (`card.srs`) se persiste TRAS CADA tarjeta, no al final:
// cerrar a media sesión no pierde nada.
import { t, uiLangName } from '../i18n.js';
import * as DB from './db.js';
import * as Srs from './srs.js';
import * as FsrsParams from './fsrs-params.js';
import * as Storage from '../storage.js';
import * as Store from '../library/store.js';
import { shareStreak } from '../share-card.js';
import * as Shelves from '../library/shelves.js';
import { canonicalOf } from '../sync/aliases.js';
import { icon } from '../ui/icons.js';
import { escapeHtml } from '../ui/escape.js';
import { confirmBox } from '../ui/dialog.js';
import * as LLM from './llm.js';
import { bookLook } from '../ui/book-accent.js';
import { cargar } from '../ui/brand.js';
import { toast } from './toast.js';
import { mdToHtml } from './markdown.js';
import { whyMessages, neighborPassages } from './why-prompt.js';
import * as SegmentFile from './segment-file.js';
import { sanitizeSvg, reviewDrawing } from './visual-cards.js';
import { shuffledOptions } from './widgets/mcq.js';
import { lockerFor } from './chapter-gate.js';
import { stripCites } from './cite-tokens.js';
import { CLOZE_RE, clozeExact } from './cloze-check.js';
import * as Probes from './probes.js';
import { jobWaiting } from './job-badge.js';

// Racha de estudio (F3): {count, lastDay}, global de la app (no por libro).
const STREAK_KEY = 'study_streak';
// Tope de tarjetas NUEVAS por sesión (P24 F1). Configurable en Ajustes → Aplicación;
// 0 = sin tope.
const NEW_LIMIT_KEY = 'study_new_limit';
export const DEFAULT_NEW_LIMIT = 20;
const UNDO_DEPTH = 30;

// Paleta de la revisión del boceto (WU7): un color por paso de la rúbrica, el mismo que
// tiñe la traza correspondiente en el canvas. La rúbrica tiene 3–7 pasos.
const SKETCH_COLORS = ['#e8590c', '#2f9e44', '#1971c2', '#9c36b5', '#e03131', '#0c8599', '#f08c00', '#5f3dc4'];
// Trazas sin paso asignado, tras la revisión: gris punteado (demo book-cards.html).
const SKETCH_GREY = '#94a3b8';
// Lado mayor máximo del JPEG del boceto que viaja al modelo de visión.
const SKETCH_IMAGE_MAX_PX = 640;

// Controlador de la revisión en vuelo: abortar al cambiar de tarjeta o cerrar la sesión
// evita pintar la revisión de un boceto sobre la tarjeta siguiente.
let sketchCtl = null;
function abortSketchReview() {
  if (sketchCtl) { sketchCtl.abort(); sketchCtl = null; }
}

// Meta diaria elegible (retención T3): el usuario elige cuántas tarjetas quiere por día.
// Lección Duolingo: quien ELIGE la meta, la cumple (ownership), y el copy de compromiso
// solo funciona si hay una promesa propia que cumplir. El anillo cuenta el repaso de TODO
// el día (study_log): cerrar la sesión y volver no reinicia el progreso.
const GOAL_KEY = 'study_goal';
export const DEFAULT_GOAL = 20;
const GOAL_STEP = 5;
const GOAL_C = +(2 * Math.PI * 15).toFixed(2);   // circunferencia del anillo del header

// Hitos de racha celebrables (T4): el primer «jaja, llevo una semana» es el que engancha.
const MILESTONES = [7, 30, 100, 365];

export function dailyGoal() {
  const v = Storage.get(GOAL_KEY, DEFAULT_GOAL);
  return Number.isFinite(v) && v >= 5 ? Math.min(200, Math.round(v)) : DEFAULT_GOAL;
}

export function setDailyGoal(n) {
  const v = Math.min(200, Math.max(5, Math.round(Number(n) || DEFAULT_GOAL)));
  Storage.set(GOAL_KEY, v);
  return v;
}

// Tope configurado (lo que enseña Ajustes).
export function configuredNewLimit() {
  const v = Storage.get(NEW_LIMIT_KEY, DEFAULT_NEW_LIMIT);
  return Number.isFinite(v) && v >= 0 ? v : DEFAULT_NEW_LIMIT;
}
// Tope de la sesión de hoy: el configurado, o -1 (ninguna nueva) si hoy están en pausa.
// -1 y no 0, porque 0 ya significa «sin tope».
export function newLimit(now = Date.now()) {
  return newPausedToday(now) ? -1 : configuredNewLimit();
}

// Pausa de las nuevas SOLO HOY (P44 F3): la acción del aviso de carga de Análisis. Guarda el
// día, así que mañana se levanta sola; el tope configurado no se toca. Avisar, nunca bloquear:
// al acabar la sesión siguen ofreciéndose las nuevas que se quedaron fuera.
const NEW_PAUSE_KEY = 'study_new_pause';
export function newPausedToday(now = Date.now()) { return Storage.get(NEW_PAUSE_KEY, null) === Srs.dayOf(now); }
export function pauseNewToday(now = Date.now()) { Storage.set(NEW_PAUSE_KEY, Srs.dayOf(now)); }
export function resumeNewToday() { Storage.remove(NEW_PAUSE_KEY); }

let overlay = null;
let onCloseCb = null;
let onNavigateCb = null;
let queue = [];          // [{deck, idx}] pendientes de la sesión (los "otra vez" se re-encolan)
let held = [];           // nuevas que el tope dejó fuera (se pueden pedir al terminar)
let waiting = 0;         // nuevas de capítulos que aún no has leído (chapter-gate.js)
let undoStack = [];      // [{queue, done, deck, idx, srs, streak}] para deshacer la última nota
let done = 0;            // tarjetas superadas en la sesión (no cuenta los "otra vez")
let editing = false;     // la tarjeta actual está abierta en el editor inline
let flipped = false;
let minimized = false;   // sesión viva pero oculta (se fue a ver la fuente en el libro)
let chip = null;         // chip "Volver al repaso" mientras está minimizada
const anchorsCache = new Map();   // bookId → Map(aN → {cfi, href, page, chapter})
const passageCache = new Map();   // bookId → Map(aN → texto del pasaje) — se suelta al cerrar

// ---- Cola diaria (para el chip de la estantería) -----------------------------

// P12 · Mazos de un ÁMBITO de repaso: todo | un libro | una estantería. Sin ámbito
// (o 'all') son todos los mazos; el filtro por libro/estantería permite repasar solo
// lo de un contexto en vez del revoltijo global.
async function decksForScope(scope) {
  const decks = await DB.getAllDecks();
  if (!scope || scope.type === 'all') return decks;
  // Los mazos pueden quedar guardados bajo un id VIEJO del libro: la biblioteca migra
  // identidades (fichero → hash → canónico; `reconcile` remapea subrayados pero NO
  // mazos), así que el filtro compara el id CANÓNICO de ambos lados. Elegir un libro
  // incluye también sus mazos aliased, igual que los cuenta el selector.
  if (scope.type === 'book') {
    const cid = canonicalOf(scope.bookId);
    return decks.filter(d => canonicalOf(d.bookId) === cid);
  }
  // Una lista de libros (P58: la cabecera de una estantería o de un grupo como «Técnico», que
  // no es un registro y no tiene `shelfId`). Por id canónico, como el ámbito de un libro.
  if (scope.type === 'books') {
    const ids = new Set((scope.bookIds || []).map(canonicalOf));
    return decks.filter(d => ids.has(canonicalOf(d.bookId)));
  }
  if (scope.type === 'shelf') {
    const [books, shelves] = await Promise.all([Store.getAllBooks(), Store.getShelves()]);
    const shelf = shelves.find(s => s.id === scope.shelfId);
    // Vía Shelves.booksIn, no leyendo `shelfIds`: así una estantería INTELIGENTE
    // (que no guarda miembros, los calcula) vale como ámbito de repaso igual que
    // una manual, sin caso especial aquí.
    const inShelf = new Set(Shelves.booksIn(books, shelf).map(b => canonicalOf(b.id)));
    return decks.filter(d => inShelf.has(canonicalOf(d.bookId)));
  }
  return decks;
}

// Bloqueo de las tarjetas nuevas de capítulos sin leer, con las fichas de la biblioteca
// (chapter-gate.js). Los mazos guardan a veces un id viejo del libro: se compara el canónico.
// El último cargado se guarda: `open()` es síncrona y lo usa tal cual (la biblioteca lo carga al
// pintar «Repaso de hoy»), y lo refresca en segundo plano.
let lastLocker = () => false;
export async function loadLocker() {
  try { lastLocker = lockerFor(await Store.getAllBooks(), canonicalOf); } catch { /* sin biblioteca: sin bloqueo */ }
  return lastLocker;
}

// BR-60 · La ÚNICA cuenta de lo que un botón de repaso puede anunciar: las tarjetas que entran
// de verdad en la sesión que abre (la misma `buildQueue`: sin las nuevas de capítulos sin leer,
// sin las que pasan del tope de nuevas y sin las que no tienen nada que enseñar). `held` y
// `waiting` son las que se quedan fuera por el tope o por el capítulo, para poder decirlo.
export function sessionCount(decks, locked, now = Date.now()) {
  const { queue, held, waiting } = buildQueue(decks, { now, newLimit: newLimit(now), locked });
  return { cards: queue.length, held: held.length, waiting };
}

// Vencidas hoy en el ámbito dado (por defecto, todo): total y mazos implicados.
export async function dueToday(scope, now = Date.now()) {
  const [decks, locked] = await Promise.all([decksForScope(scope), loadLocker()]);
  const withDue = decks.filter((d) => {
    const n = sessionCount([d], locked, now);
    return n.cards || n.held;   // con nuevas fuera del tope hay sesión: se ofrecen al terminar
  });
  return { ...sessionCount(decks, locked, now), decks: withDue };
}

// Mazos por id CANÓNICO de libro (los guardados bajo un alias cuentan para su libro).
function decksByBook(decks) {
  const out = new Map();
  for (const d of decks) {
    const c = canonicalOf(d.bookId);
    if (!out.has(c)) out.set(c, []);
    out.get(c).push(d);
  }
  return out;
}

// Vencidas hoy por libro de la biblioteca (P58 F3, el punto del rail): un solo recorrido de
// los mazos para todas las filas. Clave = id del libro en la biblioteca; los mazos guardados
// bajo un alias cuentan para su libro (id canónico), como en studyScopes.
export async function dueByBook(now = Date.now()) {
  const [decks, books] = await Promise.all([DB.getAllDecks(), Store.getAllBooks()]);
  const locked = lockerFor(books, canonicalOf);
  const byCanon = decksByBook(decks);
  const out = new Map();
  for (const b of books) {
    const n = sessionCount(byCanon.get(canonicalOf(b.id)), locked, now).cards;
    if (n) out.set(b.id, n);
  }
  return out;
}

// Estado de estudio de un ámbito (P58, cabecera de estantería): vencidas hoy y todas las
// tarjetas vivas, para estimar el dominio con Srs.knowledge.
export async function scopeStats(scope, now = Date.now()) {
  const [decks, locked] = await Promise.all([decksForScope(scope), loadLocker()]);
  const cards = [];
  for (const d of decks) for (const c of d.cards || []) if (c && !c.deleted) cards.push(c);
  return { due: sessionCount(decks, locked, now).cards, cards };
}

// Abre la sesión del día para un ámbito (por defecto, todo lo vencido).
export async function openToday({ scope, title, onClose } = {}) {
  const { decks } = await dueToday(scope);
  open({ decks, title: title || t('Repaso de hoy'), onClose, gate: true });
}

// Ámbitos de repaso con tarjetas vencidas hoy (para el selector, árbol estilo Anki): total
// global + cada ESTANTERÍA (categoría padre, con la SUMA de sus libros) y, anidados dentro,
// sus LIBROS; más los libros SUELTOS (sin estantería) aparte. Se repasa a cualquier nivel.
export async function studyScopes(now = Date.now()) {
  const [decks, books, shelves] = await Promise.all([
    DB.getAllDecks(), Store.getAllBooks(), Store.getShelves(),
  ]);
  const locked = lockerFor(books, canonicalOf);
  // Identidad de cada libro de la biblioteca resuelta a su id canónico: un mazo
  // guardado bajo un alias del libro cuenta como ESA columna, no como otra.
  const libCanonical = new Map(books.map(b => [canonicalOf(b.id), b]));
  const byCanon = decksByBook(decks);
  const dueByBook = new Map();   // clave: id canónico
  const orphanDecks = [];
  const total = sessionCount(decks, locked, now).cards;
  for (const [cid, list] of byCanon) {
    const n = sessionCount(list, locked, now).cards;
    if (!n) continue;
    if (libCanonical.has(cid)) dueByBook.set(cid, n);
    // El libro ya no está en la biblioteca (o su identidad quedó vieja): esas tarjetas
    // vencidas no salen en ninguna fila si no se listan aparte, pero «Repasar hoy»
    // SÍ las estudia (total = TODO lo vencido, huérfanos incluidos). Una fila por libro
    // ausente: pulsarla abre todos sus mazos.
    else orphanDecks.push({ bookId: cid, name: list[0].name || t('Sin título'), cards: n });
  }
  orphanDecks.sort((a, b) => b.cards - a.cards);
  const byCardsThenTitle = (a, b) => b.cards - a.cards || a.title.localeCompare(b.title);
  const dueBooks = books
    .filter(b => dueByBook.get(canonicalOf(b.id)))
    .map(b => ({ id: b.id, title: b.title || t('Sin título'), cards: dueByBook.get(canonicalOf(b.id)), shelfIds: b.shelfIds || [] }));
  const dueById = new Map(dueBooks.map(b => [b.id, b]));

  const placed = new Set();
  const shelfScopes = [];
  for (const sh of shelves) {
    // Pertenencia calculada sobre los libros COMPLETOS (una regla mira `status`,
    // `addedAt`…, no solo `shelfIds`) y luego proyectada a los que tienen
    // vencidas hoy, que es lo único que el selector enseña.
    const members = Shelves.booksIn(books, sh, now)
      .map(b => dueById.get(b.id)).filter(Boolean).sort(byCardsThenTitle);
    if (!members.length) continue;
    members.forEach(b => placed.add(b.id));
    shelfScopes.push({
      id: sh.id, name: sh.name,
      // La cuenta de la sesión de la estantería entera, no la suma: el tope de nuevas es por sesión.
      cards: sessionCount(members.flatMap(b => byCanon.get(canonicalOf(b.id))), locked, now).cards,
      books: members.map(({ id, title, cards }) => ({ id, title, cards })),
    });
  }
  // Un libro sin estantería (o cuyas estanterías ya no existen) cuenta en el total pero
  // no quedó bajo ninguna categoría → va como "suelto".
  const looseBooks = dueBooks.filter(b => !placed.has(b.id)).sort(byCardsThenTitle)
    .map(({ id, title, cards }) => ({ id, title, cards }));

  return { total, shelves: shelfScopes, looseBooks, orphanDecks };
}

// ---- Orden de la sesión (P24 F1) ------------------------------------------------

// Barajado Fisher-Yates in situ. `rng` inyectable para poder testear el orden.
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Aleja las tarjetas HERMANAS (las que salen del mismo pasaje `src`): si la siguiente
// comparte origen con la anterior, se intercambia por la primera de más adelante que no
// lo comparta. Dos cloze de la misma frase seguidos se cantan la respuesta el uno al otro.
function spreadSiblings(q) {
  for (let i = 1; i < q.length; i++) {
    if (!q[i].src || q[i].src !== q[i - 1].src) continue;
    const j = q.findIndex((e, k) => k > i && e.src !== q[i].src);
    if (j > i) [q[i], q[j]] = [q[j], q[i]];
  }
  return q;
}

// Cola de una sesión a partir de los mazos. PURA (mazos → entradas) para poder testearla.
// Cuatro reglas, todas para que exista una segunda sesión:
//  - CONTENIDO: entra toda tarjeta con `front` y, además, las tarjetas visuales (WU6)
//    sin pregunta pero con carga visual (svg, figureKey o pasos): una occlusión importada
//    o llegada por sync sin `front` se repasa igual; lo que no tiene ni pregunta ni
//    visual no es una tarjeta.
//  - TOPE de nuevas: la cola diaria suma lo vencido de TODOS los mazos, así que generar
//    tres mazos de 30 pone 90 tarjetas el primer día. Las que no entran se devuelven en
//    `held` (al terminar se pueden pedir), no se pierden.
//  - BARAJADO: en orden de mazo se repasa siempre el mismo capítulo primero, y el orden
//    acaba siendo una pista más (te sabes la siguiente por dónde va la sesión).
//  - HERMANAS separadas (spreadSiblings).
function hasVisualPayload(c) {
  return (typeof c.svg === 'string' && !!c.svg)
    || (typeof c.figureKey === 'string' && !!c.figureKey)
    || (Array.isArray(c.steps) && c.steps.length > 0);
}

// `locked(card, deck)`: tarjetas nuevas de capítulos sin leer (chapter-gate.js). No entran; se
// cuentan en `waiting` para decirlo al terminar.
export function buildQueue(decks, { now = Date.now(), newLimit: limit = 0, rng = Math.random, locked = () => false } = {}) {
  const news = [], revs = [];
  let waiting = 0;
  for (const deck of decks || []) {
    (deck.cards || []).forEach((c, idx) => {
      if (!c || (!c.front && !hasVisualPayload(c)) || !Srs.isDue(c, now)) return;
      if (locked(c, deck)) { waiting++; return; }
      (c.srs && c.srs.reps > 0 ? revs : news).push({ deck, idx, src: c.src || '' });
    });
  }
  shuffle(news, rng);
  // El tope solo recorta NUEVAS: lo ya empezado vence hoy porque el scheduler lo decidió,
  // y aplazarlo es justo lo que rompe la programación.
  // -1 = nuevas en pausa hoy (newLimit): todas se quedan fuera, ofrecidas al terminar.
  const heldNew = limit > 0 ? news.splice(limit) : limit < 0 ? news.splice(0) : [];
  return { queue: spreadSiblings(shuffle(revs.concat(news), rng)), held: heldNew, waiting };
}

// ---- Sesión -------------------------------------------------------------------
// ST2 (2026-09-28): la sesión pasa a ser una pantalla de concentración con la tarjeta como
// objeto (gira en 3D, el montón de detrás es el progreso), el color del libro de cada
// tarjeta, dos botones por defecto con el tiempo en palabras, deslizar en móvil, responder
// por escrito para que el agente corrija, «reescribir con el agente» y un cierre con datos.

// Modo de notas: 'simple' (Otra vez / Bien) por defecto; 'full' con las cuatro. Elegir entre
// «Difícil» y «Bien» en cada tarjeta cansa, y FSRS funciona bien con dos notas.
const GRADING_KEY = 'study_grading';
export function gradingMode() { return Storage.get(GRADING_KEY, 'simple') === 'full' ? 'full' : 'simple'; }

// Repasos por día (últimos 120): `{ n }`, TODAS las notas del día, «otra vez» re-encolados
// incluidos. Llena la meta diaria y avisa de la racha en riesgo, que necesitan la cifra al
// momento y sin IndexedDB. Es el contador de ESTE dispositivo: lo que se analiza (retención,
// tiempo, práctica) sale del store `attempts`, que viaja por sync (ver ai/study-stats.js).
// Hasta P44 guardaba además `ok` y `c` para colorear un calendario por retención del día, que
// se quitó: la retención de un solo día es ruido. Las entradas viejas los conservan y se
// ignoran; un número plano (legacy) vale como `n`.
const LOG_KEY = 'study_log';
export function readLog() {
  return Storage.get(LOG_KEY, {}) || {};
}
function bumpLog(delta, now = Date.now()) {
  const log = readLog();
  const day = Srs.dayOf(now);
  const e = log[day];
  const n = typeof e === 'number' ? e : e?.n || 0;
  log[day] = { n: Math.max(0, n + delta) };
  const keys = Object.keys(log).map(Number).sort((a, b) => a - b);
  while (keys.length > 120) delete log[keys.shift()];
  Storage.set(LOG_KEY, log);
}
// Racha vigente (para la tarjeta «Hoy» de la biblioteca).
export function currentStreak(now = Date.now()) { return Srs.currentStreak(Storage.get(STREAK_KEY), now); }

export function reviewsToday(now = Date.now()) {
  const e = (Storage.get(LOG_KEY, {}) || {})[Srs.dayOf(now)];
  return typeof e === 'number' ? e : e?.n || 0;
}

let startedAt = 0;       // para el tiempo de la sesión
let streakAtStart = 0;   // racha al abrir la sesión: el hito se celebra una vez, no cada día
let graded = 0;          // notas puestas (incluye los «otra vez»)
let firstTry = 0;        // tarjetas acertadas a la primera
let failedOnce = new Set();
let animating = false;
let sessionBooks = new Set();
let recallText = '';     // lo que el usuario escribió como respuesta (recuerdo activo)
let suggested = null;    // nota sugerida por el agente al corregir
let draft = null;        // intento en curso de la tarjeta visible (P42 F1, ver más abajo)
let asked = 0;           // dudas preguntadas al agente en la sesión (P46: tienen tope)
let whyCtl = null;       // AbortController de la duda en vuelo: pasar de tarjeta la corta
const ASK_LIMIT = 20;    // dudas por sesión: más que eso ya no es repasar, es releer el libro
// P55 · Pregunta de comprobación de la sesión (ai/probes.js): una como mucho, solo en el repaso
// del día. {cand, q, stage: null|'ask'|'judging'|'result', shownAt, answer, verdict, comment,
// outcome, disputed, done}. `probeCtl` corta la generación o la corrección al cerrar.
let probe = null;
let probeCtl = null;

// ---- Registro de intentos (P42 F1) ----------------------------------------------
// Cada nota deja UN registro inmutable en el store `attempts` (db.js). Se arma en dos tiempos:
// al girar se sabe CÓMO se respondió (escrito o solo mirando, y el `exact` del cloze) y al
// poner la nota se sabe QUÉ nota y CUÁNTO tardó. El veredicto del agente (`checkRecall`) puede
// llegar después de la nota: entonces el registro espera a que llegue y lo escribe checkRecall,
// porque un registro que no se edita no se puede completar más tarde.
const VERDICT_WAIT_MS = 60000;   // si el veredicto no llega, se guarda sin él antes que perderlo

// Borrador del intento de la tarjeta (deck, idx). Se conserva mientras la tarjeta siga a la vista
// sin nota (editar, girar y volver no reinician el cronómetro); una nota lo cierra.
function ensureDraft(deck, idx) {
  if (draft && !draft.graded && draft.deck === deck && draft.idx === idx) return draft;
  draft = { deck, idx, shownAt: Date.now(), mode: 'reveal', exact: null, verdict: null, seq: 0, pending: false };
  return draft;
}

function attemptRecord(d) {
  return {
    uid: d.uid, cardUid: d.cardUid, deckUid: d.deckUid, bookId: d.bookId, ts: d.ts,
    mode: d.mode, verdict: d.verdict, exact: d.exact, grade: d.grade,
    prevInterval: d.prevInterval, latencyMs: d.latencyMs, arm: null,
    answer: d.answer ?? null,
    cardHash: d.cardHash ?? null,
    asked: !!d.asked,   // P46: se preguntó al agente antes de poner la nota
  };
}

// Huella del CONTENIDO de la tarjeta en el momento del intento (P42): el juez del contrato
// compara la respuesta contra el frente y el dorso de la tarjeta, así que si la tarjeta se
// edita después, los intentos anteriores ya no se pueden juzgar contra ella. Con la huella,
// quien analiza el backup recalcula sobre la tarjeta actual y detecta los intentos afectados.
// FNV-1a a 32 bits: no es criptografía, es detección de cambio. codePointAt y no charCodeAt
// para que la huella sea idéntica en el navegador y en Node ante un carácter fuera del BMP.
function cardFingerprint(front, back) {
  let h = 0x811c9dc5;
  for (const text of [String(front || ''), '\u0000', String(back || '')]) {
    for (const ch of text) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h.toString(16).padStart(8, '0');
}

function commitAttempt(d) {
  if (!d || d.cancelled || d.committed) return;
  d.committed = true;
  clearTimeout(d.timer);
  // Medir nunca puede romper el repaso: un fallo de IndexedDB se avisa en consola y ya.
  DB.addAttempt(attemptRecord(d)).catch((e) => console.warn('study: no se pudo guardar el intento', e));
}

// Cierra el intento de la tarjeta que se está calificando. Devuelve el borrador (va a la pila de
// deshacer) o null si no había ninguno.
function finishAttempt(deck, idx, rating, prevSrs, now) {
  const d = draft && !draft.graded && draft.deck === deck && draft.idx === idx ? draft : null;
  if (!d) return null;
  const card = deck.cards[idx] || {};
  Object.assign(d, {
    graded: true,
    uid: crypto.randomUUID(),
    cardUid: card.uid || null,
    deckUid: deck.uid || null,
    bookId: deck.bookId || null,
    ts: now,
    grade: rating,
    cardHash: cardFingerprint(card.front, card.back),
    // Intervalo justo ANTES de esta nota; null = tarjeta nueva (0 sería «re-aprendiendo»).
    prevInterval: prevSrs ? (prevSrs.interval || 0) : null,
    latencyMs: Math.max(0, now - d.shownAt),
  });
  if (d.pending) d.timer = setTimeout(() => commitAttempt(d), VERDICT_WAIT_MS);
  else commitAttempt(d);
  return d;
}

// Llega el veredicto del agente. Solo cuenta el de la ÚLTIMA corrección pedida para este
// intento (girar, volver y girar otra vez lanza otra).
function settleVerdict(d, seq, verdict) {
  if (!d || seq !== d.seq || !d.pending || d.committed) return;
  d.verdict = verdict;
  d.pending = false;
  if (d.graded) commitAttempt(d);
}

// Deshacer la nota retira su intento: si ya se escribió, se borra; si esperaba el veredicto,
// ya no se escribirá. IndexedDB ordena las transacciones del mismo store, así que un borrado
// pedido después de la escritura se aplica después aunque ella siga en vuelo.
function retractAttempt(d) {
  if (!d) return;
  d.cancelled = true;
  clearTimeout(d.timer);
  if (d.committed) DB.deleteAttempt(d.uid).catch((e) => console.warn('study: no se pudo retirar el intento', e));
}

// `decks`: mazos a repasar (solo entran sus tarjetas vencidas).
// `onNavigate`: se llama al saltar a la fuente ("ver en el libro") para que quien abrió
// la sesión cierre lo suyo (p. ej. el modal de flashcards) antes de mostrar el libro.
// `gate`: retener las nuevas de capítulos sin leer (chapter-gate.js). Lo pide el repaso de hoy;
// abrir un mazo a mano desde Flashcards no filtra: lo has pedido tú, aunque sea del capítulo que lees.
// Embudo (analytics.js): ¿vuelve a repasar las semanas después de su primer mazo? Semana 0 es
// la del primer mazo; 4 agrupa el resto. Sin primer mazo en este dispositivo, «?».
function trackReview() {
  let week = '?';
  try {
    const first = Number(localStorage.getItem('bookreader_track_first_deck'));
    if (first > 0) week = String(Math.min(4, Math.floor((Date.now() - first) / (7 * 864e5))));
  } catch { /* sin storage */ }
  window.brTrack?.('Review session', { week });
}

export function open({ decks, title = t('Estudiar'), onClose, onNavigate, gate = false } = {}) {
  close();
  FsrsParams.applyStored();   // parámetros personales (P44 F4), por si llegaron por sync
  trackReview();
  onCloseCb = onClose || null;
  onNavigateCb = onNavigate || null;
  const built = buildQueue(decks, { now: Date.now(), newLimit: newLimit(), locked: gate ? lastLocker : undefined });
  queue = built.queue;
  held = built.held;
  waiting = built.waiting;
  undoStack = [];
  done = 0;
  graded = 0;
  firstTry = 0;
  failedOnce = new Set();
  asked = 0;
  sessionBooks = new Set((decks || []).map(d => d.bookId).filter(Boolean));
  probe = null;
  startedAt = Date.now();
  streakAtStart = Srs.currentStreak(Storage.get(STREAK_KEY));
  flipped = false;
  editing = false;
  animating = false;

  overlay = document.createElement('div');
  overlay.id = 'ai-study';
  overlay.className = 'ai-onboarding study-screen';
  overlay.innerHTML = `
    <div class="ai-ob-card study-card" role="dialog" aria-modal="true" aria-label="${t('Modo Estudiar')}">
      <div class="study-progress" aria-hidden="true"><span></span></div>
      <div class="study-head">
        <span class="study-title">${escapeHtml(title)}</span>
        <span class="study-streakchip" aria-live="polite"></span>
        <button class="study-goal" title="${t('Meta diaria')}" aria-label="${t('Meta diaria')}">
          <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" class="study-goal-track"/><circle cx="18" cy="18" r="15" class="study-goal-fill"/></svg>
          <span class="study-goal-n" aria-live="polite"></span>
        </button>
        <span class="study-left" aria-live="polite"></span>
        <div class="study-tools"></div>
        <button class="ai-ob-close" title="${t('Cerrar')}" aria-label="${t('Cerrar')}">${icon('xmark', { size: 'lg' })}</button>
      </div>
      <div class="study-body"></div>
      <div class="study-foot"></div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('.ai-ob-close').addEventListener('click', close);
  overlay.querySelector('.study-goal').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleGoalPop();
  });
  document.addEventListener('keydown', onKey);
  renderCard();
  // P55: la pregunta de comprobación se prepara en segundo plano; entra tras las primeras tarjetas.
  if (gate && LLM.hasKey()) startProbe(overlay);
  // Filtro fresco de capítulos leídos: si cambia la cola y aún no se ha puesto ninguna nota, se
  // rehace (lo normal es que el guardado ya estuviera al día y no cambie nada).
  const session = overlay;
  if (gate) loadLocker().then((locked) => {
    if (overlay !== session || graded || flipped || editing) return;
    const fresh = buildQueue(decks, { now: Date.now(), newLimit: newLimit(), locked });
    if (fresh.waiting === waiting && fresh.queue.length === queue.length) return;
    queue = fresh.queue;
    held = fresh.held;
    waiting = fresh.waiting;
    renderCard();
  });
}

export function isOpen() { return !!overlay && !minimized; }

// F2 · Saltar al libro MINIMIZA la sesión, no la mata (la navegación es SPA): se oculta el
// overlay y un chip permite volver con la cola intacta.
function minimize() {
  if (!overlay || minimized) return;
  minimized = true;
  overlay.hidden = true;
  document.removeEventListener('keydown', onKey);
  renderChip();
}

function restore() {
  if (!overlay || !minimized) return;
  minimized = false;
  overlay.hidden = false;
  document.addEventListener('keydown', onKey);
  removeChip();
}

function renderChip() {
  removeChip();
  chip = document.createElement('div');
  chip.className = 'ai-taskchip is-study';
  chip.innerHTML = `<span class="ai-taskchip-dot" aria-hidden="true">${icon('cards', { size: 'sm' })}</span>
    <span class="ai-taskchip-label"></span>
    <button class="ai-taskchip-x" title="${t('Terminar repaso')}" aria-label="${t('Terminar repaso')}">${icon('xmark', { size: 'sm' })}</button>`;
  chip.querySelector('.ai-taskchip-label').textContent =
    t('Volver al repaso · {n} pendiente{s}', { n: queue.length, s: queue.length === 1 ? '' : 's' });
  chip.querySelector('.ai-taskchip-x').onclick = (e) => { e.stopPropagation(); close(); };
  chip.onclick = restore;
  document.body.appendChild(chip);
}

function removeChip() {
  if (chip) { chip.remove(); chip = null; }
}

function close() {
  abortSketchReview();
  abortWhy();
  finishProbe();
  document.removeEventListener('keydown', onKey);
  if (overlay) { overlay.remove(); overlay = null; }
  minimized = false;
  removeChip();
  queue = [];
  held = [];
  waiting = 0;
  undoStack = [];
  editing = false;
  draft = null;                // un intento que espera veredicto se sigue escribiendo solo
  passageCache.clear();        // el texto anotado de un libro son MB: no sobrevive a la sesión
  syncBadge();
  if (onCloseCb) { const cb = onCloseCb; onCloseCb = null; cb(); }
}

function typingInRecall(e) {
  return e.target && e.target.closest && e.target.closest('.study-recall-input');
}

// La caja de la duda (P46) maneja su propio Intro; aquí solo se aparta para que escribir
// «2» no califique la tarjeta a media frase.
function typingInWhy(e) {
  return e.target && e.target.closest && e.target.closest('.study-why-input');
}

function onKey(e) {
  if (!overlay) return;
  if (probeOnScreen()) { onProbeKey(e); return; }
  // Editando: el teclado es del editor (Escape cancela la edición, no la sesión).
  if (editing) { if (e.key === 'Escape') { e.preventDefault(); renderCard(); } return; }
  // Escribiendo la respuesta: Intro (sin mayúsculas) comprueba; el resto es texto.
  if (typingInRecall(e)) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); flip(); }
    if (e.key === 'Escape') { e.preventDefault(); e.target.blur(); }
    return;
  }
  if (typingInWhy(e)) {
    if (e.key === 'Escape') { e.preventDefault(); e.target.blur(); }
    return;
  }
  if (e.key === 'Escape') { close(); return; }
  if ((e.key === 'z' || e.key === 'Z') && undoStack.length) { e.preventDefault(); undo(); return; }
  const current = queue[0];
  if (!current || animating) return;
  if (!flipped && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); flip(); return; }
  const cur = current.deck.cards[current.idx];
  if (!flipped && cur && cur.type === 'mcq' && /^[1-4]$/.test(e.key)) {
    const id = ensureDraft(current.deck, current.idx).order?.[Number(e.key) - 1];
    if (id) { e.preventDefault(); pickOption(id); }
    return;
  }
  if (flipped && e.key === '?' && LLM.hasKey()) { e.preventDefault(); openWhy(); return; }
  if (flipped) {
    // Las cuatro teclas valen siempre; en modo simple el 2 también es «bien».
    const map = gradingMode() === 'full'
      ? { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' }
      : { 1: 'again', 2: 'good', 3: 'good', 4: 'easy' };
    if (map[e.key]) { e.preventDefault(); gradeCurrent(map[e.key]); }
  }
}

// ---- Render de la tarjeta -------------------------------------------------------

// Cloze {{cN::respuesta(::pista)}} → hueco en el frente; revelado resaltado al voltear.
// CLOZE_RE vive en cloze-check.js: el comparador de P42 y el render leen los MISMOS huecos.

// Nota: el replace corre sobre el texto YA escapado, así que los grupos capturados llegan
// escapados — insertarlos tal cual es seguro.
function frontHtml(card, d = null) {
  if (card.type === 'mcq') return mcqFrontHtml(card, d);
  const inner = card.type === 'cloze'
    ? escapeHtml(card.front).replace(CLOZE_RE, (_, _ans, hint) =>
      `<span class="study-cloze">[${hint || '…'}]</span>`)
    : escapeHtml(card.front) + visualHtml(card, 'front');
  // Un ÚNICO hijo para .study-q: en modern.css es un flex row (centrado vertical) y los
  // fragmentos de un cloze como items sueltos se repartían en columnas estrechas a los
  // lados del hueco. Como un solo item, el texto fluye en línea y el hueco es inline.
  return `<span class="study-qtext">${inner}</span>`;
}

// ---- Pregunta con distractores (P43 F4b) ------------------------------------------
// Las opciones salen en el orden barajado del borrador (estable mientras la tarjeta está a la
// vista y distinto en cada repaso, por `reps`). Elegir una ES girar: compromiso antes de ver.
// Las teclas 1–4 eligen. Al girar se ven todas con su porqué; la cita va en «Ver el pasaje».
function mcqOrder(card) {
  const options = Array.isArray(card.options) ? card.options : [];
  return shuffledOptions({ id: card.uid || card.front, stem: card.front, options }, card.srs?.reps || 0).map((o) => o.id);
}

function mcqFrontHtml(card, d) {
  const order = d?.order || mcqOrder(card);
  const byId = new Map((card.options || []).map((o) => [o.id, o]));
  const opts = order.map((id, i) => `<button type="button" class="study-mcq-opt" data-opt="${escapeHtml(id)}"><kbd>${i + 1}</kbd><span>${escapeHtml(byId.get(id)?.text || '')}</span></button>`).join('');
  return `<div class="study-qtext study-mcq-q"><p class="study-mcq-stem">${escapeHtml(card.front)}</p><div class="study-mcq" role="group" aria-label="${t('Opciones')}">${opts}</div></div>`;
}

function mcqBackHtml(card, d) {
  const order = d?.order || mcqOrder(card);
  const byId = new Map((card.options || []).map((o) => [o.id, o]));
  const items = order.map((id) => {
    const o = byId.get(id);
    if (!o) return '';
    const cls = o.correct ? ' is-right' : id === d?.choice ? ' is-wrong' : '';
    const tag = o.correct ? t('Correcta') : id === d?.choice ? t('Tu respuesta') : '';
    return `<li class="study-mcq-fb${cls}"><div class="study-mcq-fb-h">${escapeHtml(o.text)}${tag ? ` <span class="study-mcq-tag">${tag}</span>` : ''}</div><p>${escapeHtml(o.feedback || '')}</p></li>`;
  }).join('');
  return `<ul class="study-mcq-list">${items}</ul>`;
}

function pickOption(id) {
  if (!overlay || flipped || !queue.length || animating) return;
  const { deck, idx } = queue[0];
  const d = ensureDraft(deck, idx);
  d.choice = id;
  flip();
}

// ---- Tarjetas visuales (WU6) --------------------------------------------------
// Tres tipos, un mismo contrato (visual-deck.js): oclusión (figura + caja), diagrama
// (SVG con la respuesta tapada) y dibujo (lienzo + rúbrica). La figura NUNCA viaja en
// la tarjeta: `figureKey` apunta al artefacto y se monta ASÍNCRONO (mountOcclusion);
// el SVG llega de un modelo y puede venir por sync, así que SIEMPRE pasa por
// sanitizeSvg antes de tocar el DOM — si no valida, placeholder, nunca inyección.
function visualHtml(card, state) {
  if (card.type === 'occlusion') {
    const masked = state === 'front';
    return `<div class="study-fig is-loading" data-figkey="${escapeHtml(card.figureKey || '')}" data-occl="${masked ? 'masked' : 'hl'}" aria-busy="true"></div>`;
  }
  if (card.type === 'diagram') {
    return `<div class="study-diagram">${diagramSvgHtml(card, state === 'front')}</div>`;
  }
  if (card.type === 'drawing' && state === 'front') {
    return `<div class="study-draw">
      <canvas class="study-draw-canvas" aria-label="${t('Zona para dibujar tu respuesta antes de girar la tarjeta')}"></canvas>
      <div class="study-draw-bar">
        <button type="button" class="study-draw-undo">${t('Deshacer')}</button>
        <button type="button" class="study-draw-clear">${t('Limpiar')}</button>
      </div>
    </div>`;
  }
  return '';
}

// SVG del diagrama, ya saneado. `mask` (frente) reemplaza el label del nodo de respuesta
// por «?»; el dorso lo muestra intacto (el highlight lo puso el prompt que lo generó).
// NUNCA inyecta el markup crudo: sanitizeSvg rechaza <script>, on*, javascript: y
// <foreignObject>; si no valida, placeholder silencioso.
function diagramSvgHtml(card, mask) {
  const check = sanitizeSvg(card.svg, { answerNodeId: card.answerNodeId || '' });
  if (!check.ok) return `<p class="study-fig-empty">${t('El diagrama no se pudo mostrar en este dispositivo')}</p>`;
  if (!mask || !card.answerNodeId) return check.svg;
  let doc;
  try { doc = new DOMParser().parseFromString(check.svg, 'image/svg+xml'); } catch { return check.svg; }
  const root = doc.documentElement;
  const all = [root, ...root.getElementsByTagName('*')];
  const target = all.find(el => el.getAttribute && el.getAttribute('id') === card.answerNodeId);
  if (!target) return check.svg;
  const texts = [target, ...target.getElementsByTagName('*')]
    .filter(el => el.localName === 'text' || el.localName === 'tspan');
  if (texts.length) texts.forEach((el, i) => { el.textContent = i === 0 ? '?' : ''; });
  else target.textContent = '?';
  target.classList?.add('study-answer-node');
  try { return new XMLSerializer().serializeToString(root); } catch { return check.svg; }
}

// Monta la figura de una tarjeta de oclusión dentro de su slot (frente o dorso).
// La caja se posiciona en PORCENTAJES del contenedor de la imagen: sirve para cualquier
// tamaño renderizado. Dimensiones: primero las persistidas del artefacto; si faltan
// (figuras viejas), se miden naturalWidth/naturalHeight al cargar. Sin figura o sin
// imagen legible: placeholder visible — nunca un <img> roto.
async function mountOcclusion(slot, bookId, card) {
  if (!slot || slot.dataset.mounted) return;
  slot.dataset.mounted = '1';
  const hl = slot.dataset.occl === 'hl';
  let fig = null;
  try {
    const arts = bookId ? await DB.getArtifacts(bookId) : [];
    // El resultado vive anidado en `result` (mismo layout que getFigures en figures.js:
    // { key, ...result }); aplanamos para leer dataUrl/width/height directo.
    const art = (arts || []).find(a => a && a.key === card.figureKey) || null;
    fig = art && art.result && typeof art.result === 'object' ? { ...art.result, key: art.key } : null;
  } catch { /* store caído o índice ausente: vale el placeholder */ }
  // Mientras se leía el artefacto la sesión pudo pasar a otra tarjeta (o el slot
  // desmontarse): no pintar sobre la tarjeta equivocada.
  if (!slot.isConnected || queue[0]?.deck.cards[queue[0].idx] !== card) return;
  const dataUrl = fig && typeof fig.dataUrl === 'string' ? fig.dataUrl : '';
  if (!dataUrl) {
    slot.removeAttribute('aria-busy');
    slot.classList.remove('is-loading');
    slot.innerHTML = `<p class="study-fig-empty">${t('La figura no está disponible en este dispositivo')}</p>`;
    return;
  }
  const img = document.createElement('img');
  img.className = 'study-fig-img';
  img.alt = '';
  // Draggable nativo off: un arrastre sobre la figura tenía que ser un swipe de repaso,
  // no un drag de imagen del navegador (que cancelaba la secuencia de pointers).
  img.draggable = false;
  img.setAttribute('role', 'img');
  img.setAttribute('aria-label', t('Figura del libro con una zona señalada'));
  const box = document.createElement('div');
  box.className = `study-occl${hl ? ' is-hl' : ''}`;
  box.innerHTML = '<span class="study-occl-mark" aria-hidden="true">?</span>';
  box.setAttribute('aria-label', hl
    ? t('Zona de la respuesta, ya revelada')
    : t('Zona tapada: pensá qué etiqueta esconde la caja'));
  slot.textContent = '';
  slot.appendChild(img);
  slot.appendChild(box);
  slot.removeAttribute('aria-busy');
  slot.classList.remove('is-loading');
  const bb = card.bbox;
  const place = (w, h) => {
    if (!w || !h || !bb || ![bb.x, bb.y, bb.w, bb.h].every(Number.isFinite)) return;
    box.style.left = `${bb.x / w * 100}%`;
    box.style.top = `${bb.y / h * 100}%`;
    box.style.width = `${bb.w / w * 100}%`;
    box.style.height = `${bb.h / h * 100}%`;
  };
  const w = Number.isFinite(fig.width) && fig.width > 0 ? fig.width : 0;
  const h = Number.isFinite(fig.height) && fig.height > 0 ? fig.height : 0;
  if (w && h) place(w, h);
  else img.addEventListener('load', () => place(img.naturalWidth, img.naturalHeight), { once: true });
  img.addEventListener('error', () => {
    slot.innerHTML = `<p class="study-fig-empty">${t('La figura no está disponible en este dispositivo')}</p>`;
  }, { once: true });
  img.src = dataUrl;
}

// Monta los slots visuales asíncronos que queden pendientes dentro de `root` (una cara
// de la tarjeta). Los diagramas y el lienzo son síncronos; solo la figura espera al store.
function mountVisuals(root, deck, card) {
  if (!root || !card || card.type !== 'occlusion') return;
  const slot = root.querySelector('.study-fig[data-figkey]');
  if (slot) mountOcclusion(slot, deck?.bookId, card);
}

// Lienzo de dibujo: las trazas ACUMULAN. Un trazo (array de puntos normalizados 0..1)
// se abre en pointerdown, crece en pointermove y el redibujado repite SIEMPRE todas las
// trazas más la en curso — redibujar solo la actual borraría las anteriores al empezar
// la segunda. Las coordenadas normalizadas sobreviven a cambios de tamaño del canvas.
// `_strokes` queda expuesto en el elemento para unidades posteriores (corrección del
// boceto con visión).
function wireDrawingCanvas(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const strokes = [];
  canvas._strokes = strokes;
  let current = null;
  const ink = () => {
    const c = getComputedStyle(canvas).color;
    return c && c !== 'rgba(0, 0, 0, 0)' ? c : '#1d1d1f';
  };
  const drawStroke = (s, idx) => {
    if (!s.length) return;
    // Con revisión en pantalla (_match) cada traza se repinta con el color de SU paso;
    // las que ningún paso reclamó van gris punteadas (el estudiante ve qué le faltó).
    const match = canvas._match || null;
    const stepIdx = match && idx in match ? match[idx] : null;
    if (match) {
      ctx.strokeStyle = stepIdx == null ? SKETCH_GREY : SKETCH_COLORS[stepIdx % SKETCH_COLORS.length];
      ctx.setLineDash(stepIdx == null ? [7, 5] : []);
    } else {
      ctx.strokeStyle = ink();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    s.forEach((p, i) => {
      const x = p.x * canvas.width, y = p.y * canvas.height;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const redraw = () => {
    const dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 2.5 * dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ink();
    strokes.forEach((s, i) => drawStroke(s, i));
  };
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    redraw();
  };
  const addPoint = (e) => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height || !current) return;
    current.push({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
    redraw();   // TODAS las trazas + la en curso, en cada movimiento
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (current) return;
    canvas.setPointerCapture?.(e.pointerId);
    current = [];
    strokes.push(current);
    addPoint(e);
  });
  canvas.addEventListener('pointermove', (e) => { if (current) addPoint(e); });
  const end = () => { current = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  // Los botones viven junto al canvas: deshacer saca la última traza, limpiar vacía todo.
  const bar = canvas.closest('.study-draw')?.querySelector('.study-draw-bar');
  bar?.querySelector('.study-draw-undo')?.addEventListener('click', (e) => {
    e.stopPropagation();
    strokes.pop();
    redraw();
  });
  bar?.querySelector('.study-draw-clear')?.addEventListener('click', (e) => {
    e.stopPropagation();
    strokes.length = 0;
    redraw();
  });
  resize();
  // Repintado por colores de la revisión (WU7): la revisión pasa el mapa traza → paso
  // y el canvas queda pintado así. `_match` queda expuesto para tests.
  canvas._paint = (match) => { canvas._match = match || null; redraw(); };
}

// ---- Revisión del boceto con visión (WU7) ---------------------------------------

// JPEG chico del canvas (máx 640 px el lado MAYOR): reescala en un canvas offscreen,
// no manda el canvas entero a resolución completa.
function sketchDataUrl(canvas) {
  const scale = Math.min(1, SKETCH_IMAGE_MAX_PX / Math.max(canvas.width, canvas.height));
  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.round(canvas.width * scale));
  off.height = Math.max(1, Math.round(canvas.height * scale));
  off.getContext('2d').drawImage(canvas, 0, 0, off.width, off.height);
  return off.toDataURL('image/jpeg', 0.85);
}

// Trazas normalizadas 0..1 → píxeles del canvas: el prompt de la revisión informa
// cajas delimitadoras en píxeles, como la imagen que acompaña.
function sketchStrokesInPixels(canvas) {
  return (canvas._strokes || []).map(s => s.map(p => ({ x: p.x * canvas.width, y: p.y * canvas.height })));
}

// Revisa el boceto de la tarjeta de dibujo contra la rúbrica y pinta el veredicto.
// Sin modelo de visión no hay red: nota corta y la rúbrica ordenada de siempre.
async function runSketchReview(card) {
  const a = overlay?.querySelector('.study-a');
  const host = a?.querySelector('.study-review');
  if (!host) return;
  const canvas = overlay.querySelector('.study-draw-canvas');
  const strokes = (canvas && canvas._strokes) || [];
  if (!strokes.length) return;   // sin boceto no hay qué revisar: la rúbrica sola alcanza
  if (!LLM.hasVision()) {
    host.hidden = false;
    host.innerHTML = `<p class="study-review-note">${t('La revisión del boceto necesita un modelo de visión configurado.')}</p>`;
    return;
  }
  abortSketchReview();
  const ctl = new AbortController();
  sketchCtl = ctl;
  host.hidden = false;
  host.innerHTML = `<p class="study-review-wait">${icon('sparkles', { size: 'sm' })} ${t('El agente está revisando tu boceto…')}</p>`;
  try {
    const { review } = await reviewDrawing({
      dataUrl: sketchDataUrl(canvas),
      strokes: sketchStrokesInPixels(canvas),
      plan: Array.isArray(card.steps) ? card.steps : [],
      question: card.front || '',
      signal: ctl.signal,
    });
    // Guardia de carrera (patrón mountOcclusion): mientras esperábamos la sesión pudo
    // pasar a otra tarjeta o cerrarse — nunca pintar sobre la tarjeta equivocada.
    if (!overlay || !flipped || queue[0]?.deck.cards[queue[0].idx] !== card) return;
    if (!review || !review.steps.length) throw new Error('empty review');
    paintSketchReview(host, canvas, review);
  } catch (e) {
    if (e && e.name === 'AbortError') return;   // cancelada: la tarjeta ya no está
    if (!overlay || !flipped || queue[0]?.deck.cards[queue[0].idx] !== card) return;
    // La revisión nunca rompe el estudio: nota tenue y la rúbrica sigue visible.
    host.innerHTML = `<p class="study-review-note">${t('No se pudo revisar el boceto.')}</p>`;
  } finally {
    if (sketchCtl === ctl) sketchCtl = null;
  }
}

// Pinta el veredicto: cabecera (pasos detectados + comentario del modelo), filas de la
// rúbrica con color y nº de traza, y el recoloreado de las trazas en el canvas (cada
// traza con el color de su paso; las que ningún paso reclamó, gris punteado).
function paintSketchReview(host, canvas, review) {
  const rows = review.steps;
  // Mapa traza → paso (lo que expone `canvas._match`): la PRIMERA fila que reclama
  // cada traza gana (dos pasos con la misma traza serían un error del modelo).
  const match = {};
  rows.forEach((r, si) => {
    if (r.detected && Number.isInteger(r.stroke) && r.stroke >= 1 && !(r.stroke - 1 in match)) {
      match[r.stroke - 1] = si;
    }
  });
  if (canvas) canvas._paint?.(match);   // deja `canvas._match = match` para tests
  const detected = rows.reduce((n, r, si) =>
    n + (r.detected && Number.isInteger(r.stroke) && match[r.stroke - 1] === si ? 1 : 0), 0);
  host.hidden = false;
  host.innerHTML = `
    <div class="study-review-head">
      <b>${t('Detecté {n} de {m} pasos', { n: detected, m: rows.length })}</b>
      ${review.comment ? `<span class="study-review-comment">${escapeHtml(review.comment)}</span>` : ''}
    </div>`;
  const ol = overlay?.querySelector('.study-a .study-steps');
  if (!ol) return;
  ol.classList.add('is-review');
  ol.innerHTML = rows.map((r, si) => {
    const strokeIdx = r.detected && Number.isInteger(r.stroke) && r.stroke >= 1 ? r.stroke - 1 : null;
    const matched = strokeIdx != null && match[strokeIdx] === si;
    const color = matched ? SKETCH_COLORS[si % SKETCH_COLORS.length] : 'transparent';
    return `<li${matched ? '' : ' class="is-miss"'}>
      <span class="study-step-dot" aria-hidden="true" style="background:${color}"></span>
      <span class="study-step-name">${escapeHtml(r.name)}</span>
      <span class="study-step-status">${matched ? t('trazo {n}', { n: strokeIdx + 1 }) : t('no detectado')}</span>
    </li>`;
  }).join('');
}

function backHtml(card) {
  if (card.type === 'cloze') {
    const revealed = escapeHtml(card.front).replace(CLOZE_RE, (_, ans) =>
      `<span class="study-cloze is-revealed">${ans}</span>`);
    return revealed + (card.back ? `<div class="study-extra">${escapeHtml(card.back)}</div>` : '');
  }
  if (card.type === 'occlusion') {
    // Misma figura con la caja en estado «revelada» (sin texto dentro) + respuesta + dato.
    return visualHtml(card, 'back')
      + (card.occludedLabel ? `<div class="study-occl-answer">${escapeHtml(card.occludedLabel)}</div>` : '')
      + (card.back ? `<div class="study-extra">${escapeHtml(card.back)}</div>` : '');
  }
  if (card.type === 'diagram') {
    return visualHtml(card, 'back')
      + (card.back ? `<div class="study-extra">${escapeHtml(card.back)}</div>` : '');
  }
  if (card.type === 'drawing') {
    const steps = Array.isArray(card.steps) ? card.steps : [];
    return `<div class="study-review" hidden></div>`
      + (steps.length ? `<ol class="study-steps">${steps.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>` : '')
      + (card.back ? `<div class="study-extra">${escapeHtml(card.back)}</div>` : '');
  }
  return escapeHtml(card.back || '');
}

// Cabecera de acciones: deshacer (visible) y un menú «⋯» con editar, reescribir con el
// agente, suspender y borrar. Antes eran tres iconos grises sin texto (el ojo tachado de
// «suspender» no se entendía).
function renderTools() {
  const host = overlay?.querySelector('.study-tools');
  if (!host) return;
  const hasCard = !editing && !!queue.length;
  const item = (act, ico, label) =>
    `<button class="study-menu-item" data-act="${act}" role="menuitem">${icon(ico, { size: 'md' })}<span>${label}</span></button>`;
  host.innerHTML =
    (undoStack.length ? `<button class="icon-btn study-tool" data-act="undo" title="${t('Deshacer la última nota')} (Z)" aria-label="${t('Deshacer la última nota')}">${icon('undo', { size: 'md' })}</button>` : '') +
    (hasCard ? `<button class="icon-btn study-tool study-more" aria-haspopup="menu" aria-expanded="false" title="${t('Más acciones')}" aria-label="${t('Más acciones')}">${icon('ellipsis', { size: 'lg' })}</button>
      <div class="study-menu" role="menu" hidden>
        ${item('edit', 'pencil', t('Editar la tarjeta'))}
        ${LLM.hasKey() && queue[0]?.deck.cards[queue[0].idx]?.type !== 'mcq' ? item('rewrite', 'sparkles', t('Reescribir con el agente')) : ''}
        ${item('suspend', 'eye-off', t('Suspender: no volver a mostrarla'))}
        ${item('delete', 'trash', t('Borrar la tarjeta'))}
      </div>` : '');
  host.onclick = (e) => {
    const more = e.target.closest('.study-more');
    const menu = host.querySelector('.study-menu');
    if (more && menu) {
      menu.hidden = !menu.hidden;
      more.setAttribute('aria-expanded', String(!menu.hidden));
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (menu) menu.hidden = true;
    if (b.dataset.act === 'undo') undo();
    if (b.dataset.act === 'edit') renderEditor();
    if (b.dataset.act === 'rewrite') rewriteCurrent();
    if (b.dataset.act === 'suspend') suspendCurrent();
    if (b.dataset.act === 'delete') deleteCurrent();
  };
}

function setProgress() {
  const bar = overlay?.querySelector('.study-progress span');
  if (!bar) return;
  const total = done + queue.length;
  bar.style.width = total ? `${Math.round((done / total) * 100)}%` : '100%';
}

// Cabecera de la tarjeta: portada en miniatura + libro · capítulo, en el color del libro.
function metaHtml(deck, card) {
  const where = [deck.name || deck.scope || t('Mazo'), card.chapter].filter(Boolean).join(' · ');
  return `<div class="study-meta"><span class="study-meta-cover" aria-hidden="true"></span><span class="study-deckname">${escapeHtml(where)}</span></div>`;
}

// El color y la portada llegan en asíncrono (se leen de la biblioteca): la tarjeta se pinta ya
// y se tiñe al llegar, si sigue siendo la misma.
function paintLook(deck) {
  const stage = overlay?.querySelector('.study-stage');
  if (!stage || !deck.bookId) return;
  bookLook(deck.bookId).then(({ accent, cover }) => {
    if (!overlay || overlay.querySelector('.study-stage') !== stage) return;
    stage.style.setProperty('--book', accent);
    overlay.querySelector('.study-card').style.setProperty('--book', accent);
    stage.querySelectorAll('.study-meta-cover').forEach((el) => {
      if (cover) { el.style.backgroundImage = `url("${cover}")`; el.classList.add('has-cover'); }
    });
  });
}

// La racha se ve en los primeros 3 segundos de sesión (lección de retención de Duolingo:
// la gente que abandona nunca llega a la pantalla final, así que la racha solo al cerrar no
// motiva a nadie). «En riesgo» = la racha sigue viva pero HOY todavía no repasaste: mejor
// avisar ahora que lamentar mañana.
function refreshHead() {
  const el = overlay?.querySelector('.study-streakchip');
  if (!el) return;
  const streak = Srs.currentStreak(Storage.get(STREAK_KEY));
  el.innerHTML = `${icon('flame', { size: 'sm' })}<b>${streak}</b>`;
  el.setAttribute('aria-label', t('Racha de {n} día{s}', { n: streak, s: streak === 1 ? '' : 's' }));
  el.classList.toggle('is-zero', !streak);
  el.classList.toggle('is-risky', streak > 0 && !reviewsToday());
  // Anillo de meta: repaso de hoy / meta elegida. Se llena aunque la sesión se cierre:
  // es la promesa del día, no de la sesión.
  const goalEl = overlay?.querySelector('.study-goal');
  if (goalEl) {
    const today = reviewsToday();
    const goal = dailyGoal();
    const fill = goalEl.querySelector('.study-goal-fill');
    fill.style.strokeDasharray = String(GOAL_C);
    fill.style.strokeDashoffset = (GOAL_C * (1 - Math.min(1, today / goal))).toFixed(1);
    goalEl.querySelector('.study-goal-n').textContent = `${today}/${goal}`;
    goalEl.classList.toggle('is-done', today >= goal);
  }
}

// Popover para cambiar la meta (±5, 5–200). Nada de pantallas de ajustes: la meta se
// ajusta donde se ve. El click fuera la cierra.
function toggleGoalPop() {
  overlay?.querySelector('.study-goal-pop')?.remove();
  const btn = overlay?.querySelector('.study-goal');
  if (!btn) return;
  const pop = document.createElement('div');
  pop.className = 'study-goal-pop';
  const paint = () => {
    pop.innerHTML = `
      <button class="study-goal-less" aria-label="${t('Menos')}">−</button>
      <span class="study-goal-v"><b>${dailyGoal()}</b> ${t('al día')}</span>
      <button class="study-goal-more" aria-label="${t('Más')}">+</button>`;
    pop.querySelector('.study-goal-less').onclick = () => { setDailyGoal(dailyGoal() - GOAL_STEP); paint(); refreshHead(); };
    pop.querySelector('.study-goal-more').onclick = () => { setDailyGoal(dailyGoal() + GOAL_STEP); paint(); refreshHead(); };
  };
  paint();
  btn.appendChild(pop);
  setTimeout(() => {
    const off = (ev) => {
      if (!pop.isConnected || ev.target.closest?.('.study-goal')) return;
      pop.remove();
      document.removeEventListener('click', off);
    };
    document.addEventListener('click', off);
  });
}

function renderCard() {
  const b = overlay?.querySelector('.study-body');
  const f = overlay?.querySelector('.study-foot');
  const left = overlay?.querySelector('.study-left');
  if (!b || !f) return;
  abortSketchReview();   // nueva tarjeta: la revisión del boceto anterior ya no pinta
  abortWhy();
  editing = false;
  animating = false;
  recallText = '';
  suggested = null;
  setProgress();
  refreshHead();

  if (probeDue()) { renderProbe(b, f, left); return; }
  if (!queue.length) { renderDone(b, f, left); renderTools(); return; }
  left.textContent = t('{n} pendiente{s}', { n: queue.length, s: queue.length === 1 ? '' : 's' });

  const { deck, idx } = queue[0];
  const card = deck.cards[idx];
  const dr = ensureDraft(deck, idx);
  if (card.type === 'mcq' && !dr.order) dr.order = mcqOrder(card);
  flipped = false;
  const behind = Math.min(queue.length - 1, 3);
  b.innerHTML = `
    <div class="study-stage">
      <div class="study-stack" aria-hidden="true">${'<span></span>'.repeat(behind)}</div>
      <div class="study-card3d" tabindex="-1">
        <div class="study-face study-face--front">
          ${metaHtml(deck, card)}
          ${leechHtml(card)}
          <div class="study-q">${frontHtml(card, dr)}</div>
          <p class="study-tap">${t('Toca la tarjeta para girarla')}</p>
        </div>
        <div class="study-face study-face--back">
          ${metaHtml(deck, card)}
          <div class="study-qmini">${card.type === 'cloze' ? '' : escapeHtml(card.front)}</div>
          <div class="study-a" hidden></div>
          <div class="study-feedback" hidden></div>
          <div class="study-why" hidden></div>
        </div>
      </div>
    </div>`;
  renderFrontFoot(b, f);
  b.querySelector('.study-card3d').addEventListener('click', (e) => {
    // El canvas es para dibujar, no para girar: un trazo no voltea la tarjeta. Y el toque
    // es un TOGGLE: con la tarjeta girada, tap vuelve al frente (unflip). El avance sigue
    // siendo solo por nota: botones de grade, teclas 1..4 o swipe con la tarjeta girada.
    // `details` (el pasaje plegado) igual que en wireSwipe: abrir/cerrar el pasaje NO es
    // girar — el summary dentro de .study-a burbujeaba y deshacía el flip con el pasaje
    // dentro, que es justo lo que el usuario quería ver.
    // La duda (P46) tampoco: su respuesta se lee y se selecciona sin perder la tarjeta.
    if (e.target.closest('button, a, details, summary, textarea, canvas, .study-why')) return;
    if (!flipped) flip(); else unflip();
  });
  b.querySelector('.study-mcq')?.addEventListener('click', (e) => {
    const o = e.target.closest('[data-opt]');
    if (o) pickOption(o.dataset.opt);
  });
  wireSwipe(b.querySelector('.study-card3d'));
  wireDrawingCanvas(b.querySelector('.study-draw-canvas'));
  mountVisuals(b.querySelector('.study-face--front'), deck, card);
  paintLook(deck);
  renderTools();
}

// Aviso de leech: no suspende sola; propone el arreglo, que casi siempre es reformularla.
function leechHtml(card) {
  if (!Srs.isLeech(card)) return '';
  return `<div class="study-leech">${icon('warning', { size: 'sm' })}
    <span>${t('La has fallado {n} veces. Suele ser señal de que la tarjeta está mal formulada, no de que el tema sea difícil: edítala o suspéndela.', { n: card.srs.lapses })}</span>
    ${LLM.hasKey() ? `<button class="study-leech-fix" data-act="rewrite">${icon('sparkles', { size: 'sm' })} ${t('Reescribir con el agente')}</button>` : ''}
  </div>`;
}

// ---- Editar / reescribir / suspender / borrar la tarjeta actual ------------------

// Editor inline: los mismos dos campos de la vista de revisión, sin salir del repaso. En
// cloze se edita el TEXTO CRUDO (con {{c1::…}}). `draft` prellena (p. ej. con lo que propone
// el agente) sin guardar: el usuario confirma.
function renderEditor(draft = null) {
  if (!queue.length) return;
  const b = overlay?.querySelector('.study-body');
  const f = overlay?.querySelector('.study-foot');
  if (!b || !f) return;
  editing = true;
  const { deck, idx } = queue[0];
  const card = deck.cards[idx];
  const front = draft ? draft.front : card.front;
  const back = draft ? draft.back : (card.back || '');
  b.innerHTML = `
    <div class="study-stage study-stage--edit">
      ${draft ? `<p class="study-draft-note">${icon('sparkles', { size: 'sm' })} ${t('Propuesta del agente a partir del pasaje. Revísala y guarda.')}</p>` : ''}
      <div class="study-edit">
        <label class="fc-label">${card.type === 'cloze' ? t('Frase con huecos') : t('Pregunta')}</label>
        <div class="fc-front study-edit-f" contenteditable="true" spellcheck="false">${escapeHtml(front)}</div>
        <label class="fc-label">${card.type === 'cloze' ? t('Extra (opcional)') : t('Respuesta')}</label>
        <div class="fc-back study-edit-b" contenteditable="true" spellcheck="false">${escapeHtml(back)}</div>
      </div>
    </div>`;
  f.innerHTML = `
    <div class="study-editbar">
      <button class="ai-ob-back study-edit-cancel">${t('Cancelar')}</button>
      <button class="btn btn--primary primary-btn study-edit-save">${t('Guardar')}</button>
    </div>`;
  f.querySelector('.study-edit-cancel').addEventListener('click', renderCard);
  f.querySelector('.study-edit-save').addEventListener('click', () => {
    const nf = b.querySelector('.study-edit-f').innerText.trim();
    if (!nf) return;                                   // sin frente no hay tarjeta
    patchCurrent({ front: nf, back: b.querySelector('.study-edit-b').innerText.trim() });
    renderCard();
  });
  b.querySelector('.study-edit-f').focus();
  renderTools();
}

// Reescribir con el agente: las tarjetas las escribe un LLM y la que se falla una y otra vez
// suele estar mal formulada. El agente la reformula a partir de su pasaje y la propuesta se
// abre en el editor para confirmarla.
// `doubt` (P46): la duda que surgió al repasarla y lo que contestó el agente. Una duda suele
// decir que a la tarjeta le falta explicación, así que el encargo cambia: misma pregunta,
// dorso que resuelva la duda.
async function rewriteCurrent(doubt = null) {
  if (!queue.length || !LLM.hasKey()) return;
  const { deck, idx } = queue[0];
  const card = deck.cards[idx];
  const b = overlay?.querySelector('.study-body');
  if (b) b.insertAdjacentHTML('afterbegin', `<p class="study-working">${icon('sparkles', { size: 'sm' })} ${doubt ? t('Mejorando la explicación…') : t('Reescribiendo la tarjeta…')}</p>`);
  const passage = await passageOf(deck, card);
  const task = doubt
    ? `Eres un experto en tarjetas de memoria. Al repasar esta tarjeta, el alumno tuvo una DUDA y el profesor se la resolvió. Mejora la tarjeta para que esa duda no vuelva a surgir: conserva la pregunta salvo que sea ambigua y amplía "back" con lo que faltaba, en una o dos frases cortas apoyadas en el pasaje. Mantén el idioma de la tarjeta.`
    : `Eres un experto en tarjetas de memoria. Reescribe esta tarjeta para que sea CLARA y ATÓMICA: una sola pregunta, sin ambigüedad, con una respuesta corta que esté en el pasaje. Mantén el idioma de la tarjeta.`;
  const cloze = doubt
    ? 'Es una tarjeta de HUECOS: conserva "front" con sus huecos {{cN::respuesta}} y pon la explicación en "back".'
    : 'Es una tarjeta de HUECOS: "front" debe ser una frase con UN hueco en formato {{c1::respuesta}} y "back" puede ir vacío.';
  const extra = doubt ? `\n\nDUDA DEL ALUMNO\n${doubt.question || '(¿por qué es esta la respuesta?)'}\n\nRESPUESTA DEL PROFESOR\n${doubt.answer}` : '';
  try {
    const raw = await LLM.chatStream({
      messages: [
        { role: 'system', content:
`${task}
${card.type === 'cloze' ? cloze : '"front" es la pregunta y "back" la respuesta.'}
Devuelve SOLO un JSON: {"front": "...", "back": "..."}` },
        { role: 'user', content: `TARJETA ACTUAL\nfront: ${card.front}\nback: ${card.back || ''}\n\nPASAJE DEL LIBRO\n${passage || '(no disponible)'}${extra}` },
      ],
      maxTokens: 500,
    });
    const m = String(raw || '').match(/\{[\s\S]*\}/);
    const j = m ? JSON.parse(m[0]) : null;
    const front = j && String(j.front || '').trim();
    if (!front || (card.type === 'cloze' && !/\{\{c\d+::/.test(front))) throw new Error('bad');
    renderEditor({ front, back: String(j.back || '').trim() });
  } catch {
    overlay?.querySelector('.study-working')?.remove();
    toastError(t('El agente no pudo reescribirla. Puedes editarla a mano.'));
  }
}

function toastError(msg) {
  const b = overlay?.querySelector('.study-body');
  if (!b) return;
  b.querySelector('.study-working')?.remove();
  b.insertAdjacentHTML('afterbegin', `<p class="study-working is-error">${escapeHtml(msg)}</p>`);
}

// Escribe un parche en la tarjeta actual y lo persiste (array COMPLETO, tombstones
// incluidos: updateDeck lee lo ausente como borrado).
function patchCurrent(patch) {
  const { deck, idx } = queue[0];
  deck.cards[idx] = { ...deck.cards[idx], ...patch };
  if (deck.id) DB.updateDeck(deck.id, { cards: deck.cards });
}

// Saca de la cola TODAS las entradas de una tarjeta (la actual puede estar re-encolada).
function dropFromQueue(deck, idx) {
  queue = queue.filter(e => !(e.deck === deck && e.idx === idx));
  held = held.filter(e => !(e.deck === deck && e.idx === idx));
}

function suspendCurrent() {
  if (!queue.length) return;
  const { deck, idx } = queue[0];
  patchCurrent({ suspended: true });
  dropFromQueue(deck, idx);
  renderCard();
}

async function deleteCurrent() {
  if (!queue.length) return;
  const { deck, idx } = queue[0];
  if (!(await confirmBox('Se borrará esta tarjeta del mazo. No afecta al resto del repaso.',
    { title: 'Borrar tarjeta', okText: 'Borrar', danger: true }))) return;
  if (!queue.length || queue[0].deck !== deck || queue[0].idx !== idx) return;   // cambió mientras confirmaba
  // Tombstone EN SU SITIO: los índices de la cola apuntan a posiciones.
  patchCurrent({ front: '', back: '', deleted: true, deletedAt: Date.now() });
  dropFromQueue(deck, idx);
  renderCard();
}

// ---- Deshacer la última nota (P24 F2) -------------------------------------------

function pushUndo(entry) {
  undoStack.push(entry);
  if (undoStack.length > UNDO_DEPTH) undoStack.shift();
}

function undo() {
  const u = undoStack.pop();
  if (!u) return;
  const card = { ...u.deck.cards[u.idx] };
  if (u.srs) card.srs = u.srs; else delete card.srs;      // volvía a ser NUEVA
  u.deck.cards[u.idx] = card;
  if (u.deck.id) DB.updateDeck(u.deck.id, { cards: u.deck.cards });
  if (u.streak) Storage.set(STREAK_KEY, u.streak); else Storage.remove(STREAK_KEY);
  bumpLog(-1);   // revierte lo que sumó la nota
  retractAttempt(u.attempt);
  queue = u.queue;
  done = u.done;
  graded = u.graded ?? graded;
  firstTry = u.firstTry ?? firstTry;
  renderCard();
}

// ---- Voltear, corregir y notas --------------------------------------------------

async function passageOf(deck, card) {
  if (card.quote) return stripCites(card.quote);
  if (!card.src || !deck.bookId) return '';
  try { return (await passagesFor(deck.bookId)).get(card.src) || ''; } catch { return ''; }
}

function flip() {
  if (!overlay || flipped || !queue.length || animating) return;
  flipped = true;
  const { deck, idx } = queue[0];
  const card = deck.cards[idx];
  const a = overlay.querySelector('.study-a');
  const html = card.type === 'mcq' ? mcqBackHtml(card, ensureDraft(deck, idx)) : backHtml(card);
  a.innerHTML = html;
  a.hidden = !html;
  mountVisuals(a, deck, card);
  const input = overlay.querySelector('.study-recall-input');
  recallText = input ? input.value.trim() : '';
  // P42 F1 · Cómo se respondió: escribiendo o solo mirando. `exact` es la comparación local
  // del hueco (solo cloze y solo con respuesta escrita); no cambia nada de lo que se ve.
  const d = ensureDraft(deck, idx);
  d.mode = recallText ? 'written' : 'reveal';
  d.exact = recallText && card.type === 'cloze' ? clozeExact(card.front, recallText) : null;
  // El TEXTO escrito, para que la medida se pueda re-juzgar fuera de la app con un juez fijo
  // (contrato de P42). Sin él, ninguna decisión sobre cómo puntuar se podría revisar después.
  // Tope de 500: una respuesta de tarjeta es corta, y el registro viaja en sync y backup.
  d.answer = recallText ? recallText.slice(0, 500) : null;
  d.verdict = null;
  d.pending = false;
  // P43 F4b · Opción elegida: se corrige sola (exact) y la nota se sugiere. Sin elegir (girar sin
  // responder) cuenta como «solo mirar», igual que una tarjeta de texto.
  if (card.type === 'mcq' && d.choice) {
    const ok = !!(card.options || []).find((o) => o.id === d.choice)?.correct;
    d.mode = 'choice';
    d.exact = ok;
    d.answer = d.choice;
    suggested = ok ? 'good' : 'again';
  }
  overlay.querySelector('.study-recall')?.remove();
  overlay.querySelector('.study-card3d')?.classList.add('is-flipped');
  overlay.querySelector('.study-card')?.classList.add('is-flipped');

  // El pasaje que respalda la tarjeta, como recorte de página plegable.
  if ((card.src && deck.bookId) || card.quote) showPassage(deck, card);
  if (recallText) checkRecall(deck, card, recallText);
  if (card.type === 'drawing') runSketchReview(card);
  renderWhy(deck, card);
  renderGrades(card);
}

// Pie del FRENTE de la tarjeta: botón «Mostrar respuesta» + bloque de recuerdo cuando hay
// agente. Compartido por renderCard y unflip para que ambas direcciones construyan LO MISMO
// en vez de duplicar el markup. `recall` repone el texto que el alumno ya hubiera escrito.
function renderFrontFoot(b, f, recall = '') {
  if (!b || !f) return;
  f.innerHTML = `<button class="btn btn--primary primary-btn study-flip">${t('Mostrar respuesta')} <kbd>${t('espacio')}</kbd></button>`;
  f.querySelector('.study-flip').addEventListener('click', flip);
  const cur = queue[0] && queue[0].deck.cards[queue[0].idx];
  if (cur && cur.type === 'mcq') return;   // se responde eligiendo una opción, no escribiendo
  if (!LLM.hasKey()) return;
  b.querySelector('.study-recall')?.remove();
  b.insertAdjacentHTML('beforeend', `
    <div class="study-recall">
      <textarea class="study-recall-input" rows="1" placeholder="${t('Escribe tu respuesta y el agente la corrige (opcional)')}" aria-label="${t('Tu respuesta')}"></textarea>
    </div>`);
  const input = b.querySelector('.study-recall-input');
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 140) + 'px';
    f.querySelector('.study-flip').firstChild.textContent = input.value.trim() ? `${t('Comprobar')} ` : `${t('Mostrar respuesta')} `;
  });
  if (recall) {
    input.value = recall;
    // Reusar el listener: ajusta el alto y deja la etiqueta coherente con el texto.
    input.dispatchEvent(new Event('input'));
  }
}

// Volver al frente: el toque sobre la tarjeta girada es un TOGGLE, no un avance. Sin
// renderCard(): el lienzo de dibujo conserva sus trazas. Se ocultan respuesta, feedback y
// pasaje (viven dentro de .study-a) y el pie se reconstruye con el mismo render del frente.
function unflip() {
  if (!overlay || !flipped || animating) return;
  flipped = false;
  const a = overlay.querySelector('.study-a');
  if (a) { a.innerHTML = ''; a.hidden = true; }
  const fb = overlay.querySelector('.study-feedback');
  if (fb) { fb.innerHTML = ''; fb.hidden = true; }
  abortSketchReview();   // la revisión del boceto no sigue pintando con el frente visible
  abortWhy();
  const why = overlay.querySelector('.study-why');
  if (why) { why.innerHTML = ''; why.hidden = true; }
  suggested = null;
  overlay.querySelector('.study-card3d')?.classList.remove('is-flipped');
  overlay.querySelector('.study-card')?.classList.remove('is-flipped');
  renderFrontFoot(overlay.querySelector('.study-body'), overlay.querySelector('.study-foot'), recallText);
}

function renderGrades(card) {
  const f = overlay?.querySelector('.study-foot');
  if (!f) return;
  const prev = Srs.previewIntervals(card.srs);
  const full = gradingMode() === 'full';
  const keys = full ? { again: 1, hard: 2, good: 3, easy: 4 } : { again: 1, good: 2 };
  const btn = (r, lbl, cls) => `
    <button class="study-grade ${cls}${suggested === r ? ' is-suggested' : ''}" data-rate="${r}">
      <span class="study-grade-lbl">${lbl}</span><small>${Srs.intervalLabel(prev[r])}</small><kbd>${keys[r]}</kbd>
    </button>`;
  f.innerHTML = `
    <div class="study-grades${full ? '' : ' is-simple'}">
      ${btn('again', t('Otra vez'), 'is-again')}${full ? btn('hard', t('Difícil'), 'is-hard') : ''}
      ${btn('good', t('Bien'), 'is-good')}${full ? btn('easy', t('Fácil'), 'is-easy') : ''}
    </div>
    <p class="study-swipe-hint">${t('Desliza: ← otra vez · bien →')}</p>`;
  f.querySelector('.study-grades').addEventListener('click', (e) => {
    const g = e.target.closest('[data-rate]');
    if (g) gradeCurrent(g.dataset.rate);
  });
}

// Recuerdo activo: el agente compara lo que escribiste con la respuesta y el pasaje, te dice
// qué acertaste y qué falta, y sugiere la nota (resaltada; la decisión sigue siendo tuya).
async function checkRecall(deck, card, answer) {
  const box = overlay?.querySelector('.study-feedback');
  if (!box) return;
  // El intento de esta tarjeta queda a la espera del veredicto (P42 F1): si la nota llega
  // antes, es esta función la que lo escribe cuando el agente responda.
  const d = draft && draft.deck === deck && !draft.graded ? draft : null;
  const seq = d ? ++d.seq : 0;
  if (d) d.pending = true;
  box.hidden = false;
  box.innerHTML = `<p class="study-feedback-wait">${icon('sparkles', { size: 'sm' })} ${t('El agente está corrigiendo tu respuesta…')}</p>`;
  const expected = card.type === 'cloze'
    ? String(card.front).replace(CLOZE_RE, (_, ans) => ans) + (card.back ? `\n${card.back}` : '')
    : `${card.front}\n${card.back || ''}`;
  const passage = await passageOf(deck, card);
  try {
    const raw = await LLM.chatStream({
      messages: [
        { role: 'system', content:
`Eres un profesor que corrige de forma breve, justa y amable. Compara la RESPUESTA DEL ALUMNO con la RESPUESTA CORRECTA (y el pasaje del libro, si lo hay). No penalices la redacción, solo el contenido.
Devuelve SOLO un JSON: {"veredicto": "bien" | "a medias" | "mal", "comentario": "una o dos frases, en el idioma del alumno: qué acertó y qué le falta"}` },
        { role: 'user', content: `TARJETA Y RESPUESTA CORRECTA\n${expected}\n\nPASAJE\n${passage || '(no disponible)'}\n\nRESPUESTA DEL ALUMNO\n${answer}` },
      ],
      maxTokens: 300,
    });
    // El veredicto se apunta en el intento ANTES de mirar si la tarjeta sigue a la vista: si el
    // lector ya puso la nota, este es justo el caso que el registro estaba esperando.
    settleVerdict(d, seq, recordedVerdict(raw));
    if (!overlay || !flipped || queue[0]?.deck.cards[queue[0].idx] !== card) return;   // ya se pasó de tarjeta (o volvió al frente)
    const m = String(raw || '').match(/\{[\s\S]*\}/);
    const j = m ? JSON.parse(m[0]) : {};
    const v = String(j.veredicto || '').toLowerCase();
    const verdict = v.startsWith('bien') ? 'good' : v.includes('medias') ? 'partial' : 'wrong';
    const full = gradingMode() === 'full';
    suggested = verdict === 'good' ? 'good' : verdict === 'partial' ? (full ? 'hard' : 'again') : 'again';
    const label = { good: t('Bien'), partial: t('A medias'), wrong: t('Aún no') }[verdict];
    box.className = `study-feedback is-${verdict}`;
    box.innerHTML = `
      <div class="study-feedback-head"><span class="study-feedback-tag">${label}</span><span class="study-feedback-you">${t('Tu respuesta')}: «${escapeHtml(answer)}»</span></div>
      <p>${escapeHtml(String(j.comentario || ''))}</p>`;
    renderGrades(card);
  } catch {
    settleVerdict(d, seq, null);   // sin respuesta del agente: el intento se guarda sin veredicto
    box.innerHTML = `<p class="study-feedback-wait">${t('No se pudo corregir ahora. Compárala tú con la respuesta.')}</p>`;
  }
}

// Veredicto PARA EL REGISTRO (P42 F1). Más estricto que el de la pantalla, que trata cualquier
// respuesta ilegible como «Aún no»: aquí lo que no dice «bien», «a medias» o «mal» es null. Una
// respuesta vacía del modelo no es un fallo del lector, y contarla como tal ensuciaría la medida.
function recordedVerdict(raw) {
  try {
    const m = String(raw || '').match(/\{[\s\S]*\}/);
    const v = String((m ? JSON.parse(m[0]) : {}).veredicto || '').toLowerCase().trim();
    if (v.startsWith('bien')) return 'good';
    if (v.includes('medias')) return 'partial';
    if (v.startsWith('mal')) return 'wrong';
  } catch { /* JSON roto: sin veredicto */ }
  return null;
}

async function showPassage(deck, card) {
  let text = await passageOf(deck, card);
  // Libro llegada por sync sin segmentación local: generarla y reintentar una vez.
  if (!text && card.src && deck.bookId && await ensureSegmented(deck.bookId)) {
    text = await passageOf(deck, card);
  }
  if (!text || !overlay || !flipped) return;
  if (queue[0]?.deck.cards[queue[0].idx] !== card) return;   // ya se pasó de tarjeta
  const a = overlay.querySelector('.study-a');
  if (!a || a.querySelector('.study-passage')) return;
  const chapter = card.chapter ? `<span class="study-passage-ch">${escapeHtml(card.chapter)}</span>` : '';
  // Recorte de página: papel, serif y la tarjeta citándolo. Plegado: se abre con un toque.
  a.insertAdjacentHTML('beforeend',
    `<details class="study-passage-wrap"><summary>${icon('book', { size: 'sm' })} ${t('Ver el pasaje del libro')}</summary>
      <blockquote class="study-passage">${chapter}${escapeHtml(text)}</blockquote></details>`);
  a.hidden = false;
}

// ---- P46 · «¿Por qué?»: preguntar al agente desde la tarjeta girada -------------------
// Solo existe con la tarjeta girada: la respuesta ya está a la vista, así que el agente no
// puede adelantarla y no hace falta guardarraíl. Un turno, sin historial, dentro del dorso:
// es una aclaración, no una conversación (para eso está el panel del libro). La nota no se
// toca ni se sugiere; el intento se apunta como `asked` para medir si esas tarjetas se olvidan
// más. El salto al libro vive en la misma fila: el pie queda solo para las notas.

function abortWhy() {
  if (whyCtl) { whyCtl.abort(); whyCtl = null; }
}

function renderWhy(deck, card) {
  const box = overlay?.querySelector('.study-why');
  if (!box) return;
  const ask = LLM.hasKey();
  if (!ask && !card.src) return;
  box.innerHTML = `
    <div class="study-why-row">
      ${ask ? `<button class="study-why-btn" title="${t('Pregúntale al agente por esta tarjeta')} (?)">${icon('sparkles', { size: 'sm' })} ${t('¿Por qué?')}</button>` : ''}
      ${card.src ? `<button class="study-src">${icon('book', { size: 'sm' })} ${t('Abrir en el libro')}</button>` : ''}
    </div>`;
  box.hidden = false;
  box.querySelector('.study-why-btn')?.addEventListener('click', openWhy);
  box.querySelector('.study-src')?.addEventListener('click', (e) => goToSource(deck, card, e.currentTarget));
}

// Preguntas de un toque (why-prompt.js · WHY_KINDS): la duda vaga «¿por qué?» solo se puede
// contestar repitiendo la tarjeta; estas piden algo que la tarjeta no tiene.
function whyKinds() {
  return [['example', t('Dame un ejemplo')], ['alternative', t('¿Qué descarta?')], ['matters', t('¿Por qué importa?')]];
}

// Abre la caja de la duda. Vacía e Intro = «explícame lo que la tarjeta no dice».
function openWhy() {
  const box = overlay?.querySelector('.study-why');
  if (!box || !flipped || !queue.length || !LLM.hasKey()) return;
  let form = box.querySelector('.study-why-form');
  if (!form) {
    box.querySelector('.study-why-btn')?.remove();
    box.insertAdjacentHTML('beforeend', `
      <div class="study-why-form">
        <div class="study-why-kinds">${whyKinds().map(([k, label]) => `<button class="study-why-kind" data-kind="${k}">${label}</button>`).join('')}</div>
        <div class="study-why-ask">
          <textarea class="study-why-input" rows="1" placeholder="${t('O escribe tu duda')}" aria-label="${t('Tu duda')}"></textarea>
          <button class="study-why-send">${t('Preguntar')}</button>
        </div>
      </div>`);
    form = box.querySelector('.study-why-form');
    form.querySelector('.study-why-kinds').addEventListener('click', (e) => {
      const k = e.target.closest('[data-kind]');
      if (k) askWhy(k.textContent, k.dataset.kind);
    });
    const input = form.querySelector('.study-why-input');
    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 140) + 'px';
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); askWhy(input.value.trim()); }
    });
    form.querySelector('.study-why-send').addEventListener('click', () => askWhy(input.value.trim()));
  }
  form.querySelector('.study-why-input')?.focus();
}

// Lo que ya sabemos de cómo te va con esta tarjeta: fallos y los últimos intentos.
async function attemptsContext(deck, card) {
  const lines = [];
  const lapses = card.srs?.lapses || 0;
  if (lapses) lines.push(`La ha olvidado ${lapses} ${lapses === 1 ? 'vez' : 'veces'}.`);
  if (!card.uid || !deck.bookId) return lines.join('\n');
  try {
    const mine = (await DB.getAttempts(deck.bookId)).filter((a) => a.cardUid === card.uid).slice(-3);
    for (const a of mine) {
      const how = a.answer ? `respondió «${a.answer}»${a.verdict ? ` (veredicto: ${a.verdict})` : ''}` : 'solo miró';
      lines.push(`- ${new Date(a.ts).toISOString().slice(0, 10)}: ${how}, nota ${a.grade}`);
    }
  } catch { /* sin historial: se pregunta igual */ }
  return lines.join('\n');
}

async function askWhy(question, kind = '') {
  if (!queue.length || !flipped || !LLM.hasKey()) return;
  const box = overlay?.querySelector('.study-why');
  if (!box) return;
  const { deck, idx } = queue[0];
  const card = deck.cards[idx];
  let out = box.querySelector('.study-why-out');
  if (!out) {
    box.insertAdjacentHTML('beforeend', '<div class="study-why-out" aria-live="polite"></div>');
    out = box.querySelector('.study-why-out');
  }
  if (asked >= ASK_LIMIT) {
    out.innerHTML = `<p class="study-feedback-wait">${t('Has llegado al tope de {n} preguntas por sesión.', { n: ASK_LIMIT })}</p>`;
    return;
  }
  abortWhy();
  const ctl = new AbortController();
  whyCtl = ctl;
  asked++;
  const d = ensureDraft(deck, idx);
  d.asked = true;
  box.querySelector('.study-why-form')?.remove();
  out.innerHTML = `${question ? `<p class="study-why-q">${escapeHtml(question)}</p>` : ''}
    <p class="study-feedback-wait">${icon('sparkles', { size: 'sm' })} ${t('El agente está pensando…')}</p>`;
  const expected = card.type === 'cloze'
    ? String(card.front).replace(CLOZE_RE, (_, ans) => ans) + (card.back ? `\n${card.back}` : '')
    : `${card.front}\n${card.back || ''}`;
  const [passage, history, around] = await Promise.all([
    passageOf(deck, card),
    attemptsContext(deck, card),
    card.src && deck.bookId ? passagesFor(deck.bookId).then((m) => neighborPassages(m, card.src)).catch(() => ({})) : {},
  ]);
  const yours = d.answer ? `${d.answer}${d.verdict ? ` (veredicto: ${d.verdict})` : ''}` : '';
  let acc = '';
  try {
    await LLM.chatStream({
      messages: whyMessages({
        book: deck.name || '', chapter: card.chapter || '', expected, passage,
        before: around.before, after: around.after, history, yours, question: kind ? '' : question, kind,
        lang: uiLangName(),
      }),
      // Sin razonamiento: con él, el modelo gastaba el tope pensando y la respuesta salía vacía
      // o cortada (eval why-2026-10-26). Y en mitad de un repaso, esperar 20 s no vale.
      thinking: false,
      maxTokens: 600,
      signal: ctl.signal,
      onToken: (tok) => {
        if (ctl.signal.aborted) return;
        acc += tok;
        out.innerHTML = `${question ? `<p class="study-why-q">${escapeHtml(question)}</p>` : ''}<div class="study-why-a">${mdToHtml(acc)}</div>`;
      },
    });
    if (ctl.signal.aborted || whyCtl !== ctl) return;
    whyCtl = null;
    if (!acc.trim()) throw new Error('empty');
    out.insertAdjacentHTML('beforeend',
      `<button class="study-why-improve">${icon('sparkles', { size: 'sm' })} ${t('Mejorar la explicación')}</button>`);
    out.querySelector('.study-why-improve').addEventListener('click', () => rewriteCurrent({ question, answer: acc }));
  } catch {
    if (ctl.signal.aborted || whyCtl !== ctl) return;
    whyCtl = null;
    out.innerHTML = `<p class="study-feedback-wait">${t('No se pudo responder ahora.')}</p>`;
  }
}

// Deslizar la tarjeta ya girada: izquierda = otra vez, derecha = bien. Con umbral y vuelta a su
// sitio si no se llega (un toque o un arrastre corto no califica por error).
function wireSwipe(el) {
  if (!el) return;
  let x0 = null, dx = 0;
  // El drag nativo del navegador (imágenes draggable, selección de texto) se llevaba el
  // gesto: el pointerdown moría en pointercancel y el swipe sobre una figura o un texto
  // seleccionable nunca calificaba. Sin drag nativo dentro de la tarjeta. El swipe sigue
  // exigiendo la tarjeta girada: sin ver la respuesta no se califica.
  el.addEventListener('dragstart', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    if (!flipped || animating || e.target.closest('button, a, details, textarea, canvas, .study-why')) return;
    x0 = e.clientX; dx = 0;
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('is-dragging');
  });
  el.addEventListener('pointermove', (e) => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    // Número sin unidad: el CSS lo convierte (calc(--drag * 1px) / * 1deg).
    el.style.setProperty('--drag', String(Math.round(dx)));
    el.dataset.lean = dx > 40 ? 'good' : dx < -40 ? 'again' : '';
  });
  const end = () => {
    if (x0 === null) return;
    x0 = null;
    el.classList.remove('is-dragging');
    el.style.removeProperty('--drag');
    const lean = Math.abs(dx) > 90 ? (dx > 0 ? 'good' : 'again') : '';
    el.dataset.lean = '';
    if (lean) gradeCurrent(lean);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

function gradeCurrent(rating) {
  if (!queue.length || editing || animating) return;
  const now = Date.now();
  const prevSrs = queue[0].deck.cards[queue[0].idx].srs;
  const attempt = finishAttempt(queue[0].deck, queue[0].idx, rating, prevSrs, now);
  // Foto de la sesión ANTES de tocar nada: es lo que restaura "deshacer".
  pushUndo({
    queue: queue.slice(), done, graded, firstTry, deck: queue[0].deck, idx: queue[0].idx,
    srs: prevSrs, streak: Storage.get(STREAK_KEY), attempt,
  });
  const entry = queue.shift();
  const { deck, idx } = entry;
  const key = `${deck.id}:${idx}`;
  deck.cards[idx] = { ...deck.cards[idx], srs: Srs.grade(deck.cards[idx].srs, rating) };
  // Se persiste TRAS CADA tarjeta y con el array COMPLETO (tombstones incluidos).
  if (deck.id) DB.updateDeck(deck.id, { cards: deck.cards });
  Storage.set(STREAK_KEY, Srs.bumpStreak(Storage.get(STREAK_KEY)));   // repaso de hoy → racha
  bumpLog(1);
  graded++;
  if (rating === 'again') { queue.push(entry); failedOnce.add(key); }
  else { done++; if (!failedOnce.has(key)) firstTry++; }

  // La tarjeta sale hacia el lado de la nota (izquierda = otra vez). La siguiente entra YA:
  // lo que se va es una copia fija encima, así la sesión nunca espera a la animación.
  const el = overlay?.querySelector('.study-card3d');
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (el && !reduce) {
    const r = el.getBoundingClientRect();
    const ghost = el.cloneNode(true);
    ghost.classList.add('study-ghost');
    ghost.removeAttribute('tabindex');
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    ghost.style.setProperty('--book', overlay.querySelector('.study-card')?.style.getPropertyValue('--book') || '');
    // Fuera del overlay (en un envoltorio con la misma clase de estilos): la copia no debe
    // duplicar la tarjeta en el DOM de la sesión mientras se va.
    const wrap = document.createElement('div');
    wrap.className = 'study-screen study-ghost-wrap';
    wrap.appendChild(ghost);
    document.body.appendChild(wrap);
    requestAnimationFrame(() => ghost.classList.add(rating === 'again' ? 'out-left' : 'out-right'));
    setTimeout(() => wrap.remove(), 320);
  }
  renderCard();
}

// ---- Final de sesión --------------------------------------------------------------

// ---- P55 · Pregunta de comprobación -------------------------------------------------
// Una pregunta NUEVA sobre un capítulo que dejaste atrás hace ≥ 14 días, respondida sin ayuda.
// Es la medida de aprendizaje de Análisis (ai/probes.js). No es una tarjeta: no gira, no tiene
// notas, no pasa por FSRS ni por deshacer, y no se puede preguntar al agente ni ver el pasaje
// hasta haber respondido. Se responde, se dice «no lo sé» o se salta; las tres cierran el
// capítulo para siempre (saltar no la devuelve mañana: si no, se saltarían las difíciles).

async function startProbe(session) {
  try {
    const cand = await Probes.nextCandidate();
    if (!cand || overlay !== session) return;
    probeCtl = new AbortController();
    const q = await Probes.generate(cand, { signal: probeCtl.signal });
    if (!q || overlay !== session || probe) return;
    probe = { cand, q, stage: null, done: false };
    // Si la cola ya se acabó, la pregunta entra antes de la despedida.
    if (!queue.length && !minimized && !editing) renderCard();
  } catch (e) {
    if (e?.name !== 'AbortError') console.warn('study: no se pudo preparar la pregunta de comprobación', e);
  }
}

function probeDue() {
  return !!probe && !probe.done && (probe.stage || graded >= Probes.AFTER_CARDS || !queue.length);
}

function probeOnScreen() {
  return !!probe && !probe.done && !!probe.stage && !!overlay?.querySelector('.study-probe');
}

// Escribe el resultado (una sola vez). Si se cierra la sesión con la pregunta a la vista y sin
// responder, no se escribe nada: no se ha visto lo suficiente como para cerrar el capítulo.
// Si se cierra con la corrección ya hecha, sí: el lector ya respondió.
function finishProbe() {
  probeCtl?.abort();
  probeCtl = null;
  const p = probe;
  if (!p || p.done || !p.outcome) return;
  p.done = true;
  const rec = Probes.recordOf({
    cand: p.cand, probe: p.q, outcome: p.outcome, answer: p.answer, verdict: p.verdict,
    disputed: p.disputed, latencyMs: p.latencyMs ?? null,
  });
  Probes.record(rec).catch((e) => console.warn('study: no se pudo guardar la pregunta de comprobación', e));
}

function onProbeKey(e) {
  if (e.target?.closest?.('.study-probe-input')) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitProbe(); }
    if (e.key === 'Escape') { e.preventDefault(); e.target.blur(); }
    return;
  }
  if (e.key === 'Escape') { close(); return; }
  if (probe?.stage === 'result' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); continueAfterProbe(); }
}

function renderProbe(b, f, left) {
  const p = probe;
  if (!p.stage) { p.stage = 'ask'; p.shownAt = Date.now(); }
  const tools = overlay.querySelector('.study-tools');
  if (tools) tools.innerHTML = '';
  left.textContent = t('Pregunta de comprobación');
  const days = Math.max(Probes.DELAY_DAYS, Math.floor((Date.now() - p.cand.readAt) / 864e5));
  b.innerHTML = `
    <div class="study-stage study-stage--edit study-probe" role="group" aria-label="${t('Pregunta de comprobación')}">
      <p class="study-probe-meta"><span class="study-probe-tag">${t('Pregunta de comprobación')}</span>
        <span class="study-probe-src">${escapeHtml(p.cand.title || t('Sin título'))} · ${escapeHtml(p.cand.chapter)}</span></p>
      <p class="study-probe-q">${escapeHtml(p.q.question)}</p>
      <div class="study-probe-slot"></div>
    </div>`;
  const slot = b.querySelector('.study-probe-slot');
  if (p.stage === 'ask') {
    slot.innerHTML = `
      <p class="study-probe-note">${t('Leíste este capítulo hace {n} días. Responde sin mirar el libro: esta pregunta no se repite y no cambia tus tarjetas.', { n: days })}</p>
      <textarea class="study-recall-input study-probe-input" rows="3" placeholder="${t('Tu respuesta, con tus palabras')}" aria-label="${t('Tu respuesta')}"></textarea>`;
    f.innerHTML = `
      <div class="study-probe-actions">
        <button class="btn btn--secondary study-probe-skip" data-probe="skip">${t('Saltar')}</button>
        <button class="btn btn--secondary" data-probe="dontknow">${t('No lo sé')}</button>
        <button class="btn btn--primary primary-btn" data-probe="submit" disabled>${t('Comprobar')}</button>
      </div>`;
    const input = slot.querySelector('.study-probe-input');
    if (p.answer) input.value = p.answer;
    const sync = () => { f.querySelector('[data-probe="submit"]').disabled = !input.value.trim(); };
    input.addEventListener('input', () => { p.answer = input.value; sync(); });
    sync();
    input.focus({ preventScroll: true });
  } else if (p.stage === 'judging') {
    slot.innerHTML = `<div class="study-feedback"><p class="study-feedback-wait">${icon('sparkles', { size: 'sm' })} ${t('El agente está corrigiendo tu respuesta…')}</p></div>`;
    f.innerHTML = '';
  } else {
    slot.innerHTML = probeResultHtml(p);
    f.innerHTML = `<button class="btn btn--primary primary-btn" data-probe="continue">${t('Continuar')}</button>`;
  }
  f.onclick = (e) => {
    const act = e.target.closest('[data-probe]')?.dataset.probe;
    if (act === 'submit') submitProbe();
    if (act === 'dontknow') answerProbe('dontknow');
    if (act === 'skip') answerProbe('skipped');
    if (act === 'continue') continueAfterProbe();
  };
  slot.onclick = (e) => {
    const btn = e.target.closest('[data-probe="dispute"]');
    if (!btn) return;
    p.disputed = !p.disputed;
    btn.setAttribute('aria-pressed', String(p.disputed));
    btn.textContent = p.disputed ? t('Anotado: la corrección no es justa') : t('La corrección no es justa');
  };
}

function probeResultHtml(p) {
  const label = { good: t('Bien'), partial: t('A medias'), wrong: t('Aún no') }[p.verdict];
  const head = p.outcome === 'dontknow'
    ? `<div class="study-feedback is-wrong"><div class="study-feedback-head"><span class="study-feedback-tag">${t('No lo sé')}</span></div>
        <p>${t('Cuenta como fallo, que es lo que es: así la cifra dice la verdad.')}</p></div>`
    : p.verdict
      ? `<div class="study-feedback is-${p.verdict}">
          <div class="study-feedback-head"><span class="study-feedback-tag">${label}</span><span class="study-feedback-you">${t('Tu respuesta')}: «${escapeHtml(p.answer)}»</span></div>
          ${p.comment ? `<p>${escapeHtml(p.comment)}</p>` : ''}
          <button class="study-why-btn study-probe-dispute" data-probe="dispute" aria-pressed="${p.disputed ? 'true' : 'false'}">${p.disputed ? t('Anotado: la corrección no es justa') : t('La corrección no es justa')}</button>
        </div>`
      : `<div class="study-feedback"><p class="study-feedback-wait">${t('No se pudo corregir ahora. Compárala tú con la respuesta; no contará en la cifra.')}</p></div>`;
  const passage = p.q.passages
    ? `<details class="study-passage-wrap"><summary>${icon('book', { size: 'sm' })} ${t('Ver el pasaje del libro')}</summary>
        <blockquote class="study-passage">${escapeHtml(p.q.passages)}</blockquote></details>`
    : '';
  return `${head}
    <div class="study-probe-expected"><div class="study-probe-h">${t('Una buena respuesta')}</div><p>${escapeHtml(p.q.expected)}</p></div>
    ${passage}`;
}

async function submitProbe() {
  const p = probe;
  const answer = String(p?.answer || '').trim();
  if (!p || p.stage !== 'ask' || !answer) return;
  p.answer = answer;
  p.outcome = 'answered';
  p.latencyMs = Date.now() - p.shownAt;
  p.stage = 'judging';
  renderCard();
  probeCtl = new AbortController();
  try {
    const r = await Probes.judge(p.q, answer, { signal: probeCtl.signal });
    p.verdict = r.verdict;
    p.comment = r.comment;
  } catch (e) {
    if (e?.name === 'AbortError') return;
    p.verdict = null;
  }
  if (probe !== p || p.done) return;
  p.stage = 'result';
  if (overlay && !minimized) renderCard();
}

function answerProbe(outcome) {
  const p = probe;
  if (!p || p.stage !== 'ask') return;
  p.outcome = outcome;
  p.latencyMs = Date.now() - p.shownAt;
  p.answer = null;
  if (outcome === 'skipped') { continueAfterProbe(); return; }
  p.verdict = 'wrong';
  p.stage = 'result';
  renderCard();
}

function continueAfterProbe() {
  finishProbe();
  const f = overlay?.querySelector('.study-foot');
  if (f) f.onclick = null;   // el pie vuelve a ser de las tarjetas
  renderCard();
}

function fmtTime(ms) {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? t('{n} s', { n: s }) : t('{m} min {s} s', { m: Math.floor(s / 60), s: s % 60 });
}

function renderDone(b, f, left) {
  if (left) left.textContent = '';
  const streak = Srs.currentStreak(Storage.get(STREAK_KEY));
  // Hito (T4): solo si esta sesión lo CRUZÓ (no se re-celebra 7 días seguidos). El hito
  // convertirse en hábito compartido es lo que tracciona el bucle: se puede compartir.
  const milestone = MILESTONES.find(m => streak >= m && streakAtStart < m) || 0;
  const acc = done ? Math.round((firstTry / done) * 100) : 0;
  b.innerHTML = `
    <div class="study-end">
      <div class="study-end-icon${done ? ' is-done' : ''}">
        <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" class="study-ring-track"/><circle cx="32" cy="32" r="28" class="study-ring-fill"/></svg>
        ${icon('check', { size: 'display' })}
      </div>
      <h2>${done ? t('¡Repaso completado!') : t('Nada que repasar')}</h2>
      <p>${done
        ? t('Has repasado <b>{n}</b> tarjeta{s}. La repetición espaciada hará el resto.', { n: done, s: done === 1 ? '' : 's' })
        : t('No hay tarjetas vencidas ahora mismo. Vuelve mañana.')}</p>
      ${done ? `<div class="study-stats">
        <div><b>${acc}%</b><span>${t('a la primera')}</span></div>
        <div><b>${fmtTime(Date.now() - startedAt)}</b><span>${t('de sesión')}</span></div>
        <div><b>${streak}</b><span>${t('días de racha')}</span></div>
      </div>` : ''}
      ${done && streak ? `<div class="study-streak">${`${icon('flame', { size: 'sm' })} ${t('Racha de <b>{n}</b> día{s} estudiando', { n: streak, s: streak === 1 ? '' : 's' })}`}</div>` : ''}
      ${milestone ? `<div class="study-milestone" role="status">
        <span class="study-milestone-flame" aria-hidden="true">${icon('flame', { size: 'display' })}</span>
        <div class="study-milestone-txt"><h3>${t('¡{n} días de racha!', { n: milestone })}</h3>
          <p>${t('La constancia ya es un hábito. Presúmelo.')}</p></div>
        <button class="study-share">${icon('share', { size: 'md' })} ${t('Compartir')}</button>
      </div>` : ''}
      ${done ? `<button class="study-progress-link" data-act="progress">${icon('chart', { size: 'sm' })} ${t('Ver tu progreso')}</button>` : ''}
      ${held.length ? `<p class="study-held">${t('Quedan <b>{n}</b> tarjeta{s} nueva{s} fuera del tope de hoy.', { n: held.length, s: held.length === 1 ? '' : 's' })}</p>` : ''}
      ${waiting ? `<p class="study-held study-waiting">${waiting === 1 ? t('<b>1</b> tarjeta nueva espera a que leas su capítulo.') : t('<b>{n}</b> tarjetas nuevas esperan a que leas su capítulo.', { n: waiting })}</p>` : ''}
    </div>`;
  const oneBook = sessionBooks.size === 1 ? [...sessionBooks][0] : null;
  // El calendario y la previsión viven en Análisis (P44): el cierre se queda con lo de ESTA
  // sesión y lleva allí a quien quiera ver la tendencia.
  b.querySelector('.study-progress-link')?.addEventListener('click', () => {
    close();
    cargar(() => import('../analysis.js'), 'analysis').then(m => m.open());
  });
  b.querySelector('.study-share')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const book = oneBook ? await Store.getBook(oneBook).catch(() => null) : null;
      await shareStreak({ streak: milestone, bookTitle: book?.title, cover: book?.cover });
    } finally { btn.disabled = false; }
  });
  // El tope de nuevas es una recomendación, no una cárcel: quien quiera seguir, sigue.
  f.innerHTML = `<div class="study-end-actions">
    ${held.length ? `<button class="btn btn--primary primary-btn study-more-new">${t('Seguir con {n} nueva{s}', { n: held.length, s: held.length === 1 ? '' : 's' })}</button>` : ''}
    ${done && oneBook ? `<button class="ai-ob-back study-read">${icon('book', { size: 'md' })} ${t('Seguir leyendo')}</button>` : ''}
    <button class="${held.length ? 'ai-ob-back' : 'btn btn--primary primary-btn'} study-flip">${t('Cerrar')}</button>
  </div>`;
  f.querySelector('.study-flip').addEventListener('click', close);
  f.querySelector('.study-read')?.addEventListener('click', () => {
    const id = oneBook;
    close();
    const p = new URLSearchParams();
    p.set('book', id);
    location.hash = p.toString();
  });
  f.querySelector('.study-more-new')?.addEventListener('click', () => {
    queue = held;                                  // ya venían barajadas de buildQueue
    held = [];
    renderCard();
  });
}

// ---- Número en el icono de la app (PWA instalada) --------------------------------
// «N tarjetas pendientes» en el propio icono: el recordatorio que no necesita notificaciones.
// Un trabajo del agente que terminó con la app oculta suma uno hasta que se vuelve (TEC13).
export async function syncBadge() {
  try {
    if (!('setAppBadge' in navigator)) return;
    const { cards } = await dueToday();
    const n = cards + (jobWaiting() ? 1 : 0);   // se lee aquí, tras el await: lo último que se pinta es lo vigente
    if (n) await navigator.setAppBadge(n); else await navigator.clearAppBadge();
  } catch { /* sin permiso o sin soporte: el badge es un extra */ }
}

// ---- Fuente citada (P10 F2): "ver en el libro" ----------------------------------

// Anclas [[aN]] del libro (store `anchors` de la BD del agente), cacheadas por sesión.
async function anchorsFor(bookId) {
  if (!anchorsCache.has(bookId)) {
    const rec = await DB.get('anchors', bookId);
    anchorsCache.set(bookId, new Map(rec?.entries || []));
  }
  return anchorsCache.get(bookId);
}

// F3 · Texto del pasaje que respalda la tarjeta, para enseñarlo SIN salir del repaso.
// La mayoría de los "ver en el libro" son "quiero releer esa frase", no "quiero abandonar
// la sesión"; con el pasaje delante, el salto pasa a ser la excepción.
//
// La fuente es el libro segmentado (`bookText`), no Retrieval: la cola diaria cruza libros
// y ninguno tiene por qué estar abierto ni indexado. Se cachea el mapa entero por libro
// —una pasada por el texto anotado— y se suelta al cerrar la sesión, que si no serían
// varios MB retenidos por libro repasado.
async function passagesFor(bookId) {
  if (!passageCache.has(bookId)) {
    const rec = await DB.get('bookText', bookId);
    const map = new Map();
    for (const line of (rec?.annotatedText || '').split('\n')) {
      const m = /^\[\[(a\d+)\]\]\s*(.*)$/.exec(line);
      if (m) map.set(m[1], m[2]);
    }
    passageCache.set(bookId, map);
  }
  return passageCache.get(bookId);
}

// Segmenta el libro en este dispositivo si aún no lo está. El sync mueve mazos entre
// dispositivos pero NO el libro segmentado (bookText/anchors): una tarjeta llegada por sync
// tiene `src` pero aquí no hay anclas — ni pasaje (F3) ni salto a la fuente (F2). La
// segmentación es local y barata (parsea el EPUB/PDF sin IA, ai/segment-file.js) y el
// resultado persiste, así que se regenera a demanda la primera vez que hace falta.
async function ensureSegmented(bookId, onStatus) {
  const ok = await SegmentFile.ensureSegmented(bookId, onStatus);
  if (ok) { anchorsCache.delete(bookId); passageCache.delete(bookId); }
  return ok;
}

// Salta a la página/CFI de origen de la tarjeta vía el deep-link del router
// (`#book=<id>&loc=<cfi|página>`): el mismo camino abre el libro si no está abierto
// (la cola global cruza libros) o solo reposiciona si ya lo está. El id del mazo y el
// de la biblioteca son el mismo hash del archivo.
// NUNCA silencioso: si falta el dato de origen lo genera (ensureSegmented); si aun así
// no hay ancla exacta abre el libro sin posición; si el fichero no está aquí avisa.
async function goToSource(deck, card, btn) {
  if (!deck.bookId) { toast({ message: t('Esta tarjeta no tiene libro de origen') }); return; }
  if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
  try {
    let a = (await anchorsFor(deck.bookId)).get(card.src);
    if (!a && await ensureSegmented(deck.bookId)) a = (await anchorsFor(deck.bookId)).get(card.src);
    const loc = a ? (a.cfi ?? a.href ?? a.page) : null;
    if (loc == null) {
      const record = await Store.getBook(deck.bookId);
      if (!record || !Store.hasFile(record)) {
        toast({ message: t('El fichero de este libro no está en este dispositivo') });
        return;
      }
      // Sin ancla exacta (p. ej. PDF escaneado): mejor el libro entero que nada.
      minimize();
      if (onNavigateCb) onNavigateCb();
      location.hash = new URLSearchParams({ book: deck.bookId }).toString();
      toast({ message: t('No encontré la posición exacta; te abrí el libro') });
      return;
    }
    const p = new URLSearchParams();
    p.set('book', deck.bookId);
    p.set('loc', String(loc));
    // MINIMIZA, no cierra: al volver, la cola sigue donde estaba (F2). `onNavigate` sí se
    // llama —quien abrió la sesión debe apartar lo suyo (el modal de flashcards) para dejar
    // ver el libro—, pero se conserva por si se vuelve a saltar desde la misma sesión.
    minimize();
    if (onNavigateCb) onNavigateCb();
    location.hash = p.toString();             // dispara hashchange → el router abre/reposiciona
  } finally {
    if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); }
  }
}

