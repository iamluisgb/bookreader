// MON4 · OAuth 2.1 para el MCP remoto: lo que piden ChatGPT (servidores MCP propios en modo
// desarrollador), claude.ai (conectores) y cualquier cliente MCP con navegador, según la
// especificación de autorización de MCP. El token en cabecera de siempre (Ajustes → Datos →
// Agentes) sigue igual: esto es otra forma de conseguir un token del mismo tipo.
//
//   cliente ──GET /.well-known/oauth-protected-resource[/mcp]──▶ «el servidor de auth soy yo»
//   cliente ──GET /.well-known/oauth-authorization-server──▶ endpoints, S256, iss, CIMD
//   cliente ──POST /register──▶ client_id          (registro dinámico, RFC 7591)
//        o bien client_id = URL https de su documento de metadatos (CIMD)
//   navegador ──GET /authorize?…&code_challenge&resource──▶ 302 a la APP: APP_URL#mcp-connect=<id>
//   app (sesión del sync) ──«Permitir»──▶ POST /v1/oauth/requests/<id> { approve, key, license, scopes }
//                         ◀── { redirect: redirect_uri?code=…&state=…&iss=… }
//   cliente ──POST /token (code + code_verifier)──▶ access_token = un token br-mcp-… más
//
// POR QUÉ LA APP Y NO UNA PÁGINA DE LOGIN: no hay cuentas. Quien puede autorizar es quien tiene
// la clave del sync, y la clave vive en la app (su localStorage). La app enseña quién pide
// acceso, adónde vuelve y qué podrá hacer, y al aprobar manda la clave y la licencia. Se guardan
// cifradas con una clave derivada del CÓDIGO de autorización (un solo uso, cinco minutos); al
// canjearlo se vuelven a cifrar con el token final, como un token creado a mano (src/mcp.js).
//
// PERMISOS: los del token OAuth nunca superan los de los tokens que el usuario ya creó a mano
// (la unión de sus tokens personales vivos; sin ninguno, solo leer). El usuario los elige al
// aprobar, dentro de ese tope, y el servidor lo vuelve a comprobar.
//
// CADUCIDAD Y REVOCACIÓN: el token dura TOKEN_DAYS, sale en Ajustes → Datos → Agentes como
// cualquier otro y se revoca desde ahí o con POST /revoke (RFC 7009). Sin refresh tokens: al
// caducar, el cliente vuelve a pedir permiso. La licencia se revalida cada día igual.

import * as C from '../../../app/js/sync/sync-crypto.js';
import { sha256Hex, randomId, userIdOf } from './index.js';
import { anotar } from './registro.js';
import { wrap, unwrap, storeToken, keyOpens, normScopes, SCOPES } from './mcp.js';

const REQUEST_TTL_MS = 15 * 60 * 1000;
export const CODE_TTL_MS = 5 * 60 * 1000;
export const TOKEN_DAYS = 90;
const DEFAULT_APP_URL = 'https://bookreader.raiatech.com/app/';
const CIMD_MAX_BYTES = 10 * 1024;
const CIMD_TIMEOUT_MS = 5000;

// Descubrimiento, registro, token y revocación se llaman desde cualquier sitio (clientes con
// navegador incluidos) y no usan cookies: CORS abierto.
export const OPEN_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, MCP-Protocol-Version',
};

const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
});
const oauthError = (error, description, status = 400) => json({ error, error_description: description }, status, OPEN_CORS);
const page = (status, text) => new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
const redirect = (url) => new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } });

export const resourceOf = (origin) => origin + '/mcp';
export const resourceMetadataUrl = (origin) => origin + '/.well-known/oauth-protected-resource/mcp';

// RFC 9728. Se sirve en la ruta genérica y en la que lleva el path del recurso.
export function protectedResource(origin) {
  return json({
    resource: resourceOf(origin),
    authorization_servers: [origin],
    scopes_supported: SCOPES,
    bearer_methods_supported: ['header'],
    resource_name: 'BookReader',
  }, 200, OPEN_CORS);
}

// RFC 8414 (y la misma forma en /.well-known/openid-configuration, que algunos clientes piden).
export function authorizationServer(origin) {
  return json({
    issuer: origin,
    authorization_endpoint: origin + '/authorize',
    token_endpoint: origin + '/token',
    registration_endpoint: origin + '/register',
    revocation_endpoint: origin + '/revoke',
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    scopes_supported: SCOPES,
    authorization_response_iss_parameter_supported: true,   // RFC 9207
    client_id_metadata_document_supported: true,             // CIMD
  }, 200, OPEN_CORS);
}

