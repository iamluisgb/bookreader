// El registro propio (src/registro.js): lo que /privacy/ promete que NO se guarda. Se recorren todas
// las operaciones, también las que fallan, con una IP, un user agent y unos ids reconocibles, y se
// miran las líneas que salen.
//
//   npm run test:sync

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import worker, { registro } from '../src/index.js';
import { OPS, MOTIVOS, CLASES, lineaDe, operacionDe, claseDeFallo } from '../src/registro.js';
import { ALL_TOOLS } from '../../../mcp/src/tools.mjs';
import { env, ORIGIN } from './harness.mjs';

const IP4 = '203.0.113.77';
const IP6 = '2001:db8:abcd:12::77';
const UA = 'Mozilla/5.0 (Lector de Prueba)';
const PID = 'RutaCifrada_'.padEnd(43, 'x');
const ID = 'IdOpaco_ABCDEF12345678';            // 22 caracteres
const SECRET = 'Secreto_'.padEnd(43, 'y');
const BLOB = 'Y2lmcmFkbw'.repeat(10);
const HANDLE = 'nombre-del-lector';
const LICENSE = 'BKRD-TEST-0001';

const CLAVES = new Set(['op', 'metodo', 'estado', 'ms', 'motivo', 'fallo', 'mcp', 'tools', 'limitadas', 'leido', 'bytes']);
const CARPETAS = new Set(['books', 'files', 'text', 'library.json', 'settings.json', 'manifest.json', 'otra']);
const NOMBRES = new Set([...ALL_TOOLS.map((t) => t.name), 'desconocida']);

// La puerta: todo valor es un número o una palabra de una lista cerrada. Con eso no cabe una IP, una
// ruta, un id ni un token, sean los que sean.
function comprobar(l) {
  for (const k of Object.keys(l)) assert.ok(CLAVES.has(k), 'clave no prevista en el registro: ' + k);
  assert.ok(OPS.has(l.op), 'op: ' + l.op);
  if (l.metodo !== undefined) assert.ok(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'OTRO'].includes(l.metodo), l.metodo);
  if (l.motivo !== undefined) assert.ok(MOTIVOS.has(l.motivo) || l.motivo === 'otro', 'motivo: ' + l.motivo);
  if (l.fallo !== undefined) assert.ok(CLASES.has(l.fallo), 'fallo: ' + l.fallo);
  if (l.mcp !== undefined) assert.equal(l.mcp, 'call');
  for (const t of l.tools || []) assert.ok(NOMBRES.has(t), 'tool: ' + t);
  for (const [k, v] of Object.entries(l.leido || {})) assert.ok(CARPETAS.has(k) && Number.isInteger(v), 'leido: ' + k);
  for (const k of ['estado', 'ms', 'limitadas', 'bytes']) if (l[k] !== undefined) assert.ok(Number.isInteger(l[k]) && l[k] >= 0, k);
}

function banco(extra) {
  const e = env({ DATA_QUOTA_BYTES: '100000', ...extra });
  const lineas = [];
  const esperas = [];
  const ctx = {
    waitUntil: (p) => esperas.push(p),
    exports: { registro: { fetch: async (url, init) => { assert.equal(url, 'https://registro/'); lineas.push(JSON.parse(init.body)); } } },
  };
  return {
    e, lineas,
    async pedir(method, path, { body, token, headers = {}, origin = ORIGIN, host = 'https://sync.test' } = {}) {
      const h = { 'CF-Connecting-IP': IP4, 'X-Real-IP': IP6, 'CF-IPCountry': 'ES', 'User-Agent': UA, ...headers };
      if (origin) h.Origin = origin;
      if (token) h.Authorization = 'Bearer ' + token;
      if (body !== undefined && !(body instanceof Uint8Array)) body = JSON.stringify(body);
      if (body !== undefined) h['Content-Length'] = String(body.length);
      const r = await worker.fetch(new Request(host + path, { method, body, headers: h }), e, ctx);
      await Promise.all(esperas.splice(0));
      return r;
    },
    ultima: () => lineas.at(-1),
  };
}

// console.* durante una petición = fuga: Cloudflare le pega la URL (cabecera de registro.js).
async function sinConsola(fn) {
  const orig = {};
  const usos = [];
  for (const k of ['log', 'info', 'warn', 'error', 'debug', 'trace']) { orig[k] = console[k]; console[k] = (...a) => usos.push([k, ...a]); }
  try { await fn(); } finally { Object.assign(console, orig); }
  assert.deepEqual(usos, [], 'console.* dentro de una petición');
}

