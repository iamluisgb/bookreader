// ai/studio.js — "Studio": lo que has hecho con ESTE libro. Arriba, la fila de crear (siempre
// la misma y en el mismo sitio); si hoy toca repasar, la primera pregunta de verdad; y debajo la
// galería: cada pieza enseña lo que lleva dentro (la hoja del resumen, las ramas del mapa, el
// póster, una tarjeta) y no un icono con una fecha. Lo dibuja ai/studio-preview.js.
//
// HISTORIAL: cada generación es un artefacto propio (clave `${bookId}:${kind}:${id}`); se
// conservan todos hasta que el usuario los borra. Reusa el job runner (jobs.js) para el estado
// en vivo y la persistencia en IndexedDB; no añade modelo de datos.
//
// El panel monta el Studio con `mount(container, { open, getContext })`:
//   open(kind, opts?) → reabre el modal del artefacto. opts.mode='setup' fuerza el setup
//                       (generar uno NUEVO); opts.artifact abre un artefacto CONCRETO del historial.
//   getContext()      → { bookId, bookTitle, segReady }  (el libro abierto ahora mismo).

import { t } from '../i18n.js';
import * as Jobs from './jobs.js';
import * as DB from './db.js';
import { deckSummary } from './deck-manager.js';
import { open as openStudy, openToday as openStudyToday, dueToday, loadLocker } from './study.js';
import { icon } from '../ui/icons.js';
import { escapeHtml } from '../ui/escape.js';
import { confirmBox } from '../ui/dialog.js';
import { ago } from '../ui/when.js';
import { isDue } from './srs.js';
import { summaryPreview, mindmapPreview, posterPreview, cardPreview, questionOf } from './studio-preview.js';

// Tipos de artefacto. `stateful` = participa del historial de jobs (resumen/mapa). Flashcards
// no es un artefacto persistido, pero SÍ tiene estado propio: los mazos del libro viven en el
// store `decks` de IndexedDB (db.js), así que su tile lista esos mazos (ver group/decksBody).
const TYPES = [
  { kind: 'summary',    ico: 'note',    name: t('Resumen'),      short: t('Resumen'),    value: t('TL;DR e ideas clave por capítulo, cada una con su cita al pasaje.'), stateful: true },
  { kind: 'mindmap',    ico: 'mindmap', name: t('Mapa mental'),  short: t('Mapa'),       value: t('Mapa por ramas navegable de los conceptos del libro.'),              stateful: true },
  { kind: 'infographic', ico: 'poster', name: t('Infografía'),   short: t('Póster'),     value: t('Un póster del libro —tesis, ideas clave y cita— listo para descargar.'), stateful: true },
  { kind: 'flashcards', ico: 'cards',   name: t('Flashcards'),   short: t('Tarjetas'),   value: t('Tarjetas de repaso espaciado para exportar a Anki.'),              stateful: false },
  // P18 · El único que NO produce un artefacto: lo produces tú. Va aquí igualmente porque
  // es donde el lector busca "qué puedo hacer con este libro".
  { kind: 'feynman',    ico: 'bubble',  name: t('Explícamelo tú'), short: t('Explícalo'), value: t('Explicas un concepto con tus palabras y el libro te pregunta hasta que lo construyes.'), stateful: false },
];

let container = null;
let openFn = () => {};
let getCtx = () => ({ bookId: null, bookTitle: '', segReady: false });

export function mount(el, { open, getContext }) {
  container = el;
  openFn = open || openFn;
  getCtx = getContext || getCtx;
  container.addEventListener('click', onClick);
  // Repinta en vivo cuando cambia un job (progreso, fin, error) SI el Studio está visible.
  Jobs.subscribe(() => { if (isVisible()) render(); });
}

function isVisible() {
  return !!container && container.classList.contains('active');
}

// Pie de un artefacto: antigüedad y, en el resumen, cuántas citas lleva.
function metaLine(kind, e) {
  const bits = [];
  const when = ago(e.at);
  if (when) bits.push(when);
  if (kind === 'summary') {
    const cites = (String(e.result || '').match(/\[\[a\d+\]\]/g) || []).length;
    if (cites) bits.push(cites === 1 ? t('1 cita') : t('{n} citas', { n: cites }));
  }
  return bits.join(' · ') || t('Generado');
}

