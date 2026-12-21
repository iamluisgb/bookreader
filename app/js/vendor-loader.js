// vendor-loader.js — Carga perezosa de las libs vendorizadas.
//
// Antes jszip + epub.js + pdf.js colgaban de <script> clásicos en index.html: 632 KB
// que se descargaban y ejecutaban SIEMPRE, incluso para pintar la biblioteca (que no
// usa ninguna) o para leer un EPUB (que nunca toca los 316 KB de pdf.js). Ahora cada
// una se pide en el momento en que hace falta, con el mismo patrón que ya usaba
// `ai/anki-export.js` para sql.js.
//
// Casi todas siguen siendo <script> clásicos servidos desde vendor/ (mismo origen) que se
// exponen como globales. pdf.js no: desde la 4 solo se publica como módulo ES y se carga
// con `import()`. La CSP `script-src 'self'` permite las dos cosas (mismo origen).

import { guardarLibrerias } from './vendor-cache.js';

const cargando = new Map();

// Inyecta un <script> de mismo origen una sola vez. La promesa se cachea por src, así
// que N llamadas concurrentes comparten una única descarga.
function loadScript(src) {
  if (cargando.has(src)) return cargando.get(src);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => {
      cargando.delete(src);   // un fallo de red no debe envenenar el intento siguiente
      reject(new Error(`No se pudo cargar ${src}`));
    };
    document.head.appendChild(s);
  });
  cargando.set(src, p);
  return p;
}

export async function loadJsZip() {
  if (!window.JSZip) await loadScript('vendor/jszip-3.10.1.min.js');
  return window.JSZip;
}

// epub.js necesita JSZip presente (descomprime el .epub), así que va primero.
export async function loadEpubJs() {
  if (window.ePub) return window.ePub;
  await loadJsZip();
  await loadScript('vendor/epub-0.3.93.min.js');
  void guardarLibrerias('epub');
  return window.ePub;
}

// pdf.js 5 (build «legacy»: la moderna exige navegadores de 2023 en adelante). Todo lo suyo
// vive en una carpeta con la versión en el nombre (vendor/ va con caché inmutable).
const PDFJS_DIR = 'vendor/pdfjs-5.7.284/';
let pdfjsCargando = null;

// El worker se fija AQUÍ, para todo el que use pdf.js (lector, trocear en segundo plano,
// figuras). Sin workerSrc, pdf.js deduce uno que no existe y, al fallar, apaga los workers y
// memoriza el fallo: ningún PDF abre ya hasta recargar. Se deja también en window.pdfjsLib,
// que es donde lo buscaba el código escrito para la 3.11 (y los tests).
export async function loadPdfJs() {
  if (window.pdfjsLib) return window.pdfjsLib;
  pdfjsCargando ||= import(`../${PDFJS_DIR}pdf.min.mjs`).then((lib) => {
    // Worker local (mismo origen, módulo): funciona offline y bajo CSP worker-src 'self'.
    if (!lib.GlobalWorkerOptions.workerSrc) {
      lib.GlobalWorkerOptions.workerSrc = new URL(`${PDFJS_DIR}pdf.worker.min.mjs`, document.baseURI).href;
    }
    window.pdfjsLib = lib;
    void guardarLibrerias('pdf');
    return lib;
  }).catch((e) => { pdfjsCargando = null; throw e; });
  return pdfjsCargando;
}

// Opciones comunes de getDocument. `wasmUrl`: los decodificadores de JPEG 2000 y JBIG2 (y la
// gestión de color ICC) van en wasm desde la 5; sin la ruta, pdf.js cae a su versión JS, más
// lenta. Se sirven de vendor/, así que funcionan sin red.
export function pdfDocOptions() {
  return { wasmUrl: new URL(`${PDFJS_DIR}wasm/`, document.baseURI).href };
}

// Arranca la descarga de la lib del formato en cuanto se sabe QUÉ libro se abre, sin
// esperarla. Va en paralelo con leer el ArrayBuffer de IndexedDB —que en un libro
// grande son cientos de ms—, así que para cuando el lector la necesita ya suele estar.
// No cambia la corrección: quien la usa la espera igual, vía loadEpubJs/loadPdfJs.
export function prefetchVendor(kind) {
  const p = kind === 'pdf' ? loadPdfJs() : loadEpubJs();
  p.catch(() => { /* sin red: el error se dará en la carga real, con su mensaje */ });
}

// QR del diálogo «Añadir un dispositivo» (qrcode-generator, MIT). Solo se pide al abrirlo.
export async function loadQrCode() {
  if (!window.qrcode) await loadScript('vendor/qrcode-generator-1.4.4.min.js');
  return window.qrcode;
}
