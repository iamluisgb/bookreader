import { test, expect } from '@playwright/test';
import { seedProLicense } from './pro-license';
import path from 'path';
import fs from 'fs';
import { openFromStudio } from './studio-nav';

const EPUB_PATH = path.join(__dirname, 'test.epub');

// Flashcards para Anki (feature estrella del plan de lanzamiento): generación con el
// LLM stubbeado (determinista, sin API) + export .txt y round-trip del .apkg (el zip
// generado se reabre con JSZip + sql.js y se consulta la SQLite de verdad).

const CANNED_CARDS = [
  { front: '¿Quién es el padre de Juan Preciado?', back: 'Pedro Páramo.', chapter: 'I' },
  { front: '¿A qué pueblo viaja el narrador?', back: 'A Comala.', chapter: 'I' },
  { front: '¿Qué promesa hace Juan a su madre?', back: 'Ir a Comala a reclamar lo suyo.', chapter: 'II' },
];

// Stub del endpoint del LLM. Simula los dos caminos de la generación por trozos, con una
// semántica realista para el map-reduce: SOLO el primer trozo produce tarjetas — los
// siguientes (su prompt lleva el anti-duplicados "YA EXISTEN") devuelven vacío, como un
// modelo que respeta la consigna de no repetir. Así los tests son deterministas aunque el
// libro se trocee en N llamadas.
// - tools de create_flashcards (no-stream): payload parseable como array → tool_call con
//   las tarjetas (o cards:[] en trozos con "YA EXISTEN"); payload no parseable → respuesta
//   SIN tool_call (proveedor sin function calling → fuerza la escalera al fallback).
// - stream: el payload como texto ('[]' en trozos con "YA EXISTEN").
// Contadores en window.__fc para asertar qué camino se usó.
async function stubLLM(page, content: string, delayMs = 0) {
  await page.evaluate(({ payload, delayMs }) => {
    const real = window.fetch.bind(window);
    (window as any).__fc = { tool: 0, stream: 0, prompts: [] as string[] };
    window.fetch = async (url: any, opts: any) => {
      const u = typeof url === 'string' ? url : url?.url || '';
      if (u.includes('/chat/completions') && opts?.body) {
        if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
        const body = JSON.parse(opts.body);
        const sys = (body.messages || []).find((m: any) => m.role === 'system')?.content || '';
        const later = /YA EXISTEN/.test(sys);   // trozo 2+ del map-reduce
        if (body.stream) {
          (window as any).__fc.stream++;
          const out = later ? '[]' : payload;
          const chunks = [
            `data: ${JSON.stringify({ choices: [{ delta: { content: out }, finish_reason: null }] })}\n\n`,
            'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
            'data: [DONE]\n\n',
          ];
          const s = new ReadableStream({ start(c) { const e = new TextEncoder(); chunks.forEach(x => c.enqueue(e.encode(x))); c.close(); } });
          return new Response(s, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        const isCards = (body.tools || []).some((t: any) => t.function?.name === 'create_flashcards');
        if (isCards) {
          (window as any).__fc.tool++;
          (window as any).__fc.prompts.push(sys);   // para asertar el prompt de cada pasada
          let cards: any = null;
          try { const p = JSON.parse(payload); if (Array.isArray(p)) cards = p; } catch { /* no-array → sin tool_call */ }
          const message = cards
            ? { content: '', tool_calls: [{ id: 'tc1', function: { name: 'create_flashcards', arguments: JSON.stringify({ cards: later ? [] : cards }) } }] }
            : { content: payload };
          return new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: 'LISTO' } }] }), { status: 200 });
      }
      return real(url, opts);
    };
  }, { payload: content, delayMs });
}

// Abre el epub, pasa el onboarding y deja el panel listo (patrón de panel.spec.ts).
async function setup(page, canned = JSON.stringify(CANNED_CARDS), delayMs = 0) {
  await page.goto('/index.html');
  await seedProLicense(page);   // features Pro gateadas (MON2): el test ejercita la feature
  await page.evaluate((k) => {
    localStorage.setItem('bookreader_ai_key', JSON.stringify(k));
    localStorage.setItem('bookreader_flashcards_hint_seen', 'true');   // coach mark aparte
  }, 'test-key');
  await page.reload();
  await stubLLM(page, canned, delayMs);

  const fc = page.waitForEvent('filechooser');
  await page.click('.lib-empty .lib-upload');
  await (await fc).setFiles(EPUB_PATH);

  await page.waitForSelector('#ai-toggle:not([disabled])', { timeout: 15000 });
  await page.click('#ai-toggle');
  await page.waitForSelector('.ai-onboarding', { timeout: 5000 });
  await page.click('.ai-ob-tpl[data-tpl="hqa"]');
  await page.fill('#ai-ob-goal', 'memorizar la novela');
  await page.click('#ai-ob-start');
  await expect(page.locator('#ai-status')).toContainText('Listo', { timeout: 30000 });
}

async function generate(page) {
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  await page.click('#fc-generate');
  await expect(page.locator('#ai-flashcards h2')).toContainText('tarjetas', { timeout: 15000 });
}

