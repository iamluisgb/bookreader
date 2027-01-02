import { LENGUA, T } from './textos.js?v=20270104a';
import * as E from './capas-escena.js?v=20270104a';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const quieto = document.documentElement.classList.contains('quieto');
const lim = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const suave = (x) => { x = lim(x); return x * x * (3 - 2 * x); };
const mide = (n, d) => { try { window.umami?.track(n, d); } catch { /* sin analítica */ } };
const azar = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const parametros = new URLSearchParams(location.search);
if (parametros.has('reto')) $('#reto').hidden = false;

/* ---- Lámina a tinta de la página izquierda: una neurona (Cajal) o un desván vacío (Holmes) ---- */
// Cada trazo es [x1, y1, x2, y2, grosor]; se van dibujando en orden.
function neurona(r, lista) {
  const rama = (x, y, a, l, w, n) => {
    const pasos = Math.max(5, Math.round(l / 9)); let px = x, py = y;
    for (let i = 0; i < pasos; i++) {
      a += (r() - 0.5) * 0.2; a += (-Math.PI / 2 - a) * 0.012; const nx = px + Math.cos(a) * l / pasos, ny = py + Math.sin(a) * l / pasos, ww = w * (1 - 0.32 * i / pasos);
      lista.push([px, py, nx, ny, ww]);
      if (n < 5 && r() < 0.8) { const s = r() < 0.5 ? 1 : -1, b = a + s * (1 + r() * 0.5), e = 2.5 + r() * 3; lista.push([nx, ny, nx + Math.cos(b) * e, ny + Math.sin(b) * e, 0.7]); }
      px = nx; py = ny;
    }
    if (n === 0 || w < 0.7) return;
    const k = r() < 0.16 ? 3 : 2; for (let i = 0; i < k; i++) rama(px, py, a + (i - (k - 1) / 2) * (0.62 + r() * 0.34) + (r() - 0.5) * 0.14, l * (0.76 + r() * 0.16), w * 0.72, n - 1);
  };
  rama(400, 800, -Math.PI / 2 - 0.05, 92, 15, 1); rama(388, 720, -2.05, 118, 9.5, 6); rama(410, 716, -1.06, 122, 9.5, 6); rama(398, 712, -1.58, 104, 8, 5);
  let ax = 400, ay = 850, aa = Math.PI / 2; for (let i = 0; i < 30; i++) { aa += (r() - 0.5) * 0.22; const nx = ax + Math.cos(aa) * 7, ny = ay + Math.sin(aa) * 7; lista.push([ax, ay, nx, ny, 2.4]); if (i === 12 || i === 21) { let bx = nx, by = ny, ba = aa + (i === 12 ? 1.1 : -1.2); for (let j = 0; j < 22; j++) { ba += (r() - 0.5) * 0.34; const qx = bx + Math.cos(ba) * 7, qy = by + Math.sin(ba) * 7; lista.push([bx, by, qx, qy, 1.2]); bx = qx; by = qy; } } ax = nx; ay = ny; }
}
function desvan(r, lista) {
  // Tejado a dos aguas en perspectiva: el triángulo de delante, encogido hacia el punto de fuga.
  const F = [400, 610], A = [400, 90], I = [36, 800], D = [764, 800], en = (p, k) => [F[0] + (p[0] - F[0]) * k, F[1] + (p[1] - F[1]) * k], mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], FIN = 0.36;
  const linea = (p, q, w, tiembla = 1.5) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(2, Math.round(l / 16)); let a = p;
    for (let i = 1; i <= n; i++) { const b = mix(p, q, i / n); if (i < n) { b[0] += (r() - 0.5) * tiembla; b[1] += (r() - 0.5) * tiembla; } lista.push([a[0], a[1], b[0], b[1], w * (0.8 + r() * 0.4)]); a = b; }
  };
  const poli = (ps, w) => ps.forEach((p, i) => linea(p, ps[(i + 1) % ps.length], w));
  // Rayado entre dos bordes: `d` líneas, cada una cortada un poco al azar.
  const raya = (a, b, c, d, n, w) => { for (let i = 0; i < n; i++) { const t = (i + r() * 0.6) / n, p = mix(a, b, t), q = mix(c, d, t), x = r() * 0.12, y = 1 - r() * 0.3; linea(mix(p, q, x), mix(p, q, y), w, 1); } };
  const suelo = (x, k) => en(mix(I, D, x), k);
  for (const k of [1, 0.965]) { linea(en(I, k), en(A, k), 4); linea(en(A, k), en(D, k), 4); }
  linea(I, D, 4); linea(en(A, 1), en(A, FIN), 3);
  poli([en(I, FIN), en(A, FIN), en(D, FIN)], 3);
  linea(I, en(I, FIN), 3); linea(D, en(D, FIN), 3);
  // vigas
  for (const k of [0.78, 0.62, 0.5, 0.42]) for (const e of [k, k * 0.965]) { linea(en(I, e), en(A, e), 2.2); linea(en(A, e), en(D, e), 2.2); }
  for (const k of [0.78, 0.5]) { linea(en(mix(A, I, 0.36), k), en(mix(A, D, 0.36), k), 2.6); linea(en(mix(A, I, 0.4), k), en(mix(A, D, 0.4), k), 2.6); }
  // tablas del tejado y del suelo
  for (let i = 1; i < 9; i++) { linea(en(mix(A, I, i / 9), 0.965), en(mix(A, I, i / 9), FIN), 0.9); linea(en(mix(A, D, i / 9), 0.965), en(mix(A, D, i / 9), FIN), 0.9); }
  for (let i = 1; i < 11; i++) linea(suelo(i / 11, 1), suelo(i / 11, FIN), 1.1);
  // sombra en la vertiente derecha
  raya(en(A, 0.96), en(A, FIN), en(D, 0.96), en(D, FIN), 60, 0.8);
  // ventana redonda al fondo y su luz en el suelo
  const v = en([400, 470], FIN), R = 30; v[1] = 556; for (const q of [R, R - 5]) for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, b = (i + 1) / 26 * Math.PI * 2; lista.push([v[0] + Math.cos(a) * q, v[1] + Math.sin(a) * q, v[0] + Math.cos(b) * q, v[1] + Math.sin(b) * q, 2.2]); }
  linea([v[0] - R + 5, v[1]], [v[0] + R - 5, v[1]], 1.8); linea([v[0], v[1] - R + 5], [v[0], v[1] + R - 5], 1.8);
  // un baúl solo, a la izquierda
  const b = [[150, 742], [292, 742], [318, 716], [184, 716]], alto = 74, sube = (p, h = alto) => [p[0], p[1] - h];
  linea(b[0], b[1], 3); linea(b[1], b[2], 3); for (const p of [b[0], b[1], b[2]]) linea(p, sube(p), 3); poli(b.map((p) => sube(p)), 3);
  linea(sube(b[0], 50), sube(b[1], 50), 2.2); linea(sube(b[1], 50), sube(b[2], 50), 2.2); for (const x of [0.2, 0.8]) for (const e of [0, 0.05]) linea(mix(b[0], b[1], x + e), sube(mix(b[0], b[1], x + e)), 1.6);
  poli([[212, 684], [230, 684], [230, 704], [212, 704]], 2.2); raya(b[1], sube(b[1]), b[2], sube(b[2]), 16, 1); raya([160, 750], [330, 726], [215, 762], [392, 734], 20, 0.9);
}
(function lamina() {
  const c = $('#lamina'), g = c.getContext('2d'), lista = [], esNeurona = LENGUA === 'es'; (esNeurona ? neurona : desvan)(azar(1906), lista);
  g.strokeStyle = g.fillStyle = '#1c2422'; g.lineCap = 'round';
  if (esNeurona) { g.beginPath(); g.moveTo(388, 760); g.bezierCurveTo(362, 800, 362, 850, 398, 868); g.bezierCurveTo(438, 852, 438, 802, 412, 760); g.fill(); }
  const trazo = (a, b) => { for (let i = a; i < b; i++) { const s = lista[i]; if (!s) return; g.lineWidth = s[4]; g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); g.stroke(); } };
  if (quieto) return trazo(0, lista.length);
  let i = 0; const t0 = performance.now() + 900; const crece = (t) => { const m = Math.floor(lista.length * suave((t - t0) / 3400)); trazo(i, m); i = Math.max(i, m); if (i < lista.length) requestAnimationFrame(crece); }; requestAnimationFrame(crece);
})();

