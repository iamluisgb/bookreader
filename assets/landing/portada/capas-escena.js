// La escena «capas» en piezas: la cámara y las poses de scripts/estante/capas.py, sin DOM. Lo que allí
// mueve Blender, aquí se mueve con transform. Medidas en cm; p va de 0 a 1. Si cambia capas.py, cambia esto.
const resta = (a, b) => a.map((v, i) => v - b[i]), suma = (...v) => v[0].map((_, i) => v.reduce((s, x) => s + x[i], 0)), por = (a, k) => a.map((v) => v * k);
const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unidad = (a) => por(a, 1 / Math.hypot(...a));
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lim = (x) => Math.min(1, Math.max(0, x)), paso = (x) => { x = lim(x); return x * x * (3 - 2 * x); };
const tr = (p, a, b) => paso((p - a) / (b - a)), mezcla = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

const OJO = [-9.3, -62, 82], FRENTE = unidad(resta([-9.3, 1.6, 1.5], OJO)), DERECHA = unidad(cruz(FRENTE, [0, 0, 1])), ARRIBA = cruz(DERECHA, FRENTE);
const F = 95 / 36, ALTO = 0.72, SOL = unidad([0.62, -0.5, -0.6]), SUELO = 0.12;
export const PXCM = 50; // resolución de las texturas

// Homogéneas en píxeles de una foto de ancho W: de un punto (w=1) o de una dirección (w=0).
const homog = (v, w, W) => { const d = w ? resta(v, OJO) : v, x = punto(d, DERECHA), y = punto(d, ARRIBA), z = punto(d, FRENTE); return [0.5 * W * z + F * W * x, 0.5 * ALTO * W * z - F * W * y, z]; };
export const proyecta = (P, W) => { const [x, y, z] = homog(P, 1, W); return [x / z, y / z]; };
/** Homografía (por columnas) que lleva el píxel (x, y) de una pieza plana a la foto. */
export function homografia({ o, ex, ey }, W) {
  const h = [homog(ex, 0, W), homog(ey, 0, W), homog(o, 1, W)], k = h[2][2]; return h.map((c) => c.map((v) => v / k));
}
export const matriz = ([a, b, c]) => `matrix3d(${a[0]},${a[1]},0,${a[2]},${b[0]},${b[1]},0,${b[2]},0,0,1,0,${c[0]},${c[1]},0,1)`;
/** La sombra de una pieza plana sobre la hoja, con el sol de la escena. */
export function sombra({ o, ex, ey }) {
  const cae = (v) => resta(v, por(SOL, v[2] / SOL[2]));
  return { o: suma(cae(resta(o, [0, 0, SUELO])), [0, 0, SUELO]), ex: cae(ex), ey: cae(ey) };
}

// Euler XYZ de Blender: primero X, luego Y y luego Z.
const gira = ([rx, ry, rz]) => (v) => {
  const [a, b, c] = [rx, ry, rz].map((g) => g * Math.PI / 180); let [x, y, z] = v;
  [y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
  [x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)];
  return [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c), z];
};
const plano = (pos, R, origen, ex, ey) => ({ o: suma(pos, R(origen)), ex: por(R(ex), 1 / PXCM), ey: por(R(ey), 1 / PXCM) });
const enHoja = (x, y) => [x - 7.5, 10.5 - y, SUELO];

