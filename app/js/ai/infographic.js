// P29 · Infografía del libro. El agente recorre el LIBRO ENTERO (mismo troceado y techo de
// llamadas que el mapa mental), extrae ideas con su ancla y las compone en una plantilla FIJA:
// tesis, ideas numeradas, cadena del argumento, comparativa, filas, cierre y cita.
//
// NO es una imagen generada: el modelo solo decide QUÉ dice cada bloque (un JSON que se valida
// y se RECORTA), y la plantilla decide DÓNDE va (`infographic-render.js`, geometría pura). El
// recorte no es cosmético — es lo que impide que el póster deje de ser legible (ver el riesgo
// declarado del contrato en BACKLOG.md § P29).
//
// El artefacto se guarda como cualquier otro (Jobs + IndexedDB) con `kind: 'infographic'`, así
// que el Studio lo lista, lo reabre y lo borra sin saber que existe.

import { t } from '../i18n.js';
import { LIMITS, parseJson, normalizeInfographic } from './artifact-schema.js';
import * as LLM from './llm.js';
import * as Jobs from './jobs.js';
import { buildChunks } from './flashcards.js';
import { bookScopePassages, spreadOrder } from './summary.js';
import * as Retrieval from './retrieval.js';
import { estimateTokens } from './context.js';
import { renderSvg, renderSlides, renderStory, ensureFonts, ACCENTS, POSTER, SLIDE } from './infographic-render.js';
import { imagesToPdf } from '../ui/pdf-images.js';
import { posterFaceCss } from '../ui/svg-fonts.js';
import { rasterizeSvg } from '../ui/svg-raster.js';
import { icon } from '../ui/icons.js';
import { escapeHtml } from '../ui/escape.js';
import * as Dock from './dock.js';
import { getBook } from '../library/store.js';

const KIND = 'infographic';
// Nombres de ACCENTS, en su orden (infographic-render.js): el selector de color los lee en voz alta.
const ACCENT_NAMES = ['Verde', 'Turquesa', 'Cian', 'Azul', 'Índigo', 'Violeta', 'Granate', 'Ámbar'];
const BOOK_TOKENS = 30000; // cobertura de libro entero (igual que el mapa)
const MAX_MAP_CALLS = 3; // techo de llamadas del barrido: la paciencia tiene un límite

// Techos e iconos del esquema: artifact-schema.js (los comparte el MCP).
export { LIMITS };

let ctx = null; // { bookId, bookTitle, bookAuthor, goal, tocLabels, currentChapter, ensureIndex, anchors, mode, viewArtifact }
let scopeValue = ''; // '' = libro entero; si no, la etiqueta del capítulo (como en el resumen)
let overlay = null;
let runUnsub = null;
let zoom = null; // null = ajustar; 1 = 1:1
// Formato de salida (IG2): póster largo, carrusel 4:5 o story 9:16. Se recuerda.
const FORMATS = ['poster', 'carousel', 'story'];
let igFormat = (() => {
  try { const f = localStorage.getItem('bookreader_ig_format'); return FORMATS.includes(f) ? f : 'carousel'; } catch { return 'carousel'; }
})();

// ---- Ciclo de vida del modal -------------------------------------------------

export function open(context) {
  if ((context && context.bookId) !== (ctx && ctx.bookId)) scopeValue = ''; // otro libro: vuelve a «Libro entero»
  ctx = context || {};
  closeModal();
  overlay = document.createElement('div');
  overlay.id = 'ai-infographic';
  overlay.className = 'ai-onboarding';
  overlay.innerHTML = `
    <div class="ai-ob-card ig-card" role="dialog" aria-modal="true" aria-label="${t('Infografía del libro')}">
      <button class="ai-ob-close" title="${t('Cerrar')}" aria-label="${t('Cerrar')}">${icon('xmark', { size: 'lg' })}</button>
      <div class="ai-ob-body"></div>
    </div>`;
  Dock.present(overlay);
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) closeModal();
  });
  overlay.querySelector('.ai-ob-close').addEventListener('click', () => closeModal());
  document.addEventListener('keydown', onKey);

  // Abrir desde el historial salta el setup; generar nuevo (o sin artefacto) enseña el setup.
  if (ctx.viewArtifact) renderResult(ctx.viewArtifact.result, ctx.viewArtifact.key);
  else route();
}

