import { test, expect } from '@playwright/test';
import path from 'path';
import fs from 'fs';

// El primero que carga pdf.js no tiene por qué ser el lector: un libro que llega por MCP y
// nunca se abrió lo trocea en segundo plano ai/segment-file.js. Si ese primer uso no fijaba
// workerSrc, pdf.js pedía un worker que no existe, apagaba los workers y
// memorizaba el fallo, así que al abrir después CUALQUIER PDF salía "Error al cargar el
// archivo PDF" hasta recargar. El worker se fija en vendor-loader.loadPdfJs, para todos.

const PDF = path.join(__dirname, 'test-multipage.pdf');

test('abrir un PDF tras usar pdf.js fuera del lector', async ({ page }) => {
  await page.goto('/index.html');
  const bytes = [...fs.readFileSync(PDF)];
  const pages = await page.evaluate(async (data) => {
    const VL = await import('./js/vendor-loader.js');
    const lib = await VL.loadPdfJs();
    const doc = await lib.getDocument({ data: new Uint8Array(data) }).promise;
    const n = doc.numPages;
    await doc.destroy();
    return n;
  }, bytes);
  expect(pages).toBeGreaterThan(0);

  await page.setInputFiles('#file-input', PDF);
  await page.waitForSelector('#pdf-container .pdf-page canvas', { timeout: 20000 });
});

// pdf.js 5: los decodificadores de JPEG 2000 y JBIG2 van en wasm, en vendor/. Si la ruta de
// pdfDocOptions() no apunta a ellos, pdf.js cae en silencio a la versión JS (más lenta).
test('los wasm de pdf.js se sirven donde los busca getDocument', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const VL = await import('./js/vendor-loader.js');
    const lib = await VL.loadPdfJs();
    const base = VL.pdfDocOptions().wasmUrl;
    const st = await Promise.all(['openjpeg.wasm', 'jbig2.wasm', 'qcms_bg.wasm', 'openjpeg_nowasm_fallback.js']
      .map(async (f) => (await fetch(base + f)).status));
    return { version: lib.version, st };
  });
  expect(r.version).toMatch(/^5\./);
  expect(r.st).toEqual([200, 200, 200, 200]);
});
