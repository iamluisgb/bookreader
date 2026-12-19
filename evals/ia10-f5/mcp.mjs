import { readFileSync } from 'node:fs';
// Cliente del MCP de BookReader para los evals (IA10, IA14, EV6). Solo lectura, en serie y a menos de
// 60 llamadas por minuto, que es el tope del token.
// Token: BOOKREADER_MCP_TOKEN (y BOOKREADER_MCP_URL) o el servidor `bookreader` de ~/.claude.json.
let EP = null;
function endpoint() {
  if (process.env.BOOKREADER_MCP_TOKEN) return { url: process.env.BOOKREADER_MCP_URL || 'https://bookreader-sync.luisgonzalezb93.workers.dev/mcp', headers: { Authorization: 'Bearer ' + process.env.BOOKREADER_MCP_TOKEN } };
  return JSON.parse(readFileSync(process.env.HOME + '/.claude.json', 'utf8')).mcpServers.bookreader;
}
const READ_ONLY = new Set(['list_books', 'get_toc', 'read_chapter', 'search_library', 'search_book', 'search_highlights']);
let last = 0;
export async function call(name, args = {}, attempt = 0) {
  if (!READ_ONLY.has(name)) throw new Error(`los evals solo leen la biblioteca: ${name} no está permitida`);
  EP ||= endpoint();
  const wait = last + 1100 - Date.now(); if (wait > 0) await new Promise((s) => setTimeout(s, wait)); last = Date.now();
  let r, raw;
  try {
    r = await fetch(EP.url, { method: 'POST', headers: { ...EP.headers, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    raw = await r.text();
  } catch (e) { raw = ''; r = { status: 0 }; }
  if (!raw || r.status >= 500 || r.status === 429 || r.status === 0) {
    if (attempt < 5) { await new Promise((s) => setTimeout(s, 2000 * (attempt + 1))); return call(name, args, attempt + 1); }
    return { error: 'http ' + r.status };
  }
  const res = JSON.parse(raw).result || {};
  const text = (res.content || []).map((c) => c.text).join('');
  if (res.isError && /Demasiadas llamadas/.test(text) && attempt < 5) { await new Promise((s) => setTimeout(s, 61000)); return call(name, args, attempt + 1); }
  return res.isError ? { error: text } : { data: JSON.parse(text) };
}
// Igual que `call`, pero lanza si falla: para descargas, donde seguir dejaría un libro a medias.
export async function mcp(name, args) {
  const r = await call(name, args);
  if (r.error) throw new Error(`${name}: ${r.error}`);
  return r.data;
}