test('generar muestra la revisión con las tarjetas del modelo (vía function calling)', async ({ page }) => {
  await setup(page);
  await generate(page);
  await expect(page.locator('.fc-item')).toHaveCount(3);
  await expect(page.locator('#ai-flashcards h2')).toHaveText('3 tarjetas');
  await expect(page.locator('.fc-front').first()).toContainText('Juan Preciado');
  // El camino preferente es function calling: hubo tool_calls y CERO llamadas de texto.
  const fc = await page.evaluate(() => (window as any).__fc);
  expect(fc.tool).toBeGreaterThanOrEqual(1);
  expect(fc.stream).toBe(0);
});

// UX #3 · El alcance es un desplegable PROPIO (no <select> nativo): abre, lista opciones y
// deja elegir un capítulo, que se refleja en el botón.
test('el alcance usa un combobox propio y permite elegir capítulo', async ({ page }) => {
  await setup(page);
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  // No hay <select> nativo para el alcance; es un combo propio.
  await expect(page.locator('#fc-scope select')).toHaveCount(0);
  const combo = page.locator('#fc-scope .fc-combo-btn');
  await expect(combo).toContainText('Libro entero');           // por defecto
  await combo.click();
  const opts = page.locator('#fc-scope .fc-combo-list li');
  expect(await opts.count()).toBeGreaterThan(1);               // libro entero + capítulos
  // Elegimos la primera opción de capítulo (índice 1; la 0 es "Libro entero").
  const chapter = await opts.nth(1).textContent();
  await opts.nth(1).click();
  await expect(combo).toContainText((chapter || '').trim());
  await expect(page.locator('#fc-scope .fc-combo-pop')).toBeHidden();
});

// El payload no es un array parseable → el stub responde a tools SIN tool_call (como un
// proveedor sin function calling) → la escalera baja al fallback de texto, cuyo parser
// tolera fences y prosa. Cubre la degradación completa: forzado → auto → texto.
test('proveedor sin tools: la escalera degrada al camino de texto y aún parsea', async ({ page }) => {
  const wrapped = 'Aquí tienes:\n```json\n' + JSON.stringify(CANNED_CARDS.slice(0, 2)) + '\n```\n¡Listo!';
  await setup(page, wrapped);
  await generate(page);
  await expect(page.locator('.fc-item')).toHaveCount(2);
  const fc = await page.evaluate(() => (window as any).__fc);
  expect(fc.tool).toBeGreaterThanOrEqual(1);   // se intentó tools…
  expect(fc.stream).toBeGreaterThanOrEqual(1); // …y se cayó al texto
});

// Funciones puras del map-reduce: troceo por presupuesto y reparto proporcional exacto.
test('buildChunks trocea por presupuesto y allocateCounts reparte con suma exacta', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const F: any = await import('/js/ai/flashcards.js');
    const mk = (i: number, ch: string, words: number) =>
      ({ id: 'a' + i, chapter: ch, text: Array(words).fill('palabra').join(' ') });
    // 5 pasajes de ~100 tokens con presupuesto de 120 → un pasaje por trozo.
    const passages = [mk(1, 'I', 50), mk(2, 'I', 50), mk(3, 'II', 50), mk(4, 'II', 50), mk(5, 'III', 50)];
    const chunks = F.buildChunks(passages, 120);
    const one = F.buildChunks(passages, 100000);            // presupuesto holgado → 1 trozo
    const c10 = F.allocateCounts(chunks, 10);
    const c2 = F.allocateCounts(chunks, 2);                 // menos tarjetas que trozos
    return {
      n: chunks.length,
      oneN: one.length,
      // El trozo que abre capítulo lleva su encabezado y todo pasaje su marcador [[aN]].
      firstHasHeader: chunks[0].text.startsWith('## I'),
      firstHasAnchor: chunks[0].text.includes('[[a1]]'),
      // Un capítulo partido repite su encabezado en la continuación.
      contHasHeader: chunks[1].text.startsWith('## I'),
      sum10: c10.reduce((s: number, x: number) => s + x, 0),
      min10: Math.min(...c10),
      sum2: c2.reduce((s: number, x: number) => s + x, 0),
      max2: Math.max(...c2),
      zeroTotal: F.allocateCounts(chunks, 0),
    };
  });
  expect(r.n).toBe(5);
  expect(r.oneN).toBe(1);
  expect(r.firstHasHeader).toBe(true);
  expect(r.firstHasAnchor).toBe(true);
  expect(r.contHasHeader).toBe(true);
  expect(r.sum10).toBe(10);
  expect(r.min10).toBeGreaterThanOrEqual(1);   // con total ≥ trozos, ninguno queda a 0
  expect(r.sum2).toBe(2);
  expect(r.max2).toBe(1);                       // 1 a los más grandes, 0 al resto
  expect(r.zeroTotal).toEqual([0, 0, 0, 0, 0]);
});