const PREVIEW = {
  summary: (e) => summaryPreview(e.result),
  mindmap: (e) => mindmapPreview(e.result),
  infographic: (e, ctx) => posterPreview(e.result, ctx.bookTitle),
};

function runningCard(job, ty) {
  const p = job.progress || {};
  const pct = p.n ? Math.round((p.i / p.n) * 100) : 0;
  return `<div class="studio-card studio-running">
    <span class="studio-deck-name">${escapeHtml(ty.name)}</span>
    <div class="studio-progress"><div class="studio-bar" style="width:${pct}%"></div></div>
    <p class="studio-meta">${escapeHtml(p.phase || t('Generando…'))} <button class="studio-link" data-act="cancel">${t('Cancelar')}</button></p>
  </div>`;
}

// El motivo real (429, error del modelo, JSON inválido…) va debajo: sin él, un fallo repetido
// en la tablet no se puede diagnosticar.
function errorCard(job, ty) {
  const why = job && job.error && job.error.message;
  return `<div class="studio-card studio-error">
    <span class="studio-deck-name">${escapeHtml(ty.name)}</span>
    <p class="studio-meta studio-errmsg">${icon('warning', { size: 'sm' })} ${t('No se pudo generar.')} <button class="studio-link" data-act="retry">${t('Reintentar')}</button></p>
    ${why ? `<p class="studio-meta studio-errwhy">${escapeHtml(String(why).slice(0, 300))}</p>` : ''}
  </div>`;
}

// Lo que «Repasar» abriría ahora y la primera pregunta de esa cola.
async function todayOf(bookId) {
  const [{ cards, decks }, locked] = await Promise.all([dueToday({ type: 'book', bookId }), loadLocker()]);
  let first = null;
  for (const d of decks) first = first || DB.cardsOf(d).find((c) => isDue(c) && !locked(c, d));
  return { cards, first };
}

// Fila de crear: un botón por tipo. Con el Studio vacío se estira en lista y cuenta qué hace
// cada uno; con obra dentro, basta el nombre (el resto, en el title).
function makeRow(first) {
  return `<div class="studio-make${first ? ' is-first' : ''}" role="group" aria-label="${t('Crear con el agente')}">${TYPES.map(ty => `
    <button class="studio-gen" data-act="gen" data-kind="${ty.kind}" title="${escapeHtml(ty.value)}">
      ${icon(ty.ico, { size: 'lg' })}<span class="studio-gen-name">${escapeHtml(first ? ty.name : ty.short)}</span>
      ${first ? `<span class="studio-value">${escapeHtml(ty.value)}</span>` : ''}
    </button>`).join('')}</div>`;
}

// Lo que toca hoy de este libro, con la pregunta real delante: leerla ya es empezar.
// BR-60 · `today` = { cards, first } sale de la misma cuenta que la sesión de «Repasar».
function todayCard(today) {
  const { cards: due = 0, first = null } = today || {};
  if (!due) return '';
  const q = first ? questionOf(first) : '';
  return `<div class="studio-today">
    <div class="studio-today-body">
      ${q ? `<p class="studio-today-q">${escapeHtml(q)}</p>` : ''}
      <p class="studio-today-n">${due === 1 ? t('1 tarjeta de este libro para hoy') : t('{n} tarjetas de este libro para hoy', { n: due })}</p>
    </div>
    <button class="studio-today-go" data-act="study-book">${t('Repasar')}</button>
  </div>`;
}

function artifactCard(ty, e, ctx) {
  const scope = (e.params && e.params.scopeName) || '';
  return `<div class="studio-card studio-generated" data-kind="${ty.kind}">
    <button class="studio-card-main" data-act="open" data-kind="${ty.kind}" data-key="${escapeHtml(e.key)}">
      ${PREVIEW[ty.kind](e, ctx)}
      <span class="studio-card-foot"><span class="studio-deck-name">${escapeHtml(ty.name)}</span>
      <span class="studio-meta">${[scope && escapeHtml(scope), metaLine(ty.kind, e)].filter(Boolean).join(' · ')}</span></span>
    </button>
    <button class="studio-del" data-act="del" data-key="${escapeHtml(e.key)}" title="${t('Borrar')}" aria-label="${t('Borrar este artefacto')}">${icon('trash', { size: 'md' })}</button>
  </div>`;
}

