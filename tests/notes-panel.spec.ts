import { test, expect, type Page } from '@playwright/test';
import path from 'path';

// Panel izquierdo: el índice cuenta tu lectura (toc-marks.js), las notas se leen como un
// extracto del libro, y el buscador mira también en lo subrayado.

const EPUB_PATH = path.join(__dirname, '..', 'assets', 'muestra', 'niebla.epub');   // capítulos «I», «II»…

// Abre el libro, subraya tres pasajes (en desorden) y lee dentro del capítulo XI.
async function setup(page: Page) {
  await page.addInitScript(() => localStorage.setItem('bookreader_lang', 'es'));
  await page.goto('/index.html');
  await page.setInputFiles('#file-input', EPUB_PATH);
  await expect(page.locator('body')).toHaveClass(/reading/);
  await expect(page.locator('#toc-list .toc-page').first()).toBeAttached({ timeout: 40000 });   // ya paginado
  await expect.poll(() => page.evaluate(async () => (await (await import('/js/ai/db.js' as any)).getAll('bookText')).length), { timeout: 40000 }).toBeGreaterThan(0);
  await page.evaluate(async () => {
    const DB: any = await import('/js/ai/db.js'), H: any = await import('/js/highlights.js');
    const seg = await DB.loadSegmented((await DB.getAll('books'))[0].id);
    const pick = (chapter: string, n: number) => {
      let ch = '', left = n;
      for (const l of seg.annotatedText.split('\n')) {
        const h = /^## (.*)/.exec(l); if (h) { ch = h[1]; continue; }
        const m = /^\[\[(a\d+)\]\]\s*(.{40,})/.exec(l);
        if (m && ch === chapter && !left--) return { cfi: seg.anchors.get(m[1]).cfi, text: m[2].slice(0, 90) };
      }
      throw new Error('sin pasaje en ' + chapter);
    };
    const xi = pick('XI', 3), v1 = pick('V', 1), v2 = pick('V', 4);
    H.add(xi.cfi, xi.text, '#64b5f6', 'XI', 'palabrarara');
    H.add(v2.cfi, 'segundo de cinco', '#81c784', 'V');
    H.add(v1.cfi, 'primero de cinco', '#ffd54f', 'V');
    await (await import('/js/epub-reader.js' as any)).goTo(xi.cfi);
  });
  await page.evaluate(() => (document.querySelector('#sidebar-toggle') as HTMLElement).click());
}

test('el índice marca lo leído, los subrayados y la primera frase, sin destripar lo que falta', async ({ page }) => {
  await setup(page);
  const row = (n: string) => page.locator('#toc-list a').filter({ has: page.getByText(n, { exact: true }) });
  await expect(row('XI')).toHaveClass(/current/);
  await expect(row('X')).toHaveClass(/is-past/);
  await expect(row('XII')).not.toHaveClass(/is-past/);
  await expect(row('X').locator('.toc-first')).not.toBeEmpty();
  await expect(row('XII').locator('.toc-first')).toHaveCount(0);
  await expect(row('V').locator('.toc-hls i')).toHaveCount(2);
  await expect(row('XI').locator('.toc-hls i')).toHaveCount(1);
  // Con ratón y panel al lado, saltar no lo cierra.
  await row('XII').click();
  await expect(row('XII')).toHaveClass(/current/);
  await expect(page.locator('#sidebar')).toHaveClass(/open/);
});

test('las notas van en el orden del libro, por capítulo, y se filtran por color', async ({ page }) => {
  await setup(page);
  await expect(page.locator('#notes-count')).toHaveText('3');
  await page.click('.tab-btn[data-tab="notes"]');
  await expect(page.locator('.highlight-chapter')).toHaveText(['Capítulo V', 'Capítulo XI']);
  const items = page.locator('.highlight-item');
  await expect(items.nth(0)).toContainText('primero de cinco');
  await expect(items.nth(1)).toContainText('segundo de cinco');
  await page.locator('.hl-dot[aria-label="Azul"]').click();
  await expect(items).toHaveCount(1);
  await expect(items.locator('.highlight-note')).toContainText('palabrarara');
  await page.locator('.hl-dot[aria-label="Azul"]').click();
  await expect(items).toHaveCount(3);
});

test('buscar encuentra primero en tus notas y lleva al pasaje', async ({ page }) => {
  await setup(page);
  await page.fill('#search-input', 'palabrarara');
  const hit = page.locator('.search-hit--note');
  await expect(hit).toHaveCount(1);
  await expect(page.locator('.search-count')).toHaveText(['En tus notas']);
  await expect(page.locator('.sidebar-tabs')).toBeHidden();
  await hit.click();
  await expect(hit).toHaveClass(/is-active/);
});

test('en móvil, preguntar por un subrayado cierra el panel y lo cita en el chat', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.click('.tab-btn[data-tab="notes"]');
  await page.locator('.highlight-item').first().locator('.highlight-ask').click();
  await expect(page.locator('#sidebar')).not.toHaveClass(/open/);
  await expect(page.locator('body')).toHaveClass(/ai-open/);
});
