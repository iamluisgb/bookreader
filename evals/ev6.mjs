#!/usr/bin/env node
// EV6 · Preguntas a la biblioteca: calidad × coste de tres estrategias de contexto (docs/EVALS.md § EV6).
//   s0 · lo de hoy: el buildContext de la app, con su reescritura de consulta (IA7)
//   s1 · el libro entero si cabe en 25k / 60k tokens; si no, s0 (IA14)
//   s2 · s0 con el título del capítulo delante de cada pasaje al buscar (IA13)
//
//   node evals/ev6.mjs import <fichero.json> [--max 50]   # preguntas → evals/private/ev6-questions.json
//   node evals/ev6.mjs fetch [--all]                      # textos de los libros → evals/private/books/
//   node evals/ev6.mjs run [--name X] [--limit N] [--book id] [--arms s0,s2,whole] [--yes]
//   node evals/ev6.mjs judge <X> · node evals/ev6.mjs report <X>
//
// `run` sin --yes solo enseña cuántas llamadas haría y sus tokens: no gasta nada.
// Todo lo que lleva texto de libros o preguntas va a evals/private/ y evals/runs/, fuera de git, y la
// consola solo enseña recuentos e ids.
// Claves: NAN_API_KEY y el token del MCP (BOOKREADER_MCP_TOKEN o ~/.claude.json).
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ROOT, RUNS } from './lib.mjs';
import { mcp } from './ia10-f5/mcp.mjs';
import { JUDGE, WHOLE_INTRO, appModules, downloadBook, judgeChat, judgeItem, parseLoose, takeUsage, wholePrompt } from './ask.mjs';
import { ARMS, FORMAT, WHOLE_LIMIT, buildReport, citeStats, fromIa10Text, hashOf, indexWithChapter, readQuestions } from './ev6-lib.mjs';

const PRIV = process.env.EVAL_PRIVATE || path.join(ROOT, 'evals', 'private');
const BOOKS = path.join(PRIV, 'books');
const QUESTIONS = path.join(PRIV, 'ev6-questions.json');
const MODEL = process.env.EV6_MODEL || 'deepseek-v4-flash';   // el modelo por defecto del preset nan

const { values: opt, positionals: [cmd, arg] } = parseArgs({ allowPositionals: true, options: {
  max: { type: 'string', default: '50' }, force: { type: 'boolean' }, all: { type: 'boolean' },
  name: { type: 'string', default: new Date().toISOString().slice(0, 10) },
  limit: { type: 'string' }, book: { type: 'string' }, arms: { type: 'string', default: ARMS.join(',') }, yes: { type: 'boolean' },
} });
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
// Escritura atómica: un corte a mitad no deja un JSON roto en la caché ni en un run ya pagado.
function writeJson(f, data) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(data, null, 1));
  fs.renameSync(f + '.tmp', f);
}
const runFile = (name) => path.join(RUNS, `ev6-${name}.json`);
const short = (id) => id.slice(0, 8);

// ---- import -----------------------------------------------------------------------------
function cmdImport() {
  if (!arg) throw new Error('falta el fichero de entrada');
  if (fs.existsSync(QUESTIONS) && !opt.force) throw new Error('ya hay preguntas importadas: cambiarlas invalida los runs hechos con ellas (--force para reemplazarlas)');
  const { questions, skipped, total } = readQuestions(readJson(arg), { max: Number(opt.max) });
  writeJson(QUESTIONS, { format: FORMAT, version: 1, questions });
  console.log(`${questions.length} preguntas de ${new Set(questions.map(q => q.bookId)).size} libros (había ${total} válidas)`);
  for (const [why, n] of Object.entries(skipped)) console.log(`  descartadas · ${why}: ${n}`);
}
const loadQuestions = () => readQuestions(readJson(QUESTIONS)).questions;

// ---- fetch ------------------------------------------------------------------------------
// Cada libro se baja una vez. Antes de pedirlo se mira lo que ya bajaron IA14 e IA10.
function fromDisk(id) {
  const ia14 = path.join(PRIV, 'ia14-books', id + '.json');
  if (fs.existsSync(ia14)) return readJson(ia14);
  const ia10 = path.join(PRIV, 'ia10-f5', 'text', id + '.json');
  return fs.existsSync(ia10) ? fromIa10Text(readJson(ia10)) : null;
}
async function cmdFetch() {
  const wanted = opt.all ? (await mcp('list_books', {})).books.map(b => b.id) : [...new Set(loadQuestions().map(q => q.bookId))];
  const count = { 'ya estaban': 0, 'reutilizados de IA10/IA14': 0, bajados: 0, 'sin texto': 0 };
  for (const id of wanted) {
    const file = path.join(BOOKS, id + '.json');
    if (fs.existsSync(file)) { count['ya estaban']++; continue; }
    let book = fromDisk(id);
    if (book) count['reutilizados de IA10/IA14']++;
    else {
      try { book = await downloadBook(id); count.bajados++; }
      catch (e) { count['sin texto']++; console.warn(short(id), '·', e.message.slice(0, 90)); continue; }
    }
    writeJson(file, book);
    console.log(short(id), book.words, 'palabras');
  }
  console.log(Object.entries(count).map(([k, n]) => `${k}: ${n}`).join(' · '));
}

