// Lomos de la torre de la portada: una línea por obra del catálogo libre (id, título, autor, idioma),
// ordenadas por género. Los recuentos por género van aparte y son lo único que hace falta para
// pintar la torre; los títulos llegan después, mientras se mira.
//   node scripts/torre-libros.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { autor, limpiaAutor, plano } from './autores.mjs';
const M = new URL('../assets/muestra/', import.meta.url);
const lee = (f) => JSON.parse(readFileSync(new URL(f, M)));
const completo = lee('catalogo-completo.json'), es = lee('catalogo-es.json'), cat = lee('catalogo.json');
const vistos = new Map();
const pon = (id, t, a, idioma, g) => { if (id && t && !vistos.has(id)) vistos.set(id, { id, t, a: a || '', idioma, g: g || 'otr' }); };
for (const [id, t, a, l, , , g] of es.pg) pon(`pg:${id}`, t, a, l, g);
for (const [id, t, a, , , , g] of es.el) pon(`el:${id}`, t, a, 'es', g);
for (const [id, t, a, l, , , g] of completo.pg) pon(`pg:${id}`, t, a, l, g);
for (const b of cat.tecnicos) pon(`tec:${b.id}`, b.title, b.author, b.lang, 'inf');
for (const b of cat.wiki) pon(`ws:${b.id}`, b.title, b.author, 'es', b.gen || 'fil');
for (const b of cat.se) pon(b.id, b.t, b.a, 'en', b.g || 'nov');
const limpio = (s) => { s = String(s).replace(/[\t\r\n]+/g, ' ').trim(); return s.length <= 96 ? s : s.slice(0, 95).replace(/[\s,;:]+\S*$/, '') + '…'; };
// Dos juegos, uno por portada: `torre*` (/es/) y `torre-en*` (/). Cambia qué se ve de cerca y cómo se
// escribe cada autor. En español van primero lo que está en castellano y lo técnico: son los estantes que la
// cámara recorre de cerca. En inglés, los libros en inglés que alguien ha puesto en alguna lista, y lo técnico.
// Por eso va por partes: la primera basta para los estantes de cerca; el resto, en bloques de BLOQUE obras que
// se piden según dónde está la cámara (todos, al buscar). El número del titular sale de la misma lista.
const BLOQUE = 4000;
const conocido = new Set(completo.pg.filter((b) => b[3] === 'en' && b[7] > 0).map((b) => `pg:${b[0]}`));
const CERCA = {
  es: (b) => b.idioma === 'es' || b.id.startsWith('tec:'),
  en: (b) => b.idioma === 'en' && (conocido.has(b.id) || b.id.startsWith('tec:')),
};
const orden = (x, y) => (x.g < y.g ? -1 : x.g > y.g ? 1 : 0);
const cuenta = (l) => l.reduce((r, b) => { if (r.at(-1)?.[0] !== b.g) r.push([b.g, 0]); r.at(-1)[1]++; return r; }, []);
const nombreEs = (b, a = autor(b.a)) => (a.coma && b.id.startsWith('el:') ? `${a.coma[1]} ${a.coma[0]}` : a.n);
// El nombre inglés de un autor es el que más usan sus fichas en inglés: «Aristóteles» → «Aristotle».
const nombreEn = new Map();
{
  const votos = new Map();
  for (const b of vistos.values()) {
    if (b.idioma !== 'en') continue; const k = nombreEs(b), v = votos.get(k) || new Map(), n = limpiaAutor(b.a).nombre.replace(/^Emperor of Rome /, '').replace(/^of Samosata Lucian$/, 'Lucian of Samosata');
    v.set(n, (v.get(n) || 0) + 1); votos.set(k, v);
  }
  for (const [k, v] of votos) nombreEn.set(k, [...v].sort((x, y) => y[1] - x[1])[0][0]);
}
// Cada fichero: nº de autores, una línea por autor (nombre, otras formas) y una por obra (id, título,
// nº de autor, idioma si no es el habitual del trozo). Los autores se numeran dentro de cada fichero.
for (const lengua of ['es', 'en']) {
  const A = [...vistos.values()].filter(CERCA[lengua]).sort(orden), B = [...vistos.values()].filter((b) => !CERCA[lengua](b)).sort(orden);
  const texto = (l, idioma) => {
    const ids = new Map(), autores = [];
    const obras = l.map((b) => {
      const a = autor(b.a), n = nombreEs(b, a);
      if (!ids.has(n)) { ids.set(n, autores.length); autores.push({ n, otras: a.otras }); } else if (a.otras) { const v = autores[ids.get(n)]; v.otras = [...new Set(`${v.otras} ${a.otras}`.trim().split(' '))].join(' '); }
      return [b.id, limpio(b.t), ids.get(n), b.idioma === idioma ? '' : b.idioma].join('\t').trimEnd();
    });
    const linea = (a) => {
      if (lengua === 'es') return a.otras ? `${a.n}\t${a.otras}` : a.n;
      const n = nombreEn.get(a.n) || a.n, otras = [...new Set(`${a.otras} ${n === a.n ? '' : plano(a.n)}`.trim().split(' ').filter(Boolean))].join(' ');
      return otras ? `${n}\t${otras}` : n;
    };
    return [autores.length, ...autores.map(linea), ...obras].join('\n');
  };
  const pre = lengua === 'es' ? 'torre' : 'torre-en', total = A.length + B.length, bloques = Math.ceil(B.length / BLOQUE);
  writeFileSync(new URL(`${pre}-cerca.txt`, M), texto(A, lengua));
  for (let k = 0; k < bloques; k++) writeFileSync(new URL(`${pre}-resto-${k}.txt`, M), texto(B.slice(k * BLOQUE, (k + 1) * BLOQUE), 'en'));
  writeFileSync(new URL(`${pre}.json`, M), JSON.stringify({ total, cerca: A.length, bloque: BLOQUE, gen: [...cuenta(A), ...cuenta(B)] }));
  const portada = new URL(lengua === 'es' ? '../es/index.html' : '../index.html', import.meta.url);
  const cifra = new Intl.NumberFormat(lengua === 'es' ? 'es-ES' : 'en-US', { useGrouping: 'always' }).format(total);
  writeFileSync(portada, readFileSync(portada, 'utf8').replace(/(<span class="cifra">)[^<]*(<\/span>)/, `$1${cifra}$2`));
  console.log(lengua, A.length, '+', B.length, 'en', bloques, 'bloques, de', cat.total);
}
// Para el catálogo de /muestra/: solo los autores cuya ficha viene sucia o que tienen otras formas.
// clave (sin tildes ni signos) → [nombre en español, nombre limpio, otras formas]
const formas = {};
for (const b of vistos.values()) {
  const a = autor(b.a), l = limpiaAutor(b.a).nombre, k = plano(b.a);
  if (k && !formas[k] && b.a !== 'Various' && (a.n !== l || /\[|BCE|\?|(^| )-( |$)/.test(b.a) || (a.otras && !b.a.includes('(')))) formas[k] = [a.n, l === a.n ? '' : l, a.otras].join('|').replace(/\|+$/, '');
}
writeFileSync(new URL('autores.json', M), JSON.stringify(formas));
