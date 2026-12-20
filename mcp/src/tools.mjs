// tools.mjs — la superficie que ve el agente externo. Las tools básicas (libros, subrayados,
// notas, búsqueda) sirven sobre cualquiera de las dos fuentes; `reading_stats` solo existe si la
// fuente lleva el registro de lectura (F2) y las de mazos y artefactos (`hasAgentData`) solo con
// la fuente viva, que es quien los tiene. La definición y la ejecución viven juntas a propósito:
// el esquema y lo que de verdad devuelve la tool se leen en el mismo sitio.
//
// Reglas de la casa:
//   - Aquí, solo lectura. Lo que escribe (tarjetas, mazos) vive en write-tools.mjs y solo se
//     anuncia con una fuente que sabe escribir y un token que lo permite (`canWrite`).
//   - Un error de la petición (libro desconocido, rango inválido) NO revienta la sesión: se
//     devuelve como resultado con isError, en texto que el modelo pueda leer y corregir.
//   - El payload va como JSON en un bloque de texto. Un solo formato, sin sorpresas.

import { ToolError, SourceError, UnknownBookError } from './errors.mjs';
import { aggregateReading, RANGES, GROUP_BY } from './stats.mjs';
import { resolveBookArg, optionalBookArg, fold } from './book-arg.mjs';
import { WRITE_TOOLS } from './write-tools.mjs';
import { TEXT_TOOLS } from './text-tools.mjs';
import { LIBRARY_SEARCH_TOOLS } from './library-search.mjs';
import { ARTIFACT_TOOLS } from './artifact-tools.mjs';
import { LIBRARY_TOOLS } from './library-tools.mjs';
import { PROFILE_TOOLS } from './profile-tools.mjs';
import { UPLOAD_TOOLS } from './upload-tools.mjs';
import { specHash } from '../../app/js/ai/widgets/core.js';

const LIMIT_DEFAULT = 50;
const LIMIT_MAX = 500;
const MAX_LISTED_IDS = 50;
const DECK_LIMIT_DEFAULT = 100;
const DECK_LIMIT_MAX = 500;
const ARTIFACT_PREVIEW_CHARS = 200;
const ARTIFACT_MAX_CHARS = 20000;

// ---- Validación de argumentos (sin dependencias) ---------------------------

function asObject(args) {
  if (args === undefined || args === null) return {};
  if (typeof args !== 'object' || Array.isArray(args)) {
    throw new ToolError('Los argumentos tienen que ser un objeto JSON.');
  }
  return args;
}

function requireString(args, name) {
  const v = args[name];
  if (typeof v !== 'string' || !v.trim()) {
    throw new ToolError('Falta el argumento obligatorio «' + name + '» (texto no vacío).');
  }
  return v.trim();
}

function optionalString(args, name) {
  const v = args[name];
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string') throw new ToolError('«' + name + '» tiene que ser texto.');
  return v.trim();
}

function optionalInt(args, name, { min, max, def }) {
  const v = args[name];
  if (v === undefined || v === null) return def;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ToolError('«' + name + '» tiene que ser un entero entre ' + min + ' y ' + max + '.');
  }
  return n;
}

// ---- Mazos y artefactos (hasAgentData) -------------------------------------

/** Día de calendario local (días desde epoch, cortando a medianoche local): el criterio de la app. */
function dayOf(ts) {
  const d = new Date(ts);
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
}

/**
 * «Hoy» para el lector, en días desde epoch: la medianoche que cuenta es la suya, no la del
 * proceso (el Worker vive en UTC). `tzOffset` con el signo de Date#getTimezoneOffset.
 */
export function readerToday(now, tzOffset) {
  return Math.floor((now - tzOffset * 60000) / 86400000);
}

/** Tarjetas vivas de un mazo: un tombstone del sync no cuenta ni se lista. */
function liveCards(cards) {
  return (Array.isArray(cards) ? cards : []).filter((c) => c && !c.deleted);
}

/**
 * ¿La tarjeta toca hoy? Sin `srs` es nueva y toca; suspendida nunca (mismo criterio que
 * `isDue` en app/js/ai/srs.js: las suspendidas están fuera de la rotación). `due` e
 * `srs.due` se miden en DÍAS de calendario, no en milisegundos: comparar contra `Date.now()`
 * marcaría vencidas TODAS las tarjetas con estado.
 */
function isDue(card, today) {
  if (card.suspended) return false;
  return !card.srs || card.srs.due <= today;
}

/**
 * Repasada alguna vez = con estado que viene de una nota. Una fallada vuelve a reps 0 pero
 * conserva lastReview y estabilidad: está reaprendiendo, no es nueva, y va con las vencidas.
 */
function seen(c) {
  return !!(c.srs && (c.srs.reps > 0 || c.srs.lastReview || c.srs.stability));
}

/** Fila de `list_decks`: los contadores que hacen falta para saber cómo va el repaso, sin texto. */
function deckRow(deck, today) {
  const cards = liveCards(deck.cards);
  let due = 0;
  let neuvas = 0;
  let suspendidas = 0;
  for (const c of cards) {
    if (c.suspended) suspendidas++;
    else if (!c.srs || c.srs.reps === 0) neuvas++;
    if (isDue(c, today)) due++;
  }
  return {
    deckUid: deck.uid || null,
    deckId: deck.id,
    name: deck.name || null,
    scope: deck.scope || null,
    cardType: deck.cardType || null,
    cards: cards.length,
    due,
    new: neuvas,
    suspended: suspendidas,
    createdAt: Number(deck.createdAt) || null,
    updatedAt: Number(deck.updatedAt) || null,
  };
}

