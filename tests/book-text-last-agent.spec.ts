import { test, expect, type Browser, type Page } from '@playwright/test';
import { createSyncServer, installSyncServer, seedBookReaderSync, enableSyncPreview, SYNC_URL, type SyncServer } from './bookreader-sync-mock';
import { EPUB, controller, boot, onServer, pidOf, backfill, asOldWorker } from './book-text-helpers';

// BR-53 · Sin ningún agente con permiso de texto, ningún equipo sube el texto de los libros y en el
// servidor no queda ni texto ni índice. Lo demás (libros, notas, mazos) no se toca.

const NOTHING = { indexed: [], text: [] };

// Todo lo que hay en el servidor para agentes, y lo que no lo es.
const files = (page: Page) => page.evaluate(async () => {
  const { BASE } = await import('/js/sync/layout.js');
  const all = (await (await import('/js/sync/provider.js')).list(BASE)).map((f: any) => f.path.slice(BASE.length)).sort();
  const agent = (p: string) => /^(text|index)\//.test(p);
  return { agent: all.filter(agent), rest: all.filter((p: string) => !agent(p)) };
});
const revoke = (page: Page, name?: string) => page.evaluate(async (name) => {
  const A = await import('/js/sync/bookreader-auth.js');
  for (const t of await A.mcpTokens()) if (!name || t.name === name) await A.revokeMcpToken(t.id);
}, name);
const connect = (page: Page, name: string, scopes: string[]) => page.evaluate(async ({ name, scopes }) => {
  await (await import('/js/sync/bookreader-auth.js')).createMcpToken(name, { scopes });
}, { name, scopes });
const sync = async (page: Page) => {
  await page.evaluate(async () => (await import('/js/sync/engine.js')).syncNow());
  await backfill(page);
};
const addBook = (page: Page, id: string) => page.evaluate(async ({ id, b64 }) => {
  const Store = await import('/js/library/store.js');
  const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  await Store.putBook({ id, title: id, author: 'X', format: 'epub', fileName: id + '.epub', file: buf.buffer, size: buf.length, addedAt: Date.now(), progress: 0, status: 'unread', shelfIds: [] });
}, { id, b64: EPUB });
// Otro equipo de la misma cuenta, con los mismos libros.
async function device(browser: Browser, server: SyncServer, first: Page, intercept?: any) {
  const key = await first.evaluate(() => localStorage.getItem('bookreader_sync_key'));
  const context = await browser.newContext();
  await installSyncServer(context, server, intercept);
  await enableSyncPreview(context);
  await seedBookReaderSync(context);
  await context.addInitScript((k) => { if (!localStorage.getItem('bookreader_sync_key')) localStorage.setItem('bookreader_sync_key', k!); }, key);
  const page = await context.newPage();
  await page.goto('/');
  await page.evaluate(async () => {
    (await import('/js/sync/engine.js')).start({ debounceMs: 600000 });
    await new Promise((r) => setTimeout(r, Math.max(0, 2500 - performance.now())));
  });
  await sync(page);
  return page;
}

test('Al retirar el último agente con permiso de texto, su texto y su índice salen del servidor; lo demás no', async ({ page }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno', 'dos']);
  const before = await files(page);
  expect(before.agent.length).toBeGreaterThan(4);
  await revoke(page);
  await sync(page);
  expect(await files(page)).toEqual({ agent: [], rest: before.rest });
  // En local todo sigue: los libros y su texto, con el que se estudia y se busca.
  expect(await page.evaluate(async () => {
    const [Store, DB] = await Promise.all([import('/js/library/store.js'), import('/js/ai/db.js')]);
    return Promise.all(['uno', 'dos'].map(async (id) => !!(await Store.getBook(id)) && !!(await DB.get('bookText', id))));
  })).toEqual([true, true]);
});

test('El equipo que creó el agente deja de subir el texto de los libros nuevos', async ({ page }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno']);
  await revoke(page);
  await addBook(page, 'nuevo');
  const pid = await pidOf(page, 'text/nuevo.json');
  let puts = 0;
  await page.route(SYNC_URL + '/v1/o/**', async (route) => {
    if (route.request().method() === 'PUT' && route.request().url().includes(pid)) puts++;
    await route.fallback();
  });
  await sync(page);
  expect(puts).toBe(0);
  expect((await onServer(page)).text).not.toContain('nuevo');
});

