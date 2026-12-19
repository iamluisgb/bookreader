import { test as base, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SwServer } from './sw-server';

// TEC14 · El precache en dos niveles, con el service worker de verdad y cortando la red de verdad
// (ver sw-server.ts). Cada test es una forma de quedarse sin libro, o de pagar por lo que no se usa.

const EPUB = path.join(__dirname, 'test.epub');
const PDF = path.join(__dirname, 'test-multipage.pdf');
const APP = path.join(__dirname, '..', 'app');
const SW = readFileSync(path.join(APP, 'sw.js'), 'utf8');
const LOADER = readFileSync(path.join(APP, 'js/vendor-loader.js'), 'utf8');

const LIBS = {
  epub: ['/vendor/jszip-3.10.1.min.js', '/vendor/epub-0.3.93.min.js'],
  pdf: ['/vendor/pdfjs-5.7.284/pdf.min.mjs', '/vendor/pdfjs-5.7.284/pdf.worker.min.mjs',
    ...['jbig2', 'openjpeg', 'qcms_bg'].map((n) => `/vendor/pdfjs-5.7.284/wasm/${n}.wasm`)],
};

const test = base.extend<{ srv: SwServer }>({
  // eslint-disable-next-line no-empty-pattern
  srv: async ({}, use) => { const s = await new SwServer().arrancar(); await use(s); await s.parar(); },
});

/** Rutas guardadas en la caché permanente. */
const guardadas = (page: Page) => page.evaluate(async () =>
  (await (await caches.open('bookreader-static')).keys()).map((r) => new URL(r.url).pathname).sort());
const cachesDeCodigo = (page: Page) => page.evaluate(async () => (await caches.keys()).filter((k) => /^bookreader-v/.test(k)));

async function abrirApp(page: Page, srv: SwServer) {
  await page.goto(srv.base + '/');
  await page.evaluate(() => navigator.serviceWorker.ready);
}

const libros = (page: Page) => page.evaluate(async () => (await (await import('/js/library/store.js' as any)).getAllBooks()).length);

async function importar(page: Page, fichero: string) {
  const antes = await libros(page);
  await page.setInputFiles('#file-input', fichero);
  await leyendo(page, fichero);
  await expect.poll(() => libros(page)).toBe(antes + 1);   // ya está en IndexedDB: se puede salir
}

async function leyendo(page: Page, fichero: string) {
  await expect(page.locator('body')).toHaveClass(/reading/);
  if (fichero.endsWith('.pdf')) await expect(page.locator('#pdf-container .pdf-page canvas').first()).toBeVisible();
  else await expect(page.frameLocator('#epub-container iframe').first().locator('body').locator('img, svg, p').first()).toBeVisible();   // la portada es una imagen
}

/** Sin red y en una página nueva (nada en memoria): abre el libro desde la biblioteca. */
async function reabrirSinRed(page: Page, srv: SwServer, fichero: string) {
  srv.caido = true;
  await page.goto('about:blank');
  await page.goto(srv.base + '/');
  await page.locator('.lib-card', { hasText: fichero.endsWith('.pdf') ? 'test-multipage' : /./ })
    .filter(fichero.endsWith('.pdf') ? {} : { hasNotText: 'test-multipage' }).first().click();
  await leyendo(page, fichero);
}

/** Un sw.js ANTERIOR a los dos niveles: lo guarda todo al instalar. `unaCache`: hasta la v113, con
 *  las librerías dentro de la caché de código. */
function swViejo(version: number, unaCache: boolean) {
  const lista = SW.slice(SW.indexOf('const ASSETS'), SW.indexOf('];', SW.indexOf('const ASSETS')) + 2);
  const vendor = [...SW.matchAll(/'(\.\/vendor\/[^']+)'/g)].map((m) => m[1]).filter((u) => !u.includes('/wasm/'));
  return `${lista}
    const V = ${JSON.stringify([...new Set(vendor)])};
    const C = 'bookreader-v${version}', S = ${unaCache ? 'C' : "'bookreader-static'"};
    self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(Promise.all([
      caches.open(C).then((c) => c.addAll(ASSETS)), caches.open(S).then((c) => c.addAll(V))])); });
    self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
    self.addEventListener('fetch', (e) => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin)
      e.respondWith(fetch(e.request).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error())); });`;
}

