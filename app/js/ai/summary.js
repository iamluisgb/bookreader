// P13 · Resumen elegante citado. El agente resume el capítulo o el libro entero en un
// TL;DR + puntos clave, y CADA punto cita su pasaje de origen [[aN]] (clic → salta al
// libro). Es el pitch "entender más rápido" explotando el foso citado: ni Atlas ni
// ChatGPT+PDF pueden llevarte a la frase exacta. Reutiliza el troceado de flashcards, el
// retrieval del agente y el render de citas del chat.
import { t, uiLangName } from '../i18n.js';
import * as LLM from './llm.js';
import * as Retrieval from './retrieval.js';
import { isSearchNoise } from '../sync/library-index-build.js';
import * as Jobs from './jobs.js';
import { estimateTokens } from './context.js';
import { buildChunks } from './flashcards.js';
import { renderWithCitations } from './render.js';
import { downloadText } from '../backup.js';
import { icon } from '../ui/icons.js';
import { escapeHtml } from '../ui/escape.js';
import * as Dock from './dock.js';

const KIND = 'summary';

const BOOK_TOKENS = 36000;   // techo por defecto de cobertura para "libro entero"

// Profundidad del resumen: cuánto cubrir (tokens) y cuánto detallar. Es un dial
// coste-vs-riqueza —más cobertura = más trozos = más llamadas al modelo—, elegible en la
// UI. `prose` activa el formato estructurado (portada + secciones por capítulo + cierre);
// sin `prose` es una lista plana breve. `perCap` acota viñetas por sección.
const DEPTH = {
  breve:     { label: t('Breve'),     coverage: 24000, bullets: 'entre 2 y 3', perCap: 3, prose: false },
  estandar:  { label: t('Estándar'),  coverage: 48000, bullets: 'entre 3 y 5', perCap: 4, prose: true },
  detallado: { label: t('Detallado'), coverage: 80000, bullets: 'entre 5 y 7', perCap: 6, prose: true },
};

let ctx = null;              // { bookId, bookTitle, goal, tocLabels, currentChapter, ensureIndex, anchors, onCite }
let overlay = null;
let scopeValue = '';
let depthValue = 'estandar'; // profundidad por defecto
let lastMarkdown = '';       // último resumen mostrado (para exportar/copiar)
let runUnsub = null;         // baja de la suscripción a Jobs mientras se muestra "en curso"
let forceSetup = false;      // abrir directo en el setup aunque haya caché (Regenerar)

export function open(context) {
  ctx = context;
  forceSetup = context && context.mode === 'setup';   // "Regenerar" desde Studio: salta el resultado cacheado
  closeModal();
  overlay = document.createElement('div');
  overlay.id = 'ai-summary';
  overlay.className = 'ai-onboarding';
  overlay.innerHTML = `
    <div class="ai-ob-card sum-card" role="dialog" aria-modal="true" aria-label="${t('Resumen del libro')}">
      <button class="ai-ob-close" title="${t('Cerrar')}" aria-label="${t('Cerrar')}">${icon('xmark', { size: 'lg' })}</button>
      <div class="ai-ob-body"></div>
    </div>`;
  Dock.present(overlay);
  // Cerrar NO cancela: solo suelta el modal (el trabajo sigue en segundo plano). Cancelar es
  // explícito (botón en la vista "en curso").
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeModal(); });
  overlay.querySelector('.ai-ob-close').addEventListener('click', () => closeModal());
  document.addEventListener('keydown', onKey);
  route();
}

function onKey(e) { if (e.key === 'Escape' && overlay) closeModal(); }
function closeModal() {
  document.removeEventListener('keydown', onKey);
  if (runUnsub) { runUnsub(); runUnsub = null; }
  Dock.dismiss(overlay); overlay = null;
}
const body = () => overlay?.querySelector('.ai-ob-body');

// Al abrir: si hay un resumen en curso para este libro → vista "en curso"; si hay uno ya
// generado en caché → muéstralo directo (reabrir instantáneo, sin re-generar); si no → setup.
function route() {
  const a = Jobs.activeJob();
  if (a && a.kind === KIND && a.bookId === ctx.bookId && a.status === 'running') { renderRunning(a); return; }
  if (forceSetup) { forceSetup = false; renderSetup(); return; }
  // Abrir un artefacto CONCRETO del historial (desde Studio).
  if (ctx.viewArtifact) { renderResult(ctx.viewArtifact.result, ctx.viewArtifact.params?.scopeName); return; }
  const c = Jobs.cached(ctx.bookId, KIND);
  if (c) { renderResult(c.result, c.params.scopeName); return; }
  renderSetup();
}

