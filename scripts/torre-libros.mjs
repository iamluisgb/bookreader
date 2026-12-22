// Lomos de la torre de la portada: una línea por obra del catálogo libre (id, título, autor),
// ordenadas por género. Los recuentos por género van aparte y son lo único que hace falta para
// pintar la torre; los títulos llegan después, mientras se mira.
//   node scripts/torre-libros.mjs
import { readFileSync, writeFileSync } from 'node:fs';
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
const limpio = (s) => String(s).replace(/[\t\r\n]+/g, ' ').trim().slice(0, 90);
// Primero lo que está en castellano y lo técnico: son los estantes que la cámara recorre de cerca.
// Por eso el fichero va en dos trozos: el primero basta para leer los lomos; el segundo, para buscar.
const cerca = (b) => b.idioma === 'es' || b.id.startsWith('tec:');
const orden = (x, y) => (x.g < y.g ? -1 : x.g > y.g ? 1 : 0);
const A = [...vistos.values()].filter(cerca).sort(orden), B = [...vistos.values()].filter((b) => !cerca(b)).sort(orden);
const cuenta = (l) => l.reduce((r, b) => { if (r.at(-1)?.[0] !== b.g) r.push([b.g, 0]); r.at(-1)[1]++; return r; }, []);
const texto = (l) => l.map((b) => `${b.id}\t${limpio(b.t)}\t${limpio(b.a)}`).join('\n');
writeFileSync(new URL('torre-cerca.txt', M), texto(A));
writeFileSync(new URL('torre-resto.txt', M), texto(B));
writeFileSync(new URL('torre.json', M), JSON.stringify({ total: A.length + B.length, cerca: A.length, gen: [...cuenta(A), ...cuenta(B)] }));
console.log(A.length, '+', B.length, 'de', cat.total);
