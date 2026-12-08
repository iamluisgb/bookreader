import * as Storage from './storage.js';
import { loadPdfJs, pdfDocOptions } from './vendor-loader.js';
import * as AxisLock from './pdf-axis-lock.js';
import * as ReadingLog from './reading-log.js';
import * as Thumbs from './pdf-thumbs.js';

let pdfjsLib = null;
let pdfDoc = null;
// El lector en pantalla (ver isLoaded/deactivate). `claimSeq` arbitra entre una carga en
// vuelo y el lector que se le adelanta.
let active = false;
let claimSeq = 0;
let currentPage = 1;
let totalPages = 0;
let onPageCallback = null;
let readingMode = 'paginated';   // 'paginated' | 'spread' (doble) | 'scroll', recordado por libro
// Id CANÓNICO del libro (SHA-256 del fichero), que app.js pasa a load(). Ver `bookKey()`.
let canonicalId = null;
let lazyObserver = null;         // observer del render perezoso en modo scroll
// Páginas que el observer da por cercanas (viewport + rootMargin). Es la lista corta
// sobre la que onScroll decide cuál está centrada, en vez de recorrer el documento.
const cercanas = new Set();
let scrollRaf = 0;
let jumpGuardUntil = 0;   // fin de la guardia anti-"corrección" tras un salto programático

// ---- Cola de render con prioridad ------------------------------------------
//
// Rasterizar una página de revista cuesta ~350 ms, y ese coste es el
// DECODIFICADO de sus imágenes, no el tamaño al que se pinta: medido, la misma
// página en miniatura (148×192) tarda lo mismo que entera (1338×1732). Es decir,
// no hay "versión rápida" que enseñar mientras llega la buena; solo se puede
// elegir BIEN el orden.
//
// Y el orden importaba: el observer pedía las páginas en el orden en que se
// cruzaban, así que al parar tras un scroll rápido la página que tenías delante
// se pintaba DETRÁS de las que ya habías pasado — medido, 1.241 ms contra los
// ~350 que cuesta ella sola. Aquí se sirve siempre la pendiente más cercana al
// centro del viewport, de una en una, y se vuelve a decidir después de cada una:
// lo que dejó de importar a mitad de cola sale sin pintarse.
const renderQueue = new Set();   // wrappers pendientes de pintar
let renderRunning = false;

// Miniatura de lo ya pintado, para que volver atrás no sea una página en blanco.
//
// Dos fuentes: el canvas que se está liberando (un drawImage a 160 px de ancho, ~1 ms) y
// el generador de fondo (startThumbs), que en ratos muertos pinta a 160 px las páginas
// que nadie ha visto aún. Esa segunda es la que cubre la PRIMERA pasada: en un tirón de
// scroll el rasterizado no llega (los 50-350 ms por página son del decodificado), y sin
// miniatura lo que se veía era blanco. Se guardan como JPEG (~5 KB por página) en
// pdf-thumbs.js, así que el trabajo se hace una vez por libro y dispositivo.
const ghosts = new Map();        // nº de página → dataURL de su miniatura
const GHOST_W = 160;             // ancho de la miniatura, en px
const GHOST_MAX = 2000;          // tope de páginas recordadas (~10 MB)

// ---- Zoom fluido (tipo Adobe): sin re-render ------------------------------
// DOS CAPAS. La BASE es la página entera, pintada oversampleada (canvas a ~OVERSAMPLE× su
// tamaño mostrado): nunca se retira, así que siempre hay algo que enseñar y ampliar hasta
// ~OVERSAMPLE× sigue nítido sin re-rasterizar. Encima, al quedarse quieto a más zoom, se
// superpone un PARCHE de detalle del trozo visible a la resolución exacta (ver más abajo).
// El zoom vive en el layout:
//   .pdf-page  → caja de tamaño fit·zoom (define el área de scroll → paneo NATIVO)
//   .pdf-scaler→ contenido a tamaño fit con transform: scale(zoom) (canvas + capa de texto)
// Durante el gesto (pinch táctil, pinch de trackpad o Ctrl+rueda) escalamos en vivo el
// #pdf-zoom-layer (GPU, mantecoso) y al terminar "horneamos" (redimensionar cajas +
// scaler), anclando el scroll al punto focal. No se llama a pdf.js en todo el gesto.
let zoom = 1;
let zoomHandlersReady = false;
let zoomPreviewing = false;     // hay un gesto de zoom en curso (preview con transform)
let fitWidth = 0;               // ancho de contenedor con el que se calcularon las cajas
const PDF_PAD = 20;             // padding del contenedor (coincide con el CSS)

// ---- Doble página (revistas) ------------------------------------------------
//
// El EPUB ya tenía 'spread' y el PDF lo tenía vetado a propósito: la doble
// página es cosa de contenido reflowable, y un PDF ya trae su maquetación. En
// una REVISTA eso se vuelve del revés — está pensada para verse abierta, y las
// dobles páginas de foto se parten por la mitad si se ven de una en una.
//
// El emparejado es el de una revista física: la portada va SOLA y a partir de
// ahí par-impar (2-3, 4-5…). Así el pliego que ves coincide con el que se
// imprimió; emparejando 1-2 saldría todo corrido una página y las dobles
// quedarían partidas igual, que es justo lo que se venía a evitar.
const SPREAD_GAP = 12;          // hueco entre las dos hojas, en px (coincide con el CSS)
// Por debajo de esto media página queda tan estrecha que no se lee. El modo NO
// se apaga —sigue guardado— pero se dibuja una sola hoja: girar el móvil a
// horizontal devuelve el pliego sin tener que volver a elegirlo.
const MIN_SPREAD_W = 700;

// ¿Toca dibujar pliego AHORA? (modo elegido + sitio para ponerlo)
function spreadOn() {
  if (readingMode !== 'spread') return false;
  const c = document.getElementById('pdf-container');
  return !c || c.clientWidth >= MIN_SPREAD_W;
}

// Hoja izquierda del pliego al que pertenece `n`.
function spreadLeft(n) {
  return n <= 1 ? 1 : (n % 2 === 0 ? n : n - 1);
}

// Las dos hojas del pliego de `n`: [izquierda, derecha|null]. La portada y —en un
// libro de páginas pares— la última van solas.
function spreadPair(n) {
  const left = spreadLeft(n);
  if (left === 1) return [1, null];                       // la portada, sola
  return [left, left + 1 <= totalPages ? left + 1 : null];
}
const OVERSAMPLE = 1.5;         // el canvas base se pinta 1.5× → preview nítido sin re-render
// En pantallas densas (dpr ≥ 2) el canvas a la densidad de la pantalla ya es nítido a zoom 1,
// y el 1,5× solo servía para que un pellizco se viera bien antes de que llegue el parche de
// detalle. Medido en un móvil dpr 2,6 con cuatro PDF reales: a 1× la memoria de canvas en
// scroll baja de 63-73 MB a 28-32 MB, y lo visible queda listo al parar un 30 % antes
// (950 → 690 ms, 750 → 505 ms, 665 → 460 ms). Leyendo ampliado, el base sigue al zoom hasta
// 1,5×, como antes; más allá, el parche de detalle de siempre.
function sobremuestreo() {
  if ((window.devicePixelRatio || 1) < 2) return OVERSAMPLE;
  return Math.min(OVERSAMPLE, Math.max(1, zoom));
}
const MAX_BACKING_PX = 3000;    // tope del lado mayor del canvas base (memoria)
const ZOOM_MIN = 1, ZOOM_MAX = 6;

const clampZoom = (z) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));

// ---- Recorte de márgenes: "Ajustar al texto" (ADR-033) --------------------
// El zoom mínimo del lector es "página entera, márgenes blancos incluidos": para que la
// mancha de texto llene la pantalla hay que pasar de zoom 1, y a partir de ahí el contenido
// excede el viewport POR CONSTRUCCIÓN → aparece scroll horizontal y la columna se descoloca
// de lado al leer. La cura no es bloquear el eje X (eso congela el síntoma y deja una vista
// torcida), sino que la unidad de ajuste deje de ser el PAPEL y pase a ser la MANCHA.
//
// El recorte es una VENTANA HORIZONTAL sobre la página, en fracciones de su ancho, uniforme
// para todo el documento (calculada por muestreo, ver computeCrop). Vive en el layout, igual
// que el zoom, y por las mismas razones (ADR-025: el zoom es compositor puro):
//   .pdf-page  → caja de ancho fitw·cropW·zoom (lo que se ve y define el área de scroll)
//   .pdf-scaler→ sigue siendo la página ENTERA, desplazada -fitw·cropX·zoom
// Es decir: el sistema de coordenadas interno del scaler NO cambia. Todo lo que mide en
// unidades fit —el parche de detalle, la capa de texto, el re-fit— sigue valiendo tal cual;
// solo hay que sumar el desplazamiento donde se cruza el borde de la caja con el contenido.
let fitMode = 'page';           // 'page' (ajusta al papel) | 'text' (recorta los márgenes)
let cropX = 0, cropW = 1;       // ventana ACTIVA, en fracción del ancho de página

function applyCrop(win) {
  cropX = win && win.w > 0 ? win.x : 0;
  cropW = win && win.w > 0 ? win.w : 1;
}

// Desplazamiento del contenido dentro de la caja, en unidades fit.
function cropOffset(fitw) { return fitw * cropX; }

// Ajuste a ancho (a zoom 1): lo que se VE cabe en el ancho disponible. Con recorte, "lo que
// se ve" es la mancha y no el papel — de ahí sale la ganancia de tamaño de letra en móvil.
//
// El tope acota el ANCHO RESULTANTE (lo que mediría el papel a escala 1.5), no la escala.
// Acotando la escala, en una pantalla ancha —donde el tope ya mordía— el recorte no podía
// crecer para compensar y la página se quedaba en una tira estrecha en el centro: pedías
// "ajustar al texto" y salía más pequeño. Sin recorte las dos formas son idénticas.
const FIT_MAX = 1.5;
function fitScale(baseWidth) {
  const c = document.getElementById('pdf-container');
  let avail = (c ? c.clientWidth : 800) - PDF_PAD * 2;
  // En pliego caben DOS hojas y el hueco de en medio: cada una dispone de la
  // mitad. Sin esto, cada hoja se rasteriza al ancho entero y el pliego se sale
  // del contenedor.
  if (spreadOn()) avail = (avail - SPREAD_GAP) / 2;
  const visible = baseWidth * cropW;
  if (!(avail > 0) || !(visible > 0)) return FIT_MAX;
  return Math.min(avail, baseWidth * FIT_MAX) / visible;
}

function pdfPages() {
  const c = document.getElementById('pdf-container');
  return c ? Array.from(c.querySelectorAll('.pdf-page')) : [];
}
function zoomLayer() { return document.getElementById('pdf-zoom-layer'); }

export function getZoom() { return zoom; }

// Coloca UNA página: la caja es la ventana de recorte a zoom actual, y el scaler —que sigue
// siendo la página entera— se desplaza para que el borde izquierdo del recorte caiga en 0.
// Con transform-origin 0 0, `translateX(t) scale(z)` lleva el punto fit `p` a `z·p + t`;
// queremos que fit `fitw·cropX` caiga en 0, así que t = -fitw·cropX·zoom.
function layoutWrapper(w) {
  const fw = parseFloat(w.dataset.fitw || '0'), fh = parseFloat(w.dataset.fith || '0');
  if (!fw || !fh) return;
  w.style.width = (fw * cropW * zoom) + 'px';
  w.style.height = (fh * zoom) + 'px';
  // El recorte lo leen también los subrayados y las citas, que guardan sus rects en
  // fracciones de PÁGINA COMPLETA y tienen que mapearlos a esta caja (ver highlights-ui.js).
  w.dataset.cropx = String(cropX);
  w.dataset.cropw = String(cropW);
  const s = w.querySelector('.pdf-scaler');
  if (s) {
    const tx = -cropOffset(fw) * zoom;
    const t = tx ? `translateX(${tx}px)` : '';
    s.style.transform = (zoom === 1 ? t : `${t} scale(${zoom})`).trim();
  }
}

// "Hornea" el zoom en el layout: cada caja pasa a fit·cropW·zoom y su scaler a scale(zoom).
// El canvas (oversampleado) se re-escala por CSS → nítido, SIN volver a pdf.js.
function applyCommittedZoom() {
  const layer = zoomLayer();
  if (layer) layer.style.setProperty('--pdf-zoom', String(zoom));   // el gap escala con el zoom
  for (const w of pdfPages()) layoutWrapper(w);
  scheduleDetail();
}

