import { test, expect, Page } from '@playwright/test';
import { createSyncServer, installSyncServer, seedBookReaderSync, enableSyncPreview, SyncServer } from './bookreader-sync-mock';

// MON4 F3 · El motor de sync (el MISMO de Drive) sobre el sync de BookReader, contra el
// Worker real en el proceso del test. Lo que se comprueba:
//   - dos dispositivos emparejados convergen (subrayados, ajustes, biblioteca);
//   - en el servidor no hay nada en claro: ni rutas, ni títulos, ni contenido;
//   - el historial de versiones de un libro sale de las copias del Worker y se restaura;
//   - con la suscripción caducada el sync queda en solo lectura: baja, no sube, y lo dice;
//   - Ajustes → Datos: elegir BookReader, activarlo y ver el enlace y la clave.

async function addHighlight(page: Page, book: string, cfi: string, text: string) {
  await page.evaluate(async ({ book, cfi, text }) => {
    const H = await import('/js/highlights.js');
    H.setBook(book);
    H.add(cfi, text, '#ffeb3b', 'c1', '');
  }, { book, cfi, text });
}

async function syncNow(page: Page) {
  return page.evaluate(async () => (await import('/js/sync/engine.js')).syncNow());
}

async function highlights(page: Page, book: string) {
  return page.evaluate((book) => JSON.parse(localStorage.getItem('bookreader_highlights_' + book) || '[]')
    .filter((h: any) => !h.deleted).map((h: any) => h.text).sort(), book);
}

// Dos dispositivos: el PC activa el sync (crea la clave) y el móvil se empareja con su enlace.
async function twoDevices(browser: any, server: SyncServer) {
  const pc = await browser.newContext();
  const movil = await browser.newContext();
  for (const c of [pc, movil]) {
    await installSyncServer(c, server);
    await seedBookReaderSync(c);
  }
  const a = await pc.newPage();
  await a.goto('/');
  const link: string = await a.evaluate(async () => {
    const A = await import('/js/sync/bookreader-auth.js');
    await A.enable({ firstDevice: true });
    return (await A.createPairCode()).link;
  });
  const b = await movil.newPage();
  await b.goto('/' + link.slice(link.indexOf('#')));
  // El arranque consume el #pair= y empareja solo.
  await expect.poll(() => b.evaluate(() => !!localStorage.getItem('bookreader_sync_key'))).toBe(true);
  return { pc, movil, a, b };
}