function onKey(e) {
  if (e.key === 'Escape' && overlay) closeModal();
}

function route() {
  const entry = ctx.mode === 'setup' ? null : Jobs.cached(ctx.bookId, KIND);
  if (entry && !ctx.mode) renderResult(entry.result, entry.key);
  else renderSetup();
}

function closeModal() {
  document.removeEventListener('keydown', onKey);
  if (runUnsub) {
    runUnsub();
    runUnsub = null;
  }
  Dock.dismiss(overlay);
  overlay = null;
}

function body() {
  return overlay?.querySelector('.ai-ob-body');
}

function setWide(on) {
  overlay?.querySelector('.ig-card')?.classList.toggle('ig-card--wide', !!on);
}

// ---- Vista 1: setup ----------------------------------------------------------

function renderSetup() {
  const b = body();
  if (!b) return;
  setWide(false);
  ctx.ensureIndex?.();
  // Mismo selector que el resumen y el mapa: libro entero o un capítulo con texto. Aquí el
  // valor por defecto es el libro (es la «Infografía del libro»); el capítulo se elige.
  const chapters = (ctx.tocLabels || []).filter((c) => c && Retrieval.passagesByChapter(c).length);
  if (!chapters.includes(scopeValue)) scopeValue = '';
  b.innerHTML = `
    <h2>${t('Infografía del libro')}</h2>
    <p class="ai-ob-lead">${t('El agente recorre el contenido que elijas y compone un póster: la tesis, las ideas clave, los bloques que se repiten y una cita para cerrar.')}</p>
    <label class="fc-label" for="ig-scope">${t('Contenido')}</label>
    <select id="ig-scope" class="fc-select">
      <option value="">${t('Libro entero')}</option>
      ${chapters.map((c) => `<option value="${escapeHtml(c)}"${c === scopeValue ? ' selected' : ''}>${escapeHtml(c)}</option>`).join('')}
    </select>
    <p class="sum-depth-hint">${icon('info', { size: 'sm' })} ${t('Se genera en segundo plano; puedes seguir leyendo. El póster se lee con zoom y se descarga en PNG o SVG.')}</p>
    <button id="ig-generate" class="btn btn--primary primary-btn ai-ob-start">${icon('sparkles', { size: 'md' })} ${t('Generar infografía')}</button>
    <div id="ig-error" class="fc-error" style="display:none"></div>`;
  b.querySelector('#ig-scope').addEventListener('change', (e) => { scopeValue = e.target.value; });
  b.querySelector('#ig-generate').addEventListener('click', onGenerate);
}

function showError(msg) {
  const el = body()?.querySelector('#ig-error');
  if (!el) return;
  el.style.display = msg ? '' : 'none';
  el.textContent = msg;
}

async function onGenerate() {
  if (!(await LLM.ensureKey()).ok) {
    showError(t('Configura tu API key en Ajustes → Agente para generar la infografía.'));
    return;
  }
  ctx.ensureIndex?.();
  const chapter = scopeValue;
  const passages = chapter
    ? chapterPassages(Retrieval.passagesByChapter(chapter), BOOK_TOKENS)
    : bookScopePassages(ctx.ensureIndex, BOOK_TOKENS);
  if (!passages.length) {
    showError(chapter ? t('Ese capítulo no tiene texto indexado.') : t('El libro no tiene texto indexado todavía.'));
    return;
  }
  // Tope de llamadas (lección de P14 F2: 8 llamadas de 90 s pierden al lector). El trozo se
  // dimensiona para que la muestra ENTERA quepa en MAX_MAP_CALLS: con el tamaño fijo de las
  // tarjetas, el empaquetado dejaba a veces un cuarto trozo con el final del libro y el
  // `slice` lo tiraba sin avisar. El `slice` queda solo como red.
  const chunks = buildChunks(passages, mapChunkTokens(passages)).slice(0, MAX_MAP_CALLS);
  const chapterOf = new Map(passages.map((p) => [p.id, p.chapter || '']));
  const goal = ctx.goal || '';
  const scopeName = chapter || ctx.bookTitle || t('Libro');
  showError('');
  Jobs.start({
    bookId: ctx.bookId,
    kind: KIND,
    label: t('la infografía'),
    params: { scopeName },
    run: ({ signal, progress, background }) =>
      runInfographic({ chunks, chapterOf, goal, scopeName, chapter, signal, progress, background }),
  });
  renderRunning(Jobs.activeJob());
}

