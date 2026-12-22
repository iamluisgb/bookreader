// Abrir un libro libre desde la propia URL: `/app/?sample=<id>`.
//
// Cinco clases de id, las cinco resueltas SOLO contra catálogos nuestros (una URL arbitraria en el
// enlace no se baja nunca: un enlace no puede meterle a nadie un fichero cualquiera en la biblioteca):
//   - `niebla`                   → muestra propia, fichero estático en `assets/muestra/` (manifest.json)
//   - `se:mary-shelley/frankenstein` → Standard Ebooks: ya no se ofrecen (OFRECER_SE en scripts/catalogo-libros.mjs), pero
//                                  los enlaces antiguos se intentan y, si fallan, llevan a su web
//   - `tec:progit-en`            → técnico con licencia abierta (`assets/muestra/tecnicos.json`): directo
//                                  si la fuente manda CORS, o por el Worker `bookreader-libros`
//   - `pg:2000`                  → Project Gutenberg (dominio público en España), por el Worker: su
//                                  espejo no manda CORS y www.gutenberg.org está caído para el lector
//   - `el:20`                    → Elejandría, por el Worker: su descarga exige `Referer`
// Los tres últimos se validan contra los ids del catálogo (`assets/muestra/catalogo.json`), que NO
// guarda los libros: solo la lista de ids que se pueden pedir y de dónde se baja cada uno
// (scripts/catalogo-libros.mjs). El `&t=` del enlace es solo el título del aviso, nunca una ruta.
//
// Una vez bajado, el fichero se envuelve en un `File` y va al MISMO `loadFile` que «Subir
// archivos». No hay estado nuevo: el `bookId` es el SHA-256 del contenido, así que si el libro ya
// estaba en la biblioteca se reabre (no se duplica). La marca de la URL se quita antes de cargar
// nada, así que recargar no vuelve a importar.
import { t, getLang } from './i18n.js';
import { brandMark } from './ui/brand.js';

const MANIFEST = new URL('../../assets/muestra/manifest.json', import.meta.url);
const CATALOGO = new URL('../../assets/muestra/catalogo.json', import.meta.url);
// Listado completo de Standard Ebooks: ya no se ofrecen, pero hay enlaces antiguos.
const STANDARD_EBOOKS = new URL('../../assets/muestra/standard-ebooks.json', import.meta.url);
const WIKISOURCE = new URL('../../assets/muestra/wikisource.json', import.meta.url);
export const LIBROS_WORKER = 'https://bookreader-libros.luisgonzalezb93.workers.dev';
// El catálogo entero, en el idioma de la app (misma web, fuera de /app/).
export const catalogUrl = () => (getLang() === 'es' ? '../es/muestra/' : '../samples/');

// Los que ofrece la biblioteca vacía (library/view.js). Elegidos midiendo en producción, en frío
// (2026-12-20, BACKLOG P40): todos abren en menos de 4 s. Van en el idioma de la app, uno técnico
// con licencia abierta y el resto en dominio público (autor y traductor). Salen de nuestro propio
// sitio o de GitHub. De Gutenberg solo pg:71, que pesa 104 KB (su espejo da ~74 KB/s), hasta que
// The Time Machine sea de dominio público en España (1-ene-2027, BACKLOG P40). Nada de Standard
// Ebooks: desde diciembre contesta una página en vez del fichero.
const PRIMEROS = {
  es: [
    { id: 'tec:progit-es', title: 'Pro Git', author: 'Scott Chacon, Ben Straub', tema: 'Programación' },
    { id: 'ws:soliloquios', title: 'Soliloquios', author: 'Marco Aurelio', tema: 'Filosofía' },
    { id: 'ws:herodoto', title: 'Los nueve libros de la historia', author: 'Heródoto', tema: 'Historia' },
    { id: 'niebla', title: 'Niebla', author: 'Miguel de Unamuno', tema: 'Novela' },
  ],
  en: [
    { id: 'tec:eloquent-js', title: 'Eloquent JavaScript', author: 'Marijn Haverbeke', tema: 'Programación' },
    { id: 'tec:producing-oss', title: 'Producing Open Source Software', author: 'Karl Fogel', tema: 'Gestión de proyectos' },
    { id: 'frankenstein', title: 'Frankenstein', author: 'Mary Shelley', tema: 'Novela' },
    { id: 'pg:71', title: 'Civil Disobedience', author: 'Henry David Thoreau', tema: 'Filosofía' },
  ],
};
export const primeros = () => PRIMEROS[getLang()];
export const sampleHref = (b) => `?sample=${encodeURIComponent(b.id)}&t=${encodeURIComponent(b.title)}`;