const conVersion = (sw: string, n: number) => sw.replace(/bookreader-v\d+/, `bookreader-v${n}`);

/** Pide la actualización y espera a que el worker nuevo mande o se descarte. */
const actualizar = (page: Page) => page.evaluate(async () => {
  const reg = await navigator.serviceWorker.ready;
  await reg.update().catch(() => {});
  const w = reg.installing || reg.waiting;
  if (!w) return reg.active!.state;
  return new Promise<string>((ok) => {
    const ver = () => { if (w.state === 'activated' || w.state === 'redundant') ok(w.state); };
    w.addEventListener('statechange', ver); ver();
  });
});

test('la primera visita no baja ninguna librería, y cabe en su presupuesto', async ({ page, srv }) => {
  srv.comoPages = true;
  await abrirApp(page, srv);
  await srv.quieto();
  const suma = (k: 'bytes' | 'gzip') => srv.salidas.reduce((a, x) => a + x[k], 0);
  console.log(`[TEC14] primera visita: ${srv.salidas.length} respuestas, ${suma('bytes')} bytes, ${suma('gzip')} con gzip`);
  expect(srv.vendor()).toEqual([]);
  // Antes de TEC14: 393 respuestas, 10,54 MB (3,73 con gzip). Objetivo: 4,2 y 1,5. Si lo rompe un
  // módulo propio que crece, súbelo a sabiendas; si lo rompe una librería, va a LIBRERIAS.
  expect(suma('bytes')).toBeLessThan(4_200_000);
  expect(suma('gzip')).toBeLessThan(1_500_000);
  // Lo que pide la página no lo vuelve a bajar el worker.
  expect(srv.salidas.length).toBe(new Set(srv.salidas.map((x) => x.url)).size);
});

for (const [formato, fichero] of [['epub', EPUB], ['pdf', PDF]] as const) {
  test(`lector nuevo: abre un ${formato.toUpperCase()} con red y lo reabre sin ella`, async ({ page, srv }) => {
    await abrirApp(page, srv);
    await importar(page, fichero);
    await expect.poll(() => guardadas(page)).toEqual([...LIBS[formato]].sort());   // y nada del otro formato
    await expect(page.locator('#library-btn')).toBeVisible();
    await reabrirSinRed(page, srv, fichero);
  });
}

test('abrir un libro antes de que el service worker esté listo también lo deja para sin red', async ({ page, srv }) => {
  // El worker no contesta hasta después de que el libro esté en pantalla.
  srv.cambios.set('/sw.js', null);
  await page.goto(srv.base + '/');
  await importar(page, EPUB);
  srv.cambios.delete('/sw.js');
  await page.evaluate(() => navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready));
  await expect.poll(() => guardadas(page)).toEqual([...LIBS.epub].sort());
});

test('un libro que entra sin abrirse (dossier, descarga del sync) trae ya con qué leerlo', async ({ page, srv }) => {
  await abrirApp(page, srv);
  await page.evaluate(async (b64) => {
    const Store = await import('/js/library/store.js' as any);
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    // Primero la ficha sin fichero (así llega del sync): eso no baja nada.
    await Store.putBook({ id: 'a'.repeat(64), title: 'test-multipage', format: 'pdf', shelfIds: [], status: 'unread', addedAt: 1 });
    (window as any).__bytes = bytes;
  }, readFileSync(PDF).toString('base64'));
  await srv.quieto(500);
  expect(await guardadas(page)).toEqual([]);
  await page.evaluate(async () => {
    const Store = await import('/js/library/store.js' as any);
    await Store.putBook({ ...(await Store.getRaw('a'.repeat(64))), file: new Blob([(window as any).__bytes]) }, { stamp: false });
  });
  await expect.poll(() => guardadas(page)).toEqual([...LIBS.pdf].sort());
  await reabrirSinRed(page, srv, PDF);
});