// ---- Vista 2: en curso -------------------------------------------------------

function renderRunning(job) {
  const b = body();
  if (!b || !job) {
    renderSetup();
    return;
  }
  setWide(false);
  b.innerHTML = `
    <h2>${t('Generando la infografía…')}</h2>
    <p class="ai-run-status" id="ig-run-status" role="status"></p>
    <div class="ai-run-actions">
      <button id="ig-keep" class="btn btn--primary primary-btn">${icon('book', { size: 'md' })} ${t('Seguir leyendo')}</button>
      <button id="ig-cancel" class="ai-ob-back fc-txt-btn">${t('Cancelar')}</button>
    </div>
    <p class="sum-depth-hint">${t('Puedes cerrar esta ventana: te avisaremos cuando el póster esté listo.')}</p>`;
  const status = b.querySelector('#ig-run-status');
  const paint = (j) => {
    if (!overlay) return;
    if (!j || j.status === 'cancelled') {
      if (runUnsub) {
        runUnsub();
        runUnsub = null;
      }
      renderSetup();
      return;
    }
    if (j.kind !== KIND) return;
    if (j.status === 'running') {
      status.textContent =
        j.progress.phase === 'compose'
          ? t('Componiendo el póster…')
          : t('Leyendo el libro… {i}/{n}', { i: j.progress.i, n: j.progress.n || '·' });
    } else if (j.status === 'done') {
      if (runUnsub) {
        runUnsub();
        runUnsub = null;
      }
      const c = Jobs.cached(ctx.bookId, KIND);
      renderResult(c ? c.result : j.result, c && c.key);
    } else if (j.status === 'error') {
      if (runUnsub) {
        runUnsub();
        runUnsub = null;
      }
      renderSetup();
      showError(j.error?.message || t('No se pudo generar la infografía.'));
    }
  };
  b.querySelector('#ig-keep').addEventListener('click', () => closeModal());
  b.querySelector('#ig-cancel').addEventListener('click', () => Jobs.cancel());
  if (runUnsub) runUnsub();
  runUnsub = Jobs.subscribe(paint);
}

// ---- Generación (map-reduce) -------------------------------------------------

// Regla de idioma anclada al OBJETIVO del lector (o al de la UI), no al de los pasajes: en un
// libro en inglés, un póster en español no sirve de nada. Mismo criterio que el resumen.
function langRule(goal) {
  return goal
    ? `- Escribe SIEMPRE en el mismo idioma que este objetivo del lector: «${goal}» (aunque los pasajes estén en otro idioma).`
    : `- Escribe SIEMPRE en el idioma de la interfaz del lector (aunque los pasajes estén en otro idioma).`;
}

function ideasPrompt(goal) {
  return `Eres un lector experto. De estos PASAJES DE UN LIBRO, extrae ideas clave candidatas.
REGLAS:
- Devuelve entre 6 y 12 líneas, cada una con este formato exacto:
  - **Rótulo corto (2-5 palabras)**: una frase concreta de una o dos líneas. [[aN]]
- El marcador [[aN]] es el id que precede al pasaje del que sale la idea (está entre dobles
  corchetes antes de cada pasaje). Debe ser un pasaje que CONTENGA la afirmación.
- Nada de "según el texto" ni relleno. Nada de repetir la misma idea con otras palabras.
${langRule(goal)}${goal ? `\n- Prioriza lo relevante para: «${goal}».` : ''}
Responde SOLO con las líneas.`;
}

