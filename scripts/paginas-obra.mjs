// Páginas por obra del plan de distribución (docs/marketing/PLAN.md §4, skill page-por-obra).
//
// El código hace los datos y las comprobaciones; el agente escribe la sinopsis y las tres preguntas
// y Luis las lee. Nada de esto publica ni despliega: `render` escribe HTML en un directorio y no toca
// sitemap.xml (con `--sitemap` imprime las entradas que habría que añadir).
//
//   node scripts/paginas-obra.mjs candidatos --lang en|es --n 30 [--lote N] [--pool M] [--ids pg:84,se:…]
//   node scripts/paginas-obra.mjs datos --lote N [--ids pg:84,…]         (sin --ids lee seleccion.txt)
//   node scripts/paginas-obra.mjs render --lote N [--out DIR] [--borrador] [--sitemap] [--voz FICHERO]
//
// Comunes: --lotes DIR (por defecto docs/marketing/lotes) y --raiz DIR (el sitio, por defecto el repo:
// ahí se buscan las páginas que ya existen y las rutas de los enlaces internos).
//
// Fuentes de datos, todas del propio repo salvo la demanda y la comprobación de enlaces:
//   - assets/muestra/pg-espana.json: Gutenberg ya filtrado a dominio público en España (todos los
//     firmantes, traductores incluidos, muertos antes de 1946). Es lo que hace «comprobado» el estado.
//   - catalogo.json (`se`, `wiki`, `tecnicos`), catalogo-es.json y catalogo-completo.json.
//   - Demanda: «Downloads in the last 30 days» de https://www.gutenberg.org/ebooks/<id>, una petición
//     por obra, 1,5 s de pausa y el UA del builder. Gutendex está detrás de un challenge de Cloudflare
//     y no se usa. Si la ficha no responde, `demanda: null` con su motivo. Aparte, y solo como dato
//     informativo con su fecha, `demanda_rdf` lee `pgterms:downloads` del RDF del espejo
//     gutenberg.pglaf.org: es una foto vieja (el fichero dice cuándo), no la demanda de hoy.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MUESTRA = join(REPO, 'assets/muestra');
const UA = 'BookReader catalog builder (+https://bookreader.raiatech.com/samples/)';
const PAUSA_MS = 1500;
const SITE = 'https://bookreader.raiatech.com';
export const MAX_LOTE = 10;
const MAX_SINOPSIS = 80;
const MAX_META = 155;
const ANTICOPIA_N = 8;
const ULTIMO_ANIO_PD = 1945;

