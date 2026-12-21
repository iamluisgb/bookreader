// Tests del sync de BookReader (MON4 F1), sobre el arnés de harness.mjs: SQLite de verdad con
// las mismas migraciones y un R2 en memoria que falla si se lista.
// Lo que más importa: que el If-Match sea de verdad atómico, que nadie lea lo de otro, que las
// cuotas por usuario y los topes globales se cumplan, y que nunca se pase de lo gratis.
//
//   npm run test:sync

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker, { purge, usage, checkLicense } from '../src/index.js';
import { env, ORIGIN } from './harness.mjs';

const P1 = 'a'.repeat(43);
const P2 = 'b'.repeat(43);

function req(method, path, { body, headers = {}, token } = {}) {
  const h = { Origin: ORIGIN, ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (body !== undefined && typeof body !== 'string') h['Content-Length'] = String(body.length);
  if (typeof body === 'string') h['Content-Type'] = 'application/json';
  return new Request('https://sync.test' + path, { method, body, headers: h });
}
async function login(e, license = 'BKRD-TEST-0001') {
  const r = await worker.fetch(req('POST', '/v1/sync-token', { body: JSON.stringify({ license }) }), e);
  return { status: r.status, ...(await r.json()) };
}
const bytes = (n, v = 7) => new Uint8Array(n).fill(v);
const put = (e, token, path, n, headers = {}) => worker.fetch(req('PUT', '/v1/o/' + path, { body: bytes(n, n % 250), token, headers }), e);
const get = (e, token, path) => worker.fetch(req('GET', '/v1/o/' + path, { token }), e);

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// ---- Identidad -------------------------------------------------------------------------

test('token: la licencia de prueba da un token de escritura; sin Polar configurado, 503', async () => {
  const e = env();
  const s = await login(e);
  assert.equal(s.status, 200);
  assert.match(s.token, /^br-sync-/);
  assert.equal(s.readOnly, false);
  assert.equal(s.files, true);
  const sinMock = env({ ALLOW_MOCK_LICENSES: '' });
  assert.equal((await login(sinMock)).status, 503);
  assert.equal((await login(sinMock)).error, 'not_configured');
  // Origen: una web ajena no saca token; un programa sin Origin (el MCP), sí.
  const conOrigen = (origin) => worker.fetch(new Request('https://sync.test/v1/sync-token', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify({ license: 'BKRD-TEST-0001' }),
  }), e);
  assert.equal((await conOrigen('https://evil.example')).status, 403);
  assert.equal((await conOrigen(null)).status, 200);
  // Cuentas de prueba (TEST_LICENSES): solo esas keys exactas, aun sin Polar.
  const prueba = env({ ALLOW_MOCK_LICENSES: '', TEST_LICENSES: 'BKRD-LUIS-AAAA, BKRD-OTRA-BBBB' });
  assert.equal((await login(prueba, 'BKRD-LUIS-AAAA')).status, 200);
  assert.equal((await login(prueba, 'BKRD-OTRA-BBBB')).status, 200);
  assert.equal((await login(prueba, 'bkrd-luis-aaaa')).status, 200);
  assert.equal((await login(prueba, 'BKRD-LUIS-AAAB')).error, 'not_configured');
});

test('token: un Pro sin suscripción no entra; una key revocada sin datos tampoco', async () => {
  const e = env();
  assert.deepEqual([(await login(e, 'BKRD-TEST-NOSUB')).status, (await login(e, 'BKRD-TEST-NOSUB')).error], [403, 'not_subscribed']);
  assert.deepEqual([(await login(e, 'BKRD-TEST-REVOKED')).status, (await login(e, 'BKRD-TEST-REVOKED')).error], [403, 'lapsed']);
});