function composePrompt(goal, scopeName, chapter = '') {
  return `Eres un diseñador editorial. Con estas IDEAS CLAVE (ya extraídas de «${scopeName}», con su
ancla [[aN]]), compón una INFOGRAFÍA en JSON. Es un póster para leer de un vistazo, no un resumen.
${chapter ? `ÁMBITO: es el póster de UN CAPÍTULO, «${chapter}», no del libro entero. La tesis, el\n"kicker" y la cita hablan de ese capítulo; el "kicker" lo nombra.\n` : ''}
Devuelve SOLO un objeto JSON con esta forma exacta:
{
  "kicker": "una línea de encuadre del libro (máx. 60 caracteres)",
  "thesis": "la tesis del libro en 2-3 frases",
  "ideasTitle": "Ideas clave",
  "ideas": [ { "head": "rótulo de 2-6 palabras", "body": "UNA frase de máx. 20 palabras", "src": "aN" } ],
  "panels": [
    { "kind": "flow", "title": "el argumento paso a paso", "items": [ { "head": "paso", "body": "en una línea" } ] },
    { "kind": "cols", "title": "bloques o tipos que se comparan", "items": [ { "head": "nombre", "sub": "etiqueta corta", "body": "una frase" } ] },
    { "kind": "rows", "title": "niveles o grados, ORDENADOS de menos a más", "items": [ { "tag": "etiqueta", "body": "una frase" } ] }
  ],
  "aside": [ { "label": "Recuerda", "body": "un aviso o límite del libro" }, { "label": "Idea final", "body": "el cierre" } ],
  "quote": { "text": "una sola línea que resuma la tesis", "attribution": "de dónde sale esa frase" }
}

LÍMITES (respétalos; si no caben, prioriza):
- ideas: máximo ${LIMITS.ideas}, cada una con su "src" (el ancla del pasaje). Deduplica.
- panels: exactamente 3, uno de cada kind ("flow" con 3-4 pasos; "cols" con 3-4 columnas; "rows" con 3-5 filas).
- aside: exactamente 2.
- Los rótulos son CORTOS (máx. 6 palabras) y los cuerpos, UNA frase de máx. 20 palabras: esto se
  lee en el móvil, en un carrusel, no es un artículo. La tesis, 2 frases como mucho.
- En "rows" el orden importa: se dibuja como una escala de menos a más.
- Si las ideas vienen agrupadas por capítulo (## …), el póster es del LIBRO ENTERO: reparte las
  ideas entre capítulos del principio, del medio y del final, con 2 ideas como mucho de un mismo
  capítulo, y que la tesis y los paneles hablen del conjunto, no de una parte.
NO inventes nada que no esté en las ideas; no repitas la misma idea en dos bloques.
${langRule(goal)}${goal ? `\n- Enfoca el póster en: «${goal}».` : ''}
Responde SOLO el JSON, sin markdown ni texto alrededor.`;
}

async function runInfographic({ chunks, chapterOf = new Map(), goal, scopeName, chapter = '', signal, progress, background = false }) {
  // 1) Barrido: ideas candidatas con su ancla.
  const candidates = [];
  for (let i = 0; i < chunks.length; i++) {
    const raw = await LLM.chatStream({
      messages: [
        { role: 'system', content: ideasPrompt(goal) },
        { role: 'user', content: `PASAJES:\n\n${chunks[i].text}` },
      ],
      maxTokens: 1400,
      signal,
      background,
    });
    for (const line of String(raw || '').split('\n')) {
      const m = line.trim().match(/^[-*]\s+(.+)/);
      if (m) candidates.push(m[1].trim());
    }
    progress(i + 1, chunks.length, 'map');
  }
  if (!candidates.length) throw new Error(t('El modelo no devolvió ideas. Vuelve a intentarlo.'));

  // 2) Composición: las ideas → el JSON del póster.
  progress(chunks.length, chunks.length, 'compose');
  // Un segundo intento si el JSON llega cortado o roto, con más margen y una petición que no es
  // idéntica a la primera (el proveedor devuelve de caché la misma respuesta a la misma petición).
  const ideasMsg = `IDEAS CLAVE:\n\n${groupCandidates(candidates, chapterOf)}`;
  const compose = (retry) => LLM.chatStream({
    messages: [
      { role: 'system', content: composePrompt(goal, scopeName, chapter) },
      { role: 'user', content: retry ? `${ideasMsg}\n\nDevuelve SOLO el objeto JSON, completo y válido.` : ideasMsg },
    ],
    maxTokens: retry ? 4000 : 2600,
    signal,
    background,
  });
  let out = normalize(await compose(false));
  if (!out.ideas.length && !out.panels.length) out = normalize(await compose(true));
  if (!out.ideas.length && !out.panels.length) {
    throw new Error(t('El modelo no devolvió una infografía válida. Vuelve a intentarlo.'));
  }
  out.accent = await pickAccent(ctx.bookId);
  if (chapter) out.scope = chapter;
  return out;
}

