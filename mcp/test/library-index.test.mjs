// IA10 F2 · El índice de la biblioteca (app/js/sync/library-index*.js): lo que construye el
// dispositivo y cómo lo consulta el MCP. Con el proveedor de memoria y libros sintéticos subidos
// como los sube la app (book-text-build.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryProvider } from '../src/providers/memory.mjs';
import { buildTextFiles } from '../../app/js/sync/book-text-build.js';
import { createIndexer } from '../../app/js/sync/library-index.js';
import {
  stem, bookPostings, decodePostings, searchIndex, storePath, blockOf, passageIn, chapterOf,
  manifestPath, MAX_DELTAS, topK, encodeFile, decodeFile, lookup,
} from '../../app/js/sync/library-index-build.js';

const BASE = 'bookreader/';

// Un libro: capítulos de pasajes de relleno, con `topics` repartidos (frase → en qué pasajes).
function book(id, { chapters = 3, perChapter = 40, topics = {}, seed = 1 } = {}) {
  const lines = [];
  const starts = [];
  const filler = ['logs and nodes', 'the river runs north', 'a quiet morning in the city', 'numbers on a page', 'cats sleep all day'];
  let n = 0;
  for (let c = 0; c < chapters; c++) {
    const title = `Chapter ${c + 1} of ${id}`;
    lines.push('', '## ' + title);
    starts.push({ title, from: 'a' + n });
    for (let i = 0; i < perChapter; i++) {
      let text = `Paragraph ${i} about ${filler[(i * seed + c) % filler.length]}.`;
      for (const [phrase, at] of Object.entries(topics)) if (at.includes(n)) text += ' ' + phrase;
      lines.push(`[[a${n}]] ${text}`);
      n++;
    }
  }
  return buildTextFiles(lines.join('\n'), starts, { bookId: id, title: id, segVersion: 6 });
}

function seed(provider, id, files) {
  const dir = `${BASE}text/${id}/`;
  provider.write(`${BASE}text/${id}.json`, JSON.stringify(files.toc));
  provider.write(dir + 'search.txt', files.search);
  files.parts.forEach((p, n) => provider.write(dir + 'p' + n + '.txt', p));
}

const range = (from, to, step = 1) => Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);

const LIBRARY = {
  ddia: book('ddia', { chapters: 4, perChapter: 60, topics: { 'Raft is a consensus algorithm for replicated logs.': [70, 75, 130], 'Leaderless replication with quorums.': range(10, 40, 3) } }),
  graphs: book('graphs', { topics: { 'An ontology defines the classes of a knowledge graph.': [5, 6, 50, 51, 52], 'Ontologies and taxonomies differ.': [90] }, seed: 2 }),
  harness: book('harness', { chapters: 1, perChapter: 30, topics: { 'Evaluating agents needs a harness and evals.': range(0, 30, 3) }, seed: 3 }),
  sre: book('sre', { chapters: 6, perChapter: 80, topics: { 'Agents of change.': [3], 'SLOs and error budgets.': range(100, 300, 7) }, seed: 4 }),
  andes: book('andes', { topics: { 'Atahualpa was captured at Cajamarca.': [12, 13, 80] }, seed: 5 }),
  mesh: book('mesh', { topics: { 'Data mesh: domain ownership of data products.': range(0, 120, 9) }, seed: 6 }),
  ddd: book('ddd', { topics: { 'The ubiquitous language of a bounded context.': range(2, 100, 11), 'Domain ownership.': [40] }, seed: 7 }),
};
const QUERIES = [
  ['ontologies'], ['consensus raft'], ['evaluating agents', 'harness evals'], ['slo error budget'],
  ['atahualpa cajamarca'], ['domain ownership'], ['ubiquitous language'], ['logs nodes'],
];