export const NOTA = [12.4, 8.4], CARTA = [13, 8.7];
// El rotulador es un recorte de su fotograma: sitio y tamaño, y dónde caen la punta y el tapón en la foto
// entera (de ANCHO píxeles). Lo imprime capas-piezas.js.
export const ANCHO = 2200, ROTULADOR = {
  es: { x: 1419, y: 1049, w: 520, h: 183, punta: [1431.14, 1066.13], fin: [1910.63, 1190.92] },
  en: { x: 1291, y: 1049, w: 503, h: 183, punta: [1303.72, 1065.92], fin: [1766.1, 1190.68] },
};
// La frase que se marca, en cm sobre la hoja (la mide impresos.js): [x0, y0, x1, y1].
export const FRASE = { es: [3.995, 13.377, 10.068, 14.35], en: [1.75, 13.35, 10.38, 14.368] };
export function marca(leng) {
  const [x0, y0, x1, y1] = FRASE[leng], a = x0 - 0.3, c = x1 + 0.3, b = y0 - 0.05, d = y1 + 0.05;
  return { w: (c - a) * PXCM, h: (d - b) * PXCM, o: enHoja(a, b), ex: [1 / PXCM, 0, 0], ey: [0, -1 / PXCM, 0] };
}
function rotulador(p, leng) {
  const t = tr(p, 0.05, 0.15), [x0, y0, x1, y1] = FRASE[leng], a = x0 - 0.15, c = x1 + 0.15, punta = enHoja(a + (c - a) * t, (y0 + y1) / 2);
  const k = p < 0.1 ? 1 - tr(p, -0.02, 0.05) : tr(p, 0.155, 0.26), R = gira([38, 38 + 18 * k, 20 * k]);
  const pos = suma(punta, por([15, -9, 9], k), [0, 0, 0.8 * Math.sin(Math.PI * Math.min(1, k * 3))]);
  return { k, R, pos, fin: suma(pos, R([0, 0, 13.7])) };
}
/** El perfil del rotulador (capas.py, «torno»), para recortarlo de un fotograma. */
export function siluetaRotulador(p, leng, W) {
  const { R, pos } = rotulador(p, leng), aros = [[-0.1, 0.18], [0.75, 0.3], [1.6, 0.38], [1.7, 0.52], [3.1, 0.6], [3.4, 0.71], [13.2, 0.71], [13.44, 0.5], [13.78, 0.46]];
  return aros.flatMap(([z, r]) => Array.from({ length: 48 }, (_, i) => proyecta(suma(pos, R([r * Math.cos(i / 24 * Math.PI), r * Math.sin(i / 24 * Math.PI), z])), W)));
}

export function pose(p, leng) {
  const rot = rotulador(p, leng);
  // nota: cae sobre la hoja, sube con los hilos y vuelve a bajar
  const kn = 1 - tr(p, 0.17, 0.31), s = tr(p, 0.36, 0.55) * (1 - tr(p, 0.63, 0.76));
  const posN = suma([-0.4, 2.6, 0.3], por([-7, 9, 13], kn ** 1.5), por([-0.4, 2.4, 6], s)), Rn = gira([-22 * kn + 17 * s, -18 * kn - 3 * s, -2.2 + 16 * kn + s]);
  const nota = { ...plano(posN, Rn, [-NOTA[0] / 2, NOTA[1] / 2, 0.04], [1, 0, 0], [0, -1, 0]), ve: lim((0.97 - kn) / 0.012), alto: posN[2] };
  const h = tr(p, 0.31, 0.37) * (1 - tr(p, 0.7, 0.77)), fr = FRASE[leng];
  const hilos = [[-0.4, 0.12], [-0.1, 0.88]].map(([ux, rx]) => {
    const a = enHoja(fr[0] + (fr[2] - fr[0]) * rx, (fr[1] + fr[3]) / 2), b = suma(posN, Rn([ux * NOTA[0], -0.385 * NOTA[1], -0.06]));
    return { a, b: mezcla(a, b, h), ve: h >= 0.02 ? 1 : 0 };
  });
  // tarjeta: entra de frente, gira y se queda
  const kc = 1 - tr(p, 0.68, 0.82), g = tr(p, 0.84, 0.95);
  const posC = suma([0.3, -1, 5.2], por([13, -7, 7], kc ** 1.4), [0, 0, 2.6 * Math.sin(Math.PI * g)]), Rc = gira([17 - 10 * kc + 180 * g, -2 + 16 * kc, 1.5 - 14 * kc]);
  const normal = Rc([0, 0, 1]), delante = punto(normal, resta(OJO, posC)) > 0, ve = lim((0.985 - kc) / 0.012);
  const carta = {
    delante, ve, alto: posC[2], sombraDe: plano(posC, Rc, [-CARTA[0] / 2, CARTA[1] / 2, 0], [1, 0, 0], [0, -1, 0]),
    // La luz del sol sobre la cara que se ve, frente a la de reposo: al girar se apaga un poco.
    luz: Math.abs(punto(normal, SOL)),
    cara: plano(posC, Rc, [-CARTA[0] / 2, CARTA[1] / 2, 0.035], [1, 0, 0], [0, -1, 0]),
    dorso: plano(posC, Rc, [-CARTA[0] / 2, -CARTA[1] / 2, -0.035], [1, 0, 0], [0, 1, 0]),
  };
  return { rot: { tip: rot.pos, fin: rot.fin, ve: lim((0.985 - rot.k) / 0.04) }, nota, hilos, carta, tinta: tr(p, 0.05, 0.15), suelo: SUELO, sol: SOL };
}
/** Baja un punto a la hoja siguiendo el sol. */
export const alSuelo = (P) => resta(P, por(SOL, (P[2] - SUELO) / SOL[2]));
