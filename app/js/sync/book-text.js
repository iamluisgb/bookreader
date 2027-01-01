// MCP · El texto de los libros en el sync de BookReader, para que un agente pueda leerlo
// (get_toc, read_chapter, search_book en el MCP del Worker).
//
// El servidor no tiene los libros en claro, y abrir un EPUB allí no cabe en el tiempo de CPU de
// un Worker. Pero la app ya trocea cada libro en pasajes con su ancla `[[aN]]` (ai/segment.js:
// lo usan el agente, la búsqueda y el estudio) y lo guarda en IndexedDB. Ese texto, tal cual,
// se sube cifrado a `bookreader/text/<bookId>…` en el formato de book-text-build.js (índice,
// trozos y búsqueda). Con las anclas, lo que un agente cree (tarjetas, mapas) puede citar el
// pasaje como lo hace la app.
//
// Solo se sube si hay un agente que pueda leerlo (bookreader-auth · bookTextWanted) y con el
// sync de BookReader activo. Cuando deja de haberlo, el texto y el índice de TODOS los libros se van
// del servidor (BR-53, `withoutAgents`), y vuelven a subirse si se crea otro.
// El motor de sync no lo baja nunca (solo mira books/): es un fichero para agentes, no para
// dispositivos.
//
// IA10 F1 · Todos los libros, no solo los abiertos: `fill` trocea en segundo plano cada libro
// (ai/segment-file.js), de uno en uno, en reposo y nunca con el lector abierto. Si el fichero no
// está en este equipo pero sí en el sync, lo baja solo para trocearlo y no lo guarda
// (blobs.js · fetchForText): el texto no depende de qué equipo tenga qué libros. Un libro recién
// importado no espera al siguiente sync (`bookAdded`). Qué está subido lo dice el servidor (los
// índices `text/<id>.json` y su versión), no el localStorage de cada equipo: así dos equipos no
// trocean el mismo libro.
// `coverage` lo cuenta para Ajustes → Datos → Agentes.

import * as Provider from './provider.js';
import * as BRAuth from './bookreader-auth.js';
import * as Storage from '../storage.js';
import { BASE } from './layout.js';
import { buildTextFiles, TEXT_FORMAT } from './book-text-build.js';

const STATE_KEY = 'sync_text_state';   // { [bookId]: huella del texto ya subido } (solo local)
const REMOTE_KEY = 'sync_text_remote'; // { [bookId]: { etag, v, segVersion } } índices remotos ya leídos
const FAILED_KEY = 'sync_text_failed'; // { [bookId]: { seg, why } } no dio texto con esta SEG_VERSION
let running = null;
let again = false;                     // llegó un libro nuevo con la cola en marcha: otra pasada al acabar
let removed = false;                   // se borró un libro después de que la cola mirara la biblioteca
let leftovers = false;                 // puede haber en el servidor algo que el último listado no vio
let quotaFull = false;
const uploading = new Map();           // bookId → Promise: el evento y la cola no suben dos veces
const unfetchable = new Set();         // libros cuyo fichero no se pudo bajar del sync (en esta sesión)

export const pathOf = (bookId) => BASE + 'text/' + bookId + '.json';

const bookOf = (path) => path.slice((BASE + 'text/').length).replace(/(\.json|\/.*)$/, '');

