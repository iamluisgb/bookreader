import { test, expect, Page } from '@playwright/test';
import { createSyncServer, installSyncServer, seedBookReaderSync, enableSyncPreview, SyncServer, SYNC_URL } from './bookreader-sync-mock';

// BR-55 · Ajustes → Datos: cuánto espacio del sync está ocupado y cuánto queda, contra el Worker
// REAL. Dos clases de test:
//   - lo que se pinta según lo que conteste /v1/status (barras, avisos, solo lectura, errores);
//   - lo que los avisos PROMETEN, llenando de verdad cada tope: qué deja de subir, qué sigue y qué
//     hace sitio. Si el sync cambia, el texto tiene que cambiar con él.

const MB = 1024 * 1024;
const QUOTA = { FILES_ENABLED: '1', DATA_QUOTA_BYTES: String(100 * MB), FILE_QUOTA_BYTES: String(1536 * MB) };
const files = (page: Page) => page.locator('#appset-br-space-files');
const data = (page: Page) => page.locator('#appset-br-space-data');
const notice = (page: Page, id: string) => page.locator(`[data-space="${id}"]`);

async function boot(page: Page, vars: Record<string, string> = QUOTA) {
  const server = await createSyncServer(vars);
  await installSyncServer(page, server);
  await seedBookReaderSync(page);
  await enableSyncPreview(page);
  await page.goto('/');
  await page.evaluate(async () => {
    const A = await import('/js/sync/bookreader-auth.js');
    await A.enable({ firstDevice: true });
    await A.getToken(true);
  });
  await sync(page);
  return server;
}

// Ocupación de mentira: filas en `blobs`, que es de donde el Worker saca las sumas y la cuota.
// Se resta lo que ya hay, para que las cifras sean redondas.
function occupy(server: SyncServer, kind: 'file' | 'data', bytes: number, state = 'live') {
  const db = server.env.DB._raw;
  const user = db.prepare('SELECT id FROM users').get().id;
  const match = state === 'version' ? `state = 'version'` : `state != 'version'`;
  const now = db.prepare(`SELECT COALESCE(SUM(size), 0) AS n FROM blobs WHERE kind = ? AND ${match}`).get(kind).n;
  db.prepare(`INSERT INTO blobs (key, user, path, size, kind, state, created_at) VALUES (?, ?, 'relleno', ?, ?, ?, ?)`)
    .run('relleno-' + kind + state, user, bytes - now, kind, state, Date.now());
}

const sync = (page: Page) => page.evaluate(async () => {
  const r = await (await import('/js/sync/engine.js')).syncNow();
  await (await import('/js/sync/blobs.js')).flush();
  return r;
});

async function openData(page: Page) {
  await page.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
  await expect(page.locator('#appset-br-status')).not.toHaveText('Consultando espacio…');
}

async function importBook(page: Page, title: string, seed: number, bytes: number) {
  return page.evaluate(async ({ title, seed, bytes }) => {
    const Store = await import('/js/library/store.js');
    const DB = await import('/js/ai/db.js');
    const buf = new Uint8Array(bytes);
    for (let i = 0; i < bytes; i++) buf[i] = (i * 31 + seed) % 251;
    const id = await DB.hashBuffer(buf.buffer.slice(0));
    await Store.putBook({
      id, title, author: 'Autor', format: 'epub', fileName: title + '.epub', file: buf.buffer, size: bytes,
      addedAt: Date.now(), progress: 0, status: 'unread', shelfIds: [],
    });
    return id;
  }, { title, seed, bytes });
}

const highlight = (page: Page, book: string, text: string) => page.evaluate(async ({ book, text }) => {
  const H = await import('/js/highlights.js');
  H.setBook(book);
  H.add('epubcfi(/6/4!/4/2)', text, '#ffeb3b', 'c1', '');
}, { book, text });

