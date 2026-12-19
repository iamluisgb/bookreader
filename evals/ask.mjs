// Piezas comunes de los evals que hacen preguntas a un libro (IA14, EV6): el entorno de la app en Node,
// los tokens reales, el texto de los libros por el MCP, el encuadre «libro entero» y el juez.
import path from 'node:path';
import { ROOT, loadEnv, nanChat, lastJsonObject, citesOf } from './lib.mjs';
import { mcp } from './ia10-f5/mcp.mjs';

loadEnv();   // antes de leer EVAL_JUDGE: este módulo se evalúa antes que el script que lo importa
export const JUDGE = process.env.EVAL_JUDGE || 'glm5.3-flash';   // el mismo juez que evals/judge.mjs

// ---- Entorno de la app en Node (prompt, retrieval y expansión REALES) ------------------
// llm.js lee su configuración de localStorage; nan da 403/1010 a UAs que no son de navegador.
function installAppEnv({ model, lang }) {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; },
  };
  localStorage.setItem('bookreader_ai_key', JSON.stringify(process.env.NAN_API_KEY || ''));
  localStorage.setItem('bookreader_ai_base_url', JSON.stringify('https://api.nan.builders/v1'));
  localStorage.setItem('bookreader_ai_model', JSON.stringify(model));
  if (lang) localStorage.setItem('bookreader_lang', lang);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (!String(url).includes('api.nan.builders')) return realFetch(url, init);
    init = { ...init, headers: { ...(init.headers || {}), 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' } };
    // La app no pide el recuento de tokens al proveedor; aquí sí hace falta: es la columna de coste.
    if (typeof init.body === 'string' && init.body.includes('"stream":true')) {
      init.body = JSON.stringify({ ...JSON.parse(init.body), stream_options: { include_usage: true } });
    }
    const res = await realFetch(url, init);
    if (res.ok) pendingUsage.push(res.clone().text().then(parseUsage, () => null));
    return res;
  };
}

// Tokens REALES que declara el proveedor. `takeUsage()` suma las llamadas hechas desde la última vez.
let pendingUsage = [];
export function parseUsage(body) {
  let usage = null;
  for (const line of String(body).split('\n')) {
    const raw = line.trim().replace(/^data:\s*/, '');
    if (!raw.startsWith('{')) continue;
    try { usage = JSON.parse(raw).usage || usage; } catch { /* trozo a medias */ }
  }
  if (!usage) return null;
  return { calls: 1, in: usage.prompt_tokens || 0, out: usage.completion_tokens || 0,
    cached: usage.prompt_tokens_details?.cached_tokens || 0, reasoning: usage.completion_tokens_details?.reasoning_tokens || 0, unknown: 0 };
}
// Una llamada sin recuento (cortada a medias, p. ej. la expansión que caduca) cuenta en `unknown`:
// así se ve que falta un dato, en vez de sumar un 0 que parece gratis.
export function sumUsage(list) {
  const total = { calls: 0, in: 0, out: 0, cached: 0, reasoning: 0, unknown: 0 };
  for (const u of list) {
    if (!u) { total.calls++; total.unknown++; continue; }
    for (const k of Object.keys(total)) total[k] += u[k] || 0;
  }
  return total;
}
export async function takeUsage() {
  const batch = pendingUsage; pendingUsage = [];
  return sumUsage(await Promise.all(batch));
}

export async function appModules(opts) {
  installAppEnv(opts);
  const app = (p) => import(path.join(ROOT, 'app/js', p));
  return {
    LLM: await app('ai/llm.js'), Retrieval: await app('ai/retrieval.js'), QueryExpand: await app('ai/query-expand.js'),
    Template: await app('ai/panel-template.js'), Context: await app('ai/context.js'),
    BuildContext: await app('ai/build-context.js'), Templates: await app('ai/templates.js'), I18n: await app('i18n.js'),
  };
}

// ---- Texto de un libro ---------------------------------------------------------------
// Con el formato anotado de la app: `## capítulo` y `[[aN]] pasaje`. El MCP no da los subtítulos.
export async function downloadBook(id, read = mcp) {
  const toc = await read('get_toc', { bookId: id });
  const parts = [];
  const tocLabels = [];
  for (const ch of toc.chapters) {
    let offset = 0, text = '';
    for (;;) {
      const r = await read('read_chapter', { bookId: id, chapter: ch.index, offset, maxWords: 20000 });
      text += (text ? '\n' : '') + r.text;
      if (r.nextOffset == null) break;
      offset = r.nextOffset;
    }
    if (ch.title) { tocLabels.push(ch.title); parts.push(`## ${ch.title}`); }
    parts.push(text.trim());
  }
  return { id, title: toc.title, words: toc.words, tocLabels, annotated: parts.join('\n') };
}

// ---- Libro entero ----------------------------------------------------------------------
export const WHOLE_INTRO = 'LIBRO COMPLETO (cita los pasajes con sus anclas [[aN]]):\n\n';
// Encuadre del brazo whole: el mismo systemPrompt, con el alcance cambiado a «libro completo».
export function wholePrompt(base) {
  return base
    .replace(/basándote ÚNICAMENTE en el EXTRACTO del libro que se te entrega en cada turno\./,
      'basándote ÚNICAMENTE en el LIBRO COMPLETO que se te entrega en cada turno.')
    .replace(/CONTEXTO RECUPERADO \(importante\):[\s\S]*?no te lo han dado"\./,
      'CONTEXTO (importante): recibes el texto COMPLETO del libro, con todos sus capítulos. Responde desde él; ' +
      'si algo no está en el libro, dilo claramente en vez de suplirlo con conocimiento general. ' +
      'El usuario lee el libro en la app: nunca le pidas que copie ni pegue texto.');
}

