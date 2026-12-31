// Sync de BIBLIOTECA (Fase A): los metadatos de cada libro y las estanterías
// viajan entre dispositivos aunque el fichero no. Es lo que convierte el sync de
// anotaciones en una biblioteca de verdad, estilo Play Books: el libro que
// importaste en el portátil APARECE en el móvil (ficha fantasma) y desde ahí se
// descarga bajo demanda.
//
// Antes de esto el agujero era visible: los subrayados de un libro llegaban al
// otro dispositivo, pero el libro no existía en su biblioteca. Datos huérfanos
// sin nada a lo que engancharse.
//
// DOS ficheros, no uno, y la razón es el ritmo de escritura:
//
//   library.json  metadatos LIGEROS (título, autor, progreso, estado,
//                 estanterías, puntero al binario). Cambia constantemente
//                 —el progreso se mueve al leer— así que se reescribe a menudo
//                 y tiene que ser barato.
//   covers.json   las portadas (dataURL). Son ~90% del peso y solo cambian al
//                 añadir o quitar libros. Metidas en library.json, cada avance
//                 de página habría reescrito cientos de KB.
//
// Quién decide si hay que bajarlos: la VERSIÓN remota de cada fichero, que trae
// el listado del proveedor (engine.js · 1a). NO los sellos `libraryUpdatedAt`/
// `coversUpdatedAt` del manifest, que pueden retroceder y dejaban a un
// dispositivo sin volver a leer la biblioteca nunca; siguen escribiéndose solo
// para las versiones anteriores de la app.

import * as LibStore from '../library/store.js';
import { mergeMaps } from './merge.js';

export const LIBRARY_FILE = 'library.json';
export const COVERS_FILE = 'covers.json';
export const SCHEMA_VERSION = 1;

// Ancho de la miniatura que viaja. La rejilla pinta las tarjetas de ~160 a ~300 px de ancho
// (minmax(160px,1fr)) y en pantallas retina eso son ~600 px físicos: a 200 la miniatura se
// ve pixelada en cuanto la ventana pasa de estrecha (era el ancho de una rejilla de móvil).
// Guardar la portada original (a veces 1400px y 400 KB) multiplicaría por cien el tamaño de
// covers.json; a 480/0.80 salen ~40-60 KB por libro — el punto donde en pantalla no se
// distingue de la original.
// 24-nov-2026: 480 se quedaba corto en el móvil. Dos columnas de ~170 px CSS a densidad ×3 son
// ~510 px físicos, y la miniatura se veía blanda. A 600/0.82 cubre el móvil y la rejilla retina
// de escritorio; covers.json crece ~1,5× y solo se sube cuando cambia (pushIfChanged).
const THUMB_WIDTH = 600;
const THUMB_QUALITY = 0.82;
export { THUMB_WIDTH };
// Versión de la caché: coverThumb de la era 200px no sirve — pero solo se puede regenerar
// donde sigue la portada original (en un dispositivo fantasma el thumb PISÓ cover, ver
// applyCovers, y no hay de dónde rascar). El prefijo invalida la caché vieja una vez y
// evita re-encodear en cada ciclo.
const THUMB_PREFIX = 'v3|';   // v3: 600 px (antes 480)

// Campos que solo conoce quien tiene el fichero: no se pierden porque el otro
// lado gane el LWW por haber tocado el progreso (ver mergeMaps · monotone).
// Título y autor editados por el usuario: se resuelven por su propio sello (metaAt), no por
// el del registro, que mueve cualquier pase de página (ver mergeMaps · stamped).
// Lo mismo para las estanterías de cada libro (`shelvesAt`) y su estado puesto a mano
// (`statusAt`, con su `finishedAt`): un pase de página en otro dispositivo no los revierte
// (library/store.js · stampGroups). Es lo que deja a un agente organizar la biblioteca por MCP.
const STAMPED = [
  { at: 'metaAt', fields: ['title', 'author'] },
  { at: 'shelvesAt', fields: ['shelfIds'] },
  { at: 'statusAt', fields: ['status', 'finishedAt'] },
];
const MONOTONE = ['title', 'author', 'origTitle', 'origAuthor', 'format', 'fileName', 'fileBaseId', 'size', 'blob', 'addedAt'];

// ---- Miniaturas -------------------------------------------------------------

