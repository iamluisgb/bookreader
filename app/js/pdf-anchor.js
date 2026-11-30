// pdf-anchor.js — Colocar un subrayado de PDF a partir de su TEXTO (P61 F1).
//
// Un subrayado que no nace en el lector (lo escribe un agente por el MCP, o se copia de otra
// versión del libro) llega con `{page, text}` y sin `rects`. Aquí se busca ese texto en el
// `getTextContent()` de pdf.js y se sacan los rectángulos con la geometría de cada item, en las
// mismas fracciones 0..1 de la página entera que guarda addPdf. Sin DOM ni render: se puede
// colocar una página que no se ha pintado, y se prueba en Node con un PDF real.
//
// Se casa el «esqueleto» del texto —solo letras y números, en minúscula, sin tildes y con las
// ligaduras abiertas— porque el texto que manda un agente y el que extrae pdf.js difieren en
// espacios, saltos de línea, comillas, guiones de corte y ligaduras (ﬁ). Lo que no se casa no se
// aproxima: o aparece exactamente una vez, o el subrayado se queda «sin colocar» con el motivo.

// Un carácter → su esqueleto ('' si es puntuación/espacio; 'fi' para la ligadura ﬁ).
function skel(ch) {
  return ch.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function skeleton(s) {
  return Array.from(String(s ?? '')).map(skel).join('');
}

// Producto de matrices afines de PDF [a b c d e f] (como pdfjsLib.Util.transform).
function mul(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

// Anchos de glifo (por 1000 em) de Times-Roman y Helvetica, ASCII 32..126, de sus AFM estándar.
// pdf.js no da la posición de cada carácter dentro de un item, solo el ancho del item entero:
// repartirlo a partes iguales desviaba el final de un pasaje hasta un 3,8 % de la página (medido
// con el PDF de P61). Con la proporción de estos anchos, el reparto sigue a la tipografía real.
const AFM = {
  serif: '250 333 408 500 500 833 778 180 333 333 500 564 250 333 250 278 500 500 500 500 500 500 500 500 500 500 278 278 564 564 564 444 921 722 667 667 722 611 556 722 722 333 389 722 611 889 722 722 556 722 667 556 611 722 722 944 722 722 611 333 278 333 469 500 333 444 500 444 500 444 333 500 500 278 278 500 278 778 500 500 500 500 333 389 278 500 500 722 500 500 444 480 200 480 541',
  sans: '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584',
};
const WIDTHS = Object.fromEntries(Object.entries(AFM).map(([k, v]) => [k, v.split(' ').map(Number)]));

function glyphWidth(ch, family) {
  const table = WIDTHS[family];
  if (!table) return 1;                                   // monoespaciada o desconocida: igual
  const base = ch.normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const c = (base[0] || ch).charCodeAt(0);
  if (c >= 32 && c <= 126) return table[c - 32] * Math.max(1, base.length);
  return family === 'serif' ? 500 : 556;
}

function familyOf(styles, fontName) {
  const f = String((styles && styles[fontName] && styles[fontName].fontFamily) || '').toLowerCase();
  return f.includes('mono') ? 'mono' : f.includes('sans') ? 'sans' : f.includes('serif') ? 'serif' : 'sans';
}

const isWord = (ch) => skel(ch) !== '';

// Esqueleto de una página con, para cada carácter, de qué item y offset sale.
function pageIndex(items) {
  let s = '';
  const at = [];
  items.forEach((it, i) => {
    const str = typeof it.str === 'string' ? it.str : '';
    Array.from(str).forEach((ch, k) => {
      const sk = skel(ch);
      for (let j = 0; j < sk.length; j++) at.push([i, k]);
      s += sk;
    });
  });
  return { s, at };
}

// Todas las apariciones (sin solaparse) de `t` en `s`.
function occurrences(s, t) {
  const out = [];
  if (!t) return out;
  for (let i = s.indexOf(t); i >= 0; i = s.indexOf(t, i + t.length)) out.push(i);
  return out;
}

// Puntuación con la que empieza y acaba el pasaje (comillas, coma, paréntesis…): el esqueleto la
// ignora al casar, pero el subrayado sí la cubre si está pegada al texto en el PDF.
function edgePunct(text) {
  const chars = Array.from(String(text ?? '').trim());
  let lead = 0;
  while (lead < chars.length && !isWord(chars[lead]) && chars[lead] !== ' ') lead++;
  let trail = 0;
  while (trail < chars.length - lead && !isWord(chars[chars.length - 1 - trail]) && chars[chars.length - 1 - trail] !== ' ') trail++;
  return { lead, trail };
}

// Rectángulos de un tramo [a, b) del esqueleto de la página, uno por línea.
function rectsFor(items, styles, at, a, b, viewport, edges = { lead: 0, trail: 0 }) {
  const spans = new Map();   // item → [primer offset, último offset]
  for (let i = a; i < b; i++) {
    const [item, k] = at[i];
    const cur = spans.get(item);
    spans.set(item, cur ? [Math.min(cur[0], k), Math.max(cur[1], k)] : [k, k]);
  }
  // Extiende el primer y el último tramo sobre la puntuación del borde (solo dentro del item).
  const [firstItem, firstK] = at[a];
  const [lastItem, lastK] = at[b - 1];
  {
    const chars = Array.from(items[firstItem].str);
    let k = firstK;
    for (let n = edges.lead; n > 0 && k > 0 && !isWord(chars[k - 1]) && chars[k - 1] !== ' '; n--) k--;
    spans.get(firstItem)[0] = k;
  }
  {
    const chars = Array.from(items[lastItem].str);
    let k = lastK;
    for (let n = edges.trail; n > 0 && k < chars.length - 1 && !isWord(chars[k + 1]) && chars[k + 1] !== ' '; n--) k++;
    spans.get(lastItem)[1] = k;
  }
  const lines = [];
  for (const [i, [k0, k1]] of spans) {
    const it = items[i];
    const tx = mul(viewport.transform, it.transform);
    const fh = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]);
    const chars = Array.from(it.str);
    const family = familyOf(styles, it.fontName);
    const cw = chars.map((ch) => glyphWidth(ch, family));
    const total = cw.reduce((s, x) => s + x, 0) || 1;
    const before = (k) => cw.slice(0, k).reduce((s, x) => s + x, 0);
    const w = (it.width || 0) * (viewport.scale || 1);
    const left = tx[4] + (w * before(k0)) / total;
    const right = tx[4] + (w * before(k1 + 1)) / total;
    const top = tx[5] - fh * 0.8;            // como la capa de texto de pdf.js: ascenso ~0,8
    const line = lines.find((l) => Math.abs(l.top - top) < fh * 0.5);
    if (line) { line.left = Math.min(line.left, left); line.right = Math.max(line.right, right); line.height = Math.max(line.height, fh); }
    else lines.push({ top, left, right, height: fh });
  }
  const W = viewport.width;
  const H = viewport.height;
  const clamp = (x) => Math.min(1, Math.max(0, x));
  return lines
    .sort((p, q) => p.top - q.top || p.left - q.left)
    .map((l) => ({
      left: clamp(l.left / W),
      top: clamp(l.top / H),
      width: clamp((l.right - l.left) / W),
      height: clamp(l.height / H),
    }))
    .filter((r) => r.width > 0.001 && r.height > 0.001);
}

