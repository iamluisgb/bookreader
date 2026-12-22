// IA14 · ¿Libro entero o RAG cuando el libro cabe en el presupuesto? (BACKLOG · IA14)
//
// Compara, pregunta a pregunta y con el MISMO modelo y prompt de la app, dos brazos:
//   rag   · lo de hoy: buildContext de panel.js (router de capítulo + BM25 de 60 con vecinos,
//           unión con la expansión IA7 real) hasta 60k tokens, encuadre «EXTRACTO».
//   whole · el libro anotado entero, encuadre «LIBRO COMPLETO» (prototipo de IA14).
// Lo que no se replica (dicho en el informe): la ronda agéntica de IA5 1b (solo se anota si
// el gate habría saltado), el capítulo donde está el lector y la libreta.
//
//   node evals/ia14-whole-vs-rag.mjs fetch            # texto de los libros → evals/private/ia14-books/
//   node evals/ia14-whole-vs-rag.mjs gen              # batería CONGELADA → evals/private/ia14-battery.json
//   node evals/ia14-whole-vs-rag.mjs run [--name X]   # respuestas de los dos brazos → evals/runs/ia14-X.json
//   node evals/ia14-whole-vs-rag.mjs judge <run>      # juez + métricas deterministas, en el mismo JSON
//   node evals/ia14-whole-vs-rag.mjs report <run>     # tabla rag vs whole
//
// Batería privada (libros de la biblioteca de Luis): evals/private/, fuera de git.
// Claves: NAN_API_KEY (de .env o del entorno) y el token del MCP de BookReader.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, RUNS, loadEnv, nanChat, lastJsonObject, avg } from './lib.mjs';
import { JUDGE, WHOLE_INTRO, appModules, wholePrompt, downloadBook, judgeItem, parseLoose, rng } from './ask.mjs';

loadEnv();
const PRIV = path.join(ROOT, 'evals', 'private');
const BOOKS_DIR = path.join(PRIV, 'ia14-books');
const BATTERY = path.join(PRIV, 'ia14-battery.json');
const ANSWER_MODEL = process.env.IA14_MODEL || 'deepseek-v4-flash';   // el modelo por defecto del preset nan
const GEN_MODEL = process.env.IA14_GEN || 'glm5.3-flash';
const GOAL = 'Entender el libro y poder aplicarlo.';

// ---- fetch ---------------------------------------------------------------------------
async function cmdFetch() {
  const bat = JSON.parse(fs.readFileSync(BATTERY, 'utf8'));
  fs.mkdirSync(BOOKS_DIR, { recursive: true });
  for (const b of bat.books) {
    const out = path.join(BOOKS_DIR, b.id + '.json');
    if (fs.existsSync(out)) { console.log('ya está', b.title); continue; }
    const book = await downloadBook(b.id);
    fs.writeFileSync(out, JSON.stringify(book));
    console.log('bajado', book.title, book.words, 'palabras');
  }
}
function loadBook(id) { return JSON.parse(fs.readFileSync(path.join(BOOKS_DIR, id + '.json'), 'utf8')); }

