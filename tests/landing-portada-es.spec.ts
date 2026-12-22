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

  test('con movimiento reducido no hay hojas ni escenas a medias', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(BASE + '/es/');
    await expect(page.locator('html')).toHaveClass(/quieto/);
    await expect(page.locator('#hojas')).toHaveCount(0);
    for (const s of ['.paso', '.o1', '.o2', '.t2']) expect(await page.locator(s).first().evaluate((e) => Number(getComputedStyle(e).opacity)), s).toBe(1);
  });
});
