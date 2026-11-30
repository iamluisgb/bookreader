// epub-anchor.js — Colocar un subrayado de EPUB a partir de su TEXTO (P61, EPUB).
//
// Como pdf-anchor.js, pero el ancla de un EPUB es un CFI de rango. Un subrayado que llega solo
// con su texto (MCP, copia de otra versión del libro) se busca en el DOM de cada sección, cargada
// con epub.js SIN pintarla (como segment.js), y el CFI sale de `section.cfiFromRange(range)`, la
// misma cuenta que hace el lector al seleccionar.
//
// Se casa el mismo esqueleto que en PDF (letras y números, sin tildes, ligaduras abiertas), así
// que la puntuación, los espacios y los saltos entre párrafos no estorban. La puntuación con la
// que empieza y acaba el pasaje sí entra en el rango si está pegada al texto. Lo que no aparece
// una sola vez no se coloca: queda «sin colocar» con el motivo.

import { skeleton } from './pdf-anchor.js';

const isWord = (ch) => skeleton(ch) !== '';

// Nodos de texto del <body> en orden, con el esqueleto de la sección y de dónde sale cada letra.
function sectionIndex(doc) {
  const body = doc && doc.body;
  if (!body) return { s: '', at: [] };
  const walker = doc.createTreeWalker(body, 4 /* NodeFilter.SHOW_TEXT */);
  let s = '';
  const at = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const str = node.nodeValue || '';
    // Offsets en unidades UTF-16 (las de Range), avanzando por puntos de código.
    for (let k = 0; k < str.length;) {
      const cp = str.codePointAt(k);
      const ch = String.fromCodePoint(cp);
      const sk = skeleton(ch);
      for (let j = 0; j < sk.length; j++) at.push([node, k, ch.length]);
      s += sk;
      k += ch.length;
    }
  }
  return { s, at };
}

function occurrences(s, t) {
  const out = [];
  if (!t) return out;
  for (let i = s.indexOf(t); i >= 0; i = s.indexOf(t, i + t.length)) out.push(i);
  return out;
}

function edgePunct(text) {
  const chars = Array.from(String(text ?? '').trim());
  let lead = 0;
  while (lead < chars.length && !isWord(chars[lead]) && !/\s/.test(chars[lead])) lead++;
  let trail = 0;
  while (trail < chars.length - lead && !isWord(chars[chars.length - 1 - trail]) && !/\s/.test(chars[chars.length - 1 - trail])) trail++;
  return { lead, trail };
}

// Busca `text` en el documento de UNA sección. → { count, range } (range solo si count === 1).
// `index` (de sectionIndex) se reutiliza al buscar muchos pasajes en la misma sección.
export function locateInDocument(doc, text, index = sectionIndex(doc)) {
  const t = skeleton(text);
  const { s, at } = index;
  const hits = occurrences(s, t);
  if (hits.length !== 1) return { count: hits.length, range: null };
  const [startNode, startK] = at[hits[0]];
  const [endNode, endK, endLen] = at[hits[0] + t.length - 1];
  let a = startK;
  let b = endK + endLen;
  // La puntuación del borde que trae el pasaje («"», «¿», «,»…), si está pegada en el DOM.
  const { lead, trail } = edgePunct(text);
  const sv = startNode.nodeValue || '';
  for (let n = lead; n > 0 && a > 0 && !isWord(sv[a - 1]) && !/\s/.test(sv[a - 1]); n--) a--;
  const ev = endNode.nodeValue || '';
  for (let n = trail; n > 0 && b < ev.length && !isWord(ev[b]) && !/\s/.test(ev[b]); n--) b++;
  const range = doc.createRange();
  range.setStart(startNode, a);
  range.setEnd(endNode, b);
  return { count: 1, range };
}

// Índice del spine de una pista: un href (de un ancla `aN` o de la sección) o un CFI.
export function sectionIndexOf(book, hint) {
  if (!book || !hint) return null;
  try {
    const sec = book.spine.get(hint);
    if (sec && Number.isInteger(sec.index)) return sec.index;
  } catch { /* la pista no es de este libro */ }
  return null;
}

const NEAR = 2;   // secciones a cada lado de la pista que cuentan como «su sitio»

// Coloca varios pasajes en UNA pasada por el libro: cada sección se carga una sola vez (sin
// pintarla, como segment.js) y se prueban en ella todos los pendientes. Para 69 subrayados de un
// libro real, uno por uno costaba ~30 s; así es una lectura del libro.
// `items`: [{ text, hint }] (hint: href o CFI de la sección donde se espera). Mismo criterio que
// en PDF: si el texto aparece cerca de la pista, solo cuenta eso; si no, el libro entero. Gana una
// aparición única.
// → por item, { status: 'placed', cfi, href } | { status: 'ambiguous', hrefs } | { status: 'not_found' }
export async function locateMany({ book, items, onSection }) {
  await book.ready;
  const total = book.spine.length;
  const want = items.map((it) => ({
    sk: skeleton(it.text),
    hint: sectionIndexOf(book, it.hint),
    hits: [],          // { index, href, cfi|null (null = varias en esa sección) }
  }));
  for (let i = 0; i < total; i++) {
    const section = book.spine.get(i);
    if (!section) continue;
    try {
      await section.load(book.load.bind(book));
      const doc = section.document;
      const index = sectionIndex(doc);
      want.forEach((w, k) => {
        if (w.sk.length < 4 || !index.s.includes(w.sk)) return;   // descarte barato antes del rango
        const r = locateInDocument(doc, items[k].text, index);
        if (r.count === 1) w.hits.push({ index: i, href: section.href, cfi: section.cfiFromRange(r.range) });
        else if (r.count > 1) w.hits.push({ index: i, href: section.href, cfi: null });
      });
    } catch (e) {
      console.warn('P61 · no se pudo leer la sección', i, e);
    } finally {
      section.unload?.();
    }
    if (onSection) onSection(i + 1, total);
  }
  return want.map((w) => {
    if (w.sk.length < 4 || !w.hits.length) return { status: 'not_found' };
    const near = w.hint === null ? [] : w.hits.filter((h) => Math.abs(h.index - w.hint) <= NEAR);
    const pool = near.length ? near : w.hits;
    if (pool.length === 1 && pool[0].cfi) return { status: 'placed', cfi: pool[0].cfi, href: pool[0].href };
    return { status: 'ambiguous', hrefs: pool.map((h) => h.href) };
  });
}

// Un solo pasaje (atajo de locateMany).
export async function locate({ book, text, hint }) {
  return (await locateMany({ book, items: [{ text, hint }] }))[0];
}
