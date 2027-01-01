// sources/drive.mjs — F2: la fuente es el layout de sync en el proveedor
// (app/js/sync/layout.js):
//
//   <base>manifest.json      índice { schemaVersion, books: { id: { file, title, updatedAt } } }
//   <base>library.json       catálogo real { schemaVersion, books: { id: {...deleted, shelfIds,
//                            status, title} }, shelves: {...} }  ← manda para QUÉ libros hay
//   <base>settings.json      ajustes globales + plantillas propias + `reading_days`
//   <base>books/<id>.json    local (subrayados, marcadores, posición), convos, mensajes,
//                            notas, ratings, artefactos y mazos
//
// El proveedor es una interfaz, no un detalle: `{ read(path) -> { content } | null }`. La
// implementación de verdad es Google Drive (appDataFolder, el mismo sitio donde escribe la
// app); las pruebas usan proveedores simulados en memoria o una carpeta con el layout real
// (ver providers/). Así la fuente de Drive se prueba sin credenciales.
//
// DOS COSAS QUE NO SE HACEN AQUÍ:
//
//  1. `device_id` NO sale nunca. A diferencia del backup, el layout SÍ lleva el identificador
//     de cada equipo: `settings.reading_days[k]` es `{ key: '<día>|<deviceId>', day, deviceId }`.
//     `reading_stats` suma esos registros y tira `key`/`deviceId` (ver redact.mjs). Un
//     `reading_stats` que devolviera los registros crudos publicaría el identificador de
//     cada dispositivo del lector — justo lo que P28 prohíbe.
//  2. El nombre del fichero de un libro viene del manifest, que es un dato remoto. Se valida
//     contra un patrón estricto antes de leer: un manifest manipulado no puede convertir al
//     MCP en un lector de rutas arbitrarias (`../../`), ni con proveedor de disco.

import { SourceError, UnknownBookError } from '../errors.mjs';
import { scrub, sanitizeReadingDay } from '../redact.mjs';
import {
  liveItems,
  summarizeBook,
  normalizeHighlight,
  normalizeNote,
  byTitleThenId,
} from '../model.mjs';

export const DEFAULT_BASE = 'bookreader/';
// `books/<id>.json` y nada más: sin barras extra, sin `..`, sin rutas absolutas.
const SAFE_BOOK_FILE = /^books\/[A-Za-z0-9._-]+\.json$/;
const INDEX_FILE = /^index\/(b[a-z0-9]+\/\d{1,2}\.txt|d\/[a-z0-9]+\.txt)$/;

/** ¿La ruta de un libro que viene del manifest es de fiar? */
export function isSafeBookFile(file) {
  return typeof file === 'string' && SAFE_BOOK_FILE.test(file);
}

/**
 * Fuente F2 sobre un proveedor con el layout de sync.
 *
 * `kind` nombra el sitio del layout en resultados y mensajes: 'drive' (Drive o una carpeta) o
 * 'bookreader' (el sync de BookReader, MON4). El layout y la lectura son los mismos.
 *
 * @param {{ provider: { read(path: string): Promise<{ content: string }|null> },
 *           base?: string, cacheMs?: number, now?: () => number, kind?: string }} opts
 */
