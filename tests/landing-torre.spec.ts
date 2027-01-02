import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// La torre de libros de la portada (BR-66): se recorre arriba y abajo sin atrapar el scroll, cada lomo es una obra
// del catálogo y el buscador va a su sitio. Se sirve desde la raíz del repo (puerto 8899).
const BASE = 'http://localhost:8899';
// Sin GPU la torre se dibuja por software y cada gesto cuesta segundos: en CI hay pruebas de cerca de un minuto.
test.describe.configure({ timeout: 150000 });
const lee = (f: string) => readFileSync(resolve(__dirname, '../assets/muestra', f), 'utf8');
// Las obras en el orden en que la torre las coloca: la primera tanda y después los bloques.
function obras(pre = 'torre') {
  const d = JSON.parse(lee(`${pre}.json`)), ids: { id: string; t: string }[] = [];
  const mete = (f: string) => { const l = lee(f).split('\n'); for (const x of l.slice(Number(l[0]) + 1)) { const [id, t] = x.split('\t'); ids.push({ id, t }); } };
  mete(`${pre}-cerca.txt`);
  for (let k = 0; k * d.bloque < d.total - d.cerca; k++) mete(`${pre}-resto-${k}.txt`);
  return { d, ids };
}

const torre = <T>(page: Page, f: string, ...a: unknown[]) => page.evaluate(([f, a]) => (window as any).__torre[f as string](...(a as unknown[])), [f, a] as const) as Promise<T>;
type Vista = { ang: number; alt: number; balda: number; sel: number; quieta: boolean };
const vista = (page: Page) => torre<Vista>(page, 'vista');
const parada = (page: Page) => expect.poll(async () => (await vista(page)).quieta, { timeout: 45000 }).toBe(true);
const sitioY = (page: Page) => page.evaluate(() => Math.round(scrollY));

async function abre(page: Page, ruta = '/es/') {
  await page.goto(BASE + ruta);
  await page.evaluate(() => { const t = document.querySelector('.torre') as HTMLElement; scrollTo({ top: t.offsetTop + 0.12 * (t.offsetHeight - innerHeight), behavior: 'instant' }); });
  await page.waitForFunction(() => (window as any).__torre, null, { timeout: 45000 });
  await expect.poll(async () => (await vista(page)).quieta, { timeout: 45000 }).toBe(true);
}
async function arrastra(page: Page, dx: number, dy: number) {
  await page.mouse.move(520, 260); await page.mouse.down(); await page.mouse.move(520 + dx, 260 + dy, { steps: 6 }); await page.mouse.up();
}
// Un punto del lienzo que caiga en un lomo, sin nada de la interfaz encima.
const unLomo = (page: Page) => page.evaluate(() => {
  const t = (window as any).__torre;
  for (let y = innerHeight * 0.4; y < innerHeight * 0.75; y += 9) for (let x = innerWidth * 0.55; x < innerWidth * 0.85; x += 7)
    if (document.elementFromPoint(x, y)?.id === 'torre') { const p = t.enPunto(x, y); if (p?.id) return { x, y, ...p }; }
  return null;
});

