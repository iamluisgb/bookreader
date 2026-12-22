// UI de subrayados y barra de selección del lector EPUB. Extraído de app.js
// (T8, ver CHANGELOG). Gestiona: la selección (táctil vía touch-select / nativa en
// escritorio), la barra de acciones (color, nota, copiar, preguntar al agente) y
// la lista de subrayados de la sidebar. El estado de selección es local a este
// módulo. Público: initHighlights, setupHighlights, renderHighlights,
// hideHighlightTooltip.
import { t } from './i18n.js';
import * as EpubReader from './epub-reader.js';
import * as PdfReader from './pdf-reader.js';
import * as Highlights from './highlights.js';
import { icon } from './ui/icons.js';
import { escapeHtml } from './ui/escape.js';
import { dehyphenate } from './ui/text.js';
import { alertBox } from './ui/dialog.js';
import { shareQuote } from './share-card.js';
import { toast } from './ai/toast.js';
import * as Hints from './ui/hints.js';
import { whenLabel, fullWhen } from './ui/when.js';
import { toScreen, anchorRect } from './ui/frame-rect.js';
import * as PdfTextSelect from './pdf-text-select.js';
import * as PdfTouchSelect from './pdf-touch-select.js';
import * as Storage from './storage.js';
import { locate } from './pdf-anchor.js';
import { locateMany as locateEpub } from './epub-anchor.js';
import { closeIfCovering } from './ui/sidebar.js';
import { chapterName, tocEntryAtPage } from './toc-marks.js';

const DEFAULT_COLOR = '#ffd54f';
const COLORS = ['#ffd54f', '#81c784', '#64b5f6', '#f06292'];
// P38 · Subrayar es un toque con el ÚLTIMO color usado (el punto del botón dice cuál). Elegir
// otro en el menú, o recolorear un subrayado, lo cambia.
const LAST_COLOR_KEY = 'hl_last_color';
function lastColor() {
  const c = Storage.get(LAST_COLOR_KEY, DEFAULT_COLOR);
  return COLORS.includes(c) ? c : DEFAULT_COLOR;
}
function rememberColor(c) {
  if (COLORS.includes(c)) Storage.set(LAST_COLOR_KEY, c);
}

// Título/autor del libro abierto, para la tarjeta-cita al compartir (P11). Lo fija
// app.js al abrir (biblioteca o archivo); degrada a vacío si no se conoce.
let bookMeta = { title: '', author: '', cover: '' };
// Mezcla: un campo que no viene se conserva. Antes sustituía el objeto entero, y regenerar
// la portada (`setBookMeta({ cover })`) borraba el título y el autor de la tarjeta-cita.
export function setBookMeta(m = {}) {
  for (const k of ['title', 'author', 'cover']) if (m[k] !== undefined) bookMeta[k] = m[k] || '';
  window.dispatchEvent(new CustomEvent('book:meta', { detail: { ...bookMeta } }));
}

// Compartir un pasaje como tarjeta-cita PNG (Web Share o descarga).
async function shareHighlight(text) {
  try {
    await shareQuote({ quote: dehyphenate(text), title: bookMeta.title, author: bookMeta.author, cover: bookMeta.cover });
  } catch (e) {
    console.warn('No se pudo compartir la cita:', e);
    try { alertBox('No se pudo generar la imagen para compartir.'); } catch (_) {}
  }
}

export function initHighlights() {
  Highlights.setOnChange(() => renderHighlights());

  // Export button
  document.getElementById('export-highlights-btn')?.addEventListener('click', () => {
    // El título que se ve (el del usuario si lo cambió), no el de los metadatos.
    const title = bookMeta.title || (EpubReader.isLoaded() ? EpubReader.getTitle() : 'PDF');
    const result = Highlights.exportJSON(title);
    if (!result) {
      alertBox('No hay subrayados para exportar');
    }
  });
}

let tempSelCfi = null;
let lastSelWin = null;   // ventana del iframe de la última selección (escritorio)
let pdfPending = null;   // selección de PDF VIVA (se refresca con selectionchange; ver setupPdfSelection)

export function setupHighlights() {
  const rendition = EpubReader.getRendition();
  if (!rendition) return;

  // Táctil: la selección la gestiona el módulo touch-select (mantener pulsado +
  // tiradores propios). Al terminar nos entrega cfi/texto/rect ya listos; el
  // propio módulo pinta el resaltado y los tiradores, así que aquí solo
  // mostramos la barra de acciones.
  if (EpubReader.isCoarsePointer && EpubReader.isCoarsePointer()) {
    EpubReader.onSelect(({ cfiRange, text, rect }) => {
      if (!cfiRange || !text) return;
      showHighlightTooltip(cfiRange, text, rect);
    });
    EpubReader.onSelectionDismiss(() => hideHighlightTooltip());
    EpubReader.onSelectionMove(followSelection);
    return;
  }

  // Escritorio: selección nativa del navegador.
  rendition.on('selected', (cfiRange, contents) => {
    if (!cfiRange) return;

    let text = '', rect = null;
    const win = contents.window;
    try {
      const selection = win.getSelection();
      if (selection && !selection.isCollapsed) {
        text = selection.toString().trim();
        if (selection.rangeCount > 0) {
          // Rect de la selección en coords de PANTALLA. Se ancla en la PRIMERA línea, no en
          // el bounding box: con varias líneas —y sobre todo si la selección cruza un salto
          // de columna— el bounding abarca todo el bloque y su centro cae en medio del
          // párrafo o en el canalón, que es donde aparecía la barra. Y la conversión lleva
          // la escala del viewport además del offset (ver ui/frame-rect.js).
          const a = anchorRect(selection.getRangeAt(0));
          if (a) rect = toScreen(a);
        }
      }
    } catch (e) {
      console.warn('Selection access failed:', e);
    }

    if (!text) return;

    // En escritorio la selección nativa funciona bien y no hay menús del SO que
    // esquivar, así que NO la tocamos: la dejamos viva (el usuario puede
    // extenderla sin límite) y solo mostramos nuestra barra junto a ella. La
    // selección nativa se limpia al cerrar la barra (hideHighlightTooltip).
    lastSelWin = win;
    showHighlightTooltip(cfiRange, text, rect);
    // Cerrar la barra al pulsar en el texto (los clics del iframe no llegan al
    // documento padre). addEventListener deduplica por referencia de función.
    try { win.document.addEventListener('mousedown', hideHighlightTooltip); } catch (e) {}
  });
}

function removeTempSelection(rendition) {
  if (!tempSelCfi) return;
  // epub.js identifica la anotación por (cfi + TIPO); el tipo de highlight() es
  // "highlight" (no la clase CSS).
  try { (rendition || EpubReader.getRendition())?.annotations.remove(tempSelCfi, 'highlight'); } catch (e) {}
  tempSelCfi = null;
}

// Coloca la barra junto al rect (coords de pantalla), con la barra YA medida. Separado de
// positionTooltip porque al desplazarse hay que recolocarla en cada frame, y ahí volver a
// pasar por el display/visibility/rAF haría parpadear.
function placeTooltip(tooltip, rect) {
  const th = tooltip.offsetHeight;
  // La barra se ANCLA en la primera línea (horizontalmente) pero esquiva la selección
  // ENTERA (verticalmente): con varias líneas, ponerla debajo del ancla la dejaba encima
  // del resto de lo marcado, tapando el texto y sin poder alargar la selección.
  const bandaTop = rect.blockTop != null ? rect.blockTop : rect.top;
  const bandaBottom = rect.blockBottom != null ? rect.blockBottom : rect.top + rect.height;
  // P38 · En táctil la barra va FIJA ABAJO, a lo ancho: no persigue al dedo ni choca con
  // los tiradores. Si la selección baja hasta donde estaría la barra, flota como en
  // escritorio, porque taparía justo lo que se acaba de marcar.
  const docked = isDockable() && bandaBottom < window.innerHeight - th - 24;
  tooltip.classList.toggle('is-docked', docked);
  if (docked) { tooltip.style.left = ''; tooltip.style.top = ''; return; }
  const tw = tooltip.offsetWidth;
  const cx = rect.left + rect.width / 2;
  const arriba = bandaTop - th - 10;
  const abajo = bandaBottom + 10;
  let top;
  if (arriba >= 10) top = arriba;
  else if (abajo + th <= window.innerHeight - 10) top = abajo;
  // No cabe entera a ningún lado: al hueco mayor, tapando lo menos posible.
  else if (bandaTop - 10 >= window.innerHeight - 10 - bandaBottom) top = 10;
  else top = window.innerHeight - th - 10;
  const left = Math.max(10, Math.min(cx - tw / 2, window.innerWidth - tw - 10));
  tooltip.style.left = left + 'px';
  tooltip.style.top = Math.max(10, Math.min(top, window.innerHeight - th - 10)) + 'px';
}

