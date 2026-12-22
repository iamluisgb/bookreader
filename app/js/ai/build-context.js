// EV6 · Contexto de un turno del chat: qué pasajes del libro acompañan a la pregunta (IA5/IA7).
// Sin DOM ni estado del panel: el que llama pasa los datos y construye antes el índice
// (Retrieval.buildIndex). Así los evals miden EXACTAMENTE lo que hace la app, desde Node, sin una
// copia que se quede vieja (la tenía evals/ia14-whole-vs-rag.mjs).
import { estimateTokens } from './context.js';
import * as Retrieval from './retrieval.js';
import * as QueryExpand from './query-expand.js';

// Presupuestos de un turno (ver DECISIONS.md · ADR-007, ADR-010):
export const CTX_BUDGET = 60000;          // tope de tokens de libro por turno normal (lean, barato)
export const CTX_BUDGET_CHAPTER = 110000; // techo cuando el usuario NOMBRA un capítulo (que quepa entero)
export const HISTORY_MSGS = 6;            // mensajes de historial verbatim que se reenvían (ventana)
// Tope de SALIDA de una respuesta del chat (IA16). En nan incluye el razonamiento: con el 4096 de
// llm.js, deepseek-v4-flash razona 2.400–3.700 tokens en una síntesis y la respuesta se cortaba al
// azar o salía vacía. Solo se paga lo que se genera, así que un techo holgado no encarece nada.
export const CHAT_MAX_TOKENS = 16384;

// Encabezado del mensaje que lleva el extracto.
export const EXTRACT_INTRO = 'EXTRACTO DEL LIBRO recuperado por relevancia para esta pregunta (cita los pasajes con sus anclas [[aN]]):\n\n';

// ¿Retrieval débil? Sin capítulo nombrado, sin fragmento localizado y con pocos aciertos: es el
// turno que abre la ronda agéntica (ADR-009).
const AGENTIC_MIN_HITS = 6;
export function isWeakContext(ctx) {
  const hits = ctx.unionCount ?? ctx.bm25Count;   // el contexto de reserva no trae unión: crudo
  return !ctx.routed?.length && !ctx.refCount && hits < AGENTIC_MIN_HITS;
}

