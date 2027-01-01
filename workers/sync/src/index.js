// MON4 · bookreader-sync — el sync gestionado de la suscripción (ADR-056).
//
//   app ──cifra (F2)──▶ PUT /v1/o/<ruta> ──▶ R2 (bytes ilegibles) + índice en D1
//   app ◀── GET /v1/o/<ruta> ◀── R2                …y descifra con su clave
//
// Es el patrón de `share` (ADR-053) en un Worker propio, para que un sync lleno no tumbe los
// enlaces ni al revés, y cada gasto se vea por su lado (`npm run sync:usage`).
//
// IDENTIDAD: la licencia, sin cuentas. POST /v1/sync-token valida la key contra Polar AQUÍ
// (server-side) y devuelve un token `br-sync-…`. El espacio del usuario es el hash de su key.
// Cuando la suscripción caduca, los tokens nuevos salen de SOLO LECTURA durante GRACE_DAYS
// (para leer y exportar) y después la purga lo borra todo.
//
// ESCRITURAS: R2 nunca se sobrescribe. Cada PUT va a una clave nueva (`u/<user>/<ruta>/<id>`)
// y después se mueve el puntero en D1 con un UPDATE condicionado al etag que se leyó. Así:
//   - el If-Match es atómico (lo resuelve D1, no una relectura de cliente como en Drive), y
//     quien pierde recibe un 412 y su clave nueva se borra (borrar en R2 es gratis);
//   - quien lee nunca ve un objeto a medio escribir: el puntero solo cambia con la clave entera;
//   - las versiones salen gratis: la clave anterior se queda como 'version' en vez de borrarse
//     (solo si el cliente lo pide, X-Keep-Versions: 1) y se guardan las MAX_VERSIONS últimas.
//
// COSTE: lo de `share`, con una diferencia que decide ADR-056 (opción A/B). Los topes GLOBALES
// (CAP_*) vienen al 80 % de lo gratis de R2, igual que `share`: con ellos esto no cobra nunca
// (opción B). Subirlos en wrangler.jsonc es la opción A: pagar R2 pasado lo gratis con el dinero
// de los suscriptores, y dejar que manden las cuotas POR USUARIO. Sin tocar nada, no se paga.
//
// - Nunca se lista R2: el listado y las cuotas salen de D1.
// - Cuotas por usuario: DATA_QUOTA_BYTES para datos (y sus versiones), FILE_QUOTA_BYTES para
//   ficheros de libro. Al tope de ficheros, los datos siguen; los libros dejan de subir (507).
// - Privacidad: no se registran rutas, nombres, contenidos ni IP. El servidor guarda bytes
//   cifrados con una clave que nunca le llega. Al atender una petición NO se usa console.*: cada
//   línea llevaría la URL pegada. Lo que se registra y cómo, en registro.js.

import { oauthRoute, requestInfo, answerRequest, purgeRequests, resourceMetadataUrl, CODE_TTL_MS } from './oauth.js';
import { mcpRoute, createTokenRoute, listTokensRoute, revokeTokenRoute, listChangesRoute, getUndoRoute, markUndoneRoute, purgeChanges } from './mcp.js';
import { UPLOAD_RE, uploadRoute, purgeUploads } from './upload.js';
import { publishRoute, PUBLIC_ORIGIN } from './publish.js';
import { serveProfile, unpublishHosted } from './profiles.js';
import { anotar, registrar, registro } from './registro.js';
import { PAIR_ID_RE, createPairRoute, pairStatusRoute, cancelPairRoute, claimPairRoute, keyOwnerRoute, provesKey, purgePairs } from './pair.js';

export { registro };   // punto de entrada interno: escribe la línea de registro (registro.js)

const DAY = 24 * 60 * 60 * 1000;
const PATH_RE = /^[A-Za-z0-9_-]{16,64}$/;
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const NAME_MAX = 2048;
const TOKEN_PREFIX = 'br-sync-';
const ALERT_PCT = 80;   // aviso al 80 % de cualquiera de los topes CAP_*
const FREE = { storage: 10 * 1024 ** 3, classA: 1000000, classB: 10000000 };

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const randomId = () => b64url(crypto.getRandomValues(new Uint8Array(16)));
export async function sha256Hex(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const monthOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);
const blobKey = (user, path, id) => `u/${user}/${path}/${id}`;
const idOfKey = (key) => key.slice(key.lastIndexOf('/') + 1);

export function config(env) {
  const n = (v, d) => (v === undefined || v === '' ? d : Number(v));
  return {
    storage: n(env.CAP_STORAGE_BYTES, 8 * 1024 ** 3),
    classA: n(env.CAP_CLASS_A, 800000),
    classB: n(env.CAP_CLASS_B, 8000000),
    maxBytes: n(env.MAX_BYTES, 100 * 1024 * 1024),
    dataQuota: n(env.DATA_QUOTA_BYTES, 256 * 1024 * 1024),
    fileQuota: n(env.FILE_QUOTA_BYTES, 2 * 1024 ** 3),
    filesEnabled: String(env.FILES_ENABLED || '0') === '1',
    maxVersions: n(env.MAX_VERSIONS, 10),
    versionDays: n(env.VERSION_DAYS, 30),
    graceDays: n(env.GRACE_DAYS, 30),
    wipeDelayDays: n(env.WIPE_DELAY_DAYS, 7),
    tokenHours: n(env.TOKEN_HOURS, 24),
  };
}

export function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const h = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match, If-None-Match, X-Name, X-Kind, X-Keep-Versions, X-Total-Size, Range',
    'Access-Control-Expose-Headers': 'ETag, X-Name, X-Size, Content-Range, Accept-Ranges',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

const json = (obj, status, cors = {}) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors },
});

// ---- Gasto global (lo mismo que `share`) -------------------------------------------------

// Cuenta `n` operaciones de la clase dada si caben en el tope del mes (todas o ninguna). Atómico.
// Varias a la vez para no pagar una escritura en D1 por cada lectura de un lote (los bloques
// del índice de la biblioteca, IA10).
export async function spend(env, cls, now = Date.now(), n = 1) {
  const col = cls === 'a' ? 'class_a' : 'class_b';
  const cap = cls === 'a' ? config(env).classA : config(env).classB;
  const row = await env.DB.prepare(
    `INSERT INTO usage (month, ${col}) VALUES (?, ?)
     ON CONFLICT(month) DO UPDATE SET ${col} = ${col} + ? WHERE ${col} + ? <= ?
     RETURNING ${col} AS n`,
  ).bind(monthOf(now), n, n, n, cap).first();
  return !!row;
}

export async function refused(env, now = Date.now()) {
  try {
    await env.DB.prepare(
      `INSERT INTO usage (month, refused) VALUES (?, 1) ON CONFLICT(month) DO UPDATE SET refused = refused + 1`,
    ).bind(monthOf(now)).run();
  } catch { /* contar un rechazo nunca debe romper la respuesta */ }
}

// ---- Licencias -----------------------------------------------------------------------------

// El id del usuario: hash de la key (con sal opcional, USER_SALT; se fija UNA vez: cambiarla
// deja huérfanos los datos de todos).
export async function userIdOf(env, licenseKey) {
  return sha256Hex('bookreader-sync:' + (env.USER_SALT || '') + licenseKey);
}

