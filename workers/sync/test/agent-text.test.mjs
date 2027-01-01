// El texto y el índice para agentes solo existen mientras haya un agente que pueda leerlos (BR-53).
// El Worker no sabe qué ruta es cuál (van cifradas), así que la app pide quitarlos; lo que él
// garantiza es que la comprobación y el borrado, o la escritura, son la misma operación.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { purge } from '../src/index.js';
import { env as baseEnv, ORIGIN } from './harness.mjs';
import * as C from '../../../app/js/sync/sync-crypto.js';

const LICENSE = 'BKRD-TEST-0001';
const DAY = 24 * 60 * 60 * 1000;
const pid = (n) => String(n).padStart(43, 'a');
const call = (e, method, path, { body, token, headers = {} } = {}) => {
  const h = { Origin: ORIGIN, ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (typeof body === 'string') h['Content-Length'] = String(body.length);
  else if (body) body = JSON.stringify(body);
  return worker.fetch(new Request('https://sync.test' + path, { method, body, headers: h }), e);
};

async function account(e = baseEnv(), license = LICENSE) {
  const login = async () => (await call(e, 'POST', '/v1/sync-token', { body: { license } })).json();
  const token = (await login()).token;
  const user = e.DB._raw.prepare('SELECT user FROM tokens ORDER BY rowid DESC LIMIT 1').get().user;
  return {
    e, token, user, login,
    put: (n, { q = '?agentText=1', body = 'x', headers = {} } = {}) => call(e, 'PUT', '/v1/o/' + pid(n) + q, { token, body, headers: { 'X-Name': 'n' + n, ...headers } }),
    drop: (ns, t = token) => call(e, 'POST', '/v1/agent-text/drop', { token: t, body: { paths: ns.map(pid) } }),
    list: async () => (await call(e, 'GET', '/v1/list', { token })).json(),
    names: async () => (await (await call(e, 'GET', '/v1/list', { token })).json()).items.map((i) => i.name).sort(),
    agent: (scopes = 'read,text', expires = Date.now() + DAY) => {
      const id = C.b64url(crypto.getRandomValues(new Uint8Array(16)));
      e.DB._raw.prepare('INSERT INTO mcp_tokens (id, user, hash, name, wrapped, created_at, expires_at, checked_at, scopes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, user, 'h' + id, 'Claude', 'w', 1, expires, 1, scopes);
      return id;
    },
    oauth: (approvedAt, granted = 'read,text') => e.DB._raw.prepare(
      'INSERT INTO oauth_requests (id, client_id, client_name, redirect_uri, challenge, issuer, created_at, user, granted, approved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run('r' + approvedAt, 'c', 'ChatGPT', 'https://x', 'c', 'i', 1, user, granted, approvedAt),
    revoke: (id) => call(e, 'DELETE', '/v1/mcp-tokens/' + id, { token }),
  };
}
const consistent = (e) => assert.deepEqual([...e.SYNC._m.keys()].sort(), e.DB._raw.prepare('SELECT key FROM blobs').all().map((r) => r.key).sort());

test('el listado y la sesión dicen si queda algún agente que lea el texto: permiso, caducidad y conexión a medias', async () => {
  const s = await account();
  const says = async (want, why) => {
    assert.equal((await s.list()).bookText, want, why);
    assert.equal((await s.login()).bookText, want, why);
  };
  await says(false, 'sin agentes');
  s.agent('read,write,library,upload,delete');
  await says(false, 'ninguno con permiso de texto');
  s.agent('read,text', Date.now() - 1);
  await says(false, 'el que lo tenía ha caducado');
  s.oauth(Date.now() - 6 * 60 * 1000);
  await says(false, 'una conexión aprobada cuyo código ya caducó');
  s.oauth(Date.now(), 'read,write');
  await says(false, 'una conexión sin ese permiso');
  s.oauth(Date.now() - 1000);
  await says(true, 'una conexión aprobada que aún no ha canjeado su código');
  s.e.DB._raw.exec('DELETE FROM oauth_requests');
  const id = s.agent();
  await says(true, 'un token vivo');
  await s.revoke(id);
  await says(false, 'retirado');
});

test('quitar: solo sin agentes que lo lean, solo lo pedido, solo lo de esta cuenta y nunca un fichero de libro', async () => {
  const s = await account();
  const other = await account(s.e, 'BKRD-TEST-0002');
  other.agent();
  const id = s.agent();
  for (const a of [s, other]) for (const n of [1, 2, 3]) assert.equal((await a.put(n)).status, 200);
  assert.equal((await s.put(4, { q: '', headers: { 'X-Kind': 'file' } })).status, 200);
  const no = await s.drop([1, 2, 4]);
  assert.equal(no.status, 409);
  assert.equal((await no.json()).error, 'text_agent');
  assert.equal((await s.names()).length, 4);
  await s.revoke(id);
  assert.equal((await s.drop([1, 2, 4, 9])).status, 200);
  assert.deepEqual(await s.names(), ['n3', 'n4']);
  assert.deepEqual(await other.names(), ['n1', 'n2', 'n3']);
  consistent(s.e);
  assert.equal((await s.drop([1, 2])).status, 200, 'repetirlo no falla');
});

test('quitar: sin sesión, en solo lectura o mal pedido, nada', async () => {
  const s = await account();
  const id = s.agent();
  await s.put(1);
  await s.revoke(id);
  assert.equal((await s.drop([1], 'br-sync-falso')).status, 401);
  for (const body of [{}, { paths: 'x' }, { paths: ['../x'] }, { paths: Array(1001).fill(pid(1)) }]) {
    assert.equal((await call(s.e, 'POST', '/v1/agent-text/drop', { token: s.token, body })).status, 400);
  }
  s.e.DB._raw.exec('UPDATE tokens SET read_only = 1');
  assert.equal((await s.drop([1])).status, 403);
  assert.deepEqual(await s.names(), ['n1']);
});

test('si D1 falla al mirar los agentes, el listado es un 503 (nunca «no hay») y no se quita nada', async () => {
  const s = await account();
  const id = s.agent();
  await s.put(1);
  await s.revoke(id);
  const { prepare } = s.e.DB;
  s.e.DB.prepare = (sql) => { if (/mcp_tokens/.test(sql)) throw new Error('D1_ERROR'); return prepare(sql); };
  assert.equal((await call(s.e, 'GET', '/v1/list', { token: s.token })).status, 503);
  assert.equal((await s.drop([1])).status, 503);
  s.e.DB.prepare = prepare;
  assert.deepEqual(await s.names(), ['n1']);
});

test('escribir texto sin agentes: 409 sin gastar; lo demás, y lo de una app anterior, entra igual', async () => {
  const s = await account();
  const res = await s.put(1);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'no_text_agent');
  assert.equal(s.e.SYNC._ops.put, 0);
  assert.equal((await s.put(1, { q: '' })).status, 200);
});

for (const nuevo of [true, false]) {
  test(`retirarlo mientras suben los bytes de ${nuevo ? 'un fichero nuevo' : 'uno que ya estaba'}: no llega a quedar`, async () => {
    const s = await account();
    const id = s.agent();
    if (!nuevo) await s.put(1, { body: 'viejo' });
    s.e.SYNC.onPut = async () => { await s.revoke(id); await s.drop([1]); };
    const res = await s.put(1, { body: 'tarde' });
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error, 'no_text_agent');
    assert.deepEqual(await s.names(), []);
    consistent(s.e);
  });
}

test('retirarlo a media subida sin que nadie limpie aún: el fichero que había no cambia', async () => {
  const s = await account();
  const id = s.agent();
  const { etag } = await (await s.put(1, { body: 'viejo' })).json();
  s.e.SYNC.onPut = () => s.revoke(id);
  assert.equal((await s.put(1, { body: 'tarde', headers: { 'If-Match': etag } })).status, 409);
  assert.equal(await (await call(s.e, 'GET', '/v1/o/' + pid(1), { token: s.token })).text(), 'viejo');
  consistent(s.e);
});

test('un corte tras desenganchar: ya no se ve y la purga diaria borra los bytes', async () => {
  const s = await account();
  const id = s.agent();
  await s.put(1);
  await s.revoke(id);
  const del = s.e.SYNC.delete;
  s.e.SYNC.delete = async () => { throw new Error('R2'); };
  assert.equal((await s.drop([1])).status, 503);
  s.e.SYNC.delete = del;
  assert.deepEqual(await s.names(), []);
  await purge(s.e, Date.now() + 2 * DAY);
  assert.equal(s.e.SYNC._m.size, 0);
  consistent(s.e);
});
