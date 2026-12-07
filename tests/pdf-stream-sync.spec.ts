import { test, expect, Page, BrowserContext } from '@playwright/test';
import { createSyncServer, seedBookReaderSync, SyncServer, SYNC_URL } from './bookreader-sync-mock';
import { installDriveMocks, seedDriveToken, createDriveState } from './drive-mock';

// Abrir un PDF del sync MIENTRAS se descarga (sync/blobs.js · streamingSource), contra el
// Worker real. Antes, tocar un libro que no estaba en el dispositivo esperaba al fichero
// entero (23 s para 13 MB desde un origen lento). Ahora pdf.js pide por rangos solo lo que
// necesita la página, descifrado trozo a trozo (sync-crypto.js · decryptSpan), y la descarga
// de siempre sigue debajo y verifica el SHA-256 antes de guardar.
//
// Para que se vea la diferencia, aquí la descarga ENTERA (GET sin Range) tarda a propósito:
// el libro tiene que estar pintado mucho antes de que acabe.

const FULL_DELAY_MS = 6000;

// El servidor del sync con la descarga entera frenada. Igual que installSyncServer, más el
// retraso y un registro de lo que se pidió por rangos.
async function installSlowServer(context: BrowserContext, server: SyncServer, log: { rangos: number; enteras: number }) {
  await context.route(SYNC_URL + '/**', async (route) => {
    const r = route.request();
    const headers = await r.allHeaders();
    const body = ['GET', 'HEAD', 'OPTIONS'].includes(r.method()) ? undefined : (r.postDataBuffer() || Buffer.alloc(0));
    if (body) headers['content-length'] = String(body.length);
    const isObj = r.method() === 'GET' && /\/v1\/o\//.test(r.url());
    if (isObj && headers['range']) log.rangos++;
    const res: Response = await server.worker.fetch(new Request(r.url(), { method: r.method(), headers, body }), server.env);
    const out: Record<string, string> = {};
    res.headers.forEach((v, k) => { out[k] = v; });
    const bytes = Buffer.from(await res.arrayBuffer());
    // Solo se frena el FICHERO del libro entero (el resto de objetos del sync son pequeños).
    if (isObj && !headers['range'] && bytes.length > 1024 * 1024) {
      log.enteras++;
      await new Promise((res) => setTimeout(res, FULL_DELAY_MS));
    }
    await route.fulfill({ status: res.status, headers: out, body: bytes });
  });
}

// Un PDF de varias páginas y ~9 MB (más de dos bloques cifrados de 4 MB): cada página lleva
// una imagen de ruido, que no se comprime.
async function makeBigPdf(context: BrowserContext): Promise<Buffer> {
  const p = await context.newPage();
  await p.setContent('<body style="margin:0"></body>');
  await p.evaluate(() => {
    for (let n = 0; n < 12; n++) {
      const c = document.createElement('canvas');
      c.width = 700; c.height = 700;
      const ctx = c.getContext('2d')!;
      const img = ctx.createImageData(700, 700);
      for (let i = 0; i < img.data.length; i++) img.data[i] = (Math.random() * 256) | 0;
      ctx.putImageData(img, 0, 0);
      const sec = document.createElement('section');
      sec.style.cssText = 'page-break-after:always;font:24px sans-serif';
      sec.innerHTML = `<h1>Página ${n + 1}</h1><img style="width:600px" src="${c.toDataURL('image/png')}">`;
      document.body.appendChild(sec);
    }
  });
  const pdf = await p.pdf({ format: 'A4' });
  await p.close();
  return pdf;
}

async function boot(context: BrowserContext, pair = ''): Promise<Page> {
  await seedBookReaderSync(context);
  const page = await context.newPage();
  await page.goto('/' + pair);
  return page;
}

const sync = (page: Page) => page.evaluate(async () => (await import('/js/sync/engine.js')).syncNow());

