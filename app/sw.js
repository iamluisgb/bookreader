const CACHE_NAME = 'bookreader-v318';
// Ficheros compartidos con la app (share target) a la espera de que la app los recoja.
const INBOX = 'bookreader-inbox';
// NIVEL 1 — el shell: HTML, CSS, fuentes y módulos propios. Se guarda al instalar. Aquí no entra
// nada de vendor/: eso es el nivel 2 (LIBRERIAS, más abajo).
const ASSETS = [
  './',
  './index.html',
  './js/analytics.js',
  './auth/callback.html',
  './auth/callback.js',
  './js/sync/schema.js',
  './js/sync/merge.js',
  './js/sync/engine.js',
  './js/sync/aliases.js',
  './js/pdf-locate.js',
  './js/pdf-axis-lock.js',
  './js/nav-debug.js',
  './js/sync/recovery.js',
  './js/sync/drive-auth.js',
  './js/sync/drive-provider.js',
  './js/sync/provider.js',
  './js/sync/bookreader-auth.js',
  './js/sync/bookreader-provider.js',
  './js/sync/sync-crypto.js',
  './js/sync/switch.js',
  './js/sync/book-text.js',
  './js/sync/book-text-build.js',
  './js/sync/library-index.js',
  './js/sync/library-index-build.js',
  './js/sync/agent-undo.js',
  './js/sync/net.js',
  './js/sync/layout.js',
  './js/sync/drive-sync.js',
  './js/sync/library-sync.js',
  './js/sync/blobs.js',
  './js/sync/hash-blob.js',
  './js/sync/hash-worker.js',
  './js/sync/sha256.js',
  './css/main.css',
  './css/agent.css',
  './css/reader.css',
  './css/themes.css',
  './css/fonts.css',
  './css/modern.css',
  './fonts/inter-400.woff2',
  './fonts/inter-500.woff2',
  './fonts/inter-600.woff2',
  './fonts/source-serif-4-400.woff2',
  './fonts/source-serif-4-600.woff2',
  // Literata: la serif de lectura POR DEFECTO. Precacheada a propósito — mientras se pedía a
  // Google Fonts llegaba tarde en frío y el capítulo se re-maquetaba con el lector ya dentro,
  // moviéndole la página hacia atrás. Solo el subconjunto `latin`, que es el que usa casi todo
  // libro; `latin-ext` y las cursivas de ese subconjunto se cachean al primer uso (cache-first,
  // mismo origen), que es barato y evita meter 65 KB más en el precache de todos.
  './fonts/literata-latin.woff2',
  './fonts/literata-italic-latin.woff2',
  './js/app.js',
  './js/build-stamp.js',
  './js/css-loader.js',
  './js/ui/pdf-images.js',
  './js/ui/book-accent.js',
  './js/ui/wake-lock.js',
  './js/ui/raf.js',
  './js/ui/frame-rect.js',
  './js/ui/selection-engine.js',
  './js/ui/usage-log.js',
  './js/ui/hints.js',
  './js/ui/feature-guide.js',
  './js/ui/minimap.js',
  './js/ui/command-palette.js',
  './js/vendor-loader.js',
  './js/vendor-cache.js',
  './js/ai/sheet-height.js',
  './js/ai/gateway-repair.js',
  './js/i18n.js',
  './js/storage.js',
  './js/license.js',
  './js/backup.js',
  './js/settings.js',
  './js/bookmarks.js',
  './js/highlights.js',
  './js/highlights-ui.js',
  './js/share-card.js',
  './js/inbox.js',
  './js/samples.js',
  './js/primer-minuto.js',
  './js/file-kind.js',
  './js/drm.js',
  './js/share/bundle.js',
  './js/share/container.js',
  './js/share/export.js',
  './js/share/import.js',
  './js/share/import-ui.js',
  './js/share/store.js',
  './js/share/studio-shared.js',
  './js/search.js',
  './js/toc-marks.js',
  './js/bookmarks-ui.js',
  './js/progress.js',
  './js/reading-log.js',
  './js/analysis.js',
  './js/reading-rhythm.js',
  './js/decks.js',
  './js/epub-reader.js',
  './js/touch-select.js',
  './js/image-zoom.js',
  './js/pdf-reader.js',
  './js/pdf-thumbs.js',
  './js/pdf-anchor.js',
  './js/epub-anchor.js',
  './js/ai/llm.js',
  './js/ai/why-prompt.js',
  './js/ai/mic.js',
  './js/ai/dictation-engine.js',
  './js/ai/segment.js',
  './js/ai/segment-pdf.js',
  './js/ai/segment-file.js',
  './js/ai/db.js',
  './js/ai/templates.js',
  './js/ai/notebook.js',
  './js/ai/domain-tags.js',
  './js/ai/custom-templates.js',
  './js/ai/profiles.js',
  './js/ai/markdown.js',
  './js/ai/render.js',
  './js/ai/attenuation.js',
  './js/ai/build-context.js',
  './js/ai/context.js',
  './js/ai/cloze-check.js',
  './js/ai/chapter-gate.js',
  './js/ai/cite-tokens.js',
  './js/ai/widgets/core.js',
  './js/ai/widgets/matrix.js',
  './js/ai/widgets/generate.js',
  './js/ai/widgets/practice.js',
  './js/ai/widgets/mcq.js',
  './js/ai/widgets/generate-mcq.js',
  './js/ai/retrieval.js',
  './js/ai/offline.js',
  './js/ai/query-expand.js',
  './js/ai/panel-template.js',
  './js/ai/panel.js',
  './js/ai/composer-picks.js',
  './js/ai/flashcards.js',
  './js/ai/summary.js',
  './js/ai/mindmap.js',
  './js/ai/artifact-schema.js',
  './js/ai/mindmap-render.js',
  './js/ai/infographic.js',
  './js/ai/infographic-render.js',
  './js/ai/jobs.js',
  './js/ai/jobs-ui.js',
  './js/ai/job-badge.js',
  './js/ai/studio.js',
  './js/ai/studio-preview.js',
  './js/ai/dock.js',
  './js/ai/sources.js',
  './js/ai/toast.js',
  './js/ai/anki-export.js',
  './js/ai/srs.js',
  './js/ai/study-stats.js',
  './js/ai/probes.js',
  './js/ai/fsrs-params.js',
  './js/ai/fsrs-optimizer.worker.js',
  './js/ai/study.js',
  './js/ai/figures.js',
  './js/ai/figures-pdf.js',
  './js/ai/figures-epub.js',
  './js/ai/visual-cards.js',
  './js/ai/visual-deck.js',
  './js/ai/deck-repair.js',
  './js/ai/deck-manager.js',
  './js/ai/card-plan.js',
  './js/ai/visual-figures.js',
  './js/region-select.js',
  './js/pdf-text-select.js',
  './js/pdf-touch-select.js',
  './js/ai/feynman.js',
  './js/ai/math.js',
  './js/ai/diagram.js',
  './js/ai/catalog.js',
  './js/ui/text.js',
  './js/ui/when.js',
  './js/ui/sync-space.js',
  './js/ui/icons.js',
  './js/ui/sidebar.js',
  './js/ui/reading-pop.js',
  './js/ui/brand.js',
  './js/library/book-meta.js',
  './js/ai/maximize.js',
  './js/share/link.js',
  './js/webmcp.js',
  './js/ui/escape.js',
  './js/ui/svg-fonts.js',
  './js/ui/svg-raster.js',
  './js/ui/dialog.js',
  './js/ui/pair-dialog.js',
  './js/ui/pair-receive.js',
  './js/ui/app-settings.js',
  './js/ui/help-link.js',
  './js/library/store.js',
  './js/library/view.js',
  './js/library/cover-backfill.js',
  './js/library/publish.js',
  './js/library/shelves.js',
  './css/temml.css',
  './css/Temml.woff2',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png'
];

