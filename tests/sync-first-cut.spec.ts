import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';
import { createSyncServer, installSyncServer, seedBookReaderSync, SYNC_URL } from './bookreader-sync-mock';
import { createDriveState, installDriveMocks, seedDriveToken } from './drive-mock';

// BR-56 · La app se cierra (o se va la red) a mitad de la primera sincronización.
//
// El motor escribe los libros, la biblioteca, las portadas, los ajustes y, el último, el manifest.
// Aquí se corta en CADA una de esas escrituras, de dos maneras: la petición no llega a salir, o
// llega y se pierde la respuesta (el servidor tiene el fichero y el dispositivo no lo sabe). Después
// se reabre y todo tiene que acabar bien, sin perder nada, con los dos proveedores.

const X = 'a'.repeat(64);
const Y = 'b'.repeat(64);
const Z = 'c'.repeat(64);

type Hook = (n: number, phase: 'antes' | 'despues') => Promise<'cortar' | '412' | void>;
// Un «mundo» = un servidor (el Worker de verdad o el Drive simulado) y los dispositivos que lo usan.
// `gate.hook` se llama con cada escritura del motor, numerada desde que se pone.
type Gate = { hook: Hook | null; n: number; dead: boolean };
type Device = { ctx: BrowserContext; gate: Gate; page: Page };
// `before`: lo que ya tenía el dispositivo antes de emparejarse. Emparejarse lanza su propio ciclo, así
// que lo que se escriba después compite con él.
type World = { device: (link?: string, before?: (p: Page) => Promise<void>) => Promise<Device>; reopen: (d: Device) => Promise<void>; link: (p: Page) => Promise<string> };

const isWrite = (url: string, method: string) =>
  (url.startsWith(SYNC_URL + '/v1/o/') && method === 'PUT')
  || (url.includes('/upload/drive/v3/files') && (method === 'POST' || method === 'PATCH'));

// Va por delante de las rutas del servidor: decide si la petición sale, y si su respuesta vuelve.
async function installGate(ctx: BrowserContext, gate: Gate, serve: (route: any) => Promise<void>) {
  for (const glob of [SYNC_URL + '/**', 'https://www.googleapis.com/**']) {
    await ctx.route(glob, async (route) => {
      const r = route.request();
      if (gate.dead) return route.abort().catch(() => {});
      if (!gate.hook || !isWrite(r.url(), r.method())) return route.fallback();
      const n = ++gate.n;
      const before = await gate.hook(n, 'antes');
      if (before === 'cortar') { gate.dead = true; return route.abort(); }
      if (before === '412') return route.fulfill({ status: 412, headers: { 'Access-Control-Allow-Origin': '*' }, json: { error: 'precondition_failed' } });
      // Lo sirve el servidor, y la respuesta pasa antes por aquí.
      let out: any = null;
      await serve({ request: () => r, fulfill: async (o: any) => { out = o; }, abort: async () => {} });
      if ((await gate.hook(n, 'despues')) === 'cortar') { gate.dead = true; return route.abort(); }
      return route.fulfill(out);
    });
  }
}

// La función de ruta que instalan los mocks, sacada de `installX` para poder llamarla desde la puerta.
async function handlerOf(install: (t: any) => Promise<unknown>, glob: string) {
  let h: any = null;
  await install({ route: async (g: string, fn: any) => { if (g.startsWith(glob)) h = fn; } });
  return h as (route: any) => Promise<void>;
}

async function bookreader(browser: Browser): Promise<World> {
  const server = await createSyncServer();
  const serve = await handlerOf((t) => installSyncServer(t, server), SYNC_URL);
  return {
    link: (p) => p.evaluate(async () => (await (await import('/js/sync/bookreader-auth.js')).createPairCode()).link),
    async device(link, before) {
      const ctx = await browser.newContext();
      const gate: Gate = { hook: null, n: 0, dead: false };
      await installSyncServer(ctx, server);
      await installGate(ctx, gate, serve);
      await seedBookReaderSync(ctx);
      if (before) await prepare(ctx, before);
      const page = await ctx.newPage();
      await quiet(page);
      await page.goto('/' + (link ? link.slice(link.indexOf('#')) : ''));
      if (link) await expect.poll(() => page.evaluate(() => !!localStorage.getItem('bookreader_sync_key'))).toBe(true);
      return { ctx, gate, page };
    },
    reopen,
  };
}

