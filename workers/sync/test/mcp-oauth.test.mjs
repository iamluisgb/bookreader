// OAuth 2.1 del MCP remoto (src/oauth.js): descubrimiento, registro dinámico y CIMD, PKCE S256,
// `iss` (RFC 9207), `resource` (RFC 8707), consentimiento desde la app con la sesión del sync,
// permisos con tope (nunca más que los tokens personales), caducidad y revocación. Y el token en
// cabecera de siempre, intacto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import worker from '../src/index.js';
import { env as baseEnv, ORIGIN } from './harness.mjs';
import * as C from '../../../app/js/sync/sync-crypto.js';
import { buildLayoutFiles } from '../../../mcp/test/helpers/dataset.mjs';

const LICENSE = 'BKRD-TEST-0001';
const BASE = 'https://sync.test';
const APP = 'https://bookreader.raiatech.com/app/';
const CB = 'https://chatgpt.com/connector_platform_oauth_redirect';

function call(e, method, path, { body, token, headers = {}, form } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (form) { body = new URLSearchParams(form).toString(); h['Content-Type'] = 'application/x-www-form-urlencoded'; }
  else if (body !== undefined && !(body instanceof Uint8Array)) { body = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
  return worker.fetch(new Request(BASE + path, { method, body, headers: h, redirect: 'manual' }), e);
}

async function seeded(scopes = ['write', 'text']) {
  const e = baseEnv({ DATA_QUOTA_BYTES: String(10 * 1024 * 1024), MAX_BYTES: String(10 * 1024 * 1024), APP_URL: APP });
  const raw = C.generateKey();
  const k = await C.importKeys(raw);
  const { token: session } = await (await call(e, 'POST', '/v1/sync-token', { body: { license: LICENSE }, headers: { Origin: ORIGIN } })).json();
  for (const [path, content] of Object.entries(buildLayoutFiles())) {
    const pid = await C.pathId(k, path);
    const body = new Uint8Array(await (await C.encrypt(k, pid, JSON.stringify(content))).arrayBuffer());
    const res = await call(e, 'PUT', '/v1/o/' + pid, { body, token: session, headers: { 'X-Name': await C.encryptName(k, path), 'X-Kind': 'data', 'Content-Length': String(body.length) } });
    assert.equal(res.status, 200);
  }
  let pat = null;
  if (scopes) pat = (await (await call(e, 'POST', '/v1/mcp-tokens', { token: session, body: { name: 'Claude Code', key: C.b64url(raw), license: LICENSE, scopes } })).json()).token;
  return { e, session, raw, pat };
}

const b64u = (b) => Buffer.from(b).toString('base64url');
function pkce() {
  const verifier = b64u(randomBytes(32));
  return { verifier, challenge: b64u(createHash('sha256').update(verifier).digest()) };
}

async function dcr(e, uris = [CB]) {
  const r = await call(e, 'POST', '/register', { body: { client_name: 'ChatGPT', redirect_uris: uris, token_endpoint_auth_method: 'none' } });
  assert.equal(r.status, 201);
  return (await r.json()).client_id;
}

async function startAuth(e, clientId, { scope, resource = BASE + '/mcp', state = 'st-1', p = pkce() } = {}) {
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: CB, code_challenge: p.challenge, code_challenge_method: 'S256', state, resource });
  if (scope) q.set('scope', scope);
  const r = await call(e, 'GET', '/authorize?' + q);
  return { r, p, loc: r.headers.get('Location') };
}

async function approve(s, reqId, scopes, extra = {}) {
  const r = await call(s.e, 'POST', '/v1/oauth/requests/' + reqId, { token: s.session, headers: { Origin: ORIGIN }, body: { approve: true, key: C.b64url(s.raw), license: LICENSE, scopes, ...extra } });
  return { status: r.status, json: await r.json() };
}

