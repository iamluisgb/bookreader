// «Añadir un dispositivo», lado del dispositivo NUEVO: el que abre `#pair2=<id>.<s>` (o el
// `#pair=` antiguo). Lo arranca app.js · recibirEmparejamiento().
//
// Lo que pasó el 14-dic en producción (logs del Worker y D1): el emparejamiento salió bien
// (claim 200, sync-token 200, ~350 GET en 6 minutos), pero el móvil cambió de wifi a datos a
// mitad de la primera descarga y el usuario vio «Emparejado, pero el primer sync falló», que se
// lee como «no ha funcionado». De ahí este panel:
//
//   1. Reclamar el código. Si no hay red, el código NO se ha gastado: se dice y se reintenta.
//      Si ya se usó o caducó, se dice qué hacer (y si este dispositivo ya estaba emparejado,
//      que no hace falta nada).
//   2. Con la clave guardada el emparejamiento ESTÁ hecho, y así se titula desde ese momento.
//      La primera descarga se pinta como progreso (el motor emite 'bookreader:sync-progress'),
//      con la opción de dejarla en segundo plano.
//   3. Si la descarga se corta, no es un fallo: sigue emparejado, lo bajado no se repite (cada
//      ficha deja su etag al aplicarse) y se reanuda sola al volver la red, con esperas
//      crecientes mientras tanto.
//
// Antes de gastar el código se mira si el enlace se abrió DENTRO de otra app (Google Lens, el
// navegador de la app de Google, WhatsApp…): cada navegador guarda sus datos aparte, y emparejar
// ahí deja BookReader conectado donde el usuario no lo va a usar.

import * as BRAuth from '../sync/bookreader-auth.js';
import * as License from '../license.js';
import * as SyncProvider from '../sync/provider.js';
import * as SyncEngine from '../sync/engine.js';
import { alertBox, confirmBox } from './dialog.js';
import { escapeHtml } from './escape.js';
import { t } from '../i18n.js';

// Esperas entre reintentos de la primera descarga (la última se repite). El evento `online`
// adelanta el siguiente: un cambio de wifi a datos a veces lo dispara y a veces no.
export const RETRY_WAITS_MS = [3000, 10000, 30000, 60000];

const RE_NET = /Failed to fetch|NetworkError|Load failed|network connection was lost|Tiempo de espera de red agotado|timeout|offline/i;

export function isNetworkError(e) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!e) return false;
  if (e.code === 'network' || e.code === 'timeout') return true;
  return RE_NET.test(String(e.message || e));
}

// Navegadores dentro de otra app (los que abre Google Lens o un enlace en WhatsApp/Instagram):
// guardan sus datos aparte del navegador de siempre. «; wv)» es la marca del WebView de Android.
export function inAppBrowser(ua = navigator.userAgent) {
  return /\bGSA\/|; wv\)|FBAN|FBAV|Instagram|Line\/|WhatsApp|Telegram|Snapchat|MicroMessenger/i.test(ua);
}

function isStandalone() {
  try {
    return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  } catch { return false; }
}

