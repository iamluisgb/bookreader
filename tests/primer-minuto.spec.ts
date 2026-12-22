import { test, expect, type Page } from '@playwright/test';
import path from 'path';

// El primer minuto de quien llega con `?sample=`: barras a la vista, un pasaje por el que empezar,
// tres preguntas que el agente contesta sin elegir objetivo, y la tarjeta de la portada en su mazo.
const MUESTRA = path.join(__dirname, '..', 'assets', 'muestra');
const EPUB = path.join(__dirname, 'test.epub');
// Con el service worker al mando, la segunda carga se saltaría las respuestas simuladas.
test.use({ serviceWorkers: 'block' });
const CORS = { 'Access-Control-Allow-Origin': '*' };

async function preparar(page: Page) {
  const cuenta = { demos: 0, chats: [] as string[] };
  await page.addInitScript(() => localStorage.setItem('bookreader_demo_auto_webdriver', 'true'));
  await page.route('**/assets/muestra/**', (r) => r.fulfill({ path: path.join(MUESTRA, new URL(r.request().url()).pathname.split('/assets/muestra/')[1]) }));
  for (const n of ['66373', '244']) await page.route(`**/pg/${n}`, (r) => r.fulfill({ path: EPUB, headers: CORS }));
  await page.route('**/demo-token', (r) => {
    cuenta.demos++;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'br-demo-x', remaining: 20, quota: 20, model: 'bookreader-fast' }) });
  });
  await page.route('**/chat/completions', (r) => {
    cuenta.chats.push(r.request().postData() || '');
    return r.fulfill({ status: 200, contentType: 'text/event-stream', body: 'data: {"choices":[{"delta":{"content":"Respuesta de prueba."}}]}\n\ndata: [DONE]\n\n' });
  });
  return cuenta;
}
const mazos = (page: Page) => page.evaluate(async () => {
  const DB = await import('/js/ai/db.js' as any);
  const [b] = await (await import('/js/library/store.js' as any)).getAllBooks();
  return (await DB.getDecks(b.id)).map((d: any) => d.cards.map((c: any) => c.front));
});

test.describe('en el móvil', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('hay barras, se empieza por el capítulo I y una pregunta se contesta sin onboarding', async ({ page }) => {
    const cuenta = await preparar(page);
    await page.goto('/index.html?sample=niebla&t=Niebla');
    const pm = page.getByRole('region', { name: 'Pregúntale a este libro' });
    await expect(pm).toBeVisible({ timeout: 30000 });
    await expect(page.locator('body')).not.toHaveClass(/immersive/);
    await expect(page.locator('#library-btn')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await expect.poll(() => page.evaluate(async () => {
      const E = await import('/js/epub-reader.js' as any);
      const r = await E.getBook().getRange(E.getCurrentCfi());
      return (r?.startContainer?.ownerDocument?.body?.textContent || '').includes('Al aparecer Augusto');
    }), { timeout: 30000 }).toBe(true);
    expect(cuenta.demos).toBe(0);   // mirar no gasta la demo

    await pm.getByRole('button', { name: '¿De qué trata este libro?' }).click();
    await expect(page.locator('#ai-panel')).toContainText('Respuesta de prueba.', { timeout: 40000 });
    await expect(page.locator('#ai-onboarding')).toHaveCount(0);
    await expect(pm).toHaveCount(0);
    expect(cuenta.demos).toBe(1);
    expect(cuenta.chats.some((c) => c.includes('¿De qué trata este libro?'))).toBe(true);
  });
});

test('la tarjeta de la portada se guarda una sola vez y la URL queda limpia', async ({ page }) => {
  await preparar(page);
  const url = '/index.html?sample=pg:66373&t=Reglas&tarjeta=cajal';
  for (let i = 0; i < 2; i++) {
    await page.goto(url);
    await expect(page.getByText('Tarjeta guardada en tu mazo.')).toBeVisible({ timeout: 30000 });
    expect(await mazos(page)).toEqual([['¿Con qué compara Cajal al «peor dotado»?']]);
    expect(page.url()).not.toContain('tarjeta');
  }
});

test('la tarjeta de la portada en inglés también', async ({ page }) => {
  await preparar(page);
  await page.goto('/index.html?sample=pg:244&t=A%20Study%20in%20Scarlet&tarjeta=holmes');
  await expect(page.locator('.pm-ok')).toBeVisible({ timeout: 30000 });
  expect(await mazos(page)).toEqual([['What does Holmes say a brain is like?']]);
});

test('una tarjeta inventada o de otro libro no escribe nada', async ({ page }) => {
  await preparar(page);
  for (const u of ['sample=pg:66373&t=Reglas&tarjeta=constructor', 'sample=niebla&t=Niebla&tarjeta=cajal']) {
    await page.goto('/index.html?' + u);
    await expect(page.locator('.pm')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('.pm-ok')).toHaveCount(0);
  }
  expect((await mazos(page)).flat()).toEqual([]);
});
