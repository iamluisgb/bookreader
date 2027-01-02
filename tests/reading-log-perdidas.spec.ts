import { test, expect, type Page } from '@playwright/test';
import path from 'path';
import { pdfConIndice } from './fixture-books';

// BR-61 — lectura real que el registro descartaba. Los de abajo inyectan el reloj en
// `position()`; los del final abren la app de verdad con el reloj de Playwright.

const U = 205;

// Ejecuta un guion sobre el registro real y devuelve los milisegundos contados.
// Guion: ['ir', unidad, unidadesEnPantalla] | ['esperar', segundos] | ['salto'] | ['ocultar', segundos]
type Paso = ['ir', number, number?] | ['esperar', number] | ['salto'] | ['ocultar', number] | ['otro'];
async function contado(page: Page, guion: Paso[], opts = { unitWords: U, maxStep: 4 }) {
  return (await registro(page, guion, opts)).ms;
}

// Lo mismo con palabras y reparto por días. `hora`: [h, m, s] locales del 1-ene-2027.
async function registro(page: Page, guion: Paso[], opts = { unitWords: U, maxStep: 4 }, hora = [12, 0, 0]) {
  return page.evaluate(async ({ guion, opts, hora }) => {
    const RL = await import('/js/reading-log.js');
    const real = Date.now;
    let now = new Date(2027, 0, 1, hora[0], hora[1], hora[2]).getTime();
    Date.now = () => now;                       // el oyente de visibilidad usa Date.now
    const id = `libro-${Math.random()}`;
    const ver = (v: string) => {
      Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    try {
      await RL.startBook(id, opts);
      for (const [que, a, b] of guion as any[]) {
        if (que === 'ir') RL.position(a, now, b || 0);
        else if (que === 'esperar') now += a * 1000;
        else if (que === 'salto') RL.markJump();
        else if (que === 'otro') { await RL.startBook(`otro-${Math.random()}`, opts); }
        else { ver('hidden'); await RL.flush(); now += a * 1000; ver('visible'); }
      }
      await RL.endBook(now);
      const s = await RL.summary(3, now);
      const b = s.books[id];
      return {
        ms: b?.ms || 0, words: b?.words || 0,
        dias: Object.entries(b?.byDay || {}).sort().map(([, v]: any) => v.ms),
      };
    } finally { Date.now = real; }
  }, { guion, opts, hora });
}

// `n` páginas seguidas desde la unidad `desde`, `seg` segundos cada una (sin cerrar la última).
const leer = (desde: number, n: number, seg = 60): Paso[] =>
  Array.from({ length: n }, (_, i): Paso[] => [['ir', desde + i], ['esperar', seg]]).flat();

const s = (n: number) => n * 1000;

test.describe('lo que se descartaba y es lectura', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/'); });

  test('pantalla ancha: una vuelta de página de 5 localizaciones no es un salto', async ({ page }) => {
    const guion: Paso[] = [];
    for (let i = 0; i <= 5; i++) guion.push(['ir', 10 + i * 5, 5], ['esperar', 240]);
    expect(await contado(page, guion)).toBe(s(6 * 240 - 240) + s(240));
  });

  test('pantalla ancha y lector pausado: 300 s por pantalla de 900 palabras', async ({ page }) => {
    const ms = await contado(page, [['ir', 10, 4], ['esperar', 300], ['ir', 14, 4], ['esperar', 300], ['ir', 18, 4]]);
    expect(ms).toBe(s(600));
  });

  test('volver una pantalla atrás cuenta el tiempo de la que se deja', async ({ page }) => {
    const ms = await contado(page, [
      ['ir', 10], ['esperar', 50], ['ir', 11], ['esperar', 45],
      ['ir', 10], ['esperar', 30], ['ir', 11], ['esperar', 50], ['ir', 12],
    ]);
    expect(ms).toBe(s(50 + 45 + 30 + 50));
  });

  test('cambiar de app a mitad de página no se come los trozos', async ({ page }) => {
    const ms = await contado(page, [
      ['ir', 10], ['esperar', 50], ['ir', 11], ['esperar', 50], ['ir', 12],
      ['esperar', 12], ['ocultar', 600], ['esperar', 9], ['ir', 13], ['esperar', 50], ['ir', 14],
    ]);
    expect(ms).toBe(s(50 + 50 + 12 + 9 + 50));  // los 10 min fuera, no
  });

  test('en móvil, dos localizaciones no duran lo mismo y las cortas también cuentan', async ({ page }) => {
    // Pantallas de ~150 palabras a 450 ppm: cada localización son 1 o 2 pantallas (20 o 40 s).
    const guion: Paso[] = [['ir', 10], ['esperar', 40], ['ir', 11], ['esperar', 20], ['ir', 12],
      ['esperar', 18], ['ir', 13], ['esperar', 40], ['ir', 14]];
    expect(await contado(page, guion)).toBe(s(40 + 20 + 18 + 40));
  });

  test('PDF: una página corta entre densas cuenta, aunque la media del libro diga otra cosa', async ({ page }) => {
    const ms = await contado(page,
      [['ir', 5], ['esperar', 100], ['ir', 6], ['esperar', 25], ['ir', 7], ['esperar', 100], ['ir', 8]],
      { unitWords: 500, maxStep: 2 });
    expect(ms).toBe(s(225));
  });
});

