// Estudio por voz desde el MCP: review_cards con modo (spoken · written), respuesta y veredicto;
// get_deck con solo lo que toca hoy; get_passage por ancla; y la guía servida como skill
// (extensión io.modelcontextprotocol/skills, revisión 2026-07-28) y como prompt, sin romper a los
// clientes que siguen en `initialize` (Claude Code, Hermes, claude.ai).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from '../src/index.js';
import { env as baseEnv, ORIGIN } from './harness.mjs';
import * as C from '../../../app/js/sync/sync-crypto.js';
import { BOOK_1, buildLayoutFiles } from '../../../mcp/test/helpers/dataset.mjs';
import { buildTextFiles } from '../../../app/js/sync/book-text-build.js';

const LICENSE = 'BKRD-TEST-0001';
const DECK_UID = 'deck-voz';
const BOOK_PATH = `bookreader/books/${BOOK_1.id}.json`;
const DAY = 86400000;
const META = (v = '2026-07-28') => ({ 'io.modelcontextprotocol/protocolVersion': v, 'io.modelcontextprotocol/clientInfo': { name: 't', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} });

function call(e, method, path, { body, token, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (body !== undefined && !(body instanceof Uint8Array)) { body = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
  return worker.fetch(new Request('https://sync.test' + path, { method, body, headers: h }), e);
}

function bookText() {
  const lines = [];
  const chapters = [];
  let n = 0;
  for (const title of ['Chapter 7. Replication', 'Chapter 8. Transactions']) {
    lines.push('', '## ' + title);
    chapters.push({ title, from: 'a' + n });
    for (let i = 0; i < 40; i++) {
      lines.push(`[[a${n}]] Paragraph ${i} of ${title} has exactly ten words in it ok.`);
      n++;
    }
  }
  const f = buildTextFiles(lines.join('\n'), chapters, { bookId: BOOK_1.id, title: BOOK_1.title, segVersion: 6 });
  const dir = `bookreader/text/${BOOK_1.id}/`;
  return {
    [`bookreader/text/${BOOK_1.id}.json`]: JSON.stringify(f.toc),
    [dir + 'search.txt']: f.search,
    ...Object.fromEntries(f.parts.map((p, i) => [dir + 'p' + i + '.txt', p])),
  };
}

const today = (tz) => Math.floor((Date.now() - tz * 60000) / DAY);

function files() {
  const out = { ...buildLayoutFiles(), ...bookText() };
  const book = JSON.parse(JSON.stringify(out[BOOK_PATH]));
  const t = today(-60);
  const srs = (due, reps = 2) => ({ reps, lapses: 0, interval: 3, due, lastReview: Date.now() - 4 * DAY, stability: 3, difficulty: 5 });
  book.decks = [{
    id: 9, uid: DECK_UID, bookId: BOOK_1.id, name: 'DDIA 8', scope: 'Chapter 8', cardType: 'basic', createdAt: 1, updatedAt: 1,
    cards: [
      { uid: 'futura', type: 'basic', front: 'F', back: 'f', updatedAt: 1, srs: srs(t + 5) },
      { uid: 'nueva', type: 'basic', front: 'N', back: 'n', updatedAt: 1 },
      { uid: 'hoy', type: 'basic', front: 'H', back: 'h', updatedAt: 1, srs: srs(t), src: 'a45' },
      { uid: 'atrasada', type: 'basic', front: 'A', back: 'a', updatedAt: 1, srs: srs(t - 3) },
      { uid: 'fallada', type: 'basic', front: 'R', back: 'r', updatedAt: 1, srs: { reps: 0, lapses: 1, interval: 0, due: t - 1, lastReview: Date.now() - DAY, stability: 0.4, difficulty: 7 } },
      { uid: 'susp', type: 'basic', front: 'S', back: 's', updatedAt: 1, suspended: true, srs: srs(t - 9) },
      { uid: 'borrada', deleted: true, updatedAt: 1 },
    ],
  }];
  out[BOOK_PATH] = book;
  return out;
}

async function seeded() {
  const e = baseEnv({ DATA_QUOTA_BYTES: String(10 * 1024 * 1024), MAX_BYTES: String(10 * 1024 * 1024) });
  const raw = C.generateKey();
  const k = await C.importKeys(raw);
  const { token: session } = await (await call(e, 'POST', '/v1/sync-token', { body: { license: LICENSE }, headers: { Origin: ORIGIN } })).json();
  for (const [path, content] of Object.entries(files())) {
    const pid = await C.pathId(k, path);
    const body = new Uint8Array(await (await C.encrypt(k, pid, typeof content === 'string' ? content : JSON.stringify(content))).arrayBuffer());
    const res = await call(e, 'PUT', '/v1/o/' + pid, { body, token: session, headers: { 'X-Name': await C.encryptName(k, path), 'X-Kind': 'data', 'Content-Length': String(body.length) } });
    assert.equal(res.status, 200);
  }
  const readBook = async () => {
    const pid = await C.pathId(k, BOOK_PATH);
    const res = await call(e, 'GET', '/v1/o/' + pid, { token: session });
    return { etag: res.headers.get('ETag'), book: JSON.parse(await C.decryptText(k, pid, await res.blob())) };
  };
  const token = async (scopes) => (await (await call(e, 'POST', '/v1/mcp-tokens', {
    token: session, body: { name: 'Voz', key: C.b64url(raw), license: LICENSE, scopes },
  })).json()).token;
  return { e, readBook, token };
}

let n = 0;
async function rpc(e, token, method, params, headers = {}) {
  const res = await call(e, 'POST', '/mcp', { token, headers, body: { jsonrpc: '2.0', id: ++n, method, ...(params !== undefined ? { params } : {}) } });
  return res.json();
}
async function tool(e, token, name, args) {
  const r = (await rpc(e, token, 'tools/call', { name, arguments: args })).result;
  return { isError: !!r.isError, text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) };
}

// ---- review_cards con modo ----------------------------------------------------------------

test('review_cards mode spoken: respuesta, veredicto y comentario llegan al registro de intentos', async () => {
  const s = await seeded();
  const rw = await s.token(['write', 'text']);
  const at = Date.now() - 30000;
  const r = await tool(s.e, rw, 'review_cards', {
    bookId: BOOK_1.id, deckUid: DECK_UID, tzOffset: -60,
    reviews: [
      { uid: 'hoy', rating: 'hard', at, latencyMs: 9000, reviewId: 'v-1', mode: 'spoken', answer: '  que dos médicos se van a la vez ', verdict: 'partial', comment: 'Falta que cada uno leyó el estado del otro.' },
      { uid: 'atrasada', rating: 'good', at, reviewId: 'v-2', mode: 'written', answer: 'a', verdict: 'good' },
    ],
  });
  assert.equal(r.isError, false, r.text);
  assert.deepEqual(r.json.reviewed.map((x) => x.mode), ['spoken', 'written']);
  assert.match(r.json.reviewed[0].dueDate, /^\d{4}-\d{2}-\d{2}$/);
  const { book } = await s.readBook();
  const a = book.attempts.find((x) => x.uid === 'v-1');
  assert.equal(a.mode, 'spoken');
  assert.equal(a.answer, 'que dos médicos se van a la vez');
  assert.equal(a.verdict, 'partial');
  assert.equal(a.comment, 'Falta que cada uno leyó el estado del otro.');
  assert.equal(a.grade, 'hard');
  const w = book.attempts.find((x) => x.uid === 'v-2');
  assert.equal(w.mode, 'written');
  assert.ok(!('comment' in w), 'sin comment, el campo no aparece');

  const stats = await tool(s.e, rw, 'get_attempts', { bookId: BOOK_1.id, deckUid: DECK_UID });
  const sp = stats.json.summary.byMode.spoken;
  assert.equal(sp.attempts, 1);
  assert.equal(sp.correct, 0, 'con veredicto manda el veredicto: partial no es acierto');
  assert.match(sp.note, /voz/);
  assert.equal(stats.json.summary.byMode.written.correct, 1);
  const row = stats.json.attempts.find((x) => x.mode === 'spoken');
  assert.equal(row.answer, 'que dos médicos se van a la vez');
  assert.equal(row.comment, 'Falta que cada uno leyó el estado del otro.');
  const only = await tool(s.e, rw, 'get_attempts', { bookId: BOOK_1.id, mode: 'spoken' });
  assert.equal(only.json.attempts.length, 1);
});

test('review_cards: dry_run con spoken no escribe; sin campos nuevos el registro es el de siempre', async () => {
  const s = await seeded();
  const rw = await s.token(['write']);
  const { etag } = await s.readBook();
  const dry = await tool(s.e, rw, 'review_cards', { bookId: BOOK_1.id, deckUid: DECK_UID, dry_run: true, reviews: [{ uid: 'hoy', rating: 'good', mode: 'spoken', answer: 'x', verdict: 'good', comment: 'Bien.' }] });
  assert.equal(dry.json.applied, false);
  assert.equal((await s.readBook()).etag, etag);
  await tool(s.e, rw, 'review_cards', { bookId: BOOK_1.id, deckUid: DECK_UID, reviews: [{ uid: 'hoy', rating: 'good', reviewId: 'r-0' }] });
  const a = (await s.readBook()).book.attempts.find((x) => x.uid === 'r-0');
  assert.deepEqual(Object.keys(a).sort(), ['answer', 'arm', 'asked', 'bookId', 'cardHash', 'cardUid', 'deckUid', 'exact', 'grade', 'latencyMs', 'mode', 'prevInterval', 'ts', 'uid', 'verdict']);
  assert.equal(a.mode, 'reveal');
  assert.equal(a.answer, null);
  assert.equal(a.verdict, null);
});

test('review_cards: answer/verdict sin modo que responda, modo o veredicto inválidos → error sin escribir', async () => {
  const s = await seeded();
  const rw = await s.token(['write']);
  const { etag } = await s.readBook();
  for (const rv of [
    { uid: 'hoy', rating: 'good', answer: 'x' },
    { uid: 'hoy', rating: 'good', mode: 'reveal', verdict: 'good' },
    { uid: 'hoy', rating: 'good', mode: 'voz' },
    { uid: 'hoy', rating: 'good', mode: 'spoken', verdict: 'bien' },
    { uid: 'hoy', rating: 'good', mode: 'spoken', answer: 'x'.repeat(2001) },
  ]) {
    const r = await tool(s.e, rw, 'review_cards', { bookId: BOOK_1.id, deckUid: DECK_UID, reviews: [rv] });
    assert.ok(r.isError, JSON.stringify(rv));
  }
  assert.equal((await s.readBook()).etag, etag);
});

// ---- get_deck dueOnly ---------------------------------------------------------------------

test('get_deck dueOnly: vencidas (la más atrasada primero) y luego nuevas; sin futuras ni suspendidas', async () => {
  const s = await seeded();
  const t = await s.token(undefined);
  const r = await tool(s.e, t, 'get_deck', { bookId: BOOK_1.id, deckUid: DECK_UID, dueOnly: true, tzOffset: -60 });
  assert.equal(r.isError, false, r.text);
  // La fallada (reps 0 tras un «otra vez», pero con lastReview) está reaprendiendo: va con las vencidas.
  assert.deepEqual(r.json.cards.map((c) => c.uid), ['atrasada', 'fallada', 'hoy', 'nueva']);
  assert.equal(r.json.study.due, 3);
  assert.equal(r.json.study.new, 1);
  assert.equal(r.json.study.today, today(-60));
  assert.equal(r.json.deckCards, 6);
  assert.equal(r.json.cards[2].srs.dueDate, new Date(today(-60) * DAY).toISOString().slice(0, 10));
  const lim = await tool(s.e, t, 'get_deck', { bookId: BOOK_1.id, deckUid: DECK_UID, dueOnly: true, tzOffset: -60, limit: 1 });
  assert.deepEqual(lim.json.cards.map((c) => c.uid), ['atrasada']);
  assert.equal(lim.json.truncated, true);
  // Sin dueOnly, como siempre: todo el mazo vivo, en su orden (y ahora con dueDate).
  const all = await tool(s.e, t, 'get_deck', { bookId: BOOK_1.id, deckUid: DECK_UID });
  assert.deepEqual(all.json.cards.map((c) => c.uid), ['futura', 'nueva', 'hoy', 'atrasada', 'fallada', 'susp']);
  assert.ok(!('study' in all.json));
});

// ---- get_passage --------------------------------------------------------------------------

test('get_passage: el pasaje y sus vecinos del mismo capítulo, hasta ~words palabras', async () => {
  const s = await seeded();
  const t = await s.token(['text']);
  const r = await tool(s.e, t, 'get_passage', { bookId: BOOK_1.id, src: '[[a45]]', words: 50 });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.json.src, 'a45');
  assert.equal(r.json.chapterTitle, 'Chapter 8. Transactions');
  assert.match(r.json.passage, /^Paragraph 5 of Chapter 8/);
  assert.ok(r.json.words <= 50 && r.json.words >= 37, String(r.json.words));   // 13 palabras por pasaje: 3
  assert.match(r.json.text, /\[\[a45\]\]/);
  // Al principio del capítulo no se cuela el anterior.
  const first = await tool(s.e, t, 'get_passage', { bookId: BOOK_1.id, src: 'a40', words: 60 });
  assert.equal(first.json.from, 'a40');
  assert.match(first.json.text, /^\[\[a40\]\]/);
  const def = await tool(s.e, t, 'get_passage', { bookId: BOOK_1.id, src: 'a10' });
  assert.ok(def.json.words > 250 && def.json.words <= 300, String(def.json.words));
  assert.ok((await tool(s.e, t, 'get_passage', { bookId: BOOK_1.id, src: 'a999' })).isError);
  assert.ok((await tool(s.e, t, 'get_passage', { bookId: BOOK_1.id, src: 'capítulo' })).isError);
  const noText = await s.token(['write']);
  assert.match((await tool(s.e, noText, 'get_passage', { bookId: BOOK_1.id, src: 'a1' })).text, /Tool desconocida/);
});

