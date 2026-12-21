#!/usr/bin/env node
// Prepara dist/ para Cloudflare Pages.
//
// Dos reglas, y las dos vienen de un susto real:
//
//   1. LISTA BLANCA de lo publicable. El repo contiene .env, tests, workers y
//      docs que no deben publicarse. Copiar la raíz entera ya expuso .env una vez.
//
//   2. El origen es el COMMIT, no el disco. Antes se copiaba de `app/` tal cual
//      estuviera, así que un `deploy:pages` con trabajo a medias en el árbol lo
//      mandaba a producción sin que nadie lo pidiera —y con ficheros que ni
//      siquiera estaban en git, imposibles de reproducir después—. Ahora se
//      extrae HEAD con `git archive` y se construye de ahí: lo desplegado es
//      exactamente un commit, y lo que tengas sin commitear no puede colarse.
//
// Para previsualizar trabajo en curso: `npm run build:preview` (--worktree).
import { cp, rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { execFileSync, execSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

// `u/` es el tracker de Umami (ver u/s.js): se sirve desde la raíz del dominio propio
// porque la CSP de la app (`script-src 'self'`) no deja cargarlo de otro origen.
// `404.html` hace que Pages conteste 404 de verdad a las rutas inventadas (sin él servía la portada
// con 200: soft 404 y bucle /es/es/… en español). `robots.txt` y `sitemap.xml`, para buscadores.
const PUBLIC = [
  'index.html',
  '404.html',
  'robots.txt',
  'sitemap.xml',
  'sw.js',
  'app',
  'es',
  'samples',
  'anki',
  'privacy',
  'why',
  'blog',
  'help',
  'assets',
  'u',
  's',
  // Manifiesto «Lee el libro» / «Read the book»: página de una pieza para enseñar y compartir.
  'read-the-book',
  // `@luis/` ya no se publica: desde el 24-nov-2026 los perfiles (también el de Luis) los sirve el
  // Worker de sync desde R2 (ADR-064). La carpeta se queda en el repo como banco de pruebas de
  // assets/perfil/estanteria.js (tests/publish-shelf.spec.ts).
];

// Rutas que NO se despliegan aunque cuelguen de PUBLIC. Siguen en el repo; lo que se
// corta es publicarlas.
//
// `app/_proto` son 1,6 MB de capturas que se subían en cada despliegue sin que nada de
// la app las pidiese. Sus únicos consumidores son páginas sueltas de prototipo
// —`shelf-proto.html` (que en producción ya redirige), `share-demo.html` e
// `infographic-proto.html`—, a las que no enlaza ni la app, ni la web, ni los tests: se
// quedan fuera con ellas, porque publicar la página sin sus imágenes sería peor que no
// publicarla.
// `app/js/package.json` solo existe para que Node (el MCP) cargue los módulos puros de la app como
// módulo sin avisos: la app no lo usa.
const EXCLUIDOS = [
  'app/_proto',
  'app/patterns.html',
  'app/shelf-proto.html',
  'app/share-demo.html',
  'app/infographic-proto.html',
  'app/js/package.json',
  // Portadas del antiguo /@luis/ estático: solo las usan los tests (ver '@luis' arriba).
  'assets/perfil/luis',
];

// Cabeceras de Cloudflare Pages. Sin este fichero, Pages sirve TODO con
// `cache-control: public, max-age=0, must-revalidate`, incluidas las libs versionadas
// por nombre: la primera visita y cualquier ruta sin service worker revalidaban ~90
// recursos. `vendor/` va a un año inmutable porque el nombre lleva la versión
// (pdfjs-5.7.284/) y una versión nueva es una URL nueva. Las fuentes y los iconos
// NO llevan versión en el nombre, así que se quedan en una semana: recorta el tráfico
// repetido sin dejar a nadie clavado con un icono viejo si se cambia.
// Headers de seguridad para todo el sitio (TEC10, hallazgo 2). El CSP de la app va
// por <meta> en index.html, y <meta> NO puede expresar `frame-ancestors`: por eso
// hay una segunda política AQUÍ con solo esa directiva. Dos políticas CSP se suman
// (se aplican las dos), así que esto no relaja la del <meta>.
// HSTS sin `includeSubDomains` a propósito: raiatech.com sirve más apps y no se
// hereda una decisión de un año a los subdominios de todas.
const HEADERS = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Content-Security-Policy: frame-ancestors 'none'
  Strict-Transport-Security: max-age=31536000

/app/vendor/*
  Cache-Control: public, max-age=31536000, immutable

/app/fonts/*
  Cache-Control: public, max-age=604800

/app/icons/*
  Cache-Control: public, max-age=604800
`;

const fromWorktree = process.argv.includes('--worktree');
const forDeploy = process.argv.includes('--deploy');

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

// Un deploy de un commit que no está en el remoto pone en producción código que
// no existe en ningún otro sitio: si el portátil se pierde, no hay forma de
// reconstruir lo que están usando los usuarios.
function assertPushed(head) {
  let remote;
  try {
    remote = git('rev-parse', '--verify', 'origin/main');
  } catch {
    remote = null;
  }
  const pushed =
    remote &&
    (() => {
      try {
        git('merge-base', '--is-ancestor', head, remote);
        return true;
      } catch {
        return false;
      }
    })();
  if (pushed) return;
  if (process.env.DEPLOY_ALLOW_UNPUSHED === '1') {
    console.warn('⚠️  HEAD no está en origin/main. Sigo porque DEPLOY_ALLOW_UNPUSHED=1.');
    return;
  }
  console.error(
    `\n✖ HEAD (${head.slice(0, 7)}) no está en origin/main.\n` +
      '  Desplegar dejaría en producción código que no existe en el remoto.\n' +
      '  Haz push antes, o fuerza con DEPLOY_ALLOW_UNPUSHED=1.\n',
  );
  process.exit(1);
}

// Avisa de lo que se queda FUERA del build, para que nadie despliegue esperando
// ver un cambio que solo existe en su disco.
function warnDirty() {
  const dirty = git('status', '--porcelain', '--', ...PUBLIC);
  if (!dirty) return;
  console.warn('⚠️  Cambios sin commitear que NO entran en el build (se construye desde HEAD):');
  for (const line of dirty.split('\n')) console.warn('     ' + line.trim());
  console.warn('');
}

let src = root;
let stamp = 'worktree';
let tmp = null;

if (fromWorktree) {
  console.warn(
    '⚠️  Build desde el ÁRBOL DE TRABAJO: incluye cambios sin commitear. Solo para previsualizar.\n',
  );
} else {
  const head = git('rev-parse', 'HEAD');
  if (forDeploy) assertPushed(head);
  warnDirty();
  // `git archive` da el contenido EXACTO de HEAD, sin ficheros sin seguimiento.
  tmp = await mkdtemp(join(tmpdir(), 'bookreader-build-'));
  execSync(`git archive --format=tar HEAD | tar -x -C "${tmp}"`, { cwd: root, stdio: 'inherit' });
  src = tmp;
  stamp = head;
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const excluidosAbs = EXCLUIDOS.map((e) => join(src, e));

for (const entry of PUBLIC) {
  await cp(join(src, entry), join(dist, entry), {
    recursive: true,
    filter: (p) =>
      !p.split('/').pop().startsWith('.') &&
      !excluidosAbs.some((x) => p === x || p.startsWith(x + '/')),
  });
}

await writeFile(join(dist, '_headers'), HEADERS);

// Redirecciones: /ayuda/ es como la escribe un hispanohablante (y así lo indexamos
// en enlaces antiguos); el sitio ES vive en /es/ayuda/. Cloudflare Pages lee
// _redirects del dist, así que se genera aquí junto a _headers.
const REDIRECTS = [
  '# Generado por scripts/build-pages.mjs, no editar a mano.',
  '/ayuda      /es/ayuda/  301',
  '/ayuda/*    /es/ayuda/:splat  301',
  // Retirado hasta el 1-ene-2027 (BACKLOG P40). Quitar el fichero no basta: en el dominio propio la
  // caché de Pages lo sigue sirviendo hasta 7 días, y las redirecciones se miran antes que ella.
  '/assets/muestra/time-machine.epub  /samples/  302',
  '',
].join('\n');
await writeFile(join(dist, '_redirects'), REDIRECTS);

// Sello del build: responde "¿qué hay desplegado?" sin tener que adivinarlo
// comparando ficheros contra el repo.
await writeFile(
  join(dist, 'build.json'),
  JSON.stringify({ commit: stamp, builtAt: new Date().toISOString() }, null, 2) + '\n',
);

// El mismo sello DENTRO del código (app/js/build-stamp.js): la app compara el commit con el
// que arrancó contra /build.json y avisa si corre código viejo de caché.
if (stamp) {
  await writeFile(
    join(dist, 'app/js/build-stamp.js'),
    `// Generado por scripts/build-pages.mjs.\nexport const BUILD = '${stamp}';\n`,
  );
}

if (tmp) await rm(tmp, { recursive: true, force: true });

console.log(
  `dist/ listo desde ${fromWorktree ? 'el árbol de trabajo' : stamp.slice(0, 7)} con: ${PUBLIC.join(', ')}`,
);