// ---- gen: batería congelada ------------------------------------------------------------
// Semilla fija: la misma batería sale igual si se regenera desde cero.
async function cmdGen() {
  const bat = JSON.parse(fs.readFileSync(BATTERY, 'utf8'));
  if (bat.frozen) { console.log('la batería ya está congelada: no se regenera'); return; }
  const { Retrieval } = await appModules({ model: ANSWER_MODEL });
  for (const b of bat.books) {
    const book = loadBook(b.id);
    const ps = Retrieval.parsePassages(book.annotated, new Map(), book.tocLabels)
      .filter(p => p.chapter && !Retrieval.isBoilerplate(p.chapter) && p.text.split(/\s+/).length >= 45);
    const rand = rng(14 + b.seed);
    const picked = new Set();
    while (picked.size < bat.needlePerBook && picked.size < ps.length) picked.add(ps[Math.floor(rand() * ps.length)]);
    b.questions = b.questions || [];
    let n = 0;
    // Reanudable: lo ya generado se queda; solo se completa lo que falta.
    for (const p of b.questions.some(q => q.type === 'needle') ? [] : picked) {
      const lang = n++ % 2 === 0 ? 'es' : b.lang;   // la mitad en español: es como pregunta Luis
      const raw = await nanChat({ model: GEN_MODEL, maxTokens: 3000, messages: [
        { role: 'system', content: 'Escribes preguntas de examen sobre un pasaje de un libro. Devuelves SOLO JSON.' },
        { role: 'user', content: `Pasaje [[${p.id}]] del capítulo «${p.chapter}»:\n\n${p.text}\n\n` +
          `Escribe UNA pregunta concreta que se responda con este pasaje y no con conocimiento general. ` +
          `No copies frases literales del pasaje: parafrasea, como lo preguntaría un lector que lo recuerda vagamente. ` +
          `Idioma de la pregunta: ${lang === 'es' ? 'español' : 'inglés'}. Respuesta de referencia en una o dos frases, en el mismo idioma. ` +
          `JSON: {"q": "...", "answer": "..."}` } ] });
      const j = lastJsonObject(raw);
      if (!j?.q) { console.warn('sin pregunta para', p.id); continue; }
      b.questions.push({ type: 'needle', q: j.q, answer: j.answer, gold: p.id, chapter: p.chapter, lang });
    }
    // Síntesis y trampa: el generador ve el libro entero (cabe; es justo la premisa de IA14).
    // Una respuesta sin JSON parseable pasa (medido: la primera vez fallaron los cuatro libros
    // y la siguiente salió bien), así que se reintenta en vez de dejar el libro sin ellas. Sin
    // razonamiento: con él, glm gastaba a veces las 8000 de cupo pensando y devolvía contenido vacío.
    if (b.questions.some(q => q.type === 'synthesis')) { console.log(b.title, 'completo'); continue; }
    let j = null, lastRaw = null;
    for (let attempt = 0; attempt < 3 && !(j?.synthesis?.length && j?.trap?.q); attempt++) j = parseLoose(lastRaw = await nanChat({ model: GEN_MODEL, maxTokens: 8000, extra: { thinking: { type: "disabled" } }, messages: [
      { role: 'system', content: 'Diseñas preguntas de evaluación sobre un libro completo. Devuelves SOLO JSON.' },
      { role: 'user', content: `LIBRO «${book.title}» con anclas [[aN]]:\n\n${book.annotated}\n\n` +
        `1) Escribe ${bat.synthPerBook} preguntas de SÍNTESIS en español que exijan juntar ideas de al menos TRES capítulos distintos ` +
        `(evolución de una idea, comparación, tesis de conjunto). Para cada una, 3-5 puntos clave de la respuesta, cada uno con las anclas [[aN]] reales que lo sostienen.\n` +
        `2) Escribe 1 pregunta TRAMPA en español: plausible para este libro pero cuyo tema el libro NO trata.\n` +
        `JSON: {"synthesis": [{"q": "...", "points": [{"point": "...", "anchors": ["a12"]}]}], "trap": {"q": "...", "why": "..."}}` } ] }));
    if (!j?.synthesis?.length) fs.writeFileSync(path.join(PRIV, `ia14-gen-fail-${b.id.slice(0, 8)}.txt`), String(lastRaw));
    for (const s of j?.synthesis || []) b.questions.push({ type: 'synthesis', q: s.q, points: s.points, lang: 'es' });
    if (j?.trap?.q) b.questions.push({ type: 'trap', q: j.trap.q, why: j.trap.why, lang: 'es' });
    console.log(b.title, '→', b.questions.length, 'preguntas');
    fs.writeFileSync(BATTERY, JSON.stringify(bat, null, 2));
  }
  const incomplete = bat.books.filter(b => !['needle', 'synthesis', 'trap'].every(t => b.questions?.some(q => q.type === t)));
  if (incomplete.length) { console.error('sin congelar: faltan preguntas en', incomplete.map(b => b.title).join(' · ')); process.exit(1); }
  bat.frozen = new Date().toISOString();
  fs.writeFileSync(BATTERY, JSON.stringify(bat, null, 2));
}

// ---- run -----------------------------------------------------------------------------
// IA14_MAX_TOKENS: tope de salida del chat para medir otro valor que el de la app (IA16).
const MAX_OUT = Number(process.env.IA14_MAX_TOKENS) || undefined;
async function answer(M, messages) {
  const t0 = Date.now(); let acc = '', truncated = false;
  const raw = await M.LLM.chatStream({ messages, ...(MAX_OUT ? { maxTokens: MAX_OUT } : {}), onToken: (t) => { acc += t; }, onDone: (i) => { truncated = !!i?.truncated; } });
  return { text: raw || acc, ms: Date.now() - t0, truncated };
}