/** Tarjeta para `get_deck`: el texto y el estado SRS relevante, sin el ruido interno. */
function cardRow(c) {
  return {
    uid: c.uid || null,
    type: c.type || 'basic',
    front: c.front || '',
    back: c.back || '',
    chapter: c.chapter || null,
    src: c.src || null,
    ...(c.type === 'mcq' && Array.isArray(c.options)
      ? { options: c.options.map((o) => ({ text: o.text, correct: Boolean(o.correct), feedback: o.feedback || '' })), quote: c.quote || null }
      : {}),
    suspended: Boolean(c.suspended),
    srs: c.srs
      ? {
          due: c.srs.due ?? null,
          dueDate: Number.isFinite(c.srs.due) ? new Date(c.srs.due * 86400000).toISOString().slice(0, 10) : null,
          reps: c.srs.reps ?? 0,
          stability: c.srs.stability ?? null,
          difficulty: c.srs.difficulty ?? null,
        }
      : null,
  };
}

/** Vista corta del `result` de un artefacto: nunca el contenido entero. */
function previewOf(result, max) {
  const text = typeof result === 'string' ? result : JSON.stringify(result ?? null);
  return String(text || '').slice(0, max);
}

// ---- Búsqueda --------------------------------------------------------------

/** Sin acentos y en minúsculas: «diseño» y «diseno» son la misma palabra. */

function termsOf(query) {
  return fold(query).split(/\s+/).filter(Boolean);
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let n = 0;
  let i = haystack.indexOf(needle);
  while (i !== -1) {
    n++;
    i = haystack.indexOf(needle, i + needle.length);
  }
  return n;
}

/** Trozo alrededor de la primera coincidencia, para que el modelo vea el contexto. */
export function snippetAround(text, term, width = 80) {
  const src = String(text || '');
  const folded = fold(src);
  const at = folded.indexOf(term);
  if (at === -1) return src.slice(0, width * 2);
  const from = Math.max(0, at - width);
  const to = Math.min(src.length, at + term.length + width);
  return (from > 0 ? '…' : '') + src.slice(from, to) + (to < src.length ? '…' : '');
}

/**
 * Coincidencias de un subrayado contra los términos, en texto y en su nota. Todos los
 * términos tienen que aparecer (AND): una búsqueda de dos palabras quiere las dos.
 */
export function matchHighlight(highlight, terms) {
  const haystack = fold(highlight.text + ' ' + highlight.note);
  if (!terms.every((t) => haystack.includes(t))) return null;
  const score = terms.reduce((n, t) => n + countOccurrences(haystack, t), 0);
  return { score, snippet: snippetAround(highlight.text || highlight.note, terms[0]) };
}

// ---- Definición de las tools -----------------------------------------------

const LIST_BOOKS = {
  name: 'list_books',
  title: 'Listar los libros con anotaciones',
  description:
    'Devuelve los libros de la biblioteca del lector con cuántos subrayados, marcadores y ' +
    'notas de libreta tiene cada uno, y cuándo fue la última actividad. Empieza siempre por ' +
    'aquí para saber qué bookIds existen. Con catálogo (sync), también autor, estado, ' +
    'estanterías, formato, tamaño en bytes (`size`) y si el fichero está en el sync (`fileInSync`).\n\n' +
    'Ojo con el título: en la fuente de backup (`--backup`) solo hay título para los libros ' +
    'que pasaron por el agente, así que puede venir `null` — usa el `id` entonces.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  async run(source) {
    return { source: source.kind, books: await source.listBooks() };
  },
};

const GET_HIGHLIGHTS = {
  name: 'get_highlights',
  title: 'Subrayados de un libro',
  description:
    'Los subrayados (y sus notas al margen) de UN libro, en el orden en que están guardados. ' +
    'Los subrayados borrados no aparecen. El `note` de cada subrayado es la nota que el lector ' +
    'escribió sobre ese pasaje; las notas de libreta son otra cosa (usa `get_notes`).',
  inputSchema: {
    type: 'object',
    properties: {
      bookId: { type: 'string', description: 'Id del libro, tal como sale en `list_books`.' },
      book: { type: 'string', description: 'O el título del libro (o parte de él), si no sabes su id.' },
      limit: { type: 'integer', minimum: 1, maximum: LIMIT_MAX, description: 'Máximo a devolver (50 por defecto).' },
      offset: { type: 'integer', minimum: 0, description: 'Desplazamiento, para paginar un libro con muchos subrayados.' },
    },
    additionalProperties: false,
  },
  async run(source, args) {
    const bookId = await resolveBookArg(source, args);
    const limit = optionalInt(args, 'limit', { min: 1, max: LIMIT_MAX, def: LIMIT_DEFAULT });
    const offset = optionalInt(args, 'offset', { min: 0, max: Number.MAX_SAFE_INTEGER, def: 0 });
    const highlights = await source.getHighlights(bookId);
    const book = await source.bookInfo(bookId);
    const page = highlights.slice(offset, offset + limit);
    return {
      source: source.kind,
      bookId,
      bookTitle: book.title,
      total: highlights.length,
      offset,
      limit,
      returned: page.length,
      highlights: page,
    };
  },
};

const GET_NOTES = {
  name: 'get_notes',
  title: 'Notas de libreta de un libro',
  description:
    'Las notas de la libreta de un libro: los campos que el lector fue rellenando con el ' +
    'agente (problema actual, conceptos, plan de acción…). Cada nota trae su `fieldKey`, una ' +
    'etiqueta humanizada y el objetivo de la conversación de la que salió. Las notas borradas ' +
    'no aparecen.',
  inputSchema: {
    type: 'object',
    properties: {
      bookId: { type: 'string', description: 'Id del libro, tal como sale en `list_books`.' },
      book: { type: 'string', description: 'O el título del libro (o parte de él), si no sabes su id.' },
      limit: { type: 'integer', minimum: 1, maximum: LIMIT_MAX, description: 'Máximo a devolver (50 por defecto).' },
      offset: { type: 'integer', minimum: 0, description: 'Desplazamiento, para paginar.' },
    },
    additionalProperties: false,
  },
  async run(source, args) {
    const bookId = await resolveBookArg(source, args);
    const limit = optionalInt(args, 'limit', { min: 1, max: LIMIT_MAX, def: LIMIT_DEFAULT });
    const offset = optionalInt(args, 'offset', { min: 0, max: Number.MAX_SAFE_INTEGER, def: 0 });
    const notes = await source.getNotes(bookId);
    const book = await source.bookInfo(bookId);
    const page = notes.slice(offset, offset + limit);
    return {
      source: source.kind,
      bookId,
      bookTitle: book.title,
      total: notes.length,
      offset,
      limit,
      returned: page.length,
      notes: page,
    };
  },
};

