import { test, expect } from '@playwright/test';
import path from 'path';
import { openFromStudio } from './studio-nav';

// Artefactos al lado del libro (ai/dock.js): con el agente abierto, un resumen o un mapa vive
// dentro de su panel, el libro se repagina al lado y una cita lo mueve SIN cerrar el artefacto.

const EPUB_PATH = path.join(__dirname, 'test.epub');

async function setup(page) {
  await page.addInitScript(() => {
    localStorage.setItem('bookreader_lang', 'es');
    localStorage.setItem('bookreader_ai_key', JSON.stringify('test-key'));
  });
  await page.goto('/index.html');
  const fc = page.waitForEvent('filechooser');
  await page.click('.lib-empty .lib-upload');
  await (await fc).setFiles(EPUB_PATH);
  await page.waitForSelector('#ai-toggle:not([disabled])', { timeout: 15000, state: 'attached' });
  // En móvil el botón del agente vive en «Más»: se pulsa por código en los tres tamaños.
  await page.evaluate(() => (document.querySelector('#ai-toggle') as HTMLElement).click());
  await page.click('.ai-ob-tpl[data-tpl="hqa"]');
  await page.fill('#ai-ob-goal', 'entender la novela');
  await page.click('#ai-ob-start');
  await expect(page.locator('#ai-status')).toContainText('Listo', { timeout: 30000 });
  await page.evaluate(async () => {
    const DB: any = await import('/js/ai/db.js');
    const bookId = (await DB.getAll('books'))[0].id;
    await DB.putArtifact({ bookId, kind: 'summary', params: { scopeName: 'Libro' },
      result: '# Resumen — Libro\n\nUn mundo de niebla.\n\n## Ideas\n\n- Salamanca es un pueblo de sombras [[a1]]' });
    await (await import('/js/ai/jobs.js') as any).loadForBook(bookId);   // como al abrir el libro
  });
  await page.click('.ai-tab[data-view="studio"]');
  await page.click('[data-act="open"][data-kind="summary"]');
}

test('el resumen se abre en el panel, el libro sigue a la vista y la cita no lo cierra', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  const doc = page.locator('#ai-panel #ai-summary.is-docked');
  await expect(doc.locator('.sum-doc')).toContainText('mundo de niebla');
  // No es modal: el resto de la app sigue viva.
  await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
  // El lector termina donde empieza el panel: ni tapado ni con hueco.
  await expect.poll(() => page.evaluate(() => Math.abs(
    document.getElementById('reader-main').getBoundingClientRect().right
    - document.getElementById('ai-panel').getBoundingClientRect().left))).toBeLessThan(2);

  await doc.locator('.ai-cite').first().click();
  await expect(page.locator('g.ai-cite-hl')).not.toHaveCount(0);
  await expect(doc.locator('.sum-doc')).toBeVisible();

  // Volver al agente: el panel recupera su ancho y el Studio sigue donde estaba.
  await doc.locator('.ai-ob-close').click();
  await expect(page.locator('#ai-summary')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/ai-dock/);
  await expect(page.locator('#ai-view-studio')).toBeVisible();
});

test('a pantalla completa es un diálogo, y vuelve al lado del libro', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  await page.locator('#ai-summary .dock-expand').click();
  await expect(page.locator('body > #ai-summary [aria-modal="true"]')).toBeVisible();
  await expect(page.locator('body')).not.toHaveClass(/ai-dock/);
  await page.locator('#ai-summary .dock-expand').click();
  await expect(page.locator('#ai-panel #ai-summary.is-docked')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#ai-summary')).toHaveCount(0);
});

test('cambiar de pieza no deja dos abiertas, y de vista cierra la acoplada', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  await page.locator('#ai-summary .ai-ob-close').click();
  await openFromStudio(page, 'mindmap');
  await expect(page.locator('#ai-panel .is-docked')).toHaveCount(1);
  await page.evaluate(async () => { (await import('/js/ai/panel.js') as any).quoteSelection('un pasaje'); });
  await expect(page.locator('.is-docked')).toHaveCount(0);
  await expect(page.locator('#ai-view-chat')).toBeVisible();
});

test('en móvil la cita baja la hoja y se ven las dos cosas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.locator('#ai-summary .ai-cite').first().click();
  await expect(page.locator('body')).toHaveClass(/ai-split/);
  await expect(page.locator('#ai-summary .sum-doc')).toBeVisible();
});
