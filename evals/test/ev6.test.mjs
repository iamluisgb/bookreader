// EV6 · El arnés de preguntas a la biblioteca, sin red ni libros reales. Todo el contenido es inventado.
//   npm run test:evals
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../lib.mjs';
import { call } from '../ia10-f5/mcp.mjs';
import { WHOLE_INTRO, appModules, downloadBook, parseUsage, sumUsage, wholePrompt } from '../ask.mjs';
import { FORMAT, STRATEGIES, armOf, buildReport, citeStats, fromIa10Text, indexWithChapter, readQuestions } from '../ev6-lib.mjs';

const M = await appModules({ model: 'simulado', lang: 'es' });
const { Retrieval, BuildContext: BC } = M;

// Backup sintético con la forma de app/js/backup.js.
const msg = (convoId, ts, role, content, extra = {}) => ({ id: ts, uid: `u${ts}`, convoId, role, content, ts, ...extra });
const backup = () => ({
  format: 'bookreader-backup', version: 1, localStorage: { theme: 'dark' },
  ai: {
    books: [{ id: 'libro-a', title: 'Manual de faros' }, { id: 'libro-b', title: 'Vientos' }],
    convos: [
      { id: 'c1', bookId: 'libro-a', goal: 'Aprobar el examen', templateId: 'resumen' },
      { id: 'c2', bookId: 'libro-b' }, { id: 'c3', bookId: 'libro-b', deleted: true },
    ],
    messages: [
      msg('c1', 3, 'user', 'Sobre este fragmento del libro:\n«la lente gira»\n\n¿Por qué gira así?'),
      msg('c1', 1, 'user', '¿Cómo se enciende un faro?'),
      msg('c1', 2, 'assistant', 'Con la lámpara [[a1]].'),
      msg('c1', 4, 'user', 'Explícame · «la lente gira»'),
      msg('c1', 5, 'user', 'Página 12 · Explícame el contenido de esta página'),
      msg('c1', 6, 'user', 'Zona 1 · p. 3 + Zona 2 · p. 3 · ¿cómo se relacionan?'),
      msg('c1', 7, 'user', 'gracias'),
      msg('c1', 8, 'user', '¿cómo se  enciende un FARO?'),
      msg('c2', 9, 'user', 'What makes the wind change direction?'),
      msg('c2', 10, 'assistant', 'Sin conexión.', { offline: true }),
      msg('c2', 11, 'user', '¿Y qué pasa de noche?'),
      msg('c3', 12, 'user', '¿Esto ya no cuenta?'),
      msg('perdida', 13, 'user', '¿De qué libro era esto?'),
    ],
  },
});

test('backup: solo las preguntas que escribió el lector, en orden y con su contexto', () => {
  const { questions, skipped } = readQuestions(backup());
  assert.deepEqual(questions.map(q => q.q), ['¿Cómo se enciende un faro?', '¿Por qué gira así?', 'What makes the wind change direction?', '¿Y qué pasa de noche?']);
  const ref = questions[1];
  assert.equal(ref.ref, 'la lente gira');
  assert.equal(ref.bookTitle, 'Manual de faros');
  assert.equal(ref.goal, 'Aprobar el examen');
  assert.deepEqual(ref.history.map(m => m.role), ['user', 'assistant']);
  // Lo respondido sin conexión no entra en el historial, como en la app.
  assert.deepEqual(questions[3].history.map(m => m.content), ['What makes the wind change direction?']);
  assert.deepEqual(skipped, { 'acción de la app': 1, 'con captura': 2, 'menos de 3 palabras': 1, repetida: 1, 'conversación borrada': 1, 'sin conversación': 1 });
});

test('backup en inglés: el fragmento adjunto y las acciones se reconocen igual', () => {
  const b = backup();
  b.ai.messages = [
    msg('c1', 1, 'user', 'About this passage from the book:\n“the lens turns”\n\nWhy?'),
    msg('c1', 2, 'user', 'Explain this · “the lens turns”'),
    msg('c1', 3, 'user', 'Page 4 · What is in this figure?'),
  ];
  const { questions, skipped } = readQuestions(b);
  assert.deepEqual(questions.map(q => [q.ref, q.q]), [['the lens turns', 'Why?']]);
  assert.deepEqual(skipped, { 'acción de la app': 1, 'con captura': 1 });
});

