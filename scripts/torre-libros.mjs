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
// Primero lo que está en castellano y lo técnico: son los estantes que la cámara recorre de cerca.
// Por eso el fichero va en dos trozos: el primero basta para leer los lomos; el segundo, para buscar.
const cerca = (b) => b.idioma === 'es' || b.id.startsWith('tec:');
const orden = (x, y) => (x.g < y.g ? -1 : x.g > y.g ? 1 : 0);
const A = [...vistos.values()].filter(cerca).sort(orden), B = [...vistos.values()].filter((b) => !cerca(b)).sort(orden);
const cuenta = (l) => l.reduce((r, b) => { if (r.at(-1)?.[0] !== b.g) r.push([b.g, 0]); r.at(-1)[1]++; return r; }, []);
// Cada fichero: nº de autores nuevos, una línea por autor (nombre, otras formas) y una por obra
// (id, título, nº de autor, idioma si no es el habitual del trozo). Los autores se numeran seguidos.
const ids = new Map();
const texto = (l, idioma, suelta) => {
  const nuevos = [];
  const obras = l.map((b) => {
    const a = autor(b.a), n = a.coma && b.id.startsWith('el:') ? `${a.coma[1]} ${a.coma[0]}` : a.n;
    if (!ids.has(n)) { ids.set(n, ids.size); nuevos.push({ n, otras: a.otras }); } else { const v = nuevos.find((x) => x.n === n); if (v && a.otras) v.otras = [...new Set(`${v.otras} ${a.otras}`.trim().split(' '))].join(' '); }
    return [b.id, limpio(b.t), ids.get(n), b.idioma === idioma ? '' : b.idioma].join('\t').trimEnd();
  });
  return [nuevos.length, ...nuevos.map((a) => (a.otras ? `${a.n}\t${a.otras}` : a.n)), ...obras].join('\n');
};
writeFileSync(new URL('torre-cerca.txt', M), texto(A, 'es'));
writeFileSync(new URL('torre-resto.txt', M), texto(B, 'en'));
// Para el catálogo de /muestra/: solo los autores cuya ficha viene sucia o que tienen otras formas.
// clave (sin tildes ni signos) → [nombre en español, nombre limpio, otras formas]
const formas = {};
for (const b of vistos.values()) {
  const a = autor(b.a), l = limpiaAutor(b.a).nombre, k = plano(b.a);
  if (k && !formas[k] && b.a !== 'Various' && (a.n !== l || /\[|BCE|\?|(^| )-( |$)/.test(b.a) || (a.otras && !b.a.includes('(')))) formas[k] = [a.n, l === a.n ? '' : l, a.otras].join('|').replace(/\|+$/, '');
}
writeFileSync(new URL('autores.json', M), JSON.stringify(formas));
writeFileSync(new URL('torre.json', M), JSON.stringify({ total: A.length + B.length, cerca: A.length, gen: [...cuenta(A), ...cuenta(B)] }));
console.log(A.length, '+', B.length, 'de', cat.total);
