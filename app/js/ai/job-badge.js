// ai/job-badge.js — Señal en el icono de la app cuando un trabajo del agente termina con la
// página oculta (TEC13). Dentro de la app avisa jobs-ui.js; esto es lo que se ve desde fuera.
//
// El icono solo admite UN número y ya lo usan las tarjetas pendientes (study.js · syncBadge).
// Para que no se pisen, aquí no se pinta nada: se guarda si hay un trabajo por ver, syncBadge
// lo suma a las tarjetas (5 pendientes + 1 trabajo = 6) y sigue siendo el único que escribe.
//
// La marca va en localStorage y no en memoria porque el sistema puede matar la página después
// de pintarla: al volver a abrir la app hay que saber que ese número sobra.
import * as Jobs from './jobs.js';

const KEY = 'bookreader_badge_job';
let lastSeenId = 0;

export function jobWaiting() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

// `repaint`: vuelve a pintar el número del icono (study.js · syncBadge).
export function init(repaint) {
  const onVisible = () => {
    if (document.visibilityState !== 'visible' || !jobWaiting()) return;
    try { localStorage.removeItem(KEY); } catch { /* sin almacenamiento no había marca */ }
    repaint();
  };
  Jobs.subscribe((job) => {
    // También si falló: quien lo dejó aparcado tiene que volver igual. Una vez por trabajo:
    // jobs.js re-emite el mismo al recargar artefactos, y eso no es terminar otra vez.
    if (!job || job.status === 'running' || job.id === lastSeenId) return;
    lastSeenId = job.id;
    if (document.visibilityState === 'visible') return;
    try { localStorage.setItem(KEY, '1'); } catch { return; }
    repaint();
  });
  document.addEventListener('visibilitychange', onVisible);
  onVisible();   // la página murió con la marca puesta y se acaba de abrir de nuevo
}