// Una redirect URI vale si es https, o http a la propia máquina (clientes de escritorio).
function okRedirect(u) {
  try {
    const url = new URL(u);
    if (url.hash) return false;
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

async function limited(env, request, what) {
  if (!env.TOKENS) return false;
  const { success } = await env.TOKENS.limit({ key: what + ':' + (request.headers.get('CF-Connecting-IP') || 'anon') });
  return !success;
}

export async function register(request, env, now = Date.now()) {
  if (await limited(env, request, 'reg')) return oauthError('temporarily_unavailable', 'rate limited', 429);
  let body;
  try { body = await request.json(); } catch { return oauthError('invalid_client_metadata', 'JSON inválido'); }
  const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 10 || !uris.every((u) => typeof u === 'string' && u.length < 500 && okRedirect(u))) {
    return oauthError('invalid_redirect_uri', 'redirect_uris: https, o http a localhost');
  }
  const method = body.token_endpoint_auth_method ?? 'none';
  if (method !== 'none') return oauthError('invalid_client_metadata', 'token_endpoint_auth_method: solo none (cliente público con PKCE)');
  const name = (typeof body.client_name === 'string' && body.client_name.trim().slice(0, 100)) || new URL(uris[0]).host;
  const id = randomId();
  await env.DB.prepare('INSERT INTO oauth_clients (id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, name, JSON.stringify(uris), now).run();
  return json({
    client_id: id, client_name: name, redirect_uris: uris, client_id_issued_at: Math.floor(now / 1000),
    grant_types: ['authorization_code'], response_types: ['code'], token_endpoint_auth_method: 'none',
  }, 201, OPEN_CORS);
}

// CIMD: el client_id es una URL https con path; su documento (JSON) dice nombre y redirect_uris
// y tiene que llevar ese mismo client_id. Se pide en cada /authorize (sin caché: unos KB).
function isCimdId(id) {
  try {
    const u = new URL(id);
    return u.protocol === 'https:' && u.pathname.length > 1 && !u.hash && !u.username && !u.password;
  } catch {
    return false;
  }
}

// Devuelve { client } o { reason, motivo }: el texto legible, que enseña el error de /authorize, y
// la palabra que va al registro (registro.js).
// OJO: en Workers `redirect: 'error'` LANZA («won't be implemented … use "manual"»), así que
// con él todos los clientes CIMD salían «desconocidos» en producción (claude.ai entre ellos).
// Se pide con `manual` y un 3xx se rechaza: el documento tiene que estar en su propia URL.
async function cimdClient(id, fetchImpl) {
  let res;
  try {
    res = await fetchImpl(id, { headers: { Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(CIMD_TIMEOUT_MS) });
  } catch (e) {
    return { motivo: 'cimd_inaccesible', reason: 'no se pudo descargar su documento de metadatos (' + String(e?.message || e).slice(0, 120) + ')' };
  }
  if (res.status >= 300 && res.status < 400) return { motivo: 'cimd_redirige', reason: 'su documento de metadatos redirige (HTTP ' + res.status + '); tiene que servirse en la URL del client_id' };
  if (!res.ok) return { motivo: 'cimd_http', reason: 'su documento de metadatos responde HTTP ' + res.status };
  const text = await res.text();
  if (text.length > CIMD_MAX_BYTES) return { motivo: 'cimd_grande', reason: 'su documento de metadatos pasa de ' + CIMD_MAX_BYTES / 1024 + ' KB' };
  let doc;
  try { doc = JSON.parse(text); } catch { return { motivo: 'cimd_no_json', reason: 'su documento de metadatos no es JSON' }; }
  if (!doc || doc.client_id !== id) return { motivo: 'cimd_id_distinto', reason: 'el client_id de su documento no es su URL' };
  const uris = Array.isArray(doc.redirect_uris) ? doc.redirect_uris.filter((u) => typeof u === 'string' && okRedirect(u)) : [];
  if (!uris.length) return { motivo: 'cimd_sin_redirect', reason: 'su documento no trae redirect_uris válidas (https, o http a localhost)' };
  const name = (typeof doc.client_name === 'string' && doc.client_name.trim().slice(0, 100)) || new URL(id).host;
  return { client: { id, name, redirect_uris: uris } };
}

async function clientOf(env, id, fetchImpl) {
  if (!id) return { motivo: 'cliente_sin_id', reason: 'falta client_id' };
  if (isCimdId(id)) return cimdClient(id, fetchImpl);
  const row = await env.DB.prepare('SELECT id, name, redirect_uris FROM oauth_clients WHERE id = ?').bind(id).first();
  if (!row) return { motivo: 'cliente_no_registrado', reason: 'no está registrado aquí (registro dinámico perdido o de otro servidor)' };
  return { client: { id: row.id, name: row.name, redirect_uris: JSON.parse(row.redirect_uris) } };
}

// Error de /authorize que no puede volver al cliente (cliente o redirect_uri no válidos): se
// dice cuál es y qué hacer, en las dos lenguas, porque lo ve una persona en el navegador.
function clientErrorPage(clientId, reason, redirectUri, origin) {
  const shown = String(clientId || '(vacío)').slice(0, 200);
  return page(400, [
    'BookReader: cliente OAuth desconocido.',
    '',
    'client_id: ' + shown,
    'Motivo: ' + reason + '.',
    redirectUri ? 'redirect_uri: ' + String(redirectUri).slice(0, 300) : '',
    '',
    'Cómo arreglarlo: quita el conector de BookReader en tu cliente (ChatGPT, claude.ai…) y vuelve a',
    'añadirlo con la URL ' + resourceOf(origin) + ': el cliente se registra',
    'de nuevo y la entrada vuelve a empezar. Si sigue fallando, usa un token personal',
    '(BookReader → Ajustes → Datos → Agentes (MCP)) en la cabecera Authorization.',
    '',
    'BookReader: unknown OAuth client. Remove the BookReader connector in your client and add it',
    'again (it will register anew), or use a personal token from Settings → Data → Agents (MCP).',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n'));
}

// `resource` (RFC 8707): si llega, tiene que ser este MCP. El token solo sirve aquí.
function okResource(r, origin) {
  if (r === null || r === '') return true;
  return [resourceOf(origin), resourceOf(origin) + '/', origin, origin + '/'].includes(r);
}

// Los permisos pedidos, con los nombres de este servidor; lo que no conoce se ignora. Sin
// `scope` (o solo con nombres ajenos, como `openid`) queda VACÍO, y entonces el consentimiento
// propone todo lo que deja el tope. Antes pasaba por normScopes, que siempre añade `read`: la
// petición quedaba en «solo leer» y un cliente que no manda scope (claude.ai por CIMD) nunca
// podía apuntar notas de repaso.
const parseScope = (s) => {
  const asked = String(s || '').split(/\s+/).filter((x) => SCOPES.includes(x));
  return asked.length ? normScopes(asked) : [];
};

export async function authorize(request, env, now = Date.now(), fetchImpl = fetch) {
  const url = new URL(request.url);
  const q = url.searchParams;
  const issuer = url.origin;
  if (await limited(env, request, 'authz')) return anotar(page(429, 'BookReader: demasiadas peticiones. Espera un minuto.'), { motivo: 'rate_limited' });
  const { client, reason, motivo } = await clientOf(env, q.get('client_id') || '', fetchImpl);
  const redirectUri = q.get('redirect_uri') || '';
  // Sin cliente o con una redirect URI que no es suya, NO se redirige a ningún sitio.
  if (!client) {
    return anotar(clientErrorPage(q.get('client_id'), reason, redirectUri, issuer), { motivo });
  }
  if (!client.redirect_uris.includes(redirectUri)) {
    return anotar(page(400, 'BookReader: redirect_uri no registrada para este cliente.\n\nclient_id: ' + String(client.id).slice(0, 200)
      + '\nredirect_uri pedida: ' + redirectUri.slice(0, 300) + '\nregistradas: ' + client.redirect_uris.join(', ')
      + '\n\nQuita el conector y vuelve a añadirlo para que se registre con su redirect_uri actual.'), { motivo: 'redirect_uri' });
  }
  const back = (error) => {
    const u = new URL(redirectUri);
    u.searchParams.set('error', error);
    if (q.get('state')) u.searchParams.set('state', q.get('state'));
    u.searchParams.set('iss', issuer);
    return anotar(redirect(u.toString()), { motivo: error });
  };
  if (q.get('response_type') !== 'code') return back('unsupported_response_type');
  const challenge = q.get('code_challenge') || '';
  if (q.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return back('invalid_request');
  if (!okResource(q.get('resource'), issuer)) return back('invalid_target');
  const id = randomId();
  await env.DB.prepare(
    'INSERT INTO oauth_requests (id, client_id, client_name, redirect_uri, state, challenge, scope, issuer, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(id, client.id, client.name, redirectUri, q.get('state'), challenge, parseScope(q.get('scope')).join(' '), issuer, now).run();
  return redirect((env.APP_URL || DEFAULT_APP_URL) + '#mcp-connect=' + id);
}

async function pending(env, id, now) {
  const row = await env.DB.prepare('SELECT * FROM oauth_requests WHERE id = ?').bind(id).first();
  if (!row || row.approved_at || now - row.created_at > REQUEST_TTL_MS) return null;
  return row;
}

// El tope: la unión de los permisos de los tokens personales vivos del usuario.
export async function scopeCap(env, user, now = Date.now()) {
  const { results = [] } = await env.DB.prepare(
    `SELECT scopes FROM mcp_tokens WHERE user = ? AND kind = 'pat' AND expires_at > ?`,
  ).bind(user, now).all();
  return normScopes(results.flatMap((r) => String(r.scopes || 'read').split(',')));
}

// GET /v1/oauth/requests/<id>: lo que la app enseña antes de «Permitir».
export async function requestInfo(id, env, cors, who, now = Date.now()) {
  const row = await pending(env, id, now);
  if (!row) return json({ error: 'not_found' }, 404, cors);
  const allowed = await scopeCap(env, who.user, now);
  const requested = row.scope ? row.scope.split(' ') : [];
  return json({
    client: row.client_name,
    clientId: row.client_id,
    redirectHost: new URL(row.redirect_uri).host,
    requested,
    allowed,
    // Sin `scope` en la petición se proponen todos los que deja el tope; el usuario desmarca.
    proposed: (requested.length ? requested : allowed).filter((s) => allowed.includes(s)),
    days: TOKEN_DAYS,
  }, 200, cors);
}

// POST /v1/oauth/requests/<id> { approve, key, license, scopes }: la respuesta del usuario.
export async function answerRequest(id, request, env, cors, who, now = Date.now()) {
  const row = await pending(env, id, now);
  if (!row) return json({ error: 'not_found' }, 404, cors);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, 400, cors); }
  const back = new URL(row.redirect_uri);
  if (row.state) back.searchParams.set('state', row.state);
  back.searchParams.set('iss', row.issuer);
  if (body?.approve !== true) {
    await env.DB.prepare('DELETE FROM oauth_requests WHERE id = ?').bind(id).run();
    back.searchParams.set('error', 'access_denied');
    return json({ redirect: back.toString() }, 200, cors);
  }
  if (who.readOnly) return json({ error: 'read_only' }, 403, cors);
  const license = typeof body.license === 'string' ? body.license.trim() : '';
  let raw;
  try { raw = C.fromB64url(String(body.key || '')); } catch { raw = null; }
  if (!license || !raw || raw.length !== 32) return json({ error: 'bad_request' }, 400, cors);
  if (await userIdOf(env, license) !== who.user) return json({ error: 'license_mismatch' }, 403, cors);
  if (!(await keyOpens(env, who.user, raw))) return json({ error: 'wrong_key' }, 403, cors);
  const cap = await scopeCap(env, who.user, now);
  const wanted = normScopes(Array.isArray(body.scopes) ? body.scopes : []);
  if (wanted.some((s) => !cap.includes(s))) return json({ error: 'scope_exceeds', allowed: cap }, 403, cors);
  const code = 'br-code-' + C.b64url(crypto.getRandomValues(new Uint8Array(32)));
  const r = await env.DB.prepare(
    'UPDATE oauth_requests SET code_hash = ?, user = ?, wrapped = ?, granted = ?, approved_at = ? WHERE id = ? AND approved_at IS NULL',
  ).bind(await sha256Hex(code), who.user, await wrap(code, { k: C.b64url(raw), l: license }), wanted.join(','), now, id).run();
  if (!r.meta || r.meta.changes !== 1) return json({ error: 'not_found' }, 404, cors);
  back.searchParams.set('code', code);
  return json({ redirect: back.toString() }, 200, cors);
}

async function s256(verifier) {
  return C.b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

async function formOf(request) {
  const type = request.headers.get('Content-Type') || '';
  return type.includes('application/json')
    ? new URLSearchParams(Object.entries(await request.json()).map(([k, v]) => [k, String(v)]))
    : new URLSearchParams(await request.text());
}

export async function token(request, env, now = Date.now()) {
  let p;
  try { p = await formOf(request); } catch { return oauthError('invalid_request', 'cuerpo ilegible'); }
  if (p.get('grant_type') !== 'authorization_code') return oauthError('unsupported_grant_type', 'solo authorization_code');
  const code = p.get('code') || '';
  if (!code.startsWith('br-code-')) return oauthError('invalid_grant', 'código inválido');
  // Un solo uso: se borra al leerlo, gane quien gane una carrera.
  const row = await env.DB.prepare(
    'DELETE FROM oauth_requests WHERE code_hash = ? RETURNING client_id, client_name, redirect_uri, challenge, user, wrapped, granted, issuer, approved_at',
  ).bind(await sha256Hex(code)).first();
  if (!row || now - row.approved_at > CODE_TTL_MS) return oauthError('invalid_grant', 'código caducado o ya usado');
  if (p.get('client_id') !== row.client_id) return oauthError('invalid_grant', 'client_id no coincide');
  if (p.get('redirect_uri') && p.get('redirect_uri') !== row.redirect_uri) return oauthError('invalid_grant', 'redirect_uri no coincide');
  if (!okResource(p.get('resource'), row.issuer)) return oauthError('invalid_target', 'resource no es este MCP');
  if (await s256(p.get('code_verifier') || '') !== row.challenge) return oauthError('invalid_grant', 'PKCE: code_verifier no coincide');
  const props = await unwrap(code, row.wrapped);
  const t = await storeToken(env, {
    user: row.user, name: row.client_name || 'OAuth', kind: 'oauth',
    raw: C.fromB64url(props.k), license: props.l, days: TOKEN_DAYS,
    scopes: String(row.granted || 'read').split(','),
  }, now);
  return json({ access_token: t.token, token_type: 'Bearer', expires_in: TOKEN_DAYS * 24 * 60 * 60, scope: t.scopes.join(' ') }, 200, OPEN_CORS);
}

// RFC 7009: revocar un token. Siempre 200 (no se dice si existía). Solo tokens OAuth: los
// personales se revocan desde la app.
export async function revoke(request, env) {
  let p;
  try { p = await formOf(request); } catch { return oauthError('invalid_request', 'cuerpo ilegible'); }
  const tok = p.get('token') || '';
  if (tok) await env.DB.prepare(`DELETE FROM mcp_tokens WHERE hash = ? AND kind = 'oauth'`).bind(await sha256Hex(tok)).run();
  return new Response(null, { status: 200, headers: { ...OPEN_CORS, 'Cache-Control': 'no-store' } });
}

// Peticiones a medias o códigos sin canjear de hace más de un día (purga diaria). Y los clientes
// registrados que llevan un año sin usarse no se purgan: son unos bytes y su id está en el cliente.
export async function purgeRequests(env, now = Date.now()) {
  const r = await env.DB.prepare('DELETE FROM oauth_requests WHERE created_at < ? RETURNING id').bind(now - 24 * 60 * 60 * 1000).all();
  return (r.results || []).length;
}

// Rutas públicas del OAuth (sin token). null si la ruta no es de aquí.
export async function oauthRoute(request, env) {
  const { pathname, origin } = new URL(request.url);
  const m = request.method;
  if (m === 'OPTIONS' && ['/register', '/token', '/revoke'].includes(pathname)) return new Response(null, { status: 204, headers: OPEN_CORS });
  if (m === 'OPTIONS' && pathname.startsWith('/.well-known/')) return new Response(null, { status: 204, headers: OPEN_CORS });
  if (m === 'GET' && (pathname === '/.well-known/oauth-protected-resource' || pathname === '/.well-known/oauth-protected-resource/mcp')) return protectedResource(origin);
  if (m === 'GET' && (pathname === '/.well-known/oauth-authorization-server' || pathname === '/.well-known/openid-configuration')) return authorizationServer(origin);
  if (pathname === '/register' && m === 'POST') return register(request, env);
  if (pathname === '/authorize' && m === 'GET') return authorize(request, env);
  if (pathname === '/token' && m === 'POST') return token(request, env);
  if (pathname === '/revoke' && m === 'POST') return revoke(request, env);
  return null;
}