test.describe('MON4 F3 — sync de BookReader de punta a punta', () => {
  test('dos dispositivos convergen, y el servidor no ve nada en claro', async ({ browser }) => {
    const server = await createSyncServer();
    const { pc, movil, a, b } = await twoDevices(browser, server);

    await addHighlight(a, 'libro-x', 'epubcfi(/6/2!/4/2)', 'subrayado del PC');
    expect((await syncNow(a)).pushed).toBeGreaterThan(0);
    await addHighlight(b, 'libro-x', 'epubcfi(/6/4!/4/2)', 'subrayado del móvil');
    await syncNow(b);
    await syncNow(a);
    expect(await highlights(a, 'libro-x')).toEqual(['subrayado del PC', 'subrayado del móvil']);
    expect(await highlights(b, 'libro-x')).toEqual(['subrayado del PC', 'subrayado del móvil']);

    // Nada en claro en el servidor: ni rutas, ni nombres, ni contenido.
    const rows = server.env.DB._raw.prepare('SELECT path, name FROM objects').all();
    expect(rows.length).toBeGreaterThan(3);
    for (const r of rows) {
      expect(r.path).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(r.name).not.toMatch(/bookreader|libro-x|manifest/);
    }
    for (const bytes of server.env.SYNC._m.values()) {
      const s = Buffer.from(bytes).toString('latin1');
      expect(s).not.toContain('subrayado');
      expect(s).not.toContain('libro-x');
    }
    // Un listado y lecturas, nunca listar R2.
    expect(server.env.SYNC._ops.list).toBe(0);
    await pc.close();
    await movil.close();
  });

  test('el 412 de verdad: dos ciclos solapados convergen sin perder nada', async ({ browser }) => {
    const server = await createSyncServer();
    const { pc, movil, a, b } = await twoDevices(browser, server);
    await syncNow(a);
    await syncNow(b);
    // Los dos escriben el mismo libro y sincronizan A LA VEZ: uno de los dos se lleva el 412
    // en el Worker (CAS en D1), reintenta, fusiona y sube.
    await addHighlight(a, 'libro-y', 'epubcfi(/6/2!/4/2)', 'A');
    await addHighlight(b, 'libro-y', 'epubcfi(/6/6!/4/2)', 'B');
    await Promise.all([syncNow(a), syncNow(b)]);
    await syncNow(a);
    await syncNow(b);
    expect(await highlights(a, 'libro-y')).toEqual(['A', 'B']);
    expect(await highlights(b, 'libro-y')).toEqual(['A', 'B']);
    await pc.close();
    await movil.close();
  });

  test('ráfagas: un 429 del límite por minuto se espera y se reintenta', async ({ page }) => {
    const server = await createSyncServer();
    let cerrado = 2;   // las dos primeras escrituras chocan con el límite
    server.env.WRITES = { limit: async () => ({ success: cerrado-- <= 0 }) };
    await installSyncServer(page, server);
    await seedBookReaderSync(page);
    await page.goto('/');
    await page.evaluate(async () => (await import('/js/sync/bookreader-auth.js')).enable({ firstDevice: true }));
    await addHighlight(page, 'libro-429', 'epubcfi(/6/2!/4/2)', 'aguanta');
    expect((await syncNow(page)).pushed).toBe(1);
    expect(server.calls.filter(c => c.startsWith('PUT')).length).toBeGreaterThan(server.env.DB._raw.prepare('SELECT COUNT(*) AS n FROM objects').get().n);
  });

  test('si en otro dispositivo se empezó de cero, este no sigue escribiendo con la clave vieja', async ({ browser }) => {
    const server = await createSyncServer();
    const { pc, movil, a, b } = await twoDevices(browser, server);
    // Que acabe la primera descarga del emparejamiento: su `activate()` olvida lo acordado con
    // el remoto y, si cae después del «empezar de cero», el móvil lo toma por un sync nuevo.
    await expect.poll(() => b.evaluate(async () => (await import('/js/sync/engine.js')).getDiag().lastOkAt > 0)).toBe(true);
    await syncNow(a);
    await a.evaluate(async () => (await import('/js/sync/bookreader-auth.js')).startOver());
    await syncNow(a);
    const r = await syncNow(b);
    expect(r).toBe('error');
    expect((await b.evaluate(async () => (await import('/js/sync/engine.js')).getDiag())).lastError).toContain('ya no es la de tu sync');
    await pc.close();
    await movil.close();
  });

  test('historial de versiones: las copias del Worker se listan y se restauran', async ({ page }) => {
    const server = await createSyncServer();
    await installSyncServer(page, server);
    await seedBookReaderSync(page);
    await page.goto('/');
    await page.evaluate(async () => (await import('/js/sync/bookreader-auth.js')).enable({ firstDevice: true }));
    await addHighlight(page, 'libro-h', 'epubcfi(/6/2!/4/2)', 'primero');
    await syncNow(page);
    await addHighlight(page, 'libro-h', 'epubcfi(/6/4!/4/2)', 'segundo');
    await syncNow(page);
    // Se borra el primero y se sincroniza: la versión anterior aún lo tiene.
    await page.evaluate(async () => {
      const H = await import('/js/highlights.js');
      H.setBook('libro-h');
      H.remove('epubcfi(/6/2!/4/2)');
    });
    await syncNow(page);
    expect(await highlights(page, 'libro-h')).toEqual(['segundo']);

    const r = await page.evaluate(async () => {
      const R = await import('/js/sync/recovery.js');
      const books = await R.listBooks();
      const versions = await R.listVersions('libro-h');
      const oldest = versions[versions.length - 1];
      const preview = await R.previewVersion(oldest.fileId, oldest.id);
      const restored = await R.restoreVersion('libro-h', oldest.fileId, oldest.id);
      return { books: books.map((b: any) => b.id), n: versions.length, preview, restored };
    });
    expect(r.books).toContain('libro-h');
    expect(r.n).toBeGreaterThanOrEqual(2);
    expect(r.preview.highlights).toBe(1);
    expect(r.restored.recovered).toBe(1);
    expect(await highlights(page, 'libro-h')).toEqual(['primero', 'segundo']);
  });

  test('suscripción caducada: solo lectura — baja lo de otros, no sube, y el estado lo dice', async ({ browser }) => {
    const server = await createSyncServer();
    const { pc, movil, a, b } = await twoDevices(browser, server);
    await addHighlight(a, 'libro-z', 'epubcfi(/6/2!/4/2)', 'antes de caducar');
    await syncNow(a);

    // Caduca: el servidor solo emite tokens de lectura (se fuerza pidiendo uno nuevo).
    server.env.DB._raw.prepare('UPDATE users SET lapsed_at = ?').run(Date.now());
    server.env.DB._raw.prepare('UPDATE tokens SET read_only = 1').run();

    await addHighlight(b, 'libro-z', 'epubcfi(/6/8!/4/2)', 'después');
    const r = await syncNow(b);
    expect(r).toBe('error');
    // La app sincroniza sola mientras tanto (la primera descarga del emparejado, el sync del
    // arranque): un ciclo suyo puede estar en marcha justo ahora. También acaba en solo lectura.
    await expect.poll(() => b.evaluate(async () => (await import('/js/sync/engine.js')).getStatus())).toBe('reconnect');
    expect(await b.evaluate(async () => (await import('/js/sync/bookreader-auth.js')).readOnlyInfo())).not.toBeNull();
    // Lo del PC sí bajó al móvil antes de fallar la subida.
    expect(await highlights(b, 'libro-z')).toContain('antes de caducar');
    // Y lo del móvil no llegó al servidor.
    await syncNow(a);
    expect(await highlights(a, 'libro-z')).toEqual(['antes de caducar']);

    // Renueva: el servidor vuelve a dar escritura y el móvil la recupera sin esperar 24 h
    // (el token de solo lectura se revisa a los 15 minutos; aquí se adelanta el reloj).
    server.env.DB._raw.prepare('UPDATE users SET lapsed_at = NULL').run();
    await b.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('bookreader_sync_token')!);
      s.checkedAt = Date.now() - 16 * 60 * 1000;
      localStorage.setItem('bookreader_sync_token', JSON.stringify(s));
    });
    // No se mira `pushed` de ESTA llamada: si un ciclo automático de la app salió justo antes,
    // ese es el que sube, y esta llamada, que espera detrás, ya no tiene nada (forzado ese orden,
    // pasa igual en a367329). Lo que importa: vuelve a escribir y lo del móvil llega.
    expect(await syncNow(b)).toMatchObject({ pushed: expect.any(Number) });
    expect(await b.evaluate(async () => (await import('/js/sync/bookreader-auth.js')).readOnlyInfo())).toBeNull();
    await syncNow(a);
    expect(await highlights(a, 'libro-z')).toEqual(['antes de caducar', 'después']);
    await pc.close();
    await movil.close();
  });

  test('sin lanzar, la opción BookReader no se enseña en Ajustes', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
    await expect(page.locator('#appset-sync-choice [data-p="drive"]')).toBeVisible();
    await expect(page.locator('#appset-sync-choice [data-p="bookreader"]')).toBeHidden();
    // ?sync-preview=1 la enseña (y se queda); =0 la vuelve a esconder.
    await page.goto('/?sync-preview=1');
    await page.goto('/');
    await page.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
    await expect(page.locator('#appset-sync-choice [data-p="bookreader"]')).toBeVisible();
    await page.goto('/?sync-preview=0');
    await page.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
    await expect(page.locator('#appset-sync-choice [data-p="bookreader"]')).toBeHidden();
  });

  test('con Plus activo la opción BookReader se enseña sin ?sync-preview', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('bookreader_license',
      JSON.stringify({ key: 'BKRD-TEST-PLUS', activationId: 'x', validatedAt: Date.now(), revoked: false })));
    await page.goto('/');
    await page.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
    await expect(page.locator('#appset-sync-choice [data-p="bookreader"]')).toBeVisible();
  });

  test('Ajustes → Datos: elegir BookReader, activarlo, enlace y clave de recuperación', async ({ page, context }) => {
    // Como en producción por defecto (ADR-056 opción B): sin ficheros de libro.
    const server = await createSyncServer({ FILES_ENABLED: '0' });
    await installSyncServer(page, server);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await enableSyncPreview(page);
    await page.addInitScript(() => {
      localStorage.setItem('bookreader_license', JSON.stringify({ key: 'BKRD-TEST-UI', activationId: 'm', validatedAt: Date.now(), revoked: false }));
    });
    await page.goto('/');
    await page.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
    const seg = page.locator('#appset-sync-choice');
    await expect(seg.locator('.segmented-btn.active')).toHaveAttribute('data-p', 'none');
    await expect(page.locator('#appset-sync-pane-none')).toBeVisible();
    await expect(page.locator('#appset-sync-pane-drive')).toBeHidden();

    await seg.locator('[data-p="bookreader"]').click();
    await expect(page.locator('#appset-sync-pane-bookreader')).toBeVisible();
    await page.locator('#appset-br-enable').click();
    // Con esta licencia no hay nada: pregunta antes de crear un sync vacío (F1).
    await expect(page.locator('.dlg-card')).toContainText('¿Ya usas el sync en otro dispositivo?');
    expect(server.env.DB._raw.prepare('SELECT COUNT(*) AS n FROM objects').get().n).toBe(0);
    await page.locator('.dlg-option', { hasText: 'No, es el primero' }).click();
    await expect(page.locator('#appset-data-msg')).toContainText('Sync de BookReader activado');
    await expect(page.locator('#appset-br-on')).toBeVisible();
    await expect(page.locator('#appset-br-space-data')).toContainText('libres');
    await expect(page.locator('#appset-br-status')).toContainText('los archivos de los libros no');

    // «Añadir un dispositivo»: QR + enlace de un solo uso, con cuenta atrás (F2).
    await expect(page.locator('#appset-br-pairlink')).toContainText('Añadir un dispositivo');
    await page.locator('#appset-br-pairlink').click();
    await expect(page.locator('.pair-card svg.pair-qr')).toBeVisible();
    await expect(page.locator('.pair-timer')).toContainText(/Caduca en (10:00|9:\d\d)/);
    await page.locator('.pair-copy').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/#pair2=[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{22}$/);
    await expect(page.locator('.pair-state')).toContainText('Enlace copiado');
    // Cerrar sin usarlo anula el código.
    await page.locator('.pair-close').click();
    await expect(page.locator('.pair-card')).toHaveCount(0);
    await expect.poll(() => server.env.DB._raw.prepare('SELECT COUNT(*) AS n FROM pair_codes').get().n).toBe(0);
    await page.locator('#appset-br-recovery').click();
    await expect(page.locator('#appset-br-recovery-code')).toHaveText(/^([0-9A-Z]{4}-){13}[0-9A-Z]{2}$/);

    // Reabrir la sección marca BookReader como el sync en uso.
    await page.evaluate(async () => {
      const S = await import('/js/ui/app-settings.js');
      S.close();
      S.open('data');
    });
    await expect(seg.locator('.segmented-btn.active')).toHaveAttribute('data-p', 'bookreader');
    expect(server.env.DB._raw.prepare('SELECT COUNT(*) AS n FROM objects').get().n).toBeGreaterThan(1);
  });

  test('Ajustes → Datos: un segundo dispositivo recupera con la clave tecleada', async ({ browser }) => {
    const server = await createSyncServer();
    const pc = await browser.newContext();
    const otro = await browser.newContext();
    for (const c of [pc, otro]) { await installSyncServer(c, server); await seedBookReaderSync(c); await enableSyncPreview(c); }
    const a = await pc.newPage();
    await a.goto('/');
    const code = await a.evaluate(async () => {
      const A = await import('/js/sync/bookreader-auth.js');
      await A.enable({ firstDevice: true });
      const H = await import('/js/highlights.js');
      H.setBook('libro-r');
      H.add('epubcfi(/6/2!/4/2)', 'recuperado', '#ffeb3b', 'c1', '');
      await (await import('/js/sync/engine.js')).syncNow();
      return A.recoveryCode();
    });
    // El otro dispositivo no tiene la clave: al activar, pide emparejar o la clave.
    const b = await otro.newPage();
    await b.goto('/');
    await b.evaluate(() => localStorage.removeItem('bookreader_sync_provider'));
    await b.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
    await b.locator('#appset-sync-choice [data-p="bookreader"]').click();
    await b.locator('#appset-br-enable').click();
    await expect(b.locator('#appset-br-pair')).toBeVisible();
    await b.locator('#appset-br-code').fill(code.toLowerCase());
    await b.locator('#appset-br-usecode').click();
    await expect(b.locator('#appset-br-on')).toBeVisible();
    await expect.poll(() => highlights(b, 'libro-r')).toEqual(['recuperado']);
    await pc.close();
    await otro.close();
  });

  test('Añadir un dispositivo: el portátil enseña el código, el PC con otra licencia lo abre y el portátil lo ve', async ({ browser }) => {
    const server = await createSyncServer();
    const portatil = await browser.newContext();
    const pcTrabajo = await browser.newContext();
    for (const c of [portatil, pcTrabajo]) { await installSyncServer(c, server); await enableSyncPreview(c); }
    await seedBookReaderSync(portatil, 'BKRD-LIC-PORTATIL');
    const a = await portatil.newPage();
    await a.goto('/');
    await a.evaluate(async () => {
      await (await import('/js/sync/bookreader-auth.js')).enable({ firstDevice: true });
      const H = await import('/js/highlights.js');
      H.setBook('libro-p');
      H.add('epubcfi(/6/2!/4/2)', 'del portátil', '#ffeb3b', 'c1', '');
      await (await import('/js/sync/engine.js')).syncNow();
    });
    await a.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
    await a.locator('#appset-br-pairlink').click();
    await expect(a.locator('.pair-card svg.pair-qr')).toBeVisible();
    const link = await a.evaluate(() => (document.querySelector('.pair-qr-box') as HTMLElement).dataset.link!);

    // El PC del trabajo tiene OTRA licencia (el caso de Luis): el enlace la cambia, avisando.
    await seedBookReaderSync(pcTrabajo, 'BKRD-LIC-TRABAJO');
    const b = await pcTrabajo.newPage();
    await b.goto('/' + link.slice(link.indexOf('#')));
    await expect(b.locator('.dlg-card')).toContainText('Este dispositivo tiene otra licencia');
    await b.locator('.dlg-ok', { hasText: 'Usar esa licencia' }).click();
    await expect.poll(() => highlights(b, 'libro-p'), { timeout: 15000 }).toEqual(['del portátil']);
    expect(await b.evaluate(() => JSON.parse(localStorage.getItem('bookreader_license')!).key)).toBe('BKRD-LIC-PORTATIL');

    // El portátil lo ve sin hacer nada.
    await expect(a.locator('.pair-state')).toContainText('Emparejado con', { timeout: 10000 });
    await expect(a.locator('svg.pair-qr')).toHaveCount(0);

    // El mismo enlace otra vez en el mismo PC: ya no vale, pero este ya está emparejado y lo dice.
    const c = await pcTrabajo.newPage();
    await c.goto('/' + link.slice(link.indexOf('#')));
    await expect(c.locator('.dlg-card')).toContainText('este dispositivo ya está unido a tu sync');
    await portatil.close();
    await pcTrabajo.close();
  });

  test('«Ya lo uso en otro» con otra licencia: la clave de recuperación avisa de la licencia y lleva a Licencia', async ({ browser }) => {
    const server = await createSyncServer();
    const pc = await browser.newContext();
    const otro = await browser.newContext();
    for (const c of [pc, otro]) { await installSyncServer(c, server); await enableSyncPreview(c); }
    await seedBookReaderSync(pc, 'BKRD-LIC-AAAA');
    await seedBookReaderSync(otro, 'BKRD-LIC-BBBB');
    const a = await pc.newPage();
    await a.goto('/');
    const code = await a.evaluate(async () => {
      const A = await import('/js/sync/bookreader-auth.js');
      await A.enable({ firstDevice: true });
      return A.recoveryCode();
    });
    const b = await otro.newPage();
    await b.goto('/');
    await b.evaluate(() => localStorage.removeItem('bookreader_sync_provider'));
    await b.evaluate(async () => (await import('/js/ui/app-settings.js')).open('data'));
    await b.locator('#appset-sync-choice [data-p="bookreader"]').click();
    await b.locator('#appset-br-enable').click();
    await b.locator('.dlg-option', { hasText: 'Sí, ya lo uso en otro' }).click();
    await expect(b.locator('#appset-br-pair')).toBeVisible();
    await expect(b.locator('#appset-br-pair-text')).toContainText('Añadir un dispositivo');
    await expect(b.locator('#appset-br-startover')).toBeHidden();
    // No se creó nada bajo la licencia de este dispositivo.
    expect(server.env.DB._raw.prepare('SELECT COUNT(DISTINCT user) AS n FROM objects').get().n).toBe(1);
    await b.locator('#appset-br-code').fill(code);
    await b.locator('#appset-br-usecode').click();
    await expect(b.locator('#appset-data-msg')).toContainText('otra licencia');
    await expect(b.locator('#appset-br-golicense')).toBeVisible();
    expect(await b.evaluate(() => localStorage.getItem('bookreader_sync_key'))).toBeNull();
    await pc.close();
    await otro.close();
  });
});
