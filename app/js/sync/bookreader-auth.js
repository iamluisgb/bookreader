// MON4 F2 · Identidad y clave del sync de BookReader (ADR-056 §3-4).
//
// Dos cosas distintas, y a propósito separadas:
//   - QUIÉN eres: tu licencia. El Worker la valida contra Polar y da un token `br-sync-…` de
//     24 h. Aquí se guarda el token (secreto, fuera del backup y del sync) y se renueva solo.
//   - QUÉ puede leerse: la clave del sync (32 bytes aleatorios), que el servidor no ve nunca.
//     Nace en el primer dispositivo; los demás la reciben por «Añadir un dispositivo» (enlace o
//     QR `#pair2=…`, de un solo uso y 10 minutos) o tecleando la clave de recuperación. Los
//     enlaces `#pair=…` antiguos (permanentes) se siguen aceptando, pero ya no se generan.
//
// Para saber si una clave es la buena sin descifrar datos de verdad, el primer dispositivo
// deja un fichero de control (`keycheck`) cifrado con ella. Un dispositivo que se empareja lo
// descifra antes de guardar la clave: con una clave equivocada no llega a escribir nada.

import { t } from '../i18n.js';
import * as Storage from '../storage.js';
import * as License from '../license.js';
import { fetchWithTimeout } from './net.js';
import * as C from './sync-crypto.js';

// Exportado para la sonda de alcanzabilidad del diagnóstico y para los tests.
export const WORKER_URL = 'https://bookreader-sync.luisgonzalezb93.workers.dev';

// El Worker está desplegado EN PRUEBA: sin Polar real solo entran las licencias de su secret
// TEST_LICENSES (MON4). Mientras tanto la opción no se enseña en Ajustes: para el resto sería un
// botón que falla. Para probarla, visitar la app con `?sync-preview=1` (`=0` la quita), o en la
// consola: localStorage.setItem('bookreader_sync_preview', 'true'). Al lanzar, LAUNCHED = true.
const LAUNCHED = false;

try {
  const q = new URLSearchParams(location.search).get('sync-preview');
  if (q === '1') Storage.set('sync_preview', true);
  if (q === '0') Storage.remove('sync_preview');
} catch { /* sin localStorage: simplemente sin vista previa */ }

// Con Plus activo se enseña siempre: es lo que se paga, y esconderlo dejaba a un navegador con
// la licencia puesta sin forma de encontrar el sync (caso del PC de la oficina, 2026-11-25:
// «Sin sync» y «Google Drive», nada más). Mientras el Worker solo acepte TEST_LICENSES, una key
// fuera de la lista recibe el aviso «aún no está disponible» al activar, no un botón mudo.
export function available() {
  return LAUNCHED || Storage.get('sync_preview', false) === true || License.isPlus();
}

const KEY_KEY = 'sync_key';        // secreto: excluido del backup y del sync (SECRET_KEYS)
const TOKEN_KEY = 'sync_token';    // secreto: { token, expiresAt, readOnly, files, purgeAt }
const KEYCHECK_PATH = 'bookreader/keycheck';
const KEYCHECK_TEXT = 'bookreader-sync-keycheck-v1';

let keysCache = null;   // { raw: string, keys }

// ---- Estado ---------------------------------------------------------------------------------

export function licenseKey() {
  const s = License.getState();
  return (s && s.key && !s.revoked) ? s.key : '';
}

export function hasKey() {
  return !!Storage.get(KEY_KEY);
}

// Conectado = hay licencia y clave en este dispositivo. Que la suscripción siga activa lo dice
// el servidor al pedir el token (y si no, el sync queda en solo lectura con el motivo).
export function isConnected() {
  return hasKey() && !!licenseKey();
}

function tokenInfo() {
  return Storage.get(TOKEN_KEY, null);
}

// Ficheros de libro: los decide el servidor (FILES_ENABLED, ADR-056 opción A/B) y no se suben
// en solo lectura. Sin token todavía, no: el primer ciclo lo traerá.
export function filesAllowed() {
  const s = tokenInfo();
  return !!(s && s.files && !s.readOnly);
}

export function readOnlyInfo() {
  const s = tokenInfo();
  return s && s.readOnly ? { purgeAt: s.purgeAt || null } : null;
}

