// La torre: un lomo por cada obra del catálogo libre, en WebGL2 y sin librerías.
// Los lomos son instancias de una misma caja, colocadas por anillos en la cara interior de un
// cilindro. Los títulos cercanos a la cámara se dibujan en un atlas de texto que se recicla.
// Cada sitio es una obra: el sitio i lleva la obra i % total. El catálogo entero antes de repetirse, y las
// anilladas se completan (y una lista corta se repite entera), así que dos copias quedan a `total` sitios.
const R = 6, PASO = 1.24, TRAMOS = 10, FONDO = 0.62;
const TAU = Math.PI * 2;
// Baldas mínimas, y altura de la mirada sobre el suelo de una balda.
const MIN_ANILLOS = 12, OJO = 0.59;
// Telas de encuadernación por género. El verde no aparece: aquí el verde significa «encontrado».
const TELA = {
  art: '#8c5a7a', ave: '#b0762c', bio: '#5b3b52', cf: '#3f6f86', cie: '#2f5673', cue: '#a34e33', ens: '#6b6358',
  fil: '#d3c7a8', his: '#7a2e2b', hum: '#c99a3a', inf: '#c9502f', len: '#7d7f86', lit: '#94806a', mis: '#26262d',
  mit: '#83622f', nov: '#243a5c', poe: '#a3737a', rel: '#4b2f2a', soc: '#54606b', tea: '#8f2f43', ter: '#1f1a20',
  via: '#38686b', otr: '#5d5a54',
};
// Un lomo de verdad: la cara del lomo es curva en los libros cercanos (GAJOS) y plana en los lejanos.
const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n;
layout(location=2) in vec4 a; layout(location=3) in vec4 b; layout(location=4) in vec2 c;
uniform mat4 uVP; uniform float uSel, uLift, uBase, uCurva;
out vec3 vP; out vec3 vN; out vec2 vU; out float vZ; flat out vec3 vC; flat out vec3 vS; flat out vec2 vW; flat out float vF;
void main(){
  float id = float(gl_InstanceID) + uBase;
  float sel = abs(id-uSel)<.5 ? 1. : 0.;
  vec3 d = vec3(cos(a.x),0.,sin(a.x)), t = vec3(-d.z,0.,d.x);
  float fuera = max(sel*uLift*.30, (c.y>.5&&c.y<1.5) ? .2 : 0.);
  float hondo = p.z*b.w; if (p.z<.5) hondo += uCurva*a.z*.88*p.x*p.x;
  float r = ${R.toFixed(1)} + (1.-b.w)*.11 + hondo - fuera, vivo = 1.;
  vec3 w = d*r + t*p.x*a.z*.965*vivo + vec3(0., a.y + p.y*a.w*vivo, 0.);
  vP = w; vN = normalize(d*n.z + t*n.x + vec3(0.,n.y,0.));
  vU = vec2(p.x+.5, p.y); vZ = p.z*b.w; vF = n.z<-.5 ? 0. : (n.y>.5||n.y<-.5 ? 1. : 2.);
  int k = int(b.x); vC = vec3(float((k>>16)&255), float((k>>8)&255), float(k&255))/255.;
  vS = vec3(b.y, c.x, c.y>.5&&c.y<1.5 ? 1. : 0.); vW = vec2(a.z, a.w);
  gl_Position = uVP*vec4(w,1.);
}`;
const FS0 = `#version 300 es
precision mediump float; void main(){}`;
const COMUN = `
precision highp sampler2DArray; precision highp sampler2DShadow;
uniform vec3 uCam, uSol; uniform float uLuz, uTap; uniform mat4 uVS; uniform sampler2DShadow uSom; uniform sampler2DArray uMat;
vec3 niebla(vec3 col, vec3 P){
  float dist = length(P-uCam);
  float alto = smoothstep(3., 95., P.y-uCam.y);
  vec3 aire = mix(vec3(.030,.040,.036), vec3(.86,.93,.87), pow(alto,1.25));
  float f = 1.-exp(-max(0.,dist-2.5)*mix(.030,.0165,uLuz));
  return mix(col, aire, clamp(f,0.,1.));
}
vec3 tono(vec3 c){ c = c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.), vec3(1./2.2)); }
float azar(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
// Sombra con penumbra: varias muestras giradas en cada píxel.
float sombra(vec3 P, vec3 N){
  if (uLuz>.95) return 1.;
  vec4 q = uVS*vec4(P+N*.010,1.); vec3 u = q.xyz*.5+.5;
  vec2 m = abs(u.xy*2.-1.); float borde = smoothstep(.98,.80,max(m.x,m.y)); if (borde<=0.||u.z>1.) return 1.;
  float g = azar(gl_FragCoord.xy)*6.283, s = 0.; mat2 rot = mat2(cos(g),-sin(g),sin(g),cos(g)); vec2 px = 1./vec2(textureSize(uSom,0));
  for (float i=0.; i<uTap; i++) { float r = sqrt((i+.5)/uTap), a = i*2.39996; s += texture(uSom, vec3(u.xy+rot*vec2(cos(a),sin(a))*r*px*4.5, u.z-.0009)); }
  return mix(1., s/uTap, borde*(1.-uLuz));
}
// Lámpara cálida (GGX) + relleno frío + reflejo ancho de ventana.
vec3 ilumina(vec3 P, vec3 N, vec3 V, vec3 alb, float rug, float metal, float ao, float som){
  vec3 A = normalize(uSol-P), B = normalize(vec3(uCam.x*.5, P.y+3.2, uCam.z*.5)-P), L = normalize(mix(A,B,uLuz)), H = normalize(L+V);
  float nl = max(dot(N,L),0.), nv = max(dot(N,V),.05), nh = max(dot(N,H),0.), vh = max(dot(V,H),0.);
  float d2 = dot(uSol-P,uSol-P), cae = mix(1.05*min(2.,pow(2.18*dot(uSol-uCam,uSol-uCam)/d2,.7)), .62+1.1/(1.+.02*dot(P-uCam,P-uCam)), uLuz);
  vec3 F0 = mix(vec3(.04), alb, metal), F = F0+(1.-F0)*pow(1.-vh,5.);
  float al = rug*rug, a2 = al*al, dd = nh*nh*(a2-1.)+1., D = a2/(3.1416*dd*dd), k = al*.5, G = 1./((nl*(1.-k)+k)*(nv*(1.-k)+k));
  vec3 sol = vec3(1.0,.79,.55)*4.3*cae;
  vec3 col = (alb*(1.-metal)*.55 + F*min(D,30.)*G*.25)*sol*nl*som;
  vec3 cielo = mix(vec3(.13,.095,.07), vec3(.25,.27,.29), N.y*.5+.5)*mix(1.,1.7,uLuz);
  col += alb*(1.-metal)*cielo*ao;
  vec3 R2 = reflect(-V,N); float ven = smoothstep(.15,.95,dot(R2,A))*(.35+.65*som), Fr = pow(1.-nv,5.);
  col += (F0+(1.-F0)*Fr*(1.-rug)*.6)*mix(vec3(.10,.11,.12), vec3(1.25,1.02,.74), ven)*(1.-rug*.55)*ao;
  return col;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vP; in vec3 vN; in vec2 vU; in float vZ; flat in vec3 vC; flat in vec3 vS; flat in vec2 vW; flat in float vF;
uniform sampler2D uAt; uniform vec2 uCel; out vec4 o;
${COMUN}
float raya(float y, float en, float g, float e){ return 1.-smoothstep(g,g+e,abs(y-en)); }
void main(){
  vec3 V = normalize(uCam-vP), N = normalize(vN); float dist = length(uCam-vP), s = vS.x;
  vec3 dr = vec3(vP.x,0.,vP.z)/length(vP.xz), t = vec3(-dr.z,0.,dr.x);
  vec3 base = pow(vC, vec3(2.2)); bool hallado = vS.z>.5;
  float tipo = fract(s*5.31), otro = fract(s*17.7), rug = .7, metal = 0., ao = 1.;
  bool cuero = tipo<.40, papel = tipo>.84;
  base = mix(vec3(dot(base,vec3(.3,.6,.1))), base, .86)*(.62+.55*fract(s*7.13));
  if (cuero) { base = mix(base, vec3(.16,.062,.026), .45)*.80; rug = .46; }
  if (papel) { base = mix(vec3(.60,.50,.34), base, .22+.3*step(.6,otro)); rug = .85; }
  if (hallado) { base = vec3(.018,.30,.10); cuero = papel = false; }
  // A lo lejos un lomo son cuatro píxeles: color, luz y nada más.
  if (dist>34.) {
    if (vF>1.5) base *= .35; else if (vF>.5) base = vec3(.40,.33,.22);
    vec3 A = normalize(vec3(uCam.x*.5, vP.y+3.2, uCam.z*.5)-vP), M = vF<.5 ? -dr : N;
    base = mix(base, vec3(.55,.36,.14), vF<.5 ? .10*step(abs(abs(vU.y-.5)-.38),.05)*4. : 0.);
    vec3 c = base*(vec3(1.0,.79,.55)*1.5*max(dot(M,A),0.) + mix(vec3(.13,.095,.07), vec3(.25,.27,.29), M.y*.5+.5)*1.7*mix(.5,1.,vU.y)) + vS.z*vec3(.013,.176,.063);
    o = vec4(tono(niebla(c,vP)),1.); return;
  }
  vec2 q = vec2(vU.x*vW.x, vU.y*vW.y);
  if (vF<.5) {
    float x = vU.x*2.-1.; N = normalize(-dr + t*x*.88);
    vec4 m = texture(uMat, cuero ? vec3(q/.36+s*9.,1.) : papel ? vec3(q.yx/.6+s*9.,2.) : vec3(q/.21+s*9.,0.));
    vec2 nm = (m.xy*2.-1.)*(cuero ? .75 : papel ? .22 : .85); N = normalize(N + t*nm.x + vec3(0.,nm.y,0.));
    base *= 1.+(m.z-.5)*(cuero ? 1.5 : papel ? .9 : 1.5);
    float e = fwidth(q.y)+.0012, H = vW.y, pan = 0.;
    // Roce: los cantos y las cabezadas pierden color antes que el centro.
    float canto = max(smoothstep(.72,1.,abs(x)), smoothstep(.035,0.,min(q.y,H-q.y)));
    base = mix(base, base*1.45+vec3(.030,.018,.008), canto*(papel?.15:.5)*smoothstep(.40,.62,m.z+otro*.12));
    vec3 tinta = vec3(.045,.032,.022); float dorado = 0.; bool claro = dot(base,vec3(.3,.6,.1))>.20;
    float letraMetal = (papel || (claro && !cuero)) ? 0. : 1.;
    if (cuero) {
      float ny = 0.;
      for (int i=0;i<4;i++) { float yb = (i==0?.095:i==1?.180:i==2?.850:.935)*H, dy = (q.y-yb)/.0125, g = exp(-dy*dy); ny += g*dy*1.5; base *= 1.+.18*g; dorado = max(dorado, max(raya(q.y,yb-.026,.0022,e), raya(q.y,yb+.026,.0022,e))); }
      N = normalize(N + vec3(0.,ny,0.));
      if (otro<.55) { pan = step(.215*H,q.y)*step(q.y,.815*H); vec3 tej = otro<.2 ? vec3(.20,.018,.014) : otro<.38 ? vec3(.016,.014,.013) : vec3(.030,.040,.085); base = mix(base, tej*(1.+(m.z-.5)*.8), pan); dorado = max(dorado, max(raya(q.y,.232*H,.0020,e), raya(q.y,.798*H,.0020,e))); }
    } else {
      float mg = otro<.4 ? .10 : otro<.75 ? .15 : .065, l = max(raya(q.y,mg*H,.0035,e), raya(q.y,(1.-mg)*H,.0035,e));
      if (otro>.4) l = max(l, max(raya(q.y,mg*H+.030,.0018,e), raya(q.y,(1.-mg)*H-.030,.0018,e)));
      if (!papel && !hallado && fract(s*41.)<.22) { pan = step(.205*H,q.y)*step(q.y,.835*H); base = mix(base, vec3(.60,.51,.36)*(.9+.2*m.z), pan*.96); letraMetal = 0.; }
      if (letraMetal>.5) dorado = max(dorado,l); else base = mix(base, tinta, l*.8);
    }
    if (hallado) { letraMetal = 0.; tinta = vec3(.9); }
    if (vS.y>=0.) {
      float col = mod(vS.y,4.), fil = floor(vS.y/4.), largo = .57*H, y0 = .23*H, alto = min(vW.x*.80, largo*uCel.y/uCel.x);
      vec2 uv = vec2((q.y-y0)/largo, (vU.x-.5)*vW.x/alto+.5);
      if (uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) {
        float T = texture(uAt, (vec2(col,fil)+uv)*vec2(.25, uCel.y/float(textureSize(uAt,0).y))).r;
        T = smoothstep(.06,.60,T); if (letraMetal>.5) dorado = max(dorado, T); else base = mix(base, tinta, T*.94);
      }
    }
    dorado *= mix(.70,1.,smoothstep(.30,.50,m.z)); base = mix(base, vec3(.95,.62,.24), dorado); metal = dorado*.88; rug = mix(rug,.36,dorado);
    ao = mix(.22,1.,smoothstep(0.,.24,1.-abs(x)))*mix(.45,1.,smoothstep(0.,.09,q.y))*mix(1.,.62,smoothstep(.80,1.05,q.y));
  } else if (vF<1.5) {
    // Canto superior: tapas y, un poco hundido entre ellas, el bloque de páginas.
    float lado = (.5-abs(vU.x-.5))*vW.x, tapa = max(step(lado,.0085), papel ? 0. : step(vZ,.012));
    vec4 m = texture(uMat, vec3(vZ/.5, q.x/.10+s*5., 2.));
    vec3 hojas = vec3(.62,.52,.36)*(.72+.5*fract(s*3.3))*(1.+(m.z-.5)*2.2); if (fract(s*23.)<.12) hojas = mix(hojas, vec3(.75,.47,.16), .7);
    base = mix(hojas*mix(.55,1.,smoothstep(.008,.022,min(lado,vZ))), base, tapa); rug = .8; ao = mix(1.,.35,smoothstep(.05,.40,vZ));
  } else { base *= .7; ao = .35; }
  float som = dist<14. ? sombra(vP, normalize(vN)) : 1.;
  vec3 col = ilumina(vP,N,V,base,rug,metal,ao,som);
  col += vS.z*(vec3(.03,.42,.15)*.42);
  o = vec4(tono(niebla(col,vP)),1.);
}`;
const VS2 = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; uniform mat4 uVP; uniform float uY0; out vec3 vP; out vec3 vN;
void main(){ vec3 w = p; w.y += (uY0+float(gl_InstanceID))*${PASO.toFixed(3)}; vP=w; vN=n; gl_Position=uVP*vec4(w,1.); }`;
const FS2 = `#version 300 es
precision highp float; in vec3 vP; in vec3 vN; out vec4 o; ${COMUN}
void main(){
  vec3 N = normalize(vN), G = N, V = normalize(uCam-vP), arriba = vec3(0.,1.,0.); float r = length(vP.xz), an = atan(vP.z,vP.x)*${R.toFixed(1)};
  vec3 dr = vec3(vP.x,0.,vP.z)/r, t = vec3(-dr.z,0.,dr.x); float ly = vP.y-floor(vP.y/${PASO.toFixed(3)}+.5)*${PASO.toFixed(3)}, piso = floor(vP.y/${PASO.toFixed(3)}+.5);
  bool plano = abs(N.y)>.5, poste = r<${(R - 0.085).toFixed(3)} || (!plano && abs(dot(N,t))>.5);
  vec2 uv = plano ? vec2(an, r*1.) : poste ? vec2(vP.y, abs(dot(N,t))>.5 ? r : an) : vec2(an, vP.y);
  vec4 m = texture(uMat, vec3(uv/1.5+(poste ? vec2(0.) : vec2(piso*.37, piso*.61)), 3.)); vec2 nm = (m.xy*2.-1.)*.55;
  vec3 a = poste ? arriba : t, b = plano ? dr : poste ? (abs(dot(N,t))>.5 ? dr : t) : arriba; N = normalize(N + a*nm.x + b*nm.y);
  if (!plano && !poste && r<${(R - 0.02).toFixed(2)}) N = normalize(N + arriba*clamp((ly-.0075)/.0225,-1.,1.)*.75);
  if (!plano && !poste) { N = normalize(N - G - dr); G = -dr; }
  vec3 madera = mix(vec3(.070,.036,.018), vec3(.235,.135,.072), clamp(m.z*1.45-.22,0.,1.));
  float hondo = mix(1.,.10,smoothstep(${R.toFixed(1)},${(R + FONDO).toFixed(2)},r));
  float som = length(uCam-vP)<14. ? sombra(vP,G) : 1.;
  o = vec4(tono(niebla(ilumina(vP,N,V,madera*mix(1.,.5,step(${(R + 0.3).toFixed(2)},r)),.50,0.,hondo*(G.y<-.5?.45:1.),som*mix(1.,.5,1.-hondo)),vP)),1.);
}`;

const hash = (i) => { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const suave = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

export function colocar({ total, gen }) {
  const a = [], b = [], ini = [0], arco = TAU / TRAMOS, borde = 0.17 / R, genero = [];
  for (const [g, n] of gen) for (let k = 0; k < n; k++) genero.push(g);
  const sueltos = ['#26262d', '#d3c7a8', '#5b3b52', '#83622f', '#2f5673', '#7a2e2b', '#54606b'];
  let anillo = 0, tramo = 0, ang = borde;
  for (let i = 0; ; i++) {
    const h1 = hash(i * 3), h2 = hash(i * 3 + 1), h3 = hash(i * 3 + 2);
    const w = 0.085 + 0.15 * h1 * h1 + 0.03 * h2, alto = 0.66 + 0.34 * h2;
    if (ang + w / R > arco - borde) {
      tramo++; ang = borde;
      if (tramo === TRAMOS) { tramo = 0; anillo++; ini.push(i); if (i >= total && anillo >= MIN_ANILLOS) break; }
    }
    const th = tramo * arco + ang + w / R / 2; ang += w / R + 0.0004;
    a.push(th, anillo * PASO + 0.03, w, alto);
    const h4 = hash(i * 7 + 5);
    b.push(parseInt((h4 < 0.34 ? sueltos[Math.floor(h4 / 0.34 * 7)] : TELA[genero[i % total]] || TELA.otr).slice(1), 16), h3, 0, 0.42 + 0.14 * h1);
  }
  const n = a.length / 4, c = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) c[i * 2] = -1;
  return { a: new Float32Array(a), b: new Float32Array(b), c, ini, n, anillos: anillo };
}
// Con gajos, la cara del lomo y el canto de arriba siguen la curva; sin ellos, una caja.
function caja(gajos = 1) {
  const o = [], quad = (e, n) => { for (const k of [0, 1, 2, 0, 2, 3]) o.push(...e[k], ...n); };
  for (let i = 0; i < gajos; i++) { const x = i / gajos - 0.5, y = (i + 1) / gajos - 0.5; quad([[x, 0, 0], [y, 0, 0], [y, 1, 0], [x, 1, 0]], [0, 0, -1]); }
  for (let i = 0; i < gajos; i++) { const x = i / gajos - 0.5, y = (i + 1) / gajos - 0.5; quad([[x, 1, 0], [y, 1, 0], [y, 1, 1], [x, 1, 1]], [0, 1, 0]); }
  for (const x of [0.5, -0.5]) quad([[x, 0, 0], [x, 1, 0], [x, 1, 1], [x, 0, 1]], [x * 2, 0, 0]);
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

export async function crearTorre(canvas, { datos: url, biblio, alElegir, alSobre, alMoverse, alArrastre, alAltura, quieto = false }) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const movil = matchMedia('(pointer: coarse)').matches || innerWidth < 800;
  const datos = await fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const L = colocar(datos), total = datos.total;
  const programa = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k] = gl.getUniformLocation(p, k); }
    return { p, u };
  };
  const P1 = programa(VS, FS), P2 = programa(VS2, FS2), S1 = programa(VS, FS0), S2 = programa(VS2, FS0);
  const buf = (d, uso = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, uso); return b; };
  const GAJOS = movil ? 6 : 10, dCurvo = caja(GAJOS), bCurvo = buf(dCurvo), bCaja = buf(caja()), bA = buf(L.a), bB = buf(L.b), bC = buf(L.c, gl.DYNAMIC_DRAW);
  const dMueble = mueble(), bM = buf(dMueble);
  const v1 = gl.createVertexArray(), v3 = gl.createVertexArray(); gl.bindVertexArray(v1);
  const atr = (b, loc, n, st, off, div) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, st, off); gl.vertexAttribDivisor(loc, div); };
  atr(bCaja, 0, 3, 24, 0, 0); atr(bCaja, 1, 3, 24, 12, 0); gl.bindVertexArray(v3); atr(bCurvo, 0, 3, 24, 0, 0); atr(bCurvo, 1, 3, 24, 12, 0);
  const desde = (i) => { atr(bA, 2, 4, 16, i * 16, 1); atr(bB, 3, 4, 16, i * 16, 1); atr(bC, 4, 2, 8, i * 8, 1); };
  const v2 = gl.createVertexArray(); gl.bindVertexArray(v2); atr(bM, 0, 3, 24, 0, 0); atr(bM, 1, 3, 24, 12, 0);

  // Materiales (scripts/estante/texturas.py). Mientras bajan, un gris neutro: normal plana y tono medio.
  const mat = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, mat);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(16).fill(128));
  const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, movil ? 2 : 6);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.activeTexture(gl.TEXTURE0);
  const materiales = new Image(); materiales.src = new URL('torre/materiales.webp', import.meta.url).href;
  materiales.decode().then(() => {
    const L0 = 512, c = document.createElement('canvas'); c.width = c.height = L0; const g = c.getContext('2d', { willReadFrequently: true });
    gl.activeTexture(gl.TEXTURE1); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, L0, L0, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (let k = 0; k < 4; k++) { g.drawImage(materiales, 0, -k * L0); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, L0, L0, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(g.getImageData(0, 0, L0, L0).data.buffer)); }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.activeTexture(gl.TEXTURE0); despierta();
  }).catch(() => {});
  // Mapa de sombras de la lámpara.
  const NSOM = movil ? 1024 : 2048, som = gl.createTexture(), fbo = gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, som); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, NSOM, NSOM);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, som, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);

  // Atlas de títulos: 4 columnas de 512×48.
  const AW = 2048, CH = 48, FILAS = movil ? 42 : 85, AH = FILAS * CH, NS = FILAS * 4;
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, AW, AH, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(AW * AH));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 2); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  const pl = document.createElement('canvas'); pl.width = 512; pl.height = CH; const px = pl.getContext('2d', { willReadFrequently: true });
  const dueno = new Int32Array(NS).fill(-1); const hueco = new Map();
  const libros = biblio.libros, libro = (i) => libros[i % total], anilloDe = (i) => Math.floor(L.a[i * 4 + 1] / PASO);
  const ALT0 = OJO, ALT1 = (L.anillos - 1) * PASO + OJO, lim = (x, a, b) => Math.min(b, Math.max(a, x));
  function rotula(s, i) {
    const t0 = libro(i).t, t = t0.replace(/\s*[:;(].*$/, '').trim() || t0;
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
    const an0 = Math.floor(cam.y / PASO), c = []; let nuevos = 0;
    const desde = lim(an0 - 3, 0, L.anillos - 1), hasta = lim(an0 + 4, 0, L.anillos - 1);
    // Los títulos de esta zona se piden según se llega a ella.
    // En pleno vuelo o a toda velocidad no: se bajarían bloques de baldas por las que solo se pasa.
    if (dentro && Math.abs(vy) < 1500 && !(destino && Math.abs(destino.y - cam.alt) > 3)) biblio.tramo?.(L.ini[desde], L.ini[hasta + 1], total);
    for (let r = desde; r <= hasta; r++) for (let i = L.ini[r]; i < L.ini[r + 1]; i++) {
      if (!libro(i)) continue;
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
      dueno[s] = i; hueco.set(i, s); rotula(s, i); fija(i, 0, s); nuevos++;
    }
    if (nuevos) gl.generateMipmap(gl.TEXTURE_2D); return nuevos;
  }
  // ---- Cámara: el scroll la lleva del estante a la torre entera; quien arrastra le suma su desvío (gira, sube);
  // buscar un libro o moverse con el teclado la acerca a ese libro (destino).
  const cam = { x: 0, y: 0, z: 0, f: [1, 0, 0], ang: 0.5, r: 0, alt: 0, pit: 0, fov: 0.8, ox: 0, oy: 0 };
  let p = 0, gira = 0, sube = 0, destino = null, pDestino = 0, sel = -1, sobre = -1, visto = -1, lift = 0, marcados = [], dentro = false, ultimo = 0, vp = null, raf = 0, nitidez = 1, lento = 0;
  let vx = 0, vy = 0, ini = null, giro = 1, conRaton = false, balda = -1;
  const guion = () => {
    const v = innerWidth / innerHeight < 0.9, a = suave(p / 0.3), b = suave((p - 0.24) / 0.46), c = suave((p - 0.66) / 0.34);
    return { ang: 0.32 + a * 0.38 + b * 0.75 + c * 0.55, r: (R - (v ? 2.7 : 2.55)) * (1 - b) - 3.4 * b, alt: 5.55 + b * 0.8 + c * 7, pit: b * (v ? 0.86 : 0.74) + c * 0.36, fov: (v ? 0.95 : 0.74) + b * (v ? 0.4 : 0.46), ox: 0, oy: 0 };
  };
  // Mirando hacia arriba (torre entera) hace falta torre por encima: el tope baja, o se vería solo el cielo.
  const techo = (pit) => Math.max(ALT0, ALT1 - 40 * suave(pit / 0.7));
  const meta = () => {
    if (destino) {
      const v = innerWidth / innerHeight < 0.9, fov = v ? 0.95 : 0.74, h = Math.tan(fov / 2), { izq, abajo, arriba } = destino, as = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      const D = Math.min(10.5, Math.max(1.9, destino.ancho / (2 * h * as * (1 - izq)), destino.alto / (2 * h * (1 - abajo - arriba))) + 0.12);
      return { ang: destino.ang, r: R - D, alt: destino.y, pit: 0, fov, ox: izq, oy: abajo - arriba };
    }
    const m = guion(); m.ang += gira; m.alt = lim(m.alt + sube, ALT0, techo(m.pit)); return m;
  };
  // Mueve la torre lo que se ha movido el dedo, en píxeles: lo que hay bajo él lo sigue. Los topes frenan antes de llegar.
  // El giro va por delante del puntero (`giro`); arriba y abajo, pegado a él.
  function mueve(dx, dy) {
    const wpp = (2 * lim(R - cam.r, 2, 6) * Math.tan(cam.fov / 2)) / Math.max(1, canvas.clientHeight), dang = (-dx * wpp * giro) / R;
    const g = guion(), tope = destino ? ALT1 : techo(g.pit), antes = destino ? destino.y : lim(g.alt + sube, ALT0, tope);
    let dalt = dy * wpp; dalt *= lim(((dalt > 0 ? tope - antes : antes - ALT0) + 0.15) / 2, 0, 1);
    const alt = lim(antes + dalt, ALT0, tope);
    if (destino) { destino.ang += dang; destino.y = alt; } else { gira += dang; sube = alt - g.alt; }
    cam.ang += dang; cam.alt += alt - antes; despierta();
    return alt !== antes;
  }
  // Deja de mirar un libro concreto y vuelve al guion del scroll sin cambiar de sitio.
  function suelta() { if (!destino) return; const m = guion(); gira = destino.ang - m.ang; sube = destino.y - m.alt; destino = null; despierta(); }
  let prim = true;
  // Se dibuja solo mientras algo se mueve; parada, la torre no gasta batería.
  const despierta = () => { if (!raf) { ultimo = performance.now(); raf = requestAnimationFrame(marco); } };
  function marco(t) {
    raf = 0; const dt = lim((t - ultimo) / 1000, 0.002, 0.05); ultimo = t;
    let mov = 0;
    if (!ini && (vx || vy)) { // inercia
      if (!mueve(vx * dt, vy * dt)) vy = 0;
      if (conRaton) alArrastre?.();
      const k = Math.exp(-dt / 0.42); vx *= k; vy *= k; if (Math.hypot(vx, vy) < 12) vx = vy = 0; else mov += 1;
    }
    const m = meta(), k = prim || quieto ? 1 : 1 - Math.exp(-dt * (destino ? (destino.rapido ? 12 : 2.6) : 5.5)); prim = false;
    for (const q of ['ang', 'r', 'alt', 'pit', 'fov', 'ox', 'oy']) { let d = m[q] - cam[q]; if (q === 'ang') d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI; cam[q] += d * k; mov += Math.abs(d * (1 - k)); }
    const vis = sobre >= 0 ? sobre : sel; if (vis >= 0 && vis !== visto) { visto = vis; lift = 0; }
    const alza = vis >= 0 ? 1 : 0; lift = quieto ? alza : lift + (alza - lift) * (1 - Math.exp(-dt * 11)); if (Math.abs(alza - lift) > 0.002) mov += 1;
    // Si el equipo no llega, se baja la resolución antes que la fluidez.
    if (!quieto && dentro) { lento += ((dt > 0.03 ? 1 : 0) - lento) * 0.03; if (lento > 0.6 && nitidez > 0.55) { nitidez -= 0.15; lento = 0; } }
    const b = lim(Math.round((cam.alt - OJO) / PASO), 0, L.anillos - 1); if (b !== balda) { balda = b; alAltura?.(b); }
    dibuja(); if (titulos(quieto ? 999 : (movil ? 7 : 16))) mov += 1;
    if (dentro && mov > 0.0004 && !raf) raf = requestAnimationFrame(marco); // mover ya puede haberlo pedido: dos cadenas se doblarían en cada fotograma
  }
  function dibuja() {
    const dpr = Math.min(devicePixelRatio || 1, movil ? 1.7 : 1.75) * nitidez, W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const ca = Math.cos(cam.ang), sa = Math.sin(cam.ang), cp = Math.cos(cam.pit), sp = Math.sin(cam.pit);
    cam.x = ca * cam.r; cam.z = sa * cam.r; cam.y = cam.alt;
    const f = cam.f = [ca * cp, sp, sa * cp], s = [-sa, 0, ca], u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]];
    const e = [cam.x, cam.y, cam.z], dot = (a) => a[0] * e[0] + a[1] * e[1] + a[2] * e[2];
    const V = new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s), -dot(u), dot(f), 1]);
    const n = 0.05, l = 420, q = 1 / Math.tan(cam.fov / 2), as = W / H;
    vp = { s, u, f, q, as };
    const M = mul(new Float32Array([q / as, 0, 0, 0, 0, q, 0, 0, -cam.ox, -cam.oy, (l + n) / (n - l), -1, 0, 0, (2 * l * n) / (n - l), 0]), V);
    // La lámpara va arriba a la izquierda de quien mira y su mapa cubre lo que se ve del estante.
    const D = Math.min(10, Math.max(1.5, R - cam.r)), uL = suave(cam.pit / 0.7), sol = [0, 1, 2].map((i) => e[i] - s[i] * D * 0.52 + u[i] * D * 0.62 + f[i] * D * 0.1);
    const an0 = Math.max(0, Math.floor(cam.y / PASO)), r0 = Math.max(0, an0 - 9), cerca = movil ? 2 : 3;
    const VS_ = luz(sol, [0, 1, 2].map((i) => e[i] + f[i] * D), Math.min(5.5, D * 1.05 + 0.4));
    const instancias = (P, i, n, vert) => { gl.uniform1f(P.u.uBase, i); desde(i); gl.drawArraysInstanced(gl.TRIANGLES, 0, vert, n); };
    const tramo = (P, a, b, vert) => { a = Math.max(0, a); b = Math.min(L.anillos, b); if (b > a) instancias(P, L.ini[a], L.ini[b] - L.ini[a], vert); };
    const libros1 = (P) => { gl.uniform1f(P.u.uSel, visto); gl.uniform1f(P.u.uLift, lift); };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    if (uL < 0.95) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, NSOM, NSOM); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
      gl.useProgram(S2.p); gl.uniformMatrix4fv(S2.u.uVP, false, VS_); gl.uniform1f(S2.u.uY0, Math.max(0, an0 - 4)); gl.bindVertexArray(v2); gl.drawArraysInstanced(gl.TRIANGLES, 0, dMueble.length / 6, 9);
      gl.useProgram(S1.p); gl.uniformMatrix4fv(S1.u.uVP, false, VS_); libros1(S1); gl.uniform1f(S1.u.uCurva, 1); gl.bindVertexArray(v3); tramo(S1, an0 - 3, an0 + 4, dCurvo.length / 6);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, W, H); const z = suave(cam.pit / 0.5); gl.clearColor(0.03 + 0.858 * z, 0.045 + 0.852 * z, 0.04 + 0.849 * z, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const pon = (P) => { gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, M); gl.uniform3f(P.u.uCam, ...e); gl.uniform3f(P.u.uSol, ...sol); gl.uniformMatrix4fv(P.u.uVS, false, VS_); gl.uniform1i(P.u.uMat, 1); gl.uniform1i(P.u.uSom, 2); gl.uniform1f(P.u.uTap, movil ? 6 : 12); gl.uniform1f(P.u.uLuz, uL); };
    pon(P2); gl.uniform1f(P2.u.uY0, r0); gl.bindVertexArray(v2); gl.drawArraysInstanced(gl.TRIANGLES, 0, dMueble.length / 6, L.anillos + 1 - r0);
    pon(P1); libros1(P1); gl.uniform2f(P1.u.uCel, 512, CH); gl.uniform1i(P1.u.uAt, 0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1f(P1.u.uCurva, 1); gl.bindVertexArray(v3); const c0 = Math.max(r0, an0 - cerca), c1 = an0 + cerca + 1; tramo(P1, c0, c1, dCurvo.length / 6);
    gl.uniform1f(P1.u.uCurva, 0); gl.bindVertexArray(v1); const medio = an0 + (movil ? 14 : 26); tramo(P1, r0, c0, 24); tramo(P1, c1, medio, 24); tramo(P1, medio, L.anillos, 6);
  }
  // Cámara ortográfica de la lámpara: mira a `a` desde `o` y abarca ±m.
  function luz(o, a, m) {
    const nor = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cr = (x, y) => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], dt = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
    const f = nor(a.map((x, i) => x - o[i])), s = nor(cr(f, [0, 1, 0])), u = cr(s, f), lejos = Math.hypot(...a.map((x, i) => x - o[i])) + 5;
    return new Float32Array([s[0] / m, u[0] / m, (2 * f[0]) / lejos, 0, s[1] / m, u[1] / m, (2 * f[1]) / lejos, 0, s[2] / m, u[2] / m, (2 * f[2]) / lejos, 0, -dt(s, o) / m, -dt(u, o) / m, (-2 * dt(f, o)) / lejos - 1, 1]);
  }
  function bajo(x, y) {
    if (!vp) return -1; const b = canvas.getBoundingClientRect(), nx = ((x - b.left) / b.width) * 2 - 1 - cam.ox, ny = 1 - ((y - b.top) / b.height) * 2 - cam.oy;
    const d = [0, 1, 2].map((i) => vp.f[i] + (vp.s[i] * nx * vp.as + vp.u[i] * ny) / vp.q);
    const A = d[0] * d[0] + d[2] * d[2], B = cam.x * d[0] + cam.z * d[2], C = cam.x * cam.x + cam.z * cam.z - R * R, D = B * B - A * C; if (D < 0) return -1;
    const t = (-B + Math.sqrt(D)) / A, yy = cam.y + d[1] * t, r = Math.floor(yy / PASO); if (r < 0 || r >= L.anillos || t > 60) return -1;
    let th = Math.atan2(cam.z + d[2] * t, cam.x + d[0] * t); if (th < 0) th += TAU;
    for (let i = L.ini[r]; i < L.ini[r + 1]; i++) if (Math.abs(L.a[i * 4] - th) < L.a[i * 4 + 2] / R / 2 && yy - r * PASO < L.a[i * 4 + 3] + 0.05) return i;
    return -1;
  }
  // Avisa de la obra de un sitio; si sus títulos aún no han llegado, en cuanto lleguen.
  function conLibro(i, vale, f) {
    if (libro(i)) return f(libro(i));
    biblio.tramo?.(i, i + 1, total)?.then(() => { if (vale() && libro(i)) f(libro(i)); despierta(); });
  }
  function elige(i, dedo) {
    sel = i; despierta();
    if (i < 0) return alElegir?.(null, dedo, -1);
    conLibro(i, () => sel === i, (l) => alElegir?.(l, dedo, i % total));
  }
  // Acerca la cámara a un sitio. Los márgenes son lo que tapa la interfaz, en partes de la pantalla.
  let margen = { izq: 0, abajo: 0, arriba: 0 };
  function ve(i, dedo) {
    sobre = -1; alSobre?.(null); vx = vy = 0; pDestino = p; const th = L.a[i * 4], de = destino ? destino.ang : cam.ang;
    destino = { ang: de + (((th - de + Math.PI) % TAU) + TAU) % TAU - Math.PI, y: anilloDe(i) * PASO + OJO, ancho: 1.6, alto: 1.5, ...margen };
    // De muy lejos, salta hasta unas baldas antes: el vuelo dura lo mismo desde cualquier sitio.
    if (Math.abs(cam.alt - destino.y) > 12) cam.alt = destino.y + Math.sign(cam.alt - destino.y) * 12;
    elige(i, dedo);
  }
  // El sitio de otra balda que queda a la misma altura del giro.
  function vecino(i, filas) {
    const r = lim(anilloDe(i) + filas, 0, L.anillos - 1); let mejor = L.ini[r], d = 9;
    for (let j = L.ini[r]; j < L.ini[r + 1]; j++) { const x = Math.abs(L.a[j * 4] - L.a[i * 4]); if (x < d) { d = x; mejor = j; } }
    return mejor;
  }
  function paso(i, n) { const r = anilloDe(i), a = L.ini[r], m = L.ini[r + 1] - a; return a + (((i - a + n) % m) + m) % m; }
  canvas.addEventListener('keydown', (e) => {
    const k = e.key; if (k === 'Escape') { if (sel >= 0) { e.preventDefault(); elige(-1); } return; }
    const salto = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], PageUp: [0, 5], PageDown: [0, -5], Home: [0, -L.anillos], End: [0, L.anillos] }[k];
    if (!salto || e.altKey || e.ctrlKey || e.metaKey) return; e.preventDefault(); alMoverse?.(); margen = { izq: 0, abajo: 0, arriba: 0 };
    let i = sel;
    if (i < 0 || !destino) { const b = canvas.getBoundingClientRect(); i = bajo(b.left + b.width / 2, b.top + b.height / 2); if (i < 0) i = L.ini[lim(Math.floor(cam.alt / PASO), 0, L.anillos - 1)]; }
    ve(salto[0] ? paso(i, salto[0]) : vecino(i, salto[1]));
  });

  // ---- Arrastre. Con ratón, en cualquier dirección. Con el dedo, a los lados (arriba y abajo pasa la página),
  // salvo en el modo de explorar.
  let libre = false, muestras = [];
  const sobreEn = (i, e) => { if (i === sobre) { if (i >= 0 && libro(i)) alSobre?.(libro(i), e.clientX, e.clientY); return; } sobre = i; despierta(); if (i < 0) return alSobre?.(null); alSobre?.(null); conLibro(i, () => sobre === i, (l) => alSobre?.(l, e.clientX, e.clientY)); };
  canvas.addEventListener('pointerdown', (e) => { if (e.button > 0) return; vx = vy = 0; giro = e.pointerType === 'touch' ? 1.4 : 2; conRaton = e.pointerType !== 'touch'; ini = { x: e.clientX, y: e.clientY, ax: e.clientX, ay: e.clientY, mov: false, id: e.pointerId, dedo: e.pointerType === 'touch' }; muestras = []; });
  canvas.addEventListener('pointermove', (e) => {
    if (ini && e.pointerId === ini.id) {
      if (!ini.mov && Math.hypot(e.clientX - ini.x, e.clientY - ini.y) < 6) return;
      if (!ini.mov) { ini.mov = true; ini.ax = e.clientX; ini.ay = e.clientY; canvas.setPointerCapture?.(e.pointerId); canvas.style.cursor = 'grabbing'; sobreEn(-1, e); alMoverse?.(); }
      const dx = e.clientX - ini.ax, dy = ini.dedo && !libre ? 0 : e.clientY - ini.ay; ini.ax = e.clientX; ini.ay = e.clientY; mueve(dx, dy); if (conRaton) alArrastre?.();
      muestras.push([performance.now(), dx, dy]);
    } else if (e.pointerType === 'mouse') { const i = bajo(e.clientX, e.clientY); sobreEn(i, e); canvas.style.cursor = i >= 0 ? 'pointer' : 'grab'; }
  });
  canvas.addEventListener('pointerleave', (e) => { if (!ini) sobreEn(-1, e); });
  canvas.addEventListener('pointerup', (e) => {
    if (!ini || e.pointerId !== ini.id) return; const d = ini; ini = null;
    if (!d.mov) { const i = bajo(e.clientX, e.clientY); if (i >= 0) elige(i, true); return; }
    canvas.style.cursor = 'grab'; if (quieto) return;
    const t = performance.now(), ult = muestras.filter((m) => t - m[0] < 100); if (ult.length < 2) return;
    const s = Math.max(0.03, (t - ult[0][0]) / 1000); vx = ult.reduce((r, m) => r + m[1], 0) / s; vy = ult.reduce((r, m) => r + m[2], 0) / s;
    const g = lim(Math.hypot(vx, vy) / 1400, 1, 2.5); vx = lim(vx, -4000, 4000); vy = lim(vy * g, -9000, 9000); despierta(); // un golpe fuerte sube o baja más; el giro ya va deprisa
  });
  canvas.addEventListener('pointercancel', () => { ini = null; });

  const marca = (l) => { for (const i of marcados) fija(i, 1, 0); marcados = []; for (const b of l) for (let i = b; i < L.n; i += total) { fija(i, 1, 1); marcados.push(i); } despierta(); };
  return {
    total, anillos: L.anillos, sitios: L.n,
    progreso(v) { if (v === p) return; p = v; if (sobre >= 0) { sobre = -1; alSobre?.(null); } if (destino && Math.abs(p - pDestino) > 0.04) suelta(); if (dentro || quieto) despierta(); },
    activa(v) { if (v === dentro) return; dentro = v; if (v) despierta(); else { vx = vy = 0; ini = null; } },
    marca,
    // Lleva la cámara a la balda `r` (la barra de altura), de cerca y sin cambiar el giro.
    altura(r) {
      vx = vy = 0; pDestino = p; const y = lim(r, 0, L.anillos - 1) * PASO + OJO;
      if (sobre >= 0) { sobre = -1; alSobre?.(null); }
      destino = { ang: cam.ang, izq: 0, abajo: 0, arriba: 0, ...destino, y, ancho: 1.6, alto: 1.5, rapido: true };
      if (Math.abs(cam.alt - y) > 4) cam.alt = y + Math.sign(cam.alt - y) * 4;
      despierta();
    },
    explora(v) { libre = v; vx = vy = 0; canvas.style.touchAction = v ? 'none' : ''; },
    // Lleva la cámara a la obra `id`, en su sitio de verdad.
    ve(id, margenes = margen) { margen = { izq: 0, abajo: 0, arriba: 0, ...margenes }; pDestino = p; ve(id); },
    cierra() { suelta(); margen = { izq: 0, abajo: 0, arriba: 0 }; marca([]); elige(-1); },
    refresca: () => despierta(),
    buscando: () => !!destino,
    // Para las pruebas: dónde está la cámara, qué obra hay en un punto y dónde está el sitio i.
    vista: () => ({ ang: cam.ang, alt: cam.alt, balda: lim(Math.round((cam.alt - OJO) / PASO), 0, L.anillos - 1), anillo: Math.floor(cam.alt / PASO), sel, quieta: !raf }),
    enPunto(x, y) { const i = bajo(x, y); return i < 0 ? null : { sitio: i, obra: i % total, id: libro(i)?.id ?? null }; },
    sitio: (i) => ({ obra: i % total, anillo: anilloDe(i), angulo: L.a[i * 4] }),
  };
}