test('los ids son estables y la muestra es reproducible y repartida entre libros', () => {
  assert.deepEqual(readQuestions(backup()).questions, readQuestions(backup()).questions);
  const questions = [...Array(20)].map((_, i) => ({ id: `q${i}`, bookId: i < 18 ? 'grande' : 'chico', q: 'una pregunta cualquiera' }));
  const pick = () => readQuestions({ format: FORMAT, questions }, { max: 4 }).questions;
  assert.equal(pick().filter(q => q.bookId === 'chico').length, 2);
  assert.deepEqual(pick(), pick());
});

test('el formato propio se valida y dice qué falla; la batería de IA14 también vale', () => {
  const file = (q) => ({ format: FORMAT, questions: [q] });
  assert.throws(() => readQuestions(file({ id: 'a', q: 'hola' })), /pregunta 1: falta «bookId»/);
  assert.throws(() => readQuestions(file({ id: 'a', bookId: 'b', q: 'x', type: 'needle' })), /necesita «answer» y «gold»/);
  assert.throws(() => readQuestions({ otra: 'cosa' }), /no reconocida/);
  const ia14 = { books: [{ id: 'libro-a', title: 'T', questions: [{ type: 'trap', q: '¿x?', why: 'no lo trata' }] }] };
  assert.equal(readQuestions(ia14).questions[0].bookId, 'libro-a');
});

test('S1: libro entero si cabe en el tope; si no, S0', () => {
  const arms = (tokens) => STRATEGIES.map(s => armOf(s, tokens));
  assert.deepEqual(arms(20000), ['s0', 'whole', 'whole', 's2']);
  assert.deepEqual(arms(25001), ['s0', 's0', 'whole', 's2']);
  assert.deepEqual(arms(60001), ['s0', 's0', 's0', 's2']);
});

const passages = [
  { id: 'a1', chapter: 'Faros', text: 'El comité elige la lámpara y limpia el cristal.' },
  { id: 'a2', chapter: 'Vientos', text: 'La corriente cambia al caer la tarde.' },
  { id: 'a3', chapter: '', text: 'Nota suelta sin capítulo.' },
];

test('S2: el capítulo sirve para buscar y no aparece en el texto del pasaje', () => {
  Retrieval.buildIndex('s0', passages);
  assert.equal(Retrieval.search('faros').length, 0);
  indexWithChapter(Retrieval, 's2', passages);
  assert.deepEqual(Retrieval.search('faros').map(p => [p.id, p.text]), [['a1', passages[0].text]]);
  assert.equal(BC.buildContext('faros', { tocLabels: [] }).text, `## Faros\n[[a1]] ${passages[0].text}`);
});

test('buildContext en Node: sin aciertos devuelve el libro recortado y se marca como débil', () => {
  Retrieval.buildIndex('b', passages);
  const ctx = BC.buildContext('zzz', { tocLabels: ['Faros'], annotatedText: 'x'.repeat(BC.CTX_BUDGET * 4 + 10) });
  assert.equal(ctx.text.length, BC.CTX_BUDGET * 4);
  assert.equal(BC.isWeakContext(ctx), true);
  // Capítulo del lector: entra aunque la pregunta no acierte nada.
  assert.deepEqual(BC.buildContext('zzz', { currentChapter: 'Vientos' }).picked.map(p => p.id), ['a2']);
});

test('libro entero: el prompt cambia de encuadre (si se reescribe en la app, este test avisa)', () => {
  const base = M.Template.systemPrompt('Aprender', null, null, { tocLabels: ['Faros'] });
  const whole = wholePrompt(base);
  assert.match(base, /ÚNICAMENTE en el EXTRACTO/);
  assert.match(whole, /ÚNICAMENTE en el LIBRO COMPLETO/);
  assert.match(whole, /recibes el texto COMPLETO del libro/);
  assert.doesNotMatch(whole, /CONTEXTO RECUPERADO/);
  assert.match(WHOLE_INTRO, /LIBRO COMPLETO/);
});

