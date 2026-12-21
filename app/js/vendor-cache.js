// vendor-cache.js — Guardar las librerías pesadas para cuando no haya red (TEC14).
//
// El service worker ya no las baja al instalarse: se guardan cuando este dispositivo las va a
// necesitar. Qué ficheros forman cada grupo lo sabe sw.js (LIBRERIAS); aquí solo se pide.
//
// ¿Por qué pedirlo, si el worker ya guarda lo que sirve? Porque en la PRIMERA visita la página
// puede cargar una librería antes de que el worker la controle, y porque un grupo son varios
// ficheros: haber pintado un diagrama de flujo no deja guardado el de secuencia.

const LIMITE = 60000;
const guardados = new Map();   // grupo → promesa con lo que faltó

async function pedir(grupo) {
  const limite = new Promise((ok) => setTimeout(() => ok(null), LIMITE));
  // `ready` no se resuelve nunca si el worker no llegó a registrarse: de ahí el límite.
  const reg = await Promise.race([navigator.serviceWorker.ready, limite]);
  if (!reg || !reg.active) return [grupo];
  const { port1, port2 } = new MessageChannel();
  const respuesta = new Promise((ok) => { port1.onmessage = (ev) => ok(ev.data); });
  reg.active.postMessage({ type: 'guardar-librerias', grupos: [grupo] }, [port2]);
  const r = await Promise.race([respuesta, limite]);
  port1.close();
  return r ? r.faltan : [grupo];
}

// Guarda los grupos que falten. Devuelve true si han quedado todos guardados. Nunca lanza: leer no
// puede depender de esto. Un grupo ya guardado no se vuelve a pedir en la sesión; uno que falló, sí.
export async function guardarLibrerias(...grupos) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  const faltan = await Promise.all(grupos.map((g) => {
    if (!guardados.has(g)) {
      guardados.set(g, pedir(g).catch(() => [g]).then((f) => { if (f.length) guardados.delete(g); return f; }));
    }
    return guardados.get(g);
  }));
  return faltan.every((f) => !f.length);
}

// El grupo que hace falta para leer un libro de este formato.
export const grupoDe = (formato) => (formato === 'pdf' ? 'pdf' : 'epub');
