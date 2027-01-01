import { test, expect, type Page } from '@playwright/test';
import { epubConAnclas } from './fixture-books';

// El anillo de foco del índice. Las filas van pegadas: el anillo general, 2 px por fuera, se metía
// en la vecina y la ficha del capítulo actual lo tapaba. Y salía tras pulsar con el ratón, en cuanto
// se pasaba página con las flechas.
test.describe('Índice — foco', () => {
  const filas = (page: Page) => page.locator('#toc-list a');

  async function abrir(page: Page) {
    await page.goto('/index.html');
    await page.setInputFiles('#file-input', epubConAnclas({ paragraphs: 8 }));
    await page.waitForSelector('#epub-container iframe', { timeout: 30000 });
    // Con los números de página puestos ya no se mueve nada en la lista.
    await expect(page.locator('#toc-list a .toc-page')).toHaveCount(12, { timeout: 30000 });
    await page.getByRole('button', { name: 'Índice y notas', exact: true }).click();
    await expect(filas(page).first()).toBeVisible();
  }

  // Lo que ocupa el anillo por fuera de su fila, y si alguna vecina pinta encima de él.
  const anillo = (page: Page, i: number) => filas(page).nth(i).evaluate((a) => {
    const cs = getComputedStyle(a);
    const ancho = parseFloat(cs.outlineWidth), fuera = ancho + parseFloat(cs.outlineOffset);
    const r = a.getBoundingClientRect(), x = r.left + r.width / 2;
    const arriba = (y: number) => document.elementFromPoint(x, y)?.closest('#toc-list a');
    return {
      teclado: a.matches(':focus-visible'), estilo: cs.outlineStyle, ancho, fuera,
      z: Number(cs.zIndex) || 0,
      tapado: [r.top + 0.5, r.bottom - 0.5].some((y) => arriba(y) !== a),
    };
  });

  test('pulsar con el ratón y seguir leyendo con las flechas no deja el anillo en la fila', async ({ page }) => {
    await abrir(page);
    await filas(page).nth(4).click();
    await expect(filas(page).nth(4)).toHaveClass(/current/);

    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#toc-list a:focus-visible')).toHaveCount(0);
    await expect(page.locator('#toc-list a:focus')).toHaveCount(0);

    // Quien pase al teclado no empieza de cero: Tab sigue desde la fila pulsada.
    await page.keyboard.press('Tab');
    await expect(filas(page).nth(5)).toBeFocused();
  });

  test('con el teclado, el anillo se ve entero y al ancho de la ficha actual', async ({ page }) => {
    await abrir(page);
    await filas(page).nth(4).focus();
    await page.keyboard.press('Enter');
    await expect(filas(page).nth(4)).toHaveClass(/current/);
    await expect(filas(page).nth(4)).toBeFocused();   // abrir un capítulo con Intro conserva el foco

    // La ficha actual dibuja su borde 1 px por fuera (box-shadow): el anillo acaba ahí mismo.
    for (const i of [3, 4, 5, 0, 11]) {
      await filas(page).nth(i).focus();
      const a = await anillo(page, i);
      expect(a, `fila ${i}`).toMatchObject({ teclado: true, estilo: 'solid', ancho: 2, fuera: 1, tapado: false });
      expect(a.z, `fila ${i} por encima de sus vecinas`).toBeGreaterThan(0);
    }
  });

  test('un capítulo atenuado por el objetivo enseña el foco sin atenuar', async ({ page }) => {
    await abrir(page);
    await filas(page).nth(6).evaluate((a) => a.classList.add('ai-toc-low'));
    await expect(filas(page).nth(6)).toHaveCSS('opacity', '0.4');
    await filas(page).nth(5).focus();
    await page.keyboard.press('Tab');
    await expect(filas(page).nth(6)).toHaveCSS('opacity', '1');
  });
});