// Muestra la barra de selección junto al rect. Compartido por EPUB y PDF.
function positionTooltip(tooltip, rect) {
  tooltip.style.display = 'flex';
  tooltip.style.visibility = 'hidden';
  // Docked de entrada (si toca): así se mide el ancho real de la fila antes de encajarla.
  tooltip.classList.toggle('is-docked', isDockable());
  requestAnimationFrame(() => {
    fitRow();
    // Sin rect no hay nada mejor que el centro; antes se llegaba aquí en silencio siempre
    // que la lectura de la selección fallaba, y la barra aparecía arriba en medio sin
    // relación con lo marcado. Ahora se avisa, porque es un fallo, no un caso normal.
    if (rect) {
      placeTooltip(tooltip, rect);
    } else {
      console.warn('barra de selección sin rect: se coloca centrada');
      tooltip.classList.remove('is-docked');
      const tw = tooltip.offsetWidth, th = tooltip.offsetHeight;
      tooltip.style.left = Math.max(10, window.innerWidth / 2 - tw / 2) + 'px';
      tooltip.style.top = Math.max(10, Math.min(100, window.innerHeight - th - 10)) + 'px';
    }
    tooltip.style.visibility = 'visible';
  });
}

// La selección se ha movido bajo la barra (desplazamiento del lector): se la lleva con ella.
// Los rects GUARDADOS del subrayado son fraccionales sobre la página, así que sobreviven al
// scroll solos; lo único que hay que refrescar es el ancla de la barra.
function followSelection(rect) {
  if (!rect || !isTooltipVisible()) return;
  if (pdfPending) pdfPending.rect = rect;
  placeTooltip(document.getElementById('highlight-tooltip'), rect);
}

// Acciones de agente de la barra de selección (idénticas en EPUB y PDF): preguntar con el
// fragmento adjunto, o una de las acciones rápidas (`data-quick`), que mandan una petición ya
// formulada. `getText` es una FUNCIÓN, no una cadena: en PDF el texto puede cambiar entre que
// se abre la barra y se pulsa la acción (asas de selección), así que se lee al pulsar.
function wireAgentActions(getText, getAnchor = () => ({})) {
  const on = (el, fn) => {
    if (el) el.onclick = () => { fn(getText()); hideHighlightTooltip(); };
  };
  // El panel del agente se carga con `import()` (no pesa en el arranque, ver app.js);
  // el módulo se espera DENTRO del handler, no al importar este fichero.
  const conPanel = (fn) => async (txt) => fn(await import('./ai/panel.js'), txt);
  on(document.getElementById('sel-ask'), conPanel((AiPanel, txt) => AiPanel.quoteSelection(txt)));
  document.querySelectorAll('#highlight-tooltip [data-quick]').forEach((btn) => {
    on(btn, conPanel((AiPanel, txt) => AiPanel.quickAction(btn.dataset.quick, txt)));
  });
  on(document.getElementById('sel-card'), conPanel((AiPanel, txt) => AiPanel.cardFromSelection(txt)));
  // A la libreta (o «Hazme la pregunta» con HQ&A): necesita además DÓNDE está el fragmento,
  // para que la nota vuelva a él. La etiqueta depende de la plantilla de la conversación.
  const nb = document.getElementById('sel-notebook');
  if (nb) {
    nb.onclick = async () => {
      const txt = getText();
      const anchor = getAnchor();
      hideHighlightTooltip();
      (await import('./ai/panel.js')).selectionToNotebook(txt, anchor);
    };
    import('./ai/panel.js').then((m) => {
      const label = nb.querySelector('.sel-notebook-label');
      if (label) label.textContent = m.selectionNotebookLabel();
    }).catch(() => {});
  }
  // Escribir con algo seleccionado ES preguntar (escritorio): la primera tecla abre el chat
  // con el fragmento adjunto y entra en el composer. Sin clic y sin buscar el botón.
  // Lo que se teclea mientras el panel se abre (el import es asíncrono) se recoge aquí y entra
  // entero en el composer: quien escribe rápido no pierde letras.
  typeToAsk = (initial) => {
    const txt = getText();
    const docs = keyDocs.slice();
    let typed = initial;
    const grab = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1) typed += e.key;
      else if (e.key === 'Backspace') typed = typed.slice(0, -1);
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    const release = () => docs.forEach((d) => { try { d.removeEventListener('keydown', grab, true); } catch (e) { /* iframe ya ido */ } });
    hideHighlightTooltip();
    docs.forEach((d) => d.addEventListener('keydown', grab, true));
    import('./ai/panel.js')
      .then((m) => { release(); m.quoteSelection(txt, typed); })
      .catch(() => release());
  };
}

// ---- P38 · Composición de la barra ------------------------------------------
// Las acciones del agente se reparten entre la fila (lo de un toque) y el menú ⋯ cada vez que
// se abre la barra, según lo seleccionado: con una palabra suelta lo útil es qué significa;
// con una fórmula, verla con números; con prosa, explicarla y por qué importa. Los botones se
// MUEVEN (cada uno existe una vez, con su id), no se duplican.
const MENU_ORDER = ['explain', 'why', 'define', 'related', 'counter', 'numeric'];

