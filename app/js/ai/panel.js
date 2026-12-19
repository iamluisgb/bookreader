// Panel del agente: onboarding (objetivo + plantilla), chat en streaming con citas
// [[aN]] clicables, y libreta estructurada que el agente rellena vía tool-use.
// E1/E2/E3/E5/E6 del backlog. Estado persistido en IndexedDB (E4).
import * as Picks from './composer-picks.js';
import * as LLM from './llm.js';
import { segmentBook, tocChapterLabels } from './segment.js';
import { segmentPdf } from './segment-pdf.js';
import * as DB from './db.js';
import * as EpubReader from '../epub-reader.js';
import * as PdfReader from '../pdf-reader.js';
import * as RegionSelect from '../region-select.js';
import { SHEET_SNAPS, SHEET_KEY, applySheetSnap, getSheetSnap, restoreSheetSnap, syncSplit, sheetReservedPx } from './sheet-height.js';
import { loadAgentCss } from '../css-loader.js';
import { getTemplate, objectiveTemplates, isValidField, aiWritableFields, isAiWritable, isCognitionField, INMERSIVA_ID } from './templates.js';
import { icon } from '../ui/icons.js';
import { t } from '../i18n.js';
import { initAiMax, setAiMax } from './maximize.js';
import { diagramCode, hydrateDiagrams } from './diagram.js';
import * as Hints from '../ui/hints.js';
import { escapeHtml } from '../ui/escape.js';
import { helpUrl, helpAttrs } from '../ui/help-link.js';
import { confirmBox, promptBox } from '../ui/dialog.js';
import * as AppSettings from '../ui/app-settings.js';
import { renderWithCitations, setCitePageResolver, citeLabel, citePage } from './render.js';

// UI1 · Los chips de cita muestran la página; en EPUB se calcula desde el CFI con las
// localizaciones del lector (null si aún no están: el chip cae al capítulo).
setCitePageResolver((cfi) => EpubReader.getPageInfo(cfi)?.page || null);
import { computeChapterRelevance, applyChapterAttenuation, clearChapterAttenuation } from './attenuation.js';
import { estimateTokens } from './context.js';
import * as Retrieval from './retrieval.js';
import { TEMPLATE, systemPrompt } from './panel-template.js';
import * as Profiles from './profiles.js';
import * as Backup from '../backup.js';
import * as Flashcards from './flashcards.js';
import * as Summary from './summary.js';
import * as MindMap from './mindmap.js';
import * as Infographic from './infographic.js';
import * as Feynman from './feynman.js';
import { attachMic, micAvailable } from './mic.js';
import * as Jobs from './jobs.js';
import * as JobsUI from './jobs-ui.js';
import * as Studio from './studio.js';
import * as Storage from '../storage.js';
import * as NB from './notebook.js';
import * as QueryExpand from './query-expand.js';
import * as Offline from './offline.js';
import { guardarLibrerias, grupoDe } from '../vendor-cache.js';

// Icon + label markup for the small inline action buttons.
const act = (name, text, size = 'md') => `${icon(name, { size })}<span>${text}</span>`;

// Contexto/historial al LLM (ver DECISIONS.md · ADR-007, ADR-010):
const CTX_BUDGET = 60000;          // tope de tokens de libro por turno normal (lean, barato)
const CTX_BUDGET_CHAPTER = 110000; // techo cuando el usuario NOMBRA un capítulo (que quepa entero)
const HISTORY_MSGS = 6;            // mensajes de historial verbatim que se reenvían (ventana)
const TOKEN_GUARD = 180000;        // por encima de esto, avisar antes de enviar (caso patológico)
// Tope de SALIDA de una respuesta del chat (IA16). En nan incluye el razonamiento: con el 4096 de
// llm.js, deepseek-v4-flash razona 2.400–3.700 tokens en una síntesis y la respuesta se cortaba al
// azar o salía vacía. Solo se paga lo que se genera, así que un techo holgado no encarece nada.
const CHAT_MAX_TOKENS = 16384;

let els = {};
let book = null, bookId = null, bookTitle = '', bookAuthor = '';
let convo = null;            // conversación activa { id, bookId, templateId, goal, title }
let template = null;
let annotatedText = '', anchors = new Map();
let bookFormat = 'epub';     // 'epub' | 'pdf' — decide segmentador y tipo de locator de citas
let tocLabels = [];          // etiquetas de capítulo del libro (TOC epub / outline pdf)
let history = [];            // {role, content}
let notes = [];              // {id, fieldKey, content, sourceCfis}
let editingId = null;        // nota en edición
let addingField = null;      // campo donde se añade una nota nueva
// NB2 · libreta que guía: campos de la IA desplegados, menú ⋯ abierto, nota recién guardada
// desde «Te toca» (para ofrecer la revisión) y si el libro está terminado (preguntas finales).
let nbExpanded = new Set();
let nbMenu = null;
let nbJustSaved = null;
// Borradores de la libreta, por campo/nota (ver captureNbDrafts). Sobreviven a repintados.
let nbDrafts = new Map();
let nbMenuFocus = false;
let nbFilling = null;         // «campo|capítulo» que el agente está rellenando (Q6)
let nbCandidates = null;
let nbClip = null;            // fragmento llevado a la libreta, a la espera de elegir campo (F1)
let nbClipLoc = null;         // su localizador, para la nota que se escriba con él      // HQ&A vacía: { chapter, loading, items: [{ id, text }] } (Q7)      // al abrir un menú ⋯, llevar el foco a su primera opción
let bookFinished = false;
let attenuationDone = false;  // atenuación de capítulos aplicada para este libro
let hqaBusy = false;          // generación HQ&A en curso
let busy = false, abortCtrl = null;
let onCite = () => {};
let segReady = false, segBlocks = 0, segCached = false;
let pendingRef = null;             // pasaje seleccionado adjunto a la próxima pregunta
// Adjuntos de VISIÓN del turno: la página entera (botón "Ver") o hasta MAX_ZONES recortes
// (botón "Zona"). Es una LISTA porque preguntar por la relación entre dos zonas —la ecuación
// y el bloque del diagrama que la implementa— es justo lo que una captura de página entera
// no sabe responder: se le da todo sin decirle qué comparar.
let pendingImages = [];            // [{ dataUrl, page, rect|null, label }]
const MAX_ZONES = 3;               // tope de coste: cada imagen son tokens del turno
let pendingQuoteOnActivate = null; // cola: pasaje a adjuntar tras crear/activar convo
// IA2 · Repaso al terminar capítulo ("Pepito Grillo"). Ver DECISIONS.md · ADR-013.
let ia2LastChapter = null;
let ia2Seen = new Set();
// P43 · Al terminar un capítulo, la libreta ofrece su matriz (sin interrumpir: punto de no leído).
// { chapter, status: 'idle' | 'loading' | 'error', error }. «Ahora no» la quita para ese capítulo.
let matrixOffer = null;
let matrixSkipped = new Set();
const MATRIX_MIN_CHARS = 4000;   // un capítulo más corto no da para comparar conceptos

export function init(opts) {
  // Toda cita (chat, Libreta, Studio) devuelve al libro: con el agente ampliado, primero
  // vuelve a su ancho y luego navega (ai/maximize.js).
  const goCite = opts.onCite || (() => {});
  onCite = (...args) => { setAiMax(false); return goCite(...args); };
  els.panel = document.getElementById('ai-panel');
  els.panel.innerHTML = TEMPLATE();
  initAiMax();
  const $ = (s) => els.panel.querySelector(s);
  Object.assign(els, {
    status: $('#ai-status'), tabs: $('#ai-tabs'),
    chatView: $('#ai-view-chat'), noteView: $('#ai-view-notebook'), studioView: $('#ai-view-studio'),
    messages: $('#ai-messages'), input: $('#ai-input'), send: $('#ai-send'), see: $('#ai-see'), close: $('#ai-close'),
    convobar: $('#ai-convobar'), convoBtn: $('#ai-convo-btn'), convoLabel: $('#ai-convo-label'),
    ref: $('#ai-ref'), refText: $('#ai-ref-text'),
    imgref: $('#ai-imgref'), imgrefText: $('#ai-imgref-text'),
    zones: $('#ai-zones'), mic: $('#ai-mic'), quota: $('#ai-quota'),
  });
  initMic();
  // Al recuperar la conexión, las preguntas que se hicieron sin cobertura se responden
  // solas (ver flushOfflineQueue). El chip se repinta también al perderla, para que el
  // botón "Responder ahora" no quede ofreciendo algo que no puede hacer.
  Offline.onBackOnline(flushOfflineQueue);
  window.addEventListener('online', renderOfflineChip);
  window.addEventListener('offline', renderOfflineChip);

  // El cupo de la demo se repinta solo: llm.js lo publica al leer las cabeceras del
  // gateway en cada llamada, y al guardar Ajustes puede haber dejado de ser demo.
  window.addEventListener('llm:quota', renderQuota);
  window.addEventListener('appsettings:agent-saved', renderQuota);
  // La demo se activó sola: decirlo UNA vez, con lo que da de sí y cómo salir de ella.
  window.addEventListener('llm:demo-auto', (e) => {
    const n = Number(e.detail?.remaining);
    const demo = n > 0
      ? t('Demo gratuita activada: {n} consultas para probar el agente. Cuando quieras, pon tu propia API key en Ajustes → Agente.', { n })
      : t('Demo gratuita activada. Cuando quieras, pon tu propia API key en Ajustes → Agente.');
    toastMsg(demo, 'info', 4000);
  });
  renderQuota();
  $('#ai-ref-clear').addEventListener('click', clearRef);
  $('#ai-imgref-clear').addEventListener('click', clearImageRef);

  // La config del agente (key/modelo/auto) vive ahora en Ajustes generales.
  $('#ai-edit-cfg').addEventListener('click', () => AppSettings.open('agent'));
  // Al guardarla allí, refrescar el estado del panel (p. ej. tras introducir la key).
  window.addEventListener('appsettings:agent-saved', refreshStatus);
  // Reflejar el perfil activo (chip) cuando se active/edite en Ajustes generales.
  window.addEventListener('appsettings:profile-changed', updateProfileChip);
  // IA2 · Repaso al terminar capítulo (solo con la plantilla HQ&A).
  window.addEventListener('reader:chapter-changed', (e) => onChapterChanged(e.detail?.label));
  updateProfileChip();
  // Abrir Ajustes en la sección Perfiles al tocar el chip.
  // Perfil y modelo se eligen en el propio composer; Ajustes queda para configurar.
  Picks.mount(document.getElementById('ai-picks'), { settings: (section) => AppSettings.open(section) });
  Picks.mountJump(els.messages, document.getElementById('ai-jump'));
  els.send.addEventListener('click', send);
  // Un solo punto de entrada a la visión: abre el overlay, y allí se elige el alcance
  // (arrastrar una zona o "Toda la página"). Antes eran dos botones —"Ver" y "Zona"— que
  // producían cosas EXCLUYENTES entre sí (adjuntar una zona borra la captura de página, y al
  // revés), o sea un botón con dos modos; y en móvil la botonera del composer ya iba tan
  // justa que hubo que dejar el micro sin etiqueta para que cupieran.
  els.see.addEventListener('click', () => pickZone());
  els.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  });
  // UI3 · La cápsula crece con lo que escribes (hasta 6 líneas) y vuelve a una al enviar.
  els.input.addEventListener('input', fitInput);
  els.close.addEventListener('click', () => setOpen(false));
  initSheetSnap();
  initKeyboardInset();

  els.tabs.addEventListener('click', (e) => {
    const b = e.target.closest('.ai-tab'); if (!b) return;
    showView(b.dataset.view);
  });
  els.messages.addEventListener('click', onMessagesClick);
  els.noteView.addEventListener('click', onNotebookClick);
  els.noteView.addEventListener('keydown', onNotebookKey);
  els.noteView.addEventListener('toggle', onNotebookToggle, true);

  // Selector de conversaciones.
  els.convoBtn.addEventListener('click', (e) => { e.stopPropagation(); if (convo) openConvoMenu(els.convoBtn); else openOnboarding(); });
  // Trabajos de IA en segundo plano (resumen/mapa/flashcards): chip flotante + toast. Los
  // "openers" reabren el modal reconstruyendo el contexto del libro actual.
  JobsUI.setOpener('summary', openSummary);
  JobsUI.setOpener('mindmap', openMindMap);
  JobsUI.setOpener('infographic', openInfographic);
  // Flashcards también corre en segundo plano (F4). Su opener reabre el modal, que al
  // suscribirse a jobs.js cae directo en la revisión del mazo recién generado.
  JobsUI.setOpener('flashcards', openFlashcards);
  JobsUI.init();
  // Studio: galería per-libro de artefactos (resumen/mapa) + invitación a los no generados.
  Studio.mount(els.studioView, {
    open: (kind, opts) => {
      if (kind === 'summary') openSummary(opts);
      else if (kind === 'mindmap') openMindMap(opts);
      else if (kind === 'infographic') openInfographic(opts);
      else if (kind === 'flashcards') openFlashcards();
      else if (kind === 'feynman') openFeynman();
    },
    getContext: () => ({ bookId, bookTitle, segReady, anchors, onCite: navigateCite }),
  });
  document.addEventListener('click', (e) => {
    if (convoMenuEl && !convoMenuEl.contains(e.target) && !e.target.closest('#ai-convo-btn')) closeConvoMenu();
  });

  // Atenuación de capítulos: perezosa, al abrir el índice. Por el evento de ui/sidebar.js y
  // no por el clic del botón: así vale abra quien abra el panel (lupa, «Más», atajo).
  window.addEventListener('sidebar:change', (e) => { if (e.detail.open) maybeAttenuate(); });
}

// Sin clave propia, el agente usa la demo: se pide sola la primera vez que hace falta
// (llm.js · ensureKey). Solo si no se puede —esta red ya tuvo su demo hoy, sin conexión—
// se manda a Ajustes, y con el motivo, no con un «introduce tu API key» a secas.
async function needKey() {
  const r = await LLM.ensureKey();
  if (r.ok) return true;
  AppSettings.open('agent');
  setStatus(r.error
    ? t('No se pudo activar la demo gratuita: {msg} Puedes poner tu propia API key en Ajustes.', { msg: r.error })
    : 'Introduce tu API key primero.');
  return false;
}

export function setOpen(open) {
  // La hoja del agente (css/agent.css) ya no viene en main.css. Normalmente la trae el
  // precalentado en tiempo ocioso de app.js mucho antes de que nadie pulse; esto es la
  // garantía para quien abra el agente en el primer instante. Es idempotente.
  if (open) loadAgentCss().catch(e => console.warn('agent.css:', e));
  document.body.classList.toggle('ai-open', open);
  syncSplit();                            // abrir/cerrar cambia la franja libre del lector
  if (open) agentUnread = false;          // al abrir se da por leído
  applyAgentBadge();
  if (!open) return;
  // Abrir el agente ES la intención de usarlo: sin clave, la demo se pide ya, mientras se
  // elige el objetivo, y no al primer envío (que esperaría a la red sin explicar por qué).
  if (!LLM.hasKey()) void LLM.ensureKey();
  if (book && !convo) openOnboarding({ auto: true });   // primer uso del agente con este libro
  else if (convo) { focusInput(); if (segReady) maybeHintFlashcards(); }
}
export function isOpen() { return document.body.classList.contains('ai-open'); }

// En MÓVIL (puntero táctil) NO auto-enfocamos el input: abriría el teclado sin que el
// usuario lo pida. El teclado sale solo cuando toca el campo para escribir.
function focusInput() { if (!EpubReader.isCoarsePointer()) els.input?.focus(); }

// Aviso del agente cuando la respuesta llega con el panel cerrado: un punto en el
// punto de entrada visible (#ai-toggle en escritorio, .ai-fab en móvil). `ai-busy`
// = generando; `ai-unread` = respuesta lista. Solo se pintan con el panel cerrado.
let agentUnread = false;
function applyAgentBadge() {
  const closed = !isOpen();
  document.body.classList.toggle('ai-busy', busy && closed);
  document.body.classList.toggle('ai-unread', agentUnread && closed);
}

// Adjuntar un pasaje seleccionado en el lector como referencia de la próxima
// pregunta (botón "Preguntar al agente" de la barra de selección).
// `initial` (P38): la primera tecla que el usuario escribió con la selección activa —escribir
// con algo seleccionado es preguntar—; entra en el composer y el cursor queda detrás.
export function quoteSelection(text, initial = '') {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return;
  setOpen(true);
  showView('chat');
  if (!convo) { pendingQuoteOnActivate = clean; return; } // se aplica tras el onboarding
  setRef(clean);
  if (initial && els.input) {
    els.input.value = initial;
    fitInput();
    els.input.focus();
    els.input.setSelectionRange(initial.length, initial.length);
  }
}

// EJEMPLO NUMÉRICO · Lo que separa "he leído la fórmula" de "la entiendo" es verla
// con números diminutos. Se lanza sobre una selección (fórmula, algoritmo, definición
// con notación) y devuelve el cálculo hecho a mano, paso a paso.
//
// Va por el flujo normal de `deliver()` a propósito: así hereda retrieval (para que el
// modelo tenga las definiciones de los símbolos del capítulo), citas [[aN]], historial,
// persistencia en la conversación y export. Lo único propio es el bloque de sistema.
//
// Las reglas del prompt no son decorativas; cada una tapa un modo de fallo observado en
// modelos pidiendo "un ejemplo": responder con variables en vez de números o saltarse la
// aritmética. La regla de formato SÍ cambió: prohibía LaTeX y tablas porque no se renderizaban,
// y para cuando las tablas se implementaron la regla se quedó sin actualizar — mintiéndole al
// modelo sobre la mitad, que es la mejor forma de que ignore la otra mitad. Hoy se renderizan
// las dos cosas (ver math.js) y el prompt las pide en vez de prohibirlas.
const NUMERIC_MODE = `MODO EJEMPLO NUMÉRICO (para este turno).
El usuario ha marcado un fragmento con una fórmula, un algoritmo o una definición con notación, y
quiere verlo EJECUTADO A MANO con números concretos. Reglas:
1. Construye el ejemplo MÁS PEQUEÑO que conserve la idea (2-3 elementos, dimensiones 2 o 3). Lo
   pequeño es el objetivo, no una limitación.
2. Usa NÚMEROS CONCRETOS desde el principio: nunca dejes variables sin instanciar. Elige valores
   fáciles de seguir a mano (enteros pequeños, 0.5, 2) aunque sean poco realistas.
3. Indica la FORMA en cada paso, así: (3,2) @ (2,3) -> (3,3). Es donde más gente se pierde.
4. Muestra la ARITMÉTICA de al menos un elemento: de dónde sale ese número exacto.
5. Cierra con una COMPROBACIÓN DE SENTIDO: qué debería cumplirse si está bien (las filas suman 1,
   el triángulo superior es cero, la dimensión de salida coincide con la de entrada...).
6. Si el fragmento NO contiene nada calculable, dilo en una línea y da en su lugar el ejemplo
   concreto más pequeño que ilustre la idea. No te lo inventes como si hubiera fórmula.
FORMATO: Markdown. Las matrices y los cálculos paso a paso, en bloques de código cercados (se leen
mejor alineados). Las FÓRMULAS, en LaTeX entre $…$ o $$…$$: se renderizan. Las tablas GFM también.
Cita [[aN]] si te apoyas en un pasaje del extracto.`;

// Explicar el fragmento en llano. La regla que hace que esto NO sea "resúmemelo" es la 2:
// un ejemplo concreto. Sin ella el modelo parafrasea el pasaje con otras palabras, que es
// exactamente lo que el lector ya ha leído y no ha entendido.
const EXPLAIN_MODE = `MODO EXPLICAR (para este turno).
El usuario ha marcado un fragmento que no acaba de entender. Reglas:
1. Empieza por la IDEA en una o dos frases llanas, sin jerga. Si hay un término técnico
   imprescindible, defínelo la primera vez que lo uses.
2. Sigue con UN ejemplo concreto o una analogía corta. No parafrasees el fragmento: si tu
   explicación se puede sustituir por el original sin pérdida, no has explicado nada.
3. Cierra con lo que el fragmento da por sabido y el lector quizá no (el prerrequisito
   escondido), si lo hay.
4. Breve: 150 palabras como mucho. Cita [[aN]] si te apoyas en otro pasaje del extracto.`;

// "Por qué esto importa" es la acción que solo esta app puede hacer bien: el libro tiene un
// OBJETIVO de lectura declarado, así que la respuesta no es "por qué importa en general"
// sino "por qué te importa a TI, para lo que has venido a hacer". La regla 3 es la que evita
// el halago vacío: si no aporta a su objetivo, hay que decirlo.
const WHY_MODE = `MODO POR QUÉ IMPORTA (para este turno).
El usuario ha marcado un fragmento y quiere saber qué peso tiene PARA SU OBJETIVO DE LECTURA
(está arriba, en el bloque de contexto). Reglas:
1. Responde en relación a ESE objetivo, no en abstracto. Nómbralo.
2. Di qué se desbloquea si lo domina: qué otra parte del libro deja de tener sentido sin esto,
   o qué podrá hacer que ahora no puede.
3. Si para su objetivo esto es SECUNDARIO, dilo claramente y en una línea di qué merece más su
   atención. Vale más un "puedes saltártelo" honesto que un elogio de todo.
4. Breve: 120 palabras como mucho. Cita [[aN]] cuando conectes con otras partes del libro.`;

// P38 · Los tres enfoques que faltaban en la barra (vistos en Gloss). Cada uno responde a
// una pregunta distinta de Explícame, y la regla que lo separa de él va escrita en el modo.

// «Qué significa aquí»: la palabra como la usa ESTE autor. La definición de diccionario el
// lector ya la puede buscar; lo que no puede es saber qué carga le da el libro.
const DEFINE_MODE = `MODO QUÉ SIGNIFICA AQUÍ (para este turno).
El usuario ha marcado una palabra o expresión y quiere saber qué significa EN ESTE LIBRO. Reglas:
1. Primero, en una o dos frases, el sentido con que la usa el autor en este pasaje. Si coincide
   con el de diccionario, dilo en una línea y no te extiendas.
2. Si el libro la DEFINE o la usa de forma propia en otro sitio, cítalo con [[aN]]. Si no la
   define, no lo inventes: dilo.
3. Si en el libro cambia de sentido o se confunde con otro término cercano, señálalo.
4. Muy breve: 90 palabras como mucho. Sin ejemplos largos: para eso está «Explícame».`;

// «Dónde más lo trata»: el valor es la LISTA de sitios, no otra explicación. Un pasaje que ya
// es el seleccionado o su vecino inmediato no aporta: el lector lo tiene delante.
const RELATED_MODE = `MODO DÓNDE MÁS LO TRATA (para este turno).
El usuario ha marcado un fragmento y quiere saber en qué OTROS lugares del libro se trata esa
misma idea. Reglas:
1. Responde con una lista de 3 a 5 pasajes del extracto, cada uno con su cita [[aN]] y UNA
   línea que diga qué añade ese pasaje respecto al fragmento: lo define, lo amplía, lo aplica,
   lo matiza o lo contradice.
2. NO cites el pasaje que contiene el fragmento ni el que va justo antes o después: el lector
   ya lo tiene delante.
3. Ordena por utilidad para entender el fragmento, no por orden de aparición.
4. Si el extracto no tiene otros pasajes sobre esto, dilo en una línea. No rellenes con pasajes
   que solo comparten una palabra.
5. Sin introducción ni resumen final: solo la lista.`;

// «La objeción más fuerte»: la crítica que haría alguien que sabe del tema, y si el libro
// responde. La regla 3 evita el «hay quien opina distinto» que no dice nada.
const COUNTER_MODE = `MODO OBJECIÓN MÁS FUERTE (para este turno).
El usuario ha marcado un fragmento y quiere la crítica más seria que se le puede hacer. Reglas:
1. Formula LA objeción más fuerte (una, no una lista) que haría un experto informado en el
   tema. Concreta: qué supuesto falla, qué caso no cubre o qué evidencia la contradice.
2. Di si el propio libro la anticipa o responde, con [[aN]]. Si no lo hace, dilo.
3. Nada de «algunos críticos piensan…» sin decir qué piensan. Si el fragmento es una
   definición o un dato sin tesis que discutir, dilo en una línea y señala, si existe, la
   tesis del libro que se apoya en él.
4. Cierra con una línea: cuánto daña la objeción al argumento (poco, bastante, mucho) y por qué.
5. Breve: 160 palabras como mucho.`;