const DROP = '/v1/agent-text/drop';
const drops = (server: SyncServer) => server.calls.filter((c) => c === 'POST ' + DROP).length;
// Un agente lee el libro entero y lo encuentra buscando en toda la biblioteca.
async function agentReads(page: Page, server: SyncServer, id: string) {
  const token = await page.evaluate(async () => (await (await import('/js/sync/bookreader-auth.js')).createMcpToken('Lector', { scopes: ['text'] })).token);
  const call = async (name: string, args: any) => {
    const res = await server.worker.fetch(new Request(SYNC_URL + '/mcp', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    }), server.env);
    const r = (await res.json()).result;
    expect(r.isError ?? false, r.content[0].text).toBe(false);
    return JSON.parse(r.content[0].text);
  };
  const toc = await call('get_toc', { bookId: id });
  let text = '';
  for (const c of toc.chapters) text += (await call('read_chapter', { bookId: id, chapter: c.index })).text;
  const word = text.match(/[a-záéíóúñ]{9,}/)![0];
  return { chapters: toc.chapters.length, found: (await call('search_library', { query: word })).books.map((b: any) => b.bookId) };
}

test('Con otro agente que aún lee el texto no se borra nada; uno sin ese permiso no lo retiene', async ({ page }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno']);
  await connect(page, 'Otro', ['text']);
  await connect(page, 'Sin texto', ['write', 'library']);
  await backfill(page);
  const before = await files(page);
  await revoke(page, 'Claude');
  await sync(page);
  expect(await files(page)).toEqual(before);
  expect(drops(server)).toBe(0);
  await revoke(page, 'Otro');
  await sync(page);
  expect(await files(page)).toEqual({ agent: [], rest: before.rest });
});

test('Cuando el permiso caduca, y en una cuenta que ya estaba sin agentes: se va al abrir la app, y ya no se pregunta más', async ({ page, browser }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno']);
  server.env.DB._raw.exec('UPDATE mcp_tokens SET expires_at = 1');
  const other = await device(browser, server, page);   // recién abierta, sin tocar nada
  expect(await onServer(other)).toEqual(NOTHING);
  expect((await files(other)).agent).toEqual([]);
  // Y el equipo que lo creó se entera con su sync, sin volver a subir nada.
  await sync(page);
  expect((await files(page)).agent).toEqual([]);
  const idle = server.calls.length;
  await backfill(page);
  await backfill(page);
  expect(server.calls.length).toBe(idle);
});

for (const what of ['text/nuevo/search.txt', 'text/nuevo.json', 'index/manifest.json']) {
  test(`Otro equipo estaba subiendo (${what}) cuando se retiró: el servidor ya no lo admite`, async ({ page, browser }) => {
    const server = await createSyncServer();
    await boot(page, server, ['uno']);
    const ctl = controller();
    const other = await device(browser, server, page, ctl.intercept);
    await addBook(other, 'nuevo');
    const pid = await pidOf(other, what);
    ctl.arm((p, method) => method === 'PUT' && p.endsWith('/' + pid));
    const pass = backfill(other);
    await ctl.hit;
    await revoke(page);
    await sync(page);
    expect((await files(page)).agent).toEqual([]);
    ctl.release();
    await pass;
    expect((await files(page)).agent).toEqual([]);
    expect(await other.evaluate(async () => !!(await (await import('/js/library/store.js')).getBook('nuevo')))).toBe(true);
  });
}