const TIPOS = { epub: 'application/epub+zip', pdf: 'application/pdf' };

export async function manifest() {
  const res = await fetch(MANIFEST);
  if (!res.ok) throw new Error(`manifiesto de muestra: ${res.status}`);
  const { books = [] } = await res.json();
  return books.map((b) => ({ ...b, href: new URL(b.url, MANIFEST).href }));
}

async function catalogo() {
  const res = await fetch(CATALOGO);
  if (!res.ok) throw new Error(`catálogo libre: ${res.status}`);
  return res.json();
}

// URL de descarga del EPUB de Standard Ebooks a partir de la ruta del libro en su web.
// OJO (2026-12-20): ni con `?source=download` dan ya el fichero, sino su página de «gracias por
// descargar» con un 200 y un enlace de un solo uso. `bajar` lo detecta y ofrece ir a su web.
export function standardEbooksUrl(path) {
  return `https://standardebooks.org/ebooks/${path}/downloads/${path.replaceAll('/', '_')}.epub?source=download`;
}

// id → { title, href, file, type } o null si el id no está en ningún catálogo nuestro.
export async function resolve(id) {
  if (id.startsWith('se:')) {
    const path = id.slice(3);
    const propio = (await catalogo()).se.find((b) => b.p === path && b.id);
    if (propio) return resolve(propio.id);   // esa edición la servimos nosotros
    const res = await fetch(STANDARD_EBOOKS);
    if (!res.ok) throw new Error(`listado de Standard Ebooks: ${res.status}`);
    const book = (await res.json()).books.find((b) => b.p === path);
    if (!book) return null;
    return { title: book.t, home: `https://standardebooks.org/ebooks/${path}`, href: standardEbooksUrl(path), file: `${path.replaceAll('/', '_')}.epub`, type: TIPOS.epub };
  }
  if (id.startsWith('tec:')) {
    const key = id.slice(4);
    const book = (await catalogo()).tecnicos.find((b) => b.id === key);
    if (!book) return null;
    const href = book.via === 'proxy' ? `${LIBROS_WORKER}/libro/${encodeURIComponent(book.id)}` : book.url;
    return { title: book.title, home: book.home, href, file: `${book.id}.${book.format}`, type: TIPOS[book.format] || TIPOS.epub };
  }
  // Gutenberg y Elejandría: el id solo sirve si está en la lista blanca del catálogo, y la URL la
  // construye el Worker a partir de ese número (nunca se le pasa una URL).
  if (id.startsWith('pg:')) {
    const n = Number(id.slice(3));
    const c = await catalogo();
    if (!Number.isInteger(n) || !(c.pgIds || []).includes(n)) return null;
    return { title: '', href: `${LIBROS_WORKER}/pg/${n}`, file: `gutenberg-${n}.epub`, type: TIPOS.epub };
  }
  if (id.startsWith('el:')) {
    const key = id.slice(3);
    const c = await catalogo();
    if (!/^\d+$/.test(key) || !(c.elIds || []).includes(key)) return null;
    // Algunas fichas solo ofrecen PDF (casi todas clásicos sin ePub): el catálogo lo dice para que
    // el fichero se abra con el lector correcto en vez de con el de EPUB.
    const pdf = (c.elPdfIds || []).includes(key);
    return {
      title: '',
      href: `${LIBROS_WORKER}/el/${key}`,
      file: `elejandria-${key}.${pdf ? 'pdf' : 'epub'}`,
      type: pdf ? TIPOS.pdf : TIPOS.epub,
    };
  }
  // Obras compuestas por nosotros a partir de Wikisource: el EPUB es un fichero estático del sitio,
  // con su atribución dentro (dc:source y dc:rights).
  if (id.startsWith('ws:')) {
    const key = id.slice(3);
    const res = await fetch(WIKISOURCE);
    if (!res.ok) return null;
    const { books = [] } = await res.json();
    const w = books.find((b) => b.id === key);
    if (!w) return null;
    return { title: w.title, href: new URL(w.file, WIKISOURCE).href, file: `${w.id}.${w.format || 'epub'}`, type: TIPOS[w.format] || TIPOS.epub };
  }
  const book = (await manifest()).find((b) => b.id === id);
  if (!book) return null;
  return { title: book.title, href: book.href, file: book.file || `${id}.epub`, type: TIPOS.epub };
}

