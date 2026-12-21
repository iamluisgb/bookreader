// Genera assets/muestra/catalogo.json: la biblioteca libre que /samples/ ofrece a un clic.
//
// No se guarda NINGÚN libro: el catálogo dice de dónde se baja cada uno y la app lo pide desde
// el navegador del lector (app/js/samples.js). Cuatro fuentes:
//   - Standard Ebooks: se recorre su listado público (/ebooks?page=N). Su robots.txt deja leer
//     el listado y prohíbe a los agentes las descargas, que aquí nunca se tocan: las hace el
//     lector desde su navegador. Su feed OPDS es para socios, por eso el listado.
//     La URL del EPUB sale de la ruta: /ebooks/a/b/c → /ebooks/a/b/c/downloads/a_b_c.epub
//   - assets/muestra/pg-espana.json: Project Gutenberg filtrado a dominio público en España
//     (todos los firmantes, traductores incluidos, muertos antes de 1946) y con los tomos de una
//     misma obra agrupados en una fila. Se regenera con `--actualizar-gutenberg --csv <csv>`.
//   - assets/muestra/elejandria.json: catálogo de Elejandría con los autores enriquecidos.
//     Se regenera con `--actualizar-elejandria`.
//   - assets/muestra/tecnicos.json: técnicos con licencia abierta, curados a mano.
//
//   node scripts/catalogo-libros.mjs                usa los ficheros locales y baja Standard Ebooks
//   node scripts/catalogo-libros.mjs --sin-red      no toca la red: reusa standard-ebooks.json
//   node scripts/catalogo-libros.mjs --actualizar-gutenberg --csv ~/pg_catalog.csv.gz
//   node scripts/catalogo-libros.mjs --actualizar-elejandria
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { porLocc } from './catalogo-generos.mjs';

const OUT = new URL('../assets/muestra/catalogo.json', import.meta.url);
const TEC = new URL('../assets/muestra/tecnicos.json', import.meta.url);
const PG = new URL('../assets/muestra/pg-espana.json', import.meta.url);
const EL = new URL('../assets/muestra/elejandria.json', import.meta.url);
const COMPLETO = new URL('../assets/muestra/catalogo-completo.json', import.meta.url);
const ES = new URL('../assets/muestra/catalogo-es.json', import.meta.url);
const ENLACES = new URL('../assets/muestra/elejandria-enlaces.json', import.meta.url);
const WIKI = new URL('../assets/muestra/wikisource.json', import.meta.url);
const VERIF = new URL('../assets/muestra/verificacion.json', import.meta.url);
const GEN = new URL('../assets/muestra/generos.json', import.meta.url);
const MANIFEST = new URL('../assets/muestra/manifest.json', import.meta.url);
// Listado completo de Standard Ebooks, se ofrezca o no: de él sale `se` en --sin-red y con él la app
// sigue reconociendo los enlaces antiguos `?sample=se:…` (app/js/samples.js).
const SE = new URL('../assets/muestra/standard-ebooks.json', import.meta.url);

// ── INTERRUPTOR ─────────────────────────────────────────────────────────────────────────────
// ¿Se ofrecen los libros de Standard Ebooks? NO desde el 2026-12-21: su web contesta una página de
// «gracias» en vez del EPUB y ninguno se abre (BACKLOG P40). Si nos dan acceso: `true`, regenerar con
// `--sin-red`, poner al día los textos de /samples/ y /es/muestra/ y desplegar antes el Worker
// `libros`, que lleva la lista de ids dentro. Las ediciones suyas que servimos nosotros
// (manifest.json, campo `se`) se ofrecen siempre.
const OFRECER_SE = false;

// Lo que abre /samples/ sin buscar nada: títulos conocidos que se abren en menos de 4 s, medidos el
// 2026-12-21. El resto del inglés sale del espejo de Gutenberg, que tarda según el tamaño.
// /es/muestra/ no lo necesita: sus destacados son de Elejandría y abren en unos 2 s.
const PORTADA_EN = ['frankenstein', 'time-machine', 'tec:eloquent-js', 'pg:216', 'tec:sicp', 'pg:71', 'pg:7256', 'tec:progit-en', 'pg:61', 'tec:producing-oss'];