async function fullFlow(s, { scopes = ['write', 'text'], scope } = {}) {
  const clientId = await dcr(s.e);
  const { loc, p } = await startAuth(s.e, clientId, { scope });
  const reqId = new URL(loc).hash.split('=')[1];
  const a = await approve(s, reqId, scopes);
  assert.equal(a.status, 200, JSON.stringify(a.json));
  const code = new URL(a.json.redirect).searchParams.get('code');
  const t = await call(s.e, 'POST', '/token', { form: { grant_type: 'authorization_code', code, code_verifier: p.verifier, client_id: clientId, redirect_uri: CB, resource: BASE + '/mcp' } });
  return { clientId, reqId, redirect: a.json.redirect, tokenRes: t, token: (await t.clone().json()).access_token };
}

let n = 0;
const rpc = async (e, token, method, params) => (await (await call(e, 'POST', '/mcp', { token, body: { jsonrpc: '2.0', id: ++n, method, ...(params ? { params } : {}) } })).json());

test('descubrimiento: protected resource (RFC 9728), authorization server (RFC 8414) con S256, iss y CIMD; 401 lo anuncia', async () => {
  const { e } = await seeded(null);
  for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
    const pr = await (await call(e, 'GET', path)).json();
    assert.equal(pr.resource, BASE + '/mcp');
    assert.deepEqual(pr.authorization_servers, [BASE]);
  }
  const as = await (await call(e, 'GET', '/.well-known/oauth-authorization-server')).json();
  assert.equal(as.issuer, BASE);
  assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
  assert.equal(as.authorization_response_iss_parameter_supported, true);
  assert.equal(as.client_id_metadata_document_supported, true);
  assert.equal(as.registration_endpoint, BASE + '/register');
  assert.equal(as.revocation_endpoint, BASE + '/revoke');
  assert.deepEqual(as.token_endpoint_auth_methods_supported, ['none']);
  const r = await call(e, 'POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'ping' } });
  assert.equal(r.status, 401);
  assert.equal(r.headers.get('WWW-Authenticate'), `Bearer resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`);
  const opt = await call(e, 'OPTIONS', '/token', { headers: { Origin: 'https://chatgpt.com' } });
  assert.equal(opt.headers.get('Access-Control-Allow-Origin'), '*');
});

test('flujo completo: DCR → authorize → la app aprueba → token con PKCE → el MCP responde con esos permisos', async () => {
  const s = await seeded(['write', 'text']);
  const clientId = await dcr(s.e);
  const { r, p, loc } = await startAuth(s.e, clientId, { scope: 'read write text' });
  assert.equal(r.status, 302);
  assert.ok(loc.startsWith(APP + '#mcp-connect='), loc);
  const reqId = new URL(loc).hash.split('=')[1];

  // Sin sesión, la petición no se ve.
  assert.equal((await call(s.e, 'GET', '/v1/oauth/requests/' + reqId)).status, 401);
  const info = await (await call(s.e, 'GET', '/v1/oauth/requests/' + reqId, { token: s.session, headers: { Origin: ORIGIN } })).json();
  assert.equal(info.client, 'ChatGPT');
  assert.equal(info.redirectHost, 'chatgpt.com');
  assert.deepEqual(info.allowed, ['read', 'write', 'text']);
  assert.deepEqual(info.proposed, ['read', 'write', 'text']);

  const a = await approve(s, reqId, ['write', 'text']);
  assert.equal(a.status, 200);
  const back = new URL(a.json.redirect);
  assert.equal(back.origin + back.pathname, CB);
  assert.equal(back.searchParams.get('state'), 'st-1');
  assert.equal(back.searchParams.get('iss'), BASE, 'RFC 9207');
  const code = back.searchParams.get('code');

  const bad = await call(s.e, 'POST', '/token', { form: { grant_type: 'authorization_code', code, code_verifier: 'x'.repeat(43), client_id: clientId, redirect_uri: CB } });
  assert.equal((await bad.json()).error, 'invalid_grant', 'PKCE falla → y el código ya no sirve');

  const again = await fullFlow(s);
  assert.equal(again.tokenRes.status, 200);
  const tj = await again.tokenRes.json();
  assert.equal(tj.token_type, 'Bearer');
  assert.equal(tj.expires_in, 90 * 86400);
  assert.equal(tj.scope, 'read write text');
  const tools = (await rpc(s.e, tj.access_token, 'tools/list')).result.tools.map((t) => t.name);
  for (const name of ['list_decks', 'review_cards', 'get_passage']) assert.ok(tools.includes(name), name);
  assert.ok(!tools.includes('move_books'), 'sin permiso de biblioteca');
  const decks = JSON.parse((await rpc(s.e, tj.access_token, 'tools/call', { name: 'list_decks', arguments: {} })).result.content[0].text);
  assert.ok('books' in decks);
  const sk = (await rpc(s.e, tj.access_token, 'skills/list')).result.skills;
  assert.equal(sk[0].frontmatter.name, 'estudio-por-voz');

  // Sale en la lista de la app como un agente más, de tipo oauth.
  const list = await (await call(s.e, 'GET', '/v1/mcp-tokens', { token: s.session, headers: { Origin: ORIGIN } })).json();
  const o = list.tokens.find((t) => t.kind === 'oauth');
  assert.equal(o.name, 'ChatGPT');
  assert.deepEqual(o.scopes, ['read', 'write', 'text']);
  // Y el token en cabecera de siempre sigue funcionando igual.
  assert.ok((await rpc(s.e, s.pat, 'tools/list')).result.tools.length > 0);
});

