// El registro propio del sync: UNA línea por petición, con lo justo para diagnosticar.
//
//   {"op":"par.reclamar","metodo":"POST","estado":410,"ms":12,"motivo":"caducado"}
//
// /privacy/ y /es/privacidad/ prometen que aquí no se registran rutas, nombres, contenidos ni
// direcciones IP. Para que sea verdad hacen falta TRES cosas, y las tres viven aquí o en
// wrangler.jsonc:
//
//   1. `invocation_logs: false`: Cloudflare no guarda el evento de cada petición (URL, cabeceras,
//      IP, país, user agent).
//   2. Nada de `console.*` mientras se atiende una petición. Cloudflare le pega a CADA console.* los
//      datos del evento que lo provocó, y en un `fetch` eso incluye la URL entera, también con (1)
//      apagado. Por eso la línea se manda a `registro`, otro punto de entrada de este mismo Worker
//      (ctx.exports): se emite desde SU evento, cuya URL es siempre https://registro/. No es un
//      servicio nuevo ni una petición facturable (las llamadas entre puntos de entrada no cuentan).
//      El cron sí puede usar console.*: su evento solo lleva la expresión del cron.
//   3. Solo valores de listas cerradas o números. Lo que llega de fuera (ruta, método, nombre de
//      tool, client_id) se traduce a una de las palabras de abajo o a «otra/otro».
//
// Sin ctx.exports no se registra nada: antes perder la línea que escribirla con la URL al lado.

import { ALL_TOOLS } from '../../../mcp/src/tools.mjs';

const METODOS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS']);

