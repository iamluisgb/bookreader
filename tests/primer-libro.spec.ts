import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

// P40 · La biblioteca vacía ofrece libros del catálogo listos para leer, y la descarga dice qué
// libro es, cuánto lleva y por dónde salir si falla. Red simulada: ni una petición a las fuentes.
const MUESTRA = path.join(__dirname, '..', 'assets', 'muestra');
const EPUB = path.join(__dirname, 'test.epub');
const WORKER = 'https://bookreader-libros.luisgonzalezb93.workers.dev';
const CORS = { 'Access-Control-Allow-Origin': '*' };

// Rutas del CONTEXTO, no de la página: el service worker toma el control a mitad del test, y lo
// que pide él (el reintento, p. ej.) no pasa por `page.route` y acababa en el servidor de pruebas.
async function catalogo(page) {
  await page.context().route('**/assets/muestra/*.json', (r) =>
    r.fulfill({ path: path.join(MUESTRA, new URL(r.request().url()).pathname.split('/').pop()!), contentType: 'application/json' }));
}
// Una descarga que espera a que el test la suelte.
async function enPausa(page, url: string) {
  let soltar = () => {};
  const puerta = new Promise<void>((ok) => { soltar = ok; });
  await page.context().route(url, async (r) => { await puerta; await r.fulfill({ path: EPUB, headers: CORS }).catch(() => {}); });
  return () => soltar();
}

const PANTALLAS = { móvil: { width: 390, height: 844 }, escritorio: { width: 1280, height: 800 } };
const IDIOMAS = {
  es: { locale: 'es-ES', libro: 'Pro Git', subir: 'Subir tu primer libro', todo: '../es/muestra/', h: 'O empieza con uno gratis' },
  en: { locale: 'en-US', libro: 'Eloquent JavaScript', subir: 'Upload your first book', todo: '../samples/', h: 'Or start with a free one' },
};

for (const [lang, L] of Object.entries(IDIOMAS)) {
  for (const [nombre, viewport] of Object.entries(PANTALLAS)) {
    test.describe(`biblioteca vacía · ${lang} · ${nombre}`, () => {
      test.use({ locale: L.locale, viewport });
      test('ofrece cuatro libros, el catálogo y subir el propio, todo a la vista', async ({ page }) => {
        await page.goto('/index.html');
        const bloque = page.getByRole('region', { name: L.h });
        await expect(bloque.locator('[data-sample]')).toHaveCount(4);
        await expect(bloque.getByRole('link', { name: new RegExp(L.libro) })).toBeVisible();
        await expect(bloque.locator('.lib-start-all')).toHaveAttribute('href', L.todo);
        await expect(bloque.locator('.lib-start-all')).toBeInViewport();
        // Subir se dice una sola vez: ni «Primeros pasos» ni la barra lo repiten.
        await expect(page.getByRole('button', { name: L.subir })).toBeVisible();
        await expect(page.locator('.lib-steps')).toHaveCount(0);
        await expect(page.locator('.lib-toolbar')).toBeHidden();
        const ancho = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(ancho).toBeLessThanOrEqual(0);
      });
    });
  }
}

test('los libros que se ofrecen existen en nuestros catálogos', async ({ page }) => {
  await catalogo(page);
  for (const lang of ['es', 'en']) {
    await page.addInitScript((l) => localStorage.setItem('bookreader_lang', l), lang);
    await page.goto('/index.html');
    const r = await page.evaluate(async () => {
      const S = await import('/js/samples.js');
      return Promise.all(S.primeros().map(async (b) => ({ id: b.id, ok: !!(await S.resolve(b.id)) })));
    });
    expect(r.filter((b) => !b.ok)).toEqual([]);
  }
});

test('con el teclado: abre la muestra, y con un libro el bloque ya no sale', async ({ page }) => {
  await catalogo(page);
  await page.addInitScript(() => {
    (window as any).umami = { track: (n, d) => ((window as any).__ev ||= []).push([n, d]) };
  });
  const soltar = await enPausa(page, `${WORKER}/libro/progit-es`);
  await page.goto('/index.html');
  await page.getByRole('link', { name: /Pro Git/ }).focus();
  await page.keyboard.press('Enter');
  const espera = page.getByRole('dialog', { name: 'Abriendo «Pro Git»…' });
  await expect(espera).toBeVisible();
  await expect(espera.getByRole('progressbar')).toBeVisible();
  await expect(espera.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  soltar();
  await expect(page.locator('body')).toHaveClass(/reading/);
  await expect(espera).toHaveCount(0);
  // El embudo distingue el origen, sin título ni id.
  await expect.poll(() => page.evaluate(() => ((window as any).__ev || []).filter(([n]) => n === 'First book')))
    .toEqual([['First book', { source: 'sample' }]]);

  await expect.poll(() => page.evaluate(async () => (await (await import('/js/library/store.js')).getAllBooks()).length)).toBe(1);
  await page.goto('/index.html');
  await expect(page.locator('.lib-grid .lib-card')).toHaveCount(1);
  await expect(page.locator('.lib-start')).toHaveCount(0);
  await expect(page.locator('.lib-toolbar')).toBeVisible();
  // Una búsqueda sin resultados no es una biblioteca vacía.
  await page.locator('.lib-search').fill('zzzz');
  await expect(page.locator('.lib-empty')).toBeVisible();
  await expect(page.locator('[data-sample]')).toHaveCount(0);
});

test('un libro propio cuenta como importado', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).umami = { track: (n, d) => ((window as any).__ev ||= []).push([n, d]) };
  });
  await page.goto('/index.html');
  await page.setInputFiles('#file-input', EPUB);
  await expect.poll(() => page.evaluate(() => ((window as any).__ev || []).filter(([n]) => n === 'First book')))
    .toEqual([['First book', { source: 'import' }]]);
});

