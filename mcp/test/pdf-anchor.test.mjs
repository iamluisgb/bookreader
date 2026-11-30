// app/js/pdf-anchor.js (P61 F1): colocar un subrayado de PDF a partir de su texto, con la
// geometría de getTextContent de pdf.js. Aquí con un textContent sintético de geometría conocida;
// contra un PDF real se midió aparte (8/8 pasajes, error ≤0,16 % de página frente a PyMuPDF).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skeleton, locateOnPage, locate, searchOrder } from '../../app/js/pdf-anchor.js';

// Página de 600×800 puntos: la transformación de pdf.js voltea el eje y.
const VIEWPORT = { width: 600, height: 800, scale: 1, transform: [1, 0, 0, -1, 0, 800] };
// Un item de texto en (x, y desde abajo), cuerpo 10, monoespaciado de 5 pt por carácter.
const item = (str, x, yFromBottom) => ({ str, transform: [10, 0, 0, 10, x, yFromBottom], width: 5 * str.length, fontName: 'f1' });
const MONO = { styles: { f1: { fontFamily: 'monospace' } } };

const page = (...items) => ({ ...MONO, items });

test('skeleton: ignora espacios, puntuación, mayúsculas, tildes y abre ligaduras', () => {
  assert.equal(skeleton('“Every  link,” ﬁne—Ámbito'), 'everylinkfineambito');
});

test('un pasaje de dos líneas: un rect por línea, en fracciones de la página', () => {
  const tc = page(item('Intro text. "Every link type', 100, 700), item('should answer," and more.', 100, 686));
  const r = locateOnPage(tc, VIEWPORT, '"Every link type should answer,"');
  assert.equal(r.count, 1);
  assert.equal(r.rects.length, 2);
  const [a, b] = r.rects;
  // Línea 1: desde la comilla (carácter 12 de 28) hasta el final; incluye la comilla del borde.
  assert.ok(Math.abs(a.left - (100 + 5 * 12) / 600) < 1e-9, 'empieza en la comilla');
  assert.ok(Math.abs(a.width - (5 * 16) / 600) < 1e-9);
  assert.ok(Math.abs(a.top - (800 - 700 - 8) / 800) < 1e-9, 'top = línea base − 0,8 × cuerpo');
  // Línea 2: de «should» a la comilla que cierra (15 caracteres).
  assert.ok(Math.abs(b.left - 100 / 600) < 1e-9);
  assert.ok(Math.abs(b.width - (5 * 15) / 600) < 1e-9, 'acaba tras «,"»');
});

test('ambiguo y no encontrado no colocan nada', () => {
  const tc = page(item('Palantir docs. Palantir blog.', 50, 600));
  assert.deepEqual(locateOnPage(tc, VIEWPORT, 'Palantir'), { count: 2, rects: null });
  assert.deepEqual(locateOnPage(tc, VIEWPORT, 'Foundry'), { count: 0, rects: null });
});

test('searchOrder: la pista, sus vecinas y después el resto, sin salirse del libro', () => {
  assert.deepEqual(searchOrder(2, 6), [2, 1, 3, 4, 5, 6]);
  assert.deepEqual(searchOrder(null, 3), [1, 2, 3]);
});

test('locate: encuentra el pasaje en otra página que la indicada; ambiguo entre páginas; demasiado corto', async () => {
  const pages = {
    1: page(item('Cover of the report', 50, 700)),
    2: page(item('Nothing to see here', 50, 700)),
    3: page(item('Security should be expressed in domain terms', 50, 700)),
    4: page(item('Shared footer line', 50, 50)),
    5: page(item('Shared footer line', 50, 50)),
  };
  const pageContent = async (p) => ({ textContent: pages[p], viewport: VIEWPORT });
  const moved = await locate({ text: 'Security should be expressed in domain terms', page: 1, total: 5, pageContent });
  assert.equal(moved.status, 'placed');
  assert.equal(moved.page, 3, 'la página vieja era una pista: el texto estaba dos más allá');
  const twice = await locate({ text: 'Shared footer line', page: 1, total: 5, pageContent });
  assert.deepEqual(twice, { status: 'ambiguous', pages: [4, 5] }, 'en orden de página');
  assert.equal((await locate({ text: 'No such passage anywhere', page: 2, total: 5, pageContent })).status, 'not_found');
  assert.equal((await locate({ text: 'Se', page: 3, total: 5, pageContent })).status, 'not_found', 'menos de 4 letras no se casa');
});