// Valida la licencia contra Polar. Devuelve 'granted' | 'lapsed' | 'not_subscribed' | 'invalid'.
//   - 'lapsed': la key existe pero ya no da derecho (suscripción cancelada o caducada).
//   - 'not_subscribed': key válida de un producto sin sync (el pago único de Pro, p. ej.).
// Modo simulado SOLO con ALLOW_MOCK_LICENSES=1 (dev y tests): las keys BKRD-… valen como en
// license.js, -REVOKED caduca y -NOSUB es un Pro sin suscripción.
// TEST_LICENSES (secret, keys exactas separadas por comas): cuentas de prueba en producción
// antes de Polar. Solo esas (sin distinguir mayúsculas, como license.js); cualquier otra key
// sigue el camino normal.
export async function checkLicense(env, key, fetchImpl = fetch) {
  const testKeys = String(env.TEST_LICENSES || '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  if (testKeys.includes(key.toUpperCase())) return 'granted';
  if (String(env.ALLOW_MOCK_LICENSES || '') === '1' && /^BKRD-[A-Z0-9-]{4,}$/i.test(key)) {
    if (/-REVOKED$/i.test(key)) return 'lapsed';
    if (/-NOSUB$/i.test(key)) return 'not_subscribed';
    return 'granted';
  }
  // Cada app de Raiatech tiene su licencia (Areté Plus va aparte, en la misma organización de
  // Polar): sin la lista de benefits de BookReader no se sabe de qué app es una key, así que con
  // Polar a medio configurar no se acepta ninguna.
  const benefits = String(env.SYNC_BENEFIT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!env.POLAR_ORG_ID || !benefits.length) {
    const e = new Error('not_configured');
    e.status = 503;
    throw e;
  }
  const base = String(env.POLAR_SANDBOX || '') === '1' ? 'https://sandbox-api.polar.sh' : 'https://api.polar.sh';
  const res = await fetchImpl(`${base}/v1/customer-portal/license-keys/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, organization_id: env.POLAR_ORG_ID }),
  });
  if (res.status === 404 || res.status === 422) return 'invalid';
  if (!res.ok) {
    const e = new Error('polar_' + res.status);
    e.status = 502;
    throw e;
  }
  const lk = await res.json();
  if (!benefits.includes(lk.benefit_id)) return 'not_subscribed';
  if (lk.status !== 'granted') return 'lapsed';
  if (lk.expires_at && Date.parse(lk.expires_at) < Date.now()) return 'lapsed';
  return 'granted';
}

// ---- Lista de espera de Plus (ADR-061) ------------------------------------------------------

// Pública (sin token): la llama el formulario de la landing. Solo desde los orígenes de la app,
// con tope por IP y un campo trampa para bots. Siempre contesta lo mismo, esté o no ya apuntado,
// para que no sirva para averiguar si un email está en la lista.
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const WANTS = new Set(['claude', 'sync', 'ai']);

async function joinWaitlist(request, env, cors, now = Date.now()) {
  if (!cors['Access-Control-Allow-Origin']) return json({ error: 'origin' }, 403, cors);
  if (env.WAITLIST) {
    const ip = request.headers.get('CF-Connecting-IP') || 'anon';
    const { success } = await env.WAITLIST.limit({ key: ip });
    if (!success) return json({ error: 'rate_limited' }, 429, cors);
  }
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, 400, cors); }
  if (body?.website) return json({ ok: true }, 200, cors);   // campo trampa: solo lo rellena un bot
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL_RE.test(email)) return json({ error: 'email' }, 400, cors);
  const lang = body?.lang === 'es' ? 'es' : 'en';
  // Qué quiere más de Plus (opcional, un clic en la landing): la señal de demanda del lanzamiento.
  const want = WANTS.has(body?.want) ? body.want : null;
  await env.DB.prepare('INSERT INTO waitlist (email, lang, created_at, want) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING')
    .bind(email, lang, now, want).run();
  return json({ ok: true }, 200, cors);
}

// ---- ¿Algún agente puede leer el texto de los libros? (BR-53) --------------------------------

// Un token vivo con permiso `text`, o una conexión OAuth ya aprobada con él que aún no ha canjeado
// su código. Es una condición de SQL y no una consulta aparte para que quien borra o escribe el
// texto la compruebe en la misma operación: entre preguntar y actuar se puede crear o retirar uno.
const TEXT_AGENT = `(EXISTS (SELECT 1 FROM mcp_tokens WHERE user = ? AND expires_at > ? AND (',' || scopes || ',') LIKE '%,text,%')
  OR EXISTS (SELECT 1 FROM oauth_requests WHERE user = ? AND approved_at > ? AND (',' || granted || ',') LIKE '%,text,%'))`;
const textAgentArgs = (user, now) => [user, now, user, now - CODE_TTL_MS];

async function hasTextAgent(env, user, now = Date.now()) {
  return !!(await env.DB.prepare(`SELECT ${TEXT_AGENT} AS x`).bind(...textAgentArgs(user, now)).first()).x;
}

// Desengancha de una vez los objetos de `pids` si se cumple `cond` (en la misma transacción) y
// borra sus bytes. Las claves pasan a 'pending' antes de tocar R2: si la petición se corta ahí,
// nadie las ve ya y la purga diaria las borra. Una subida a medias no se toca. `check` es otra
// consulta de esa transacción: devuelve su primera fila, para saber por qué no se borró nada.
export async function dropObjects(env, user, pids, { cond, args, check }) {
  const mine = `user = ? AND kind = 'data' AND path IN (SELECT value FROM json_each(?)) AND ${cond}`;
  const all = [user, JSON.stringify(pids), ...args];
  const [, gone, checked] = await env.DB.batch([
    env.DB.prepare(`UPDATE blobs SET state = 'pending' WHERE key IN (SELECT key FROM objects WHERE ${mine})`).bind(...all),
    env.DB.prepare(`DELETE FROM objects WHERE ${mine} RETURNING key`).bind(...all),
    check,
  ]);
  const dead = gone.results.map((r) => r.key);
  for (let i = 0; i < dead.length; i += 1000) await env.SYNC.delete(dead.slice(i, i + 1000));   // tope de R2 por llamada
  if (dead.length) await env.DB.prepare('DELETE FROM blobs WHERE key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(dead)).run();
  return checked.results[0];
}

// POST /v1/agent-text/drop { paths }: la app pide quitar el texto y el índice que solo leen los
// agentes. Aquí las rutas son opacas y no se sabe cuáles son; lo que sí se sabe es si queda algún
// agente que los lea, y entonces no se borra nada (409).
const DROP_MAX = 1000;
async function dropAgentText(request, env, cors, who, now = Date.now()) {
  if (who.readOnly) return json({ error: 'read_only' }, 403, cors);
  let body;
  try { body = await request.json(); } catch { body = null; }
  const paths = body?.paths;
  if (!Array.isArray(paths) || paths.length > DROP_MAX || !paths.every((p) => typeof p === 'string' && PATH_RE.test(p))) {
    return json({ error: 'bad_request' }, 400, cors);
  }
  const args = textAgentArgs(who.user, now);
  const { x } = await dropObjects(env, who.user, paths, {
    cond: `NOT ${TEXT_AGENT}`, args, check: env.DB.prepare(`SELECT ${TEXT_AGENT} AS x`).bind(...args),
  });
  return x ? json({ error: 'text_agent' }, 409, cors) : json({ ok: true }, 200, cors);
}

async function issueToken(request, env, cors, now = Date.now()) {
  // Desde un navegador, solo los orígenes de la app: otra web no puede usar una licencia
  // aunque la tenga. Sin `Origin` no es un navegador sino un programa del usuario (el MCP de
  // BookReader, en mcp/), que ya necesita la licencia y la clave: falsificar la cabecera le
  // costaría lo mismo, así que pedirla no protegería nada.
  if (request.headers.has('Origin') && !cors['Access-Control-Allow-Origin']) return json({ error: 'origin' }, 403, cors);
  if (env.TOKENS) {
    const ip = request.headers.get('CF-Connecting-IP') || 'anon';
    const { success } = await env.TOKENS.limit({ key: ip });
    if (!success) return json({ error: 'rate_limited' }, 429, cors);
  }
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, 400, cors); }
  const key = typeof body?.license === 'string' ? body.license.trim() : '';
  if (!key || key.length > 200) return json({ error: 'bad_request' }, 400, cors);

  let verdict;
  try { verdict = await checkLicense(env, key); }
  catch (e) { return json({ error: e.message }, e.status || 502, cors); }

  const c = config(env);
  const user = await userIdOf(env, key);
  const existing = await env.DB.prepare('SELECT lapsed_at FROM users WHERE id = ?').bind(user).first();
  let readOnly = false;
  let lapsedAt = null;
  if (verdict === 'granted') {
    await env.DB.prepare(
      `INSERT INTO users (id, created_at) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET lapsed_at = NULL`,
    ).bind(user, now).run();
  } else {
    // Sin derecho a escribir. Si ya tenía datos, se le deja leerlos y exportarlos un tiempo.
    if (!existing) return json({ error: verdict === 'lapsed' ? 'lapsed' : verdict }, 403, cors);
    lapsedAt = existing.lapsed_at || now;
    if (!existing.lapsed_at) await env.DB.prepare('UPDATE users SET lapsed_at = ? WHERE id = ?').bind(lapsedAt, user).run();
    if (now - lapsedAt >= c.graceDays * DAY) return json({ error: 'lapsed' }, 403, cors);
    readOnly = true;
  }
  const token = TOKEN_PREFIX + randomId() + randomId();
  const expiresAt = now + c.tokenHours * 60 * 60 * 1000;
  await env.DB.prepare('INSERT INTO tokens (hash, user, expires_at, read_only) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(token), user, expiresAt, readOnly ? 1 : 0).run();
  // ¿Algún agente puede leer el texto de los libros? Entonces los dispositivos lo suben al sync
  // (bookreader/text/<id>.json, app/js/sync/book-text.js); si no, no gastan espacio en ello.
  const bookText = await hasTextAgent(env, user, now);
  return json({
    token, expiresAt, readOnly, files: c.filesEnabled, bookText,
    lapsedAt, purgeAt: lapsedAt ? lapsedAt + c.graceDays * DAY : null,
  }, 200, cors);
}

async function authenticate(request, env, now = Date.now()) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const row = await env.DB.prepare('SELECT user, expires_at, read_only FROM tokens WHERE hash = ?')
    .bind(await sha256Hex(token)).first();
  if (!row || row.expires_at <= now) return null;
  return { user: row.user, readOnly: !!row.read_only };
}

// ---- Cuotas --------------------------------------------------------------------------------

// Reserva `size` bytes para una clave nueva SOLO si cabe en la cuota del usuario (de su tipo)
// y bajo el tope global. Un INSERT condicionado: dos subidas a la vez no pueden pasarse las dos.
// Devuelve null si cabe, o el motivo ('quota' del usuario, 'capacity' del servicio).
async function reserve(env, { key, user, path, size, kind, uploadId = null }, now = Date.now()) {
  const c = config(env);
  const quota = kind === 'file' ? c.fileQuota : c.dataQuota;
  const row = await env.DB.prepare(
    `INSERT INTO blobs (key, user, path, size, kind, state, upload_id, created_at)
     SELECT ?, ?, ?, ?, ?, 'pending', ?, ?
     WHERE (SELECT COALESCE(SUM(size), 0) FROM blobs WHERE user = ? AND kind = ?) + ? <= ?
       AND (SELECT COALESCE(SUM(size), 0) FROM blobs) + ? <= ?
     RETURNING key`,
  ).bind(key, user, path, size, kind, uploadId, now, user, kind, size, quota, size, c.storage).first();
  if (row) return null;
  const mine = await env.DB.prepare('SELECT COALESCE(SUM(size), 0) AS n FROM blobs WHERE user = ? AND kind = ?').bind(user, kind).first();
  return mine.n + size > quota ? 'quota' : 'capacity';
}

async function dropBlob(env, key) {
  await env.SYNC.delete(key);
  await env.DB.prepare('DELETE FROM blobs WHERE key = ?').bind(key).run();
}

// ---- Objetos -------------------------------------------------------------------------------

function readMeta(request) {
  const name = request.headers.get('X-Name') || '';
  const kind = request.headers.get('X-Kind') === 'file' ? 'file' : 'data';
  const keepVersions = request.headers.get('X-Keep-Versions') === '1' && kind === 'data';
  // El etag que el cliente vio la última vez. Sin él, la escritura no es condicional (igual que
  // el proveedor de Drive con ifMatch undefined).
  const ifMatch = (request.headers.get('If-Match') || '').replace(/^"|"$/g, '') || null;
  // `If-None-Match: *` = crear solo si no existe. El motor lo manda cuando no conoce etag de la
  // ruta: dos dispositivos que crean el mismo fichero a la vez no se pisan, uno recibe 412.
  const mustCreate = !ifMatch && (request.headers.get('If-None-Match') || '').trim() === '*';
  return { name, kind, keepVersions, ifMatch, mustCreate };
}

// Mueve el puntero de `path` a la clave nueva, si el etag actual sigue siendo el esperado.
// Devuelve { ok, old } (old = fila anterior, o null). Las claves sobrantes las limpia quien llama.
// Con `agentText`, además solo si en ese momento queda algún agente que lea el texto.
async function commit(env, { user, path, name, key, etag, size, kind, ifMatch, mustCreate, agentText }, now = Date.now()) {
  const old = await env.DB.prepare('SELECT key, etag FROM objects WHERE user = ? AND path = ?').bind(user, path).first();
  if (ifMatch && old && old.etag !== ifMatch) return { ok: false, old };
  if (mustCreate && old) return { ok: false, old };
  const cond = agentText ? TEXT_AGENT : '1';
  const args = agentText ? textAgentArgs(user, now) : [];
  let row;
  if (old) {
    // CAS sobre lo que se acaba de leer: si otro escribió entre medias, no se toca.
    row = await env.DB.prepare(
      `UPDATE objects SET key = ?, etag = ?, size = ?, name = ?, kind = ?, updated_at = ?
       WHERE user = ? AND path = ? AND etag = ? AND ${cond} RETURNING key`,
    ).bind(key, etag, size, name, kind, now, user, path, old.etag, ...args).first();
  } else {
    row = await env.DB.prepare(
      `INSERT INTO objects (user, path, name, key, etag, size, kind, updated_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${cond} ON CONFLICT(user, path) DO NOTHING RETURNING key`,
    ).bind(user, path, name, key, etag, size, kind, now, ...args).first();
  }
  if (!row) return { ok: false, old };
  await env.DB.prepare(`UPDATE blobs SET state = 'live', upload_id = NULL WHERE key = ?`).bind(key).run();
  return { ok: true, old };
}

// Tras un commit: la clave anterior pasa a versión (si se pidió) o se borra. Las versiones de
// más se borran también. Borrar en R2 es gratis.
async function retire(env, { user, path, old, keepVersions }) {
  if (!old) return;
  if (!keepVersions) { await dropBlob(env, old.key); return; }
  await env.DB.prepare(`UPDATE blobs SET state = 'version' WHERE key = ?`).bind(old.key).run();
  const { results = [] } = await env.DB.prepare(
    `SELECT key FROM blobs WHERE user = ? AND path = ? AND state = 'version' ORDER BY created_at DESC LIMIT -1 OFFSET ?`,
  ).bind(user, path, config(env).maxVersions).all();
  for (const r of results) await dropBlob(env, r.key);
}

async function putObject(path, request, env, cors, who, now = Date.now()) {
  if (who.readOnly) return json({ error: 'read_only' }, 403, cors);
  const c = config(env);
  const meta = readMeta(request);
  if (meta.name.length > NAME_MAX) return json({ error: 'bad_request' }, 400, cors);
  if (meta.kind === 'file' && !c.filesEnabled) return json({ error: 'files_disabled' }, 403, cors);
  const len = Number(request.headers.get('Content-Length') || 0);
  if (!len) return json({ error: 'length_required' }, 411, cors);
  if (len > c.maxBytes) return json({ error: 'too_large', max: c.maxBytes }, 413, cors);
  if (env.WRITES) {
    const { success } = await env.WRITES.limit({ key: who.user });
    if (!success) return json({ error: 'rate_limited' }, 429, cors);
  }
  // `?agentText=1`: es texto o índice para agentes (la ruta va cifrada y no lo dice). En la URL y no
  // en una cabecera: un Worker anterior la ignora, y una cabecera que no conoce la cortaría el CORS.
  const agentText = new URL(request.url).searchParams.get('agentText') === '1';
  if (agentText && !(await hasTextAgent(env, who.user, now))) return json({ error: 'no_text_agent' }, 409, cors);
  // Antes de gastar nada: un If-Match que ya no coincide es un 412 sin tocar R2.
  if (meta.ifMatch || meta.mustCreate) {
    const cur = await env.DB.prepare('SELECT etag FROM objects WHERE user = ? AND path = ?').bind(who.user, path).first();
    if (cur && (meta.mustCreate || cur.etag !== meta.ifMatch)) return json({ error: 'precondition_failed', etag: cur.etag }, 412, cors);
  }
  const w = await writeBytes(env, { user: who.user, path, body: request.body, size: len, ...meta, agentText }, now);
  if (w.error === 'precondition_failed') {
    // El último agente se retiró mientras se subía: no es un conflicto que se arregle reintentando.
    if (agentText && !(await hasTextAgent(env, who.user))) return json({ error: 'no_text_agent' }, 409, cors);
    return json({ error: w.error, etag: w.current }, 412, cors);
  }
  if (w.error) return json({ error: w.error }, 507, cors);
  return json({ etag: w.etag, size: len }, 200, { ...cors, ETag: w.etag });
}

// La escritura de un objeto, sin HTTP: reserva la cuota, sube a una clave nueva, mueve el
// puntero con CAS y retira la clave anterior (como versión si se pide). La usan el PUT de los
// dispositivos y el MCP cuando un agente escribe (src/mcp.js). Devuelve { etag } o { error }
// ('quota' | 'capacity' | 'precondition_failed', con `current` = el etag que hay).
export async function writeBytes(env, { user, path, name, body, size, kind = 'data', ifMatch = null, mustCreate = false, keepVersions = false, agentText = false }, now = Date.now()) {
  const etag = randomId();
  const key = blobKey(user, path, etag);
  const why = await reserve(env, { key, user, path, size, kind }, now);
  if (why) { await refused(env, now); return { error: why }; }
  if (!(await spend(env, 'a', now))) {
    await env.DB.prepare('DELETE FROM blobs WHERE key = ?').bind(key).run();
    await refused(env, now);
    return { error: 'capacity' };
  }
  try {
    await env.SYNC.put(key, body, { httpMetadata: { contentType: 'application/octet-stream' } });
  } catch (e) {
    await env.DB.prepare('DELETE FROM blobs WHERE key = ?').bind(key).run();
    throw e;
  }
  // La hora del final: una subida larga no cuenta con un agente que ya caducó.
  const r = await commit(env, { user, path, name, key, etag, size, kind, ifMatch, mustCreate, agentText }, agentText ? Date.now() : now);
  if (!r.ok) {
    await dropBlob(env, key);
    return { error: 'precondition_failed', current: r.old && r.old.etag };
  }
  await retire(env, { user, path, old: r.old, keepVersions });
  return { etag };
}

// Como writeBytes, pero por partes y sin tener el objeto entero en memoria: `fill(part)` llama a
// `part(bytes)` con cada parte según la produce (todas del mismo tamaño salvo la última, como pide
// R2). Se reserva `size` (el tamaño final exacto) antes de nada. Si `fill` lanza, se aborta la
// subida, se libera la cuota y se relanza. La usa la subida de libros por MCP (src/upload.js).
// Devuelve { etag } o { error } como writeBytes.
export async function writeStreamed(env, { user, path, name, size, kind = 'file', mustCreate = false }, fill, now = Date.now()) {
  const etag = randomId();
  const key = blobKey(user, path, etag);
  const why = await reserve(env, { key, user, path, size, kind }, now);
  if (why) { await refused(env, now); return { error: why }; }
  let up = null;
  try {
    const parts = [];
    const part = async (bytes) => {
      if (!(await spend(env, 'a', now))) { await refused(env, now); throw Object.assign(new Error('capacity'), { capacity: true }); }
      if (!up) {
        up = await env.SYNC.createMultipartUpload(key, { httpMetadata: { contentType: 'application/octet-stream' } });
        await env.DB.prepare('UPDATE blobs SET upload_id = ? WHERE key = ?').bind(up.uploadId, key).run();
      }
      const p = await up.uploadPart(parts.length + 1, bytes);
      parts.push({ partNumber: p.partNumber, etag: p.etag });
    };
    await fill(part);
    if (!up) throw new Error('sin partes');
    if (!(await spend(env, 'a', now))) { await refused(env, now); throw Object.assign(new Error('capacity'), { capacity: true }); }
    await up.complete(parts);
  } catch (e) {
    if (up) { try { await up.abort(); } catch { /* ya no existía */ } }
    await env.DB.prepare('DELETE FROM blobs WHERE key = ?').bind(key).run();
    if (e.capacity) return { error: 'capacity' };
    throw e;
  }
  const r = await commit(env, { user, path, name, key, etag, size, kind, mustCreate }, now);
  if (!r.ok) {
    await dropBlob(env, key);
    return { error: 'precondition_failed', current: r.old && r.old.etag };
  }
  await retire(env, { user, path, old: r.old, keepVersions: false });
  return { etag };
}

// ---- Subida por partes (F4) ----------------------------------------------------------------
//
// Para los libros que no caben en un PUT (100 MB de cuerpo en Workers). Mismo modelo que un PUT:
// se reserva la cuota con el tamaño TOTAL antes de empezar, las partes van a una clave nueva y
// al completar se mueve el puntero. El identificador de la subida que ve el cliente es el etag
// que tendrá el fichero (aleatorio), no el uploadId de R2: ese se queda en D1.
//
//   POST   /v1/mp/<ruta>                      X-Total-Size  → { uploadId }
//   PUT    /v1/mp/<ruta>/<uploadId>/<n>       una parte     → { etag }
//   POST   /v1/mp/<ruta>/<uploadId>/complete  { parts, name } → { etag, size }
//   DELETE /v1/mp/<ruta>/<uploadId>         abandonar (libera la cuota)

async function mpStart(path, request, env, cors, who, now = Date.now()) {
  if (who.readOnly) return json({ error: 'read_only' }, 403, cors);
  const c = config(env);
  if (!c.filesEnabled) return json({ error: 'files_disabled' }, 403, cors);
  const total = Number(request.headers.get('X-Total-Size') || 0);
  if (!total) return json({ error: 'length_required' }, 411, cors);
  if (env.WRITES) {
    const { success } = await env.WRITES.limit({ key: who.user });
    if (!success) return json({ error: 'rate_limited' }, 429, cors);
  }
  const etag = randomId();
  const key = blobKey(who.user, path, etag);
  const why = await reserve(env, { key, user: who.user, path, size: total, kind: 'file' }, now);
  if (why) { await refused(env, now); return json({ error: why }, 507, cors); }
  if (!(await spend(env, 'a', now))) {
    await env.DB.prepare('DELETE FROM blobs WHERE key = ?').bind(key).run();
    await refused(env, now);
    return json({ error: 'capacity' }, 507, cors);
  }
  const up = await env.SYNC.createMultipartUpload(key, { httpMetadata: { contentType: 'application/octet-stream' } });
  await env.DB.prepare('UPDATE blobs SET upload_id = ? WHERE key = ?').bind(up.uploadId, key).run();
  return json({ uploadId: etag }, 200, cors);
}

async function pendingUpload(env, who, path, handle) {
  const key = blobKey(who.user, path, handle);
  const row = await env.DB.prepare(`SELECT key, size, received, upload_id FROM blobs WHERE key = ? AND user = ? AND state = 'pending' AND upload_id IS NOT NULL`)
    .bind(key, who.user).first();
  return row;
}

async function mpPart(path, handle, n, request, env, cors, who, now = Date.now()) {
  if (who.readOnly) return json({ error: 'read_only' }, 403, cors);
  const c = config(env);
  const row = await pendingUpload(env, who, path, handle);
  if (!row) return json({ error: 'not_found' }, 404, cors);
  const len = Number(request.headers.get('Content-Length') || 0);
  if (!len) return json({ error: 'length_required' }, 411, cors);
  if (len > c.maxBytes) return json({ error: 'too_large', max: c.maxBytes }, 413, cors);
  // Lo que llega no puede pasar de lo reservado: es lo que se contó contra la cuota.
  const ok = await env.DB.prepare('UPDATE blobs SET received = received + ? WHERE key = ? AND received + ? <= size RETURNING key')
    .bind(len, row.key, len).first();
  if (!ok) return json({ error: 'too_large' }, 413, cors);
  if (!(await spend(env, 'a', now))) {
    await env.DB.prepare('UPDATE blobs SET received = received - ? WHERE key = ?').bind(len, row.key).run();
    await refused(env, now);
    return json({ error: 'capacity' }, 507, cors);
  }
  const part = await env.SYNC.resumeMultipartUpload(row.key, row.upload_id).uploadPart(n, request.body);
  return json({ etag: part.etag, partNumber: part.partNumber }, 200, cors);
}

async function mpComplete(path, handle, request, env, cors, who, now = Date.now()) {
  if (who.readOnly) return json({ error: 'read_only' }, 403, cors);
  const row = await pendingUpload(env, who, path, handle);
  if (!row) return json({ error: 'not_found' }, 404, cors);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, 400, cors); }
  const parts = (Array.isArray(body?.parts) ? body.parts : [])
    .filter((p) => Number.isInteger(p?.partNumber) && typeof p?.etag === 'string')
    .sort((a, b) => a.partNumber - b.partNumber);
  const name = typeof body?.name === 'string' ? body.name : '';
  if (!parts.length || name.length > NAME_MAX) return json({ error: 'bad_request' }, 400, cors);
  if (!(await spend(env, 'a', now))) { await refused(env, now); return json({ error: 'capacity' }, 507, cors); }
  const obj = await env.SYNC.resumeMultipartUpload(row.key, row.upload_id).complete(parts);
  const size = obj.size ?? row.received;
  // El tamaño real (no el declarado) es el que queda en la cuota.
  await env.DB.prepare('UPDATE blobs SET size = ? WHERE key = ?').bind(size, row.key).run();
  const r = await commit(env, { user: who.user, path, name, key: row.key, etag: handle, size, kind: 'file' }, now);
  if (!r.ok) {
    await dropBlob(env, row.key);
    return json({ error: 'precondition_failed' }, 412, cors);
  }
  await retire(env, { user: who.user, path, old: r.old, keepVersions: false });
  return json({ etag: handle, size }, 200, cors);
}

async function mpAbort(path, handle, env, cors, who) {
  const row = await pendingUpload(env, who, path, handle);
  if (!row) return json({ ok: true }, 200, cors);
  try { await env.SYNC.resumeMultipartUpload(row.key, row.upload_id).abort(); } catch { /* ya no existía */ }
  await dropBlob(env, row.key);
  return json({ ok: true }, 200, cors);
}

async function getObject(path, env, cors, who, range = null) {
  // D1 primero: lo que no existe se contesta sin gastar una lectura de R2.
  const row = await env.DB.prepare('SELECT key, etag, name, size, updated_at FROM objects WHERE user = ? AND path = ?').bind(who.user, path).first();
  if (!row) return json({ error: 'not_found' }, 404, cors);
  return serveKey(env, row.key, cors, { ETag: row.etag, 'X-Name': row.name, 'X-Size': String(row.size) }, range);
}

// `Range: bytes=a-b` (uno solo, que es lo que pide el lector de PDF al abrir un libro mientras
// se descarga: ver app/js/sync/bookreader-provider.js · openRange). Lo que no se entiende se
// ignora y se sirve entero, como dice HTTP; un rango fuera del objeto es 416.
const RANGE_RE = /^bytes=(\d+)-(\d*)$/;

async function serveKey(env, key, cors, extra = {}, range = null) {
  if (!(await spend(env, 'b'))) { await refused(env); return json({ error: 'capacity' }, 503, cors); }
  const m = range ? RANGE_RE.exec(range.trim()) : null;
  if (m) {
    const head = await env.SYNC.head(key);
    if (!head) return json({ error: 'not_found' }, 404, cors);
    const start = Number(m[1]);
    const end = Math.min(m[2] === '' ? head.size - 1 : Number(m[2]), head.size - 1);
    if (!(start <= end) || start >= head.size) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${head.size}`, ...cors } });
    }
    const obj = await env.SYNC.get(key, { range: { offset: start, length: end - start + 1 } });
    if (!obj) return json({ error: 'not_found' }, 404, cors);
    return new Response(obj.body, {
      status: 206,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${head.size}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        ...extra,
        ...cors,
      },
    });
  }
  const obj = await env.SYNC.get(key);
  if (!obj) return json({ error: 'not_found' }, 404, cors);
  return new Response(obj.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(obj.size),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      ...extra,
      ...cors,
    },
  });
}

