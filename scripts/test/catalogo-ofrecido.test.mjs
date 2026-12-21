// Lo que la biblioteca libre dice de sí misma tiene que ser lo que ofrece.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const leer = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const json = (f) => JSON.parse(leer(`assets/muestra/${f}`));
const cat = json('catalogo.json');
const es = json('catalogo-es.json');
const fondo = json('catalogo-completo.json');
const manifest = json('manifest.json').books;
const seDeFuera = cat.se.filter((b) => !b.id);

test('el total es la suma de lo que pinta la página', () => {
  const pg = es.pg.length + fondo.pg.length;
  const el = (es.el || []).length + (fondo.el || []).length;
  assert.equal(pg, cat.pgIds.length);
  assert.equal(el, cat.elIds.length);
  assert.equal(cat.total, cat.se.length + cat.tecnicos.length + json('wikisource.json').books.length + pg + el);
});

test('la cifra de las páginas y de la app es el total redondeado a miles hacia abajo', () => {
  const miles = Math.floor(cat.total / 1000);
  for (const f of ['samples/index.html', 'es/muestra/index.html', 'app/js/library/view.js', 'app/js/i18n.js']) {
    const cifras = [...leer(f).matchAll(/(\d+)[.,]000 (?:libros|clásicos|free books|public-domain)/g)].map((m) => Number(m[1]));
    assert.ok(cifras.length, `${f} no dice ninguna cifra`);
    assert.deepEqual([...new Set(cifras)], [miles], f);
  }
});

test('Standard Ebooks se nombra como fuente solo si se ofrece', () => {
  for (const f of ['samples/index.html', 'es/muestra/index.html']) {
    const lede = leer(f).match(/<h1 id="libre-h">[\s\S]*?<\/p>/)[0];
    assert.equal(/Standard Ebooks/.test(lede), seDeFuera.length > 0, f);
  }
});

test('las ediciones propias del catálogo son ficheros de este sitio', () => {
  for (const b of cat.se.filter((x) => x.id)) assert.equal(manifest.find((m) => m.id === b.id)?.se, b.p);
});

test('lo que Standard Ebooks tapaba vuelve por Gutenberg', { skip: seDeFuera.length > 0 }, () => {
  const ids = new Set(cat.pgIds);
  for (const [n, titulo] of [[345, 'Dracula'], [1342, 'Pride and Prejudice'], [1661, 'Sherlock Holmes'], [11, 'Alice']]) assert.ok(ids.has(n), titulo);
});

test('la portada solo lleva libros del catálogo', () => {
  const ids = new Set([...cat.se.map((b) => b.id), ...cat.tecnicos.map((b) => `tec:${b.id}`), ...cat.pgIds.map((n) => `pg:${n}`)]);
  assert.ok(cat.portada.length >= 8);
  for (const id of cat.portada) assert.ok(ids.has(id), id);
});

// Regla del sitio: dominio público en España, o sea, firmantes muertos antes de 1946. Wells murió en 1946,
// así que hasta el 1-ene-2027 no se ofrece (BACKLOG P40). Al reponerlo, este test se borra.
test('The Time Machine no se ofrece ni se publica todavía', () => {
  assert.ok(!manifest.some((b) => /wells/i.test(b.author)));
  assert.ok(!cat.se.some((b) => /h-g-wells/.test(b.p)));
  assert.ok(!cat.portada.includes('time-machine'));
  assert.ok(!existsSync(new URL('../../assets/muestra/time-machine.epub', import.meta.url)));
  for (const f of ['samples/index.html', 'es/muestra/index.html', 'app/js/samples.js']) assert.doesNotMatch(leer(f), /sample=time-machine|id: 'time-machine'|time-machine\.epub/, f);
});