// NIVEL 2 — las librerías, por grupos (TEC14). Son más de la mitad de los bytes de la app y quien
// entra por primera vez todavía no ha dicho ni si lee EPUB o PDF, así que NO se bajan al instalar.
// Un grupo se guarda ENTERO la primera vez que hace falta: al importar o abrir un libro de ese
// formato, al aparecer la primera fórmula o diagrama, o con «Preparar para sin conexión». Lo pide
// la página (js/vendor-cache.js).
//
// `familia` reconoce CUALQUIER versión de la librería: sirve para saber si este dispositivo ya la
// usaba (y entonces una actualización trae la nueva) y para retirar la vieja cuando la nueva está.
// Los nombres llevan la versión, y tiene que seguir siendo así: es lo único que impide que la
// copia vieja tape a la nueva (lo vigila tests/sw-precache.spec.ts).
const LIBRERIAS = {
  epub: {
    familia: /\/vendor\/(?:epub|jszip)-/,
    ficheros: [
      './vendor/jszip-3.10.1.min.js',
      './vendor/epub-0.3.93.min.js',
    ],
  },
  // Con los wasm (JPEG 2000, JBIG2, color): sin ellos, un PDF escaneado se abre sin red pero con
  // las páginas en blanco.
  pdf: {
    familia: /\/vendor\/(?:pdfjs-|pdf-|pdf\.worker-)/,
    ficheros: [
      './vendor/pdfjs-5.7.284/pdf.min.mjs',
      './vendor/pdfjs-5.7.284/pdf.worker.min.mjs',
      './vendor/pdfjs-5.7.284/wasm/jbig2.wasm',
      './vendor/pdfjs-5.7.284/wasm/openjpeg.wasm',
      './vendor/pdfjs-5.7.284/wasm/qcms_bg.wasm',
    ],
  },
  formulas: {
    familia: /\/vendor\/temml-/,
    ficheros: ['./vendor/temml-0.13.3.min.js'],
  },
  // Mermaid (diagramas del chat, js/ai/diagram.js): SOLO los módulos de sequenceDiagram,
  // flowchart y timeline con layout dagre (~1 MB, ~300 KB gzip). Los demás tipos no se
  // vendorizan a propósito: si el modelo pide otro, el bloque se queda como código.
  diagramas: {
    familia: /\/vendor\/mermaid-/,
    ficheros: [
      './vendor/mermaid-12.1.0/mermaid.esm.min.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-2Z4JPSLF.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-7PWWD3R6.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-AUG3JCRX.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-BOZ75642.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-BZANPUPN.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-D36F7FYG.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-D7X22Q6D.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-F6PIGZHG.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-FNR2RGIF.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-GDOATIN3.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-I2GRRCP3.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-JRPEA5MG.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-JUO4FS6R.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-L2B47AAZ.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-MFYRHTYG.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-MIE3LDYP.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-MOTMN5Z2.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-QVIEFLGF.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-SDIBIOXT.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-SQW7XO2P.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-VSAMGZVZ.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-VZ26ENTH.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-Y4VSPPCQ.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-YF46JFGZ.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-YGFIH6F6.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/chunk-ZZ52EIBP.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/dagre-HGIH6GME.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/flowDiagram-RSBMJUOH.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/sequenceDiagram-G32E472T.mjs',
      './vendor/mermaid-12.1.0/chunks/mermaid.esm.min/timeline-definition-N4ULQHJO.mjs',
    ],
  },
  // Exportar un mazo a Anki.
  anki: {
    familia: /\/vendor\/sql-wasm-/,
    ficheros: [
      './vendor/sql-wasm-1.13.0.min.js',
      './vendor/sql-wasm-1.13.0.wasm',
      './vendor/jszip-3.10.1.min.js',
    ],
  },
  // QR de «Añadir un dispositivo» (ui/pair-dialog.js).
  qr: {
    familia: /\/vendor\/qrcode-generator-/,
    ficheros: ['./vendor/qrcode-generator-1.4.4.min.js'],
  },
};