// Acciones rápidas de la barra de selección. Todas comparten el mismo camino (`deliver`), así
// que heredan retrieval, citas, historial, persistencia y export; lo único propio de cada una
// es su bloque de sistema y la etiqueta que se guarda en la conversación.
const QUICK_ACTIONS = {
  numeric: {
    mode: NUMERIC_MODE,
    ask: () => t('Hazme un ejemplo numérico de esto, con números pequeños y concretos.'),
    label: (ref) => t('Ejemplo numérico · «{ref}»', { ref }),
    button: () => t('Con números'),
  },
  explain: {
    mode: EXPLAIN_MODE,
    ask: () => t('Explícame esto en llano, con un ejemplo concreto.'),
    label: (ref) => t('Explícame · «{ref}»', { ref }),
    button: () => t('Explícame'),
  },
  why: {
    mode: WHY_MODE,
    ask: () => t('¿Por qué es importante esto para mi objetivo de lectura?'),
    label: (ref) => t('Por qué importa · «{ref}»', { ref }),
    button: () => t('Por qué importa'),
  },
  define: {
    mode: DEFINE_MODE,
    ask: () => t('¿Qué significa esto aquí, tal como lo usa el autor?'),
    label: (ref) => t('Qué significa aquí · «{ref}»', { ref }),
    button: () => t('Qué significa aquí'),
  },
  related: {
    mode: RELATED_MODE,
    ask: () => t('¿Dónde más trata el libro esta idea?'),
    label: (ref) => t('Dónde más lo trata · «{ref}»', { ref }),
    button: () => t('Dónde más lo trata'),
  },
  counter: {
    mode: COUNTER_MODE,
    ask: () => t('¿Cuál es la objeción más fuerte a esto?'),
    label: (ref) => t('La objeción más fuerte · «{ref}»', { ref }),
    button: () => t('La objeción más fuerte'),
  },
};

// ST2 · «Tarjeta» desde la barra de selección: lo que subrayas es lo que te importa, y hasta
// ahora no podía convertirse en tarjeta. Se crea una de HUECOS con su cita: el agente elige el
// término clave (si hay clave de IA) y, si no, se oculta la palabra más larga —sin red, el
// gesto sigue funcionando—. Va a un mazo «De tus subrayados» por libro y entra en el repaso.
export async function cardFromSelection(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean || !bookId) {
    toastMsg(t('Abre un libro para crear tarjetas.'), 'error');
    return;
  }
  const quote = clean.length > 320 ? clean.slice(0, 320).replace(/\s\S*$/, '') + '…' : clean;
  // Ancla del pasaje: la que contiene el fragmento (para «Ver en el libro» y la cita).
  const probe = quote.slice(0, 60).toLowerCase();
  const passage = Retrieval.allPassages().find(p => String(p.text || '').toLowerCase().includes(probe));
  let front = '';
  if (LLM.hasKey()) {
    try {
      const raw = await LLM.chatStream({
        messages: [
          { role: 'system', content: 'Convierte este fragmento de un libro en UNA tarjeta de huecos. Copia la frase (o la más importante, máx. 220 caracteres) SIN cambiar su idioma y oculta con {{c1::…}} el término o dato clave (1-4 palabras). Devuelve SOLO la frase.' },
          { role: 'user', content: quote },
        ],
        maxTokens: 200,
      });
      const line = String(raw || '').trim().split('\n').find(l => /\{\{c\d+::/.test(l));
      if (line) front = line.replace(/^["«]|["»]$/g, '').trim();
    } catch { /* sin modelo: hueco determinista */ }
  }
  if (!front) front = clozeLongestWord(quote);
  if (!front) { toastMsg(t('No se pudo crear la tarjeta con ese fragmento.'), 'error'); return; }
  const card = {
    type: 'cloze', front, back: '',
    chapter: EpubReader.getCurrentChapterLabel?.() || passage?.chapter || '',
    src: passage?.id || '', quote,
  };
  await pushCard(card);
  toastMsg(t('Tarjeta creada: entra en tu próximo repaso.'));
}

function clozeLongestWord(textIn) {
  const words = textIn.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || [];
  const key = words.filter(w => w.length >= 5).sort((a, b) => b.length - a.length)[0];
  if (!key) return '';
  const i = textIn.indexOf(key);
  return `${textIn.slice(0, i)}{{c1::${key}}}${textIn.slice(i + key.length)}`;
}

function toastMsg(message, kind = 'info', timeout = 4000) {
  import('./toast.js').then(({ toast }) => toast({ message, kind, timeout })).catch(() => {});
}

export async function quickAction(kind, text) {
  const act = QUICK_ACTIONS[kind];
  if (!act) return;
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return;
  setOpen(true);
  showView('chat');
  if (busy) { setStatus('Espera a que termine la respuesta en curso.'); return; }
  if (!convo) { setRefAndAsk(clean, act.button()); return; }
  if (!(await needKey())) return;
  if (!annotatedText) { setStatus('El libro aún no está listo.'); return; }

  // Lo que se ve (y se guarda) es corto; el detalle va en el bloque de sistema.
  const shown = act.label(clean.length > 160 ? clean.slice(0, 160) + '…' : clean);
  await deliver(shown, act.ask(), { showUser: true, ref: clean, systemExtra: act.mode });
}

export function numericExample(text) { return quickAction('numeric', text); }

// ---- F1 · Del fragmento a la libreta ----------------------------------------
// El botón de la barra de selección se llama según la plantilla: con HQ&A hace la
// pregunta; con las demás, lleva el fragmento a la libreta para elegir campo.
function hqaField() { return template?.fields?.find(f => f.aiScaffold) || null; }

export function selectionNotebookLabel() {
  return hqaField() ? t('Hazme la pregunta') : t('A la libreta');
}

// anchor: { cfi } en EPUB, { page } en PDF, más { chapter } si se conoce.
export async function selectionToNotebook(text, anchor = {}) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return;
  setOpen(true);
  if (!convo) { setStatus('Elige un objetivo de lectura primero.'); return; }
  const loc = anchor.cfi || (anchor.page ? `page:${anchor.page}` : null);
  const chapter = anchor.chapter || currentChapter();
  showView('notebook');
  if (hqaField()) {
    if (!(await needKey())) return;
    await generateHQA(clean, loc, { chapter });
    return;
  }
  nbClip = { text: clean, loc, chapter };
  editingId = null; addingField = null; nbMenu = null;
  renderNotebook();
}

// Sin conversación todavía: adjuntamos el fragmento y dejamos que el onboarding elija
// objetivo; el usuario relanza. Mejor que perder la selección en silencio.
function setRefAndAsk(clean, buttonLabel = t('Con números')) {
  pendingQuoteOnActivate = clean;
  setStatus(t('Elige un objetivo de lectura y vuelve a pulsar «{btn}».', { btn: buttonLabel }));
  openOnboarding();
}