// ---- Descargar y abrir -----------------------------------------------------

// Pantalla de espera. Tapa la biblioteca entera: quien llega desde el catálogo no tiene que ver
// «Tu biblioteca está vacía» mientras se baja su libro, y los demás libros no se pueden pulsar a
// medias. El título puede venir del enlace (`&t=`), o sea, de cualquiera: SIEMPRE textContent.
function pantalla(titulo, onCancel) {
  const antes = document.activeElement;
  const el = document.createElement('div');
  el.className = 'sample-dl';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'sample-dl-title');
  el.innerHTML = `${brandMark(56)}
    <p class="sample-dl-title" id="sample-dl-title"></p>
    <div class="lib-dl-bar is-indeterminate" role="progressbar" aria-labelledby="sample-dl-title" aria-valuemin="0" aria-valuemax="100"><span class="lib-dl-fill"></span></div>
    <p class="sample-dl-size"></p>
    <button type="button" class="btn btn--secondary sample-dl-cancel"></button>`;
  const barra = el.querySelector('.lib-dl-bar');
  const size = el.querySelector('.sample-dl-size');
  const cancelar = el.querySelector('.sample-dl-cancel');
  const ponerTitulo = (s) => {
    el.querySelector('.sample-dl-title').textContent = s ? t('Abriendo «{title}»…', { title: s }) : t('Abriendo el libro…');
  };
  ponerTitulo(titulo);
  size.textContent = t('Descargando…');
  cancelar.textContent = t('Cancelar');
  cancelar.addEventListener('click', onCancel);
  // Un solo control: el foco no sale de él mientras dura la espera.
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
    else if (e.key === 'Tab') { e.preventDefault(); cancelar.focus(); }
  };
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(el);
  cancelar.focus();
  // Se va cuando el lector toma el relevo (la biblioteca se oculta) o al terminar sin libro.
  const obs = new MutationObserver(() => { if (!document.body.classList.contains('in-library')) cerrar(); });
  function cerrar() {
    if (!el.isConnected) return;
    obs.disconnect();
    document.removeEventListener('keydown', onKey, true);
    el.remove();
    if (antes?.isConnected) antes.focus?.();
  }
  return {
    titulo: ponerTitulo,
    progreso(leido, total) {
      const mb = (n) => (n / 1048576).toLocaleString(getLang(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const pct = total ? Math.min(100, Math.round((leido / total) * 100)) : 0;
      barra.classList.toggle('is-indeterminate', !total);
      if (total) {
        barra.setAttribute('aria-valuenow', String(pct));
        barra.querySelector('.lib-dl-fill').style.width = `${pct}%`;
      }
      size.textContent = total ? t('{n} de {total} MB', { n: mb(leido), total: mb(total) }) : t('{n} MB', { n: mb(leido) });
    },
    // Ya no hay descarga que cancelar: el libro se está abriendo.
    entregar() {
      cancelar.disabled = true;
      obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    },
    cerrar,
  };
}

class NoEsLibro extends Error {}

async function bajar(href, signal, onProgress) {
  // Un reintento: el Worker recién desplegado y las releases de GitHub dan a veces un fallo
  // suelto (medido: un 404 «error code: 1042» de Cloudflare que al segundo intento es 200).
  let res = await fetch(href, { signal }).catch(() => null);
  if (!res?.ok) res = await fetch(href, { signal });
  if (!res.ok) throw new Error(`descarga del libro: ${res.status}`);
  const total = Number(res.headers.get('Content-Length')) || 0;
  const trozos = [];
  let leido = 0;
  const lector = res.body.getReader();
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    trozos.push(value);
    leido += value.length;
    onProgress(leido, leido <= total ? total : 0);
  }
  const blob = new Blob(trozos);
  // Un 200 puede traer una página web en vez del libro, y el lector se quedaba en blanco.
  const firma = await blob.slice(0, 4).text();
  if (!firma.startsWith('PK') && firma !== '%PDF') throw new NoEsLibro(`la fuente no devolvió un libro: ${res.headers.get('Content-Type')}`);
  return blob;
}