function looksNumeric(text) {
  return /[=<>^∑∏∫√≈≤≥×÷∂∇πθλσμ]|\b[a-z]_\{?\w|\w\([\w, ]*\)|[{}]|\d\s*[-+*/%]\s*\d/i.test(text);
}

function priorities(text) {
  const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  if (words > 0 && words <= 3) return ['define', 'explain', 'why'];
  if (looksNumeric(text)) return ['explain', 'numeric', 'why'];
  return ['explain', 'why'];
}

function isDockable() {
  return !!(EpubReader.isCoarsePointer && EpubReader.isCoarsePointer());
}

function layoutToolbar(mode, text) {
  const tooltip = document.getElementById('highlight-tooltip');
  const slot = document.getElementById('sel-slot');
  const menuAi = document.getElementById('sel-menu-ai');
  const quick = (k) => tooltip.querySelector(`[data-quick="${k}"]`);
  closeMenu();
  tooltip.classList.remove('is-tight');
  tooltip.classList.toggle('is-editing', mode === 'edit');
  // En modo edición la fila es del subrayado (colores, nota, borrar): el agente, al menú.
  // Si no, hasta dos acciones del agente junto a Preguntar; fitRow quita las que no quepan
  // (en un móvil suele quedar una).
  const slots = mode === 'edit' ? 0 : 2;
  const inline = priorities(text || '').slice(0, slots);
  for (const k of inline) slot.appendChild(quick(k));
  for (const k of MENU_ORDER) if (!inline.includes(k)) menuAi.appendChild(quick(k));
  shortLabels();

  // Un solo juego de colores, que vive donde se usa: en la fila al editar, en la paleta del
  // subrayador en escritorio (aparece al pasar por encima) y en el menú en táctil.
  hidePalette();
  const swatches = [...tooltip.querySelectorAll('.highlight-color')];
  const homeId = mode === 'edit' ? 'sel-colors-edit' : (isDockable() ? 'sel-colors' : 'sel-palette');
  const home = document.getElementById(homeId);
  for (const sw of swatches) home.appendChild(sw);
  document.getElementById('sel-colors').hidden = homeId !== 'sel-colors';
  document.getElementById('sel-colors-sep').hidden = homeId !== 'sel-colors';
  document.getElementById('sel-mark').hidden = mode === 'edit';
  paintMarkDot();
}

// Si la fila no cabe (móvil estrecho, etiquetas largas en inglés), las acciones del agente
// vuelven al menú una a una, y como último recurso «Preguntar» se queda en icono.
function fitRow() {
  const row = document.getElementById('sel-row');
  const slot = document.getElementById('sel-slot');
  const menuAi = document.getElementById('sel-menu-ai');
  const tooltip = document.getElementById('highlight-tooltip');
  const overflows = () => row.scrollWidth > row.clientWidth + 1;
  const cands = [...slot.children];
  shortLabels();
  while (overflows() && slot.lastElementChild) menuAi.appendChild(slot.lastElementChild);
  // Si no ha cabido ninguna, la primera que quepa SOLA (la prioritaria puede ser la más larga).
  if (!slot.children.length && cands.length > 1) {
    for (const c of cands) {
      slot.appendChild(c); shortLabels();
      if (!overflows()) break;
      menuAi.appendChild(c);
    }
  }
  for (const k of MENU_ORDER) {
    const b = menuAi.querySelector(`[data-quick="${k}"]`);
    if (b) menuAi.appendChild(b);
  }
  shortLabels();
  if (overflows()) tooltip.classList.add('is-tight');
}

// En la fila, la etiqueta corta (`data-short`) si la hay: «Qué significa aquí» no cabe junto
// a Preguntar en un móvil y «Qué significa» sí. En el menú, la completa. La primera vez se
// guarda la completa ya traducida, que es lo que translateDom dejó en el botón.
function shortLabels() {
  document.querySelectorAll('#highlight-tooltip .sel-lbl[data-short]').forEach((lbl) => {
    if (!lbl.dataset.full) lbl.dataset.full = lbl.textContent;
    lbl.textContent = lbl.closest('#sel-slot') ? t(lbl.dataset.short) : lbl.dataset.full;
  });
}

function paintMarkDot() {
  const dot = document.querySelector('#sel-mark .sel-mark-dot');
  if (dot) dot.style.background = lastColor();
}

// ---- Paleta del subrayador (escritorio) ----
// Pasar por encima del botón de subrayar enseña los cuatro colores; pulsarlo sigue siendo
// subrayar con el último. Se cierra con un respiro al salir, para que dé tiempo a llegar del
// botón a la paleta sin que desaparezca por el camino.
let paletteTimer = 0;

function showPalette() {
  const palette = document.getElementById('sel-palette');
  const mark = document.getElementById('sel-mark');
  const tooltip = document.getElementById('highlight-tooltip');
  clearTimeout(paletteTimer);
  if (!palette || !palette.children.length || mark.hidden || !isTooltipVisible()) return;
  if (!palette.hidden) return;
  closeMenu();
  palette.hidden = false;
  const tr = tooltip.getBoundingClientRect(), mr = mark.getBoundingClientRect();
  const pw = palette.offsetWidth, ph = palette.offsetHeight;
  const left = Math.max(8, Math.min(mr.left + mr.width / 2 - pw / 2, window.innerWidth - pw - 8));
  palette.style.left = (left - tr.left) + 'px';
  palette.classList.toggle('opens-down', tr.top - ph - 8 < 8);
}

function hidePaletteSoon() {
  clearTimeout(paletteTimer);
  paletteTimer = setTimeout(hidePalette, 250);
}

function hidePalette() {
  clearTimeout(paletteTimer);
  const palette = document.getElementById('sel-palette');
  if (palette) palette.hidden = true;
}

function openMenu() {
  const tooltip = document.getElementById('highlight-tooltip');
  const menu = document.getElementById('sel-menu');
  const more = document.getElementById('sel-more');
  closeNoteBox();
  hidePalette();
  menu.hidden = false;
  more.setAttribute('aria-expanded', 'true');
  // Hacia ARRIBA si cabe (la barra ya está sobre la selección y el menú no la tapa); si no,
  // hacia donde haya más hueco, y con la altura de ese hueco (el menú hace scroll): con la
  // barra a media pantalla no cabe entero ni arriba ni abajo. Fija abajo, siempre arriba.
  menu.style.maxHeight = '';
  const tr = tooltip.getBoundingClientRect();
  const mh = menu.offsetHeight, mw = menu.offsetWidth;
  const above = tr.top - 16, below = window.innerHeight - tr.bottom - 16;
  const up = tooltip.classList.contains('is-docked') || mh <= above || above >= below;
  menu.classList.toggle('opens-down', !up);
  if (mh > (up ? above : below)) menu.style.maxHeight = Math.max(160, up ? above : below) + 'px';
  // Alineado a la derecha de la barra (donde está ⋯) sin salirse de la pantalla.
  const left = Math.max(8, Math.min(tr.right - mw, window.innerWidth - mw - 8));
  menu.style.left = (left - tr.left) + 'px';
  // El aviso de primera vez se monta encima del menú en un móvil: ya ha cumplido.
  Hints.dismissIf('sel-actions');
  menu.querySelector('.sel-act:not([hidden])')?.focus({ preventScroll: true });
}

function closeMenu() {
  const menu = document.getElementById('sel-menu');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  document.getElementById('sel-more')?.setAttribute('aria-expanded', 'false');
}

let typeToAsk = null;   // lo fija wireAgentActions con el `getText` de la barra activa
let keyDocs = [];       // documentos donde escuchamos el teclado mientras la barra está abierta

function onToolbarKey(e) {
  if (!isTooltipVisible()) return;
  if (e.key === 'Escape') {
    const menu = document.getElementById('sel-menu');
    if (menu && !menu.hidden) closeMenu(); else hideHighlightTooltip();
    e.preventDefault(); e.stopPropagation();
    return;
  }
  const tg = e.target;
  if (tg && (/^(INPUT|SELECT|TEXTAREA)$/.test(tg.tagName) || tg.isContentEditable)) return;
  if (e.ctrlKey || e.metaKey || e.altKey || isDockable()) return;
  if (e.key.length !== 1 || /\s|[[\]?]/.test(e.key)) return;   // atajos del lector y teclas de control, no
  if (!typeToAsk) return;
  e.preventDefault(); e.stopPropagation();
  typeToAsk(e.key);
}

function listenKeys(docs) {
  unlistenKeys();
  keyDocs = docs.filter(Boolean);
  for (const d of keyDocs) d.addEventListener('keydown', onToolbarKey, true);
}

function unlistenKeys() {
  for (const d of keyDocs) { try { d.removeEventListener('keydown', onToolbarKey, true); } catch (e) { /* iframe ya ido */ } }
  keyDocs = [];
}

// Copiar con la referencia: un pasaje pegado en otra parte sin decir de dónde sale pierde la
// mitad de su valor.
function withCitation(text, anchor = {}) {
  const where = anchor.page != null ? t('Pág. {n}', { n: anchor.page }) : (anchor.chapter || '');
  const src = [bookMeta.title, bookMeta.author].filter(Boolean).join(', ');
  const ref = [src, where].filter(Boolean).join(' · ');
  const quote = dehyphenate(text);
  return ref ? `“${quote}”\n— ${ref}` : quote;
}

// ---- Núcleo de la barra ---------------------------------------------------
// Los tres usos de la barra (selección en EPUB, selección en PDF, subrayado ya hecho) se
// diferencian solo en QUIÉN recibe lo editado. Eso es este `editor`: color, nota y —solo
// en el modo edición— borrado. Lo fija cada show*(); hideHighlightTooltip lo vacía.
//   commit({ color, note })  color/note ausentes = "no lo toques"
//   getNote()                lo que ya hay escrito (prellena el campo)
//   remove()                 null si el pasaje aún no es un subrayado
let editor = null;
// Valor de la nota al abrir el campo: si no ha cambiado, cerrar la barra no guarda nada.
let noteBaseline = null;
let outsideTimer = 0;   // arme pendiente del cierre "al pulsar fuera" (ver wireToolbar)

function noteInput() {
  return document.getElementById('sel-note-input');
}

function openNoteBox() {
  const box = document.getElementById('sel-note-box');
  const input = noteInput();
  if (!box || !input) return;
  input.value = editor ? editor.getNote() : '';
  noteBaseline = input.value;
  box.hidden = false;
  input.focus();
}

function closeNoteBox() {
  const box = document.getElementById('sel-note-box');
  if (box) box.hidden = true;
  noteBaseline = null;   // sin línea base no hay nada pendiente de volcar
}

// Vuelca la nota si el campo está abierto Y ha cambiado. Lo llaman tanto el cierre de la
// barra como cualquier acción que guarde antes (elegir color), para no guardar dos veces.
function flushNote() {
  const input = noteInput();
  if (noteBaseline === null || !input) return undefined;
  const value = input.value.trim();
  const changed = value !== noteBaseline.trim();
  noteBaseline = null;
  return changed ? value : undefined;
}

// Ata los botones comunes al `editor` activo. `getText` es una función: en PDF el texto
// cambia mientras se arrastran las asas de selección (ver setupPdfSelection).
function wireToolbar(ed, getText, getAnchor) {
  editor = ed;
  const tooltip = document.getElementById('highlight-tooltip');
  layoutToolbar(ed.remove ? 'edit' : 'select', getText());

  tooltip.querySelectorAll('.highlight-color').forEach(btn => {
    // En modo edición, el color que ya tiene el subrayado va marcado.
    btn.classList.toggle('is-current', !!ed.color && btn.dataset.color === ed.color);
    btn.onclick = () => {
      rememberColor(btn.dataset.color);
      ed.commit({ color: btn.dataset.color, note: flushNote() });
      hideHighlightTooltip();
    };
  });

  const mark = document.getElementById('sel-mark');
  const palette = document.getElementById('sel-palette');
  mark.onclick = () => {
    ed.commit({ color: lastColor(), note: flushNote() });
    hideHighlightTooltip();
  };
  mark.onmouseenter = showPalette;
  mark.onmouseleave = hidePaletteSoon;
  mark.onfocus = () => { if (mark.matches(':focus-visible')) showPalette(); };   // teclado, no el clic
  palette.onmouseenter = () => clearTimeout(paletteTimer);
  palette.onmouseleave = hidePaletteSoon;

  document.getElementById('sel-more').onclick = () => {
    if (document.getElementById('sel-menu').hidden) openMenu(); else closeMenu();
  };

  const noteBtn = document.getElementById('sel-note');
  noteBtn.onclick = () => {
    closeMenu();
    const box = document.getElementById('sel-note-box');
    if (box.hidden) openNoteBox();
    else { ed.commit({ note: flushNote() }); closeNoteBox(); }
  };

  const delBtn = document.getElementById('sel-delete');
  delBtn.hidden = !ed.remove;
  delBtn.onclick = () => {
    noteBaseline = null;        // se borra el subrayado: la nota a medias ya no aplica
    ed.remove();
    hideHighlightTooltip();
  };

  wireAgentActions(getText, getAnchor);

  document.getElementById('sel-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(withCitation(getText(), getAnchor ? getAnchor() : {})); } catch (e) { /* sin clipboard */ }
    hideHighlightTooltip();
  };

  document.getElementById('sel-share').onclick = () => {
    const txt = getText();
    hideHighlightTooltip();
    shareHighlight(txt);
  };

  // Teclado: Escape cierra; escribir pregunta. En el EPUB el foco está dentro del iframe, y
  // sus teclas no llegan al documento padre.
  listenKeys([document, lastSelWin && lastSelWin.document]);

  // Cerrar al hacer clic fuera. El retardo evita que el propio clic que abre la barra
  // (o el que suelta la selección) la cierre en el mismo tick. El temporizador se GUARDA:
  // si la barra se cierra antes de que dispare, armar el listener después dejaba un cierre
  // huérfano que se comía el siguiente clic —elegir color y tocar enseguida el subrayado
  // recién hecho abría la barra y la cerraba en el acto—.
  clearTimeout(outsideTimer);
  outsideTimer = setTimeout(() => {
    document.addEventListener('click', hideHighlightTooltipOnOutside);
  }, 100);
}

function showHighlightTooltip(cfiRange, text, rect) {
  // P30 F2: la barra de selección se estrena sola la primera vez que aparece — el
  // momento exacto en que "seleccionar texto" deja de ser solo subrayar.
  Hints.maybeShow('sel-actions', t('Con un texto seleccionado puedes <b>preguntar al agente</b> (o empezar a escribir), subrayarlo o anotarlo. En <b>⋯</b> tienes más: qué significa, dónde más lo trata el libro, la objeción más fuerte, tu libreta…'));

  const tooltip = document.getElementById('highlight-tooltip');

  // Ya hemos borrado la selección nativa (finalizeSelection), así que no hay
  // menús del SO con los que chocar: colocamos la barra junto a la selección.
  positionTooltip(tooltip, rect);

  wireToolbar({
    getNote: () => '',
    // Escribir una nota sin elegir color subraya igual: la nota vive EN un subrayado.
    commit: ({ color, note }) => {
      removeTempSelection();   // quitar el temporal antes de pintar el definitivo
      const c = color || lastColor();
      Highlights.add(cfiRange, text, c, EpubReader.getCurrentChapterLabel(), note || '');
      applyHighlightToRendition(cfiRange, c);
      renderHighlights();
    },
    remove: null,
  }, () => text, () => ({ cfi: cfiRange, chapter: EpubReader.getCurrentChapterLabel() }));
}

export function hideHighlightTooltip() {
  // Guardar lo escrito ANTES de soltar el editor: cerrar la barra es el gesto de guardar.
  const pending = flushNote();
  if (pending !== undefined && editor) editor.commit({ note: pending });
  editor = null;
  typeToAsk = null;
  unlistenKeys();
  closeNoteBox();
  closeMenu();
  hidePalette();
  document.getElementById('highlight-tooltip').style.display = 'none';
  clearTimeout(outsideTimer);
  document.removeEventListener('click', hideHighlightTooltipOnOutside);
  removeTempSelection();
  try { EpubReader.clearSelection(); } catch (e) {}   // overlay táctil del EPUB, si lo hay
  try { PdfTouchSelect.dismiss(); } catch (e) {}      // y el del PDF
  try { lastSelWin && lastSelWin.getSelection().removeAllRanges(); } catch (e) {}  // selección nativa (escritorio)
  try { window.getSelection().removeAllRanges(); } catch (e) {}  // selección nativa del PDF (documento padre)
  lastSelWin = null;
  pdfPending = null;   // cerrada la barra, la captura viva deja de valer
}

// PDF2/PDF3 · Selección en PDF. La capa de texto del PDF ya es seleccionable (vive en el
// documento padre, sin iframe). Al soltar la selección mostramos la barra: subrayar (con
// ancla {página, rects}), nota, preguntar al agente y copiar.
export function setupPdfSelection() {
  const container = document.getElementById('pdf-container');
  if (!container || container.dataset.selWired) return;
  container.dataset.selWired = '1';   // no re-atar en cada render/página

  // Táctil: la selección la lleva la app entera (pdf-touch-select), igual que en el EPUB. Las
  // asas NATIVAS no se pueden gobernar —su arrastre no emite eventos a la página— y sobre una
  // capa de spans en absoluto se disparaban en cuanto el dedo pasaba por un hueco.
  if (EpubReader.isCoarsePointer && EpubReader.isCoarsePointer()) {
    PdfTouchSelect.install(container, {
      onSelect: (sel) => {
        const cap = {
          text: dehyphenate(sel.text),
          rect: sel.rect,
          rects: fractionalFromRects(sel.rectsPantalla, sel.wrapper),
          page: sel.page,
        };
        pdfPending = cap;
        showPdfSelectionTooltip(cap);
      },
      onDismiss: () => hideHighlightTooltip(),
      onMove: followSelection,
    });
    wireHighlightEditTap(container);
    return;
  }

  // La selección con ratón se acota a la mancha de texto: sin esto, arrancar el arrastre en
  // un margen ancla donde el DOM le parece y se traga media página (ver pdf-text-select.js).
  PdfTextSelect.install(container);

  const onSelectEnd = () => setTimeout(() => {
    const cap = capturePdfSelection();
    if (!cap) return;
    pdfPending = cap;
    showPdfSelectionTooltip(cap);
  }, 0);

  container.addEventListener('mouseup', onSelectEnd);
  // `touchend` sigue atado AQUÍ, en el camino nativo, aunque el táctil de verdad se haya ido
  // a pdf-touch-select: `isCoarsePointer()` mira el puntero PRIMARIO, así que un portátil con
  // pantalla táctil (o un iPad con ratón) reporta puntero fino y entra por este camino con
  // gestos de dedo.
  container.addEventListener('touchend', onSelectEnd);
  wireHighlightEditTap(container);


  // EL BUG DEL MÓVIL: al mantener pulsado, el navegador selecciona UNA PALABRA y ahí llega el
  // `touchend` → capturábamos esa palabra. Después el usuario arrastra las ASAS para extender
  // la selección, pero ese gesto se lo queda el navegador y NO emite más eventos táctiles a la
  // página: al tocar el color se guardaba la palabra del principio y no lo que se veía
  // marcado. De ahí el subrayado "descuadrado" (medido: 82px guardados frente a 322 visibles).
  //
  // `selectionchange` sí se dispara mientras se arrastran las asas, así que la captura se
  // mantiene VIVA mientras la barra está abierta. Se ignoran los colapsos —tocar la barra
  // colapsa la selección en algunos navegadores— para no perder lo último bueno.
  //
  // DOS RITMOS DISTINTOS a propósito: el DATO se actualiza en cada evento (es la corrección:
  // lo que se guarde debe ser lo último marcado), pero la BARRA solo se recoloca cuando la
  // selección se queda quieta. Moviéndola en cada micro-ajuste, perseguiría al dedo justo
  // mientras se arrastra el asa — que es la parte incómoda de seleccionar en un móvil.
  let repositionTimer = 0;
  document.addEventListener('selectionchange', () => {
    if (!pdfPending || !isTooltipVisible()) return;
    const cap = capturePdfSelection();
    if (!cap) return;
    pdfPending = cap;
    clearTimeout(repositionTimer);
    repositionTimer = setTimeout(() => {
      if (pdfPending && isTooltipVisible()) {
        positionTooltip(document.getElementById('highlight-tooltip'), pdfPending.rect);
      }
    }, SELECTION_SETTLE_MS);
  });
}

// Pulsar un subrayado ya hecho abre la barra en modo edición. La capa de subrayados no
// captura eventos a propósito (la de texto, encima, debe seguir siendo seleccionable), así
// que en vez de escuchar en el rectángulo se comprueba dónde ha caído el clic contra los
// rects guardados de esa página. Si hay selección viva, es un gesto de seleccionar.
function wireHighlightEditTap(container) {
  container.addEventListener('click', (e) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    if (PdfTouchSelect.hasSelection()) return;
    const hit = pdfHighlightAt(e.clientX, e.clientY);
    if (!hit) return;
    openHighlightEditor(hit.id ?? hit.cfi, hit.rect);
  });
}

