import { test, expect, Page } from '@playwright/test';
import path from 'path';

// BR-60 · El número de un botón de repaso es el de la sesión que abre; el marcador interno
// `[[aN]]` no se ve y no se pierde; `_así_` se ve en cursiva; «Estudiar todo» no se aplasta.

const EPUB_PATH = path.join(__dirname, 'test.epub');

type C = { front: string; chapter?: string; srs?: 'vencida' | 'aprendiendo' | 'hoy' | 'manana' };
type Deck = { book: string; name: string; cards: C[] };
type Seed = { books: { id: string; title: string; chapterOrder?: string[]; chaptersDone?: string[] }[]; decks: Deck[] };

async function seed(page: Page, data: Seed, prefs: Record<string, unknown> = {}) {
  await page.goto('/index.html');
  await page.evaluate(async ({ data, prefs }) => {
    const DB: any = await import('/js/ai/db.js');
    const Store: any = await import('/js/library/store.js');
    const Srs: any = await import('/js/ai/srs.js');
    for (const [k, v] of Object.entries(prefs)) {
      const value = v === 'HOY' ? Srs.dayOf(Date.now()) : v;
      localStorage.setItem('bookreader_' + k, JSON.stringify(value));
    }
    const today = Srs.dayOf(Date.now());
    const srs = (k: string) => {
      const base = { reps: 3, lapses: 0, ease: 2.5, interval: 5, lastReview: Date.now(), stability: 5, difficulty: 5 };
      if (k === 'vencida') return { ...base, due: today - 3, lastReview: Date.now() - 8 * 86400000 };
      if (k === 'aprendiendo') return { ...base, reps: 0, lapses: 1, interval: 0, due: today };
      if (k === 'hoy') return { ...base, due: today };
      return { ...base, due: today + 1 };
    };
    for (const b of data.books) await Store.putBook({ format: 'pdf', shelfIds: [], addedAt: 1, status: 'reading', ...b });
    for (const d of data.decks) {
      await DB.addDeck({ bookId: d.book, name: d.name, cardType: 'basic', scope: '', cards: d.cards.map((c) => ({
        uid: crypto.randomUUID(), type: 'basic', front: c.front, back: 'r', chapter: c.chapter || '',
        ...(c.srs ? { srs: srs(c.srs) } : {}) })) });
    }
  }, { data, prefs });
  await page.goto('/index.html');
}

async function openDecks(page: Page) {
  await page.locator('[data-act="decks"]').click();
  await expect(page.locator('#decks .dk-hero')).toBeVisible();
}

// Pulsa «Estudiar todo» y comprueba que la sesión trae exactamente las que anunciaba.
async function studyAllMatches(page: Page, book: string, n: number) {
  const btn = page.locator('#decks .dk-book', { hasText: book }).locator('.dk-study-all');
  await expect(btn).toContainText(`Estudiar todo · ${n}`);
  await btn.click();
  await expect(page.locator('#ai-study .study-left')).toHaveText(`${n} pendiente${n === 1 ? '' : 's'}`);
  await page.locator('#ai-study .ai-ob-close').click();
}

const GATED = { id: 'bA', title: 'Anatomía', chapterOrder: ['Uno', 'Dos'], chaptersDone: ['Uno'] };

test('la única tarjeta es del capítulo que estás leyendo: no se anuncia y se dice por qué', async ({ page }) => {
  await seed(page, { books: [GATED], decks: [{ book: 'bA', name: 'De tus subrayados', cards: [{ front: 'q', chapter: 'Dos' }] }] });
  await openDecks(page);
  const book = page.locator('#decks .dk-book', { hasText: 'Anatomía' });
  await expect(book.locator('.dk-why')).toHaveText('1 tarjeta nueva espera a que leas su capítulo.');
  await expect(book.locator('.dk-study-all')).toHaveCount(0);
  await expect(page.locator('.lib-study-chip')).toHaveCount(0);
  // A mano, el mazo sale entero.
  await book.locator('[data-act="dk-study"]').click();
  await expect(page.locator('#ai-study .study-left')).toHaveText('1 pendiente');
});