/* ---- Tocar una frase ---- */
const papel = $('#papelito'), frases = $$('.frase'), caida = $('#caida'), izq = $('.pagina.izq'), pantalla = matchMedia('(max-width: 1080px)');
// La nota cae en fotogramas renderizados. Como la neurona va dibujada por encima de la foto, se le abre un
// hueco con la silueta de la nota en cada fotograma.
const nota = { N: 6, f: 0, meta: 0, fotos: [], huecos: [], corre: false, previo: 0 };
const cargaNota = async () => {
  const v = pantalla.matches ? 'movil' : 'ancha'; if (nota.v === v) return nota.lista; nota.v = v; const base = new URL('libro/', import.meta.url).href;
  return nota.lista = (async () => {
    const fotos = Array.from({ length: nota.N }, (_, i) => { const m = new Image(); m.src = `${base}${v}-0${i + 1}.webp`; return m; });
    if (v === 'ancha' && !nota.huecos.length) nota.huecos = await fetch(`${base}huecos.json`).then((x) => x.json()).catch(() => []);
    await Promise.all(fotos.map((m) => m.decode().catch(() => {}))); if (nota.v !== v) return; nota.fotos = fotos; caida.width = fotos[nota.N - 1].naturalWidth || 1; caida.height = fotos[nota.N - 1].naturalHeight || 1; pintaNota();
  })();
};
function pintaNota() {
  const g = caida.getContext('2d'), n = Math.ceil(nota.f), m = nota.fotos[n - 1], h = nota.huecos[n - 1]; g.clearRect(0, 0, caida.width, caida.height);
  if (m?.naturalWidth) { g.globalAlpha = n === 1 ? nota.f : 1; g.drawImage(m, 0, 0, caida.width, caida.height); }
  izq.style.clipPath = n && h ? `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${[...h, h[0]].map((q) => `${q[0]}% ${q[1]}%`).join(', ')}, 0 0)` : '';
}
function mueveNota(t) {
  const d = Math.min(50, t - nota.previo) / 1000; nota.previo = t; nota.f = nota.meta > nota.f ? Math.min(nota.meta, nota.f + d * 15) : Math.max(nota.meta, nota.f - d * 22); pintaNota();
  if (nota.f !== nota.meta) requestAnimationFrame(mueveNota); else { nota.corre = false; if (nota.meta) papel.classList.add('posado'); else papel.hidden = true; }
}
const llevaNota = (m) => { nota.meta = m; if (quieto) nota.f = m; if (!nota.corre) { nota.corre = true; nota.previo = performance.now(); if (quieto) mueveNota(nota.previo); else requestAnimationFrame(mueveNota); } };
const abierta = () => frases.find((x) => x.getAttribute('aria-expanded') === 'true');
const cierra = () => { frases.forEach((f) => f.setAttribute('aria-expanded', 'false')); papel.classList.remove('posado'); llevaNota(0); };
frases.forEach((f) => f.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f.click(); } }));
frases.forEach((f) => f.addEventListener('click', async () => {
  if (f === abierta()) return cierra();
  frases.forEach((x) => x.setAttribute('aria-expanded', String(x === f))); papel.classList.remove('posado'); papel.hidden = false; $('#respuesta').textContent = T.explica[f.dataset.r]; $('#pista').style.visibility = 'hidden'; mide('Hero phrase', { n: f.dataset.r });
  await cargaNota(); if (f !== abierta()) return; llevaNota(nota.N);
  if (papel.getBoundingClientRect().bottom > innerHeight - 12) scrollBy({ top: papel.getBoundingClientRect().bottom - innerHeight + 24, behavior: quieto ? 'auto' : 'smooth' });
}));
$('.cerrar').addEventListener('click', () => { const f = abierta(); cierra(); f?.focus({ preventScroll: true }); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && abierta()) cierra(); });
addEventListener('load', () => setTimeout(cargaNota, 1200)); pantalla.addEventListener('change', () => { if (nota.v) cargaNota(); });

