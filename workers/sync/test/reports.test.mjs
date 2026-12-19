// Denunciar un perfil público y direcciones bloqueadas (MON7). Lo que importa: que solo se denuncie
// desde la página, con topes; que la IP no quede en D1; que una denuncia no retire nada; que la lista
// pida el token; y que las bloqueadas no se lleven por delante nombres corrientes.
//
//   npm run test:sync

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { purge, usage, wipeUser } from '../src/index.js';
import { blockedHandle } from '../src/handles.js';
import { netOf, REPORT_LIMITS } from '../src/reports.js';
import { env, ORIGIN } from './harness.mjs';

const DAY = 24 * 60 * 60 * 1000;
const SITE = ORIGIN;
const IP = '203.0.113.77';
const snap = (handle) => ({
  format: 'bookreader-perfil', version: 2, handle, profile: { lang: 'es', name: 'Ana' },
  shelves: [{ id: 's', name: 'S', books: ['a'] }], books: [{ id: 'a', title: 'A', author: 'B', status: 'reading' }],
});
async function login(e, license) {
  const body = JSON.stringify({ license });
  const r = await worker.fetch(new Request('https://sync.test/v1/sync-token', { method: 'POST', body, headers: { Origin: ORIGIN } }), e);
  const user = e.DB._raw.prepare('SELECT user FROM tokens ORDER BY rowid DESC LIMIT 1').get().user;
  return { token: (await r.json()).token, user };
}
const publish = (e, token, handle) => worker.fetch(new Request('https://sync.test/v1/profile/publish', {
  method: 'POST', body: JSON.stringify(snap(handle)), headers: { Origin: ORIGIN, Authorization: 'Bearer ' + token },
}), e);
function report(e, body = { reason: 'spam', text: 'Enlaces raros' }, { handle = 'ana', origin = SITE, ip = IP, raw } = {}) {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip };
  if (origin) headers.Origin = origin;
  return worker.fetch(new Request(`${SITE}/@${handle}/report`, { method: 'POST', headers, body: raw ?? JSON.stringify(body) }), e);
}
const list = async (e, token = 'secreto', query = '') => worker.fetch(new Request('https://sync.test/v1/reports' + query, { headers: token ? { Authorization: 'Bearer ' + token } : {} }), e);
const rows = (e) => e.DB._raw.prepare('SELECT * FROM profile_reports').all();
async function setup(extra) {
  const e = env(extra);
  const ana = await login(e, 'BKRD-TEST-0001');
  assert.equal((await publish(e, ana.token, 'ana')).status, 200);
  return { e, ana };
}

test('denunciar: se guarda sin la IP, la lista pide el token y el perfil sigue publicado', async () => {
  const { e } = await setup();
  const r = await report(e, { reason: 'offensive', text: 'Uno\n\u001b[31mdos\u202e', extra: 'fuera' });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  const [row] = rows(e);
  assert.equal(row.text, 'Uno [31mdos');
  assert.ok(!JSON.stringify(rows(e)).includes(IP));
  assert.equal((await list(e, '')).status, 403);
  assert.equal((await list(e, 'otro')).status, 403);
  const { reports } = await (await list(e)).json();
  assert.equal(reports.length, 1);
  assert.deepEqual([reports[0].handle, reports[0].reason, reports[0].live], ['ana', 'offensive', true]);
  assert.ok(!JSON.stringify(reports).includes(row.user));
  assert.equal((await (await list(e, 'secreto', '?handle=otra')).json()).reports.length, 0);
  assert.equal((await worker.fetch(new Request(`${SITE}/@ana/perfil.json`), e)).status, 200);
});

test('denunciar: otro origen, motivo inventado, cuerpo grande o perfil que no existe no entran', async () => {
  const { e, ana } = await setup();
  assert.equal((await report(e, undefined, { origin: 'https://otra.example' })).status, 403);
  assert.equal((await report(e, undefined, { origin: null })).status, 403);
  assert.equal((await report(e, { reason: 'porque sí' })).status, 400);
  assert.equal((await report(e, undefined, { raw: 'no es json' })).status, 400);
  assert.equal((await report(e, undefined, { raw: 'null' })).status, 400);
  assert.equal((await report(e, { reason: 'spam', text: 'x'.repeat(REPORT_LIMITS.bodyBytes) })).status, 413);
  assert.equal((await report(e, undefined, { handle: 'nadie' })).status, 404);
  e.DB._raw.prepare('UPDATE users SET lapsed_at = 1 WHERE id = ?').run(ana.user);
  assert.equal((await report(e)).status, 404);
  assert.equal(rows(e).length, 0);
  e.DB._raw.prepare('UPDATE users SET lapsed_at = NULL').run();
  assert.equal((await report(e, { reason: 'spam', text: 'x'.repeat(600) })).status, 200);
  assert.equal(rows(e)[0].text.length, REPORT_LIMITS.text);
});