// ---- Capa de detalle (parche nítido bajo demanda) --------------------------
// El canvas base se pinta a fit·OVERSAMPLE·dpr: nítido hasta ~OVERSAMPLE× con memoria
// acotada. Más allá, en vez de subir el oversample de TODAS las páginas —coste que crece
// con el zoom Y con el nº de páginas montadas en modo scroll—, al quedarse quieto se
// rasteriza SOLO el trozo visible a la resolución exacta del zoom y se superpone al base.
//
// La base NUNCA se retira, así que el parche solo AÑADE nitidez: en ningún momento del
// gesto hay hueco en blanco. Y como vive dentro del .pdf-scaler posicionado en unidades
// fit, sigue siendo geométricamente correcto a cualquier zoom posterior — al ampliar más
// se queda blando (y se repinta al parar), al reducir sobra resolución (y se descarta).
// Por eso tampoco hay que esconderlo durante el pinch: escala con todo lo demás.
const DETAIL_IDLE_MS = 220;      // quietud (zoom o scroll) antes de pedir el parche
const DETAIL_MAX_PX = 3000;      // tope del lado mayor del parche
const DETAIL_MAX_AREA = 4.5e6;   // tope de área del parche (~18 MB de backing)
const DETAIL_MARGIN = 0.08;      // margen alrededor del viewport (aguanta paneos cortos)
let detailTimer = 0;
let detailSeq = 0;               // invalida los parches en vuelo (cambió el zoom/scroll/doc)

function scheduleDetail() {
  clearTimeout(detailTimer);
  detailTimer = setTimeout(() => { runDetail().catch(e => console.warn('pdf detail:', e)); }, DETAIL_IDLE_MS);
}

// Cancela y suelta el parche de una página (fuera de vista, re-fit, o ya no hace falta).
function dropDetail(wrapper) {
  if (wrapper._detailTask) { try { wrapper._detailTask.cancel(); } catch (e) {} wrapper._detailTask = null; }
  const d = wrapper.querySelector('canvas.pdf-detail');
  if (d) { d.width = d.height = 0; d.remove(); }
  wrapper.dataset.detailKey = '';
}

function dropAllDetail() {
  detailSeq++;
  clearTimeout(detailTimer);
  for (const w of pdfPages()) dropDetail(w);
}

// Recorre las páginas montadas: pinta parche en las visibles que lo necesiten y suelta el
// de las que no. Secuencial a propósito — un solo render de pdf.js a la vez.
async function runDetail() {
  const container = document.getElementById('pdf-container');
  if (!pdfDoc || !container) return;
  if (zoomPreviewing) { scheduleDetail(); return; }   // mitad de un gesto: las medidas mienten
  const seq = ++detailSeq;
  const cr = container.getBoundingClientRect();
  const need = zoom * (window.devicePixelRatio || 1);  // px de backing por unidad fit que pide el zoom
  for (const w of pdfPages()) {
    if (seq !== detailSeq) return;
    if (!w.dataset.rendered) continue;
    const r = w.getBoundingClientRect();
    const vis = {
      top: Math.max(r.top, cr.top), bottom: Math.min(r.bottom, cr.bottom),
      left: Math.max(r.left, cr.left), right: Math.min(r.right, cr.right),
    };
    const rbase = parseFloat(w.dataset.rratio || '0');
    // Fuera de vista, o el base ya da resolución de sobra → no gastar memoria.
    if (vis.bottom - vis.top < 1 || vis.right - vis.left < 1 || !rbase || need <= rbase * 1.05) {
      dropDetail(w);
      continue;
    }
    await renderDetail(w, r, vis, need, seq);
  }
}

async function renderDetail(wrapper, wr, vis, need, seq) {
  const num = +wrapper.dataset.page || currentPage;
  const fitw = parseFloat(wrapper.dataset.fitw || '0');
  const fith = parseFloat(wrapper.dataset.fith || '0');
  const basew = parseFloat(wrapper.dataset.basew || '0');
  if (!fitw || !fith || !basew) return;
  const fit = fitw / basew;                 // px CSS por unidad PDF (a zoom 1)

  // Región visible de la página en unidades fit (el sistema del .pdf-scaler), con margen.
  // Con recorte, el borde izquierdo de la CAJA (wr.left) no es el de la página: es la unidad
  // fit `cropOffset(fitw)`. Sin este sumando el parche saldría desplazado justo lo recortado.
  const mx = (vis.right - vis.left) * DETAIL_MARGIN, my = (vis.bottom - vis.top) * DETAIL_MARGIN;
  const ux = Math.max(0, cropOffset(fitw) + (vis.left - mx - wr.left) / zoom);
  const uy = Math.max(0, (vis.top - my - wr.top) / zoom);
  const uw = Math.min((vis.right - vis.left + 2 * mx) / zoom, fitw - ux);
  const uh = Math.min((vis.bottom - vis.top + 2 * my) / zoom, fith - uy);
  if (uw < 1 || uh < 1) return;

  // Resolución del parche: la exacta del zoom, acotada por lado y por área → la memoria del
  // parche NO crece con el zoom (a más zoom, menos página cabe en el mismo viewport).
  const rbase = parseFloat(wrapper.dataset.rratio || '0');
  const r = Math.min(need, DETAIL_MAX_PX / Math.max(uw, uh), Math.sqrt(DETAIL_MAX_AREA / (uw * uh)));
  if (r <= rbase * 1.05) return;            // tras acotar ya no mejora al base

  const key = [num, Math.round(ux), Math.round(uy), Math.round(uw), Math.round(uh), r.toFixed(2)].join(':');
  if (wrapper.dataset.detailKey === key) return;   // ese parche ya está puesto

  const page = await pdfDoc.getPage(num);
  if (seq !== detailSeq) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'pdf-detail';
  canvas.width = Math.max(1, Math.floor(uw * r));
  canvas.height = Math.max(1, Math.floor(uh * r));
  canvas.style.left = ux + 'px';
  canvas.style.top = uy + 'px';
  canvas.style.width = uw + 'px';           // tamaño fit → escala con el scaler
  canvas.style.height = uh + 'px';

  if (wrapper._detailTask) { try { wrapper._detailTask.cancel(); } catch (e) {} }
  // `transform` desplaza el origen antes del viewport: se pide la página entera a la escala
  // del parche pero solo cae en el canvas el rectángulo que interesa (recorte, no reescalado).
  const task = page.render({
    canvasContext: canvas.getContext('2d'),
    viewport: page.getViewport({ scale: fit * r }),
    transform: [1, 0, 0, 1, -ux * r, -uy * r],
  });
  wrapper._detailTask = task;
  try {
    await task.promise;
  } catch (e) {
    canvas.width = canvas.height = 0;
    if (e && e.name === 'RenderingCancelledException') return;
    throw e;
  }
  if (wrapper._detailTask === task) wrapper._detailTask = null;
  const scaler = wrapper.querySelector('.pdf-scaler');
  if (seq !== detailSeq || !scaler) { canvas.width = canvas.height = 0; return; }

  // DOBLE BUFFER, igual que el base: el parche viejo no se quita hasta tener el nuevo listo.
  // Va justo encima del canvas base y DEBAJO de la capa de texto (que debe seguir arriba
  // para poder seleccionar).
  const prev = scaler.querySelector('canvas.pdf-detail');
  if (prev) { scaler.replaceChild(canvas, prev); prev.width = prev.height = 0; }
  else {
    const base = scaler.querySelector('canvas:not(.pdf-detail)');
    scaler.insertBefore(canvas, base ? base.nextSibling : scaler.firstChild);
  }
  wrapper.dataset.detailKey = key;
}

// Página bajo un punto de pantalla (o la más cercana). Es el ANCLA del zoom: su caja escala
// exactamente por el zoom alrededor de su esquina, así que sirve de sistema de referencia
// estable — a diferencia del contenedor, cuyo padding, centrado y huecos no escalan.
function pageAt(clientY) {
  const pages = pdfPages();
  let best = null, bestD = Infinity;
  for (const p of pages) {
    const r = p.getBoundingClientRect();
    const d = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
    if (d < bestD) { bestD = d; best = p; }
    if (d === 0) break;
  }
  return best;
}

// Fija el zoom anclado a un punto de pantalla (client coords). Reposiciona el scroll para
// que ese punto del contenido siga bajo el foco. Sin re-render.
//
// La corrección se MIDE, no se calcula: antes se aplicaba la fórmula "todo escala por ratio
// desde el padding", pero ni el padding, ni el centrado del layer, ni los huecos entre
// páginas escalan igual, y el scroll además se recorta en los bordes. Cada desajuste era un
// saltito al soltar los dedos. Ahora anotamos dónde cae el foco DENTRO de la página ancla,
// horneamos, y corregimos el scroll con la posición real resultante.
export function setZoom(z, focalClient) {
  // Se ancla el scroll al foco moviendo scrollLeft a mano: si venía un eje decidido de un
  // gesto anterior (ADR-034), soltarlo antes o repondría el X justo después de anclarlo.
  AxisLock.release();
  const nz = clampZoom(z);
  const container = document.getElementById('pdf-container');
  if (Math.abs(nz - zoom) < 0.0005 || !container) { zoom = nz; applyCommittedZoom(); return; }
  const cr = container.getBoundingClientRect();
  const fx = focalClient ? focalClient.x : cr.left + container.clientWidth / 2;
  const fy = focalClient ? focalClient.y : cr.top + container.clientHeight / 2;
  const anchor = pageAt(fy);
  if (!anchor) { zoom = nz; applyCommittedZoom(); return; }
  // Punto del contenido bajo el foco, en unidades "a zoom 1" de la página ancla.
  const before = anchor.getBoundingClientRect();
  const ux = (fx - before.left) / zoom, uy = (fy - before.top) / zoom;
  zoom = nz;
  applyCommittedZoom();
  // getBoundingClientRect fuerza el layout: ya son las posiciones nuevas.
  const after = anchor.getBoundingClientRect();
  container.scrollLeft += (after.left + ux * zoom) - fx;
  container.scrollTop  += (after.top  + uy * zoom) - fy;
}
export function resetZoom() { setZoom(1); }

// Síncrono: devuelve la lib SI ya está en memoria. Vale para todo lo que corre
// durante el renderizado, que por definición sucede después de load().
function getPdfjs() {
  if (pdfjsLib) return pdfjsLib;
  // vendor-loader lo deja en window.pdfjsLib al cargarlo.
  pdfjsLib = window.pdfjsLib || null;
  return pdfjsLib;
}

// El único sitio que puede encontrarse la lib SIN cargar es load(): pdf.js ya no viene
// en el arranque, se pide al abrir el primer PDF (ver js/vendor-loader.js).
async function ensurePdfjs() {
  if (getPdfjs()) return pdfjsLib;
  await loadPdfJs();
  return getPdfjs();
}

// Un reintento, y solo uno. El fallo esperable aquí es el arranque EN FRÍO de la lib o de su
// worker —primera apertura de la sesión, red justa, service worker recién actualizado— y eso
// no es culpa del libro. Antes subía como «Error al cargar el archivo PDF» y el libro solo se
// abría reiniciando la app: exactamente lo que hace este reintento, sin salir del libro.
const REINTENTO_MS = 150;
const esperar = () => new Promise((r) => setTimeout(r, REINTENTO_MS));

async function ensurePdfjsConReintento() {
  try {
    return await ensurePdfjs();
  } catch (e) {
    console.warn('pdf.js no cargó; reintento:', e);
    await esperar();
    return ensurePdfjs();
  }
}

// ¿Es una fuente por rangos ({ size, read(a, b) }) en vez de un ArrayBuffer? Ver
// sync/blobs.js · streamingSource: abrir un PDF del sync mientras se descarga.
const esFuente = (x) => !!x && typeof x.read === 'function' && x.size > 0;

// Transporte por rangos para pdf.js: pide solo los bytes que necesita (xref, la página que se
// pinta, sus fuentes). Medido: la página 30 de un libro de 78 MB son ~650 KB en 10 peticiones.
// Un fallo de red se reintenta; si persiste, pdf.js se quedaría esperando para siempre, así
// que se avisa (`reader:pdf-stream-error`) para que app.js saque al usuario con un mensaje.
const RANGO_CHUNK = 64 * 1024;
const RANGO_REINTENTOS = 3;
function transporteDe(lib, src) {
  const tr = new lib.PDFDataRangeTransport(src.size, null);
  tr.requestDataRange = (begin, end) => {
    (async () => {
      for (let n = 0; ; n++) {
        try {
          const bytes = await src.read(begin, end);
          tr.onDataRange(begin, bytes);
          return;
        } catch (e) {
          if (n + 1 >= RANGO_REINTENTOS) {
            console.warn('PDF por rangos: no se pudo leer', begin, end, e);
            window.dispatchEvent(new CustomEvent('reader:pdf-stream-error', { detail: { error: e } }));
            return;
          }
          await new Promise((r) => setTimeout(r, 400 * 2 ** n));
        }
      }
    })();
  };
  return tr;
}

