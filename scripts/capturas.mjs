#!/usr/bin/env node
// capturas.mjs — Las capturas de la ayuda, desde la app real.
//
// Receta de las capturas de docs-help/*/assets/capturas: servidor de test en
// local, libros de muestra de assets/muestra (dominio público), tema claro, 2× y el
// idioma de la ayuda para la que se captura. Sin esto guardado, la siguiente
// ronda de capturas cuesta una tarde de arqueología.
//
//   node scripts/capturas.mjs <lang> <shot> <salida.png>
//
//   lang:  es | en
//   shot:  agente | sync | biblioteca | estanterias | repaso | studio
//
// Con salida .webp, la convierte el propio Chromium (calidad 0,82, como `cwebp -q 82`): no hace
// falta cwebp en la máquina.

/* global document, Image */
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';

const root = resolve(new URL('..', import.meta.url).pathname);
const PORT = 8977;

const lang = process.argv[2] === 'en' ? 'en' : 'es';
const shot = process.argv[3];
const out = process.argv[4] || `/tmp/captura-${shot}-${lang}.png`;
if (!shot) {
  console.error('Uso: node scripts/capturas.mjs <es|en> <agente|sync|biblioteca|estanterias|repaso|studio> <salida.png>');
  process.exit(1);
}

// Servidor de test (el mismo que usan los specs): sirve app/ como raíz.
const server = spawn(
  'node',
  [resolve(root, 'scripts/test-server.mjs'), String(PORT), resolve(root, 'app')],
  {
    stdio: 'ignore',
  },
);
const killServer = () => server.kill();
process.on('exit', killServer);
await new Promise((ok) => setTimeout(ok, 800));

// Con salida .webp, la conversión la hace la propia página.
async function guardar(png) {
  if (!out.endsWith('.webp')) return writeFileSync(out, png);
  const webp = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', 0.82).split(',')[1];
  }, png.toString('base64'));
  writeFileSync(out, Buffer.from(webp, 'base64'));
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1280, height: 900 },
  deviceScaleFactor: 2,
});
await page.addInitScript((l) => localStorage.setItem('bookreader_lang', l), lang);
await page.goto(`http://localhost:${PORT}/`);

