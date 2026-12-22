import { test, expect } from '@playwright/test';
import path from 'path';
import { openFromStudio } from './studio-nav';

// P13 · Resumen citado estructurado: map (viñetas citadas por trozo) + framing (TL;DR +
// Ideas principales + Qué llevarte) + secciones por capítulo, render con citas [[aN]]
// clicables. LLM stubbeado (determinista, sin API).

const EPUB_PATH = path.join(__dirname, 'test.epub');

// Stub por tipo de prompt: MAP ("PUNTOS CLAVE") → viñetas citadas; FRAMING ("Ideas
// principales") → marco estructurado; TL;DR breve → párrafo suelto.
async function stubLLM(page) {
  await page.evaluate(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (url: any, opts: any) => {
      const u = typeof url === 'string' ? url : url?.url || '';
      if (u.includes('/chat/completions') && opts?.body) {
        const body = JSON.parse(opts.body);
        const sys = (body.messages || []).find((m: any) => m.role === 'system')?.content || '';
        const out = /PUNTOS CLAVE/.test(sys)
          ? '- Augusto Pérez llega a Salamanca buscando al autor [[a0]]\n- El pueblo está poblado de sombras [[a1]]'
          : /Ideas principales/.test(sys)
            ? 'TL;DR: La novela retrata un mundo de niebla donde todos hablan.\n\n## Ideas principales\nSalamanca es un pueblo habitado por sombras.\n\n## Qué llevarte\n- Los personajes también hablan'
            : 'La novela retrata un mundo de niebla donde todos hablan.';
        const chunks = [
          `data: ${JSON.stringify({ choices: [{ delta: { content: out }, finish_reason: null }] })}\n\n`,
          'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
          'data: [DONE]\n\n',
        ];
        const s = new ReadableStream({ start(c) { const e = new TextEncoder(); chunks.forEach(x => c.enqueue(e.encode(x))); c.close(); } });
        return new Response(s, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }
      return real(url, opts);
    };
  });
}

async function setup(page) {
  await page.goto('/index.html');
  await page.evaluate((k) => localStorage.setItem('bookreader_ai_key', JSON.stringify(k)), 'test-key');
  await page.reload();
  await stubLLM(page);
  const fc = page.waitForEvent('filechooser');
  await page.click('.lib-empty .lib-upload');
  await (await fc).setFiles(EPUB_PATH);
  await page.waitForSelector('#ai-toggle:not([disabled])', { timeout: 15000 });
  await page.click('#ai-toggle');
  await page.waitForSelector('.ai-onboarding', { timeout: 5000 });
  await page.click('.ai-ob-tpl[data-tpl="hqa"]');
  await page.fill('#ai-ob-goal', 'entender la novela');
  await page.click('#ai-ob-start');
  await expect(page.locator('#ai-status')).toContainText('Listo', { timeout: 30000 });
}

test('genera un resumen estructurado (TL;DR + marco + puntos citados y clicables)', async ({ page }) => {
  await setup(page);
  await openFromStudio(page, 'summary');
  await page.waitForSelector('#ai-summary', { timeout: 5000 });
  await page.click('#sum-generate');   // profundidad por defecto: Estándar (estructurado)

  // El documento reúne portada (TL;DR), marco y secciones, todo bajo .sum-doc.
  await expect(page.locator('.sum-doc')).toContainText('mundo de niebla', { timeout: 20000 });
  await expect(page.locator('.sum-doc')).toContainText('Ideas principales');   // del framing
  await expect(page.locator('.sum-doc')).toContainText('Augusto Pérez');       // de las secciones
  const cites = page.locator('.sum-doc .ai-cite');
  expect(await cites.count()).toBeGreaterThanOrEqual(1);   // [[a0]]/[[a1]] existen → clicables

  await expect(page.locator('#sum-md')).toBeVisible();     // exportar Markdown disponible
});

test('el modo Breve produce lista plana sin secciones de marco', async ({ page }) => {
  await setup(page);
  await openFromStudio(page, 'summary');
  await page.waitForSelector('#ai-summary', { timeout: 5000 });
  await page.selectOption('#sum-depth', 'breve');
  await page.click('#sum-generate');
  await expect(page.locator('.sum-doc')).toContainText('mundo de niebla', { timeout: 20000 });
  await expect(page.locator('.sum-doc')).toContainText('Puntos clave');
  await expect(page.locator('.sum-doc')).not.toContainText('Ideas principales');   // Breve no usa framing
});

test('clic en una cita del resumen salta al libro y el resumen sigue a su lado', async ({ page }) => {
  await setup(page);
  await openFromStudio(page, 'summary');
  await page.waitForSelector('#ai-summary', { timeout: 5000 });
  await page.click('#sum-generate');
  await page.waitForSelector('.sum-doc .ai-cite', { timeout: 20000 });
  await page.locator('.sum-doc .ai-cite').first().click();
  await expect(page.locator('g.ai-cite-hl')).not.toHaveCount(0);
  await expect(page.locator('#ai-panel #ai-summary .sum-doc')).toBeVisible();   // acoplado (ai/dock.js)
});