test('ninguna línea lleva IP, ruta con id, handle, código ni token', async () => {
  const b = banco();
  const secretos = [IP4, IP6, UA, PID, ID, SECRET, BLOB, HANDLE, LICENSE, 'sync.test', ORIGIN, '/v1/'];
  let peticiones = 0;
  const pedir = (...a) => { peticiones++; return b.pedir(...a); };
  await sinConsola(async () => {
    const { token } = await (await pedir('POST', '/v1/sync-token', { body: { license: LICENSE } })).json();
    secretos.push(token);
    await pedir('POST', '/v1/sync-token', { body: { license: 'BKRD-TEST-NOSUB' } });
    await pedir('POST', '/v1/sync-token', { body: { license: LICENSE }, origin: 'https://evil.test' });
    const { id } = await (await pedir('POST', '/v1/pair', { token, body: { blob: BLOB } })).json();
    secretos.push(id);
    await pedir('GET', '/v1/pair/' + id, { token });
    await pedir('POST', `/v1/pair/${id}/claim`, { body: { device: 'Chrome de ' + HANDLE } });
    await pedir('POST', `/v1/pair/${id}/claim`, { body: {} });
    await pedir('PUT', '/v1/o/' + PID, { token, body: new Uint8Array(5) });
    const { items } = await (await pedir('GET', '/v1/list', { token })).json();
    secretos.push(items[0].etag);
    await pedir('GET', '/v1/versions/' + PID + '/' + ID, { token });
    // Todas las rutas, con y sin token, con todos los métodos (y uno inventado).
    const rutas = ['/', '/v1/o/' + PID, '/v1/meta/' + PID, '/v1/versions/' + PID, '/v1/versions/' + PID + '/' + ID, '/v1/list', '/v1/status',
      '/v1/usage', '/v1/pair', '/v1/pair/' + ID, `/v1/pair/${ID}/claim`, '/v1/pair/corto/claim', '/v1/key-owner', '/v1/waitlist', '/api/waitlist',
      `/v1/upload/${ID}/${SECRET}`, '/v1/mp/' + PID, `/v1/mp/${PID}/${ID}`, `/v1/mp/${PID}/${ID}/1`, `/v1/mp/${PID}/${ID}/complete`,
      '/v1/mcp-tokens', '/v1/mcp-tokens/' + ID, '/v1/mcp-changes', `/v1/mcp-changes/${ID}/undo`, `/v1/mcp-changes/${ID}/undone`,
      '/v1/oauth/requests/' + ID, '/v1/profile/publish', '/v1/all/cancel', '/mcp', '/register', '/token', '/revoke',
      `/authorize?client_id=${ID}&state=${SECRET}&redirect_uri=https://x.test/${HANDLE}`, '/.well-known/oauth-protected-resource/mcp',
      `/@${HANDLE}/`, `/%40${HANDLE}/perfil.json`, '/' + IP4, '/' + SECRET];
    for (const ruta of rutas) for (const m of ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'HEAD', SECRET]) for (const t of [undefined, token]) {
      await pedir(m, ruta, { token: t, body: ['GET', 'HEAD'].includes(m) ? undefined : { email: 'alguien@ejemplo.test', pid: PID, blob: BLOB } });
    }
  });
  assert.equal(b.lineas.length, peticiones, 'una línea por petición');
  for (const l of b.lineas) {
    comprobar(l);
    const texto = JSON.stringify(l);
    for (const s of [...secretos, 'alguien@']) assert.ok(!texto.includes(s), `«${s}» en ${texto}`);
  }
  // Y la puerta muerde: cada fuga posible, metida a mano, la hace fallar.
  const buena = { op: 'objeto.leer', metodo: 'GET', estado: 200, ms: 1 };
  comprobar(buena);
  for (const mala of [{ ip: IP4 }, { op: '/v1/o/' + PID }, { motivo: IP6 }, { metodo: SECRET }, { tools: [ID] }, { mcp: 'call', token: ID }, { pais: 'ES' }]) {
    assert.throws(() => comprobar({ ...buena, ...mala }), JSON.stringify(mala));
  }
});

test('un QR que no funciona: el registro dice por qué; al cliente, solo gone', async () => {
  const b = banco();
  const { token } = await (await b.pedir('POST', '/v1/sync-token', { body: { license: LICENSE } })).json();
  const nuevo = async () => (await (await b.pedir('POST', '/v1/pair', { token, body: { blob: BLOB } })).json()).id;
  const reclamar = async (id, o = {}) => {
    const r = await b.pedir('POST', `/v1/pair/${id}/claim`, { body: {}, ...o });
    assert.equal(b.ultima().op, 'par.reclamar');
    return [r.status, (await r.json()).error, b.ultima().motivo];
  };
  const usado = await nuevo();
  assert.deepEqual(await reclamar(usado), [200, undefined, undefined]);
  assert.deepEqual(await reclamar(usado), [410, 'gone', 'usado']);
  const caduco = await nuevo();
  b.e.DB._raw.prepare('UPDATE pair_codes SET expires_at = 1 WHERE id = ?').run(caduco);
  assert.deepEqual(await reclamar(caduco), [410, 'gone', 'caducado']);
  const anulado = await nuevo();
  await b.pedir('DELETE', '/v1/pair/' + anulado, { token });
  assert.deepEqual(await reclamar(anulado), [410, 'gone', 'desconocido']);
  assert.deepEqual(await reclamar('a-medias'), [410, 'gone', 'id_mal_formado']);
  assert.deepEqual(await reclamar(await nuevo(), { origin: 'https://otra.test' }), [403, 'origin', 'origin']);
  b.e.PAIRING = { limit: async () => ({ success: false }) };
  assert.deepEqual(await reclamar(usado), [429, 'rate_limited', 'rate_limited']);
});

