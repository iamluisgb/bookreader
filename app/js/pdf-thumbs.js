// pdf-thumbs.js — Miniaturas de página de un PDF, guardadas en el dispositivo.
//
// En scroll continuo, un tirón rápido deja atrás al rasterizado: cada página nueva cuesta
// 50-350 ms y no hay forma de pintar más deprisa (el coste es decodificar). Medido con el
// lector a 6.000 px/s en un móvil simulado: el 75-82 % de los fotogramas enseñaba alguna
// página en BLANCO. Lo que sí se puede es tener algo que enseñar: una miniatura borrosa de
// cada página, hecha en ratos muertos y guardada aquí, para que el tirón vaya sobre páginas
// reconocibles y la buena llegue encima cuando el usuario para.
//
// Datos derivados y baratos de rehacer: base propia (como `bookreader_reading`), sin
// migraciones en `bookreader_ai`, y NO viajan en el sync. La clave es el id canónico del
// libro (SHA-256 del fichero), así que una miniatura solo puede pertenecer a ese fichero.

const DB_NAME = 'bookreader_pdf_thumbs';
const DB_VERSION = 1;
const STORE = 'thumbs';

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('sin IndexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => {
    dbPromise = null;
  }); // un fallo no envenena el siguiente intento
  return dbPromise;
}

const keyOf = (bookId, n) => `${bookId}:${n}`;
// Todas las claves de un libro: `<id>:` seguido de cualquier cosa.
const rangeOf = (bookId) => IDBKeyRange.bound(`${bookId}:`, `${bookId}:\uffff`);

/** Miniaturas guardadas de un libro → Map<nº de página, dataURL>. Vacío si no hay o falla. */
export async function load(bookId) {
  const out = new Map();
  if (!bookId) return out;
  try {
    const db = await open();
    const rows = await new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll(rangeOf(bookId));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    for (const r of rows) if (r && r.n && r.url) out.set(r.n, r.url);
  } catch (e) {
    console.warn('miniaturas PDF (leer):', e);
  }
  return out;
}

// Escrituras agrupadas: el generador produce una por página y abrir una transacción por
// cada una es trabajo de más. Se vuelcan juntas al cabo de un momento.
let pending = [];
let flushTimer = 0;
const FLUSH_MS = 1500;

export function save(bookId, n, url) {
  if (!bookId || !n || !url) return;
  pending.push({ key: keyOf(bookId, n), bookId, n, url });
  if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
}

export async function flush() {
  clearTimeout(flushTimer);
  flushTimer = 0;
  const batch = pending;
  pending = [];
  if (!batch.length) return;
  try {
    const db = await open();
    await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      const s = t.objectStore(STORE);
      for (const row of batch) s.put(row);
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } catch (e) {
    // Sin sitio o sin IndexedDB: se pierden las miniaturas de esta tanda, nada más.
    console.warn('miniaturas PDF (guardar):', e);
  }
}

/** Borra las miniaturas de un libro (al quitarlo del dispositivo). */
export async function forget(bookId) {
  if (!bookId) return;
  pending = pending.filter((r) => r.bookId !== bookId);
  try {
    const db = await open();
    await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      t.objectStore(STORE).delete(rangeOf(bookId));
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  } catch (e) {
    console.warn('miniaturas PDF (borrar):', e);
  }
}