function deckRow(d) {
  const s = deckSummary(d);
  const label = d.scope || d.name || t('Mazo');
  const meta = t(s.total === 1 ? '{n} tarjeta · {m} para hoy' : '{n} tarjetas · {m} para hoy', { n: s.total, m: s.due });
  const cards = DB.cardsOf(d);
  // P43 · Las matrices del mazo (deck.exercises), una por botón y en orden de creación: antes
  // solo se llegaba a ellas por «Nuevo» → lista de mazos del generador, y nadie las encontraba.
  const matrices = DB.exercisesOf(d).slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const practice = matrices.map((ex, i) => {
    const name = (ex.spec && ex.spec.title) || t('Matriz');
    // Con dos o más, numeradas: dos «Matriz» iguales no se distinguen (el título va en el title).
    const label = matrices.length > 1 ? `${t('Matriz')} ${i + 1}` : t('Matriz');
    return `<button class="studio-practice" data-act="practice" data-deck="${escapeHtml(String(d.id))}" data-ex="${escapeHtml(String(ex.uid || ''))}" title="${escapeHtml(t('Practicar la matriz: {title}', { title: name }))}" aria-label="${escapeHtml(t('Practicar la matriz: {title}', { title: name }))}">${icon('grid', { size: 'md' })}<span>${label}</span></button>`;
  }).join('');
  return `<div class="studio-card studio-generated" data-kind="flashcards">
    <button class="studio-card-main" data-act="study" data-deck="${escapeHtml(String(d.id))}" title="${t('Estudiar')}">
      ${cardPreview(cards.find(c => isDue(c)) || cards[0])}
      <span class="studio-card-foot"><span class="studio-deck-name">${escapeHtml(label)}</span>
      <span class="studio-meta">${meta}</span></span>
    </button>
    ${practice ? `<div class="studio-practices">${practice}</div>` : ''}
    <button class="studio-del" data-act="del-deck" data-deck="${escapeHtml(String(d.id))}" title="${t('Borrar')}" aria-label="${t('Borrar este mazo')}">${icon('trash', { size: 'md' })}</button>
  </div>`;
}

// Todo junto y por fecha, lo último primero: quien vuelve busca «lo de ayer», no «un mapa».
function gallery(ctx, decks) {
  const items = TYPES.filter(ty => ty.stateful)
    .flatMap(ty => Jobs.list(ctx.bookId, ty.kind).map(e => ({ at: e.at || 0, html: () => artifactCard(ty, e, ctx) })));
  for (const d of decks) items.push({ at: d.createdAt || 0, html: () => deckRow(d) });
  if (!items.length) return '';
  items.sort((a, b) => b.at - a.at);
  return `<div class="studio-gallery">${items.map(i => i.html()).join('')}</div>`;
}

// Pie de los mazos: el recuento del libro y la puerta al gestor.
function decksFoot(decks) {
  if (!decks.length) return '';
  let cards = 0, due = 0;
  for (const d of decks) { const s = deckSummary(d); cards += s.total; due += s.due; }
  return `<div class="studio-foot"><span class="studio-meta studio-deck-summary">${t('Mazos: {n} · Tarjetas: {c} · Para hoy: {d}', { n: decks.length, c: cards, d: due })}</span>
    <button class="studio-manage" data-act="manage">${t('Gestionar mazos')}</button></div>`;
}

// Los mazos viven en IndexedDB (store `decks`), no en el historial de jobs: cada render los
// carga y pinta al llegar. Los callers llaman render() sin await (showView, Jobs.subscribe,
// los handlers); el contador `renderSeq` descarta la repintada si un render más nuevo mandó.
let renderSeq = 0;

