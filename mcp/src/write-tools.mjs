// write-tools.mjs — lo que un agente puede CAMBIAR en la biblioteca: tarjetas y mazos (y, más
// adelante, artefactos del Studio). Solo existen con una fuente que sabe escribir (`writeBook`:
// el MCP del Worker del sync) y un token con permiso de escritura (`canWrite`). En el MCP local,
// ni se anuncian.
//
// Reglas, las mismas que sigue la app al escribir una tarjeta (db.js · updateDeck/stampCards),
// porque lo que se escribe aquí lo fusionan después los dispositivos:
//   - cada tarjeta que cambia lleva `updatedAt` y `textAt` nuevos (el merge funde texto y repaso
//     por separado: reescribir una tarjeta NO toca su repaso);
//   - borrar es dejar un tombstone (`deleted`), nunca quitarla del array;
//   - los mazos se identifican por `uid`: el `id` numérico es de cada dispositivo;
//   - cada cambio deja `editedBy` («agent:<nombre del token>») y la versión anterior del
//     fichero queda en el historial (Ajustes → Datos → Historial de versiones).
//
// Todas aceptan `dry_run`: devuelven el antes y el después sin escribir nada.

import { ToolError } from './errors.mjs';
import { resolveBookArg, fold } from './book-arg.mjs';
import { chapterText, bookPassages } from './text-tools.mjs';
import { skeleton } from '../../app/js/pdf-anchor.js';
import { validateMcqItem, MCQ_LIMITS } from '../../app/js/ai/widgets/mcq.js';
import { verifyQuotes, WIDGET_VERSION } from '../../app/js/ai/widgets/core.js';
import { validateMatrix, matrixCites, MATRIX_LIMITS } from '../../app/js/ai/widgets/matrix.js';
import { grade, withParameters, RATINGS } from '../../app/js/ai/srs.js';

const MAX_CARDS = 100;
const MAX_TEXT = 4000;
const CARD_TYPES = ['basic', 'cloze'];
// Las que se pueden CREAR: también la pregunta con opciones de P43 F4 (widgets/mcq.js). No se
// editan desde aquí (update_cards), como las visuales: para cambiar una, se borra y se crea.
const NEW_TYPES = [...CARD_TYPES, 'mcq'];
const SRC = /^a\d+$/;   // ancla de pasaje, como la cita de los widgets (core.js · citeErrors)
const OPTION_IDS = ['a', 'b', 'c', 'd'];
const CLOZE_HOLE = /\{\{c\d+::[\s\S]*?\}\}/;   // como deck-manager.js · CLOZE_HOLE
const DECK_TYPES = ['basic', 'cloze', 'mixed'];

