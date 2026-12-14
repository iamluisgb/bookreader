import { test, expect, Page, BrowserContext } from '@playwright/test';
import { createSyncServer, installSyncServer, seedBookReaderSync, enableSyncPreview, SyncServer, Intercept } from './bookreader-sync-mock';

// «Añadir un dispositivo» de punta a punta (ui/pair-dialog.js en el origen, ui/pair-receive.js en
// el nuevo), contra el Worker real en el proceso del test. Lo que se comprueba:
//   - emparejar bien: el nuevo dice «Dispositivo emparejado», enseña el progreso y acaba en
//     «Listo»; el origen dice con qué dispositivo y que allí se está bajando la biblioteca;
//   - la red se corta a MITAD de la primera descarga (el caso del 14-dic, wifi↔datos): sigue
//     emparejado, lo dice así (no «falló») y se reanuda solo al volver la red, sin volver a
//     bajar lo que ya tenía;
//   - código ya usado (en otro dispositivo, o en este mismo ya emparejado) y enlace incompleto;
//   - sin red al reclamar: el código no se gasta y «Reintentar» lo termina;
//   - abierto dentro de otra app (Google Lens): no se gasta el código sin preguntar.
//
// Con PAIR_SHOTS=<carpeta> deja capturas 390×844 de cada estado.

const SHOTS = process.env.PAIR_SHOTS || '';
const MOBILE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
};
const LENS_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 GSA/15.48.38';

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(400); // que acabe la animación de entrada del diálogo
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

// El origen: sync activo con `books` libros subrayados, y el diálogo «Añadir un dispositivo»
// abierto. Devuelve la página y el enlace del QR.
async function origin(browser: any, server: SyncServer, books = 3) {
  const ctx: BrowserContext = await browser.newContext(MOBILE);
  await installSyncServer(ctx, server);
  await enableSyncPreview(ctx);
  await seedBookReaderSync(ctx, 'BKRD-LIC-PAIR');
  const a = await ctx.newPage();
  await a.goto('/');
  await a.evaluate(async (n) => {
    await (await import('/js/sync/bookreader-auth.js')).enable({ firstDevice: true });
    const H = await import('/js/highlights.js');
    for (let i = 0; i < n; i++) {
      H.setBook('libro-' + i);
      H.add('epubcfi(/6/2!/4/2)', 'subrayado ' + i, '#ffeb3b', 'c1', '');
    }
    await (await import('/js/sync/engine.js')).syncNow();
  }, books);
  await a.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
  await a.locator('#appset-br-pairlink').click();
  await expect(a.locator('.pair-card svg.pair-qr')).toBeVisible();
  const link = await a.evaluate(() => (document.querySelector('.pair-qr-box') as HTMLElement).dataset.link!);
  return { ctx, a, hash: link.slice(link.indexOf('#')) };
}

// El dispositivo nuevo, con la misma licencia (lo normal: el enlace la trae).
async function newDevice(browser: any, server: SyncServer, { intercept, ua }: { intercept?: Intercept; ua?: string } = {}) {
  const ctx: BrowserContext = await browser.newContext({ ...MOBILE, ...(ua ? { userAgent: ua } : {}) });
  await installSyncServer(ctx, server, intercept);
  await enableSyncPreview(ctx);
  return { ctx, b: await ctx.newPage() };
}

async function highlightCount(page: Page, n: number) {
  return page.evaluate((n) => {
    let c = 0;
    for (let i = 0; i < n; i++) {
      const list = JSON.parse(localStorage.getItem('bookreader_highlights_libro-' + i) || '[]');
      if (list.some((h: any) => !h.deleted)) c++;
    }
    return c;
  }, n);
}

// Al acabar la primera descarga el panel se cierra solo y lo dice un aviso.
async function expectDone(page: Page) {
  await expect(page.locator('.ai-toast-msg')).toContainText('Listo: tu biblioteca', { timeout: 20000 });
  await expect(page.locator('.pair-recv')).toHaveCount(0);
}

const claimed = (server: SyncServer) => server.env.DB._raw.prepare('SELECT COUNT(*) AS n FROM pair_codes WHERE claimed_at IS NOT NULL').get().n;