export function render() {
  if (!container) return;
  const seq = ++renderSeq;
  const ctx = getCtx();
  if (!ctx.bookId && !ctx.bookTitle) {
    container.innerHTML = `<p class="studio-hint">${t('Abre un libro para generar y ver sus artefactos.')}</p>`;
    return;
  }
  Promise.all([
    DB.getDecks(ctx.bookId).catch(() => []),   // sin mazos legibles, la galería sale sin ellos
    // P24 · Lo que llegó en un dossier para este libro (vacío casi siempre).
    import('../share/studio-shared.js').then(m => m.sectionHtml(ctx.bookId)).catch(() => ''),
    todayOf(ctx.bookId).catch(() => null),
  ]).then(([decks, sharedHtml, today]) => {
      if (seq !== renderSeq) return;
      const job = Jobs.activeJob();
      const mine = job && job.bookId === ctx.bookId ? job : null;
      const ty = mine && TYPES.find(x => x.kind === mine.kind);
      const pieces = gallery(ctx, decks);
      const live = ty && mine.status === 'running' ? runningCard(mine, ty) : ty && mine.status === 'error' ? errorCard(mine, ty) : '';
      container.innerHTML =
        makeRow(!pieces && !live) +
        (ctx.segReady ? '' : `<p class="studio-hint">${t('Preparando el libro… la generación estará lista en unos segundos.')}</p>`) +
        live + todayCard(today) + pieces + decksFoot(decks) + sharedHtml;
    });
}

async function onClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  const kind = btn.dataset.kind;
  const key = btn.dataset.key;
  const deckId = Number(btn.dataset.deck);
  const ctx = getCtx();

  if (act.startsWith('shared-')) {
    const Shared = await import('../share/studio-shared.js');
    await Shared.onClick(btn, { bookId: ctx.bookId, open: openFn, anchors: ctx.anchors, onCite: ctx.onCite, rerender: render });
    return;
  }
  if (act === 'open') {
    const entry = Jobs.list(ctx.bookId, kind).find(x => x.key === key);
    openFn(kind, entry ? { artifact: entry } : {});
    return;
  }
  if (act === 'gen') { openFn(kind, { mode: 'setup' }); return; }
  if (act === 'cancel') { Jobs.cancel(); render(); return; }
  if (act === 'retry') { const j = Jobs.activeJob(); if (j) Jobs.retry(j); return; }
  if (act === 'practice') {
    // Se relee el mazo (el resultado de la última vez puede venir de otro dispositivo).
    const list = await DB.getDecks(ctx.bookId);
    const deck = list.find(x => x.id === deckId);
    const ex = deck && DB.exercisesOf(deck).find(x => x.uid === btn.dataset.ex);
    if (ex) (await import('./widgets/practice.js')).open({ deck, exercise: ex, onClose: () => render() });
    return;
  }
  if (act === 'study') {
    // Se relee el mazo de IndexedDB (fresco, con el SRS al día) y se estudia SOLO ese.
    DB.getDecks(ctx.bookId).then(list => {
      const deck = list.find(x => x.id === deckId);
      if (deck) openStudy({ decks: [deck], title: deck.scope || deck.name || t('Mazo'), onClose: () => render() });
    });
    return;
  }
  if (act === 'study-book') {
    // «Estudiar todo»: lo vencido de TODOS los mazos del libro, resuelto por Study.openToday.
    openStudyToday({ scope: { type: 'book', bookId: ctx.bookId }, title: ctx.bookTitle || t('Libro'), onClose: () => render() });
    return;
  }
  if (act === 'del-deck') {
    const yes = await confirmBox(
      'Se borrará este mazo con todas sus tarjetas y su estado de repaso. Esta acción no se puede deshacer.',
      { title: 'Borrar mazo', okText: 'Borrar', cancelText: 'Cancelar', danger: true }
    );
    if (yes) { await DB.deleteDeck(deckId); render(); }
    return;
  }
  if (act === 'manage') { import('../decks.js').then(m => m.open()); return; }
  if (act === 'del') {
    const yes = await confirmBox(
      'Se borrará este artefacto. Los demás se conservan y podrás generar nuevos cuando quieras.',
      { title: 'Borrar artefacto', okText: 'Borrar', cancelText: 'Cancelar', danger: true }
    );
    if (yes) { Jobs.remove(key); render(); }
    return;
  }
}
