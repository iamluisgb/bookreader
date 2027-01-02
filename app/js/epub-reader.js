import { t } from './i18n.js';
import * as Settings from './settings.js';
import * as Bookmarks from './bookmarks.js';
import * as Highlights from './highlights.js';
import * as Storage from './storage.js';
import * as TouchSelect from './touch-select.js';
import { loadEpubJs } from './vendor-loader.js';
import * as AiDB from './ai/db.js';
import * as NavDebug from './nav-debug.js';
import * as ReadingLog from './reading-log.js';

// En táctil reimplementamos la selección de texto (los tiradores nativos de
// epub.js están rotos en columnas). En escritorio usamos la selección nativa.
const COARSE = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

let book = null;
// Dónde empieza cada entrada del índice: href → { spine, cfi, page }, rellenado por
// resolveToc(). `cfi` es null cuando la entrada es el fichero entero (sin ancla, o con un
// ancla que el libro no contiene): empieza donde empieza su sección. Es lo que deja marcar
// la SUBSECCIÓN que se está leyendo y no solo el fichero (ver getCurrentTocHref). Vive con
// el libro: load() lo vacía.
let tocTargets = null;
// El lector en pantalla, que no es lo mismo que "tiene un libro cargado" (ver isLoaded).
// `claimSeq` arbitra entre una carga en vuelo y el lector que se le adelanta.
let active = false;
let claimSeq = 0;
let rendition = null;
let currentCfi = null;
let restoredSaved = false;  // el open restauró lastPosition_ (manda sobre lastCfi de la biblioteca)
let restoredCfi = null;
let onProgressCallback = null;
let onChapterCallback = null;
let lastChapterLabel = null;   // IA2: último capítulo emitido (para detectar cambio real)
let settingsListenerRegistered = false;

let resizeTimer = null;
// PIN de posición durante un giro/reflow. Mientras `pinnedCfi` no sea null, el handler
// 'relocated' NO mueve currentCfi: al re-paginar (giro de pantalla, cambio de modo de
// lectura) epub.js reporta el INICIO de página, que está ANTES de donde estabas, y eso
// arrastraría la posición atrás giro tras giro. El pin se fija en el CFI real y se
// mantiene hasta que el usuario NAVEGA de verdad (next/prev/goTo) — en paginado, entre
// giros la posición no cambia por ninguna otra vía. Sustituye a la antigua ventana
// temporal de 800 ms, que fallaba si el 'relocated' tardío llegaba pasado ese margen
// (típico en móviles lentos: el reflow asienta más tarde). Ver rotate.spec.ts.
let pinnedCfi = null;

// Id CANÓNICO del libro (SHA-256 del fichero, ya resuelto por alias), que app.js pasa a
// load(). Es la clave de todo lo que se guarda por libro. Ver `bookKey()`.
let canonicalId = null;

// Margen mínimo (px por lado) para dibujar la página como hoja sobre el "escritorio".
// Ver sizeContainer() y `.epub-container.has-desk` en main.css.
const DESK_MIN_MARGIN = 120;

// Secuencia de navegación: la incrementa TODO movimiento real (pasar página, swipe, saltar
// a un CFI, la barra de progreso). Sirve para descartar un re-anclaje tardío
// (`reanchorWhenSettled`) si el lector ya se ha ido a otro sitio: nada tan molesto como que
// el libro te devuelva solo a la página que acabas de dejar.
let navSeq = 0;
let openSeq = 0;   // navSeq al terminar de mostrar el libro: distinto = el lector ya se ha movido
// Último re-anclaje en vuelo, para poder esperarlo desde los tests.
let reanchorTask = Promise.resolve();

// Destino del último SALTO (marcador, subrayado, cita, índice, barra de progreso o la
// posición restaurada al abrir) y la navegación en la que se hizo. Mientras el lector no se
// mueva de ahí (`jumpSeq === navSeq`), un re-paginado se ancla a ESTE CFI y no al inicio de
// la página. El inicio de página es un mal ancla justo después de un salto: el pasaje queda
// en mitad de la página y, al re-paginar a otro ancho —cerrar la barra lateral en doble
// página, abrir o cerrar el panel del agente—, `display(inicio)` enseña la página que
// CONTIENE ese inicio, que a menudo es la anterior. Medido en «El pez en el agua», doble
// página a 1440 px: ficha del subrayado → aterriza bien (loc 742) → la barra se cierra → loc
// 738, una doble página atrás, con el subrayado fuera de la vista.
let jumpCfi = null;
let jumpSeq = -1;
function markJump(cfi, seq) { jumpCfi = cfi || null; jumpSeq = seq; }

// `rendition.display(cfi)` y comprobar que el CFI ha quedado A LA VISTA; si no, una página
// de corrección hacia donde esté. Hace falta porque en DOBLE PÁGINA epub.js deja el inicio de
// una doble página en la ANTERIOR: el inicio cae en la costura entre columnas y su rectángulo
// se mide al final de la columna previa. Medido en «El pez en el agua» a 1440 px: re-mostrar
// el inicio de la doble página actual retrocedía una doble página en 24 de 25 casos (0 de 21
// en página simple). Y el inicio de página es justo lo que se guarda como posición: de ahí
// que el libro abriera «unas páginas antes» al día siguiente y que la ficha de un subrayado
// llevara bien y luego retrocediera al re-paginar.
async function displayCfi(cfi) {
  await rendition.display(cfi);
  if (typeof cfi !== 'string' || !cfi.startsWith('epubcfi(') || !rendition) return;
  // En scroll, display(cfi) ya deja el CFI arriba del todo y no hay «página» que corregir.
  // Y la corrección es PELIGROSA: next()/prev() en scroll pasan de SECCIÓN. Con la ubicación
  // aún sin asentar tras un repintado, el CFI parecía «después del final» y el lector saltaba
  // al inicio del capítulo siguiente (o al anterior desde goTo). Ver scroll-tablet.spec.ts.
  if (getReadingMode() === 'scroll') return;
  try {
    const loc = rendition.currentLocation();
    const C = new window.ePub.CFI();
    if (loc && loc.end && loc.end.cfi && C.compare(cfi, loc.end.cfi) > 0) await rendition.next();
    else if (loc && loc.start && loc.start.cfi && C.compare(cfi, loc.start.cfi) < 0) await rendition.prev();
  } catch (e) { /* sin ubicación todavía: queda el display tal cual */ }
}

// Re-anclaje en modo SCROLL tras un cambio de tamaño. Al redimensionar, epub.js vacía y repinta
// la sección; `display(cfi)` calculaba el desplazamiento con el contenido aún sin medir (la
// vista crece al cargar) y lo recortaba, así que cada cambio de tamaño dejaba al lector más
// arriba —medido: de 3570 px a 712 en tres giros—. Aquí se espera a que la altura del contenido
// deje de cambiar y se desplaza el contenedor hasta el elemento anclado, sin repintar nada.
async function anchorScrollTo(cfi) {
  const sc = () => document.querySelector('#epub-container .epub-container');
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  let h = -1, estable = 0;
  for (let i = 0; i < 90 && estable < 4; i++) {         // ~1,5 s como mucho
    await frame();
    const el = sc(); const now = el ? el.scrollHeight : -1;
    estable = now === h ? estable + 1 : 0; h = now;
  }
  const el = sc();
  const contents = rendition && rendition.getContents()[0];
  let range;
  try { range = contents && contents.range(cfi); } catch (e) { range = null; }
  if (!el || !contents || !range) { await rendition.display(cfi); return; }   // otra sección: mostrarla
  const ifr = contents.document.defaultView.frameElement;
  // Un CFI de nodo (sin desplazamiento: el que deja un salto desde el índice o un subrayado)
  // da un rango colapsado al inicio de un elemento, y su rectángulo es 0×0 en el origen:
  // el anclaje acababa en lo alto del capítulo. Entonces se mide el nodo.
  let r = range.getBoundingClientRect();
  if (!r.width && !r.height) {
    const c = range.startContainer;
    const n = c.nodeType === 1 ? (c.childNodes[range.startOffset] || c) : c.parentElement;
    const elNode = n && n.nodeType === 1 ? n : n && n.parentElement;
    if (elNode) r = elNode.getBoundingClientRect();
  }
  const enContenido = ifr.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop + r.top;
  el.scrollTop = Math.max(0, enContenido);
}

// Libera el pin de posición (lo llama toda navegación real del usuario).
function releasePin() { pinnedCfi = null; clearTimeout(resizeTimer); resizeTimer = null; }

const espera = (ms) => new Promise(r => setTimeout(r, ms));

// Documento del iframe de lectura (o null si aún no hay vista montada).
function contentDoc() {
  try {
    const c = rendition && rendition.getContents();
    const contents = Array.isArray(c) ? c[0] : c;
    return (contents && contents.document) || null;
  } catch (e) {
    return null;
  }
}

// Tope de espera del re-anclaje. Más allá, o el contenido no asienta o no va a asentar:
// insistir solo alarga la ventana en la que un re-display podría pisar al lector.
const SETTLE_TIMEOUT = 3000;

// Re-ancla el CFI cuando el CONTENIDO del iframe deja de re-maquetarse.
//
// El problema que resuelve: epub.js calcula a qué píxel saltar con la maqueta que ve EN ESE
// INSTANTE. Si el contenido reflúa DESPUÉS —la fuente de lectura que llega tarde, imágenes
// que decodifican, el CSS del propio EPUB— ese píxel ya no señala al pasaje, y como el texto
// suele crecer, la misma posición cae ANTES: se ve como "el marcador me deja unas páginas
// atrás". El pin de `scheduleResize` NO cubre este caso: ahí el contenedor no cambia de
// tamaño, solo el contenido, así que no hay ni 'resize' ni nada que disparar.
//
// El doble `display` de `goTo` tampoco: espera un frame, que basta para que epub.js asiente
// sus columnas pero no para una ida y vuelta a la red.
//
// Aquí se espera a `document.fonts.ready` (el reflujo tardío más habitual y el único
// esperable de forma explícita) y, además, a que el ancho total del contenido se estabilice,
// que detecta a los demás. Solo se re-muestra si el ancho CAMBIÓ: si no hubo reflujo, la
// posición sigue siendo buena y un display de más sería un salto gratuito.
// Una muestra del estado de navegación para el diagnóstico temporal (ver nav-debug.js).
// `cont` vs `ifr` es lo que importa: si el contenido mide más de lo que la vista cree, epub.js
// recorta el salto y deja corto, tanto más cuanto más adentro esté el objetivo.
function navSnapshot(etiqueta, objetivo) {
  if (!NavDebug.enabled()) return;
  let aqui = null, obj = null, cont = null, ifr = null;
  try {
    const loc = rendition && rendition.currentLocation();
    if (loc && loc.start && book && book.locations && book.locations.length()) {
      aqui = book.locations.locationFromCfi(loc.start.cfi);
      if (objetivo) obj = book.locations.locationFromCfi(objetivo);
    }
  } catch (e) { /* sin localizaciones aún */ }
  try {
    const f = document.querySelector('#epub-container iframe');
    cont = f.contentDocument.documentElement.scrollWidth;
    ifr = f.clientWidth;
  } catch (e) { /* iframe no accesible */ }
  const paginas = (cont != null && ifr) ? Math.round(cont / ifr) : null;
  NavDebug.log(`${etiqueta.padEnd(10)} aqui=${aqui} obj=${obj} cont=${cont} ifr=${ifr} pags=${paginas}`);
}

async function reanchorWhenSettled(cfi, seq) {
  if (!cfi || !rendition) return;
  const doc = contentDoc();
  if (!doc) return;
  const anchoTotal = () => { try { return doc.documentElement.scrollWidth; } catch (e) { return -1; } };

  const t0 = Date.now();
  const inicial = anchoTotal();
  try {
    if (doc.fonts && doc.fonts.ready) await Promise.race([doc.fonts.ready, espera(SETTLE_TIMEOUT)]);
  } catch (e) { /* sin API de fuentes: queda la vigilancia del ancho */ }
  navSnapshot('fonts.ok', cfi);
  if (seq !== navSeq || !rendition || contentDoc() !== doc) return;

  // Re-medir DESPUÉS de las fuentes, no antes: si `fonts.ready` se ha comido casi todo el
  // tope, el bucle de estabilidad no llega a dar una vuelta y comparar contra la medida
  // vieja diría "no hubo reflujo" justo cuando lo ha habido.
  let ancho = anchoTotal();
  while (Date.now() - t0 < SETTLE_TIMEOUT) {
    await espera(150);
    if (seq !== navSeq || !rendition || contentDoc() !== doc) return;
    const nuevo = anchoTotal();
    if (nuevo === ancho) break;
    ancho = nuevo;
  }

  if (seq !== navSeq || !rendition || contentDoc() !== doc) return;
  navSnapshot(ancho === inicial ? 'asent(=)' : 'asent(!=)', cfi);
  if (ancho === inicial) return;            // no hubo reflujo: donde estamos es donde toca
  try { await displayCfi(cfi); } catch (e) { /* el CFI ya no resuelve */ }
  navSnapshot('re-anclado', cfi);
}

// Re-apply the container width and re-fit. Width/height both track the
// container (rendered at '100%'), so this mainly re-applies the max-width cap;
// epub.js itself re-fits on viewport changes (rotation, URL-bar, PWA resize).
function resizeToContainer() {
  if (!rendition) return;
  const container = document.getElementById('epub-container');
  if (!container) return;
  sizeContainer(container);
  rendition.resize(container.clientWidth, container.clientHeight);
}

