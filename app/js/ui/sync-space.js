// BR-55 · El espacio del sync de BookReader en Ajustes → Datos: dos barras (libros; notas y
// estudio), los avisos al 80 % y al llenarse, y los libros que más ocupan.
//
// Los topes vienen SIEMPRE de `GET /v1/status` (`quota`): aquí no hay ninguno escrito. Cada tope es
// independiente (workers/sync · reserve): los ficheros de libro gastan el suyo, y los datos otro,
// que comparten con sus versiones anteriores.
//
// Qué pasa de verdad al llenarse, que es lo que dicen los avisos:
//   - Libros: el fichero no se sube (sync/blobs.js) y el libro queda en este dispositivo. Los datos
//     siguen. Al borrar un libro, su fichero se va y la misma pasada sube los pendientes.
//   - Datos: el ciclo baja lo de los demás y falla al subir lo de aquí (sync/engine.js). Borrar
//     notas no hace sitio: para quitarlas hay que escribir el fichero nuevo, que no cabe, y el viejo
//     se guarda como versión. Sí lo hacen las versiones al caducar y el texto para agentes de un
//     libro que se borra.
//
// Una escritura que no cabe se rechaza aunque quede algún hueco, así que «lleno» es también «lo
// último que se intentó no cupo» (`refused`) con la barra ya por encima del 80 %. Por debajo no: ese
// rechazo puede ser de antes de que otro dispositivo hiciera sitio.

import { t, getLang } from '../i18n.js';
import { icon } from './icons.js';
import { escapeHtml } from './escape.js';

export const LOW_AT = 0.8;
const MB = 1024 * 1024;

// «312,4 MB», «1,5 GB»: con la coma o el punto del idioma y sin decimales que no dicen nada.
export function formatSize(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  const num = (v, digits) => new Intl.NumberFormat(getLang(), { maximumFractionDigits: digits }).format(v);
  if (n > 0 && n < MB / 10) return '< ' + num(0.1, 1) + ' MB';
  const mb = n / MB;
  if (mb < 1023.5) return num(mb, mb < 100 ? 1 : 0) + ' MB';
  return num(mb / 1024, mb < 10240 ? 2 : 1) + ' GB';
}

// Un tope, listo para pintar. `level`: 'ok' | 'low' (desde el 80 %) | 'full'.
export function spaceOf(used, quota, refused = false) {
  const free = Math.max(0, quota - used);
  const ratio = quota > 0 ? used / quota : 1;
  return {
    used, quota, free, over: Math.max(0, used - quota),
    pct: Math.min(100, Math.round(ratio * 100)),
    level: free <= 0 || (refused && ratio >= LOW_AT) ? 'full' : ratio >= LOW_AT ? 'low' : 'ok',
  };
}

function meterHtml(id, label, s, note = '') {
  const used = t('{used} de {quota}', { used: formatSize(s.used), quota: formatSize(s.quota) });
  const left = s.over ? t('{over} por encima del tope', { over: formatSize(s.over) })
    : s.free ? t('{free} libres', { free: formatSize(s.free) }) : t('Sin espacio libre');
  return `<div class="meter-block" id="${id}">
    <div class="meter-head"><span class="meter-name" id="${id}-name">${escapeHtml(label)}</span><span class="meter-value">${escapeHtml(used)}</span></div>
    <div class="meter${s.level === 'ok' ? '' : ' is-' + s.level}" role="meter" aria-labelledby="${id}-name" aria-valuemin="0" aria-valuemax="100"
      aria-valuenow="${s.pct}" aria-valuetext="${escapeHtml(used + '. ' + left)}"><span style="width:${s.pct}%"></span></div>
    <p class="meter-note"><strong>${escapeHtml(left)}</strong>${note ? ' · ' + escapeHtml(note) : ''}</p>
  </div>`;
}

function noticeHtml(kind, level, title, text) {
  return `<div class="notice notice--${level === 'full' ? 'danger' : 'warning'}" data-space="${kind}-${level}">
    ${icon('warning', { size: 'md' })}<p><strong>${escapeHtml(title)}</strong> ${escapeHtml(text)}</p></div>`;
}

// Un libro muy grande puede no caber con la barra a medias: se dice igual, sin dar por lleno el espacio.
function filesNotice(s, refused) {
  if (s.level === 'low') {
    return noticeHtml('files', 'low', t('Queda poco espacio para libros.'),
      t('Cuando se llene, los archivos de los libros nuevos no se subirán y solo los tendrás en el dispositivo donde los añadas. Tus notas seguirán sincronizando. Para hacer sitio, elimina algún libro que ya no quieras.'));
  }
  if (s.level !== 'full' && !refused) return '';
  return noticeHtml('files', 'full', s.free ? t('Hay libros que no caben en el espacio que queda.') : t('El espacio para libros está lleno.'),
    t('Los archivos que no caben se quedan solo en el dispositivo donde los añadiste. Los ya subidos siguen disponibles y tus notas siguen sincronizando. Si eliminas algún libro, los pendientes que quepan se suben solos.'));
}