// ---- Vista 1: elegir ámbito ---------------------------------------------------

function renderSetup() {
  const b = body();
  if (!b) return;
  ctx.ensureIndex();
  const chapters = (ctx.tocLabels || []).filter(c => c && Retrieval.passagesByChapter(c).length);
  scopeValue = chapters.includes(ctx.currentChapter) ? ctx.currentChapter : '';
  b.innerHTML = `
    <h2>${t('Resumen del libro')}</h2>
    <p class="ai-ob-sub">${t('El agente resume el contenido en puntos clave, cada uno citando su pasaje. Clic en una cita para saltar al libro.')}</p>
    <label class="fc-label">${t('Contenido')}</label>
    <select id="sum-scope" class="fc-select">
      <option value="">${t('Libro entero')}</option>
      ${chapters.map(c => `<option value="${escapeHtml(c)}"${c === scopeValue ? ' selected' : ''}>${escapeHtml(c)}</option>`).join('')}
    </select>
    <label class="fc-label">${t('Profundidad')}</label>
    <select id="sum-depth" class="fc-select">
      ${Object.entries(DEPTH).map(([k, d]) => `<option value="${k}"${k === depthValue ? ' selected' : ''}>${d.label}</option>`).join('')}
    </select>
    <p class="sum-depth-hint">${t('Estándar y Detallado organizan el resumen por capítulos, con introducción y cierre. Más profundidad = más cobertura y más llamadas al modelo.')}</p>
    <button id="sum-generate" class="btn btn--primary primary-btn ai-ob-start">${icon('sparkles', { size: 'md' })} ${t('Generar resumen')}</button>
    <div id="sum-error" class="fc-error" style="display:none"></div>`;
  b.querySelector('#sum-scope').addEventListener('change', (e) => { scopeValue = e.target.value; });
  b.querySelector('#sum-depth').addEventListener('change', (e) => { depthValue = e.target.value; });
  b.querySelector('#sum-generate').addEventListener('click', onGenerate);
}

// Muestreo round-robin por capítulo hasta `budget` tokens: cobertura uniforme del
// LIBRO ENTERO con coste acotado (igual que flashcards). Recibe `ensureIdx` para no
// depender del `ctx` de módulo → lo reutiliza el agente (panel.js) como "skim
// transversal" cuando el usuario NO autoriza generar el resumen completo.
// Dentro de cada capítulo el turno i-ésimo NO toma el pasaje i-ésimo sino el de `spreadOrder`:
// 0, mitad, cuartos, octavos… Con presupuesto corto, tomar los primeros N de cada capítulo
// dejaba solo su arranque (en Protocols, la presentación de cada parte y ningún protocolo);
// así la muestra cubre el capítulo de punta a punta y, con presupuesto amplio, sigue
// cogiéndolo todo. Las notas y el índice analítico (`isSearchNoise`, IA11) tampoco entran:
// son referencias, no ideas del libro.
export function bookScopePassages(ensureIdx, budget = BOOK_TOKENS) {
  if (ensureIdx) ensureIdx();
  const byChapter = new Map();
  for (const p of Retrieval.allPassages()) {
    if (Retrieval.isBoilerplate(p.chapter) || isSearchNoise(p.chapter)) continue;   // fuera cubierta/índice/notas/licencias…
    const k = p.chapter || '';
    if (!byChapter.has(k)) byChapter.set(k, []);
    byChapter.get(k).push(p);
  }
  const lists = [...byChapter.values()].map((list) => spreadOrder(list.length).map((i) => list[i]));
  const picked = []; let used = 0, added = true;
  for (let i = 0; added && used < budget; i++) {
    added = false;
    for (const list of lists) {
      const p = list[i];
      if (!p) continue;
      const t = estimateTokens(p.text) + 4;
      if (used + t > budget) continue;
      picked.push(p); used += t; added = true;
    }
  }
  return picked.sort((a, b) => Retrieval.anchorNum(a.id) - Retrieval.anchorNum(b.id));
}

