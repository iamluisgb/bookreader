// BR-60 · El marcador interno de cita `[[aN]]` no se enseña nunca. Módulo PURO (sin DOM).
//
// Al EDITAR una nota hay que quitarlo de la vista sin perder el enlace: cada marcador se cambia
// por el mismo rótulo que el lector ya ve en el chip («[pág. 45]») y al guardar se deshace el
// cambio. Quien quita el rótulo quita la cita; lo demás vuelve tal como estaba.

const CITE_RE = /\[\[(a\d+)\]\]/g;

// Texto sin marcadores, para donde la cita no pinta nada (tarjetas, pasaje del repaso).
export function stripCites(text) {
  return String(text ?? '')
    .replace(/[ \t]*\[\[a\d+\]\]/g, '')
    .trim();
}

// `tokens` (rótulo → marcador) se acumula mientras dure la edición: si las anclas del libro
// llegan a media edición, los rótulos ya escritos en el borrador siguen valiendo. `labelOf(id)`
// da el rótulo visible; dos citas distintas con el mismo rótulo se numeran.
export function hideCites(text, labelOf, tokens = new Map()) {
  const src = String(text ?? '');
  return src.replace(CITE_RE, (marker, id) => {
    for (const [token, m] of tokens) if (m === marker) return token;
    const label = labelOf(id);
    let token = `[${label}]`;
    for (let i = 2; tokens.has(token) || src.includes(token); i++) token = `[${label} · ${i}]`;
    tokens.set(token, marker);
    return token;
  });
}

export function restoreCites(text, tokens) {
  let out = String(text ?? '');
  for (const [token, marker] of tokens || []) out = out.split(token).join(marker);
  return out;
}
