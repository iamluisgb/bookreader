import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';
// Páginas públicas: SEO, robots, sitemap y 404; el manifiesto y el blog existen en los dos idiomas.
const BASE = 'http://localhost:8899';

test.describe('landing · SEO, manifiesto y blog', () => {
  test.use({ locale: 'en-US' });

  test('la portada dice qué es, que el agente va sin clave, y tiene SEO y 404', async ({ page, request }) => {
    await page.goto(BASE + '/?lang=en');
    await expect(page.locator('.entrada')).toContainText('an EPUB and PDF reader');
    await expect(page.locator('#dudas')).toContainText('free demo, with no key');
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/assets\/landing\/og-en\.png$/);
    const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent() || '{}');
    expect(ld['@type']).toBe('SoftwareApplication');
    expect(ld.offers.price).toBe('0');
    // Nada de «sin servidor» ni BYOK a la vista: la demo existe y el gateway es un servidor.
    expect(await page.locator('body').innerText()).not.toMatch(/No server|Sin servidor|BYOK/);
    for (const f of ['og-en.png', 'og-es.png']) expect((await request.get(BASE + '/assets/landing/' + f)).ok()).toBe(true);
    const robots = readFileSync(join(__dirname, '..', 'robots.txt'), 'utf8');
    expect(robots).toContain('Sitemap: https://bookreader.raiatech.com/sitemap.xml');
    // La puerta de los enlaces compartidos NO puede estar prohibida: Twitterbot y el resto de
    // crawlers de vista previa obedecen robots.txt, así que `Disallow: /s/` dejaba el enlace
    // del tuit como URL pelada, sin la tarjeta que el HTML ya declara (noindex, que no se toca).
    expect(robots).not.toMatch(/^Disallow:\s*\/s\//m);   // anclado a la directiva, no al comentario
    expect(robots).toMatch(/^Disallow:\s*\/app\//m);
    const sitemap = readFileSync(join(__dirname, '..', 'sitemap.xml'), 'utf8');
    for (const u of ['/', '/es/', '/why/', '/es/por-que/', '/blog/', '/es/blog/', '/blog/science-of-learning/', '/es/blog/ciencia-del-aprendizaje/', '/privacy/', '/es/privacidad/', '/anki/', '/es/anki/']) expect(sitemap).toContain(`<loc>https://bookreader.raiatech.com${u}</loc>`);
    const build = readFileSync(join(__dirname, '..', 'scripts', 'build-pages.mjs'), 'utf8');
    for (const f of ['404.html', 'robots.txt', 'sitemap.xml']) expect(build).toContain(`'${f}'`);
  });

  test('el manifiesto existe en inglés y en español, enlazado desde la portada', async ({ page }) => {
    await page.goto(BASE + '/');
    await expect(page.locator('footer a[href="why/"]')).toHaveCount(1);
    await page.goto(BASE + '/why/');
    await expect(page.locator('h1')).toHaveText('What you read should stay with you.');
    await page.goto(BASE + '/es/por-que/');
    await expect(page.locator('h1')).toHaveText('Lo que lees debería quedarse contigo.');
  });

  // El blog: enlazado desde la portada, cada artículo con su gemelo en el otro idioma, cada
  // cita del texto apuntando a una referencia que existe y cada referencia citada al menos una vez.
  test('el blog existe en los dos idiomas, con hreflang cruzado y citas que llevan a su referencia', async ({ page }) => {
    await page.goto(BASE + '/');
    await expect(page.locator('footer a[href="blog/"]')).toHaveCount(1);
    const posts = [['/blog/science-of-learning/', '/es/blog/ciencia-del-aprendizaje/']];
    for (const [en, es] of posts) {
      for (const [u, other] of [[en, es], [es, en]]) {
        await page.goto(BASE + u);
        expect(await page.locator('link[rel="canonical"]').getAttribute('href')).toBe('https://bookreader.raiatech.com' + u);
        expect(await page.locator(`link[rel="alternate"][href="https://bookreader.raiatech.com${other}"]`).count()).toBe(1);
        const cited = await page.locator('main sup a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
        const refs = await page.locator('.refs li[id]').evaluateAll((ls) => ls.map((l) => '#' + l.id));
        expect(cited.filter((h) => !refs.includes(h!)), 'citas sin referencia').toEqual([]);
        expect(refs.filter((r) => !cited.includes(r)), 'referencias sin citar').toEqual([]);
        await expect(page.locator('.chart')).toHaveCount(2);
      }
      await page.goto(BASE + '/es/blog/');
      await expect(page.locator(`.blog-list a[href="${es.replace('/es/blog/', '')}"]`)).toHaveCount(1);
      await page.goto(BASE + '/blog/');
      await expect(page.locator(`.blog-list a[href="${en.replace('/blog/', '')}"]`)).toHaveCount(1);
    }
    const build = readFileSync(join(__dirname, '..', 'scripts', 'build-pages.mjs'), 'utf8');
    expect(build).toContain("'blog'");
  });
});

// El HTML se sirve sin caché y los JS/CSS de la landing con 4 h: sin versión en la URL, un
// móvil juntaba HTML nuevo con código viejo, que se rompía.
test('los JS y CSS de la landing llevan ?v= en todas las páginas públicas', () => {
  const bad: string[] = [];
  for (const f of ['index.html', 'es/index.html', 'why/index.html', 'es/por-que/index.html', 'blog/index.html', 'es/blog/index.html', 'blog/science-of-learning/index.html', 'es/blog/ciencia-del-aprendizaje/index.html', 'privacy/index.html', 'es/privacidad/index.html', 'anki/index.html', 'es/anki/index.html']) {
    const src = readFileSync(join(process.cwd(), f), 'utf8');
    for (const m of src.matchAll(/assets\/landing\/(?:[\w-]+\/)*[\w-]+\.(?:js|css)(\?v=\w+)?/g)) if (!m[1]) bad.push(`${f}: ${m[0]}`);
  }
  expect(bad, 'Añade ?v= (y súbelo al cambiar el fichero):\n' + bad.join('\n')).toEqual([]);
});
