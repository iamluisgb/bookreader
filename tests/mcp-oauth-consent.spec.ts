import { test, expect } from '@playwright/test';
import { createHash, randomBytes } from 'node:crypto';
import { createSyncServer, installSyncServer, seedBookReaderSync, enableSyncPreview, SYNC_URL } from './bookreader-sync-mock';

// MON4 · Conectar un agente por OAuth (ChatGPT, claude.ai…): el Worker manda al usuario a la app
// con `#mcp-connect=<id>`; la app enseña quién pide acceso y qué podrá hacer, con los permisos
// recortados a los de sus tokens personales, y al aceptar vuelve al cliente con el código. El
// Worker es el real (workers/sync/src/oauth.js), dentro del proceso del test.

const CB = 'https://chatgpt.com/connector_platform_oauth_redirect';
const b64u = (b: Buffer) => b.toString('base64url');

async function startAuthorize(server: any) {
  const send = (path: string, init: RequestInit = {}) => server.worker.fetch(new Request(SYNC_URL + path, { redirect: 'manual', ...init }), server.env);
  const reg = await (await send('/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'ChatGPT', redirect_uris: [CB] }) })).json();
  const verifier = b64u(randomBytes(32));
  const challenge = b64u(createHash('sha256').update(verifier).digest());
  const q = new URLSearchParams({ response_type: 'code', client_id: reg.client_id, redirect_uri: CB, code_challenge: challenge, code_challenge_method: 'S256', state: 'st', scope: 'read write text library', resource: SYNC_URL + '/mcp' });
  const loc = (await send('/authorize?' + q)).headers.get('Location')!;
  const id = new URL(loc).hash.split('=')[1];
  const exchange = async (code: string) => (await send('/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier, client_id: reg.client_id, redirect_uri: CB }).toString(),
  })).json();
  return { id, exchange };
}

async function setup(page: any) {
  const server = await createSyncServer();
  await installSyncServer(page, server);
  await seedBookReaderSync(page);
  await enableSyncPreview(page);
  await page.route('https://chatgpt.com/**', (r: any) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>ChatGPT</p>' }));
  await page.goto('/');
  await page.evaluate(async () => {
    const A = await import('/js/sync/bookreader-auth.js');
    await A.enable({ firstDevice: true });
    await (await import('/js/sync/engine.js')).syncNow();   // el manifiesto prueba la clave
    await A.createMcpToken('Claude Code', { scopes: ['write', 'text'] });
  });
  return server;
}

test('aceptar: enseña el cliente y solo los permisos del tope, y vuelve a ChatGPT con código e iss', async ({ page }) => {
  const server = await setup(page);
  const { id, exchange } = await startAuthorize(server);
  await page.goto('/?c=1#mcp-connect=' + id);
  await expect(page.getByText('¿Conectar «ChatGPT» a tu biblioteca?')).toBeVisible();
  await expect(page.getByText(/volverás a chatgpt\.com/)).toBeVisible();
  const checks = page.locator('input[data-check="scopes"]');
  await expect(checks).toHaveCount(2);   // write y text; library no, aunque se pidió
  await expect(page.locator('input[data-check="scopes"][value="library"]')).toHaveCount(0);
  await page.locator('input[data-check="scopes"][value="write"]').uncheck();
  await page.locator('.dlg-ok').click();
  await page.waitForURL(/chatgpt\.com/);
  const u = new URL(page.url());
  expect(u.searchParams.get('state')).toBe('st');
  expect(u.searchParams.get('iss')).toBe(SYNC_URL);
  const tok = await exchange(u.searchParams.get('code')!);
  expect(tok.scope).toBe('read text');
  expect(tok.access_token).toMatch(/^br-mcp-/);
});

test('rechazar vuelve con access_denied; el id sale de la URL; una petición vieja lo dice', async ({ page }) => {
  const server = await setup(page);
  const { id } = await startAuthorize(server);
  await page.goto('/?c=2#mcp-connect=' + id);
  await expect(page.locator('.dlg-cancel')).toHaveText('Rechazar');
  expect(await page.evaluate(() => location.hash)).not.toContain('mcp-connect');
  await page.locator('.dlg-cancel').click();
  await page.waitForURL(/chatgpt\.com/);
  expect(new URL(page.url()).searchParams.get('error')).toBe('access_denied');

  await page.goto('/?c=3#mcp-connect=' + id);
  await expect(page.getByText('La petición de conexión ha caducado o ya se respondió. Vuelve a empezar desde el agente.')).toBeVisible();
});
