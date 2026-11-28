// Lint de las páginas por obra (skill page-por-obra): sin red, solo funciones puras.
//   node --test scripts/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  palabrasProhibidas,
  cargarVozProhibida,
  antiCopia,
  longitudes,
  hreflangPares,
  jsonLdVetado,
  tamanoLote,
  camposObligatorios,
  estadoEspana,
  htmlObra,
  checklist,
  extraerHtml,
  demandaDeFicha,
  leerRdf,
  slug,
  MAX_LOTE,
} from '../paginas-obra.mjs';

// La lista real vive en docs/marketing/voz-prohibida.txt, fuera de git: el test usa una copia
// propia con el mismo formato para no depender del árbol de trabajo.
const dirVoz = mkdtempSync(join(tmpdir(), 'voz-'));
const ficheroVoz = join(dirVoz, 'voz-prohibida.txt');
writeFileSync(
  ficheroVoz,
  [
    '# comentario',
    'gratis',
    'descargar',
    'obra maestra',
    'masterpiece',
    'Increíble',
    'the best',
    'unlock',
    'potente',
    '',
  ].join('\n'),
);
const voz = cargarVozProhibida(ficheroVoz);

test('voz prohibida: sin distinguir mayúsculas ni tildes, por palabra entera', () => {
  assert.deepEqual(palabrasProhibidas('Léelo GRATIS hoy', voz), ['gratis']);
  assert.deepEqual(palabrasProhibidas('Puedes Descargar el libro', voz), ['descargar']);
  assert.ok(palabrasProhibidas('una OBRA MAESTRA del XIX', voz).includes('obra maestra'));
  assert.ok(palabrasProhibidas('Increíble historia', voz).includes('increible'));
  assert.ok(palabrasProhibidas('This is the best novel', voz).includes('the best'));
  // Por palabra: «unlock» no salta en «unlocked», ni «potente» dentro de «impotente».
  assert.deepEqual(palabrasProhibidas('The door was unlocked by an impotente rey', voz), []);
  assert.deepEqual(palabrasProhibidas('Una novela sobre un hidalgo que lee demasiado', voz), []);
});

test('voz prohibida: la lista sale de docs/marketing/voz-prohibida.txt y siempre lleva gratis y descargar', () => {
  const sinFichero = cargarVozProhibida('/no/existe.txt');
  assert.deepEqual(sinFichero, ['gratis', 'descargar']);
  assert.ok(voz.includes('masterpiece'));
  assert.ok(voz.includes('increible'), 'se guarda sin tildes ni mayúsculas');
  assert.ok(!voz.some((l) => l.startsWith('#') || l.includes('comentario')));
  assert.equal(voz.filter((l) => l === 'gratis').length, 1, 'sin duplicados');
});

test('anti-copia: 8 palabras seguidas iguales a la fuente es copia; 7 no', () => {
  const fuente =
    'A minor nobleman from La Mancha reads so many chivalric romances that he loses his mind.';
  const copia = 'Here a minor nobleman from La Mancha reads so often and sets out.';
  assert.equal(antiCopia(copia, fuente).length, 1);
  assert.equal(antiCopia(copia, fuente)[0], 'a minor nobleman from la mancha reads so');
  const siete = 'Here a minor nobleman from La Mancha reads too much and sets out.';
  assert.deepEqual(antiCopia(siete, fuente), []);
  // Sin tildes ni puntuación: copiar cambiando una coma o una tilde sigue siendo copia.
  assert.equal(antiCopia('A minor, nobleman from LA MANCHA reads so: many', fuente).length, 2);
  assert.deepEqual(antiCopia('corta', fuente), []);
});

test('longitudes: sinopsis ≤ 80 palabras y meta ≤ 155 caracteres', () => {
  const ochenta = Array(80).fill('palabra').join(' ');
  assert.deepEqual(longitudes({ sinopsis: ochenta, meta_description: 'x'.repeat(155) }), []);
  const fallos = longitudes({ sinopsis: ochenta + ' más', meta_description: 'é'.repeat(156) });
  assert.equal(fallos.length, 2);
  assert.match(fallos[0], /81 palabras/);
  assert.match(fallos[1], /156 caracteres/);
});