// Orden de visita de 0..n-1 que reparte por bisección (van der Corput en base 2): 0, n/2, n/4,
// 3n/4… Los primeros k índices quedan repartidos por todo el rango para cualquier k, y la
// permutación es completa (los que la secuencia no alcanza se añaden al final, en orden).
export function spreadOrder(n) {
  const out = [];
  const seen = new Uint8Array(n);
  for (let k = 0; out.length < n && k < 4 * n; k++) {
    let v = 0, f = 0.5;
    for (let x = k; x; x >>= 1, f /= 2) if (x & 1) v += f;
    const i = Math.floor(v * n);
    if (!seen[i]) { seen[i] = 1; out.push(i); }
  }
  for (let i = 0; i < n; i++) if (!seen[i]) out.push(i);
  return out;
}

// Pasajes del ámbito. Capítulo: enteros. Libro: muestreo round-robin (arriba).
function gatherScope(label, budget = BOOK_TOKENS) {
  ctx.ensureIndex();
  if (label) return Retrieval.passagesByChapter(label);
  return bookScopePassages(ctx.ensureIndex, budget);
}

// Genera (o reutiliza de caché) el resumen de LIBRO ENTERO en HEADLESS: sin modal,
// para que el agente lo pida cuando una pregunta es de alcance global. Muestra el
// chip de Jobs como cualquier trabajo pesado. Resuelve con el markdown citado, o
// null si el trabajo se canceló (p. ej. el usuario cambió de libro). El resultado
// queda en la MISMA caché que usa el botón de resumen (bookId+'summary').
export async function ensureBookSummary(context, { depth = 'estandar' } = {}) {
  const hit = Jobs.cached(context.bookId, KIND);
  if (hit) return hit.result;

  // Vigila UN job por su id: al terminar devuelve su resultado; si deja de ser el
  // activo (cancelado, reemplazado por otro trabajo, o cambio de libro) abandona
  // sin colgar la promesa —recuperando el resultado de caché si acabó bien—.
  const watch = (job) => new Promise((resolve, reject) => {
    const unsub = Jobs.subscribe((j) => {
      if (!j || j.id !== job.id) {
        const c = Jobs.cached(job.bookId, KIND);
        unsub(); resolve(c ? c.result : null); return;
      }
      if (j.status === 'done') { unsub(); resolve(j.result); }
      else if (j.status === 'error') { unsub(); reject(j.error || new Error(t('No se pudo generar el resumen.'))); }
    });
  });

  // ¿Ya se está generando este mismo resumen (el usuario pulsó el botón)? Engánchate.
  const act = Jobs.activeJob();
  if (act && act.kind === KIND && act.bookId === context.bookId && act.status === 'running') {
    return watch(act);
  }

  const d = DEPTH[depth] || DEPTH.estandar;
  context.ensureIndex();
  const passages = bookScopePassages(context.ensureIndex, d.coverage);
  if (!passages.length) throw new Error(t('El libro no tiene texto indexado todavía.'));
  const chunks = buildChunks(passages);
  const scopeName = context.bookTitle || 'Libro';
  const goal = context.goal;
  const job = Jobs.start({
    bookId: context.bookId, kind: KIND, label: t('el resumen'),
    params: { scopeName },
    run: ({ signal, progress, background }) => runSummary({ chunks, depth: d, goal, scopeName, signal, progress, background }),
  });
  return watch(job);
}

// ---- Generación (map-reduce) --------------------------------------------------

// Regla de idioma: se ancla al idioma del OBJETIVO del lector (o español por defecto), NO al
// de los pasajes. Antes decía "mismo idioma que los pasajes" → en libros en inglés colaba
// viñetas en inglés dentro de un resumen en español.
function langRule(goal) {
  return goal
    ? `- Escribe SIEMPRE en el mismo idioma que este objetivo del lector: «${goal}» (aunque los pasajes estén en otro idioma).`
    : `- Escribe SIEMPRE en ${uiLangName()} (aunque los pasajes estén en otro idioma).`;
}

function pointsPrompt(goal, bulletsRange) {
  return `Eres un lector experto que resume pasajes de un libro en PUNTOS CLAVE.
REGLAS:
- Devuelve ${bulletsRange} viñetas Markdown ("- ..."), una idea por viñeta.
- Cada viñeta TERMINA con el marcador del pasaje del que sale, entre dobles corchetes: [[aN]] (usa el id que precede a cada pasaje).
- La cita debe ser el pasaje que CONTIENE la afirmación (quien lo abra debe poder leer ese
  dato ahí), no uno meramente relacionado con el tema. TODO dato concreto de la viñeta
  (nombres propios, causas, cifras) debe estar en el pasaje citado; si la idea sale de
  varios pasajes, cítalos todos ([[aN]] [[aM]]) o divídela en varias viñetas. Aunque
  conozcas la obra de memoria, no afirmes nada que los pasajes no digan. Si ningún pasaje
  respalda un punto, NO lo incluyas.
- Autocontenidas y concretas; nada de "según el texto" ni relleno.
- REVISIÓN FINAL: antes de responder, comprueba viñeta a viñeta que el pasaje citado contiene
  la afirmación (¿podrías subrayarla ahí?); si no, corrige la cita o elimina la viñeta.
${langRule(goal)}${goal ? `\n- Prioriza lo relevante para: «${goal}».` : ''}
Responde SOLO con las viñetas, sin encabezados ni texto alrededor.`;
}