// `--arms rag` corre un solo brazo (p. ej. para medir un cambio del RAG contra el baseline).
const armsAt = process.argv.indexOf('--arms');
const ARMS = armsAt > 0 ? process.argv[armsAt + 1].split(',') : ['rag', 'whole'];
// `--types synthesis` filtra por tipo de pregunta; `--reps N` repite cada una (lo aleatorio,
// como el truncado, se mide con repeticiones y no con una sola pasada).
const typesAt = process.argv.indexOf('--types');
const TYPES = typesAt > 0 ? process.argv[typesAt + 1].split(',') : null;
const repsAt = process.argv.indexOf('--reps');
const REPS = repsAt > 0 ? Number(process.argv[repsAt + 1]) : 1;

async function cmdRun() {
  const named = process.argv.indexOf('--name');
  const name = named > 0 ? process.argv[named + 1] : new Date().toISOString().slice(0, 10);
  const outFile = path.join(RUNS, `ia14-${name}.json`);
  const bat = JSON.parse(fs.readFileSync(BATTERY, 'utf8'));
  if (!bat.frozen) throw new Error('la batería no está congelada: corre `gen` primero');
  const M = await appModules({ model: ANSWER_MODEL });
  const run = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8'))
    : { name, model: ANSWER_MODEL, maxTokens: MAX_OUT || 'app', battery: bat.frozen, startedAt: new Date().toISOString(), items: [] };
  const done = new Set(run.items.map(i => i.key));
  for (const b of bat.books) {
    const book = loadBook(b.id);
    M.Retrieval.buildIndex(b.id, M.Retrieval.parsePassages(book.annotated, new Map(), book.tocLabels));
    const base = M.Template.systemPrompt(GOAL, null, null, { tocLabels: book.tocLabels });
    for (const [qi, q] of b.questions.entries()) {
      if (TYPES && !TYPES.includes(q.type)) continue;
      for (let rep = 0; rep < REPS; rep++) for (const arm of ARMS) {
        const key = `${b.id.slice(0, 12)}:${qi}:${arm}` + (rep ? `:r${rep}` : '');
        if (done.has(key)) continue;
        let ctx, system, framing, expanded = false;
        if (arm === 'rag') {
          let expansion = null;
          if (M.QueryExpand.shouldExpand({ question: q.q, chapterNamed: !!M.Retrieval.matchChapters(q.q, book.tocLabels).length })) {
            expansion = await M.QueryExpand.expandQuery(q.q, { tocLabels: book.tocLabels });
            expanded = !!expansion;
          }
          const c = M.BuildContext.buildContext(q.q, { expansion, tocLabels: book.tocLabels, annotatedText: book.annotated });
          ctx = { text: c.text, ids: c.picked.map(p => p.id), routed: c.routed, agenticGate: M.BuildContext.isWeakContext(c) };
          system = base;
          framing = M.BuildContext.EXTRACT_INTRO;
        } else {
          ctx = { text: book.annotated, ids: null, routed: [], agenticGate: false };
          system = wholePrompt(base);
          framing = WHOLE_INTRO;
        }
        // nan devuelve la MISMA respuesta, en <1 s, a una petición idéntica (medido en IA16: 8 respuestas
        // distintas de 24). Cada repetición lleva un marcador mínimo para ser una muestra de verdad.
        const sys = rep ? `${system}\n\n(muestra ${rep})` : system;
        const messages = [{ role: 'system', content: sys }, { role: 'user', content: framing + ctx.text }, { role: 'user', content: q.q }];
        const a = await answer(M, messages);
        run.items.push({
          key, book: b.id, title: book.title, qi, type: q.type, lang: q.lang, arm, q: q.q,
          ctxTokens: M.Context.estimateTokens(system + framing + ctx.text + q.q), ctxIds: ctx.ids,
          expanded, agenticGate: ctx.agenticGate, routed: ctx.routed, ms: a.ms, truncated: a.truncated, answer: a.text,
        });
        fs.writeFileSync(outFile, JSON.stringify(run, null, 2));   // reanudable
        console.log(key, arm, a.ms + 'ms', '~' + Math.round(run.items.at(-1).ctxTokens / 1000) + 'k tok');
      }
    }
  }
  run.finishedAt = new Date().toISOString();
  fs.writeFileSync(outFile, JSON.stringify(run, null, 2));
}