async function drive(browser: Browser): Promise<World> {
  const state = createDriveState();
  const serve = await handlerOf((t) => installDriveMocks(t, state), 'https://www.googleapis.com/');
  return {
    link: async () => '',
    async device(_link, before) {
      const ctx = await browser.newContext();
      const gate: Gate = { hook: null, n: 0, dead: false };
      await installDriveMocks(ctx, state);
      await installGate(ctx, gate, serve);
      await seedDriveToken(ctx);
      if (before) await prepare(ctx, before);
      const page = await ctx.newPage();
      await quiet(page);
      await page.goto('/');
      return { ctx, gate, page };
    },
    reopen,
  };
}

// Sin el sync del arranque: aquí los ciclos los lanza el test, y así se cuentan las escrituras.
async function quiet(page: Page) {
  await page.addInitScript(() => {
    const real = window.setTimeout;
    (window as any).setTimeout = (fn: any, ms?: number, ...a: any[]) => (ms === 1500 || ms === 4000 ? 0 : real(fn, ms, ...a));
  });
}

async function prepare(ctx: BrowserContext, before: (p: Page) => Promise<void>) {
  const page = await ctx.newPage();
  await quiet(page);
  await page.goto('/');
  await before(page);
  await page.close();
}

async function reopen(d: Device) {
  await d.page.close();
  Object.assign(d.gate, { hook: null, n: 0, dead: false });
  d.page = await d.ctx.newPage();
  await quiet(d.page);
  await d.page.goto('/');
}

const WORLDS: Record<string, (b: Browser) => Promise<World>> = { BookReader: bookreader, Drive: drive };

const sync = (p: Page) => p.evaluate(async () => (await import('/js/sync/engine.js')).syncNow());
const activate = (p: Page) => p.evaluate(async () => {
  const P = await import('/js/sync/provider.js');
  if (P.activeId() === 'bookreader') await (await import('/js/sync/bookreader-auth.js')).enable({ firstDevice: true });
});
const diag = (p: Page) => p.evaluate(async () => (await import('/js/sync/engine.js')).getDiag());

// Un libro en la biblioteca con un subrayado, una nota de la libreta y el progreso.
async function read(p: Page, id: string, who: string, page = 1) {
  await p.evaluate(async ({ id, who, page }) => {
    const S: any = await import('/js/library/store.js');
    const H: any = await import('/js/highlights.js');
    const DB: any = await import('/js/ai/db.js');
    const title = 'Libro ' + id[0];
    if (!(await S.getRaw(id))) await S.putBook({ id, title, author: '', origTitle: title, format: 'epub', addedAt: Date.now(), status: 'unread', progress: 0, shelfIds: [] });
    H.setBook(id);
    H.add(`epubcfi(/6/${2 * who.length}!/4/2)`, 'subrayado ' + who, '#ffeb3b', 'c1', '');
    const convo = await DB.createConvo(id, 'free', 'objetivo ' + who);
    await DB.addNote(convo.id ?? convo, 'notes', 'nota ' + who);
    localStorage.setItem('bookreader_pdfLastPage_' + id, JSON.stringify(page));
    localStorage.setItem('bookreader_pdfLastPageAt_' + id, JSON.stringify(Date.now()));
  }, { id, who, page });
}

async function has(p: Page, id: string) {
  return p.evaluate(async ({ id }) => {
    const S: any = await import('/js/library/store.js');
    const DB: any = await import('/js/ai/db.js');
    const convos = (await DB.getAll('convos')).filter((c: any) => c.bookId === id).map((c: any) => c.id);
    return {
      book: !!(await S.getBook(id)),
      highlights: JSON.parse(localStorage.getItem('bookreader_highlights_' + id) || '[]').filter((h: any) => !h.deleted).map((h: any) => h.text).sort(),
      notes: (await DB.getAll('notes')).filter((n: any) => convos.includes(n.convoId) && !n.deleted).map((n: any) => n.content).sort(),
      page: JSON.parse(localStorage.getItem('bookreader_pdfLastPage_' + id) || '0'),
    };
  }, { id });
}
const of = (who: string[], page = 1) => ({ book: true, highlights: who.map((w) => 'subrayado ' + w).sort(), notes: who.map((w) => 'nota ' + w).sort(), page });