export async function keys() {
  const raw = Storage.get(KEY_KEY);
  if (!raw) throw new Error('reconnect');
  if (keysCache && keysCache.raw === raw) return keysCache.keys;
  const k = await C.importKeys(C.fromB64url(raw));
  keysCache = { raw, keys: k };
  return k;
}

function setKey(raw) {
  Storage.set(KEY_KEY, C.b64url(raw));
  keysCache = null;
}

// Olvida la clave y el token en ESTE dispositivo. Lo sincronizado sigue en el servidor y en
// los otros dispositivos.
export function disconnect() {
  Storage.remove(KEY_KEY);
  Storage.remove(TOKEN_KEY);
  keysCache = null;
}

// ---- Token ----------------------------------------------------------------------------------

function authError(code) {
  // 'reconnect' es lo que el motor entiende como «el sync necesita que hagas algo»: el badge y
  // Ajustes dicen el motivo (Provider.text('reconnect')).
  const e = new Error('reconnect');
  e.code = code;
  return e;
}

// Un token de solo lectura se vuelve a pedir cada READ_ONLY_RECHECK_MS aunque no haya
// caducado: quien renueva la suscripción no debe esperar a que venza el de 24 h para volver a
// escribir.
const READ_ONLY_RECHECK_MS = 15 * 60 * 1000;

export async function getToken(force = false) {
  const s = tokenInfo();
  const stale = s && s.readOnly && Date.now() - (s.checkedAt || 0) > READ_ONLY_RECHECK_MS;
  if (!force && !stale && s && s.token && s.expiresAt - 60000 > Date.now()) return s.token;
  const license = licenseKey();
  if (!license) throw authError('no_license');
  const res = await fetchWithTimeout(WORKER_URL + '/v1/sync-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ license }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403) {
    Storage.remove(TOKEN_KEY);
    throw authError(data.error || 'forbidden');
  }
  if (!res.ok) {
    const e = new Error(data.error === 'not_configured'
      ? t('El sync de BookReader aún no está disponible.')
      : t('El servidor del sync no responde ({status}).', { status: res.status }));
    e.code = res.status;
    throw e;
  }
  Storage.set(TOKEN_KEY, {
    token: data.token, expiresAt: data.expiresAt, readOnly: !!data.readOnly,
    files: !!data.files, bookText: !!data.bookText, purgeAt: data.purgeAt || null, checkedAt: Date.now(),
  });
  return data.token;
}

// ¿Subir el texto de los libros al sync? Solo si algún agente puede leerlo (un token con permiso
// 'text'). Lo dice el servidor: al dar el token y en el listado de cada sync. Ver book-text.js.
export function bookTextWanted() {
  const s = tokenInfo();
  return !!(s && s.bookText);
}

// Lo que se acaba de saber: por el servidor, o porque este equipo ha creado el agente.
export function noteBookText(wanted) {
  const s = tokenInfo();
  if (s && !!s.bookText !== wanted) Storage.set(TOKEN_KEY, { ...s, bookText: wanted });
}

// Se ha creado o retirado un agente aquí: la cola del texto lo mira ya, sin esperar al sync.
function agentsChanged() {
  window.dispatchEvent(new CustomEvent('bookreader:agents-changed'));
}

// Petición al Worker con el token; un 401 (token caducado o purgado) se renueva una vez.
//
// Un 429 (límite de escrituras por minuto) se espera y se reintenta: la primera subida de una
// biblioteca grande, o una migración, son ráfagas legítimas de cientos de ficheros, y fallar
// el ciclo entero por eso sería peor que tardar un poco más. El cuerpo es un Blob, así que se
// puede reenviar tal cual.
const RATE_WAITS_MS = [1000, 3000, 8000, 15000, 30000];

export async function api(path, options = {}, { timeoutMs, retry = true } = {}) {
  for (let attempt = 0; ; attempt++) {
    const token = await getToken();
    const res = await fetchWithTimeout(WORKER_URL + path, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: 'Bearer ' + token },
    }, timeoutMs);
    if (res.status === 401 && retry) {
      await getToken(true);
      return api(path, options, { timeoutMs, retry: false });
    }
    if (res.status === 429 && attempt < RATE_WAITS_MS.length) {
      await new Promise(r => setTimeout(r, RATE_WAITS_MS[attempt] * (0.75 + Math.random() * 0.5)));
      continue;
    }
    return res;
  }
}