// Pasajes de UN capítulo: enteros si caben en el presupuesto del barrido; si no, repartidos de
// punta a punta con el mismo orden de bisección que el libro entero, y en orden de lectura. Fuera
// los pasajes que son un encabezado (el titular no es una idea). Pura, testeable.
export function chapterPassages(list, budget = BOOK_TOKENS) {
  const body = (list || []).filter((p) => !Retrieval.isHeadingPassage(p));
  const cost = (p) => estimateTokens(p.text) + 4;
  if (body.reduce((n, p) => n + cost(p), 0) <= budget) return body;
  const picked = [];
  let used = 0;
  for (const i of spreadOrder(body.length)) {
    const t = cost(body[i]);
    if (used + t > budget) continue;
    picked.push(i);
    used += t;
  }
  return picked.sort((a, b) => a - b).map((i) => body[i]);
}

// Tamaño de trozo para el barrido: el de siempre (10k) si el libro cabe, o lo justo para que la
// muestra entera entre en MAX_MAP_CALLS trozos. El margen de un pasaje cubre el hueco que deja
// el empaquetado al no partir pasajes. Pura, testeable.
const MAP_CHUNK_TOKENS = 10000;
export function mapChunkTokens(passages, calls = MAX_MAP_CALLS) {
  let total = 0, biggest = 0;
  for (const p of passages || []) {
    const t = estimateTokens(p.text) + 4;
    total += t;
    if (t > biggest) biggest = t;
  }
  return Math.max(MAP_CHUNK_TOKENS, Math.ceil(total / calls) + biggest);
}

// Las ideas candidatas, agrupadas por el capítulo de su ancla y en orden de lectura. Sin esto
// el compositor recibía una lista plana y se quedaba con las últimas (las del tercer trozo): la
// infografía de Protocols salió entera de dos capítulos. Con el capítulo a la vista, la regla
// de reparto de `composePrompt` se puede cumplir. Pura, testeable.
export function groupCandidates(candidates, chapterOf = new Map()) {
  const groups = new Map();
  for (const c of candidates || []) {
    const m = /\[\[(a\d+)\]\]/.exec(c);
    const ch = (m && chapterOf.get(m[1])) || '';
    if (!groups.has(ch)) groups.set(ch, []);
    groups.get(ch).push(c);
  }
  const named = [...groups.keys()].filter(Boolean);
  if (named.length < 2) return (candidates || []).map((c) => `- ${c}`).join('\n');
  const out = [];
  for (const [ch, list] of groups) {
    out.push(`## ${ch || '(sin capítulo)'}`, ...list.map((c) => `- ${c}`), '');
  }
  return out.join('\n').trim();
}

// ---- Normalización (pura, en artifact-schema.js) ------------------------------------

export { parseJson };

// Recorta y da forma al JSON del modelo (ver artifact-schema.js · normalizeInfographic).
export function normalize(raw, anchors = null) {
  return normalizeInfographic(raw, anchors, { ideasTitle: t('Ideas clave') });
}

// ---- Acento y portada --------------------------------------------------------

// El acento sale de la PORTADA del libro (no lo elige el modelo) y se ajusta a la paleta con
// AA garantizado. Sin portada, el verde de marca. Misma idea que las ramas del mapa.
export async function pickAccent(bookId, palette = ACCENTS) {
  const book = await getBook(bookId).catch(() => null);
  const cover = book && book.cover;
  if (!cover) return palette[0];
  try {
    const rgb = await dominantColor(cover);
    if (!rgb) return palette[0];
    let best = palette[0];
    let bestD = Infinity;
    for (const hex of palette) {
      const d = dist2(rgb, hexToRgb(hex));
      if (d < bestD) {
        bestD = d;
        best = hex;
      }
    }
    return best;
  } catch {
    return palette[0];
  }
}

function hexToRgb(hex) {
  const c = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
}