/* ---- El párrafo que se deshace ---- */
const PARRAFO = $('#parrafo').textContent.replace('[…] ', '').replace(/\s+/g, ' ').trim();
const nube = $('#nube'), r = azar(1885), clave = PARRAFO.indexOf(T.queda), finClave = clave + T.queda.length;
let pos = 0; const palabras = PARRAFO.split(' ').map((w) => {
  const s = document.createElement('span'); s.textContent = w; const queda = pos >= clave && pos < finClave; if (queda) s.className = 'queda'; pos += w.length + 1; nube.append(s, ' ');
  return { s, u: queda ? 0.8 + r() * 0.06 : 0.1 + r() * 0.58, x: (r() - 0.5) * 420, y: (r() - 0.62) * 190, z: 160 + r() * 560, g: (r() - 0.5) * 130, h: (r() - 0.5) * 160 };
});

/* ---- Escenas ligadas al scroll ---- */
const barra = $('#barra'), escenas = Object.fromEntries($$('[data-escena]').map((e) => [e.dataset.escena, e]));
const pasos = $$('.paso'), t1 = $('.t1'), t2 = $('.t2'), o1 = $('.o1'), o2 = $('.o2');
let torre = null, libre = false; // libre: el modo de explorar de la torre
const estado = (el, ya, fue) => { el.classList.toggle('ya', ya); if (fue !== undefined) el.classList.toggle('fue', fue); };