test.describe('BR-55 — las barras de espacio', () => {
  test('recién activado: dos barras con lo ocupado, lo libre y el total, sin avisos', async ({ page }) => {
    await boot(page);
    await openData(page);
    await expect(files(page)).toContainText('Libros');
    await expect(files(page)).toContainText('0 MB de 1,5 GB');
    await expect(files(page)).toContainText('1,5 GB libres');
    await expect(data(page)).toContainText('Notas y estudio');
    await expect(data(page)).toContainText('< 0,1 MB de 100 MB');
    await expect(data(page)).toContainText('100 MB libres');
    await expect(page.locator('#appset-br-space .notice')).toHaveCount(0);
    await page.locator('#appset-br-biggest').click();
    await expect(page.locator('#appset-br-biggest-list')).toContainText('Aún no hay archivos de libros en tu sync.');
  });

  test('a medias: las versiones anteriores suman en «Notas y estudio», y se dice', async ({ page }) => {
    const server = await boot(page);
    occupy(server, 'file', 600 * MB);
    occupy(server, 'data', 30 * MB);
    occupy(server, 'data', 12.5 * MB, 'version');
    await openData(page);
    await expect(files(page)).toContainText('600 MB de 1,5 GB');
    await expect(files(page)).toContainText('936 MB libres');
    await expect(data(page)).toContainText('42,5 MB de 100 MB');
    await expect(data(page)).toContainText('57,5 MB libres');
    await expect(data(page)).toContainText('12,5 MB son versiones anteriores, que también cuentan');
    await expect(page.locator('#appset-br-space .notice')).toHaveCount(0);

    // Con lector de pantalla: nombre, porcentaje y la frase entera.
    const meter = page.getByRole('meter', { name: 'Notas y estudio' });
    await expect(meter).toHaveAttribute('aria-valuenow', '43');
    await expect(meter).toHaveAttribute('aria-valuetext', '42,5 MB de 100 MB. 57,5 MB libres');
  });

  test('en inglés, con su formato de número', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('bookreader_lang', 'en'));
    const server = await boot(page);
    occupy(server, 'file', 1400 * MB);
    occupy(server, 'data', 42.5 * MB);
    await page.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
    await expect(files(page)).toContainText('1.37 GB of 1.5 GB');
    await expect(files(page)).toContainText('136 MB free');
    await expect(data(page)).toContainText('42.5 MB of 100 MB');
    await expect(notice(page, 'files-low')).toContainText('Space for books is running low.');
    await page.locator('#appset-br-biggest').click();
    await expect(page.locator('#appset-br-biggest-list')).toContainText('no book files in your sync');
    expect(await page.locator('#appset-br-on').innerText()).not.toMatch(/espacio|libres|estudio|archivos/i);
  });

  test('justo por debajo del 80 % no avisa; en el 80 %, sí, y dice qué pasará', async ({ page }) => {
    const server = await boot(page);
    occupy(server, 'file', 1228 * MB);      // 79,9 %
    occupy(server, 'data', 79.9 * MB);
    await openData(page);
    await expect(files(page)).toContainText('GB');
    await expect(page.locator('#appset-br-space .notice')).toHaveCount(0);

    server.env.DB._raw.prepare(`UPDATE blobs SET size = size + ? WHERE path = 'relleno'`).run(MB);
    await openData(page);
    await expect(notice(page, 'files-low')).toContainText('Queda poco espacio para libros.');
    await expect(notice(page, 'files-low')).toContainText('no se subirán');
    await expect(notice(page, 'data-low')).toContainText('Queda poco espacio para notas y estudio.');
    await expect(notice(page, 'data-low')).toContainText('no llegará a los demás');
    // No depende solo del color: icono y título.
    await expect(notice(page, 'data-low').locator('svg')).toBeVisible();
    await expect(page.locator('#appset-br-space .notice--danger')).toHaveCount(0);
  });

  test('lleno: otro aviso, distinto', async ({ page }) => {
    const server = await boot(page);
    occupy(server, 'file', 1536 * MB);
    occupy(server, 'data', 90 * MB);
    occupy(server, 'data', 10 * MB, 'version');
    await openData(page);
    await expect(files(page)).toContainText('Sin espacio libre');
    await expect(notice(page, 'files-full')).toContainText('El espacio para libros está lleno.');
    await expect(data(page)).toContainText('Sin espacio libre');
    await expect(notice(page, 'data-full')).toContainText('No caben más notas ni estudio en tu sync.');
    await expect(notice(page, 'data-full')).toContainText('versiones anteriores más antiguas se borran solas');
    await expect(page.locator('#appset-br-space .notice--warning')).toHaveCount(0);
  });

  test('por encima del tope (el servidor lo bajó): la barra no se sale y se dice cuánto sobra', async ({ page }) => {
    const server = await boot(page);
    occupy(server, 'file', 1000 * MB);
    occupy(server, 'data', 50 * MB);
    // El tope sale del servidor: cambia allí y Ajustes lo enseña sin tocar la app.
    server.env.FILE_QUOTA_BYTES = String(800 * MB);
    await openData(page);
    await expect(files(page)).toContainText('1000 MB de 800 MB');
    await expect(files(page)).toContainText('200 MB por encima del tope');
    await expect(page.getByRole('meter', { name: 'Libros' })).toHaveAttribute('aria-valuenow', '100');
    expect(await files(page).locator('.meter').evaluate(el => el.firstElementChild!.getBoundingClientRect().width <= el.getBoundingClientRect().width)).toBe(true);
    await expect(notice(page, 'files-full')).toBeVisible();

    server.env.FILE_QUOTA_BYTES = String(10240 * MB);
    await openData(page);
    await expect(files(page)).toContainText('1000 MB de 10 GB');
    await expect(page.locator('#appset-br-space .notice')).toHaveCount(0);
  });

  test('sin libros en el plan: una barra y el texto de siempre', async ({ page }) => {
    await boot(page, { ...QUOTA, FILES_ENABLED: '0' });
    await openData(page);
    await expect(page.locator('#appset-br-status')).toHaveText('Tu plan sincroniza notas, progreso y estudio; los archivos de los libros no.');
    await expect(data(page)).toBeVisible();
    await expect(files(page)).toHaveCount(0);
    await expect(page.locator('#appset-br-biggest')).toBeHidden();
  });

  test('solo lectura: el texto de siempre y las barras, sin avisos ni nada que borrar', async ({ page }) => {
    const server = await boot(page);
    occupy(server, 'file', 1536 * MB);
    server.env.DB._raw.prepare('UPDATE users SET lapsed_at = ?').run(Date.now());
    server.env.DB._raw.prepare('UPDATE tokens SET read_only = 1').run();
    await openData(page);
    await expect(page.locator('#appset-br-status')).toContainText('solo lectura hasta el');
    await expect(files(page)).toContainText('Sin espacio libre');
    await expect(page.locator('#appset-br-space .notice')).toHaveCount(0);
    await expect(page.locator('#appset-br-biggest')).toBeHidden();
  });

  test('sesión caducada y fallo del servidor: el mensaje de siempre, sin barras viejas', async ({ page }) => {
    const server = await boot(page);
    await openData(page);
    await expect(data(page)).toBeVisible();
    await page.route(SYNC_URL + '/v1/status', (r) => r.abort());
    await openData(page);
    await expect(page.locator('#appset-br-status')).toContainText('No se pudo consultar el sync');
    await expect(page.locator('#appset-br-space')).toBeHidden();
    await expect(page.locator('#appset-br-biggest')).toBeHidden();

    await page.unroute(SYNC_URL + '/v1/status');
    server.env.DB._raw.prepare('DELETE FROM tokens').run();
    await page.route(SYNC_URL + '/v1/sync-token', (r) => r.fulfill({
      status: 403, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"error":"inactive"}',
    }));
    await openData(page);
    await expect(page.locator('#appset-br-status')).toHaveText('Tu suscripción no está activa. El sync de BookReader queda en solo lectura.');
    await expect(page.locator('#appset-br-space')).toBeHidden();
  });

  test('se consulta al abrir Ajustes, no en cada sync', async ({ page }) => {
    const server = await boot(page);
    server.calls.length = 0;
    await sync(page);
    await sync(page);
    expect(server.calls.filter(c => c.endsWith('/v1/status'))).toEqual([]);
    await openData(page);
    expect(server.calls.filter(c => c.endsWith('/v1/status'))).toHaveLength(1);
  });
});