test('nueva, vencida, aprendiéndose, de hoy más tarde, de mañana y varios mazos', async ({ page }) => {
  await seed(page, { books: [GATED], decks: [
    { book: 'bA', name: 'A1', cards: [{ front: 'nueva', chapter: 'Uno' }, { front: 'vencida', srs: 'vencida' }, { front: 'sin leer', chapter: 'Dos' }] },
    { book: 'bA', name: 'A2', cards: [{ front: 'aprendiendo', srs: 'aprendiendo' }, { front: 'hoy', srs: 'hoy' }, { front: 'mañana', srs: 'manana' }] },
  ] });
  await expect(page.locator('.lib-study-chip')).toContainText('Repasar hoy · 4');
  await openDecks(page);
  await studyAllMatches(page, 'Anatomía', 4);
});

test('tope de nuevas: se anuncian las que entran, no todas las vencidas', async ({ page }) => {
  const cards: C[] = [1, 2, 3, 4, 5].map((i) => ({ front: 'n' + i }));
  await seed(page, { books: [{ id: 'bA', title: 'Anatomía' }], decks: [{ book: 'bA', name: 'A', cards: [...cards, { front: 'v', srs: 'vencida' }] }] },
    { study_new_limit: 2 });
  await expect(page.locator('.lib-study-chip')).toContainText('Repasar hoy · 3');
  await openDecks(page);
  await studyAllMatches(page, 'Anatomía', 3);
});

test('nuevas en pausa hoy y solo hay nuevas: sin número, y se dice que quedan fuera', async ({ page }) => {
  await seed(page, { books: [{ id: 'bA', title: 'Anatomía' }], decks: [{ book: 'bA', name: 'A', cards: [{ front: 'n1' }, { front: 'n2' }] }] },
    { study_new_pause: 'HOY' });
  await openDecks(page);
  const book = page.locator('#decks .dk-book', { hasText: 'Anatomía' });
  await expect(book.locator('.dk-why')).toHaveText('Quedan 2 tarjetas nuevas fuera del tope de hoy.');
  await expect(book.locator('.dk-study-all')).toHaveCount(0);
  await expect(page.locator('.lib-study-chip')).toHaveCount(0);
});

test('mazo de un libro borrado: sin «Estudiar todo», y «Repasar hoy» cuenta lo que abre', async ({ page }) => {
  await seed(page, { books: [{ id: 'bA', title: 'Anatomía' }], decks: [
    { book: 'bA', name: 'A', cards: [{ front: 'q1' }] }, { book: 'bGone', name: 'Huérfano', cards: [{ front: 'q2' }] },
  ] });
  await openDecks(page);
  await expect(page.locator('#decks .dk-orphans .dk-study-all')).toHaveCount(0);
  await page.locator('#decks .appset-close').click();
  await expect(page.locator('.lib-study-chip')).toContainText('Repasar hoy · 2');
  await page.locator('.lib-study-chip').click();
  await expect(page.locator('#ai-study .study-left')).toHaveText('2 pendientes');
});

test('cambio de día en hora local: lo de mañana aparece pasada la medianoche', async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 0, 2, 23, 58, 0) });
  await seed(page, { books: [{ id: 'bA', title: 'Anatomía' }], decks: [{ book: 'bA', name: 'A', cards: [{ front: 'm', srs: 'manana' }] }] });
  await openDecks(page);
  await expect(page.locator('#decks .dk-study-all')).toHaveCount(0);
  await page.locator('#decks .appset-close').click();
  await page.clock.fastForward('05:00');
  await openDecks(page);
  await studyAllMatches(page, 'Anatomía', 1);
});

// ---- `[[aN]]` en el editor de la libreta ------------------------------------------------

const HQA = '> La frescura desaparece. [[a2]]\n\n**P:** ¿Por qué? [[a3]]\n**R:** Porque se amplía [[a2]]';
const FREE = 'Primero [[a2]] y luego [[a3]]; otra vez [[a2]].';

