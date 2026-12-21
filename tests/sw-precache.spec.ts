import { test, expect } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'path';

// La lista de precache del service worker se mantiene A MANO, y se había
// desincronizado sin que nadie se enterase: tres módulos en uso
// (region-select.js, ai/feynman.js, ui/text.js) llevaban tiempo desplegados sin
// precachear, así que sus funciones no existían sin red en una app cuya premisa
// es funcionar sin red. Nada lo delataba: online todo va bien, y el fallo solo
// aparece en el metro.
//
// Este test es la vigilancia. No corre navegador: compara ficheros.

const root = path.join(__dirname, '..');
const git = (cmd: string) =>
  execSync(cmd, { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(Boolean);

const assets = () => {
  const sw = readFileSync(path.join(root, 'app/sw.js'), 'utf8');
  const list = sw.slice(sw.indexOf('const ASSETS'), sw.indexOf('];', sw.indexOf('const ASSETS')));
  return [...list.matchAll(/'\.\/([^']+)'/g)].map(m => m[1]);
};

// Nivel 2 (TEC14): las librerías, por grupos, que se guardan al primer uso.
const librerias = () => {
  const sw = readFileSync(path.join(root, 'app/sw.js'), 'utf8');
  const list = sw.slice(sw.indexOf('const LIBRERIAS'), sw.indexOf('\n};', sw.indexOf('const LIBRERIAS')));
  return [...new Set([...list.matchAll(/'\.\/([^']+)'/g)].map(m => m[1]))];
};

// Lo que hay en vendor/ y NO se guarda por adelantado, con su motivo.
const SIN_GRUPO = [
  /\/LICENSE/,                    // no se cargan
  /_nowasm_fallback\.js$/,        // pdf.js solo los pide en un navegador sin WebAssembly
  /\/fsrs-browser-/,              // afinar el repaso: se guarda al usarse, y sin él se repasa igual
];

test('todo módulo de la app está en el precache del service worker', () => {
  // Solo los ficheros CON SEGUIMIENTO. Los que no lo tienen son trabajo en curso
  // —y desde el arreglo del build ni siquiera pueden desplegarse, porque dist/
  // sale de HEAD—, así que exigirlos aquí sería ruido. El test salta justo
  // cuando el módulo se commitea, que es el momento en que empieza a importar.
  // app/js/package.json solo existe para Node (el MCP importa módulos puros) y no se publica.
  const modulos = git('git ls-files app/js').filter(f => f.endsWith('.js')).map(f => f.replace(/^app\//, ''));
  const enPrecache = new Set(assets());
  const faltan = modulos.filter(m => !enPrecache.has(m));

  expect(faltan, `Módulos sin precachear (añádelos a ASSETS en app/sw.js y sube CACHE_NAME):\n  ${faltan.join('\n  ')}`)
    .toEqual([]);
});

test('el precache no apunta a ficheros que ya no existen', () => {
  // Una entrada obsoleta ya no rompe el precache entero (se cachea uno a uno),
  // pero sigue siendo un recurso que el usuario se queda sin tener offline.
  const muertos = [...assets(), ...librerias()].filter(a => !existsSync(path.join(root, 'app', a)));
  expect(muertos, `Entradas de ASSETS o LIBRERIAS que no existen en app/:\n  ${muertos.join('\n  ')}`).toEqual([]);
});

test('ninguna librería en el nivel 1: se bajaría en la primera visita de todo el mundo', () => {
  expect(assets().filter(a => a.startsWith('vendor/'))).toEqual([]);
});

test('toda librería de vendor/ está en un grupo del nivel 2', () => {
  const enGrupo = new Set(librerias());
  expect(enGrupo.size).toBeGreaterThan(30);   // el recorte de la lista sigue funcionando
  const faltan = git('git ls-files app/vendor').map(f => f.replace(/^app\//, ''))
    .filter(f => !enGrupo.has(f) && !SIN_GRUPO.some(re => re.test(f)));
  expect(faltan, `Librerías que faltarían sin red (añádelas a su grupo en LIBRERIAS, app/sw.js):\n  ${faltan.join('\n  ')}`).toEqual([]);
});

test('toda librería lleva la versión en la ruta: en la caché permanente, es lo único que la distingue de la vieja', () => {
  expect(librerias().filter(f => !/^vendor\/[a-z-]+-\d+\.\d+\.\d+[./]/.test(f))).toEqual([]);
  // Y el contenido de una ruta no cambia nunca: si git ha visto MODIFICAR un fichero de vendor/,
  // quien ya lo tuviera guardado sigue con el viejo. Se publica con otra versión en el nombre.
  expect(git('git log --diff-filter=M --name-only --format= -- app/vendor')).toEqual([]);
});

test('lo que carga el código son las versiones que guarda el service worker', () => {
  const enGrupo = librerias();
  const usadas = git('git grep -hoE "vendor/[a-z-]+-[0-9]+\\.[0-9]+\\.[0-9]+" -- app/js').filter(u => !u.includes('fsrs-'));
  expect(usadas.length).toBeGreaterThan(5);
  expect([...new Set(usadas)].filter(u => !enGrupo.some(f => f.startsWith(u)))).toEqual([]);
});

test('subir la versión del cache es lo que fuerza la actualización', () => {
  const sw = readFileSync(path.join(root, 'app/sw.js'), 'utf8');
  // Si CACHE_NAME no cambia, `activate` no purga el cache viejo y los clientes ya
  // instalados siguen sirviendo la versión anterior: un deploy que no llega.
  expect(sw).toMatch(/const CACHE_NAME = 'bookreader-v\d+';/);
});