// Como figures.js · normalizeText: tildes, mayúsculas y puntuación fuera (para los duplicados).
function normalizeText(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

const emptyBook = () => ({ local: {}, convos: [], messages: [], notes: [], ratings: [], artifacts: [], decks: [], attempts: [], meta: null });
const live = (xs) => (Array.isArray(xs) ? xs : []).filter((x) => x && !x.deleted);
const agentOf = (source) => 'agent:' + (source.agentName || 'MCP');
const dryRunOf = (args) => args.dry_run === true;

function text(v, name, { required = false } = {}) {
  if (v === undefined || v === null) {
    if (required) throw new ToolError('Falta «' + name + '».');
    return undefined;
  }
  if (typeof v !== 'string') throw new ToolError('«' + name + '» tiene que ser texto.');
  const s = v.trim();
  if (required && !s) throw new ToolError('«' + name + '» no puede ir vacío.');
  if (s.length > MAX_TEXT) throw new ToolError('«' + name + '» pasa de ' + MAX_TEXT + ' caracteres.');
  return s;
}

function list(args, name) {
  const v = args[name];
  if (!Array.isArray(v) || !v.length) throw new ToolError('«' + name + '» tiene que ser una lista no vacía.');
  if (v.length > MAX_CARDS) throw new ToolError('Como mucho ' + MAX_CARDS + ' elementos por llamada en «' + name + '».');
  return v;
}

// El mazo por `deckUid` (estable) o, por compatibilidad, `deckId` (el número de list_decks).
function findDeck(book, args) {
  const uid = typeof args.deckUid === 'string' ? args.deckUid.trim() : '';
  const id = args.deckId !== undefined && args.deckId !== null ? String(args.deckId) : '';
  if (!uid && !id) throw new ToolError('Falta el mazo: pasa «deckUid» (sale en list_decks).');
  const decks = live(book.decks);
  const deck = uid ? decks.find((d) => d.uid === uid) : decks.find((d) => String(d.id) === id);
  if (!deck) {
    const hay = decks.map((d) => `${d.uid} («${d.name || ''}»)`).join(', ');
    throw new ToolError('No hay ese mazo en el libro.' + (hay ? ' Mazos: ' + hay + '.' : ' El libro no tiene mazos.'));
  }
  return deck;
}

// Una tarjeta nueva o un cambio de contenido: se valida como en la app (deck-manager.js ·
// validateCardInput) para que el agente no pueda guardar nada que la app rechazaría.
function checkCard(card, fronts, label) {
  if (!NEW_TYPES.includes(card.type)) throw new ToolError(label + ': «type» tiene que ser basic, cloze o mcq.');
  if (!card.front) throw new ToolError(label + ': el anverso («front») no puede ir vacío.');
  if (card.type === 'cloze' && !CLOZE_HOLE.test(card.front)) {
    throw new ToolError(label + ': una tarjeta cloze necesita al menos un hueco {{c1::…}} en «front».');
  }
  const norm = normalizeText(card.front);
  if (fronts.has(norm)) throw new ToolError(label + ': ya hay una tarjeta con ese anverso en el mazo.');
  fronts.add(norm);
}

const view = (c) => ({
  uid: c.uid, type: c.type || 'basic', front: c.front || '', back: c.back || '', chapter: c.chapter || null,
  ...(c.src ? { src: c.src } : {}),
  ...(c.type === 'mcq' ? { options: (c.options || []).length } : {}),
  suspended: !!c.suspended,
});

// Una pregunta con opciones, con la forma que guarda la app (widgets/practice.js · mcqCard) y
// validada con el mismo código (validateMcqItem). La cita se comprueba contra el texto del
// capítulo en `prepareCards`, antes de escribir.
function mcqFields(input, label) {
  const opts = Array.isArray(input.options) ? input.options : [];
  const item = {
    id: 'q',
    stem: typeof input.front === 'string' ? input.front.trim() : '',
    options: opts.map((o, i) => ({
      id: OPTION_IDS[i] || String(i),
      text: o && typeof o.text === 'string' ? o.text.trim() : o && o.text,
      correct: o && o.correct,
      feedback: o && typeof o.feedback === 'string' ? o.feedback.trim() : o && o.feedback,
    })),
    cite: { quote: typeof input.quote === 'string' ? input.quote.trim() : input.quote, ...(input.src ? { src: input.src } : {}) },
  };
  const errors = validateMcqItem(item, 'pregunta');
  if (errors.length) throw new ToolError(label + ': ' + errors.join('; ') + '.');
  const right = item.options.find((o) => o.correct);
  return {
    back: [right.text, right.feedback].filter(Boolean).join('\n\n'),
    options: item.options,
    quote: item.cite.quote,
  };
}

function newCard(input, i, deck, now, by) {
  if (!input || typeof input !== 'object') throw new ToolError('Tarjeta ' + (i + 1) + ': tiene que ser un objeto.');
  const type = input.type || (deck.cardType === 'cloze' ? 'cloze' : 'basic');
  const card = {
    uid: crypto.randomUUID(),
    type,
    front: text(input.front, 'front', { required: true }),
    back: text(input.back, 'back') || '',
    chapter: text(input.chapter, 'chapter') ?? (deck.scope || ''),
    src: text(input.src, 'src') || '',
    updatedAt: now,
    textAt: now,
    editedBy: by,
  };
  if (card.src && !SRC.test(card.src)) throw new ToolError('Tarjeta ' + (i + 1) + ': «src» es un ancla de pasaje como a42 (sale en read_chapter y search_book).');
  if (type === 'mcq') Object.assign(card, mcqFields(input, 'Tarjeta ' + (i + 1)));
  else if (input.options !== undefined || input.quote !== undefined) {
    throw new ToolError('Tarjeta ' + (i + 1) + ': «options» y «quote» solo van en una tarjeta mcq.');
  }
  return card;
}

// Lo que se comprueba contra el TEXTO del libro antes de escribir (es asíncrono y onBook no):
// la cita de cada pregunta con opciones tiene que estar en su capítulo, y el `src` de cualquier
// tarjeta, ser un pasaje de ese capítulo. Sin texto en el sync, una pregunta con opciones no se
// acepta (la cita es su garantía, ADR-057) y un `src` se acepta solo por su forma.
async function prepareCards(source, args, scopeOf) {
  const cards = Array.isArray(args.cards) ? args.cards : [];
  if (!cards.some((c) => c && (c.type === 'mcq' || c.src))) return;
  const bookId = await resolveBookArg(source, args);
  const scope = await scopeOf(bookId);
  const cache = new Map();
  const textOf = async (ch) => {
    if (!cache.has(ch)) cache.set(ch, ch ? await chapterText(source, bookId, ch) : null);
    return cache.get(ch);
  };
  for (const [i, c] of cards.entries()) {
    if (!c || typeof c !== 'object' || !(c.type === 'mcq' || c.src)) continue;
    const label = 'Tarjeta ' + (i + 1);
    const ch = (typeof c.chapter === 'string' && c.chapter.trim()) || scope || '';
    const t = await textOf(ch);
    if (c.type === 'mcq') {
      if (!t) {
        throw new ToolError(label + ': una pregunta con opciones necesita el texto del capítulo para comprobar la cita ' +
          '(permiso «text» y el libro troceado en el sync) y un capítulo que exista («chapter» o el ámbito del mazo).');
      }
      if (typeof c.quote === 'string' && verifyQuotes([{ where: label, cite: { quote: c.quote } }], t.text).length) {
        throw new ToolError(label + ': la cita («quote») no está en «' + t.title + '». Tiene que ser literal, copiada de read_chapter o search_book.');
      }
    }
    if (c.src && t && SRC.test(String(c.src)) && !t.anchors.has(String(c.src))) {
      throw new ToolError(label + ': el pasaje «' + c.src + '» no es de «' + t.title + '».');
    }
  }
}

const scopeOfDeck = (source, args) => async (bookId) => {
  const deck = (await source.decks(bookId) || []).find((d) => d && d.uid === args.deckUid);
  return deck ? deck.scope || '' : '';
};

// Cambiar el fichero del libro con `fn(book, now, bookId)` → { result, changed }.
async function onBook(source, args, fn) {
  const bookId = await resolveBookArg(source, args);
  const dryRun = dryRunOf(args);
  const result = await source.writeBook(bookId, (raw) => {
    const book = raw && typeof raw === 'object' ? raw : emptyBook();
    if (!Array.isArray(book.decks)) book.decks = [];
    const out = fn(book, Date.now(), bookId);
    return { next: out.changed ? book : null, result: out.result };
  }, { dryRun });
  return { source: source.kind, bookId, applied: !dryRun, ...result };
}

const BOOK_PROPS = {
  bookId: { type: 'string', description: 'Id del libro (de `list_books`).' },
  book: { type: 'string', description: 'O el título del libro (o parte).' },
};
const DECK_PROPS = {
  deckUid: { type: 'string', description: 'Uid del mazo (de `list_decks`).' },
};
const DRY_RUN = { dry_run: { type: 'boolean', description: 'true: enseña el antes y el después sin escribir nada.' } };
const NEW_CARD_SCHEMA = {
  type: 'object',
  properties: {
    type: {
      type: 'string', enum: NEW_TYPES,
      description: 'basic (pregunta/respuesta), cloze (huecos {{c1::…}} en front) o mcq (pregunta con opciones: ' +
        '`front` el enunciado, `options` y `quote`; sin `back`, que sale de la correcta).',
    },
    front: { type: 'string' },
    back: { type: 'string' },
    chapter: { type: 'string', description: 'Capítulo de origen (por defecto, el del mazo).' },
    src: { type: 'string', description: 'Ancla del pasaje (aN, de read_chapter/search_book): «Ver el pasaje» en el repaso.' },
    options: {
      type: 'array', minItems: MCQ_LIMITS.options[0], maxItems: MCQ_LIMITS.options[1],
      description: 'Solo mcq: ' + MCQ_LIMITS.options[0] + '–' + MCQ_LIMITS.options[1] + ' opciones, exactamente una correcta. ' +
        'Cada una con su `feedback`: por qué es la correcta o en qué se equivoca quien la elige.',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, correct: { type: 'boolean' }, feedback: { type: 'string' } },
        required: ['text', 'correct', 'feedback'],
        additionalProperties: false,
      },
    },
    quote: { type: 'string', description: 'Solo mcq: cita LITERAL del capítulo que sostiene la correcta (se comprueba contra el texto).' },
  },
  required: ['front'],
  additionalProperties: false,
};

const ADD_CARDS = {
  name: 'add_cards',
  title: 'Añadir tarjetas a un mazo',
  description:
    'Añade tarjetas (basic, cloze o mcq) a un mazo existente. Cada una entra como NUEVA para el ' +
    'repaso. Se rechazan las que repiten un anverso del mazo, las cloze sin hueco y las mcq cuya ' +
    'cita no está en el capítulo. Con `src` (ancla de read_chapter) la tarjeta enlaza a su pasaje. ' +
    'Hasta ' + MAX_CARDS + ' por llamada. Con `dry_run` solo enseña lo que añadiría.',
  capability: 'canWrite',
  inputSchema: {
    type: 'object',
    properties: { ...BOOK_PROPS, ...DECK_PROPS, cards: { type: 'array', items: NEW_CARD_SCHEMA }, ...DRY_RUN },
    required: ['deckUid', 'cards'],
    additionalProperties: false,
  },
  run: async (source, args) => (await prepareCards(source, args, scopeOfDeck(source, args)), onBook(source, args, (book, now) => {
    const deck = findDeck(book, args);
    const fronts = new Set(live(deck.cards).map((c) => normalizeText(c.front)));
    const added = list(args, 'cards').map((input, i) => {
      const c = newCard(input, i, deck, now, agentOf(source));
      checkCard(c, fronts, 'Tarjeta ' + (i + 1));
      return c;
    });
    deck.cards = (deck.cards || []).concat(added);
    deck.updatedAt = now;
    return { changed: true, result: { deckUid: deck.uid, added: added.map(view) } };
  })),
};

