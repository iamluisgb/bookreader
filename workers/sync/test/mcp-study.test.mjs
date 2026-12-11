// La tanda de estudio y lo que cuesta recorrer la biblioteca:
//   - next_cards: las N siguientes que tocan hoy (vencidas, la más atrasada antes, y luego
//     nuevas), de un mazo, de un libro o de todos; paginable con cursor; las puntuadas salen solas.
//   - list_books / list_decks / next_cards leen los libros DE GOLPE (readMany): una consulta a D1
//     para las filas, una reserva de cuota y R2 en paralelo. Libro a libro y en serie eran ~3
//     idas y vueltas por libro: 12-13 s con 90 libros en producción (11-dic-2026).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { env as baseEnv, ORIGIN } from './harness.mjs';
import * as C from '../../../app/js/sync/sync-crypto.js';
import { BOOK_1, BOOK_2, buildLayoutFiles } from '../../../mcp/test/helpers/dataset.mjs';

const LICENSE = 'BKRD-TEST-0001';
const DAY = 86400000;
const TZ = -60;
const today = Math.floor((Date.now() - TZ * 60000) / DAY);
const EXTRA = 40;   // libros de relleno, sin mazos: el coste de recorrer una biblioteca real

function call(e, method, path, { body, token, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (body !== undefined && !(body instanceof Uint8Array)) { body = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
  return worker.fetch(new Request('https://sync.test' + path, { method, body, headers: h }), e);
}

const srs = (due, reps = 2) => ({ reps, lapses: 0, interval: 3, due, lastReview: Date.now() - 4 * DAY, stability: 3, difficulty: 5 });

function files() {
  const out = buildLayoutFiles();
  const p1 = `bookreader/books/${BOOK_1.id}.json`;
  const p2 = `bookreader/books/${BOOK_2.id}.json`;
  out[p1] = { ...out[p1], decks: [{
    id: 1, uid: 'mazo-a', bookId: BOOK_1.id, name: 'Cap. 7', scope: 'Cap. 7', cardType: 'basic', createdAt: 1, updatedAt: 1,
    cards: [
      { uid: 'a-nueva', type: 'basic', front: 'AN', back: 'an', updatedAt: 1 },
      { uid: 'a-hoy', type: 'basic', front: 'AH', back: 'ah', updatedAt: 1, srs: srs(today), src: 'a12' },
      { uid: 'a-futura', type: 'basic', front: 'AF', back: 'af', updatedAt: 1, srs: srs(today + 4) },
      { uid: 'a-susp', type: 'basic', front: 'AS', back: 'as', updatedAt: 1, suspended: true, srs: srs(today - 9) },
      { uid: 'a-borrada', deleted: true, updatedAt: 1 },
    ],
  }] };
  out[p2] = { ...out[p2], decks: [{
    id: 2, uid: 'mazo-b', bookId: BOOK_2.id, name: 'Test', scope: 'Todo', cardType: 'mcq', createdAt: 1, updatedAt: 1,
    cards: [
      { uid: 'b-atrasada', type: 'mcq', front: 'BQ', back: 'bq', updatedAt: 1, srs: srs(today - 5),
        options: [{ text: 'sí', correct: true, feedback: 'bien' }, { text: 'no', correct: false, feedback: 'mal' }] },
      { uid: 'b-fallada', type: 'basic', front: 'BF', back: 'bf', updatedAt: 1, srs: { reps: 0, lapses: 1, interval: 0, due: today - 1, lastReview: Date.now() - DAY, stability: 0.4, difficulty: 7 } },
      { uid: 'b-nueva', type: 'basic', front: 'BN', back: 'bn', updatedAt: 1 },
    ],
  }] };
  const manifest = out['bookreader/manifest.json'];
  for (let i = 0; i < EXTRA; i++) {
    const id = 'relleno' + String(i).padStart(3, '0');
    manifest.books[id] = { file: `books/${id}.json`, title: 'Relleno ' + i, updatedAt: 1 };
    out[`bookreader/books/${id}.json`] = { local: {}, convos: [], messages: [], notes: [], ratings: [], artifacts: [], decks: [], meta: { id, title: 'Relleno ' + i } };
  }
  return out;
}

async function seeded() {
  const e = baseEnv({ DATA_QUOTA_BYTES: String(20 * 1024 * 1024), MAX_BYTES: String(10 * 1024 * 1024) });
  const raw = C.generateKey();
  const k = await C.importKeys(raw);
  const { token: session } = await (await call(e, 'POST', '/v1/sync-token', { body: { license: LICENSE }, headers: { Origin: ORIGIN } })).json();
  for (const [path, content] of Object.entries(files())) {
    const pid = await C.pathId(k, path);
    const body = new Uint8Array(await (await C.encrypt(k, pid, JSON.stringify(content))).arrayBuffer());
    const res = await call(e, 'PUT', '/v1/o/' + pid, { body, token: session, headers: { 'X-Name': await C.encryptName(k, path), 'X-Kind': 'data', 'Content-Length': String(body.length) } });
    assert.equal(res.status, 200);
  }
  const token = async (scopes) => (await (await call(e, 'POST', '/v1/mcp-tokens', {
    token: session, body: { name: 'Voz', key: C.b64url(raw), license: LICENSE, scopes },
  })).json()).token;
  return { e, token };
}

let n = 0;
async function tool(e, token, name, args) {
  const res = await call(e, 'POST', '/mcp', { token, body: { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } } });
  const r = (await res.json()).result;
  return { isError: !!r.isError, text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
}

test('next_cards de toda la biblioteca: vencidas (la más atrasada antes) y luego nuevas; sin futuras, suspendidas ni borradas', async () => {
  const s = await seeded();
  const t = await s.token(undefined);
  const r = await tool(s.e, t, 'next_cards', { tzOffset: TZ, n: 50 });
  assert.equal(r.isError, false, r.text);
  assert.deepEqual(r.json.cards.map((c) => c.uid), ['b-atrasada', 'b-fallada', 'a-hoy', 'a-nueva', 'b-nueva']);
  assert.deepEqual(r.json.cards.map((c) => c.kind), ['due', 'due', 'due', 'new', 'new']);
  assert.equal(r.json.due, 3);
  assert.equal(r.json.new, 2);
  assert.equal(r.json.today, today);
  assert.equal(r.json.nextCursor, null);
  assert.equal(r.json.remaining, 0);
  // Lo justo para preguntar: ni estado SRS ni feedback de opciones; los nombres, una vez.
  const mcq = r.json.cards[0];
  assert.deepEqual(Object.keys(mcq).sort(), ['back', 'bookId', 'deckUid', 'front', 'kind', 'options', 'src', 'type', 'uid']);
  assert.deepEqual(mcq.options, [{ text: 'sí', correct: true }, { text: 'no', correct: false }]);
  assert.equal(r.json.cards[2].src, 'a12');
  assert.equal(r.json.decks['mazo-a'].name, 'Cap. 7');
  assert.equal(r.json.decks['mazo-a'].bookId, BOOK_1.id);
  assert.equal(r.json.books[BOOK_1.id], BOOK_1.title);
  // Sin nuevas.
  const dueOnly = await tool(s.e, t, 'next_cards', { tzOffset: TZ, includeNew: false });
  assert.deepEqual(dueOnly.json.cards.map((c) => c.uid), ['b-atrasada', 'b-fallada', 'a-hoy']);
  assert.equal(dueOnly.json.new, null);
});

test('next_cards por mazo (sin libro) y por libro; un mazo que no existe o un cursor roto → error legible', async () => {
  const s = await seeded();
  const t = await s.token(undefined);
  const byDeck = await tool(s.e, t, 'next_cards', { deckUid: 'mazo-a', tzOffset: TZ });
  assert.deepEqual(byDeck.json.cards.map((c) => c.uid), ['a-hoy', 'a-nueva']);
  const byBook = await tool(s.e, t, 'next_cards', { bookId: BOOK_2.id, tzOffset: TZ });
  assert.deepEqual(byBook.json.cards.map((c) => c.uid), ['b-atrasada', 'b-fallada', 'b-nueva']);
  const none = await tool(s.e, t, 'next_cards', { deckUid: 'no-existe' });
  assert.ok(none.isError);
  assert.match(none.text, /no-existe/);
  const bad = await tool(s.e, t, 'next_cards', { cursor: 'basura' });
  assert.ok(bad.isError);
  assert.match(bad.text, /cursor/);
});

test('next_cards pagina con cursor; lo puntuado con review_cards sale solo y lo saltado no se repite', async () => {
  const s = await seeded();
  const rw = await s.token(['write']);
  const p1 = await tool(s.e, rw, 'next_cards', { tzOffset: TZ, n: 2 });
  assert.deepEqual(p1.json.cards.map((c) => c.uid), ['b-atrasada', 'b-fallada']);
  assert.equal(p1.json.remaining, 3);
  assert.ok(p1.json.nextCursor);
  // Puntúa la primera; la segunda se salta.
  const rv = await tool(s.e, rw, 'review_cards', { bookId: BOOK_2.id, deckUid: 'mazo-b', tzOffset: TZ, reviews: [{ uid: 'b-atrasada', rating: 'good', mode: 'spoken', verdict: 'good' }] });
  assert.equal(rv.isError, false, rv.text);
  const p2 = await tool(s.e, rw, 'next_cards', { tzOffset: TZ, n: 2, cursor: p1.json.nextCursor });
  assert.deepEqual(p2.json.cards.map((c) => c.uid), ['a-hoy', 'a-nueva']);
  const p3 = await tool(s.e, rw, 'next_cards', { tzOffset: TZ, n: 2, cursor: p2.json.nextCursor });
  assert.deepEqual(p3.json.cards.map((c) => c.uid), ['b-nueva']);
  assert.equal(p3.json.nextCursor, null);
  // Empezar de nuevo: la puntuada ya no está; la saltada, sí.
  const again = await tool(s.e, rw, 'next_cards', { tzOffset: TZ, includeNew: false });
  assert.deepEqual(again.json.cards.map((c) => c.uid), ['b-fallada', 'a-hoy']);
});

test('list_decks: sin libro, solo los que tienen mazos; con tzOffset, el hoy del lector; total de vencidas', async () => {
  const s = await seeded();
  const t = await s.token(undefined);
  const r = await tool(s.e, t, 'list_decks', { tzOffset: TZ });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.json.books.length, 2);
  assert.equal(r.json.total, 2);
  assert.equal(r.json.due, 1 + 2 + 1 + 1, 'mazo-a: hoy + nueva; mazo-b: atrasada, fallada y nueva');
  const all = await tool(s.e, t, 'list_decks', { includeEmpty: true });
  assert.equal(all.json.books.length, 2 + EXTRA);
});

test('recorrer la biblioteca lee de golpe: pocas consultas a D1 y una reserva de cuota, no tres por libro', async () => {
  const s = await seeded();
  const t = await s.token(undefined);
  const books = 2 + EXTRA;
  for (const name of ['list_books', 'list_decks', 'next_cards']) {
    let statements = 0;
    let spends = 0;
    const prepare = s.e.DB.prepare;
    s.e.DB.prepare = (sql) => {
      statements++;
      if (/INSERT INTO usage/.test(sql)) spends++;
      return prepare(sql);
    };
    const gets = s.e.SYNC._ops.get;
    try {
      const r = await tool(s.e, t, name, {});
      assert.equal(r.isError, false, r.text);
      if (name === 'list_books') assert.equal(r.json.books.length, books);
    } finally {
      s.e.DB.prepare = prepare;
    }
    assert.ok(statements <= 12, `${name}: ${statements} sentencias D1 (antes, ~3 por libro: ${3 * books})`);
    assert.ok(spends <= 3, `${name}: ${spends} reservas de cuota`);
    assert.equal(s.e.SYNC._ops.get - gets, books + 1, `${name}: una lectura de R2 por libro + el manifest`);
  }
});