const UA = 'BookReader catalog builder (+https://bookreader.raiatech.com/samples/)';
const PAUSA_MS = 1500;
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const valor = (n) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : null;
};

const dec = (s) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

// ── Standard Ebooks ────────────────────────────────────────────────────────────────────────
async function pagina(n) {
  const res = await fetch(`https://standardebooks.org/ebooks?per-page=48&page=${n}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Standard Ebooks página ${n}: ${res.status}`);
  const html = await res.text();
  const libros = [];
  for (const m of html.matchAll(/<li typeof="schema:Book" about="\/ebooks\/([^"]+)">([\s\S]*?)<\/li>/g)) {
    const [, path, blk] = m;
    const title = blk.match(/<span property="schema:name">([^<]+)<\/span>/)?.[1];
    const authors = [...blk.matchAll(/property="schema:author"[\s\S]*?<span property="schema:name">([^<]+)<\/span>/g)].map((a) => dec(a[1]));
    if (title) libros.push({ p: path, t: dec(title), a: authors.join(', ') });
  }
  const ultima = Math.max(n, ...[...html.matchAll(/[?&]page=(\d+)/g)].map((x) => +x[1]));
  return { libros, ultima };
}

async function standardEbooks() {
  const se = [];
  for (let n = 1, ultima = 1; n <= ultima; n++) {
    const r = await pagina(n);
    ultima = r.ultima;
    se.push(...r.libros);
    process.stderr.write(`\rStandard Ebooks: página ${n}/${ultima}, ${se.length} libros`);
    await new Promise((ok) => setTimeout(ok, PAUSA_MS));
  }
  process.stderr.write('\n');
  // Al ordenar no cuentan las comillas ni el signo inicial («“We”» va con la W).
  const orden = (t) => t.replace(/^[^\p{L}\p{N}]+/u, '');
  const vistos = new Set();
  const unicos = se.filter((b) => !vistos.has(b.p) && vistos.add(b.p)).sort((x, y) => orden(x.t).localeCompare(orden(y.t), 'en'));
  if (unicos.length < 500) throw new Error(`solo ${unicos.length} libros de Standard Ebooks: ¿ha cambiado su HTML?`);
  return unicos;
}

// ── Project Gutenberg ─────────────────────────────────────────────────────────────────────
// Clasificación de la Library of Congress → nombre legible. Viene poblada en el 99,99% del CSV
// y es el único eje de materia que trae la fuente: no se adivina por el título (un «Journal of
// the Plague Year» de Defoe caería en «informes»).
const MAT = {
  A: 'Obras generales', B: 'Filosofía y religión', C: 'Ciencias auxiliares de la historia', D: 'Historia universal',
  E: 'Historia de América', F: 'América local', G: 'Geografía y viajes', H: 'Ciencias sociales', J: 'Política',
  K: 'Derecho', L: 'Educación', M: 'Música', N: 'Arte', P: 'Literatura', Q: 'Ciencia', R: 'Medicina',
  S: 'Agricultura', T: 'Tecnología', U: 'Militar', V: 'Naval', Z: 'Bibliografía',
};
// Subclases con obras de verdad en el fondo (medidas sobre el catálogo en dominio público): son las
// que se ofrecen como filtro dentro de su materia. Las que no están aquí caen a la etiqueta de su
// letra, que es lo que se veía antes.
const MAT2 = {
  PA: 'Literatura griega y latina', PB: 'Filología y lingüística', PC: 'Lenguas románicas',
  PD: 'Lenguas germánicas', PE: 'Lengua inglesa', PG: 'Lenguas eslavas y bálticas',
  PH: 'Lenguas urálicas y otras', PN: 'Crítica y teoría literaria', PQ: 'Literatura románica',
  PR: 'Literatura inglesa', PS: 'Literatura americana', PT: 'Literatura germánica y nórdica',
  PZ: 'Ficción y literatura juvenil',
  DA: 'Historia de Europa central', DC: 'Historia de Francia', DD: 'Historia de Alemania',
  DE: 'Historia del Mediterráneo', DG: 'Historia de Roma', DS: 'Historia de Asia',
  DT: 'Historia de África', DU: 'Historia de Oceanía', F1: 'Historia de Estados Unidos',
  E0: 'Historia de América', BX: 'Confesiones cristianas', BV: 'Teología práctica',
  BS: 'Biblia', BR: 'Cristianismo', BQ: 'Budismo', BL: 'Religiones comparadas',
  AP: 'Prensa y periódicos', QL: 'Zoología', QH: 'Biología', QC: 'Física', QA: 'Matemáticas',
  QK: 'Botánica', G: 'Geografía y viajes',
};
function materia(code) {
  if (!code) return 'Sin clasificar';
  return MAT2[code] || MAT[code[0]] || 'Otras materias';
}