// IA5 · Contexto por PREGUNTA a nivel de pasaje. Prioridad de relleno hasta el
// presupuesto: (1) capítulos que la pregunta NOMBRA explícitamente (router — intención
// directa, p. ej. "flashcards del capítulo 9"), (2) los mejores pasajes BM25 de TODO el
// libro, (3) el capítulo donde está el lector. Luego se reordena en orden de lectura
// para que el modelo lo lea coherente. Devuelve también las etiquetas del TOC (mapa del
// libro) para el system prompt.
// `expansion` (IA7, opcional) = { terms, hypothetical } de la reescritura HyDE-lite. Si
// viene, el paso BM25 busca sobre la pregunta CRUDA ∪ la expansión (unión, no sustitución):
// suma recall conceptual sin perder la precisión léxica. El router y el capítulo actual
// siguen sobre la pregunta cruda.
export function buildContext(question, { expansion = null, ref = null, tocLabels = [], annotatedText = '', currentChapter = '' } = {}) {
  const routed = Retrieval.matchChapters(question, tocLabels);     // capítulos nombrados
  // ADR-007 · Presupuesto adaptativo: turnos normales van lean (60k, baratos); si el
  // usuario NOMBRA un capítulo (intención de leerlo entero) se amplía el margen para que
  // quepa completo, sin encarecer cada pregunta.
  const budget = routed.length ? CTX_BUDGET_CHAPTER : CTX_BUDGET;
  const chosen = new Map();     // id -> pasaje (dedup, preserva)
  let used = 0;
  const tryAdd = (p) => {
    if (!p || chosen.has(p.id)) return;
    const t = estimateTokens(p.text) + 4;
    if (used + t > budget) return;
    chosen.set(p.id, p); used += t;
  };
  // (0) Fragmento adjunto (botón "Preguntar al agente" sobre una selección): es texto
  // LITERAL del libro, así que BM25 con el propio fragmento localiza su(s) pasaje(s)
  // anclado(s) con casi total certeza — y con sus vecinos son el contexto más relevante
  // posible. Entran PRIMERO. Sin esto, una pregunta deíctica ("¿qué significa esto?")
  // recuperaba pasajes al azar, el fragmento no estaba en el EXTRACTO y el modelo —que
  // tiene orden de responder solo desde el extracto— decía que no podía ver el contexto.
  let refHits = [];
  if (ref) {
    refHits = Retrieval.search(ref.slice(0, 600), 8);
    for (const p of Retrieval.withNeighbors(refHits, 1)) tryAdd(p);
  }
  for (const ch of routed) {                                      // (1) capítulos nombrados
    for (const p of Retrieval.passagesByChapter(ch)) tryAdd(p);
    // (1b) además, BM25 por el TÍTULO del capítulo: recupera su contenido por tema aunque
    // la atribución por etiqueta fallara ("capítulo 9" no tiene palabras de contenido).
    const core = Retrieval.chapterCore(ch);
    if (core) for (const p of Retrieval.search(core, 40)) tryAdd(p);
  }
  const bm25 = Retrieval.search(question, 60);
  // (2) BM25 de todo el libro, con sentence-window: cada acierto arrastra sus vecinos
  // inmediatos (mismo capítulo) para dar coherencia. Ver DECISIONS.md · ADR-011.
  // IA7 · Unión con la búsqueda por la expansión HyDE-lite: los aciertos de la pregunta
  // cruda van PRIMERO (prioridad léxica) y luego se suman los conceptuales (dedup en tryAdd).
  let hits = bm25;
  const expQuery = QueryExpand.expansionQuery(expansion);
  if (expQuery) {
    const seen = new Set(bm25.map(p => p.id));
    const extra = Retrieval.search(expQuery, 60).filter(p => !seen.has(p.id));
    hits = bm25.concat(extra);
  }
  for (const p of Retrieval.withNeighbors(hits, 1)) tryAdd(p);
  for (const p of Retrieval.passagesByChapter(currentChapter)) tryAdd(p);   // (3) capítulo del lector

  const picked = [...chosen.values()];
  // Fallback de seguridad: si no se pudo parsear/indexar (libro atípico), usar el
  // anotado recortado, como hacía IA1 — cero regresión.
  if (!picked.length) {
    return { text: annotatedText.slice(0, budget * 4), tocLabels, passages: 0, chapters: [], routed, bm25Count: 0, refCount: refHits.length, picked: [] };
  }
  const chapters = [...new Set(picked.map(p => p.chapter).filter(Boolean))];
  // routed = capítulos nombrados; bm25Count = fuerza del match léxico de la pregunta CRUDA;
  // unionCount = la del crudo ∪ expansión IA7 — es la que alimenta el gate del retrieval
  // agéntico (F3 de IA7, 2026-09-22): si la expansión ya recuperó de sobra, el turno no
  // necesita la ronda agéntica ni su coste. Antes el gate miraba SOLO el crudo (decisión
  // deliberada en su día) y en cross-lingüe —crudo 0/5, expansión 4/5— la ronda agéntica
  // saltaba siempre aunque el contexto ya fuera bueno. refCount = fragmento adjunto.
  // `expanded` es solo observabilidad.
  return { text: formatPassages(picked), tocLabels, passages: picked.length, chapters, routed, bm25Count: bm25.length, unionCount: hits.length, refCount: refHits.length, picked, expanded: !!expQuery };
}

// Ensambla una lista de pasajes en texto para el prompt: cabecera `## capítulo` + `[[aN]]`
// por pasaje, en orden de lectura (para que el modelo lo lea coherente).
export function formatPassages(list) {
  const out = [];
  let curCh = null;
  for (const p of [...list].sort((a, b) => Retrieval.anchorNum(a.id) - Retrieval.anchorNum(b.id))) {
    if (p.chapter && p.chapter !== curCh) { out.push(`\n## ${p.chapter}`); curCh = p.chapter; }
    out.push(`[[${p.id}]] ${p.text}`);
  }
  return out.join('\n').trim();
}
