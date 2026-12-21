import { test, expect, type Page } from '@playwright/test';

// Buscador, géneros y filtros de la biblioteca libre. Se puede apuntar a producción con
//   SMOKE_BASE=https://bookreader.raiatech.com npx playwright test tests/samples-landing.spec.ts --config playwright.local.config.ts
// Los contadores se vigilan porque el fallo fue real: se calculaban sobre todo el catálogo, así que
// fijar un filtro dejaba los números de los demás iguales y el lector filtraba a ciegas.
const ORIGEN = (process.env.SMOKE_BASE || 'http://localhost:8899').replace(/\/$/, '');
// La ruta se elige a mano (SMOKE_PATH) en vez de deducirla del dominio.
const RUTA = process.env.SMOKE_PATH || '/es/muestra/';
const ES = RUTA.startsWith('/es');
const INICIO = ORIGEN + RUTA;

// El fondo (3,5 MB) se pide solo en segundo plano; se pulsa el botón por si aún no ha arrancado y se
// espera al recuento real en vez de a un tiempo fijo.
async function cargarFondo(page: Page) {
  const boton = page.locator('.lib-fondo');
  if (await boton.count()) await boton.click({ timeout: 5000 }).catch(() => {});
  await expect
    .poll(async () => total(page), { timeout: 120000 })
    .toBeGreaterThan(40000);
}

const facet = (page: Page, campo: string) => page.locator(`.lib-facets select[data-facet="${campo}"]`);
const chip = (page: Page, g: string) => page.locator(`.lib-chip[data-gen="${g}"]`);
// El estado dice «N libros» o «N libros para «q»»: el número es el primero que aparece.
const total = async (page: Page) => Number((((await page.locator('.lib-status').textContent()) || '').match(/[\d.,]+/) || ['0'])[0].replace(/[.,]/g, ''));
const filas = (page: Page) => page.locator('.lib-row');
const buscar = (page: Page) => page.locator('#libre input[type="search"]');

// Los miles van con punto en español y con coma en inglés: hay que quitar los dos.
const num = (s: string | null) => Number(((s || '').match(/[\d.,]+/) || ['0'])[0].replace(/[.,]/g, ''));

async function sumaSelect(page: Page, campo: string) {
  const textos = await facet(page, campo).locator('option').evaluateAll((os) =>
    (os as HTMLOptionElement[]).filter((o) => o.value).map((o) => o.textContent || ''),
  );
  return textos.reduce((t, s) => t + num((s.match(/\(([\d.,]+)\)/) || ['', '0'])[1]), 0);
}
async function sumaGeneros(page: Page) {
  const ns = await page.locator('.lib-chip[data-gen]:not([data-gen=""]) .lib-chip-n').allTextContents();
  return ns.reduce((t, s) => t + num(s), 0);
}

