import { test, expect } from '@playwright/test';
// Portada en español (dic-2026): lees un párrafo, bajas, y al final te lo pregunta.
const BASE = 'http://localhost:8899';

test.describe('portada en español', () => {
  test.use({ locale: 'es-ES' });

  test('dice qué es, que el agente va sin clave, y lleva SEO', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + '/es/?lang=es');
    await expect(page.locator('.entrada')).toContainText('un lector de EPUB y PDF');
    await expect(page.locator('#dudas')).toContainText('demo gratis y sin clave');
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/assets\/landing\/og-es\.png$/);
    const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent() || '{}');
    expect(ld['@type']).toBe('SoftwareApplication');
    expect(ld.offers.price).toBe('0');
    expect(await page.locator('body').innerText()).not.toMatch(/Sin servidor|BYOK/);
    await expect(page.locator('footer a[href="por-que/"]')).toHaveCount(1);
    await expect(page.locator('footer a[href="blog/"]')).toHaveCount(1);
    expect(await page.evaluate(() => localStorage.getItem('bookreader_lang'))).toBe('es');
    expect(errors).toEqual([]);
  });

  test('tocar una frase la explica, y Escape cierra', async ({ page }) => {
    await page.goto(BASE + '/es/');
    await page.locator('.frase[data-r="1"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#papelito')).toBeVisible();
    await expect(page.locator('#respuesta')).toContainText('tu cerebro');
    await page.keyboard.press('Escape');
    await expect(page.locator('#papelito')).toBeHidden();
  });

  test('la pregunta del final: fallar enseña el párrafo y ofrece guardar la tarjeta', async ({ page }) => {
    await page.goto(BASE + '/es/');
    await page.locator('#opciones button[data-o="barro"]').click();
    await expect(page.locator('#resultado')).toBeVisible();
    await expect(page.locator('#resTitulo')).toHaveText('Se te había ido.');
    await expect(page.locator('#vuelve mark').first()).toBeVisible();
    await expect(page.locator('#guardar')).toHaveAttribute('href', /^\.\.\/app\/\?sample=pg:66373&.*tarjeta=cajal$/);
  });

  test('Plus: valida el email, lo manda al worker, y si falla deja reintentar', async ({ page }) => {
    let sent: any = null, falla = true;
    await page.route('**/v1/waitlist', async (route) => {
      sent = JSON.parse(route.request().postData() || '{}');
      await route.fulfill({ status: falla ? 503 : 200, contentType: 'application/json', body: '{"ok":true}' });
    });
    await page.goto(BASE + '/es/');
    const mail = page.locator('#email'), boton = page.locator('#plusForm button'), msg = page.locator('#plusMsg');
    await mail.fill('nope');
    await boton.click();
    await expect(msg).toHaveText('Ese email no parece correcto.');
    expect(sent).toBeNull();
    await mail.fill('ana@example.com');
    await boton.click();
    await expect(msg).toHaveText('No se pudo guardar. Inténtalo en un minuto.');
    falla = false;
    await boton.click();
    await expect(msg).toContainText('Hecho');
    expect(sent).toEqual({ email: 'ana@example.com', lang: 'es', want: '', website: '' });
  });

  test('Plus enseña los agentes con su logo, y la cabecera se lee sobre el verde', async ({ page }) => {
    await page.goto(BASE + '/es/');
    await page.locator('.agentes').scrollIntoViewIfNeeded();
    await expect(page.locator('.agentes li')).toHaveText(['Claude', 'ChatGPT', 'Grok', 'Muse', 'Hermes']);
    await expect.poll(() => page.locator('.agentes img').evaluateAll((l) => l.every((i) => (i as HTMLImageElement).naturalWidth > 0))).toBe(true);
    await page.locator('#plus').evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY + 40));
    await expect(page.locator('#barra')).toHaveClass(/noche/);
  });

  test('con movimiento reducido no hay escenas a medias y la nota sale sin animación', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(BASE + '/es/');
    await expect(page.locator('html')).toHaveClass(/quieto/);
    for (const s of ['.paso', '.o1', '.o2', '.t2']) expect(await page.locator(s).first().evaluate((e) => Number(getComputedStyle(e).opacity)), s).toBe(1);
    await page.locator('.frase[data-r="1"]').press('Enter');
    await expect(page.locator('#papelito')).toHaveClass(/posado/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#papelito')).toBeHidden();
  });

  test('la nota y las capas pintan de verdad sus fotogramas', async ({ page }) => {
    await page.goto(BASE + '/es/');
    const pintado = (id: string) => page.locator(id).evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 200) n++;
      return n;
    });
    await page.locator('.frase[data-r="0"]').press('Enter');
    await expect(page.locator('#papelito')).toHaveClass(/posado/);
    expect(await pintado('#caida')).toBeGreaterThan(50);
    await page.locator('.capas').evaluate((e) => scrollTo({ top: e.getBoundingClientRect().top + scrollY + 900, behavior: 'instant' as ScrollBehavior }));
    await expect.poll(() => pintado('#toma')).toBeGreaterThan(50);
  });

  test('buscar enseña todos los libros del autor, con castellano primero, erratas y filtro de idioma', async ({ page }) => {
    await page.route('**/torre.js*', (r) => r.abort()); // la búsqueda no depende del 3D
    await page.goto(BASE + '/es/');
    await page.locator('#q').fill('Aristóteles');
    await expect(page.locator('#hTit')).toContainText('libros con «Aristóteles»');
    const n = Number((await page.locator('#hIdiomas button[data-g=""] i').textContent())!);
    expect(n).toBeGreaterThan(20);
    await expect(page.locator('#lista li')).toHaveCount(n);
    await expect(page.locator('#lista li').first()).toContainText('castellano');
    await expect(page.locator('#lista a').first()).toHaveAttribute('href', /\.\.\/app\/\?sample=/);
    await expect(page.locator('#hCatalogo')).toHaveAttribute('href', 'muestra/?q=Arist%C3%B3teles');
    await page.locator('#hIdiomas button[data-g="de"]').click();
    await expect(page.locator('#lista .h-g').first()).toHaveText('alemán');
    await page.locator('#q').fill('dostoiesvki');
    await expect(page.locator('#hTit')).toContainText('Fiódor Dostoyevski');
    await page.locator('#q').fill('zzqqxx');
    await expect(page.locator('#hTit')).toHaveText('Nada con «zzqqxx».');
    await page.keyboard.press('Escape');
    await expect(page.locator('#hallados')).toBeHidden();
  });

  test('el recuadro del foco rodea la caja de búsqueda entera, con su botón', async ({ page }) => {
    await page.route('**/torre.js*', (r) => r.abort());
    await page.goto(BASE + '/es/');
    await page.locator('#q').focus();
    const borde = (s: string) => page.locator(s).evaluate((e) => getComputedStyle(e).outlineStyle);
    expect(await borde('.busca')).toBe('solid');
    expect(await borde('#q')).toBe('none');
  });

  test('los resultados llenan un estante de la torre', async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 420 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errores: string[] = [];
    page.on('console', (m) => { if (m.type() === 'warning' && m.text().startsWith('torre:')) errores.push(m.text()); });
    await page.goto(BASE + '/es/');
    await page.locator('.torre').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => (window as any).__torre, null, { timeout: 25000 });
    await page.locator('#q').fill('platon');
    await expect(page.locator('#lista li').first()).toBeVisible({ timeout: 20000 });
    await expect.poll(() => page.evaluate(() => (window as any).__torre.buscando()), { timeout: 15000 }).toBe(true);
    expect(errores).toEqual([]);
  });
});
