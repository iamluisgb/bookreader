import { test, expect, type Page } from '@playwright/test';
import path from 'path';
import { countRatings, waitForRatings } from './eval-ratings';

// TEC9 · La atenuación del índice (E6.4) de punta a punta, con el modelo simulado: qué queda en
// el store `ratings`, qué se ve en el índice y qué pasa cuando la llamada tarda, falla o llega
// cuando el lector ya está en otro objetivo.

const EPUB_PATH = path.join(__dirname, 'test.epub');

// Simula el LLM. `__att.modo` decide qué contesta rate_chapters: 'ok', 'sin-tool' (el modelo
// responde texto, o su JSON llegó cortado) o 'error'. `__att.retener` deja la respuesta en el
// aire hasta llamar a `__att.soltar()`.
async function stubLLM(page: Page) {
  await page.evaluate(() => {
    const real = window.fetch.bind(window);
    const att: any = ((window as any).__att = { modo: 'ok', retener: false, llamadas: [], soltar: null });
    window.fetch = async (url: any, opts: any) => {
      const u = typeof url === 'string' ? url : url?.url || '';
      if (!u.includes('/chat/completions') || !opts?.body) return real(url, opts);
      const body = JSON.parse(opts.body);
      const json = (message: any) => new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
      if (body.tools?.[0]?.function?.name !== 'rate_chapters') return json({ content: 'LISTO' });
      const pedido = body.messages.at(-1).content as string;
      const modo = att.modo;
      att.llamadas.push(pedido.match(/OBJETIVO: (.*)/)?.[1]);
      if (att.retener) await new Promise<void>((r) => { att.soltar = r; });
      if (modo === 'error') return new Response('no', { status: 400 });
      if (modo === 'sin-tool') return json({ content: 'Los capítulos relevantes son…' });
      const caps = pedido.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
      const ratings = caps.map((chapter, i) => ({ chapter, score: i % 2 ? 0.1 : 0.9 }));
      return json({ tool_calls: [{ function: { name: 'rate_chapters', arguments: JSON.stringify({ ratings }) } }] });
    };
  });
}

async function empezarObjetivo(page: Page, goal: string) {
  await page.click('.ai-ob-tpl[data-tpl="t3-juicio"]');
  await page.fill('#ai-ob-goal', goal);
  await page.click('#ai-ob-start');
  await expect(page.locator('.ai-onboarding')).toHaveCount(0);
}

async function setup(page: Page, goal = 'objetivo A') {
  await page.goto('/index.html');
  await page.evaluate(() => {
    localStorage.setItem('bookreader_ai_key', JSON.stringify('test-key'));
    localStorage.setItem('bookreader_flashcards_hint_seen', 'true');
  });
  await page.reload();
  await stubLLM(page);
  const fc = page.waitForEvent('filechooser');
  await page.click('.lib-empty .lib-upload');
  await (await fc).setFiles(EPUB_PATH);
  await page.waitForSelector('#ai-toggle:not([disabled])');
  await page.click('#ai-toggle');
  await empezarObjetivo(page, goal);
  await expect(page.locator('#ai-status')).toContainText('Listo', { timeout: 30000 });
  // Los números de página del índice llegan al acabar las localizaciones: es el estado en el
  // que lo ve casi siempre el lector, y el que rompía el emparejado por texto.
  await expect(page.locator('#toc-list .toc-page').first()).toBeAttached({ timeout: 30000 });
}

const ratings = (page: Page) => page.evaluate(async () => {
  const DB: any = await import('/js/ai/db.js' as any);
  const convos = await DB.getAll('convos');
  return (await DB.getAll('ratings')).map((r: any) => ({
    goal: r.goal, n: Object.keys(r.scores).length,
    goalDeSuConvo: convos.find((c: any) => c.id === r.bookId)?.goal ?? null,
  }));
});
const sidebar = (page: Page, open: boolean) => page.evaluate(async (o) => {
  (await import('/js/ui/sidebar.js' as any)).setSidebar(o, 'contents');
}, open);
const llamadas = (page: Page) => page.evaluate(() => (window as any).__att.llamadas as string[]);
const poner = (page: Page, v: object) => page.evaluate((x) => { Object.assign((window as any).__att, x); }, v);
const soltar = (page: Page) => page.evaluate(() => { const a = (window as any).__att; a.retener = false; a.soltar(); });
const marcados = (page: Page) => page.locator('#toc-list a.ai-toc-high, #toc-list a.ai-toc-low');