// ── utilidades puras ──────────────────────────────────────────────────────────────────────────
export const norm = (s) =>
  (s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
export const slug = (s, max = 60) => {
  const w = norm(s).split(' ').filter(Boolean);
  let out = '';
  for (const p of w) {
    if (out && (out + '-' + p).length > max) break;
    out = out ? out + '-' + p : p;
  }
  return out || 'sin-titulo';
};
// Igual que scripts/catalogo-libros.mjs: título normalizado + apellido es la clave de obra.
const apellido = (nombre) => norm((nombre || '').trim().split(' ').slice(-1)[0] || '');
const claveObra = (t, a) => `${norm(t)}|${apellido(a)}`;
export const palabras = (s) => (s || '').trim().split(/\s+/).filter(Boolean);
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const dec = (s) =>
  String(s ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const textoDeHtml = (html) =>
  dec(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
const hoy = () => new Date().toISOString().slice(0, 10);
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ── lint (exportado para los tests) ──────────────────────────────────────────────────────────
export function cargarVozProhibida(fichero = join(REPO, 'docs/marketing/voz-prohibida.txt')) {
  const base = ['gratis', 'descargar'];
  let extra = [];
  try {
    extra = readFileSync(fichero, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
  } catch {
    /* sin fichero quedan las dos que exige la plantilla */
  }
  return [...new Set([...base, ...extra].map((l) => norm(l)).filter(Boolean))];
}

// Palabras de la lista que aparecen en el texto, sin distinguir mayúsculas ni tildes y por palabra
// entera: «potente» no salta dentro de «impotente», ni «unlock» dentro de «unlocked»... salvo que
// se quiera: la lista manda la forma exacta.
export function palabrasProhibidas(texto, lista) {
  const t = ` ${norm(texto)} `;
  return lista.filter((p) => t.includes(` ${p} `));
}

// Secuencias de `n` palabras seguidas que la sinopsis comparte con el texto de la fuente.
export function antiCopia(sinopsis, fuente, n = ANTICOPIA_N) {
  const a = norm(sinopsis).split(' ').filter(Boolean);
  const b = norm(fuente).split(' ').filter(Boolean);
  if (a.length < n || b.length < n) return [];
  const tejas = new Set();
  for (let i = 0; i + n <= b.length; i++) tejas.add(b.slice(i, i + n).join(' '));
  const out = [];
  for (let i = 0; i + n <= a.length; i++) {
    const s = a.slice(i, i + n).join(' ');
    if (tejas.has(s)) out.push(s);
  }
  return out;
}

export function longitudes({ sinopsis, meta_description }) {
  const fallos = [];
  const n = palabras(sinopsis).length;
  if (n > MAX_SINOPSIS) fallos.push(`sinopsis de ${n} palabras (máximo ${MAX_SINOPSIS})`);
  const m = [...(meta_description || '')].length;
  if (m > MAX_META) fallos.push(`meta description de ${m} caracteres (máximo ${MAX_META})`);
  return fallos;
}

// `paginas`: [{url, alternates: {lang: url}}]. Cada alternate tiene que existir entre las páginas
// (o en `existentes`, otras ya publicadas con sus alternates) y apuntar de vuelta.
export function hreflangPares(paginas, existentes = []) {
  const todas = new Map([...existentes, ...paginas].map((p) => [p.url, p]));
  const fallos = [];
  for (const p of paginas) {
    const alt = p.alternates || {};
    const urls = Object.values(alt);
    if (urls.length && !urls.includes(p.url))
      fallos.push(`${p.url}: los hreflang no incluyen la propia página`);
    for (const [lang, u] of Object.entries(alt)) {
      if (u === p.url) continue;
      const otra = todas.get(u);
      if (!otra) {
        fallos.push(`${p.url}: hreflang ${lang} apunta a ${u}, que no existe`);
        continue;
      }
      if (!Object.values(otra.alternates || {}).includes(p.url))
        fallos.push(`${p.url}: ${u} no le devuelve el hreflang`);
    }
  }
  return fallos;
}

const CLAVES_VETADAS = ['aggregaterating', 'offers', 'review'];
export function jsonLdVetado(obj) {
  const hallado = [];
  const rec = (o) => {
    if (Array.isArray(o)) return o.forEach(rec);
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (CLAVES_VETADAS.includes(k.toLowerCase())) hallado.push(k);
      if (k === '@type' && typeof v === 'string' && CLAVES_VETADAS.includes(v.toLowerCase()))
        hallado.push(`@type ${v}`);
      rec(v);
    }
  };
  rec(obj);
  return hallado;
}

export function tamanoLote(n) {
  return n > MAX_LOTE ? [`el lote tiene ${n} páginas (máximo ${MAX_LOTE})`] : [];
}

export const OBLIGATORIOS = [
  'title',
  'author',
  'lang',
  'source',
  'source_url',
  'estado_es',
  'sinopsis',
  'preguntas',
  'checked_at',
  'canonical',
  'meta_description',
];
export function camposObligatorios(f) {
  const falta = [];
  for (const k of OBLIGATORIOS) {
    const v = f[k];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) falta.push(k);
  }
  if (Array.isArray(f.preguntas) && f.preguntas.length !== 3)
    falta.push(`preguntas (hay ${f.preguntas.length}, tienen que ser 3)`);
  if (Array.isArray(f.preguntas))
    f.preguntas.forEach(
      (p, i) =>
        (!p?.q || !p?.capitulo) && falta.push(`preguntas[${i}] sin pregunta o sin capítulo`),
    );
  return falta;
}

// Estado en España: solo «dominio público» si TODOS los firmantes, traductor incluido, murieron
// antes de 1946 y se conoce el año de muerte de cada uno.
export function estadoEspana(firmantes) {
  if (!firmantes?.length) return { ok: false, motivo: 'sin firmantes con fechas' };
  const sin = firmantes.filter((f) => !Number.isFinite(f.death));
  if (sin.length)
    return { ok: false, motivo: `sin año de muerte: ${sin.map((f) => f.name).join(', ')}` };
  const tarde = firmantes.filter((f) => f.death > ULTIMO_ANIO_PD);
  if (tarde.length)
    return {
      ok: false,
      motivo: `murió después de ${ULTIMO_ANIO_PD}: ${tarde.map((f) => `${f.name} (${f.death})`).join(', ')}`,
    };
  return { ok: true, motivo: `todos los firmantes murieron antes de ${ULTIMO_ANIO_PD + 1}` };
}

// ── catálogo ──────────────────────────────────────────────────────────────────────────────────
const leer = (f) => JSON.parse(readFileSync(join(MUESTRA, f), 'utf8'));

export function cargarCatalogo() {
  const cat = leer('catalogo.json');
  const es = leer('catalogo-es.json');
  const completo = leer('catalogo-completo.json');
  const pgBruto = leer('pg-espana.json').works;
  // Las obras de Gutenberg que Standard Ebooks ya da no están en el catálogo (dedupe del builder),
  // pero siguen en pg-espana.json: de ahí salen su estado en España y su demanda.
  const pgPorClave = new Map();
  for (const w of pgBruto) {
    const k = claveObra(w[1], w[2]);
    if (!pgPorClave.has(k)) pgPorClave.set(k, w);
  }
  const obras = [];
  for (const b of cat.se || []) {
    const pg = pgPorClave.get(claveObra(b.t, b.a)) || null;
    obras.push({
      id: `se:${b.p}`,
      fuente: 'se',
      title: b.t,
      author: b.a,
      lang: 'en',
      clase: pg ? pg[4] : null,
      birth: pg ? pg[5] : null,
      pg: pg ? pg[0] : null,
      estado: pg ? 'pg-espana' : null,
    });
  }
  for (const w of [...(es.pg || []), ...(completo.pg || [])]) {
    obras.push({
      id: `pg:${w[0]}`,
      fuente: 'pg',
      title: w[1],
      author: w[2],
      lang: w[3],
      clase: w[4],
      birth: w[5],
      pg: w[0],
      estado: 'pg-espana',
    });
  }
  for (const w of es.el || []) {
    obras.push({
      id: `el:${w[0]}`,
      fuente: 'el',
      title: w[1],
      author: w[2],
      lang: 'es',
      clase: w[3],
      birth: w[4],
      pg: null,
      estado: null,
      formato: w[5] === 'pdf' ? 'pdf' : 'epub',
    });
  }
  for (const b of cat.wiki || []) {
    const ok = Number.isFinite(b.translatorDeath) && b.translatorDeath <= ULTIMO_ANIO_PD;
    obras.push({
      id: `ws:${b.id}`,
      fuente: 'ws',
      title: b.title,
      author: b.author,
      lang: b.lang || 'es',
      clase: null,
      birth: b.authorYear ?? null,
      pg: null,
      estado: ok ? 'wikisource' : null,
      wiki: b,
    });
  }
  return obras;
}

export function rutaObra(o) {
  const base = o.lang === 'es' ? '/es/leer/' : '/read/';
  return `${base}${slug(o.author, 40)}/${slug(o.title)}/`;
}

function paginaExiste(raiz, ruta) {
  return existsSync(join(raiz, ruta, 'index.html'));
}

// ── red ───────────────────────────────────────────────────────────────────────────────────────
async function pedir(url, { metodo = 'GET', referer } = {}) {
  try {
    const res = await fetch(url, {
      method: metodo,
      redirect: 'follow',
      headers: { 'User-Agent': UA, ...(referer ? { Referer: referer } : {}) },
      signal: AbortSignal.timeout(30000),
    });
    const texto = metodo === 'GET' ? await res.text() : '';
    return { status: res.status, texto, headers: res.headers };
  } catch (e) {
    return { status: 0, texto: '', error: e.cause?.code || e.name || String(e) };
  }
}

export function demandaDeFicha(html) {
  const m = String(html || '').match(/([\d.,\s]+)\s*downloads in the last 30 days/i);
  if (!m) return null;
  const n = Number(m[1].replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : null;
}

// RDF de Gutenberg: firmantes con sus fechas y su papel, resumen (para la anti-copia), descargas.
export function leerRdf(xml) {
  const s = String(xml || '');
  const firmantes = [];
  const papeles = [
    ...s.matchAll(
      /<(dcterms:creator|marcrel:([a-z]{3}))>\s*<pgterms:agent[^>]*>([\s\S]*?)<\/pgterms:agent>/g,
    ),
  ];
  for (const m of papeles) {
    const papel = m[1] === 'dcterms:creator' ? 'aut' : m[2];
    const blk = m[3];
    const name = dec(blk.match(/<pgterms:name>([^<]+)<\/pgterms:name>/)?.[1] || '?');
    const birth = Number(blk.match(/<pgterms:birthdate[^>]*>(-?\d+)</)?.[1]);
    const death = Number(blk.match(/<pgterms:deathdate[^>]*>(-?\d+)</)?.[1]);
    firmantes.push({
      name,
      papel,
      birth: Number.isFinite(birth) ? birth : null,
      death: Number.isFinite(death) ? death : null,
    });
  }
  const dl = Number(s.match(/<pgterms:downloads[^>]*>(\d+)</)?.[1]);
  return {
    firmantes,
    resumen: dec(s.match(/<pgterms:marc520>([\s\S]*?)<\/pgterms:marc520>/)?.[1] || ''),
    descargas: Number.isFinite(dl) ? dl : null,
    titulo: dec(s.match(/<dcterms:title>([\s\S]*?)<\/dcterms:title>/)?.[1] || '')
      .replace(/\s+/g, ' ')
      .trim(),
  };
}

const fichaPg = (n) => `https://www.gutenberg.org/ebooks/${n}`;
const rdfEspejo = (n) => `https://gutenberg.pglaf.org/cache/epub/${n}/pg${n}.rdf`;
const fichaSe = (p) => `https://standardebooks.org/ebooks/${p}`;

async function demandaPg(n, estado) {
  if (estado.pgCaido)
    return {
      demanda: null,
      demanda_motivo: `no consultado: www.gutenberg.org devolvió ${estado.pgCaido} en ${estado.fallosSeguidos} fichas seguidas`,
    };
  const r = await pedir(fichaPg(n));
  await dormir(PAUSA_MS);
  if (r.status !== 200) {
    estado.fallosSeguidos++;
    if (estado.fallosSeguidos >= 5) estado.pgCaido = r.status || r.error;
    return {
      demanda: null,
      demanda_motivo: `ficha de Gutenberg: ${r.status ? 'HTTP ' + r.status : r.error}`,
    };
  }
  estado.fallosSeguidos = 0;
  const d = demandaDeFicha(r.texto);
  return d === null
    ? { demanda: null, demanda_motivo: 'la ficha no trae «downloads in the last 30 days»' }
    : { demanda: d, demanda_motivo: null };
}

async function rdfPg(n) {
  const r = await pedir(rdfEspejo(n));
  await dormir(PAUSA_MS);
  if (r.status !== 200)
    return { ok: false, motivo: `RDF del espejo: ${r.status ? 'HTTP ' + r.status : r.error}` };
  const lm = r.headers.get('last-modified');
  return {
    ok: true,
    fecha: lm ? new Date(lm).toISOString().slice(0, 10) : null,
    ...leerRdf(r.texto),
  };
}

// ── argumentos ────────────────────────────────────────────────────────────────────────────────
function args(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) o[k] = true;
      else {
        o[k] = v;
        i++;
      }
    } else o._.push(a);
  }
  return o;
}

