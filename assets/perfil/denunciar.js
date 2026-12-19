/* global document, location, fetch, URLSearchParams */
// Denunciar un perfil público (MON7): el botón del pie y su diálogo. Manda motivo y texto a
// `POST /@<handle>/report` (workers/sync/src/reports.js), en el mismo origen. Va aparte de
// estanteria.js para que funcione aunque la estantería no cargue, que es cuando algo va mal.

const STR = {
  en: {},   // el inglés es el del HTML de la plantilla
  es: {
    title: 'Denunciar este perfil', intro: 'Lo leerá una persona. A quien publica el perfil no se le avisa.',
    reason: '¿Qué pasa?', choose: 'Elige un motivo', offensive: 'Es ofensivo o incita al odio',
    impersonation: 'Se hace pasar por otra persona', personal: 'Enseña datos personales de alguien',
    copyright: 'Infringe derechos de autor', spam: 'Spam o enlaces engañosos', other: 'Otra cosa',
    text: 'Detalles (opcional)', send: 'Enviar denuncia',
  },
};
const MSG = {
  en: {
    cancel: 'Cancel', close: 'Close', sending: 'Sending…', sent: 'Report received. Thank you: we’ll review it.',
    rate_limited: 'Too many reports for now. Try again later or write to hola@raiatech.com.',
    not_found: 'This profile is no longer published.',
    fail: 'The report could not be sent. Try again or write to hola@raiatech.com.',
  },
  es: {
    cancel: 'Cancelar', close: 'Cerrar', sending: 'Enviando…', sent: 'Denuncia recibida. Gracias: la revisaremos.',
    rate_limited: 'Son demasiadas denuncias por ahora. Vuelve a probar más tarde o escribe a hola@raiatech.com.',
    not_found: 'Este perfil ya no está publicado.',
    fail: 'No se ha podido enviar la denuncia. Vuelve a probar o escribe a hola@raiatech.com.',
  },
};
const $ = (id) => document.getElementById(id);
const lang = document.documentElement.lang === 'es' ? 'es' : 'en';
const M = MSG[lang];
const handle = (location.pathname.match(/^\/(?:@|%40)([^/]+)/) || [])[1];
const q = new URLSearchParams(location.search);
const dialog = $('pf-report'), form = $('pf-report-form'), open = $('pf-report-open');
const status = $('pf-report-status'), send = $('pf-report-send'), close = $('pf-report-close');

function say(text, error = false) { status.textContent = text; status.classList.toggle('is-error', error); }

async function submit(e) {
  e.preventDefault();
  if (send.disabled) return;
  send.disabled = true; say(M.sending);
  let error = 'fail';
  try {
    const res = await fetch(`/@${handle}/report`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: $('pf-report-reason').value, text: $('pf-report-text').value }),
    });
    const body = await res.json().catch(() => ({}));
    // `ok` en el cuerpo, no solo el 200: una ruta que no es la del Worker también contesta 200.
    error = res.ok && body.ok === true ? '' : M[body.error] ? body.error : 'fail';
  } catch { /* sin red: 'fail' */ }
  send.disabled = false;
  if (error) { say(M[error], true); return; }
  form.reset(); dialog.classList.add('is-sent');
  say(M.sent); close.textContent = M.close; close.focus();
}

// Ni incrustada en otra web (?embed=1) ni en la vista previa de lo que aún no se ha publicado.
if (handle && dialog?.showModal && q.get('embed') !== '1' && q.get('draft') !== '1') {
  document.querySelectorAll('[data-r]').forEach((el) => { const s = STR[lang][el.dataset.r]; if (s) el.textContent = s; });
  if (STR[lang].title) open.textContent = STR[lang].title;
  open.hidden = false;
  open.addEventListener('click', () => {
    dialog.classList.remove('is-sent'); say(''); close.textContent = M.cancel;
    dialog.showModal();
  });
  close.addEventListener('click', () => dialog.close());
  form.addEventListener('submit', submit);
}