test('token: se valida contra Polar en el servidor (estado, benefit y caducidad)', async () => {
  const calls = [];
  const polar = (lk, status = 200) => async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(lk), { status });
  };
  const e = { POLAR_ORG_ID: 'org_1', SYNC_BENEFIT_IDS: 'ben_sync' };
  assert.equal(await checkLicense(e, 'K', polar({ status: 'granted', benefit_id: 'ben_sync' })), 'granted');
  assert.deepEqual(calls[0], { url: 'https://api.polar.sh/v1/customer-portal/license-keys/validate', body: { key: 'K', organization_id: 'org_1' } });
  assert.equal(await checkLicense(e, 'K', polar({ status: 'granted', benefit_id: 'ben_pro' })), 'not_subscribed');
  assert.equal(await checkLicense(e, 'K', polar({ status: 'revoked', benefit_id: 'ben_sync' })), 'lapsed');
  assert.equal(await checkLicense(e, 'K', polar({ status: 'granted', benefit_id: 'ben_sync', expires_at: '2020-01-01T00:00:00Z' })), 'lapsed');
  assert.equal(await checkLicense(e, 'K', polar({}, 404)), 'invalid');
  await assert.rejects(checkLicense(e, 'K', polar({}, 500)), /polar_500/);
  // Las keys de prueba NO valen en producción (sin ALLOW_MOCK_LICENSES).
  assert.equal(await checkLicense(e, 'BKRD-TEST-0001', polar({}, 404)), 'invalid');
  // Cada app con su licencia: con Polar pero sin el benefit de BookReader, ninguna key entra
  // (una de Areté Plus, de la misma organización, no puede colarse).
  await assert.rejects(checkLicense({ POLAR_ORG_ID: 'org_1' }, 'K', polar({ status: 'granted', benefit_id: 'ben_arete' })), /not_configured/);
});

test('sin token, o con uno inventado o caducado: 401', async () => {
  const e = env({ TOKEN_HOURS: '0' });
  const { token } = await login(e);
  assert.equal((await get(e, token, P1)).status, 401);   // caducó al instante
  assert.equal((await get(e, 'br-sync-inventado', P1)).status, 401);
  assert.equal((await worker.fetch(req('GET', '/v1/list'), e)).status, 401);
});

// ---- Objetos ---------------------------------------------------------------------------

test('escribir y leer: los mismos bytes, el nombre cifrado y un etag; el listado sale de D1', async () => {
  const e = env();
  const { token } = await login(e);
  const w = await put(e, token, P1, 5, { 'X-Name': 'nombre-cifrado' });
  assert.equal(w.status, 200);
  const { etag } = await w.json();
  assert.match(etag, /^[A-Za-z0-9_-]{22}$/);
  const r = await get(e, token, P1);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('ETag'), etag);
  assert.equal(r.headers.get('X-Name'), 'nombre-cifrado');
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), bytes(5, 5));
  const l = await (await worker.fetch(req('GET', '/v1/list', { token }), e)).json();
  assert.deepEqual(l.items.map((i) => [i.path, i.name, i.etag, i.size]), [[P1, 'nombre-cifrado', etag, 5]]);
  const meta = await (await worker.fetch(req('GET', '/v1/meta/' + P1, { token }), e)).json();
  assert.equal(meta.etag, etag);
  assert.equal(e.SYNC._ops.list, 0);
  assert.equal((await get(e, token, P2)).status, 404);
});

test('RANGO: Range bytes=a-b da 206 con Content-Range y solo esos bytes; fuera del objeto, 416', async () => {
  const e = env();
  const { token } = await login(e);
  const body = new Uint8Array(1000).map((_, i) => i % 251);
  assert.equal((await worker.fetch(req('PUT', '/v1/o/' + P1, { body, token }), e)).status, 200);
  const rg = (h) => worker.fetch(req('GET', '/v1/o/' + P1, { token, headers: { Range: h } }), e);

  const r = await rg('bytes=100-199');
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('Content-Range'), 'bytes 100-199/1000');
  assert.equal(r.headers.get('Content-Length'), '100');
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), body.subarray(100, 200));
  // El navegador solo deja leer las cabeceras expuestas por CORS.
  assert.match(r.headers.get('Access-Control-Expose-Headers'), /Content-Range/);

  const tail = await rg('bytes=990-');                         // abierto: hasta el final
  assert.equal(tail.headers.get('Content-Range'), 'bytes 990-999/1000');
  assert.deepEqual(new Uint8Array(await tail.arrayBuffer()), body.subarray(990));
  const over = await rg('bytes=995-5000');                     // se recorta al tamaño
  assert.equal(over.headers.get('Content-Range'), 'bytes 995-999/1000');
  assert.equal((await rg('bytes=1000-1001')).status, 416);

  const whole = await rg('items=0-1');                         // lo que no se entiende: entero
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('Accept-Ranges'), 'bytes');
  assert.equal((await whole.arrayBuffer()).byteLength, 1000);
});

