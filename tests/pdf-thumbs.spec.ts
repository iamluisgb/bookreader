import { test, expect } from '@playwright/test';
import path from 'path';

// Miniaturas de página en segundo plano (pdf-thumbs.js + backfill en pdf-reader.js).
//
// En scroll continuo, un tirón deja atrás al rasterizado: medido a 6.000 px/s en un móvil
// simulado, el 75-82 % de los fotogramas enseñaba alguna página EN BLANCO, porque solo
// había miniatura de lo ya pintado. Ahora el lector genera en ratos muertos la miniatura
// de cada página, la guarda en IndexedDB y la enseña en cuanto el hueco se acerca.

const PDF_PATH = path.join(__dirname, 'test-multipage.pdf'); // 8 páginas
const PAGES = 8;

async function abrir(page) {
  await page.goto('/index.html');
  const fc = page.waitForEvent('filechooser');
  await page.click('.lib-empty .lib-upload');
  await (await fc).setFiles(PDF_PATH);
  await page.waitForSelector('#pdf-container canvas', { timeout: 30000 });
}

// Miniaturas guardadas en el dispositivo (todas: el contexto de cada test es nuevo).
const guardadas = (page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const req = indexedDB.open('bookreader_pdf_thumbs');
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('thumbs')) {
            db.close();
            resolve(0);
            return;
          }
          const c = db.transaction('thumbs', 'readonly').objectStore('thumbs').count();
          c.onsuccess = () => {
            db.close();
            resolve(c.result);
          };
          c.onerror = () => {
            db.close();
            resolve(-1);
          };
        };
        req.onerror = () => resolve(-1);
      }),
  );

test('genera y guarda la miniatura de cada página sin que nadie la pinte', async ({ page }) => {
  await abrir(page);
  // Paginado: solo se pintan la actual y sus vecinas; el resto sale del generador.
  await expect.poll(() => guardadas(page), { timeout: 30000 }).toBe(PAGES);

  // Son derivadas del FICHERO: al borrar el libro se van con él.
  await page.evaluate(async () => {
    const Store: any = await import('/js/library/store.js');
    const [rec] = await Store.getAllRecords();
    await Store.deleteBook(rec.id);
  });
  await expect.poll(() => guardadas(page), { timeout: 10000 }).toBe(0);
});

test('en un tirón de scroll no se ve ninguna página en blanco', async ({ page }) => {
  await abrir(page);
  await page.evaluate(async () => {
    const P: any = await import('/js/pdf-reader.js');
    await P.setReadingMode('scroll');
    P.setZoom(3); // páginas grandes: pocas caben en el margen del observer
    await P.goTo(1);
  });
  await expect.poll(() => guardadas(page), { timeout: 30000 }).toBe(PAGES);

  // Rasterizado que no llega, como en un móvil con un PDF pesado: cada página tarda 1,5 s
  // en empezar a pintarse. Determinista, a diferencia de frenar la CPU (este PDF es tan
  // ligero que se pinta a tiempo hasta a 20× más lento).
  await page.evaluate(async () => {
    const P: any = await import('/js/pdf-reader.js');
    const doc = P.getDocument();
    const orig = doc.getPage.bind(doc);
    doc.getPage = (n: number) => new Promise((r) => setTimeout(() => r(orig(n)), 1500));
  });

  const r = await page.evaluate(
    () =>
      new Promise<{ frames: number; blancos: number }>((resolve) => {
        const c = document.getElementById('pdf-container')!;
        let frames = 0,
          blancos = 0;
        const t0 = performance.now();
        const step = () => {
          // Se mira ANTES de mover: el IntersectionObserver entrega el scroll de este fotograma
          // después del rAF, así que lo que se ve ahora es el resultado del anterior.
          const cr = c.getBoundingClientRect();
          for (const w of c.querySelectorAll<HTMLElement>('.pdf-page')) {
            const b = w.getBoundingClientRect();
            if (b.bottom <= cr.top || b.top >= cr.bottom) continue;
            const sc = w.querySelector<HTMLElement>('.pdf-scaler');
            if (!w.dataset.rendered && !(sc && sc.style.backgroundImage)) {
              blancos++;
              break;
            }
          }
          frames++;
          c.scrollTop += c.clientHeight / 4; // ~15 pantallas por segundo: un tirón
          if (performance.now() - t0 < 1500 && c.scrollTop + c.clientHeight < c.scrollHeight - 2)
            requestAnimationFrame(step);
          else resolve({ frames, blancos });
        };
        requestAnimationFrame(step);
      }),
  );

  expect(r.frames).toBeGreaterThan(5);
  expect(r.blancos).toBe(0);

  // Y al parar, la buena llega encima: la última página acaba pintada de verdad.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const c = document.getElementById('pdf-container')!;
          const cr = c.getBoundingClientRect();
          return [...c.querySelectorAll<HTMLElement>('.pdf-page')]
            .filter((w) => {
              const b = w.getBoundingClientRect();
              return b.bottom > cr.top && b.top < cr.bottom;
            })
            .every((w) => w.dataset.rendered === '1');
        }),
      { timeout: 20000 },
    )
    .toBe(true);
});