test('si la red se cortó al importar, la siguiente visita completa lo que falte', async ({ page, srv }) => {
  await abrirApp(page, srv);
  await importar(page, EPUB);
  await expect.poll(() => guardadas(page)).toHaveLength(2);
  await page.evaluate(() => caches.delete('bookreader-static'));
  await page.goto('about:blank');
  await page.goto(srv.base + '/');   // solo la biblioteca, sin abrir el libro
  await expect.poll(() => guardadas(page)).toEqual([...LIBS.epub].sort());
});

for (const [nombre, version, unaCache] of [['la v300', 300, false], ['la v113, con las librerías en la caché de código', 113, true]] as const) {
  test(`actualizar desde ${nombre} y quedarse sin red: EPUB y PDF se abren`, async ({ page, srv }) => {
    srv.cambios.set('/sw.js', swViejo(version, unaCache));
    await abrirApp(page, srv);
    await importar(page, EPUB);
    await page.goto(srv.base + '/');
    await importar(page, PDF);

    srv.cambios.set('/sw.js', conVersion(SW, 901));
    srv.salidas = [];
    expect(await actualizar(page)).toBe('activated');
    await expect.poll(() => cachesDeCodigo(page)).toEqual(['bookreader-v901']);
    // Se migran, no se vuelven a bajar. Solo se traen los wasm de pdf.js, que antes no se guardaban.
    expect(srv.vendor().filter((u) => !u.includes('/wasm/'))).toEqual([]);
    expect(await guardadas(page)).toEqual(expect.arrayContaining([...LIBS.epub, ...LIBS.pdf]));

    await reabrirSinRed(page, srv, EPUB);
    await reabrirSinRed(page, srv, PDF);
  });
}

test('si la red se va a mitad de la actualización, se queda la versión que había, entera', async ({ page, srv }) => {
  await abrirApp(page, srv);
  await importar(page, PDF);
  await expect.poll(() => guardadas(page)).toEqual([...LIBS.pdf].sort());
  const antes = await cachesDeCodigo(page);

  srv.cambios.set('/sw.js', conVersion(SW, 902));
  srv.caerEn = /\/js\/ai\/panel\.js$/;
  expect(await actualizar(page)).toBe('redundant');
  expect(srv.caido).toBe(true);
  expect(await cachesDeCodigo(page)).toEqual(expect.arrayContaining(antes));
  await reabrirSinRed(page, srv, PDF);

  // Al volver la red, la misma actualización entra.
  srv.caerEn = null; srv.caido = false;
  await page.goto(srv.base + '/');
  await actualizar(page);
  await expect.poll(() => cachesDeCodigo(page)).toEqual(['bookreader-v902']);
});

test('un fichero bloqueado, con red, no impide actualizar', async ({ page, srv }) => {
  srv.cortar = /analytics\.js$/;
  await abrirApp(page, srv);
  srv.cambios.set('/sw.js', conVersion(SW, 903));
  expect(await actualizar(page)).toBe('activated');
  await expect.poll(() => cachesDeCodigo(page)).toEqual(['bookreader-v903']);
});

test.describe('versión nueva de una librería', () => {
  // Un despliegue que sube pdf.js: carpeta nueva, y la vieja desaparece del servidor.
  function desplegarPdfNuevo(srv: SwServer) {
    for (const u of LIBS.pdf) {
      srv.cambios.set(u.replace('5.7.284', '9.9.9'), readFileSync(path.join(APP, u)));
      srv.cambios.set(u, null);
    }
    srv.cambios.set('/js/vendor-loader.js', LOADER.replaceAll('5.7.284', '9.9.9'));
    srv.cambios.set('/sw.js', conVersion(SW, 904).replaceAll('5.7.284', '9.9.9'));
  }
  const nuevas = LIBS.pdf.map((u) => u.replace('5.7.284', '9.9.9')).sort();

  test('quien leía PDF la recibe al actualizar, y la vieja se retira', async ({ page, srv }) => {
    await abrirApp(page, srv);
    await importar(page, PDF);
    await expect.poll(() => guardadas(page)).toEqual([...LIBS.pdf].sort());
    desplegarPdfNuevo(srv);
    expect(await actualizar(page)).toBe('activated');
    await expect.poll(() => guardadas(page)).toEqual(nuevas);
    await reabrirSinRed(page, srv, PDF);
    expect(await page.evaluate(() => (window as any).pdfjsLib.GlobalWorkerOptions.workerSrc)).toContain('9.9.9');
  });

  test('quien solo lee EPUB no la baja', async ({ page, srv }) => {
    await abrirApp(page, srv);
    await importar(page, EPUB);
    await expect.poll(() => guardadas(page)).toEqual([...LIBS.epub].sort());
    desplegarPdfNuevo(srv);
    srv.salidas = [];
    expect(await actualizar(page)).toBe('activated');
    await srv.quieto(500);
    expect(srv.vendor()).toEqual([]);
    expect(await guardadas(page)).toEqual([...LIBS.epub].sort());
  });
});