// Reabrir acaba bien a la primera, el ciclo siguiente no tiene nada que subir y otro equipo lo ve todo.
async function endsWell(w: World, d: Device, books: Record<string, any>) {
  await w.reopen(d);
  expect(await sync(d.page), JSON.stringify(await diag(d.page))).not.toBe('error');
  expect(await sync(d.page)).toMatchObject({ pushed: 0 });
  const other = await w.device(await w.link(d.page));
  expect(await sync(other.page)).not.toBe('error');
  for (const [id, want] of Object.entries(books)) {
    expect(await has(d.page, id)).toEqual(want);
    expect(await has(other.page, id)).toEqual(want);
  }
  await other.ctx.close();
  await d.ctx.close();
}

for (const [name, world] of Object.entries(WORLDS)) {
  test.describe(`BR-56 · ${name}: el sync se corta a medias`, () => {
    test.slow();

    for (const phase of ['antes', 'despues'] as const) {
      const how = phase === 'antes' ? 'antes de que salga' : 'cuando ya llegó y se pierde la respuesta';

      test(`primera sincronización cortada en cada escritura, ${how}`, async ({ browser }) => {
        // Dos libros + biblioteca + portadas + ajustes + manifest. Si el motor escribe algo más, aquí
        // se ve y hay que alargar el recorrido.
        let writes = 99;
        for (let cut = 1; cut <= writes; cut++) await test.step(`corte en la escritura ${cut}`, async () => {
          const w = await world(browser);
          if (cut === 1) {
            const full = await w.device();
            await read(full.page, X, 'PC', 7); await read(full.page, Y, 'PC');
            await activate(full.page);
            full.gate.hook = async () => {};
            await sync(full.page);
            writes = full.gate.n;
            expect(writes).toBe(6);
            await full.ctx.close();
          }
          const w2 = cut === 1 ? await world(browser) : w;
          const d = await w2.device();
          await read(d.page, X, 'PC', 7); await read(d.page, Y, 'PC');
          await activate(d.page);
          d.gate.hook = async (n, ph) => (n === cut && ph === phase ? 'cortar' : undefined);
          expect(await sync(d.page)).toBe('error');
          expect(d.gate.dead).toBe(true);
          await endsWell(w2, d, { [X]: of(['PC'], 7), [Y]: of(['PC']) });
        });
      });

      test(`un libro nuevo con el sync en marcha, cortado en cada escritura, ${how}`, async ({ browser }) => {
        let cuts = 0;
        for (let cut = 1; cut < 9; cut++) {
          const w = await world(browser);
          const d = await w.device();
          await read(d.page, X, 'PC', 7);
          await activate(d.page);
          expect(await sync(d.page)).not.toBe('error');
          await read(d.page, Z, 'nuevo', 3);
          d.gate.hook = async (n, ph) => (n === cut && ph === phase ? 'cortar' : undefined);
          const r = await sync(d.page);
          if (!d.gate.dead) { expect(r).not.toBe('error'); await d.ctx.close(); break; }
          cuts++;
          await endsWell(w, d, { [X]: of(['PC'], 7), [Z]: of(['nuevo'], 3) });
        }
        expect(cuts).toBeGreaterThanOrEqual(3);   // el libro, la biblioteca y el manifest, como poco
      });
    }

    test('otro equipo sube el mismo libro mientras el primero sigue cortado: no se pierde nada de ninguno', async ({ browser }) => {
      const w = await world(browser);
      const a = await w.device();
      await read(a.page, X, 'PC', 7);
      await activate(a.page);
      const link = await w.link(a.page);
      a.gate.hook = async (n, ph) => (n === 1 && ph === 'despues' ? 'cortar' : undefined);
      expect(await sync(a.page)).toBe('error');
      const b = await w.device(link, (p) => read(p, X, 'movil', 9));

      // El móvil ya ve lo del PC, aunque este no llegara a subir el manifest, y no lo pisa.
      expect(await sync(b.page)).not.toBe('error');
      expect(await has(b.page, X)).toEqual(of(['PC', 'movil'], 9));
      await b.ctx.close();
      await endsWell(w, a, { [X]: of(['PC', 'movil'], 9) });
    });

    test('dos equipos crean el mismo libro entre el listado y la escritura: se lee, se fusiona y se sube', async ({ browser }) => {
      const w = await world(browser);
      const a = await w.device();
      await activate(a.page);
      const b = await w.device(await w.link(a.page));
      expect(await sync(b.page)).not.toBe('error');   // que acabe antes el ciclo del emparejamiento
      await read(a.page, X, 'PC', 7); await read(a.page, Y, 'PC');
      await b.page.waitForTimeout(20);
      await read(b.page, X, 'movil', 9);
      a.gate.hook = async (n, ph) => {
        if (n === 1 && ph === 'antes') expect(await sync(b.page)).not.toBe('error');
      };
      expect(await sync(a.page)).not.toBe('error');
      expect(await has(a.page, X)).toEqual(of(['PC', 'movil'], 9));
      await b.ctx.close();
      await endsWell(w, a, { [X]: of(['PC', 'movil'], 9), [Y]: of(['PC']) });
    });
  });
}

