import { kindOf } from './file-kind.js';
import * as Settings from './settings.js';
import * as Bookmarks from './bookmarks.js';
import * as Highlights from './highlights.js';
import * as EpubReader from './epub-reader.js';
import * as PdfReader from './pdf-reader.js';
import * as Storage from './storage.js';
import * as AiDB from './ai/db.js';
import { hydrateIcons, icon } from './ui/icons.js';
import { setSidebar, toggleSidebar, initSidebarState, isSidebarOpen, closeIfCovering } from './ui/sidebar.js';
import * as TocMarks from './toc-marks.js';
import { initReadingPop, isReadingPopOpen } from './ui/reading-pop.js';
import * as Samples from './samples.js';
import { brandMark, startBookSplash, buildVersion, vigilarBuild } from './ui/brand.js';
import { mergeFileMeta, editBookMeta } from './library/book-meta.js';
import { countBookWords, countPdfWords, updateProgressDetail, getCurrentPct, WORDS_PER_LOCATION } from './progress.js';
import * as FeatureGuide from './ui/feature-guide.js';
import * as ReadingLog from './reading-log.js';
import { initHighlights, loadSharedHighlights, setupHighlights, setupPdfSelection, drawPdfHighlights, placePendingPdfHighlights, placePendingEpubHighlights, renderHighlights, goToHighlight, applyStoredHighlights, repaintStoredHighlights, hideHighlightTooltip, pdfHighlightAt, pdfFractionalRects, pdfRectToBox, setBookMeta } from './highlights-ui.js';
import { initBookmarkButton, updateBookmarkButton, renderBookmarks } from './bookmarks-ui.js';
import * as Library from './library/view.js';
import * as LibStore from './library/store.js';
import * as ChapterGate from './ai/chapter-gate.js';
import * as Search from './search.js';
import { escapeHtml } from './ui/escape.js';
import { openImageZoom } from './image-zoom.js';
import { alertBox, confirmBox, formBox } from './ui/dialog.js';
import { rangeForText } from './pdf-locate.js';
import { migrateSchema, purgeExpiredTombstones } from './sync/schema.js';
import * as SyncEngine from './sync/engine.js';
import * as SyncProvider from './sync/provider.js';
import * as Aliases from './sync/aliases.js';
import { THUMB_WIDTH } from './sync/library-sync.js';
import * as License from './license.js';
import { toast } from './ai/toast.js';
import { unreachableHost } from './sync/net.js';
import * as Jobs from './ai/jobs.js';
import * as JobBadge from './ai/job-badge.js';
import { syncBadge } from './ai/study.js';
import * as WakeLock from './ui/wake-lock.js';
import { t, translateDom, getLang } from './i18n.js';
import * as Hints from './ui/hints.js';
import { prefetchVendor } from './vendor-loader.js';
import { guardarLibrerias } from './vendor-cache.js';
import { loadAgentCss } from './css-loader.js';
import { restoreSheetSnap, sheetReservedPx } from './ai/sheet-height.js';
import { repairGatewayConfig } from './ai/gateway-repair.js';
import { helpUrl, helpAttrs } from './ui/help-link.js';
import { repairOrphanDecks } from './ai/deck-repair.js';
import * as Minimap from './ui/minimap.js';
import * as CommandPalette from './ui/command-palette.js';

// ============ CARGA PEREZOSA ============
// Módulos grandes que NO hacen falta para pintar la biblioteca. Con imports estáticos
// entraban en la cascada de arranque —cuatro rondas secuenciales de descubrimiento
// antes del primer pixel—; con `import()` solo se piden cuando se usan. Sigue sin
// haber bundler (ADR-023): es `import()` nativo sobre los mismos módulos ES.

// Ajustes de la app (~72 KB): siempre lo abre un clic, nunca el arranque.
async function openAppSettings(seccion) {
  const AppSettings = await import('./ui/app-settings.js');
  return AppSettings.open(seccion);
}

// Panel del agente (~470 KB con su subárbol: mapa mental, flashcards, feynman,
// study, resumen). Se calienta en tiempo ocioso tras el primer pintado, y quien lo
// necesita antes lo espera: `panel()` devuelve siempre el módulo ya cargado, así que
// el orden de las llamadas —incluido `setBook`, que arbitra el cambio de libro con su
// propio `bookSeq`— se mantiene tal cual estaba.
// `panel()` resuelve al módulo YA inicializado: init() monta el DOM del panel y engancha
// sus listeners, y todo lo demás (setOpen, setBook, quoteSelection) lo da por hecho. Al
// centralizarlo aquí, el orden es el mismo que cuando init() corría en el arranque.
let aiPanelPromise = null;
function panel() {
  if (!aiPanelPromise) {
    aiPanelPromise = import('./ai/panel.js').then((AiPanel) => {
      AiPanel.init({ onCite: goToLocator });
      return AiPanel;
    });
  }
  return aiPanelPromise;
}

// Calienta en tiempo OCIOSO los dos módulos grandes que un clic puede pedir en
// cualquier momento. Ya no están en la ruta crítica —la biblioteca se pinta sin
// ellos—, pero para cuando el usuario pulsa ✨ o Ajustes suelen estar en memoria, así
// que la apertura sigue siendo inmediata. Quien llegue antes los espera igual.
//
// Ajustes no tiene nada que hacer en el arranque (su única responsabilidad de arranque,
// reparar la config rota del agente, vive ahora en ai/gateway-repair.js), así que se
// carga entero bajo demanda. Se calienta en tiempo ocioso para que el clic siga
// abriéndolo al instante.
function calentarModulosGrandes() {
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
  idle(() => {
    import('./ui/app-settings.js').catch(() => {});
    // css/agent.css (~63 KB) salió de main.css: ya no bloquea el primer pintado de la
    // biblioteca, que no usa ni una de sus reglas. Se trae en cuanto hay hueco, así que
    // abrir el agente sigue siendo instantáneo. Ver js/css-loader.js.
    loadAgentCss().catch(() => {});
  });
}

// ============ INIT ============
document.addEventListener('DOMContentLoaded', () => {
  // i18n (P15): traduce el chrome estático ANTES de cualquier init que lea/pinte el DOM.
  translateDom();
  // Alto del sheet del agente: se repone YA, sin cargar el panel (que va perezoso). Si
  // esperase a él, el sheet saltaría de la altura por defecto a la guardada.
  restoreSheetSnap();
  // Config del agente en un estado imposible (token del gateway con otra base URL): se
  // repara AL ARRANCAR. Quien lo tiene no puede arreglarlo desde la UI, así que no vale
  // esperar a que abra el panel —que ahora se carga perezoso—. Ver ai/gateway-repair.js.
  repairGatewayConfig();
  // Enlace de traspaso de la demo (`#demo=br-…`). Se atiende ANTES del router para que
  // el token salga de la URL cuanto antes; ver más abajo.
  recibirDemoDelEnlace();
  // MON4 · Enlace de emparejamiento del sync de BookReader (`#pair=…`): lo mismo, la clave
  // sale de la URL antes que nada.
  recibirEmparejamiento();
  // MON4 · Un cliente MCP (ChatGPT, claude.ai…) pide permiso por OAuth (`#mcp-connect=…`).
  recibirConexionAgente();
  // Mudanza desde luisgonzalezbernal.com/bookreader (`#migrar=…`): restaura el backup que
  // trae la página de retirada del origen viejo. También en el arranque: el enlace se abre
  // en frío y el fragmento debe salir de la URL cuanto antes.
  recibirMigracion();
  // P55 · Prueba de las preguntas de comprobación (`?probes-test=<libro>`), ver ai/probes.js.
  programarPreguntasDePrueba();
  // Fase 0 sync: backfill de uid/updatedAt en datos previos + purga de
  // tombstones caducados. Asíncrono y no bloqueante; idempotente.
  migrateSchema()
    .then(() => purgeExpiredTombstones())
    .catch(e => console.warn('sync schema migration:', e));
  initSyncEngine();
  initLicense();
  hydrateIcons();
  Settings.init();
  EpubReader.init();
  initSidebar();
  updateFormatScopedUI();   // sin libro abierto el panel arranca en su forma de EPUB
  initSearch();
  initFileHandling();
  initNavigation();
  initBookmarkButton();
  initHighlights();
  initMinimap();
  CommandPalette.init(paletteCommands);
  initDragDrop();
  initAiPanel();
  JobBadge.init(syncBadge);
  initImmersive();
  initReaderReflow();
  initPanelResize();
  initLibrary();
  initReaderMore();
  // WU1 · Reparación de mazos huérfanos al arrancar: un mazo cuyo libro cambió
  // de identidad (borrado y re-descargado, alias canónico) reaparece en su
  // libro sin que el usuario haga nada. No bloquea el render: lee la biblioteca
  // por su cuenta, nunca lanza y es idempotente.
  void repairOrphanDecks().catch(() => {});
  initRouter();
  // P24 F4 · Estantería compartida por enlace (#d=<id>.<clave>): al arrancar y si se pega
  // con la app abierta.
  recibirEnlaceCompartido();
  window.addEventListener('hashchange', recibirEnlaceCompartido);
  // WebMCP (experimental): herramientas de solo lectura para agentes del navegador. El módulo
  // solo se carga si el navegador lo trae; registra si el usuario lo activó en Ajustes.
  if (document.modelContext || navigator.modelContext) import('./webmcp.js').then(m => m.init()).catch(e => console.warn('webmcp:', e));
  // Ficheros compartidos desde otra app (Android) o abiertos con doble clic (PWA de escritorio).
  import('./inbox.js').then(m => m.init(loadFile)).catch(e => console.warn('inbox:', e));
  // Libros de la muestra pública: `/app/?sample=<id>` los pide y los abre (js/samples.js).
  void Samples.init(loadFile, primerMinuto);
  registerServiceWorker();
  calentarModulosGrandes();
});

// Sync Fase 2: motor automático (pull→merge→push) + badge de estado + re-render
// en sitio cuando llega un merge remoto (sin location.reload — el error de arete).
function initSyncEngine() {
  const badge = document.createElement('div');
  badge.id = 'sync-badge';
  badge.hidden = true;
  document.body.appendChild(badge);

  const labels = {
    reconnect: t('Reconectar Drive'),
    error: t('Sync con errores'),
    off: t('Sync desconectado'),
  };
  // En el sync de BookReader, 'reconnect' no es el permiso de Google sino la suscripción o la
  // clave: el botón lleva a Ajustes → Datos igual, pero no puede decir «Drive».
  const reconnectLabel = () => (SyncProvider.activeId() === 'drive' ? t('Reconectar Drive') : t('Revisar el sync'));
  window.addEventListener('bookreader:sync-status', (e) => {
    const s = e.detail;
    // Sync invisible (estilo Play Books): ni "Sincronizando…" en cada ciclo ni
    // errores transitorios (el motor reintenta solo cada 90 s y al volver la
    // conexión). Asoma lo que exige acción del usuario: el token revocado, el
    // error que INSISTE (ERROR_BADGE_AFTER ciclos seguidos fallando — uno suelto
    // no es ruido que merezca interrumpir) y la desconexión no intencionada (p.
    // ej. el navegador purgó el storage): sin señal, el sync muere en silencio y
    // el usuario solo ve "no sincroniza".
    let visible = s in labels;
    if (s === 'error' && SyncEngine.getDiag().consecutive < SyncEngine.ERROR_BADGE_AFTER) visible = false;
    if (s === 'off' && !SyncEngine.hasSyncHistory()) visible = false;
    badge.dataset.state = s;
    // Si lo que falla es LLEGAR al servidor (red de empresa, filtro), decirlo: «con errores» suena
    // a fallo de la app y manda a buscar donde no es.
    const blocked = s === 'error' && unreachableHost(SyncEngine.getDiag().lastError);
    badge.textContent = s === 'reconnect' ? reconnectLabel() : (blocked ? t('Sync bloqueado por la red') : (labels[s] || ''));
    badge.hidden = !visible;
  });
  // Cualquier badge de sync con problema lleva a Ajustes → Datos (reconectar o
  // ver/copiar el diagnóstico).
  badge.addEventListener('click', () => {
    if (badge.dataset.state in labels) openAppSettings('data');
  });

  // Un merge remoto cambió datos: refrescar las listas de la sidebar en sitio y
  // repintar las anotaciones sobre la página (nuevas y borradas). Si la
  // reconciliación acaba de aliasar el libro abierto a otro id canónico,
  // re-apuntar los módulos antes de renderizar (si no, leerían la clave vieja,
  // que la migración acaba de vaciar).
  window.addEventListener('bookreader:remote-applied', () => {
    try {
      if (currentBook) {
        const annotId = Aliases.canonicalOf(currentBook.id);
        Bookmarks.migrateBook([currentBook.id], annotId); Bookmarks.setBook(annotId);
        Highlights.migrateBook([currentBook.id], annotId); Highlights.setBook(annotId);
      }
      renderHighlights();
      renderBookmarks();
      repaintStoredHighlights();
      // Artefactos llegados del otro dispositivo: el espejo en memoria de jobs.js solo se
      // llena al ABRIR el libro, así que sin esto un resumen recién sincronizado no aparece
      // en el Studio hasta reabrirlo — que es justo el síntoma que se venía a arreglar.
      if (currentBook) Jobs.loadForBook(currentBook.id).catch(() => {});
    } catch (e) { console.warn('sync re-render:', e); }
  });

  SyncEngine.start();
  // El texto de los libros para los agentes (MCP), si alguno puede leerlo.
  import('./sync/book-text.js').then(m => m.start()).catch(() => {});
}

// Licencia de Plus (ADR-061): revalida en background al arrancar — nunca bloquea (offline,
// la última validación buena vale 30 días). Si el servidor la da por revocada (reembolso),
// se avisa una vez y la app vuelve al plan gratuito sin tocar ningún dato.
function initLicense() {
  window.addEventListener('license:changed', (e) => {
    // Solo la revocación remota avisa (quitar la licencia a mano ya es acción del usuario).
    if (!e.detail.plus && License.getState()?.revoked) {
      toast({
        message: t('Tu licencia de Plus dejó de ser válida. Tus datos siguen intactos.'),
        actionLabel: t('Ver licencia'),
        onAction: () => openAppSettings('license'),
        kind: 'error',
        timeout: 12000,
      });
    }
  });
  License.validateOnStartup();
}

// PWA offline: registra el Service Worker (precache + stale-while-revalidate, ver sw.js).
// Sin este registro el navegador nunca instala sw.js y la app no funciona offline. Se hace
// tras el arranque (no bloquea el primer render) y falla en silencio donde no esté disponible
// (p. ej. contexto no seguro): la app sigue funcionando online igual.
function registerServiceWorker() {
  vigilarBuild((servido) => toast({
    message: t('Hay una versión nueva de BookReader.'),
    actionLabel: t('Actualizar'),
    onAction: () => { try { EpubReader.flushLastPosition(); } catch (e) { /* sin libro */ } actualizarApp(servido); },
    timeout: 0,
  }));
  if (!('serviceWorker' in navigator)) return;
  // Instalarla como app ya dice que se va a usar sin red: se guardan los dos lectores aunque no
  // haya ningún libro, para poder importar el primero sin cobertura.
  const lectores = () => void guardarLibrerias('epub', 'pdf');
  window.addEventListener('appinstalled', lectores);
  if (matchMedia('(display-mode: standalone)').matches) lectores();
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      // El navegador busca un sw.js nuevo al navegar, como mucho una vez al día y en silencio:
      // si esa descarga falla (un proxy de empresa que la corta, p. ej.), el service worker
      // viejo se queda sirviendo para siempre sin que nada lo diga. Se pide también al volver
      // a primer plano y el fallo se apunta (Ajustes → Datos → Copiar diagnóstico).
      const revisar = () => reg.update().then(() => anotarSw(null), (e) => anotarSw(e));
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisar(); });
    }, (e) => {
      anotarSw(e);
      console.warn('No se pudo registrar el Service Worker (offline no disponible):', e);
    });
  });
}

// Último fallo al registrar o actualizar el service worker, para el diagnóstico.
const SW_DIAG = 'bookreader_sw_diag';
function anotarSw(e) {
  try {
    if (!e) { localStorage.removeItem(SW_DIAG); return; }
    localStorage.setItem(SW_DIAG, JSON.stringify({ at: Date.now(), error: String((e && e.message) || e).slice(0, 300) }));
  } catch (err) { /* sin storage */ }
}

// «Actualizar»: primero lo normal (pedir el sw.js nuevo y recargar). Si al volver la app sigue en
// el código viejo para ESE mismo commit servido, recargar otra vez no lo arregla: se quita el
// service worker y la caché de código, y se recarga desde la red. Se conservan la caché permanente
// (fuentes, libs) y la de ficheros compartidos; los datos del lector viven en IndexedDB y no se tocan.
const UPDATE_TRY = 'bookreader_update_try';
async function actualizarApp(servido) {
  let yaIntentado = false;
  try { yaIntentado = !!servido && sessionStorage.getItem(UPDATE_TRY) === servido; } catch (e) { /* sin storage */ }
  try { if (servido) sessionStorage.setItem(UPDATE_TRY, servido); } catch (e) { /* sin storage */ }
  const conTecho = (p) => Promise.race([p, new Promise((r) => setTimeout(r, 8000))]);
  try {
    const regs = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistrations() : [];
    if (yaIntentado) {
      await conTecho(Promise.all(regs.map((r) => r.unregister())));
      if (window.caches) {
        const keys = await caches.keys();
        await conTecho(Promise.all(keys.filter((k) => /^bookreader-v\d+$/.test(k)).map((k) => caches.delete(k))));
      }
    } else {
      await conTecho(Promise.all(regs.map((r) => r.update().catch((e) => anotarSw(e)))));
    }
  } catch (e) { anotarSw(e); }
  location.reload();
}

