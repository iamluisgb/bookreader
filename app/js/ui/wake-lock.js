// ui/wake-lock.js — La pantalla no se apaga mientras hay un libro abierto (TEC12).
//
// `hold()` al abrir el libro, `release()` al cerrarlo. El navegador suelta el bloqueo por su
// cuenta cada vez que la pestaña se oculta, así que al volver a verse hay que pedirlo otra vez.
// Todo es un extra silencioso: sin la API, o si el sistema lo deniega (batería baja), se lee
// igual y la pantalla se apaga cuando diga el dispositivo.

let wanted = false;      // ¿hay un libro abierto? Manda sobre lo que resuelva la petición
let lock = null;
let pending = false;     // petición en vuelo: nunca dos a la vez, o una se quedaría sin dueño
let again = false;       // alguien lo volvió a pedir mientras esa petición estaba en vuelo

const held = () => !!lock && !lock.released;

async function request() {
  if (!wanted || held() || document.visibilityState !== 'visible') return;
  if (!navigator.wakeLock) return;
  if (pending) { again = true; return; }
  pending = true;
  again = false;
  try {
    const got = await navigator.wakeLock.request('screen');
    if (wanted) lock = got;
    else got.release().catch(() => {});   // el libro se cerró con la petición en vuelo
  } catch { /* denegado: se volverá a intentar al volver a primer plano */ }
  pending = false;
  if (again) request();
}

export function hold() {
  wanted = true;
  request();
}

export function release() {
  wanted = false;
  if (held()) lock.release().catch(() => {});
  lock = null;
}

document.addEventListener('visibilitychange', request);
