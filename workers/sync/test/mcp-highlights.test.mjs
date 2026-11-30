// add_highlights (mcp/src/write-tools.mjs): subrayados de PDF escritos por un agente, con la forma
// de highlights.js · addPdf para que la app los pinte y los funda por uid como los suyos.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { env as baseEnv, ORIGIN } from './harness.mjs';
import * as C from '../../../app/js/sync/sync-crypto.js';
import { BOOK_1, buildLayoutFiles } from '../../../mcp/test/helpers/dataset.mjs';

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

// La biblioteca del dataset (dos EPUB) más un PDF con una ficha como la que deja la subida.
function files() {
  const f = buildLayoutFiles();
  f['bookreader/manifest.json'].books[PDF_ID] = { file: `books/${PDF_ID}.json`, title: 'Ontology design', updatedAt: 1 };
  f[PDF_PATH] = {
    schemaVersion: 1, local: {}, convos: [], messages: [], notes: [], ratings: [], artifacts: [], decks: [], attempts: [],
    meta: { id: PDF_ID, title: 'Ontology design', author: 'Palantir', format: 'pdf', size: 1000 },
  };
  return f;
}

async function seeded() {
  const e = baseEnv({ DATA_QUOTA_BYTES: String(10 * 1024 * 1024), MAX_BYTES: String(10 * 1024 * 1024) });
  const raw = C.generateKey();
  const k = await C.importKeys(raw);
  const { token: session } = await (await call(e, 'POST', '/v1/sync-token', { body: { license: LICENSE }, headers: { Origin: ORIGIN } })).json();
  for (const [path, content] of Object.entries(files())) {
    const pid = await C.pathId(k, path);
    const body = new Uint8Array(await (await C.encrypt(k, pid, JSON.stringify(content))).arrayBuffer());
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
  assert.ok(epub.isError && /no es un PDF/.test(epub.text));

  const fantasma = 'ffffffffffffffff';
  const nadie = await tool(s.e, rw, 'add_highlights', { bookId: fantasma, highlights: [PASSAGE] });
  assert.ok(nadie.isError && /No hay ningún libro/.test(nadie.text));
  assert.equal((await s.readBook(`bookreader/books/${fantasma}.json`)).book, null, 'no deja una ficha fantasma');
});