// ---- Protocolo: skills y prompts ----------------------------------------------------------

const SKILL = 'skill://bookreader/estudio-por-voz/SKILL.md';

test('initialize (clientes de antes): la misma versión y además prompts, resources y la extensión de skills', async () => {
  const s = await seeded();
  const t = await s.token(undefined);
  for (const v of ['2025-06-18', '2025-11-25', '2024-11-05']) {
    const r = (await rpc(s.e, t, 'initialize', { protocolVersion: v, capabilities: {}, clientInfo: { name: 'c', version: '1' } })).result;
    assert.equal(r.protocolVersion, v);
    assert.deepEqual(r.capabilities.tools, { listChanged: false });
    assert.ok(r.capabilities.prompts && r.capabilities.resources);
    assert.deepEqual(r.capabilities.extensions['io.modelcontextprotocol/skills'], {});
    assert.match(r.instructions, /estudio-por-voz/);
    assert.ok(!('resultType' in r), 'a un cliente de antes no se le cambia la forma');
  }
  const tl = (await rpc(s.e, t, 'tools/list')).result;
  assert.ok(!('resultType' in tl) && !('ttlMs' in tl));
});

test('2026-07-28: server/discover, resultType en todo, ttlMs/cacheScope en lo cacheable y -32022 con otra versión', async () => {
  const s = await seeded();
  const t = await s.token(undefined);
  const d = (await rpc(s.e, t, 'server/discover', { _meta: META() })).result;
  assert.equal(d.resultType, 'complete');
  assert.ok(d.supportedVersions.includes('2026-07-28') && d.supportedVersions.includes('2025-06-18'));
  assert.deepEqual(d.capabilities.extensions, { 'io.modelcontextprotocol/skills': {} });
  assert.ok(d.capabilities.resources);
  assert.equal(d._meta['io.modelcontextprotocol/serverInfo'].name, 'bookreader');
  assert.ok(d.ttlMs > 0 && d.cacheScope === 'private');
  const tl = (await rpc(s.e, t, 'tools/list', { _meta: META() })).result;
  assert.equal(tl.resultType, 'complete');
  assert.equal(tl.cacheScope, 'private');
  const call = (await rpc(s.e, t, 'tools/call', { _meta: META(), name: 'list_books', arguments: {} })).result;
  assert.equal(call.resultType, 'complete');
  assert.ok(!('ttlMs' in call));
  const bad = await rpc(s.e, t, 'tools/list', { _meta: META('1900-01-01') });
  assert.equal(bad.error.code, -32022);
  assert.equal(bad.error.data.requested, '1900-01-01');
  assert.ok(bad.error.data.supported.includes('2026-07-28'));
});

