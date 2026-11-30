import * as Storage from './storage.js';
import { newUid, tombstone, revive } from './sync/schema.js';
import { mergeCollections } from './sync/merge.js';

const HIGHLIGHTS_KEY = 'highlights';
let currentBookId = null;
const onChangeCallbacks = [];

export function setBook(bookId) {
  currentBookId = bookId;
}

// Unifica la identidad del libro: fusiona los subrayados guardados bajo ids ANTIGUOS (el
// nombre del fichero, o el book.key() de epub.js de versiones viejas) en el id canónico
// `newId` (hash del contenido, el mismo que usan biblioteca/agente/sync), sin duplicar (merge
// por uid) y borrando las claves viejas. Idempotente; corre al abrir cada libro. Devuelve
// cuántos items se fusionaron.
export function migrateBook(oldIds, newId) {
  if (!newId) return 0;
  let moved = 0;
  for (const oldId of oldIds || []) {
    if (!oldId || oldId === newId) continue;
    const oldKey = HIGHLIGHTS_KEY + '_' + oldId;
    const old = Storage.get(oldKey, null);
    if (!Array.isArray(old)) continue;
    if (old.length) {
      // Backfill de uid antes de fusionar: mergeCollections descarta items sin uid, y los datos
      // viejos (o importados) pueden no tenerlo aún. uid = cfi (estable) | id previo | UUID.
      const withUid = old.map(it => (it && it.uid) ? it : { ...it, uid: (it && (it.cfi || it.id)) || newUid() });
      const targetKey = HIGHLIGHTS_KEY + '_' + newId;
      Storage.set(targetKey, mergeCollections(Storage.get(targetKey, []), withUid));
      moved += old.length;
    }
    Storage.remove(oldKey);
  }
  return moved;
}

// Aditivo: la UI y el SyncEngine registran cada uno el suyo.
export function setOnChange(cb) {
  onChangeCallbacks.push(cb);
}

function onChangeCallback() {
  for (const cb of onChangeCallbacks) cb();
}

function getKey() {
  return HIGHLIGHTS_KEY + '_' + currentBookId;
}

// Lista cruda, tombstones incluidos. Los mutadores operan SIEMPRE sobre esta
// (si trabajaran sobre la filtrada, cada guardado purgaría los tombstones).
// El sync y el backup también la necesitan para propagar borrados.
//
// Devuelve una copia RECIÉN parseada en cada llamada, y eso es parte del contrato: los
// mutadores modifican en sitio lo que reciben (tombstone, revive, cambiar color) antes de
// guardarlo, así que dos llamadas no pueden compartir los mismos objetos sin que una
// pise a la otra.
export function getAllRaw() {
  return Storage.get(getKey(), []);
}

// Memo del último parseo, SOLO para lectura (ver leerSoloLectura). Se guarda aparte de
// getAllRaw precisamente para no romperle el contrato de copia privada.
//
// La validez se decide comparando la CADENA cruda, no con una invalidación manual. Es
// deliberado: estas claves las escribe también gente de fuera de este módulo (el merge
// del sync, la recuperación, la migración de esquema), y una caché que dependiera de que
// todos avisen acabaría sirviendo subrayados fantasma tarde o temprano. Comparar la
// cadena no puede quedarse obsoleta —si alguien escribió, la cadena es otra— y aun así se
// ahorra lo caro, que es construir los objetos.
let memo = { key: null, raw: null, parsed: null };

// Lista para LEER: no se puede modificar lo que devuelve ni los objetos de dentro. La
// usan getAll/getByPage, que es el camino caliente —dibujar los subrayados de un PDF pasa
// por aquí en cada cambio de página, y en modo scroll eso es cada vez que cambia la
// página centrada—, y ninguno de sus consumidores escribe: para eso está getAllRaw.
function leerSoloLectura() {
  const key = getKey();
  const raw = Storage.raw(key);
  if (raw === null) return [];
  if (memo.key === key && memo.raw === raw) return memo.parsed;
  const parsed = Storage.get(key, []);
  memo = { key, raw, parsed: Array.isArray(parsed) ? parsed : [] };
  return memo.parsed;
}

// Solo los subrayados vivos: lo que consume la UI y el export. De solo lectura, como
// leerSoloLectura: el array es nuevo, pero los objetos de dentro son los memoizados.
export function getAll() {
  return leerSoloLectura().filter(h => !h.deleted);
}

