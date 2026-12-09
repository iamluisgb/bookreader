// add_highlights (mcp/src/write-tools.mjs): subrayados de PDF escritos por un agente, con la forma
// de highlights.js · addPdf para que la app los pinte y los funda por uid como los suyos.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { env as baseEnv, ORIGIN } from './harness.mjs';
import * as C from '../../../app/js/sync/sync-crypto.js';
import { BOOK_1, buildLayoutFiles } from '../../../mcp/test/helpers/dataset.mjs';
import { buildTextFiles } from '../../../app/js/sync/book-text-build.js';

const LICENSE = 'BKRD-TEST-0001';
const PDF_ID = 'a1b2c3d4e5f60718';
const PDF_PATH = `bookreader/books/${PDF_ID}.json`;

function call(e, method, path, { body, token, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (body !== undefined && !(body instanceof Uint8Array)) { body = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
  if (body instanceof Uint8Array) h['Content-Length'] = String(body.length);
  return worker.fetch(new Request('https://sync.test' + path, { method, body, headers: h }), e);
}

const pdfBook = (id, extra = {}) => ({
  schemaVersion: 1, local: {}, convos: [], messages: [], notes: [], ratings: [], artifacts: [], decks: [], attempts: [],
  meta: { id, title: 'Ontology design', author: 'Palantir', format: 'pdf', size: 1000 }, ...extra,
});

// Texto segmentado como lo sube la app (book-text.js): índice y trozos.
function textFiles(id, passages) {
  const lines = ['## Uno', ...passages.map(([a, s]) => `[[${a}]] ${s}`)];
  const f = buildTextFiles(lines.join('\n'), [{ title: 'Uno', from: passages[0][0] }], { bookId: id, title: 'Ontology design', segVersion: 6 });
  return {
    [`bookreader/text/${id}.json`]: f.toc,
    ...Object.fromEntries(f.parts.map((part, n) => [`bookreader/text/${id}/p${n}.txt`, part])),
  };
}

// La biblioteca del dataset (dos EPUB) más un PDF con una ficha como la que deja la subida, y
// lo que cada test añada (otra versión del PDF, su texto…).
function files(extra = {}) {
  const f = buildLayoutFiles();
  f['bookreader/manifest.json'].books[PDF_ID] = { file: `books/${PDF_ID}.json`, title: 'Ontology design', updatedAt: 1 };
  f[PDF_PATH] = pdfBook(PDF_ID);
  for (const [path, content] of Object.entries(extra)) {
    const m = /^bookreader\/books\/([^/]+)\.json$/.exec(path);
    if (m) f['bookreader/manifest.json'].books[m[1]] = { file: `books/${m[1]}.json`, title: 'Ontology design (old)', updatedAt: 1 };
    f[path] = content;
  }
  return f;
}

async function seeded(extra = {}) {
  const e = baseEnv({ DATA_QUOTA_BYTES: String(10 * 1024 * 1024), MAX_BYTES: String(10 * 1024 * 1024) });
  const raw = C.generateKey();
  const k = await C.importKeys(raw);
  const { token: session } = await (await call(e, 'POST', '/v1/sync-token', { body: { license: LICENSE }, headers: { Origin: ORIGIN } })).json();
  for (const [path, content] of Object.entries(files(extra))) {
    const pid = await C.pathId(k, path);
    const body = new Uint8Array(await (await C.encrypt(k, pid, typeof content === 'string' ? content : JSON.stringify(content))).arrayBuffer());
    const res = await call(e, 'PUT', '/v1/o/' + pid, { body, token: session, headers: { 'X-Name': await C.encryptName(k, path), 'X-Kind': 'data' } });
    assert.equal(res.status, 200);
  }
  const readBook = async (path = PDF_PATH) => {
    const pid = await C.pathId(k, path);
    const res = await call(e, 'GET', '/v1/o/' + pid, { token: session });
    if (res.status !== 200) return { etag: null, book: null };
    return { etag: res.headers.get('ETag'), book: JSON.parse(await C.decryptText(k, pid, await res.blob())) };
  };
  const token = async (scopes) => (await (await call(e, 'POST', '/v1/mcp-tokens', {
    token: session, body: { name: 'Claude', key: C.b64url(raw), license: LICENSE, scopes },
  })).json()).token;
  return { e, readBook, token };
}

let n = 0;
async function tool(e, token, name, args) {
  const res = await call(e, 'POST', '/mcp', { token, body: { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } } });
  const r = (await res.json()).result;
  return { isError: !!r.isError, text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
}

const PASSAGE = {
  page: 6,
  text: 'Choose the right tool. Action types for human or agentic decisions.',
  rects: [{ left: 0.12, top: 0.4, width: 0.7, height: 0.018 }, { left: 0.12, top: 0.42, width: 0.35, height: 0.018 }],
  color: '#FFD54F',
  note: 'Profundizar más en esto',
};

test('add_highlights: sin «write» no existe; dry_run no escribe; aplicado deja la forma de addPdf', async () => {
  const s = await seeded();
  const ro = await s.token(undefined);
  assert.ok((await tool(s.e, ro, 'add_highlights', { bookId: PDF_ID, highlights: [PASSAGE] })).isError);

  const rw = await s.token(['write']);
  const before = await s.readBook();
  const dry = await tool(s.e, rw, 'add_highlights', { bookId: PDF_ID, highlights: [PASSAGE], dry_run: true });
  assert.equal(dry.json.applied, false);
  assert.equal(dry.json.added.length, 1);
  assert.equal((await s.readBook()).etag, before.etag, 'dry_run no toca nada');

  const ok = await tool(s.e, rw, 'add_highlights', { book: 'ontology', highlights: [PASSAGE, { page: 8, text: 'Every link type should answer a clear domain question', rects: [{ left: 0.1, top: 0.2, width: 0.5, height: 0.02 }] }] });
  assert.equal(ok.json.applied, true);
  const list = (await s.readBook()).book.local['highlights_' + PDF_ID];
  assert.equal(list.length, 2);
  const h = list[0];
  assert.equal(h.page, 6);
  assert.equal(h.chapter, 'Pág. 6');
  assert.equal(h.color, '#ffd54f');
  assert.equal(h.note, 'Profundizar más en esto');
  assert.deepEqual(h.rects, PASSAGE.rects);
  assert.ok(h.uid && h.id.startsWith('pdf-6-') && h.timestamp && h.updatedAt === h.timestamp);
  assert.equal(h.editedBy, 'agent:Claude');
  assert.equal(list[1].color, '#ffeb3b', 'sin color, el amarillo por defecto del lector');
  assert.notEqual(list[0].uid, list[1].uid);

  const read = await tool(s.e, rw, 'get_highlights', { bookId: PDF_ID });
  assert.deepEqual(read.json.highlights.map((x) => x.page), [6, 8], 'la lectura siguiente ya los ve');
});

test('add_highlights: rechaza duplicados, rects fuera de la página, EPUB y libros que no existen, sin escribir nada', async () => {
  const s = await seeded();
  const rw = await s.token(['write']);
  await tool(s.e, rw, 'add_highlights', { bookId: PDF_ID, highlights: [PASSAGE] });
  const { etag } = await s.readBook();

  const dup = await tool(s.e, rw, 'add_highlights', { bookId: PDF_ID, highlights: [{ ...PASSAGE, text: 'choose the right tool: action types for human or agentic decisions' }] });
  assert.ok(dup.isError && /ya está subrayado/.test(dup.text));
  const fuera = await tool(s.e, rw, 'add_highlights', { bookId: PDF_ID, highlights: [{ page: 9, text: 'x', rects: [{ left: 0.8, top: 0.1, width: 0.5, height: 0.02 }] }] });
  assert.ok(fuera.isError && /se sale de la página/.test(fuera.text));
  const pixeles = await tool(s.e, rw, 'add_highlights', { bookId: PDF_ID, highlights: [{ page: 9, text: 'x', rects: [{ left: 120, top: 40, width: 300, height: 12 }] }] });
  assert.ok(pixeles.isError && /fracción/.test(pixeles.text));
  const color = await tool(s.e, rw, 'add_highlights', { bookId: PDF_ID, highlights: [{ page: 9, text: 'x', color: 'pink', rects: PASSAGE.rects }] });
  assert.ok(color.isError && /#rrggbb/.test(color.text));
  assert.equal((await s.readBook()).etag, etag, 'ningún intento fallido escribe');

  const epub = await tool(s.e, rw, 'add_highlights', { bookId: BOOK_1.id, highlights: [PASSAGE] });
  assert.ok(epub.isError && /es un EPUB/.test(epub.text), 'en EPUB no hay página ni rects');

  const fantasma = 'ffffffffffffffff';
  const nadie = await tool(s.e, rw, 'add_highlights', { bookId: fantasma, highlights: [PASSAGE] });
  assert.ok(nadie.isError && /No hay ningún libro/.test(nadie.text));
  assert.equal((await s.readBook(`bookreader/books/${fantasma}.json`)).book, null, 'no deja una ficha fantasma');
});

test('add_highlights sin rects: queda pendiente para que lo coloque el lector (P61)', async () => {
  const s = await seeded();
  const rw = await s.token(['write']);
  const r = await tool(s.e, rw, 'add_highlights', { bookId: PDF_ID, highlights: [{ page: 6, text: PASSAGE.text, color: '#f06292' }] });
  assert.equal(r.json.toPlace, 1);
  assert.equal(r.json.added[0].placed, false);
  const h = (await s.readBook()).book.local['highlights_' + PDF_ID][0];
  assert.deepEqual(h.rects, []);
  assert.equal(h.page, 6);
  assert.equal(h.unplaced, undefined, 'sin veredicto: el lector lo intentará al abrir el libro');
});

const OLD_ID = 'b2c3d4e5f6071829';
const OLD_PATH = `bookreader/books/${OLD_ID}.json`;
const CONVO_ID = 'cv_old000000000001';
function oldVersion() {
  return pdfBook(OLD_ID, {
    local: {
      ['highlights_' + OLD_ID]: [
        { uid: 'h1', id: 'pdf-6-1', page: 6, rects: [{ left: 0.1, top: 0.1, width: 0.5, height: 0.02 }], text: PASSAGE.text, color: '#ffd54f', chapter: 'Pág. 6', note: 'Profundizar más en esto', timestamp: 100, updatedAt: 100 },
        { uid: 'h2', id: 'pdf-8-1', page: 8, rects: [{ left: 0.1, top: 0.3, width: 0.5, height: 0.02 }], text: 'Every link type should answer a clear domain question', color: '#f06292', chapter: 'Pág. 8', note: '', timestamp: 101, updatedAt: 101 },
        { uid: 'h3', id: 'pdf-9-1', page: 9, rects: [], text: 'Borrado', deleted: true, updatedAt: 102 },
        // El mismo pasaje subrayado dos veces, la segunda con nota: no puede perderse la nota.
        { uid: 'h4', id: 'pdf-9-2', page: 9, rects: [{ left: 0.1, top: 0.5, width: 0.5, height: 0.02 }], text: 'Projects are the unit of permissioning', color: '#ffd54f', chapter: 'Pág. 9', note: '', timestamp: 103, updatedAt: 103 },
        { uid: 'h5', id: 'pdf-9-3', page: 9, rects: [{ left: 0.1, top: 0.5, width: 0.5, height: 0.02 }], text: 'Projects are the unit of permissioning', color: '#ffd54f', chapter: 'Pág. 9', note: '¿cómo sería con mi foundry?', timestamp: 104, updatedAt: 104 },
      ],
    },
    convos: [{ id: CONVO_ID, bookId: OLD_ID, templateId: 't5-inmersiva', goal: '', createdAt: 50, lastUsedAt: 60 }],
    notes: [
      { id: 7, uid: 'n-old-1', convoId: CONVO_ID, fieldKey: 'resumen', content: 'Los enlaces responden preguntas [[a1]]; lo quitado [[a2]].', sourceCfis: ['a1', 'a2'], ts: 70, updatedAt: 70 },
    ],
  });
}
const OLD_TEXT = [['a0', 'Contents and a long enough cover line'], ['a1', 'Every link type should answer a clear domain question, such as which facility a patient visited. Design practices 8 / 23'], ['a2', 'This paragraph was removed from the new version entirely.']];
const NEW_TEXT = [['a0', 'A brand new cover with a different subtitle'], ['a1', 'Contents and a long enough cover line'], ['a5', 'Every link type should answer a clear domain question, such as which facility a patient visited. Design practices 8 / 34']];

test('copy_annotations: subrayados como anclas de texto, notas con su conversación y citas re-ancladas; repetir no duplica', async () => {
  const s = await seeded({ [OLD_PATH]: oldVersion(), ...textFiles(OLD_ID, OLD_TEXT), ...textFiles(PDF_ID, NEW_TEXT) });
  const rw = await s.token(['write', 'text']);
  const before = await s.readBook();
  const dry = await tool(s.e, rw, 'copy_annotations', { from: OLD_ID, to: PDF_ID, dry_run: true });
  assert.equal(dry.json.applied, false);
  assert.equal((await s.readBook()).etag, before.etag);

  const r = await tool(s.e, rw, 'copy_annotations', { from: OLD_ID, to: PDF_ID });
  assert.deepEqual(r.json.highlights, { copied: 3, alreadyThere: 0, notesFilled: 0, skippedWithoutPage: 0, toPlace: 3 });
  assert.deepEqual(r.json.notes, { copied: 1, conversations: 1, citationsKept: 1, citationsDropped: 1 });
  const { book } = await s.readBook();
  const hl = book.local['highlights_' + PDF_ID];
  assert.deepEqual(hl.map((h) => [h.page, h.color, h.rects.length]), [[6, '#ffd54f', 0], [8, '#f06292', 0], [9, '#ffd54f', 0]]);
  assert.equal(hl[2].note, '¿cómo sería con mi foundry?', 'los dos subrayados iguales se funden sin perder la nota');
  assert.equal(hl[0].note, 'Profundizar más en esto');
  assert.ok(hl.every((h) => h.uid !== 'h1' && h.uid !== 'h2'), 'uids nuevos: no se pisan con el libro viejo');
  const note = book.notes[0];
  assert.equal(note.content, 'Los enlaces responden preguntas [[a5]]; lo quitado.');
  assert.deepEqual(note.sourceCfis, ['a5']);
  assert.equal(note.bookId, PDF_ID);
  assert.equal(note.id, undefined, 'el id numérico es de cada dispositivo: no viaja');
  assert.equal(book.convos.length, 1);
  assert.equal(note.convoId, book.convos[0].id);
  assert.equal(book.convos[0].templateId, 't5-inmersiva');

  const again = await tool(s.e, rw, 'copy_annotations', { from: OLD_ID, to: PDF_ID });
  assert.equal(again.json.highlights.copied, 0);
  assert.equal(again.json.highlights.alreadyThere, 3);
  assert.equal(again.json.notes.copied, 0);
  assert.equal((await s.readBook()).book.notes.length, 1);
});

test('copy_annotations: sin texto en el sync, las notas con citas esperan en vez de copiarse con anclas viejas', async () => {
  const s = await seeded({ [OLD_PATH]: oldVersion(), ...textFiles(OLD_ID, OLD_TEXT) });
  const rw = await s.token(['write', 'text']);
  const r = await tool(s.e, rw, 'copy_annotations', { from: OLD_ID, to: PDF_ID });
  assert.equal(r.json.highlights.copied, 3);
  assert.equal(r.json.notes.copied, 0);
  assert.equal(r.json.notes.waitingForText, 1);
  assert.equal((await s.readBook()).book.notes.length, 0);
});

test('add_highlights en EPUB: solo el texto, sin CFI ni página, para que lo coloque el lector', async () => {
  const s = await seeded();
  const rw = await s.token(['write']);
  const r = await tool(s.e, rw, 'add_highlights', { bookId: BOOK_1.id, highlights: [{ text: 'Las réplicas siguen al líder por el log de replicación.', chapter: 'Capítulo 5', note: 'del agente' }] });
  assert.equal(r.json.toPlace, 1);
  const list = (await s.readBook(`bookreader/books/${BOOK_1.id}.json`)).book.local['highlights_' + BOOK_1.id];
  const h = list[list.length - 1];
  assert.equal(h.cfi, null);
  assert.equal(h.page, undefined);
  assert.ok(h.id.startsWith('txt-') && h.uid && h.uid !== h.id);
  assert.equal(h.chapter, 'Capítulo 5');
  const dup = await tool(s.e, rw, 'add_highlights', { bookId: BOOK_1.id, highlights: [{ text: 'las réplicas siguen al líder, por el log de replicación' }] });
  assert.ok(dup.isError && /ya está subrayado/.test(dup.text));
});

test('copy_annotations hacia un EPUB: anclas de texto, sin pista de sección de la otra edición', async () => {
  const s = await seeded({ [OLD_PATH]: oldVersion(), ...textFiles(OLD_ID, OLD_TEXT) });
  const rw = await s.token(['write', 'text']);
  const r = await tool(s.e, rw, 'copy_annotations', { from: OLD_ID, to: BOOK_1.id, notes: false });
  assert.equal(r.json.highlights.copied, 3);
  assert.equal(r.json.highlights.skippedWithoutPage, 0);
  const list = (await s.readBook(`bookreader/books/${BOOK_1.id}.json`)).book.local['highlights_' + BOOK_1.id];
  const copied = list.filter((h) => h.copiedFrom === OLD_ID);
  assert.equal(copied.length, 3);
  assert.ok(copied.every((h) => h.cfi === null && h.page === undefined && h.id.startsWith('txt-') && !h.hint));
});

test('copy_annotations: un subrayado que ya estaba sin nota recibe la del libro viejo', async () => {
  const s = await seeded({ [OLD_PATH]: oldVersion(), ...textFiles(OLD_ID, OLD_TEXT), ...textFiles(PDF_ID, NEW_TEXT) });
  const rw = await s.token(['write', 'text']);
  await tool(s.e, rw, 'add_highlights', { bookId: PDF_ID, highlights: [{ page: 6, text: PASSAGE.text }] });
  const r = await tool(s.e, rw, 'copy_annotations', { from: OLD_ID, to: PDF_ID, notes: false });
  assert.equal(r.json.highlights.alreadyThere, 1);
  assert.equal(r.json.highlights.notesFilled, 1);
  const first = (await s.readBook()).book.local['highlights_' + PDF_ID][0];
  assert.equal(first.note, 'Profundizar más en esto');
});

test('delete_highlights: tombstone por uid, dry_run no escribe, uid desconocido falla sin tocar nada', async () => {
  const s = await seeded();
  const rw = await s.token(['write']);
  await tool(s.e, rw, 'add_highlights', { bookId: PDF_ID, highlights: [PASSAGE, { page: 8, text: 'Every link type should answer a clear domain question' }] });
  const [a, b] = (await s.readBook()).book.local['highlights_' + PDF_ID];

  const before = await s.readBook();
  const dry = await tool(s.e, rw, 'delete_highlights', { bookId: PDF_ID, uids: [a.uid], dry_run: true });
  assert.equal(dry.json.applied, false);
  assert.equal((await s.readBook()).etag, before.etag);

  const bad = await tool(s.e, rw, 'delete_highlights', { bookId: PDF_ID, uids: [a.uid, 'no-existe'] });
  assert.ok(bad.isError);
  assert.ok(!(await s.readBook()).book.local['highlights_' + PDF_ID][0].deleted, 'todo o nada');

  const ok = await tool(s.e, rw, 'delete_highlights', { bookId: PDF_ID, uids: [a.uid] });
  assert.deepEqual(ok.json.deleted.map((d) => d.uid), [a.uid]);
  const after = (await s.readBook()).book.local['highlights_' + PDF_ID];
  assert.equal(after.length, 2, 'se queda como tombstone para que el sync propague el borrado');
  assert.equal(after[0].deleted, true);
  assert.ok(after[0].updatedAt >= after[0].deletedAt);
  assert.ok(!after[1].deleted);
  const got = await tool(s.e, rw, 'get_highlights', { bookId: PDF_ID });
  assert.deepEqual(got.json.highlights.map((h) => h.uid), [b.uid]);
  assert.ok((await tool(s.e, rw, 'delete_highlights', { bookId: PDF_ID, uids: [a.uid] })).isError, 'ya borrado');
});