// Quietud que se exige a la selección antes de mover la barra (arrastrando un asa llegan
// decenas de eventos por segundo).
const SELECTION_SETTLE_MS = 250;

// ¿Hay un subrayado del PDF bajo este punto de pantalla? Devuelve el subrayado con el
// `rect` (coords de pantalla) donde colocar la barra. Lo usa también app.js: el toque
// central que alterna las barras debe ignorar el que cae sobre un subrayado.
export function pdfHighlightAt(clientX, clientY) {
  const el = document.elementFromPoint(clientX, clientY);
  const wrapper = el && el.closest ? el.closest('#pdf-container .pdf-page') : null;
  if (!wrapper) return null;
  const wr = wrapper.getBoundingClientRect();
  if (!wr.width || !wr.height) return null;
  const x = (clientX - wr.left) / wr.width;
  const y = (clientY - wr.top) / wr.height;
  const page = +wrapper.dataset.page || PdfReader.getCurrentPage();
  for (const hl of Highlights.getByPage(page)) {
    const r = (hl.rects || []).find(r =>
      x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height);
    if (!r) continue;
    return {
      ...hl,
      rect: { left: wr.left + r.left * wr.width, top: wr.top + r.top * wr.height,
              width: r.width * wr.width, height: r.height * wr.height },
    };
  }
  return null;
}