// DOS cachés, una por nivel:
//
//   CACHE_NAME     versionada a mano por despliegue. El shell.
//   STATIC_CACHE   permanente: un despliegue no la toca. SOLO vendor/, que va versionado EN EL
//                  NOMBRE (pdfjs-5.7.284/): dos versiones distintas nunca comparten URL, así
//                  que guardarla para siempre es exacto.
//
// Lo que NO entra en la permanente, y es deliberado: fuentes e iconos (sus nombres NO
// llevan versión: cambiar icon-192.png reutiliza la URL, y en una caché permanente
// cache-first el icono viejo se quedaría para siempre), y build.json/manifest.json, que
// cambian sin cambiar de nombre —build.json lleva el commit desplegado, que es justo lo
// que comprueba el humo—. Todo eso sigue en la caché versionada, que un despliegue
// renueva. El tráfico de esos sí se recorta, pero por cabeceras HTTP (ver `_headers`).
const STATIC_CACHE = 'bookreader-static';

function esAssetVersionado(pathname) {
  return /\/vendor\//.test(pathname);
}

const absoluta = (u) => new URL(u, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(instalar());
  self.skipWaiting();
});

async function instalar() {
  // Antes que nada, y sin red: lo que ya esté en el dispositivo pasa a la caché permanente.
  await rescatarLibrerias().catch(() => {});
  let faltan = await bajarTodo(ASSETS);
  // En la primera instalación vale con lo que haya llegado: no hay nada que perder.
  if (!faltan.length || !self.registration.active) return;
  // En una ACTUALIZACIÓN, si se ha ido la red a medias no se instala: activar esta versión borraría
  // la anterior, que está entera, y dejaría una coja justo cuando no hay red para completarla. El
  // navegador lo reintenta en la próxima visita. Si hay red y aun así falta algo (un 404, un
  // bloqueador que corta analytics.js), esperar no lo arregla: se sigue sin ello.
  if (await hayRed()) faltan = await bajarTodo(faltan);
  if (faltan.length && !await hayRed()) throw new Error(`Actualización a medias: ${faltan.length} ficheros sin bajar`);
}