const UPDATE_CARDS = {
  name: 'update_cards',
  title: 'Editar tarjetas',
  description:
    'Cambia anverso, reverso, tipo, capítulo, pasaje (`src`) o suspensión de tarjetas de un mazo, por su `uid` ' +
    '(de `get_deck`). El repaso de cada tarjeta se CONSERVA. Para dividir una tarjeta en dos: ' +
    'edítala aquí y añade la otra con `add_cards`. Con `dry_run`, el antes y el después.',
  capability: 'canWrite',
  inputSchema: {
    type: 'object',
    properties: {
      ...BOOK_PROPS, ...DECK_PROPS,
      changes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            uid: { type: 'string' },
            type: { type: 'string', enum: CARD_TYPES },
            front: { type: 'string' },
            back: { type: 'string' },
            chapter: { type: 'string' },
            src: { type: 'string', description: 'Ancla del pasaje (aN); vacío lo quita.' },
            suspended: { type: 'boolean' },
          },
          required: ['uid'],
          additionalProperties: false,
        },
      },
      ...DRY_RUN,
    },
    required: ['deckUid', 'changes'],
    additionalProperties: false,
  },
  run: (source, args) => onBook(source, args, (book, now) => {
    const deck = findDeck(book, args);
    const byUid = new Map(live(deck.cards).map((c) => [c.uid, c]));
    const changes = list(args, 'changes');
    const touched = new Set(changes.map((ch) => ch && ch.uid));
    const fronts = new Set(live(deck.cards).filter((c) => !touched.has(c.uid)).map((c) => normalizeText(c.front)));
    const updated = [];
    for (const [i, ch] of changes.entries()) {
      const cur = ch && byUid.get(ch.uid);
      if (!cur) throw new ToolError('Cambio ' + (i + 1) + ': no hay ninguna tarjeta viva con uid «' + (ch && ch.uid) + '» en el mazo.');
      if (!CARD_TYPES.includes(cur.type || 'basic')) throw new ToolError('Cambio ' + (i + 1) + ': las tarjetas visuales (' + cur.type + ') no se editan desde aquí.');
      const next = { ...cur };
      for (const k of ['type', 'front', 'back', 'chapter']) {
        const v = text(ch[k], k);
        if (v !== undefined) next[k] = v;
      }
      if (typeof ch.src === 'string') {
        const src = ch.src.trim();
        if (src && !SRC.test(src)) throw new ToolError('Cambio ' + (i + 1) + ': «src» es un ancla de pasaje como a42.');
        next.src = src;
      }
      if (typeof ch.suspended === 'boolean') next.suspended = ch.suspended;
      if (!next.type) next.type = 'basic';
      if (!CARD_TYPES.includes(next.type)) throw new ToolError('Cambio ' + (i + 1) + ': «type» tiene que ser basic o cloze.');
      checkCard(next, fronts, 'Cambio ' + (i + 1));
      const before = view(cur);
      const after = view(next);
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      Object.assign(next, { updatedAt: now, textAt: now, editedBy: agentOf(source) });
      deck.cards[deck.cards.indexOf(cur)] = next;
      updated.push({ uid: cur.uid, before, after });
    }
    if (updated.length) deck.updatedAt = now;
    return { changed: updated.length > 0, result: { deckUid: deck.uid, updated } };
  }),
};

const DELETE_CARDS = {
  name: 'delete_cards',
  title: 'Borrar tarjetas',
  description:
    'Borra tarjetas de un mazo por su `uid`, con su repaso. El borrado llega a todos los ' +
    'dispositivos. Para apartarla sin perder el repaso, mejor `update_cards` con suspended=true.',
  capability: 'canWrite',
  inputSchema: {
    type: 'object',
    properties: { ...BOOK_PROPS, ...DECK_PROPS, uids: { type: 'array', items: { type: 'string' } }, ...DRY_RUN },
    required: ['deckUid', 'uids'],
    additionalProperties: false,
  },
  run: (source, args) => onBook(source, args, (book, now) => {
    const deck = findDeck(book, args);
    const deleted = [];
    for (const uid of list(args, 'uids')) {
      const i = (deck.cards || []).findIndex((c) => c && c.uid === uid && !c.deleted);
      if (i < 0) throw new ToolError('No hay ninguna tarjeta viva con uid «' + uid + '» en el mazo.');
      deleted.push(view(deck.cards[i]));
      deck.cards[i] = { ...deck.cards[i], front: '', back: '', deleted: true, deletedAt: now, updatedAt: now, textAt: now, editedBy: agentOf(source) };
    }
    deck.updatedAt = now;
    return { changed: true, result: { deckUid: deck.uid, deleted } };
  }),
};

const CREATE_DECK = {
  name: 'create_deck',
  title: 'Crear un mazo',
  description:
    'Crea un mazo para un libro (o un capítulo, con `scope`), opcionalmente con sus primeras ' +
    'tarjetas (las mismas reglas que add_cards, mcq incluidas). Devuelve su `deckUid`. Con `dry_run`, solo lo enseña.',
  capability: 'canWrite',
  inputSchema: {
    type: 'object',
    properties: {
      ...BOOK_PROPS,
      name: { type: 'string', description: 'Nombre del mazo.' },
      scope: { type: 'string', description: 'Capítulo o ámbito (vacío = el libro entero).' },
      cardType: { type: 'string', enum: DECK_TYPES },
      cards: { type: 'array', items: NEW_CARD_SCHEMA },
      ...DRY_RUN,
    },
    required: ['name'],
    additionalProperties: false,
  },
  run: async (source, args) => (await prepareCards(source, args, async () => (typeof args.scope === 'string' ? args.scope.trim() : '')), onBook(source, args, (book, now, bookId) => {
    const name = text(args.name, 'name', { required: true });
    const scope = text(args.scope, 'scope') || '';
    const cardType = args.cardType === undefined ? 'mixed' : args.cardType;
    if (!DECK_TYPES.includes(cardType)) throw new ToolError('«cardType» tiene que ser basic, cloze o mixed.');
    if (live(book.decks).some((d) => fold(d.name || '') === fold(name))) throw new ToolError('Ya hay un mazo con ese nombre en el libro.');
    const deck = { uid: crypto.randomUUID(), bookId, name, scope, cardType, cards: [], exercises: [], createdAt: now, updatedAt: now, editedBy: agentOf(source) };
    const fronts = new Set();
    if (args.cards !== undefined) {
      deck.cards = list(args, 'cards').map((input, i) => {
        const c = newCard(input, i, deck, now, agentOf(source));
        checkCard(c, fronts, 'Tarjeta ' + (i + 1));
        return c;
      });
    }
    book.decks.push(deck);
    return { changed: true, result: { deckUid: deck.uid, name, scope, cardType, added: deck.cards.map(view) } };
  })),
};

// ─── Ejercicios (P43, ADR-058): la matriz vive en `deck.exercises`, no es una tarjeta ─────────
// La forma, la de widgets/practice.js · generateMatrix ({ type, spec, createdAt, last }), con el
// `uid` y el `updatedAt` que pone db.js al guardarla. El spec se valida con validateMatrix y las
// citas de cada celda se buscan en el texto del capítulo, como hace la app con lo que genera.

const exView = (e) => ({
  uid: e.uid, type: e.type, chapter: e.spec.chapter || null, title: e.spec.title,
  rows: e.spec.rows.map((r) => r.label), columns: e.spec.columns.map((c) => c.label),
  cells: e.spec.cells.length, given: e.spec.cells.filter((c) => c.given).length,
});

