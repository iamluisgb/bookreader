// Ajustes generales: overlay global de la app (ver decisión de diseño en BACKLOG,
// "Ajustes generales", hogar de P1–P3). Config que NO depende del libro abierto:
// el Agente (API key/modelo/auto-rellenar, antes en #ai-config del panel) y, en el
// futuro, Perfiles (P1), Plantillas (P2) y Datos/export-import (P3). Las settings de
// LECTURA (fuente/ancho/papel/brillo) NO viven aquí: siguen en la sidebar, contextual
// del libro. EXCEPCIÓN: el TEMA sí vive también aquí — tiñe toda la app (estantería,
// análisis, agente), no solo el libro; vive en ambos sitios y comparte fuente de verdad
// (settings.js sincroniza todos los .theme-btn).
//
// Patrón: overlay tipo #ai-onboarding, construido bajo demanda y montado en <body>.
// Punto de entrada desde la estantería y desde el pie de la sidebar. Al guardar la
// config del agente se emite 'appsettings:agent-saved' para que el panel se refresque.
import * as LLM from '../ai/llm.js';
import * as FeatureGuide from './feature-guide.js';
import * as Catalog from '../ai/catalog.js';
import { BLOCKS, objectiveTemplates } from '../ai/templates.js';
import * as CustomTpl from '../ai/custom-templates.js';
import * as DriveAuth from '../sync/drive-auth.js';
import * as DriveSync from '../sync/drive-sync.js';
import * as Drive from '../sync/drive-provider.js';
import * as SyncProvider from '../sync/provider.js';
import * as BRAuth from '../sync/bookreader-auth.js';
import * as SyncSwitch from '../sync/switch.js';
import * as Blobs from '../sync/blobs.js';
import * as SyncEngine from '../sync/engine.js';
import { unreachableHost } from '../sync/net.js';
import { BUILD } from '../build-stamp.js';
import * as Recovery from '../sync/recovery.js';
import * as Profiles from '../ai/profiles.js';
import * as Backup from '../backup.js';
import * as License from '../license.js';
import * as Storage from '../storage.js';
import * as Study from '../ai/study.js';
import { icon } from './icons.js';
import { escapeHtml } from './escape.js';
import { alertBox, choiceBox, confirmBox, formBox } from './dialog.js';
import { ago } from './when.js';
import { spaceHtml, paintBiggest } from './sync-space.js';
import { t, getLang, setLang } from '../i18n.js';
import { helpUrl, helpAttrs } from './help-link.js';
import * as Settings from '../settings.js';
import { loadAgentCss } from '../css-loader.js';

const SECTIONS = [
  { id: 'agent',     label: () => t('Agente'),     ico: 'sparkles' },
  { id: 'app',       label: () => t('Aplicación'), ico: 'gear' },
  { id: 'profiles',  label: () => t('Perfiles'),   ico: 'note' },
  { id: 'templates', label: () => t('Plantillas'), ico: 'note' },
  { id: 'data',      label: () => t('Datos'),      ico: 'share' },
  { id: 'license',   label: () => t('Licencia'),   ico: 'shield' },
  // Perfil público (experimento): solo con ?perfil-preview=1 (library/publish.js).
  { id: 'public',    label: () => t('Perfil público'), ico: 'globe', hidden: () => !perfilPreview() },
];
// La bandera la guarda publish.js al cargarse, pero ese módulo solo se carga desde el menú de una
// estantería: con `?perfil-preview=1` y Ajustes abierto antes, la sección no salía.
function perfilPreview() {
  try {
    const q = new URLSearchParams(location.search).get('perfil-preview');
    if (q === '1') Storage.set('perfil_preview', true);
    if (q === '0') Storage.remove('perfil_preview');
  } catch { /* sin localStorage */ }
  return Storage.get('perfil_preview', false) === true;
}
const visibleSections = () => SECTIONS.filter(s => !s.hidden || !s.hidden());

let overlay = null;
let tplDraft = null;    // borrador en edición de la sección Plantillas (null = lista)
let profDraft = null;   // borrador en edición de la sección Perfiles (null = lista)
// Pintor de la línea de diagnóstico de sync (sección Datos), vivo solo mientras
// esa sección está abierta: lo re-ejecuta cada cambio de estado del motor.
let syncDiagPainter = null;
window.addEventListener('bookreader:sync-status', () => { if (syncDiagPainter) syncDiagPainter(); });
// Ídem para «Texto para agentes» (Datos → Agentes): la cola de book-text.js avisa a cada libro.
let bookTextPainter = null;
window.addEventListener('bookreader:book-text-progress', () => { if (bookTextPainter) bookTextPainter(); });

const oneLine = (s) => (s || '').replace(/\s+/g, ' ').trim();