// Re-paginar al cambiar el tamaño del área de lectura (modo inmersivo/pantalla completa,
// tirador de los paneles, apertura y cierre de la sidebar).
//
// Re-ajusta YA —para que el texto siga al gesto sin latencia— y además AGENDA el reflujo
// anclado al pin. Antes solo hacía lo primero, y esa era la vía por la que se perdía la
// página: el re-ajuste re-pagina, epub.js emite 'relocated' con el inicio de la página
// nueva (que cae ANTES de donde estabas) y, sin pin puesto, ese CFI se adoptaba y se
// guardaba. Medido en pantalla completa: entrar movía la posición de /80 a /58 y salir de
// /58 a /48 — hacia atrás y ACUMULATIVO, un poco en cada alternancia.
export function resize() {
  // El pin ANTES del re-ajuste inmediato: si el 'relocated' de ese re-ajuste llegara antes
  // de fijarlo, se adoptaría como posición el inicio de la página re-maquetada (anterior).
  scheduleResize();
  resizeToContainer();
}

// ---- Navegación táctil sobre el contenido ---------------------------------
let onTapCb = () => {};
export function onTap(cb) { onTapCb = cb || (() => {}); }

// Actividad de puntero DENTRO del iframe de lectura. Los eventos de ratón sobre el
// texto no llegan al document padre (iframe), así que los reemitimos para que el
// auto-ocultar de pantalla completa (escritorio) reaparezca al mover el ratón.
let onActivityCb = () => {};
export function onActivity(cb) { onActivityCb = cb || (() => {}); }

// ---- Toque sobre una imagen (abrir zoom) ----------------------------------
let onImageTapCb = () => {};
export function onImageTap(cb) { onImageTapCb = cb || (() => {}); }

// ---- Selección de texto (táctil) ------------------------------------------
let onSelectCb = () => {};
let onSelectDismissCb = () => {};
let onSelectMoveCb = () => {};
export function onSelect(cb) { onSelectCb = cb || (() => {}); }
export function onSelectionDismiss(cb) { onSelectDismissCb = cb || (() => {}); }
// La selección se ha movido bajo la barra (reflujo o desplazamiento): la barra la sigue.
export function onSelectionMove(cb) { onSelectMoveCb = cb || (() => {}); }
export function clearSelection() { try { TouchSelect.dismiss(); } catch (e) {} }
export function isCoarsePointer() { return COARSE; }

if (COARSE) {
  TouchSelect.configure({
    onTap: (zone) => onTapCb(zone),
    onImageTap: (img) => onImageTapCb(img),
    onSelect: (sel) => onSelectCb(sel),
    onDismiss: () => onSelectDismissCb(),
    onMove: (rect) => onSelectMoveCb(rect),
    onSwipeMove: (dx) => swipeMove(dx),
    onSwipeEnd: (dx) => swipeEnd(dx),
  });
}

// ---- Deslizamiento de página (táctil) --------------------------------------
// La página sigue al dedo (translateX de #epub-container, que es nuestro; epub.js
// pinta dentro). Al soltar: si se pasa el umbral, la página termina de salir, se
// cambia con epub.js (con la página fuera de pantalla) y la nueva entra desde el
// lado contrario; si no, vuelve (bounce). El hueco que se revela usa --page-bg
// (fondo real de la página) para que no se vea una franja de otro color.
let swipeBusy = false;
let lastSwipeX = null;   // último translate aplicado (px enteros)
let swipeRaf = 0;        // rAF pendiente (se pinta 1 vez por frame como mucho)
let swipePendingX = null;
let swipeTrail = [];     // muestras {x,t} recientes para detectar el flick al soltar
// Transform REALMENTE aplicado al contenedor (null = ninguno). Hace falta para saber
// cuánto le queda por recorrer a una animación —y para no lanzar una transición hacia
// el sitio donde el contenedor ya está, que no dispararía `transitionend` y dejaría la
// promesa esperando a la red de seguridad.
let swipeAppliedX = null;
// Pases pedidos mientras había uno en curso. Antes se descartaban: medido, cinco gestos
// seguidos daban DOS pases, y hojear —que es leer, no un caso raro— perdía la mitad de lo
// que hacías sin ningún aviso. Se aplican con la página ya fuera de pantalla, donde no hay
// coreografía que ver, así que ponerse al día no cuesta una animación por página.
let swipeQueue = [];
let swipeLayerTimer = 0;

const SWIPE_TURN_MS = 190;       // TECHO: el ritmo de hoy para un arrastre lento y largo
const SWIPE_TURN_MIN_MS = 80;    // SUELO: por debajo el movimiento deja de leerse
// Red de seguridad por si `transitionend` no llega (pestaña en segundo plano, transición
// que el navegador nunca arranca). Generosa a propósito: solo tiene que evitar un cuelgue,
// no marcar el ritmo — ese trabajo es del evento.
const SWIPE_GUARD_MS = 400;
const SWIPE_QUEUE_MAX = 3;       // ponerse al día, sí; convertir el libro en un pase de diapositivas, no
const SWIPE_JITTER = 3;      // px: temblor del dedo quieto que NO se repinta (anti-parpadeo)
const FLICK_VELOCITY = 0.35; // px/ms (~350 px/s): deslizamiento rápido que pasa página aunque sea corto
const FLICK_MIN_DX = 24;     // px mínimos para que un flick cuente como intención
const EDGE_RESIST = 3;       // en el borde del libro el dedo arrastra 1/3: se nota que no hay más
// Curvas. La que ENTRA (y el rebote) desacelera al llegar: es lo natural para algo que se
// coloca. La que SALE hace lo contrario, y NO es un detalle: con ease-out la página recorría
// casi todo el camino en la primera mitad de la animación y se quedaba flotando fuera de
// cuadro el resto, con la pantalla ya vacía. Medido en el screencast, ESA era la mayor parte
// del parpadeo entre páginas —66-202 ms de blanco por pase—. Saliendo con ease-in la página
// despeja rápido y el hueco empieza lo más tarde posible.
const EASE_OUT = 'cubic-bezier(.22,.61,.36,1)';
const EASE_IN = 'cubic-bezier(.4,0,1,1)';
// La página que entra NO arranca desde el ancho completo, sino desde poco más de la mitad:
// cubre la pantalla casi de inmediato en vez de dejar otro tramo en blanco al principio.
// Salir SÍ tiene que ser entero (si no, el cambio de contenido se vería en la franja que
// quedara a la vista), pero entrar entera no aporta nada y cuesta hueco.
const ENTER_FROM = 0.55;

// ---- Cuánto se mueve la hoja al pasar página -------------------------------
// El hueco en blanco entre páginas NO se puede quitar mientras la hoja salga entera de la
// pantalla: si sale entera, por definición hay frames sin nada que enseñar, y eso es lo que
// se ve como parpadeo. Reducirlo de verdad es reducir el movimiento, así que se ofrece como
// ajuste en vez de decidirlo por el lector:
//
//   'slide' — la hoja sale entera y la nueva entra por el otro lado. El pase "de libro",
//             con su hueco inevitable (48-86 ms medidos).
//   'soft'  — la hoja NO se va: sigue al dedo amortiguada, cambia de página donde está y se
//             recoloca. Nunca hay un frame en blanco; lo más que se ve es la franja que el
//             propio dedo abrió. Por defecto.
//   'none'  — sin movimiento. La página cambia y ya. Cero hueco.
const TURN_KEY = 'pageTurn';
const TURN_STYLES = ['slide', 'soft', 'none'];
// Cuánto sigue al dedo y cuánto se aparta antes de cambiar. La primera versión usaba 0.35 y
// 0.10: la hoja se movía 52 px de 390 —un 13 % de la pantalla— y el contenido cambiaba con
// ella PARADA. El resultado no se leía como un pase: la hoja no llegaba a irse y de repente
// ya estabas en la página siguiente. Con más recorrido la salida se ve, y sigue sin haber
// blanco porque la franja que se abre es una franja, no la pantalla entera.
const SOFT_FOLLOW = 0.55;   // la hoja sigue al dedo a algo más de la mitad
// En 'soft' la hoja NO se aparta por su cuenta al soltar: se queda donde el dedo la dejó y la
// nueva aparece ahí mismo, centrada. Suena a poco y es el resultado de descartar las dos
// alternativas mirando los frames:
//
//   · apartarla un poco y devolverla → tras deslizar a la izquierda la hoja volvía hacia la
//     derecha, que es el gesto de "no ha pasado nada"; y el contenido cambiaba con ella
//     PARADA, el peor momento posible para sustituir un texto que el ojo está leyendo.
//   · apartarla a medias y traer la nueva por el lado contrario (el pase completo, recortando
//     el tramo en blanco) → los frames enseñaron que eso teletransporta la hoja NUEVA de un
//     extremo al otro, 90 % del ancho con media página a la vista. Para que la nueva entre por
//     el otro lado sin salto, la anterior tiene que haberse ido ENTERA — y eso es exactamente
//     la pantalla en blanco que queríamos quitar. La geometría no da más de sí con una sola
//     página renderizada: o hueco, o cambio en el sitio.
//
// Así que el movimiento del pase es el que hace tu propio dedo, y al soltar está la página
// siguiente. Sin hueco, sin rebote y sin saltos.

export function getPageTurn() {
  // Quien pide menos movimiento en el sistema no quiere una hoja cruzando la pantalla.
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'none';
  } catch (e) { /* sin matchMedia: se sigue con el ajuste guardado */ }
  const v = Storage.get(TURN_KEY, 'soft');
  return TURN_STYLES.includes(v) ? v : 'soft';
}

export function setPageTurn(v) {
  Storage.set(TURN_KEY, TURN_STYLES.includes(v) ? v : 'soft');
}

function swipeBox() { return document.getElementById('epub-container'); }
// translate3d (no translateX): fuerza capa de composición en la GPU, así el iframe
// no se repinta en cada frame; clave para que el texto no parpadee al arrastrar.
function tx(x) { return `translate3d(${x}px,0,0)`; }

const swipeDir = (dx) => (dx < 0 ? 'next' : 'prev');

// ¿No hay más libro en esa dirección? epub.js lo publica en `rendition.location`
// (`atStart`/`atEnd`), pero esos flags solo aparecen EXACTAMENTE en el borde, así que se
// respalda con el cálculo equivalente a partir de la sección y la página mostrada — el mismo
// dato, por si una versión de epub.js deja de poner la bandera.
//
// Se calcula UNA VEZ POR GESTO, no en cada `touchmove`: esto se consulta hasta 120 veces por
// segundo mientras el dedo se mueve, y `currentLocation()` no es gratis.
let swipeEdgeCache = null;
function swipeEdges() {
  if (swipeEdgeCache) return swipeEdgeCache;
  const res = { next: false, prev: false };
  try {
    // `rendition.location` es una propiedad ya calculada (la publica reportLocation);
    // `currentLocation()` recalcula, así que solo se usa si la primera no está.
    const loc = rendition && (rendition.location || rendition.currentLocation());
    if (loc) {
      const ini = loc.start, fin = loc.end;
      const ultimo = (book && book.spine && book.spine.spineItems)
        ? book.spine.spineItems.length - 1 : -1;
      res.prev = !!loc.atStart
        || !!(ini && ini.index === 0 && ini.displayed && ini.displayed.page <= 1);
      res.next = !!loc.atEnd
        || !!(fin && fin.index === ultimo && fin.displayed && fin.displayed.page >= fin.displayed.total);
    }
  } catch (e) { /* sin dato fiable: se comporta como si hubiera más libro */ }
  swipeEdgeCache = res;
  return res;
}
function swipeAtEdge(dir) {
  return dir === 'next' ? swipeEdges().next : swipeEdges().prev;
}

// La capa de composición se PIDE al empezar a arrastrar y se suelta con retraso. Antes se
// soltaba (`willChange = ''`) en el mismo frame en que la página nueva se pintaba: destruir
// la capa obliga al iframe a repintarse entero justo ahí, y eso es medio parpadeo. El otro
// medio era la transición cortada (ver swipeAnimate). Además, encadenando pases el temporizador
// se cancela y la capa no llega a irse: hojear no paga una promoción por página.
function swipeHoldLayer(c) {
  if (swipeLayerTimer) { clearTimeout(swipeLayerTimer); swipeLayerTimer = 0; }
  if (c) c.style.willChange = 'transform';
}
function swipeReleaseLayer() {
  if (swipeLayerTimer) clearTimeout(swipeLayerTimer);
  swipeLayerTimer = setTimeout(() => {
    swipeLayerTimer = 0;
    const c = swipeBox();
    if (c && !swipeBusy && swipeAppliedX === null) c.style.willChange = '';
  }, 300);
}

// Duración PROPORCIONAL a lo que falta por recorrer, no fija. Con 190 ms clavados, arrastrar
// el 85 % del ancho y soltar dejaba ese último 15 % tardando lo mismo que un pase entero: la
// página se despegaba del dedo y se iba sola, despacio. El techo es el ritmo de antes (un
// arrastre corto y lento no se acelera), así que esto nunca va MÁS LENTO que como estaba.
function swipeDuration(dist, w, velocity) {
  const nominal = (w || 1) / SWIPE_TURN_MS;                  // px/ms que daban los 190 ms a lo ancho
  const v = Math.max(nominal, Math.abs(velocity || 0));      // si el flick fue más rápido, manda él
  return Math.max(SWIPE_TURN_MIN_MS, Math.min(SWIPE_TURN_MS, Math.round(dist / v)));
}

// Dónde se PINTA la hoja para un arrastre de `dx`. No es lo mismo que el recorrido del dedo:
// en el borde resiste, y en 'soft' sigue amortiguada para abrir menos franja en blanco.
function visualX(dx) {
  const estilo = getPageTurn();
  if (estilo === 'none') return 0;
  // En el borde del libro el arrastre RESISTE en vez de seguir al dedo: es la forma de decir
  // "no hay más" mientras la mano está en ello, y no después con una animación de pase que
  // no ha pasado.
  let x = swipeAtEdge(swipeDir(dx)) ? dx / EDGE_RESIST : dx;
  if (estilo === 'soft') x *= SOFT_FOLLOW;
  return Math.round(x);            // enteros: sin sub-píxel que tiemble
}

