import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createSyncServer, installSyncServer, seedBookReaderSync, enableSyncPreview, SYNC_URL, type SyncServer } from './bookreader-sync-mock';

// BR-52 · Al borrar un libro, su texto y su índice para agentes salen del servidor aunque la cola
// de book-text.js esté en marcha y ya hubiera leído la lista de libros. El orden se fuerza
// reteniendo una petición de la cola: nada depende de lo rápida que vaya la máquina.

const EPUB = readFileSync(path.join(__dirname, 'test.epub')).toString('base64');

type Ctl = { hold: ((p: string, method: string) => boolean) | null; hit: Promise<void>; release: () => void; offline: boolean };

function controller(): Ctl & { arm: (match: (p: string, method: string) => boolean) => void; intercept: any } {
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
async function boot(page: Page, server: SyncServer, ids: string[], intercept?: any) {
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
const onServer = (page: Page) => page.evaluate(async () => {
  const Provider = await import('/js/sync/provider.js');
  const { BASE } = await import('/js/sync/layout.js');
  const m = await Provider.read(BASE + 'index/manifest.json');
  const paths = (await Provider.list(BASE)).map((f: any) => f.path.slice(BASE.length)).filter((p: string) => /^(text|index\/s)\//.test(p));
  return {
    indexed: Object.keys(m ? JSON.parse(m.content).books : {}).sort(),
    text: [...new Set(paths.map((p: string) => p.replace(/^(text|index\/s)\//, '').split(/[/.]/)[0]))].sort(),
  };
});

const pidOf = (page: Page, rel: string) => page.evaluate(async (rel) => {
  const { BASE } = await import('/js/sync/layout.js');
  const k = await (await import('/js/sync/bookreader-auth.js')).keys();
  return (await import('/js/sync/sync-crypto.js')).pathId(k, BASE + rel);
}, rel);

const backfill = (page: Page) => page.evaluate(async () => { await (await import('/js/sync/book-text.js')).backfill(); });
const removeBooks = (page: Page, ids: string[]) => page.evaluate(async (ids) => {
  const Store = await import('/js/library/store.js');
  for (const id of ids) await Store.deleteBook(id);
}, ids);
const passes = (server: SyncServer) => server.calls.filter((c) => c === 'GET /v1/status').length;

// La cola en marcha, parada justo después de leer la biblioteca (lo siguiente que pide es el
// manifiesto del índice). `done` es la promesa de quien la lanzó
// (dentro de un objeto: devuelta tal cual, `await heldPass` esperaría a que acabase).
async function heldPass(page: Page, ctl: ReturnType<typeof controller>) {
  const pid = await pidOf(page, 'index/manifest.json');
  ctl.arm((p, method) => method === 'GET' && p.endsWith('/' + pid));
  const done = backfill(page);
  await ctl.hit;
  return { done };
}

test('Borrar durante la pasada: al acabar no queda nada suyo, con una sola pasada más', async ({ page }) => {
  const server = await createSyncServer();
  const ctl = controller();
  await boot(page, server, ['uno', 'dos', 'tres', 'queda'], ctl.intercept);
  expect(await onServer(page)).toEqual({ indexed: ['dos', 'queda', 'tres', 'uno'], text: ['dos', 'queda', 'tres', 'uno'] });

  const { done: pass } = await heldPass(page, ctl);
  const before = passes(server);
  await removeBooks(page, ['uno', 'dos', 'tres']);
  ctl.release();
  await pass;
  // El libro que sigue en la biblioteca conserva su texto y su índice.
  expect(await onServer(page)).toEqual({ indexed: ['queda'], text: ['queda'] });
  expect(passes(server) - before).toBe(1);
  // Y ahí se para: sin otra pasada pendiente.
  await page.waitForTimeout(500);
  expect(passes(server) - before).toBe(1);
});

test('Una pasada sin borrados no pide otra', async ({ page }) => {
  const server = await createSyncServer();
  const ctl = controller();
  await boot(page, server, ['uno'], ctl.intercept);
  const { done: pass } = await heldPass(page, ctl);
  const before = passes(server);
  const joined = backfill(page);
  ctl.release();
  await Promise.all([pass, joined]);
  await page.waitForTimeout(500);
  expect(passes(server) - before).toBe(0);
});

test('Un agente borra el libro por MCP y el borrado llega durante la pasada', async ({ page }) => {
  const server = await createSyncServer();
  const ctl = controller();
  const token = await boot(page, server, ['uno', 'queda'], ctl.intercept);
  const { done: pass } = await heldPass(page, ctl);
  const res = await server.worker.fetch(new Request(SYNC_URL + '/mcp', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'delete_books', arguments: { bookIds: ['uno'] } } }),
  }), server.env);
  expect((await res.json()).result.isError ?? false).toBe(false);
  await page.evaluate(async () => (await import('/js/sync/engine.js')).syncNow());
  ctl.release();
  await pass;
  expect(await onServer(page)).toEqual({ indexed: ['queda'], text: ['queda'] });
});

test('Una subida que empezó antes del borrado no deja el texto detrás', async ({ page }) => {
  const server = await createSyncServer();
  const ctl = controller();
  await boot(page, server, ['uno', 'queda'], ctl.intercept);
  // El texto de «uno» cambia: hay que volver a subirlo (como al abrirlo tras una versión nueva).
  const pid = await pidOf(page, 'text/uno.json');
  ctl.arm((p, method) => method === 'PUT' && p.endsWith('/' + pid));
  const up = page.evaluate(async () => {
    localStorage.removeItem('bookreader_sync_text_state');
    await (await import('/js/sync/book-text.js')).upload('uno');
  });
  await ctl.hit;
  await removeBooks(page, ['uno']);
  const pass = backfill(page);
  await page.waitForTimeout(500);   // tiempo de sobra para que una pasada que no espere se adelante
  ctl.release();
  await Promise.all([up, pass]);
  expect(await onServer(page)).toEqual({ indexed: ['queda'], text: ['queda'] });
  // Y con el libro ya borrado, no se vuelve a subir.
  await page.evaluate(async () => (await import('/js/sync/book-text.js')).upload('uno'));
  expect((await onServer(page)).text).toEqual(['queda']);
});

test('Con muchos libros por preparar, el borrado no espera a que acabe la cola', async ({ page }) => {
  const server = await createSyncServer();
  const ctl = controller();
  await boot(page, server, ['uno'], ctl.intercept);
  await page.evaluate(async (b64) => {
    const Store = await import('/js/library/store.js');
    const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    for (const id of ['n1', 'n2', 'n3']) await Store.putBook({ id, title: id, author: 'X', format: 'epub', fileName: id + '.epub', file: buf.buffer.slice(0), size: buf.length, addedAt: Date.now(), progress: 0, status: 'unread', shelfIds: [] });
  }, EPUB);
  const pids = Object.fromEntries(await Promise.all(['uno', 'n1', 'n2', 'n3'].map(async (id) => [await pidOf(page, `text/${id}.json`), id])));
  const order: string[] = [];
  // El primero de la cola, a medias; a partir de aquí se apunta el orden en el servidor.
  ctl.arm((p, method) => method === 'PUT' && !!pids[p.split('/').pop()!]);
  await page.route(SYNC_URL + '/v1/o/**', async (route) => {
    const id = pids[new URL(route.request().url()).pathname.split('/').pop()!];
    if (id && ['PUT', 'DELETE'].includes(route.request().method())) order.push(route.request().method() + ' ' + id);
    await route.fallback();
  });
  const pass = backfill(page);
  await ctl.hit;
  await removeBooks(page, ['uno']);
  ctl.release();
  await pass;
  expect(order.filter((o) => o === 'DELETE uno')).toHaveLength(1);
  expect(order.indexOf('DELETE uno')).toBe(1);   // tras el que estaba a medias, antes que los otros dos
  expect(await onServer(page)).toEqual({ indexed: ['n1', 'n2', 'n3'], text: ['n1', 'n2', 'n3'] });
});

test('«Deshacer» mientras la pasada iba a borrar: el texto no se toca; si ya se borró, vuelve', async ({ page }) => {
  const server = await createSyncServer();
  const ctl = controller();
  await boot(page, server, ['uno', 'queda'], ctl.intercept);
  const deletes = () => server.calls.filter((c) => c.startsWith('DELETE /v1/o/')).length;
  const undo = () => page.evaluate(async (prev) => {
    await (await import('/js/sync/agent-undo.js')).applyUndo({ restore: { uno: prev } });
  }, { title: 'uno', author: 'X', format: 'epub', status: 'unread', shelfIds: [], blob: null });

  await removeBooks(page, ['uno']);
  const before = deletes();
  // La pasada lee la biblioteca (con «uno» borrado) y pide el listado del servidor: ahí se deshace.
  let lists = 0;
  ctl.arm((p, method) => method === 'GET' && p === '/v1/list' && ++lists === 2);
  const pass = backfill(page);
  await ctl.hit;
  await undo();
  ctl.release();
  await pass;
  expect(deletes()).toBe(before);
  expect(await onServer(page)).toEqual({ indexed: ['queda', 'uno'], text: ['queda', 'uno'] });

  // Deshecho cuando ya no estaba en el servidor: la pasada siguiente lo repone, con su índice.
  await removeBooks(page, ['uno']);
  await backfill(page);
  expect(await onServer(page)).toEqual({ indexed: ['queda'], text: ['queda'] });
  await undo();
  await backfill(page);
  expect(await onServer(page)).toEqual({ indexed: ['queda', 'uno'], text: ['queda', 'uno'] });
});

test('Sin red justo después de borrar: se borra al volver la red', async ({ page }) => {
  const server = await createSyncServer();
  const ctl = controller();
  await boot(page, server, ['uno', 'queda'], ctl.intercept);
  const { done: pass } = await heldPass(page, ctl);
  await removeBooks(page, ['uno']);
  ctl.offline = true;
  ctl.release();
  await pass.catch(() => {});
  ctl.offline = false;
  expect((await onServer(page)).text).toEqual(['queda', 'uno']);
  await page.evaluate(async () => {
    (await import('/js/sync/engine.js')).start({ debounceMs: 50 });
    window.dispatchEvent(new Event('online'));
  });
  await expect.poll(() => onServer(page)).toEqual({ indexed: ['queda'], text: ['queda'] });
});

test('La app se cierra justo después de borrar: se borra al abrirla otra vez', async ({ page, context }) => {
  const server = await createSyncServer();
  const ctl = controller();
  await boot(page, server, ['uno', 'queda'], ctl.intercept);
  const { done: pass } = await heldPass(page, ctl);
  pass.catch(() => {});
  await removeBooks(page, ['uno']);
  await page.close();
  const again = await context.newPage();
  await installSyncServer(again, server);
  await enableSyncPreview(again);
  await again.goto('/');
  await expect.poll(() => onServer(again)).toEqual({ indexed: ['queda'], text: ['queda'] });
});

test('Con el espacio lleno, el borrado también se lleva el texto', async ({ page }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno', 'queda']);
  // Entra un libro que ya no cabe: la cola se para por espacio en cada pasada.
  await page.evaluate(async (b64) => {
    const Store = await import('/js/library/store.js');
    const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    await Store.putBook({ id: 'nuevo', title: 'nuevo', author: 'X', format: 'epub', fileName: 'n.epub', file: buf.buffer, size: buf.length, addedAt: Date.now(), progress: 0, status: 'unread', shelfIds: [] });
  }, EPUB);
  // Lleno del todo: el tope es lo que ya hay.
  server.env.DATA_QUOTA_BYTES = String(await page.evaluate(async () => {
    const { used } = await (await import('/js/sync/bookreader-auth.js')).status();
    return used.data + used.versions;
  }));
  await backfill(page);
  expect((await onServer(page)).text).toEqual(['queda', 'uno']);
  await removeBooks(page, ['uno']);
  await backfill(page);
  const left = await onServer(page);
  expect(left.text).toEqual(['queda']);
  expect(left.indexed).toEqual(['queda']);
});

test('Los trozos que dejó una subida cortada también se van con el libro', async ({ page }) => {
  const server = await createSyncServer();
  await boot(page, server, ['uno', 'queda']);
  // Como si la app se hubiera cerrado antes de escribir el índice del texto, que va el último.
  await page.evaluate(async () => {
    const { BASE } = await import('/js/sync/layout.js');
    await (await import('/js/sync/provider.js')).remove(BASE + 'text/uno.json');
  });
  await removeBooks(page, ['uno']);
  await backfill(page);
  expect(await onServer(page)).toEqual({ indexed: ['queda'], text: ['queda'] });
});

// La portada, la miniatura y el fichero bajado se guardan con una ficha leída un rato antes. Si el
// borrado cae en medio, esa copia vieja no puede devolver el libro a la biblioteca.
test('Guardar una ficha leída antes del borrado no resucita el libro; deshacer, sí', async ({ page }) => {
  await page.goto('/');
  const out = await page.evaluate(async () => {
    const Store = await import('/js/library/store.js');
    await Store.putBook({ id: 'uno', title: 'uno', author: 'X', format: 'epub', fileName: 'u.epub', file: new Uint8Array(8).buffer, size: 8, addedAt: 1, progress: 0, status: 'unread', shelfIds: [] });
    const old = await Store.getRaw('uno');
    await new Promise((r) => setTimeout(r, 5));
    await Store.deleteBook('uno');
    await Store.putBook({ ...old, cover: 'data:,x' }, { stamp: false });
    const after = !!(await Store.getBook('uno'));
    await new Promise((r) => setTimeout(r, 5));
    await (await import('/js/sync/agent-undo.js')).applyUndo({ restore: { uno: { title: 'uno', format: 'epub', blob: null } } });
    const undone = !!(await Store.getBook('uno'));
    await Store.deleteBook('uno');
    await Store.putBook({ ...old, deleted: false, deletedAt: 0 });   // reimportar
    return { after, undone, imported: !!(await Store.getBook('uno')) };
  });
  expect(out).toEqual({ after: false, undone: true, imported: true });
});