async function deleteObject(path, env, cors, who) {
  if (who.readOnly) return json({ error: 'read_only' }, 403, cors);
  const row = await env.DB.prepare('DELETE FROM objects WHERE user = ? AND path = ? RETURNING key').bind(who.user, path).first();
  if (!row) return json({ ok: true }, 200, cors);   // ya no estaba: idempotente
  // Con la ruta se van también sus versiones.
  const { results = [] } = await env.DB.prepare('SELECT key FROM blobs WHERE user = ? AND path = ?').bind(who.user, path).all();
  for (const r of results) await dropBlob(env, r.key);
  return json({ ok: true }, 200, cors);
}

// `bookText`: si algún agente puede leer el texto. Va aquí porque cada sync pide este listado: así
// todos los equipos se enteran de que se retiró (o se creó) uno sin otra petición.
async function listObjects(env, cors, who) {
  const [{ results = [] }, bookText] = await Promise.all([
    env.DB.prepare('SELECT path, name, etag, size, kind, updated_at AS updatedAt FROM objects WHERE user = ?').bind(who.user).all(),
    hasTextAgent(env, who.user),
  ]);
  return json({ items: results, bookText }, 200, cors);
}

async function metaOf(path, env, cors, who) {
  const row = await env.DB.prepare('SELECT etag, size, name, updated_at AS updatedAt FROM objects WHERE user = ? AND path = ?').bind(who.user, path).first();
  return row ? json(row, 200, cors) : json({ error: 'not_found' }, 404, cors);
}

