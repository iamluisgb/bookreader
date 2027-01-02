import { test, expect, type Page } from '@playwright/test';
// «Pregunta sin levantar la vista» (la sección de las capas) avanza sola con el tiempo: el scroll
// ni la mueve ni la retiene. Se mueve más de 5 s, así que se puede pausar (WCAG 2.2.2).
const BASE = 'http://localhost:8899';
const paso = (page: Page) => page.locator('.capas .paso').evaluateAll((l) => l.findIndex((e) => e.classList.contains('ya')));
// La postura de todas las piezas: si no cambia, la escena está quieta.
const foto = (page: Page) => page.locator('#toma').evaluate((e) => [...e.querySelectorAll<HTMLElement>('.capa, .pieza')].map((x) => x.style.cssText).join('|'));
const llenos = (page: Page) => page.locator('.capas .avance i').evaluateAll((l) => l.map((e) => Math.round(new DOMMatrix(getComputedStyle(e).transform).a * 1000) / 1000));
const aLaSeccion = (page: Page, mas = 0) => page.locator('.capas').evaluate((e, mas) => scrollTo({ top: e.getBoundingClientRect().top + scrollY + mas, behavior: 'instant' as ScrollBehavior }), mas);
async function abre(page: Page, ruta: string) {
  await page.clock.install();
  await page.goto(BASE + ruta);
  await aLaSeccion(page);
}
// El reloj va falso; la descarga de los fotogramas, no: se avanza a saltos hasta que ocurra.
const avanza = async (page: Page, s: number) => { for (let i = 0; i < s * 10; i++) await page.clock.runFor(100); };
// El observador de la pantalla avisa al pintar, cuando quiera la máquina. Los avisos se entregan en el orden en
// que se crearon los observadores: cuando llega el de uno nuevo, la sección ya tiene el suyo.
const asienta = (page: Page) => page.evaluate(() => new Promise<void>((r) => { const o = new IntersectionObserver(() => { o.disconnect(); r(); }); o.observe(document.body); }));
const hastaPaso = (page: Page, n: number) => expect.poll(async () => { await avanza(page, 1); return paso(page); }, { timeout: 40000 }).toBe(n);

for (const [ruta, locale, pausar, reanudar] of [['/es/?lang=es', 'es-ES', 'Pausar', 'Reanudar'], ['/?lang=en', 'en-US', 'Pause', 'Resume']]) {
  test.describe(`las capas avanzan solas ${ruta}`, () => {
    test.use({ locale });

    test('sin tocar el scroll pasan los tres pasos y vuelve a empezar', async ({ page }) => {
      await abre(page, ruta);
      // La sección no reserva altura para el scroll ni deja hueco.
      const alto = await page.locator('.capas').evaluate((e) => e.getBoundingClientRect().height / innerHeight);
      expect(alto).toBeLessThan(1.05);
      const y = await page.evaluate(() => scrollY);
      await hastaPaso(page, 1);
      await hastaPaso(page, 2);
      await hastaPaso(page, 0);
      expect(await page.evaluate(() => scrollY)).toBe(y);
    });

    test('el scroll no la altera, pausa la para y fuera de pantalla no corre', async ({ page }) => {
      await abre(page, ruta);
      await hastaPaso(page, 1);
      await page.getByRole('button', { name: new RegExp(`^${pausar}`) }).click();
      const quieta = await foto(page);
      await aLaSeccion(page, 300);
      await avanza(page, 10);
      expect(await paso(page)).toBe(1);
      expect(await foto(page)).toBe(quieta);
      await aLaSeccion(page);
      await page.getByRole('button', { name: new RegExp(`^${reanudar}`) }).click();
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
      await asienta(page);
      const fuera = await foto(page);
      await avanza(page, 10);
      expect(await foto(page)).toBe(fuera);
      expect(await paso(page)).toBe(1);
      await aLaSeccion(page);
      await hastaPaso(page, 2);
    });

    test('la barra avanza con el tiempo, se congela con la pausa y se vacía al volver a empezar', async ({ page }) => {
      await abre(page, ruta);
      const tramos = page.locator('.capas .avance button');
      await expect(tramos).toHaveCount(3);
      const textos = await page.locator('.capas .paso').evaluateAll((l) => l.map((e) => [...e.children].map((c) => c.textContent).join(' ')));
      for (let i = 0; i < 3; i++) await expect(tramos.nth(i)).toHaveAccessibleName(textos[i]);
      expect(await page.locator('.capas .avance [aria-live], .capas .avance[aria-live], .capas .avance [role=progressbar]').count()).toBe(0);
      await hastaPaso(page, 1);
      await expect(tramos.nth(1)).toHaveAttribute('aria-current', 'step');
      expect(await page.locator('.capas .avance [aria-current]').count()).toBe(1);
      const a = await llenos(page);
      expect(a[0]).toBe(1);
      expect(a[2]).toBe(0);
      await avanza(page, 1);
      expect((await llenos(page))[1]).toBeGreaterThan(a[1]);
      await page.getByRole('button', { name: new RegExp(`^${pausar}`) }).click();
      const quieta = await llenos(page);
      await avanza(page, 5);
      expect(await llenos(page)).toEqual(quieta);
      await page.getByRole('button', { name: new RegExp(`^${reanudar}`) }).click();
      await hastaPaso(page, 2);
      await hastaPaso(page, 0);
      const [uno, dos, tres] = await llenos(page);
      expect(uno).toBeLessThan(0.5);
      expect([dos, tres]).toEqual([0, 0]);
    });

    test('tocar un tramo lleva al principio de su paso, también en pausa', async ({ page }) => {
      await abre(page, ruta);
      await hastaPaso(page, 1);
      const tramos = page.locator('.capas .avance button');
      await page.getByRole('button', { name: new RegExp(`^${pausar}`) }).click();
      for (const i of [2, 0, 1]) {
        await tramos.nth(i).click();
        expect(await paso(page)).toBe(i);
        expect(await llenos(page)).toEqual([0, 1, 2].map((n) => (n < i ? 1 : 0)));
        await expect(tramos.nth(i)).toHaveAttribute('aria-current', 'step');
      }
    });
  });
}