function loteAuto(lotes) {
  if (!existsSync(lotes)) return 0;
  const ns = readdirSync(lotes)
    .filter((d) => /^\d+$/.test(d))
    .map(Number)
    .sort((a, b) => a - b);
  if (!ns.length) return 0;
  const ultimo = ns[ns.length - 1];
  return existsSync(join(lotes, String(ultimo), 'publicado.md')) ? ultimo + 1 : ultimo;
}

const leerJson = (f, defecto) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : defecto);
const escribirJson = (f, v) => {
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(v, null, 2) + '\n');
};

// ── candidatos ────────────────────────────────────────────────────────────────────────────────
async function candidatos(o, ctx) {
  const lang = o.lang;
  if (lang !== 'en' && lang !== 'es') throw new Error('falta --lang en|es');
  const n = Number(o.n || 30);
  const pool = Number(o.pool || Math.max(n * 3, 15));
  const obras = cargarCatalogo();
  const descartadas = {};
  const descarta = (m) => (descartadas[m] = (descartadas[m] || 0) + 1);
  let elegibles = [];
  for (const ob of obras) {
    if (ob.lang !== lang) continue;
    if (!ob.estado) {
      descarta(
        ob.fuente === 'el'
          ? 'Elejandría: sin fechas de muerte de los firmantes en la fuente'
          : ob.fuente === 'se'
            ? 'Standard Ebooks sin par en pg-espana.json: estado en España sin comprobar'
            : 'estado en España sin comprobar',
      );
      continue;
    }
    if (paginaExiste(ctx.raiz, rutaObra(ob))) {
      descarta('ya tiene página');
      continue;
    }
    elegibles.push(ob);
  }
  // Las obras de Gutenberg que también están en Standard Ebooks se quedan con la edición de SE.
  const conSe = new Set(elegibles.filter((x) => x.fuente === 'se' && x.pg).map((x) => x.pg));
  elegibles = elegibles.filter((x) => !(x.fuente === 'pg' && conSe.has(x.pg)));
  if (o.ids) {
    const ids = new Set(String(o.ids).split(','));
    elegibles = elegibles.filter((x) => ids.has(x.id));
  } else {
    // Sin dato de demanda previo, el orden en que se consulta: primero lo que Standard Ebooks ya
    // eligió editar (en inglés), después por id de Gutenberg ascendente (los ids bajos son los
    // clásicos que entraron primero). Es un orden de consulta, no de demanda: la demanda la mide
    // la ficha.
    const prio = (x) => (x.fuente === 'se' ? 0 : x.fuente === 'pg' ? 1 : 2);
    elegibles.sort(
      (a, b) =>
        prio(a) - prio(b) || (a.pg ?? 1e9) - (b.pg ?? 1e9) || a.title.localeCompare(b.title),
    );
    elegibles = elegibles.slice(0, pool);
  }
  const estado = { fallosSeguidos: 0, pgCaido: null };
  const out = [];
  for (const [i, ob] of elegibles.entries()) {
    process.stderr.write(
      `\r${lang}: ${i + 1}/${elegibles.length} ${ob.id.slice(0, 50).padEnd(50)}`,
    );
    const c = {
      id: ob.id,
      title: ob.title,
      author: ob.author,
      lang: ob.lang,
      fuente: ob.fuente,
      pg: ob.pg,
      clase: ob.clase,
      ruta: rutaObra(ob),
      estado_es: ob.estado,
      demanda: null,
      demanda_motivo: 'sin dato público',
    };
    if (ob.pg) {
      Object.assign(c, await demandaPg(ob.pg, estado));
      if (c.demanda === null && !o['sin-rdf']) {
        const r = await rdfPg(ob.pg);
        c.demanda_rdf = r.ok
          ? { n: r.descargas, fecha: r.fecha, fuente: rdfEspejo(ob.pg) }
          : { n: null, motivo: r.motivo };
      }
    }
    out.push(c);
  }
  process.stderr.write('\n');
  // Por demanda medida hoy; las que no la tienen, detrás, ordenadas por la foto del RDF.
  out.sort(
    (a, b) =>
      (b.demanda ?? -1) - (a.demanda ?? -1) || (b.demanda_rdf?.n ?? -1) - (a.demanda_rdf?.n ?? -1),
  );
  const lista = out.slice(0, n);
  const lote = o.lote !== undefined ? Number(o.lote) : loteAuto(ctx.lotes);
  const f = join(ctx.lotes, String(lote), 'candidatos.json');
  const previo = leerJson(f, {});
  previo[lang] = {
    generado: new Date().toISOString(),
    consultadas: elegibles.length,
    descartadas,
    obras: lista,
  };
  escribirJson(f, previo);
  console.log(
    `lote ${lote} · ${lang}: ${lista.length} candidatas de ${elegibles.length} consultadas → ${f}`,
  );
  if (estado.pgCaido)
    console.log(
      `aviso: www.gutenberg.org no respondía (${estado.pgCaido}); la demanda de hoy queda sin dato`,
    );
  for (const [m, k] of Object.entries(descartadas)) console.log(`  descartadas: ${k} · ${m}`);
  for (const c of lista) {
    const d = c.demanda !== null ? `${c.demanda} descargas/30 d` : `sin dato (${c.demanda_motivo})`;
    const r =
      c.demanda_rdf?.n != null ? ` · RDF del ${c.demanda_rdf.fecha}: ${c.demanda_rdf.n}` : '';
    console.log(`  ${c.id.padEnd(44)} ${c.title.slice(0, 40).padEnd(40)} ${d}${r}`);
  }
  return lista;
}