// ============ ESTANTERÍA COMPARTIDA POR ENLACE (P24 F4) ============
// El enlace trae en el fragmento el id del paquete y su CLAVE. Se quita de la URL antes de
// usarlo (como el de la demo): la clave no debe quedarse en el historial ni colarse en un
// enlace que el usuario copie después. Descargar + descifrar y luego la misma revisión que
// al abrir un fichero `.bookreader`.
async function recibirEnlaceCompartido() {
  const { parseLinkHash, fetchLink } = await import('./share/link.js');
  const link = parseLinkHash();
  if (!link) return;
  const p = new URLSearchParams(location.hash.replace(/^#/, ''));
  p.delete('d');
  const rest = p.toString();
  history.replaceState({}, '', location.pathname + location.search + (rest ? '#' + rest : ''));
  const { toast } = await import('./ai/toast.js');
  const dismiss = toast({ message: t('Abriendo la estantería compartida…'), timeout: 0 });
  let blob;
  try {
    blob = await fetchLink(link);
  } catch (e) {
    dismiss();
    await alertBox(e.code === 'expired'
      ? t('Este enlace ha caducado o lo han retirado. Pide que te lo vuelvan a mandar.')
      : e.code === 'broken'
        ? t('El enlace está incompleto: puede que se cortara al copiarlo. Ábrelo desde el mensaje original.')
        : e.code === 'busy'
          ? t('Ahora mismo no se puede descargar la estantería. Vuelve a abrir el enlace más tarde.')
        : t('No se pudo descargar la estantería. Comprueba la conexión y vuelve a abrir el enlace.'),
    { title: t('Estantería compartida') });
    return;
  }
  dismiss();
  const { importDossier } = await import('./share/import-ui.js');
  if (await importDossier(new File([blob], 'enlace.bookreader', { type: 'application/zip' }))) goToLibrary();
}

// ============ EMPAREJAR EL SYNC DE BOOKREADER (MON4 F2) ============
// `#pair2=<id>.<secreto>` sale de Ajustes → Datos → «Añadir un dispositivo» (enlace o QR) en un
// dispositivo con el sync activo: un relevo cifrado en el Worker, de un solo uso y 10 minutos,
// que trae la clave del sync y la licencia. `#pair=<clave>.<licencia>` es el enlace permanente
// de antes: se sigue aceptando (ya se mandó a algunos sitios), pero la app ya no lo genera.
// Se saca de la URL ANTES de usarlo (es la credencial). Si este dispositivo ya tenía su sync en
// Drive, no se cambia aquí: se le manda a Ajustes, donde se ofrece pasarlo.
// La UI (reclamar, progreso de la primera descarga, reintentos) vive en ui/pair-receive.js.
async function recibirEmparejamiento() {
  const BRAuth = await import('./sync/bookreader-auth.js');
  const pair = BRAuth.consumePairLink();
  if (!pair) return;
  const { receivePairing } = await import('./ui/pair-receive.js');
  await receivePairing(pair);
}

// ============ CONECTAR UN AGENTE POR OAUTH (`#mcp-connect=<id>`) ============
// El Worker del sync manda aquí al usuario desde /authorize (workers/sync/src/oauth.js). Se
// enseña quién pide acceso, adónde vuelve y qué podrá hacer; los permisos que se ofrecen son
// como mucho los de los tokens que el usuario ya creó a mano (el servidor lo vuelve a comprobar).
// Aprobar o rechazar devuelve al cliente (ChatGPT…) con el código o con el error.
async function recibirConexionAgente() {
  const BRAuth = await import('./sync/bookreader-auth.js');
  const id = BRAuth.consumeConnectLink();
  if (id === null) return;
  const title = t('Conectar un agente');
  if (!id) { await alertBox(t('El enlace de conexión está incompleto. Vuelve a empezar desde el agente.'), { title }); return; }
  if (!BRAuth.isConnected()) {
    await alertBox(t('Para conectar un agente, este dispositivo tiene que tener activo el sync de BookReader (Ajustes → Datos). Actívalo y vuelve a empezar desde el agente.'), { title });
    return;
  }
  let info;
  try { info = await BRAuth.oauthRequest(id); }
  catch (e) {
    await alertBox(e.code === 404
      ? t('La petición de conexión ha caducado o ya se respondió. Vuelve a empezar desde el agente.')
      : t('No se pudo consultar la petición: {msg}', { msg: e.message }), { title });
    return;
  }
  const LABELS = {
    write: t('Cambiar mis mazos y tarjetas, y crear mapas mentales, infografías y resúmenes'),
    text: t('Leer el texto de mis libros'),
    library: t('Organizar mi biblioteca: estanterías, estado y títulos de los libros'),
    upload: t('Subir libros (EPUB y PDF) a mi biblioteca'),
    delete: t('Borrar libros de mi biblioteca (no sus subrayados ni notas)'),
  };
  const extra = (info.allowed || []).filter((s) => s !== 'read' && LABELS[s]);
  const form = await formBox({
    title: t('¿Conectar «{name}» a tu biblioteca?', { name: info.client }),
    message: t('Al aceptar volverás a {host}. Siempre podrá leer tus libros, subrayados, notas y mazos; lo demás, solo si lo marcas. El acceso caduca en {days} días y lo revocas cuando quieras en Ajustes → Datos → Agentes.', { host: info.redirectHost, days: info.days }),
    okText: t('Permitir'),
    cancelText: t('Rechazar'),
    fields: extra.length ? [{
      name: 'scopes', type: 'checks', label: t('Además puede…'),
      value: (info.proposed || []).filter((s) => extra.includes(s)),
      options: extra.map((s) => ({ value: s, label: LABELS[s] })),
    }] : [],
  });
  try {
    const r = await BRAuth.answerOauthRequest(id, { approve: !!form, scopes: (form && form.scopes) || [] });
    location.assign(r.redirect);
  } catch (e) {
    await alertBox(t('No se pudo responder a la petición: {msg}', { msg: e.message }), { title });
  }
}

// ============ MIGRACIÓN DESDE EL ORIGEN VIEJO (`#migrar=…`) ============
// La PWA vivió en luisgonzalezbernal.com/bookreader hasta el 15-nov-2026 y el
// almacenamiento va por origen: sus datos solo se pueden leer desde allí, y esta
// visita es la única ventana. La página de retirada (rama `gh-pages` del repo)
// empaqueta un backup completo en el fragmento del enlace; este receptor lo
// restaura con el mismo `importBackup` de Ajustes → Datos.
//
// Codificación heredada del traspaso de Areté: base64url de [marca][cuerpo], con
// la marca diciendo si el cuerpo va comprimido con gzip (1) o en JSON crudo (0) —
// así el receptor no adivina mirando el contenido. El fragmento sale de la URL
// ANTES de usarlo: es todo el backup del usuario y no debe quedarse en el
// historial ni en un enlace que se copie después.
async function recibirMigracion() {
  const p = new URLSearchParams(location.hash.replace(/^#/, ''));
  const paquete = (p.get('migrar') || '').trim();
  if (!paquete) return;
  p.delete('migrar');
  const rest = p.toString();
  history.replaceState({}, '', location.pathname + location.search + (rest ? '#' + rest : ''));
  try {
    const bin = atob(paquete.replace(/-/g, '+').replace(/_/g, '/'));
    const marca = bin.charCodeAt(0);
    let cuerpo = new Uint8Array(bin.length - 1);
    for (let i = 0; i < cuerpo.length; i++) cuerpo[i] = bin.charCodeAt(i + 1);
    if (marca === 1) {
      const entrada = new ReadableStream({ start(c) { c.enqueue(cuerpo); c.close(); } });
      const buf = await new Response(entrada.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      cuerpo = new Uint8Array(buf);
    } else if (marca !== 0) {
      throw new Error('paquete no reconocido');
    }
    const backup = JSON.parse(new TextDecoder().decode(cuerpo));
    const Backup = await import('./backup.js');
    const r = await Backup.importBackup(backup);
    toast({
      message: t('Datos traspasados: {n} ajuste(s) y {m} registro(s) del agente. Vuelve a añadir los ficheros de tus libros: no caben en la copia.', { n: r.localKeys, m: r.aiRecords }),
      timeout: 15000,
    });
  } catch (e) {
    toast({
      message: t('No se pudo importar el traspaso: {msg}', { msg: e.message }),
      kind: 'error',
      timeout: 15000,
    });
  }
}

// ============ TRASPASO DE LA DEMO ENTRE DISPOSITIVOS ============
// `#demo=br-…` es el enlace que genera Ajustes → Agente cuando hay una demo activa.
// Configura la demo en el dispositivo que lo abra: la alternativa —pedir un token nuevo
// desde el móvil— falla casi siempre, porque el gateway da 1 demo por red y día y el
// móvil está en la misma wifi que el portátil.
//
// Vive aquí, en el arranque, y no en el panel del agente (que se carga perezoso): el
// enlace se abre en frío, con la app aún sin panel. `llm.js` se trae con import()
// dinámico para no meterlo en el grafo de arranque solo por un caso que casi nunca ocurre.
function recibirDemoDelEnlace() {
  const token = consumeDemoLink();
  if (token) importarDemo(token);
}

// Saca el token del hash y lo BORRA de la URL antes de usarlo. Si se dejara, se quedaría
// en el historial y en cualquier enlace que el usuario copie después sin fijarse — y el
// token es la credencial. Los demás parámetros del hash (book/loc) se conservan: el
// enlace de traspaso podría llegar pegado a uno de libro.
function consumeDemoLink() {
  const p = new URLSearchParams(location.hash.replace(/^#/, ''));
  const token = (p.get('demo') || '').trim();
  if (!token) return '';
  p.delete('demo');
  const rest = p.toString();
  history.replaceState({}, '', location.pathname + location.search + (rest ? '#' + rest : ''));
  return token;
}

// Valida contra el gateway antes de guardar (`importDemoToken`): un enlace mal copiado
// que se guardara a ciegas dejaría la app pidiendo al gateway con una key que solo sabe
// devolver 401, y eso se lee como "la demo nace rota".
async function importarDemo(token) {
  try {
    const LLM = await import('./ai/llm.js');
    const info = await LLM.importDemoToken(token);
    // El cupo es del TOKEN: quien comparte el enlace comparte bolsa. Decirlo aquí evita
    // que el segundo dispositivo parezca roto cuando el primero la agote. Y si ya viene
    // agotada, se dice de entrada en vez de dejar que lo descubra al preguntar.
    const quedan = Number(info.remaining);
    toast({
      message: quedan > 0
        ? t('Demo activada en este dispositivo: quedan {n} preguntas. El cupo es del enlace, así que se comparte con el otro dispositivo.', { n: quedan })
        : t('Esa demo ya está agotada. Pon tu propia API key en Ajustes → Agente para seguir usando el agente.'),
      actionLabel: t('Ajustes'),
      onAction: () => openAppSettings('agent'),
      kind: quedan > 0 ? 'info' : 'error',
      timeout: 12000,
    });
    window.dispatchEvent(new CustomEvent('appsettings:agent-saved'));
  } catch (e) {
    toast({
      message: t('Ese enlace de demo ya no vale: {msg}', { msg: e.message }),
      kind: 'error',
      timeout: 12000,
    });
  }
}

// ============ ROUTER · deep-links tipo Play Books ============
// La URL refleja qué libro y en qué posición: `#book=<id>&loc=<cfi|página>`. Recargar o
// relanzar la PWA reabre el libro donde ibas; el enlace sirve de marcador. Los libros
// viven en IndexedDB (local), así que el deep-link funciona en ESTE navegador: si el id
// no está en la biblioteca, se avisa y se abre la biblioteca. Historial: abrir un libro
// entra como una parada (atrás → biblioteca); la posición se actualiza con replaceState.
let routeTimer = null;
let applyingRoute = false;

function currentLoc() {
  if (!currentBook) return '';
  if (currentBook.format === 'pdf') return String(PdfReader.getCurrentPage() || 1);
  return EpubReader.getCurrentCfi() || '';
}

function parseRoute() {
  const p = new URLSearchParams(location.hash.replace(/^#/, ''));
  return { id: p.get('book'), loc: p.get('loc') };
}

// Escribe la ruta en la barra de direcciones. pushState/replaceState NO disparan
// hashchange/popstate, así que no hay bucle con applyRoute.
function writeRoute(id, loc, { replace = false } = {}) {
  let hash = '';
  if (id) {
    const p = new URLSearchParams();
    p.set('book', id);
    if (loc) p.set('loc', loc);
    hash = '#' + p.toString();
  }
  const url = location.pathname + location.search + hash;
  if (url === location.pathname + location.search + location.hash) return;  // sin cambios
  history[replace ? 'replaceState' : 'pushState']({}, '', url);
}

// Actualiza la posición en la URL con rebote (replaceState, no ensucia el historial).
// El timer re-comprueba currentBook: si el usuario salió a la biblioteca durante el
// rebote, ya no hay libro que reflejar (misma carrera que flushProgress).
function syncRouteSoon() {
  if (!currentBook) return;
  clearTimeout(routeTimer);
  routeTimer = setTimeout(() => {
    if (currentBook) writeRoute(currentBook.id, currentLoc(), { replace: true });
  }, 600);
}

async function seekTo(loc) {
  if (!loc) return;   // `loc` ya viene decodificado por URLSearchParams (no re-decodificar)
  try {
    if (currentBook?.format === 'pdf') await PdfReader.goTo(parseInt(loc, 10));
    else await EpubReader.goTo(loc);
  } catch (e) { /* locator no válido */ }
}

// Reconcilia el estado de la app con la URL (arranque, back/forward, edición manual).
async function applyRoute() {
  if (applyingRoute) return;
  const { id, loc } = parseRoute();

  if (!id) {
    if (currentBook || document.body.classList.contains('reading')) {
      await goToLibrary({ fromRoute: true });          // volver a biblioteca (sin re-empujar)
    } else {
      // Arranque sin libro: la biblioteca SIEMPRE, también vacía. Su estado vacío
      // ("Subir tu primer libro") y el rail con Ajustes son mejor primera pantalla
      // que la vista de lectura en blanco, que no lleva a ninguna parte.
      await Library.render();
      Library.show();
    }
    return;
  }

  if (currentBook && currentBook.id === id) { await seekTo(loc); return; }  // mismo libro, otra posición

  applyingRoute = true;
  try {
    const record = await LibStore.getBook(id);
    if (!record) {
      await alertBox('Este libro no está en tu biblioteca en este dispositivo.');
      await goToLibrary({ fromRoute: true });
      return;
    }
    // Enlace a un libro que sí es tuyo pero cuyo archivo aún no está aquí (llegó
    // por sync de biblioteca desde otro dispositivo): la biblioteca es quien
    // sabe descargarlo y pedir Pro, así que se delega en ella en vez de fallar.
    if (!LibStore.hasFile(record)) {
      await goToLibrary({ fromRoute: true });
      return;
    }
    await openBookRecord(record, { fromRoute: true, loc });
  } finally {
    applyingRoute = false;
  }
}

function initRouter() {
  window.addEventListener('popstate', applyRoute);
  window.addEventListener('hashchange', applyRoute);
  applyRoute();   // resolver la URL inicial (abre el libro del enlace o muestra biblioteca)
}

// ============ REDIMENSIONADO DE PANELES (solo escritorio) ============
// Ambos paneles empujan el lector con un margen = su anchura (variable CSS). Arrastrar
// el tirador del borde interior actualiza esa variable (y el texto reflowea). Anchura
// persistida como preferencia global de UI. En móvil (drawer/overlay) no aplica.
const PANEL_LIMITS = {
  ai:      { cssVar: '--ai-panel-width', key: 'ui_ai_panel_width', min: 320, maxVw: 0.6, maxPx: 760 },
  // min 288: por debajo de ~282px las 4 pestañas ya no caben en una fila (medido con la
  // tipografía de escritorio; el español es el peor caso, 281px frente a 259 en inglés).
  // Con el mínimo antiguo de 240 el tirador dejaba arrastrar hasta juntar las etiquetas.
  sidebar: { cssVar: '--sidebar-width',  key: 'ui_sidebar_width',  min: 288, maxVw: 0.5, maxPx: 560 },
};

function clampPanel(cfg, w) {
  const max = Math.min(cfg.maxPx, Math.round(window.innerWidth * cfg.maxVw));
  return Math.max(cfg.min, Math.min(max, Math.round(w)));
}

function initPanelResize() {
  // Restaurar anchuras guardadas.
  for (const cfg of Object.values(PANEL_LIMITS)) {
    const saved = Storage.get(cfg.key, null);
    if (saved) document.documentElement.style.setProperty(cfg.cssVar, clampPanel(cfg, saved) + 'px');
  }
  initAiResizer();
  addResizer(document.getElementById('sidebar'), 'sidebar-resizer', PANEL_LIMITS.sidebar,
    (e) => e.clientX);                            // panel izquierdo: ancho = posición del cursor
}

// Tirador del panel del agente. Su markup NO está en el index: lo monta `AiPanel.init()`
// con `innerHTML = TEMPLATE()`, y eso borra cualquier hijo previo —incluido el tirador— si
// se añadió antes. Como ese init es perezoso (import dinámico) y puede llegar DESPUÉS de
// initPanelResize, se (re)crea aquí ya sobre el panel montado. Idempotente para poder
// llamarse en los dos momentos sin duplicarlo.
function initAiResizer() {
  const panel = document.getElementById('ai-panel');
  if (!panel) return;
  panel.querySelector('.ai-resizer')?.remove();
  addResizer(panel, 'ai-resizer', PANEL_LIMITS.ai,
    (e) => window.innerWidth - e.clientX);       // panel derecho: ancho = distancia al borde derecho
}

// El lector refluye con el ancho del área de lectura. Varias vías lo piden (tirador de los
// paneles, apertura/cierre de barras); cada formato re-ajusta a su manera —el EPUB
// re-pagina, el PDF re-escala sus cajas— pero desde el mismo sitio.
function reflowReader() {
  if (EpubReader.isLoaded()) EpubReader.resize();
  if (PdfReader.isLoaded()) PdfReader.resize();
}

function addResizer(panel, cls, cfg, widthFromEvent) {
  if (!panel) return;
  const handle = document.createElement('div');
  handle.className = 'panel-resizer ' + cls;
  handle.title = t('Arrastra para ajustar el ancho · doble clic: restablecer');
  panel.appendChild(handle);

  let raf = 0;
  const apply = (e) => {
    const w = clampPanel(cfg, widthFromEvent(e));
    document.documentElement.style.setProperty(cfg.cssVar, w + 'px');
    return w;
  };
  const onMove = (e) => {
    apply(e);
    // Reflow acompasado a rAF (no en cada pointermove) para que el texto siga al tirador
    // sin saturar; el PDF, que re-rasteriza, lleva su propio debounce dentro de resize().
    // La captura de puntero garantiza eventos aun sobre el iframe.
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; reflowReader(); });
  };
  const end = (e) => {
    try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
    handle.removeEventListener('pointermove', onMove);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    document.body.classList.remove('resizing-panel');
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    Storage.set(cfg.key, apply(e));
    reflowReader();
  };
  handle.addEventListener('pointerdown', (e) => {
    if (!window.matchMedia('(min-width: 1024px)').matches) return;   // solo escritorio
    e.preventDefault();
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    document.body.classList.add('resizing-panel');
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  });
  // Doble clic en el tirador: restablecer el ancho por defecto.
  handle.addEventListener('dblclick', () => {
    document.documentElement.style.removeProperty(cfg.cssVar);
    Storage.remove(cfg.key);
    reflowReader();
  });
}

// ============ «MÁS» DEL LECTOR (auditoría móvil, Q7) ============
// Con un libro abierto, Ajustes generales solo estaba al pie del cajón del índice, detrás
// del icono de panel. Ahora: ⋯ a la derecha de la cabecera → Ajustes de lectura, Ajustes
// generales, Biblioteca. Mismo componente de menú que la biblioteca (.lib-menu).
function initReaderMore() {
  const btn = document.getElementById('reader-more');
  if (!btn) return;
  let menu = null;
  const close = () => { menu?.remove(); menu = null; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', onOutside, true); };
  const onOutside = (e) => { if (menu && !menu.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close(); };
  btn.addEventListener('click', () => {
    if (menu) { close(); return; }
    menu = document.createElement('div');
    menu.className = 'lib-menu reader-more-menu';
    menu.setAttribute('role', 'menu');
    // Móvil (auditoría de la cabecera, F3): la cabecera se queda en ‹ · título · Aa · ⋯ y lo
    // demás entra aquí. Cada fila pulsa el botón de cabecera que sustituye (oculto por CSS),
    // así no hay una segunda lógica para marcar, buscar o ir a pantalla completa.
    const mobile = window.matchMedia('(max-width: 767px)').matches;
    const marked = document.getElementById('bookmark-toggle')?.classList.contains('is-active');
    const inFsNow = !!(document.fullscreenElement || document.webkitFullscreenElement);
    const row = (act, ico, label, opts = {}) =>
      `<button class="lib-menu-item" role="menuitem" data-act="${act}">${icon(ico, { size: 'md', ...opts })}<span>${label}</span></button>`;
    const mobileRows = mobile ? [
      row('contents', 'panel-left', t('Índice y notas')),
      row('search', 'search', t('Buscar')),
      row('bookmark', 'bookmark', marked ? t('Página marcada') : t('Marcar página'), { filled: marked }),
      row('fullscreen', inFsNow ? 'compress' : 'expand', inFsNow ? t('Salir de pantalla completa') : t('Pantalla completa')),
      '<div class="lib-menu-sep"></div>',
    ].join('') : '';
    menu.innerHTML = mobileRows + `
      <button class="lib-menu-item" role="menuitem" data-act="sharebook">${icon('share', { size: 'md' })}<span>${t('Compartir libro…')}</span></button>
      <button class="lib-menu-item" role="menuitem" data-act="general">${icon('gear', { size: 'md' })}<span>${t('Ajustes generales')}</span></button>
      <div class="lib-menu-sep"></div>
      <button class="lib-menu-item" role="menuitem" data-act="library">${icon('library', { size: 'md' })}<span>${t('Biblioteca')}</span></button>
      <div class="lib-menu-sep"></div>
      <div class="reader-more-brand">${brandMark(16)}<span>BookReader · ${t('de Raiatech')}</span><span class="reader-more-ver"></span></div>`;
    document.body.appendChild(menu);
    buildVersion().then(v => { const s = menu?.querySelector('.reader-more-ver'); if (s && v) s.textContent = v; });
    const r = btn.getBoundingClientRect();
    menu.style.display = 'block';
    menu.style.top = (r.bottom + 6) + 'px';
    menu.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    menu.querySelector('.lib-menu-item')?.focus();
    menu.addEventListener('click', (e) => {
      const it = e.target.closest('[data-act]');
      if (!it) return;
      const act = it.dataset.act;
      close();
      if (act === 'contents') setSidebar(true, 'contents');
      else if (act === 'search') setSidebar(true, 'search');
      else if (act === 'bookmark') document.getElementById('bookmark-toggle')?.click();
      else if (act === 'fullscreen') document.getElementById('immersive-toggle')?.click();
      else if (act === 'sharebook') { if (currentBook) Library.shareBook(currentBook.id); }
      else if (act === 'general') openAppSettings();
      else if (act === 'library') goToLibrary();
    });
    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { close(); btn.focus(); }
    });
    setTimeout(() => document.addEventListener('click', onOutside, true));
  });
}

// ============ BIBLIOTECA ============
let currentBook = null;        // { id, fileBaseId, format } del libro abierto
let progressTimer = null;

function initLibrary() {
  Library.init({
    onOpenBook: openLibraryBook,
    onAddBook: () => document.getElementById('file-input').click(),
    onDropFile: (file) => loadFile(file),
    onOpenSettings: () => openAppSettings(),
    onGoLibrary: () => goToLibrary(),
  });
  document.getElementById('open-app-settings')?.addEventListener('click', () => openAppSettings('agent'));
  document.getElementById('library-btn')?.addEventListener('click', () => goToLibrary());
  initReadingMode();
  initPdfFit();
  // En móvil, cerrar o cambiar de app congela la PWA sin avisar: volcar el progreso
  // pendiente al ocultarse la pestaña, o el rebote de saveProgress no llega a escribir.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushProgress();
  });
  // La pantalla inicial (la biblioteca, o el libro del enlace) la resuelve initRouter().
}

// Toggle Páginas/Scroll (Ajustes de lectura). El modo se recuerda por libro en
// EpubReader; aquí solo cableamos los botones y reflejamos el activo.
function initReadingMode() {
  const btns = [...document.querySelectorAll('.reading-mode-btn')];
  if (!btns.length) return;
  btns.forEach(btn => btn.addEventListener('click', async () => {
    if (PdfReader.isLoaded()) { await PdfReader.setReadingMode(btn.dataset.mode); updateFormatScopedUI(); return; }
    if (!EpubReader.isLoaded()) return;
    EpubReader.setReadingMode(btn.dataset.mode);
    updateFormatScopedUI();
  }));
  // Pase de página (solo EPUB): cuánto se mueve la hoja al pasar. Es un ajuste y no una
  // constante porque el hueco en blanco entre páginas —lo que se ve como parpadeo— solo se
  // quita reduciendo el movimiento, y cuánto vale eso lo decide quien lee.
  document.querySelectorAll('.page-turn-btn').forEach(btn => btn.addEventListener('click', () => {
    EpubReader.setPageTurn(btn.dataset.turn);
    updateFormatScopedUI();
  }));
  // Al cambiar el flujo (o al recrearse el rendition) los subrayados pueden quedar sin
  // dibujar: los repintamos. Idempotente.
  window.addEventListener('reader:flow-changed', () => { renderHighlights(); });
  // PDF: cada vez que una página se (re)pinta, redibujar sus subrayados encima.
  window.addEventListener('reader:pdf-page-rendered', (e) => { drawPdfHighlights(e.detail?.page); });
}

// Ajuste de ancho del PDF (Página / Texto). El recorte se calcula en pdf-reader y se
// recuerda por libro; aquí solo cableamos los botones. La primera vez hay que muestrear el
// documento, así que el botón se deshabilita mientras tanto en vez de quedarse mudo.
function initPdfFit() {
  const btns = [...document.querySelectorAll('.pdf-fit-btn')];
  if (!btns.length) return;
  // Un radiogroup se recorre con flechas y ocupa UNA parada de tabulador (tabindex móvil):
  // si se ponen los roles ARIA hay que dar también el teclado que esos roles prometen.
  btns.forEach((btn, i) => btn.addEventListener('keydown', (e) => {
    const paso = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!paso) return;
    e.preventDefault();
    const next = btns[(i + paso + btns.length) % btns.length];
    next.focus();
    next.click();
  }));
  btns.forEach(btn => btn.addEventListener('click', async () => {
    if (!PdfReader.isLoaded() || btn.classList.contains('active')) return;
    btns.forEach(b => { b.disabled = true; });
    try {
      await PdfReader.setFitMode(btn.dataset.fit);
    } catch (e) {
      console.warn('ajuste de ancho del PDF:', e);
    } finally {
      btns.forEach(b => { b.disabled = false; });
      updateFormatScopedUI();
      repaintStoredHighlights();   // el recorte remapea los rects: hay que repintarlos
    }
  }));
}

// Ajusta los controles que dependen del formato abierto. Los ajustes en sí son globales
// (una sola clave en localStorage, por dispositivo): lo que cambia con el formato no es
// el valor guardado sino qué controles tienen efecto. El PDF no lee tipografía —viene
// rasterizado— y el EPUB no tiene papel que teñir.
function updateFormatScopedUI() {
  const isPdf = PdfReader.isLoaded();
  const mode = isPdf ? PdfReader.getReadingMode()
    : EpubReader.isLoaded() ? EpubReader.getReadingMode() : 'paginated';
  document.querySelectorAll('.reading-mode-btn').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.mode === mode));
  const turn = EpubReader.getPageTurn();
  document.querySelectorAll('.page-turn-btn').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.turn === turn));
  const fit = isPdf ? PdfReader.getFitMode() : 'page';
  document.querySelectorAll('.pdf-fit-btn').forEach(btn => {
    const on = btn.dataset.fit === fit;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
    btn.tabIndex = on ? 0 : -1;          // tabindex móvil: el grupo es UNA parada
  });
  // La doble página ya no se oculta en PDF: se ocultaba con el argumento de que
  // es cosa de contenido reflowable —cierto para un libro, falso para una
  // revista, que está pensada para verse abierta y trae dobles páginas de foto
  // que de una en una salen partidas por la mitad.
  // Grupos de ajustes marcados con data-format: fuera los que no aplican. Sin esto el
  // panel enseñaba «Papel (PDF)» leyendo un EPUB y cuatro controles de tipografía sobre
  // un PDF que los ignora.
  const fmt = isPdf ? 'pdf' : 'epub';
  document.querySelectorAll('.settings-group[data-format]').forEach(g => {
    g.hidden = g.dataset.format !== fmt;
  });
}