function ensureOverlay() {
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.id = 'app-settings';
  overlay.className = 'appset';
  overlay.style.display = 'none';
  overlay.innerHTML = `
    <div class="appset-card" role="dialog" aria-modal="true" aria-label="${t('Ajustes generales')}">
      <button class="appset-close" title="${t('Cerrar')}" aria-label="${t('Cerrar')}">${icon('xmark')}</button>
      <h2 class="appset-h2">${icon('gear', { size: 'lg' })} ${t('Ajustes generales')}</h2>
      <div class="appset-body">
        <nav class="appset-nav">
          ${visibleSections().map(s => `<button class="appset-nav-item" data-section="${s.id}">${icon(s.ico, { size: 'md' })}<span>${s.label()}</span></button>`).join('')}
          <button class="appset-nav-item appset-nav-guide" data-guide>${icon('help', { size: 'md' })}<span>${t('Guía rápida')}</span></button>
          <a class="appset-nav-item appset-nav-ext" href="${helpUrl()}" ${helpAttrs}>${icon('book', { size: 'md' })}<span>${t('Ayuda completa')}</span></a>
        </nav>
        <div class="appset-content"></div>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  // Cerrar: botón, click en el fondo, Escape.
  overlay.querySelector('.appset-close').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => {
    // El historial se apila encima y gestiona su propio Escape (retroceder/cerrar).
    if (e.key === 'Escape' && overlay.style.display !== 'none' && !historyIsOpen()) close();
  });

  overlay.querySelector('.appset-nav').addEventListener('click', (e) => {
    // P30 F4: la guía rápida no es una sección, es un overlay propio apilado encima.
    const g = e.target.closest('[data-guide]');
    if (g) { FeatureGuide.open(); return; }
    const b = e.target.closest('.appset-nav-item');
    if (b) selectSection(b.dataset.section);
  });
  return overlay;
}

function selectSection(id) {
  syncDiagPainter = null; // la sección anterior dejó de estar abierta
  bookTextPainter = null;
  overlay.querySelectorAll('.appset-nav-item').forEach(b =>
    b.classList.toggle('active', b.dataset.section === id));
  const content = overlay.querySelector('.appset-content');
  if (id === 'templates') { tplDraft = null; renderTemplates(content); return; }
  if (id === 'profiles') { profDraft = null; renderProfiles(content); return; }
  if (id === 'public') { content.innerHTML = ''; import('../library/publish.js').then(m => m.renderSettings(content)); return; }
  content.innerHTML = renderSection(id);
  if (id === 'agent') wireAgent(content);
  if (id === 'app') wireApp(content);
  if (id === 'data') wireData(content);
  if (id === 'license') wireLicense(content);
}

function renderSection(id) {
  if (id === 'agent') return agentHtml();
  if (id === 'app') return appHtml();
  if (id === 'data') return dataHtml();
  if (id === 'license') return licenseHtml();
  return '';
}

function modelDatalist(models) {
  return models.map(m => `<option value="${escapeHtml(m)}"></option>`).join('');
}

// ---- Selector de modelo ------------------------------------------------------
// Sustituye al muro de chips: con OpenRouter, "Descubrir" devolvía 337 ids pelados,
// que no sirven para elegir. Aquí hay buscador, nombre legible y capacidades, y el
// slot de VISIÓN solo ofrece modelos que aceptan imágenes — el error de poner ahí un
// modelo ciego dejaba de notarse hasta pulsar "Explicar lo que veo", semanas después.
//
// Tres fuentes, en orden de calidad, y siempre se dice cuál se usó:
//   1. models.dev (nombres + capacidades + precio, sin necesitar la key)
//   2. GET /models del proveedor (solo ids; lo único que hay en un endpoint propio)
//   3. los modelos curados del preset (nan: su /models está bloqueado por CORS)
async function fetchPickerModels(provider, { baseUrl, key }) {
  if (Catalog.has(provider)) {
    const models = await Catalog.modelsFor(provider);
    if (models.length) return { models, source: 'catalog' };
  }
  if (!provider || provider.discover !== false) {
    try {
      const ids = await LLM.listModels({ baseUrl, key });
      if (ids.length) return { models: ids.map(id => ({ id, name: id })), source: 'provider' };
    } catch (e) { /* CORS o key inválida: quedan los curados */ }
  }
  const curated = (provider && provider.models) || [];
  // nan: su lista viene del gateway (con CORS). Primero los probados; los nuevos, marcados.
  if (provider?.catalogUrl) {
    // null = el gateway no respondió y nunca lo hizo: se dice «verificados», no «de nan».
    const got = await LLM.refreshProviderCatalog(provider);
    const extra = LLM.untestedModels(provider);
    if (got) {
      return {
        models: [...curated.map(id => ({ id, name: id })), ...extra.map(id => ({ id, name: t('{id} · nuevo, sin probar', { id }) }))],
        source: 'gateway',
      };
    }
  }
  return { models: curated.map(id => ({ id, name: id })), source: 'preset' };
}

const SOURCE_NOTE = {
  catalog: () => t('Catálogo de models.dev — nombres y capacidades. No se envía nada tuyo.'),
  provider: () => t('Lista que devuelve tu proveedor.'),
  preset: () => t('Modelos verificados por nosotros: este proveedor no deja consultar su lista desde el navegador.'),
  gateway: () => t('Modelos de nan, actualizados cada pocas horas. Los «sin probar» son nuevos: puede que tu cuenta no tenga acceso.'),
};

// `need`: 'text' | 'vision'. En visión se filtra a los que aceptan imágenes; solo se
// puede filtrar con metadatos, así que con las otras dos fuentes se ofrecen todos.
function openModelPicker({ provider, need, current, baseUrl, key }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'dlg-overlay mp-overlay';
    overlay.innerHTML = `
      <div class="dlg-card mp-card" role="dialog" aria-modal="true" aria-label="${t('Elegir modelo')}">
        <h2 class="dlg-title">${t('Elegir modelo')}</h2>
        <input id="mp-search" class="appset-input" type="search" autocomplete="off" spellcheck="false"
          placeholder="${t('Buscar por nombre o id…')}" aria-label="${t('Buscar modelo')}">
        <p class="appset-muted mp-source">${t('Cargando…')}</p>
        <div class="mp-list" id="mp-list"></div>
        <div class="dlg-actions"><button class="dlg-btn dlg-cancel mp-cancel">${t('Cancelar')}</button></div>
      </div>`;
    document.body.appendChild(overlay);

    const done = (value) => {
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    document.addEventListener('keydown', onKey, true);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) done(null); });
    overlay.querySelector('.mp-cancel').addEventListener('click', () => done(null));

    const listEl = overlay.querySelector('#mp-list');
    const srcEl = overlay.querySelector('.mp-source');
    const search = overlay.querySelector('#mp-search');
    let all = [];

    const money = (n) => n == null ? '' : (n < 1 ? n.toFixed(2) : String(Math.round(n))) + ' $/M';
    const paint = () => {
      const q = search.value.trim().toLowerCase();
      const list = all.filter(m => !q || m.id.toLowerCase().includes(q) || (m.name || '').toLowerCase().includes(q));
      if (!list.length) {
        listEl.innerHTML = `<p class="appset-muted mp-empty">${t('Ningún modelo coincide.')}</p>`;
        return;
      }
      listEl.innerHTML = list.slice(0, 300).map(m => {
        const tags = [
          m.tools ? `<span class="mp-tag">${t('herramientas')}</span>` : '',
          m.vision ? `<span class="mp-tag">${t('imágenes')}</span>` : '',
          m.contextK ? `<span class="mp-tag">${m.contextK}K</span>` : '',
          m.costIn != null ? `<span class="mp-tag mp-cost">${escapeHtml(money(m.costIn))}</span>` : '',
        ].join('');
        return `<button type="button" class="mp-item${m.id === current ? ' active' : ''}" data-id="${escapeHtml(m.id)}">
          <span class="mp-name">${escapeHtml(m.name || m.id)}</span>
          <span class="mp-id">${escapeHtml(m.id)}</span>
          ${tags ? `<span class="mp-tags">${tags}</span>` : ''}
        </button>`;
      }).join('');
    };

    listEl.addEventListener('click', (e) => {
      const it = e.target.closest('.mp-item');
      if (it) done(it.dataset.id);
    });
    search.addEventListener('input', paint);

    fetchPickerModels(provider, { baseUrl, key }).then(({ models, source }) => {
      const filtered = (need === 'vision' && source === 'catalog') ? models.filter(m => m.vision) : models;
      all = filtered;
      srcEl.textContent = SOURCE_NOTE[source]();
      paint();
      search.focus();
    }).catch((e) => {
      srcEl.classList.add('is-error');
      srcEl.textContent = t('No se pudo cargar la lista: {msg}', { msg: e.message });
      listEl.innerHTML = '';
    });
  });
}

// Bloque de la demo self-service (F3), común a las dos vistas.
function demoBlockHtml() {
  if (LLM.hasKey()) return '';
  return `
    <div class="appset-demo">
      <button id="appset-demo-btn" class="btn btn--primary primary-btn appset-save">${icon('sparkles', { size: 'md' })} ${t('Probar la demo (sin API key)')}</button>
      <p class="appset-muted">${t('Un cupo de llamadas de prueba con el modelo de la casa, sin registro. Cuando se acabe, pon tu propia key (BYOK) — o configúrala ya abajo.')}</p>
      <p class="appset-model-hint" id="appset-demo-hint" hidden></p>
    </div>`;
}

// Traspaso de la demo a otro dispositivo (F3.1). El token se enseña como "API key" copiable
// —es la única forma de llevarse la demo a otro dispositivo a mano— pero siempre JUNTO a su
// Base URL: pegarlo suelto contra otro proveedor es el 401 de siempre, así que la fila nunca
// viaja sin la advertencia. Sin esto la demo se queda encerrada donde se emitió: pedir otra
// desde el móvil da `demo_already_granted`, porque el gateway cuenta 1 demo por RED y día y
// el móvil está en la misma wifi que el portátil.
function demoTransferHtml() {
  if (!LLM.canTransferDemo()) return '';
  const manual = [
    ['Base URL', 'appset-xfer-base'],
    ['API key', 'appset-xfer-token'],
    [t('Modelo'), 'appset-xfer-model'],
  ].map(([label, id]) => `
      <label class="appset-label" for="${id}">${escapeHtml(label)}</label>
      <div class="appset-model-row">
        <input id="${id}" class="appset-input" readonly value="" spellcheck="false" />
        <button type="button" class="appset-discover appset-copy" data-copy="${id}">${t('Copiar')}</button>
      </div>`).join('');
  return `
    <div class="appset-xfer">
      <button type="button" id="appset-xfer-btn" class="appset-viewlink" aria-expanded="false" aria-controls="appset-xfer-panel">
        ${icon('share', { size: 'sm' })} ${t('Usar esta demo en otro dispositivo')}
      </button>
      <div class="appset-xfer-panel" id="appset-xfer-panel" hidden>
        <p class="appset-muted">${t('Abre este enlace en el otro dispositivo y la demo queda lista allí. El cupo es del enlace, no del dispositivo: los dos gastan de la misma bolsa.')}</p>
        <div class="appset-model-row">
          <input id="appset-xfer-url" class="appset-input" readonly value="" spellcheck="false" />
          <button type="button" class="appset-discover appset-copy" data-copy="appset-xfer-url">${t('Copiar')}</button>
        </div>
        <button type="button" id="appset-xfer-share" class="appset-discover appset-xfer-share" hidden>${icon('share', { size: 'sm' })} ${t('Compartir…')}</button>
        <p class="appset-model-hint" id="appset-xfer-hint" hidden></p>
        <p class="appset-muted appset-xfer-manual-intro">${t('O cópialo a mano: la API key no sirve sola — solo funciona contra esta Base URL. Los tres campos van juntos, en Ajustes → Agente del otro dispositivo.')}</p>
        ${manual}
        <p class="appset-privacy">${icon('shield', { size: 'sm' })} ${t('El enlace lleva tu token: quien lo tenga puede gastarte el cupo. Mándalo solo a tus dispositivos.')}</p>
      </div>
    </div>`;
}

// Borrador que sobrevive al cambio de vista: sin esto, pulsar "Opciones avanzadas"
// después de pegar una API key larga la tira a la basura.
let agentDraft = null;

// La key de la demo NO se enseña: es un token nuestro, no algo que el usuario haya
// escrito ni pueda reutilizar (ADR-021: "no ve token ni URLs"). Enseñarlo además
// invitaba a guardarlo contra otro proveedor → 401 "API key inválida" al preguntar.
function draftKey() {
  if (agentDraft && agentDraft.key != null) return agentDraft.key;
  return LLM.isDemo() ? '' : LLM.getKey();
}
function draftProvider() {
  if (agentDraft && agentDraft.provider) return agentDraft.provider;
  const cur = LLM.currentProvider();
  return cur ? cur.id : '';
}

// Fila de key revelable (las dos vistas del Agente y la Licencia). En password a secas la
// key era invisible e incopiable: quien la recibe pegada —por ejemplo un token de demo— no
// puede verificar que la copió entera ni llevarla a otro dispositivo. El ojo revela; el
// Copiar va siempre, revelada o no. La licencia comparte patrón: su clave también llega
// por email y hay que poder rescatarla tras limpiar el navegador.
function keyRowHtml(id, value, placeholder) {
  return `
    <div class="appset-model-row appset-key-row">
      <input id="${id}" class="appset-input" type="password" placeholder="${escapeHtml(placeholder)}" autocomplete="off" value="${escapeHtml(value)}" />
      <button type="button" class="appset-discover appset-key-eye" data-eye="${id}" aria-label="${t('Ver la key')}" title="${t('Ver la key')}">${icon('eye', { size: 'md' })}</button>
      <button type="button" class="appset-discover appset-copy" data-copy="${id}">${icon('copy', { size: 'sm' })} ${t('Copiar')}</button>
    </div>`;
}

function apiKeyRowHtml() {
  return keyRowHtml('appset-key', draftKey(), 'sk-...');
}

// Ojo + Copiar de las filas de key (Agente y Licencia) y Copiar de las filas del traspaso
// de la demo: un solo binder para todos los .appset-copy de la sección, que antes vivía
// dentro de wireDemoTransfer y no llegaba a la fila de key cuando no había demo.
function wireKeyAndCopy(content) {
  content.querySelectorAll('.appset-key-eye').forEach((eye) => {
    const input = content.querySelector('#' + eye.dataset.eye);
    if (!input) return;
    eye.addEventListener('click', () => {
      const ver = input.type === 'password';
      input.type = ver ? 'text' : 'password';
      eye.innerHTML = icon(ver ? 'eye-off' : 'eye', { size: 'md' });
      eye.setAttribute('aria-label', t(ver ? 'Ocultar la key' : 'Ver la key'));
      eye.title = t(ver ? 'Ocultar la key' : 'Ver la key');
    });
  });
  content.querySelectorAll('.appset-copy').forEach((b) => {
    b.addEventListener('click', async () => {
      const el = content.querySelector('#' + b.dataset.copy);
      if (!el) return;
      const antes = b.textContent;
      try {
        await navigator.clipboard.writeText(el.value);
      } catch {
        el.select();
        try { document.execCommand('copy'); } catch { b.textContent = t('Error'); setTimeout(() => { b.textContent = antes; }, 1500); return; }
      }
      b.textContent = t('Copiado');
      setTimeout(() => { b.textContent = antes; }, 1500);
    });
  });
}

// ---- Vista SIMPLE: proveedor + key. El modelo lo elegimos nosotros -------------
// No hay ni un campo cuyo valor haya que buscar en la documentación del proveedor.
function agentSimpleHtml() {
  const curId = draftProvider() || LLM.allProviders()[0].id;
  const provOpts = LLM.allProviders().map(p =>
    `<option value="${p.id}"${p.id === curId ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('');
  const demoNote = LLM.isDemo()
    ? `<p class="appset-muted appset-demo-on">${icon('sparkles', { size: 'sm' })} ${t('Ahora mismo estás usando la demo. Elige un proveedor y pega tu key para seguir sin cupo.')}</p>`
    : '';
  return `<div class="appset-section">
    <h3 class="appset-h3">${t('Agente')}</h3>
    ${demoBlockHtml()}
    ${demoNote}
    ${demoTransferHtml()}
    <label class="appset-label" for="appset-provider">${t('Proveedor')}</label>
    <select id="appset-provider" class="appset-input">${provOpts}</select>
    <label class="appset-label" for="appset-key">API key</label>
    ${apiKeyRowHtml()}
    <p class="appset-muted" id="appset-simple-model"></p>
    <p class="appset-model-hint" id="appset-simple-hint" hidden></p>
    <label class="appset-check"><input type="checkbox" id="appset-auto"${LLM.getAutoExtract() ? ' checked' : ''} /> ${t('Rellenar la libreta automáticamente')}</label>
    <label class="appset-check"><input type="checkbox" id="appset-readnb"${LLM.getReadNotebook() ? ' checked' : ''} /> ${t('Que el agente lea lo que escribo en la libreta')}</label>
    <button id="appset-save" class="btn btn--primary primary-btn appset-save">${t('Guardar')}</button>
    <p class="appset-saved" id="appset-saved" hidden>${icon('check', { size: 'sm' })} ${t('Guardado')}</p>
    <p class="appset-privacy">${icon('shield', { size: 'sm' })} ${t('Tu API key se guarda solo en este navegador. Para responder, el contenido del libro se envía al proveedor que configures.')}</p>
    <p class="appset-help-link">${icon('book', { size: 'sm' })} <a href="${helpUrl('guias/set-up-ai-key/')}" ${helpAttrs}>${t('Ayuda: configura el agente')}</a></p>
    <button type="button" id="appset-agent-advanced" class="appset-viewlink">${t('Opciones avanzadas')} ${icon('chevron-down', { size: 'sm' })}</button>
  </div>`;
}

function agentHtml() {
  if (!LLM.isAdvanced() && LLM.canUseSimple()) return agentSimpleHtml();
  const cur = LLM.currentProvider();
  const curId = draftProvider();
  const provOpts = LLM.allProviders().map(p =>
    `<option value="${p.id}"${curId === p.id ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')
    + `<option value="custom"${curId ? '' : ' selected'}>${t('Personalizado')}</option>`;
  const suggested = (cur || LLM.allProviders()[0]).models;
  const demoBlock = demoBlockHtml();
  return `<div class="appset-section">
    <h3 class="appset-h3">${t('Agente')}</h3>
    ${LLM.canUseSimple() ? `<button type="button" id="appset-agent-simple" class="appset-viewlink">${icon('chevron-left', { size: 'sm' })} ${t('Vista simple')}</button>` : ''}
    ${demoBlock}
    ${demoTransferHtml()}
    <label class="appset-label" for="appset-provider">${t('Proveedor')}</label>
    <select id="appset-provider" class="appset-input">${provOpts}</select>
    <label class="appset-label" for="appset-baseurl">Base URL (endpoint OpenAI-compatible)</label>
    <input id="appset-baseurl" class="appset-input" value="${escapeHtml(LLM.getBaseUrl())}" placeholder="https://…/v1" autocomplete="off" spellcheck="false" />
    <div id="appset-prov-manage" class="appset-prov"></div>
    <label class="appset-label" for="appset-model">${t('Modelo')}</label>
    <div class="appset-model-row">
      <input id="appset-model" class="appset-input" list="appset-model-list" value="${escapeHtml(LLM.getModel())}" placeholder="id-del-modelo" autocomplete="off" spellcheck="false" />
      <button type="button" id="appset-model-discover" class="appset-discover" data-slot="appset-model" data-need="text">${t('Elegir…')}</button>
      <button type="button" id="appset-probe-model" class="appset-discover" data-kind="text" data-for="appset-model">${t('Probar')}</button>
    </div>
    <datalist id="appset-model-list">${modelDatalist(suggested)}</datalist>
    <div id="appset-model-chips" class="appset-chips"></div>
    <p class="appset-muted appset-model-manual">${t('Escribe el id del modelo a mano o elige uno de los sugeridos. «Elegir…» abre la lista del proveedor cuando se puede consultar.')}</p>
    <p id="appset-model-hint" class="appset-model-hint" hidden></p>
    <label class="appset-label" for="appset-vmodel">${t('Modelo de visión (opcional)')}</label>
    <div class="appset-model-row">
      <input id="appset-vmodel" class="appset-input" value="${escapeHtml(LLM.getVisionModel())}" placeholder="p. ej. deepseek-v4-flash" autocomplete="off" spellcheck="false" />
      <button type="button" id="appset-pick-appset-vmodel" class="appset-discover" data-slot="appset-vmodel" data-need="vision">${t('Elegir…')}</button>
      <button type="button" id="appset-probe-appset-vmodel" class="appset-discover" data-kind="vision" data-for="appset-vmodel">${t('Probar')}</button>
    </div>
    <p id="appset-probe-appset-vmodel-hint" class="appset-model-hint" hidden></p>
    <p class="appset-muted">${t('Para explicar figuras y páginas de un libro (multimodal). Vacío = se usa el modelo de visión recomendado del proveedor (en nan, <code>deepseek-v4-flash</code>). Si escribes un valor, ese manda: usa uno que interprete imágenes o la llamada fallará.')}</p>
    <label class="appset-label" for="appset-smodel">${t('Modelo de transcripción (opcional)')}</label>
    <div class="appset-model-row">
      <input id="appset-smodel" class="appset-input" value="${escapeHtml(LLM.getSttModel())}" placeholder="p. ej. whisper" autocomplete="off" spellcheck="false" />
      <button type="button" id="appset-probe-appset-smodel" class="appset-discover" data-kind="stt" data-for="appset-smodel">${t('Probar')}</button>
    </div>
    <p id="appset-probe-appset-smodel-hint" class="appset-model-hint" hidden></p>
    <p class="appset-muted">${t('Para dictar tu explicación en el modo Feynman. Acierta bastante más que el dictado del navegador con vocabulario técnico y no se corta solo en el móvil, pero envía el audio a tu proveedor y gasta tokens. Vacío = se usa el dictado del navegador.')}</p>
    <label class="appset-label" for="appset-lmodel">${t('Modelo rápido (opcional)')}</label>
    <div class="appset-model-row">
      <input id="appset-lmodel" class="appset-input" value="${escapeHtml(LLM.getLiteModelSetting())}" placeholder="${escapeHtml(t('vacío = automático'))}" autocomplete="off" spellcheck="false" />
      <button type="button" id="appset-pick-appset-lmodel" class="appset-discover" data-slot="appset-lmodel" data-need="text">${t('Elegir…')}</button>
      <button type="button" id="appset-probe-appset-lmodel" class="appset-discover" data-kind="text" data-for="appset-lmodel">${t('Probar')}</button>
    </div>
    <p id="appset-probe-appset-lmodel-hint" class="appset-model-hint" hidden></p>
    <p class="appset-muted">${t('Para las llamadas auxiliares del agente (preparar búsquedas, puntuar capítulos): un modelo pequeño responde igual de bien y mucho más rápido. Vacío = automático (en nan usa <code>deepseek-v4-flash</code>; en otros proveedores, el modelo principal).')}</p>
    <label class="appset-label" for="appset-key">API key</label>
    ${apiKeyRowHtml()}
    <label class="appset-check"><input type="checkbox" id="appset-auto"${LLM.getAutoExtract() ? ' checked' : ''} /> ${t('Rellenar la libreta automáticamente')}</label>
    <label class="appset-check"><input type="checkbox" id="appset-readnb"${LLM.getReadNotebook() ? ' checked' : ''} /> ${t('Que el agente lea lo que escribo en la libreta')}</label>
    <button id="appset-save" class="btn btn--primary primary-btn appset-save">${t('Guardar')}</button>
    <p class="appset-saved" id="appset-saved" hidden>${icon('check', { size: 'sm' })} ${t('Guardado')}</p>
    <p class="appset-privacy">${icon('shield', { size: 'sm' })} ${t('Tu API key se guarda solo en este navegador. Para responder, el contenido del libro se envía al proveedor que configures.')}</p>
    <p class="appset-help-link">${icon('book', { size: 'sm' })} <a href="${helpUrl('guias/set-up-ai-key/')}" ${helpAttrs}>${t('Ayuda: configura el agente')}</a></p>
  </div>`;
}

// Cambio de vista simple ↔ avanzada. Arrastra lo tecleado (proveedor y key) para que
// cruzar no cueste volver a escribirlo, y re-renderiza la sección entera.
function wireAgentViewSwitch(content) {
  const go = (advanced) => {
    agentDraft = {
      provider: content.querySelector('#appset-provider')?.value || '',
      key: content.querySelector('#appset-key')?.value ?? null,
    };
    if (agentDraft.provider === 'custom') agentDraft.provider = '';
    LLM.setAdvanced(advanced);
    selectSection('agent');
  };
  content.querySelector('#appset-agent-advanced')?.addEventListener('click', () => go(true));
  content.querySelector('#appset-agent-simple')?.addEventListener('click', () => go(false));
}

// ---- Vista SIMPLE ------------------------------------------------------------
function wireAgentSimple(content) {
  wireDemoButton(content);
  wireDemoTransfer(content);
  wireAgentViewSwitch(content);
  const prov = content.querySelector('#appset-provider');
  const note = content.querySelector('#appset-simple-model');

  // Se dice qué modelo se va a usar aunque no se pueda elegir aquí: "no lo eliges"
  // no debe significar "no sabes qué está pasando".
  const paintNote = () => {
    const d = LLM.presetDefaults(prov.value);
    if (!d) { note.textContent = ''; return; }
    note.textContent = d.visionModel
      ? t('Usaremos {model} para responder y {vision} para las figuras. Puedes cambiarlo en las opciones avanzadas.', { model: d.model, vision: d.visionModel })
      : t('Usaremos {model}. Puedes cambiarlo en las opciones avanzadas.', { model: d.model });
  };
  prov.addEventListener('change', paintNote);
  paintNote();

  const hint = content.querySelector('#appset-simple-hint');

  content.querySelector('#appset-save').addEventListener('click', () => {
    const d = LLM.presetDefaults(prov.value);
    if (!d) return;
    const key = content.querySelector('#appset-key').value.trim();

    // Con la demo activa, el campo de key sale VACÍO (el token no se enseña) y el
    // desplegable marca un proveedor cualquiera. Guardar tal cual apuntaba el token
    // del gateway a ese proveedor: la primera pregunta moría con "API key inválida
    // (401)" y el usuario creía que la key de la demo estaba rota. Sin key escrita no
    // hay proveedor al que cambiar: se conserva la demo y se guarda lo que sí es suyo.
    if (!key && LLM.isDemo()) {
      LLM.setAutoExtract(content.querySelector('#appset-auto').checked);
    { const rn = content.querySelector('#appset-readnb'); if (rn) LLM.setReadNotebook(rn.checked); }
      if (hint) {
        hint.hidden = false;
        hint.textContent = t('Sigues con la demo. Para cambiar de proveedor, pega su API key aquí.');
      }
      return;
    }
    if (hint) hint.hidden = true;

    LLM.setKey(key);
    LLM.setBaseUrl(d.baseUrl);
    LLM.setModel(d.model);
    LLM.setVisionModel(d.visionModel);
    LLM.setLiteModel(d.liteModel);
    // El dictado por proveedor es opcional y su id NO es portable entre proveedores: el
    // alias de la demo (`bookreader-voice`) o el `whisper` de otro no existen aquí, y
    // heredarlos rompería el micro en cuanto se cambia de proveedor. Vacío = dictado del
    // navegador, que funciona siempre; quien quiera el suyo lo escribe en avanzadas.
    LLM.setSttModel('');
    LLM.setAutoExtract(content.querySelector('#appset-auto').checked);
    { const rn = content.querySelector('#appset-readnb'); if (rn) LLM.setReadNotebook(rn.checked); }
    agentDraft = null;
    const ok = content.querySelector('#appset-saved');
    if (ok) { ok.hidden = false; setTimeout(() => { ok.hidden = true; }, 1800); }
    window.dispatchEvent(new CustomEvent('appsettings:agent-saved'));
  });
}

// F3 · demo self-service: pide token al gateway, autoconfigura y refresca la sección.
function wireDemoButton(content) {
  const demoBtn = content.querySelector('#appset-demo-btn');
  if (demoBtn) demoBtn.addEventListener('click', async () => {
    const hint = content.querySelector('#appset-demo-hint');
    demoBtn.disabled = true;
    hint.hidden = false; hint.classList.remove('is-error');
    hint.textContent = t('Creando tu demo…');
    try {
      const r = await LLM.requestDemoToken();
      window.dispatchEvent(new CustomEvent('appsettings:agent-saved'));
      selectSection('agent');   // re-render: campos rellenos, botón fuera
      const ok = overlay.querySelector('#appset-saved');
      if (ok) { ok.hidden = false; setTimeout(() => { ok.hidden = true; }, 2500); }
      void r;
    } catch (e) {
      hint.classList.add('is-error');
      hint.textContent = t('No se pudo activar la demo: {msg}', { msg: e.message });
      demoBtn.disabled = false;
    }
  });
}

// F3.1 · Traspaso de la demo. El enlace se compone al ABRIR el panel, no al pintar la
// sección: así refleja el token vivo aunque la demo se haya pedido hace un momento en
// esta misma pantalla.
function wireDemoTransfer(content) {
  const btn = content.querySelector('#appset-xfer-btn');
  if (!btn) return;
  const panel = content.querySelector('#appset-xfer-panel');
  const hint = content.querySelector('#appset-xfer-hint');
  const share = content.querySelector('#appset-xfer-share');
  const url = content.querySelector('#appset-xfer-url');

  const set = (id, v) => { const el = content.querySelector('#' + id); if (el) el.value = v; };

  btn.addEventListener('click', async () => {
    const abrir = panel.hidden;
    panel.hidden = !abrir;
    btn.setAttribute('aria-expanded', String(abrir));
    if (!abrir) return;

    url.value = LLM.demoTransferUrl();
    set('appset-xfer-base', LLM.getBaseUrl());
    set('appset-xfer-token', LLM.getKey());
    set('appset-xfer-model', LLM.getModel());
    // navigator.share es el camino real entre dispositivos propios (AirDrop, la app de
    // mensajería de turno). No está en escritorio: allí queda el botón de copiar.
    if (navigator.share) share.hidden = false;

    // El cupo se consulta al gateway (`/quota`, no gasta llamada) en vez de fiarse del
    // que hay guardado: el número que se va a compartir tiene que ser el de verdad, y
    // el local puede venir de la última respuesta de hace días.
    hint.hidden = false;
    hint.classList.remove('is-error');
    hint.textContent = t('Comprobando el cupo…');
    try {
      const q = await LLM.fetchDemoQuota();
      hint.textContent = Number(q.remaining) > 0
        ? t('Quedan {n} de {total} preguntas en esta demo.', { n: q.remaining, total: q.quota })
        : t('Esta demo está agotada: el enlace no le servirá de nada al otro dispositivo.');
    } catch (e) {
      hint.classList.add('is-error');
      hint.textContent = t('No se pudo comprobar el cupo: {msg}', { msg: e.message });
    }
  });

  share?.addEventListener('click', () => {
    navigator.share({ title: 'bookreader', url: url.value }).catch(() => { /* cancelado */ });
  });
}

// Punto de entrada de la sección: cada vista tiene su cableado. La avanzada es el
// formulario de siempre; la simple, un subconjunto que no comparte casi ningún campo.
function wireAgent(content) {
  wireKeyAndCopy(content);
  if (content.querySelector('#appset-simple-model')) return wireAgentSimple(content);
  return wireAgentAdvanced(content);
}

// ---- Vista AVANZADA: los cuatro slots a mano ---------------------------------
function wireAgentAdvanced(content) {
  wireDemoButton(content);
  wireDemoTransfer(content);
  wireAgentViewSwitch(content);

  const prov = content.querySelector('#appset-provider');
  const baseUrl = content.querySelector('#appset-baseurl');
  const model = content.querySelector('#appset-model');
  const dl = content.querySelector('#appset-model-list');
  const chips = content.querySelector('#appset-model-chips');
  const hint = content.querySelector('#appset-model-hint');
  const keyEl = content.querySelector('#appset-key');

  // Lista visible de modelos (chips clicables). En escritorio el datalist no se
  // despliega si el input ya tiene valor, así que estos chips son el modo fiable de
  // ver y elegir modelos. El activo se marca según el valor del input.
  const markActiveChip = () => {
    const v = model.value.trim();
    chips.querySelectorAll('.appset-chip').forEach(c =>
      c.classList.toggle('active', c.dataset.model === v));
  };
  const renderChips = (list) => {
    chips.innerHTML = (list || []).map(m =>
      `<button type="button" class="appset-chip" data-model="${escapeHtml(m)}">${escapeHtml(m)}</button>`).join('');
    markActiveChip();
  };
  chips.addEventListener('click', (e) => {
    const c = e.target.closest('.appset-chip');
    if (!c) return;
    model.value = c.dataset.model;
    markActiveChip();
  });
  model.addEventListener('input', markActiveChip);

  const suggested = (LLM.currentProvider() || LLM.allProviders()[0]).models;
  renderChips(suggested);

  // Modelos que devolvió "Descubrir" para la base URL actual. Se guardan con el
  // proveedor propio: sin ellos su lista sería un solo modelo y la vista simple no
  // tendría nada que ofrecer si mañana quiere cambiarlo.
  let discovered = null;

  // ---- Proveedor propio: alta y baja ---------------------------------------
  // El bloque cambia según lo que haya en Base URL: un endpoint que no conocemos se
  // puede guardar con nombre; uno ya guardado se puede quitar; los de fábrica no
  // ofrecen nada (no son del usuario).
  const provManage = content.querySelector('#appset-prov-manage');
  const paintProvManage = () => {
    const url = baseUrl.value.trim().replace(/\/+$/, '');
    const match = LLM.allProviders().find(p => p.baseUrl.replace(/\/+$/, '') === url);
    if (match && LLM.isCustomProvider(match.id)) {
      provManage.innerHTML = `
        <p class="appset-muted appset-prov-on">${icon('check', { size: 'sm' })} ${t('Guardado en tu lista como «{name}».', { name: escapeHtml(match.name) })}</p>
        <button type="button" id="appset-prov-del" class="appset-discover">${t('Quitar de mis proveedores')}</button>`;
      return;
    }
    if (match || !url) { provManage.innerHTML = ''; return; }
    provManage.innerHTML = `
      <div class="appset-model-row">
        <input id="appset-prov-name" class="appset-input" placeholder="${t('Nombre de este proveedor')}" autocomplete="off" />
        <button type="button" id="appset-prov-save" class="appset-discover">${t('Guardar proveedor')}</button>
      </div>
      <p class="appset-muted">${t('Lo añade al desplegable con nombre propio, aquí y en la vista simple. Se guarda también la configuración actual del agente.')}</p>
      <p class="appset-model-hint" id="appset-prov-hint" hidden></p>`;
  };

  provManage.addEventListener('click', (e) => {
    if (e.target.closest('#appset-prov-del')) {
      const url = baseUrl.value.trim().replace(/\/+$/, '');
      const match = LLM.allProviders().find(p => p.baseUrl.replace(/\/+$/, '') === url);
      if (match) LLM.removeCustomProvider(match.id);
      paintProvManage();
      // El desplegable ya no lo contiene: se repinta la sección entera.
      agentDraft = { provider: '', key: keyEl.value };
      selectSection('agent');
      return;
    }
    if (!e.target.closest('#appset-prov-save')) return;
    const out = content.querySelector('#appset-prov-hint');
    out.hidden = false; out.classList.remove('is-error');
    try {
      const saved = LLM.saveCustomProvider({
        name: content.querySelector('#appset-prov-name').value,
        baseUrl: baseUrl.value,
        models: [model.value, ...(discovered || [])],
        liteModel: content.querySelector('#appset-lmodel').value,
        visionModel: content.querySelector('#appset-vmodel').value,
      });
      saveAgentForm(content, baseUrl, model);
      agentDraft = { provider: saved.id, key: keyEl.value };
      selectSection('agent');
    } catch (err) {
      out.classList.add('is-error');
      out.textContent = t('No se pudo guardar el proveedor: {msg}', { msg: err.message });
    }
  });

  baseUrl.addEventListener('input', () => {
    paintProvManage();
    // Los chips sugeridos son los del proveedor anterior: dejarlos ahí propone
    // modelos que este endpoint no tiene. Sin sugerencias hasta "Descubrir".
    const url = baseUrl.value.trim().replace(/\/+$/, '');
    const match = LLM.allProviders().find(p => p.baseUrl.replace(/\/+$/, '') === url);
    renderChips(match ? match.models : (discovered || []));
    dl.innerHTML = modelDatalist(match ? match.models : (discovered || []));
  });
  paintProvManage();

  // Al elegir un preset: rellena Base URL + sugerencias de modelo (chips + datalist).
  // "Personalizado" deja los campos como están para editarlos a mano.
  prov.addEventListener('change', () => {
    const p = LLM.allProviders().find(x => x.id === prov.value);
    if (!p) { paintProvManage(); return; }
    baseUrl.value = p.baseUrl;
    dl.innerHTML = modelDatalist(p.models);
    renderChips(p.models);
    discovered = null;
    hint.hidden = true;
    if (!p.models.includes(model.value.trim())) { model.value = p.models[0]; markActiveChip(); }
    paintProvManage();
  });

  // "Elegir…": un solo manejador para los tres slots de texto/visión. Cada botón declara
  // en `data-*` a qué input escribe y qué necesita el slot. Se resuelve con los valores
  // del FORMULARIO (base URL y key sin guardar), como "Probar".
  for (const btn of content.querySelectorAll('[data-slot]')) {
    btn.addEventListener('click', async () => {
      const url = baseUrl.value.trim().replace(/\/+$/, '');
      const provider = LLM.allProviders().find(p => p.baseUrl.replace(/\/+$/, '') === url) || null;
      const input = content.querySelector('#' + btn.dataset.slot);
      const chosen = await openModelPicker({
        provider, need: btn.dataset.need, current: (input.value || '').trim(),
        baseUrl: baseUrl.value, key: keyEl.value,
      });
      if (!chosen) return;
      input.value = chosen;
      if (input === model) {
        markActiveChip();
        // Un modelo elegido fuera de los sugeridos merece estar entre los chips: si no,
        // el chip activo desaparece y parece que no se ha guardado nada.
        if (![...chips.querySelectorAll('.appset-chip')].some(c => c.dataset.model === chosen)) {
          discovered = [...new Set([chosen, ...(discovered || [])])];
          renderChips([chosen, ...[...chips.querySelectorAll('.appset-chip')].map(c => c.dataset.model)]);
        }
      }
    });
  }

  // ---- Probar un slot de modelo ------------------------------------------
  // Un solo manejador para los cuatro botones: cada uno declara en `data-*` qué input mira
  // y qué tipo de llamada le corresponde. Se prueba con lo que hay EN EL FORMULARIO (base
  // URL y key incluidas), no con lo guardado: la gracia es comprobar antes de guardar.
  for (const btn of content.querySelectorAll('[id^="appset-probe-"]')) {
    btn.addEventListener('click', async () => {
      const input = content.querySelector('#' + btn.dataset.for);
      // El hint propio del slot; el modelo principal reutiliza el que ya tenía.
      const out = content.querySelector('#' + btn.id + '-hint') || hint;
      let value = (input?.value || '').trim();
      // "Modelo rápido" vacío = automático: probamos el que se usaría de verdad, y lo
      // decimos, para que "vacío" deje de ser una caja negra.
      let auto = '';
      if (!value && btn.dataset.for === 'appset-lmodel') {
        const preset = LLM.allProviders().find(p => p.baseUrl.replace(/\/+$/, '') === baseUrl.value.trim().replace(/\/+$/, ''));
        value = (preset && preset.liteModel) || model.value.trim();
        auto = value;
      }
      out.hidden = false; out.classList.remove('is-error');
      if (!value) { out.classList.add('is-error'); out.textContent = t('Escribe primero un id de modelo.'); return; }
      out.textContent = t('Probando {model}…', { model: value });
      btn.disabled = true;
      try {
        const r = await LLM.probeModel({ kind: btn.dataset.kind, model: value, baseUrl: baseUrl.value, key: keyEl.value });
        out.textContent = auto
          ? t('Funciona: {model} (automático) respondió en {ms} ms.', { model: auto, ms: r.ms })
          : t('Funciona: respondió en {ms} ms.', { ms: r.ms });
      } catch (e) {
        out.classList.add('is-error');
        out.textContent = t('No funciona: {msg}', { msg: e.message });
      } finally {
        btn.disabled = false;
      }
    });
  }

  content.querySelector('#appset-save').addEventListener('click', () => {
    saveAgentForm(content, baseUrl, model);
    const ok = content.querySelector('#appset-saved');
    if (ok) { ok.hidden = false; setTimeout(() => { ok.hidden = true; }, 1800); }
  });
}

// Vuelca el formulario avanzado a los ajustes. Compartido por el botón Guardar y por
// el alta de proveedor propio, que también guarda: dar de alta el endpoint que acabas
// de escribir y que la app siga apuntando al anterior no tendría sentido.
function saveAgentForm(content, baseUrl, model) {
  const key = content.querySelector('#appset-key').value.trim();
  // Demo activa y base URL sin tocar (sigue siendo el gateway): el campo de key sale
  // vacío a propósito, así que vaciarlo aquí sería borrar el token de la demo por el
  // mero hecho de guardar otro campo. Si la base URL ya apunta a otro sitio, el vacío
  // sí es una elección del usuario y se respeta.
  if (key || !LLM.isGatewayUrl(baseUrl.value)) LLM.setKey(key);
  LLM.setBaseUrl(baseUrl.value);
  LLM.setModel(model.value);
  LLM.setVisionModel(content.querySelector('#appset-vmodel').value);
  LLM.setSttModel(content.querySelector('#appset-smodel').value);
  LLM.setLiteModel(content.querySelector('#appset-lmodel').value);
  LLM.setAutoExtract(content.querySelector('#appset-auto').checked);
    { const rn = content.querySelector('#appset-readnb'); if (rn) LLM.setReadNotebook(rn.checked); }
  agentDraft = null;
  window.dispatchEvent(new CustomEvent('appsettings:agent-saved'));
}

// ---- Sección Aplicación (P15: idioma) ---------------------------------------
// El idioma vive en localStorage ('bookreader_lang'); cambiarlo recarga la app para
// re-evaluar todo el chrome (los módulos leen t() al renderizar; sin re-render en caliente).

function appHtml() {
  const lang = getLang();
  const limit = Study.configuredNewLimit();
  return `<div class="appset-section">
    <h3 class="appset-h3">${t('Aplicación')}</h3>
    <label class="appset-label" for="appset-lang">${lang === 'es' ? `${t('Idioma')} · Language` : t('Idioma')}</label>
    <select id="appset-lang" class="appset-input">
      <option value="en"${lang === 'en' ? ' selected' : ''}>English</option>
      <option value="es"${lang === 'es' ? ' selected' : ''}>Español</option>
    </select>
    <p class="appset-muted">${t('Idioma de la interfaz. El agente responde en el idioma en el que le escribas. Cambiarlo recarga la app.')}</p>
    <label class="appset-label">${t('Tema')}</label>
    <div class="theme-selector" role="group" aria-label="${t('Tema')}">
      <button class="theme-btn theme-swatch swatch-system" data-theme="system" title="${t('Auto (sistema)')}" aria-label="${t('Auto (sistema)')}"></button>
      <button class="theme-btn theme-swatch swatch-light" data-theme="light" title="${t('Claro')}" aria-label="${t('Claro')}"></button>
      <button class="theme-btn theme-swatch swatch-sepia" data-theme="sepia" title="${t('Sepia')}" aria-label="${t('Sepia')}"></button>
      <button class="theme-btn theme-swatch swatch-dark" data-theme="dark" title="${t('Oscuro')}" aria-label="${t('Oscuro')}"></button>
    </div>
    <p class="appset-muted">${t('Tiñe toda la app: estantería, análisis y agente. También puedes cambiarlo leyendo, en los ajustes de lectura.')}</p>
    <label class="appset-label" for="appset-newlimit">${t('Tarjetas nuevas por sesión')}</label>
    <select id="appset-newlimit" class="appset-input">
      ${[10, 20, 30, 50].map(n => `<option value="${n}"${limit === n ? ' selected' : ''}>${n}</option>`).join('')}
      <option value="0"${limit === 0 ? ' selected' : ''}>${t('Sin tope')}</option>
    </select>
    <p class="appset-muted">${t('Tope de tarjetas SIN estrenar que entran en cada repaso. Las que ya llevas empezadas entran siempre: el tope solo evita que un mazo recién generado te ponga 90 tarjetas el primer día.')}</p>
    <label class="appset-label" for="appset-grading">${t('Botones del repaso')}</label>
    <select id="appset-grading" class="appset-input">
      <option value="simple"${Study.gradingMode() === 'simple' ? ' selected' : ''}>${t('Dos: Otra vez · Bien')}</option>
      <option value="full"${Study.gradingMode() === 'full' ? ' selected' : ''}>${t('Cuatro: Otra vez · Difícil · Bien · Fácil')}</option>
    </select>
    <p class="appset-muted">${t('Con dos botones se decide más rápido y el algoritmo (FSRS) funciona igual de bien. Las teclas 1–4 valen siempre.')}</p>
    ${webmcpSupported() ? `
    <label class="appset-label">${t('Agentes del navegador (WebMCP, experimental)')}</label>
    <label class="appset-check"><input type="checkbox" id="appset-webmcp"${webmcpEnabled() ? ' checked' : ''} /> ${t('Dejar que un agente del navegador lea mi biblioteca')}</label>
    <p class="appset-muted">${t('Un agente que funcione en este navegador podrá pedir, mientras BookReader esté abierto, la lista de libros, los subrayados, las libretas, buscar en un libro y exportarlo a Markdown. Solo lectura: no puede cambiar nada. Todo sale de este dispositivo directamente al agente.')}</p>` : ''}
  </div>`;
}

// WebMCP: el interruptor solo existe en navegadores que lo traen (hoy, Chrome experimental).
const webmcpSupported = () => !!((typeof document !== 'undefined' && document.modelContext) || (typeof navigator !== 'undefined' && navigator.modelContext));
const webmcpEnabled = () => Storage.get('webmcp_enabled', false) === true;

function wireApp(content) {
  content.querySelector('#appset-webmcp')?.addEventListener('change', async (e) => {
    (await import('../webmcp.js')).setEnabled(e.target.checked);
  });
  content.querySelector('#appset-lang').addEventListener('change', (e) => {
    setLang(e.target.value);
    location.reload();
  });
  content.querySelector('#appset-newlimit').addEventListener('change', (e) => {
    Storage.set('study_new_limit', parseInt(e.target.value, 10));
  });
  content.querySelector('#appset-grading').addEventListener('change', (e) => {
    Storage.set('study_grading', e.target.value === 'full' ? 'full' : 'simple');
  });
  // Tema: el wiring de settings.js corre al importar (antes de que exista este overlay),
  // así que estos botones necesitan su propio listener. Settings.set() persiste y
  // applySettings() sincroniza el estado activo de TODOS los .theme-btn (los de la
  // sidebar de lectura incluidos): una sola fuente de verdad.
  content.querySelectorAll('.theme-btn').forEach(btn => {
    btn.addEventListener('click', () => Settings.set('theme', btn.dataset.theme));
  });
  Settings.applySettings();  // pinta el swatch activo al abrir la sección
}

// ---- Sección Plantillas (P2) ----------------------------------------------
// Lista (fábrica de solo lectura + propias editables) y formulario de crear/editar.
// `tplDraft` distingue el modo: null = lista, objeto = formulario.

function renderTemplates(content) {
  if (tplDraft) { content.innerHTML = templateFormHtml(tplDraft); wireTemplateForm(content); }
  else { content.innerHTML = templatesListHtml(); wireTemplatesList(content); }
}

function templatesListHtml() {
  const byBlock = Object.values(BLOCKS).map(bl => {
    const items = objectiveTemplates().filter(x => x.block === bl.id);
    return `<div class="appset-tpl-block">
      <div class="appset-tpl-block-h">${icon(bl.icon, { size: 'md' })} ${escapeHtml(bl.label)}</div>
      ${items.map(tp => `
        <div class="appset-tpl-row">
          <div class="appset-tpl-meta">
            <span class="appset-tpl-name">${escapeHtml(tp.name)}</span>
            <span class="appset-tpl-ideal">${escapeHtml(tp.ideal || '')}</span>
          </div>
          ${tp.custom
            ? `<div class="appset-tpl-acts">
                 <button class="icon-btn appset-tpl-edit" data-id="${tp.id}" title="${t('Editar')}">${icon('pencil', { size: 'md' })}</button>
                 <button class="icon-btn appset-tpl-del" data-id="${tp.id}" title="${t('Eliminar')}">${icon('trash', { size: 'md' })}</button>
               </div>`
            : `<span class="appset-tpl-tag">${t('de fábrica')}</span>`}
        </div>`).join('')}
    </div>`;
  }).join('');
  return `<div class="appset-section">
    <h3 class="appset-h3">${t('Plantillas de libreta')}</h3>
    <p class="appset-muted">${t('Las plantillas de fábrica no se editan. Crea las tuyas: aparecerán en el onboarding del agente junto a ellas.')}</p>
    ${byBlock}
    <button id="appset-tpl-new" class="btn btn--primary primary-btn appset-save">${icon('plus', { size: 'md' })} ${t('Crear plantilla')}</button>
  </div>`;
}

function wireTemplatesList(content) {
  content.querySelector('#appset-tpl-new').addEventListener('click', () => {
    tplDraft = CustomTpl.blank(); renderTemplates(content);
  });
  content.querySelectorAll('.appset-tpl-edit').forEach(b =>
    b.addEventListener('click', () => { tplDraft = CustomTpl.get(b.dataset.id) || CustomTpl.blank(); renderTemplates(content); }));
  content.querySelectorAll('.appset-tpl-del').forEach(b =>
    b.addEventListener('click', async () => {
      if (await confirmBox('¿Eliminar esta plantilla? Las conversaciones que la usen perderán su estructura de libreta.',
          { title: 'Eliminar plantilla', okText: 'Eliminar', danger: true })) {
        CustomTpl.remove(b.dataset.id); renderTemplates(content);
      }
    }));
}

function templateFormHtml(tp) {
  const blockOpts = Object.values(BLOCKS).map(bl =>
    `<option value="${bl.id}"${tp.block === bl.id ? ' selected' : ''}>${escapeHtml(bl.label)}</option>`).join('');
  return `<div class="appset-section">
    <h3 class="appset-h3">${tp.id ? t('Editar plantilla') : t('Nueva plantilla')}</h3>
    <label class="appset-label" for="tpl-name">${t('Nombre')}</label>
    <input id="tpl-name" class="appset-input" value="${escapeHtml(tp.name)}" placeholder="${t('Mi plantilla')}" />
    <label class="appset-label" for="tpl-block">${t('Enfoque')}</label>
    <select id="tpl-block" class="appset-input">${blockOpts}</select>
    <label class="appset-label" for="tpl-ideal">${t('Ideal para')}</label>
    <input id="tpl-ideal" class="appset-input" value="${escapeHtml(tp.ideal)}" placeholder="${t('Para qué sirve esta lectura')}" />
    <label class="appset-label" for="tpl-goal">${t('Pregunta de objetivo')}</label>
    <input id="tpl-goal" class="appset-input" value="${escapeHtml(tp.goalPrompt)}" placeholder="${t('¿Qué quieres lograr con este libro?')}" />
    <label class="appset-label" for="tpl-role">${t('Rol del agente')}</label>
    <textarea id="tpl-role" class="appset-input" rows="3" placeholder="${t('Cómo debe ayudarte el agente con esta plantilla')}">${escapeHtml(tp.agentRole)}</textarea>
    <label class="appset-label">${t('Campos de la libreta')}</label>
    <div class="appset-tpl-fields">
      ${tp.fields.map(f => templateFieldRow(f)).join('')}
    </div>
    <button id="tpl-add-field" class="appset-tpl-addfield">${icon('plus', { size: 'sm' })} ${t('Añadir campo')}</button>
    <p class="appset-err" id="tpl-err" hidden></p>
    <div class="appset-tpl-formacts">
      <button id="tpl-cancel" class="appset-tpl-cancel">${t('Cancelar')}</button>
      <button id="tpl-save" class="btn btn--primary primary-btn">${t('Guardar plantilla')}</button>
    </div>
  </div>`;
}

function templateFieldRow(f = { key: '', label: '', type: 'text', fill: 'agent' }) {
  const cog = f.fill === 'user';
  return `<div class="appset-tpl-field-row" data-key="${escapeHtml(f.key || '')}">
    <input class="appset-input appset-tpl-field-label" value="${escapeHtml(f.label || '')}" placeholder="${t('Etiqueta del campo')}" />
    <select class="appset-input appset-tpl-field-type">
      <option value="text"${f.type !== 'list' ? ' selected' : ''}>${t('Texto')}</option>
      <option value="list"${f.type === 'list' ? ' selected' : ''}>${t('Lista')}</option>
    </select>
    <select class="appset-input appset-tpl-field-fill" title="${t('Quién rellena el campo')}">
      <option value="agent"${!cog ? ' selected' : ''}>${t('IA (info)')}</option>
      <option value="user"${cog ? ' selected' : ''}>${t('Tú (cognición)')}</option>
    </select>
    <button class="icon-btn appset-tpl-field-del" title="${t('Quitar campo')}">${icon('xmark', { size: 'md' })}</button>
  </div>`;
}

// Vuelca el formulario al borrador (antes de re-render, para no perder lo escrito).
function readTemplateForm(content) {
  tplDraft.name = content.querySelector('#tpl-name').value;
  tplDraft.block = content.querySelector('#tpl-block').value;
  tplDraft.ideal = content.querySelector('#tpl-ideal').value;
  tplDraft.goalPrompt = content.querySelector('#tpl-goal').value;
  tplDraft.agentRole = content.querySelector('#tpl-role').value;
  tplDraft.fields = [...content.querySelectorAll('.appset-tpl-field-row')].map(row => ({
    key: row.dataset.key || '',
    label: row.querySelector('.appset-tpl-field-label').value,
    type: row.querySelector('.appset-tpl-field-type').value,
    fill: row.querySelector('.appset-tpl-field-fill').value,
  }));
}

function wireTemplateForm(content) {
  content.querySelector('#tpl-add-field').addEventListener('click', () => {
    readTemplateForm(content);
    tplDraft.fields.push({ key: '', label: '', type: 'text' });
    renderTemplates(content);
  });
  content.querySelectorAll('.appset-tpl-field-del').forEach(b =>
    b.addEventListener('click', () => {
      readTemplateForm(content);
      const row = b.closest('.appset-tpl-field-row');
      const rows = [...content.querySelectorAll('.appset-tpl-field-row')];
      tplDraft.fields.splice(rows.indexOf(row), 1);
      if (!tplDraft.fields.length) tplDraft.fields.push({ key: '', label: '', type: 'text' });
      renderTemplates(content);
    }));
  content.querySelector('#tpl-cancel').addEventListener('click', () => {
    tplDraft = null; renderTemplates(content);
  });
  content.querySelector('#tpl-save').addEventListener('click', () => {
    readTemplateForm(content);
    const err = CustomTpl.validate(tplDraft);
    if (err) {
      const el = content.querySelector('#tpl-err');
      el.textContent = err; el.hidden = false;
      return;
    }
    CustomTpl.save(tplDraft);
    tplDraft = null; renderTemplates(content);
  });
}

// ---- Sección Perfiles (P1) -------------------------------------------------
// Lista de perfiles reutilizables (persona + contexto del usuario + notas) con uno
// activo, y formulario de crear/editar. `profDraft`: null = lista, objeto = formulario.

function renderProfiles(content) {
  if (profDraft) { content.innerHTML = profileFormHtml(profDraft); wireProfileForm(content); }
  else { content.innerHTML = profilesListHtml(); wireProfilesList(content); }
}

function profilesListHtml() {
  const profiles = Profiles.getAll();
  const activeId = Profiles.getActiveId();
  const active = profiles.find(p => p.id === activeId);
  const snippet = (p) => oneLine([p.soul, p.userProfile, p.notes].filter(Boolean).join(' · '));
  return `<div class="appset-section">
    <h3 class="appset-h3">${t('Perfiles del agente')}</h3>
    <p class="appset-muted">${t('Persona del agente + quién eres + notas permanentes, reutilizables entre libros. El perfil activo se antepone al prompt en cada respuesta.')}</p>
    <p class="appset-prof-active">${t('Activo:')} <strong>${active ? escapeHtml(active.name) : t('ninguno')}</strong></p>
    ${profiles.length ? profiles.map(p => `
      <div class="appset-tpl-row${p.id === activeId ? ' is-active' : ''}">
        <div class="appset-tpl-meta">
          <span class="appset-tpl-name">${escapeHtml(p.name)}</span>
          <span class="appset-tpl-ideal">${escapeHtml(snippet(p)) || t('Sin contenido')}</span>
        </div>
        <div class="appset-tpl-acts">
          <button class="appset-prof-activate" data-id="${p.id}">${p.id === activeId ? `${icon('check', { size: 'sm' })} ${t('Activo')}` : t('Activar')}</button>
          <button class="icon-btn appset-prof-edit" data-id="${p.id}" title="${t('Editar')}">${icon('pencil', { size: 'md' })}</button>
          <button class="icon-btn appset-prof-del" data-id="${p.id}" title="${t('Eliminar')}">${icon('trash', { size: 'md' })}</button>
        </div>
      </div>`).join('') : `<p class="appset-muted">${t('Aún no hay perfiles.')}</p>`}
    <button id="appset-prof-new" class="btn btn--primary primary-btn appset-save">${icon('plus', { size: 'md' })} ${t('Crear perfil')}</button>
  </div>`;
}

function notifyProfileChange() {
  window.dispatchEvent(new CustomEvent('appsettings:profile-changed'));
}

function wireProfilesList(content) {
  content.querySelector('#appset-prof-new').addEventListener('click', async () => {
    profDraft = Profiles.blank(); renderProfiles(content);
  });
  content.querySelectorAll('.appset-prof-activate').forEach(b =>
    b.addEventListener('click', () => {
      // Toggle: si ya es el activo, lo desactiva (queda sin perfil).
      Profiles.setActiveId(Profiles.getActiveId() === b.dataset.id ? null : b.dataset.id);
      notifyProfileChange();
      renderProfiles(content);
    }));
  content.querySelectorAll('.appset-prof-edit').forEach(b =>
    b.addEventListener('click', () => { profDraft = Profiles.get(b.dataset.id) || Profiles.blank(); renderProfiles(content); }));
  content.querySelectorAll('.appset-prof-del').forEach(b =>
    b.addEventListener('click', async () => {
      if (await confirmBox('¿Eliminar este perfil? Si estaba activo, el agente quedará sin perfil.',
          { title: 'Eliminar perfil', okText: 'Eliminar', danger: true })) {
        Profiles.remove(b.dataset.id); notifyProfileChange(); renderProfiles(content);
      }
    }));
}

function profileFormHtml(p) {
  return `<div class="appset-section">
    <h3 class="appset-h3">${p.id ? t('Editar perfil') : t('Nuevo perfil')}</h3>
    <label class="appset-label" for="prof-name">${t('Nombre')}</label>
    <input id="prof-name" class="appset-input" value="${escapeHtml(p.name)}" placeholder="${t('Mi perfil de lectura')}" />
    <label class="appset-label" for="prof-soul">${t('Personalidad y rol del agente')}</label>
    <textarea id="prof-soul" class="appset-input" rows="3" placeholder="${t('Cómo debe comportarse y con qué tono')}">${escapeHtml(p.soul)}</textarea>
    <label class="appset-label" for="prof-user">${t('Sobre ti (perfil de usuario)')}</label>
    <textarea id="prof-user" class="appset-input" rows="3" placeholder="${t('Quién eres, tu nivel, tus intereses')}">${escapeHtml(p.userProfile)}</textarea>
    <label class="appset-label" for="prof-notes">${t('Notas permanentes')}</label>
    <textarea id="prof-notes" class="appset-input" rows="3" placeholder="${t('Algo que el agente deba tener siempre en cuenta')}">${escapeHtml(p.notes)}</textarea>
    <p class="appset-err" id="prof-err" hidden></p>
    <div class="appset-tpl-formacts">
      <button id="prof-cancel" class="appset-tpl-cancel">${t('Cancelar')}</button>
      <button id="prof-save" class="btn btn--primary primary-btn">${t('Guardar perfil')}</button>
    </div>
  </div>`;
}

function readProfileForm(content) {
  profDraft.name = content.querySelector('#prof-name').value;
  profDraft.soul = content.querySelector('#prof-soul').value;
  profDraft.userProfile = content.querySelector('#prof-user').value;
  profDraft.notes = content.querySelector('#prof-notes').value;
}

function wireProfileForm(content) {
  content.querySelector('#prof-cancel').addEventListener('click', () => {
    profDraft = null; renderProfiles(content);
  });
  content.querySelector('#prof-save').addEventListener('click', () => {
    readProfileForm(content);
    const err = Profiles.validate(profDraft);
    if (err) {
      const el = content.querySelector('#prof-err');
      el.textContent = err; el.hidden = false;
      return;
    }
    const saved = Profiles.save(profDraft);
    // Primer perfil creado: actívalo automáticamente (atajo razonable).
    if (!Profiles.getActiveId() && Profiles.getAll().length === 1) Profiles.setActiveId(saved.id);
    notifyProfileChange();   // refresca el chip (p. ej. si se renombró el activo)
    profDraft = null; renderProfiles(content);
  });
}

// ---- Sección Datos (P3) ----------------------------------------------------

function dataHtml() {
  return `<div class="appset-section">
    <h3 class="appset-h3">${t('Datos')}</h3>
    <p class="appset-muted">${t('Copia de seguridad de tus datos para guardarla o migrar a otro dispositivo: ajustes, subrayados, marcadores, plantillas propias, conversaciones, libretas, mazos de flashcards y artefactos del Studio. <strong>No</strong> incluye la API key ni los archivos de los libros.')}</p>
    <button id="appset-export-json" class="btn btn--primary primary-btn appset-save">${icon('download', { size: 'md' })} ${t('Descargar backup (JSON)')}</button>
    <button id="appset-export-md" class="appset-tpl-cancel appset-data-md">${icon('download', { size: 'md' })} ${t('Descargar resumen (Markdown)')}</button>

    <label class="appset-label" style="margin-top:18px">${t('Importar backup')}</label>
    <p class="appset-muted">${t('Restaura desde un JSON. Fusiona: sobrescribe lo que coincida, no borra el resto.')}</p>
    <input type="file" id="appset-import-file" class="appset-input" accept="application/json,.json" />

    <label class="appset-label" style="margin-top:18px">${t('Sincronización entre dispositivos')}</label>
    <div class="segmented appset-sync-choice" role="group" aria-label="${t('Sincronización entre dispositivos')}" id="appset-sync-choice">
      <button type="button" class="segmented-btn" data-p="none">${t('Sin sync')}</button>
      <button type="button" class="segmented-btn" data-p="drive">Google Drive</button>
      <button type="button" class="segmented-btn" data-p="bookreader">BookReader</button>
    </div>
    <div id="appset-sync-pane-none" class="appset-sync-pane" hidden>
      <p class="appset-muted">${t('Tus datos se quedan solo en este dispositivo. Descarga un backup de vez en cuando.')}</p>
      <button id="appset-sync-off" class="appset-tpl-cancel appset-data-md" hidden>${t('Dejar de sincronizar en este dispositivo')}</button>
    </div>
    <div id="appset-sync-pane-drive" class="appset-sync-pane" hidden>
      <p class="appset-muted">${t('Guarda tus datos en una carpeta privada de tu propio Drive. El único servidor implicado solo renueva tu permiso de Google: tus libros y notas van directos de tu navegador a tu Drive.')}</p>
      <div id="appset-drive-off">
        <button id="appset-drive-connect" class="btn btn--primary primary-btn appset-save">${icon('cloud', { size: 'md' })} ${t('Conectar con Google Drive')}</button>
      </div>
      <div id="appset-drive-on" hidden>
        <label class="appset-check"><input type="checkbox" id="appset-drive-files">
          <span>${t('Sincronizar también los archivos de los libros')}</span></label>
        <p class="appset-muted">${t('Tus libros se suben a esa misma carpeta privada y aparecen en el resto de dispositivos listos para descargar. Los de más de {n} MB no se suben solos: se piden desde el menú del libro.', { n: 50 })}</p>
        <p class="appset-muted" id="appset-drive-quota">${t('Consultando espacio…')}</p>
        <button id="appset-drive-save" class="btn btn--primary primary-btn appset-save">${icon('cloud', { size: 'md' })} ${t('Guardar en Drive')}</button>
        <button id="appset-drive-restore" class="appset-tpl-cancel appset-data-md">${icon('download', { size: 'md' })} ${t('Restaurar desde Drive')}</button>
        <button id="appset-drive-history" class="appset-tpl-cancel appset-data-md">${icon('sort', { size: 'md' })} ${t('Historial de versiones')}</button>
        <button id="appset-drive-purge" class="appset-tpl-cancel appset-data-md">${icon('trash', { size: 'md' })} ${t('Limpiar entradas huérfanas')}</button>
        <button id="appset-drive-disconnect" class="appset-tpl-cancel appset-data-md">${t('Desconectar')}</button>
      </div>
    </div>
    <div id="appset-sync-pane-bookreader" class="appset-sync-pane" hidden>
      <p class="appset-muted">${t('Incluido en la suscripción, sin cuentas ni nada que configurar. Tus datos salen cifrados de este dispositivo con una clave que solo tienen tus dispositivos: ni nosotros podemos leerlos.')}</p>
      <div id="appset-br-nolicense" hidden>
        <p class="appset-muted">${t('Necesitas la suscripción de BookReader. Si ya la tienes, activa tu clave en Licencia.')}</p>
        <button id="appset-br-license" class="appset-tpl-cancel appset-data-md">${t('Ir a Licencia')}</button>
      </div>
      <div id="appset-br-off" hidden>
        <button id="appset-br-enable" class="btn btn--primary primary-btn appset-save">${icon('cloud', { size: 'md' })} ${t('Activar el sync de BookReader')}</button>
      </div>
      <div id="appset-br-pair" hidden>
        <p class="appset-muted" id="appset-br-pair-text"></p>
        <p class="appset-muted" id="appset-br-wipe-note" hidden></p>
        <input type="text" id="appset-br-code" class="appset-input" placeholder="XXXX-XXXX-XXXX-…" autocomplete="off" autocapitalize="characters" spellcheck="false" />
        <button id="appset-br-usecode" class="btn btn--primary primary-btn appset-save">${t('Usar la clave')}</button>
        <button id="appset-br-golicense" class="appset-tpl-cancel appset-data-md" hidden>${t('Ir a Licencia')}</button>
        <button id="appset-br-pair-back" class="appset-tpl-cancel appset-data-md" hidden>${t('Volver')}</button>
        <button id="appset-br-startover" class="appset-tpl-cancel appset-data-md">${icon('trash', { size: 'md' })} ${t('Perdí la clave: empezar de cero')}</button>
      </div>
      <div id="appset-br-on" hidden>
        <p class="appset-muted" id="appset-br-status">${t('Consultando espacio…')}</p>
        <div id="appset-br-space" role="group" aria-label="${t('Espacio en tu sync')}" hidden></div>
        <button id="appset-br-biggest" class="appset-tpl-cancel appset-data-md" aria-expanded="false" aria-controls="appset-br-biggest-list" hidden>${icon('books', { size: 'md' })} ${t('Los libros que más ocupan')}</button>
        <div id="appset-br-biggest-list" hidden></div>
        <div id="appset-br-wipe" hidden>
          <p class="appset-muted" id="appset-br-wipe-text"></p>
          <button id="appset-br-wipe-cancel" class="btn btn--primary primary-btn appset-save">${t('Cancelar el borrado')}</button>
        </div>
        <label class="appset-check" id="appset-br-files-row" hidden><input type="checkbox" id="appset-br-files">
          <span>${t('Sincronizar también los archivos de los libros')}</span></label>
        <button id="appset-br-pairlink" class="btn btn--primary primary-btn appset-save">${icon('plus', { size: 'md' })} ${t('Añadir un dispositivo')}</button>
        <button id="appset-br-recovery" class="appset-tpl-cancel appset-data-md">${icon('eye', { size: 'md' })} ${t('Clave de recuperación')}</button>
        <div id="appset-br-recovery-box" class="appset-br-recovery" hidden>
          <p class="appset-muted">${t('Guárdala fuera de BookReader (en tu gestor de contraseñas, por ejemplo). Si pierdes todos tus dispositivos y esta clave, lo sincronizado no se puede recuperar: es el precio de que nadie más pueda leerlo.')}</p>
          <code id="appset-br-recovery-code" class="appset-br-code"></code>
          <button id="appset-br-recovery-copy" class="appset-tpl-cancel appset-data-md">${icon('copy', { size: 'md' })} ${t('Copiar')}</button>
          <button id="appset-br-recovery-save" class="appset-tpl-cancel appset-data-md">${icon('download', { size: 'md' })} ${t('Guardar en un fichero')}</button>
        </div>
        <button id="appset-br-from-drive" class="appset-tpl-cancel appset-data-md" hidden>${icon('cloud', { size: 'md' })} ${t('Pasar los libros que faltan')}</button>
        <button id="appset-br-history" class="appset-tpl-cancel appset-data-md">${icon('sort', { size: 'md' })} ${t('Historial de versiones')}</button>
        <label class="appset-label" style="margin-top:14px">${t('Agentes (MCP)')}</label>
        <p class="appset-muted">${t('Deja que un agente de IA (Claude Code, Claude Desktop, Hermes…) lea tu biblioteca: subrayados, notas, estadísticas y mazos. Solo puede leer. Para responderle, el servidor descifra lo que pide mientras dura cada consulta: crea un token por agente y revócalo cuando ya no lo uses.')}</p>
        <div id="appset-br-agents" class="appset-links"></div>
        <div id="appset-br-text" hidden></div>
        <div id="appset-br-changes" class="appset-links" hidden></div>
        <div id="appset-br-agent-new" class="appset-br-recovery" hidden>
          <p class="appset-muted">${t('Token para «{name}». Cópialo ahora: no se vuelve a enseñar.', { name: '<span id="appset-br-agent-name"></span>' })}</p>
          <code id="appset-br-agent-token" class="appset-br-code"></code>
          <button id="appset-br-agent-copy" class="appset-tpl-cancel appset-data-md">${icon('copy', { size: 'md' })} ${t('Copiar token')}</button>
          <p class="appset-muted">${t('En Claude Code:')}</p>
          <code id="appset-br-agent-cmd" class="appset-br-code"></code>
          <button id="appset-br-agent-copycmd" class="appset-tpl-cancel appset-data-md">${icon('copy', { size: 'md' })} ${t('Copiar comando')}</button>
        </div>
        <button id="appset-br-agent-create" class="appset-tpl-cancel appset-data-md">${icon('plus', { size: 'md' })} ${t('Conectar un agente')}</button>
        <button id="appset-br-to-drive" class="appset-tpl-cancel appset-data-md">${icon('cloud', { size: 'md' })} ${t('Pasar mi sync a Google Drive')}</button>
        <button id="appset-br-disconnect" class="appset-tpl-cancel appset-data-md">${t('Desconectar este dispositivo')}</button>
      </div>
    </div>

    <label class="appset-label" style="margin-top:18px">${t('Enlaces compartidos')}</label>
    <p class="appset-muted">${t('Las estanterías que has compartido por enlace y siguen abiertas. Retirar un enlace lo borra al momento; lo que ya hayan importado se queda en su biblioteca. Con el sync activo, la lista es la misma en todos tus dispositivos.')}</p>
    <div id="appset-links" class="appset-links"></div>

    <label class="appset-label" style="margin-top:18px">${t('Sincronización automática')}</label>
    <p class="appset-muted" id="appset-sync-diag"></p>
    <button id="appset-sync-now" class="btn btn--primary primary-btn appset-save">${icon('cloud', { size: 'md' })} ${t('Sincronizar ahora')}</button>
    <button id="appset-sync-copy" class="appset-tpl-cancel appset-data-md">${icon('copy', { size: 'md' })} ${t('Copiar diagnóstico de sync')}</button>
    <p class="appset-data-msg" id="appset-data-msg" hidden></p>
    <p class="appset-help-link">${icon('book', { size: 'sm' })} <a href="${helpUrl('guias/sync-and-backup/')}" ${helpAttrs}>${t('Ayuda: sync y copias')}</a></p>
  </div>`;
}

// ---- Diagnóstico de sync (P1/P2) --------------------------------------------
// El sync automático no tiene botones: si algo va mal, el usuario solo ve que
// "no sincroniza". Esta línea dice en qué estado está, y el volcado copiable
// trae lo que hace falta para diagnosticarlo fuera del dispositivo.

// El aviso de «hay que hacer algo» depende del proveedor: en Drive es el permiso de Google;
// en el sync de BookReader, la suscripción (o la clave).
function reconnectText() {
  return SyncProvider.activeId() === 'drive'
    ? t('El permiso de Google caducó o fue revocado. Vuelve a conectar con Drive.')
    : SyncProvider.text('reconnect');
}

function syncStateText() {
  if (!SyncProvider.isConnected()) {
    return SyncProvider.activeId() === 'drive' ? t('Desconectado de Drive.') : t('El sync de BookReader no está activo en este dispositivo.');
  }
  const st = SyncEngine.getStatus();
  if (st === 'syncing') return t('Sincronizando…');
  const diag = SyncEngine.getDiag();
  if (diag.lastErrorAt > diag.lastOkAt && diag.lastError) {
    const host = unreachableHost(diag.lastError);
    if (host) return unreachableText(host, diag.lastErrorAt);
    const msg = diag.lastError === 'reconnect' ? reconnectText() : diag.lastError;
    return t('Error: {msg} ({when}).', { msg, when: ago(diag.lastErrorAt) });
  }
  if (diag.lastOkAt) return t('Último sync correcto: {when}.', { when: ago(diag.lastOkAt) });
  return t('Todavía no ha sincronizado.');
}

// «Failed to fetch» no le dice nada a nadie. Lo que sí sirve: a qué servidor no se llega y la
// causa más común cuando el resto de internet va bien (la red de una empresa que lo bloquea).
export function unreachableText(host, at) {
  return t('No se llega al servidor del sync ({host}) desde {when}. Si el resto de internet funciona, lo más probable es que esta red (un proxy de empresa, p. ej.) lo bloquee: lo tuyo sigue en este dispositivo y se sincroniza en cuanto vuelvas a una red que lo deje pasar.', { host, when: ago(at) });
}

function syncDiagHtml() {
  const diag = SyncEngine.getDiag();
  let s = escapeHtml(syncStateText());
  if (diag.consecutive > 0) s += ' ' + escapeHtml(t('Fallos consecutivos: {n}.', { n: diag.consecutive }));
  return s;
}

// Sonda de alcanzabilidad: con no-cors, que resuelva significa que la red llega
// (respuesta opaca, aunque sea 4xx); TypeError significa DNS caído, conexión
// rechazada o dominio bloqueado por un filtro. La pareja googleapis/worker es la
// primera bifurcación del diagnóstico: si el worker falla y Drive no, el culpable
// es el filtro de red — workers.dev lo bloquean algunos controles parentales/ISP.
async function probe(url) {
  try {
    await fetch(url, { mode: 'no-cors', cache: 'no-store' });
    return true;
  } catch (e) { return false; }
}

// Versión del código que corre y último fallo del service worker (lo apunta app.js).
function swDiag() {
  let lastError = null;
  try { lastError = JSON.parse(localStorage.getItem('bookreader_sw_diag') || 'null'); } catch (e) { /* sin storage */ }
  return {
    controlled: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
    build: BUILD || null,
    lastError,
  };
}

async function syncDiagReport() {
  let storage = null;
  try { storage = await Blobs.localEstimate(); } catch (e) { /* sin estimate */ }
  let reachability = null;
  try {
    reachability = {
      googleapis: await probe('https://www.googleapis.com/'),
      authWorker: await probe(DriveAuth.WORKER_URL + '/'),
      syncWorker: await probe(BRAuth.WORKER_URL + '/'),
    };
  } catch (e) { /* la sonda es best-effort: no debe romper el informe */ }
  return {
    at: new Date().toISOString(),
    status: SyncEngine.getStatus(),
    provider: SyncProvider.activeId(),
    connected: SyncProvider.isConnected(),
    filesSync: Blobs.isEnabled(),
    plus: License.isPlus(),
    diag: SyncEngine.getDiag(),
    serviceWorker: swDiag(),
    reachability,
    storage,
    userAgent: navigator.userAgent,
  };
}

// P24 F4 · Tus enlaces compartidos: copiar, retirar y cuántas veces se han abierto.
async function paintLinks(content) {
  const box = content.querySelector('#appset-links');
  if (!box) return;
  const Link = await import('../share/link.js');
  const links = Link.myLinks();
  if (!links.length) {
    box.innerHTML = `<p class="appset-muted">${t('Aún no has compartido ninguna estantería por enlace. Se hace desde el menú de la estantería.')}</p>`;
    return;
  }
  const day = (ts) => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  box.innerHTML = links.map(l => `
    <div class="appset-link" data-id="${escapeHtml(l.id)}">
      <div class="appset-link-text">
        <div class="appset-link-name">${escapeHtml(l.kind === 'book' ? t('Libro: {name}', { name: l.shelfName || '' }) : (l.shelfName || t('Estantería')))}</div>
        <div class="appset-link-meta">${escapeHtml(t('Creado el {a} · caduca el {b}', { a: day(l.createdAt), b: day(l.expiresAt) }))}<span class="appset-link-opens"></span></div>
      </div>
      <button class="appset-tpl-cancel appset-link-copy" data-act="copy">${icon('copy', { size: 'md' })} ${t('Copiar')}</button>
      <button class="appset-tpl-cancel appset-link-revoke" data-act="revoke">${icon('xmark', { size: 'md' })} ${t('Retirar')}</button>
    </div>`).join('');
  box.onclick = async (e) => {
    const btn = e.target.closest('[data-act]');
    const row = btn?.closest('.appset-link');
    const link = row && links.find(x => x.id === row.dataset.id);
    if (!link) return;
    if (btn.dataset.act === 'copy') {
      try { await navigator.clipboard.writeText(link.url); btn.innerHTML = `${icon('check', { size: 'md' })} ${t('Copiado')}`; }
      catch { btn.textContent = link.url; }
      return;
    }
    if (!(await confirmBox(t('Quien tenga el enlace de «{name}» ya no podrá abrirlo. Lo que ya hayan importado se queda en su biblioteca.', { name: link.shelfName || '' }),
      { title: t('Retirar enlace'), okText: t('Retirar'), danger: true }))) return;
    try { await Link.revokeLink(link); }
    catch { await confirmBox(t('No se pudo retirar. Comprueba la conexión y vuelve a probar.'), { title: t('Retirar enlace') }); return; }
    paintLinks(content);
  };
  // Aperturas, según el servidor. Lo que ya no está allí (caducó o se retiró desde otro
  // sitio) se marca retirado aquí también.
  const st = await Link.linkStats(links);
  for (const l of links) {
    const row = box.querySelector(`.appset-link[data-id="${CSS.escape(l.id)}"]`);
    if (!row || !(l.id in st)) continue;
    if (st[l.id] === null) { row.remove(); continue; }
    const n = st[l.id].opens;
    row.querySelector('.appset-link-opens').textContent = ' · ' + (n === 1 ? t('abierto 1 vez') : t('abierto {n} veces', { n }));
  }
  if (!box.querySelector('.appset-link')) paintLinks(content);
}

function wireData(content) {
  paintLinks(content);
  const msg = content.querySelector('#appset-data-msg');
  const show = (html, error = false) => {
    msg.innerHTML = html;
    msg.classList.toggle('is-error', error);
    msg.hidden = false;
  };

  content.querySelector('#appset-export-json').addEventListener('click', () => {
    Backup.downloadBackup().catch(e => show(t('No se pudo exportar: {msg}', { msg: e.message }), true));
  });
  content.querySelector('#appset-export-md').addEventListener('click', () => {
    Backup.downloadMarkdown().catch(e => show(t('No se pudo exportar: {msg}', { msg: e.message }), true));
  });

  content.querySelector('#appset-import-file').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const obj = JSON.parse(await file.text());
      const r = await Backup.importBackup(obj);
      show(`${icon('check', { size: 'sm' })} ${t('Importado: {a} ajustes y {b} registros.', { a: r.localKeys, b: r.aiRecords })} <button id="appset-reload" class="appset-data-reload">${t('Recargar para aplicar')}</button>`);
      content.querySelector('#appset-reload').addEventListener('click', () => location.reload());
    } catch (err) {
      show(t('No se pudo importar: {msg}', { msg: err.message }), true);
    } finally {
      e.target.value = '';   // permitir reimportar el mismo archivo
    }
  });

  wireDrive(content, show);

  // Diagnóstico de sync: estado vivo (se repinta con cada 'bookreader:sync-status'
  // mientras la sección está abierta) + volcado copiable para diagnosticar fuera.
  const diagEl = content.querySelector('#appset-sync-diag');
  const paintDiag = () => { diagEl.innerHTML = syncDiagHtml(); };
  syncDiagPainter = paintDiag;
  paintDiag();
  // Sincronizar ahora: el motor es automático (pull al abrir + cada 90 s + push
  // con debounce), pero cuando algo va mal "esperar al siguiente ciclo" es una
  // eternidad sin feedback. Este botón es el mismo ciclo, ya: dice qué ha bajado,
  // qué ha subido o el error concreto — usar la app y diagnosticar a la vez.
  content.querySelector('#appset-sync-now').addEventListener('click', async () => {
    show(t('Sincronizando…'));
    const r = await SyncEngine.syncNow();
    paintDiag();
    if (r === 'off') return show(SyncProvider.activeId() === 'drive' ? t('No está conectado a Drive.') : t('El sync de BookReader no está activo en este dispositivo.'), true);
    if (r === 'locked') return show(t('Otra pestaña está sincronizando. Prueba en unos segundos.'));
    if (r === 'error') {
      const diag = SyncEngine.getDiag();
      return show(t('No se pudo sincronizar: {msg}', { msg: diag.lastError }), true);
    }
    show(`${icon('check', { size: 'sm' })} ${t('Sincronizado: {a} ficheros recibidos y {b} libros enviados.', { a: r.pulled, b: r.pushed })}`);
  });
  content.querySelector('#appset-sync-copy').addEventListener('click', async () => {
    try {
      const report = JSON.stringify(await syncDiagReport(), null, 2);
      await navigator.clipboard.writeText(report);
      show(t('Diagnóstico copiado al portapapeles.'));
    } catch (err) {
      show(t('No se pudo copiar: {msg}', { msg: err.message }), true);
    }
  });
}

// ---- Google Drive (sync Fase 1: guardar/restaurar manual) -------------------

function wireDrive(content, show) {
  const offBlock = content.querySelector('#appset-drive-off');
  const onBlock = content.querySelector('#appset-drive-on');
  const filesCheck = content.querySelector('#appset-drive-files');
  const quotaEl = content.querySelector('#appset-drive-quota');
  const refresh = () => {
    // «Conectado» aquí es Drive conectado Y elegido: con el token de Google aún guardado pero
    // el sync en BookReader, este bloque ofrece volver a Drive, no sus botones.
    const on = DriveAuth.isConnected() && SyncProvider.activeId() === 'drive';
    offBlock.hidden = on;
    onBlock.hidden = !on;
    filesCheck.checked = Blobs.isEnabled();
    if (on) paintQuota();
  };

  const mb = (n) => (n / (1024 * 1024)).toFixed(1) + ' MB';
  const gb = (n) => (n / (1024 * 1024 * 1024)).toFixed(1) + ' GB';

  // La carpeta de la app NO se ve en drive.google.com pero consume los 15 GB de
  // la cuenta. Sin enseñarlo, quedarse sin espacio por culpa de los libros es un
  // misterio que el usuario no puede diagnosticar desde ninguna parte.
  async function paintQuota() {
    quotaEl.textContent = t('Consultando espacio…');
    try {
      const [info, used] = await Promise.all([Drive.storageInfo(), Drive.appUsage('bookreader/')]);
      const local = await Blobs.localEstimate();
      const drive = info.limit
        ? t('BookReader ocupa {used} de los {limit} de tu Drive ({usage} usados en total).',
          { used: mb(used), limit: gb(info.limit), usage: gb(info.usage) })
        : t('BookReader ocupa {used} en tu Drive.', { used: mb(used) });
      quotaEl.textContent = local
        ? drive + ' ' + t('En este dispositivo: {used}.', { used: mb(local.usage) })
        : drive;
    } catch (e) {
      quotaEl.textContent = e && e.message === 'reconnect'
        ? t('El permiso de Google caducó o fue revocado. Vuelve a conectar con Drive.')
        : t('No se pudo consultar el espacio de Drive.');
    }
  }

  filesCheck.addEventListener('change', async () => {
    Blobs.setEnabled(filesCheck.checked);
    show(filesCheck.checked
      ? t('Los archivos de tus libros se subirán a Drive en segundo plano.')
      : t('Se dejarán de subir archivos. Los que ya están en Drive siguen ahí.'));
    if (filesCheck.checked) Blobs.schedule();
  });

  refresh();

  // El error 'reconnect' (token revocado/caducado) degrada a "conectar de nuevo".
  const fail = (prefix) => (err) => {
    if (err.message === 'reconnect') {
      refresh();
      show(t('El permiso de Google caducó o fue revocado. Vuelve a conectar con Drive.'), true);
    } else {
      show(t(prefix) + ': ' + err.message, true);
    }
  };

  content.querySelector('#appset-drive-connect').addEventListener('click', async () => {
    // Venir del sync de BookReader es cambiar de proveedor: se ofrece pasar lo sincronizado.
    const fromBR = SyncProvider.activeId() === 'bookreader' && BRAuth.isConnected();
    if (fromBR && !(await confirmBox(t('Tu sync está ahora en BookReader. Al conectar Drive se pasa todo a Drive (también los archivos de los libros, si los tienes allí) y este dispositivo deja de usar el sync de BookReader.'),
      { title: t('Pasar mi sync a Google Drive'), okText: t('Conectar y pasar') }))) return;
    show(t('Abriendo la ventana de Google…'));
    try {
      await DriveAuth.connect();
    } catch (e) { fail('No se pudo conectar')(e); return; }
    refresh();
    if (fromBR) {
      await runMigration('bookreader', 'drive', show);
      BRAuth.disconnect();
    } else {
      show(`${icon('check', { size: 'sm' })} ${t('Drive conectado. La sincronización automática queda activada.')}`);
      SyncSwitch.activate('drive');   // primer sync inmediato
    }
    syncChoiceRepaint();
  });

  content.querySelector('#appset-drive-disconnect').addEventListener('click', () => {
    SyncEngine.setIntentionalOff(true);   // desconexión a propósito: el badge no avisa
    DriveAuth.disconnect();
    SyncEngine.refreshConnection();
    refresh();
    syncChoiceRepaint();
    show(t('Drive desconectado. Tus datos siguen en tu Drive y en este dispositivo.'));
  });

  content.querySelector('#appset-drive-save').addEventListener('click', () => {
    show(t('Guardando en Drive…'));
    DriveSync.saveToDrive((done, total) => show(`${t('Guardando en Drive…')} ${done}/${total}`))
      .then(r => show(`${icon('check', { size: 'sm' })} ${t('Guardado en Drive ({n} {libros}).', { n: r.books, libros: r.books === 1 ? t('libro') : t('libros') })}`))
      .catch(fail('No se pudo guardar'));
  });

  content.querySelector('#appset-drive-restore').addEventListener('click', () => {
    show(t('Restaurando desde Drive…'));
    DriveSync.restoreFromDrive((done, total) => show(`${t('Restaurando…')} ${done}/${total}`))
      .then(r => {
        if (!r) return show(t('No hay nada guardado en Drive todavía.'), true);
        // Recarga automática: lo restaurado aterriza en localStorage/IndexedDB y la
        // app en memoria no lo refleja. El botón "Recargar para aplicar" era un paso
        // que pedía entender un detalle interno; un respiro corto para leer el
        // resultado y la página sola lo aplica. (Importar backup y Recuperar
        // conservan el botón: son flujos donde quedarse a mirar es más habitual.)
        show(`${icon('check', { size: 'sm' })} ${t('Restaurado: {a} ajustes y {b} registros. Recargando…', { a: r.keys, b: r.records })}`);
        setTimeout(() => location.reload(), 1500);
      })
      .catch(fail('No se pudo restaurar'));
  });

  content.querySelector('#appset-drive-purge').addEventListener('click', async () => {
    const yes = await confirmBox(
      'Quita del historial de Drive las entradas “Sin título” bajo identidades viejas (de epub.js o del nombre de fichero), restos de versiones anteriores. No toca tus libros actuales. Es irreversible y puede perder subrayados muy antiguos que nunca se migraron. Te recomiendo “Descargar backup (JSON)” antes.',
      { title: 'Limpiar entradas huérfanas', okText: 'Limpiar', cancelText: 'Cancelar', danger: true }
    );
    if (!yes) return;
    show(t('Limpiando…'));
    try {
      const r = await Recovery.purgeOrphans();
      SyncEngine.syncNow();   // propaga el manifest limpio al resto de dispositivos
      show(`${icon('check', { size: 'sm' })} ${t('Limpieza hecha: {n} {entradas}.', { n: r.removed, entradas: r.removed === 1 ? t('entrada quitada') : t('entradas quitadas') })}`);
    } catch (e) { fail('No se pudo limpiar')(e); }
  });

  wireRecovery(content, show, fail);
  wireSyncChoice(content, show, fail);
  wireBookReaderSync(content, show, fail);
}

// ---- Elegir el sync (MON4 F3): sin sync · Google Drive · BookReader --------------
// El control segmentado solo ENSEÑA un panel; nada cambia hasta pulsar el botón de ese
// panel. Al abrir la sección se marca el proveedor que está en uso (o «Sin sync»).

let syncChoiceRepaint = () => {};

function currentChoice() {
  return SyncProvider.isConnected() ? SyncProvider.activeId() : 'none';
}

function wireSyncChoice(content, show) {
  const seg = content.querySelector('#appset-sync-choice');
  const panes = {
    none: content.querySelector('#appset-sync-pane-none'),
    drive: content.querySelector('#appset-sync-pane-drive'),
    bookreader: content.querySelector('#appset-sync-pane-bookreader'),
  };
  const offBtn = content.querySelector('#appset-sync-off');
  // Sin el Worker desplegado no se ofrece (ver bookreader-auth · available), salvo a quien ya
  // lo está usando.
  if (!BRAuth.available() && currentChoice() !== 'bookreader') seg.querySelector('[data-p="bookreader"]').hidden = true;
  let shown = currentChoice();
  const paint = () => {
    for (const [id, el] of Object.entries(panes)) el.hidden = id !== shown;
    seg.querySelectorAll('.segmented-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.p === shown);
      b.setAttribute('aria-pressed', String(b.dataset.p === shown));
    });
    offBtn.hidden = !SyncProvider.isConnected();
  };
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('.segmented-btn');
    if (!b) return;
    shown = b.dataset.p;
    paint();
    content.dispatchEvent(new CustomEvent('appset:sync-pane', { detail: shown }));
  });
  offBtn.addEventListener('click', () => {
    SyncEngine.setIntentionalOff(true);
    if (SyncProvider.activeId() === 'drive') DriveAuth.disconnect();
    else BRAuth.disconnect();
    SyncEngine.refreshConnection();
    show(t('Este dispositivo ya no sincroniza. Lo sincronizado sigue donde estaba.'));
    syncChoiceRepaint();
  });
  syncChoiceRepaint = () => {
    if (!content.isConnected) return;
    shown = currentChoice() === 'none' && shown !== 'none' ? shown : currentChoice();
    paint();
    content.dispatchEvent(new CustomEvent('appset:sync-pane', { detail: shown }));
  };
  paint();
}

// Pasar lo sincronizado de un proveedor a otro (F5), con el progreso en la línea de mensajes.
async function runMigration(from, to, show) {
  const steps = {
    pull: () => t('Trayendo lo último de tu sync actual…'),
    push: () => t('Subiendo tus datos al sync nuevo…'),
    files: (p) => t('Pasando los archivos de los libros: {a} de {b}…', { a: p.done + 1, b: p.total }),
    done: () => t('Terminando…'),
  };
  try {
    const r = await SyncSwitch.migrate(from, to, (p) => show(steps[p.step](p)));
    let msg = t('Hecho: tu sync está ahora en {name}.', { name: SyncProvider.get(to).label });
    if (r.copied) msg += ' ' + t('Archivos de libros pasados: {n}.', { n: r.copied });
    if (r.skipped) msg += ' ' + t('{n} archivos de libros se quedan donde estaban: el sync nuevo no los admite o está lleno.', { n: r.skipped });
    if (r.failed) msg += ' ' + failedFilesText(r.failed);
    show(`${icon('check', { size: 'sm' })} ${msg}`);
    return r;
  } catch (e) {
    show(t('No se pudo pasar el sync: {msg}', { msg: e.message === 'reconnect' ? reconnectText() : e.message }), true);
    return null;
  }
}

const failedFilesText = (n) => t('{n} archivos de libros no se pudieron pasar por un fallo de red. Siguen en Google Drive, que se queda conectado para reintentarlo con «Pasar los libros que faltan».', { n });

// ---- Sync de BookReader (MON4 F3) ------------------------------------------------

function wireBookReaderSync(content, show) {
  const $ = (id) => content.querySelector('#' + id);
  const blocks = { nolicense: $('appset-br-nolicense'), off: $('appset-br-off'), pair: $('appset-br-pair'), on: $('appset-br-on') };
  const statusEl = $('appset-br-status');
  const filesRow = $('appset-br-files-row');
  const filesCheck = $('appset-br-files');
  // El bloque de la clave sirve a dos casos: 'needs-key' (este sync ya tiene datos de otro
  // dispositivo) y 'other-device' (con esta licencia no hay nada, pero el usuario dice que ya lo
  // usa en otro). null = no se enseña.
  let needsKey = null;

  const day = (ts) => new Date(ts).toLocaleDateString(getLang(), { day: 'numeric', month: 'long' });

  const state = () => {
    if (!BRAuth.licenseKey()) return 'nolicense';
    if (needsKey) return 'pair';
    return SyncProvider.activeId() === 'bookreader' && BRAuth.isConnected() ? 'on' : 'off';
  };
  const paintPair = () => {
    $('appset-br-pair-text').textContent = needsKey === 'other-device'
      ? t('En tu otro dispositivo, ve a Ajustes → Datos → Añadir un dispositivo y escanea el código. Si no lo tienes a mano, escribe aquí tu clave de recuperación.')
      : t('Este sync ya tiene datos de otro dispositivo. Para verlos aquí, añade este dispositivo desde el otro (Ajustes → Datos → Añadir un dispositivo) o escribe tu clave de recuperación.');
    // «Empezar de cero» solo tiene sentido si hay algo que borrar.
    $('appset-br-startover').hidden = needsKey !== 'needs-key';
    $('appset-br-pair-back').hidden = needsKey !== 'other-device';
    $('appset-br-golicense').hidden = true;
  };
  const refresh = () => {
    const st = state();
    for (const [k, el] of Object.entries(blocks)) el.hidden = k !== st;
    if (st === 'pair') paintPair();
    $('appset-br-from-drive').hidden = !(st === 'on' && DriveAuth.isConnected());
    if (st === 'on') { paintStatus(); paintAgents(); }
  };

  // Agentes con acceso por MCP: nombre, último uso, caducidad y revocar.
  async function paintAgents() {
    const box = $('appset-br-agents');
    const day = (ts) => new Date(ts).toLocaleDateString(getLang(), { day: 'numeric', month: 'long' });
    let tokens;
    try { tokens = await BRAuth.mcpTokens(); }
    catch (e) { box.innerHTML = `<p class="appset-muted">${escapeHtml(t('No se pudo consultar: {msg}', { msg: e.message }))}</p>`; return; }
    box.innerHTML = tokens.map(tk => `
      <div class="appset-link" data-id="${escapeHtml(tk.id)}">
        <div class="appset-link-text">
          <div class="appset-link-name">${escapeHtml(tk.name)}</div>
          <div class="appset-link-meta">${escapeHtml([
            (tk.scopes || []).includes('write') ? t('Lee y escribe') : t('Solo lee'),
            (tk.scopes || []).includes('text') ? t('con el texto de los libros') : '',
            (tk.scopes || []).includes('library') ? t('organiza la biblioteca') : '',
            (tk.scopes || []).includes('upload') ? t('sube libros') : '',
            (tk.scopes || []).includes('delete') ? t('borra libros') : '',
            tk.lastUsedAt ? t('usado {when}', { when: ago(tk.lastUsedAt) }) : t('sin usar todavía'),
            t('caduca el {date}', { date: day(tk.expiresAt) }),
          ].filter(Boolean).join(' · '))}</div>
        </div>
        <button class="appset-tpl-cancel" data-act="revoke">${icon('xmark', { size: 'md' })} ${t('Revocar')}</button>
      </div>`).join('');
    box.onclick = async (e) => {
      const row = e.target.closest('[data-act="revoke"]')?.closest('.appset-link');
      const tk = row && tokens.find(x => x.id === row.dataset.id);
      if (!tk) return;
      const reads = (x) => (x.scopes || []).includes('text');
      const last = reads(tk) && !tokens.some(x => x !== tk && reads(x));
      if (!(await confirmBox(t('«{name}» dejará de poder leer tu biblioteca al momento.', { name: tk.name })
        + (last ? ' ' + t('Como ningún otro lee el texto de los libros, ese texto se borra del servidor; tus libros y notas se quedan.') : ''),
        { title: t('Revocar acceso'), okText: t('Revocar'), danger: true }))) return;
      try { await BRAuth.revokeMcpToken(tk.id); show(t('Acceso de «{name}» revocado.', { name: tk.name })); }
      catch (err) { show(t('No se pudo revocar: {msg}', { msg: err.message }), true); }
      paintAgents();
    };
    paintChanges();
    paintBookText();
  }

  // IA10 F1 · Cuántos libros puede leer un agente (los tokens con permiso de texto) y por qué
  // faltan los demás. La cola que los prepara corre sola tras cada sync (sync/book-text.js).
  let textTimer = null;
  async function paintBookText() {
    const box = $('appset-br-text');
    if (!box) return;
    bookTextPainter = () => { clearTimeout(textTimer); textTimer = setTimeout(paintBookText, 1500); };
    if (!BRAuth.bookTextWanted()) { box.hidden = true; return; }
    const BookText = await import('../sync/book-text.js');
    let cov;
    try { cov = await BookText.coverage(); } catch { box.hidden = true; return; }
    if (!BRAuth.bookTextWanted()) { box.hidden = true; return; }   // el servidor dice que ya no hay ninguno
    const by = (why) => cov.missing.filter(m => m.why === why);
    const titles = (list) => list.slice(0, 6).map(m => '«' + m.title + '»').join(', ') + (list.length > 6 ? ' ' + t('y {n} más', { n: list.length - 6 }) : '');
    const lines = [];
    const pending = by('pending'), file = by('file'), bad = [...by('parse'), ...by('empty')];
    if (cov.ok) lines.push(t('{n} en el índice para buscar en toda la biblioteca.', { n: cov.indexed }));
    if (cov.quotaFull) lines.push(t('No cabe más texto en tu sync. Libera espacio y se seguirá preparando.'));
    else if (pending.length) lines.push(cov.running ? t('Preparando {n} en segundo plano (nunca mientras lees).', { n: pending.length }) : t('{n} pendientes: se preparan tras el próximo sync.', { n: pending.length }));
    if (file.length) lines.push(t('Sin el fichero en este equipo ni en el sync: {list}. Se preparan desde el equipo que lo tenga.', { list: titles(file) }));
    if (bad.length) lines.push(t('Sin texto que leer (un PDF escaneado, por ejemplo): {list}.', { list: titles(bad) }));
    box.hidden = false;
    box.innerHTML = `<p class="appset-muted"><strong>${escapeHtml(t('Texto para agentes: {ok} de {total} libros.', { ok: cov.ok, total: cov.total }))}</strong></p>`
      + lines.map(l => `<p class="appset-muted">${escapeHtml(l)}</p>`).join('')
      + (pending.length && !cov.running && !cov.quotaFull ? `<button id="appset-br-text-now" class="appset-tpl-cancel appset-data-md">${icon('upload', { size: 'md' })} ${t('Preparar ahora')}</button>` : '');
    $('appset-br-text-now')?.addEventListener('click', () => { BookText.backfill(); paintBookText(); });
  }

  // Lo que los agentes cambiaron en la biblioteca, con «Deshacer» (sync/agent-undo.js).
  async function paintChanges() {
    const box = $('appset-br-changes');
    let changes;
    try { changes = (await BRAuth.mcpChanges()).filter(c => c.target === 'library'); }
    catch { box.hidden = true; return; }
    box.hidden = !changes.length;
    if (!changes.length) return;
    const what = (sm) => [
      sm.booksAdded ? t('{n} libros subidos', { n: sm.booksAdded }) : '',
      sm.booksDeleted ? t('{n} libros borrados', { n: sm.booksDeleted }) : '',
      sm.books ? t('{n} libros', { n: sm.books }) : '',
      sm.shelvesCreated ? t('{n} estanterías nuevas', { n: sm.shelvesCreated }) : '',
      sm.shelvesChanged ? t('{n} estanterías cambiadas', { n: sm.shelvesChanged }) : '',
      sm.shelvesDeleted ? t('{n} estanterías borradas', { n: sm.shelvesDeleted }) : '',
    ].filter(Boolean).join(', ') || t('sin cambios');
    box.innerHTML = `<p class="appset-muted">${t('Cambios recientes de agentes en tu biblioteca')}</p>` + changes.map(c => `
      <div class="appset-link" data-id="${escapeHtml(c.id)}">
        <div class="appset-link-text">
          <div class="appset-link-name">${escapeHtml(c.agent)} · ${escapeHtml(what(c.summary || {}))}</div>
          <div class="appset-link-meta">${escapeHtml(ago(c.createdAt))}${c.undoneAt ? ' · ' + escapeHtml(t('deshecho')) : ''}</div>
        </div>
        ${c.undoneAt ? '' : `<button class="appset-tpl-cancel" data-act="undo">${icon('undo', { size: 'md' })} ${t('Deshacer')}</button>`}
      </div>`).join('');
    box.onclick = async (e) => {
      const row = e.target.closest('[data-act="undo"]')?.closest('.appset-link');
      const ch = row && changes.find(x => x.id === row.dataset.id);
      if (!ch) return;
      if (!(await confirmBox(t('Los libros y estanterías que tocó «{name}» vuelven a como estaban antes de ese cambio. Si los has cambiado tú después, también se revierte.', { name: ch.agent }),
        { title: t('Deshacer el cambio del agente'), okText: t('Deshacer') }))) return;
      try {
        const { undoChange } = await import('../sync/agent-undo.js');
        const r = await undoChange(ch.id);
        show(r.already ? t('Ese cambio ya estaba deshecho.') : t('Deshecho: {books} libros y {shelves} estanterías como estaban.', { books: r.books, shelves: r.shelves }));
        SyncEngine.syncNow();
      } catch (err) { show(t('No se pudo deshacer: {msg}', { msg: err.message }), true); }
      paintChanges();
    };
  }

  const closeBiggest = () => {
    $('appset-br-biggest').setAttribute('aria-expanded', 'false');
    $('appset-br-biggest-list').hidden = true;
  };
  $('appset-br-biggest').addEventListener('click', (e) => {
    const box = $('appset-br-biggest-list');
    if (!box.hidden) { closeBiggest(); return; }
    e.currentTarget.setAttribute('aria-expanded', 'true');
    box.hidden = false;
    paintBiggest(box, async (id) => {
      close();
      (await import('../library/view.js')).showBookMenu(id);
    });
  });

  // ¿Lo último que se intentó subir no cupo? Cada tope lo sabe quien sube: los libros, su cola; los
  // datos, el último ciclo del motor.
  const refused = () => {
    const diag = SyncEngine.getDiag();
    return {
      files: Blobs.isEnabled() && Blobs.hasBlockedUploads(),
      data: diag.lastErrorAt > diag.lastOkAt && diag.lastReason === 'quota',
    };
  };

  async function paintStatus() {
    const space = $('appset-br-space'), biggest = $('appset-br-biggest');
    statusEl.hidden = false;
    statusEl.textContent = t('Consultando espacio…');
    try {
      const st = await BRAuth.status();
      let txt = st.files ? '' : t('Tu plan sincroniza notas, progreso y estudio; los archivos de los libros no.');
      if (st.readOnly) {
        txt = (t('Tu suscripción no está activa: el sync queda en solo lectura hasta el {date}, y después se borra. Pasa tu sync a Google Drive o descarga un backup antes.', { date: day(st.purgeAt) }) + ' ' + txt).trim();
      }
      statusEl.textContent = txt;
      statusEl.hidden = !txt;
      space.innerHTML = spaceHtml(st, { refused: refused(), agentText: BRAuth.bookTextWanted() });
      space.hidden = false;
      // En solo lectura no se puede borrar nada del sync: la lista no llevaría a ninguna parte.
      biggest.hidden = !st.files || st.readOnly;
      if (biggest.hidden) closeBiggest();
      // Alguien pidió «empezar de cero» sin la clave: este dispositivo la tiene y puede pararlo.
      $('appset-br-wipe').hidden = !st.wipeAt;
      if (st.wipeAt) {
        $('appset-br-wipe-text').textContent = t('Se pidió borrar tu sync desde un dispositivo sin la clave. Se borrará el {date}. Si no fuiste tú, o ya no hace falta, cancélalo.', { date: day(st.wipeAt) });
      }
      filesRow.hidden = !st.files || st.readOnly;
      filesCheck.checked = Blobs.isEnabled();
    } catch (e) {
      space.hidden = biggest.hidden = true;
      closeBiggest();
      statusEl.textContent = e && e.message === 'reconnect' ? SyncProvider.get('bookreader').text.reconnect() : t('No se pudo consultar el sync: {msg}', { msg: e.message });
    }
  }

  // Ya está la clave: activar el proveedor. Si el sync estaba en Drive, se pasa todo (F5) y
  // Drive se desconecta; si no, basta con el primer ciclo.
  async function finishEnable() {
    needsKey = null;
    const fromDrive = SyncProvider.activeId() === 'drive' && DriveAuth.isConnected();
    if (fromDrive) {
      // Drive se desconecta solo si no se ha quedado ningún libro por pasar: si no, sería la
      // única copia de esos ficheros y no habría desde dónde reintentarlo.
      const r = await runMigration('drive', 'bookreader', show);
      if (r && !r.failed) DriveAuth.disconnect();
    } else {
      show(t('Sincronizando…'));
      const r = await SyncSwitch.activate('bookreader');
      if (r === 'error') show(t('No se pudo sincronizar: {msg}', { msg: SyncEngine.getDiag().lastError }), true);
      else show(`${icon('check', { size: 'sm' })} ${t('Sync de BookReader activado. A partir de ahora se sincroniza solo.')}`);
    }
    refresh();
    syncChoiceRepaint();
  }

  const fail = (prefix) => (e) => show(t(prefix) + ': ' + (e.message === 'reconnect' ? SyncProvider.get('bookreader').text.reconnect() : e.message), true);

  $('appset-br-license').addEventListener('click', () => selectSection('license'));

  $('appset-br-enable').addEventListener('click', async () => {
    // Pasar desde Drive ya es una decisión explícita (y los datos buenos están en Drive): ahí no
    // se pregunta si es el primer dispositivo.
    const fromDrive = SyncProvider.activeId() === 'drive' && DriveAuth.isConnected();
    if (fromDrive &&
      !(await confirmBox(t('Tu sync está ahora en Google Drive. Se pasa todo al sync de BookReader (también los archivos de los libros, si tu plan los incluye) y este dispositivo se desconecta de Drive. Lo que hay en tu Drive no se borra.'),
        { title: t('Pasar mi sync a BookReader'), okText: t('Pasar a BookReader') }))) return;
    show(t('Activando…'));
    try {
      let r = await BRAuth.enable({ firstDevice: fromDrive });
      if (r.state === 'needs-key') { needsKey = 'needs-key'; refresh(); show(t('Hace falta la clave de tu sync.')); paintWipeNote(); return; }
      if (r.state === 'first-device?') {
        // Con esta licencia no hay nada. El servidor no puede saber si el usuario ya sincroniza
        // con OTRA licencia, así que se pregunta en vez de crear un sync vacío en silencio.
        show('');
        const choice = await choiceBox(t('Si ya lo tienes en otro móvil u ordenador, conecta este a ese sync para no empezar uno vacío.'), {
          title: t('¿Ya usas el sync en otro dispositivo?'),
          choices: [{ value: 'other', label: t('Sí, ya lo uso en otro') }, { value: 'first', label: t('No, es el primero') }],
        });
        if (choice === 'other') { needsKey = 'other-device'; refresh(); return; }
        if (choice !== 'first') return;
        show(t('Activando…'));
        r = await BRAuth.enable({ firstDevice: true });
        if (r.state === 'needs-key') { needsKey = 'needs-key'; refresh(); show(t('Hace falta la clave de tu sync.')); return; }
      }
      await finishEnable();
    } catch (e) { fail('No se pudo activar')(e); }
  });

  // En el bloque de la clave: si ya se pidió borrar el sync, cuándo.
  async function paintWipeNote() {
    const note = $('appset-br-wipe-note');
    note.hidden = true;
    try {
      const st = await BRAuth.status();
      if (st.wipeAt) {
        note.textContent = t('Ya pediste empezar de cero: tu sync se vaciará el {date}. Después podrás activarlo de nuevo.', { date: day(st.wipeAt) });
        note.hidden = false;
      }
    } catch { /* sin red: sin la nota */ }
  }

  $('appset-br-pair-back').addEventListener('click', () => { needsKey = null; refresh(); show(''); });
  $('appset-br-golicense').addEventListener('click', () => selectSection('license'));

  $('appset-br-usecode').addEventListener('click', async () => {
    show(t('Comprobando la clave…'));
    try {
      await BRAuth.useRecoveryCode($('appset-br-code').value);
      $('appset-br-code').value = '';
      await finishEnable();
    } catch (e) {
      show(e.message, true);
      $('appset-br-golicense').hidden = e.code !== 'other_license';
    }
  });

  $('appset-br-startover').addEventListener('click', async () => {
    let n = 0;
    try { n = (await BRAuth.status()).objects; } catch { /* sin el número */ }
    for (;;) {
      const choice = await choiceBox(t('Tu sync tiene {n} ficheros que solo se pueden leer con la clave perdida. Si los borras, lo que no esté en este dispositivo se pierde para siempre. Antes, descarga un backup de este dispositivo.', { n }), {
        title: t('Empezar de cero'),
        choices: [{ value: 'backup', label: t('Descargar backup') }, { value: 'wipe', label: t('Borrar y empezar'), danger: true }],
      });
      if (choice === 'backup') {
        try { await Backup.downloadBackup(); } catch (e) { show(t('No se pudo descargar el backup: {msg}', { msg: e.message }), true); }
        continue;
      }
      if (choice !== 'wipe') return;
      break;
    }
    try {
      const r = await BRAuth.startOver();
      if (r.state === 'scheduled') {
        // Sin la clave, el servidor no borra al momento (con la licencia sola nadie debe poder
        // vaciar un sync): lo apunta y cualquier dispositivo con la clave puede pararlo.
        await alertBox(t('Sin la clave, el borrado no es inmediato: tu sync se vaciará el {date}. Si algún dispositivo tuyo aún tiene la clave, desde él se puede cancelar. Pasada esa fecha, vuelve aquí y activa el sync.', { date: day(r.wipeAt) }),
          { title: t('Empezar de cero') });
        paintWipeNote();
        return;
      }
      await finishEnable();
    } catch (e) { fail('No se pudo empezar de cero')(e); }
  });

  $('appset-br-wipe-cancel').addEventListener('click', async () => {
    try {
      await BRAuth.cancelWipe();
      show(`${icon('check', { size: 'sm' })} ${t('Borrado cancelado. Tu sync sigue como estaba.')}`);
      paintStatus();
    } catch (e) { fail('No se pudo cancelar el borrado')(e); }
  });

  $('appset-br-pairlink').addEventListener('click', async () => {
    const { openPairDialog } = await import('./pair-dialog.js');
    openPairDialog({ onPaired: () => paintStatus() });
  });

  $('appset-br-recovery').addEventListener('click', async () => {
    const box = $('appset-br-recovery-box');
    if (!box.hidden) { box.hidden = true; return; }
    $('appset-br-recovery-code').textContent = await BRAuth.recoveryCode();
    box.hidden = false;
  });
  $('appset-br-recovery-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('appset-br-recovery-code').textContent); show(t('Clave copiada.')); }
    catch (e) { show(t('No se pudo copiar: {msg}', { msg: e.message }), true); }
  });
  $('appset-br-recovery-save').addEventListener('click', async () => {
    Backup.downloadText('bookreader-clave-de-sync.txt',
      t('Clave de recuperación del sync de BookReader') + '\n\n' + (await BRAuth.recoveryCode()) + '\n\n' +
      t('Quien tenga esta clave y tu licencia puede leer lo que sincronizas. Guárdala en un sitio seguro.') + '\n', 'text/plain');
  });

  filesCheck.addEventListener('change', () => {
    Blobs.setEnabled(filesCheck.checked);
    show(filesCheck.checked
      ? t('Los archivos de tus libros se subirán al sync en segundo plano.')
      : t('Se dejarán de subir archivos. Los que ya están en el sync siguen ahí.'));
    if (filesCheck.checked) Blobs.schedule();
  });

  $('appset-br-history').addEventListener('click', (e) => openHistory(e.currentTarget, show, fail));

  $('appset-br-agent-create').addEventListener('click', async () => {
    const form = await formBox({
      title: t('Conectar un agente'),
      message: t('Siempre puede leer tus libros, subrayados, notas y mazos. Lo demás, solo si lo marcas.'),
      okText: t('Crear token'),
      fields: [
        { name: 'name', label: t('¿Qué agente es?'), placeholder: t('Claude Code en el portátil'), hint: t('Te servirá para reconocerlo en la lista y revocarlo.') },
        { name: 'scopes', type: 'checks', label: t('Además puede…'), value: [], options: [
          { value: 'write', label: t('Cambiar mis mazos y tarjetas, y crear mapas mentales, infografías y resúmenes') },
          { value: 'text', label: t('Leer el texto de mis libros') },
          { value: 'library', label: t('Organizar mi biblioteca: estanterías, estado y títulos de los libros') },
          { value: 'upload', label: t('Subir libros (EPUB y PDF) a mi biblioteca') },
          { value: 'delete', label: t('Borrar libros de mi biblioteca (no sus subrayados ni notas)') },
        ] },
      ],
    });
    const name = ((form && form.name) || '').trim();
    if (!name) return;
    try {
      const tk = await BRAuth.createMcpToken(name, { scopes: form.scopes || [] });
      $('appset-br-agent-name').textContent = tk.name;
      $('appset-br-agent-token').textContent = tk.token;
      $('appset-br-agent-cmd').textContent = `claude mcp add --transport http bookreader ${BRAuth.MCP_URL} --header "Authorization: Bearer ${tk.token}"`;
      $('appset-br-agent-new').hidden = false;
      paintAgents();
    } catch (e) { fail('No se pudo crear el token')(e); }
  });
  const copyFrom = (id) => async () => {
    try { await navigator.clipboard.writeText($(id).textContent); show(t('Copiado.')); }
    catch (e) { show(t('No se pudo copiar: {msg}', { msg: e.message }), true); }
  };
  $('appset-br-agent-copy').addEventListener('click', copyFrom('appset-br-agent-token'));
  $('appset-br-agent-copycmd').addEventListener('click', copyFrom('appset-br-agent-cmd'));

  // Lo que la migración no pudo pasar por la red, desde el Drive que se quedó conectado.
  $('appset-br-from-drive').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await SyncSwitch.copyFiles('drive', 'bookreader', null,
        (p) => p.step === 'files' && show(t('Pasando los archivos de los libros: {a} de {b}…', { a: p.done + 1, b: p.total })));
      let msg = t('Archivos de libros pasados: {n}.', { n: r.copied });
      if (r.skipped) msg += ' ' + t('{n} archivos de libros se quedan donde estaban: el sync nuevo no los admite o está lleno.', { n: r.skipped });
      if (r.failed) msg += ' ' + failedFilesText(r.failed);
      else { DriveAuth.disconnect(); msg += ' ' + t('Ya no queda nada en Drive por pasar: este dispositivo se desconecta de Drive.'); }
      show(`${icon('check', { size: 'sm' })} ${msg}`, !!r.failed);
    } catch (err) {
      show(t('No se pudo pasar el sync: {msg}', { msg: err.message === 'reconnect' ? reconnectText() : err.message }), true);
    } finally {
      btn.disabled = false;
      refresh();
    }
  });

  $('appset-br-to-drive').addEventListener('click', () => {
    // Pasar a Drive empieza por conectar Drive: es el botón del panel de Drive, que ya sabe
    // migrar cuando el sync está en BookReader.
    content.querySelector('#appset-sync-choice .segmented-btn[data-p="drive"]').click();
    content.querySelector('#appset-drive-connect').click();
  });

  $('appset-br-disconnect').addEventListener('click', async () => {
    if (!(await confirmBox(t('Este dispositivo deja de sincronizar y olvida la clave del sync. Lo sincronizado sigue en el resto de tus dispositivos; para volver aquí, usa el enlace de otro dispositivo o tu clave de recuperación.'),
      { title: t('Desconectar este dispositivo'), okText: t('Desconectar') }))) return;
    SyncEngine.setIntentionalOff(true);
    BRAuth.disconnect();
    SyncEngine.refreshConnection();
    refresh();
    syncChoiceRepaint();
    show(t('Desconectado. Tus datos siguen en este dispositivo.'));
  });

  content.addEventListener('appset:sync-pane', (e) => { if (e.detail === 'bookreader') refresh(); });
  refresh();
}

// ---- Sección Licencia (BookReader Plus vía Polar, ADR-061) ----------------------
// Estados: sin licencia (input para activar + compra), Plus (key enmascarada + gestión de
// dispositivos en el portal), revocada (aviso + reactivar). Los datos nunca se tocan.

// La clave nunca se muestra en claro por defecto: va en un input de tipo password con ojo
// y Copiar (ver keyRowHtml). maskKey ya no tiene uso en la UI — la enmascarada era la
// fuente del bug de la clave incopiable.
function licenseHtml() {
  const s = License.getState();
  const mockNote = License.isMock()
    ? `<p class="appset-muted appset-lic-mock">${icon('shield', { size: 'sm' })} ${t('Modo simulado (aún sin plataforma de pagos): cualquier clave <code>BKRD-…</code> activa Plus para probar.')}</p>`
    : '';

  if (s && s.key && !s.revoked) {
    const since = s.validatedAt ? new Date(s.validatedAt).toLocaleDateString(getLang()) : '';
    return `<div class="appset-section">
      <h3 class="appset-h3">${t('Licencia')}</h3>
      <p class="appset-lic-state is-pro">${icon('check', { size: 'md' })} ${t('BookReader Plus activo')}</p>
      ${keyRowHtml('appset-lic-key', s.key, 'BKRD-XXXX-XXXX-XXXX')}
      <p class="appset-muted">${t('Última verificación: {date}. Si un día no puede comprobarse (sin conexión, por ejemplo), la licencia sigue activa 30 días desde esa fecha.', { date: escapeHtml(since) })}</p>
      <button id="appset-lic-portal" class="btn btn--primary primary-btn appset-save">${icon('user', { size: 'md' })} ${t('Gestionar dispositivos y recibos')}</button>
      <button id="appset-lic-remove" class="appset-tpl-cancel appset-data-md">${t('Quitar la licencia de este navegador')}</button>
      <p class="appset-muted">${t('Quitar la licencia aquí no libera el hueco de dispositivo: eso se hace en el portal.')}</p>
      ${mockNote}
    </div>`;
  }

  const revokedNote = s && s.revoked
    ? `<p class="appset-err">${t('Tu licencia dejó de ser válida (¿reembolso o revocación?). Tus datos siguen intactos y la app sigue entera, sin lo de Plus.')}</p>`
    : '';
  return `<div class="appset-section">
    <h3 class="appset-h3">${t('Licencia')}</h3>
    ${revokedNote}
    <p class="appset-muted">${t('Todo BookReader es gratis. Plus ({price}) añade lo que nos cuesta mantener: Claude o ChatGPT conectados a tu biblioteca, el sync de BookReader sin configurar Drive y la IA incluida.', { price: escapeHtml(t(License.CONFIG.price)) })}</p>
    <label class="appset-label" for="appset-lic-key">${t('Clave de licencia')}</label>
    <input id="appset-lic-key" class="appset-input" placeholder="BKRD-XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false" />
    <button id="appset-lic-activate" class="btn btn--primary primary-btn appset-save">${t('Activar en este dispositivo')}</button>
    ${License.CONFIG.checkoutUrl ? `<button id="appset-lic-buy" class="appset-tpl-cancel appset-data-md">${t('Conseguir BookReader Plus')}</button>` : ''}
    <p class="appset-err" id="appset-lic-err" hidden></p>
    <p class="appset-muted">${t('La clave llega por email al comprar y siempre puedes recuperarla en el portal de cliente.')}</p>
    ${mockNote}
  </div>`;
}

function wireLicense(content) {
  // Ojo + Copiar de la fila de clave activa (Plus). El binder es el mismo que el del Agente:
  // sin esto, la fila de licencia se quedaba sin ojo ni Copiar — el binder no llegaba a
  // esta sección.
  wireKeyAndCopy(content);
  const portal = content.querySelector('#appset-lic-portal');
  if (portal) {
    portal.addEventListener('click', () => window.open(License.CONFIG.portalUrl, '_blank', 'noopener'));
    content.querySelector('#appset-lic-remove').addEventListener('click', async () => {
      if (await confirmBox(
        'Este navegador se queda sin lo de Plus. Tus datos no se tocan y podrás reactivar con la misma clave.',
        { title: 'Quitar licencia', okText: 'Quitar' })) {
        License.removeLocal();
        selectSection('license');
      }
    });
    return;
  }

  const keyEl = content.querySelector('#appset-lic-key');
  const err = content.querySelector('#appset-lic-err');
  const btn = content.querySelector('#appset-lic-activate');
  btn.addEventListener('click', async () => {
    err.hidden = true;
    btn.disabled = true; btn.textContent = t('Activando…');
    try {
      await License.activate(keyEl.value);
      selectSection('license');
    } catch (e) {
      // El límite de activaciones nunca es un callejón sin salida: la causa típica es
      // una purga de storage del navegador; el portal libera el hueco fantasma.
      err.innerHTML = e.code === 'limit'
        ? `${escapeHtml(e.message)} ${t('¿Borraste datos de navegación o reinstalaste? Libera un dispositivo en')}
           <a href="${escapeHtml(License.CONFIG.portalUrl)}" target="_blank" rel="noopener">${t('el portal de cliente')}</a> ${t('y reintenta')}.`
        : escapeHtml(e.message);
      err.hidden = false;
      btn.disabled = false; btn.textContent = t('Activar en este dispositivo');
    }
  });
  content.querySelector('#appset-lic-buy')?.addEventListener('click', () =>
    window.open(License.CONFIG.checkoutUrl, '_blank', 'noopener'));
}

// ---- Historial de versiones (Fase 3: recuperación) --------------------------
//
// Overlay DEDICADO a pantalla completa (no un panel inline al fondo de Ajustes: eso
// enterraba un scroll anidado dentro de otro scroll — la queja del usuario). Una sola
// zona scrollable de altura completa (flex:1), cabecera sticky, buscador en vivo y
// drill-down libros→versiones que REEMPLAZA el contenido en vez de anexarlo. Se apila
// encima del overlay de Ajustes; al cerrar devuelve el foco al botón que lo abrió.

function fmtDate(iso) {
  try { return new Date(iso).toLocaleString(getLang()); } catch { return iso; }
}

let histOverlay = null;
let histReturnFocus = null;

function historyIsOpen() {
  return histOverlay && histOverlay.style.display !== 'none';
}

function ensureHistoryOverlay() {
  if (histOverlay) return histOverlay;
  histOverlay = document.createElement('div');
  histOverlay.id = 'appset-history-overlay';
  histOverlay.className = 'appset histov';
  histOverlay.style.display = 'none';
  histOverlay.innerHTML = `
    <div class="histov-card" role="dialog" aria-modal="true" aria-labelledby="histov-title">
      <div class="histov-head">
        <button class="histov-back" type="button" hidden>${icon('chevron-left', { size: 'md' })}<span>${t('Volver')}</span></button>
        <div class="histov-titles">
          <h2 class="histov-title" id="histov-title">${t('Historial de versiones')}</h2>
          <p class="histov-sub"></p>
        </div>
        <button class="histov-close" type="button" title="${t('Cerrar')}" aria-label="${t('Cerrar')}">${icon('xmark')}</button>
      </div>
      <div class="histov-search-wrap"><input type="search" class="histov-search" placeholder="${t('Buscar libro…')}" aria-label="${t('Buscar libro')}" /></div>
      <div class="histov-list"></div>
      <p class="histov-foot appset-muted"></p>
    </div>`;
  document.body.appendChild(histOverlay);
  histOverlay.querySelector('.histov-close').addEventListener('click', closeHistory);
  histOverlay.addEventListener('click', (e) => { if (e.target === histOverlay) closeHistory(); });
  return histOverlay;
}

function closeHistory() {
  if (histOverlay) histOverlay.style.display = 'none';
  const el = histReturnFocus; histReturnFocus = null;
  if (el && el.focus) el.focus();
}

function wireRecovery(content, show, fail) {
  const btn = content.querySelector('#appset-drive-history');
  btn.addEventListener('click', () => openHistory(btn, show, fail));
}

function openHistory(trigger, show, fail) {
  const ov = ensureHistoryOverlay();
  histReturnFocus = trigger || null;
  ov.style.display = 'flex';
  const onDrive = SyncProvider.activeId() === 'drive';
  ov.querySelector('.histov-foot').textContent = onDrive
    ? t('Drive conserva las copias de cada libro unos 30 días.')
    : t('El sync de BookReader guarda las últimas copias de cada libro durante 30 días.');

  const backBtn = ov.querySelector('.histov-back');
  const titleEl = ov.querySelector('.histov-title');
  const subEl = ov.querySelector('.histov-sub');
  const searchWrap = ov.querySelector('.histov-search-wrap');
  const search = ov.querySelector('.histov-search');
  const list = ov.querySelector('.histov-list');
  let books = [];               // {id, title(raw|null), clean}
  let onBack = null;            // handler del nivel actual (null en el nivel raíz)

  // Esc: primero retrocede un nivel; si ya estás en la raíz, cierra.
  const onKey = (e) => {
    if (e.key !== 'Escape' || !historyIsOpen()) return;
    e.stopPropagation();        // que Ajustes no se cierre por debajo
    if (onBack) onBack(); else closeHistory();
  };
  ov.onkeydown = onKey;

  const setHead = (title, sub, back) => {
    titleEl.textContent = title;
    subEl.textContent = sub || '';
    onBack = back || null;
    backBtn.hidden = !back;
  };
  backBtn.onclick = () => { if (onBack) onBack(); };

  // --- Nivel 1: libros ---
  async function renderBooks() {
    setHead(t('Historial de versiones'), '', null);
    searchWrap.hidden = true;
    search.value = '';
    list.innerHTML = `<p class="appset-muted histov-pad">${t('Cargando libros…')}</p>`;
    try {
      books = (await Recovery.listBooks()).map(b => ({ ...b, clean: Recovery.cleanTitle(b.title) }));
      if (!books.length) {
        list.innerHTML = `<p class="appset-muted histov-empty">${onDrive
          ? t('Aún no hay copias en Drive. Pulsa “Guardar en Drive” para empezar a tener historial.')
          : t('Aún no hay copias. Se guardan solas a medida que sincronizas.')}</p>`;
        return;
      }
      searchWrap.hidden = books.length < 8;   // buscador solo cuando de verdad hace falta
      subEl.textContent = onDrive
        ? t('{n} {libros} con copias en Drive', { n: books.length, libros: books.length === 1 ? t('libro') : t('libros') })
        : t('{n} {libros} con copias', { n: books.length, libros: books.length === 1 ? t('libro') : t('libros') });
      paintBooks('');
      (searchWrap.hidden ? list.querySelector('.histov-book') : search)?.focus();
    } catch (e) { fail('No se pudo cargar el historial')(e); closeHistory(); }
  }

  function paintBooks(q) {
    const needle = q.trim().toLowerCase();
    const shown = needle
      ? books.filter(b => (b.clean + ' ' + (b.title || '') + ' ' + b.id).toLowerCase().includes(needle))
      : books;
    if (!shown.length) {
      list.innerHTML = `<p class="appset-muted histov-empty">${t('Ningún libro coincide con «{q}».', { q: escapeHtml(q.trim()) })}</p>`;
      return;
    }
    const label = (b) => b.clean
      ? `<span class="histov-book-title">${escapeHtml(b.clean)}</span>`
      : `<span class="histov-book-title histov-untitled">${t('Sin título')}</span><span class="histov-book-id">${escapeHtml(b.id.slice(0, 16))}…</span>`;
    list.innerHTML = shown.map(b =>
      `<button class="histov-book" type="button" data-id="${escapeHtml(b.id)}" data-title="${escapeHtml(b.clean || t('Sin título'))}" title="${escapeHtml(b.clean || b.id)}">${label(b)}</button>`
    ).join('');
    list.querySelectorAll('.histov-book').forEach(el =>
      el.addEventListener('click', () => renderVersions(el.dataset.id, el.dataset.title)));
  }

  search.oninput = () => { if (!searchWrap.hidden) paintBooks(search.value); };

  // --- Nivel 2: versiones de un libro ---
  async function renderVersions(bookId, title) {
    setHead(title, t('Cargando…'), renderBooks);
    searchWrap.hidden = true;
    list.innerHTML = `<p class="appset-muted histov-pad">${t('Cargando versiones…')}</p>`;
    backBtn.focus();
    try {
      const versions = await Recovery.listVersions(bookId);
      if (!versions.length) {
        subEl.textContent = '';
        list.innerHTML = `<p class="appset-muted histov-empty">${t('Este libro solo tiene la versión actual.')}</p>`;
        return;
      }
      subEl.textContent = t('{n} {versiones}', { n: versions.length, versiones: versions.length === 1 ? t('versión guardada') : t('versiones guardadas') });
      list.innerHTML = versions.map((v, i) =>
        `<div class="histov-ver" data-file="${escapeHtml(v.fileId)}" data-rev="${escapeHtml(v.id)}">
          <div class="histov-ver-info">
            <span class="histov-ver-date">${fmtDate(v.modifiedTime)}${i === 0 ? t(' · actual') : ''}</span>
          </div>
          <button class="histov-ver-btn" type="button" ${i === 0 ? 'disabled' : ''}>${t('Restaurar')}</button>
        </div>`).join('');
      list.querySelectorAll('.histov-ver').forEach(row => {
        const rbtn = row.querySelector('.histov-ver-btn');
        if (rbtn.disabled) return;
        rbtn.addEventListener('click', () => restore(bookId, row.dataset.file, row.dataset.rev, title));
      });
    } catch (e) { fail('No se pudieron cargar las versiones')(e); }
  }

  async function restore(bookId, fileId, revisionId, title) {
    const yes = await confirmBox(
      t('Se re-añadirán los subrayados y marcadores de «{title}» que se hubieran borrado tras esa fecha. Lo que hayas añadido después se conserva.', { title }),
      { title: 'Recuperar esta versión', okText: 'Recuperar', cancelText: 'Cancelar' }
    );
    if (!yes) return;
    try {
      const r = await Recovery.restoreVersion(bookId, fileId, revisionId);
      SyncEngine.syncNow(); // propaga la recuperación al resto de dispositivos
      closeHistory();
      show(`${icon('check', { size: 'sm' })} ${t('Recuperados {n} elementos.', { n: r.recovered })} <button id="appset-rec-reload" class="appset-data-reload">${t('Recargar para aplicar')}</button>`);
      document.querySelector('#appset-rec-reload')?.addEventListener('click', () => location.reload());
    } catch (e) { fail('No se pudo recuperar')(e); }
  }

  renderBooks();
}

export function open(section = 'agent') {
  // Ajustes comparte hoja con el agente (css/agent.css, perezosa). Idempotente: si el
  // precalentado de app.js ya la trajo, esto no hace nada.
  loadAgentCss().catch(e => console.warn('agent.css:', e));
  ensureOverlay();
  agentDraft = null;   // el borrador solo cruza entre vistas, no entre aperturas
  overlay.style.display = 'flex';
  selectSection(visibleSections().some(s => s.id === section) ? section : 'agent');
}

export function close() {
  if (overlay) overlay.style.display = 'none';
}

export function isOpen() {
  return !!overlay && overlay.style.display !== 'none';
}