// getDocument con un reintento. pdf.js TRANSFIERE (detacha) el ArrayBuffer que le pasas, así
// que cada intento recibe su propia copia y `source` queda intacto para el siguiente.
async function abrirDocumento(lib, source, onProgress) {
  const intento = () => {
    const loadingTask = esFuente(source)
      ? lib.getDocument({ ...pdfDocOptions(), range: transporteDe(lib, source), length: source.size, rangeChunkSize: RANGO_CHUNK, disableAutoFetch: true, disableStream: true })
      : lib.getDocument({ ...pdfDocOptions(), data: source.slice(0) });
    // TEC1 · Callback de progreso de carga (antes el parámetro estaba sin usar).
    if (typeof onProgress === 'function') {
      loadingTask.onProgress = ({ loaded, total }) => onProgress(total ? loaded / total : 0);
    }
    return loadingTask.promise;
  };
  try {
    return await intento();
  } catch (e) {
    console.warn('pdf.js no abrió el documento; reintento:', e);
    await esperar();
    return intento();
  }
}

// "Cargado" = hay documento Y es el lector que está en pantalla (ver deactivate y el
// gemelo en epub-reader.js).
export function isLoaded() {
  return pdfDoc !== null && active;
}

// Documento pdf.js cargado (para el agente: segment-pdf lo recorre con getTextContent/getOutline).
export function getDocument() {
  return pdfDoc;
}

// Libro al que pertenece el documento abierto (canonicalId de load()). El generador de
// tarjetas visuales lo usa para no extraer figuras del documento de OTRO libro.
export function getBookId() {
  return canonicalId;
}

export function getCurrentPage() {
  return currentPage;
}

export function getTotalPages() {
  return totalPages;
}

// ¿El documento abierto aún se está descargando (abierto por rangos)? Lo que recorre el
// libro entero (segmentar para el agente, contar palabras) espera a `whenComplete()`.
export function isStreaming() {
  return !!enCurso;
}
export function whenComplete() {
  return enCurso || Promise.resolve();
}

// Deja de ser el lector activo (lo llama app.js al abrir un EPUB). Baja la BANDERA, no el
// documento: el agente puede estar recorriéndolo para segmentarlo bajo su propio id, y una
// carga aún en vuelo no debe quedarse sin documento a medias (ver el gemelo en
// epub-reader.js y tests/book-switch.spec.ts).
export function deactivate() {
  teardownScroll();
  canonicalId = null;
  active = false;
  claimSeq++;
}

// `input`: el ArrayBuffer del fichero, o una fuente por rangos { size, read, complete } para
// abrir un PDF mientras se descarga (sync/blobs.js · streamingSource).
export async function load(input, onProgress, bookId = null) {
  canonicalId = bookId || null;
  enCurso = esFuente(input) && input.complete ? input.complete : null;
  if (enCurso) {
    const p = enCurso;
    p.then(() => { if (enCurso === p) enCurso = null; }, () => {});
  }
  const lib = await ensurePdfjsConReintento();
  if (!lib) {
    throw new Error('pdf.js not loaded');
  }

  const mine = ++claimSeq;
  active = true;
  if (pdfDoc) {
    try { pdfDoc.destroy(); } catch(e) { console.warn('pdf destroy error:', e); }
    pdfDoc = null;
  }
  flatOutline = null;

  renderQueue.clear();
  olvidarListas();
  ghosts.clear();               // las miniaturas son del libro que se va
  thumbsGen++;                  // y el generador de fondo del libro anterior se para
  currentPage = 1;
  zoom = 1;                     // cada libro empieza ajustado a ancho
  fitMode = 'page';             // ...y sin recorte, hasta leer lo guardado de ESTE libro
  applyCrop(null);

  const container = document.getElementById('pdf-container');
  container.innerHTML = '';
  // El contenedor es el ÁREA DE SCROLL (block). El centrado y el llenado de ancho los hace
  // #pdf-zoom-layer (flex column, align-items:center). Ponerlo en `flex` aquí lo convertía en
  // flex-item que encogía a su contenido y se pegaba a la izquierda → margen gris a la derecha
  // en pantallas anchas (landscape). Ver CSS de .pdf-container.
  container.style.display = 'block';
  document.getElementById('epub-container').style.display = 'none';

  // TEC1 · pdf.js TRANSFIERE (detacha) el ArrayBuffer que le pasas a getDocument. Si el
  // llamador lo reutiliza después (p. ej. app.js lo guarda en la biblioteca con
  // buffer.slice(0)), petaría sobre un buffer detached y el PDF NO se guardaría. Le
  // pasamos SIEMPRE una copia para que el original del llamador quede intacto — y
  // `abrirDocumento` guarda otra para su reintento, que es lo que hace que un fallo de
  // arranque en frío no eche al usuario del libro.
  const source = esFuente(input) ? input : input.slice(0);
  pdfDoc = await abrirDocumento(lib, source, onProgress);
  totalPages = pdfDoc.numPages;

  // Trasladar lo guardado bajo la huella de pdf.js al id canónico (ver bookKey()).
  try { migrateLegacyKeys(); } catch (e) { console.warn('migración de claves por libro:', e); }

  // Restore last page
  try {
    const k = bookKey();
    if (k) {
      const lastPage = Storage.get('pdfLastPage_' + k);
      if (lastPage && lastPage >= 1 && lastPage <= totalPages) {
        currentPage = lastPage;
      }
    }
  } catch(e) {}

  // Modo de lectura recordado por libro. Un PDF que se abre por PRIMERA vez (sin modo ni página
  // guardados) entra en scroll y se queda así; uno ya leído sin modo guardado sigue paginado,
  // que es como lo leía. Antes, sin modo guardado, se heredaba el del último PDF abierto.
  try {
    const k = bookKey();
    const m = k ? Storage.get('pdfMode_' + k) : null;
    if (m === 'scroll' || m === 'paginated' || m === 'spread') readingMode = m;
    else if (k && Storage.get('pdfLastPage_' + k) == null) {
      readingMode = 'scroll';
      Storage.set('pdfMode_' + k, 'scroll');
    } else readingMode = 'paginated';
  } catch (e) {}

  // Ajuste de ancho recordado por libro (al papel por defecto). El recorte se resuelve
  // ANTES del primer render: entrar sin él y recortar después obligaría a re-rasterizar
  // el documento entero y a mover el scroll delante del usuario.
  try {
    const k = bookKey();
    if (k && Storage.get('pdfFit_' + k) === 'text') {
      fitMode = 'text';
      await ensureCrop();
    }
  } catch (e) { console.warn('recorte de márgenes:', e); }

  await rerender();

  if (claimSeq !== mine) active = false;   // otro lector tomó la pantalla mientras cargaba
  else startThumbs();
  return pdfDoc;
}

// ---- Modo de lectura: paginado vs scroll continuo -------------------------
export function getReadingMode() { return readingMode; }

export async function setReadingMode(mode) {
  if (!['scroll', 'paginated', 'spread'].includes(mode) || mode === readingMode) return;
  readingMode = mode;
  try { const k = bookKey(); if (k) Storage.set('pdfMode_' + k, mode); } catch (e) {}
  await rerender();
  window.dispatchEvent(new CustomEvent('reader:flow-changed'));
}

// ---- Ajuste de ancho: al papel o a la mancha (ADR-033) --------------------
export function getFitMode() { return fitMode; }

// Cambiar de ajuste cambia `fit` (la escala a la que se rasteriza), así que hay que volver
// a pintar: no es un cambio de compositor como el zoom. Se reconstruye por el mismo camino
// que el cambio de modo de lectura, que ya sabe recolocarse en la página actual.
export async function setFitMode(mode) {
  if ((mode !== 'page' && mode !== 'text') || mode === fitMode) return;
  fitMode = mode;
  try { const k = bookKey(); if (k) Storage.set('pdfFit_' + k, mode); } catch (e) {}
  if (mode === 'text') await ensureCrop();
  else applyCrop(null);
  // El zoom que tuvieras era el apaño para llenar el ancho; el recorte ya lo hace. Dejarlo
  // puesto amplía SOBRE el recorte y devuelve el scroll horizontal que veníamos a quitar.
  zoom = 1;
  await rerender();
  window.dispatchEvent(new CustomEvent('reader:flow-changed'));
}

// Ventana de recorte del libro actual: la calculada (y cacheada) o ninguna.
async function ensureCrop() {
  const k = bookKey();
  let win = null;
  try {
    const guardado = k ? Storage.get('pdfCrop_' + k) : null;
    if (guardado && guardado.w > 0) win = guardado;
  } catch (e) {}
  if (!win) {
    win = await computeCrop();
    // Derivado y barato de rehacer: se cachea en local pero NO se sincroniza (ver layout.js).
    try { if (k && win) Storage.set('pdfCrop_' + k, win); } catch (e) {}
  }
  applyCrop(win);
}

// ---- Cálculo del recorte ---------------------------------------------------
// Se mide sobre PÍXELES, no sobre la capa de texto: así funciona igual en un PDF digital,
// en uno escaneado (que no tiene capa de texto) y en uno con figuras a sangre. Se rasteriza
// una muestra de páginas a ~200 px de ancho —calderilla— y se busca la primera y la última
// columna con tinta.
//
// El recorte es UNIFORME para todo el documento a propósito: uno por página haría que la
// anchura bailara al pasar páginas en modo scroll. Y se agrega por PERCENTIL, no por mínimo:
// una sola página a sangre (portada, una lámina) no puede anular el recorte de las otras 300.
const CROP_SAMPLES = 8;          // páginas muestreadas
const CROP_SCAN_W = 200;         // ancho de rasterizado del muestreo, en px
const CROP_PAD = 0.015;          // aire a cada lado, en fracción de ancho (que no roce el texto)
const CROP_MIN_W = 0.5;          // nunca quitar más de la mitad del ancho (red de seguridad)
const CROP_NOOP_W = 0.985;       // por debajo de esto no hay márgenes que quitar

function samplePages() {
  // La portada suele ir a sangre y no dice nada de los márgenes del cuerpo.
  const first = totalPages >= 6 ? 2 : 1;
  const n = Math.min(CROP_SAMPLES, totalPages - first + 1);
  if (n <= 0) return [1];
  const span = totalPages - first;
  const out = new Set();
  for (let i = 0; i < n; i++) out.add(first + Math.round(span * (n === 1 ? 0 : i / (n - 1))));
  return [...out];
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.round(p * (sorted.length - 1));
  return sorted[Math.max(0, Math.min(sorted.length - 1, i))];
}

async function computeCrop() {
  if (!pdfDoc) return null;
  const lefts = [], rights = [];
  for (const n of samplePages()) {
    let b = null;
    try { b = await inkBounds(n); } catch (e) { console.warn('muestreo de márgenes:', e); }
    if (b) { lefts.push(b.left); rights.push(b.right); }
  }
  if (lefts.length < 2) return null;          // sin muestra suficiente, no inventamos nada
  lefts.sort((a, b) => a - b);
  rights.sort((a, b) => a - b);
  let x = Math.max(0, percentile(lefts, 0.15) - CROP_PAD);
  const x1 = Math.min(1, percentile(rights, 0.85) + CROP_PAD);
  let w = x1 - x;
  if (!(w > 0)) return null;
  // Conservador a propósito: si el recorte saliera agresivo, se abre hasta CROP_MIN_W. Una
  // tabla más ancha que la mancha se sigue viendo casi entera, y siempre queda «Página».
  if (w < CROP_MIN_W) {
    x = Math.max(0, x - (CROP_MIN_W - w) / 2);
    w = Math.min(1 - x, CROP_MIN_W);
  }
  if (w >= CROP_NOOP_W) return { x: 0, w: 1 };
  return { x: +x.toFixed(4), w: +w.toFixed(4) };
}

