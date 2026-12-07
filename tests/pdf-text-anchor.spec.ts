import { test, expect } from '@playwright/test';
import path from 'path';

const PDF_PATH = path.join(__dirname, 'test-multipage.pdf');

// P61 F1 · Un subrayado de PDF que llega solo con su TEXTO (lo escribe un agente por el MCP, o
// se copia de otra versión del libro) lo coloca el lector al abrir el libro. El camino real: se
// dejan los pendientes en localStorage, se recarga y se vuelve a abrir el mismo PDF.
// Reabrir el mismo libro tras recargar, como lo haría el lector.
async function reopen(page) {
  await page.reload();
  // La app reabre sola el último libro; si en vez de eso enseña la biblioteca, se pulsa
  // «Continuar leyendo».
  const cont = page.getByRole('button', { name: /Continuar leyendo test-multipage/ });
  await expect.poll(async () => (await page.evaluate(() => document.body.classList.contains('reading'))) || (await cont.isVisible()),
    { timeout: 30000 }).toBe(true);
  if (!(await page.evaluate(() => document.body.classList.contains('reading')))) await cont.click();
  await page.waitForFunction(() => document.body.classList.contains('reading'), null, { timeout: 30000 });
  await page.waitForSelector('#pdf-container .textLayer span', { state: 'attached', timeout: 30000 });
}

// test-multipage.pdf: 8 páginas; «Pagina N de 8» es único por página y el lorem ipsum se repite
// en todas.
test('P61: al abrir el PDF se colocan los subrayados de texto; lo que no casa queda «sin colocar»', async ({ page }) => {
  await page.goto('/index.html');
  await page.setInputFiles('#file-input', PDF_PATH);
  await page.waitForSelector('#pdf-container .textLayer span', { timeout: 30000 });

  // Tres pendientes como los deja el MCP: rects vacíos, página como pista. Se crean con addPdf
  // para que vayan a la clave real del libro (no existe hasta el primer subrayado).
  const key = await page.evaluate(async () => {
    const H: any = await import('/js/highlights.js');
    H.addPdf(1, [], 'Pagina 3 de 8', '#f06292', 'Pág. 1', '');                        // está en la 3
    H.addPdf(2, [], 'Lorem ipsum dolor sit amet, consectetur', '#f06292', 'Pág. 2', ''); // en las 8: ambiguo
    H.addPdf(4, [], 'Este pasaje no aparece en el documento', '#f06292', 'Pág. 4', '');  // no está
    return Object.keys(localStorage).find(k => k.startsWith('bookreader_highlights_'));
  });
  expect(key, 'el libro abierto tiene su clave de subrayados').toBeTruthy();
  // La ficha del libro se guarda después de pintar (lleva la portada): sin ella, al recargar
  // no hay libro que reabrir.
  await expect.poll(() => page.evaluate(async () => (await (await import('/js/library/store.js')).getAllBooks()).length),
    { timeout: 20000 }).toBe(1);

  // Recargar y volver a abrir el mismo fichero (mismo hash → mismo libro): la apertura coloca.
  await reopen(page);

  await expect.poll(async () => page.evaluate((k) => {
    const list = JSON.parse(localStorage.getItem(k!) || '[]');
    return list.filter((h: any) => !h.deleted)
      .map((h: any) => [h.text.slice(0, 13), h.page, (h.rects || []).length > 0, h.unplaced ? h.unplaced.reason : null]);
  }, key), { timeout: 20000 }).toEqual([
    ['Pagina 3 de 8', 3, true, null],
    ['Lorem ipsum d', 2, false, 'ambiguous'],
    ['Este pasaje n', 4, false, 'not_found'],
  ]);

  // El colocado cae en la línea de «Pagina 3 de 8»: arriba de la página y estrecho.
  const r = await page.evaluate((k) => JSON.parse(localStorage.getItem(k!)!).find((h: any) => h.text === 'Pagina 3 de 8').rects, key);
  expect(r).toHaveLength(1);
  expect(r[0].top).toBeLessThan(0.2);
  expect(r[0].width).toBeGreaterThan(0.05);
  expect(r[0].width).toBeLessThan(0.4);

  // La lista lateral dice qué pasó con cada uno, y el ambiguo lleva a la primera página candidata.
  const items = page.locator('.highlight-item');
  await expect(items.filter({ hasText: 'Pagina 3 de 8' }).locator('.highlight-unplaced-note')).toHaveCount(0);
  await expect(items.filter({ hasText: 'Lorem ipsum dolor sit amet, consectetur' }).locator('.highlight-unplaced-note'))
    .toHaveText(/págs?\. 1, 2, 3, 4, 5$|pp\. 1, 2, 3, 4, 5$/);
  await expect(items.filter({ hasText: 'no aparece en el documento' }).locator('.highlight-unplaced-note'))
    .toHaveText(/no está|not in this book/);

  // Y el colocado se pinta al ir a su página.
  await page.evaluate(async () => {
    await (await import('/js/pdf-reader.js') as any).goTo(3);
  });
  await expect(page.locator('#pdf-container .pdf-page[data-page="3"] .pdf-hl-group')).toHaveCount(1, { timeout: 10000 });

  // Abrir otra vez no reintenta ni cambia nada: el veredicto se guarda.
  const stamp = await page.evaluate((k) => JSON.parse(localStorage.getItem(k!)!).find((h: any) => h.text.startsWith('Este pasaje')).updatedAt, key);
  await reopen(page);
  await page.waitForTimeout(1500);
  const again = await page.evaluate((k) => JSON.parse(localStorage.getItem(k!)!).find((h: any) => h.text.startsWith('Este pasaje')).updatedAt, key);
  expect(again).toBe(stamp);
});