async function goToLibrary({ fromRoute = false } = {}) {
  if (!fromRoute) writeRoute(null, null);   // entra en el historial: atrás vuelve aquí
  await flushProgress();                    // progreso pendiente antes de soltar el libro
  // P30 F2: primer libro que se cierra pasado ~25% → momento natural del hint de
  // sin conexión (el libro ya no es "acabo de empezar", aún no es "lo terminé").
  try {
    if (getCurrentPct() >= 25) {
      Hints.maybeShow('offline', t('¿Vas a leer en el tren o en el avión? En el menú del agente, <b>«Preparar para sin conexión»</b> deja cacheado el libro para seguir preguntándole sin red.'));
    }
  } catch (e) { /* el hint nunca puede estorbar la salida a la biblioteca */ }
  EpubReader.flushLastPosition();           // y la posición, que también va con rebote
  await ReadingLog.endBook();               // y el tramo de lectura abierto (P25)
  currentBook = null;                       // ya no hay libro abierto (para el router)
  WakeLock.release();
  document.body.classList.remove('reading', 'immersive', 'fs', 'scroll-mode');   // salir del modo lectura
  EpubReader.syncNavLabels();
  // Cerrar las sidebars de la vista de libro (índice + agente): no deben verse sobre
  // la biblioteca (van en z-index alto, por encima de la vista de estantería).
  document.getElementById('sidebar')?.classList.remove('open');
  aiSetOpen(false);
  EpubReader.updateReaderScale();   // quita la escala del viewport (vuelve a 1)
  // Salir de pantalla completa nativa si estábamos en ella (inmersivo móvil).
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    }
  } catch (e) { /* Fullscreen API no soportada */ }
  document.getElementById('library-btn').style.display = 'none';
  document.getElementById('reader-title').textContent = 'BookReader';
  bookPct = null;
  Minimap.clear();
  setBookMeta({ title: '', author: '', cover: '' });
  await Library.render();
  Library.show();
}

// Abrir un libro ya guardado en la biblioteca (reconstruye el archivo).
// Apertura iniciada por el usuario desde la biblioteca → entra en el historial (pushState).
// `stream`: abrir un PDF que aún se está descargando (sync/blobs.js · streamingSource).
function openLibraryBook(record, { stream = null } = {}) {
  return openBookRecord(record, { fromRoute: false, stream });
}

// Abre un libro de la biblioteca. `fromRoute`: la apertura viene de resolver la URL, así
// que NO se re-escribe la ruta. `loc`: posición de la URL (tiene prioridad sobre lastCfi).
// Una sola apertura en curso por libro. El doble toque en una tarjeta fantasma lanzaba DOS
// aperturas del mismo libro (la primera al terminar de descargar, la segunda al repetir el
// toque) y la segunda le quitaba el libro a la primera —claimSeq/pdfLoadSeq— dejando al
// usuario fuera, en la biblioteca, sin ningún mensaje. La segunda se engancha a la que ya
// está en marcha: se abre una vez, y las dos promesas resuelven igual.
const openings = new Map();

function openBookRecord(record, opts = {}) {
  const id = record && record.id;
  if (!id) return openBookRecordNow(record, opts);
  const running = openings.get(id);
  if (running) return running;
  const p = openBookRecordNow(record, opts).finally(() => openings.delete(id));
  openings.set(id, p);
  return p;
}

async function openBookRecordNow(record, { fromRoute = false, loc = null, stream = null } = {}) {
  startBookSplash();
  try {
    Library.hide();
    // La lib del formato empieza a bajar YA, en paralelo con leer el fichero de
    // IndexedDB, en vez de en serie justo antes de renderizar (ver vendor-loader.js).
    prefetchVendor(record.format === 'pdf' ? 'pdf' : 'epub');
    // El botón de volver a la biblioteca es visible desde YA, no al acabar la carga:
    // locations/portada/persistencia pueden tardar (o colgarse) en libros grandes y
    // el usuario tiene que poder salir siempre. goToLibrary lo vuelve a ocultar.
    document.getElementById('library-btn').style.display = '';
    // Abierto por rangos (el fichero aún baja): no hay buffer, lee pdf.js lo que necesita.
    const streaming = !!stream && record.format === 'pdf';
    if (!streaming && !LibStore.hasFile(record)) throw new Error('ghost');
    const buffer = streaming ? null
      : record.file instanceof ArrayBuffer ? record.file.slice(0) : await record.file.arrayBuffer();
    // Identidad unificada: migra subrayados/marcadores del id antiguo (nombre de fichero) al
    // hash, y de ahí al canónico si el sync aliasó este libro con la copia de otro dispositivo.
    const annotId = Aliases.canonicalOf(record.id);
    Bookmarks.migrateBook([record.fileBaseId, record.id], annotId); Bookmarks.setBook(annotId);
    Highlights.migrateBook([record.fileBaseId, record.id], annotId); Highlights.setBook(annotId);
    setBookMeta({ title: record.title, author: record.author, cover: record.cover });
    currentBook = { id: record.id, fileBaseId: record.fileBaseId || record.id, format: record.format };
    const mine = currentBook;   // ESTA apertura: otra del mismo libro tiene el mismo id
    if (record.format === 'pdf') {
      const ok = await loadPdf(buffer, record.fileBaseId || record.id, record.id, null, record.title, streaming ? stream : null);
      // Fallo real → limpiar y volver a la biblioteca; pero SOLO si este libro sigue
      // siendo el actual (una carga abortada que resuelve tarde no debe pisar al
      // libro que el usuario abrió después ni a la biblioteca ya mostrada).
      if (!ok) {
        if (currentBook === mine) { currentBook = null; await goToLibrary({ fromRoute: true }); }
        return;
      }
      if (!currentBook || currentBook.id !== record.id) return;   // salió durante la carga
      // Portada raquítica (thumb del sync que pisó la original) o ausente: con el PDF
      // ya cargado, regenerarla es una sola página a escala alta.
      await backfillCover(record);
      if (loc && loc !== currentLoc()) await seekTo(loc);
    } else {
      const ok = await loadEpub(buffer, record.fileBaseId || record.id, record.id);
      // Mismo criterio que en PDF: solo limpiar si este libro sigue siendo el actual.
      if (!ok) {
        if (currentBook === mine) { currentBook = null; await goToLibrary({ fromRoute: true }); }
        return;
      }
      if (!currentBook || currentBook.id !== record.id) return;   // salió durante la carga
      // La posición de la URL manda; si no, la lastPosition_ que el lector ya restauró
      // (se guarda en síncrono en cada relocated → siempre fresca). El lastCfi de la
      // biblioteca va con rebote y puede estar rancio: solo como fallback.
      // Y ninguna de las dos si el lector ya se ha movido mientras el libro se paginaba.
      if (EpubReader.movedSinceOpen()) { /* donde está él */ }
      else if (loc) { if (!EpubReader.openedAt(loc)) await seekTo(loc); }
      else if (!EpubReader.restoredSavedPosition() && record.lastCfi) {
        try { await EpubReader.goTo(record.lastCfi); } catch (e) { /* posición no válida */ }
      }
      // Portada raquítica (thumb del sync que pisó la original) o ausente: el EPUB ya
      // está abierto, su coverUrl sale sin coste extra para el usuario.
      await backfillCover(record);
    }
    // Si el usuario salió a la biblioteca a mitad de carga, no tocar la ruta ni la UI.
    if (!currentBook || currentBook.id !== record.id) return;
    await LibStore.updateBook(record.id, { lastOpenedAt: Date.now() });
    migrateFileToBlob(record);
    if (!fromRoute) writeRoute(record.id, currentLoc());   // pushState: atrás → biblioteca
  } catch (e) {
    console.error('No se pudo abrir el libro de la biblioteca:', e);
    await alertBox('No se pudo abrir el libro guardado.');
    currentBook = null;
    WakeLock.release();
  }
}