/* ---- Las capas: avanzan solas, sin mirar el scroll ---- */
// Rotulador, nota, hilos y tarjeta son piezas sueltas que se mueven con transform por el mismo camino y con la
// misma cámara que el render (capas-escena.js). Nada de fotogramas: ni tirones ni dos posiciones a la vez.
(function capas() {
  const zona = $('.capas'), toma = $('#toma'), boton = $('.pausa', zona), base = new URL(T.capas, import.meta.url).href;
  // [segundo, p]: donde se repite p, la escena está quieta y se lee.
  const GUION = [[0, 0], [0.2, 0], [2.3, 6], [3.4, 11], [5, 11], [6.7, 20], [10, 20], [11.8, 29], [12.8, 29], [13.9, 35], [16, 35]].map(([s, f]) => [s, f / 35]);
  const FIN = GUION[GUION.length - 1][0], PASO2 = 5, PASO3 = 10, SALIDA = 0.75;
  const INICIOS = [0, PASO2, PASO3], DURA = [PASO2, PASO3 - PASO2, FIN - PASO3]; // los tramos de la barra
  let tramos = [];
  let t = 0, corre = 0, previo = 0, visto = '', ancho = 0, listas = false, aLaVista = false, pausada = false;
  const momento = (s) => { const i = GUION.findIndex((q) => q[0] > s); if (i < 0) return 1; const [t0, a] = GUION[i - 1], [t1, b] = GUION[i]; return a + (b - a) * suave((s - t0) / (t1 - t0)); };

  const nueva = (clase, w, h, padre = capa) => { const e = document.createElement('div'); e.className = clase; e.style.width = `${w}px`; e.style.height = `${h}px`; padre.append(e); return e; };
  const imagenes = [], foto = (nombre, padre) => { const m = document.createElement('img'); m.alt = ''; imagenes.push([m, `${base}${nombre}.webp`]); padre.append(m); return m; };
  const capa = document.createElement('div'); capa.className = 'capa'; // lo que se mueve; al acabar el ciclo sale por la derecha
  foto('hoja', toma).className = 'hoja';
  const m = E.marca(LENGUA), R = E.ROTULADOR[LENGUA], mide2 = ([a, b]) => [a * E.PXCM, b * E.PXCM];
  const marca = nueva('pieza', m.w, m.h, toma), borra = nueva('borra', m.w, m.h, marca), ventana = nueva('ventana', m.w, m.h, borra), tinta = foto('marca', ventana);
  toma.append(capa);
  const sNota = nueva('pieza sombra', ...mide2(E.NOTA)), sCarta = nueva('pieza sombra redonda', ...mide2(E.CARTA)), sRot = nueva('pieza sombra raya', 100, 1);
  const hilos = [0, 1].map(() => nueva('pieza hilo', 100, 1));
  const nota = nueva('pieza', E.NOTA[0] * E.PXCM, (E.NOTA[1] - 0.22) * E.PXCM); foto('nota', nota);
  const rot = nueva('pieza', R.w, R.h); foto('rotulador', rot);
  const [cara, dorso] = ['cara', 'dorso'].map((n) => { const e = nueva('pieza redonda', ...mide2(E.CARTA)); foto(n, e); nueva('luz', ...mide2(E.CARTA), e); return e; });

  const pon = (e, transform, ve) => { e.style.opacity = ve; if (ve) e.style.transform = transform; };
  const plana = (e, plano, ve) => pon(e, ve ? E.matriz(E.homografia(plano, ancho)) : '', ve);
  // Una barra de 100×1 tendida entre dos puntos de la foto.
  const tiende = (e, a, b, grueso, ve) => pon(e, `translate(${a[0]}px,${a[1]}px) rotate(${Math.atan2(b[1] - a[1], b[0] - a[0])}rad) scale(${Math.hypot(b[0] - a[0], b[1] - a[1]) / 100},${grueso}) translateY(-.5px)`, ve);
  // Cuanto más alto, menos sombra: así crece al acercarse en vez de aparecer de golpe.
  const sombreado = (alto) => 0.16 * lim((12.5 - alto) / 6);
  const dibuja = (p) => {
    const entra = quieto ? 0 : 1 - suave(t / 0.7); // al empezar, el rotulador viene de fuera
    const clave = `${p}:${ancho}:${entra}`; if (clave === visto || !ancho) return; visto = clave;
    const q = E.pose(p, LENGUA), k = ancho / E.ANCHO, pj = (P) => E.proyecta(P, ancho);
    plana(marca, m, q.tinta ? 1 : 0); ventana.style.transform = `translateX(${(q.tinta - 1) * m.w}px)`; tinta.style.transform = `translateX(${(1 - q.tinta) * m.w}px)`;
    plana(nota, q.nota, q.nota.ve); plana(sNota, E.sombra(q.nota), q.nota.ve * sombreado(q.nota.alto));
    const c = q.carta; plana(cara, c.cara, c.delante ? c.ve : 0); plana(dorso, c.dorso, c.delante ? 0 : c.ve); plana(sCarta, E.sombra(c.sombraDe), c.ve * sombreado(c.alto));
    const sombrea = String(lim((E.pose(c.delante ? 0.83 : 1, LENGUA).carta.luz - c.luz) * 0.5, 0, 0.3)); $('.luz', cara).style.opacity = $('.luz', dorso).style.opacity = sombrea;
    q.hilos.forEach((h, i) => tiende(hilos[i], pj(h.a), pj(h.b), ancho * 0.003, h.ve));
    const { tip, fin, ve } = q.rot, a = E.proyecta(tip, E.ANCHO), b = E.proyecta(fin, E.ANCHO), [x0, y0] = R.punta, [x1, y1] = R.fin;
    pon(rot, `translateX(${entra * ancho * 0.12}px) scale(${k}) translate(${a[0]}px,${a[1]}px) rotate(${Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(y1 - y0, x1 - x0)}rad) scale(${Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.hypot(x1 - x0, y1 - y0)}) translate(${R.x - x0}px,${R.y - y0}px)`, ve);
    tiende(sRot, pj(E.alSuelo(tip)), pj(E.alSuelo(fin)), ancho * 0.024, ve * 0.16);
  };
  const pinta = () => {
    const n = t < PASO2 ? 0 : t < PASO3 ? 1 : 2; pasos.forEach((e, i) => estado(e, i === n, i < n));
    tramos.forEach(([b, lleno], i) => {
      lleno.style.transform = `scaleX(${lim((t - INICIOS[i]) / DURA[i])})`;
      if (i === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    // Al acabar, las piezas salen por la derecha y la marca se borra: queda la hoja, que es como empieza.
    const sale = suave((t - (FIN - SALIDA)) / SALIDA); capa.style.transform = `translateX(${sale * ancho * 0.55}px)`; borra.style.opacity = String(1 - sale); dibuja(momento(t));
  };
  const tic = (ahora) => {
    const d = lim(ahora - previo, 0, 50) / 1000; previo = ahora; // el primer fotograma puede venir fechado antes del arranque
    if (listas) { t = t + d >= FIN ? 0 : t + d; pinta(); }
    corre = requestAnimationFrame(tic);
  };
  const revisa = () => {
    const va = aLaVista && !pausada && !document.hidden && !quieto;
    if (va && !corre) { previo = performance.now(); corre = requestAnimationFrame(tic); } else if (!va && corre) { cancelAnimationFrame(corre); corre = 0; }
  };
  const repinta = () => { visto = ''; if (!listas) return; if (quieto) dibuja(1); else pinta(); };
  new ResizeObserver(([e]) => { ancho = e.contentRect.width; repinta(); }).observe(toma);
  new IntersectionObserver(async ([e], o) => {
    if (!e.isIntersecting) return; o.disconnect();
    await Promise.all(imagenes.map(([m, src]) => { m.src = src; return m.decode().catch(() => {}); })); listas = true; toma.classList.add('listas'); repinta();
  }, { rootMargin: '0px 0px -1px 0px' }).observe(zona); // cuando asoma: pesan poco y llegan antes de que arranque
  if (quieto) return;
  pasos.forEach((e, i) => estado(e, i === 0, false));
  boton.hidden = false;
  // La barra de avance: un tramo por paso, tan ancho como lo que dura. Tocarlo lleva a su principio.
  const avance = document.createElement('div'); avance.className = 'avance';
  tramos = pasos.map((paso, i) => {
    const b = document.createElement('button'), lleno = document.createElement('i'), riel = document.createElement('span');
    b.type = 'button'; b.style.flexGrow = String(DURA[i]); b.setAttribute('aria-label', [...paso.children].map((e) => e.textContent).join(' '));
    riel.append(lleno); b.append(riel); avance.append(b);
    b.addEventListener('click', () => { t = INICIOS[i]; if (listas) pinta(); else pasos.forEach((e, n) => estado(e, n === i, n < i)); });
    return [b, lleno];
  });
  boton.after(avance);
  boton.addEventListener('click', () => {
    pausada = !pausada; boton.textContent = pausada ? T.reanudar : T.pausar; boton.setAttribute('aria-label', pausada ? T.reanudarAnim : T.pausarAnim); revisa();
  });
  // Arranca con la sección ya asomada de verdad y se para cuando no queda nada a la vista (tocar el borde es proporción 0).
  new IntersectionObserver((es) => { const e = es[es.length - 1]; if (!e.intersectionRatio) aLaVista = false; else if (e.intersectionRatio >= 0.35) aLaVista = true; revisa(); }, { threshold: [0, 0.35] }).observe(zona);
  document.addEventListener('visibilitychange', revisa);
})();
const PINTA = {
  torre(p) { torre?.progreso(p); if (libre && (p <= 0 || p >= 1)) explora(false); if (!panel.hidden) { if (performance.now() - hallo.t < 1200) hallo.p = p; else if (Math.abs(p - hallo.p) > 0.1) cierraBusca(); } estado(t1, p > 0.01 && p < 0.25); estado(t2, p > 0.6); },
  olvido(p) {
    estado(o1, p > 0.06 && p < 0.96); estado(o2, p > (innerWidth <= 1080 ? 0.7 : 0.4) && p < 0.96);
    for (const q of palabras) { const t = lim((p - q.u) / 0.2), e = t * t; q.s.style.opacity = 1 - t; q.s.style.transform = t ? `translate3d(${q.x * e}px,${q.y * e}px,${q.z * e}px) rotate(${q.g * e}deg) rotateY(${q.h * e}deg)` : ''; }
  },
};
let pide = false, antes = 0;
function pinta() {
  pide = false; const H = innerHeight, y = scrollY;
  for (const k in escenas) { const b = escenas[k].getBoundingClientRect(); if (b.bottom < -H * 0.3 || b.top > H * 1.3) { if (k === 'torre') { torre?.activa(false); explora(false); } continue; } if (k === 'torre') torre?.activa(b.bottom > 1 && b.top < H - 1); if (!quieto) PINTA[k](lim(-b.top / Math.max(1, b.height - H))); }
  const cx = (el) => { const b = el.getBoundingClientRect(); return b.top <= 40 && b.bottom > 40; };
  barra.classList.toggle('noche', cx(escenas.torre) || cx(escenas.olvido) || cx($('.examen')) || cx($('.plus')));
  if (Math.abs(y - antes) > 6) { barra.classList.toggle('esconde', y > antes && y > 120); antes = y; }
}
const pideP = () => { if (!pide) { pide = true; requestAnimationFrame(pinta); } };
addEventListener('scroll', pideP, { passive: true }); addEventListener('resize', pideP); pinta();

/* ---- La torre se prepara cuando falta poco para llegar ---- */
const APP = $('.boton-verde').getAttribute('href').split('?')[0], ficha = $('#ficha'), abre = (l) => `${APP}?sample=${encodeURIComponent(l.id)}&t=${encodeURIComponent(l.t)}`;
const biblio = (() => {
  const base = new URL('../../muestra/', import.meta.url).href, b = { libros: [] }, bloques = []; let cerca = null, indice = null;
  const baja = (f) => fetch(base + f).then((x) => { if (!x.ok) throw new Error(x.status); return x.text(); });
  // Primero los títulos de los estantes de cerca; el resto va en bloques, según dónde se mire, y entero al buscar.
  b.cerca = () => (cerca ||= Promise.all([import('./buscador.js?v=20270104a'), baja(`${T.torre}-cerca.txt`)]).then(([m, t]) => { const x = m.crearBuscador(b.libros, LENGUA); x.carga(t, LENGUA); b.buscar = x.buscar; b.carga = x.carga; torre?.refresca(); }).catch((e) => { cerca = null; throw e; }));
  const datos = () => (indice ||= baja(`${T.torre}.json`).then(JSON.parse).catch((e) => { indice = null; throw e; }));
  const bloque = (d, k) => (bloques[k] ||= Promise.all([b.cerca(), baja(`${T.torre}-resto-${k}.txt`)]).then(([, t]) => { b.carga(t, 'en', d.cerca + k * d.bloque); torre?.refresca(); }).catch((e) => { bloques[k] = null; throw e; }));
  // Los bloques que cubren los sitios [i, j) de la torre; un sitio más allá del total es una copia.
  b.tramo = (i, j, total) => datos().then((d) => {
    const piden = new Set();
    for (let k = i; k < j; k += 200) piden.add(k % total);
    piden.add((j - 1) % total);
    return Promise.all([b.cerca(), ...[...piden].filter((o) => o >= d.cerca).map((o) => bloque(d, Math.floor((o - d.cerca) / d.bloque)))]);
  }).catch(() => {});
  b.todo = () => datos().then((d) => Promise.all([b.cerca(), ...Array.from({ length: Math.ceil((d.total - d.cerca) / d.bloque) }, (_, k) => bloque(d, k))]));
  return b;
})();
const panel = $('#hallados'), lista = $('#lista'), hTit = $('#hTit'), num = new Intl.NumberFormat(T.numeros, { useGrouping: 'always' });
const muestraFicha = (l, dedo, id) => {
  $$('.elegida', lista).forEach((x) => x.classList.remove('elegida')); const fila = l && !panel.hidden && $(`[data-i="${id}"]`, lista);
  ficha.hidden = !l || !!fila; if (l) { $('.ficha-t').textContent = l.t; $('.ficha-a').textContent = l.a; $('a', ficha).href = abre(l); }
  if (!fila) return;
  fila.classList.add('elegida'); if (!panel.matches(':hover')) lista.scrollTo({ top: fila.offsetTop - lista.clientHeight / 3, behavior: quieto ? 'auto' : 'smooth' });
};

/* ---- Recorrer la torre: la pista, el título bajo el puntero y el modo de explorar del móvil ---- */
const lienzo = $('#torre'), pie = $('.torre-pie'), dedo = matchMedia('(any-pointer: coarse)').matches;
const rotulo = document.createElement('p'), pista = document.createElement('p'), salir = document.createElement('button'); let relojP;
rotulo.className = 'rotulo'; rotulo.hidden = true; rotulo.setAttribute('aria-hidden', 'true'); pista.className = 'torre-pista'; pista.hidden = true;
salir.type = 'button'; salir.className = 'boton boton-claro explorar'; salir.hidden = true;
/* La barra de altura: dónde se está en la torre y cómo ir a cualquier balda. Con el dedo, solo al explorar. */
const movil = matchMedia('(pointer: coarse)').matches, barraT = document.createElement('div'), valor = document.createElement('span');
barraT.className = 'altura'; barraT.tabIndex = 0; barraT.hidden = true; valor.className = 'altura-valor'; valor.setAttribute('aria-hidden', 'true');
let balda = 0, baldas = 1, asiendo = false;
const pintaAltura = (r) => {
  balda = r; const texto = T.balda(num.format(r + 1), num.format(baldas));
  barraT.style.setProperty('--v', baldas > 1 ? r / (baldas - 1) : 0); valor.textContent = texto;
  barraT.setAttribute('aria-valuenow', String(r + 1)); barraT.setAttribute('aria-valuetext', texto);
};
const sube = (r) => { r = Math.round(lim(r, 0, baldas - 1)); sinPista(); pintaAltura(r); torre.altura(r); };
const alturaEn = (y) => { const b = barraT.getBoundingClientRect(); sube((1 - (y - b.top) / b.height) * (baldas - 1)); };
barraT.addEventListener('pointerdown', (e) => { if (e.button > 0) return; e.preventDefault(); asiendo = true; barraT.setPointerCapture?.(e.pointerId); barraT.focus({ preventScroll: true }); alturaEn(e.clientY); });
barraT.addEventListener('pointermove', (e) => { if (!asiendo) return; alturaEn(e.clientY); if (e.pointerType !== 'touch') alArrastre(); });
for (const t of ['pointerup', 'pointercancel']) barraT.addEventListener(t, () => { asiendo = false; });
barraT.addEventListener('keydown', (e) => {
  const r = { ArrowUp: balda + 1, ArrowRight: balda + 1, ArrowDown: balda - 1, ArrowLeft: balda - 1, PageUp: balda + 10, PageDown: balda - 10, Home: 0, End: baldas - 1 }[e.key];
  if (r === undefined || e.altKey || e.ctrlKey || e.metaKey) return; e.preventDefault(); sube(r);
});
// Mientras se arrastra con el ratón, el titular y el degradado se apartan; vuelven al parar.
let relojA; const alArrastre = () => { escenas.torre.classList.add('arrastrando'); clearTimeout(relojA); relojA = setTimeout(() => escenas.torre.classList.remove('arrastrando'), 900); };
const alSobre = (l, x, y) => {
  rotulo.hidden = !l; if (!l) return; rotulo.textContent = l.t;
  const b = lienzo.getBoundingClientRect(); rotulo.style.left = `${lim(x - b.left, 130, b.width - 130)}px`; rotulo.style.top = `${y - b.top}px`;
};
const sinPista = () => { pista.hidden = true; clearTimeout(relojP); };
function explora(v) {
  if (v === libre || !torre) return; libre = v; sinPista(); torre.explora(v); escenas.torre.classList.toggle('explorando', v);
  salir.textContent = v ? T.salir : T.explorar; salir.setAttribute('aria-pressed', String(v)); barraT.hidden = movil && !v;
}
function prepara() {
  baldas = torre.anillos; barraT.setAttribute('role', 'slider'); barraT.setAttribute('aria-orientation', 'vertical'); barraT.setAttribute('aria-label', T.altura);
  barraT.setAttribute('aria-valuemin', '1'); barraT.setAttribute('aria-valuemax', String(baldas)); barraT.append(valor); lienzo.after(barraT); barraT.hidden = movil; pintaAltura(torre.vista().balda);
  ficha.setAttribute('aria-live', 'polite');
  lienzo.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !ficha.hidden) { e.preventDefault(); $('a', ficha).click(); } });
  lienzo.tabIndex = 0; lienzo.setAttribute('role', 'application'); lienzo.setAttribute('aria-label', T.torreAria);
  $('.torre .fijo').append(rotulo); salir.textContent = T.explorar; salir.setAttribute('aria-pressed', 'false'); salir.hidden = !dedo;
  pista.textContent = dedo ? T.pistaDedo : T.pistaRaton; pie.prepend(pista, salir);
  salir.addEventListener('click', () => { if (!libre) { const a = avance(); if (a < 0 || a > 1) escenas.torre.scrollIntoView({ block: a < 0 ? 'start' : 'end', behavior: 'instant' }); pinta(); } explora(!libre); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && libre) explora(false); });
  new IntersectionObserver(([e], o) => { if (e.intersectionRatio < 0.9) return; o.disconnect(); pista.hidden = false; relojP = setTimeout(sinPista, 7000); }, { threshold: 0.9 }).observe($('.torre .fijo'));
}
new IntersectionObserver(async ([e], o) => {
  if (!e.isIntersecting) return; o.disconnect(); biblio.cerca().catch(() => {});
  try {
    const { crearTorre } = await import('./torre.js?v=20270104a'); await document.fonts?.load('600 30px "Source Serif 4"').catch(() => {});
    torre = await crearTorre($('#torre'), { datos: new URL(`../../muestra/${T.torre}.json`, import.meta.url).href, biblio, alElegir: muestraFicha, alSobre, alMoverse: sinPista, alArrastre, alAltura: pintaAltura, quieto });
    if (!torre) throw new Error('sin WebGL2'); window.__torre = torre; prepara(); if (quieto) torre.progreso(0.7); pinta(); biblio.cerca().then(() => torre.refresca()).catch(() => {}); if (hallo.r.length) { torre.marca(hallo.r.slice(0, 3000)); llevaA(hallo.r[0]); }
  } catch (err) { console.warn('torre:', err); document.documentElement.classList.add('sin-gl'); }
}, { rootMargin: '150% 0px' }).observe(escenas.torre);

