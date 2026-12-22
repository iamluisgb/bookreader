// toc-marks.js — Lo que el índice dice de TU lectura, encima de lo que dice el libro: por dónde
// vas, qué has dejado atrás, dónde has subrayado y, si los capítulos son solo un número, cómo
// empezaba cada uno.
//
// Trabaja sobre las filas ya pintadas (`#toc-list a`, app.js): la página de cada entrada es la
// que lleva escrita, así que las marcas caen donde el índice dice que empieza el capítulo.
import { t } from './i18n.js';

const links = () => [...document.querySelectorAll('#toc-list a')];
const pageOf = (a) => Number(a.dataset.tocPage || a.querySelector('.toc-page')?.textContent) || 0;
const labelOf = (a) => (a.querySelector('.toc-label')?.textContent || '').trim();
const NUMERAL = /^(?:[ivxlcdm]+|\d+)\.?$/i;
const BARE = /^(?:(?:cap[íi]tulo|chapter)\s+)?(?:[ivxlcdm]+|\d+)\.?$/i;

// «XI» a secas no dice qué es fuera del índice: «Capítulo XI».
export function chapterName(label) {
  const s = String(label || '').trim();
  return NUMERAL.test(s) ? t('Capítulo {n}', { n: s.replace(/\.$/, '') }) : s;
}

// Capítulo de primer nivel en el que cae una página ('' sin índice).
export function tocEntryAtPage(page) {
  let label = '';
  for (const a of links()) {
    if (a.getAttribute('aria-level') !== '1') continue;
    const start = pageOf(a);
    if (start && start <= page) label = labelOf(a);
  }
  return label;
}

// Lo leído (hasta la entrada actual, sin contar las que la contienen) y cuánto llevas de ella.
export function markReading(current, page, total) {
  const all = links();
  const at = all.indexOf(current);
  const level = (a) => Number(a.getAttribute('aria-level')) || 1;
  const parents = new Set();
  for (let i = at - 1, l = at >= 0 ? level(current) : 0; i >= 0 && l > 1; i--) {
    if (level(all[i]) < l) { parents.add(all[i]); l = level(all[i]); }
  }
  all.forEach((a, i) => {
    a.classList.toggle('is-past', i < at && !parents.has(a));
    if (a !== current) a.style.removeProperty('--toc-p');
  });
  if (at < 0) return;
  const start = pageOf(current), end = all[at + 1] ? pageOf(all[at + 1]) : total;
  if (start && page && end > start) {
    current.style.setProperty('--toc-p', String(Math.min(1, Math.max(0, (page - start) / (end - start)))));
  } else current.style.removeProperty('--toc-p');
}

// Un punto por color subrayado en la entrada donde cae (la más honda que ya ha empezado).
// `marks`: [{ page, color }].
export function paintDots(marks) {
  const all = links().map((a) => ({ a, start: pageOf(a) }));
  const byLink = new Map();
  for (const m of marks) {
    let hit = null;
    for (const e of all) if (e.start && e.start <= m.page) hit = e.a;
    if (!hit) continue;
    if (!byLink.has(hit)) byLink.set(hit, new Set());
    byLink.get(hit).add(m.color);
  }
  for (const { a } of all) {
    a.querySelector('.toc-hls')?.remove();
    const colors = byLink.get(a);
    if (!colors) continue;
    const box = document.createElement('span');
    box.className = 'toc-hls';
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', t('Con subrayados'));
    for (const c of [...colors].slice(0, 4)) {
      const dot = document.createElement('i');
      dot.style.setProperty('--hl-color', c);
      box.appendChild(dot);
    }
    a.insertBefore(box, a.querySelector('.toc-page'));
  }
}

// «XI» no recuerda nada; su primera frase, sí. Solo en capítulos ya empezados: la de uno por
// leer sería un destripe. `annotatedText` es el corpus de la búsqueda (`## título` + `[[aN]] texto`).
let openings = null;   // { src, map: título → primera frase }
export function paintOpenings(annotatedText) {
  if (!annotatedText) { openings = null; return; }
  if (openings?.src !== annotatedText) {
    const map = new Map();
    let title = null;
    for (const line of annotatedText.split('\n')) {
      const h = /^##\s+(.*)$/.exec(line);
      if (h) { title = h[1].trim(); continue; }
      if (title == null || map.has(title)) continue;
      const text = line.replace(/^\[\[a\d+\]\]\s*/, '').trim();
      // El propio título suele ser el primer pasaje del capítulo.
      if (text.length > 24 && text !== title) map.set(title, text.slice(0, 120));
    }
    openings = { src: annotatedText, map };
  }
  for (const a of links()) {
    const label = labelOf(a);
    if (!BARE.test(label)) continue;
    a.classList.toggle('is-numeral', NUMERAL.test(label));
    const show = a.matches('.is-past, .current') && openings.map.get(label);
    let el = a.querySelector('.toc-first');
    if (!show) { el?.remove(); continue; }
    if (el) continue;
    el = document.createElement('span');
    el.className = 'toc-first';
    el.textContent = show;
    a.querySelector('.toc-label').after(el);
  }
}