// El binario de un libro guardado como ArrayBuffer se pasa a Blob la primera vez
// que se abre.
//
// IndexedDB no sabe actualizar campos sueltos: cada escritura de la ficha
// —el progreso de CADA pase de página, lastOpenedAt, el estado— reescribe el
// registro entero, binario incluido. Con un ArrayBuffer eso es copiarlo entero
// dos veces (medido: ~4 ms por MB, o sea segundo y medio por página en una
// revista de 400 MB); con un Blob, IndexedDB lo referencia y la escritura sale
// plana, 1 ms sea cual sea el tamaño.
//
// Va después de la apertura y sin await: la conversión copia el fichero una vez
// —lo caro de una sola vez, no de cada página— y no hay por qué esperarla para
// empezar a leer.
function migrateFileToBlob(record) {
  if (!(record.file instanceof ArrayBuffer)) return;
  const type = record.format === 'pdf' ? 'application/pdf' : 'application/epub+zip';
  const file = new Blob([record.file], { type });
  LibStore.patchBook(record.id, { file }, { stamp: false })
    .catch(e => console.warn('No se pudo migrar el binario a Blob:', e));
}

// ¿La portada guardada es una miniatura del sync y no la original? La v1 (200px) pisaba
// el campo cover en los dispositivos fantasma, y el backfill histórico solo actuaba sin
// portada: con una existente —por raquítica que fuera— nunca se regeneraba. Al abrir el
// libro el fichero está cargado: si la portada es más estrecha que la miniatura actual,
// sale de aquí una de verdad. Sin decodificable (o sin portada) también se recalcula.
async function coverNeedsBackfill(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) return true;
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = dataUrl; });
    // `<=`: una miniatura del sync mide EXACTAMENTE THUMB_WIDTH, y con `<` no se regeneraba
    // nunca, ni con el fichero ya descargado. Una portada de fichero menor o igual se vuelve a
    // sacar en cada apertura, pero sale idéntica y backfillCover no escribe.
    return img.naturalWidth <= THUMB_WIDTH;
  } catch { return true; }
}

// Regenera la portada del libro abierto desde el lector ya cargado (sin re-abrir nada)
// y refresca la estantería. No-op si el libro dejó de ser el actual mientras medía.
async function backfillCover(record) {
  if (!(await coverNeedsBackfill(record.cover))) return;
  const cover = record.format === 'pdf'
    ? await PdfReader.renderCoverDataUrl()
    : await EpubReader.getCoverDataUrl();
  if (!cover || cover === record.cover) return;
  // coverThumb: null — la miniatura cacheada representaba la portada vieja; thumbFor
  // la regenera de la nueva en el próximo ciclo de sync.
  await LibStore.updateBook(record.id, { cover, coverThumb: null });
  if (currentBook && currentBook.id === record.id) setBookMeta({ cover });
  Library.render();
}

// Título y autor que se enseñan al abrir: los de la ficha si existe (el usuario pudo
// cambiarlos), si no los del fichero.
async function shownMeta(id, fileTitle, fileAuthor) {
  let rec = null;
  try { rec = await LibStore.getBook(id); } catch (e) { /* sin biblioteca: los del fichero */ }
  return rec && rec.title
    ? { title: rec.title, author: rec.author ?? fileAuthor ?? '' }
    : { title: fileTitle, author: fileAuthor || '' };
}

// Guardar/actualizar un libro recién abierto desde un archivo (con portada).
async function persistToLibrary(id, buffer, format, fileName, fileBaseId) {
  try {
    // getRaw y no getBook: si el libro estaba borrado, su tombstone sigue ahí y
    // hay que resucitarlo explícitamente. Con getBook (que filtra borrados) se
    // creaba un registro nuevo con `deleted` heredado del que quedaba en la
    // base, y el libro recién importado desaparecía en el siguiente render.
    const raw = await LibStore.getRaw(id);
    const existing = raw && !raw.deleted ? raw : null;
    const fileTitle = format === 'pdf' ? (fileName.replace(/\.[^.]+$/, '')) : EpubReader.getTitle();
    const fileAuthor = format === 'pdf' ? '' : EpubReader.getAuthor();
    // Reabrir el fichero no pisa el título/autor que el usuario puso (library/book-meta.js).
    const names = mergeFileMeta(existing, fileTitle, fileAuthor);
    const { title, author } = names;
    // Portada: EPUB de sus metadatos; PDF renderizando su página 1 (ya está cargado).
    const cover = (format === 'pdf') ? await PdfReader.renderCoverDataUrl() : await EpubReader.getCoverDataUrl();
    // Meta para la tarjeta-cita (P11) — solo si este libro sigue siendo el actual
    // (una persistencia de un libro superado no debe pisar la del activo).
    if (currentBook && currentBook.id === id) setBookMeta({ title, author, cover });
    const base = existing || { id, addedAt: Date.now(), progress: 0, lastCfi: null, status: 'unread', shelfIds: [] };
    await LibStore.putBook({
      ...base, id, ...names, cover: cover || base.cover || '',
      format, fileName, fileBaseId, size: buffer.byteLength,
      // Blob y no ArrayBuffer: es lo que hace barata cada escritura posterior
      // de la ficha (ver migrateFileToBlob).
      file: new Blob([buffer], { type: format === 'pdf' ? 'application/pdf' : 'application/epub+zip' }),
      lastOpenedAt: Date.now(),
      // Reimportar a mano un libro borrado lo revive (y con updatedAt de ahora,
      // así el tombstone que sigue vivo en los otros dispositivos pierde el LWW
      // y no vuelve a borrarlo en cuanto sincronicen).
      deleted: false, deletedAt: 0,
      // La miniatura se recalcula: la portada puede haber cambiado.
      coverThumb: cover ? null : (base.coverThumb || null),
    });
    // Un libro nuevo: su texto para agentes se prepara ya (sync/book-text.js).
    if (!existing) window.dispatchEvent(new CustomEvent('bookreader:book-imported', { detail: { bookId: id } }));
  } catch (e) {
    console.warn('No se pudo guardar en la biblioteca (¿espacio?):', e);
  }
}

// Persistir progreso del libro abierto (con rebote). Lo pendiente captura el id del
// libro para que el flush funcione aunque currentBook ya sea null (salida a biblioteca).
let pendingProgress = null;   // { bookId, pct } aún no escrito

// Capítulos ya leídos (ai/chapter-gate.js). `onChapter` se llama en cada render: solo se escribe
// cuando cambia el capítulo, y `advance` devuelve null si no queda nada nuevo atrás.
let lastRecordedChapter = null;
function recordChapter(label) {
  const key = currentBook && `${currentBook.id}|${label}`;   // dos libros pueden tener «Preface»
  if (!currentBook || currentBook.format === 'pdf' || !label || key === lastRecordedChapter) return;
  lastRecordedChapter = key;
  const order = ChapterGate.flattenToc(EpubReader.getNavigation()?.toc);
  const bookId = currentBook.id;
  LibStore.patchBook(bookId, (prev) => ChapterGate.advance(prev, order, label) || {})
    .catch((e) => console.warn('No se pudo guardar el capítulo leído:', e));
}

// P55 · En PDF el capítulo sale del outline con el criterio de la segmentación (segment-pdf.js ·
// chapterStarts: raíz única y «Parte N» se saltan), que es la etiqueta de los pasajes y los mazos.
// Solo se fecha el que queda atrás (chapter-gate.js · stampLeft): el PDF no bloquea tarjetas, así
// que no lleva `chapterOrder` ni `chaptersDone`.
let pdfChapters = null;   // { bookId, list: [{label, page}] }
async function recordPdfChapter(page) {
  const book = currentBook;
  if (!book || book.format !== 'pdf') return;
  if (!pdfChapters || pdfChapters.bookId !== book.id) {
    const doc = PdfReader.getDocument();
    const starts = doc ? await import('./ai/segment-pdf.js').then((m) => m.chapterStarts(doc)).catch(() => []) : [];
    pdfChapters = { bookId: book.id, list: starts.map((c) => ({ label: c.title, page: c.page })) };
  }
  if (currentBook !== book) return;
  let label = null;
  for (const c of pdfChapters.list) if (c.page <= page) label = c.label;
  const key = label && `${book.id}|${label}`;
  if (!label || key === lastRecordedChapter) return;
  lastRecordedChapter = key;
  const order = pdfChapters.list.map((c) => c.label);
  LibStore.patchBook(book.id, (prev) => ChapterGate.stampLeft(prev, order, label) || {})
    .catch((e) => console.warn('No se pudo guardar el capítulo leído:', e));
}

async function programarPreguntasDePrueba() {
  const params = new URLSearchParams(location.search);
  const q = params.get('probes-test');
  if (!q) return;
  params.delete('probes-test');
  const rest = params.toString();
  history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
  try {
    const Probes = await import('./ai/probes.js');
    const r = await Probes.backfillForTest(q);
    const message = !r?.found
      ? t('No encuentro ningún libro que coincida con «{q}».', { q })
      : t('«{title}»: {n} capítulos ya leídos programados; {k} con pregunta lista. Saldrá una en cada repaso del día.', { title: r.title, n: r.behind, k: r.ready });
    toast({ message, timeout: 12000, kind: r?.found ? undefined : 'error' });
  } catch (e) {
    console.warn('probes-test:', e);
    toast({ message: t('No se pudieron programar las preguntas de prueba.'), kind: 'error' });
  }
}

function saveProgress(pct) {
  if (!currentBook) return;
  window.dispatchEvent(new CustomEvent('reader:progress', { detail: pct }));
  pendingProgress = { bookId: currentBook.id, pct, format: currentBook.format };
  clearTimeout(progressTimer);
  progressTimer = setTimeout(flushProgress, 800);
}

// Escribe YA el progreso pendiente. Además del timer, se llama al salir a la biblioteca
// y al ocultarse la pestaña (en móvil la PWA muere sin avisar y el rebote de 800 ms se
// perdía → lastCfi rancio). El CFI se lee aquí, con el lector aún vivo.
async function flushProgress() {
  clearTimeout(progressTimer);
  const pending = pendingProgress;
  pendingProgress = null;
  if (!pending) return;
  try {
    // En PDF no hay CFI: leerlo aquí devolvería el del último EPUB abierto y lo
    // escribiría en la ficha del PDF. Se conserva el previo (null).
    const cfi = pending.format === 'pdf' ? null : EpubReader.getCurrentCfi();
    // Un solo paso por IndexedDB: el estado y el lastCfi previos se leen del MISMO
    // registro que se va a escribir. Antes esto empezaba con un getBook() aparte, y
    // cada lectura del registro arrastra el binario del libro entero (ver patchBook).
    await LibStore.patchBook(pending.bookId, (prev) => ({
      progress: pending.pct,
      lastCfi: cfi || prev.lastCfi || null,
      status: LibStore.statusFor(pending.pct, prev.status),
    }));
  } catch (e) { /* sin persistencia */ }
}

// ============ RE-PAGINADO AL PLEGAR/DESPLEGAR PANELES ============
// Al abrir/cerrar la barra lateral o el panel del agente, el área de lectura
// cambia de ancho (en escritorio empujan el contenido). Re-paginamos el EPUB al
// terminar la transición de márgenes para que el texto se adapte. Observamos el
// estado real de ambos paneles, así cubrimos cualquier vía de apertura/cierre.
function reflowReaderAfterTransition() {
  const main = document.getElementById('reader-main');
  if (!main) return;
  let fired = false;
  const done = (e) => {
    if (e && (e.target !== main || !/^margin/.test(e.propertyName))) return;
    if (fired) return;
    fired = true;
    main.removeEventListener('transitionend', done);
    clearTimeout(t);
    reflowReader();
  };
  const t = setTimeout(done, 350);   // respaldo si no llega transitionend
  main.addEventListener('transitionend', done);
}