function swipeMove(dx) {
  if (swipeBusy) return;
  if (getReadingMode() === 'scroll') return;   // en scroll manda el desplazamiento vertical nativo
  // El rastro guarda el recorrido del DEDO, no lo pintado: el umbral y el flick tienen que
  // medirse sobre lo que la mano hizo. Si no, amortiguar la hoja obligaría a arrastrar el
  // triple para pasar página.
  trackSwipe(Math.round(dx));
  const x = visualX(dx);
  // Dedo (casi) quieto: el jitter de ±1-2px del sensor táctil alternaría el
  // transform en cada evento (hasta 120/s) y el texto parpadea. Banda muerta.
  if (lastSwipeX !== null && Math.abs(x - lastSwipeX) < SWIPE_JITTER) return;
  // Coalescer a 1 repintado por frame: touchmove dispara más rápido que el refresco.
  swipePendingX = x;
  if (swipeRaf) return;
  swipeRaf = requestAnimationFrame(() => {
    swipeRaf = 0;
    if (swipePendingX === null || swipeBusy) return;
    const c = swipeBox(); if (!c) return;
    lastSwipeX = swipePendingX;
    swipeHoldLayer(c);
    c.style.transition = 'none';
    c.style.transform = tx(swipePendingX);
    swipeAppliedX = swipePendingX;
  });
}

// Ventana corta de muestras del arrastre: al soltar, la pendiente de la ventana
// da la velocidad (flick). Si el dedo se paró antes de soltar, la ventana queda
// vacía y la velocidad es 0 → decide solo la distancia.
function trackSwipe(x) {
  const t = performance.now();
  swipeTrail.push({ x, t });
  while (swipeTrail.length && t - swipeTrail[0].t > 160) swipeTrail.shift();
}

function swipeVelocity(xEnd) {
  const t = performance.now();
  const s = swipeTrail.find((p) => t - p.t <= 200);
  if (!s || t - s.t <= 0) return 0;
  return (xEnd - s.x) / (t - s.t);   // px/ms
}

function swipeCancelPending() {
  if (swipeRaf) { cancelAnimationFrame(swipeRaf); swipeRaf = 0; }
  swipePendingX = null;
}

// ¿Este gesto pide pasar página? Por DISTANCIA (recorrido corto, estilo Play Books) o por
// FLICK (deslizamiento rápido aunque corto, en el mismo sentido que el recorrido).
function swipeWantsTurn(dx, w, v) {
  const byDistance = Math.abs(dx) >= Math.min(60, w * 0.15);
  const byFlick = Math.abs(dx) >= FLICK_MIN_DX && Math.abs(v) >= FLICK_VELOCITY && (v < 0) === (dx < 0);
  return byDistance || byFlick;
}

// Cambia de página y aplica lo que se hubiera encolado mientras tanto. Los encolados van SIN
// animación: llegan con la hoja ya apartada, donde no hay coreografía que ver, así que ponerse
// al día cuesta un cambio de página y no un pase entero. Devuelve la última dirección aplicada.
async function cambiarYDrenar(dir) {
  await turnPage(dir);
  swipeEdgeCache = null;   // ya no estamos donde estábamos
  let ultima = dir;
  while (swipeQueue.length) {
    ultima = swipeQueue.shift();
    await turnPage(ultima);
    swipeEdgeCache = null;
  }
  return ultima;
}

async function turnPage(dir) {
  navSeq++;   // pase con el dedo: también es navegación real (ver `reanchorWhenSettled`)
  try { await (dir === 'next' ? rendition.next() : rendition.prev()); } catch (e) { /* fin del libro */ }
}

async function swipeEnd(dx) {
  if (getReadingMode() === 'scroll') return;   // sin pasar página con swipe en modo scroll
  const c = swipeBox(); if (!c) return;
  const w = c.clientWidth || window.innerWidth || 1;
  const dir = swipeDir(dx);
  // Sobre el recorrido del DEDO (ver swipeMove): amortiguar la hoja no debe endurecer el gesto.
  const x = Math.round(dx);
  const v = swipeVelocity(x);
  const quiere = swipeWantsTurn(x, w, v);

  // Pase en curso: el gesto se ENCOLA en vez de perderse. La cola se aplica luego con la
  // página fuera de pantalla (ver el bucle de abajo).
  if (swipeBusy) {
    if (quiere && !swipeAtEdge(dir) && swipeQueue.length < SWIPE_QUEUE_MAX) swipeQueue.push(dir);
    return;
  }

  swipeCancelPending();            // que un rAF rezagado no pise la animación de salida
  // En el borde no hay pase que valga: vuelve, y punto. Antes se ejecutaba la coreografía
  // COMPLETA —la página salía entera y "otra" entraba por el lado contrario— con el mismo
  // contenido: una animación que afirmaba un pase que no había ocurrido.
  if (!quiere || !rendition || swipeAtEdge(dir)) {
    await swipeAnimate(c, 0, swipeDuration(Math.abs(swipeAppliedX || 0), w, v), EASE_OUT);
    swipeReset(c);
    return;
  }

  swipeBusy = true;
  swipeHoldLayer(c);
  const estilo = getPageTurn();
  let primera = true;
  let ultima = dir;
  do {
    // La hoja se aparta ANTES de cambiar de página. Cuánto, según el estilo:
    //   slide → entera (hay hueco en blanco, es el precio del pase "de libro")
    //   soft  → se queda donde el dedo la dejó (o un mínimo): nunca hay frame en blanco
    //   none  → no se mueve
    // 'slide' aparta la hoja ENTERA antes de cambiar: es lo que permite que la nueva entre por
    // el lado contrario sin saltos, y también lo que deja la pantalla vacía un momento.
    if (estilo === 'slide') {
      await swipeAnimate(c, ultima === 'next' ? -w : w,
        swipeDuration(w - Math.abs(swipeAppliedX || 0), w, v), EASE_IN);
    }
    if (primera) {
      releasePin();   // navegación real del usuario: suelta el pin para volver a seguir la posición
      primera = false;
    }
    ultima = await cambiarYDrenar(ultima);
    if (estilo === 'slide') {
      const desde = w * ENTER_FROM;                    // no desde el ancho completo (ver ENTER_FROM)
      swipeSet(c, ultima === 'next' ? desde : -desde);
      void c.offsetWidth;                              // reflow para que anime
      await swipeAnimate(c, 0, swipeDuration(desde, w, v), EASE_OUT);
    } else {
      // 'soft' y 'none': la página nueva aparece YA centrada, sin transición. No hay nada que
      // animar porque no hay nada que devolver a su sitio.
      swipeSet(c, 0);
    }
    // Y un gesto que llegó DURANTE la entrada: ahí la hoja ya está a la vista, así que le toca
    // un pase completo. Sin esto se quedaba en la cola sin que nadie la vaciara y saltaba de
    // más en el pase siguiente, que es peor que haberlo perdido.
    ultima = swipeQueue.shift() || null;
  } while (ultima);
  swipeReset(c);
  swipeBusy = false;
  swipeReleaseLayer();
}

function swipeSet(c, x) {
  if (!c) return;
  c.style.transition = 'none';
  c.style.transform = tx(x);
  swipeAppliedX = x;
}
function swipeReset(c) {
  swipeCancelPending();
  lastSwipeX = null;
  swipeTrail = [];
  swipeAppliedX = null;
  swipeEdgeCache = null;   // otra posición: los bordes se vuelven a preguntar
  if (c) { c.style.transition = 'none'; c.style.transform = ''; }
  // `willChange` NO se borra aquí: ver swipeReleaseLayer.
  swipeReleaseLayer();
}

// Anima el contenedor hasta `x` y resuelve cuando la transición TERMINA DE VERDAD.
//
// Antes resolvía con `setTimeout(190 + 20)`, pero la transición arranca un rAF MÁS TARDE que
// ese temporizador: cronometrado, el margen real entre el final de la animación y la limpieza
// era de 4 ms. Cualquier frame que se retrasara por encima de eso metía la limpieza DENTRO de
// la animación —el contenedor saltaba desde donde estuviera— y ese es el parpadeo. Medido con
// la CPU frenada 6× (un móvil de gama media), 3 de cada 10 transiciones se cortaban.
function swipeAnimate(c, x, ms = SWIPE_TURN_MS, ease = EASE_OUT) {
  return new Promise((res) => {
    if (!c) { res(); return; }
    // Ya está ahí: no habría transición que escuchar y la promesa esperaría a la red de
    // seguridad. Pasa en el rebote de un arrastre tan corto que la banda muerta nunca lo pintó.
    if (swipeAppliedX === null ? x === 0 : Math.round(swipeAppliedX) === Math.round(x)) {
      c.style.transition = 'none';
      res();
      return;
    }
    let hecho = false;
    let guard = 0;
    const acabar = () => {
      if (hecho) return;
      hecho = true;
      c.removeEventListener('transitionend', alAcabar);
      c.removeEventListener('transitioncancel', alAcabar);
      clearTimeout(guard);
      res();
    };
    // `e.target === c`: transitionend BURBUJEA, y dentro del contenedor vive el iframe de
    // epub.js con sus propias transiciones.
    const alAcabar = (e) => { if (e.target === c && e.propertyName === 'transform') acabar(); };
    c.addEventListener('transitionend', alAcabar);
    c.addEventListener('transitioncancel', alAcabar);
    guard = setTimeout(acabar, ms + SWIPE_GUARD_MS);
    c.style.transition = `transform ${ms}ms ${ease}`;
    requestAnimationFrame(() => {
      if (hecho) return;
      c.style.transform = tx(x);
      swipeAppliedX = x;
    });
  });
}

// Expone el fondo real de la página como variable CSS para que el hueco que se
// revela al arrastrar no muestre una franja de otro color (ver CSS de body.reading).
function syncPageBg() {
  try { document.documentElement.style.setProperty('--page-bg', getThemeColors().bg); } catch (e) { /* sin tema */ }
}

function hasSelection(win) {
  try { return !!(win.getSelection && win.getSelection().toString().trim()); } catch (e) { return false; }
}
function tapZone(x) {
  // En scroll no hay laterales: el toque solo muestra u oculta las barras (se avanza deslizando).
  if (getReadingMode() === 'scroll') return 'center';
  // epub.js dispone las páginas en una tira horizontal y traslada el contenido,
  // así que clientX incluye el desplazamiento de la página (p. ej. 2*ancho + x).
  // La posición DENTRO de la página visible es clientX % anchoPágina, y el ancho
  // de página = ancho del contenedor (estable, leído desde el documento padre).
  const cont = document.getElementById('epub-container');
  const w = (cont && cont.clientWidth) || window.innerWidth || 1;
  const within = ((x % w) + w) % w;
  const f = within / w;
  return f < 0.2 ? 'prev' : f > 0.8 ? 'next' : 'center';
}

// Distingue un toque (navegar) de una selección (mantener pulsado / arrastrar)
// y de un scroll. Se registra en cada iframe de contenido que crea epub.js.
function registerTapHandler(contents) {
  const doc = contents.document, win = contents.window;
  let sx = 0, sy = 0, st = 0, moved = false, lastTouchEnd = 0;

  doc.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { moved = true; return; }
    const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now(); moved = false;
  }, { passive: true });

  doc.addEventListener('touchmove', (e) => {
    const t = e.touches[0]; if (!t) return;
    if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) moved = true;
  }, { passive: true });

  doc.addEventListener('touchend', (e) => {
    lastTouchEnd = Date.now();
    if (moved || Date.now() - st > 500) return;     // arrastre o pulsación larga
    if (hasSelection(win)) return;                  // hubo selección → no navegar
    if (e.target.closest && e.target.closest('#br-end .br-end-btn')) return;   // botón del panel de fin
    const t = e.changedTouches[0]; if (!t) return;
    onTapCb(tapZone(t.clientX));
  }, { passive: true });

  // Escritorio: un clic en el libro (no sintetizado por un toque) solo sirve
  // para cerrar la barra de selección, no para navegar.
  doc.addEventListener('click', (e) => {
    if (Date.now() - lastTouchEnd < 700) return;    // clic sintetizado por touch
    if (hasSelection(win)) return;
    if (e.target.closest && e.target.closest('#br-end .br-end-btn')) return;
    const img = e.target && e.target.closest && e.target.closest('img');
    if (img) { onImageTapCb(img); return; }         // clic en imagen → zoom
    onTapCb('click');
  });

  // Mover el ratón sobre el texto = actividad → reaparecen las barras en fullscreen.
  doc.addEventListener('mousemove', () => onActivityCb(), { passive: true });
}