if (shot === 'agente' || shot === 'sync') {
  const section = shot === 'agente' ? 'agent' : 'data';
  await page.locator('.lib-rail-settings').click();
  await page.waitForSelector('#app-settings');
  await page.locator(`.appset-nav-item[data-section="${section}"]`).click();
  await page.waitForTimeout(600);
  await page.locator('#app-settings .appset-card').screenshot({ path: out });
} else if (shot === 'biblioteca' || shot === 'estanterias' || shot === 'repaso') {
  // Solo libros de dominio público que ya van en el repo (assets/muestra): la captura no enseña
  // cubiertas de editorial.
  const es = lang === 'es';
  const libros = es
    ? ['niebla', 'frankenstein', 'bodas-de-sangre']
    : ['frankenstein', 'niebla', 'bodas-de-sangre'];
  if (shot === 'estanterias') libros.push('wikisource/soliloquios');
  await page.setViewportSize(
    shot === 'estanterias'
      ? { width: 1280, height: 900 }
      : shot === 'repaso'
        ? { width: 820, height: 820 }
        : { width: 1280, height: 1000 },
  );
  for (const libro of libros) {
    await page.setInputFiles('#file-input', resolve(root, `assets/muestra/${libro}.epub`));
    await page.waitForSelector('#epub-container iframe', { timeout: 60000, state: 'attached' });
    await page.waitForTimeout(1500);
    await page.goto(`http://localhost:${PORT}/`);
    await page.waitForSelector('.lib-grid');
  }
  // Progreso y tarjetas escritas aquí: no se llama a ningún modelo. En «estanterias», además,
  // estanterías con su marca (P58): icono y tono, un anillo (libro terminado) y un punto de repaso.
  await page.evaluate(
    async ({ es, shot, libros }) => {
      const S = await import('/js/library/store.js');
      const DB = await import('/js/ai/db.js');
      const Srs = await import('/js/ai/srs.js');
      const books = await S.getAllBooks();
      const word = {
        niebla: /niebla/i,
        frankenstein: /frankenstein/i,
        'bodas-de-sangre': /bodas/i,
        'wikisource/soliloquios': /soliloquios/i,
      };
      const byFile = (f) => books.find((b) => word[f].test(b.title));
      const first = byFile(libros[0]);
      const now = Date.now(),
        today = Srs.dayOf(now);
      // El primero es el que se está leyendo (tira «Continuar leyendo»).
      for (const [i, f] of libros.entries())
        await S.updateBook(byFile(f).id, {
          lastOpenedAt: now - i * 86400000,
          progress: i === 0 ? 15 : i === 1 ? 3 : 0,
          status: i < 2 ? 'reading' : 'unread',
        });
      const cards = (
        first.title.match(/niebla/i)
          ? [
              ['¿Quién le toma el pulso a Augusto?', 'Eugenia.'],
              ['¿De qué color es la niebla que le tapa los ojos?', 'Roja.'],
              ['¿Con quién discute Augusto su propio destino?', 'Con el autor, Unamuno.'],
            ]
          : es
            ? [
                ['¿Qué hace Víctor cuando la criatura abre los ojos?', 'Huye de la habitación.'],
                ['¿Quién cuida a Víctor hasta que se recupera?', 'Clerval.'],
                ['¿Quién cuenta la historia en sus cartas?', 'Walton.'],
              ]
            : [
                ['What does Victor do when the creature opens its eyes?', 'He runs out of the room.'],
                ['Who nurses Victor back to health?', 'Clerval.'],
                ['Who tells the story in letters?', 'Walton.'],
              ]
      ).map(([front, back]) => ({ type: 'basic', front, back }));
      const deck = (book, list) =>
        DB.addDeck({ bookId: book.id, name: book.title, cardType: 'basic', cards: list });
      if (shot !== 'estanterias') {
        // Con un objetivo puesto no salen los «Primeros pasos», que aquí taparían los libros.
        await DB.createConvo(first.id, 'hqa', es ? 'Entender el libro' : 'Understand the book', first.title);
        return deck(first, cards);
      }
      const shelf = async (name, icon, hue, file) => {
        const sh = await S.addShelf(name);
        await S.updateShelf(sh.id, { icon, hue });
        const b = file && byFile(file);
        if (b) await S.toggleBookShelf(b.id, sh.id, true);
      };
      await shelf(es ? 'Ahora' : 'Now', 'star', 45, libros[0]);
      await shelf(es ? 'Novela' : 'Fiction', 'book', 225);
      await shelf(es ? 'Novela/Terror' : 'Fiction/Horror', 'flask', 0, 'frankenstein');
      await shelf(es ? 'Humanidades' : 'Humanities', 'landmark', 25);
      await shelf(es ? 'Humanidades/Teatro' : 'Humanities/Theatre', 'quill', 200, 'bodas-de-sangre');
      await shelf(
        es ? 'Humanidades/Filosofía' : 'Humanities/Philosophy',
        'lightbulb',
        285,
        'wikisource/soliloquios',
      );
      await shelf(es ? 'Clásicos' : 'Classics', 'briefcase', 200, 'niebla');
      await shelf(es ? 'Salud y hábitos' : 'Health and habits', 'heart', 0);
      await S.addShelf(es ? 'Terminados' : 'Finished', { rule: { status: 'finished' } });
      await S.updateBook(byFile('bodas-de-sangre').id, { status: 'finished', progress: 100 });
      await deck(
        byFile(libros[1]),
        Array.from({ length: 6 }, (_, k) => ({
          front: 'q' + k,
          back: 'a' + k,
          srs: { due: today - 1, interval: 3, stability: 3, lastReview: now - 5 * 86400000, reps: 2 },
        })),
      );
    },
    { es, shot, libros },
  );
  await page.reload();
  await page.waitForSelector('.lib-grid .lib-cover-img, .lib-grid .lib-cover-fallback', {
    timeout: 30000,
  });
  await page.waitForTimeout(1500);
  if (shot === 'repaso') {
    await page.getByRole('button', { name: es ? /Repasar hoy/ : /Review today/ }).click();
    await page.waitForTimeout(800);
    await page.keyboard.press('Space');
    await page.waitForTimeout(1200);
    await guardar(await page.screenshot());
  } else if (shot === 'biblioteca') {
    // Solo la columna de libros (sin la barra lateral): 1010×780 px de CSS desde la tira de arriba.
    const hero = await page.locator('.lib-hero').first().boundingBox();
    await guardar(
      await page.screenshot({
        clip: { x: hero.x - 18, y: hero.y - 12, width: 1010, height: 780 },
      }),
    );
  } else {
    await guardar(await page.locator('#library').screenshot());
  }
} else if (shot === 'studio') {
  // Un libro de la muestra con un apunte de cada tipo, escritos aquí: no se llama a ningún modelo.
  const es = lang === 'es';
  const libro = es ? 'niebla' : 'frankenstein';
  await page.setInputFiles('#file-input', resolve(root, `assets/muestra/${libro}.epub`));
  await page.waitForSelector('#epub-container iframe', { timeout: 60000, state: 'attached' });
  await page.waitForTimeout(1500);
  await page.evaluate(async ({ es }) => {
    const DB = await import('/js/ai/db.js');
    const S = await import('/js/library/store.js');
    const bookId = (await S.getAllBooks())[0].id;
    const now = Date.now(), hour = 36e5, whole = es ? 'Libro entero' : 'Whole book';
    localStorage.setItem('bookreader_ai_key', JSON.stringify('captura'));
    await DB.createConvo(bookId, 'hqa', '', es ? 'Niebla' : 'Frankenstein');
    const add = (kind, result, scopeName, at) => DB.mergeArtifacts([{
      uid: kind, id: kind, key: `${bookId}:${kind}:${kind}`, bookId, kind, result,
      params: { scopeName }, segVersion: DB.SEG_VERSION, createdAt: at, updatedAt: at }]);
    await add('summary', es
      ? '# Resumen — XI\n\nAugusto visita a Eugenia y, a solas con ella, el cuerpo le traiciona. Ella le frena: tiene novio y piensa casarse.\n\n## Ideas principales\n\nLa niebla del título se vuelve física: le tapa los ojos.'
      : '# Summary — Chapter 5\n\nVictor brings the creature to life and runs away from it the same night. Clerval finds him ill and nurses him for months.\n\n## Key ideas\n\nThe horror comes from the finished work, not from a mistake.',
      es ? 'XI' : 'Chapter 5', now - hour);
    await add('mindmap', es
      ? { title: 'Niebla', branches: [
        { label: 'Augusto Pérez', children: [{ label: 'Ocioso y solo' }, { label: 'Se enamora de unos ojos' }] },
        { label: 'Eugenia', children: [{ label: 'Pianista a la fuerza' }, { label: 'Tiene novio' }] },
        { label: 'El autor', children: [{ label: 'Decide su muerte' }] },
        { label: 'Víctor y la nivola', children: [{ label: 'Diálogo sin plan' }] }] }
      : { title: 'Frankenstein', branches: [
        { label: 'Victor', children: [{ label: 'Wants to create life' }, { label: 'Abandons it' }] },
        { label: 'The creature', children: [{ label: 'Learns to read' }, { label: 'Asks for a companion' }] },
        { label: 'Walton', children: [{ label: 'Tells the story' }] },
        { label: 'Elizabeth', children: [{ label: 'The wedding night' }] }] }, whole, now - 24 * hour);
    await add('infographic', { kicker: es ? 'Miguel de Unamuno' : 'Mary Shelley',
      thesis: es ? 'Un hombre se enamora de unos ojos antes de saber de quién son, y acaba discutiendo con su autor.'
        : 'A man makes a living being and refuses to look after it. Everything else follows from that.',
      ideasTitle: es ? 'Ideas clave' : 'Key ideas',
      ideas: [es ? { head: 'La niebla', body: 'La vida se vive sin ver el final.' }
        : { head: 'Responsibility', body: 'Making something does not end when it works.' }],
      panels: [], aside: [], accent: '#15803d' }, whole, now - 72 * hour);
    await DB.addDeck({ bookId, name: es ? 'Niebla' : 'Frankenstein', scope: es ? 'XI' : 'Chapter 5', cardType: 'basic', cards: es
      ? [{ type: 'basic', front: '¿De qué color es la niebla que le tapa los ojos a Augusto?', back: 'Roja', chapter: 'XI' },
        { type: 'basic', front: '¿Quién le toma el pulso?', back: 'Eugenia', chapter: 'XI' }]
      : [{ type: 'basic', front: 'What does Victor do when the creature opens its eyes?', back: 'He runs out of the room', chapter: 'Chapter 5' },
        { type: 'basic', front: 'Who nurses Victor back to health?', back: 'Clerval', chapter: 'Chapter 5' }] });
  }, { es });
  await page.goto(`http://localhost:${PORT}/`);
  await page.locator('.lib-card, .lib-hero').first().click();
  await page.waitForFunction(() => document.body.classList.contains('reading'));
  await page.waitForTimeout(1200);
  await page.click('#ai-toggle');
  await page.click('.ai-tab[data-view="studio"]');
  await page.waitForTimeout(1500);
  await guardar(await page.locator('#ai-panel').screenshot());
} else {
  console.error(`Shot desconocido: ${shot} (agente | sync | biblioteca | estanterias | repaso | studio)`);
  await browser.close();
  process.exit(1);
}

await browser.close();
killServer();
console.log(`captura ${shot}/${lang} → ${out}`);