test('hreflang: los pares se apuntan entre sí', () => {
  const en = 'https://bookreader.raiatech.com/read/a/b/';
  const es = 'https://bookreader.raiatech.com/es/leer/a/b/';
  const bien = [
    { url: en, alternates: { en, es } },
    { url: es, alternates: { en, es } },
  ];
  assert.deepEqual(hreflangPares(bien), []);
  // El par existe pero no devuelve el enlace.
  const cojo = [
    { url: en, alternates: { en, es } },
    { url: es, alternates: {} },
  ];
  assert.equal(hreflangPares(cojo).length, 1);
  assert.match(hreflangPares(cojo)[0], /no le devuelve el hreflang/);
  // El par no existe.
  assert.match(hreflangPares([bien[0]])[0], /que no existe/);
  // El par ya publicado cuenta.
  assert.deepEqual(hreflangPares([bien[0]], [bien[1]]), []);
  // Los alternates tienen que incluir la propia página.
  assert.match(
    hreflangPares([{ url: en, alternates: { es } }], [{ url: es, alternates: { en, es } }])[0],
    /propia página/,
  );
  // Sin alternates no hay nada que comprobar.
  assert.deepEqual(hreflangPares([{ url: en, alternates: {} }]), []);
});

test('JSON-LD: sin aggregateRating, offers ni review, a cualquier profundidad', () => {
  assert.deepEqual(jsonLdVetado({ '@type': 'Book', name: 'X', isAccessibleForFree: true }), []);
  assert.deepEqual(jsonLdVetado({ '@type': 'Book', aggregateRating: { ratingValue: 5 } }), [
    'aggregateRating',
  ]);
  assert.deepEqual(jsonLdVetado({ '@type': 'Book', workExample: [{ offers: { price: 0 } }] }), [
    'offers',
  ]);
  assert.deepEqual(jsonLdVetado({ '@graph': [{ '@type': 'AggregateRating' }] }), [
    '@type AggregateRating',
  ]);
});

test('lote: 10 páginas como máximo', () => {
  assert.equal(MAX_LOTE, 10);
  assert.deepEqual(tamanoLote(10), []);
  assert.match(tamanoLote(11)[0], /11 páginas \(máximo 10\)/);
});

test('campos obligatorios y tres preguntas con capítulo', () => {
  const falta = camposObligatorios({
    title: 'X',
    preguntas: [{ q: '¿a?', capitulo: 'I' }, { q: '¿b?' }],
  });
  assert.ok(falta.includes('author'));
  assert.ok(falta.includes('sinopsis'));
  assert.ok(falta.some((x) => /hay 2, tienen que ser 3/.test(x)));
  assert.ok(falta.some((x) => /preguntas\[1\]/.test(x)));
});

test('estado en España: todos los firmantes, traductor incluido, muertos antes de 1946', () => {
  assert.equal(estadoEspana([{ name: 'Unamuno', death: 1936 }]).ok, true);
  assert.equal(
    estadoEspana([
      { name: 'Autor', death: 1900 },
      { name: 'Traductor', death: 1950 },
    ]).ok,
    false,
  );
  assert.match(
    estadoEspana([
      { name: 'Autor', death: 1900 },
      { name: 'Traductor', death: null },
    ]).motivo,
    /sin año de muerte: Traductor/,
  );
  assert.equal(estadoEspana([]).ok, false);
  assert.equal(estadoEspana([{ name: 'X', death: 1945 }]).ok, true);
  assert.equal(estadoEspana([{ name: 'X', death: 1946 }]).ok, false);
});

test('demanda: «downloads in the last 30 days» de la ficha de Gutenberg', () => {
  assert.equal(
    demandaDeFicha('<td itemprop="interactionCount">3442 downloads in the last 30 days.</td>'),
    3442,
  );
  assert.equal(demandaDeFicha('<td>12,345 downloads in the last 30 days.</td>'), 12345);
  assert.equal(demandaDeFicha('<h1>Temporarily Down for Maintenance</h1>'), null);
});

test('RDF: firmantes con papel y fechas, resumen y descargas', () => {
  const xml = `<pgterms:downloads rdf:datatype="x">3019</pgterms:downloads>
    <dcterms:creator><pgterms:agent rdf:about="a/1"><pgterms:name>Tolstoy, Leo</pgterms:name>
      <pgterms:birthdate rdf:datatype="x">1828</pgterms:birthdate><pgterms:deathdate rdf:datatype="x">1910</pgterms:deathdate></pgterms:agent></dcterms:creator>
    <marcrel:trl><pgterms:agent rdf:about="a/2"><pgterms:name>Maude, Aylmer</pgterms:name>
      <pgterms:birthdate rdf:datatype="x">1858</pgterms:birthdate><pgterms:deathdate rdf:datatype="x">1938</pgterms:deathdate></pgterms:agent></marcrel:trl>
    <pgterms:marc520>A novel &amp; more.</pgterms:marc520>`;
  const r = leerRdf(xml);
  assert.equal(r.descargas, 3019);
  assert.deepEqual(
    r.firmantes.map((f) => [f.papel, f.death]),
    [
      ['aut', 1910],
      ['trl', 1938],
    ],
  );
  assert.equal(r.resumen, 'A novel & more.');
});