function dist2(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

// Color dominante de una imagen como [r,g,b]. Descarta grises (portadas en blanco y negro dan
// un póster apagado: mejor caer al verde de marca) y promedia los píxeles con saturación.
function dominantColor(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const n = 24;
      const cv = document.createElement('canvas');
      cv.width = n;
      cv.height = n;
      const g = cv.getContext('2d');
      g.drawImage(img, 0, 0, n, n);
      const d = g.getImageData(0, 0, n, n).data;
      let r = 0,
        gg = 0,
        b = 0,
        k = 0;
      for (let i = 0; i < d.length; i += 4) {
        const mx = Math.max(d[i], d[i + 1], d[i + 2]);
        const mn = Math.min(d[i], d[i + 1], d[i + 2]);
        if (mx === 0) continue;
        const sat = (mx - mn) / mx; // 0 = gris, 1 = saturado
        if (sat < 0.2 || mx < 40) continue;
        r += d[i];
        gg += d[i + 1];
        b += d[i + 2];
        k++;
      }
      resolve(k ? [r / k, gg / k, b / k] : null);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function imageAspect(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth / img.naturalHeight || 2 / 3);
    img.onerror = () => resolve(2 / 3);
    img.src = src;
  });
}

async function coverFor(bookId, bookTitle, bookAuthor) {
  const book = await getBook(bookId).catch(() => null);
  if (!book || !book.cover) return {};
  return { cover: book.cover, coverAspect: await imageAspect(book.cover) };
}

// ---- Vista 3: resultado ------------------------------------------------------

