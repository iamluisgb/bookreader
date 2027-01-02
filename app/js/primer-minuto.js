// primer-minuto.js — Lo primero que ve quien abre un libro del catálogo.
//
// Antes, en el móvil, `?sample=` dejaba la cubierta a pantalla completa y ni un botón: no se veía
// que hubiera un agente. Ahora, al abrir una muestra (js/samples.js):
//   1. las barras quedan a la vista;
//   2. si el libro se abre por primera vez y sabemos por dónde empieza lo bueno, se va allí;
//   3. una bandeja propone tres preguntas; al tocar una, el agente responde sin elegir objetivo;
//   4. `&tarjeta=<clave>` (portada) guarda esa tarjeta en el mazo del libro, una sola vez.
// La demo del agente solo se pide al tocar una pregunta: mirar no gasta nada.
// El texto de las tarjetas vive AQUÍ, no en el enlace: un enlace no escribe en el mazo de nadie.
import { t } from './i18n.js';
import { icon } from './ui/icons.js';
import * as EpubReader from './epub-reader.js';
import * as DB from './ai/db.js';
import { locateInDocument } from './epub-anchor.js';

// Por dónde empezar. El pasaje se busca por su texto, así que aguanta que cambie la edición.
const PASAJE = {
  'pg:66373': 'Consideremos, además, que todo hombre puede ser, si se lo propone',
  'pg:244': 'I consider that a man’s brain originally is like a little empty attic',
  niebla: 'Al aparecer Augusto a la puerta de su casa',
};

// Son contenido del libro, no interfaz: van en el idioma del libro.
const TARJETAS = {
  cajal: {
    libro: 'pg:66373', mazo: 'Reglas y consejos',
    front: '¿Con qué compara Cajal al «peor dotado»?',
    back: 'Con «las tierras pobres, pero bien cultivadas y abonadas», que rinden «copiosa mies».',
    chapter: 'Prólogo de la segunda edición',
  },
  holmes: {
    libro: 'pg:244', mazo: 'A Study in Scarlet',
    front: 'What does Holmes say a brain is like?',
    back: '“A little empty attic”: you choose what furniture goes in.',
    chapter: 'The Science of Deduction',
  },
};

const PREGUNTAS = {
  'pg:66373': ['¿Qué quiere decir «escultor de su propio cerebro»?', '¿Qué aconseja a quien empieza a investigar?', '¿Qué ha envejecido mal de este libro?'],
  'pg:244': ['What does “lumber” mean here?', 'Is Holmes right about how memory works?', 'What does Holmes choose not to know, and why?'],
};
const GENERICAS = ['¿De qué trata este libro?', '¿Qué ideas merece la pena recordar?', '¿Por dónde me recomiendas empezar?'];

// Primera sección donde aparece el pasaje una sola vez. Para en cuanto lo encuentra.
async function buscarPasaje(book, text) {
  await book.ready;
  for (let i = 0; i < book.spine.length; i++) {
    const section = book.spine.get(i);
    if (!section) continue;
    try {
      await section.load(book.load.bind(book));
      const { range } = locateInDocument(section.document, text);
      if (range) return section.cfiFromRange(range);
    } catch (e) {
      console.warn('primer minuto · sección ilegible', i, e);
    } finally {
      section.unload?.();
    }
  }
  return null;
}

async function guardarTarjeta(clave, sampleId, bookId) {
  const c = Object.hasOwn(TARJETAS, clave) ? TARJETAS[clave] : null;
  if (!c || c.libro !== sampleId) return false;
  const mazos = await DB.getDecks(bookId);
  if (!mazos.some((d) => (d.cards || []).some((x) => x.front === c.front))) {
    await DB.addDeck({
      bookId, name: c.mazo, cardType: 'basic', scope: c.chapter, source: 'portada',
      cards: [{ type: 'basic', front: c.front, back: c.back, chapter: c.chapter, own: true }],
    });
  }
  return true;
}

export function quitar() { document.querySelector('.pm')?.remove(); }

function bandeja({ preguntas, guardada, alPreguntar }) {
  quitar();
  const el = document.createElement('section');
  el.className = 'pm';
  el.setAttribute('aria-labelledby', 'pm-t');
  el.innerHTML = `<p class="pm-ok" role="status"></p>
    <p class="pm-t" id="pm-t"></p>
    <button type="button" class="pm-x">${icon('xmark', { size: 'md' })}</button>
    <div class="pm-qs"></div>`;
  const ok = el.querySelector('.pm-ok');
  if (guardada) ok.textContent = t('Tarjeta guardada en tu mazo.');
  else ok.remove();
  el.querySelector('.pm-t').textContent = t('Pregúntale a este libro');
  const x = el.querySelector('.pm-x');
  x.setAttribute('aria-label', t('Cerrar'));
  x.addEventListener('click', quitar);
  for (const q of preguntas) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pm-q';
    b.textContent = q;
    b.addEventListener('click', () => { quitar(); alPreguntar(q); });
    el.querySelector('.pm-qs').append(b);
  }
  document.body.append(el);
}

// `ctx`: { sampleId, tarjeta, bookId, format, sigue(), mostrarBarras(), preguntar(q) }
export async function empezar(ctx) {
  ctx.mostrarBarras();
  let guardada = false;
  if (ctx.tarjeta) {
    guardada = await guardarTarjeta(ctx.tarjeta, ctx.sampleId, ctx.bookId)
      .catch((e) => { console.warn('primer minuto · tarjeta', e); return false; });
  }
  if (!ctx.sigue()) return;
  // Con conversación previa ya sabe preguntar: la bandeja sobra.
  const nuevo = !(await DB.getConvos(ctx.bookId).catch(() => [])).length;
  if (!ctx.sigue()) return;
  if (nuevo || guardada) {
    const preguntas = PREGUNTAS[ctx.sampleId] || GENERICAS.map((q) => t(q));
    bandeja({ preguntas, guardada, alPreguntar: ctx.preguntar });
  }
  const pasaje = PASAJE[ctx.sampleId];
  if (!pasaje || ctx.format !== 'epub' || EpubReader.restoredSavedPosition()) return;
  const antes = EpubReader.getCurrentCfi();
  const cfi = await buscarPasaje(EpubReader.getBook(), pasaje).catch(() => null);
  // Si mientras se buscaba ya ha pasado página, manda el lector.
  if (cfi && ctx.sigue() && EpubReader.getCurrentCfi() === antes) await EpubReader.goTo(cfi);
}
