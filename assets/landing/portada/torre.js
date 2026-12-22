// La torre: un lomo por cada obra del catálogo libre, en WebGL2 y sin librerías.
// Los lomos son instancias de una misma caja, colocadas por anillos en la cara interior de un
// cilindro. Los títulos cercanos a la cámara se dibujan en un atlas de texto que se recicla.
const R = 6, PASO = 1.24, TRAMOS = 10, FONDO = 0.62;
const TAU = Math.PI * 2;
// Telas de encuadernación por género. El verde no aparece: aquí el verde significa «encontrado».
const TELA = {
  art: '#8c5a7a', ave: '#b0762c', bio: '#5b3b52', cf: '#3f6f86', cie: '#2f5673', cue: '#a34e33', ens: '#6b6358',
  fil: '#d3c7a8', his: '#7a2e2b', hum: '#c99a3a', inf: '#c9502f', len: '#7d7f86', lit: '#94806a', mis: '#26262d',
  mit: '#83622f', nov: '#243a5c', poe: '#a3737a', rel: '#4b2f2a', soc: '#54606b', tea: '#8f2f43', ter: '#1f1a20',
  via: '#38686b', otr: '#5d5a54',
};
const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n;
layout(location=2) in vec4 a; layout(location=3) in vec4 b; layout(location=4) in vec2 c;
uniform mat4 uVP; uniform float uSel, uLift, uBase; 
out vec3 vP; out vec3 vN; out vec2 vU; flat out vec3 vC; flat out vec3 vS; flat out vec2 vW; flat out float vF;
void main(){
  float id = float(gl_InstanceID) + uBase;
  float sel = abs(id-uSel)<.5 ? 1. : 0.;
  vec3 d = vec3(cos(a.x),0.,sin(a.x)), t = vec3(-d.z,0.,d.x);
  float fuera = max(sel*uLift*.42, c.y*.2);
  float r = ${R.toFixed(1)} + (1.-b.w)*.05 + p.z*b.w - fuera;
  vec3 w = d*r + t*p.x*a.z*.955 + vec3(0., a.y + p.y*a.w, 0.);
  vP = w; vN = normalize(d*n.z + t*n.x + vec3(0.,n.y,0.));
  vU = vec2(p.x+.5, p.y); vF = n.z<-.5 ? 0. : (n.y>.5||n.y<-.5 ? 1. : 2.);
  int k = int(b.x); vC = vec3(float((k>>16)&255), float((k>>8)&255), float(k&255))/255.;
  vS = vec3(b.y, c.x, max(c.y, sel*uLift*.0)); vW = vec2(a.z, a.w);
  gl_Position = uVP*vec4(w,1.);
}`;
const COMUN = `
uniform vec3 uCam; uniform float uLuz, uT;
vec3 niebla(vec3 col, vec3 P){
  float dist = length(P-uCam);
  float alto = smoothstep(3., 95., P.y-uCam.y);
  vec3 aire = mix(vec3(.030,.047,.043), vec3(.86,.93,.87), pow(alto,1.25));
  float f = 1.-exp(-dist*mix(.030,.0165,uLuz));
  return mix(col, aire, clamp(f,0.,1.));
}
vec3 tono(vec3 c){ c = c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.), vec3(1./2.2)); }`;
const FS = `#version 300 es
precision highp float;
in vec3 vP; in vec3 vN; in vec2 vU; flat in vec3 vC; flat in vec3 vS; flat in vec2 vW; flat in float vF;
uniform sampler2D uAt; uniform vec2 uCel; out vec4 o;
${COMUN}
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
void main(){
  vec3 V = normalize(uCam-vP), N = normalize(vN);
  vec3 base = pow(vC, vec3(2.2)); float s = vS.x;
  base = mix(vec3(dot(base,vec3(.3,.6,.1))), base, .74)*(.40+.42*fract(s*7.13));
  if (vS.z>.5) base = vec3(.018,.30,.10);
  float claro = dot(base, vec3(.3,.6,.1));
  vec3 oro = vec3(.78,.55,.22); float brillo = .10;
  if (vF<.5) {
    float x = vU.x*2.-1.;
    vec3 t = normalize(cross(vec3(0.,1.,0.), N)); N = normalize(N + t*x*.85*(dot(t, vec3(-vP.z,0.,vP.x))>0.?1.:-1.));
    vec2 q = vec2(vU.x*vW.x, vU.y*vW.y);
    base *= .93+.14*h(floor(q*vec2(420.,420.)));
    float e = fwidth(q.y)+.0015, linea = 0.;
    float tipo = fract(s*3.7);
    float m = tipo<.4 ? .10 : (tipo<.75 ? .16 : .07);
    linea = max(linea, 1.-smoothstep(.004,.004+e, abs(q.y-m*vW.y)));
    linea = max(linea, 1.-smoothstep(.004,.004+e, abs(q.y-(1.-m)*vW.y)));
    if (tipo>.4) { linea = max(linea, 1.-smoothstep(.0035,.0035+e, abs(q.y-(m+.035)*vW.y))); linea = max(linea, 1.-smoothstep(.0035,.0035+e, abs(q.y-(1.-m-.035)*vW.y))); }
    vec3 tinta = vS.z>.5 ? vec3(1.) : claro>.22 ? vec3(.07,.05,.03) : oro*1.25;
    if (tipo>.86) { float et = step(.24*vW.y,q.y)*step(q.y,.84*vW.y); base = mix(base, vec3(.80,.74,.58), et*.95); if(et>.5) tinta = vec3(.05,.04,.03); }
    float l2 = linea*.85; base = mix(base, claro>.22?tinta:oro, l2); brillo += l2*.5;
    if (vS.y>=0.) {
      float cel = vS.y, col = mod(cel,4.), fil = floor(cel/4.);
      float largo = .60*vW.y, y0 = .22*vW.y; 
      vec2 uv = vec2((q.y-y0)/largo, ${'vU.x'});
      float alto = min(vW.x*.86, largo*uCel.y/uCel.x*1.0);
      uv.y = (vU.x-.5)*vW.x/alto+.5;
      if (uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) {
        float T = texture(uAt, (vec2(col,fil)+vec2(uv.x,uv.y))*vec2(.25, uCel.y/float(textureSize(uAt,0).y))).r;
        base = mix(base, tinta, T); brillo += T*.3;
      }
    }
  } else if (vF<1.5) base = vec3(.60,.53,.40)*(.75+.25*step(.5,fract(vU.x*vW.x*160.)));
  else base *= .6;
  vec3 L = normalize(vec3(uCam.x*.5, vP.y+3.2, uCam.z*.5)-vP);
  float dif = max(dot(N,L),0.), arriba = .5+.5*N.y;
  float esp = pow(max(dot(N,normalize(L+V)),0.), 38.)*brillo*3.;
  float v = vF<.5 ? vU.y : .5;
  float ao = smoothstep(-.02,.12,v)*mix(1.,.62,smoothstep(.72,1.05,v*vW.y));
  float cerca = 1./(1.+.055*dot(vP-uCam,vP-uCam)*.35);
  vec3 col = base*(vec3(.16,.20,.19)*arriba*2.2 + vec3(1.35,1.18,.92)*dif*(.55+1.1*cerca))*ao + oro*esp*cerca;
  col += vS.z*(vec3(.03,.42,.15)*(.42+.14*sin(uT*2.+s*40.)));
  o = vec4(tono(niebla(col,vP)),1.);
}`;
const VS2 = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; uniform mat4 uVP; uniform float uY0; out vec3 vP; out vec3 vN;
void main(){ vec3 w = p; w.y += (uY0+float(gl_InstanceID))*${PASO.toFixed(3)}; vP=w; vN=n; gl_Position=uVP*vec4(w,1.); }`;
const FS2 = `#version 300 es
precision highp float; in vec3 vP; in vec3 vN; out vec4 o; ${COMUN}
void main(){
  vec3 N = normalize(vN); float ang = atan(vP.z,vP.x);
  float veta = .9+.1*sin(ang*260.+sin(vP.y*2.)*.7);
  vec3 madera = vec3(.092,.050,.030)*veta*1.35;
  vec3 L = normalize(vec3(uCam.x*.5, vP.y+3.2, uCam.z*.5)-vP);
  float cerca = 1./(1.+.02*dot(vP-uCam,vP-uCam));
  float r = length(vP.xz); float hondo = mix(1.,.10,smoothstep(${R.toFixed(1)},${(R + FONDO).toFixed(2)},r));
  vec3 col = madera*(vec3(.4,.5,.46)*(.55+.45*N.y)+vec3(1.4,1.2,.95)*max(dot(N,L),0.)*(.5+cerca))*hondo;
  o = vec4(tono(niebla(col,vP)),1.);
}`;