test('RANGO: el preflight deja mandar Range', async () => {
  const e = env();
  const r = await worker.fetch(new Request('https://sync.test/v1/o/' + P1, {
    method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization, range' },
  }), e);
  assert.match(r.headers.get('Access-Control-Allow-Headers'), /Range/);
});

test('lo de un usuario no lo ve otro', async () => {
  const e = env();
  const a = await login(e, 'BKRD-USER-AAAA');
  const b = await login(e, 'BKRD-USER-BBBB');
  await put(e, a.token, P1, 5);
  assert.equal((await get(e, b.token, P1)).status, 404);
  const l = await (await worker.fetch(req('GET', '/v1/list', { token: b.token }), e)).json();
  assert.deepEqual(l.items, []);
});

test('IF-MATCH: un etag viejo da 412 sin tocar R2; el bueno escribe', async () => {
  const e = env();
  const { token } = await login(e);
  const e1 = (await (await put(e, token, P1, 3)).json()).etag;
  const e2 = (await (await put(e, token, P1, 4, { 'If-Match': e1 })).json()).etag;
  const puts = e.SYNC._ops.put;
  const r = await put(e, token, P1, 5, { 'If-Match': e1 });
  assert.equal(r.status, 412);
  assert.equal((await r.json()).etag, e2);
  assert.equal(e.SYNC._ops.put, puts);
  assert.equal((await get(e, token, P1)).headers.get('ETag'), e2);
});

test('IF-MATCH ATÓMICO: si otro escribe mientras subo, pierdo con 412 y mi copia se borra', async () => {
  const e = env();
  const { token } = await login(e);
  const e1 = (await (await put(e, token, P1, 3)).json()).etag;
  // Mientras R2 recibe mi subida, otro dispositivo escribe la misma ruta con el mismo If-Match.
  let otro;
  e.SYNC.onPut = async () => { otro = await put(e, token, P1, 9, { 'If-Match': e1 }); };
  const r = await put(e, token, P1, 4, { 'If-Match': e1 });
  assert.equal(otro.status, 200);
  assert.equal(r.status, 412);
  const ganador = (await otro.json()).etag;
  assert.equal((await get(e, token, P1)).headers.get('ETag'), ganador);
  // En R2 queda solo la clave del ganador: ni la mía ni la anterior (sin versiones).
  assert.equal(e.SYNC._m.size, 1);
  const n = e.DB._raw.prepare('SELECT COUNT(*) AS n FROM blobs').get().n;
  assert.equal(n, 1);
});

test('IF-NONE-MATCH *: crear solo si no existe; si otro lo creó antes, 412', async () => {
  const e = env();
  const { token } = await login(e);
  assert.equal((await put(e, token, P1, 3, { 'If-None-Match': '*' })).status, 200);
  const r = await put(e, token, P1, 4, { 'If-None-Match': '*' });
  assert.equal(r.status, 412);
  // Y en la carrera: el otro lo crea mientras mi subida está en R2.
  let otro;
  e.SYNC.onPut = async () => { otro = await put(e, token, P2, 9, { 'If-None-Match': '*' }); };
  const mio = await put(e, token, P2, 4, { 'If-None-Match': '*' });
  assert.equal(otro.status, 200);
  assert.equal(mio.status, 412);
});