test('una página de error servida con 200 no se queda guardada como librería', async ({ page, srv }) => {
  await abrirApp(page, srv);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  srv.cambios.set('/vendor/epub-0.3.93.min.js', '<!doctype html>');
  srv.tipos.set('/vendor/epub-0.3.93.min.js', 'text/html; charset=utf-8');
  await page.evaluate(async () => {
    await fetch('/vendor/epub-0.3.93.min.js');
    await (await import('/js/vendor-cache.js' as any)).guardarLibrerias('epub');
  });
  expect(await guardadas(page)).toEqual(['/vendor/jszip-3.10.1.min.js']);
});

test.describe('«Preparar para sin conexión»', () => {
  async function conAgente(page: Page, srv: SwServer) {
    await page.route('**/chat/completions', async (route) => {
      const stream = JSON.parse(route.request().postData() || '{}').stream;
      const texto = '- Una idea del libro [[a1]]\n- Otra idea [[a2]]';
      await route.fulfill(stream
        ? { contentType: 'text/event-stream', body: `data: {"choices":[{"delta":{"content":${JSON.stringify(texto)}},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n` }
        : { json: { choices: [{ message: { content: texto }, finish_reason: 'stop' }] } });
    });
    await page.addInitScript(() => {
      localStorage.setItem('bookreader_ai_key', JSON.stringify('test-key'));
      localStorage.setItem('bookreader_flashcards_hint_seen', 'true');
    });
    await abrirApp(page, srv);
    await importar(page, EPUB);
    await page.click('#ai-toggle');
    await page.click('.ai-ob-tpl[data-tpl="t3-juicio"]');
    await page.fill('#ai-ob-goal', 'leer en un avión');
    await page.click('#ai-ob-start');
    await expect(page.locator('#ai-status')).toContainText('Listo', { timeout: 30000 });
  }
  async function preparar(page: Page) {
    await page.click('#ai-convo-btn');
    await page.click('[data-act="offline"]');
    await page.click('.dlg-ok');
  }

  test('guarda el lector del libro y lo que usan sus notas y mazos', async ({ page, srv }) => {
    await conAgente(page, srv);
    await preparar(page);
    await expect(page.locator('#ai-status')).toContainText('Listo para volar', { timeout: 30000 });
    const g = await guardadas(page);
    expect(g).toEqual(expect.arrayContaining([...LIBS.epub, '/vendor/temml-0.13.3.min.js',
      '/vendor/mermaid-12.1.0/mermaid.esm.min.mjs', '/vendor/sql-wasm-1.13.0.wasm']));
    expect(g.filter((u) => u.includes('mermaid'))).toHaveLength((SW.match(/vendor\/mermaid-/g) || []).length);
    expect(g.filter((u) => u.includes('pdfjs'))).toEqual([]);
    await reabrirSinRed(page, srv, EPUB);
  });

  test('si no puede guardarlas, no dice que está listo', async ({ page, srv }) => {
    await conAgente(page, srv);
    srv.cortar = /mermaid/;
    await preparar(page);
    await expect(page.locator('#ai-status')).toContainText('No se pudo preparar del todo', { timeout: 30000 });
  });
});