// ---- run --------------------------------------------------------------------------------
async function cmdRun() {
  const all = loadQuestions();
  const M = await appModules({ model: MODEL, lang: 'es' });
  const { Retrieval, BuildContext: BC, Context, LLM, QueryExpand } = M;
  const arms = opt.arms.split(',');
  for (const a of arms) if (!ARMS.includes(a)) throw new Error(`brazo desconocido: ${a} (${ARMS.join(', ')})`);

  const file = runFile(opt.name);
  const run = fs.existsSync(file) ? readJson(file) : { name: opt.name, model: MODEL, questions: hashOf(all), startedAt: new Date().toISOString(), expansions: {}, items: [] };
  if (run.questions !== hashOf(all) || run.model !== MODEL) throw new Error('ese run se hizo con otras preguntas u otro modelo: usa otro --name');
  const done = new Set(run.items.map(i => i.key));

  let questions = all.filter(q => !opt.book || q.bookId.startsWith(opt.book));
  const noText = questions.filter(q => !fs.existsSync(path.join(BOOKS, q.bookId + '.json')));
  questions = questions.filter(q => !noText.includes(q)).slice(0, opt.limit ? Number(opt.limit) : undefined);
  if (noText.length) console.warn(`${noText.length} preguntas fuera: su libro no está en la caché (corre fetch)`);

  // Los mensajes del turno, como los monta deliver() en panel.js.
  const messagesFor = (arm, q, book, passages, expansion) => {
    let intro = BC.EXTRACT_INTRO, text = book.annotated, ctx = null;
    if (arm === 'whole') intro = WHOLE_INTRO;
    else {
      if (arm === 's2') indexWithChapter(Retrieval, book.id + '|s2', passages);
      else Retrieval.buildIndex(book.id, passages);
      ctx = BC.buildContext(q.q, { expansion, ref: q.ref, tocLabels: book.tocLabels, annotatedText: book.annotated });
      text = ctx.text;
    }
    const base = M.Template.systemPrompt(q.goal, M.Templates.getTemplate(q.templateId), null, { tocLabels: book.tocLabels });
    return { ctx, messages: [
      { role: 'system', content: arm === 'whole' ? wholePrompt(base) : base },
      { role: 'user', content: intro + text },
      ...(q.history || []).slice(-BC.HISTORY_MSGS),
      { role: 'user', content: q.ref ? M.I18n.t('Sobre este fragmento del libro:\n«{ref}»\n\n{q}', { ref: q.ref, q: q.q }) : q.q },
    ] };
  };

  const jobs = [];
  for (const [bookId, qs] of Map.groupBy(questions, q => q.bookId)) {
    const book = readJson(path.join(BOOKS, bookId + '.json'));
    const passages = Retrieval.parsePassages(book.annotated, new Map(), book.tocLabels);
    const bookTokens = Context.estimateTokens(book.annotated);
    for (const q of qs) for (const arm of arms) {
      if (arm === 'whole' && bookTokens > WHOLE_LIMIT) continue;
      if (!done.has(`${q.id}:${arm}`)) jobs.push({ q, arm, book, passages, bookTokens });
    }
  }
  const estimate = jobs.reduce((n, j) => n + messagesFor(j.arm, j.q, j.book, j.passages, null).messages.reduce((m, x) => m + Context.estimateTokens(x.content), 0), 0);
  console.log(`${jobs.length} respuestas por pedir (${ARMS.map(a => `${a}: ${jobs.filter(j => j.arm === a).length}`).join(' · ')}), ~${Math.round(estimate / 1000)}k tokens de entrada estimados, más una reescritura de consulta por pregunta`);
  if (!opt.yes) { console.log('No se ha llamado a ningún modelo. Añade --yes para correrlo.'); return; }

  for (const { q, arm, book, passages, bookTokens } of jobs) {
    let exp = null;
    if (arm !== 'whole') {
      // La misma reescritura para s0 y s2: lo que cambia entre ellas es el índice, no la suerte de esa llamada.
      exp = run.expansions[q.id];
      if (!exp) {
        Retrieval.buildIndex(book.id, passages);   // el idioma del libro sale del índice
        const wants = !q.ref && QueryExpand.shouldExpand({ question: q.q, chapterNamed: !!Retrieval.matchChapters(q.q, book.tocLabels).length });
        const value = wants ? await QueryExpand.expandQuery(q.q, { tocLabels: book.tocLabels }) : null;
        exp = run.expansions[q.id] = { wants, value, usage: wants ? await takeUsage() : null };
      }
    }
    const { ctx, messages } = messagesFor(arm, q, book, passages, exp?.value);
    const ask = async (extra) => {
      let truncated = false;
      const text = await LLM.chatStream({ messages, maxTokens: BC.CHAT_MAX_TOKENS, onDone: (i) => { truncated = !!i?.truncated; }, ...extra });
      return { text, truncated };
    };
    const t0 = Date.now();
    let a = await ask();
    if (a.truncated && !a.text.trim()) a = await ask({ thinking: false });   // como la app (IA16)
    const ctxIds = ctx && ctx.picked.map(p => p.id);
    run.items.push({
      key: `${q.id}:${arm}`, qid: q.id, bookId: q.bookId, type: q.type || 'open', arm, bookTokens,
      ms: Date.now() - t0, usage: await takeUsage(), expansionUsage: exp?.usage || null, expansionFailed: !!exp?.wants && !exp.value,
      weak: ctx ? BC.isWeakContext(ctx) : false, truncated: a.truncated, answer: a.text, ctxIds,
      ...citeStats(a.text, new Set(passages.map(p => p.id)), ctxIds),
    });
    writeJson(file, run);   // reanudable
    const it = run.items.at(-1);
    console.log(it.key, `${it.ms} ms · entrada ${it.usage.in} · salida ${it.usage.out}`);
  }
}