test('sin X-Keep-Versions, sobrescribir borra la clave anterior; con él, quedan las N últimas', async () => {
  const e = env({ MAX_VERSIONS: '3', DATA_QUOTA_BYTES: '100000' });
  const { token } = await login(e);
  for (let i = 1; i <= 3; i++) await put(e, token, P1, i);
  assert.equal(e.SYNC._m.size, 1);
  for (let i = 1; i <= 6; i++) await put(e, token, P2, 10 + i, { 'X-Keep-Versions': '1' });
  const v = await (await worker.fetch(req('GET', '/v1/versions/' + P2, { token }), e)).json();
  assert.deepEqual(v.versions.map((x) => x.size), [15, 14, 13]);
  const old = await worker.fetch(req('GET', `/v1/versions/${P2}/${v.versions[2].id}`, { token }), e);
  assert.deepEqual(new Uint8Array(await old.arrayBuffer()), bytes(13, 13));
  assert.equal(e.SYNC._m.size, 1 + 1 + 3);
});

test('borrar: idempotente, y se lleva las versiones', async () => {
  const e = env({ DATA_QUOTA_BYTES: '100000' });
  const { token } = await login(e);
  await put(e, token, P1, 3, { 'X-Keep-Versions': '1' });
  await put(e, token, P1, 4, { 'X-Keep-Versions': '1' });
  assert.equal((await worker.fetch(req('DELETE', '/v1/o/' + P1, { token }), e)).status, 200);
  assert.equal((await worker.fetch(req('DELETE', '/v1/o/' + P1, { token }), e)).status, 200);
  assert.equal(e.SYNC._m.size, 0);
  assert.equal((await get(e, token, P1)).status, 404);
});

test('rutas: solo hashes opacos; nada de barras ni nombres en claro', async () => {
  const e = env();
  const { token } = await login(e);
  assert.equal((await put(e, token, 'books%2Fabc.json', 3)).status, 404);
  assert.equal((await put(e, token, 'corto', 3)).status, 404);
  const largo = await put(e, token, P1, 3, { 'X-Name': 'x'.repeat(3000) });
  assert.equal(largo.status, 400);
});

// ---- Cuotas y topes --------------------------------------------------------------------

test('CUOTA DE DATOS por usuario: lo que no cabe da 507 quota y no toca R2; las versiones cuentan', async () => {
  const e = env({ DATA_QUOTA_BYTES: '10' });
  const { token } = await login(e);
  assert.equal((await put(e, token, P1, 6, { 'X-Keep-Versions': '1' })).status, 200);
  const r = await put(e, token, P1, 5, { 'X-Keep-Versions': '1' });   // 6 + 5 > 10
  assert.equal(r.status, 507);
  assert.equal((await r.json()).error, 'quota');
  assert.equal(e.SYNC._m.size, 1);
  // Otro usuario tiene su propia cuota.
  const b = await login(e, 'BKRD-USER-BBBB');
  assert.equal((await put(e, b.token, P1, 6)).status, 200);
});

test('FICHEROS: apagados por defecto (opción B); con la cuota llena, los datos siguen', async () => {
  const off = env({ FILES_ENABLED: '0' });
  const s = await login(off);
  assert.equal(s.files, false);
  const r = await put(off, s.token, P1, 3, { 'X-Kind': 'file' });
  assert.equal(r.status, 403);
  assert.equal((await r.json()).error, 'files_disabled');

  const e = env({ FILE_QUOTA_BYTES: '10' });
  const { token } = await login(e);
  assert.equal((await put(e, token, P1, 8, { 'X-Kind': 'file' })).status, 200);
  const lleno = await put(e, token, P2, 8, { 'X-Kind': 'file' });
  assert.equal(lleno.status, 507);
  assert.equal((await lleno.json()).error, 'quota');
  assert.equal((await put(e, token, 'c'.repeat(43), 8)).status, 200);   // un dato sí entra
  const st = await (await worker.fetch(req('GET', '/v1/status', { token }), e)).json();
  assert.deepEqual(st.used, { data: 8, versions: 0, files: 8 });
  assert.deepEqual(st.quota, { data: 1000, files: 10 });
});

test('TOPE GLOBAL de almacenamiento: 507 capacity aunque el usuario tenga cuota', async () => {
  const e = env({ CAP_STORAGE_BYTES: '10' });
  const a = await login(e, 'BKRD-USER-AAAA');
  const b = await login(e, 'BKRD-USER-BBBB');
  assert.equal((await put(e, a.token, P1, 6)).status, 200);
  const r = await put(e, b.token, P1, 6);
  assert.equal(r.status, 507);
  assert.equal((await r.json()).error, 'capacity');
  assert.equal((await usage(e)).refused, 1);
});