// Primera y última columna con tinta de una página, en fracción de su ancho.
async function inkBounds(num) {
  const page = await pdfDoc.getPage(num);
  const base = page.getViewport({ scale: 1 });
  if (!base.width) return null;
  const vp = page.getViewport({ scale: CROP_SCAN_W / base.width });
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.floor(vp.width));
  cv.height = Math.max(1, Math.floor(vp.height));
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  // Fondo blanco explícito: un PDF sin caja de papel se rasteriza sobre transparente, y
  // entonces "oscuro" y "vacío" serían indistinguibles al leer los píxeles.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, cv.width, cv.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const { data } = ctx.getImageData(0, 0, cv.width, cv.height);
  const n = cv.width * cv.height;
  const lum = new Uint8Array(n);
  const hist = new Uint32Array(256);
  for (let i = 0, p = 0; p < n; i += 4, p++) {
    const l = (data[i] * 77 + data[i + 1] * 151 + data[i + 2] * 28) >> 8;
    lum[p] = l; hist[l]++;
  }
  // Umbral RELATIVO al fondo (su mediana): un escaneo sobre papel gris no es "todo tinta".
  let acc = 0, med = 255;
  for (let l = 0; l < 256; l++) { acc += hist[l]; if (acc * 2 >= n) { med = l; break; } }
  const thr = Math.min(med - 18, 235);
  const W = cv.width, H = cv.height;
  let min = W, max = -1;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      if (lum[row + x] <= thr) {
        if (x < min) min = x;
        if (x > max) max = x;
      }
    }
  }
  cv.width = cv.height = 0;                   // suelta el backing del muestreo
  if (max < 0) return null;                   // página en blanco: no opina
  return { left: min / W, right: (max + 1) / W };
}

// Clave de lo que se guarda por libro (última página, modo). El id canónico es el SHA-256
// del fichero, el MISMO que usan biblioteca, subrayados y sync. Antes se usaba la huella de
// pdf.js, que metía la posición en otro espacio de ids: viajaba al proveedor como "libro
// fantasma" sin título y la reconciliación de alias no la alcanzaba. Ver BACKLOG TEC5.
function bookKey() { return canonicalId || fpKey(); }

function fpKey() { try { return pdfDoc && pdfDoc.fingerprints ? pdfDoc.fingerprints[0] : null; } catch { return null; } }

const CLAVES_POR_LIBRO = ['pdfLastPage', 'pdfLastPageAt', 'pdfMode', 'pdfFit', 'pdfCrop'];

// Traslada lo guardado bajo la huella de pdf.js al id canónico, una vez por libro. Gana el
// más reciente por `pdfLastPageAt` —el mismo LWW de escalares que aplica el sync— y la
// clave vieja se BORRA: si se dejara, `buildSnapshot()` la seguiría subiendo como fantasma.
function migrateLegacyKeys() {
  const viejo = fpKey();
  if (!canonicalId || !viejo || viejo === canonicalId) return;
  if (Storage.get('pdfLastPage_' + viejo) != null) {
    const tNuevo = Number(Storage.get('pdfLastPageAt_' + canonicalId)) || 0;
    const tViejo = Number(Storage.get('pdfLastPageAt_' + viejo)) || 0;
    if (tViejo > tNuevo) {
      Storage.set('pdfLastPage_' + canonicalId, Storage.get('pdfLastPage_' + viejo));
      Storage.set('pdfLastPageAt_' + canonicalId, tViejo);
    }
  }
  // Escalares sin sello (modo de lectura, ajuste de ancho): solo se adoptan si aquí no
  // había nada elegido. El recorte cacheado no se traslada: se recalcula solo y es barato.
  for (const p of ['pdfMode', 'pdfFit']) {
    const v = Storage.get(p + '_' + viejo);
    if (v != null && Storage.get(p + '_' + canonicalId) == null) Storage.set(p + '_' + canonicalId, v);
  }
  for (const p of CLAVES_POR_LIBRO) Storage.remove(p + '_' + viejo);
}

// Reconstruye el contenedor según el modo actual (paginado o scroll). Las páginas viven
// dentro de #pdf-zoom-layer (lo que escalamos EN VIVO durante el pinch).
async function rerender() {
  if (!pdfDoc) return;
  teardownScroll();
  olvidarListas();                 // cambian modo/ajuste: lo pintado ya no encaja
  dropAllDetail();                 // se va a vaciar el contenedor: invalida parches en vuelo
  const container = document.getElementById('pdf-container');
  if (!container) return;
  fitWidth = container.clientWidth;
  container.innerHTML = '';
  container.classList.toggle('pdf-scroll', readingMode === 'scroll');
  container.classList.toggle('pdf-spread-mode', spreadOn());
  const layer = document.createElement('div');
  layer.id = 'pdf-zoom-layer';
  container.appendChild(layer);
  ensureZoomHandlers();
  if (readingMode === 'scroll') await renderScroll();
  else if (spreadOn()) await renderSpread(currentPage);
  else await renderPaginated(currentPage);
}

// Re-ajuste al nuevo ancho SIN reconstruir nada: se recalculan las cajas (fit·zoom) sobre los
// mismos elementos y se ancla el scroll a la página que estabas leyendo. El canvas está
// oversampleado, así que mientras tanto se re-escala por CSS y sigue nítido; después se
// re-rasteriza lo que está a la vista (con doble buffer, sin hueco en blanco).
async function refit() {
  const container = document.getElementById('pdf-container');
  if (!pdfDoc || !container) return;
  const avail = container.clientWidth;
  if (!avail || avail === fitWidth) return;   // el alto no afecta al ajuste: nada que hacer
  // Girar el móvil puede cruzar el umbral del pliego en cualquiera de los dos
  // sentidos, y eso no es un reajuste de tamaños: es otro montaje. Se rehace.
  if (spreadOn() !== container.classList.contains('pdf-spread-mode')) {
    await rerender();
    return;
  }
  fitWidth = avail;
  const pages = pdfPages();
  if (!pages.length) return;
  // Cambia `fit`, y los parches están posicionados en unidades fit → dejan de encajar.
  dropAllDetail();
  olvidarListas();                 // y lo pintado por adelantado está a la escala vieja

  // Ancla: la página del borde superior y en qué fracción de ella estás (volver al mismo
  // sitio, no al principio de la página).
  const cr = container.getBoundingClientRect();
  const anchor = pageAt(cr.top + 1) || pages[0];
  const ar = anchor.getBoundingClientRect();
  const fracY = ar.height ? (cr.top - ar.top) / ar.height : 0;

  for (const w of pages) {
    const bw = parseFloat(w.dataset.basew || '0'), bh = parseFloat(w.dataset.baseh || '0');
    if (!bw || !bh) continue;
    const f = fitScale(bw);
    const fw = bw * f, fh = bh * f;
    w.dataset.fitw = String(fw);
    w.dataset.fith = String(fh);
    w.style.setProperty('--scale-factor', String(f));
    const s = w.querySelector('.pdf-scaler');
    if (s) { s.style.width = fw + 'px'; s.style.height = fh + 'px'; }
    const cv = w.querySelector('canvas');
    if (cv) { cv.style.width = Math.floor(fw) + 'px'; cv.style.height = Math.floor(fh) + 'px'; }
  }
  applyCommittedZoom();

  const nr = anchor.getBoundingClientRect();
  container.scrollTop += (nr.top + fracY * nr.height) - cr.top;

  // Solo lo pintado: las demás las repinta el observer perezoso cuando toque.
  for (const w of pages) {
    if (w.dataset.rendered || w.dataset.lienzo) renderInto(w, +w.dataset.page || currentPage);
  }
}

// Re-ajuste pedido desde FUERA del `resize` de la ventana: el tirador de los paneles y la
// apertura/cierre de las barras cambian el ancho del contenedor (por `margin`) sin emitir
// un evento de ventana, así que el PDF se quedaba con el ajuste viejo y la página se salía
// del lector. Debounce corto para no re-rasterizar en cada frame del arrastre.
let refitTimer = 0;
export function resize() {
  clearTimeout(refitTimer);
  refitTimer = setTimeout(refit, 150);
}

// Gestos de zoom. Todas las rutas comparten el mismo preview EN VIVO: durante el gesto
// solo se escala #pdf-zoom-layer con transform (GPU, sin reflow) y al terminar se hornea
// con setZoom (cajas + scroll anclado al foco). Rutas:
//   - Pinch de 2 dedos (táctil). 1 dedo = scroll/selección NATIVOS (no se tocan).
//   - Ctrl/⌘+rueda y pinch de trackpad (Chrome/Edge/Firefox lo emiten como wheel con
//     ctrlKey): factor exponencial proporcional a deltaY, horneado al acabar la ráfaga.
//   - Pinch de trackpad en Safari (no emite wheel+ctrlKey; usa gesturestart/change/end).
function ensureZoomHandlers() {
  if (zoomHandlersReady) return;
  const container = document.getElementById('pdf-container');
  if (!container) return;
  zoomHandlersReady = true;
  AxisLock.install(container);          // eje dominante por gesto (ADR-034)

  // ---- Preview en vivo compartido -----------------------------------------
  // preview.target = zoom objetivo acumulado; el layer muestra target/zoom (relativo
  // al horneado). El foco (fx,fy) se fija al empezar el gesto.
  let preview = null;                    // { target, fx, fy }
  let wheelTimer = 0;

  const startPreview = (fx, fy) => {
    if (preview) return;
    // Durante el gesto las medidas son las del transform en vivo, no las del zoom horneado:
    // cualquier parche pedido ahora saldría recortado por el sitio equivocado.
    zoomPreviewing = true;
    clearTimeout(detailTimer);
    const layer = zoomLayer();
    if (layer) {                         // origen del preview en el foco (layer aún en identidad)
      const r = layer.getBoundingClientRect();
      layer.style.transformOrigin = `${fx - r.left}px ${fy - r.top}px`;
      layer.style.willChange = 'transform';
    }
    preview = { target: zoom, fx, fy };
  };
  const updatePreview = (target) => {
    if (!preview) return;
    preview.target = clampZoom(target);
    const layer = zoomLayer();
    if (layer) layer.style.transform = `scale(${preview.target / zoom})`;
  };
  const commitPreview = () => {
    clearTimeout(wheelTimer);
    zoomPreviewing = false;
    if (!preview) return;
    const { target, fx, fy } = preview;
    preview = null;
    const layer = zoomLayer();
    if (layer) { layer.style.transform = ''; layer.style.willChange = ''; }
    setZoom(target, { x: fx, y: fy });   // hornea + ancla el scroll al foco
  };

  // ---- Pinch táctil (2 dedos) ----------------------------------------------
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  let pinching = false, startDist = 0, startZoom = 1;

  container.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      commitPreview();                   // cierra una ráfaga de rueda a medias, si la había
      pinching = true; startDist = dist(e.touches); startZoom = zoom;
      startPreview((e.touches[0].clientX + e.touches[1].clientX) / 2,
                   (e.touches[0].clientY + e.touches[1].clientY) / 2);
    }
  }, { passive: true });

  container.addEventListener('touchmove', (e) => {
    if (!pinching || e.touches.length !== 2) return;
    e.preventDefault();                  // corta el paneo/zoom nativo de 2 dedos
    updatePreview(startZoom * (dist(e.touches) / (startDist || 1)));
  }, { passive: false });

  const endPinch = () => {
    if (!pinching) return;
    pinching = false;
    commitPreview();
  };
  container.addEventListener('touchend', endPinch);
  container.addEventListener('touchcancel', endPinch);

  // ---- Rueda / pinch de trackpad (wheel con ctrlKey) ------------------------
  const WHEEL_IDLE_MS = 140;             // sin eventos este tiempo → fin de ráfaga, hornear
  container.addEventListener('wheel', (e) => {
    if ((!e.ctrlKey && !e.metaKey) || pinching) return;
    e.preventDefault();
    // deltaMode: 0 = píxeles (trackpad y Chrome), 1 = líneas (Firefox + ratón), 2 = páginas.
    // Normalizado a píxeles, el factor exponencial es proporcional al gesto: el pinch de
    // trackpad (ráfagas de Δ pequeños) queda suave y dosificable, y una muesca de rueda
    // clásica (|Δ|≈100 px) da ~1.28×.
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
    if (!dy) return;
    if (!preview) startPreview(e.clientX, e.clientY);
    updatePreview(preview.target * Math.exp(-dy * 0.0025));
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(commitPreview, WHEEL_IDLE_MS);
  }, { passive: false });

  // ---- Pinch de trackpad en Safari ------------------------------------------
  // e.scale es el factor acumulado del gesto. En iOS estos eventos disparan ADEMÁS de los
  // touch events: el guard `pinching` evita manejar el gesto dos veces.
  let gestureBase = 1;
  container.addEventListener('gesturestart', (e) => {
    if (pinching) return;
    e.preventDefault();                  // corta el zoom nativo de página completa
    commitPreview();
    gestureBase = zoom;
    startPreview(e.clientX, e.clientY);
  });
  container.addEventListener('gesturechange', (e) => {
    if (pinching || !preview) return;
    e.preventDefault();
    updatePreview(gestureBase * e.scale);
  });
  container.addEventListener('gestureend', (e) => {
    if (pinching) return;
    e.preventDefault();
    commitPreview();
  });

  // Al rotar/redimensionar cambia el ancho disponible → recomputar el ajuste (re-fit).
  //
  // Solo importa el ANCHO: `fitScale` no mira el alto. En móvil el alto cambia
  // constantemente (la barra de URL se pliega al hacer scroll, y al ampliar con dos dedos),
  // y cada uno de esos avisos disparaba un rerender() completo — el contenedor se vaciaba y
  // la vista saltaba al principio de la página. Justo el "se recarga y me mueve la vista".
  let rt = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(refit, 200);
  });
}

