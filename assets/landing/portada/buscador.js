// Buscador de la biblioteca libre: 47.000 obras en memoria, sin servidor.
// Entiende un mismo autor en varios idiomas (Aristóteles, Aristotle), erratas y palabras a medias.
export const plano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const VACIAS = new Set('a al con de del el en la las lo los of the un una y and by por para obra obras libro libros autor'.split(' '));
// Obras que casi nadie busca por el nombre que llevan en la ficha.
const TITULOS = [['quijote', 'quixote', 'quichotte'], ['odisea', 'odyssey'], ['iliada', 'iliad'], ['biblia', 'bible'], ['eneida', 'aeneid'], ['republica', 'republic'], ['metamorfosis', 'metamorphosis'], ['alicia', 'alice'], ['dracula'], ['frankenstein'], ['hamlet'], ['etica', 'ethics'], ['politica', 'politics'], ['poetica', 'poetics'], ['miserables']];
const SINON = new Map(TITULOS.flatMap((g) => g.map((w) => [w, g])));

// Distancia de edición con intercambio de letras vecinas; se rinde al pasar de `tope`.
export function dista(a, b, tope) {
  if (Math.abs(a.length - b.length) > tope) return tope + 1;
  let p0 = null, p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const f = [i]; let min = i;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1; let v = Math.min(p[j] + 1, f[j - 1] + 1, p[j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p0[j - 2] + 1);
      f[j] = v; if (v < min) min = v;
    }
    if (min > tope) return tope + 1; p0 = p; p = f;
  }
  return p[b.length];
}

export function crearBuscador(libros = [], lengua = 'es') { // `lengua`: la que sale primero
  const titulos = [], autores = [], claves = [], porNombre = new Map(); let vocab = null;
  // Los ficheros pueden llegar en cualquier orden: `desde` es el sitio de su primera obra.
  function carga(texto, idioma, desde = libros.length) {
    const l = texto.split('\n'), n = Number(l[0]), aqui = [];
    for (let i = 1; i <= n; i++) {
      const [nombre, otras] = l[i].split('\t'); let k = porNombre.get(nombre);
      if (k === undefined) { k = autores.length; porNombre.set(nombre, k); autores.push({ nombre, n: 0 }); claves.push(` ${plano(nombre)} ${otras || ''} `); }
      else if (otras && !claves[k].includes(` ${otras} `)) claves[k] += `${otras} `;
      aqui.push(k);
    }
    for (let i = n + 1; i < l.length; i++) { const [id, t, a, g] = l[i].split('\t'); const k = aqui[Number(a)], j = desde + i - n - 1; libros[j] = { id, t, a: autores[k].nombre, k, g: g || idioma }; autores[k].n++; titulos[j] = ` ${plano(t)} `; }
    vocab = null;
  }
  const palabras = () => {
    if (vocab) return vocab; vocab = new Map(); const mete = (s, peso) => { for (const w of s.split(' ')) if (w.length > 3) vocab.set(w, (vocab.get(w) || 0) + peso); };
    claves.forEach((c, i) => mete(c, 3 + autores[i].n)); titulos.forEach((t) => mete(t, 1)); return vocab;
  };
  function parecida(w) {
    const tope = w.length < 4 ? 0 : w.length < 8 ? 1 : 2; let mejor = null, nota = 1e9; if (!tope) return null;
    for (const [v, peso] of palabras()) { const d = Math.min(dista(w, v, tope), v.length > w.length ? dista(w, v.slice(0, w.length), tope) + 0.6 : 9); if (d > tope) continue; const s = d * 10 + (v[0] === w[0] ? 0 : 6) - Math.min(8, Math.log2(peso)); if (s < nota) { nota = s; mejor = v; } }
    return mejor;
  }
  // Una palabra vale si empieza una palabra del título o del autor; entera, puntúa más.
  function pasa(tokens, frase) {
    const formas = tokens.map((w) => SINON.get(w) || [w]);
    const deAutor = claves.map((c) => formas.map((f) => (f.some((w) => c.includes(` ${w} `)) ? 2 : f.some((w) => c.includes(` ${w}`)) ? 1 : 0)));
    const r = [];
    for (let i = 0; i < libros.length; i++) {
      const b = libros[i]; if (!b) continue; const t = titulos[i], da = deAutor[b.k]; let s = 0, todoA = true, vale = true;
      for (let j = 0; j < formas.length; j++) {
        const a = da[j], f = formas[j], e = f.some((w) => t.includes(` ${w} `)) ? 2 : f.some((w) => t.includes(` ${w}`)) ? 1 : 0;
        if (!a && !e) { vale = false; break; } if (!a) todoA = false; s += Math.max(a, e) * 6;
      }
      if (!vale) continue; const corto = t.trim().replace(/^(el|la|los|las|the|un|una) /, '');
      if (todoA) s += 34; if (corto === frase || t.trim() === frase) s += 60; else if (corto.startsWith(`${frase} `)) s += 30;
      if (b.g === lengua) s += 40; s -= Math.min(8, t.length / 14); r.push([s, i]);
    }
    return r.sort((x, y) => y[0] - x[0] || x[1] - y[1]).map((x) => x[1]);
  }
  function buscar(q) {
    let tokens = plano(q).split(' ').filter(Boolean); const utiles = tokens.filter((w) => !VACIAS.has(w)); if (utiles.length) tokens = utiles;
    const nada = { r: [], idiomas: [], autores: [], corregido: '' }; if (tokens.join('').length < 2) return nada;
    let r = pasa(tokens, tokens.join(' ')), corregido = '';
    if (!r.length) {
      const c = tokens.map((w) => (claves.some((x) => x.includes(` ${w}`)) || titulos.some((x) => x?.includes(` ${w}`)) ? w : parecida(w) || w));
      if (c.join() !== tokens.join()) { r = pasa(c, c.join(' ')); if (r.length) { tokens = c; corregido = c.join(' '); } }
    }
    const cuenta = new Map(); for (const i of r) cuenta.set(libros[i].g, (cuenta.get(libros[i].g) || 0) + 1);
    // Autores que encajan con lo escrito, para afinar cuando hay más de uno.
    const au = []; claves.forEach((c, k) => { if (tokens.every((w) => c.includes(` ${w}`))) au.push(autores[k]); });
    if (corregido && au.length) corregido = au.slice().sort((x, y) => y.n - x.n)[0].nombre;
    return { r, corregido, idiomas: [...cuenta].sort((x, y) => (y[0] === lengua) - (x[0] === lengua) || y[1] - x[1]), autores: au.sort((x, y) => y.n - x.n).slice(0, 5) };
  }
  return { carga, buscar, libros };
}