// Reflujo anclado, DEBOUNCED. Es el único camino por el que puede re-paginarse sin perder
// la página, y lo comparten todas las causas: giro, barra del navegador, PWA redimensionada,
// pantalla completa, paneles y cambios de ajustes (cuerpo de letra, interlineado, ancho de
// columna). El debounce importa: durante el arrastre de un panel esto se llama en cada
// frame, y re-mostrar el CFI en cada uno sería inasumible — se re-ajusta en caliente y solo
// al parar se ancla.
function scheduleResize() {
    clearTimeout(resizeTimer);
    // Al girar la pantalla, rendition.resize() re-pagina pero epub.js conserva el
    // OFFSET visual, no la posición: a otro ancho ese mismo offset cae en otro punto
    // del texto (casi siempre antes) → parece que "salta varias páginas atrás".
    // Un giro real dispara una RÁFAGA de 'resize' (la animación, la barra del navegador),
    // así que fijamos el PIN al CFI del INICIO de la ráfaga (solo el primer evento) y lo
    // mantenemos hasta que el usuario navegue. Así ni los reflows intermedios ni un
    // 'relocated' tardío (que llega tras asentar, a veces mucho después en móviles
    // lentos) pueden mover currentCfi hacia atrás.
    if (pinnedCfi == null) pinnedCfi = (jumpCfi && jumpSeq === navSeq) ? jumpCfi : currentCfi;
    resizeTimer = setTimeout(async () => {
      resizeTimer = null;
      resizeToContainer();
      updateReaderScale();
      if (pinnedCfi && rendition) {
        // display(pinnedCfi) muestra la página que CONTIENE el pin. Su 'relocated' (y
        // cualquiera posterior por el reflow) queda IGNORADO mientras el pin siga puesto,
        // así que currentCfi no deriva. El pin se libera en la próxima navegación real.
        // En scroll no se usa display(): ver anchorScrollTo.
        try {
          if (getReadingMode() === 'scroll') await anchorScrollTo(pinnedCfi);
          else await displayCfi(pinnedCfi);
        }
        catch (e) { /* CFI inválido tras el reflow */ }
        navSnapshot('pin/resize', pinnedCfi);
        if (pinnedCfi) { currentCfi = pinnedCfi; saveLastPosition(); }
      }
    }, 250);
}

export function init() {
  if (settingsListenerRegistered) return;
  settingsListenerRegistered = true;
  window.addEventListener('settings:changed', () => {
    // Re-ajustar primero para que epub.js re-pagine, luego re-aplicar el tema a los frames
    // nuevos. Y anclar: cambiar el cuerpo de letra reflúa el contenido DENTRO del iframe
    // sin cambiar el tamaño del contenedor, así que `rendition.resize()` se cortocircuita
    // (mismas dimensiones) y la vista se queda medida a lo viejo — medido: el contenido
    // pasaba a 204450 px con el iframe todavía en 90720. El display(pin) del reflujo la
    // rehace y devuelve la página donde estaba.
    resizeToContainer();
    applyTheme();
    scheduleResize();
  });

  // Cualquier cambio de viewport (giro, chrome del navegador que se pliega, PWA
  // redimensionada) entra por el mismo sitio.
  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', scheduleResize);
}

// MÓVIL (estilo Play Books): las barras son overlay y por defecto están ocultas
// (texto a pantalla completa). Al MOSTRARLAS no tapamos ni re-paginamos el texto:
// ENCOGEMOS visualmente el área de lectura (transform scale sobre #reader-viewport)
// para que la MISMA página quepa entre las barras. Como es solo transform, epub.js NO
// re-pagina → el texto de la página no cambia y no se pierde la posición. La escala va
// en el viewport (ancestro), no en #epub-container, para no chocar con el swipe. En
// escritorio no aplica (allí las barras van en flujo / fullscreen).
// Deshace el encogido de `updateReaderScale` en un rectángulo medido en pantalla. epub.js
// decide en qué página está y a cuál saltar mezclando el rectángulo del contenedor y de las
// vistas (que el `transform: scale` del viewport encoge) con el de los rangos DENTRO del
// iframe (que no se encoge). Con las barras visibles esa mezcla da una página equivocada:
// medido en un Pixel 7 en horizontal, con las barras a la vista cada salto a un subrayado
// aterrizaba entre 1 y 7 páginas antes (0 de 4 a la vista; con las barras ocultas, 4 de 4) y
// abrir la barra lateral —que obliga a mostrarlas— movía la lectura hacia atrás y se quedaba.
const ESCALA_VIEWPORT = /translateY\(([\d.]+)px\) scale\(([\d.]+)\)/;
function sinEscala(r) {
  const vp = document.getElementById('reader-viewport');
  const m = vp && ESCALA_VIEWPORT.exec(vp.style.transform);
  if (!m) return r;
  const ty = Number(m[1]), s = Number(m[2]);
  const vr = vp.getBoundingClientRect();
  const ox = vp.offsetWidth / 2;                 // transform-origin: 50% 0
  const izq = vr.left - ox * (1 - s), arriba = vr.top - ty;
  return new DOMRect(izq + ox + (r.left - izq - ox) / s, arriba + (r.top - arriba - ty) / s,
    r.width / s, r.height / s);
}
function medirSinEscala(el) {
  if (!el || el.__sinEscala) return;
  const nativo = el.getBoundingClientRect.bind(el);
  el.getBoundingClientRect = () => sinEscala(nativo());
  el.__sinEscala = true;
}

export function updateReaderScale() {
  const vp = document.getElementById('reader-viewport');
  if (!vp) return;
  // El encogido del viewport es un truco SOLO para el texto EPUB paginado (que quepa entre
  // las barras). Con un PDF a la vista, el pdf-container es hijo del viewport: escalarlo
  // deformaría/encogería el PDF. En PDF no se toca el viewport (las barras son overlay).
  const pdf = document.getElementById('pdf-container');
  if (pdf && pdf.style.display && pdf.style.display !== 'none') {
    vp.style.transform = ''; vp.style.transformOrigin = ''; return;
  }
  const b = document.body.classList;
  // En modo scroll no encogemos el texto: el contenido se desplaza en vertical y las barras
  // (si se muestran) reservan hueco por CSS. Encoger rompería las métricas de scroll.
  const barsShown = COARSE && b.contains('reading') && !b.contains('immersive') && getReadingMode() !== 'scroll';
  if (!barsShown) { vp.style.transform = ''; vp.style.transformOrigin = ''; return; }
  const header = document.getElementById('reader-header');
  const footer = document.getElementById('reader-footer');
  const H = vp.clientHeight || window.innerHeight || 1;
  const hH = header ? header.offsetHeight : 0;
  const fH = footer ? footer.offsetHeight : 0;
  const s = Math.max(0.5, (H - hH - fH) / H);
  vp.style.transformOrigin = '50% 0';
  vp.style.transform = `translateY(${hH}px) scale(${s})`;
}

// ---- Modo de lectura: paginado vs scroll continuo -------------------------
// Se recuerda POR LIBRO (mismo id que lastPosition_), default 'paginated'. El scroll
// continuo es mejor para libros técnicos (code blocks, tablas, figuras sin cortes).
// Clave de las cosas guardadas por libro (posición, modo de lectura).
//
// El id canónico es el SHA-256 del fichero: el MISMO que usan biblioteca, subrayados,
// marcadores y el sync. Antes se usaba `book.key()` de epub.js —`epubjs:<v>:<dc:identifier
// del OPF>`— y eso metía la posición en un espacio de ids DISTINTO al del resto, con tres
// consecuencias medidas (ver BACKLOG TEC5): viajaba al proveedor como un "libro fantasma"
// sin título, la reconciliación de alias no la alcanzaba (mismo libro de otro mirror: los
// subrayados cruzaban y la página no) y, en EPUB sin `dc:identifier`, `key()` cae a
// `url.filename` —cadena vacía al abrir desde un ArrayBuffer— así que TODOS ellos
// compartían la clave `epubjs:0.3:` y se pisaban la posición entre libros distintos.
//
// `legacyBookKey()` sigue existiendo solo para migrar lo ya guardado (ver migrateLegacyKeys).
function bookKey() {
  return canonicalId || legacyBookKey();
}

function legacyBookKey() {
  try { return (book && book.key) ? book.key() : 'default'; } catch (e) { return 'default'; }
}

// Claves por libro que vivían bajo la clave vieja. `lastPositionAt` viaja con su valor: es
// el sello del LWW de escalares del sync.
const CLAVES_POR_LIBRO = ['lastPosition', 'lastPositionAt', 'readingMode'];

// Traslada lo guardado bajo la clave vieja al id canónico, una vez por libro. Si ya hay
// valor en ambos lados gana el más reciente por `lastPositionAt`, que es exactamente el
// criterio que el sync aplica a estos escalares. La clave vieja se BORRA: si se dejara,
// `buildSnapshot()` la seguiría subiendo como libro fantasma.
function migrateLegacyKeys() {
  const viejo = legacyBookKey();
  if (!canonicalId || viejo === canonicalId) return;
  const tieneViejo = Storage.get('lastPosition_' + viejo) != null;
  if (tieneViejo) {
    const tNuevo = Number(Storage.get('lastPositionAt_' + canonicalId)) || 0;
    const tViejo = Number(Storage.get('lastPositionAt_' + viejo)) || 0;
    if (tViejo > tNuevo) {
      Storage.set('lastPosition_' + canonicalId, Storage.get('lastPosition_' + viejo));
      Storage.set('lastPositionAt_' + canonicalId, tViejo);
    }
  }
  // El modo de lectura no tiene sello; solo se adopta si no había nada elegido aquí.
  const modoViejo = Storage.get('readingMode_' + viejo);
  if (modoViejo != null && Storage.get('readingMode_' + canonicalId) == null) {
    Storage.set('readingMode_' + canonicalId, modoViejo);
  }
  for (const p of CLAVES_POR_LIBRO) Storage.remove(p + '_' + viejo);
}

// Modos: 'paginated' (una columna), 'spread' (doble página, estilo Play Books) y
// 'scroll'. `spread` es paginado + dos columnas; epub.js solo las abre si el
// contenedor llega a minSpreadWidth, así que en ventana estrecha cae solo a una.
const MODES = ['paginated', 'spread', 'scroll'];
// Ancho de contenedor por debajo del cual epub.js vuelve a una sola columna aunque
// el modo sea 'spread'. El suyo por defecto (800) deja fuera casos razonables: con
// el sidebar abierto el contenedor real baja de ahí y el modo se caía solo.
const MIN_SPREAD_WIDTH = 700;

export function getReadingMode() {
  const v = Storage.get('readingMode_' + bookKey(), 'paginated');
  return MODES.includes(v) ? v : 'paginated';
}

export function setReadingMode(mode) {
  const m = MODES.includes(mode) ? mode : 'paginated';
  Storage.set('readingMode_' + bookKey(), m);
  applyReadingMode();
}

// Aplica el modo al rendition EN CALIENTE: epub.js 0.3.93 permite cambiar el flujo sin
// recrear el rendition, así que se conservan listeners (selected/relocated/rendered) y
// anotaciones. Re-anclamos al CFI actual (el cambio de flujo resetea el scroll).
export function applyReadingMode() {
  const mode = getReadingMode();
  document.body.classList.toggle('scroll-mode', mode === 'scroll');
  syncNavLabels();
  if (!rendition) return;
  const cfi = currentCfi;
  try { rendition.flow(mode === 'scroll' ? 'scrolled-doc' : 'paginated'); } catch (e) { /* flow no disponible */ }
  // spread() también aplica en caliente (updateLayout del manager), así que el
  // cambio de modo no recrea el rendition ni pierde anotaciones.
  // El ancho máximo del contenedor cambia con el modo (una página o dos), así que
  // se re-mide ANTES de que el manager recalcule la maquetación.
  const container = document.getElementById('epub-container');
  if (container) sizeContainer(container);
  try { rendition.spread(mode === 'spread' ? 'auto' : 'none', MIN_SPREAD_WIDTH); } catch (e) { /* spread no disponible */ }
  updateReaderScale();
  if (cfi) {
    pinnedCfi = cfi;   // fija hasta la próxima navegación (ignora el relocated del re-display)
    displayCfi(cfi).catch(() => {});
  }
  window.dispatchEvent(new CustomEvent('reader:flow-changed'));
}

// Single column that fills the viewport width up to the user's column-width
// setting (the "Ancho de columna" slider), centered with side margins. On
// screens narrower than the setting (e.g. a phone) it just fills the width.
function sizeContainer(container) {
  const cols = Settings.getAll().columnWidth;
  // Como Play Books: en móvil (incl. horizontal) la página llena el ancho con un
  // margen mínimo; el "Ancho de columna" solo limita la longitud de línea en
  // pantallas grandes (escritorio / tablet ancha), donde las líneas largas cansan.
  // En doble página el ajuste vale por PÁGINA, así que el contenedor cabe dos: si
  // se dejara en `cols` (720 por defecto) el contenedor no llegaría nunca al
  // MIN_SPREAD_WIDTH de epub.js y las dos columnas no se abrirían jamás.
  const pages = getReadingMode() === 'spread' ? 2 : 1;
  const vw = window.innerWidth;
  const maxWidth = vw > 1000 ? cols * pages : Math.max(cols, vw);
  container.style.width = '100%';
  container.style.maxWidth = maxWidth + 'px';
  container.style.margin = '0 auto';

  // ¿Hay escritorio suficiente para que la página se lea como una HOJA apoyada encima?
  // El efecto (fondo propio, esquinas, sombra) necesita aire a los lados: con un margen
  // estrecho deja de leerse como un margen y pasa a leerse como una franja gris pegada
  // al borde —justo lo que pasa con el "Ancho de columna" cerca del máximo—. Por debajo
  // del umbral no se dibuja nada y la página vuelve a ir a sangre.
  const avail = container.parentElement ? container.parentElement.clientWidth : vw;
  const margin = Math.max(0, (avail - Math.min(avail, maxWidth)) / 2);
  container.classList.toggle('has-desk', margin >= DESK_MIN_MARGIN);
}

// "Cargado" = hay libro Y es el lector que está en pantalla. Media app decide el formato
// activo con esto (índice, barra de progreso, flechas), así que un EPUB que ya no se ve no
// puede seguir diciendo que sí — ver deactivate().
export function isLoaded() {
  return book !== null && active;
}

export function getCurrentCfi() {
  return currentCfi;
}