/* ---- Buscar: la lista enseña todos los resultados y el estante, los que se están mirando ---- */
const q = $('#q'), msg = $('#buscaMsg'), hallo = { r: [], filtro: '', dePartida: [], n: 0, p: 0 }; let turno = 0;
const crea = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
// La cámara va al sitio de verdad de la obra, en el hueco que deja la lista.
function llevaA(i) {
  if (!torre || i === undefined) return; const W = innerWidth, chico = W <= 1080, b = panel.getBoundingClientRect(), a = escenas.torre.firstElementChild.getBoundingClientRect();
  if (!quieto) torre.progreso(lim(avance())); // la página acaba de moverse: que no tome eso por un scroll del lector
  torre.ve(i, chico ? { abajo: (a.bottom - b.top) / a.height, arriba: 70 / a.height } : { izq: (b.right + 20) / W, arriba: 60 / a.height, abajo: 0.04 });
}
function masFilas() {
  const f = document.createDocumentFragment();
  for (const i of hallo.r.slice(hallo.n, hallo.n + 40)) {
    const l = biblio.libros[i], li = crea('li'), t = crea('div', 'h-t', l.t), a = crea('div', 'h-a'), v = crea('a', 'h-leer', T.leer); li.dataset.i = i;
    a.append(crea('span', '', l.a), crea('span', 'h-g', T.idioma(l.g))); if (/^[a-z-]{2,3}$/.test(l.g)) t.lang = l.g; v.href = abre(l); v.setAttribute('aria-label', T.leerLibro(l.t)); v.dataset.umamiEvent = 'Free library read'; li.append(t, a, v); f.append(li);
  }
  hallo.n += 40; lista.append(f);
}
function pintaHallo() {
  hallo.r = hallo.filtro ? hallo.dePartida.filter((i) => biblio.libros[i].g === hallo.filtro) : hallo.dePartida;
  $$('#hIdiomas button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.g === hallo.filtro)));
  lista.textContent = ''; hallo.n = 0; masFilas(); lista.scrollTop = 0; torre?.marca(hallo.r.slice(0, 3000)); llevaA(hallo.r[0]);
}
function cierraBusca(limpia = true) { if (limpia) q.value = ''; turno++; hallo.r = hallo.dePartida = []; panel.hidden = true; msg.textContent = ''; escenas.torre.classList.remove('buscando'); torre?.cierra(); }
async function busca() {
  const v = q.value.trim(), yo = ++turno; if (v.length < 2) return cierraBusca(false);
  if (panel.hidden) msg.textContent = T.buscando;
  try { await biblio.todo(); } catch { if (yo === turno) msg.textContent = T.sinLista; return; }
  if (yo !== turno) return; const x = biblio.buscar(v); msg.textContent = '';
  // La escena tiene que llenar la pantalla: si se busca con ella a medias, se encaja.
  const a0 = avance(); if (a0 < 0 || a0 > 1) escenas.torre.scrollIntoView({ block: a0 < 0 ? 'start' : 'end', behavior: 'instant' });
  explora(false); sinPista(); ficha.hidden = true; escenas.torre.classList.add('buscando'); panel.hidden = false; panel.classList.toggle('vacio', !x.r.length); hallo.dePartida = x.r; hallo.filtro = ''; hallo.p = avance(); hallo.t = performance.now(); // la página puede venir aún desplazándose
  hTit.textContent = !x.r.length ? T.nada(v) : T.hay(num.format(x.r.length), x.r.length === 1, x.corregido || v);
  $('#hNota').textContent = !x.r.length ? T.porQue : x.corregido ? T.parecido(v) : '';
  const au = $('#hAutores'), idi = $('#hIdiomas'); au.textContent = idi.textContent = '';
  if (x.autores.length > 1) for (const a of x.autores) { const b = crea('button', '', `${a.nombre} `); b.type = 'button'; b.append(crea('i', '', num.format(a.n))); b.addEventListener('click', () => { q.value = a.nombre; busca(); }); au.append(b); }
  if (x.idiomas.length > 1) for (const [g, n] of [['', x.r.length], ...x.idiomas.slice(0, 6)]) { const b = crea('button', '', g ? `${T.idioma(g)} ` : `${T.todos} `); b.type = 'button'; b.dataset.g = g; b.append(crea('i', '', num.format(n))); b.addEventListener('click', () => { hallo.filtro = g; pintaHallo(); }); idi.append(b); }
  $('#hCatalogo').href = `${T.catalogo}?q=${encodeURIComponent(x.corregido || v)}`; pintaHallo(); if (!x.r.length) torre?.cierra();
}
const avance = () => { const b = escenas.torre.getBoundingClientRect(); return -b.top / Math.max(1, b.height - innerHeight); };
let reloj, relojL; q.addEventListener('focus', () => biblio.todo().catch(() => {}), { once: true });
q.addEventListener('input', () => { clearTimeout(reloj); reloj = setTimeout(busca, 300); });
$('#busca').addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(reloj); busca(); q.blur(); mide('Tower search'); });
$('#hCerrar').addEventListener('click', () => { cierraBusca(); q.focus({ preventScroll: true }); });
panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { cierraBusca(); q.focus({ preventScroll: true }); } }); q.addEventListener('keydown', (e) => { if (e.key === 'Escape') cierraBusca(); });
const fila = (e) => { const li = e.target.closest('li'); if (li) llevaA(Number(li.dataset.i)); };
lista.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') fila(e); }); lista.addEventListener('focusin', fila); lista.addEventListener('click', fila);
lista.addEventListener('scroll', () => { if (lista.scrollTop + lista.clientHeight > lista.scrollHeight - 300 && hallo.n < hallo.r.length) masFilas(); }, { passive: true });
addEventListener('resize', () => { torre?.refresca(); if (hallo.r.length) { clearTimeout(relojL); relojL = setTimeout(() => llevaA(hallo.r[0]), 200); } });