test('descarga: junta las páginas de un capítulo y deja el texto como lo espera la app', async () => {
  const read = async (tool, a) => {
    if (tool === 'get_toc') return { title: 'T', words: 9, chapters: [{ index: 0, title: null }, { index: 1, title: 'Faros' }] };
    if (a.chapter === 0) return { text: '[[a1]] Portada', nextOffset: null };
    return a.offset ? { text: '[[a3]] Dos', nextOffset: null } : { text: '[[a2]] Uno', nextOffset: 1 };
  };
  const book = await downloadBook('x', read);
  assert.equal(book.annotated, '[[a1]] Portada\n## Faros\n[[a2]] Uno\n[[a3]] Dos');
  assert.deepEqual(Retrieval.parsePassages(book.annotated, new Map(), book.tocLabels).map(p => p.chapter), ['', 'Faros', 'Faros']);
  const ia10 = fromIa10Text({ id: 'x', title: 'T', passages: [{ a: 'a1', ch: 0, chTitle: null, t: 'Portada' }, { a: 'a2', ch: 1, chTitle: 'Faros', t: 'Uno\nmás' }] });
  assert.equal(ia10.annotated, '[[a1]] Portada\n## Faros\n[[a2]] Uno más');
});

test('el cliente del MCP se niega a escribir', async () => {
  await assert.rejects(call('update_books', {}), /solo leen/);
});

test('tokens reales: del streaming y de la respuesta entera; lo que falta se cuenta como desconocido', () => {
  const usage = { prompt_tokens: 100, completion_tokens: 20, completion_tokens_details: { reasoning_tokens: 5 }, prompt_tokens_details: { cached_tokens: 40 } };
  const sse = `data: {"choices":[{"delta":{"content":"a"}}]}\n\ndata: ${JSON.stringify({ choices: [], usage })}\n\ndata: [DONE]\n`;
  const expected = { calls: 1, in: 100, out: 20, cached: 40, reasoning: 5, unknown: 0 };
  assert.deepEqual(parseUsage(sse), expected);
  assert.deepEqual(parseUsage(JSON.stringify({ choices: [], usage })), expected);
  assert.equal(parseUsage('data: [DONE]'), null);
  assert.deepEqual(sumUsage([expected, null]), { ...expected, calls: 2, unknown: 1 });
});

test('tabla: S1 hereda S0 si el libro no cabe, y una pregunta a medias no entra', () => {
  const u = (n) => ({ calls: 1, in: n, out: 10, cached: 0, reasoning: 0, unknown: 0 });
  const item = (qid, arm, bookTokens, input, extra = {}) => ({ key: `${qid}:${arm}`, qid, bookId: qid, type: 'open', arm, bookTokens, ms: 1000, usage: u(input), expansionUsage: arm === 'whole' ? null : u(100), answer: 'x [[a1]]', cites: 1, validCites: 1, citesInContext: 1, fidelity: 4, usefulness: 3, judged: true, ...extra });
  const report = buildReport({ name: 't', model: 'm', items: [
    item('q1', 's0', 50000, 900), item('q1', 's2', 50000, 1900), item('q1', 'whole', 50000, 5000),
    item('q2', 's0', 90000, 900), item('q2', 's2', 90000, 1900),
    item('q3', 's0', 50000, 900),
  ] });
  const row = (label) => report.split('\n').find(l => l.startsWith(`| ${label}`)).split('|').slice(2, -1).map(c => c.trim());
  assert.deepEqual(row('Tokens de entrada'), ['1.000', '1.000', '3.000', '2.000']);
  assert.deepEqual(row('… frente a S0'), ['1,00×', '1,00×', '3,00×', '2,00×']);
  assert.deepEqual(row('Preguntas con el libro entero'), ['0/2', '0/2', '1/2', '0/2']);
  assert.match(report, /Fuera de la tabla: 1 pregunta/);
  assert.match(report, /no para decidir/);
  assert.doesNotMatch(report, /\[\[a1\]\]/);   // la tabla no lleva contenido
});

test('citas: cuenta las inventadas y las que no estaban en el extracto', () => {
  assert.deepEqual(citeStats('[[a1]] [[a1]] [[a2]] [[a9]]', new Set(['a1', 'a2']), ['a1']), { cites: 3, validCites: 2, citesInContext: 1 });
});

test('git ignora los textos, las preguntas y los runs', () => {
  for (const f of ['evals/private/books/x.json', 'evals/private/ev6-questions.json', 'evals/private/bookreader-backup-eval.json', 'evals/runs/ev6-x.json', 'evals/runs/ev6-x.md']) {
    assert.equal(execFileSync('git', ['check-ignore', f], { cwd: ROOT, encoding: 'utf8' }).trim(), f);
  }
});