// `key` = el artefacto guardado: el color elegido se escribe en él (Jobs.update, sin entrada
// nueva en el historial), así se reabre con el mismo color.
async function renderResult(data, key = null) {
  const b = body();
  if (!b) return;
  Jobs.clearActive();
  setWide(true);
  zoom = null;
  const fmtBtn = (f, label) => `<button type="button" data-f="${f}" aria-pressed="${igFormat === f}">${label}</button>`;
  b.innerHTML = `
    <div class="sum-resulthead">
      <button class="ai-ob-back">${icon('chevron-left', { size: 'md' })}<span>${t('Volver')}</span></button>
      <button id="ig-regen" class="fc-txt-btn">${icon('sparkles', { size: 'sm' })} ${t('Regenerar')}</button>
    </div>
    <h2>${t('Infografía')} — ${escapeHtml(ctx.bookTitle || t('Libro'))}${data.scope ? ` · ${escapeHtml(data.scope)}` : ''}</h2>
    <div class="mm-format-row">
      <span class="mm-format-label" id="ig-format-label">${t('Formato')}</span>
      <div class="mm-format ig-format" role="group" aria-labelledby="ig-format-label">
        ${fmtBtn('carousel', t('Carrusel 4:5'))}${fmtBtn('story', t('Story 9:16'))}${fmtBtn('poster', t('Póster'))}
      </div>
    </div>
    <div class="mm-format-row">
      <span class="mm-format-label" id="ig-color-label">${t('Color')}</span>
      <div class="ig-colors" role="group" aria-labelledby="ig-color-label">
        ${ACCENTS.map((hex, i) => `<button type="button" class="ig-swatch" data-c="${hex}" style="--sw:${hex}" aria-pressed="${(data.accent || POSTER.accent) === hex}" aria-label="${t(ACCENT_NAMES[i])}" title="${t(ACCENT_NAMES[i])}"></button>`).join('')}
      </div>
    </div>
    <div id="ig-view"></div>
    <p class="sum-depth-hint" id="ig-hint"></p>
    <div class="fc-export">
      <button id="ig-png" class="btn btn--primary primary-btn">${icon('download', { size: 'md' })} <span id="ig-png-label">${t('Descargar PNG')}</span></button>
      <button id="ig-svg" class="ai-ob-back fc-txt-btn">SVG</button>
      <button id="ig-share" class="ai-ob-back fc-txt-btn" style="display:none">${icon('share', { size: 'sm' })} ${t('Compartir')}</button>
    </div>
    <div id="ig-export-error" class="fc-error" style="display:none"></div>`;
  b.querySelector('.ai-ob-back').addEventListener('click', renderSetup);
  b.querySelector('#ig-regen').addEventListener('click', renderSetup);

  // Las medidas solo son buenas con las dos familias YA cargadas (ver ensureFonts).
  await ensureFonts();
  const cover = await coverFor(ctx.bookId, ctx.bookTitle, ctx.bookAuthor);
  // Sin página por idea: la infografía es una imagen para compartir y una «p. 42» que no se
  // puede pulsar —o «p. 1» en todas, si la fuente no tiene páginas— es ruido con aspecto de
  // botón. La cita sigue viva dentro de la app (chat, libreta, mapa mental).
  const payload = {
    ...data,
    ...cover,
    ideas: (data.ideas || []).map(({ page, ...it }) => it),
    title: ctx.bookTitle || t('Libro'),
    author: ctx.bookAuthor || '',
    footer: { mark: 'BookReader', url: 'bookreader.raiatech.com' },
    accent: data.accent || POSTER.accent,
  };
  if (!body()?.querySelector('#ig-view')) return; // se cerró mientras cargaba
  const fontCss = await posterFaceCss();
  const aria = t('Infografía de {scope}', { scope: ctx.bookTitle || '' });
  const name = (ext, n = '') => `bookreader-infografia-${slug(ctx.bookTitle || 'libro')}${data.scope ? '-' + slug(data.scope) : ''}-${igFormat}${n}.${ext}`;

  // Lo pintado del formato actual: SVGs y su tamaño. Se rehace al cambiar de formato.
  let current = null;
  const paint = () => {
    const view = body()?.querySelector('#ig-view');
    if (!view) return;
    const hint = body().querySelector('#ig-hint');
    const svgBtn = body().querySelector('#ig-svg');
    body().querySelector('#ig-png-label').textContent = igFormat === 'carousel' ? t('Descargar PDF') : t('Descargar PNG');
    svgBtn.style.display = igFormat === 'poster' ? '' : 'none';
    if (igFormat === 'poster') {
      const r = renderSvg(payload, { fontCss, title: aria });
      current = { svgs: [r.svg], width: r.width, height: r.height };
      view.innerHTML = `
        <div class="ig-bar" role="group" aria-label="${t('Zoom del póster')}">
          <button id="ig-out" aria-label="${t('Alejar')}" title="${t('Alejar')}">−</button>
          <button id="ig-fit" aria-label="${t('Ajustar')}" title="${t('Ajustar')}">${icon('expand', { size: 'sm' })}</button>
          <button id="ig-100" aria-label="${t('Tamaño real')}" title="${t('Tamaño real')}">1:1</button>
          <button id="ig-in" aria-label="${t('Acercar')}" title="${t('Acercar')}">+</button>
          <span class="ig-hint">${t('Arrastra para mover')}</span>
        </div>
        <div class="ig-stage" id="ig-stage"><div class="ig-canvas" id="ig-canvas"></div></div>`;
      view.querySelector('#ig-canvas').replaceChildren(r.svg);
      paintZoom(r.width, r.height);
      view.querySelector('#ig-out').addEventListener('click', () => setZoom(curZoom(r.width) / 1.3, r.width));
      view.querySelector('#ig-fit').addEventListener('click', () => setZoom(null, r.width));
      view.querySelector('#ig-100').addEventListener('click', () => setZoom(1, r.width));
      view.querySelector('#ig-in').addEventListener('click', () => setZoom(curZoom(r.width) * 1.3, r.width));
      wirePan();
      hint.textContent = t('Para leer con zoom o imprimir. Para redes, mejor el carrusel o la story.');
      return;
    }
    const list = igFormat === 'carousel' ? renderSlides(payload, { fontCss, title: aria }) : [renderStory(payload, { fontCss, title: aria })];
    current = { svgs: list.map((x) => x.svg), width: list[0].width, height: list[0].height };
    view.innerHTML = `<div class="ig-slides ig-slides--${igFormat}" id="ig-slides" tabindex="0" aria-label="${t('Vista previa')}"></div>`;
    const strip = view.querySelector('#ig-slides');
    list.forEach((x) => {
      const fig = document.createElement('div');
      fig.className = 'ig-slide';
      fig.appendChild(x.svg);
      strip.appendChild(fig);
    });
    hint.textContent = igFormat === 'carousel'
      ? t('{n} diapositivas de 1080×1350: el PDF es el carrusel de LinkedIn; «Compartir» manda las imágenes (Instagram).', { n: list.length })
      : t('Una imagen de 1080×1920 para stories.');
  };
  paint();

  // El acento lo propone la portada (pickAccent), pero el lector manda: la paleta es la misma
  // (todos con AA sobre el papel), así que cualquier elección sigue siendo legible.
  b.querySelectorAll('.ig-swatch').forEach((btn) => btn.addEventListener('click', () => {
    const hex = btn.dataset.c;
    if (payload.accent === hex) return;
    payload.accent = hex;
    data = { ...data, accent: hex };
    if (key) Jobs.update(key, data);
    b.querySelectorAll('.ig-swatch').forEach((o) => o.setAttribute('aria-pressed', String(o === btn)));
    exportError('');
    paint();
  }));

  b.querySelectorAll('.ig-format button').forEach((btn) => btn.addEventListener('click', () => {
    igFormat = btn.dataset.f;
    try { localStorage.setItem('bookreader_ig_format', igFormat); } catch { /* sin storage: solo esta sesión */ }
    b.querySelectorAll('.ig-format button').forEach((o) => o.setAttribute('aria-pressed', String(o === btn)));
    exportError('');
    zoom = null;
    paint();
  }));

  body().querySelector('#ig-svg').addEventListener('click', () => {
    download(name('svg'), new XMLSerializer().serializeToString(current.svgs[0]), 'image/svg+xml');
  });
  body().querySelector('#ig-png').addEventListener('click', async () => {
    try {
      if (igFormat === 'carousel') download(name('pdf'), await carouselPdf(current));
      else download(name('png'), await rasterize(current.svgs[0], current.width, current.height));
    } catch (err) {
      console.warn('Export de la infografía falló:', err);
      exportError(t('No se pudo generar la imagen.'));
    }
  });
  const shareBtn = body().querySelector('#ig-share');
  if (navigator.canShare?.({ files: [new File([new Blob()], 'x.png', { type: 'image/png' })] })) {
    shareBtn.style.display = '';
    shareBtn.addEventListener('click', async () => {
      try {
        const files = [];
        for (let i = 0; i < current.svgs.length; i++) {
          const blob = await rasterize(current.svgs[i], current.width, current.height);
          files.push(new File([blob], name('png', current.svgs.length > 1 ? `-${i + 1}` : ''), { type: 'image/png' }));
        }
        await navigator.share({ files });
      } catch (err) {
        if (err?.name === 'AbortError') return;
        exportError(t('No se pudo compartir la imagen.'));
      }
    });
  }
}