test('un filtro sobre la biblioteca vacía no ofrece libros', async ({ page }) => {
  await page.goto('/index.html');
  await page.locator('.lib-rail-row, .lib-rail-item').filter({ hasText: 'Sin estantería' }).first().click();
  await expect(page.locator('.lib-empty')).toBeVisible();
  await expect(page.locator('[data-sample]')).toHaveCount(0);
});

test('con sync, no ofrece nada hasta saber que la biblioteca está vacía de verdad', async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.locator('.lib-start')).toBeVisible();
  const estado = (s: string) => page.evaluate((d) => window.dispatchEvent(new CustomEvent('bookreader:sync-status', { detail: d })), s);
  // Conectado y sin primer ciclo: no se sabe todavía. (El proveedor es el singleton de la app.)
  await page.evaluate(async () => { (await import('/js/sync/provider.js')).active().isConnected = () => true; }).catch(() => {});
  const conectado = await page.evaluate(async () => (await import('/js/sync/provider.js')).isConnected());
  expect(conectado).toBe(true);
  await estado('syncing');
  await expect(page.getByText('Buscando tus libros en el sync…')).toBeVisible();
  await expect(page.locator('[data-sample]')).toHaveCount(0);
  await estado('error');
  await expect(page.getByText('Tu biblioteca está vacía.')).toBeVisible();
  await expect(page.locator('[data-sample]')).toHaveCount(0);
  await estado('ok');
  await expect(page.locator('[data-sample]')).toHaveCount(4);
});

test('el título del enlace sale tal cual, como texto', async ({ page }) => {
  await catalogo(page);
  const soltar = await enPausa(page, `${WORKER}/pg/2000`);
  const malo = 'Don Quijote <img src=x onerror="window.__xss=1"><b>hola</b>';
  await page.goto('/index.html?sample=pg:2000&t=' + encodeURIComponent(malo));
  const titulo = page.locator('.sample-dl-title');
  await expect(titulo).toContainText('Don Quijote');
  await expect(titulo).toContainText('img src=x');
  await expect(titulo).not.toContainText('Gutenberg');
  expect(await titulo.evaluate((e) => e.children.length)).toBe(0);
  soltar();
  await expect(page.locator('body')).toHaveClass(/reading/);
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
});

test('cancelar devuelve a la biblioteca y deja abrir otro', async ({ page }) => {
  await catalogo(page);
  await enPausa(page, `${WORKER}/libro/progit-es`);
  await page.context().route('**/assets/muestra/niebla.epub', (r) => r.fulfill({ path: EPUB }));
  await page.goto('/index.html');
  await page.getByRole('link', { name: /Pro Git/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.sample-dl')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Pro Git/ })).toBeFocused();
  await expect(page.locator('.dlg-overlay')).toHaveCount(0);
  await page.getByRole('link', { name: /Niebla/ }).click();
  await expect(page.locator('body')).toHaveClass(/reading/);
});

test('si la descarga falla, se dice y se puede reintentar', async ({ page }) => {
  await catalogo(page);
  let falla = true;
  await page.context().route('**/assets/muestra/niebla.epub', (r) => (falla ? r.abort() : r.fulfill({ path: EPUB })));
  await page.goto('/index.html');
  await page.getByRole('link', { name: /Niebla/ }).click();
  const aviso = page.locator('.dlg-overlay');
  await expect(aviso).toContainText('No se pudo abrir el libro. Comprueba la conexión');
  await expect(page.locator('.sample-dl')).toHaveCount(0);
  falla = false;
  await aviso.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.locator('body')).toHaveClass(/reading/);
});

// Standard Ebooks contesta desde diciembre su página de «gracias» con un 200: el lector se
// quedaba en blanco para siempre.
test('una página web donde tocaba un libro no llega al lector', async ({ page }) => {
  await catalogo(page);
  await page.context().route('https://standardebooks.org/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', headers: CORS, body: '<!doctype html><p>Your Download Has Started!' }));
  await page.goto('/index.html?sample=' + encodeURIComponent('se:bram-stoker/dracula'));
  const aviso = page.locator('.dlg-overlay');
  await expect(aviso).toContainText('no ha entregado el fichero');
  await expect(aviso.getByRole('button', { name: 'Ir a su página para descargarlo' })).toBeVisible();
  await expect(aviso.getByRole('button', { name: 'Ver el catálogo de libros gratis' })).toBeVisible();
  await expect(page.locator('body')).not.toHaveClass(/reading/);
  await aviso.getByRole('button', { name: 'Volver a la biblioteca' }).click();
  await expect(page.locator('.lib-start')).toBeVisible();
});

// Lo primero de /es/muestra/ tiene que abrir rápido: el espejo de Gutenberg no lo hace.
test('la fuente lenta no encabeza los destacados', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'assets', 'landing', 'catalogo.js'), 'utf8');
  expect(js).toMatch(/b\.src === 'pg'\) p -= /);
});
