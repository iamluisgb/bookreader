import { test, expect } from '@playwright/test';
import path from 'path';
import { epubRarezas } from './fixture-books';

// Defectos vistos en libros reales de la biblioteca de muestra (Niebla y The Time Machine).

const texto = (page) => page.evaluate(() => {
  const box = document.querySelector('#epub-container')!.getBoundingClientRect();
  const out: string[] = [];
  for (const f of document.querySelectorAll<HTMLIFrameElement>('#epub-container iframe')) {
    const left = f.getBoundingClientRect().left;
    for (const p of f.contentDocument!.querySelectorAll('p')) {
      const r = p.getBoundingClientRect();
      if (left + r.left >= box.left - 5 && left + r.left < box.right) out.push(p.textContent || '');
    }
  }
  return out.join(' ');
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('bookreader_lang', 'es'));
  await page.goto('/index.html');
  await page.setInputFiles('#file-input', epubRarezas());
  await expect.poll(() => texto(page)).toContain('Principio del capítulo 1');
});

test('el índice navega aunque escriba %40 donde el manifiesto dice @', async ({ page }) => {
  await page.click('#sidebar-toggle');
  await page.locator('#toc-list').getByText('Capítulo 3', { exact: true }).click();
  await expect.poll(() => texto(page)).toContain('Principio del capítulo 3');
});

test('un enlace del propio texto con %40 también llega', async ({ page }) => {
  await page.frameLocator('#epub-container iframe').locator('#enlace').click();
  await expect.poll(() => texto(page)).toContain('Principio del capítulo 3');
});

test('un título escondido con left:-999em no añade páginas en blanco', async ({ page }) => {
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => texto(page)).toContain('Principio del capítulo 2');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => texto(page)).toContain('Principio del capítulo 3');
});

// Al recargar, la app repone la posición de la URL, pero la apertura no acaba hasta paginar el
// libro entero: si en esos segundos el lector ya había saltado (una cita, el índice), volvía atrás.
test('moverse mientras el libro termina de abrirse no se deshace', async ({ page }) => {
  await page.goto('/index.html');
  await page.setInputFiles('#file-input', path.join(__dirname, '..', 'assets', 'muestra', 'niebla.epub'));
  await expect.poll(() => page.url(), { timeout: 15000 }).toContain('loc=');
  await page.reload();
  await page.waitForSelector('#ai-toggle:not([disabled])', { timeout: 15000 });
  await page.locator('#toc-list a').filter({ has: page.getByText('XI', { exact: true }) }).evaluate((a: HTMLElement) => a.click());
  const chapter = page.locator('#toc-list a.current .toc-label');
  await expect(chapter).toHaveText('XI', { timeout: 10000 });
  await expect(page.locator('#toc-list .toc-page').first()).toBeAttached({ timeout: 40000 });   // paginado
  await page.waitForTimeout(1500);   // lo que tardaba en volver atrás
  await expect(chapter).toHaveText('XI');
});