// Re-encoda una portada a JPEG estrecho. Devuelve null si no se puede (dataURL
// inválida, canvas bloqueado): la ficha fantasma se pinta igual con iniciales.
export function makeThumb(dataUrl, width = THUMB_WIDTH) {
  return new Promise((resolve) => {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) return resolve(null);
    const img = new Image();
    img.onload = () => {
      try {
        if (!img.naturalWidth || !img.naturalHeight) return resolve(null);
        if (img.naturalWidth <= width && dataUrl.length < 24000) return resolve(dataUrl);
        const scale = Math.min(1, width / img.naturalWidth);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';   // al reducir mucho, el filtro por defecto deja dientes
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', THUMB_QUALITY));
      } catch (e) {
        resolve(null); // canvas "tainted" u otro fallo: no es motivo para romper el sync
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

// Miniatura del libro, calculada una vez y cacheada en su registro. Sin la caché
// se re-encodaría cada portada en CADA ciclo de sync (decodificar + pintar +
// exportar, por libro, cada 90 segundos).
async function thumbFor(record) {
  const cached = record.coverThumb;
  if (typeof cached === 'string' && cached.startsWith(THUMB_PREFIX)) return cached.slice(THUMB_PREFIX.length);
  if (!record.cover) return null;
  const thumb = await makeThumb(record.cover);
  if (thumb) {
    // stamp:false — la miniatura es un detalle de representación, no un cambio
    // del libro: no debe bumpear updatedAt ni ganar merges ajenos.
    await LibStore.putBook({ ...record, coverThumb: THUMB_PREFIX + thumb }, { stamp: false });
  }
  return thumb;
}

// ---- Construcción del snapshot ---------------------------------------------

// Solo lo sincronizable. `file` (el binario) y `lastOpenedAt`/`lastCfi` (locales
// de cada dispositivo) se quedan fuera a propósito.
function bookEntry(b) {
  return {
    title: b.title || '', author: b.author || '', format: b.format || '',
    // Lo que trae el fichero, si el usuario renombró el libro (library/book-meta.js).
    ...(b.origTitle != null ? { origTitle: b.origTitle } : {}),
    ...(b.origAuthor != null ? { origAuthor: b.origAuthor } : {}),
    ...(b.metaAt ? { metaAt: b.metaAt } : {}),
    fileName: b.fileName || '', fileBaseId: b.fileBaseId || '',
    size: b.size || 0, addedAt: b.addedAt || 0,
    status: b.status || 'unread', progress: b.progress || 0,
    ...(b.statusAt ? { statusAt: b.statusAt } : {}),
    ...(b.finishedAt ? { finishedAt: b.finishedAt } : {}),
    shelfIds: b.shelfIds || [],
    ...(b.shelvesAt ? { shelvesAt: b.shelvesAt } : {}),
    // Solo si existen: un registro sin ellos se serializa igual que antes (sin push de más).
    ...(Array.isArray(b.chapterOrder) ? { chapterOrder: b.chapterOrder } : {}),
    ...(Array.isArray(b.chaptersDone) ? { chaptersDone: b.chaptersDone } : {}),
    // Cuándo se dejó atrás cada capítulo (P55): programa las preguntas de comprobación.
    ...(b.chaptersDoneAt && typeof b.chaptersDoneAt === 'object' ? { chaptersDoneAt: b.chaptersDoneAt } : {}),
    blob: b.blob || null,
    deleted: !!b.deleted, deletedAt: b.deletedAt || 0,
    updatedAt: b.updatedAt || 0,
  };
}

// `rule` (estantería inteligente) y `order` (posición en el rail) viajan como
// cualquier otro campo, con LWW por registro. Ambos son opcionales y se
// normalizan a null/0: un cliente antiguo que no los conozca los reescribiría
// como ausentes, y sin normalizar la comparación con el registro local daría
// siempre "cambiado" y provocaría un push en cada sync.
function shelfEntry(s) {
  return {
    name: s.name || '', createdAt: s.createdAt || 0,
    order: Number.isFinite(s.order) ? s.order : null,
    rule: s.rule && Object.keys(s.rule).length ? s.rule : null,
    // Marca (P58): siempre presente, `null` incluido, para que quitar el icono también se
    // propague (al aplicar, la entrada se extiende sobre el registro local).
    icon: s.icon || null, hue: Number.isFinite(s.hue) ? s.hue : null,
    goal: s.goal || null,
    deleted: !!s.deleted, deletedAt: s.deletedAt || 0,
    updatedAt: s.updatedAt || s.createdAt || 0,
  };
}

export async function buildLibrary() {
  const [books, shelves] = await Promise.all([LibStore.getAllRecords(), LibStore.getAllShelfRecords()]);
  const out = { schemaVersion: SCHEMA_VERSION, books: {}, shelves: {} };
  for (const b of books) if (b && b.id) out.books[b.id] = bookEntry(b);
  for (const s of shelves) if (s && s.id) out.shelves[s.id] = shelfEntry(s);
  return out;
}

export async function buildCovers() {
  const books = await LibStore.getAllRecords();
  const covers = {};
  for (const b of books) {
    if (!b || !b.id || b.deleted) continue;
    const thumb = await thumbFor(b);
    if (thumb) covers[b.id] = thumb;
  }
  return { schemaVersion: SCHEMA_VERSION, covers };
}

// ---- Merge ------------------------------------------------------------------

// Fusiona el library.json remoto con lo local y ESCRIBE el resultado. Devuelve
// cuántos registros cambiaron.
//
// Nunca borra el binario local: si el remoto gana el LWW de un libro que aquí
// está descargado, se queda con los metadatos remotos y el `file` de siempre.
export async function applyLibrary(remote) {
  if (!remote || typeof remote !== 'object') return 0;
  const [localBooks, localShelves] = await Promise.all([LibStore.getAllRecords(), LibStore.getAllShelfRecords()]);

  const localBookMap = {};
  const byId = {};
  for (const b of localBooks) { localBookMap[b.id] = bookEntry(b); byId[b.id] = b; }
  const localShelfMap = {};
  const shelfById = {};
  for (const s of localShelves) { localShelfMap[s.id] = shelfEntry(s); shelfById[s.id] = s; }

  const mergedBooks = mergeMaps(localBookMap, remote.books || {}, { monotone: MONOTONE, stamped: STAMPED });
  const mergedShelves = mergeMaps(localShelfMap, remote.shelves || {}, { monotone: ['name', 'createdAt'] });

  let changed = 0;
  for (const [id, entry] of Object.entries(mergedBooks)) {
    const cur = byId[id];
    if (cur && JSON.stringify(bookEntry(cur)) === JSON.stringify(entry)) continue;
    if (entry.deleted) {
      // El borrado llegó de otro dispositivo: suelta el binario y la portada
      // aquí también, que es lo que ocupa, y conserva el tombstone.
      await LibStore.putBook({
        id, title: entry.title, format: entry.format, blob: entry.blob || null,
        deleted: true, deletedAt: entry.deletedAt, updatedAt: entry.updatedAt,
      }, { stamp: false });
      if (cur && !cur.deleted) LibStore.notifyDeleted(id);
    } else {
      // Lo LOCAL manda en lo local: partir del registro de aquí y aplicar
      // encima solo los campos sincronizables. Así el binario descargado, la
      // portada, la última posición y cuándo lo abriste en este dispositivo
      // —nada de lo cual viaja— sobreviven al merge.
      await LibStore.putBook({ ...(cur || { id }), ...entry, id }, { stamp: false });
    }
    changed++;
  }

  for (const [id, entry] of Object.entries(mergedShelves)) {
    const cur = shelfById[id];
    if (cur && JSON.stringify(shelfEntry(cur)) === JSON.stringify(entry)) continue;
    await LibStore.putShelf({ ...(cur || {}), ...entry, id });
    changed++;
  }
  return changed;
}

// Portadas de libros que aquí no tienen ninguna (fichas fantasma recién llegadas) — y las
// que tienen la miniatura de la GENERACIÓN VIEJA (200px): la portada que viaja es una
// miniatura y ha habido dos generaciones, así que un dispositivo fantasma de la v1 debe
// adoptar la v2 aunque ya tenga "cover". La decisión es por ANCHO real (decodificando), no
// por bytes: el tamaño solo pre-filtra — la remota es SIEMPRE una miniatura, así que si
// pesa menos que la local, la local es original o una miniatura al menos tan buena. Con
// bytes ambiguos (v1 densa ≈ v2 plana) manda el ancho. Unión pura: va indexada por el hash
// del libro, no hay conflicto ni LWW.
export async function applyCovers(remote) {
  const covers = (remote && remote.covers) || {};
  if (!Object.keys(covers).length) return 0;
  const books = await LibStore.getAllRecords();
  let changed = 0;
  for (const b of books) {
    if (!b || b.deleted || !covers[b.id]) continue;
    const remoteCover = covers[b.id];
    if (b.cover === remoteCover) continue;
    const adoptar = async () => {
      await LibStore.putBook({ ...b, cover: remoteCover, coverThumb: THUMB_PREFIX + remoteCover }, { stamp: false });
      changed++;
    };
    if (!b.cover) { await adoptar(); continue; }
    if (remoteCover.length <= b.cover.length) continue;
    const ancho = (dataUrl) => new Promise((res) => {
      const img = new Image();
      img.onload = () => res(img.naturalWidth || 0);
      img.onerror = () => res(0);
      img.src = dataUrl;
    });
    const [wl, wr] = await Promise.all([ancho(b.cover), ancho(remoteCover)]);
    if (wr > wl) await adoptar();
  }
  return changed;
}