test.describe('biblioteca libre: buscador y géneros', () => {
  if (ES) test.use({ locale: 'es-ES' });

  test('los contadores de géneros y filtros cuadran con el total filtrado', async ({ page }) => {
    await page.goto(INICIO);
    await cargarFondo(page);
    const n = await total(page);
    // Sin filtros, cada eje suma el total: una obra, un género, un idioma, una época, una edición.
    expect(await sumaGeneros(page)).toBe(n);
    for (const c of ['lang', 'era', 'src']) expect(await sumaSelect(page, c)).toBe(n);

    // Con un género puesto, los OTROS ejes cuadran con lo filtrado y el de género sigue mostrando el
    // reparto global, para poder cambiar de género sin quedarse a ciegas.
    await chip(page, 'poe').click();
    const poe = await total(page);
    expect(poe).toBeGreaterThan(100);
    expect(poe).toBeLessThan(n);
    for (const c of ['lang', 'era', 'src']) expect(await sumaSelect(page, c)).toBe(poe);
    expect(await sumaGeneros(page)).toBe(n);

    // Dos ejes: el género se cuenta dentro del idioma elegido.
    await facet(page, 'lang').selectOption('es');
    const poeEs = await total(page);
    expect(poeEs).toBeGreaterThan(10);
    expect(poeEs).toBeLessThan(poe);
    const generosEnEs = await sumaGeneros(page);
    await chip(page, 'poe').click(); // quitarlo
    expect(await total(page)).toBe(generosEnEs);
  });

  test('un género filtra de verdad y queda en la URL', async ({ page }) => {
    await page.goto(INICIO);
    await cargarFondo(page);
    await chip(page, 'mis').click();
    await expect(chip(page, 'mis')).toHaveAttribute('aria-pressed', 'true');
    expect(new URL(page.url()).searchParams.get('genero')).toBe('mis');
    const tags = await filas(page).locator('.lib-tag').allTextContents();
    expect(tags.length).toBeGreaterThan(10);
    for (const t of tags) expect(t).toBe(ES ? 'Misterio y policiaca' : 'Mystery & crime');
  });

  test('la búsqueda acepta las palabras en cualquier orden y sin acentos', async ({ page }) => {
    await page.goto(INICIO);
    await cargarFondo(page);
    await buscar(page).fill('cervantes quijote');
    // Don Quijote ya abre la lista española: sin esperar al estado, se leería la lista sin filtrar.
    await expect(page.locator('.lib-status')).toContainText('cervantes quijote', { timeout: 10000 });
    await expect(filas(page).first().locator('.lib-title')).toContainText(/quijote/i, { timeout: 10000 });
    // Cada fila lleva las dos palabras entre título y autor (un ensayo de otro autor sobre «el Quijote
    // de Cervantes» también vale); no basta con que salga una.
    const textos = await filas(page).evaluateAll((ls) => ls.map((l) => ((l.querySelector('.lib-title')?.textContent || '') + ' ' + (l.querySelector('.lib-author')?.textContent || '')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()));
    expect(textos.length).toBeGreaterThan(0);
    for (const t of textos) {
      expect(t).toContain('cervantes');
      expect(t).toContain('quijote');
    }
    await expect(filas(page).first().locator('.lib-author')).toContainText(/cervantes/i);
    // Sin acentos encuentra lo mismo que con ellos.
    await buscar(page).fill('galdos');
    await expect.poll(() => total(page), { timeout: 10000 }).toBeGreaterThan(20);
    const sin = await total(page);
    await buscar(page).fill('Galdós');
    // El buscador espera 150 ms antes de filtrar; con el mismo total, hay que esperar a la URL.
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('Galdós');
    expect(await total(page)).toBe(sin);
  });

  test('lo que se escribe entero en el título sale antes que un trozo', async ({ page }) => {
    await page.goto(INICIO);
    await cargarFondo(page);
    await buscar(page).fill('dracula');
    await expect(page.locator('.lib-status')).toContainText('dracula', { timeout: 10000 });
    await expect(filas(page).first().locator('.lib-title')).toHaveText(/^Dr[aá]cula$/i, { timeout: 10000 });
  });

  test('buscar un autor trae sus obras antes que los libros sobre él', async ({ page }) => {
    await page.goto(INICIO);
    await cargarFondo(page);
    await buscar(page).fill('austen');
    await expect(page.locator('.lib-status')).toContainText('austen', { timeout: 10000 });
    const autores = await filas(page).locator('.lib-author').allTextContents();
    expect(autores.slice(0, 3).every((a) => /austen/i.test(a))).toBe(true);
  });

  test('no ofrece libros de Standard Ebooks que hay que bajar de su web', async ({ page }) => {
    await page.goto(INICIO);
    await cargarFondo(page);
    await facet(page, 'src').selectOption('se');
    // Solo las dos ediciones que servimos nosotros (OFRECER_SE en scripts/catalogo-libros.mjs).
    await expect(filas(page)).toHaveCount(2, { timeout: 10000 });
    const enlaces = await filas(page).locator('a[href*="sample="]').evaluateAll((as) => as.map((a) => new URL((a as HTMLAnchorElement).href).searchParams.get('sample')));
    expect(enlaces.sort()).toEqual(['frankenstein', 'time-machine']);
  });

  test('la lista inglesa abre con la portada medida', async ({ page }) => {
    test.skip(ES, 'la portada elegida es la inglesa');
    await page.goto(INICIO);
    await cargarFondo(page);
    await expect(filas(page).first().locator('.lib-title')).toHaveText('Frankenstein');
    await expect(filas(page).nth(1).locator('.lib-title')).toHaveText('The Time Machine');
    // Buscando manda lo que mejor casa, no la portada.
    await buscar(page).fill('austen');
    await expect(filas(page).first().locator('.lib-author')).toContainText(/austen/i, { timeout: 10000 });
  });

  test('la vista inicial abre con libros leídos, no por orden alfabético', async ({ page }) => {
    await page.goto(INICIO);
    await cargarFondo(page);
    const titulos = await filas(page).locator('.lib-title').allTextContents();
    expect(titulos.length).toBe(24);
    // El alfabético abría en «!Tention» y «813»: un título que empieza por signo o cifra delata
    // que el orden por popularidad no se aplicó.
    expect(titulos[0]).not.toMatch(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ¡¿]/);
    expect([...titulos].sort((a, b) => a.localeCompare(b))).not.toEqual(titulos);
    // En la página española, el primero está en español.
    const meta = await filas(page).first().locator('.lib-meta').textContent();
    expect(meta).toContain(ES ? 'Español' : 'English');
  });

  test('el estado de la URL se restaura al entrar', async ({ page }) => {
    await page.goto(INICIO + '?q=poe&genero=ter');
    await expect(buscar(page)).toHaveValue('poe');
    await expect(chip(page, 'ter')).toHaveAttribute('aria-pressed', 'true', { timeout: 15000 });
    await cargarFondo(page).catch(() => {}); // con filtros el total es pequeño: basta con que cargue
    await expect.poll(() => filas(page).count(), { timeout: 60000 }).toBeGreaterThan(0);
    const tags = await filas(page).locator('.lib-tag').allTextContents();
    for (const t of tags) expect(t).toBe(ES ? 'Terror' : 'Horror');
  });

  test('pulsar el autor busca sus obras y «Quitar filtros» lo deja todo como al principio', async ({ page }) => {
    await page.goto(INICIO);
    await cargarFondo(page);
    const n = await total(page);
    const autor = ((await filas(page).first().locator('.lib-author').textContent()) || '').split(',')[0].trim();
    await filas(page).first().locator('.lib-author').click();
    await expect(buscar(page)).toHaveValue(autor);
    await expect.poll(() => total(page)).toBeLessThan(n);
    await page.locator('.lib-clear').click();
    await expect(buscar(page)).toHaveValue('');
    await expect.poll(() => total(page)).toBe(n);
    expect(new URL(page.url()).search).toBe('');
  });

  test('sin resultados lo dice y no deja filas', async ({ page }) => {
    await page.goto(INICIO);
    await cargarFondo(page);
    await buscar(page).fill('zzzzqqq');
    await expect.poll(() => filas(page).count(), { timeout: 10000 }).toBe(0);
    await expect(page.locator('.lib-status')).not.toHaveText(/\d/);
  });

  test('ordenar por autores más antiguos funciona con un género puesto', async ({ page }) => {
    await page.goto(INICIO);
    await cargarFondo(page);
    await chip(page, 'fil').click();
    await page.locator('.lib-sort').selectOption('year');
    await expect(page.locator('.lib-sort')).toHaveValue('year');
    await expect(filas(page).first().locator('.lib-meta')).toContainText(ES ? /a\.C\./ : /BC/);
    await expect(filas(page).first().locator('.lib-tag')).toHaveText(ES ? 'Filosofía' : 'Philosophy');
  });
});