// "Reduce" único que redacta el MARCO: portada (TL;DR + Ideas principales) y cierre (Qué
// llevarte). Se parsea por sus encabezados literales.
function framingPrompt(goal) {
  return `A partir de estos puntos clave de un libro, redacta el marco de un resumen.
Devuelve EXACTAMENTE, en este orden y con estos encabezados literales:

TL;DR: (2-4 frases de síntesis global, claras y sin jerga)

## ${t('Ideas principales')}
(1-2 párrafos que hilen las ideas centrales del libro)

## ${t('Qué llevarte')}
(3-5 viñetas "- ..." accionables o memorables)

REGLAS:
${langRule(goal)}${goal ? `\n- Enfoca todo en: «${goal}».` : ''}`;
}

function tldrPrompt(goal) {
  return `Resume estos puntos clave de un libro en un TL;DR de 2-4 frases, claro y sin jerga.${goal ? ` Enfócalo en: «${goal}».` : ''}
${langRule(goal)}
Responde solo el párrafo.`;
}

async function onGenerate() {
  if (!(await LLM.ensureKey()).ok) { showError(t('Configura tu API key en Ajustes → Agente para generar el resumen.')); return; }
  const depth = DEPTH[depthValue] || DEPTH.estandar;
  const passages = gatherScope(scopeValue, depth.coverage);
  if (!passages.length) { showError(t('Ese contenido no tiene texto indexado; prueba con otro capítulo o el libro entero.')); return; }
  const chunks = buildChunks(passages);
  const scopeName = scopeValue || ctx.bookTitle || 'Libro';
  const goal = ctx.goal;

  // Exclusividad: si hay otro trabajo pesado en curso, confirma antes de reemplazarlo.
  const act = Jobs.activeJob();
  if (act && act.status === 'running' && !(act.kind === KIND && act.bookId === ctx.bookId)) {
    if (!window.confirm(t('Ya se está generando {label}. ¿Cancelarlo y empezar el resumen?', { label: act.label }))) return;
  }
  showError('');
  Jobs.start({
    bookId: ctx.bookId, kind: KIND, label: t('el resumen'),
    params: { scopeName },
    run: ({ signal, progress, background }) => runSummary({ chunks, depth, goal, scopeName, signal, progress, background }),
  });
  renderRunning(Jobs.activeJob());
}

// El bucle map-reduce, desacoplado del modal: recibe `signal` y `progress(i,n,phase)`.
async function runSummary({ chunks, depth, goal, scopeName, signal, progress, background = false }) {
  const bullets = [];
  // Un trozo que no produce viñetas se reintenta UNA vez antes de darlo por perdido:
  // algunos modelos fallan el formato de forma intermitente (EV1: "no devolvió puntos"
  // 2 de 3 intentos con el mismo libro) y un segundo tiro suele bastar.
  const mapChunk = async (chunk) => {
    const raw = await LLM.chatStream({
      messages: [
        { role: 'system', content: pointsPrompt(goal, depth.bullets) },
        { role: 'user', content: 'PASAJES DEL LIBRO:\n\n' + chunk.text },
      ],
      maxTokens: 1500, signal, background,   // holgura para modelos de razonamiento
    });
    const out = [];
    for (const line of String(raw || '').split('\n')) {
      const t = line.trim();
      if (t.startsWith('- ') || t.startsWith('* ')) out.push('- ' + t.slice(2).trim());
    }
    return out;
  };
  for (let i = 0; i < chunks.length; i++) {
    let out = await mapChunk(chunks[i]);
    if (!out.length) out = await mapChunk(chunks[i]);
    bullets.push(...out);
    progress(i + 1, chunks.length, 'map');
  }
  if (!bullets.length) throw new Error(t('El modelo no devolvió puntos. Vuelve a intentarlo.'));

  progress(chunks.length, chunks.length, 'reduce');
  if (depth.prose) {
    // Estructurado: marco (1 llamada) + secciones por capítulo a partir de los puntos.
    const framing = await runFraming(bullets, goal, signal, background);
    return assembleStructured(scopeName, framing, bullets, depth.perCap);
  }
  // Breve: TL;DR + lista plana.
  let tldr = '';
  try {
    tldr = (await LLM.chatStream({
      messages: [
        { role: 'system', content: tldrPrompt(goal) },
        { role: 'user', content: bullets.join('\n') },
      ],
      maxTokens: 1500, signal, background,
    }) || '').trim();
  } catch (e) { if (e.name === 'AbortError') throw e; }
  return `# Resumen — ${scopeName}\n\n${tldr ? `${tldr}\n\n` : ''}## Puntos clave\n\n${bullets.join('\n')}\n`;
}