test('quitar una tarjeta y exportar .txt produce el formato de import de Anki', async ({ page }) => {
  await setup(page);
  await generate(page);
  await page.locator('.fc-del').first().click();
  await expect(page.locator('.fc-item')).toHaveCount(2);

  const dl = page.waitForEvent('download');
  await page.click('#fc-txt');
  const download = await dl;
  expect(download.suggestedFilename()).toMatch(/flashcards.*\.txt$/);
  const txt = fs.readFileSync(await download.path(), 'utf8');
  expect(txt).toContain('#separator:tab');
  expect(txt).toContain('#html:true');
  expect(txt).toContain('#notetype column:1');
  expect(txt).toMatch(/#deck:.+/);
  const rows = txt.trim().split('\n').filter(l => !l.startsWith('#'));
  expect(rows.length).toBe(2);                       // la tarjeta quitada NO se exporta
  expect(rows[0].startsWith('Basic\t')).toBe(true);
  expect(rows[0]).toContain('Comala');               // la primera fue eliminada
  expect(rows[0]).toContain('bookreader');           // columna de tags
});

test('exportar .apkg descarga un paquete no vacío', async ({ page }) => {
  await setup(page);
  await generate(page);
  const dl = page.waitForEvent('download');
  await page.click('#fc-apkg');
  const download = await dl;
  expect(download.suggestedFilename()).toMatch(/flashcards.*\.apkg$/);
  const buf = fs.readFileSync(await download.path());
  expect(buf.length).toBeGreaterThan(500);
  expect(buf.subarray(0, 2).toString()).toBe('PK');  // magia zip
  expect(buf.includes(Buffer.from('collection.anki2'))).toBe(true);
});

test('round-trip .apkg: la SQLite interna tiene notas, cards y modelos válidos', async ({ page }) => {
  await page.goto('/index.html');
  test.setTimeout(60000);
  const r = await page.evaluate(async () => {
    const { buildApkg } = await import('/js/ai/anki-export.js');
    const blob = await buildApkg('Libro de prueba', [
      { type: 'basic', front: 'P1 <con> "html"', back: 'R1\nsegunda línea', tags: ['bookreader', 'cap 1'] },
      { type: 'basic', front: 'P2', back: 'R2', tags: [] },
      { type: 'cloze', front: 'La capital de {{c1::Francia}} es {{c2::París}}.', back: 'geografía', tags: ['bookreader'] },
    ]);
    // Reabrir el paquete: unzip (JSZip) + abrir la SQLite (sql.js) y consultarla.
    const zip = await (window as any).JSZip.loadAsync(blob);
    const dbBytes = await zip.file('collection.anki2').async('uint8array');
    const media = await zip.file('media').async('string');
    await new Promise<void>((res, rej) => {
      const s = document.createElement('script');
      s.src = 'vendor/sql-wasm-1.13.0.min.js';
      s.onload = () => res(); s.onerror = () => rej(new Error('no sql.js'));
      document.head.appendChild(s);
    });
    const SQL = await (window as any).initSqlJs({ locateFile: () => 'vendor/sql-wasm-1.13.0.wasm' });
    const db = new SQL.Database(dbBytes);
    const one = (sql: string) => db.exec(sql)[0].values;
    const notes = one('SELECT flds, tags, mid FROM notes ORDER BY id');
    const cardsPerNote = one('SELECT nid, count(*) FROM cards GROUP BY nid ORDER BY nid');
    const col = one('SELECT ver, models, decks FROM col');
    db.close();
    return { media, notes, cardsPerNote, ver: col[0][0], models: JSON.parse(col[0][1]), decks: JSON.parse(col[0][2]) };
  });
  expect(r.media).toBe('{}');
  expect(r.ver).toBe(11);
  expect(r.notes.length).toBe(3);
  expect(r.notes[0][0]).toBe('P1 &lt;con&gt; "html"\x1fR1<br>segunda línea');  // escapado + <br>
  expect(r.notes[0][1]).toBe(' bookreader cap_1 ');                            // tags sin espacios
  // Basic → 1 card por nota; cloze con c1 y c2 → 2 cards.
  expect(r.cardsPerNote.map((x: any) => x[1])).toEqual([1, 1, 2]);
  // El modelo de la nota cloze es el modelo cloze (type 1) y el mazo custom existe.
  const clozeMid = r.notes[2][2];
  expect(r.models[String(clozeMid)].type).toBe(1);
  const deckNames = Object.values(r.decks).map((d: any) => d.name);
  expect(deckNames).toContain('Libro de prueba');
  expect(deckNames).toContain('Default');
});

test('los mazos persisten y se pueden reabrir desde el modal', async ({ page }) => {
  await setup(page);
  await generate(page);
  // Cerrar y reabrir: el mazo generado aparece listado.
  await page.click('#ai-flashcards .ai-ob-close');
  await openFromStudio(page, 'flashcards');
  await expect(page.locator('.fc-deck')).toHaveCount(1);
  await expect(page.locator('.fc-deck-meta').first()).toContainText('3 tarjetas');
  // F3: mini-stats del mazo (todas nuevas: aún sin repasar).
  await expect(page.locator('.fc-deck-meta').nth(1)).toHaveText('3 nuevas · 0 aprendiendo · 0 maduras');
  await page.click('.fc-deck [data-act="review"]');
  await expect(page.locator('.fc-item')).toHaveCount(3);
});

// Regresión: generar por SEGUNDA vez tras "Volver" desde la revisión de la primera (la
// reentrada del modal no debe romperse; se comprobó que el fallo real era del modelo
// reasoning truncando por tokens, no de esta lógica).
//
// Desde P24 F4 la segunda pasada no crea un mazo paralelo: el aviso de duplicado sale
// marcado y AMPLÍA el que ya hay. Con el stub —que respeta el "YA EXISTEN"— no sale
// ninguna tarjeta nueva, y ese final tiene que ser un aviso, no un error.
test('regenerar el mismo alcance amplía el mazo en vez de duplicarlo', async ({ page }) => {
  await setup(page);
  await generate(page);
  await expect(page.locator('.fc-item')).toHaveCount(3);
  await page.locator('#ai-flashcards .ai-ob-back').first().click();   // Volver al setup
  await page.waitForSelector('#fc-generate');
  await expect(page.locator('#fc-merge')).toBeChecked();               // fusionar por defecto
  await page.click('#fc-generate');
  await expect(page.locator('#ai-flashcards h2')).toContainText('tarjetas', { timeout: 15000 });
  await expect(page.locator('.fc-item')).toHaveCount(3);               // ni duplicados ni pérdidas
  await expect(page.locator('#fc-error')).toContainText('ninguna tarjeta');
  const decks = await page.evaluate(async () => (await import('/js/ai/db.js') as any).getAllDecks());
  expect(decks.length).toBe(1);                                        // un mazo, no dos
});

// ---- P20 F1 · Estudiar desde la pantalla de "listo" --------------------------

test('tras generar se puede estudiar sin salir, y el botón dice cuántas encola', async ({ page }) => {
  await setup(page);
  await generate(page);
  const study = page.locator('#fc-study');
  await expect(study).toBeVisible();
  // Recién generadas están TODAS vencidas: el botón lo dice para no meter en una sesión
  // de N por sorpresa.
  await expect(study).toContainText('3');
  await study.click();
  await expect(page.locator('#ai-study')).toBeVisible();
  // Cuál sale primero lo decide el barajado de la cola (P24): basta con que sea una de
  // las generadas.
  const q = (await page.locator('#ai-study .study-q').textContent())!.trim();
  expect(CANNED_CARDS.map(c => c.front)).toContain(q);
  // Al cerrar el repaso se vuelve a la revisión, con el contador ya al día.
  await page.locator('#ai-study .study-flip').click();          // mostrar respuesta
  await page.locator('#ai-study [data-rate="good"]').click();   // una tarjeta superada
  await page.locator('#ai-study .ai-ob-close').click();
  await expect(page.locator('.fc-item')).toHaveCount(3);
  await expect(page.locator('#fc-study')).toContainText('2');
});

// ---- P20 F4 · La generación sobrevive al cierre del modal --------------------

test('cerrar el modal no cancela la generación: el chip la recoge al terminar', async ({ page }) => {
  await setup(page, JSON.stringify(CANNED_CARDS), 400);   // lenta a propósito
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  await page.click('#fc-generate');
  await expect(page.locator('#fc-generate .ai-typing')).toBeVisible();

  // El lector se va a seguir leyendo: antes esto abortaba el trabajo a medias.
  await page.click('#ai-flashcards .ai-ob-close');
  await expect(page.locator('#ai-flashcards')).toHaveCount(0);

  const chip = page.locator('.ai-taskchip');
  // Mientras se LEE (body.reading) el chip flotante no invade el texto: el estado viaja
  // como punto en el botón del agente. El chip vuelve al salir del lector (mismo contrato
  // que fija jobs.spec.ts).
  await expect(page.locator('body')).toHaveClass(/ai-jobs-unread/, { timeout: 20000 });
  await expect(chip).toBeHidden();
  await page.evaluate(() => document.body.classList.remove('reading'));
  await expect(chip).toContainText('Ver flashcards', { timeout: 20000 });

  // El mazo está en `decks`, ya completo, y el chip reabre directo en la revisión.
  const decks = await page.evaluate(async () => (await import('/js/ai/db.js') as any).getAllDecks());
  expect(decks).toHaveLength(1);
  expect(decks[0].cards).toHaveLength(3);
  await chip.click();
  await expect(page.locator('.fc-item')).toHaveCount(3);
});

test('el mazo no se duplica como artefacto (que ahora sincroniza)', async ({ page }) => {
  await setup(page);
  await generate(page);
  // Jobs persiste su resultado en `artifacts` salvo `persist: false`. Sin eso, cada mazo
  // viajaría DOS veces a todos los dispositivos: una en `decks` y otra aquí.
  const artifacts = await page.evaluate(async () => (await import('/js/ai/db.js') as any).getAll('artifacts'));
  expect(artifacts.filter((a: any) => a.kind === 'flashcards')).toHaveLength(0);
});

// ---- P10 F2 · Fuente citada: cada tarjeta guarda su ancla [[aN]] de origen ----

test('parseCards extrae src y attachSources valida o repesca por BM25', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const F: any = await import('/js/ai/flashcards.js');
    const cards = F.parseCards(JSON.stringify([
      { front: 'q1', back: 'r1', chapter: 'I', src: 'a3' },        // válido tal cual
      { front: 'q2', back: 'r2', chapter: 'I', src: '[[a9]]' },    // con corchetes → se limpia
      { front: 'q3', back: 'r3', chapter: 'II', src: 'zeta' },     // inventado → se descarta
      { front: 'q4', back: 'r4', chapter: '' },                    // sin src
    ]), 'basic');
    // Repesca: BM25 stubbeado; q3 debe preferir el pasaje de SU capítulo (II), no el top-1.
    const attached = F.attachSources(cards, {
      validIds: new Set(['a3', 'a9']),
      search: () => [{ id: 'a50', chapter: 'X' }, { id: 'a60', chapter: 'II' }],
    });
    return { parsed: cards.map((c: any) => c.src), attached: attached.map((c: any) => c.src) };
  });
  expect(r.parsed).toEqual(['a3', 'a9', '', '']);
  expect(r.attached).toEqual(['a3', 'a9', 'a60', 'a50']);
});

