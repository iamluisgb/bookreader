// Borrar libros por MCP se lleva su texto (BR-52): el texto (`text/<id>…`) y su almacén de pasajes
// (`index/s/<id>.bin`) salen del servidor en la misma petición, sin esperar a que se abra una app.
// Nunca el de un libro que sigue en la biblioteca, ni el de otra cuenta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { purge } from '../src/index.js';
import { r2Provider } from '../src/mcp.js';
import { env as baseEnv, ORIGIN } from './harness.mjs';
import * as C from '../../../app/js/sync/sync-crypto.js';
import { createIndexer } from '../../../app/js/sync/library-index.js';
import { BOOK_1, BOOK_2, buildLayoutFiles } from '../../../mcp/test/helpers/dataset.mjs';
import { buildTextFiles } from '../../../app/js/sync/book-text-build.js';

const BASE = 'bookreader/';
const LIB = BASE + 'library.json';
const LICENSE = 'BKRD-TEST-0001';

function call(e, method, path, { body, token, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (body !== undefined && !(body instanceof Uint8Array)) { body = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
  if (body instanceof Uint8Array) h['Content-Length'] = String(body.length);
  return worker.fetch(new Request('https://sync.test' + path, { method, body, headers: h }), e);
}

const entry = (b) => ({ title: b.title, author: 'X', format: 'epub', status: 'unread', progress: 0, shelfIds: [], addedAt: 1, deleted: false, deletedAt: 0, updatedAt: 10 });

// Una cuenta con dos libros, su texto (varios trozos) y el índice de la biblioteca, subidos como
// los sube la app y con su mismo indexador.
async function account(e, license = LICENSE, raw = C.generateKey()) {
  const k = await C.importKeys(raw);
  const { token: session } = await (await call(e, 'POST', '/v1/sync-token', { body: { license }, headers: { Origin: ORIGIN } })).json();
  const user = e.DB._raw.prepare('SELECT user FROM tokens ORDER BY rowid DESC LIMIT 1').get().user;
  const put = async (path, bytes, headers = {}) => {
    const pid = await C.pathId(k, path);
    const res = await call(e, 'PUT', '/v1/o/' + pid, { body: bytes, token: session, headers: { 'X-Name': await C.encryptName(k, path), 'X-Kind': 'data', ...headers } });
    if (res.status === 412) throw Object.assign(new Error('412'), { code: 412 });
    assert.equal(res.status, 200);
    return { etag: (await res.json()).etag };
  };
  const list = async (prefix = BASE) => {
    const { items } = await (await call(e, 'GET', '/v1/list', { token: session })).json();
    const all = await Promise.all(items.map(async (i) => ({ path: await C.decryptName(k, i.name), etag: i.etag, modifiedTime: new Date(i.updatedAt).toISOString() })));
    return all.filter((f) => f.path.startsWith(prefix));
  };
  const io = {
    list,
    async read(path) {
      const pid = await C.pathId(k, path);
      const res = await call(e, 'GET', '/v1/o/' + pid, { token: session });
      return res.status === 404 ? null : { content: await C.decryptText(k, pid, await res.blob()), etag: res.headers.get('ETag') };
    },
    async write(path, content, { ifMatch } = {}) {
      const pid = await C.pathId(k, path);
      const enc = new Uint8Array(await (await C.encrypt(k, pid, content)).arrayBuffer());
      return put(path, enc, ifMatch ? { 'If-Match': ifMatch } : {});
    },
    async writeBlocks(path, blocks) {
      const { body, offsets } = await C.sealBlocks(k, await C.pathId(k, path), blocks);
      return { ...(await put(path, new Uint8Array(await new Blob([body]).arrayBuffer()))), offsets };
    },
    async remove(path) { await call(e, 'DELETE', '/v1/o/' + await C.pathId(k, path), { token: session }); },
  };
  const uploadText = async (b) => {
    const lines = Array.from({ length: 4000 }, (_, i) => `[[a${i}]] Pasaje ${i} de ${b.title} sobre bases de datos y consenso, con algo de relleno para que pese lo suyo y salgan varios trozos.`);
    const f = buildTextFiles(lines.join('\n'), [{ title: 'Uno', from: 'a0' }, { title: 'Dos', from: 'a2000' }], { bookId: b.id, title: b.title, segVersion: 6 });
    assert.ok(f.parts.length > 1);
    for (const [n, p] of f.parts.entries()) await io.write(`${BASE}text/${b.id}/p${n}.txt`, p);
    await io.write(`${BASE}text/${b.id}/search.txt`, f.search);
    await io.write(`${BASE}text/${b.id}.json`, JSON.stringify(f.toc));
  };
  for (const [path, content] of Object.entries(buildLayoutFiles())) await io.write(path, JSON.stringify(content));
  await io.write(LIB, JSON.stringify({ schemaVersion: 1, shelves: {}, books: { [BOOK_1.id]: entry(BOOK_1), [BOOK_2.id]: entry(BOOK_2) } }));
  const indexer = createIndexer(io, BASE);
  for (const b of [BOOK_1, BOOK_2]) { await uploadText(b); await indexer.indexBook(b.id, { title: b.title }); }
  const token = async (scopes) => (await (await call(e, 'POST', '/v1/mcp-tokens', { token: session, body: { name: 'Claude', key: C.b64url(raw), license, scopes } })).json()).token;
  // Lo que queda de un libro: su texto y su almacén de pasajes.
  const left = async (id) => (await list()).map((f) => f.path.slice(BASE.length)).filter((p) => p.startsWith('text/' + id) || p === `index/s/${id}.bin`).sort();
  const editLib = async (fn) => { const r = await io.read(LIB); const lib = JSON.parse(r.content); fn(lib); await io.write(LIB, JSON.stringify(lib), { ifMatch: r.etag }); };
  return { e, k, raw, user, io, indexer, token, left, uploadText, editLib };
}
const bigEnv = () => baseEnv({ DATA_QUOTA_BYTES: String(50 * 1024 * 1024), MAX_BYTES: String(20 * 1024 * 1024) });

let n = 0;
async function tool(e, token, name, args) {
  const res = await call(e, 'POST', '/mcp', { token, body: { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } } });
  const r = (await res.json()).result;
  return { isError: !!r.isError, text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
}
// Ningún objeto de R2 sin fila ni fila sin objeto: lo borrado deja de contar para la cuota.
const consistent = (e) => {
  const rows = e.DB._raw.prepare('SELECT key FROM blobs').all().map((r) => r.key).sort();
  assert.deepEqual([...e.SYNC._m.keys()].sort(), rows);
};

test('delete_books con todas las apps cerradas: el texto y los pasajes del libro salen en la misma petición', async () => {
  const s = await account(bigEnv());
  const before = await s.left(BOOK_2.id);
  assert.ok((await s.left(BOOK_1.id)).length >= 5);
  const d = await tool(s.e, await s.token(['delete']), 'delete_books', { bookIds: [BOOK_1.id] });
  assert.equal(d.isError, false, d.text);
  assert.deepEqual(await s.left(BOOK_1.id), []);
  assert.deepEqual(await s.left(BOOK_2.id), before, 'el libro que sigue en la biblioteca no pierde nada');
  consistent(s.e);
});

test('dry_run, sin el permiso de borrar, o con un libro que no existe: no se toca nada', async () => {
  const s = await account(bigEnv());
  const before = [await s.left(BOOK_1.id), await s.left(BOOK_2.id)];
  const t = await s.token(['delete']);
  const dry = await tool(s.e, t, 'delete_books', { bookIds: [BOOK_1.id], dry_run: true });
  assert.equal('textRemoved' in dry.json, false);
  const all = await s.token(['write', 'text', 'library', 'upload']);
  assert.ok((await tool(s.e, all, 'delete_books', { bookIds: [BOOK_1.id] })).isError);
  assert.ok((await tool(s.e, t, 'delete_books', { bookIds: [BOOK_1.id, 'nadie'] })).isError);
  assert.deepEqual([await s.left(BOOK_1.id), await s.left(BOOK_2.id)], before);
  // Sin el permiso, el proveedor ni siquiera sabe borrar.
  assert.equal(r2Provider(s.e, s.user, s.raw, { canWrite: true }).removeWhile, undefined);
});

test('otra cuenta con el MISMO libro (y hasta con la misma clave) no pierde nada', async () => {
  const e = bigEnv();
  const raw = C.generateKey();
  const a = await account(e, LICENSE, raw);
  const b = await account(e, 'BKRD-TEST-0002', raw);
  assert.notEqual(a.user, b.user);
  const before = await b.left(BOOK_1.id);
  await tool(e, await a.token(['delete']), 'delete_books', { bookIds: [BOOK_1.id] });
  assert.deepEqual(await a.left(BOOK_1.id), []);
  assert.deepEqual(await b.left(BOOK_1.id), before);
});

test('mientras no se abre una app: el agente ya no ve el libro y buscar en los demás funciona', async () => {
  const s = await account(bigEnv());
  const t = await s.token(['delete', 'text']);
  assert.equal((await tool(s.e, t, 'delete_books', { bookIds: [BOOK_1.id] })).json.textRemoved, true);
  assert.ok((await tool(s.e, t, 'get_toc', { bookId: BOOK_1.id })).isError);
  const found = await tool(s.e, t, 'search_library', { query: 'consenso' });
  assert.deepEqual(found.json.books.map((b) => b.bookId), [BOOK_2.id]);
  assert.ok(found.json.books[0].passages[0].text);
  // Al abrirse, la app encuentra la baja sin hacer en el índice y la acaba.
  assert.ok((await s.indexer.manifest()).books[BOOK_1.id]);
  await s.indexer.refresh({ books: [], remote: {}, deleted: new Set([BOOK_1.id]) });
  assert.deepEqual(Object.keys((await s.indexer.manifest()).books), [BOOK_2.id]);
  // Ni sus postings: los ficheros que quedan del índice no lo nombran.
  for (const f of await s.io.list(BASE + 'index/')) {
    if (f.path.endsWith('.txt')) assert.ok(!(await s.io.read(f.path)).content.split('\n')[0].includes(BOOK_1.id), f.path);
  }
  assert.deepEqual((await tool(s.e, t, 'search_library', { query: 'consenso' })).json.books.map((b) => b.bookId), [BOOK_2.id]);
});

test('deshacer: el libro vuelve, buscar no falla sin su texto, y al subirlo otra vez se lee igual', async () => {
  const s = await account(bigEnv());
  const t = await s.token(['delete', 'text']);
  const before = await s.left(BOOK_1.id);
  await tool(s.e, t, 'delete_books', { bookIds: [BOOK_1.id] });
  await s.editLib((lib) => { lib.books[BOOK_1.id] = { ...entry(BOOK_1), updatedAt: Date.now() + 1 }; });
  const half = await tool(s.e, t, 'search_library', { query: 'consenso' });
  assert.equal(half.isError, false, half.text);
  await s.uploadText(BOOK_1);
  const toc = (await s.io.list(BASE + 'text/')).find((f) => f.path === `${BASE}text/${BOOK_1.id}.json`);
  await s.indexer.refresh({ books: [{ id: BOOK_1.id }], remote: { [BOOK_1.id]: { etag: toc.etag } }, deleted: new Set() });
  assert.deepEqual(await s.left(BOOK_1.id), before);
  assert.ok((await tool(s.e, t, 'read_chapter', { bookId: BOOK_1.id, chapter: 0, maxWords: 300 })).json.text);
});

test('si se deshace justo entre el borrado y la limpieza, el texto no se toca', async () => {
  const s = await account(bigEnv());
  const before = await s.left(BOOK_1.id);
  const t = await s.token(['delete']);
  // Una app repone el libro en cuanto el Worker va a quitar el texto (su primera transacción).
  const batch = s.e.DB.batch;
  let undone = 0;
  s.e.DB.batch = async (stmts) => {
    if (!undone++) await s.editLib((lib) => { lib.books[BOOK_1.id] = entry(BOOK_1); });
    return batch(stmts);
  };
  const d = await tool(s.e, t, 'delete_books', { bookIds: [BOOK_1.id] });
  assert.equal(d.isError, false, d.text);
  assert.equal(undone, 1, 'al releer, el libro ya no está borrado: no hay nada que quitar');
  assert.deepEqual(await s.left(BOOK_1.id), before);
});

test('si otra app escribe en el catálogo entre medias, se relee y el texto se va igual', async () => {
  const s = await account(bigEnv());
  const t = await s.token(['delete']);
  const batch = s.e.DB.batch;
  let n = 0;
  s.e.DB.batch = async (stmts) => {
    if (!n++) await s.editLib((lib) => { lib.books[BOOK_2.id].progress = 40; });
    return batch(stmts);
  };
  assert.equal((await tool(s.e, t, 'delete_books', { bookIds: [BOOK_1.id] })).json.textRemoved, true);
  assert.equal(n, 2);
  assert.deepEqual(await s.left(BOOK_1.id), []);
  assert.ok((await s.left(BOOK_2.id)).length);
});

test('fallo a medias: el libro queda borrado, se dice, y repetir la llamada acaba el trabajo', async () => {
  const s = await account(bigEnv());
  const t = await s.token(['delete']);
  const batch = s.e.DB.batch;
  s.e.DB.batch = async () => { throw new Error('D1 caído'); };
  const d = await tool(s.e, t, 'delete_books', { bookIds: [BOOK_1.id] });
  assert.equal(d.isError, false, d.text);
  assert.equal(d.json.textRemoved, false);
  assert.ok((await s.left(BOOK_1.id)).length);
  s.e.DB.batch = batch;
  const again = await tool(s.e, t, 'delete_books', { bookIds: [BOOK_1.id] });
  assert.ok(again.isError && /ningún libro/.test(again.text));
  assert.deepEqual(await s.left(BOOK_1.id), []);
  consistent(s.e);
});

test('R2 falla tras desengancharlo: nadie ve ya el texto y la purga diaria borra los bytes', async () => {
  const s = await account(bigEnv());
  const del = s.e.SYNC.delete;
  s.e.SYNC.delete = async (keys) => { if (Array.isArray(keys)) throw new Error('R2 caído'); return del(keys); };
  const d = await tool(s.e, await s.token(['delete']), 'delete_books', { bookIds: [BOOK_1.id] });
  assert.equal(d.json.textRemoved, false);
  assert.deepEqual(await s.left(BOOK_1.id), []);
  s.e.SYNC.delete = del;
  const objects = s.e.SYNC._m.size;
  assert.ok((await purge(s.e, Date.now() + 25 * 3600 * 1000)).pending >= 5);
  assert.ok(s.e.SYNC._m.size < objects);
  consistent(s.e);
});

test('una app abierta que lo estaba subiendo: su subida no se rompe ni se le quita el fichero', async () => {
  const s = await account(bigEnv());
  const t = await s.token(['delete']);
  // El PUT de la app ya reservó y subió sus bytes cuando el agente borra; termina después.
  s.e.SYNC.onPut = async () => { await tool(s.e, t, 'delete_books', { bookIds: [BOOK_1.id] }); };
  await s.io.write(`${BASE}text/${BOOK_1.id}/p0.txt`, 'subida en marcha').catch((err) => assert.equal(err.code, 412));
  consistent(s.e);   // lo que quede lo quita esa misma app al recibir el borrado (book-text.js)
});
