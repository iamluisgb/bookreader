// Biblioteca libre de /samples/ y /es/muestra/: buscador con géneros y filtros sobre
// assets/muestra/catalogo.json (índice) + catalogo-es.json (estantería curada) y
// catalogo-completo.json (el resto del fondo, 3,5 MB que se piden en segundo plano).
// Cada resultado abre la app con `?sample=<id>&t=<título>`: samples.js baja el libro de su fuente
// y usa el título solo para el aviso.
// El estado (búsqueda, género, filtros y orden) vive en la URL: una búsqueda se comparte y al
// volver del lector sigue ahí.
// Sin dependencias; todo el texto del catálogo entra con textContent, nunca como HTML.
(function () {
  var root = document.getElementById('libre');
  if (!root) return;
  var ES = document.documentElement.lang === 'es';
  var LANG = ES ? 'es' : 'en';
  var base = root.getAttribute('data-base') || '../';
  var L = ES
    ? {
        alsoIn: { en: 'También en inglés', es: 'También en español' },
        read: 'Leer',
        more: 'Ver {n} más',
        none: 'Nada coincide con «{q}».',
        noneFiltro: 'Nada coincide con estos filtros.',
        count: '{n} libros',
        countOne: '1 libro',
        countQ: '{n} libros para «{q}»',
        countQOne: '1 libro para «{q}»',
        err: 'No se pudo cargar el catálogo.',
        lang: 'Idioma',
        era: 'Época',
        src: 'Edición',
        sort: 'Orden',
        all: 'Todos',
        fic: 'Ficción',
        nofic: 'No ficción',
        clear: 'Quitar filtros',
        byAuthor: 'Más de {a}',
        fondo: 'Cargar las {n} obras restantes',
        loading: 'Cargando el resto del fondo…',
        sindato: 'sin dato',
      }
    : {
        alsoIn: { en: 'Also in English', es: 'Also in Spanish' },
        read: 'Read',
        more: 'Show {n} more',
        none: 'Nothing matches “{q}”.',
        noneFiltro: 'Nothing matches these filters.',
        count: '{n} books',
        countOne: '1 book',
        countQ: '{n} books for “{q}”',
        countQOne: '1 book for “{q}”',
        err: 'The catalogue could not be loaded.',
        lang: 'Language',
        era: 'Period',
        src: 'Edition',
        sort: 'Sort',
        all: 'All',
        fic: 'Fiction',
        nofic: 'Non-fiction',
        clear: 'Clear filters',
        byAuthor: 'More by {a}',
        fondo: 'Load the remaining {n} works',
        loading: 'Loading the rest of the shelf…',
        sindato: 'not dated',
      };
  var NUM = ES ? 'es' : 'en';
  var PAGE = 24;
  var LANGNAME = ES
    ? { en: 'Inglés', es: 'Español', fr: 'Francés', de: 'Alemán', it: 'Italiano', nl: 'Neerlandés', pt: 'Portugués', fi: 'Finés', sv: 'Sueco', hu: 'Húngaro', el: 'Griego', la: 'Latín', da: 'Danés', ru: 'Ruso', pl: 'Polaco', cs: 'Checo', ca: 'Catalán', gl: 'Gallego', eu: 'Euskera', no: 'Noruego', ja: 'Japonés', zh: 'Chino', he: 'Hebreo', ro: 'Rumano', bg: 'Búlgaro', sl: 'Esloveno', et: 'Estonio', is: 'Islandés', ga: 'Irlandés', cy: 'Galés', eo: 'Esperanto', sr: 'Serbio', af: 'Afrikáans', tl: 'Tagalo', fy: 'Frisón', fa: 'Persa' }
    : { en: 'English', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian', nl: 'Dutch', pt: 'Portuguese', fi: 'Finnish', sv: 'Swedish', hu: 'Hungarian', el: 'Greek', la: 'Latin', da: 'Danish', ru: 'Russian', pl: 'Polish', cs: 'Czech', ca: 'Catalan', gl: 'Galician', eu: 'Basque', no: 'Norwegian', ja: 'Japanese', zh: 'Chinese', he: 'Hebrew', ro: 'Romanian', bg: 'Bulgarian', sl: 'Slovenian', et: 'Estonian', is: 'Icelandic', ga: 'Irish', cy: 'Welsh', eo: 'Esperanto', sr: 'Serbian', af: 'Afrikaans', tl: 'Tagalog', fy: 'Frisian', fa: 'Persian' };
  // Géneros: el vocabulario común de scripts/catalogo-generos.mjs. Una obra, un género, así que
  // los contadores de los botones suman el total. [español, inglés]
  var GEN = {
    nov: ['Novela', 'Novels'], cue: ['Cuentos y relatos', 'Short stories'], poe: ['Poesía', 'Poetry'],
    tea: ['Teatro', 'Drama'], cf: ['Ciencia ficción y fantasía', 'Science fiction & fantasy'],
    mis: ['Misterio y policiaca', 'Mystery & crime'], ter: ['Terror', 'Horror'], ave: ['Aventuras', 'Adventure'],
    inf: ['Infantil y juvenil', 'Children & young adult'], mit: ['Mitos, leyendas y fábulas', 'Myths, legends & fables'],
    hum: ['Humor y sátira', 'Humour & satire'], lit: ['Otra literatura', 'Other literature'],
    bio: ['Biografías y memorias', 'Biography & memoir'], his: ['Historia', 'History'], via: ['Viajes', 'Travel'],
    fil: ['Filosofía', 'Philosophy'], rel: ['Religión', 'Religion'], ens: ['Ensayo y crítica', 'Essays & criticism'],
    cie: ['Ciencia y técnica', 'Science & technology'], soc: ['Sociedad y política', 'Society & politics'],
    art: ['Arte y música', 'Art & music'], len: ['Lengua y consulta', 'Language & reference'],
    pro: ['Informática', 'Computing'],
  };
  var FICCION = ['nov', 'cue', 'poe', 'tea', 'cf', 'mis', 'ter', 'ave', 'inf', 'mit', 'hum', 'lit'];
  var NOFICCION = ['bio', 'his', 'via', 'fil', 'rel', 'ens', 'cie', 'soc', 'art', 'len', 'pro'];
  function genLabel(g) { var e = GEN[g] || GEN.lit; return e[ES ? 0 : 1]; }
  var SRCN = { se: 'Standard Ebooks', pg: 'Project Gutenberg', el: 'Elejandría', ws: 'Wikisource', tec: ES ? 'Técnicos con licencia abierta' : 'Open-licence technical' };

  var input = root.querySelector('input[type="search"]');
  var list = root.querySelector('.lib-list');
  var status = root.querySelector('.lib-status');
  var moreBtn = root.querySelector('.lib-more');
  var facetBox = root.querySelector('.lib-facets');
  var genBox = root.querySelector('.lib-genres');
  var all = [];
  var portada = [];
  var filtro = { gen: '', lang: '', era: '', src: '' };
  var orden = '';
  var shown = PAGE;
  var restoPedido = false;
  var reintentado = false;
  var fondoPendiente = 0;

  function fmt(s, p) { return s.replace(/\{(\w+)\}/g, function (_, k) { return p[k]; }); }
  // Sin acentos, sin mayúsculas y con la puntuación como espacio: «“We”», «D'Artagnan» y
  // «Ruy-Blas» se encuentran escribiendo las palabras sin más.
  function fold(s) {
    return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñç]+/g, ' ').trim();
  }
  // Huellas de búsqueda, puestas en el único sitio donde entran filas (también las del fondo): un
  // campo que el filtro lee y nadie asigna mata render() sin dejar rastro en la página.
  // formas: autores con la ficha sucia («BCE- BCE Aristotle») o con otro nombre en otro idioma;
  // scripts/torre-libros.mjs → [nombre en español, nombre limpio, otras formas].
  var formas = {};
  function claveAutor(s) {
    return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  function ponerClave(b) {
    var f = formas[claveAutor(b.author)], otras = '';
    if (f) { f = f.split('|'); otras = ' ' + (ES ? f[1] || '' : f[0]) + ' ' + (f[2] || ''); b.author = (ES ? f[0] : f[1] || f[0]); }
    b.ft = ' ' + fold(b.title) + ' ';
    b.fa = ' ' + fold(b.author + otras) + ' ';
    b.key = b.ft + b.fa;
    return b;
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // Época = siglo de nacimiento del autor. Los años a.C. tienen su propio tramo.
  function epoca(y) {
    if (y === null || y === undefined) return L.sindato;
    if (y < 0) return ES ? 'Antigüedad (a.C.)' : 'Antiquity (BC)';
    if (y < 1600) return ES ? 'antes de 1600' : 'before 1600';
    if (y < 1700) return ES ? 'siglo XVII' : '17th century';
    if (y < 1800) return ES ? 'siglo XVIII' : '18th century';
    if (y < 1850) return ES ? 'siglo XIX (1800-1849)' : '19th century (1800–1849)';
    if (y < 1900) return ES ? 'fin del XIX (1850-1899)' : 'late 19th (1850–1899)';
    return ES ? 'siglo XX' : '20th century';
  }

  // ── búsqueda ──────────────────────────────────────────────────────────────────────────
  // Cada palabra de la consulta tiene que estar en el título o en el autor, en cualquier orden
  // («cervantes quijote» encuentra «Don Quijote», de Cervantes). Las que se escriben enteras
  // puntúan más que las que solo son un trozo; título y autor pesan lo mismo, porque «austen» busca
  // sus novelas antes que los libros sobre ella, y eso lo desempata lo destacado.
  var consulta = { q: '', toks: [] };
  function prepararConsulta() {
    var q = fold(input.value);
    consulta = { q: q, toks: q ? q.split(' ') : [] };
  }
  function puntua(b) {
    var toks = consulta.toks;
    if (!toks.length) return 1;
    var s = 0;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (b.key.indexOf(t) === -1) return 0;
      if (b.ft.indexOf(' ' + t + ' ') !== -1) s += 6;
      else if (b.ft.indexOf(' ' + t) !== -1) s += 4;
      else if (b.fa.indexOf(' ' + t + ' ') !== -1) s += 6;
      else if (b.fa.indexOf(' ' + t) !== -1) s += 4;
      else s += 1;
    }
    var q = ' ' + consulta.q + ' ';
    if (b.ft === q) s += 40;
    else if (b.ft.indexOf(q) === 0) s += 20;
    else if (b.ft.indexOf(q) !== -1) s += 10;
    if (b.fa === q) s += 15;
    else if (b.fa.indexOf(q) !== -1) s += 10;
    return s;
  }
  // Destacado: puntos de las estanterías curadas de Gutenberg o puesto de popularidad de Standard
  // Ebooks (scripts/catalogo-generos.mjs). El idioma de la página pesa: en /es/muestra/ un clásico
  // en español sale antes que otro igual de señalado en inglés.
  function peso(b) {
    // La portada en inglés va elegida y medida (PORTADA_EN en scripts/catalogo-libros.mjs). Solo
    // manda sin búsqueda: dentro de una, decide lo que mejor casa.
    var i = !ES && !consulta.q ? portada.indexOf(b.id) : -1;
    if (i !== -1) return 100 - i;
    var p = Math.log(1 + (b.pop || 0));
    if (b.lang === LANG) p += 1.5;
    if (b.src === 'se') p += 0.5; // edición revisada: a igual demanda, primero
    // El espejo de Gutenberg sirve a ~74 KB/s: el Quijote (1,1 MB) tardaba 14 s en abrirse y era el
    // primero de la lista. A igual demanda, delante lo que abre en 2 s (medido el 2026-12-20).
    if (b.src === 'pg') p -= 0.5;
    return p;
  }

  function casa(b, skip) {
    if (skip !== 'gen' && filtro.gen && b.gen !== filtro.gen) return false;
    if (skip !== 'lang' && filtro.lang && b.lang !== filtro.lang) return false;
    if (skip !== 'era' && filtro.era && b.era !== filtro.era) return false;
    if (skip !== 'src' && filtro.src && b.src !== filtro.src) return false;
    return !consulta.toks.length || b._s > 0;
  }

  function ordenar(hits) {
    var loc = ES ? 'es' : 'en';
    var porTitulo = function (a, b) { return String(a.title || '').localeCompare(String(b.title || ''), loc); };
    if (orden === 'year') return hits.sort(function (a, b) { return (a.year === null || a.year === undefined ? 9999 : a.year) - (b.year === null || b.year === undefined ? 9999 : b.year) || porTitulo(a, b); });
    if (orden === 'year-desc') return hits.sort(function (a, b) { return (b.year === null || b.year === undefined ? -9999 : b.year) - (a.year === null || a.year === undefined ? -9999 : a.year) || porTitulo(a, b); });
    if (orden === 'author') return hits.sort(function (a, b) { return String(a.author || '').localeCompare(String(b.author || ''), loc) || porTitulo(a, b); });
    if (orden === 'title') return hits.sort(porTitulo);
    // Por defecto: lo que mejor casa con la búsqueda y, a igualdad, lo más destacado.
    // Lo destacado pesa también dentro de la búsqueda (×2), para que entre coincidencias parecidas
    // gane la obra conocida; un título exacto (+40) sigue mandando.
    return hits.sort(function (a, b) { return b._s + 2 * b._p - (a._s + 2 * a._p) || porTitulo(a, b); });
  }

  // ── filas ─────────────────────────────────────────────────────────────────────────────
  function enlace(id, title) { return base + 'app/?sample=' + encodeURIComponent(id) + '&t=' + encodeURIComponent(title || ''); }
  function row(b) {
    var li = el('li', 'lib-row');
    var main = el('div', 'lib-main');
    main.appendChild(el('span', 'lib-title', b.title));
    if (b.author) {
      // El autor es un atajo: pulsarlo busca sus otras obras.
      var au = el('button', 'lib-author', b.author);
      au.type = 'button';
      au.title = fmt(L.byAuthor, { a: b.author });
      au.addEventListener('click', function () {
        input.value = String(b.author).split(',')[0].trim();
        filtro.gen = '';
        cambio();
        input.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
      main.appendChild(au);
    }
    var meta = el('span', 'lib-meta');
    meta.appendChild(el('span', 'lib-tag', genLabel(b.gen)));
    var trozos = [LANGNAME[b.lang] || (b.lang || '').toUpperCase(), b.format.toUpperCase()];
    // El año es el de nacimiento del firmante más antiguo según la fuente (a veces el del autor
    // adaptado, no el del adaptador): se enseña sin etiqueta, como orientación de época.
    if (b.year !== null && b.year !== undefined) trozos.push(b.year < 0 ? -b.year + (ES ? ' a.C.' : ' BC') : String(b.year));
    meta.appendChild(document.createTextNode(trozos.join(' · ') + ' · ' + b.license + ' · '));
    var src = el('a', null, b.sourceName);
    src.href = b.home; src.rel = 'noopener'; src.target = '_blank';
    meta.appendChild(src);
    // La misma obra en otro idioma va en la misma fila, no en otra (Pro Git EN/ES parecía duplicado).
    (b.alt || []).forEach(function (o) {
      meta.appendChild(document.createTextNode(' · '));
      var a = el('a', 'lib-alt', L.alsoIn[o.lang] || o.lang.toUpperCase());
      a.href = enlace(o.id, o.title);
      a.setAttribute('data-umami-event', 'Free library read');
      a.setAttribute('data-umami-event-kind', o.kind);
      meta.appendChild(a);
    });
    main.appendChild(meta);
    var go = el('a', 'lib-read', L.read);
    go.href = enlace(b.id, b.title);
    go.setAttribute('aria-label', L.read + ': ' + b.title);
    go.setAttribute('data-umami-event', 'Free library read');
    go.setAttribute('data-umami-event-kind', b.kind);
    go.setAttribute('data-umami-event-genre', b.gen);
    li.appendChild(main);
    li.appendChild(go);
    return li;
  }

  // ── filtros ───────────────────────────────────────────────────────────────────────────
  function contar(campo) {
    var o = {};
    for (var i = 0; i < all.length; i++) {
      var b = all[i];
      if (casa(b, campo)) o[b[campo]] = (o[b[campo]] || 0) + 1;
    }
    return o;
  }
  function porCuenta(o) {
    return Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
  }

  function select(campo, etiqueta, pares) {
    var sel = el('select');
    sel.setAttribute('aria-label', etiqueta);
    sel.setAttribute('data-facet', campo);
    var vacio = el('option', null, etiqueta + ': ' + L.all.toLowerCase());
    vacio.value = '';
    sel.appendChild(vacio);
    pares.forEach(function (p) {
      var o = el('option', null, p[0] + ' (' + p[1].toLocaleString(NUM) + ')');
      o.value = p[2];
      sel.appendChild(o);
    });
    // Un valor de la URL que ya no tiene obras (otro filtro lo vació) se mantiene visible.
    if (filtro[campo] && !sel.querySelector('option[value="' + CSS.escape(filtro[campo]) + '"]')) {
      var x = el('option', null, filtro[campo] + ' (0)');
      x.value = filtro[campo];
      sel.appendChild(x);
    }
    sel.value = filtro[campo];
    sel.addEventListener('change', function () { filtro[campo] = sel.value; cambio(); });
    return sel;
  }

  function chip(g, n, total) {
    var b = el('button', 'lib-chip');
    b.type = 'button';
    b.setAttribute('data-gen', g);
    b.setAttribute('aria-pressed', String(filtro.gen === g));
    b.appendChild(el('span', null, g ? genLabel(g) : L.all));
    b.appendChild(el('span', 'lib-chip-n', (g ? n : total).toLocaleString(NUM)));
    if (g && !n && filtro.gen !== g) b.disabled = true;
    b.addEventListener('click', function () {
      filtro.gen = filtro.gen === g ? '' : g;
      cambio();
    });
    return b;
  }

  function pintarGeneros() {
    if (!genBox) return;
    var c = contar('gen');
    var total = 0;
    Object.keys(c).forEach(function (k) { total += c[k]; });
    // En el teléfono cada grupo es una tira que se desliza: se repinta entera, así que se guarda
    // dónde estaba cada una y después se trae a la vista el género elegido. Sin esto, tocar
    // «Poesía» devolvía la tira al principio y el botón pulsado quedaba fuera de la pantalla.
    var antes = Array.prototype.map.call(genBox.querySelectorAll('.lib-chips'), function (x) { return x.scrollLeft; });
    genBox.textContent = '';
    var todos = el('div', 'lib-genrow');
    todos.appendChild(el('span', 'lib-genlabel'));
    var solo = el('div', 'lib-chips');
    solo.appendChild(chip('', 0, total));
    todos.appendChild(solo);
    genBox.appendChild(todos);
    [[L.fic, FICCION], [L.nofic, NOFICCION]].forEach(function (grupo) {
      var fila = el('div', 'lib-genrow');
      fila.setAttribute('role', 'group');
      fila.setAttribute('aria-label', grupo[0]);
      fila.appendChild(el('span', 'lib-genlabel', grupo[0]));
      var chips = el('div', 'lib-chips');
      grupo[1]
        .filter(function (g) { return c[g] || filtro.gen === g; })
        .sort(function (a, b) { return (c[b] || 0) - (c[a] || 0); })
        .forEach(function (g) { chips.appendChild(chip(g, c[g] || 0)); });
      fila.appendChild(chips);
      genBox.appendChild(fila);
    });
    Array.prototype.forEach.call(genBox.querySelectorAll('.lib-chips'), function (tira, i) {
      if (antes[i]) tira.scrollLeft = antes[i];
      var on = tira.querySelector('.lib-chip[aria-pressed="true"]');
      if (on && tira.scrollWidth > tira.clientWidth) {
        var izq = on.offsetLeft - tira.offsetLeft;
        if (izq < tira.scrollLeft || izq + on.offsetWidth > tira.scrollLeft + tira.clientWidth) tira.scrollLeft = Math.max(0, izq - 24);
      }
    });
  }

  function pintarFacetas() {
    if (!facetBox) return;
    facetBox.textContent = '';
    facetBox.appendChild(select('lang', L.lang, porCuenta(contar('lang')).map(function (p) { return [LANGNAME[p[0]] || p[0].toUpperCase(), p[1], p[0]]; })));
    // La época va en orden cronológico, no por cuenta: así se lee como una línea del tiempo.
    var eras = [ES ? 'Antigüedad (a.C.)' : 'Antiquity (BC)', ES ? 'antes de 1600' : 'before 1600', ES ? 'siglo XVII' : '17th century', ES ? 'siglo XVIII' : '18th century', ES ? 'siglo XIX (1800-1849)' : '19th century (1800–1849)', ES ? 'fin del XIX (1850-1899)' : 'late 19th (1850–1899)', ES ? 'siglo XX' : '20th century', L.sindato];
    var ce = contar('era');
    facetBox.appendChild(select('era', L.era, eras.filter(function (e) { return ce[e]; }).map(function (e) { return [e, ce[e], e]; })));
    facetBox.appendChild(select('src', L.src, porCuenta(contar('src')).map(function (p) { return [SRCN[p[0]] || p[0], p[1], p[0]]; })));
    if (filtro.gen || filtro.lang || filtro.era || filtro.src || consulta.q) {
      var x = el('button', 'lib-clear', L.clear);
      x.type = 'button';
      x.addEventListener('click', function () {
        filtro = { gen: '', lang: '', era: '', src: '' };
        input.value = '';
        cambio();
      });
      facetBox.appendChild(x);
    }
  }

  function pintarOrden() {
    var tools = root.querySelector('.lib-tools');
    if (!tools || tools.querySelector('.lib-sort')) return;
    var s = el('select', 'lib-sort');
    s.setAttribute('aria-label', L.sort);
    [
      ['', ES ? 'Destacados' : 'Featured'],
      ['title', ES ? 'Título (A-Z)' : 'Title (A-Z)'],
      ['author', ES ? 'Autor (A-Z)' : 'Author (A-Z)'],
      ['year', ES ? 'Autores más antiguos' : 'Oldest authors'],
      ['year-desc', ES ? 'Autores más recientes' : 'Newest authors'],
    ].forEach(function (o) {
      var op = el('option', null, o[1]);
      op.value = o[0];
      s.appendChild(op);
    });
    s.value = orden;
    s.addEventListener('change', function () { orden = s.value; cambio(); });
    tools.appendChild(s);
  }

  // ── estado en la URL ──────────────────────────────────────────────────────────────────
  var PARAMS = { q: 'q', gen: 'genero', lang: 'idioma', era: 'epoca', src: 'edicion', orden: 'orden' };
  function leerUrl() {
    var p = new URLSearchParams(location.search);
    input.value = p.get(PARAMS.q) || '';
    filtro.gen = p.get(PARAMS.gen) || '';
    if (filtro.gen && !GEN[filtro.gen]) filtro.gen = '';
    filtro.lang = p.get(PARAMS.lang) || '';
    filtro.era = p.get(PARAMS.era) || '';
    filtro.src = p.get(PARAMS.src) || '';
    orden = p.get(PARAMS.orden) || '';
  }
  function escribirUrl() {
    var p = new URLSearchParams(location.search);
    var v = { q: input.value.trim(), gen: filtro.gen, lang: filtro.lang, era: filtro.era, src: filtro.src, orden: orden };
    Object.keys(PARAMS).forEach(function (k) { if (v[k]) p.set(PARAMS[k], v[k]); else p.delete(PARAMS[k]); });
    var qs = p.toString();
    try {
      history.replaceState(history.state, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
    } catch {
      // sin historial (vista previa, iframe con sandbox): el filtro funciona igual, solo no se comparte
    }
  }

  function cambio() { shown = PAGE; escribirUrl(); render(); }

  function render() {
    prepararConsulta();
    for (var i = 0; i < all.length; i++) { all[i]._s = puntua(all[i]); all[i]._p = peso(all[i]); }
    var hits = ordenar(all.filter(function (b) { return casa(b, null); }));
    pintarGeneros();
    pintarFacetas();
    var sortSel = root.querySelector('.lib-sort');
    if (sortSel) sortSel.value = orden;
    list.textContent = '';
    var frag = document.createDocumentFragment();
    hits.slice(0, shown).forEach(function (b) { frag.appendChild(row(b)); });
    list.appendChild(frag);
    var q = input.value.trim();
    var n = hits.length;
    if (!n) status.textContent = q ? fmt(L.none, { q: q }) : L.noneFiltro;
    else if (q) status.textContent = fmt(n === 1 ? L.countQOne : L.countQ, { n: n.toLocaleString(NUM), q: q });
    else status.textContent = n === 1 ? L.countOne : fmt(L.count, { n: n.toLocaleString(NUM) });
    var rest = n - shown;
    moreBtn.hidden = rest <= 0;
    if (rest > 0) moreBtn.textContent = fmt(L.more, { n: Math.min(rest, PAGE) });
    var ya = root.querySelector('.lib-fondo');
    if (fondoPendiente > 0 && !restoPedido && !ya) {
      ya = el('button', 'lib-more lib-fondo', fmt(L.fondo, { n: fondoPendiente.toLocaleString(NUM) }));
      ya.addEventListener('click', function () { pedirResto(ya); });
      moreBtn.parentNode.insertBefore(ya, moreBtn.nextSibling);
    }
  }

  function preparar(b) {
    ponerClave(b);
    b.era = epoca(b.year);
    return b;
  }

  function pedirResto(btn) {
    if (restoPedido) return;
    restoPedido = true;
    btn.disabled = true;
    btn.textContent = L.loading;
    fetch(base + 'assets/muestra/catalogo-completo.json')
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (c) {
        all = all.concat((c.pg || []).map(desdePg).map(preparar));
        fondoPendiente = 0;
        if (btn.parentNode) btn.parentNode.removeChild(btn);
        render();
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = fmt(L.fondo, { n: fondoPendiente.toLocaleString(NUM) });
        restoPedido = false;
        // Un solo reintento: son 3,5 MB y en red móvil el primero puede fallar.
        if (!reintentado) {
          reintentado = true;
          setTimeout(function () { if (!restoPedido) pedirResto(btn); }, 4000);
        }
      });
  }

  // [id, título, autor, idioma, LoCC, año, género, descargas] de Gutenberg → fila de la lista.
  function desdePg(w) {
    return {
      id: 'pg:' + w[0], kind: 'lit', title: w[1], author: w[2], lang: w[3] || 'en', year: w[5], gen: w[6] || 'lit', pop: w[7] || 0,
      src: 'pg', format: 'epub', license: ES ? 'Dominio público en España' : 'Public domain in Spain',
      home: 'https://www.gutenberg.org/ebooks/' + w[0], sourceName: 'Project Gutenberg',
    };
  }

  leerUrl();
  Promise.all([
    fetch(base + 'assets/muestra/catalogo.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch(base + 'assets/muestra/catalogo-es.json').then(function (r) { return r.ok ? r.json() : { pg: [], el: [] }; }).catch(function () { return { pg: [], el: [] }; }),
    fetch(base + 'assets/muestra/autores.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }),
  ])
    .then(function (res) {
      var c = res[0];
      var curada = res[1];
      formas = res[2] || {};
      portada = c.portada || [];
      var tec = c.tecnicos.map(function (b) {
        return { id: 'tec:' + b.id, kind: 'tec', title: b.title, author: b.author, lang: b.lang, format: b.format, license: b.license, home: b.home, src: 'tec', gen: 'pro', year: null, pop: 6, sourceName: new URL(b.home).hostname.replace(/^www\./, '') };
      });
      var se = c.se.map(function (b) {
        return { id: b.id || 'se:' + b.p, kind: 'lit', title: b.t, author: b.a, lang: 'en', format: 'epub', license: ES ? 'Dominio público en EE. UU.' : 'Public domain in the US', home: 'https://standardebooks.org/ebooks/' + b.p, src: 'se', gen: b.g || 'nov', year: b.y === undefined ? null : b.y, pop: b.n || 0, sourceName: 'Standard Ebooks' };
      });
      // Ediciones de la misma obra (`work` en tecnicos.json) en una sola fila: el botón abre la del
      // idioma de la página y las demás salen como «También en…».
      var obras = {};
      c.tecnicos.forEach(function (raw, i) { if (raw.work) (obras[raw.work] = obras[raw.work] || []).push(tec[i]); });
      var filas = [];
      c.tecnicos.forEach(function (raw, i) {
        var w = raw.work;
        if (!w) { filas.push(tec[i]); return; }
        if (obras[w] === null) return;
        var eds = obras[w].slice().sort(function (x, y) { return (y.lang === LANG) - (x.lang === LANG); });
        var fila = {};
        for (var k in eds[0]) fila[k] = eds[0][k];
        fila.alt = eds.slice(1);
        filas.push(fila);
        obras[w] = null;
      });
      var pgEs = (curada.pg || []).map(desdePg);
      // [id, título, autor, LoCC, año, formato, género, descargas] de Elejandría.
      var el_ = (curada.el || []).map(function (w) {
        return {
          id: 'el:' + w[0], kind: 'lit', title: w[1], author: w[2], lang: 'es', year: w[4], gen: w[6] || 'lit', pop: w[7] || 0, src: 'el',
          format: w[5] || 'epub', license: ES ? 'Dominio público o licencia abierta' : 'Public domain or open licence',
          home: 'https://www.elejandria.com/libro/' + w[0], sourceName: 'Elejandría',
        };
      });
      var wiki = (c.wiki || []).map(function (w) {
        return {
          id: 'ws:' + w.id, kind: 'lit', title: w.title, author: w.author, lang: w.lang || 'es', year: w.authorYear === undefined ? null : w.authorYear,
          // Compuestas a mano a partir de Wikisource: clásicos elegidos, cuentan como destacados.
          gen: w.genre || 'lit', pop: 9, src: 'ws', format: w.format || 'epub', license: w.licence || (ES ? 'Dominio público' : 'Public domain'),
          home: w.source, sourceName: 'Wikisource',
        };
      });
      all = filas.concat(se, pgEs, el_, wiki).map(preparar);
      var cargados = {};
      all.forEach(function (b) { if (b.id.indexOf('pg:') === 0) cargados[b.id.slice(3)] = 1; });
      fondoPendiente = (c.pgIds || []).filter(function (n) { return !cargados[String(n)]; }).length;
      root.classList.add('is-ready');
      pintarOrden();
      render();
      // El fondo se pide solo, en segundo plano: con los contadores por género, filtrar sobre 4.000
      // de decenas de miles daría números que no cuadran con la página. El botón queda por si no llega.
      if (fondoPendiente > 0) {
        setTimeout(function () {
          var b = root.querySelector('.lib-fondo');
          if (b && !restoPedido) pedirResto(b);
        }, 1200);
      }
    })
    .catch(function () { status.textContent = L.err; });

  var timer;
  input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(cambio, 150); });
  // Enter no envía nada (no hay formulario), pero en el móvil cierra el teclado.
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') input.blur(); });
  moreBtn.addEventListener('click', function () { shown += PAGE; render(); });
})();