export function add(cfi, text, color, chapter, note = '') {
  const highlights = getAllRaw();
  const existing = highlights.find(h => h.cfi === cfi);
  const now = Date.now();
  if (existing) {
    // Mismo pasaje: actualiza color y nota en vez de duplicar. Si estaba
    // borrado, re-subrayarlo lo resucita conservando el uid (CFI).
    existing.color = color || existing.color;
    if (note) existing.note = note;
    if (existing.deleted) revive(existing, now);
    existing.updatedAt = now;
    Storage.set(getKey(), highlights);
    if (onChangeCallback) onChangeCallback();
    return true;
  }
  highlights.push({
    uid: cfi,                // identidad global: mismo pasaje → mismo uid en todo dispositivo
    id: cfi,                 // en EPUB el propio CFI es la identidad
    cfi,
    text: text || '',
    color: color || '#ffeb3b',
    chapter: chapter || '',
    note: note || '',
    timestamp: now,
    updatedAt: now
  });
  Storage.set(getKey(), highlights);
  if (onChangeCallback) onChangeCallback();
  return true;
}

// PDF3 · Subrayado de PDF. El ancla es {page, rects}, donde rects son rectángulos en
// coordenadas FRACCIONALES (0..1) de la página, para re-pintarse nítido a cualquier
// escala/HiDPI. No hay CFI. Identidad = id generado.
export function addPdf(page, rects, text, color, chapter, note = '') {
  const highlights = getAllRaw();
  const id = 'pdf-' + page + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
  const now = Date.now();
  highlights.push({
    uid: newUid(),           // en PDF no hay clave natural → UUID
    id,
    page,
    rects: rects || [],
    text: text || '',
    color: color || '#ffeb3b',
    chapter: chapter || `Pág. ${page}`,
    note: note || '',
    timestamp: now,
    updatedAt: now
  });
  Storage.set(getKey(), highlights);
  if (onChangeCallback) onChangeCallback();
  return id;
}

// Subrayados de una página concreta (para pintar el overlay al renderizarla).
export function getByPage(page) {
  return getAll().filter(h => h.page === page);
}

// Borra por identidad genérica (id de PDF o CFI de EPUB). Deja tombstone para
// que el borrado se propague en el sync en vez de resucitar en la unión.
export function removeById(id) {
  const highlights = getAllRaw();
  const h = highlights.find(x => !x.deleted && (x.id ?? x.cfi) === id);
  if (!h) return;
  tombstone(h);
  Storage.set(getKey(), highlights);
  if (onChangeCallback) onChangeCallback();
}

// Un subrayado ya guardado, por identidad genérica (id de PDF o CFI de EPUB).
export function getById(id) {
  return getAll().find(h => (h.id ?? h.cfi) === id);
}

// Edición in situ desde el lector: cambiar color y/o nota de un subrayado existente sin
// pasar por la lista de la sidebar. `note` sí distingue '' (borrar la nota) de undefined
// (no tocarla) — al revés que en add(), donde '' es "no traía nota".
export function update(id, { color, note } = {}) {
  const highlights = getAllRaw();
  const h = highlights.find(x => !x.deleted && (x.id ?? x.cfi) === id);
  if (!h) return false;
  if (color) h.color = color;
  if (note !== undefined) h.note = note;
  h.updatedAt = Date.now();
  Storage.set(getKey(), highlights);
  onChangeCallback();
  return true;
}

// P61 · Subrayados de PDF con ancla de TEXTO (escritos por un agente o copiados de otra
// versión del libro): llegan con `rects: []` y los coloca el lector al abrir el libro
// (pdf-anchor.js). Pendiente = sin rects y sin veredicto; un veredicto «sin colocar» no se
// reintenta, porque el contenido de un libro no cambia sin cambiar su id.
export function isPendingPdf(h) {
  return !!h && !h.deleted && h.page != null && !(h.rects || []).length && !h.unplaced;
}

export function pendingPdf() {
  return getAll().filter(isPendingPdf);
}

// EPUB: pendiente = sin CFI ni página, con texto y sin veredicto. Su `id` provisional no es un
// CFI (`txt-…`); al colocarlo pasa a ser el CFI, como el de un subrayado hecho en el lector. El
// `uid` no cambia: es lo que funde el sync, así que dos dispositivos que lo colocan a la vez
// escriben sobre el mismo subrayado.
export function isPendingEpub(h) {
  return !!h && !h.deleted && h.page == null && !h.cfi && !!h.text && !h.unplaced;
}

export function pendingEpub() {
  return getAll().filter(isPendingEpub);
}

