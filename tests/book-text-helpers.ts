import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { installSyncServer, seedBookReaderSync, enableSyncPreview, type SyncServer } from './bookreader-sync-mock';

// Lo común de los specs del texto para agentes en el sync (book-text-delete y book-text-last-agent).

export const EPUB = readFileSync(path.join(__dirname, 'test.epub')).toString('base64');

export type Ctl = { hold: ((p: string, method: string) => boolean) | null; hit: Promise<void>; release: () => void; offline: boolean };

export function controller(): Ctl & { arm: (match: (p: string, method: string) => boolean) => void; intercept: any } {
  let onHit = () => {};
  let gate = Promise.resolve();
  const c: any = {
    hold: null, hit: Promise.resolve(), release: () => {}, offline: false,
    arm(match) {
      c.hold = match;
      c.hit = new Promise<void>((r) => { onHit = r; });
      gate = new Promise<void>((r) => { c.release = r; });
    },
    async intercept(route, p, method) {
      if (c.offline) { await route.abort(); return true; }
      if (c.hold && c.hold(p, method)) { c.hold = null; onHit(); await gate; }
    },
  };
  return c;
}

// Un equipo con `ids` en la biblioteca, un agente que lee texto y todo subido e indexado.
export async function boot(page: Page, server: SyncServer, ids: string[], intercept?: any) {
  await installSyncServer(page, server, intercept);
  await enableSyncPreview(page);
  await seedBookReaderSync(page);
  await page.goto('/');
  return page.evaluate(async ({ ids, b64 }) => {
    const E = await import('/js/sync/engine.js');
    // Sin sync por su cuenta tras cada cambio: cada test dice cuándo se sincroniza.
    E.start({ debounceMs: 600000 });
    await (await import('/js/sync/bookreader-auth.js')).enable({ firstDevice: true });
    const Store = await import('/js/library/store.js');
    const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    for (const id of ids) await Store.putBook({ id, title: id, author: 'X', format: 'epub', fileName: id + '.epub', file: buf.buffer.slice(0), size: buf.length, addedAt: Date.now(), progress: 0, status: 'unread', shelfIds: [] });
    await E.syncNow();
    const { token } = await (await import('/js/sync/bookreader-auth.js')).createMcpToken('Claude', { scopes: ['text', 'delete'] });
    // El motor sincroniza solo una vez al arrancar (engine.js · startDelayMs), y al acabar lanza la
    // cola: se deja pasar aquí para que no se cuele en la cuenta de pasadas.
    await new Promise((r) => setTimeout(r, Math.max(0, 2500 - performance.now())));
    await E.syncNow();
    const BT = await import('/js/sync/book-text.js');
    await BT.backfill();
    await BT.backfill();
    return token as string;
  }, { ids, b64: EPUB });
}

// Qué libros tienen algo en el servidor: texto (con sus trozos), almacén del índice o manifiesto.
export const onServer = (page: Page) => page.evaluate(async () => {
  const Provider = await import('/js/sync/provider.js');
  const { BASE } = await import('/js/sync/layout.js');
  const m = await Provider.read(BASE + 'index/manifest.json');
  const paths = (await Provider.list(BASE)).map((f: any) => f.path.slice(BASE.length)).filter((p: string) => /^(text|index\/s)\//.test(p));
  return {
    indexed: Object.keys(m ? JSON.parse(m.content).books : {}).sort(),
    text: [...new Set(paths.map((p: string) => p.replace(/^(text|index\/s)\//, '').split(/[/.]/)[0]))].sort(),
  };
});

export const pidOf = (page: Page, rel: string) => page.evaluate(async (rel) => {
  const { BASE } = await import('/js/sync/layout.js');
  const k = await (await import('/js/sync/bookreader-auth.js')).keys();
  return (await import('/js/sync/sync-crypto.js')).pathId(k, BASE + rel);
}, rel);

export const backfill = (page: Page) => page.evaluate(async () => { await (await import('/js/sync/book-text.js')).backfill(); });
export const removeBooks = (page: Page, ids: string[]) => page.evaluate(async (ids) => {
  const Store = await import('/js/library/store.js');
  for (const id of ids) await Store.deleteBook(id);
}, ids);

// A partir de aquí, el servidor contesta como el Worker anterior a BR-53: el listado no dice si hay
// agentes, no sabe quitar textos y no mira qué se sube.
export function asOldWorker(server: SyncServer) {
  const now = server.worker;
  server.worker = {
    async fetch(req, env) {
      const url = new URL(req.url);
      if (url.pathname === '/v1/agent-text/drop') return new Response('{"error":"not_found"}', { status: 404, headers: { 'Access-Control-Allow-Origin': req.headers.get('Origin') || '*' } });
      url.search = '';
      const body = ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : await req.arrayBuffer();
      const res = await now.fetch(new Request(url, { method: req.method, headers: req.headers, body }), env);
      if (url.pathname !== '/v1/list' || !res.ok) return res;
      const { bookText, ...rest } = await res.json() as any;
      return new Response(JSON.stringify(rest), { status: res.status, headers: res.headers });
    },
  };
}
