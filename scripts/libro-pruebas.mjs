// Genera tests/test.epub, el EPUB con el que se prueba el lector.
//
//   node scripts/libro-pruebas.mjs             escribe tests/test.epub
//   node scripts/libro-pruebas.mjs --check     falla si el commiteado no es el que sale de aquí
//   node scripts/libro-pruebas.mjs --portadas  redibuja antes las dos imágenes (Chromium)
//
// La obra es «Niebla», de Miguel de Unamuno (1914), en dominio público también en España: el autor
// murió en 1936. El texto sale de `assets/muestra/niebla.epub`, que ya está en el repo, así que no
// hace falta red; de ese fichero se toma solo el texto. Los preliminares, la hoja de estilo y las
// portadas son propios.
//
// La maqueta es a propósito la de un libro comercial, porque es lo que ejercitan los tests:
// - 8 ficheros en el spine, con preliminares que el agente debe descartar (cubierta, elogios,
//   acerca del autor, copyright, índice) y la novela entera en el último (`/6/16`, id `c01`);
// - dos JPEG grandes, cada uno en su XHTML;
// - marcas de página impresa (con su page-list) en medio de párrafos y de palabras;
// - versalitas que parten la primera palabra de cada capítulo en dos nodos de texto.
//
// Misma entrada, mismos bytes: fechas fijas y JSZip vendorizado (comprime en JS puro).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const ROOT = new URL('../', import.meta.url);
const at = (path) => new URL(path, ROOT);
const JSZip = createRequire(import.meta.url)('../app/vendor/jszip-3.10.1.min.js');

const OUT = 'tests/test.epub';
const SOURCE = 'assets/muestra/niebla.epub';
const IMAGES = {
  cubierta: 'tests/libro-pruebas/cubierta.jpg',
  portada: 'tests/libro-pruebas/portada.jpg',
};
const DATE = new Date(Date.UTC(2026, 0, 1));
const ID = 'bookreader-libro-de-pruebas';
const TITLE = 'Niebla';
const AUTHOR = 'Miguel de Unamuno';

// --- Texto de la obra ---------------------------------------------------------------------------