const ADD_EXERCISE = {
  name: 'add_exercise',
  title: 'Añadir una matriz para rellenar a un mazo',
  description:
    'Añade a un mazo un ejercicio «Rellena la matriz» (P43): filas = conceptos que se confunden, ' +
    'columnas = atributos con respuestas cerradas, una celda por fila × columna. El lector rellena ' +
    'las celdas no dadas y la app corrige celda a celda; lo fallado pasa al mazo como tarjetas. ' +
    'Cada celda no dada lleva `why` (por qué es esa respuesta) y `cite.quote`, una cita LITERAL del ' +
    'capítulo que se comprueba contra el texto (y `cite.src`, su ancla aN, si la sabes). Como mucho ' +
    'la mitad de las celdas dadas (`given: true`). Necesita el permiso de leer el texto. Con `dry_run`, solo lo enseña.',
  capability: 'canWrite',
  inputSchema: {
    type: 'object',
    properties: {
      ...BOOK_PROPS, ...DECK_PROPS,
      chapter: { type: 'string', description: 'Capítulo (por defecto, el ámbito del mazo). Las citas se buscan en él.' },
      title: { type: 'string', description: 'Título corto del ejercicio.' },
      prompt: { type: 'string', description: 'La consigna para el lector (qué tiene que comparar).' },
      rows: {
        type: 'array', minItems: MATRIX_LIMITS.rows[0], maxItems: MATRIX_LIMITS.rows[1],
        items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' } }, required: ['id', 'label'], additionalProperties: false },
      },
      columns: {
        type: 'array', minItems: MATRIX_LIMITS.columns[0], maxItems: MATRIX_LIMITS.columns[1],
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' }, label: { type: 'string' },
            options: { type: 'array', minItems: MATRIX_LIMITS.options[0], maxItems: MATRIX_LIMITS.options[1], items: { type: 'string' } },
          },
          required: ['id', 'label', 'options'],
          additionalProperties: false,
        },
      },
      cells: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            row: { type: 'string' }, col: { type: 'string' },
            answer: { type: 'string', description: 'Una de las opciones de su columna, tal cual.' },
            given: { type: 'boolean', description: 'true: la celda viene rellena (sin why ni cita).' },
            why: { type: 'string' },
            cite: {
              type: 'object',
              properties: { quote: { type: 'string' }, src: { type: 'string' } },
              required: ['quote'],
              additionalProperties: false,
            },
          },
          required: ['row', 'col', 'answer'],
          additionalProperties: false,
        },
      },
      ...DRY_RUN,
    },
    required: ['deckUid', 'title', 'prompt', 'rows', 'columns', 'cells'],
    additionalProperties: false,
  },
  async run(source, args) {
    const bookId = await resolveBookArg(source, args);
    const chapter = (typeof args.chapter === 'string' && args.chapter.trim()) || await scopeOfDeck(source, args)(bookId);
    const spec = {
      type: 'matrix', version: WIDGET_VERSION, bookId, chapter,
      title: typeof args.title === 'string' ? args.title.trim() : args.title,
      prompt: typeof args.prompt === 'string' ? args.prompt.trim() : args.prompt,
      rows: args.rows, columns: args.columns,
      cells: Array.isArray(args.cells) ? args.cells.map((c) => (c && c.given ? { row: c.row, col: c.col, answer: c.answer, given: true } : c)) : args.cells,
    };
    const errors = validateMatrix(spec);
    if (errors.length) throw new ToolError('La matriz no es válida: ' + errors.slice(0, 12).join('; ') + '.');
    const t = chapter ? await chapterText(source, bookId, chapter) : null;
    if (!t) {
      throw new ToolError('Una matriz necesita el texto del capítulo para comprobar sus citas (permiso «text» y el ' +
        'libro troceado en el sync) y un capítulo que exista («chapter» o el ámbito del mazo).');
    }
    const missing = verifyQuotes(matrixCites(spec), t.text);
    if (missing.length) throw new ToolError('Estas celdas citan algo que no está en «' + t.title + '»: ' + missing.join(', ') + '. Copia la cita literal de read_chapter.');
    const badSrc = spec.cells.filter((c) => c.cite && c.cite.src && !t.anchors.has(String(c.cite.src))).map((c) => c.row + '|' + c.col);
    if (badSrc.length) throw new ToolError('Estas celdas apuntan a un pasaje que no es de «' + t.title + '»: ' + badSrc.join(', ') + '.');
    return onBook(source, args, (book, now) => {
      const deck = findDeck(book, args);
      const ex = { uid: crypto.randomUUID(), type: 'matrix', spec, createdAt: now, updatedAt: now, last: null, editedBy: agentOf(source) };
      deck.exercises = (Array.isArray(deck.exercises) ? deck.exercises : []).concat(ex);
      deck.updatedAt = now;
      return { changed: true, result: { deckUid: deck.uid, added: exView(ex) } };
    });
  },
};

const DELETE_EXERCISE = {
  name: 'delete_exercise',
  title: 'Borrar un ejercicio',
  description:
    'Borra un ejercicio (una matriz) de un mazo por su `uid` (sale en get_deck · exercises). El ' +
    'borrado llega a todos los dispositivos; las tarjetas que salieron de él se quedan.',
  capability: 'canWrite',
  inputSchema: {
    type: 'object',
    properties: { ...BOOK_PROPS, ...DECK_PROPS, uid: { type: 'string' }, ...DRY_RUN },
    required: ['deckUid', 'uid'],
    additionalProperties: false,
  },
  run: (source, args) => onBook(source, args, (book, now) => {
    const deck = findDeck(book, args);
    const list = Array.isArray(deck.exercises) ? deck.exercises : [];
    const i = list.findIndex((e) => e && e.uid === args.uid && !e.deleted);
    if (i < 0) throw new ToolError('No hay ningún ejercicio vivo con uid «' + args.uid + '» en el mazo.');
    const deleted = exView(list[i]);
    list[i] = { uid: list[i].uid, type: list[i].type, deleted: true, deletedAt: now, updatedAt: now, editedBy: agentOf(source) };
    deck.exercises = list;
    deck.updatedAt = now;
    return { changed: true, result: { deckUid: deck.uid, deleted } };
  }),
};

// ---- Repasos (review_cards) ---------------------------------------------------------------
// Apuntar un repaso hecho FUERA de la app (el panel de Orca, por ejemplo) igual que lo apunta el
// modo Estudiar (study.js · gradeCurrent): el estado nuevo lo calcula `grade` de srs.js con los
// parámetros FSRS del lector, la tarjeta lleva `srsAt` (el merge funde el repaso por ese sello,
// db.js · mergeCards) y cada nota deja su registro inmutable en `attempts`. La racha (en
// settings.json) no se toca: se pone al día con el siguiente repaso en la app.

const MAX_REVIEWS = 100;
const MAX_LATENCY_MS = 30 * 60000;
// Cómo respondió el lector. `reveal` (girar y autoevaluarse) es lo de siempre; `spoken` lo dijo
// en voz alta a un agente (estudio por voz) y `written` lo escribió. En esos dos el agente puede
// dejar lo que dijo (`answer`) y su juicio (`verdict`, el vocabulario del corrector de la app:
// good · partial · wrong; `comment`, una frase).
const REVIEW_MODES = ['reveal', 'spoken', 'written'];
const VERDICTS = ['good', 'partial', 'wrong'];
const MAX_ANSWER = 2000;
const MAX_COMMENT = 500;
const FUTURE_SLACK_MS = 5 * 60000;   // relojes desfasados: unos minutos en el futuro se aceptan