test('parseCards tolera razonamiento con [[aN]] y rescata tarjetas de una respuesta truncada', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const F: any = await import('/js/ai/flashcards.js');
    // Modelo reasoning: <think> con corchetes [[a5]] ANTES del array real. El parser ingenuo
    // (indexOf('[')) cogería desde dentro del razonamiento → basura; el nuevo se ancla a "front".
    const reasoned = '<think>Miraré los pasajes [[a5]] y [[a9]] para decidir…</think>\n' +
      '[{"front":"q1","back":"r1","chapter":"I","src":"a5"},{"front":"q2","back":"r2","chapter":"I","src":"a9"}]';
    // Truncada: 2 objetos completos + un tercero cortado a media cadena (sin cerrar). Se salvan 2.
    const truncated = '[{"front":"c1","back":"r1"},{"front":"c2","back":"r2"},{"front":"c3","ba';
    // Sin nada aprovechable → [] (no lanza).
    return {
      reasoned: F.parseCards(reasoned, 'basic').map((c: any) => [c.front, c.src]),
      truncated: F.parseCards(truncated, 'basic').map((c: any) => c.front),
      empty: F.parseCards('Lo siento, no puedo generar tarjetas.', 'basic'),
      nullish: F.parseCards('', 'basic'),
    };
  });
  expect(r.reasoned).toEqual([['q1', 'a5'], ['q2', 'a9']]);
  expect(r.truncated).toEqual(['c1', 'c2']);       // el tercero, cortado, se descarta
  expect(r.empty).toEqual([]);
  expect(r.nullish).toEqual([]);
});