test('sin scope en la petición (claude.ai por CIMD no lo manda) se propone todo el tope, no solo leer', async () => {
  const s = await seeded(['write', 'text']);
  const clientId = await dcr(s.e);
  for (const scope of [undefined, 'openid offline_access']) {
    const { loc } = await startAuth(s.e, clientId, { scope });
    const reqId = new URL(loc).hash.split('=')[1];
    const info = await (await call(s.e, 'GET', '/v1/oauth/requests/' + reqId, { token: s.session, headers: { Origin: ORIGIN } })).json();
    assert.deepEqual(info.requested, [], String(scope));
    assert.deepEqual(info.proposed, ['read', 'write', 'text'], String(scope));
  }
});

test('los permisos OAuth nunca superan los de los tokens personales', async () => {
  const s = await seeded(['text']);
  const clientId = await dcr(s.e);
  const { loc } = await startAuth(s.e, clientId, { scope: 'read write text library' });
  const reqId = new URL(loc).hash.split('=')[1];
  const info = await (await call(s.e, 'GET', '/v1/oauth/requests/' + reqId, { token: s.session, headers: { Origin: ORIGIN } })).json();
  assert.deepEqual(info.allowed, ['read', 'text']);
  assert.deepEqual(info.proposed, ['read', 'text'], 'lo pedido, recortado al tope');
  const over = await approve(s, reqId, ['write']);
  assert.equal(over.status, 403);
  assert.equal(over.json.error, 'scope_exceeds');
  const ok = await approve(s, reqId, ['text']);
  assert.equal(ok.status, 200);

  // Sin ningún token personal, solo leer.
  const s2 = await seeded(null);
  const f = await fullFlow(s2, { scopes: [] });
  assert.equal((await f.tokenRes.json()).scope, 'read');
  const s3 = await seeded(null);
  const c3 = await dcr(s3.e);
  const r3 = new URL((await startAuth(s3.e, c3)).loc).hash.split('=')[1];
  assert.equal((await approve(s3, r3, ['write'])).status, 403);
});

test('la app tiene que demostrar la cuenta: otra licencia o una clave que no abre el sync, fuera', async () => {
  const s = await seeded();
  const clientId = await dcr(s.e);
  const reqId = new URL((await startAuth(s.e, clientId)).loc).hash.split('=')[1];
  assert.equal((await approve(s, reqId, [], { key: C.b64url(C.generateKey()) })).json.error, 'wrong_key');
  assert.equal((await approve(s, reqId, [], { license: 'BKRD-TEST-0002' })).json.error, 'license_mismatch');
  // Rechazar vuelve al cliente con access_denied (y su iss).
  const no = await (await call(s.e, 'POST', '/v1/oauth/requests/' + reqId, { token: s.session, headers: { Origin: ORIGIN }, body: { approve: false } })).json();
  const u = new URL(no.redirect);
  assert.equal(u.searchParams.get('error'), 'access_denied');
  assert.equal(u.searchParams.get('iss'), BASE);
  assert.equal((await approve(s, reqId, [])).status, 404, 'una petición rechazada no se puede aprobar después');
});

