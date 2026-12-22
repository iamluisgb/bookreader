// Libros de prueba generados al vuelo: un PDF con índice y un EPUB con varios capítulos por
// fichero. Los tests deterministas los usan en vez de los de `evals/fixtures/`, que no están en
// el repo (se descargan) y dejaban la suite en rojo en cualquier máquina limpia.
import { crc32 } from 'zlib';

const FRASE = 'Este es un texto de prueba con las palabras justas para que la página tenga contenido que medir. ';

// PDF de `pages` páginas. El índice imita el del BOE: una raíz única con los capítulos colgando.
export function pdfConIndice({ pages = 300, chapters = 12 } = {}) {
  const objs: string[] = [];
  const add = (s: string) => objs.push(s);          // devuelve el número del objeto (1-based)
  const pageId = (n: number) => 4 + (n - 1) * 2;    // 1 catálogo, 2 páginas, 3 fuente; luego página+contenido
  const root = 4 + pages * 2, first = root + 2;
  const startOf = (i: number) => 1 + Math.floor((i * pages) / chapters);

  add(`<< /Type /Catalog /Pages 2 0 R /Outlines ${root} 0 R >>`);
  add(`<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, (_, i) => `${pageId(i + 1)} 0 R`).join(' ')}] >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  for (let n = 1; n <= pages; n++) {
    const lines = Array.from({ length: 30 }, (_, i) => `(${n}.${i + 1} ${FRASE}) Tj T*`).join('\n');
    const body = `BT /F1 10 Tf 14 TL 50 780 Td\n${lines}\nET`;
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId(n) + 1} 0 R >>`);
    add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  }
  add(`<< /Type /Outlines /First ${root + 1} 0 R /Last ${root + 1} 0 R /Count ${chapters + 1} >>`);
  add(`<< /Title (Libro de prueba) /Parent ${root} 0 R /Dest [${pageId(1)} 0 R /Fit] /First ${first} 0 R /Last ${first + chapters - 1} 0 R /Count ${chapters} >>`);
  for (let i = 0; i < chapters; i++) {
    const prev = i > 0 ? ` /Prev ${first + i - 1} 0 R` : '';
    const next = i < chapters - 1 ? ` /Next ${first + i + 1} 0 R` : '';
    add(`<< /Title (Cap\\355tulo ${i + 1}) /Parent ${root + 1} 0 R /Dest [${pageId(startOf(i))} 0 R /Fit]${prev}${next} >>`);
  }

  let out = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
    + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // latin1: un carácter, un byte; así los offsets calculados sobre la cadena son los del fichero.
  return { name: 'con-indice.pdf', mimeType: 'application/pdf', buffer: Buffer.from(out, 'latin1') };
}

// Zip sin comprimir: lo mínimo que necesita un EPUB.
function zip(files: [string, string][]) {
  const local: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const n = Buffer.from(name), data = Buffer.from(text);
    const common = Buffer.alloc(26);                // de «versión» a «longitud del extra»
    common.writeUInt16LE(20, 0);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(n.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    local.push(Buffer.from('PK\x03\x04', 'latin1'), common, n, data);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, tail, n);
    offset += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, dir, end]);
}

// EPUB con varios capítulos en cada fichero, separados por ancla (como los de Gutenberg).
export function epubConAnclas({ files = 3, perFile = 4, paragraphs = 60 } = {}) {
  const xhtml = (body: string) => `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Libro de prueba</title></head><body>${body}</body></html>`;
  const docs: [string, string][] = [];
  const toc: string[] = [];
  for (let f = 0; f < files; f++) {
    let body = '';
    for (let c = 0; c < perFile; c++) {
      const k = f * perFile + c + 1;
      toc.push(`<li><a href="t${f}.xhtml#c${k}">Capítulo ${k}</a></li>`);
      body += `<h2 id="c${k}">Capítulo ${k}</h2>` + Array.from({ length: paragraphs }, (_, p) => `<p>${k}.${p + 1} ${FRASE.repeat(3)}</p>`).join('');
    }
    docs.push([`t${f}.xhtml`, xhtml(body)]);
  }
  const ids = docs.map((_, i) => i);
  const buffer = zip([
    ['mimetype', 'application/epub+zip'],
    ['META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['content.opf', `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">con-anclas</dc:identifier><dc:title>Libro de prueba</dc:title><dc:language>es</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${ids.map((i) => `<item id="t${i}" href="t${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${ids.map((i) => `<itemref idref="t${i}"/>`).join('')}</spine></package>`],
    ['nav.xhtml', xhtml(`<nav epub:type="toc"><ol>${toc.join('')}</ol></nav>`)],
    ...docs,
  ]);
  return { name: 'con-anclas.epub', mimeType: 'application/epub+zip', buffer };
}

// Los dos defectos de libros reales de dominio público: el índice escribe `%40` donde el
// manifiesto dice `@` (Gutenberg) y un título escondido con `left:-999em` (Standard Ebooks).
export function epubRarezas() {
  const xhtml = (body: string) => `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Rarezas</title><link rel="stylesheet" type="text/css" href="libro.css"/></head><body>${body}</body></html>`;
  const file = (i: number) => `123@${i}.xhtml`;
  const link = (i: number) => `123%40${i}.xhtml`;
  const cap = (i: number) => xhtml(`<section><h2 class="oculto">Título escondido ${i}</h2><p id="p${i}">Principio del capítulo ${i}.</p>${i === 1 ? `<p><a id="enlace" href="${link(3)}">Ir al tercero</a></p>` : ''}</section>`);
  const ids = [1, 2, 3];
  const buffer = zip([
    ['mimetype', 'application/epub+zip'],
    ['META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['content.opf', `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">rarezas</dc:identifier><dc:title>Rarezas</dc:title><dc:language>es</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="libro.css" media-type="text/css"/>${ids.map((i) => `<item id="t${i}" href="${file(i)}" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${ids.map((i) => `<itemref idref="t${i}"/>`).join('')}</spine></package>`],
    ['nav.xhtml', xhtml(`<nav epub:type="toc"><ol>${ids.map((i) => `<li><a href="${link(i)}">Capítulo ${i}</a></li>`).join('')}</ol></nav>`)],
    ['libro.css', '.oculto { position: absolute; left: -999em; }'],
    ...ids.map((i): [string, string] => [file(i), cap(i)]),
  ]);
  return { name: 'rarezas.epub', mimeType: 'application/epub+zip', buffer };
}