// Huella del contenido de la tarjeta (FNV-1a a 32 bits), copia de study.js · cardFingerprint:
// los intentos guardan con qué texto se respondió, para saber luego si la tarjeta cambió.
function cardFingerprint(front, back) {
  let h = 0x811c9dc5;
  for (const t of [String(front || ''), '\u0000', String(back || '')]) {
    for (const ch of t) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h.toString(16).padStart(8, '0');
}

// `dayOf` de srs.js corta a la medianoche LOCAL del proceso, y el Worker vive en UTC. Para que
// «hoy» sea el del lector se corren las fechas por la diferencia entre las dos zonas y, al
// acabar, `lastReview` vuelve a ser el instante real. `tzOffset` va en minutos y con el signo
// de `Date#getTimezoneOffset` (España en invierno: -60).
export function gradeAt(srs, rating, at, tzOffset) {
  const shift = (new Date(at).getTimezoneOffset() - tzOffset) * 60000;
  const prev = srs && srs.lastReview ? { ...srs, lastReview: srs.lastReview + shift } : srs;
  return { ...grade(prev, rating, at + shift), lastReview: at };
}

// `due` son días desde epoch cortados a la medianoche del lector: como fecha, el día que es.
export function dueDateOf(due) {
  return Number.isFinite(due) ? new Date(due * 86400000).toISOString().slice(0, 10) : null;
}

const REVIEW_CARDS = {
  name: 'review_cards',
  title: 'Apuntar repasos de tarjetas',
  description:
    'Apunta repasos hechos fuera de la app, con la nota que se puso el lector (again · hard · good · easy), ' +
    'igual que el modo Estudiar: el siguiente repaso lo calcula FSRS con los parámetros del lector y cada ' +
    'nota queda en el registro de intentos. Úsala solo cuando el LECTOR ha repasado la tarjeta: no es para ' +
    'reprogramar. `reviewId` hace el repaso idempotente (repetir la llamada no lo apunta dos veces). ' +
    '`tzOffset` (minutos, como Date#getTimezoneOffset) decide qué día es «hoy» para el lector. ' +
    'Hasta ' + MAX_REVIEWS + ' por llamada, de un mismo mazo y en orden. Si el lector RESPONDIÓ (en voz ' +
    'alta a un agente: `mode: spoken`; por escrito: `written`), apunta también `answer` (lo que dijo), ' +
    '`verdict` (good · partial · wrong) y `comment` (el juicio en una frase).',
  capability: 'canWrite',
  inputSchema: {
    type: 'object',
    properties: {
      ...BOOK_PROPS, ...DECK_PROPS,
      tzOffset: { type: 'integer', minimum: -840, maximum: 720, description: 'Minutos, como Date#getTimezoneOffset del lector (0 = UTC).' },
      reviews: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            uid: { type: 'string', description: 'Uid de la tarjeta (de `get_deck`).' },
            rating: { type: 'string', enum: RATINGS },
            at: { type: 'integer', description: 'Cuándo se puso la nota (ms desde epoch). Por defecto, ahora.' },
            latencyMs: { type: 'integer', minimum: 0, description: 'Cuánto tardó en poner la nota desde que vio la tarjeta.' },
            reviewId: { type: 'string', description: 'Id único del repaso (un UUID): si ya está apuntado, se salta.' },
            mode: { type: 'string', enum: REVIEW_MODES, description: 'Cómo respondió: `reveal` (por defecto: giró la tarjeta y se puso nota), `spoken` (lo dijo en voz alta a un agente) o `written` (lo escribió).' },
            answer: { type: 'string', description: 'Solo con spoken o written: lo que dijo o escribió el lector, con sus palabras (hasta ' + MAX_ANSWER + ' caracteres).' },
            verdict: { type: 'string', enum: VERDICTS, description: 'Solo con spoken o written: el juicio del agente contra el dorso (good = completa, partial = a medias, wrong = falta la idea clave).' },
            comment: { type: 'string', description: 'Solo con spoken o written: el juicio en una frase (qué faltó o qué matiz se añadió; hasta ' + MAX_COMMENT + ' caracteres).' },
          },
          required: ['uid', 'rating'],
          additionalProperties: false,
        },
      },
      ...DRY_RUN,
    },
    required: ['deckUid', 'reviews'],
    additionalProperties: false,
  },
  run: async (source, args) => {
    const reviews = list(args, 'reviews');
    if (!reviews.length) throw new ToolError('«reviews» está vacío.');
    if (reviews.length > MAX_REVIEWS) throw new ToolError('Como mucho ' + MAX_REVIEWS + ' repasos por llamada.');
    const tz = args.tzOffset ?? 0;
    if (!Number.isInteger(tz) || tz < -840 || tz > 720) throw new ToolError('«tzOffset» son minutos entre -840 y 720.');
    const params = source.fsrsParams ? await source.fsrsParams() : null;
    return onBook(source, args, (book, now, bookId) => {
      const deck = findDeck(book, args);
      if (!Array.isArray(book.attempts)) book.attempts = [];
      const seen = new Set(book.attempts.map((a) => a && a.uid).filter(Boolean));
      // `reviewed` y no `applied`: onBook ya pone `applied` (si se escribió o fue dry_run).
      const reviewed = [];
      const skipped = [];
      withParameters(params, () => {
        for (const [i, r] of reviews.entries()) {
          const label = 'Repaso ' + (i + 1);
          if (!r || !RATINGS.includes(r.rating)) throw new ToolError(label + ': «rating» es again, hard, good o easy.');
          const at = r.at ?? now;
          if (!Number.isInteger(at) || at <= 0 || at > now + FUTURE_SLACK_MS) throw new ToolError(label + ': «at» tiene que ser un instante pasado, en ms.');
          if (r.latencyMs !== undefined && (!Number.isInteger(r.latencyMs) || r.latencyMs < 0)) throw new ToolError(label + ': «latencyMs» es un entero ≥ 0.');
          if (r.reviewId !== undefined && (typeof r.reviewId !== 'string' || !r.reviewId.trim() || r.reviewId.length > 64)) {
            throw new ToolError(label + ': «reviewId» es un texto de hasta 64 caracteres.');
          }
          const mode = r.mode ?? 'reveal';
          if (!REVIEW_MODES.includes(mode)) throw new ToolError(label + ': «mode» es reveal, spoken o written.');
          const answered = mode !== 'reveal';
          for (const k of ['answer', 'verdict', 'comment']) {
            if (r[k] !== undefined && !answered) throw new ToolError(label + ': «' + k + '» solo va con mode spoken o written.');
          }
          if (r.answer !== undefined && (typeof r.answer !== 'string' || r.answer.length > MAX_ANSWER)) throw new ToolError(label + ': «answer» es un texto de hasta ' + MAX_ANSWER + ' caracteres.');
          if (r.verdict !== undefined && !VERDICTS.includes(r.verdict)) throw new ToolError(label + ': «verdict» es good, partial o wrong.');
          if (r.comment !== undefined && (typeof r.comment !== 'string' || r.comment.length > MAX_COMMENT)) throw new ToolError(label + ': «comment» es un texto de hasta ' + MAX_COMMENT + ' caracteres.');
          if (r.reviewId && seen.has(r.reviewId)) { skipped.push({ uid: r.uid, reviewId: r.reviewId, reason: 'ya apuntado' }); continue; }
          const idx = deck.cards.findIndex((c) => c && c.uid === r.uid && !c.deleted);
          if (idx < 0) throw new ToolError(label + ': no hay ninguna tarjeta viva con uid «' + r.uid + '» en el mazo.');
          const card = deck.cards[idx];
          if (card.suspended) throw new ToolError(label + ': la tarjeta «' + r.uid + '» está suspendida.');
          const prev = card.srs || null;
          const srs = gradeAt(prev, r.rating, at, tz);
          deck.cards[idx] = { ...card, srs, updatedAt: now, srsAt: now };
          const uid = r.reviewId || crypto.randomUUID();
          seen.add(uid);
          book.attempts.push({
            uid, cardUid: card.uid, deckUid: deck.uid || null, bookId, ts: at,
            mode, verdict: r.verdict ?? null, exact: null, grade: r.rating,
            prevInterval: prev ? (prev.interval || 0) : null,
            latencyMs: r.latencyMs === undefined ? null : Math.min(r.latencyMs, MAX_LATENCY_MS),
            arm: null, answer: answered && r.answer !== undefined ? r.answer.trim() : null,
            cardHash: cardFingerprint(card.front, card.back), asked: false,
            // Campo nuevo (estudio por voz): solo aparece si el agente lo manda, así un repaso
            // `reveal` sale idéntico al de antes.
            ...(answered && r.comment !== undefined ? { comment: r.comment.trim() } : {}),
          });
          reviewed.push({ uid: card.uid, rating: r.rating, mode, due: srs.due, dueDate: dueDateOf(srs.due), interval: srs.interval, reviewId: uid });
        }
      });
      if (reviewed.length) deck.updatedAt = now;
      return {
        changed: reviewed.length > 0,
        result: { deckUid: deck.uid, personalParameters: Boolean(params), reviewed, skipped },
      };
    });
  },
};