// Modo paginado: un único wrapper reutilizado (comportamiento clásico).
// ---- Páginas pintadas por adelantado ----------------------------------------
//
// Pasar página costaba lo que cuesta rasterizarla: ~376 ms en una revista, y el
// doble en pliego porque son dos hojas. Ese tiempo no se puede bajar (es el
// decodificado de las imágenes, ver la cabecera de la cola de render), pero SÍ
// se puede pagar antes: mientras lees una página no se está usando el worker
// para nada.
//
// Así que al acabar de pintar se deja pintada la SIGUIENTE en un wrapper suelto,
// fuera del DOM, y pasar página pasa a ser colgarlo — sin render, sin espera. La
// que se va no se tira: se guarda igual, así que volver atrás también es
// instantáneo.
const listas = new Map();       // nº de página → wrapper ya pintado, fuera del DOM
// Cada wrapper guardado retiene su canvas —en un móvil, unos 13 MB— así que el
// techo es el justo: el siguiente y el anterior. En pliego son dos hojas cada
// uno, de la mitad de ancho (y por tanto de la cuarta parte de píxeles).
const maxListas = () => (spreadOn() ? 4 : 2);
let listasSeq = 0;              // invalida un prefetch en vuelo (el lector se movió)
let listasTimer = 0;

function olvidarListas() {
  listasSeq++;
  clearTimeout(listasTimer);
  for (const w of listas.values()) freeWrapper(w);   // deja su miniatura y suelta el canvas
  listas.clear();
}

// Se queda con las MAX_LISTAS más cercanas a la página actual; el resto fuera.
function podarListas() {
  const tope = maxListas();
  if (listas.size <= tope) return;
  const orden = [...listas.keys()].sort((a, b) => Math.abs(a - currentPage) - Math.abs(b - currentPage));
  for (const n of orden.slice(tope)) {
    freeWrapper(listas.get(n));
    listas.delete(n);
  }
}

// Guarda un wrapper que sale de pantalla por si se vuelve a él.
//
// Lo PRIMERO es sacarlo del DOM, pase lo que pase después: si se queda colgado
// —porque no estaba pintado, o porque esa página ya la teníamos guardada— deja
// una hoja vacía junto a la que sí toca. En pliego eso es una tercera hoja en
// blanco a la derecha; en paginado, dos páginas apiladas.
function guardarLista(wrapper) {
  wrapper.remove();
  const n = +wrapper.dataset.page;
  if (!n || !wrapper.dataset.rendered || listas.has(n)) { freeWrapper(wrapper); return; }
  listas.set(n, wrapper);
  podarListas();
}

// Coge una página ya pintada, lista para colgar. Se le re-aplica el layout
// porque el zoom pudo cambiar mientras esperaba fuera (el zoom no re-rasteriza:
// solo mueve cajas, ver applyCommittedZoom).
function cogerLista(n) {
  const w = listas.get(n);
  if (!w) return null;
  listas.delete(n);
  layoutWrapper(w);
  return w;
}

// Qué páginas conviene tener listas: el pliego (o la página) siguiente y el
// anterior. En ese orden — hacia delante es a donde va casi todo el mundo.
function vecinas() {
  const out = [];
  if (spreadOn()) {
    const izq = spreadLeft(currentPage);
    const sig = izq === 1 ? 2 : izq + 2;
    const ant = izq === 1 ? 0 : (izq === 2 ? 1 : izq - 2);
    for (const p of [sig, ant]) if (p >= 1) out.push(...spreadPair(p).filter(n => n && n <= totalPages));
  } else {
    if (currentPage < totalPages) out.push(currentPage + 1);
    if (currentPage > 1) out.push(currentPage - 1);
  }
  return out.filter(n => !listas.has(n));
}

// Pinta las vecinas, de una en una y en silencio. El rebote es corto —lo justo
// para no arrancar encima del render que acaba de terminar— porque cada
// milisegundo que se retrasa es un milisegundo que le falta al prefetch para
// llegar a tiempo al siguiente pase.
function prefetchVecinas() {
  if (readingMode === 'scroll') return;
  clearTimeout(listasTimer);
  listasTimer = setTimeout(async () => {
    const seq = ++listasSeq;
    for (const n of vecinas()) {
      const w = document.createElement('div');
      w.className = 'pdf-page';
      try {
        await renderInto(w, n, { anunciar: false });
      } catch (e) {
        freeWrapper(w);
        return;
      }
      // El lector se movió mientras se pintaba: puede que esta página ya no
      // pinte nada, pero guardarla es gratis y podarListas decide.
      if (seq !== listasSeq) { freeWrapper(w); return; }
      listas.set(n, w);
      podarListas();
    }
  }, 60);
}

// Pinta el pliego de `num`: dos hojas en fila, cada una un .pdf-page normal (con
// su canvas, su capa de texto y sus subrayados), así que todo lo que ya sabía
// trabajar sobre una página —citas, búsqueda, selección— sigue funcionando sin
// enterarse de que ahora hay dos.
async function renderSpread(num) {
  const layer = zoomLayer();
  const [left, right] = spreadPair(num);
  let row = layer.querySelector('.pdf-spread');
  if (!row) {
    layer.innerHTML = '';
    row = document.createElement('div');
    row.className = 'pdf-spread';
    layer.appendChild(row);
  }
  const hojas = [left, right].filter(n => n !== null);
  // Las que salen de pantalla se guardan por si se vuelve a ellas.
  for (const w of Array.from(row.querySelectorAll('.pdf-page'))) {
    if (!hojas.includes(+w.dataset.page)) guardarLista(w);
  }
  // Las dos hojas se piden A LA VEZ: el decodificado de imagen del navegador es
  // paralelo, así que el pliego entero cuesta menos que las dos por separado
  // (medido: 637 ms contra 954). Y aparece de una pieza, que es como se mira un
  // pliego — media hoja pintada y la otra en blanco se lee como un error.
  // Las que ya venían pintadas se cuelgan sin pasar por pdf.js.
  const pendientes = [];
  for (let i = 0; i < hojas.length; i++) {
    const n = hojas[i];
    let w = row.querySelector(`.pdf-page[data-page="${n}"]`) || cogerLista(n);
    const yaEstaba = !!(w && w.dataset.rendered);
    if (!w) { w = document.createElement('div'); w.className = 'pdf-page'; }
    if (w.parentNode !== row || row.children[i] !== w) row.insertBefore(w, row.children[i] || null);
    if (yaEstaba) anunciarPintada(n);
    else pendientes.push(renderInto(w, n));
  }
  if (pendientes.length) await Promise.all(pendientes);
  setCurrentPage(num);
  prefetchVecinas();
}

// Lo que renderInto hace al terminar, para una página que ya venía pintada: los
// subrayados hay que volver a pedirlos (su capa se fue con el wrapper) y el
// parche de detalle se decide con el zoom de AHORA.
function anunciarPintada(num) {
  scheduleDetail();
  window.dispatchEvent(new CustomEvent('reader:pdf-page-rendered', { detail: { page: num } }));
}

async function renderPaginated(num) {
  const layer = zoomLayer();
  const actual = layer.querySelector('.pdf-page');
  const lista = cogerLista(num);
  if (lista) {
    // Ya estaba pintada: colgarla es todo el trabajo que queda.
    if (actual) guardarLista(actual);
    layer.appendChild(lista);
    setCurrentPage(num);
    anunciarPintada(num);
    prefetchVecinas();
    return;
  }
  let wrapper = actual;
  if (!wrapper) {
    wrapper = document.createElement('div');
    wrapper.className = 'pdf-page';
    layer.appendChild(wrapper);
  }
  await renderInto(wrapper, num);
  setCurrentPage(num);
  prefetchVecinas();
}

// Modo scroll: todas las páginas apiladas en vertical, con render PEREZOSO (solo las
// cercanas al viewport se pintan; las lejanas se liberan) para no reventar memoria con
// cientos de canvas HiDPI.
async function renderScroll() {
  const container = document.getElementById('pdf-container');
  const layer = zoomLayer();
  // Aspecto FIT (a zoom 1) de la página 1 para dimensionar los placeholders.
  let w = 600, h = 800, bw = 0, bh = 0;
  try {
    const p1 = await pdfDoc.getPage(1);
    const base = p1.getViewport({ scale: 1 });
    bw = base.width; bh = base.height;
    const vp = p1.getViewport({ scale: fitScale(bw) });
    w = vp.width; h = vp.height;
  } catch (e) {}

  for (let n = 1; n <= totalPages; n++) {
    const wrapper = document.createElement('div');
    wrapper.className = 'pdf-page';
    wrapper.dataset.page = String(n);
    wrapper.dataset.fitw = String(w);
    wrapper.dataset.fith = String(h);
    // Tamaño SIN escalar: deja re-calcular el ajuste al cambiar el ancho sin volver a pdf.js.
    if (bw && bh) { wrapper.dataset.basew = String(bw); wrapper.dataset.baseh = String(bh); }
    layoutWrapper(wrapper);
    layer.appendChild(wrapper);
  }

  cercanas.clear();
  lazyObserver = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const wrapper = e.target;
      if (e.isIntersecting) {
        cercanas.add(wrapper);
        if (!wrapper.dataset.rendered) {
          prepGhost(wrapper);   // la miniatura YA; el canvas, cuando le toque turno
          enqueueRender(wrapper);
        }
      } else {
        cercanas.delete(wrapper);
        renderQueue.delete(wrapper);        // ya no importa: que no gaste turno
        if (wrapper.dataset.rendered || wrapper.dataset.lienzo) freeWrapper(wrapper);
      }
    }
  }, { root: container, rootMargin: '150% 0px' });
  container.querySelectorAll('.pdf-page').forEach(el => lazyObserver.observe(el));

  container.addEventListener('scroll', onScroll, { passive: true });

  // Posicionar en la última página vista y refrescar UI.
  const target = layer.querySelector(`.pdf-page[data-page="${currentPage}"]`);
  if (target) { const cr = container.getBoundingClientRect(), tr = target.getBoundingClientRect(); container.scrollTop += tr.top - cr.top; }
  setCurrentPage(currentPage);
}

// Página actual en modo scroll = la más centrada en el viewport (throttle con rAF).
//
// Se mide SOLO lo que el IntersectionObserver dice que está cerca, no las `.pdf-page` del
// documento entero. Antes eran un querySelectorAll y un getBoundingClientRect por página
// en CADA frame de scroll: en un PDF de 600 páginas, 600 reflows forzados por frame para
// averiguar cuál está en el centro. El observer ya lleva esa cuenta (con rootMargin 150%,
// así que la centrada está siempre en el conjunto) y sale gratis.
function onScroll() {
  lastScrollAt = Date.now();      // el generador de miniaturas espera a que pare
  medirVelocidad();
  if (scrollRaf) return;
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    // Guardia de salto programático: el observer aún no entregó el lote nuevo; derivar
    // la página centrada ahora usaría cercanas rancias y desharía el salto.
    if (Date.now() < jumpGuardUntil) return;
    const container = document.getElementById('pdf-container');
    if (!container) return;
    const cr = container.getBoundingClientRect();
    const midY = cr.top + container.clientHeight / 2;
    let best = currentPage, bestD = Infinity;
    // Si el observer aún no ha entregado su primer lote, se mira todo (una vez).
    const candidatas = cercanas.size ? cercanas : container.querySelectorAll('.pdf-page');
    for (const el of candidatas) {
      const r = el.getBoundingClientRect();
      const c = r.top + r.height / 2;
      const d = Math.abs(c - midY);
      if (d < bestD) { bestD = d; best = +el.dataset.page; }
    }
    if (best !== currentPage) setCurrentPage(best);
    scheduleDetail();     // al parar el paneo, recubrir lo que ahora se ve
  });
}