// PC sube el PDF; el móvil, emparejado, tiene la ficha sin fichero. `antes` corre sobre el
// servidor justo antes de que el móvil lo vea (para manipular el objeto, por ejemplo).
async function preparar(browser, log, antes?: (server: SyncServer) => void) {
  const server = await createSyncServer({ FILES_ENABLED: '1' });
  const pc = await browser.newContext();
  const movil = await browser.newContext();
  await installSlowServer(pc, server, { rangos: 0, enteras: 0 });
  await installSlowServer(movil, server, log);

  const pdf = await makeBigPdf(pc);
  expect(pdf.length).toBeGreaterThan(8 * 1024 * 1024);

  // PC: crea el sync, importa el PDF y lo sube.
  const a = await boot(pc);
  const pairHash = await a.evaluate(async () => {
    const A = await import('/js/sync/bookreader-auth.js');
    await A.enable({ firstDevice: true });
    await A.getToken(true);
    const link = (await A.createPairCode()).link;
    return link.slice(link.indexOf('#'));
  });
  const id = await a.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const Store = await import('/js/library/store.js');
    const DB = await import('/js/ai/db.js');
    const id = await DB.hashBuffer(bytes.buffer.slice(0));
    await Store.putBook({ id, title: 'Ruido', author: 'Test', format: 'pdf', fileName: 'ruido.pdf',
      file: bytes.buffer, size: bytes.length, addedAt: Date.now(), progress: 0, status: 'unread', shelfIds: [] });
    return id;
  }, pdf.toString('base64'));
  await sync(a);
  await a.evaluate(async () => (await import('/js/sync/blobs.js')).flush());
  await sync(a);
  if (antes) antes(server);

  // Móvil: emparejado, la ficha llega sin fichero.
  const b = await boot(movil, pairHash);
  await expect.poll(() => b.evaluate(() => !!localStorage.getItem('bookreader_sync_key'))).toBe(true);
  await sync(b);
  await b.evaluate(async () => (await import('/js/library/view.js')).render?.());
  const card = b.locator(`.lib-card[data-id="${id}"]`);
  await expect(card).toBeVisible({ timeout: 15000 });
  return { server, pc, movil, b, id, card };
}

test('un PDF del sync se abre leyendo por rangos antes de que acabe la descarga', async ({ browser }) => {
  test.setTimeout(120000);
  const log = { rangos: 0, enteras: 0 };
  const { pc, movil, b, id, card } = await preparar(browser, log);

  const t0 = Date.now();
  await card.click();
  await b.waitForSelector('#pdf-container .pdf-page canvas', { timeout: FULL_DELAY_MS - 1000 });
  const abierto = Date.now() - t0;
  console.log(`abierto en ${abierto} ms con ${log.rangos} peticiones por rango (descarga entera: ${FULL_DELAY_MS} ms)`);
  expect(abierto).toBeLessThan(FULL_DELAY_MS);
  expect(await b.evaluate(() => document.body.classList.contains('reading'))).toBe(true);
  expect(log.rangos).toBeGreaterThan(0);
  expect(await b.evaluate(async () => (await import('/js/pdf-reader.js')).isStreaming())).toBe(true);

  // La descarga entera acaba, se verifica y se guarda; el lector deja de leer por rangos.
  await expect.poll(() => b.evaluate(async (id) => {
    const Store = await import('/js/library/store.js');
    const raw = await Store.getRaw(id);
    return !!raw && Store.hasFile(raw);
  }, id), { timeout: 30000 }).toBe(true);
  await expect.poll(() => b.evaluate(async () => (await import('/js/pdf-reader.js')).isStreaming()), { timeout: 10000 }).toBe(false);
  expect(log.enteras).toBe(1);

  // Y se sigue leyendo: otra página se pinta (ya desde el fichero local).
  await b.evaluate(async () => { const P = await import('/js/pdf-reader.js'); await P.goTo(P.getTotalPages()); });
  await expect.poll(() => b.evaluate(async () => (await import('/js/pdf-reader.js')).getCurrentPage())).toBeGreaterThan(1);
  expect(await b.evaluate(() => document.body.classList.contains('reading'))).toBe(true);

  await pc.close();
  await movil.close();
});