// Época = siglo de nacimiento del autor: es la única fecha que traen las fuentes. Los años a.C.
// (Platón, Séneca) van a su propio tramo en lugar de caer en «sin dato».
function epoca(y) {
  if (y === null || y === undefined) return 'sin dato';
  if (y < 0) return 'Antigüedad (a.C.)';
  if (y < 1600) return 'antes de 1600';
  if (y < 1700) return 'siglo XVII';
  if (y < 1800) return 'siglo XVIII';
  if (y < 1850) return 'siglo XIX (1800-1849)';
  if (y < 1900) return 'fin del XIX (1850-1899)';
  return 'siglo XX';
}

const norm = (s) =>
  (s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const anios = (a) => [...(a || '').matchAll(/\b(1[0-9]{3}|20[0-2][0-9])\b/g)].map((m) => +m[1]);

// Marcadores de tomo y de edición: sin quitarlos, «Vol. 1 (of 6)» deja seis filas de la misma obra.
const NUM = '(?:\\d{1,3}|[IVXLCDM]{1,7})';
const VOL = new RegExp(
  `(?:[\\(\\[]?\\s*\\b(?:vol(?:ume)?|tomo|tome|tomus|volumen|part(?:e)?|band|teil|book|bd|deel)\\b\\s*\\.?\\s*${NUM}\\s*(?:\\(?\\s*(?:of|de|von|/)\\s*${NUM}\\s*\\)?)?\\s*[\\)\\]]?)|(?:[—\\-–]\\s*${NUM}\\s*$)`,
  'gi',
);
const RUIDO = /\s*(?:[\(\[]?\s*(?:html|pdf|epub|plain text|illustrated|annotated|large print|complete|unabridged)\s*(?:edition|version|text)?\s*[\)\]]?)\s*$/i;

// Registros del CSV respetando comillas: hay campos con saltos de línea dentro (91.015 líneas para
// 79.769 filas), así que partir por `\n` produce filas rotas y pierde miles de obras.
function filas(texto) {
  const out = [];
  let actual = '';
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === '"') {
      if (comillas && texto[i + 1] === '"') {
        actual += '"';
        i++;
      } else comillas = !comillas;
      actual += c;
    } else if (c === '\n' && !comillas) {
      if (actual.trim()) out.push(actual.replace(/\r$/, ''));
      actual = '';
    } else actual += c;
  }
  if (actual.trim()) out.push(actual);
  return out;
}

// Campos de una fila ya delimitada, quitando comillas.
function campos(linea) {
  const out = [];
  let actual = '';
  let comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i];
    if (c === '"') {
      if (comillas && linea[i + 1] === '"') {
        actual += '"';
        i++;
      } else comillas = !comillas;
    } else if (c === ',' && !comillas) {
      out.push(actual);
      actual = '';
    } else actual += c;
  }
  out.push(actual);
  return out;
}