// ¿El open restauró la posición guardada (lastPosition_)? La usa openBookRecord para
// NO pisarla con el lastCfi de la biblioteca, que va con rebote y puede estar rancio
// (en móvil el rebote muere al cerrar la PWA). lastCfi queda solo como fallback.
// ¿Ha pasado página, saltado o desplazado el lector desde que se abrió este libro? La apertura
// acaba segundos después de verse el texto (pagina el libro entero): reponer entonces una
// posición guardada lo arrancaba de donde ya estaba leyendo.
export function movedSinceOpen() { return navSeq !== openSeq; }

// ¿El open ya dejó el libro en `cfi`? Entonces ir allí otra vez no es un salto.
export function openedAt(cfi) {
  return !!cfi && cfi === restoredCfi;
}

export function restoredSavedPosition() {
  return restoredSaved;
}

// Deja de ser el lector activo (lo llama app.js al abrir un PDF). Baja la BANDERA, no el
// libro: la carga del EPUB puede seguir en vuelo —el usuario cambia de libro mientras el
// anterior aún se abre— y anular `book` a media carga dejaba al agente sin nada que
// segmentar, con su caché vacía (tests/book-switch.spec.ts). El libro se libera cuando
// otro EPUB ocupa su sitio en load().
export function deactivate() {
  flushLastPosition();   // el rebote no debe cruzarse con el libro que viene detrás
  canonicalId = null;
  active = false;
  claimSeq++;                // una carga en vuelo sabrá que la han jubilado
  lastChapterLabel = null;   // IA2: nuevo libro → reinicia el seguimiento de capítulo
  pinnedCfi = null;
  restoredSaved = false;
}

export async function load(arrayBuffer, onProgress, bookId = null) {
  flushLastPosition();   // vaciar lo del libro anterior ANTES de soltarlo
  const mine = ++claimSeq;
  active = true;
  // Antes de tocar `book`: `flushLastPosition()` de arriba aún tiene que escribir con la
  // clave del libro SALIENTE.
  canonicalId = bookId || null;
  if (book) {
    try { await book.destroy(); } catch(e) { console.warn('Destroy error:', e); }
    book = null;
    rendition = null;
  }
  lastChapterLabel = null;
  pinnedCfi = null;
  restoredSaved = false;
  restoredCfi = null;
  jumpCfi = null;
  tocTargets = null;

  console.log('Creating ePub book from ArrayBuffer...');
  // epub.js (+ jszip) se carga aquí, no en el arranque: hasta que no se abre un EPUB
  // no hace falta. Ver js/vendor-loader.js.
  const ePub = await loadEpubJs();
  book = ePub(arrayBuffer);

  console.log('Waiting for book.ready...');
  await book.ready;
  console.log('Book ready');
  try { normalizeNavHrefs(book); tolerateEncodedHrefs(book); } catch (e) { console.warn('índice: no se pudieron normalizar los enlaces', e); }

  // Migrar AQUÍ y no más abajo: es el primer punto donde existen a la vez el `book` (del
  // que sale la clave vieja) y el id canónico, y el modo de lectura se lee ya en el
  // renderTo, antes de restaurar la posición.
  try { migrateLegacyKeys(); } catch (e) { console.warn('migración de claves por libro:', e); }

  // Otro lector se llevó la pantalla mientras esto cargaba (abrir un EPUB y, sin
  // esperar, un PDF): NO tocar los contenedores. Seguir adelante escondía el
  // #pdf-container que el PDF acababa de mostrar y dejaba la pantalla en blanco.
  // El libro queda cargado a propósito —`book` sigue en pie—, porque el agente aún
  // tiene que segmentarlo bajo SU id (ver book-switch.spec.ts); lo que se corta es
  // solo el montaje de la UI, que ya no es de este libro.
  if (claimSeq !== mine) { active = false; return book; }

  const container = document.getElementById('epub-container');
  container.innerHTML = '';
  container.style.display = 'block';
  document.getElementById('pdf-container').style.display = 'none';

  console.log('Rendering book...');

  sizeContainer(container);
  syncPageBg();

  // Width AND height as percentages so epub.js tracks the container and re-fits
  // on viewport changes (rotation, URL-bar, resize). spread:'none' keeps a
  // single column; the container fills the width so landscape uses the screen.
  // Modo de lectura recordado para ESTE libro (paginado por defecto; scroll para técnicos).
  const readingMode = getReadingMode();
  document.body.classList.toggle('scroll-mode', readingMode === 'scroll');
  syncNavLabels();
  rendition = book.renderTo(container, {
    width: '100%',
    height: '100%',
    spread: readingMode === 'spread' ? 'auto' : 'none',
    minSpreadWidth: MIN_SPREAD_WIDTH,
    flow: readingMode === 'scroll' ? 'scrolled-doc' : 'paginated'
  });

  // Sandbox del iframe de contenido (defensa de la API key BYOK, ver DECISIONS/CHANGELOG).
  // epub.js necesita `allow-same-origin` para paginar y para que nosotros inyectemos tema,
  // selección y navegación por teclado desde el documento padre. NO añadimos `allow-scripts`:
  // el combo `allow-same-origin allow-scripts` permitiría a un <script> DENTRO de un EPUB
  // malicioso leer `parent.localStorage` (la key) y, con connect-src abierto, exfiltrarla.
  // Sin `allow-scripts` ese script simplemente no corre. La paginación de texto reflowable no
  // usa scripts del propio EPUB, así que no perdemos funcionalidad (verificado en la suite).
  // Si algún día se soportan EPUB fixed-layout con JS, hacerlo opt-in explícito por libro.
  rendition.hooks.content.register((contents) => {
    const doc = contents.document;
    if (doc && doc.defaultView && doc.defaultView.frameElement) {
      const iframe = doc.defaultView.frameElement;
      const current = iframe.getAttribute('sandbox') || '';
      if (current.includes('allow-scripts')) {
        iframe.setAttribute('sandbox', current.replace(/\s*allow-scripts/g, '').trim());
      }
    }
    if (doc && doc.defaultView && doc.defaultView.frameElement) {
      const iframe = doc.defaultView.frameElement;
      medirSinEscala(iframe);
      medirSinEscala(iframe.parentElement);                   // .epub-view
      medirSinEscala(iframe.closest('.epub-container'));
    }
    // Scroll del lector en modo scroll: mover el texto con el dedo, la rueda o el teclado es
    // navegar. Sin esto el ancla del último SALTO (posición restaurada, índice) seguía vigente
    // (`jumpSeq === navSeq`) y al abrir un panel el lector volvía a ese punto en vez de a lo
    // que estaba leyendo.
    const alScrollear = () => { if (getReadingMode() === 'scroll') userScrolled(); };
    doc.addEventListener('wheel', alScrollear, { passive: true });
    doc.addEventListener('touchmove', alScrollear, { passive: true });
    doc.addEventListener('keydown', (e) => {
      if (['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', ' ', 'Home', 'End'].includes(e.key)) alScrollear();
    });
    fixStretchedCovers(doc);
    clipOffscreen(doc);
    // Also inject theme directly into the content document
    injectThemeIntoContent(contents);
    injectEndPanel(contents);
    // Táctil: módulo de selección propia (mantener pulsado = palabra, arrastrar
    // tiradores = extender) que además gestiona los toques de navegación.
    // Escritorio: selección nativa + toques/clics para navegar.
    if (COARSE) TouchSelect.attach(contents);
    else registerTapHandler(contents);

    // Flechas ←/→ para pasar página TAMBIÉN cuando el foco está dentro del iframe
    // de lectura (sus teclas no llegan al document padre, donde también se escuchan).
    // Se ignoran con modificadores (Alt+← = atrás del navegador, Shift+← = selección).
    doc.addEventListener('keydown', (e) => {
      // Atajos de paneles (`[` índice, `]` agente): los atiende app.js.
      if (e.key === '[' || e.key === ']') { window.dispatchEvent(new CustomEvent('reader:key', { detail: e.key })); return; }
      // ⌘K / Ctrl+K: la paleta de comandos (ui/command-palette.js) escucha en el padre.
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault(); window.dispatchEvent(new CustomEvent('reader:palette')); return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); tapPrev(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); tapNext(); }
    });
  });

  // Restaurar la última posición de ESTE libro (guardada en cada 'relocated' bajo
  // lastPosition_<id canónico>). Así recordamos dónde íbamos abramos como abramos
  // (archivo, arrastrar o biblioteca). Si el CFI guardado ya no es válido, abrimos por el
  // principio.
  let startCfi = null;
  try {
    startCfi = Storage.get('lastPosition_' + bookKey()) || null;
  } catch (e) { /* sin posición guardada */ }
  try {
    if (startCfi) await displayCfi(startCfi);
    else await rendition.display();
  } catch (e) {
    console.warn('CFI guardado no válido, abriendo al principio:', e);
    startCfi = null;
    await rendition.display();
  }
  restoredSaved = !!startCfi;
  restoredCfi = startCfi;
  openSeq = navSeq;
  if (startCfi) markJump(startCfi, navSeq);
  console.log('Book displayed');

  // La posición restaurada sufre el mismo reflujo tardío que un salto a marcador: es LA
  // apertura en frío, justo cuando la fuente de lectura y las imágenes aún están de camino.
  if (startCfi) reanchorTask = reanchorWhenSettled(startCfi, navSeq);

  // Track location changes
  rendition.on('relocated', (location) => {
    if (location && location.start) {
      // Con el PIN puesto (giro/reflow en curso) NO movemos currentCfi: la relocation
      // reporta el inicio de página y arrastraría la posición atrás (ver scheduleResize).
      if (pinnedCfi == null) { currentCfi = location.start.cfi; saveLastPosition(); }
      updateProgress(location);
    }
  });

  // Chapter change. Refresh currentCfi here too: 'relocated' may not have
  // fired yet when returning to an already-rendered (e.g. bookmarked) page,
  // so the bookmark button can read a stale CFI without this.
  rendition.on('rendered', () => {
    wireScrollTracking();
    if (pinnedCfi == null) {
      try {
        const loc = rendition.currentLocation();
        if (loc && loc.start) currentCfi = loc.start.cfi;
      } catch (e) { /* currentLocation not ready yet */ }
    }
    updateChapterInfo();
    fadeChapterIn();
  });

  if (claimSeq !== mine) active = false;   // otro lector tomó la pantalla mientras cargaba
  return book;
}

// En modo scroll epub.js no emite 'relocated' al desplazarse DENTRO de un capítulo (solo al
// cambiar de sección), así que la posición, el progreso y el ancla de los reflujos se quedaban
// en el inicio del capítulo: abrir el panel del agente (cambia el ancho) devolvía al principio
// y al reabrir el libro se perdía lo leído. Seguimos el scroll del contenedor y pedimos a
// epub.js que reporte la ubicación (debounced: una vez que el dedo/rueda se calma).
let lastScrollAt = 0;
function wireScrollTracking() {
  const sc = document.querySelector('#epub-container .epub-container');
  if (!sc || sc.dataset.brScroll) return;
  sc.dataset.brScroll = '1';
  let timer = 0;
  sc.addEventListener('scroll', () => {
    lastScrollAt = Date.now();
    // Sin mirar el pin: epub.js, al redimensionar, repinta en SU última ubicación
    // (rendition.location), y tiene que ser la real. currentCfi sí respeta el pin (relocated).
    if (getReadingMode() !== 'scroll' || !rendition) return;
    clearTimeout(timer);
    timer = setTimeout(() => { try { rendition.reportLocation(); } catch (e) { /* sin vista aún */ } }, 150);
  }, { passive: true });
}

// Entrada de capítulo: un fundido corto al renderizarse una sección nueva (saltar desde
// el índice, una cita, el teclado). Antes el cambio era un corte seco y se notaba barato.
// Dos exclusiones, y son las que importan:
//   - pinnedCfi != null → hay un giro/reflow en curso y 'rendered' se dispara por la
//     REPAGINACIÓN, no por cambio de capítulo: fundir ahí es un parpadeo gratuito.
//   - swipeBusy → el pase de página táctil ya tiene su propia animación de traslación;
//     encadenar un fundido encima la ensucia.
// Solo opacidad (nada de translate): mover el contenedor obligaría al iframe a repintar.
function fadeChapterIn() {
  if (pinnedCfi != null || swipeBusy) return;
  const c = document.getElementById('epub-container');
  if (!c) return;
  c.classList.remove('chapter-in');
  void c.offsetWidth;           // reinicia la animación al encadenar capítulos seguidos
  c.classList.add('chapter-in');
}

function getThemeColors() {
  // En modo "sistema" (sin data-theme) resolvemos según prefers-color-scheme.
  let theme = document.documentElement.getAttribute('data-theme');
  if (!theme || theme === 'system') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  const themes = {
    light:  { bg: '#ffffff', text: '#1c1c1e' },
    sepia:  { bg: '#fbf6ea', text: '#4a3f33' },
    dark:   { bg: '#1c1c1e', text: '#f2f2f7' },
  };
  return themes[theme] || themes.light;
}

// Single source of truth for theming: re-inject the same <style> into every
// iframe epub.js currently has rendered. New iframes are handled by the
// rendition.hooks.content registration in load().
function applyTheme() {
  if (!rendition) return;
  syncPageBg();
  try {
    rendition.getContents().forEach((contents) => injectThemeIntoContent(contents));
  } catch (e) {
    console.warn('Could not apply theme to contents:', e);
  }
}

function getFontFamily(settings) {
  switch (settings.fontFamily) {
    case 'source-serif':                          // opción de lectura (Fase 2), no por defecto
      return "'Source Serif 4', Georgia, ui-serif, serif";
    case 'sans-serif':
      return '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    case 'monospace':
      return 'ui-monospace, Menlo, monospace';
    case 'serif':
    default:
      return "'Literata', ui-serif, Georgia, serif";   // por defecto (misma serif que hoy)
  }
}

