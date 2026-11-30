import { test, expect } from '@playwright/test';
import path from 'path';

const EPUB_PATH = path.join(__dirname, 'test.epub');

// P61 (EPUB) · Un subrayado que llega solo con su TEXTO (MCP, copia de otra versión del libro) lo
// coloca el lector al abrir el libro: busca el texto en las secciones, sin pintarlas, y le pone el
// CFI que habría dado seleccionarlo. Camino real: se dejan los pendientes, se recarga y se reabre.
// Medido aparte con 122 subrayados reales de dos libros: 121 en su sitio, 1 ambiguo, 0 mal.

async function reopen(page) {
  await page.reload();
  // La app reabre sola el último libro o enseña la biblioteca: en ese caso, su ficha.
  const card = page.locator('.lib-card:not(.lib-hero)').first();
  await expect.poll(async () => (await page.evaluate(() => document.body.classList.contains('reading'))) || (await card.isVisible()),
    { timeout: 30000 }).toBe(true);
  if (!(await page.evaluate(() => document.body.classList.contains('reading')))) await card.click({ position: { x: 20, y: 20 } });
  await page.waitForFunction(() => document.body.classList.contains('reading'), null, { timeout: 30000 });
  await page.waitForSelector('#epub-container iframe', { timeout: 30000 });
}

test('P61 EPUB: al abrir se colocan los subrayados de texto con su CFI; lo que no está queda «sin colocar»', async ({ page }) => {
  await page.goto('/index.html');
  await page.setInputFiles('#file-input', EPUB_PATH);
  await page.waitForSelector('#epub-container iframe', { timeout: 30000 });
  await page.waitForFunction(() => !!document.querySelector('#toc-list a'), null, { timeout: 30000 });

  // Un párrafo real del libro que aparezca UNA sola vez (el EPUB de pruebas repite alguno: ese
  // caso es «ambiguo», y lo cubre el test del módulo), y un texto que no está.
  const passage = await page.evaluate(async () => {
    const book = (await import('/js/epub-reader.js') as any).getBook();
    const { skeleton } = await import('/js/pdf-anchor.js') as any;   // se cuenta como casa la app
    const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
    const docs: string[] = [];
    const paras: string[] = [];
    for (let i = 0; i < book.spine.length; i++) {
      const s = book.spine.get(i);
      await s.load(book.load.bind(book));
      docs.push(skeleton(s.document.body.textContent || ''));
      for (const p of s.document.querySelectorAll('p')) { const x = norm(p.textContent || ''); if (x.length > 80) paras.push(x.slice(0, 120)); }
      s.unload();
    }
    const times = (x: string) => docs.reduce((n, d) => n + d.split(skeleton(x)).length - 1, 0);
    return paras.find((x) => times(x) === 1) || null;
  });
  expect(passage, 'el EPUB de pruebas tiene prosa').toBeTruthy();
  const key = await page.evaluate(async (text) => {
    const H: any = await import('/js/highlights.js');
    H.addTextAnchor(text, { color: '#f06292', note: 'pasado por el agente' });
    H.addTextAnchor('Este pasaje no aparece en el libro de ninguna manera', { color: '#ffd54f' });
    return Object.keys(localStorage).find(k => k.startsWith('bookreader_highlights_'));
  }, passage);
  expect(key).toBeTruthy();

  await reopen(page);

  await expect.poll(async () => page.evaluate((k) => JSON.parse(localStorage.getItem(k!) || '[]')
    .filter((h: any) => !h.deleted)
    .map((h: any) => [typeof h.cfi === 'string' && h.cfi.startsWith('epubcfi('), h.id === h.cfi, h.unplaced ? h.unplaced.reason : null]), key),
  { timeout: 20000 }).toEqual([[true, true, null], [false, false, 'not_found']]);

  // El CFI recupera exactamente el pasaje, y el uid no cambió (es lo que funde el sync).
  const got = await page.evaluate(async (k) => {
    const hl = JSON.parse(localStorage.getItem(k!)!).find((h: any) => h.cfi);
    const book = (await import('/js/epub-reader.js') as any).getBook();
    const range = await book.getRange(hl.cfi);
    return { text: range.toString().replace(/\s+/g, ' ').trim(), uidIsUuid: !String(hl.uid).startsWith('epubcfi'), note: hl.note };
  }, key);
  expect(got.text).toBe(passage);
  expect(got.uidIsUuid).toBe(true);
  expect(got.note).toBe('pasado por el agente');

  // La lista lo dice, y el que no está no lleva a ninguna parte.
  const items = page.locator('.highlight-item');
  await expect(items.filter({ hasText: 'no aparece en el libro' }).locator('.highlight-unplaced-note'))
    .toHaveText(/no está|not in this book/);
  await expect(items.filter({ hasText: passage!.slice(0, 40) }).locator('.highlight-unplaced-note')).toHaveCount(0);

  // Subrayar a mano el mismo pasaje no lo duplica: add() lo encuentra por su CFI.
  const count = await page.evaluate(async (k) => {
    const H: any = await import('/js/highlights.js');
    const hl = JSON.parse(localStorage.getItem(k!)!).find((h: any) => h.cfi);
    H.add(hl.cfi, hl.text, '#ffd54f', '', '');
    return JSON.parse(localStorage.getItem(k!)!).filter((h: any) => !h.deleted && h.cfi === hl.cfi).length;
  }, key);
  expect(count).toBe(1);
});
