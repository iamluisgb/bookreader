// medir-semana: lectura de exportaciones de Search Console y formato de las líneas 2-8, sin red.
//   node --test scripts/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCsv,
  numero,
  leerCsvRendimiento,
  leerCsvPaginas,
  agregarRendimiento,
  extraerUrls,
  urlsSitemap,
  lineas,
  resumirObservability,
  mismaUrl,
} from '../medir-semana.mjs';

const S = 'https://bookreader.raiatech.com';

test('CSV: comillas, comas dentro de un campo, CRLF y BOM', () => {
  assert.deepEqual(parseCsv('\ufeffa,b\r\n"x, y","z ""q"""\r\n\r\n'), [
    ['a', 'b'],
    ['x, y', 'z "q"'],
  ]);
});

test('números: miles con punto o coma, decimales con coma o punto, porcentajes', () => {
  assert.equal(numero('1.234'), 1234);
  assert.equal(numero('1,234'), 1234);
  assert.equal(numero('3,5'), 3.5);
  assert.equal(numero('3.5'), 3.5);
  assert.equal(numero('12 %'), 12);
  assert.equal(numero(''), null);
});

test('exportación de rendimiento en español', () => {
  const csv =
    'Páginas principales,Clics,Impresiones,CTR,Posición\n' +
    `${S}/read/a/b/,3,120,"2,5 %","8,4"\n` +
    `${S}/,10,1.500,"0,7 %","12,0"\n`;
  const f = leerCsvRendimiento(csv);
  assert.deepEqual(f[0], { url: `${S}/read/a/b/`, clics: 3, impresiones: 120, posicion: 8.4 });
  assert.equal(f[1].impresiones, 1500);
});

test('exportación de rendimiento en inglés y cabecera desconocida', () => {
  const f = leerCsvRendimiento(
    'Top pages,Clicks,Impressions,CTR,Position\nhttps://x/,1,2,50%,3.5\n',
  );
  assert.deepEqual(f[0], { url: 'https://x/', clics: 1, impresiones: 2, posicion: 3.5 });
  assert.throws(() => leerCsvRendimiento('a,b\n1,2\n'), /sin columnas/);
});

test('exportación de páginas indexadas: solo URLs', () => {
  const urls = leerCsvPaginas(
    `URL,Último rastreo\n${S}/read/a/b/,2026-11-20\n${S}/es/,2026-11-21\nbasura,\n`,
  );
  assert.deepEqual(urls, [`${S}/read/a/b/`, `${S}/es/`]);
});

test('agregado: posición ponderada por impresiones y URL con más clics', () => {
  const filas = [
    { url: `${S}/read/a/b/`, clics: 3, impresiones: 100, posicion: 10 },
    { url: `${S}/read/c/d`, clics: 5, impresiones: 300, posicion: 20 },
    { url: `${S}/`, clics: 50, impresiones: 9000, posicion: 3 },
  ];
  const a = agregarRendimiento(filas, [`${S}/read/a/b/`, `${S}/read/c/d/`]);
  assert.equal(a.clics, 8);
  assert.equal(a.impresiones, 400);
  assert.equal(a.posicion, 17.5);
  assert.deepEqual(a.top, { ruta: '/read/c/d', clics: 5 });
  assert.deepEqual(agregarRendimiento(filas, []), {
    clics: 0,
    impresiones: 0,
    posicion: null,
    top: null,
  });
});

test('URLs nuevas: completas o en ruta, sin duplicar; sitemap', () => {
  const md = `Lote 0, 12-dic\n- ${S}/read/a/b/ (solicitada)\n- \`/es/leer/c/d/\`\n- ${S}/read/a/b/\n`;
  assert.deepEqual(extraerUrls(md), [`${S}/read/a/b/`, `${S}/es/leer/c/d/`]);
  assert.deepEqual(
    urlsSitemap('<url><loc> https://x/ </loc></url><url><loc>https://x/es/</loc></url>'),
    ['https://x/', 'https://x/es/'],
  );
  assert.ok(mismaUrl(`${S}/read/a/b`, `${S}/read/a/b/?x=1`));
});