// Literata (la serif de lectura por defecto) SELF-HOSTED, declarada dentro del iframe.
//
// Antes se pedía a Google Fonts con un `@import` desde el propio iframe, y era el único
// asset de la app que no salía de nuestro origen ni entraba en el precache del SW. Eso
// tenía un coste que no se veía como coste de red sino como un bug de posición: en una
// apertura EN FRÍO la fuente llegaba TARDE, el capítulo ya se había paginado con la serif
// de reserva, y al entrar Literata el texto se re-maquetaba entero sin que nadie
// re-anclara → la página saltaba hacia ATRÁS (medido: −2 páginas al pulsar un marcador;
// más cuanto más adentro del capítulo). Sirviéndola desde el mismo origen y precacheada,
// llega antes de paginar y el salto desaparece. `reanchorWhenSettled` cubre el resto de
// reflujos tardíos (imágenes, CSS del propio EPUB).
//
// Ficheros: variables en `wght` (400–600) con el eje `opsz` fijado en 18 —el tamaño de
// lectura—, que es la mitad de bytes que la variable completa y visualmente lo mismo al
// cuerpo por defecto. `latin` va precacheada (ver ASSETS de sw.js); `latin-ext` se cachea
// al primer uso, ya cache-first y desde nuestro origen.
//
// Las URLs se resuelven contra `document.baseURI` del documento PADRE a propósito: el
// documento del iframe lo sirve epub.js desde un blob, así que una ruta relativa se
// resolvería contra el blob y no contra la app.
function literataFontFaces() {
  const url = (f) => new URL('fonts/' + f, document.baseURI).href;
  const face = (style, subset, file, range) => `
      @font-face {
        font-family: 'Literata';
        font-style: ${style};
        font-weight: 400 600;
        font-display: swap;
        src: url('${url(file)}') format('woff2');
        unicode-range: ${range};
      }`;
  const LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
  const LATIN_EXT = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF';
  return [
    face('normal', 'latin', 'literata-latin.woff2', LATIN),
    face('normal', 'latin-ext', 'literata-latin-ext.woff2', LATIN_EXT),
    face('italic', 'latin', 'literata-italic-latin.woff2', LATIN),
    face('italic', 'latin-ext', 'literata-italic-latin-ext.woff2', LATIN_EXT),
  ].join('');
}

// Modo scroll en táctil: las barras son overlay y el área de lectura no cambia de tamaño al
// mostrarlas. Para que la primera línea del capítulo y la última no queden debajo, el hueco va
// dentro del documento.
function scrollBarsGap() {
  if (!COARSE || getReadingMode() !== 'scroll') return '';
  const css = getComputedStyle(document.documentElement);
  const px = (n) => parseInt(css.getPropertyValue(n), 10) || 52;
  return `body { padding-top: ${px('--header-height') + 6}px !important; padding-bottom: ${px('--footer-height') + 6}px !important; }`;
}

// Tipografía del libro (después de Matter y de Bringhurst): guiones al partir palabras
// —al menos 2 letras antes del corte y 3 después, en palabras de 6 o más—, cifras de estilo
// antiguo en el texto corrido y de caja alta en títulos y tablas, reparto del párrafo
// entero antes de partir líneas (`text-wrap: pretty`), sin viudas ni huérfanas, y algo de
// aire entre letras en siglas y versalitas. El justificado es un ajuste (`justify`).
//
// Especificidad BAJA a propósito (`body p`, sin !important): las clases del propio EPUB
// —un párrafo centrado, un poema alineado a la derecha, un epígrafe— siguen ganando.
// Solo se pisa el `p { text-align: … }` genérico del libro, que es el que se quiere
// cambiar. Los guiones necesitan saber el idioma: si el documento no lo declara, se toma
// el de los metadatos del libro (applyDocLang).
//
// Los guiones, de momento SOLO con ratón. En táctil, con las barras a la vista, el lector
// encoge el viewport (updateReaderScale) y epub.js ya iba justo midiendo dónde cae un CFI:
// con guiones, el salto a un CFI que abre página aterrizaba una página antes
// (reader-scale-position.spec.ts, 3 de 3; sin guiones, 3 de 3 bien; sin encoger, bien
// también con guiones). Hasta arreglar esa medida, en táctil no se parten palabras.
function bookTypography(settings) {
  const align = settings.justify === false ? 'start' : 'justify';
  return `
      ${COARSE ? '' : 'html { -webkit-hyphens: auto; hyphens: auto; }'}
      body { font-kerning: normal; font-variant-numeric: oldstyle-nums proportional-nums; }
      body p, body li, body dd, body blockquote {
        hyphenate-limit-chars: 6 2 3; -webkit-hyphenate-limit-before: 2; -webkit-hyphenate-limit-after: 3;
        text-wrap: pretty; widows: 2; orphans: 2; }
      body p { text-align: ${align}; }
      h1, h2, h3, h4, h5, h6, th, td, caption, figcaption { font-variant-numeric: lining-nums; -webkit-hyphens: manual; hyphens: manual; text-wrap: balance; }
      th, td { text-wrap: wrap; font-variant-numeric: lining-nums tabular-nums; }
      pre, code, kbd, samp, tt, a[href^="http"] { -webkit-hyphens: manual; hyphens: manual; font-variant-numeric: normal; }
      abbr, acronym, .caps, .smallcaps, .small-caps, .sc { letter-spacing: 0.06em; }`;
}

// Idioma del documento para los guiones automáticos: sin `lang`, el navegador no parte
// nada. Muchos EPUB lo declaran en el OPF y no en cada XHTML.
function applyDocLang(doc) {
  try {
    const root = doc.documentElement;
    if (root.getAttribute('lang') || root.getAttribute('xml:lang')) return;
    const lang = book?.packaging?.metadata?.language;
    if (lang) root.setAttribute('lang', String(lang).trim());
  } catch (e) { /* sin metadatos: sin guiones, como antes */ }
}

// Portadas deformadas. Calibre envuelve la cubierta en un SVG con `width/height="100%"` y
// `preserveAspectRatio="none"`: pensado para una pantalla de e-reader con la proporción del
// libro, en una columna del lector (más ancha que alta) la imagen se estira hasta llenarla.
// Solo se toca el SVG que es una imagen y nada más (el patrón de cubierta); un SVG con dibujo
// propio puede querer `none` a propósito.
export function fixStretchedCovers(doc) {
  if (!doc) return;
  for (const svg of doc.querySelectorAll('svg[preserveAspectRatio="none"]')) {
    const kids = [...svg.children].filter((el) => el.localName !== 'title' && el.localName !== 'desc');
    if (kids.length === 1 && kids[0].localName === 'image') {
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    }
  }
}

// Texto escondido «fuera de la página» (`position:absolute; left:-999em`, el truco clásico de
// los títulos que solo lee el lector de pantalla; lo usa Standard Ebooks). epub.js mide el ancho
// del capítulo con la caja que envuelve TODO el contenido, así que ese título contaba como
// decenas de columnas: *The Time Machine* daba 34 páginas en blanco tras el pie de imprenta. Se
// esconde de la otra forma estándar (recortado a 1 px), que sigue siendo accesible y no ocupa.
const FAR_AWAY = /^-\s*(\d+(?:\.\d+)?)(px|r?em|ex|ch|%|vw|vh|pt|cm|in)$/;
function isFarAway(v) {
  const m = FAR_AWAY.exec(String(v || '').trim());
  if (!m) return false;
  const px = { px: 1, pt: 1.33, cm: 38, in: 96, '%': 5, vw: 8, vh: 8, ex: 8, ch: 8 }[m[2]] || 16;
  return parseFloat(m[1]) * px >= 900;
}
export function clipOffscreen(doc) {
  if (!doc) return;
  const fix = (st) => {
    if (!/^(absolute|fixed)$/.test(st.position)) return;
    const sides = ['left', 'right', 'top', 'bottom'].filter((k) => isFarAway(st[k]));
    if (!sides.length) return;
    for (const k of sides) st.setProperty(k, 'auto', 'important');
    for (const [k, v] of [['width', '1px'], ['height', '1px'], ['overflow', 'hidden'], ['clip-path', 'inset(50%)'], ['white-space', 'nowrap']]) {
      st.setProperty(k, v, 'important');
    }
  };
  const walk = (rules) => { for (const r of rules || []) { if (r.style) fix(r.style); if (r.cssRules) walk(r.cssRules); } };
  for (const sheet of doc.styleSheets) {
    try { walk(sheet.cssRules); } catch (e) { /* hoja de otro origen: no se puede leer */ }
  }
  doc.querySelectorAll('[style*="-"]').forEach((el) => fix(el.style));
}

function injectThemeIntoContent(contents) {
  const settings = Settings.getAll();
  const colors = getThemeColors();
  const fontFamily = getFontFamily(settings);

  try {
    const doc = contents.document;
    if (!doc || !doc.head) return;

    // Remove old theme style if exists
    const oldStyle = doc.getElementById('bookreader-theme');
    if (oldStyle) oldStyle.remove();

    applyDocLang(doc);
    const style = doc.createElement('style');
    style.id = 'bookreader-theme';
    const isSerif = settings.fontFamily === 'serif';
    // No tocar el ancho ni el padding HORIZONTAL del body: epub.js calcula la
    // paginación multi-columna a partir del ancho del body y alterarlo deja
    // colarse una franja de la página siguiente (el bug de "2 columnas"). Sí
    // reducimos el padding VERTICAL para aprovechar la altura (sobre todo en
    // horizontal). line-height y font-family se fuerzan también en los párrafos
    // porque muchos EPUB los fijan en su propio CSS y ganarían al de body.
    style.textContent = `
      ${isSerif ? literataFontFaces() : ''}
      html, body {
        background: ${colors.bg} !important;
        color: ${colors.text} !important;
      }
      body {
        font-family: ${fontFamily} !important;
        font-size: ${settings.fontSize}px !important;
        line-height: ${settings.lineHeight} !important;
        padding: 6px 16px !important;   /* margen mínimo tipo Play Books */
        -webkit-touch-callout: none;    /* evita el menú nativo de iOS al seleccionar */
      }
      p, div, span, li, h1, h2, h3, h4, h5, h6, a, blockquote, td, th, em, strong, i, b {
        color: ${colors.text} !important;
        font-family: ${fontFamily} !important;
        line-height: ${settings.lineHeight} !important;
      }
      p { margin-bottom: 0.8em !important; }
      ${bookTypography(settings)}
      ${scrollBarsGap()}
      #br-end { margin: 3em 0 0; padding: 1.5em 0 6em; border-top: 1px solid ${colors.text}33;
        text-align: center; -webkit-user-select: none; user-select: none; }
      #br-end p.br-end-lead, #br-end p.br-end-title { margin: 0 0 1em !important; opacity: .65; text-align: center !important;
        font-size: .85em !important; }
      #br-end p.br-end-title { opacity: 1; font-size: 1.1em !important; font-weight: 600; }
      #br-end .br-end-btn { display: block; width: 60%; min-width: 14em; max-width: 26em; margin: 0 auto; min-height: 48px; padding: 12px 16px;
        border: 0; border-radius: 12px; cursor: pointer; font: inherit; font-size: .95em;
        font-weight: 600; background: ${colors.text}; color: ${colors.bg}; }
      #br-end .br-end-btn:focus-visible { outline: 2px solid ${colors.text}; outline-offset: 3px; }
    `;
    doc.head.appendChild(style);
    doc.body.style.background = colors.bg;
  } catch(e) {
    console.warn('Could not inject theme into content:', e);
  }
}

function updateProgress(location) {
  if (!book || !location || !location.start) return;

  let pct = 0;
  try {
    if (book.locations && book.locations.percentageFromCfi) {
      pct = Math.round(book.locations.percentageFromCfi(location.start.cfi) * 100);
    }
  } catch(e) {
    // Locations not generated yet
  }

  const bar = document.getElementById('progress-bar');
  const text = document.getElementById('progress-text');
  const pageEl = document.getElementById('progress-page');
  if (bar) bar.style.width = pct + '%';
  if (text) text.textContent = pct + '%';

  // "Página" por localizaciones de epub.js (~1024 chars cada una). Si el índice no
  // viene en la ubicación, se estima desde el porcentaje. Sin localizaciones aún: —.
  let total = 0;
  try { total = book.locations && book.locations.length ? book.locations.length() : 0; } catch (e) { /* sin locs */ }
  let cur = location.start.location || 0;
  if (!cur && total) cur = Math.max(1, Math.round((pct / 100) * total));
  if (pageEl) pageEl.textContent = total ? t('Pág. {n} / {total}', { n: cur, total }) : '—';

  // El índice de localización va con el %: es la UNIDAD con la que el registro de lectura
  // mide cuánto se ha avanzado (P25). El % redondeado a entero no sirve — 1% de un libro
  // de 400 localizaciones son 4 de golpe.
  // Y cuántas localizaciones abarca la pantalla: de eso depende qué es una vuelta de página.
  const spanned = Math.max(0, (location.end?.location || 0) - (location.start.location || 0));
  if (onProgressCallback) onProgressCallback(pct, cur, spanned);
}

// Salto por fracción [0..1] de la barra de progreso: convierte a CFI con las
// localizaciones y muestra esa parte del libro. No-op si aún no hay localizaciones.
export async function seekToFraction(f) {
  if (!rendition || !book) return;
  ReadingLog.markJump();     // arrastrar la barra de progreso tampoco
  const seq = ++navSeq;
  markJump(null, seq);
  const frac = Math.min(1, Math.max(0, f));
  let cfi = null;
  try {
    if (book.locations && book.locations.cfiFromPercentage) cfi = book.locations.cfiFromPercentage(frac);
  } catch (e) { /* sin localizaciones */ }
  if (cfi) {
    markJump(cfi, seq);
    try { await displayCfi(cfi); } catch (e) { /* CFI no válido */ }
    reanchorTask = reanchorWhenSettled(cfi, seq);
  }
}

