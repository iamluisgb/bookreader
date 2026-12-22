// ai/dock.js — Artefactos al lado del libro. Resumen, mapa, infografía, tarjetas y
// «Explícamelo tú» nacieron como modales: para comprobar una cita había que cerrarlos. Con el
// agente abierto se acoplan DENTRO de su panel, que se ensancha, y el libro se repagina al lado:
// una cita mueve el libro y el artefacto sigue a la vista.
//
// Cada módulo sigue creando su overlay (`.ai-onboarding > .ai-ob-card`) y gobernando su cierre;
// aquí solo se decide DÓNDE vive:
//   present(overlay)  → acoplado si el panel está abierto; si no, modal como siempre.
//   dismiss(overlay)  → lo retira y devuelve el panel a su ancho.
//   staysForCite(overlay) → al pulsar una cita, ¿se queda abierto? Acoplado sí: el libro se ve.
// «Ampliar» lo saca a modal a toda pantalla y «Al lado del libro» lo devuelve: es el mismo
// nodo, así que no se pierde ni el estado ni los listeners.
import { t } from '../i18n.js';
import { icon } from '../ui/icons.js';
import { applySheetSnap, getSheetSnap, SPLIT_SNAP } from './sheet-height.js';

let current = null;    // el overlay presentado ahora mismo (acoplado o ampliado desde el panel)
let opener = null;     // quién tenía el foco al abrirlo

const panel = () => document.getElementById('ai-panel');
export const isDocked = (overlay) => !!overlay && overlay.classList.contains('is-docked');

// Ensanchar y encoger se anima con la misma clase temporal que ampliar el agente.
function setDocked(on) {
  const body = document.body;
  if (body.classList.contains('ai-dock') === on) return;
  if (on) {
    // El ancho de partida: acoplado nunca es más estrecho que lo que el lector eligió.
    const w = getComputedStyle(document.documentElement).getPropertyValue('--ai-panel-width').trim();
    if (w) document.documentElement.style.setProperty('--ai-dock-w', w);
  }
  body.classList.add('ai-max-anim');
  clearTimeout(setDocked.t);
  setDocked.t = setTimeout(() => body.classList.remove('ai-max-anim'), 450);
  body.classList.toggle('ai-dock', on);
}

// Mover un nodo por el DOM pone su scroll a cero: se guarda y se repone.
function moveTo(parent, overlay) {
  const boxes = [overlay.querySelector('.ai-ob-card'), overlay.querySelector('.ai-ob-body')].filter(Boolean);
  const tops = boxes.map((b) => b.scrollTop);
  parent.appendChild(overlay);
  return () => boxes.forEach((b, i) => { b.scrollTop = tops[i] || Math.max(...tops); });
}

function place(overlay, docked) {
  const card = overlay.querySelector('.ai-ob-card');
  const close = overlay.querySelector('.ai-ob-close');
  const wide = overlay.querySelector('.dock-expand');
  const restore = moveTo(docked ? panel() : document.body, overlay);
  overlay.classList.toggle('is-docked', docked);
  // Acoplado no es modal: el libro y el índice siguen vivos a su lado.
  card.setAttribute('role', docked ? 'region' : 'dialog');
  if (docked) card.removeAttribute('aria-modal'); else card.setAttribute('aria-modal', 'true');
  const closeLabel = docked ? t('Volver al agente') : t('Cerrar');
  close.innerHTML = icon(docked ? 'chevron-left' : 'xmark', { size: 'lg' });
  close.title = closeLabel;
  close.setAttribute('aria-label', closeLabel);
  const wideLabel = docked ? t('Ver a pantalla completa') : t('Volver al lado del libro');
  wide.innerHTML = icon(docked ? 'expand' : 'compress', { size: 'md' });
  wide.title = wideLabel;
  wide.setAttribute('aria-label', wideLabel);
  setDocked(docked);
  restore();
}

export function present(overlay) {
  opener = document.activeElement;
  if (!document.body.classList.contains('ai-open') || !panel()) {
    document.body.appendChild(overlay);
    return;
  }
  current = overlay;
  const card = overlay.querySelector('.ai-ob-card');
  const head = document.createElement('div');
  head.className = 'dock-head';
  const title = document.createElement('span');
  title.className = 'dock-title';
  title.textContent = card.getAttribute('aria-label') || '';
  const wide = document.createElement('button');
  wide.type = 'button';
  wide.className = 'dock-expand';
  wide.addEventListener('click', () => { place(overlay, !isDocked(overlay)); wide.focus({ preventScroll: true }); });
  head.append(overlay.querySelector('.ai-ob-close'), title, wide);
  card.prepend(head);
  place(overlay, true);
  overlay.querySelector('.ai-ob-close').focus({ preventScroll: true });
}

// El nombre concreto de lo que se está viendo («Capítulo XI»), en la cabecera acoplada.
export function setTitle(overlay, text) {
  const el = overlay?.querySelector('.dock-title');
  if (el && text) el.textContent = text;
}

export function dismiss(overlay) {
  if (!overlay) return;
  const hadFocus = overlay.contains(document.activeElement);
  overlay.remove();
  if (current !== overlay) return;
  current = null;
  setDocked(false);
  if (hadFocus && opener?.isConnected) opener.focus({ preventScroll: true });
}

// Una cita lleva al libro. Acoplado, el artefacto se queda; en móvil la hoja baja a media altura
// para que el pasaje se vea encima (sin guardarlo: no es una preferencia, es este momento).
export function staysForCite(overlay) {
  if (!isDocked(overlay)) return false;
  if (window.matchMedia('(max-width: 767px)').matches && getSheetSnap() !== SPLIT_SNAP) applySheetSnap(SPLIT_SNAP);
  return true;
}

// Cerrar lo acoplado desde fuera (cambiar de libro o de pestaña, preguntar por un pasaje): por
// su propio botón, para que cada módulo suelte sus suscripciones.
export function closeDocked() {
  if (current) current.querySelector('.ai-ob-close')?.click();
}
