import { test, expect, Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { installDriveMocks, seedDriveToken, createDriveState } from './drive-mock';

// Un libro que entra sin portada (subido por un agente con el MCP, o importado en otro equipo que
// aún no lo abrió) se quedaba con iniciales en todos los dispositivos hasta que alguien lo leía.
// Ahora, con la biblioteca a la vista, la app saca la portada del fichero remoto POR RANGOS (la
// página 1 del PDF; el índice del zip, el OPF y la imagen del EPUB), sin descargar el libro.

const PDF = path.join(__dirname, '..', 'evals', 'fixtures', 'p3-constitucion.pdf');
const EPUB = path.join(__dirname, '..', 'evals', 'fixtures', 'p2-progit.epub'); // 14 MB

const sync = (page: Page) => page.evaluate(async () => (await import('/js/sync/engine.js')).syncNow());

test('un libro que llega sin portada la saca del fichero remoto sin descargarlo', async ({ browser }) => {
  test.setTimeout(120000);
  const drive = createDriveState();
  const pc = await browser.newContext();
  const movil = await browser.newContext();
  for (const c of [pc, movil]) { await installDriveMocks(c, drive); await seedDriveToken(c); }

  // El PC sube los dos libros SIN portada, como hace el MCP (nadie los ha abierto).
  const a = await pc.newPage();
  await a.goto('/');
  const ids = await a.evaluate(async (files) => {
    const Store = await import('/js/library/store.js');
    const DB = await import('/js/ai/db.js');
    const out: string[] = [];
    for (const f of files) {
      const bytes = Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0));
      const id = await DB.hashBuffer(bytes.buffer.slice(0));
      await Store.putBook({ id, title: f.title, author: '', format: f.format, fileName: f.name,
        file: bytes.buffer, size: bytes.length, addedAt: Date.now(), progress: 0, status: 'unread', shelfIds: [] });
      out.push(id);
    }
    // Que el PC no se adelante a ponerles portada: aquí solo sube.
    localStorage.setItem('bookreader_cover_tries', JSON.stringify(Object.fromEntries(out.map((i) => [i, Date.now()]))));
    return out;
  }, [
    { b64: fs.readFileSync(PDF).toString('base64'), title: 'Constitución', format: 'pdf', name: 'c.pdf' },
    { b64: fs.readFileSync(EPUB).toString('base64'), title: 'Pro Git', format: 'epub', name: 'progit.epub' },
  ]);
  await sync(a);
  await a.evaluate(async () => (await import('/js/sync/blobs.js')).flush());
  await sync(a);

  // Una descarga entera tardaría un minuto: si la portada llega antes, salió de los rangos.
  drive.fullDelayMs = 60000;
  const b = await movil.newPage();
  await b.goto('/');
  await sync(b);
  await b.evaluate(async () => (await import('/js/library/view.js')).render());

  const portadas = () => b.evaluate(async (ids) => {
    const Store = await import('/js/library/store.js');
    return Promise.all(ids.map(async (id: string) => {
      const r = await Store.getRaw(id);
      return { cover: (r?.cover || '').slice(0, 11), file: Store.hasFile(r) };
    }));
  }, ids);
  await expect.poll(portadas, { timeout: 30000 }).toEqual([
    { cover: 'data:image/', file: false },
    { cover: 'data:image/', file: false },
  ]);
  expect(drive.rangeGets).toBeGreaterThan(0);
  // Y la tarjeta la enseña.
  await expect(b.locator(`.lib-card[data-id="${ids[1]}"] img.lib-cover-img`)).toBeVisible({ timeout: 10000 });

  // El sync la sube para los demás: el PC, que tampoco la tenía, la recibe.
  await sync(b);
  await sync(a);
  const enPc = await a.evaluate(async (id) => !!(await (await import('/js/library/store.js')).getRaw(id))?.cover, ids[0]);
  expect(enPc).toBe(true);
  await pc.close();
  await movil.close();
});