async function listVersions(path, env, cors, who) {
  const { results = [] } = await env.DB.prepare(
    `SELECT key, size, created_at FROM blobs WHERE user = ? AND path = ? AND state = 'version' ORDER BY created_at DESC`,
  ).bind(who.user, path).all();
  return json({ versions: results.map((r) => ({ id: idOfKey(r.key), size: r.size, at: r.created_at })) }, 200, cors);
}

async function getVersion(path, id, env, cors, who) {
  const key = blobKey(who.user, path, id);
  const row = await env.DB.prepare(`SELECT key FROM blobs WHERE key = ? AND user = ? AND state = 'version'`).bind(key, who.user).first();
  if (!row) return json({ error: 'not_found' }, 404, cors);
  return serveKey(env, key, cors);
}

export async function status(env, who, now = Date.now()) {
  const c = config(env);
  const { results = [] } = await env.DB.prepare(
    `SELECT kind, state, COALESCE(SUM(size), 0) AS bytes, COUNT(*) AS n FROM blobs WHERE user = ? GROUP BY kind, state`,
  ).bind(who.user).all();
  const sum = (pred) => results.filter(pred).reduce((a, r) => a + r.bytes, 0);
  const u = await env.DB.prepare('SELECT lapsed_at, wipe_at FROM users WHERE id = ?').bind(who.user).first();
  const objects = await env.DB.prepare('SELECT COUNT(*) AS n FROM objects WHERE user = ?').bind(who.user).first();
  const lapsedAt = (u && u.lapsed_at) || null;
  return {
    readOnly: who.readOnly,
    files: c.filesEnabled,
    objects: objects.n,
    used: {
      data: sum((r) => r.kind === 'data' && r.state !== 'version'),
      versions: sum((r) => r.state === 'version'),
      files: sum((r) => r.kind === 'file'),
    },
    quota: { data: c.dataQuota, files: c.filesEnabled ? c.fileQuota : 0 },
    lapsedAt,
    purgeAt: lapsedAt ? lapsedAt + c.graceDays * DAY : null,
    // «Empezar de cero» pedido sin la clave: cuándo se vaciará el sync (null = nada pendiente).
    wipeAt: (u && u.wipe_at) || null,
    now,
  };
}