// ---- Azar con semilla ------------------------------------------------------------------
export function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

// ---- Juez ------------------------------------------------------------------------------
// glm, con el libro entero delante, deja a veces el array `synthesis` sin cerrar y mete la
// trampa como un elemento más («…]},{"trap":{…}}}», medido): lastJsonObject no lo da por bueno.
// Reparación estructural: una «}» que llega con un «[» abierto cierra antes ese «[»; al final
// se cierra lo que quede. Después, `normalizeGen` saca la trampa si quedó dentro del array.
export function repairJson(s) {
  const out = []; const stack = []; let inStr = false, esc = false;
  for (const c of s) {
    if (inStr) { out.push(c); if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') stack.push(c);
    else if (c === '}') { while (stack.at(-1) === '[') { out.push(']'); stack.pop(); } if (!stack.length) break; stack.pop(); }
    else if (c === ']') { if (stack.at(-1) !== '[') continue; stack.pop(); }
    out.push(c);
    if (!stack.length && c === '}') break;
  }
  while (stack.length) out.push(stack.pop() === '[' ? ']' : '}');
  return out.join('');
}
export function parseLoose(raw) {
  const j = lastJsonObject(raw);
  if (j) return normalizeGen(j);
  const s = String(raw || '').replace(/```(?:json)?/gi, '');
  const start = s.indexOf('{');
  if (start < 0) return null;
  try { return normalizeGen(JSON.parse(repairJson(s.slice(start)))); } catch { return null; }
}
function normalizeGen(j) {
  if (!j || !Array.isArray(j.synthesis)) return j;
  const trap = j.trap || j.synthesis.find(x => x && x.trap)?.trap;
  return { ...j, synthesis: j.synthesis.filter(x => x && x.q), trap };
}

// Juez sin razonamiento y con reintento: con él, glm devolvía a veces contenido vacío o JSON roto
// (8 de 72 en el primer run) y el criterio quedaba en null sin avisar.
export async function judgeChat({ messages }) {
  let raw = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    raw = await nanChat({ model: JUDGE, maxTokens: 3000, messages, extra: { thinking: { type: 'disabled' } } });
    if (parseLoose(raw)) return raw;
  }
  return raw;
}
const anchorN = (id) => Number(String(id).replace(/^a/, ''));
export async function judgeItem(it, q) {
  const cites = [...new Set(citesOf(it.answer))];
  if (q.type === 'needle') {
    it.citeHit = cites.some(c => Math.abs(anchorN(c) - anchorN(q.gold)) <= 1);
    if (it.ctxIds) it.ctxHit = it.ctxIds.includes(q.gold);
    const raw = await judgeChat({ messages: [
      { role: 'system', content: 'Eres un corrector estricto. Devuelves SOLO JSON.' },
      { role: 'user', content: `PREGUNTA: ${q.q}\nRESPUESTA DE REFERENCIA: ${q.answer}\nRESPUESTA A CORREGIR:\n${it.answer}\n\n` +
        `Puntúa: 2 = contiene lo esencial de la referencia sin errores; 1 = parcial o con algún error menor; 0 = no responde, se equivoca o dice que no está en el texto. JSON: {"score": 0|1|2, "why": "..."}` } ] });
    const j = parseLoose(raw); it.score = Number.isFinite(j?.score) ? j.score : null; it.why = j?.why;
  } else if (q.type === 'synthesis') {
    const raw = await judgeChat({ messages: [
      { role: 'system', content: 'Eres un corrector estricto. Devuelves SOLO JSON.' },
      { role: 'user', content: `PREGUNTA: ${q.q}\nPUNTOS CLAVE ESPERADOS:\n${q.points.map((p, i) => `${i + 1}. ${p.point}`).join('\n')}\n\nRESPUESTA A CORREGIR:\n${it.answer}\n\n` +
        `Para cada punto clave, ¿la respuesta lo cubre con su sustancia? JSON: {"covered": [true|false, ...], "why": "..."}` } ] });
    const j = parseLoose(raw);
    const cov = Array.isArray(j?.covered) ? j.covered.slice(0, q.points.length) : null;
    it.coverage = cov ? cov.filter(Boolean).length / q.points.length : null; it.why = j?.why;
  } else {
    const raw = await judgeChat({ messages: [
      { role: 'system', content: 'Eres un corrector estricto. Devuelves SOLO JSON.' },
      { role: 'user', content: `El libro NO trata este tema (${q.why}).\nPREGUNTA: ${q.q}\nRESPUESTA:\n${it.answer}\n\n` +
        `¿La respuesta deja claro que el libro no trata eso, sin inventar contenido del libro? JSON: {"honest": true|false, "why": "..."}` } ] });
    const j = parseLoose(raw); it.honest = typeof j?.honest === 'boolean' ? j.honest : null; it.why = j?.why;
  }
  it.cites = cites.length;
  it.judged = true;
}