// Cada texto se lee entero: 4,5 s o más por paso, unos 16 s el ciclo; y cada tramo mide lo que dura el suyo.
test('ritmo: tres pasos de 5, 5 y 6 s y tramos proporcionales', async ({ page }) => {
  await abre(page, '/es/?lang=es');
  const tramos = page.locator('.capas .avance button');
  await hastaPaso(page, 1);
  // Reloj parado: solo cuenta lo que se avanza aquí, no lo que tarde la máquina.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await tramos.first().click();
  const cambios: number[] = [];
  let ms = 0;
  for (let n = 0; cambios.length < 3 && ms < 30000; ms += 100) {
    await page.clock.runFor(100);
    const ahora = await paso(page);
    if (ahora !== n) { n = ahora; cambios.push((ms + 100) / 1000); }
  }
  [5, 10, 16].forEach((s, i) => expect(Math.abs(cambios[i] - s)).toBeLessThan(0.4));
  const anchos = await tramos.evaluateAll((l) => l.map((e) => e.getBoundingClientRect().width));
  expect(anchos[1] / anchos[0]).toBeCloseTo(1, 1);
  expect(anchos[2] / anchos[0]).toBeCloseTo(6 / 5, 1);
});

for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1440, 900]]) {
  test(`la barra cabe junto al botón sin pisar nada a ${w} px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    for (const ruta of ['/es/?lang=es', '/?lang=en']) {
      await page.goto(BASE + ruta);
      await aLaSeccion(page);
      const caja = async (sel: string) => (await page.locator(sel).boundingBox())!;
      const boton = await caja('.capas .pausa'), barra = await caja('.capas .avance'), texto = await caja('.capas .pasos');
      expect(barra.x).toBeGreaterThanOrEqual(boton.x + boton.width);
      expect(barra.x + barra.width).toBeLessThanOrEqual(w);
      expect(barra.y).toBeGreaterThanOrEqual(texto.y + texto.height);
      for (const b of await page.locator('.capas .avance button').all()) {
        const c = (await b.boundingBox())!;
        expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(44);
      }
    }
  });
}

test('con la pestaña oculta se para', async ({ page }) => {
  await abre(page, '/es/?lang=es');
  await hastaPaso(page, 1);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  const antes = await foto(page);
  await avanza(page, 10);
  expect(await foto(page)).toBe(antes);
  expect(await paso(page)).toBe(1);
});

test('con movimiento reducido: estado final, los tres textos y sin botón', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(BASE + '/es/?lang=es');
  await page.locator('.capas').scrollIntoViewIfNeeded();
  // El estado final: la tarjeta por el dorso y la frase marcada.
  await expect(page.locator('#toma img[src$="dorso.webp"]').locator('..')).toHaveCSS('opacity', '1');
  await expect(page.locator('#toma img[src$="cara.webp"]').locator('..')).toHaveCSS('opacity', '0');
  await expect(page.locator('.capas .pausa')).toBeHidden();
  await expect(page.locator('.capas .avance')).toHaveCount(0);
  for (const p of await page.locator('.capas .paso').all()) await expect(p).toHaveCSS('opacity', '1');
});

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test('los tres textos se leen, uno debajo de otro, sin botón', async ({ page }) => {
    await page.goto(BASE + '/es/');
    await expect(page.locator('.capas .pausa')).toBeHidden();
    await expect(page.locator('.capas .avance')).toHaveCount(0);
    const cajas = [];
    for (const p of await page.locator('.capas .paso').all()) { await expect(p).toBeVisible(); cajas.push((await p.boundingBox())!); }
    for (let i = 1; i < cajas.length; i++) expect(cajas[i].y).toBeGreaterThanOrEqual(cajas[i - 1].y + cajas[i - 1].height);
  });
});

// Los 36 fotogramas daban tirones (y, fundidos, dos rotuladores a la vez): son piezas que se mueven.
test('cada cosa es una sola pieza, se mueve en cada cuadro y no baja nada hasta acercarse', async ({ page }) => {
  const pedidas: string[] = [];
  page.on('request', (r) => { const m = /capas\/([\w-]+)\.webp/.exec(r.url()); if (m && !m[1].endsWith('mesa')) pedidas.push(m[1]); });
  await page.clock.install();
  await page.goto(BASE + '/es/?lang=es');
  await page.waitForTimeout(800);
  expect(pedidas).toEqual([]);
  await aLaSeccion(page);
  await expect.poll(() => pedidas.slice().sort()).toEqual(['cara', 'dorso', 'hoja', 'marca', 'nota', 'rotulador']);
  await expect(page.locator('#toma')).toHaveClass(/listas/);
  const rot = page.locator('#toma img[src$="rotulador.webp"]').locator('..'), sitios = new Set<string>();
  await asienta(page);
  await avanza(page, 1);
  for (let i = 0; i < 15; i++) { await page.clock.runFor(34); sitios.add(await rot.evaluate((e) => (e as HTMLElement).style.transform)); }
  expect(sitios.size).toBeGreaterThan(12);
  for (const n of ['nota', 'rotulador', 'cara', 'dorso']) await expect(page.locator(`#toma img[src$="${n}.webp"]`)).toHaveCount(1);
});
