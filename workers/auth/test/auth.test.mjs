// Tests del Worker de tokens de Google. La lista de orígenes se lee del wrangler.toml de verdad:
// así se prueba lo que se despliega, no una copia. Google es un doble: aquí no sale nada a la red.
//
//   npm run test:auth

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';

const TOML = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
const ALLOWED_ORIGINS = TOML.match(/^ALLOWED_ORIGINS = "([^"]*)"$/m)[1];
const env = { ALLOWED_ORIGINS, GOOGLE_CLIENT_ID: 'cliente-test', GOOGLE_CLIENT_SECRET: 'secreto-test' };

const BOOKREADER = ['http://localhost:8000', 'https://bookreader.raiatech.com', 'https://luisgonzalezbernal.com'];
const FNF = 'https://fnf-cuaderno-pruebas.luisgonzalezb93.workers.dev';
const AJENOS = [
  'https://ejemplo.com',
  'https://luisgonzalezb93.workers.dev',
  'https://otro.luisgonzalezb93.workers.dev',
  'https://x.fnf-cuaderno-pruebas.luisgonzalezb93.workers.dev',
  'https://xfnf-cuaderno-pruebas.luisgonzalezb93.workers.dev',
  'http://fnf-cuaderno-pruebas.luisgonzalezb93.workers.dev',
  FNF + '.ejemplo.com',
  FNF + ':8443',
  FNF + '/',
  FNF + ',https://bookreader.raiatech.com',
  'null',
  '',
  undefined, // sin cabecera Origin
];

const fetchReal = globalThis.fetch;
let llamadas;
beforeEach(() => {
  llamadas = [];
  globalThis.fetch = async (url, init) => {
    llamadas.push({ url, params: Object.fromEntries(init.body) });
    return Response.json({ access_token: 'at' });
  };
});
afterEach(() => { globalThis.fetch = fetchReal; });

function pedir(method, origin, path = '/auth/refresh', body = { refresh_token: 'rt' }) {
  return worker.fetch(new Request('https://auth.test' + path, {
    method,
    headers: origin === undefined ? {} : { Origin: origin },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  }), env);
}

function corsExacto(res, origin) {
  assert.equal(res.headers.get('access-control-allow-origin'), origin);
  assert.equal(res.headers.get('access-control-allow-methods'), 'POST, OPTIONS');
  assert.equal(res.headers.get('access-control-allow-headers'), 'Content-Type');
  assert.equal(res.headers.get('vary'), 'Origin');
}

test('la lista es exactamente la de BookReader más la web de pruebas de FnF', () => {
  assert.deepEqual(ALLOWED_ORIGINS.split(','), [...BOOKREADER, FNF]);
});

for (const origin of [...BOOKREADER, FNF]) {
  test('permitido: ' + origin, async () => {
    const pre = await pedir('OPTIONS', origin);
    assert.equal(pre.status, 200);
    corsExacto(pre, origin);
    assert.equal(llamadas.length, 0);

    const refresh = await pedir('POST', origin);
    assert.equal(refresh.status, 200);
    corsExacto(refresh, origin);
    assert.deepEqual(await refresh.json(), { access_token: 'at' });

    const redirect = origin + '/auth/callback.html';
    const exchange = await pedir('POST', origin, '/auth/exchange', { code: 'c', redirect_uri: redirect, code_verifier: 'v' });
    assert.equal(exchange.status, 200);
    corsExacto(exchange, origin);

    const cliente = { client_id: 'cliente-test', client_secret: 'secreto-test' };
    assert.deepEqual(llamadas, [
      { url: 'https://oauth2.googleapis.com/token', params: { ...cliente, grant_type: 'refresh_token', refresh_token: 'rt' } },
      { url: 'https://oauth2.googleapis.com/token', params: { ...cliente, grant_type: 'authorization_code', code: 'c', redirect_uri: redirect, code_verifier: 'v' } },
    ]);
  });
}

for (const origin of AJENOS) {
  test('rechazado: ' + (origin === undefined ? '(sin Origin)' : JSON.stringify(origin)), async () => {
    for (const method of ['OPTIONS', 'POST']) {
      const res = await pedir(method, origin);
      assert.equal(res.status, 403, method);
      assert.equal(res.headers.get('access-control-allow-origin'), null);
    }
    assert.equal(llamadas.length, 0, 'un origen rechazado no llega a Google');
  });
}