function isTooltipVisible() {
  const tt = document.getElementById('highlight-tooltip');
  return !!tt && tt.style.display !== 'none';
}

// Foto de la selección actual del PDF: texto, rects fraccionales y página. `null` si no hay
// selección utilizable (colapsada, muy corta o fuera de la capa de texto).
function capturePdfSelection() {
  const sel = window.getSelection();
  const text = sel && !sel.isCollapsed ? dehyphenate(sel.toString().replace(/\s+/g, ' ').trim()) : '';
  if (!text || text.length < 2) return null;
  const node = sel.anchorNode;
  const host = node && (node.nodeType === 1 ? node : node.parentElement);
  if (!host || !host.closest('#pdf-container .textLayer')) return null;
  // La página del subrayado es la del wrapper que contiene la selección (clave en modo
  // scroll, donde hay varias páginas montadas a la vez).
  const wrapper = host.closest('#pdf-container .pdf-page');
  const page = wrapper ? (+wrapper.dataset.page || PdfReader.getCurrentPage()) : PdfReader.getCurrentPage();
  // Sin rango utilizable no hay captura: antes se seguía adelante con rects vacíos y el
  // subrayado se guardaba sin geometría (invisible al repintar).
  let range;
  try { range = sel.getRangeAt(0); } catch (e) { return null; }
  // El ancla de la barra es la PRIMERA línea, no el bounding box de toda la selección
  // (ver anchorRect). El PDF no vive en un iframe ni lleva escala, así que aquí el rect ya
  // está en coordenadas de pantalla.
  const ancla = anchorRect(range) || range.getBoundingClientRect();
  return { text, rect: ancla, rects: pdfFractionalRects(range, wrapper), page };
}

// Rectángulos de la selección en coordenadas FRACCIONALES (0..1) de la página del PDF, para
// re-pintarlos nítidos a cualquier escala/HiDPI (el canvas se re-renderiza al cambiar zoom).
export function pdfFractionalRects(range, wrapper) {
  return fractionalFromRects([...range.getClientRects()], wrapper);
}

// Ventana de recorte de márgenes de una página (ADR-033). Sin recorte es la identidad.
// La caja de la página (el wrapper) puede ser SOLO un trozo horizontal del papel, así que
// las fracciones de pantalla y las que guardamos no son las mismas.
function cropWin(wrapper) {
  const x = parseFloat(wrapper?.dataset.cropx || '0');
  const w = parseFloat(wrapper?.dataset.cropw || '1');
  return { x: Number.isFinite(x) ? x : 0, w: Number.isFinite(w) && w > 0 ? w : 1 };
}