// DELETE /v1/all — empezar de cero. Borrar el sync entero pide PROBAR LA CLAVE (`pid`, la ruta
// del fichero de control, que solo sabe calcular quien la tiene): con la licencia sola se saca un
// token, y una licencia filtrada no debe bastar para vaciar el sync de nadie.
// Quien de verdad perdió la clave no puede probarla: su borrado se APUNTA y lo ejecuta la purga
// pasados WIPE_DELAY_DAYS. Mientras tanto, cualquier dispositivo con la clave lo ve en /v1/status
// y lo cancela (POST /v1/all/cancel con la prueba). Un espacio sin objetos se borra al momento.
async function wipeRoute(request, env, cors, who, now = Date.now()) {
  if (who.readOnly) return json({ error: 'read_only' }, 403, cors);
  let body = {};
  try { body = await request.json(); } catch { /* sin cuerpo: sin prueba */ }
  const objects = await env.DB.prepare('SELECT COUNT(*) AS n FROM objects WHERE user = ?').bind(who.user).first();
  if (objects.n === 0 || await provesKey(env, who.user, body?.pid)) {
    await wipeUser(env, who.user);
    return json({ ok: true, wiped: true }, 200, cors);
  }
  if (body?.schedule !== true) return json({ error: 'key_proof_required' }, 403, cors);
  const wipeAt = now + config(env).wipeDelayDays * DAY;
  const row = await env.DB.prepare('UPDATE users SET wipe_at = COALESCE(wipe_at, ?) WHERE id = ? RETURNING wipe_at')
    .bind(wipeAt, who.user).first();
  return json({ ok: true, wiped: false, wipeAt: row ? row.wipe_at : wipeAt }, 202, cors);
}