function isIos(ua = navigator.userAgent) {
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

// Aviso para quien empareja Safari en iPhone/iPad: la app de la pantalla de inicio tiene su
// propio almacén y no se entera. Allí se entra con la clave de recuperación.
function browserNote() {
  if (isStandalone() || !isIos()) return '';
  return t('Si usas BookReader desde su icono en la pantalla de inicio, esa app guarda sus datos aparte de Safari: ábrela, activa en Ajustes → Datos el sync de BookReader con tu misma licencia, responde «Sí, ya lo uso en otro» y escribe la clave de recuperación.');
}

function panel() {
  const overlay = document.createElement('div');
  overlay.className = 'dlg-overlay';
  overlay.innerHTML = `
    <div class="dlg-card pair-card pair-recv" role="dialog" aria-modal="true" aria-labelledby="pair-recv-title">
      <h2 class="dlg-title" id="pair-recv-title"></h2>
      <p class="pair-state" role="status"></p>
      <div class="pair-progress" hidden><div class="pair-progress-bar"><span></span></div><p class="pair-progress-text"></p></div>
      <p class="pair-note"></p>
      <div class="dlg-actions">
        <button type="button" class="dlg-btn pair-copy" hidden>${escapeHtml(t('Copiar enlace'))}</button>
        <button type="button" class="dlg-btn pair-here" hidden>${escapeHtml(t('Emparejar aquí'))}</button>
        <button type="button" class="dlg-btn pair-retry" hidden>${escapeHtml(t('Reintentar'))}</button>
        <button type="button" class="btn btn--primary dlg-btn pair-close">${escapeHtml(t('Cerrar'))}</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const $ = (sel) => overlay.querySelector(sel);
  const ui = {
    overlay,
    closed: false,
    onClose: null,
    set({ title, state = '', note = '', progress = null, buttons = [], closeText = t('Cerrar'), primary = 'close' }) {
      $('.dlg-title').textContent = title;
      $('.pair-state').textContent = state;
      $('.pair-note').textContent = note;
      const prog = $('.pair-progress');
      prog.hidden = !progress;
      if (progress) {
        const pct = progress.total ? Math.round((100 * progress.done) / progress.total) : 0;
        prog.querySelector('span').style.width = (progress.total ? pct : 0) + '%';
        prog.querySelector('.pair-progress-text').textContent = progress.text;
      }
      for (const b of ['copy', 'here', 'retry']) $('.pair-' + b).hidden = !buttons.includes(b);
      // La acción que se espera va en primario (en «otra app», copiar el enlace; si no, cerrar).
      for (const b of ['copy', 'here', 'retry', 'close']) $('.pair-' + b).classList.toggle('btn', b === primary);
      for (const b of ['copy', 'here', 'retry', 'close']) $('.pair-' + b).classList.toggle('btn--primary', b === primary);
      $('.pair-close').textContent = closeText;
    },
    // Un manejador por botón: cada paso pone el suyo y el anterior deja de valer.
    handlers: {},
    on(name, fn) { ui.handlers[name] = fn; },
    // Fuera del DOM mientras se enseña otro diálogo (la licencia): uno a la vez.
    hide(v) { if (v) overlay.remove(); else if (!ui.closed) document.body.appendChild(overlay); },
    close() {
      if (ui.closed) return;
      ui.closed = true;
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      ui.onClose?.();
    },
  };
  const onKey = (e) => { if (e.key === 'Escape' && overlay.isConnected) { e.preventDefault(); ui.close(); } };
  document.addEventListener('keydown', onKey, true);
  $('.pair-close').addEventListener('click', () => ui.close());
  for (const b of ['copy', 'here', 'retry']) $('.pair-' + b).addEventListener('click', () => ui.handlers[b]?.());
  $('.pair-close').focus();
  return ui;
}

// Espera a que el usuario pulse uno de los botones dados (o cierre: null).
function choose(ui, names) {
  return new Promise((resolve) => {
    const done = (v) => { ui.onClose = null; resolve(v); };
    ui.onClose = () => done(null);
    for (const n of names) ui.on(n, () => done(n));
  });
}

const title = () => t('Añadir este dispositivo');
const pairedTitle = () => t('Dispositivo emparejado');

// Paso 1-2: del enlace a la clave guardada. Devuelve true si este dispositivo quedó emparejado.
async function claimAndSave(ui, pair) {
  for (;;) {
    ui.set({ title: title(), state: t('Conectando con tu otro dispositivo…') });
    let got = pair;
    try {
      if (pair.relay) got = await BRAuth.claimPairCode(pair.relay.id, pair.relay.s);
    } catch (e) {
      if (e.code === 'gone') {
        const already = BRAuth.isConnected();
        ui.set({
          title: already ? t('Este dispositivo ya está emparejado') : t('Este código ya no vale'),
          state: already
            ? t('Este código ya se usó, pero este dispositivo ya está unido a tu sync: no hace falta hacer nada más.')
            : e.message,
        });
        return false;
      }
      if (e.code === 'broken') { ui.set({ title: t('Enlace incompleto'), state: brokenText() }); return false; }
      if (isNetworkError(e)) {
        ui.set({
          title: title(),
          state: t('No llega la conexión con el servidor del sync. El código no se ha gastado: comprueba la red y pulsa Reintentar (vale 10 minutos desde que se creó).'),
          buttons: ['retry'],
        });
        if ((await retryOrOnline(ui)) === null) return false;
        continue;
      }
      ui.set({ title: title(), state: t('No se pudo emparejar: {msg}', { msg: e.message }) });
      return false;
    }
    // Con el blob en la mano, lo que queda (licencia y clave) se reintenta sin volver a reclamar.
    pair = { raw: got.raw, license: got.license };
    for (;;) {
      try {
        // El sync va con la licencia del enlace: con otra, este dispositivo caería en otro espacio.
        if (pair.license && pair.license !== BRAuth.licenseKey()) {
          if (BRAuth.licenseKey()) {
            ui.hide(true);
            const ok = await confirmBox(t('Este dispositivo tiene otra licencia. Para unirlo a tu sync se usará la del otro dispositivo.'), { title: t('Sincronización'), okText: t('Usar esa licencia') });
            ui.hide(false);
            if (!ok) { ui.close(); return false; }
          }
          await License.activate(pair.license);
        }
        await BRAuth.useKey(pair.raw);
        return true;
      } catch (e) {
        if (isNetworkError(e)) {
          ui.set({
            title: title(),
            state: t('Ya tenemos el código, pero se ha ido la conexión antes de terminar. No cierres esta pantalla: se reintentará sola al volver la red.'),
            buttons: ['retry'],
          });
          if ((await retryOrOnline(ui)) === null) return false;
          ui.set({ title: title(), state: t('Conectando con tu otro dispositivo…') });
          continue;
        }
        ui.set({
          title: t('No se pudo emparejar'),
          state: ['wrong_key', 'empty', 'other_license', 'gone', 'broken'].includes(e.code)
            ? e.message
            : e.message === 'reconnect'
              ? t('Tu suscripción no está activa. El sync de BookReader queda en solo lectura.')
              : t('No se pudo emparejar: {msg}', { msg: e.message }),
        });
        return false;
      }
    }
  }
}

// Espera al botón Reintentar, a que vuelva la red, o a la siguiente espera. null si se cerró.
function retryOrOnline(ui, waitMs = 0) {
  return new Promise((resolve) => {
    let timer = null;
    const finish = (v) => {
      clearTimeout(timer);
      window.removeEventListener('online', onOnline);
      ui.onClose = null;
      resolve(v);
    };
    const onOnline = () => finish('online');
    window.addEventListener('online', onOnline);
    ui.onClose = () => finish(null);
    ui.on('retry', () => finish('retry'));
    if (waitMs) timer = setTimeout(() => finish('timer'), waitMs);
  });
}

function brokenText() {
  return t('El enlace está incompleto: puede que se cortara al copiarlo. En el otro dispositivo, abre Ajustes → Datos → Añadir un dispositivo y escanea el QR con este, o usa «Copiar enlace» y pégalo entero.');
}

// Paso 3: la primera descarga, como progreso. Sigue aunque se cierre el panel.
async function firstDownload(ui) {
  const note = browserNote();
  let progress = null;
  let state = 'running';
  let attempt = 0;
  let wake = null;
  let background = false;

  const paint = () => {
    if (ui.closed) return;
    if (state === 'running') {
      ui.set({
        title: pairedTitle(),
        state: t('Este dispositivo ya está unido a tu sync. Ahora se baja tu biblioteca: puede tardar unos minutos si tienes muchos libros, y no hace falta esperar aquí.'),
        progress: {
          done: progress?.done || 0,
          total: progress?.total || 0,
          text: progress ? t('Libros con notas y progreso: {done} de {total}', progress) : t('Preparando la descarga…'),
        },
        note,
        closeText: t('Seguir en segundo plano'),
      });
    } else if (state === 'paused') {
      ui.set({
        title: pairedTitle(),
        state: t('La descarga se ha cortado (¿cambió la conexión, de wifi a datos?). Sigues emparejado: se reanudará sola en cuanto haya red, y lo ya bajado no se pierde.'),
        progress: progress ? { ...progress, text: t('Libros con notas y progreso: {done} de {total}', progress) } : null,
        note,
        buttons: ['retry'],
      });
    } else if (state === 'done') {
      ui.set({
        title: pairedTitle(),
        state: t('Listo: tu biblioteca, notas y progreso ya están en este dispositivo. Cada libro se descarga al abrirlo.'),
        note,
      });
    }
  };

  const onProgress = (e) => { progress = e.detail; if (state === 'running') paint(); };
  const onStatus = (e) => { if (e.detail === 'ok' && state === 'paused') finish(); };
  const onOnline = () => wake?.('online');
  window.addEventListener('bookreader:sync-progress', onProgress);
  window.addEventListener('bookreader:sync-status', onStatus);
  window.addEventListener('online', onOnline);
  ui.onClose = () => { background = true; };
  ui.on('retry', () => wake?.('retry'));

  const cleanup = () => {
    window.removeEventListener('bookreader:sync-progress', onProgress);
    window.removeEventListener('bookreader:sync-status', onStatus);
    window.removeEventListener('online', onOnline);
  };
  const finish = () => {
    if (state === 'done') return;
    state = 'done';
    cleanup();
    wake?.('done');
    // Al terminar, el panel se quita de en medio (la biblioteca ya está detrás) y lo dice un
    // aviso. Solo se queda abierto si hay algo que leer: el aviso de Safari en iPhone/iPad.
    if (note && !background && !ui.closed) { paint(); return; }
    ui.close();
    import('../ai/toast.js').then(({ toast }) => toast({ message: t('Listo: tu biblioteca, notas y progreso ya están en este dispositivo. Cada libro se descarga al abrirlo.') })).catch(() => {});
  };

  paint();
  const { activate } = await import('../sync/switch.js');
  let r = await activate('bookreader');
  for (;;) {
    if (state === 'done') return;
    if (r !== 'error') { finish(); return; }
    // 'reconnect' es la suscripción (solo lectura o caducada), no la red: reintentar no sirve.
    if (SyncEngine.getStatus() === 'reconnect') {
      cleanup();
      state = 'stopped';
      if (!ui.closed) ui.set({ title: pairedTitle(), state: t('Tu suscripción no está activa. El sync de BookReader queda en solo lectura.') });
      return;
    }
    state = 'paused';
    paint();
    const wait = RETRY_WAITS_MS[Math.min(attempt, RETRY_WAITS_MS.length - 1)];
    attempt++;
    const why = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve('timer'), wait);
      wake = (v) => { clearTimeout(timer); wake = null; resolve(v); };
    });
    if (why === 'done' || state === 'done') return;
    state = 'running';
    paint();
    r = await SyncEngine.syncNow();
  }
}

// Entrada desde app.js. `pair` es lo que devuelve BRAuth.consumePairLink().
export async function receivePairing(pair) {
  if (pair.broken) {
    await alertBox(brokenText(), { title: t('Sincronización') });
    return;
  }
  const ui = panel();

  // Abierto dentro de otra app: antes de gastar el código, ofrecer llevárselo al navegador.
  if (pair.relay && inAppBrowser() && !isStandalone()) {
    const link = location.origin + location.pathname + '#pair2=' + pair.relay.text;
    for (;;) {
      ui.set({
        title: t('Ábrelo en tu navegador'),
        state: t('Este enlace se ha abierto dentro de otra app (por ejemplo, Google Lens). Cada navegador guarda sus datos aparte: si lo emparejas aquí, BookReader solo quedará conectado dentro de esta app.'),
        note: t('Copia el enlace y ábrelo en el navegador donde usas BookReader (Chrome, Safari…). El código aún no se ha gastado.'),
        buttons: ['copy', 'here'],
        primary: 'copy',
      });
      const pick = await choose(ui, ['copy', 'here']);
      if (pick === null) return;
      if (pick === 'here') break;
      try {
        await navigator.clipboard.writeText(link);
        ui.set({ title: t('Enlace copiado'), state: t('Ahora pégalo en la barra de direcciones del navegador donde usas BookReader. Vale 10 minutos desde que se creó.') });
      } catch {
        ui.set({ title: t('Copia este enlace'), state: link });
      }
      return;
    }
  }

  if (!(await claimAndSave(ui, pair))) return;
  if (ui.closed) return;

  const DriveAuth = await import('../sync/drive-auth.js');
  if (SyncProvider.activeId() === 'drive' && DriveAuth.isConnected()) {
    ui.set({
      title: pairedTitle(),
      state: t('Clave guardada. Este dispositivo sincroniza con Google Drive: para pasarlo al sync de BookReader, ve a Ajustes → Datos.'),
    });
    return;
  }
  await firstDownload(ui);
}