test.describe('la torre con ratón y teclado', () => {
  test.use({ viewport: { width: 900, height: 600 } });

  test('arrastrar gira y sube o baja, y la rueda sigue moviendo la página', async ({ page }) => {
    await abre(page);
    const a = await vista(page);
    await arrastra(page, 0, 150);
    await expect.poll(async () => (await vista(page)).alt, { timeout: 45000 }).toBeGreaterThan(a.alt + 0.3);
    await parada(page);
    const b = await vista(page);
    await arrastra(page, -120, 0);
    await expect.poll(async () => (await vista(page)).ang, { timeout: 45000 }).toBeGreaterThan(b.ang + 0.04);
    const y = await sitioY(page);
    await page.mouse.wheel(0, 200);
    await expect.poll(() => sitioY(page)).toBeGreaterThan(y);
  });

  test('el titular se aparta mientras se arrastra y vuelve al parar', async ({ page }) => {
    await abre(page);
    // Sin GPU un fotograma puede tardar más que la espera del titular: se apunta cada vez que cambia la clase.
    await page.evaluate(() => { const t = document.querySelector('.torre')!, visto: boolean[] = ((window as any).__visto = []); new MutationObserver(() => { const v = t.classList.contains('arrastrando'); if (v !== visto.at(-1)) visto.push(v); }).observe(t, { attributes: true, attributeFilter: ['class'] }); });
    await arrastra(page, -100, 0);
    await expect.poll(() => page.evaluate(() => (window as any).__visto.slice(-2)), { timeout: 45000 }).toEqual([true, false]);
    await expect(page.locator('.t1')).toHaveCSS('opacity', '1');
    // Y con la clase puesta, el titular no se ve de verdad.
    await page.evaluate(() => document.querySelector('.torre')!.classList.add('arrastrando'));
    await expect(page.locator('.t1')).toHaveCSS('opacity', '0');
  });

  test('tocar un lomo saca la ficha de esa obra y «Leer» la abre', async ({ page }) => {
    const { ids } = obras();
    await abre(page);
    const l = await unLomo(page);
    expect(l).not.toBeNull();
    expect(l!.id).toBe(ids[l!.obra].id);
    await page.mouse.click(l!.x, l!.y);
    await expect(page.locator('.ficha-t')).toHaveText(ids[l!.obra].t);
    await expect(page.locator('#ficha a')).toHaveAttribute('href', new RegExp(`sample=${encodeURIComponent(ids[l!.obra].id)}&`));
  });

  test('con el teclado se llega a la última balda, sus títulos llegan y Intro abre el libro', async ({ page }) => {
    const { ids } = obras();
    await abre(page);
    await page.locator('#torre').focus();
    await expect(page.locator('#torre')).toHaveAttribute('aria-label', /Flechas/);
    await expect(page.locator('.torre .fijo')).toHaveCSS('position', 'sticky');
    await page.keyboard.press('End');
    await expect(page.locator('#ficha')).toBeVisible({ timeout: 45000 });
    const { sel } = await vista(page), s = await torre<{ obra: number; balda?: number }>(page, 'sitio', sel);
    await expect(page.locator('.ficha-t')).toHaveText(ids[s.obra].t);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => u.pathname.startsWith('/app/') && u.searchParams.get('sample') === ids[s.obra].id);
  });

  test('cada sitio es una obra, y lo que sobra repite el catálogo a la mayor distancia', async ({ page }) => {
    await page.goto(BASE + '/es/');
    const r = await page.evaluate(async () => {
      const { colocar } = await import('/assets/landing/portada/torre.js' as string);
      const corto = colocar({ total: 30, gen: [['nov', 30]] });
      const d = await (await fetch('/assets/muestra/torre.json')).json(), largo = colocar(d);
      return { corto: { n: corto.n, baldas: corto.anillos }, largo: { n: largo.n, total: d.total, porBalda: largo.ini[1] - largo.ini[0] } };
    });
    // Una lista corta se repite entera hasta llenar las baldas: la copia de la obra i está 30 sitios más allá.
    expect(r.corto.baldas).toBeGreaterThanOrEqual(12);
    expect(r.corto.n).toBeGreaterThan(30 * 2);
    // El catálogo entero cabe una vez; las copias solo completan la última balda.
    expect(r.largo.n).toBeGreaterThanOrEqual(r.largo.total);
    expect(r.largo.n - r.largo.total).toBeLessThan(r.largo.porBalda * 1.3);
    await abre(page);
    const { total, sitios } = await page.evaluate(() => { const t = (window as any).__torre; return { total: t.total, sitios: t.sitios }; });
    expect((await torre<{ obra: number }>(page, 'sitio', 0)).obra).toBe(0);
    expect((await torre<{ obra: number }>(page, 'sitio', sitios - 1)).obra).toBe((sitios - 1) % total);
  });

  test('el buscador lleva al sitio real de la obra', async ({ page }) => {
    const { ids } = obras();
    await abre(page);
    await page.locator('#q').fill('Meditaciones Marco Aurelio');
    await expect(page.locator('#lista li').first()).toBeVisible({ timeout: 45000 });
    const i = Number(await page.locator('#lista li').first().getAttribute('data-i'));
    expect(ids[i].t).toContain('editaciones');
    await expect.poll(async () => (await vista(page)).sel, { timeout: 45000 }).toBe(i);
    const donde = await page.evaluate((i) => (window as any).__torre.sitio(i), i) as { obra: number; anillo: number };
    await expect.poll(async () => (await vista(page)).balda, { timeout: 45000 }).toBe(donde.anillo);
    await expect(page.locator('#lista li.elegida')).toHaveAttribute('data-i', String(i));
  });

  test('la barra de altura dice la balda, se maneja con teclado y ratón y no mueve la página', async ({ page }) => {
    await abre(page);
    const barra = page.getByRole('slider', { name: 'Altura en la torre' });
    await expect(barra).toBeVisible();
    const n = Number(await barra.getAttribute('aria-valuemax'));
    expect(n).toBeGreaterThan(100);
    const y = await sitioY(page);
    await barra.focus();
    await page.keyboard.press('End');
    await expect(barra).toHaveAttribute('aria-valuenow', String(n));
    await expect(barra).toHaveAttribute('aria-valuetext', `Balda ${n} de ${n}`);
    await expect.poll(async () => (await vista(page)).balda, { timeout: 45000 }).toBe(n - 1);
    await page.keyboard.press('ArrowDown');
    await expect(barra).toHaveAttribute('aria-valuenow', String(n - 1));
    await page.keyboard.press('Home');
    await expect.poll(async () => (await vista(page)).balda, { timeout: 45000 }).toBe(0);
    const b = (await barra.boundingBox())!;
    expect(b.width).toBeGreaterThanOrEqual(44);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height - 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 }); await page.mouse.up();
    await expect.poll(async () => Number(await barra.getAttribute('aria-valuenow'))).toBeGreaterThan(n * 0.4);
    expect(await sitioY(page)).toBe(y);
    // No tapa ni la ficha ni el buscador.
    const l = await unLomo(page);
    if (l) await page.mouse.click(l.x, l.y);
    for (const s of ['#busca', '#ficha']) {
      const o = await page.locator(s).boundingBox();
      if (o) expect(o.x + o.width <= b.x || o.y >= b.y + b.height || o.y + o.height <= b.y || o.x >= b.x + b.width).toBe(true);
    }
  });

  test('con movimiento reducido no hay inercia', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await abre(page);
    const a = await vista(page);
    await arrastra(page, -150, 0);
    // Nada más soltar ya está donde se queda: con inercia seguiría girando.
    const b = await vista(page);
    expect(b.ang).toBeGreaterThan(a.ang + 0.1);
    await page.waitForTimeout(800);
    expect((await vista(page)).ang).toBeCloseTo(b.ang, 5);
  });

  test('sin WebGL queda como antes: sin barra, sin botón y con el buscador', async ({ page }) => {
    await page.addInitScript(() => { const o = HTMLCanvasElement.prototype.getContext; (HTMLCanvasElement.prototype as any).getContext = function (t: string, ...r: unknown[]) { return t === 'webgl2' ? null : (o as any).call(this, t, ...r); }; });
    await page.goto(BASE + '/es/');
    await page.locator('.torre').scrollIntoViewIfNeeded();
    await expect(page.locator('html')).toHaveClass(/sin-gl/, { timeout: 30000 });
    await expect(page.getByRole('slider')).toHaveCount(0);
    await expect(page.locator('.explorar')).toHaveCount(0);
    await expect(page.locator('#torre')).not.toHaveAttribute('tabindex', /.*/);
    await page.locator('#q').fill('platon');
    await expect(page.locator('#lista li').first()).toBeVisible({ timeout: 30000 });
  });

  test('en inglés: la barra, la ayuda y el lienzo hablan inglés', async ({ page }) => {
    await abre(page, '/?lang=en');
    await expect(page.getByRole('slider', { name: 'Height in the tower' })).toHaveAttribute('aria-valuetext', /^Shelf \d+ of \d+$/);
    await expect(page.locator('.torre-pista')).toHaveText('Drag to look around');
    await expect(page.locator('#torre')).toHaveAttribute('aria-label', /Arrow keys/);
  });
});

