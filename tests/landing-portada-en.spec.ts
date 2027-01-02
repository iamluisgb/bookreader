import { test, expect } from '@playwright/test';
// Portada en inglés (dic-2026): la misma que /es/, con Sherlock Holmes. Lo que cambia vive en textos.js.
const BASE = 'http://localhost:8899';

test.describe('portada en inglés', () => {
  test.use({ locale: 'en-US' });

  test('las frases se explican y no queda castellano', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + '/');
    await expect(page.locator('h1')).toHaveText('You will forget this paragraph.');
    await page.locator('.frase[data-r="2"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#respuesta')).toContainText('Holmes is wrong');
    expect(await page.locator('main').innerText()).not.toMatch(/[ñ¿¡«»]/);
    expect(errors).toEqual([]);
  });

  test('la pregunta enseña el párrafo marcado y guarda la tarjeta de Holmes', async ({ page }) => {
    await page.goto(BASE + '/');
    await page.locator('#opciones button[data-o="elastic"]').click();
    await expect(page.locator('#resTexto')).toContainText('Holmes calls a mistake');
    await expect(page.locator('#vuelve mark')).toHaveText(['a', 'little', 'empty', 'attic,']);
    await expect(page.locator('#guardar')).toHaveAttribute('href', /^app\/\?sample=pg:244&.*tarjeta=holmes$/);
  });

  test('buscar pone delante los libros en inglés y encuentra al autor en cualquier idioma', async ({ page }) => {
    await page.route(/\/torre\.js(\?|$)/, (r) => r.abort());
    await page.goto(BASE + '/');
    await page.locator('#q').fill('Aristóteles');
    await expect(page.locator('#hTit')).toContainText('books for “Aristóteles”');
    await expect(page.locator('#lista li').first()).toContainText('Aristotle');
    await expect(page.locator('#lista .h-g').first()).toHaveText('English');
    await expect(page.locator('#hCatalogo')).toHaveAttribute('href', /^samples\/\?q=/);
    await page.locator('#hIdiomas button[data-g="es"]').click();
    await expect(page.locator('#lista .h-g').first()).toHaveText('Spanish');
  });

  test('las capas y el estante cargan sus fotos en inglés', async ({ page }) => {
    const malas: string[] = [], pedidas: string[] = [];
    page.on('response', (r) => { if (/portada\//.test(r.url())) { pedidas.push(r.url()); if (r.status() >= 400) malas.push(r.url()); } });
    await page.goto(BASE + '/');
    await page.locator('.capas').scrollIntoViewIfNeeded();
    await expect.poll(() => pedidas.some((u) => /capas-en\/dorso\.webp/.test(u))).toBe(true);
    await page.locator('#fin').scrollIntoViewIfNeeded();
    await expect.poll(() => pedidas.some((u) => /estante-en\/ancha-10/.test(u))).toBe(true);
    expect(pedidas.filter((u) => /\/(capas|estante)\//.test(u))).toEqual([]);
    expect(malas).toEqual([]);
  });

  test('la página cuenta con todas las claves que usa la española', async ({ page }) => {
    const claves = async (u: string) => {
      await page.goto(BASE + u);
      return page.evaluate(async () => Object.keys((await import(document.querySelector<HTMLScriptElement>('script[src*="portada.js"]')!.src.replace('portada.js', 'textos.js'))).T).sort());
    };
    expect(await claves('/?lang=en')).toEqual(await claves('/es/?lang=es'));
  });
});