test('Un equipo que vuelve sin conexión y con la marca antigua no sube nada', async ({ page, browser }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno']);
  const ctl = controller();
  const other = await device(browser, server, page, ctl.intercept);
  ctl.offline = true;
  await addBook(other, 'nuevo');
  await revoke(page);
  await sync(page);
  // La app se abre otra vez con lo que dejó una v311: su marca y una sesión que aún dice que hay agente.
  await other.evaluate(() => localStorage.setItem('bookreader_sync_book_text', 'true'));
  expect(await other.evaluate(() => JSON.parse(localStorage.getItem('bookreader_sync_token')!).bookText)).toBe(true);
  await other.reload();
  let tries = 0;
  other.on('request', (q) => { if (q.method() === 'PUT' && q.url().includes('agentText=1')) tries++; });
  ctl.offline = false;
  await sync(other);
  await sync(other);
  expect((await files(other)).agent).toEqual([]);
  expect(tries).toBe(0);   // ni lo intenta: el listado del sync ya le dice que no hay agentes
  expect(await other.evaluate(() => localStorage.getItem('bookreader_sync_book_text'))).toBe(null);
});

test('Sin red, con un fallo del servidor o con la sesión caducada no se borra nada; al arreglarse, sí', async ({ page }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno']);
  const before = await files(page);
  // Nada de esto es un «no hay agentes», aunque de verdad ya no los haya.
  server.env.DB._raw.exec('DELETE FROM mcp_tokens');
  let answer: { status: number; body: string } | 'abort' = 'abort';
  await page.route(SYNC_URL + '/v1/{list,sync-token}', async (route) => {
    if (answer === 'abort') await route.abort();
    else await route.fulfill({ ...answer, headers: { 'Access-Control-Allow-Origin': new URL(page.url()).origin } });
  });
  for (const a of ['abort', { status: 503, body: '{"error":"unavailable"}' }, { status: 401, body: '{"error":"unauthorized"}' }, { status: 403, body: '{"error":"lapsed"}' }] as const) {
    answer = a;
    await page.evaluate(async () => { await (await import('/js/sync/engine.js')).syncNow(); });
    await page.evaluate(async () => { await (await import('/js/sync/book-text.js')).backfill().catch(() => {}); });
  }
  expect(drops(server)).toBe(0);
  await page.unroute(SYNC_URL + '/v1/{list,sync-token}');
  const still = await page.evaluate(async () => (await import('/js/sync/bookreader-auth.js')).status());
  expect(still.objects).toBe(before.agent.length + before.rest.length + 1);   // +1: el control de la clave
  await sync(page);
  expect((await files(page)).agent).toEqual([]);
});

test('Un corte a medias se acaba en el sync siguiente', async ({ page }) => {
  const server = await createSyncServer();
  const ctl = controller();
  await boot(page, server, ['uno', 'dos'], ctl.intercept);
  // R2 falla tras quitar las filas: para la app ha sido un error, y nada queda a la vista.
  const del = server.env.SYNC.delete;
  server.env.SYNC.delete = async () => { server.env.SYNC.delete = del; throw new Error('R2'); };
  await revoke(page);
  await backfill(page);
  await sync(page);
  expect((await files(page)).agent).toEqual([]);
  // Lo que R2 no llegó a borrar queda para la purga diaria, que no deja ni un byte.
  const { purge } = await import('../workers/sync/src/index.js') as any;
  await purge(server.env, Date.now() + 25 * 3600 * 1000);
  const rows = server.env.DB._raw.prepare('SELECT key, state FROM blobs').all();
  expect([...server.env.SYNC._m.keys()].sort()).toEqual(rows.map((r: any) => r.key).sort());
  // Vivo solo queda lo que no es para agentes (+1: el control de la clave).
  expect(rows.filter((r: any) => r.state === 'live').length).toBe((await files(page)).rest.length + 1);
  expect(rows.filter((r: any) => r.state === 'pending')).toEqual([]);
});

test('Un agente nuevo justo cuando se iba a borrar: no se borra', async ({ page, browser }) => {
  const server = await createSyncServer();
  const ctl = controller();
  await boot(page, server, ['uno'], ctl.intercept);
  const other = await device(browser, server, page);
  const before = await files(page);
  ctl.arm((p) => p === DROP);
  await revoke(page);
  await ctl.hit;
  await connect(other, 'Nuevo', ['text']);
  await backfill(other);
  ctl.release();
  await backfill(page);
  expect(await files(page)).toEqual(before);
  expect((await agentReads(page, server, 'uno')).found).toEqual(['uno']);
});