async function digest(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Con el sync de BookReader y permiso para escribir en él: basta para limpiar.
function canClean() {
  return Provider.activeId() === 'bookreader' && BRAuth.isConnected() && !BRAuth.readOnlyInfo();
}
// Y además hay un agente que puede leer el texto: entonces también se sube.
function enabled() {
  return Provider.activeId() === 'bookreader' && BRAuth.isConnected() && BRAuth.bookTextWanted();
}

// Los capítulos del índice (no las secciones `##` internas): dónde empieza cada uno, por ancla.
// Las anclas `aN` van en orden de lectura y cada una sabe su capítulo (segment.js).
export function chaptersOf(entries) {
  const out = [];
  const sorted = (entries || []).slice().sort((x, y) => Number(x[0].slice(1)) - Number(y[0].slice(1)));
  for (const [id, a] of sorted) {
    const title = (a && a.chapter) || '';
    if (!out.length || out[out.length - 1].title !== title) out.push({ title, from: id });
  }
  return out;
}

// Escribe `content` en `path` pase lo que pase en remoto: el texto de un libro es el mismo en
// todos los dispositivos, así que pisar lo que subió otro no pierde nada.
async function put(path, content) {
  const cur = await Provider.exists(path);
  try {
    await Provider.write(path, content, { ifMatch: cur ? cur.etag : undefined });
  } catch (e) {
    if (e.code !== 412) throw e;
  }
}

// Sube el texto de un libro si cambió desde la última vez. Devuelve true si subió algo.
export function upload(bookId) {
  if (uploading.has(bookId)) return uploading.get(bookId);
  const job = uploadNow(bookId).finally(() => uploading.delete(bookId));
  uploading.set(bookId, job);
  return job;
}

async function uploadNow(bookId) {
  if (!enabled()) return false;
  const DB = await import('../ai/db.js');
  const [text, meta, anch] = await Promise.all([DB.get('bookText', bookId), DB.get('books', bookId), DB.get('anchors', bookId)]);
  if (!text || !text.annotatedText || text.segVersion !== DB.SEG_VERSION) return false;
  const state = Storage.get(STATE_KEY, {}) || {};
  const sum = await digest(TEXT_FORMAT + ':' + text.segVersion + ':' + text.annotatedText);
  if (state[bookId] === sum) return false;
  // Borrado mientras se troceaba: subirlo ahora lo devolvería al servidor.
  if ((await (await import('../library/store.js')).getRaw(bookId))?.deleted) return false;
  const files = buildTextFiles(text.annotatedText, chaptersOf(anch && anch.entries), {
    bookId, title: (meta && meta.title) || null, segVersion: text.segVersion,
  });
  const dir = BASE + 'text/' + bookId + '/';
  leftovers = true;
  // Trozos y búsqueda primero; el índice al final, cuando ya existe todo lo que nombra.
  for (const [n, part] of files.parts.entries()) await put(dir + 'p' + n + '.txt', part);
  await put(dir + 'search.txt', files.search);
  const old = await Provider.exists(pathOf(bookId)) ? await Provider.read(pathOf(bookId)).catch(() => null) : null;
  await put(pathOf(bookId), JSON.stringify(files.toc));
  // Si antes había más trozos (otra segmentación), los que sobran se borran.
  const before = old ? (JSON.parse(old.content).parts || 0) : 0;
  for (let n = files.parts.length; n < before; n++) await Provider.remove(dir + 'p' + n + '.txt').catch(() => {});
  Storage.set(STATE_KEY, { ...(Storage.get(STATE_KEY, {}) || {}), [bookId]: sum });
  return true;
}

// Qué libros tienen texto en el servidor, y con qué versión. Lista los nombres (D1, sin tocar
// R2) y solo lee los índices que cambiaron desde la última vez (por etag). `files`: el listado,
// si quien llama ya lo tiene.
async function remoteTexts(files = null) {
  const dir = BASE + 'text/';
  files ||= await Provider.list(dir);
  const cache = Storage.get(REMOTE_KEY, {}) || {};
  const next = {};
  for (const f of files) {
    const m = /^([^/]+)\.json$/.exec(f.path.slice(dir.length));
    if (!m) continue;
    let r = cache[m[1]];
    if (!r || r.etag !== f.etag) {
      try {
        const toc = JSON.parse((await Provider.read(f.path)).content);
        r = { etag: f.etag, v: toc.v, segVersion: toc.segVersion };
      } catch { continue; }
    }
    next[m[1]] = r;
  }
  Storage.set(REMOTE_KEY, next);
  return next;
}

const fresh = (r, segVersion) => !!r && r.v === TEXT_FORMAT && r.segVersion === segVersion;

function markFailed(bookId, seg, why) {
  Storage.set(FAILED_KEY, { ...(Storage.get(FAILED_KEY, {}) || {}), [bookId]: { seg, why } });
}

function forget(bookId) {
  const state = Storage.get(STATE_KEY, {}) || {};
  if (!(bookId in state)) return;
  delete state[bookId];
  Storage.set(STATE_KEY, state);
}

const progress = () => window.dispatchEvent(new CustomEvent('bookreader:book-text-progress'));

// Espera a un momento tranquilo: nunca con un libro abierto (trocear compite con el lector por
// la CPU y la memoria) y, si el navegador lo sabe, cuando esté ocioso.
function idle() {
  return new Promise((resolve) => {
    const go = () => {
      if (window.requestIdleCallback) window.requestIdleCallback(() => resolve(), { timeout: 5000 });
      else setTimeout(resolve, 200);
    };
    const body = document.body;
    if (!body.classList.contains('reading')) { go(); return; }
    const watch = new MutationObserver(() => {
      if (body.classList.contains('reading')) return;
      watch.disconnect();
      go();
    });
    watch.observe(body, { attributes: true, attributeFilter: ['class'] });
  });
}

// Lo que ocupa en el servidor el texto de un libro: los trozos más la búsqueda, casi dos veces el
// texto, y algo de cifrado. Basta para no empezar una subida que no cabe.
const estimate = (annotatedText) => Math.ceil(annotatedText.length * 2.2);

// Su fichero se puede bajar del sync para trocearlo (y no falló ya en esta sesión).
const inSync = (b, Blobs) => !unfetchable.has(b.id) && !!(b.blob && b.blob.path) && Blobs.canTransfer();

// Trocea y sube, de uno en uno, cada libro de la biblioteca sin texto actual en el servidor.
// Se para si se apaga el permiso, si no cabe (avisa en Ajustes, no bloquea nada) o ante un error
// de red: el siguiente sync bien acabado lo retoma donde quedó.
//
// Sin ningún agente que lea el texto no se sube nada, y lo que haya en el servidor se quita. Si el
// último se retira con la cola en marcha, se para y acaba igual.
export function backfill() {
  if (!enabled() && !canClean()) return Promise.resolve(0);
  if (running) return running;
  running = (async () => {
    const n = enabled() ? await uploadAll() : 0;
    if (!enabled() && canClean()) await withoutAgents();
    return n;
  })().finally(() => {
    running = null;
    progress();
    // Quien esperaba esta pasada espera también la siguiente: al acabar, todo lo pedido está hecho.
    if (again || removed) { again = removed = false; return backfill(); }
  });
  return running;
}

async function uploadAll() {
  leftovers = true;
  const [DB, Store, SegmentFile, Blobs] = await Promise.all([
    import('../ai/db.js'), import('../library/store.js'), import('../ai/segment-file.js'), import('./blobs.js'),
  ]);
  quotaFull = false;
  const remote = await remoteTexts();
  if (!enabled()) return 0;   // el listado acaba de decir que ya no hay ninguno
  const failed = Storage.get(FAILED_KEY, {}) || {};
  let room = Infinity;
  try {
    const st = await BRAuth.status();
    room = st.quota.data - st.used.data - st.used.versions;
  } catch { /* sin estado, el servidor dirá 'quota' si no cabe */ }
  let n = 0;
  for (const b of await Store.getAllBooks()) {
    if (!enabled()) break;
    // Se borró un libro: su texto no espera a que acabe la cola (con muchos libros por trocear
    // son minutos). Se quita ya, y otra pasada sigue con los que faltan.
    if (removed) { again = true; break; }
    if (fresh(remote[b.id], DB.SEG_VERSION) || failed[b.id]?.seg === DB.SEG_VERSION) continue;
    const local = await DB.get('bookText', b.id);
    const ready = !!local && local.segVersion === DB.SEG_VERSION;
    const here = Store.hasFile(b);
    if (!ready && !here && !inSync(b, Blobs)) continue;
    forget(b.id);   // el servidor no lo tiene: lo que diga este equipo ya no vale
    if (!ready) {
      await idle();
      // El fichero bajado no se guarda: solo hace falta para trocearlo, y muere con este bloque.
      let file = null;
      if (!here) {
        try { file = await Blobs.fetchForText(b); } catch (e) { console.warn('book-text:', e.message); break; }
        if (!file) { unfetchable.add(b.id); progress(); continue; }
      }
      const ok = await SegmentFile.ensureSegmented(b.id, null, { file });
      if (!ok) { markFailed(b.id, DB.SEG_VERSION, 'parse'); progress(); continue; }
    }
    const text = ready ? local : await DB.get('bookText', b.id);
    if (!text || !text.annotatedText || !text.annotatedText.trim()) { markFailed(b.id, DB.SEG_VERSION, 'empty'); progress(); continue; }
    const size = estimate(text.annotatedText);
    if (size > room) { quotaFull = true; break; }
    try {
      if (await upload(b.id)) { n++; room -= size; }
    } catch (e) {
      if (Provider.isQuotaError(e)) quotaFull = true;
      else console.warn('book-text:', e.message);
      break;
    }
    progress();
  }
  if (enabled()) {
    try { n += await refreshIndex(DB, Store); } catch (e) {
      if (Provider.isQuotaError(e)) quotaFull = true;
      else console.warn('library-index:', e.message);
    }
  }
  return n;
}

// Un libro recién importado: su texto se prepara ya, no al siguiente sync. Si la cola está en
// marcha (con la lista de libros ya leída), da otra pasada al terminar. El libro nuevo es el más
// reciente, así que va el primero; con el lector abierto, la cola espera a que se cierre.
export function bookAdded() {
  if (!enabled()) return;
  if (running) again = true;
  else backfill();
}

// Un libro borrado (aquí, en otro equipo o por un agente). La cola en marcha ya leyó la lista de
// libros y no lo vería: da otra pasada al terminar. Parada no hace falta nada: el borrado
// provoca un sync, y su final arranca la cola.
export function bookDeleted() {
  if (running) removed = true;
}

// Se creó o se retiró un agente en este equipo. Con la cola en marcha, otra pasada al acabar: lo que
// ya miró (qué hay en el servidor, si se sube o no) puede haber cambiado.
function agentsChanged() {
  leftovers = true;
  if (running) again = true;
  else backfill();
}

// Sin ningún agente que lea el texto: fuera todo el texto y el índice, también los de los libros que
// siguen en la biblioteca (BR-53). Qué hay y si queda algún agente lo dice el listado que acaba de
// pedir el sync, así que sin nada que quitar no se pregunta nada. Solo vale un «no» explícito del
// servidor: sin red, con la sesión caducada o si no lo dice, no se borra. Y al borrar, el Worker lo
// vuelve a comprobar.
async function withoutAgents() {
  removed = false;
  try {
    // Lo que este equipo esté subiendo acaba (o lo rechaza el Worker) antes de mirar.
    await Promise.allSettled([...uploading.values()]);
    const last = Provider.agentText().wanted;
    if (leftovers || last === undefined || last === true) await Provider.list(BASE);
    const { wanted, paths } = Provider.agentText();
    if (wanted === null) { leftovers = false; await cleanOnly(); return; }
    // Hay uno nuevo: toca subir, no borrar.
    if (wanted || (paths.length && !(await Provider.dropAgentText()))) { again = true; return; }
    leftovers = false;
    if (!paths.length) return;
    Storage.remove(STATE_KEY);
    Storage.remove(REMOTE_KEY);
  } catch (e) { console.warn('book-text:', e.message); }   // el siguiente sync lo repite
}

// Con un Worker anterior, que no dice si queda algún agente: solo se quita lo de los libros borrados
// (BR-52). Con los mismos borrados que la última vez que quedó limpio, no se pide nada.
let cleaned = '';
async function cleanOnly() {
  removed = false;
  const [Store, LibIndex] = await Promise.all([import('../library/store.js'), import('./library-index.js')]);
  const gone = (await Store.getAllRecords()).filter(r => r.deleted);
  const now = gone.map(r => r.id + ':' + (r.deletedAt || 0)).sort().join();
  if (now === cleaned) return;
  try {
    const { deleted, stillGone, files, index } = await dropDeleted(Store, gone);
    const indexer = await LibIndex.forApp();
    if (indexer) await indexer.refresh({ books: [], remote: {}, deleted, files: index, gone: stillGone });
    if (!files.some(f => deleted.has(bookOf(f.path)))) cleaned = now;
  } catch (e) { console.warn('book-text:', e.message); }   // sin red: el siguiente sync lo repite
}

// El texto de los libros borrados, fuera del servidor.
async function dropDeleted(Store, records) {
  const deleted = new Set(records.filter(r => r.deleted).map(r => r.id));
  const stillGone = async (id) => !!(await Store.getRaw(id))?.deleted;
  // Una subida que empezó antes del borrado acaba primero; si no, dejaría el texto detrás.
  await Promise.allSettled([...uploading.values()]);
  return { deleted, stillGone, ...await removeTexts(deleted, stillGone) };
}

// IA10 F2 · Tras el texto, el índice de la biblioteca (library-index.js): los libros con texto
// al día que aún no están indexados, y fuera los borrados (su índice y su texto). Con el espacio
// lleno no se indexa nada nuevo, pero los borrados se van igual: es justo lo que hace sitio.
async function refreshIndex(DB, Store) {
  const indexer = await (await import('./library-index.js')).forApp();
  if (!indexer) return 0;
  removed = false;   // lo borrado hasta aquí sale en esta lectura; lo de después pide otra pasada
  const records = await Store.getAllRecords();
  const { deleted, stillGone, files, index } = await dropDeleted(Store, records);
  const remote = await remoteTexts(files);
  const current = Object.fromEntries(Object.entries(remote).filter(([, r]) => fresh(r, DB.SEG_VERSION)));
  const books = quotaFull ? [] : records.filter(r => !r.deleted);
  const n = await indexer.refresh({
    books, remote: current, deleted, files: index, gone: stillGone, stop: () => !enabled() || removed,
    between: async () => { await idle(); progress(); },
  });
  progress();
  return n;
}

// Los libros borrados de la biblioteca: su texto se va del servidor. Mira todos los ficheros, no
// solo los índices: una subida o un borrado a medias dejan trozos sin índice. `gone(id)` confirma
// justo antes que sigue borrado (se pudo deshacer entre medias). Devuelve los ficheros de texto que
// quedan y, del mismo listado, los del índice.
async function removeTexts(deleted, gone) {
  const byBook = new Map();
  const all = await Provider.list(BASE);
  for (const f of all) {
    if (!f.path.startsWith(BASE + 'text/')) continue;
    const id = bookOf(f.path);
    byBook.set(id, [...(byBook.get(id) || []), f]);
  }
  for (const [id, files] of byBook) {
    if (!deleted.has(id) || !(await gone(id))) continue;
    forget(id);
    // El índice, el primero: sin él, el agente ya no ve el libro y, si se deshace el borrado, se
    // vuelve a subir entero. Si algo falla, lo que quede lo quita la pasada siguiente.
    files.sort((x, y) => y.path.endsWith('.json') - x.path.endsWith('.json'));
    try {
      for (const f of files) await Provider.remove(f.path);
      byBook.delete(id);
    } catch (e) { console.warn('book-text:', e.message); }
  }
  return { files: [...byBook.values()].flat(), index: all.filter(f => f.path.startsWith(BASE + 'index/')) };
}

// Para Ajustes → Datos → Agentes: cuántos libros puede leer un agente y por qué faltan los demás.
// `why`: 'pending' (en cola), 'file' (el fichero no está ni en este equipo ni en el sync), 'parse' (no se pudo
// abrir) o 'empty' (no tiene texto: un PDF escaneado, por ejemplo).
export async function coverage() {
  const [DB, Store, Blobs] = await Promise.all([import('../ai/db.js'), import('../library/store.js'), import('./blobs.js')]);
  const [books, remote] = await Promise.all([Store.getAllBooks(), remoteTexts()]);
  const failed = Storage.get(FAILED_KEY, {}) || {};
  const missing = [];
  let ok = 0;
  for (const b of books) {
    if (fresh(remote[b.id], DB.SEG_VERSION)) { ok++; continue; }
    const f = failed[b.id]?.seg === DB.SEG_VERSION ? failed[b.id].why : null;
    const local = !f && await DB.get('bookText', b.id);
    const why = f || (Store.hasFile(b) || inSync(b, Blobs) || (local && local.segVersion === DB.SEG_VERSION) ? 'pending' : 'file');
    missing.push({ id: b.id, title: b.title || '', why });
  }
  let indexed = 0;
  try {
    const indexer = await (await import('./library-index.js')).forApp();
    if (indexer) {
      const m = await indexer.manifest();
      indexed = books.filter(b => remote[b.id] && m.books[b.id]?.toc === remote[b.id].etag).length;
    }
  } catch { /* sin índice todavía */ }
  return { total: books.length, ok, indexed, missing, quotaFull, running: !!running };
}

export function start() {
  // Hasta la v311, el equipo que creaba un agente lo apuntaba aquí y no lo borraba nunca: seguía
  // subiendo texto sin que quedara ninguno.
  Storage.remove('sync_book_text');
  window.addEventListener('bookreader:segmented', (e) => { upload(e.detail.bookId).catch(err => console.warn('book-text:', err.message)); });
  window.addEventListener('bookreader:agents-changed', () => { agentsChanged(); });
  window.addEventListener('bookreader:book-imported', () => { bookAdded(); });
  window.addEventListener('bookreader:book-deleted', () => { bookDeleted(); });
  // Tras cada ciclo de sync bien acabado (y con él, un token que dice si algún agente lo quiere).
  window.addEventListener('bookreader:sync-status', (e) => { if (e.detail === 'ok') backfill(); });
}