async function bajarTodo(shell) {
  const r = await Promise.all([caches.open(CACHE_NAME).then((c) => precache(c, shell.filter((u) => !esAssetVersionado(u)))), renovarLibrerias()]);
  return r.flat();
}

async function hayRed() {
  try { await fetch('./manifest.json', { cache: 'no-store' }); return true; } catch { return false; }
}

// Uno a uno, no `addAll`. addAll es ATÓMICO: un solo recurso que falle —una entrada
// que quedó obsoleta al renombrar un fichero, un 404 puntual— aborta el precache
// ENTERO y deja al usuario sin NADA offline. En un lector offline eso es perder la
// app por perder un icono. Aquí un 404 cuesta ese recurso y ya; los demás se guardan
// igual, y lo que faltó se avisa en consola.
//
// Que la lista no se quede corta lo vigila tests/sw-precache.spec.ts: es a mano, y
// ya se había desincronizado (tres módulos en uso sin precachear).
//
// Devuelve lo que no se pudo guardar.
async function precache(cache, urls) {
  const fallidos = [];
  await Promise.all(urls.map(async (url) => {
    try {
      // `no-cache`: preguntar siempre al servidor. Con el «Browser Cache TTL» de 4 h de la zona,
      // fiarse de la caché HTTP llenaba una versión NUEVA con el JS VIEJO. Y no `reload`, que
      // volvía a bajar entero lo que la página acaba de pedir: aquí eso es un 304.
      await cache.add(new Request(url, { cache: 'no-cache' }));
    } catch { fallidos.push(url); }
  }));
  if (fallidos.length) console.warn('[sw] no se pudieron precachear:', fallidos);
  return fallidos;
}

