import { test, expect } from '@playwright/test';
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import path from 'path';

// EV6 · Caracterización de `buildContext`: qué extracto del libro llega al modelo en un turno del chat.
//
// Los valores se tomaron con `buildContext` todavía DENTRO de panel.js (main dbf0fdf), capturando la
// petición real del panel, y el módulo extraído (js/ai/build-context.js) tiene que dar lo mismo. Si un
// cambio del retrieval los mueve a propósito, se actualizan con su medida al lado (docs/EVALS.md § EV5).
// Solo se guardan recuentos y huellas: el texto de un libro no se copia en el repo.
const NOVELA = path.join(__dirname, 'test.epub');   // Niebla, de Unamuno (dominio público)
const OREILLY = path.join(__dirname, 'oreilly-like.epub');

type Shape = { passages: number; chars: number; sha: string };
const shape = (text: string): Shape => ({
  passages: (text.match(/\[\[a\d+\]\]/g) || []).length,
  chars: text.length,
  sha: createHash('sha256').update(text).digest('hex').slice(0, 16),
});

// Modelo simulado: la expansión (IA7) devuelve `expansion`; la respuesta, un texto fijo. Guarda el
// extracto de cada petición de respuesta.
async function open(page: any, file: string, expansion: unknown) {
  const contexts: string[] = [];
  await page.route('**/chat/completions', async (route: any) => {
    const body = route.request().postDataJSON() || {};
    const sse = (content: string) => route.fulfill({ status: 200, contentType: 'text/event-stream',
      body: `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n` });
    if (String(body.messages?.[0]?.content).startsWith('Preparas una BÚSQUEDA')) return sse(JSON.stringify(expansion));
    if (body.tools) return route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ choices: [{ message: { content: 'LISTO' }, finish_reason: 'stop' }] }) });
    const ctx = body.messages?.find((m: any) => String(m.content).startsWith('EXTRACTO DEL LIBRO'));
    if (ctx) contexts.push(ctx.content.slice(ctx.content.indexOf('\n\n') + 2));
    return sse('Respuesta mock');
  });
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('bookreader_ai_key', JSON.stringify('test-key'));
    localStorage.setItem('bookreader_ai_base_url', JSON.stringify('https://mock.test/v1'));
    localStorage.setItem('bookreader_ai_auto_extract', 'false');
  });
  await page.reload();
  await page.setInputFiles('#file-input', file);
  await page.click('#ai-toggle');
  await page.click('.ai-ob-quickchat');
  await expect(page.locator('#ai-status')).toContainText('Listo', { timeout: 30000 });
  return {
    contexts,
    ask: async (q: string) => {
      const n = contexts.length;
      await page.fill('#ai-input', q);
      await page.click('#ai-send');
      await expect.poll(() => contexts.length, { timeout: 30000 }).toBe(n + 1);
      await expect(page.locator('#ai-send')).toBeEnabled();
      return shape(contexts[n]);
    },
  };
}

test('el extracto de cada pregunta no cambia (novela, sin capítulos nombrados)', async ({ page }) => {
  const { ask } = await open(page, NOVELA, { terms: ['paraguas', 'perro Orfeo'], hypothetical: 'Augusto pasea sin rumbo por la ciudad.' });
  const out: Record<string, Shape> = {};
  out.conceptual = await ask('¿Quién es Eugenia y qué siente Augusto por ella?');
  out.soloExpansion = await ask('他为什么跟着那个女孩走？');
  // Fragmento adjunto: entra primero y sin expansión.
  await page.evaluate(async () => {
    const P: any = await import('/js/ai/panel.js');
    P.quoteSelection('El uso estropea y hasta destruye toda belleza.');
  });
  out.conFragmento = await ask('¿Qué significa esto?');
  // Capítulo del lector: la novela es un solo capítulo, así que entra casi entera.
  await page.evaluate(async () => {
    const R: any = await import('/js/epub-reader.js');
    const ch = R.getNavigation().toc.filter((t: any) => t.label.trim() === 'Niebla').pop();
    await R.goTo(ch.href);
  });
  await expect.poll(() => page.evaluate(async () => (await import('/js/epub-reader.js' as any)).getCurrentChapterLabel())).toBe('Niebla');
  out.enElCapitulo = await ask('¿Qué hace Víctor Goti?');
  expect(out).toEqual({
    conceptual: { passages: 293, chars: 49398, sha: '4b89da0e8d0206ab' },
    soloExpansion: { passages: 143, chars: 28513, sha: '07c9f06fdae6f7da' },
    conFragmento: { passages: 30, chars: 6582, sha: 'e9b99c00485ef8cf' },
    enElCapitulo: { passages: 1543, chars: 230471, sha: '91b10426d2afb5cf' },
  });
});

test('el extracto de cada pregunta no cambia (libro técnico, capítulo nombrado)', async ({ page }) => {
  const { ask } = await open(page, OREILLY, { terms: ['availability target'], hypothetical: 'An SLO sets the target.' });
  const out: Record<string, Shape> = {};
  out.porNumero = await ask('Resume el capítulo 2');
  out.porTitulo = await ask('Explain the value of reliability');
  out.sinNombrar = await ask('What is an error budget?');
  expect(out).toEqual({
    porNumero: { passages: 49, chars: 23547, sha: '7ef82356e60319ba' },
    porTitulo: { passages: 56, chars: 25774, sha: '865a0dd9f28c8c5c' },
    sinNombrar: { passages: 19, chars: 8608, sha: '0f2c53b46e9aa048' },
  });
});

// El cargador de preguntas del arnés (evals/ev6.mjs) lee el backup que exporta la app. Con uno de
// verdad: si cambia su formato, o la frase con la que se adjunta un fragmento, falla aquí.
test('del backup de la app salen las preguntas del lector, con su fragmento y su historial', async ({ page }) => {
  const { ask } = await open(page, OREILLY, { terms: ['error budget'], hypothetical: 'An error budget.' });
  await ask('What is an error budget?');
  await page.evaluate(async () => (await import('/js/ai/panel.js' as any)).quoteSelection('Reliability is a feature'));
  await ask('¿Qué significa esto?');
  await page.evaluate(async () => (await import('/js/ai/panel.js' as any)).quickAction('explain', 'Reliability is a feature'));
  await expect(page.locator('.ai-msg-assistant')).toHaveCount(3);
  await expect(page.locator('#ai-send')).toBeEnabled();

  const backup = await page.evaluate(async () => (await import('/js/backup.js' as any)).buildBackup());
  // En un Node aparte: Playwright convierte los imports a CommonJS y el arnés es ESM puro.
  const { questions, skipped } = JSON.parse(execFileSync('node', ['--input-type=module', '-e', `
    import { readQuestions } from './evals/ev6-lib.mjs';
    import { text } from 'node:stream/consumers';
    console.log(JSON.stringify(readQuestions(JSON.parse(await text(process.stdin)))));
  `], { cwd: path.join(__dirname, '..'), input: JSON.stringify(backup), encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }));
  expect(questions.map((q: any) => [q.q, q.ref, q.history?.length])).toEqual([
    ['What is an error budget?', undefined, undefined],
    ['¿Qué significa esto?', 'Reliability is a feature', 2],
  ]);
  expect(questions[0].bookId).toMatch(/^[0-9a-f]{64}$/);
  expect(skipped).toEqual({ 'acción de la app': 1 });
});