test.describe('BR-55 — lo que los avisos prometen', () => {
  test('datos llenos: lo de aquí no sale, lo de los demás entra, y al caducar versiones se pone al día', async ({ browser }) => {
    const pc = await browser.newContext();
    const a = await pc.newPage();
    const server = await boot(a);
    const link: string = await a.evaluate(async () => (await (await import('/js/sync/bookreader-auth.js')).createPairCode()).link);
    const movil = await browser.newContext();
    await installSyncServer(movil, server);
    await seedBookReaderSync(movil);
    const b = await movil.newPage();
    await b.goto('/' + link.slice(link.indexOf('#')));
    await expect.poll(() => b.evaluate(() => !!localStorage.getItem('bookreader_sync_key'))).toBe(true);
    await sync(b);

    await highlight(b, 'libro-b', 'Desde el móvil');
    expect(await sync(b)).not.toBe('error');
    occupy(server, 'data', 60 * MB);
    occupy(server, 'data', 40 * MB, 'version');

    await highlight(a, 'libro-a', 'Desde el ordenador');
    expect(await sync(a)).toBe('error');
    const texts = (p: Page, book: string) => p.evaluate((k) => (localStorage.getItem('bookreader_highlights_' + k) || ''), book);
    expect(await texts(a, 'libro-a')).toContain('Desde el ordenador');   // se guarda aquí
    expect(await texts(a, 'libro-b')).toContain('Desde el móvil');       // lo de los demás llega
    await sync(b);
    expect(await texts(b, 'libro-a')).toBe('');                          // lo de aquí, no
    await openData(a);
    await expect(notice(a, 'data-full')).toBeVisible();

    // Con un hueco en el que lo último no cupo, sigue siendo «lleno» aunque la barra no llegue.
    server.env.DB._raw.prepare(`UPDATE blobs SET size = size - 50 WHERE path = 'relleno' AND state = 'version'`).run();
    expect(await sync(a)).toBe('error');
    await openData(a);
    await expect(notice(a, 'data-full')).toBeVisible();

    // Otro dispositivo hace sitio: el rechazo de antes ya no cuenta, aunque aún no se haya sincronizado.
    server.env.DB._raw.prepare(`UPDATE blobs SET size = size - ? WHERE path = 'relleno' AND state = 'live'`).run(40 * MB);
    await openData(a);
    await expect(a.locator('#appset-br-space .notice')).toHaveCount(0);
    server.env.DB._raw.prepare(`UPDATE blobs SET size = size + ? WHERE path = 'relleno' AND state = 'live'`).run(40 * MB);

    // La purga diaria del Worker se lleva las versiones viejas.
    server.env.DB._raw.prepare(`UPDATE blobs SET created_at = 0 WHERE state = 'version'`).run();
    const { purge } = await import('../workers/sync/src/index.js');
    await purge(server.env);
    expect(await sync(a)).not.toBe('error');
    await sync(b);
    expect(await texts(b, 'libro-a')).toContain('Desde el ordenador');
    await openData(a);
    await expect(a.locator('#appset-br-space .notice')).toHaveCount(0);
    await pc.close();
    await movil.close();
  });

  test('libros llenos: las notas siguen; al eliminar uno desde la lista, el pendiente se sube solo', async ({ page }) => {
    const server = await boot(page, { ...QUOTA, FILE_QUOTA_BYTES: '100000' });
    await importBook(page, 'Pequeño', 1, 20000);
    const big = await importBook(page, 'Grande', 2, 60000);
    await sync(page);
    await sync(page);
    await importBook(page, 'Pendiente', 3, 50000);
    await sync(page);
    await highlight(page, 'libro', 'Una nota');
    expect(await sync(page)).not.toBe('error');
    const sizes = () => server.env.DB._raw.prepare(`SELECT size FROM objects WHERE kind = 'file' ORDER BY size DESC`).all().map((r: any) => r.size - 28);
    expect(sizes()).toEqual([60000, 20000]);

    await openData(page);
    await expect(notice(page, 'files-full')).toContainText('Hay libros que no caben en el espacio que queda.');
    const toggle = page.locator('#appset-br-biggest');
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#appset-br-biggest-list .appset-link-name')).toHaveText(['Grande', 'Pequeño']);

    // Lleva al libro, con su menú abierto; de ahí, el «Eliminar» de siempre.
    await page.getByRole('button', { name: 'Ver «Grande» en la biblioteca' }).click();
    await expect(page.locator('#app-settings')).toBeHidden();
    await expect(page.locator(`.lib-card[data-id="${big}"]`)).toBeVisible();
    await page.locator('.lib-menu [data-act="delete"]').click();
    await page.locator('.dlg-option', { hasText: 'Eliminarlo de la biblioteca' }).click();
    await page.locator('.dlg-ok').click();
    await expect.poll(sizes).toEqual([50000, 20000]);
    await openData(page);
    await expect(page.locator('#appset-br-space .notice')).toHaveCount(0);
  });

  test('la lista enseña diez y el resto a petición; desde un libro abierto también lleva a la biblioteca', async ({ page }) => {
    await boot(page);
    for (let i = 1; i <= 12; i++) await importBook(page, 'Libro ' + i, i, 1000 * i);
    await sync(page);
    await page.evaluate(() => document.body.classList.add('reading'));
    await page.evaluate(async () => (await import('/js/library/view.js')).hide());
    await openData(page);
    await page.locator('#appset-br-biggest').click();
    const rows = page.locator('#appset-br-biggest-list .appset-link');
    await expect(rows).toHaveCount(10);
    await expect(rows.first()).toContainText('Libro 12');
    await page.getByRole('button', { name: 'Ver los 12' }).click();
    await expect(rows).toHaveCount(12);
    await rows.last().locator('[data-act="go"]').click();
    await expect(page.locator('#library')).toBeVisible();
    await expect(page.locator('body')).not.toHaveClass(/reading/);
    await expect(page.locator('.lib-menu')).toBeVisible();
  });
});