// P8 · Exporta la conversación ACTIVA (libreta + chat) a Markdown, con formato preservado y
// citas resueltas a pág./capítulo. A diferencia del volcado global de Ajustes → Datos, es por
// conversación y desde donde se usa (el panel).
async function exportConvo() {
  if (!convo) { setStatus('Abre o crea una conversación para exportarla.'); return; }
  try {
    const md = await Backup.buildConvoMarkdown(convo.id, { includeChat: true, includeNotebook: true });
    const slug = (s) => (s || '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'conversacion';
    const stamp = new Date().toISOString().slice(0, 10);
    Backup.downloadText(`bookreader-${slug(bookTitle)}-${slug(convo.title || convo.goal)}-${stamp}.md`, md);
    setStatus('Conversación exportada (Markdown).');
    setTimeout(refreshStatus, 2500);
  } catch (e) {
    console.error('Export de conversación falló:', e);
    setStatus('No se pudo exportar: ' + e.message);
  }
}

// Coach mark de una sola vez: la primera vez que un libro queda listo, señalamos el botón
// de Flashcards (feature clave que, siendo un icono más, pasaba desapercibida). Se muestra
// solo con el panel abierto, y se marca visto para no repetir.
const FLASHCARDS_HINT_KEY = 'flashcards_hint_seen';
let flashcardsHintEl = null;

function maybeHintFlashcards() {
  if (!isOpen() || Storage.get(FLASHCARDS_HINT_KEY, false)) return;
  if (flashcardsHintEl) return;
  // Apunta a la pestaña STUDIO, no al icono de flashcards: ese icono ya no existe (los
  // artefactos viven en el Studio) y, además, enseñar la casa entera vale más que enseñar
  // una acción suelta — dentro están también el resumen, el mapa y "Explícamelo tú".
  const btn = els.panel?.querySelector('.ai-tab[data-view="studio"]');
  if (!btn || btn.offsetParent === null) return;   // pestaña no visible (sin convo aún)
  Storage.set(FLASHCARDS_HINT_KEY, true);          // se enseña UNA vez, aunque lo ignoren
  const hint = document.createElement('div');
  hint.className = 'ai-coachmark';
  hint.innerHTML = `
    <span>${t('Convierte este libro en <b>flashcards para Anki</b> desde el Studio.')}</span>
    <button class="ai-coachmark-x" aria-label="Entendido">${icon('xmark', { size: 'sm' })}</button>`;
  document.body.appendChild(hint);
  flashcardsHintEl = hint;
  // OJO: hay que medir el objetivo con el panel YA COLOCADO. El panel entra deslizándose
  // (transform), así que durante la animación su contenido está desplazado y la flecha
  // acababa apuntando fuera de la pantalla. Se coloca al terminar la transición, con un
  // plazo de respaldo por si el navegador no emite el evento (o no hay animación).
  const place = () => placeCoachmark(hint, btn);
  els.panel.addEventListener('transitionend', place, { once: true });
  setTimeout(place, 400);
  hint.querySelector('.ai-coachmark-x').addEventListener('click', dismissFlashcardsHint);
  // Cualquier interacción fuera lo cierra (se arma en el próximo tick para no auto-cerrarse).
  // También al teclear: quien escribe su pregunta sin tocar el ratón dejaba el aviso encima
  // del chat, tapando su propio mensaje (UI1).
  setTimeout(() => {
    document.addEventListener('click', onHintOutside, { once: false });
    document.addEventListener('keydown', dismissFlashcardsHint, { once: true });
  }, 0);
}

// Ancla el coachmark bajo su objetivo, con la flecha apuntándolo. Idempotente: se puede
// llamar varias veces (transitionend + respaldo) sin efectos raros.
function placeCoachmark(hint, btn) {
  if (!hint.isConnected) return;
  const r = btn.getBoundingClientRect();
  if (!r.width) return;
  hint.style.top = `${r.bottom + 10}px`;
  // Clamp al viewport por si el objetivo va justo al borde; la flecha se recoloca en
  // consecuencia para seguir señalándolo.
  const left = Math.max(10, Math.min(r.left + r.width / 2 - 130, window.innerWidth - 270));
  hint.style.left = `${left}px`;
  hint.style.setProperty('--arrow-x', `${r.left + r.width / 2 - left}px`);
  requestAnimationFrame(() => hint.classList.add('is-in'));
}

function onHintOutside(e) {
  if (flashcardsHintEl && !flashcardsHintEl.contains(e.target)) dismissFlashcardsHint();
}

function dismissFlashcardsHint() {
  Storage.set(FLASHCARDS_HINT_KEY, true);
  document.removeEventListener('click', onHintOutside);
  document.removeEventListener('keydown', dismissFlashcardsHint);
  if (flashcardsHintEl) { flashcardsHintEl.remove(); flashcardsHintEl = null; }
}

// Tras la 1ª respuesta de un chat libre (sin objetivo), ofrecer "subir" a un objetivo de
// lectura — activa libreta y repaso sin perder el chat. Una vez por conversación.
const objectiveOffered = new Set();
function maybeOfferObjective() {
  if (template || !convo || objectiveOffered.has(convo.id)) return;
  if (history.filter(m => m.role === 'assistant').length !== 1) return;   // solo tras la 1ª
  objectiveOffered.add(convo.id);
  const nudge = document.createElement('div');
  nudge.className = 'ai-objnudge';
  nudge.innerHTML = `
    <span>${t('¿Estudiando este libro? Elige un <b>objetivo de lectura</b> para activar la libreta y el repaso.')}</span>
    <div class="ai-objnudge-btns">
      <button class="ai-objnudge-go">${t('Elegir objetivo')}</button>
      <button class="ai-objnudge-x" aria-label="${t('Ahora no')}">${icon('xmark', { size: 'sm' })}</button>
    </div>`;
  nudge.querySelector('.ai-objnudge-go').addEventListener('click', () => { nudge.remove(); openOnboarding({ upgrade: true }); });
  nudge.querySelector('.ai-objnudge-x').addEventListener('click', () => nudge.remove());
  els.messages.appendChild(nudge);
  scrollDown();
}

// Flashcards para Anki: abre el modal de generación/export con el contexto del libro
// activo. Necesita el libro segmentado (el índice BM25 se construye desde el anotado).
async function openFlashcards() {
  dismissFlashcardsHint();
  if (!book && !bookId) { setStatus('Abre un libro para crear flashcards.'); return; }
  if (!segReady) { setStatus('Preparando el libro… inténtalo en unos segundos.'); return; }
  // IA8 · Los scores de atenuación (si el objetivo ya puntuó el TOC) guían el muestreo
  // del libro entero: más cupo a capítulos relevantes al objetivo. Best-effort.
  let chapterScores = null;
  try {
    const cached = convo ? await DB.getRatings(convo.id) : null;
    if (cached && cached.goal === convo.goal) chapterScores = cached.scores;
  } catch { /* sin ratings: muestreo uniforme */ }
  Flashcards.open({
    bookId, bookTitle,
    goal: convo?.goal || '',
    tocLabels,
    currentChapter: EpubReader.getCurrentChapterLabel?.() || '',
    ensureIndex,
    chapterScores,
  });
}

// P13 · Resumen citado del ámbito elegido. Mismo ctx que flashcards + las anclas y el
// navegador de citas (para que un clic en [[aN]] salte al libro).
function openSummary(opts) {
  if (!book && !bookId) { setStatus('Abre un libro para generar el resumen.'); return; }
  if (!segReady) { setStatus('Preparando el libro… inténtalo en unos segundos.'); return; }
  Summary.open({
    bookId, bookTitle,
    goal: convo?.goal || '',
    tocLabels,
    currentChapter: EpubReader.getCurrentChapterLabel?.() || '',
    ensureIndex,
    anchors,
    onCite: navigateCite,
    mode: opts && opts.mode,   // 'setup' desde Studio → generar uno nuevo (salta el cacheado)
    viewArtifact: opts && opts.artifact,   // abrir un artefacto concreto del historial
  });
}

// P18 · Modo Feynman: el usuario explica, el libro contrasta. No pasa por el chat a
// propósito (el valor está en el ciclo con estado, ver feynman.js).
async function openFeynman() {
  if (!book && !bookId) { setStatus('Abre un libro para explicar un concepto.'); return; }
  if (!segReady) { setStatus('Preparando el libro… inténtalo en unos segundos.'); return; }
  Feynman.open({
    bookId, bookTitle,
    tocLabels,
    currentChapter: EpubReader.getCurrentChapterLabel?.() || '',
    ensureIndex,
    anchors,
    onCite: navigateCite,
  });
}

// P14 · Mapa mental radial del ámbito elegido (mismo ctx que el resumen).
async function openMindMap(opts) {
  if (!book && !bookId) { setStatus('Abre un libro para generar el mapa mental.'); return; }
  if (!segReady) { setStatus('Preparando el libro… inténtalo en unos segundos.'); return; }
  MindMap.open({
    bookId, bookTitle, bookAuthor,
    goal: convo?.goal || '',
    tocLabels,
    currentChapter: EpubReader.getCurrentChapterLabel?.() || '',
    ensureIndex,
    anchors,
    onCite: navigateCite,
    onAsk: askAbout,
    mode: opts && opts.mode,
    viewArtifact: opts && opts.artifact,
  });
}

// P29 · Infografía del libro.
async function openInfographic(opts) {
  if (!book && !bookId) { setStatus('Abre un libro para generar la infografía.'); return; }
  if (!segReady) { setStatus('Preparando el libro… inténtalo en unos segundos.'); return; }
  Infographic.open({
    bookId, bookTitle, bookAuthor,
    goal: convo?.goal || '',
    tocLabels,
    ensureIndex,
    anchors,
    mode: opts && opts.mode,
    viewArtifact: opts && opts.artifact,
  });
}

// P14 F6 · Un nodo del mapa lanza la pregunta al agente con su pasaje ya adjunto: la
// pregunta queda ESCRITA, no enviada, para que el usuario la ajuste antes de gastar una
// llamada. Cerrar el modal del mapa deja el panel a la vista.
function askAbout(question, ref) {
  showView('chat');
  if (ref) setRef(ref);
  if (els.input) els.input.value = question || '';
  focusInput();
}

function setRef(text) {
  pendingRef = text;
  if (els.refText) els.refText.textContent = text;
  if (els.ref) els.ref.style.display = 'flex';
  focusInput();
}

function clearRef() {
  pendingRef = null;
  if (els.ref) els.ref.style.display = 'none';
}

function showView(view) {
  els.tabs.querySelectorAll('.ai-tab').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  els.chatView.classList.toggle('active', view === 'chat');
  els.noteView.classList.toggle('active', view === 'notebook');
  els.studioView.classList.toggle('active', view === 'studio');
  if (view === 'notebook') { els.tabs.querySelector('.ai-tab[data-view="notebook"]')?.classList.remove('ai-tab-unread'); refreshFinished(); }
  if (view === 'studio') Studio.render();
}

// ---- Carga de libro --------------------------------------------------------

let bookSeq = 0;   // nº de secuencia de apertura: si otra apertura lo adelanta, esta se cancela
export async function setBook(b, id, title, opts = {}) {
  const mySeq = ++bookSeq;
  // Aborta cualquier turno del agente en vuelo del libro anterior: su respuesta ya no
  // aplica al libro que abrimos. El guard `bookSeq` (abajo) evita además que persista.
  try { abortCtrl?.abort(); } catch (e) { /* sin petición en curso */ }
  // Cancela un resumen/mapa en segundo plano del libro anterior: su índice ya no aplica.
  Jobs.cancelForBookChange(id || null);
  busy = false;
  setAiMax(false);   // cambiar de libro: el modo ampliado no se arrastra
  book = b; bookId = id || null; bookTitle = title || 'Libro';
  // Autor: solo para firmar los artefactos que se publican (mapa mental, tarjeta-cita).
  bookAuthor = opts.author || '';
  Jobs.loadForBook(bookId);   // trae resúmenes/mapas ya generados de IndexedDB (reabrir instantáneo)
  bookFormat = opts.format || 'epub'; tocLabels = [];
  // "Explicar lo que veo" (visión) solo tiene sentido en PDF (renderizamos su canvas).
  if (els.see) els.see.style.display = bookFormat === 'pdf' ? '' : 'none';
  clearImageRef();
  convo = null; template = null; history = []; notes = [];
  ia2LastChapter = null; ia2Seen = new Set();   // IA2: reinicia el repaso por libro
  matrixOffer = null; matrixSkipped = new Set();
  editingId = null; addingField = null; attenuationDone = false;
  nbExpanded = new Set(); nbMenu = null; nbJustSaved = null; bookFinished = false; nbDrafts = new Map();
  nbFilling = null; nbCandidates = null; nbClip = null; nbClipLoc = null;
  nbAddChapter = null; nbOpenChapters = new Set();
  clearChapterAttenuation();
  annotatedText = ''; anchors = new Map();
  segReady = false; segBlocks = 0; segCached = false;
  els.messages.innerHTML = '';
  els.tabs.style.display = 'none';
  if (els.convobar) els.convobar.style.display = 'none';
  showView('chat');
  if (!book) { setStatus('Abre un EPUB para empezar.'); return; }

  // Migrar conversación antigua (si la hay) y activar la más reciente. Si no hay
  // ninguna, el onboarding se mostrará al abrir el panel (no aquí, para no tapar
  // el lector con un modal en cada carga).
  if (bookId) await DB.migrateBook(bookId);
  if (mySeq !== bookSeq) return;       // otra apertura nos adelantó → abortar
  const convos = bookId ? await DB.getConvos(bookId) : [];
  if (mySeq !== bookSeq) return;
  if (convos.length) {
    convo = convos[0];                 // getConvos viene ordenado por lastUsedAt desc
    template = getTemplate(convo.templateId);
    // Carrera: si el agente se abrió ANTES de que llegaran las conversaciones del libro,
    // enseñó «elige un objetivo» y, al llegar la que ya tenías, el onboarding se quedaba
    // encima tapando la libreta y el chat. Se cierra con su propio botón (suelta el teclado
    // y devuelve el foco), solo si se abrió por eso.
    const ob = document.getElementById('ai-onboarding');
    if (ob?.dataset.auto) ob.querySelector('.ai-ob-close')?.click();
    await activateConvo();
    if (mySeq !== bookSeq) return;
  }

  // Segmentar (o cargar de cache) en segundo plano.
  prepareBook();

}

// ---- HQ&A: la pregunta de un fragmento (E5.2) ------------------------------
// Antes, con la plantilla HQ&A, CUALQUIER selección de ≥ 8 caracteres lanzaba una llamada
// al modelo y creaba una nota, aunque solo quisieras copiar; y solo en EPUB con ratón (el
// listener era el `selected` de epub.js: ni PDF ni la selección táctil pasaban por él).
// Ahora es una acción explícita de la barra de selección —«Hazme la pregunta»—, la misma
// barra en EPUB, PDF y táctil (selectionToNotebook). Auditoría de libretas, F1.

async function generateHQA(text, cfiRange, { chapter } = {}) {
  if (hqaBusy) return;          // un doble toque no crea dos preguntas
  hqaBusy = true;
  setStatus('Generando la pregunta del subrayado…');
  try {
    // INFO/COGNICIÓN: la IA genera el Highlight y la Question (recuperación), pero NO la
    // Answer: responderla con tus palabras es lo que fija el aprendizaje (efecto de
    // generación). Guardamos la R vacía para que la escribas tú (editando la nota); luego
    // puedes pedir al agente en el chat que la revise.
    const messages = [
      { role: 'system', content:
`Aplicas el método HQ&A (Highlight–Question–Answer). Dado un FRAGMENTO subrayado y el OBJETIVO
del usuario, genera SOLO una PREGUNTA conceptual que ese fragmento responde, alineada al objetivo.
NO escribas la respuesta: la respuesta la redacta el usuario con sus propias palabras.
Escribe la pregunta en el idioma del FRAGMENTO subrayado.
Responde EXACTAMENTE en una línea, sin nada más:
P: <pregunta>` },
      { role: 'user', content: `OBJETIVO: ${convo.goal}\n\nFRAGMENTO SUBRAYADO:\n"${text}"` },
    ];
    const out = await LLM.chatStream({ messages });
    const q = (out.match(/P:\s*(.+)/i)?.[1] || '').trim();
    const content = t('> {text}\n\n**P:** {q}\n**R:** {r}', { text, q: q || '—', r: answerBlank() });
    await saveNote('hqa', content, [cfiRange].filter(Boolean), chapter || currentChapter());
    renderNotebook();
    markNotebookUnread();
    setStatus('Pregunta añadida — escribe tu respuesta en la libreta');
  } catch (e) {
    console.error('HQ&A falló:', e);
    setStatus('No se pudo generar HQ&A: ' + e.message);
  } finally {
    hqaBusy = false;
    setTimeout(refreshStatus, 2500);
  }
}

async function prepareBook() {
  // Capturamos el libro para el que preparamos. La segmentación es asíncrona (y lenta si
  // no está cacheada), así que el usuario puede cambiar de libro por el medio. Sin este
  // guard, una segmentación tardía del libro ANTERIOR sobrescribía annotatedText/anchors
  // del libro ACTUAL → el agente respondía de otro libro. (Bug real; agravado al forzar
  // re-segmentación con el bump de segVersion.)
  const myBookId = bookId, myBook = book, myFormat = bookFormat, myTitle = bookTitle;
  const stale = () => myBookId !== bookId || myBook !== book;   // ¿cambió el libro?
  try {
    let seg = myBookId ? await DB.loadSegmented(myBookId) : null;
    if (seg) {
      if (stale()) return;
      segCached = true;
    } else {
      const unit = myFormat === 'pdf' ? t('páginas') : t('secciones');
      if (!stale()) setStatus('Leyendo el libro…');
      const segmenter = myFormat === 'pdf' ? segmentPdf : segmentBook;
      seg = await segmenter(myBook, (d, n) => { if (!stale()) setStatus(`${t('Leyendo el libro…')} ${d}/${n} ${unit}`); });
      if (myBookId) await DB.saveSegmented(myBookId, myTitle, seg);
      if (stale()) return;         // el usuario cambió de libro mientras segmentábamos → descartar
      segCached = false;
    }
    if (stale()) return;
    annotatedText = seg.annotatedText;
    anchors = seg.anchors;

    // Etiquetas de capítulo: en PDF salen del outline (segmenter) o, si la caché no las
    // trae, se derivan de los capítulos ya atribuidos a las anclas (en PDF cada `##` es un
    // capítulo real). En EPUB salen del TOC del propio libro.
    if (myFormat === 'pdf') {
      tocLabels = (seg.tocLabels && seg.tocLabels.length)
        ? seg.tocLabels
        : [...new Set([...anchors.values()].map(a => a.chapter).filter(Boolean))];
    } else {
      tocLabels = tocChapterLabels(myBook?.navigation?.toc);
    }

    // PDF escaneado (sin texto seleccionable): el agente no puede leerlo. No dejamos
    // segReady para que el chat no pretenda tener el contenido del libro.
    if (myFormat === 'pdf' && (seg.scanned || seg.blockCount === 0 || !annotatedText)) {
      segReady = false; segBlocks = 0;
      setStatus('Este PDF no tiene texto seleccionable (parece escaneado); el agente no puede leer su contenido.');
      return;
    }

    segReady = true; segBlocks = seg.blockCount;
    repaintCites();
    refreshStatus();
    if (document.getElementById('sidebar')?.classList.contains('open')) maybeAttenuate();
  } catch (e) {
    console.error('Preparación del agente falló:', e);
    if (!stale()) setStatus(t('No se pudo preparar el libro: {msg}', { msg: e.message }));
  }
}

// Status combinado: estado de segmentación + plantilla activa. Evita que el
// onboarding pise el "Listo" o viceversa según el orden en que terminen.
function refreshStatus() {
  if (!book) { setStatus('Abre un EPUB para empezar.'); return; }
  if (!segReady) { setStatus(template ? t('Plantilla: {name} · leyendo…', { name: template.name }) : 'Leyendo el libro…'); return; }
  // Estado de cara al usuario: "Listo para preguntar" (nada de jerga del pipeline —
  // "pasajes", "cacheado" son conceptos internos que no significan nada para quien lee).
  // El detalle técnico queda en el title, por si hace falta depurar. En reposo el estado
  // es un readout sin acción → 'idle' para colapsarlo en táctil (alto escaso). Los estados
  // transitorios (leyendo/generando/error) sí se ven.
  setStatus('Listo para preguntar');
  if (els.status) els.status.title = t('{n} pasajes indexados', { n: segBlocks }) + (segCached ? t(' · desde caché') : '');
  els.status.classList.add('ai-status--idle');
  renderConvoBar();
  maybeHintFlashcards();
}

// Chip del perfil de agente activo (P1): muestra su nombre y abre Ajustes → Perfiles.
// Oculto si no hay perfil activo.
// El perfil activo se pinta en el selector del composer (ai/composer-picks.js).
function updateProfileChip() {
  Picks.render();
}

async function activateConvo() {
  els.tabs.style.display = 'flex';
  renderConvoBar();
  clearRef();
  notes = convo ? await DB.getNotes(convo.id) : [];
  nbMenu = null; nbJustSaved = null; nbDrafts = new Map();
  renderNotebook();
  refreshFinished();
  await restoreChat();
  refreshStatus();
  if (pendingQuoteOnActivate) { setRef(pendingQuoteOnActivate); pendingQuoteOnActivate = null; }
}

// Cambiar a otra conversación del mismo libro.
async function switchConvo(id) {
  if (convo && convo.id === id) return;
  const c = await DB.getConvo(id);
  if (!c) return;
  convo = c; template = getTemplate(c.templateId);
  history = [];
  resetAttenuation();
  await DB.touchConvo(id);
  await activateConvo();
  showView('chat');
}

// Barra con la conversación activa + selector. Si no hay conversación pero sí libro,
// muestra una entrada para elegir objetivo (reabrir onboarding). "Nueva" y "Exportar"
// viven en el menú que abre el selector, no aquí (ver panel-template.js).
function renderConvoBar() {
  if (!els.convobar) return;
  if (!book) { els.convobar.style.display = 'none'; return; }
  els.convobar.style.display = 'flex';
  els.convobar.classList.toggle('no-convo', !convo);
  // Mostramos la identidad HUMANA de la conversación: su nombre propio si lo tiene, si no el
  // OBJETIVO de lectura (lo que el usuario escribió), no el código interno de la plantilla
  // ("T2 · HQ&A"), que no significa nada para quien lee y ya no aporta aquí.
  els.convoLabel.textContent = convo
    ? (convo.title || convo.goal || template?.name || t('Chat libre'))
    : t('Elegir objetivo de lectura');
}

async function openConvoMenu(anchor) {
  closeConvoMenu();
  const convos = bookId ? await DB.getConvos(bookId) : [];
  const menu = document.createElement('div');
  menu.className = 'ai-convo-menu lib-menu';
  menu.innerHTML = `
    ${convos.map(c => {
      const tpl = getTemplate(c.templateId);
      const active = convo && c.id === convo.id;
      return `<button class="lib-menu-item ai-convo-item" data-id="${c.id}">
        <span class="lib-menu-check">${active ? icon('check', { size: 'md' }) : ''}</span>
        <span class="ai-convo-item-text"><span class="ai-convo-item-name">${escapeHtml(c.title || tpl?.name || t('Conversación'))}</span><span class="ai-convo-item-goal">${escapeHtml(c.goal || '')}</span></span>
        <span class="ai-convo-rename" data-rename="${c.id}" title="${t('Renombrar')}">${icon('pencil', { size: 'md' })}</span>
        <span class="ai-convo-del" data-del="${c.id}" title="${t('Eliminar')}">${icon('trash', { size: 'md' })}</span>
      </button>`;
    }).join('')}
    <div class="lib-menu-sep"></div>
    <button class="lib-menu-item" data-act="new">${icon('plus', { size: 'md' })}<span>${t('Nueva conversación…')}</span></button>
    ${convo ? `<button class="lib-menu-item" data-act="export">${icon('download', { size: 'md' })}<span>${t('Exportar a Markdown…')}</span></button>` : ''}
    <button class="lib-menu-item" data-act="offline">${icon('download', { size: 'md' })}<span>${t('Preparar para sin conexión…')}</span></button>
  `;
  document.body.appendChild(menu);
  convoMenuEl = menu;
  const r = anchor.getBoundingClientRect();
  menu.style.position = 'fixed';
  menu.style.display = 'block';
  menu.style.left = Math.max(8, r.left) + 'px';
  menu.style.top = (r.bottom + 6) + 'px';
  menu.style.minWidth = Math.max(240, r.width) + 'px';

  menu.addEventListener('click', async (ev) => {
    const ren = ev.target.closest('.ai-convo-rename');
    if (ren) {
      ev.stopPropagation();
      const id = ren.dataset.rename;
      const c = convos.find(x => x.id === id);
      const cur = c?.title || getTemplate(c?.templateId)?.name || '';
      const name = (await promptBox('Nombre de la conversación:', { title: 'Renombrar conversación', value: cur }) || '').trim();
      closeConvoMenu();
      if (name) {
        await DB.updateConvo(id, { title: name });
        if (convo && convo.id === id) convo.title = name;
        renderConvoBar();
      }
      return;
    }
    const del = ev.target.closest('.ai-convo-del');
    if (del) {
      ev.stopPropagation();
      const id = del.dataset.del;
      const c = convos.find(x => x.id === id);
      if (await confirmBox(t('¿Eliminar la conversación "{name}"? Se borran su chat y su libreta.', { name: getTemplate(c?.templateId)?.name || '' }),
          { title: 'Eliminar conversación', okText: 'Eliminar', danger: true })) {
        await DB.deleteConvo(id);
        closeConvoMenu();
        const rest = await DB.getConvos(bookId);
        if (convo && convo.id === id) {
          if (rest.length) await switchConvo(rest[0].id);
          else { convo = null; template = null; notes = []; history = []; els.messages.innerHTML = ''; renderNotebook(); els.tabs.style.display = 'none'; els.convobar.style.display = 'none'; openOnboarding(); }
        } else { renderConvoBar(); }
      }
      return;
    }
    const item = ev.target.closest('.ai-convo-item');
    if (item) { closeConvoMenu(); await switchConvo(item.dataset.id); return; }
    if (ev.target.closest('[data-act="new"]')) { closeConvoMenu(); openOnboarding(); return; }
    if (ev.target.closest('[data-act="export"]')) { closeConvoMenu(); await exportConvo(); return; }
    if (ev.target.closest('[data-act="offline"]')) { closeConvoMenu(); await prepareOffline(); return; }
  });
}

let convoMenuEl = null;
function closeConvoMenu() { if (convoMenuEl) { convoMenuEl.remove(); convoMenuEl = null; } }

// ---- Atenuación de capítulos en el índice (E6.4) ---------------------------
// Puntúa cada capítulo del TOC por relevancia al objetivo y atenúa los flojos.
// Decora el #toc-list que renderiza app.js (sin tocar su código), emparejando
// por etiqueta. Resultados cacheados por libro+objetivo.

// Respuestas sin puntuaciones por conversación+objetivo. Cada intento manda el libro entero:
// con un modelo que nunca usa la herramienta no se puede pagar otro en cada apertura.
const MAX_ATTENUATION_MISSES = 2;
const attenuationMisses = new Map();

// Cambió el objetivo: fuera las marcas del anterior. Con el índice a la vista se vuelve a
// puntuar ya, porque el disparo normal es ABRIRLO y aquí no va a volver a abrirse.
function resetAttenuation() {
  attenuationDone = false;
  clearChapterAttenuation();
  if (document.getElementById('sidebar')?.classList.contains('open')) maybeAttenuate();
}

async function maybeAttenuate() {
  if (attenuationDone || !convo || !template || !segReady) return;
  if (!LLM.hasKey()) return;
  // TOC: el del EPUB si existe; si no, las etiquetas de la segmentación (PDF6: los PDFs
  // con TÍTULOs/outline también tienen capítulos que puntuar — antes el guard
  // `book.navigation` era EPUB-only y la atenuación nunca corría en PDF).
  const toc = (book?.navigation?.toc?.length ? book.navigation.toc : null)
    || (tocLabels || []).map(l => ({ label: l }));
  if (!toc.length) return;
  // La llamada tarda segundos y el lector puede cambiar de objetivo, de conversación o de
  // libro entretanto (TEC9): se fija AQUÍ para quién se puntúa. Leyendo `convo` al volver,
  // las puntuaciones del objetivo viejo se guardaban como si fueran del nuevo.
  const { id, goal } = convo;
  const missKey = `${id}|${goal}`;
  if ((attenuationMisses.get(missKey) || 0) >= MAX_ATTENUATION_MISSES) return;
  const current = () => convo?.id === id && convo.goal === goal;
  attenuationDone = true;

  try {
    const cached = await DB.getRatings(id);
    let scores = (cached && cached.goal === goal) ? cached.scores : null;
    if (!scores) {
      scores = await computeChapterRelevance(toc, annotatedText, goal);
      if (!scores) {
        // El modelo contestó sin puntuar: se puede reintentar al volver a abrir el índice.
        attenuationMisses.set(missKey, (attenuationMisses.get(missKey) || 0) + 1);
        if (current()) attenuationDone = false;
        return;
      }
      // Solo si la conversación sigue existiendo con ese objetivo: ni filas huérfanas de una
      // borrada ni pisar lo ya puntuado para un objetivo nuevo.
      if ((await DB.getConvo(id))?.goal === goal) await DB.saveRatings(id, goal, scores);
    }
    if (current()) applyChapterAttenuation(scores);
  } catch (e) {
    console.warn('Atenuación de capítulos falló:', e);
    if (current()) attenuationDone = false; // permitir reintento al volver a abrir el índice
  }
}

async function restoreChat() {
  els.messages.innerHTML = '';
  const msgs = convo ? await DB.getMessages(convo.id) : [];
  for (const m of msgs) {
    // Los pasajes que se enseñaron sin cobertura NO son palabras del modelo: se pintan,
    // pero no vuelven a su ventana de contexto (ver answerOffline).
    if (!m.offline) history.push({ role: m.role, content: m.content });
    appendBubble(m.role, m.content, m.role === 'assistant');
  }
  // Si la segmentación ya terminó (arrancó antes que este restaurado), `anchors` ya está
  // lleno y las burbujas de arriba habrán salido con sus chips. Si NO, esto no hace nada
  // y el repintado lo hará prepareBook() al terminar. Cubrir los dos órdenes evita la
  // carrera entre la carga del libro y la restauración del chat (el chip desaparecía
  // según quién llegara segundo).
  repaintCites();
  renderOfflineChip();
  scrollDown();
}

// ---- Onboarding ------------------------------------------------------------

// `opts.upgrade` = ya hay una conversación (chat libre) y el usuario le AÑADE un objetivo:
// se actualiza la conversación en sitio (conserva el chat), en vez de crear una nueva.
function openOnboarding(opts = {}) {
  const upgrade = !!opts.upgrade && !!convo;
  let overlay = document.getElementById('ai-onboarding');
  if (overlay) overlay.remove();
  overlay = document.createElement('div');
  overlay.id = 'ai-onboarding';
  overlay.className = 'ai-onboarding';
  // Abierto SOLO porque aún no había conversación (no porque el usuario pidiera una nueva):
  // si la que ya tenía llega después, este onboarding sobra (ver setBook).
  if (opts.auto) overlay.dataset.auto = '1';
  overlay.innerHTML = `
    <div class="ai-ob-card" role="dialog" aria-modal="true" aria-label="${t('Elegir objetivo de lectura')}">
      <button class="ai-ob-close" title="${t('Cerrar')}" aria-label="${t('Cerrar')}">${icon('xmark', { size: 'lg' })}</button>
      <div class="ai-ob-body"></div>
    </div>`;
  document.body.appendChild(overlay);
  const body = overlay.querySelector('.ai-ob-body');
  const card = overlay.querySelector('.ai-ob-card');
  const prevFocus = document.activeElement;   // para restaurar el foco al cerrar

  const dismiss = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    try { prevFocus?.focus?.(); } catch (e) { /* elemento ya no existe */ }
  };
  // Escape cierra; Tab queda ATRAPADO dentro de la tarjeta (diálogo modal accesible).
  const onKey = (e) => {
    if (e.key === 'Escape') { dismiss(); return; }
    if (e.key !== 'Tab') return;
    const focusables = card.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    const visible = [...focusables].filter(el => el.offsetParent !== null || el === document.activeElement);
    if (!visible.length) return;
    const first = visible[0], last = visible[visible.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) dismiss(); }); // clic fuera de la tarjeta
  overlay.querySelector('.ai-ob-close').addEventListener('click', dismiss);

  let chosenTemplate = null;

  // Una sola pregunta: elige el OBJETIVO. Las 5 plantillas por objetivo + las propias.
  // "Solo chatear" (sin objetivo) queda como atajo de baja fricción: el valor primero,
  // la estructura (libreta/repaso) como mejora opcional después. No se ofrece en upgrade
  // (ahí el usuario ya está pidiendo explícitamente un objetivo).
  const renderObjectives = () => {
    const list = objectiveTemplates();
    body.innerHTML = `
      <h2>${t('¿Qué quieres conseguir con este libro?')}</h2>
      <p class="ai-ob-sub">${t('Elige un objetivo de lectura')}${upgrade ? '' : t(', o empieza a preguntar sin más')}.</p>
      <div class="ai-ob-templates">
        ${list.map(t => `
          <button class="ai-ob-tpl" data-tpl="${t.id}">
            <span class="ai-ob-tpl-name">${t.objective || t.name}</span>
            <span class="ai-ob-tpl-ideal">${t.ideal || t.name}</span>
          </button>`).join('')}
      </div>
      ${upgrade ? '' : `<button class="ai-ob-quickchat">${icon('bubble', { size: 'md' })}<span>${t('Prefiero solo chatear con el libro')}</span></button>`}`;
    body.querySelectorAll('.ai-ob-tpl').forEach(btn =>
      btn.addEventListener('click', () => { chosenTemplate = getTemplate(btn.dataset.tpl); renderGoal(); }));
    body.querySelector('.ai-ob-quickchat')?.addEventListener('click', async () => {
      dismiss();
      await startQuickChat();
    });
  };

  const renderGoal = () => {
    body.innerHTML = `
      <button class="ai-ob-back">${icon('chevron-left', { size: 'md' })}<span>${t('Volver')}</span></button>
      <h2>${chosenTemplate.name}</h2>
      <p class="ai-ob-sub">${chosenTemplate.goalPrompt}</p>
      <textarea id="ai-ob-goal" class="ai-ob-goal" rows="3" placeholder="${t('Tu objetivo...')}"></textarea>
      <p class="ai-ob-sub">${t('Consejo: di qué quieres quedarte y qué ignorar. Ej.: «Técnicas de grafos de conocimiento y LLMs; ignora los ejemplos biomédicos».')}</p>
      <button id="ai-ob-start" class="btn btn--primary primary-btn ai-ob-start">${t('Empezar a leer con objetivo')}</button>`;
    body.querySelector('.ai-ob-back').addEventListener('click', renderObjectives);
    const goalEl = body.querySelector('#ai-ob-goal');
    if (!EpubReader.isCoarsePointer()) goalEl.focus();   // móvil: sin teclado hasta que toque
    body.querySelector('#ai-ob-start').addEventListener('click', async () => {
      const goal = goalEl.value.trim();
      // T5 (placer) no exige objetivo; el resto sí (es el ancla de la relevancia y la libreta).
      if (!goal && chosenTemplate.id !== INMERSIVA_ID) { goalEl.focus(); return; }
      const finalTemplate = chosenTemplate;
      template = finalTemplate;
      if (upgrade && convo) {
        // Añadir objetivo a la conversación existente SIN perder el chat: actualiza en sitio.
        if (convo.id !== 'tmp' && bookId) {
          convo = (await DB.updateConvo(convo.id, { templateId: finalTemplate.id, goal })) || convo;
        } else { convo.templateId = finalTemplate.id; convo.goal = goal; }
        notes = convo ? await DB.getNotes(convo.id) : [];
        resetAttenuation();
        dismiss();
        renderConvoBar(); renderNotebook(); refreshStatus();   // el historial se conserva
      } else {
        convo = bookId
          ? await DB.createConvo(bookId, finalTemplate.id, goal)
          : { id: 'tmp', bookId: null, templateId: finalTemplate.id, goal };
        history = []; notes = []; resetAttenuation();
        dismiss();
        await activateConvo();
      }
      setOpen(true);
    });
  };

  renderObjectives();
}

// Chat libre (sin objetivo/plantilla): la vía de mínima fricción para empezar a preguntar.
// La conversación se crea con templateId null; la libreta queda vacía y el agente responde
// como asistente general. Tras la primera respuesta se ofrece "subir" a un objetivo.
async function startQuickChat() {
  template = null;
  convo = bookId
    ? await DB.createConvo(bookId, null, '')
    : { id: 'tmp', bookId: null, templateId: null, goal: '' };
  history = []; notes = []; resetAttenuation();
  await activateConvo();
  setOpen(true);
}

// ---- Dictado ---------------------------------------------------------------

let mic = null;

function initMic() {
  mic = attachMic({
    input: els.input,
    btn: els.mic,
    // Sesgar la transcripción con el libro y el capítulo: es justo donde caen los nombres
    // propios y los tecnicismos que si no se transcriben de oído (y sale gratis).
    getPrompt: () => [bookTitle, EpubReader.getCurrentChapterLabel?.() || ''].filter(Boolean).join('. '),
    onError: (msg) => setStatus(msg),
  });
  updateMicVisibility();
  // El motor BYOK se activa poniendo el modelo de transcripción en Ajustes: si el usuario
  // acaba de hacerlo, el botón tiene que aparecer sin recargar.
  window.addEventListener('appsettings:agent-saved', updateMicVisibility);
}

function updateMicVisibility() {
  if (els.mic) els.mic.style.display = micAvailable() ? '' : 'none';
}

// ---- Chat ------------------------------------------------------------------

async function send() {
  if (busy) return;
  // Parar ANTES de leer el textarea: con el motor del proveedor la transcripción llega al
  // soltar el botón, así que enviar mientras dictas mandaría el mensaje sin el último tramo.
  await mic?.stop();
  const q = els.input.value.trim();
  if (!q && !pendingImages.length) return;
  if (!convo) { setStatus('Elige un objetivo de lectura primero.'); openOnboarding(); return; }
  if (!(await needKey())) return;
  window.brTrackOnce?.('first_msg', 'Agent first message', { source: LLM.isDemo() ? 'demo' : 'byok' });

  // VISIÓN · si hay una captura de página adjunta (botón "Ver"), este turno va con imagen al
  // modelo de visión, con el texto del usuario como petición.
  if (pendingImages.length) {
    const images = pendingImages;
    els.input.value = ''; fitInput();
    clearImageRef();
    clearRef();
    await deliverVision(q, images);
    return;
  }

  if (!annotatedText) { setStatus('El libro aún no está listo.'); return; }

  // Si hay un pasaje adjunto (referencia del lector), se incluye en el mensaje.
  const ref = pendingRef;
  const aug = ref ? t('Sobre este fragmento del libro:\n«{ref}»\n\n{q}', { ref, q }) : q;

  els.input.value = ''; fitInput();
  clearRef();
  // `ref` también guía el retrieval: localiza el pasaje del fragmento en el índice para
  // que entre ANCLADO en el extracto (sin esto, "¿qué significa esto?" no lo recuperaba).
  await deliver(aug, q, { showUser: true, ref });
}

// Solo para tests: un repintado de la libreta como los que llegan solos (extractor,
// HQ&A, cambio de capítulo). Es lo que borraba los borradores.
export function __renderNotebookForTest() { renderNotebook(); }
export function __ensureIndexForTest() { ensureIndex(); }

// Solo para tests (inspección visual): adjunta zonas ya recortadas sin gestos.
export function __setZonesForTest(zones) {
  pendingImages = zones;
  renderZones();
}

// Solo para tests: el turno de visión sin pasar por el recorte interactivo (que necesita
// gestos reales). Lo que se quiere fijar es el MENSAJE que sale hacia el proveedor.
export function __deliverVisionForTest(text, images) {
  convo = convo || { id: 'test', goal: 'probar' };
  return deliverVision(text, images);
}

// ---- Sheet móvil: dos alturas -------------------------------------------------------
//
// El panel en móvil es un bottom sheet que solo tenía UN estado: 92dvh, o sea tapando la
// página. Preguntar por una figura y perder de vista la figura es el caso que más se repite.
// Ahora hay dos alturas y el tirador alterna entre ellas.
//
// Se ENCAJA en una de las dos al soltar (no altura libre): en un móvil, una altura arbitraria
// te deja siempre en un tamaño incómodo, y además así el estado es uno de dos y se puede
// recordar entre sesiones.
// Las alturas y el estado viven en ai/sheet-height.js: la repone el ARRANQUE, que ya no
// carga este módulo (ver app.js). Aquí queda el tirador, que sí es cosa del panel.
function isSheet() { return window.matchMedia('(max-width: 767px)').matches; }