test('D1 caído o una excepción: se registra la clase, nunca su mensaje', async () => {
  const b = banco();
  b.e.DB = { prepare() { throw new Error(`D1_ERROR: fallo en ${IP4} con ${SECRET}`); } };
  await sinConsola(async () => {
    assert.equal((await b.pedir('GET', '/v1/list', { token: 'br-sync-x' })).status, 503);
    assert.deepEqual({ ...b.ultima(), ms: 0 }, { op: 'objeto.listar', metodo: 'GET', estado: 503, ms: 0, motivo: 'unavailable', fallo: 'd1' });
    await b.pedir('GET', `/@${HANDLE}/`);
    assert.equal(b.ultima().fallo, 'd1');
    await b.pedir('POST', '/register', { body: { redirect_uris: ['https://x.test/cb'] } });
    assert.equal(b.ultima().fallo, 'd1');
  });
  assert.equal(claseDeFallo(new Error('algo raro en ' + SECRET)), 'otro');
  b.lineas.forEach(comprobar);
});

test('sin ctx.exports no se escribe nada (mejor perder la línea que escribirla con la URL)', async () => {
  const e = env();
  await sinConsola(async () => {
    assert.equal((await worker.fetch(new Request('https://sync.test/v1/o/' + PID), e, { waitUntil() {} })).status, 401);
    assert.equal((await worker.fetch(new Request('https://sync.test/v1/o/' + PID), e)).status, 401);
  });
});

test('si el registro falla, la respuesta sale igual', async () => {
  const pend = [];
  const ctx = { waitUntil: (p) => pend.push(p), exports: { registro: { fetch: async () => { throw new Error('caído'); } } } };
  assert.equal((await worker.fetch(new Request('https://sync.test/v1/list'), env(), ctx)).status, 401);
  await Promise.all(pend);
});

test('el punto de entrada `registro` escribe la línea tal cual, y los 5xx a nivel de error', async () => {
  const orig = [console.log, console.error];
  const out = [];
  console.log = (x) => out.push(['log', x]);
  console.error = (x) => out.push(['error', x]);
  try {
    for (const estado of [200, 503]) await registro.fetch(new Request('https://registro/', { method: 'POST', body: JSON.stringify({ op: 'uso', estado }) }));
  } finally { [console.log, console.error] = orig; }
  assert.deepEqual(out, [['log', '{"op":"uso","estado":200}'], ['error', '{"op":"uso","estado":503}']]);
});

test('las listas están al día: cada `error` del Worker tiene su motivo y cada ruta su operación', async () => {
  const dir = new URL('../src/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const [, code] of src.matchAll(/(?:error: |oauthError\(|motivo: |UploadError\(|back\()'([a-z0-9_]+)'/g)) assert.ok(MOTIVOS.has(code), `${f}: falta «${code}» en MOTIVOS`);
    if (f === 'registro.js') continue;
    // console.* solo en el cron (index.js · scheduled).
    const usos = [...src.matchAll(/console\.\w+/g)].map((m) => m.index);
    const cron = f === 'index.js' ? src.indexOf('async scheduled(') : Infinity;
    assert.ok(usos.every((i) => i > cron || /^\s*\/\//.test(src.slice(src.lastIndexOf('\n', i) + 1, i))), `${f}: console.* fuera del cron`);
  }
  assert.equal(operacionDe('GET', '/v1/o/x'), 'objeto.leer');
  assert.equal(operacionDe('GET', '/v1/loquesea'), 'otra');
  assert.equal((await lineaDe(new Request('https://x.test/v1/list'), new Response(null), 3.6)).ms, 4);
});

test('wrangler.jsonc: registros de invocación apagados', () => {
  const cfg = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const { observability: o } = JSON.parse(cfg);
  assert.equal(o.logs.invocation_logs, false);
  assert.equal(o.logs.enabled, true);
  assert.notEqual(o.traces?.enabled, true);   // las trazas guardan la URL
  assert.notEqual(o.issues?.enabled, true);   // y los incidentes, el contexto de la petición
});