/* ---- La pregunta ---- */
let miro = false; $('#mirar').addEventListener('click', () => { miro = true; });
$('#opciones').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || $('#opciones').dataset.hecho) return; $('#opciones').dataset.hecho = '1';
  const bien = b.dataset.o === T.acierto; $$('#opciones button').forEach((x) => { x.classList.toggle('bien', x.dataset.o === T.acierto); if (x === b && !bien) x.classList.add('mal'); }); mide('Final question', { right: bien });
  setTimeout(() => {
    $('#resTitulo').textContent = bien ? (miro ? T.bienMirando : T.bien) : T.mal;
    $('#resTexto').textContent = bien ? T.porQueBien : T.porQueMal[b.dataset.o] + T.eraEsto;
    const a = azar(7), v = $('#vuelve'), frase = T.clave, i0 = PARRAFO.indexOf(frase), cola = PARRAFO.slice(PARRAFO.indexOf(T.vuelveDesde)), des = PARRAFO.length - cola.length; let k = des; v.textContent = '';
    cola.split(' ').forEach((w, i) => { const s = document.createElement('span'), m = k >= i0 && k < i0 + frase.length; if (m) { const mk = document.createElement('mark'); mk.textContent = w; if (k + w.length === i0 + frase.length) mk.className = 'ult'; s.append(mk); } else s.textContent = w; k += w.length + 1; s.style.cssText = `--d:${(0.15 + i * 0.022).toFixed(2)}s;--x:${((a() - 0.5) * 360).toFixed(0)}px;--y:${(-80 - a() * 260).toFixed(0)}px;--g:${((a() - 0.5) * 120).toFixed(0)}deg`; v.append(s, ' '); });
    const caja = $('#examen'); caja.classList.add('sale');
    setTimeout(() => { caja.hidden = true; const R = $('#resultado'); R.hidden = false; R.focus({ preventScroll: true }); $('#pregunta').scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' }); }, quieto ? 0 : 420);
  }, quieto ? 0 : 750);
});
$('#carta3d').addEventListener('click', (e) => e.currentTarget.classList.toggle('vuelta'));
$('#retar').addEventListener('click', async () => {
  const url = T.reto, texto = T.retoTexto; mide('Challenge');
  if (navigator.share) { try { await navigator.share({ text: texto, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(`${texto} ${url}`); $('#retoMsg').textContent = T.copiado; } catch { $('#retoMsg').textContent = T.copia(url); }
});

/* ---- Lista de espera de Plus ---- */
// En el dominio propio, por él (algunos bloqueadores cortan workers.dev); en local, directo.
const ESPERA = location.hostname === 'bookreader.raiatech.com' ? '/api/waitlist' : 'https://bookreader-sync.luisgonzalezb93.workers.dev/v1/waitlist';
$('#plusForm').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, m = $('#plusMsg'), b = $('button', f), mail = f.email.value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) { m.textContent = T.malEmail; f.email.focus(); return; }
  b.disabled = true;
  try { const x = await fetch(ESPERA, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: mail, lang: LENGUA, want: '', website: f.website.value }) }); if (!x.ok) throw new Error(x.status); m.textContent = T.hecho; mide('Waitlist', { want: 'none' }); } catch { m.textContent = T.fallo; b.disabled = false; }
});