// Fracciones de PÁGINA COMPLETA → fracciones de la CAJA visible, que es en lo que se pintan
// los overlays (porcentajes sobre el wrapper). Es la inversa de lo que hace
// fractionalFromRects al capturar. Lo que quede fuera lo recorta el overflow del overlay.
export function pdfRectToBox(wrapper, r) {
  const c = cropWin(wrapper);
  return { left: (r.left - c.x) / c.w, top: r.top, width: r.width / c.w, height: r.height };
}

// Rectángulos de PANTALLA → fraccionales sobre la página. La selección táctil no produce un
// rango del DOM (ver pdf-touch-select.js), así que entra por aquí con los rects ya hechos.
//
// Se guardan SIEMPRE en fracciones de la página entera, aunque en ese momento haya recorte:
// el recorte es una preferencia de visualización que se puede quitar, cambiar o recalcular,
// y un subrayado tiene que seguir señalando el mismo texto en cualquiera de esos estados.
export function fractionalFromRects(rects, wrapper) {
  wrapper = wrapper || document.querySelector('#pdf-container .pdf-page');
  if (!wrapper) return [];
  const wr = wrapper.getBoundingClientRect();
  if (!wr.width || !wr.height) return [];
  const c = cropWin(wrapper);
  return rects
    .map(r => ({
      left: c.x + ((r.left - wr.left) / wr.width) * c.w,
      top: (r.top - wr.top) / wr.height,
      width: (r.width / wr.width) * c.w,
      height: r.height / wr.height,
    }))
    .filter(r => r.width > 0.001 && r.height > 0.001);
}

// Los manejadores leen `pdfPending` EN EL MOMENTO DE LA ACCIÓN, no lo que hubiera al abrir la
// barra: entre una cosa y otra el usuario ha podido mover las asas de selección (ver el bug
// descrito en setupPdfSelection).
function showPdfSelectionTooltip(cap) {
  const tooltip = document.getElementById('highlight-tooltip');
  positionTooltip(tooltip, cap.rect);
  pdfPending = cap;
  const current = () => pdfPending || cap;

  // El PDF no tiene clave natural: addPdf SIEMPRE inserta. Si la misma barra guarda dos
  // veces (nota y después color), la segunda edita el que creó la primera en vez de
  // duplicar el pasaje.
  let createdId = null;
  wireToolbar({
    getNote: () => (createdId ? (Highlights.getById(createdId)?.note || '') : ''),
    commit: ({ color, note }) => {
      const { page, rects, text } = current();
      if (createdId) Highlights.update(createdId, { color, note });
      else createdId = Highlights.addPdf(page, rects, text, color || lastColor(), t('Pág. {n}', { n: page }), note || '');
      drawPdfHighlights(page);
      renderHighlights();
    },
    remove: null,
  }, () => current().text, () => ({ page: current().page }));
}

// ---- Modo edición: la barra sobre un subrayado que YA existe ---------------
// Mismo componente que al seleccionar (colores, nota, copiar, compartir, agente) más
// Eliminar, y con el color actual marcado. Antes pulsar un subrayado no hacía nada: para
// cambiar color, editar la nota o borrarlo había que ir a la pestaña Subrayados.
function openHighlightEditor(id, rect) {
  const hl = Highlights.getById(id);
  if (!hl) return;
  const tooltip = document.getElementById('highlight-tooltip');
  positionTooltip(tooltip, rect);
  wireToolbar({
    color: hl.color,
    getNote: () => Highlights.getById(id)?.note || '',
    commit: ({ color, note }) => {
      Highlights.update(id, { color, note });
      repaintOne(Highlights.getById(id) || hl);
      renderHighlights();
    },
    remove: () => deleteWithUndo(hl),
  }, () => hl.text, () => (hl.page != null ? { page: hl.page } : { cfi: hl.cfi, chapter: hl.chapter }));
}

// Borrar es reversible: un aviso con Deshacer cuesta un clic menos que confirmar cada vez
// y salva el borrado accidental, que es el caso que duele. El tombstone conserva los
// campos, así que deshacer devuelve el subrayado entero (ver Highlights.restoreById).
function deleteWithUndo(hl) {
  const id = hl.id ?? hl.cfi;
  Highlights.removeById(id);
  repaintOne(hl);
  renderHighlights();
  toast({
    message: t('Subrayado eliminado'),
    actionLabel: t('Deshacer'),
    timeout: 6000,
    onAction: () => {
      Highlights.restoreById(id);
      repaintOne(hl);
      renderHighlights();
    },
  });
}

// ---- P24 F2 · Subrayados AJENOS (de un dossier importado) ----------------------
// Viven en share/store.js, no en Highlights: son de otra persona y de solo lectura. Se
// cargan en memoria al abrir el libro (por su hash de contenido, el mismo `bookId` con
// el que llegaron) y se pintan IGUAL que se veían en el libro de quien los mandó: relleno
// de su color. (La primera versión los pintaba con un punteado al pie del renglón para
// distinguirlos, y no llegaba igual: un amarillo claro punteado casi no se ve, y en los
// subrayados de un solo rectángulo por párrafo quedaba una raya suelta.) De quién son se
// dice en la barra lateral y en el tooltip, no en el texto.
// En EPUB van como anotación `underline` —otro tipo que `highlight`, así el mismo CFI
// subrayado por los dos no se pisa— pero con el rectángulo relleno y sin la línea.
let shared = { bookId: null, items: [] };

export function sharedHighlights() {
  return shared.items;
}

// Carga lo ajeno de `bookId`, lo pinta y refresca la lista. Si mientras tanto se abrió
// otro libro, no pinta nada. La base se importa perezosa: quien no ha importado nunca
// un dossier no la abre.
export async function loadSharedHighlights(bookId) {
  shared = { bookId, items: [] };
  let records = [];
  try {
    const Shared = await import('./share/store.js');
    records = await Shared.forBook(bookId);
  } catch (e) { console.warn('No se pudo leer lo compartido:', e); }
  if (shared.bookId !== bookId) return;
  shared.items = records.flatMap(r => (r.highlights || []).map((h, i) => ({ ...h, from: r.from, sid: `${r.id}#${i}` })));
  if (!shared.items.length) return;
  paintSharedEpub();
  document.querySelectorAll('#pdf-container .pdf-page[data-page]').forEach(w => drawPdfHighlights(Number(w.dataset.page)));
  renderHighlights();
}

function paintSharedEpub() {
  const rendition = EpubReader.getRendition();
  if (!rendition) return;
  for (const h of shared.items) {
    if (!h.cfi) continue;
    try { rendition.annotations.remove(h.cfi, 'underline'); } catch (e) { /* no estaba */ }
    rendition.annotations.underline(h.cfi, {}, () => {}, 'hl-shared', {
      'fill': h.color || '#ffeb3b',
      'fill-opacity': '0.3',
      'mix-blend-mode': 'multiply',
      'stroke': 'none',
    });
  }
}

// Re-sincroniza UN subrayado con lo que dice el store: sirve para el color nuevo, para el
// borrado y para deshacerlo. En EPUB hay que quitar la anotación y volver a ponerla (epub.js
// no re-tiñe una ya pintada); en PDF basta con redibujar la capa de la página.
function repaintOne(hl) {
  if (hl.page != null) { drawPdfHighlights(hl.page); return; }
  const rendition = EpubReader.getRendition();
  if (!rendition) return;
  try { rendition.annotations.remove(hl.cfi, 'highlight'); } catch (e) { /* no estaba pintada */ }
  const live = Highlights.getById(hl.cfi);
  if (live) applyHighlightToRendition(live.cfi, live.color);
}