test('denunciar: tope por minuto (Cloudflare), al día por red y al día en total', async () => {
  const keys = [];
  const { e } = await setup({ REPORTS: { limit: async ({ key }) => { keys.push(key); return { success: keys.length < 100 }; } } });
  for (let i = 0; i < REPORT_LIMITS.netDay; i++) assert.equal((await report(e)).status, 200);
  assert.equal((await report(e)).status, 429);
  assert.equal((await report(e, undefined, { ip: '198.51.100.1' })).status, 200);
  assert.deepEqual([...new Set(keys)], [IP, '198.51.100.1']);
  const ins = e.DB._raw.prepare("INSERT INTO profile_reports (id, handle, user, reason, created_at) VALUES (?, 'ana', 'x', 'spam', ?)");
  for (let i = 0; i < REPORT_LIMITS.allDay; i++) ins.run('r' + i, Date.now());
  assert.equal((await report(e, undefined, { ip: '198.51.100.2' })).status, 429);
  keys.length = 100;
  assert.equal((await report(e, undefined, { ip: '198.51.100.3' })).status, 429);
});

test('denunciar: la red de una IPv6 es su /64', () => {
  assert.equal(netOf('2001:db8:1:2:aaaa::1'), netOf('2001:0db8:0001:0002:bbbb:1:2:3'));
  assert.notEqual(netOf('2001:db8:1:2::1'), netOf('2001:db8:1:3::1'));
  assert.equal(netOf('2001:db8::1'), '2001:db8:0:0');
  assert.equal(netOf('203.0.113.7'), '203.0.113.7');
});

test('denunciar: la purga suelta el hash a los 2 días y la denuncia a los 180; la cuenta se lleva las suyas', async () => {
  const { e, ana } = await setup();
  await report(e);
  await purge(e, Date.now() + DAY);
  assert.ok(rows(e)[0].reporter);
  await purge(e, Date.now() + 3 * DAY);
  assert.equal(rows(e)[0].reporter, null);
  assert.equal((await (await list(e)).json()).reports[0].source, null);
  assert.equal((await usage(e)).reports.n, 1);
  assert.equal((await usage(e)).profiles.n, 1);
  assert.ok((await usage(e)).profiles.bytes > 0);
  assert.equal((await purge(e, Date.now() + 181 * DAY)).reports, 1);
  await report(e);
  await wipeUser(e, ana.user);
  assert.equal(rows(e).length, 0);
});

test('direcciones bloqueadas: en los dos idiomas, con acentos, guiones, plurales y dígitos por letras', () => {
  for (const h of ['puta', 'putas', 'p-u-t-a', 'pu-ta', 'put4', 'puta2001', 'la-puta-ama', 'Cabrón', 'm1erda', 'gilipollas',
    'soy-gilipollas', 'hijo-de-puta', 'nazi', 'n4zis', 'fuck', 'fuckyou', 'fu-ck-you', 'sh1t', 'b1tches', '5lut', 'a55hole', 'heil-hitler',
    'b00kreader', 'book-reader', 'adm1n', 's0porte']) assert.ok(blockedHandle(h), h);
});

test('direcciones bloqueadas: ni por subcadena ni con nombres corrientes', () => {
  for (const h of ['computadora', 'disputa', 'reputacion', 'diputado', 'scunthorpe', 'penelope', 'peneira', 'mari-consuelo', 'mariconsuelo',
    'kike', 'dick-francis', 'concha', 'giovanni-verga', 'isis', 'moro', 'nazaret', 'ignazio', 'analia', 'ana-lee', 'cono-sur', 'shitake',
    'spice', 'bastardilla', 'culominas', 'articulo', 'calculo', 'essex', 'peacock', 'hancock', 'nigeria', 'snigger', 'retardo',
    'luis', 'ana', 'libros-es', 'mi-blog', 'ana-docs', 'help-yourself', '455', '7375', 'maria-455', 'ana-1984', '1q84', 'fahrenheit-451',
    'bookreader-fan']) assert.ok(!blockedHandle(h), h);
});

test('direcciones bloqueadas: no se coge una nueva, y quien ya la tenía puede volver a publicar', async () => {
  const { e, ana } = await setup();
  const r = await publish(e, ana.token, 'put4');
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, 'bad_handle');
  e.DB._raw.prepare("UPDATE profiles SET handle = 'put4' WHERE user = ?").run(ana.user);
  assert.equal((await publish(e, ana.token, 'put4')).status, 200);
});