const clean = (html) =>
  html
    .replace(/<a [^>]*class="fnanchor"[^>]*>.*?<\/a>/gs, '')
    .replace(
      /<a id="Page_(\d+)"[^>]*><\/a>/g,
      '<span epub:type="pagebreak" id="page_$1" title="$1"/>',
    )
    .replace(/<i [^>]*>/g, '<i>')
    .replace(/<(?!\/?i>|span epub)[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

// Párrafos de un capítulo del original, sin encabezados ni notas al pie.
function paragraphs(html) {
  const body = html
    .slice(html.indexOf('<body'))
    .replace(/<div class="footnotes".*?<\/div>\s*<\/div>/gs, '');
  const out = [];
  let mark = ''; // una marca de página suelta se cuelga del párrafo siguiente
  for (const [, cls, inner] of body.matchAll(/<p(?: class="([^"]*)")?[^>]*>(.*?)<\/p>/gs)) {
    if (cls === 'falseh') continue;
    const text = clean(inner);
    if (!text.replace(/<[^>]+>/g, '')) mark += text;
    else {
      out.push(mark + text);
      mark = '';
    }
  }
  return out;
}

// «Al aparecer Augusto» → «A<span>L APARECER AUGUSTO</span>», detrás de la marca de página si la hay.
const smallCaps = (text) =>
  text.replace(
    /^((?:<span [^>]*\/>)?[—«¡¿]*\p{L})(\p{L}*(?: \p{L}+){0,2})/u,
    (_, first, rest) => `${first}<span class="x-small">${rest.toUpperCase()}</span>`,
  );

const indent = (ps) => ps.map((p) => `<p class="indent">${p}</p>`).join('\n');

async function readWork() {
  const zip = await JSZip.loadAsync(readFileSync(at(SOURCE)));
  // «…-h-12.htm.html» o, si el capítulo viene partido, «…-h-15.htm_split_001.html».
  const part = async (n) => {
    const names = Object.keys(zip.files)
      .filter((f) => f.includes(`-h-${n}.htm`))
      .sort();
    if (!names.length) throw new Error(`Falta la parte ${n} en ${SOURCE}`);
    return (
      await Promise.all(names.map(async (f) => paragraphs(await zip.file(f).async('string'))))
    ).flat();
  };
  const chapters = [];
  for (let n = 3; n <= 36; n++) chapters.push(await part(n)); // I–XXXIII y el epílogo
  return { prologue: [...(await part(1)), ...(await part(2))], chapters };
}

// --- Ficheros del libro -------------------------------------------------------------------------

const DOCS = [
  ['cubierta', 'Cubierta'],
  ['elogios', `Elogios para ${TITLE}`],
  ['autor', 'Acerca del autor'],
  ['portada', 'Página de título'],
  ['copyright', 'Copyright'],
  ['indice', 'Índice'],
  // Sin la palabra «prólogo» delante: así no cae en el filtro de preliminares y hay dos capítulos con texto.
  ['prologo', 'A modo de prólogo, por Víctor Goti'],
  ['c01', TITLE],
];

const xhtml = (title, body, attrs = '') => `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="es" xml:lang="es">
<head>
<title>${title}</title>
<meta charset="utf-8"/>
<link href="../css/libro.css" rel="stylesheet" type="text/css"/>
</head>
<body${attrs}>
${body}
</body>
</html>
`;

const figure = (id, alt) =>
  `<div class="figure" id="${id}"><img alt="${alt}" src="../images/${id}.jpg"/></div>`;

function frontMatter() {
  return {
    cubierta: [figure('cubierta', `Cubierta de ${TITLE}`), ' epub:type="cover" role="doc-cover"'],
    elogios: [
      `<h1 class="fm">Elogios para <i>${TITLE}</i></h1>
<p>“Un libro para probar lectores: tiene diálogos cortos, párrafos largos y acentos de sobra.”</p>
<p class="crt">—El banco de pruebas</p>
<p>“Lo he abierto mil veces y siempre empieza por la cubierta.”</p>
<p class="crt">—La suite de integración</p>
<p>“Ninguna de estas frases es de la novela ni de su autor, y por eso no deberían salir en un resumen.”</p>
<p class="crt">—El filtro de preliminares</p>`,
    ],
    autor: [
      `<h1 class="fm">${AUTHOR}</h1>
<p>${AUTHOR} (Bilbao, 1864 – Salamanca, 1936) fue escritor y filósofo, catedrático de griego y rector de la Universidad de Salamanca.</p>
<p>Llamó <i>nivola</i> a su manera de escribir novelas.</p>`,
    ],
    portada: [figure('portada', `${TITLE}, de ${AUTHOR}`), ' epub:type="titlepage"'],
    copyright: [
      `<p class="crt">Libro de pruebas de BookReader</p>
<p class="crt">El texto de ${AUTHOR} (1914) está en dominio público: su autor murió en 1936.</p>
<p class="crt">Transcripción a partir de la de Project Gutenberg (n.º 49836), sin sus avisos ni su marca.</p>
<p class="crt">Los preliminares, la maqueta y las portadas son propios y se ceden al dominio público (CC0 1.0).</p>
<p class="crt">Se genera con <i>scripts/libro-pruebas.mjs</i>.</p>`,
    ],
    indice: [
      `<h1 class="fm">Índice</h1>
${DOCS.filter(([id]) => id !== 'indice')
  .map(([id, label]) => `<p class="toc"><a href="${id}.xhtml">${label}</a></p>`)
  .join('\n')}`,
    ],
  };
}

const CSS = `.figure { margin: 0; text-align: center; }
.figure img { max-width: 100%; max-height: 100%; }
.fm { text-align: center; font-weight: normal; margin: 0.5em 0 1em; }
.crt { text-align: center; font-size: 0.9em; }
.top25 { margin-top: 25%; }
.indent { margin: 0; text-indent: 1.2em; }
.transition { text-align: center; margin: 1em 0; }
hr.transition { border: 0; }
.x-small { font-size: 0.75em; }
`;

function pack(files) {
  const zip = new JSZip();
  // `mimetype` va el primero y sin comprimir: es lo que pide la especificación.
  zip.file('mimetype', 'application/epub+zip', { date: DATE, compression: 'STORE' });
  for (const [path, data] of files) zip.file(path, data, { date: DATE, createFolders: false });
  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
    platform: 'DOS',
  });
}