// ---- Subrayados de PDF ------------------------------------------------------------------
// Como highlights.js · addPdf: el ancla es {page, rects} con rects FRACCIONALES (0..1) de la
// página entera, identidad por uid (en PDF no hay clave natural) y la colección vive en
// `local['highlights_<bookId>']`, que los dispositivos funden por uid (layout.js · MERGE_PREFIXES).
// El agente calcula los rects (p. ej. con PyMuPDF: page.search_for(text) / tamaño de la página);
// aquí solo se validan. EPUB no: su ancla es un CFI que solo sabe calcular el lector.
const MAX_HIGHLIGHTS = 100;
const MAX_RECTS = 60;
const HEX = /^#[0-9a-f]{6}$/i;

function checkRects(rects, label) {
  if (!Array.isArray(rects) || !rects.length) throw new ToolError(label + ': «rects» tiene que ser una lista no vacía.');
  if (rects.length > MAX_RECTS) throw new ToolError(label + ': como mucho ' + MAX_RECTS + ' rectángulos.');
  return rects.map((r, j) => {
    const v = {};
    for (const k of ['left', 'top', 'width', 'height']) {
      const x = r && r[k];
      if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 1) {
        throw new ToolError(label + ', rect ' + (j + 1) + ': «' + k + '» es una fracción de la página entre 0 y 1.');
      }
      v[k] = x;
    }
    if (v.width <= 0.001 || v.height <= 0.001) throw new ToolError(label + ', rect ' + (j + 1) + ': demasiado pequeño.');
    if (v.left + v.width > 1.001 || v.top + v.height > 1.001) throw new ToolError(label + ', rect ' + (j + 1) + ': se sale de la página.');
    return v;
  });
}

const ADD_HIGHLIGHTS = {
  name: 'add_highlights',
  title: 'Subrayar pasajes de un libro',
  description:
    'Crea subrayados como los que hace el lector al seleccionar, a partir del `text` LITERAL del ' +
    'libro: el lector lo busca al abrir el libro y lo coloca; si no lo encuentra o aparece varias ' +
    'veces, queda «sin colocar» con el motivo. En PDF va con su `page` (1 = primera: se busca ahí, ' +
    'en sus vecinas y, si no, en todo el libro) y, opcional, `rects` si ya los tienes (fracciones ' +
    '0..1 de la página entera). En EPUB, sin `page`: se busca en todo el libro; `chapter` opcional ' +
    'para la lista. Opcionales `color` (#rrggbb; por defecto amarillo) y `note`. Se rechaza un ' +
    'pasaje que ya esté subrayado. Hasta ' + MAX_HIGHLIGHTS + ' por llamada; con `dry_run`, solo lo enseña.',
  capability: 'canWrite',
  inputSchema: {
    type: 'object',
    properties: {
      ...BOOK_PROPS,
      highlights: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            page: { type: 'integer', minimum: 1 },
            text: { type: 'string' },
            rects: {
              type: 'array',
              items: {
                type: 'object',
                properties: { left: { type: 'number' }, top: { type: 'number' }, width: { type: 'number' }, height: { type: 'number' } },
                required: ['left', 'top', 'width', 'height'],
                additionalProperties: false,
              },
            },
            color: { type: 'string', description: '#rrggbb, como los colores del lector (#ffd54f amarillo, #f06292 rosa…).' },
            note: { type: 'string' },
            chapter: { type: 'string', description: 'Solo EPUB: el capítulo, para la lista de subrayados.' },
          },
          required: ['text'],
          additionalProperties: false,
        },
      },
      ...DRY_RUN,
    },
    required: ['highlights'],
    additionalProperties: false,
  },
  // Antes de escribir, que el libro exista: writeBook sobre un id desconocido crearía un
  // books/<id>.json fantasma (las tools de tarjetas no corren ese riesgo porque exigen un mazo).
  run: async (source, args) => {
    const bookId = await resolveBookArg(source, args);
    if (!Object.prototype.hasOwnProperty.call(await source.titles(), bookId)) {
      throw new ToolError('No hay ningún libro con id «' + bookId + '». Mira list_books.');
    }
    const format = await formatOf(source, bookId);
    return onBook(source, { ...args, bookId }, highlightsEdit(source, args, format));
  },
};

// 'pdf' | 'epub' | null: del catálogo (library.json) y, si no, de la ficha del libro.
async function formatOf(source, bookId) {
  try {
    const lib = source.library ? await source.library() : null;
    const f = lib && lib.books && lib.books[bookId] && lib.books[bookId].format;
    if (f === 'pdf' || f === 'epub') return f;
  } catch { /* sin catálogo: se decide con la ficha */ }
  return null;
}

// El formato que manda para escribir: catálogo, ficha, o lo que delatan sus subrayados.
function bookFormat(format, book, current) {
  if (format) return format;
  const f = book.meta && book.meta.format;
  if (f === 'pdf' || f === 'epub') return f;
  if (live(current).some((h) => h.cfi)) return 'epub';
  if (live(current).some((h) => h.page != null)) return 'pdf';
  return null;
}

function newEpubHighlight({ text: body, color, chapter, note, hint }, at, source) {
  return {
    uid: crypto.randomUUID(),
    id: 'txt-' + crypto.randomUUID(),   // provisional: al colocarlo, el lector pone el CFI
    cfi: null,
    text: body,
    color,
    chapter: chapter || '',
    note: note || '',
    ...(hint ? { hint } : {}),
    timestamp: at,
    updatedAt: at,
    editedBy: agentOf(source),
  };
}

function highlightsEdit(source, args, knownFormat) {
  return (book, now, bookId) => {
    const key = 'highlights_' + bookId;
    if (!book.local || typeof book.local !== 'object') book.local = {};
    const current = Array.isArray(book.local[key]) ? book.local[key] : [];
    const inputs = args.highlights;
    if (!Array.isArray(inputs) || !inputs.length) throw new ToolError('«highlights» tiene que ser una lista no vacía.');
    if (inputs.length > MAX_HIGHLIGHTS) throw new ToolError('Como mucho ' + MAX_HIGHLIGHTS + ' subrayados por llamada.');
    const format = bookFormat(knownFormat, book, current) || (inputs.every((x) => x && x.page !== undefined) ? 'pdf' : null);
    if (!format) throw new ToolError('No sé si este libro es PDF o EPUB: pasa `page` si es un PDF.');
    if (format === 'epub') return epubEdit(source, inputs, current, book, key, now);
    const seen = new Set(live(current).map((h) => h.page + '|' + normalizeText(h.text)));
    const added = inputs.map((input, i) => {
      const label = 'Subrayado ' + (i + 1);
      if (!input || typeof input !== 'object') throw new ToolError(label + ': tiene que ser un objeto.');
      if (input.chapter !== undefined) throw new ToolError(label + ': «chapter» es solo para EPUB; en PDF el capítulo es la página.');
      const page = input.page;
      if (!Number.isInteger(page) || page < 1) throw new ToolError(label + ': «page» es un número de página desde 1.');
      const body = text(input.text, label + ' · text', { required: true });
      const sig = page + '|' + normalizeText(body);
      if (seen.has(sig)) throw new ToolError(label + ': ese pasaje ya está subrayado en la página ' + page + '.');
      seen.add(sig);
      const color = input.color === undefined ? '#ffeb3b' : input.color;
      if (typeof color !== 'string' || !HEX.test(color)) throw new ToolError(label + ': «color» va como #rrggbb.');
      return {
        uid: crypto.randomUUID(),
        id: 'pdf-' + page + '-' + now + '-' + i,
        page,
        rects: input.rects === undefined ? [] : checkRects(input.rects, label),   // [] = lo coloca el lector (P61)
        text: body,
        color: color.toLowerCase(),
        chapter: 'Pág. ' + page,
        note: text(input.note, label + ' · note') || '',
        timestamp: now + i,
        updatedAt: now + i,
        editedBy: agentOf(source),
      };
    });
    book.local[key] = current.concat(added);
    return {
      changed: true,
      result: {
        added: added.map(({ uid, page, text: t, color, note, rects }) => ({ uid, page, text: t, color, note, placed: rects.length > 0 })),
        toPlace: added.filter((h) => !h.rects.length).length,
      },
    };
  };
}

