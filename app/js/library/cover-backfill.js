// cover-backfill.js — Portada para los libros que llegan sin ella.
//
// La portada se pintaba al ABRIR el libro (persistToLibrary) y de ahí viajaba a los demás
// dispositivos en covers.json. Un libro que entra por otro camino —subido por un agente con el
// MCP, importado en otro equipo que aún no lo abrió, o bajado aquí sin abrirlo— se quedaba con
// iniciales en todas partes hasta que alguien lo leía.
//
// Ahora, con la biblioteca a la vista, se buscan los libros sin portada y se saca leyendo lo
// mínimo del fichero, esté aquí o solo en el sync (por rangos, sin descargarlo entero):
//   - PDF: pdf.js abre por rangos y pinta la página 1 (unos cientos de KB).
//   - EPUB: el índice del zip (su final), container.xml, el OPF y la imagen de portada.
// La portada se guarda en la ficha y el sync la sube a covers.json para los demás.
//
// Un libro que no da portada (EPUB sin imagen declarada, fichero roto) se anota y no se
// reintenta hasta pasado un día: no se gasta red en cada vuelta a la biblioteca.

import * as Store from './store.js';
import { loadPdfJs, pdfDocOptions } from '../vendor-loader.js';
import { makeThumb, THUMB_WIDTH } from '../sync/library-sync.js';

// Local de este dispositivo: va en SKIP_KEYS de sync/layout.js (todo `bookreader_*` viaja en
// settings.json, y un intento fallido aquí no debe frenar a otro equipo que sí puede).
const TRIES_KEY = 'bookreader_cover_tries';
const RETRY_MS = 24 * 60 * 60 * 1000;
const MAX_POR_PASADA = 12;
const RANGO_CHUNK = 65536;

let corriendo = false;
let pendiente = false;

function leerIntentos() {
  try { return JSON.parse(localStorage.getItem(TRIES_KEY) || '{}') || {}; } catch { return {}; }
}
function anotarIntento(id) {
  const m = leerIntentos();
  m[id] = Date.now();
  try { localStorage.setItem(TRIES_KEY, JSON.stringify(m)); } catch { /* sin storage: se reintentará */ }
}

// ---- Fuentes de bytes --------------------------------------------------------

// { size, read(a, b) → Uint8Array } del fichero local o, si no está, del sync por rangos.
async function fuenteDe(rec) {
  if (Store.hasFile(rec)) {
    const raw = await Store.getRaw(rec.id);
    const f = raw && raw.file;
    if (!f) return null;
    const size = f.size ?? f.byteLength;
    const read = async (a, b) => (f instanceof Blob
      ? new Uint8Array(await f.slice(a, b).arrayBuffer())
      : new Uint8Array(f.slice(a, b)));
    return { size, read };
  }
  const Blobs = await import('../sync/blobs.js');
  return Blobs.remoteRange ? Blobs.remoteRange(rec) : null;
}

// ---- PDF ---------------------------------------------------------------------

async function portadaPdf(src) {
  const lib = await loadPdfJs();
  const tr = new lib.PDFDataRangeTransport(src.size, null);
  tr.requestDataRange = (begin, end) => {
    src.read(begin, end).then((chunk) => tr.onDataRange(begin, chunk), () => tr.abort?.());
  };
  const doc = await lib.getDocument({
    ...pdfDocOptions(), range: tr, length: src.size, rangeChunkSize: RANGO_CHUNK,
    disableAutoFetch: true, disableStream: true,
  }).promise;
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: THUMB_WIDTH / base.width });
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.floor(viewport.width));
    c.height = Math.max(1, Math.floor(viewport.height));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';   // sin caja de papel el JPEG saldría negro
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const url = c.toDataURL('image/jpeg', 0.82);
    c.width = c.height = 0;
    return url;
  } finally {
    doc.destroy();
  }
}

// ---- EPUB: zip leído por trozos ----------------------------------------------

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

// Índice central del zip: nombre → { method, compSize, offset }. null si no es un zip que
// sepamos leer (zip64 incluido: un EPUB nunca lo necesita).
export async function indiceZip(src) {
  const cola = Math.min(src.size, 65557);
  const fin = await src.read(src.size - cola, src.size);
  let eocd = -1;
  for (let i = fin.length - 22; i >= 0; i--) if (u32(fin, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const cdSize = u32(fin, eocd + 12), cdOff = u32(fin, eocd + 16);
  if (cdSize === 0xffffffff || cdOff === 0xffffffff || cdOff + cdSize > src.size) return null;
  const cd = await src.read(cdOff, cdOff + cdSize);
  const dec = new TextDecoder();
  const out = new Map();
  for (let p = 0; p + 46 <= cd.length && u32(cd, p) === 0x02014b50;) {
    const n = u16(cd, p + 28), e = u16(cd, p + 30), c = u16(cd, p + 32);
    out.set(dec.decode(cd.subarray(p + 46, p + 46 + n)), {
      method: u16(cd, p + 10), compSize: u32(cd, p + 20), offset: u32(cd, p + 42),
    });
    p += 46 + n + e + c;
  }
  return out;
}

export async function ficheroZip(src, entry) {
  const cab = await src.read(entry.offset, entry.offset + 30);
  if (u32(cab, 0) !== 0x04034b50) throw new Error('cabecera local rota');
  const ini = entry.offset + 30 + u16(cab, 26) + u16(cab, 28);
  const datos = await src.read(ini, ini + entry.compSize);
  if (entry.method === 0) return datos;
  if (entry.method !== 8) throw new Error(`compresión ${entry.method}`);
  const ds = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(ds).arrayBuffer());
}

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };

// La imagen que declara el OPF (EPUB 3: properties="cover-image"; EPUB 2: meta cover), como
// en library/publish.js. Si no declara ninguna, la primera imagen que se llame «cover».
async function portadaEpub(src) {
  const zip = await indiceZip(src);
  if (!zip) return null;
  const texto = async (name) => {
    const e = zip.get(name);
    return e ? new TextDecoder().decode(await ficheroZip(src, e)) : null;
  };
  const container = await texto('META-INF/container.xml');
  const opfPath = container && (container.match(/full-path\s*=\s*["']([^"']+)["']/) || [])[1];
  const opf = opfPath && await texto(opfPath);
  let path = null, tipo = '';
  if (opf) {
    const items = [...opf.matchAll(/<item\b[^>]*>/g)].map((m) => m[0]);
    const attr = (tag, a) => (tag.match(new RegExp(`\\b${a}\\s*=\\s*["']([^"']+)["']`)) || [])[1];
    let item = items.find((t) => /\bproperties\s*=\s*["'][^"']*cover-image/.test(t));
    if (!item) {
      const meta = opf.match(/<meta\b[^>]*name\s*=\s*["']cover["'][^>]*>/);
      const id = meta && attr(meta[0], 'content');
      item = id && items.find((t) => attr(t, 'id') === id);
    }
    const href = item && attr(item, 'href');
    tipo = (item && attr(item, 'media-type')) || '';
    if (href && /^image\//.test(tipo || 'image/')) {
      const dir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
      path = decodeURIComponent(new URL(href, 'http://x/' + dir).pathname.slice(1));
    }
  }
  if (!path || !zip.has(path)) {
    path = [...zip.keys()].find((k) => /(^|\/)cover[^/]*\.(jpe?g|png|gif|webp)$/i.test(k)) || null;
    tipo = '';
  }
  if (!path) return null;
  const bytes = await ficheroZip(src, zip.get(path));
  const ext = (path.split('.').pop() || '').toLowerCase();
  const blob = new Blob([bytes], { type: tipo || MIME[ext] || 'image/jpeg' });
  const dataUrl = await new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => resolve(null);
    fr.readAsDataURL(blob);
  });
  // Re-encodada al ancho de las miniaturas: una portada de 3 MB no debe ir a covers.json.
  return dataUrl && (await makeThumb(dataUrl)) || null;
}

// ---- Pasada -------------------------------------------------------------------

// { cover, leido }: `leido` dice si había de dónde leer (sin sync de ficheros no es culpa del libro).
export async function portadaDe(rec) {
  const src = await fuenteDe(rec);
  if (!src || !(src.size > 0)) return { cover: null, leido: false };
  const cover = rec.format === 'pdf' ? await portadaPdf(src) : await portadaEpub(src);
  return { cover, leido: true };
}

// Busca libros sin portada y les pone una. Una pasada a la vez; si se pide otra mientras
// corre, se repite al acabar (puede haber llegado un libro nuevo por el sync).
export async function backfillCovers({ onCover } = {}) {
  if (corriendo) { pendiente = true; return 0; }
  corriendo = true;
  let hechas = 0;
  try {
    do {
      pendiente = false;
      const intentos = leerIntentos();
      const ahora = Date.now();
      const libros = (await Store.getAllBooks())
        .filter((b) => b && !b.cover && (b.format === 'pdf' || b.format === 'epub'))
        .filter((b) => !(intentos[b.id] && ahora - intentos[b.id] < RETRY_MS))
        .slice(0, MAX_POR_PASADA);
      for (const b of libros) {
        if (document.hidden) break;
        let cover = null, leido = true;
        try { ({ cover, leido } = await portadaDe(b)); } catch (e) { console.warn('portada de', b.id, e); }
        // Releer: mientras se pintaba pudo abrirse el libro (y poner la suya) o borrarse.
        const raw = await Store.getRaw(b.id);
        if (!raw || raw.deleted || raw.cover) continue;
        if (!cover) {
          // Sin sync de ficheros ahora mismo no es un fallo del libro: se reintenta luego.
          if (leido) anotarIntento(b.id);
          continue;
        }
        await Store.putBook({ ...raw, cover }, { stamp: false });
        hechas++;
        onCover?.(b.id);
      }
    } while (pendiente);
  } finally {
    corriendo = false;
  }
  // covers.json se reconstruye en cada vuelta del sync: basta con avisar de que hay cambios.
  if (hechas) { try { window.dispatchEvent(new Event('bookreader:data-changed')); } catch { /* sin DOM */ } }
  return hechas;
}