async function build() {
  const { prologue, chapters } = await readWork();
  const novel = chapters
    .map(([first, ...rest], i) => {
      const gap = i
        ? '<hr class="transition"/>\n<div aria-hidden="true" class="transition">—</div>\n'
        : '';
      return `${gap}<p${i ? '' : ' class="stickupcaps"'}>${smallCaps(first)}</p>\n${indent(rest)}`;
    })
    .join('\n');
  const bodies = {
    ...frontMatter(),
    prologo: [
      `<h1 class="fm">Prólogo</h1>\n<p>${smallCaps(prologue[0])}</p>\n${indent(prologue.slice(1))}`,
    ],
    c01: [`<div class="top25" id="c01">\n${novel}\n</div>`],
  };
  const docs = DOCS.map(([id, label]) => [id, xhtml(`${label}, ${TITLE}`, ...bodies[id])]);
  const pages = docs.flatMap(([id, html]) =>
    [...html.matchAll(/id="page_(\d+)"/g)].map(([, n]) => [id, n]),
  );
  const toc = DOCS.map(([id, label]) => `<li><a href="xhtml/${id}.xhtml">${label}</a></li>`).join(
    '\n',
  );
  const nav = `<nav epub:type="toc"><h1>Índice</h1><ol>
${toc}
</ol></nav>
<nav epub:type="landmarks"><h1>Guía</h1><ol>
<li><a href="xhtml/cubierta.xhtml" epub:type="cover">Cubierta</a></li>
<li><a href="xhtml/indice.xhtml" epub:type="toc">Índice</a></li>
<li><a href="xhtml/prologo.xhtml" epub:type="bodymatter">Texto</a></li>
</ol></nav>
<nav epub:type="page-list"><h1>Páginas impresas</h1><ol>
${pages.map(([id, n]) => `<li><a href="xhtml/${id}.xhtml#page_${n}">${n}</a></li>`).join('\n')}
</ol></nav>`;
  const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx version="2005-1" xml:lang="es" xmlns="http://www.daisy.org/z3986/2005/ncx/">
<head><meta content="${ID}" name="dtb:uid"/><meta content="1" name="dtb:depth"/></head>
<docTitle><text>${TITLE}</text></docTitle>
<navMap>
${DOCS.map(([id, label], i) => `<navPoint id="np${i + 1}" playOrder="${i + 1}"><navLabel><text>${label}</text></navLabel><content src="xhtml/${id}.xhtml"/></navPoint>`).join('\n')}
</navMap>
</ncx>
`;
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="es">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">${ID}</dc:identifier>
<dc:title>${TITLE}</dc:title>
<dc:creator>${AUTHOR}</dc:creator>
<dc:language>es</dc:language>
<dc:rights>Texto en dominio público; maqueta y portadas, CC0 1.0.</dc:rights>
<meta property="dcterms:modified">${DATE.toISOString().replace('.000', '')}</meta>
<meta content="img-cubierta" name="cover"/>
</metadata>
<manifest>
<item href="nav.xhtml" id="nav" media-type="application/xhtml+xml" properties="nav"/>
<item href="toc.ncx" id="ncx" media-type="application/x-dtbncx+xml"/>
<item href="css/libro.css" id="css" media-type="text/css"/>
<item href="images/cubierta.jpg" id="img-cubierta" media-type="image/jpeg" properties="cover-image"/>
<item href="images/portada.jpg" id="img-portada" media-type="image/jpeg"/>
${DOCS.map(([id]) => `<item href="xhtml/${id}.xhtml" id="${id}" media-type="application/xhtml+xml"/>`).join('\n')}
</manifest>
<spine toc="ncx">
${DOCS.map(([id]) => `<itemref idref="${id}"/>`).join('\n')}
</spine>
</package>
`;
  return pack([
    [
      'META-INF/container.xml',
      '<?xml version="1.0"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/libro.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n',
    ],
    ['OEBPS/libro.opf', opf],
    ['OEBPS/nav.xhtml', xhtml(TITLE, nav).replace('../css/', 'css/')],
    ['OEBPS/toc.ncx', ncx],
    ['OEBPS/css/libro.css', CSS],
    ...docs.map(([id, html]) => [`OEBPS/xhtml/${id}.xhtml`, html]),
    ...Object.entries(IMAGES).map(([id, path]) => [
      `OEBPS/images/${id}.jpg`,
      readFileSync(at(path)),
    ]),
  ]);
}

// --- Portadas -----------------------------------------------------------------------------------

// Se dibujan aparte y se commitean: el JPEG depende de la versión de Chromium y de las fuentes.
async function drawImages() {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 1800 } });
  const bands = Array.from({ length: 14 }, (_, i) => {
    const y = 700 + i * 70,
      dx = (i * 137) % 260;
    return `<path d="M${dx - 300} ${y} q 220 ${-40 - i * 3} 440 0 t 440 0 t 440 0 t 440 0" stroke-width="${18 + i * 3}" opacity="${0.12 + i * 0.03}"/>`;
  }).join('');
  const art = (
    dark,
  ) => `<style>body{margin:0}text{font-family:Georgia,"DejaVu Serif",serif;text-anchor:middle}</style>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1800" viewBox="0 0 1200 1800">
<rect width="1200" height="1800" fill="${dark ? '#26343f' : '#f6f2e8'}"/>
${dark ? `<circle cx="600" cy="780" r="210" fill="#e9dfc7" opacity=".85"/><g fill="none" stroke="#cfd8dc">${bands}</g>` : '<path d="M420 900h360" stroke="#26343f" stroke-width="3"/>'}
<g fill="${dark ? '#f6f2e8' : '#26343f'}"><text x="600" y="${dark ? 380 : 720}" font-size="190">${TITLE}</text>
<text x="600" y="${dark ? 490 : 840}" font-size="60">${AUTHOR}</text>
<text x="600" y="1720" font-size="34">Libro de pruebas de BookReader</text></g></svg>`;
  for (const [id, path] of Object.entries(IMAGES)) {
    await page.setContent(art(id === 'cubierta'));
    await page.screenshot({ path: at(path).pathname, type: 'jpeg', quality: 88 });
  }
  await browser.close();
}

if (process.argv.includes('--portadas')) await drawImages();
const epub = await build();
if (process.argv.includes('--check')) {
  if (!epub.equals(readFileSync(at(OUT)))) {
    console.error(`${OUT} no coincide con lo que genera scripts/libro-pruebas.mjs`);
    process.exit(1);
  }
  console.log(`${OUT} coincide con el script`);
} else {
  writeFileSync(at(OUT), epub);
  console.log(`${OUT}: ${(epub.length / 1024).toFixed(0)} KB`);
}