// ── datos ─────────────────────────────────────────────────────────────────────────────────────
function textosLibresPrevios(prev) {
  if (!prev) return {};
  const o = {};
  for (const k of [
    'sinopsis',
    'preguntas',
    'meta_description',
    'revisado',
    'par',
    'enlaces',
    'utilidad',
    'nota',
  ])
    if (prev[k] !== undefined) o[k] = prev[k];
  return o;
}

function metaPorDefecto(ob) {
  return ob.lang === 'es'
    ? `Lee «${ob.title}», de ${ob.author}, en el navegador y conviértela en tarjetas de repaso. Edición, fechas y estado en España.`
    : `Read ${ob.title} by ${ob.author} in your browser and turn it into review cards. Edition, dates and public-domain status in Spain.`;
}

const LIC = {
  es: {
    se: 'edición CC0, texto en dominio público',
    pg: 'dominio público en EE. UU., según la ficha de Gutenberg',
  },
  en: {
    se: 'CC0 edition, public-domain text',
    pg: 'public domain in the USA, per the Gutenberg record',
  },
};

async function fichaDe(ob) {
  const f = {
    id: ob.id,
    title: ob.title,
    author: ob.author,
    lang: ob.lang,
    clase: ob.clase,
    ruta: rutaObra(ob),
    canonical: SITE + rutaObra(ob),
    checked_at: hoy(),
    ediciones: [],
    firmantes: [],
  };
  const comprobaciones = [];
  let resumenFuente = '';
  if (ob.fuente === 'se') {
    const url = fichaSe(ob.id.slice(3));
    const r = await pedir(url);
    await dormir(PAUSA_MS);
    comprobaciones.push({ url, status: r.status || r.error });
    const words = Number(r.texto.match(/wordCount" content="(\d+)"/)?.[1]);
    const desc =
      r.texto.match(/<section[^>]*id="description"[^>]*>([\s\S]*?)<\/section>/)?.[1] || '';
    resumenFuente +=
      ' ' +
      textoDeHtml(desc.replace(/<aside[\s\S]*?<\/aside>/g, ' ')) +
      ' ' +
      dec(r.texto.match(/<meta content="([^"]*)" name="description"/)?.[1] || '');
    f.source = 'Standard Ebooks';
    f.source_url = url;
    f.source_status = r.status || r.error;
    f.ediciones.push({
      fuente: 'Standard Ebooks',
      formato: 'EPUB',
      licencia: LIC[ob.lang].se,
      url,
    });
    if (Number.isFinite(words)) f.extension = { palabras: words, fuente: 'Standard Ebooks' };
  }
  if (ob.pg) {
    const ficha = fichaPg(ob.pg);
    const r = await pedir(ficha);
    await dormir(PAUSA_MS);
    comprobaciones.push({ url: ficha, status: r.status || r.error });
    if (!f.source) {
      f.source = 'Project Gutenberg';
      f.source_url = ficha;
      f.source_status = r.status || r.error;
    }
    f.ediciones.push({
      fuente: 'Project Gutenberg',
      formato: 'EPUB',
      licencia: LIC[ob.lang].pg,
      url: ficha,
    });
    if (r.status === 200)
      resumenFuente +=
        ' ' + textoDeHtml(r.texto.match(/<table class="bibrec"[\s\S]*?<\/table>/)?.[0] || '');
    const rdf = await rdfPg(ob.pg);
    if (rdf.ok) {
      f.firmantes = rdf.firmantes;
      resumenFuente += ' ' + rdf.resumen;
      f.rdf_fecha = rdf.fecha;
    } else f.firmantes_motivo = rdf.motivo;
  }
  if (ob.fuente === 'ws') {
    const b = ob.wiki;
    const r = await pedir(b.source);
    await dormir(PAUSA_MS);
    comprobaciones.push({ url: b.source, status: r.status || r.error });
    f.source = 'Wikisource';
    f.source_url = b.source;
    f.source_status = r.status || r.error;
    f.ediciones.push({
      fuente: 'Wikisource (EPUB compuesto por BookReader)',
      formato: 'EPUB',
      licencia: b.licence,
      url: b.source,
    });
    if (Number.isFinite(b.words)) f.extension = { palabras: b.words, fuente: 'Wikisource' };
    // Wikisource no da la muerte del autor en el índice: solo el traductor, que es el gate legal.
    f.firmantes = [{ name: b.translator, papel: 'trl', birth: null, death: b.translatorDeath }];
    f.firmantes_motivo = 'Wikisource: solo consta el traductor; el autor es anterior a la imprenta';
  }
  const muerte = f.firmantes.find((x) => x.papel === 'aut')?.death ?? null;
  f.author_birth = ob.birth ?? f.firmantes.find((x) => x.papel === 'aut')?.birth ?? null;
  if (muerte !== null) f.author_death = muerte;
  const trad = f.firmantes.filter((x) => x.papel === 'trl');
  if (trad.length) f.translators = trad;
  // Todos los firmantes del RDF, sea cual sea su papel: es el mismo criterio que pg-espana.json.
  const est = estadoEspana(f.firmantes);
  f.estado_es = est.ok
    ? ob.lang === 'es'
      ? 'Dominio público en España'
      : 'Public domain in Spain'
    : null;
  f.estado_es_motivo = est.motivo;
  f.comprobaciones = comprobaciones;
  f.fuente_texto = resumenFuente.replace(/\s+/g, ' ').trim();
  f.sample = ob.id;
  return f;
}

async function datos(o, ctx) {
  if (o.lote === undefined) throw new Error('falta --lote N');
  const dir = join(ctx.lotes, String(o.lote));
  let ids = o.ids ? String(o.ids).split(',') : null;
  if (!ids && existsSync(join(dir, 'seleccion.txt')))
    ids = readFileSync(join(dir, 'seleccion.txt'), 'utf8')
      .split('\n')
      .map((l) => l.replace(/#.*/, '').trim())
      .filter(Boolean);
  if (!ids?.length)
    throw new Error(
      `sin obras: pasa --ids o escribe ${join(dir, 'seleccion.txt')} con un id por línea`,
    );
  const err = tamanoLote(ids.length);
  if (err.length) throw new Error(err[0]);
  const porId = new Map(cargarCatalogo().map((x) => [x.id, x]));
  const f = join(dir, 'obras.json');
  const previas = new Map(leerJson(f, { obras: [] }).obras.map((x) => [x.id, x]));
  const out = [];
  for (const id of ids) {
    const ob = porId.get(id);
    if (!ob) throw new Error(`${id} no está en el catálogo`);
    process.stderr.write(`datos: ${id}\n`);
    const ficha = await fichaDe(ob);
    const libre = {
      sinopsis: '',
      preguntas: [],
      meta_description: metaPorDefecto(ob),
      revisado: false,
      ...textosLibresPrevios(previas.get(id)),
    };
    out.push({ ...ficha, ...libre });
  }
  escribirJson(f, { lote: Number(o.lote), generado: new Date().toISOString(), obras: out });
  console.log(`lote ${o.lote}: ${out.length} fichas → ${f}`);
  for (const x of out)
    console.log(
      `  ${x.id.padEnd(44)} fuente ${x.source_status} · estado ES: ${x.estado_es ? 'sí' : 'NO'} (${x.estado_es_motivo})`,
    );
  console.log(
    'Falta el texto libre: sinopsis, 3 preguntas con capítulo (sacadas abriendo la obra) y revisado:true cuando Luis lo lea.',
  );
}

// ── render ────────────────────────────────────────────────────────────────────────────────────
const T = {
  es: {
    entrada: (fuente) =>
      `Léela en el navegador y conviértela en tarjetas de repaso. BookReader no guarda el libro: lo abre desde ${fuente}.`,
    de: 'de',
    ficha: 'Ficha',
    autor: 'Autor',
    traductor: 'Traducción',
    estado: 'Estado en España',
    ediciones: 'Ediciones',
    extension: 'Extensión',
    palabras: 'palabras',
    sinopsis: 'De qué va',
    empezar: 'Por dónde empezar',
    empezarIntro: 'Tres preguntas de repaso hechas con BookReader sobre el principio de la obra.',
    cta: 'Abrir en BookReader',
    relacionadas: 'Sigue leyendo',
    procedencia: (fecha, fuentes) => `Datos comprobados el ${fecha} en ${fuentes}.`,
    borrador: 'BORRADOR: texto de relleno sin revisar. Esta página no se publica.',
    ayuda: 'Ayuda',
    abrirApp: 'Abrir la app',
    inicio: 'Inicio',
    porque: 'Por qué',
    muestras: 'Muestras',
    privacidad: 'Privacidad',
    codigo: 'Código',
    idioma: 'Idioma',
    tema: 'Tema',
    claro: 'Claro',
    oscuro: 'Oscuro',
    kicker: 'Leer',
    masObras: 'Más obras para leer en BookReader',
    otro: { lang: 'en', label: 'English', short: 'EN' },
    yo: 'Español',
  },
  en: {
    entrada: (fuente) =>
      `Read it in your browser and turn it into review cards. BookReader does not store the book: it opens it from ${fuente}.`,
    de: 'by',
    ficha: 'Details',
    autor: 'Author',
    traductor: 'Translation',
    estado: 'Status in Spain',
    ediciones: 'Editions',
    extension: 'Length',
    palabras: 'words',
    sinopsis: 'What it is about',
    empezar: 'Where to start',
    empezarIntro: 'Three review questions made with BookReader on the opening of the work.',
    cta: 'Open in BookReader',
    relacionadas: 'Keep reading',
    procedencia: (fecha, fuentes) => `Data checked on ${fecha} at ${fuentes}.`,
    borrador: 'DRAFT: placeholder text, not reviewed. This page is not published.',
    ayuda: 'Help',
    abrirApp: 'Open the app',
    inicio: 'Home',
    porque: 'Why',
    muestras: 'Samples',
    privacidad: 'Privacy',
    codigo: 'Code',
    idioma: 'Language',
    tema: 'Theme',
    claro: 'Light',
    oscuro: 'Dark',
    kicker: 'Read',
    masObras: 'More books to read in BookReader',
    otro: { lang: 'es', label: 'Español', short: 'ES' },
    yo: 'English',
  },
};
// Rutas del sitio por idioma (las mismas que el pie del blog).
const SITIO = {
  es: {
    home: '/es/',
    why: '/es/por-que/',
    samples: '/es/muestra/',
    blog: '/es/blog/',
    help: '/es/ayuda/',
    privacy: '/es/privacidad/',
  },
  en: {
    home: '/',
    why: '/why/',
    samples: '/samples/',
    blog: '/blog/',
    help: '/help/',
    privacy: '/privacy/',
  },
};

const anios = (b, d) => (b != null || d != null ? ` (${b ?? '?'}–${d ?? '?'})` : '');

export function htmlObra(
  f,
  { borrador = false, relacionadas = [], par = null, utilidad = null } = {},
) {
  const t = T[f.lang];
  const prof = f.ruta.split('/').filter(Boolean).length;
  const up = '../'.repeat(prof);
  const rel = (ruta) => up + ruta.replace(/^\//, '');
  const s = SITIO[f.lang];
  const otro = SITIO[t.otro.lang];
  const alternates = par ? { [f.lang]: f.canonical, [par.lang]: par.canonical } : {};
  const langHref = par
    ? rel(par.ruta) + `?lang=${t.otro.lang}`
    : rel(otro.home) + `?lang=${t.otro.lang}`;
  const h1 = `${f.title}, ${t.de} ${f.author}`;
  const enlaces = [...relacionadas, ...(utilidad ? [{ ruta: utilidad, label: t.masObras }] : [])];
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Book',
    name: f.title,
    author: { '@type': 'Person', name: f.author },
    inLanguage: f.lang,
    isAccessibleForFree: true,
    url: f.canonical,
  };
  const filas = [];
  // Solo las ediciones cuyo enlace respondió 200 al comprobarlo (la principal la exige el checklist).
  const vivas = new Set((f.comprobaciones || []).filter((c) => c.status === 200).map((c) => c.url));
  const ediciones = f.ediciones.filter((e) => vivas.has(e.url));
  filas.push([t.autor, esc(f.author) + anios(f.author_birth, f.author_death)]);
  for (const tr of f.translators || [])
    filas.push([t.traductor, esc(tr.name) + (tr.death != null ? ` (†${tr.death})` : '')]);
  filas.push([t.estado, esc(f.estado_es)]);
  filas.push([
    t.ediciones,
    ediciones
      .map(
        (e) =>
          `<a href="${esc(e.url)}" rel="noopener">${esc(e.fuente)}</a> · ${esc(e.formato)} · ${esc(e.licencia)}`,
      )
      .join('<br>'),
  ]);
  if (f.extension?.palabras)
    filas.push([
      t.extension,
      `${f.extension.palabras.toLocaleString(f.lang === 'es' ? 'es-ES' : 'en-US')} ${t.palabras} (${esc(f.extension.fuente)})`,
    ]);
  const fuentes = [...new Set(ediciones.map((e) => e.fuente))].join(', ');
  const sampleHref = `${rel('/app/')}?sample=${encodeURIComponent(f.sample)}&t=${encodeURIComponent(f.title)}`;
  return `<!doctype html>
<html lang="${f.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script src="${rel('/assets/landing/prefs.js')}?v=20261108a"></script>
<title>${esc(h1)} · BookReader</title>
<meta name="description" content="${esc(f.meta_description)}">
${borrador ? '<meta name="robots" content="noindex, nofollow">\n' : ''}<meta property="og:type" content="book">
<meta property="og:title" content="${esc(h1)}">
<meta property="og:description" content="${esc(f.meta_description)}">
<meta property="og:url" content="${esc(f.canonical)}">
<meta property="og:image" content="${SITE}/assets/landing/og-${f.lang === 'es' ? 'es' : 'en'}.png">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#121214" media="(prefers-color-scheme: dark)">
<link rel="canonical" href="${esc(f.canonical)}">
${Object.entries(alternates)
  .map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${esc(u)}">`)
  .join(
    '\n',
  )}${Object.keys(alternates).length ? '\n' : ''}<link rel="icon" href="${rel('/app/icons/favicon.ico')}" sizes="32x32">
<link rel="icon" href="${rel('/app/icons/icon.svg')}" type="image/svg+xml">
<link rel="stylesheet" href="${rel('/app/css/themes.css')}">
<link rel="stylesheet" href="${rel('/assets/landing/brand.css')}?v=20261108b">
<link rel="stylesheet" href="${rel('/assets/landing/why.css')}?v=20261030b">
<link rel="stylesheet" href="${rel('/assets/landing/blog.css')}?v=20261107a">
<script type="application/ld+json">
${JSON.stringify(ld)}
</script>
<script>
if (location.hostname === 'bookreader.raiatech.com') {
  var u = document.createElement('script');
  u.defer = true; u.src = '/u/s.js';
  u.setAttribute('data-website-id', '08c1619b-4bb8-471b-9dc9-9b6cda88e8ae');
  u.setAttribute('data-host-url', 'https://cloud.umami.is');
  document.head.appendChild(u);
}
</script>
</head>
<body>
<nav>
  <div class="wrap nav-in">
    <a class="brand" href="${rel(s.home)}"><svg width="22" height="22" viewBox="0 0 512 512" aria-hidden="true" focusable="false"><rect width="512" height="512" rx="118" fill="#111418"/><path d="M288 119 Q288 99 308 99 L396 99 Q416 99 416 119 L416 371 L352 323 L288 371 Z" fill="#22c55e"/><path d="M98 90 L222 90 Q256 90 256 124 L256 470 C 249 442 233 424 206 414 C 177 403 140 401 100 401 Q64 401 64 365 L64 124 Q64 90 98 90 Z" fill="#f8fafc"/></svg> BookReader</a>
    <span class="nav-end"><a class="nav-help" href="${rel(s.help)}" data-umami-event="Help" data-umami-event-where="nav">${t.ayuda}</a><a class="nav-blog" href="${rel(s.blog)}" data-umami-event="Blog" data-umami-event-where="nav">Blog</a><a class="nav-lang" hreflang="${t.otro.lang}" lang="${t.otro.lang}" data-umami-event="Language" data-umami-event-to="${t.otro.lang}" href="${langHref}" title="${t.otro.label}" aria-label="${t.otro.label}">${t.otro.short}</a><a class="nav-cta" href="${rel('/app/')}" data-umami-event="Open app" data-umami-event-where="obra">${t.abrirApp}</a></span>
  </div>
</nav>
<main class="why post obra">
${borrador ? `  <aside class="tldr" role="note"><b>${t.borrador}</b></aside>\n` : ''}  <header>
    <p class="kicker"><a href="${rel(s.samples)}">${t.kicker}</a></p>
    <h1>${esc(h1)}</h1>
    <p class="lede">${esc(t.entrada(fuentes))}</p>
  </header>

  <section id="ficha">
    <h2>${t.ficha}</h2>
    <div class="table-scroll"><table style="min-width: 0">
${filas.map(([k, v]) => `      <tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('\n')}
    </table></div>
  </section>

  <section id="sinopsis">
    <h2>${t.sinopsis}</h2>
    <p>${esc(f.sinopsis)}</p>
  </section>

  <section id="empezar">
    <h2>${t.empezar}</h2>
    <p>${t.empezarIntro}</p>
    <ol>
${f.preguntas.map((p) => `      <li>${esc(p.q)} <span class="meta">(${esc(p.capitulo)})</span></li>`).join('\n')}
    </ol>
  </section>

  <div class="cta-row"><a class="btn-primary" href="${sampleHref}" data-umami-event="Open work" data-umami-event-where="obra">${t.cta}</a></div>
${
  enlaces.length
    ? `
  <section id="relacionadas">
    <h2>${t.relacionadas}</h2>
    <ul>
${enlaces.map((r) => `      <li><a href="${rel(r.ruta)}">${esc(r.label)}</a></li>`).join('\n')}
    </ul>
  </section>
`
    : ''
}
  <p class="meta">${esc(t.procedencia(f.checked_at, fuentes))}</p>
</main>
<footer class="foot">
  <div class="wrap"><a href="${rel(s.home)}">${t.inicio}</a> · <a href="${rel(s.why)}">${t.porque}</a> · <a href="${rel(s.samples)}">${t.muestras}</a> · <a href="${rel(s.blog)}">Blog</a> · <a href="${rel(s.help)}">${t.ayuda}</a> · <a href="${rel(s.privacy)}">${t.privacidad}</a> · © 2026 Luis González · <a href="https://github.com/iamluisgb/bookreader">${t.codigo}</a>
    <div class="foot-tools"><span class="lang-pick" role="group" aria-label="${t.idioma}"><span aria-current="true">${t.yo}</span><a href="${langHref}" hreflang="${t.otro.lang}" lang="${t.otro.lang}" data-umami-event="Language" data-umami-event-to="${t.otro.lang}" data-umami-event-where="footer">${t.otro.label}</a></span><span class="theme-pick" role="group" aria-label="${t.tema}"><button type="button" data-pick="system" aria-pressed="false">Auto</button><button type="button" data-pick="light" aria-pressed="false">${t.claro}</button><button type="button" data-pick="dark" aria-pressed="false">${t.oscuro}</button></span></div>
  </div>
</footer>
</body>
</html>
`;
}

// Lee de un HTML lo que el checklist necesita: canonical, hreflang, JSON-LD y texto visible.
export function extraerHtml(html) {
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] || null;
  const alternates = Object.fromEntries(
    [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [
      m[1],
      dec(m[2]),
    ]),
  );
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (m) => JSON.parse(m[1]),
  );
  const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] || '';
  const meta = dec(html.match(/<meta name="description" content="([^"]*)"/)?.[1] || '');
  const title = dec(html.match(/<title>([^<]*)<\/title>/)?.[1] || '');
  return {
    canonical: canonical && dec(canonical),
    alternates,
    ld,
    texto: `${title} ${meta} ${textoDeHtml(main)}`,
  };
}

// El checklist de la skill page-por-obra, por página. Devuelve la lista de fallos (vacía = pasa).
export function checklist(
  f,
  { html, voz, raiz, rutasLote = new Set(), borrador = false, relacionadas = [], utilidad = null },
) {
  const fallos = [];
  for (const k of camposObligatorios(f)) fallos.push(`falta el campo obligatorio ${k}`);
  if (f.source_status !== 200)
    fallos.push(`source_url ${f.source_url || '?'} responde ${f.source_status ?? 'sin comprobar'}`);
  // Una edición secundaria que no responde no tumba la página: sale de la ficha (htmlObra) y se avisa.
  const avisos = (f.comprobaciones || [])
    .filter((c) => c.url !== f.source_url && c.status !== 200)
    .map((c) => `edición fuera de la ficha: ${c.url} responde ${c.status}`);
  if (!f.estado_es)
    fallos.push(`estado en España sin comprobar (${f.estado_es_motivo || 'sin motivo'})`);
  fallos.push(...longitudes(f));
  const ex = extraerHtml(html);
  // El título de la obra no cuenta: «The Best of …» es un título, no un adjetivo de catálogo. El
  // aviso de BORRADOR tampoco, que solo sale en los ensayos.
  const quitar = (s) => s.split(f.title).join(' ').replace(T[f.lang].borrador, ' ');
  const prohibidas = palabrasProhibidas(quitar(ex.texto), voz);
  if (prohibidas.length) fallos.push(`voz prohibida: ${prohibidas.join(', ')}`);
  const copia = antiCopia(f.sinopsis, f.fuente_texto || '');
  if (copia.length)
    fallos.push(`la sinopsis copia ${ANTICOPIA_N}+ palabras seguidas de la fuente: «${copia[0]}»`);
  if (ex.canonical !== f.canonical) fallos.push(`canonical ${ex.canonical} ≠ ${f.canonical}`);
  if (!ex.canonical?.startsWith(SITE + '/')) fallos.push('canonical fuera del sitio');
  for (const ld of ex.ld) {
    const v = jsonLdVetado(ld);
    if (v.length) fallos.push(`JSON-LD con ${v.join(', ')}`);
  }
  if (!ex.ld.some((x) => x['@type'] === 'Book' && x.isAccessibleForFree === true))
    fallos.push('falta el JSON-LD Book con isAccessibleForFree');
  for (const r of [...relacionadas.map((x) => x.ruta), ...(utilidad ? [utilidad] : [])])
    if (!rutasLote.has(r) && !paginaExiste(raiz, r))
      fallos.push(`enlace interno a ${r}, que no existe`);
  if (!borrador && f.revisado !== true)
    fallos.push('texto libre sin revisar por Luis (revisado: true)');
  return { fallos, avisos, ex };
}

function relacionadasDe(f, todas) {
  // 2 obras del mismo autor o de la misma clase LoC con página: del lote (si pasan) o ya publicadas.
  const mismas = todas.filter((x) => x.id !== f.id && x.lang === f.lang);
  const autor = mismas.filter((x) => norm(x.author) === norm(f.author));
  const clase = mismas.filter((x) => f.clase && x.clase === f.clase && !autor.includes(x));
  return [...autor, ...clase]
    .slice(0, 2)
    .map((x) => ({ ruta: x.ruta, label: `${x.title}, ${T[f.lang].de} ${x.author}` }));
}

async function render(o, ctx) {
  if (o.lote === undefined) throw new Error('falta --lote N');
  const dir = join(ctx.lotes, String(o.lote));
  const { obras } = leerJson(join(dir, 'obras.json'), { obras: [] });
  if (!obras.length)
    throw new Error(`sin fichas en ${join(dir, 'obras.json')}: corre antes «datos»`);
  const loteErr = tamanoLote(obras.length);
  if (loteErr.length) throw new Error(loteErr[0]);
  const out = resolve(o.out || ctx.raiz);
  const borrador = !!o.borrador;
  const ficheroVoz = resolve(o.voz || join(REPO, 'docs/marketing/voz-prohibida.txt'));
  if (!existsSync(ficheroVoz))
    console.warn(
      `aviso: no está ${ficheroVoz}; el lint de voz solo comprueba «gratis» y «descargar»`,
    );
  const voz = cargarVozProhibida(ficheroVoz);
  // Primera pasada: render y checklist sin enlaces cruzados, para saber qué páginas pasan.
  const porId = new Map(obras.map((x) => [x.id, x]));
  const par = (f) => (f.par && porId.get(f.par)) || null;
  let resultado = [];
  for (let pasada = 0; pasada < 2; pasada++) {
    const pasan = new Set(resultado.filter((r) => !r.fallos.length).map((r) => r.f.ruta));
    const candidatas = pasada === 0 ? obras : obras.filter((f) => pasan.has(f.ruta));
    resultado = [];
    for (const f of obras) {
      const relacionadas = pasada === 0 ? [] : relacionadasDe(f, candidatas);
      const utilidad = f.utilidad || SITIO[f.lang].samples;
      const p = par(f);
      const html = htmlObra(f, { borrador, relacionadas, par: p, utilidad });
      const { fallos, avisos, ex } = checklist(f, {
        html,
        voz,
        raiz: ctx.raiz,
        rutasLote: pasan,
        borrador,
        relacionadas,
        utilidad,
      });
      resultado.push({ f, html, fallos, avisos, ex, relacionadas });
    }
    // hreflang en pares, entre las del lote que pasan.
    const ok = resultado.filter((r) => !r.fallos.length);
    const pares = hreflangPares(
      ok.map((r) => ({ url: r.f.canonical, alternates: r.ex.alternates })),
    );
    for (const msg of pares) {
      const r = resultado.find((x) => msg.startsWith(x.f.canonical + ':'));
      if (r) r.fallos.push(msg);
    }
  }
  const escritas = [];
  for (const r of resultado) {
    if (r.fallos.length) continue;
    const destino = join(out, r.f.ruta, 'index.html');
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, r.html);
    escritas.push(r);
  }
  // Informe del lote: checklist por página + todo el texto libre junto, que es lo que Luis lee.
  const lineas = [
    `# Lote ${o.lote} · informe del render`,
    '',
    `*${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${escritas.length} de ${resultado.length} páginas pasan${borrador ? ' · **BORRADOR** (noindex, texto sin revisar)' : ''} · salida: \`${out}\`*`,
    '',
  ];
  lineas.push('## Checklist', '');
  for (const r of resultado)
    lineas.push(
      `- ${r.fallos.length ? '✗' : '✓'} \`${r.f.ruta}\`${r.fallos.length ? ' — ' + r.fallos.join('; ') : ''}${r.avisos.length ? ' · aviso: ' + r.avisos.join('; ') : ''}`,
    );
  lineas.push('', '## Texto libre (para leer entero)', '');
  for (const r of resultado) {
    lineas.push(
      `### ${r.f.title} · ${r.f.author} (${r.f.lang})`,
      '',
      `**Meta:** ${r.f.meta_description}`,
      '',
      `**Sinopsis (${palabras(r.f.sinopsis).length} palabras):** ${r.f.sinopsis || '—'}`,
      '',
    );
    for (const p of r.f.preguntas || []) lineas.push(`- ${p.q} *(${p.capitulo})*`);
    lineas.push('');
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'informe.md'), lineas.join('\n'));
  console.log(
    `render lote ${o.lote}: ${escritas.length}/${resultado.length} páginas escritas en ${out}${borrador ? ' (BORRADOR, noindex)' : ''}`,
  );
  for (const r of resultado)
    console.log(
      `  ${r.fallos.length ? 'NO ' : 'ok '} ${r.f.ruta}${[...r.fallos, ...r.avisos.map((a) => 'aviso: ' + a)].map((x) => '\n      ' + x).join('')}`,
    );
  console.log(`informe: ${join(dir, 'informe.md')}`);
  if (o.sitemap) {
    console.log('\nEntradas para sitemap.xml (no se ha tocado el fichero):');
    for (const r of escritas) {
      const alt = Object.entries(r.ex.alternates);
      console.log(
        `  <url>\n    <loc>${r.f.canonical}</loc>${alt.map(([l, u]) => `\n    <xhtml:link rel="alternate" hreflang="${l}" href="${u}"/>`).join('')}\n  </url>`,
      );
    }
  }
  if (escritas.length && !o.out)
    console.log(
      'aviso: scripts/build-pages.mjs no publica aún /read/ ni /es/leer/: añadir `read` a PUBLIC cuando se apruebe el lote.',
    );
  return resultado;
}

// ── principal ─────────────────────────────────────────────────────────────────────────────────
async function main() {
  const o = args(process.argv.slice(2));
  const ctx = {
    lotes: resolve(o.lotes || join(REPO, 'docs/marketing/lotes')),
    raiz: resolve(o.raiz || REPO),
  };
  const cmd = o._[0];
  if (cmd === 'candidatos') return candidatos(o, ctx);
  if (cmd === 'datos') return datos(o, ctx);
  if (cmd === 'render') return render(o, ctx);
  console.error(
    'uso: node scripts/paginas-obra.mjs candidatos|datos|render [opciones] (ver la cabecera del fichero)',
  );
  process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`error: ${e.message}`);
    process.exit(1);
  });
}