// Al parar en páginas sin pintar, primero el canvas de TODAS las visibles y después sus capas
// (texto, enlaces, subrayados). Medido en móvil: la capa de texto y lo que va detrás costaban
// más que el propio canvas, y la segunda página visible lo esperaba entero.
test.describe('al parar, primero los lienzos', () => {
  test.use({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 2.6 });

  test('las páginas a la vista tienen canvas antes de que se ponga la primera capa de texto', async ({ page }) => {
    await abrir(page);
    await page.evaluate(async () => {
      const P: any = await import('/js/pdf-reader.js');
      await P.setReadingMode('scroll');
      P.setZoom(1.5);
      await P.goTo(1);
    });
    await page.waitForTimeout(1500);
    const r = await page.evaluate(
      () =>
        new Promise<any>((resolve) => {
          const c = document.getElementById('pdf-container')!;
          const orden: string[] = [];
          const mo = new MutationObserver((ms) => {
            for (const m of ms)
              for (const el of m.addedNodes) {
                const n = (m.target as HTMLElement).closest<HTMLElement>('.pdf-page')?.dataset.page;
                if (el instanceof HTMLCanvasElement && !el.classList.contains('pdf-detail')) orden.push('lienzo ' + n);
                else if ((m.target as HTMLElement).classList?.contains('textLayer') && !orden.includes('texto ' + n))
                  orden.push('texto ' + n);
              }
          });
          mo.observe(c, { childList: true, subtree: true });
          const ult = c.querySelector<HTMLElement>('.pdf-page:last-child')!;
          c.scrollTop = ult.offsetTop - 200;
          const fin = () => {
            const cr = c.getBoundingClientRect();
            const vis = [...c.querySelectorAll<HTMLElement>('.pdf-page')].filter((w) => {
              const b = w.getBoundingClientRect();
              return b.bottom > cr.top && b.top < cr.bottom;
            });
            if (!vis.every((w) => w.dataset.rendered === '1')) return setTimeout(fin, 50);
            mo.disconnect();
            resolve({
              vis: vis.map((w) => w.dataset.page),
              orden,
              texto: vis.every((w) => (w.querySelector('.textLayer')?.childElementCount || 0) > 0),
              lienzo: vis.map((w) => w.dataset.lienzo || ''),
            });
          };
          setTimeout(fin, 50);
        }),
    );
    expect(r.vis.length).toBeGreaterThanOrEqual(2);
    const ultimoLienzo = Math.max(...r.vis.map((n: string) => r.orden.indexOf('lienzo ' + n)));
    const primerTexto = Math.min(...r.vis.map((n: string) => r.orden.indexOf('texto ' + n)));
    expect(ultimoLienzo, r.orden.join(', ')).toBeGreaterThanOrEqual(0);
    expect(ultimoLienzo, r.orden.join(', ')).toBeLessThan(primerTexto);
    expect(r.texto).toBe(true);
    expect(r.lienzo.every((x: string) => x === '')).toBe(true);
  });
});

// De noche el lector invierte el canvas; la miniatura que hay debajo mientras no lo tiene se
// invertía... no: se quedaba blanca, y un tirón de noche era un fogonazo de páginas blancas.
test('de noche, la miniatura de una página sin pintar también va invertida (y la pintada una sola vez)', async ({ page }) => {
  await abrir(page);
  await page.evaluate(async () => {
    const P: any = await import('/js/pdf-reader.js');
    await P.setReadingMode('scroll');
    P.setZoom(3);
    await P.goTo(1);
  });
  await expect.poll(() => guardadas(page), { timeout: 30000 }).toBe(PAGES);
  const f = (sel: string) =>
    page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).filter : 'falta';
    }, sel);
  await page.waitForSelector('#pdf-container .pdf-page[data-rendered="1"] canvas', { state: 'attached' });
  await page.evaluate(() => document.documentElement.setAttribute('data-pdf-paper', 'night'));
  const pintadaScaler = await f('#pdf-container .pdf-page[data-rendered="1"] .pdf-scaler');
  const pintadaCanvas = await f('#pdf-container .pdf-page[data-rendered="1"] canvas');
  // Rasterizado frenado y salto al final: las de allí se ven con su miniatura, sin canvas.
  await page.evaluate(async () => {
    const P: any = await import('/js/pdf-reader.js');
    const doc = P.getDocument();
    const orig = doc.getPage.bind(doc);
    doc.getPage = (n: number) => new Promise((r) => setTimeout(() => r(orig(n)), 3000));
    const c = document.getElementById('pdf-container')!;
    c.scrollTop = c.scrollHeight;
  });
  await page.waitForTimeout(400);
  const r = {
    sinScaler: await f('#pdf-container .pdf-page:not([data-rendered="1"]):not([data-lienzo="1"]) .pdf-scaler[style*="background-image"]'),
    pintadaScaler,
    pintadaCanvas,
  };
  expect(r.sinScaler).toContain('invert');
  expect(r.pintadaScaler).toBe('none');
  expect(r.pintadaCanvas).toContain('invert');
});