// PDF3 · Pinta el overlay de subrayados de una página sobre el canvas. Se llama tras cada
// render de página (onPage) y al crear/borrar un subrayado. Los rects son fraccionales, así
// que se escalan al tamaño actual del wrapper.
export function drawPdfHighlights(page) {
  // El wrapper de esa página (en scroll hay varios; en paginado, el único).
  const wrapper = document.querySelector(`#pdf-container .pdf-page[data-page="${page}"]`)
    || document.querySelector('#pdf-container .pdf-page');
  if (!wrapper) return;
  let layer = wrapper.querySelector('.pdf-hl-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'pdf-hl-layer';
    wrapper.appendChild(layer);
  }
  layer.innerHTML = '';
  // Cada subrayado va en su propio GRUPO, con el blend/opacidad aplicados al grupo (ver CSS):
  // así los rects de líneas contiguas que se solapan no se multiplican dos veces (evita las
  // bandas oscuras). En porcentaje (no px): el overlay escala solo con la caja fit·zoom, sin
  // recalcular al hacer zoom (los rects son fraccionales 0..1).
  for (const hl of Highlights.getByPage(page)) {
    const rects = hl.rects || [];
    if (!rects.length) continue;
    const group = document.createElement('div');
    group.className = 'pdf-hl-group';
    if (hl.note) group.title = hl.note;
    for (const raw of rects) {
      const r = pdfRectToBox(wrapper, raw);     // fracción de página → fracción de la caja
      const d = document.createElement('div');
      d.className = 'pdf-hl';
      d.style.left = (r.left * 100) + '%';
      d.style.top = (r.top * 100) + '%';
      d.style.width = (r.width * 100) + '%';
      d.style.height = (r.height * 100) + '%';
      d.style.background = hl.color;
      group.appendChild(d);
    }
    layer.appendChild(group);
  }
  // Ajenos: el mismo grupo que los tuyos (mismo relleno, misma mezcla), marcados con
  // .pdf-hl-shared para saber de quién son.
  for (const hl of shared.items) {
    if (hl.page !== page || !(hl.rects || []).length) continue;
    const group = document.createElement('div');
    group.className = 'pdf-hl-group pdf-hl-shared';
    group.title = [hl.from && t('De {name}', { name: hl.from }), hl.note].filter(Boolean).join(' — ');
    for (const raw of hl.rects) {
      const r = pdfRectToBox(wrapper, raw);
      const d = document.createElement('div');
      d.className = 'pdf-hl';
      d.style.left = (r.left * 100) + '%';
      d.style.top = (r.top * 100) + '%';
      d.style.width = (r.width * 100) + '%';
      d.style.height = (r.height * 100) + '%';
      d.style.background = hl.color || '#ffeb3b';
      group.appendChild(d);
    }
    layer.appendChild(group);
  }
}

function hideHighlightTooltipOnOutside(e) {
  const tooltip = document.getElementById('highlight-tooltip');
  if (tooltip.style.display === 'none') return;   // ya cerrada: este clic no es suyo
  if (!tooltip.contains(e.target)) {
    hideHighlightTooltip();
  }
}

function applyHighlightToRendition(cfiRange, color) {
  const rendition = EpubReader.getRendition();
  if (!rendition) return;

  // Pulsar el resaltado abre la barra en modo edición. El pane de anotaciones de epub.js
  // vive en el documento PADRE (no dentro del iframe), así que el rect del elemento ya
  // está en coordenadas de pantalla y el clic llega a `document` — de ahí que el cierre
  // "al pulsar fuera" se ate con retardo.
  rendition.annotations.highlight(cfiRange, {}, (e) => {
    const el = e && e.target;
    const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    openHighlightEditor(cfiRange, r && r.height ? r : null);
  }, 'hl', {
    'fill': color,
    'fill-opacity': '0.3',
    'mix-blend-mode': 'multiply'
  });
}

// Re-dibuja en el rendition todos los subrayados guardados de este libro. epub.js
// recrea el rendition al reabrir con el set de anotaciones vacío, así que si no se
// vuelven a añadir no se ven sobre el texto (aunque sigan guardados y en la lista).
// Se llama una vez tras cargar el libro.
export function applyStoredHighlights() {
  if (!EpubReader.getRendition()) return;
  for (const hl of Highlights.getAll()) {
    if (hl && hl.cfi) applyHighlightToRendition(hl.cfi, hl.color);
  }
  paintSharedEpub();
}

// Repintado tras un merge remoto, con anotaciones YA pintadas: primero quita
// cada una (incluidos los tombstones recién llegados, que deben desaparecer) y
// vuelve a poner solo las vivas — applyStoredHighlights a secas las apilaría.
// Las capas de PDF se redibujan enteras desde el store (drawPdfHighlights ya
// limpia la capa antes de pintar).
export function repaintStoredHighlights() {
  const rendition = EpubReader.getRendition();
  if (rendition) {
    for (const hl of Highlights.getAllRaw()) {
      if (hl && hl.cfi) { try { rendition.annotations.remove(hl.cfi, 'highlight'); } catch (e) { /* no estaba pintada */ } }
    }
    for (const hl of Highlights.getAll()) {
      if (hl && hl.cfi) applyHighlightToRendition(hl.cfi, hl.color);
    }
  }
  document.querySelectorAll('#pdf-container .pdf-page[data-page]').forEach(w => {
    drawPdfHighlights(Number(w.dataset.page));
  });
}

// P61 · Coloca los subrayados de PDF que llegaron solo con su texto (MCP, copia de otra versión
// del libro). Se lanza sin await al abrir el libro: lee el texto de las páginas con pdf.js, sin
// pintarlas. `stillHere()` corta si el usuario abrió otro libro a mitad. → { placed, unplaced }
export async function placePendingPdfHighlights(pdfDoc, stillHere = () => true) {
  const pending = Highlights.pendingPdf();
  if (!pdfDoc || !pending.length) return { placed: 0, unplaced: 0 };
  const cache = new Map();
  const pageContent = (p) => {
    if (!cache.has(p)) {
      cache.set(p, pdfDoc.getPage(p).then(async (page) => ({
        textContent: await page.getTextContent(),
        viewport: page.getViewport({ scale: 1 }),
      })));
    }
    return cache.get(p);
  };
  let placed = 0, unplaced = 0;
  const touched = new Set();
  for (const hl of pending) {
    let r;
    try {
      r = await locate({ text: hl.text, page: hl.page, total: pdfDoc.numPages, pageContent });
    } catch (e) {
      console.warn('P61 · no se pudo colocar un subrayado:', e);
      continue;                       // se reintenta la próxima vez que se abra el libro
    }
    if (!stillHere()) return { placed, unplaced };
    if (r.status === 'placed') {
      if (Highlights.place(hl.id, { page: r.page, rects: r.rects })) { placed++; touched.add(r.page); }
    } else if (Highlights.markUnplaced(hl.id, { reason: r.status, pages: r.pages })) {
      unplaced++;
    }
  }
  touched.forEach((p) => drawPdfHighlights(p));
  if (placed || unplaced) renderHighlights();
  return { placed, unplaced };
}

// P61 · Lo mismo para EPUB: los pendientes se buscan en UNA pasada por el libro (cada sección se
// carga una vez, sin pintarla) y se pintan los que encuentran sitio.
export async function placePendingEpubHighlights(book, stillHere = () => true) {
  const pending = Highlights.pendingEpub();
  if (!book || !pending.length) return { placed: 0, unplaced: 0 };
  let results;
  try {
    results = await locateEpub({ book, items: pending.map((h) => ({ text: h.text, hint: h.hint || null })) });
  } catch (e) {
    console.warn('P61 · no se pudieron colocar los subrayados del EPUB:', e);
    return { placed: 0, unplaced: 0 };     // se reintenta la próxima vez que se abra el libro
  }
  if (!stillHere()) return { placed: 0, unplaced: 0 };
  let placed = 0, unplaced = 0;
  pending.forEach((hl, i) => {
    const r = results[i];
    if (r.status === 'placed') {
      if (Highlights.placeEpub(hl.id, { cfi: r.cfi })) { placed++; applyHighlightToRendition(r.cfi, hl.color); }
    } else if (Highlights.markUnplaced(hl.id, { reason: r.status, hrefs: r.hrefs || [] })) {
      unplaced++;
    }
  });
  if (placed || unplaced) renderHighlights();
  return { placed, unplaced };
}