export function createDriveSource({ provider, base = DEFAULT_BASE, cacheMs = 15000, now = Date.now, kind = 'drive' }) {
  /**
   * @typedef {{ at: number, manifest: any, library: any, entries: Map<string, any>, settings: any }} Load
   * @type {Load|null}
   */
  let cache = null;
  /** @type {Promise<Load>|null} */
  let loading = null;

  // El manifest y el catálogo. Que falle el catálogo no tumba nada: es opcional (ver load).
  async function headFiles() {
    const paths = [base + 'manifest.json', base + 'library.json'];
    if (typeof provider.readMany === 'function') {
      // En lote, un catálogo ilegible tumbaría también el manifest: entonces, de uno en uno.
      try { return await readAll(paths); } catch (e) { if (e && e.capacity) throw e; }
    }
    return [await provider.read(paths[0]), await provider.read(paths[1]).catch(() => null)];
  }

  const fresh = () => Boolean(cache && cacheMs > 0 && now() - cache.at < cacheMs);

  const readJson = async (path) => parseJson(path, await provider.read(path));

  function parseJson(path, res) {
    if (!res) return null;
    try {
      return scrub(JSON.parse(res.content));
    } catch (e) {
      throw new SourceError('«' + path + '» no es JSON válido: ' + e.message);
    }
  }

  // Varios ficheros, en el orden pedido. Con `provider.readMany` (el sync de BookReader) es UNA
  // consulta y una reserva de cuota para todos; fichero a fichero, cada uno paga las suyas, y son
  // las idas y vueltas lo que se come los 10 ms de CPU del Worker.
  async function readAll(paths) {
    if (typeof provider.readMany !== 'function') return Promise.all(paths.map((p) => provider.read(p)));
    const got = await provider.readMany(paths);
    return paths.map((p) => got.get(p) || null);
  }

  /**
   * Carga (o reutiliza) el manifest y lo que cuelga de él. El TTL es del CONJUNTO, no de cada
   * fichero: una recarga invalida todo y así los libros no pueden quedar de dos épocas
   * distintas. Mientras una carga está en vuelo, las llamadas que entren se cuelgan de ella en
   * vez de repetir lecturas (dentro de una misma tool, sin TTL, el manifest se leía una vez por
   * libro — que es justo el gasto que el TTL pretendía ahorrar).
   *
   * @returns {Promise<Load>}
   */
  async function load(files = null) {
    if (fresh()) return cache;
    if (!loading) {
      loading = (async () => {
        const [man, lib] = files || await headFiles();
        const raw = parseJson(base + 'manifest.json', man);
        if (!raw || typeof raw !== 'object' || !raw.books || typeof raw.books !== 'object') {
          throw new SourceError(
            'No hay un manifest.json utilizable en «' + base + '»: ¿sync activado alguna vez?',
          );
        }
        // El catálogo manda para QUÉ libros hay (incluye `deleted`). Es OPCIONAL: si falta o no
        // se puede leer (layout viejo, raíz que no es carpeta), se cae al manifest sin más.
        let library;
        try {
          library = parseJson(base + 'library.json', lib);
        } catch {
          library = null;
        }
        const hasLibrary = library && typeof library.books === 'object' && library.books !== null;
        return { at: now(), manifest: raw, library: hasLibrary ? library : null, entries: new Map(), settings: null };
      })();
      loading.then(
        (c) => {
          cache = c;
          loading = null;
        },
        () => {
          loading = null;
        },
      );
    }
    return loading;
  }

  /**
   * La cabecera de un libro del load (sin su fichero) y la ruta de ese fichero, o null si el id
   * no es de la biblioteca. Con `library.json`, él manda: es el catálogo, y trae los
   * tombstones. Un id que no está —o está borrado— NO es de la biblioteca, aunque su fichero de
   * datos siga en el manifest: es el caso que metía libros fantasma (y borrados) en `list_books`.
   */
  function headOf(c, id) {
    const info = c.manifest.books[id];
    const libBook = c.library ? c.library.books[id] : null;
    if (c.library) {
      if (!libBook || libBook.deleted) return null;
    } else if (!info) {
      return null;
    }
    const file = (info && info.file) || 'books/' + id + '.json';
    const entry = {
      id,
      title: (libBook && libBook.title) || (info && info.title) || null,
      status: (libBook && libBook.status) || null,
      shelfIds: (libBook && libBook.shelfIds) || [],
      highlights: [],
      bookmarks: [],
      notes: [],
      convos: [],
      decks: [],
      artifacts: [],
      attempts: [],
      lastPositionAt: null,
      meta: null,
    };
    return { entry, file, libBook, info };
  }

  /** Rellena la cabecera con el contenido de su fichero (ya parseado; null si falta). */
  function fill(c, head, path, raw) {
    const { entry, libBook, info } = head;
    if (!raw) {
      entry.error = 'falta ' + path;
      c.entries.set(entry.id, entry);
      return entry;
    }
    const id = entry.id;
    const local = raw.local || {};
    entry.title = (libBook && libBook.title) || (info && info.title) || (raw.meta && raw.meta.title) || null;
    entry.highlights = local['highlights_' + id];
    entry.bookmarks = local['bookmarks_' + id];
    entry.notes = raw.notes;
    entry.convos = raw.convos;
    entry.decks = raw.decks;
    entry.artifacts = raw.artifacts;
    entry.attempts = Array.isArray(raw.attempts) ? raw.attempts : [];
    entry.lastPositionAt = Number(local['lastPositionAt_' + id]) || null;
    entry.meta = raw.meta || null;
    c.entries.set(id, entry);
    return entry;
  }

  /** Un libro del load dado: así una tool paga UNA lectura de manifest aunque recorra 40 libros. */
  async function entryFrom(c, id) {
    const cached = c.entries.get(id);
    if (cached) return cached;
    const head = headOf(c, id);
    if (!head) return null;
    if (!isSafeBookFile(head.file)) {
      // Ruta que no cumple el patrón del layout: no se lee y se dice por qué en list_books.
      head.entry.error = 'manifest: ruta de libro no permitida (' + String(head.file) + ')';
      c.entries.set(id, head.entry);
      return head.entry;
    }
    const path = base + head.file;
    return fill(c, head, path, await readJson(path));
  }

  /**
   * Carga de golpe los libros que falten de `ids`. Recorrer la biblioteca libro a libro
   * (list_books, list_decks, next_cards) costaba una ida y vuelta por libro EN SERIE: con 90
   * libros, 12-13 s en producción. Con `provider.readMany` (el sync de BookReader) es una
   * consulta y lecturas en paralelo; sin él, lecturas sueltas con concurrencia acotada.
   */
  async function prefetch(c, ids) {
    const todo = [];
    for (const id of ids) {
      if (c.entries.has(id)) continue;
      const head = headOf(c, id);
      if (!head) continue;
      if (!isSafeBookFile(head.file)) {
        await entryFrom(c, id);
        continue;
      }
      todo.push({ head, path: base + head.file });
    }
    if (!todo.length) return;
    const parse = (path, content) => {
      if (content === null || content === undefined) return null;
      try {
        return scrub(JSON.parse(content));
      } catch (e) {
        throw new SourceError('«' + path + '» no es JSON válido: ' + e.message);
      }
    };
    if (typeof provider.readMany === 'function') {
      const got = await provider.readMany(todo.map((t) => t.path));
      for (const t of todo) fill(c, t.head, t.path, parse(t.path, got.get(t.path)?.content));
      return;
    }
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const t = todo[next++];
        const res = await provider.read(t.path);
        fill(c, t.head, t.path, parse(t.path, res && res.content));
      }
    };
    await Promise.all(Array.from({ length: Math.min(8, todo.length) }, worker));
  }

  function project(entry) {
    const title = entry.title || (entry.meta && entry.meta.title) || null;
    const convoById = new Map(liveItems(entry.convos).map((c) => [c.id, c]));
    return {
      book: { id: entry.id, title },
      highlights: liveItems(entry.highlights).map((h) =>
        normalizeHighlight(h, { bookId: entry.id, bookTitle: title }),
      ),
      notes: liveItems(entry.notes).map((n) =>
        normalizeNote(n, { bookId: entry.id, bookTitle: title, convo: convoById.get(n.convoId) }),
      ),
    };
  }

  return {
    kind,
    // El registro de lectura viaja en settings.json (P25 F3): aquí SÍ hay estadísticas.
    hasReadingStats: true,
    // El layout lleva mazos y artefactos del Studio en cada books/<id>.json (el backup no).
    hasAgentData: true,
    // Y el registro de intentos de P42 (store `attempts`, solo se añade, nunca se edita).
    hasAttempts: true,
    describe() {
      return kind + ':' + base;
    },
    /** Comprueba que hay manifest utilizable (una lectura) para fallar al arrancar, no al usar. */
    async ping() {
      await load();
      return { kind, detail: base };
    },
    /**
     * Resumen de todos los libros. Cuesta una lectura por libro: los contadores no están en
     * el manifest, y el manifest es un índice, no un duplicado de los datos (es justo lo que
     * hace que el layout no se desincronice). Con TTL, el coste se paga una vez por ventana.
     */
    async listBooks() {
      const c = await load();
      // Con catálogo, la lista sale de él (vivos); sin él, del manifest (layout viejo).
      const ids = c.library ? Object.keys(c.library.books) : Object.keys(c.manifest.books);
      await prefetch(c, ids);
      const out = [];
      for (const id of ids) {
        const entry = await entryFrom(c, id);
        if (!entry) continue;
        const summary = summarizeBook(entry);
        // Lo que ya está en el catálogo, sin lecturas de más: autor, estado, estanterías, y el
        // fichero (formato, bytes y si está en el sync para que otro dispositivo lo baje).
        const lb = c.library && c.library.books[id];
        if (lb) {
          Object.assign(summary, {
            author: lb.author || null, status: lb.status || 'unread', progress: lb.progress || 0, shelfIds: lb.shelfIds || [],
            format: lb.format || null, size: lb.size || null, fileInSync: !!(lb.blob && lb.blob.path),
          });
        }
        if (entry.error) summary.error = entry.error;
        out.push(summary);
      }
      return out.sort(byTitleThenId);
    },
    /** Id + título de un libro, sin bajar su fichero. */
    async bookInfo(bookId) {
      const entry = await entryFrom(await load(), bookId);
      if (!entry) throw new UnknownBookError(bookId);
      return { id: entry.id, title: entry.title || (entry.meta && entry.meta.title) || null };
    },
    /** Títulos por id, del catálogo (o del manifest si no lo hay): ni una lectura de más. */
    async titles() {
      const c = await load();
      if (c.library) {
        return Object.fromEntries(
          Object.entries(c.library.books)
            .filter(([, b]) => b && !b.deleted)
            .map(([id, b]) => [id, b.title || null]),
        );
      }
      return Object.fromEntries(
        Object.entries(c.manifest.books).map(([id, info]) => [id, (info && info.title) || null]),
      );
    },
    async getHighlights(bookId) {
      const entry = await entryFrom(await load(), bookId);
      if (!entry) throw new UnknownBookError(bookId);
      return project(entry).highlights;
    },
    async getNotes(bookId) {
      const entry = await entryFrom(await load(), bookId);
      if (!entry) throw new UnknownBookError(bookId);
      return project(entry).notes;
    },
    /** Carga de una vez los libros de `ids` (o todos): antes de recorrer muchos con decks(). */
    async prefetch(ids) {
      const c = await load();
      await prefetch(c, ids || (c.library ? Object.keys(c.library.books) : Object.keys(c.manifest.books)));
    },
    /** Mazos del libro, ya sin tombstones. Solo en la fuente viva: el backup no los lleva. */
    async decks(bookId) {
      const entry = await entryFrom(await load(), bookId);
      if (!entry) throw new UnknownBookError(bookId);
      return liveItems(entry.decks);
    },
    /** Intentos de repaso y de ejercicios del libro (P42), tal cual: no tienen tombstones. */
    async attempts(bookId) {
      const entry = await entryFrom(await load(), bookId);
      if (!entry) throw new UnknownBookError(bookId);
      return Array.isArray(entry.attempts) ? entry.attempts.filter((a) => a && typeof a === 'object') : [];
    },
    /** Artefactos del Studio del libro (resúmenes, mapas, infografías), sin tombstones. */
    async artifacts(bookId) {
      const entry = await entryFrom(await load(), bookId);
      if (!entry) throw new UnknownBookError(bookId);
      return liveItems(entry.artifacts);
    },
    /** El catálogo (library.json: libros y estanterías), o null en un layout viejo. */
    async library() {
      return (await load()).library;
    },
    /**
     * Cambia el catálogo (library.json): estanterías y organización de los libros. Como
     * `writeBook`, solo con un proveedor que escribe; `mutate` recibe el JSON sin redactar.
     */
    writeLibrary: provider.update
      ? async (mutate, opts = {}) => {
          const out = await provider.update(base + 'library.json', mutate, opts);
          if (!opts.dryRun) cache = null;
          return out;
        }
      : undefined,
    /**
     * El texto del libro que sube la app (sync/book-text.js; formato en book-text-build.js):
     * `bookText` da el índice (`text/<id>.json`) y `bookTextFile` un trozo o la búsqueda, en
     * texto plano. null si no están. Solo los piden las tools de texto (permiso `text`).
     */
    async bookText(bookId) {
      const c = await load();
      if (!(await entryFrom(c, bookId))) throw new UnknownBookError(bookId);
      if (!/^[A-Za-z0-9._-]+$/.test(bookId)) return null;
      const r = await provider.read(base + 'text/' + bookId + '.json');
      return r ? JSON.parse(r.content) : null;
    },
    async bookTextFile(bookId, name) {
      if (!/^[A-Za-z0-9._-]+$/.test(bookId) || !/^(p\d{1,4}|search)\.txt$/.test(name)) return null;
      const r = await provider.read(base + 'text/' + bookId + '/' + name);
      return r ? r.content : null;
    },
    /**
     * BR-52: quita del servidor el texto de los libros de `ids` que estén BORRADOS en el catálogo,
     * tal como está en ese momento: su índice, sus trozos, su búsqueda y su almacén de pasajes. Lo
     * que no se puede hacer aquí (su sitio en el índice de la biblioteca: hay que rehacer los
     * postings, y no cabe en la CPU de un Worker) lo acaba la app al abrirse
     * (app/js/sync/library-index.js). Devuelve si no queda nada de lo primero.
     */
    dropBookTexts: provider.removeWhile
      ? async (ids) => provider.removeWhile(base + 'library.json', async (lib) => {
          const gone = [...new Set(ids)].filter((id) => /^[A-Za-z0-9._-]+$/.test(id) && lib?.books?.[id]?.deleted === true);
          const tocs = await readAll(gone.map((id) => base + 'text/' + id + '.json'));
          return gone.flatMap((id, i) => {
            const dir = base + 'text/' + id;
            const parts = tocs[i] ? Math.min(9999, JSON.parse(tocs[i].content).parts || 0) : 0;
            return [dir + '.json', dir + '/search.txt', base + 'index/s/' + id + '.bin',
              ...Array.from({ length: parts }, (_, n) => `${dir}/p${n}.txt`)];
          });
        })
      : undefined,
    /**
     * El índice de toda la biblioteca (IA10; formato en app/js/sync/library-index-build.js):
     * `indexFiles` da ficheros de `index/` en texto plano (particiones y deltas), en lote,
     * y `indexBlocks` bloques sueltos del almacén de pasajes de un libro (`specs` del
     * manifiesto). null si no están, o si el proveedor no lee por bloques.
     */
    async indexFiles(rels) {
      const ok = rels.filter((rel) => INDEX_FILE.test(rel));
      const got = await readAll(ok.map((rel) => base + rel));
      const text = new Map(ok.map((rel, i) => [rel, got[i] ? got[i].content : null]));
      return rels.map((rel) => text.get(rel) ?? null);
    },
    /** El manifiesto del índice y, en la misma lectura, el catálogo (que queda cargado). */
    async indexManifest() {
      if (fresh() || loading || typeof provider.readMany !== 'function') {
        const r = await provider.read(base + 'index/manifest.json');
        return r ? r.content : null;
      }
      let got;
      try {
        got = await readAll(['index/manifest.json', 'manifest.json', 'library.json'].map((p) => base + p));
      } catch (e) {
        if (e && e.capacity) throw e;
        const r = await provider.read(base + 'index/manifest.json');
        return r ? r.content : null;
      }
      const [idx, man, lib] = got;
      if (idx) await load([man, lib]);
      return idx ? idx.content : null;
    },
    /** `asks`: [{ bookId, specs }] → los bloques de cada uno, en orden (null si no está su almacén). */
    async indexBlocks(asks) {
      const ok = asks.filter((a) => /^[A-Za-z0-9._-]+$/.test(a.bookId))
        .map((a) => ({ bookId: a.bookId, path: base + 'index/s/' + a.bookId + '.bin', specs: a.specs }));
      const got = typeof provider.readBlocksMany === 'function'
        ? await provider.readBlocksMany(ok)
        : await Promise.all(ok.map((a) => (typeof provider.readBlocks === 'function' ? provider.readBlocks(a.path, a.specs) : null)));
      const byBook = new Map(ok.map((a, i) => [a.bookId, got[i]]));
      return asks.map((a) => byBook.get(a.bookId) ?? null);
    },
    /**
     * Cambia el fichero de un libro. Solo existe si el proveedor sabe escribir (`update`: el del
     * sync de BookReader, en el Worker); el de Drive y el de disco son de solo lectura. `mutate`
     * recibe el JSON SIN redactar (o null si el libro aún no tiene fichero) y devuelve
     * `{ next, result }`; con `next` null no se escribe. Tras escribir, la caché se tira: la
     * siguiente lectura ya ve el cambio.
     */
    writeBook: provider.update
      ? async (bookId, mutate, opts = {}) => {
          const c = await load();
          if (!(await entryFrom(c, bookId))) throw new UnknownBookError(bookId);
          const info = c.manifest.books[bookId];
          const file = (info && info.file) || 'books/' + bookId + '.json';
          if (!isSafeBookFile(file)) throw new SourceError('Ruta de libro no permitida: ' + file);
          const out = await provider.update(base + file, mutate, opts);
          if (!opts.dryRun) cache = null;
          return out;
        }
      : undefined,
    /**
     * La configuración del perfil público (`public_profile` en settings.json), o null. Sin la foto:
     * es un data URL de decenas de KB que no le sirve a un agente (`hasAvatar` lo dice).
     */
    async publicProfile() {
      const settings = await readJson(base + 'settings.json');
      const p = settings && settings.public_profile;
      if (!p || typeof p !== 'object') return null;
      return { ...p, avatar: p.avatar ? true : null };
    },
    /**
     * Cambia settings.json (lo usa el perfil público). Como writeLibrary: solo con un proveedor que
     * escribe, y `mutate` recibe el JSON entero. La app lo baja por su etag y lo funde.
     */
    writeSettings: provider.update
      ? async (mutate, opts = {}) => {
          const out = await provider.update(base + 'settings.json', mutate, opts);
          if (!opts.dryRun) cache = null;
          return out;
        }
      : undefined,
    /** Días de lectura del layout, sin `key` ni `deviceId` (ver redact.mjs). */
    async readingDays() {
      const c = await load();
      if (c.settings) return c.settings;
      const settings = await readJson(base + 'settings.json');
      const days = Array.isArray(settings && settings.reading_days) ? settings.reading_days : [];
      c.settings = days.map(sanitizeReadingDay).filter(Boolean);
      return c.settings;
    },
    /**
     * Los parámetros FSRS personales del lector (`fsrs_params.w`, 21 números, en settings.json:
     * fsrs-params.js · accept), o null si usa los de serie. Los necesita `review_cards` para
     * programar como la app.
     */
    async fsrsParams() {
      const c = await load();
      if (c.fsrs === undefined) {
        const settings = await readJson(base + 'settings.json');
        const w = settings && settings.fsrs_params && settings.fsrs_params.w;
        c.fsrs = Array.isArray(w) && w.length === 21 && w.every((x) => typeof x === 'number' && Number.isFinite(x)) ? w : null;
      }
      return c.fsrs;
    },
  };
}