test('slug: sin tildes ni signos y cortado por palabra', () => {
  assert.equal(slug('Miguel de Cervantes Saavedra'), 'miguel-de-cervantes-saavedra');
  assert.equal(slug('¿Quién? ¡Él!'), 'quien-el');
  assert.ok(slug('palabra '.repeat(30)).length <= 60);
});

// ── checklist completo sobre una página renderizada ─────────────────────────────────────────────
function fichaBase(extra = {}) {
  return {
    id: 'pg:49836',
    title: 'Niebla',
    author: 'Miguel de Unamuno',
    lang: 'es',
    clase: 'PQ',
    ruta: '/es/leer/miguel-de-unamuno/niebla/',
    canonical: 'https://bookreader.raiatech.com/es/leer/miguel-de-unamuno/niebla/',
    checked_at: '2026-11-28',
    source: 'Project Gutenberg',
    source_url: 'https://www.gutenberg.org/ebooks/49836',
    source_status: 200,
    comprobaciones: [{ url: 'https://www.gutenberg.org/ebooks/49836', status: 200 }],
    ediciones: [
      {
        fuente: 'Project Gutenberg',
        formato: 'EPUB',
        licencia: 'dominio público en EE. UU.',
        url: 'https://www.gutenberg.org/ebooks/49836',
      },
    ],
    estado_es: 'Dominio público en España',
    author_birth: 1864,
    author_death: 1936,
    sinopsis: 'Augusto Pérez pasea sin rumbo por la ciudad hasta que una mujer le cambia los días.',
    preguntas: [1, 2, 3].map((i) => ({ q: `¿Pregunta ${i}?`, capitulo: 'Capítulo I' })),
    meta_description: 'Lee «Niebla», de Miguel de Unamuno, en el navegador.',
    fuente_texto: 'Niebla by Miguel de Unamuno is a novel written in 1907.',
    sample: 'pg:49836',
    revisado: true,
    ...extra,
  };
}
const raiz = mkdtempSync(join(tmpdir(), 'obra-'));
mkdirSync(join(raiz, 'es/muestra'), { recursive: true });
writeFileSync(join(raiz, 'es/muestra/index.html'), '');

const pasa = (f, op = {}) =>
  checklist(f, {
    html: htmlObra(f, { utilidad: '/es/muestra/', ...op }),
    voz,
    raiz,
    utilidad: '/es/muestra/',
    ...op,
  });

test('checklist: una ficha completa y revisada pasa', () => {
  const { fallos } = pasa(fichaBase());
  assert.deepEqual(fallos, []);
});

test('checklist: el HTML tiene canonical, Book con isAccessibleForFree y el CTA a ?sample=', () => {
  const html = htmlObra(fichaBase(), { utilidad: '/es/muestra/' });
  const ex = extraerHtml(html);
  assert.equal(ex.canonical, 'https://bookreader.raiatech.com/es/leer/miguel-de-unamuno/niebla/');
  assert.deepEqual(ex.ld, [
    {
      '@context': 'https://schema.org',
      '@type': 'Book',
      name: 'Niebla',
      author: { '@type': 'Person', name: 'Miguel de Unamuno' },
      inLanguage: 'es',
      isAccessibleForFree: true,
      url: ex.canonical,
    },
  ]);
  assert.match(html, /href="\.\.\/\.\.\/\.\.\/\.\.\/app\/\?sample=pg%3A49836&t=Niebla"/);
  assert.match(html, /<h1>Niebla, de Miguel de Unamuno<\/h1>/);
  assert.doesNotMatch(html, /noindex/);
});