// Texto de la etiqueta «sin colocar» de un subrayado con ancla de texto, o '' si está colocado.
function unplacedLabel(hl) {
  const isPdf = hl.page != null;
  if (isPdf ? (hl.rects || []).length : hl.cfi) return '';
  if (!hl.unplaced) return t('Colocando el subrayado…');
  if (hl.unplaced.reason === 'ambiguous') {
    if (isPdf) return t('Sin colocar: el texto aparece en las págs. {p}', { p: (hl.unplaced.pages || []).join(', ') });
    return t('Sin colocar: el texto aparece en {n} sitios del libro', { n: (hl.unplaced.hrefs || []).length });
  }
  return t('Sin colocar: el texto no está en este libro');
}

// ============ LISTA DE SUBRAYADOS (pestaña Notas) ============
// Cada subrayado se ve como en la página —un trazo de su color bajo la frase, en la letra del
// libro—, agrupado por capítulo y en el orden del libro: es lo que deja releer lo marcado como
// un extracto. La fecha sigue ahí, en pequeño.

const COLOR_NAMES = { '#ffd54f': 'Amarillo', '#81c784': 'Verde', '#64b5f6': 'Azul', '#f06292': 'Rosa' };
let colorFilter = null;   // color elegido, o null = todos

let cfiCmp = null;
function inBookOrder(a, b) {
  const la = !unplacedLabel(a), lb = !unplacedLabel(b);
  if (la !== lb) return la ? -1 : 1;                // los que no tienen sitio, al final
  if (la && a.page != null && b.page != null) {
    const top = (h) => Math.min(...(h.rects || []).map((r) => r.top ?? 0));
    return a.page - b.page || top(a) - top(b);
  }
  if (la && a.cfi && b.cfi) {
    try { cfiCmp ||= new window.ePub.CFI(); return cfiCmp.compare(a.cfi, b.cfi); } catch { /* CFI ajeno o roto */ }
  }
  return (a.timestamp || 0) - (b.timestamp || 0);
}

function groupOf(hl) {
  if (unplacedLabel(hl)) return t('Sin colocar');
  if (hl.page != null) return chapterName(tocEntryAtPage(hl.page)) || t('Página {n}', { n: hl.page });
  return chapterName(hl.chapter);
}

// Ir al pasaje. Uno ambiguo lleva al primer sitio donde aparece su texto (P61); uno que no está
// en el libro no lleva a ninguna parte.
export async function goToHighlight(hl) {
  const pend = hl.unplaced || {};
  if (hl.page != null) {
    const to = pend.reason === 'ambiguous' && (pend.pages || [])[0] || hl.page;
    await PdfReader.goTo(to);
    drawPdfHighlights(to);
  } else {
    const to = hl.cfi || (pend.hrefs || [])[0];
    if (!to) return;
    await EpubReader.goTo(to);
  }
  closeIfCovering();
}

function noteItem(hl, { mine }) {
  const item = document.createElement('div');
  item.className = 'highlight-item' + (mine ? '' : ' highlight-item--shared');
  item.style.setProperty('--hl-color', hl.color || '#f9a825');
  const sinColocar = mine ? unplacedLabel(hl) : '';
  if (sinColocar) item.classList.add('highlight-unplaced');
  const actBtn = (cls, name, label) => `<button class="${cls} note-act" title="${label}" aria-label="${label}">${icon(name, { size: 'sm' })}</button>`;
  item.innerHTML = `
    <button class="highlight-text"><span class="hl-clamp"><mark>${escapeHtml(dehyphenate(hl.text))}</mark></span></button>
    ${hl.note ? `<div class="highlight-note">${icon('note', { size: 'sm' })}<span>${escapeHtml(hl.note)}</span></div>` : ''}
    ${sinColocar ? `<div class="highlight-unplaced-note">${escapeHtml(sinColocar)}</div>` : ''}
    <div class="highlight-meta">
      ${hl.timestamp ? `<span class="highlight-when" title="${escapeHtml(fullWhen(hl.timestamp))}">${escapeHtml(whenLabel(hl.timestamp))}</span>` : ''}
      <span class="note-acts">
        ${actBtn('highlight-ask', 'sparkles', t('Preguntar'))}
        ${actBtn('highlight-card', 'cards', t('Tarjeta'))}
        ${mine ? actBtn('highlight-share', 'share', t('Compartir')) + actBtn('highlight-delete', 'trash', t('Eliminar')) : ''}
      </span>
    </div>`;
  const on = (sel, fn) => item.querySelector(sel)?.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  item.addEventListener('click', () => goToHighlight(hl));
  const agent = (fn) => async () => { closeIfCovering(); fn(await import('./ai/panel.js')); };
  on('.highlight-ask', agent((p) => p.quoteSelection(hl.text)));
  on('.highlight-card', agent((p) => p.cardFromSelection(hl.text)));
  on('.highlight-share', () => shareHighlight(hl.text));
  // Mismo borrado reversible que en el lector: quita el resaltado de la página, refresca
  // la lista (y el botón de exportar) y ofrece Deshacer.
  on('.highlight-delete', () => deleteWithUndo(hl));
  return item;
}

function groupHead(cls, text) {
  const head = document.createElement('div');
  head.className = cls;
  head.textContent = text;
  return head;
}

// Un botón por color USADO; con uno solo no hay nada que filtrar.
function renderColorFilter(highlights) {
  const box = document.getElementById('hl-filter');
  if (!box) return;
  const used = [...new Set(highlights.map((h) => h.color))].sort((a, b) => COLORS.indexOf(a) - COLORS.indexOf(b));
  if (!used.includes(colorFilter)) colorFilter = null;
  box.replaceChildren();
  if (used.length < 2) return;
  for (const c of used) {
    const b = document.createElement('button');
    b.className = 'hl-dot';
    b.style.setProperty('--hl-color', c);
    const label = t(COLOR_NAMES[c] || 'Otro color');
    b.title = label;
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', String(colorFilter === c));
    b.addEventListener('click', () => {
      colorFilter = colorFilter === c ? null : c;
      renderHighlights();
      document.querySelectorAll('#hl-filter .hl-dot')[used.indexOf(c)]?.focus({ preventScroll: true });
    });
    box.appendChild(b);
  }
}

export function renderHighlights() {
  const list = document.getElementById('highlights-list');
  const highlights = Highlights.getAll().sort(inBookOrder);
  const exportBtn = document.getElementById('export-highlights-btn');
  if (exportBtn) exportBtn.disabled = highlights.length === 0;
  const bar = document.querySelector('.notes-bar');
  if (bar) bar.hidden = highlights.length === 0;
  renderColorFilter(highlights);

  list.innerHTML = '';
  if (highlights.length === 0) {
    list.innerHTML = `<p class="empty-state">${t('Subraya una frase y aparecerá aquí')}</p>`;
  }
  let group = null;
  for (const hl of highlights) {
    if (colorFilter && hl.color !== colorFilter) continue;
    const g = groupOf(hl);
    if (g !== group) { group = g; if (g) list.appendChild(groupHead('highlight-chapter', g)); }
    list.appendChild(noteItem(hl, { mine: true }));
  }
  renderSharedList(list);
  window.dispatchEvent(new CustomEvent('notes:count'));
}

// Lo ajeno, debajo de lo tuyo y agrupado por quién lo manda: se lee y lleva al pasaje,
// pero no se borra ni se edita (no es tuyo; se quita reimportando o borrando el dossier).
function renderSharedList(list) {
  const byFrom = new Map();
  for (const h of shared.items) {
    const k = h.from || '';
    if (!byFrom.has(k)) byFrom.set(k, []);
    byFrom.get(k).push(h);
  }
  for (const [from, items] of byFrom) {
    list.appendChild(groupHead('highlight-shared-head', from ? t('De {name}', { name: from }) : t('Compartidos')));
    for (const hl of items) list.appendChild(noteItem(hl, { mine: false }));
  }
}