function initSheetSnap() {
  const grab = document.getElementById('ai-sheet-grab');
  if (!grab) return;
  restoreSheetSnap();

  let startY = 0, startPct = 0, moved = false;
  const pctFor = (clientY) => {
    // Arrastrar hacia ARRIBA agranda: el delta va con signo invertido respecto a la Y.
    const delta = (startY - clientY) / window.innerHeight * 100;
    return Math.min(96, Math.max(30, startPct + delta));
  };
  const onMove = (e) => {
    moved = moved || Math.abs(e.clientY - startY) > 6;
    applySheetSnap(pctFor(e.clientY));
  };
  const end = (e) => {
    grab.removeEventListener('pointermove', onMove);
    grab.removeEventListener('pointerup', end);
    grab.removeEventListener('pointercancel', end);
    try { grab.releasePointerCapture(e.pointerId); } catch { /* ya liberado */ }
    document.body.classList.remove('sheet-dragging');
    // Un toque sin arrastre ALTERNA; un arrastre encaja en la altura más cercana.
    const target = moved ? pctFor(e.clientY) : (getSheetSnap() === SHEET_SNAPS[0] ? SHEET_SNAPS[1] : SHEET_SNAPS[0]);
    const nearest = moved
      ? SHEET_SNAPS.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a))
      : target;
    applySheetSnap(nearest);
    Storage.set(SHEET_KEY, nearest);
  };
  grab.addEventListener('pointerdown', (e) => {
    if (!isSheet()) return;
    e.preventDefault();
    startY = e.clientY; startPct = getSheetSnap(); moved = false;
    try { grab.setPointerCapture(e.pointerId); } catch { /* sin captura: sigue funcionando */ }
    document.body.classList.add('sheet-dragging');
    grab.addEventListener('pointermove', onMove);
    grab.addEventListener('pointerup', end);
    grab.addEventListener('pointercancel', end);
  });
}

// ---- Teclado virtual: mantener el composer a la vista ---------------------------------
//
// El panel es `position: fixed`. En iOS (y en Android con `resizes-content` desactivado) abrir
// el teclado NO encoge el viewport de layout: la hoja seguía midiendo lo mismo y su parte de
// abajo —el composer— quedaba tapada por el teclado, así que escribías sin ver el texto.
// visualViewport sí refleja el área realmente visible; publicamos su diferencia como
// `--kb-inset` y el CSS apoya la hoja encima del teclado.
function initKeyboardInset() {
  const vv = window.visualViewport;
  if (!vv) return;                       // sin API: se queda como estaba (inset 0)

  let raf = 0;
  function apply() {
    raf = 0;
    // Hueco entre el fondo del viewport visible y el del layout = teclado (o barra de
    // accesorios). Se redondea hacia abajo: sobrar 1px deja una rendija del lector visible.
    const inset = Math.max(0, Math.floor(window.innerHeight - vv.height - vv.offsetTop));
    document.documentElement.style.setProperty('--kb-inset', inset + 'px');
    // Umbral: los cambios pequeños son la barra de URL al hacer scroll, no el teclado.
    document.body.classList.toggle('kb-open', inset > 120);
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(apply); }

  vv.addEventListener('resize', schedule);
  vv.addEventListener('scroll', schedule);
  // Al enfocar el composer, el último mensaje debe seguir siendo el visible: el teclado se
  // come el alto DESPUÉS del focus, así que reajustamos cuando ya ha aparecido.
  els.input.addEventListener('focus', () => { schedule(); setTimeout(() => { apply(); scrollDown(); }, 300); });
  apply();
}

// VISIÓN · alcance "página entera": ADJUNTA la captura de la página actual al composer (no
// envía). Así el usuario escribe/personaliza su pregunta y, al enviar, ese turno va con imagen
// al modelo de visión (ADR-018). Se llama desde el botón "Toda la página" del overlay, que
// solo se abre tras pasar `visionReady()` — por eso aquí no se repiten esas puertas.
async function explainView() {
  // Volver al chat es lo PRIMERO, antes de cualquier return. A esta función se llega desde el
  // overlay, y pickZone() cerró el panel para no tapar la página; si se sale por un camino de
  // error sin reabrirlo, el usuario se queda sin overlay, sin panel y con el aviso escrito
  // dentro de un panel que no ve — o sea, "Toda la página" no haría nada visible. Es el mismo
  // orden que ya seguía `onPick` para el recorte.
  setOpen(true); showView('chat');
  if (busy) return;
  const page = PdfReader.getCurrentPage();
  const dataUrl = PdfReader.capturePageImage(1024);
  if (!dataUrl) { setStatus('Espera a que la página termine de renderizarse.'); return; }
  pendingImages = [{ dataUrl, page, rect: null, label: t('Página {n}', { n: page }) }];
  renderZones();
  focusInput();
  setStatus('Imagen de la página adjunta — escribe tu pregunta y pulsa Enviar.');
}

// VISIÓN · punto de entrada único. Abre el overlay: arrastrar recorta una zona y el botón
// "Toda la página" adjunta la página entera. Los dos alcances acaban en el mismo sitio (el
// composer), que es justo por lo que no merecían dos botones separados.
async function pickZone() {
  if (busy) return;
  if (!(await visionReady())) return;
  // El panel se aparta mientras se marca: en móvil ocupa media pantalla y taparía justo la
  // figura que se quiere recortar.
  setOpen(false);
  const ok = RegionSelect.start({
    onPick: ({ page, rect }) => {
      setOpen(true); showView('chat');
      const dataUrl = PdfReader.captureRegionImage(page, rect, 1024);
      if (!dataUrl) { setStatus('Esa zona es demasiado pequeña; marca un área mayor.'); return; }
      if (pendingImages.length >= MAX_ZONES) {
        setStatus(t('Máximo {n} zonas por pregunta.', { n: MAX_ZONES }));
        return;
      }
      // Una captura de página entera y unos recortes no se mezclan: la página ya contiene
      // las zonas, y mandar ambas cosas duplica tokens para decir lo mismo.
      pendingImages = pendingImages.filter((z) => z.rect);
      pendingImages.push({ dataUrl, page, rect, label: t('Zona {i} · p. {n}', { i: pendingImages.length + 1, n: page }) });
      renderZones();
      // Que la zona recortada siga a la vista por encima del sheet: si el panel la tapa, el
      // usuario acaba preguntando por algo que ya no ve.
      PdfReader.revealRegion(page, rect, sheetReservedPx());
      focusInput();
      setStatus(pendingImages.length > 1
        ? 'Zonas adjuntas — pregunta por la relación entre ellas y pulsa Enviar.'
        : 'Zona adjunta — escribe tu pregunta y pulsa Enviar.');
    },
    onCancel: () => { setOpen(true); showView('chat'); },
    onWholePage: () => { explainView(); },
  });
  if (!ok) { setOpen(true); setStatus('Disponible al leer un PDF.'); }
}

// Puertas comunes de las acciones de visión (key, conversación, modelo con visión, formato).
async function visionReady() {
  if (bookFormat !== 'pdf' || !PdfReader.isLoaded()) { setStatus('Disponible al leer un PDF.'); return false; }
  if (!convo) { setStatus('Elige un objetivo de lectura primero.'); openOnboarding(); return false; }
  if (!(await needKey())) return false;
  if (!LLM.hasVision()) {
    setStatus('Configura un modelo con visión en Ajustes para explicar figuras.');
    AppSettings.open('agent');
    return false;
  }
  return true;
}

// Acciones sobre lo capturado, hermanas de las de la barra de selección: marcar una zona y
// tener que redactar la pregunta es la misma barrera que seleccionar texto y quedarte ante un
// campo vacío. "Define los símbolos" no existe para texto porque solo tiene sentido mirando
// una fórmula o un diagrama, que es justo lo que se recorta.
const VISION_ACTIONS = {
  explain: {
    label: () => t('Explícame'), ico: 'bubble',
    ask: () => t('Explícame qué es esto y qué está pasando aquí.'),
    mode: `Explica lo que se ve con claridad: primero QUÉ es (figura, ecuación, tabla, esquema) y
qué representa, y después cómo funciona, siguiendo el flujo o los términos como los lee un humano.
Nada de describir la estética; el lector ya la ve. 150 palabras como mucho.`,
  },
  symbols: {
    label: () => t('Define los símbolos'), ico: 'chart',
    ask: () => t('Define cada símbolo y término que aparece aquí.'),
    mode: `LISTA cada símbolo, variable, término o bloque etiquetado que aparezca, uno por línea, con
su significado y su papel en el conjunto ("Q (matriz de consultas): …; papel: …"). Solo los que se
VEAN de verdad; si algo no se lee bien, dilo en vez de adivinarlo. Sin párrafos de introducción.`,
  },
  why: {
    label: () => t('Por qué importa'), ico: 'target',
    ask: () => t('¿Por qué es importante esto para mi objetivo de lectura?'),
    mode: `Responde en relación al OBJETIVO DE LECTURA del usuario (está arriba), nombrándolo. Di qué
se desbloquea si entiende esto. Si para su objetivo es secundario, dilo claramente. 120 palabras.`,
  },
};

async function visionAction(kind) {
  const act = VISION_ACTIONS[kind];
  if (!act || busy || !pendingImages.length) return;
  const images = pendingImages;
  els.input.value = ''; fitInput();
  clearImageRef();
  clearRef();
  await deliverVision(act.ask(), images, act.mode);
}

// Miniaturas de lo adjunto. Se ven ANTES de enviar a propósito: el usuario comprueba que el
// recorte es el que quería en vez de descubrirlo por una respuesta que habla de otra cosa.
function renderZones() {
  const host = els.zones;
  if (!host) return;
  const zones = pendingImages.filter((z) => z.rect);
  const page = pendingImages.find((z) => !z.rect);
  // Página entera: el chip de siempre. Recortes: miniaturas.
  if (els.imgref) {
    els.imgref.style.display = page ? 'flex' : 'none';
    if (page) els.imgrefText.textContent = page.label;
  }
  if (!zones.length) { host.style.display = 'none'; host.innerHTML = ''; return; }
  host.style.display = 'flex';
  host.innerHTML = zones.map((z, i) => `
    <div class="ai-zone" data-i="${i}" title="${escapeHtml(z.label)}">
      <img src="${z.dataUrl}" alt="${escapeHtml(z.label)}">
      <span class="ai-zone-label">${t('Zona {i}', { i: i + 1 })}</span>
      <button class="ai-zone-x" title="${t('Quitar zona')}" aria-label="${t('Quitar zona')}">${icon('xmark', { size: 'sm' })}</button>
    </div>`).join('') +
    (zones.length < MAX_ZONES
      ? `<button class="ai-zone-add" id="ai-zone-add">${icon('plus', { size: 'sm' })}${t('Otra zona')}</button>`
      : '');
  // Fila de acciones: el equivalente para imagen de las acciones rápidas del subrayado.
  const acts = document.createElement('div');
  acts.className = 'ai-zone-acts';
  acts.innerHTML = Object.entries(VISION_ACTIONS)
    .map(([k, a]) => `<button class="sel-act" data-va="${k}">${icon(a.ico, { size: 'md' })}${a.label()}</button>`).join('');
  host.appendChild(acts);
  acts.addEventListener('click', (e) => {
    const b = e.target.closest('[data-va]');
    if (b) visionAction(b.dataset.va);
  });
  host.querySelector('#ai-zone-add')?.addEventListener('click', () => pickZone());
  host.querySelectorAll('.ai-zone-x').forEach((btn, i) => btn.addEventListener('click', () => {
    pendingImages = pendingImages.filter((z) => z !== zones[i]);
    // Las etiquetas son ordinales ("Zona 2"): tras quitar una hay que renumerar, o el modelo
    // recibe una "Zona 3" sin Zona 2 y se pone a razonar sobre la que falta.
    relabelZones();
    renderZones();
  }));
}

function relabelZones() {
  let i = 0;
  for (const z of pendingImages) {
    if (z.rect) z.label = t('Zona {i} · p. {n}', { i: ++i, n: z.page });
  }
}

function clearImageRef() {
  pendingImages = [];
  if (els.imgref) els.imgref.style.display = 'none';
  if (els.zones) { els.zones.style.display = 'none'; els.zones.innerHTML = ''; }
}

// Texto ya extraído de una página (para dar contexto textual al turno de visión).
function pageText(page) {
  const out = [];
  for (const line of (annotatedText || '').split('\n')) {
    const m = /^\[\[(a\d+)\]\]\s*(.*)$/.exec(line);
    if (m && anchors.get(m[1])?.page === page) out.push(m[2]);
  }
  return out.join(' ').slice(0, 4000);
}

async function deliverVision(userText, images, systemExtra = '') {
  const list = Array.isArray(images) ? images : [images];
  if (busy || !list.length) return;
  const mySeq = bookSeq;   // guard: no persistir si el usuario cambia de libro mid-turno
  const zoned = list.every((z) => z.rect);
  const page = list[0].page;

  const instruction = userText || (zoned
    ? (list.length > 1
      ? t('Explícame estas zonas y cómo se relacionan entre sí.')
      : t('Explícame esta zona de la página.'))
    : t('Explícame el contenido de esta página, en especial las figuras, diagramas o tablas que aparezcan.'));
  const userLabel = `${list.map((z) => z.label).join(' + ')} · ${instruction}`;

  appendBubble('user', userLabel, false);
  history.push({ role: 'user', content: userLabel });
  if (convo) DB.addMessage(convo.id, 'user', userLabel);

  const bubble = appendBubble('assistant', '', false);
  const textNode = bubble.querySelector('.ai-bubble-text');
  textNode.innerHTML = `<span class="ai-typing">${t('mirando la página…')}</span>`;
  busy = true; els.send.disabled = true; abortCtrl = new AbortController();
  agentUnread = false; applyAgentBadge();

  try {
    const goalLine = convo?.goal ? `OBJETIVO DE LECTURA: ${convo.goal}\n\n` : '';
    // El texto de TODAS las páginas implicadas (dos zonas pueden venir de páginas distintas).
    const pages = [...new Set(list.map((z) => z.page))];
    const ctxText = pages.map((n) => pageText(n)).filter(Boolean).join('\n\n');
    const textBlock = ctxText
      ? `TEXTO EXTRAÍDO DE ${pages.length > 1 ? `LAS PÁGINAS ${pages.join(', ')}` : `LA PÁGINA ${page}`} (para contexto):\n${ctxText}\n\n`
      : '';
    const what = zoned
      ? (list.length > 1
        ? `${list.length} RECORTES que el usuario ha marcado en el libro "${bookTitle}"`
        : `un RECORTE que el usuario ha marcado en el libro "${bookTitle}"`)
      : `la IMAGEN de la PÁGINA ${page} del libro "${bookTitle}"`;
    const zonedRules = zoned
      ? `\nEl usuario ha recortado él mismo esa zona: es EXACTAMENTE lo que quiere entender, así que no
te vayas al resto de la página. Si se te da más de una zona, están etiquetadas antes de cada imagen:
úsalas por su nombre ("Zona 1") y explica CÓMO SE RELACIONAN, que es lo que se pregunta al marcar dos.`
      : '';
    const messages = [
      { role: 'system', content:
`Eres un tutor de lectura. Te doy ${what} y el texto extraído de su página. Explica su contenido —sobre
todo las figuras, diagramas o tablas— con claridad y en el idioma del usuario, conectándolo con su
objetivo de lectura. Describe lo que REALMENTE se ve en la imagen; no inventes ni cambies el número de
página.${zonedRules}${systemExtra ? `\n\n${systemExtra}` : ''}` },
      // Cada imagen va PRECEDIDA de su etiqueta: sin ella el modelo funde las dos zonas en una
      // respuesta promedio y no puede referirse a ninguna por su nombre.
      { role: 'user', content: [
        { type: 'text', text: `${goalLine}${textBlock}PETICIÓN: ${instruction}` },
        ...list.flatMap((z) => [
          { type: 'text', text: `${z.label}:` },
          { type: 'image_url', image_url: { url: z.dataUrl } },
        ]),
      ] },
    ];

    const raw = await LLM.chatVision({ messages, signal: abortCtrl.signal, maxTokens: 2048 });
    if (mySeq !== bookSeq) return;   // cambió de libro → no persistir en el convo equivocado
    const finalText = raw || t('(sin respuesta del modelo de visión)');
    textNode.innerHTML = renderWithCitations(finalText, anchors);
    hydrateDiagrams(textNode);   // mismo frame: el diagrama no vuelve un instante a su código
    addMessageActions(bubble, finalText, instruction, { autoRun: false });
    history.push({ role: 'assistant', content: finalText });
    if (convo) DB.addMessage(convo.id, 'assistant', finalText);
  } catch (e) {
    if (e.name === 'AbortError') textNode.textContent += t(' [cancelado]');
    else {
      console.error(e);
      // Los errores de configuración del agente (key, cupo, proveedor) son los que
      // el usuario puede arreglar él mismo: el aviso lleva a la guía que lo resuelve.
      const fixable = [t('Falta la API key.'), t('API key inválida (401).'), t('Límite de uso alcanzado (429). Reintenta en un momento.'), t('la API key es inválida o falta.')]
        .some((m) => e.message.startsWith(m));
      const more = fixable ? ` <a class="ai-error-help" href="${helpUrl('guias/set-up-ai-key/')}" ${helpAttrs}>${t('Cómo se configura (ayuda)')}</a>` : '';
      textNode.innerHTML = `<span class="ai-error">${escapeHtml(e.message)}${more}</span>`;
    }
  } finally {
    busy = false; els.send.disabled = false; abortCtrl = null; scrollDown();
    if (!isOpen()) agentUnread = true;
    applyAgentBadge();
  }
}

// IA5 · Índice de pasajes (BM25) del libro para retrieval por pregunta. Se construye
// una vez por libro (barato) sobre las anclas ya segmentadas; se reconstruye al cambiar.
function ensureIndex() {
  const key = bookId || bookTitle || 'mem';
  if (!Retrieval.hasIndex(key)) {
    // tocLabels es clave: sin él, los subtítulos (H2/H3) romperían la atribución de
    // capítulo de cada pasaje (ver parsePassages). Se calcula al segmentar (TOC/outline).
    Retrieval.buildIndex(key, Retrieval.parsePassages(annotatedText, anchors, tocLabels));
  }
}

// IA5 · Contexto por PREGUNTA a nivel de pasaje. Prioridad de relleno hasta el
// presupuesto: (1) capítulos que la pregunta NOMBRA explícitamente (router — intención
// directa, p. ej. "flashcards del capítulo 9"), (2) los mejores pasajes BM25 de TODO el
// libro, (3) el capítulo donde está el lector. Luego se reordena en orden de lectura
// para que el modelo lo lea coherente. Devuelve también las etiquetas del TOC (mapa del
// libro) para el system prompt.
// `expansion` (IA7, opcional) = { terms, hypothetical } de la reescritura HyDE-lite. Si
// viene, el paso BM25 busca sobre la pregunta CRUDA ∪ la expansión (unión, no sustitución):
// suma recall conceptual sin perder la precisión léxica. El router y el capítulo actual
// siguen sobre la pregunta cruda.
function buildContext(question, expansion = null, ref = null) {
  ensureIndex();
  const routed = Retrieval.matchChapters(question, tocLabels);     // capítulos nombrados
  // ADR-007 · Presupuesto adaptativo: turnos normales van lean (60k, baratos); si el
  // usuario NOMBRA un capítulo (intención de leerlo entero) se amplía el margen para que
  // quepa completo, sin encarecer cada pregunta.
  const budget = routed.length ? CTX_BUDGET_CHAPTER : CTX_BUDGET;
  const chosen = new Map();     // id -> pasaje (dedup, preserva)
  let used = 0;
  const tryAdd = (p) => {
    if (!p || chosen.has(p.id)) return;
    const t = estimateTokens(p.text) + 4;
    if (used + t > budget) return;
    chosen.set(p.id, p); used += t;
  };
  // (0) Fragmento adjunto (botón "Preguntar al agente" sobre una selección): es texto
  // LITERAL del libro, así que BM25 con el propio fragmento localiza su(s) pasaje(s)
  // anclado(s) con casi total certeza — y con sus vecinos son el contexto más relevante
  // posible. Entran PRIMERO. Sin esto, una pregunta deíctica ("¿qué significa esto?")
  // recuperaba pasajes al azar, el fragmento no estaba en el EXTRACTO y el modelo —que
  // tiene orden de responder solo desde el extracto— decía que no podía ver el contexto.
  let refHits = [];
  if (ref) {
    refHits = Retrieval.search(ref.slice(0, 600), 8);
    for (const p of Retrieval.withNeighbors(refHits, 1)) tryAdd(p);
  }
  for (const ch of routed) {                                      // (1) capítulos nombrados
    for (const p of Retrieval.passagesByChapter(ch)) tryAdd(p);
    // (1b) además, BM25 por el TÍTULO del capítulo: recupera su contenido por tema aunque
    // la atribución por etiqueta fallara ("capítulo 9" no tiene palabras de contenido).
    const core = Retrieval.chapterCore(ch);
    if (core) for (const p of Retrieval.search(core, 40)) tryAdd(p);
  }
  const bm25 = Retrieval.search(question, 60);
  // (2) BM25 de todo el libro, con sentence-window: cada acierto arrastra sus vecinos
  // inmediatos (mismo capítulo) para dar coherencia. Ver DECISIONS.md · ADR-011.
  // IA7 · Unión con la búsqueda por la expansión HyDE-lite: los aciertos de la pregunta
  // cruda van PRIMERO (prioridad léxica) y luego se suman los conceptuales (dedup en tryAdd).
  let hits = bm25;
  const expQuery = QueryExpand.expansionQuery(expansion);
  if (expQuery) {
    const seen = new Set(bm25.map(p => p.id));
    const extra = Retrieval.search(expQuery, 60).filter(p => !seen.has(p.id));
    hits = bm25.concat(extra);
  }
  for (const p of Retrieval.withNeighbors(hits, 1)) tryAdd(p);
  const cur = EpubReader.getCurrentChapterLabel?.() || '';         // (3) capítulo del lector
  for (const p of Retrieval.passagesByChapter(cur)) tryAdd(p);

  const picked = [...chosen.values()];
  // Fallback de seguridad: si no se pudo parsear/indexar (libro atípico), usar el
  // anotado recortado, como hacía IA1 — cero regresión.
  if (!picked.length) {
    return { text: annotatedText.slice(0, budget * 4), tocLabels, passages: 0, chapters: [], routed, bm25Count: 0, refCount: refHits.length, picked: [] };
  }
  const chapters = [...new Set(picked.map(p => p.chapter).filter(Boolean))];
  // routed = capítulos nombrados; bm25Count = fuerza del match léxico de la pregunta CRUDA;
  // unionCount = la del crudo ∪ expansión IA7 — es la que alimenta el gate del retrieval
  // agéntico (F3 de IA7, 2026-09-22): si la expansión ya recuperó de sobra, el turno no
  // necesita la ronda agéntica ni su coste. Antes el gate miraba SOLO el crudo (decisión
  // deliberada en su día) y en cross-lingüe —crudo 0/5, expansión 4/5— la ronda agéntica
  // saltaba siempre aunque el contexto ya fuera bueno. refCount = fragmento adjunto.
  // `expanded` es solo observabilidad.
  return { text: formatPassages(picked), tocLabels, passages: picked.length, chapters, routed, bm25Count: bm25.length, unionCount: hits.length, refCount: refHits.length, picked, expanded: !!expQuery };
}

// Ensambla una lista de pasajes en texto para el prompt: cabecera `## capítulo` + `[[aN]]`
// por pasaje, en orden de lectura (para que el modelo lo lea coherente).
function formatPassages(list) {
  const out = [];
  let curCh = null;
  for (const p of [...list].sort((a, b) => Retrieval.anchorNum(a.id) - Retrieval.anchorNum(b.id))) {
    if (p.chapter && p.chapter !== curCh) { out.push(`\n## ${p.chapter}`); curCh = p.chapter; }
    out.push(`[[${p.id}]] ${p.text}`);
  }
  return out.join('\n').trim();
}

// ---- IA5 Fase 1b · Retrieval agéntico (herramientas) -----------------------
// Ver DECISIONS.md · ADR-009. Solo se activa en turnos con retrieval DÉBIL (sin capítulo
// nombrado y pocos aciertos BM25): el agente busca más contexto con estas herramientas y
// luego se streamea la respuesta con el contexto aumentado. Los turnos normales van
// directos a streaming (sin coste ni latencia extra).
const AGENTIC_MIN_HITS = 6;    // menos aciertos BM25 (y sin capítulo nombrado) → débil
const AGENTIC_MAX_ROUNDS = 3;