test.describe('Añadir un dispositivo', () => {
  test('emparejar: el nuevo dice «emparejado» y acaba en «Listo»; el origen dice cuál y que está bajando', async ({ browser }) => {
    const server = await createSyncServer({ ALLOWED_ORIGINS: 'http://localhost:8888,http://localhost:8877,http://localhost:18888' });
    const { ctx: c1, a, hash } = await origin(browser, server, 3);
    await expect(a.locator('.pair-steps li')).toHaveCount(3);
    await expect(a.locator('.pair-steps')).toContainText('Deja esta ventana abierta');
    await shot(a, '01-origen-qr');

    // Red algo lenta, para que el estado intermedio se vea antes de que el panel se cierre.
    const slow: Intercept = async (_route, path, method) => {
      if (method === 'GET' && path.startsWith('/v1/o/')) await new Promise((r) => setTimeout(r, 400));
    };
    const { ctx: c2, b } = await newDevice(browser, server, { intercept: slow });
    await b.goto('/' + hash);
    await expect(b.locator('.pair-recv .dlg-title')).toHaveText('Dispositivo emparejado');
    await expect(b.locator('.pair-recv .pair-close')).toHaveText('Seguir en segundo plano');
    await expectDone(b);
    expect(await highlightCount(b, 3)).toBe(3);
    await shot(b, '04-nuevo-listo');

    await expect(a.locator('.pair-card .dlg-title')).toHaveText('Dispositivo emparejado', { timeout: 10000 });
    await expect(a.locator('.pair-state')).toContainText('Emparejado con Chrome · Android');
    await expect(a.locator('.pair-state')).toContainText('bajando tu biblioteca');
    await expect(a.locator('.pair-steps')).toBeHidden();
    await shot(a, '02-origen-emparejado');
    await c1.close();
    await c2.close();
  });

  test('la red se corta a mitad de la primera descarga: sigue emparejado y se reanuda solo', async ({ browser }) => {
    const BOOKS = 24;
    const server = await createSyncServer({ ALLOWED_ORIGINS: 'http://localhost:8888,http://localhost:8877,http://localhost:18888' });
    const { ctx: c1, hash } = await origin(browser, server, BOOKS);

    // La red del móvil: lenta para ver el progreso, y a la 10.ª ficha se cae (wifi → datos).
    let objectGets = 0;
    let cut = false;
    const fetched: string[] = [];
    const intercept: Intercept = async (route, path, method) => {
      if (cut) { await route.abort('internetdisconnected'); return true; }
      if (method === 'GET' && path.startsWith('/v1/o/')) {
        objectGets++;
        fetched.push(path);
        if (objectGets === 12) { cut = true; await route.abort('internetdisconnected'); return true; }
        await new Promise((r) => setTimeout(r, 120));
      }
      return false;
    };
    const { ctx: c2, b } = await newDevice(browser, server, { intercept });
    await b.goto('/' + hash);
    await expect(b.locator('.pair-recv .dlg-title')).toHaveText('Dispositivo emparejado');
    await expect(b.locator('.pair-progress-text')).toContainText(`de ${BOOKS}`);
    await shot(b, '03-nuevo-descargando');

    // Cortado: no dice «falló»; dice que sigue emparejado y que se reanudará.
    await expect(b.locator('.pair-recv .pair-state')).toContainText('Sigues emparejado', { timeout: 15000 });
    await expect(b.locator('.pair-recv')).not.toContainText('falló');
    await expect(b.locator('.pair-recv .pair-retry')).toBeVisible();
    expect(await b.evaluate(() => !!localStorage.getItem('bookreader_sync_key'))).toBe(true);
    const partial = await highlightCount(b, BOOKS);
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(BOOKS);
    await shot(b, '05-nuevo-cortado');

    // Vuelve la red: se reanuda sin tocar nada (el evento `online` adelanta el reintento).
    const beforeResume = fetched.length;
    cut = false;
    await b.evaluate(() => window.dispatchEvent(new Event('online')));
    await expectDone(b);
    expect(await highlightCount(b, BOOKS)).toBe(BOOKS);
    // Lo ya bajado no se vuelve a pedir: la reanudación trae solo lo que faltaba (+ manifest,
    // listado y ajustes), no las 24 fichas otra vez.
    const resumed = fetched.slice(beforeResume);
    const again = resumed.filter((p) => fetched.slice(0, beforeResume - 1).includes(p));
    expect(again.length).toBeLessThanOrEqual(3);
    await c1.close();
    await c2.close();
  });

  test('código ya usado: en otro dispositivo dice qué hacer; en este, que ya está emparejado', async ({ browser }) => {
    const server = await createSyncServer({ ALLOWED_ORIGINS: 'http://localhost:8888,http://localhost:8877,http://localhost:18888' });
    const { ctx: c1, hash } = await origin(browser, server, 1);
    const { ctx: c2, b } = await newDevice(browser, server);
    await b.goto('/' + hash);
    await expectDone(b);

    // El mismo enlace en el mismo dispositivo (p. ej. volver a escanear el QR): no es un error.
    await b.goto('about:blank');
    await b.goto('/' + hash);
    await expect(b.locator('.pair-recv .dlg-title')).toHaveText('Este dispositivo ya está emparejado');

    // En otro dispositivo: ya no vale, y dice cómo crear otro.
    const { ctx: c3, b: o } = await newDevice(browser, server);
    await o.goto('/' + hash);
    await expect(o.locator('.pair-recv .dlg-title')).toHaveText('Este código ya no vale');
    await expect(o.locator('.pair-recv .pair-state')).toContainText('Añadir un dispositivo, crea uno nuevo');
    expect(await o.evaluate(() => localStorage.getItem('bookreader_sync_key'))).toBeNull();
    await shot(o, '06-nuevo-codigo-usado');

    // Enlace cortado al copiarlo.
    await o.goto('about:blank');
    await o.goto('/#pair2=abc.def');
    await expect(o.locator('.dlg-card')).toContainText('El enlace está incompleto');
    await expect(o.locator('.dlg-card')).toContainText('escanea el QR');
    await c1.close();
    await c2.close();
    await c3.close();
  });

  test('sin red al reclamar: el código no se gasta y «Reintentar» termina el emparejamiento', async ({ browser }) => {
    const server = await createSyncServer({ ALLOWED_ORIGINS: 'http://localhost:8888,http://localhost:8877,http://localhost:18888' });
    const { ctx: c1, hash } = await origin(browser, server, 2);
    let offline = true;
    const intercept: Intercept = async (route, path) => {
      if (offline && path.endsWith('/claim')) { await route.abort('internetdisconnected'); return true; }
      return false;
    };
    const { ctx: c2, b } = await newDevice(browser, server, { intercept });
    await b.goto('/' + hash);
    await expect(b.locator('.pair-recv .pair-state')).toContainText('El código no se ha gastado');
    expect(claimed(server)).toBe(0);
    offline = false;
    await b.locator('.pair-recv .pair-retry').click();
    await expectDone(b);
    expect(await highlightCount(b, 2)).toBe(2);
    await c1.close();
    await c2.close();
  });

  test('abierto dentro de otra app (Google Lens): no gasta el código sin preguntar', async ({ browser }) => {
    const server = await createSyncServer({ ALLOWED_ORIGINS: 'http://localhost:8888,http://localhost:8877,http://localhost:18888' });
    const { ctx: c1, hash } = await origin(browser, server, 1);
    const { ctx: c2, b } = await newDevice(browser, server, { ua: LENS_UA });
    await c2.grantPermissions(['clipboard-read', 'clipboard-write']);
    await b.goto('/' + hash);
    await expect(b.locator('.pair-recv .dlg-title')).toHaveText('Ábrelo en tu navegador');
    expect(claimed(server)).toBe(0);
    await shot(b, '07-nuevo-otra-app');
    await b.locator('.pair-recv .pair-copy').click();
    await expect(b.locator('.pair-recv .dlg-title')).toHaveText('Enlace copiado');
    expect(await b.evaluate(() => navigator.clipboard.readText())).toContain(hash);
    expect(claimed(server)).toBe(0);

    // «Emparejar aquí» sí lo gasta.
    await b.goto('about:blank');
    await b.goto('/' + hash);
    await b.locator('.pair-recv .pair-here').click();
    await expectDone(b);
    expect(claimed(server)).toBe(1);
    await c1.close();
    await c2.close();
  });
});
