// Humo de la biblioteca libre contra producción: ¿los enlaces del catálogo siguen sirviendo libros?
//
// `verifica-catalogo.mjs` mira las FUENTES (Gutenberg, Elejandría); esto mira lo que ve el lector:
// el Worker de /pg y /el, los técnicos (directos o por el Worker), los ficheros de este sitio y Standard
// Ebooks si se ofrece. Falla si una fuente contesta algo que no es un EPUB o un PDF —una página web
// con un 200, por ejemplo— y también si el catálogo ofrece una fuente que aquí no se prueba. Sirve para el cron —si un día
// falla, es que el catálogo promete algo que ya no se puede abrir— y para después de desplegar.
//
//   node scripts/smoke-muestras.mjs             la portada, 12 de Gutenberg, 6 de Elejandría, los técnicos y los nuestros
//   node scripts/smoke-muestras.mjs --n 30      más muestra
//   SMOKE_BASE=https://preview.pages.dev node scripts/smoke-muestras.mjs
import { readFileSync } from 'node:fs';

const WEB = new URL('../assets/muestra/', import.meta.url);
const argv = process.argv.slice(2);
const arg = (n, d) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : d;
};
const N_PG = Number(arg('--n', '12'));
const N_EL = Number(arg('--el', '6'));
const BASE = (process.env.SMOKE_BASE || 'https://bookreader.raiatech.com').replace(/\/$/, '');
const WORKER = (process.env.WORKER_BASE || 'https://bookreader-libros.luisgonzalezb93.workers.dev').replace(/\/$/, '');
const ORIGIN = process.env.SMOKE_ORIGIN || 'https://bookreader.raiatech.com';
const UA = 'BookReader smoke (+https://bookreader.raiatech.com/samples/)';

const catalogo = JSON.parse(readFileSync(new URL('catalogo.json', WEB), 'utf8'));
const elPdf = new Set((catalogo.elPdfIds || []).map(String));
const wiki = JSON.parse(readFileSync(new URL('wikisource.json', WEB), 'utf8')).books;

const propios = JSON.parse(readFileSync(new URL('manifest.json', WEB), 'utf8')).books;
const tecnicos = JSON.parse(readFileSync(new URL('tecnicos.json', WEB), 'utf8'));
const TIPO = { epub: 'application/epub+zip', pdf: 'application/pdf' };
const MAGIA = { epub: 'PK', pdf: '%PDF' };

const alAzar = (arr, n) => arr.slice().sort(() => Math.random() - 0.5).slice(0, n);

const casos = [
  ...[...new Set([...catalogo.portada.filter((id) => id.startsWith('pg:')).map((id) => Number(id.slice(3))), ...alAzar(catalogo.pgIds, N_PG)])].map((n) => ({ etiqueta: `pg:${n}`, url: `${WORKER}/pg/${n}`, tipo: 'application/epub+zip', magia: 'PK' })),
  ...alAzar(catalogo.elIds, N_EL).map((id) => {
    const pdf = elPdf.has(String(id));
    return { etiqueta: `el:${id}`, url: `${WORKER}/el/${id}`, tipo: pdf ? 'application/pdf' : 'application/epub+zip', magia: pdf ? '%PDF' : 'PK' };
  }),
  ...alAzar(wiki, 1).map((b) => ({ etiqueta: `ws:${b.id}`, url: `${BASE}/assets/muestra/${b.file}`, tipo: 'application/epub+zip', magia: 'PK' })),
  ...propios.map((b) => ({ etiqueta: b.id, url: `${BASE}/assets/muestra/${b.file}`, tipo: TIPO.epub, magia: MAGIA.epub })),
  // Sin `tipo`: GitHub y compañía sirven los EPUB como octet-stream y la app mira los bytes.
  ...(tecnicos.books || tecnicos).map((b) => ({ etiqueta: `tec:${b.id}`, url: b.via === 'proxy' ? `${WORKER}/libro/${b.id}` : b.url, magia: MAGIA[b.format] })),
  // Las de `se` con `id` son las nuestras, ya probadas arriba.
  ...alAzar(catalogo.se.filter((b) => !b.id), 3).map((b) => ({ etiqueta: 'se', url: `https://standardebooks.org/ebooks/${b.p}/downloads/${b.p.replaceAll('/', '_')}.epub?source=download`, magia: MAGIA.epub })),
];

let fallos = 0;
const PROBADAS = new Set(['pg', 'el', 'ws', 'se']);
for (const src of Object.keys(catalogo.facets.src)) {
  if (PROBADAS.has(src)) continue;
  console.log(`✗ el catálogo ofrece la fuente «${src}» y este humo no la prueba`);
  fallos++;
}
for (const c of casos) {
  try {
    const r = await fetch(c.url, { headers: { 'User-Agent': UA, Origin: ORIGIN, Range: 'bytes=0-3' }, redirect: 'follow' });
    const tipo = (r.headers.get('content-type') || '').split(';')[0];
    // Se lee el primer trozo y se corta: con `arrayBuffer()` el navegador se baja el libro entero
    // (el Worker no reenvía el Range y un EPUB de 10 MB tarda), y aquí solo hacen falta 4 bytes.
    const lector = r.body.getReader();
    const { value } = await lector.read();
    await lector.cancel().catch(() => {});
    const bytes = value || new Uint8Array();
    const magia = String.fromCharCode(...bytes.slice(0, 4));
    const ok = (r.status === 200 || r.status === 206) && (!c.tipo || tipo === c.tipo) && magia.startsWith(c.magia);
    const detalle = `${r.status} ${tipo} ${magia.replace(/[^\x20-\x7e]/g, '.')}`;
    console.log(`${ok ? '✓' : '✗'} ${c.etiqueta.padEnd(14)} ${c.url.replace(/^https?:\/\/[^/]+/, '')} — ${detalle}`);
    if (!ok) fallos++;
  } catch (e) {
    console.log(`✗ ${c.etiqueta.padEnd(14)} error: ${e.message}`);
    fallos++;
  }
}

console.log(`\n${casos.length} libros probados, ${fallos} fallos, contra ${BASE}`);
process.exit(fallos ? 1 : 0);