const RETRIEVAL_TOOLS = [
  { type: 'function', function: {
    name: 'search_book',
    description: 'Busca en TODO el libro y devuelve los pasajes más relevantes (con sus anclas [[aN]]) para una consulta por tema o palabras clave.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'Tema o palabras clave a buscar.' } }, required: ['query'] },
  } },
  { type: 'function', function: {
    name: 'read_chapter',
    description: 'Devuelve los pasajes de un capítulo concreto (por número o por título del índice).',
    parameters: { type: 'object', properties: { chapter: { type: 'string', description: 'Número ("9") o título del capítulo tal como aparece en el índice.' } }, required: ['chapter'] },
  } },
];

// Herramienta de ALCANCE GLOBAL: el modelo la llama cuando la pregunta es sobre el
// LIBRO EN CONJUNTO (su tesis, lo más importante, un resumen, cómo se estructura) y
// los pasajes recuperados por relevancia son una muestra sesgada/insuficiente para
// responderla. No trae pasajes: señala que hace falta una síntesis del libro entero;
// el sistema la aporta (de caché, o pidiendo permiso al usuario para generarla).
const SUMMARY_TOOL = { type: 'function', function: {
  name: 'consult_book_summary',
  description: 'Úsala SOLO cuando la pregunta es sobre el libro EN SU CONJUNTO (idea principal, tesis, "lo más importante", resumen, estructura general) y los pasajes recuperados no bastan para responder con visión global. NO la uses para preguntas sobre un pasaje, tema o capítulo concreto.',
  parameters: { type: 'object', properties: {}, required: [] },
} };

// Recorta una lista de pasajes a un tope de tokens (para el texto devuelto al modelo).
function capPassages(list, maxTokens) {
  const out = []; let used = 0;
  for (const p of list) { const t = estimateTokens(p.text) + 4; if (used + t > maxTokens) break; out.push(p); used += t; }
  return out;
}

// Ejecutor de las herramientas: corre el retrieval local y acumula los pasajes hallados en
// `extra` (para fusionarlos luego al contexto final). Devuelve texto citable al modelo.
function makeRetrievalExecutor(extra, tocLabels) {
  return async (name, args) => {
    if (name === 'search_book') {
      const hits = Retrieval.search(String(args?.query || ''), 12);
      for (const p of hits) extra.set(p.id, p);
      return hits.length ? formatPassages(hits) : 'Sin resultados para esa consulta.';
    }
    if (name === 'read_chapter') {
      const ref = String(args?.chapter || '').trim();
      const labels = Retrieval.matchChapters('capítulo ' + ref + ' ' + ref, tocLabels);
      const ps = [];
      for (const l of labels) for (const p of Retrieval.passagesByChapter(l)) ps.push(p);
      const capped = capPassages(ps, CTX_BUDGET_CHAPTER);
      for (const p of capped) extra.set(p.id, p);
      if (!capped.length) return `No encontré el capítulo "${ref}" en el índice.`;
      return formatPassages(capPassages(capped, 6000));   // al modelo, una muestra acotada
    }
    return 'Herramienta desconocida.';
  };
}

// Fase de recolección: deja que el agente pida más contexto y fusiona lo hallado con el
// contexto inicial (dentro del techo de capítulo). Degrada con gracia si algo falla.
async function agenticGather(question, ctx, signal) {
  const extra = new Map();
  let wantsSummary = false;
  const retrieve = makeRetrievalExecutor(extra, ctx.tocLabels);
  // El modelo puede pedir la síntesis del libro entero (consult_book_summary): aquí
  // solo lo APUNTAMOS y le decimos que ya está —el sistema la resuelve fuera del bucle
  // (caché o permiso del usuario)—, para no gastar tokens generándola sin autorización.
  const execute = async (name, args) => {
    if (name === 'consult_book_summary') { wantsSummary = true; return t('De acuerdo. El sistema aportará la síntesis del libro completo; responde "LISTO".'); }
    return retrieve(name, args);
  };
  const messages = [
    { role: 'system', content:
`Antes de responder, REÚNE el contexto necesario del libro con las herramientas. El extracto inicial
de abajo puede ser insuficiente. Llama a search_book (por tema) o read_chapter (por número/título del
índice) las veces que haga falta. Si la pregunta es sobre el LIBRO EN SU CONJUNTO y los pasajes no
bastan, llama a consult_book_summary. Cuando tengas material suficiente, responde solo "LISTO". NO
respondas aún a la pregunta.
MAPA DEL LIBRO (índice de capítulos):
${ctx.tocLabels.map(t => '- ' + t).join('\n')}` },
    { role: 'user', content: 'EXTRACTO INICIAL:\n\n' + ctx.text },
    { role: 'user', content: 'PREGUNTA DEL USUARIO: ' + question },
  ];
  try {
    await LLM.chatToolsLoop({ messages, tools: [...RETRIEVAL_TOOLS, SUMMARY_TOOL], execute, maxRounds: AGENTIC_MAX_ROUNDS, signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    console.warn('Recolección agéntica falló; sigo con el contexto inicial:', e);
    return { ...ctx, wantsSummary };
  }
  if (!extra.size) return { ...ctx, wantsSummary };
  const merged = new Map(ctx.picked.map(p => [p.id, p]));
  for (const [id, p] of extra) merged.set(id, p);
  const final = capPassages(
    [...merged.values()].sort((a, b) => Retrieval.anchorNum(a.id) - Retrieval.anchorNum(b.id)),
    CTX_BUDGET_CHAPTER,
  );
  return { ...ctx, picked: final, text: formatPassages(final), passages: final.length, wantsSummary };
}

// Contexto para generar/consultar el resumen (mismo shape que openSummary).
function bookSummaryContext() {
  return {
    bookId, bookTitle, goal: convo?.goal || '', tocLabels,
    currentChapter: EpubReader.getCurrentChapterLabel?.() || '',
    ensureIndex, anchors, onCite: navigateCite,
  };
}

// El agente pidió alcance de LIBRO ENTERO (consult_book_summary). Lo resuelve así:
//   caché de resumen → úsala (sin preguntar);
//   si no hay → pide PERMISO (coste LLM). Si acepta, lo genera; si no, cae a un
//   "skim transversal" (round-robin por capítulo, coste 0) para que al menos hable
//   del conjunto en vez de disculparse por tener solo unos extractos sueltos.
// Devuelve { summaryMd, ctx } (ctx puede venir aumentado con el skim).
async function resolveBookScope(ctx, textNode) {
  const cached = Jobs.cached(bookId, 'summary');
  if (cached) return { summaryMd: cached.result, ctx };

  const ok = await confirmBox(
    t('Para responder bien sobre el libro entero necesito una síntesis del libro completo, y aún no está generada. Generarla tiene un coste (varias llamadas al modelo). ¿La genero?'),
    { title: t('Resumen del libro'), okText: t('Generar resumen'), cancelText: t('Responder con lo que tengo') });
  if (ok) {
    if (textNode) textNode.innerHTML = `<span class="ai-typing">${t('generando el resumen del libro…')}</span>`;
    try {
      const md = await Summary.ensureBookSummary(bookSummaryContext());
      if (md) return { summaryMd: md, ctx };
    } catch (e) {
      console.warn('No se pudo generar el resumen para el agente:', e);
    }
  }
  // Declina (o falla la generación) → skim transversal del libro, sin coste extra.
  const skim = Summary.bookScopePassages(ensureIndex, CTX_BUDGET);
  if (skim.length) {
    const merged = new Map(ctx.picked.map(p => [p.id, p]));
    for (const p of skim) if (!merged.has(p.id)) merged.set(p.id, p);
    const final = capPassages(
      [...merged.values()].sort((a, b) => Retrieval.anchorNum(a.id) - Retrieval.anchorNum(b.id)),
      CTX_BUDGET_CHAPTER,
    );
    ctx = { ...ctx, picked: final, text: formatPassages(final), passages: final.length, transversal: true };
  }
  return { summaryMd: null, ctx };
}

// ---- IA2 · Repaso al terminar capítulo ("Pepito Grillo") -------------------
// Ver DECISIONS.md · ADR-013. Al ENTRAR en un capítulo nuevo (no visto), el capítulo
// ANTERIOR se da por terminado: con la plantilla HQ&A, el agente interrumpe con UNA
// pregunta de recuerdo activo sobre él. Solo hacia delante (no al volver atrás) y una vez
// por capítulo.
function onChapterChanged(label) {
  if (!label) return;
  const prev = ia2LastChapter;
  ia2LastChapter = label;
  if (ia2Seen.has(label)) return;       // ya visto (volver atrás): no repasar
  ia2Seen.add(label);
  if (!prev) return;                     // primer capítulo del libro: nada que repasar aún
  offerMatrix(prev);
  // NB2 · capítulo terminado: si la plantilla pregunta algo por capítulo, la libreta lo
  // enseña en «Te toca» (sin interrumpir la lectura: solo el punto de no leído).
  if (convo && template?.fields?.some(f => f.when === 'capitulo' && isCognitionField(f))) {
    NB.setDoneChapter(convo.id, prev);
    renderNotebook();
    markNotebookUnread();
    if (!isOpen()) { agentUnread = true; applyAgentBadge(); }
  }
  refreshFinished();
  if (template?.id !== 'hqa') return;    // IA2 solo con la plantilla de recuerdo activo
  if (!convo || !LLM.hasKey() || busy || !segReady) return;
  quizChapter(prev);
}

// P43 · La matriz del capítulo que acabas de terminar, ofrecida en la libreta. Solo con agente
// configurado, en capítulos de texto con chicha y una vez por capítulo.
function offerMatrix(chapter) {
  if (!LLM.hasKey() || !template || matrixSkipped.has(chapter) || Retrieval.isBoilerplate(chapter)) return;
  ensureIndex();
  const chars = Retrieval.passagesByChapter(chapter).reduce((n, p) => n + p.text.length, 0);
  if (chars < MATRIX_MIN_CHARS) return;
  matrixOffer = { chapter, status: 'idle' };
  renderNotebook();
  markNotebookUnread();
  if (!isOpen()) { agentUnread = true; applyAgentBadge(); }
}

function matrixOfferHtml() {
  const o = matrixOffer;
  if (!o) return '';
  const loading = o.status === 'loading';
  return `
    <div class="ai-nb-toca ai-nb-matrix" data-chapter="${escapeHtml(o.chapter)}">
      <div class="ai-nb-toca-head"><span class="ai-nb-toca-tag">${t('Práctica')}</span><span class="ai-nb-toca-ctx">${t('Has terminado «{c}»', { c: escapeHtml(o.chapter) })}</span></div>
      <p class="ai-nb-toca-q">${t('¿Una matriz con los conceptos del capítulo que se confunden? Son 2–3 minutos y lo que falles pasa a tarjetas.')}</p>
      ${o.status === 'error' ? `<p class="ai-nb-matrix-err">${escapeHtml(o.error || t('No salió. Vuelve a intentarlo.'))}</p>` : ''}
      <div class="ai-nb-toca-actions">
        <button class="ai-nb-toca-save ai-nb-matrix-go"${loading ? ' disabled' : ''}>${loading ? `<span class="ai-typing">${t('Preparando la matriz…')}</span>` : t('Practicar')}</button>
        <button class="ai-nb-toca-skip ai-nb-matrix-skip"${loading ? ' disabled' : ''}>${t('Ahora no')}</button>
      </div>
    </div>`;
}

async function startMatrix(chapter) {
  if (!matrixOffer || matrixOffer.status === 'loading') return;
  const mySeq = bookSeq;
  matrixOffer = { chapter, status: 'loading' };
  renderNotebook();
  try {
    const Practice = await import('./widgets/practice.js');
    ensureIndex();
    const text = Retrieval.passagesByChapter(chapter).map(p => p.text).join('\n\n');
    const { deck, exercise } = await Practice.chapterMatrix({ bookId, bookTitle, chapter, text });
    if (mySeq !== bookSeq) return;      // cambió de libro mientras se generaba
    matrixOffer = null;
    renderNotebook();
    Practice.open({ deck, exercise });
  } catch (e) {
    if (mySeq !== bookSeq) return;
    console.warn('Matriz del capítulo:', e);
    matrixOffer = { chapter, status: 'error', error: e.message };
    renderNotebook();
  }
}

async function quizChapter(chapterLabel) {
  if (busy) return;
  // El aviso sale cuando la pregunta YA existe (ver showRecapPop). Antes salía aquí, antes de
  // saber si habría repaso, y la pregunta acababa en el panel cerrado: el lector veía «el
  // agente te pregunta…» y ninguna pregunta.
  const mySeq = bookSeq;   // guard: no persistir el repaso si el usuario cambia de libro
  ensureIndex();
  const passages = capPassages(Retrieval.passagesByChapter(chapterLabel), 12000);
  if (!passages.length) return;
  busy = true; els.send.disabled = true;
  const bubble = appendBubble('assistant', '', false);
  const textNode = bubble.querySelector('.ai-bubble-text');
  textNode.innerHTML = `<span class="ai-typing">${t('repaso del capítulo…')}</span>`;
  try {
    const messages = [
      { role: 'system', content:
`El lector acaba de TERMINAR el capítulo «${chapterLabel}». Eres su tutor de recuerdo activo (método
HQ&A). Formula UNA sola pregunta breve y conceptual que le haga recuperar la idea principal de ese
capítulo, alineada a su OBJETIVO. NO des la respuesta: la escribe él. Empieza el mensaje con
"Repaso — ". Apóyate en un pasaje citándolo con su ancla [[aN]].
OBJETIVO: ${convo?.goal || '(sin definir)'}` },
      { role: 'user', content: 'PASAJES DEL CAPÍTULO:\n\n' + formatPassages(passages) },
    ];
    let thinking = true, acc = '';
    const raw = await LLM.chatStream({ messages, onToken: (t) => {
      if (thinking) { thinking = false; textNode.textContent = ''; }
      acc += t;
      renderStreaming(textNode, acc);
    } });
    cancelStreamingRender();
    if (mySeq !== bookSeq) { bubble.remove(); return; }   // cambió de libro → descartar el repaso
    const finalText = raw || acc;
    textNode.innerHTML = renderWithCitations(finalText, anchors);
    hydrateDiagrams(textNode);   // mismo frame: el diagrama no vuelve un instante a su código
    history.push({ role: 'assistant', content: finalText });
    if (convo) DB.addMessage(convo.id, 'assistant', finalText);
    if (!isOpen()) { agentUnread = true; applyAgentBadge(); showRecapPop(finalText); }
    else Hints.maybeShow('hqa', t('Esto es el <b>repaso del capítulo</b>: antes de avanzar, el agente te pregunta de memoria lo que acabas de leer. Responde como puedas — la conversación sigue después.'));
  } catch (e) {
    console.warn('IA2 repaso de capítulo falló:', e);
    bubble.remove();
  } finally {
    busy = false; els.send.disabled = false; scrollDown();
  }
}

// Repaso del capítulo con el agente cerrado: la pregunta, a la vista, con «Responder» (abre
// el agente con el foco en el campo) y «Ahora no» (se queda en el chat, con el punto en ✦).
// La primera vez añade una línea que explica qué es, como hacía el hint.
let recapPop = null;
function showRecapPop(questionMd) {
  recapPop?.remove();
  const q = String(questionMd || '')
    .replace(/\[\[a\d+\]\]/g, '').replace(/[*_`>#]/g, '').replace(/^\s*Repaso\s*[—–-]\s*/i, '')
    .replace(/\s+/g, ' ').trim();
  const short = q.length > 240 ? q.slice(0, 239).trimEnd() + '…' : q;
  const first = !Hints.isSeen('hqa');
  const el = document.createElement('div');
  el.className = 'hint-pop recap-pop';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <span class="hint-pop-ico">${icon('sparkles', { size: 'md' })}</span>
    <div class="recap-pop-body">
      <div class="recap-pop-kicker">${t('Repaso del capítulo')}</div>
      <p class="recap-pop-q"></p>
      ${first ? `<p class="recap-pop-why">${t('Antes de avanzar, el agente te pregunta de memoria lo que acabas de leer. Responde como puedas.')}</p>` : ''}
      <div class="recap-pop-acts">
        <button type="button" class="btn btn--primary recap-pop-go">${t('Responder')}</button>
        <button type="button" class="dlg-btn recap-pop-later">${t('Ahora no')}</button>
      </div>
    </div>`;
  el.querySelector('.recap-pop-q').textContent = short;
  const close = () => { clearTimeout(timer); el.classList.remove('show'); setTimeout(() => el.remove(), 300); if (recapPop === el) recapPop = null; };
  el.querySelector('.recap-pop-go').addEventListener('click', () => {
    close();
    setOpen(true);
    showView('chat');
    scrollDown();
    els.input?.focus();
  });
  el.querySelector('.recap-pop-later').addEventListener('click', close);
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  Hints.markSeen('hqa');
  recapPop = el;
  // No caduca rápido (es una pregunta, no un aviso), pero tampoco se queda para siempre.
  const timer = setTimeout(close, 60000);
}

// Un turno con el LLM: construye el contexto (IA5), lo streamea y pinta la respuesta.
// `showUser` false = continuación (no se pinta ni persiste una burbuja de usuario; el
// mensaje va igualmente al modelo como último turno). Reutilizado por send() y por el
// botón "Continuar" que aparece si el proveedor corta la respuesta por longitud.
async function deliver(aug, question, { showUser = true, ref = null, systemExtra = '' } = {}) {
  if (busy) return;
  const mySeq = bookSeq;   // guard: si el usuario cambia de libro mid-turno, no persistir aquí
  // Reservamos el turno YA (antes de la reescritura de consulta, que hace un await): evita
  // un segundo envío concurrente durante ese hueco y da la señal de aborto a la expansión.
  busy = true; els.send.disabled = true; abortCtrl = new AbortController();

  // La pregunta se pinta AQUÍ, antes de cualquier await. Estaba más abajo, después de la
  // reescritura de consulta (que es una llamada al LLM) y del retrieval: como send() ya ha
  // vaciado el textarea, el usuario se quedaba segundos con el chat igual que antes de
  // pulsar —medido: 1577 ms con solo 1,2 s de latencia— y la sensación era que el mensaje
  // no había salido o se había borrado. La PERSISTENCIA (history + IndexedDB) sigue abajo,
  // pasado el guard de tokens: si ese guard cancela el turno, esta burbuja se retira.
  const userBubble = showUser ? appendBubble('user', aug, false) : null;

  // SIN COBERTURA · el turno no sale a la red: se responde con los pasajes del propio
  // libro (retrieval BM25, local) y la pregunta queda en cola para redactarla de verdad
  // al volver la conexión. Va ANTES de la expansión y del retrieval agéntico porque las
  // dos son llamadas al modelo: sin red solo servirían para esperar y fallar.
  if (Offline.isOffline()) {
    await answerOffline(question, aug, ref, { showUser, userBubble });
    busy = false; els.send.disabled = false; abortCtrl = null;   // liberar el turno reservado
    return;
  }

  // IA7 · Reescritura de consulta por defecto (HyDE-lite): en preguntas conceptuales, expande
  // la query para mejorar el recall BM25. Precondiciones aquí (turno normal, con key, libro
  // listo, sin fragmento adjunto — con pasaje adjunto el pasaje manda); la POLÍTICA de cuándo
  // vale la pena la decide `QueryExpand.shouldExpand`, que además fuerza la expansión si la
  // pregunta va en otro idioma que el libro (ahí BM25 crudo recupera 0/5). Nunca bloquea:
  // ante fallo/timeout, expansion=null → retrieval con la pregunta cruda (cero regresión).
  let expansion = null;
  if (showUser && !ref && LLM.hasKey() && segReady
      && QueryExpand.shouldExpand({ question, chapterNamed: !!Retrieval.matchChapters(question, tocLabels).length })) {
    setStatus('Entendiendo la pregunta…');
    expansion = await QueryExpand.expandQuery(question, { tocLabels, signal: abortCtrl.signal });
  }

  // IA5 · Retrieval por PREGUNTA a nivel de pasaje (reemplaza al recorte por objetivo
  // de IA1, que era ciego a la query y descartaba capítulos relevantes enteros por
  // presupuesto). Ver DECISIONS.md · ADR-001..007. `let`: la Fase 1b puede aumentarlo.
  let ctx = buildContext(question, expansion, ref);

  // IA1 · Ventana de historial: solo se reenvían los últimos N mensajes (el chat
  // completo sigue guardado y visible; solo no se manda entero en cada turno).
  const priorWindow = history.slice(-HISTORY_MSGS);

  // IA1 · Guard de tokens: si el prompt final es enorme (típico: libro grande sin
  // puntuaciones todavía), avisar antes de enviar en vez de fallar de forma opaca.
  const estTokens = estimateTokens(ctx.text)
    + priorWindow.reduce((n, m) => n + estimateTokens(m.content), 0)
    + estimateTokens(aug) + 400;
  if (estTokens > TOKEN_GUARD &&
      !(await confirmBox(t('El contexto es grande (~{n}k tokens): puede ser lento o caro. ¿Enviar igualmente?', { n: Math.round(estTokens / 1000) }),
        { title: 'Contexto grande', okText: 'Enviar igualmente' }))) {
    busy = false; els.send.disabled = false; abortCtrl = null;   // liberar el turno reservado
    if (userBubble) userBubble.remove();   // el turno no sale: su burbuja tampoco se queda
    refreshStatus();
    return;
  }

  if (showUser) {
    history.push({ role: 'user', content: aug });
    if (convo) DB.addMessage(convo.id, 'user', aug);
  }

  const bubble = appendBubble('assistant', '', false);
  const textNode = bubble.querySelector('.ai-bubble-text');
  textNode.innerHTML = `<span class="ai-typing">${t('pensando…')}</span>`;
  agentUnread = false; applyAgentBadge();   // si el panel está cerrado, muestra "generando"
  let thinking = true, raw, truncated = false, acc = '';

  try {
    // IA5 Fase 1b · Retrieval agéntico SOLO en turnos difíciles (sin capítulo nombrado y
    // pocos aciertos BM25): el agente reúne más contexto con herramientas antes de
    // responder; los turnos normales van directos a streaming. Ver DECISIONS.md · ADR-009.
    // IA7 F3: la fuerza se mide sobre el UNION (crudo ∪ expansión), no sobre el crudo —
    // en cross-lingüe el crudo es siempre débil y la ronda agéntica saltaba aunque la
    // expansión ya hubiera recuperado bien (medido: crudo 0/5 → unión 4/5).
    // Guard: libro indexado (segReady). Un retrieval DÉBIL —incluido el vacío (0 aciertos)—
    // es justo cuando el agente debe buscar por su cuenta; por eso NO exigimos picked>0.
    // Con fragmento localizado (refCount) el contexto ya es el correcto: sin ronda agéntica.
    const hitsForGate = ctx.unionCount ?? ctx.bm25Count;   // ctx viejo sin union: crudo
    if (LLM.hasKey() && segReady && !ctx.routed?.length && !ctx.refCount && hitsForGate < AGENTIC_MIN_HITS) {
      textNode.innerHTML = `<span class="ai-typing">${t('buscando en el libro…')}</span>`;
      ctx = await agenticGather(question, ctx, abortCtrl.signal);
    }

    // El agente pidió visión de LIBRO ENTERO: resuélvela (caché / permiso / skim) e
    // inyecta la síntesis citada. Cambia el framing para que hable del conjunto con
    // criterio en vez de disculparse por tener solo un extracto.
    let bookSummaryMd = null;
    if (ctx.wantsSummary) {
      const r = await resolveBookScope(ctx, textNode);
      bookSummaryMd = r.summaryMd; ctx = r.ctx;
      if (mySeq !== bookSeq) return;
      textNode.innerHTML = `<span class="ai-typing">${t('pensando…')}</span>`;
    }

    const messages = [
      // `systemExtra` = instrucciones de MODO para este turno (p. ej. el ejemplo
      // numérico). Van al final del system para pesar más que las genéricas, y solo
      // afectan a este turno: no se persisten ni contaminan los siguientes.
      { role: 'system', content: systemPrompt(convo?.goal, template, Profiles.getActive(), { tocLabels: ctx.tocLabels, hasBookSummary: !!bookSummaryMd, transversal: !!ctx.transversal,
        // F2 · el agente lee lo que has escrito (≈1,5 k tokens como mucho; apagable en Ajustes).
        notebookDigest: LLM.getReadNotebook() ? NB.notebookDigest(template, notes, { chapter: currentChapter() }) : '' })
        + (systemExtra ? `\n\n${systemExtra}` : '') },
    ];
    if (bookSummaryMd) {
      messages.push({ role: 'user', content:
        'SÍNTESIS DEL LIBRO COMPLETO (resumen citado del libro entero; sus [[aN]] son anclas reales). Úsala para la visión de conjunto y ánclate en los pasajes de abajo para el detalle:\n\n' + bookSummaryMd });
    }
    messages.push(
      { role: 'user', content: 'EXTRACTO DEL LIBRO recuperado por relevancia para esta pregunta (cita los pasajes con sus anclas [[aN]]):\n\n' + ctx.text },
      ...priorWindow,
      { role: 'user', content: aug },
    );

    const streamOpts = {
      messages, signal: abortCtrl.signal, maxTokens: CHAT_MAX_TOKENS,
      onToken: (t) => {
        if (thinking) { thinking = false; textNode.textContent = ''; }
        acc += t;
        renderStreaming(textNode, acc);   // Markdown ya formateado mientras llega (throttle a 1 frame)
      },
      onDone: (info) => { truncated = info.truncated; },
    };
    raw = await LLM.chatStream(streamOpts);
    // El razonamiento se comió todo el tope y no llegó ni una palabra (IA16): un «Continuar» sobre
    // una burbuja vacía no tiene de dónde seguir. Se repite UNA vez sin razonamiento, que responde
    // siempre dentro del tope, en vez de dejar al usuario delante de una burbuja en blanco.
    if (truncated && !String(raw || acc).trim()) {
      truncated = false; acc = '';
      textNode.innerHTML = `<span class="ai-typing">${t('pensando…')}</span>`;
      raw = await LLM.chatStream({ ...streamOpts, thinking: false });
    }
    cancelStreamingRender();
    if (mySeq !== bookSeq) return;   // el usuario cambió de libro → no pintar/persistir en el convo equivocado
    const finalText = raw || acc;
    textNode.innerHTML = renderWithCitations(finalText, anchors);
    hydrateDiagrams(textNode);   // mismo frame: el diagrama no vuelve un instante a su código
    // Auto-extracción si está activada —o si el usuario lo ha pedido explícitamente en este
    // turno: un "guárdalo en la libreta" debe guardar aunque el ajuste esté apagado.
    addMessageActions(bubble, finalText, question, { autoRun: LLM.getAutoExtract() || saveRequested(question), truncated });
    history.push({ role: 'assistant', content: finalText });
    if (convo) DB.addMessage(convo.id, 'assistant', finalText);
    maybeOfferObjective();
  } catch (e) {
    if (e.name === 'AbortError') textNode.textContent += ' [cancelado]';
    // La red se cayó A MITAD del turno (o `navigator.onLine` mentía, que es lo que pasa
    // con el wifi de un avión: hay wifi, no hay salida). El usuario ya ha esperado; lo
    // último que le sirve es un "Failed to fetch". Se degrada al mismo sitio que el turno
    // sin cobertura: pasajes del libro + cola. La burbuja ya está puesta, se reutiliza.
    else if (Offline.isNetworkError(e)) {
      bubble.remove();
      await answerOffline(question, aug, ref, { showUser: false });
    }
    else { console.error(e); textNode.innerHTML = `<span class="ai-error">${escapeHtml(e.message)}</span>`; }
  } finally {
    busy = false; els.send.disabled = false; abortCtrl = null; scrollDown();
    refreshStatus();                        // limpia el estado transitorio ("Entendiendo…")
    if (!isOpen()) agentUnread = true;      // llegó con el panel cerrado → no-leído
    applyAgentBadge();
  }
}

// ---- Preparar el vuelo -----------------------------------------------------

// "Voy a estar sin cobertura": deja hecho AHORA lo que sin red no se puede hacer.
//
// El índice del libro ya se guarda solo al abrirlo (`DB.saveSegmented`), así que buscar
// dentro funciona offline sin preparar nada. Lo que NO sobrevive es lo que exige al
// modelo, y de eso el resumen del libro entero es lo caro: un map-reduce sobre todo el
// texto que no se puede improvisar a 10.000 metros. Se genera y queda cacheado como
// artefacto (IndexedDB), legible desde el Studio sin conexión.
async function prepareOffline() {
  if (!book && !bookId) { setStatus('Abre un libro para prepararlo.'); return; }
  if (Offline.isOffline()) { setStatus('Sin conexión: esto hay que prepararlo antes de perderla.'); return; }
  if (!segReady) { setStatus('Preparando el libro… inténtalo en unos segundos.'); return; }
  if (!(await needKey())) return;

  const yaHecho = !!Jobs.cached(bookId, 'summary');
  if (!yaHecho && !(await confirmBox(
      t('Se generará ahora el resumen del libro entero para que puedas leerlo sin conexión. Tarda un par de minutos y consume llamadas a tu modelo.'),
      { title: t('Preparar para sin conexión'), okText: t('Preparar') }))) return;

  try {
    setStatus('Preparando el libro para sin conexión…');
    // Las librerías primero, que no cuestan llamadas al modelo: el lector de este formato y lo que
    // usan sus notas y mazos (fórmulas, diagramas, exportar a Anki).
    const guardadas = await guardarLibrerias(grupoDe(bookFormat), 'formulas', 'diagramas', 'anki');
    await Summary.ensureBookSummary({
      bookId, bookTitle,
      goal: convo?.goal || '',
      tocLabels,
      currentChapter: EpubReader.getCurrentChapterLabel?.() || '',
      ensureIndex,
      anchors,
      onCite: navigateCite,
    });
    if (!guardadas) throw new Error(t('no se han podido guardar los ficheros del lector. Inténtalo otra vez con conexión'));
    setStatus('Listo para volar: el libro y su resumen están en este dispositivo.');
  } catch (e) {
    setStatus(t('No se pudo preparar del todo: {msg}', { msg: e.message }));
  }
  setTimeout(refreshStatus, 4000);
}

// ---- Sin cobertura ---------------------------------------------------------

// Responde un turno SIN RED. No hay modelo, así que no hay redacción: se enseñan los
// pasajes que el retrieval eligió —los mismos que habrían ido al prompt— con sus anclas
// clicables, y se encola la pregunta para responderla de verdad al reconectar.
//
// El mensaje se persiste con `offline: true` y NO entra en `history`: si entrara, el
// modelo leería esos pasajes como si los hubiera escrito él y en el turno siguiente
// hablaría de "mi respuesta anterior" sobre un texto que no es suyo.
async function answerOffline(question, aug, ref, { showUser = true, userBubble = null } = {}) {
  if (showUser) {
    history.push({ role: 'user', content: aug });
    if (convo) DB.addMessage(convo.id, 'user', aug);
  }

  // Sin índice no hay nada que buscar: el libro no se ha preparado en ESTE dispositivo.
  // Se dice tal cual, en vez de dejar una burbuja vacía.
  let texto = null;
  if (segReady) {
    const ctx = buildContext(question, null, ref);
    texto = Offline.passageAnswer(ctx.picked);
  }
  if (!texto) {
    texto = segReady
      ? t('**Sin conexión.** No encuentro en el libro ningún pasaje que encaje con tu pregunta, y sin red no puedo razonarla. La dejo en cola: te la respondo en cuanto vuelvas a tener cobertura.')
      : t('**Sin conexión.** Este libro no está preparado en este dispositivo, así que no puedo ni buscar dentro. La dejo en cola: te la respondo en cuanto vuelvas a tener cobertura.');
  }

  const uid = convo ? Offline.enqueue({ convoId: convo.id, bookId, question, aug, ref }) : null;
  if (uid) texto += '\n\n' + t('_En cola: te la respondo entera al recuperar la conexión._');

  appendBubble('assistant', texto, true);
  if (convo) DB.addMessage(convo.id, 'assistant', texto, { offline: true });
  if (userBubble) userBubble.classList.add('ai-msg--offline');
  renderOfflineChip();
  setStatus('Sin conexión: respondido con pasajes del libro.');
  if (!isOpen()) { agentUnread = true; applyAgentBadge(); }
  scrollDown();
}

// Chip "N preguntas en cola" sobre el compositor. Es el único recordatorio de que hay
// trabajo pendiente: sin él, la cola sería un sitio donde las preguntas se pierden.
function renderOfflineChip() {
  if (!els.messages) return;
  const n = convo ? Offline.pending(convo.id).length : 0;
  let chip = document.getElementById('ai-offline-chip');
  if (!n) { chip?.remove(); return; }
  if (!chip) {
    chip = document.createElement('div');
    chip.id = 'ai-offline-chip';
    chip.className = 'ai-offline-chip';
    els.messages.parentNode.insertBefore(chip, els.messages.nextSibling);
  }
  chip.innerHTML = `${icon('bubble', { size: 'sm' })}<span>${escapeHtml(
    n === 1 ? t('1 pregunta en cola, para cuando vuelva la conexión')
            : t('{n} preguntas en cola, para cuando vuelva la conexión', { n }))}</span>` +
    (Offline.isOffline() ? '' : `<button class="ai-offline-go" type="button">${escapeHtml(t('Responder ahora'))}</button>`);
  chip.querySelector('.ai-offline-go')?.addEventListener('click', () => flushOfflineQueue());
}

// Vacía la cola de la conversación ACTIVA, una pregunta detrás de otra. Solo la activa:
// responder en una conversación que no está a la vista dejaría respuestas donde nadie
// las ve, y además cada turno depende del libro cargado (índice, anclas, capítulo).
// Las de otros libros se quedan y se responden al abrir ese libro.
async function flushOfflineQueue() {
  if (!convo || busy || Offline.isOffline()) return;
  const items = Offline.pending(convo.id);
  if (!items.length) return;
  for (const item of items) {
    Offline.remove(item.uid);       // fuera antes de responder: si falla, no reintenta en bucle
    renderOfflineChip();
    setStatus('Respondiendo lo que quedó en cola…');
    // `showUser: false` — la pregunta ya está pintada y persistida desde el turno offline.
    await deliver(item.aug, item.question, { showUser: false, ref: item.ref });
    if (Offline.isOffline()) break;  // se volvió a caer a mitad: el resto se queda en cola
  }
  renderOfflineChip();
}

// Continúa una respuesta que el proveedor cortó por longitud: reusa deliver() con una
// instrucción de continuación, sin pintar/persistir una burbuja de usuario (el modelo
// ya ve su parte previa en el historial). La continuación llega como nueva burbuja.
function continueResponse(question) {
  const prompt = t('Continúa tu respuesta anterior EXACTAMENTE desde donde se cortó, sin repetir nada de lo ya escrito, sin saludar y sin reintroducir. Sigue el hilo.');
  return deliver(prompt, question, { showUser: false });
}

// ---- Extracción a la libreta (tool-use, no-streaming) ----------------------

// Marcador de Answer en blanco en las entradas HQ&A: la IA lo escribe, el usuario lo
// reemplaza con su respuesta. Compartido por el subrayado (generateHQA) y el extractor
// para que ambas rutas dejen la entrada con la misma forma.
function answerBlank() { return t('_(escribe tu respuesta)_'); }

// ¿Pide el usuario EXPLÍCITAMENTE que algo vaya a la libreta? Un pedido explícito lanza la
// extracción aunque la auto-extracción esté apagada: el gesto concreto manda sobre el ajuste.
// Los falsos positivos son baratos: el extractor puede decidir que no hay nada que guardar.
const SAVE_REQUEST_RE = new RegExp([
  'libreta', 'notebook',
  'gu[aá]rdal', 'ap[uú]ntal', 'an[oó]tal', 's[aá]lval',
  'gu[aá]rda\\s+(?:esto|todo|la |el |lo |los |las )',
  'ap[uú]nta\\s+(?:esto|todo)', 'an[oó]ta\\s+(?:esto|todo)',
  'save\\s+(?:it|this|that|to)',
  '(?:add|put|keep)\\s+(?:this|it|that)?\\s*(?:in|to|on)\\s+(?:the\\s+)?notebook',
].join('|'), 'i');

function saveRequested(text) {
  return !!text && SAVE_REQUEST_RE.test(text);
}

function addMessageActions(bubble, answerText, question, { autoRun = false, truncated = false } = {}) {
  const bar = document.createElement('div');
  bar.className = 'ai-bubble-actions';

  // El proveedor cortó por longitud: ofrecer continuar (streamea el resto en una
  // nueva burbuja). Se deshabilita al pulsar para no lanzar continuaciones dobles.
  if (truncated) {
    const cont = document.createElement('button');
    cont.className = 'ai-act ai-continue';
    cont.innerHTML = act('arrow-up-right', t('Continuar'));
    cont.title = t('La respuesta se cortó por longitud');
    cont.addEventListener('click', () => { cont.disabled = true; continueResponse(question); });
    bar.appendChild(cont);
  }

  const copyBtn = document.createElement('button');
  copyBtn.className = 'ai-act ai-copy';
  copyBtn.innerHTML = act('copy', t('Copiar'));
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(answerText);
      copyBtn.innerHTML = act('check', t('Copiado'));
    } catch {
      // Fallback para contextos sin Clipboard API.
      const ta = document.createElement('textarea');
      ta.value = answerText; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); copyBtn.innerHTML = act('check', t('Copiado')); }
      catch { copyBtn.innerHTML = act('xmark', t('Error')); }
      ta.remove();
    }
    setTimeout(() => { copyBtn.innerHTML = act('copy', t('Copiar')); }, 1500);
  });
  bar.appendChild(copyBtn);

  if (template) {
    if (autoRun) {
      // Auto-extracción: indicador no-interactivo, sin saltar de pestaña.
      const status = document.createElement('span');
      status.className = 'ai-extract-status';
      bar.appendChild(status);
      bubble.querySelector('.ai-bubble').appendChild(bar);
      extractToNotebook(answerText, question, status);
      return;
    }
    const ex = document.createElement('button');
    ex.className = 'ai-act ai-extract';
    ex.innerHTML = act('notebook', t('A la libreta'));
    ex.addEventListener('click', () => extractToNotebook(answerText, question, ex));
    bar.appendChild(ex);
  }

  bubble.querySelector('.ai-bubble').appendChild(bar);
}