test('Un agente nuevo después de borrar: el texto y el índice vuelven enteros, también creándolo en otro equipo', async ({ page, browser }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno', 'dos']);
  const other = await device(browser, server, page);
  const names = (f: { agent: string[] }) => f.agent.filter((p) => !p.startsWith('index/d/'));
  const before = names(await files(page));
  await revoke(page);
  await sync(page);
  expect((await files(page)).agent).toEqual([]);
  // En este mismo equipo, sin esperar a un sync.
  await connect(page, 'Nuevo', ['text']);
  await backfill(page);
  expect(names(await files(page))).toEqual(before);
  expect(await agentReads(page, server, 'dos')).toMatchObject({ found: expect.arrayContaining(['dos']) });
  // Y con el agente creado en otro equipo que ya se ha cerrado: a este le basta su propio sync.
  await revoke(page);
  await sync(page);
  expect((await files(page)).agent).toEqual([]);
  await other.route(SYNC_URL + '/v1/o/**', (route) => route.abort());
  await connect(other, 'Desde otro', ['text']);
  await other.context().close();
  await sync(page);
  expect(names(await files(page))).toEqual(before);
});

test('Un agente nuevo mientras la cola está quitando los textos: al acabar están otra vez', async ({ page }) => {
  const server = await createSyncServer();
  const ctl = controller();
  await boot(page, server, ['uno'], ctl.intercept);
  await revoke(page);
  // El borrado ya ocurrió en el servidor, pero la app aún no tiene la respuesta.
  await page.evaluate(async () => { await (await import('/js/sync/book-text.js')).backfill(); });
  await connect(page, 'A', ['text']);
  await backfill(page);
  let late: () => void = () => {};
  const held = new Promise<void>((r) => { late = r; });
  let arrived: () => void = () => {};
  const done = new Promise<void>((r) => { arrived = r; });
  await page.route(SYNC_URL + DROP, async (route) => {
    const res = await server.worker.fetch(new Request(route.request().url(), { method: 'POST', headers: await route.request().allHeaders(), body: route.request().postData()! }), server.env);
    arrived();
    await held;
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers as any), body: await res.text() });
  });
  await revoke(page);
  await done;
  await connect(page, 'B', ['text']);
  late();
  await backfill(page);
  expect(await onServer(page)).toEqual({ indexed: ['uno'], text: ['uno'] });
});

test('Solo lectura (suscripción caducada): no se intenta borrar', async ({ page }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno']);
  server.env.DB._raw.exec('DELETE FROM mcp_tokens');
  await page.evaluate(async () => {
    await (await import('/js/sync/engine.js')).syncNow();
    const k = 'bookreader_sync_token';
    localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)!), readOnly: true }));
  });
  const n = drops(server);
  await backfill(page);
  expect(drops(server)).toBe(n);
});

test('Con un Worker anterior, que no dice si hay agentes: el texto de los libros vivos se queda', async ({ page }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno']);
  const before = await files(page);
  asOldWorker(server);
  await revoke(page);
  await sync(page);
  expect(await files(page)).toEqual(before);
});

test('Al revocar, el aviso dice que se borra el texto solo si es el último que lo lee', async ({ page }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno']);
  await connect(page, 'Otro', ['text']);
  await page.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
  const row = (name: string) => page.locator('#appset-br-agents .appset-link', { hasText: name });
  await expect(page.locator('#appset-br-text')).toBeVisible();
  await row('Otro').locator('[data-act="revoke"]').click();
  await expect(page.locator('.dlg-overlay')).toContainText('dejará de poder leer');
  await expect(page.locator('.dlg-overlay')).not.toContainText('se borra del servidor');
  await page.locator('.dlg-overlay .dlg-ok').click();
  await expect(row('Otro')).toHaveCount(0);
  await row('Claude').locator('[data-act="revoke"]').click();
  await expect(page.locator('.dlg-overlay')).toContainText('ese texto se borra del servidor; tus libros y notas se quedan.');
  await page.locator('.dlg-overlay .dlg-ok').click();
  await expect(row('Claude')).toHaveCount(0);
  await expect(page.locator('#appset-br-text')).toBeHidden();
  await expect.poll(async () => (await files(page)).agent).toEqual([]);
});