test('authorize: cliente o redirect_uri ajenos no redirigen; sin S256 o con otro resource vuelve con error e iss', async () => {
  const s = await seeded();
  assert.equal((await call(s.e, 'GET', '/authorize?client_id=nadie&redirect_uri=' + encodeURIComponent(CB))).status, 400);
  const clientId = await dcr(s.e);
  const other = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: 'https://evil.example/cb', code_challenge: pkce().challenge, code_challenge_method: 'S256' });
  assert.equal((await call(s.e, 'GET', '/authorize?' + other)).status, 400);
  const plain = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: CB, code_challenge: pkce().challenge, code_challenge_method: 'plain', state: 'z' });
  const u = new URL((await call(s.e, 'GET', '/authorize?' + plain)).headers.get('Location'));
  assert.equal(u.searchParams.get('error'), 'invalid_request');
  assert.equal(u.searchParams.get('iss'), BASE);
  assert.equal(u.searchParams.get('state'), 'z');
  const res = new URL((await startAuth(s.e, clientId, { resource: 'https://otro.example/mcp' })).loc);
  assert.equal(res.searchParams.get('error'), 'invalid_target');
  // DCR: solo clientes públicos y redirect https (o localhost).
  assert.equal((await call(s.e, 'POST', '/register', { body: { redirect_uris: ['http://evil.example/cb'] } })).status, 400);
  assert.equal((await call(s.e, 'POST', '/register', { body: { redirect_uris: [CB], token_endpoint_auth_method: 'client_secret_basic' } })).status, 400);
});

test('token: un código se canjea una sola vez y exige el mismo resource', async () => {
  const s = await seeded();
  const f = await fullFlow(s);
  assert.equal(f.tokenRes.status, 200);
  const code = new URL(f.redirect).searchParams.get('code');
  const reuse = await call(s.e, 'POST', '/token', { form: { grant_type: 'authorization_code', code, code_verifier: 'x', client_id: f.clientId } });
  assert.equal((await reuse.json()).error, 'invalid_grant');

  const clientId = await dcr(s.e);
  const { loc, p } = await startAuth(s.e, clientId);
  const a = await approve(s, new URL(loc).hash.split('=')[1], []);
  const c2 = new URL(a.json.redirect).searchParams.get('code');
  const wrongRes = await call(s.e, 'POST', '/token', { form: { grant_type: 'authorization_code', code: c2, code_verifier: p.verifier, client_id: clientId, resource: 'https://otro.example/mcp' } });
  assert.equal((await wrongRes.json()).error, 'invalid_target');
});

