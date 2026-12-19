// Qué direcciones (`/@<handle>/`) se pueden coger (MON7): la forma, las reservadas y las palabras
// bloqueadas. Lógica pura, sin D1.

export const HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;   // 3-30, sin guion al borde
// Rutas del sitio y nombres que no se dan: no se puede publicar como «app» ni como la marca.
export const RESERVED = new Set(['app', 'api', 'assets', 'es', 'en', 'help', 'blog', 'docs', 'why', 'privacy',
  'terms', 'samples', 'anki', 'admin', 'root', 'www', 'mail', 'support', 'soporte', 'hola', 'about', 'login',
  'signup', 'settings', 'mcp', 'sync', 'static', 'perfil', 'profile', 'bookreader', 'raiatech', 'official',
  'u', 's', 'null', 'undefined']);

// Palabras que no se dan como dirección. Se comparan ENTERAS (cada trozo entre guiones, y trozos
// seguidos juntos), nunca como subcadena: «computadora» lleva «puta» y «scunthorpe» lleva «cunt».
// Fuera a propósito, porque también son nombres o palabras corrientes: kike, dick, concha, verga,
// moro, isis, zorra, polla, cono (no se distingue de «coño»), ano (ni de «año»), rape (el pescado).
// Lo que se cuele se denuncia y se retira a mano.
const BLOCKED = new Set([
  // español
  'puta', 'puto', 'putita', 'putito', 'puton', 'hijoputa', 'putamadre', 'hijueputa', 'malparido', 'malparida',
  'mierda', 'cabron', 'cabrona', 'pendejo', 'pendeja', 'maricon', 'maricona', 'marica', 'mariconazo', 'bollera',
  'travelo', 'sudaca', 'negrata', 'moromierda', 'subnormal', 'mongolo', 'follar', 'follador', 'folladora', 'joder',
  'chingar', 'chingada', 'culo', 'tetas', 'pene', 'porno', 'pornografia', 'violador', 'pederasta', 'pedofilo',
  'pedofilia', 'terrorista', 'nazi', 'neonazi', 'hitler',
  // inglés
  'shit', 'bullshit', 'bitch', 'cunt', 'whore', 'slut', 'asshole', 'arsehole', 'motherfucker', 'bastard', 'wanker',
  'twat', 'cocksucker', 'blowjob', 'dildo', 'penis', 'vagina', 'porn', 'pussy', 'nigger', 'nigga', 'fag', 'faggot',
  'tranny', 'retard', 'chink', 'gook', 'spic', 'wetback', 'rapist', 'pedo', 'pedophile', 'paedophile', 'kkk',
  'heilhitler', 'siegheil', 'terrorist',
]);
// Raíces que no aparecen dentro de ninguna palabra corriente: estas sí valen en cualquier sitio.
const BLOCKED_STEMS = ['fuck', 'hijodeput', 'gilipoll'];

const LEET = { 0: 'o', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g' };
const plain = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Las lecturas de un trozo: con los dígitos como letras (el 1 es «i» o «l»), y sin los dígitos de los
// bordes («puta2001»). Un trozo sin ninguna letra es un número, no una palabra disfrazada.
function readings(s) {
  if (!/[a-z]/.test(s)) return [];
  const out = new Set();
  for (const v of [s, s.replace(/^\d+|\d+$/g, '')]) {
    const w = v.replace(/[0345789]/g, (d) => LEET[d]);
    out.add(w.replace(/1/g, 'i')).add(w.replace(/1/g, 'l'));
  }
  return [...out];
}
const isBlocked = (w) => BLOCKED.has(w) || (w.endsWith('s') && BLOCKED.has(w.slice(0, -1))) || (w.endsWith('es') && BLOCKED.has(w.slice(0, -2)));

// ¿Esta dirección no se da? Vale también con el nombre tal cual («Cabrón»), no solo ya en a-z0-9-.
export function blockedHandle(handle) {
  const parts = plain(handle).split(/[^a-z0-9]+/).filter(Boolean);
  const whole = readings(parts.join(''));
  // Las reservadas, solo si son la dirección ENTERA disfrazada («b00k-reader», «adm1n»); de cuatro
  // letras o más, que las cortas chocan con cualquier cosa.
  if (whole.some((w) => (w.length >= 4 && RESERVED.has(w)) || BLOCKED_STEMS.some((x) => w.includes(x)))) return true;
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j <= parts.length; j++) {
      if (readings(parts.slice(i, j).join('')).some(isBlocked)) return true;   // «p-u-t-a»
    }
  }
  return false;
}