// Copia a la caché permanente las librerías que sigan en una caché de código antigua: hasta la
// v113 iban juntas, y `activate` borra esas cachés enteras.
async function rescatarLibrerias() {
  const permanente = await caches.open(STATIC_CACHE);
  for (const nombre of await caches.keys()) {
    if (!/^bookreader-v\d+$/.test(nombre)) continue;
    const vieja = await caches.open(nombre);
    for (const req of await vieja.keys()) {
      if (!esAssetVersionado(new URL(req.url).pathname) || await permanente.match(req)) continue;
      const res = await vieja.match(req);
      if (res) await permanente.put(req, res);
    }
  }
}

// Al actualizar: las librerías que este dispositivo YA usaba se traen en su versión de ahora,
// para que quien leía PDF sin red los siga leyendo aunque pdf.js haya cambiado. Si la versión es
// la misma no baja nada. Los grupos que nunca usó se quedan sin bajar.
async function renovarLibrerias() {
  const guardadas = (await (await caches.open(STATIC_CACHE)).keys()).map((r) => new URL(r.url).pathname);
  const enUso = Object.keys(LIBRERIAS).filter((g) => guardadas.some((p) => LIBRERIAS[g].familia.test(p)));
  return (await Promise.all(enUso.map(guardarGrupo))).flat();
}

// Guarda un grupo entero; lo que ya está no se vuelve a pedir. Devuelve lo que no se pudo bajar.
async function guardarGrupo(grupo) {
  const cache = await caches.open(STATIC_CACHE);
  const faltan = [];
  await Promise.all(LIBRERIAS[grupo].ficheros.map(async (url) => {
    try {
      if (await cache.match(url)) return;
      // Sin `no-cache`: la versión va en la URL, y si la página acaba de usar la librería sale
      // de la caché HTTP sin bajar nada.
      const res = await fetch(url);
      if (!sirveComoLibreria(res)) throw new Error(String(res.status));
      await cache.put(url, res);
    } catch { faltan.push(url); }
  }));
  return faltan;
}

// Lo que entra en la permanente no sale solo: una página de error servida con 200 en el sitio de
// una librería se quedaría para siempre.
function sirveComoLibreria(res) {
  return !!res && res.ok && !/text\/html/.test(res.headers.get('content-type') || '');
}

// Retira las versiones viejas, y solo cuando la nueva está completa: si no lo está, sobran unos
// KB; al revés, faltaría la librería.
async function podarLibrerias() {
  const cache = await caches.open(STATIC_CACHE);
  const guardadas = await cache.keys();
  const vigentes = new Set(Object.values(LIBRERIAS).flatMap((g) => g.ficheros.map(absoluta)));
  for (const { familia, ficheros } of Object.values(LIBRERIAS)) {
    const completo = (await Promise.all(ficheros.map((u) => cache.match(u)))).every(Boolean);
    if (!completo) continue;
    // La carpeta de la versión vigente también vale: ahí hay ficheros que se guardan al usarse.
    const carpetas = ficheros.map((u) => absoluta(u).match(/^.*\/vendor\/[^/]+\//)?.[0]).filter(Boolean);
    await Promise.all(guardadas
      .filter((r) => familia.test(new URL(r.url).pathname) && !vigentes.has(r.url) && !carpetas.some((c) => r.url.startsWith(c)))
      .map((r) => cache.delete(r)));
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Otra vez, por si la versión anterior guardó alguna mientras esta se instalaba. Si la copia
    // falla (sin espacio), las cachés viejas se quedan hasta el próximo despliegue.
    await rescatarLibrerias();
    await podarLibrerias().catch(() => {});
    // Se purgan las generaciones VIEJAS del shell. Sobreviven la permanente e INBOX, que puede
    // tener un fichero compartido esperando a que la app arranque.
    await Promise.all((await caches.keys())
      .filter((k) => k !== CACHE_NAME && k !== STATIC_CACHE && k !== INBOX)
      .map((k) => caches.delete(k)));
  })());
  self.clients.claim();
});