test.describe('BR-56 · un 412 que no se resuelve', () => {
  test('un libro atascado no para a los demás, el error se entiende y no hay bucle de peticiones', async ({ browser }) => {
    const w = await bookreader(browser);
    const d = await w.device();
    await read(d.page, X, 'PC', 7); await read(d.page, Y, 'PC');
    await activate(d.page);
    const stuck: string = await d.page.evaluate(async (id) => {
      const C = await import('/js/sync/sync-crypto.js');
      const A = await import('/js/sync/bookreader-auth.js');
      return C.pathId(await A.keys(), 'bookreader/books/' + id + '.json');
    }, X);
    let all = 0, puts = 0, closed = true;
    await d.ctx.route(SYNC_URL + '/**', async (route) => {
      const r = route.request();
      all++;
      if (r.method() !== 'PUT' || !r.url().includes(stuck)) return route.fallback();
      puts++;
      return closed
        ? route.fulfill({ status: 412, headers: { 'Access-Control-Allow-Origin': '*' }, json: { error: 'precondition_failed' } })
        : route.fallback();
    });

    expect(await sync(d.page)).toBe('error');
    expect(puts).toBe(3);
    const msg = (await diag(d.page)).lastError;
    expect(msg).toContain('Libro a');
    expect(msg).toContain('El resto está sincronizado');
    expect(msg).not.toMatch(/Precondition|412/);
    const after = all;
    await d.page.waitForTimeout(3000);
    expect(all).toBe(after);

    // Lo demás sí está: otro equipo lo recibe, y ya se puede conectar un agente (pide el manifest).
    const other = await w.device(await w.link(d.page));
    await sync(other.page);
    expect(await has(other.page, Y)).toEqual(of(['PC']));
    expect(await d.page.evaluate(async () => (await (await import('/js/sync/bookreader-auth.js')).createMcpToken('agente')).token)).toMatch(/^br-mcp-/);
    await other.ctx.close();

    // En cuanto deja de chocar, sube solo.
    closed = false;
    await endsWell(w, d, { [X]: of(['PC'], 7), [Y]: of(['PC']) });
  });

  test('el manifest que no entra nunca también lo dice claro, con tres intentos', async ({ browser }) => {
    const w = await bookreader(browser);
    const d = await w.device();
    await activate(d.page);
    expect(await sync(d.page)).not.toBe('error');
    await read(d.page, X, 'PC', 7);
    d.gate.hook = async (_n, ph) => (ph === 'antes' ? '412' : undefined);
    const total = () => d.gate.n;
    expect(await sync(d.page)).toBe('error');
    expect(total()).toBeLessThanOrEqual(18);
    expect((await diag(d.page)).lastError).not.toMatch(/Precondition|412/);
    await endsWell(w, d, { [X]: of(['PC'], 7) });
  });

  test('tras el corte, «clave equivocada» al conectar un agente se va con el primer ciclo bueno', async ({ browser }) => {
    const w = await bookreader(browser);
    const d = await w.device();
    await read(d.page, X, 'PC', 7);
    await activate(d.page);
    d.gate.hook = async (n, ph) => (n === 1 && ph === 'despues' ? 'cortar' : undefined);
    await sync(d.page);
    await w.reopen(d);
    const agent = () => d.page.evaluate(async () => {
      const A = await import('/js/sync/bookreader-auth.js');
      return A.createMcpToken('agente').then(() => 'ok', (e: any) => e.reason);
    });
    // El Worker reconoce la clave por el manifest, y aún no hay: la clave es la buena.
    expect(await agent()).toBe('wrong_key');
    expect(await sync(d.page)).not.toBe('error');
    expect(await agent()).toBe('ok');
    await d.ctx.close();
  });
});
