// El buscador de la portada: mismos libros se escriba como se escriba el autor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { autor, limpiaAutor } from '../autores.mjs';

const leer = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const { crearBuscador, dista } = await import(`data:text/javascript;base64,${Buffer.from(leer('assets/landing/portada/buscador.js')).toString('base64')}`);
const b = crearBuscador();
b.carga(leer('assets/muestra/torre-cerca.txt'), 'es');
const bloques = (pre, d) => Array.from({ length: Math.ceil((d.total - d.cerca) / d.bloque) }, (_, k) => leer(`assets/muestra/${pre}-resto-${k}.txt`));
for (const t of bloques('torre', JSON.parse(leer('assets/muestra/torre.json')))) b.carga(t, 'en');
const de = (q) => b.buscar(q).r.map((i) => b.libros[i]);

test('los datos cuadran con torre.json', () => {
  assert.equal(b.libros.length, JSON.parse(leer('assets/muestra/torre.json')).total);
  assert.ok(b.libros.every((l) => l.id && l.t && l.a !== undefined && l.g));
  assert.equal(b.libros.filter((l) => /BCE|\[|\?/.test(l.a)).length, 0);
});
test('un autor sale entero en cualquier idioma y con erratas, castellano primero', () => {
  for (const [nombre, formas] of [['Aristóteles', ['aristoteles', 'Aristotle', 'aristoteels']], ['León Tolstói', ['tolstoi', 'Tolstoy']], ['Friedrich Nietzsche', ['nietzche']]]) {
    const n = b.libros.filter((l) => l.a === nombre).length;
    for (const f of formas) { const r = de(f); assert.equal(r.filter((l) => l.a === nombre).length, n, f); assert.equal(r[0].g, 'es', f); }
  }
});
test('el título exacto va delante', () => {
  assert.equal(de('niebla')[0].t, 'Niebla');
  assert.equal(de('platon republica')[0].a, 'Platón');
  assert.equal(de('zzqqxx').length, 0);
});
test('limpia las fichas', () => {
  assert.equal(limpiaAutor('Charles [Editor] Dickens').nombre, 'Charles Dickens');
  assert.equal(limpiaAutor('Henry Mrs. Wood').nombre, 'Mrs. Henry Wood');
  assert.equal(autor('71 BCE-20 BCE Virgil').n, 'Virgilio');
  assert.equal(autor('Alejandro Dumas (hijo)').n, 'Alejandro Dumas (hijo)');
  assert.equal(dista('platon', 'paltón'.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), 2), 1);
});