test('TOPES DE OPERACIONES del mes: escrituras (A) y lecturas (B)', async () => {
  const e = env({ CAP_CLASS_A: '2', CAP_CLASS_B: '1' });
  const { token } = await login(e);
  assert.equal((await put(e, token, P1, 1)).status, 200);
  assert.equal((await put(e, token, P1, 2)).status, 200);
  assert.equal((await put(e, token, P1, 3)).status, 507);
  assert.equal((await get(e, token, P1)).status, 200);
  assert.equal((await get(e, token, P1)).status, 503);
  // Lo que no existe no gasta lectura.
  assert.equal((await get(e, token, P2)).status, 404);
});

test('cuerpo: sin longitud 411; por encima de MAX_BYTES 413', async () => {
  const e = env();
  const { token } = await login(e);
  assert.equal((await put(e, token, P1, 4001)).status, 413);
  const sin = await worker.fetch(new Request('https://sync.test/v1/o/' + P1, {
    method: 'PUT', headers: { Origin: ORIGIN, Authorization: 'Bearer ' + token },
  }), e);
  assert.equal(sin.status, 411);
});

test('límite de escrituras por usuario y minuto', async () => {
  const vistos = [];
  const e = env({ WRITES: { limit: async ({ key }) => { vistos.push(key); return { success: false }; } } });
  const { token } = await login(e);
  assert.equal((await put(e, token, P1, 3)).status, 429);
  assert.match(vistos[0], /^[0-9a-f]{64}$/);   // por usuario (hash), no por IP
  assert.equal(e.SYNC._ops.put, 0);
});

// ---- Subida por partes (F4) -----------------------------------------------------------

async function mp(e, token, path, sizes, { total, name = 'n' } = {}) {
  const start = await worker.fetch(req('POST', '/v1/mp/' + path, { token, headers: { 'X-Total-Size': String(total ?? sizes.reduce((a, b) => a + b, 0)) } }), e);
  if (start.status !== 200) return { start };
  const { uploadId } = await start.json();
  const parts = [];
  for (let i = 0; i < sizes.length; i++) {
    const r = await worker.fetch(req('PUT', `/v1/mp/${path}/${uploadId}/${i + 1}`, { token, body: bytes(sizes[i], i + 1) }), e);
    if (r.status !== 200) return { start, uploadId, part: r };
    parts.push({ partNumber: i + 1, etag: (await r.json()).etag });
  }
  const done = await worker.fetch(req('POST', `/v1/mp/${path}/${uploadId}/complete`, { token, body: JSON.stringify({ parts, name }) }), e);
  return { start, uploadId, done };
}

test('POR PARTES: el fichero entero se lee como uno, con su nombre; cuenta contra la cuota de ficheros', async () => {
  const e = env();
  const { token } = await login(e);
  const r = await mp(e, token, P1, [3, 3, 2], { name: 'libro-cifrado' });
  assert.equal(r.done.status, 200);
  const { etag, size } = await r.done.json();
  assert.equal(size, 8);
  const g = await get(e, token, P1);
  assert.equal(g.headers.get('ETag'), etag);
  assert.equal(g.headers.get('X-Name'), 'libro-cifrado');
  assert.deepEqual([...new Uint8Array(await g.arrayBuffer())], [1, 1, 1, 2, 2, 2, 3, 3]);
  const st = await (await worker.fetch(req('GET', '/v1/status', { token }), e)).json();
  assert.equal(st.used.files, 8);
  assert.equal(e.SYNC._ops.list, 0);
});

test('POR PARTES: la cuota se reserva al empezar; no se puede subir más de lo declarado', async () => {
  const e = env({ FILE_QUOTA_BYTES: '10' });
  const { token } = await login(e);
  const lleno = await mp(e, token, P1, [6, 6]);                        // 12 > 10
  assert.equal(lleno.start.status, 507);
  assert.equal((await lleno.start.json()).error, 'quota');
  const tramposo = await mp(e, token, P2, [4, 4], { total: 5 });       // declara 5, manda 8
  assert.equal(tramposo.part.status, 413);
});