function initReaderReflow() {
  let last = '';
  const check = () => {
    const s = (document.getElementById('sidebar')?.classList.contains('open') ? 'S' : '') +
              (document.body.classList.contains('ai-open') ? 'A' : '') +
              (document.body.classList.contains('ai-dock') ? 'D' : '');   // artefacto al lado (ai/dock.js)
    if (s === last) return;
    last = s;
    reflowReaderAfterTransition();
  };
  const sidebar = document.getElementById('sidebar');
  if (sidebar) new MutationObserver(check).observe(sidebar, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(check).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // El split del sheet (móvil) cambia el ALTO del área de lectura, no su margen: no hay
  // transición de márgenes que esperar, así que entra por su propio evento y re-pagina ya.
  // El reflujo va anclado al CFI (EpubReader.resize → pin), que es lo que impide que
  // encoger el área te mueva la página hacia atrás.
  //
  // El PDF, por su parte, no cambia: su ajuste mira SOLO el ancho (`fitScale`), y al encoger
  // el contenedor por abajo el borde superior no se mueve, así que se queda donde estaba y
  // simplemente se ve menos. `PdfReader.resize()` lo comprueba y no re-ajusta (mismo ancho).
  window.addEventListener('bookreader:sheet-split', () => {
    reflowReader();
  });
}

// ============ MODO LECTURA INMERSIVO ============
// Estilo Play Books: las barras son un overlay sobre un área de lectura de altura
// fija (ver CSS de `body.reading`), así mostrarlas/ocultarlas NO re-pagina el EPUB
// ni mueve el texto. Por eso aquí solo alternamos la clase, sin resize.
// Solo alterna las barras (overlay). La pantalla completa NATIVA del sistema se
// gestiona en initImmersive con el botón ⤢, porque un toque dentro del iframe de
// lectura (origen opaco por el sandbox que protege la key) NO puede iniciar fullscreen.
function setImmersive(on) {
  document.body.classList.toggle('immersive', on);
  EpubReader.updateReaderScale();   // móvil: al mostrar barras, encoge el texto para que quepa
}

function initImmersive() {
  const btn = document.getElementById('immersive-toggle');
  // Fullscreen nativo (con fallback webkit para Safari antiguo).
  const el = document.documentElement;
  const reqFS = el.requestFullscreen || el.webkitRequestFullscreen;
  const exitFS = document.exitFullscreen || document.webkitExitFullscreen;
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;

  if (!EpubReader.isCoarsePointer() && reqFS && exitFS) {
    // Escritorio. En ventana normal las barras van en el flujo (CSS) y el texto se ve
    // entero. El botón ⤢ va a PANTALLA COMPLETA REAL del navegador (llena el monitor,
    // oculta su chrome y el del SO); como es nativa, se sale con Esc/F11. En ese modo
    // las barras pasan a overlay (clase `fs`) y se AUTO-OCULTAN estilo Play Books:
    // arrancan escondidas para leer la página entera y reaparecen al mover el ratón,
    // volviéndose a esconder tras unos segundos de inactividad.
    btn?.addEventListener('click', () => {
      if (fsElement()) exitFS.call(document);
      else reqFS.call(el).catch(() => {});
    });

    const inFs = () => document.body.classList.contains('fs');
    const showBars = () => document.body.classList.remove('immersive');
    const hideBars = () => document.body.classList.add('immersive');
    const barPx = (name) => parseInt(getComputedStyle(document.documentElement).getPropertyValue(name), 10) || 52;
    // Las barras reaparecen SOLO al llevar el ratón a la franja superior/inferior (no
    // con cualquier movimiento): así seleccionar/subrayar la 1ª o última línea no
    // invoca la barra. El texto reserva esa franja en fullscreen (CSS), de modo que la
    // barra revelada nunca tapa texto.
    const onEdge = (e) => {
      if (!inFs()) return;
      const nearTop = e.clientY <= barPx('--header-height');
      const nearBot = e.clientY >= window.innerHeight - barPx('--footer-height');
      if (nearTop || nearBot) showBars(); else hideBars();
    };
    document.addEventListener('mousemove', onEdge);
    // El ratón sobre el texto vive en el iframe (sus eventos no llegan al document):
    // cualquier actividad ahí = estás leyendo → ocultar las barras.
    // UI4 · Cromo en calma (ventana normal): mientras lees, la cabecera y el pie se desvanecen
    // a los 2,5 s; vuelven al llevar el ratón a ellos o al enfocarlos. Solo OPACIDAD: nada
    // cambia de tamaño, así que el EPUB no se repagina (ver .epub-container.has-desk).
    let quietT = 0;
    const quiet = () => {
      // Con «Aa» abierto no: su botón es el ancla del popover y se desvanecería debajo.
      if (document.body.classList.contains('reading') && !inFs() && !isReadingPopOpen()) document.body.classList.add('chrome-quiet');
    };
    const wake = () => { document.body.classList.remove('chrome-quiet'); clearTimeout(quietT); };
    const quietSoon = () => { clearTimeout(quietT); quietT = setTimeout(quiet, 2500); };
    EpubReader.onActivity(() => { if (inFs()) hideBars(); quietSoon(); });
    document.addEventListener('mousemove', (e) => {
      if (e.target.closest?.('.reader-header, .reader-nav, .agent-rail, .reader-footer, #sidebar, #ai-panel')) wake();
    }, { passive: true });
    document.addEventListener('focusin', (e) => {
      if (e.target.closest?.('.reader-header, .reader-nav, .agent-rail, .reader-footer')) wake();
    });

    // Sincroniza clase/estado/icono con el estado real de fullscreen (clic, Esc, F11).
    const syncFs = () => {
      const on = !!fsElement();
      document.body.classList.toggle('fs', on);
      if (on) hideBars();                              // arranca oculto → página limpia
      else document.body.classList.remove('immersive');
      if (btn) {
        btn.setAttribute('data-icon', on ? 'compress' : 'expand');
        btn.title = on ? t('Salir de pantalla completa') : t('Pantalla completa');
        btn.setAttribute('aria-label', btn.title);
        hydrateIcons(btn.parentElement || document);
      }
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
  } else if (reqFS && exitFS) {
    // MÓVIL con Fullscreen API. El botón ⤢ alterna PANTALLA COMPLETA NATIVA del
    // navegador (oculta la barra de estado y la de gestos del sistema y dibuja de
    // borde a borde). Debe dispararse desde ESTE gesto del document padre: un toque
    // dentro del iframe de lectura no puede iniciar fullscreen (sandbox de origen
    // opaco que protege la key). Tocar el centro del texto alterna solo las barras.
    btn?.addEventListener('click', () => {
      if (fsElement()) exitFS.call(document);
      else reqFS.call(el).catch(() => {});
    });
    // En pantalla completa ocultamos las barras (lectura limpia); al salir —incluido
    // el gesto del sistema— vuelven. Sincroniza también el icono ⤢/⤡.
    const onFsChange = () => {
      const on = !!fsElement();
      document.body.classList.toggle('immersive', on);
      EpubReader.updateReaderScale();
      if (btn) {
        btn.setAttribute('data-icon', on ? 'compress' : 'expand');
        hydrateIcons(btn.parentElement || document);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
  } else {
    // Sin Fullscreen API (p. ej. iOS Safari): overlay de barras como hasta ahora.
    btn?.addEventListener('click', () => setImmersive(true));
  }

  // Toques sobre el contenido del libro (sin capa que bloquee la selección):
  // bordes = pasar página, centro = alternar pantalla completa. Si la barra de
  // selección está abierta, el toque solo la cierra.
  EpubReader.onTap((zone) => {
    const tip = document.getElementById('highlight-tooltip');
    if (tip && tip.style.display !== 'none') { hideHighlightTooltip(); return; }
    if (zone === 'prev') EpubReader.tapPrev();
    else if (zone === 'next') EpubReader.tapNext();
    else if (zone === 'center') setImmersive(!document.body.classList.contains('immersive'));
    // 'click' (escritorio, sin barra abierta) → no hace nada
  });

  // Tocar/clicar una imagen del libro → abrir zoom (lightbox).
  EpubReader.onImageTap((img) => openImageZoom(img));

  initPdfTap();
  initPdfLinks();
}

// PDF: tocar el centro alterna las barras (estilo Play Books), como el center-tap del EPUB.
// El pdf-container tiene scroll y selección nativos, así que solo cuenta como "tap" un toque
// de 1 dedo, breve y sin desplazamiento, que no haya seleccionado texto. Un scroll (hay
// movimiento), un pinch (2 dedos) o una selección (no colapsada) NO alternan las barras.
function initPdfTap() {
  const container = document.getElementById('pdf-container');
  if (!container || container.dataset.tapWired) return;
  container.dataset.tapWired = '1';

  let sx = 0, sy = 0, st = 0, valid = false;
  container.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { valid = false; return; }
    // Tocar un enlace lo sigue (lo hace el click de initPdfLinks): no alterna las barras.
    if (PdfReader.hasLinkAt(e.touches[0].clientX, e.touches[0].clientY)) { valid = false; return; }
    valid = true; st = Date.now();
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, { passive: true });
  // Tocar un subrayado lo EDITA (abre la barra, ver highlights-ui): ese toque no alterna
  // las barras. Se decide con las coords del touchstart porque en touchend ya no hay dedo.
  const onHighlight = () => !!pdfHighlightAt(sx, sy);
  container.addEventListener('touchmove', (e) => {
    if (!valid) return;
    if (e.touches.length !== 1) { valid = false; return; }
    if (Math.hypot(e.touches[0].clientX - sx, e.touches[0].clientY - sy) > 10) valid = false;
  }, { passive: true });
  container.addEventListener('touchend', () => {
    if (!valid) return;
    valid = false;
    if (Date.now() - st > 300) return;                 // pulsación larga (selección) → no
    const tip = document.getElementById('highlight-tooltip');
    if (tip && tip.style.display !== 'none') { hideHighlightTooltip(); return; }
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;               // se acaba de seleccionar texto → no
    if (onHighlight()) return;                         // el toque va a abrir la barra de edición
    setImmersive(!document.body.classList.contains('immersive'));
  }, { passive: true });
}

// PDF: seguir los enlaces del libro. Los internos saltan de página y dejan un aviso
// para volver a donde estabas (un libro técnico remite a figuras y capítulos y luego
// quieres seguir leyendo); las URLs se abren en otra pestaña.
function initPdfLinks() {
  const container = document.getElementById('pdf-container');
  if (!container || container.dataset.linksWired) return;
  container.dataset.linksWired = '1';
  let dismissBack = null;
  container.addEventListener('click', async (e) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;               // arrastró para seleccionar
    const enAncla = e.target.closest?.('.pdf-link');
    if (enAncla) e.preventDefault();                   // lo seguimos nosotros, no el <a>
    const hit = await PdfReader.linkAt(e.clientX, e.clientY, e.target);
    if (!hit) return;
    if (hit.url) { window.open(hit.url, '_blank', 'noopener,noreferrer'); return; }
    const from = PdfReader.getCurrentPage();
    if (hit.page === from) return;
    await PdfReader.goTo(hit.page);
    dismissBack?.();
    dismissBack = toast({
      message: t('Página {n}', { n: hit.page }),
      actionLabel: t('Volver a la pág. {n}', { n: from }),
      onAction: () => { dismissBack = null; PdfReader.goTo(from); },
      timeout: 10000,
    });
  });
}

// ============ AI PANEL ============
// El panel se carga con `import()` (ver panel()), así que init() es asíncrono. Los
// listeners SÍ se registran ya, síncronos: los botones existen desde el HTML y un
// clic durante la carga no puede perderse (el handler espera al módulo).
//
// `isOpen()` se lee del DOM (body.ai-open), no del módulo: así el toggle no tiene que
// esperar a nada para saber en qué estado está.
function aiIsOpen() { return document.body.classList.contains('ai-open'); }

async function aiSetOpen(open) {
  const AiPanel = await panel();
  AiPanel.setOpen(open);
}

function initAiPanel() {
  // El módulo se pide con `import()` —así no está en la cascada de dependencias que hay
  // que resolver ANTES de ejecutar app.js, que era el objetivo—, pero su init() se lanza
  // aquí, en el arranque, igual que siempre.
  //
  // No se difiere a tiempo ocioso, y la razón está medida: init() monta el panel,
  // restaura los trabajos de IA en segundo plano y avisa al SyncEngine. Soltar esos
  // efectos en un momento indeterminado le cambia el orden al primer ciclo de sync, y con
  // dos dispositivos eso se traduce en un pull que llega tarde y una racha de estudio que
  // no cruza (tests/sync-decks.spec.ts, reproducible 2 de cada 5). El arranque no espera
  // a esto —no hay await—, así que el primer pintado sigue sin depender del panel.
  // El tirador de este panel solo puede existir cuando el panel ya está montado
  // (AiPanel.init() reescribe su `innerHTML`): se re-crea al resolverse el import.
  panel().then(() => initAiResizer()).catch(e => console.warn('ai panel init:', e));

  document.getElementById('ai-toggle').addEventListener('click', () => {
    aiSetOpen(!aiIsOpen());
  });

  // FAB (móvil): abre el agente.
  document.getElementById('ai-fab')?.addEventListener('click', () => aiSetOpen(true));

  // Backdrop: cierra cualquier drawer abierto (sidebar o agente).
  document.getElementById('scrim')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.remove('open');
    aiSetOpen(false);
  });
}

// Navega a un locator del libro (CFI en EPUB, nº de página en PDF). Compartido por las citas
// del agente (onCite) y la búsqueda (P5).
let lastCiteCfi = null;   // resaltado de cita EPUB en curso (para retirarlo)
async function goToLocator(loc, passageText) {
  if (currentBook?.format === 'pdf') {
    const page = parseInt(loc, 10);
    if (page) {
      await PdfReader.goTo(page);
      // Resaltar el TROZO exacto en la página buscándolo en la capa de texto; si no
      // se localiza (o no tenemos el texto), destellar la página entera como fallback.
      const rects = passageText ? await highlightPdfPassage(page, passageText) : null;
      if (!rects) flashPdfPage(page);
      // Que el pasaje citado quede DENTRO de la franja visible. goTo() deja la página
      // pegada al borde de arriba, así que una cita a media página cae por debajo del
      // corte — antes, detrás de la hoja del agente; ahora, fuera del lector encogido.
      // `sheetReservedPx()` ya vale 0 cuando el split está activo: ahí el contenedor
      // mide justo la franja libre y descontar la hoja otra vez sería descontarla dos
      // veces.
      else PdfReader.revealRegion(page, boundingRect(rects), sheetReservedPx());
    }
    return;
  }
  await EpubReader.goTo(loc);   // CFI puntual o href de capítulo (fallback sin CFI)
  // Señalar el pasaje citado con un resaltado TRANSITORIO que se retira solo (antes
  // se acumulaban indefinidamente). Solo se marca si es un CFI puntual; un href de
  // capítulo no delimita un rango.
  try {
    const rendition = EpubReader.getRendition();
    if (!rendition) return;
    if (lastCiteCfi) { try { rendition.annotations.remove(lastCiteCfi, 'highlight'); } catch (e) {} }
    lastCiteCfi = null;
    if (typeof loc === 'string' && loc.startsWith('epubcfi(')) {
      const cfi = loc;
      rendition.annotations.highlight(cfi, {}, () => {}, 'ai-cite-hl', {
        'fill': 'var(--accent)', 'fill-opacity': '0.3', 'mix-blend-mode': 'multiply'
      });
      lastCiteCfi = cfi;
      setTimeout(() => {
        try { rendition.annotations.remove(cfi, 'highlight'); } catch (e) {}
        if (lastCiteCfi === cfi) lastCiteCfi = null;
      }, 2800);
    }
  } catch (e) { /* cita sin highlight */ }
}

// Resalta el TROZO exacto de un pasaje citado en una página PDF: busca su texto en la
// capa de texto de pdf.js, construye un rango DOM y pinta un overlay transitorio con los
// rects fraccionales (misma técnica que los subrayados). Devuelve false si no lo localiza.
// Devuelve los rects fraccionales del pasaje (null si no lo localiza): quien llama los
// necesita para dejarlo a la vista, y recalcularlos costaría repetir la búsqueda.
async function highlightPdfPassage(page, passageText) {
  const wrapper = await waitForPdfTextLayer(page);
  const layer = wrapper?.querySelector('.textLayer');
  if (!layer) return null;
  const range = rangeForText(layer, passageText);
  if (!range) return null;
  const rects = pdfFractionalRects(range, wrapper);
  if (!rects.length) return null;
  drawTransientPdfHighlight(wrapper, rects);
  return rects;
}

// Caja que envuelve a todos los rects de un pasaje. Un pasaje son varias líneas, y
// centrar solo la primera deja el resto fuera justo cuando la franja es estrecha.
// Los rects fraccionales vienen de fractionalFromRects con campos {left, top, width,
// height} — NO {y, h}: leer r.y daba undefined → Math.min() = NaN → scrollTo(NaN) y el
// navegador interpreta NaN como 0, es decir, de vuelta a la página 1 (en paginado el
// contenedor ya está en scrollTop 0 y el bug era invisible; en scroll, catastrófico).
function boundingRect(rects) {
  const top = Math.min(...rects.map(r => r.top));
  const bottom = Math.max(...rects.map(r => r.top + r.height));
  return { y: top, h: bottom - top };
}

// Espera a que la capa de texto de la página esté renderizada (pdf.js la pinta de forma
// perezosa tras navegar). Sondea hasta ~1.5s; null si no llega.
function waitForPdfTextLayer(page, timeout = 1500) {
  const sel = `#pdf-container .pdf-page[data-page="${page}"]`;
  return new Promise(resolve => {
    const t0 = Date.now();
    const tick = () => {
      const wrapper = document.querySelector(sel);
      const layer = wrapper?.querySelector('.textLayer');
      if (layer && layer.childElementCount > 0) return resolve(wrapper);
      if (Date.now() - t0 > timeout) return resolve(wrapper || null);
      requestAnimationFrame(tick);
    };
    tick();
  });
}

// Overlay transitorio del pasaje citado (se retira solo a los 2.8s).
let citeHlTimer = null;
function drawTransientPdfHighlight(wrapper, rects) {
  let layer = wrapper.querySelector('.pdf-cite-layer');
  if (!layer) { layer = document.createElement('div'); layer.className = 'pdf-cite-layer'; wrapper.appendChild(layer); }
  layer.innerHTML = '';
  for (const raw of rects) {
    const r = pdfRectToBox(wrapper, raw);       // fracción de página → fracción de la caja
    const d = document.createElement('div');
    d.className = 'pdf-cite-hl';
    d.style.left = (r.left * 100) + '%';
    d.style.top = (r.top * 100) + '%';
    d.style.width = (r.width * 100) + '%';
    d.style.height = (r.height * 100) + '%';
    layer.appendChild(d);
  }
  clearTimeout(citeHlTimer);
  citeHlTimer = setTimeout(() => { if (layer) layer.innerHTML = ''; }, 2800);
}

// Destella la página de destino de una cita en PDF cuando NO se pudo localizar el pasaje
// (fallback): señala la página completa un instante.
function flashPdfPage(page) {
  const el = document.querySelector(`#pdf-container .pdf-page[data-page="${page}"]`);
  if (!el) return;
  el.classList.remove('pdf-cite-flash');
  void el.offsetWidth;                 // reinicia la animación si se repite la misma página
  el.classList.add('pdf-cite-flash');
  setTimeout(() => el.classList.remove('pdf-cite-flash'), 1600);
}

// ============ BÚSQUEDA (P5) ============
// Busca sobre el corpus segmentado del libro (el mismo que usa el agente): pasajes `[[aN]]`
// + anclas. Un solo camino para EPUB (ancla→CFI) y PDF (ancla→página).
let searchCorpus = null;   // { annotatedText, anchors } del libro abierto; se carga al buscar

async function ensureSearchCorpus() {
  if (searchCorpus) return searchCorpus;
  if (!currentBook) return null;
  const seg = await AiDB.loadSegmented(currentBook.id);   // lo produce la segmentación del agente
  if (seg) searchCorpus = { annotatedText: seg.annotatedText, anchors: seg.anchors };
  return searchCorpus;
}

function initSearch() {
  const input = document.getElementById('search-input');
  if (!input) return;
  let timer;
  const run = async () => {
    const q = input.value.trim();
    const searching = q.length >= 2;
    document.getElementById('sidebar').classList.toggle('is-searching', searching);
    if (!searching) { document.getElementById('search-results').innerHTML = ''; return; }
    const corpus = await ensureSearchCorpus();
    if (input.value.trim() !== q) return;   // siguió escribiendo mientras cargaba
    renderSearchResults({
      notes: Search.searchNotes(Highlights.getAll(), q),
      passages: corpus && Search.searchPassages(corpus.annotatedText, corpus.anchors, q, { limit: 120 }),
    }, q);
  };
  input.addEventListener('input', () => { clearTimeout(timer); if (input.value.trim().length < 2) run(); else timer = setTimeout(run, 200); });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !input.value) return;
    e.preventDefault(); e.stopPropagation();   // primero se vacía; otro Escape ya cierra el panel
    input.value = ''; run();
  });
  // La lupa de la cabecera abre el panel con el cursor en el buscador.
  document.getElementById('header-search')?.addEventListener('click', () => setSidebar(true, 'search'));
}

// Primero lo que el lector marcó, luego el libro. `passages` null = el libro aún se está preparando.
function renderSearchResults({ notes, passages }, query) {
  const box = document.getElementById('search-results');
  box.innerHTML = '';
  const line = (cls, text) => { const p = document.createElement('p'); p.className = cls; p.textContent = text; box.appendChild(p); };
  const hit = (r, meta, go, color) => {
    const item = document.createElement('button');
    item.className = 'search-hit' + (color ? ' search-hit--note' : '');
    if (color) item.style.setProperty('--hl-color', color);
    item.innerHTML =
      `<span class="search-hit-ctx">${escapeHtml(r.before)}<mark>${escapeHtml(r.match)}</mark>${escapeHtml(r.after)}</span>` +
      (meta ? `<span class="search-hit-meta">${escapeHtml(meta)}</span>` : '');
    item.addEventListener('click', async () => {
      box.querySelector('.is-active')?.classList.remove('is-active');
      item.classList.add('is-active');
      closeIfCovering();
      await go();
    });
    box.appendChild(item);
  };
  const metaOf = (chapter, page) => [TocMarks.chapterName(chapter), page != null ? t('pág. {n}', { n: page }) : ''].filter(Boolean).join(' · ');
  if (notes.length) {
    line('search-count', t('En tus notas'));
    for (const r of notes) hit(r, metaOf(r.hl.page != null ? '' : r.hl.chapter, r.hl.page), () => goToHighlight(r.hl), r.hl.color);
  }
  if (!passages) { line('empty-state', t('Preparando el libro para búsqueda…')); return; }
  if (!passages.length) { if (!notes.length) line('empty-state', t('Sin resultados para «{q}»', { q: query })); return; }
  line('search-count', notes.length ? t('En el libro · {n}', { n: passages.length })
    : t('{n} resultado{s}', { n: passages.length, s: passages.length === 1 ? '' : 's' }));
  for (const r of passages) hit(r, metaOf(r.chapter, r.page), async () => { if (r.loc != null) await goToLocator(r.loc); });
}

// Reinicia el corpus y limpia la caja al abrir otro libro.
function resetSearch() {
  searchCorpus = null;
  const input = document.getElementById('search-input');
  const box = document.getElementById('search-results');
  if (input) input.value = '';
  if (box) box.innerHTML = '';
  document.getElementById('sidebar')?.classList.remove('is-searching');
  TocMarks.paintOpenings(null);
}