// [método o *, ruta, operación]. La primera que casa. Es una tabla aparte del router a propósito:
// aquí no hay forma de que un trozo de la ruta llegue a la línea.
const OPERACIONES = [
  ['OPTIONS', /^/, 'preflight'],
  ['GET', /^\/\.well-known\//, 'oauth.metadatos'],
  ['POST', /^\/register$/, 'oauth.registrar'],
  ['GET', /^\/authorize$/, 'oauth.autorizar'],
  ['POST', /^\/token$/, 'oauth.canjear'],
  ['POST', /^\/revoke$/, 'oauth.revocar'],
  ['*', /^\/(@|%40)/, 'perfil.ver'],
  ['POST', /^\/v1\/sync-token$/, 'sesion.abrir'],
  ['POST', /^\/(v1|api)\/waitlist$/, 'espera.apuntar'],
  ['GET', /^\/v1\/usage$/, 'uso'],
  ['*', /^\/mcp$/, 'mcp'],
  ['POST', /^\/v1\/pair\/[^/]+\/claim$/, 'par.reclamar'],
  ['POST', /^\/v1\/pair$/, 'par.crear'],
  ['GET', /^\/v1\/pair\/[^/]+$/, 'par.consultar'],
  ['DELETE', /^\/v1\/pair\/[^/]+$/, 'par.anular'],
  ['POST', /^\/v1\/key-owner$/, 'par.clave_de_otro'],
  ['*', /^\/v1\/upload\//, 'libro.subir'],
  ['GET', /^\/v1\/status$/, 'estado'],
  ['GET', /^\/v1\/profile\/publish$/, 'perfil.estado'],
  ['POST', /^\/v1\/profile\/publish$/, 'perfil.publicar'],
  ['DELETE', /^\/v1\/profile\/publish$/, 'perfil.retirar'],
  ['GET', /^\/v1\/list$/, 'objeto.listar'],
  ['POST', /^\/v1\/agent-text\/drop$/, 'texto.quitar'],
  ['DELETE', /^\/v1\/all$/, 'todo.borrar'],
  ['POST', /^\/v1\/all\/cancel$/, 'todo.cancelar'],
  ['GET', /^\/v1\/mcp-tokens$/, 'agente.listar'],
  ['POST', /^\/v1\/mcp-tokens$/, 'agente.crear'],
  ['DELETE', /^\/v1\/mcp-tokens\//, 'agente.revocar'],
  ['GET', /^\/v1\/oauth\/requests\//, 'permiso.ver'],
  ['POST', /^\/v1\/oauth\/requests\//, 'permiso.responder'],
  ['GET', /^\/v1\/mcp-changes$/, 'cambio.listar'],
  ['GET', /^\/v1\/mcp-changes\//, 'cambio.leer'],
  ['POST', /^\/v1\/mcp-changes\//, 'cambio.deshecho'],
  ['POST', /^\/v1\/mp\/[^/]+$/, 'partes.empezar'],
  ['PUT', /^\/v1\/mp\//, 'partes.subir'],
  ['POST', /^\/v1\/mp\//, 'partes.completar'],
  ['DELETE', /^\/v1\/mp\//, 'partes.abandonar'],
  ['GET', /^\/v1\/o\//, 'objeto.leer'],
  ['PUT', /^\/v1\/o\//, 'objeto.escribir'],
  ['DELETE', /^\/v1\/o\//, 'objeto.borrar'],
  ['GET', /^\/v1\/meta\//, 'objeto.datos'],
  ['GET', /^\/v1\/versions\/[^/]+$/, 'version.listar'],
  ['GET', /^\/v1\/versions\//, 'version.leer'],
];
export const OPS = new Set([...OPERACIONES.map((o) => o[2]), 'otra']);

// Por qué falló. Casi todos son el `error` que ya devuelve la API; los que el cliente no ve
// (usado, caducado, desconocido…) los pone quien responde con `anotar`.
export const MOTIVOS = new Set([
  // emparejamiento: por qué no se entregó el código (al cliente se le dice solo `gone`)
  'usado', 'caducado', 'desconocido', 'id_mal_formado',
  // OAuth: por qué no se reconoce a un cliente (a la persona se le explica en la página)
  'cliente_sin_id', 'cliente_no_registrado', 'cimd_inaccesible', 'cimd_redirige', 'cimd_http', 'cimd_grande',
  'cimd_no_json', 'cimd_id_distinto', 'cimd_sin_redirect', 'redirect_uri',
  'invalid_client_metadata', 'invalid_redirect_uri', 'invalid_request', 'invalid_grant', 'invalid_target',
  'unsupported_grant_type', 'unsupported_response_type', 'temporarily_unavailable', 'scope_exceeds',
  // licencia y sesión
  'origin', 'rate_limited', 'unauthorized', 'forbidden', 'lapsed', 'not_subscribed', 'invalid', 'not_configured',
  'polar', 'license_mismatch', 'wrong_key', 'key_proof_required', 'read_only',
  // datos
  'bad_request', 'not_found', 'gone', 'precondition_failed', 'length_required', 'too_large', 'too_many', 'quota',
  'capacity', 'files_disabled', 'expired', 'used', 'email',
  // texto para agentes: ya no queda ninguno que lo lea, o aún queda
  'no_text_agent', 'text_agent',
  // subida de un libro
  'size_mismatch', 'hash_mismatch', 'not_epub', 'not_pdf', 'drm', 'no_library',
  // perfil público
  'bad_handle', 'handle_taken', 'bad_json', 'bad_snapshot', 'too_many_books', 'too_many_shelves', 'cover_too_large',
  'avatar_too_large',
  // fallos del servicio (D1, R2)
  'unavailable', 'excepcion',
]);

const TOOLS = new Set(ALL_TOOLS.map((t) => t.name));
const CARPETAS = new Set(['books', 'files', 'text', 'library.json', 'settings.json', 'manifest.json']);

export function operacionDe(metodo, ruta) {
  const o = OPERACIONES.find(([m, re]) => (m === '*' || m === metodo) && re.test(ruta));
  return o ? o[2] : 'otra';
}

function motivoDe(code) {
  if (typeof code !== 'string') return 'otro';
  if (/^polar_\d{3}$/.test(code)) return 'polar';
  return MOTIVOS.has(code) ? code : 'otro';
}

// De una excepción solo queda una palabra: su mensaje puede traer una URL, una clave de R2 o un
// valor. Los de D1 y los topes del plan se distinguen, que es lo que se busca al mirar.
const FALLOS = [
  ['d1_cupo', /D1.*(limit|quota|exceeded)/i],
  ['d1_restriccion', /constraint/i],
  ['d1', /D1|SQLITE|no such (table|column)/i],
  ['r2_o_red', /R2|network|internal error|fetch/i],
  ['tiempo', /timed? ?out|abort/i],
  ['cifrado', /decrypt|OperationError/i],
];
export const CLASES = new Set([...FALLOS.map((f) => f[0]), 'otro']);
export function claseDeFallo(e) {
  const t = `${e?.name || ''} ${e?.message || e || ''}`;
  const f = FALLOS.find(([, re]) => re.test(t));
  return f ? f[0] : 'otro';
}

const numero = (n) => (Number.isFinite(n) ? Math.round(n) : 0);

// Lo del MCP: qué tools se pidieron y cuánto se leyó. Ni argumentos, ni qué libro, ni qué agente.
function datosMcp(d) {
  const leido = {};
  for (const r of d.reads || []) {
    const c = String(r.path || '').split('/')[1] || '';
    const k = CARPETAS.has(c) ? c : 'otra';
    leido[k] = (leido[k] || 0) + 1;
  }
  return { tools: nombresDeTools(d.tools), limitadas: numero(d.limited), leido, bytes: numero((d.reads || []).reduce((n, r) => n + (r.bytes || 0), 0)) };
}
const nombresDeTools = (tools) => (tools || []).slice(0, 50).map((t) => (TOOLS.has(t) ? t : 'desconocida'));

// Lo que sabe quien responde y no va en la respuesta: motivo interno, excepción, datos del MCP.
const notas = new WeakMap();
export function anotar(respuesta, nota) {
  notas.set(respuesta, { ...notas.get(respuesta), ...nota });
  return respuesta;
}

async function motivoDeRespuesta(res) {
  if (res.status < 400 || !(res.headers.get('Content-Type') || '').startsWith('application/json')) return undefined;
  try { return (await res.clone().json()).error; } catch { return undefined; }
}

export async function lineaDe(request, res, ms) {
  const nota = notas.get(res) || {};
  const motivo = nota.motivo ?? await motivoDeRespuesta(res);
  return {
    op: operacionDe(request.method, new URL(request.url).pathname),
    metodo: METODOS.has(request.method) ? request.method : 'OTRO',
    estado: res.status,
    ms: numero(ms),
    ...(motivo !== undefined ? { motivo: motivoDe(motivo) } : {}),
    ...(nota.fallo !== undefined ? { fallo: claseDeFallo(nota.fallo) } : {}),
    ...(nota.mcp ? datosMcp(nota.mcp) : {}),
  };
}

// Manda una línea al punto de entrada `registro`. Nunca rompe ni retrasa la respuesta.
function emitir(ctx, linea) {
  const destino = ctx?.exports?.registro;
  if (!destino) return Promise.resolve();
  return Promise.resolve()
    .then(() => destino.fetch('https://registro/', { method: 'POST', body: JSON.stringify(linea) }))
    .catch(() => { /* quedarse sin la línea no es motivo para fallar */ });
}

export async function registrar(request, res, ms, ctx) {
  try { await emitir(ctx, await lineaDe(request, res, ms)); } catch { /* ídem */ }
}

// Segunda línea, solo del MCP y ANTES de trabajar: si Cloudflare corta la petición por CPU (1102),
// la otra no llega a salir y esta es la única pista. `mcp: 'call'` lo cuenta scripts/medir-semana.mjs.
export const registrarLlamada = (ctx, tools) => emitir(ctx, { op: 'mcp', mcp: 'call', tools: nombresDeTools(tools) });

// El punto de entrada que escribe. Solo se llega por ctx.exports: ninguna ruta pública lleva a él.
export const registro = {
  async fetch(request) {
    const linea = await request.text();
    if (JSON.parse(linea).estado >= 500) console.error(linea);
    else console.log(linea);
    return new Response(null, { status: 204 });
  },
};