export async function apiError(res) {
  let body = {};
  try { body = await res.json(); } catch { /* sin cuerpo JSON */ }
  if (res.status === 403 && body.error === 'read_only') {
    const s = tokenInfo();
    if (s) Storage.set(TOKEN_KEY, { ...s, readOnly: true });
    return authError('read_only');
  }
  const e = new Error(body.error === 'quota'
    ? t('Has llegado al tope de espacio del sync de BookReader.')
    : body.error === 'capacity'
      ? t('El sync de BookReader está al límite ahora mismo. Se reintentará más tarde.')
      : t('Sync de BookReader: error {status}.', { status: res.status }));
  e.code = res.status;
  e.reason = body.error || '';
  return e;
}

export async function status() {
  const res = await api('/v1/status');
  if (!res.ok) throw await apiError(res);
  return res.json();
}

// ---- Fichero de control de la clave ---------------------------------------------------------

async function writeKeycheck(k) {
  const pid = await C.pathId(k, KEYCHECK_PATH);
  const body = await C.encrypt(k, pid, KEYCHECK_TEXT);
  const res = await api('/v1/o/' + pid, {
    method: 'PUT',
    headers: { 'X-Name': await C.encryptName(k, KEYCHECK_PATH), 'X-Kind': 'data' },
    body,
  });
  if (!res.ok) throw await apiError(res);
}

// La prueba de que se tiene la clave: la ruta del fichero de control, que sale de ella. La piden
// el borrado del sync (DELETE /v1/all) y su cancelación.
async function keyProof(k) {
  return C.pathId(k, KEYCHECK_PATH);
}

// ¿Esta clave abre lo que hay en el servidor? null si el servidor está vacío (no hay sync
// todavía), true/false si no.
//
// Ojo: la ruta del fichero de control sale de la PROPIA clave, así que una clave ajena lo
// busca en otra ruta y recibe un 404. Ese 404 solo significa «no hay nada» si de verdad no hay
// objetos; si los hay, son de otra clave y esta no los abre.
async function keyOpens(k) {
  const pid = await C.pathId(k, KEYCHECK_PATH);
  const res = await api('/v1/o/' + pid);
  if (res.status === 404) return (await status()).objects > 0 ? false : null;
  if (!res.ok) throw await apiError(res);
  try {
    return (await C.decryptText(k, pid, await res.blob())) === KEYCHECK_TEXT;
  } catch {
    return false;
  }
}

// ---- Activar, emparejar, recuperar ----------------------------------------------------------

// Primer paso al elegir «Sync de BookReader». Devuelve:
//   { state: 'ready' }          — ya había clave aquí y abre lo que hay, o (con firstDevice) se
//                                 empezó un sync nuevo;
//   { state: 'needs-key' }      — el servidor ya tiene datos: hay que emparejar o recuperar;
//   { state: 'first-device?' }  — con ESTA licencia no hay nada sincronizado. Nunca se crea un
//                                 sync vacío en silencio: puede que el usuario ya lo use en otro
//                                 dispositivo con OTRA licencia (el servidor no puede saberlo).
//                                 La UI pregunta y, si es el primero, vuelve con firstDevice.
// Un dispositivo que ya tenía clave y encuentra el espacio vacío (le cambiaron la licencia) pasa
// por la misma pregunta en vez de reescribir el fichero de control.
export async function enable({ firstDevice = false } = {}) {
  if (!licenseKey()) throw authError('no_license');
  await getToken(true);
  if (hasKey()) {
    const ok = await keyOpens(await keys());
    if (ok === false) return { state: 'needs-key' };
    if (ok === null) {
      if (!firstDevice) return { state: 'first-device?' };
      await writeKeycheck(await keys());
    }
    return { state: 'ready' };
  }
  const st = await status();
  if (st.objects > 0) return { state: 'needs-key' };
  if (!firstDevice) return { state: 'first-device?' };
  const raw = C.generateKey();
  const k = await C.importKeys(raw);
  await writeKeycheck(k);
  setKey(raw);
  return { state: 'ready', created: true };
}