const hash = (i) => { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const suave = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const plano = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function colocar({ total, gen }) {
  const a = new Float32Array(total * 4), b = new Float32Array(total * 4), c = new Float32Array(total * 2).fill(-1);
  const ini = [0], arco = TAU / TRAMOS, borde = 0.17 / R;
  let g = 0, queda = gen[0][1], anillo = 0, tramo = 0, ang = borde;
  for (let i = 0; i < total; i++) {
    while (queda === 0) queda = gen[++g][1];
    queda--;
    const h1 = hash(i * 3), h2 = hash(i * 3 + 1), h3 = hash(i * 3 + 2);
    const w = 0.085 + 0.15 * h1 * h1 + 0.03 * h2, alto = 0.66 + 0.34 * h2;
    if (ang + w / R > arco - borde) { tramo++; ang = borde; if (tramo === TRAMOS) { tramo = 0; anillo++; ini.push(i); } }
    const th = tramo * arco + ang + w / R / 2; ang += w / R + 0.0004;
    a.set([th, anillo * PASO + 0.03, w, alto], i * 4);
    const sueltos = ['#26262d', '#d3c7a8', '#5b3b52', '#83622f', '#2f5673', '#7a2e2b', '#54606b'], h4 = hash(i * 7 + 5);
    b.set([parseInt((h4 < 0.34 ? sueltos[Math.floor(h4 / 0.34 * 7)] : TELA[gen[g][0]] || TELA.otr).slice(1), 16), h3, 0, 0.42 + 0.14 * h1], i * 4);
    c[i * 2 + 1] = 0;
  }
  ini.push(total);
  return { a, b, c, ini, anillos: anillo + 1 };
}
function caja() {
  const c = [[0, 0, -1], [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0]], o = [];
  for (const n of c) {
    const e = n[0] ? [[n[0] / 2, 0, 0], [n[0] / 2, 1, 0], [n[0] / 2, 1, 1], [n[0] / 2, 0, 1]]
      : n[1] ? [[-0.5, n[1] > 0 ? 1 : 0, 0], [0.5, n[1] > 0 ? 1 : 0, 0], [0.5, n[1] > 0 ? 1 : 0, 1], [-0.5, n[1] > 0 ? 1 : 0, 1]]
        : [[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]];
    for (const k of [0, 1, 2, 0, 2, 3]) o.push(...e[k], ...n);
  }
  return new Float32Array(o);
}
function mueble() {
  const o = [], S = 120, r0 = R - 0.07, r1 = R + FONDO, g = 0.045;
  const quad = (p, n) => { for (const k of [0, 1, 2, 0, 2, 3]) o.push(...p[k], ...n); };
  for (let i = 0; i < S; i++) {
    const A = (i / S) * TAU, B = ((i + 1) / S) * TAU, P = (r, t, y) => [Math.cos(t) * r, y, Math.sin(t) * r], M = (A + B) / 2;
    quad([P(r0, A, 0.03), P(r0, B, 0.03), P(r1, B, 0.03), P(r1, A, 0.03)], [0, 1, 0]);
    quad([P(r0, A, 0.03 - g), P(r0, B, 0.03 - g), P(r1, B, 0.03 - g), P(r1, A, 0.03 - g)], [0, -1, 0]);
    quad([P(r0, A, 0.03 - g), P(r0, B, 0.03 - g), P(r0, B, 0.03), P(r0, A, 0.03)], [-Math.cos(M), 0, -Math.sin(M)]);
    quad([P(r1, A, 0), P(r1, B, 0), P(r1, B, PASO), P(r1, A, PASO)], [-Math.cos(M), 0, -Math.sin(M)]);
  }
  for (let i = 0; i < TRAMOS; i++) {
    const t = (i / TRAMOS) * TAU, d = [Math.cos(t), Math.sin(t)], q = [-d[1], d[0]], a = 0.075;
    const P = (r, s, y) => [d[0] * r + q[0] * s, y, d[1] * r + q[1] * s];
    quad([P(r0 - 0.03, -a, 0), P(r0 - 0.03, a, 0), P(r0 - 0.03, a, PASO), P(r0 - 0.03, -a, PASO)], [-d[0], 0, -d[1]]);
    for (const s of [-1, 1]) quad([P(r0 - 0.03, s * a, 0), P(r1, s * a, 0), P(r1, s * a, PASO), P(r0 - 0.03, s * a, PASO)], [q[0] * s, 0, q[1] * s]);
  }
  return new Float32Array(o);
}

export async function crearTorre(canvas, { base, alElegir, quieto = false }) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const movil = matchMedia('(pointer: coarse)').matches || innerWidth < 800;
  const datos = await fetch(base + 'torre.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const L = colocar(datos), total = datos.total;
  const programa = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k] = gl.getUniformLocation(p, k); }
    return { p, u };
  };
  const P1 = programa(VS, FS), P2 = programa(VS2, FS2);
  const buf = (d, uso = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, uso); return b; };
  const bCaja = buf(caja()), bA = buf(L.a), bB = buf(L.b), bC = buf(L.c, gl.DYNAMIC_DRAW);
  const dMueble = mueble(), bM = buf(dMueble);
  const v1 = gl.createVertexArray(); gl.bindVertexArray(v1);
  const atr = (b, loc, n, st, off, div) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, st, off); gl.vertexAttribDivisor(loc, div); };
  atr(bCaja, 0, 3, 24, 0, 0); atr(bCaja, 1, 3, 24, 12, 0);
  const desde = (i) => { atr(bA, 2, 4, 16, i * 16, 1); atr(bB, 3, 4, 16, i * 16, 1); atr(bC, 4, 2, 8, i * 8, 1); };
  const v2 = gl.createVertexArray(); gl.bindVertexArray(v2); atr(bM, 0, 3, 24, 0, 0); atr(bM, 1, 3, 24, 12, 0);

  // Atlas de títulos: 4 columnas de 512×48.
  const AW = 2048, CH = 48, FILAS = movil ? 42 : 85, AH = FILAS * CH, NS = FILAS * 4;
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, AW, AH, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(AW * AH));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  const pl = document.createElement('canvas'); pl.width = 512; pl.height = CH; const px = pl.getContext('2d', { willReadFrequently: true });
  const dueno = new Int32Array(NS).fill(-1); const hueco = new Map();
  let libros = [], normal = [];
  const cargar = async (f) => { const t = await fetch(base + f).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }); for (const l of t.split('\n')) { const [id, ti, au] = l.split('\t'); libros.push({ id, t: ti, a: au }); normal.push(plano(ti + ' ' + au)); } };
  let resto = null;
  const listo = cargar('torre-cerca.txt').catch(() => {});
  const todo = () => (resto ||= listo.then(() => cargar('torre-resto.txt')));
  function rotula(s, i) {
    const t = libros[i].t.replace(/\s*[:;(].*$/, '').trim() || libros[i].t;
    px.fillStyle = '#000'; px.fillRect(0, 0, 512, CH); px.fillStyle = '#fff'; px.textBaseline = 'middle'; px.textAlign = 'center';
    let k = 36; const f = () => { px.font = `600 ${k}px "Source Serif 4", Georgia, serif`; }; f();
    while (k > 17 && px.measureText(t).width > 500) { k -= 1.5; f(); }
    let u = t; while (px.measureText(u).width > 505 && u.length > 4) u = u.replace(/\s*\S?…?$/, '') + '…';
    px.fillText(u, 256, CH / 2 + 2);
    const d = px.getImageData(0, 0, 512, CH).data, r = new Uint8Array(512 * CH); for (let j = 0; j < r.length; j++) r[j] = d[j * 4];
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (s % 4) * 512, Math.floor(s / 4) * CH, 512, CH, gl.RED, gl.UNSIGNED_BYTE, r);
  }
  const fija = (i, k, v) => { L.c[i * 2 + k] = v; gl.bindBuffer(gl.ARRAY_BUFFER, bC); gl.bufferSubData(gl.ARRAY_BUFFER, i * 8, L.c.subarray(i * 2, i * 2 + 2)); };
  function titulos(tope) {
    if (!libros.length) return;
    const an0 = Math.floor(cam.y / PASO), c = [];
    for (let r = Math.max(0, an0 - 3); r <= Math.min(L.anillos - 1, an0 + 4); r++) for (let i = L.ini[r]; i < L.ini[r + 1]; i++) {
      if (i >= libros.length) break;
      const th = L.a[i * 4], x = Math.cos(th) * R - cam.x, z = Math.sin(th) * R - cam.z, y = r * PASO + 0.5 - cam.y;
      const d = x * x + y * y + z * z, fr = (x * cam.f[0] + y * cam.f[1] + z * cam.f[2]) / Math.sqrt(d);
      if (fr > 0.45) c.push([d * (1.6 - fr), i]);
    }
    c.sort((p, q) => p[0] - q[0]); if (c.length > NS) c.length = NS;
    const quiero = new Set(c.map((q) => q[1])), libres = [];
    for (let s = 0; s < NS; s++) if (dueno[s] < 0 || !quiero.has(dueno[s])) libres.push(s);
    for (const [, i] of c) {
      if (hueco.has(i)) continue; if (!libres.length || tope-- <= 0) break;
      const s = libres.pop(); if (dueno[s] >= 0) { hueco.delete(dueno[s]); fija(dueno[s], 0, -1); }
      dueno[s] = i; hueco.set(i, s); rotula(s, i); fija(i, 0, s);
    }
  }
  // ---- Cámara: el scroll la lleva del estante a la torre entera; buscar un libro la llama a él.
  const cam = { x: 0, y: 0, z: 0, f: [1, 0, 0], ang: 0.5, r: 0, alt: 0, pit: 0, fov: 0.8, giro: 0 };
  let p = 0, arrastre = 0, destino = null, sel = -1, lift = 0, marcados = [], dentro = false, ultimo = 0, vp = null, raf = 0;
  const meta = () => {
    const v = innerWidth / innerHeight < 0.9;
    if (destino) return { ang: destino.ang, r: R - (v ? 2.6 : 2.5), alt: destino.y, pit: 0.02, fov: v ? 0.95 : 0.74 };
    const a = suave(p / 0.3), b = suave((p - 0.24) / 0.46), c = suave((p - 0.66) / 0.34);
    return { ang: 0.32 + a * 0.38 + b * 0.75 + c * 0.55 + arrastre, r: (R - (v ? 2.7 : 2.55)) * (1 - b) - 3.4 * b, alt: 5.55 + b * 0.8 + c * 7, pit: b * (v ? 0.86 : 0.74) + c * 0.36, fov: (v ? 0.95 : 0.74) + b * (v ? 0.4 : 0.46) };
  };
  let prim = true;
  function marco(t) {
    raf = 0; const dt = Math.min(0.05, (t - ultimo) / 1000 || 0.016); ultimo = t;
    const m = meta(), k = prim || quieto ? 1 : 1 - Math.exp(-dt * (destino ? 2.6 : 5.5)); prim = false;
    let mov = 0;
    for (const q of ['ang', 'r', 'alt', 'pit', 'fov']) { let d = m[q] - cam[q]; if (q === 'ang') d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI; cam[q] += d * k; mov += Math.abs(d); }
    lift += ((sel >= 0 ? 1 : 0) - lift) * (1 - Math.exp(-dt * 11));
    dibuja(t); titulos(quieto ? 999 : (movil ? 7 : 16));
    if (dentro) raf = requestAnimationFrame(marco);
  }
  function dibuja(t) {
    const dpr = Math.min(devicePixelRatio || 1, movil ? 1.6 : 1.75), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const ca = Math.cos(cam.ang), sa = Math.sin(cam.ang), cp = Math.cos(cam.pit), sp = Math.sin(cam.pit);
    cam.x = ca * cam.r; cam.z = sa * cam.r; cam.y = cam.alt;
    const f = cam.f = [ca * cp, sp, sa * cp], s = [-sa, 0, ca], u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]];
    const e = [cam.x, cam.y, cam.z], dot = (a) => a[0] * e[0] + a[1] * e[1] + a[2] * e[2];
    const V = new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s), -dot(u), dot(f), 1]);
    const n = 0.05, l = 420, q = 1 / Math.tan(cam.fov / 2), as = W / H;
    vp = { s, u, f, q, as };
    const M = mul(new Float32Array([q / as, 0, 0, 0, 0, q, 0, 0, 0, 0, (l + n) / (n - l), -1, 0, 0, (2 * l * n) / (n - l), 0]), V);
    gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); const z = suave(cam.pit / 0.5); gl.clearColor(0.03 + 0.9 * z, 0.045 + 0.92 * z, 0.04 + 0.895 * z, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const pon = (P) => { gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, M); gl.uniform3f(P.u.uCam, ...e); gl.uniform1f(P.u.uLuz, suave(cam.pit / 0.7)); if (P.u.uT) gl.uniform1f(P.u.uT, quieto ? 0 : t / 1000); };
    const an0 = Math.max(0, Math.floor(cam.y / PASO)), r0 = Math.max(0, an0 - 9);
    pon(P2); gl.uniform1f(P2.u.uY0, r0); gl.bindVertexArray(v2); gl.drawArraysInstanced(gl.TRIANGLES, 0, dMueble.length / 6, L.anillos + 1 - r0);
    pon(P1); gl.uniform1f(P1.u.uSel, sel >= 0 ? sel : selAnt); gl.uniform1f(P1.u.uLift, lift); gl.uniform2f(P1.u.uCel, 512, CH); gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindVertexArray(v1);
    const tramo = (a, b, vert) => { a = Math.max(0, a); b = Math.min(L.anillos, b); if (b <= a) return; const i = L.ini[a]; gl.uniform1f(P1.u.uBase, i); desde(i); gl.drawArraysInstanced(gl.TRIANGLES, 0, vert, L.ini[b] - i); };
    tramo(r0, an0 + (movil ? 14 : 26), 30); tramo(an0 + (movil ? 14 : 26), L.anillos, 6);
  }
  let selAnt = -1;
  function bajo(x, y) {
    if (!vp) return -1; const b = canvas.getBoundingClientRect(), nx = ((x - b.left) / b.width) * 2 - 1, ny = 1 - ((y - b.top) / b.height) * 2;
    const d = [0, 1, 2].map((i) => vp.f[i] + (vp.s[i] * nx * vp.as + vp.u[i] * ny) / vp.q);
    const A = d[0] * d[0] + d[2] * d[2], B = cam.x * d[0] + cam.z * d[2], C = cam.x * cam.x + cam.z * cam.z - R * R, D = B * B - A * C; if (D < 0) return -1;
    const t = (-B + Math.sqrt(D)) / A, yy = cam.y + d[1] * t, r = Math.floor(yy / PASO); if (r < 0 || r >= L.anillos || t > 60) return -1;
    let th = Math.atan2(cam.z + d[2] * t, cam.x + d[0] * t); if (th < 0) th += TAU;
    for (let i = L.ini[r]; i < L.ini[r + 1]; i++) if (Math.abs(L.a[i * 4] - th) < L.a[i * 4 + 2] / R / 2 && yy - r * PASO < L.a[i * 4 + 3] + 0.05) return i;
    return -1;
  }
  function elige(i, dedo) {
    if (i === sel) return; if (sel >= 0) selAnt = sel; if (i >= 0) { selAnt = i; lift = 0; } sel = i;
    alElegir?.(i >= 0 ? libros[i] || null : null, dedo); if (!raf) raf = requestAnimationFrame(marco);
  }
  let ini = null;
  canvas.addEventListener('pointermove', (e) => { if (ini) { const dx = e.clientX - ini.x; if (Math.abs(dx) > 4) ini.mov = true; if (ini.mov) { arrastre = ini.a - (dx / innerWidth) * 1.5; } return; } if (e.pointerType === 'mouse') { const i = bajo(e.clientX, e.clientY); if (i >= 0) elige(i); canvas.style.cursor = i >= 0 ? 'pointer' : 'grab'; } });
  canvas.addEventListener('pointerdown', (e) => { ini = { x: e.clientX, a: arrastre }; });
  addEventListener('pointerup', (e) => { if (ini && !ini.mov && e.target === canvas) { const i = bajo(e.clientX, e.clientY); if (i >= 0) elige(i, true); } ini = null; });
  addEventListener('pointercancel', () => { ini = null; });
  const marca = (l) => { for (const i of marcados) fija(i, 1, 0); marcados = l; for (const i of l) fija(i, 1, 1); };
  const api = {
    total, listo,
    progreso(v) { if (destino && Math.abs(v - destino.p) > 0.05) { api.buscar(''); } p = v; if (quieto && !raf) raf = requestAnimationFrame(marco); },
    activa(v) { if (v === dentro) return; dentro = v; if (v) { ultimo = performance.now(); if (!raf) raf = requestAnimationFrame(marco); } },
    async buscar(q) {
      const k = plano(q).trim().split(/\s+/).filter(Boolean);
      if (!k.length || k.join('').length < 2) { marca([]); destino = null; elige(-1); return null; }
      await todo().catch(() => {});
      const r = []; for (let i = 0; i < normal.length && r.length < 3000; i++) if (k.every((w) => normal[i].includes(w))) r.push(i);
      // Delante, los que empiezan por lo buscado: «niebla» antes que «entre la niebla».
      const m = r.find((i) => normal[i].startsWith(k.join(' '))) ?? r[0];
      marca(r); if (m === undefined) { destino = null; elige(-1); return { n: 0 }; }
      destino = { ang: L.a[m * 4], y: L.a[m * 4 + 1] + 0.55, p }; elige(m, true);
      return { n: r.length, libro: libros[m] };
    },
    buscando: () => !!destino,
  };
  return api;
}
