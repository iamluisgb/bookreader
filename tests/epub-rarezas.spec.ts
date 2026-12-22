import { test, expect } from '@playwright/test';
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