// ============ SIDEBAR ============
function initSidebar() {
  const toggle = document.getElementById('sidebar-toggle');
  const close = document.getElementById('sidebar-close');

  // Una sola vía (ui/sidebar.js): abra quien abra el panel —este botón, la lupa, «Más», un
  // atajo—, el índice marca dónde se lee y el estado accesible queda al día.
  initSidebarState();
  toggle.addEventListener('click', () => toggleSidebar());
  close.addEventListener('click', () => setSidebar(false));
  window.addEventListener('sidebar:change', (e) => { if (e.detail.open) { markCurrentToc(true); paintOpenings(); } });
  window.addEventListener('notes:count', () => {
    const n = Highlights.getAll().length + Bookmarks.getAll().length;
    document.getElementById('notes-count').textContent = n ? String(n) : '';
  });
  // Con ratón o toque, la fila suelta el foco: si se lo quedaba, la primera flecha para pasar página
  // le pintaba el anillo de teclado, e Intro volvía a saltar a ella. `detail` es 0 con el
  // teclado, que sí lo conserva. Tab sigue desde la fila pulsada.
  document.getElementById('toc-list').addEventListener('click', (e) => {
    if (e.detail) e.target.closest('a')?.blur();
  });
  initBookHeader();
  initReadingPop();
  initFooterChapter();

  // Tabs.
  document.querySelectorAll('.tab-btn[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn[data-tab]').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
      // Volver a Contenido: re-marcar por si la lectura avanzó con el sidebar abierto.
      if (btn.dataset.tab === 'contents') markCurrentToc(true);
    });
  });
}

// ============ CABECERA: el libro en el panel, el título que cabe, atajos ============
// (auditoría de la cabecera: Q1, Q3, Q4, Q5, F5)
let bookPct = null;
function paintSidebarBook(meta) {
  const title = document.getElementById('sidebar-book-title');
  const sub = document.getElementById('sidebar-book-meta');
  const cover = document.getElementById('sidebar-book-cover');
  if (!title) return;
  title.textContent = meta.title || 'BookReader';
  // F5: «Miguel de Unamuno · 37 % · ~2 h 10 min». El tiempo es el que ya calcula el pie.
  const reading = bookPct != null && meta.title;
  const left = reading ? (document.getElementById('progress-time')?.textContent || '').trim() : '';
  sub.textContent = [meta.author, reading ? `${Math.round(bookPct)} %` : '', left].filter(Boolean).join(' · ');
  if (meta.cover) { cover.src = meta.cover; cover.hidden = false; } else { cover.removeAttribute('src'); cover.hidden = true; }
}

function initBookHeader() {
  let meta = { title: '', author: '', cover: '' };
  window.addEventListener('book:meta', (e) => { meta = e.detail; paintSidebarBook(meta); });
  window.addEventListener('reader:progress', (e) => { bookPct = e.detail; paintSidebarBook(meta); });

  // Renombrar (library/book-meta.js): si es el libro abierto, la cabecera y el panel lo
  // dicen ya. Desde el lector se edita tocando el libro en la cabecera del índice.
  window.addEventListener('book:renamed', (e) => {
    if (!currentBook || currentBook.id !== e.detail.id) return;
    document.getElementById('reader-title').textContent = e.detail.title;
    setBookMeta({ title: e.detail.title, author: e.detail.author });
  });
  document.getElementById('sidebar-book-edit')?.addEventListener('click', async () => {
    if (!currentBook) return;
    const rec = await LibStore.getBook(currentBook.id);
    if (rec) await editBookMeta(rec);
  });

  // Q1: si el título no cabe y a su columna le quedan menos de ~120 px, se oculta (el capítulo ya está
  // en el pie): mejor nada que «D…».
  const header = document.getElementById('reader-header');
  const titleEl = document.getElementById('reader-title');
  if (header && titleEl && typeof ResizeObserver === 'function') {
    const fit = () => {
      titleEl.classList.remove('is-cramped');
      // Solo si además se recorta: un título corto (unos 106 px) cabe entero.
      const clipped = titleEl.scrollWidth > titleEl.clientWidth + 1;
      titleEl.classList.toggle('is-cramped', clipped && titleEl.clientWidth < 120);
      titleEl.title = titleEl.textContent;
    };
    new ResizeObserver(fit).observe(header);
    new MutationObserver(fit).observe(titleEl, { childList: true, characterData: true, subtree: true });
  }

  // F1: el carril es fijo; la cabecera del lector le guarda el hueco con su ancho real (cambia
  // con el idioma, con «Biblioteca» oculta en móvil y con #library-btn fuera de un libro).
  // F4: lo mismo para el ✦ del agente a la derecha (--agent-rail-w; 0 en móvil, donde no se pinta).
  const railWidth = (sel, prop) => {
    const el = document.querySelector(sel);
    if (!el || typeof ResizeObserver !== 'function') return;
    new ResizeObserver(() => document.documentElement.style.setProperty(prop, `${Math.ceil(el.getBoundingClientRect().width)}px`)).observe(el);
  };
  railWidth('.reader-nav', '--reader-nav-w');
  railWidth('.agent-rail', '--agent-rail-w');

  // Q4: el botón del agente dice si está abierto.
  const ai = document.getElementById('ai-toggle');
  // Con F4 el ✦ es también el cierre del agente: su nombre lo dice.
  const syncAi = () => {
    if (!ai) return;
    const open = document.body.classList.contains('ai-open');
    const label = open ? t('Ocultar el agente') : t('Agente de IA');
    ai.setAttribute('aria-expanded', String(open));
    if (ai.getAttribute('aria-label') !== label) { ai.setAttribute('aria-label', label); ai.dataset.tip = label; }
  };
  syncAi();
  new MutationObserver(syncAi).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // Q5: atajos. `[` índice y notas · `]` agente (como Readwise Reader). Por `e.key` y antes de
  // mirar modificadores: en un teclado español los corchetes salen con AltGr.
  const onShortcut = (key) => {
    if (!document.body.classList.contains('reading')) return false;
    if (key === '[') { toggleSidebar(); return true; }
    if (key === ']') { const b = document.getElementById('ai-toggle'); if (b && !b.disabled) b.click(); return true; }
    return false;
  };
  document.addEventListener('keydown', (e) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable) return;
    if ((e.key === '[' || e.key === ']') && onShortcut(e.key)) e.preventDefault();
  });
  window.addEventListener('reader:close-book', () => goToLibrary());   // botón «Volver» del fin de libro
  window.addEventListener('reader:key', (e) => onShortcut(e.detail));   // desde el iframe del EPUB
}

// ============ FILE HANDLING ============
function initFileHandling() {
  const fileInput = document.getElementById('file-input');
  // iOS traduce cada extensión de `accept` a un tipo del sistema (UTI) y `.bookreader` no es
  // ninguno: el selector lo deja en gris y el dossier no se puede elegir. Allí va sin filtro;
  // loadFile rechaza igualmente lo que no sea EPUB, PDF o dossier. (iPadOS se presenta
  // como Mac: lo delata la pantalla táctil.)
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) fileInput.removeAttribute('accept');

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    fileInput.value = '';
    await loadFile(file);
  });
}

function initDragDrop() {
  const viewport = document.getElementById('reader-viewport');

  viewport.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    viewport.style.outline = '2px dashed var(--accent)';
  });

  viewport.addEventListener('dragleave', (e) => {
    e.preventDefault();
    viewport.style.outline = 'none';
  });

  viewport.addEventListener('drop', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    viewport.style.outline = 'none';

    const file = e.dataTransfer.files[0];
    if (file) await loadFile(file);
  });
}

// Un libro con DRM, un vale .acsm o un libro de Kindle: qué pasa y a dónde ir. El botón abre la
// ayuda «Consigue libros sin DRM» en otra pestaña.
async function explainDrm(kind) {
  const STORE = { adobe: 'Adobe Digital Editions', apple: 'Apple Books', lcp: t('la aplicación de tu biblioteca o librería') };
  let title, msg;
  if (kind === 'acsm') {
    title = t('Esto no es el libro');
    msg = t('Un fichero .acsm es un vale para descargar el libro con Adobe Digital Editions, y el libro que baja lleva DRM. BookReader no puede abrirlo.');
  } else if (kind === 'kindle') {
    title = t('Es un libro de Kindle');
    msg = t('Los formatos de Kindle (AZW, KFX, MOBI) solo se abren en las aplicaciones de Amazon. BookReader abre EPUB y PDF sin DRM.');
  } else {
    title = t('Este libro tiene DRM');
    msg = STORE[kind]
      ? t('La tienda lo ha protegido para que solo se abra en {app}. BookReader no puede abrirlo.', { app: STORE[kind] })
      : t('La tienda lo ha protegido para que solo se abra en su aplicación. BookReader no puede abrirlo.');
  }
  msg += ' ' + t('Muchas tiendas y editoriales venden los mismos libros sin DRM.');
  const go = await confirmBox(msg, { title, okText: t('Dónde conseguirlos'), cancelText: t('Cerrar') });
  if (go) {
    const { helpUrl } = await import('./drm.js');
    window.open(helpUrl(getLang()), '_blank', 'noopener');
  }
}

// Tras abrir un libro del catálogo: barras a la vista, buen comienzo y tres preguntas.
async function primerMinuto({ sampleId, tarjeta }) {
  const libro = currentBook;
  if (!libro) return;   // no llegó a abrirse
  const { empezar } = await import('./primer-minuto.js');
  const sigue = () => currentBook === libro;
  if (!sigue()) return;
  await empezar({
    sampleId, tarjeta, bookId: Aliases.canonicalOf(libro.id), format: libro.format, sigue,
    mostrarBarras: () => setImmersive(false),
    preguntar: async (q) => (await panel()).askQuick(q),
  });
}

async function loadFile(file, { source = 'import' } = {}) {
  // Por el contenido, no por el nombre: lo que llega por WhatsApp puede venir como .zip
  // o sin extensión (ver file-kind.js).
  const ext = await kindOf(file);
  // P24: un dossier compartido no es un libro que abrir, es material que importar
  // (libros + notas ajenas). Su pantalla va aparte y se carga solo si hace falta.
  if (ext === 'bookreader') {
    const { importDossier } = await import('./share/import-ui.js');
    if (await importDossier(file)) goToLibrary();
    return;
  }
  const buffer = await file.arrayBuffer();

  if (ext !== 'epub' && ext !== 'pdf') {
    // Un vale de Adobe o un libro de Kindle tienen su propia explicación (y la ayuda de DRM).
    const { kindOfName } = await import('./drm.js');
    const named = kindOfName(file.name);
    if (named) { await explainDrm(named); return; }
    await alertBox('Formato no soportado. Usa archivos .epub, .pdf o .bookreader (dossier compartido).');
    return;
  }
  // Con DRM el texto está cifrado: avisar con claridad antes de que el lector falle a su manera.
  {
    const { drmOf } = await import('./drm.js');
    const drm = await drmOf(buffer, ext);
    if (drm) { await explainDrm(drm); return; }
  }

  const firstBook = Library.hasBooks().then((some) => !some, () => false);   // antes de guardarlo
  const fileBaseId = file.name.replace(/\.[^.]+$/, '');
  // Hash estable del contenido: id canónico para biblioteca, agente Y subrayados/marcadores.
  const id = await AiDB.hashBuffer(buffer);
  // Identidad unificada: migra subrayados/marcadores guardados con el nombre del fichero al
  // hash, y de ahí al canónico si el sync aliasó este libro con la copia de otro dispositivo.
  const annotId = Aliases.canonicalOf(id);
  Bookmarks.migrateBook([fileBaseId, id], annotId); Bookmarks.setBook(annotId);
  Highlights.migrateBook([fileBaseId, id], annotId); Highlights.setBook(annotId);
  currentBook = { id, fileBaseId, format: ext };
  const mine = currentBook;   // ESTA apertura: otra del mismo libro tiene el mismo id
  startBookSplash();
  Library.hide();
  // Botón de volver a la biblioteca visible desde YA (la carga puede tardar y el
  // usuario tiene que poder salir siempre). goToLibrary lo vuelve a ocultar.
  document.getElementById('library-btn').style.display = '';

  // La persistencia en biblioteca ocurre DENTRO de loadEpub/loadPdf, justo tras el
  // render (con los metadatos ya disponibles): así el libro queda guardado y su
  // segmentación cacheada aunque el usuario salga o abra otro libro a mitad de carga.
  const ok = ext === 'epub'
    ? await loadEpub(buffer, fileBaseId, id, { fileName: file.name })
    : await loadPdf(buffer, fileBaseId, id, { fileName: file.name });
  // Si la carga falló (loadEpub/loadPdf ya avisaron), restaurar la biblioteca para no
  // quedar en una vista de lectura vacía — pero SOLO si este libro sigue siendo el
  // actual (una carga abortada que resuelve tarde no debe pisar lo que vino después).
  if (!ok) {
    if (currentBook === mine) { currentBook = null; await goToLibrary({ fromRoute: true }); }
    return;
  }
  if (!currentBook || currentBook.id !== id) return;   // salió durante la carga
  writeRoute(id, currentLoc());   // deep-link del libro recién abierto (pushState)
  window.brTrack?.('Book imported', { format: ext });   // embudo (analytics.js)
  // ¿La entrada es un libro del catálogo o uno suyo? Solo el origen: ni título ni id.
  if (await firstBook) window.brTrackOnce?.('first_book', 'First book', { source });
}

let totalWords = 0;
// Generación de cada carga: una carga superada por otra posterior del mismo formato
// aborta sus pasos de UI (el rendition/documento del singleton ya no es el suyo).
let epubLoadSeq = 0;
let pdfLoadSeq = 0;

async function loadEpub(buffer, bookId, aiBookId, persist = null) {
  const seq = ++epubLoadSeq;
  try {
    resetSearch();
    Minimap.clear();
    // Soltar el PDF anterior: media app decide el lector activo con `isLoaded()`, y el
    // que no se suelta sigue contestando que sí desde el libro que ya no está en pantalla.
    PdfReader.deactivate();
    console.log('Loading EPUB, buffer size:', buffer.byteLength);

    // Hash estable del fichero (id canónico). Se reutiliza si ya viene calculado.
    if (!aiBookId) aiBookId = await AiDB.hashBuffer(buffer);

    // Setup callbacks BEFORE load so we don't miss first events
    EpubReader.onProgress((pct, unit, spanned) => {
      updateBookmarkButton();
      updateProgressDetail(pct, totalWords);
      saveProgress(pct);
      syncRouteSoon();               // reflejar la posición en la URL (deep-link)
      ReadingLog.position(unit, Date.now(), spanned);   // P25: cuánto fue lectura, lo decide él
      // La marca va por SECCIÓN, no por fichero: en scroll epub.js solo avisa de cambio de
      // capítulo ('rendered') al cambiar de fichero, y dentro de él la marca se quedaba en
      // la sección del último salto. Cada relocated (en scroll, con rebote de 150 ms).
      markCurrentToc();
    });

    EpubReader.onChapter((label) => {
      updateBookmarkButton();
      updateProgressDetail(undefined, totalWords);
      markCurrentToc();                // mantener viva la marca del índice
      recordChapter(label);            // lo que queda atrás desbloquea sus tarjetas nuevas
    });

    // Reading mode: barras como overlay (ver CSS de `body.reading`); el área de
    // lectura ocupa toda la altura, así inmersivo no re-pagina.
    document.body.classList.add('reading');
    // Móvil (estilo Play Books): arrancar SIN barras (texto a pantalla completa). Se
    // muestran tocando el centro, encogiendo el texto para que quepa (updateReaderScale).
    if (EpubReader.isCoarsePointer()) document.body.classList.add('immersive');
    document.getElementById('reader-footer').style.display = 'flex';

    // La posición y el modo de lectura se guardan bajo el id CANÓNICO —resuelto por
    // alias, igual que subrayados y marcadores—, no bajo la clave interna de epub.js
    // (ver BACKLOG TEC5 y `bookKey()` del lector).
    await EpubReader.load(buffer, null, Aliases.canonicalOf(aiBookId));
    console.log('EPUB loaded successfully');
    // Registro de lectura (P25). La unidad es la localización de epub.js, de tamaño
    // constante; `maxStep` es lo más que puede avanzar una vuelta de página (una pantalla
    // ancha con letra pequeña cubre varias): más que eso es un salto, no lectura.
    ReadingLog.startBook(Aliases.canonicalOf(aiBookId), { unitWords: WORDS_PER_LOCATION, maxStep: 4 });

    // Alimentar al agente y (si la apertura viene de un archivo) guardar en la
    // biblioteca ANTES del guard de aborto: aunque el usuario salga o abra otro
    // libro a mitad de carga, este queda guardado y su segmentación cacheada bajo
    // SU id (el panel aísla segmentaciones tardías; ver book-switch.spec.ts).
    // Título y autor que se ven: los del usuario si los cambió, si no los del fichero.
    const shown = await shownMeta(aiBookId, EpubReader.getTitle(), EpubReader.getAuthor());
    (await panel()).setBook(EpubReader.getBook(), aiBookId, shown.title, { author: shown.author });
    if (persist) {
      await persistToLibrary(aiBookId, buffer, 'epub', persist.fileName, bookId);
      Library.render();
    }

    // El usuario pudo salir a la biblioteca durante la carga (el botón de volver ya
    // es visible mientras se carga) o empezar a cargar OTRO epub (seq): no montar
    // la UI de lectura sobre la biblioteca ni sobre el rendition del otro libro.
    if (seq !== epubLoadSeq || !currentBook || currentBook.id !== aiBookId) return false;

    WakeLock.hold();

    // Update UI
    document.getElementById('reader-title').textContent = shown.title;
    setBookMeta({ title: shown.title, author: shown.author });
    document.getElementById('bookmark-toggle').disabled = false;
    document.getElementById('ai-toggle').disabled = false;
    document.getElementById('immersive-toggle').disabled = false;
    document.getElementById('header-search').disabled = false;
    document.getElementById('reading-settings').disabled = false;

    // Load TOC
    loadTOC();

    // Generate locations for progress (may fail on some books)
    try {
      await EpubReader.generateLocations(aiBookId);
      totalWords = countBookWords();
      // Las localizaciones se generan tras restaurar la posición, así que el %
      // mostraba 0 hasta moverse: lo refrescamos ya con las localizaciones.
      EpubReader.refreshProgress();
      updateProgressDetail(undefined, totalWords);
      // El índice ya se pintó; ahora sí se sabe la página de cada sección. Con esas
      // páginas se coloca el minimapa (capítulos y subrayados en el libro entero).
      fillTocPages().then(refreshMinimap, refreshMinimap);
      renderBookmarks();   // sus páginas, con el libro ya paginado
    } catch (locErr) {
      console.warn('Could not generate locations:', locErr);
      totalWords = countBookWords();
      fillTocPages();   // sin páginas, pero las anclas sí se resuelven: la marca baja a la sección
    }

    // Salida (o cambio de libro) durante generateLocations: el rendition actual ya
    // puede ser de otro libro; no cablear subrayados/listas sobre él.
    if (seq !== epubLoadSeq || !currentBook || currentBook.id !== aiBookId) return false;

    // Setup highlights with rendition
    setupHighlights();
    // Re-dibujar los subrayados guardados sobre el texto (el rendition es nuevo).
    applyStoredHighlights();

    // Render bookmark and highlight lists
    renderBookmarks();
    renderHighlights();
    // P61: los subrayados que llegaron solo con su texto (MCP, copia de otra versión del libro)
    // se colocan ahora, sin await: una pasada por las secciones, sin pintarlas.
    placePendingEpubHighlights(EpubReader.getBook(), () => seq === epubLoadSeq && currentBook && currentBook.id === aiBookId)
      .catch((e) => console.warn('P61 · colocar subrayados:', e));
    loadSharedHighlights(currentBook.id);   // P24: lo de un dossier importado, si lo hay

    updateBookmarkButton();
    updateFormatScopedUI();   // modo de lectura guardado + controles que aplican al EPUB
    return true;
  } catch (err) {
    console.error('Error loading EPUB:', err);
    await alertBox(t('Error al cargar el archivo EPUB: {msg}', { msg: err.message }));
    return false;
  }
}