test('POR PARTES: abandonar libera la cuota y la purga limpia lo que nadie terminó', async () => {
  const e = env({ FILE_QUOTA_BYTES: '10' });
  const { token } = await login(e);
  const s1 = await worker.fetch(req('POST', '/v1/mp/' + P1, { token, headers: { 'X-Total-Size': '8' } }), e);
  const { uploadId } = await s1.json();
  assert.equal((await mp(e, token, P2, [4])).start.status, 507);       // 8 reservados + 4 > 10
  assert.equal((await worker.fetch(req('DELETE', `/v1/mp/${P1}/${uploadId}`, { token }), e)).status, 200);
  assert.equal((await mp(e, token, P2, [4])).done.status, 200);
  assert.equal(e.SYNC._uploads.size, 0);

  await worker.fetch(req('POST', '/v1/mp/' + P1, { token, headers: { 'X-Total-Size': '3' } }), e);
  assert.equal(e.SYNC._uploads.size, 1);
  const p = await purge(e, Date.now() + 2 * 86400000);
  assert.equal(p.pending, 1);
  assert.equal(e.SYNC._uploads.size, 0);
});

test('POR PARTES: sin ficheros en el plan o en solo lectura, no se empieza', async () => {
  const off = env({ FILES_ENABLED: '0' });
  const s = await login(off);
  assert.equal((await mp(off, s.token, P1, [3])).start.status, 403);
  const e = env();
  const { token } = await login(e);
  e.DB._raw.prepare('UPDATE tokens SET read_only = 1').run();
  assert.equal((await mp(e, token, P1, [3])).start.status, 403);
});

// ---- Suscripción caducada --------------------------------------------------------------

test('CADUCA LA SUSCRIPCIÓN: solo lectura durante GRACE_DAYS, después 403 y la purga lo borra', async () => {
  const e = env({ ALLOW_MOCK_LICENSES: '', POLAR_ORG_ID: 'org_1', SYNC_BENEFIT_IDS: 'b' });
  let estado = 'granted';
  globalThis.fetch = async () => new Response(JSON.stringify({ status: estado, benefit_id: 'b' }));
  const { token } = await login(e, 'KEY-REAL');
  await put(e, token, P1, 5);

  estado = 'revoked';
  const ro = await login(e, 'KEY-REAL');
  assert.equal(ro.status, 200);
  assert.equal(ro.readOnly, true);
  assert.ok(ro.purgeAt > Date.now() + 29 * 86400000);
  assert.equal((await get(e, ro.token, P1)).status, 200);              // leer y exportar, sí
  const w = await put(e, ro.token, P1, 6);
  assert.equal(w.status, 403);
  assert.equal((await w.json()).error, 'read_only');
  assert.equal((await worker.fetch(req('DELETE', '/v1/o/' + P1, { token: ro.token }), e)).status, 403);

  // Pasados los días de gracia, ni token ni datos.
  e.DB._raw.prepare('UPDATE users SET lapsed_at = ?').run(Date.now() - 31 * 86400000);
  assert.equal((await login(e, 'KEY-REAL')).status, 403);
  const p = await purge(e);
  assert.equal(p.users, 1);
  assert.equal(e.SYNC._m.size, 0);
  assert.equal(e.DB._raw.prepare('SELECT COUNT(*) AS n FROM objects').get().n, 0);

  // Renovar dentro de plazo devuelve la escritura.
  estado = 'granted';
  const back = await login(e, 'KEY-REAL');
  assert.equal(back.readOnly, false);
});

// ---- Mantenimiento ---------------------------------------------------------------------

