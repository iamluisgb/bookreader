// Lo que cambia entre la portada en español (/es/) y en inglés (/): textos que pone el código, datos y fotos.
// El resto del texto vive en cada HTML. Una clave nueva va en los dos idiomas (lo comprueba un test).
const nombraEn = (() => { let d; return (g) => { try { d ||= new Intl.DisplayNames(['en'], { type: 'language' }); return d.of(g) || g; } catch { return g; } }; })();
const ES = { es: 'castellano', en: 'inglés', fr: 'francés', de: 'alemán', it: 'italiano', pt: 'portugués', fi: 'finés', nl: 'neerlandés', hu: 'húngaro', ca: 'catalán', el: 'griego', la: 'latín', sv: 'sueco', da: 'danés', no: 'noruego', eo: 'esperanto', zh: 'chino', ja: 'japonés', tl: 'tagalo', pl: 'polaco', gl: 'gallego', cs: 'checo', ru: 'ruso', cy: 'galés', af: 'afrikáans', fy: 'frisón', is: 'islandés', ro: 'rumano', sl: 'esloveno', bg: 'búlgaro', sr: 'serbio', he: 'hebreo' };
const TEXTOS = {
  es: {
    explica: [
      'Que el azar también cuenta. Cajal admite que hay suerte en la ciencia, y añade que a veces le toca a quien nadie esperaba.',
      'Que tu cerebro no viene terminado. Con voluntad y trabajo le vas dando forma tú, como un escultor a su pieza.',
      'Una comparación del campo. «Mies» es el cereal maduro: hasta una tierra pobre da mucha cosecha si se cultiva y se abona. Esa tierra es «el peor dotado».',
    ],
    queda: 'escultor de su propio cerebro', // lo último que se borra del párrafo
    numeros: 'es-ES', idioma: (g) => ES[g] || g, torre: 'torre', catalogo: 'muestra/', capas: 'capas/', pausar: 'Pausar', reanudar: 'Reanudar', pausarAnim: 'Pausar la animación', reanudarAnim: 'Reanudar la animación', estante: 'estante/',
    explorar: 'Explorar', salir: 'Salir de explorar', pistaRaton: 'Arrastra para recorrerla', pistaDedo: 'Desliza a los lados para girar', altura: 'Altura en la torre', balda: (n, t) => `Balda ${n} de ${t}`, torreAria: 'Torre de libros: un lomo por cada obra del catálogo. Flechas para moverte, Intro para leer.',
    leer: 'Leer', leerLibro: (t) => `Leer ${t}`, buscando: 'Buscando…', sinLista: 'No se pudo cargar la lista. Prueba otra vez en un momento.',
    nada: (v) => `Nada con «${v}».`, hay: (n, uno, v) => `${n} ${uno ? 'libro' : 'libros'} con «${v}»`, todos: 'todos',
    porQue: 'Solo hay obras libres de derechos: si el autor murió hace menos de 80 años, casi seguro que no está. Prueba con otro título o con el apellido.',
    parecido: (v) => `No hay nada con «${v}». Esto es lo más parecido.`,
    acierto: 'tierra', bien: 'Te acordabas.', bienMirando: 'Ahora sí.', mal: 'Se te había ido.',
    porQueBien: 'Acabas de hacer una de las cosas que mejor funcionan: sacarlo de la memoria. Falta repetirlo antes de que se borre.',
    porQueMal: { barro: 'El escultor también sale en el párrafo, pero para otra cosa.', loteria: 'La lotería también sale en el párrafo, pero para hablar de la suerte.', musculo: 'El músculo no sale en el párrafo, aunque suene bien.' },
    eraEsto: ' Lo leíste hace un momento. Era esto:', vuelveDesde: 'Consideremos', clave: 'tierras pobres, pero bien cultivadas y abonadas,',
    reto: 'https://bookreader.raiatech.com/es/?reto=1', retoTexto: 'Lee un párrafo y dime si lo recuerdas dos minutos después.', copiado: 'Enlace copiado. Pégaselo a quien quieras.', copia: (u) => `Copia este enlace: ${u}`,
    malEmail: 'Ese email no parece correcto.', hecho: 'Hecho. Te escribiremos una vez, cuando salga Plus.', fallo: 'No se pudo guardar. Inténtalo en un minuto.',
  },
  en: {
    explica: [
      'Old furniture and junk, the kind of thing that ends up in an attic. Holmes means facts you pick up and never use.',
      'Walls that stretch. Holmes says the room does not grow to fit whatever you bring in, so you have to choose.',
      'Here Holmes is wrong. Memory does not fill up like a room: what fades is mostly what you never go back to. That is what review is for.',
    ],
    queda: 'a little empty attic',
    numeros: 'en-US', idioma: nombraEn, torre: 'torre-en', catalogo: 'samples/', capas: 'capas-en/', pausar: 'Pause', reanudar: 'Resume', pausarAnim: 'Pause the animation', reanudarAnim: 'Resume the animation', estante: 'estante-en/',
    explorar: 'Explore', salir: 'Stop exploring', pistaRaton: 'Drag to look around', pistaDedo: 'Swipe sideways to turn', altura: 'Height in the tower', balda: (n, t) => `Shelf ${n} of ${t}`, torreAria: 'Tower of books: one spine for every work in the catalogue. Arrow keys to move, Enter to read.',
    leer: 'Read', leerLibro: (t) => `Read ${t}`, buscando: 'Searching…', sinLista: 'The list didn’t load. Try again in a moment.',
    nada: (v) => `Nothing for “${v}”.`, hay: (n, uno, v) => `${n} ${uno ? 'book' : 'books'} for “${v}”`, todos: 'all',
    porQue: 'Only works free of copyright are here, so most books by recent authors are missing. Try another title, or the author’s last name.',
    parecido: (v) => `Nothing for “${v}”. This is the closest match.`,
    acierto: 'attic', bien: 'You remembered.', bienMirando: 'Now you have it.', mal: 'It had slipped away.',
    porQueBien: 'You just did one of the things that works best: pulling it out of your own memory. What’s left is doing it again before it fades.',
    porQueMal: { elastic: 'Elastic walls are in the paragraph, but that is the idea Holmes calls a mistake.', library: 'There is no library in the paragraph, though it sounds right.', workshop: 'There is no workshop in the paragraph, though it would suit him.' },
    eraEsto: ' You read it a moment ago. It was this:', vuelveDesde: 'I consider', clave: 'a little empty attic,',
    reto: 'https://bookreader.raiatech.com/?lang=en&reto=1', retoTexto: 'Read one paragraph, and tell me if you remember it two minutes later.', copiado: 'Link copied. Send it to anyone.', copia: (u) => `Copy this link: ${u}`,
    malEmail: 'That email doesn’t look right.', hecho: 'Done. We’ll write once, when Plus is out.', fallo: 'Couldn’t save it. Try again in a minute.',
  },
};
export const LENGUA = document.documentElement.lang === 'es' ? 'es' : 'en';
export const T = TEXTOS[LENGUA];