const SEARCH_HIGHLIGHTS = {
  name: 'search_highlights',
  title: 'Buscar en los subrayados',
  description:
    'Busca en el texto de TODOS los subrayados y en sus notas, sin distinguir mayúsculas ni ' +
    'acentos («diseno» encuentra «diseño»). Todos los términos tienen que aparecer en el ' +
    'subrayado o en su nota (AND). Devuelve también un `snippet` con el contexto, útil para ' +
    'citar sin volcar el libro entero.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Lo que se busca. Varias palabras = todas tienen que aparecer.' },
      bookId: { type: 'string', description: 'Opcional: limita la búsqueda a un libro.' },
      book: { type: 'string', description: 'O el título del libro (o parte de él), si no sabes su id.' },
      limit: { type: 'integer', minimum: 1, maximum: LIMIT_MAX, description: 'Máximo a devolver (50 por defecto).' },
    },
    required: ['query'],
    additionalProperties: false,
  },
  async run(source, args) {
    const query = requireString(args, 'query');
    const bookId = await optionalBookArg(source, args);
    const limit = optionalInt(args, 'limit', { min: 1, max: LIMIT_MAX, def: LIMIT_DEFAULT });
    const terms = termsOf(query);
    if (!terms.length) throw new ToolError('La consulta no tiene ningún término buscable.');

    // Un `bookId` explícito se valida ANTES de buscar. Sin esto, un id con una letra mal devolvía
    // «cero resultados», que se lee como «ese libro no tiene nada subrayado» y no como «ese libro
    // no existe» — y el que se equivoca es el modelo, que puede corregirse si se le dice.
    if (bookId) await source.bookInfo(bookId);

    // Los ids salen de `titles()` (el manifest: UNA lectura en la fuente de Drive) y no de
    // `listBooks()` (una lectura POR LIBRO): buscar en toda la biblioteca no debe costar abrir
    // todos los libros antes de buscar.
    const books = bookId ? [bookId] : Object.keys(await source.titles());
    const results = [];
    for (const id of books) {
      let highlights;
      try {
        highlights = await source.getHighlights(id);
      } catch (e) {
        if (e instanceof SourceError) continue; // un libro ilegible no tumba la búsqueda
        throw e;
      }
      for (const h of highlights) {
        const m = matchHighlight(h, terms);
        if (m) results.push({ ...h, score: m.score, snippet: m.snippet });
      }
    }
    results.sort((a, b) => b.score - a.score || (b.timestamp || 0) - (a.timestamp || 0));
    return {
      source: source.kind,
      query,
      terms,
      scope: bookId || 'todos los libros',
      total: results.length,
      returned: Math.min(limit, results.length),
      results: results.slice(0, limit),
    };
  },
};

const READING_STATS = {
  name: 'reading_stats',
  title: 'Estadísticas de lectura',
  description:
    'Cuánto se ha leído de verdad en un rango: minutos y palabras de lectura a ritmo ' +
    'plausible (los saltos y el tiempo con el libro abierto sin leer no cuentan). Suma los ' +
    'dispositivos del lector, así que no hay desglose por dispositivo a propósito. ' +
    'Disponible solo con la fuente de Drive: el backup no lleva el registro de lectura.',
  capability: 'hasReadingStats',
  inputSchema: {
    type: 'object',
    properties: {
      range: {
        type: 'string',
        enum: RANGES,
        description: 'Ventana: today, 7d, 30d, 90d, 365d o all (7d por defecto).',
      },
      bookId: { type: 'string', description: 'Opcional: limita las cuentas a un libro.' },
      book: { type: 'string', description: 'O el título del libro (o parte de él), si no sabes su id.' },
      groupBy: {
        type: 'string',
        enum: GROUP_BY,
        description: 'Agrupación del desglose temporal: day, week o month (day por defecto).',
      },
    },
    additionalProperties: false,
  },
  async run(source, args) {
    const range = optionalString(args, 'range') || '7d';
    const bookId = await optionalBookArg(source, args);
    const groupBy = optionalString(args, 'groupBy') || 'day';
    const titles = await source.titles();
    // Mismo criterio que en la búsqueda: un `bookId` que no existe es un error, no un cero.
    if (bookId && !Object.hasOwn(titles, bookId)) {
      throw new UnknownBookError(bookId);
    }
    const days = await source.readingDays();
    return { source: source.kind, ...aggregateReading(days, { range, bookId, groupBy, titleOf: (id) => titles[id] || null }) };
  },
};