// Usa una clave que llega de fuera (enlace o clave de recuperación). Comprueba que abre lo que
// hay ANTES de guardarla: si no, lanza y no toca nada.
//   - 'wrong_key': hay datos y esta clave no los abre.
//   - 'other_license': con ESTA licencia no hay nada, y la clave es de un sync abierto con OTRA
//     licencia (lo dice /v1/key-owner). Si se aceptara, este dispositivo quedaría «emparejado»
//     con un espacio vacío, sin cruzarse nunca con el otro.
//   - 'empty': con esta licencia no hay nada y la clave no es de ningún sync.
export async function useKey(raw) {
  const k = await C.importKeys(raw);
  const ok = await keyOpens(k);
  if (ok === false) throw Object.assign(new Error(t('Esa clave no es la de tu sync. Compruébala o usa el enlace de otro dispositivo.')), { code: 'wrong_key' });
  if (ok === null) {
    if (await keyIsElsewhere(k)) {
      throw Object.assign(new Error(t('Esta clave es de un sync abierto con otra licencia. Pon aquí la misma licencia que en tus otros dispositivos (Ajustes → Licencia) y vuelve a probar.')), { code: 'other_license' });
    }
    throw Object.assign(new Error(t('Esa clave no abre ningún sync. Revisa que esté entera y sea la última que guardaste.')), { code: 'empty' });
  }
  setKey(raw);
}

// F3 · ¿El fichero de control de esta clave vive en el espacio de otra licencia? Solo contesta
// sí/no, y solo a quien ya tiene la clave. Si el servidor no lo sabe (Worker viejo, sin red),
// se responde «no» y queda el aviso genérico.
async function keyIsElsewhere(k) {
  try {
    const res = await api('/v1/key-owner', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid: await keyProof(k) }),
    });
    return res.ok && (await res.json()).elsewhere === true;
  } catch {
    return false;
  }
}

export async function useRecoveryCode(code) {
  let raw;
  try { raw = await C.parseRecoveryCode(code); }
  catch { throw Object.assign(new Error(t('La clave de recuperación no está completa o tiene un error. Revísala.')), { code: 'typo' }); }
  await useKey(raw);
}

// Empezar de cero: borra TODO lo del servidor y crea una clave nueva. Para quien perdió la
// clave en todos sus dispositivos (lo de antes no se puede leer: es el precio de que nosotros
// tampoco podamos).
//
// El servidor solo borra al momento si se prueba la clave (o si no hay nada): con la licencia
// sola no se puede vaciar el sync de nadie. Quien perdió la clave no puede probarla, así que su
// borrado se APUNTA (7 días) y cualquier dispositivo que aún la tenga puede cancelarlo. Devuelve
//   { state: 'ready', ... }       — borrado y sync nuevo creado;
//   { state: 'scheduled', wipeAt } — borrado apuntado: el sync se vaciará en esa fecha.
export async function startOver() {
  const body = {};
  if (hasKey()) body.pid = await keyProof(await keys());
  else body.schedule = true;
  const res = await api('/v1/all', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await apiError(res);
  const r = await res.json().catch(() => ({ wiped: true }));
  if (r.wiped === false) return { state: 'scheduled', wipeAt: r.wipeAt };
  Storage.remove(KEY_KEY);
  keysCache = null;
  return enable({ firstDevice: true });
}

// Cancelar un «empezar de cero» apuntado sin la clave (otro dispositivo lo pidió; este la tiene).
export async function cancelWipe() {
  const res = await api('/v1/all/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pid: await keyProof(await keys()) }),
  });
  if (!res.ok) throw await apiError(res);
}

export async function recoveryCode() {
  const raw = Storage.get(KEY_KEY);
  if (!raw) return '';
  return C.recoveryCode(C.fromB64url(raw));
}

// ---- Añadir un dispositivo (`#pair2=`, relevo de un solo uso) --------------------------------
//
// El origen cifra {clave, licencia} con un secreto `s` de 16 bytes y sube el cifrado al Worker
// (POST /v1/pair), que lo guarda 10 minutos. El enlace es `#pair2=<id>.<s>`: `s` va en el
// fragmento, que el navegador no manda a ningún servidor, así que el Worker guarda bytes que no
// puede abrir. El nuevo dispositivo lo reclama una vez (y el Worker lo borra); el origen ve
// «Emparejado: {dispositivo}» consultando el estado.