test('si el fichero del servidor no es el que tocaba, el libro abierto por rangos se cierra', async ({ browser }) => {
  test.setTimeout(120000);
  const log = { rangos: 0, enteras: 0 };
  // Un byte cambiado a mitad del SEGUNDO bloque cifrado: la página 1 se lee bien por rangos
  // (CTR no autentica), pero la descarga entera no pasa el AES-GCM ni el SHA-256.
  const { pc, movil, b } = await preparar(browser, log, (server) => {
    const row = server.env.DB._raw.prepare(`SELECT key FROM objects WHERE kind = 'file'`).get();
    const bytes = server.env.SYNC._m.get(row.key);
    bytes[4 * 1024 * 1024 + 28 + 2 * 1024 * 1024] ^= 0xff;
  });
  const avisos: string[] = [];
  b.on('dialog', (d) => { avisos.push(d.message()); d.accept(); });
  await b.locator('.lib-card').first().click();
  await expect.poll(() => b.locator('.dlg-msg').allTextContents().then((t) => t.join(' ')), { timeout: 30000 })
    .toContain('No se pudo descargar el libro');
  await b.locator('.dlg-ok').click();
  await expect.poll(() => b.evaluate(() => document.body.classList.contains('reading')), { timeout: 10000 }).toBe(false);
  // Y no se guardó nada: la ficha sigue sin fichero.
  expect(await b.evaluate(async () => {
    const Store = await import('/js/library/store.js');
    const [rec] = await Store.getAllRecords();
    return Store.hasFile(await Store.getRaw(rec.id));
  })).toBe(false);
  await pc.close();
  await movil.close();
});

// Google Drive es el sync que usan hoy los usuarios (el de BookReader sigue sin lanzar). Ahí el
// fichero va en claro y el rango es un GET con `Range` a alt=media.
test('por Google Drive, también se abre leyendo por rangos antes de que acabe la descarga', async ({ browser }) => {
  test.setTimeout(120000);
  const drive = createDriveState();
  const pc = await browser.newContext();
  const movil = await browser.newContext();
  for (const c of [pc, movil]) { await installDriveMocks(c, drive); await seedDriveToken(c); }

  const pdf = await makeBigPdf(pc);
  const a = await pc.newPage();
  await a.goto('/');
  const id = await a.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const Store = await import('/js/library/store.js');
    const DB = await import('/js/ai/db.js');
    const id = await DB.hashBuffer(bytes.buffer.slice(0));
    await Store.putBook({ id, title: 'Ruido', author: 'Test', format: 'pdf', fileName: 'ruido.pdf',
      file: bytes.buffer, size: bytes.length, addedAt: Date.now(), progress: 0, status: 'unread', shelfIds: [] });
    return id;
  }, pdf.toString('base64'));
  await sync(a);
  await a.evaluate(async () => (await import('/js/sync/blobs.js')).flush());
  await sync(a);

  drive.fullDelayMs = FULL_DELAY_MS;
  const b = await movil.newPage();
  await b.goto('/');
  await sync(b);
  await b.evaluate(async () => (await import('/js/library/view.js')).render?.());
  const card = b.locator(`.lib-card[data-id="${id}"]`);
  await expect(card).toBeVisible({ timeout: 15000 });

  const t0 = Date.now();
  await card.click();
  await b.waitForSelector('#pdf-container .pdf-page canvas', { timeout: FULL_DELAY_MS - 1000 });
  console.log(`Drive: abierto en ${Date.now() - t0} ms con ${drive.rangeGets} peticiones por rango`);
  expect(drive.rangeGets).toBeGreaterThan(0);
  await expect.poll(() => b.evaluate(async (id) => {
    const Store = await import('/js/library/store.js');
    const raw = await Store.getRaw(id);
    return !!raw && Store.hasFile(raw);
  }, id), { timeout: 30000 }).toBe(true);
  expect(await b.evaluate(() => document.body.classList.contains('reading'))).toBe(true);
  await pc.close();
  await movil.close();
});