async function library(ids, { compactAtEnd = false } = {}) {
  const p = createMemoryProvider();
  for (const id of ids) seed(p, id, LIBRARY[id]);
  const ix = createIndexer(p, BASE);
  for (const id of ids) assert.equal(await ix.indexBook(id), true);
  if (compactAtEnd) await ix.compact();
  return { p, ix };
}

const read = (p) => async (path) => (await p.read(path))?.content ?? null;

async function results(p, ix) {
  const m = await ix.manifest();
  const out = [];
  for (const q of QUERIES) {
    const r = await searchIndex(read(p), BASE, m, q);
    out.push(r.books.map((b) => ({ id: b.bookId, score: b.score.toFixed(9), passages: b.passages.map((x) => x.n) })));
  }
  return out;
}

test('raíces: singular y plural casan, en inglés y español', () => {
  for (const [a, b] of [['ontology', 'ontologies'], ['replica', 'replicas'], ['agent', 'agents'], ['evaluate', 'evaluating'],
    ['database', 'databases'], ['node', 'nodes'], ['base', 'based'], ['ontologia', 'ontologias'], ['slo', 'slos']]) {
    assert.equal(stem(a), stem(b), `${a} ≠ ${b}`);
  }
  assert.notEqual(stem('consensus'), stem('consensu'));   // «-us» no es plural
  assert.equal(stem('raft'), 'raft');
});

test('postings: cada término de cada pasaje, con su frecuencia, y vuelta atrás sin pérdidas', () => {
  const { n, avgdl, postings } = bookPostings('a0\t0\tontology ontology graph\na3\t0\tthe graph of ontologies\na9\t1\tnothing here\n');
  assert.equal(n, 3);
  assert.ok(avgdl > 0);
  assert.deepEqual(decodePostings(postings.get('ontology')).map(([id, tf]) => [id, tf]), [[0, 2], [3, 1]]);
  assert.deepEqual(decodePostings(postings.get('graph')).map(([id]) => id), [0, 3]);
  assert.equal(postings.has('the'), false);   // palabras vacías fuera
});

test('construido libro a libro (con compactaciones) ≡ construido de golpe', async () => {
  const ids = Object.keys(LIBRARY);
  assert.ok(ids.length > MAX_DELTAS + 1);
  const a = await library(ids);
  const b = await library(ids, { compactAtEnd: true });
  const ma = await a.ix.manifest();
  assert.ok(ma.gen, 'hubo al menos una compactación');
  assert.ok(ma.deltas.length <= MAX_DELTAS);
  assert.deepEqual((await b.ix.manifest()).deltas, []);
  assert.deepEqual(await results(a.p, a.ix), await results(b.p, b.ix));
});

test('añadir y quitar un libro deja el índice como estaba, y no quedan sus ficheros', async () => {
  const ids = Object.keys(LIBRARY).filter((id) => id !== 'graphs');
  const without = await library(ids, { compactAtEnd: true });
  const { p, ix } = await library([...ids, 'graphs'], { compactAtEnd: true });
  assert.ok((await results(p, ix))[0].some((b) => b.id === 'graphs'));
  await ix.removeBook('graphs');
  assert.deepEqual(await results(p, ix), await results(without.p, without.ix));
  const m = await ix.manifest();
  assert.equal(m.books.graphs, undefined);
  assert.equal(p.paths().includes(storePath(BASE, 'graphs')), false);
  assert.equal(p.paths().includes(storePath(BASE, 'ddia')), true);
  // Solo lo vivo: manifiesto, particiones de la generación actual y almacenes.
  const index = p.paths().filter((x) => x.startsWith(BASE + 'index/'));
  for (const path of index) {
    assert.ok(path === manifestPath(BASE) || path.includes(`/b${m.gen}/`) || path.includes('/s/'), path);
  }
});