const PAIR_INFO = 'bookreader-pair/v2';

async function pairCipherKey(s) {
  const base = await crypto.subtle.importKey('raw', s, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode(PAIR_INFO) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

export async function createPairCode(base = location.origin + location.pathname) {
  const raw = Storage.get(KEY_KEY);
  if (!raw || !licenseKey()) throw authError('no_license');
  const s = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify({ v: 2, key: raw, license: licenseKey() }));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(PAIR_INFO) }, await pairCipherKey(s), plain));
  const sealed = new Uint8Array(iv.length + ct.length);
  sealed.set(iv);
  sealed.set(ct, iv.length);
  const res = await api('/v1/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blob: C.b64url(sealed) }),
  });
  if (!res.ok) throw await apiError(res);
  const { id, expiresAt } = await res.json();
  return { id, expiresAt, link: `${base}#pair2=${id}.${C.b64url(s)}` };
}

// { state: 'pending' | 'claimed' | 'expired', device, expiresAt }
export async function pairStatus(id) {
  const res = await api('/v1/pair/' + encodeURIComponent(id));
  if (res.status === 404) return { state: 'expired' };
  if (!res.ok) throw await apiError(res);
  return res.json();
}

export async function cancelPairCode(id) {
  try { await api('/v1/pair/' + encodeURIComponent(id), { method: 'DELETE' }); } catch { /* caduca solo */ }
}

// En el dispositivo nuevo: reclama el relevo (sin token: no hay licencia todavía) y lo abre.
// Devuelve { raw, license }. Lanza con code 'gone' si ya se usó o caducó.
export async function claimPairCode(id, s) {
  let res;
  try {
    res = await fetchWithTimeout(WORKER_URL + '/v1/pair/' + encodeURIComponent(id) + '/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device: License.deviceLabel() }),
    });
  } catch (e) {
    // Sin red (o red que cambia, wifi↔datos): el código NO se ha gastado, se puede reintentar.
    throw Object.assign(new Error(e.message || 'network'), { code: 'network' });
  }
  if (res.status === 410) throw Object.assign(new Error(t('Este código ya se usó o ha caducado. Cada código vale para un solo dispositivo durante 10 minutos, y deja de valer si se cierra su ventana en el otro dispositivo. Allí, ve a Ajustes → Datos → Añadir un dispositivo, crea uno nuevo y escanéalo con este.')), { code: 'gone' });
  if (!res.ok) throw Object.assign(new Error(t('El servidor del sync no responde ({status}).', { status: res.status })), { code: res.status >= 500 || res.status === 429 ? 'network' : res.status });
  const { blob } = await res.json();
  try {
    const b = C.fromB64url(blob);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: new TextEncoder().encode(PAIR_INFO) }, await pairCipherKey(s), b.subarray(12));
    const p = JSON.parse(new TextDecoder().decode(pt));
    const raw = C.fromB64url(p.key);
    if (p.v !== 2 || raw.length !== 32) throw new Error('formato');
    return { raw, license: typeof p.license === 'string' ? p.license : '' };
  } catch {
    throw Object.assign(new Error(t('El enlace está incompleto: puede que se cortara al copiarlo. Vuelve a copiarlo desde el otro dispositivo.')), { code: 'broken' });
  }
}