async function openNotebook(page: Page, tpl: string, field: string, content: string) {
  await page.goto('/index.html');
  await page.evaluate(() => localStorage.setItem('bookreader_ai_key', JSON.stringify('sk-test')));
  await page.reload();
  await page.setInputFiles('#file-input', EPUB_PATH);
  await page.waitForSelector('#epub-container iframe', { state: 'attached', timeout: 30000 });
  await page.evaluate(async ({ tpl, field, content }) => {
    const DB: any = await import('/js/ai/db.js');
    const Store: any = await import('/js/library/store.js');
    let books: any[] = [];
    for (let i = 0; i < 100 && !books.length; i++) {
      books = await Store.getAllBooks();
      if (!books.length) await new Promise((r) => setTimeout(r, 100));
    }
    const c = await DB.createConvo(books[0].id, tpl, 'objetivo');
    await DB.addNote(c.id, field, content, [], {});
  }, { tpl, field, content });
  await page.reload();
  const cover = page.locator('.lib-cover').first();
  const reader = page.locator('#epub-container iframe');
  await expect(cover.or(reader)).toBeVisible({ timeout: 30000 });
  if (await cover.isVisible()) await cover.click();
  await reader.waitFor({ state: 'attached', timeout: 30000 });
  await page.evaluate(async () => { (await import('/js/ai/panel.js') as any).setOpen(true); });
  await page.locator('.ai-tab[data-view="notebook"]').waitFor({ state: 'attached' });
  await page.evaluate(() => (document.querySelector('.ai-tab[data-view="notebook"]') as HTMLElement).click());
  const note = page.locator('#ai-view-notebook .ai-nb-note').first();
  await expect(note.locator('.ai-cite:not(.is-pending)').first()).toBeVisible({ timeout: 30000 });
  return note;
}

const stored = (page: Page) => page.evaluate(async () => {
  const DB: any = await import('/js/ai/db.js');
  return (await DB.getAll('notes')).filter((n: any) => !n.deleted).map((n: any) => ({ c: n.content, s: n.sourceCfis }));
});

test('editar una nota no enseña [[aN]] y guardar conserva los enlaces donde estaban', async ({ page }) => {
  await openNotebook(page, 't4-sabiduria', 'espejo', FREE);
  const nb = page.locator('#ai-view-notebook');
  await nb.locator('.ai-nb-note-text').click({ position: { x: 5, y: 5 } });
  const input = nb.locator('.ai-nb-input');
  await expect(input).toBeVisible();
  expect(await input.inputValue()).not.toContain('[[');
  await input.fill((await input.inputValue()) + ' Añadido.');
  await nb.locator('.ai-nb-save').click();
  await expect(nb.locator('.ai-nb-editor')).toHaveCount(0);
  const [note] = await stored(page);
  expect(note.c).toBe(FREE + ' Añadido.');            // es lo que viaja por el sync
  expect(note.s).toEqual(['a2', 'a3']);
});

test('editar una HQ&A: ni la pregunta ni la respuesta enseñan [[aN]], y no se pierden', async ({ page }) => {
  await openNotebook(page, 'hqa', 'hqa', HQA);
  const nb = page.locator('#ai-view-notebook');
  await nb.locator('.ai-nb-more').click();
  await nb.locator('[role="menuitem"].ai-nb-edit').click();
  const editor = nb.locator('.ai-nb-editor');
  await expect(editor.locator('.ai-nb-editor-q .ai-cite').first()).toBeVisible();
  expect(await editor.innerText()).not.toContain('[[');
  expect(await editor.locator('.ai-nb-input').inputValue()).not.toContain('[[');
  await editor.locator('.ai-nb-save').click();
  await expect(nb.locator('.ai-nb-editor')).toHaveCount(0);
  expect((await stored(page))[0].c).toBe(HQA);
  // La tarjeta que sale de la nota no lleva marcadores.
  const cards = await page.evaluate(async () => {
    const DB: any = await import('/js/ai/db.js');
    return (await DB.getAllDecks()).flatMap((d: any) => d.cards).map((c: any) => c.front + c.back + (c.quote || ''));
  });
  expect(cards).toHaveLength(1);
  expect(cards[0]).not.toContain('[[');
});