function teardownScroll() {
  const container = document.getElementById('pdf-container');
  cercanas.clear();
  renderQueue.clear();
  if (lazyObserver) { try { lazyObserver.disconnect(); } catch (e) {} lazyObserver = null; }
  if (container) container.removeEventListener('scroll', onScroll);
}

// ---- Cola de render ---------------------------------------------------------

function enqueueRender(wrapper) {
  if (wrapper.dataset.rendered) return;
  renderQueue.add(wrapper);
  pumpRenderQueue();
}

// ---- Al parar: primero los lienzos, luego las capas ---------------------------
// Al parar en páginas sin pintar, cada una pasaba por canvas → capa de texto → enlaces →
// subrayados antes de empezar la siguiente. Medido en móvil (dpr 2,6, CPU ×4, PDF reales):
// el canvas son 45-75 ms, pero la capa de texto 55-100 ms y lo de después ~70 ms más, así
// que la segunda página visible esperaba ~200 ms de cosas que no se ven. Ahora la página
// pasa a la vista con su canvas (fase «lienzo») y las capas se ponen cuando ya no queda
// ninguna visible sin canvas. Un borrador a menos resolución no compensaba: lo caro es la
// lista de operadores de pdf.js, igual a cualquier escala (borrador 50-60 ms, bueno 63-75).
function aLaVista(w, cr) {
  const r = w.getBoundingClientRect();
  return r.bottom > cr.top && r.top < cr.bottom;
}

function masCentrada(lista, cr, midY) {
  let best = null, bestD = Infinity;
  for (const w of lista) {
    const r = w.getBoundingClientRect();
    const d = Math.abs(r.top + r.height / 2 - midY);
    if (d < bestD) { bestD = d; best = w; }
  }
  return best;
}

// Lo siguiente: el lienzo de una visible que no lo tiene; si no queda, las capas de una que
// ya lo tiene; y si tampoco, el lienzo de la pendiente más centrada (las de fuera de la vista).
function siguienteRender() {
  const container = document.getElementById('pdf-container');
  if (!container) return null;
  const cr = container.getBoundingClientRect();
  const midY = cr.top + container.clientHeight / 2;
  const pend = [...renderQueue];
  const visible = masCentrada(pend.filter((w) => !w.dataset.lienzo && aLaVista(w, cr)), cr, midY);
  if (visible) return { wrapper: visible, fase: 'lienzo' };
  const capas = masCentrada(pend.filter((w) => w.dataset.lienzo), cr, midY);
  if (capas) return { wrapper: capas, fase: 'capas' };
  const resto = masCentrada(pend, cr, midY);
  return resto && { wrapper: resto, fase: 'lienzo' };
}

// De una en una: pdf.js serializa igual en su worker, y hacerlo aquí es lo que
// permite reordenar entre página y página en vez de comerse la cola entera en el
// orden en que se pidió.
async function pumpRenderQueue() {
  if (renderRunning) return;
  renderRunning = true;
  try {
    for (;;) {
      // En pleno tirón no se pinta: lo que se empezara ahora ya habría pasado de largo al
      // acabar, y la página en la que el usuario PARA tendría que esperar a que termine.
      // Mientras tanto se ven las miniaturas; se arranca en cuanto el scroll afloja.
      while (Date.now() < tironHasta) await dormir(TIRON_MS);
      const sig = siguienteRender();
      if (!sig) break;
      const { wrapper, fase } = sig;
      // Tras el lienzo la página sigue en la cola: le faltan las capas.
      if (fase === 'capas') renderQueue.delete(wrapper);
      // Dejó de estar cerca (o ya la pintó otro camino) mientras esperaba turno.
      if (!wrapper.isConnected || wrapper.dataset.rendered || !cercanas.has(wrapper)) { renderQueue.delete(wrapper); continue; }
      try {
        if (fase === 'capas') await ponerCapas(wrapper);
        else await renderInto(wrapper, +wrapper.dataset.page || currentPage, { soloLienzo: true });
      } catch (e) {
        renderQueue.delete(wrapper);
        console.warn('No se pudo pintar la página', wrapper.dataset.page, e);
      }
    }
  } finally {
    renderRunning = false;
  }
}

// ---- Miniatura de respaldo ---------------------------------------------------

// Guarda una miniatura del canvas que se va a liberar y la deja puesta de fondo.
function keepGhost(wrapper) {
  const canvas = wrapper.querySelector('canvas:not(.pdf-detail)');
  const n = +wrapper.dataset.page;
  if (n && canvas && canvas.width > 1 && !ghosts.has(n)) {
    try {
      const th = Math.max(1, Math.round(canvas.height * (GHOST_W / canvas.width)));
      const small = document.createElement('canvas');
      small.width = GHOST_W; small.height = th;
      small.getContext('2d').drawImage(canvas, 0, 0, GHOST_W, th);
      rememberGhost(n, small.toDataURL('image/jpeg', GHOST_Q));
      small.width = small.height = 0;
    } catch (e) { /* canvas no exportable: sin miniatura, como antes */ }
  }
  showGhost(wrapper);
}

// Pone la miniatura de fondo del scaler. Va DEBAJO del canvas real (que es
// opaco), así que no hace falta quitarla cuando el bueno llega.
function showGhost(wrapper) {
  const scaler = wrapper.querySelector('.pdf-scaler');
  if (!scaler) return;
  const url = ghosts.get(+wrapper.dataset.page);
  // Se BORRA si esta página no tiene miniatura: en paginado el wrapper se
  // reutiliza de una página a la siguiente, así que dejarla puesta enseñaba la
  // página anterior borrosa debajo de la que estabas esperando.
  scaler.style.backgroundImage = url ? `url(${url})` : '';
  if (url) scaler.style.backgroundSize = '100% 100%';
}

const GHOST_Q = 0.6;             // calidad JPEG de la miniatura

function rememberGhost(n, url) {
  if (!n || !url) return;
  if (ghosts.size >= GHOST_MAX && !ghosts.has(n)) ghosts.delete(ghosts.keys().next().value);
  ghosts.set(n, url);
  if (canonicalId) Thumbs.save(canonicalId, n, url);
}

// Miniatura de una página AÚN SIN PINTAR, en cuanto entra en el margen del observer. Antes
// solo salía dentro de renderInto, es decir, cuando la cola le daba turno: en un tirón, las
// que esperaban detrás de otra se veían en blanco aunque su miniatura existiera. El scaler
// se crea con el tamaño del hueco (el de la página 1); renderInto lo corrige al pintar.
function prepGhost(wrapper) {
  if (!wrapper || wrapper.dataset.rendered || !ghosts.has(+wrapper.dataset.page)) return;
  let scaler = wrapper.querySelector('.pdf-scaler');
  if (!scaler) {
    const fw = parseFloat(wrapper.dataset.fitw || '0'), fh = parseFloat(wrapper.dataset.fith || '0');
    if (!fw || !fh) return;
    scaler = document.createElement('div');
    scaler.className = 'pdf-scaler';
    scaler.style.width = fw + 'px';
    scaler.style.height = fh + 'px';
    wrapper.appendChild(scaler);
    layoutWrapper(wrapper);
  }
  showGhost(wrapper);
}

// ---- Generador de miniaturas en segundo plano --------------------------------
//
// Pinta a GHOST_W las páginas que no tienen miniatura, empezando por las que vienen
// detrás de la actual (el sentido de lectura) y alternando con las de antes. Solo trabaja
// con el lector QUIETO: sin scroll reciente, sin cola de render y sin gesto de zoom; y si
// arranca un render de verdad mientras pinta una, la cancela (renderInto → cancelThumb).
// Cada miniatura en frío cuesta lo que decodificar la página (50-350 ms), así que se hace
// UNA vez por libro y dispositivo: las guardadas se reponen al abrir (pdf-thumbs.js).
const THUMB_QUIET_MS = 700;

// ---- Tirón de scroll -----------------------------------------------------------
// Por encima de TIRON_VH pantallas por segundo el rasterizado no puede seguir (una página
// cuesta 50-350 ms) y pintar solo retrasa la página en la que se para: medido a 6.000 px/s,
// 0,4-0,8 s hasta verla nítida. Leer o bajar con calma queda muy por debajo del umbral.
const TIRON_VH = 4;              // pantallas por segundo
const TIRON_MS = 90;             // cuánto dura la marca tras el último evento rápido
let tironHasta = 0;
let lastScrollTop = 0, lastScrollT = 0;

function medirVelocidad() {
  const c = document.getElementById('pdf-container');
  if (!c) return;
  const now = performance.now();
  const dt = now - lastScrollT;
  const dy = Math.abs(c.scrollTop - lastScrollTop);
  lastScrollTop = c.scrollTop; lastScrollT = now;
  // Un salto programático (goTo, índice) llega como UN evento con un dy enorme: no es un
  // tirón, y frenar la cola ahí retrasaría justo la página a la que se salta.
  if (!(dt > 0) || dt > 200 || Date.now() < jumpGuardUntil) return;
  const vh = c.clientHeight || 1;
  if ((dy / vh) / (dt / 1000) > TIRON_VH) tironHasta = Date.now() + TIRON_MS;
}      // quietud de scroll antes de ponerse a trabajar
let thumbsGen = 0;               // invalida el generador del libro anterior
// Descarga en curso del documento abierto por rangos (promesa del fichero entero) o null. Lo
// que recorre el libro entero —las miniaturas— espera a que acabe: por rangos, recorrerlo
// sería bajarlo a trozos en paralelo con la descarga de verdad.
let enCurso = null;
let thumbTask = null;            // render de miniatura en curso (cancelable)
let lastScrollAt = 0;

function cancelThumb() {
  if (thumbTask) { try { thumbTask.cancel(); } catch (e) {} }
}

const esperarOcio = () => new Promise((r) => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => r(), { timeout: 1000 });
  else setTimeout(r, 200);
});
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function thumbsOcupado() {
  return renderRunning || renderQueue.size > 0 || zoomPreviewing ||
    Date.now() - lastScrollAt < THUMB_QUIET_MS ||
    (typeof document !== 'undefined' && document.hidden);
}

// Siguiente página sin miniatura: la actual y las de delante primero, una de detrás por
// cada dos de delante.
function siguienteSinMiniatura() {
  const cur = currentPage || 1;
  for (let d = 0; d <= totalPages; d++) {
    const fwd = cur + d;
    if (fwd <= totalPages && !ghosts.has(fwd)) return fwd;
    if (d % 2 === 0 && d > 0) {
      const back = cur - d / 2;
      if (back >= 1 && !ghosts.has(back)) return back;
    }
    if (fwd > totalPages && cur - d / 2 < 1) break;
  }
  for (let n = 1; n <= totalPages; n++) if (!ghosts.has(n)) return n;
  return 0;
}

// Una página pintada en pantalla ahora mismo (canvas base con backing), si la hay.
function canvasPintado(n) {
  const layer = zoomLayer();
  const w = layer && layer.querySelector(`.pdf-page[data-page="${n}"]`);
  if (!w || !w.dataset.rendered) return null;
  const cv = w.querySelector('canvas:not(.pdf-detail)');
  return cv && cv.width > 1 ? cv : null;
}

function aJpeg(source, sw, sh) {
  const th = Math.max(1, Math.round(sh * (GHOST_W / sw)));
  const small = document.createElement('canvas');
  small.width = GHOST_W; small.height = th;
  const ctx = small.getContext('2d');
  // Fondo blanco: un PDF sin caja de papel sale transparente, y el JPEG lo volvería negro.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, GHOST_W, th);
  ctx.drawImage(source, 0, 0, GHOST_W, th);
  const url = small.toDataURL('image/jpeg', GHOST_Q);
  small.width = small.height = 0;
  return url;
}