// Vista "en curso": progreso + "Seguir leyendo" (suelta el modal, el trabajo sigue) y
// "Cancelar". Se suscribe a Jobs para refrescar el progreso y saltar al resultado al terminar.
function renderRunning(job) {
  const b = body();
  if (!b || !job) { renderSetup(); return; }
  b.innerHTML = `
    <h2>${t('Generando resumen…')}</h2>
    <p class="ai-run-status" id="sum-run-status" role="status"></p>
    <div class="ai-run-actions">
      <button id="sum-keep" class="btn btn--primary primary-btn">${icon('book', { size: 'md' })} ${t('Seguir leyendo')}</button>
      <button id="sum-cancel" class="ai-ob-back fc-txt-btn">${t('Cancelar')}</button>
    </div>
    <p class="sum-depth-hint">${t('Puedes cerrar esta ventana y seguir leyendo: te avisaremos cuando el resumen esté listo.')}</p>`;
  const status = b.querySelector('#sum-run-status');
  const paint = (j) => {
    if (!overlay) return;
    if (!j || j.status === 'cancelled') { if (runUnsub) { runUnsub(); runUnsub = null; } renderSetup(); return; }
    if (j.kind !== KIND) return;
    if (j.status === 'running') {
      status.textContent = j.progress.phase === 'reduce'
        ? t('Redactando el resumen…')
        : t('Resumiendo… {i}/{n}', { i: j.progress.i, n: j.progress.n || '·' });
    } else if (j.status === 'done') {
      if (runUnsub) { runUnsub(); runUnsub = null; }
      const c = Jobs.cached(ctx.bookId, KIND);
      renderResult(c ? c.result : j.result, c ? c.params.scopeName : (j.params?.scopeName || t('Libro')));
    } else if (j.status === 'error') {
      if (runUnsub) { runUnsub(); runUnsub = null; }
      renderSetup();
      showError(j.error?.message || t('No se pudo generar el resumen.'));
    }
  };
  b.querySelector('#sum-keep').addEventListener('click', () => closeModal());
  b.querySelector('#sum-cancel').addEventListener('click', () => Jobs.cancel());
  if (runUnsub) runUnsub();
  runUnsub = Jobs.subscribe(paint);
}

// Marco del resumen estructurado en UNA llamada; devuelve { tldr, ideas, llevar }.
async function runFraming(bullets, goal, signal, background = false) {
  try {
    const raw = (await LLM.chatStream({
      messages: [
        { role: 'system', content: framingPrompt(goal) },
        { role: 'user', content: bullets.join('\n') },
      ],
      maxTokens: 1600, signal, background,
    }) || '').trim();
    return parseFraming(raw);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    return { tldr: '', ideas: '', llevar: '' };   // sin marco: el resumen sigue con sus secciones
  }
}