async function cancelWipeRoute(request, env, cors, who) {
  let body = {};
  try { body = await request.json(); } catch { /* sin cuerpo */ }
  if (!(await provesKey(env, who.user, body?.pid))) return json({ error: 'key_proof_required' }, 403, cors);
  await env.DB.prepare('UPDATE users SET wipe_at = NULL WHERE id = ?').bind(who.user).run();
  return json({ ok: true }, 200, cors);
}

// Borra TODO lo del usuario (empezar de cero tras perder la clave, o darse de baja).
export async function wipeUser(env, user) {
  for (;;) {
    const { results = [] } = await env.DB.prepare('SELECT key FROM blobs WHERE user = ? LIMIT 1000').bind(user).all();
    if (!results.length) break;
    await env.SYNC.delete(results.map((r) => r.key));
    for (const r of results) await env.DB.prepare('DELETE FROM blobs WHERE key = ?').bind(r.key).run();
  }
  await env.DB.prepare('DELETE FROM objects WHERE user = ?').bind(user).run();
  // Los tokens de agentes llevan la clave vieja: con un sync nuevo no servirían de nada.
  await env.DB.prepare('DELETE FROM mcp_tokens WHERE user = ?').bind(user).run();
  await env.DB.prepare('DELETE FROM mcp_changes WHERE user = ?').bind(user).run();
  await env.DB.prepare('DELETE FROM mcp_uploads WHERE user = ?').bind(user).run();
  await env.DB.prepare('DELETE FROM pair_codes WHERE user = ?').bind(user).run();
  await env.DB.prepare('UPDATE users SET wipe_at = NULL WHERE id = ?').bind(user).run();
  // El perfil público alojado se va con la cuenta (borrado o fin del periodo de gracia).
  await unpublishHosted(env, user);
}