test('skills/list, skills/get y resources/read: el manifiesto casa con los bytes servidos', async () => {
  const s = await seeded();
  const t = await s.token(undefined);
  const list = (await rpc(s.e, t, 'skills/list', { _meta: META() })).result;
  assert.equal(list.resultType, 'complete');
  assert.ok(list.ttlMs > 0 && list.cacheScope === 'public');
  const sk = list.skills.find((x) => x.uri === SKILL);
  assert.ok(sk, JSON.stringify(list.skills));
  assert.equal(sk.frontmatter.name, 'estudio-por-voz');
  assert.equal(sk.uri.split('/').at(-2), sk.frontmatter.name, 'el último segmento es el name');
  assert.equal(sk.resources.length, 1);
  const read = (await rpc(s.e, t, 'resources/read', { _meta: META(), uri: SKILL })).result;
  assert.equal(read.contents[0].mimeType, 'text/markdown');
  const bytes = Buffer.from(read.contents[0].text, 'utf8');
  assert.equal(sk.resources[0].size, bytes.length);
  assert.equal(sk.resources[0].digest, 'sha256:' + createHash('sha256').update(bytes).digest('hex'));
  assert.match(read.contents[0].text, /^---\nname: estudio-por-voz\ndescription: "/);
  for (const w of ['next_cards', 'nextCursor', 'get_passage', 'mode: "spoken"', 'review_cards', 'verdict']) assert.ok(read.contents[0].text.includes(w), w);
  const got = (await rpc(s.e, t, 'skills/get', { _meta: META(), uri: SKILL })).result;
  assert.deepEqual(got.skill, sk);
  assert.equal((await rpc(s.e, t, 'skills/get', { _meta: META(), uri: 'skill://bookreader/otra/SKILL.md' })).error.code, -32602);
  assert.equal((await rpc(s.e, t, 'resources/read', { uri: 'skill://bookreader/otra/SKILL.md' })).error.code, -32602);
  // Un cliente de antes ve la skill como recurso normal.
  const res = (await rpc(s.e, t, 'resources/list')).result.resources;
  assert.deepEqual(res.map((r) => r.uri), [SKILL]);
  assert.deepEqual((await rpc(s.e, t, 'resources/templates/list')).result.resourceTemplates, []);
});

test('prompts/list y prompts/get: el mismo texto que la skill, con el libro si se pasa', async () => {
  const s = await seeded();
  const t = await s.token(undefined);
  const list = (await rpc(s.e, t, 'prompts/list')).result.prompts;
  assert.deepEqual(list.map((p) => p.name), ['estudio-por-voz']);
  assert.equal(list[0].arguments[0].required, false);
  const p = (await rpc(s.e, t, 'prompts/get', { name: 'estudio-por-voz', arguments: { libro: 'DDIA cap. 8' } })).result;
  assert.equal(p.messages[0].role, 'user');
  assert.match(p.messages[0].content.text, /Hoy quiero repasar: DDIA cap\. 8\./);
  const skill = (await rpc(s.e, t, 'resources/read', { uri: SKILL })).result.contents[0].text;
  assert.ok(skill.endsWith((await rpc(s.e, t, 'prompts/get', { name: 'estudio-por-voz' })).result.messages[0].content.text));
  assert.equal((await rpc(s.e, t, 'prompts/get', { name: 'nada' })).error.code, -32602);
});

test('skills/list, skills/get y resources/read llevan resultType, ttlMs y cacheScope aunque no haya versión en _meta', async () => {
  const s = await seeded();
  const t = await s.token(undefined);
  const check = (r, label) => {
    assert.equal(r.resultType, 'complete', label);
    assert.ok(Number.isInteger(r.ttlMs) && r.ttlMs > 0, label);
    assert.ok(['public', 'private'].includes(r.cacheScope), label);
  };
  for (const headers of [{}, { 'MCP-Protocol-Version': '2026-07-28' }, { 'MCP-Protocol-Version': '2025-06-18' }]) {
    const label = JSON.stringify(headers);
    check((await rpc(s.e, t, 'skills/list', {}, headers)).result, 'skills/list ' + label);
    check((await rpc(s.e, t, 'skills/get', { uri: SKILL }, headers)).result, 'skills/get ' + label);
    check((await rpc(s.e, t, 'resources/read', { uri: SKILL }, headers)).result, 'resources/read ' + label);
  }
  // Solo con la cabecera 2026-07-28 (sin _meta): el resto de métodos también pasan a la forma nueva.
  const tl = (await rpc(s.e, t, 'tools/list', {}, { 'MCP-Protocol-Version': '2026-07-28' })).result;
  assert.equal(tl.resultType, 'complete');
  assert.equal(tl.cacheScope, 'private');
  // Con la cabecera de un cliente de antes, tools/list sigue igual que siempre.
  const old = (await rpc(s.e, t, 'tools/list', {}, { 'MCP-Protocol-Version': '2025-06-18' })).result;
  assert.ok(!('resultType' in old) && !('ttlMs' in old));
});