test('purga: tokens caducados, versiones viejas y subidas que nunca terminaron', async () => {
  const e = env({ DATA_QUOTA_BYTES: '100000' });
  const { token } = await login(e);
  await put(e, token, P1, 3, { 'X-Keep-Versions': '1' });
  await put(e, token, P1, 4, { 'X-Keep-Versions': '1' });
  e.DB._raw.prepare(`INSERT INTO blobs (key, user, path, size, kind, state, created_at) VALUES ('u/x/y/z', 'x', 'y', 9, 'file', 'pending', 0)`).run();
  const later = Date.now() + 31 * 86400000;
  const p = await purge(e, later);
  assert.deepEqual(p, { tokens: 1, mcpTokens: 0, mcpChanges: 0, mcpUploads: 0, pairCodes: 0, oauthRequests: 0, wipes: 0, users: 0, versions: 1, pending: 1 });
  assert.equal(e.SYNC._m.size, 1);   // queda la versión actual
});

test('empezar de cero: /v1/all borra todo lo del usuario y nada de otros', async () => {
  const e = env();
  const a = await login(e, 'BKRD-USER-AAAA');
  const b = await login(e, 'BKRD-USER-BBBB');
  await put(e, a.token, P1, 3);
  await put(e, b.token, P1, 3);
  // Sin probar la clave no se borra nada (ver pair.test.mjs); con el pid de un fichero suyo, sí.
  assert.equal((await worker.fetch(req('DELETE', '/v1/all', { token: a.token }), e)).status, 403);
  assert.equal((await get(e, a.token, P1)).status, 200);
  assert.equal((await worker.fetch(req('DELETE', '/v1/all', { token: a.token, body: JSON.stringify({ pid: P1 }) }), e)).status, 200);
  assert.equal((await get(e, a.token, P1)).status, 404);
  assert.equal((await get(e, b.token, P1)).status, 200);
});

test('/v1/usage: solo con el token, y en % de lo gratis', async () => {
  const e = env();
  const { token } = await login(e);
  await put(e, token, P1, 5);
  assert.equal((await worker.fetch(new Request('https://sync.test/v1/usage'), e)).status, 403);
  const u = await (await worker.fetch(new Request('https://sync.test/v1/usage', { headers: { Authorization: 'Bearer secreto' } }), e)).json();
  assert.equal(u.users.active, 1);
  assert.equal(u.storage.bytes, 5);
  assert.equal(u.classA.ops, 1);
});

test('aviso al 80 % del tope propio: /v1/usage y el cron', async () => {
  const cron = async (e) => {
    const orig = [console.log, console.error];
    const out = [];
    console.log = (x) => out.push(['log', JSON.parse(x)]);
    console.error = (x) => out.push(['error', JSON.parse(x)]);
    let p;
    try { await worker.scheduled({}, e, { waitUntil: (x) => { p = x; } }); await p; } finally { [console.log, console.error] = orig; }
    return out;
  };
  const e = env({ CAP_STORAGE_BYTES: '10' });
  const { token } = await login(e);
  await put(e, token, P1, 7);
  assert.equal((await usage(e)).alert, false);
  assert.equal((await cron(e))[0][0], 'log');
  await put(e, token, P2, 1);
  const u = await usage(e);
  assert.deepEqual([u.alert, u.storage.pctOfCap], [true, 80]);
  const [[nivel, linea]] = await cron(e);
  assert.deepEqual([nivel, linea.alert], ['error', true]);
});

test('D1 caído: 503, nunca R2 a ciegas', async () => {
  const e = env();
  const { token } = await login(e);
  e.DB = { prepare() { throw new Error('D1 down'); } };
  assert.equal((await put(e, token, P1, 3)).status, 503);
  assert.equal(e.SYNC._ops.put, 0);
});

test('CORS: preflight con las cabeceras del protocolo, y ETag/X-Name visibles para el JS', async () => {
  const e = env();
  const r = await worker.fetch(new Request('https://sync.test/v1/o/' + P1, { method: 'OPTIONS', headers: { Origin: ORIGIN } }), e);
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  for (const h of ['Authorization', 'If-Match', 'X-Name', 'X-Kind', 'X-Keep-Versions']) {
    assert.ok(r.headers.get('Access-Control-Allow-Headers').includes(h), h);
  }
  assert.match(r.headers.get('Access-Control-Expose-Headers'), /ETag.*X-Name/);
  const otro = await worker.fetch(new Request('https://sync.test/v1/sync-token', { method: 'POST', body: '{}', headers: { Origin: 'https://evil.test' } }), e);
  assert.equal(otro.status, 403);
});