test.describe('lo que sigue sin contar: el libro abierto sin nadie delante', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/'); });

  test('dejar una pantalla ancha abierta una hora, con y sin pasar página después', async ({ page }) => {
    expect(await contado(page, [['ir', 10, 5], ['esperar', 3600]])).toBe(0);
    expect(await contado(page, [['ir', 10, 5], ['esperar', 3600], ['ir', 15, 5]])).toBe(0);
    expect(await contado(page, [['ir', 10, 5], ['esperar', 3600], ['ir', 5, 5]])).toBe(0);
  });

  test('leer y dejarlo: solo lo leído', async ({ page }) => {
    const ms = await contado(page,
      [['ir', 10], ['esperar', 50], ['ir', 11], ['esperar', 50], ['ir', 12], ['esperar', 3600]]);
    expect(ms).toBe(s(100));
  });

  test('fuera de la app no cuenta nada', async ({ page }) => {
    expect(await contado(page, [['ir', 10], ['ocultar', 3600]])).toBe(0);
  });

  test('un barrido tras leer cuela como mucho dos pantallas', async ({ page }) => {
    const guion: Paso[] = [];
    for (let i = 0; i < 6; i++) guion.push(['ir', 10 + i], ['esperar', 50]);
    for (let i = 0; i < 30; i++) guion.push(['ir', 16 + i], ['esperar', 8]);
    const ms = await contado(page, guion);
    expect(ms).toBeGreaterThanOrEqual(s(300));
    expect(ms).toBeLessThanOrEqual(s(316));
  });

  test('barrer nada más abrir o tras un salto sigue sin contar', async ({ page }) => {
    const barrido: Paso[] = [];
    for (let i = 0; i < 30; i++) barrido.push(['ir', 10 + i], ['esperar', 8]);
    expect(await contado(page, barrido)).toBe(0);
    expect(await contado(page, [['ir', 10], ['esperar', 50], ['salto'], ...barrido])).toBe(0);
  });
});

test.describe('tras un salto', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/'); });

  test('seguir leyendo: cuentan los 10 minutos de 10', async ({ page }) => {
    const r = await registro(page, [['salto'], ...leer(100, 10)]);
    expect(r.ms).toBe(s(600));
    expect(r.words).toBe(10 * U);
  });

  test('dos páginas y cerrar, o cambiar de libro: 0', async ({ page }) => {
    const dos: Paso[] = [['salto'], ...leer(100, 2), ['ir', 102]];
    expect(await contado(page, dos)).toBe(0);
    expect(await contado(page, [...dos, ['otro']])).toBe(0);
  });

  test('buscar a saltos, con dos páginas en cada sitio: 0', async ({ page }) => {
    const guion: Paso[] = [];
    for (let i = 0; i < 6; i++) guion.push(['salto'], ...leer(100 + i * 20, 2), ['ir', 102 + i * 20]);
    expect(await contado(page, guion)).toBe(0);
  });

  test('un barrido tira lo guardado y hay que volver a encadenar', async ({ page }) => {
    const barrido: Paso[] = [['salto'], ...leer(100, 2, 50), ...leer(102, 6, 3)];
    expect(await contado(page, [...barrido, ...leer(108, 4, 50)])).toBe(s(200));
    expect(await contado(page, [...barrido, ...leer(108, 2, 50)])).toBe(0);
  });

  test('una página y dos pasadas rápidas no bastan para salir', async ({ page }) => {
    expect(await contado(page, [['salto'], ...leer(100, 1, 50), ...leer(101, 2, 8), ['ir', 103]])).toBe(0);
  });

  test('una ausencia con la pantalla encendida tira lo guardado', async ({ page }) => {
    const guion: Paso[] = [['salto'], ...leer(100, 2), ['ir', 102], ['esperar', 3600], ...leer(103, 2), ['ir', 105]];
    expect(await contado(page, guion)).toBe(0);
  });

  test('cambio de día: cada tramo, en el día en que acabó', async ({ page }) => {
    const r = await registro(page, [['salto'], ...leer(100, 4)], undefined, [23, 58, 30]);
    expect(r.dias).toEqual([s(60), s(180)]);
  });

  test('releer páginas ya contadas suma el tiempo, no las palabras', async ({ page }) => {
    const r = await registro(page, [...leer(100, 4), ['ir', 104], ['salto'], ...leer(100, 4)]);
    expect(r.ms).toBe(s(480));
    expect(r.words).toBe(4 * U);
  });

  test('volver atrás no acerca la salida; su tiempo cuenta si acaba en lectura', async ({ page }) => {
    const vaiven: Paso[] = [['salto'], ...leer(100, 2, 50), ...leer(100, 1, 50), ['ir', 101], ['esperar', 50]];
    expect(await contado(page, [['salto'], ['ir', 100], ['esperar', 50], ['ir', 101], ['esperar', 50],
      ['ir', 100], ['esperar', 50], ['ir', 101]])).toBe(0);
    expect(await contado(page, [...vaiven, ['ir', 102], ['esperar', 50], ['ir', 103]])).toBeGreaterThanOrEqual(s(250));
  });

  test('salir un momento no pierde lo guardado, ni cuenta el tiempo fuera', async ({ page }) => {
    const guion = (fuera: number): Paso[] =>
      [['salto'], ...leer(100, 2), ['ir', 102], ['esperar', 30], ['ocultar', fuera], ['esperar', 30], ...leer(103, 2), ['ir', 105]];
    expect(await contado(page, guion(120))).toBe(s(300));
    expect(await contado(page, guion(3600))).toBe(s(150));   // solo la cadena de después
  });
});