// ---- Mantenimiento y gasto -----------------------------------------------------------------

// Purga diaria, siempre desde D1 (sin listar R2):
//   - tokens caducados;
//   - usuarios con la suscripción caducada hace más de GRACE_DAYS (todo lo suyo);
//   - versiones de más de VERSION_DAYS;
//   - reservas que nunca se completaron (subidas cortadas) de hace más de un día.
export async function purge(env, now = Date.now()) {
  const c = config(env);
  const out = { tokens: 0, mcpTokens: 0, users: 0, versions: 0, pending: 0 };
  const t = await env.DB.prepare('DELETE FROM tokens WHERE expires_at < ? RETURNING hash').bind(now).all();
  out.tokens = (t.results || []).length;
  const mt = await env.DB.prepare('DELETE FROM mcp_tokens WHERE expires_at < ? RETURNING id').bind(now).all();
  out.mcpTokens = (mt.results || []).length;
  out.mcpChanges = await purgeChanges(env, now);
  out.mcpUploads = await purgeUploads(env, now);
  out.pairCodes = await purgePairs(env, now);
  out.oauthRequests = await purgeRequests(env, now);

  // «Empezar de cero» sin la clave: llegado el día, se vacía (wipeRoute).
  const { results: wipes = [] } = await env.DB.prepare('SELECT id FROM users WHERE wipe_at IS NOT NULL AND wipe_at <= ?').bind(now).all();
  for (const u of wipes) await wipeUser(env, u.id);
  out.wipes = wipes.length;

  const { results: gone = [] } = await env.DB.prepare('SELECT id FROM users WHERE lapsed_at IS NOT NULL AND lapsed_at < ?')
    .bind(now - c.graceDays * DAY).all();
  for (const u of gone) {
    await wipeUser(env, u.id);
    await env.DB.prepare('DELETE FROM tokens WHERE user = ?').bind(u.id).run();
    await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.id).run();
    out.users++;
  }

  const { results: old = [] } = await env.DB.prepare(`SELECT key FROM blobs WHERE state = 'version' AND created_at < ? LIMIT 1000`)
    .bind(now - c.versionDays * DAY).all();
  for (const r of old) await dropBlob(env, r.key);
  out.versions = old.length;

  const { results: stale = [] } = await env.DB.prepare(`SELECT key, upload_id FROM blobs WHERE state = 'pending' AND created_at < ? LIMIT 1000`)
    .bind(now - DAY).all();
  for (const r of stale) {
    if (r.upload_id) {
      try { await env.SYNC.resumeMultipartUpload(r.key, r.upload_id).abort(); } catch { /* ya no existía */ }
    }
    await dropBlob(env, r.key);
  }
  out.pending = stale.length;
  return out;
}

// Estado del gasto frente a lo incluido gratis. Protegido con USAGE_TOKEN (secret).
export async function usage(env, now = Date.now()) {
  const st = await env.DB.prepare('SELECT COUNT(DISTINCT user) AS users, COALESCE(SUM(size), 0) AS bytes FROM blobs').first();
  const active = await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE lapsed_at IS NULL').first();
  const wl = await env.DB.prepare('SELECT COUNT(*) AS n FROM waitlist').first();
  const wants = await env.DB.prepare('SELECT COALESCE(want, \'none\') AS want, COUNT(*) AS n FROM waitlist GROUP BY 1').all();
  const u = await env.DB.prepare('SELECT class_a, class_b, refused FROM usage WHERE month = ?').bind(monthOf(now)).first()
    || { class_a: 0, class_b: 0, refused: 0 };
  const c = config(env);
  const pct = (v, of) => Math.round((v / of) * 1000) / 10;
  // `pctOfCap` es lo que avisa: al 100 % se deja de escribir (507) o de leer (503). Medir contra
  // lo gratis de la cuenta no servía: con el tope por debajo de la mitad, nunca llegaba a saltar.
  const gasto = (v, cap, free) => ({ cap, pctOfCap: pct(v, cap), pctOfFree: pct(v, free) });
  const storage = { bytes: st.bytes, ...gasto(st.bytes, c.storage, FREE.storage) };
  const classA = { ops: u.class_a, ...gasto(u.class_a, c.classA, FREE.classA) };
  const classB = { ops: u.class_b, ...gasto(u.class_b, c.classB, FREE.classB) };
  return {
    month: monthOf(now),
    alert: Math.max(storage.pctOfCap, classA.pctOfCap, classB.pctOfCap) >= ALERT_PCT,
    users: { active: active.n, withData: st.users },
    storage,
    classA,
    classB,
    refused: u.refused,
    waitlist: wl.n,
    waitlistWants: Object.fromEntries((wants.results || []).map(r => [r.want, r.n])),
  };
}

// ---- Router --------------------------------------------------------------------------------