test('re-trocear un libro: cuentan sus postings nuevos y no los viejos', async () => {
  const { p, ix } = await library(['ddia', 'andes']);
  const before = await searchIndex(read(p), BASE, await ix.manifest(), 'atahualpa');
  assert.deepEqual(before.books.map((b) => b.bookId), ['andes']);
  seed(p, 'andes', book('andes', { topics: { 'Pizarro reached Tumbes.': [3] }, seed: 5 }));
  await ix.indexBook('andes');
  const m = await ix.manifest();
  assert.deepEqual((await searchIndex(read(p), BASE, m, 'atahualpa')).books, []);
  assert.deepEqual((await searchIndex(read(p), BASE, m, 'pizarro tumbes')).books.map((b) => [b.bookId, b.passages[0].n]), [['andes', 3]]);
});

test('el almacén devuelve el pasaje exacto, con su capítulo, leyendo un solo bloque', async () => {
  const { p, ix } = await library(['ddia']);
  const m = await ix.manifest();
  const meta = m.books.ddia;
  const r = await searchIndex(read(p), BASE, m, 'raft consensus');
  const n = r.books[0].passages[0].n;
  const i = blockOf(meta.store.starts, n);
  const { offsets } = meta.store;
  const [block] = await p.readBlocks(storePath(BASE, 'ddia'), [{ i, count: offsets.length - 1, offset: offsets[i], length: offsets[i + 1] - offsets[i] }]);
  const original = LIBRARY.ddia.parts.join('\n').split('\n').find((l) => l.startsWith(`[[a${n}]] `)).slice(`[[a${n}]] `.length);
  assert.equal(passageIn(block, n), original);
  assert.equal(chapterOf(meta.chapters, n), 'Chapter 2 of ddia');
});

test('ranking: un libro corto que trata el tema gana a uno largo que lo nombra de pasada', async () => {
  const { p, ix } = await library(Object.keys(LIBRARY), { compactAtEnd: true });
  const r = await searchIndex(read(p), BASE, await ix.manifest(), ['evaluating agents']);
  assert.equal(r.books[0].bookId, 'harness');
  assert.ok(r.books.some((b) => b.bookId === 'sre'), 'sre también sale («agents» una vez)');
});

test('una consulta en plural encuentra el singular, y lee pocos ficheros', async () => {
  const { p, ix } = await library(Object.keys(LIBRARY), { compactAtEnd: true });
  const r = await searchIndex(read(p), BASE, await ix.manifest(), ['what do we have on ontologies?']);
  assert.equal(r.books[0].bookId, 'graphs');
  assert.deepEqual(r.terms, ['ontology']);
  assert.equal(r.reads, 1);   // una partición, sin deltas
});

test('topK ≡ ordenar y cortar (con empates, al menor número)', () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let round = 0; round < 200; round++) {
    const size = 1 + Math.floor(rnd() * 60);
    const score = Float64Array.from({ length: size }, () => Math.floor(rnd() * 8) / 8);
    const ns = Array.from({ length: size }, (_, i) => i).sort(() => rnd() - 0.5);
    const k = 1 + Math.floor(rnd() * 6);
    const want = [...ns].sort((a, b) => score[b] - score[a] || a - b).slice(0, k);
    assert.deepEqual(topK(ns, score, k), want);
  }
});

test('un delta con secciones por partición: cada término se encuentra, y vuelve entero al compactar', () => {
  const { postings } = bookPostings(LIBRARY.ddia.search);
  const plain = encodeFile(new Map([['ddia', postings]]));
  const sectioned = encodeFile(new Map([['ddia', postings]]), { sections: true });
  for (const t of postings.keys()) assert.deepEqual(lookup(sectioned, t), lookup(plain, t), t);
  assert.deepEqual(lookup(sectioned, 'zzzz'), []);
  assert.deepEqual(decodeFile(sectioned), decodeFile(plain));
});