test('CIMD: client_id = URL https de su documento; nombre y redirect_uris salen de ahí', async () => {
  const s = await seeded();
  const cid = 'https://chatgpt.example/oauth/client.json';
  const real = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    // Como workerd: `redirect: 'error'` lanza. Con él, todo CIMD salía «desconocido» en producción.
    if (opts?.redirect === 'error') throw new TypeError('Invalid redirect value, must be one of "follow" or "manual"');
    if (String(url) === 'https://chatgpt.example/oauth/mueve.json') return new Response(null, { status: 301, headers: { Location: cid } });
    if (String(url) === cid) return new Response(JSON.stringify({ client_id: cid, client_name: 'ChatGPT (CIMD)', redirect_uris: [CB], token_endpoint_auth_method: 'none' }), { headers: { 'Content-Type': 'application/json' } });
    if (String(url) === 'https://chatgpt.example/oauth/mentira.json') return new Response(JSON.stringify({ client_id: 'https://otro', redirect_uris: [CB] }));
    return real(url, opts);
  };
  try {
    const { loc, p } = await startAuth(s.e, cid);
    assert.ok(loc && loc.includes('#mcp-connect='), String(loc));
    const reqId = new URL(loc).hash.split('=')[1];
    const info = await (await call(s.e, 'GET', '/v1/oauth/requests/' + reqId, { token: s.session, headers: { Origin: ORIGIN } })).json();
    assert.equal(info.client, 'ChatGPT (CIMD)');
    const a = await approve(s, reqId, ['text']);
    const code = new URL(a.json.redirect).searchParams.get('code');
    const t = await call(s.e, 'POST', '/token', { form: { grant_type: 'authorization_code', code, code_verifier: p.verifier, client_id: cid, redirect_uri: CB } });
    assert.equal(t.status, 200);
    assert.equal((await t.json()).scope, 'read text');
    // Un documento cuyo client_id no es su URL no vale.
    const bad = (await startAuth(s.e, 'https://chatgpt.example/oauth/mentira.json')).r;
    assert.equal(bad.status, 400);
    const txt = await bad.text();
    assert.match(txt, /client_id: https:\/\/chatgpt\.example\/oauth\/mentira\.json/);
    assert.match(txt, /no es su URL/);
    // Un documento que redirige no vale (se pide con redirect: manual).
    const moved = (await startAuth(s.e, 'https://chatgpt.example/oauth/mueve.json')).r;
    assert.equal(moved.status, 400);
    assert.match(await moved.text(), /redirige \(HTTP 301\)/);
  } finally {
    globalThis.fetch = real;
  }
});

test('cliente desconocido (registro dinámico perdido): el error dice cuál y cómo recuperarse', async () => {
  const s = await seeded();
  const { r } = await startAuth(s.e, 'idQueYaNoExiste00000000');
  assert.equal(r.status, 400);
  assert.equal(r.headers.get('Location'), null);
  const txt = await r.text();
  assert.match(txt, /cliente OAuth desconocido/);
  assert.match(txt, /client_id: idQueYaNoExiste00000000/);
  assert.match(txt, /no está registrado/);
  assert.match(txt, /vuelve a\s+añadirlo/);
  assert.ok(txt.includes(BASE + '/mcp'));
  // Y con redirect_uri ajena a un cliente que sí existe, dice cuáles tiene registradas.
  const clientId = await dcr(s.e);
  const q = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: 'https://otro.example/cb', code_challenge: pkce().challenge, code_challenge_method: 'S256' });
  const r2 = await call(s.e, 'GET', '/authorize?' + q);
  assert.equal(r2.status, 400);
  assert.match(await r2.text(), new RegExp('registradas: ' + CB.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')));
});

test('revocar: POST /revoke o desde la app; el token deja de valer. Caducado, tampoco vale', async () => {
  const s = await seeded();
  const f = await fullFlow(s);
  assert.equal((await call(s.e, 'POST', '/mcp', { token: f.token, body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 200);
  const rv = await call(s.e, 'POST', '/revoke', { form: { token: f.token } });
  assert.equal(rv.status, 200);
  assert.equal((await call(s.e, 'POST', '/mcp', { token: f.token, body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 401);
  // /revoke no toca los tokens personales.
  await call(s.e, 'POST', '/revoke', { form: { token: s.pat } });
  assert.equal((await call(s.e, 'POST', '/mcp', { token: s.pat, body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 200);

  const g = await fullFlow(s);
  const list = await (await call(s.e, 'GET', '/v1/mcp-tokens', { token: s.session, headers: { Origin: ORIGIN } })).json();
  const id = list.tokens.find((t) => t.kind === 'oauth').id;
  await call(s.e, 'DELETE', '/v1/mcp-tokens/' + id, { token: s.session, headers: { Origin: ORIGIN } });
  assert.equal((await call(s.e, 'POST', '/mcp', { token: g.token, body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 401);

  const h = await fullFlow(s);
  s.e.DB.prepare(`UPDATE mcp_tokens SET expires_at = 1 WHERE kind = 'oauth'`).run();
  assert.equal((await call(s.e, 'POST', '/mcp', { token: h.token, body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 401);
});