test('los rótulos de cita se deshacen tal cual, aunque se repitan o ya estén en el texto', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const C: any = await import('/js/ai/cite-tokens.js');
    const src = 'Ver [pág. 4] y [[a1]] con [[a2]] y [[a1]]';
    const tokens = new Map();
    const shown = C.hideCites(src, () => 'pág. 4', tokens);
    return { shown, back: C.restoreCites(shown, tokens), src };
  });
  expect(r.shown).toBe('Ver [pág. 4] y [pág. 4 · 2] con [pág. 4 · 3] y [pág. 4 · 2]');
  expect(r.back).toBe(r.src);
});

// ---- `_cursiva_` -------------------------------------------------------------------------

test('_así_ se ve en cursiva; identificadores, código, enlaces y HTML ajeno no cambian', async ({ page }) => {
  await page.goto('/index.html');
  const r = await page.evaluate(async () => {
    const { mdToHtml }: any = await import('/js/ai/markdown.js');
    return {
      blank: mdToHtml('**R:** _(escribe tu respuesta)_'),
      snake: mdToHtml('usa mi_variable_larga y __init__'),
      code: mdToHtml('`_x_` y https://a.test/_b_/c'),
      link: mdToHtml('[_ver_](https://a.test/_ruta_)'),
      bold: mdToHtml('**https://a.test**'),
      html: mdToHtml('_<img src=x onerror=alert(1)>_'),
    };
  });
  expect(r.blank).toBe('<p><strong>R:</strong> <em>(escribe tu respuesta)</em></p>');
  expect(r.snake).toBe('<p>usa mi_variable_larga y <strong>init</strong></p>');
  expect(r.code).toBe('<p><code>_x_</code> y https://a.test/_b_/c</p>');
  expect(r.link).toContain('href="https://a.test/_ruta_"');
  expect(r.link).toContain('><em>ver</em></a>');
  expect(r.bold).toBe('<p><strong>https://a.test</strong></p>');
  expect(r.html).toBe('<p><em>&lt;img src=x onerror=alert(1)&gt;</em></p>');
});

// ---- El botón en el móvil -----------------------------------------------------------------

for (const width of [360, 390]) {
  for (const [lang, label] of [['es', 'Estudiar todo · 123'], ['en', 'Study all · 123']]) {
    test(`«${label}» a ${width} px: con su relleno y sin desbordarse`, async ({ page }) => {
      await page.setViewportSize({ width, height: 780 });
      const cards: C[] = Array.from({ length: 123 }, (_, i) => ({ front: 'v' + i, srs: 'vencida' }));
      await seed(page, { books: [{ id: 'bA', title: 'Anatomía' }], decks: [{ book: 'bA', name: 'A', cards }] }, {});
      await page.evaluate((l) => localStorage.setItem('bookreader_lang', l), lang);
      await page.reload();
      // En el móvil el rail es una fila desplazable; el botón de Mazos está en el menú o en ella.
      await page.evaluate(async () => { (await import('/js/decks.js') as any).open(); });
      const btn = page.locator('#decks .dk-study-all');
      await expect(btn).toContainText(label);
      const m = await btn.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect();   // icono y texto
        const card = el.closest('.appset-card')!.getBoundingClientRect();
        return { h: r.height, sw: el.scrollWidth, cw: el.clientWidth, left: text.left - r.left, right: r.right - text.right,
          inside: r.left >= card.left && r.right <= card.right };
      });
      expect(m.h).toBeGreaterThanOrEqual(36);
      expect(m.sw).toBeLessThanOrEqual(m.cw);
      expect(m.left).toBeGreaterThanOrEqual(12);
      expect(m.right).toBeGreaterThanOrEqual(12);
      expect(m.inside).toBe(true);
    });
  }
}