// Enlaces del índice relativos a SU documento. El EPUB 3 dice que los href del nav se
// resuelven respecto al propio nav; epub.js los deja tal cual. Con el nav en una subcarpeta
// (`text/nav.xhtml`, como en «El Turrero Post»), el índice pide `turra-1.xhtml` y el capítulo
// se llama `text/turra-1.xhtml`: no lo encuentra y el clic no hace nada. Y no solo el clic:
// marcar el capítulo actual, el del pie y el repaso del agente comparan con esos mismos href.
// Se resuelven una vez, en sitio, para todos. Un href que ya casa con el spine no se toca.
//
// Y el mismo fichero puede venir escrito de dos formas: los EPUB de Gutenberg (la «Niebla» de
// muestra) dicen `%40` en el índice y `@` en el manifiesto. epub.js solo prueba `encodeURI`, que
// no toca la @, y pulsar un capítulo daba «No Section Found». Se compara ya descodificado, y al
// índice se le pone el href TAL CUAL está en el manifiesto, que es con el que se compara después.
const decodePath = (p) => { try { return decodeURIComponent(p); } catch (e) { return p; } };

function spineHrefFinder(b) {
  const byPath = new Map();
  b.spine.each((s) => { if (s?.href && !byPath.has(decodePath(s.href))) byPath.set(decodePath(s.href), s.href); });
  return (path) => byPath.get(decodePath(path)) || null;
}

// Los enlaces DENTRO del texto (el índice impreso de Gutenberg) llevan la misma escritura y no
// pasan por el índice: van directos a `spine.get`. Aquí se le da la misma tolerancia.
export function tolerateEncodedHrefs(b) {
  const find = spineHrefFinder(b);
  const get = b.spine.get.bind(b.spine);
  b.spine.get = (target) => {
    const hit = get(target);
    if (hit || typeof target !== 'string') return hit;
    const href = find(target.split('#')[0]);
    return href ? get(href) : null;
  };
}

export function normalizeNavHrefs(b) {
  const navPath = b?.packaging?.navPath || '';
  const dir = navPath.includes('/') ? navPath.slice(0, navPath.lastIndexOf('/') + 1) : '';
  const toc = b?.navigation?.toc;
  if (!toc) return 0;
  const find = spineHrefFinder(b);
  const inSpine = (h) => !!b.spine.get(h.split('#')[0]);
  const resolve = (href) => {
    const [path, frag] = href.split('#');
    const parts = [];
    for (const seg of (dir + path).split('/')) {
      if (seg === '..') parts.pop();
      else if (seg && seg !== '.') parts.push(seg);
    }
    return parts.join('/') + (frag != null ? '#' + frag : '');
  };
  let fixed = 0;
  const walk = (items) => {
    for (const it of items || []) {
      if (it.href && !inSpine(it.href)) {
        const frag = it.href.includes('#') ? it.href.slice(it.href.indexOf('#')) : '';
        const href = find(it.href.split('#')[0]) || find(resolve(it.href).split('#')[0]);
        if (href) { it.href = href + frag; fixed++; }
      }
      walk(it.subitems);
    }
  };
  walk(toc);
  return fixed;
}

function updateChapterInfo() {
  if (!rendition || !book) return;
  const nav = book.navigation;
  if (!nav || !nav.toc) return;

  const location = rendition.currentLocation();
  if (!location || !location.start) return;

  // La entrada del índice de esta sección, en CUALQUIER nivel: con el primer nivel solo, un
  // índice agrupado (años, partes sin enlace propio) nunca casaba y no había capítulo.
  const href = location.start.href;
  let chapter = null;
  const walk = (items) => {
    for (const t of items || []) {
      if (chapter) return;
      if (t.href && t.href.includes(href)) { chapter = t; return; }
      walk(t.subitems);
    }
  };
  walk(nav.toc);
  const label = chapter?.label?.trim();
  if (label && onChapterCallback) onChapterCallback(label);
  // IA2 · Emitir SOLO en cambio real de capítulo (updateChapterInfo se llama en cada
  // render). Lo escucha el panel para el repaso al terminar capítulo (Pepito Grillo).
  if (label && label !== lastChapterLabel) {
    lastChapterLabel = label;
    window.dispatchEvent(new CustomEvent('reader:chapter-changed', { detail: { label } }));
  }
}

// Guardado de la posición, con rebote.
//
// Se llamaba en cada `relocated`, o sea en CADA pase de página, y hace dos
// localStorage.setItem —que son síncronos y bloquean el hilo— más un evento que despierta
// al SyncEngine, justo mientras corre la animación de página. Con rebote se escribe una
// vez cuando el lector se para, que es cuando la posición significa algo.
//
// El rebote NO puede costar la posición: en móvil la PWA muere sin avisar. Por eso se
// vacía al ocultarse la pestaña, igual que ya hacía el progreso en app.js.
const SAVE_POS_MS = 400;
let savePosTimer = 0;

function saveLastPosition() {
  clearTimeout(savePosTimer);
  savePosTimer = setTimeout(flushLastPosition, SAVE_POS_MS);
}

export function flushLastPosition() {
  clearTimeout(savePosTimer);
  savePosTimer = 0;
  if (book && currentCfi) {
    try {
      const key = bookKey();
      // Misma posición que la guardada → no se re-sella. Abrir un libro re-emite su posición
      // restaurada; sellarla con la hora actual la convertía en «la más reciente» para el LWW
      // del sync, y abrir el libro en un dispositivo con la posición vieja (o que se abra solo
      // al arrancar) pisaba la buena del otro: al día siguiente abría donde no lo dejaste.
      if (Storage.get('lastPosition_' + key) === currentCfi) return;
      Storage.set('lastPosition_' + key, currentCfi);
      // Sello para el LWW del sync (la posición es un escalar sin updatedAt propio)
      Storage.set('lastPositionAt_' + key, Date.now());
      window.dispatchEvent(new CustomEvent('bookreader:data-changed'));
    } catch(e) {
      console.warn('Could not save position:', e);
    }
  }
}

// `pagehide` cubre lo que `visibilitychange` no ve en iOS (volver al escritorio matando
// la app). Ambos son idempotentes: si no hay nada pendiente, no escriben.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushLastPosition();
});
window.addEventListener('pagehide', flushLastPosition);

// En modo scroll, epub.js (flow 'scrolled-doc') no desplaza: next()/prev() saltan de sección.
// Por eso hay DOS familias de navegación:
//  - prev()/next(): pasar página (paginado) o CAPÍTULO (scroll). Las usan los botones del pie.
//  - tapPrev()/tapNext(): toques laterales (paginado) y flechas. En scroll SOLO desplazan una pantalla
//    (con solape, para no perder la línea de lectura) y nunca cambian de capítulo: el cambio
//    es una decisión explícita (botón del pie o panel de fin de capítulo).
const SCROLL_TAP_FRACTION = 0.9;
// Desplazarse en scroll ES navegar: libera el pin de un reflujo anterior (si no, 'relocated'
// seguía ignorado y la posición se congelaba en el punto del último cambio de tamaño, al que
// volvía el siguiente) y caduca el ancla del último salto.
function userScrolled() { releasePin(); navSeq++; }

// Alto de las barras overlay que tapan el texto ahora mismo (táctil, barras a la vista).
function barsOverlap() {
  if (!COARSE || document.body.classList.contains('immersive')) return 0;
  const css = getComputedStyle(document.documentElement);
  const px = (n) => parseInt(css.getPropertyValue(n), 10) || 52;
  return px('--header-height') + px('--footer-height');
}

function scrollTapStep(dir) {
  userScrolled();
  const sc = document.querySelector('#epub-container .epub-container');
  if (!sc || sc.scrollHeight <= sc.clientHeight) return;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Lo que se ve de verdad: con las barras a la vista, lo que tapan no cuenta.
  const visible = Math.max(sc.clientHeight / 2, sc.clientHeight - barsOverlap());
  sc.scrollBy({ top: (dir === 'next' ? 1 : -1) * visible * SCROLL_TAP_FRACTION,
    behavior: reduce ? 'auto' : 'smooth' });
}

export function prev() {
  releasePin();
  navSeq++;
  if (rendition) rendition.prev();
}

export function next() {
  releasePin();
  navSeq++;
  if (rendition) rendition.next();
}

export function tapPrev() {
  if (getReadingMode() === 'scroll') return scrollTapStep('prev');
  prev();
}

export function tapNext() {
  if (getReadingMode() === 'scroll') return scrollTapStep('next');
  next();
}

// Los botones del pie pasan capítulo en scroll y página en el resto: que el lector de
// pantalla lo diga.
export function syncNavLabels() {
  const cap = !!book && getReadingMode() === 'scroll';
  const pv = document.getElementById('prev-btn'), nx = document.getElementById('next-btn');
  if (pv) pv.setAttribute('aria-label', t(cap ? 'Capítulo anterior' : 'Página anterior'));
  if (nx) nx.setAttribute('aria-label', t(cap ? 'Capítulo siguiente' : 'Página siguiente'));
}

// ---- Panel de fin de capítulo (modo scroll) ---------------------------------
// Al final del documento, como continuación del texto: dice que se acabó el capítulo y
// ofrece el siguiente. Va al FINAL del body (no al principio) para no desplazar los índices
// de los hijos del body, de los que dependen los CFI guardados. El iframe no tiene scripts,
// así que el clic se engancha desde aquí.
function tocTitleOf(section) {
  if (!section) return '';
  const walk = (items) => {
    for (const it of items || []) {
      let s = null;
      try { s = it.href && book.spine.get(it.href.split('#')[0]); } catch (e) { /* href raro */ }
      if (s && s.index === section.index && it.label) return it.label.trim();
      const sub = walk(it.subitems);
      if (sub) return sub;
    }
    return '';
  };
  return walk(book?.navigation?.toc);
}

function injectEndPanel(contents) {
  try {
    const doc = contents.document;
    if (!doc || !doc.body) return;
    doc.getElementById('br-end')?.remove();
    if (getReadingMode() !== 'scroll') return;
    const section = book.spine.get(contents.sectionIndex);
    const nextSec = section && section.next();
    const here = tocTitleOf(section);
    const el = doc.createElement('div');
    el.id = 'br-end';
    el.setAttribute('role', 'navigation');
    const mk = (tag, cls, txt) => { const n = doc.createElement(tag); if (cls) n.className = cls; n.textContent = txt; return n; };
    el.appendChild(mk('p', 'br-end-lead', here ? t('Fin de «{c}»', { c: here }) : t('Fin del capítulo')));
    if (nextSec) {
      const nt = tocTitleOf(nextSec);
      const btn = mk('button', 'br-end-btn', nt ? t('Siguiente: {c}', { c: nt }) : t('Siguiente capítulo'));
      btn.type = 'button';
      // Un toque que solo frena la inercia del scroll no es una decisión de cambiar de capítulo.
      btn.addEventListener('click', () => { if (Date.now() - lastScrollAt > 450) next(); });
      el.appendChild(btn);
    } else {
      el.appendChild(mk('p', 'br-end-title', t('Has terminado el libro')));
      const btn = mk('button', 'br-end-btn', t('Volver a la biblioteca'));
      btn.type = 'button';
      btn.addEventListener('click', () => window.dispatchEvent(new CustomEvent('reader:close-book')));
      el.appendChild(btn);
    }
    doc.body.appendChild(el);
  } catch (e) { /* el panel nunca puede estorbar la lectura */ }
}

export async function goTo(cfi) {
  releasePin();
  ReadingLog.markJump();     // índice, marcador, subrayado o cita: navegar no es leer
  const seq = ++navSeq;
  markJump(cfi, seq);
  if (!rendition) return;
  NavDebug.reset(`goTo  vp=${window.innerWidth}x${window.innerHeight} dpr=${window.devicePixelRatio} coarse=${COARSE}`);
  navSnapshot('antes', cfi);
  await displayCfi(cfi);
  navSnapshot('display#1', cfi);
  // epub.js mal-pagina a veces el PRIMER display dentro de una sección larga recién
  // maquetada: calcula la posición antes de que asienten las columnas y el objetivo cae
  // en otra página (síntoma: las citas del agente no llevaban a la frase referida). Un
  // segundo display, ya con el layout estable, lo corrige — verificado E2E: 10/16 → 15/16
  // de citas caen en la página correcta. Barato: la sección ya está cargada; si el primero
  // acertó, el segundo es un no-op sin salto visible.
  await new Promise(r => requestAnimationFrame(() => r()));
  if (seq !== navSeq || !rendition) return;
  await displayCfi(cfi);
  navSnapshot('display#2', cfi);
  if (NavDebug.enabled()) setTimeout(() => navSnapshot('final+4s', cfi), 4000);
  // Y un tercer anclaje cuando el contenido asiente de verdad (fuente, imágenes). NO se
  // espera: quien llama —la ficha de un marcador o subrayado, una cita del agente— cierra
  // la sidebar al volver, y bloquearlo hasta 3 s dejaría el panel abierto mirando.
  reanchorTask = reanchorWhenSettled(cfi, seq);
}

// Promesa del re-anclaje en vuelo. La usan los tests para esperar al reflujo tardío sin
// dormir a ciegas; en la app nadie necesita esperarlo.
export function whenReanchored() {
  return reanchorTask;
}

export function getRendition() {
  return rendition;
}

export function getBook() {
  return book;
}

export function getNavigation() {
  return book?.navigation || null;
}

// Cuántas localizaciones tiene el libro (0 si aún no se han generado). Es el «total» de
// getPageInfo: lo usa el minimapa para pasar páginas a fracción del libro.
export function getLocationsTotal() {
  try { return book?.locations?.length?.() || 0; } catch (e) { return 0; }
}