// Carrusel → PDF: cada diapositiva en JPEG a 2× (nítida en pantallas retina) y una por página.
async function carouselPdf(cur) {
  const pages = [];
  for (const svg of cur.svgs) {
    const blob = await rasterize(svg, cur.width, cur.height, { type: 'image/jpeg', scale: 2 });
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), px: cur.width * 2, py: cur.height * 2 });
  }
  return imagesToPdf(pages, SLIDE.w, SLIDE.h);
}

// ---- Zoom y arrastre ---------------------------------------------------------

function curZoom(width) {
  const stage = body()?.querySelector('#ig-stage');
  if (!stage) return 1;
  return zoom === null ? (stage.clientWidth - 2) / width : zoom;
}

function setZoom(z, width) {
  zoom = z === null ? null : Math.min(3, Math.max(0.25, z));
  const svg = body()?.querySelector('#ig-canvas svg');
  if (svg) {
    svg.style.maxWidth = 'none'; // el render pone `max-width:100%`; aquí manda el zoom
    svg.style.width = `${Math.round(width * curZoom(width))}px`;
    svg.style.height = 'auto';
  }
}

function paintZoom(width, height) {
  const svg = body()?.querySelector('#ig-canvas svg');
  if (svg) {
    svg.setAttribute('height', height);
    setZoom(zoom, width);
  }
}

function wirePan() {
  const stage = body()?.querySelector('#ig-stage');
  if (!stage) return;
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop };
    stage.classList.add('dragging');
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    stage.scrollLeft = drag.l - (e.clientX - drag.x);
    stage.scrollTop = drag.t - (e.clientY - drag.y);
  });
  const end = () => {
    drag = null;
    stage.classList.remove('dragging');
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
}

function exportError(msg) {
  const el = body()?.querySelector('#ig-export-error');
  if (!el) return;
  el.style.display = msg ? '' : 'none';
  el.textContent = msg;
}

// ---- Export ------------------------------------------------------------------

function slug(s) {
  return (s || 'libro').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 50).toLowerCase();
}

// Rasterizado compartido con el mapa mental: espera a que la fuente embebida cargue (si no,
// el PNG salía sin texto). Ver js/ui/svg-raster.js.
function rasterize(svg, width, height, { type = 'image/png', scale = null } = {}) {
  return rasterizeSvg(svg, width, height, { type, scale });
}

function download(filename, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
