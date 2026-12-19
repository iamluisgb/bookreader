// Denunciar un perfil público (MON7). Desde la propia página `/@<handle>/` (assets/perfil/denunciar.js):
//
//   POST /@<handle>/report   { reason, text }   sin token, solo desde la misma página
//   GET  /v1/reports         las lista para Luis (con USAGE_TOKEN; `npm run sync:reports`)
//
// Una denuncia no retira nada: se lee y se decide a mano.
//
// Topes: REPORTS por minuto e IP (en memoria de Cloudflare), NET_DAY al día por red y ALL_DAY al día
// en total, para que nadie llene la tabla. La IP no se guarda en D1: para contar por red se guarda un
// hash con secreto que cambia cada día, y la purga lo borra a los 2 días.

import { randomId, sha256Hex } from './index.js';
import { HANDLE_RE } from './handles.js';

const DAY = 24 * 60 * 60 * 1000;
export const REASONS = new Set(['offensive', 'impersonation', 'personal', 'copyright', 'spam', 'other']);
export const REPORT_LIMITS = { bodyBytes: 4096, text: 500, netDay: 5, allDay: 200, keepDays: 180, list: 200 };
const REPORT_PATH = /^\/(?:@|%40)([A-Za-z0-9-]{3,30})\/report$/;

const json = (obj, status) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});
// Sin caracteres de control ni marcas de dirección del texto: se lee en una terminal.
const clean = (v) => (typeof v === 'string' ? v : '').replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim().slice(0, REPORT_LIMITS.text);

// Lee el cuerpo hasta `max` bytes; null si se pasa (el Content-Length lo pone quien llama: no basta).
async function readCapped(request, max) {
  if (Number(request.headers.get('Content-Length') || 0) > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const dec = new TextDecoder();
  let n = 0, out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + dec.decode();
    n += value.length;
    if (n > max) { await reader.cancel(); return null; }
    out += dec.decode(value, { stream: true });
  }
}

// La red de una IP: entera en IPv4 y el /64 en IPv6, que es lo que recibe una casa.
export function netOf(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const all = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}

// null = esta petición no es una denuncia.
export async function reportRoute(request, env, now = Date.now()) {
  const url = new URL(request.url);
  const m = url.pathname.match(REPORT_PATH);
  if (!m || request.method !== 'POST') return null;
  // Solo desde la propia página: otra web no puede denunciar en nombre de quien la visita.
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'origin' }, 403);
  const ip = request.headers.get('CF-Connecting-IP') || 'anon';
  if (env.REPORTS) {
    const { success } = await env.REPORTS.limit({ key: netOf(ip) });
    if (!success) return json({ error: 'rate_limited' }, 429);
  }
  const raw = await readCapped(request, REPORT_LIMITS.bodyBytes);
  if (raw === null) return json({ error: 'too_large' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'bad_request' }, 400); }
  if (!REASONS.has(body?.reason)) return json({ error: 'reason' }, 400);
  // Sin USAGE_TOKEN no hay quien las lea ni secreto para el hash: mejor decir que no se puede.
  if (!env.USAGE_TOKEN) return json({ error: 'unavailable' }, 503);

  const handle = m[1].toLowerCase();
  const row = HANDLE_RE.test(handle) && await env.DB.prepare(
    'SELECT p.user FROM profiles p LEFT JOIN users u ON u.id = p.user WHERE p.handle = ? AND u.lapsed_at IS NULL',
  ).bind(handle).first();
  if (!row) return json({ error: 'not_found' }, 404);

  const reporter = (await sha256Hex(`report:${env.USAGE_TOKEN}:${Math.floor(now / DAY)}:${netOf(ip)}`)).slice(0, 32);
  // Un solo INSERT condicionado: dos a la vez no se pasan del tope las dos.
  const ok = await env.DB.prepare(
    `INSERT INTO profile_reports (id, handle, user, reason, text, reporter, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?
     WHERE (SELECT COUNT(*) FROM profile_reports WHERE reporter = ?) < ?
       AND (SELECT COUNT(*) FROM profile_reports WHERE created_at > ?) < ?
     RETURNING id`,
  ).bind(randomId(), handle, row.user, body.reason, clean(body.text), reporter, now,
    reporter, REPORT_LIMITS.netDay, now - DAY, REPORT_LIMITS.allDay).first();
  return ok ? json({ ok: true }, 200) : json({ error: 'rate_limited' }, 429);
}

// Las últimas denuncias, para leerlas. `live`: el perfil sigue publicado por la misma persona.
// `source` agrupa las que vienen de la misma red el mismo día (null pasados 2 días).
export async function listReports(env, { handle = '' } = {}) {
  const { results = [] } = await env.DB.prepare(
    `SELECT r.id, r.handle, r.reason, r.text, r.reporter, r.created_at, p.handle IS NOT NULL AS live
     FROM profile_reports r LEFT JOIN profiles p ON p.handle = r.handle AND p.user = r.user
     WHERE ? = '' OR r.handle = ? ORDER BY r.created_at DESC LIMIT ?`,
  ).bind(handle, handle, REPORT_LIMITS.list).all();
  return {
    reports: results.map((r) => ({
      id: r.id, handle: r.handle, reason: r.reason, text: r.text, at: r.created_at, live: !!r.live,
      source: r.reporter ? r.reporter.slice(0, 8) : null,
    })),
  };
}

export async function purgeReports(env, now = Date.now()) {
  await env.DB.prepare('UPDATE profile_reports SET reporter = NULL WHERE reporter IS NOT NULL AND created_at < ?').bind(now - 2 * DAY).run();
  const { results = [] } = await env.DB.prepare('DELETE FROM profile_reports WHERE created_at < ? RETURNING id').bind(now - REPORT_LIMITS.keepDays * DAY).all();
  return results.length;
}