// Nº de página (índice de localización de epub.js, ~1024 chars) y total, a partir de
// un CFI. Sirve para mostrar la página de un marcador. Devuelve null si aún no hay
// localizaciones generadas o el CFI no es resoluble.
export function getPageInfo(cfi) {
  try {
    if (!book || !book.locations || !book.locations.length) return null;
    const total = book.locations.length();
    if (!total) return null;
    let page = book.locations.locationFromCfi(cfi);
    if (page == null || page < 0) {
      // Sin índice directo: estimar por porcentaje.
      const pct = book.locations.percentageFromCfi(cfi);
      page = Math.max(1, Math.round(pct * total));
    }
    return { page: page || 1, total };
  } catch (e) {
    return null;
  }
}

// Dónde empieza cada entrada del índice: su CFI (para marcar la subsección que se lee) y
// su página (para pintarla junto al título). Recibe los href del TOC y devuelve
// Map<href, { cfi, page }>; `page` es null sin localizaciones todavía, y `cfi` es null
// cuando la entrada es el fichero entero. Lo deja además en `tocTargets`, que es lo que
// lee getCurrentTocHref(): una sola resolución para el número y para la marca.
//
// Detalles que costaron descubrir:
//  - `cfiBase` NO es un CFI válido por sí solo (epub.js: "not a valid argument for
//    EpubCFI"); hay que componer el CFI del inicio del documento.
//  - Muchos EPUB (los de Gutenberg, y cualquier libro técnico de O'Reilly) meten decenas
//    de secciones en un solo fichero y las distinguen por ancla. Quedarse en la sección da
//    la MISMA página a todas, que es peor que no poner número.
//  - En el epub.js vendorizado (0.3.93) `section.load()` resuelve con `this.contents`, el
//    `documentElement` —un Element, sin `getElementById`—, no con el Document. Antes se le
//    pedía el ancla a eso, lanzaba `doc.getElementById is not a function`, el catch lo
//    tragaba y TODAS las entradas de un fichero caían a la página del capítulo: medido con
//    *Site Reliability Engineering* (EPUB, 1317 locations), Hiring/Training/Career
//    Management decían 241/241/241 y están en 241/265/312. El Document bueno es el que
//    `load()` deja colgado en `section.document`.
//  - Coste medido con ese libro (693 entradas, un fichero por capítulo): 173-201 ms en
//    Chromium con viewport de iPad, una vez por apertura, después de las localizaciones y
//    sin bloquear la lectura. Se guarda en memoria y no en disco: no compensa otro almacén
//    (ni su invalidación) para una pasada de dos décimas.
//
// Se agrupa por fichero para cargar cada sección una sola vez, y se descarga solo lo
// que hayamos cargado nosotros (una sección ya cargada puede estar renderizándose).
export async function resolveToc(hrefs) {
  const out = new Map();
  const mine = book;
  if (!mine?.spine) return out;
  const CFI = window.ePub && window.ePub.CFI;

  const byFile = new Map();
  for (const href of hrefs) {
    const [file, anchor] = String(href).split('#');
    if (!byFile.has(file)) byFile.set(file, []);
    byFile.get(file).push({ href, anchor });
  }

  const targets = new Map();
  for (const [file, entries] of byFile) {
    let section = null;
    try { section = mine.spine.get(file); } catch (e) { /* href no resoluble */ }
    if (!section?.cfiBase) continue;

    const basePage = getPageInfo(`epubcfi(${section.cfiBase}!/4/2)`)?.page ?? null;

    let doc = null, loadedByUs = false;
    if (entries.some((e) => e.anchor)) {
      try {
        if (!section.document) { await section.load(mine.load.bind(mine)); loadedByUs = true; }
        doc = section.document || null;
      } catch (e) { /* sin documento: nos quedamos en el inicio de la sección */ }
    }
    if (book !== mine) return out;   // se cambió de libro a mitad: esto ya no es de nadie

    for (const e of entries) {
      let cfi = null, page = basePage;
      if (e.anchor && doc) {
        try {
          // El href puede venir percent-encoded (`#caf%C3%A9`) y el id no; y `name` para los
          // EPUB 2 viejos que anclan con <a name>, no con id.
          let id = e.anchor;
          try { id = decodeURIComponent(e.anchor); } catch (err) { /* % suelto: tal cual */ }
          const el = doc.getElementById(e.anchor) || doc.getElementById(id)
            || doc.querySelector(`[name="${CSS.escape(id)}"]`);
          if (el) {
            cfi = section.cfiFromElement(el);
            page = getPageInfo(cfi)?.page ?? basePage;
          }
        } catch (err) { /* ancla no resoluble: inicio de la sección */ }
      }
      let parsed = null;
      try { if (cfi && CFI) parsed = new CFI(cfi); } catch (err) { cfi = null; }
      targets.set(e.href, { spine: section.index, cfi: parsed });
      out.set(e.href, { cfi, page });
    }

    if (loadedByUs) { try { section.unload(); } catch (e) { /* ya descargada */ } }
  }
  if (book === mine) tocTargets = targets;
  return out;
}

// Qué hay en la fracción [0..1] de la barra, SIN navegar: alimenta la burbuja que
// sigue al dedo mientras se arrastra. Página, total y capítulo si se puede resolver.
export function getSeekPreview(f) {
  try {
    if (!book?.locations?.cfiFromPercentage) return null;
    const frac = Math.min(1, Math.max(0, f));
    const cfi = book.locations.cfiFromPercentage(frac);
    if (!cfi) return null;
    const info = getPageInfo(cfi);
    let chapter = '';
    try {
      const href = book.spine.get(cfi)?.href;
      const item = href && book.navigation?.toc?.find((t) => t.href.includes(href));
      chapter = item?.label?.trim() || '';
    } catch (e) { /* sin capítulo resoluble: la burbuja enseña solo la página */ }
    return { page: info?.page || null, total: info?.total || 0, chapter };
  } catch (e) {
    return null;
  }
}

export function getTitle() {
  return book?.packaging?.metadata?.title || t('Sin título');
}

export function getAuthor() {
  return book?.packaging?.metadata?.creator || '';
}

// Portada del epub como dataURL (para guardarla en la biblioteca). '' si no hay.
export async function getCoverDataUrl() {
  try {
    if (!book) return '';
    const url = await book.coverUrl();
    if (!url) return '';
    const blob = await fetch(url).then(r => r.blob());
    return await new Promise((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => resolve('');
      fr.readAsDataURL(blob);
    });
  } catch { return ''; }
}

export function onProgress(cb) {
  onProgressCallback = cb;
}

export function onChapter(cb) {
  onChapterCallback = cb;
}

export function getCurrentChapterLabel() {
  if (!book || !rendition) return '';
  const nav = book.navigation;
  if (!nav || !nav.toc) return '';

  const location = rendition.currentLocation();
  if (!location || !location.start) return '';

  const href = location.start.href;
  const chapter = nav.toc.find(t => t.href.includes(href));
  return chapter ? chapter.label.trim() : '';
}

// href (tal cual está en el índice) de la entrada que corresponde a lo que se está
// leyendo AHORA, para marcarla en el sidebar (y, por la misma vía, el capítulo del pie).
//
// Con las anclas resueltas (resolveToc) es la entrada que empezó MÁS TARDE sin pasar de
// la posición actual: la sección más concreta en la que estás. A igualdad de inicio gana
// la que va después en el índice, que es la más anidada (un capítulo y su primera sección
// que arrancan en el mismo sitio → la sección). Antes se devolvía la PRIMERA entrada del
// fichero, y en un libro con un fichero por capítulo la marca no bajaba nunca de capítulo:
// medido en *Site Reliability Engineering*, leyendo Career Management (location 312) el
// índice marcaba «5. SRE Hiring, Training, and Career Management». En modo scroll, sin
// saltos de página que orienten, el índice es la única referencia, y mentía.
//
// Mientras las anclas no están resueltas (el primer instante de la apertura, o un libro
// sin localizaciones) se queda el criterio de antes: la primera entrada del fichero.
// '' si no se puede resolver.
export function getCurrentTocHref() {
  if (!book || !rendition) return '';
  const nav = book.navigation;
  if (!nav || !nav.toc) return '';

  // La que epub.js dejó en el último relocated, si la hay: `currentLocation()` recalcula el
  // rango visible y cuesta ~6 ms (medido, iPad emulado, capítulo de 88 locations), y esto se
  // llama en cada relocated. Si un 'rendered' llega antes que su relocated, la marca de ese
  // instante es la vieja y la corrige el relocated que viene detrás.
  const location = rendition.location?.start?.cfi ? rendition.location : rendition.currentLocation();
  if (!location || !location.start) return '';

  const byAnchor = tocTargets && currentTocHrefByAnchor(nav.toc, location);
  if (byAnchor) return byAnchor;

  const href = location.start.href;
  let match = '';
  const walk = (items) => {
    for (const item of items || []) {
      if (match) return;
      if (item.href && item.href.includes(href)) { match = item.href; return; }
      walk(item.subitems);
    }
  };
  walk(nav.toc);
  return match;
}

// Inicio de una entrada frente a otra (o frente a la posición actual): primero por
// fichero del spine; dentro del fichero, la entrada sin CFI (el fichero entero) va antes
// que cualquier ancla, y entre anclas manda el orden del CFI.
// Un solo comparador para todas las comparaciones (hasta 693 por marca en un índice
// técnico), en vez de un EpubCFI nuevo en cada una.
let cfiComparator = null;
function compareTocStart(a, b) {
  if (a.spine !== b.spine) return a.spine < b.spine ? -1 : 1;
  if (!a.cfi || !b.cfi) return (a.cfi ? 1 : 0) - (b.cfi ? 1 : 0);
  if (!cfiComparator) cfiComparator = new window.ePub.CFI();
  return cfiComparator.compare(a.cfi, b.cfi);
}

// La entrada del índice que empezó más tarde sin pasar de `pos` ({spine, cfi}). A igualdad
// gana la que va después en el índice (la más anidada). `<= 0`: una entrada que empieza
// justo ahí ya cuenta (el salto del índice deja el ancla alineada al borde superior, y su
// CFI es prefijo de lo que se ve).
function lastTocStartedAt(toc, pos) {
  let best = null, href = '';
  const walk = (items) => {
    for (const item of items || []) {
      const t = item.href && tocTargets.get(item.href);
      if (t && compareTocStart(t, pos) <= 0 && (!best || compareTocStart(t, best) >= 0)) {
        best = t; href = item.href;
      }
      walk(item.subitems);
    }
  };
  walk(toc);
  return href;
}

function tocPos(edge) {
  try {
    return edge && edge.index != null ? { spine: edge.index, cfi: new window.ePub.CFI(edge.cfi) } : null;
  } catch (e) { return null; }
}

function currentTocHrefByAnchor(toc, location) {
  const top = tocPos(location.start);
  if (!top) return '';
  // Una sección corta al final de un capítulo (la «Conclusion») no puede subir al borde
  // superior: el documento se acaba antes. Medido, saltar a ch05_conclusion (location 326)
  // dejaba arriba el final de la sección anterior y la marca decía «Attrition and
  // Retention». Dos casos en que cuenta lo que se VE y no solo el borde de arriba:
  //  - la entrada a la que se acaba de saltar, mientras se esté ahí (`jumpSeq === navSeq`;
  //    desplazarse o navegar lo caduca) y siga a la vista: cubre también el paginado;
  //  - en scroll, con el documento desplazado hasta el fondo: la última entrada que asoma.
  const bottom = tocPos(location.end);
  const jumped = jumpSeq === navSeq && jumpCfi && tocTargets.get(jumpCfi);
  if (bottom && jumped && compareTocStart(jumped, top) > 0 && compareTocStart(jumped, bottom) <= 0) {
    return jumpCfi;
  }
  return lastTocStartedAt(toc, bottom && scrolledToBottom() ? bottom : top);
}

// El contenedor del modo scroll está al fondo (con 2 px de holgura por el redondeo de
// scrollTop en pantallas con DPR fraccionario). En paginado no hay tal contenedor: false.
function scrolledToBottom() {
  if (getReadingMode() !== 'scroll') return false;
  const sc = document.querySelector('#epub-container .epub-container');
  return !!sc && sc.scrollHeight > sc.clientHeight && sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2;
}

// `bookId` es el hash del fichero (el id canónico). Con él, las locations se guardan tras
// generarlas y se reponen en las aperturas siguientes: generarlas recorre el libro ENTERO
// y se rehacía cada vez. Sin id (aperturas sueltas que aún no lo han calculado) se
// comporta como antes y simplemente las genera.
export async function generateLocations(bookId) {
  if (!book) return;
  if (bookId) {
    try {
      const guardadas = await AiDB.loadLocations(bookId);
      // `load()` devuelve las locations ya pobladas; si el formato no le cuadra, lanza y
      // caemos a generarlas, que es el camino de siempre.
      if (guardadas) { book.locations.load(guardadas); if (book.locations.length()) return; }
    } catch (e) { console.warn('locations guardadas no válidas, se regeneran:', e); }
  }
  await book.locations.generate(1024);
  if (bookId) {
    try { await AiDB.saveLocations(bookId, book.locations.save()); }
    catch (e) { console.warn('no se pudieron guardar las locations:', e); }
  }
}

// Recalcula el progreso desde la posición actual. Necesario tras restaurar la
// posición al abrir: el display() ocurre antes de generar las localizaciones,
// así que el % saldría 0 hasta moverse; lo refrescamos una vez generadas.
export function refreshProgress() {
  if (!rendition) return;
  try {
    const loc = rendition.currentLocation();
    if (loc && loc.start) updateProgress(loc);
  } catch (e) { /* currentLocation no lista */ }
}