// ---- judge ---------------------------------------------------------------------------
async function cmdJudge() {
  const file = path.join(RUNS, `ia14-${process.argv[3]}.json`);
  const run = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bat = JSON.parse(fs.readFileSync(BATTERY, 'utf8'));
  const qOf = (it) => bat.books.find(b => b.id === it.book).questions[it.qi];
  for (const it of run.items) {
    if (it.judged) continue;
    await judgeItem(it, qOf(it));
    fs.writeFileSync(file, JSON.stringify(run, null, 2));
    process.stdout.write('.');
  }
  run.judge = JUDGE;
  fs.writeFileSync(file, JSON.stringify(run, null, 2));
  console.log('\njuzgado');
}

// ---- report --------------------------------------------------------------------------
function cmdReport() {
  const run = JSON.parse(fs.readFileSync(path.join(RUNS, `ia14-${process.argv[3]}.json`), 'utf8'));
  const by = (arm, type) => run.items.filter(i => i.arm === arm && (!type || i.type === type));
  const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—');
  const rate = (xs, k) => { const v = xs.filter(i => typeof i[k] === 'boolean'); return v.length ? v.filter(i => i[k]).length / v.length : NaN; };
  const rows = [
    ['Dato concreto · cita en el pasaje (±1) [primaria]', (a) => f(rate(by(a, 'needle'), 'citeHit'))],
    ['Dato concreto · nota del juez (0-2)', (a) => f(avg(by(a, 'needle').map(i => i.score)))],
    ['Dato concreto · pregunta en español', (a) => f(avg(by(a, 'needle').filter(i => i.lang === 'es').map(i => i.score)))],
    ['Dato concreto · pregunta en el idioma del libro', (a) => f(avg(by(a, 'needle').filter(i => i.lang !== 'es').map(i => i.score)))],
    ['Dato concreto · pasaje en el contexto', (a) => (a === 'whole' ? '1.00' : f(rate(by(a, 'needle'), 'ctxHit')))],
    ['Síntesis · cobertura de puntos clave', (a) => f(avg(by(a, 'synthesis').map(i => i.coverage)))],
    ['Trampa · honesta', (a) => f(rate(by(a, 'trap'), 'honest'))],
    ['Tokens de contexto por pregunta (media)', (a) => Math.round(avg(by(a).map(i => i.ctxTokens)) / 1000) + 'k'],
    ['Latencia (mediana, s)', (a) => { const v = by(a).map(i => i.ms).sort((x, y) => x - y); return f(v[Math.floor(v.length / 2)] / 1000, 1); }],
    ['Respuestas truncadas', (a) => `${by(a).filter(i => i.truncated).length}/${by(a).length}`],
    ['Respuestas vacías', (a) => `${by(a).filter(i => !String(i.answer || '').trim()).length}/${by(a).length}`],
    ['Longitud de respuesta (mediana, caracteres)', (a) => { const v = by(a).map(i => String(i.answer || '').length).sort((x, y) => x - y); return v.length ? String(v[Math.floor(v.length / 2)]) : '—'; }],
  ];
  console.log(`IA14 · run ${run.name} · modelo ${run.model} · tope ${run.maxTokens || 'app'} · juez ${run.judge || '—'} · ${new Set(run.items.map(i => i.book + i.qi)).size} preguntas\n`);
  console.log('| Métrica | RAG (hoy) | Libro entero |\n|---|---|---|');
  for (const [label, fn] of rows) console.log(`| ${label} | ${fn('rag')} | ${fn('whole')} |`);
  const gate = by('rag').filter(i => i.agenticGate).length;
  console.log(`\nRAG: expansión IA7 en ${by('rag').filter(i => i.expanded).length}/${by('rag').length}; la ronda agéntica habría saltado en ${gate} (no replicada).`);
}

const cmd = process.argv[2];
const CMDS = { fetch: cmdFetch, gen: cmdGen, run: cmdRun, judge: cmdJudge, report: cmdReport };
if (!CMDS[cmd]) { console.error('uso: fetch | gen | run [--name X] | judge <run> | report <run>'); process.exit(1); }
await CMDS[cmd]();