test('el mazo generado persiste con ancla de origen por tarjeta (repesca real)', async ({ page }) => {
  // Las tarjetas del stub NO traen src → la repesca BM25 sobre el índice real del epub
  // debe asignar un ancla existente a cada una (pipeline completo de generación).
  await setup(page);
  await generate(page);
  const srcs = await page.evaluate(async () => {
    const DB: any = await import('/js/ai/db.js');
    const decks = await DB.getAllDecks();
    return decks[0].cards.map((c: any) => c.src);
  });
  expect(srcs).toHaveLength(3);
  for (const s of srcs) expect(s).toMatch(/^a\d+$/);
});

test('anchorSupported y attachSources con textOf: vetan anclas que no respaldan la tarjeta', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const F: any = await import('/js/ai/flashcards.js');
    const P: Record<string, string> = {
      a1: 'Pedro Páramo le dijo a Fulgor Sedano que la tierra de Galileo pronto sería suya, con deuda o sin ella.',
      a2: 'Víctor movió el alfil y anunció jaque. La partida de ajedrez se alargó hasta que cerraron el Casino.',
    };
    const card = {
      front: '¿Qué advertencia recibe Galileo sobre su tierra?',
      back: 'Que aunque la crea suya, todo será de Pedro Páramo; Fulgor irá a cobrar.',
      chapter: 'Pedro Páramo', src: 'a2',   // ancla VÁLIDA pero de otra escena
    };
    const textOf = (id: string) => P[id];
    const attached = F.attachSources([card], {
      validIds: new Set(['a1', 'a2']),
      // BM25 stubbeado: devuelve primero la escena equivocada, luego la buena.
      search: () => [{ id: 'a2', chapter: 'Pedro Páramo' }, { id: 'a1', chapter: 'Pedro Páramo' }],
      textOf,
    });
    const none = F.attachSources([card], {
      validIds: new Set(['a2']),
      search: () => [{ id: 'a2', chapter: 'Pedro Páramo' }],   // solo hay pasajes que NO respaldan
      textOf,
    });
    return {
      supportedGood: F.anchorSupported(card, P.a1),
      supportedBad: F.anchorSupported(card, P.a2),
      neutralNoText: F.anchorSupported(card, ''),          // sin texto: no veta
      rescued: attached[0].src,                             // veta a2 y repesca a1
      honest: none[0].src,                                  // sin pasaje que respalde → sin ancla
    };
  });
  expect(r.supportedGood).toBe(true);
  expect(r.supportedBad).toBe(false);
  expect(r.neutralNoText).toBe(true);
  expect(r.rescued).toBe('a1');
  expect(r.honest).toBe('');
});

// IA8 · Rotación ponderada por relevancia al objetivo (scores de atenuación).
test('scopeRotation: capítulos relevantes muestrean al doble; sin scores, uniforme', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const F: any = await import('/js/ai/flashcards.js');
    const lists = [
      { ch: 'Relevante', passages: ['r1', 'r2', 'r3', 'r4'] },
      { ch: 'Paja', passages: ['p1', 'p2', 'p3', 'p4'] },
    ];
    const uniform = F.scopeRotation(lists, null);
    const weighted = F.scopeRotation(lists, { 'Relevante': 0.9, 'Paja': 0.1 });
    // Simular 1 ronda de la rotación: qué pasajes entran.
    const round = (rot: any[]) => {
      const picked: string[] = [];
      for (const st of rot) { const p = st.passages[st.i]; if (p) { st.i++; picked.push(p); } }
      return picked;
    };
    return {
      uniformLen: uniform.length,
      weightedLen: weighted.length,
      round1: round(weighted),           // Relevante avanza 2 por ronda (cursor compartido)
      sharedCursor: weighted[0] === weighted[1],   // las dos entradas son el MISMO estado
    };
  });
  expect(r.uniformLen).toBe(2);
  expect(r.weightedLen).toBe(3);
  expect(r.round1).toEqual(['r1', 'r2', 'p1']);
  expect(r.sharedCursor).toBe(true);
});