async function actualizarGutenberg(csv) {
  const { gunzipSync } = await import('node:zlib');
  const bruto = readFileSync(csv);
  const texto = (csv.endsWith('.gz') ? gunzipSync(bruto) : bruto).toString('utf8');
  const obras = new Map();
  for (const linea of filas(texto).slice(1)) {
    if (!linea.trim()) continue;
    const [id, tipo, , titulo, idioma, autores, , locc] = campos(linea);
    if (tipo !== 'Text') continue;
    const aa = anios(autores);
    // Dominio público en España: TODOS los firmantes, traductores incluidos, muertos antes de 1946.
    if (!aa.length || Math.max(...aa) > 1945) continue;
    let t = (titulo || '').replace(/\r/g, '');
    if (t.includes('\n') && t.split('\n')[0].length > 12) t = t.split('\n')[0];
    t = t.replace(/\s+/g, ' ').trim();
    for (let i = 0; i < 2; i++) t = t.replace(RUIDO, '');
    t = t.replace(VOL, ' ').replace(/\s{2,}/g, ' ').replace(/[\s([\-—:,.]+$/, '').trim() || titulo;
    const primero = (autores || '').split(';')[0].split(',');
    const apellido = norm(primero[0] || 'anonimo');
    const nombre = primero
      .slice(1)
      .map((p) => p.replace(/\b\d{3,4}-?\d{0,4}\b/g, '').trim())
      .filter(Boolean)
      .join(' ');
    const autor = nombre ? `${nombre} ${primero[0].trim()}` : primero[0].trim();
    const clave = `${norm(t)}|${apellido}`;
    // Dos letras de LoCC, no una: la subclase es la que distingue «literatura griega y latina» (PA)
    // de «literatura inglesa» (PR) o «ficción y juvenil» (PZ). El CSV la trae en el 96% de las obras.
    const clase = ((locc || '').trim().toUpperCase().match(/^[A-Z]{1,2}/) || [''])[0] || null;
    if (!obras.has(clave)) obras.set(clave, [Number(id), t, autor, (idioma || '').split(';')[0], clase, Math.min(...aa)]);
  }
  const works = [...obras.values()].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  writeFileSync(
    PG,
    JSON.stringify({
      note: 'Obras de Project Gutenberg en dominio público en España (todos los firmantes, traductores incluidos, muertos antes de 1946), con los tomos de una misma obra agrupados. [id, título, autor, idioma, clase LoCC, año de nacimiento del autor]. Generado por scripts/catalogo-libros.mjs --actualizar-gutenberg.',
      works,
    }) + '\n',
  );
  console.log(`pg-espana.json: ${works.length} obras`);
}

// ── Elejandría ────────────────────────────────────────────────────────────────────────────
async function actualizarElejandria() {
  const sm = await (await fetch('https://www.elejandria.com/sitemap.xml', { headers: { 'User-Agent': UA } })).text();
  const urls = [...sm.matchAll(/<loc>(https:\/\/www\.elejandria\.com\/libro\/[^<]+)<\/loc>/g)].map((m) => m[1]);
  const previo = JSON.parse(readFileSync(EL, 'utf8'));
  const autores = new Map(previo.autores.map((a) => [a[0], a]));
  const titulo = (s) =>
    s
      .replace(/-/g, ' ')
      .split(' ')
      .map((w, i) => (i && ['de', 'del', 'la', 'las', 'los', 'el', 'y'].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(' ');
  const works = [];
  for (const u of urls) {
    const p = u.replace(/\/$/, '').split('/');
    const [slug, autor, id] = [p[p.length - 3], p[p.length - 2], p[p.length - 1]];
    if (!id || !slug || !autor) continue;
    const nombre = autor.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const a = autores.get(nombre) || [nombre, null, null];
    works.push([id, titulo(slug), nombre, a[2] || null, a[1] || null]);
  }
  writeFileSync(
    EL,
    JSON.stringify({
      note: 'Catálogo de Elejandría con autores enriquecidos: año de nacimiento y clase LoCC tomados de Gutenberg y Wikidata y verificados por nombre completo (los homónimos se descartan). [id, título, autor, clase, año], autores [nombre, nacimiento, clase].',
      works,
      autores: [...autores.values()],
    }) + '\n',
  );
  console.log(`elejandria.json: ${works.length} obras, ${autores.size} autores`);
}

// ── facetas ───────────────────────────────────────────────────────────────────────────────
function facetas({ pg, el, se, wiki = [] }) {
  const f = { lang: {}, mat: {}, era: {}, src: {}, gen: {} };
  const suma = (o, k) => (o[k] = (o[k] || 0) + 1);
  for (const [, , , l, s, y, g] of pg) {
    suma(f.lang, l);
    suma(f.mat, materia(s));
    suma(f.era, epoca(y));
    suma(f.src, 'pg');
    suma(f.gen, g || 'lit');
  }
  for (const [, , , s, y, , g] of el) {
    suma(f.lang, 'es');
    suma(f.mat, materia(s));
    suma(f.era, epoca(y));
    suma(f.src, 'el');
    suma(f.gen, g || 'lit');
  }
  for (const b of wiki) {
    suma(f.lang, b.lang || 'es');
    suma(f.mat, 'Literatura');
    suma(f.era, epoca(b.authorYear ?? null));
    suma(f.src, 'ws');
    suma(f.gen, b.genre || 'lit');
  }
  // Standard Ebooks no publica años: el del autor sale de Gutenberg cuando se reconoce.
  for (const b of se) {
    suma(f.lang, 'en');
    suma(f.mat, 'Literatura');
    suma(f.era, epoca(b.y ?? null));
    suma(f.src, 'se');
    suma(f.gen, b.g || 'lit');
  }
  return f;
}

// ── principal ─────────────────────────────────────────────────────────────────────────────
if (flag('--actualizar-gutenberg')) {
  const csv = valor('--csv');
  if (!csv) throw new Error('falta --csv <pg_catalog.csv[.gz]>');
  await actualizarGutenberg(csv);
}
if (flag('--actualizar-elejandria')) await actualizarElejandria();
if ((flag('--actualizar-gutenberg') || flag('--actualizar-elejandria')) && argv.length <= 2) process.exit(0);

const { books: tecnicos } = JSON.parse(readFileSync(TEC, 'utf8'));
// Lo que el verificador encontró roto (scripts/verifica-catalogo.mjs) se saca del catálogo: prometer
// una obra que da 404 es peor que no ofrecerla. Si el informe no existe, se construye sin filtrar y
// se avisa; si tiene más de 45 días, también, porque entonces ya no dice la verdad.
let verificacion = null;
try {
  verificacion = JSON.parse(readFileSync(VERIF, 'utf8'));
} catch {
  console.warn('aviso: sin verificacion.json; el catálogo no está comprobado contra las fuentes');
}
if (verificacion) {
  const dias = (Date.now() - Date.parse(verificacion.generated)) / 86400000;
  if (!Number.isFinite(dias) || dias > 45) console.warn(`aviso: la verificación tiene ${dias ? Math.round(dias) : '?'} días; vuelve a lanzar scripts/verifica-catalogo.mjs`);
}
const muertosPg = new Set(((verificacion && verificacion.fallos && verificacion.fallos.pg) || []).map((f) => Number(f[0])));
const muertosEl = new Set(((verificacion && verificacion.fallos && verificacion.fallos.el) || []).map((f) => String(f[0])));
const pgBruto = JSON.parse(readFileSync(PG, 'utf8')).works.filter((w) => !muertosPg.has(Number(w[0])));
if (muertosPg.size) console.log(`Gutenberg: ${muertosPg.size} obras sin fichero, fuera del catálogo`);
// Obras compuestas desde Wikisource (scripts/wikisource-epub.py): pocas y estáticas, van en el
// índice para que aparezcan siempre, sin depender del resto del fondo.
const wiki = JSON.parse(readFileSync(WIKI, 'utf8')).books;
// Solo las obras de Elejandría cuyo ePub se pudo resolver: sin enlace, el botón «Leer» daría 404.
const enlaces = JSON.parse(readFileSync(ENLACES, 'utf8')).links;
const elBruto = JSON.parse(readFileSync(EL, 'utf8')).works;
// Las fichas de Elejandría traen espacios de ancho cero (U+200B) dentro del título y del autor: se
// ven como un hueco al principio («​la Batracomiomaquia») y descolocan el orden alfabético.
const sinInvisibles = (s) => String(s == null ? '' : s).replace(/[\u200b-\u200f\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim();
const el = elBruto
  .filter((w) => enlaces[w[0]] && !muertosEl.has(String(w[0])))
  .map((w) => [w[0], sinInvisibles(w[1]), sinInvisibles(w[2]), w[3], w[4], w[5]]);
if (muertosEl.size) console.log(`Elejandría: ${muertosEl.size} obras sin fichero, fuera del catálogo`);
if (elBruto.length - el.length > 0) console.log(`Elejandría: ${elBruto.length - el.length} obras sin ePub resuelto, fuera del catálogo`);

let se;
if (flag('--sin-red')) {
  // Solo ruta, título y autor: el género, el puesto y el año se recalculan abajo.
  se = JSON.parse(readFileSync(SE, 'utf8')).books;
} else {
  se = await standardEbooks();
  const note = 'Listado de Standard Ebooks: p = ruta en su web, t = título, a = autor. Lo genera scripts/catalogo-libros.mjs; que esté aquí no significa que se ofrezca (OFRECER_SE).';
  writeFileSync(SE, JSON.stringify({ note, books: se }) + '\n');
}
const seTodos = se;
const propios = new Map(JSON.parse(readFileSync(MANIFEST, 'utf8')).books.filter((b) => b.se).map((b) => [b.se, b.id]));
se = se.filter((b) => OFRECER_SE || propios.has(b.p));
if (!OFRECER_SE) console.log(`Standard Ebooks: ${seTodos.length - se.length} libros sin ofrecer (OFRECER_SE), quedan los ${se.length} que servimos nosotros`);

// Standard Ebooks gana a Gutenberg cuando es la misma obra: su edición está revisada y es la que
// debe ver el lector. Se compara título normalizado + apellido, que es lo que basta para no
// ofrecer dos veces el mismo libro en la misma estantería.
const apellido = (nombre) => norm((nombre || '').trim().split(' ').slice(-1)[0] || '');
const claveSe = new Set(se.map((b) => `${norm(b.t)}|${apellido(b.a)}`));
const pg = pgBruto.filter((w) => !claveSe.has(`${norm(w[1])}|${apellido(w[2])}`));
if (pgBruto.length - pg.length > 0) console.log(`dedupe: ${pgBruto.length - pg.length} obras de Gutenberg ya están en Standard Ebooks`);

// ── género y popularidad (assets/muestra/generos.json, de scripts/catalogo-generos.mjs) ──────
// Cada obra lleva un género del vocabulario común y una cifra de «destacado» (0 = nada): los puntos
// de las estanterías curadas de Gutenberg, o el puesto de popularidad de Standard Ebooks pasado a la
// misma escala. Sin generos.json el catálogo sale igual, con el género de la LoCC y sin destacados.
const G = existsSync(GEN) ? JSON.parse(readFileSync(GEN, 'utf8')) : {};
if (!G.pg) console.warn('aviso: sin generos.json; el género sale de la LoCC y no hay destacados');
const genPg = (w) => (G.pg && G.pg[w[0]]) || porLocc(w[4]) || 'lit';
// La demanda en Standard Ebooks cuenta para la obra aunque su edición no se ofrezca: sin ella, al
// volver a la de Gutenberg, un clásico muy leído caía entre los desconocidos.
const porPuesto = (r) => (r ? Math.max(1, Math.round(14 - 3 * Math.log10(r))) : 0);
const seRank = G.seRank || {};
const puestoPorClave = new Map(seTodos.map((b) => [`${norm(b.t)}|${apellido(b.a)}`, porPuesto(seRank[b.p])]));
const popPg = (w) => Math.max((G.pgDest && G.pgDest[w[0]]) || 0, (w[3] === 'en' && puestoPorClave.get(`${norm(w[1])}|${apellido(w[2])}`)) || 0);
// La misma obra en Gutenberg (antes del dedupe) presta a Standard Ebooks y a Elejandría lo que les
// falta: año del autor, género de reserva y demanda.
const pgPorClave = new Map();
for (const w of pgBruto) {
  const k = `${norm(w[1])}|${apellido(w[2])}`;
  if (!pgPorClave.has(k) || popPg(w) > popPg(pgPorClave.get(k))) pgPorClave.set(k, w);
}
// Año de nacimiento por autor, con el nombre tal cual y con nombre + apellido («Mary Shelley» frente
// a «Mary Wollstonecraft Shelley»). El año de una obra es el del firmante más antiguo (una edición
// con prólogo de Percy Shelley da 1792), así que se toma el año más repetido del autor y solo si
// reúne al menos el 60 % de sus obras: dos autores distintos con la misma forma corta no lo pasan.
const votos = new Map();
const corta = (n) => {
  const p = norm(n).split(' ').filter(Boolean);
  return p.length > 1 ? p[0] + ' ' + p[p.length - 1] : p[0] || '';
};
for (const w of pgBruto) {
  if (w[5] === null || w[5] === undefined) continue;
  for (const k of [norm(w[2]), 'c:' + corta(w[2])]) {
    const v = votos.get(k) || new Map();
    v.set(w[5], (v.get(w[5]) || 0) + 1);
    votos.set(k, v);
  }
}
const anioAutor = new Map();
for (const [k, v] of votos) {
  let total = 0, mejor = null, n = 0;
  for (const [y, c] of v) {
    total += c;
    if (c > n) [mejor, n] = [y, c];
  }
  anioAutor.set(k, n / total >= 0.6 ? mejor : null);
}
const anioDe = (autor) => {
  const primero = String(autor || '').split(',')[0].trim();
  const a = anioAutor.get(norm(primero));
  if (a !== undefined && a !== null) return a;
  const b = anioAutor.get('c:' + corta(primero));
  return b === undefined ? null : b;
};
// Standard Ebooks: su puesto de popularidad pasa a la escala de los destacados (el 1.º vale 14, el
// 10.º 11, el 100.º 8 y el 1.000.º 5), y se queda con lo mejor de eso y de la misma obra en Gutenberg.
se = se.map((b) => {
  const w = pgPorClave.get(`${norm(b.t)}|${apellido(b.a)}`);
  const rank = seRank[b.p] || null;
  const pop = w ? popPg(w) : 0;
  const fila = { p: b.p, t: b.t, a: b.a, g: (G.se && G.se[b.p]) || (w && genPg(w)) || 'nov' };
  const y = w && w[5] !== null && w[5] !== undefined ? w[5] : anioDe(b.a);
  if (y !== null && y !== undefined) fila.y = y;
  const n = Math.max(pop, porPuesto(rank));
  if (n) fila.n = n;
  if (propios.has(b.p)) fila.id = propios.get(b.p);
  return fila;
});
// Gutenberg: [id, título, autor, idioma, LoCC, año, género, destacado]. Se añaden al final para que
// quien lea las seis primeras posiciones (paginas-obra.mjs) siga igual.
const pgFila = (w) => [w[0], w[1], w[2], w[3], w[4], w[5], genPg(w), popPg(w)];
// Elejandría: [id, título, autor, LoCC, año, formato (null o 'pdf'), género, destacado].
const elAutores = new Set(G.elAutores || []);
const pgEsPorClave = new Map(pgBruto.filter((w) => w[3] === 'es').map((w) => [`${norm(w[1])}|${apellido(w[2])}`, w]));
// Título y autor tal como los escribe la ficha de Elejandría (con tildes y el nombre en su orden);
// los de elejandria.json salen de la URL. `elAutores` usa la forma de la URL, por eso se compara con
// la original.
const elNombres = G.elNombres || {};
const elFila = (orig) => {
  const nom = elNombres[orig[0]];
  const w = nom ? [orig[0], sinInvisibles(nom[0]), sinInvisibles(nom[1]), orig[3], orig[4]] : orig;
  const par = pgEsPorClave.get(`${norm(w[1])}|${apellido(w[2])}`);
  const g = (G.el && G.el[w[0]]) || (par && genPg(par)) || porLocc(w[3]) || 'lit';
  // Destacado: lo mejor de la misma obra en Gutenberg, su puesto en los 50 más descargados de
  // Elejandría (el 1.º vale 14, el 50.º 9) y un poco si el autor está entre sus 20 más descargados.
  const r = G.elRank && G.elRank[w[0]];
  const d = Math.max(par ? popPg(par) : 0, r ? Math.round(14 - 3 * Math.log10(r)) : 0) + (elAutores.has(orig[2]) ? 3 : 0);
  return [w[0], w[1], w[2], w[3], w[4], enlaces[w[0]].format === 'pdf' ? 'pdf' : null, g, d];
};
const pgOut = pg.map(pgFila);
const elOut = el.map(elFila);
const conGenero = [...pgOut.map((w) => w[6]), ...elOut.map((w) => w[6]), ...se.map((b) => b.g)];
const reparto = conGenero.reduce((o, g) => ((o[g] = (o[g] || 0) + 1), o), {});
console.log('géneros: ' + Object.entries(reparto).sort((a, b) => b[1] - a[1]).map(([g, n]) => `${g} ${n}`).join(' · '));

// Dos ficheros, a propósito: la app solo necesita validar que un id existe (`pgIds`/`elIds`),
// y eso tiene que pesar poco; los títulos y autores de todas las obras los pide la landing, en
// diferido, y no los toca el lector.
const out = {
  updated: new Date().toISOString().slice(0, 10),
  note:
    'Generado por scripts/catalogo-libros.mjs. Ningún libro vive en este sitio: js/samples.js lo baja de la fuente. ' +
    'se = ediciones de Standard Ebooks que se ofrecen (con `id`, servidas desde este sitio); tecnicos = assets/muestra/tecnicos.json; ' +
    'pgIds/elIds = ids válidos de Project Gutenberg (dominio público en España) y de Elejandría; sus fichas ' +
    'están en catalogo-completo.json, que solo carga la landing.',
  // Obras que se ofrecen. Los textos de la landing y de la app dicen esta cifra redondeada a la baja
  // a miles (scripts/test/catalogo-ofrecido.test.mjs lo comprueba).
  total: se.length + tecnicos.length + wiki.length + pg.length + el.length,
  portada: PORTADA_EN,
  facets: facetas({ pg: pgOut, el: elOut, se, wiki }),
  tecnicos,
  wiki,
  se,
  pgIds: pg.map((w) => w[0]),
  elIds: el.map((w) => w[0]),
  // Las fichas de Elejandría que solo ofrecen PDF (155 al cerrar esto, casi todas clásicos sin ePub):
  // la app las abre igual, pero tiene que saber el tipo antes de descargar.
  elPdfIds: el.filter((w) => enlaces[w[0]].format === 'pdf').map((w) => w[0]),
};
const completo = {
  note:
    'Fichas de las fuentes grandes para la landing (/samples/): pg [id, título, autor, idioma, clase LoCC, ' +
    'año de nacimiento, género, destacado]. Generado por scripts/catalogo-libros.mjs.',
};
// La landing pinta primero la estantería curada (la portada + técnicos + todo el español) y
// pide el resto del fondo en segundo plano: 400 KB para el primer trazo en vez de 3,8 MB.
const pgEs = pgOut.filter((w) => w[3] === 'es');
const pgResto = pgOut.filter((w) => w[3] !== 'es');
const es = {
  note:
    'Estantería curada para la landing: el = Elejandría [id, título, autor, LoCC, año, formato (null o pdf), ' +
    'género, destacado], pg = Gutenberg en español con el formato de catalogo-completo.json.',
  pg: pgEs,
  el: elOut,
};
writeFileSync(OUT, JSON.stringify(out) + '\n');
writeFileSync(COMPLETO, JSON.stringify({ note: completo.note, pg: pgResto }) + '\n');
writeFileSync(ES, JSON.stringify(es) + '\n');
const mb = (s) => (s.length / 1024 / 1024).toFixed(2);
console.log(
  `catalogo.json: ${out.total} obras: ${se.length} de Standard Ebooks + ${tecnicos.length} técnicos + ${pg.length} de Gutenberg + ${el.length} de Elejandría · ${mb(JSON.stringify(out))} MB ` +
    `(español ${mb(JSON.stringify(es))} MB · resto del fondo ${mb(JSON.stringify({ pg: pgResto }))} MB)`,
);