// Qué ha fallado y por dónde seguir. Devuelve true si hay que reintentar.
async function avisarFallo(error, book) {
  const { choiceBox } = await import('./ui/dialog.js');
  const masLibros = { value: 'catalogo', label: t('Ver el catálogo de libros gratis') };
  const sinLibro = error instanceof NoEsLibro;
  const opciones = [];
  if (sinLibro && book.home) opciones.push({ value: 'web', label: t('Ir a su página para descargarlo') });
  if (!sinLibro && book) opciones.push({ value: 'reintentar', label: t('Reintentar') });
  const elegido = await choiceBox(
    sinLibro
      ? t('No se pudo abrir el libro: la web que lo publica no ha entregado el fichero.')
      : book
        ? t('No se pudo abrir el libro. Comprueba la conexión e inténtalo otra vez.')
        : t('No se pudo abrir el libro: no está en el catálogo.'),
    { choices: [...opciones, masLibros], cancelText: t('Volver a la biblioteca') },
  );
  if (elegido === 'web') window.open(book.home, '_blank', 'noopener');
  if (elegido === 'catalogo') location.assign(catalogUrl());
  return elegido === 'reintentar';
}

let handle = async () => {};
let alAbrir = async () => {};   // lo que sigue a abrir una muestra (js/primer-minuto.js)
let enCurso = null;   // la apertura en marcha (cancelarla deja pulsar otro libro ya)

// Baja un libro del catálogo y lo abre. La usan el enlace `?sample=` y la biblioteca vacía.
export async function open(id, tituloEnlace = '', { tarjeta = '' } = {}) {
  if (enCurso) return;
  const esta = enCurso = {};
  // Es texto de un enlace, y acaba de nombre de fichero: sin rutas, controles ni kilómetros.
  const limpio = tituloEnlace.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  let book = null;
  try {
    for (let otra = true; otra;) {
      otra = false;
      const ctrl = new AbortController();
      let cancelado = false;
      const espera = pantalla(limpio, () => { cancelado = true; enCurso = null; ctrl.abort(); espera.cerrar(); });
      try {
        book = null;
        const hallado = await resolve(id).catch((e) => { book = { home: '' }; throw e; });
        if (cancelado) return;
        if (!hallado) throw new Error(`no hay libro «${id}» en el catálogo`);
        book = hallado;
        if (!limpio) espera.titulo(book.title);
        const blob = await bajar(book.href, ctrl.signal, espera.progreso);
        if (cancelado) return;
        espera.entregar();
        // El nombre del fichero es el título que verá el lector en su biblioteca. El del catálogo es
        // el id (`pg:1619.epub`), así que si la landing mandó título se usa ese.
        const ext = book.file.split('.').pop();
        await handle(new File([blob], limpio ? `${limpio}.${ext}` : book.file, { type: book.type }), { source: 'sample' });
        espera.cerrar();
        // Aparte: si esto falla, el libro ya está abierto y no hay nada que reintentar.
        void alAbrir({ sampleId: id, tarjeta }).catch((e) => console.warn('primer minuto:', e));
      } catch (e) {
        if (cancelado) return;
        espera.cerrar();
        console.warn('Muestra: no se pudo abrir', id, e);
        otra = await avisarFallo(e, book);
      }
    }
  } finally {
    if (enCurso === esta) enCurso = null;
  }
}

export async function init(loadFile, trasAbrir = alAbrir) {
  handle = loadFile;
  alAbrir = trasAbrir;
  const url = new URL(location.href);
  const id = url.searchParams.get('sample');
  if (!id) return;
  const titulo = url.searchParams.get('t') || '';
  const tarjeta = url.searchParams.get('tarjeta') || '';
  // La marca se quita YA: recargar no debe volver a importar lo mismo.
  url.searchParams.delete('sample');
  url.searchParams.delete('t');
  url.searchParams.delete('tarjeta');
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  await open(id, titulo, { tarjeta });
}