// Separa el marco en TL;DR (portada), "## Ideas principales" y "## Qué llevarte" (cierre).
function parseFraming(fr) {
  const tldr = (fr.match(/TL;DR:\s*([\s\S]*?)(?=\n\s*#|$)/i)?.[1] || '').trim();
  const ideas = (fr.match(/##\s*(?:Ideas principales|Main ideas)[\s\S]*?(?=\n\s*##\s*(?:Qu[eé]\s+llevarte|Takeaways)|$)/i)?.[0] || '').trim();
  const llevar = (fr.match(/##\s*(?:Qu[eé]\s+llevarte|Takeaways)[\s\S]*$/i)?.[0] || '').trim();
  // Si no vino con el formato esperado, todo el texto va como TL;DR (no perder el trabajo).
  if (!tldr && !ideas && !llevar) return { tldr: fr, ideas: '', llevar: '' };
  return { tldr, ideas, llevar };
}

// Agrupa las viñetas por CAPÍTULO real (vía la anchor de su cita) y arma el markdown final:
// portada → secciones por capítulo en orden de lectura → cierre. Descarta viñetas sin cita
// válida (integridad del "foso citado": cada punto debe ser clicable).
function assembleStructured(scopeName, framing, bullets, perCap) {
  const p2ch = new Map(Retrieval.allPassages().map(p => [p.id, (p.chapter || '').trim()]));
  const firstNum = new Map(), groups = new Map();
  let kept = 0;
  for (const bl of bullets) {
    const id = (bl.match(/\[\[(a\d+)\]\]/) || [])[1] || '';
    if (!id || !p2ch.has(id)) continue;              // sin cita válida → fuera
    const ch = p2ch.get(id) || 'General';
    if (!groups.has(ch)) groups.set(ch, []);
    if (groups.get(ch).length >= perCap) continue;   // tope de viñetas por sección
    groups.get(ch).push(bl); kept++;
    const n = Retrieval.anchorNum(id);
    if (!firstNum.has(ch) || n < firstNum.get(ch)) firstNum.set(ch, n);
  }
  // Libro sin capítulos etiquetados (o casi todo filtrado): cae a lista plana.
  let sections;
  if (kept < 3) {
    sections = `## ${t('Puntos clave')}\n\n${bullets.join('\n')}`;
  } else {
    const order = [...groups.keys()].sort((a, b) => (firstNum.get(a) ?? 0) - (firstNum.get(b) ?? 0));
    sections = order.map(ch => `## ${ch || 'General'}\n\n${groups.get(ch).join('\n')}`).join('\n\n');
  }
  const parts = [`# ${t('Resumen')} — ${scopeName}`];
  if (framing.tldr) parts.push(framing.tldr);
  if (framing.ideas) parts.push(framing.ideas);
  parts.push(sections);
  if (framing.llevar) parts.push(framing.llevar);
  return parts.join('\n\n') + '\n';
}

function showError(msg) {
  const el = body()?.querySelector('#sum-error');
  if (!el) return;
  el.style.display = msg ? '' : 'none';
  el.textContent = msg;
}

// ---- Vista 2: resultado citado ------------------------------------------------

function renderResult(md, scopeName) {
  const b = body();
  if (!b) return;
  lastMarkdown = md;
  Jobs.clearActive();          // el usuario está viendo el resultado → retira chip/aviso
  const anchors = ctx.anchors || new Map();
  b.innerHTML = `
    <div class="sum-resulthead">
      <button class="ai-ob-back">${icon('chevron-left', { size: 'md' })}<span>${t('Volver')}</span></button>
      <button id="sum-regen" class="fc-txt-btn">${icon('sparkles', { size: 'sm' })} ${t('Regenerar')}</button>
    </div>
    <div class="sum-doc">${renderWithCitations(md, anchors)}</div>
    <div class="fc-export">
      <button id="sum-copy" class="btn btn--primary primary-btn">${icon('copy', { size: 'md' })} ${t('Copiar')}</button>
      <button id="sum-md" class="ai-ob-back fc-txt-btn">${icon('download', { size: 'md' })} Markdown</button>
    </div>`;
  b.querySelector('.ai-ob-back').addEventListener('click', renderSetup);
  b.querySelector('#sum-regen').addEventListener('click', renderSetup);

  // Clic en una cita [[aN]] → navegar en el libro (delegado a quien abrió el modal).
  b.addEventListener('click', (e) => {
    const cite = e.target.closest('.ai-cite');
    if (cite && ctx.onCite) {
      const stays = Dock.staysForCite(overlay);
      ctx.onCite(cite.dataset.id);
      if (!stays) closeModal();
    }
  });

  const slug = (s) => (s || 'resumen').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 50);
  const copyBtn = b.querySelector('#sum-copy');
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(lastMarkdown);
      copyBtn.innerHTML = `${icon('check', { size: 'md' })} ${t('Copiado')}`;
      setTimeout(() => { copyBtn.innerHTML = `${icon('copy', { size: 'md' })} ${t('Copiar')}`; }, 1500);
    } catch (e) { /* sin clipboard */ }
  });
  b.querySelector('#sum-md').addEventListener('click', () => {
    downloadText(`bookreader-resumen-${slug(scopeName)}.md`, lastMarkdown, 'text/markdown');
  });
}
