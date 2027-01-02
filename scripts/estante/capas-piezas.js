// Piezas que la web mueve en «capas»: la hoja sin nada encima, la frase marcada, la nota, las dos caras de la tarjeta y el rotulador.
// Se recortan de cuatro fotogramas de capas.py, enderezadas con su misma cámara (assets/…/capas-escena.js).
// uso: node capas-piezas.js <plantilla con NN>   p. ej.  node capas-piezas.js ./f_c_NN.png
//      (LENG=en: las de capas-en/).
const L = require('./navegador.js'), fs = require('fs'), path = require('path');
const LENG = process.env.LENG === 'en' ? 'en' : 'es', D = `${__dirname}/../../assets/landing/portada/capas${LENG === 'en' ? '-en' : ''}/`, W = 2200;
const foto = (n) => { const f = process.argv[2].replace('NN', String(n).padStart(2, '0')); return `data:image/${path.extname(f).slice(1)};base64,${fs.readFileSync(f).toString('base64')}`; };
const p = (n) => (n - 1) / 35;
// La mesa debajo del fotograma: así no quedan agujeros donde el recorte tomó por mesa algo de su mismo color.
const mesa = `data:image/webp;base64,${fs.readFileSync(D + 'ancha-mesa.webp').toString('base64')}`;
const compuesta = (n, estilo) => `<div style="position:absolute;width:${W / 2}px;height:${Math.round(W * 0.72)}px;overflow:hidden;${estilo}"><img src="${mesa}" style="position:absolute;left:${-W / 2}px;top:0;width:${W}px"><img src="${foto(n)}" style="position:absolute;left:0;top:0;width:100%"></div>`;
const cargadas = () => Promise.all([...document.images].map((i) => i.decode()));
// La homografía del revés: de la foto (recortada a su mitad derecha) a la pieza.
const inversa = ([a, b, c]) => {
  const x = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], f = [x(b, c), x(c, a), x(a, b)], det = a[0] * f[0][0] + a[1] * f[0][1] + a[2] * f[0][2];
  const col = [0, 1, 2].map((j) => [f[0][j] / det, f[1][j] / det, f[2][j] / det]);
  col[2] = col[2].map((v, i) => v + col[0][i] * W / 2); return col.map((c) => c.map((v) => v / col[2][2]));
};
// El casco convexo de una nube de puntos (en una lista, para pintar varios de una vez).
const cruz = (o, a, c) => (a[0] - o[0]) * (c[1] - o[1]) - (a[1] - o[1]) * (c[0] - o[0]);
const media = (l) => { const h = []; for (const q of l) { while (h.length > 1 && cruz(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
const aros = (puntos) => { const ps = [...puntos].sort((a, c) => a[0] - c[0] || a[1] - c[1]); return [[...media(ps), ...media([...ps].reverse())]]; };
(async () => {
  const E = await import('../../assets/landing/portada/capas-escena.js'), b = await L.abre(), g = await b.newPage();
  const webp = async (nombre, png, q = 0.86) => {
    const d = await g.evaluate(async ([a, q]) => { const i = new Image(); i.src = 'data:image/png;base64,' + a; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', q).split(',')[1]; }, [png.toString('base64'), q]);
    fs.writeFileSync(D + nombre + '.webp', Buffer.from(d, 'base64')); console.log(nombre, Buffer.from(d, 'base64').length);
  };
  const recorta = async (nombre, n, plano, w, h, radio = 0) => {
    w = Math.round(w); h = Math.round(h); await g.setViewportSize({ width: w, height: h });
    await g.setContent(`<body style="margin:0;background:transparent"><div style="width:${w}px;height:${h}px;overflow:hidden;border-radius:${radio}px;position:relative">${compuesta(n, `left:0;top:0;transform-origin:0 0;transform:${E.matriz(inversa(E.homografia(plano, W)))}`)}</div>`);
    await g.evaluate(cargadas); await webp(nombre, await g.screenshot({ omitBackground: true }));
  };
  // En el primer fotograma el rotulador puede asomar ya por la derecha: su silueta se tapa con la del
  // fotograma 12, que ahí tiene la hoja y la mesa sin nada encima.
  const asoma = E.siluetaRotulador(0, LENG, W).map(([x, y]) => [x - W / 2, y]);
  const cx = asoma.reduce((s, q) => s + q[0], 0) / asoma.length, cy = asoma.reduce((s, q) => s + q[1], 0) / asoma.length;
  const hoja = await g.evaluate(async ([a, b, zonas]) => {
    const [i, j] = await Promise.all([a, b].map(async (src) => { const m = new Image(); m.src = src; await m.decode(); return m; }));
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0);
    x.beginPath(); for (const z of zonas) { z.forEach(([px, py], n) => (n ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); }
    x.clip(); x.clearRect(0, 0, c.width, c.height); x.drawImage(j, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', 0.7).split(',')[1];
  }, [foto(1), foto(12), aros(asoma.map(([x, y]) => [x + (x - cx) * 0.04 + Math.sign(x - cx) * 6, y + (y - cy) * 0.12 + Math.sign(y - cy) * 6]))]);
  fs.writeFileSync(D + 'hoja.webp', Buffer.from(hoja, 'base64'));
  const marca = E.marca(LENG); await recorta('marca', 12, marca, marca.w, marca.h);
  await recorta('nota', 12, E.pose(p(12), LENG).nota, E.NOTA[0] * E.PXCM, (E.NOTA[1] - 0.22) * E.PXCM); // el pie levanta un poco: fuera lo que asoma de la hoja
  for (const [nombre, n] of [['cara', 30], ['dorso', 36]]) await recorta(nombre, n, E.pose(p(n), LENG).carta[nombre], E.CARTA[0] * E.PXCM, E.CARTA[1] * E.PXCM, 0.85 * E.PXCM);
  // El rotulador no es plano: se recorta su silueta tal cual.
  const [casco] = aros(E.siluetaRotulador(p(3), LENG, W).map(([x, y]) => [x - W / 2, y]));
  const x0 = Math.floor(Math.min(...casco.map((q) => q[0]))), y0 = Math.floor(Math.min(...casco.map((q) => q[1]))), w = Math.ceil(Math.max(...casco.map((q) => q[0]))) - x0, h = Math.ceil(Math.max(...casco.map((q) => q[1]))) - y0;
  await g.setViewportSize({ width: w, height: h });
  await g.setContent(`<body style="margin:0;background:transparent"><div style="width:${w}px;height:${h}px;position:relative;overflow:hidden;clip-path:polygon(${casco.map(([x, y]) => `${x - x0}px ${y - y0}px`)})">${compuesta(3, `left:${-x0}px;top:${-y0}px`)}</div>`);
  await g.evaluate(cargadas); await webp('rotulador', await g.screenshot({ omitBackground: true }));
  const en = E.pose(p(3), LENG).rot, f = (q) => q.map((v) => +v.toFixed(2));
  // Para ROTULADOR, en capas-escena.js.
  console.log('ROTULADOR.' + LENG, JSON.stringify({ x: x0 + W / 2, y: y0, w, h, punta: f(E.proyecta(en.tip, W)), fin: f(E.proyecta(en.fin, W)) }));
  await b.close();
})();