// ---- En la app -------------------------------------------------------------

async function abrir(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  const fc = page.waitForEvent('filechooser');
  await page.click('.lib-empty .lib-upload');
  await (await fc).setFiles(file);
}

const leidoMs = (page: Page) => page.evaluate(async () => {
  const RL = await import('/js/reading-log.js');
  await RL.flush();
  return (await RL.summary(1)).ms;
});

const pdfDeTexto = () => pdfConIndice({ pages: 12, chapters: 2 });
const paginaActual = (page: Page) => page.evaluate(async () => (await import('/js/pdf-reader.js')).getCurrentPage());
const irSiguiente = (page: Page) => page.evaluate(async () => { await (await import('/js/pdf-reader.js')).next(); });

// El texto de la fixture es corto: con la página tipo, 90 s por página es lectura lenta.
const fijarPalabras = (page: Page) => page.evaluate(async () => { (await import('/js/reading-log.js')).setUnitWords(300); });

test('PDF: la primera página de la sesión cuenta', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await abrir(page, pdfDeTexto());
  await expect(page.locator('#progress-page')).toContainText('/ 12');
  await page.waitForLoadState('networkidle');
  await fijarPalabras(page);
  await page.clock.fastForward('01:30');
  await irSiguiente(page);
  const ms = await leidoMs(page);
  expect(ms).toBeGreaterThanOrEqual(s(90));
  expect(ms).toBeLessThan(s(100));
});

test('recargar restaura la posición sin tratarlo como un salto', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await abrir(page, pdfDeTexto());
  await expect(page.locator('#progress-page')).toContainText('/ 12');
  await irSiguiente(page);
  await expect(page).toHaveURL(/loc=2/);
  await page.clock.fastForward('00:01');
  await page.reload();
  await expect(page.locator('#progress-page')).toContainText('2 / 12');
  await page.waitForLoadState('networkidle');
  await page.clock.fastForward('00:01');
  await fijarPalabras(page);
  const antes = await leidoMs(page);
  await page.clock.fastForward('01:30');
  await irSiguiente(page);
  expect(await paginaActual(page)).toBe(3);
  expect(await leidoMs(page) - antes).toBeGreaterThanOrEqual(s(90));
});

test('EPUB a doble página en pantalla ancha: pasar páginas cuenta', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'es-ES' });
  await context.addInitScript(() => localStorage.setItem('bookreader_settings',
    JSON.stringify({ fontSize: 13, lineHeight: 1.3, columnWidth: 1120 })));
  const page = await context.newPage();
  await page.clock.install();
  await page.goto('/');
  await abrir(page, path.join(__dirname, 'test.epub'));
  await expect.poll(() => page.evaluate(async () => (await import('/js/epub-reader.js')).getBook()?.locations?.total || 0),
    { timeout: 30000 }).toBeGreaterThan(1);

  await page.evaluate(async () => { (await import('/js/epub-reader.js')).setReadingMode('spread'); });
  await page.waitForTimeout(1000);

  const inicio = () => page.evaluate(async () => {
    const R: any = await import('/js/epub-reader.js');
    return R.getBook().rendition.currentLocation().start.location as number;
  });
  const pasos: number[] = [];
  let antes = await inicio();
  for (let i = 0; i < 14; i++) {
    await page.clock.fastForward('03:00');
    await page.evaluate(async () => { (await import('/js/epub-reader.js')).next(); });
    await page.waitForTimeout(300);
    const ahora = await inicio();
    pasos.push(ahora - antes);
    antes = ahora;
  }
  expect(Math.max(...pasos)).toBeGreaterThan(4);      // el caso que se descartaba
  // 14 pantallas a 3 min (las mayores, de 8 localizaciones, son ~550 ppm). El margen es por las
  // casi vacías (portada, fin de capítulo), donde 3 min es demasiado poco texto para contar.
  expect(await leidoMs(page)).toBeGreaterThanOrEqual(8 * s(180));
  await context.close();
});