// Un PDF abierto por rangos cuya red falla aunque se reintente: pdf.js se quedaría esperando
// esos bytes para siempre (la página en blanco, sin aviso). Se dice y se vuelve a la
// biblioteca; la descarga completa, si sigue, deja el libro listo para abrirlo entero.
window.addEventListener('reader:pdf-stream-error', async () => {
  if (!currentBook || currentBook.format !== 'pdf' || !PdfReader.isStreaming()) return;
  const id = currentBook.id;
  await alertBox(t('Se perdió la conexión mientras se abría el libro. Cuando termine de descargarse podrás abrirlo.'));
  if (currentBook && currentBook.id === id) { currentBook = null; await goToLibrary({ fromRoute: true }); }
});

async function loadPdf(buffer, bookId, aiBookId, persist = null, displayTitle = '', stream = null) {
  const seq = ++pdfLoadSeq;
  try {
    resetSearch();
    Minimap.clear();
    // Soltar el EPUB anterior (ver el comentario gemelo en loadEpub): con el EPUB vivo,
    // markCurrentToc/seek/prev seguían yendo por su rama y el PDF se quedaba sin marca
    // de sección en el índice ni capítulo en el pie.
    EpubReader.deactivate();
    totalWords = 0;   // el de este PDF se estima al final; no heredar el del libro anterior
    // Hash estable del contenido (id canónico para el agente). Se reutiliza si ya viene dado.
    if (!aiBookId) aiBookId = await AiDB.hashBuffer(buffer);

    // Setup callback BEFORE load
    PdfReader.onPage((page) => {
      syncRouteSoon();               // reflejar la página en la URL (deep-link)
      ReadingLog.position(page);     // P25: la unidad del PDF es la página

      drawPdfHighlights(page);       // PDF3: re-pintar los subrayados de la página
      updateBookmarkButton();        // reflejar si la página actual está marcada
      markCurrentToc();              // mantener viva la marca del índice
      recordPdfChapter(page);        // P55: el capítulo que queda atrás programa su pregunta
      // Mismo par que en EPUB: tiempo restante en el pie y progreso a la biblioteca
      // (la barra bajo la portada). Sin esto el PDF salía siempre al 0%.
      const pages = PdfReader.getTotalPages();
      if (!pages) return;
      const pct = Math.round((page / pages) * 100);
      updateProgressDetail(pct, totalWords);
      saveProgress(pct);
    });

    await PdfReader.load(stream || buffer, null, Aliases.canonicalOf(aiBookId));
    // Registro de lectura (P25). Las palabras por página aún no se conocen (el muestreo
    // va más abajo, sin await): arranca con la página tipo y se corrige al llegar.
    ReadingLog.startBook(Aliases.canonicalOf(aiBookId), { maxStep: 2 });
    // La primera página ya se pintó (y avisó) antes de empezar el registro: anclarla aquí,
    // o su lectura no contaba en ninguna sesión.
    ReadingLog.position(PdfReader.getCurrentPage());

    // Alimentar al agente y (si viene de un archivo) guardar en biblioteca ANTES del
    // guard de aborto: aunque el usuario salga o abra otro libro a mitad de carga,
    // este queda guardado y su segmentación cacheada bajo SU id.
    const shownPdf = await shownMeta(aiBookId, displayTitle || (persist ? persist.fileName.replace(/\.[^.]+$/, '') : '') || bookId || 'PDF', '');
    // Lo que recorre el libro entero espera, si se abrió por rangos, a que acabe la descarga:
    // segmentarlo para el agente pediría todas sus páginas a trozos, en paralelo con ella.
    const completo = stream ? stream.complete : Promise.resolve();
    const sigue = () => seq === pdfLoadSeq && currentBook && currentBook.id === aiBookId;
    const alAgente = async () => (await panel()).setBook(PdfReader.getDocument(), aiBookId, shownPdf.title, { format: 'pdf', author: shownPdf.author });
    if (stream) {
      completo.then(() => { if (sigue()) return alAgente(); }, async () => {
        // La descarga falló o el fichero no era el que tocaba (SHA-256): lo leído por rangos
        // no está verificado, así que no se deja el libro abierto.
        if (!sigue()) return;
        await alertBox(t('No se pudo descargar el libro.'));
        if (sigue()) { currentBook = null; await goToLibrary({ fromRoute: true }); }
      });
    } else {
      await alAgente();
    }
    if (persist) {
      await persistToLibrary(aiBookId, buffer, 'pdf', persist.fileName, bookId);
      Library.render();
    }

    // El usuario pudo salir a la biblioteca durante la carga (el botón de volver ya
    // es visible mientras se carga) o empezar a cargar OTRO pdf (seq): no montar la
    // UI de lectura sobre la biblioteca ni sobre el documento del otro.
    if (seq !== pdfLoadSeq || !currentBook || currentBook.id !== aiBookId) return false;

    WakeLock.hold();

    // Cabecera = título del libro, igual que en EPUB (la página va en el pie, junto al
    // % y la barra: repetirla arriba era ruido). Sin título conocido, el nombre del
    // fichero sin extensión, que es justo lo que guarda la biblioteca.
    const headerTitle = shownPdf.title;
    document.getElementById('reader-title').textContent = headerTitle;
    setBookMeta({ title: headerTitle, author: shownPdf.author });
    document.body.classList.add('reading');
    // Móvil (estilo Play Books): arrancar SIN barras (PDF a pantalla completa). Se
    // muestran/ocultan tocando el centro o con el botón ⤢. Las barras son overlay.
    if (EpubReader.isCoarsePointer()) document.body.classList.add('immersive');
    document.getElementById('reader-footer').style.display = 'flex';
    // Marcadores por página (id sintético `page:N`).
    document.getElementById('bookmark-toggle').disabled = false;
    // PDF1: el agente puede leer el PDF (texto extraído por página). Habilitar el panel.
    document.getElementById('ai-toggle').disabled = false;
    document.getElementById('immersive-toggle').disabled = false;
    document.getElementById('header-search').disabled = false;
    document.getElementById('reading-settings').disabled = false;
    // PDF2/PDF3: seleccionar texto en el PDF → barra (preguntar/subrayar/nota/copiar).
    setupPdfSelection();
    renderHighlights();              // poblar la lista lateral con los subrayados guardados
    // P61: los que llegaron solo con su texto (MCP, copia de otra versión) se colocan ahora,
    // sin await: leen el texto de las páginas, no las pintan.
    completo.then(() => placePendingPdfHighlights(PdfReader.getDocument(), sigue))
      .catch((e) => console.warn('P61 · colocar subrayados:', e));
    loadSharedHighlights(currentBook.id);   // P24: lo de un dossier importado, si lo hay
    renderBookmarks();               // poblar la lista de marcadores del PDF
    updateBookmarkButton();          // estado del botón para la página inicial
    loadPdfTOC().then(refreshMinimap, refreshMinimap);   // índice del PDF (outline) en el sidebar, y el minimapa
    PdfReader.primeOutlineCache();   // capítulo de la burbuja al arrastrar la barra
    updateFormatScopedUI();          // PDF4: modo recordado + controles que aplican al PDF
    // Tiempo restante del pie. Se lanza sin await: muestrea páginas y tarda unas
    // décimas; el resto de la UI no tiene por qué esperarla.
    completo.then(() => countPdfWords(), () => 0).then((w) => {
      if (seq !== pdfLoadSeq) return;   // otro PDF ganó la carrera
      totalWords = w;
      const pages = PdfReader.getTotalPages();
      if (pages && w) ReadingLog.setUnitWords(w / pages);   // palabras reales por página
      if (pages) updateProgressDetail(Math.round((PdfReader.getCurrentPage() / pages) * 100), totalWords);
    });
    return true;
  } catch (err) {
    console.error('Error loading PDF:', err);
    await alertBox('Error al cargar el archivo PDF');
    return false;
  }
}

// ============ TOC ============
// Índice del PDF: outline (con páginas ya resueltas) en el sidebar. Cada entrada salta a su
// página; las subentradas (p. ej. capítulos dentro de una Parte) van indentadas.
async function loadPdfTOC() {
  const tocList = document.getElementById('toc-list');
  const items = await PdfReader.getOutlineItems();
  if (!items.length) {
    // El PDF sin marcadores es el atasco nº 1 de los PDF impresos: el aviso
    // enlaza a la página de referencia que lo explica (P30 · descubrimiento).
    tocList.innerHTML = `<p class="empty-state">${t('Este PDF no tiene índice')}<br><a class="empty-help" href="${helpUrl('referencia/formats-and-limits/')}" ${helpAttrs}>${t('Por qué (ayuda)')}</a></p>`;
    return;
  }
  tocList.innerHTML = '';
  const addLink = (it, depth) => {
    const a = document.createElement('a');
    a.href = '#';
    a.appendChild(tocLabel(it.label, it.page));
    tocDepth(a, depth);
    if (it.page != null) {
      a.dataset.tocPage = String(it.page);   // para marcar dónde se está leyendo
      a.addEventListener('click', async (e) => {
        e.preventDefault();
        await PdfReader.goTo(it.page);
        closeIfCovering();
      });
    } else {
      a.style.opacity = '0.6';   // entrada sin destino resoluble
    }
    tocList.appendChild(a);
    return a;
  };
  addTocTree(items, addLink);
  markCurrentToc();
  renderHighlights();   // con índice, los subrayados se agrupan por capítulo y no por página
}

// Pinta el árbol del índice ENTERO, a cualquier profundidad. Antes loadTOC y loadPdfTOC
// bajaban un solo nivel de `subitems` y lo de más abajo no existía ni para pulsarlo:
// medido en *Site Reliability Engineering* (EPUB), 221 enlaces de 693 entradas (Breadth,
// Initiative, Teamwork… no estaban). Una entrada con hijos hace de cabecera de su grupo
// (.has-sub en main.css): sigue siendo un enlace navegable, solo pesa más tipográficamente.
function addTocTree(items, addLink, depth = 0) {
  for (const item of items || []) {
    const subs = item.subitems || [];
    const a = addLink(item, depth);
    if (subs.length) a.classList.add('has-sub');
    addTocTree(subs, addLink, depth + 1);
  }
}

// Nivel de una entrada: `.subitem` desde el segundo nivel (como siempre) y `.subitem--deep`
// del tercero en adelante, que solo sangra un paso más: más escalones no se leen en un
// panel de 320 px. `aria-level` deja la profundidad real a los lectores de pantalla.
function tocDepth(a, depth) {
  if (depth > 0) a.classList.add('subitem');
  if (depth > 1) a.classList.add('subitem--deep');
  a.setAttribute('aria-level', String(depth + 1));
}

// Marca en el índice la sección que se está leyendo (y la deja a la vista al abrir el
// sidebar). En EPUB se resuelve por href; en PDF, la última entrada que empieza en la
// página actual o antes. Silencioso si el índice aún no está pintado.
function markCurrentToc(scroll = false) {
  const tocList = document.getElementById('toc-list');
  if (!tocList) return setFooterChapter(null);
  const links = [...tocList.querySelectorAll('a')];
  if (!links.length) return setFooterChapter(null);

  let current = null;
  if (EpubReader.isLoaded()) {
    const href = EpubReader.getCurrentTocHref();
    if (href) current = links.find((a) => a.dataset.tocHref === href) || null;
  } else if (PdfReader.isLoaded()) {
    const page = PdfReader.getCurrentPage();
    for (const a of links) {
      const start = Number(a.dataset.tocPage);
      if (!a.dataset.tocPage || Number.isNaN(start) || start > page) continue;
      current = a;   // van en orden de lectura: la última que ya empezó es la actual
    }
  }

  // Solo se tocan la marca vieja y la nueva: ahora se re-marca en cada relocated y un
  // índice técnico tiene cientos de entradas (693 en *Site Reliability Engineering*).
  for (const a of tocList.querySelectorAll('a.current')) {
    if (a === current) continue;
    a.classList.remove('current');
    a.removeAttribute('aria-current');
  }
  if (current && !current.classList.contains('current')) {
    current.classList.add('current');
    current.setAttribute('aria-current', 'location');
  }
  const at = EpubReader.isLoaded() ? EpubReader.getPageInfo(EpubReader.getCurrentCfi())
    : { page: PdfReader.getCurrentPage(), total: PdfReader.getTotalPages() };
  TocMarks.markReading(current, at?.page, at?.total);
  if (isSidebarOpen()) paintOpenings();
  if (scroll && current) current.scrollIntoView({ block: 'center' });
  setFooterChapter(current);
}

// Primera frase de los capítulos que son solo un número. El corpus se lee de disco la primera
// vez, así que solo se pide con el panel abierto.
async function paintOpenings() {
  const id = currentBook?.id;
  const corpus = await ensureSearchCorpus();
  if (corpus && currentBook?.id === id) TocMarks.paintOpenings(corpus.annotatedText);
}

// El pie del lector dice DÓNDE se está leyendo, no solo cuánto se lleva. Reusa la
// entrada del índice que markCurrentToc() acaba de resolver: no hay una segunda forma
// de calcular el capítulo que pueda desincronizarse de la marca del índice. Sin índice
// (PDF escaneado sin outline) queda vacío y el pie se queda solo con las cifras.
function setFooterChapter(link) {
  const el = document.getElementById('progress-chapter');
  if (!el) return;
  const label = link ? (link.querySelector('.toc-label')?.textContent || '').trim() : '';
  el.textContent = label;
  el.title = label;   // el nombre completo cuando el truncado lo corta
}

// Tocar el capítulo del pie abre el índice (auditoría de la cabecera, F3; como Play Books):
// en móvil el botón del índice vive en «Más», y el pie ya dice dónde estás.
function initFooterChapter() {
  const el = document.getElementById('progress-chapter');
  if (!el) return;
  const open = () => { if (el.textContent.trim()) setSidebar(true, 'contents'); };
  el.addEventListener('click', open);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
}

// Fila del índice: etiqueta + número de página a la derecha. `page` null → solo la
// etiqueta (PDF sin destino resoluble, o EPUB sin localizaciones todavía).
function tocLabel(label, page) {
  const frag = document.createDocumentFragment();
  const span = document.createElement('span');
  span.className = 'toc-label';
  span.textContent = String(label || '').trim();
  // El CSS limita la etiqueta a 2 líneas con elipsis: el título completo queda en el
  // tooltip (y para lectores de pantalla el accessible name sigue siendo el texto).
  span.title = span.textContent;
  frag.appendChild(span);
  if (page != null) {
    const num = document.createElement('span');
    num.className = 'toc-page';
    num.textContent = String(page);
    frag.appendChild(num);
  }
  return frag;
}

function loadTOC() {
  const nav = EpubReader.getNavigation();
  const tocList = document.getElementById('toc-list');

  if (!nav || !nav.toc || nav.toc.length === 0) {
    tocList.innerHTML = `<p class="empty-state">${t('No hay índice disponible')}</p>`;
    return;
  }

  tocList.innerHTML = '';
  const addLink = (item, depth) => {
    const a = document.createElement('a');
    a.href = '#';
    a.dataset.tocHref = item.href;
    a.appendChild(tocLabel(item.label, null));   // la página llega en fillTocPages()
    tocDepth(a, depth);
    a.addEventListener('click', async (e) => {
      e.preventDefault();
      await EpubReader.goTo(item.href);
      closeIfCovering();
    });
    tocList.appendChild(a);
    return a;
  };
  addTocTree(nav.toc, addLink);
  markCurrentToc();
}

// Las localizaciones de epub.js se generan DESPUÉS de pintar el índice (en un libro
// grande tardan segundos), y sin ellas no hay número de página que dar. Cuando
// terminan se resuelve dónde empieza cada entrada (resolveToc) y se rellenan los huecos,
// sin reconstruir la lista. Esa misma resolución es la que deja a la marca bajar del
// capítulo a la sección: por eso se vuelve a marcar al terminar.
async function fillTocPages() {
  const tocList = document.getElementById('toc-list');
  if (!tocList || !EpubReader.isLoaded()) return;
  const links = [...tocList.querySelectorAll('a[data-toc-href]')];
  if (!links.length) return;
  const targets = await EpubReader.resolveToc(links.map((a) => a.dataset.tocHref));
  if (!links[0].isConnected) return;   // otro libro pintó su índice mientras tanto
  markCurrentToc();
  for (const a of links) {
    if (a.querySelector('.toc-page')) continue;
    const page = targets.get(a.dataset.tocHref)?.page;
    if (page == null) continue;
    const num = document.createElement('span');
    num.className = 'toc-page';
    num.textContent = String(page);
    a.appendChild(num);
  }
}