// Busca `text` en el contenido de UNA página. → { count, rects } (rects solo si count === 1).
export function locateOnPage(textContent, viewport, text) {
  const items = (textContent && textContent.items) || [];
  const t = skeleton(text);
  const { s, at } = pageIndex(items);
  const hits = occurrences(s, t);
  if (hits.length !== 1) return { count: hits.length, rects: null };
  const styles = (textContent && textContent.styles) || {};
  return { count: 1, rects: rectsFor(items, styles, at, hits[0], hits[0] + t.length, viewport, edgePunct(text)) };
}

// Orden de búsqueda: la página indicada, las vecinas (±1, ±2) y después el resto.
export function searchOrder(hint, total) {
  const seen = new Set();
  const order = [];
  const push = (p) => { if (p >= 1 && p <= total && !seen.has(p)) { seen.add(p); order.push(p); } };
  if (hint) [0, -1, 1, -2, 2].forEach((d) => push(hint + d));
  for (let p = 1; p <= total; p++) push(p);
  return order;
}

const NEAR = 5;   // la página indicada y sus cuatro vecinas

// Coloca un pasaje en el documento. `pageContent(p)` → Promise<{ textContent, viewport }>.
// Gana una aparición única en la página indicada o sus vecinas; si no, una única en el libro.
// → { status: 'placed', page, rects } | { status: 'ambiguous', pages } | { status: 'not_found' }
export async function locate({ text, page, total, pageContent }) {
  if (skeleton(text).length < 4) return { status: 'not_found' };   // demasiado corto para casar
  const found = [];
  const order = searchOrder(page, total);
  for (const [i, p] of order.entries()) {
    const { textContent, viewport } = await pageContent(p);
    const r = locateOnPage(textContent, viewport, text);
    if (r.count) found.push({ page: p, ...r });
    // Si ya hay algo en la zona de la pista, no se recorre el resto del libro.
    if (page && i === Math.min(NEAR, order.length) - 1 && found.length) break;
  }
  if (found.length === 1 && found[0].count === 1 && found[0].rects.length) {
    return { status: 'placed', page: found[0].page, rects: found[0].rects };
  }
  if (!found.length) return { status: 'not_found' };
  return { status: 'ambiguous', pages: found.map((f) => f.page).sort((a, b) => a - b) };
}