/* ---- Estante final: una foto renderizada (scripts/estante). El sol entra con el scroll y el libro
   que se ha leído sale del estante: fotogramas de su recorte, con la luz y la sombra ya calculadas. ---- */
(function estante() {
  const zona = $('#fin'), foto = $('.fin-foto', zona), cielo = $('.fin-cielo', zona), lienzo = $('canvas', zona), g = lienzo.getContext('2d'), N = 10;
  const chica = matchMedia('(max-width: 700px)'); let fotos = [], cargado = '', f = 0, meta = 0, corre = false, previo = 0;
  const dibuja = () => {
    const i = Math.floor(f), k = f - i, pon = (n, a) => { const m = fotos[n - 1]; if (n > 0 && m?.naturalWidth) { g.globalAlpha = a; g.drawImage(m, 0, 0, lienzo.width, lienzo.height); } };
    g.clearRect(0, 0, lienzo.width, lienzo.height); pon(i, 1); if (k) pon(i + 1, k);
  };
  const anima = (t) => { const d = Math.min(50, t - previo) / 1000; previo = t; f = meta > f ? Math.min(meta, f + d * 9) : Math.max(meta, f - d * 14); dibuja(); if (f !== meta) requestAnimationFrame(anima); else corre = false; };
  const lleva = (m) => { meta = m; if (!corre && f !== meta) { corre = true; previo = performance.now(); requestAnimationFrame(anima); } };
  async function carga() {
    const v = chica.matches ? 'movil' : 'ancha'; if (v === cargado) return; cargado = v;
    const base = new URL(T.estante, import.meta.url).href, nuevas = Array.from({ length: N }, (_, i) => { const m = new Image(); m.src = `${base}${v}-${String(i + 1).padStart(2, '0')}.webp?v=20261222d`; return m; });
    await Promise.all(nuevas.map((m) => m.decode().catch(() => {}))); if (cargado !== v) return;
    fotos = nuevas; lienzo.width = fotos[N - 1].naturalWidth || 1; lienzo.height = fotos[N - 1].naturalHeight || 1; if (quieto) f = N; dibuja(); mira();
  }
  function mira() {
    if (quieto) return; const b = foto.getBoundingClientRect(), H = innerHeight, p = (H - b.top) / Math.min(b.height, H);
    if (p < -0.2 || b.bottom < -80) return; cielo.style.opacity = 1 - suave((p - 0.45) / 0.4); if (fotos.length) lleva(p > 0.86 ? N : p < 0.55 ? 0 : meta);
  }
  new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); carga(); chica.addEventListener('change', carga); addEventListener('scroll', mira, { passive: true }); mira(); } }, { rootMargin: '120% 0px' }).observe(zona);
})();