// EPUB: el ancla es solo el texto; el lector pone el CFI al abrir el libro (epub-anchor.js).
function epubEdit(source, inputs, current, book, key, now) {
  const seen = new Set(live(current).map((h) => normalizeText(h.text)));
  const added = inputs.map((input, i) => {
    const label = 'Subrayado ' + (i + 1);
    if (!input || typeof input !== 'object') throw new ToolError(label + ': tiene que ser un objeto.');
    if (input.page !== undefined || input.rects !== undefined) {
      throw new ToolError(label + ': este libro es un EPUB; va sin «page» ni «rects» (el lector busca el texto).');
    }
    const body = text(input.text, label + ' · text', { required: true });
    if (seen.has(normalizeText(body))) throw new ToolError(label + ': ese pasaje ya está subrayado.');
    seen.add(normalizeText(body));
    const color = input.color === undefined ? '#ffeb3b' : input.color;
    if (typeof color !== 'string' || !HEX.test(color)) throw new ToolError(label + ': «color» va como #rrggbb.');
    return newEpubHighlight({
      text: body, color: color.toLowerCase(), chapter: text(input.chapter, label + ' · chapter'),
      note: text(input.note, label + ' · note'),
    }, now + i, source);
  });
  book.local[key] = current.concat(added);
  return {
    changed: true,
    result: { added: added.map(({ uid, text: t, color, note }) => ({ uid, text: t, color, note, placed: false })), toPlace: added.length },
  };
}

// ---- Copiar anotaciones a otra versión del libro (P61 F2) ---------------------------------
// Al recompilar un PDF cambia su SHA-256 y BookReader lo trata como otro libro. Esto pasa los
// subrayados (como anclas de TEXTO: los coloca el lector del libro nuevo al abrirlo) y las notas
// de libreta, con su conversación (la app lista las notas por conversación: db.js · getNotes) y
// las citas `[[aN]]` re-ancladas buscando el texto del pasaje en el libro nuevo.
const CITE = /\[\[(a\d+)\]\]/g;

async function rawBook(source, bookId) {
  return source.writeBook(bookId, (raw) => ({ next: null, result: raw && typeof raw === 'object' ? raw : emptyBook() }), { dryRun: true });
}

// aN del libro viejo → aM del nuevo, de más a menos estricto: el pasaje del nuevo con el mismo
// texto; el único que contiene el viejo entero; y el único que contiene su COMIENZO (~80 letras).
// Lo último hace falta en un PDF: un pasaje arrastra el pie de página del trozo («… 7 / 23»), que
// cambia en cada versión, y entonces ni es igual ni está contenido. Lo que no casa de forma única
// se queda sin re-anclar: una cita que apunta a otro pasaje es peor que una cita de menos.
const HEAD = 80;
function anchorMap(fromPassages, toPassages) {
  const to = [...toPassages].map(([id, text]) => [id, skeleton(text)]).filter(([, s]) => s.length >= 12);
  const unique = (pred) => {
    const hits = to.filter(([, s]) => pred(s));
    return hits.length === 1 ? hits[0][0] : null;
  };
  const map = new Map();
  for (const [id, text] of fromPassages) {
    const s = skeleton(text);
    if (s.length < 12) continue;
    const head = s.slice(0, HEAD);
    const m = unique((x) => x === s) || unique((x) => x.includes(s)) || (head.length >= 40 ? unique((x) => x.includes(head)) : null);
    if (m) map.set(id, m);
  }
  return map;
}