async function miniaturaDe(n, doc) {
  // Si ya está pintada, sale de su canvas por ~1 ms en vez de volver a decodificarla.
  const cv = canvasPintado(n);
  if (cv) return aJpeg(cv, cv.width, cv.height);
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  if (!base.width) return null;
  const vp = page.getViewport({ scale: GHOST_W / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = GHOST_W;
  canvas.height = Math.max(1, Math.round(vp.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const task = page.render({ canvasContext: ctx, viewport: vp });
  thumbTask = task;
  try {
    await task.promise;
  } finally {
    if (thumbTask === task) thumbTask = null;
  }
  const url = canvas.toDataURL('image/jpeg', GHOST_Q);
  canvas.width = canvas.height = 0;
  // Suelta las imágenes decodificadas de una página que nadie está viendo: el generador
  // recorre el libro entero y si no, se quedarían todas en memoria. Con un render
  // pendiente cleanup() no hace nada, así que no puede romper la página en pantalla.
  if (!canvasPintado(n)) { try { page.cleanup(); } catch (e) {} }
  return url;
}

async function startThumbs() {
  const gen = ++thumbsGen;
  const doc = pdfDoc;
  const id = canonicalId;
  const vivo = () => gen === thumbsGen && pdfDoc === doc && active;
  if (enCurso) {
    try { await enCurso; } catch (e) { return; }
    if (!vivo()) return;
  }
  // Las guardadas, primero: son las que cubren el tirón desde el primer segundo.
  if (id) {
    const saved = await Thumbs.load(id);
    if (!vivo()) return;
    for (const [n, url] of saved) if (!ghosts.has(n) && n <= totalPages) ghosts.set(n, url);
    for (const w of cercanas) prepGhost(w);
  }
  let fallos = 0;
  while (vivo() && ghosts.size < Math.min(GHOST_MAX, totalPages)) {
    await esperarOcio();
    if (!vivo()) break;
    if (thumbsOcupado()) { await dormir(250); continue; }
    const n = siguienteSinMiniatura();
    if (!n) break;
    let url;
    try {
      url = await miniaturaDe(n, doc);
    } catch (e) {
      // Cancelada por un render de verdad: se reintenta luego. Otro fallo (página rota),
      // se marca con un hueco para no atascarse en ella.
      if (e && e.name === 'RenderingCancelledException') continue;
      if (++fallos > 20) break;
      ghosts.set(n, '');
      continue;
    }
    if (!vivo()) break;
    if (url) {
      rememberGhost(n, url);
      // Si su hueco está a la vista o cerca y aún sin pintar, que la enseñe ya.
      for (const w of cercanas) if (+w.dataset.page === n) prepGhost(w);
    }
  }
  Thumbs.flush();
}

// Libera el canvas/capas de una página fuera de vista (memoria acotada en scroll).
function freeWrapper(wrapper) {
  if (wrapper._renderTask) { try { wrapper._renderTask.cancel(); } catch (e) {} wrapper._renderTask = null; }
  keepGhost(wrapper);       // ANTES de borrar el canvas: es de donde sale
  dropDetail(wrapper);
  const canvas = wrapper.querySelector('canvas');
  if (canvas) { canvas.width = 0; canvas.height = 0; }
  const tl = wrapper.querySelector('.textLayer'); if (tl) tl.innerHTML = '';
  const ll = wrapper.querySelector('.pdf-link-layer'); if (ll) ll.innerHTML = '';
  const hl = wrapper.querySelector('.pdf-hl-layer'); if (hl) hl.innerHTML = '';
  wrapper.dataset.rendered = '';
  wrapper.dataset.lienzo = '';
  wrapper._capas = null;
}

// Renderiza una página (canvas HiDPI + capa de texto) en un wrapper dado. Común a ambos
// modos. Cancela el render en curso DEL PROPIO wrapper (evita el crash de doble render()).
async function renderInto(wrapper, num, { anunciar = true, soloLienzo = false } = {}) {
  if (!pdfDoc) return;
  cancelThumb();          // el render que el usuario espera va antes que una miniatura
  const page = await pdfDoc.getPage(num);
  const base = page.getViewport({ scale: 1 });
  const fit = fitScale(base.width);
  const viewport = page.getViewport({ scale: fit });          // tamaño FIT (a zoom 1)
  // El canvas se pinta OVERSAMPLEADO (fit·sobremuestreo()·dpr), con tope del lado mayor, para
  // que al ampliar por CSS siga nítido sin re-render. Se MUESTRA a tamaño fit.
  const dpr = window.devicePixelRatio || 1;
  let renderScale = fit * sobremuestreo() * dpr;
  const longest = Math.max(base.width, base.height) * renderScale;
  if (longest > MAX_BACKING_PX) renderScale *= MAX_BACKING_PX / longest;
  const renderViewport = page.getViewport({ scale: renderScale });

  wrapper.dataset.page = String(num);
  wrapper.dataset.fitw = String(viewport.width);
  wrapper.dataset.fith = String(viewport.height);
  wrapper.dataset.basew = String(base.width);
  wrapper.dataset.baseh = String(base.height);
  // Resolución REAL del base (px de backing por unidad fit, tras el tope): es lo que decide
  // a partir de qué zoom hace falta parche de detalle.
  wrapper.dataset.rratio = String(renderScale / fit);
  wrapper.style.setProperty('--scale-factor', String(fit));

  // Contenedor interno que escala todo junto (canvas + capa de texto) al zoom actual. Mide
  // la página ENTERA aunque haya recorte: lo que recorta es la caja de fuera (layoutWrapper).
  let scaler = wrapper.querySelector('.pdf-scaler');
  if (!scaler) { scaler = document.createElement('div'); scaler.className = 'pdf-scaler'; wrapper.appendChild(scaler); }
  scaler.style.width = viewport.width + 'px';
  scaler.style.height = viewport.height + 'px';
  layoutWrapper(wrapper);                                     // caja = fit·cropW·zoom (área de scroll)
  showGhost(wrapper);   // si ya se pintó alguna vez, borrosa YA en vez de en blanco

  // DOBLE BUFFER: se pinta en un canvas nuevo y solo se cuelga del DOM cuando está listo.
  // Reutilizarlo obligaba a poner canvas.width (que lo BORRA) antes de repintar, así que
  // re-rasterizar —al cambiar el ancho— dejaba la página en blanco mientras tanto.
  const prev = scaler.querySelector('canvas:not(.pdf-detail)');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = Math.floor(renderViewport.width);
  canvas.height = Math.floor(renderViewport.height);
  canvas.style.width = Math.floor(viewport.width) + 'px';
  canvas.style.height = Math.floor(viewport.height) + 'px';

  if (wrapper._renderTask) { try { wrapper._renderTask.cancel(); } catch (e) {} }
  const task = page.render({ canvasContext: ctx, viewport: renderViewport });
  wrapper._renderTask = task;
  try {
    await task.promise;
  } catch (e) {
    if (e && e.name === 'RenderingCancelledException') return;   // lo reemplaza un render posterior
    throw e;
  }
  if (wrapper._renderTask === task) wrapper._renderTask = null;

  // El canvas va SIEMPRE el primero: la capa de texto y la de subrayados se pintan encima.
  if (prev && prev.parentNode === scaler) {
    scaler.replaceChild(canvas, prev);
    prev.width = prev.height = 0;                 // libera el backing del viejo
  } else {
    scaler.insertBefore(canvas, scaler.firstChild);
  }
  wrapper._capas = { page, viewport, anunciar };
  wrapper.dataset.lienzo = '1';
  if (soloLienzo) return;   // las capas, cuando no quede ninguna visible sin canvas
  await ponerCapas(wrapper);
}

// Capa de texto, enlaces y aviso de «pintada» (subrayados, parche de detalle): lo que va
// encima del canvas y no se ve, así que puede esperar a que las demás visibles tengan el suyo.
async function ponerCapas(wrapper) {
  const c = wrapper._capas;
  if (!c) return;
  const { page, viewport, anunciar } = c;
  const scaler = wrapper.querySelector('.pdf-scaler');
  if (!scaler) return;
  await renderTextLayer(page, viewport, scaler);
  await renderLinkLayer(page, viewport, scaler);
  // Mientras se ponían, otro render lo reemplazó o se liberó la página: las suyas valen.
  if (wrapper._capas !== c) return;
  wrapper._capas = null;
  wrapper.dataset.lienzo = '';
  wrapper.dataset.rendered = '1';
  const num = +wrapper.dataset.page;
  // Una página pintada por adelantado no está en pantalla: ni pide parche de
  // detalle (se lo pedirá al entrar) ni debe anunciarse, o app.js iría a pintar
  // los subrayados de una página que el lector no está viendo.
  if (!anunciar) return;
  scheduleDetail();     // si estamos a zoom alto, el base recién puesto pide parche

  // Re-pintar los subrayados de esta página (app.js escucha este evento).
  window.dispatchEvent(new CustomEvent('reader:pdf-page-rendered', { detail: { page: num } }));
}

// Fija la página actual y refresca progreso/almacenamiento/callback (ambos modos).
function setCurrentPage(num) {
  currentPage = num;
  saveLastPage();
  updateProgress();
  if (onPageCallback) onPageCallback(currentPage, totalPages);
}

// Overlay an invisible, selectable text layer on top of the rendered canvas
// so the user can select and copy text (and, later, create highlights).
async function renderTextLayer(page, viewport, wrapper) {
  const lib = getPdfjs();
  if (!lib || typeof lib.TextLayer !== 'function') return;

  let layer = wrapper.querySelector('.textLayer');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'textLayer';
    wrapper.appendChild(layer);
  }
  layer.innerHTML = '';
  // pdf.js 5 mide la capa y la letra de cada trozo con esta variable (calc() en su CSS, que
  // está copiado en main.css): es la escala del viewport, el ajuste fit.
  layer.style.setProperty('--total-scale-factor', String(viewport.scale));

  try {
    const textContent = await page.getTextContent();
    const tl = new lib.TextLayer({ textContentSource: textContent, container: layer, viewport });
    await tl.render();
  } catch (e) {
    console.warn('Could not render PDF text layer:', e);
  }
}

// Enlaces del PDF (anotaciones /Link): los internos de los libros de O'Reilly
// ("see Chapter 3", "Figure 2-1") y las URLs clicables. Sin esta capa el clic caía
// en la capa de texto y no hacía nada. Cada enlace es un <a> encima del texto en
// unidades fit, así que escala con el .pdf-scaler como el resto. El clic NO lo
// sigue el <a>: lo resuelve linkAt() desde app.js, que también avisa para volver.
async function renderLinkLayer(page, viewport, wrapper) {
  let layer = wrapper.querySelector('.pdf-link-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'pdf-link-layer';
    wrapper.appendChild(layer);
  }
  layer.innerHTML = '';
  let annots;
  try { annots = await page.getAnnotations({ intent: 'display' }); } catch { return; }
  for (const a of annots || []) {
    if (a.subtype !== 'Link' || !a.rect) continue;
    const url = safeUrl(a.url || a.unsafeUrl);
    const dest = a.dest ?? null;
    const action = a.action || null;          // NextPage, PrevPage, FirstPage, LastPage
    if (!url && dest == null && !action) continue;
    const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(a.rect);
    const el = document.createElement('a');
    el.className = 'pdf-link';
    el.style.left = Math.min(x1, x2) + 'px';
    el.style.top = Math.min(y1, y2) + 'px';
    el.style.width = Math.abs(x2 - x1) + 'px';
    el.style.height = Math.abs(y2 - y1) + 'px';
    if (url) {
      el.href = url;
      el.target = '_blank';
      el.rel = 'noopener noreferrer';
      el.title = url;
    } else {
      el.href = '#';
      if (dest != null) el._dest = dest;
      if (action) el.dataset.action = action;
    }
    layer.appendChild(el);
  }
}

// Solo esquemas inocuos: un PDF puede traer javascript: o file: en sus enlaces.
function safeUrl(u) {
  if (!u || typeof u !== 'string') return null;
  let s = u.trim();
  if (/^www\./i.test(s)) s = 'https://' + s;
  return /^(https?:|mailto:)/i.test(s) ? s : null;
}

const URL_IN_TEXT = /(?:https?:\/\/|www\.)[^\s<>"'«»]+/gi;

// URL escrita como texto, sin anotación (muchos PDFs la imprimen y ya): mira qué
// carácter hay bajo el punto en la capa de texto y si cae dentro de una URL.
function textUrlAt(x, y) {
  let node = null, off = 0;
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    if (p) { node = p.offsetNode; off = p.offset; }
  } else if (document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(x, y);
    if (r) { node = r.startContainer; off = r.startOffset; }
  }
  if (!node || node.nodeType !== 3 || !node.parentElement?.closest('.textLayer')) return null;
  const text = node.textContent;
  for (const m of text.matchAll(URL_IN_TEXT)) {
    const raw = m[0].replace(/[.,;:!?)\]}]+$/, '');
    if (off >= m.index && off <= m.index + raw.length) return safeUrl(raw);
  }
  return null;
}