// ---- judge ------------------------------------------------------------------------------
// Las preguntas reales no traen respuesta de referencia: se juzga si lo afirmado está en los pasajes que
// cita y si contesta a lo preguntado. El juez no sabe qué estrategia escribió cada respuesta.
const MAX_CITES = 15;
async function judgeOpen(it, q, textOf) {
  const cited = [...it.answer.matchAll(/\[\[(a\d+)\]\]/g)].map(m => m[1]).filter((c, i, l) => textOf.has(c) && l.indexOf(c) === i);
  const step = Math.max(1, Math.ceil(cited.length / MAX_CITES));
  const shown = cited.filter((_, i) => i % step === 0);
  const previous = (q.history || []).slice(-2).map(m => `${m.role === 'user' ? 'LECTOR' : 'AGENTE'}: ${m.content.slice(0, 600)}`).join('\n');
  const j = parseLoose(await judgeChat({ messages: [
    { role: 'system', content: 'Eres un evaluador RIGUROSO de un asistente que responde preguntas sobre un libro citando pasajes [[aN]]. Devuelves SOLO JSON.' },
    { role: 'user', content: `${previous ? `ANTES EN LA CONVERSACIÓN:\n${previous}\n\n` : ''}${q.ref ? `FRAGMENTO SEÑALADO: ${q.ref}\n\n` : ''}PREGUNTA: ${q.q}\n\nRESPUESTA:\n${it.answer}\n\n` +
      `PASAJES CITADOS (texto real${shown.length < cited.length ? ', una muestra: no penalices las citas que no estén aquí' : ''}):\n${shown.map(c => `[[${c}]] ${textOf.get(c).slice(0, 700)}`).join('\n') || '(no cita ninguno)'}\n\n` +
      'Puntúa de 1 a 5:\n- "fidelidad": lo que afirma está en los pasajes que cita. 5 = todo respaldado; 3 = mezcla respaldado con extrapolación; 1 = inventa o contradice.\n' +
      '- "utilidad": contesta a lo que se pregunta, de forma concreta. 5 = resuelve la duda; 3 = parcial o genérica; 1 = no contesta. Si dice con claridad que el libro no lo trata, valora si eso resuelve la duda.\n' +
      'JSON: {"fidelidad": N, "utilidad": N, "why": "máx 15 palabras"}' } ] }));
  const grade = (x) => (x >= 1 && x <= 5 ? x : null);
  it.fidelity = cited.length ? grade(j?.fidelidad) : null;   // sin citas no hay con qué comprobarla
  it.usefulness = grade(j?.utilidad);
  it.why = j?.why;
  it.judged = it.usefulness != null;
}

async function cmdJudge() {
  const run = readJson(runFile(arg));
  const questions = loadQuestions();
  if (run.questions !== hashOf(questions)) throw new Error('las preguntas han cambiado desde ese run');
  const { Retrieval } = await appModules({ model: JUDGE });
  for (const [bookId, items] of Map.groupBy(run.items.filter(i => !i.judged), i => i.bookId)) {
    const book = readJson(path.join(BOOKS, bookId + '.json'));
    const textOf = new Map(Retrieval.parsePassages(book.annotated, new Map(), book.tocLabels).map(p => [p.id, p.text]));
    for (const it of items) {
      const q = questions.find(x => x.id === it.qid);
      if (it.type === 'open') await judgeOpen(it, q, textOf); else await judgeItem(it, q);
      run.judge = JUDGE;
      writeJson(runFile(arg), run);
      process.stdout.write(it.judged ? '.' : '?');
    }
  }
  console.log(`\njuzgadas ${run.items.filter(i => i.judged).length}/${run.items.length}`);
}

function cmdReport() {
  const text = buildReport(readJson(runFile(arg)));
  fs.writeFileSync(runFile(arg).replace(/json$/, 'md'), text + '\n');
  console.log(text);
}

const CMDS = { import: cmdImport, fetch: cmdFetch, run: cmdRun, judge: cmdJudge, report: cmdReport };
try {
  if (!CMDS[cmd] || (['judge', 'report'].includes(cmd) && !arg)) throw new Error('uso: import <fichero> | fetch [--all] | run [--yes] | judge <run> | report <run>');
  await CMDS[cmd]();
} catch (e) { console.error(e.message); process.exit(1); }