// ---- WU5e · Menú multi-tipo + generación de tarjetas visuales ----------------

// El stub de visuales envuelve al de flashcards: las llamadas de las familias visuales
// (herramienta create_occlusion_cards y lote de diagramas) se responden aquí; todo lo
// demás cae al stub original.
async function stubVisualLLM(page) {
  await page.evaluate(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (url: any, opts: any) => {
      const u = typeof url === 'string' ? url : url?.url || '';
      if (u.includes('/chat/completions') && opts?.body) {
        const body = JSON.parse(opts.body);
        const sys = (body.messages || []).find((m: any) => m.role === 'system')?.content || '';
        // Familia oclusión: tool-call con una tarjeta sobre la etiqueta de la figura sembrada.
        if ((body.tools || []).some((t: any) => t.function?.name === 'create_occlusion_cards')) {
          const message = {
            content: '',
            tool_calls: [{
              id: 'tc-occ',
              function: {
                name: 'create_occlusion_cards',
                arguments: JSON.stringify({
                  cards: [{
                    occludedLabel: 'Productor',
                    question: '¿Quién envía los mensajes en la figura?',
                    contextFact: 'El productor envía mensajes y el consumidor los recibe.',
                  }],
                }),
              },
            }],
          };
          return new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
        }
        // Familia diagrama: lote de un diagrama con nodo objetivo válido (pasa sanitizeSvg).
        if (/"diagrams":\s*\[/.test(sys)) {
          const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 200">'
            + '<rect class="d-box" x="10" y="10" width="120" height="40"/>'
            + '<text class="d-txt" x="30" y="35">Productor</text>'
            + '<rect class="d-box" id="nodo-respuesta" x="200" y="10" width="120" height="40"/>'
            + '<text class="d-txt" x="220" y="35">?</text></svg>';
          const out = JSON.stringify({
            diagrams: [{
              concept: 'flujo de mensajes',
              svg,
              answerNodeId: 'nodo-respuesta',
              question: '¿Qué componente recibe los mensajes?',
              contextFact: 'Los mensajes pasan por la cola antes de llegar.',
            }],
          });
          const chunks = [
            `data: ${JSON.stringify({ choices: [{ delta: { content: out }, finish_reason: null }] })}\n\n`,
            'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
            'data: [DONE]\n\n',
          ];
          const s = new ReadableStream({ start(c) { const e = new TextEncoder(); chunks.forEach(x => c.enqueue(e.encode(x))); c.close(); } });
          return new Response(s, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
      }
      return real(url, opts);
    };
  });
}

// Siembra UNA figura con labels ya presentes (cero llamadas de visión) y devuelve su clave.
async function seedFigure(page, bookId: string) {
  return page.evaluate(async (bk) => {
    const F: any = await import('/js/ai/figures.js');
    const canvas = document.createElement('canvas');
    canvas.width = 120;
    canvas.height = 80;
    const c = canvas.getContext('2d');
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 120, 80);
    c.fillStyle = '#333333';
    c.fillRect(10, 20, 60, 24);
    return F.saveFigure({
      bookId: bk,
      page: 3,
      rect: { x: 0.1, y: 0.2, w: 0.5, h: 0.3 },
      dataUrl: canvas.toDataURL('image/jpeg', 0.8),
      labels: [{ text: 'Productor', bbox: { x: 10, y: 20, w: 60, h: 24 } }],
      caption: 'p. 3',
      source: 'epub',
      width: 120,
      height: 80,
    });
  }, bookId);
}

async function currentBookId(page): Promise<string> {
  return page.evaluate(async () => {
    const L: any = await import('/js/library/store.js');
    const books = await L.getAllBooks();
    return books[0]?.id || null;
  });
}

// El menú multi-tipo: checkboxes de texto (basic/cloze) + grupo de visuales. Sin ningún
// tipo marcado (texto ni visual) el botón está deshabilitado; una familia visual lo
// habilita y volver a marcar un tipo de texto lo mantiene habilitado.
test('el menú multi-tipo habilita generar solo con algún tipo elegido', async ({ page }) => {
  await setup(page);
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  // WU1: los tipos de texto son checkboxes; el radio "solo visuales" ya no existe.
  await expect(page.locator('input[name="fc-type"]')).toHaveCount(2);
  await expect(page.locator('input[name="fc-type"][type="checkbox"]')).toHaveCount(2);
  await expect(page.locator('input[name="fc-type"][value="none"]')).toHaveCount(0);
  await expect(page.locator('input[name="fc-vtype"]')).toHaveCount(3);
  await page.uncheck('input[name="fc-type"][value="basic"]');
  await expect(page.locator('#fc-generate')).toBeDisabled();
  await page.check('input[name="fc-type"][value="cloze"]');
  await expect(page.locator('#fc-generate')).toBeEnabled();
  await page.uncheck('input[name="fc-type"][value="cloze"]');
  await page.check('input[name="fc-vtype"][value="diagram"]');
  await expect(page.locator('#fc-generate')).toBeEnabled();
  await expect(page.locator('#fc-vhint')).toBeVisible();
  await page.check('input[name="fc-type"][value="basic"]');
  await expect(page.locator('#fc-generate')).toBeEnabled();
});

// Generación visual end to end: figura sembrada con labels (sin visión), oclusión +
// diagrama, mazo mixto en IndexedDB con una tarjeta de cada familia.
test('generar con visuales produce un mazo mixed con oclusión y diagrama', async ({ page }) => {
  await setup(page);
  await stubVisualLLM(page);
  const bookId = await currentBookId(page);
  const figKey = await seedFigure(page, bookId);
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  await page.uncheck('input[name="fc-type"][value="basic"]');   // solo visuales (sin radio "none")
  await page.check('input[name="fc-vtype"][value="occlusion"]');
  await page.check('input[name="fc-vtype"][value="diagram"]');
  await page.click('#fc-generate');
  await expect(page.locator('#ai-flashcards h2')).toContainText('tarjetas', { timeout: 30000 });
  const decks = await page.evaluate(async () => (await import('/js/ai/db.js') as any).getAllDecks());
  expect(decks).toHaveLength(1);
  expect(decks[0].cardType).toBe('mixed');
  const cards = decks[0].cards;
  const occ = cards.find((c: any) => c.type === 'occlusion');
  const dia = cards.find((c: any) => c.type === 'diagram');
  expect(occ).toBeDefined();
  expect(occ.figureKey).toBe(figKey);
  expect(occ.bbox).toEqual({ x: 10, y: 20, w: 60, h: 24 });
  expect(dia).toBeDefined();
  expect(dia.svg).toContain('<svg');
});

// Solo oclusión y sin figuras posibles: el job FALLA con el mensaje explícito (no un
// mazo vacío hecho pasar por éxito).
test('oclusión sin figuras disponibles falla con el mensaje de figuras ausentes', async ({ page }) => {
  await setup(page);
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  await page.uncheck('input[name="fc-type"][value="basic"]');   // solo oclusión, sin texto
  await page.check('input[name="fc-vtype"][value="occlusion"]');
  await page.click('#fc-generate');
  await expect(page.locator('#fc-error')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#fc-error')).toHaveText(
    'No se encontraron figuras en este libro, así que no hay tarjetas de oclusión que generar.');
});

// ---- WU1/WU3 · Multi-tipo de texto: dos pasadas + arbitraje ------------------

// Stub para las pasadas de TEXTO con multi-tipo: responde a create_flashcards con tantas
// tarjetas como pide el prompt ("Genera EXACTAMENTE N"), del tipo que pide la pasada (el
// prompt cloze lleva la sintaxis {{c1::}}). Entregar el cupo completo mantiene el déficit
// en cero, así la suma de cupos pedidos por pasada es exactamente splitQuota. Registra
// cada prompt de sistema en window.__fcText.prompts para asertar reparto, arbitraje y
// anti-duplicados cruzado.
async function stubTextLLM(page) {
  await page.evaluate(() => {
    const real = window.fetch.bind(window);
    (window as any).__fcText = { prompts: [] as string[], seq: 0 };
    window.fetch = async (url: any, opts: any) => {
      const u = typeof url === 'string' ? url : url?.url || '';
      if (u.includes('/chat/completions') && opts?.body) {
        const body = JSON.parse(opts.body);
        if ((body.tools || []).some((t: any) => t.function?.name === 'create_flashcards')) {
          const sys = (body.messages || []).find((m: any) => m.role === 'system')?.content || '';
          (window as any).__fcText.prompts.push(sys);
          const ask = parseInt((sys.match(/Genera EXACTAMENTE (\d+) tarjetas/) || [])[1] || '0', 10);
          const cloze = /sintaxis cloze de Anki/.test(sys);
          const seq = ++(window as any).__fcText.seq;
          const cards = Array.from({ length: ask }, (_, i) => cloze
            ? { front: `El dato número {{c1::${seq}-${i + 1}}} queda oculto en el texto.`, back: 'aclaración cloze' }
            : { front: `¿Qué afirma el pasaje ${seq} sobre el punto ${i + 1}?`, back: 'respuesta breve' });
          const message = { content: '', tool_calls: [{ id: 'tc' + seq, function: { name: 'create_flashcards', arguments: JSON.stringify({ cards }) } }] };
          return new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
        }
      }
      return real(url, opts);
    };
  });
}

// UI: dos checkboxes de texto, sin radio "solo visuales", botón bloqueado sin selección
// y hint de reparto 8/7 con total 15 y ambos tipos marcados.
test('WU1 UI: checkboxes de texto, sin radio "solo visuales" y hint de reparto 8/7', async ({ page }) => {
  await setup(page);
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  await expect(page.locator('input[name="fc-type"]')).toHaveCount(2);
  await expect(page.locator('input[name="fc-type"][value="none"]')).toHaveCount(0);
  // Con ambos tipos y total 15, el hint muestra el reparto (resto al primero del orden).
  await page.check('input[name="fc-type"][value="cloze"]');
  await page.selectOption('#fc-count', '15');
  await expect(page.locator('#fc-split')).toContainText('15 en total · 8 P→R + 7 Cloze');
  // Con un solo tipo de texto el hint no aplica.
  await page.uncheck('input[name="fc-type"][value="cloze"]');
  await expect(page.locator('#fc-split')).toBeHidden();
});

// Dos pasadas: una por tipo de texto, en orden estable (basic antes que cloze), y el mazo
// queda etiquetado 'mixed' con una tarjeta de cada tipo en IndexedDB.
test('WU1: con basic + cloze se corren dos pasadas y el mazo queda mixed', async ({ page }) => {
  await setup(page);
  await stubTextLLM(page);
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  await page.check('input[name="fc-type"][value="cloze"]');
  await page.click('#fc-generate');
  await expect(page.locator('#ai-flashcards h2')).toContainText('tarjetas', { timeout: 30000 });
  const { prompts } = await page.evaluate(() => (window as any).__fcText);
  expect(prompts.length).toBeGreaterThan(0);
  // Una pasada por tipo: todas las pasadas basic van antes que las cloze (orden estable).
  const kinds = prompts.map((p: string) => (/sintaxis cloze de Anki/.test(p) ? 'cloze' : 'basic'));
  expect(kinds.filter((k: string) => k === 'basic').length).toBeGreaterThan(0);
  expect(kinds.filter((k: string) => k === 'cloze').length).toBeGreaterThan(0);
  expect((kinds as string[]).join(',')).toMatch(/^basic(,basic)*,cloze(,cloze)*$/);
  const decks = await page.evaluate(async () => (await import('/js/ai/db.js') as any).getAllDecks());
  expect(decks).toHaveLength(1);
  expect(decks[0].cardType).toBe('mixed');
  const types = decks[0].cards.map((c: any) => c.type);
  expect(types).toContain('basic');
  expect(types).toContain('cloze');
});

// Anti-duplicados CRUZADO: el primer prompt de la pasada cloze lleva los frentes que la
// pasada basic ya produjo (bloque "YA EXISTEN"), para no repetir el mismo concepto.
test('WU1: la segunda pasada recibe los frentes de la primera como anti-duplicados', async ({ page }) => {
  await setup(page);
  await stubTextLLM(page);
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  await page.check('input[name="fc-type"][value="cloze"]');
  await page.click('#fc-generate');
  await expect(page.locator('#ai-flashcards h2')).toContainText('tarjetas', { timeout: 30000 });
  const { prompts } = await page.evaluate(() => (window as any).__fcText);
  const firstCloze = prompts.findIndex((p: string) => /sintaxis cloze de Anki/.test(p));
  expect(firstCloze).toBeGreaterThan(0);                     // hubo una pasada basic antes
  const front = '¿Qué afirma el pasaje 1 sobre el punto 1?'; // frente que produjo la pasada 1
  expect(prompts[firstCloze]).toContain('YA EXISTEN');
  expect(prompts[firstCloze]).toContain(front);
});

// Arbitraje de formato (WU3): con ambos tipos, CADA pasada lleva la cláusula nombrando el
// formato de la otra.
test('WU3: con dos tipos, cada prompt lleva la cláusula de arbitraje nombrando el otro', async ({ page }) => {
  await setup(page);
  await stubTextLLM(page);
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  await page.check('input[name="fc-type"][value="cloze"]');
  await page.click('#fc-generate');
  await expect(page.locator('#ai-flashcards h2')).toContainText('tarjetas', { timeout: 30000 });
  const { prompts } = await page.evaluate(() => (window as any).__fcText);
  for (const p of prompts) {
    expect(p).toContain('ARBITRAJE DE FORMATO');
    if (/sintaxis cloze de Anki/.test(p)) expect(p).toContain('Pregunta → Respuesta');
    else expect(p).toContain('Cloze (huecos)');
  }
});

// REGRESIÓN del baseline EV5: con UN solo tipo de texto el prompt NO lleva la cláusula y
// conserva la forma de siempre (el baseline se midió con ese prompt exacto).
test('WU3 baseline: con un solo tipo el prompt no lleva la cláusula de arbitraje', async ({ page }) => {
  await setup(page);
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  await page.selectOption('#fc-count', '15');
  await page.click('#fc-generate');
  await expect(page.locator('#ai-flashcards h2')).toContainText('tarjetas', { timeout: 30000 });
  const { prompts } = await page.evaluate(() => (window as any).__fc);
  expect(prompts.length).toBeGreaterThan(0);
  for (const p of prompts) {
    expect(p).not.toContain('ARBITRAJE DE FORMATO');
    expect(p).toContain('pregunta clara y AUTOCONTENIDA');
    expect(p).toContain('Genera EXACTAMENTE');
  }
});

// Reparto del total entre pasadas: con 10 y ambos tipos, cada pasada pide 5 en total
// (suma de los "Genera EXACTAMENTE N" de sus trozos; el stub entrega el cupo completo,
// así el déficit arrastrado es cero).
test('WU1: con total 10 y ambos tipos, cada pasada pide 5 en total', async ({ page }) => {
  await setup(page);
  await stubTextLLM(page);
  await openFromStudio(page, 'flashcards');
  await page.waitForSelector('#ai-flashcards', { timeout: 5000 });
  await page.check('input[name="fc-type"][value="cloze"]');
  await page.selectOption('#fc-count', '10');
  await page.click('#fc-generate');
  await expect(page.locator('#ai-flashcards h2')).toContainText('tarjetas', { timeout: 30000 });
  const { prompts } = await page.evaluate(() => (window as any).__fcText);
  const sumAsked = (ps: string[]) => ps.reduce((s: number, p: string) =>
    s + parseInt((p.match(/Genera EXACTAMENTE (\d+) tarjetas/) || [])[1] || '0', 10), 0);
  const basic = prompts.filter((p: string) => !/sintaxis cloze de Anki/.test(p));
  const cloze = prompts.filter((p: string) => /sintaxis cloze de Anki/.test(p));
  expect(sumAsked(basic)).toBe(5);
  expect(sumAsked(cloze)).toBe(5);
});