const COPY_ANNOTATIONS = {
  name: 'copy_annotations',
  title: 'Pasar subrayados y notas a otra versión de un libro',
  description:
    'Copia los subrayados y las notas de libreta del libro `from` al libro `to` (p. ej. un PDF ' +
    'recompilado, que es otro bookId). Los subrayados entran como anclas de texto con su color, ' +
    'nota y página como pista: el lector los coloca al abrir el libro nuevo y marca «sin colocar» ' +
    'los que no encuentre. Las notas llegan con su conversación y con las citas [[aN]] re-ancladas ' +
    'al pasaje del libro nuevo que tiene el mismo texto; las que no casan se quitan y se cuentan. ' +
    'Repetir no duplica. Hacia un PDF o un EPUB (en EPUB el lector busca el texto en todo el libro). ' +
    'Con `dry_run`, solo lo enseña.',
  capability: 'canWrite',
  inputSchema: {
    type: 'object',
    properties: {
      from: { type: 'string', description: 'bookId del libro de origen (de list_books).' },
      to: { type: 'string', description: 'bookId del libro de destino.' },
      notes: { type: 'boolean', description: 'false: solo los subrayados (por defecto también las notas).' },
      ...DRY_RUN,
    },
    required: ['from', 'to'],
    additionalProperties: false,
  },
  run: async (source, args) => {
    const from = text(args.from, 'from', { required: true });
    const to = text(args.to, 'to', { required: true });
    if (from === to) throw new ToolError('«from» y «to» son el mismo libro.');
    const titles = await source.titles();
    for (const id of [from, to]) {
      if (!Object.prototype.hasOwnProperty.call(titles, id)) throw new ToolError('No hay ningún libro con id «' + id + '». Mira list_books.');
    }
    const old = await rawBook(source, from);
    const oldHl = live((old.local || {})['highlights_' + from]);
    const withNotes = args.notes !== false;
    const oldNotes = withNotes ? live(old.notes).filter((n) => n.content) : [];
    const oldConvos = new Map(live(old.convos).map((c) => [c.id, c]));

    // Citas: solo si los dos libros tienen texto en el sync y el token puede leerlo.
    let anchors = null;
    let citesWhy = null;
    const cites = (n) => /\[\[a\d+\]\]/.test(n.content) || (n.sourceCfis || []).some((s) => /^a\d+$/.test(s));
    if (oldNotes.some(cites)) {
      const [fp, tp] = await Promise.all([bookPassages(source, from), bookPassages(source, to)]);
      if (fp && tp) anchors = anchorMap(fp, tp);
      else citesWhy = 'uno de los dos libros aún no tiene texto en el sync (se sube al abrirlo en la app), o el token no puede leer texto';
    }

    const toFormatKnown = await formatOf(source, to);

    return onBook(source, { ...args, bookId: to }, (book, now, bookId) => {
      const key = 'highlights_' + bookId;
      if (!book.local || typeof book.local !== 'object') book.local = {};
      const current = Array.isArray(book.local[key]) ? book.local[key] : [];
      const toFormat = bookFormat(toFormatKnown, book, current);
      if (!toFormat) throw new ToolError('No sé si el libro de destino es PDF o EPUB.');
      const have = new Map(live(current).map((h) => [normalizeText(h.text), h]));
      const copied = [];
      let alreadyThere = 0;
      let noPage = 0;
      let notesFilled = 0;
      // Dos subrayados del mismo texto en el libro viejo (uno con nota y otro sin ella, p. ej.)
      // se funden en uno: si no, el primero se copia, el segundo se descarta y su nota se pierde.
      const merged = new Map();
      for (const h of oldHl) {
        if (!h.text) continue;
        const k = normalizeText(h.text);
        const cur = merged.get(k);
        if (!cur) { merged.set(k, { ...h }); continue; }
        const notes = [cur.note, h.note].map((x) => (x || '').trim()).filter(Boolean);
        const later = (h.updatedAt || 0) > (cur.updatedAt || 0) ? h : cur;
        merged.set(k, { ...later, note: [...new Set(notes)].join(' · '), timestamp: Math.min(cur.timestamp || Infinity, h.timestamp || Infinity) });
      }
      for (const h of merged.values()) {
        const page = Number.isInteger(h.page) ? h.page : null;
        // Hacia un PDF hace falta la página como pista; hacia un EPUB basta el texto.
        if (toFormat === 'pdf' && !page) { noPage++; continue; }
        const there = have.get(normalizeText(h.text));
        if (there) {
          alreadyThere++;
          // Ya estaba, pero sin la nota que lleva en el libro viejo: se le pone.
          if ((h.note || '').trim() && !(there.note || '').trim()) { there.note = h.note.trim(); there.updatedAt = now; notesFilled++; }
          continue;
        }
        have.set(normalizeText(h.text), h);
        const at = now + copied.length;
        const color = HEX.test(h.color || '') ? h.color.toLowerCase() : '#ffeb3b';
        if (toFormat === 'epub') {
          // Sin pista de sección: el CFI del libro viejo es de OTRA edición y, si su estructura
          // cambió, apuntaría a otra sección y elegiría mal un pasaje repetido. Mejor «ambiguo»
          // (lo elige el lector) que colocado en otro sitio.
          copied.push({
            ...newEpubHighlight({ text: h.text, color, chapter: h.chapter, note: h.note }, at, source),
            timestamp: h.timestamp || at, copiedFrom: from,
          });
          continue;
        }
        copied.push({
          uid: crypto.randomUUID(), id: 'pdf-' + page + '-' + at + '-c', page, rects: [],
          text: h.text, color,
          chapter: 'Pág. ' + page, note: h.note || '', timestamp: h.timestamp || at, updatedAt: at,
          editedBy: agentOf(source), copiedFrom: from,
        });
      }
      book.local[key] = current.concat(copied);

      // Notas: idempotente por (fieldKey, contenido de origen).
      if (!Array.isArray(book.notes)) book.notes = [];
      if (!Array.isArray(book.convos)) book.convos = [];
      const seen = new Set(live(book.notes).map((n) => n.copiedFromUid).filter(Boolean));
      const convoFor = new Map();
      const notes = [];
      let citationsKept = 0;
      let citationsDropped = 0;
      let waitingForText = 0;
      for (const n of oldNotes) {
        if (n.uid && seen.has(n.uid)) continue;
        // Sin texto en el sync no se pueden re-anclar sus citas, y las viejas apuntarían a otros
        // pasajes del libro nuevo: esa nota espera a que el libro nuevo tenga texto.
        if (citesWhy && cites(n)) { waitingForText++; continue; }
        const remap = (id) => {
          const m = anchors && anchors.get(id);
          if (m) citationsKept++; else citationsDropped++;
          return m || null;
        };
        const content = n.content.replace(CITE, (_, id) => { const m = remap(id); return m ? '[[' + m + ']]' : ''; }).replace(/[ \t]+([.,;:)])/g, '$1');
        const sourceCfis = (n.sourceCfis || []).filter((s) => /^a\d+$/.test(s)).map((s) => anchors && anchors.get(s)).filter(Boolean);
        if (!convoFor.has(n.convoId)) {
          const c = oldConvos.get(n.convoId) || {};
          const id = 'cv_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
          book.convos.push({ id, bookId, templateId: c.templateId || null, goal: c.goal || '', createdAt: now, lastUsedAt: now, copiedFrom: from });
          convoFor.set(n.convoId, id);
        }
        const { id: _localId, uid: _uid, ...rest } = n;
        notes.push({ ...rest, uid: crypto.randomUUID(), convoId: convoFor.get(n.convoId), bookId, content, sourceCfis, updatedAt: now, editedBy: agentOf(source), copiedFromUid: n.uid || null });
      }
      book.notes = book.notes.concat(notes);
      const changed = copied.length > 0 || notes.length > 0 || notesFilled > 0;
      return {
        changed,
        result: {
          from, to: bookId,
          highlights: { copied: copied.length, alreadyThere, notesFilled, skippedWithoutPage: noPage, toPlace: copied.length },
          notes: { copied: notes.length, conversations: convoFor.size, citationsKept, citationsDropped, ...(waitingForText ? { waitingForText, why: citesWhy } : {}) },
        },
      };
    });
  },
};

// Borrar subrayados por `uid` (sale en get_highlights). Tombstone como highlights.js · removeById:
// el merge del sync lo propaga en vez de resucitarlo en la unión.
const MAX_DELETE_HIGHLIGHTS = 200;
const DELETE_HIGHLIGHTS = {
  name: 'delete_highlights',
  title: 'Borrar subrayados',
  description:
    'Borra subrayados de un libro por su `uid` (sale en get_highlights), con su nota al margen. El ' +
    'borrado llega a todos los dispositivos. Útil para quitar duplicados. Hasta ' + MAX_DELETE_HIGHLIGHTS +
    ' por llamada; con `dry_run`, solo lo enseña.',
  capability: 'canWrite',
  inputSchema: {
    type: 'object',
    properties: { ...BOOK_PROPS, uids: { type: 'array', items: { type: 'string' } }, ...DRY_RUN },
    required: ['uids'],
    additionalProperties: false,
  },
  run: (source, args) => onBook(source, args, (book, now, bookId) => {
    const uids = [...new Set(list(args, 'uids'))];
    if (!uids.length) throw new ToolError('Pasa al menos un uid en «uids».');
    if (uids.length > MAX_DELETE_HIGHLIGHTS) throw new ToolError('Como mucho ' + MAX_DELETE_HIGHLIGHTS + ' por llamada.');
    const all = (book.local && Array.isArray(book.local['highlights_' + bookId])) ? book.local['highlights_' + bookId] : [];
    const deleted = [];
    for (const uid of uids) {
      const h = all.find((x) => x && x.uid === uid && !x.deleted);
      if (!h) throw new ToolError('No hay ningún subrayado vivo con uid «' + uid + '» en este libro.');
      deleted.push({ uid, text: h.text || '', page: h.page ?? null, color: h.color || '' });
      Object.assign(h, { deleted: true, deletedAt: now, updatedAt: now, editedBy: agentOf(source) });
    }
    return { changed: true, result: { deleted } };
  }),
};

export const WRITE_TOOLS = [ADD_CARDS, UPDATE_CARDS, DELETE_CARDS, CREATE_DECK, ADD_EXERCISE, DELETE_EXERCISE, REVIEW_CARDS, ADD_HIGHLIGHTS, DELETE_HIGHLIGHTS, COPY_ANNOTATIONS];
