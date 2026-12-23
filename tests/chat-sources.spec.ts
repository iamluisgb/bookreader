import { test, expect, type Page } from '@playwright/test';
import path from 'path';

// Fuentes de una respuesta (ai/sources.js): bajo el texto, la frase del libro de cada cita.

const EPUB_PATH = path.join(__dirname, 'test.epub');

test('bestSentence escoge la frase del pasaje que más se parece a lo afirmado', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const S: any = await import('/js/ai/sources.js');
    const p = 'Augusto salió temprano a la calle aquel día. Una niebla roja le tapó los ojos por completo. —¡Sí! Después se sentó a esperar sin pensar en nada.';
    return {
      match: S.bestSentence(p, 'La niebla que le tapa los ojos es roja'),
      none: S.bestSentence(p, 'completely different language here'),
      one: S.bestSentence('Sin punto final', 'x'),
      passage: S.passageOf('## I\n[[a1]] uno\n[[a10]] diez\n', 'a1'),
      missing: S.passageOf('[[a1]] uno', 'a7'),
    };
  });
  expect(r.match).toBe('Una niebla roja le tapó los ojos por completo.');
  expect(r.none).toBe('Augusto salió temprano a la calle aquel día.');
  expect(r.one).toBe('Sin punto final');
  expect(r.passage).toBe('uno');
  expect(r.missing).toBe('');
});

async function openWithAnswer(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('bookreader_lang', 'es');
    localStorage.setItem('bookreader_ai_key', JSON.stringify('test-key'));
  });
  await page.goto('/index.html');
  await page.setInputFiles('#file-input', EPUB_PATH);
  await page.waitForSelector('#ai-toggle:not([disabled])', { timeout: 15000 });
  await expect.poll(() => page.evaluate(async () => (await (await import('/js/ai/db.js' as any)).getAll('bookText')).length), { timeout: 40000 }).toBeGreaterThan(0);
  await page.evaluate(async () => {
    const DB: any = await import('/js/ai/db.js');
    const id = (await DB.getAll('books'))[0].id;
    const c = await DB.createConvo(id, 'hqa', 'entender la novela', 'Niebla');
    const convo = c?.id ?? c;
    await DB.addMessage(convo, 'user', '¿De qué va?');
    await DB.addMessage(convo, 'assistant', 'Empieza en la calle [[a40]]. Luego cambia todo [[a60]], y vuelve a la calle [[a40]].');
  });
  // Recargar reabre el libro solo si ya está en la URL, y llega con rebote (600 ms): antes, sale la
  // biblioteca, que es otro caso.
  await expect(page).toHaveURL(/#book=/);
  // La conversación se restaura al recargar: el corpus llega DESPUÉS de pintar los mensajes.
  await page.reload();
  await page.waitForSelector('#ai-toggle:not([disabled])', { timeout: 15000 });
  await page.click('#ai-toggle');
}

test('cada cita enseña su frase del libro, y tarjeta y chip se marcan juntos', async ({ page }) => {
  await openWithAnswer(page);
  const cards = page.locator('.ai-source');
  await expect(cards).toHaveCount(2, { timeout: 30000 });        // a40 repetida: una sola tarjeta
  // La frase es texto literal del libro.
  const ok = await page.evaluate(async () => {
    const DB: any = await import('/js/ai/db.js');
    const seg = await DB.loadSegmented((await DB.getAll('books'))[0].id);
    const flat = (s: string) => s.replace(/\s+/g, ' ');
    return [...document.querySelectorAll('.ai-source-quote')].every((q) => flat(seg.annotatedText).includes(flat(q.textContent!.trim())));
  });
  expect(ok).toBe(true);
  await cards.nth(1).click();
  await expect(cards.nth(1)).toHaveClass(/is-active/);
  await expect(page.locator('.ai-cite.is-active')).toHaveCount(1);
  await expect(page.locator('g.ai-cite-hl')).not.toHaveCount(0);
  // Por el chip, lo mismo; la marca cambia de sitio.
  await page.locator('.ai-cite[data-id="a40"]').first().click();
  await expect(cards.nth(0)).toHaveClass(/is-active/);
  await expect(cards.nth(1)).not.toHaveClass(/is-active/);
});