test('checklist: cada regla tumba la página con su motivo', () => {
  const casos = [
    [{ sinopsis: 'Una novela gratis.' }, /voz prohibida: gratis/],
    [{ meta_description: 'Descargar Niebla.' }, /voz prohibida: descargar/],
    [
      { sinopsis: 'Augusto. Niebla by Miguel de Unamuno is a novel written in 1907 and more.' },
      /copia 8\+ palabras/,
    ],
    [{ sinopsis: Array(81).fill('x').join(' ') }, /81 palabras/],
    [{ source_status: 503 }, /responde 503/],
    [
      { estado_es: null, estado_es_motivo: 'murió después de 1945: T (1950)' },
      /estado en España sin comprobar/,
    ],
    [{ revisado: false }, /sin revisar por Luis/],
    [{ preguntas: [] }, /preguntas/],
  ];
  for (const [cambio, re] of casos) {
    const { fallos } = pasa(fichaBase(cambio));
    assert.ok(
      fallos.some((x) => re.test(x)),
      `${JSON.stringify(cambio)} → ${fallos.join(' | ')}`,
    );
  }
});

test('checklist: el título de la obra no cuenta como voz prohibida, la sinopsis sí', () => {
  const f = fichaBase({
    title: 'The Best of Times',
    lang: 'en',
    ruta: '/read/x/the-best-of-times/',
    canonical: 'https://bookreader.raiatech.com/read/x/the-best-of-times/',
    sinopsis: 'A short tale.',
    meta_description: 'Read The Best of Times in your browser.',
  });
  mkdirSync(join(raiz, 'samples'), { recursive: true });
  writeFileSync(join(raiz, 'samples/index.html'), '');
  const r = checklist(f, {
    html: htmlObra(f, { utilidad: '/samples/' }),
    voz,
    raiz,
    utilidad: '/samples/',
  });
  assert.deepEqual(r.fallos, []);
});

test('checklist: enlaces internos a páginas que no existen', () => {
  const rel = [{ ruta: '/es/leer/miguel-de-unamuno/abel-sanchez/', label: 'Abel Sánchez' }];
  const { fallos } = pasa(fichaBase(), { relacionadas: rel });
  assert.ok(fallos.some((x) => /abel-sanchez\/, que no existe/.test(x)));
  const ok = pasa(fichaBase(), { relacionadas: rel, rutasLote: new Set([rel[0].ruta]) });
  assert.deepEqual(ok.fallos, []);
});

test('checklist: el modo borrador pasa sin revisar pero lleva noindex', () => {
  const f = fichaBase({ revisado: false });
  const html = htmlObra(f, { borrador: true, utilidad: '/es/muestra/' });
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  const { fallos } = checklist(f, { html, voz, raiz, borrador: true, utilidad: '/es/muestra/' });
  assert.deepEqual(fallos, []);
});

test('checklist: una edición secundaria caída sale de la ficha y no tumba la página', () => {
  const f = fichaBase({
    source: 'Standard Ebooks',
    source_url: 'https://standardebooks.org/ebooks/x/y',
    comprobaciones: [
      { url: 'https://standardebooks.org/ebooks/x/y', status: 200 },
      { url: 'https://www.gutenberg.org/ebooks/49836', status: 503 },
    ],
    ediciones: [
      {
        fuente: 'Standard Ebooks',
        formato: 'EPUB',
        licencia: 'CC0',
        url: 'https://standardebooks.org/ebooks/x/y',
      },
      {
        fuente: 'Project Gutenberg',
        formato: 'EPUB',
        licencia: 'PD',
        url: 'https://www.gutenberg.org/ebooks/49836',
      },
    ],
  });
  const html = htmlObra(f, { utilidad: '/es/muestra/' });
  assert.doesNotMatch(html, /gutenberg\.org/);
  const r = checklist(f, { html, voz, raiz, utilidad: '/es/muestra/' });
  assert.deepEqual(r.fallos, []);
  assert.equal(r.avisos.length, 1);
});

test('hreflang en el HTML: con par, los dos alternates; sin par, ninguno', () => {
  const es = fichaBase();
  const en = fichaBase({
    lang: 'en',
    title: 'Mist',
    ruta: '/read/miguel-de-unamuno/mist/',
    canonical: 'https://bookreader.raiatech.com/read/miguel-de-unamuno/mist/',
  });
  const a = extraerHtml(htmlObra(es, { par: en }));
  const b = extraerHtml(htmlObra(en, { par: es }));
  assert.deepEqual(a.alternates, { es: es.canonical, en: en.canonical });
  assert.deepEqual(
    hreflangPares([
      { url: a.canonical, alternates: a.alternates },
      { url: b.canonical, alternates: b.alternates },
    ]),
    [],
  );
  assert.deepEqual(extraerHtml(htmlObra(es)).alternates, {});
});