// Saca el emparejamiento del hash (y lo BORRA de la URL antes de usarlo, como la demo).
//   `#pair2=<id>.<s>` → { relay: { id, s } }     (el de «Añadir un dispositivo»)
//   `#pair=<clave>.<licencia>` → { raw, license } (enlaces permanentes antiguos: se siguen
//                                                  aceptando, la app ya no los genera)
export function consumePairLink() {
  const p = new URLSearchParams(location.hash.replace(/^#/, ''));
  const v2 = (p.get('pair2') || '').trim();
  const v = (p.get('pair') || '').trim();
  if (!v && !v2) return null;
  p.delete('pair');
  p.delete('pair2');
  const rest = p.toString();
  history.replaceState({}, '', location.pathname + location.search + (rest ? '#' + rest : ''));
  if (v2) {
    const [id, sB64] = v2.split('.');
    try {
      const s = C.fromB64url(sB64 || '');
      if (!/^[A-Za-z0-9_-]{22}$/.test(id || '') || s.length !== 16) return { broken: true };
      return { relay: { id, s, text: v2 } };
    } catch {
      return { broken: true };
    }
  }
  const [rawB64, licB64] = v.split('.');
  try {
    const raw = C.fromB64url(rawB64);
    if (raw.length !== 32) return { broken: true };
    return { raw, license: licB64 ? new TextDecoder().decode(C.fromB64url(licB64)) : '' };
  } catch {
    return { broken: true };
  }
}

// ---- Agentes (MCP remoto) ------------------------------------------------------------------
//
// Un token deja a un agente (Claude Code, Hermes…) leer la biblioteca por MCP en MCP_URL. Para
// eso el servidor necesita la clave del sync: se la manda AQUÍ, una vez, y la guarda cifrada con
// el propio token (workers/sync/src/mcp.js). El token se enseña una sola vez.

export const MCP_URL = WORKER_URL + '/mcp';

export async function mcpTokens() {
  const res = await api('/v1/mcp-tokens');
  if (!res.ok) throw await apiError(res);
  return (await res.json()).tokens;
}

// `scopes`: además de leer ('read', siempre), 'write' (tarjetas, mazos y artefactos) y 'text'
// (el texto de los libros). Solo los que el usuario marque.
export async function createMcpToken(name, { days = 90, scopes = [] } = {}) {
  const res = await api('/v1/mcp-tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, days, scopes, key: Storage.get(KEY_KEY), license: licenseKey() }),
  });
  if (res.ok && scopes.includes('text')) {
    noteBookText(true);
    agentsChanged();
  }
  if (!res.ok) {
    const e = await apiError(res);
    if (e.reason === 'too_many') e.message = t('Ya tienes 20 agentes conectados. Revoca alguno para crear otro.');
    throw e;
  }
  return res.json();
}

// ---- Conectar un agente por OAuth (`#mcp-connect=<id>`) ------------------------------------
// ChatGPT, claude.ai y otros clientes MCP con navegador piden permiso por OAuth
// (workers/sync/src/oauth.js): el Worker manda al usuario aquí con el id de la petición. La app
// enseña quién pide acceso y qué podrá hacer, y al aprobar manda la clave del sync y la licencia
// (como al crear un token a mano). El id sale de la URL antes de usarlo.
export function consumeConnectLink() {
  const p = new URLSearchParams(location.hash.replace(/^#/, ''));
  const id = (p.get('mcp-connect') || '').trim();
  if (!p.has('mcp-connect')) return null;
  p.delete('mcp-connect');
  const rest = p.toString();
  history.replaceState({}, '', location.pathname + location.search + (rest ? '#' + rest : ''));
  return /^[A-Za-z0-9_-]{22}$/.test(id) ? id : '';
}

export async function oauthRequest(id) {
  const res = await api('/v1/oauth/requests/' + encodeURIComponent(id));
  if (!res.ok) throw await apiError(res);
  return res.json();
}

export async function answerOauthRequest(id, { approve, scopes = [] }) {
  const res = await api('/v1/oauth/requests/' + encodeURIComponent(id), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(approve ? { approve: true, scopes, key: Storage.get(KEY_KEY), license: licenseKey() } : { approve: false }),
  });
  if (!res.ok) throw await apiError(res);
  const out = await res.json();
  if (approve && scopes.includes('text')) {
    noteBookText(true);
    agentsChanged();
  }
  return out;
}

// Los últimos cambios de agentes en la biblioteca (para «Deshacer»: sync/agent-undo.js).
export async function mcpChanges() {
  const res = await api('/v1/mcp-changes');
  if (!res.ok) throw await apiError(res);
  return (await res.json()).changes;
}

export async function revokeMcpToken(id) {
  const res = await api('/v1/mcp-tokens/' + encodeURIComponent(id), { method: 'DELETE' });
  if (!res.ok) throw await apiError(res);
  agentsChanged();
}