function notebookTool() {
  // Campos escribibles por la IA: INFO más los andamio (cognición con parte de la IA, p.
  // ej. HQ&A crea H+Q y deja la Answer en blanco). La cognición pura sigue vetada.
  const fields = aiWritableFields(template);
  const keys = fields.map(f => f.key);
  const hasScaffold = fields.some(f => isCognitionField(f));
  return [{
    type: 'function',
    function: {
      name: 'upsert_note',
      description: 'Guarda una nota en un campo de la libreta del usuario.',
      parameters: {
        type: 'object',
        properties: {
          fieldKey: { type: 'string', enum: keys, description: 'Campo de la plantilla.' },
          content: { type: 'string', description: 'Nota concisa en el idioma de la conversación, con cita [[aN]] si procede.'
            + (hasScaffold ? ` Para un campo andamio (HQ&A): «> <fragmento>» + «**P:** <pregunta>» + «**R:** ${answerBlank()}» — NUNCA escribas la respuesta del usuario.` : '') },
          sourceCfis: { type: 'array', items: { type: 'string' }, description: 'Anclas [[aN]] de origen.' },
        },
        required: ['fieldKey', 'content'],
      },
    },
  }];
}

async function extractToNotebook(answerText, question, el) {
  if (!template) return;
  const isBtn = el.tagName === 'BUTTON';
  if (isBtn) el.disabled = true;
  el.innerHTML = act('notebook', t('Apuntando…'));
  // Campos escribibles por la IA: INFO más andamio (HQ&A: la IA pone H+Q, la Answer queda
  // para el usuario). La cognición pura sigue vetada: la genera el usuario, no la IA.
  const fillable = aiWritableFields(template);
  if (!fillable.length) {                       // plantilla 100% cognición (sin andamio)
    el.innerHTML = act('notebook', t('Nada que guardar'));
    if (isBtn) setTimeout(() => { el.disabled = false; el.innerHTML = act('notebook', t('A la libreta')); }, 2500);
    return;
  }
  const fieldList = fillable.map(f => `- ${f.key}: ${f.label}${f.hint ? ` (${f.hint})` : ''}`).join('\n');
  const scaffoldFields = fillable.filter(f => isCognitionField(f));
  const scaffoldNote = scaffoldFields.length
    ? `Campos andamio (${scaffoldFields.map(f => f.key).join(', ')}): crea la entrada con el formato EXACTO:\n> <fragmento>\n**P:** <pregunta>\n**R:** ${answerBlank()}\nNUNCA escribas la parte del usuario: la respuesta déjala siempre como «${answerBlank()}».\n`
    : '';
  const messages = [
    { role: 'system', content:
`Eres un extractor de notas para la plantilla "${template.name}".
A partir de la respuesta del agente y el objetivo del usuario, guarda en la libreta SOLO lo que aporte
valor real. Llama a upsert_note una vez por nota. fieldKey debe ser uno de estos:
${fieldList}
${scaffoldNote}Escribe content en el idioma de la conversación, conciso, conservando las citas [[aN]] que aparezcan.
No copies los bloques \`\`\`mermaid: los diagramas se guardan aparte, íntegros.
Si el usuario pidió explícitamente guardar, guarda al menos la entrada principal de la respuesta. Si no
hay nada que merezca guardarse, no llames a ninguna herramienta.` },
    { role: 'user', content:
`OBJETIVO: ${convo.goal}\n\nPREGUNTA: ${question}\n\nRESPUESTA DEL AGENTE:\n${answerText}` },
  ];
  try {
    const { toolCalls } = await LLM.chatTools({ messages, tools: notebookTool(), toolChoice: 'auto' });
    let added = 0;
    for (const tc of toolCalls) {
      if (tc.name !== 'upsert_note') continue;
      const { fieldKey, content, sourceCfis } = tc.args || {};
      // isAiWritable: existe Y es INFO o andamio. Blinda contra que el modelo intente
      // escribir en una cognición pura aunque no esté en el enum de la herramienta.
      if (!fieldKey || !content || !isAiWritable(template.id, fieldKey)) continue;
      const cites = extractCites(content, sourceCfis);
      await saveNote(fieldKey, content, cites);
      added++;
    }
    added += await saveAnswerDiagrams(answerText, question);
    renderNotebook();
    el.innerHTML = added ? act('check', t('{n} a la libreta', { n: added })) : act('notebook', t('Nada que guardar'));
    if (added) {
      if (isBtn) showView('notebook');         // manual: el usuario lo pidió → mostrar
      else markNotebookUnread();               // auto: avisar sin interrumpir el chat
    }
  } catch (e) {
    console.error('Extracción falló:', e);
    el.innerHTML = act('xmark', t('No se pudo guardar en la libreta'));
    // En modo automático el indicador se quedaba así, sin salida (auditoría Q8).
    if (!isBtn) {
      const retry = document.createElement('button');
      retry.className = 'ai-act-retry';
      retry.textContent = t('Reintentar');
      retry.addEventListener('click', () => extractToNotebook(answerText, question, el));
      el.appendChild(retry);
    }
  } finally {
    // Solo el botón se restaura para poder reintentar; el indicador auto se queda.
    if (isBtn) setTimeout(() => { el.disabled = false; el.innerHTML = act('notebook', t('A la libreta')); }, 2500);
  }
}

function markNotebookUnread() {
  const tab = els.tabs.querySelector('.ai-tab[data-view="notebook"]');
  if (tab && !tab.classList.contains('active')) tab.classList.add('ai-tab-unread');
}