// ¿Hay un enlace bajo este punto de pantalla? → { url } | { page } | null.
// Lo usan el clic (para seguirlo) y el toque de app.js (para no alternar las barras).
export async function linkAt(x, y, target = document.elementFromPoint(x, y)) {
  if (!pdfDoc) return null;
  const a = target?.closest?.('.pdf-link');
  if (a) {
    if (a.getAttribute('href') !== '#') return { url: a.href };
    const pageEl = a.closest('.pdf-page');
    const from = +(pageEl?.dataset.page) || currentPage;
    let page = null;
    if (a._dest != null) page = await destToPage(a._dest);
    else switch (a.dataset.action) {
      case 'NextPage': page = from + 1; break;
      case 'PrevPage': page = from - 1; break;
      case 'FirstPage': page = 1; break;
      case 'LastPage': page = totalPages; break;
    }
    return page ? { page } : null;
  }
  const url = textUrlAt(x, y);
  return url ? { url } : null;
}

// Versión síncrona para decidir en el touchend sin esperar a resolver el destino.
export function hasLinkAt(x, y) {
  const el = document.elementFromPoint(x, y);
  return !!(el?.closest?.('.pdf-link') || textUrlAt(x, y));
}

function saveLastPage() {
  if (pdfDoc) {
    try {
      const fp = bookKey();
      if (fp) {
        Storage.set('pdfLastPage_' + fp, currentPage);
        // Sello para el LWW del sync (la posición es un escalar sin updatedAt propio)
        Storage.set('pdfLastPageAt_' + fp, Date.now());
        window.dispatchEvent(new CustomEvent('bookreader:data-changed'));
      }
    } catch(e) {}
  }
}

function updateProgress() {
  if (!pdfDoc) return;
  const pct = Math.round((currentPage / totalPages) * 100);

  const bar = document.getElementById('progress-bar');
  const text = document.getElementById('progress-text');
  const pageEl = document.getElementById('progress-page');
  if (bar) bar.style.width = pct + '%';
  if (text) text.textContent = pct + '%';
  // En pliego el pie dice las DOS hojas ("Pág. 2-3 / 133"): con una sola, al
  // pasar de pliego el número saltaba de dos en dos y parecía que se perdía una.
  let etiqueta = String(currentPage);
  if (spreadOn()) {
    const [izq, der] = spreadPair(currentPage);
    if (der) etiqueta = `${izq}-${der}`;
    else etiqueta = String(izq);
  }
  if (pageEl) pageEl.textContent = `Pág. ${etiqueta} / ${totalPages}`;
}

// Salto por fracción [0..1] de la barra de progreso → página correspondiente.
export async function seekToFraction(f) {
  if (!totalPages) return;
  const p = Math.min(totalPages, Math.max(1, Math.round(f * totalPages)));
  ReadingLog.markJump();     // arrastrar la barra es navegar, no leer
  await move(p);
}

export async function prev() {
  // En pliego se retrocede al pliego ENTERO anterior, no a la hoja de al lado:
  // la de al lado ya la tienes delante.
  if (spreadOn()) {
    const anterior = spreadLeft(currentPage) - 2;
    if (spreadLeft(currentPage) > 1) await move(Math.max(1, anterior));
    return;
  }
  if (currentPage > 1) await move(currentPage - 1);
}

export async function next() {
  if (spreadOn()) {
    const siguiente = spreadLeft(currentPage) === 1 ? 2 : spreadLeft(currentPage) + 2;
    if (siguiente <= totalPages) await move(siguiente);
    return;
  }
  if (currentPage < totalPages) await move(currentPage + 1);
}

// Salto pedido desde fuera (índice, marcador, búsqueda, cita del agente). Pasar página va
// por `move` y NO se marca: si `goTo` marcara siempre, cada vuelta de página contaría como
// navegación y no se registraría una sola línea leída (P25).
export async function goTo(page) {
  ReadingLog.markJump();
  await move(page);
}

async function move(page) {
  if (page < 1 || page > totalPages) return;
  if (readingMode === 'scroll') {
    // Desplazar hasta la página; el observer la pinta si aún no lo estaba.
    const container = document.getElementById('pdf-container');
    const target = container?.querySelector(`.pdf-page[data-page="${page}"]`);
    if (target) {
      const cr = container.getBoundingClientRect(), tr = target.getBoundingClientRect();
      container.scrollTop += tr.top - cr.top;
      // Salto INSTANTÁNEO de varias pantallas: el IntersectionObserver tarda un lote en
      // enterarse, y mientras tanto onScroll derivaría la página centrada del lote VIEJO
      // (cercanas, aún en la posición de origen) y "corregiría" el salto a una vecina —
      // con libros grandes, de vuelta al principio. La guardia ignora esos frames.
      jumpGuardUntil = Date.now() + 400;
      setCurrentPage(page);
    }
  } else if (spreadOn()) {
    await renderSpread(page);
  } else {
    await renderPaginated(page);
  }
}

export function onPage(cb) {
  onPageCallback = cb;
}

// Captura la página ACTUAL renderizada como data URL (JPEG), reescalada al lado largo
// `maxPx` para acotar tokens/coste del turno de visión. Devuelve null si aún no está
// pintada (canvas sin tamaño). Reusa el canvas que ya renderizamos.
export function capturePageImage(maxPx = 1024) {
  const canvas = document.querySelector(`#pdf-container .pdf-page[data-page="${currentPage}"] canvas`)
    || document.querySelector('#pdf-container canvas');
  if (!canvas || !canvas.width || !canvas.height) return null;
  const scale = Math.min(1, maxPx / Math.max(canvas.width, canvas.height));
  if (scale >= 1) return canvas.toDataURL('image/jpeg', 0.85);
  const off = document.createElement('canvas');
  off.width = Math.round(canvas.width * scale);
  off.height = Math.round(canvas.height * scale);
  off.getContext('2d').drawImage(canvas, 0, 0, off.width, off.height);
  return off.toDataURL('image/jpeg', 0.85);
}

// IA6 v2 · Captura de una REGIÓN de una página, no de la página entera. `rect` es
// fraccional ({x,y,w,h} en 0..1 sobre la página), el mismo sistema de coordenadas que usan
// los subrayados de PDF — así una zona se puede guardar, repintar o volver a capturar
// aunque cambie el zoom. Recortar baja los tokens del turno de visión y, sobre todo, le
// dice al modelo QUÉ mirar: con la página entera responde en promedio sobre todo.
export function captureRegionImage(page, rect, maxPx = 1024) {
  const canvas = document.querySelector(`#pdf-container .pdf-page[data-page="${page}"] canvas`)
    || document.querySelector('#pdf-container canvas');
  if (!canvas || !canvas.width || !canvas.height || !rect) return null;
  const sx = Math.max(0, Math.round(rect.x * canvas.width));
  const sy = Math.max(0, Math.round(rect.y * canvas.height));
  const sw = Math.min(canvas.width - sx, Math.round(rect.w * canvas.width));
  const sh = Math.min(canvas.height - sy, Math.round(rect.h * canvas.height));
  if (sw < 8 || sh < 8) return null;                     // recorte degenerado: no sirve
  // Al recortar se puede AMPLIAR hasta maxPx: un recorte pequeño reescalado hacia arriba le
  // da al modelo más píxeles útiles de la figura que la misma zona dentro de la página.
  const scale = Math.min(2, maxPx / Math.max(sw, sh));
  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.round(sw * scale));
  off.height = Math.max(1, Math.round(sh * scale));
  off.getContext('2d').drawImage(canvas, sx, sy, sw, sh, 0, 0, off.width, off.height);
  return off.toDataURL('image/jpeg', 0.85);
}

// Deja una región VISIBLE por encima del sheet del agente (que en móvil ocupa la mitad
// inferior): centra el rect en la franja libre. Sin esto, adjuntar una zona y que el panel
// la tape deja al usuario preguntando por algo que no ve.
export function revealRegion(page, rect, reservedBottomPx = 0) {
  const wrapper = document.querySelector(`#pdf-container .pdf-page[data-page="${page}"]`);
  const container = document.getElementById('pdf-container');
  if (!wrapper || !container || !rect) return;
  const cr = container.getBoundingClientRect();
  const wr = wrapper.getBoundingClientRect();
  const visibleH = Math.max(80, cr.height - reservedBottomPx);
  const centerInPage = (rect.y + rect.h / 2) * wr.height;
  const target = (wr.top - cr.top) + container.scrollTop + centerInPage - visibleH / 2;
  // Un target no finito (rect corrupto) haría scrollTo(NaN) = volver al tope del libro.
  if (!Number.isFinite(target)) return;
  container.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
}

// Portada para la estantería: renderiza la PÁGINA 1 en un canvas propio (fuera de pantalla)
// y devuelve un data URL JPEG reescalado (lado largo ≈ maxPx). 800 y no 400: la tarjeta de la
// rejilla pasa de 200 a 300+ px CSS en pantallas retina — a 400 se veia pixelada igual que las
// miniaturas del sync. 1200 desde el 24-nov-2026: a 800 una página A4 salía de ~565 px de ancho,
// por debajo de lo que pinta una tarjeta en un móvil ×3. '' si no se puede.
export async function renderCoverDataUrl(maxPx = 1200) {
  if (!pdfDoc) return '';
  try {
    const page = await pdfDoc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = maxPx / Math.max(base.width, base.height);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch (e) {
    console.warn('pdf cover render error:', e);
    return '';
  }
}

// Índice del PDF para el sidebar: outline anidado con la página de inicio ya resuelta.
// Devuelve [{ label, page, subitems: [...] }] (vacío si el PDF no trae outline).
export async function getOutlineItems() {
  if (!pdfDoc) return [];
  let outline;
  try { outline = await pdfDoc.getOutline(); } catch { return []; }
  if (!outline || !outline.length) return [];
  const build = async (items) => {
    const out = [];
    for (const it of items) {
      const label = (it.title || '').replace(/\s+/g, ' ').trim();
      if (!label) continue;
      const page = await destToPage(it.dest);
      const subitems = (it.items && it.items.length) ? await build(it.items) : [];
      out.push({ label, page, subitems });
    }
    return out;
  };
  return build(outline);
}

// Índice cacheado en plano (label + página), para resolver el capítulo de la burbuja
// de arrastre sin volver a pedirle el outline a pdf.js en cada movimiento del dedo.
let flatOutline = null;

export async function primeOutlineCache() {
  try {
    const items = await getOutlineItems();
    const flat = [];
    // A cualquier profundidad, como el índice del sidebar (antes, dos niveles: la burbuja
    // decía la sección de arriba aunque el outline tuviera una más concreta).
    const walk = (list) => {
      for (const it of list) {
        if (it.page != null) flat.push({ label: it.label, page: it.page });
        walk(it.subitems || []);
      }
    };
    walk(items);
    flatOutline = flat.sort((a, b) => a.page - b.page);   // sort estable: el hijo tras su padre
  } catch {
    flatOutline = [];
  }
}

// Qué hay en la fracción [0..1] de la barra, SIN navegar (ver getSeekPreview del
// EPUB). En PDF la página es exacta; el capítulo sale del outline si lo hay.
export function getSeekPreview(f) {
  if (!totalPages) return null;
  const page = Math.min(totalPages, Math.max(1, Math.round(f * totalPages)));
  let chapter = '';
  if (flatOutline?.length) {
    for (const it of flatOutline) {
      if (it.page <= page) chapter = it.label;
      else break;
    }
  }
  const thumb = ghosts.get(page) || '';
  if (!ghosts.has(page)) pedirMiniatura(page);
  return { page, total: totalPages, chapter, thumb };
}

// Miniatura que hace falta YA (la burbuja de la barra de progreso señala una página que el
// generador aún no ha hecho). Solo la última pedida: arrastrando se piden decenas y lo que
// importa es dónde está el dedo ahora. Al tenerla avisa con `reader:pdf-thumb`.
let miniPedida = 0;
let miniEnCurso = false;
function pedirMiniatura(n) {
  miniPedida = n;
  if (miniEnCurso || !pdfDoc) return;
  miniEnCurso = true;
  const doc = pdfDoc;
  (async () => {
    try {
      while (miniPedida && pdfDoc === doc) {
        const k = miniPedida;
        miniPedida = 0;
        if (ghosts.has(k)) continue;
        let url = null;
        try { url = await miniaturaDe(k, doc); } catch (e) { continue; }
        if (pdfDoc !== doc || !url) continue;
        rememberGhost(k, url);
        window.dispatchEvent(new CustomEvent('reader:pdf-thumb', { detail: { page: k } }));
      }
    } finally {
      miniEnCurso = false;
      miniPedida = 0;
    }
  })();
}

async function destToPage(dest) {
  try {
    let explicit = dest;
    if (typeof dest === 'string') explicit = await pdfDoc.getDestination(dest);
    if (!Array.isArray(explicit) || !explicit.length) return null;
    const idx = await pdfDoc.getPageIndex(explicit[0]);   // 0-based
    return idx + 1;
  } catch {
    return null;
  }
}