const LIST_DECKS = {
  name: 'list_decks',
  title: 'Mazos de flashcards',
  description:
    'Los mazos de flashcards del lector con sus contadores de repaso: cuántas tarjetas tiene ' +
    'cada uno, cuántas vencen hoy, cuántas son nuevas y cuántas hay suspendidas. Es el ' +
    'resumen para saber cómo va el estudio: NO devuelve el texto de las tarjetas (para eso, ' +
    '`get_deck`; para estudiar, `next_cards`). Sin `bookId` recorre toda la biblioteca y solo ' +
    'lista los libros que tienen mazos (`includeEmpty: true` para verlos todos); con él, solo ese libro. ' +
    'Pasa `tzOffset` para que «vencen hoy» sea el hoy del lector. ' +
    'Disponible solo con la fuente viva: el backup no lleva los mazos.',
  capability: 'hasAgentData',
  inputSchema: {
    type: 'object',
    properties: {
      bookId: { type: 'string', description: 'Opcional: limita el listado a un libro.' },
      book: { type: 'string', description: 'O el título del libro (o parte de él), si no sabes su id.' },
      tzOffset: { type: 'integer', minimum: -840, maximum: 720, description: 'Minutos, como Date#getTimezoneOffset del lector (España en invierno: -60). Decide qué día es «hoy» para contar las vencidas. Sin él, el día del servidor.' },
      includeEmpty: { type: 'boolean', description: 'También los libros sin mazos (por defecto no: sin bookId solo salen los que tienen alguno).' },
    },
    additionalProperties: false,
  },
  async run(source, args) {
    const bookId = await optionalBookArg(source, args);
    if (args.includeEmpty !== undefined && typeof args.includeEmpty !== 'boolean') throw new ToolError('«includeEmpty» es true o false.');
    const tz = args.tzOffset === undefined || args.tzOffset === null ? null : optionalInt(args, 'tzOffset', { min: -840, max: 720, def: 0 });
    const today = tz === null ? dayOf(Date.now()) : readerToday(Date.now(), tz);
    const titles = await source.titles();
    const ids = bookId ? [bookId] : Object.keys(titles);
    if (source.prefetch) await source.prefetch(ids);
    const books = [];
    for (const id of ids) {
      const decks = await source.decks(id);
      if (!decks.length && !bookId && !args.includeEmpty) continue;
      const rows = decks.map((d) => ({ ...deckRow(d, today), bookId: id, bookTitle: titles[id] || null }));
      books.push({ bookId: id, bookTitle: titles[id] || null, deckCount: rows.length, decks: rows });
    }
    return {
      source: source.kind,
      total: books.reduce((n, b) => n + b.deckCount, 0),
      due: books.reduce((n, b) => n + b.decks.reduce((m, d) => m + d.due, 0), 0),
      books,
    };
  },
};

const GET_DECK = {
  name: 'get_deck',
  title: 'Tarjetas de un mazo',
  description:
    'Las tarjetas de UN mazo: frente, dorso, capítulo de origen, si está suspendida y su ' +
    'estado de repaso (`due`, `reps`, `stability`, `difficulty`; una tarjeta sin `srs` es ' +
    'nueva). El mazo se identifica por `deckUid` (sale en `list_decks`) o por `scope` (el ' +
    'ámbito del libro para el que se generó). Con `limit` se pagina un mazo grande. Para ESTUDIAR, ' +
    '`dueOnly: true`: solo las que tocan hoy para el lector (con su `tzOffset`), primero las vencidas ' +
    '(la más atrasada antes) y después las nuevas; `due` son días desde epoch y `dueDate` el mismo día como fecha.',
  capability: 'hasAgentData',
  inputSchema: {
    type: 'object',
    properties: {
      bookId: { type: 'string', description: 'Id del libro, tal como sale en `list_books`.' },
      book: { type: 'string', description: 'O el título del libro (o parte de él), si no sabes su id.' },
      deckUid: { type: 'string', description: 'Uid del mazo (de `list_decks`): el identificador estable.' },
      deckId: { type: 'string', description: 'Id numérico del mazo (cambia de un dispositivo a otro: mejor `deckUid`).' },
      scope: { type: 'string', description: 'Ámbito del mazo dentro del libro (uno de los dos).' },
      limit: {
        type: 'integer',
        minimum: 1,
        maximum: DECK_LIMIT_MAX,
        description: 'Máximo de tarjetas a devolver (100 por defecto, 500 como tope).',
      },
      dueOnly: { type: 'boolean', description: 'Solo las que tocan hoy: vencidas primero y luego las nuevas. Sin suspendidas.' },
      tzOffset: { type: 'integer', minimum: -840, maximum: 720, description: 'Con dueOnly: minutos, como Date#getTimezoneOffset del lector (España en invierno: -60). Decide qué día es «hoy». 0 por defecto.' },
    },
    additionalProperties: false,
  },
  async run(source, args) {
    const bookId = await resolveBookArg(source, args);
    const deckUid = optionalString(args, 'deckUid');
    const deckId = optionalString(args, 'deckId');
    const scope = optionalString(args, 'scope');
    if (!deckUid && !deckId && !scope) {
      throw new ToolError(
        'Falta identificar el mazo: pasa «deckUid» (sale en `list_decks`) o «scope».',
      );
    }
    const limit = optionalInt(args, 'limit', { min: 1, max: DECK_LIMIT_MAX, def: DECK_LIMIT_DEFAULT });
    const decks = await source.decks(bookId);
    const deck = deckUid
      ? decks.find((d) => d && d.uid === deckUid)
      : deckId
      ? decks.find((d) => String(d && d.id) === String(deckId))
      : decks.find((d) => ((d && d.scope) || '') === scope);
    if (!deck) {
      const disponibles = decks
        .map((d) => (d && d.uid ? d.uid : d && d.id != null ? String(d.id) : '(sin id)') + (d.name ? ' («' + d.name + '»)' : ''))
        .join(', ');
      throw new ToolError(
        'No hay un mazo que coincida con ' +
          (deckUid ? 'deckUid «' + deckUid + '»' : deckId ? 'deckId «' + deckId + '»' : 'scope «' + scope + '»') +
          ' en ese libro.' +
          (disponibles ? ' Mazos disponibles: ' + disponibles + '.' : ' El libro no tiene mazos.'),
      );
    }
    if (args.dueOnly !== undefined && typeof args.dueOnly !== 'boolean') throw new ToolError('«dueOnly» es true o false.');
    const tz = optionalInt(args, 'tzOffset', { min: -840, max: 720, def: 0 });
    const live = liveCards(deck.cards);
    let cards = live;
    let study = null;
    if (args.dueOnly) {
      const today = readerToday(Date.now(), tz);
      const due = live.filter((c) => !c.suspended && seen(c) && c.srs.due <= today)
        .sort((x, y) => (x.srs.due - y.srs.due));
      // Nuevas = nunca repasadas, en el orden del mazo.
      const fresh = live.filter((c) => !c.suspended && !seen(c));
      cards = [...due, ...fresh];
      study = { today, todayDate: new Date(today * 86400000).toISOString().slice(0, 10), tzOffset: tz, due: due.length, new: fresh.length };
    }
    const page = cards.slice(0, limit).map(cardRow);
    return {
      source: source.kind,
      bookId,
      bookTitle: (await source.bookInfo(bookId)).title,
      deckUid: deck.uid || null,
      deckId: deck.id,
      name: deck.name || null,
      scope: deck.scope || null,
      cardType: deck.cardType || null,
      total: cards.length,
      ...(study ? { deckCards: live.length, study } : {}),
      limit,
      returned: page.length,
      truncated: cards.length > page.length,
      cards: page,
      exercises: liveExercises(deck).map(exerciseRow),
    };
  },
};