// Las anclas [[aN]] de una nota, más sus localizadores de pasaje (un CFI de EPUB o
// «page:N» de PDF), que no son anclas pero son el enlace al texto: antes se descartaban al
// editar la nota y esta perdía su «Ir al pasaje».
function extractCites(content, sourceCfis) {
  const locators = (sourceCfis || []).filter(s => /^(epubcfi\(|page:\d+$)/.test(String(s)));
  return [...new Set([...locators, ...extractAnchorIds(content, sourceCfis)])];
}

function extractAnchorIds(content, sourceCfis) {
  const ids = new Set();
  (sourceCfis || []).forEach(s => String(s).replace(/a\d+/g, m => ids.add(m)));
  (content.match(/a\d+/g) || []).forEach(m => { if (anchors.has(m)) ids.add(m); });
  return [...ids].filter(id => anchors.has(id));
}

// ---- Libreta (render) ------------------------------------------------------
// NB2 · la libreta guía en vez de esperar. Arriba, «Te toca»: UNA pregunta en su momento
// (al empezar, al terminar un capítulo, al terminar el libro; ver ai/notebook.js). Un campo
// vacío es una línea, no un bloque con «—», consejo y botón. Lo tuyo pesa más que lo de la
// IA (que se pliega a partir de 3). Cada nota lleva su capítulo y un menú ⋯ con ir al pasaje,
// revisar con el agente, hacer tarjeta, editar y borrar; tocar el texto también edita.

const NB_FOLD = 3;           // notas de la IA visibles por campo antes de «Ver N más»
let nbAddChapter = null;     // capítulo del grupo donde se está añadiendo (libreta por capítulos)
let nbOpenChapters = new Set();

function currentChapter() {
  if (bookFormat !== 'epub') return '';
  return EpubReader.getCurrentChapterLabel?.() || ia2LastChapter || '';
}

function fieldOf(key) { return template?.fields.find(f => f.key === key) || null; }

async function saveNote(fieldKey, content, sourceCfis = [], chapter = currentChapter()) {
  const extra = { uid: crypto.randomUUID(), ...(chapter ? { chapter } : {}) };
  const id = convo ? await DB.addNote(convo.id, fieldKey, content, sourceCfis, extra) : Date.now();
  const note = { id, fieldKey, content, sourceCfis, ...extra };
  notes.push(note);
  return note;
}

// ¿Libro terminado? (lo decide la biblioteca: progreso ≥ 97 % o marcado a mano). Abre las
// preguntas del final en «Te toca».
async function refreshFinished() {
  const id = bookId;
  if (!id) return;
  try {
    const { getBook } = await import('../library/store.js');
    const b = await getBook(id);
    const f = b?.status === 'finished';
    if (id === bookId && f !== bookFinished) { bookFinished = f; renderNotebook(); }
  } catch { /* sin biblioteca no hay preguntas del final */ }
}

function editorHtml(attr, value, placeholder = '', lead = '') {
  return `
    <div class="ai-nb-editor" ${attr}>
      ${lead}
      <textarea class="ai-nb-input" placeholder="${escapeHtml(placeholder || t('Escribe tu nota…'))}">${escapeHtml(value)}</textarea>
      <div class="ai-nb-editor-actions">
        <button class="btn btn--primary ai-nb-save">${t('Guardar')}</button>
        <button class="ai-nb-cancel">${t('Cancelar')}</button>
      </div>
    </div>`;
}

function noteHtml(n, { showChapter = true } = {}) {
  const f = fieldOf(n.fieldKey);
  const qa = f?.aiScaffold ? NB.parseQA(n.content) : null;
  if (n.id === editingId) {
    // HQ&A: se edita SOLO tu respuesta; el fragmento y la pregunta quedan a la vista.
    if (qa?.q) {
      const lead = `<div class="ai-nb-editor-q">${qa.quote ? `<blockquote>${escapeHtml(qa.quote)}</blockquote>` : ''}<p><b>${t('P:')}</b> ${escapeHtml(qa.q)}</p></div>`;
      return editorHtml(`data-id="${n.id}" data-qa="1"`, qa.a, t('Tu respuesta, con tus palabras'), lead);
    }
    return editorHtml(`data-id="${n.id}"`, n.content, f?.hint);
  }
  const epubCfi = (n.sourceCfis || []).find(c => typeof c === 'string' && c.startsWith('epubcfi'));
  // En PDF el localizador es «page:N»; onCite (goToLocator) entiende el número de página.
  const pdfPage = !epubCfi && (n.sourceCfis || []).map(c => /^page:(\d+)$/.exec(String(c))).find(Boolean)?.[1];
  const navCfi = epubCfi || pdfPage || null;
  // UNA sola ubicación por nota, siempre a un toque (auditoría Q2). Antes competían el chip
  // de la cita y el del capítulo, y dentro de los grupos por capítulo el enlace al pasaje
  // quedaba a dos toques en el menú ⋯.
  //   - con pasaje (CFI): «↗ pág. 12» (o el capítulo, si no hay página) → salta al pasaje;
  //   - sin pasaje pero con citas en el texto: la cita ya es la ubicación, nada más;
  //   - sin nada: el capítulo como etiqueta, salvo dentro de su propio grupo.
  const hasCite = /\[\[a\d+\]\]/.test(n.content || '');
  let chip = '';
  if (navCfi) {
    const page = pdfPage ? Number(pdfPage) : citePage({ cfi: navCfi });
    const label = page ? t('pág. {n}', { n: page }) : (showChapter && n.chapter ? citeLabel('', { chapter: n.chapter }) : t('Ir al pasaje'));
    chip = `<button class="ai-nb-loc ai-nb-goto" data-cfi="${escapeHtml(navCfi)}" title="${t('Ir al pasaje')}">${icon('arrow-up-right', { size: 'sm' })}<span>${escapeHtml(label)}</span></button>`;
  } else if (!hasCite && showChapter && n.chapter) {
    chip = `<span class="ai-nb-chap">${escapeHtml(n.chapter)}</span>`;
  }
  const mine = isCognitionField(f);
  const unanswered = qa && qa.q && !qa.a;
  const menu = nbMenu === n.id ? `
      <div class="ai-nb-menu" role="menu">
        ${navCfi ? `<button class="ai-nb-goto" role="menuitem" data-cfi="${escapeHtml(navCfi)}">${icon('arrow-up-right', { size: 'md' })}<span>${t('Ir al pasaje')}</span></button>` : ''}
        ${mine && !unanswered ? `<button class="ai-nb-review" role="menuitem" data-id="${n.id}">${icon('sparkles', { size: 'md' })}<span>${t('Revisar con el agente')}</span></button>` : ''}
        ${unanswered ? '' : `<button class="ai-nb-card" role="menuitem" data-id="${n.id}">${icon('cards', { size: 'md' })}<span>${t('Hacer tarjeta')}</span></button>`}
        <button class="ai-nb-edit" role="menuitem" data-id="${n.id}">${icon('pencil', { size: 'md' })}<span>${t('Editar')}</span></button>
        <button class="ai-nb-del" role="menuitem" data-id="${n.id}">${icon('trash', { size: 'md' })}<span>${t('Borrar')}</span></button>
      </div>` : '';
  // HQ&A sin responder: la línea «R:» es un botón con su placeholder, no el marcador
  // Markdown «_(escribe tu respuesta)_» a la vista (auditoría Q4).
  const body = unanswered ? String(n.content || '').replace(/\n?\*\*(?:R|A):\*\*[\s\S]*$/, '') : n.content;
  const answerPh = unanswered
    ? `<button class="ai-nb-answer-ph ai-nb-edit" data-id="${n.id}"><b>${t('R:')}</b> <span>${t('Tu respuesta…')}</span></button>`
    : '';
  // Sin ubicación que enseñar, la fila meta es solo el ⋯: va a la esquina y no ocupa línea
  // propia (auditoría Q1: una nota de una línea ocupaba ~65 px).
  const bare = !chip;
  return `
    <div class="ai-nb-note${mine ? ' is-mine' : ''}${unanswered ? ' is-unanswered' : ''}${bare ? ' has-bare-meta' : ''}" data-id="${n.id}">
      <div class="ai-nb-note-text" data-id="${n.id}">${renderWithCitations(body, anchors, { pending: !anchors.size })}${answerPh}</div>
      <div class="ai-nb-note-meta${bare ? ' is-bare' : ''}">
        ${chip}
        <button class="ai-nb-more" data-id="${n.id}" aria-label="${t('Más acciones')}" aria-haspopup="menu" aria-expanded="${nbMenu === n.id}">${icon('ellipsis', { size: 'md' })}</button>
      </div>
      ${menu}
    </div>`;
}

function fieldBlock(f, list, { chapter = null, pending = null } = {}) {
  const mine = isCognitionField(f);
  const chapAttr = chapter != null ? ` data-chapter="${escapeHtml(chapter)}"` : '';
  const adding = addingField === f.key && (chapter == null || nbAddChapter === chapter);
  if (f.fromGoal && !list.length && !adding) return '';            // ya es el objetivo de arriba
  if (f.after && !notes.some(n => n.fieldKey === f.after)) {        // primero tú, luego la IA
    return list.length
      ? `<div class="ai-nb-slot is-locked"><span class="ai-nb-slot-label">${escapeHtml(f.label)}</span><span class="ai-nb-slot-when">${t('se muestra cuando escribas la tuya')}</span></div>`
      : '';
  }
  if (!list.length && !adding && pending?.field.key === f.key) return '';   // ya está en «Te toca»
  // HQ&A sin ninguna pregunta todavía: en vez de una línea que invita a escribir (y lo que
  // escribas ahí no es P/R ni llega al mazo), la tarjeta que enseña el gesto (Q7).
  if (f.aiScaffold && !adding && !notes.some(n => n.fieldKey === f.key)) return hqaHowtoHtml();
  // Campo del agente vacío: decía «lo apunta el agente», pero solo apuntaba si chateabas.
  // Ahora es una acción (Q6). Con el libro aún sin preparar no hay de dónde sacar nada:
  // el campo no se enseña hasta entonces.
  if (!list.length && !adding && !mine) {
    if (!segReady) return '';
    const busyHere = nbFilling === `${f.key}|${chapter ?? ''}`;
    return `<div class="ai-nb-slot is-agent-slot">
      <span class="ai-nb-slot-label">${escapeHtml(f.label)}</span>
      <button class="ai-nb-fill-btn" data-fill="${f.key}"${chapAttr}${busyHere || nbFilling ? ' disabled' : ''}>${icon('sparkles', { size: 'sm' })}<span>${busyHere ? t('Buscando en el libro…') : t('Pedir al agente')}</span></button>
      <button class="ai-nb-add" data-field="${f.key}"${chapAttr} aria-label="${t('Escribirla yo')}" title="${t('Escribirla yo')}">${icon('plus', { size: 'md' })}</button>
    </div>`;
  }
  if (!list.length && !adding) {
    const when = NB.whenLabel(f.when);
    return `<button class="ai-nb-slot${mine ? ' is-mine' : ''}" data-field="${f.key}"${chapAttr}>
      <span class="ai-nb-slot-label">${escapeHtml(f.label)}</span>
      <span class="ai-nb-slot-when">${escapeHtml(when)}</span>
      ${icon('plus', { size: 'md' })}</button>`;
  }
  const foldKey = `${f.key}|${chapter ?? ''}`;
  const folded = !mine && list.length > NB_FOLD && !nbExpanded.has(foldKey);
  const shown = folded ? list.slice(0, NB_FOLD) : list;
  return `
    <section class="ai-nb-field ${mine ? 'is-mine' : 'is-agent'}">
      <header class="ai-nb-field-head">
        <span class="ai-nb-field-label">${escapeHtml(f.label)}</span>
        <span class="ai-nb-fill ${mine ? 'is-user' : 'is-agent'}">${mine ? t('tú') : t('IA')}</span>
        ${adding ? '' : `<button class="ai-nb-add" data-field="${f.key}"${chapAttr} aria-label="${t('Añadir nota')}" title="${t('Añadir nota')}">${icon('plus', { size: 'md' })}</button>`}
      </header>
      ${shown.map(n => noteHtml(n, { showChapter: chapter == null })).join('')}
      ${folded ? `<button class="ai-nb-expand" data-key="${escapeHtml(foldKey)}">${t('Ver {n} más', { n: list.length - NB_FOLD })}</button>` : ''}
      ${adding ? editorHtml(`data-field="${f.key}"${chapAttr}`, '', f.hint) : ''}
    </section>`;
}

function tocaHtml(p) {
  const saved = nbJustSaved != null && notes.find(n => n.id === nbJustSaved);
  const savedHtml = saved
    ? `<div class="ai-nb-saved">${icon('check', { size: 'md' })}<span>${t('Guardado en «{f}».', { f: escapeHtml(fieldOf(saved.fieldKey)?.label || '') })}</span>${LLM.hasKey() ? `<button class="ai-nb-review" data-id="${saved.id}">${t('Revisar con el agente')}</button>` : ''}</div>`
    : '';
  if (!p) return savedHtml;
  const f = p.field;
  const ctx = p.chapter
    ? t('Has terminado «{c}»', { c: escapeHtml(p.chapter) })
    : f.when === 'final' ? t('Has terminado el libro') : t('Para empezar');
  return `${savedHtml}
    <div class="ai-nb-toca" data-field="${f.key}" data-chapter="${escapeHtml(p.chapter)}">
      <div class="ai-nb-toca-head"><span class="ai-nb-toca-tag">${t('Te toca')}</span><span class="ai-nb-toca-ctx">${ctx}</span></div>
      <p class="ai-nb-toca-q">${escapeHtml(f.ask || f.label)}</p>
      <textarea class="ai-nb-toca-input" rows="3" placeholder="${escapeHtml(f.hint || t('Escribe tu respuesta…'))}" aria-label="${escapeHtml(f.ask || f.label)}"></textarea>
      <div class="ai-nb-toca-actions">
        <button class="ai-nb-toca-save">${t('Guardar')}</button>
        <button class="ai-nb-toca-skip">${t('Ahora no')}</button>
      </div>
    </div>`;
}

// F1 · El fragmento que llegó de la barra de selección: ¿a qué campo va? Primero los
// tuyos (es donde pesa escribir), luego los de la IA.
function clipHtml() {
  if (!nbClip) return '';
  const fs = (template?.fields || []).filter(f => !f.fromGoal && !f.aiScaffold && !f.after);
  const mine = fs.filter(f => isCognitionField(f));
  const agent = fs.filter(f => !isCognitionField(f));
  const chip = (f) => `<button class="ai-nb-clip-field${isCognitionField(f) ? ' is-mine' : ''}" data-field="${f.key}">${escapeHtml(f.label)}</button>`;
  return `
    <div class="ai-nb-clip">
      <blockquote class="ai-nb-clip-quote">«${escapeHtml(nbClip.text.length > 280 ? nbClip.text.slice(0, 280) + '…' : nbClip.text)}»</blockquote>
      <p class="ai-nb-clip-ask">${t('¿En qué campo lo apuntas?')}</p>
      <div class="ai-nb-clip-fields">${mine.map(chip).join('')}${agent.map(chip).join('')}</div>
      <button class="ai-nb-clip-x">${t('Descartar')}</button>
    </div>`;
}

// T1 · la recompensa: con tus respuestas, el agente monta el entregable que pediste.
function deliverHtml() {
  const d = template?.deliverable;
  if (!d || !notes.some(n => d.from.includes(n.fieldKey))) return '';
  const what = NB.plainText(notes.find(n => n.fieldKey === d.what)?.content || '');
  return `
    <div class="ai-nb-deliver">
      <div class="ai-nb-deliver-txt"><b>${t('Tu entregable')}</b><span>${escapeHtml(what ? what.slice(0, 90) : t('Lo que querías tener al terminar'))}</span></div>
      <button class="ai-nb-deliver-btn">${icon('sparkles', { size: 'md' })}<span>${t('Montarlo con mis notas')}</span></button>
    </div>`;
}

// ---- Borradores a salvo ------------------------------------------------------
// renderNotebook reescribe la libreta entera, y la repintan cosas que llegan solas: termina
// el extractor automático, termina HQ&A, cambia el capítulo, el libro pasa a terminado. Sin
// esto, lo que estuvieras escribiendo en «Te toca» o en un editor se perdía en ese instante
// (auditoría de libretas, P5). Antes de repintar se guarda el texto de cada textarea abierto
// por una clave estable (qué pregunta, qué nota, qué campo) y después se devuelve, con el
// foco y el cursor donde estaban. Un borrador de un editor que ya no se ve se conserva y
// vuelve cuando ese editor reaparece; se olvida al guardar o cancelar.
function nbDraftKey(ta) {
  const toca = ta.closest('.ai-nb-toca');
  if (toca) return `toca|${toca.dataset.field}|${toca.dataset.chapter || ''}`;
  const ed = ta.closest('.ai-nb-editor');
  if (!ed) return null;
  return ed.dataset.id ? `ed|${ed.dataset.id}` : `add|${ed.dataset.field}|${ed.dataset.chapter || ''}`;
}

function captureNbDrafts() {
  let focus = null;
  for (const ta of els.noteView.querySelectorAll('textarea')) {
    const key = nbDraftKey(ta);
    if (!key) continue;
    if (ta.value !== ta.defaultValue) nbDrafts.set(key, ta.value); else nbDrafts.delete(key);
    if (document.activeElement === ta) focus = { key, start: ta.selectionStart, end: ta.selectionEnd };
  }
  return focus;
}

function restoreNbDrafts(focus) {
  for (const ta of els.noteView.querySelectorAll('textarea')) {
    const key = nbDraftKey(ta);
    if (key && nbDrafts.has(key)) ta.value = nbDrafts.get(key);
    if (focus && key === focus.key) {
      ta.focus();
      try { ta.setSelectionRange(focus.start, focus.end); } catch { /* textarea sin selección */ }
    }
  }
}

function forgetNbDraft(el) {
  const ta = el?.closest('.ai-nb-toca, .ai-nb-editor')?.querySelector('textarea');
  const key = ta && nbDraftKey(ta);
  if (key) nbDrafts.delete(key);
}

// ---- Q7 · HQ&A vacía: enseñar el gesto ----------------------------------------
function hqaHowtoHtml() {
  const c = nbCandidates;
  const list = c?.items?.length
    ? `<div class="ai-nb-cands"><p class="ai-nb-cands-head">${t('Elige una frase de «{c}»:', { c: escapeHtml(c.chapter) })}</p>${c.items.map((it, i) => `<button class="ai-nb-cand" data-i="${i}">«${escapeHtml(it.text)}»</button>`).join('')}</div>`
    : '';
  return `
    <div class="ai-nb-howto">
      <p class="ai-nb-howto-title">${t('Cómo funciona')}</p>
      <ol class="ai-nb-howto-steps">
        <li>${t('Selecciona una frase del libro y pulsa «Hazme la pregunta».')}</li>
        <li>${t('El agente te hace una pregunta sobre ella.')}</li>
        <li>${t('Respondes con tus palabras: es lo que fija lo aprendido.')}</li>
        <li>${t('Tu respuesta entra en tu mazo de repaso.')}</li>
      </ol>
      ${list || `<button class="ai-nb-try"${c?.loading || !segReady ? ' disabled' : ''}>${icon('sparkles', { size: 'sm' })}<span>${c?.loading ? t('Buscando frases…') : t('Probar con este capítulo')}</span></button>`}
    </div>`;
}

// El capítulo «de verdad» más cercano: el actual si tiene texto; si no (cubierta), el
// primero del índice que lo tenga.
function textChapter() {
  ensureIndex();
  const cur = currentChapter();
  if (cur && !Retrieval.isBoilerplate(cur) && Retrieval.passagesByChapter(cur).length) return cur;
  return (tocLabels || []).find(l => !Retrieval.isBoilerplate(l) && Retrieval.passagesByChapter(l).length) || '';
}

// Pasajes de un capítulo (o del libro) recortados a un presupuesto, repartidos por igual.
function passagesBudget(chapter, maxChars = 18000) {
  ensureIndex();
  const all = chapter ? Retrieval.passagesByChapter(chapter) : Retrieval.allPassages();
  let total = 0;
  for (const p of all) total += p.text.length + 8;
  if (total <= maxChars) return all;
  const step = total / maxChars;
  return all.filter((_, i) => Math.floor(i / step) !== Math.floor((i - 1) / step));
}

async function proposeHqaCandidates() {
  if (!(await needKey())) return;
  if (!segReady) { setStatus('El libro aún no está listo.'); return; }
  const chapter = textChapter();
  if (!chapter) { toastMsg(t('No encuentro un capítulo con texto para proponer frases.'), 'error'); return; }
  nbCandidates = { chapter, loading: true, items: [] };
  renderNotebook();
  try {
    const ps = passagesBudget(chapter, 14000);
    const out = await LLM.chatStream({
      messages: [
        { role: 'system', content: `Eliges frases para estudiar con el método HQ&A. De los PASAJES, escoge las 3 frases LITERALES (copiadas tal cual, máx. 220 caracteres cada una) más importantes para el objetivo del usuario. Devuelve exactamente 3 líneas, sin nada más, con este formato:\n[[aN]] <frase literal>` },
        { role: 'user', content: `OBJETIVO: ${convo?.goal || ''}\n\nPASAJES:\n${ps.map(p => `[[${p.id}]] ${p.text}`).join('\n')}` },
      ],
      maxTokens: 500,
    });
    const items = String(out || '').split('\n')
      .map(l => /^\s*(?:[-*]\s*)?\[\[(a\d+)\]\]\s*(.+)$/.exec(l))
      .filter(Boolean).map(m => ({ id: m[1], text: m[2].replace(/^[«"“]|[»"”]$/g, '').trim() }))
      .filter(it => it.text && anchors.has(it.id)).slice(0, 3);
    nbCandidates = items.length ? { chapter, loading: false, items } : null;
    if (!items.length) toastMsg(t('No se pudieron proponer frases. Prueba seleccionando una en el libro.'), 'error');
  } catch (e) {
    nbCandidates = null;
    toastMsg(t('No se pudieron proponer frases: {msg}', { msg: e.message }), 'error');
  }
  renderNotebook();
}

// ---- Q6 · «Pedir al agente» en un campo del agente vacío ------------------------
async function fillFieldFromBook(fieldKey, chapter) {
  const f = fieldOf(fieldKey);
  if (!f || isCognitionField(f)) return;          // nunca en tus campos: la frontera IA / tú
  if (!(await needKey())) return;
  if (!segReady) { setStatus('El libro aún no está listo.'); return; }
  const scope = chapter || textChapter();
  nbFilling = `${fieldKey}|${chapter ?? ''}`;
  renderNotebook();
  try {
    const ps = passagesBudget(scope);
    const out = await LLM.chatStream({
      messages: [
        { role: 'system', content: `Rellenas el campo «${f.label}»${f.hint ? ` (${f.hint})` : ''} de la libreta de lectura de un usuario. Su objetivo: «${convo?.goal || ''}». Usa SOLO los PASAJES. Devuelve de 2 a 5 viñetas, una por línea, empezando por «- », concisas y cada una con la cita [[aN]] del pasaje en que se apoya. Escribe en el idioma de los pasajes. Si nada sirve para ese campo, responde solo: NADA` },
        { role: 'user', content: `PASAJES${scope ? ` (${scope})` : ''}:\n${ps.map(p => `[[${p.id}]] ${p.text}`).join('\n')}` },
      ],
      maxTokens: 800,
    });
    const items = String(out || '').split('\n')
      .map(l => l.replace(/^\s*[-*•]\s*/, '').trim())
      .filter(l => l && !/^NADA\.?$/i.test(l)).slice(0, 5);
    for (const it of items) await saveNote(fieldKey, it, extractCites(it, []), chapter ?? scope ?? currentChapter());
    if (!items.length) toastMsg(t('El agente no encontró nada para «{f}» en este tramo del libro.', { f: f.label }));
  } catch (e) {
    toastMsg(t('No se pudo pedir al agente: {msg}', { msg: e.message }), 'error');
  } finally {
    nbFilling = null;
    renderNotebook();
  }
}

// «3 notas · 1 por responder»: lo que queda por hacer en el capítulo se lee sin abrirlo
// (auditoría Q5). Lo pendiente va en texto y color, sin barra.
function chapterCount(list) {
  if (!list.length) return '';
  const pend = list.filter((n) => { const f = fieldOf(n.fieldKey); if (!f?.aiScaffold) return false; const qa = NB.parseQA(n.content); return qa.q && !qa.a; }).length;
  const total = list.length === 1 ? t('1 nota') : t('{n} notas', { n: list.length });
  return `<span class="ai-nb-chapter-n">${total}${pend ? ` · <span class="ai-nb-chapter-pend">${t('{n} por responder', { n: pend })}</span>` : ''}</span>`;
}

function renderNotebook() {
  // Conversación huérfana: su plantilla ya no existe (p. ej. tras consolidar a T1–T5).
  // No rompemos: avisamos y ofrecemos elegir un objetivo nuevo.
  if (convo && !template) {
    els.noteView.innerHTML = `
      <div class="ai-nb-orphan">
        <p>${t('Esta conversación usa una plantilla que ya no existe.')}</p>
        <button id="ai-nb-neworb" class="btn btn--primary primary-btn">${t('Elegir un objetivo')}</button>
      </div>`;
    els.noteView.querySelector('#ai-nb-neworb')?.addEventListener('click', openOnboarding);
    return;
  }
  if (!template) { els.noteView.innerHTML = ''; return; }
  const byField = {};
  for (const n of notes) (byField[n.fieldKey] ||= []).push(n);
  // Campos con notas que la plantilla ya no tiene (p. ej. «Highlights sueltos» de la
  // inmersiva): se siguen enseñando, las notas son del usuario.
  const legacy = Object.keys(byField).filter(k => !fieldOf(k))
    .map(k => ({ key: k, label: k === 'highlights' ? t('Highlights sueltos') : k, fill: 'agent' }));
  const fields = [...template.fields, ...legacy];
  const cur = currentChapter();
  const pending = NB.pendingPrompt(template, notes, { convoId: convo?.id, finished: bookFinished });

  let body = null;
  if (template.byChapter && (cur || notes.some(n => n.chapter))) {
    // La cubierta, los créditos, el índice… no son «Ahora» ni abren un grupo con líneas
    // vacías: no hay nada que apuntar de ellos (auditoría Q5; en T6 la «Cubierta» pintaba
    // cinco, tres de ellas «lo apunta el agente»).
    const curIsText = !!cur && !Retrieval.isBoilerplate(cur);
    const groups = NB.groupByChapter(notes, { order: tocLabels, current: curIsText ? cur : '' });
    // Se está añadiendo en un capítulo sin notas ni actual (p. ej. un fragmento de otro
    // capítulo llevado a la libreta): su grupo tiene que existir para enseñar el editor.
    if (nbAddChapter && !groups.some(g => g.chapter === nbAddChapter)) groups.unshift({ chapter: nbAddChapter, notes: [] });
    body = !groups.length ? null : groups.map((g) => {
      const isCur = curIsText && g.chapter === cur;
      const inner = fields.map((f) => {
        const list = g.notes.filter(n => n.fieldKey === f.key);
        const addingHere = addingField === f.key && nbAddChapter === g.chapter;
        if (!list.length && !isCur && !addingHere) return '';
        return fieldBlock(f, list, { chapter: g.chapter, pending: pending?.chapter === g.chapter ? pending : null });
      }).join('');
      const open = isCur || groups.length === 1 || nbOpenChapters.has(g.chapter) || nbAddChapter === g.chapter;
      return `
        <details class="ai-nb-chapter" data-chapter="${escapeHtml(g.chapter)}"${open ? ' open' : ''}>
          <summary>${icon('chevron-right', { size: 'sm' })}<span class="ai-nb-chapter-name">${escapeHtml(g.chapter || t('Sin capítulo'))}</span>${isCur ? `<span class="ai-nb-chapter-now">${t('Ahora')}</span>` : ''}${chapterCount(g.notes)}</summary>
          <div class="ai-nb-chapter-body">${inner}</div>
        </details>`;
    }).join('');
  }
  // Sin grupos (aún en la cubierta, sin notas): la libreta plana, con sus estados vacíos.
  if (body == null) body = fields.map(f => fieldBlock(f, byField[f.key] || [], { pending })).join('');

  const focus = captureNbDrafts();
  els.noteView.innerHTML = `
    <div class="ai-nb-goal"><span class="ai-nb-goal-label">${icon('target', { size: 'md' })} ${t('Objetivo')}</span><span class="ai-nb-goal-value">${escapeHtml(convo.goal)}</span></div>
    <div class="ai-nb-tpl">${escapeHtml(template.name)}</div>
    ${clipHtml()}
    ${tocaHtml(pending)}
    ${matrixOfferHtml()}
    ${deliverHtml()}
    <div class="ai-nb-fields">${body}</div>
  `;
  restoreNbDrafts(focus);
  // Menú ⋯ recién abierto: el foco entra en él (teclado y lectores de pantalla).
  if (nbMenu != null && nbMenuFocus) {
    nbMenuFocus = false;
    els.noteView.querySelector('.ai-nb-menu [role="menuitem"]')?.focus();
  }
}

function focusEditor() {
  setTimeout(() => els.noteView.querySelector('.ai-nb-editor .ai-nb-input')?.focus(), 0);
}

function onNotebookToggle(e) {
  const d = e.target;
  if (!d.classList?.contains('ai-nb-chapter')) return;
  const label = d.dataset.chapter || '';
  if (d.open) nbOpenChapters.add(label); else nbOpenChapters.delete(label);
}

// Menú ⋯ con teclado: flechas para moverse, Escape para cerrar y volver al ⋯ (P5 de la
// auditoría: tenía role="menu" pero no respondía a nada).
function onNotebookKey(e) {
  if (nbMenu == null) return;
  const menu = els.noteView.querySelector('.ai-nb-menu');
  if (!menu) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    const id = nbMenu;
    nbMenu = null; renderNotebook();
    els.noteView.querySelector(`.ai-nb-more[data-id="${id}"]`)?.focus();
    return;
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
  const items = [...menu.querySelectorAll('[role="menuitem"]')];
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(document.activeElement);
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
    : e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
  items[next].focus();
}

async function onNotebookClick(e) {
  const cite = e.target.closest('.ai-cite');
  if (cite) { navigateCite(cite.dataset.id); return; }
  // Un menú ⋯ abierto se cierra con cualquier clic fuera de él.
  if (nbMenu != null && !e.target.closest('.ai-nb-menu, .ai-nb-more')) {
    nbMenu = null; renderNotebook(); return;
  }

  // P43 · Matriz del capítulo terminado (va antes que «Te toca»: comparte sus clases de estilo).
  const mGo = e.target.closest('.ai-nb-matrix-go');
  if (mGo) { startMatrix(mGo.closest('.ai-nb-matrix').dataset.chapter); return; }
  const mSkip = e.target.closest('.ai-nb-matrix-skip');
  if (mSkip) {
    matrixSkipped.add(mSkip.closest('.ai-nb-matrix').dataset.chapter);
    matrixOffer = null;
    renderNotebook();
    return;
  }

  // «Te toca»
  const tocaSave = e.target.closest('.ai-nb-toca-save');
  if (tocaSave) {
    const box = tocaSave.closest('.ai-nb-toca');
    const input = box.querySelector('.ai-nb-toca-input');
    const val = input.value.trim();
    if (!val) { input.focus(); return; }
    const note = await saveNote(box.dataset.field, val, extractCites(val, []), box.dataset.chapter || currentChapter());
    forgetNbDraft(box);
    input.value = input.defaultValue;   // lo guardado ya no es borrador
    nbJustSaved = note.id;
    afterNoteSaved(note);
    renderNotebook();
    return;
  }
  const tocaSkip = e.target.closest('.ai-nb-toca-skip');
  if (tocaSkip) {
    const box = tocaSkip.closest('.ai-nb-toca');
    if (convo) NB.skipPrompt(convo.id, box.dataset.field, box.dataset.chapter);
    forgetNbDraft(box);
    nbJustSaved = null;
    renderNotebook();
    return;
  }

  const save = e.target.closest('.ai-nb-save');
  if (save) {
    const editor = save.closest('.ai-nb-editor');
    const val = editor.querySelector('.ai-nb-input').value.trim();
    const id = editor.dataset.id ? Number(editor.dataset.id) : null;
    const field = editor.dataset.field || null;
    let saved = null;
    if (id != null) {
      const note = notes.find(n => n.id === id);
      // HQ&A: el editor solo tiene la respuesta; se recompone la nota con su P/R.
      const content = editor.dataset.qa && note
        ? note.content.replace(/(\*\*(?:R|A):\*\*)[\s\S]*$/, `$1 ${val || answerBlank()}`)
        : val;
      if (content && note) {
        const cites = extractCites(content, note.sourceCfis);
        if (convo) await DB.updateNote(id, { content, sourceCfis: cites });
        note.content = content; note.sourceCfis = cites;
        saved = note;
      }
    } else if (val && field) {
      saved = await saveNote(field, val, extractCites(val, nbClipLoc ? [nbClipLoc] : []), nbAddChapter ?? currentChapter());
    }
    nbClipLoc = null;
    forgetNbDraft(editor);
    editor.querySelector('.ai-nb-input').value = editor.querySelector('.ai-nb-input').defaultValue;
    editingId = null; addingField = null; nbAddChapter = null;
    if (saved) afterNoteSaved(saved);
    renderNotebook();
    return;
  }
  const cancel = e.target.closest('.ai-nb-cancel');
  if (cancel) {
    const editor = cancel.closest('.ai-nb-editor');
    forgetNbDraft(editor);
    nbClipLoc = null;
    editor.querySelector('.ai-nb-input').value = editor.querySelector('.ai-nb-input').defaultValue;
    editingId = null; addingField = null; nbAddChapter = null; renderNotebook(); return;
  }

  const more = e.target.closest('.ai-nb-more');
  if (more) {
    const id = Number(more.dataset.id);
    nbMenu = nbMenu === id ? null : id;
    nbMenuFocus = nbMenu != null;
    renderNotebook();
    if (nbMenu == null) els.noteView.querySelector(`.ai-nb-more[data-id="${id}"]`)?.focus();
    return;
  }

  const edit = e.target.closest('.ai-nb-edit');
  if (edit) { editingId = Number(edit.dataset.id); addingField = null; nbMenu = null; renderNotebook(); focusEditor(); return; }

  const clipField = e.target.closest('.ai-nb-clip-field');
  if (clipField && nbClip) {
    const key = clipField.dataset.field;
    const chap = template.byChapter ? (nbClip.chapter || null) : null;
    addingField = key; nbAddChapter = chap; editingId = null;
    // El editor nace con la cita del fragmento; tu comentario va debajo.
    nbDrafts.set(`add|${key}|${chap ?? ''}`, `> ${nbClip.text}\n\n`);
    nbClipLoc = nbClip.loc;
    nbClip = null;
    renderNotebook();
    const ta = els.noteView.querySelector('.ai-nb-editor .ai-nb-input');
    if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    return;
  }
  if (e.target.closest('.ai-nb-clip-x')) { nbClip = null; renderNotebook(); return; }

  const fill = e.target.closest('.ai-nb-fill-btn');
  if (fill) { fillFieldFromBook(fill.dataset.fill, fill.dataset.chapter ?? null); return; }
  if (e.target.closest('.ai-nb-try')) { proposeHqaCandidates(); return; }
  const cand = e.target.closest('.ai-nb-cand');
  if (cand && nbCandidates) {
    const it = nbCandidates.items[Number(cand.dataset.i)];
    if (!it) return;
    nbCandidates.items = nbCandidates.items.filter(x => x !== it);
    if (!nbCandidates.items.length) nbCandidates = null;
    await generateHQA(it.text, anchors.get(it.id)?.cfi || it.id, { chapter: anchors.get(it.id)?.chapter });
    return;
  }

  const add = e.target.closest('.ai-nb-add, .ai-nb-slot:not(.is-locked):not(.is-agent-slot)');
  if (add) {
    addingField = add.dataset.field; nbAddChapter = add.dataset.chapter ?? null;
    editingId = null; nbMenu = null;
    renderNotebook(); focusEditor(); return;
  }

  const goto = e.target.closest('.ai-nb-goto');
  if (goto) { nbMenu = null; onCite(goto.dataset.cfi); return; }

  const review = e.target.closest('.ai-nb-review');
  if (review) { reviewNote(Number(review.dataset.id)); return; }

  const card = e.target.closest('.ai-nb-card');
  if (card) { cardFromNote(Number(card.dataset.id)); return; }

  const del = e.target.closest('.ai-nb-del');
  if (del) {
    const id = Number(del.dataset.id);
    notes = notes.filter(n => n.id !== id);
    if (convo) DB.deleteNote(id);
    nbMenu = null; if (nbJustSaved === id) nbJustSaved = null;
    renderNotebook();
    return;
  }

  const expand = e.target.closest('.ai-nb-expand');
  if (expand) { nbExpanded.add(expand.dataset.key); renderNotebook(); return; }

  if (e.target.closest('.ai-nb-deliver-btn')) { buildDeliverable(); return; }

  // Tocar el texto de una nota la edita (salvo enlaces, citas —ya atendidas arriba— y las
  // acciones de un diagrama, que las atiende diagram.js).
  const txt = e.target.closest('.ai-nb-note-text');
  if (txt && !e.target.closest('a, .ai-diagram-actions') && !window.getSelection()?.toString()) {
    editingId = Number(txt.dataset.id); addingField = null;
    renderNotebook(); focusEditor();
  }
}

// Tras guardar una nota: si su campo va al mazo (HQ&A), tu respuesta se vuelve tarjeta.
function afterNoteSaved(note) {
  if (fieldOf(note.fieldKey)?.toDeck) syncNoteCard(note);
}

// Añade (o actualiza, si ya existe la de esa nota) una tarjeta en el mazo «De tus
// subrayados» del libro. Devuelve true si la tarjeta es nueva.
async function pushCard(card) {
  const decks = await DB.getDecks(bookId).catch(() => []);
  const mine = (decks || []).find(d => d.source === 'highlights' && !d.deleted);
  if (!mine) {
    await DB.addDeck({ bookId, name: bookTitle || t('Libro'), cardType: card.type, scope: t('De tus subrayados'), source: 'highlights', cards: [card] });
    return true;
  }
  const cards = [...(mine.cards || [])];
  const i = card.noteUid ? cards.findIndex(c => c.noteUid === card.noteUid && !c.deleted) : -1;
  if (i >= 0) cards[i] = { ...cards[i], front: card.front, back: card.back, type: card.type };
  else cards.push(card);
  await DB.updateDeck(mine.id, { cards });
  return i < 0;
}

async function syncNoteCard(note) {
  if (!bookId) return;
  const { q, a, quote } = NB.parseQA(note.content);
  if (!q || !a) return;
  const isNew = await pushCard({ type: 'basic', front: q, back: a, chapter: note.chapter || '', quote, noteUid: note.uid || String(note.id) });
  if (isNew) toastMsg(t('Tu respuesta ya es una tarjeta: entra en tu próximo repaso.'));
}

async function cardFromNote(id) {
  const n = notes.find(x => x.id === id);
  nbMenu = null; renderNotebook();
  if (!n || !bookId) return;
  const qa = NB.parseQA(n.content);
  let card = qa.q && qa.a ? { type: 'basic', front: qa.q, back: qa.a, quote: qa.quote } : null;
  if (!card) {
    const plain = NB.plainText(n.content).slice(0, 600);
    if (LLM.hasKey()) {
      toastMsg(t('Creando la tarjeta…'));
      try {
        const raw = await LLM.chatStream({
          messages: [
            { role: 'system', content: 'Convierte esta nota de lectura en UNA tarjeta de estudio: una pregunta que se responda de memoria y su respuesta breve. En el idioma de la nota. Devuelve SOLO JSON: {"front":"<pregunta>","back":"<respuesta>"}' },
            { role: 'user', content: plain },
          ],
          maxTokens: 300,
        });
        const j = JSON.parse(String(raw || '').match(/\{[\s\S]*\}/)?.[0] || 'null');
        if (j?.front && j?.back) card = { type: 'basic', front: String(j.front).trim(), back: String(j.back).trim() };
      } catch { /* sin modelo: hueco determinista */ }
    }
    if (!card) {
      const front = clozeLongestWord(plain.slice(0, 320));
      if (front) card = { type: 'cloze', front, back: '' };
    }
  }
  if (!card) { toastMsg(t('No se pudo crear la tarjeta con esa nota.'), 'error'); return; }
  card.chapter = n.chapter || '';
  card.noteUid = n.uid || String(n.id);
  const isNew = await pushCard(card);
  toastMsg(isNew ? t('Tarjeta creada: entra en tu próximo repaso.') : t('Tarjeta actualizada.'));
}

// Pedir algo al agente desde la libreta: se ve en el chat, como cualquier turno.
async function askAgent(shown, ask) {
  showView('chat');
  if (busy) { setStatus('Espera a que termine la respuesta en curso.'); return; }
  if (!(await needKey())) return;
  if (!annotatedText) { setStatus('El libro aún no está listo.'); return; }
  await deliver(shown, ask, { showUser: true });
}

async function reviewNote(id) {
  const n = notes.find(x => x.id === id);
  if (!n) return;
  const f = fieldOf(n.fieldKey);
  const label = f?.label || n.fieldKey;
  nbMenu = null; nbJustSaved = null; renderNotebook();
  // T3: tras tu tesis, el agente da la suya para contrastar (primero tú, luego él).
  const contrast = template?.fields.some(x => x.after === n.fieldKey);
  const ask = `Revisa esta nota de mi libreta, del campo «${label}»${f?.ask ? ` (la pregunta era: «${f.ask}»)` : ''}.
MI NOTA:
${NB.plainText(n.content)}

Dime qué está bien y qué falta o flaquea, apoyándote en pasajes del libro con citas. No la reescribas por mí: como mucho, hazme una pregunta que me ayude a mejorarla.${contrast ? ' Después, da TU versión en 3 frases para que la contraste con la mía.' : ''}`;
  await askAgent(t('Revisa mi nota de «{f}»', { f: label }), ask);
}

async function buildDeliverable() {
  const d = template?.deliverable;
  if (!d || !convo) return;
  const what = NB.plainText(notes.find(n => n.fieldKey === d.what)?.content || '') || 'un plan de acción';
  const mine = template.fields.filter(f => isCognitionField(f) && !f.fromGoal).map((f) => {
    const list = notes.filter(n => n.fieldKey === f.key);
    if (!list.length) return '';
    return `## ${f.label}\n` + list.map(n => `- ${NB.plainText(n.content)}${n.chapter ? ` (${n.chapter})` : ''}`).join('\n');
  }).filter(Boolean).join('\n\n');
  const concepts = notes.filter(n => { const f = fieldOf(n.fieldKey); return f && !isCognitionField(f); })
    .map(n => `- ${NB.plainText(n.content)}`).join('\n');
  const ask = `Con MIS notas de la libreta, construye el entregable que pedí al empezar: «${what}». Mi problema: ${convo.goal}.

MIS NOTAS:
${mine}
${concepts ? `\nCONCEPTOS DEL LIBRO QUE APUNTÓ EL AGENTE:\n${concepts}\n` : ''}
Hazlo concreto y utilizable tal cual (casillas si es una checklist, pasos con plazos si es un plan). Apóyate en el libro con citas donde aporte. No inventes compromisos que no estén en mis notas; si falta algo importante, márcalo como pendiente.`;
  await askAgent(t('Monta mi entregable: {w}', { w: what.slice(0, 80) }), ask);
}

// ---- Helpers de render -----------------------------------------------------

function onMessagesClick(e) {
  const dg = e.target.closest('[data-dg-act="notebook"]');
  if (dg) { saveDiagramToNotebook(dg); return; }
  const cite = e.target.closest('.ai-cite');
  if (cite) navigateCite(cite.dataset.id);
}

// ---- Diagramas a la libreta ------------------------------------------------------------
// Un diagrama se guarda ÍNTEGRO (su bloque Mermaid), no resumido: la libreta pinta el mismo
// Markdown que el chat, así que se vuelve a ver dibujado, y al exportar viaja como bloque
// `mermaid` que Obsidian, GitHub o Notion dibujan solos.
const MERMAID_BLOCK = /```mermaid[^\n]*\n([\s\S]*?)```/g;

// Campo donde van: el primer campo de información de la plantilla (nunca uno de cognición:
// esos los escribe el usuario).
function diagramField() {
  return aiWritableFields(template).find(f => !isCognitionField(f)) || null;
}

function diagramNoteContent(code, cites, question) {
  const q = (question || '').replace(/\s+/g, ' ').trim();
  const title = q ? `**${t('Diagrama')}:** ${q.length > 140 ? q.slice(0, 139) + '…' : q}\n\n` : '';
  const chips = cites.length ? `\n${cites.map(id => `[[${id}]]`).join(' ')}` : '';
  return `${title}\`\`\`mermaid\n${code.trim()}\n\`\`\`${chips}`;
}

const noteHasDiagram = (code) => notes.some(n => (n.content || '').includes(code.trim()));

async function saveDiagramToNotebook(btn) {
  const fig = btn.closest('.ai-diagram');
  const code = diagramCode(fig);
  const field = template && diagramField();
  if (!code || !field) { btn.innerHTML = act('notebook', t('Elige un objetivo para tener libreta')); return; }
  if (noteHasDiagram(code)) { btn.innerHTML = act('check', t('Ya está en la libreta')); return; }
  btn.disabled = true;
  const chipsEl = fig.nextElementSibling?.matches('.ai-diagram-cites') ? fig.nextElementSibling : null;
  const cites = [...(chipsEl?.querySelectorAll('.ai-cite') || [])].map(c => c.dataset.id).filter(Boolean);
  const prev = fig.closest('.ai-msg')?.previousElementSibling;
  const question = prev?.classList.contains('ai-msg-user') ? prev.textContent : '';
  const content = diagramNoteContent(code, cites, question);
  await saveNote(field.key, content, extractCites(content, cites));
  renderNotebook();
  markNotebookUnread();
  btn.innerHTML = act('check', t('En la libreta'));
}

// Tras la extracción con IA de «A la libreta»: los diagramas de la respuesta que el modelo
// no guardó tal cual, se guardan aparte e íntegros. Devuelve cuántos.
async function saveAnswerDiagrams(answerText, question) {
  const field = diagramField();
  if (!field) return 0;
  let n = 0;
  for (const m of String(answerText || '').matchAll(MERMAID_BLOCK)) {
    const raw = m[1];
    const cites = [...new Set(raw.match(/a\d+/g) || [])].filter(id => anchors.has(id));
    const code = raw.replace(/\[\[a\d+\]\]/g, '').trim();
    if (!code || noteHasDiagram(code)) continue;
    const content = diagramNoteContent(code, cites, question);
    await saveNote(field.key, content, extractCites(content, cites));
    n++;
  }
  return n;
}

function navigateCite(id) {
  const a = anchors.get(id);
  if (!a) return;
  // EPUB → CFI (o href del capítulo si el CFI puntual falló); PDF → nº de página.
  // El texto del pasaje (del corpus indexado) permite resaltar el trozo exacto en PDF.
  // El índice se construye al preguntar; al pinchar una cita de una conversación
  // RESTAURADA aún no existe, y sin él no habría texto que resaltar.
  if (annotatedText) ensureIndex();
  const text = Retrieval.allPassages().find(p => p.id === id)?.text;
  onCite(a.cfi ?? a.href ?? a.page, text);
}

function appendBubble(role, text, asHtml) {
  const div = document.createElement('div');
  div.className = 'ai-msg ai-msg-' + role;
  div.innerHTML = `<div class="ai-bubble"><div class="ai-bubble-text"></div></div>`;
  const node = div.querySelector('.ai-bubble-text');
  // Markdown CRUDO de la respuesta (con sus `[[aN]]`): hace falta para repintar las citas
  // cuando el libro termina de segmentarse. Ver repaintCites().
  if (asHtml && role === 'assistant' && text) div.dataset.rawText = text;
  if (asHtml) node.innerHTML = renderWithCitations(text, anchors, { pending: !anchors.size });
  else node.textContent = text;
  els.messages.appendChild(div);
  if (asHtml && role === 'assistant' && text) addMessageActions(div, text, '');
  scrollDown();
  return div;
}

// Al abrir el panel se restaura la conversación (activateConvo → restoreChat) ANTES de que
// prepareBook() segmente el libro y llene `anchors`. renderWithCitations() con el mapa vacío
// no produce chips —y citeReplace() borra los `[[aN]]`—, así que las respuestas de una
// conversación restaurada se quedaban sin citas clicables para siempre. Aquí se repintan
// las burbujas que guardaron su markdown crudo, una vez las anclas existen.
function repaintCites() {
  if (!anchors.size) return;
  // La libreta también: sus citas se pintaron «pendientes» mientras no había anclas.
  if (template) renderNotebook();
  for (const div of els.messages.querySelectorAll('.ai-msg-assistant')) {
    const raw = div.dataset.rawText;
    if (!raw) continue;                       // en streaming o ya sin citas pendientes
    const text = div.querySelector('.ai-bubble-text');
    if (text) text.innerHTML = renderWithCitations(raw, anchors);
  }
}

function setStatus(s) {
  if (!els.status) return;
  els.status.textContent = t(s);
  // Cualquier mensaje transitorio (leyendo/generando/error) deja de ser 'idle' → visible.
  els.status.classList.remove('ai-status--idle');
  // Shimmer mientras el agente trabaja (mensajes que terminan en "…").
  els.status.classList.toggle('ai-status--busy', /…\s*$/.test(s));
}
function fitInput() {
  const el = els.input;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 160) + 'px';
}

