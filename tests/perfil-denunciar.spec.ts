import { test, expect, Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createSyncServer, SyncServer } from './bookreader-sync-mock';

// Denunciar un perfil público (MON7): la página de verdad —plantilla, estilos y scripts del repo—
// servida por el Worker real con SU CSP, en el dominio público simulado. Así un script que la CSP no
// deje correr, o una ruta que no case entre la página y el Worker, rompe aquí.

const SITE = 'https://bookreader.raiatech.com';
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

async function setup(page: Page, lang = 'es'): Promise<SyncServer> {
  const server = await createSyncServer({
    ALLOWED_ORIGINS: SITE, PROFILE_TEMPLATE_HTML: fs.readFileSync('assets/perfil/plantilla.html', 'utf8'),
  });
  const call = (p: string, body: any, token = '') => server.worker.fetch(new Request(SITE + p, {
    method: 'POST', body: JSON.stringify(body), headers: { Origin: SITE, ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  }), server.env);
  const { token } = await (await call('/v1/sync-token', { license: 'BKRD-TEST-0001' })).json();
  const pub = await call('/v1/profile/publish', {
    format: 'bookreader-perfil', version: 2, handle: 'ana', profile: { lang, name: 'Ana' },
    shelves: [{ id: 's', name: 'Novela', books: ['a'] }],
    books: [{ id: 'a', title: 'Libro A', author: 'Autora', status: 'reading', pages: 300, spine: { bg: '#112233', ink: '#ffffff', muted: '#cccccc', title: 'Libro A', author: 'Autora' } }],
  }, token);
  expect(pub.status).toBe(200);
  await page.route(/^https?:\/\/(?!localhost)/, async (route) => {
    const r = route.request(), url = new URL(r.url());
    if (url.origin !== SITE) return route.abort();
    if (url.pathname.startsWith('/@')) {
      const body = r.method() === 'GET' ? undefined : r.postDataBuffer() || undefined;
      const res = await server.worker.fetch(new Request(r.url(), { method: r.method(), headers: await r.allHeaders(), body }), server.env);
      return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
    }
    const file = path.join(process.cwd(), url.pathname);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404 });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  return server;
}
const reports = (s: SyncServer) => s.env.DB._raw.prepare('SELECT handle, reason, text FROM profile_reports').all().map((r: any) => ({ ...r }));

test('denunciar desde la página: pide motivo, se guarda y lo dice', async ({ page }) => {
  const csp: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  const server = await setup(page);
  await page.goto(`${SITE}/@ana/`);
  await expect(page.locator('.pf-bk')).toHaveCount(1);
  await page.getByRole('button', { name: 'Denunciar este perfil' }).click();
  const dlg = page.getByRole('dialog', { name: 'Denunciar este perfil' });
  await expect(dlg).toBeVisible();
  // Sin motivo no sale nada.
  await dlg.getByRole('button', { name: 'Enviar denuncia' }).click();
  expect(reports(server)).toEqual([]);
  await dlg.getByLabel('¿Qué pasa?').selectOption('impersonation');
  await dlg.getByLabel('Detalles (opcional)').fill('Esa no es Ana.');
  await dlg.getByRole('button', { name: 'Enviar denuncia' }).click();
  await expect(dlg.getByRole('status')).toHaveText('Denuncia recibida. Gracias: la revisaremos.');
  await expect(dlg.getByRole('button', { name: 'Enviar denuncia' })).toBeHidden();
  expect(reports(server)).toEqual([{ handle: 'ana', reason: 'impersonation', text: 'Esa no es Ana.' }]);
  await dlg.getByRole('button', { name: 'Cerrar' }).click();
  await expect(dlg).toBeHidden();
  // El perfil sigue ahí, y al volver a abrir el formulario está vacío.
  await page.reload();
  await expect(page.locator('.pf-bk')).toHaveCount(1);
  expect(csp).toEqual([]);
});

test('si se pasa del tope lo dice y deja el texto; en inglés, los textos de la plantilla', async ({ page }) => {
  const server = await setup(page, 'en');
  server.env.REPORTS = { limit: async () => ({ success: false }) };
  await page.goto(`${SITE}/@ana/`);
  await page.getByRole('button', { name: 'Report this profile' }).click();
  await page.getByLabel('What’s wrong?').selectOption('spam');
  await page.getByLabel('Details (optional)').fill('Links');
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.locator('#pf-report-status')).toContainText('Too many reports');
  await expect(page.getByLabel('Details (optional)')).toHaveValue('Links');
  expect(reports(server)).toEqual([]);
});

test('incrustado o en vista previa no se ofrece denunciar', async ({ page }) => {
  await setup(page);
  for (const [p, shown] of [['/@ana/?embed=1', '.pf-embed-link'], ['/@nueva/?draft=1', '.pf-foot']]) {
    await page.goto(SITE + p);
    await expect(page.locator(shown)).toBeVisible();
    await expect(page.locator('#pf-report-open')).toBeHidden();
  }
});