function dataNotice(s, { versions, agentText }) {
  if (s.level === 'ok') return '';
  const how = [
    versions ? t('Las versiones anteriores más antiguas se borran solas y dejan sitio.') : '',
    agentText ? t('El texto de los libros para tus agentes también ocupa aquí: al eliminar un libro se borra el suyo, y al revocar el último agente que lo lee, todo.') : '',
    t('También puedes pasar tu sync a Google Drive, más abajo.'),
  ].filter(Boolean).join(' ');
  if (s.level === 'low') {
    return noticeHtml('data', 'low', t('Queda poco espacio para notas y estudio.'),
      t('Si se llena, lo nuevo que hagas en un dispositivo no llegará a los demás.') + ' ' + how);
  }
  return noticeHtml('data', 'full', t('No caben más notas ni estudio en tu sync.'),
    t('Lo que hagas aquí se guarda en este dispositivo, pero no llega a los demás hasta que haya sitio. Lo que ya estaba en el sync se conserva. Borrar notas no libera espacio.') + ' ' + how);
}

// Las barras y sus avisos. `st` es la respuesta de /v1/status; `refused` dice qué no cupo la
// última vez que se intentó. En solo lectura no se avisa: no se sube nada, haya sitio o no.
export function spaceHtml(st, { refused = {}, agentText = false } = {}) {
  const versions = st.used.versions || 0;
  const data = spaceOf(st.used.data + versions, st.quota.data, !!refused.data);
  const files = st.files ? spaceOf(st.used.files, st.quota.files, !!refused.files) : null;
  const note = versions ? t('{versions} son versiones anteriores, que también cuentan', { versions: formatSize(versions) }) : '';
  return (files ? meterHtml('appset-br-space-files', t('Libros'), files) + (st.readOnly ? '' : filesNotice(files, refused.files)) : '')
    + meterHtml('appset-br-space-data', t('Notas y estudio'), data, note)
    + (st.readOnly ? '' : dataNotice(data, { versions, agentText }));
}

// Los ficheros de libro que hay en el sync, del que más ocupa al que menos. Una petición, y solo
// cuando se pide la lista. `book` es null si ya no está en la biblioteca.
export async function filesInSync() {
  const [Provider, Store, { BASE }] = await Promise.all([
    import('../sync/provider.js'), import('../library/store.js'), import('../sync/layout.js'),
  ]);
  const dir = BASE + 'files/';
  const [files, books] = await Promise.all([Provider.list(dir), Store.getAllBooks()]);
  const byId = new Map(books.map(b => [b.id, b]));
  return files.map((f) => {
    const [, id, ext] = /^(.*)\.(\w+)$/.exec(f.path.slice(dir.length)) || [null, f.path.slice(dir.length), ''];
    return { id, format: ext.toUpperCase(), size: f.size, book: byId.get(id) || null };
  }).sort((a, b) => b.size - a.size);
}

const FIRST = 10;

// La lista, dentro de `box`. `onGo(id)` lleva al libro en la biblioteca.
export async function paintBiggest(box, onGo) {
  box.innerHTML = `<p class="appset-muted">${t('Consultando espacio…')}</p>`;
  let list;
  try { list = await filesInSync(); }
  catch (e) { box.innerHTML = `<p class="appset-muted">${escapeHtml(t('No se pudo consultar: {msg}', { msg: e.message }))}</p>`; return; }
  const row = (f) => `<li class="appset-link" data-id="${escapeHtml(f.id)}">
      <div class="appset-link-text">
        <div class="appset-link-name">${escapeHtml(f.book ? f.book.title || t('Sin título') : t('Ya no está en tu biblioteca'))}</div>
        <div class="appset-link-meta">${escapeHtml(formatSize(f.size) + ' · ' + f.format)}</div>
      </div>
      ${f.book ? `<button class="appset-tpl-cancel" data-act="go" aria-label="${escapeHtml(t('Ver «{title}» en la biblioteca', { title: f.book.title || t('Sin título') }))}">${icon('library', { size: 'md' })} ${t('Ver en la biblioteca')}</button>` : ''}
    </li>`;
  const paint = (all) => {
    box.innerHTML = list.length
      ? `<p class="appset-muted">${t('Para liberar espacio hay que eliminar el libro: se borra del sync y de todos tus dispositivos. Si quieres guardar el archivo, expórtalo antes. «Quitar descarga» solo libera este dispositivo.')}</p>
        <ul class="appset-links">${(all ? list : list.slice(0, FIRST)).map(row).join('')}</ul>`
        + (!all && list.length > FIRST ? `<button class="appset-tpl-cancel appset-data-md" data-act="all">${t('Ver los {n}', { n: list.length })}</button>` : '')
      : `<p class="appset-muted">${t('Aún no hay archivos de libros en tu sync.')}</p>`;
  };
  paint(false);
  box.onclick = (e) => {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'go') { onGo(act.closest('[data-id]').dataset.id); return; }
    paint(true);
    box.querySelectorAll('[data-act="go"]')[FIRST]?.focus();   // el botón pulsado ya no existe
  };
}