test('quitar un libro se lleva también los postings recién escritos, sin esperar a otra compactación', async () => {
  const { p, ix } = await library(['ddia', 'andes', 'mesh']);
  // Todo se acaba de subir: por fecha, el barrido lo respetaría.
  const list = p.list;
  p.list = async (prefix) => (await list(prefix)).map((f) => ({ ...f, modifiedTime: new Date().toISOString() }));
  await ix.removeBook('andes');
  for (const path of p.paths().filter((x) => x.startsWith(BASE + 'index/') && x.endsWith('.txt'))) {
    assert.ok(!(await p.read(path)).content.split('\n')[0].split('\t').includes('andes'), path);
  }
});

test('una baja que no llegó a compactarse se acaba después, aunque no se indexe nada más', async () => {
  const { p, ix } = await library(['ddia', 'andes']);
  const write = p.write;
  p.write = async (path, content) => { if (/\/b[a-z0-9]+\//.test(path)) throw new Error('no cabe'); return write(path, content); };
  await assert.rejects(ix.refresh({ books: [], remote: {}, deleted: new Set(['andes']) }));
  assert.equal(p.paths().includes(storePath(BASE, 'andes')), false, 'el texto de sus pasajes se va aunque falle lo demás');
  assert.equal((await ix.manifest()).dirty, true);
  // Sigue sin caber: se intenta una vez, no en cada sync.
  let tries = 0;
  const failing = p.write;
  p.write = async (path, content) => { tries++; return failing(path, content); };
  await assert.rejects(ix.refresh({ books: [], remote: {}, deleted: new Set(['andes']) }));
  await ix.refresh({ books: [], remote: {}, deleted: new Set(['andes']) });
  assert.equal(tries, 1);
  // Otra sesión (el módulo, recién cargado), ya con sitio.
  p.write = write;
  const again = (await import('../../app/js/sync/library-index.js?otra-sesion')).createIndexer(p, BASE);
  await again.refresh({ books: [], remote: {}, deleted: new Set(['andes']) });
  const m = await again.manifest();
  assert.equal(m.dirty, undefined);
  assert.deepEqual(Object.keys(m.books), ['ddia']);
});

// ---- La app se cierra a mitad de una limpieza (BR-54) ----------------------------------------

const GONE = { books: [], remote: {}, deleted: new Set(['andes']) };
const session = async (io, name) => (await import('../../app/js/sync/library-index.js?' + name)).createIndexer(io, BASE);
const indexFiles = (p) => p.paths().filter((x) => x.startsWith(BASE + 'index/') && x !== manifestPath(BASE));
async function holding(p, id) {
  const out = [];
  for (const path of indexFiles(p)) {
    if (path === storePath(BASE, id)) out.push(path);
    else if (path.endsWith('.txt') && decodeFile((await p.read(path)).content).has(id)) out.push(path);
  }
  return out;
}
// Una generación, dos deltas y todo recién escrito: por fecha no se podría quitar nada.
async function fresh() {
  const { p, ix } = await library(['ddia', 'andes'], { compactAtEnd: true });
  for (const id of ['mesh', 'harness']) { seed(p, id, LIBRARY[id]); await ix.indexBook(id); }
  const list = p.list;
  p.list = async (prefix) => (await list(prefix)).map((f) => ({ ...f, modifiedTime: new Date().toISOString() }));
  return { p, ix };
}
// El proveedor, con las escrituras condicionadas al etag de verdad.
const strict = (p) => ({
  ...p,
  async write(path, content, { ifMatch } = {}) {
    const cur = await p.read(path);
    if (ifMatch ? cur?.etag !== ifMatch : cur) throw Object.assign(new Error('412'), { code: 412 });
    return p.write(path, content);
  },
});

test('la app se cierra en cualquier punto de la limpieza: al reabrir no queda nada del libro borrado', async () => {
  const whole = await fresh();
  await whole.ix.refresh(GONE);
  const expected = await results(whole.p, whole.ix);
  let cuts = 0;
  for (let at = 0; ; at++) {
    const { p } = await fresh();
    let n = 0;
    const step = (f) => async (...a) => { if (n >= at) throw new Error('cerrada'); n++; return f(...a); };
    const closed = { ...p, write: step(p.write), remove: step(p.remove) };
    const done = await (await session(closed, 'corte')).refresh(GONE).then(() => n < at, () => false);
    if (done) break;
    cuts++;
    const again = await session(p, 'reabre' + at);
    await again.refresh({ ...GONE, files: await p.list(BASE) });
    assert.deepEqual(await holding(p, 'andes'), [], 'corte tras ' + at + ' cambios');
    assert.deepEqual(await results(p, again), expected, 'corte tras ' + at + ' cambios');
  }
  assert.ok(cuts > 64, 'cortes probados: ' + cuts);
});

test('dos limpiezas cortadas seguidas: la segunda no olvida lo que dejó la primera', async () => {
  const { p } = await fresh();
  const noRemove = (ids) => ({ ...p, remove: async (path) => { if (!ids.some((id) => path === storePath(BASE, id))) throw new Error('cerrada'); return p.remove(path); } });
  await (await session(noRemove(['andes']), 'uno')).refresh(GONE);
  assert.ok((await holding(p, 'andes')).length);
  const both = { ...GONE, deleted: new Set(['andes', 'mesh']) };
  await (await session(noRemove(['andes', 'mesh']), 'dos')).refresh({ ...both, files: await p.list(BASE) });
  await (await session(p, 'tres')).refresh({ ...both, files: await p.list(BASE) });
  assert.deepEqual([...await holding(p, 'andes'), ...await holding(p, 'mesh')], []);
});

test('sin restos que quitar, abrir solo lee el manifiesto', async () => {
  const { p, ix } = await fresh();
  await ix.refresh(GONE);
  const files = await p.list(BASE);
  const calls = [];
  const spy = Object.fromEntries(['list', 'read', 'write', 'remove', 'writeBlocks'].map((k) => [k, async (...a) => { calls.push(k); return p[k](...a); }]));
  await (await session(spy, 'limpia')).refresh({ ...GONE, files });
  assert.deepEqual(calls, ['read']);
});

test('quitar los restos no toca lo que otro equipo está escribiendo, aunque lleve horas', async () => {
  for (const other of ['compactar', 'indexar']) {
    const { p } = await fresh();
    p.list = async (prefix) => p.paths().filter((x) => x.startsWith(prefix)).map((path) => ({ path, etag: '', modifiedTime: '2020-01-01T00:00:00.000Z' }));
    const io = strict(p);
    await (await session({ ...io, remove: async (path) => { if (path !== storePath(BASE, 'andes')) throw new Error('cerrada'); return p.remove(path); } }, 'a' + other)).refresh(GONE);
    assert.ok((await holding(p, 'andes')).length);
    // El otro equipo se para justo antes de cambiar el manifiesto: lo suyo aún no lo nombra nadie.
    let reached, go;
    const hit = new Promise((r) => { reached = r; });
    const gate = new Promise((r) => { go = r; });
    const slow = { ...io, write: async (path, ...a) => { if (path === manifestPath(BASE)) { reached(); await gate; } return io.write(path, ...a); } };
    const ix2 = await session(slow, 'b' + other);
    if (other === 'indexar') seed(p, 'graphs', LIBRARY.graphs);
    const before = p.paths();
    const job = other === 'compactar' ? ix2.compact() : ix2.indexBook('graphs');
    await hit;
    const theirs = p.paths().filter((x) => !before.includes(x));
    assert.ok(theirs.length);
    await (await session(io, 'c' + other)).refresh({ ...GONE, files: await p.list(BASE) });
    assert.deepEqual(theirs.filter((x) => !p.paths().includes(x)), []);
    assert.deepEqual(await holding(p, 'andes'), []);
    go();
    await job;
    const ids = ['ddia', 'mesh', 'harness', ...(other === 'indexar' ? ['graphs'] : [])];
    const ref = await library(ids, { compactAtEnd: true });
    assert.deepEqual(await results(p, ix2), await results(ref.p, ref.ix), other);
  }
});