test.describe('la torre con el dedo', () => {
  test.use({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true });

  async function desliza(page: Page, x: number, y: number, dx: number, dy: number) {
    const c = await page.context().newCDPSession(page), pon = (type: string, k: number) => c.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * k, y: y + dy * k }] });
    await pon('touchStart', 0); for (let i = 1; i <= 8; i++) await pon('touchMove', i / 8); await pon('touchEnd', 1); await c.detach();
  }

  test('en vertical pasa la página; a los lados gira; «Explorar» libera y se sale', async ({ page }) => {
    await abre(page);
    await expect(page.getByRole('slider')).toBeHidden();
    const a = await vista(page);
    await desliza(page, 300, 400, -200, 0);
    await expect.poll(async () => (await vista(page)).ang, { timeout: 45000 }).toBeGreaterThan(a.ang + 0.1);
    const y0 = await sitioY(page);
    await desliza(page, 200, 500, 0, -250);
    await expect.poll(() => sitioY(page), { timeout: 30000 }).toBeGreaterThan(y0 + 100);
    await parada(page);

    const boton = page.getByRole('button', { name: 'Explorar' });
    await boton.tap();
    await expect(page.getByRole('slider', { name: 'Altura en la torre' })).toBeVisible();
    await parada(page);
    const y1 = await sitioY(page), b = await vista(page);
    await desliza(page, 150, 250, 0, 250);
    await expect.poll(async () => (await vista(page)).alt, { timeout: 45000 }).toBeGreaterThan(b.alt + 0.3);
    expect(await sitioY(page)).toBe(y1);

    await page.getByRole('button', { name: 'Salir de explorar' }).tap();
    await expect(page.getByRole('slider')).toBeHidden();
    await desliza(page, 200, 500, 0, -250);
    await expect.poll(() => sitioY(page), { timeout: 30000 }).toBeGreaterThan(y1 + 100);
  });
});

test('el número del titular, la torre y el catálogo son el mismo', () => {
  const total = JSON.parse(lee('catalogo.json')).total;
  for (const [pre, html, idioma] of [['torre', 'es/index.html', 'es-ES'], ['torre-en', 'index.html', 'en-US']]) {
    const { d, ids } = obras(pre);
    expect(d.total).toBe(total);
    expect(ids.length).toBe(total);
    expect(new Set(ids.map((x) => x.id)).size).toBe(total);
    const cifra = readFileSync(resolve(__dirname, '..', html), 'utf8').match(/<span class="cifra">([^<]*)</)![1];
    expect(cifra).toBe(new Intl.NumberFormat(idioma, { useGrouping: 'always' }).format(total));
  }
});