// La página pide guardar grupos de librerías (js/vendor-cache.js) y espera la respuesta.
self.addEventListener('message', (event) => {
  const { type, grupos } = event.data || {};
  if (type !== 'guardar-librerias') return;
  const validos = (grupos || []).filter((g) => Object.hasOwn(LIBRERIAS, g));
  event.waitUntil(Promise.all(validos.map(guardarGrupo))
    .then((r) => r.flat(), () => validos)
    .then((faltan) => event.ports[0]?.postMessage({ faltan })));
});

// Estrategia por tipo de recurso (solo GET http(s) del mismo origen; el POST al LLM, los
// blob: del lector y cualquier tercero pasan directos al navegador):
//
//  - CÓDIGO DE LA APP (navegaciones + HTML/JS/CSS propios): NETWORK-FIRST con fallback a
//    caché. Antes con stale-while-revalidate un despliegue podía servir una MEZCLA de
//    módulos de dos generaciones (unos revalidados, otros no) → la app quedaba medio rota
//    tras actualizar (p. ej. paginación/scroll sin responder). Network-first garantiza que,
//    estando online, se sirve SIEMPRE la última versión y COHERENTE; offline sigue desde caché.
//  - LIBS Y ASSETS INMUTABLES (vendor/, fuentes, iconos, wasm): CACHE-FIRST. Van versionados
//    por nombre de archivo (p. ej. pdfjs-5.7.284/). Cache-first = arranque rápido y offline.
function isImmutableAsset(pathname) {
  return /\/(?:vendor|fonts|icons)\//.test(pathname) || /\.(?:woff2?|wasm|png|svg|json)$/.test(pathname);
}

async function networkFirst(req, cache) {
  try {
    // `no-cache`: revalidar SIEMPRE con el servidor (un 304 si no ha cambiado). Sin esto, el
    // navegador servía el código desde su caché HTTP: en el dominio propio la zona de Cloudflare
    // pisa las cabeceras con un «Browser Cache TTL» de 4 h, y tras un despliegue los móviles
    // seguían horas con el JS viejo mientras la etiqueta de versión ya decía la nueva.
    const res = await fetch(req, { cache: 'no-cache' });
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    // Sin red: caché exacta, y para navegaciones el fallback al shell (index.html).
    return (await cache.match(req)) || (req.mode === 'navigate'
      ? (await cache.match('./index.html')) || (await cache.match('./'))
      : undefined) || Response.error();
  }
}

async function cacheFirst(req, cache) {
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  const guardable = esAssetVersionado(new URL(req.url).pathname) ? sirveComoLibreria(res) : res && res.ok;
  if (guardable) cache.put(req, res.clone());
  return res;
}

// Share target (manifest.json): Android entrega aquí, por POST multipart, lo que se comparte
// con BookReader desde otra app. No hay página que lo reciba todavía, así que el fichero se
// deja en la caché INBOX y se redirige a la app, que lo recoge al arrancar (js/inbox.js).
async function recibirCompartido(event) {
  try {
    const form = await event.request.formData();
    const cache = await caches.open(INBOX);
    let i = 0;
    for (const f of form.getAll('file')) {
      if (!(f instanceof File)) continue;
      await cache.put(new Request(`./__inbox/${Date.now()}-${i++}`), new Response(f, {
        headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(f.name || 'fichero') },
      }));
    }
  } catch (e) {
    console.warn('share-target:', e);
  }
  return Response.redirect('./?inbox=1', 303);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  let url;
  try { url = new URL(req.url); } catch { return; }
  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share-target')) {
    event.respondWith(recibirCompartido(event));
    return;
  }
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.protocol.startsWith('http')) {
    return;
  }
  const p = url.pathname;
  const isAppCode = !isImmutableAsset(p) &&
    (req.mode === 'navigate' || p.endsWith('/') || /\.(?:html|js|css)$/.test(p));
  const nombreCache = esAssetVersionado(p) ? STATIC_CACHE : CACHE_NAME;
  event.respondWith(
    caches.open(nombreCache).then(cache => isAppCode ? networkFirst(req, cache) : cacheFirst(req, cache)),
  );
});
