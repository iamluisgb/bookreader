// ai/sources.js — Las fuentes de una respuesta, a la vista. El chip dice en qué página está la
// cita; la tarjeta enseña QUÉ dice el libro ahí, para poder juzgar la respuesta sin saltar.
// Chip y tarjeta son la misma cita: tocar uno lleva al pasaje y marca los dos.
import { t } from '../i18n.js';
import { escapeHtml } from '../ui/escape.js';
import { dehyphenate } from '../ui/text.js';
import { chapterName } from '../toc-marks.js';
import { citePage } from './render.js';

const MAX = 8;   // una respuesta con más citas ya no se comprueba tarjeta a tarjeta
const words = (s) => new Set((s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9ñ]{4,}/g) || []);

// Texto de un pasaje en el corpus `[[aN]] texto`, sin construir el índice de búsqueda.
export function passageOf(corpus, id) {
  const mark = `[[${id}]]`;
  const i = (corpus || '').indexOf(mark);
  if (i < 0) return '';
  const end = corpus.indexOf('\n', i);
  return corpus.slice(i + mark.length, end < 0 ? undefined : end).trim();
}

// La frase del pasaje que más comparte con lo que se afirma; sin nada en común (respuesta en
// otro idioma), la primera. Lo que se cita es SIEMPRE texto del libro, nunca del modelo.
export function bestSentence(passage, claim) {
  const parts = (passage || '').match(/[^.!?…]+[.!?…]+[»”")\]]*|[^.!?…]+$/g)?.map((s) => s.trim()).filter(Boolean) || [];
  if (parts.length < 2) return passage || '';
  const want = words(claim), sets = parts.map(words);
  let best = 0, score = 0;
  sets.forEach((set, i) => {
    let n = 0;
    // Una palabra que sale en todo el pasaje («Augusto») no distingue una frase de otra.
    for (const w of set) if (want.has(w)) n += 1 / sets.filter((o) => o.has(w)).length;
    if (n > score) { score = n; best = i; }
  });
  // Una frase muy corta («—¡Sí!») no dice nada sola: se junta con la siguiente.
  return parts[best].length < 40 && parts[best + 1] ? `${parts[best]} ${parts[best + 1]}` : parts[best];
}

// Lo que afirma la respuesta justo antes de la cita: su última frase, no el párrafo entero.
function claimBefore(chip) {
  const block = chip.closest('p, li, td, blockquote');
  if (!block) return '';
  const r = document.createRange();
  r.setStart(block, 0); r.setEndBefore(chip);
  return r.toString().trim().split(/(?<=[.!?…])\s+/).pop() || '';
}

export function paintSources(bubble, { anchors, corpus }) {
  const text = bubble.querySelector('.ai-bubble-text');
  bubble.querySelector('.ai-sources')?.remove();
  if (!text || !corpus) return;
  const cards = [];
  const seen = new Set();
  for (const chip of text.querySelectorAll('.ai-cite[data-id]')) {
    const id = chip.dataset.id;
    if (seen.has(id) || cards.length >= MAX) continue;
    seen.add(id);
    const quote = bestSentence(dehyphenate(passageOf(corpus, id)), claimBefore(chip));
    if (!quote) continue;
    const a = anchors.get(id), page = citePage(a);
    const where = [chapterName(a?.chapter), page ? t('pág. {n}', { n: page }) : ''].filter(Boolean).join(' · ');
    cards.push(`<button class="ai-source" data-id="${escapeHtml(id)}"><span class="ai-source-where">${escapeHtml(where || t('Ver pasaje'))}</span>
      <span class="ai-source-quote">${escapeHtml(quote)}</span></button>`);
  }
  if (!cards.length) return;
  const row = document.createElement('div');
  row.className = 'ai-sources';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', t('Lo que dice el libro'));
  row.innerHTML = cards.join('');
  text.after(row);
}

// Marca la cita por la que se ha ido al libro, en su chip y en su tarjeta. Una sola en el chat.
export function markActive(root, el) {
  root.querySelectorAll('.ai-cite.is-active, .ai-source.is-active').forEach((n) => n.classList.remove('is-active'));
  const id = el.dataset.id;
  el.closest('.ai-msg')?.querySelectorAll(`.ai-cite[data-id="${CSS.escape(id)}"], .ai-source[data-id="${CSS.escape(id)}"]`)
    .forEach((n) => n.classList.add('is-active'));
  const card = el.closest('.ai-msg')?.querySelector('.ai-source.is-active');
  card?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}