async function nuevoObjetivo(page: Page, goal: string) {
  await page.click('#ai-convo-btn');
  await page.click('[data-act="new"]');
  await empezarObjetivo(page, goal);
}

test('el índice se resalta con los números de página ya puestos', async ({ page }) => {
  await setup(page);
  await sidebar(page, true);
  await expect.poll(() => ratings(page)).toHaveLength(1);
  await expect(marcados(page).first()).toBeAttached();
  // Y se VE: la animación de entrada del índice dejaba todas las entradas a opacidad plena.
  await expect(page.locator('#toc-list a.ai-toc-low').first()).toHaveCSS('opacity', '0.4');
});

test('las ratings sobreviven a cerrar y abrir el índice, al chat y a recargar', async ({ page }) => {
  await setup(page);
  await sidebar(page, true);
  await expect.poll(() => ratings(page)).toHaveLength(1);
  const antes = await ratings(page);
  for (let i = 0; i < 3; i++) { await sidebar(page, false); await sidebar(page, true); }
  await nuevoObjetivo(page, 'objetivo B');
  await sidebar(page, false); await sidebar(page, true);
  await expect.poll(() => ratings(page)).toHaveLength(2);
  expect(await ratings(page)).toContainEqual(antes[0]);
  await page.reload();
  expect(await ratings(page)).toHaveLength(2);
});

test('si el modelo no puntúa, se reintenta al volver a abrir el índice, con tope', async ({ page }) => {
  await setup(page);
  const avisos: string[] = [];
  page.on('console', (m) => { if (m.type() === 'warning') avisos.push(m.text()); });
  await poner(page, { modo: 'sin-tool' });
  await sidebar(page, true);
  await expect.poll(() => llamadas(page)).toHaveLength(1);
  await expect.poll(() => avisos.filter((a) => a.includes('Atenuación')).length).toBe(1);
  expect(await ratings(page)).toHaveLength(0);

  await poner(page, { modo: 'ok' });
  await sidebar(page, false); await sidebar(page, true);
  await expect.poll(() => ratings(page)).toHaveLength(1);
  await expect(marcados(page).first()).toBeAttached();

  // Un modelo que nunca usa la herramienta no puede costar el libro entero en cada apertura.
  await poner(page, { modo: 'sin-tool', llamadas: [] });
  await nuevoObjetivo(page, 'objetivo B');
  for (let i = 0; i < 5; i++) {
    await sidebar(page, false); await sidebar(page, true);
    await page.waitForTimeout(250);
  }
  expect(await llamadas(page)).toHaveLength(2);
});

test('una puntuación que llega tarde se guarda con SU objetivo, no con el nuevo', async ({ page }) => {
  await setup(page);
  await poner(page, { retener: true });
  await sidebar(page, true);
  await expect.poll(() => llamadas(page)).toEqual(['objetivo A']);
  await sidebar(page, false);
  await nuevoObjetivo(page, 'objetivo B');
  await soltar(page);
  await expect.poll(() => ratings(page)).toHaveLength(1);
  expect(await ratings(page)).toEqual([{ goal: 'objetivo A', n: expect.any(Number), goalDeSuConvo: 'objetivo A' }]);
  await expect(marcados(page)).toHaveCount(0);   // el índice ya es del objetivo B
  // Y B pide la suya en vez de heredar la de A.
  await sidebar(page, true);
  await expect.poll(() => llamadas(page)).toEqual(['objetivo A', 'objetivo B']);
});

test('con el índice abierto, cambiar de objetivo vuelve a resaltarlo', async ({ page }) => {
  await setup(page);
  await sidebar(page, true);
  await expect(marcados(page).first()).toBeAttached();
  await nuevoObjetivo(page, 'objetivo B');
  await expect.poll(() => llamadas(page)).toEqual(['objetivo A', 'objetivo B']);
  await expect(marcados(page).first()).toBeAttached();
});

// El arnés de evals (no el producto): su espera daba las puntuaciones por llegadas a la primera.
test('la espera del runner de evals no vuelve hasta que hay ratings', async ({ page }) => {
  await setup(page);
  await poner(page, { retener: true });
  await sidebar(page, true);
  await expect.poll(() => llamadas(page)).toHaveLength(1);
  expect(await waitForRatings(page, 1500)).toBe(false);   // la llamada sigue en el aire
  await soltar(page);
  expect(await waitForRatings(page, 15000)).toBe(true);
  expect(await countRatings(page)).toBe(1);
});