// Un subrayado de EPUB con ancla de TEXTO, como lo deja el MCP (add_highlights, copy_annotations):
// sin CFI, con `id` provisional `txt-…`. Lo coloca placePendingEpubHighlights al abrir el libro.
export function addTextAnchor(text, { color = '#ffeb3b', chapter = '', note = '' } = {}) {
  const highlights = getAllRaw();
  const now = Date.now();
  const id = 'txt-' + newUid();
  highlights.push({ uid: newUid(), id, cfi: null, text: text || '', color, chapter, note, timestamp: now, updatedAt: now });
  Storage.set(getKey(), highlights);
  if (onChangeCallback) onChangeCallback();
  return id;
}

export function placeEpub(id, { cfi }) {
  const highlights = getAllRaw();
  const h = highlights.find(x => !x.deleted && x.id === id);
  if (!h || !cfi) return false;
  const now = Date.now();
  // Si ese pasaje ya estaba subrayado a mano, el pendiente se funde en él: lleva su nota si
  // el otro no tenía, y se borra (tombstone) para no pintar dos veces el mismo CFI.
  const same = highlights.find(x => !x.deleted && x !== h && x.cfi === cfi);
  if (same) {
    if (h.note && !same.note) { same.note = h.note; same.updatedAt = now; }
    tombstone(h, now);
  } else {
    h.cfi = cfi;
    h.id = cfi;
    delete h.unplaced;
    h.updatedAt = now;
  }
  Storage.set(getKey(), highlights);
  if (onChangeCallback) onChangeCallback();
  return true;
}

// Fija los rects (y la página, si el texto apareció en otra) de un pendiente.
export function place(id, { page, rects }) {
  const highlights = getAllRaw();
  const h = highlights.find(x => !x.deleted && x.id === id);
  if (!h || !Array.isArray(rects) || !rects.length) return false;
  h.rects = rects;
  if (page && page !== h.page) { h.page = page; h.chapter = `Pág. ${page}`; }
  delete h.unplaced;
  h.updatedAt = Date.now();
  Storage.set(getKey(), highlights);
  if (onChangeCallback) onChangeCallback();
  return true;
}

// Deja el veredicto de un pasaje que no se pudo colocar: `not_found`, o `ambiguous` con
// las páginas donde aparece (la lista lateral las ofrece para elegir).
export function markUnplaced(id, { reason, pages = [], hrefs = [] }) {
  const highlights = getAllRaw();
  const h = highlights.find(x => !x.deleted && x.id === id);
  if (!h) return false;
  h.unplaced = reason === 'ambiguous'
    ? { reason, pages: pages.slice(0, 20), ...(hrefs.length ? { hrefs: hrefs.slice(0, 20) } : {}) }
    : { reason: 'not_found' };
  h.updatedAt = Date.now();
  Storage.set(getKey(), highlights);
  if (onChangeCallback) onChangeCallback();
  return true;
}

// Deshace un borrado reciente (el "Deshacer" del aviso). `tombstone()` no limpia los
// campos, así que quitarlo devuelve el subrayado entero, con su uid: el sync lo ve como
// una edición posterior al borrado y no lo resucita en el otro dispositivo por error.
export function restoreById(id) {
  const highlights = getAllRaw();
  const h = highlights.find(x => x.deleted && (x.id ?? x.cfi) === id);
  if (!h) return false;
  revive(h);
  Storage.set(getKey(), highlights);
  onChangeCallback();
  return true;
}

export function setNote(cfi, note) {
  const highlights = getAllRaw();
  const h = highlights.find(x => !x.deleted && x.cfi === cfi);
  if (!h) return false;
  h.note = note;
  h.updatedAt = Date.now();
  Storage.set(getKey(), highlights);
  if (onChangeCallback) onChangeCallback();
  return true;
}

export function remove(cfi) {
  const highlights = getAllRaw();
  const h = highlights.find(x => !x.deleted && x.cfi === cfi);
  if (!h) return;
  tombstone(h);
  Storage.set(getKey(), highlights);
  if (onChangeCallback) onChangeCallback();
}

export function getByCfi(cfi) {
  return getAll().find(h => h.cfi === cfi);
}

export function exportJSON(bookTitle) {
  const highlights = getAll();
  if (highlights.length === 0) return null;

  const data = {
    book: bookTitle || 'Sin título',
    bookId: currentBookId,
    exportedAt: new Date().toISOString(),
    count: highlights.length,
    highlights: highlights.map(h => ({
      text: h.text,
      color: h.color,
      note: h.note || null,
      chapter: h.chapter || null,
      page: h.page || null,
      cfi: h.cfi || null,
      timestamp: h.timestamp
    }))
  };

  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  const safeTitle = (bookTitle || 'book').replace(/[^a-zA-Z0-9]/g, '_').substring(0, 50);
  const date = new Date().toISOString().split('T')[0];
  a.href = url;
  a.download = `bookreader-highlights-${safeTitle}-${date}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return data;
}