const ok = { ok: true };
const todoOk = {
  indexacion: ok,
  rendimiento: ok,
  referentes: ok,
  umami: ok,
  waitlist: ok,
  mcp: ok,
};
const base = {
  publicadas_nuevas: 14,
  indexadas_nuevas: 7,
  indexadas_total: 30,
  impresiones_nuevas: 40,
  clics_nuevas: 2,
  posicion_media: 18.25,
  top_url: { ruta: '/read/a/b/', clics: 2 },
  referentes: {
    'www.google.com': 50,
    'news.ycombinator.com': 3,
    'chatgpt.com': 2,
    '(directo)': 9,
    'bookreader.raiatech.com': 4,
  },
  app_visitas: 12,
  primer_mazo: 1,
  vuelta_7d: 0,
  altas_semana: 1,
  altas_total: 1,
  mcp_llamadas: 531,
  mcp_tokens: 2,
};

test('líneas 2-8 con todas las fuentes y la semana anterior', () => {
  const L = lineas(
    { ...base, fuentes: todoOk },
    { indexadas_total: 28, impresiones_nuevas: 10, clics_nuevas: 0, app_visitas: 8 },
  );
  assert.equal(L[2], '2. Indexadas: 7/14 (50 %) · total sitio 30 (antes 28)');
  assert.equal(L[3], '3. Impresiones URLs nuevas: 40 (antes 10) · posición media 18.3');
  assert.equal(L[4], '4. Clics URLs nuevas: 2 (antes 0) · la URL con más clics: /read/a/b/ (2)');
  assert.equal(
    L[5],
    '5. Referentes no-Google: news.ycombinator.com 3 · IA: chatgpt.com 2, claude.ai 0',
  );
  assert.equal(L[6], '6. Página → /app/: 12 (antes 8)');
  assert.equal(L[7], '7. Altas (waitlist): +1 (total 1)');
  assert.equal(
    L[8],
    '8. MCP: 531 llamadas en 2 tokens distintos · activación: primer mazo 1, vuelta a 7 d 0',
  );
});

test('sin porcentaje sobre bases de menos de 10', () => {
  const L = lineas({ ...base, publicadas_nuevas: 9, indexadas_nuevas: 3, fuentes: todoOk });
  assert.equal(L[2], '2. Indexadas: 3/9 · total sitio 30');
});

test('fuente caída: «sin dato (motivo)», nunca cero', () => {
  const caida = { ok: false, motivo: 'falta GSC_CREDENTIALS' };
  const L = lineas({
    ...base,
    fuentes: {
      ...todoOk,
      indexacion: caida,
      rendimiento: caida,
      umami: { ok: false, motivo: 'sin Umami' },
      mcp: { ok: false, motivo: 'muestreado 1:10' },
    },
  });
  assert.equal(L[2], '2. Indexadas: sin dato (falta GSC_CREDENTIALS)');
  assert.equal(L[3], '3. Impresiones URLs nuevas: sin dato (falta GSC_CREDENTIALS)');
  assert.equal(L[4], '4. Clics URLs nuevas: sin dato (falta GSC_CREDENTIALS)');
  assert.equal(L[6], '6. Página → /app/: sin dato (sin Umami)');
  assert.equal(L[8], '8. MCP: sin dato (muestreado 1:10) · activación: sin dato (sin Umami)');
});

test('sin URLs nuevas publicadas lo dice, no pone 0/0', () => {
  const L = lineas({ ...base, publicadas_nuevas: 0, indexadas_nuevas: 0, fuentes: todoOk });
  assert.equal(L[2], '2. Indexadas: sin URLs nuevas publicadas · total sitio 30');
  assert.equal(L[3], '3. Impresiones URLs nuevas: sin URLs nuevas publicadas');
});

test('Observability: suma por token y detecta el muestreo', () => {
  const r = resumirObservability({
    calculations: [
      {
        aggregates: [
          { groupKey: 'a', count: 500, value: 500, sampleInterval: 1 },
          { groupKey: 'b', count: 31, value: 31, sampleInterval: 1 },
        ],
      },
    ],
  });
  assert.deepEqual(r, { porToken: { a: 500, b: 31 }, muestreo: 1 });
  assert.equal(
    resumirObservability({
      calculations: [
        { aggregates: [{ groupKey: 'a', count: 700, value: 7000, sampleInterval: 10 }] },
      ],
    }).muestreo,
    10,
  );
  assert.deepEqual(resumirObservability({}), { porToken: {}, muestreo: 1 });
});