function scrollDown() { if (els.messages) els.messages.scrollTop = els.messages.scrollHeight; }

// ---- Cupo de la demo ---------------------------------------------------------
// En PORCENTAJE, no en llamadas: lo que cuesta un turno cambia (una pregunta puede
// ser una llamada o cuatro si entra el camino agéntico), y un contador que baja a
// saltos se lee como un timo. El porcentaje significa lo mismo aunque mañana cambie
// la cuota o el coste de un turno.
//
// Umbral: nada hasta consumida la mitad. Enseñar un medidor a quien acaba de empezar
// solo transmite escasez, y la conversión a BYOK no se juega ahí — se juega cuando
// queda poco, que es cuando el aviso es un favor y no una presión.
const QUOTA_SHOW_AT = 50;   // % consumido a partir del cual aparece
const QUOTA_LOW_AT = 20;    // % restante por debajo del cual se avisa de verdad

function renderQuota() {
  if (!els.quota) return;
  const q = LLM.getQuota();
  if (!q || q.pct > 100 - QUOTA_SHOW_AT) { els.quota.hidden = true; return; }

  const low = q.pct <= QUOTA_LOW_AT;
  els.quota.hidden = false;
  els.quota.classList.toggle('ai-quota--low', low);
  els.quota.innerHTML = `
    <div class="ai-quota-bar"><span style="width:${q.pct}%"></span></div>
    <p class="ai-quota-txt">${q.pct > 0
      ? t('Te queda el {pct}% de la prueba gratuita.', { pct: q.pct })
      : t('Se acabó la prueba gratuita.')}
      <button type="button" class="ai-quota-link">${t('Usar mi propia API key')}</button></p>`;
  els.quota.querySelector('.ai-quota-link').addEventListener('click', () => AppSettings.open('agent'));
}

// Render del Markdown EN VIVO durante el streaming: la respuesta se ve ya formateada (negritas,
// listas, tablas, citas) antes de completarse, en vez de texto crudo hasta el final. Se coalesce
// a un frame (rAF) para no re-parsear en cada token; el Markdown incompleto (una tabla a medio
// construir, un bloque de código sin cerrar) se renderiza best-effort y se asienta al llegar el
// resto. El render final tras el streaming fija el texto completo.
//
// Que NO SALTE mientras se lee (sobre todo con un diagrama):
// - Solo se baja al final si el lector ya estaba abajo. Si ha subido a leer, se le deja ahí.
// - Un diagrama ya dibujado se repinta desde la caché EN EL MISMO FRAME (hydrateDiagrams pinta
//   los aciertos de caché sin esperar). Antes esperaba al frame siguiente y, en cada trozo, el
//   diagrama volvía un frame a su código —mucho más alto— y la página daba un salto.
// - Un bloque ```mermaid aún sin cerrar no se pinta línea a línea (crecía con cada línea y no
//   se podía dibujar): sale una caja fija «Dibujando el diagrama…» hasta que se cierra.
let liveRaf = 0;
function nearBottom() {
  const m = els.messages;
  return !m || m.scrollHeight - m.scrollTop - m.clientHeight < 48;
}
function openDiagramTail(text) {
  if (((text.match(/```/g) || []).length % 2) === 0) return -1;
  const i = text.lastIndexOf('```');
  return /^```mermaid/i.test(text.slice(i)) ? i : -1;
}
function renderStreaming(node, text) {
  if (liveRaf) return;
  liveRaf = requestAnimationFrame(() => {
    liveRaf = 0;
    const follow = nearBottom();
    const cut = openDiagramTail(text);
    node.innerHTML = renderWithCitations(cut < 0 ? text : text.slice(0, cut), anchors) +
      (cut < 0 ? '' : `<figure class="ai-diagram ai-diagram--drawing"><span class="ai-typing">${t('Dibujando el diagrama…')}</span></figure>`);
    hydrateDiagrams(node);
    if (follow) scrollDown();
  });
}
function cancelStreamingRender() { if (liveRaf) { cancelAnimationFrame(liveRaf); liveRaf = 0; } }