async function atender(request, env, ctx) {
  const cors = corsHeaders(request, env);
  // OAuth del MCP (descubrimiento, registro, autorizar, token, revocar): público, CORS abierto.
  try {
    const o = await oauthRoute(request, env);
    if (o) return o;
  } catch (e) {
    return anotar(json({ error: 'temporarily_unavailable' }, 503), { fallo: e });
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const { pathname, origin } = new URL(request.url);
  // Perfiles públicos alojados (ruta bookreader.raiatech.com/@* → este Worker). Lo que no es un
  // perfil alojado sigue a Pages (su 404); fuera del dominio público, 404 (un fetch a sí mismo en
  // workers.dev sería un bucle).
  if (pathname.startsWith('/@') || pathname.startsWith('/%40')) {
    let nota = {};
    try {
      const page = await serveProfile(request, env);
      if (page) return page;
    } catch (e) { nota = { motivo: 'excepcion', fallo: e }; }
    return anotar(origin === PUBLIC_ORIGIN ? await fetch(request) : new Response('Not found', { status: 404 }), nota);
  }
  const method = request.method;
  try {
    if (pathname === '/v1/sync-token' && method === 'POST') return await issueToken(request, env, cors);
    // /api/waitlist es la misma, servida por la ruta del Worker en bookreader.raiatech.com (mismo
    // origen que la landing; ver `routes` en wrangler.jsonc).
    if ((pathname === '/v1/waitlist' || pathname === '/api/waitlist') && method === 'POST') return await joinWaitlist(request, env, cors);
    if (pathname === '/v1/usage' && method === 'GET') {
      const auth = request.headers.get('Authorization') || '';
      if (!env.USAGE_TOKEN || auth !== `Bearer ${env.USAGE_TOKEN}`) return json({ error: 'forbidden' }, 403);
      return json(await usage(env), 200);
    }
    if (pathname === '/mcp') return await mcpRoute(request, env, { resourceMetadata: resourceMetadataUrl(origin), ctx });
    // Reclamar un emparejamiento: sin token, el id del enlace es la credencial (pair.js).
    const pc = pathname.match(/^\/v1\/pair\/([A-Za-z0-9_-]+)\/claim$/);
    if (pc && method === 'POST') {
      if (!PAIR_ID_RE.test(pc[1])) return anotar(json({ error: 'gone' }, 410, cors), { motivo: 'id_mal_formado' });
      return await claimPairRoute(pc[1], request, env, cors, { json });
    }
    // La subida de un libro por MCP: sin token, la URL de un solo uso es la credencial.
    const up = pathname.match(UPLOAD_RE);
    if (up) return await uploadRoute(up[1], up[2], request, env);
    if (!pathname.startsWith('/v1/')) return json({ error: 'not_found' }, 404, cors);

    const who = await authenticate(request, env);
    if (!who) return json({ error: 'unauthorized' }, 401, cors);

    if (pathname === '/v1/status' && method === 'GET') return json(await status(env, who), 200, cors);
    if (pathname === '/v1/profile/publish' && ['POST', 'GET', 'DELETE'].includes(method)) return await publishRoute(request, env, cors, who, json);
    if (pathname === '/v1/list' && method === 'GET') return await listObjects(env, cors, who);
    if (pathname === '/v1/agent-text/drop' && method === 'POST') return await dropAgentText(request, env, cors, who);
    if (pathname === '/v1/all' && method === 'DELETE') return await wipeRoute(request, env, cors, who);
    if (pathname === '/v1/all/cancel' && method === 'POST') return await cancelWipeRoute(request, env, cors, who);
    if (pathname === '/v1/pair' && method === 'POST') return await createPairRoute(request, env, cors, who, { json, randomId });
    const pr = pathname.match(/^\/v1\/pair\/([A-Za-z0-9_-]{22})$/);
    if (pr && method === 'GET') return await pairStatusRoute(pr[1], env, cors, who, { json });
    if (pr && method === 'DELETE') return await cancelPairRoute(pr[1], env, cors, who, { json });
    if (pathname === '/v1/key-owner' && method === 'POST') return await keyOwnerRoute(request, env, cors, who, { json });
    if (pathname === '/v1/mcp-tokens') {
      if (method === 'GET') return await listTokensRoute(env, cors, who);
      if (method === 'POST') return await createTokenRoute(request, env, cors, who);
    }
    // La app, con la sesión del sync, enseña y responde una petición OAuth (oauth.js).
    const orq = pathname.match(/^\/v1\/oauth\/requests\/([A-Za-z0-9_-]{22})$/);
    if (orq && method === 'GET') return await requestInfo(orq[1], env, cors, who);
    if (orq && method === 'POST') return await answerRequest(orq[1], request, env, cors, who);
    if (pathname === '/v1/mcp-changes' && method === 'GET') return await listChangesRoute(env, cors, who);
    const mc = pathname.match(/^\/v1\/mcp-changes\/([A-Za-z0-9_-]{22})\/(undo|undone)$/);
    if (mc && mc[2] === 'undo' && method === 'GET') return await getUndoRoute(mc[1], env, cors, who);
    if (mc && mc[2] === 'undone' && method === 'POST') return await markUndoneRoute(mc[1], env, cors, who);
    const mt = pathname.match(/^\/v1\/mcp-tokens\/([A-Za-z0-9_-]{22})$/);
    if (mt && method === 'DELETE') return await revokeTokenRoute(mt[1], env, cors, who);

    const mp = pathname.match(/^\/v1\/mp\/([^/]+)(?:\/([^/]+)(?:\/([^/]+))?)?$/);
    if (mp && PATH_RE.test(mp[1])) {
      const [, path, handle, step] = mp;
      if (!handle && method === 'POST') return await mpStart(path, request, env, cors, who);
      if (handle && ID_RE.test(handle)) {
        if (!step && method === 'DELETE') return await mpAbort(path, handle, env, cors, who);
        if (step === 'complete' && method === 'POST') return await mpComplete(path, handle, request, env, cors, who);
        if (/^[1-9]\d{0,3}$/.test(step || '') && method === 'PUT') return await mpPart(path, handle, Number(step), request, env, cors, who);
      }
      return json({ error: 'not_found' }, 404, cors);
    }

    const m = pathname.match(/^\/v1\/(o|meta|versions)\/([^/]+)(?:\/([^/]+))?$/);
    if (m && PATH_RE.test(m[2])) {
      const [, kind, path, sub] = m;
      if (kind === 'o' && !sub) {
        if (method === 'GET') return await getObject(path, env, cors, who, request.headers.get('Range'));
        if (method === 'PUT') return await putObject(path, request, env, cors, who);
        if (method === 'DELETE') return await deleteObject(path, env, cors, who);
      }
      if (kind === 'meta' && !sub && method === 'GET') return await metaOf(path, env, cors, who);
      if (kind === 'versions' && method === 'GET') {
        if (!sub) return await listVersions(path, env, cors, who);
        if (ID_RE.test(sub)) return await getVersion(path, sub, env, cors, who);
      }
    }
    return json({ error: 'not_found' }, 404, cors);
  } catch (e) {
    // D1 o R2 caídos o sin cuota del plan gratuito: un 503, nunca algo que cobre. Del error solo
    // se registra de qué clase es (registro.js · claseDeFallo).
    return anotar(json({ error: 'unavailable' }, 503, cors), { fallo: e });
  }
}

export default {
  async fetch(request, env, ctx) {
    const t0 = Date.now();
    let res;
    try { res = await atender(request, env, ctx); }
    // Una excepción sin capturar la guardaría Cloudflare con la URL: aquí no sale ninguna.
    catch (e) { res = anotar(new Response('Service unavailable', { status: 503 }), { motivo: 'excepcion', fallo: e }); }
    const linea = registrar(request, res, Date.now() - t0, ctx);
    ctx?.waitUntil?.(linea);
    return res;
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil((async () => {
      const removed = await purge(env);
      const u = await usage(env);
      // El aviso diario (u.alert: 80 % de algún tope), a nivel de error para poder filtrarlo. Aquí sí
      // vale console.*: el evento de un cron no lleva URL ni IP.
      (u.alert ? console.error : console.log)(JSON.stringify({ purge: removed, ...u }));
    })());
  },
};