// ============ MARCAS DE LA BARRA DE PROGRESO ============
// Subrayados y capítulos de primer nivel sobre la barra del pie, donde caen en el libro
// entero (ui/minimap.js pinta; aquí se calculan las fracciones; la burbuja y el salto los
// lleva initProgressScrub). Las páginas salen
// del mismo sitio que las del índice —las localizaciones de epub.js en EPUB, la página en
// PDF—, así que la raya de un capítulo cae donde el índice dice que empieza.
let minimapTimer = null;
function initMinimap() {
  // Subrayar, borrar o cambiar un color: repintar, con rebote (el sync aplica en lote).
  Highlights.setOnChange(() => {
    clearTimeout(minimapTimer);
    minimapTimer = setTimeout(refreshMinimap, 120);
  });
}

function refreshMinimap() {
  if (!currentBook) { Minimap.clear(); return; }
  const tocList = document.getElementById('toc-list');
  const chapterLinks = (sel) => [...(tocList?.querySelectorAll(sel) || [])];
  const labelOf = (a) => (a.querySelector('.toc-label')?.textContent || '').trim();
  const marks = [];
  let total = 0;
  if (EpubReader.isLoaded()) {
    total = EpubReader.getLocationsTotal();
    if (!total) { Minimap.clear(); return; }
    for (const hl of Highlights.getAll()) {
      const page = hl.cfi && EpubReader.getPageInfo(hl.cfi)?.page;
      if (!page) continue;
      marks.push({ page, kind: 'hl', label: hl.text || '', sub: hl.note || hl.chapter || '', color: hl.color,
        go: () => EpubReader.goTo(hl.cfi) });
    }
    for (const a of chapterLinks('a[data-toc-href][aria-level="1"]')) {
      const page = Number(a.querySelector('.toc-page')?.textContent);
      if (!page) continue;
      marks.push({ page, kind: 'ch', label: labelOf(a), sub: t('Página {n}', { n: page }),
        go: () => EpubReader.goTo(a.dataset.tocHref) });
    }
  } else if (PdfReader.isLoaded()) {
    total = PdfReader.getTotalPages();
    if (!total) { Minimap.clear(); return; }
    for (const hl of Highlights.getAll()) {
      if (hl.page == null) continue;
      marks.push({ page: hl.page, kind: 'hl', label: hl.text || '', sub: hl.note || hl.chapter || '', color: hl.color,
        go: async () => { await PdfReader.goTo(hl.page); drawPdfHighlights(hl.page); } });
    }
    for (const a of chapterLinks('a[data-toc-page][aria-level="1"]')) {
      const page = Number(a.dataset.tocPage);
      marks.push({ page, kind: 'ch', label: labelOf(a), sub: t('Página {n}', { n: page }),
        go: () => PdfReader.goTo(page) });
    }
  } else { Minimap.clear(); return; }
  TocMarks.paintDots(marks.filter((m) => m.kind === 'hl'));
  markCurrentToc();   // ya hay páginas: el capítulo actual puede decir cuánto llevas
  const frac = (page) => (total > 1 ? (page - 1) / (total - 1) : 0);
  Minimap.setMarks(marks.map((m) => ({ ...m, f: frac(m.page) })));
}

// ============ PALETA DE COMANDOS (⌘K) ============
// Lo que la paleta ofrece en cada momento. Las acciones reutilizan los botones y ajustes
// que ya existen (un clic en el mismo botón, el mismo Settings.set), así que la paleta no
// abre un segundo camino que pueda desincronizarse de la interfaz. Capítulos y libros solo
// salen al escribir (`searchOnly`): un índice técnico tiene cientos de entradas.
async function paletteCommands() {
  const reading = document.body.classList.contains('reading') && !!currentBook;
  const isEpub = reading && EpubReader.isLoaded();
  const click = (id) => () => { const b = document.getElementById(id); if (b && !b.disabled) b.click(); };
  const G = { book: t('Libro'), read: t('Lectura'), app: t('Aplicación'), toc: t('Índice'), lib: t('Biblioteca') };
  const cmds = [];
  const add = (group, label, run, extra = {}) => cmds.push({ group, label, run, ...extra });

  if (reading) {
    add(G.book, t('Buscar en el libro'), click('header-search'), { keywords: 'search find' });
    add(G.book, t('Índice'), () => setSidebar(true, 'contents'), { hint: '[', keywords: 'contents toc capitulos' });
    add(G.book, t('Notas'), () => setSidebar(true, 'notes'), { keywords: 'highlights subrayados marcadores bookmarks notes' });
    add(G.book, t('Marcar página'), click('bookmark-toggle'), { keywords: 'bookmark' });
    add(G.book, t('Agente de IA'), click('ai-toggle'), { hint: ']', keywords: 'ai agent chat preguntar' });
    add(G.book, t('Pantalla completa'), click('immersive-toggle'), { keywords: 'fullscreen inmersivo focus' });
    add(G.book, t('Ajustes de lectura'), click('reading-settings'), { keywords: 'reading settings tipografia' });
    add(G.book, t('Volver a la biblioteca'), () => goToLibrary(), { keywords: 'library home' });

    const mode = (m) => () => document.querySelector(`.reading-mode-btn[data-mode="${m}"]`)?.click();
    add(G.read, t('Modo: páginas'), mode('paginated'), { keywords: 'paginated pages' });
    add(G.read, t('Modo: doble página'), mode('spread'), { keywords: 'spread two pages' });
    add(G.read, t('Modo: scroll'), mode('scroll'), { keywords: 'scroll continuo' });
    if (isEpub) {
      add(G.read, t('Letra más grande'), click('font-increase'), { keywords: 'font bigger zoom' });
      add(G.read, t('Letra más pequeña'), click('font-decrease'), { keywords: 'font smaller' });
      const just = Settings.get('justify') !== false;
      add(G.read, just ? t('Alinear a la izquierda') : t('Justificar el texto'),
        () => Settings.set('justify', !just), { keywords: 'justify align alineacion' });
    }
  }

  const theme = (th) => () => Settings.set('theme', th);
  add(G.app, t('Tema: claro'), theme('light'), { keywords: 'light theme' });
  add(G.app, t('Tema: oscuro'), theme('dark'), { keywords: 'dark theme noche' });
  add(G.app, t('Tema: sepia'), theme('sepia'), { keywords: 'sepia theme' });
  add(G.app, t('Tema: del sistema'), theme('system'), { keywords: 'system theme auto' });
  add(G.app, t('Subir archivos'), () => document.getElementById('file-input').click(), { keywords: 'import upload epub pdf importar' });
  add(G.app, t('Ajustes generales'), () => openAppSettings(), { keywords: 'settings preferencias sync' });
  add(G.app, t('Guía rápida'), () => FeatureGuide.toggle(), { hint: '?', keywords: 'help ayuda atajos shortcuts' });

  if (reading) {
    for (const a of document.querySelectorAll('#toc-list a')) {
      const label = (a.querySelector('.toc-label')?.textContent || '').trim();
      if (!label) continue;
      const page = a.querySelector('.toc-page')?.textContent;
      cmds.push({ group: G.toc, label, hint: page || '', searchOnly: true, run: () => a.click() });
    }
  }

  try {
    for (const rec of await LibStore.getAllBooks()) {
      // Solo los que están en este dispositivo: un libro que hay que bajar se abre desde su
      // tarjeta, que es la que enseña la descarga. El listado viene sin el binario
      // (getAllBooks), así que se pide el registro completo al elegirlo.
      if ((reading && rec.id === currentBook.id) || !LibStore.hasFile(rec)) continue;
      const title = rec.title || rec.fileName || '';
      if (!title) continue;
      cmds.push({ group: G.lib, label: title, keywords: rec.author || '', searchOnly: true,
        run: async () => { const full = await LibStore.getBook(rec.id); if (full) await openLibraryBook(full); } });
    }
  } catch (e) { /* sin biblioteca legible: la paleta sigue con las acciones */ }
  return cmds;
}

// ============ BARRA DE PROGRESO: ARRASTRE (estilo Play Books) ============
// Se arrastra el pulgar y una burbuja va diciendo a qué página y capítulo se llegaría;
// el salto ocurre al SOLTAR. Renderizar en cada pixel sería insufrible (el EPUB
// repagina y el PDF vuelve a rasterizar), y además impide arrepentirse a mitad del
// gesto. Un toque sin desplazamiento salta directo, como el click de antes.
function initProgressScrub() {
  const container = document.getElementById('progress-container');
  const bar = document.getElementById('progress-bar');
  const bubble = document.getElementById('progress-bubble');
  if (!container || !bar) return;

  const pctText = document.getElementById('progress-text');
  let dragging = false;
  let widthBeforeDrag = '';
  let pctBeforeDrag = '';

  const fractionAt = (clientX) => {
    const rect = container.getBoundingClientRect();
    if (!rect.width) return null;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const preview = (f) => {
    if (EpubReader.isLoaded()) return EpubReader.getSeekPreview(f);
    if (PdfReader.isLoaded()) return PdfReader.getSeekPreview(f);
    return null;
  };

  // `movePct`: al ARRASTRAR, el % de la fila acompaña al pulgar; al pasar el ratón
  // por encima no, porque la barra no se ha movido y mentiría sobre dónde estás.
  // Cerca de una marca (subrayado o capítulo) la burbuja la enseña y soltar salta a ella.
  // Radio en píxeles de la barra: el dedo es más gordo que el puntero.
  const snapRadius = (e) => (e && e.pointerType === 'touch' ? 14 : 6);
  let snapPx = 6;
  const markAt = (f) => Minimap.nearest(f, snapPx);

  let bubbleF = null;
  window.addEventListener('reader:pdf-thumb', (e) => {
    if (!bubble?.classList.contains('visible') || bubbleF === null) return;
    const info = preview(bubbleF);
    if (info?.page === e.detail?.page) showBubble(bubbleF, { movePct: dragging });
  });

  const showBubble = (f, { movePct = true } = {}) => {
    if (!bubble) return;
    const mark = markAt(f);
    if (mark) f = mark.f;   // la burbuja (y el pulgar al arrastrar) se pegan a la marca
    const info = preview(f);
    const pct = Math.round(f * 100);
    // Sin localizaciones aún (EPUB recién abierto) la página no se puede saber:
    // se enseña el % antes que un número inventado.
    const head = info?.page && info.total
      ? t('Pág. {n} / {total}', { n: info.page, total: info.total })
      : `${pct}%`;
    bubble.innerHTML = '';
    bubbleF = f;
    // PDF: la miniatura de la página a la que se saltaría (pdf-thumbs). Si aún no existe se
    // pide y llega con `reader:pdf-thumb`, que vuelve a pintar la burbuja.
    bubble.classList.toggle('progress-bubble--thumb', !!info?.thumb);
    if (info?.thumb) {
      const img = document.createElement('img');
      img.className = 'progress-bubble-thumb';
      img.src = info.thumb;
      img.alt = '';
      bubble.appendChild(img);
    }
    const strong = document.createElement('strong');
    strong.textContent = head;
    bubble.appendChild(strong);
    if (info?.chapter) {
      const small = document.createElement('span');
      small.textContent = info.chapter;
      bubble.appendChild(small);
    }
    if (mark?.kind === 'hl') {
      const q = document.createElement('span');
      q.className = 'progress-bubble-quote';
      q.style.setProperty('--mm-color', mark.color || '');
      q.textContent = mark.label.length > 160 ? mark.label.slice(0, 157).trimEnd() + '…' : mark.label;
      bubble.appendChild(q);
      if (mark.sub && mark.sub !== info?.chapter) {
        const n = document.createElement('span');
        n.className = 'progress-bubble-note';
        n.textContent = mark.sub;
        bubble.appendChild(n);
      }
    }
    bubble.classList.toggle('progress-bubble--mark', !!mark);
    // El % de la fila acompaña al arrastre: verlo clavado en "0%" con la barra a
    // media altura parece un fallo. El salto al soltar lo devuelve a la verdad.
    if (movePct && pctText) pctText.textContent = `${pct}%`;
    if (movePct) container.setAttribute('aria-valuenow', String(pct));

    // La burbuja se centra en el dedo, pero se frena en los bordes para no salirse
    // del footer (en el 0% y el 100% se saldría media burbuja).
    bubble.classList.add('visible');
    bubble.style.left = `${f * 100}%`;
    const cw = container.getBoundingClientRect().width;
    const bw = bubble.getBoundingClientRect().width;
    if (cw && bw) {
      const half = bw / 2;
      const clamped = Math.min(cw - half, Math.max(half, f * cw));
      bubble.style.left = `${(clamped / cw) * 100}%`;
    }
  };

  const onDown = (e) => {
    if (!EpubReader.isLoaded() && !PdfReader.isLoaded()) return;
    const f = fractionAt(e.clientX);
    if (f === null) return;
    snapPx = snapRadius(e);
    dragging = true;
    widthBeforeDrag = bar.style.width;
    pctBeforeDrag = pctText?.textContent || '';
    container.classList.add('dragging');
    container.setPointerCapture?.(e.pointerId);
    bar.style.width = `${f * 100}%`;
    showBubble(f);
    e.preventDefault();          // no seleccionar texto ni desplazar la página al arrastrar
  };

  // Señalar sin pulsar (ratón): la burbuja dice a qué página se saltaría, como en
  // Play Books. Va en rAF porque getSeekPreview del EPUB resuelve un CFI y busca su
  // capítulo, y un pointermove dispara decenas de veces por segundo.
  let hoverRaf = 0;
  const hoverPreview = (clientX) => {
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      if (dragging) return;
      const f = fractionAt(clientX);
      if (f !== null) showBubble(f, { movePct: false });
    });
  };

  const onMove = (e) => {
    if (!dragging) {
      // El táctil no tiene hover: ahí la burbuja es cosa del arrastre.
      if (e.pointerType !== 'touch' && (EpubReader.isLoaded() || PdfReader.isLoaded())) {
        snapPx = snapRadius(e);
        hoverPreview(e.clientX);
      }
      return;
    }
    const f = fractionAt(e.clientX);
    if (f === null) return;
    bar.style.width = `${(markAt(f)?.f ?? f) * 100}%`;
    showBubble(f);
  };

  const onLeave = () => {
    if (hoverRaf) { cancelAnimationFrame(hoverRaf); hoverRaf = 0; }
    if (!dragging) bubble?.classList.remove('visible');
  };

  const onUp = async (e) => {
    if (!dragging) return;
    dragging = false;
    container.classList.remove('dragging');
    bubble?.classList.remove('visible');
    const f = fractionAt(e.clientX);
    // El propio salto refresca barra y %; si fallara (CFI irresoluble), lo provisional
    // se quedaría mintiendo, así que se restaura antes de navegar.
    const restore = () => {
      bar.style.width = widthBeforeDrag;
      if (pctText) pctText.textContent = pctBeforeDrag;
    };
    if (f === null) { restore(); return; }
    restore();
    // Soltar sobre una marca salta a ELLA (el CFI del subrayado, el inicio del capítulo),
    // no a la fracción: la fracción solo cae «por ahí» y el pasaje quedaría fuera de vista.
    const mark = markAt(f);
    if (mark) { try { await mark.go(); } catch (err) { console.warn('marca: salto fallido', err); } return; }
    if (EpubReader.isLoaded()) await EpubReader.seekToFraction(f);
    else if (PdfReader.isLoaded()) await PdfReader.seekToFraction(f);
  };

  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerup', onUp);
  container.addEventListener('pointerleave', onLeave);
  container.addEventListener('pointercancel', () => {
    if (!dragging) return;
    dragging = false;
    container.classList.remove('dragging');
    bubble?.classList.remove('visible');
    bar.style.width = widthBeforeDrag;
    if (pctText) pctText.textContent = pctBeforeDrag;
  });

  // Teclado: la barra es un slider real. ±1% con flechas, ±10% con Re/Av Pág,
  // extremos con Inicio/Fin. El handler global de flechas ignora este elemento
  // (si no, cada flecha movería el slider y pasaría de página a la vez).
  container.addEventListener('keydown', (e) => {
    const current = parseFloat(bar.style.width) / 100 || 0;
    const step = { ArrowLeft: -0.01, ArrowRight: 0.01, PageDown: -0.1, PageUp: 0.1 };
    let f = null;
    if (e.key in step) f = Math.min(1, Math.max(0, current + step[e.key]));
    else if (e.key === 'Home') f = 0;
    else if (e.key === 'End') f = 1;
    if (f === null) return;
    e.preventDefault();
    if (EpubReader.isLoaded()) EpubReader.seekToFraction(f);
    else if (PdfReader.isLoaded()) PdfReader.seekToFraction(f);
  });
}

// ============ NAVIGATION ============
function initNavigation() {
  document.getElementById('prev-btn').addEventListener('click', () => {
    if (EpubReader.isLoaded()) EpubReader.prev();
    else if (PdfReader.isLoaded()) PdfReader.prev();
  });

  document.getElementById('next-btn').addEventListener('click', () => {
    if (EpubReader.isLoaded()) EpubReader.next();
    else if (PdfReader.isLoaded()) PdfReader.next();
  });

  // Pulsar la barra de progreso = saltar a esa parte del libro (por fracción).
  initProgressScrub();

  // Keyboard navigation
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
    if (e.target.id === 'progress-container') return;   // el slider gestiona sus propias flechas
    // P30 F4: '?' abre la guía rápida («¿qué puedo hacer aquí?»). Va ANTES del guard
    // de modificadores: en la mayoría de teclados '?' ES Shift+'/' y si no, no llega.
    // En el repaso, '?' es «¿Por qué?» (P46): la guía no se abre encima de la tarjeta.
    if (e.key === '?') { if (!document.querySelector('#ai-study:not([hidden])')) FeatureGuide.toggle(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft') {
      if (EpubReader.isLoaded()) EpubReader.tapPrev();
      else if (PdfReader.isLoaded()) PdfReader.prev();
    } else if (e.key === 'ArrowRight') {
      if (EpubReader.isLoaded()) EpubReader.tapNext();
      else if (PdfReader.isLoaded()) PdfReader.next();
    }
  });
}