// ---- La siguiente tanda para estudiar ------------------------------------------------------

const NEXT_DEFAULT = 10;
const NEXT_MAX = 50;

/** Cursor opaco: la clave de orden de la última tarjeta entregada. */
// Sin Buffer: el Worker corre sin nodejs_compat. Base64url sobre UTF-8 con btoa/atob.
function encodeCursor(key) {
  const bin = Array.from(new TextEncoder().encode(JSON.stringify(key)), (b) => String.fromCharCode(b)).join('');
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeCursor(s) {
  try {
    const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const k = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
    if (Array.isArray(k) && k.length === 5 && (k[0] === 0 || k[0] === 1)) return k;
  } catch { /* cae abajo */ }
  throw new ToolError('«cursor» no es válido: usa el `nextCursor` de la respuesta anterior tal cual, o empieza sin cursor.');
}
/** Orden total: vencidas (la más atrasada antes) y después nuevas; luego libro, mazo y posición. */
function cmpKey(a, b) {
  for (let i = 0; i < 5; i++) {
    if (a[i] === b[i]) continue;
    return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

/** Lo justo para preguntar (y para apuntar la nota con review_cards): nada de estado SRS. */
function studyRow(c, deck, bookId, kind) {
  const front = c.front || '';
  return {
    uid: c.uid || null,
    deckUid: deck.uid || null,
    bookId,
    kind,
    type: c.type || 'basic',
    front,
    back: c.back || '',
    ...(c.type === 'mcq' && Array.isArray(c.options)
      ? { options: c.options.map((o) => ({ text: o.text, correct: Boolean(o.correct) })) }
      : {}),
    src: c.src || null,
  };
}

const NEXT_CARDS = {
  name: 'next_cards',
  title: 'Siguiente tanda de tarjetas para estudiar',
  description:
    'Las N siguientes tarjetas que tocan HOY, listas para preguntar: primero las vencidas (la más ' +
    'atrasada antes) y después las nuevas. De un mazo (`deckUid`), de un libro (`bookId`/`book`) o de ' +
    'toda la biblioteca (sin nada). Cada tarjeta trae lo justo: `uid`, `deckUid`, `bookId`, `kind` ' +
    '(due · new), `type`, `front`, `back`, `options` (mcq) y `src` (ancla para `get_passage`); los ' +
    'nombres de libros y mazos van una vez, en `books` y `decks`. Para la tanda siguiente, pasa ' +
    '`nextCursor` como `cursor` (null = no quedan). Las que ya puntuaste con `review_cards` salen solas ' +
    'de la lista; una que saltaste no vuelve en esta pasada. Pasa siempre el `tzOffset` del lector.',
  capability: 'hasAgentData',
  inputSchema: {
    type: 'object',
    properties: {
      bookId: { type: 'string', description: 'Opcional: solo ese libro (id de `list_books`).' },
      book: { type: 'string', description: 'O el título del libro (o parte de él).' },
      deckUid: { type: 'string', description: 'Opcional: solo ese mazo (de `list_decks`). No hace falta el libro.' },
      n: { type: 'integer', minimum: 1, maximum: NEXT_MAX, description: 'Cuántas tarjetas (10 por defecto, 50 como tope).' },
      tzOffset: { type: 'integer', minimum: -840, maximum: 720, description: 'Minutos, como Date#getTimezoneOffset del lector (España en invierno: -60). Decide qué día es «hoy». 0 por defecto.' },
      cursor: { type: 'string', description: 'El `nextCursor` de la respuesta anterior, para seguir.' },
      includeNew: { type: 'boolean', description: 'Si entran las nuevas después de las vencidas (true por defecto).' },
    },
    additionalProperties: false,
  },
  async run(source, args) {
    const n = optionalInt(args, 'n', { min: 1, max: NEXT_MAX, def: NEXT_DEFAULT });
    const tz = optionalInt(args, 'tzOffset', { min: -840, max: 720, def: 0 });
    if (args.includeNew !== undefined && typeof args.includeNew !== 'boolean') throw new ToolError('«includeNew» es true o false.');
    const includeNew = args.includeNew !== false;
    const after = optionalString(args, 'cursor') ? decodeCursor(args.cursor) : null;
    const deckUid = optionalString(args, 'deckUid');
    const bookId = await optionalBookArg(source, args);
    const titles = await source.titles();
    const ids = bookId ? [bookId] : Object.keys(titles);
    if (source.prefetch) await source.prefetch(ids);
    const today = readerToday(Date.now(), tz);
    // Orden de libros estable y legible: por título, luego id (la clave del cursor usa la posición).
    const order = ids.slice().sort((a, b) => byTitle(titles, a, b));
    const all = [];
    let deckFound = !deckUid;
    let due = 0;
    let fresh = 0;
    for (let bi = 0; bi < order.length; bi++) {
      const id = order[bi];
      const decks = await source.decks(id);
      for (const deck of decks) {
        if (!deck || (deckUid && deck.uid !== deckUid)) continue;
        deckFound = true;
        const live = liveCards(deck.cards);
        live.forEach((c, ci) => {
          if (c.suspended) return;
          if (seen(c)) {
            if (!(c.srs.due <= today)) return;
            due++;
            all.push({ key: [0, Number(c.srs.due) || 0, id, String(deck.uid || deck.id), ci], c, deck, id, kind: 'due' });
          } else if (includeNew) {
            fresh++;
            all.push({ key: [1, bi, id, String(deck.uid || deck.id), ci], c, deck, id, kind: 'new' });
          }
        });
      }
    }
    if (!deckFound) {
      throw new ToolError('No hay ningún mazo con deckUid «' + deckUid + '»' + (bookId ? ' en ese libro' : '') + '. Mira `list_decks`.');
    }
    all.sort((x, y) => cmpKey(x.key, y.key));
    const rest = after ? all.filter((x) => cmpKey(x.key, after) > 0) : all;
    const page = rest.slice(0, n);
    const books = {};
    const decks = {};
    for (const x of page) {
      books[x.id] = titles[x.id] || null;
      const du = x.deck.uid || String(x.deck.id);
      if (!decks[du]) decks[du] = { name: x.deck.name || null, bookId: x.id };
    }
    return {
      source: source.kind,
      today,
      todayDate: new Date(today * 86400000).toISOString().slice(0, 10),
      tzOffset: tz,
      due,
      new: includeNew ? fresh : null,
      remaining: rest.length - page.length,
      returned: page.length,
      nextCursor: rest.length > page.length ? encodeCursor(page[page.length - 1].key) : null,
      books,
      decks,
      cards: page.map((x) => studyRow(x.c, x.deck, x.id, x.kind)),
    };
  },
};

function byTitle(titles, a, b) {
  const at = titles[a] || '\uffff';
  const bt = titles[b] || '\uffff';
  if (at !== bt) return at < bt ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

// Los ejercicios del mazo (P43, ADR-058: la matriz vive en `deck.exercises`, no es tarjeta).
function liveExercises(deck) {
  return (Array.isArray(deck.exercises) ? deck.exercises : []).filter((e) => e && !e.deleted && e.spec);
}
function exerciseRow(e) {
  const sp = e.spec || {};
  return {
    uid: e.uid || null,
    type: e.type || sp.type || null,
    chapter: sp.chapter || null,
    title: sp.title || null,
    rows: Array.isArray(sp.rows) ? sp.rows.map((r) => r.label) : [],
    columns: Array.isArray(sp.columns) ? sp.columns.map((c) => c.label) : [],
    cells: Array.isArray(sp.cells) ? sp.cells.length : 0,
    given: Array.isArray(sp.cells) ? sp.cells.filter((c) => c.given).length : 0,
    last: e.last ? { correct: e.last.correct, total: e.last.total, ts: e.last.ts ?? null } : null,
    createdAt: e.createdAt ?? null,
    editedBy: e.editedBy || null,
  };
}

// Si un intento salió bien, según su modo: `choice` y `widget` por la corrección exacta,
// `written` por el veredicto del agente, `reveal` por la nota que se puso el propio lector
// (autoevaluado: se dice aparte en el resumen). La nota es la de FSRS en texto (study.js:
// again · hard · good · easy); «hard» es recordar con esfuerzo, así que cuenta como acierto,
// como en Anki.
const GRADE_OK = { again: false, hard: true, good: true, easy: true };
function attemptOk(a) {
  if (a.mode === 'choice' || a.mode === 'widget') return a.exact === true;
  if (a.mode === 'written') return a.verdict === 'good';
  if (a.mode === 'reveal') return a.grade in GRADE_OK ? GRADE_OK[a.grade] : null;
  // Estudio por voz: juzga el agente. Con veredicto manda el veredicto, como en `written`; sin
  // él, la nota que puso el agente.
  if (a.mode === 'spoken') return a.verdict ? a.verdict === 'good' : a.grade in GRADE_OK ? GRADE_OK[a.grade] : null;
  return null;
}

const ATTEMPT_LIMIT_DEFAULT = 100;
const ATTEMPT_LIMIT_MAX = 500;

const GET_ATTEMPTS = {
  name: 'get_attempts',
  title: 'Intentos de repaso y de ejercicios',
  description:
    'Lo que el lector ha practicado de UN libro (registro de intentos): cada repaso de tarjeta y ' +
    'cada ejercicio, con su modo (`reveal` = solo girar y autoevaluarse, `written` = escribió la ' +
    'respuesta, `spoken` = la dijo en voz alta a un agente que la juzgó, `choice` = pregunta con opciones, `widget` = ejercicio como la matriz), si salió ' +
    'bien y la latencia. Trae un `summary` ya calculado: por modo, el acierto total y el acierto ' +
    'A LA PRIMERA (el primer intento de cada tarjeta), y las matrices generadas frente a las ' +
    'hechas. Es lo que dice si un tipo de pregunta enseña: si el acierto a la primera ronda el ' +
    '100 %, no enseña. Filtra por `deckUid`, `mode` y `days`. Solo lectura.',
  capability: 'hasAttempts',
  inputSchema: {
    type: 'object',
    properties: {
      bookId: { type: 'string', description: 'Id del libro, tal como sale en `list_books`.' },
      book: { type: 'string', description: 'O el título del libro (o parte de él), si no sabes su id.' },
      deckUid: { type: 'string', description: 'Solo los intentos de las tarjetas de este mazo (y sus ejercicios).' },
      mode: { type: 'string', enum: ['reveal', 'written', 'spoken', 'choice', 'widget'], description: 'Solo un modo.' },
      days: { type: 'integer', minimum: 1, maximum: 3650, description: 'Solo los de los últimos N días.' },
      limit: { type: 'integer', minimum: 0, maximum: ATTEMPT_LIMIT_MAX, description: 'Intentos a listar, los más recientes primero (100 por defecto; 0 = solo el resumen).' },
    },
    additionalProperties: false,
  },
  async run(source, args) {
    const bookId = await resolveBookArg(source, args);
    const deckUid = optionalString(args, 'deckUid');
    const mode = optionalString(args, 'mode');
    const limit = optionalInt(args, 'limit', { min: 0, max: ATTEMPT_LIMIT_MAX, def: ATTEMPT_LIMIT_DEFAULT });
    const days = optionalInt(args, 'days', { min: 1, max: 3650, def: 0 });
    const decks = await source.decks(bookId);
    const scoped = deckUid ? decks.filter((d) => d && d.uid === deckUid) : decks;
    if (deckUid && !scoped.length) throw new ToolError('No hay ningún mazo con deckUid «' + deckUid + '» en ese libro.');
    // Las tarjetas y los ejercicios del ámbito: el intento de un ejercicio no lleva deckUid,
    // se reconoce por la huella de su spec (core.js · specHash, la misma que guarda la app).
    const cardInfo = new Map();
    for (const d of scoped) for (const c of liveCards(d.cards)) cardInfo.set(c.uid, { type: c.type || 'basic', deckUid: d.uid });
    const exByHash = new Map();
    for (const d of scoped) for (const e of liveExercises(d)) exByHash.set(specHash(e.spec), { e, deckUid: d.uid });
    const since = days ? Date.now() - days * 86400000 : 0;
    const all = (await source.attempts(bookId))
      .filter((a) => (a.cardUid ? cardInfo.has(a.cardUid) : a.mode === 'widget' ? (!deckUid || exByHash.has(a.cardHash)) : !deckUid))
      .filter((a) => !mode || a.mode === mode)
      .filter((a) => !since || (a.ts || 0) >= since)
      .sort((x, y) => (x.ts || 0) - (y.ts || 0));

    const byMode = {};
    const seen = new Set();
    for (const a of all) {
      const m = (byMode[a.mode || 'unknown'] ||= { attempts: 0, correct: 0, judged: 0, firstTry: { cards: 0, correct: 0 } });
      const ok = attemptOk(a);
      m.attempts++;
      if (ok !== null) { m.judged++; if (ok) m.correct++; }
      const k = a.cardUid || (a.mode === 'widget' ? 'w:' + a.cardHash : null);
      if (k && !seen.has(k)) {
        seen.add(k);
        if (ok !== null) { m.firstTry.cards++; if (ok) m.firstTry.correct++; }
      }
    }
    const rate = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : null);
    for (const m of Object.values(byMode)) {
      m.correctRate = rate(m.correct, m.judged);
      m.firstTry.rate = rate(m.firstTry.correct, m.firstTry.cards);
    }
    if (byMode.spoken) byMode.spoken.note = 'por voz: el lector respondió en alto y el agente juzgó (veredicto good, o la nota si no hay veredicto)';
    if (byMode.reveal) byMode.reveal.note = 'autoevaluado: la nota (hard, good o easy cuentan como acierto) la pone el propio lector';
    const cells = all.filter((a) => a.mode === 'widget' && a.widget).reduce((s, a) => ({ correct: s.correct + (a.widget.correct || 0), total: s.total + (a.widget.total || 0) }), { correct: 0, total: 0 });
    const done = new Set(all.filter((a) => a.mode === 'widget').map((a) => a.cardHash));
    const exercises = [...exByHash.entries()].map(([h, { e, deckUid: du }]) => ({ uid: e.uid || null, deckUid: du, chapter: (e.spec && e.spec.chapter) || null, done: done.has(h) }));

    const rows = all.slice().reverse().slice(0, limit).map((a) => ({
      ts: a.ts ?? null,
      mode: a.mode || null,
      ok: attemptOk(a),
      verdict: a.verdict ?? null,
      exact: a.exact ?? null,
      grade: a.grade ?? null,
      latencyMs: a.latencyMs ?? null,
      cardUid: a.cardUid || null,
      cardType: a.cardUid && cardInfo.has(a.cardUid) ? cardInfo.get(a.cardUid).type : null,
      deckUid: a.cardUid && cardInfo.has(a.cardUid) ? cardInfo.get(a.cardUid).deckUid : (exByHash.get(a.cardHash) || {}).deckUid || null,
      ...(a.widget ? { widget: { type: a.widget.type, correct: a.widget.correct, total: a.widget.total } } : {}),
      // Lo que escribió el lector es texto suyo: solo con el permiso de leer texto.
      ...(source.canReadText && a.answer != null ? { answer: a.answer } : {}),
      ...(source.canReadText && a.comment != null ? { comment: a.comment } : {}),
    }));
    return {
      source: source.kind,
      bookId,
      bookTitle: (await source.bookInfo(bookId)).title,
      total: all.length,
      returned: rows.length,
      summary: {
        byMode,
        matrixCells: cells.total ? { ...cells, rate: rate(cells.correct, cells.total) } : null,
        exercises: { generated: exercises.length, done: exercises.filter((x) => x.done).length, list: exercises },
      },
      attempts: rows,
    };
  },
};

const LIST_ARTIFACTS = {
  name: 'list_artifacts',
  title: 'Artefactos del Studio',
  description:
    'Qué salió del Studio (resúmenes, mapas mentales, infografías, figuras) y de qué libro, ' +
    'con una `preview` de como mucho 200 caracteres del contenido: metadatos para elegir qué ' +
    'abrir, nunca el contenido entero (para eso, `get_artifact`). Con `kind` filtras por tipo ' +
    '(summary, mindmap, infographic, figures). Solo con la fuente viva: el backup no los lleva.',
  capability: 'hasAgentData',
  inputSchema: {
    type: 'object',
    properties: {
      bookId: { type: 'string', description: 'Opcional: limita el listado a un libro.' },
      book: { type: 'string', description: 'O el título del libro (o parte de él), si no sabes su id.' },
      kind: {
        type: 'string',
        description: 'Opcional: filtra por tipo de artefacto (summary, mindmap, infographic, figures).',
      },
    },
    additionalProperties: false,
  },
  async run(source, args) {
    const bookId = await optionalBookArg(source, args);
    const kind = optionalString(args, 'kind');
    const titles = await source.titles();
    const ids = bookId ? [bookId] : Object.keys(titles);
    const artifacts = [];
    for (const id of ids) {
      for (const a of await source.artifacts(id)) {
        if (kind && a.kind !== kind) continue;
        artifacts.push({
          key: a.key,
          bookId: id,
          bookTitle: titles[id] || null,
          kind: a.kind || null,
          createdAt: Number(a.createdAt) || null,
          updatedAt: Number(a.updatedAt) || null,
          preview: previewOf(a.result, ARTIFACT_PREVIEW_CHARS),
        });
      }
    }
    return { source: source.kind, total: artifacts.length, artifacts };
  },
};

const GET_ARTIFACT = {
  name: 'get_artifact',
  title: 'Contenido de un artefacto',
  description:
    'El `result` completo de UN artefacto del Studio (el que sale en `list_artifacts`), ' +
    'serializado como texto con un tope de 20000 caracteres: si lo excede, se trunca y se ' +
    'avisa con `truncated: true` y `totalChars`. Solo con la fuente viva.',
  capability: 'hasAgentData',
  inputSchema: {
    type: 'object',
    properties: {
      bookId: { type: 'string', description: 'Id del libro al que pertenece el artefacto.' },
      book: { type: 'string', description: 'O el título del libro (o parte de él), si no sabes su id.' },
      key: { type: 'string', description: 'Clave del artefacto, tal como sale en `list_artifacts`.' },
    },
    required: ['key'],
    additionalProperties: false,
  },
  async run(source, args) {
    const bookId = await resolveBookArg(source, args);
    const key = requireString(args, 'key');
    const artifacts = await source.artifacts(bookId);
    const artifact = artifacts.find((a) => String(a && a.key) === String(key));
    if (!artifact) {
      throw new ToolError(
        'No hay un artefacto con key «' + key +
          '» en ese libro. Usa `list_artifacts` para ver las claves que hay.',
      );
    }
    const text = typeof artifact.result === 'string' ? artifact.result : JSON.stringify(artifact.result ?? null);
    const truncated = text.length > ARTIFACT_MAX_CHARS;
    return {
      source: source.kind,
      bookId,
      key: artifact.key,
      kind: artifact.kind || null,
      createdAt: Number(artifact.createdAt) || null,
      updatedAt: Number(artifact.updatedAt) || null,
      totalChars: text.length,
      truncated,
      result: truncated ? text.slice(0, ARTIFACT_MAX_CHARS) : text,
    };
  },
};

/** Todas las definiciones, en el orden en que se anuncian. `capability` nombra el flag de la
 * fuente que tiene que estar a `true` para que la tool se anuncie (si no lo lleva, sale siempre). */
export const ALL_TOOLS = [
  LIST_BOOKS,
  GET_HIGHLIGHTS,
  GET_NOTES,
  SEARCH_HIGHLIGHTS,
  READING_STATS,
  LIST_DECKS,
  GET_DECK,
  NEXT_CARDS,
  GET_ATTEMPTS,
  LIST_ARTIFACTS,
  GET_ARTIFACT,
  ...TEXT_TOOLS,
  ...LIBRARY_SEARCH_TOOLS,
  ...WRITE_TOOLS,
  ...ARTIFACT_TOOLS,
  ...LIBRARY_TOOLS,
  ...PROFILE_TOOLS,
  ...UPLOAD_TOOLS,
];

/**
 * Lo que se anuncia por MCP para una fuente concreta. Una tool que la fuente no puede
 * responder NO se anuncia (y no se ejecuta aunque se la llame a mano): una tool que siempre
 * responde «no hay datos» es peor que una tool que no existe — el modelo no la llama.
 */
// Anotaciones MCP: `readOnlyHint: true` en las tools que no tocan nada — el cliente las pinta
// como lectura y se ahorra la confirmación. Sale del verbo del nombre (list_/get_/search_/read_,
// y `reading_stats`, `next_cards`) para no repetir un campo en cuarenta definiciones; una tool
// de escritura no lleva la anotación (por defecto, una tool puede cambiar datos).
const SOLO_LECTURA = /^(?:list|get|search|read)_|^(?:reading_stats|next_cards)$/;

export function toolsFor(source) {
  return ALL_TOOLS.filter((t) => !t.capability || source[t.capability]).map(
    ({ name, title, description, inputSchema }) => ({
      name, title, description, inputSchema,
      ...(SOLO_LECTURA.test(name) ? { annotations: { readOnlyHint: true } } : {}),
    }),
  );
}

/** El ejecutor de una tool, o `null`. */
export function findTool(source, name) {
  const found = ALL_TOOLS.find((t) => t.name === name);
  if (!found) return null;
  if (found.capability && !source[found.capability]) return null;
  return found;
}

function idsHint(books) {
  const ids = books.map((b) => b.id);
  const shown = ids.slice(0, MAX_LISTED_IDS);
  return (
    'Libros disponibles: ' +
    shown.join(', ') +
    (ids.length > shown.length ? ', … (' + ids.length + ' en total)' : '')
  );
}

/**
 * Ejecuta una tool y devuelve un resultado MCP (`{ content, isError? }`). Nunca lanza por un
 * fallo previsto: el modelo tiene que poder leerlo y corregir la llamada.
 */
export async function callTool(source, name, rawArgs) {
  const tool = findTool(source, name);
  if (!tool) {
    const disponibles = toolsFor(source).map((t) => t.name).join(', ');
    return errorResult('Tool desconocida: «' + name + '». Disponibles: ' + disponibles + '.');
  }
  try {
    const args = asObject(rawArgs);
    // Un argumento que la tool no conoce se rechaza: ignorarlo devolvía otra cosa sin avisar
    // (list_decks con `book` listaba toda la biblioteca).
    const props = tool.inputSchema && tool.inputSchema.properties;
    if (props && tool.inputSchema.additionalProperties === false) {
      const unknown = Object.keys(args).filter((k) => !Object.hasOwn(props, k));
      if (unknown.length) {
        throw new ToolError('Argumento desconocido para ' + tool.name + ': ' + unknown.map((k) => '«' + k + '»').join(', ') +
          '. Acepta: ' + Object.keys(props).join(', ') + '.');
      }
    }
    const payload = await tool.run(source, args);
    return {
      content: [{ type: 'text', text: JSON.stringify(payload) }],
    };
  } catch (e) {
    if (e instanceof UnknownBookError) {
      try {
        return errorResult(e.message + '. ' + idsHint(await source.listBooks()));
      } catch {
        return errorResult(e.message);
      }
    }
    if (e instanceof ToolError || e instanceof SourceError) return errorResult(e.message);
    throw e;
  }
}

function errorResult(message) {
  return { content: [{ type: 'text', text: message }], isError: true };
}
