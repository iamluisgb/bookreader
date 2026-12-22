// ai/studio-preview.js — Las vistas previas de la galería del Studio. Cada tipo se reconoce por
// su FORMA (hoja, ramas, póster, tarjeta) y enseña contenido de verdad. Todo sale del artefacto
// ya guardado: no llama al modelo ni pide nada.
import { escapeHtml } from '../ui/escape.js';
import { clampWords } from './artifact-schema.js';
import { ACCENTS } from './infographic-render.js';
import { contrastInk } from './mindmap-render.js';
import { CLOZE_RE } from './cloze-check.js';

// Markdown del resumen → texto corrido: sin citas, viñetas ni énfasis.
const plain = (md) => String(md || '')
  .replace(/\[\[a\d+\]\]/g, '').replace(/^[-*]\s+/gm, '').replace(/[*_`]+/g, '')
  .replace(/\s+/g, ' ').replace(/\s+([.,;:])/g, '$1').trim();

// La hoja: el comienzo del resumen, que se desvanece donde acaba el hueco. Se salta el título
// («Resumen — X», ya está en el pie) y el rótulo TL;DR.
export function summaryPreview(md) {
  const text = plain(String(md || '').split('\n').filter((l) => !/^#/.test(l)).join('\n')).replace(/^TL;?DR:?\s*/i, '');
  return `<span class="sp sp-sheet" aria-hidden="true"><span class="sp-text">${escapeHtml(text.slice(0, 260))}</span></span>`;
}

// Las ramas: el centro y hasta cuatro, con su nombre. Un esquema, no el mapa encogido (que a
// este tamaño sería ilegible).
export function mindmapPreview(tree) {
  const kids = (tree?.branches || tree?.children || []).slice(0, 4);
  const spots = [[48, 24], [152, 24], [48, 116], [152, 116]];
  const wires = kids.map((_, i) => {
    const [x, y] = spots[i];
    return `<path class="sp-c${i + 1}" d="M${i % 2 ? 118 : 82} 70 C ${i % 2 ? 118 : 82} ${y}, ${x} 70, ${x} ${y}"/>`;
  }).join('');
  const nodes = kids.map((k, i) => {
    const [x, y] = spots[i];
    return `<rect class="sp-c${i + 1}" x="${x - 45}" y="${y - 12}" width="90" height="24" rx="7"/>
      <text x="${x}" y="${y + 3.5}">${escapeHtml(clampWords(String(k.label || ''), 14))}</text>`;
  }).join('');
  return `<span class="sp sp-map" aria-hidden="true"><svg viewBox="0 0 200 140">${wires}${nodes}
    <rect class="sp-hub" x="48" y="56" width="104" height="28" rx="14"/>
    <text class="sp-hub-t" x="100" y="74">${escapeHtml(clampWords(String(tree?.label || tree?.title || ''), 16))}</text></svg></span>`;
}

// El póster: su color y su tesis, bajo el título del libro.
export function posterPreview(data, bookTitle) {
  const hex = /^#[0-9a-f]{6}$/i.test(data?.accent || '') ? data.accent : ACCENTS[0];
  return `<span class="sp sp-poster" aria-hidden="true" style="--sp-bg:${hex};--sp-ink:${contrastInk(hex)}">
    <span class="sp-title">${escapeHtml(clampWords(String(bookTitle || ''), 40))}</span>
    <span class="sp-text">${escapeHtml(plain(data?.thesis || data?.kicker || ''))}</span></span>`;
}

// La pregunta de una tarjeta en una línea. En un cloze, el hueco se queda hueco.
export function questionOf(card) {
  return plain(String(card?.front || '').replace(CLOZE_RE, '[…]'));
}

export function cardPreview(card) {
  return `<span class="sp sp-card" aria-hidden="true"><span class="sp-sheetlet"><span class="sp-text">${escapeHtml(questionOf(card))}</span></span></span>`;
}
