# CHANGELOG — BookReader

Registro histórico de lo entregado. Lo **pendiente** vive en [`BACKLOG.md`](BACKLOG.md), y un identificador viejo
(`P42`, `IA9`…) se busca en su sección «Códigos antiguos».
Los IDs (`E*`, `F*`, `T*`, `B*`) se conservan para trazar con el histórico de git.

## 2027-01-02 — La torre de libros de la portada se recorre entera (BR-66)

- Se arrastra en cualquier dirección: gira y sube o baja, con inercia y topes. La rueda sigue moviendo la página. En el
  móvil, a los lados gira y en vertical pasa de sección; «Explorar» libera el movimiento.
- Una barra de altura dice en qué balda se está y lleva a cualquiera, con ratón, dedo o teclado.
- Cada lomo es una obra del catálogo, siempre la misma en el mismo sitio: antes la mayoría no respondía hasta buscar.
  Los títulos llegan en bloques de 4.000 según dónde se mira.
- El buscador lleva la cámara al sitio real del libro, en vez de juntar los resultados en un estante aparte.
- Con teclado: flechas, RePág, AvPág, Inicio, Fin e Intro para leer. El número del titular lo escribe
  `scripts/torre-libros.mjs`.

Pruebas: [`tests/landing-torre.spec.ts`](tests/landing-torre.spec.ts). Sin desplegar todavía.

## 2027-01-02 — Fuera las cubiertas de editorial (BR-65)

- Se borran las imágenes con cubiertas de editorial que nada usaba, incluidas las tres de `assets/landing/covers/` que se
  seguían sirviendo, y dos prototipos muertos.
- La ayuda (español e inglés) tiene capturas nuevas de la biblioteca, el repaso y las estanterías, con libros de dominio
  público. `scripts/capturas.mjs` las reproduce solo con lo que hay en el repo.
- El perfil de pruebas de `@luis` usa la cubierta dibujada de la app. El perfil público alojado no cambia.

## 2027-01-02 — Análisis deja de descartar lectura real (BR-61)

Análisis contaba menos de lo leído. El registro juzgaba cada tramo con un tamaño nominal (una localización de EPUB,
la página media de un PDF) que a menudo no es lo que hay en pantalla.

- En una pantalla ancha, sobre todo en doble página o con letra pequeña, una vuelta de página avanza de 5 a 10
  localizaciones. El tope eran 4, así que se tomaba por un salto y no contaba. Ahora el tope, y el silencio que se
  tolera (máximo 10 min, como antes), siguen a lo que cabe en pantalla.
- Volver una página atrás perdía el tiempo de la página que dejabas.
- Cambiar de app o bloquear a media página perdía los trozos cortos. Un tramo que a solas parece demasiado rápido se
  juzga ahora junto con los dos anteriores. Barrer nada más abrir o tras un salto sigue sin contar; barrer justo
  después de leer puede colar hasta dos pantallas.
- La primera página de cada sesión de PDF no contaba.
- Recargar el libro se trataba como un salto y se perdían tres páginas.
- Tras un salto (índice, marcador, cita, búsqueda, barra) las tres primeras páginas no contaban nunca. Ahora se guardan
  y, si encadenas tres tramos seguidos, cuentan todas, cada una en su día. Otro salto, un barrido, más de 10 min fuera o
  cerrar el libro antes las descartan: buscar a saltos sigue sumando cero. Salir de la app un momento no las pierde; si
  el sistema mata la pestaña (iOS), sí.

Lo ya descartado no se guardó y no se recupera. El libro abierto sin nadie delante sigue sin contar. No cambia el
descarte del tramo tras una pausa larga.
Pruebas: [`tests/reading-log-perdidas.spec.ts`](tests/reading-log-perdidas.spec.ts). Service worker v319.

## 2027-01-02 — La portada: «Pregunta sin levantar la vista» avanza sola

- La sección de las capas ya no se mueve con el scroll (iba a tirones): corre con su propio reloj, un ciclo de 23,5 s.
  Los 36 fotogramas se cambian por piezas sueltas que se mueven con `transform` (`capas-escena.js`): movimiento
  continuo y de unos 2-5 MB a unos 0,3.
  Se para fuera de pantalla y con la pestaña oculta, y tiene botón de pausa. Ya no
  retiene el scroll ni reserva altura.
- La torre 3D ya no se despierta cuando solo toca el borde de la pantalla.
- Con movimiento reducido se ve el estado final y los tres textos; sin JavaScript, los textos uno debajo de otro.
- Test: `tests/landing-capas.spec.ts`.

## 2027-01-02 — «Estudiar todo» anuncia lo que de verdad sale

- «Estudiar todo · 1» podía contestar «Nada que repasar»: el botón contaba todas las vencidas y la sesión no saca las
  tarjetas nuevas del capítulo que aún estás leyendo, ni las que pasan del tope de nuevas. Ahora todos los botones de
  repaso (Mazos, «Repasar hoy», estanterías, Studio y Análisis) cuentan con la misma regla que la cola, y Mazos dice
  cuántas esperan (BR-60). El algoritmo y las fechas no cambian.
- Las tarjetas que haces tú (de una pregunta, nota, respuesta o subrayado, o a mano) ya no esperan a que termines su
  capítulo; las generadas en bloque (Studio, plan por capítulos, MCP) sí. Entre las ya guardadas se reconocen las de
  nota y las de los mazos de subrayados y de la portada; las escritas a mano en otros mazos y las de fallos de una
  matriz anteriores a este cambio siguen esperando.
- Guardar una respuesta de la libreta con `$&` o `$1` ya no cambia el texto.
- Al editar una nota de la libreta, la cita se ve como «[pág. 45]» en vez de `[[a472]]`, y al guardar sigue siendo el
  mismo enlace.
- `_(escribe tu respuesta)_` se ve en cursiva.
- En el móvil, «Estudiar todo» recupera su relleno.
- Test: `tests/repaso-recuento.spec.ts`. Service worker v318.

## 2027-01-01 — Una sincronización que se corta se recupera sola

- Si la app se cerraba a mitad de la primera sincronización, un libro podía quedarse chocando (412) en cada intento: el
  sync acababa siempre en error y no dejaba conectar agentes. Ahora se lee lo que ya hay en el servidor, se fusiona y se
  sigue (BR-56). Las cuentas que ya estaban así salen solas al abrir esta versión.
- Con Google Drive no se atascaba, pero en ese mismo caso un equipo podía pisar lo que otro acababa de subir del mismo
  libro. Ya no: si existe, se fusiona.
- Un libro que no consigue entrar no para a los demás: se sube el resto y el error dice qué libro es.
- Test: `tests/sync-first-cut.spec.ts` corta el sync en cada escritura, con los dos proveedores. Service worker v317.

## 2027-01-01 — Más sitio en el sync de BookReader

- El tope por persona pasa de 768 MiB a 2 GiB para los libros y de 256 a 512 MiB para notas y estudio (BR-5.12). Las
  barras de Ajustes → Datos lo enseñan solas: los topes los da el servidor. El tope global no cambia (4 GiB).

## 2027-01-01 — Ajustes dice cuánto espacio del sync queda

- Con el sync de BookReader, Ajustes → Datos enseña dos barras, «Libros» y «Notas y estudio», con lo ocupado, lo libre
  y el total. Las versiones anteriores cuentan en la segunda, porque gastan el mismo tope, y se dice (BR-55). Los topes
  los da el servidor.
- Desde el 80 % sale un aviso, y otro al llenarse: qué deja de sincronizar y qué se puede hacer. «Lleno» es también que
  lo último que se intentó subir no cupo, aunque quede un hueco.
- «Los libros que más ocupan»: lo que hay en el sync, por tamaño. Cada uno lleva a su menú en la biblioteca, donde se
  exporta o se elimina. Al eliminarlo, los que esperaban sitio se suben solos.
- Dos patrones nuevos en el sistema de diseño: Medidor (`.meter`) y Aviso (`.notice`).
- Test: `tests/sync-space.spec.ts`. Service worker v315.

## 2027-01-01 — Una limpieza del índice que se corta se acaba al abrir la app

- Al borrar un libro, la app quita los ficheros viejos del índice de la biblioteca, que llevan palabras suyas
  (cifradas). Si se cerraba en ese momento, se quedaban en el servidor y volver a abrirla no los quitaba. Ahora el
  manifiesto apunta qué sobra y la siguiente pasada lo quita (BR-54). Sin restos no hace ninguna petición más.
- Solo se quita lo apuntado: lo que otro equipo esté escribiendo no se toca.
- Tests: cortes en cada punto de la limpieza (`mcp/test/library-index.test.mjs`) y cerrando la app de verdad
  (`tests/book-text-delete.spec.ts`). Service worker v316.

## 2027-01-01 — Sin agentes que lean el texto, en el servidor no queda ninguno

- Al retirar el último agente con permiso de texto, o cuando caduca, el texto y el índice de todos los libros salen
  del servidor en el sync siguiente (en el momento, si se retira desde la app). Antes se quedaban sin fecha de salida
  (BR-53). Libros, notas, subrayados y mazos no se tocan, y con otro agente que lo lea no se borra nada.
- El equipo donde se creó el agente seguía subiendo el texto de los libros nuevos para siempre. Ya no: lo dice el
  servidor en cada sync, a todos los equipos.
- El Worker comprueba en la misma operación si queda algún agente, al borrar y al recibir texto: una subida en marcha
  en otro equipo ya no lo deja atrás. Un fallo, estar sin red o una sesión caducada no cuentan como «no hay agentes».
- Al crear otro agente con ese permiso, los textos vuelven a subirse, también si se crea a mitad del borrado.
- El aviso al revocar dice que se borra el texto cuando es el último que lo lee.
- **MCP local con el sync de BookReader:** no cuenta como agente. Sin uno con permiso de texto ya no puede leer ni
  buscar en los libros, y lo explica. El resto de sus tools sigue igual.
- Tests: `tests/book-text-last-agent.spec.ts`, `workers/sync/test/agent-text.test.mjs` y
  `mcp/test/bookreader-sync.test.mjs`. Service worker v314.

## 2027-01-01 — El foco del índice no choca con la ficha del capítulo actual

- Al pulsar un capítulo del índice y seguir leyendo con las flechas, su fila se quedaba con el recuadro de foco
  aunque el capítulo actual ya fuera otro. Con ratón o toque, la fila suelta ahora el foco. Tab sigue desde ella.
- Con el teclado, el recuadro tiene el ancho de la ficha del capítulo actual, no lo tapa la fila de al lado y se ve
  entero también en los capítulos atenuados por el objetivo.
- Test: `tests/toc-focus.spec.ts`. Service worker v313.

## 2026-12-31 — El texto de un libro borrado también se va con la app cerrada o sin agentes

- Si un agente borra un libro por MCP, su texto y sus pasajes (cifrados) salen del servidor en esa misma petición.
  Antes esperaban a que se abriera una app (BR-52.5). `delete_books` lo dice en `textRemoved`.
- La app acaba después lo que el servidor no puede: quitar el libro del índice de la biblioteca. Mientras tanto,
  ningún agente lo ve ni lo encuentra.
- Sin ningún agente con permiso de texto, la app no quitaba nunca el texto de los libros borrados. Ahora sí, sin
  subir nada nuevo (BR-52.6).
- El índice ya no conserva palabras de un libro borrado cuando se acababa de indexar o cuando la limpieza se cortó
  a medias.
- «Deshacer» funciona igual: el texto vuelve a subirse. El de un libro que sigue en la biblioteca no se toca.
- Tests: `workers/sync/test/mcp-delete-text.test.mjs`, `tests/book-text-delete.spec.ts` y
  `mcp/test/library-index.test.mjs`. Service worker v311.

## 2026-12-31 — Al borrar un libro, su texto para agentes sale del servidor

- Si se borraba un libro mientras la app preparaba textos para agentes, su texto y su índice (cifrados) seguían en
  el servidor hasta la pasada siguiente. Ahora el borrado interrumpe la preparación, se quita lo suyo y se sigue con
  los demás. Vale igual si el borrado llega de otro equipo o de un agente (BR-52).
- Con el espacio lleno, los libros borrados tampoco soltaban su texto. Ahora sí, y eso hace sitio.
- Se van también los trozos que dejaba una subida cortada, y un libro borrado a media subida no vuelve al servidor.
- Un libro que sigue en la biblioteca no pierde su texto: se comprueba justo antes de borrar, por si se deshizo.
- Un libro borrado justo mientras se guardaba su portada, o al terminar de bajar su fichero, volvía a la biblioteca.
  Ya no.
- Tests: `tests/book-text-delete.spec.ts`. Service worker v310.

## 2026-12-23 — La libreta no pierde el foco al repintarse

- Con teclado, el foco puesto en un botón de la libreta (el ⋯, una opción de su menú) se perdía cuando el libro
  terminaba de prepararse y la libreta se repintaba: el Enter siguiente no hacía nada. Ahora vuelve al mismo botón.
- Tests: `notebook.spec.ts` fuerza ese repintado; `chat-sources.spec.ts` espera a que el libro esté en la URL antes
  de recargar (recargaba antes y salía la biblioteca). Service worker v309.

## 2026-12-22 — El servidor gasta menos en cada búsqueda

- `search_library` leía el índice fichero a fichero, con una consulta a D1 y un apunte de cuota por cada uno.
  Ahora lee en tres lotes (cabecera, particiones y bloques), y el resto de tools carga el manifest y el
  catálogo juntos. La cuota sigue contando cada lectura de R2.
- La sesión del agente se comprueba con una consulta en vez de dos, y los ficheros se descifran sin pasar por Blob.
- Medido en local con 108 libros: de 46 a 28 ms de CPU por búsqueda y de 18 a 9 ms al listar estanterías, con
  respuestas idénticas en 80 llamadas. Sigue por encima de los 10 ms del plan gratuito.
- Test de presupuesto en `workers/sync/test/mcp-index.test.mjs`. Service worker v308.

## 2026-12-22 — Notas por capítulos, un solo buscador y las fuentes de cada respuesta

- Panel izquierdo: el buscador queda siempre arriba y mira en el libro y en tus notas; debajo, dos pestañas,
  Índice y Notas. Con el libro al lado (≥1024), saltar ya no cierra el panel.
- Índice: capítulos leídos en tono bajo, avance dentro del actual, colores subrayados y, si el capítulo es
  solo un número, su primera frase (`app/js/toc-marks.js`).
- Notas: marcadores en una línea y subrayados por capítulo en el orden del libro, con el trazo del rotulador,
  filtro por color y las acciones Preguntar, Tarjeta, Compartir y Eliminar.
- Chat: debajo de cada respuesta, las frases del libro que la sostienen (`app/js/ai/sources.js`).
- Al recargar un EPUB, navegar mientras terminaba de abrirse devolvía a la página anterior
  (`EpubReader.movedSinceOpen`).
- `tests/notes-panel.spec.ts`, `tests/chat-sources.spec.ts`. Service worker v307.

## 2026-12-22 — Studio con vistas previas, y los artefactos al lado del libro

- Resumen, mapa, infografía, tarjetas y «Explícamelo tú» se abren dentro del panel del agente, que se
  ensancha: una cita mueve el libro y el artefacto sigue a la vista (en móvil la hoja baja a media altura).
  «Ver a pantalla completa» los saca al diálogo de siempre. `app/js/ai/dock.js`.
- Studio: una fila para crear, la pregunta que toca hoy y una galería donde cada pieza enseña su contenido
  (`studio-preview.js`). Lo que habla del libro va en `--font-display`.
- Mapa: el encuadre sigue al tamaño del lienzo hasta que el lector lo mueve.
- `tests/dock.spec.ts`. Service worker v306.

## 2026-12-22 — Libros que no se abrían por el índice, y páginas vacías

- Índice: en los EPUB que escriben sus rutas con `%20` o acentos codificados (o sin subcarpeta), pulsar un
  capítulo no hacía nada. Se comparan las rutas decodificadas (`tolerateEncodedHrefs`, `normalizeNavHrefs`).
- Lector: texto escondido fuera de la pantalla (`left: -9999px`) creaba decenas de páginas en blanco
  (*Frankenstein*). Se recorta al cargar (`clipOffscreen`).
- Botones y campos con la letra de la app en vez de la del navegador; «1 cita» en singular.
- `tests/epub-rarezas.spec.ts` cubre los tres casos de EPUB.

## 2026-12-22 — Portada en inglés con Sherlock Holmes, y agentes con nombre

- `/` pasa a la portada nueva: el párrafo del desván de *A Study in Scarlet*, su pregunta y su tarjeta
  (`&tarjeta=holmes`). El HTML es propio; el código es el mismo que en `/es/` y lo que cambia vive en
  `assets/landing/portada/textos.js`. Capas y estante tienen fotos en inglés (`capas-en/`, `estante-en/`).
- La torre inglesa enseña de cerca libros en inglés, con los autores en inglés (`torre-en*`); buscar pone
  delante los del idioma de la página.
- Plus: «Tu biblioteca, dentro de tu agente», con los agentes compatibles y un ejemplo con citas reales.
- Se retiran la portada anterior, `?para=` y sus ficheros (`motion.*`, `map.*`). Service worker v305.

## 2026-12-22 — Portada en español: libro, capas y biblioteca con más realismo, y búsqueda de verdad

- La cabecera y la sección de capas son renders (`scripts/estante/abierto.py`, `capas.py`); el texto del libro
  sigue siendo HTML.
- Estante final: *La Odisea* y *Los pazos de Ulloa* ocupan el sitio de *Pro Git* y *Eloquent JavaScript*:
  solo clásicos.
- Biblioteca (`torre.js`): lomos curvos con tela, cuero y madera (`scripts/estante/texturas.py`), lámpara con
  sombras, y solo se dibuja cuando algo se mueve.
- Buscar enseña **todos** los resultados: lista con autor, idioma y «Leer», castellano primero, y los mismos
  libros en un estante de la torre. Motor en `buscador.js`: nombres en varios idiomas y erratas.
- Autores limpios y unidos (`scripts/autores.mjs`): «Aristóteles» = «Aristotle» también en `/samples/` y
  `/es/muestra/` (`assets/muestra/autores.json`).

## 2026-12-22 — Portada nueva en español y primer minuto de la app

- `/es/` cambia entera: lees un párrafo de Cajal, bajas, y al final te lo pregunta. La tarjeta se guarda en
  la app con un toque. Código en `assets/landing/portada/`; el estante final es un render (`scripts/estante/`).
  La portada en inglés sigue siendo la anterior. `/es/` ya no cambia de libro con `?para=` ni de tema.
- Al abrir una muestra por primera vez, la app propone qué hacer (`app/js/primer-minuto.js`) y acepta
  `&tarjeta=` para guardar la tarjeta de la portada. Service worker v304.
- El test del outline del BOE esperaba un dato antes de que se guardara: ahora lo espera.

## 2026-12-21 — The Time Machine no se ofrece hasta 2027 (P40)

- H. G. Wells murió en agosto de 1946: en España sus obras no son de dominio público hasta el 1-ene-2027.
  Hasta entonces el libro sale de la biblioteca vacía, de la portada, de `/samples/` y `/es/muestra/`, y
  su EPUB ya no está en el sitio. Un enlace antiguo avisa y ofrece el catálogo.
- En la biblioteca vacía en inglés su sitio lo ocupa *Civil Disobedience*, de Thoreau (1817-1862).
- El catálogo queda en 47.710 obras. Para reponerlo, BACKLOG P40.

## 2026-12-21 — El catálogo solo ofrece libros que se abren (P40)

Standard Ebooks contesta una página web en vez del EPUB: sus libros, que encabezaban `/samples/`, no se
abrían.

- **Fuera del catálogo sus 1.546 libros**: listas, buscador, géneros, filtros y recuentos. Un solo
  interruptor los devuelve, `OFRECER_SE` en `scripts/catalogo-libros.mjs`. Se quedan Frankenstein y The
  Time Machine, que servimos nosotros. El listado completo pasa a `assets/muestra/standard-ebooks.json`
  y los enlaces antiguos `?sample=se:…` siguen avisando y llevando a su web.
- **571 obras vuelven por Gutenberg** (Dracula, Pride and Prejudice, Sherlock Holmes…): se descartaban
  por repetidas. Conservan la popularidad que tenían en Standard Ebooks para no hundirse en la lista.
- **`/samples/` abre con diez títulos conocidos y rápidos** (`PORTADA_EN`), medidos en producción entre
  0,9 y 3,2 s. Al buscar manda lo que mejor casa.
- **Las cifras son las reales**: 47.711 obras, «47.000» en las dos páginas, sus metadatos y la biblioteca
  vacía. `scripts/test/catalogo-ofrecido.test.mjs` falla si el texto y el catálogo dejan de cuadrar.
- **`smoke:muestras` prueba todas las fuentes ofrecidas**: se suman la portada, los técnicos, los ficheros
  propios y Standard Ebooks si vuelve. Falla si algo no es un EPUB o PDF, o si aparece una fuente sin
  probar.
- **Al publicar, el Worker `libros` va antes que Pages**: lleva dentro la lista de ids, y sin él las 571
  obras recuperadas dan 404.

## 2026-12-21 — La biblioteca vacía ofrece libros listos para leer (P40 F1)

Quien abría la app por primera vez veía «Tu biblioteca está vacía» y un botón para subir un libro, sin
ninguna mención al catálogo de 48.000 libros libres.

- **Cuatro libros a un toque y el enlace al catálogo**, en el idioma de la app
  (`emptyHtml` en `app/js/library/view.js`, lista en `app/js/samples.js`). En español: Pro Git,
  Soliloquios, Los nueve libros de la historia y Niebla. En inglés: Eloquent JavaScript, Producing Open
  Source Software, Frankenstein y The Time Machine. Medidos en producción en frío: entre 1,3 y 2,9 s.
- **Solo si está vacía de verdad**: no en filtros ni búsquedas, ni antes de que acabe el primer ciclo
  de sync, ni si el sync falla.
- **Subir un libro se decía tres veces en móvil.** «Primeros pasos» y la barra de buscar y ordenar no
  salen sin libros; la tarjeta aparece con el primero, con el objetivo pendiente.
- **La espera dice qué libro es** y enseña una barra con los MB y un botón para cancelar, a pantalla
  completa. Antes: «Descargando «Gutenberg #2000»…» sobre la biblioteca vacía. El título del enlace se
  pinta siempre como texto.
- **Si falla, hay salida**: reintentar, ir al catálogo o volver. Una página web donde tocaba un libro
  se detecta por sus primeros bytes; antes el lector se quedaba en blanco. Hoy les pasa a los 1.548 de
  Standard Ebooks (BACKLOG P40).
- **El Quijote tardaba 14 s por su fuente**: el espejo de Gutenberg sirve a ~74 KB/s, con y sin nuestro
  Worker. En el orden por defecto de `/samples/` y `/es/muestra/`, a igual demanda van antes las fuentes
  rápidas (`assets/landing/catalogo.js`): `/es/muestra/` abre ahora con Noches blancas (2,3 s).
- **Embudo**: evento «First book» con `source: sample | import`, sin título ni id.
- Tests: `tests/primer-libro.spec.ts` (14), con la red simulada; `tests/p30-discovery.spec.ts` al día.

## 2026-12-20 — Libro de pruebas libre de derechos

- `tests/test.epub` pasa a ser una obra en dominio público, también en España: *Niebla*, de Miguel de
  Unamuno (1864-1936). Lo genera `scripts/libro-pruebas.mjs` a partir de `assets/muestra/niebla.epub`,
  sin red y siempre con los mismos bytes; los preliminares, la hoja de estilo y las dos portadas
  (`tests/libro-pruebas/`) son propios.
- Conserva lo que ejercitan los tests: preliminares que el agente descarta, un fichero con la novela
  entera en `/6/16`, marcas de página impresa, primeras palabras partidas en dos nodos y dos JPEG.
- Los tests, los prototipos y la batería P4 de evals usan el libro nuevo. **Las notas de P4 de antes no
  son comparables**: antes del próximo contrato hay que medir su baseline ([EVALS](docs/EVALS.md)).
- Test: `tests/libro-pruebas.spec.ts` (el EPUB commiteado es el que sale del script).
- No cambia nada para el lector.

## 2026-12-20 — Sync: registros sin IP ni rutas, y 4 GiB de espacio (MON4)

- **Lo que dice `/privacy/` pasa a ser verdad en el sync.** Se apagan los registros de invocación de
  Cloudflare, que guardaban 7 días la URL y la IP de cada petición. Y como cada `console.*` de una
  petición también llevaba la URL pegada, el Worker escribe sus líneas desde un punto de entrada
  interno (`workers/sync/src/registro.js`, [ADR-056](DECISIONS.md)).
- **Una línea por petición:** operación, método, estado, duración y motivo del fallo, de listas cerradas.
  Un QR que no funciona dice por qué (`usado`, `caducado`, `desconocido`, `id_mal_formado`); al cliente se
  le sigue contestando `gone`. El MCP ya no apunta qué token llamó: `scripts/medir-semana.mjs` cuenta
  los tokens distintos desde D1.
- **Privacidad, en los dos idiomas:** se dice lo que sí se anota, y que la demo y los enlaces
  compartidos sí dejan la IP en los registros de Cloudflare hasta 7 días (esos Workers no cambian aquí).
- **Espacio:** tope de 4 GiB en `sync` (tenía 1 y llevaba 0,8) y 4 GiB en `share` (tenía 8 y está vacío).
- **Aviso al 80 % del tope** en el cron de los dos, en `/v1/usage` (`alert`, `pctOfCap`) y en
  `npm run sync:usage -- --aviso`. El de antes miraba el 50 % de lo gratis y no habría saltado nunca.
- Tests: `workers/sync/test/registro.test.mjs` recorre todas las rutas y falla si una línea lleva IP, ruta
  con id o token, o si alguien vuelve a usar `console.*` al atender una petición.

## 2026-12-19 — Banco de pruebas con preguntas a la biblioteca (EV6)

Solo el arnés: para el lector no cambia nada. La comparación completa no se ha corrido.

- **`buildContext` sale de `panel.js`** a `app/js/ai/build-context.js`, sin DOM. Con los mismos datos
  da el mismo extracto: `tests/build-context.spec.ts` fija 7 casos tomados antes del cambio desde la
  petición real del panel.
- **`evals/ev6.mjs`**: importa las preguntas de un backup de la app, guarda los textos de los libros
  fuera de git, corre S0 (hoy), S1 (libro entero ≤25k/≤60k) y S2 (prefijo de capítulo) y saca la tabla
  de calidad y tokens reales. Sin `--yes` no llama al modelo.
- **IA14 usa el mismo código** que la app en vez de una copia de `buildContext`; lo común está en
  `evals/ask.mjs`. El cliente del MCP de los evals solo admite tools de lectura.
- Tests: `npm run test:evals` (14, sin red). Uso y formato en `docs/EVALS.md` § EV6.

## 2026-12-19 — El índice vuelve a resaltar los capítulos que sirven a tu objetivo (TEC9)

El ítem decía que las puntuaciones del índice (`ratings`) desaparecían a mitad de sesión. No
desaparecían: la espera del runner de evals no esperaba. Al reproducirlo salieron cuatro fallos del
producto que dejaban el índice sin resaltar, sin ningún aviso.

- **No se pintaba con números de página.** El emparejado usaba el texto entero del enlace, que desde
  el 27-jul incluye el número («Capítulo 112»). En PDF fallaba siempre; en EPUB, en cuanto las
  páginas estaban puestas. Ahora casa por la etiqueta (`app/js/ai/attenuation.js`).
- **Los capítulos poco relevantes no se atenuaban.** Desde el 31-jul, la animación de entrada del
  índice dejaba todas las entradas a opacidad plena (`app/css/main.css`).
- **Si el modelo contestaba sin puntuar, no se reintentaba.** Ahora se reintenta al volver a abrir el
  índice, con un máximo de 2 intentos por objetivo (cada uno manda el libro entero), y la consola
  dice el `finish_reason`.
- **Cambiar de objetivo con la puntuación en camino** guardaba la del viejo como si fuera del nuevo.
  Ahora se guarda con el suyo. Y si el índice está abierto al cambiar, se vuelve a puntuar sin tener
  que cerrarlo y abrirlo (`app/js/ai/panel.js`).
- **Evals:** la espera es de verdad (`tests/eval-ratings.ts`) y el volcado anota en
  `meta.attenuation` cuántas ratings hay en tres momentos y los avisos de la app.
- Tests: `tests/attenuation.spec.ts` (6 casos, modelo simulado).

## 2026-12-19 — Pantalla encendida al leer y señal de trabajo terminado (TEC12, TEC13)

- **La pantalla ya no se apaga a mitad de capítulo** (`app/js/ui/wake-lock.js`): se retiene al abrir un
  EPUB o un PDF, se suelta al cerrarlo y se vuelve a pedir cuando la pestaña vuelve a verse, porque el
  navegador la suelta al ocultarla. Si el libro se cierra con la petición en vuelo, el bloqueo se suelta
  en cuanto llega. Sin la API, o denegado por batería baja, se lee igual y sin aviso.
- **Un trabajo del agente que termina con la app oculta deja señal en el icono**
  (`app/js/ai/job-badge.js`), también si falla. El icono solo admite un número: `syncBadge` sigue siendo
  el único que lo escribe y suma 1 a las tarjetas pendientes; al volver queda el número de tarjetas. La
  marca va en localStorage para quitarla aunque el sistema haya matado la página después de ponerla. Sin
  permiso de notificaciones ni `showNotification`.
- **Alcance de la señal:** app instalada en Windows, macOS y ChromeOS. En Chrome de Android el badge no
  existe y en iPhone/iPad solo se ve con permiso de notificaciones, que no se pide (BACKLOG TEC13).
- Tests: `tests/wake-lock.spec.ts` (8) y `tests/job-badge.spec.ts` (8), con las dos API simuladas. Sin
  probar en dispositivos reales.

## 2026-12-19 — Primera visita más ligera: las librerías se guardan cuando hacen falta (TEC14)

Entrar por primera vez bajaba pdf.js, epub.js, Mermaid, sql.js, Temml y el QR antes de abrir un
libro, y además los módulos propios dos veces. Medido contando lo que sale del servidor, en frío y
sin abrir nada: de **10,54 MB (3,73 con gzip) en 393 respuestas** a **3,48 MB (1,34) en 196**.

- **Dos niveles** (`app/sw.js`): `ASSETS` es el shell y se guarda al instalar; `LIBRERIAS` son grupos
  (`epub`, `pdf`, `formulas`, `diagramas`, `anki`, `qr`) que se guardan enteros, al primer uso, en
  `bookreader-static`, que ningún despliegue borra.
- **Se calientan al importar**, en segundo plano (`app/js/vendor-cache.js`, llamado desde
  `library/store.js`): quien mete un libro en un dispositivo quiere leerlo ahí, quizá sin red. Vale
  igual para un dossier o una descarga del sync que no se han abierto nunca. Solo el formato del
  libro. Si se cortó la red, lo completa la siguiente visita. La app instalada guarda los dos lectores.
- **Los módulos propios ya no se bajan dos veces:** el worker revalida (`no-cache`, un 304) en vez de
  volver a pedirlos enteros (`reload`). La garantía de no guardar código viejo es la misma.
- **Actualizar no deja a nadie sin libros:** las librerías ya guardadas se conservan, también las de
  instalaciones antiguas que las tenían en la caché de código. Si una cambia de versión, la nueva se
  trae al actualizar solo a quien ya la usaba, y la vieja se retira cuando la nueva está completa.
- **Fallo arreglado de paso:** si la red se iba a mitad de una actualización, la versión nueva se
  activaba incompleta y borraba la anterior. Ahora se queda la que había y se reintenta.
- **«Preparar para sin conexión»** guarda también el lector del formato, las fórmulas, los diagramas
  y la exportación a Anki, y si no puede lo dice. De paso, los PDF escaneados (JPEG 2000, JBIG2) se
  ven sin red: sus descodificadores no se guardaban.
- Tests con el service worker real y la red cortada: `tests/sw-niveles.spec.ts` (15) y
  `tests/sw-precache.spec.ts`, que vigila los dos niveles. `CACHE_NAME` se sube al integrar.

## 2026-12-19 — CI en cada PR y reabrir un libro ya no te saca de él (TEC21)

- **CI** (`.github/workflows/ci.yml`): `npm run lint` y `npm test` en cada PR y en cada push a `main`,
  en 4 tandas, sin secretos ni reintentos. Lint sin errores (`mcp/src/sources/drive.mjs`, un valor
  inicial que nadie leía).
- **Fallo de la app que destapó el CI** (`app/js/app.js`): si abrías el mismo fichero mientras su
  primera apertura seguía en marcha, esa primera, al fallar tarde, te devolvía a la biblioteca.
  Comparaba ids y las dos aperturas tienen el mismo; ahora compara la apertura. Test en
  `tests/book-meta.spec.ts`, que falla sin el arreglo.
- **Tests que pedían libros que no están en el repo** (13): usan `tests/test.epub` o un PDF y un EPUB
  generados en `tests/fixture-books.ts`. Fuera del CI queda solo `tmp-touch.spec.ts` (sonda sin
  aserciones).
- **Tests inestables** (4): `analysis-study` fallaba todos los sábados y domingos (los datos caían
  enteros en la semana en curso); `composer-picks`, `numeric-example` y `reading-log` no esperaban a
  que acabara lo que medían.

## 2026-12-14 — «Añadir un dispositivo»: emparejado desde el principio y primera descarga que se reanuda

Luis emparejó un Android nuevo por QR. En los logs del Worker y D1 salió bien (claim 200,
sync-token 200, ~350 GET en 6 min), pero el móvil cambió de wifi a datos a mitad de la primera
descarga y vio «Emparejado, pero el primer sync falló», que se lee como «no ha funcionado». Un
intento anterior ni llegó al servidor (ningún `POST /v1/pair` ni claim).

- **Dispositivo nuevo** (`app/js/ui/pair-receive.js`): panel propio en vez de un toast
  «Conectando…» sin fin. Con la clave guardada se titula «Dispositivo emparejado» y pinta la
  descarga como progreso (N de M fichas), que se puede dejar en segundo plano. Si se corta, dice
  que sigue emparejado y se reanuda solo (esperas de 3 s a 60 s, y al llegar `online`), sin volver
  a bajar lo ya aplicado. Al acabar se cierra y lo dice un aviso.
- **Errores que dicen qué hacer:** código usado o caducado (por qué: 10 minutos, un uso, se anula
  al cerrar su ventana; y cómo crear otro), «ya está emparejado» si se reabre en el mismo
  dispositivo, enlace incompleto, y sin red al reclamar (el código no se gasta: «Reintentar»).
  Abierto dentro de otra app (Google Lens, WebView, WhatsApp…): antes de gastar el código ofrece
  copiar el enlace para el navegador de siempre. En Safari de iPhone/iPad avisa de que la app de la
  pantalla de inicio va aparte.
- **Motor** (`sync/engine.js`): la biblioteca se baja ANTES que las fichas de libro, así que una
  primera descarga cortada ya enseña los libros; el bucle emite `bookreader:sync-progress`.
- **Dispositivo origen** (`ui/pair-dialog.js`): instrucciones en tres pasos (dejar la ventana
  abierta, porque cerrarla anula el código) y, al reclamarse, «Emparejado con {dispositivo}» y que
  allí se está bajando la biblioteca.
- Tests: `tests/pair-device.spec.ts` (5 casos: emparejar, red cortada a mitad y reanudación,
  código usado, sin red al reclamar, Google Lens). SW `bookreader-v300`. Solo Pages: el Worker de
  sync no cambia. Sin probar aún en un móvil real (cambio wifi↔datos de verdad, Lens, iOS).
  Commit `eccc2dd`.

## 2026-12-11 — Estudio por voz, fallos de la prueba real: OAuth de claude.ai, lentitud y tandas

Luis probó el estudio por voz con su agente: repasar hablando funcionaba; fallaban tres cosas.

- **OAuth: «cliente OAuth desconocido» antes del consentimiento.** Reproducido en producción con el
  documento CIMD real de claude.ai (`https://claude.ai/oauth/mcp-oauth-client-metadata`). Causa:
  `cimdClient` pedía el documento con `fetch(…, {redirect: 'error'})`, que en Workers **lanza**
  («"error" won't be implemented»); el `catch` lo volvía `null` y TODO cliente CIMD salía
  desconocido. Los tests usaban el `fetch` de Node, que sí lo admite. Ahora `redirect: 'manual'` y
  un 3xx se rechaza; el fetch simulado del test lanza como workerd. El error de `/authorize` dice el
  `client_id`, el motivo (registro dinámico desconocido, documento que no baja, redirige, no es
  JSON, `client_id` que no casa, sin `redirect_uris`) y cómo recuperarse (quitar y volver a añadir el
  conector, o token personal), y queda en el log. Los clientes de DCR no los borra el cron: no era
  la otra hipótesis. **Segundo fallo encontrado en la misma prueba:** sin `scope` en la petición
  (claude.ai no lo manda) el consentimiento proponía solo `read` (`normScopes` siempre añade
  `read`), así que el agente no habría podido apuntar notas; ahora propone el tope entero.
  Commits `a123914` y `58f0117`; rendimiento y `next_cards`, `cbce4f7`.
- **Lentitud de `list_books`/`list_decks`** (12-13 s medidos con ~90 libros): cada libro eran tres
  idas y vueltas EN SERIE (fila en D1, reserva de cuota en D1 y R2). Ahora la fuente precarga lo que
  va a recorrer y el Worker lee con `readMany`: filas en una consulta, una reserva para el lote y R2
  en paralelo (6). Respuestas en JSON compacto y `list_decks` sin libros vacíos por defecto
  (`includeEmpty`), con `tzOffset` y total de vencidas. `list_books` conserva sus campos (lo leen
  `br-audit`, `br-upload` y las skills).
- **`next_cards`** (nueva): las N siguientes que tocan hoy —vencidas, la más atrasada antes, y luego
  nuevas— de un mazo, un libro o todo, con lo justo para preguntar y un cursor por clave de orden
  (lo puntuado sale solo; lo saltado no se repite). La skill/prompt `estudio-por-voz` la usa.
- **Medido en producción (token de Luis, solo lectura; 3-5 llamadas):**

  | Tool | Antes | Después |
  | --- | --- | --- |
  | `list_books` | 11,9–13,0 s · 61,6 KB | 1,2–1,9 s · 44,7 KB |
  | `list_decks` | 11,9–14,0 s · 44,7 KB | 1,2–1,4 s · 16,8 KB |
  | `next_cards` (n=10) | — | 1,2–1,3 s · 6,6 KB |
  | `get_deck` dueOnly (referencia) | 0,5 s | 0,5 s |

- **Probado en producción con la cuenta de humo** (`BOOKREADER_SYNC_SMOKE_LICENSE`, layout propio
  de dos ficheros, borrado al acabar): CIMD de claude.ai y DCR → consentimiento (propone
  `read write`) → `/token` → `initialize`, `tools/list` (27, con `next_cards`), `list_decks`,
  `next_cards` con cursor, `review_cards` `spoken` y `next_cards` sin la puntuada → `/revoke` y 401.
  `client_id` perdido y CIMD roto → 400 con el texto nuevo.
- **Tests:** `mcp-oauth.test.mjs` (+2), `mcp-study.test.mjs` (5 nuevos: orden, filtros, cursor tras
  `review_cards`, `list_decks`, y que recorrer 42 libros cuesta ≤12 sentencias D1 en vez de 90),
  `test:sync` 149/149, `test:mcp` 131/131, E2E del MCP y del consentimiento 20/20.
- **Desplegado:** Worker `54affaf1-b4ee-4438-824c-de409cca4d25`; ayuda (es/en) con `next_cards` y
  «si sale cliente OAuth desconocido».

## 2026-12-11 — OAuth en el MCP remoto: ChatGPT, claude.ai y otros clientes con navegador

ChatGPT solo conecta servidores MCP propios por OAuth (o sin autenticación): no admite un token en
cabecera. El Worker del sync es ahora también servidor de autorización
([ADR-065](DECISIONS.md), pasos por cliente en [`mcp/README.md`](mcp/README.md)).

- **Servidor** (`workers/sync/src/oauth.js`, migración `0011_oauth.sql`): metadatos del recurso
  (RFC 9728) y del servidor (RFC 8414), registro dinámico (RFC 7591) y CIMD, PKCE S256
  obligatorio, `iss` en la vuelta (RFC 9207), `resource` como audiencia (RFC 8707) y revocación
  (RFC 7009). `401` de `/mcp` con `resource_metadata`. Código de un solo uso a 5 minutos, petición
  a 15, token a 90 días (`kind: oauth` en `mcp_tokens`), sin refresh token.
- **Consentimiento en la app** (`app/js/app.js`, `sync/bookreader-auth.js`): `/authorize` manda a
  `#mcp-connect=<id>`; la app enseña el cliente, el dominio de vuelta y los permisos, y al permitir
  manda la clave del sync y la licencia, como al crear un token a mano. Sin el sync de BookReader
  activo en ese navegador, lo dice y no sigue.
- **Tope de permisos:** un token OAuth no puede más que la unión de los tokens creados a mano que
  sigan vivos; la app solo ofrece esos y el Worker lo vuelve a comprobar (`403 scope_exceeds`).
- **Nada cambia para el token en cabecera** (Claude Code, Hermes, `mcp/cli.mjs`).
- **Tests:** `workers/sync/test/mcp-oauth.test.mjs` (8: metadatos y `401`, flujo completo, tope,
  prueba de cuenta, errores de `/authorize`, código de un solo uso y `resource`, CIMD, revocación y
  caducidad) y `tests/mcp-oauth-consent.spec.ts` (2: permitir con el tope y volver con `code` e
  `iss`; rechazar con `access_denied` y petición caducada). `test:sync` 142/142, `test:mcp`
  131/131.
- **Desplegado:** migración 0011 aplicada en D1, Worker `13a51eb5-de3f-4903-980a-6b5316ebabda`,
  app `d98de48` (`bookreader-v299`). **Probado en producción** con un cliente real (script con
  registro dinámico + PKCE) y el consentimiento en la app desplegada, con la cuenta de humo: el
  diálogo ofreció solo `write` (el tope del token a mano), token `read write` a 90 días, el código
  reusado da `invalid_grant`, `list_decks`, `skills/list` + `resources/read` de la skill y
  `prompts/get` con el token OAuth; el token en cabecera de siempre sigue dando `list_decks`;
  tras `/revoke`, `401`. CIMD probado solo en test (con `fetch` simulado).

## 2026-12-11 — Estudio por voz desde el MCP; skills y prompts servidos por el MCP

Para estudiar los mazos con un agente de voz (Hermes, ChatGPT voz…) conectado al MCP: el agente
pregunta la tarjeta, el lector contesta con sus palabras, el agente juzga, explica lo fallado con
el pasaje del libro y apunta la nota.

- **`review_cards` con modo y veredicto** (`mcp/src/write-tools.mjs`): por repaso, `mode`
  (`reveal` por defecto, `spoken`, `written`) y, con los dos últimos, `answer`, `verdict`
  (good · partial · wrong, el vocabulario del corrector de la app) y `comment` (campo nuevo del
  intento, solo si llega). Sin campos nuevos el intento es idéntico al de antes (test que fija sus
  claves). La respuesta trae `mode` y `dueDate`. `get_attempts` resume `spoken` aparte (acierto por
  veredicto o, sin él, por la nota) y filtra por él.
- **La app con un modo nuevo en el registro** (`app/js/ai/study-stats.js`): `spoken` cuenta como
  practicado (no como «solo girar») y en la retención; fuera de la calibración, porque ahí la nota
  también la pone el agente. El sync de intentos es unión por uid y no mira el modo.
- **`get_deck` con `dueOnly`** (+ `tzOffset`): solo lo que toca hoy para el lector, vencidas
  primero (la más atrasada antes) y luego las nuevas, con `study {today, due, new}`; `dueDate`
  (fecha) junto a `due` (días desde epoch) en todas las tarjetas.
- **`get_passage`** (`mcp/src/text-tools.mjs`, permiso texto): el pasaje de un ancla `aN` y sus
  vecinos del mismo capítulo, ~300 palabras (`words` 50-1500).
- **Skills por MCP** (extensión `io.modelcontextprotocol/skills`, SEP-2640, revisión 2026-07-28;
  `mcp/src/skills.mjs` y `workers/sync/src/mcp.js`): `server/discover`, `skills/list`,
  `skills/get`, `resources/list|read|templates/list` sobre `skill://bookreader/…` con manifiesto
  (sha256 y tamaño de los bytes servidos). El servidor atiende las dos épocas: `initialize`
  (≤ 2025-11-25, misma forma de respuesta y ahora también 2025-11-25) y peticiones con la versión
  en `_meta` (`resultType`, `ttlMs`/`cacheScope`, `-32022` con una versión desconocida). Sirve la
  skill **`estudio-por-voz`**, también como **prompt MCP** (`prompts/list|get`), y las
  `instructions` la mencionan.
- **Tests:** `workers/sync/test/mcp-voice.test.mjs` (11), `tests/analysis-study.spec.ts`
  (intentos de voz en estadísticas y en la pantalla de Análisis).
- **Desplegado:** Worker `bookreader-sync` versión `515e4dd5-6001-41f8-863c-3e46acb71b26` y la app
  como `bookreader-v298`. Probado contra producción: `initialize` (SDK de TypeScript 1.30.1 y de
  Python 1.30.0, negocian 2025-11-25 y ven prompts, recursos y la extensión), `server/discover`,
  `skills/list` + `resources/read` (digest y tamaño casan), `prompts/get`, `get_deck dueOnly` en
  el mazo de DDIA cap. 8 (19 vencidas y 23 nuevas hoy), `get_passage a1402` y `review_cards`
  `mode: spoken` solo en `dry_run` (ningún repaso real apuntado).
- **Arreglo (mismo día, commit `d675ac2`):** con la versión 2026-07-28 solo en la cabecera
  `MCP-Protocol-Version`, `skills/list`, `skills/get` y `resources/read` salían sin `resultType`,
  `ttlMs` ni `cacheScope`. Ahora esas tres respuestas los llevan siempre y la cabecera cuenta como
  época moderna. Test en `mcp-voice.test.mjs` (12). Worker `4ec13dc3`, comprobado en producción.
- **Documentación:** ejemplos de las tools, qué clientes cargan la skill y cómo conectar cada
  cliente en [`mcp/README.md`](mcp/README.md).

## 2026-12-08 — PDF nuevo en scroll; portada para los libros que llegan sin ella

- **Modo al abrir un PDF** (`pdf-reader.js`): uno que se abre por primera vez (sin modo ni
  página guardados) entra en **scroll** y lo recuerda. Uno ya leído sin modo guardado sigue
  paginado, como se leía, y el que elige el lector se respeta. Antes, sin modo guardado, se
  heredaba el del último PDF abierto.
- **Portadas** (`library/cover-backfill.js`, nuevo): un libro subido por el MCP, o importado en
  otro equipo que aún no lo abrió, se quedaba con iniciales en todos los dispositivos, porque la
  portada solo se pintaba al abrirlo. Ahora, con la biblioteca a la vista y en un rato libre, se
  saca del fichero (local o del sync) **por rangos, sin descargarlo**: la página 1 del PDF con
  pdf.js, y del EPUB el índice del zip, el OPF y la imagen que declara (`DecompressionStream`).
  Se guarda en la ficha y el sync la sube a covers.json para los demás. Lo que no da portada
  se reintenta al día siguiente; la marca es local (`cover_tries` en SKIP_KEYS del sync).
- **Tests:** `tests/cover-backfill.spec.ts` (PDF y EPUB de 14 MB sin portada: la sacan en
  segundos con la descarga entera frenada a 60 s, y llega al otro dispositivo) y
  `pdf.spec.ts` (PDF nuevo en scroll). `pdf-spread`, `pdf.spec` «pantalla densa» y
  `pdf-touch-select` fijan el modo o el párrafo que prueban: el de la selección táctil quedaba
  en scroll dentro de la banda de 64 px donde arrastrar desplaza la página.

## 2026-12-08 — pdf.js 3.11 → 5.7

- **`app/vendor/pdfjs-5.7.284/`** (build «legacy»: la moderna exige navegadores de 2023 en
  adelante): `pdf.min.mjs`, el worker y los wasm de JPEG 2000, JBIG2 e ICC. Fuera la 3.11.174
  (de 2023, sin mantenimiento). El SW la borra de la caché permanente (`VENDOR_JUBILADO`).
- **`vendor-loader.js`**: desde la 4, pdf.js solo se publica como módulo ES; se carga con
  `import()` y se deja en `window.pdfjsLib`. `pdfDocOptions()` da el `wasmUrl` a todos los
  `getDocument` (lector, troceado, portada al publicar); sin él pdf.js cae a decodificadores JS.
- **Capa de texto**: `renderTextLayer` ya no existe; ahora `new TextLayer().render()`. Su CSS
  (tamaño de letra y escala por variables) va copiado en `main.css`, con `z-index: 0` en la
  capa: sin él, los trozos de texto tapaban los enlaces del PDF.
- **Medido**: abrir hasta la primera página nítida (móvil dpr 2,6, CPU ×4, tres PDF, 3 rondas)
  queda igual que con la 3.11, dentro del ruido (0,4-1 s las dos). No es una mejora de
  velocidad: es ponerse al día. La CVE-2024-4367 de la 3.11 no era explotable aquí: la CSP sin
  `unsafe-eval` ya impedía el `eval` de fuentes.
- **Soporte**: el worker es de módulo (Safari 15+). WebKit pasa lo mismo que con la 3.11 (sus 7
  fallos son del arnés: `page.pdf()` solo existe en Chromium y su IndexedDB no guarda blobs).
- **Tests:** `pdf-worker-first-use.spec.ts` comprueba la versión y que los wasm se sirven.

## 2026-12-07 — Cada app de Raiatech con su licencia

- **Decisión de Luis**: BookReader Plus y Areté Plus son licencias independientes. Como las dos
  venderán desde la misma organización de Polar, una key de una app no puede abrir la otra.
- **Worker de sync** (`checkLicense`): exige `SYNC_BENEFIT_IDS`. Con `POLAR_ORG_ID` pero sin la
  lista, ninguna key de Polar entra (503 `not_configured`); antes, con la lista vacía, valía
  cualquier key de la organización. Las `TEST_LICENSES` siguen igual.
- **App** (`license.js`): `CONFIG.benefitId` nuevo. Al activar y al validar se compara con el
  `benefit_id` que devuelve Polar; una key de otra app no activa Plus («Esta licencia es de otra
  app de Raiatech…») y, si cambia al validar, se marca revocada sin borrar nada.
- Hoy no cambia nada en producción (sin Polar): al lanzar, rellenar `organizationId` y `benefitId`
  en `license.js` y `POLAR_ORG_ID`/`SYNC_BENEFIT_IDS` en `workers/sync/wrangler.jsonc`.
- Tests: `workers/sync/test/sync.test.mjs` (licencia de otra app) y `tests/license.spec.ts`
  (key de Areté rechazada al activar y al validar).

## 2026-12-07 — PDF en el móvil: la mitad de memoria de canvas

- **Medido** (móvil 412×860, dpr 2,6, cuatro PDF reales): cada página llevaba un canvas de
  10-11 MB (1450×2053) por el sobremuestreo 1,5×, y en scroll había 6-14 vivos: 63-73 MB.
  Paginado, 3 (la visible y las dos guardadas para pasar página al instante).
- **`pdf-reader.js` (`sobremuestreo()`):** en pantallas de dpr ≥ 2, el canvas base va a la
  densidad de la pantalla a zoom 1 (ya es nítido) y sigue al zoom hasta 1,5× cuando se lee
  ampliado; por encima, el parche de detalle de siempre. Con dpr < 2 sigue a 1,5×. «Ajustar
  al texto» no cuenta como zoom: el recorte va dentro del ajuste.
- **Después:** 28-32 MB en scroll (−55 %), y como hay menos píxeles que rasterizar, lo visible
  queda listo al parar un 30 % antes (950 → 690, 750 → 505 y 665 → 460 ms de mediana).
  Coste: al pellizcar desde zoom 1 se ve más blando hasta que llega el parche (220 ms).
- **Test:** `tests/pdf.spec.ts` «PDF en pantalla densa».

## 2026-12-07 — PDF: miniatura de la página en la barra de progreso

- **Burbuja de la barra** (`initProgressScrub` en `app.js`): al arrastrar o señalar, en un
  PDF enseña la miniatura de la página a la que se saltaría, encima del número y el capítulo.
  Sale de las miniaturas de `pdf-thumbs.js`; si esa página aún no la tiene, `pdf-reader.js` la
  pide en el acto (`pedirMiniatura`, solo la última señalada) y llega con `reader:pdf-thumb`.
- **De noche** la miniatura va invertida como el canvas. Arreglado de paso: la miniatura
  fantasma del scroll (fondo del `.pdf-scaler` sin canvas) se quedaba blanca en modo noche, y
  un tirón era un fogonazo de páginas blancas.
- **No se generan miniaturas con la biblioteca abierta, sin abrir el libro:** exigiría cargar
  el PDF entero en pdf.js desde la biblioteca (78 MB el más grande medido) y rasterizar cientos
  de páginas sin que nadie lo pida. El generador ya arranca al abrir el libro, empieza por la
  página actual y guarda lo hecho, así que solo se gana el primer minuto de la primera lectura.
- **Tests:** `tests/progress-scrub.spec.ts` (miniatura pedida al vuelo) y
  `tests/pdf-thumbs.spec.ts` (fantasma invertido de noche; la pintada, una sola vez).

## 2026-12-07 — PDF: nítido antes al parar el scroll

- **Medido** (móvil 412×860, dpr 2,6, CPU ×4, tres PDF reales, 8 paradas por libro): el canvas
  de una página cuesta 45-75 ms, pero detrás iban la capa de texto (55-100 ms) y enlaces y
  subrayados (~70 ms), y la segunda página visible esperaba todo eso de la primera.
- **`pdf-reader.js`**: al parar, primero el canvas de TODAS las páginas a la vista (fase
  «lienzo», `dataset.lienzo`) y después sus capas (`ponerCapas`). `reader:pdf-page-rendered`
  y `dataset.rendered` siguen llegando con la capa de texto puesta.
- **Descartado con medida:** un borrador a 1× antes del bueno. Lo caro es la lista de
  operadores de pdf.js, igual a cualquier escala: el borrador costaba 50-60 ms contra 63-75 del
  bueno, y en PDF con imágenes más que el bueno.
- **Después**, mediana hasta ver nítidas las visibles: 1.090 → 805 ms y 700 → 545 ms en los dos
  PDF pesados; igual (~515 ms) en el ligero, donde el texto seleccionable llega ~160 ms más tarde.
- **Tests:** `tests/pdf-thumbs.spec.ts` (los lienzos visibles antes que la primera capa de
  texto). `pdf-deeplink-scroll` y `pdf-text-anchor` esperan a que la ficha del libro esté
  guardada: la leían en cuanto veían el canvas y, con el canvas antes, la carrera salía más.

## 2026-12-07 — PDF del sync: se abre sin esperar a la descarga

- **Antes**, abrir en el móvil un PDF subido desde otro dispositivo bajaba el fichero entero y
  luego lo abría: con un origen lento, 23 s para 13 MB. Medido con rangos, la página 30 de PDFs
  de 0,9-78 MB necesita 0,3-1,3 MB en 6-20 peticiones.
- **Ahora** el lector abre leyendo por rangos (`PDFDataRangeTransport`, trozos de 64 KB, 3
  reintentos) mientras la descarga de siempre sigue debajo; en cuanto el fichero está en local,
  lee de él. EPUB sigue igual: epub.js necesita el zip entero.
- **Google Drive** (`drive-provider.js`): `Range` sobre `alt=media`, el fichero va en claro.
- **Sync de BookReader** (`bookreader-provider.js`, `sync-crypto.js`): el blob va cifrado en
  bloques AES-GCM de 4 MB. GCM con IV de 96 bits es CTR con contador `IV‖(2+j)`, así que un
  tramo se descifra con AES-CTR (misma clave HKDF) sin bajar el bloque entero. Eso no autentica:
  la autenticación llega con la descarga completa (GCM + SHA-256 contra el bookId), y si falla
  el lector se cierra con «No se pudo descargar el libro.» y no se guarda nada. El agente, los
  subrayados pendientes y el recuento de palabras esperan a esa descarga verificada.
- **Worker de sync**: `GET` de ficheros acepta `Range: bytes=a-b` (206/416, `Content-Range`
  expuesto por CORS). **Worker libros**: reenvía `Range` a la fuente y devuelve su 206; la
  biblioteca libre sigue bajando entero porque el bookId es el hash del fichero.
- **Medido** (`tests/pdf-stream-sync.spec.ts`, PDF de 8 MB con la descarga entera frenada a 6 s):
  abierto en ~0,9 s con 10-12 peticiones por rango, por los dos proveedores. Un byte manipulado
  en el blob cifrado cierra el libro y no lo guarda.

## 2026-12-07 — Scroll de PDF: sin páginas en blanco en un tirón

- **Medido antes** (Chromium, móvil simulado 412×860 a dpr 2,6, CPU ×4, dos PDF reales de 43 y
  176 páginas): a 800 y 2.500 px/s el rasterizado sigue al scroll, pero a 6.000 px/s **el 75-82 %
  de los fotogramas enseñaba alguna página en blanco** y tardaba 0,4-0,7 s en verse nítida al
  parar. Solo había miniatura de lo ya pintado, así que una primera pasada era blanco.
- **Descartado con medida:** pintar 2-3 páginas en paralelo (137 → 139-147 ms/página; nada) y
  subir pdf.js 3.11 → 5.4 (abre antes, 120 → 70 ms, pero pinta igual: 176 vs 177 ms/página).
- **`app/js/pdf-thumbs.js`** (nuevo, base `bookreader_pdf_thumbs`): miniaturas JPEG de 160 px por
  página (~5 KB), guardadas por id canónico. Derivadas y locales: no viajan en el sync, y se
  borran al borrar el libro o liberar su descarga (`library/store.js`).
- **`app/js/pdf-reader.js`**: (1) generador en segundo plano (`startThumbs`) que pinta la
  miniatura de cada página en ratos muertos —solo con el lector quieto, cediendo a cualquier
  render de verdad, que la cancela—, empezando por las de delante; las guardadas se reponen al
  abrir. (2) La miniatura sale en cuanto el hueco entra en el margen del observer
  (`prepGhost`), no cuando la cola le da turno. (3) Por encima de 4 pantallas/s no se empieza a
  pintar (`tironHasta`): lo pintado ya habría pasado de largo y retrasaba la página en la que se
  para.
- **Medido después**, mismo montaje a 6.000 px/s: **0 % de fotogramas en blanco** (todo
  miniatura) y el doble de fotogramas servidos (108 → 228 y 111 → 165 en 4 s). A 800 y 2.500 px/s
  igual que antes. El tiempo hasta nítida al parar no cambia (~0,5 s: suelen quedar dos páginas
  a la vista y cada una cuesta lo que cuesta); pintar primero en baja resolución daría ~1,5-2× en
  PDF de texto y nada en revistas, y queda fuera de este cambio.
- **Test:** `tests/pdf-thumbs.spec.ts` — se generan y guardan todas sin pintarlas y se borran con
  el libro; y un tirón con el rasterizado frenado (`getPage` a 1,5 s) no enseña ningún hueco.
  Contra el código anterior ese test da 72 fotogramas en blanco; con el nuevo, 0 (10/10).
  SW `bookreader-v292`.

## 2026-12-02 — El enlace compartido ya puede enseñar tarjeta al compartirse en X

- **Causa:** `robots.txt` tenía `Disallow: /s/` para todos. La puerta `/s/` declara sus `og:` y
  una imagen 1200×630 con `summary_large_image`, pero **Twitterbot y el resto de crawlers de
  vista previa obedecen robots.txt**: no los leían y el enlace salía en el tuit como URL pelada.
  No era privacidad de más: la no indexación ya la da `<meta name="robots" content="noindex">`.
- **Arreglo:** se quita el `Disallow: /s/` (queda `Disallow: /app/`). Los crawlers de IA siguen
  bloqueados por el bloque gestionado de Cloudflare, que es donde toca.
- **Test:** `tests/landing-map.spec.ts` fija que la directiva no vuelva —anclada a la directiva
  (`/^Disallow:\s*\/s\//m`), porque el comentario que la explica la menciona— y que `/app/`
  siga fuera. 10/10 del spec.
- **Ojo al verificar en X:** la tarjeta de un tuit ya publicado está cacheada; hay que refrescarla
  con el validador de tarjetas o publicar el enlace de nuevo.

## 2026-12-02 — El orden de un dossier compartido se respeta al importar

- **`app/js/share/import.js`**: los libros de un dossier entraban con el MISMO `addedAt`
  (`now`), y «Recientes» ordena por esa marca en descendente: con el empate, la rejilla salía
  barajada (medido con el enlace de las 15 turras de Recuenco: 10, 05, 06, 01, 15…). El orden
  del paquete es deliberado —una serie numerada, un curso, una estantería que su autor ordenó—
  y se perdía en la primera pantalla que ve el receptor.
- **Arreglo:** `addedAt` escalonado 1 ms por posición, con el PRIMERO del paquete como el más
  reciente. Así el criterio por defecto reproduce el orden del dossier sin tocar el formato del
  paquete (el `.bookreader` y los enlaces ya emitidos se comportan bien con la app nueva).
- **Verificado end-to-end** con el enlace real, en una sesión de navegador limpia: importar y
  leer la rejilla con «Recientes» da 01 · … · 15. Test en `tests/share-dossier.spec.ts` con el
  mismo comparador que la vista. SW `bookreader-v291`, desplegado (commit `70224e7`).

## 2026-12-02 — El orden de la biblioteca se recuerda

- **`app/js/library/view.js`**: `sortBy` vivía solo en memoria y volvía a «Recientes» en cada
  carga, así que una colección ordenada por título (una serie numerada, p. ej. «01 · …») se
  desordenaba sola al recargar. Ahora se guarda en `localStorage` (`bookreader_lib_sort`) con el
  mismo criterio que el plegado del rail: es una preferencia de **vista**, no un dato de la
  biblioteca, y no viaja en el sync.
- **Sigue sin haber orden manual por libro** dentro de una estantería: las únicas opciones son
  Recientes · Título · Autor. Un orden elegido a mano pide un campo por libro y su UI, y eso es un
  ítem de producto, no un parche. Mientras tanto, el prefijo numérico en el título ordena una
  colección con el criterio «Título» — así se dejaron las 15 turras de Recuenco.
- **Trampa medida al implementarlo:** declarar `const SORT_KEY` *después* de `let sortBy =
  loadSortBy()` no rompe nada visible: la función lanza un `ReferenceError` de zona muerta que su
  propio `try/catch` se traga, y la preferencia no se guarda nunca. El test lo cazó (recargar y
  seguir en «Recientes»); la clave va declarada arriba y el comentario lo dice.
- **Tests:** nuevo caso en `tests/library-organize.spec.ts` (ordena por título y la elección
  sobrevive a la recarga), 7/7 del spec y 3/3 de `sw-precache` en verde. SW `bookreader-v290`,
  desplegado a Pages (commit `07c328d`).

## 2026-11-30 — P61 en EPUB: el lector pone el CFI a los subrayados que llegan con su texto

- **`app/js/epub-anchor.js`** (nuevo): busca el texto en el DOM de cada sección, cargada con
  epub.js sin pintarla (como `segment.js`), con el mismo esqueleto de casado que el PDF, y el CFI
  sale de `section.cfiFromRange(range)`, la misma cuenta que hace el lector al seleccionar. Todos
  los pendientes en UNA pasada: cada sección se carga e indexa una vez (de ~25 s a 0,6 s para 69).
- **Identidad:** el pendiente nace con `uid` UUID e `id` `txt-…`; al colocarlo, `id` y `cfi` pasan
  a ser el CFI y el `uid` no cambia, que es lo que funde el sync. Si ese pasaje ya estaba subrayado
  a mano, el pendiente se funde en él (con su nota). La lista lateral, el minimapa y compartir no
  tropiezan con un subrayado sin CFI (compartir lo deja fuera hasta que tenga sitio).
- **Medido con 122 subrayados reales** (*El pez en el agua*, 69; *Los últimos días de los incas*,
  53), quitándoles el CFI y buscando sin pista: 121 en su sitio (108 con CFI idéntico al original
  y 13 con el mismo pasaje salvo un espacio o un signo en el borde de la selección original), 1
  ambiguo («TUCÍDIDES», en 4 epígrafes: se marca, no se elige) y **0 mal colocados**.
- **MCP:** `add_highlights` acepta EPUB (solo `text`, `chapter` opcional) y `copy_annotations`
  copia hacia un EPUB, sin pista de sección del libro viejo (otra edición puede tener otra
  estructura y elegiría mal un pasaje repetido).
- **Tests:** `tests/epub-text-anchor.spec.ts` (reabrir, CFI que recupera exactamente el pasaje,
  «sin colocar», sin duplicar al subrayar a mano) y 2 casos más en `mcp-highlights.test.mjs`.
  `test:sync` 121/121, `test:mcp` 131/131 y 67 de la app en verde (`bookreader`, `pdf`,
  `highlight-edit`, `share-reader`, `merge`, `book-identity`, `sw-precache` y los dos de P61).
  SW `bookreader-v289` (precache de `epub-anchor.js`).

## 2026-11-30 — P61: subrayar por texto y pasar anotaciones a otra versión del libro (PDF)

Caso: el mismo día, pasar 8 subrayados de un PDF a su versión recompilada costó media sesión
(PyMuPDF, casar palabras, pintar para comprobar) y la nota de libreta no se pudo pasar.

- **El lector coloca** (`app/js/pdf-anchor.js`, nuevo): un subrayado de PDF sin `rects` se busca
  al abrir el libro en el `getTextContent()` de pdf.js, sin pintar la página: la página indicada,
  sus vecinas y, si no, todo el libro. Casa por esqueleto (letras y números, sin tildes, ligaduras
  abiertas) e incluye la puntuación del borde. El ancho de cada carácter sale de las métricas AFM
  de Times/Helvetica según la familia que declara pdf.js: repartirlo a partes iguales desviaba el
  final hasta un 3,8 % de página. Lo que no aparece, o aparece más de una vez, queda «sin colocar»
  con el motivo y las páginas candidatas en la lista de subrayados, y no se reintenta (el libro no
  cambia sin cambiar de id).
- **Medido con el PDF real** (pdf.js 3.11.174 en Node, la versión de la app): 8/8 pasajes en su
  página, con la pista desplazada +3 en la mitad, y error máximo 0,16 % de página frente a los
  rects de PyMuPDF (contrato: ≤0,5 %). Un texto ausente da `not_found` y uno repetido, `ambiguous`.
- **MCP:** `add_highlights` acepta pasajes sin `rects`; nuevo `copy_annotations {from, to}` pasa
  subrayados (como anclas de texto) y notas de libreta (con su conversación, `uid` nuevos y las
  citas `[[aN]]` re-ancladas al pasaje del libro nuevo con el mismo texto, o al único que contiene
  su comienzo: un pasaje de PDF arrastra el pie de página, «7 / 23» → «7 / 34»). Dos subrayados
  iguales en el viejo se funden sin perder la nota, y uno que ya estaba sin nota recibe la suya.
  Repetir no duplica.
- **Tests:** `tests/pdf-text-anchor.spec.ts` (abre, coloca, pinta y marca «sin colocar» por el
  camino real de reapertura), `mcp/test/pdf-anchor.test.mjs` (5) y 3 casos nuevos en
  `workers/sync/test/mcp-highlights.test.mjs`. `test:sync` 118/118, `test:mcp` 131/131, y
  `pdf.spec`, `highlight-edit`, `sw-precache`, `merge`, `book-identity`, `purge-orphans` y
  `share-reader` en verde. SW `bookreader-v288` (precache de `pdf-anchor.js`).
- **Pendiente:** EPUB (el ancla es un CFI y el `uid` de un subrayado EPUB es su CFI: ver P61).

## 2026-11-30 — MCP: `add_highlights`, subrayados de PDF escritos por un agente

Caso: al rehacer un PDF propio cambia su SHA-256 y BookReader lo trata como libro nuevo; los
subrayados del anterior no pasaban porque el MCP podía leerlos y no escribirlos.

- **`add_highlights`** (`mcp/src/write-tools.mjs`, scope `write`): crea subrayados con la forma de
  `highlights.js · addPdf` —`uid` nuevo, `id pdf-<pág>-…`, `rects` fraccionales, «Pág. N»,
  `timestamp`/`updatedAt`— más `editedBy: agent:<token>`, en `local['highlights_<id>']`. Los
  dispositivos los funden por `uid` como los suyos (`layout.js · MERGE_PREFIXES`).
- **Lo que rechaza sin escribir:** pasaje ya subrayado en esa página, rects fuera de 0..1 o de la
  página, color que no sea `#rrggbb`, libros EPUB (ficha con `format` o subrayados con CFI) y ids
  que no están en el catálogo: `writeBook` sobre un id desconocido habría creado un
  `books/<id>.json` fantasma.
- **Test:** `workers/sync/test/mcp-highlights.test.mjs` (2 casos). `test:sync` 115/115,
  `test:mcp` 126/126.

## 2026-11-29 — Biblioteca libre: la página la encabeza la biblioteca, con géneros y un buscador que ordena

Caso: `/samples/` y `/es/muestra/` seguían titulándose «Cuatro libros» con 48.685 obras debajo, la
materia era LoCC de bibliotecario («Literatura románica») y la lista abría en orden alfabético
(«!Tention», «813»).

- **Página:** h1, `<title>`, description y OG hablan de la biblioteca; el buscador va justo debajo
  y las cuatro ediciones con portada pasan a «Cuatro para empezar». Créditos al día (regla de
  Gutenberg en España, de dónde salen géneros y destacados).
- **Géneros** (`scripts/catalogo-generos.mjs` → `assets/muestra/generos.json`, commiteado):
  22 géneros de lector en dos tiras (Ficción / No ficción), un género por obra para que los
  contadores sumen el total. Salen de las etiquetas de cada fuente: «Category: …» y materias del
  CSV de Gutenberg (LoCC de reserva), los 20 tags de Standard Ebooks y las 35 categorías de
  Elejandría. Prioridad medida contra el CSV: humor detrás de novela («Emma» salía humor), teatro
  antes que poesía, terror solo declarado («Cuento de Navidad» salía terror), historia detrás de
  filosofía y religión (Gutenberg usa «History - <época>» como sello de periodo).
- **Destacados** (orden por defecto): puntos de las estanterías curadas de Gutenberg (Classics of
  Literature, Best Books Ever, Harvard Classics, Best Loved Spanish…), puesto de popularidad de
  Standard Ebooks y los 50 libros y 20 autores más descargados de Elejandría. No hay descargas de
  Gutenberg: gutendex no contestó (60 s) y gutenberg.org da 503. Abre con Don Quijote, Noches
  blancas y El arte de la guerra en español; Aeneid, Don Quixote y Frankenstein en inglés.
- **Elejandría con sus títulos:** título y autor se toman de la ficha («La República», «Platón»);
  antes salían de la URL («La Republica», «Platon», «Dostoyevski Fiodor»). Entre «Libros de» y el
  nombre hay un espacio duro (U+00A0): la regex necesita `\s`.
- **Buscador:** palabras en cualquier orden y sin tildes ni puntuación; puntúa palabra entera >
  trozo, título y autor por igual, y desempata lo destacado («austen» trae sus novelas antes que
  los libros sobre ella). El autor de cada fila es un botón que busca sus obras. Estado en la URL
  (`?q=&genero=&idioma=&epoca=&edicion=&orden=`) y «Quitar filtros». Fuera el desplegable de
  materia LoCC.
- Año del autor para 971 de 1.548 obras de Standard Ebooks (voto mayoritario por autor en
  Gutenberg, ≥60 %: el año de una obra es el del firmante más antiguo).
- En el teléfono cada tira de géneros se desliza, conserva su posición al repintarse y trae a la
  vista el género elegido.
- Tests: `tests/samples-landing.spec.ts` reescrito (10 casos, las dos páginas): contadores que
  cuadran, género en la URL, palabras en cualquier orden, autor antes que libros sobre él, vista
  inicial no alfabética, estado restaurado, autor-botón y «Quitar filtros», orden por época.

## 2026-11-26 — Modo scroll (táctil): desplazarse ya no selecciona texto

Caso: leyendo un EPUB en modo scroll, al desplazarse con el dedo se seleccionaba texto sin querer.

- **Causa:** la pulsación larga de `touch-select.js` se cancelaba si el dedo se movía más de 12 px
  medidos en coordenadas del IFRAME. En scroll el iframe del capítulo viaja con el dedo, así que esa
  coordenada solo cambia lo que el navegador tarda en arrancar el scroll (el «slop») y luego se
  queda quieta (medido con CDP: el contenedor baja 225 px y `clientY` pasa de 500 a 485 y ahí se
  queda). En Android (8 dp) e iOS (~10 pt) el slop es menor que 12: a los 380 ms saltaba la
  pulsación larga en mitad del scroll y el resto del arrastre extendía la selección.
- **Arreglo:** el movimiento se mide en coordenadas de PANTALLA (toque + posición del iframe) y la
  pulsación larga se cancela además en cuanto el contenido se ha desplazado bajo el dedo (>4 px en
  el contenedor o en el documento), venga el scroll de donde venga. Y un toque que llega con el
  contenido aún desplazándose (<250 ms) es el dedo que frena la inercia: no arma la pulsación
  larga, como hace el sistema. La pulsación larga quieta sigue seleccionando; escritorio (selección
  nativa) no cambia.
- Test nuevo `tests/scroll-no-select.spec.ts`: scroll con slop pequeño, arrastre real por CDP y
  frenar la inercia no dejan selección (el primero y el
  tercero fallan con el código anterior); pulsación larga quieta y doble clic de ratón seleccionan y el
  subrayado se guarda; la rueda no selecciona. SW `bookreader-v287`.

## 2026-11-25 — Análisis: un libro, con su curva como única gráfica, y el resumen en el teléfono

Auditoría de Análisis, paso 11 (P10).

- Con un libro en «Todo», la curva de avance es la única gráfica del bloque: las columnas por día o
  mes de debajo contaban lo mismo de otra forma. Con otro periodo vuelven las columnas.
- Orden con un libro: resumen y curva, «Lo que te queda», Estudio y «Lo que viene» con «Repasar
  este libro»; abrirlo en el lector, con «Abrir» junto al ámbito.
- En el teléfono (≤ 600 px) el tiempo de repaso baja a una línea bajo el héroe (con un libro de
  10 h 34 min el héroe se partía en dos líneas), y el segmentado de periodos cabe a 360 px.
- Test en `tests/analysis-periods.spec.ts`.

## 2026-11-25 — Análisis: el ajuste del algoritmo, plegado; la nota, una vez; el vacío, con salida

Auditoría de Análisis, paso 8 (P2, P9).

- «Ajustado a tu memoria» es un ajuste, no una cifra del periodo: va en un `<details>` plegado que
  dice en una línea cómo va («72 de 400 repasos», «con tus parámetros»). Se abre solo cuando hay
  algo que decidir (calcular, aceptar, descartar) y respeta lo que el lector abre o toca aunque la
  pantalla se repinte (si no, tras «Usar los míos» se plegaba y escondía «Volver a los de serie»).
- La nota «solo cuenta lo que se leyó a ritmo humano» sale una vez (se repetía en el vacío y al pie).
- El vacío explica qué se verá aquí y tiene salida: «Ir a mis libros».
- Un periodo con estudio y sin lectura dice «Sin lectura en este periodo» en una línea, en vez del
  bloque vacío grande en mitad de la pantalla.
- Tests en `tests/analysis.spec.ts` y `tests/analysis-study.spec.ts`.

## 2026-11-25 — Análisis: «Lo que viene» dice que no sigue al periodo y acaba en «Repasar»

Auditoría de Análisis, paso 7 (P1, P6).

- Es lo único de la pantalla que no depende del periodo (hoy y los próximos 7 días): lo dice en su
  título y se ve con cualquier periodo, también al mirar semanas pasadas.
- El botón «Repasar (n)» vive aquí, junto a lo que vence (antes «Repasar este libro» flotaba solo
  bajo el selector de ámbito y en la biblioteca entera no había). Con un libro o una estantería,
  repasa ese ámbito; sin nada que venza hoy, no sale.
- Barras de la previsión en `--text-faint` (≥ 3:1 con el fondo; con `--accent-soft` eran 1,14:1).
- Tests en `tests/analysis-study.spec.ts`.

## 2026-11-25 — Análisis: estudio compacto

Auditoría de Análisis, paso 6 (P1, P2, P3).

- Tres cifras (Repasos, Días con repaso, Racha) en vez del segundo héroe de tiempo (que ya está en
  el resumen) y cuatro baldosas.
- Retención real como barra con una marca en el objetivo del 90 % y su n al lado; la valla de 30
  repasos y la frase de lectura se quedan.
- Practicado frente a solo girar, como una barra («7 de 50»), en vez de dos baldosas que no se sumaban.
- Comprensión a las 2 semanas y Calibración, juntas en un par de recuadros; la comprensión dice que
  cuenta todo el historial y no solo el periodo (antes no lo decía y no cambiaba con el rango).
- Fuera «Repasos por día»: repetía la forma de la gráfica de lectura y «días con repaso» ya da el hábito.
- Las baldosas pierden la caja `--surface-2` (blanca en claro, gris en oscuro): misma maqueta en los
  dos temas.
- Tests en `tests/analysis-study.spec.ts`.

## 2026-11-25 — Análisis: resumen con una cifra que lidera y una línea de hechos

Auditoría de Análisis, paso 5 (P3, P6).

- Arriba manda el tiempo leído (la cifra validada de siempre, con su delta); el tiempo de repaso va
  a su lado, más pequeño, en vez de ser un segundo héroe más abajo.
- Las baldosas Páginas / Subrayados / Notas pasan a una línea («63 páginas · 7 subrayados») que no
  enseña ceros. Las baldosas tenían `--surface-2`, que en claro es el blanco de la tarjeta: en claro
  eran texto suelto y en oscuro cajas.
- Fuera el título «Lectura» del primer bloque: el resumen es lo primero y el héroe ya dice qué es.
- Test en `tests/analysis.spec.ts` (línea sin ceros, sin baldosas, sin cifra de repaso si no hay estudio).

## 2026-11-25 — Análisis: accesibilidad de gráficas, títulos y «Revisar»

Auditoría de Análisis, paso 9 (P4, P8).

- Las gráficas de columnas eran `role="img"` con columnas enfocables dentro: el teclado pasaba por
  ellas y el lector de pantalla no las anunciaba (los hijos de un `img` son presentacionales).
  Ahora son `role="group"` con su `aria-label`.
- «Retención real», «Comprensión a las 2 semanas» y «¿Te calibras bien?» son `h4` (eran `div`):
  entran en la navegación por títulos bajo el `h3` de su bloque.
- «n difíciles · Revisar» mide 44 px de alto con el dedo (medía 15).
- Test nuevo en `tests/analysis-study.spec.ts`.

## 2026-11-25 — Análisis: cabecera con el segmentado del sistema, pegada arriba y táctil

Auditoría de Análisis, paso 4 (P3, P4, P5).

- Las pestañas de periodo usan `.segmented` (antes un componente propio, `.anal-tabs`, que se veía
  distinto del segmentado del Ritmo a 400 px).
- La fila del rango (segmentado + ‹ periodo ›) se queda pegada arriba al desplazar: es el único
  selector de rango de la pantalla y ahora siempre se ve qué periodo se mira. Para que se pegue al
  borde, el relleno de arriba de la tarjeta pasa al título.
- Con `pointer: coarse`, todos los controles de la cabecera miden ≥ 44 px (antes 27, 32 y 36).
- «Día» se queda, aunque la propuesta lo quitaba: es la única forma de ver «hoy» de un toque y los
  tests de periodos lo usan como camino normal.
- Test nuevo en `tests/analysis-periods.spec.ts` (390 px táctil: segmentado, 44 px, pegada al borde).

## 2026-11-25 — Análisis: un solo rango, una gráfica partida por libro y «Por libro» como leyenda

Caso (auditoría de Análisis, P1 y P2): la pantalla tenía tres relojes y repetía datos. «Ritmo de
lectura» llevaba su propio rango (30/90 días) aunque arriba se eligiera «Hoy» o «Semana» («1 h 7 min ·
Hoy» y justo debajo «18 h 53 min · 30 días»); la lista de libros salía dos veces con tiempos
distintos (leyenda del Ritmo y «Por libro»), y el total diario, en dos gráficas.

- **Un solo rango.** La lectura por libro sigue el periodo de arriba: `reading-rhythm.js` acepta
  `from`/`to` y Análisis le pasa los días del periodo. Fuera los segmentados 30/90/Todo y
  Minutos/Páginas (las páginas estimadas convivían con las reales de la baldosa).
- **Una gráfica.** «Tiempo leído por día/mes» se parte en tramos, uno por libro, con su
  `--series-N` (hasta cinco; el resto y los libros sin ficha, «Otros» en gris). Mismas columnas de
  calendario que antes: tocar una lleva a ese día o mes. Se quitan el área suavizada, las barras
  grises y su nota de dos líneas; la media de 7 días sigue en el módulo por si vuelve como
  conmutador dentro de esta misma gráfica.
- **«Por libro» es la leyenda.** Va justo tras la lectura (antes del estudio), es un `h3` como el
  resto de bloques, y cada portada lleva un anillo con el color de su tramo (sin portada, las
  iniciales sobre ese color). Tocar la fila sigue filtrando a ese libro; abrirlo en el lector es
  ahora un botón «Abrir» junto al ámbito (antes lo hacía la leyenda del Ritmo).
- Alto medido con la misma biblioteca de prueba (semana): 2.533 → 1.975 px en escritorio,
  2.688 → 2.072 a 390 px.
- Tests: `tests/reading-rhythm.spec.ts` reescrito para la pantalla nueva (tramos por libro y día que
  suman su columna, anillos de color, «Otros», cambio de rango, 360 px, EN, «Abrir»).

## 2026-11-25 — Tema «Sistema» en oscuro: los mismos tokens que el oscuro elegido

Caso (auditoría de Análisis, P7): `themes.css` definía el oscuro dos veces y los bloques se habían
separado. Con el tema «Sistema» (el de serie) y el dispositivo en oscuro, `--text-faint` era
`#6e6e73` (3,1:1 sobre las tarjetas, por debajo de AA), `--text-soft` `#a1a1a6`, y faltaban
`--danger`, `--warning`, `--success`, `--on-brand` y `--on-danger`, que caían a los del claro
(«Revisar» en ámbar oscuro sobre fondo oscuro: 3,7:1).

- El bloque de `@media (prefers-color-scheme: dark)` es ahora copia exacta de `[data-theme="dark"]`.
- Test nuevo en `tests/css-vars.spec.ts`: los dos bloques definen las mismas variables con los
  mismos valores, para que no vuelvan a divergir.

## 2026-11-25 — Ritmo de lectura: portada de cada libro en la leyenda

- Cada entrada de la leyenda lleva una miniatura de la portada (la misma `book.cover` que pinta la
  biblioteca) entre el punto de color y el título; sin portada, las iniciales del título sobre el
  color de su capa, como el fallback de la biblioteca. «Otros» no lleva miniatura, solo su punto
  gris (con un hueco del mismo ancho para que los nombres queden alineados). El punto se queda en
  todas las filas: es lo que casa capa y libro.
- Nota al pie más clara: «Las barras grises son lo leído cada día, sin media; las capas de color,
  la media de 7 días de cada libro».
- Test nuevo en `tests/reading-rhythm.spec.ts` (portada, iniciales, «Otros» sin miniatura, punto
  en todas las filas). SW `bookreader-v282`.

## 2026-11-25 — Análisis: «Ritmo de lectura», cuánto se leyó de cada libro día a día

Caso: Análisis decía cuánto se leyó en el periodo y en qué libros, pero no CÓMO se repartió la
lectura en el tiempo (qué libro tiró de qué semanas, cuándo se cruzaron dos, los parones).

- **Gráfico nuevo** en Análisis (biblioteca o estantería; con un libro ya está su curva de avance):
  área apilada por libro, suavizada con la media móvil de 7 días, y detrás, en barras tenues, el
  total de cada día sin suavizar. Rango propio (30 días · 90 días · Todo) y unidad conmutable:
  minutos por defecto, que es lo medido, o páginas **estimadas** (palabras / 300, y lo dice).
- **Capas:** hasta cinco. Si los libros con título caben, cada uno con su color; si no, los cuatro
  con más lectura en el rango y «Otros (N libros)». Un `bookId` sin ficha en la biblioteca (libro
  borrado) va siempre a «Otros», nunca como «null» ni como hash. Leyenda con el total del rango por
  libro; tocar una capa o su entrada abre el libro (mismo camino que tocar su portada).
- **Datos:** el mismo registro que el resto de Análisis y que `reading_stats` del MCP
  (`reading-log.js`: ms y palabras de tramos a ritmo plausible, sumando dispositivos y alias). La
  cuenta es pura y aparte, en `app/js/reading-rhythm.js`; la suavización usa los días anteriores al
  rango para que la curva no arranque de cero.
- **Tokens:** `--series-1..5` y `--series-other` en `themes.css` (claro y oscuro; sepia hereda el
  claro), sin rojos ni verdes para no confundirse con feedback ni con el acento.
- Tests: `tests/reading-rhythm.spec.ts` (agregación, suavizado, «Otros», pantalla, unidad y rango,
  móvil a 360 px sin scroll horizontal, EN, y abrir el libro desde la leyenda). SW `bookreader-v281`.

## 2026-11-25 — Añadir un dispositivo al sync: código de un solo uso y nunca un sync vacío en silencio

Caso: al activar el sync en el PC del trabajo con OTRA licencia, `enable()` encontraba vacío el
espacio de esa licencia y creaba una clave nueva sin decir nada: un sync aparte que nunca se cruzaba
con los demás. Propuesta y decisiones en `docs/PROPUESTA_EMPAREJAR_DISPOSITIVOS.md` (F1, F2, F3 y el
borrado con prueba de clave; 2b y F5 descartados).

- **F1 · Se pregunta.** Con el espacio vacío, `enable()` devuelve `first-device?` y Ajustes pregunta
  «¿Ya usas el sync en otro dispositivo?». «Sí» explica «Añadir un dispositivo» y deja pegar la clave
  de recuperación sin crear nada; «No, es el primero» crea la clave como antes. Igual con un
  dispositivo que ya tenía clave y cambió de licencia (antes reescribía el keycheck en el espacio
  nuevo). Pasar desde Drive no pregunta: ya es una decisión explícita.
- **F2 · «Añadir un dispositivo».** Sustituye a «Enlace para otro dispositivo». Diálogo con QR
  (qrcode-generator 1.4.4 vendorizado, bajo demanda y precacheado), cuenta atrás, «Copiar enlace» y
  «Listo: {dispositivo} ya sincroniza contigo». El enlace es `#pair2=<id>.<secreto>`: la licencia y
  la clave van cifradas en un relevo del Worker (`/v1/pair`, 10 min, un solo uso, se borra al
  reclamarlo) con un secreto que solo viaja en el fragmento. Los `#pair=` antiguos se siguen
  aceptando; la app ya no los genera.
- **F3 · Licencia distinta.** `useKey` pregunta a `POST /v1/key-owner` si el keycheck de esa clave
  vive en otro espacio y, si es así, dice que la clave es de un sync con otra licencia y ofrece «Ir a
  Licencia» (antes: «no hay nada sincronizado»).
- **Empezar de cero pide la clave.** `DELETE /v1/all` solo borra al momento con la prueba de la clave
  (el pid del keycheck) o con el sync vacío. Sin clave, el borrado se apunta 7 días; cualquier
  dispositivo que la tenga lo ve en Ajustes y lo cancela. El diálogo dice cuántos ficheros hay y
  ofrece «Descargar backup» antes.
- Worker: migración `0010_pair.sql` (`pair_codes`, índice `objects(path)`, `users.wipe_at`), rate
  limit `PAIRING` (namespace 2407), purga diaria de códigos y borrados vencidos. Los datos, `userIdOf`
  y la clave no cambian: los dispositivos que ya sincronizan siguen igual.
- Tests: `workers/sync/test/pair.test.mjs` (10) y E2E en `tests/sync-crypto.spec.ts` y
  `tests/bookreader-sync.spec.ts` (relevo de punta a punta con licencia distinta, enlace reusado,
  «Ya lo uso en otro», `#pair=` antiguo, borrado apuntado y cancelado). SW `bookreader-v280`.

## 2026-11-25 — Con Plus activo, la opción «BookReader» del sync se enseña siempre

Caso: en el PC de la oficina, Ajustes → Datos solo ofrecía «Sin sync» y «Google Drive» aunque Plus
estaba activo, porque `available()` (`js/sync/bookreader-auth.js`) solo enseñaba la opción con
`?sync-preview=1`, una marca que vive en el localStorage de cada navegador. Los demás
dispositivos la tenían y ese no: el problema era que el sync no estaba activo en ese navegador, no
la red. Ahora `available()` también es verdad con `License.isPlus()`. Una key que el Worker aún no
acepte (fuera de `TEST_LICENSES`) recibe al activar «El sync de BookReader aún no está disponible».
Test en `tests/bookreader-sync.spec.ts`. SW `bookreader-v279`.

## 2026-11-25 — Red de empresa: la app dice qué no llega y se actualiza sola

Caso: en el PC de la oficina (Chrome, red corporativa) la biblioteca no recibía libros nuevos y
Ajustes → Licencia decía «Sin conexión, tu licencia sigue activa hasta 30 días», que se leía como
un estado. La captura de Network del propio PC mostró el código bajando de la red con 200 a
través del service worker: el código no estaba congelado. Lo que no llegaba era el sync, que va
entero a `*.workers.dev` (el Worker de BookReader y el de auth de Drive), dominio que muchos
proxys de empresa bloquean; Polar (la licencia) sí pasaba.

- **Mensaje de sync con el host.** `unreachableHost()` (`js/sync/net.js`) reconoce un fallo de
  RED anotado con su host (también los timeouts, que antes no lo llevaban). El badge pasa de «Sync
  con errores» a «Sync bloqueado por la red» y Ajustes → Datos dice a qué servidor no se llega y
  que lo más probable es la red.
- **La app sabe qué commit corre.** `js/build-stamp.js` (vacío en el repo; el build escribe el
  commit) se compara con `/build.json` también al arrancar. Antes la referencia era el
  `/build.json` del arranque, así que un código servido de caché nunca se veía como viejo.
- **«Actualizar» en dos tiempos.** Primero `reg.update()` y recarga; si para el mismo commit
  servido vuelve a salir el aviso, quita el service worker y la caché de código (`bookreader-v*`)
  y recarga desde la red. Las fuentes, las libs y los datos no se tocan. Los fallos al registrar o
  actualizar el service worker se apuntan y salen en «Copiar diagnóstico de sync».
- **Licencia:** el texto ya no empieza por «Sin conexión».
- Test: `tests/red-bloqueada.spec.ts` (5). SW `bookreader-v278`.

## 2026-11-25 — Biblioteca libre: 48.206 obras con filtros, Gutenberg y Elejandría

- **Catálogo, no ficheros.** `scripts/catalogo-libros.mjs` genera cuatro piezas: `catalogo.json`
  (400 KB: Standard Ebooks + técnicos + facets + la lista de ids válidos), `catalogo-es.json`
  (estantería curada: todo el español) y `catalogo-completo.json` (3,4 MB con el resto del fondo, que
  solo se baja si el lector lo pide). La app carga el índice; la landing, el español primero.
- **Fuentes nuevas**: Project Gutenberg filtrado a **dominio público en España** (todos los
  firmantes, traductores incluidos, muertos antes de 1946) — 44.673 obras tras agrupar los tomos de
  una misma obra — y Elejandría con 1.973 obras cuyo ePub se resolvió. Total: **48.206**.
- **Dedupe**: 615 obras de Gutenberg se caen porque Standard Ebooks ya las da en edición revisada.
  Se comparan por título normalizado + apellido, no por parecido: el emparejamiento laxo unía
  `King Henry IV` con `VI` y dos catedrales distintas.
- **Filtros** en `/samples/` y `/es/muestra/`: idioma, materia (Library of Congress, poblada al
  99,99% del CSV), época (siglo de nacimiento del autor, con tramo propio para los años a.C.) y
  edición. Los contadores salen de lo que hay cargado, no de un número escrito a mano.
- **Worker `bookreader-libros`**: rutas nuevas `/pg/<n>` y `/el/<id>`. La URL se construye en el
  Worker a partir de un id de la lista blanca; las redirecciones se siguen comprobando dominio a
  dominio y una página HTML donde tocaba un libro es un 502, no un libro. Elejandría exige el
  `Referer` de la ficha, que se resuelve en el build (`elejandria-enlaces.json`, 2.215 enlaces: el
  ePub es el segundo enlace de descarga, verificado en 15 de 15).
- **Tests**: `npm run test:libros` 14/14 (construcción de URL, id fuera de catálogo sin salir a la
  red, Referer, HTML disfrazado, PDF cuando la ficha no tiene ePub) y `tests/samples-catalog.spec.ts`
  8/8 (`pg:` y `el:` abren el libro por el Worker; un número inventado no genera ni una petición).
- **PDF de Elejandría**: 154 fichas no tienen ePub y solo ofrecen PDF —casi todas clásicos: Platón,
  Aristóteles, Aristófanes, Voltaire—. Antes se caían del catálogo; ahora se sirven en PDF y el
  lector las abre con su lector de PDF (el catálogo dice el formato en `elPdfIds`).
- **El título del enlace nombra el fichero**: sin eso, un libro de Gutenberg entraba en la
  biblioteca como `pg:1619`. Ahora se usa el `t=` de la landing, saneado.
- **Tercera fuente: Wikisource compuesto en EPUB** (`scripts/wikisource-epub.py`). Los clásicos que
  faltaban no están en Gutenberg ni en Elejandría: están en Wikisource como páginas wiki, y su
  exportador (`ws-export`) vive detrás de un muro anti-bots. El script las compone en EPUB 3 con
  índice, sin dependencias: pide la raíz y las subpáginas por la API, las ordena por número (romano
  o árabe) y **sanea el HTML con un parser y una pila de abiertos**, porque el HTML de Wikisource no
  es XML (`<br>` sin cerrar, entidades HTML) y un EPUB tiene que serlo. Ya dentro: **Soliloquios**
  de Marco Aurelio (98.305 palabras, trad. Díaz de Miranda), **Los nueve libros de la historia** de
  Heródoto (281.309, trad. Bartolomé Pou †1802) y **Vidas paralelas** de Plutarco (714.393, trad.
  Ranz Romanillos †1830). Los tres validan (XML bien formado, mimetype primero y sin comprimir) y
  abren con su índice; el test recorre Libro I a Libro XII.
- **El buscador nunca había filtrado.** `casa()` busca sobre `b.key`, y `key` no se asignaba en
  ningún sitio: al escribir, el filtro lanzaba `Cannot read properties of undefined (reading
  'indexOf')` dentro de `render()`, la excepción se tragaba el repintado y la lista se quedaba
  clavada sin decir nada. Ahora la huella (título + autor, sin acentos) se calcula al montar cada
  fila, también las del fondo que llegan después. Lo destapó el test nuevo, no una revisión a ojo.
- **Filtros con dos niveles de materia y contadores honestos.** La materia sale ahora de la
  subclase de la Library of Congress, no de la letra: «Literatura» (28.246 obras) se abre en
  «Literatura inglesa» (6.499), «Literatura americana» (5.274), «Ficción y juvenil» (4.053),
  «Literatura románica» (3.913) y **«Literatura griega y latina» (356)**, que es el filtro que
  faltaba para los clásicos. Los contadores de cada faceta se calculan con los demás filtros ya
  aplicados: fijar «inglés» baja el de clásicos grecorromanos de 356 a 206, y al quitar el idioma
  vuelve. Antes contaban sobre todo el catálogo y el filtro de al lado no cambiaba ni un número.
  Se añade **orden** explícito (título, autor, más antiguos, más recientes): el orden de serie es
  por fuente y no sirve cuando ya has filtrado.
- **El fondo del catálogo se pide solo**, en segundo plano, con un reintento si falla: con los
  contadores por faceta, filtrar sobre 4.000 de 48.000 daría números que no cuadran con la página.
- **El parser del CSV de Gutenberg respeta las comillas**: los campos con salto de línea dentro
  (91.015 líneas para 79.769 filas) partían filas y se perdían obras. El catálogo pasa de 44.586 a
  **44.996 obras de Gutenberg**. Además se limpian los espacios de ancho cero que Elejandría mete
  en títulos y autores.
- **Verificador de enlaces** (`scripts/verifica-catalogo.mjs`, `npm run verifica`). Primera pasada
  completa el 2026-11-25: **47.660 comprobaciones en 13 min** (45.288 de Gutenberg, 2.369 de
  Elejandría, 3 de Wikisource). Resultado: **87 obras de Gutenberg ya no existen** (0,19%) y se caen
  del catálogo —no hay variante de fichero que las salve—; Elejandría dio 22 fallos y **ninguno era
  una obra perdida**: 3 renumeradas (`--reparar` las vuelve a resolver), 10 con espacios de ancho
  cero (U+200B) dentro del slug y 9 con acentos que rompían la cabecera `Referer`. Tras repararlas,
  Elejandría queda en 0 fallos de 2.369. El build lee `verificacion.json` y excluye lo roto; si el
  informe no existe o pasa de 45 días, avisa en vez de dar por bueno lo que no ha comprobado.
- **Humo contra producción** (`scripts/smoke-muestras.mjs`, `npm run smoke:muestras`): 19 obras al
  azar por el Worker y por los estáticos, comprobando tipo y bytes mágicos. 19/19 en 14 s
  (286 s antes de cortar el cuerpo tras los primeros bytes) y enganchado a `deploy:pages`.
- **Datos del catálogo** en `assets/muestra/`: `pg-espana.json` (3,7 MB) y `elejandria.json` se
  commitean para que el build no dependa de la red; se refrescan con `--actualizar-gutenberg --csv`
  y `--actualizar-elejandria`.

## 2026-11-24 — «Lee el libro»: el mensaje cuadra con los datos

- **El chirrido**: la página decía «el problema es el resumen; lee el libro entero» y los números
  (Roediger y Karpicke, Dunlosky, Karpicke y otros) dicen otra cosa: que lo que fija lo leído es
  ponerse a prueba, no leer más. Con esos datos, quien lee el libro entero 14 veces sin preguntarse
  sale peor parado que quien lo lee 3 y se pregunta.
- **Eje nuevo**: de «resumen contra libro» a «leer contra que te pregunten». El titular se queda; la
  entradilla añade «y releerlo tampoco te lo deja… lo que hace que un libro se quede es que alguien
  te pregunte por él». «El problema» habla de la sensación de saber (releer, subrayar y leer un
  resumen hacen que todo te suene), y los números quedan como su prueba.
- **Dunlosky sin «resumir»**: la revisión evalúa escribir tu propio resumen, no leer el de otro; en
  una página contra Blinkist se leía como lo segundo.
- **Opinión separada de los datos**: «Lo que te cuesta un resumen» (6 tarjetas) pasa a «Y por qué el
  libro entero», 3 tarjetas presentadas como lo que creemos. Fuera «El derecho a aburrirte» (los
  datos dicen lo contrario: más tiempo leyendo no dio más recuerdo), «Retención» y «Memoria entre
  libros».
- Los números enlazan a «La ciencia detrás de BookReader» (30 referencias). Descripciones de
  `og:`/`twitter:`/compartir alineadas con el eje nuevo; las imágenes no cambian.

## 2026-11-24 — Biblioteca libre en /samples/: 1.560 libros sin guardar ninguno

- **Catálogo, no ficheros.** `assets/muestra/catalogo.json` (143 KB, 46 KB comprimido) lista
  1.548 clásicos de Standard Ebooks y 12 técnicos con licencia abierta (`assets/muestra/tecnicos.json`,
  curados a mano). Ningún libro vive en el sitio: `?sample=se:<ruta>` y `?sample=tec:<id>`
  (`app/js/samples.js`) lo bajan de su fuente en el navegador del lector y lo pasan al mismo
  `loadFile` de siempre. Un id que no esté en el catálogo no baja nada: el enlace no puede colar
  una URL arbitraria. Aviso «Descargando…» (los PDF técnicos llegan a 43 MB) y un reintento.
- **Standard Ebooks va directo** (manda CORS; además rechaza a los Workers con 403). El catálogo
  sale de su listado público con `node scripts/catalogo-libros.mjs` (su robots.txt deja leer el
  listado y prohíbe a los agentes las descargas, que nunca hacemos: las hace el lector). Su OPDS es
  solo para socios.
- **Técnicos sin CORS → Worker `bookreader-libros`** (`workers/libros`, versión
  `28cbca5c-335a-4747-983f-1f819c3fe179`): reenvía en streaming, `no-store`, solo ids del catálogo
  empaquetado y redirecciones comprobadas salto a salto. 7 tests (`npm run test:libros`). Tras
  desplegar, la primera petición a una release de GitHub devolvió una vez un 404 «error code:
  1042» de Cloudflare; al segundo intento, 200 (por eso el reintento).
- **Página**: buscador por título/autor sin tildes, filtro Técnicos/Clásicos, 24 por tanda. Licencia
  y fuente en cada fila; créditos ampliados. Test E2E `tests/samples-catalog.spec.ts` (fuentes
  simuladas: abre clásico, técnico por Worker, técnico directo, y rechaza ids de fuera).
- **Decisiones**: gratis siempre (7 técnicos son NC). Standard Ebooks publica lo que es dominio
  público **en EE. UU.**; la página lo dice así, porque alguna obra puede no serlo en España.
- **Pendiente**: Gutenberg (sobre todo en español), filtrado por muerte del autor ≤ 1945.
  gutenberg.org daba 503 «Temporarily Down for Maintenance» el 24-nov desde tres redes; el espejo
  gutenberg.pglaf.org sí sirve por el Worker, pero tarda de 2 a 20 s. Piloto y medidas en
  `~/workspace/projects/experimentos/br-fuentes-libres/`.

## 2026-11-24 — Web pública: pie único, 404, tarjetas para compartir

- **Pie único**: había seis variantes de enlaces (unas sin Blog, otras sin Privacidad, ninguna con
  Muestras). Ahora todas las páginas públicas (portada, por qué, muestras, blog y sus dos artículos,
  Anki, privacidad; EN y ES) llevan `Inicio · Por qué · Muestras · Blog · Ayuda · Privacidad · ©
  2026 Luis González · Código` (GitHub), con `aria-current="page"` en la propia. La portada, Anki y
  privacidad conservan su pie con marca y lema (`foot-in`); cambian solo los enlaces.
  Pendiente de replicar en `/read-the-book/` y `/es/lee-el-libro/`, que se editan aparte.
- **Muestras desde la portada**: junto a «Pruébalo con / Try it with» del hero, un enlace discreto
  «o abre un libro de verdad →» a `/es/muestra/` (`/samples/`), con evento de Umami `Samples`/`hero`.
  Estilo `.picker-more` en `motion.css` (v=20261124a). Cabe en 390 px (pasa a la segunda fila).
- **404 con el estilo de la web**: antes era una página suelta con colores a mano. Ahora usa
  `prefs.js`, `themes.css`, `brand.css` y `why.css`, la barra y el pie estándar, titular serif y botón
  píldora «Abrir BookReader» + Inicio y Muestras. Un idioma por vista: los dos textos van en el HTML y
  un script elige por `bookreader_lang` o `navigator.language` (sin JS, inglés); el selector es
  `?lang=xx` sobre la misma URL. **Sin redirecciones** (el bucle `/es/es/es/` venía de una relativa) y
  todas las rutas absolutas, porque se sirve a cualquier profundidad. Con Umami.
- **Imágenes para compartir** de `/why/`, `/es/por-que/`, `/privacy/`, `/es/privacidad/`, `/anki/` y
  `/es/anki/` (antes, el icono de la app): 1200×630 en `assets/social/`, generadas desde la propia
  página con `?card=hero`, como las de «Lee el libro». Cada página lleva un bloque `.sharecard` oculto
  (antetítulo, titular serif, «BookReader · lector de EPUB y PDF · gratis, sin cuenta») y
  `assets/landing/sharecard.css` lo pinta en papel claro con el dominio en verde. `og:image` absoluto
  con `?v=1`, medidas, `alt`, `og:site_name`, `og:locale` y `twitter:card summary_large_image`.
  Si cambia el titular, se regeneran (Playwright a 1200×630, `?card=hero`).
- **Umami** en `/anki/` y `/es/anki/` (no lo tenían).

## 2026-11-24 — Repaso de la web pública: contraste en la banda oscura y sitemap

- **Texto invisible en la banda oscura** (portada EN/ES y privacidad EN/ES): el `<b>` dentro de
  `.values .support` heredaba `.support b { color: var(--text) }`, casi negro sobre `--band-bg`.
  Se veía «sin cuenta» (privacidad) y «tu propio Google Drive» (portada) apagados hasta perderse.
  Ahora `.values .support b` va en `--band-ink`.
- **`sitemap.xml`**: faltaba `/es/lee-el-libro/` (estaba solo la versión inglesa).

## 2026-11-24 — «Lee el libro»: los números son de la investigación

- «Los números» ya no habla del producto (0 cuentas, 1 toque, 100 % en el dispositivo, 0 KB sin
  cifrar): ahora son cuatro cifras de estudios sobre aprender de un texto, cada una con su enlace al
  DOI. Comprobadas en los artículos originales el 24-nov-2026:
  - Roediger y Karpicke 2006 (*Psychological Science*), exp. 2: recuerdo a la semana 61 % (se pusieron
    a prueba) frente a 40 % (releyeron); leyeron el pasaje 3,4 frente a 14,2 veces, y los que
    releyeron eran los más seguros de que lo recordarían.
  - Dunlosky y otros 2013 (*PSPI*): 2 de 10 técnicas con utilidad alta (ponerse a prueba y espaciar);
    resumir, subrayar y releer, entre las de baja.
  - Karpicke, Butler y Roediger 2009 (*Memory*): de 177 universitarios, 84 % relee y 11 % (19)
    practica recordar.
- Fuera, a propósito: que leer enseñe más que un vídeo (la evidencia no lo dice) y Carpenter y otros
  2013 (no se pudo leer el original). Dunlosky evalúa *escribir* un resumen, no leer el de otro: la
  página no lo usa contra Blinkist.

## 2026-11-24 — «Lee el libro» con el estilo de la app

- La página iba en el lenguaje de `justuse.nan.builders` (fondo negro con trama, mono, mayúsculas)
  y no se parecía a nada de BookReader. Ahora lleva el esqueleto de las páginas públicas (`/why/`):
  `prefs.js`, `themes.css`, `brand.css` y `why.css`, con su barra, su pie con idioma y tema
  (claro/oscuro/auto) y el botón principal en píldora verde.
- Hoja propia `assets/landing/manifesto.css` (sustituye a `just.css`), solo con tokens: titulares en
  Source Serif, el «libro» del titular subrayado como en el lector, números y costes en tarjetas
  `--surface-alt`, antes/después en dos tarjetas (la buena en `--accent-soft`), citas en cursiva serif.
- Mismo contenido, `?de=`, «Pásaselo» y eventos de Umami que en la entrada de abajo.
- Tarjetas de redes regeneradas en claro, sobre el papel del libro (`?v=3`).

## 2026-11-24 — «Lee el libro», lista para mandársela a alguien

- **El caso**: la página se va a pasar por WhatsApp/redes a personas concretas que no conocen
  BookReader. Lo primero que ven es la vista previa, y luego diez segundos de página.
- **Vista previa**: `og:title` con la frase del titular, `og:description` que dice qué es (lector de
  EPUB y PDF, gratis, sin cuenta), `og:url`, `og:site_name`, tamaño y `alt` de la imagen, etiquetas
  de Twitter y `hreflang` entre ES y EN. La tarjeta (`?card=hero`) añade debajo del titular «el lector
  que te pregunta por lo que lees · Gratis · sin cuenta · EPUB y PDF»; regeneradas las tres imágenes
  de `assets/social/` (`?v=2` en las URLs para saltar la caché de los previsualizadores).
- **Arriba, qué es**: la etiqueta `// 00` pasa de «manifiesto · una página» a «lector de EPUB y PDF ·
  gratis · sin cuenta».
- **El botón principal abre un libro, no el lector vacío**: `/app/?sample=niebla` (EN: `frankenstein`),
  con una línea que dice qué se abre y que va en móvil y ordenador sin instalar. Segundo botón:
  «Abrir un libro mío».
- **`?de=Nombre`**: quien comparte firma el envío («Ana te ha mandado esto»), en una píldora sobre el
  titular. Se pinta con `textContent`, máx. 40 caracteres.
- **Al final, «Pásaselo»**: hoja de compartir del sistema en móvil, copiar enlace en escritorio; se
  comparte la URL limpia, sin el `?de=` de quien la mandó.
- **Umami** como en el resto de la web pública, con eventos `Manifesto sample`, `Manifesto share` y
  `Open app` (`where=manifesto-hero|manifesto-close`) para saber si los envíos acaban en lectura.

## 2026-11-24 — Estantería pública: deslizar continuo, con inercia

- `assets/perfil/estanteria.js`: la cinta se pinta desde una posición continua (índice con
  decimales) y cada libro se abre según lo cerca del centro que esté. Al arrastrar, el que llega se
  va girando y el que se va se cierra; antes el activo seguía girado y saltaba al soltar.
- Un bucle de animación acerca la cinta a su destino en cada fotograma (sin transiciones CSS en la
  cinta): arrastre, inercia al soltar, flechas y teclado son el mismo movimiento. Pasado el primer
  o el último libro, la cinta se estira con resistencia.
- El gesto vertical se deja al scroll de la página; el trackpad mueve la cinta de forma continua.
- En pantallas táctiles no se enseña la pista de teclado (← → Enter Esc).
- `tests/perfil-swipe.spec.ts`: a mitad del arrastre hay un libro a medio girar y el gesto vertical
  no mueve la cinta (falla con el código anterior).

## 2026-11-24 — Manifiesto «Lee el libro» (`/read-the-book/` y `/es/lee-el-libro/`)

- **El caso**: enseñar BookReader en redes y fuera del círculo de la app. Una página de una pieza,
  en el lenguaje visual de `justuse.nan.builders`: terminal editorial, fondo de trama, etiquetas
  `// 00` y un solo acento (el verde de la marca).
- **La tesis**: la industria vende que no tengas que leer («las ideas clave en 15 minutos»). La
  página sostiene lo contrario y lo documenta con **frases textuales** de Blinkist y Shortform,
  comprobadas en sus webs el 24-nov-2026. En BookReader se promete leer, y se quita solo el olvido.
- **Secciones**: 00 manifiesto · 01 el problema · 02 los números (0 cuentas, 1 toque de la cita al
  párrafo, 100 % en el dispositivo, 0 KB sin cifrar) · 03 la tesis · 04 lo que cuesta un resumen
  (seis categorías) · 05 el antes/después de un capítulo · 06 los recibos.
- **Imágenes de redes**: se generan desde la propia página con `?card=hero` (1200×630, Open Graph)
  y `?card=thesis` (1080×1350, vertical), y se guardan en `assets/social/`. Una sola fuente de
  verdad: si cambia el texto, se regeneran.
- **Estilo**: `assets/landing/just.css`. En móvil la cabecera deja solo el idioma y la acción
  (Muestras y Por qué no caben en 390 px sin partirse).

## 2026-11-24 — Estantería pública de muestra (`/samples/` y `/es/muestra/`)

- **El caso**: para probar el lector hace falta algo que leer y no había ni un libro público propio.
  Cuatro ediciones en **dominio público** —dos en inglés, dos en español— descargables sin cuenta,
  cada una con su atribución.
- **Por qué estos**: *Frankenstein* (1818) y *The Time Machine* (1895) de **Standard Ebooks** (obra
  editorial CC0, portadas incluidas); *Niebla* (1914) desde Project Gutenberg y *Bodas de sangre*
  (1933) desde Wikisource en español, ambas distribuidas por Elejandría. Autores fallecidos en 1851,
  1946, 1936 y 1936: dominio público en España por la regla de los 80 años.
- **Portadas**: las de los dos españoles traían marca de agua de Elejandría y se generan para la
  página (`~/workspace/projects/experimentos/bookreader-muestra/portadas.py`). Los EPUB se validan
  (OPF, índice, autor, idioma) y a *Bodas de sangre* se le añadió el `dc:creator`, que venía vacío.
- **Qué NO entra**: ningún resumen de charla de YouTube. La licencia estándar de YouTube y el
  apéndice de transcripción lo impiden; esos PDFs se quedan en la biblioteca privada. La vía para
  publicar resúmenes son las charlas **CC BY** del canal de CNCF, pendiente.
- **Un clic y a leer** (`app/js/samples.js`): `/app/?sample=<id>` pide el libro por la red desde
  `assets/muestra/manifest.json`, lo envuelve en un `File` y lo pasa al mismo `loadFile` que «Subir
  archivos» — se abre en el lector sin descargar nada al disco ni elegir fichero. El `bookId` es el
  SHA-256 del contenido, así que repetir el clic reabre en vez de duplicar; la marca de la URL se
  quita antes de cargar nada. En la página, el botón y la portada abren la app y debajo queda la
  descarga del EPUB para quien prefiera el fichero. `samples.js` entra en `ASSETS` del service
  worker (v268). Los libros NO van por el Worker de sync (cifrado por usuario) ni por el de `share`
  (cifrado y con caducidad): son estáticos del sitio, que es lo que permite que el enlace sea
  permanente.
- **Código**: dos páginas estáticas con el esqueleto de `/why/` y hoja propia
  (`assets/landing/samples.css`, que trae las reglas de barra que en las demás páginas viven en su
  CSS); los ficheros en `assets/muestra/`; `samples` en la lista blanca de `build-pages.mjs`; las dos
  URLs en `sitemap.xml` con hreflang. Coste: 2,5 MB en el despliegue.

## 2026-11-24 — `/@luis/` pasa a perfil alojado; fuera la GitHub Action

- **El caso**: con los perfiles alojados, que `/@luis/` siguiera publicándose con commit, Action y
  un token de GitHub en el Worker no tenía sentido. Ahora se publica como cualquier otro, al momento.
- Fuera: `.github/workflows/publicar-perfil.yml`, `scripts/publicar-perfil.mjs`, las rutas de la
  Action (`/v1/profile/snapshot|status`), `PUBLISH_PROFILES`, `PUBLISH_PULL_TOKEN`, `PUBLISH_REPO` y
  sus secretos en el Worker y en GitHub. `luis` deja de estar reservada.
- **Incrustar**: la variante `?embed=1` de cualquier perfil alojado se deja meter en un iframe
  (`frame-ancestors *`, sin `X-Frame-Options`); la página normal sigue sin iframes. Es lo que usa la
  sección «What I'm reading» de luisgonzalezbernal.com.
- `@luis/` y `assets/perfil/luis/` se quedan en el repo como banco de pruebas de `estanteria.js`,
  pero ya no se despliegan (`PUBLIC`/`EXCLUIDOS` de `scripts/build-pages.mjs`), ni sus `_headers`.
- Se pierde, de momento, la imagen para compartir por estantería (la sacaba la Action con
  Playwright) y los lomos de paper hechos a mano: anotado en MON7.

## 2026-11-24 — Perfiles públicos para cualquiera con Plus (MON7, ADR-064)

- **El caso**: publicar desde la app solo servía para `/@luis/`, con commit y despliegue. Para que
  cualquiera con el sync de BookReader tenga su página, el perfil tiene que vivir fuera del repo.
- **Perfiles alojados** (`workers/sync/src/profiles.js`): `POST /v1/profile/publish` con un token de
  sync guarda el perfil en R2 (`profiles/<handle>/`: `perfil.json`, portadas en `c/`, `now.svg`) y
  queda publicado al momento; `DELETE` lo retira. La tabla `profiles` (migración 0009) guarda la
  dirección y sus objetos.
- **Servir**: rutas `bookreader.raiatech.com/@*` y `/%40*` al Worker. Si la dirección no está
  alojada, la petición sigue a Pages, así que `/@luis/` no cambia. La página sale de
  `assets/perfil/plantilla.html` (sacada de `@luis/index.html`), con CSP por hash, sin iframes, y
  con `?draft=1` para la vista previa de un perfil que aún no existe.
- **Limpieza y privacidad**: lista blanca de campos, colores `#rrggbb`, enlaces http(s), imágenes
  webp/jpeg/png de hasta 400 KB, 300 libros, 20 estanterías y 12 MB. El `bookId` no se publica.
  Direcciones de 3-30 caracteres, únicas, con reservadas (`app`, `api`, `assets`, `luis`…).
  Rate limit propio (`PUBLISH`, namespace 2406, 6/min).
- **App**: dirección vacía por defecto (antes `luis`), campo «Nombre que se ve», enlace a la página
  publicada, «Retirar la página» y errores con motivo (dirección reservada u ocupada, demasiado
  grande, suscripción caducada). `estanteria.js` lee las portadas alojadas (`coverFile`, con versión
  para la caché).
- Borrar la cuenta o acabar el periodo de gracia borra el perfil; con la suscripción caducada no se
  sirve.
- Tests: `workers/sync/test/profiles.test.mjs` (8) y `tests/publish-shelf.spec.ts` (17, con el
  alojado de punta a punta).

## 2026-11-24 — Publicar el perfil público desde la app, sin script

- **El caso**: publicar `/@luis/` era descargar `perfil-luis.json`, pasárselo a un agente, correr
  `scripts/publicar-perfil.mjs`, commitear y desplegar. Ahora es un botón.
- **«Publicar»** en Ajustes → Perfil público (`app/js/library/publish.js`). Sale solo si el sync de
  BookReader está conectado y el Worker autoriza la cuenta; si no, queda «Descargar para publicar».
  La app manda la misma foto que antes se descargaba y enseña el estado: en cola, publicando,
  publicado (con fecha) o falló (con enlace a la ejecución).
- **Worker de sync** (`workers/sync/src/publish.js`): `POST /v1/profile/publish` guarda la foto en
  R2 (`publish/<handle>.json`, tope 12 MB) y lanza la Action con `repository_dispatch`;
  `GET` da el estado. Solo para las cuentas de `PUBLISH_PROFILES` (secret, `{usuario: handle}`).
  La Action baja la foto y avisa del resultado con su propio token (`PUBLISH_PULL_TOKEN`); un aviso
  de una publicación vieja no pisa el de la nueva.
- **GitHub Action** (`.github/workflows/publicar-perfil.yml`): baja la foto, corre el mismo
  `publicar-perfil.mjs`, commitea `@<handle>/` y `assets/perfil/<handle>/` como
  `bookreader-publicar` y despliega con `npm run deploy:pages`. Si no cambia nada, no despliega.
  Una publicación detrás de otra (`concurrency`). Es el primer workflow del repo.
- Sin ADR: solo se publica lo de Luis, que ya era público, y cada publicación queda como commit.
  Abrirlo a otros usuarios es MON7 en el BACKLOG.
- Tests: `workers/sync/test/publish.test.mjs` (5) y `tests/publish-shelf.spec.ts` (+1, el flujo
  entero contra el Worker real con GitHub simulado).

## 2026-11-24 — El perfil público por MCP: notas, enlaces y presentación

- `get_public_profile` (cualquier token): qué enseña la página pública. Devuelve las estanterías
  públicas con sus libros (visibles o no), la nota y el enlace de cada uno, el idioma y la
  presentación. La foto no se envía; solo se indica si hay una (`hasAvatar`).
- `update_public_profile` (permiso «Organizar mi biblioteca»): escribe la nota (≤ 280) y el
  enlace (solo http/https) de cada libro, si se ve, la presentación, el idioma y las opciones de
  la página. Escribe en `settings.json` → `public_profile` con `updatedAt` nuevo, y la app lo
  adopta al fundir (gana el más reciente). Valida todo antes de escribir y acepta `dry_run`.
  - Un libro nuevo en una estantería pública entra oculto, como en la app.
  - No publica, no activa el perfil y no hace públicas estanterías: eso se hace en la app.
  - Sin deshacer cifrado (ese registro es solo de `library.json`): devuelve el antes y el después.
- Tests: `workers/sync/test/mcp-profile.test.mjs` (3).

## 2026-11-24 — Perfil público: nota por libro, idioma, foto, «2026 en libros» e imagen para compartir

- **Cada libro puede llevar una nota** («por qué lo recomiendo», hasta 280 caracteres, la escribe
  quien publica) y un enlace para conseguirlo. Solo se admiten enlaces http(s); la página los
  vuelve a comprobar y les pone `rel="noopener nofollow"`. Se ven al abrir el libro.
- **El perfil tiene idioma** (inglés o español), presentación de una línea y foto (192 px,
  recortada al centro). La página traduce sus textos fijos y el título del documento.
- **«2026 en libros»** (opcional): una pestaña con lo terminado este año, solo de entre lo que ya
  es visible en alguna estantería pública, del más reciente al más antiguo.
- **Imagen para compartir.** El script fotografía la página en modo `?og=1` (1200×630, con el
  libro del medio girado) para cada estantería. Escribe `@handle/<id>/`, una página con su imagen
  que lleva a esa pestaña, y pone la imagen de la primera estantería en la página principal.
  `--no-og` se lo salta, y las páginas de estanterías que ya no se publican se borran.
- **Lomos en el móvil**: los títulos sin editorial usan el mismo ajuste que los de O'Reilly, y en
  un lomo muy fino se oculta la etiqueta del pie. Ya no se corta «Claude Code para ingenieros
  senior».
- La carpeta de portadas sale de la dirección (`/@handle/`) y ya no lleva `luis` fijo.
- Tests: `tests/publish-shelf.spec.ts` (13).

## 2026-11-24 — Ajustes → Perfil público: qué se ve, guardado, y varias estanterías

- **El caso**: elegir qué se publica estantería por estantería no se guardaba (había que volver a
  elegirlo todo cada vez) y la página solo admitía una estantería.
- **Ajustes → Perfil público** (`library/publish.js`, solo con `?perfil-preview=1`):
  - Interruptor general, dirección (`@handle`), si se enseña el progreso y el libro de
    «Leyendo ahora» (automático, ninguno o uno concreto).
  - Estanterías públicas con su nombre público y su orden (que es el de las pestañas), y dentro
    de cada una sus libros, que se muestran u ocultan uno a uno, con su lomo y su orden.
  - Se guarda al momento en `public_profile`. Viaja en el sync con su propia regla: gana la
    versión más reciente. Con la general («solo si falta») no llegaría de un dispositivo a otro.
  - **Lo que entra después en una estantería pública sale oculto** y marcado «Nuevo» hasta que se
    marque. Al hacer pública una estantería, sus libros de ese momento salen visibles.
  - El menú de la estantería («Publicar en mi perfil…») la añade y abre esta pantalla.
- **Formato 2** de la foto y de `perfil.json`: `shelves: [{id, name, books: [ids]}]` + `books`,
  cada libro una sola vez aunque esté en varias. El script acepta el 1 y el 2, sustituye el perfil
  entero, conserva lo hecho a mano y solo publica los libros que alguna estantería enseña.
- **Página pública**: pestañas por estantería, `#id` en la dirección para enlazar una en concreto
  (`?shelf=` cuando va incrustada), y «Show» cambia a la estantería del libro. Con una sola
  estantería se ve como antes.
- **El borrador de la vista previa ya no viaja en el sync** (`perfil_draft` en `SKIP_KEYS`):
  llevaba las portadas dentro.
- Tests: `tests/publish-shelf.spec.ts` reescrito (7).

## 2026-11-24 — Libros con DRM: aviso claro y ayuda «Consigue libros sin DRM»

- **El caso**: un EPUB con DRM es un zip válido con el texto cifrado. La app lo intentaba abrir y
  acababa en «Error al cargar el archivo EPUB: …», que no decía qué pasaba ni qué hacer.
- **Detección antes de abrir** (`app/js/drm.js`), sin quitar nunca nada:
  - EPUB: Adobe ADEPT (`rights.xml`), Readium LCP (`license.lcpl`), Apple FairPlay (`sinf.xml`) y
    cualquier cifrado de contenido en `encryption.xml`. La ofuscación de fuentes no cuenta y el
    libro se abre.
  - PDF: los manejadores EBX_HANDLER, Adobe.APS y FOPN, mirando solo si el tráiler declara
    `/Encrypt`.
  - Por el nombre: el vale `.acsm` de Adobe y los formatos de Kindle.
  - Cada caso tiene su explicación y un botón «Dónde conseguirlos» que abre la ayuda.
- **Ayuda nueva** `guias/books-without-drm` (ES/EN): qué es el DRM, cómo saber si un libro lo
  lleva, tiendas y editoriales sin DRM (comprobado el 24-nov) y una nota de que BookReader no
  quita el DRM. Enlazada desde «Sube un libro» y el índice de guías.
- Tests: `tests/drm.spec.ts` (5).

## 2026-11-24 — Publicar una estantería desde la app (perfil público, paso 1)

- **El caso**: la estantería pública `/@luis/` (23-nov, experimento) se hizo a mano editando
  `perfil.json`. Para cambiarla, o para que algún día la publique otro usuario, hace falta
  editarla desde la app.
- **«Publicar…»** en el menú de una estantería (`app/js/library/publish.js`, oculto salvo con
  `?perfil-preview=1`). Permite elegir los libros, su orden, cuál es «leyendo ahora», si se enseña
  el progreso, el nombre público y el lomo (color del borde de la portada u O'Reilly). La app
  saca una **foto**: título, autor, estado, progreso, páginas estimadas y una portada webp de
  320 px. No salen ni el fichero, ni las notas, ni las estanterías, y el sync no se toca.
  Las estanterías inteligentes salen con los libros que tengan al publicar.
- **Vista previa**: deja la foto en localStorage y abre `/@luis/?draft=1` (mismo origen), que la
  pinta con el aviso «Preview · not published». Así se ve la página real, no una imitación.
- **Descargar → `scripts/publicar-perfil.mjs`**:
  - Escribe `@luis/perfil.json`, las portadas que falten y el `now.svg`.
  - Conserva lo hecho a mano (id, lomo, portada de paper, `kind`, páginas reales). Empareja por
    `bookId`, y la primera vez por título; los siete libros ya publicados llevan ahora su `bookId`.
  - `--covers` sustituye las portadas existentes y `--dry-run` enseña qué haría sin escribir nada.
- La página pública admite el lomo `plain` (sin editorial), progreso ausente y el nombre de la
  estantería desde los datos. Si las páginas son estimadas, no las muestra.
- Tests: `tests/publish-shelf.spec.ts` (3). El paso 2 (Worker y `/@usuario` para Plus) espera a
  ver en Umami, hacia el 14-21 de diciembre, si alguien hace clic.

## 2026-11-23 — Tipografía del libro, minimapa de subrayados y paleta de comandos (ideas de Matter)

- **El caso**: revisando Matter para la web (getmatter.com/web-app) salieron tres ideas que
  encajan aquí: componer el texto con más cuidado, ver de un vistazo dónde están los subrayados
  y llegar a cualquier acción sin buscar el botón.
- **Tipografía** (`bookTypography` en `epub-reader.js`): párrafos justificados por defecto con
  guiones automáticos (mínimo 2 letras antes del corte y 3 después, palabras de 6+), reparto
  del párrafo entero (`text-wrap: pretty`), sin viudas ni huérfanas, cifras de estilo antiguo en
  el texto y de caja alta en títulos y tablas, y algo de aire en siglas y versalitas. Especificidad
  baja a propósito: un párrafo centrado o un poema del propio EPUB sigue mandando. Sin `lang` en
  el XHTML se toma el del OPF (sin idioma, el navegador no parte palabras). Nuevo ajuste
  **Alineación** (Justificada / Izquierda) en «Aa». **Los guiones, de momento solo con ratón**:
  en táctil, con las barras a la vista (viewport encogido), el salto a un CFI que abre página
  aterrizaba una página antes con guiones (`reader-scale-position.spec.ts`, 3 de 3); sin
  encoger iba bien. Queda pendiente arreglar esa medida para encenderlos también en el móvil.
- **Subrayados en la barra del pie** (`ui/minimap.js`): cada subrayado es una muesca de su
  color sobre la barra de progreso y cada capítulo de primer nivel, una muesca gris. Al pasar el
  ratón o arrastrar cerca de una, la burbuja enseña la cita y la nota; soltar encima salta al
  subrayado (o al inicio del capítulo) exacto, no a la fracción. Radio de imán 6 px con ratón,
  14 px con el dedo, así que también funciona en el móvil. Empezó el mismo día como carril
  vertical en el borde derecho; se pasó al pie porque la barra ya es el mapa del libro, es más
  ancha y existe también en táctil.
- **Paleta de comandos** (`ui/command-palette.js`, ⌘K / Ctrl+K, también con el foco dentro del
  iframe del libro): acciones del libro y de la app, temas, modos de lectura, letra y alineación;
  al escribir, también capítulos del índice y libros de la biblioteca que estén en el
  dispositivo. Búsqueda por subsecuencia sin acentos. Las acciones pulsan los mismos botones y
  ajustes que la interfaz.
- Test: [`tests/minimap-palette.spec.ts`](tests/minimap-palette.spec.ts). SW `bookreader-v249`.

## 2026-11-21 — `review_cards`: repasar tarjetas desde fuera de la app

- **El caso**: el plugin de Orca (`experimentos/orca-bookreader`) enseña tarjetas vencidas
  mientras un agente trabaja, y la nota que pone el lector tiene que contar como un repaso de
  verdad. El MCP sabía crear y editar tarjetas, pero no apuntar un repaso.
- **La tool** ([`write-tools.mjs`](mcp/src/write-tools.mjs), permiso de escritura): hace lo mismo
  que `gradeCurrent` de [`study.js`](app/js/ai/study.js). El estado nuevo sale de `grade` de
  [`srs.js`](app/js/ai/srs.js) con los parámetros FSRS del lector (`fsrs_params` de
  `settings.json`, nuevo `fsrsParams()` en la fuente); la tarjeta lleva `srsAt` y conserva
  `textAt`, así el merge de `mergeCards` funde el repaso sin pisar una edición; cada nota deja su
  registro en `attempts` (modo `reveal`, con `cardHash`, `prevInterval` y `latencyMs`).
- **Dos detalles**: el Worker vive en UTC y `dayOf` corta a medianoche local, así que
  `gradeAt` corre las fechas por `tzOffset` para que «hoy» sea el del lector. `reviewId` es el
  `uid` del intento: repetir la llamada tras un fallo de red no apunta el repaso dos veces.
- **Fuera**: la racha (`study_streak`, en `settings.json`) no se toca; se pone al día con el
  siguiente repaso en la app.
- Tests: [`workers/sync/test/mcp-review.test.mjs`](workers/sync/test/mcp-review.test.mjs).

## 2026-11-19 — «Seguir leyendo» en la cabecera de estantería, con portada y progreso

- **El caso**: «Seguir con «…»» era un botón con el título entero; en el móvil se cortaba
  («Graph Engineering — The Loop Memo…») sin decir qué libro era ni por dónde ibas, y una
  estantería sin nada a medias no proponía nada.
- **El arreglo**: una fila como la tarjeta «Continuar leyendo» en pequeño: portada, título sin
  subtítulo (`withoutSubtitle`, dos líneas como mucho), barra y porcentaje, y la flecha; la fila
  entera abre el libro y su etiqueta accesible lleva el título completo. «Repasar · N» queda encima,
  sola. Sin libros a medias, **Empieza por** el primero que entró y sigue sin abrir. Ayuda ES/EN al
  día. Test: [`tests/shelf-hero.spec.ts`](tests/shelf-hero.spec.ts).

## 2026-11-19 — Marca y punto de repaso también en el móvil (P58)

- **El caso**: en móvil, la hoja «Estanterías» y la cabecera de estantería salían sin icono —la
  regla que escondía las miniaturas del rail-tira era global y se llevaba también las de la hoja y
  la cabecera—; el punto de repaso solo existía en el rail de tablet/escritorio, y «Seguir con…»
  salía con esquinas rectas al lado de «Repasar».
- **El arreglo**: la regla se limita a `.lib-rail`; el punto de repaso se pinta en los chips de la
  tira y en las filas de la hoja (con el último cálculo al abrirla, sin esperar), dicho con
  palabras en la etiqueta del chip y en el propio punto; y los botones de la cabecera llevan el
  mismo radio. Test: caso «móvil» en [`tests/rail-status.spec.ts`](tests/rail-status.spec.ts).

## 2026-11-19 — Iconos de estantería bitono, estilo Notion, y marca por MCP

- **El caso**: los iconos de F1 eran de línea fina dentro de una baldosa teñida; a 16 px se
  leían flojos, y no había forma de poner la marca desde un agente.
- **El arreglo**: juego aparte de 25 glifos BITONO (`markIcon` en
  [`icons.js`](app/js/ui/icons.js)): el cuerpo a 28 % de opacidad y contorneado a 1,8, a 20 px, en
  el color de la estantería y sin baldosa, como la barra lateral de Notion. El tono se mezcla con la
  tinta del tema para leerse en claro, oscuro y sepia. La pluma pasa a plumín (se confundía con la
  hoja) y entra un escudo. Los 15 iconos de línea que solo usaban las estanterías salen de `ICONS`.
- **MCP**: `update_shelf` acepta `icon`, `hue` y `goal` con las mismas reglas que la app (lista
  cerrada, `null` para quitar) y `list_shelves` los devuelve; el deshacer de cambios del agente
  también restaura la marca ([`agent-undo.js`](app/js/sync/agent-undo.js)). Test en
  [`mcp-library.test.mjs`](workers/sync/test/mcp-library.test.mjs).
- **Desplegado**: app en v242 (`2e3340f`) y Worker de sync `a518d73b-112c-4271-9874-4ef530cc653a`
  (el anterior era del 3-nov; entran también `chaptersDoneAt` de P55 y la matriz nueva). Con él, las
  22 estanterías de la biblioteca de Luis llevan icono puesto por MCP; «Técnico» y «Humanidades» se
  crearon como estanterías vacías para que el grupo tenga marca (subestanterías y orden, intactos).

## 2026-11-19 — Estado en el rail: anillo de terminados y punto de repaso (P58 F3)

- **El caso**: para saber qué estantería tenía trabajo hoy había que abrirlas una a una.
- **El arreglo**: cada marca del rail lleva un anillo fino con la fracción de libros terminados
  (pista tenue + trazo en tinta suave; sin nada terminado, sin anillo; las automáticas nunca, porque
  su contenido lo decide una regla y «Terminados» estaría siempre lleno) y un punto en acento si
  hay tarjetas para hoy. Los grupos suman lo de sus hijas. La etiqueta accesible —también la del
  tooltip de la franja plegada— lo dice con palabras («Técnico, 8 libros. 5 de 8 terminados. 1
  tarjeta para hoy.»). Las vencidas salen de una sola pasada por los mazos (`Study.dueByBook`),
  asíncrona como el dominio por libro. Test: [`tests/rail-status.spec.ts`](tests/rail-status.spec.ts).

## 2026-11-19 — Cabecera de estantería (P58 F2)

- **El caso**: elegir una estantería solo filtraba la rejilla; su estado (qué llevo leído, qué
  toca repasar, cuánto recuerdo) estaba repartido entre la tarjeta global de repaso, el selector
  «Elegir» y Análisis.
- **El arreglo**: con UNA estantería o grupo elegido, la marca va junto al título y debajo sale la
  cabecera en lugar de «Continuar» y «Repaso de hoy»: para qué es (`goal`, una línea que viaja en el
  sync), «N de M terminados · K en curso · X tarjetas para hoy · ~Y % recordado (estimado, Z
  tarjetas)» y tres acciones: **Repasar** solo lo de la estantería (ámbito nuevo `{ type: 'books' }`
  en [`study.js`](app/js/ai/study.js), que también sirve a los grupos, que no tienen `shelfId`),
  **Seguir con** el último abierto a medias y **Añadir libro aquí** (el libro nuevo entra en la
  estantería; la escucha se desarma tras el primero, al cancelar o a los pocos minutos). El dominio
  va etiquetado como estimación porque `Srs.knowledge` predice y sube al añadir tarjetas. Con
  varias estanterías o «Sin estantería», la portada de siempre. Test:
  [`tests/shelf-hero.spec.ts`](tests/shelf-hero.spec.ts).

## 2026-11-19 — Icono y color por estantería (P58 F1)

- **El caso**: con el rail plegado cada estantería era solo su inicial, y las iniciales chocan
  («Salud y hábitos» y «Sistemas» son las dos **S**).
- **El arreglo**: «Icono y color» en el ⋯ de la estantería, con 24 iconos de línea para temas (16
  nuevos en [`icons.js`](app/js/ui/icons.js)) y 8 tonos fuera de la franja verde del acento; la
  rejilla de iconos se tiñe en vivo con el tono elegido (campo `choices` nuevo en
  [`dialog.js`](app/js/ui/dialog.js)). Se pinta en el rail (entero y plegado), la tira móvil y la hoja
  «Estanterías»; las automáticas conservan el embudo salvo que se les elija icono, y los grupos
  llevan inicial. `icon`/`hue` viajan en el sync (`shelfEntry`, siempre presentes, `null` incluido,
  para que quitar el icono también se propague) y se validan contra la lista cerrada al pintar
  (`Shelves.cleanMark`). Test: [`tests/shelf-mark.spec.ts`](tests/shelf-mark.spec.ts).

## 2026-11-18 — El rail de estanterías se pliega a una franja de iconos

- **El caso**: en una tablet en vertical (~800 px) el rail de la biblioteca ocupaba sus 264 px
  fijos, casi un tercio de la pantalla; la rejilla se quedaba en dos columnas y la barra de
  herramientas se partía en tres líneas.
- **El arreglo**: botón junto a la marca que pliega el rail a 64 px (el *navigation rail* de
  Material 3 para ventanas medianas): solo las raíces del árbol, con su inicial —los grupos como
  «Técnico» también la llevan ahora—, rayas en lugar de los títulos de sección y los botones de
  abajo en icono. El nombre sale en una etiqueta flotante con ratón o teclado. Elegida una
  subestantería, su raíz queda marcada. Sin preferencia guardada se pliega solo por debajo de
  1100 px; el botón guarda la elección (`bookreader_lib_rail`, local, no viaja en el sync). En
  móvil sigue la tira de siempre. Test: [`tests/library-rail-fold.spec.ts`](tests/library-rail-fold.spec.ts).

## 2026-11-16 — La tarjeta-cita deja de salir troceada en versos

- **El caso**: compartir un pasaje de un libro cuyo texto trae los saltos de línea duros —la capa
  de texto de un PDF, o un EPUB con cada línea en su bloque— daba una tarjeta con la cita partida
  en versos cortos («…a static set of» / «rules and» / «procedures.») y el hueco donde el libro
  justificaba. El texto del subrayado llega así y `wrapLines` de [`share-card.js`](app/js/share-card.js)
  trata cada `\n` como fin de párrafo, así que el ancho de la columna nunca llegaba a decidir.
- **El arreglo**: `normalizeQuote` aplana todo el espacio en blanco a un espacio antes de medir y
  repartir los versos. Va en la tarjeta, no en la captura del subrayado: arregla también los
  subrayados viejos ya guardados con saltos. Test: [`tests/share-card.spec.ts`](tests/share-card.spec.ts)
  compara el PNG de una cita con saltos con el de su versión aplanada (idénticos).

## 2026-11-15 — Mudanza desde luisgonzalezbernal.com/bookreader

- **El caso**: la PWA vivió en `luisgonzalezbernal.com/bookreader` (GitHub Pages) hasta hoy; la
  casa nueva es `bookreader.raiatech.com`. Como el almacenamiento va por origen, quien entra
  por la ruta vieja pierde sus datos si se le redirige en seco. La solución es la de Areté
  (commit `44d80c2`): una página de retirada en el origen viejo que empaqueta los datos y los
  lleva consigo al sitio nuevo.
- **Receptor `#migrar=…`** (`app.js`): restaura el paquete con el mismo `importBackup` de
  Ajustes → Datos. Codificación heredada de Areté: base64url de `[marca][cuerpo]` con la marca
  diciendo si va comprimido con gzip — el receptor no adivina mirando el contenido. El
  fragmento sale de la URL ANTES de usarse y el resto del hash (`#book=…&loc=…`) sobrevive.
  Test: [`tests/migrar.spec.ts`](tests/migrar.spec.ts).
- **Página de retirada** (rama `gh-pages`, como en Areté): `index.html` + `404.html` conservan
  la ruta (`/bookreader/blog/x` → `/blog/x`), leen el localStorage `bookreader_*` (sin secretos
  ni claves locales, con la licencia) y la IndexedDB `bookreader_ai`, y lo empaquetan con las
  reglas exactas del backup. Si cabe en el fragmento (48 KB, el techo prudente de Safari),
  salta sola a la app con los datos; si no, ofrece la descarga para importar en Ajustes →
  Datos. Sin datos, salta en 900 ms; con `meta refresh` de respaldo sin JS. `sw.js` de retirada
  desregistra el SW viejo y vacía las cachés: sin él, la PWA instalada seguiría abriendo una
  copia congelada para siempre. Los ficheros EPUB/PDF no viajan (binarios fuera del backup) y
  la página lo dice.
- **GitHub Pages** pasa de servir `main` a servir `gh-pages`: el repo `main` queda intacto
  para Cloudflare Pages y la ruta vieja deja de servir la app completa.

## 2026-11-15 — La ayuda se acerca al atasco: enlaces contextuales, referencia completa y footer vivo

- **El caso**: «Ayuda completa» abría siempre la portada — quien tenía un PDF sin índice o la demo
  agotada tenía que buscar de nuevo lo que la app ya sabía. Y la referencia tenía una sola página:
  los atajos vivían escondidos al final de una guía y los topes de sync (50/100 MB) esparcidos.
- **Enlaces contextuales** (P30): el PDF sin índice enlaza a Formatos y límites; los errores de
  key/cupo del agente llevan «Cómo se configura» a la guía; Ajustes → Agente y → Datos tienen
  enlace a su página; y la guía rápida acaba cada grupo con «Más en la ayuda»
  ([`ui/help-link.js`](app/js/ui/help-link.js), un solo sitio sabe el prefijo por lengua).
- **Guarda del inventario F5**: `help:build` verifica los paths de la guía rápida contra los
  sitemaps EN/ES — un renombre de página rompe el build, no la ayuda de un lector.
- **Referencia completa**: [Atajos y gestos](docs-help/es/referencia/keyboard-shortcuts.md) (sale
  de Lee un libro) y [Sync y almacenamiento](docs-help/es/referencia/sync-and-storage.md) (dónde
  vive cada cosa, qué sube el sync, topes). 13 → 15 artículos por lengua.
- **Footer generado**: cada página lleva `updated:` en frontmatter y
  [`hooks.py`](docs-help/hooks.py) pinta el pie con la fecha localizada y un «¿te sirvió?» por
  email que lleva título y URL — adiós a la fecha a mano que envejecía mal.
- **Captura nueva**: Ajustes → Agente real en EN y ES (07) en la guía de configuración, misma
  receta que las seis anteriores (app real, claro, 2×).
- **/ayuda/**: `_redirects` generado por build-pages manda `/ayuda/*` a `/es/ayuda/*` — era 404
  para quien la escriba en castellano.
- **Verificado**: build `strict`, guarda de enlaces ok, 36 tests de Playwright en verde (los 2
  fallos de model-picker son previos al cambio), lint sin avisos nuevos.

## 2026-11-15 — La ayuda publicada: /help y /es/ayuda, por tareas y en dos lenguas

- **El caso**: la landing y la app explican features, pero no había documentación. Un PDF sin
  índice, el sync en otro dispositivo o qué ve la IA se contestaban por correo. FnF ya tenía
  `/ayuda` por cuadrantes (Diátaxis) con buscador y su marca; BookReader no tenía nada.
- **Entregado**: sitio propio con **13 artículos por lengua** en `docs-help/` —9 guías, 1 tutorial,
  2 de explicación y 1 de referencia—, portada por puertas y buscador. MkDocs Material vestido con
  los tokens de la app (Inter y Source Serif 4 desde `/app/fonts`, un solo
  [`ayuda.css`](docs-help/theme/ayuda.css)), claro/oscuro y Umami con el guard de producción.
- **Dos builds para URLs limpias**: `mkdocs.en.yml` → `help/` (`/help/`) y `mkdocs.es.yml` →
  `es/ayuda/` (`/es/ayuda/`). Mismas rutas en las dos lenguas: `hreflang` recíproco, `x-default` a
  EN y el selector de idioma apunta a la **misma página**, no a la portada ([`hooks.py`](docs-help/hooks.py)).
- **Se publica desde HEAD**: el HTML generado se commitea; `npm run help:build`
  ([`scripts/build-help.mjs`](scripts/build-help.mjs)) usa `.venv-docs/bin/mkdocs` (fuera de git) o
  el del PATH, copia los dos sitios, retira los `.map` de Material y regenera el bloque de la ayuda
  en el `sitemap.xml` global. `help` entra en la lista blanca de
  [`scripts/build-pages.mjs`](scripts/build-pages.mjs).
- **Se encuentra**: enlaces **Help/Ayuda** en la barra y el pie de las 12 páginas públicas (el blog
  cede su hueco en móvil), y **Ajustes → Ayuda completa** en la app, que abre la lengua de la
  interfaz (`/help/` o `/es/ayuda/`).
- **Capturas**: seis por lengua —biblioteca, ajustes de lectura, selección, agente con cita,
  Studio y repaso—, tomadas de la app real con las fixtures de evals, sin datos personales, en
  claro y a 2×. Se insertan en las cuatro guías con su pie; las del panel van a 380 px para que el
  texto se lea sin ampliar.
- **Verificado**: build `strict` sin avisos, 38 páginas y 2.084 enlaces internos comprobados (0
  rotos, anclas e imágenes incluidas), buscador con índice por lengua, selector de idioma página a
  página, tema oscuro y capturas a 1280 y 390 px. `build:preview` deja `help/` y `es/ayuda/` en
  `dist/`.
- **Fuera**: ayuda embebida en la app y página de novedades. Decisión y límites en
  [ADR-063](DECISIONS.md), ítem en [P57](BACKLOG.md).

## 2026-11-15 — El índice dice la verdad: página de cada ancla, marca por sección y todos los niveles

- **El caso**: «no funciona correctamente el índice en modo scroll», leyendo _Site Reliability
  Engineering_ (EPUB, 1317 locations) en un iPad. En la captura, siete subsecciones con el mismo
  número. Reproducido en Chromium con viewport de iPad y modo scroll real, con el mismo fichero.
- **Diagnóstico medido** (tres defectos; el salto del índice NO estaba roto):
  1. Números: `getTocPages` pedía `getElementById` a lo que devuelve `section.load()`, que en el
     epub.js vendorizado es el `documentElement` y no el `Document`. El `catch` lo tragaba y todas
     las entradas de un fichero caían a su inicio: _Hiring / Training / Career Management_ decían
     241/241/241. Solo se salvaba el capítulo en pantalla (su `section.document` ya existía).
  2. Niveles: `loadTOC` y `loadPdfTOC` bajaban un nivel de `subitems`: 221 enlaces de 693 entradas.
  3. Marca: `getCurrentTocHref` devolvía la primera entrada del fichero, y en scroll solo se
     refrescaba al cambiar de fichero. Leyendo _Career Management_ (312) marcaba el capítulo.
- **Arreglo** (ADR-062): `resolveToc` (antes `getTocPages`) toma el `Document` de
  `section.document` y guarda el **CFI** de cada entrada además de la página; la marca es la
  última entrada que empezó sin pasar de la posición, se recalcula en cada `relocated` y cubre la
  sección final corta que no puede subir arriba. El árbol se pinta entero en EPUB y PDF (tercer
  nivel con `.subitem--deep` y `aria-level`); la burbuja de arrastre del PDF también baja a
  cualquier nivel. El pie dice ahora la sección.
- **Antes → después**, mismo libro y misma sonda: enlaces pintados **221 → 693** (= nodos de
  `nav.toc`); _Hiring / Training / Career Management_ **241/241/241 → 243/265/312** (y _Conclusion_
  326), cada uno igual a la location real al saltar; la marca leyendo _Career Management_ **«5. SRE
  Hiring…» → «Career Management»**, y desplazando el capítulo 5 entero de 700 en 700 px la marca
  recorre sus 14 secciones sin ir nunca por delante de la lectura (0 de 47 pasos). Coste:
  `resolveToc` 173-201 ms una vez por apertura; la marca, 0,15 ms (usa `rendition.location`;
  `currentLocation()` cuesta ~6 ms).
- **Tests**: `tests/toc-anchors.spec.ts` (3) con EPUB generado en el propio test (4 niveles, varias
  anclas por fichero): nº de enlaces = nº de nodos, páginas estrictamente crecientes e iguales a la
  location al saltar, marca al saltar y al desplazar sin el índice, y en la sección final corta. Los
  3 fallan contra HEAD por su propia aserción (7 de 11 enlaces; `…26,27,27,27`; marca en el
  capítulo). Suite completa (puerto alternativo 18899): 950 de 992; de los 42 rojos, 30 son el
  `reconnect` del arnés de sync con otro puerto, 2 de `css-vars` y 3 (`model-picker` ×2,
  `selection-geometry:173`) fallan igual en HEAD, 6 pasan aislados y `study-interaction:182` (flaky
  conocido) pasa 3 de 3.
- **Fuera**: el salto que «no hacía nada» desde la portada a `ch09` no se reproduce (10 de 10
  aterrizan, abriendo en scroll desde la tarjeta y saltando antes y después de las localizaciones).
  Y el NCX del libro tiene 926 entradas en 5 niveles frente a las 693 del `nav` que usa epub.js:
  [BACKLOG · P56](BACKLOG.md).
- **Sin desplegar.**

## 2026-11-09 — P55: las preguntas de comprobación también en PDF, y prueba con DDIA

- **El caso**: al preparar la prueba con DDIA (PDF, 72 % leído, 11 mazos) salió que el lector de PDF
  no fechaba capítulos: el bloqueo de tarjetas es solo de EPUB y `recordChapter` saltaba los PDF.
  DDIA no habría tenido nunca preguntas.
- **Arreglo**: `recordPdfChapter` en `app.js` + `stampLeft` en `chapter-gate.js`, con el capítulo de
  `segment-pdf.js · chapterStarts` (el mismo criterio que la segmentación; el outline de primer
  nivel fallaba con la raíz única del BOE). Capítulos largos: 8 tramos repartidos en vez de cortar
  por el final. `?probes-test=<libro>` programa ya los capítulos que quedaron atrás.
- **Tests**: `tests/probes.spec.ts` (8). Relacionadas en verde (90): estudio, intentos, PDF,
  segmentación de PDF, índice, i18n, precache, Análisis.
- **Desplegado**: Pages `3b9057a` (`bookreader-v238`), humo en verde.

## 2026-11-09 — P55 F1: preguntas de comprobación, la primera cifra que mide aprender

- **El caso**: ninguna cifra de Análisis medía aprendizaje (retención de la misma tarjeta, que FSRS
  lleva al 90 % por diseño; estimaciones; actividad). Investigación y catálogo de métricas en
  [`docs/INVESTIGACION_METRICAS_APRENDIZAJE.md`](docs/INVESTIGACION_METRICAS_APRENDIZAJE.md).
- **Qué hay**: a los ≥ 14 días de dejar atrás un capítulo trabajado (subrayado o tarjetas), el repaso
  del día trae una pregunta nueva sobre él, tras dos tarjetas. Se responde sin agente ni pasaje; el
  agente corrige; no se repite ni toca FSRS. Análisis: «Comprensión a las 2 semanas: k de n», con
  saltadas y correcciones discutidas al lado.
- **Piezas**: `chapter-gate.js` (`chaptersDoneAt`, sincronizado en la ficha), `probes.js` (nuevo,
  precacheado), paso propio en `study.js`, `probeStats` en `study-stats.js`, `analysis.js`. Intentos
  `mode: 'probe'` en `attempts`, fuera de retención, calibración y repasos.
- **Tests**: `tests/probes.spec.ts` (5, tres pasadas en verde). Relacionadas en verde: estudio,
  intentos, Análisis, i18n, precache, sync de biblioteca. `css-vars` falla igual en HEAD (`--sw` y
  los hex de `agent.css`).
- **Desplegado**: Pages `cf89a5e` (`bookreader-v237`), humo en verde. Pendiente en [BACKLOG · P55](BACKLOG.md): validar el juez
  offline antes de fiarse de la cifra, confianza previa, recuerdo libre.

## 2026-11-03 — Studio: la muestra de libro entero cubre todo el libro

- **El caso**: la infografía de _Protocols_ salió entera de dos capítulos (Luz y Enfoque): 7 ideas
  con anclas a1607–a1826, ninguna de Sueño, Ejercicio, Estrés, Nutrición ni Crecimiento personal.
- **Causas** (reproducidas con el texto real del libro por MCP):
  1. `panel.js` tomaba como capítulos solo el **primer nivel** del TOC del EPUB, y `segment.js` abre
     capítulo en cualquier nivel. Con un índice anidado (`Chapter 1` > `Sleep Protocol 1…`),
     `parsePassages` fundía cada protocolo en su parte: 64 capítulos se veían como 12.
  2. `bookScopePassages` tomaba los **primeros N** pasajes de cada capítulo: 27 por parte, solo la
     presentación. La última cita de la infografía (a1622) es justo el último pasaje muestreado del
     capítulo 5.
  3. El compositor recibía las ideas en lista plana y se quedó con las del tercer trozo; además el
     trozo fijo de 10k podía dejar un cuarto trozo que `slice(0, 3)` tiraba sin avisar.
- **El arreglo** (`95857bf`): `tocChapterLabels()` en `segment.js` (mismo criterio que
  `findTocLabel`: primer nivel + primera entrada de cada fichero del spine); `spreadOrder()` en
  `summary.js` (bisección dentro de cada capítulo) y fuera Notes/Index (`isSearchNoise`, IA11);
  `mapChunkTokens()` y `groupCandidates()` en `infographic.js`, con regla de reparto en el prompt.
  Afecta a la infografía, al resumen de libro entero y al skim transversal del agente.
- **Medido** en _Protocols_: antes, 12 «capítulos» y el arranque de cada uno; ahora, 58 de 58
  capítulos de cuerpo, repartidos de punta a punta, en 3 trozos.
- **Tests**: `tests/book-scope-coverage.spec.ts` (5). Suite completa: los rojos son los de sync (el
  puerto alternativo del lab), y `css-vars`, `model-picker` y `selection-geometry`, que fallan igual
  sin este cambio; `pdf-deeplink-scroll` es el flaky conocido (2 de 3 en verde).
- **Desplegado**: Pages `f2091c1` (`bookreader-v232`).
- **Fuera**: mapa mental (`mindmap.js · gatherScope`) y tarjetas (`flashcards.js · gatherScope`)
  tienen su propia copia del bucle: ganan el arreglo del TOC, no el reparto dentro del capítulo.
- **Después, en el mismo día** (`e556470`): la infografía tiene el selector «Contenido» del resumen
  (libro entero por defecto, o un capítulo). El capítulo va entero si cabe en 30k tokens y, si no,
  repartido (`chapterPassages`); el prompt sabe que es el póster de un capítulo y el resultado guarda
  `scope` (cabecera, nombre del fichero, Studio). Test e2e: ningún pasaje de otro capítulo llega al
  modelo. Desplegado: Pages `d25feec` (`bookreader-v233`).

## 2026-11-03 — IA11: el índice analítico y las notas ya no tapan al cuerpo en la búsqueda

- **El caso**: `search.txt` lleva todo el texto del libro, y el índice analítico, las notas o la
  tabla de contenidos repiten los términos en líneas cortas, que BM25 premia. En _Protocols_,
  «melatonin», «NSDR» y «resistance training» devolvían los 5 resultados del `Index`; en _SRE 2nd_,
  «SLO» también.
- **El arreglo** (`baa3211`): `isSearchNoise(title)` en `app/js/sync/library-index-build.js` (título
  **exacto** plegado: Index, Notes, Glossary, Bibliografía, Contents…; `Preface` o `Appendix` no).
  `search_book` y el buscador del agente de la app (`retrieval.js · search`) ponen primero el cuerpo
  y la materia auxiliar sólo rellena si el cuerpo no llega al límite (un término que sólo esté en el
  índice sigue saliendo). `search_library` no la puntúa. **Sin re-trocear nada**: se decide con los
  títulos del TOC al buscar, así que vale para todos los libros ya subidos.
- **Medido** (contrato EV5, batería privada de 26 consultas cortas en los 7 libros con materia
  auxiliar ≥5 %, capítulo esperado fijado por el título antes de mirar resultados):
  run `ia11-baseline-2026-11-03` hit@5 **0,654**, MRR 0,318, 53,8 % del top 5 en materia auxiliar →
  run `ia11-after-2026-11-03` hit@5 **1,0**, MRR **0,775**, **0 %**. `evals/ia11-baseline.mjs`.
- **Tests**: `mcp/test/search-noise.test.mjs` (clasificador, orden cuerpo→relleno, término sólo en el
  índice, `search_library` sin pasajes auxiliares; el último, comprobado contra una mutación que quita
  el filtro). `test:mcp` 126/126, `test:sync` 82/82, retrieval de la app en verde.
- **Desplegado**: Worker `bookreader-sync` versión `87d95fb2-bf14-4a8a-8c98-36f0c7d69e78` (desde una
  copia limpia de HEAD: el bundle del Worker arrastra `app/js/i18n.js` y `ai/widgets/matrix.js`, que
  tenían cambios sin commitear) y Pages `55e97ac` (`bookreader-v231`).
- **Fuera**: la materia **delantera sin título** (capítulo 0 sin nombre, «CRONOLOGÍA») sigue
  puntuando; sale en _Los últimos días de los incas_ y no rompe ningún caso de la batería.

## 2026-11-01 (4) — Landing: la auditoría de marketing, aplicada

- **El hero dice qué es**: subtítulo «Un lector de EPUB y PDF con un agente de IA que…» bajo el
  H1, y la nota del CTA pasa a «Gratis. Sin cuenta. El agente funciona sin clave.» (la demo de
  ADR-051 existe: la landing ya no asusta con BYOK). El libro del hero se abre con el 20 % a la
  vista (antes 35 %): con el subtítulo, en 1280×720 asomaba un 34 % y no arrancaba.
- **Coherencia con la realidad**: fuera «Sin servidor. Sin nadie en medio» (la demo pasa por el
  gateway y Plus tiene servidor): ahora «tus libros, notas y tarjetas viven en tu dispositivo, no
  en un servidor nuestro; a la IA solo le llega el texto de cada pregunta». La capa «Tu clave de
  IA · BYOK» pasa a «Tu IA · demo gratis o tu clave». «Zona» pasa a «Rodea una figura».
- **Tarjetas**: «Leer es la mitad» → «No lo releas. Repásalo.», con el rótulo «Tarjetas con
  repaso espaciado». Rótulo nuevo en el agente («Agente de lectura con IA · EPUB y PDF»).
- **Tras el test**: posicionamiento en una frase frente a NotebookLM/Anki, **CTA a mitad**
  («Haz tarjetas con tu libro», `where=practice`) y hechos verificables: la firma de Luis, el
  código público en GitHub, FSRS y «Actualizado el …» (sale de `/build.json`).
- **Orden**: el mapa «Todo lo que trae» va antes de la privacidad, y Plus después.
- **FAQ**: coste reescrito (demo gratis, después tu clave, Plus 8 €/mes), y cinco preguntas
  nuevas: Kindle/DRM, si los libros se suben, iPhone, si BookReader cierra, NotebookLM o Anki.
- **SEO y compartir**: títulos con categoría («lector EPUB y PDF con IA y tarjetas de repaso»),
  imagen OG de 1200×630 por idioma (`assets/landing/og-{en,es}.png`), `twitter:card`, JSON-LD
  `SoftwareApplication` gratis, `robots.txt`, `sitemap.xml` con hreflang y **`404.html`**: Pages
  ya no contesta 200 con la portada a cualquier ruta (soft 404, y el bucle `/es/es/…`).
- **Lista de espera**: elección opcional de un clic («¿Qué te interesa más? Claude · Sync · IA
  incluida», columna `want`, migración 0008, `waitlistWants` en `/v1/usage`) y endpoint en el
  propio dominio: ruta del Worker `bookreader.raiatech.com/api/waitlist`. Ojo: con `routes`,
  wrangler apaga workers.dev si no se dice; `workers_dev: true` queda fijado en wrangler.jsonc.
- **Analítica**: en la landing, `Section seen {beat}`, `Card flip`, `Next card`, `FAQ open`,
  `Language`, `GitHub`, `Waitlist {want}`, `Waitlist invalid`, `Waitlist error`. En la app, el
  embudo de activación (ADR-061) con `window.brTrack` (analytics.js, sin datos personales):
  `Book imported {format}`, `Agent first message {source: demo|byok}`, `Demo exhausted`,
  `First deck`, `Deck created`, `Review session {week}` (semanas desde el primer mazo) y
  `Drive sync on`. Cache del SW → v230.
- Sin hacer, a propósito: «60 días gratis» en Plus (la prueba no está decidida), un libro de
  ejemplo en español (hace falta texto y portada con permiso) y el vídeo real de 20 s.

## 2026-11-01 (3) — Landing: Plus, próximamente, con lista de espera

- **Sección «Your whole library, inside Claude»** (EN/ES), entre «Everything in the box» y las
  preguntas. El MCP es el titular (ADR-060 §4, ADR-061): Claude contesta con pasajes citados de
  dos libros (respuesta de ejemplo, etiquetada). Al lado, lo que trae (Claude conectado, sync de
  BookReader, IA incluida), la línea de privacidad propia de Plus («el servidor solo lee un libro
  cuando das permiso a Claude, y solo en memoria») y el precio: 8 €/mes.
- **Lista de espera**: `POST /v1/waitlist` en `bookreader-sync`, sin token. Solo desde los
  orígenes de la app, 5 por IP y minuto (ratelimit `WAITLIST`, namespace 2405), campo trampa para
  bots y la misma respuesta esté o no apuntado. Guarda email, idioma y fecha (migración
  `0007_waitlist.sql`); `/v1/usage` cuenta cuántos hay. Exportar:
  `npx wrangler d1 execute bookreader-sync --remote --command "SELECT * FROM waitlist"`.
- La página de privacidad explica qué pasa con ese email.
- Tests: `workers/sync/test/waitlist.test.mjs` (3) y dos en `landing-map.spec.ts`. `test:sync` 81/81.
- Desplegado `bookreader-sync` `f69c1831-14ae-44c3-b5c8-370e3f63d442`, con la migración aplicada
  en remoto. Probado en producción: preflight, origen ajeno 403, email malo 400, alta 200 (y
  borrada).

## 2026-11-01 (2) — Pro pasa a ser gratis; solo queda Plus, a 8 €/mes (ADR-061)

Todo lo que era BookReader Pro se abre sin licencia ni prueba: tarjetas, preguntas con opciones,
matrices, repaso, análisis del estudio, mapas, infografías, Feynman, la plantilla de pregunta y
respuesta, y los perfiles.

- **Fuera** `app/js/ui/paywall.js` (y su CSS `.pw-*`), los seis `ensurePro(…)`, la prueba inversa de
  60 días (`startTrial`, `pro_trial`, el aviso a 7 días) e `isPro()`.
- **La licencia es la de Plus.** `isPlus()` = licencia válida; se quitan los planes por benefit
  (`plusBenefitIds`, `planOf`). Ajustes → Licencia explica Plus (8 € al mes: Claude o ChatGPT
  conectados a tu biblioteca, sync de BookReader e IA incluida). El evento `license:changed`
  lleva `{ plus }`.
- **Landing:** «¿Cuánto cuesta?» dice que todo es gratis, tarjetas y repaso incluidos.
- **Tests:** fuera `tests/pro-license.ts` y sus ~150 llamadas; `license.spec.ts` comprueba que no
  hay paywall ni prueba. `sw.js` → `bookreader-v229`.

## 2026-11-01 — Landing: «Practicar» sustituye a «Read at night, too»

Los temas y la luz cálida los trae cualquier lector, y la sección no contaba nada de la promesa
(«lo que lees se queda contigo»). En su sitio, dos cosas que la web no enseñaba y que la
competencia no tiene:

- **Una pregunta con opciones de verdad** (P43 F4), interactiva: al elegir, cada opción enseña su
  porqué, la correcta trae la frase del libro que lo zanja y sale el chip de la cita.
- **«Tu memoria, medida»**: «Recuerdas ~k de n tarjetas» por libro (P44), con barras y la etiqueta
  «Datos de ejemplo».
- Los temas de noche con luz cálida pasan a la línea de «lo básico» del diagrama, en EN y ES.
- `map.css`/`map.js` → `?v=20261101a`. Tests: `landing-map.spec.ts` (la pregunta explica las cuatro
  opciones y enseña la cita; sin movimiento, las barras se ven llenas).

## 2026-10-30 (3) — Landing en el móvil: mazo que no giraba, hueco y caché

Reportado por Luis desde el móvil (oscuro, ES): un hueco grande bajo la escena de preguntar y
las tarjetas no giraban.

- **Las tarjetas no giraban al tocarlas** (reproducido en producción con un Pixel 7 emulado):
  abanicadas, una tarjeta de DETRÁS se quedaba el toque (`intercepts pointer events`). Ahora
  solo la de arriba recibe eventos (`placeDeck`, `pointer-events`).
- **Caché mezclada**: el HTML va con `max-age=0` y los JS/CSS de la landing con 4 h. Tras el
  despliegue, un móvil juntó el HTML nuevo con el `motion.js` viejo, que buscaba el beat 4 ya
  quitado y se rompía antes de enganchar el mazo. Todos los `assets/landing/*.js|css` llevan
  ya `?v=` en las cuatro páginas públicas, y un test lo exige.
- **El hueco**: al quitar el beat 4 (fondo alterno) quedaron juntas dos secciones del mismo
  fondo y se sumaban sus márgenes (220 px sin nada). Fondos alternos otra vez: el mazo y el
  cierre pasan a `alt`, la luz de noche deja de serlo.
- Tests: `landing-map` suma el toque del mazo en móvil y la regla de `?v=`. Specs
  `landing-*` 13/13.

## 2026-10-30 (2) — Landing sin repeticiones

El mismo pasaje de compare-and-set salía seis veces y dos escenas seguidas enseñaban la misma página.

- **«Now the page answers back» y «It makes nothing up» son ahora una sola escena**
  (`motion.js`). Al acabar la respuesta, el hilo va de la cita del chat al final del pasaje y
  el pasaje se marca. Tocar la cita lo repite. En móvil, apilado, no hay hilo: el pasaje marcado
  basta. Fuera el beat 4, su CSS y la inclinación de `.box-group`, que ya no existía.
- **El diagrama solo trae lo que no se ve en otra escena**: Explícame, Zona, Feynman (ahora con
  otro tema, el reparto por hash), fin de capítulo y exportar. Fuera preguntar y tarjetas.
- **Luz de noche** con un texto que no es del libro («It’s late…»).
- **Preguntas**: fuera «¿Dónde se guardan mis libros?», «¿Funciona sin conexión?» y «¿Son
  fiables las respuestas?», que repetían la banda de privacidad y la escena de la cita. El
  enlace a Privacidad pasa a esa banda; el del manifiesto queda en la banda y en el pie.
- Tests: `landing-motion` mira ahora `#ask` y `#ask-mark`; `landing-map`, 4 + 5 líneas.
  Specs `landing-*` 11/11.

## 2026-10-30 — Landing: diagrama de lo que trae, luz de lectura, preguntas al agente y manifiesto

Ideas sacadas de savvia.studio (plan en `workspace/docs/plan-elevar-webs-savvia-2026-10-30.md`).
Lo que más a plantilla sonaba eran las cuatro tarjetas con viñetas de «Everything in the box».

- **«Everything in the box» es un diagrama** (`assets/landing/map.css` + `map.js`): lo que
  pones (EPUB/PDF, subrayados, objetivo, preguntas) → tu libro → siete salidas. Cada salida enseña
  su mini-demo en la tarjeta del centro (preguntar con cita, Explícame, Zona, Feynman, tarjetas,
  pregunta de fin de capítulo, Anki/Markdown); sin tocar, pasa sola de una a otra mientras se ve.
  Lo básico del lector queda en una línea al pie. Lo de «Sin conexión y tuyo» pasa a la banda de
  valores. Regla P30 · F5 intacta: las mismas features en EN y ES.
- **«Read at night, too»**: al bajar, la misma página pasa de Light a Sepia y a Dark con luz
  cálida, con los colores de `themes.css` y el mismo overlay naranja en multiply que `#night-warm`.
  Sin movimiento, tres páginas quietas.
- **Las preguntas como conversación con el agente**, con su cita (Privacidad, Por qué), y una
  firma: «BookReader is made by Luis González», con enlace a su web y a las issues. Texto fijo.
  La respuesta ES de «¿Dónde se guardan mis libros?» decía que no había sync; ahora dice lo mismo
  que la EN (anotaciones por tu Google Drive).
- **Manifiesto**: `/why/` y `/es/por-que/` (`assets/landing/why.css`), enlazado desde la banda de
  valores, la FAQ y el pie. `why` añadido a `PUBLIC` de `scripts/build-pages.mjs`.
- **Cifras públicas: no.** Los evals dan notas de juez (pertinencia de citas 3-4/5), no una
  medida reproducible; no se enseña ninguna hasta tenerla.
- Tests: `tests/landing-map.spec.ts` (3) y las rutas nuevas en `landing-paths.spec.ts`; las
  specs `landing-*` 11/11 en verde.

## 2026-10-28 — El carril lite y la visión de arete pasan a qwen3.8-flash

`qwen3.6` dejó de ser un modelo que responde: hoy es de razonamiento y **gasta el presupuesto
entero pensando**, devolviendo `content` vacío con `finish_reason: 'length'`. Medido el 2026-10-28
con el tope del carril lite: `qwen3.6` → 0 caracteres de respuesta (222 de traza) mientras
`qwen3.8-flash` → «OK» correcto. Falla **en silencio**, y en `bookreader-lite` (query-expand,
atenuación) nadie lo ve: no hay pantalla que muestre la llamada.

- **`bookreader-lite` → `qwen3.8-flash`** y `caps.thinkingOff: true`. Con
  `thinking: {type: 'disabled'}` responde con **1 token de salida** y sin traza (1,7 s la primera
  llamada); sin ese apagado razona ~2,4 s para decir «OK». Sigue siendo `free` (no descuenta cupo).
- **`arete-vision` → `qwen3.8-flash`**: verificado antes de cambiar, describe una imagen de 16×16 y
  acierta el color («Azul»), y emite `tool_calls` bien formados.
- **Test de `thinking` actualizado** (`products.test.mjs`): el apagado ahora también se reenvía a
  `bookreader-lite`; el `enabled` sigue sin reenviarse nunca. `npm run test:gateway` 56/56.
- Desplegado `bookreader-gateway`, versión `c6bf7cb0-4b90-49df-897b-64a18c0d2586`. Humo en
  producción: `arete-vision` con imagen real → «Azul» (200, 2,9 s); `arete-fast` intacto.
  `bookreader-lite` no se pudo ejercitar en vivo desde el lab (su demo del día ya estaba gastada);
  queda cubierto por el test del alias y por las sondas directas contra nan.
- **Pendiente, fuera de este cambio:** el preset `nan` de `app/js/ai/llm.js` sigue ofreciendo
  `qwen3.6` en su lista de modelos, que hoy es una trampa para quien use su propia key; y la pista
  de Ajustes (`app-settings.js` + `i18n.js`) aún dice «en nan usa qwen3.6».

## 2026-10-26 — «¿Por qué?» v2: cita del libro, nada de repetir la tarjeta (P46)

La primera respuesta real (sort-merge join en DDIA) repetía el dorso con otras palabras, no citaba
el libro y salía en un bloque. La pregunta por defecto, «¿por qué es esta la respuesta?», solo se
podía contestar repitiéndola.

- **Prompt v2** en `app/js/ai/why-prompt.js` (puro, lo comparten la app y la eval). La respuesta
  empieza con una cita literal del pasaje (`> …`), cada frase añade algo que la tarjeta no dice y
  lo que no sale del libro va marcado «(fuera del libro)». Con la caja vacía pide lo que la
  tarjeta no dice.
- **Tres preguntas de un toque**: «Dame un ejemplo», «¿Qué descarta?» y «¿Por qué importa?».
- **Más contexto**: los pasajes de antes y de después del de la tarjeta.
- **Sin razonamiento** (`thinking: false`): con él, el modelo gastaba los 600 tokens pensando y
  la respuesta salía vacía o cortada (18 de 50 en el primer run de la eval).
- **Eval** `node evals/why.mjs <run>`: 10 tarjetas de DDIA escritas sobre párrafos reales, v1
  (desplegada) contra v2 con la caja vacía y con cada botón. Generador `deepseek-v4-flash`, juez
  `glm5.3-flash`. Run `2026-10-26b`:

  |                 | cita literal | frases nuevas | errores | palabras |
  | --------------- | ------------ | ------------- | ------- | -------- |
  | v1              | 0 %          | 46 %          | 0       | 92       |
  | v2 (caja vacía) | 100 %        | 86 %          | 0       | 98       |
  | v2 · ejemplo    | 90 %         | 88 %          | 1       | 96       |
  | v2 · descarta   | 100 %        | 81 %          | 0       | 84       |
  | v2 · importa    | 100 %        | 91 %          | 0       | 89       |

  El tope de 80 palabras no se cumple (con listas y código salen ~90). El juez no devolvió dato
  en 5 de 50 respuestas, que no cuentan. El único error: marcar «(fuera del libro)» algo que el
  libro explica en el párrafo siguiente.

## 2026-10-26 — «¿Por qué?»: preguntar al agente desde la tarjeta (P46 F1)

Una duda en mitad del repaso obligaba a minimizarlo, abrir el libro y preguntar en el panel.
Ahora se resuelve en la propia tarjeta.

- **«¿Por qué?»** en el dorso, o la tecla **`?`**, con la tarjeta girada y una API key configurada.
  Abre una caja para escribir la duda; si la dejas vacía, el agente explica la respuesta. Un solo
  turno, en streaming, dentro del dorso. El contexto es la tarjeta, el pasaje, el libro y el
  capítulo, los fallos y los tres últimos intentos con esa tarjeta y lo que acabas de responder.
  Antes de girar no existe, así que el agente no puede adelantar la respuesta.
- **«Mejorar la explicación»** tras la respuesta: `rewriteCurrent` recibe la duda y lo que
  contestó el agente, conserva la pregunta y amplía el dorso. La propuesta se abre en el editor sin
  guardar.
- **La nota no se toca ni se sugiere.** El intento lleva `asked: true` (store `attempts`) para medir
  si las tarjetas con duda se olvidan más. Tope de 20 dudas por sesión.
- **«Ver en el libro» sale del pie** y pasa al dorso, al lado de «¿Por qué?», como «Abrir en el
  libro». El pie queda solo para las notas, y ya no hay dos botones casi iguales («Ver el pasaje
  del libro» despliega el texto; «Abrir en el libro» te lleva a él).
- Teclado: escribir la duda no califica (la caja se aparta de `onKey`, como la del recuerdo) y la
  `?` global de la guía rápida no se abre encima del repaso.
- Tests: `tests/study-why.spec.ts` (2 casos, modelo simulado).

## 2026-10-25 — El MCP crea matrices y lee los intentos (P53)

- **`add_exercise`** / **`delete_exercise`** (`mcp/src/write-tools.mjs`): una matriz para rellenar
  en `deck.exercises`, con la forma de `widgets/practice.js · generateMatrix` y validada con
  `validateMatrix`. Las citas de cada celda se buscan con `verifyQuotes` en el texto del capítulo
  y los `src` se comprueban contra sus pasajes. Borrar deja tombstone.
- **`get_attempts`** (`mcp/src/tools.mjs`, fuente de Drive/sync): el store `attempts` de P42 con un
  resumen por modo (acierto total y **a la primera**), celdas de matriz acertadas y matrices
  generadas frente a hechas. La nota de «solo girar» llega en texto (`again`/`hard`/`good`/`easy`;
  las tres últimas cuentan como acierto). Lo escrito por el lector, solo con permiso de texto.
- **`get_deck`** trae `exercises` y las opciones de las `mcq`.
- Tests: `workers/sync/test/mcp-write-mcq.test.mjs` (7 casos). `test:sync` 78/78, `test:mcp` 122/122.
- Desplegado `bookreader-sync`, versión `423cdded-e76d-4da8-8c27-315df6e02237`. Primer uso: 9
  matrices en DDIA (capítulos 3–10). Primer dato real: 19 repasos de DDIA, 53 % de acierto a la
  primera, autoevaluado.

## 2026-10-25 — El MCP crea preguntas con opciones y enlaza cada tarjeta a su pasaje

Hasta ahora un agente solo podía crear tarjetas `basic` y `cloze`, y todas se guardaban con `src`
vacío: en el repaso no tenían «Ver el pasaje del libro».

- **`type: 'mcq'`** en `add_cards` y `create_deck` (`mcp/src/write-tools.mjs`): la pregunta con
  opciones de P43 F4, con la forma que guarda la app (`widgets/practice.js · mcqCard`) y validada
  con su mismo `validateMcqItem`. La cita (`quote`) se busca con `verifyQuotes` en el texto del
  capítulo **antes** de escribir: si no está, o el token no tiene permiso de texto, la pregunta no
  entra. No se editan con `update_cards`, como las visuales.
- **`src`** en todas las tarjetas: un ancla `aN` de `read_chapter`, comprobada contra los pasajes
  de su capítulo. `update_cards` la cambia sin tocar el repaso. Helper nuevo `chapterText` en
  `mcp/src/text-tools.mjs`.
- Tests: `workers/sync/test/mcp-write-mcq.test.mjs` (cita inventada, cita de otro capítulo, dos
  correctas, sin feedback, sin permiso de texto, `src` de otro capítulo). `test:sync` 75/75 y
  `test:mcp` 122/122.
- Desplegado `bookreader-sync`, versión `bf72a2ed-264b-44ef-b85f-7c4aeb0847ba`. Primer uso: mazos
  de los capítulos 1–11 de DDIA (223 tarjetas, 36 preguntas con opciones, todas con pasaje).

## 2026-10-23 — Un agente puede borrar libros por MCP

La contraria de la subida. Permiso nuevo «Borrar libros» (scope `delete`), desmarcado al crear el
token: los tokens que ya existen no pueden borrar.

- **`delete_books`** (`mcp/src/library-tools.mjs`): hasta 50 libros por llamada, por id o título,
  con `dry_run`. Hace lo mismo que «Borrar» en la app: la ficha de `library.json` queda como
  tombstone; cada dispositivo suelta su copia y el primero borra el fichero del sync. Subrayados,
  notas y mazos (`books/<id>.json`) se conservan y vuelven si se sube el mismo fichero.
- **Deshacer** (Ajustes → Datos → Agentes): el cambio guarda la ficha entera, cifrada, y
  `agent-undo.js` la repone sellada ahora para que gane al tombstone. El fichero vuelve solo si
  sigue en el sync; si un dispositivo ya lo borró, el libro vuelve sin él.
- Tests: `workers/sync/test/mcp-library.test.mjs` y dos casos de punta a punta en
  `tests/bookreader-mcp.spec.ts` (deshacer antes y después de que el dispositivo sincronice).

## 2026-10-22 — Los enlaces de los PDF funcionan

El lector de PDF pintaba la página y la capa de texto, pero nunca leía las anotaciones `/Link`: en
los libros de O'Reilly las remisiones («see Chapter 3», «Figure 2-1») y las URLs no hacían nada.

- **Capa de enlaces** (`renderLinkLayer` en `pdf-reader.js`): un `<a>` invisible por anotación,
  encima del texto. Los internos resuelven su destino (también los destinos con nombre, como los
  de O'Reilly) y saltan de página; las URLs se abren en otra pestaña. Solo `http(s):` y `mailto:`.
- **URLs en texto plano**: si el PDF imprime la URL sin anotación, al pincharla se detecta en la
  capa de texto (`textUrlAt`) y se abre igual.
- **Volver**: tras un salto interno sale un aviso «Volver a la pág. N».
- En táctil, tocar un enlace lo sigue y no alterna las barras.
- Tests: `tests/pdf-links.spec.ts` con `tests/test-links.pdf`.

## 2026-10-22 — El alta por MCP crea la ficha del libro (`books/<id>.json`)

La subida por MCP dejaba el libro en la biblioteca pero sin el fichero que el motor de sync usa
para materializarlo ([[engine.js]] `books/<id>.json`): el libro aparecía en la lista y no abría.
Ahora el alta crea esa ficha vacía en los dos caminos —el PUT y el libro cuyo fichero ya estaba en
el sync— y no la toca si ya existe por tener anotaciones de otro dispositivo.

- Se detectó comparando entradas: todos los libros de la biblioteca tenían `error` vacío salvo los
  subidos por MCP, que decían «falta bookreader/books/<id>.json».
- Test nuevo: la ficha existe tras la subida, se descifra y lleva id, título, autor y formato.
- Desplegado en el Worker `bookreader-sync` el 22-oct-2026 (versión `726f163a`); verificada una
  subida real posterior, que ya nace con su ficha.

## 2026-10-21 — Un agente sube libros a la biblioteca por MCP

Con el permiso nuevo «Subir libros», un agente (Claude Code, opencode, pi) añade un EPUB o PDF
del disco a la biblioteca en dos pasos: `create_book_upload` declara nombre, tamaño y SHA-256 y
devuelve una URL de un solo uso; el agente sube el fichero con un PUT (`curl -T`). Los bytes no
pasan por el modelo.

- El Worker comprueba tamaño, formato, DRM y hash, cifra con la clave del sync y guarda el
  fichero donde lo guarda la app. El libro aparece en los dispositivos como uno subido desde
  otro equipo y se descarga al abrirlo.
- El mismo libro no se duplica (el id es el hash) y la cuota se comprueba antes de subir.
- Ajustes → Datos → Agentes enseña el alta con «Deshacer», que borra el libro y su fichero.
- Máximo de 95 MB por libro: el Worker cifra y sube a R2 por partes según llega, y Cloudflare
  corta las peticiones de más de 100 MB. Los más grandes, y todo lo de claude.ai en la web (que no
  puede hacer el PUT), se suben desde la app.
- `list_books` dice también el formato, el tamaño en bytes y si el fichero está en el sync.

## 2026-10-20 — Planes y precios en la app: Drive gratis, prueba de Pro de 60 días y licencias de Plus (MON5)

Primera parte de [ADR-060](DECISIONS.md), la que no depende de Polar:

- **El sync por Drive sube y baja los libros sin Pro.** Se quitan el paywall de la casilla de
  ficheros y el de descargar un libro. Pro ya no anuncia «tu biblioteca en todos tus
  dispositivos».
- **Prueba inversa de Pro.** Empieza al abrir la app por primera vez, dura 60 días y ya no va
  ligada a la demo del agente. Se ve en Ajustes → Licencia y avisa una vez a 7 días del final
  (anunciarla al importar el primer libro chocaba con el aviso de «Deshacer»). Quien la empezó con la demo conserva sus 100 días.
- **Licencias de Plus.** `license.js` sabe el plan de cada licencia: en simulado, las claves
  `BKRD-PLUS-…`; con Polar, el benefit de la key (`CONFIG.plusBenefitIds`). Plus incluye Pro, y
  Ajustes → Licencia dice cuál está activo.

Pendiente en MON5: la prueba de Plus en el Worker, «Pro tuyo tras 12 meses», el paywall de Plus y
la página de precios.

## 2026-10-20 — Pregúntale a tu biblioteca: búsqueda en todos los libros para agentes (IA10 F0–F3)

Un agente puede preguntar a toda la biblioteca en una llamada («¿qué tenemos sobre
ontologías?») con `search_library`. Devuelve los libros que mejor tratan el tema, cada uno con sus
mejores pasajes (ancla, capítulo y texto), y dice qué libros no se buscaron y por qué. Acepta
varias formulaciones a la vez y se puede limitar a una estantería.

Para eso, la app prepara en segundo plano el texto de **todos** los libros, no solo de los
abiertos. Lo hace de uno en uno, en reposo y nunca con el lector abierto. Después construye un
índice de la biblioteca, cifrado como el resto del sync (ADR-059):

- 64 particiones por término, con deltas por libro y compactación en el dispositivo;
- raíces EN/ES, así que «ontologies» encuentra «ontology»;
- un almacén de pasajes en bloques que el Worker lee por rango.

Ajustes → Datos → Agentes cuenta cuántos libros tienen texto y cuántos están en el índice, y
dice por qué faltan los demás. Borrar un libro quita su texto y su índice del servidor.

**Baseline medido antes de empezar** (F0, run `ia10-baseline-2026-10-20`, 20 preguntas reales):

- recall de libros @5 del 65–70 %;
- 55 llamadas y unos 40 s por pregunta;
- errores 1102 del Worker al buscar libro a libro en paralelo.

La medida con `search_library` es IA10 F4.

## 2026-10-20 — Un agente organiza la biblioteca, y se deshace desde la app (MON4)

Con el permiso «Organizar mi biblioteca», un agente mueve libros entre estanterías, crea
(anidadas e inteligentes), renombra, ordena y borra estanterías, y cambia título, autor y estado
de los libros. Las estanterías y el estado de cada libro tienen ahora su propio sello en el merge
(`shelvesAt`, `statusAt`, como el título con `metaAt`): un pase de página en otro dispositivo ya no
revierte una reorganización, sea de un agente o de la propia app. Cada cambio de un agente guarda
su deshacer cifrado con la clave del usuario, y Ajustes → Datos → Agentes lo deshace.

Arreglos del MCP tras la primera prueba de verdad: los mazos, los artefactos y las estadísticas
aceptan el libro por título (`book`), como los subrayados; y un argumento que una tool no conoce
es un error, no un filtro ignorado (`list_decks` con `book` listaba toda la biblioteca).

El orden de las estanterías es ahora una sola secuencia para todo el árbol, en el orden del rail.
Antes cada nivel se numeraba 0..n por su cuenta y una carpeta («Técnico», que existe solo por
«Técnico/…») se colocaba por el menor número de lo que lleva dentro: al reordenar dentro de ella
empataba con la primera estantería de la raíz y saltaba de sitio. En la app, una estantería de la
raíz ya puede subir o bajar por encima de una carpeta; por MCP, `reorder_shelves` acepta carpetas.

## 2026-10-19 — El MCP remoto escribe y lee los libros (MON4)

El MCP de BookReader se sirve también desde el Worker del sync (`/mcp`), con tokens de agente
que se crean y revocan en Ajustes → Datos → Agentes. La clave del sync se guarda cifrada con el
propio token. Tres permisos: leer siempre; escribir (tarjetas, mazos, mapas mentales,
infografías y resúmenes, con `dry_run`, versión anterior en el historial y `editedBy`); y leer
el texto de los libros (`get_toc`, `read_chapter`, `search_book`), que la app sube troceado y
cifrado solo si algún agente lo puede leer. Para que un agente pueda reescribir tarjetas sin
pisar repasos, las tarjetas funden texto y repaso por separado (`textAt`/`srsAt`). La forma de
los artefactos sale de un módulo puro compartido por la app y el MCP (`artifact-schema.js`), y
el CLI tiene `--remote` para agentes sin cliente MCP (pi en Hermes).

## 2026-10-19 — Sync de BookReader: primera prueba real, y el MCP lo lee (MON4)

El Worker `bookreader-sync` está desplegado **en prueba**: sin Polar, solo entran las licencias del
secret `TEST_LICENSES`, con topes de 1 GB/100 k/1 M para no pasar, junto a `share`, de lo gratis de R2
de la cuenta. La opción se ve en la app con `?sync-preview=1`. La primera migración real (31 libros
desde Drive, en un Android) sacó un fallo: una subida que se cortaba por la red dejaba ese libro
atrás y Drive se desconectaba igual, sin forma de reintentarlo. Ahora cada libro se reintenta, Drive
no se desconecta mientras quede algo por pasar y Ajustes ofrece «Pasar los libros que faltan». El
MCP (P28) tiene una tercera fuente, `bookreader`: con el enlace de emparejamiento en un fichero de
modo 600, lee y descifra en local el sync de BookReader con las mismas tools que Drive.

## 2026-10-19 — Sync de BookReader: el sync gestionado de la suscripción, cifrado (MON4, código)

Una tercera salida en Ajustes → Datos, junto a «Sin sync» y Google Drive: el sync de BookReader,
sin cuentas de Google ni nada que configurar. Va sobre un Worker propio (`workers/sync`, R2 + índice
en D1) que valida la licencia contra Polar en el servidor. Todo sale cifrado del navegador con una
clave aleatoria que el servidor no ve nunca: ni contenidos, ni títulos, ni ids de libro. Los demás
dispositivos se emparejan con un enlace (`#pair=`) o con la clave de recuperación. Las escrituras
condicionales son atómicas (un CAS en D1 sobre claves inmutables de R2), así que dos dispositivos que
escriben a la vez ya no se pisan: uno recibe 412 y reintenta fusionando. Guarda las últimas versiones
de cada libro para el historial. Con la suscripción caducada queda en solo lectura 30 días y después
se purga. Los ficheros de libro van por partes si pasan de 100 MB, y al tope de cuota la tarjeta del
libro dice por qué no se subió. «Pasar mi sync de Drive a BookReader», y al revés, en un paso. **No
está desplegado**: falta Polar real (MON2) y decidir la opción A/B de ADR-056, que queda en
`workers/sync/wrangler.jsonc` (por defecto, B: topes al 80 % de lo gratis y sin ficheros). Tests:
`npm run test:sync` (Worker) y `bookreader-sync*.spec.ts` y `sync-crypto.spec.ts` (contra el Worker
real en el proceso del test).

## 2026-10-19 — El repaso no te adelanta capítulos; preguntas en el plan y matriz al terminar (P43 F5)

El repaso de hoy deja de mezclar tarjetas de capítulos que no has leído. Al avanzar en un EPUB, los
capítulos que dejas atrás quedan anotados en la ficha del libro (viaja con el sync), y las tarjetas
nuevas de los demás esperan; al terminar la sesión se dice cuántas. Abrir un mazo a mano sigue
enseñándolo entero, y un libro terminado lo desbloquea todo. El plan por capítulos ofrece ahora las
preguntas con opciones, sacadas de la cifra de cada capítulo para que el total no cambie. Y al pasar
al capítulo siguiente, la libreta propone la matriz del que acabas de terminar, sin interrumpir la
lectura. Tests: `chapter-gate.spec.ts`, `chapter-matrix.spec.ts` y `card-plan-ui.spec.ts`.

## 2026-10-19 — Preguntas con opciones que explican su error (P43 F4)

Nuevo tipo de tarjeta en Flashcards: «Pregunta con opciones». Con un capítulo elegido, el agente
escribe 5 preguntas de aplicación con 3–4 opciones; cada opción lleva por qué es o no es la correcta,
y la correcta, la cita literal del capítulo (una pregunta cuya cita no está en el libro se
descarta). En el repaso se responde tocando una opción (o con 1–4): al girar se ven todas con su
porqué, se marca la tuya y la correcta, y la nota se sugiere. Las opciones cambian de orden en cada
repaso. A Anki viajan como tarjeta básica con las opciones en el frente. Además, el repaso deja de
cortar las tarjetas largas: empujan las notas y la pantalla se desplaza, también en escritorio, y
el nombre largo de un mazo ocupa dos líneas como mucho. Tests: `practice.spec.ts`.

## 2026-10-19 — La matriz funciona con el modelo real; motor del tipo «pregunta con distractores» (P43)

Probada por la app con el modelo real, la matriz salía vacía: el modelo gastaba todos los tokens
razonando. Ahora se pide sin razonamiento (al proveedor nan directo y por el gateway, que lo reenvía
solo a las rutas que lo admiten) y llega en ~9 s. Una respuesta fuera de las opciones de su columna
se repara en código. Batería de 20 capítulos con esta configuración: 95 % a la primera, 100 % con el
reintento. Además, el motor y el eval del tipo 5 (preguntas con distractores que enseñan, cada
opción con su porqué): 86 % de preguntas válidas a la primera (valla 85 %), todavía sin superficie.
Tests: `mcq.spec.ts` (nuevo), `widgets.spec.ts` y el del gateway.

## 2026-10-19 — La matriz para rellenar, desde el menú de flashcards (P43 F2–F3)

El primer widget de estudio llega a la app. En Flashcards, con un capítulo elegido, la sección
«Práctica · Matriz para rellenar» pide al agente una matriz de los conceptos del capítulo que se
confunden: filas de conceptos, columnas de atributos con opciones cerradas y una cita literal del
libro por celda. Solo se enseña si valida y todas sus citas están en el capítulo (un reintento con
los errores concretos). Se rellena, se marca lo que se duda, se comprueba y cada fallo explica el
porqué con la cita. Lo fallado o dudado entra al mazo como tarjetas básicas, que vuelven con la
repetición espaciada; la matriz no es una tarjeta y no entra en el repaso ni en Anki ([ADR-058](DECISIONS.md)).
El intento cuenta en Análisis como práctica. Generación medida antes en 20 capítulos de cuatro
libros: 85 % válida a la primera, 95 % con el reintento. Tests: `practice.spec.ts` (nuevo) y
`widgets.spec.ts`.

## 2026-10-18 — Análisis navegable: semana pasada, año, estanterías y la historia de cada libro (P45)

Análisis deja de mirar solo «los últimos N días». Los periodos son de calendario (día, semana de lunes
a domingo, mes, año y todo) y se recorren con flechas. Bajo la cifra, la comparación con el periodo
anterior, recortado al mismo tramo si el actual va a medias («−54 min que la semana pasada a estas
alturas»), y nunca contra un periodo sin datos. El año y «todo» pintan una columna por mes que lleva a
ese mes al tocarla, y cuentan libros empezados y terminados (fecha de terminado guardada desde hoy y
sincronizada). Un selector arriba filtra todo a una estantería o a un libro; un libro se abre en
«Todo» con su ritmo, sus semanas, cuándo se terminó o por dónde vas, y la curva de avance. Tocar fuera
del selector lo cierra. Tests: `analysis-periods.spec.ts` (nuevo) y los de Análisis con el reloj fijo.

## 2026-10-18 — Desplegar con la app abierta ya no deja botones muertos

Tras desplegar P44, Análisis no se abría en el móvil: la PWA seguía viva con los módulos del
arranque en memoria (`srs.js` viejo) y el `analysis.js` nuevo, cargado al pulsar, pedía exportaciones
que el viejo no tenía. La importación fallaba y el error solo iba a la consola. Ahora un fallo de
código desfasado (SyntaxError de enlazado o módulo que no carga) muestra el mismo «Hay una versión
nueva · Actualizar»: con `cargar()` (`ui/brand.js`) en las acciones del menú y una red global para
los `await import()` sin capturar. `code-desfasado.spec.ts` lo simula sirviendo un módulo incompatible.

## 2026-10-18 — Análisis del estudio: retención real, lo que te queda de cada libro y FSRS a tu medida (P44)

La pantalla de Análisis cuenta ahora también el estudio, con lo que ya guardaba el registro de
intentos (P42 F1). **Estudio:** tiempo de repaso con tope por tarjeta, repasos, racha, retención real
al estilo Anki (frente al 90 %, jóvenes/maduras, desde 30 repasos), practicado frente a solo girar y,
con 20 respuestas escritas juzgadas, la calibración entre tu nota y la del agente. **Por libro:**
«Recuerdas ~k de n tarjetas» (Σ retrievabilidad), tarjetas que cuestan con «Revisar» (abre el mazo
señalándolas), tope de 5 con «Ver todos» y filtro por libro al tocar la fila (P31 puntos 1 y 3). **Lo
que viene:** previsión de 7 días, carga media y «Pausar nuevas hoy» si no cabe en tu ritmo.
**Ajustado a tu memoria:** el repaso pasa de FSRS-5 a FSRS-6 (transiciones contrastadas con fsrs-rs en
`srs.spec.ts`) y, con 400 repasos de historias completas, el optimizador de fsrs-rs corre en el
dispositivo (WebAssembly en un worker) y enseña qué cambia antes de aplicarlo. La biblioteca enseña
«% recordado» con la misma cifra. El cierre de sesión pierde el calendario y la previsión (ahora en
Análisis, enlace «Ver tu progreso»); `study_log` guarda solo el contador del día. Una tarjeta nueva
con «bien» va a 2 días (FSRS-6) en vez de 3. Tests: `analysis-study.spec.ts` (nuevo) y los de SRS,
estudio, intentos y retención actualizados.

## 2026-10-18 — Biblioteca: una sola fila de verdad (racha y botones), vista en el Pixel real

Con el marcado real seguían dos cosas que la simulación no tenía: el chip de racha era un tercer
elemento de la rejilla y abría una fila solo para él (repitiendo el «· 1 día» de la tarjeta de
repaso), y con los iconos «Elegir» bajaba a otra línea y el repaso quedaba más alto que
«Continuar». Ahora el hueco de la racha se mueve a la línea de minutos de «Repaso de hoy»
(`paintStudyChip`; conserva su estado «en riesgo», T1) y la tarjeta ya no repite la racha; en
pantallas bajas fuera el anillo y los rótulos (repiten el título) y los botones van en una fila;
y las dos tarjetas miden lo mismo. `library-top-fit.spec.ts` mide además racha y botones con
iconos.

## 2026-10-18 — Biblioteca: «Continuar leyendo» y «Repaso de hoy» caben en el móvil en horizontal

Reportado en un Pixel en horizontal (~915×412): la biblioteca decidía su diseño solo por ancho y
entraba en el de escritorio (rail fijo de un tercio, «Continuar» y «Hoy» en dos columnas); la
tarjeta de continuar se quedaba con ~250 px y el título de escritorio —palabra por línea, cortado—
y era más alta que la pantalla. Ahora: (1) táctil y bajo (`max-height: 500px`) = móvil (tira de
estanterías; misma consulta en `isMobile()` de `library/view.js`); (2) container queries en las dos
tarjetas: se compactan según su ancho real, el título va a 2–3 líneas con «…» y nunca se parte;
(3) en pantallas bajas, una fila compacta y buscador + filtros en una sola fila: la primera portada
se ve sin desplazarse. De paso: en móvil el título «Libros» salía a `fs-3xl` porque una regla
posterior pisaba la del bloque móvil. Test: `tests/library-top-fit.spec.ts` (falla con lo anterior).

## 2026-10-18 — Los despliegues llegan al momento aunque Cloudflare cachee 4 h

En `bookreader.raiatech.com` la zona de Cloudflare aplica un «Browser Cache TTL» de 4 h a JS y
CSS (pisa las cabeceras: en `pages.dev` van con `max-age=0`). El service worker pedía el código
con `fetch(req)` y precacheaba con `cache.add(url)`, las dos vía caché HTTP: tras un despliegue
los dispositivos seguían hasta 4 h con el JS viejo —incluso tras subir CACHE_NAME, porque la
caché nueva se llenaba con lo viejo— mientras la etiqueta de versión (`build.json`, sin caché)
decía la nueva. Ahora network-first usa `cache: 'no-cache'` (revalida, 304 si no cambió) y el
precache `cache: 'reload'`.

## 2026-10-18 — Modo scroll: el lateral ya no desplaza

A petición del usuario: en scroll se avanza deslizando, y un toque en cualquier sitio del texto
solo muestra u oculta las barras (antes el lateral desplazaba una pantalla). `tapZone` devuelve
siempre 'center' en scroll; con una selección abierta, tocar la cierra, como en paginado. Las
flechas ←/→ del teclado siguen desplazando. En paginado los laterales no cambian.

## 2026-10-18 — Modo scroll: la causa real del salto de capítulo y de la selección perdida

Reproducido en emulación de tablet con un EPUB de estructura O'Reilly (`tests/oreilly-like.epub`,
`tests/scroll-tablet.spec.ts`; los cinco casos fallan con 10250d9 y pasan ahora). La cadena:
(1) en scroll, mostrar/ocultar las barras cambiaba el alto del lector (padding en `modern.css`),
y la barra de tareas de la tablet cambia el alto de la ventana: epub.js vacía y repinta la
sección. (2) El re-anclaje usaba `displayCfi`, cuya corrección de doble página llama a
`rendition.next()/prev()`: en scroll eso pasa de SECCIÓN → inicio del capítulo siguiente (y
`goTo` podía ir al anterior). (3) El pin del reflujo solo se liberaba con navegación explícita:
durante el scroll la posición se congelaba y el siguiente re-anclaje volvía atrás. (4) Re-anclar
con `display()` recortaba el desplazamiento con el contenido sin medir. (5) La selección se
quedaba en el documento repintado. Arreglos: barras overlay en scroll (el hueco va dentro del
documento), sin corrección en scroll, el scroll del usuario libera el pin, `anchorScrollTo`
espera a que el contenido se asiente y desplaza sin repintar, y la selección se reconstruye en el
documento nuevo desde su CFI (solo si es de la misma sección). Además `build.json` no se pide en
local (el aviso de versión nueva metía un 404 en consola y rompía dos tests).

## 2026-10-18 — Modo scroll: el panel de fin ya no se acciona con el lateral; el resaltado viaja con el texto

(1) El botón «Siguiente» del panel de fin de capítulo ocupaba todo el ancho: al llegar al final
pulsando el lateral para seguir, el dedo caía encima y pasaba de capítulo (reproducido en tablet:
`scroll-tap.spec.ts`, «pulsar el lateral sobre el panel»). Ahora mide el 60 % centrado, solo el
botón ignora los toques de navegación (el resto del panel deja que el lateral desplace) y un clic
pegado a un scroll (el toque que frena la inercia) se ignora. (2) La capa de selección era `fixed`
y se repintaba por frame: con el scroll inercial del compositor iba por detrás del texto. En
scroll de EPUB la capa vive ahora dentro del contenedor que hace scroll, en coordenadas de
contenido, y se mueve con el texto sin retraso (`ensureOverlay(host)`). PDF sigue con capa fija.

## 2026-10-18 — Modo scroll: la selección sobrevive al lateral y la app avisa de versión nueva

(1) Con una selección activa, tocar el lateral solo cerraba la selección; ahora en scroll el
lateral desplaza y la selección sigue (se puede subrayar más de lo que cabe en pantalla); el
resto de toques la cierran. (2) En una tablet la hoja (iframe) es más estrecha que el
contenedor y `tapZone` medía contra el contenedor: la zona derecha quedaba fuera de la hoja,
inalcanzable. Ahora mide contra la hoja en scroll. (3) La PWA queda viva en segundo plano y no
recarga el JS al volver, mientras la etiqueta del menú (que pedía `build.json` al abrirse)
decía la versión nueva: se podía estar probando código viejo. `vigilarBuild` fija el commit al
arrancar y avisa «Hay una versión nueva · Actualizar» al volver a primer plano si el servido
difiere; la etiqueta ya es la del código que corre.

## 2026-10-18 — Modo scroll: segunda vuelta tras probarlo en la tablet

Seguían los dos fallos. (1) El reflujo se ancla al destino del último SALTO (posición restaurada
al abrir, índice) mientras `jumpSeq === navSeq`, y desplazarse en scroll no movía `navSeq`:
abrir el agente devolvía al punto del salto, antes de lo que leías. Ahora un `wheel`,
`touchmove` o tecla de scroll en el lector avanza `navSeq`. (2) La capa de selección se
repintaba solo por eventos de scroll/resize; ahora comprueba cada frame, con selección activa,
que sigue sobre el texto (`seguir()` en `touch-select.js`), lo mueva lo que lo mueva. Test:
caso «tras un salto» de `scroll-resize.spec.ts`.

## 2026-10-18 — Modo scroll: posición y selección siguen al scroll

Dos fallos del mismo origen: en scroll el que se desplaza es el contenedor de epub.js, no el
iframe. (1) epub.js no emite `relocated` al desplazarse dentro del capítulo, así que la posición
guardada era el inicio del capítulo: abrir el panel del agente (cambia el ancho) devolvía al
principio y reabrir el libro perdía lo leído. `wireScrollTracking` pide `reportLocation()` al
parar el scroll. (2) La capa de selección táctil (fixed) solo escuchaba el scroll del iframe y
se quedaba clavada; ahora escucha también el del contenedor. Tests: `scroll-resize.spec.ts`,
`scroll-selection.spec.ts`.

## 2026-10-18 — Modo scroll: el capítulo solo cambia a propósito

Leyendo EPUB técnicos en scroll, un toque lateral saltaba de capítulo (epub.js solo desplaza
dentro de la sección en paginado) y se perdía el resto, con su código y diagramas. Ahora el toque
lateral y las flechas ←/→ **solo desplazan** una pantalla (90 %, con solape) y nunca cambian de
capítulo (`tapPrev`/`tapNext`). El capítulo cambia con los botones del pie (que en scroll dicen
«Capítulo anterior/siguiente») o con el **panel de fin de capítulo**, inyectado al final del
documento: «Fin de «X»» y botón «Siguiente: Y»; en el último capítulo, «Has terminado el libro»
y volver a la biblioteca. Va al final del body para no mover los índices de los CFI. Test:
`tests/scroll-tap.spec.ts`.

## 2026-10-16 — Posición en móvil con las barras a la vista

Reportado con «El pez en el agua» en un Pixel 7 y una tablet Samsung: abrir la barra de índice y
notas movía la página, y pulsar un subrayado llevaba a otra hoja. Causa: al mostrar las barras en
móvil el lector encoge el viewport con `transform: scale`, y epub.js mezclaba rectángulos
encogidos (contenedor y vistas) con los del iframe (sin encoger), así que se equivocaba de página.
Con las barras visibles, 0 de 4 saltos a un subrayado caían a la vista; con ellas ocultas, 4 de 4.
`epub-reader.js` ahora mide contenedor, vistas e iframe deshaciendo ese encogido
(`medirSinEscala`). Test: `tests/reader-scale-position.spec.ts`.

## 2026-10-16 — Widgets de estudio: carcasa común y «Rellena la matriz» (P43 F1)

Primera pieza de [P43](BACKLOG.md): siete tipos de widget que el agente rellena con un JSON para
cualquier libro y la app corrige sin juez. Sale de la investigación
[`docs/INVESTIGACION_WIDGETS.md`](docs/INVESTIGACION_WIDGETS.md) y de la [ADR-057](DECISIONS.md).

- **Carcasa común** ([`app/js/ai/widgets/core.js`](app/js/ai/widgets/core.js), pura): validación
  del spec, `verifyQuotes` (cada cita tiene que estar literal en el capítulo; se perdonan comillas,
  acentos, mayúsculas y las palabras partidas al final de línea del PDF), `specHash`, el registro de
  intento para el store `attempts` de P42 (`mode: 'widget'`) y las tarjetas de lo fallado.
- **Tipo «Rellena la matriz»** ([`matrix.js`](app/js/ai/widgets/matrix.js)): filas de conceptos que
  se confunden, columnas de atributos con opciones cerradas, hasta la mitad de las celdas dadas. El
  lector rellena todo antes de comprobar, puede marcar «Dudo» por celda, y ve cada fallo con el
  porqué y la cita; los fallos que dio por seguros van primero.
- Patrón vivo en `patterns.html` (con un ejemplo de DDIA) y tests en `tests/widgets.spec.ts`.
- **Sin superficie todavía**: el motor existe y está probado, pero ninguna pantalla lo abre. La
  generación por el agente (F2, con su contrato) y la superficie en la libreta (F3) vienen después.

## 2026-10-14 — La barra de selección, compacta y con tres enfoques nuevos (P38 F1+F2)

Inspirada en la de [Gloss](https://www.usegloss.io/). Antes eran 11 botones en dos filas; ahora es
**una fila** y lo demás está detrás de **⋯**, en un menú donde cada opción tiene dos líneas: lo que
haces y lo que vas a recibir.

- **Fila:** `Preguntar▏` · una o dos acciones del agente · ⋯ · subrayar · nota. Qué acciones del agente
  van en la fila depende de lo seleccionado: con una palabra suelta va primero «Qué significa»; con
  una fórmula, código o cifras, «Con números»; con prosa, Explícame y Por qué importa. Si no caben
  (móvil, etiquetas en inglés), vuelven al menú una a una (`fitRow`), y en la fila la etiqueta es
  la corta (`data-short`). Los botones se mueven entre la fila y el menú: cada uno existe una vez y
  conserva su id.
- **Tres enfoques nuevos** (`QUICK_ACTIONS` de `ai/panel.js`, con su modo de sistema): **Qué
  significa aquí** (la palabra como la usa este autor, no la de diccionario), **Dónde más lo trata**
  (3–5 pasajes citados con lo que añade cada uno, sin el propio ni el vecino) y **La objeción más
  fuerte** (una, concreta, si el libro responde y cuánto daña).
- **Subrayar es un toque** con el último color usado; el punto del icono dice cuál. En escritorio,
  pasar por encima del subrayador enseña una paleta con los cuatro colores (como en Gloss); en
  táctil, sin hover, los colores van en el menú ⋯. Elegir otro lo deja como el de un toque. En modo edición (al pulsar un
  subrayado hecho) los colores y Eliminar van en la fila y el agente pasa al menú.
- **Escribir con algo seleccionado es preguntar** (escritorio): la primera tecla abre el chat con el
  fragmento adjunto, y lo que se teclea mientras se abre el panel no se pierde. Escape cierra el
  menú y después la barra.
- **En táctil la barra va fija abajo**, a lo ancho, y el menú se abre hacia arriba con altura para
  caber entero. Si la selección baja hasta donde estaría la barra, flota sobre ella como en
  escritorio. El aviso de primera vez se retira al abrir ⋯, para no montarse encima del menú (el
  fallo de Gloss).
- **Copiar** lleva la referencia: «texto» — título, autor · capítulo (o página).
- Iconos nuevos: `highlighter`, `define`, `related`, `scale`. SW `v185`.
- «Con números» sigue en el menú aunque lo seleccionado no parezca una fórmula (el BACKLOG decía
  ocultarlo): el detector es una heurística y un falso negativo le quitaría la acción al lector
  técnico; el modo ya responde bien cuando no hay nada calculable.

## 2026-10-13 — La demo trae 100 días de BookReader Pro

- Activar la demo del agente (sola, desde Ajustes o con el enlace de traspaso) empieza una prueba de
  Pro de 100 días: flashcards con export a Anki, repaso espaciado, mapas mentales, plantillas
  avanzadas y perfiles. Una vez por navegador: una demo nueva no la renueva. Quien ya tenía la demo
  la recibe al abrir el agente. El aviso de «demo activada» la menciona con su fecha de fin, y
  Ajustes → Licencia dice los días que quedan o cuándo terminó. Vive aparte de la licencia
  (`pro_trial`): no es una key ni ocupa un hueco de activación. `License.isPro()` = licencia o prueba.
- La demo no respondía: el gateway seguía con la key de nan revocada tras la rotación del 12-oct
  (401 «Invalid API key»). Secreto `NAN_API_KEY` actualizado; no hacía falta desplegar.

## 2026-10-13 — Fuera el modo Artesano

- Se retira la casilla «Leo para aprender a escribir (modo Artesano)» de la Lectura inmersiva, y la
  plantilla Artesano del Texto deja de salir en Ajustes → Plantillas. La plantilla sigue definida
  en `templates.js`, oculta, para que las libretas creadas con ella se sigan abriendo con sus campos.

## 2026-10-13 — El mapa mental en vertical se lee de arriba abajo

- En «Vertical» (y en el móvil) el árbol era una columna alta con la raíz a media altura a su
  izquierda. La vista se abría desde arriba, así que la raíz quedaba fuera: las ramas colgaban
  de líneas que salían del borde, la columna iba pegada a la izquierda con medio lienzo vacío
  en escritorio. Ahora la raíz va arriba y las ramas cuelgan de un tronco vertical, cada una
  con su color. La vista se abre desde la raíz y centrada si cabe a lo ancho. El póster
  vertical (4:5) usa la misma disposición.
- El tema central se recortaba con un `slice(0, 44)` a media palabra y sin «…». Ahora pasa por
  `clampWords`, como las ramas y las ideas.

## 2026-10-13 — Las portadas de la biblioteca se ven enteras

- La rejilla metía cada portada en una caja 2:3 con `object-fit: cover`, y las que no son 2:3
  perdían los bordes (en O'Reilly, la marca y la banda de edición). Ahora el hueco sigue siendo
  2:3, para que la rejilla no baile, pero la portada va entera con su proporción y apoyada en la
  base, como en una estantería. Las más estrechas que 2:3 encogen de ancho. «Continuar leyendo»
  también la enseña entera.

## 2026-10-05 — El composer del chat vuelve a crecer al escribir

- Regresión del composer en cápsula (UI3): el `flex: 1` del textarea pisaba la altura
  inline que fija `fitInput()` y el campo se quedaba en una línea visible. Ahora crece
  hasta su tope (~6 líneas) y vuelve a una al enviar, como siempre fue la intención.
  Tests: [composer-grow.spec.ts](tests/composer-grow.spec.ts).

## 2026-10-05 — Tu biblioteca, para agentes: WebMCP (experimental) y el MCP local por título

- **WebMCP** (ADR-054): con un navegador que lo soporte y el interruptor de Ajustes → Aplicación
  activado, un agente del navegador puede pedir `list_books`, `get_highlights`, `get_notebook`,
  `search_book` y `export_markdown` (Markdown con frontmatter, subrayados y libreta, para Obsidian).
  Solo lectura, desde los datos del dispositivo, mientras la pestaña está abierta. Apagado por
  defecto. Tests: [webmcp.spec.ts](tests/webmcp.spec.ts) con un `modelContext` simulado.
- **MCP local:** `get_highlights` y `get_notes` aceptan `book` (título o parte) además de
  `bookId`: «los subrayados de Pedro Páramo» funciona sin pasar antes por `list_books`. SW `v181`.

## 2026-10-05 — Compartir un libro suelto

«Compartir libro…» en el menú ⋯ del libro y en «Más» del lector: el mismo diálogo y las mismas
opciones que una estantería (enlace cifrado o fichero, qué partes, tu nombre), con un solo libro.
Quien lo recibe lo tiene en su biblioteca **sin** una estantería «Título · de X» (el dossier lleva
`scope: 'book'`; una app anterior lo ignora y crea la estantería de siempre). Sus notas, en el
carril de siempre, se quitan desde el menú del libro («Quitar lo de X…»). El enlace va por
`/s/libro/`, con su tarjeta «Te han compartido un libro». En Ajustes → Datos sale como
«Libro: título», y el menú del libro ofrece retirar sus enlaces. SW `v180`.

## 2026-10-05 — Administrar tus enlaces compartidos

- **Ajustes → Datos → Enlaces compartidos:** todos tus enlaces vivos, de qué estantería son,
  cuándo caducan y **cuántas veces se han abierto**, con «Copiar» y «Retirar».
- **En todos tus dispositivos:** la lista viaja con el sync de Drive y se fusiona (unión por
  enlace; lo retirado en uno queda retirado en todos). Antes, solo el dispositivo que lo creó
  podía retirarlo.
- El servidor cuenta aperturas (solo el número) y solo se las da a quien tiene el token del
  enlace. Migración `0002_opens`. SW `v178`.

## 2026-10-04 — Enlaces que dan ganas de abrir

- **Vista previa propia.** El enlace es ahora `bookreader.raiatech.com/s/#d=…`: `/s/` es una
  página con su tarjeta («Te han compartido una estantería en BookReader», imagen 1200×630) que
  WhatsApp, Telegram o iMessage enseñan al pegarlo, y redirige al momento a la app con el
  fragmento intacto. Genérica a propósito: el servidor no sabe qué hay en la estantería. Sin
  analítica.
- **Retirar un enlace** desde el menú de la estantería («Retirar enlaces (n)…»): se borra del
  servidor al momento. Los enlaces creados se recuerdan en este dispositivo (con su token).
- **Portadas en el dossier:** lo importado llega con su portada, no con las iniciales.
- **Privacidad:** la analítica (Umami) ya no recibe el fragmento de la URL, donde van la clave
  de un enlace, el token de la demo y el libro abierto. SW `v177`.

## 2026-10-04 — Compartir una estantería por enlace (P24 F4)

«Compartir estantería» ofrece ahora, por defecto, un **enlace** que se abre con un toque en
cualquier móvil o navegador, sin guardar ni subir ningún fichero. El dossier se **cifra en el
navegador** (AES-GCM) y se sube cifrado a un Worker propio con R2 (`workers/share`); la clave va en
el fragmento del enlace (`/app/#d=<id>.<clave>`), que nunca llega al servidor. Caduca en 7 días.
Los libros van dentro si el paquete cabe en 100 MB; si no, enlace sin libros o fichero. Si no se
puede crear el enlace, se ofrece mandar el fichero sin empezar de nuevo. Al abrirlo, la clave se
borra de la URL y se entra en la misma revisión que al importar un fichero. Decisión: ADR-053.
**Nunca pagar R2:** el Worker lleva la cuenta en D1 y se niega al 80 % de lo gratis (8 GB, 800 k
escrituras y 8 M lecturas al mes); la app, ante el tope, ofrece el fichero. `npm run share:usage`
enseña el gasto. Tests: [share-link.spec.ts](tests/share-link.spec.ts), `npm run test:share`. SW `v174`.

## 2026-10-04 — El repaso del capítulo se ve

Con el agente cerrado, el repaso del capítulo (HQ&A) solo enseñaba el aviso «el agente te
pregunta…» —y antes de saber si habría pregunta—, mientras la pregunta se quedaba en el panel
cerrado. Ahora el aviso sale cuando la pregunta existe y la trae: «Repaso del capítulo», la
pregunta, **Responder** (abre el agente con el foco en el campo) y **Ahora no** (se queda en el
chat con el punto en ✦). La segmentación toma la etiqueta del índice en todos sus niveles. Test:
[chapter-recap.spec.ts](tests/chapter-recap.spec.ts). SW `v172`.

## 2026-10-04 — Índice de EPUB con el nav en una subcarpeta

Con «El Turrero Post» el índice no navegaba. El nav estaba en `text/nav.xhtml` y sus enlaces son
relativos a esa carpeta (`turra-1.xhtml`), como manda EPUB 3, pero epub.js no los resuelve: el
capítulo se llamaba `text/turra-1.xhtml` y el clic no encontraba nada. Ahora se resuelven al abrir
el libro (`normalizeNavHrefs`). Y el capítulo actual se busca en todos los niveles del índice, no
solo en el primero: en un índice agrupado (años, partes sin enlace) no se marcaba la entrada, no
salía en el pie y el agente no se enteraba del cambio de capítulo. Test con un EPUB mínimo de esa
forma: [toc-nav-subdir.spec.ts](tests/toc-nav-subdir.spec.ts). SW `v171`.

## 2026-10-04 — Infografía y mapa mental: lo que se comparte, sin botones muertos

- **Sin citas en lo que se comparte.** La infografía deja de poner «p. N» en cada idea (no se
  puede pulsar en una imagen y, con fuentes sin páginas, salía «p. 1» en todas). El mapa mental
  pinta el icono del libro solo en el mapa interactivo: ni en el póster, ni en el PNG, ni en el SVG.
- **«Vertical» se ve.** El formato del mapa repinta la vista a un solo lado, como el póster que
  se va a descargar; antes solo cambiaba la imagen y parecía que el botón no hacía nada.
- **El mapa aprovecha la pantalla:** el modal pasa de 900 px a hasta 1.400 px (96 % del ancho) y
  el lienzo se queda con todo el alto que deja el resto. SW `v170`.

## 2026-10-04 — Compartir diagramas

Cada diagrama (en el chat y en la libreta) lleva **«Copiar imagen»** —PNG al portapapeles en
escritorio, hoja de compartir del sistema en móvil— y **«Copiar Mermaid»** (el bloque, que Notion,
Obsidian o GitHub dibujan solos). La imagen sale **siempre en claro**, a doble resolución, con margen
y una firma discreta «BookReader · título del libro». Sin portapapeles de imágenes, se descarga.
Icono nuevo `image`. Tests en [diagram-notebook.spec.ts](tests/diagram-notebook.spec.ts). SW `v169`.

## 2026-10-04 — Diagramas a la libreta

«A la libreta» resumía la respuesta con la IA y un diagrama resumido se perdía. Ahora los bloques

````mermaid de la respuesta se guardan **íntegros** como nota aparte (con la pregunta como título y
sus citas), y el extractor tiene orden de no copiarlos. Cada diagrama del chat lleva además su
propio **«A la libreta»**. En la libreta se vuelve a dibujar, y al exportar a Markdown viaja como
bloque `mermaid` intacto (la resolución de citas ya no toca los bloques de código). Tests:
[diagram-notebook.spec.ts](tests/diagram-notebook.spec.ts). SW `v168`.

## 2026-10-04 — Ampliar el agente

Botón nuevo en la barra del agente (icono `panel-wide`, escritorio y tablet): el panel ocupa la
ventana menos una franja del libro y el chat, la Libreta y el Studio se centran a ~760 px. El libro
se **tapa, no se encoge** (no repagina ni pierde la posición). Se vuelve con el mismo botón, `Esc`,
un clic en la franja, `⌘/Ctrl+Shift+.` o **pulsando una cita**, que lleva al pasaje. No se recuerda:
al cerrar el agente o cambiar de libro vuelve al ancho del tirador. En móvil no cambia nada (la hoja
ya tiene altura completa). Recomendación del agente de UX/UI. Tests:
[ai-max.spec.ts](tests/ai-max.spec.ts). SW `v167`.

## 2026-10-04 — Título y autor editables

Los libros traen a menudo «Título: el subtítulo larguísimo» o «Apellido, Nombre». Ahora se cambian
desde el ⋯ del libro en la biblioteca («Editar título y autor») o tocando el libro en la cabecera
del índice, con atajos para **quitar el subtítulo**, **poner el autor en orden natural** y
**restaurar el original**. Lo que el usuario escribe se ve en toda la app (tarjeta, cabecera, panel,
agente, exportaciones, dossier) y viaja por el sync; el original se guarda aparte
(`origTitle`/`origAuthor`), la búsqueda encuentra el libro por los dos y **reabrir el fichero no
pisa el cambio**. En el sync, título y autor llevan **su propio sello** (`metaAt`): un dispositivo
que avanzó de página sin haber bajado el renombrado ya no lo pisa, y vaciar el autor a propósito no
lo rellena el otro. El reconocimiento del mismo libro con distinto hash sigue yendo por el título
del fichero, así renombrar no lo rompe. Tests: [book-meta.spec.ts](tests/book-meta.spec.ts),
[sync-book-meta.spec.ts](tests/sync-book-meta.spec.ts). SW `v166`.

## 2026-10-03 — Cabecera del lector: el botón del índice ya no se mueve

Ver [`docs/AUDITORIA_CABECERA_LECTOR.md`](docs/AUDITORIA_CABECERA_LECTOR.md). Al abrir el índice el
botón que lo abría saltaba 320 px a la derecha, el título se montaba sobre los iconos en móvil y
la marca salía dos veces.
- **Carriles fijos** (F1, F4): «‹ Biblioteca» y el botón del índice, arriba a la izquierda de la
  ventana; el ✦ del agente, arriba a la derecha. Al abrir cada panel, su botón queda en el mismo
  píxel y es su cierre (la ✕ sale en escritorio; en cajón, < 1024, se queda).
- **Cabecera en rejilla** (Q1): el título trunca con el sitio real y se oculta si no cabe.
- **«‹ Biblioteca»** en vez del logo como volver (Q2); el panel muestra **el libro** —portada,
  autor, % y tiempo restante— en vez de «BookReader» (Q3, F5).
- **«Aa»** (icono nuevo `type`) abre los ajustes de lectura en un popover (escritorio) o una hoja
  (móvil) sobre la página; dejan de ser una pestaña escondida del índice (F2).
- **Móvil** (F3): ‹ · título · Aa · ⋯; «Más» suma Índice y notas, Buscar, Marcar página y Pantalla
  completa, y tocar el capítulo del pie abre el índice.
- **Accesibilidad y atajos** (Q4, Q5): nombres que dicen si abren o cierran, `aria-expanded`;
  `[` índice y `]` agente, también desde el texto del EPUB. Una sola vía para abrir el panel
  (`ui/sidebar.js`).

Tests: [reader-header.spec.ts](tests/reader-header.spec.ts). SW `v163`.
## 2026-10-03 — Biblioteca en móvil: Ajustes a dos toques y una tira de estanterías que se entiende

Ver [`docs/AUDITORIA_MOVIL_BIBLIOTECA.md`](docs/AUDITORIA_MOVIL_BIBLIOTECA.md). En móvil el rail de
escritorio, puesto en horizontal, era una tira de 2.200 px con Ajustes generales al final (a cinco
pantallas de deslizar), sin marca de la estantería elegida y con el ⋯ dentro de cada chip.
- **Tira corta propia de móvil** (`.lib-strip`; el rail de escritorio no cambia): Libros · Sin
  estantería · las fijadas, la elegida y las últimas usadas (hasta 4) · «Estanterías ▾».
- **«Estanterías ▾»** abre una hoja con el árbol, secciones Estanterías/Automáticas (con su ✦),
  contadores, **casillas para cruzar** (y el Y/O al marcar dos), ⋯ por fila y «+ Nueva estantería».
- **La elegida, en tinta** y centrada en la tira; la tira conserva su desplazamiento entre
  repintados y el fundido sale solo del lado por el que hay más.
- **Cabecera** con el título, el ⋯ de la estantería elegida pegado a él y **«Más» (≡)**: Ajustes
  generales, Análisis, Mazos, Nueva estantería y Guía rápida, en una hoja inferior.
- El ⋯ sale del chip: opciones por el ⋯ del título o con **pulsación larga** sobre el chip. En
  móvil el menú cambia «Subir/Bajar» (que en horizontal eran izquierda/derecha) por **«Fijar en la
  tira»**.
- **Lector**: «Más» en la cabecera (Ajustes de lectura, Ajustes generales, Biblioteca) y «‹»
  delante del logo, que ahora se lee como volver.
- **44 px** de área táctil: chips, ⋯ de libro, buscador, desplegables, subir y la cabecera del lector.

Tests: [library-mobile.spec.ts](tests/library-mobile.spec.ts). SW `v157`.
## 2026-10-03 — Iconos de la biblioteca y el engranaje, más claros

«Libros» y «Sin estantería» usaban casi el mismo dibujo (un libro abierto) en gris sobre gris,
y el engranaje de 8 dientes se empastaba a 14-16 px. Ahora: `library` (lomos en un estante)
para la biblioteca, `inbox` (bandeja, «sin clasificar») para «Sin estantería» y un engranaje de
6 dientes anchos; los tres en tinta (legible antes que sutil). Comparados ampliados y a
tamaño real en claro y oscuro antes de elegir. SW `v161`.

## 2026-10-03 — Iconos: un significado por icono, escala de tamaños y sin emoji

Revisión del set (`js/ui/icons.js`) y de los emojis de la interfaz, dentro del DS1:
- **Un significado por icono.** `sparkles` era a la vez la IA, las estanterías inteligentes y
  la guía rápida; `share` también «descargar backup»; `upload` también «sincronizar con
  Drive»; `note` también la libreta; `chart` también «Con números»; `target` también
  «Ajustar»; el marcapáginas también «fijar en la tira». Iconos nuevos en la misma rejilla:
  `funnel`, `help`, `info` (se usaba y no existía: la nota del Resumen salía sin icono),
  `pin`, `cloud`, `notebook`, `function`, `users`, `flame`, `mindmap`, `arrow-down`.
  `upload`/`download` pasan a flecha sobre bandeja (eran el mismo dibujo que `share`).
- **Escala de tamaños** como tokens: `sm` 14 · `md` 16 · `lg` 20 · `xl` 24 · `display` 32 ·
  `hero` 56 (`--icon-*` en themes.css; había 12 tamaños), con el trazo bajando al crecer.
  281 llamadas migradas. `icon()` avisa si el nombre no existe.
- **Sin emoji en la interfaz:** 🔢💡🎯📷 fuera de las etiquetas; ⚠ y ✓ → iconos; 🔥 → `flame`
  (en la tarjeta para compartir se queda: es una imagen para redes); 🔔 fuera del prompt del
  repaso; ★ del índice → punto de acento; 🧑/🤖 del Markdown exportado → «Tú:»/«Agente:».
- **Galería** en `patterns.html § Iconos` con el significado de cada uno; reglas en
  DESIGN.md y AGENTS.md; `tests/icons.spec.ts` (nombres que existen, tamaños por paso, escala
  = tokens CSS, sin emoji).

SW `v160`.

## 2026-10-03 — nan: los modelos se eligen de una lista, no se escriben a mano

nan responde a `GET /v1/models` (13 modelos hoy) pero **sin cabeceras CORS**, ni en la
respuesta ni en el preflight: el navegador no puede leerla aunque el usuario tenga su key. Su
documentación (`/docs`, `/docs/models`, `/docs/api`) no ofrece otra vía pública.
- **Gateway** (`workers/gateway` · `GET /catalog/:provider`): pide `/models` con NUESTRA clave,
  clasifica cada modelo (`chat`, `embedding`, `rerank`, `stt`, `tts`, `image`) y lo sirve con
  CORS y una hora de caché en el edge. Público, sin cuota y sin la key del usuario (regla BYOK).
- **App**: la lista de nan sale de ahí (cacheada 6 h). Primero los modelos probados; los nuevos
  del catálogo, como «nuevo · sin probar» (nan lista modelos a los que una cuenta puede no
  tener acceso: `minimax-h3` devuelve 401 con nuestra key). En el selector de Ajustes y en el
  menú de modelo del chat. Sin gateway, «modelos verificados», como antes.
- **Lista probada al día** (respuesta, tools e imagen, 2026-10-03): `deepseek-v4-flash`,
  `qwen3.8-flash`, `glm5.3-flash`, `qwen3.6`, `gemma4` (no llamó a la herramienta) y
  `mimo-v2.6-flash` (contestó en chino a una pregunta en español). Modelo, lite y visión por
  defecto no cambian: eso pasa por las evals.

SW `v159`.

## 2026-10-03 — Mapa mental: dos remates de la revisión

- `clampWords` cuenta la «…» dentro del máximo: la etiqueta recortada medía un carácter más
  de lo que cabe en la píldora y `wrapLabel` podía ponerle una segunda «…». El comentario
  decía «sin "…"» y ya no era verdad.
- Un solo `ResizeObserver` por modal: cada `renderResult` (regenerar, abrir otro del
  historial) dejaba otro vivo; ahora se desconecta antes de crear el nuevo y al cerrar.

SW `v158`.

## 2026-10-03 — Diagramas en el chat

El agente dibuja: igual que una tabla es Markdown que la app pinta, un diagrama es un bloque
```mermaid que `js/ai/diagram.js` convierte en SVG (ADR-052). Antes el prompt prohibía los
diagramas ASCII sin dar alternativa y el agente se disculpaba («No puedo dibujarte un diagrama»).

- Tipos: `sequenceDiagram`, `flowchart TD`, `timeline`. Colores de los tokens del tema (se
  repintan al cambiarlo), compactos y encajados al ancho con un mínimo legible (~10 px); si no
  caben, la caja se desplaza como una tabla ancha.
- Las citas `[[aN]]` salen del diagrama y quedan como chips debajo.
- Mermaid 12.1 vendorizado y recortado (~1 MB, ~300 KB gzip) con `layout: 'dagre'`; se baja la
  primera vez que aparece un diagrama y queda precacheado.
- Seguro ante Mermaid hostil (sin HTML en etiquetas, SVG limpiado); sintaxis rota o tipo no
  permitido → se queda el código.
- Evals: una pregunta de diagrama en tres baterías y gates «pregunta de diagrama → diagrama
  dibujado» y «diagramas que se pintan ≥90%».

## 2026-10-03 — Mapa mental: legible en el móvil y PNG con texto

1. **El PNG salía sin texto** (vertical y horizontal; también la infografía). El SVG lleva
   Inter embebida y `img.decode()` resuelve antes de que la fuente cargue: se rasterizaba con
   el texto invisible. Nuevo `js/ui/svg-raster.js` (compartido) espera a que el pintado se
   estabilice, y las `@font-face` embebidas llevan `font-display: swap`.
2. **Móvil**: el lienzo tiene alto propio (antes el SVG se encajaba al ancho: 317×133 px e
   ideas a 5 px), el árbol va a un lado en pantallas estrechas y la vista inicial se acerca
   hasta que las ideas miden 12 px; «Ajustar» da el mapa entero. La hoja del modal ocupa casi
   toda la pantalla. En escritorio se mantiene la vista completa.
3. **Póster**: el mapa empieza donde acaba la cabecera (sin portada quedaba una banda vacía
   de 100–150 px); en vertical sale ~10 % más grande.
4. **Etiquetas recortadas** acaban en «…» y sin palabras colgando («Fiabilidad,
   escalabilidad y» → «Fiabilidad, escalabilidad…»).
5. **Plegar** funcionaba una sola vez: cada repintado añadía otro juego de escuchadores al
   lienzo, y el segundo clic plegaba y desplegaba a la vez (y la rueda hacía zoom doble).

## 2026-10-03 — DS1: sistema de diseño según *Design Systems* (A. Kholmatova)

Auditoría del sistema contra los capítulos del libro (principios, patrones funcionales y
perceptivos, lenguaje compartido, parámetros, biblioteca de patrones) y su plan, entero:

1. **Documentación al día.** [`DESIGN.md`](DESIGN.md) reescrito como referencia viva: 8
   principios (nuevos: «el verde es identidad, no acción», «solo tokens», «legible antes que
   sutil»), tabla de tokens, breakpoints, patrones, cascada y gobernanza. `AGENTS.md` dice a
   los agentes cómo usar tokens y patrones.
2. **Una sola fuente de tokens.** Landing EN/ES, /anki/ y /privacy/ cargan
   `app/css/themes.css` + `assets/landing/brand.css` (solo lo propio de marca). Fuera los
   cuatro bloques de tokens duplicados y el vocabulario paralelo `--ink/--bg/--line`: ahora
   `--text/--surface-*/--border` en todas partes. `--accent` significa lo mismo en app y
   landing; el verde de marca es `--brand` (+ `--on-brand`).
3. **Reglas ejecutables.** `tests/css-vars.spec.ts` falla con tamaños de letra, radios,
   z-index de pantalla y breakpoints fuera del sistema, con rojos/ámbares/verdes de feedback
   escritos a mano, y si crecen los hex sueltos de cada hoja (techo que solo baja).
4. **Patrones por función.** `.btn.btn--primary`, `.btn.btn--secondary` y `.segmented` >
   `.segmented-btn` sustituyen a las listas de 5 selectores de pantalla en `modern.css`. Las
   clases de contexto se quedan como ganchos de JS y tests.
5. **Feedback y capas.** `--danger/--on-danger/--warning/--success` (6 rojos → 1; ya había
   código que pedía `var(--danger, …)` sin que existiera). Escala `--z-*` de 13 capas con los
   valores de siempre: no cambia quién tapa a quién. `--fill-raised` sustituye las reglas
   `[data-theme="dark"]` de los controles segmentados.
6. **Escala tipográfica.** `--fs-xs` = 12px (el tamaño más usado y no tenía paso; el antiguo
   11px es `--fs-2xs`) y `--fs-3xl` = 30px. 265 `font-size` y 117 radios a mano → tokens;
   los fuera de escala van al paso más cercano (15 → 16, 12.5 → 13, 10 → 11…).
7. **Contraste AA.** `--text-soft/--text-faint` cumplen 4.5:1 en claro, oscuro y sepia; acento
   sepia `#146f3c`; la landing usa el acento de la app (`#1f9d54` daba 3.5:1).
8. **Biblioteca de patrones** [`app/patterns.html`](app/patterns.html), viva (mismas hojas,
   tokens leídos en el navegador, selector de tema) y fuera del deploy, con su contrato en
   `tests/patterns.spec.ts`.
9. **Cascada más simple.** `main-late.css` se funde al principio de `modern.css` (la capa de
   sistema); el hueco de `agent.css` pasa a estar justo antes de ella. Breakpoints 560/620 →
   600; el de 1001px se queda (va ligado a `epub-reader.js`).

## 2026-10-02 — Libretas: las cinco recomendaciones principales de la auditoría UX

Ver [`docs/AUDITORIA_LIBRETAS.md`](docs/AUDITORIA_LIBRETAS.md). Cinco tramos:

1. **Borradores a salvo y menú accesible** (Q9, Q10). Lo que escribes en «Te toca» o en un
   editor sobrevive a los repintados que llegan solos (extractor, HQ&A, cambio de capítulo),
   con el foco y el cursor; se olvida al guardar o cancelar. Menú ⋯ con flechas, Escape y
   foco de vuelta; 44 px táctiles.
2. **Legibilidad** (Q1–Q5). Notas de la IA en una línea; sin ubicación, el ⋯ va a la
   esquina. Una sola ubicación por nota («↗ pág. 12»), a un toque y también dentro de su
   capítulo. Las citas `[[aN]]` ya no desaparecen mientras se prepara el libro (chip apagado;
   `renderWithCitations(…, { pending })`). Respuesta HQ&A vacía como placeholder, no Markdown.
   Cabecera «2 notas · 1 por responder»; la cubierta y los créditos no son «Ahora».
3. **Estados vacíos honestos** (Q6–Q8). «Pedir al agente» rellena un campo de la IA desde el
   capítulo, con citas (antes prometía «lo apunta el agente»). HQ&A vacía enseña el gesto y
   propone 3 frases del capítulo. «Reintentar» si falla el guardado automático.
4. **Del fragmento a la libreta** (F1). «A la libreta» en la barra de selección (EPUB, PDF y
   táctil): el fragmento entra en el campo que eliges, con su pasaje (CFI o `page:N`). Con HQ&A
   se llama «Hazme la pregunta» y **sustituye al disparo automático**: ninguna selección crea
   notas sola. Arreglado de paso: editar una nota le quitaba su enlace al pasaje.
5. **El agente lee tu libreta** (F2). Un resumen de lo que TÚ has escrito (cognición; en HQ&A,
   pregunta + tu respuesta), primero el capítulo en curso, con tope de ~6.000 caracteres,
   entra en el prompt de sistema. Interruptor en Ajustes → Agente.

Arreglado de paso (salió con la suite bajo carga): si se abría el agente ANTES de que llegara
la conversación que ya existía para el libro, se enseñaba «elige un objetivo» y, al llegar la
conversación, ese onboarding se quedaba encima tapando la libreta y el chat. Ahora el
onboarding abierto por adelantarse se cierra solo al llegar la conversación.

DESIGN.md: el acento es esmeralda, no índigo. SW `v154`.

## 2026-10-02 — Perfil y modelo se eligen en el composer; botón al inicio de la respuesta

Cambiar de modelo o de perfil obligaba a salir de la conversación a Ajustes. Ahora, como en la
web de Hermes, el composer tiene texto arriba y un pie con **perfil ▾ · modelo ▾** a la izquierda
y ver · micro · enviar a la derecha ([`ai/composer-picks.js`](app/js/ai/composer-picks.js)).
- **Modelo**: los del proveedor configurado (más el elegido en avanzadas, si no está en la lista);
  la siguiente pregunta ya lo usa. En la demo, el menú lo dice y ofrece «Usar mi propia API key…».
- **Perfil**: los perfiles guardados y «Sin perfil». Sin perfil activo el botón es solo el icono
  (la etiqueta cortaba al modelo en un panel de 380 px). Crear o editar sigue en Ajustes: el menú
  lleva allí.
- **Ir al inicio de la última respuesta**: botón redondo abajo a la derecha del chat. Aparece
  cuando el principio de la última respuesta no se ve y lleva a él; la flecha apunta hacia donde
  está.

Sustituye al chip de perfil de la barra de conversación (que solo abría Ajustes). Tests:
[composer-picks.spec.ts](tests/composer-picks.spec.ts). SW `v149`.

## 2026-10-02 — Onboarding desde cero: el agente arranca con la demo, sin configurar nada

Sin API key, abrir el agente pide la demo sola ([`LLM.ensureKey`](app/js/ai/llm.js), ADR-051) y lo
dice una vez («Demo gratuita activada: 20 consultas…»). Las acciones del agente que antes
mandaban a Ajustes con «Introduce tu API key primero» intentan la demo primero; solo si no se
puede (esta red ya tuvo la suya hoy, sin conexión) van a Ajustes, con el motivo, y el fallo se
recuerda hasta mañana para no insistir al gateway. Primeros pasos baja a dos pasos (importar un
libro, darle un objetivo) con una nota: «No hace falta configurar nada…». Se pide al USAR el
agente, no al cargar: la demo es una por red y día. Tests: [demo-auto.spec.ts](tests/demo-auto.spec.ts). SW `v148`.

## 2026-10-02 — El tipo de fichero se reconoce por su contenido, no por el nombre

Reportado en el móvil: un dossier recibido por WhatsApp daba «Formato no soportado». WhatsApp
no conserva el nombre (`.zip`, `.bookreader.zip`, `DOC-…-WA0003` sin extensión) y `loadFile`
decidía por la extensión. [`file-kind.js`](app/js/file-kind.js) mira los primeros 64 bytes:
`%PDF-` → PDF; ZIP cuya primera entrada es `dossier.json` → dossier, `mimetype` → EPUB. La
extensión solo desempata cuando no hay firma. Vale también para libros renombrados. SW `v147`.

## 2026-10-02 — P24: lo compartido llega igual que se ve en el libro de quien lo manda

Reportado con un dossier real («Técnico/LLM»): en el receptor, los subrayados de *Knowledge Graphs
and LLMs in Action* salían como un punteado amarillo claro, casi invisible, y en los de un solo
rectángulo por párrafo era una raya suelta al borde del bloque. Los datos llegaban completos
(colores, páginas, rects); lo que no era igual era el pintado. Ahora lo ajeno se pinta como lo
propio —relleno de su color, mismo `.pdf-hl-group`; en EPUB un `underline` con el rect relleno, para
no pisar tu subrayado del mismo CFI— y en la barra lateral con la misma ficha teñida. De quién es lo
dicen la cabecera «De X» y el tooltip. Verificado importando el dossier real en un perfil limpio y
comparando con los mismos subrayados como propios: idénticos. SW `v146`.

## 2026-10-02 — P24: más puertas de entrada del dossier, y una de salida

- **Soltar ficheros en la biblioteca**: un EPUB, un PDF o un `.bookreader` arrastrado desde el
  escritorio, en cualquier punto (contorno punteado mientras se arrastra).
- **Compartir → BookReader** (Android): `share_target` en el manifest. El service worker recibe el
  POST, deja el fichero en la caché `bookreader-inbox` (que la limpieza de versiones no toca) y
  redirige a `./?inbox=1`; [`inbox.js`](app/js/inbox.js) lo recoge y lo pasa a `loadFile`.
- **Doble clic en el escritorio**: `file_handlers` + `launchQueue` con la PWA instalada (Chrome).
- **iOS**: el selector va sin `accept`, porque `.bookreader` no es un tipo que iOS conozca y lo dejaba
  en gris. Sin verificar en un iPhone.
- **Quitar un dossier**: «Quitar lo de Luis…» en el menú de la estantería a la que llegó. Los libros
  y los mazos ya adoptados se quedan.

Tests: [share-inbox.spec.ts](tests/share-inbox.spec.ts). SW `v145`.

## 2026-10-02 — P24 F2: importar un dossier y ver lo ajeno

Quien recibe un `.bookreader` lo abre con **Subir archivos**.
- **Revisión antes de aceptar** ([`share/import-ui.js`](app/js/share/import-ui.js)): de quién viene
  («según el fichero»), cuánto trae y qué pasa con cada libro — *ya lo tienes* / *nuevo · 3 MB* /
  *trae el fichero que te faltaba* / *sin fichero: consíguelo en arxiv.org/…* / *solo notas* — con
  casillas para quedarse con parte.
- **Al importar** ([`share/import.js`](app/js/share/import.js)): los libros entran en tu biblioteca
  (el mismo hash no se duplica; tu ficha no se toca) dentro de la estantería «<nombre> · <de>».
  Lo ajeno va a una base propia, `bookreader_shared` ([`share/store.js`](app/js/share/store.js)),
  fuera del sync y del backup. Reimportar el mismo dossier lo **sustituye**.
- **En el lector**: los subrayados ajenos se pintan con **trazo punteado** de su color (underline en
  EPUB, capa propia en PDF) y salen en la barra lateral bajo «De Luis», sin editar ni borrar. Un
  subrayado tuyo en el mismo pasaje convive con el ajeno.
- **En el Studio** ([`share/studio-shared.js`](app/js/share/studio-shared.js)): sección «De Luis» con
  sus artefactos (se abren con el mismo visor; las citas llevan al pasaje porque el libro es el
  mismo fichero), sus libretas en un visor de **solo lectura** (su plantilla no entra en las tuyas:
  inyectaría texto en tu prompt) y sus mazos con **Añadir a mis mazos** (calendario nuevo).

Tests: [share-dossier](tests/share-dossier.spec.ts) (dos lectores, dos contextos),
[share-reader](tests/share-reader.spec.ts), [share-studio](tests/share-studio.spec.ts). SW `v144`.

## 2026-10-02 — P24: los libros viajan dentro del dossier

El `.bookreader` pasa de JSON a **ZIP**: `dossier.json` + `files/<bookId>.pdf|epub`
([`share/container.js`](app/js/share/container.js)). Quien lo recibe tendrá libro y notas a la vez.
- Casilla «Los libros (PDF/EPUB) · <peso>», marcada por defecto; avisa de cuántos no pueden ir
  porque su fichero solo está en Drive (fichas fantasma).
- Libros sin recomprimir (STORE): un EPUB ya es un ZIP y un PDF ya va comprimido.
- `unpack()` ya existe para F2: solo lee las entradas que el sobre declara (la ruta se
  recalcula, no se cree) y **descarta un libro cuyo SHA-256 no sea su `bookId`**.

SW `v141`.

## 2026-10-02 — P24 F0+F1: compartir una estantería como dossier

Caso: una investigación sobre *knowledge graphs* (varios papers y libros con subrayados,
libretas y artefactos) que se quiere pasar a otra persona. Menú de la estantería →
**Compartir estantería…** → elegir qué incluir → un fichero `<estantería>.bookreader` por la
hoja del sistema (móvil) o en Descargas (escritorio).

- **Formato** ([`share/bundle.js`](app/js/share/bundle.js), puro): sobre
  `bookreader-bundle` v1, `kind: 'dossier'`, un libro por entrada atado por `bookId`. Viajan
  subrayados, libretas (con la plantilla propia incrustada si la usan), chat opcional,
  artefactos del Studio y mazos **sin** su estado de repaso. No viajan tombstones,
  uids ni el fichero del libro. `parse()`/`validate()` rechazan lo que no es un dossier
  (versión futura, `bookId` que no es un hash, enlaces que no son http(s), subrayados sin ancla).
- **Enlace de origen**: un PDF cuyo nombre trae un id de arXiv (`2003.02320v6.pdf`) sale con
  su `https://arxiv.org/abs/…`, para que el receptor baje el mismo fichero y el hash coincida.
- **Lectura** ([`share/export.js`](app/js/share/export.js)): miembros de la estantería por
  `Shelves.booksIn` (vale también para inteligentes); carga perezosa al pulsar. El nombre del
  remitente se recuerda (`share_author`).

Falta F2 (importar y el carril aparte). Tests: [share-dossier.spec.ts](tests/share-dossier.spec.ts). SW `v140`.

## 2026-09-30 — EPUB: la posición ya no retrocede en doble página ni se pisa por sync

Reportado con «El pez en el agua»: al volver al día siguiente el libro no abría donde se
dejó, y la ficha de un subrayado llevaba bien y luego retrocedía unas páginas.

- **Causa 1, doble página**: el inicio de una doble página cae en la costura entre columnas
  y epub.js, al volver a mostrarlo dentro de la sección ya maquetada, lo sitúa al final de la
  doble página ANTERIOR. Medido en ese libro a 1440 px: 24 de 25 inicios retrocedían (0 de 21
  en página simple). Como el inicio de página es lo que se guarda como posición y lo que usan
  el re-anclaje y el pin de re-paginado, cualquier reflujo —cerrar la barra lateral, que en
  doble página sí ocupa ancho; abrir o cerrar el agente; la fuente que llega tarde— dejaba al
  lector una doble página atrás. Arreglo: `displayCfi()` comprueba tras cada `display` que el
  CFI quede a la vista y corrige una página hacia donde esté.
- **Causa 2, ancla equivocada tras un salto**: tras saltar a un subrayado, marcador, cita o
  la posición restaurada, el re-paginado se anclaba al inicio de la página y no al destino.
  Ahora, mientras no se pase página, el pin es el destino del salto.
- **Causa 3, sync**: abrir un libro re-guardaba su posición restaurada con la hora actual,
  así que en el LWW del sync una posición vieja «ganaba» solo por haber abierto el libro en
  otro dispositivo. Una posición sin cambios ya no se re-sella.

Tests: [spread-position.spec.ts](tests/spread-position.spec.ts) (los de la barra lateral y el
sello fallan sin el arreglo).

## 2026-09-30 — NB2: plantillas que preguntan en su momento y una libreta que guía

Los campos que escribe el lector (juicio crítico, espejo, plan de acción…) solo existían si abría
la Libreta por su cuenta: casillas con «—», una frase en cursiva y un botón punteado cada una.
Nadie las rellenaba. Ahora cada campo dice **cuándo** se pregunta y la libreta enseña **una**
pregunta pendiente.

- **Plantillas** ([templates.js](app/js/ai/templates.js)): por campo, `when` (inicio / capítulo /
  final), `ask` (la pregunta), `hint` (la instrucción, como texto de ejemplo) y etiquetas cortas.
  `fromGoal` oculta lo que repetía el objetivo del onboarding («Problema», «Propósito», «Objetivo
  artesanal»). T3 pasa a «primero tú»: tesis propia y una frase por capítulo; la tesis del agente
  (`after`) se enseña cuando existe la tuya. La inmersiva pierde «Highlights sueltos» (ya viven en
  Subrayados; las notas antiguas se siguen viendo). T6 y HQ&A son `byChapter`.
- **«Te toca»** ([notebook.js](app/js/ai/notebook.js)): al terminar un capítulo (al entrar en el
  siguiente) la libreta pide la pregunta de ese capítulo sin interrumpir la lectura (punto de no
  leído); con el libro terminado, las del final. «Ahora no» la aparta para siempre.
- **Libreta compacta**: campo vacío = una línea; lo tuyo en tarjeta, lo de la IA en lista que se
  pliega a partir de 3; sin iconos fijos (menú ⋯: ir al pasaje, revisar con el agente, hacer
  tarjeta, editar, borrar); tocar el texto edita; cada nota guarda su capítulo (chip que lleva al
  pasaje) y las plantillas por capítulo se agrupan en capítulos plegables con el actual abierto.
- **HQ&A → mazo**: al responder, el par P/R entra en el mazo «De tus subrayados» (editar la
  respuesta actualiza la misma tarjeta, por `noteUid`). El editor de HQ&A ya solo pide la respuesta.
- **Entregable (T1)**: con plan de acción escrito, «Montarlo con mis notas» pide al agente el
  artefacto que el lector quería al empezar, a partir de sus notas.

Tests: [notebook.spec.ts](tests/notebook.spec.ts).

## 2026-09-30 — Flashcards: dominio del concepto vs dominio del ejemplo

Los libros técnicos ilustran con worked examples de otro dominio (*Knowledge Graphs and LLMs
in Action* usa genómica y transcriptoma): las tarjetas salen fieles al pasaje pero fuera de
objetivo — preguntan biología cuando el lector estudia grafos. Dos remedios que no tocan el
prompt de generación (contrato EV5 intacto):

- **El onboarding enseña el objetivo**: bajo el textarea del objetivo hay un consejo con un
  ejemplo de exclusión de dominio («…ignora los ejemplos biomédicos») — el prompt ya inyecta
  el objetivo del lector; faltaba enseñar a usarlo.
- **Post-filtro de dominio en la revisión**: botón «Agrupar por dominio» etiqueta cada tarjeta
  con su tema (UNA llamada barata al modelo lite, frentes + capítulos, salida JSON tolerante
  en [domain-tags.js](app/js/ai/domain-tags.js)) y pinta chips `Dominio (n)`: el × de un chip
  descarta todas las tarjetas de ese dominio de una vez, persistiendo tombstones vía
  `updateDeck` para que el borrado viaje por sync. Es acción explícita del lector — nunca
  corre tras generar, sin coste sorpresa.

## 2026-09-29 — Flashcards: varios tipos de texto a la vez y el plan de tarjetas por capítulo

Hasta hoy el generador de texto era **de un solo tipo por corrida**: el radio de P→R / Cloze no
era un capricho de UI — el pipeline genera **un tipo por pasada** (`cardsPrompt` lleva el tipo
fijo) y el mazo nacía con ese `cardType`. Quien quería P→R **y** cloze del mismo libro tenía que
correr dos generaciones y fusionar a mano.

- **Multi-selección de tipos de texto con dos pasadas**: basic y cloze pasan a ser checkboxes;
  por cada tipo elegido corre el map-reduce completo con **su propio cupo**, y el mazo queda
  `cardType: 'mixed'` (soportado desde las visuales). El total pedido es un **reparto entre los
  tipos** (10 tarjetas con dos tipos = 5 y 5, no 10 y 10) — ver [ADR-047](DECISIONS.md). El coste
  de la fase de texto se multiplica por los tipos elegidos y la UI lo dice.
- **Arbitraje de formato por concepto**: cada pasada lleva en su prompt la instrucción de generar
  SOLO los conceptos cuyo formato natural es el de esa pasada («si el concepto funciona mejor como
  hueco, omitilo aquí: lo cubre la pasada de Cloze») — ver [ADR-048](DECISIONS.md). El modelo no
  fuerza un formato sobre un concepto que no le sienta. Para que el arbitraje no produzca el mismo
  concepto en los dos formatos, la segunda pasada recibe los frentes de la primera como
  `prevFronts` (el mecanismo anti-duplicados que ya existía). Con un solo tipo el prompt **no
  lleva la cláusula** — es la regla que hace verificable el EV5 de abajo.

- **El plan de tarjetas por capítulo**: el reparto proporcional por tokens existía pero era
  invisible. Ahora el agente **propone** cuántas tarjetas merece cada capítulo (viendo títulos,
  tamaños y una muestra corta — estructura, no contenido profundo), pero **la validación es
  determinista y en código, no en el prompt** ([card-plan.js](app/js/ai/card-plan.js),
  [ADR-049](DECISIONS.md)): los nombres que no existen se descartan y se avisan, cada capítulo
  con contenido recibe al menos 1, nadie supera 3× su reparto proporcional (anti-concentración) y
  la suma se normaliza EXACTAMENTE al total pedido. Si la respuesta no valida tras un reintento,
  **fallback honesto al reparto proporcional** — nunca bloquea la generación. El plan llega
  **editable**: tabla capítulo → N + motivo del agente, total vivo y el coste real delante
  (capítulos × tipos = llamadas estimadas), y «Generar» corre **un trabajo por capítulo** que aterriza
  en un mazo por capítulo (mismo `mergeInto` por scope+tipo; si no hay mazo, lo crea con el título
  del capítulo), con progreso `i/n` y resumen `generated`/`requested` — un capítulo fallido no tira
  el resto. Tope de **12 capítulos con generación en una corrida** (libro grande = demasiadas
  llamadas pagas).

- **EV5, como hecho de primera clase**: la cláusula de arbitraje modifica `cardsPrompt`, un prompt
  medido, así que abrió con el contrato de [docs/EVALS.md § EV5](docs/EVALS.md) y el **baseline
  medido ANTES de la primera línea de código** (run `2026-09-29-12-18-deepseek-v4-flash`):
  p1-estudiante 4,8/4,8/4,6 con cobertura 6/9 y p4-noficcion 4,3/4,7/4,3 con 7/8 — 15 tarjetas,
  15 anclas válidas y 0 duplicados en ambas — con **2/17 presupuestos ya rotos antes de tocar
  nada** (preexistentes, fuera de alcance: la vara era no empeorarlos). Por regla, el prompt de
  un solo tipo queda **byte-idéntico**. Cierre (dos corridas, mismo generador, mismo juez):
  los checks deterministas **idénticos** entre baseline y después, las diferencias del juez
  dentro del ruido de una corrida y **17/17 presupuestos dentro**. Sin regresión medible — que
  es exactamente lo que se espera cuando el camino de un solo tipo queda intacto.
- **Hueco declarado**: la batería del eval conduce el modal con la selección por defecto (un solo
  tipo), así que **la cláusula de arbitraje y el camino multi-tipo NO quedan medidos**. Queda en
  [BACKLOG § P37](BACKLOG.md): un check determinista de que una corrida de dos tipos produce ambos
  formatos con huecos cloze válidos.

- **Cambio de modelo asociado**: `mimo-v2.5` se retiró porque la key disponible le responde **401**
  («does not have access to the requested model») — y era el modelo de visión por defecto del
  preset `nan`, o sea que **la explicación de figuras, la oclusión y la revisión de bocetos estaban
  rotas de fábrica**. Reemplazado por `deepseek-v4-flash` — verificado con entrada de imagen real —
  en el preset de [`llm.js`](app/js/ai/llm.js), la ayuda de Ajustes, el diccionario, las seeds de
  tests y el alias `bookreader-vision` del gateway
  ([workers/gateway](workers/gateway/src/index.js)). Y el **juez por defecto del eval tuvo que
  cambiar con medición detrás** ([evals/judge.mjs](evals/judge.mjs)): `mimo-v2.5` da 401;
  `deepseek-v4-flash` como juez es el propio generador (sesgo de auto-preferencia) y **no respeta
  el esquema** — omitió `utilidad` en las 12 tarjetas de p4 y devolvió `pertinidad_citas` (con
  typo) en p1, métricas `NaN` que la regla de EV5 cuenta como rotas y dejarían los gates en rojo
  permanente; **`glm5.3-flash`** completó el esquema en las dos baterías y es neutral frente al
  generador. Los números del baseline son comparables entre corridas con el MISMO juez;
  `EVAL_JUDGE` sigue permitiendo enchufar otro.

**26 tests nuevos**: 14 del planificador con `fetch` stubbeado
([tests/card-plan.spec.ts](tests/card-plan.spec.ts)), 6 de la UI del plan (tabla, total vivo,
fallback visible, mazo por capítulo — [tests/card-plan-ui.spec.ts](tests/card-plan-ui.spec.ts)) y
6 de multi-tipo en [tests/flashcards.spec.ts](tests/flashcards.spec.ts) (checkboxes, dos pasadas,
reparto del total, cláusula de arbitraje solo con dos tipos, anti-duplicados entre pasadas). Lo
pendiente, en [BACKLOG § P37](BACKLOG.md); las decisiones, en
[DECISIONS ADR-047..050](DECISIONS.md).

## 2026-09-29 — Gestor de mazos: las tarjetas vuelven a su libro (y todas se gestionan desde la biblioteca)

Reporte del usuario: *«borro un libro del dispositivo, lo vuelvo a descargar y las tarjetas no
salen en el menú para gestionarlas»*, más los «Mazos sin libro» que aparecían en el selector de
repaso. La causa raíz, verificada en código: **un mazo guarda el `bookId` con el que se creó y
nunca lo actualiza.** La biblioteca sí migra identidades — el id es el hash SHA-256 del fichero, y
los libros viejos conservan ids heredados (nombre de fichero o `epubjs:…`) que los alias canónicos
reconcilian — pero `reconcile()` remapeaba SOLO subrayados y marcadores: los mazos nunca entraban.
Y el enlace por alias tampoco podía salvarlos, porque `computeAliases()` excluye a propósito los
ids heredados (los legacy los trata `purgeOrphans`). Remate: `deleteBook()` solo pone tombstone
al libro y no toca sus mazos. Resultado: el mazo quedaba **huérfano** — sus vencidas contaban en
el total de «Repasar hoy» (por eso se las daba), pero ninguna fila del libro lo alcanzaba y el
modal de flashcards, que filtra por el libro abierto, no lo listaba.

Tres arreglos en cadena:

- **Reparación por título, que nunca adivina** ([`deck-repair.js`](app/js/ai/deck-repair.js)):
  independiente del id — funciona aunque el registro viejo ya no exista. Si el nombre del mazo,
  normalizado, coincide con el título de EXACTAMENTE UN libro de la biblioteca, el mazo se
  reasigna; con dos libros del mismo título la ambigüedad es una decisión del usuario, no del
  código: el mazo queda como huérfano para resolverlo a mano. Corre al arrancar, es idempotente y
  nunca lanza. La escritura la hace el nuevo `DB.remapDecks` ([`db.js`](app/js/ai/db.js)), que
  sella `updatedAt` y avisa al sync.
- **Los mazos entran en `reconcile()`** ([`aliases.js`](app/js/sync/aliases.js)): cuando el id de
  un libro migra al canónico, sus mazos lo siguen. El remapeo es idempotente (no-op sin mazos bajo
  el alias) y se lanza sin bloquear el reconcile, que sigue siendo síncrono para el engine.
- **Reparación manual en la pantalla nueva**: «asignar a…» un libro de la biblioteca o borrar el
  mazo, para los casos que la reparación automática no decide.

**La pantalla «Mazos»** ([`decks.js`](app/js/decks.js)): hermana de Análisis — misma concha,
mismo arranque perezoso desde el rail de la biblioteca — y el único sitio que puede ver TODOS los
mazos. Agrupados por libro (resolviendo la cadena de alias: un mazo nacido bajo un id alias cae en
el grupo de su libro), con los huérfanos en su propia sección «Mazos sin libro». El detalle de
cada mazo trae lo que el modal no daba: editar frente/dorso **en el sitio**, suspender/reactivar,
quitar tarjeta, borrar mazo y **crear tarjetas a mano** — solo texto, P→R y cloze — con sus
validaciones de verdad: frente vacío, cloze sin hueco `{{c1::…}}`, y duplicado detectado
normalizando tildes, mayúsculas y puntuación. Las mutaciones salen de los helpers PUROS de
[`deck-manager.js`](app/js/ai/deck-manager.js) (sin escrituras propias en IndexedDB: la pantalla
decide cuándo guardar con `DB.updateDeck`) y todo valor interpolado pasa por `escapeHtml` — los
nombres de mazos y libros los escribió un LLM o una persona.

**Fuera de alcance a propósito:** crear a mano tarjetas VISUALES (oclusión sobre figura) —
necesita el editor de recuadros; las visuales siguen naciendo del generador. Queda apuntado en
[BACKLOG § P36](BACKLOG.md) junto al resto de lo pendiente del área (importar mazos, mover
tarjetas entre mazos, duplicar mazo). El precache del SW cubre los tres módulos nuevos. **16
tests nuevos** en [`tests/deck-repair.spec.ts`](tests/deck-repair.spec.ts) (único → reparado,
ambiguo → intacto, correcto → intacto, idempotente),
[`tests/deck-manager.spec.ts`](tests/deck-manager.spec.ts) (agrupación, resumen, validación y
mutaciones puras) y [`tests/decks.spec.ts`](tests/decks.spec.ts) (la pantalla, Playwright).
Las decisiones, en [DECISIONS ADR-044..046](DECISIONS.md).

## 2026-09-28 — Tarjetas visuales: la figura del libro entra al repaso (ocluir, diagramar, dibujar)

El repaso era todo texto, y buena parte de un libro técnico se estudia por lo que se ve: la figura
1-12, el diagrama de flujo, el proceso que hay que reproducir de memoria. Tres tipos de tarjeta que
se suman a `basic`/`cloze`, cada uno con su respaldo pedagógico (ocluir componentes de una figura
real es estándar de industria —Anki 23.10 lo trae nativo—; el aprendizaje verbal + visual, Paivio y
Mayer; dibujar de memoria, Wammes y Fernandes):

- **Oclusión sobre la figura REAL del libro**: el agente localiza las etiquetas de la figura, elige
  las que portan información (máx. 3 por figura; regla de Mayer —si ninguna vale la pena, no hay
  tarjeta—) y la tarjeta tapa una con un «?»; al voltear se resalta y se explica con un hecho
  rastreable al texto del capítulo. La figura es el recorte real del libro, no una invención del
  modelo.
- **Diagramas SVG generados por código**: el modelo de texto decide si el concepto tiene estructura
  relacional (secuencia, flujo, comparación, jerarquía) y produce un SVG autocontenido con el nodo
  de respuesta en «?»; al voltear, el nodo aparece resaltado. El SVG se valida por código AL
  GENERARSE (parseo XML, `answerNodeId` presente, sin `<script>` ni `on*=`) y OTRA VEZ en cada
  render: si no valida, una regeneración y, si sigue fallando, descarte — nunca markup crudo.
- **Dibujo de memoria**: la pregunta pide dibujar el proceso con una rúbrica de al menos 3 pasos, un
  canvas recoge el boceto y al voltear el agente LO MIRA con el modelo de visión contra la rúbrica:
  pinta cada trazo detectado de un color, dice cuántos pasos reconoció y cuáles faltan. La revisión
  nunca rompe el estudio: si falla, queda la rúbrica.

**Dos modelos, cada uno en lo que es bueno.** El pipeline separa percepción de pedagogía: el modelo
de visión localiza las etiquetas de la figura (grounding) y el de texto decide qué ocluir, escribe
las preguntas, genera los diagramas y revisa los bocetos. No fue una elección estética: en el
experimento de grounding, el modelo de texto puso las cajas desplazadas; el de visión clavó
**52/52 etiquetas** verificadas por cross-check sobre 4 figuras de prueba (mq 6/6, metrics 12/12,
lbs 18/18, datastore 16/16, cero cajas fuera de límites). Del experimento salieron además las
guardas de código: presupuesto de salida ≥4000 tokens (el modelo de visión razona y con menos
trunca el JSON a mitad), detección de truncamiento con reintento, parseo tolerante y descarte de
cajas degeneradas o fuera de la imagen.

**Las figuras se sacan de la estructura del libro, no de OCR ni de selección manual.** En PDF se
detectan los objetos de imagen pintados en la operator list de pdf.js —el rectángulo exacto sale de
la transformación del CTM, validado contra el fixture `tests/test-figure.pdf` con el operator list
real de pdf.js—, se renderiza la página offscreen y se recorta con la misma semántica que la
captura de zona. En EPUB se recorren las referencias `<img>` de los capítulos dentro del zip. Las
figuras se extraen una vez por libro (tope 12), se guardan en el store de artefactos y se
reutilizan en cada generación.

**Todo el camino, cableado**: el modal de flashcards tiene menú de tipos (texto + «Solo tarjetas
visuales» con las tres familias, botón deshabilitado sin selección, mazo `mixed` al combinar), la
generación corre en segundo plano bajo `Jobs` con las figuras del libro resueltas una sola vez, el
estudio renderiza cada tipo (la cola ya no exige `front` de texto: una tarjeta visual es tarjeta) y
la revisión del boceto usa visión. Y el arreglo que el sync exigía: `sameCard` —la lista blanca del
merge LWW por tarjeta— ahora sella los campos visuales (`figureKey`, `bbox`, `svg`, `answerNodeId`,
`steps`); fuera de la whitelist, una copia vieja del otro dispositivo pisaba el bbox corregido o el
SVG regenerado. Y en el export a Anki, el límite se dice en la cara: las visuales viajan como
texto (pregunta + explicación) y el modal lo avisa — la figura no entra en el fichero.

Dos bugs latentes que solo la prueba end-to-end destapó: el modelo de figura no persistía
dimensiones, así que el grounding recibía ancho 0 y el validador descartaba TODAS las etiquetas —
cero tarjetas de oclusión en producción—; ahora la figura guarda `width`/`height` y la que no tenga
tamaño resoluble se saltea sin gastar visión. Y el de `sameCard`, arriba. Módulos:
[`figures.js`](app/js/ai/figures.js), [`figures-pdf.js`](app/js/ai/figures-pdf.js),
[`figures-epub.js`](app/js/ai/figures-epub.js), [`visual-figures.js`](app/js/ai/visual-figures.js),
[`visual-cards.js`](app/js/ai/visual-cards.js), [`visual-deck.js`](app/js/ai/visual-deck.js),
wiring en [`flashcards.js`](app/js/ai/flashcards.js) y [`study.js`](app/js/ai/study.js). **72
tests nuevos** (siete specs nuevos + ampliaciones a flashcards y sync-decks), y de paso el precache
del SW volvió a cubrir los módulos nuevos. Lo pendiente, en [BACKLOG § P35](BACKLOG.md); las
decisiones, en [DECISIONS ADR-039..043](DECISIONS.md).

## 2026-09-28 — Retención visible: la racha, el dominio y la calidad del día dejan de ser invisibles

La investigación de retención (informe del mismo día) fue clara: el algoritmo ya es lo mejor
que existe (FSRS-5); lo que faltaba es que el progreso se VEA — quien abandona nunca llega a la
pantalla final donde hoy viven las estadísticas. Cinco entregas, todas con tests:

- **Chip de racha persistente** con estado «en riesgo» (pulso suave) mientras el día corre sin
  ningún repaso: en el header de la sesión y en la biblioteca junto a la tarjeta «Hoy».
- **Barra de dominio por libro** en la ficha de la biblioteca, ponderada por estabilidad FSRS
  (`deckMastery`: madura = 1, aprendiendo = intervalo/21, nueva = 0; suspendidas cuentan): la
  visualización que un SRS genérico no puede dar — el lector sabe cuánto del LIBRO dominó.
- **Meta diaria elegible** con anillo de progreso en el header (5–200, por 5, por defecto 20):
  cuenta el repaso de TODO el día, y se ajusta al click sin ir a ajustes.
- **Celebración de hitos** (7/30/100/365) solo en la sesión que cruza el hito, con tarjeta
  editorial compartible de 1080×1080 (`buildStreakCard`, Web Share + descarga).
- **Heatmap por retención verdadera**: cada día lleva subrayado por aciertos a la primera
  (verde ≥85% / ámbar 70–85% / rojo <70%); el log pasa a `{n, ok}` con migración de los días
  legacy, y deshacer baja ambos.

Lo que no se podía arreglar sin el fichero, y cómo se arregla ahora: mientras el fichero no esté
en el dispositivo, la resolución no se puede inventar. Dos agujeros hacían que la portada
raquítica se quedara para siempre aunque el fichero llegara: abrir un libro solo recalculaba la
portada si **no tenía ninguna** (un thumb de 200px existente bloqueaba el backfill para siempre),
y descargar el fichero de una fantasma no tocaba la portada. Ahora abrir un libro con portada
menor que la miniatura actual la regenera desde el fichero ya cargado (EPUB y PDF), y esa portada
buena viaja en el próximo covers.json a los demás dispositivos. La adopción del thumb mejorado es
además por **ancho real** (decodificando), no por bytes: una v1 densa puede pesar lo mismo que
una v2 plana.

## 2026-09-28 — Hotfix ST2 #2: «Ver en el libro» moría en silencio con mazos llegados por sync

Reporte del usuario: el botón «Ver en el libro» no hacía nada con el mazo de Lituma. Causa: el
sync mueve **mazos** entre dispositivos pero NO el libro segmentado (`bookText`/`anchors`); una
tarjeta con `card.src` estudiada donde nunca se segmentó el libro no tenía ni ancla para saltar
ni pasaje que mostrar (la ausencia del bloque «Ver el pasaje del libro» en la captura lo
confirmaba), y `goToSource` retornaba en silencio.

- **Segmentación a demanda** (`study.js`): si el libro no está segmentado en este dispositivo,
  `ensureSegmented` lo genera en caliente —parsea el EPUB/PDF localmente, sin IA—, lo persiste
  (`saveSegmented`) y limpia las cachés de la sesión. Se deduplica por libro (`segInFlight`).
- **El pasaje se reintenta**: `showPassage` tras segmentar vuelve a resolver el texto.
- **Nunca silencioso**: con ancla → salto por deep-link como siempre; sin ancla exacta (p. ej.
  PDF escaneado) → abre el libro sin posición + aviso; fichero fantasma → aviso y la sesión
  sigue. El botón se deshabilita mientras segmenta.

Regresión: `tests/study-source.spec.ts` (segmenta y abre por deep-link; el pasaje aparece tras
voltear; fantasma avisa y no se aparta).

## 2026-09-28 — Hotfix ST2: la tarjeta no giraba y el nombre del mazo se derramaba

Dos defectos del rediseño de arriba, visibles en producción con mazos reales:

- **La tarjeta nunca giraba visualmente** (ningún navegador). El transform usaba
  `rotate(calc(var(--drag) / 30))` con `--drag` en px: px÷número es una **longitud**, y
  `rotate()` exige un ángulo. Declaración inválida → `transform` computado `none` siempre.
  Ahora `--drag` viaja sin unidad y el CSS lo convierte: `translateX(calc(var(--drag) * 1px))
  rotate(calc(var(--drag) / 30 * 1deg))` ([`study.js`](app/js/ai/study.js),
  [`modern.css`](app/css/modern.css)).
- **El nombre del mazo se salía de la tarjeta**: un título de fichero de 130+ caracteres en
  `nowrap` forzaba el min-content del track implícito del grid 3D y el deckname se pintaba
  fuera de la tarjeta de 620px. Ahora el track es `minmax(0, 1fr)` y la cara lleva
  `min-width: 0; overflow: hidden`, así el ellipsis del deckname trabaja de verdad.

Regresión: `tests/study-overflow.spec.ts` (Chromium + WebKit vía
`playwright.webkit.config.ts`), que siembra un mazo con el título del reporte y afirma que la
tarjeta cabe en el stage, el deckname no se derrama y el transform computado cambia al girar.

## 2026-09-28 — P19+ST2: «Estudiar» — FSRS-5 y la sesión de repaso, rediseñada

Dos piezas sobre el mismo hábito: el **algoritmo** que decide cuándo vuelve cada tarjeta y la
**sesión** donde eso se vive.

**P19 · FSRS-5 sustituye a SM-2** ([`ai/srs.js`](app/js/ai/srs.js)). El argumento de P10 («FSRS solo
rinde con historial largo») lo refutaba el benchmark: con parámetros por defecto y sin historial,
FSRS ya gana en el 99,5% de los usuarios con un 20-30% menos de repasos. Modelo DSR: cada tarjeta
ahorra su **estabilidad** (días hasta caer del 90% de recuerdo) y su **dificultad** (1-10); el
intervalo es la estabilidad (retención objetivo 0,9). Las tarjetas ya programadas **no se pierden**:
su primer repaso con FSRS parte de su intervalo SM-2 (lo que ya se sabía de ellas) y la dificultad,
del ease heredado. Los tests fijan PROPIEDADES (crece con aciertos, el fallo vuelve a hoy, los
botones nunca se contradicen), no decimales de pesos.

**ST2 · La sesión, una pantalla de concentración** ([`ai/study.js`](app/js/ai/study.js)). La tarjeta
es el objeto: **gira en 3D** sobre un montón que es el progreso, en el **color del libro** (portada
→ color dominante → paleta AA garantizada; nuevo [`ui/book-accent.js`](app/js/ui/book-accent.js)).
Y todo lo que el repaso pedía a gritos:

- **Dos botones por defecto** (Otra vez · Bien): elegir entre Difícil y Bien en cada tarjeta cansa,
  y FSRS funciona igual de bien con dos notas. Las cuatro siguen disponibles en Ajustes →
  Aplicación → Botones del repaso, y las teclas 1-4 valen siempre.
- **Recuerdo activo**: escribe tu respuesta antes de voltear y el agente la corrige (veredicto
  bien / a medias / aún no, con qué acertaste y qué falta) y sugiere la nota, resaltada. La
  decisión sigue siendo tuya.
- **Reescribir con el agente**: las tarjetas las escribe un LLM y la que fallas una y otra vez
  suele estar mal formulada. Desde el leech o el menú «⋯», el agente la reformula a partir de su
  pasaje y la propuesta abre en el editor para confirmarla.
- **El pasaje citado, plegado**: el respaldo del libro es un recorte de página que se abre con un
  toque; «Ver en el libro» queda como acción secundaria.
- **Deslizar en móvil** (izquierda = otra vez, derecha = bien, con umbral), progreso arriba y un
  cierre con datos: % a la primera, tiempo, racha, **heatmap de 5 semanas** y **previsión de los
  próximos 7 días**.

En la biblioteca, el chip suelto pasa a ser la tarjeta **«Repaso de hoy»**: anillo de progreso
hechas/(hechas+pendientes), minutos estimados, racha y las portadas de los libros que tocan.
Y lo subrayado ya no se queda fuera del ciclo: la barra de selección tiene **«Tarjeta»**, que
convierte el fragmento en cloze (el agente elige el término clave; sin red, se oculta la palabra
más larga) y lo manda al mazo «De tus subrayados». Extra silencioso: el icono de la PWA lleva el
número de tarjetas pendientes (`setAppBadge`), el recordatorio que no necesita notificaciones.

## 2026-09-28 — IG2: la infografía, de informe a pieza para redes

La v1 se leía como un informe: cuatro bandas negras con tarjetas idénticas, casi sin color, los
«diagramas» eran texto de 11 px y el póster (1080 × ~2100, alto variable) no encajaba en ningún
formato de redes: a ancho de feed el cuerpo quedaba en ~5 px. Se rehízo la puesta en escena
manteniendo la regla de oro (el modelo decide QUÉ, la plantilla DÓNDE):

- **Tres formatos, mismos componentes** (`infographic-render.js`): **carrusel 4:5** (1080×1350,
  una diapositiva por bloque: portada, tesis, ideas de tres en tres, un panel por diapositiva,
  «para recordar» y la cita; el tipo crece o encoge para llenar sin desbordar), **story 9:16**
  (1080×1920) y el **póster largo** para leer con zoom o imprimir. Selector en el resultado; el
  carrusel se descarga como **PDF** (el formato de carrusel de LinkedIn; `ui/pdf-images.js`, un
  PDF de JPEG escrito a mano, sin dependencias) y «Compartir» manda las imágenes.
- **Paleta del libro:** el acento (ya salía de la portada) tiñe ahora el papel, los números, los
  diagramas y la banda de la cita (`themeFor`). Cada libro tiene su póster.
- **Jerarquía editorial:** fuera las bandas negras; secciones con antetítulo y filete. Ideas con
  **número grande en serif**, sin icono, y con su **página** («p. 42», el mismo resolutor que los
  chips del chat). La **tesis**, en grande en el hero. Pie con **logo** y URL.
- **Diagramas de verdad:** línea de pasos con círculos (vertical en el carrusel), comparativa en
  tarjetas con la palabra en serif, y la escala «de menos a más» con **barras que crecen**.
- Prompt más corto (rótulos de ≤ 6 palabras, cuerpos de ≤ 20) y las filas, ordenadas.
- Arreglo de fondo: el texto se medía antes de que cargara la serif y desbordaba en el PNG;
  `ensureFonts()` carga las dos familias antes de medir. «Regenerar» ya no queda bajo la X.

El techo de proporción del póster largo sube de 2,4 a 2,9 (es el formato de leer/imprimir; para
redes están los de tamaño fijo). Tests nuevos: carrusel 4:5 sin desbordes y con marca, story
9:16, página en las ideas y PDF con una página por diapositiva.

## 2026-09-28 — UI1–UI4: la app, modernizada (auditoría completa)

La app no se veía anticuada por el layout sino por la inconsistencia: tres estilos de botón para
lo mismo, controles del navegador sin diseñar, el verde `#22c55e` en todo (así nada destacaba) y
jerga interna a la vista. Se hizo la auditoría entera en cuatro fases, en la línea Apple del mapa.

- **UI1 · Arreglos rápidos.** Las citas del chat dicen **«pág. 15»** (o el capítulo) en vez de
  `a0`: el PDF trae la página y el EPUB la calcula el lector desde el CFI. Fuera la jerga: las
  plantillas se llaman por su nombre («Pregunta y respuesta», «Juicio analítico»…) sin «T2 ·
  HQ&A», el campo de la libreta ya no sale en inglés, el proveedor se llama «nan.builders» y
  «Error al apuntar» pasa a «No se pudo guardar en la libreta» (y se traduce). El aviso de
  Studio **ya no tapa la pregunta del chat** (se cierra también al teclear) y es un tooltip en
  tinta. El ancho de columna se dice en palabras (Estrecha/Media/Ancha).
- **UI2 · Sistema.** Tokens nuevos en `themes.css`: letra del sistema en la interfaz (SF; Inter
  de reserva) y la serif solo en el libro; verde sobrio con contraste AA (`#178046`), verde de
  marca solo en el logo; grises y sombras de Apple. Nueva `css/modern.css`, la última hoja: un
  solo sistema de botones (principal en tinta, secundario en gris, texto en verde), controles
  segmentados de verdad (modo de lectura, **pase de página —que no tenía estilo—**, pestañas),
  desplegables con flecha propia, casillas de ajustes como interruptores, tamaño de letra como
  selector de dos «A». Selección en listas en gris, no en verde. De paso, `--text-muted` (sin
  definir) ya no deja un texto sin color.
- **UI3 · Agente.** Composer en **cápsula** con el micro y un botón de enviar redondo dentro, que
  crece con el texto. Pestañas con contraste. La línea «Listo para preguntar» ya no ocupa una
  fila. La burbuja del usuario, gris. **Studio en mosaico** (cada tipo, una baldosa).
- **UI4 · Lectura y biblioteca.** **Papel a sangre**: sin hoja con esquinas sobre un escritorio
  gris; cabecera y pie del color del papel, sin rayas, y **se desvanecen al leer** (solo
  opacidad: el EPUB no se repagina). Biblioteca con **«Continuar leyendo»** arriba (portada
  grande, progreso y botón), portadas más grandes, «Libros» con su icono en vez del logo. En
  móvil, la tira de estanterías avisa de que se desliza, el buscador va a todo el ancho y se
  quitó la sombra del panel cerrado que asomaba por el borde derecho.

Tests: chip de cita con página/capítulo; los del tamaño de letra siguen a sus nuevos nombres.

## 2026-09-27 — P34: compartir el mapa en horizontal o en vertical, con la portada

El PNG/SVG del mapa era un único póster del tamaño del mapa, con un pie de texto. Ahora se elige
el formato antes de descargar o compartir (se recuerda entre sesiones):

- **Horizontal 16:9** (1920×1080), para presentaciones, X o LinkedIn en escritorio: árbol a dos lados.
- **Vertical 4:5** (1080×1350), para el feed de Instagram y LinkedIn en el móvil: árbol a un solo
  lado, que en vertical ocupa mejor el alto.
- **Cabecera con la portada del libro** (la de la biblioteca, con su proporción real), título,
  autor y un antetítulo con el nº de ideas (y el capítulo, si el mapa es de uno). Pie con el
  **logo** y la marca a la izquierda y **`bookreader.raiatech.com`** a la derecha, en tinta y a
  22 px (en gris y pequeña pasaba desapercibida). El mapa se escala para caber, con tope.

`renderPoster` en `mindmap-render.js`; `layout` acepta `sides: 1|2`. Test del póster en los dos
formatos. De paso, los textos que aún decían «mapa radial» ya no lo dicen.

## 2026-09-27 — P33: el mapa mental, rediseñado con estilo Apple

La estrella radial dejaba casi todo el lienzo vacío (ramas pegadas al centro, hojas a 600–700 px
unidas por radios largos), cruzaba aristas cerca del centro y dejaba que el ángulo decidiera el
orden de lectura. Encajado en pantalla, el texto quedaba en ~11 px.

- **Árbol horizontal a dos lados** (`mindmap-render.js`): las primeras ramas, en su orden, a la
  derecha de arriba abajo y el resto a la izquierda; las ideas se apilan al lado de su rama. Cada
  subárbol reserva su alto, así que no hay solapes ni cruces por construcción, y el mapa de
  ejemplo pasa de 1895×1760 a 1500×626.
- **Estilo Apple**: lienzo blanco (en claro, sepia y export; en oscuro, las superficies de la
  app), centro y ramas como tarjetas blancas con borde fino y sombra suave, colores de sistema
  solo en líneas, puntos y aros, ideas como texto sobre su línea (sin caja) y la tipografía del
  sistema (SF en Apple, Inter en el resto; el export sigue llevando Inter embebida).
- **La cita a la vista**: cada idea con fuente lleva un indicador de libro que va directo al
  pasaje. **Plegar** también es directo: el círculo al final de cada rama pliega sin abrir el
  panel, y plegado muestra cuántas ideas esconde.
- Ningún texto va en color de rama (los de sistema no aguantan texto encima); un test lo vigila
  y sustituye al de AA de la paleta anterior. Test nuevo del reparto a dos lados.

## 2026-09-27 — P32: la landing en 3D, con un libro por público

La landing contaba bien la historia pero no se movía nada, y el bloque central («Now the page
answers back») no tenía imagen. Ahora un solo objeto, **el libro**, hace de hilo en toda la página:

- **Hero:** un libro en CSS 3D (sin Three.js, el texto sigue siendo texto) que se abre solo al
  cargar por la página difícil (primero iba atado al scroll, con un tramo fijo de 230vh: obligaba a
  bajar para verlo y frenaba el scroll; se descartó el mismo día); la de al lado es el agente, con la respuesta escribiéndose y su
  cita. Se inclina hacia el cursor.
- **Un libro por público**, con portada real: *Designing Data‑Intensive Applications* 2.ª ed.
  (ingeniería), *First Aid for the USMLE Step 1 2026* (medicina) y la guía *AWS Solutions
  Architect SAA‑C03* (certificaciones). Selector en el hero y enlace de campaña con
  `?para=medicina|medicine|certificaciones|…`, que sobrevive a la redirección a `/es/`.
  Cambiar de libro cambia todas las escenas.
- **Beat 2:** el párrafo se nubla palabra a palabra al bajar y deja iluminada la frase clave.
  **Beat 3:** página + agente que contesta. **Beat 4:** la cita tira un hilo hasta su frase, la
  página gira hacia ti y el subrayado se dibuja. **Beat 5:** mazo de tarjetas en abanico.
  **Privacidad:** vista explotada del dispositivo. **Cierre:** tu libro baja a la estantería.
- `prefers-reduced-motion` (o sin JS): cada escena se pinta en su estado final, quieta.
- Eventos de Umami en los CTA (`Open app`, con `where`) y en el selector (`Pick book`), para
  medir si el hero mueve los clics.

Código compartido en `assets/landing/` (`motion.css`, `motion.js`, portadas en WebP); los textos
de cada libro viven en cada página (`#books-data`), en su idioma. Tests:
`tests/landing-motion.spec.ts`.

**Pendiente:** permiso de las editoriales para las portadas (O'Reilly, McGraw Hill, Wiley). Los
pasajes de DDIA son del libro; los de First Aid y AWS están parafraseados y la página lo indica
(«Example passages»).

## 2026-09-23 — P28: un MCP local para que un agente externo lea tu biblioteca (F1–F2)

El MCP pedido en P28, sin tocar una línea de la app: **`mcp/`**, un servidor local por stdio que
lee lo que ya existe. Dos fuentes con la misma superficie de tools, y **cero escritura** (F3 queda
fuera hasta que haya uso).

- **F1 · el backup.** `--backup <json>`: `list_books`, `get_highlights`, `get_notes` y
  `search_highlights` (sin acentos ni mayúsculas, términos en AND, con snippet). La limitación va
  delante en el README: un backup es una **foto** y no lleva el registro de lectura, así que
  `reading_stats` ni se anuncia — una tool que siempre contesta «no hay datos» es peor que una que
  no existe. Los títulos solo existen si el libro pasó por el agente (`title: null` si no).
- **F2 · el layout de sync.** `manifest.json` + `settings.json` + `books/<id>.json` detrás de una
  **interfaz de proveedor** (Google Drive, carpeta con el layout, memoria en tests), y
  `reading_stats(range)` con ventanas (`today`/`Nd`/`all`), agrupación por día, semana ISO o mes, y
  escope por libro. Suma los dispositivos, como el resto de la app.
- **Lo que el MCP nunca devuelve**, en código con test: `ai_key`, `drive_refresh_token` y
  `device_id`. El último no es inocuo: el layout SÍ lo lleva en cada fila de `reading_days`
  (`key` = `<día>|<deviceId>`, P25 F3) y clonarlo hace que un equipo deje de contar. Los registros
  se proyectan a `{ day, updatedAt, books }` y `reading_stats` **no puede** desglosar por
  dispositivo (ADR-037).
- **Sin credenciales** (esta máquina no las tiene) el camino de Drive se prueba con un doble de
  `fetch` con la forma real de la API y con el layout en disco; el **OAuth interactivo no se
  implementó** porque el `redirect_uri` de la app no está registrado para localhost, y un
  `--connect` que falla en el paso 1 es peor que no tenerlo (ADR-038). El README dice qué falta
  para probarlo contra Drive de verdad.
- 80 tests con `node --test` (`npm run test:mcp`), incluido un cliente MCP real por stdio, un test
  de **paridad** entre las dos fuentes y uno que planta secretos para comprobar que no salen.

## 2026-09-22 — IA7 F3: la expansión de consulta vuelve a la vida (y se hace barata)

Al abrir la F3 de IA7 (caché por pregunta + gate agéntico), el baseline @live destapó que la
expansión HyDE estaba **rota en producción sin que nadie lo notara**: el modelo lite del gateway
(`qwen3.6`) se volvió un modelo reasoning que no emite `content` — ~16 s y solo `reasoning_content`
— así que TODAS las expansiones caían en `null` y el retrieval cross-lingüe (su caso estrella,
ES→EN) quedó sin puente léxico: 0/5. El fallback silencioso lo escondía.

- **Fix**: preset `nan` con `liteModel: 'deepseek-v4-flash'` (sondeo medido: ~3 s, JSON OK).
- **Resultado golden DDIA**: ES→EN 0/5 → **4/5**; invariante EN intacta; run entero de ~1,5 min a ~45 s.
- **Caché por pregunta**: misma pregunta → una sola llamada (LRU 40, en memoria, solo aciertos).
- **Gate agéntico sobre el union** (crudo ∪ expansión, no solo crudo): el turno cross-lingüe con
  expansión buena ya no paga la ronda agéntica; si la expansión falla, la red de seguridad sigue.
- Tests deterministas en `tests/query-gate.spec.ts` (caché, gate, fallback); runs en `evals/runs/`.

---

## 2026-09-22 — La clave de licencia, visible y copiable

Mismo tratamiento que la API key del agente: en Ajustes → Licencia, la clave activa va en un
input de tipo password (no en el texto enmascarado `BKRD-…XXXX`) con ojo para revelar y Copiar
siempre disponible. Su clave llega por email y hay que poder rescatarla entera para llevarla a
otro navegador o recuperarla tras limpiar datos. El binder ojo+Copiar (`wireKeyAndCopy`) se
generaliza a cualquier fila con `data-eye`, y `wireLicense` lo invoca — antes solo lo llegaba a
recibir la sección Agente. La máscara desaparece: era la fuente del problema, no la solución
(se enmascaraba lo que el usuario necesitaba copiar).

---

## 2026-09-22 — La API key, visible y copiable en sus Ajustes

El campo **API key** de Ajustes → Agente (las dos vistas) era un `input[type=password]` a secas:
quien pega una key —la suya o un token de demo que le han pasado— no puede verificar que la copió
entera ni recuperarla para llevarla a otro dispositivo. Ahora la fila lleva un **ojo** que revela/
oculta y un botón **Copiar** que funciona revelada o no.

De paso, el binding de «Copiar» salió de `wireDemoTransfer`, donde estaba atrapado: si no había
demo que traspasar, no había copiado en ninguna fila.

---

## 2026-09-22 — Las portadas dejan de verse pixeladas en la estantería

Las tarjetas de la estantería se veían pixeladas en pantallas retina. La causa estaba en la
miniatura que viaja en `covers.json`: **200 px de ancho, JPEG 0.72** — pensada para una rejilla de
móvil (~160 px), inservible cuando la tarjeta pasa de 200 px CSS y el DPR la duplica. Encima, en
los dispositivos donde el libro es ficha fantasma esa miniatura había **pisado el campo `cover`**,
así que no quedaba resolución original de donde rascar.

Tres cambios:

- La miniatura pasa a **480 px / 0.80** (~40-60 KB por libro; la original a veces son 400 KB —
  covers.json sigue siendo un fichero pequeño). La caché `coverThumb` se versiona (`v2|`) para que
  los thumbs de la era 200px se regeneren una vez en los dispositivos que aún tienen la portada
  original, y no vuelvan a re-encodear en cada ciclo.
- `applyCovers` ya no solo rellena portadas ausentes: un dispositivo fantasma que tenga el thumb
  de la generación vieja **adopta el mejorado** del otro dispositivo (comparación por tamaño: v1
  son ~8 KB, v2 ~50 KB, la original nunca es más pequeña que su miniatura).
- La portada de los PDF se renderiza a 800 px y no a 400 (mismo motivo).

Lo que no se puede arreglar sin el fichero: un fantasma de la v1 que nunca sincronice con un
servidor del thumb mejorado se queda a 200px hasta abrir el libro (la portada se recalcula al
abrir, desde el fichero de verdad).

---

## 2026-09-22 — La key de la demo se ve y se copia sin desplegar nada

El traspaso de la demo (F3.1) ya enseñaba la API key con su botón de copiar, pero a dos pliegues de
profundidad: abrir el panel de traspaso **y además** desplegar «O configurarlo a mano». Para quien
solo quiere ver la key y llevarla a otro dispositivo, un pliegue de más era el mismo que no
encontrarla.

Ahora los tres campos —Base URL, API key, Modelo— salen directamente en el panel de traspaso, cada
uno con su Copiar. La advertencia no cambia: la key de la demo no sirve sola, solo funciona contra
esa Base URL (pegarla contra otro proveedor es el 401 de siempre), así que la fila nunca viaja sin
su texto al lado.

---

## 2026-09-22 — P30 · Descubrimiento: hints contextuales, Primeros pasos y guía rápida (F1–F5)

La app es deliberadamente minimalista y muchas features viven detrás de contextos: un usuario nuevo
que no seleccione texto ni abra el panel no sabe que existen. La landing ya muestra el inventario
(sección *what's in the box*, commit anterior); esto es la parte in-app.

**F1+F2 · Hints one-shot ([`js/ui/hints.js`](app/js/ui/hints.js)).** Máximo UN hint en pantalla,
ligado al momento natural en que la feature se vuelve relevante, marcado visto en localStorage al
descartarlo (no al mostrarse: una recarga no lo roba), auto-caducidad a los 20 s y cola si llega
otro mientras hay uno activo. Los tres primeros:

- **Primera selección de texto** → «puedes preguntar al agente, marcarlo, copiarlo o compartirlo»
  (dispara al abrir la barra de selección, [`highlights-ui.js`](app/js/highlights-ui.js)).
- **Primer libro cerrado pasado el 25%** → «Preparar para sin conexión» ([`app.js`](app/js/app.js),
  al volver a la estantería, consultando `getCurrentPct()` — ahora exportado de
  [`progress.js`](app/js/progress.js)).
- **Primera interrupción de HQ&A** (IA2) → explica de dónde viene el repaso, para que no parezca
  un bug ([`panel.js`](app/js/ai/panel.js)).

**F3 · «Primeros pasos» en la estantería** ([`view.js`](app/js/library/view.js)). Checklist de 3
hitos (importa un libro · configura tu clave · dale objetivo a tu primer libro) cuyos estados se
**derivan del estado real** — libros en Store, `ai_key` en storage, convos con objetivo en la IDB
del agente — sin contador propio que se desincronice. Cada paso pendiente es clicable (subir,
ajustes, abrir el libro más reciente) y la tarjeta ni se renderiza cuando los tres están.

**F4 · Guía rápida «¿qué puedes hacer aquí?»** ([`js/ui/feature-guide.js`](app/js/ui/feature-guide.js)).
Inventario en tres bloques por momento (*leyendo / con texto seleccionado / con el agente*),
abierto con **`?`** (fuera de inputs) o desde **Ajustes generales → Guía rápida**.

**F5 · Fuente compartida.** La taxonomía de la guía es la misma que la sección de la landing; la
regla (*una feature entra en ambas o en ninguna*) vive en la cabecera de
[`feature-guide.js`](app/js/ui/feature-guide.js) y en el CSS de ambas landings. Sin build, la
landing sigue siendo HTML estático: la sincronización es por convención, no por import.

**Medición local (suelo de la épica).** [`js/ui/usage-log.js`](app/js/ui/usage-log.js) registra en
localStorage (rotación de 400 entradas, nada sale del dispositivo) los eventos de descubrimiento:
hints mostrados/descartados, guía abierta, pasos completados. Para auditar localmente; telemetría
real sería otra decisión con su propio ADR.

SW: los tres módulos nuevos van al precache (v125) — lo vigila `sw-precache.spec.ts`. Tests E2E en
[`tests/p30-discovery.spec.ts`](tests/p30-discovery.spec.ts): one-shot del hint de selección tras
recargar, guía con `?`, y Primeros pasos derivándose del estado real y desapareciendo al completar.

---

## 2026-09-21 — El sync se puede diagnosticar (badge con motivo + volcado en Ajustes)

"Abro la app en la tablet, pasan minutos y no sincroniza lo del PC" — y no había forma de saber
por qué desde el propio dispositivo: el sync era *invisible* a propósito (solo asomaba el token
revocado) y el motor no guardaba ninguna traza de lo que hacía. Un ciclo que falla por timeout,
por rate limit de Drive o porque el navegador purgó el refresh token se moría en silencio, y el
intervalo lo reintentaba cada 90 s para fallar igual, para siempre.

Ahora cada ciclo deja huella en `sync_state` ([`engine.js`](app/js/sync/engine.js)): último sync
correcto, último error, fallos consecutivos y un historial de los últimos 12 ciclos (qué subió,
qué bajó, cuánto tardó). Lo pinta **Ajustes → Datos · Sincronización automática**, con un botón
**Copiar diagnóstico** que vuelca el informe completo (estado, conexión, storage, historial) al
portapapeles — es lo que permite diagnosticar la tablet desde la tablet.

Y ahora el badge asoma lo que antes callaba: un error que **insiste** (3 ciclos seguidos fallando;
uno suelto sigue siendo ruido que no merece interrumpir) y la **desconexión no intencionada** (hay
historial de sync pero el refresh token ya no está). Los tres estados del badge llevan a
Ajustes → Datos. Desconectar a propósito no lo dispara: lo marca `setIntentionalOff()`.

El ciclo también reporta `pulled` (ficheros remotos aplicados), la métrica que responde "¿el sync
de hoy trajo algo del otro dispositivo?". Cubierto por [`tests/sync-diagnostics.spec.ts`](tests/sync-diagnostics.spec.ts).
Queda pendiente la mitad estructural: cachear el `fileId` del listado para eliminar el `findByName`
por lectura/escritura (el sospechoso principal de los 403 por rate limit) — ver [BACKLOG § P7](BACKLOG.md).

## 2026-09-20 — Infografía: el libro, resumido en un póster (P29)

El agente ya puede componer una **infografía del libro**: un póster vertical de 1080 px con la tesis,
las ideas clave numeradas, la cadena del argumento, los bloques que se comparan, un cierre y una
cita. Sale con la **portada real** y un color de acento elegido del libro, y se descarga en PNG o SVG.
Entra por el **Studio** (como el resumen y el mapa) y es una feature de **BookReader Pro**.

No es una imagen generada: el modelo solo decide **qué dice cada bloque** (un JSON con anclas a los
pasajes) y una plantilla fija decide **dónde va** ([`infographic-render.js`](app/js/ai/infographic-render.js),
geometría pura y determinista). El JSON se **valida y se recorta** antes de pintar —máx. 8 ideas, 3
paneles, longitudes por bloque—, que es lo que impide que el póster se convierta en un muro. El
barrido es de **libro entero** (mismo troceado y techo de llamadas que el mapa mental) y corre en
segundo plano: se puede cerrar la ventana y seguir leyendo.

La decisión de medio la fijó la medición del prototipo: **el póster no es un activo de feed** (a
380 px el cuerpo cae a ~4 px y no se lee). Es un resumen para leer con zoom o imprimir, y así se
dice en la propia UI. El prototipo queda en [`app/infographic-proto.html`](app/infographic-proto.html)
(local, excluido del deploy).

Queda pendiente el **baseline y la valla de calidad** en [`evals/budgets.mjs`](evals/budgets.mjs)
(esquema, anclas y densidad), que necesita un run @live — ver [BACKLOG § P29](BACKLOG.md).

## 2026-09-20 — El análisis deja de castigar la lectura densa

Leyendo un PDF técnico de O'Reilly, el análisis contaba bastante menos de lo leído de verdad. No era
un fallo de la cifra, sino de su umbral: el contador descarta el tramo cuando pasan más de **2 minutos
sin una nueva señal de posición**, y ese corte era fijo. Una página de manual tiene cientos de
palabras y se tarda cinco minutos en leerla sin pasar nada entre medias, así que cada página densa
caía entera por «ausencia» aunque estuvieras leyendo. En una novela o en móvil no se nota —la página
se pasa en menos de dos minutos— pero en un técnico se lleva por delante casi todo el rato.

El techo de inactividad ahora crece con las palabras de la **unidad** que se está leyendo: su suelo
sigue siendo 2 min, pero llega hasta el tiempo que tardaría en leerse al ritmo humano más lento
(50 wpm) y se corta a los 10 min. Una localización de EPUB (~205 palabras) tolera ~4 min; una página
densa de 700, hasta ese techo. El control de ritmo (MIN_WPM) sigue siendo la valla de fondo, y con
un silencio mayor que el techo la página se sigue descartando.

Regresión en [`tests/reading-log.spec.ts`](tests/reading-log.spec.ts), con el caso «página densa sin
señales intermedias» medido por el camino real (`startBook`/`position`).

## 2026-09-20 — El lado derecho vuelve a estirarse (y el PDF lo sigue)

El tirador del panel del agente llevaba tiempo sin existir. El panel no trae su markup en el
index: lo monta `AiPanel.init()` con `innerHTML = TEMPLATE()`, y como ese init es perezoso
(import dinámico) corría **después** de que `initPanelResize()` hubiera añadido el tirador, y lo
barría. El de la sidebar, que no se re-monta, sobrevivía — por eso el que fallaba era el derecho.
Ahora el tirador se (re)crea cuando el panel termina de montarse, sin duplicarse.

El segundo fallo era del PDF, y se notaba al abrir el panel o al arrastrar el tirador: su `refit`
solo escuchaba el `resize` de la ventana, pero cambiar el margen del lector no emite ese evento,
así que la página se quedaba a la escala anterior y se salía del área de lectura. El PDF ya
tiene `resize()` propio (debounce corto para no re-rasterizar en cada frame) y tanto el tirador
como la apertura/cierre de barras lo llaman desde el mismo `reflowReader()` que ya usaba el EPUB.

Regresión en [`tests/panel-resize.spec.ts`](tests/panel-resize.spec.ts).

## 2026-09-20 — «Guárdalo en la libreta» guarda de verdad

Con HQ&A era imposible guardar desde el chat, y el agente lo fingía. La cadena: el único campo de
la plantilla es de cognición (`fill: 'user'`), el extractor solo escribía campos INFO, así que el
botón contestaba **«Nada que guardar»** sin mirar la respuesta; y el turno de chat va en streaming,
donde este proveedor no emite `tool_calls` fiables, así que no había herramienta de escritura en
ningún momento. Al pedirle «guárdalo en la libreta», el modelo no tenía forma de cumplir — y como
el system prompt no le decía que no podía, decía **«Hecho.»** y pintaba la tabla. Cero persistencia.

Tres piezas:

- **Campos andamio.** Cognición donde la IA crea la entrada con SU parte y deja la del usuario en
  blanco (`aiScaffold`). HQ&A es el caso: Highlight + Question sí, Answer siempre
  `_(escribe tu respuesta)_` — lo que ya hacía el subrayado (`generateHQA`), ahora también desde el
  chat. El efecto de generación queda intacto: la respuesta la escribes tú. Nuevas API en
  `templates.js` (`aiWritableFields`, `isAiWritable`); la cognición pura sigue vetada.
- **El pedido explícito manda sobre el ajuste.** «Guárdalo / apúntalo / a la libreta» lanza la
  extracción aunque la auto-extracción esté apagada. El extractor ve la pregunta del usuario, así
  que sabe que fue pedido, y con el andamio ya tiene dónde escribir.
- **Honestidad del prompt.** El system prompt explica el mecanismo real: la libreta se escribe
  FUERA del turno, por el extractor; si te piden guardar, reescribe la entrada completa en tu
  respuesta (el extractor solo ve la respuesta final) y nunca digas «ya lo guardé».

El marcador de la Answer en blanco pasó a constante compartida por el subrayado y el extractor,
para que ambas rutas dejen la entrada con la misma forma.

## 2026-09-16 — El libro también sale

Un fichero entraba en BookReader y no volvía a salir. Importas un EPUB, borras el original del
disco, y meses después quieres pasárselo a alguien: el binario sigue ahí —en IndexedDB, entero—
pero no había ninguna manera de recuperarlo. «Descargar a este dispositivo» suena a eso y no lo
es: trae el fichero de Drive a IndexedDB, no te da un archivo. Y la copia de Drive tampoco servía
de escape, porque vive en el **appDataFolder**, que no se ve en drive.google.com ni se puede
compartir. Tres sitios donde está el libro y ninguna puerta.

Ahora el menú del libro saca el fichero cuando el binario está en este dispositivo: Web Share
donde lo haya —que en el móvil es el camino real para mandárselo a alguien— y descarga en el
resto. Sale con el nombre con el que entró.

La entrada dice lo que va a pasar al pulsarla: **Compartir archivo (4.2 MB)…** donde hay hoja del
sistema, **Exportar archivo (4.2 MB)…** donde el fichero acaba en Descargas. Y lo pregunta por
formato, no una vez y para todo, porque el soporte depende de la extensión: Android comparte PDF
y rechaza EPUB. El tamaño va en la etiqueta por la misma razón que en «Subir a Drive»: antes de
soltar 400 MB por una hoja de compartir conviene saber que son 400 MB.

Los bytes son los mismos, y eso importa más de lo que parece: el `bookId` es su SHA-256, así que
quien lo reciba e importe obtiene el mismo id, y el día que compartáis subrayados enganchan solos
sobre el mismo libro.

En una ficha fantasma la entrada no aparece. No hay nada que sacar de un dispositivo donde el
fichero no está, y lo que se ofrece en su lugar es traérselo primero.

## 2026-09-16 — La demo también ve

Quedaba un agujero de la misma familia que el del micrófono. «Explícame esta figura» exige un
modelo con visión configurado, y la demo lo dejaba vacío a propósito, con un comentario que decía
que el alias de texto ya enrutaba. No era cierto: son alias distintos, y el gateway tenía
`bookreader-vision` listo desde siempre. Así que la demo mandaba al usuario a Ajustes a escribir
un id de modelo — lo único que con un token de demo **no se puede hacer**, porque cualquier id que
no sea un alias nuestro es un 400.

Ahora el alias de visión viaja con el resto de la configuración, también en el enlace de traspaso,
igual que el de dictado.

De paso, dos cosas que aparecieron midiendo:

- El modelo de visión razona antes de responder, y con el techo de salida corto devuelve
  **respuesta vacía** en vez de error (`finish_reason: 'length'`, `content: ''`). El único
  llamador real ya pedía 2048 —holgado: sobre una página real gastó 402 y 849—, pero el defecto
  de `_chatVision` seguía en 1024, esperando al primer llamador que no lo pasara. Ahora coinciden.
- `caps` en la tabla de routing no lo leía nadie y además estaba desfasado: `deepseek-v4-flash`
  describe imágenes perfectamente pese a declarar `vision: false`. Se queda como está —el turno de
  visión debe ir a un sitio previsible— pero ahora dice lo que es: un papel declarado, no una
  medida. Y le da un uso: es de donde sale el alias que se le manda al cliente.

## 2026-09-15 — El micrófono de la demo también dicta

El dictado por proveedor lleva desde que existe apuntando a `/v1/audio/transcriptions`, pero el
gateway solo tenía cuatro rutas y esa no era una: quien usaba la demo recibía el 404 genérico y el
cliente se lo enseñaba como *«el proveedor no ofrece transcripción, o el modelo no existe»* —
culpando al modelo cuando el que faltaba era el endpoint.

Ahora el gateway lo enruta, con las mismas reglas que el chat: cuesta una llamada de cuota, pasa
por los disyuntores del día, se le reenvía una allowlist de campos y **un solo** fichero (varios
serían varias transcripciones cobradas como una), y si el proveedor se cae la llamada vuelve a la
cuota. El audio tiene techo propio, 20 MB: una transcripción cuesta lo mismo dure lo que dure, así
que el tamaño es el único freno real.

El alias es `bookreader-voice` y vive en un catálogo aparte del de chat. Tenía que ser aparte:
«Descubrir» lo habría ofrecido como modelo de respuesta, que es un 404 esperando su turno. Viaja
al cliente con el resto de la configuración —también en el enlace de traspaso—, porque un micro
que hereda el `whisper-1` del proveedor anterior falla treinta segundos después de hablar, que es
el peor momento para enterarse. Por lo mismo, cambiar de proveedor ahora lo limpia: vacío es el
dictado del navegador, que funciona siempre.

Y el `prompt` sigue siendo lo que justifica todo esto. Misma grabación, contra el gateway:

````

sin prompt: "Las matrices de bajo rago se multiplican en el KVKH."
con prompt: "Las matrices de bajo rango se multiplican en el KV cache."

```

## 2026-09-14 — Pasar página en una revista: de 376 ms a 13

Pasar página costaba exactamente lo que cuesta rasterizarla: **376 ms** en una revista de fotos, y
**817** en pliego porque son dos hojas. Ese tiempo no se puede bajar —es el decodificado de las
imágenes, lo mismo que manda en el scroll— pero sí se puede **pagar antes**: mientras lees una
página, el worker no está haciendo nada.

Así que al terminar de pintar se deja pintada la siguiente (y la anterior) en un wrapper suelto,
fuera del DOM, y pasar página pasa a ser **colgarlo**. La que se va no se tira: se guarda igual, así
que volver atrás también es instantáneo. El techo es el justo para no comerse la memoria de un móvil
—el siguiente y el anterior, cuatro hojas en pliego, que son de la mitad de ancho— y lo que se
desaloja deja su miniatura, que ya estaba.

Y las dos hojas de un pliego se piden **a la vez**: el decodificado del navegador es paralelo, así
que el pliego entero sale por 637 ms en vez de 954. Aparece además de una pieza, que es como se mira
un pliego; media hoja pintada y la otra en blanco se lee como un error.

Medido con `npm run perf` sobre `p4-revista.pdf`, a ritmo de lectura:

| | antes | ahora |
|---|---|---|
| pasar página (paginado) | 376 ms | **13-17 ms** |
| pasar pliego (doble página) | 817 ms | **54-70 ms** |

Quedan como valla: `pdf.turn.revista.p50 = 120` y `pdf.turn.pliego.p50 = 250`.

**Pasando páginas sin parar sigue costando lo mismo** (~400 ms por hoja), y no hay prefetch que lo
arregle: no se puede rasterizar más rápido de lo que se decodifica. La mejora es para quien lee, que
es para quien se hizo.

Un fallo encontrado por el camino, de los que solo salen con la máquina cargada: al guardar una
página que sale de pantalla, el wrapper solo se sacaba del DOM en uno de los tres caminos posibles.
En los otros dos se quedaba colgado y vacío — una tercera hoja en blanco junto al pliego, o dos
páginas apiladas en paginado. Ahora se saca siempre, lo primero.

De regalo, otro que estaba escondido: la miniatura de respaldo no se borraba al cambiar de página, y
como en paginado el wrapper se reutiliza, durante el render se veía la página ANTERIOR borrosa debajo
de la que estabas esperando.

---

## 2026-09-14 — Doble página también en PDF: una revista se lee abierta

El modo «Doble» existía solo para EPUB y en PDF estaba **ocultado a propósito**, con un argumento
escrito en `app.js`: la doble página es cosa de contenido reflowable, y un PDF ya trae su propia
maquetación. Es cierto para un libro y falso para una revista: una revista está maquetada para verse
abierta, y sus dobles páginas de foto —lo que ocupa las dos hojas— se parten por la mitad si se ven
de una en una. Se revierte esa decisión.

El emparejado es el de la revista física: **la portada va sola** y a partir de ahí par-impar (2-3,
4-5…), así el pliego que ves coincide con el que se imprimió. Emparejando 1-2 saldría todo corrido
una página y las dobles quedarían partidas igual, que es justo lo que se venía a evitar.

Cada hoja es un `.pdf-page` normal —su canvas, su capa de texto, sus subrayados—, así que todo lo que
ya sabía trabajar sobre una página sigue funcionando sin enterarse de que ahora hay dos: citas,
búsqueda, selección, zoom, recorte. Y `goTo(7)` dibuja el pliego 6-7 pero deja la página actual en la
**7**: los subrayados y las citas de la 7 apuntan a la 7, no a la hoja izquierda.

Detalles que se ven al usarlo: el pie dice el pliego entero («Pág. 2-3 / 60») porque con una sola
cifra el número saltaba de dos en dos y parecía que se perdía una página; retroceder va al pliego
anterior y no a la hoja de al lado, que ya la tienes delante; y por debajo de 700 px de ancho se
dibuja **una** hoja sin apagar el modo, de forma que girar el móvil a horizontal devuelve el pliego
sin tener que volver a elegirlo.

Lo que **no** cambia: el ajuste sigue siendo al ancho, así que un pliego más alto que la ventana se
sigue recorriendo hacia abajo, igual que una página suelta hoy. Un «ajustar al alto» es otra cosa y
no entra aquí.

---

## 2026-09-14 — El scroll de una revista deja de ser una sucesión de huecos en blanco

Hojear un PDF de fotos a toda página era ir viendo huecos grises: la página aparecía segundo y pico
después de parar el dedo. Lo primero fue medir de dónde sale ese tiempo, porque la solución
intuitiva —pintar rápido una versión cutre y luego la buena— **no funciona aquí**:

| | coste |
|---|---|
| pintar una página a 1338×1732 (fría) | 359 ms |
| pintar **la misma** página a 148×192 (fría) | **376 ms** |
| precalentarla con `getOperatorList()` y luego pintarla | 312 + 304 ms |
| pintar una página **ya pintada antes** | **6 ms** |

Lo que cuesta es el **decodificado de las imágenes**, no el tamaño al que se rasteriza. No hay
versión barata que enseñar mientras llega la cara. Solo se puede elegir bien el orden, y no tirar lo
que ya se pintó una vez.

**Cola con prioridad.** El observer pedía las páginas en el orden en que se cruzaban, y se pintaban
todas a la vez. Al parar tras hojear, la página que tenías delante se pintaba *detrás* de las que ya
habías pasado. Ahora hay una cola que sirve de una en una y **vuelve a decidir después de cada
página**: siempre la pendiente más cercana al centro del viewport, y lo que dejó de estar a la vista
sale de la cola sin pintarse. Medido en el arnés (`npm run perf`, fixture nueva `p4-revista.pdf`,
hojear doce pantallas y parar, dos corridas de cada):

| | p50 | p95 |
|---|---|---|
| antes | 761 · 1031 ms | 995 · 1361 ms |
| ahora | 325 · 317 ms | 545 · 532 ms |

Queda como valla: `pdf.scroll.stop.p95 = 800`.

**Miniatura de lo ya leído.** Al liberar una página que se va de la vista se le saca antes una
miniatura de 160 px (~1 ms, ~5 KB) y se deja de fondo. Volver sobre algo ya leído ya no enseña un
hueco: enseña la página borrosa hasta que el render la sustituye. El libro entero cabe en ~2 MB de
miniaturas.

Lo que **no** arregla: la primera pasada por páginas que nadie ha pintado todavía. De ahí no hay
miniatura que sacar y los 350 ms del decodificado hay que pagarlos. Hacerlos desaparecer pedía una
pasada de fondo que rasterizara el libro entero —45-60 s de worker por sesión en una revista de 133
páginas— y se decidió que no compensa.

---

## 2026-09-14 — Pasar página en una revista de 400 MB dejó de costar segundo y medio

La navegación iba a trompicones en un PDF enorme, y el culpable no estaba en el lector: estaba en
IndexedDB. Cada pase de página guarda el progreso, y guardar el progreso pasa por `patchBook`, que
no puede actualizar un campo suelto —IndexedDB no sabe— y reescribe el **registro entero, con el
binario dentro**. El fichero se copiaba dos veces por página.

Medido en este repo, con el mismo `patchBook` y el mismo registro, cambiando solo cómo se guarda el
binario:

| libro | `file` = ArrayBuffer | `file` = Blob |
|---|---|---|
| 10 MB | 77 ms | 1 ms |
| 100 MB | 403 ms | 1 ms |
| 200 MB | 810 ms | 1 ms |
| 407 MB | ~1,6 s (extrapolado) | 1 ms |

La diferencia es que un Blob IndexedDB lo **referencia**, y un ArrayBuffer lo copia. El coste con
Blob no es que sea pequeño: es que es **plano**, no depende del tamaño del libro. Así que el
binario se guarda como Blob al importar, y los libros que ya estaban guardados como ArrayBuffer se
migran la primera vez que se abren (`migrateFileToBlob`, después de la apertura y sin `await`: la
conversión copia el fichero una vez, que es justo lo que se deja de hacer en cada página).

De paso, tres copias que no defendían de nada: `hashBuffer(buffer.slice(0))` en las tres aperturas.
`crypto.subtle.digest` no detacha lo que le pasas, así que esa copia era un fichero entero de más en
memoria en el peor momento — abriendo un libro grande, con pdf.js haciendo la suya al lado.

---

## 2026-09-14 — Un libro de 400 MB ya no mata la pestaña del móvil al descargarlo

Una revista de 407 MB sincronizada desde el PC dejaba el móvil clavado con la barra a tope. No era
la red: era que el binario llegaba a existir **cuatro veces a la vez**. `net.js` guardaba los trozos
del stream en un array y luego los copiaba a un `Uint8Array` final —los 407 MB dos veces, 814 MB de
pico antes de devolver nada—, la verificación de integridad añadía una copia defensiva
(`buffer.slice(0)`) para dársela entera a `crypto.subtle.digest`, y el `put` de IndexedDB
serializaba otra. En un móvil, que corta por memoria mucho antes que un portátil, la pestaña moría a
mitad de camino.

Ahora la descarga **nunca materializa el fichero en el heap**. `fetchBinary` (antes
`fetchArrayBuffer`) cierra un Blob parcial cada 4 MB y devuelve un Blob: los bytes los guarda el
navegador fuera del heap de JS, y los vuelca a disco si crecen. El Blob se guarda tal cual en
IndexedDB —`hasFile()` ya contaba con las dos formas— y la apertura del libro ya sabía leer ambas.

La verificación tampoco pide el fichero entero. El id **es** el SHA-256 del contenido y comprobarlo
es lo que garantiza que los subrayados de los otros dispositivos enganchan, así que no se podía
quitar; lo que se ha quitado es la exigencia de tenerlo en RAM. Como la WebCrypto no sabe hacer
streaming, hay un SHA-256 incremental propio (`sync/sha256.js`) que lee el Blob a rebanadas de 4 MB
dentro de un Worker (`sync/hash-blob.js`). Medido sobre 300 MB: el camino viejo tardaba 980 ms con
115 ms de hilo principal bloqueado; el nuevo tarda 3,2 s **sin pasar de 17 ms** de bloqueo, y da el
mismo hash. Es más lento y da igual: nadie lo está mirando desde el hilo que pinta. Como sí se nota
en el reloj, la tarjeta lo dice —estado `verifying`, "Verificando…"— en vez de dejar una barra llena
que parece colgada.

De propina, dos cosas que se veían de cerca: el progreso se emitía **por trozo recibido** (miles de
repintados de la tarjeta en una descarga larga) y ahora va limitado a uno cada 200 ms, sin tirar
nunca un cambio de estado; y por encima de 150 MB la descarga **se pregunta antes**, como hace Play
Books, en vez de empezar y que el usuario se entere por la barra.

Lo que sigue igual: **abrir** el libro sí lo pasa a un `ArrayBuffer` (`record.file.arrayBuffer()` en
`app.js`), porque epub.js y pdf.js lo piden así. Para un PDF de cientos de MB eso sigue siendo un
mordisco de memoria; leerlo por rangos desde el Blob es otro trabajo, y no es este.

---

## 2026-09-12 — La hoja del agente a media altura ya no tapa: encoge el lector

El snap bajo existía desde el principio con un objetivo escrito en el CSS: *"que preguntar por una
figura no implique perder de vista la figura"*. No lo cumplía. La hoja era un **overlay**: ni
`epub-reader.js` ni `pdf-reader.js` sabían nada de `--ai-sheet-h`, así que el lector seguía midiendo
y paginando contra la ventana entera. Lo que cayera en la mitad inferior quedaba **detrás** de la
hoja y no había gesto que lo trajera — no es que estuviera lejos: es que el lector creía que ya
estaba a la vista. Justo el caso que motiva la feature: preguntas por la Figura 1 y la Figura 1 está
debajo del asistente.

Ahora el área de lectura **termina donde empieza la hoja** y re-pagina dentro. El estado vive en
`ai/sheet-height.js`, que ya era el dueño de las alturas y —a diferencia del panel— corre en el
arranque. Emite `bookreader:sheet-split` y quien re-pagina es `app.js`: meterle el lector a ese
módulo lo devolvería al arranque pesado del que se separó.

**Solo el snap bajo puede ser split.** Con el alto quedaría un 8% de pantalla para el texto, y
repaginar un EPUB para eso es caro y no sirve de nada. Hay además un suelo de 240 px de franja libre
que hace de guardarraíl del **teclado**: al abrirse, el hueco se queda sin sitio y el split se retira
solo en lugar de repaginar a un alto ridículo. Por eso la medida sale de `visualViewport` y no de
`innerHeight` — en iOS el viewport de layout no encoge con el teclado, que es exactamente cuando hay
que decidir si cabe un lector.

El aviso se emite **solo cuando el estado cambia**, y eso no es higiene: durante el arrastre del
tirador esto se evalúa en cada frame, y repaginar por frame es inasumible. El reflujo va por
`EpubReader.resize()`, anclado al CFI, que es lo que impide que encoger el área te mueva la página
hacia atrás. El PDF no necesita nada: su ajuste mira solo el ancho, y al encoger el contenedor por
abajo el borde superior no se mueve.

**Lo que solo se vio mirando la captura, no midiendo:** con la hoja abierta, el lector salía
**atenuado y sordo a los toques**. Hay un velo (`.scrim`) que se enciende con `ai-open`, y tiene todo
el sentido cuando la hoja va a altura completa —el lector es lo que hay detrás—, pero en split el
lector no es fondo: es la otra mitad de la pantalla. Atenuar justo el texto por el que estás
preguntando es lo contrario de lo que el snap bajo persigue. En split no hay velo.

Y las citas en PDF aterrizan ahora **dentro** de la franja: `goTo()` deja la página pegada al borde
de arriba, así que una cita a media página caía por debajo del corte. `highlightPdfPassage` devuelve
los rects en vez de un booleano y se revela su caja envolvente —la de **todas** las líneas, que
centrar solo la primera deja el resto fuera cuando la franja es estrecha—. `sheetReservedPx()` vale
0 con el split activo: ahí el contenedor ya mide la franja libre y descontar la hoja otra vez sería
descontarla dos veces.

**Lo que NO se hizo, a propósito.** El disparador fue ver otro lector de papers que ofrece tres
layouts —ventana flotante, asistente arriba, asistente abajo—. Tres layouts es una decisión no
tomada convertida en ajuste: en un móvil cada modo es cromo permanente para todos. Una ventana
flotante es una metáfora de escritorio (su gracia es *apartarla* de lo que quieres ver, y en 390 px
no hay "al lado"), y el asistente arriba pelea con el pulgar y con el teclado. `DESIGN.md` ya había
decidido esto: en móvil, bottom sheets. La respuesta correcta no era un selector — era que el modo
que ya existía hiciera lo que prometía.

---

## 2026-09-12 — La descarga se ve desde el primer byte

Pulsar «descargar» en una ficha fantasma no movía nada hasta que el fichero estaba **entero**. Los
eventos de progreso llegaban perfectamente —`net.js` lee el cuerpo por streaming y emite
`loaded/total` en cada trozo—: los tiraba la vista.

`onBlobProgress` no re-renderiza a propósito (un render por trozo haría parpadear la rejilla y
perdería el foco del buscador), así que delegaba en `paintTransfer`, que buscaba `.lib-dl-fill`
**dentro de la tarjeta ya pintada**. Y ese elemento solo se renderiza si había transferencia **en el
momento del render**: cuando llega el primer evento la tarjeta sigue en modo fantasma, con su botón
de descargar. La barra no existía, `paintTransfer` se rendía en silencio, y nadie volvía a renderizar
hasta `done`. La misma ceguera afectaba a las **subidas**, donde era peor: un libro local no tiene
overlay ninguno, así que subir 113 MB a Drive tampoco enseñaba nada.

Ahora `paintTransfer` **inyecta el overlay** en vez de abandonar —sustituye el fantasma, o lo añade a
la portada si no había—, sin re-renderizar la rejilla, que era la razón de que existiera. El markup
sale a `transferOverlayHtml()`, compartido con `cardHtml`: dos copias del mismo overlay se habrían
desincronizado a la primera.

Y un estado que faltaba: el primer evento es `queued`, **sin tamaño**, y hay descargas que nunca lo
traen (sin `Content-Length`). Sin total no hay porcentaje honesto, así que la barra va
**indeterminada** en lugar de un 0% quieto — que es justo lo que se lee como «esto está colgado», el
síntoma del que venimos.

El test de regresión dispara los eventos a mano en vez de esperar al mock de Drive: lo que se prueba
es que la tarjeta reacciona **mientras el libro sigue siendo fantasma**, y atarlo a la velocidad de
una descarga simulada habría medido otra cosa.

---

## 2026-09-12 — Lo leído viaja entre dispositivos (P25 F3)

Los días de lectura ya cruzan al resto de equipos. Van dentro de `settings.json` —son un dato global
de la app, no de un libro, y ese fichero ya se sube en cuanto cambia su huella— como **una fila por
día y por dispositivo**. Esa partición es toda la estrategia de conflicto: cada equipo escribe solo
la suya, así que fusionar es **unir** y leer el mismo martes en el PC y en la tablet **suma** en vez
de competir. Con una fila por día, el LWW se habría comido una de las dos lecturas.

La **lista de unidades leídas no viaja**: son cientos de enteros por libro y día, y fuera del
dispositivo que los escribió no sirven para nada —solo alimentan la deduplicación de relecturas, que
es local por definición—, así que viaja su cuenta. Y la fila propia **nunca** se pisa con la copia
remota: este dispositivo es su único autor y lo de allá es, como mucho, lo que subimos la última vez.
La excepción es no tener nada, que es como un equipo reinstalado recupera su histórico.

**Lo que el test destapó, y era grave.** `device_id` viajaba en `settings.json`, porque ahí va todo
`bookreader_*`. El segundo dispositivo lo adoptaba al rellenar los ajustes que le faltaban, los dos
pasaban a escribir **la misma fila** y la partición por dispositivo —lo único que hace que fusionar
sea unir— se deshacía en silencio: uno de los dos dejaba de contar. Ahora es clave local y tampoco
sale en el backup descargable, donde restaurar una copia en otro equipo habría clonado la identidad
igual de bien.

---

## 2026-09-12 — La sección de Análisis (P25 F2)

Con el contador ya escribiendo, la pantalla: un botón **Análisis** en el rail de la estantería abre
un overlay hermano de Ajustes generales con lo leído en la **semana** o en el **mes**.

Lidera una sola cifra —el tiempo leído— y es **la validada**. La tentación era enseñar al lado el
rato que el libro estuvo abierto, que siempre es mayor y siempre más halagador; puesto al lado, uno
se queda con el número grande y la sección deja de significar nada. No aparece ni como nota al pie.
Debajo, las tarjetas que ya se podían contar sin instrumentar nada nuevo: páginas, palabras,
**subrayados** y **notas** del periodo (ambos llevaban fecha desde siempre) y la racha de estudio.

La gráfica es una columna por día, una sola serie —por eso no lleva leyenda: el encabezado ya dice
qué se mira— y con etiqueta solo en el día más alto; el resto lo da el tooltip. **Los días sin
lectura se quedan vacíos**: un muñón de dos píxeles diría «poco» donde la verdad es «nada», y los
huecos son justamente parte de lo que se viene a ver.

El desglose por libro va **ordenado por tiempo, no por páginas**: un técnico de 40 páginas puede
haber costado más que una novela de 200, y lo que la pantalla responde es en qué se te fue la semana.

**Sin lectura validada no se pinta un cero con una gráfica vacía al lado**: se explica qué se cuenta
—que pasar páginas buscando algo no suma—, que es exactamente la pregunta que trae quien abre la
sección por primera vez.

Además, probándolo con datos sembrados apareció una carrera de verdad en el contador de F1: cerrar el
libro lanzaba el volcado a disco **sin devolver la promesa**, así que salir de la pantalla en el mismo
instante podía perder el último tramo. `endBook()` devuelve ahora ese volcado y quien cierra lo
espera.

---

## 2026-09-12 — Empezar a contar lo que se lee de verdad (P25 F1)

Antes de poder enseñar «lo leído esta semana» hay que decidir qué cuenta como leer, y la respuesta
fácil —tiempo con el libro abierto— cuenta igual leer un capítulo que pasar treinta páginas buscando
una cita, y cuenta también el café. Así que el contador que empieza hoy ([`reading-log.js`](app/js/reading-log.js))
no mide tiempo: mide **palabras a ritmo plausible**.

Cada posición del lector llega en unidades comparables —la localización de epub.js (~205 palabras)
o la página del PDF—, y entre dos eventos hay Δunidades y Δt. Su cociente clasifica el tramo: por
encima de 600 wpm nadie ha leído nada, por debajo de 50 tampoco, y un avance mayor que una vuelta
de página es navegación, no consumo. El segundo signo sale gratis y es más fuerte que cualquier
umbral: **el origen del movimiento**. Los lectores avisan de los saltos (índice, marcador, búsqueda,
barra de progreso, cita del agente) y tras uno el registro entra en modo consulta: no suma hasta
encadenar tres tramos contiguos a ritmo humano. Rastrear un capítulo a saltos no suma ni un minuto;
quien salta a un marcador y se pone a leer recupera el conteo enseguida.

**Lo que la prueba en la app real cambió del diseño.** Con el libro de pruebas abierto y páginas
pasadas a ritmo humano, el contador registró 106 s… y una sola unidad. No era un fallo: en esa
pantalla **la página es más pequeña que una localización**, así que se pasan tres páginas sin que el
índice se mueva. Pero enseñó un fallo de verdad al lado: el corte por inactividad medía el tramo
entero, de modo que al lector lento —tres minutos por localización, con páginas pasando cada 45 s—
se le descartaba todo como ausencia. El corte ahora va contra el **hueco sin señales de vida**: cada
vuelta de página cuenta como señal aunque no mueva la unidad, y del ritmo global ya se encarga el
mínimo de 50 wpm.

Dos reglas más, para que la cifra no se infle: cada unidad suma palabras **una sola vez** (releer un
párrafo tres veces es lectura real, pero no son tres párrafos leídos; el tiempo sí sigue contando), y
ocultar la pestaña o cerrar el libro cierra el tramo abierto.

Se guarda un registro por **día y dispositivo** (`${día}|${deviceId}`), nunca por día a secas: dos
equipos leyendo el mismo martes se machacarían en un merge LWW —el problema que ya estaba
documentado para la racha de estudio—, y con la clave por dispositivo el merge es una unión. Sin UI
todavía: esto es el contador. La pantalla es P25 F2, y los datos no se reconstruyen hacia atrás, que
es justo por lo que el contador va primero.

---

## 2026-09-11 — Preguntarle al libro en un avión

«A veces leo sin cobertura y quiero seguir preguntándole cosas al agente.» Hasta hoy eso acababa
en un error de red.

Lo que lo hace posible es que **de las dos mitades de una respuesta, solo una necesita red**.
Encontrar el pasaje es local —`retrieval.js` es BM25 en el navegador, cero API— y redactarlo es lo
que vive al otro lado de la conexión. Sin cobertura el agente no se queda mudo: se queda **sin
prosa**. Y el índice ya sobrevivía al vuelo, porque la segmentación se cachea al abrir el libro.

Así que ahora, sin red, preguntar devuelve **los pasajes que mejor encajan con la pregunta** —los
mismos que habrían ido al modelo—, con sus anclas clicables y encabezados por un «Sin conexión: no
puedo redactarte una respuesta». No se simula una respuesta ni se disfraza de una: es el libro, y
se dice. Si no hay ningún pasaje que encaje, también se dice, en vez de rellenar.

Esos pasajes **no entran en la ventana del modelo**. Se guardan marcados, y al reanudar la
conversación el modelo no los ve: si los viera, los leería como suyos y al turno siguiente hablaría
de «mi respuesta anterior» sobre un texto que no escribió.

La pregunta, además, **queda en cola** y se responde entera al recuperar la conexión, sin que haya
que acordarse de repetirla. La cola vive en disco (sobrevive a recargar y a cerrar la PWA) y se
dispara con el evento `online` y al volver a la pestaña — en el móvil el dispositivo reconecta con
la pantalla apagada y `online` llega cuando nadie está mirando. Se vacía solo la conversación
activa: responder en una que no está a la vista deja respuestas donde nadie las lee.

`navigator.onLine` no es el único camino, porque miente en un sentido conocido: el wifi de un avión
dice que hay red y no hay salida. Un fallo de red a mitad de turno cae al mismo sitio. Un 4xx del
proveedor **no** — ahí sí hay red, y su mensaje es más útil que un puñado de pasajes.

Y para lo que sí hay que dejar hecho antes de despegar, **«Preparar para sin conexión»** genera y
cachea el resumen del libro entero, que es el map-reduce que no se improvisa a 10.000 metros.

**Lo descartado, y por qué:** un modelo local en el dispositivo (WebLLM/WebGPU). La CSP lo
permitiría, pero son 1-2 GB de pesos, se come la batería y un modelo de 1-3B no respeta las anclas
de cita — degrada el foso del producto justo donde nadie puede verificar nada. Detalle en
[ADR-035](DECISIONS.md).

---

## 2026-09-11 — Los libros del móvil no llegaban a la tablet, y hacer hueco obligaba a borrar en todos

Dos quejas del mismo día, de la misma pantalla.

**«Descargué libros en el móvil y en la tablet no aparecían.»** Estaban en Drive todo el tiempo: lo
que fallaba es que nadie los pedía. La decisión de bajarse `library.json` colgaba de un sello de
tiempo del manifest (`libraryUpdatedAt`) comparado por **igualdad**, y ese sello puede ir hacia
atrás. Es la misma enfermedad que en su día congeló los ajustes (entrada del 27/07), que allí se
curó y aquí se quedó sin tratar.

Y no hace falta ninguna carrera de relojes para provocarlo: basta un **412 en el manifest**, que es
lo normal con dos dispositivos sincronizando cerca. El reintento relee el manifest remoto y, como
la biblioteca ya está subida, hereda el `libraryUpdatedAt` **viejo** y lo reescribe encima del
suyo. A partir de ahí el otro dispositivo tiene ese mismo número apuntado, la condición da falso, y
**no vuelve a leer `library.json` jamás**. Encallado de forma permanente: sincronizar otra vez no
lo arregla, y el usuario ve una biblioteca que se quedó en el pasado sin ningún error a la vista.

Ahora la decisión cuelga de la **versión del propio fichero**, que la asigna Drive en cada
escritura y no puede retroceder — igual que ya hacían los ajustes. Sale gratis: viene en el listado
que el ciclo ya pedía para los libros, y de paso `settings.json` deja de descargarse entero en cada
ciclo para comprobar si cambió. Hay test de regresión (`tests/library-stale.spec.ts`): provoca el
412 de verdad y exige que la tablet acabe viendo los libros.

**«Para ahorrar espacio en un dispositivo, la única forma es borrar el libro de todos.»** Lo era.
«Quitar descarga de este dispositivo» existía, pero solo aparecía con el archivo **ya en Drive**, y
el archivo llega a Drive después de sincronizar — antes de eso, en el menú solo quedaba «Eliminar»,
que borra en todos los dispositivos y se lleva la copia de Drive. Ahora se ofrece también cuando el
archivo todavía no está subido pero puede estarlo: lo sube primero y libera después. Lo que no se
ofrece nunca es quitarlo sin copia en Drive, porque eso no es liberar espacio, es borrar.

Y como a hacer hueco se entra por la papelera, el diálogo de **Eliminar** ya no da por hecho el
borrado total: pregunta el alcance —solo este dispositivo, o todos— con «solo este» por defecto
cuando el archivo se puede recuperar. El borrado en todos conserva su confirmación en rojo.

De paso, dos cosas que aparecieron al tirar del hilo: la tarjeta decía «Descargando…» mientras
subía, y cualquier diálogo de formulario cuyo primer campo fuera un desplegable **no resolvía
nunca** (un `<select>` no tiene `.select()`). Lo segundo estaba latente; este cambio lo despertaba.

---

## 2026-08-29 — El marcador ya no te deja unas páginas antes del pasaje

Subrayas o marcas una página, sales, entras y pulsas la ficha: el lector te dejaba **unas páginas
antes** del pasaje. Pasaba con marcadores y con subrayados —los dos salen por `EpubReader.goTo()`—
y solo en frío, que es la pista que faltaba.

**Causa.** El contenido se re-maquetaba DESPUÉS de que epub.js hubiera calculado a qué píxel
saltar. Y lo que lo re-maquetaba era la propia fuente de lectura: Literata era el único asset de
la app que no salía de nuestro origen —un `@import` a Google Fonts desde dentro del iframe— ni
entraba en el precache del service worker. En una apertura en frío llegaba tarde, el capítulo ya
estaba paginado con la serif de reserva, y al entrar Literata el texto crecía: ese mismo píxel
pasaba a caer en texto anterior. En caliente la fuente ya estaba en la caché del navegador y se
aplicaba antes de paginar, por eso el fallo solo se veía al salir y entrar. El pin de posición no
cubría este caso, y no por descuido: el pin lo dispara un cambio del CONTENEDOR (giro, pantalla
completa, paneles, ajustes) y aquí el contenedor no se mueve, solo el contenido. El doble
`display` de `goTo` tampoco: espera un frame, que basta para que epub.js asiente sus columnas
pero no para una ida y vuelta a la red.

**Dos arreglos, y hacen falta los dos.**

1. **Literata pasa a self-hosted**, como Inter y Source Serif 4: cuatro `.woff2` en `fonts/`
   (`latin` y `latin-ext`, redonda y cursiva), variables en peso 400–600 con el eje `opsz` fijado
   en 18 —la mitad de bytes que la variable completa y lo mismo a simple vista al cuerpo por
   defecto—. Las dos de `latin` van al precache (81 KB); `latin-ext` se cachea al primer uso,
   cache-first y desde nuestro origen. Quita la causa, funciona offline y de paso deja el iframe
   de lectura sin una sola petición a terceros.
2. **`goTo` re-ancla cuando el contenido asienta.** Espera a `document.fonts.ready` del documento
   de lectura y a que su ancho total se estabilice, y solo entonces —y solo si hubo reflujo de
   verdad— vuelve a mostrar el CFI. Cubre lo que la fuente ya no rompe pero otros sí: imágenes
   que decodifican, CSS del propio EPUB. Se descarta si el lector ya ha navegado a otro sitio,
   que devolverle a la página que acaba de dejar sería peor que el fallo. Mismo tratamiento para
   la posición restaurada al abrir y para el salto de la barra de progreso.

Medido sobre el EPUB real de la suite, marcador a mitad del capítulo largo: antes, pulsar la ficha
tras salir y entrar dejaba **−2 páginas** (negativo = el pasaje queda por delante); ahora la página
que aparece empieza exactamente en el CFI marcado, byte a byte la misma que al marcarla.
`tests/reanchor-position.spec.ts` retiene la fuente a propósito para reproducir la apertura en frío
y exige desvío 0; sin el arreglo falla 3 de 3.

---

## 2026-08-25 — PDF: leer en vertical ya no se lleva la columna de lado

«Ajustar al texto» quitó el scroll horizontal a zoom 1 (ADR-033), pero en cuanto amplías vuelve a
haberlo: una tabla, un escaneo torcido, un PDF a dos columnas, o uno donde el recorte tocó su tope
de seguridad. Ahí seguía pasando lo de siempre — lees hacia abajo, el pulgar se desvía cuatro
píxeles y el texto se va de lado.

Ahora el eje se decide **por gesto**: si el arranque del arrastre es claramente vertical, el desvío
lateral de ese gesto se ignora; el siguiente arrastre panea con total normalidad. Vale igual para
la ráfaga del trackpad, que era la otra mitad de la queja.

No es el candado que se pidió en su día, y a propósito: un modo persistente deja la vista
descentrada y, en móvil —sin rueda ni teclado—, deja lo que queda fuera de la pantalla fuera de
alcance. Un veredicto que muere con el gesto no tiene botón, no tiene ajuste que sincronizar y no
esconde nada. La inercia sí lo hereda: el impulso al soltar arrastra la componente lateral del
dedo, así que soltar el eje en el `touchend` habría devuelto por la cola justo lo que se quitaba.

Comprobado con gestos reales del compositor, no solo con eventos sintéticos: 300 px hacia arriba
con 45 de desvío mueven 0 en horizontal; 300 px de lado panean los 300. Detalle en
[ADR-034](DECISIONS.md).

---

## 2026-08-25 — «Suave» se pasaba de suave: el pase no se leía como un pase

El ajuste anterior quitó el parpadeo, pero el pase quedó raro: la hoja no llegaba a irse y de
repente ya estabas leyendo la siguiente. Mirando los frames se ve por qué — la hoja se movía **52
píxeles de 390** (un 13 % de la pantalla) y el contenido cambiaba con ella **parada** en ese
punto. Dos errores a la vez: sin recorrido no hay salida que ver, y sustituir el texto en un
momento estático es el peor instante posible, porque el ojo está fijo leyéndolo.

Se probaron dos alternativas y **las dos se descartaron mirando los frames**, no razonando:

1. *Apartar la hoja más y devolverla.* Tras deslizar hacia la izquierda, la hoja volvía hacia la
   derecha — que es el gesto de «no ha pasado nada», un rebote, no un pase.
2. *Apartarla a medias y traer la nueva por el lado contrario*, es decir el pase completo pero
   recortando el tramo en que la pantalla estaría vacía. Los frames enseñaron el fallo sin lugar
   a dudas: dos capturas consecutivas mostraban **la misma página**, una desplazada a −175 px y la
   siguiente a +175 px. Lo que se recorta no es el hueco: es el instante en que la hoja nueva se
   teletransporta de un extremo al otro, 90 % del ancho con media página a la vista.

De ahí sale el límite real, y conviene dejarlo escrito: **para que la nueva entre por el lado
contrario sin saltos, la anterior tiene que haberse ido ENTERA — y eso es exactamente la pantalla
en blanco**. Con una sola página renderizada no hay tercera opción: o hueco, o cambio en el sitio.
Un pase de libro de verdad, sin hueco, pide dos páginas a la vez (el manager continuo de epub.js o
doble búfer), que es un cambio de arquitectura, no un ajuste.

Así que «Suave» es ahora lo que no tiene ningún artefacto: **el movimiento del pase lo hace tu
dedo** —la hoja lo sigue mientras arrastras— y al soltar está la página siguiente, ya centrada.
Sin hueco, sin rebote y sin saltos. «Deslizar» sigue ahí para quien prefiera el pase completo con
su hueco corto, y «Ninguno» para quien no quiera movimiento.

---

## 2026-08-24 — Pase de página: un ajuste, porque el hueco en blanco no se quita afinando

El parpadeo seguía apareciendo en cada página, con capítulo nuevo o sin él. Descartado por
medición que fuera el iframe: epub.js solo lo reemplaza en las fronteras de sección (identidad
3→3 en los pases intra-sección), así que lo que quedaba era el hueco blanco residual, 48-86 ms
sobre un libro real — 3-5 frames sin texto en pantalla, perceptibles en cada pase.

Y ahí está el límite: **mientras la hoja salga entera de la pantalla, el hueco es geométrico**.
No hay curva ni duración que lo evite; si la hoja se va, hay frames sin nada que enseñar. Bajarlo
más es bajar el movimiento, y cuánto movimiento vale la pena no lo decide el lector: lo decide
quien lee. Así que es un ajuste, en Ajustes de lectura, junto al modo:

- **Deslizar** — la hoja sale entera y la nueva entra por el lado contrario. El pase "de libro",
  con su hueco corto (15-20 ms con `test.epub`, 49-67 con el de 14 MB).
- **Suave** (por defecto) — la hoja sigue al dedo amortiguada a un tercio, cambia de página
  donde el dedo la dejó y se recoloca. **Cero frames en blanco**, medido en los dos libros.
  Nunca hay más blanco que la franja que el propio dedo abrió.
- **Ninguno** — la página cambia sin moverse. Cero.

Con `prefers-reduced-motion` se fuerza «Ninguno»: quien pide menos movimiento en el sistema no
quiere una hoja cruzando la pantalla.

Un detalle que importa para que «Suave» no se sienta duro: la amortiguación es solo de lo que se
PINTA. El umbral y la velocidad del flick se siguen midiendo sobre el recorrido del dedo, así que
pasar página cuesta exactamente lo mismo que antes; lo único que cambia es cuánto se mueve la
hoja. Amortiguar también la decisión habría obligado a arrastrar el triple.

Con test que mide el hueco frame a frame en los tres estilos y exige CERO en «Suave» y «Ninguno».

---

## 2026-08-24 — El parpadeo entre páginas era la pantalla quedándose en blanco

El arreglo anterior quitó el parpadeo del momento de soltar (la transición se cortaba a
medias), pero seguía apareciendo pasando páginas a ritmo normal. Era otro mecanismo, y hubo que
mirar los frames para verlo: grabando un pase con screencast, entre la hoja que sale y la que
entra la pantalla se queda **completamente en blanco** —frames de 2,8 KB de JPEG, que solo puede
ser un color uniforme— durante 99-172 ms por pase sobre un libro real.

Dos causas, ninguna evidente leyendo el código:

**La hoja salía con la curva equivocada.** Salida y entrada compartían `cubic-bezier(.22,.61,.36,1)`,
que es ease-out: rápido al principio, lento al final. Para la que entra es lo correcto; para la
que SALE es justo lo contrario de lo que hace falta, porque recorría casi todo el camino en la
primera mitad de la animación y se quedaba flotando fuera de cuadro el resto, con la pantalla ya
vacía. Ahora sale con ease-in y despeja rápido, así que el hueco empieza lo más tarde posible.

**La hoja que entra arrancaba desde el ancho completo**, dejando otro tramo de pantalla vacía al
principio de la entrada. Ahora entra desde el 55 %: cubre la pantalla casi de inmediato. Salir sí
tiene que ser entero —si no, el cambio de contenido se vería en la franja que quedara a la vista—,
pero entrar entera no aporta nada y cuesta hueco.

Medido sobre el EPUB de 14 MB, pases dentro de una misma sección: de **99-172 ms de blanco por
pase a 48-86**. Sobre `test.epub`, de 66-67 ms a 15-20 (un solo frame). Lo que queda es el tiempo
que epub.js tarda en cambiar de página, necesariamente con la hoja fuera de cuadro: el suelo de
esta arquitectura, no un defecto que arreglar con curvas.

**Descartado por medición:** precargar la sección siguiente (fetch + parseo, que epub.js cachea en
la Section) no mueve nada — 197 ms de blanco antes, 204 después. El coste de una frontera de
capítulo (~200 ms, que siguen ahí) es construir el iframe y maquetar, no descargar.

**Un fallo propio, corregido:** la cola de gestos que se añadió antes solo se vaciaba ENTRE el
cambio de página y la animación de entrada. Un gesto que llegaba durante la entrada se quedaba
dentro sin que nadie lo consumiera y saltaba de más en el pase siguiente — peor que haberlo
perdido. Ahora el pase encadena en bucle hasta dejar la cola vacía, y hay test que lo fija.

**Una corrección sobre lo dicho antes:** el «de 2 pases a 4» al encadenar gestos no se sostiene.
Ese número lo domina algo que está por debajo de la cola: epub.js reemplaza el iframe en cada
pase, y los eventos táctiles quedan atados al documento donde ocurrió el `touchstart`, así que un
gesto a caballo del reemplazo se pierde entero — a la sonda y a un dedo real. Repetida la medición,
sale 4 con el código viejo y 3 con el nuevo, o al revés, según cómo caiga la cadencia. El test que
afirmaba esa mejora se ha sustituido por otro que fija lo que sí es nuestro: que la cola no deje
pases pendientes.

---

## 2026-08-24 — Pasar página con el dedo: el parpadeo, los gestos perdidos y el borde del libro

Tres defectos del deslizamiento del EPUB, los tres **medidos antes de tocar nada** con sondas de
eventos táctiles reales y la CPU frenada para parecerse a un móvil.

**El parpadeo: la animación se cortaba a medias.** `swipeAnimate` resolvía con
`setTimeout(190 + 20)`, pero la transición arranca un `requestAnimationFrame` MÁS TARDE que ese
temporizador. Cronometrado, el margen real entre el final de la animación y la limpieza que borra
el `transform` era de **4 ms**. Cualquier frame que se retrasara por encima de eso metía la
limpieza dentro de la animación: el contenedor saltaba desde donde estuviera y, en el mismo frame,
se borraba `willChange` —`.epub-container` no tiene `will-change` en el CSS, así que la capa de
composición se creaba y se destruía en cada pase— obligando al iframe a repintarse entero. Salto
más repintado, justo cuando la página nueva aparecía. Con la CPU 6× lenta se cortaban **3 de cada
10** transiciones; a 1× una de doce, que es por lo que en escritorio casi no se veía y en el móvil
sí. Ahora se cierra por `transitionend` (con `transitioncancel` para no colgarse y un
`setTimeout` holgado solo como red de seguridad) y la capa se suelta 300 ms después, no en el
frame del pintado; encadenando pases el temporizador se cancela y la capa ni se va ni se
recrea. Medido tras el arreglo: **0 transiciones cortadas de 12**, a 1×, 4× y 6×.

Se descartó por medición el sospechoso natural: el fundido de entrada de capítulo
(`chapter-in`, opacidad 0.35→1). Su guarda `swipeBusy` funciona — 0 fundidos en 8 pases.

**Encadenar gestos perdía la mitad.** `swipeMove` y `swipeEnd` abrían con `if (swipeBusy) return`,
y esa ventana duraba lo que el pase entero. Cinco deslizamientos seguidos daban **2 pases**; hacían
falta ~500 ms entre gestos para que contaran todos. Hojear un libro —que es leer, no un caso
raro— tiraba más de la mitad de lo que hacías sin ningún aviso. Ahora el gesto se **encola** (hasta
3) y los pendientes se aplican con la página ya fuera de pantalla, donde no hay coreografía que
ver: ponerse al día cuesta un cambio de página, no un pase entero. Cinco gestos seguidos: **4
pases**; separados 300 ms, los 5.

**En el borde del libro se fingía un pase.** `rendition.next()` falla en silencio al final, pero la
coreografía se ejecutaba igual: la página salía entera por un lado y "otra" entraba por el otro
—con el mismo contenido—. La traza del `transform` no dejaba lugar a dudas: `120px → 390px →
-390px → 0px`, 450 ms de animación afirmando un pase que no había ocurrido. Ahora el arrastre
**resiste** (un tercio del recorrido) mientras la mano está en ello y vuelve al soltar. El dato
sale de `atStart`/`atEnd` de epub.js, respaldado por el cálculo equivalente (sección y página
mostrada) y cacheado **una vez por gesto**: se consulta hasta 120 veces por segundo mientras el
dedo se mueve.

**De paso, la duración deja de ser fija.** Con 190 ms clavados, arrastrar el 85 % del ancho y
soltar dejaba ese último 15 % tardando lo mismo que un pase entero: la página se despegaba del
dedo y se iba sola, despacio. Ahora sale de la distancia que falta y de la velocidad del flick,
con techo en los 190 ms de antes —un arrastre corto y lento no se acelera, así que esto nunca va
más lento que como estaba—. Un pase suelto pasa de **587-620 ms a 354-386 ms**.

Con tests de regresión que **fallan contra el código anterior** (comprobado): transiciones
cortadas a 6× de CPU, gestos encadenados y los dos bordes del libro. `npm run perf` sin cambios.

---

## 2026-08-24 — Dictado: se ve que está transcribiendo

Al soltar un audio, la barra de grabación desaparecía y volvía el textarea vacío. Con el motor
BYOK el texto tarda segundos en llegar (se sube el audio y se transcribe), así que en ese hueco
parecía que la grabación se había perdido. El estado existía —`ui('busy')`— pero solo cambiaba el
`title` y el `aria-label` del botón del micro, que en la barra del chat es un icono sin texto y en
móvil no tiene hover: invisible justo donde más falta hace.

Ahora la barra **se queda**. El mismo chasis: se van el cronómetro, el vúmetro y los botones (ya
no hay nada que parar ni que medir), el punto rojo pasa a spinner en color de acento —grabando
ya no se está— y la pista dice "Transcribiendo…". El textarea sigue oculto hasta que llega el
texto, así que el composer no da ningún salto. La pista es `role="status"`, de modo que el cambio
también se anuncia. Con `prefers-reduced-motion` el spinner no gira: late en opacidad, que no es
movimiento pero sigue diciendo que aquello está vivo.

De paso, un hueco de la misma queja: `stop()` devolvía una promesa ya resuelta cuando la
transcripción seguía en vuelo (`active` es null desde que para el grabador). Enviar en ese momento
leía el textarea todavía vacío y no pasaba nada — que desde fuera es exactamente "se ha perdido".
Ahora espera a la transcripción pendiente, así que enviar mientras transcribe manda el mensaje
completo en cuanto llega.

---

## 2026-08-23 — El rail de la biblioteca se lee como un árbol

Con dos niveles de estanterías el rail ya no se leía. La indentación desplazaba la fila entera
—miniatura incluida—, así que la columna de nombres bailaba sin ningún eje donde apoyar la vista, y
no había forma de plegar una rama: con veinte estanterías era una lista plana. Ahora cada rama con
hijas trae su **triángulo** (plegado recordado en `localStorage`, por ruta de nodo: es preferencia
de vista, no dato de biblioteca, y no viaja en el sync) y una **guía vertical** que la ata a sus
hijas.

La miniatura de estantería era la **portada del primer libro que contenía**. A 28px no se reconoce,
cambia sola al añadir un libro y una rama sin libros propios acababa enseñando la portada de su
hija: dos filas idénticas que parecían un duplicado. Ahora es la **inicial** sobre un tono derivado
del nombre, saltándose la franja verde (90–180) donde vive el acento; el color se mezcla con los
tokens del tema (`color-mix`), así que vale en claro, oscuro y sepia sin tres tablas de color.

Manuales y automáticas se separan en dos secciones (`ESTANTERÍAS` / `AUTOMÁTICAS`): a una manual se
le arrastran libros, a una inteligente los mete su regla, y mezcladas la misma fila prometía dos
cosas distintas. "Sin estantería" sube junto a "Libros", que es lo que es: una vista del sistema.
Las dos acciones de crear se funden en un **"+ Nueva estantería"** con las dos variantes dentro; su
etiqueta deja el verde (solo el icono lo conserva) para que en el rail el acento señale una sola
cosa: la fila seleccionada.

**Arrastrar un libro** de la rejilla a una estantería manual lo añade ahí (añade, no mueve: una
estantería es una etiqueta). Las inteligentes no ofrecen dónde soltar.

Tres defectos de paso: en móvil la indentación iba en un `style=` en línea que **ganaba** al media
query, y las hijas salían con un hueco a la izquierda sin sentido en la tira horizontal de chips
(ahora la rama va delante del nombre, "Técnico/LLM"); el botón de opciones era un `<button>`
**dentro** del botón de la fila —HTML inválido y fuera del alcance del tabulador—, y ahora es
hermano; y los contadores no eran tabulares, `aria-current` no marcaba la fila activa ni el número
se anunciaba con su nombre ("Técnico, 4 libros con sus subestanterías").

---

## 2026-08-23 — La barra de selección deja de taparte lo subrayado

Al marcar un pasaje de varias líneas, la barra de acciones caía encima del propio texto: quedaba
oculto lo seleccionado y, como la barra se come los clics, tampoco se podía alargar la selección
desde ahí.

La barra se ancla en la **primera línea** para no aparecer a media página (eso sigue igual), pero
esa era también la caja que esquivaba: si no cabía encima, se colocaba justo debajo de esa primera
línea, es decir, sobre el resto del pasaje. Ahora el rect de anclaje viaja con la **banda vertical
de toda la selección** (`blockTop`/`blockBottom`, ver `js/ui/frame-rect.js`) y la barra la esquiva
entera — encima si cabe, si no debajo del último renglón. Cuando la selección es tan alta que no
queda hueco a ningún lado, se va al mayor de los dos y tapa lo mínimo.

Vale igual para EPUB (escritorio y táctil) y para PDF. Con test de regresión: la barra no puede
solapar verticalmente la banda de la selección.

---

## 2026-08-23 — PDF: ajustar al texto, no al papel

Ampliar un PDF para que el texto llenara la pantalla sacaba scroll horizontal, y leyendo en
vertical cualquier desvío del dedo descolocaba la columna de lado. La petición era "bloquear el
scroll horizontal"; el eje X era el síntoma. El lector ajustaba al **ancho de papel**, márgenes
blancos incluidos: para llenar la pantalla había que ampliar, y ampliar desborda por construcción.

Ahora el PDF tiene un ajuste de ancho por libro, en los ajustes de lectura:

- **Página** — como hasta ahora: cabe el folio entero.
- **Texto** — recorta los márgenes blancos y la mancha llena el ancho **sin ampliar**. Con eso no
  hay recorrido horizontal que descolocar, y en móvil la letra crece lo que ocupaban los márgenes.

El recorte se calcula una vez por libro muestreando ocho páginas y buscando la primera y la última
columna con tinta, sobre los píxeles y no sobre la capa de texto: así también funciona en PDF
escaneados. Se agrega por percentil, así que una portada a sangre no anula el recorte del resto, y
nunca quita más de la mitad del ancho, de forma que una tabla ancha se sigue viendo. Los subrayados
se guardan en coordenadas de página completa y no se mueven al poner o quitar el recorte.

Detalle en [ADR-033](DECISIONS.md).

---

## 2026-08-23 — La demo se puede seguir en el móvil

La demo se emitía y se quedaba encerrada en el dispositivo donde se pulsó el botón. Quien la
probaba en el portátil y quería seguir en el móvil no tenía salida: pedir otra allí devuelve
`demo_already_granted`, porque el gateway cuenta **1 demo por red y día** y los dos aparatos
están en la misma wifi.

Enseñar el token para copiarlo era la salida obvia y la mala: pegado suelto en "API key" contra
el proveedor del desplegable, viaja a api.nan.builders y muere con 401 — el bug que ya arregló
`gateway-repair.js`. Lo que se traspasa es la **configuración entera** (base URL + token +
alias), en un enlace `#demo=br-…`:

- El token va en el **fragmento**, que no se envía al servidor, y se **borra de la URL** nada
  más abrirla: no queda en el historial ni en un enlace copiado después sin fijarse.
- Se **valida antes de guardar**, contra un `GET /quota` nuevo en el gateway que no consume
  cupo. Un enlace mal copiado avisa en vez de dejar la app pidiendo con una key inservible.
- Ese mismo endpoint trae el alias y el cupo, así que el medidor existe **antes** de la primera
  pregunta, y el panel que emite el enlace enseña el cupo de verdad y no el que hubiera cacheado.
- El cupo es del **token**: los dos dispositivos gastan de la misma bolsa, y la UI lo dice — si
  no, el segundo parece roto cuando se agota.
- Solo para la demo. Una key BYOK no va nunca en una URL.

Quien prefiera configurarlo a mano tiene los tres campos juntos, nunca el token solo. Ver
ADR-032.

---

## 2026-08-19 — main.css partido: 63 KB de CSS fuera del primer pintado

Segunda mitad de la auditoría. `main.css` eran 163 KB en un solo fichero que bloquea el
render, y **~63 KB de ellos son del panel del agente y de Ajustes**: la biblioteca, que es
lo que se pinta primero, no usa ni una de esas reglas.

Lo delicado no era cargarlas tarde, era cargarlas EN SU SITIO. El orden de las hojas lo
decide la posición del `<link>` en el DOM, no cuándo se inserta. Colgar `agent.css` del
final del `<head>` habría cambiado quién gana los empates de especificidad contra la cola
genérica de `main.css` (foco accesible, tooltips, los bloques responsive), que hoy va
DESPUÉS del bloque del agente y por tanto le gana. Así que main.css se parte en tres:

    main.css        parte 1, sin las reglas del agente
    [hueco]         ← aquí se inserta agent.css (js/css-loader.js)
    main-late.css   la cola genérica

La extracción es por SELECTOR, no por posición: un corte contiguo se habría llevado
`:root`, la barra de subrayar y la toolbar de la biblioteca, que están intercaladas en ese
tramo. Los cuatro `@media` mixtos se parten conservando su prelude en las dos hojas.

`#ai-panel` y `.ai-fab` existen en index.html desde el primer momento, así que main.css
conserva un guardia mínimo (posición y `display:none`) para que no se vean en crudo entre
el primer pintado y la llegada de agent.css.

**Verificado contra HEAD limpio**, que era la condición para hacer esto: 64 capturas
(4 breakpoints × 3 temas × biblioteca/ajustes/lector/sidebar/agente/PDF) **idénticas al
píxel**, y 24.154 propiedades computadas sobre 15 elementos —incluido el estado de foco,
que ninguna captura ve— **sin una sola diferencia**.

El CSS que bloquea el primer pintado baja de 32,5 KB brotli a 20,4 KB.

**Dos tests dejan de depender de lo rápido que cargue la app.** `toc-current` comparaba la
etiqueta del índice capturada ANTES de que `fillTocPages` colgara el número de página
contra el texto de DESPUÉS ("Pedro Páramo" vs "Pedro Páramo13"): ahora compara la etiqueta
sin el número, que es lo que el test afirma. Y `sync-decks` (en el commit anterior) espera
a que termine el ciclo de sync que el motor lanza solo por arrancar, en vez de dejar que
caiga en mitad de lo que el test guiona.

---

## 2026-08-19 — El arranque ya no descarga la app entera para pintar la biblioteca

Auditoría de rendimiento medida contra producción: **93 peticiones, 1,97 MB (~640 KB brotli),
FCP 1432 ms**. El primer pixel llegaba después del `load`, porque la biblioteca la pinta el JS
y antes había que bajar y ejecutar todo lo demás.

**Libs vendorizadas bajo demanda** (`js/vendor-loader.js`). jszip, epub.js y pdf.js colgaban de
`<script>` clásicos en `index.html`: 632 KB / **166 KB brotli** que se descargaban siempre,
incluso para una pantalla —la biblioteca— que no usa ninguna, y aunque abrieras un EPUB y no
tocaras los 316 KB de pdf.js. Ahora se piden al abrir el libro, y solo la del formato que toca;
la descarga arranca en paralelo con leer el fichero de IndexedDB. Mismo patrón que ya usaba
`ai/anki-export.js` con sql.js.

**Ajustes generales con `import()`** (72 KB): siempre lo abre un clic. Su única
responsabilidad de arranque —reparar la config del agente cuando el token del gateway quedó
con otra base URL— se ha extraído a `ai/gateway-repair.js`, que sí corre al arrancar: quien
está en ese estado no puede arreglarlo desde la UI, así que no vale esperar a que abra Ajustes.
Por lo mismo, el alto del sheet del agente vive ahora en `ai/sheet-height.js`.

El panel del agente también sale del grafo estático, pero su `init()` **sigue en el arranque**:
tiene efectos (monta el panel, restaura trabajos en segundo plano, avisa al SyncEngine) y
diferirlos a tiempo ocioso le cambiaba el orden al primer ciclo de sync — con dos dispositivos,
una racha de estudio que no cruzaba, reproducible 2 de cada 5.

**Guardar el progreso ya no relee el libro entero.** `updateBook` encadenaba `getRaw` +
`putBook` (que vuelve a leer para sellar `updatedAt`), y antes `flushProgress` hacía otro
`getBook`: **tres lecturas del registro CON el binario por pase de página**. En un PDF de 30 MB,
~120 MB de structured-clone por ráfaga. Ahora es `patchBook`: una transacción, una lectura.
Es el mismo pie del que ya se cuidaba `getAllRecords()` unas líneas más arriba.

**Service worker con dos cachés.** `activate` purgaba la caché entera en cada despliegue, así
que cambiar una línea de un `.js` obligaba a rebajar `pdf.worker` (1 MB), `sql-wasm.wasm`
(648 KB) y el resto de vendor. Ahora `vendor/` vive en una caché permanente (va versionado en
el nombre del fichero: dos versiones nunca comparten URL). Fuentes, iconos, `manifest.json` y
`build.json` se quedan en la versionada a propósito — sus nombres no llevan versión, o cambian
sin cambiar de nombre.

**`_headers` en el despliegue.** Pages servía TODO con `max-age=0, must-revalidate`, libs
incluidas: `vendor/` pasa a un año inmutable, fuentes e iconos a una semana. Y deja de
publicarse `app/_proto` (1,6 MB de capturas) con las dos páginas de prototipo que lo usaban.

**Menos trabajo en el hilo principal:** la segmentación cede el hilo cada 200 bloques (un
capítulo largo lo bloqueaba de una vez, y de ella depende también la búsqueda); el scroll del
PDF mide solo las páginas que el IntersectionObserver da por cercanas, no las 600 del documento
en cada frame; los subrayados se memoizan por cadena cruda para no re-parsear la lista entera en
cada cambio de página; `resize` en las capas de selección va a un repintado por frame.

**`locations` de epub.js se guardan** (`ai/db.js` v7): generarlas recorre el libro entero y se
rehacía en CADA apertura. Y la posición de lectura pasa a guardarse con rebote de 400 ms en vez
de dos `localStorage.setItem` síncronos por pase de página, con vaciado al ocultar la pestaña.

**Arreglo de paso:** abrir un EPUB y, sin esperar, un PDF dejaba la pantalla en blanco — la
carga del EPUB, al terminar tarde, escondía el `#pdf-container` que el PDF acababa de mostrar.
Faltaba el guard de `claimSeq` antes de tocar los contenedores.

Dos hallazgos de la auditoría NO se aplican, y es deliberado: partir `main.css` (163 KB) exige
mover fragmentos de sus 22 media queries y el riesgo de romper la cascada no compensa los ~20 KB;
y sacar el diccionario EN (65 KB) a carga perezosa deja un parpadeo de UI sin traducir, porque
hay `t()` evaluándose al importar módulos.

---

## 2026-08-17 — "Eliminar" en la barra de subrayar, sin nada que eliminar

Al seleccionar texto —cuando el pasaje todavía no es un subrayado— la barra ofrecía Eliminar.
El botón se marcaba `hidden` desde el primer momento; lo que fallaba es que el `display:flex`
de `.sel-act` le gana por especificidad al `display:none` que el navegador da a `[hidden]`.

Es la SEXTA vez que este choque muerde en esta hoja: había cinco parches puntuales
(`.settings-group`, `.mic-bar`, `.ai-onboarding`, `.fc-combo-pop`, `.study-a`,
`.appset-saved`), cada uno con su comentario explicando lo mismo, cada uno descubierto en
producción. En vez de añadir el sexto, una sola regla arriba del todo —`[hidden] { display:
none !important; }`— y fuera los cinco parches: ya no hay que acordarse en cada componente
nuevo.

Los tests de la barra afirman ahora los DOS estados: sin subrayado, Eliminar no está; sobre
un subrayado, sí.

---

## 2026-08-17 — Al marcar una zona, media página quedaba atenuada y media no

El modo de captura de zona atenúa el hueco del lector para que se vea qué se va a mandar al
modelo. Se atenuaba solo una parte, con un corte vertical a media página — y lo importante no
era lo feo: **la mitad de fuera no recibía el arrastre**, porque la capa que captura el puntero
terminaba ahí.

La capa se medía UNA vez, al montarla. Y quien la monta es el panel del agente, que se aparta
justo antes (`setOpen(false)`): el lector ensancha con una transición CSS que todavía no ha
ocurrido cuando se mide, así que la capa se quedaba con el ancho de cuando el panel estaba
abierto. El corte caía justo donde empezaba el panel.

Ahora la capa sigue al hueco con un `ResizeObserver` (dispara en cada paso de la transición)
más el `resize` de ventana, en vez de perseguirlo con un temporizador. Cubierto en
`region-vision.spec.ts` — comprobado que el test falla sin el arreglo.

---

## 2026-08-17 — La lista de subrayados no decía cuándo

Ordena por fecha de creación —lo último subrayado, arriba—, pero sin la fecha a la vista ese
orden era adivinanza: dos pasajes de la página 160 sobre uno de la 157 parecen desordenados
hasta que sabes que el criterio es el tiempo, no el libro.

Cada ficha muestra ahora el cuándo junto al capítulo: relativo mientras signifique algo
("hace 3 h") y fecha corta a partir de la semana ("7 jul" — un subrayado de hace tres meses no
se sitúa mejor con "hace 92 días"). El `title` lleva fecha y hora completas. El formateador
sale a `js/ui/when.js`, compartido: el Studio tenía el suyo en privado.

**De paso, un fallo del cambio de lector del día anterior.** `deactivate()` anulaba el libro,
y si el usuario cambiaba de libro MIENTRAS el anterior aún se abría, la carga en vuelo se
quedaba sin documento y el agente sin nada que segmentar (`book-switch.spec.ts` lo cazó, 2 de
cada 3 veces). Desactivar baja ahora una BANDERA y no toca el documento: `isLoaded()` pasa a
ser "hay libro Y es el que está en pantalla", y un `claimSeq` arbitra entre una carga en vuelo
y el lector que se le adelanta.

---

## 2026-08-16 — Pulsar un subrayado no hacía nada

Para cambiar el color de un subrayado, editar su nota o borrarlo había que salir a la pestaña
Subrayados. Sobre el texto, el resaltado era decorado: en EPUB el callback del clic estaba
literalmente vacío y en PDF la capa de subrayados no captura eventos a propósito (la de texto,
encima, debe seguir siendo seleccionable).

Ahora pulsarlo abre **la misma barra** de la selección en modo edición: su color va marcado,
aparecen Nota y Eliminar, y siguen ahí copiar, compartir y el agente. No es un diálogo nuevo
—Play Books abre un modal centrado que tapa justo el pasaje que estás anotando, que es lo
contrario del principio 1 de DESIGN.md—.

Los tres usos de la barra (selección EPUB, selección PDF, subrayado existente) se unifican en
un `editor` que solo responde a `commit({color, note})`, `getNote()` y `remove()`. En PDF el
`commit` recuerda el id que creó: `addPdf` siempre inserta, así que guardar dos veces desde la
misma barra —nota y luego color— habría duplicado el pasaje.

**La nota se escribe en la barra**, no en un modal, y se guarda al cerrarla: sin botón Guardar
no hay estado "sin guardar" que perder. **Borrar es reversible** —un aviso con Deshacer, que
cuesta un clic menos que confirmar cada vez y salva el borrado accidental, que es el que
duele—; el tombstone conserva los campos, así que deshacer devuelve el subrayado entero. La
papelera de la lista de la sidebar usa el mismo camino.

De paso, una carrera real: el temporizador que arma el cierre "al pulsar fuera" seguía vivo
tras cerrar la barra, así que elegir un color y tocar enseguida el subrayado recién hecho lo
abría y lo cerraba en el acto. Cubierto por `tests/highlight-edit.spec.ts`.

**No se implementan colecciones de subrayados** (la "Colección predeterminada" de Play). El
color ya es la clasificación, y las estanterías y las libretas son las otras dos taxonomías:
una tercera solo para subrayados es un sitio más donde perder cosas.

---

## 2026-08-16 — En un PDF, el índice no decía por dónde ibas

Abres un EPUB, vuelves a la biblioteca, abres un PDF: en la pestaña Contenido no se marcaba
ninguna sección y el pie se quedaba sin capítulo. Con el PDF abierto en frío funcionaba, y
por eso costaba verlo.

El fallo no estaba en `markCurrentToc`, sino en **quién decía ser el lector activo**. Media app
resuelve el formato preguntando a los dos módulos (`EpubReader.isLoaded()` /
`PdfReader.isLoaded()`), y `isLoaded` solo miraba si el módulo tenía un libro cargado —nunca si
seguía en pantalla—. El EPUB solo se soltaba dentro de su propio `load()`, así que al abrir un
PDF el EPUB seguía contestando que sí y `markCurrentToc` entraba por su rama, buscando un
`href` entre entradas que ya solo tenían página. Lo mismo afectaba a la barra de progreso
(`getSeekPreview`, `seekToFraction`) y a las flechas de página.

Cada lector expone ahora `deactivate()`, y `loadPdf`/`loadEpub` sueltan al otro antes de cargar.
`deactivate()` suelta la referencia pero **no destruye** el documento: el agente puede estar
segmentando el libro anterior en segundo plano y destruirlo a media carga le dejaba la caché
vacía (`tests/book-switch.spec.ts` lo cubre). Regresión fijada en `tests/toc-current.spec.ts`.

---

## 2026-08-05 — Las citas de un PDF saltaban a la página y no señalaban nada

Pinchabas `[[aN]]` en el chat, el lector iba a la página correcta y el pasaje no se resaltaba.
No era el resaltado: era que **nunca se localizaba el texto**. El corpus y la página que ve el
usuario escriben el mismo pasaje de dos formas distintas, y `rangeForText` las comparaba
literalmente.

`segment-pdf · reconstruct` une los renglones con un espacio y deshace los guiones de corte
("incidi-\ndunt" → "incididunt"). La capa de texto de pdf.js concatena sus spans **sin
separador**: el mismo pasaje es `eiusmod tempor` en el corpus y `eiusmodtempor` en el DOM.
`rangeForText` normalizaba colapsando blancos —que arregla "dos espacios contra uno", no "un
espacio contra ninguno"— así que el `indexOf` fallaba en cuanto el pasaje cruzaba un renglón,
o sea casi siempre; el fallback de prefijo (60 chars) fallaba por lo mismo. Se caía al destello
de página entera, que es justo el "no me señala nada".

La comparación pasa a hacerse sobre un **esqueleto** —sin blancos, sin guiones, en
minúsculas— manteniendo el mapa a las posiciones reales para reconstruir el Range. Y el
fallback ya no es un prefijo fijo: busca por bisección el **prefijo más largo presente** en la
página, así un pasaje que sigue en la página siguiente se resalta hasta donde llega.

De paso, pinchar una cita de una conversación **restaurada** tampoco resaltaba: el índice de
retrieval se construye al preguntar, y sin él `allPassages()` estaba vacío y no había texto que
buscar. `navigateCite` lo construye ahora si hace falta.

**Regresión:** `tests/pdf-cite-highlight.spec.ts` cruza las dos fuentes REALES (corpus
segmentado ↔ capa de texto renderizada, 5 páginas) y mide el **ancho pintado**, no si la
función devuelve no-null: un Range sintácticamente válido puede pintar 0 px y no señalar nada.
Con el código anterior falla en el primer pasaje que prueba — 0 caracteres localizados.

## 2026-08-04 — El mapa mental devolvía el índice del libro (P14 F7)

Con *Lituma en los Andes* las ramas salían "I", "III", "VII". Con Pro Git salían *Getting
Started · Git Branching · Distributed Git…*, o sea su tabla de contenidos verbatim. El mapa no
organizaba nada: repetía lo que el índice ya daba. Cuatro causas encadenadas, todas medidas, y
tres intentos fallidos por el camino que quedan documentados porque cada uno acotó el problema.

**1 · El esqueleto del TOC (la causa de diseño).** F2 introdujo aquí los capítulos reales como
"ramas de partida", con un «no ignores la estructura», para subir jerarquía y cobertura.
Funcionó para la métrica y arruinó el artefacto. Se quita entero, no se matiza, por tres
razones: competía con el objetivo del lector dentro del mismo prompt —la estructura en
imperativo y arriba, el objetivo en tono suave y al final—; era redundante, porque la cobertura
ya la garantiza `capBulletsFair` repartiendo las viñetas por capítulo antes del reduce; y
porque la teoría del concept mapping (Novak y Cañas) dice que la jerarquía de un dominio
depende del contexto en que se aplica, y por eso un mapa se construye respecto a una pregunta
que lo enfoque. Esa pregunta ya existe en BookReader y es el objetivo del usuario — algo que
NotebookLM no tiene. El prompt se invierte: el objetivo pasa a ser el criterio principal, con
una excepción explícita para cuando el objetivo pide la estructura (memorizar los títulos de
una ley).

**2 · Los encabezados viajaban como contenido (la causa raíz).** `segment.js` emite cada título
DOS veces —como frontera `## texto` y como pasaje con ancla propia, a propósito: el título es
buena señal para BM25—. Al mapa le llegaba `[[a57]] V. THE PRINCIPLE OF RELATIVITY…` como un
pasaje del que extraer conceptos, y un titular es justo lo que más se parece a un concepto.
Dos intentos previos fallaron por atacarlo mal: quitar el marcador `##` de los trozos no bastó
(el titular seguía entrando como pasaje) y pedírselo por prompt tampoco (el modelo no obedecía).
Lo que funciona es no dárselo: `isHeadingPassage()` los reconoce sin heurística —el texto del
pasaje coincide con la etiqueta de capítulo o sección que `parsePassages` ya le atribuyó— y el
mapa los descarta. Tarjetas, resumen y BM25 los siguen viendo. **Verificado:** tras el filtro,
las viñetas de Relatividad son *"Geometría como rama de la física"*, *"Contracción de la
longitud"*, *"Unificación masa-energía"* — ni un titular.

**3 · El título del libro abría el recuerdo del índice.** Con las viñetas ya limpias y en
español, el modelo seguía devolviendo ramas en inglés y mayúsculas que NO estaban en su
entrada: las reconstruía de memoria porque el prompt le decía «Título tentativo: *Relativity:
The Special and General Theory*» y conoce ese clásico. Se deja de pasar el título; el `title`
del mapa lo sintetiza el modelo de las viñetas. **Sin verificar:** la batería de Relatividad
agotó el tiempo del arnés tres veces seguidas en un paso anterior (flashcards), así que este
cambio está razonado sobre la evidencia del run anterior pero no medido.

**4 · Validación en cliente, como aviso y no como veto.** `chapterLikeBranches()` compara las
ramas con los capítulos reales —por prefijo, porque el rótulo se recorta a 32 caracteres— y, si
la mitad o más son capítulos, se le señala al modelo citando los rótulos copiados y se le pide
reagrupar. Si insiste, **se acepta**: la Constitución demuestra que a veces el índice es la
respuesta correcta, y el cliente no puede distinguirlo mientras que el modelo con el objetivo
delante sí. Vetarlo habría roto el único caso que ya salía bien por estructura.

**Resultados medidos** (eval con 3 baterías; Pro Git sin datos por timeout del arnés):

| Batería | Ramas | Veredicto |
|---|---|---|
| Pedro Páramo | *Viaje a Comala · Poder y corrupción · Muerte y sobrenatural · Legado y memoria* | 0/4 índice ✅ |
| Constitución | *TÍTULO PRELIMINAR · TÍTULO I · TÍTULO III…* | 7/8, correcto: el objetivo son los títulos ✅ |
| Relatividad | *THE PRINCIPLE OF RELATIVITY (IN…* | 7/8, sigue siendo el índice ❌ |

**Límite conocido:** en libros que el modelo se sabe de memoria y cuyos capítulos tienen título,
reconstruye el índice aunque no se lo demos. Un aviso no vence a ese anclaje.

**Instrumentación.** El eval era cómplice: su criterio `jerarquia` decía literalmente «la
estructura refleja la del material» —premiando el mimetismo— y el objetivo se le pasaba al juez
como contexto sin que ningún criterio lo puntuara. Ahora `jerarquia` penaliza calcar el índice y
hay un criterio nuevo, `utilidad_objetivo`. Se añade además una medida DETERMINISTA, sin juez:
cuántas ramas son literalmente un capítulo. Validada contra los runs históricos, donde caza el
7/8 de Pro Git y da 0 en los mapas temáticos. Y el artefacto guarda ahora las viñetas que
entraron al reduce: sin eso no se podía saber si un rótulo malo venía de la extracción o se lo
inventaba el árbol — se estaba deduciendo por la forma de las mayúsculas.

De paso: "Cubierta" aparecía como rama porque el filtro de accesorios conocía "portada" y
"cover" pero no el nombre que usan muchos EPUB en español (se añaden cubierta, sobrecubierta,
contracubierta, contraportada); y las viñetas sin ancla dejan de pasar al mapa — no se pueden
citar ni ampliar, se agrupaban bajo una rama basura "General", y por ahí se coló un "- Relat"
cortado hasta el mapa final.

---

## 2026-08-04 — La cita del agente vuelve a resaltar la frase

Pinchabas una cita `[[aN]]`, el libro saltaba al pasaje y no se destacaba nada. El resaltado
llevaba escrito desde v5 de la segmentación y nunca funcionó: el CFI del ancla era degenerado.

`range.selectNodeContents(el)` deja los extremos del rango en el ELEMENTO, con offsets que
son índices de hijo; `cfiFromRange` de epub.js los emite tal cual como offsets de CARÁCTER.
Un `<p>` con tres hijos daba `,/1:0,/1:3` — "los tres primeros caracteres" — y un `<p>` cuyo
primer hijo era un `<span>` o un `<a>` daba un rect de ancho **0**. De ahí que la navegación
pareciese correcta (el inicio del rango sí cae en el bloque) y el subrayado no se viese.

Ahora el rango se ancla en el primer y el último nodo de TEXTO del bloque, donde el offset ya
es de carácter: el CFI cubre el pasaje entero (`,/1:0,/3:413`) y el resaltado pinta los siete
rects del párrafo en vez de uno vacío. `SEG_VERSION` sube a 6, así que los libros ya
segmentados se re-segmentan solos al abrirlos — con el coste habitual de esa subida: los
artefactos guardados (resúmenes, mapas) quedan invalidados y se regeneran.

El test de regresión mide el **ancho pintado**, no el string del CFI: el bug producía un CFI
sintácticamente válido que habría pasado cualquier aserción sobre su forma.

## 2026-08-03 — El mapa mental deja de ser una imagen (P14 F3-F6)

El mapa se generaba bien y se veía mal. Estaba en el sitio equivocado del reparto: el
contenido (map-reduce con esqueleto del TOC, fallback por capítulos, citas ancladas) llevaba
dos iteraciones de trabajo, y el render seguía siendo el primero que se escribió. Cuatro
fases, de la más barata a la más diferencial.

**El export ya se ve como la pantalla.** El bug más caro del artefacto que existe para
publicarse: el PNG salía en la fuente del sistema. Un SVG cargado como `<img>` —que es
exactamente como se rasteriza— es un documento aislado y no puede pedir NINGÚN recurso
externo, tampoco fuentes; Inter está self-hosted, así que nunca llegaba. Ahora se embebe como
`data:` URI dentro del propio SVG (`js/ui/svg-fonts.js`), con dos efectos: el PNG es idéntico
a lo que se ve, y el `.svg` descargado es autónomo en una máquina que no tenga Inter.
El export lleva además **pie con procedencia** (título · autor · BookReader): un mapa
posteado sin atribución no devuelve a nadie, y P14 existe justamente como artefacto de
marketing. Se suma "Compartir" nativo en móvil, el mismo camino que la tarjeta-cita.

**Contraste y tema.** La paleta de ramas eran tonos 500 con texto blanco encima: `#22c55e`
daba 2.2:1 y `#f59e0b` 2.1:1, contra el 4.5:1 que pide AA. Se sube a tonos 700 —todos pasan—
y `contrastInk()` elige tinta por luminancia como red de seguridad si alguien toca la paleta.
El fondo `#faf8f3` y la tinta `#2b2b2b` estaban clavados en el código: en tema oscuro el
modal mostraba un parche crema. Ahora la pantalla sigue al tema y el export fuerza el papel
de marca, que es lo que se quiere al publicar.

**Medida real y anticolisión.** Se medía el texto con `CHARW = 8` fijo y Inter es
proporcional: `iiii` y `WWWW` daban la misma píldora. Ahora se mide con `canvas.measureText`
(cacheado, invalidado cuando `document.fonts.ready`). Y la anticolisión solo cubría las
hojas: las ramas iban a un radio FIJO de 210 con el ángulo medio de sus hojas, así que dos
ramas de una hoja cada una salían superpuestas. El radio de cada anillo sale ahora de la
CUERDA que piden sus vecinos reales —que es lo que colisiona, no el arco; por eso el fallo
antiguo aparecía cerca del eje vertical—. Las ramas se dibujan curvas y con grosor
decreciente hacia la hoja (la regla de Buzan que separa un mapa mental de un grafo): son
polígonos cerrados, porque un `stroke-width` constante no puede afinar.

**De imagen a herramienta.** Zoom (rueda y pinza, conservando el punto bajo el cursor), pan
por arrastre, y **plegado** de ramas: plegar no oculta píxeles, convierte el nodo en hoja del
árbol visible y el reparto angular se recalcula sin sus hijos, así que el mapa se despeja de
verdad; la píldora anuncia cuántos esconde. El detalle de un nodo pasa a un panel propio:
el `<title>` nativo de SVG **no existe en táctil**, o sea que en el móvil —siendo esto una
PWA— la cita del pasaje era sencillamente invisible. Los nodos son ahora focusables, con
`role="button"` y activación por teclado; antes eran `<g>` con `cursor:pointer`, inertes para
el tabulador y para un lector de pantalla.

**Profundidad bajo demanda.** El esquema del reduce no admitía nietos: un libro entero en dos
niveles es un índice, no un mapa. En vez de subir el cupo inicial —más coste, más saturación,
peor lectura— se añade **Expandir** sobre una hoja: una llamada acotada a los pasajes de su
subárbol que añade un tercer nivel solo ahí. Solo se aceptan subconceptos **citados** con un
ancla que exista entre los pasajes enviados: un nieto sin cita es justo lo que no puede
llevar un mapa que se publica, porque parece contenido del libro sin serlo. El mapa expandido
reemplaza al artefacto (`Jobs.update` / `DB.updateArtifact`) en lugar de crear una versión
nueva en el historial. Y desde el mismo panel, **Preguntar** siembra el chat con el nodo y su
pasaje adjunto — la pregunta queda escrita, no enviada, para poder ajustarla antes de gastar
una llamada.

La geometría vive ahora en `js/ai/mindmap-render.js`, separada de la orquestación: es pura
(árbol → SVG, sin red ni IndexedDB) y se testea sola.

**Corrección el mismo día, sobre uso real.** Un mapa de *Los últimos días incas* destapó dos
fallos que los tests no cubrían. El primero: seguía habiendo solapes, porque la anticolisión
analítica solo compara vecinos del **mismo anillo** —una hoja podía aterrizar encima de su
propia rama— y porque el `stagger` supone que separar radialmente basta, lo cual es falso
cerca del eje vertical, donde el radio va en vertical y las píldoras chocan en horizontal. Se
añade una pasada de relajación que empuja hacia fuera hasta que no queda ningún par
superpuesto, moviendo **solo el radio**: las aristas siguen siendo radiales y el orden angular
—que es la jerarquía— no se toca. El caso real está congelado como test.

Con los solapes fuera quedó a la vista el problema de percepción: repartir las hojas de
corrido por todo el círculo daba densidad uniforme pero mezclaba ramas contiguas, y el mapa
se leía como una maraña aunque no hubiera un solo solape. Ahora cada rama recibe un sector
proporcional a sus hojas y las aprieta dentro dejando una **calle** hasta la vecina, así que
cada rama se lee como un bloque.

El segundo fallo era mío y bien tonto: `.mm-canvas svg { width: 100% }` alcanzaba también a
los iconos del panel de detalle, que vive dentro del lienzo — salían inflados al ancho del
mapa y las etiquetas cortadas. La regla pasa a hijo directo (`.mm-canvas > svg`), y el panel
cuelga ahora del escenario y no del lienzo, que tiene `overflow: hidden` y habría recortado el
detalle de cualquier nodo pegado al borde.

**Y una tercera, la peor de las tres.** Reabrir un mapa ya generado entra por `renderResult`
sin pasar por el setup, que era el único sitio que construía el índice de pasajes. Tras
recargar la página eso dejaba `allPassages()` vacío, y el mapa perdía en silencio justo lo que
lo distingue de un dibujo: el detalle salía sin la cita del libro y "Expandir" respondía *"este
punto no tiene pasajes que ampliar"* en **todos** los nodos. Ahora `renderResult` asegura el
índice —es idempotente y barata— y el caso queda cubierto por un test que recarga y reabre el
artefacto guardado. De paso, el respaldo de "Expandir" para nodos sin cita propia (los que
salen del fallback por capítulos) acumulaba en un conjunto que nunca se rellenaba, así que solo
veía a los hijos directos en vez del subárbol del padre.

**"Expandir" tampoco ampliaba, por dos motivos y ninguno era el prompt.** La llamada salía con
`maxTokens: 1200` — cuando a veinte líneas de ahí, el reduce del árbol documenta que un modelo
de razonamiento gasta miles de tokens *pensando* antes de emitir el JSON y por eso usa 5000.
Con el cupo agotado no llegaba JSON y esto respondía "no se encontraron subconceptos". Y el
contexto era un radio fijo de 2 vecinos, que en cronologías y listas —donde cada pasaje es una
línea suelta— son cinco frases para extraer 2-4 subconceptos. El radio crece ahora hasta un
suelo de tokens o hasta que el capítulo se acaba. Además los dos fracasos posibles (el modelo
no devuelve nada / lo devuelto no se sostiene en el texto) dejan de compartir mensaje: tienen
arreglos distintos y confundirlos hacía indistinguible un fallo de cupo de un límite real del
pasaje. Se añade el test de "Expandir" que faltaba —comprueba que un subconcepto con ancla
inventada se descarta y que la expansión persiste al reabrir—, aunque cubre el filtrado y la
persistencia, no el presupuesto de tokens: con el LLM stubbeado la respuesta llega entera.

`CACHE_NAME` del service worker sube a v112. Se había quedado sin subir, y sin eso `activate`
no purga el cache anterior: quien ya tuviera la app instalada nunca habría precacheado los dos
módulos nuevos, rompiendo el mapa sin red.

---

## 2026-08-03 — Organizar la biblioteca sin carpetas

Las estanterías se quedaban cortas y la salida obvia era anidarlas. **No se han anidado**, y
la razón es que una estantería nunca fue una carpeta: `book.shelfIds` es un array desde el
primer día, un libro está en varias a la vez. Sobre un modelo N:N la jerarquía no significa
nada por sí sola —¿un libro de "Técnico/ML" sale al filtrar "Técnico"?— y un `parentId`
además rompe el sync: el merge es LWW por registro, así que dos dispositivos moviendo X bajo
Y e Y bajo X producen un **ciclo** al fusionar, y habría que detectarlo y repararlo en cada
carga. Hoy cualquier resultado del merge es un estado válido, y eso vale más que la
jerarquía.

Tres cosas en su lugar, todas en el nuevo `js/library/shelves.js` (lógica pura: la comparten
el rail, los contadores y los ámbitos de repaso).

**Cruzar estanterías.** El filtro pasa de un valor a un conjunto: ⌘/Ctrl+clic en el rail
añade en vez de reemplazar, y un conmutador decide si se piden los libros que están **en
todas** (intersección, por defecto) o **en alguna**. Esto es lo que la gente quería casi
siempre al pedir jerarquía: "Técnico ∩ Pendientes". Los chips bajo el título hacen visible
qué se está cruzando y permiten deshacerlo en táctil, donde no hay modificador (ahí se
añade desde el menú de la estantería).

Cada entrada de la selección es una FILA del rail, no un id: una rama con hijas son varios
ids que valen como UNA condición. Guardarlos sueltos habría hecho que cruzar "Técnico" con
otra estantería en modo Y pidiera los libros que están en la rama y en todas sus hijas a la
vez: casi siempre vacío.

**Estanterías inteligentes.** Una estantería con `rule` no guarda miembros, los calcula:
estado, formato, autor, título, antigüedad y "en alguna de estas estanterías". El coste que
duele en una biblioteca no es la falta de niveles, es el archivado manual. La regla solo
admite campos **sincronizados** del libro a propósito: una sobre "abierto por última vez" o
sobre si el fichero está descargado daría un contador distinto en cada dispositivo. Y como
una regla solo puede apoyarse en estanterías manuales, la recursión —y con ella los
ciclos— tampoco existe por aquí. Valen como ámbito de repaso sin caso especial, porque la
pertenencia se resuelve en un único sitio.

**Jerarquía por el nombre.** "Técnico/ML" se pinta bajo "Técnico" y el padre arrastra a sus
hijas al filtrar y al contar. Si el tramo intermedio no existe como estantería, sale como
grupo (no se puede renombrar ni borrar: no es nada). Un ciclo es imposible por construcción
—un string no puede ser prefijo propio de sí mismo— y mover una rama es renombrar, que el
merge ya sabe fusionar. Es lo que hacen las etiquetas de Gmail y Obsidian. Más un `order`
para colocar a mano entre hermanas, y `formBox()` en `ui/dialog.js` (formulario corto en
modal) para editar la regla.

Al borrar una estantería se limpia también de las reglas que la citaban: si no, quedaría
filtrando por un id fantasma, sin miembros posibles y sin forma de verlo desde la UI.

---

## 2026-08-01 — La sesión de repaso, sobrevivible (P24 · F1–F4)

Cuatro arreglos de la misma pregunta: por qué no hay una segunda sesión. Ninguno usa el
LLM ni cambia el esquema.

**El orden de la cola era el del mazo.** `open()` encolaba todo lo vencido recorriendo
mazos y tarjetas en orden: con tres mazos de 30 son 90 tarjetas el primer día, agrupadas
por capítulo, y con los cloze del mismo pasaje pegados —cantándose la respuesta el uno al
otro—. Ahora `buildQueue()` (pura, testeada con un rng inyectado) recorta las tarjetas
NUEVAS a un tope, baraja y separa las hermanas por `src`. El tope sale en Ajustes →
Aplicación (20 por defecto, 0 = sin tope) y **solo toca a las nuevas**: lo ya empezado vence
hoy porque lo decidió el scheduler, y aplazarlo es justo lo que rompe la programación. Las
que no entran no se pierden: la pantalla de fin ofrece seguir con ellas.

P20 decidió conscientemente no capar la cola ("cambia el scheduling de todas las
superficies") y dejarlo en que el botón **dijera** cuántas encolaba. Anunciar 90 no evita
las 90.

**Deshacer.** Las notas están en las teclas 1-4 y se persisten tras cada tarjeta: un
"fácil" mal pulsado mandaba la tarjeta a meses y no había vuelta atrás. Pila de 30 y tecla
`Z`. Se guarda la cola entera y no solo el `srs` de la tarjeta, porque "otra vez" la
re-encola: restaurar solo el estado dejaría una repetición fantasma dando vueltas.

**Arreglar la tarjeta donde se descubre que está mal.** Es el que más cambia el producto y
el que solo tiene sentido aquí: las tarjetas las escribe un LLM, así que un porcentaje son
malas —ambiguas, con dos preguntas dentro, con una respuesta que no está en el pasaje— y el
único momento en que eso se ve es repasándolas. Hasta ahora la única salida era cerrar la
sesión, abrir el Studio, el modal, el mazo y la vista de revisión; con la sesión ya perdida.
Ahora hay editar / suspender / borrar en la cabecera del repaso, disponibles **con la
tarjeta boca abajo**: una tarjeta mala se reconoce muchas veces desde el frente.

Y con eso el leech empieza a significar algo. `lapses` se contaba desde P10 y no se usaba
nunca —irónicamente el `.apkg` que exportamos sí configura `leechFails: 8`, así que Anki
protegía al usuario de nuestras tarjetas mejor que nosotros—. A los 8 fallos aparece un
aviso que dice lo que casi siempre es cierto: **que la tarjeta está mal formulada, no que
el tema sea difícil**. No suspende sola; ofrece el arreglo, que es lo que hace falta.
Suspender no es un viaje de ida: la revisión del mazo las marca y las reactiva.

**Regenerar un capítulo creaba un mazo paralelo.** El anti-duplicados (`prevFronts`) solo
actúa dentro de una generación, así que la segunda pasada dejaba dos copias compitiendo en
la misma cola diaria y el lector repasaba dos veces lo mismo sin saber por qué. Si ya hay
mazo de ese alcance y tipo, el setup ofrece —marcado— añadirle solo lo nuevo: sus frentes
entran en el prompt desde el primer trozo (evitar el duplicado es más barato que
descartarlo) y lo que aun así se repita se filtra por frente normalizado.

De ahí sale un caso que antes era imposible: **generar y que no salga nada nuevo**. Con un
mazo nuevo eso es un fallo ("el modelo no devolvió tarjetas"); ampliando uno es un final
legítimo y frecuente, porque le hemos pasado sus propios frentes como "no repitas esto".
Ahora se dice con un aviso, no con un error.

**Un detalle de sync que habría costado caro:** `sameCard()` decide si una tarjeta cambió
para sellarle `updatedAt`, y lo que no se sella lo pisa el otro dispositivo. No miraba
`suspended` (ni `deleted`), así que suspender en el móvil se habría deshecho solo al
sincronizar — el tipo de bug que solo aparece con dos dispositivos y nunca en local.

## 2026-08-01 — "Toda la página" tenía que devolver al chat también al fallar

Agujero abierto por la unificación de arriba, del mismo día. `explainView()` (el alcance
"página entera") se escribió cuando colgaba de un botón del composer, con el panel abierto:
sus dos returns tempranos —turno en curso, o página aún sin renderizar— solo dejaban un aviso
de estado, y el aviso se veía porque el panel estaba delante.

Al pasar a llamarse desde el overlay eso dejó de ser cierto: `pickZone()` cierra el panel para
no tapar la página. Por esos caminos el usuario se quedaba sin overlay, sin panel y con el
aviso escrito dentro de algo que no ve — pulsar "Toda la página" no hacía nada visible. Ahora
`setOpen(true); showView('chat')` es lo primero de la función, antes de cualquier return, que
es el orden que ya seguía `onPick` para el recorte.

Cubierto en `pdf.spec.ts` forzando el fallo (se quita el canvas antes de pulsar). El test
comprueba `body.ai-open`, no la visibilidad del panel: el panel siempre está en el DOM y solo
se traslada fuera de pantalla, así que "visible" no distingue abierto de cerrado — la primera
versión del test pasaba con y sin el arreglo justo por eso.

## 2026-08-01 — "Ver" y "Zona" eran un botón con dos modos

En PDF había dos botones de visión en el composer. Compartían las mismas puertas
(`visionReady()`), el mismo destino (`pendingImages` → composer → `deliverVision`) y el mismo
render de adjuntos; la única diferencia era el ALCANCE: página entera o recorte. Y sus
resultados se excluían entre sí, hasta el punto de que el código tenía que reconciliarlos a
mano ("una captura de página entera y unos recortes no se mezclan"). Dos botones que producen
cosas mutuamente excluyentes son un botón con dos modos.

Ahora hay un solo botón que abre el overlay de recorte, y el alcance se elige allí: arrastrar
marca una zona, y un botón **"Toda la página"** en la barra de ayuda adjunta la página entera.
Es el patrón de la captura de pantalla del sistema —un punto de entrada, el modo se decide
dentro— y pone la decisión donde el usuario está mirando: la página, no el composer antes de
haberla visto. De paso libera un hueco en una botonera que en móvil ya iba tan justa que hubo
que dejar el micro sin etiqueta.

`onWholePage` es OPCIONAL en `region-select.js`: sin ese callback el botón no se pinta, así
que el módulo sigue sin saber quién lo usa (y sigue valiendo para rasterizar un EPUB algún día).

**El coste, sin maquillar:** la página entera pasa de un clic a dos. No se resuelve haciendo
que un toque simple valga como "toda la página", porque el toque sin arrastre cancela a
propósito (ver `region-vision.spec.ts`) y cambiarlo haría adjuntar páginas sin querer cada vez
que se falla un arrastre.

## 2026-08-01 — Parar el dictado se hace en la propia barra

Para terminar de dictar había que volver a pulsar el botón del micro. El problema es dónde
está ese botón mientras grabas: la barra de grabación **sustituye al textarea**, así que miras
a la barra, y el micro se queda en la botonera del composer enseñando todavía un icono de
micro. La prueba de que el hueco existía es que había una pista de texto —"Pulsa el micro para
terminar"— cuyo único trabajo era explicar el gesto; y con el motor del proveedor esa pista
**se ocultaba** para dejar sitio al vúmetro, así que ahí no quedaba ninguna indicación.

Ahora la barra lleva su propio botón de parar a la derecha, en acento y con ✓: destructivo
(papelera) a un extremo, confirmar al otro. Hace exactamente lo mismo que el micro —con el
motor del proveedor, cerrar y transcribir—, así que el chat y el modo Feynman lo heredan sin
tocar nada. El botón del micro sigue alternando: quien ya lo tenía aprendido no pierde nada.
La pista de texto sobra y se retira (también su cadena de i18n).

Test en `mic-chat.spec.ts`: el botón de la barra termina la grabación, transcribe (1 llamada,
a diferencia de la papelera, que es 0) y devuelve la UI a reposo.

## 2026-08-01 — Tu pregunta aparece al pulsar Enviar, no cuando contesta la red

Enviabas un mensaje y el chat se quedaba igual que antes de pulsar durante varios segundos.
Como `send()` vacía el textarea al momento, la lectura natural era que el mensaje no había
salido o se había borrado, y el remedio del usuario es reescribirlo o volver a enviar.

La causa: en `deliver()` la burbuja del usuario se pintaba **después** de la reescritura de
consulta (IA7, que es una llamada al proveedor) y del retrieval. O sea, el eco de lo que
acabas de escribir dependía de la red. Medido con 1,2 s de latencia simulada: **1577 ms**
hasta ver la propia pregunta. Con un proveedor real y un libro grande, más.

Ahora se pinta antes de cualquier `await`, nada más reservar el turno: **249 ms**, y ese resto
es el clic del test. La persistencia (historial + IndexedDB) no se toca —sigue después del
guard de contexto grande—, y si ese guard cancela el turno la burbuja se retira, así que no
queda una pregunta huérfana en el chat.

Test de regresión en `panel.spec.ts`: el stub tarda 2,5 s por llamada y se exige que la
burbuja aparezca en menos de 1,5 s, de modo que no puede pasar si vuelve a depender de la red
(verificado: sin el arreglo mide 3069 ms y falla).

## 2026-08-01 — La hoja solo se dibuja si hay escritorio de sobra

La página como objeto (F1, ayer) pintaba el fondo del viewport con `--desk` siempre que hubiera
un EPUB abierto en pantalla ancha. Con el "Ancho de columna" cerca del máximo (1120px en una
ventana de 1300) el margen se queda en ~94px por lado: a esa escala el gris deja de leerse como
un escritorio y se lee como una franja gris pegada al borde. El margen ya existía antes —lo pone
`sizeContainer()`—, pero era invisible por ser blanco sobre blanco; lo que hizo F1 fue darle color.

Ahora `sizeContainer()` mide el margen real contra el viewport y marca `.has-desk` solo a partir
de 120px por lado; el fondo del escritorio, las esquinas y la sombra cuelgan de esa clase. Por
debajo del umbral la página vuelve a ir a sangre, como antes de F1. El efecto de hoja aparece
donde funciona (columna estrecha, pantalla ancha) y desaparece donde estorbaba.

Comprobado en cuatro configuraciones (1308/1120 → no · 1308/720 → sí · 1440/720 → sí ·
1100/1000 → no) y de paso queda medido que el contenedor va **centrado**: los márgenes salen
iguales a ambos lados en todos los casos.

## 2026-07-31 — La barra del agente cabía a la fuerza: ＋ y ↥ bajan al menú

Dos defectos en la cabecera del panel del agente, uno visible y otro medible.

- **El tirador del bottom-sheet se colaba en escritorio.** `#ai-sheet-grab` solo tiene estilos
  dentro de `@media (max-width: 767px)`, así que por encima de ese ancho el `<button>` se
  pintaba con el estilo por defecto del navegador —379×4px con borde `2px outset`— y se veía
  como dos rayas sueltas sobre la barra. Ahora está oculto por defecto y la media query móvil
  lo vuelve a mostrar.
- **Seis controles no caben en 380px.** Presupuesto real: 351px útiles − 144 de iconos (＋ ↥ ⚙ ✕)
  − 40 de separaciones = 167 para el chip de perfil y el selector de conversación, que necesitan
  unos 210. El flex hacía lo único que podía: truncar el perfil a "Calí…" y aplastar a cero la
  etiqueta del selector, que es precisamente lo que dice de qué conversación se trata — quedaba
  un círculo con una burbuja dentro. Ningún ajuste de `flex` arregla eso; sobraba un control.
  **Nueva conversación** y **Exportar** son acciones DE la conversación y el menú del selector ya
  listaba "Nueva conversación…", así que los dos iconos se bajan ahí. Medido después: perfil
  completo (85px) y etiqueta visible (95px), sin desbordar.

`export.spec` pasa por el menú y `panel.spec` comprueba que los dos iconos ya no están en la barra.

## 2026-07-31 — La página como objeto, el índice con jerarquía y el pie con capítulo

Revisión de UI a partir de una crítica externa. De ocho propuestas se aplican cuatro; las otras
cuatro se descartan o quedan pendientes de decisión, y el porqué está abajo.

- **La página se lee como una hoja.** `sizeContainer()` ya limitaba el contenedor al ancho de
  columna en escritorio, pero el viewport usaba el mismo color que la página, así que el libro se
  fundía con el cromo. Ahora el viewport es el "escritorio" (`--desk`) y el contenedor lleva
  fondo, radio y sombra. `--desk` se **deriva** de `--page-bg` con `color-mix`, así funciona igual
  en claro, oscuro, sepia y con cualquier tinte de papel sin una tabla de colores paralela. Solo
  ≥1001px (por debajo la página va a sangre y una tarjeta robaría línea de lectura) y nada de esto
  toca el TAMAÑO del área de lectura: un inset vertical repagina el EPUB y desincroniza la burbuja
  de la barra de progreso con el salto real (lo pilló `progress-scrub.spec`).
- **El índice tiene tres niveles, no uno.** Era una lista plana donde la única señal de jerarquía
  era la sangría. Ahora: cabecera de grupo (entrada con subentradas, clase `has-sub`), capítulo y
  subentrada con punto guía, y aire entre grupos. El DOM no cambia —todo siguen siendo `<a>`—, así
  que la marca de sección actual, la atenuación por relevancia y sus tests siguen igual.
- **El pie dice dónde estás.** Antes: página, % y tiempo restante. Ahora el **capítulo** es la
  información primaria y las cifras van juntas, atenuadas y en tabular-nums. El capítulo lo pone
  `markCurrentToc()` reusando la entrada que ya resuelve para el índice: no hay un segundo cálculo
  que pueda desincronizarse. Barra a 3px (la zona de pulsación no se encoge).
- **Movimiento.** Fundido corto al renderizarse un capítulo nuevo (excluye giro de pantalla y
  swipe, que ya tienen su animación), entrada escalonada del índice, y curva de salida suave
  (`--transition-panel`) en drawers y panel del agente — con el lector empujando a la vez, que
  antes saltaba de golpe por la derecha. Todo anulado bajo `prefers-reduced-motion`.

**Descartado:** las citas con borde izquierdo verde (contradice el principio 6 de `DESIGN.md`, y
el barrido que lo implantó es de este mismo día) y reducir los iconos de la barra superior (ya son
cuatro más el logo, y el modo inmersivo los oculta). **Pendiente de decisión:** reservar el verde
para IA/selección/progreso, que choca con "un solo acento en todos los componentes", y convertir
el panel del agente en un *reading companion* con conceptos y preguntas del capítulo actual.

## 2026-07-31 — Fuera las barras de acento laterales

Barrido completo: ninguna superficie marca estado con un `border-left`/`box-shadow inset` de
acento pegado al borde (principio 6 de [`DESIGN.md`](DESIGN.md)). Ocho sitios reescritos con
fondo, color y peso:

- **Fichas de subrayado**: el color ya no vive en la barra sino en el fondo de la ficha
  (`--hl-color` + `color-mix`), que es justo lo que es — una marca de rotulador. Se lee mejor
  el color que antes, en claro y en oscuro.
- **Citas del agente y pasaje del repaso**: superficie propia, cursiva y texto atenuado.
- **Toasts**: aro completo de 1px (verde/rojo) en vez de barra.
- **Chip de referencia, tutor Feynman, campos de cognición**: ya tenían fondo de acento; la
  barra solo sobraba.

Los `border-left: 1px` que separan botones adyacentes se quedan: son divisores estructurales,
no marcas de estado.

## 2026-07-31 — El índice marca dónde estás

Abrías **Contenido** y el índice era una lista muerta: ninguna pista de por dónde ibas, así que
tocaba contar capítulos o cotejar el número de página con el del pie. Ahora la sección actual va
marcada (fondo de acento + barra a la izquierda, `aria-current="location"`) y el índice se
desplaza para dejarla a la vista al abrir el sidebar o al volver a la pestaña.

En EPUB se resuelve por el href del spine actual: se marca la sección que contiene lo que se lee
(si un fichero trae varias subsecciones se marca la que las engloba, no se adivina el anclaje). En
PDF, la última entrada del outline que empieza en la página actual o antes. La marca se mantiene
viva mientras se lee con el sidebar abierto, y gana a la atenuación por objetivo del agente: da
igual lo poco que importe el capítulo, si es donde estás tiene que verse.

Nuevo test determinista `tests/toc-current.spec.ts` (una sola entrada marcada; saltar mueve la marca).

## 2026-07-30 — Tests contra modelos reales: EV1 estaba roto, y ahora hay contrato de proveedor

**EV1 llevaba tiempo sin poder correr.** Las dos baterías de evals morían siempre en el mismo sitio:
`page.fill('#ai-input')` esperando 30 s a un elemento que existe pero no se ve. La causa: los
artefactos se abren desde la pestaña **Studio** y el panel se queda en esa vista; `#ai-input` vive
en `#ai-view-chat`, que es `display:none` mientras Studio está activa. El arnés nunca se actualizó
cuando los lanzadores se movieron del toolbar al Studio. Y como los `@eval` no corren en `npm test`,
**nadie se enteró**: todo el aparato de medición de calidad (comparar modelos, validar prompts)
llevaba parado sin avisar.

Arreglado, y con un **guard determinista** en `npm test` que fija el invariante que faltaba: desde
Studio el chat no es escribible, y vuelve a serlo al volver a Chat. Verificado con un run real
contra nan: **2/2 baterías, 17,2 min, 6/6 turnos de chat respondidos** (antes moría en el primero).

**Nuevo: contrato con el proveedor** (`npm run test:provider`, @live). Verifica contra la API real
las afirmaciones sobre nan que vivían como comentarios y sostienen ADRs enteros: streaming SSE,
tool-calling del principal, tool-calling del lite, visión, concurrencia y `/models`. La regla que lo
hace viable: **se afirman capacidades, nunca contenido** — "devolvió un `tool_call`", no "la
respuesta menciona X" (eso ya lo mide el juez de `@eval`). Imprime una matriz y la vuelca a
`evals/runs/provider-contract.json`. Ver [ADR-030](DECISIONS.md#adr-030).

**Y ya ha encontrado algo: nan acepta peticiones concurrentes** (12/12 en 3 rondas de 4). La premisa
de [ADR-027](DECISIONS.md#adr-027) ya no se sostiene y `concurrent: true` daría paralelismo gratis.
No se ha tocado: afecta a todas las llamadas del proveedor por defecto y es una decisión de
producto. Queda anotado en la matriz.

También: el golden de IA7 tenía **una ruta absoluta al Downloads de una máquina concreta**; en
cualquier otra se saltaba en silencio y parecía que había pasado. Ahora busca en
`evals/fixtures/ddia.pdf` (o `GOLDEN_BOOK=`) y **avisa por consola** si falta.

---

## 2026-07-30 — Agente: el chat deja de esperar, la expansión entiende el idioma, y los modelos se pueden probar

Tres mejoras del agente, la primera bastante más grave de lo que parecía.

**1 · El chat iba encolado detrás de los trabajos en segundo plano.** `llm.js` serializaba *todas*
las llamadas de la app, porque nan rechaza concurrencia contra la misma key. Pero un resumen es un
map-reduce de muchas llamadas: preguntarle algo al agente durante esa generación encolaba la
pregunta detrás de **todos** los trozos pendientes. `jobs.js` prometía "puede seguir leyendo" —
cierto— pero el agente quedaba inutilizable durante minutos sin explicación visible. El código ya
tenía el argumento escrito: `transcribe` estaba fuera de la cola porque *"el usuario espera con el
modal delante"*. El chat es **la** interacción donde el usuario espera mirando.

Ahora la cola tiene dos carriles: lo interactivo adelanta a lo de fondo. No hay preempción (una
llamada en vuelo se termina; abortarla desperdicia tokens y deja el artefacto a medias), así que lo
que se gana es no esperar a los trozos **que faltan**. Además el límite de concurrencia pasa a ser
**por proveedor**: era una restricción de nan aplicada a todo el mundo, y en OpenAI/Groq/OpenRouter
ya no se serializa. Sin declarar → se serializa, así que ningún BYOK personalizado empeora.
Ver [ADR-027](DECISIONS.md#adr-027).

**2 · La expansión de consulta ahora la decide el idioma.** IA7 solo expandía cuando no se nombraba
capítulo. La medición de su fase F2 decía otra cosa: mismo idioma, BM25 crudo ya da 6/6 y la
expansión no aporta; **cruzando idiomas (ES→EN), 0/5 → 4/5**. Y el cruzado es el caso real: se leen
libros técnicos en inglés y se pregunta en español. Cruzando idiomas BM25 no tiene *nada* que
emparejar — da igual lo explícita que sea la intención. Así que el idioma manda sobre el resto del
gate. `detectLang` se muda a `retrieval.js` (ahora tiene dos consumidores) y hay un
`Retrieval.indexLang()` cacheado, medido sobre una muestra repartida del libro porque las primeras
páginas mienten sobre el idioma del cuerpo. Ver [ADR-028](DECISIONS.md#adr-028).

**3 · Botón «Probar» en cada slot de modelo.** Los cuatro slots son texto libre (nan bloquea
`/models` por CORS), y un id mal escrito no se notaba al guardar: se notaba mucho después y en otro
sitio — `hasVision()` solo mira que la cadena no esté vacía, así que un typo dejaba "Explicar lo que
veo" aparentemente activado y fallando al usarlo. Cada slot se prueba con la llamada mínima **del
tipo que le corresponde**: texto, imagen de 1×1 para visión, WAV de silencio para transcripción.
Con los valores del formulario, antes de guardar. Y al probar "Modelo rápido" en blanco, resuelve el
que se usaría de verdad y **dice cuál es**. Ver [ADR-029](DECISIONS.md#adr-029).

---

## 2026-07-30 — PDF: color de papel (tintes + modo Noche)

El PDF era **la única superficie de la app que ignoraba el tema**: el contenedor se teñía pero la
página seguía blanca, así que leer de noche en tema oscuro era un folio deslumbrando dentro de un
marco negro. Nuevo ajuste **Papel (PDF)** en la pestaña Ajustes, con `auto` (sigue al tema) por
defecto: claro → blanco, sepia → crema, oscuro → noche.

Debajo hay **dos mecanismos**, no uno:

- **Tintes claros** (crema, sepia, gris): capa en `multiply`. Multiplicar solo puede oscurecer, que
  es justo lo que hace falta — el papel se tiñe y la tinta, ya negra, no se mueve.
- **Noche**: `invert` + `hue-rotate` + `contrast` sobre los canvas. Un tinte negro **no** vale:
  multiplicar por negro deja la página entera en negro, tinta incluida. Por eso «Noche» va separada
  en la UI y no como un color más.

Todo el pintado es **CSS sobre un único atributo** (`data-pdf-paper`, que resuelve `settings.js`).
`pdf-reader.js` no se toca: el cambio es instantáneo, no vuelve a pdf.js y no re-rasteriza nada, así
que el zoom sigue siendo compositor puro (ADR-019/025). Y como el bitmap no se altera, **el agente de
visión sigue recibiendo la página real**, sin teñir ni invertir — hay test que lo compara byte a byte.

Detalles que no se ven pero se notan: los subrayados conmutan de `multiply` a `screen` en noche (con
`multiply` sobre papel negro habrían desaparecido); el `hue-rotate` evita que los diagramas azules
salgan naranjas; y `theme: system` ahora reacciona en caliente al modo del sistema, sin recargar.

Contrapartida asumida y **avisada en la propia UI**: en Noche las fotos y los escaneados en color
salen en negativo. No tiene arreglo barato y ya estaba anticipado en PDF5. Ver
[ADR-026](DECISIONS.md#adr-026).

---

## 2026-07-30 — PDF: capa de detalle a zoom alto (y −64% de memoria en canvas)

Cerrada la consecuencia que ADR-019 dejó abierta: la nitidez dependía de un único canvas por
página que tenía que servir para todo el rango de zoom (1..6). Costaba **~40 MB por página** y
aun así, más allá de ~2,5× (en escritorio ~1,5×, donde el tope de backing recortaba), figuras,
tablas y fórmulas —lo único por lo que se amplía— salían blandas.

Ahora hay **dos capas**, como MuPDF/PDF.js:

- **Base** más barata (`OVERSAMPLE` 2.5 → 1.5, `MAX_BACKING_PX` 3800 → 3000). Sigue siendo la
  página entera y **nunca se retira**, así que no hay hueco en blanco en ningún momento.
- **Parche de detalle**: al quedarse quieto (220 ms tras zoom o paneo) se rasteriza **solo el
  trozo visible** a la resolución exacta del zoom y se superpone al base. Acotado por lado y por
  área (~18 MB), así que **su memoria no crece con el zoom**.

El parche vive dentro del `.pdf-scaler` en unidades fit, así que sigue encajando a cualquier zoom
posterior y **no hay que esconderlo durante el pinch**: el gesto sigue siendo compositor puro,
sin tocar pdf.js.

**Medido** (viewport 390×780, dpr 3, modo scroll, 4 páginas montadas): **148,7 MB → 53,5 MB** de
backing de canvas. Y el pico no empeora al ampliar: a zoom 4 y 6, **38,9 MB** con el parche
incluido. Efecto colateral: cada página se rasteriza más rápido → menos placeholders vacíos al
scrollear rápido.

Contrapartida asumida: durante el pinch el preview se ablanda antes que antes (el base es más
barato); se resuelve solo al parar los dedos. Ver [ADR-025](DECISIONS.md#adr-025). Test nuevo en
[`tests/pdf.spec.ts`](tests/pdf.spec.ts): el parche aparece a zoom alto, es más denso que el base,
el base queda intacto, el orden es base → parche → capa de texto (seleccionable), el área está
acotada, y al volver a zoom bajo se suelta.

---

## 2026-07-29 — PDF: ampliar con dos dedos «recargaba» y movía la vista

Reportado: al ampliar con pinch en el móvil, el PDF se recargaba y la vista se descolocaba un
poco. El zoom ya era fluido (canvas oversampleado, sin volver a pdf.js), así que la recarga
venía de otro sitio.

**Tres causas encadenadas:**

1. **El `resize` reconstruía todo.** En móvil la barra de URL se pliega al gestear y emite
   `resize`; el handler hacía `rerender()` completo (vaciar el contenedor + `goTo`), o sea
   recarga y salto al principio de la página. El ajuste **solo depende del ancho**, así que
   ahora un cambio de alto no hace nada.
2. **El hueco entre páginas no escalaba.** Durante el pinch se escala el layer entero, huecos
   incluidos; al hornear volvían a 12px fijos y lo de arriba se recolocaba. Ahora
   `gap: calc(12px * var(--pdf-zoom))`.
3. **El anclaje al foco se calculaba, no se medía.** La fórmula suponía que todo escalaba
   desde el padding, pero ni el padding, ni el centrado del layer, ni los huecos escalan
   igual, y el scroll además se recorta en los bordes: cada desajuste era un saltito. Ahora se
   anota dónde cae el foco dentro de la página ancla y se corrige con la posición **real**
   resultante.

Además, un cambio de ancho real (rotar, abrir el panel) ya no reconstruye: se re-ajustan las
cajas en sitio y se re-rasteriza con **doble buffer** (el canvas nuevo sustituye al viejo ya
terminado), así que la página nunca se queda en blanco.

---

## 2026-07-29 — Móvil: el teclado tapaba el composer del agente

Reportado: al escribir en el chat del agente desde el móvil, el teclado ocultaba la caja de
texto y no se veía lo que se estaba escribiendo.

**La causa:** el panel es `position: fixed` y en iOS el teclado **no encoge el viewport de
layout**. La hoja seguía midiendo `92dvh` anclada a `bottom: 0`, así que su parte de abajo —el
composer— quedaba por debajo del teclado. `dvh` no ayuda: contempla las barras del navegador,
no el teclado.

**La solución:** `visualViewport` sí refleja el área realmente visible. `initKeyboardInset()`
(`js/ai/panel.js`) publica la diferencia como `--kb-inset` y el CSS apoya la hoja sobre el
teclado (`bottom: var(--kb-inset)`) recortándola por arriba (`min(...)`) para no salirse de la
pantalla. Con el teclado abierto se retira el padding del home indicator (lo tapa el teclado) y
el tirador de la hoja. Misma variable en el panel lateral, que cubre el móvil en horizontal.

De propina: el `textarea` sube a **16px** en pantallas táctiles — por debajo de eso Safari iOS
hace zoom al enfocar, que descolocaba el panel por su cuenta.

---

## 2026-07-28 — Feynman: el concepto que la propia app te ofrecía «no estaba en el libro»

Reportado con captura: la pantalla sugería **«Tokenización de texto»**, se pulsaba, y respondía
*«No encuentro ese concepto en el libro»*. Contradicción en la misma pantalla.

**La causa:** las sugerencias se traducen al idioma de la INTERFAZ (el prompt pide los conceptos
`en ${uiLangName()}`), pero localizarlos es **BM25 léxico sobre el texto del LIBRO**. Con la app en
español y el libro en inglés, `"Tokenización de texto"` tokeniza a `tokenizacion` + `texto`, que no
aparecen en ninguna parte. Reproducido sobre pasajes reales en inglés:

```

✗ 0 resultados "Tokenización de texto" ← el chip que ofrecía la app
✓ 3 resultados "Embeddings de token"
✗ 0 resultados "Auto-atención multi-cabeza"
✓ 1 resultados "text tokenization" ← lo mismo, en el idioma del libro

```

Eso explica lo más desconcertante del fallo: **unos chips funcionaban y otros no**. Sobrevivían los
que se escriben igual en los dos idiomas (*token*, *embeddings*); en cuanto el término estaba
traducido de verdad, desaparecía.

**El arreglo: separar lo que se MUESTRA de lo que se BUSCA.** El modelo devuelve ahora
`{"concept":"Tokenización de texto","term":"tokenizing text"}` — `concept` se pinta en el chip,
`term` (las palabras exactas del libro) es con lo que se localiza. Sin `term` se cae al rótulo, que
es el comportamiento anterior: nunca es peor.

- **Red de seguridad para lo tecleado a mano**, que tiene el mismo problema: si no hay resultados, se
  reintenta con la **expansión de consulta de [IA7](BACKLOG.md)** (modelo rápido, traduce y añade
  sinónimos) antes de dar error.
- **Y el mensaje de error deja de mandarte a adivinar:** dice qué concepto ha fallado y avisa de que
  el libro puede estar en otro idioma.
- Las secciones del libro ya vienen en su idioma, así que su término es su propio rótulo.

**Segunda mitad del fallo (mismo día, tras seguir reproduciéndose).** El arreglo de arriba cubría los
conceptos que sugiere el MODELO, pero los chips que fallaban venían de otro sitio: **las hojas del
mapa mental**, que se redactan en el idioma de la interfaz y están **persistidas** de una generación
anterior. Ahí no hay término que valga — ni traducido ni expandido.

Pero esas hojas traen algo mejor que un término: **el ancla `src` del pasaje del que salieron**. Así
que ya no se busca: se va directo a ese pasaje y sus vecinos. La sugerencia arrastra el ancla hasta el
chip (`data-src`) y `locatePassages` la usa **antes** que cualquier búsqueda. Es exacto y no puede
fallar por idioma.

Orden final al arrancar una sesión: **ancla → término del libro → lo escrito → expansión de consulta**.

- **Y el error ya no te borra lo escrito:** al fallar, `renderSetup()` repintaba de cero y dejaba el
  campo vacío, así que había que teclear el concepto otra vez justo cuando el mensaje te pedía probar
  con otras palabras. Ahora lo conserva, con el foco puesto y el texto seleccionado.

## 2026-07-28 — El dictado del modo Feynman deja de morirse a media explicación

Reportado desde el móvil: *"la opción de voz no va bien"*. Al leer `createDictation` había
**cuatro defectos**, y el primero explica el síntoma exacto en Android.

- **El micro se moría en cada pausa y no lo decía.** `continuous = true` **no** impide que el
  navegador termine el reconocimiento tras unos segundos de silencio, y en Android lo ignora casi
  por completo. Explicar algo con tus palabras está lleno de pausas para pensar: el reconocedor
  terminaba, `onend` desmontaba el dictado y el usuario seguía hablando para nadie. Ahora se
  distingue **"ha terminado el reconocedor"** de **"el usuario ha pulsado parar"**: mientras siga
  activo, se rearranca solo.
- **El acumulado vivía dentro del reconocedor.** Cada reinicio crea uno nuevo con su `finalText`
  vacío, así que la corrección anterior habría borrado lo ya dictado en cada pausa. Ahora se acumula
  fuera.
- **Todos los errores eran el mismo error:** el botón se apagaba en silencio. Permiso denegado,
  micro ausente y falta de red ahora dicen qué pasa; `no-speech` y `aborted` dejan de tratarse como
  errores (son pausas: se reanuda). Un `start()` que falla de verdad ya no se confunde con un doble
  arranque.
- **Dictaba en el idioma de la INTERFAZ**, no en el del libro: leer en inglés con la app en español
  metía "attention"/"embeddings" a un reconocedor `es-ES`. Ahora hay un selector ES/EN junto al
  micro, y se recuerda.
- Y el texto dictado ya **no pisa lo que escribes a mano** (la base se recalculaba mal), con
  autoscroll para no perder de vista el final en una explicación larga.

**Cuando el navegador no puede dictar, ahora hay salida.** El dictado del navegador va contra un
servicio externo que puede no estar disponible (sin red, bloqueado por el navegador o por la red del
usuario): eso da un error `network` que no se puede arreglar desde la app. Dos cambios:

- **Un reintento silencioso**: al arrancar, ese error puede ser transitorio. Se le da una segunda
  oportunidad antes de molestar; a la segunda ya se avisa y no se insiste contra un servicio caído.
- **El mensaje deja de ser un callejón**: si el motor del proveedor es posible pero no está
  configurado, el error ofrece **«Abrir Ajustes»** y lleva directo al campo del modelo de
  transcripción. Un mensaje que solo describe el problema deja al usuario parado.

**Dictado por proveedor (BYOK), opcional.** Ajustes → *Modelo de transcripción*. Con él, el micro
graba con `MediaRecorder` y transcribe contra `/audio/transcriptions`: **no hay corte automático por
silencio** —el fallo nº1 en móvil— y acierta mucho más con vocabulario técnico.

**La pieza que lo justifica es el `prompt`.** Whisper lo usa para sesgar el vocabulario, y la sesión
Feynman ya tiene el del capítulo calculado *antes* de que el usuario hable (concepto + expectativas):
alimentarlo no cuesta ni una llamada. Medido el 2026-07-28 sobre la misma grabación, español con
términos técnicos en inglés:

| | sin `prompt` | con `prompt` |
|---|---|---|
| matrices | `o sea **IV**` | `o sea **A y B**` |
| rango | `bajo **rago**`, `el **rago** R` | `bajo **rango**`, `el **rango** r` |
| cache | `**KVKH**` | `**KV cache**` |

Sin el prompt, `o sea IV` **destruye la frase**: el modelo que luego evalúa la explicación no puede
saber que hablaba de las matrices A y B. Esto el navegador no puede hacerlo.

Contrapartidas, dichas en Ajustes: **no hay texto en vivo** (llega al soltar el botón; medido ~2,3 s
para 8 s de audio y 4-9 s para 25 s), gasta tokens y sube el audio al proveedor — aunque el dictado
del navegador **también** manda el audio fuera (a Google, en Chrome), así que no es un intercambio de
privacidad sino de a quién.

*Nota:* las mediciones se hicieron con voz sintética a 16 kHz, no con voz real contra el micro de un
móvil. Son un techo, no una predicción.

## 2026-07-28 — Las fórmulas se ven como fórmulas (LaTeX → MathML)

Reportado con un ejemplo numérico de GELU: la respuesta salía con `$$\text{GELU}(x) \approx 0.5
\cdot x \cdot \left[...` tal cual, barras invertidas incluidas. En un lector cuyo público lee
libros técnicos, la notación no es un adorno: es el contenido.

**Y había una trampa de fondo.** El prompt del ejemplo numérico terminaba con *"NADA de LaTeX ni
tablas: no se renderizan aquí"*. Las tablas se implementaron después y **esa regla se quedó sin
actualizar**: le mentía al modelo sobre la mitad, que es la mejor forma de que ignore la otra mitad.
Ahora se renderizan las dos cosas y el prompt las PIDE en vez de prohibirlas.

- **Temml (MIT) vendorizado**, no KaTeX. KaTeX maqueta a mano con `<span>` y necesita **sus propias
  fuentes** (cientos de KB de woff2) para que la notación no se descuadre; Temml emite **MathML** y
  lo compone el navegador, que ya lo soporta de forma nativa. Para una PWA offline con CSP estricta
  —donde cada byte se precachea— esa diferencia decide. Se usa la hoja `Temml-Local.css`, que tira
  de las fuentes matemáticas del sistema.
- **Carga perezosa**: son ~167 KB y la mayoría de las respuestas no llevan una sola fórmula.
  `mdToHtml` es síncrono y deja un marcador; la librería se baja la **primera vez que aparece una
  fórmula de verdad**. Verificado con un test que cuenta peticiones: 0 sin fórmulas, 1 con ellas.
  Va precacheada igualmente, para que esa primera vez también funcione sin red.
- **Degradación**: si no llega la librería o el TeX está roto, queda el TeX traducido a Unicode
  (`0.5 · x² ≈ π`), no `0.5 \cdot x^2 \approx \pi` ni una respuesta en blanco.
- **El `$` sigue siendo un `$`** donde toca: dentro de un bloque de código (`echo $HOME`) y en prosa
  ("cuesta $5 y no $7"). Las fórmulas se extraen después del código y antes del resto del formato,
  porque si no un `\frac{a}{b}` pasa por las reglas de énfasis y sale destrozado.
- **El TeX lo escribe un modelo**, así que se trata como entrada no confiable: `trust: false` (sin
  `\href` ni `\includegraphics`) y `throwOnError: false` (un TeX roto se marca, no tumba la
  respuesta). Test con `<img onerror>` y `\href{javascript:…}`: nada se ejecuta, ni un `<img>`, ni
  un `<script>`, ni un enlace.
- **En móvil una fórmula larga scrollea sola** (`overflow-x` propio) en vez de ensanchar la burbuja
  o la página, y el color se hereda del tema (en oscuro no se queda en negro).

## 2026-07-27 — "Sugerir conceptos" fallaba con modelos de razonamiento

Reportado: el botón daba error. No era el botón, era el **presupuesto de tokens**: pedía
`maxTokens: 1200` mientras el propio módulo documenta, veinte líneas más abajo y para la extracción
de expectativas, que *"con un techo bajo el razonamiento se come el presupuesto y el contenido sale
VACÍO (no da error, simplemente no hay texto)"*. Escribí la llamada nueva sin aplicarme el aviso que
ya estaba escrito al lado. Sube a 3000, como su vecina.

- **El mensaje distingue dos cosas que exigen arreglos distintos:** *"el modelo no respondió"* (con
  la pista de que puede ser el modelo de razonamiento) frente a *"respondió algo que no sirve"*.
  Antes ambos casos daban el mismo texto, que además apuntaba en la dirección equivocada.
- **Fallback al libro entero**: si el capítulo en curso no tiene texto indexado —cubierta,
  portadilla, una etiqueta del TOC que no casa, un PDF sin estructura— ya no se rinde con "no hay
  texto indexado"; saca los conceptos del libro. El usuario pidió conceptos, no un diagnóstico.
- El botón queda **habilitado tras el fallo**, así que reintentar es un toque.

## 2026-07-27 — El subrayado del móvil dejaba de cuadrar (bug real) + acciones sobre la captura

**El bug, reportado desde el móvil: *"es difícil seleccionar y se descuadra lo subrayado"*.** No era
la geometría —los rects fraccionales caen sobre el texto con desviación de sub-píxel a cualquier
zoom, comprobado— sino el MOMENTO de la captura:

1. Mantienes pulsado → el navegador selecciona **una palabra** y ahí llega el `touchend`, que es
   cuando guardábamos texto y rectángulos.
2. Arrastras las asas para extender la selección. **Ese gesto se lo queda el navegador y no emite
   más eventos táctiles a la página**, así que nuestra captura se quedaba congelada en el paso 1.
3. Tocas el color → se guardaba la palabra del principio, no lo que veías marcado.

Medido en la reproducción: **82px guardados frente a 322 visibles**. La captura se mantiene ahora
viva con `selectionchange` —que sí se dispara al arrastrar las asas— y los manejadores leen la
selección EN EL MOMENTO DE LA ACCIÓN, no la que hubiera al abrir la barra. Los colapsos se ignoran
(tocar la barra colapsa la selección en algunos navegadores) para no perder lo último bueno.

De paso, una captura sin rango utilizable ahora se descarta: antes seguía adelante con la geometría
vacía y guardaba un subrayado invisible al repintar.

**Dos ritmos, a propósito:** el DATO se refresca en cada evento (es la corrección), pero la BARRA
solo se recoloca cuando la selección lleva 250 ms quieta. Moviéndola en cada micro-ajuste
perseguiría al dedo justo mientras se arrastra el asa — empeorando la parte que ya era incómoda.

**Lo que este arreglo NO hace:** ajustar las asas sigue costando lo mismo; ese gesto es del
navegador. Lo que cambia es que trabajar bien ya no da un resultado mal puesto.

**Acciones sobre la zona capturada.** Marcar un recorte y quedarte ante un campo vacío es la misma
barrera que seleccionar texto sin saber qué preguntar. Bajo las miniaturas aparecen **Explícame ·
Define los símbolos · Por qué importa**, hermanas de las de la barra de selección. *Define los
símbolos* no existe para texto porque solo tiene sentido mirando: lista cada variable y bloque
etiquetado de una fórmula o un diagrama, y dice cuáles no se leen bien en vez de adivinarlos.

**Nota sobre la selección táctil:** el menú nativo del sistema ("Copiar / Compartir") se superpone a
nuestra barra y no se puede suprimir desde la web. El camino que sí evita el problema en móvil es
marcar una **zona** (arrastrar un marco es mucho más fácil que ajustar asas), que ahora ya lleva sus
propias acciones.

## 2026-07-27 — El toolbar del agente deja de duplicar el Studio

Los artefactos tenían icono propio en la barra superior **además** de su tarjeta en el Studio. La
duplicación ya estaba rota antes de tocarla: el Studio tiene cuatro tipos y la barra tenía tres —
*"Explícamelo tú"* nació sin icono—, así que en la práctica el sitio canónico ya era el Studio y la
barra era deuda de la etapa anterior, cuando esas acciones "solo se lanzaban desde iconos sueltos"
(lo dice la cabecera de `studio.js`).

- **Fuera los tres iconos** (flashcards, resumen, mapa mental). Lo que queda en la barra es
  homogéneo: perfil, selector de conversación, nueva, exportar, ⚙ y ✕ — todo **de la conversación**.
  Los artefactos son del libro, que es de lo que va el Studio.
- **La tarjeta dice lo que el icono no podía**: "72 citas · hace 1 día", el historial completo,
  abrir uno concreto o borrarlo. Y 📄 vs 🏛 para *Resumen* vs *Mapa mental* no lo acertaba nadie.
- **El coachmark de flashcards apuntaba al icono retirado** y, sin él, no se enseñaba nada — era la
  única pista de que las flashcards existen. Ahora señala la **pestaña Studio**, que además enseña
  la casa entera en vez de una acción suelta.
- **Bug destapado al moverlo:** el coachmark se colocaba midiendo su objetivo **a mitad de la
  animación de entrada del panel**, con lo que la flecha se calculaba a 523px en una tarjeta de 260
  y apuntaba fuera de la pantalla. Ahora se ancla al terminar la transición (con plazo de respaldo).
- **Los tests entran por donde entra el usuario:** 14 llamadas a los iconos migradas a la pestaña
  Studio (`tests/studio-nav.ts`). De paso queda explícita una distinción que el icono no hacía:
  *Nuevo* (generar otro) no es lo mismo que abrir un artefacto del historial.

**Coste asumido:** de 1 toque a 2 para generar o reabrir. Son acciones de una o dos veces por libro,
y para "acaba de generarse, quiero verlo" ya está el chip de jobs con su *"Ver resumen"*.

## 2026-07-27 — Preguntar por una ZONA de la página, y que el panel no la tape

A raíz de ver cómo lo resuelve un lector de PDF con asistente en tablet: seleccionas un trozo de la
página y te ofrece acciones ya formuladas, con la ventana del agente movible. Cuatro cambios, dos de
ellos independientes de la visión.

**1 · Acciones rápidas en la barra de selección.** Un composer vacío es una barrera: hay que decidir
qué preguntar antes de poder preguntar. Junto a "Con números" aparecen **Explícame** y **Por qué
importa**, que mandan una petición ya formulada sobre el fragmento. Comparten el camino de siempre
(`deliver` → retrieval, citas, historial, persistencia); lo propio de cada una es su bloque de
sistema, con las reglas que evitan sus dos fallos típicos: que "explícame" degenere en paráfrasis
(obliga a un ejemplo concreto) y que "por qué importa" degenere en elogio (obliga a decirlo cuando
algo es secundario). **"Por qué importa" responde contra el OBJETIVO de lectura del libro** — la
pregunta que un visor de PDF genérico no puede responder porque no sabe a qué has venido.

**2 · Selección de región en el PDF (IA6 v2).** Botón **Zona** en el composer: se aparta el panel, se
arrastra un marco sobre la figura o la ecuación y se adjunta SOLO ese recorte. Lo de fuera del marco
se atenúa, así que lo que queda claro es exactamente lo que va a ver el modelo.
- Coordenadas **fraccionales** (0..1), el mismo sistema que los subrayados de PDF: sobreviven al zoom.
- `captureRegionImage` recorta del canvas ya renderizado y **puede ampliar hasta ×2**: un recorte
  pequeño escalado hacia arriba le da al modelo más píxeles útiles de la figura que la misma zona
  perdida dentro de la página completa. Un recorte degenerado (un toque sin arrastre) se rechaza en
  vez de mandar un sello ilegible.
- La zona se marca sobre **la página que hay bajo el dedo**, no sobre "la página actual": en modo
  scroll hay varias a la vista.

**3 · Hasta 3 zonas en el mismo turno.** *"¿Qué parte del diagrama implementa esta ecuación?"* es la
pregunta que una captura de página entera no sabe responder: se le da todo sin decirle qué comparar.
El formato OpenAI-compatible ya admitía varias imágenes por mensaje, así que `llm.js` no se tocó.
Lo que sí decide si funciona: **cada imagen viaja precedida de su etiqueta** ("Zona 1 · p. 4"), y sin
ella el modelo funde las zonas en una respuesta promedio y no puede referirse a ninguna. Al quitar
una zona se **renumeran** las demás, o llegaría una "Zona 3" sin Zona 2.

**4 · El sheet del agente en móvil deja de tapar el libro.** Era de una sola altura (92dvh): abrirlo
para preguntar por una figura hacía desaparecer la figura. Ahora tiene dos alturas (52% / 92%) que se
alternan tocando el tirador o arrastrándolo, y **encaja** en una de las dos al soltar — una altura
libre en un móvil siempre acaba en un tamaño incómodo. La preferencia se recuerda, como el ancho del
panel en escritorio. Y al adjuntar una zona, el PDF se desplaza para dejarla a la vista por encima
del sheet.
- **El tirador tuvo que dejar de ser un `::before`**: los pseudo-elementos no reciben eventos, así
  que no había nada que arrastrar. Ahora es un botón real con 26px de alto (objetivo de toque; la
  barrita sola son 4px).

**Lo que NO se hizo, y por qué:** la ventana flotante y arrastrable del original. En un móvil se
solapa con lo que estás mirando, hay que persistir su posición y no hay pantalla que ganar; los
puntos de anclaje dan el mismo beneficio con mucho menos estado. En tablet el panel lateral ya
resuelve el caso.

**Límite conocido:** todo esto es **solo PDF**. En EPUB no hay canvas que recortar — haría falta
rasterizar el iframe de contenido, que sigue pendiente en IA6 v2. Las figuras y las ecuaciones viven
en los PDF, que es el caso que motivó el cambio.

## 2026-07-27 — El modo Feynman propone conceptos, no títulos de capítulo

Reportado en uso real sobre *Build a Large Language Model (From Scratch)*: la pantalla de "¿qué
concepto vas a explicar?" ofrecía **"brief contents"** y **"about this book"**. Dos fallos
encadenados, uno visible y otro de fondo.

**Un título de capítulo no es un concepto.** "Working with Text Data" no es algo que se pueda
explicar; "byte pair encoding" sí. La pantalla ofrecía etiquetas del TOC porque era lo único a mano,
y dejaba al usuario escribiendo a ciegas justo en la feature que más depende de elegir bien.

- **Los subtítulos del libro, que ya se producían y se tiraban.** `parsePassages` solo abría capítulo
  con las etiquetas del TOC y descartaba el resto de `## `; ahora los conserva en `section`, la
  granularidad a la que el libro nombra sus conceptos. Nueva `sectionsByChapter()`. Coste: cero
  llamadas al modelo.
- **Bug de caja en el segmentador (la razón de que no hubiera ni un subtítulo).** Los capítulos de un
  EPUB se parsean como **XHTML**, donde `tagName` conserva la caja del documento (`h2`), y la
  comprobación era contra un `Set` en MAYÚSCULAS: no casaba nunca, así que ningún encabezado interno
  se reconocía como tal — se colaban como párrafo corriente. Medido en Pro Git: **0 de 3810** pasajes
  con sección antes, **3709** después. El encabezado ahora marca frontera **y sigue siendo un pasaje
  indexado**, para no mover la numeración de anclas (las citas guardadas siguen valiendo).
- **Hojas del mapa mental ya generado** como segunda fuente gratis (`jobs.js`): conceptos ya
  destilados y citados, que no se vuelven a pagar.
- **"Sugerir conceptos" con el modelo, detrás de un botón.** Una llamada corta sobre una muestra
  repartida por todo el capítulo (no el principio), cacheada. Entrar al modo sigue costando cero.
- **Cedazo de concepto** (`looksLikeConcept`): fuera el aparato del libro ("Exercises", "Summary",
  "Figure 3.2"), las frases enteras y el título del propio libro repetido como capítulo.
- **`isFrontMatter` ampliado** con los casos reales que lo destaparon: "brief contents" y "about this
  book" (los EPUB de Manning), "Dedications", "Contributors" y las páginas de traducción. Aprovecha
  a todo lo que muestrea el libro entero, no solo a Feynman.

## 2026-07-27 — Los artefactos del Studio ya viajan entre dispositivos

Reportado desde el móvil: *"el resumen y el mapa que creé en el PC no me aparecen"*. No era cosa de
ese libro — **los artefactos nunca han entrado en el sync**: el store `artifacts` no estaba en
`SYNCED_STORES` ni en `buildSnapshot()`. El chat sí sincronizaba; sus productos no.

No es cosmético: **regenerar un resumen cuesta llamadas al modelo**, así que el usuario lo pagaba dos
veces. Y no era una exclusión razonada — el SYNC_PLAN lista explícitamente lo que NO viaja (la API
key y `bookText`/`anchors`) y los artefactos no aparecían en ninguna de las dos listas: el sync se
diseñó antes de que existiera el Studio.

- **Viajan dentro de `books/<bookId>.json`**, con su `updatedAt` contando para el manifest.
- **Merge por `key`, no por uid**: la clave ya es global (`bookId:kind:<uuid>`), así que no hace
  falta el trabajo de identidad que sí necesitaron `messages`/`notes`. Dos dispositivos que generan
  cada uno su resumen acaban con los dos, no con uno pisando al otro.
- **`deleteArtifact` pasa a ser un tombstone.** Con borrado físico, borrar un resumen en el portátil
  no se propagaba y el móvil lo devolvía en el ciclo siguiente. Se purga con el mismo TTL que el
  resto (30 días).
- **El Studio se repinta al llegar un pull**: el espejo en memoria de `jobs.js` solo se llenaba al
  ABRIR el libro, así que un resumen recién sincronizado no aparecía hasta reabrirlo — que es
  exactamente el síntoma que se venía a arreglar.

**Límite conocido, con test que lo fija**: la clave lleva el `bookId` crudo, así que —a diferencia de
los subrayados— los artefactos no se reconcilian por título cuando el mismo libro tiene hashes
distintos en cada dispositivo. Con el fichero sincronizado (Fase B) los hashes coinciden y el caso no
se da.

**Pendiente aparte**: los **mazos de flashcards** (`decks`) siguen sin sincronizar. Necesitan el
trabajo de `uid` que la Fase 0 hizo para mensajes y notas, porque su id es autoincremental.
→ Entregado el mismo día, abajo.

## 2026-07-27 — P20: el ciclo flashcards → estudiar deja de romperse en tres sitios

Las piezas estaban todas construidas y **no se conectaban**: en tres puntos había que salir, reabrir
o reiniciar. Entregado en el orden F1 → **F3** → F2 → F4 (F3 adelantada: ataca la causa de F2 en vez
del síntoma, y deja a F2 como red de seguridad del caso que sí quiere irse al libro).

- **F1 · Estudiar desde la pantalla de "listo".** La vista post-generación solo ofrecía `.apkg` y
  `.txt` — la única superficie que no dejaba repasar el mazo que acababa de guardar, empujando fuera
  de la app justo donde P10 quería retener. El botón **dice cuántas tarjetas encola**: recién
  generadas están todas vencidas, y meterse en una sesión de 30 sin avisar es una sorpresa
  desagradable.
- **F3 · El pasaje citado, dentro de la tarjeta.** La mayoría de los "ver en el libro" son *quiero
  releer esa frase*. El texto sale del libro **segmentado** (`bookText`), no de Retrieval: la cola
  diaria cruza libros y ninguno tiene por qué estar abierto. Se cachea por libro y se suelta al
  cerrar la sesión — son MB por libro.
- **F2 · "Ver en el libro" minimiza la sesión, no la mata.** El scheduling ya se persistía tras cada
  tarjeta, pero la sesión no: se perdían la cola, el contador y los "otra vez" re-encolados. Como la
  navegación es SPA, basta con ocultar el overlay y sacar un chip de vuelta.
- **F4 · Generación en segundo plano.** Corría dentro del modal y moría con él (`if (!overlay)
  return`), en la generación **más lenta** de la app. Ahora va por `jobs.js`, con chip y toast.

**Dos cosas que la ficha no podía prever**, porque el sync de mazos entró el mismo día:

- **`Jobs.start({ persist: false })`**, nuevo. Jobs guardaba su resultado en `artifacts` siempre; con
  los artefactos ya sincronizando, usarlo para flashcards no dejaba una fila muerta en local sino un
  **duplicado del mazo entero viajando a todos los dispositivos**. Hay test que lo fija.
- **Un fallo latente de F4, cazado al implementarla**: el índice de Retrieval es global y el trabajo
  sobrevive al modal, así que si el lector se iba a otro libro mientras generaba, las tarjetas
  citaban pasajes **del libro equivocado**. Los pasajes se capturan ahora al arrancar el trabajo, y
  la repesca por búsqueda solo se usa si el índice sigue siendo el de ese libro.

**No se hizo**: capar la cola de tarjetas nuevas por sesión (20/día, estilo Anki). Cambiaría el
scheduling de todas las superficies, no solo de F1.

**7 tests nuevos**; uno existente actualizado (`study.spec.ts` afirmaba que saltar al libro CERRABA
el overlay — es justo lo que F2 cambia).

## 2026-07-27 — Leer en el PC, estudiar en el móvil: los mazos y su repaso ya sincronizan

Los mazos de flashcards eran lo último que se quedaba en un solo dispositivo, y era justo lo que peor
encajaba: **las tarjetas están para repasarlas en los ratos muertos**, no delante del PC donde
preparaste el libro.

Mover el registro no bastaba. **El estado de repetición espaciada vive DENTRO de cada tarjeta**
(`card.srs`), así que un LWW a nivel de mazo se llevaría por delante el trabajo del otro dispositivo:
repasas veinte tarjetas en el bus, el PC guarda una edición después, y tus veinte repasos
desaparecen. De ahí las dos decisiones de fondo:

- **Identidad por TARJETA** (`card.uid`), no solo por mazo. El merge va tarjeta a tarjeta: los
  metadatos del mazo (nombre, tipo, ámbito) se resuelven por LWW de mazo, pero **las tarjetas se
  fusionan por su cuenta**, así que el repaso del móvil y la edición del PC sobreviven los dos. Hay
  un test exactamente para ese conflicto.
- **Tombstones de mazo y de tarjeta suelta.** El editor permite quitar tarjetas una a una; sin
  tombstone, quitarla aquí y sincronizar allá la resucita. `updateDeck` interpreta "no viene en la
  lista" como borrada, para que ningún llamante pueda olvidarse.
- **`sync_schema_migrated` sube a v2**: quien ya migró tiene mazos con `uid` de mazo pero sin `uid`
  de tarjeta, y sin él no hay merge por tarjeta.
- **La racha de estudio cruza** (`study_streak`): gana el día mayor y, en empate, el contador mayor.
  No es una preferencia sino un contador que avanza allí donde repasas; con la regla general de
  ajustes, el PC se quedaba clavado mientras estudiabas en el móvil.

### Dos bugs previos del sync que este caso destapó

Ninguno es de los mazos; los dos se arreglan aquí porque sin ellos la feature no funciona.

- **Lo hecho sin conexión podía no subirse nunca.** El push se decidía solo por `updatedAt`, y al
  fusionar el `updatedAt` local sube al del remoto: lo que hiciste *antes* queda por debajo del
  umbral para siempre. Afectaba también a mensajes y notas creados offline. Ahora se sube también
  cuando el **digest** del contenido fusionable difiere del último que se vio del remoto. El digest
  ignora a propósito el `id` local, los registros sin `uid` y el orden de los items — si no, sería
  una máquina de push en bucle. Un test comprueba que seis ciclos tras converger no escriben nada.
- **Los ajustes globales no viajaban.** `settings.json` se escribía solo en el primer push y no se
  leía jamás. Ahora se sincroniza comparando la huella contra **lo que este dispositivo subió**, no
  contra lo acordado con el remoto: como los ajustes se aplican sin pisar los locales, dos equipos
  con preferencias distintas nunca convergen al mismo fichero y compararse con el remoto los dejaría
  re-subiéndoselo el uno al otro sin fin.

**14 tests nuevos** (`tests/sync-decks.spec.ts`), cinco de ellos con dos dispositivos reales.

## 2026-07-27 — "Explícamelo tú": el modo Feynman, diseñado sobre literatura de tutoría

Eliges un concepto, lo explicas con **tus** palabras (voz o texto) y el libro te pregunta hasta que lo
construyes. Nuevo en el Studio, junto a Resumen / Mapa mental / Flashcards — y el único de los cuatro
que **no produce un artefacto: lo produces tú**.

Tres decisiones que vienen de la evidencia y no del instinto (ver `BACKLOG · P18`):

- **Las expectativas se calculan ANTES de que hables.** Mecanismo de AutoTutor (*expectation &
  misconception-tailored dialogue*): lista previa de unidades de contenido esperadas + errores
  típicos, **cada una con su cita**. Improvisar el listón mientras se corrige es lo que produce el
  "has omitido X" injusto cuando X estaba implícito — el riesgo nº1 de esta feature. Precalculado y
  citado, el criterio es auditable.
- **No se da el veredicto: se escala.** `pump → hint → prompt → assert`, y **la escalada la decide el
  código**, no el modelo (`moveFor`, por expectativa, no por sesión). Si se la dejas al modelo, elige
  ayudar. El prompt le impone el movimiento del turno y le prohíbe adelantarse.
- **Por defecto solo pregunta.** En Chi et al. (2001), suprimir a los tutores explicar y dar feedback
  no empeoró el aprendizaje. Aquí eso es **una sola llamada por vuelta** (barato) y un diagnóstico que
  solo aparece si lo pides — y que **sale del estado, sin llamar al modelo**, así que no puede
  inventarse lo que te dejaste.

Otros detalles: granularidad de **una expectativa por vuelta** (en VanLehn, la tutoría *sub-step*,
más fina, rinde 0.40 frente al 0.76 de la *step-based*); **dictado** con `SpeechRecognition` —explicar
en voz alta *es* el ejercicio— y textarea como camino normal donde no haya soporte; progreso "N de M
ideas" como feedback **sin veredicto**.

Dos cosas que costaron encontrar y que valen para futuros artefactos:

- **Un `max_tokens` bajo con un modelo de razonamiento devuelve texto VACÍO**, sin error: el
  razonamiento se come el presupuesto. Las llamadas van ahora a 3000/1500 como resumen y mapa, y si
  aun así vuelve vacío el mensaje lo dice en vez de culpar al concepto.
- `addEventListener('click', renderDiagnosisView)` pasaba el **MouseEvent** como `complete` y, siendo
  truthy, **felicitaba por "haberlo cubierto entero"** justo cuando el usuario se rendía a medias.
  Con test de regresión.

10 tests deterministas (escalada, cobertura, parseo tolerante, diagnóstico) + 1 @live del ciclo
completo contra el gateway.

## 2026-07-27 — "Con números": la fórmula que acabas de leer, ejecutada a mano

Leer `x' = (x − vt)/√(1 − v²/c²)` y **entenderla** son cosas distintas. Seleccionas la fórmula o el
algoritmo, pulsas **Con números** en la barra de selección, y el agente lo ejecuta con un ejemplo
diminuto: valores concretos, la aritmética de al menos un elemento, y una comprobación de sentido al
final.

- **Va por el flujo normal del chat** (`deliver()` con `systemExtra`), no por un modal aparte: así
  hereda retrieval —clave, porque las definiciones de los símbolos están en el capítulo—, citas
  `[[aN]]` clicables, historial, persistencia en la conversación y export. Lo único propio es un
  bloque de sistema, que **no se pega a los turnos siguientes**.
- **Las reglas del prompt tapan modos de fallo reales** de pedirle "un ejemplo" a un modelo:
  responder con variables sin instanciar, saltarse la aritmética, o escribir LaTeX —que aquí no se
  renderiza, `mdToHtml` no hace matemáticas—. También obliga a declarar las **formas** en cada paso
  (`(3,2) @ (2,3) -> (3,3)`), que es donde se pierde la gente con tensores, y a **decir que no hay
  nada calculable** en vez de inventarse una fórmula.
- **El mensaje que se ve es corto** (`🔢 Ejemplo numérico · «fragmento…»`): las instrucciones no
  ensucian el chat ni el export.
- **T6 · Construir con el libro** — plantilla nueva para libros que se *implementan* (ML, sistemas,
  "from scratch"). T1 pedía un "plan de acción a 3 días y 2 semanas", que no significa nada cuando lo
  que toca es construir el tokenizador del capítulo 2. Campos: qué construye este capítulo · piezas
  clave del código · formas y tipos · dónde me atasqué · qué implemento yo antes de seguir.
- **Arreglo de paso**: la barra de selección es `fixed` y crecía con cada acción; en un móvil de
  375px medía **447px y se salía de la pantalla** — ya antes de este botón. Ahora se acota al
  viewport y la fila envuelve (355×128 en móvil), con test de regresión.

## 2026-07-27 — Barra de progreso deslizable e índice con números de página

Dos gestos que se dan por supuestos en cualquier lector serio y aquí faltaban.

- **Arrastrar la barra (estilo Play Books)** — `initProgressScrub()` en `js/app.js`. Mientras el dedo
  se mueve, una **burbuja** dice a qué página y capítulo se llegaría; el salto ocurre **al soltar**.
  Renderizar en cada píxel sería insufrible (el EPUB repagina, el PDF rasteriza) y además impediría
  arrepentirse a mitad del gesto. El `%` de la fila acompaña al arrastre —verlo clavado en "0%" con
  la barra a media altura parecía un fallo— y se restaura si el gesto se cancela. Un toque sin
  desplazamiento sigue saltando, como el click de antes. `touch-action: none` es lo que evita que el
  scroll de la página se robe el gesto en móvil.
- **Accesible de paso**: el contenedor es un `role="slider"` real, enfocable, con ±1% en flechas,
  ±10% en Re/Av Pág y extremos con Inicio/Fin. El handler global de flechas lo ignora para que una
  pulsación no mueva el slider y pase de página a la vez.
- **Página de cada sección en el índice** — `getTocPages()` en `js/epub-reader.js` y el `page` que el
  outline del PDF ya resolvía. Dos cosas que costaron descubrir: `cfiBase` **no es un CFI válido**
  por sí solo (epub.js lo rechaza), y muchos EPUB —los de Gutenberg, por ejemplo— meten decenas de
  capítulos en un solo fichero separados por ancla, así que quedarse en la sección le habría dado
  **la misma página a diez capítulos seguidos**. Se resuelve el ancla (~2 ms por sección), agrupando
  por fichero para cargar cada uno una vez y descargando solo lo que carguemos nosotros.
- Las localizaciones de epub.js se generan **después** de pintar el índice, así que los números
  aparecen cuando están listas (`fillTocPages()`), sin reconstruir la lista.
- `tests/progress-scrub.spec.ts` (7 tests) sobre los fixtures de evals, no sobre `test.epub`: con un
  stub de 3 localizaciones, "página 1" en todas las entradas habría pasado por bueno.

## 2026-07-26 — Gateway F1.2: saber lo que cuesta una llamada (sin romper la retención cero)

`DEMO_QUOTA=30` y `MAX_DAILY_CALLS=2000` eran números inventados: el gateway contaba llamadas pero
no medía ninguna. Era una pregunta abierta del propio BACKLOG desde F1 ("medir el coste por llamada
real en nan para dimensionar la demo sin sustos").

- **`daily_stats` acumula tokens por día** (migración `0003`). Son **contadores agregados, nunca
  contenido ni nada ligado a un usuario**: la retención cero de ADR-021 §5 sigue intacta.
- **Dos series, a propósito**: `est_input_tokens` es la estimación del gateway (~4 chars/token) en
  todas las llamadas; `real_input_tokens`/`real_output_tokens`/`measured_calls` es el `usage` del
  proveedor, que solo llega en las llamadas **no streaming** (tools y visión) porque el stream se
  reenvía sin parsear. La segunda calibra la primera y se extrapola al total — medir sin tocar el
  passthrough, que es lo que protege la privacidad.
- **`est_input_measured`** (migración `0004`): la estimación de *las llamadas medidas*, que es el
  único término comparable con `real_input_tokens`. Dividir por `est_input_tokens` —que incluye las
  de streaming, sin `usage`— medía el mix de tráfico, no el error de la estimación: la primera
  lectura en producción dio un "factor" de 3892. Con la columna correcta: **1,19** (sobreestimamos
  la entrada un 19%, razonable para la heurística de ~4 chars/token).
- La escritura va en `ctx.waitUntil`, fuera del camino de la respuesta.
- Consulta lista en el README: coste por llamada y `factor_estimacion` (cuánto sobreestimamos).
- **Higiene**: las concesiones de `demo_grants` de más de 30 días se barren al emitir. El límite es
  por día; guardarlas no servía para nada.

## 2026-07-26 — Gateway F1.1: el presupuesto diario de la demo ahora es un presupuesto de verdad

El gateway topaba `max_tokens` (**salida**) y contaba llamadas, pero no medía la **entrada**. Como
todos los límites —cuota del token, `MAX_DAILY_CALLS`— cuentan llamadas, y una llamada podía llevar
megas de mensajes, "2000 llamadas/día" no acotaba el gasto: bastaba `curl` con un body enorme, y el
presupuesto de contexto del cliente (`context.js`) no pinta nada porque quien abusa no usa el cliente.

- **Techos de entrada** en `handleChat`: 1 MB de body (se mide antes de `JSON.parse`), 90 000 tokens
  de texto y 2 imágenes por petición. Los tres rechazan **antes** del decremento, así que una
  petición inválida no gasta cuota. Margen sobre el peor caso legítimo: visión (captura de 1024px +
  texto) ronda 500 KB, y el cliente presupuesta 60K tokens de libro por turno.
- **Allowlist de parámetros** al proveedor en vez de `...body`: `n`, `best_of`, `logprobs` y demás
  multiplicaban el coste de una llamada que la cuota seguía contando como una.
- **1 demo por red y día, no por IP** (`ipBucket()`: /64 en IPv6, /24 en IPv4 — que de paso agrupa el
  CGNAT móvil). Con la IP exacta, a un usuario con IPv6 le sobraban direcciones dentro de su propia
  /64 para pedir tokens hasta vaciar `MAX_DAILY_TOKENS` para todos.
- **El fallo del proveedor no lo paga el usuario**: un 5xx del upstream devuelve la llamada a la
  cuota. Perder llamadas de la demo sin recibir nada era la peor primera impresión posible justo
  donde el LAUNCH_PLAN quiere convertir.
- **Testeable sin gastar**: los helpers son puros (`npm run test:gateway`, 7 tests) y `NAN_BASE_URL`
  apunta el proveedor a un mock para el humo local con `wrangler dev`.

## 2026-07-26 — Sync de BIBLIOTECA y de ARCHIVOS: tus libros en todos tus dispositivos (estilo Play Books)

Hasta ahora el sync llevaba las **anotaciones** pero no la biblioteca. El resultado era un agujero
visible: subrayabas en el portátil, abrías el móvil y los subrayados llegaban a un libro **que no
existía en su biblioteca**. Datos huérfanos sin nada a lo que engancharse. Los ficheros EPUB/PDF
estaban excluidos por diseño ([`SYNC_PLAN.md`](SYNC_PLAN.md): "binarios; opcional en fase futura").

Ahora la biblioteca entera viaja, y el fichero se descarga bajo demanda:

- **Fase A · metadatos (gratis)** — `js/sync/library-sync.js`. Dos ficheros nuevos en Drive, separados
  **por su ritmo de escritura**: `library.json` (título, autor, progreso, estado, estanterías,
  puntero al binario) cambia sin parar porque el progreso se mueve al leer; `covers.json` (las
  portadas, ~90% del peso) solo cambia al añadir o quitar libros. Juntos, cada avance de página
  habría reescrito cientos de KB. El manifest lleva `libraryUpdatedAt`/`coversUpdatedAt` para no
  descargarlos en cada ciclo. **Las estanterías sincronizan por primera vez.**
- **Fase B · ficheros (Pro)** — `js/sync/blobs.js`. Cola de transferencias con **lock propio**
  (`bookreader-blobs`): bajar un EPUB de 50 MB dentro del lock del sync habría dejado a todas las
  pestañas sin sincronizar durante minutos. Subida automática hasta **50 MB**; por encima, a mano
  desde el menú del libro. `js/sync/drive-provider.js` gana `readBinary`/`writeBinary` (multipart
  hasta 5 MB, **resumable en trozos de 8 MB** por encima — el límite de Drive) y `storageInfo`.
- **Fase C · espacio** — panel de cuota en Ajustes. `appDataFolder` **no se ve en drive.google.com
  pero consume los 15 GB** de la cuenta: sin enseñarlo, quedarse sin espacio era indiagnosticable.
  Más `navigator.storage.persist()` (sin él, el navegador podía desalojar la biblioteca entera).

**El binario es inmutable y direccionable por contenido** — el `bookId` ya era el SHA-256 del
fichero. De ahí tres regalos: no hay merge ni etags ni 412 para los blobs (write-once, si ya está
no se re-sube); al descargar se re-hashea y se verifica; y el dispositivo que descarga obtiene
**bytes idénticos** → mismo hash → las anotaciones enganchan solas, sin pasar por `aliases.js`.

En la UI (`js/library/view.js`): **ficha fantasma** con portada atenuada y botón de descarga con el
tamaño, barra de progreso por tarjeta, y en el menú **"Quitar descarga de este dispositivo"** —
separado de **"Eliminar"**, que ahora borra en todos los dispositivos y libera la copia de Drive.

Tres arreglos de fondo que salieron por el camino:
- **`getAllBooks()` cargaba en memoria el binario de TODOS los libros** solo para pintar la rejilla
  (cientos de MB). Ahora va con cursor y suelta `file` al leer cada registro: `hasLocalFile` en el
  listado, `getRaw(id)` para el fichero.
- **Borrar era físico y no se propagaba**: el siguiente sync se bajaba el libro del remoto (donde
  seguía vivo) y "resucitaba". Ahora hay tombstone con el mismo TTL que el resto.
- **`syncNow()` devolvía `'busy'` al instante** si había un ciclo en vuelo, así que `await syncNow()`
  era una promesa mentirosa: resolvía sin haber sincronizado nada. Ahora encadena; los disparadores
  automáticos usan `syncSoon()`, que sí no-opera. Lo mismo en `Blobs.flush()`/`requestDownload()`,
  donde además rompía el flujo real de "descargar y abrir" (abría un libro sin fichero).

13 tests nuevos, incluidos dos de subida resumable con un fichero de 17 MB: uno de camino feliz
(3 trozos, reensamblado verificado por SHA-256) y otro donde el mock **acepta un trozo a medias**
y obliga a reanudar desde el `Range` que reporta el servidor. Ese segundo es el que tiene dientes:
un cliente que reanude desde su propio offset sube un fichero del tamaño correcto con los bytes
desplazados, y solo el hash lo delata. El mock deja explícito el
`Access-Control-Expose-Headers: Location, Range` que la API real tiene que devolver — sin él el
navegador oculta esas cabeceras al JS y no hay subida grande posible. SW `v97`.

---

## 2026-07-18 — Agente: alcance de LIBRO ENTERO con permiso (deja de disculparse por "solo tener extractos")

El agente responde por RAG: recibe un extracto recuperado por relevancia, no el libro entero. Para
preguntas de conjunto ("¿lo más importante?", "¿la tesis?", "resúmelo") eso le forzaba a abrir con
"solo tengo extractos y no toda la obra" — honesto, pero deflactante y fuera de lugar. El arreglo no
es callar el aviso (sería "seguro pero ciego"), sino **darle vista global cuando la pregunta la pide**:

- **`js/ai/panel.js`**: nueva herramienta `consult_book_summary` en la ronda agéntica. El MODELO
  decide invocarla cuando la pregunta es de libro entero y los pasajes son muestra insuficiente
  (sin heurística de palabras clave, robusto ES/EN). Al pedirla:
  - si hay **resumen en caché** (`Jobs.cached`), se usa sin preguntar;
  - si no, se pide **PERMISO** al usuario (tiene coste LLM) antes de generarlo — cero coste silencioso;
  - si **declina**, cae a un **skim transversal** (round-robin por capítulo, coste 0) para hablar del
    conjunto igualmente.
- **`js/ai/summary.js`**: `ensureBookSummary()` (generación headless, reutiliza la caché del botón de
  resumen) y `bookScopePassages()` (el muestreo transversal, extraído de `gatherScope`).
- **`js/ai/panel-template.js`**: el framing del prompt cambia según el alcance — con síntesis o con
  muestra transversal ya NO abre disculpándose; con extracto local mantiene el aviso honesto.
- Solo se activa en turnos de retrieval DÉBIL (donde ya corría la ronda agéntica): las preguntas
  normales van directas, sin coste ni tarjetas de permiso. 3 tests deterministas nuevos. SW `v96`.

---

## 2026-07-18 — Sync: título pegajoso en el manifest (deja de pisarse a null)

Con el manifest ya llevando el título, faltaba un fallo que impedía converger en Drives con
historial: un dispositivo que tiene datos de un libro que **bajó por sync** (no lo importó) no
conoce su título, así que en cada push ponía `title: null` y **pisaba** el que el otro dispositivo
sí conocía. Resultado: el manifest nunca tenía los dos títulos a la vez → `aliases.js` no podía
agrupar → los subrayados no se cruzaban. Ahora el título es **pegajoso**: si el remoto lo sabe y
el local no, se conserva; y si este dispositivo aporta un título que faltaba en el manifest remoto,
se **re-sube el manifest aunque no cambie ningún libro**, para sanar el Drive viejo donde los
títulos iban a null. `js/sync/engine.js`. Dos tests nuevos (solo-móvil converge; título no se
pisa). SW `v95`.

---

## 2026-07-18 — Sync: el manifest ahora lleva el título real (reconciliación entre dispositivos)

Segundo fallo de "subrayo en el móvil y el PC no lo ve", más profundo que el timing: `buildSnapshot`
sacaba el título del manifest SOLO del meta del agente (`ai/db.js`), que únicamente existe si el
libro se segmentó para IA. Un libro solo-subrayado (lo normal) viajaba con `title: null` → el otro
dispositivo no tenía forma de saber que su hash `B` y el hash `A` del primero eran el mismo libro
→ `aliases.js` no podía agrupar → cada uno sincronizaba "su" copia sin cruzarse jamás. Ahora el
título sale de la **biblioteca** (`library/store.js`, siempre presente al importar), con el meta
del agente como complemento. SW `v94`.

- **`js/sync/layout.js`**: título del manifest desde `LibStore.getAllBooks()` + meta del agente.
- **`tests/sync-two-devices.spec.ts`** (nuevo): end-to-end con DOS dispositivos reales (contextos
  aislados, mismo Drive en memoria) — cubre el caso que los tests de un solo contexto no podían
  (comparten IndexedDB). Reproduce y fija el bug: mismo libro con hash distinto converge y el
  subrayado del móvil aparece en el PC.
- **`tests/drive-mock.ts`**: el mock admite instalarse en varias páginas/contextos compartiendo un
  `DriveState`, para simular varios dispositivos contra el mismo Drive.

---

## 2026-07-18 — Sync inmediato al abrir la pestaña

Si cerrás BookReader y volvés horas después, el pull automático tardaba hasta 90 segundos. Ahora
dispara un sync inmediato en `visibilitychange` → `visible`. Tiempo de ciclo completo (subrayado
PC → visible en móvil): **~5 segundos** (debounce 4s + red <1s + pull inmediato).

---

## 2026-07-18 — Sync invisible (estilo Play Books)

El badge "Sincronizando…" aparecía en cada ciclo (cada 90 s) y tras CADA subrayado (debounce
4 s) — ruido constante durante la lectura. Ahora el sync es silencioso: ni el estado `syncing`
ni los errores transitorios se muestran (el motor ya reintenta solo, cada 90 s y al recuperar
la conexión). Solo asoma el único estado que exige acción del usuario: **`reconnect`** (token
de Drive revocado), porque sin reconectar el sync quedaría muerto en silencio. `app.js`
(labels del badge), SW `v93`.

---

## 2026-07-18 — Sync: reconciliación de identidad entre dispositivos (mismo libro, distinto hash)

Causa real de "subrayo en el móvil y el PC no lo ve" (confirmada en el Drive del usuario: el
mismo título aparecía DOS veces en Recuperación): el id de libro es el SHA-256 del fichero, y
dos descargas no byte-idénticas del mismo título (mirrors de z-lib que estampan metadatos)
producen dos ids → cada dispositivo sincronizaba "su" libro, sin cruzarse jamás. Era el caso
límite documentado en `SYNC_PLAN.md` ("mismo libro con distinto bookId").

- **`js/sync/aliases.js`** (nuevo): agrupa los ids canónicos (64 hex) por **título normalizado**
  (cleanTitle + sin tildes/puntuación); en un grupo con >1 id, todos son alias del **menor
  lexicográfico**. Regla determinista: cada dispositivo la computa por su cuenta (manifest
  remoto + metadatos locales de agente/biblioteca) y converge al mismo canónico sin
  coordinación. `reconcile()` fusiona las claves del alias en el canónico (migrateBook: unión
  por uid, LWW, tombstones) y guarda el mapa en `book_aliases`; `canonicalOf()` redirige.
- **`js/sync/engine.js`**: paso 1b del ciclo, tras el pull y ANTES del push — así el libro
  unificado se sube ya bajo el id canónico y el otro dispositivo lo baja fusionado. Corre con
  `applyingRemote` (no re-dispara push por el propio merge) y emite `remote-applied` si movió algo.
- **`js/app.js`**: al abrir un libro (biblioteca o fichero), subrayados/marcadores se keyean por
  `canonicalOf(hash)`; el handler de `remote-applied` re-apunta el libro abierto si la
  reconciliación lo aliasó en caliente (si no, leería la clave que la migración acaba de vaciar).
- **`js/highlights-ui.js`**: `repaintStoredHighlights()` — repintado **idempotente** tras un merge
  remoto (quita y re-pinta cada anotación; los tombstones recién llegados desaparecen). Cierra
  además el hueco de que un subrayado llegado en caliente solo se veía en la sidebar hasta
  reabrir el libro. En PDF redibuja las capas por página (ya limpiaban antes de pintar).
- Tests: `tests/book-aliases.spec.ts` (3) — agrupación y elección del menor, fusión + idempotencia
  + `canonicalOf`, títulos distintos no se aliasan y `normTitle` ignora tildes/mirror. SW `v92`.

> Convergencia: basta con que ambos dispositivos carguen esta versión (el SW se actualiza al
> visitar la app). Las entradas del id perdedor perduran en Drive sin efecto; se podrán plegar
> en una futura extensión de `purgeOrphans`.

---

## 2026-07-17 — Umami Analytics en landings y app (solo producción)

Loader condicional en `index.html`, `es/index.html` y `app/index.html`: solo carga si
`location.hostname === 'luisgonzalezbernal.com'` (el dominio sirve `/u/s.js` self-hosteado
y reporta a cloud.umami.is; mismo website-id que el resto del dominio, segmentado por ruta
`/bookreader/*`). En localhost/tests no hay ni petición — el tag plano rompía el test de
"cero errores de consola" por el 404 de `/u/s.js`.

## 2026-07-17 — Punto 6 del plan: iteración de prompts vía smoke (3 ciclos, time-box)

Primer uso del modo smoke como banco de iteración (~6 min/ciclo, P4 literatura — el caso
duro). Resultados en [`docs/EVALS.md`](docs/EVALS.md) §Segundo ciclo:

- **Prompt de tarjetas** ([`js/ai/flashcards.js`](app/js/ai/flashcards.js)): la regla
  declarativa ("no extrapoles") no movió nada; imponer el **orden de trabajo** (pasaje →
  dato → tarjeta, "el back debe poder SUBRAYARSE en el pasaje src") + revisión final sí:
  fidelidad 3.6→3.9 estable, atomicidad 4.1→4.8, utilidad 4.2→4.8.
- **Prompt del resumen** ([`js/ai/summary.js`](app/js/ai/summary.js)): regla de citas
  reforzada (todo dato en su pasaje citado; varias citas o dividir la viñeta) + revisión
  final. Una tercera regla (anti-material editorial) no funcionó y se revirtió.
- **Hallazgo del ciclo:** la `pertinencia_citas` del resumen (~3/5 plana en 4 runs) NO es
  un problema de prompt — el retrieval muestrea el aparato crítico del libro (prólogos de
  terceros). Clasificado como insumo de IA5 Fase 2 (BACKLOG).

## 2026-07-17 — Verificación del plan 1-5 + dos fixes de PDF que destapó (outline raíz única, atenuación)

Re-runs de batería tras las mejoras ([resultados en `docs/EVALS.md`](docs/EVALS.md) §Verificación):
**P2 2.0 → 4.0-4.5** (30 tarjetas ancladas, mindmap 8 ramas donde antes DNF) y
**P3 2.0 → 3.9** (12 capítulos por TÍTULO, resumen fid/citas 3/3 → 5/5). Y de propina:

- **Outline de raíz única (BOE)**: el PDF de la Constitución trae UN nodo raíz con
  TÍTULOs/CAPÍTULOs/Secciones como hermanos planos — todo el libro quedaba atribuido a
  un solo capítulo. Fix en [`js/ai/segment-pdf.js`](app/js/ai/segment-pdf.js): raíz única
  = contenedor + reclasificación de hijos con `detectHeading` (+ ordinales en palabra:
  "CAPÍTULO PRIMERO"). Test con el PDF real (@live).
- **La atenuación nunca corría en PDFs**: el guard `book.navigation?.toc` es EPUB-only.
  Fix en [`js/ai/panel.js`](app/js/ai/panel.js): cae a los `tocLabels` de la segmentación
  (con PDF6, los PDFs estructurados ya los tienen). Verificado con ratings reales.
- **EV3 cerrado: deepseek sigue de principal** — mimo ya no mezcla idiomas y es ~30-40%
  más rápido, pero su pertinencia de citas (3/5) no está a la altura del foso del
  producto. Veredicto y condiciones de revisión en BACKLOG · EV3.
- Runner: timeout de tarjetas 420→600s (las ventanas lentas de nan parecían DNF).

## 2026-07-16 — Plan de evals, prioridades 1-4: smoke+doble juez, flashcards por objetivo, mindmap F2, PDFs planos

Cuatro items del plan del BACKLOG en un ciclo (cada uno con su evidencia de eval detrás):

- **EV2 · Smoke + doble juez** — `npm run eval:smoke` (1 batería, 10 tarjetas, resumen
  breve, ~5 min con scoring) para iterar prompts barato; `EVAL_JUDGE2=<modelo>` juzga todo
  dos veces y mide el ACUERDO (|Δ| medio/máx + desacuerdos fuertes ≥1.5 en judge.json y el
  informe). Primer uso ya cazó uno real: fidelidad del resumen P4, 4 (mimo) vs 2 (deepseek).
  Fix de `resolveRunDir`: por mtime, no alfabético (los runs con nombre rompían "el último").
- **IA8 · Flashcards guiadas por objetivo** — los scores de ATENUACIÓN (cacheados por
  convo) ponderan el muestreo del libro entero: capítulos ≥0.66 muestrean al doble de ritmo
  (`scopeRotation`, pura). En libros grandes (muestreo <50% del texto) el selector sugiere
  30 tarjetas. Evidencia: cobertura 1/8 en Pro Git con reparto ciego.
- **P14 F2 · Mindmap** — map con tope de 3 llamadas (trozos más grandes: el DNF de Pro Git
  eran 4+ llamadas de ~90s), esqueleto de RAMAS desde los capítulos reales en el prompt del
  árbol, cap de viñetas JUSTO por capítulo (`capBulletsFair`: el uniforme dejaba capítulos
  sin representar) y árbol de 1 rama → fallback por capítulos (nunca un "mapa" de una rama).
- **PDF6 · PDFs planos** — sin outline, TOC SINTÉTICO detectando encabezados estructurales
  en el texto (`detectHeading`: TÍTULO/TEMA/PARTE/ANEXO/DISPOSICIONES abren capítulo;
  CAPÍTULO/SECCIÓN heredan salvo sin TÍTULO previo; las líneas de índice con nº de página
  se descartan). Desbloquea resumen coherente, atenuación y ámbito por tema en temarios
  BOE-style — el nicho opositor.

## 2026-07-16 — EV1 F2: chat con preguntas trampa, mindmap y atenuación en la batería; P2/P3 con libros reales

Fase 2 del arnés de [`docs/EVALS.md`](docs/EVALS.md) (`evalVersion: 2`, retrocompatible):

- **Runner** ([`tests/evals.spec.ts`](tests/evals.spec.ts)): tres artefactos nuevos por
  batería — chat (2 preguntas reales + 1 **trampa**: mide si el tutor admite lo que no
  está en el libro), mindmap y atenuación del TOC (abre el sidebar para dispararla; corre
  con el modelo lite de ADR-022). Cierre de modales entre artefactos + `actionTimeout`
  (un clic tapado por un overlay se comía 30 min de test).
- **Baterías P2 y P3 en vivo**: Pro Git (14MB) y Constitución del BOE (PDF legal).
- **Scoring**: rúbricas de chat (fundamento/honestidad/claridad) y mindmap
  (jerarquía/cobertura/no-invención) en el juez; atenuación medida como Δ entre capítulos
  dorados y el resto; gates nuevos solo para runs v2.
- **Resultados** (deepseek): chat sobresaliente — honestidad **5/5 en las 4 trampas**,
  fundamento 4.7-5.0; atenuación discrimina (Δ+0.65 en Pro Git); el PDF legal funciona
  (tarjetas 4.6/5.0/5.0). Material de mejora: el mindmap es el artefacto débil (DNF en
  Pro Git, cobertura 2/5) y la cobertura conceptual en libros grandes está limitada por
  el muestreo. Detalle en EVALS.md §Resultados F2.

## 2026-07-16 — Las 7 mejoras que destapó la batería de evals (anclaje, muestreo, prompts, reintentos)

Primer ciclo completo del bucle de mejora de [`docs/EVALS.md`](docs/EVALS.md): fallo
detectado → arreglo → re-run de la batería.

- **Validación semántica de anclas** ([`js/ai/flashcards.js`](app/js/ai/flashcards.js)):
  `anchorSupported` veta anclas que no RESPALDAN la tarjeta (solapamiento de términos
  significativos, con vía corta si el pasaje contiene la respuesta entera); se valida
  también el `src` que declaró el modelo, no solo la repesca BM25. Una tarjeta sin
  pasaje que la respalde queda SIN ancla (honesto) en vez de con ancla equivocada —
  "clic → salta a la fuente" es el foso; el eval cazó anclas de otra escena.
- **Back matter fuera del muestreo** ([`js/ai/retrieval.js`](app/js/ai/retrieval.js)):
  `isBackMatter`/`isBoilerplate` (licencias, notas del transcriptor, "elogios", "acerca
  del autor"…); flashcards, resumen y mindmap lo excluyen en ámbito libro. Caso real:
  un mazo entero sobre la licencia de Gutenberg. Conservador: apéndices y capítulos
  numerados NUNCA se vetan.
- **Tope al déficit arrastrado** entre trozos de flashcards: sin tope, varios trozos
  flojos volcaban el cupo entero en el último (así salió el mazo-licencia). Mejor mazo
  corto y repartido que completo y monotema.
- **Prompt de tarjetas**: el objetivo del lector pasa de sugerencia a criterio rector
  ("pregunta lo que un examen sobre ese objetivo preguntaría"), idioma como regla dura
  (nunca mezclar — mimo mezcló ES/EN), y veto explícito a material administrativo.
- **Prompt de puntos del resumen**: la cita debe CONTENER la afirmación, no ser del
  tema; un punto sin pasaje que lo respalde no se incluye (pertinencia 3-4/5 en evals).
- **Reintento del trozo de puntos vacío** en el resumen (1 reintento): "El modelo no
  devolvió puntos" era intermitente (2 de 3 con qwen).
- Checks del eval recalibrados: anclas presentes 100% válidas + tarjetas con ancla ≥70%
  (la validación puede dejar tarjetas sin ancla a propósito).
- Tests: `isBackMatter`/`isBoilerplate` (retrieval.spec) y `anchorSupported`/
  `attachSources` con veto y repesca (flashcards.spec).
- **Resultado del re-run** (deepseek): p1-estudiante **4.4 → 4.8** (cobertura 5/9 → 7/9,
  citas 4 → 5, anclas validadas); p4 dentro del ruido del juez (±0.5). **Y el bucle cazó
  una regresión de este mismo cambio**: el objetivo (en ES) prominente arrastró las
  tarjetas al español en un libro EN — dos gates en rojo. Fix: `detectLang` nombra el
  idioma del material en el prompt. Detalle en [`docs/EVALS.md`](docs/EVALS.md) §Primer ciclo.

## 2026-07-16 — EV1: comparativo de modelos con la batería — deepseek confirma, qwen descartado para artefactos

Primer uso real del arnés ([resultados en `docs/EVALS.md`](docs/EVALS.md)): la misma
batería (P1+P4) con `deepseek-v4-flash`, `qwen3.6` y `mimo-v2.5` como modelo principal.

- **deepseek 4.4/4.0, sin incidencias** — sigue de principal (hipótesis ADR-022 ✓).
- **qwen descartado para artefactos de valor**: generó las 15 tarjetas de Relativity
  sobre la LICENCIA de Gutenberg (utilidad 1.0, cobertura 0/9 — la rúbrica multicriterio
  lo cazó; una media simple lo tapaba) y el resumen le falló 2 de 3 intentos. En su
  papel de modelo lite (ADR-022) funcionó bien en los 3 runs.
- **mimo, la sorpresa**: tarjetas 4.8/4.8/4.8 con juez cruzado y el más rápido, pero
  mezcla idiomas (gate rojo) y resumen débil en P4. Se queda en visión.
- Arnés: `evals/compare.mjs` (tabla entre runs), runner tolerante a artefactos fallidos
  (el fallo queda como gate rojo + `summaryError`, no como crash), reintento de red en
  el cliente del juez y muestreo repartido de citas.
- Derivados a investigar: reparto de cupo por chunks en flashcards.js ante bloques
  fallidos; excluir back matter (licencia Gutenberg) del muestreo.

## 2026-07-16 — EV1 F1: batería de evals por persona, con fixtures reales y juez LLM

Primera fase del plan de [`docs/EVALS.md`](docs/EVALS.md): medir la calidad REAL de los
artefactos por persona del LAUNCH_PLAN, con libros de verdad y la app de verdad.

- **Fixtures con licencia libre** (`npm run eval:fixtures`): Einstein *Relativity*
  (Gutenberg, P1 estudiante), *Pro Git 2* (CC, P2 técnico), Constitución BOE en PDF
  (P3 opositor) y el Pedro Páramo del repo (P4). Fuentes/licencias en
  [`evals/fixtures/README.md`](evals/fixtures/README.md); no se versionan.
- **Runner de generación** ([`tests/evals.spec.ts`](tests/evals.spec.ts), tag `@eval`,
  fuera de `npm test`): recorre la app REAL contra la API real — onboarding con el
  objetivo de la persona, flashcards y resumen por la UI de producción — y vuelca
  artefactos + pasajes fuente a `evals/runs/<run>/`.
- **Scoring en dos capas** (`npm run eval:score`): checks deterministas que CAPAN la
  nota ([`evals/check.mjs`](evals/check.mjs): anclas, cloze, duplicados, idioma, citas)
  y juez LLM de otra familia con rúbrica por persona ([`evals/judge.mjs`](evals/judge.mjs):
  fidelidad/atomicidad/utilidad por tarjeta con su pasaje delante, cobertura contra
  conceptos dorados, pertinencia de citas del resumen).
- **Informe** ([`evals/report.mjs`](evals/report.mjs)): REPORT.md con nota por batería,
  gates y los peores ejemplos (el material de mejora).
- `npm run eval` = generar + puntuar. `EVAL_MODEL`/`EVAL_JUDGE`/`EVAL_PHASE` para el
  comparativo de modelos (primer uso previsto del arnés, ver EVALS.md).

## 2026-07-16 — Modelo lite para llamadas auxiliares (routing por tarea, ADR-022)

Las llamadas auxiliares del agente —expansión de consulta (IA7) y atenuación del TOC (T8)—
ya no usan el modelo principal: en nan van a `qwen3.6` (~0.8s con tools vs ~2-4s de
`deepseek-v4-flash`, que "razona" donde no aporta). Chat, resumen, flashcards y mindmap
siguen con el modelo principal. Ver [`DECISIONS.md` · ADR-022](DECISIONS.md).

- **`model` opcional** en `chatStream`/`chatTools` ([`js/ai/llm.js`](app/js/ai/llm.js));
  `getLiteModel()` resuelve: ajuste explícito → `liteModel` del preset (solo nan, verificado)
  → alias del gateway → modelo principal. En proveedores no verificados nada cambia.
- **Nuevo ajuste opcional** "Modelo rápido" en Ajustes → Agente
  ([`js/ui/app-settings.js`](app/js/ui/app-settings.js)), con i18n.
- **Alias `bookreader-lite`** (→ `qwen3.6`, tools) en el gateway de la demo
  ([`workers/gateway`](workers/gateway/src/index.js)).
- **Fix aparte que esto destapó**: `.appset-card` sin `max-height` en escritorio — si la
  sección crecía más que el viewport, el tope del modal (botón de demo incluido) quedaba
  inalcanzable. Ahora scroll interno ([`css/main.css`](app/css/main.css)).
- Tests: override de modelo y resolución del lite en [`tests/llm.spec.ts`](tests/llm.spec.ts).

## 2026-07-16 — El botón de volver a la biblioteca es visible durante toda la carga

Antes solo aparecía al TERMINAR la carga completa (render + locations + portada +
persistencia): en libros grandes tardaba, y si algo se colgaba no había forma de salir.

- **Visible desde el primer instante** de la apertura (desde biblioteca o desde archivo),
  en [`js/app.js`](app/js/app.js). `goToLibrary` lo oculta, como siempre.
- **Salir a mitad de carga es seguro**: guardas de aborto tras cada paso lento
  (`EpubReader.load`, `generateLocations`, `PdfReader.load`) — una carga abandonada no
  re-monta la UI de lectura sobre la biblioteca ni pisa al libro abierto después
  (contadores de generación `epubLoadSeq`/`pdfLoadSeq` + identidad de `currentBook`).
- **El libro queda guardado y segmentado aunque salgas a mitad**: la persistencia en
  biblioteca y el `AiPanel.setBook` se ejecutan nada más renderizar, ANTES del guard
  (el panel ya aísla segmentaciones tardías — cubierto por `book-switch.spec.ts`).
- **Carga fallida desde archivo** → se restaura la biblioteca (antes quedaba una vista
  de lectura vacía sin salida).

## 2026-07-15 — Gestos de página en móvil: sin parpadeo, flick y zonas de toque más estrechas

Tres mejoras del paso de página táctil en EPUB (feedback de uso real en móvil):

- **Anti-parpadeo al parar el dedo a mitad de arrastre**: banda muerta de 3 px (el jitter
  de ±1-2 px del sensor táctil ya no repinta el transform hasta 120 veces/s) + coalescencia
  a 1 repintado por frame con `requestAnimationFrame` (con cancelación del rAF rezagado al
  soltar, para que no pise la animación de giro). En [`js/epub-reader.js`](app/js/epub-reader.js).
- **Menos recorrido para pasar página (estilo Play Books)**: umbral de distancia de
  `min(90px, 18%)` → `min(60px, 15%)` del ancho, y nuevo **flick por velocidad** — un
  deslizamiento rápido (≥0,35 px/ms con ≥24 px en el mismo sentido) pasa página aunque el
  recorrido sea corto. La velocidad sale de una ventana de muestras de 160 ms; si el dedo
  se paró antes de soltar, decide solo la distancia.
- **Zonas de toque de bordes más estrechas**: pasar página por toque baja del 28% al **20%**
  de cada borde (el 60% central alterna las barras) — tocar cerca de la mitad ya no cambia
  de página. Aplicado en las dos copias de `tapZone` ([`js/touch-select.js`](app/js/touch-select.js)
  para táctil y `js/epub-reader.js` para escritorio).

## 2026-07-15 — MON1 F3 · Demo self-service ("Probar la demo sin API key")

La fase que ataca la métrica de activación del LAUNCH_PLAN: probar el agente sin conseguir
una API key. Verificado end-to-end (emisión real, límite de IP, token funcionando, contadores).

- **Gateway — `POST /demo-token`**: emite `br-demo-…` con 30 llamadas (`DEMO_QUOTA`). Guardas
  en capas (ver conversación de diseño en MON1): 1 demo por **IP hasheada** (SHA-256 + salt
  secreto `IP_HASH_SALT`; nunca se almacenan IPs) y día · **disyuntor de emisión**
  (`MAX_DAILY_TOKENS`, 200/día) · **disyuntor de consumo** del tier demo
  (`MAX_DAILY_CALLS`, 2000/día) que acota el gasto máximo diario aunque el abuso sea
  distribuido. Migración `0002_demo_selfservice.sql` (`demo_grants`, `daily_stats`).
- **Cliente — botón "Probar la demo (sin API key)"** en Ajustes → Agente, visible solo sin key:
  llama a `/demo-token` y **autoconfigura** base URL + token + modelo alias (`requestDemoToken`
  en [`js/ai/llm.js`](app/js/ai/llm.js)); el usuario no ve token ni URLs. Errores del gateway
  (agotado del día, red) se muestran en sitio con reintento.
- **Mensajes de error limpios**: los bodies con forma OpenAI (`{error:{message}}`) ahora
  muestran solo el mensaje (`apiErrMsg`), no el JSON crudo — aplica al gateway y a cualquier
  proveedor BYOK.
- Tests: 2 deterministas (stub del endpoint: autoconfiguración y 429 mostrado) en
  [`tests/gateway.spec.ts`](tests/gateway.spec.ts) + el @live existente. Suite completa verde (163).

## 2026-07-15 — MON1 F1 · Gateway de tokens propios (Cloudflare Worker + D1)

Primer backend del proyecto (ADR-021). Proxy OpenAI-compatible desplegado en
`bookreader-gateway.luisgonzalezb93.workers.dev`: la app apunta su Base URL ahí con un token
`br-…` como key y **cero cambios de código** (verificado con la app real, `tests/gateway.spec.ts`
@live).

- **[`workers/gateway/`](workers/gateway/)**: `/v1/models` + `/v1/chat/completions` con
  passthrough SSE, validación de token en D1 y **decremento atómico** de cuota
  (`RETURNING`), cabecera `X-Quota-Remaining`, CORS restringido, tope server-side de
  `max_tokens`, retención cero de prompts.
- **Alias propios** (`bookreader-fast` → deepseek-v4-flash · `bookreader-vision` → mimo-v2.5):
  el proveedor es intercambiable sin tocar configs de usuarios (ADR-021).
- **Demo agotada → 403** con CTA a BYOK (no 429: el cliente lo reintentaría, ADR-021).
- Operación por CLI (emitir/ver/revocar tokens) documentada en
  [`workers/gateway/README.md`](workers/gateway/README.md). Token demo inicial emitido
  (100 llamadas; `GW_TOKEN` en `.env` para el test @live).
- Verificado end-to-end: modelos, chat, streaming, alias→modelo real, cuota 100→99,
  agotamiento (403), revocación (401), app real respondiendo vía gateway.

## 2026-07-15 — P15 · i18n EN/ES (inglés por defecto) + P16 · landing EN y landings por nicho

Prerrequisito del [LAUNCH_PLAN](LAUNCH_PLAN.md): todos los canales de lanzamiento son
angloparlantes y la app/landing estaban 100% en español. Ver P15/P16 en BACKLOG.

- **[`js/i18n.js`](app/js/i18n.js)** (nuevo): i18n estilo gettext sin build — la clave es la
  cadena española original, diccionario EN (~540 entradas), fallback al español, interpolación
  `{x}`. Idioma: localStorage `bookreader_lang`; primera vez `navigator.language` (es\* → es,
  resto → **en**, el idioma de lanzamiento). `translateDom()` traduce el HTML estático
  (`data-i18n` / `data-i18n-attrs`) en el arranque y fija `<html lang>`.
- **~35 módulos cableados a `t()`**: chrome del lector, biblioteca, panel del agente,
  flashcards/estudio/resumen/mapa mental/studio, ajustes generales, licencia/paywall, sync/Drive,
  historial de versiones, backup y errores de `llm.js`. Los helpers comunes traducen en un solo
  punto (`setStatus`, `dialog.js`, `showError`). Plantillas de libreta (nombres+campos) traducidas
  — son UI y prompt a la vez.
- **Selector de idioma** en Ajustes generales → sección nueva "Aplicación" (cambiar = reload).
- **Prompts del agente conscientes del idioma** (sin reescribirlos, riesgo mínimo): el system
  prompt pasa de *"Respondes en español"* a *responde en el idioma del usuario (default: idioma
  de la UI)*; misma directiva en resumen (langRule), HQ&A (idioma del fragmento) y extracción a
  libreta. Los encabezados del resumen estructurado se generan y parsean en ambos idiomas.
- **Tests**: `locale: 'es-ES'` global en Playwright (los 155 E2E históricos siguen verdes tal
  cual) + [`tests/i18n.spec.ts`](tests/i18n.spec.ts) (default EN, interpolación, fallback,
  override por localStorage, camino es-ES). Verificación extra: cobertura del diccionario
  contra todas las llamadas `t()`/`data-i18n` (script ad-hoc, 0 claves huérfanas) y smoke EN
  de ajustes+panel sin errores de consola.
- **Landing (P16)**: raíz [`index.html`](index.html) reescrita en **inglés** con `hreflang`;
  la española vive en [`es/`](es/index.html). Dos landings de nicho en inglés para la ola de
  Reddit: [`anki/`](anki/index.html) (flashcards/estudio, tarjeta interactiva + "every card
  remembers its page") y [`privacy/`](privacy/index.html) (local-first verificable, BYOK, BYOS,
  self-host). CTAs → `app/`.
- `sw.js` de la app: `js/i18n.js` al precache (bump a v90).
- **Detección de idioma en la landing** (patrón "grandes empresas" sin servidor): script inline
  en la raíz — la **preferencia explícita** (`bookreader_lang`, la misma clave que la app) siempre
  gana; sin preferencia, `navigator.language` es\* redirige a `/es/` una vez. Conmutador
  Español/English visible en el nav de ambas landings (`?lang=` fija la preferencia, compartida
  con la app). El SEO ya lo cubría `hreflang`; esto cubre el tráfico directo.
  Test permanente [`tests/landing-lang.spec.ts`](tests/landing-lang.spec.ts) (2º webServer en
  Playwright sirviendo la raíz del repo).

## 2026-07-15 — MON2 · BookReader Pro: licencias Polar + gate de features (modo simulado)

Contraparte de código de [docs/GUIA_MONETIZACION.md](docs/GUIA_MONETIZACION.md). La API de Polar
va **simulada** mientras no existe la cuenta (cualquier key `BKRD-…` activa Pro; `-REVOKED`/`-LIMIT`
reproducen los errores reales); pasar a producción = rellenar `CONFIG` en `license.js`.

- **`js/license.js`** (nuevo): activate/validate contra el customer portal de Polar (CORS abierto,
  verificado — sin backend), ventana offline de **30 días**, degradación a Free sin tocar datos,
  label de activación legible («Chrome · Mac»), evento `license:changed`. El estado viaja en el
  backup y en el sync de Drive **a propósito**: restaurar no quema otra activación (mitiga la
  purga de storage de Safari/ITP).
- **`js/ui/paywall.js`** (nuevo): `ensurePro()` — gate en el momento de intención, modal con la
  familia visual de los diálogos propios.
- **Gates Pro**: flashcards/Anki, mapa mental (solo generar: ver artefactos existentes sigue
  libre), repaso diario (quizzes), plantilla HQ&A y crear perfiles. El chat con el libro y el
  resumen quedan gratis — son la demo (LAUNCH_PLAN).
- **Ajustes → Licencia**: activar key, estado con key enmascarada, portal de cliente, quitar
  licencia local. El error de límite de activaciones enlaza al portal para liberar huecos fantasma.
- **`app.js`**: validación en background al arrancar; toast solo en revocación remota.
- **Tests**: `license.spec.ts` (9 casos: mock, API real stubbeada, ventana 30d, revocación,
  paywall, round-trip de backup, sección de Ajustes) + `seedProLicense()` en los specs de
  features gateadas. 153/153. SW `v89` (precache de los módulos nuevos).

---

## 2026-07-14 — Mapa mental: el setup ya no sale estirado (ancho como el resumen)

El modal del mapa mental usaba 900px de ancho SIEMPRE (dimensionado para el SVG del resultado),
así que la pantalla de configuración —solo un selector y un botón— salía estirada y vacía, distinta
de la del resumen. Ahora la tarjeta arranca cómoda (680px, igual que `sum-card`) y **solo se ensancha
a 900px para el resultado** (donde el SVG lo pide).

- **`mindmap.js`**: `setWide(false)` en setup y "en curso"; `setWide(true)` en el resultado.
- **`main.css`**: `.mm-card` por defecto 680px; `.mm-card--wide` para el resultado. Además, aire
  entre el selector y el botón "Generar mapa" (`.mm-card .ai-ob-start { margin-top }`), que en el
  resumen daba el texto de ayuda y el mapa no tenía → salían pegados. SW `v88`.

---

## 2026-07-14 — Recuperación: purga de entradas huérfanas del manifest de Drive

Las entradas “Sin título” del historial de Drive eran restos de esquemas de identidad viejos:
claves `highlights_`/`bookmarks_` bajo ids **no canónicos** —`epubjs:0.3:…` (book.key() de epub.js)
o el **nombre de fichero**— que `buildSnapshot` convierte en “libros” del manifest, sin título
(el título solo lo pone la biblioteca). Persistían porque la migración a hash solo corre al abrir
un libro (y solo migraba el nombre de fichero) y el sync nunca poda entradas remotas.

- **`recovery.js`**: `purgeOrphans()` borra de Drive (manifest + fichero) y de localStorage las
  entradas bajo ids no canónicos. **Solo** ids no-hash (epubjs/nombre): **nunca** los hash de 64
  hex (canónicos → posible data de otro dispositivo). Destructivo (pierde subrayados viejos no
  migrados que colgaran de esos ids).
- **`app-settings.js`**: botón **“Limpiar entradas huérfanas”** en Datos → Google Drive, con
  confirmación destructiva y recordatorio de backup; tras limpiar, sincroniza el manifest limpio.
- **`tests/purge-orphans.spec.ts`** (nuevo): quita epubjs/nombre, conserva el hash. SW `v86`.

---

## 2026-07-14 — Repaso: árbol estantería→libros (estilo Anki)

El selector de "Repasar hoy" solo dejaba elegir estantería (o Todo). Ahora es un **árbol** como
el de mazos de Anki: cada **estantería** es la categoría padre (con la **suma** de las vencidas de
sus libros) y sus **libros** cuelgan anidados debajo; los libros sin estantería van como "sueltos".
Se repasa a cualquier nivel. El backend (`dueToday`/`decksForScope`) ya soportaba `scope.type==='book'`.

- **`study.js`**: `studyScopes()` devuelve `{ total, shelves:[{name,cards,books:[...] }], looseBooks }`.
- **`library/view.js`**: el selector pinta el árbol (estantería padre en negrita + libros sangrados);
  el chip lo abre si hay elección real (≥1 estantería o >1 libro).
- **`tests/study-scope.spec.ts`**: árbol estantería→libros anidados + sueltos, y selección de libro.
  SW `v85`.

---

## 2026-07-14 — Artefactos: historial (dejan de sobrescribirse)

Generar un resumen (o mapa) ya **no borra el anterior**: cada generación es un artefacto propio y
se conservan todos hasta que el usuario los borra. Antes la clave era `${bookId}:${kind}` (uno por
tipo, se sobrescribía); ahora `${bookId}:${kind}:${id}` (la "puerta de escape" que dejó la auditoría
UX). Los artefactos son locales (no van al sync de Drive).

- **`db.js`**: `putArtifact` genera una clave única por generación (no sobrescribe) y devuelve la
  clave; `deleteArtifact(key)` borra por clave (soporta las legacy sin id).
- **`jobs.js`**: la caché por tipo pasa de un valor a una **lista** (más reciente primero);
  `list(bookId, kind)` / `latest(...)`; `remove(key)` borra un artefacto concreto sin tocar los demás.
- **`summary.js` / `mindmap.js`**: `open({ viewArtifact })` abre un artefacto CONCRETO del historial.
- **`studio.js`**: cada tipo muestra su **historial** de tarjetas (ámbito · citas · fecha), con
  **+ Nuevo** por tipo y **borrar** por artefacto; invitación cuando no hay ninguno.
- **`tests/studio.spec.ts`**: generar dos no sobrescribe; borrar uno deja el otro (+ persistencia).
  SW `v83`.

---

## 2026-07-14 — Studio: galería per-libro de artefactos (guiado por UX, estilo NotebookLM)

Nueva pestaña **"Studio"** en el panel de IA con la galería de artefactos del libro abierto —
resumen, mapa mental y flashcards—, dándoles una casa visible y navegable (antes solo se lanzaban
desde iconos sueltos). Diseño guiado por auditoría UX/UI, inspirado en el panel Studio de NotebookLM.

- **`studio.js`** (nuevo): tarjetas de **tipo fijo** siempre visibles. Los generados muestran
  metadatos (ámbito · nº de citas · antigüedad) + **Abrir** + kebab (**Regenerar** con confirmación
  que reabre el setup, **Borrar** con confirmación). Los no generados aparecen como **invitación**
  (+ Generar). Estados en vivo en la propia tarjeta: **generando** (progreso + cancelar), **error**
  (reintentar), vacío. Reusa el job runner y la persistencia en IndexedDB; sin modelo de datos nuevo.
- **`jobs.js`**: `remove(bookId, kind)` (borra espejo en memoria + IndexedDB, aborta si en curso).
- **`summary.js` / `mindmap.js`**: `open({ mode:'setup' })` fuerza el setup (para "Regenerar").
- Se mantienen los iconos de lanzamiento rápido del toolbar (evitar romper tests/coach mark); el
  "punto único de entrada" que sugiere el agente queda como follow-up.
- **`tests/studio.spec.ts`** (nuevo): vacío → generar → generado → abrir → borrar (+ persistencia).
  SW `v82`.

---

## 2026-07-14 — Fix: "Sincronizando…" eterno (segundo agujero, en el auth)

El timeout por petición anterior solo cubría `drive-provider.js`. Quedaba un `fetch` **sin abort**
en `drive-auth.js` (`tokenRequest`, la renovación del token contra el Worker de Cloudflare): si
esa renovación se colgaba, el ciclo quedaba colgado en `getAccessToken()` **antes** de cualquier
petición a Drive → "Sincronizando…" para siempre y Web Lock retenido.

- **`net.js`** (nuevo): `fetchWithTimeout(url, opts, ms=30000)` con `AbortController`, compartido.
- **`drive-auth.js`** y **`drive-provider.js`**: ambos usan ahora el helper. Cero fetch sin techo
  en el camino de sync.
- **CSS**: con el panel de IA abierto, `#sync-badge` tapaba el botón "Ver" y el input del chat;
  se aparta a la izquierda del panel (`body.ai-open`), como el task-chip.
- **`tests/sync-timeout.spec.ts`** (nuevo): un fetch estancado aborta con `code:'timeout'` pronto,
  no cuelga. SW `v81`.

---

## 2026-07-14 — Fix: las citas del agente no llevaban al pasaje correcto

Al pinchar un chip de cita `[[aN]]` (resumen/chat), la navegación caía en otra página. Diagnóstico
E2E sobre un EPUB real: el CFI almacenado **resuelve al elemento correcto**, pero `rendition.display(cfi)`
de epub.js **mal-pagina el primer display** dentro de una sección larga recién maquetada (calcula la
posición antes de que asienten las columnas por CSS). Medido: solo **10/16** citas caían en la página
correcta; ni colapsar el CFI de rango a punto ayudaba.

- **`epub-reader.js`**: `goTo()` hace ahora un **segundo `display()`** tras un frame, con el layout ya
  estable. Corrige el salto (**10/16 → 15/16**). Barato: la sección ya está cargada y, si el primero
  acertó, el segundo es un no-op sin salto visible. Beneficia también a marcadores y a la navegación
  de búsqueda (mismo `goTo`).
- **`tests/cite-nav.spec.ts`** (nuevo): segmenta el EPUB real, navega por el camino real de la app y
  exige que ≥14/16 citas muestreadas caigan en la página del pasaje. SW `v80`.

---

## 2026-07-14 — Fix: variables CSS inexistentes (menú de repaso invisible)

El selector de ámbito de repaso ("Repasar hoy" → Todo / estanterías) se veía transparente, con
los contadores flotando sobre las portadas y sin poder distinguir qué era qué. Causa: `.lib-study-menu`
—y varios sitios más— usaban custom properties que **no existen** en el tema (`--bg-primary`,
`--bg-secondary`, `--text-primary`, `--text-secondary`), que resuelven a "sin valor" → fondo
transparente y texto invisible, sin error en consola.

- **`main.css`**: mapeadas a las variables reales del tema (`--surface-1/2/3`, `--text`, `--text-soft`).
  Afectaba también al chip de trabajos en segundo plano (`.ai-taskchip`), el documento de resumen
  (`.sum-doc`), el estado de ejecución (`.ai-run-status`) y el propio **`#sync-badge`** (que llevaba
  renderizándose sin fondo).
- **`tests/css-vars.spec.ts`** (nuevo): red de seguridad — falla si cualquier `var(--x)` sin fallback
  no está definida en el CSS. Previene toda esta clase de bug. SW `v79`.

---

## 2026-07-14 — Historial de versiones: overlay dedicado (fin del scroll anidado)

Rediseño guiado por auditoría UX. El historial era un panel inline al **fondo** del modal de
Ajustes → un scroll anidado (lista `max-height:50vh`) dentro de otro scroll: para llegar había
que agotar el scroll del modal y luego pelear con un rectángulo minúsculo. Ahora es un **overlay
propio a pantalla completa** con una **única zona scrollable de altura completa**:

- **`app-settings.js`**: nuevo `#appset-history-overlay` (se apila sobre Ajustes). Tres bandas:
  cabecera sticky (`← Volver` / título / `✕`), buscador sticky y lista `flex:1; min-height:0;
  overflow-y:auto` (sin `max-height`). Drill-down libros→versiones que **reemplaza** el contenido
  en vez de anexarlo. Buscador en vivo (aparece con ≥8 libros). Foco al abrir, `Esc` retrocede un
  nivel o cierra, y al cerrar devuelve el foco al botón que lo abrió. Confirmación antes de
  restaurar.
- **`recovery.js`**: `cleanTitle(raw)` quita el ruido de dominio de z-library
  (`(z-library.sk, 1lib.sk…)`, `(z-lib.org)`) conservando el paréntesis de autores; título con
  `line-clamp:2`.
- Tests: `recovery.spec.ts` cubre `cleanTitle`. SW `v78`.

---

## 2026-07-14 — Sync: timeout por petición + historial navegable

Dos defectos reportados en la vista de Datos → Google Drive:

- **"Sincronizando…" que nunca acaba.** Los `fetch` a Drive no tenían timeout ni abort: una
  petición estancada (red inestable, portal cautivo, Drive lento) dejaba el ciclo colgado para
  siempre, el badge no se limpiaba y —lo peor— el **Web Lock quedaba retenido**, así que ninguna
  pestaña podía volver a sincronizar hasta recargar. `drive-provider.js`: cada petición lleva ahora
  un `AbortController` con techo de **30 s**; al abortar, el ciclo lanza error → `syncNow` pasa a
  `'error'`, libera el lock y el intervalo reintenta a los 90 s.
- **Historial de versiones sin salida y con scroll minúsculo.** `app-settings.js`: cabecera con
  botón **← Volver** (versiones → libros) y **Cerrar** (libros → oculto); las filas de versiones se
  contienen ahora en `.appset-history-list` con scroll propio (antes solo scrolleaba la lista de
  libros, y las versiones desbordaban el modal). SW `v77`.

---

## 2026-07-14 — Identidad de libro unificada (subrayados/marcadores → hash)

Causa de fondo del manifest de sync ensuciado: subrayados y marcadores se keyeaban con el
**nombre del fichero** (`fileBaseId`) —y en versiones viejas con `book.key()` de epub.js—
mientras biblioteca, agente y artefactos usan el **hash SHA-256** del contenido. El mismo libro
aparecía bajo varios ids → duplicados y entradas sin título.

- **`highlights.js` / `bookmarks.js`**: nueva `migrateBook(oldIds, newId)` que fusiona (merge por
  uid, LWW, sin duplicar) los datos guardados bajo ids antiguos en el id canónico (hash) y borra
  las claves viejas. Idempotente.
- **`app.js`**: al abrir un libro (fichero nuevo o desde la biblioteca) se calcula el hash primero,
  se **migra** `nombre-fichero → hash` y se keyean subrayados/marcadores **por el hash**. Los
  datos existentes se consolidan al abrir cada libro, sin pérdida.
- Tests: `tests/book-identity.spec.ts` (fusión por uid, borrado de clave vieja, idempotencia). SW `v76`.

> Nota: las entradas viejas del manifest en Drive (nombre/epubjs) persisten hasta que se limpien;
> ahora salen claramente marcadas "Sin título" en Recuperación. Una purga del manifest en Drive es
> un paso aparte (destructivo) si se quiere el borrón y cuenta nueva.

---

## 2026-07-14 — Vista de recuperación usable + chip/badge sin solaparse

Arreglos de UX sobre problemas observados (no tocan la identidad de libros, causa de fondo).

- **Vista de recuperación (Ajustes → Datos)**: la lista de libros no tenía scroll y mostraba
  ids crudos. Ahora tiene **scroll** (`max-height`), los libros **identificables van primero**,
  y los que no tienen título (solo subrayados/marcadores, keyed por `book.key()` de epub.js) se
  marcan **"Sin título · <id corto>"** en vez del hash entero.
- **Chip de trabajos vs badge de sync**: ambos vivían abajo-derecha y se solapaban. Con un chip
  activo, el badge `#sync-badge` sube (`body.has-taskchip`).
- SW `v75`.

> Nota (backlog): la raíz de los "registros imposibles de identificar" es que subrayados/marcadores
> se keyean con `book.key()` de epub.js mientras biblioteca/IA usan el hash del fichero → el manifest
> de sync mezcla dos espacios de id. Unificar la identidad es un cambio con migración (pendiente).

---

## 2026-07-14 — Persistencia de resúmenes y mapas mentales (IndexedDB)

El caché de resúmenes/mapas era solo en memoria → se perdía al recargar o cerrar (y había que
re-generar, pagando LLM). Ahora se persisten en IndexedDB y sobreviven a cierres/recargas.

- **`db.js` v6**: nuevo store **`artifacts`** (keyPath `${bookId}:${kind}`, índice `bookId`) con
  `getArtifacts` / `putArtifact` / `deleteArtifact`. Se validan contra **`SEG_VERSION`**: si el
  libro se re-segmenta (anclas nuevas), el artefacto viejo se descarta (evita citas rotas).
- **`jobs.js`**: al terminar un trabajo escribe el resultado en `artifacts`; `loadForBook(bookId)`
  trae los ya generados al espejo en memoria (sin pisar uno más reciente de la sesión).
- **`panel.js`**: `Jobs.loadForBook(bookId)` en `setBook` → al abrir un libro, sus resúmenes/mapas
  ya generados están disponibles para reabrir al instante.
- Tests: persistencia en `artifacts` + restauración vía `loadForBook`. SW `v74`.

---

## 2026-07-14 — Resumen y mapa mental NO BLOQUEANTES ("sigue leyendo, te aviso")

Generar un resumen/mapa (1-4 min, varias llamadas al LLM) bloqueaba: había que mirar el modal
sin poder leer. Como en el chat, ahora la generación va en segundo plano y avisa al terminar.

- **`js/ai/jobs.js`** (nuevo): runner de trabajos pesados de IA. Un trabajo a la vez (las
  llamadas ya se serializan en llm.js), estado (running/done/error/cancelled) con progreso,
  **caché de resultado por libro+tipo**, y cancelación al cambiar de libro. Los modales aportan
  la función `run` (el bucle map-reduce, ahora desacoplado del DOM).
- **Vista "en curso"**: al Generar, el modal ofrece **"Seguir leyendo"** (suelta el modal, el
  trabajo sigue) y "Cancelar". Cerrar (X/Escape/clic-fuera) ya **no** cancela: solo suelta.
- **`js/ai/jobs-ui.js`** (nuevo): **chip flotante** de progreso ("Resumen 3/6" con anillo) que
  persiste mientras lees y sirve para reabrir; al terminar, se convierte en "Ver resumen".
- **`js/ai/toast.js`** (nuevo): aviso no intrusivo abajo. Al terminar → toast **"Resumen listo ·
  Ver resumen"** (acción reabre el resultado); en error → "Reintentar". Vibración PWA opcional.
- **Reabrir = instantáneo desde caché** (y arregla el coste oculto: antes, clicar una cita
  cerraba el modal y reabrir **regeneraba** 1-4 min; ahora se restaura al instante). Botón
  **"Regenerar"** en el resultado para rehacerlo. Feedback **"Copiado ✓"** al copiar.
- Panel: `JobsUI.init()` + openers, y `Jobs.cancelForBookChange` en `setBook`.
- Tests: `tests/jobs.spec.ts` (flujo en segundo plano + aviso + reabrir; cancelar desde chip).
  SW `v73`.

---

## 2026-07-14 — P14.2: mapa mental estilo NotebookLM (etiquetas cortas + hover)

Con frases enteras en cada hoja, el mapa se cortaba entero ("…"). Lección de NotebookLM: el
mapa es de NAVEGACIÓN, no un volcado de texto → **rótulos cortos de concepto** en los nodos y
el **detalle detrás de la interacción**.

- **Etiquetas cortas**: el `map` del mapa (`mapPrompt`) ahora extrae CONCEPTOS (2-6 palabras),
  no frases; el `reduce` (`treePrompt`) pide rótulos de 2-5 palabras. Como bonus, inputs cortos
  → el JSON del reduce ya no se trunca → el árbol temático sale mucho más a menudo (antes caía
  al fallback por capítulos). `clampWords` garantiza que ninguna etiqueta se recorte con "…"
  (recorte por palabra completa; el texto va al tooltip).
- **Hover = cita real**: cada nodo lleva un `<title>` SVG con el texto del pasaje (por su ancla,
  vía retrieval) — al pasar el ratón se ve la frase del libro, no una paráfrasis. Clic sigue
  saltando al pasaje.
- **Fallback pulido**: los rótulos de rama del fallback se acortan (`tidyChapter`: quita "1 ",
  "Part 2", "appendix C", subtítulos tras ":") y también usan conceptos cortos como hojas.
- **Filtro de front-matter** (`retrieval.isFrontMatter`, compartido con el resumen): fuera
  "Cover", "Index", "Preface", "about the cover illustration"… de mapas y resúmenes.
- Verificado con generación real (mimo-v2.5) del libro *Knowledge Graphs and LLMs in Action*:
  mapa temático en español, 0 etiquetas cortadas, 16 hojas clicables con tooltip. SW `v72`.

---

## 2026-07-14 — P13.1: resumen estructurado, más rico y multi-idioma correcto

El resumen se veía corto y con defectos: TL;DR cortado a media palabra, viñetas coladas en
inglés dentro de un resumen en español, y una viñeta sin cita. Rediseño a **resumen
estructurado** con **selector de profundidad** (Breve / Estándar / Detallado), verificado
generando resúmenes **reales** (mimo-v2.5) de DDIA (de ~2.000 → ~9.100 caracteres en Estándar).

- **Formato estructurado** (`js/ai/summary.js`): portada (**TL;DR** + **Ideas principales** en
  prosa) → **secciones por capítulo** con viñetas citadas (agrupadas por el capítulo real de
  cada ancla, en orden de lectura) → cierre (**Qué llevarte**, accionable). Todo se arma como
  un markdown y se renderiza de una (`mdToHtml` ya soporta encabezados/listas).
- **Selector de profundidad**: Breve (lista plana, ~24k tokens de cobertura), Estándar
  (estructurado, 48k, por defecto), Detallado (estructurado, 80k, más viñetas por sección).
  Más profundidad = más cobertura y más llamadas.
- **Tres bugs corregidos**: (1) el TL;DR se truncaba porque el reduce tenía `maxTokens: 300` y
  los modelos de razonamiento lo agotaban pensando → subido a 1500-1600 (map 900→1500); (2)
  la regla de idioma decía "mismo idioma que los pasajes" (inglés en libros en inglés) → ahora
  se ancla al idioma del **objetivo** del lector; (3) las viñetas sin cita válida se descartan
  (integridad del foso citado).
- Tests: `tests/summary.spec.ts` actualizado (estructura `.sum-doc`) + caso de modo Breve. SW `v71`.

---

## 2026-07-14 — P14.1: el mapa mental, legible y sin solapes (calidad)

El primer mapa real (DDIA) salía inservible: ramas anónimas "Ideas 1…5", hojas cortadas a
21 caracteres e ilegibles, y nodos amontonados. Tres arreglos, verificados generando mapas
**reales** (mimo-v2.5) de un libro técnico (DDIA) y uno de ficción (Lituma en los Andes).

- **Reduce robusto (la raíz de "Ideas N")**: los modelos de razonamiento gastan miles de
  tokens "pensando" antes del JSON; con el cupo antiguo (1400) agotaban el presupuesto y
  emitían JSON vacío/truncado → el mapa temático caía siempre al fallback. Ahora: `maxTokens`
  del reduce 1400→**5000** (y map 900→1500), `extractJson` **repara JSON truncado** (cierra
  cadenas/objetos abiertos), y el fallback agrupa por **capítulo real** del pasaje (nunca más
  ramas anónimas "Ideas N"). Además se acotan las viñetas a 20 (muestreo uniforme) para que
  el JSON quepa holgado y el mapa no se sature.
- **Legibilidad**: las etiquetas se **envuelven en 2 líneas** (`wrapLabel`) en vez de
  truncarse a 21 car.; hojas hasta ~44 car. legibles.
- **Anticolisión**: layout radial que reparte todo el círculo **proporcional al nº de hojas**
  (densidad angular constante) y **alterna el radio par/impar** de hojas contiguas, resolviendo
  el solape cerca del eje vertical (donde manda el ANCHO de la píldora, no el alto). El lienzo
  **se auto-ajusta** al contenido (viewBox por bounding box), así nada se recorta. PNG a **2×**.
- SW `v70`.

---

## 2026-07-14 — P14: mapa mental radial del libro/capítulo

Botón "Mapa mental" en la barra del agente → un mapa radial SVG del contenido, con las
hojas citando su pasaje. El artefacto compartible (PNG para redes) que hace marketing.

- **`js/ai/mindmap.js`**: selector de ámbito + map (viñetas citadas por trozo) + reduce
  (una llamada → árbol JSON `{title, branches:[{label, children:[{label, src}]}]}`, con
  parseo tolerante y fallback a mapa plano si no parsea). Render **radial SVG** (nodo
  central → ramas de colores de marca → hojas), curvas de Bézier, pills. Hojas con `src`
  mapeado a ancla real son clicables (`.mm-cite`) → saltan al pasaje y cierran el modal.
  Export a **PNG** (rasteriza el SVG en canvas, para compartir) y a **SVG**.
- Botón `#ai-convo-mindmap` en la barra del panel. Reutiliza el troceado y el map de
  summary/flashcards; el retrieval del agente da los pasajes citados.
- Tests: `tests/mindmap.spec.ts` (2) — mapa con ramas/hojas citadas, y clic→navega.
  Verificado visualmente en navegador (radial coherente con la marca). SW `v69`.

---

## 2026-07-13 — P13: resumen elegante citado del libro/capítulo

Botón "Resumen" en la barra del agente → TL;DR + puntos clave, cada uno citando su
pasaje [[aN]] (clic → salta al libro). El pitch "entender más rápido" con el foso citado.

- **`js/ai/summary.js`**: modal con selector de ámbito (capítulo / libro entero, muestreo
  round-robin hasta 36k tokens). Map-reduce: cada trozo → viñetas Markdown citadas; una
  llamada final → TL;DR. Render con `renderWithCitations` (las [[aN]] se vuelven botones
  `.ai-cite` clicables); el clic delega en `navigateCite` del panel → salta al pasaje y
  cierra el modal. Exportar a Markdown y copiar. Reutiliza `buildChunks` de flashcards,
  el retrieval del agente y el render de citas del chat.
- Botón `#ai-convo-summary` en la barra del panel, junto a flashcards.
- Tests: `tests/summary.spec.ts` (2) — TL;DR + puntos citados clicables, y clic→navega. SW `v68`.

---

## 2026-07-13 — P12: repasar flashcards por libro y por estantería

Antes "Repasar hoy" mezclaba los mazos de todos los libros; ahora se puede acotar.

- **`study.js`**: `dueToday(scope)` y `openToday({scope})` aceptan un ámbito
  `{type:'all'|'book'|'shelf', …}`; `decksForScope` filtra los mazos (por `bookId`, o
  por los libros de una estantería vía `shelfIds`). Nuevo `studyScopes()` devuelve el
  total global + una entrada por estantería con vencidas (para el selector).
- **Selector en la biblioteca**: el chip "Repasar hoy · N" abre un popover con "Todo · N"
  y una fila por estantería con vencidas; elegir una abre el modo Estudiar de ese ámbito.
  Si no hay estanterías con vencidas, repasa todo directo (flujo rápido de siempre). El
  repaso "por libro" ya existía desde el mazo del modal de flashcards.
- Reusa infra existente: mazos por `bookId`, estanterías (`library/store.js`), y
  `Study.open({decks})` que ya aceptaba un subconjunto. Habilita gate Pro futuro
  (repaso por estantería). Tests: `tests/study-scope.spec.ts` (3, incl. UI del selector). SW `v67`.

---

## 2026-07-13 — P11: compartir una frase subrayada como tarjeta-cita

Botón "Compartir" en un subrayado → genera una imagen PNG con la cita para redes.

- **`js/share-card.js`**: renderiza la cita en un canvas con las **proporciones de la
  skill libro-quote del content-engine** —1080×1080, 2 columnas (portada prominente ~40% /
  cita ~60%)— y tokens de marca (papel cálido `#faf8f3`, cita en serif Source Serif 4,
  chip emerald "BookReader"). La **portada** sale de la biblioteca local (la del libro
  leído: EPUB embebido o 1ª página del PDF), no de Open Library → sin llamada externa,
  coherente con la privacidad. Auto-ajuste de tamaño de fuente y word-wrap; sin portada,
  la cita ocupa todo el ancho. `shareQuote` usa **Web Share** con ficheros si el navegador
  lo soporta; si no, descarga el PNG. Todo en local, la imagen se genera en el dispositivo.
- Botón en el **tooltip de selección** (EPUB y PDF) y en cada **subrayado del sidebar**.
  `app.js` fija título/autor del libro (`setBookMeta`) al abrir para la atribución.
- Tests: `tests/share-card.spec.ts` (3) — PNG válido 1080², cita larga sin romper,
  fallback a descarga sin Web Share. Verificado visualmente en navegador. SW `v66`.

---

## 2026-07-13 — Citas del agente: resaltan el TROZO exacto, no la página entera

Al pulsar una referencia del agente, además de navegar, se señala el pasaje exacto.

- **EPUB**: el ancla pasa de CFI de **elemento** a CFI de **RANGO** sobre el texto del
  bloque (`segment.js`: `cfiFromRange(selectNodeContents(el))`, fallback a `cfiFromElement`).
  El resaltado transitorio que ya existía (`annotations.highlight`, app.js) ahora marca el
  fragmento en vez de fallar. Requiere re-segmentar → **SEG_VERSION 4→5** (automático al abrir).
- **PDF**: antes destellaba la página entera ("no teníamos los rects del pasaje"). Ahora se
  **localiza el texto del pasaje en la capa de texto de pdf.js** (`pdf-locate.js` ·
  `rangeForText`: tolera texto partido en muchos `<span>` y blancos irregulares, con fallback
  al prefijo), se convierte a rects fraccionales (`pdfFractionalRects`, ahora exportada) y se
  pinta un overlay transitorio (`.pdf-cite-hl`, 2.8s). Si no se localiza → destello de página
  (sin regresión). `panel.js` pasa el texto del pasaje (del corpus indexado) a `onCite`.
- Tests: `tests/pdf-locate.spec.ts` (2) — match cruzando spans, offset correcto, blancos y
  prefijo. EPUB verificado en navegador real (1495/1495 anclas con CFI de rango). SW `v65`.

---

## 2026-07-13 — Sync Fase 3 (parte 1): recuperación de versiones anteriores (P7)

Red de seguridad del sync: recuperar datos borrados o perdidos desde el historial
que Drive conserva de cada fichero. Reduce el miedo a activar el sync automático.

- **`js/sync/recovery.js`**: `listBooks` (libros con datos, del manifest),
  `listVersions(bookId)` (revisiones del fichero del libro, recientes primero),
  `previewVersion` (resumen de items vivos sin aplicar) y `restoreVersion`. Semántica
  de recuperación, no reversión ciega: re-afirma los items **vivos** de la versión
  elegida (updatedAt = ahora, sin tombstone) y los fusiona → recupera lo borrado tras
  esa fecha, gana el próximo sync (se propaga a los otros dispositivos) y conserva lo
  más nuevo. Reversible. Usa la API de revisiones de Drive ya existente (Fase 1).
- **UI** en Ajustes → Datos → "Historial de versiones": elegir libro → lista de
  versiones por fecha (la actual marcada, no restaurable) → Restaurar → recarga.
- Tests: `tests/recovery.spec.ts` (4), incl. el caso central (borrar un subrayado,
  sincronizar, recuperarlo de una versión previa conservando lo añadido después).
  `drive-mock.ts` gana soporte de revisiones. Suite: 120 ✓. SW `v64`.
- Verificado en navegador real: clic en Restaurar → el subrayado borrado vuelve con su nota.
- Pendiente de Fase 3: WebDAV (2º proveedor), manejo fino de errores de usuario,
  y (opcional) sincronizar los ficheros de libro.

---

## 2026-07-13 — Sync Fase 2b: SyncEngine automático — sync sin botones (P7)

El motor que cierra la Fase 2: pull→merge→push automático, sin que el usuario
toque "Guardar"/"Restaurar". Conectar Drive en Ajustes ya activa el sync continuo.

- **`js/sync/engine.js`**: ciclo `pull → merge → push`. Pull lee el manifest y solo
  los libros con etag remoto nuevo (guardado en `sync_state`), fusionándolos por uid.
  Push sube los libros con `updatedAt` local mayor que el remoto, `ifMatch` por etag,
  manifest el último. **412** (otro dispositivo escribió) → reintenta el ciclo con
  backoff+jitter (máx. 3); `sync_state` se persiste tras cada escritura para no
  rebotar contra los propios etags. Token revocado → estado `reconnect` sin bucle.
- **Triggers**: al arrancar (`syncOnLoad`), tras cambios locales (debounce 4s), cada
  90s con la pestaña visible, y flush al ocultar la pestaña. **Multi-pestaña**: Web
  Locks (`bookreader-sync`, `ifAvailable`) → solo una pestaña sincroniza a la vez.
- **Posición de lectura sincronizada**: `saveLastPosition`/`saveLastPage` sellan el
  valor con `*At` (LWW de escalares) y emiten `bookreader:data-changed`. En el sync
  automático (`mode:'merge'`) los escalares solo ganan si su sello es más reciente;
  en un Restaurar explícito (`mode:'restore'`) gana remoto.
- **Sin `location.reload()`** (el error de arete): un merge remoto emite
  `bookreader:remote-applied` y la sidebar re-renderiza subrayados/marcadores en sitio.
- **Badge** de estado (abajo-derecha): `syncing | error | reconnect` (clic en
  reconnect abre Ajustes → Datos). `setOnChange` de highlights/bookmarks pasa a lista
  (UI + engine conviven). Escrituras del propio merge no re-disparan push.
- Tests: `tests/sync-engine.spec.ts` (7) + `tests/drive-mock.ts` compartido — primer
  push, pull+re-render, 412-retry, posición por LWW, reconnect, no-op sin token, ida y
  vuelta A↔B. Suite: 116 ✓. SW `v63`.

---

## 2026-07-12 — Sync Fase 2a: merge por item — restaurar ya no pisa, fusiona (P7)

Primer tramo del SyncEngine: el merge determinista del plan, adelantado al Restaurar
manual. Caso cubierto: el mismo libro con notas distintas en dos dispositivos.

- **`js/sync/merge.js`**: unión por `uid`, LWW por item (`updatedAt` mayor gana),
  tombstones se propagan (y una edición posterior al borrado resucita). En empate
  exacto gana el borrado (determinista). Conmutativo e idempotente (A⊕B == B⊕A,
  A⊕A == A) — verificado por test.
- **`restoreSnapshot()` fusiona**: subrayados/marcadores por item; mensajes/notas
  (IDB) casan por `uid` **conservando el id local** (el id autoincremental jamás se
  importa crudo: mismo id ≠ mismo registro entre dispositivos); convos por id global
  con LWW por `lastUsedAt`; escalares sin `updatedAt` (posición, ajustes) gana remoto
  en un Restaurar explícito. Nunca borra datos locales que el remoto no conozca.
- Tests: `tests/merge.spec.ts` (3) — propiedades algebraicas del merge, escenario
  dos-dispositivos end-to-end (A guarda, B con notas propias restaura → unión sin
  pérdidas, LWW en el pasaje compartido), remapeo de ids en IDB. Suite: 109 ✓. SW `v62`.
- Falta de la Fase 2: SyncEngine (pull→merge→push con reintento en 412), triggers
  automáticos (arranque/debounce/periódico/visibilitychange), lock multi-pestaña, badge.

---

## 2026-07-12 — Sync Fase 1: DriveProvider + Guardar/Restaurar en Drive (P7)

Primer proveedor de almacenamiento sobre la interfaz `StorageProvider` del plan
([`SYNC_PLAN.md`](SYNC_PLAN.md)). Hito verificado por test: guardar en Drive, borrar
datos locales, restaurar → todo vuelve (tombstones incluidos).

- **Auth** (`js/sync/drive-auth.js`): authorization-code + PKCE en popup
  (`auth/callback.html` reenvía el code por BroadcastChannel); intercambio y refresh
  vía Worker de Cloudflare. El `refresh_token` vive en localStorage **excluido del
  backup** (SECRET_KEYS); el access token solo en memoria. Token revocado → estado
  "reconectar", sin bucles de error.
- **Provider** (`js/sync/drive-provider.js`): `list/read/write/remove` sobre
  `appDataFolder` (REST v3, multipart, portado de arete), 401 → refresh + un reintento.
  Concurrencia optimista con `version` como etag: `write(..., {ifMatch})` falla con
  `err.code=412` si el remoto cambió (mejor esfuerzo; el retry-loop llega en Fase 2).
  API de revisiones lista para el recovery de Fase 3.
- **Layout por-libro** (`js/sync/layout.js`): `bookreader/manifest.json` +
  `settings.json` + `books/<id>.json` (subrayados/marcadores crudos con tombstones,
  posición, convos, mensajes, notas, ratings). El manifest se sube el último para no
  indexar estados a medias. Secretos (`ai_key`, `drive_refresh_token`) jamás viajan.
- **UI** en Ajustes → Datos: Conectar/Desconectar Drive, Guardar y Restaurar con
  progreso; restaurar fusiona (semántica del import de backup).
- Tests: `tests/drive-sync.spec.ts` (4) con Drive y Worker mockeados por interceptación
  de red — hito completo, layout, exclusión de secretos, 412, reconectar. Suite: 106 ✓.
- SW `v61`: precache de `js/sync/*` y `auth/callback.*`.

---

## 2026-07-12 — Sync Fase 0: modelo de datos mergeable + Worker de auth (P7)

Base del sync multi-dispositivo según [`SYNC_PLAN.md`](SYNC_PLAN.md). Shippeable sola:
mejora también el backup (los borrados ya no "resucitan" al restaurar sobre datos vivos).

- **Identidad estable por item** (`js/sync/schema.js`): subrayados, marcadores, mensajes,
  notas y decks llevan `uid` global (EPUB/bookmarks: el CFI — mismo pasaje → mismo uid en
  cualquier dispositivo; PDF/IDB: UUID) + `updatedAt` (LWW por item en el merge futuro).
- **Tombstones**: borrar subrayados/marcadores/notas marca `deleted/deletedAt` en vez de
  filtrar el array — el borrado podrá propagarse entre dispositivos. `getAll()`/`getNotes()`
  ocultan tombstones (la UI no cambia); `getAllRaw()` los expone para sync/backup. Re-crear
  un item borrado (mismo CFI) lo resucita conservando el uid. Purga física a los 30 días.
- **Migración idempotente al arrancar**: backfill de `uid`/`updatedAt` en datos existentes
  (localStorage por prefijo + cursor sobre `messages`/`notes`/`decks` en IDB), marca
  `sync_schema_migrated`. `importBackup()` re-aplica el backfill (backups antiguos sin uid).
- **Infra de auth Drive** (`workers/auth/`): Cloudflare Worker stateless desplegado
  (`bookreader-auth.luisgonzalezb93.workers.dev`) con `/auth/exchange` y `/auth/refresh` —
  custodia el `client_secret` de Google (secret de wrangler), CORS a localhost:8000 +
  luisgonzalezbernal.com, PKCE. Guías en `docs/GUIA_CLOUDFLARE.md` y `docs/GUIA_MONETIZACION.md`.
- Tests: `tests/sync-schema.spec.ts` (6) — backfill idempotente, tombstone+resurrección en
  highlights/bookmarks, uid estable en IDB, tombstone de notas, purga por TTL. Suite: 102 ✓.

---

## 2026-07-09 — Reorganización de URLs: landing en la raíz, app en /app/

El landing pasa a ser la portada (`/bookreader/`) y la app se muda a `/bookreader/app/`.
Como toda la app usa **rutas relativas** (`js/…`, `sw.js`, manifest `start_url: "."`), el
árbol se movió a `app/` sin tocar una sola ruta interna; solo se ajustaron los ficheros que
nombran `js/`/`sw.js` (eslint, `package.json`, `playwright.config.ts` sirve `app/` como raíz).
- Datos del usuario **intactos**: IndexedDB/localStorage son por-origen, no por-ruta.
- **SW auto-destructor** en la raíz (`sw.js`): los clientes que instalaron la app cuando vivía
  en `/bookreader/` limpian su registro y cachés viejas (sin tocar IndexedDB) y recargan al
  landing. La app nueva registra su propio SW con scope `/bookreader/app/` (CACHE `v60`).
- El landing referencia las fuentes/iconos de la app (`app/fonts`, `app/icons`) y su CTA lleva a `app/`.

---

## 2026-07-08 — Flashcards: generación por trozos con function calling (map-reduce)

Rediseño del pipeline de generación al patrón profesional **restringir > presupuestar >
validar > degradar** (la iteración anterior solo endurecía el parser):
- **Troceo de entrada** ([`buildChunks`](js/ai/flashcards.js), pura): el material se divide en
  trozos de ~10k tokens y cada llamada produce SOLO las tarjetas de su trozo, con **cupo
  proporcional de suma exacta** (`allocateCounts`, resto mayor) y arrastre de déficit. El
  truncado se vuelve **imposible por diseño** (entrada y salida acotadas — clave con modelos
  reasoning), hay éxito parcial (un trozo fallido no tira el mazo, se avisa) y el progreso es
  real. Además el **capítulo ahora se cubre ENTERO** (antes se cortaba a 12k tokens); el libro
  entero mantiene su muestra de 40k (coste acotado).
- **Function calling en vez de JSON-en-prosa**: las tarjetas llegan como argumentos del tool
  `create_flashcards` con schema (reusa `chatTools`, fiable en nan/DeepSeek sin streaming —
  spike E5). **Escalera de robustez** por trozo: tool forzado → tools `auto` + recordatorio →
  fallback a texto con el parser tolerante (proveedores BYOK sin tools); el escalón que
  funciona se recuerda para los trozos siguientes. Un tool_call con `cards:[]` es válido
  ("este trozo no da más"), no un fallo.
- **Anti-duplicados entre trozos**: cada llamada recibe los frentes ya generados.
- **Verificado en vivo** (DDIA real, API nan): 2 trozos × tool forzado → 15/15 tarjetas, sin
  tocar el fallback.

---

## 2026-07-08 — Fix · Flashcards: "JSON no encontrado" con modelos reasoning

El modelo por defecto (`deepseek-v4-flash`) es *reasoning* y su razonamiento consume el mismo
cupo de `max_tokens` (4096 global) que la salida: pidiendo 15-30 tarjetas, el array JSON se
cortaba —a veces antes del primer `[`— y `parseCards` lanzaba *"La respuesta no contiene tarjetas"*.
Tres arreglos que atacan las tres causas:
- **Presupuesto escalado** ([`flashcards.js`](js/ai/flashcards.js)): `maxTokens = min(8192, 2500 + count·220)`
  para la generación; `chatStream` ([`llm.js`](js/ai/llm.js)) ahora acepta `maxTokens` (antes fijo).
- **Parser robusto** (como `parseExpansion` de IA7): `parseCards` deja de usar `indexOf('[')`
  —frágil ahora que el prompt y los pasajes llevan marcadores `[[aN]]`— y extrae los objetos JSON
  **balanceados** con `"front"` (reusa `balancedObjects`), ignorando `<think>…</think>` y las llaves
  del razonamiento. **Salva las tarjetas completas de una respuesta truncada** (mejor N que un error).
- **Rescate del canal de razonamiento:** si el `content` viene vacío, se intenta parsear el
  `reasoning_content` (algunos modelos vuelcan ahí el JSON); y si la respuesta se truncó, se avisa
  cuántas tarjetas se recuperaron en vez de descartarlas.

---

## 2026-07-08 — P10 · Modo Estudiar · fase 3: racha y mini-stats

El refuerzo del hábito: **racha de días** estudiando (🔥 en la pantalla final; `bumpStreak`/
`currentStreak` puros en [`srs.js`](js/ai/srs.js), idempotentes por día, persistidos en
localStorage) y **mini-stats por mazo** en el modal (nuevas · aprendiendo · maduras, criterio
Anki: madura = intervalo ≥ 21d). El gate Pro del backlog queda fuera a propósito: no existe
infra de licencias y no es parte de esta feature.

---

## 2026-07-08 — P10 · Modo Estudiar · fase 2: fuente citada ("ver en el libro")

El moat del repaso: cada tarjeta guarda su **ancla de origen** y al repasar puedes saltar a la
página/CFI exacta de donde salió — lo que ni Anki ni ChatGPT+PDF pueden hacer.
- Generación ([`flashcards.js`](js/ai/flashcards.js)): los pasajes van al LLM **con su marcador
  `[[aN]]`** (~5% más tokens) y se pide `"src"` por tarjeta; `attachSources` **valida** el id
  (los modelos los inventan) y si falta/no existe lo **repesca por BM25** con el contenido de la
  tarjeta, prefiriendo su capítulo declarado. Best-effort: sin acierto, la tarjeta queda sin salto.
- Repaso ([`study.js`](js/ai/study.js)): botón **"Ver en el libro"** al voltear → navega por el
  **deep-link del router** (`#book=<id>&loc=<cfi|página>`): reposiciona si el libro está abierto
  o **lo abre de cero** (la cola global cruza libros; el id del mazo y el de la biblioteca son el
  mismo hash). El modal de flashcards se cierra al saltar (`onNavigate`).

---

## 2026-07-08 — P10 · Modo Estudiar · fase 1: repetición espaciada in-app

Las flashcards dejan de ser solo un export a Anki: ahora se **repasan dentro de la app** con
repetición espaciada (SM-2), creando el bucle de retorno diario que faltaba. Decisiones en
BACKLOG · P10 (SM-2 sobre FSRS; overlay, no pestaña; por-mazo Y cola global).

- Nuevo [`js/ai/srs.js`](js/ai/srs.js): scheduler **SM-2 puro** (sin DOM/DB) — `grade` con 4 notas
  (otra vez/difícil/bien/fácil), `isDue`/`dueCount`/`deckStats` y previews de intervalo para los
  botones. `due` en días de calendario local. Estado `card.srs` **inline en el mazo** (sin bump de
  esquema; migrable a FSRS: guarda reps/lapses/ease/interval/due/lastReview).
- Nuevo [`js/ai/study.js`](js/ai/study.js): overlay de sesión — voltear (espacio), autoevaluar
  (teclas 1-4), re-encolado de "otra vez" en la misma sesión, cloze con huecos `[…]`/`[pista]` y
  revelado resaltado. **Persiste tras cada tarjeta** (cerrar a medias no pierde nada).
- Dos puertas: botón **"Estudiar"** con badge de vencidas por mazo (modal de flashcards) y chip
  **"Repasar hoy · N"** en la estantería (cola global: une lo vencido de todos los mazos).

Tests: [`tests/srs.spec.ts`](tests/srs.spec.ts) (unit del scheduler, fechas inyectadas) y
[`tests/study.spec.ts`](tests/study.spec.ts) (E2E: chip → sesión → persistencia → cloze → cola global).

---

## 2026-07-06 — IA7 · fase 2: golden @live medido (el valor está en cross-lingüe)

Golden de retrieval sobre **DDIA real** con la API real ([`tests/retrieval-hyde.spec.ts`](tests/retrieval-hyde.spec.ts),
`npm run test:ai`), midiendo si el retrieval encuentra el pasaje correcto con la pregunta cruda vs. con la
expansión (unión). Resultado, honesto:
- **Mismo idioma (EN):** BM25 crudo ya recupera **6/6** a top-40 → la expansión **no mejora el recall**
  (coherente con [ADR-014](DECISIONS.md)) pero **nunca empeora** (invariante de la unión, verificado).
- **Cross-lingüe (ES→EN):** crudo **0/5** → con expansión **4/5**. Aquí HyDE **mueve la aguja**: es el
  caso real (leer libros técnicos en inglés preguntando en español); sin expansión BM25 no cruza el idioma.

Además, `parseExpansion` ahora ignora bloques `<think>…</think>` y prueba los objetos JSON balanceados
(reduce los `null` con modelos *reasoning*). Ver BACKLOG · IA7.

---

## 2026-07-06 — IA7 · Reescritura de consulta por defecto (HyDE-lite) · fase 1

La mejora de retrieval de mayor ROI **sin embeddings**: entender la pregunta **antes** de buscar.
BM25 falla en preguntas conceptuales/parafraseadas (las palabras de la pregunta no están en el texto).
Ahora, en turnos normales, una llamada barata al LLM (BYOK, sin infra nueva) expande la pregunta en
`{ terms, hypothetical }` (HyDE) y el retrieval hace BM25 sobre la pregunta **cruda ∪ la expansión** →
**unión, no sustitución**: conserva la precisión léxica en nombres/términos y suma recall conceptual.

- Nuevo [`js/ai/query-expand.js`](js/ai/query-expand.js): `expandQuery` con **timeout + fallback**
  (nunca lanza; ante cualquier fallo → `null` → retrieval con la pregunta cruda, cero regresión) y
  parseo JSON tolerante (`parseExpansion`).
- Integración en [`panel.js`](js/ai/panel.js) (`deliver`/`buildContext`): **gate** (solo con key, libro
  listo y SIN capítulo nombrado — ahí la intención ya es explícita); el router y el capítulo actual
  siguen sobre la pregunta cruda, solo el paso BM25 usa la unión. Estado "Entendiendo la pregunta…".
- El `bm25Count` que alimenta el gate del retrieval agéntico (Fase 1b de IA5) se conserva sobre la
  pregunta cruda a propósito.

Tests en [`tests/query-expand.spec.ts`](tests/query-expand.spec.ts): parseo/fallback (funciones puras) e
integración (una pregunta conceptual dispara la expansión y responde igual). Ver BACKLOG · IA7. sw v56.

---

## 2026-07-06 — Fix (SW): despliegues coherentes; no más "se rompió tras actualizar"

Síntoma reportado: tras varios despliegues seguidos, paginación y scroll "dejaban de funcionar".
Diagnóstico: **no era un bug del lector** (verificado E2E en local y en producción con un PDF
multipágina: paginación, scroll, zoom y navegación tras zoom funcionan, cero errores de consola). La
causa era el **service worker**: con *stale-while-revalidate* (`return cached || network`) un despliegue
podía servir una **mezcla de módulos de dos generaciones** (unos revalidados, otros no) → la app quedaba
medio rota hasta recargar varias veces.

Estrategia nueva del [`sw.js`](sw.js) (v55):
- **Código de la app** (navegaciones + HTML/JS/CSS propios): **network-first** con fallback a caché.
  Estando online se sirve siempre la última versión y **coherente**; offline sigue desde caché (shell +
  módulos), verificado con Playwright (recarga offline mantiene la UI y sirve los módulos).
- **Libs y assets inmutables** (`vendor/`, fuentes, iconos, wasm): **cache-first** (versionados por nombre
  de archivo → arranque rápido y offline intactos).

Con esto, cada actualización se propaga entera de una vez en la siguiente carga, sin estados a medias.

---

## 2026-07-06 — UX/UI: 5 mejoras (descubribilidad, fricción y pulido)

Ronda de UX a partir de una crítica del propio panel:

1. **Descubribilidad de Flashcards** (la feature de pago pasaba desapercibida como un icono más):
   el botón se tiñe con el color de acento para destacar entre los iconos grises, y la **primera vez**
   que un libro queda listo aparece un **coach mark** que lo señala (una sola vez; persiste "visto" en
   localStorage). Ver [`panel.js`](js/ai/panel.js) (`maybeHintFlashcards`).
2. **Fuga de telemetría en el estado**: `"Listo (cacheado) · 1974 pasajes"` → **"Listo para preguntar"**
   (el detalle técnico queda en el `title`). Nada de jerga del pipeline en la UI.
3. **Desplegable propio para el alcance de flashcards** (antes un `<select>` nativo que ignoraba el tema):
   combobox con los tokens de la app, **buscador** cuando el índice es largo y lista filtrable. Ver
   [`flashcards.js`](js/ai/flashcards.js) (`mountScopeCombo`).
4. **Menos fricción en el onboarding**: botón **"Prefiero solo chatear con el libro"** para preguntar
   **sin** elegir objetivo; tras la 1ª respuesta, un aviso ofrece **activar un objetivo sin perder el
   chat** (upgrade en sitio de la conversación). El valor primero, la estructura después.
5. **Salida del agente sin arte ASCII**: el system prompt pide **tablas/listas Markdown** en vez de
   diagramas con caracteres (│ ┌ → ), que se veían crudos. Ver [`panel-template.js`](js/ai/panel-template.js).

Tests en [`tests/panel.spec.ts`](tests/panel.spec.ts) (chat libre + upgrade, coach mark de una vez,
estado sin jerga) y [`tests/flashcards.spec.ts`](tests/flashcards.spec.ts) (combobox de alcance).

---

## 2026-07-06 — Fix: la posición de lectura ya no se pierde al salir del libro en móvil

Al salir del libro (volver a la biblioteca o cerrar la PWA) y reabrirlo, aterrizaba en otro lugar.
Causa: dos almacenes de posición compitiendo y el rancio ganaba al reabrir.
- `lastPosition_<key>` (localStorage) se guarda **en síncrono** en cada `relocated` → siempre fresco.
  Pero `record.lastCfi` (biblioteca, IndexedDB) se guardaba con **rebote de 800 ms** que en móvil moría
  al cerrar/cambiar de app, y al reabrir `openBookRecord` **pisaba** la posición fresca con ese `lastCfi`
  rancio (`goTo` incondicional).
- **Prioridad invertida al restaurar:** la `lastPosition_` que el lector ya restauró manda;
  `record.lastCfi` queda solo como fallback si no existe (`restoredSavedPosition()` en
  [`js/epub-reader.js`](js/epub-reader.js)).
- **Flush del progreso pendiente** al salir a la biblioteca y en `visibilitychange: hidden`
  (`flushProgress` en [`js/app.js`](js/app.js)): el rebote ya no pierde el último cambio cuando el
  móvil congela la PWA. Lo pendiente captura el `bookId` → se arregla también el `TypeError` latente
  (`currentBook.id` con `currentBook` ya null) que silenciaba el guardado al salir.
- **Mismo guard en `syncRouteSoon`**: el rebote de 600 ms de la URL lanzaba el mismo `TypeError`
  (visto en consola durante la verificación) si salías a la biblioteca antes de que disparase.

Verificado end-to-end con Playwright sobre la app real: pasar páginas a ritmo rápido (<800 ms) y salir
→ `lastCfi` coherente con la posición fresca; `lastCfi` rancio plantado a mano → al reabrir gana la
fresca; `visibilitychange: hidden` con rebote pendiente → flush inmediato; consola sin errores.
Suite 77/77 E2E. PDF no afectado (usa `pdfLastPage_` síncrono, sin override).

## 2026-07-06 — Flashcards con export a Anki (.apkg y .txt) — feature estrella del lanzamiento

El agente **genera flashcards del libro y las exporta a Anki**, 100% en el navegador (sin backend), la
feature ganadora del [`LAUNCH_PLAN.md`](LAUNCH_PLAN.md). Botón de tarjetas en el toolbar del panel →
modal con:
- **Generación**: alcance (capítulo con contenido o libro entero — muestreo round-robin por capítulo
  hasta 40k tokens para cubrirlo uniforme), tipo (**Pregunta→Respuesta** o **cloze** `{{c1::…}}`) y
  cantidad (10-30). Prompt con reglas de calidad (atómicas, autocontenidas, mismo idioma del libro,
  alineadas al objetivo de la conversación); salida JSON parseada tolerante. Progreso en vivo (N/M).
- **Revisión**: tarjetas editables inline (front/back), quitar tarjetas; los cambios persisten.
- **Export**: **.apkg nativo de Anki** — SQLite `collection.anki2` (esquema v11 estilo genanki) generada
  con **sql.js vendorizado y de carga perezosa** + zip con JSZip (ver
  [DECISIONS.md ADR-020](DECISIONS.md)) — o **.txt** de import de texto (cabeceras
  `#separator/#html/#notetype column/#deck/#tags column`). Tags `bookreader` + capítulo de origen.
- **Mazos persistentes** (IndexedDB `decks`, DB v5): re-exportar/revisar/borrar sin regenerar (sin
  re-gastar tokens).

CSP: `script-src` gana `'wasm-unsafe-eval'` (solo compilación de wasm de mismo origen; no habilita
`eval`). Nuevos [`js/ai/flashcards.js`](js/ai/flashcards.js) y
[`js/ai/anki-export.js`](js/ai/anki-export.js); botón en [`panel-template.js`](js/ai/panel-template.js).
Tests deterministas en [`tests/flashcards.spec.ts`](tests/flashcards.spec.ts), incluido un **round-trip
real del .apkg** (unzip + abrir la SQLite con sql.js + consultas) y validación externa con `sqlite3`
(integrity ok).

---

## 2026-07-06 — UX: Markdown formateado EN VIVO durante el streaming

Antes, mientras la respuesta se streameaba, el chat mostraba el texto **en crudo** (con `**`, `|`,
`#`… a la vista) y solo lo formateaba al terminar. Ahora se renderiza el Markdown **en vivo** a medida
que llega (negritas, listas, tablas, citas), con throttle a un frame (`requestAnimationFrame`) para no
re-parsear en cada token; el Markdown incompleto se pinta best-effort y se asienta al llegar el resto.
Aplica al chat y al repaso de capítulo. Ver [`js/ai/panel.js`](js/ai/panel.js) (`renderStreaming`) y la
regresión en [`tests/stream-format.spec.ts`](tests/stream-format.spec.ts).

---

## 2026-07-06 — UX (3ª pasada): cabecera del panel a un único toolbar

La cabecera aún apilaba 5 filas (título "Agente", estado, perfil, selector, pestañas). Recomendación
UX aplicada: **toolbar único**.
- **Se elimina la fila de título "Agente"** (redundante: el panel ya se sabe qué es). El selector de
  conversación, el chip de perfil, `＋`/`⤴` y `⚙`/`✕` viven ahora en **una sola fila** (`.ai-toolbar`).
  Chrome de ~200px → ~90px (unas 3-4 líneas más de chat).
- **Estado realmente efímero:** además de en táctil, el estado en reposo se colapsa en **modo hoja**
  (ancho < 768, p. ej. una ventana estrecha de escritorio) — antes seguía mostrándose ahí. Reaparece
  solo al segmentar/generar/errar.
- Limpieza de CSS muerto (`.ai-header`, `.ai-title`). Ver [`panel-template.js`](js/ai/panel-template.js)
  y [`css/main.css`](css/main.css).

---

## 2026-07-06 — UX (2ª pasada): el estado en reposo se colapsa y el selector muestra el objetivo

Crítica UX/UI: la parte superior del panel estaba dominada por **chrome de sistema** (un readout
técnico) y **taxonomía interna**, no por contenido ni controles útiles.
- **Estado efímero:** la línea "Listo (cacheado) · N pasajes · T2 · HQ&A" era un readout permanente
  sin acción y con el template **duplicado** respecto al selector. Ahora en reposo se marca `idle` y se
  **colapsa en táctil** (se recupera todo el alto para el chat); los estados transitorios
  (leyendo/generando/error) quitan `idle` y reaparecen. Se quita además el template del texto (redundante).
- **Selector con identidad humana:** el botón de conversación mostraba el código interno "T2 · HQ&A";
  ahora muestra el **nombre propio o el OBJETIVO** de lectura que escribió el usuario. Ver
  [`js/ai/panel.js`](js/ai/panel.js) (`refreshStatus`, `setStatus`, `renderConvoBar`) y `@media (pointer: coarse)`.

---

## 2026-07-06 — UX: más alto para el chat del agente (menos chrome en la cabecera)

El panel apilaba cinco filas (título, estado, chip de perfil, selector de conversación, pestañas)
antes del chat; en móvil/tablet **vertical** eso dejaba el área de mensajes en ~3 líneas. En un iPad en
vertical no aplicaba ni el bottom-sheet (<768px) ni la compresión de horizontal (max-height 480), así
que se veía el chrome completo.
- **El chip de perfil pasa a la fila del selector de conversación** ([`panel-template.js`](js/ai/panel-template.js)),
  eliminando una fila entera en todas las vistas (encoge con ellipsis para no empujar al selector).
- **Compactación en táctil** (`@media (pointer: coarse)`): menos padding/márgenes en estado, barra de
  conversación, pestañas y lista de mensajes. Ver [`css/main.css`](css/main.css).

---

## 2026-07-06 — Fix: las tablas del agente se renderizan como tabla (no texto crudo)

El renderizador de Markdown del chat ([`js/ai/markdown.js`](js/ai/markdown.js)) no soportaba tablas:
una tabla del modelo salía como texto crudo con pipes y una fila `|---|---|` suelta, ilegible en el
panel. Añadido soporte de **tablas GFM** (cabecera + fila separadora → `<table class="ai-md-table">`),
con contenedor de scroll horizontal (`.ai-md-tablewrap`) porque el panel es estrecho. Regresión en
[`tests/render.spec.ts`](tests/render.spec.ts). Sin bump de `sw.js` (SWR propaga el cambio).

---

## 2026-07-05 — Auditoría: correcciones de seguridad, offline, RAG, a11y y UX

Lote de mejoras a partir de una auditoría técnica independiente. Suite: 66/66 E2E (antes 64;
+`security.spec.ts` y +`retrieval-golden.spec.ts`). Lint sin nuevos problemas.

### Crítico / Seguridad
- **PWA offline reactivada:** `sw.js` existía y se versionaba, pero **nunca se registraba** (no había
  `navigator.serviceWorker.register` en todo el histórico) → la app no funcionaba offline y la estrategia
  SWR estaba inerte. Añadido el registro en [`js/app.js`](js/app.js) (`registerServiceWorker`, tras `load`,
  falla en silencio donde no aplica). Bump de `sw.js` a `v51` (se añade `dialog.js` al precache).
- **Sandbox del iframe EPUB — se retira `allow-scripts`:** el iframe de lectura corría con
  `allow-same-origin allow-scripts`, combo que permitiría a un `<script>` de un EPUB malicioso leer
  `parent.localStorage` (la API key). Ahora `allow-same-origin` solo (epub.js lo necesita para paginar);
  los scripts del propio EPUB no corren. La paginación de texto reflowable no usa scripts, sin regresión.
  Se **rectifica** la nota anterior del CHANGELOG (afirmaba "origen opaco sin allow-same-origin", falso).
  Regresión en [`tests/security.spec.ts`](tests/security.spec.ts): falla si la key vuelve a ser legible.

### Robustez / RAG
- **Guard de secuencia de libro en el chat:** `deliver`/`deliverVision`/`quizChapter` persistían la
  respuesta aunque el usuario cambiara de libro mid-turno (misma clase de carrera que la de segmentación,
  pero en la ruta de respuesta). Ahora capturan `bookSeq` y no pintan/persisten si cambió; `setBook`
  aborta la petición en vuelo. Ver [`js/ai/panel.js`](js/ai/panel.js).
- **BM25 Unicode:** el tokenizador dividía por `[^a-z0-9]`, así que libros en cirílico/griego/CJK
  quedaban con cero tokens (retrieval desactivado). Ahora `[^\p{L}\p{N}]+/u`. Ver
  [`js/ai/retrieval.js`](js/ai/retrieval.js).
- **Atenuación de capítulos completa en libros grandes:** `rate_chapters` iba con `max_tokens:1024` y
  truncaba la lista en libros con muchos capítulos (últimos sin puntuar). `chatTools` acepta `maxTokens`
  y la atenuación pide margen `~120 tok/capítulo`. Ver [`js/ai/llm.js`](js/ai/llm.js),
  [`js/ai/attenuation.js`](js/ai/attenuation.js).
- **Golden set de recall** sobre un EPUB real ("Pedro Páramo") en
  [`tests/retrieval-golden.spec.ts`](tests/retrieval-golden.spec.ts): recall@5 end-to-end como red de
  regresión, además del corpus sintético existente.

### Accesibilidad / UX
- **Diálogos propios** ([`js/ui/dialog.js`](js/ui/dialog.js)): `alertBox`/`confirmBox`/`promptBox`
  modales, theme-aware, con foco atrapado y Escape/backdrop, reemplazan a los `alert`/`confirm`/`prompt`
  nativos (18 usos en app, panel, biblioteca, ajustes, subrayados).
- **A11y del panel IA:** onboarding con `role="dialog"`, `aria-modal`, focus-trap y restauración de foco;
  `#ai-messages` con `role="log"` + `aria-live="polite"` (el lector de pantalla anuncia la respuesta).
- **Carga robusta:** si `loadEpub`/`loadPdf` fallan, no se deja `currentBook` apuntando a un libro no
  renderizado ni se persiste en la biblioteca ([`js/app.js`](js/app.js)).

### Mantenibilidad
- **Tokens CSS:** migrados los alias legacy (`--bg-*`, `--text-primary/secondary/muted`, `--highlight-bg`)
  a los nuevos (`--surface-*`, `--text`/`--text-soft`/`--text-faint`) y eliminados de `themes.css`
  (se conserva `--shadow`, que no tiene equivalente 1:1).

---

## 2026-07-05 — Fix: el pinch-zoom del trackpad ya no cambia de página

Al hacer pinch-zoom en el PDF con el trackpad en PC, el componente horizontal del gesto se
interpretaba como swipe atrás/adelante del navegador, que con los deep-links por URL te sacaba del
libro a la biblioteca ("cambia de página"). Fix: `overscroll-behavior-x: none` en `html, body` (y
`overscroll-behavior: contain` en el contenedor del PDF) para desactivar la navegación por GESTO. El
botón atrás del navegador y el logo→biblioteca siguen funcionando.

## 2026-07-05 — Pulido de UI (cherry-pick del rediseño Stitch)

Se extrae SOLO la capa de "polish" del rediseño Stitch (rama `feat/stitch-ui-redesign`), dejando fuera
lo decorativo o inerte:
- **Consolidación de tokens:** valores hardcodeados → tokens (`--bg-tertiary`→`--surface-3`,
  `--border`→`--border-soft`, px sueltos → `--r-sm/md/pill`).
- **Estados de foco** en search / select / textarea (`border-color: var(--accent)`).
- **Bordes `--border-soft`** por defecto (look más calmado) y **más aire** (paddings/gaps/márgenes).
- **Landing más expresiva** (icono 72px, h1 32px bold con tracking negativo) y anillo `accent-soft` en el
  tema activo; sombra sutil en la burbuja del usuario; chips de cita un poco más visibles.
- **Descartado** (no entra): drop caps, relevancia con 5 estrellas y barra `.ai-stats` (CSS sin cablear
  en JS; los drop caps además vivían en el documento padre, no en el iframe del EPUB), y el coloreado de
  la Libreta en verde/`accent-soft` (se mantiene neutro).

## 2026-07-05 — Fix: bandas oscuras en subrayados de PDF multilínea

Al subrayar varias líneas, las zonas de solape entre rects contiguos se veían más oscuras: cada
`.pdf-hl` llevaba `mix-blend-mode: multiply` + `opacity: 0.4`, así que donde dos rects se solapaban
(por el alto de línea) se multiplicaba dos veces. Ahora cada subrayado va en un `.pdf-hl-group` y el
blend/opacidad se aplican UNA vez al grupo: los rects sólidos del mismo color se funden en un bloque
uniforme antes de mezclarse. Verificado: color idéntico en solape y zona simple.

## 2026-07-05 — Tema "Claro" ahora es blanco neutro (no sepia)

El tema Claro caía en el `:root` por defecto, cuyas superficies eran "papel premium" cálido
(`#faf8f3`/`#fdfbf6`, borde `#ddd8ce`, fondo del PDF beige `#efeae0`) → se veía sepia. Ahora la paleta
Claro es **blanco puro con grises neutros/fríos** (superficies `#ffffff`, hover `#eef0f2`, borde
`#e3e6ea`, sombra neutra). El tono cálido "papel" queda reservado al tema **Sepia** (sin cambios). El
texto ya era neutro; solo cambiaban superficies, bordes y sombra.

## 2026-07-05 — Fix: chat del agente ilegible en móvil horizontal

En horizontal el ancho supera el breakpoint del bottom-sheet (<768px), así que el panel volvía a
drawer lateral pero con muy poca ALTURA: el "cromo" (línea de estado, chip de perfil, selector de
conversación, pestañas y composer) se comía casi todo el alto y apenas cabía un mensaje ("no se ve
nada"). Nueva media query `max-height: 480px` que comprime ese cromo (oculta estado y chip, encoge
cabecera/composer, recorta márgenes) → los mensajes recuperan altura (~107px → ~266px). No afecta a
tablets en horizontal (≥768px de alto).

## 2026-07-05 — Fix: subrayado de PDF invisible en modo scroll

En modo scroll el subrayado se guardaba pero **no se veía sobre el texto**. Causa: la capa de
subrayados (`.pdf-hl-layer`) se creaba sobre el placeholder de la página ANTES de que el observer
perezoso añadiera el `.pdf-scaler`; al ir ambos `position:absolute`, el canvas (opaco) quedaba
**después en el DOM y lo tapaba**. Fix: `z-index` a `.pdf-hl-layer` para que quede por encima del
canvas pase lo que pase con el orden de creación. Test en [`tests/pdf.spec.ts`](tests/pdf.spec.ts).

## 2026-07-05 — PDF móvil: márgenes centrados + ocultar barras (inmersivo)

Dos arreglos sobre el lector PDF en móvil reportados por el usuario:
- **Márgenes raros (franja gris asimétrica):** el contenedor se ponía en `display:flex`, lo que hacía que
  `#pdf-zoom-layer` encogiera a su contenido y se pegara a la izquierda → todo el hueco gris a la derecha
  en pantallas anchas (landscape). Ahora el contenedor es `block` (área de scroll) y el layer centra la
  página con **margen simétrico**; en portrait/landscape estrechos la página llena el ancho como antes.
- **No se podían ocultar los menús:** en PDF el botón ⤢ estaba deshabilitado y no había gesto. Ahora el
  botón se habilita, el PDF **arranca inmersivo en móvil** (estilo Play Books) y **tocar el centro alterna
  las barras** (tap limpio de 1 dedo; scroll, pinch y selección de texto no cuentan). `updateReaderScale`
  es no-op con un PDF a la vista (el encogido del viewport es solo para el texto EPUB).
- Tests en [`tests/pdf.spec.ts`](tests/pdf.spec.ts) (margen simétrico en landscape + toggle del inmersivo).

## 2026-07-05 — Zoom de PDF fluido tipo Adobe (sin re-render, paginado + scroll)

El pinch re-renderizaba el canvas al soltar (la "recarga") y el preview salía borroso. Rework del zoom
(ver [DECISIONS.md ADR-019](DECISIONS.md)):
- **Oversample:** el canvas se pinta ~2.5× su tamaño (con tope de memoria) → ampliar sigue nítido
  **sin re-rasterizar**.
- **Zoom en el layout:** `.pdf-page` es una caja de tamaño `fit·zoom` (→ **paneo nativo**) con un
  `.pdf-scaler` que escala canvas + capa de texto. Las páginas viven en `#pdf-zoom-layer`.
- **Pinch (2 dedos):** transform en vivo del layer (GPU, mantecoso), anclado al punto focal; **al soltar
  se "hornea"** en el layout y se ancla el scroll. **1 dedo = scroll/selección nativos**. Ctrl/⌘+rueda en
  escritorio.
- Funciona en **paginado y scroll** (leer PDFs técnicos en móvil/tablet). Subrayados en % (escalan solos).
- Verificado: **cero re-render** (mismo canvas, backing intacto), nítido a 2×, anclaje focal, ambos modos.
  Tests en [`tests/pdf.spec.ts`](tests/pdf.spec.ts).

## 2026-07-05 — Brillo y luz nocturna (ajustes de pantalla, tipo Play Books)

Dos controles nuevos en Ajustes (pestaña de lectura), como en Play Books. La web no puede tocar el brillo
ni la temperatura reales del dispositivo, así que se emulan con overlays a pantalla completa que **no
capturan eventos** (`pointer-events:none`):
- **Brillo:** slider que atenúa con una capa negra (0.35–1.0).
- **Luz nocturna:** slider que aplica un filtro **cálido ámbar** en `multiply` (reduce la luz azul).
  Es distinto del tema oscuro: entibia la pantalla sin invertir colores.
- Persisten en `settings` y se reaplican al cargar. Nuevos `brightness`/`nightLight` en
  [`js/settings.js`](js/settings.js). Test en [`tests/display.spec.ts`](tests/display.spec.ts).

## 2026-07-05 — PDF: el pinch-zoom se ancla al punto focal (ya no salta)

En móvil, al hacer pinch sobre una zona, el PDF re-renderizaba al nuevo tamaño pero **saltaba a otra
parte** de la página: el zoom no se anclaba al punto entre los dedos y el commit no ajustaba el scroll.
- **Zoom-a-punto** ([`pdf-reader.js`](js/pdf-reader.js)): se captura el foco (punto medio de los dedos, o
  el cursor en Ctrl/⌘+rueda); el preview escala con `transform-origin` en ese foco y, tras el re-render,
  el scroll se reposiciona para mantener bajo el foco el mismo punto del contenido (el padding no escala).
- Test en [`tests/pdf.spec.ts`](tests/pdf.spec.ts): tras un pinch anclado, la fracción del canvas bajo el
  foco se conserva (no salta). Verificado además con un pinch simulado (invariante Δ≈0).

## 2026-07-05 — Retrieval: capítulos en números romanos ("capítulo 3" → "III")

Pedir "resumen del capítulo 3" en un libro con capítulos en **romanos** (Lituma: I, II, III…) fallaba:
el agente decía no tener ese capítulo y pedía abrirlo. Causa: el router de capítulos
([`retrieval.js`](js/ai/retrieval.js)) solo entendía números **árabes**, así que "3" no casaba con "III".
- `leadingNum` y el router (`matchChapters`) ahora convierten **romano↔árabe** (`romanToInt` +
  validación), tanto en la etiqueta del TOC como en la pregunta ("capítulo 3" o "capítulo III").
- Arregla el router inicial y la herramienta agéntica `read_chapter`. Los capítulos árabes siguen igual.
- Test en [`tests/retrieval.spec.ts`](tests/retrieval.spec.ts).

## 2026-07-04 — Bug crítico: el agente respondía de OTRO libro (carrera al segmentar)

Con un libro abierto, el agente contestaba con contenido de otro (citas de otro libro incluidas). Causa:
`prepareBook()` en [`panel.js`](js/ai/panel.js) segmenta de forma **asíncrona** (lenta si no está cacheado)
y al terminar asignaba `annotatedText`/`anchors` **sin comprobar que el libro no había cambiado**. Si abrías
el libro A (arranca su segmentación), cambiabas al B, y la de A terminaba **después**, sobrescribía el
contexto de B → el agente respondía de A. El bump de `segVersion` (fix anterior de citas) forzó
re-segmentar todos los libros → **ensanchó justo esa ventana**, por eso saltó ahora.

- **Guard de libro en `prepareBook`:** captura `bookId`/`book`/formato al empezar y descarta el resultado
  (sin tocar `annotatedText`/`anchors`/estado) si el usuario cambió de libro mientras segmentaba. Los
  `setStatus` de progreso también se silencian si ya no es el libro actual.
- **Guard de secuencia en `setBook`:** nº de apertura incremental; la cola asíncrona (migrar/cargar
  conversaciones) aborta si otra apertura la adelanta → evita mezclar conversaciones entre libros.
- **Purga de la caché envenenada (`segVersion` 2→3):** el guard evita NUEVAS contaminaciones, pero la
  re-segmentación disparada por el fix anterior (sin el guard aún) pudo **guardar contenido cruzado bajo
  el id equivocado**; esa caché mala persistía («sigue el error»). Subir la versión la descarta → los
  libros se re-segmentan y ahora se guardan bien (con el guard). Tests deterministas en
  [`tests/book-switch.spec.ts`](tests/book-switch.spec.ts): el solape no cruza cachés y una entrada de
  versión anterior se descarta.

## 2026-07-04 — Citas del chat: arreglo de enlaces huérfanos + señalar el pasaje

**Bug — citas que salían crudas `[[aN]]`.** En EPUB, el ancla solo se registraba en el mapa si
`cfiFromElement` devolvía un CFI; cuando fallaba (en algunos libros, hasta en TODOS los bloques), el id
quedaba en el texto pero no en el mapa → el agente lo citaba y se pintaba el marcado crudo.
- [`segment.js`](js/ai/segment.js): el ancla se registra **siempre**, con `href`/capítulo de fallback
  (`cfi` opcional). La cita navega al menos al **capítulo** aunque no haya CFI puntual.
- [`db.js`](js/ai/db.js): **versión de segmentación** (`segVersion`), las cacheadas antiguas se ignoran →
  los libros ya abiertos se **re-segmentan** con el mapa arreglado.
- [`render.js`](js/ai/render.js): una cita entre corchetes inexistente/inventada ahora **se elimina**
  (no se deja `[[aN]]` crudo); un `aN` suelto en prosa se respeta. [`panel.js`](js/ai/panel.js)/
  [`search.js`](js/search.js) usan el fallback `cfi ?? href ?? page`. Test en
  [`tests/render.spec.ts`](tests/render.spec.ts).

**Señalar el pasaje citado.** Al pulsar una cita:
- EPUB: resaltado **transitorio** del pasaje (emerald, se retira solo ~2.8 s). Antes se acumulaban
  indefinidamente; ahora se limpia el anterior.
- PDF: **flash** de la página de destino (no tenemos los rects del pasaje, así que se señala la página).

## 2026-07-04 — Buscar libro en la estantería

- Buscador en la barra de la biblioteca que **filtra por título y autor** (insensible a acentos/mayúsculas,
  mismo `norm` que [`js/search.js`](js/search.js)). Refiltra **en vivo** re-pintando solo la rejilla
  (`.lib-results`) para no perder el foco del input al teclear; estado vacío contextual si no hay match.
  Toca [`js/library/view.js`](js/library/view.js) + estilo pill coherente con la toolbar.

## 2026-07-04 — PDF en móvil: ajuste a ancho + pinch-zoom

El PDF se pintaba a un `scale` **fijo de 1.5**, así que en móvil la página se salía de pantalla
(no cabía) y no había forma de hacer zoom. Ahora:

- **Ajuste a ancho:** el scale se calcula del ancho del contenedor (`computeScale`), con tope 1.5 para
  que en escritorio conserve el tamaño de lectura de antes. En móvil la **página cabe entera**.
- **Zoom:** **pinch** con dos dedos (preview con transform CSS en vivo + **re-render nítido** al soltar,
  no borroso) y **Ctrl/⌘ + rueda** en escritorio (incluye el pinch de trackpad). Rango 1×–5×.
- **Paneo:** contenedor `overflow: auto` + `justify/align: safe center` → con zoom se puede desplazar a
  cualquier borde. `touch-action: pan-x pan-y` (el paneo de 1 dedo es nativo; el pinch lo gestiona el JS).
- **Re-fit** automático al rotar/redimensionar. El zoom se resetea a "ajuste" al abrir otro libro.
- Funciona en ambos modos (paginado y scroll). Test:
  [`tests/pdf.spec.ts`](tests/pdf.spec.ts) (la página cabe a lo ancho en móvil; el zoom la agranda).

## 2026-07-04 — Cabecera estilo Play Books: buscador + logo como "inicio"

- **Título del libro centrado** en la cabecera (antes pegado a la izquierda flotando en un hueco),
  15px/600, con las dos islas de iconos balanceadas a los lados y ancho a prueba de solapes
  (`min(calc(100% - 260px), 460px)`; trunca con elipsis en móvil).
- **Buscador en la cabecera** (icono lupa, `#header-search`): abre la sidebar en la pestaña *Buscar* y
  enfoca el campo, reutilizando el corpus de búsqueda existente (EPUB y PDF). Nuevo glifo `search`.
- **El botón de biblioteca es el imagotipo** de la app (nuevo glifo `logo` en la rejilla 24×24), teñido
  de **emerald** (`.brand-btn`) como marca/inicio —igual que el logo coloreado de Play Books entre iconos
  neutros— y movido al extremo izquierdo. Vuelve a la biblioteca al pulsarlo.
- Sin archivos nuevos en el precache → sin bump de `sw.js`.

## 2026-07-04 — Identidad Fase 3: componentes + imagotipo

Cierre de la identidad visual (dirección "herramienta de ingeniería, silenciosa y precisa";
referencias Linear/GitHub/Warp/Ghostty).

- **Imagotipo nuevo** (`icons/icon.svg`): página con esquina doblada + prompt `>_` (lectura +
  ingeniería), line-art **emerald** sobre **charcoal**. Reemplaza el icono azul iOS. La marca se
  usa también inline en el **landing** (en emerald, sin recuadro, adaptándose al tema).
- **Iconos PWA regenerados** desde el SVG con Chromium
  ([`scripts/rasterize-icons.mjs`](scripts/rasterize-icons.mjs), sin depender de rsvg/magick):
  `icon-192`, `icon-512`, `maskable-512` (a sangre, safe-zone) y `apple-touch-icon` (180). `manifest.json`
  `theme_color`/`background_color` → `#111418` (splash cohesionado con el icono).
- **Radios a 8px**: se elimina el look "píldora/iOS". `.primary-btn`, `.icon-btn` y `.nav-btn` pasan de
  `--r-pill` a `--r-sm` (8px); normalizados también `select`, `.toc-list a`, footer de sidebar. Chips y
  FAB siguen redondos (intencional).
- **Foco = borde verde, sin glow**: se quita el `box-shadow` de halo en inputs/textarea/select; el foco
  es un borde de acento limpio.
- **Tooltips propios** (`[data-tip]`, CSS puro sin JS): fondo charcoal `#232A31`, radio 8px, aparición
  con leve retardo, variantes de alineación (izq/dcha) para botones pegados al borde; ocultos en táctil.
  Aplicados a los botones de la cabecera (sustituyen al `title` nativo; se conserva `aria-label`). La
  cabecera sube a `z-index: 40` (su `backdrop-filter` crea contexto de apilamiento) para que el tooltip
  se pinte sobre el viewport.
- **Barra de progreso** más fina y redondeada (4px, radio pill).
- Sin archivos nuevos en el precache → sin bump de `sw.js` (los cambios de contenido propagan por SWR).

## 2026-07-04 — Identidad Fase 2: tipografía (Inter en la UI; Source Serif 4 opcional)

- **Inter** como fuente de la **UI** (`--font-ui`), self-hosted y subsetada (latin, pesos 400/500/600).
- **Source Serif 4** para **lectura**, pero **como OPCIÓN, no por defecto**: se añade al selector de
  fuente (Ajustes → Fuente) y la lectura por defecto **sigue siendo la serif actual** (`'Literata',
  ui-serif, Georgia`), por preferencia expresa.
- Fuentes servidas desde el propio origen (`css/fonts.css` + `fonts/*.woff2`), cumpliendo la CSP
  (`font-src 'self'`) y funcionando **offline**; `font-display: swap`. Peso total ~116KB.
- `sw.js` v49→v50 (nuevos assets en el precache). Tests:
  [`tests/fonts.spec.ts`](tests/fonts.spec.ts) (las fuentes cargan; el default de lectura no cambia).

## 2026-07-03 — Visión: "Ver" adjunta la página y tú personalizas el mensaje

Refinamiento de la visión (ADR-018) a partir de uso real. Antes "Ver" enviaba de inmediato con el texto
del input, y si la respuesta se cortaba, pedir "continúa" caía en el modelo de texto (sin imagen) → "no
tengo el extracto". Ahora:

- **"Ver" ADJUNTA la captura** de la página actual al composer (chip "📷 Página N"), **no envía**. Escribes
  o ajustas tu pregunta y, al pulsar **Enviar**, ese turno va con imagen al modelo de visión. Control
  total del mensaje.
- **Menos cortes:** el turno de visión sube a `max_tokens` 2048 (antes 1024). El prompt fija el número de
  página correcto (el modelo ya no lo cambia).
- El chip se limpia al enviar o con su ✕, y al cambiar de libro.
- Verificado en vivo (mimo-v2.5): adjuntar la pág. 151 + pregunta propia → describe la Figura 6.3 real
  (nodos, entidades, relaciones) en ~2k caracteres, sin cortarse. Test E2E actualizado
  ([`tests/pdf.spec.ts`](tests/pdf.spec.ts)). Sin archivos nuevos → sin bump de `sw.js`.

## 2026-07-03 — P5: búsqueda de texto en el libro (EPUB y PDF)

Nueva pestaña **Buscar** en el sidebar. Un solo camino para ambos formatos.

- **Reutiliza el corpus segmentado del agente** (`annotatedText` con pasajes `[[aN]]` + anclas), así
  que no re-indexa nada: EPUB salta por **CFI**, PDF por **página**, con la misma función pura
  ([`js/search.js`](js/search.js) · `searchPassages`).
- Insensible a **acentos y mayúsculas**; muestra un fragmento con el match resaltado + capítulo/página;
  clic → navega a la coincidencia (reutiliza `goToLocator`, compartido con las citas del agente).
- El corpus se carga de IndexedDB al buscar (`AiDB.loadSegmented`); si el libro aún se está segmentando,
  avisa. Debounce de 200ms.
- Nuevo archivo `js/search.js` → `sw.js` v48→v49. Tests: [`tests/search.spec.ts`](tests/search.spec.ts)
  (unidad EPUB/PDF, acentos, y E2E que teclea y navega). Verificado sobre PDF real (120 hits de
  "knowledge" → salto a su página).

## 2026-07-03 — P8: exportar una conversación (libreta + chat) a Markdown

Antes solo existía un volcado global (Ajustes → Datos) que **omitía el chat** y aplanaba las notas.
Ahora se exporta **una** conversación concreta **desde el panel**, legible y con formato.

- **Botón "Exportar"** en la barra de conversación del panel → descarga un `.md` de la conversación
  activa (`backup.js · buildConvoMarkdown`). Nombre con libro + sesión + fecha.
- **Incluye el chat:** transcripción de los mensajes (🧑 Tú / 🤖 Agente), que el volcado global no tenía.
  La función admite `includeChat`/`includeNotebook` por separado.
- **Preserva el formato** de notas y mensajes (sin aplanar con `oneLine`) y **resuelve las citas**
  `[[aN]]` a `(pág. N)`/`(capítulo)` usando las anclas del libro segmentado (best-effort).
- Reutiliza el `download()` CSP-safe (nuevo `downloadText` exportado). Tests:
  [`tests/export.spec.ts`](tests/export.spec.ts) (contenido, solo-libreta, y descarga E2E). Sin archivos
  nuevos → sin bump de `sw.js`.

## 2026-07-03 — Estantería: portada real de los PDF (página 1)

Los PDF mostraban una portada genérica; ahora se ve su **página 1** como el EPUB muestra la suya.

- `PdfReader.renderCoverDataUrl()` renderiza la página 1 en un canvas propio y devuelve un JPEG
  reescalado (lado largo ~400px). `persistToLibrary` la guarda al abrir un PDF desde archivo.
- **Backfill:** los PDF ya guardados sin portada la generan al reabrirlos desde la estantería
  (`updateBook` + re-render de la biblioteca), así que no hay que re-importarlos.
- Test: [`tests/pdf.spec.ts`](tests/pdf.spec.ts) (la portada guardada es un `data:image/…`). Sin
  archivos nuevos → sin bump de `sw.js`.

## 2026-07-03 — Visión: "Explicar lo que veo" (figuras/diagramas de un PDF)

El agente ya puede **ver** una página del PDF, no solo su texto. Resuelve el caso "explícame la Figure
6.2" (una figura son píxeles, no está en el extracto). Ver [`DECISIONS.md`](DECISIONS.md) · ADR-018.

- **Modelo de visión configurable e independiente** del de texto (Ajustes → Agente → «Modelo de visión»,
  `ai_vision_model`). El RAG/chat sigue en el modelo de texto barato; solo el turno que necesita ver una
  página escala al de visión (enrutado por capacidad).
- **Acción "Ver"** en el composer del panel (solo PDF): captura la **página actual** del canvas ya
  renderizado (`PdfReader.capturePageImage`, reescalada a ~1024px JPEG), adjunta el texto extraído de esa
  página como contexto y hace **un turno multimodal** (`content` con `image_url`, OpenAI-compatible vía
  `LLM.chatVision`). Usa lo que haya en el input como petición; la respuesta cae en el mismo chat.
- **Degradación honesta:** sin modelo de visión configurado, guía a configurarlo en vez de fingir que ve
  la figura (coherente con el grounding existente).
- Es también el camino natural para **PDFs escaneados** (sin texto, la visión es la única vía).
- Test determinista: [`tests/pdf.spec.ts`](tests/pdf.spec.ts) (verifica que "Ver" envía la imagen al
  modelo de visión). Sin archivos nuevos → sin bump de `sw.js`.

## 2026-07-03 — PDF: índice (TOC) y marcadores en el sidebar

Cierra dos huecos de paridad PDF↔EPUB (los otros dos, tipografía y modo oscuro del contenido, son
límites de formato — PDF5).

- **Índice del PDF en el sidebar:** `PdfReader.getOutlineItems()` resuelve el `getOutline()` a
  `[{label, page, subitems}]` (páginas ya resueltas vía `getPageIndex`); `loadPdfTOC()` lo pinta con
  las subentradas indentadas (p. ej. capítulos dentro de una *Part*). Cada entrada salta a su página.
  Si el PDF no trae outline, se muestra "Este PDF no tiene índice".
- **Marcadores en PDF:** el botón de marcar (antes deshabilitado en PDF) ahora marca la **página
  actual** con un id sintético `page:N`, reutilizando la API de `bookmarks.js` sin tocar el modelo. La
  lista lateral y el estado del botón se actualizan al cambiar de página.
- Tests: [`tests/pdf.spec.ts`](tests/pdf.spec.ts) (marcadores; estado vacío del índice). Sin archivos
  nuevos → sin bump de `sw.js`.

## 2026-07-03 — PDF4: modo scroll continuo en PDF

El toggle **Páginas/Scroll** (pestaña Ajustes del lector) ya funciona en PDF, no solo en EPUB. Ver
[`DECISIONS.md`](DECISIONS.md) · ADR-017.

- **Render por-wrapper con `data-page`** común a ambos modos (`renderInto`): en paginado se reutiliza un
  wrapper; en scroll se apilan todas las páginas. Conserva PDF3 (los subrayados se anclan y re-pintan
  por página).
- **Scroll con render perezoso:** un `IntersectionObserver` pinta solo las páginas cercanas al viewport
  y **libera** las lejanas (canvas a 0, capas limpias) → memoria acotada. Verificado sobre un PDF de 355
  páginas: ~2-3 canvas vivos a la vez. La página actual se deriva de la posición de scroll.
- **Modo recordado por libro** (`Storage` por fingerprint), como en EPUB. Navegación (`prev/next/goTo`,
  barra de progreso) unificada: en scroll desplaza, en paginado re-renderiza.
- **Robustez:** la cancelación del `RenderTask` pasa a ser **por wrapper** (varios renders en vuelo en
  scroll no chocan). Test: [`tests/pdf.spec.ts`](tests/pdf.spec.ts). Sin archivos nuevos → sin bump de `sw.js`.

## 2026-07-03 — PDF3: subrayados/anotaciones en PDF

Subrayar en un PDF ahora funciona como en el EPUB: seleccionar → color/nota, se pinta sobre la página,
se guarda y se re-pinta al volver. Ver [`DECISIONS.md`](DECISIONS.md) · ADR-016.

- **Modelo de ancla `{página, rects}`** en [`highlights.js`](js/highlights.js) (`addPdf`, `getByPage`,
  `removeById`), conviviendo con el modelo CFI del EPUB (identidad genérica `id ?? cfi`). Los `rects`
  se guardan en **coordenadas fraccionales (0..1)** de la página, así se re-pintan nítidos a cualquier
  escala/HiDPI (el canvas se re-renderiza al cambiar de zoom/página).
- **Overlay `.pdf-hl-layer`** (multiply, `pointer-events:none`) sobre el canvas; se re-pinta en cada
  `onPage` y al crear/borrar. La lista lateral y el borrado se generalizan a PDF (navegan a la página).
- La barra de selección del PDF recupera Subrayar y Nota (PDF2 solo dejaba Preguntar/Copiar).
- **Robustez:** `renderPage` cancela el `RenderTask` en curso antes de empezar otro → se elimina el
  crash *"Cannot use the same canvas during multiple render()"* al pasar páginas rápido (lo destapó el
  test de aislamiento sobre PDF real).
- Tests: [`tests/pdf.spec.ts`](tests/pdf.spec.ts) (subrayar → overlay → persistir → re-pintar).
  Sin archivos nuevos → sin bump de `sw.js`.

## 2026-07-03 — PDF2: selección→agente en PDF

Seleccionar texto en un PDF ahora ofrece **"Preguntar al agente"** (y "Copiar"), reutilizando la misma
barra de selección del EPUB.

- **`setupPdfSelection()` en [`highlights-ui.js`](js/highlights-ui.js):** escucha `mouseup`/`touchend`
  sobre `#pdf-container`; si la selección cae en la capa de texto del PDF, muestra `#highlight-tooltip`
  en **modo PDF**. La capa de texto vive en el documento padre (sin iframe), así que se usa
  `window.getSelection()` directo.
- **Modo PDF del tooltip:** se ocultan Subrayar (colores) y Nota —dependen del ancla CFI del EPUB— y se
  dejan solo "Preguntar al agente" (`AiPanel.quoteSelection`) y "Copiar". El subrayado real llega en PDF3.
- Refactor: posicionamiento del tooltip extraído a `positionTooltip()` (compartido EPUB/PDF); la
  selección nativa del PDF se limpia al ocultar la barra.
- Cableado en `loadPdf`. Test: [`tests/pdf.spec.ts`](tests/pdf.spec.ts) (selección → barra en modo PDF →
  abre el panel). Sin archivos nuevos → sin bump de `sw.js`.

## 2026-07-03 — PDF1: el agente lee PDFs (mismo pipeline de retrieval)

El salto de "visor de PDF" a "BookReader con PDF": el agente lee los PDF con **el mismo motor** que
los EPUB (BM25 + router + sentence-window + agéntico). Ver [`DECISIONS.md`](DECISIONS.md) · ADR-015.

- **`js/ai/segment-pdf.js` (nuevo):** recorre el PDF con `getTextContent()` por página y produce el
  mismo "libro anotado" que el EPUB (`## capítulo` + `[[aN]] texto`), pero con **locator de página**.
  Trocea en pasajes de ~400 caracteres cortando en fin de frase.
- **Capítulos por `getOutline()`:** solo el **nivel superior abre capítulo**; las subsecciones son
  marcadores `##` que heredan el padre (mismo criterio que el TOC del EPUB → evita el bug de
  atribución "capítulo 9"). Verificado sobre un PDF real (Albada: 355 pág → 13 capítulos, 1505 pasajes).
- **PDF escaneado:** se detecta por la media de caracteres/página; si no hay texto seleccionable se
  avisa y no se indexa (sin OCR).
- **De-hyphenation:** une los guiones de corte de línea (`over-\nall` → `overall`).
- **Citas navegables en PDF:** al pulsar `[[aN]]`, `onCite` salta a la página con `PdfReader.goTo`.
- **Cableado:** `AiPanel.setBook(doc, id, title, {format:'pdf'})` ramifica el segmentador sin tocar el
  camino EPUB; `loadPdf` habilita el panel del agente y `PdfReader.getDocument()` expone el documento.
- Tests deterministas: [`tests/segment-pdf.spec.ts`](tests/segment-pdf.spec.ts) (atribución, herencia
  de subsección, escaneado, de-hyphenation). `sw.js` v47→v48 (nuevo módulo en el precache).

## 2026-07-03 — TEC1: revisión del lector PDF (arranca el track PDF)

Prerrequisito de la épica PDF. El visor pasa de **0 cobertura E2E** a tener tests con fixture propia
([`tests/pdf.spec.ts`](tests/pdf.spec.ts), `tests/test.pdf`).

- **Bug crítico del ArrayBuffer *detached* (pérdida de datos):** pdf.js **transfiere** (detacha) el
  buffer que le pasas a `getDocument`; luego `persistToLibrary` hacía `buffer.slice(0)` sobre el buffer
  ya detached → excepción → **el PDF no se guardaba en la biblioteca**. Fix: `PdfReader.load`
  ([`pdf-reader.js`](js/pdf-reader.js)) clona el buffer antes de `getDocument`, dejando intacto el del
  llamador. Verificado con un test que **falla sin el fix**.
- **Nitidez HiDPI/retina:** el canvas se pinta a `scale · devicePixelRatio` (píxeles reales) y se muestra
  al tamaño lógico vía CSS; antes salía borroso en pantallas 2×. Test con `deviceScaleFactor:2`.
- **Limpieza:** `onProgress` de `load()` (antes muerto) cableado al `loadingTask`; catch del `destroy`
  con `warn`. La navegación por teclado/botones/barra ya estaba cableada para PDF.

34/34 E2E. Bump `sw.js` v46→v47. Con TEC1 cerrado, siguiente en la épica: **PDF1** (IA/agente sobre PDF).

---

## 2026-07-03 — TEC2: tests deterministas del panel IA (+ fix de gating)

El panel IA solo tenía cobertura `@live` (no determinista). Se añaden tests deterministas que fijan su
comportamiento como red de regresión — y escribirlos **destapó un bug** que se corrige.

- **[`tests/panel.spec.ts`](tests/panel.spec.ts)** (integración con `fetch` stubbeado): onboarding →
  sesión lista; envío → respuesta pintada; y el **gating del retrieval agéntico** (Fase 1b): una pregunta
  con buen match léxico NO dispara herramientas; una pregunta vaga (sin match) SÍ activa `search_book`.
- **[`tests/render.spec.ts`](tests/render.spec.ts)** (unit): `renderWithCitations` solo convierte en chip
  las anclas que existen (no inventa citas).
- **Fix de gating** ([`panel.js`](js/ai/panel.js)): la recolección agéntica se gateaba con `picked>0`, así
  que el retrieval **vacío** (0 aciertos) —el caso más débil, donde el agente MÁS debe buscar— no la
  disparaba. Ahora se gatea con `segReady` (libro indexado). Lo detectó el test de la pregunta vaga.

31/31 E2E. Bump `sw.js` v45→v46. Cierra TEC2 del backlog.

---

## 2026-07-03 — IA2: interrupción de repaso al terminar capítulo

Con la plantilla **HQ&A** activa, al entrar en un capítulo nuevo el agente **interrumpe** con una
pregunta de recuerdo activo sobre el capítulo recién terminado (sin dar la respuesta — la escribe el
lector). Diseño y alternativas en [`DECISIONS.md`](DECISIONS.md) · ADR-013.

- **Disparador** ([`epub-reader.js`](js/epub-reader.js)): evento `reader:chapter-changed` emitido **solo
  en cambio real** de capítulo (no en cada render).
- **Repaso** ([`panel.js`](js/ai/panel.js)): gateado por plantilla HQ&A + key + no-ocupado; una pregunta
  por capítulo, solo hacia delante (no al volver atrás). Respeta INFO/COGNICIÓN (no responde).
- Test de emisión del evento en [`tests/chapter-event.spec.ts`](tests/chapter-event.spec.ts). 27/27 E2E.
  Bump `sw.js` v44→v45.

Cierra la sección **IA / Agente** del backlog salvo lo aplazado por decisión: IA5 Fase 2 (embeddings,
[ADR-014](DECISIONS.md)) e IA1 Fase 3 (resumen rodante, bajo ROI, [ADR-010](DECISIONS.md)).

---

## 2026-07-03 — IA5 Fase 3: sentence-window + evaluación (recall@k)

- **Sentence-window** ([`retrieval.js`](js/ai/retrieval.js) `withNeighbors`, ADR-011): cada acierto BM25
  arrastra sus **vecinos inmediatos** en orden de lectura (mismo capítulo) antes del empaquetado, para
  que el modelo lea contexto coherente alrededor de cada pasaje en vez de fragmentos sueltos. `buildIndex`
  guarda un mapa de posiciones; radio 1.
- **Evaluación recall@k** ([`tests/retrieval.spec.ts`](tests/retrieval.spec.ts), ADR-012): arné mínimo
  con conjunto dorado (pregunta → pasaje esperado) y la métrica recall@k como **suelo de regresión**
  (hoy sobre corpus sintético; ampliable a libros reales con la Fase 2). recall@3 = 1 en el corpus actual.

26/26 E2E. Bump `sw.js` v43→v44. Con esto IA5 queda en Fase 1a+1b+3; pendiente Fase 2 (embeddings, solo
con proveedor que exponga `/embeddings`).

---

## 2026-07-03 — IA5 Fase 1b: retrieval agéntico (herramientas)

El agente puede ahora **reunir contexto por sí mismo** con herramientas cuando el retrieval por pregunta
es débil. Diseño y razonamiento en [`DECISIONS.md`](DECISIONS.md) · ADR-009.

- **`chatToolsLoop`** ([`llm.js`](js/ai/llm.js)) — bucle multi-turno de tool-use (no-streaming, fiable en
  BYOK): ejecuta las herramientas vía callback preservando `tool_call_id`, hasta que el modelo deja de
  pedirlas o se agotan las rondas (la última fuerza `tool_choice:'none'`).
- **Herramientas** ([`panel.js`](js/ai/panel.js)): `search_book(query)` (BM25 en todo el libro) y
  `read_chapter(nº|título)` (pasajes de un capítulo). Ejecutor local que acumula los pasajes hallados.
- **Gateado + streaming preservado:** la recolección agéntica **solo** corre en turnos difíciles (sin
  capítulo nombrado por el router y con pocos aciertos BM25). Los turnos normales van directos a
  streaming. Tras recolectar, se **fusiona** con el contexto inicial y se **streamea** la respuesta.
  Degrada con gracia: si la recolección falla, responde con el contexto inicial.

24/24 E2E (nuevo test del bucle de herramientas en [`tests/llm.spec.ts`](tests/llm.spec.ts)). Bump
`sw.js` v42→v43. Cierra IA5 Fase 1a+1b; quedan Fase 2 (embeddings) y Fase 3 (eval) en el BACKLOG.

---

## 2026-07-03 — IA/Agente: robustez + decisiones documentadas (ADR)

Lote de la sección IA del backlog, con el _porqué_ de cada decisión documentado en el nuevo
[`DECISIONS.md`](DECISIONS.md) (ADR ligero, enlazado desde `AGENTS.md`).

- **DECISIONS.md** — registro de decisiones del agente (ADR-001…010): retrieval por pasaje, por
  pregunta, BM25-antes-de-embeddings, router de capítulo, grounding honesto, atribución por TOC,
  presupuesto adaptativo, reintentos, retrieval agéntico (diferido) y ventana de historial. El objetivo
  es no re-litigar decisiones ni perder el razonamiento que llevó a ellas.

- **IA3 — Reintentos con backoff** ([`llm.js`](js/ai/llm.js), ADR-008). `fetchRetrying` reintenta ante
  red caída y estados transitorios (408/425/429/5xx) con backoff exponencial + jitter, honrando
  `Retry-After`. Respeta `AbortSignal` y reintenta ANTES de consumir el stream (no re-emite tokens).
  Usado por `chatStream` y `chatTools`. Helpers puros testados en [`tests/llm.spec.ts`](tests/llm.spec.ts)
  (+ test funcional: 503 ×2 → éxito).

- **Presupuesto de contexto adaptativo** ([`panel.js`](js/ai/panel.js), ADR-007). Turnos normales van
  lean (60k, baratos); si el usuario NOMBRA un capítulo (intención de leerlo entero), el margen sube a
  ~110k para que quepa completo, sin encarecer cada pregunta. Guard de tokens subido a 180k.

23/23 E2E. Bump `sw.js` v41→v42. Pendiente en la sección IA (siguiente lote): IA5 Fase 1b (retrieval
agéntico, ADR-009), Fase 2 (embeddings), IA2 (interrupción), IA1 Fase 3 (resumen rodante).

---

## 2026-07-03 — IA5 Fase 1a (fix): la atribución de capítulo por pasaje era errónea

**Síntoma.** Tras desplegar IA5, el agente seguía diciendo que no tenía el Capítulo 9 (pese al prompt
honesto ya activo). Reproducido con el EPUB real de DDIA.

**Causa.** `segment.js` emite un marcador `## ` por CADA encabezado (H1–H6), no solo por capítulo.
`parsePassages` trataba todos como frontera de capítulo, así que los pasajes del Cap. 9 quedaban
atribuidos a sus SUBTÍTULOS ("Linearizability", "Total Order Broadcast"…) y
`passagesByChapter("9. Consistency and Consensus")` devolvía casi nada → el router no aportaba el
capítulo y, como "capítulo 9" no tiene palabras de contenido, BM25 tampoco.

**Fix.** ([`js/ai/retrieval.js`](js/ai/retrieval.js)) `parsePassages` recibe ahora `tocLabels` y solo
ABRE capítulo cuando la etiqueta está en el TOC (los subtítulos heredan el capítulo en curso), igual
que hace `context.js`. Además: `passagesByChapter` con matching tolerante (por número o núcleo del
título) y una expansión de query — al nombrar un capítulo se busca también por su TÍTULO en BM25, para
recuperar su contenido por tema aunque la etiqueta variara.

**Verificado.** Sobre el DDIA real, "flashcards del capítulo 9" ahora mete **543 pasajes del Cap. 9**
en el contexto (Linearizability, consenso, Paxos/Raft/2PC) — antes, un puñado. Nuevo test determinista
[`tests/retrieval.spec.ts`](tests/retrieval.spec.ts) que fija la atribución por TOC y el router. 21/21
E2E. Bump `sw.js` v40→v41.

---

## 2026-07-02 — Fix (definitivo): la posición se perdía al girar el móvil

**Síntoma.** Al rotar horizontal↔vertical, el libro "caminaba hacia atrás" varias páginas. Fixes
previos lo mitigaron con una ventana temporal de 800 ms que ignoraba las `relocated` del re-anclaje,
pero en móviles lentos el reflow asienta MÁS TARDE: un `relocated` que llega pasado ese margen reporta
el inicio de página y arrastraba la posición atrás, giro tras giro. **Reproducido** con Playwright
(emitiendo un `relocated` tardío tras el giro: `…/20/1:175` → `…/2/1:0`).

**Fix.** Se sustituye la supresión por TIEMPO por un **PIN de posición** en
[`js/epub-reader.js`](js/epub-reader.js): al empezar un giro se fija el CFI real y, mientras el pin
esté puesto, el handler `relocated` NO mueve `currentCfi` (ni el `rendered`). El pin se libera solo
cuando el usuario NAVEGA de verdad (`next`/`prev`/`goTo` y el swipe) — en paginado, entre giros la
posición no cambia por ninguna otra vía. Al ser un estado (no un plazo fijo), es inmune a la latencia
del dispositivo. El cambio de modo de lectura usa el mismo pin.

**Verificado.** Nuevo test en [`tests/rotate.spec.ts`](tests/rotate.spec.ts) que asserta la POSICIÓN
(no solo dimensiones): 4 giros seguidos la conservan, un `relocated` tardío no la mueve, y la
navegación tras girar sigue avanzando (el pin no la congela). 20/20 E2E. Bump `sw.js` v39→v40.

---

## 2026-07-02 — IA5 Fase 1a: retrieval por pregunta a nivel de pasaje (RAG)

**Motivación (caso real).** Con *Designing Data-Intensive Applications* y el objetivo "System Design para
entrevistas MAANG", el agente negó tener el Capítulo 9 y pidió al usuario que se lo pegara — cuando ese
capítulo tenía la relevancia MÁS ALTA del libro (0.95, verificado en backup). Lo expulsó el recorte por
objetivo/capítulo de IA1: ciego a la pregunta, con granularidad de capítulo y empaquetado codicioso que
descarta un capítulo grande y relevante en favor de otros más pequeños.

**Qué se hizo.** Nuevo módulo [`js/ai/retrieval.js`](js/ai/retrieval.js): índice **BM25** en el navegador
sobre los pasajes `[[aN]]` que ya produce [`segment.js`](js/ai/segment.js) (cero API, cero coste, sirve a
cualquier proveedor BYOK). En cada turno, `buildContext(question)` en [`js/ai/panel.js`](js/ai/panel.js)
recupera **por pregunta y a nivel de pasaje** con esta prioridad hasta el presupuesto: (1) capítulos que la
pregunta NOMBRA explícitamente (router determinista por número/título — "capítulo 9" / "chapter 9" / el
título), (2) mejores pasajes BM25 de TODO el libro, (3) capítulo donde está el lector; luego reordena en
orden de lectura. Sustituye a `selectContext` (IA1) en el `send()`.

El **system prompt** ([`js/ai/panel-template.js`](js/ai/panel-template.js)) ahora recibe el **mapa del
libro** (TOC completo) y se le dice que el texto es un EXTRACTO recuperado (no el libro entero): si le
falta un capítulo, que lo diga y sugiera abrirlo/nombrarlo — **nunca** pedir que peguen texto, porque el
libro completo ya está en la app.

**Verificado.** Test de escenario DDIA: "flashcards del capítulo 9" ahora incluye los pasajes del cap. 9
(router) más los de consenso (BM25). 19/19 E2E; `retrieval.js` carga sin errores de consola. Bump
`sw.js` v38→v39.

Pendiente en IA5: Fase 1b (retrieval como herramienta agéntica `search_book`/`read_chapter`), Fase 2
(embeddings híbridos), Fase 3 (sentence-window + evaluación recall@k). Ver [`BACKLOG.md`](BACKLOG.md).

---

## 2026-07-02 — Fix: las sidebars de lectura se veían sobre la biblioteca

Al volver a la estantería con el índice o el panel del agente abiertos, esos paneles seguían visibles
por encima de la biblioteca (van en z-index alto).

**Qué se hizo**: `goToLibrary()` ([`js/app.js`](js/app.js)) ahora cierra ambas sidebars al entrar en la
biblioteca (`#sidebar.open` y `AiPanel.setOpen(false)`), y un respaldo en CSS
([`css/main.css`](css/main.css)) las mantiene fuera de pantalla en `body.in-library` (el id gana en
especificidad a `.open`/`.ai-open`).

Sin bump de `sw.js`. Verificado con Playwright (abrir ambas sidebars leyendo → ir a biblioteca: quedan
cerradas y fuera de pantalla) y 19/19 E2E.

---

## 2026-07-02 — URLs tipo Play Books (deep-links a libro + posición)

La URL refleja ahora **qué libro** y **en qué posición** estás: `#book=<id>&loc=<cfi|página>`. Recargar
o relanzar la PWA reabre el libro donde ibas, y el enlace sirve de marcador.

**Diferencia con Play Books**: allí el libro vive en servidores; aquí vive en IndexedDB (local). Por eso
los deep-links funcionan **en este navegador**: si el `id` no está en tu biblioteca, se avisa y se abre
la biblioteca. Compartir entre dispositivos exigiría alojar los libros (fuera de alcance).

**Qué se hizo** (todo en [`js/app.js`](js/app.js), sin archivos nuevos):
- Router por hash: `parseRoute` / `writeRoute` (push vs replace) / `applyRoute` / `seekTo`. `id` =
  hash de contenido del libro (`record.id`); `loc` = CFI (epub, URL-encoded) o página (pdf).
- Abrir un libro (biblioteca o archivo) hace `pushState` (atrás → biblioteca). La posición se
  actualiza mientras lees con `replaceState` (no ensucia el historial), enganchado a los callbacks de
  progreso ya existentes (`onProgress`/`onPage`).
- Al arrancar, `applyRoute()` resuelve la URL: abre el libro del enlace o muestra la biblioteca. En
  `popstate`/`hashchange` reconcilia estado ↔ URL (mismo libro → solo salta de posición; otro →
  abre; sin `id` → biblioteca; `id` inexistente → aviso + biblioteca).
- Refactor menor: `openLibraryBook` → `openBookRecord(record, { fromRoute, loc })`; `goToLibrary`
  acepta `{ fromRoute }` y limpia `currentBook`.

Sin bump de `sw.js`. Verificado con Playwright (la URL refleja libro+posición y se actualiza con
replaceState sin crecer el historial; recargar restaura la posición exacta; atrás→biblioteca,
adelante→reabre; `id` inexistente→aviso+biblioteca; 0 errores de consola) y 19/19 E2E.

---

## 2026-07-02 — Fixes: pestañas de la sidebar al estrechar + objetivo de la libreta

Dos ajustes visuales tras hacer las sidebars redimensionables:
- **Pestañas de la sidebar** ([`css/main.css`](css/main.css)): al estrechar la sidebar, la fila
  «Contenido · Marcadores · Subrayados · Ajustes» se salía por el borde. Ahora `flex-wrap: wrap` +
  `.tab-btn { flex: 1 0 auto; white-space: nowrap }`: las pestañas pasan a 2 filas en vez de
  desbordarse, cada etiqueta entera.
- **Objetivo en la libreta** ([`js/ai/panel.js`](js/ai/panel.js), [`css/main.css`](css/main.css)): la
  etiqueta «Objetivo» quedaba pegada al valor («Objetivotest») porque una regla agrupada la ponía en
  `inline-flex`. El valor va ahora en su propio `.ai-nb-goal-value` y `.ai-nb-goal` es columna
  (etiqueta arriba, valor debajo).

Sin bump de `sw.js`. Verificado con Playwright (a 240px las 4 pestañas en 2 filas sin desbordar; el
objetivo apilado y legible; 0 errores de consola) y 19/19 E2E.

---

## 2026-07-02 — Fix: los bordes con `var(--border)` desaparecían en tema claro

Las sidebars (índice y agente) no mostraban su borde separador en tema claro (y sistema-claro).

**Causa** ([`css/themes.css`](css/themes.css)): en el bloque de alias del `:root` había
`--border: var(--border);` — una **autorreferencia cíclica**. Eso deja `--border` **inválido** en el
tema claro, así que **cualquier** `border: … var(--border)` computa a ancho 0 (y color `currentColor`).
No afectaba solo a las sidebars: era un bug latente en todos los bordes que usan `var(--border)` en
claro (los headers se salvaban porque usan `var(--border-soft)`, que sí es válido).

**Qué se hizo**: eliminar esa línea espuria; el valor real de `--border` ya está definido antes en el
mismo `:root` (`#d1d1d6`). Con eso vuelven los bordes en toda la app.

Sin bump de `sw.js`. Verificado con Playwright (en claro `--border` = `#d1d1d6` y las tres superficies
—`.sidebar`, `.sidebar-header`, `#ai-panel`— con borde de 1px; en oscuro `#38383a`, intactos) y 19/19 E2E.

---

## 2026-07-02 — Paneles redimensionables + cabeceras alineadas

Las dos sidebars (índice y agente) ahora se pueden **redimensionar** en escritorio, útil para leer
técnico con el chat abierto al lado y ajustar cuánto sitio le das a cada uno.

**Qué se hizo**:
- [`js/app.js`](js/app.js): `initPanelResize()` añade un tirador (`.panel-resizer`) en el borde interior
  de cada panel. Arrastrar actualiza la variable CSS de anchura (`--ai-panel-width` / `--sidebar-width`);
  como el margen del lector usa esa misma variable, el texto **reflowea** en vivo (acompasado a rAF). La
  anchura se **persiste** (preferencia global de UI) con límites (agente 320–760px/60vw, índice
  240–560px/50vw). Captura de puntero para arrastrar aunque el cursor pase sobre el iframe. Doble clic en
  el tirador restablece el ancho por defecto.
- [`css/main.css`](css/main.css): estilo del tirador (`col-resize`, línea acento al hover/arrastre); solo
  escritorio (oculto en ≤1023px, donde los paneles son drawers). Durante el arrastre se desactiva la
  transición de márgenes y la selección de texto.
- **Cabeceras alineadas**: la del índice y la del agente usaban `padding` sin altura fija (~44px) y no
  cuadraban con la del lector (52px). Ahora las tres usan `height: var(--header-height)`, así el borde
  inferior queda a la misma altura.

Solo escritorio (en móvil los paneles siguen como drawers/bottom sheet). Sin bump de `sw.js`. Verificado
con Playwright (las 3 cabeceras a 52px con el borde alineado; ambos paneles crecen al arrastrar con el
margen del lector siguiéndolos; anchura persistida; 0 errores de consola) y 19/19 E2E.

---

## 2026-07-02 — Lectura: modo scroll continuo (mejor para libros técnicos)

Nuevo **modo de lectura scroll** conmutable (Ajustes → Modo de lectura: Páginas / Scroll), además del
paginado. En scroll se recorre todo el capítulo de un tirón — mejor para técnico (code blocks, tablas,
figuras sin cortes de página). Se **recuerda por libro** (`readingMode_<book.key()>`, como la posición
y los marcadores); default Páginas.

**Qué se hizo**:
- [`js/epub-reader.js`](js/epub-reader.js): `getReadingMode`/`setReadingMode`/`applyReadingMode`. El
  cambio es **en caliente** con `rendition.flow('scrolled-doc'|'paginated')` (epub.js 0.3.93): se
  conserva el rendition, sus listeners y los subrayados; se re-ancla al CFI actual. La rendition se crea
  ya con el flujo guardado del libro. El swipe horizontal y la escala móvil (`updateReaderScale`) se
  desactivan en scroll (mandan el desplazamiento vertical nativo).
- [`js/app.js`](js/app.js): cableado del toggle Páginas/Scroll, reflejo del modo al abrir el libro, y
  redibujo de subrayados al cambiar de flujo (`reader:flow-changed`).
- [`index.html`](index.html): grupo "Modo de lectura" en Ajustes.
- [`css/main.css`](css/main.css): control segmentado; en scroll el viewport alinea arriba y, con barras
  overlay visibles (móvil no inmersivo), reserva su alto para no ocultar la primera/última línea.

Solo afecta al EPUB (en PDF es no-op). Sin bump de `sw.js`. Verificado con Playwright (el flujo cambia
paginated→scrolled-doc→paginated en caliente, posición conservada, persistencia por libro, 0 errores de
consola) y 19/19 E2E.

**Corrección (mismo día):** el scroll no se movía en escritorio. Causa: las reglas
`.epub-container > div` y `.epub-container .epub-view` con `height: 100% !important` (necesarias en
paginado para llenar el viewport) aplastaban la vista a la altura del viewport, así que el contenedor
scrollable de epub.js no tenía nada que desplazar. Se gatean a `body:not(.scroll-mode)`; en scroll la
vista conserva su altura de contenido. Verificado que la rueda del ratón desplaza de verdad
(scrollHeight 1229 > 596, scrollTop responde).

---

## 2026-07-02 — Plantillas: 5 por objetivo + onboarding de una pregunta (fase 2)

Consolidación de **6 plantillas en 2 bloques (técnico/humanista)** → **5 plantillas por objetivo**
(T1–T5), con un onboarding de **una sola pregunta**: «¿Qué quieres conseguir con este libro?».

**Qué se hizo**:
- [`js/ai/templates.js`](js/ai/templates.js): nuevo array T1–T5 (Extracción para Proyectos · HQ&A ·
  Juicio Analítico · Sabiduría Aplicada [fusión de biografías + filosofía] · Lectura Inmersiva), cada
  campo con su `fill`. El **Artesano** se conserva como modo opt-in (no como objetivo). Nuevo
  `objectiveTemplates()`; `objective` por plantilla para el onboarding.
- [`js/ai/panel.js`](js/ai/panel.js): onboarding de un paso (`renderObjectives`) en vez de bloque →
  plantilla → meta; casilla **«Leo para aprender a escribir (modo Artesano)»** solo en la Lectura
  Inmersiva; T5 no exige objetivo (es lectura por placer). Degradación elegante: una conversación con
  una plantilla ya inexistente no rompe, muestra un aviso para elegir un objetivo nuevo.
- [`css/main.css`](css/main.css): estilos de la casilla Artesano y del aviso de conversación huérfana.
- [`tests/ai.spec.ts`](tests/ai.spec.ts): flujo `@live` actualizado al onboarding de una pregunta.

**Datos**: borrón y cuenta nueva — solo existen T1–T5; las conversaciones antiguas no rompen la app
(degradación elegante), pero su libreta con la plantilla vieja ya no se renderiza.

Sin bump de `sw.js`. Verificado con Playwright (5 objetivos en un paso, opt-in Artesano solo en T5,
la libreta pasa al Artesano al marcarlo, distintivos INFO/COGNICIÓN visibles, 0 errores de consola) y
19/19 E2E.

---

## 2026-07-02 — Agente: distinción INFO / COGNICIÓN en la libreta (fase 1)

Principio rector: el agente debe **ayudar a aprender, no sustituir el aprendizaje**. Hasta ahora el
auto-relleno de la libreta y el flujo HQ&A escribían **todos** los campos, incluidos los que dan
retención solo si los generas tú (la «Answer», el «espejo», el «experimento»).

**Modelo de datos**: cada campo de plantilla gana `fill: 'agent' | 'user'` — INFO (lo rellena la IA)
vs COGNICIÓN (lo genera el usuario). Un campo sin `fill` se trata como `'agent'` (compatibilidad).

**Qué se hizo**:
- [`js/ai/templates.js`](js/ai/templates.js): `fill` en las 6 plantillas (cognición = Answer, espejo,
  experimento(s), juicio, «¿y qué?», plan de acción, problema/artefacto) + helpers `agentFields`,
  `isAgentFillable`, `isCognitionField`.
- [`js/ai/panel.js`](js/ai/panel.js): `notebookTool` y `extractToNotebook` solo operan sobre campos
  INFO (la IA ni siquiera puede dirigirse a los de cognición); `generateHQA` genera solo la Pregunta y
  deja la Respuesta para el usuario; la libreta marca cada campo con «IA» o «tú» y añade microcopy en
  los de cognición.
- [`js/ai/panel-template.js`](js/ai/panel-template.js): el `systemPrompt` separa campos INFO de
  COGNICIÓN e instruye al agente a **no escribir** los de cognición (pregunta socrática + revisión).
- [`js/ai/custom-templates.js`](js/ai/custom-templates.js) + [`js/ui/app-settings.js`](js/ui/app-settings.js):
  el editor de plantillas propias permite marcar cada campo como IA (info) o Tú (cognición).
- [`css/main.css`](css/main.css): distintivo INFO/COGNICIÓN y microcopy.

Sin bump de `sw.js`. Verificado con Playwright (la IA no puede rellenar campos de cognición; el
`systemPrompt` los lista aparte con la instrucción de no escribirlos) y 19/19 E2E.

---

## 2026-07-02 — Marcadores: muestran el número de página

Cada marcador de la sidebar muestra ahora **«Pág. X / Y»** (misma numeración que la barra de progreso,
por localizaciones de epub.js).

**Qué se hizo**:
- [`js/epub-reader.js`](js/epub-reader.js): nuevo `getPageInfo(cfi)` → `{ page, total }` desde un CFI
  (`locations.locationFromCfi`, con estimación por porcentaje si no hay índice directo).
- [`js/bookmarks.js`](js/bookmarks.js): se guarda `page`/`total` al crear el marcador.
- [`js/bookmarks-ui.js`](js/bookmarks-ui.js): se muestra la página; para marcadores antiguos sin ella se
  calcula al vuelo desde el CFI.
- [`css/main.css`](css/main.css): estilo `.bookmark-page`.

Sin bump de `sw.js`. Verificado con Playwright (la página del marcador coincide con la barra de
progreso) y 19/19 E2E.

---

## 2026-07-02 — Agente: descubrir modelos falla en nan (CORS) → modo manual claro

«Descubrir» (Ajustes → Agente) no listaba modelos con el proveedor **nan**.

**Causa**: el endpoint `GET /models` de nan **no envía cabeceras CORS** (a diferencia de
`/chat/completions`, que sí trae `access-control-allow-origin: *`). El navegador hace preflight por la
cabecera `Authorization`, no encuentra `Access-Control-Allow-Origin` y **bloquea** la petición. No es
arreglable desde el cliente: depende del servidor del proveedor.

**Qué se hizo**:
- [`js/ai/llm.js`](js/ai/llm.js): `listModels` distingue el fallo de red/CORS (marca `err.cors`) y el
  401/403 (key inválida) de un error genérico, con mensajes específicos.
- [`js/ui/app-settings.js`](js/ui/app-settings.js): al fallar el descubrimiento se explica que ese
  proveedor no lo permite desde el navegador y se **guía al modo manual** (mensaje en rojo, se
  reponen los chips sugeridos y se enfoca el campo de modelo). Ayuda **siempre visible** bajo el campo:
  se puede escribir el id del modelo a mano o elegir un sugerido.
- [`css/main.css`](css/main.css): estilo del hint de error y del texto de ayuda.

Sin bump de `sw.js`. Verificado con Playwright (discovery abortado → mensaje de modo manual + chips
sugeridos; escribir un modelo a mano y guardar lo persiste) y 19/19 E2E.

---

## 2026-07-02 — Móvil: al girar la pantalla ya no salta de página

Al cambiar entre vertical y horizontal, a veces la lectura **saltaba varias páginas atrás**.

**Causa** ([`js/epub-reader.js`](js/epub-reader.js)): en modo paginado, `rendition.resize()` re-pagina
pero epub.js conserva el *offset visual*, no la posición; a otro ancho ese mismo offset cae en otro
punto del texto. Además, un giro real dispara una **ráfaga** de eventos `resize`/`orientationchange`
(animación + barra del navegador), y cada reflow intermedio dejaba `currentCfi` ya derivado, por lo que
la deriva se **acumulaba** giro a giro.

**Qué se hizo**: fijamos el CFI al **inicio** de la ráfaga (`resizeAnchor`) y, cuando se estabiliza el
tamaño (debounce 250 ms), re-anclamos con `rendition.display(anchor)` a esa posición original. Así el
texto se re-pagina para el nuevo ancho pero te quedas donde estabas.

Faltaba un detalle clave del arrastre: `display(anchor)` muestra la página que contiene el ancla, pero
su `relocated` reporta el **inicio de esa página** (antes del ancla), y ese evento llega *después* de
que resuelve `display`. Si lo dejábamos sobrescribir `currentCfi`, cada giro partía de una posición ya
retrasada y la lectura **caminaba hacia atrás** giro tras giro. Se silencian esas relocations con una
**ventana temporal** (`suppressRelocateUntil`, 800 ms) y se fija `currentCfi` al ancla.

Sin bump de `sw.js`. Verificado con Playwright: 6 giros seguidos mantienen la posición constante
(deriva 0; control sin arreglo: 33→31→30→29, arrastre acumulativo) y 19/19 E2E.

---

## 2026-07-01 — Móvil: el agente no abre el teclado al abrirlo

Al abrir el panel del agente (o al llegar al paso de objetivo del onboarding) se auto-enfocaba el campo
de texto, y en móvil eso **abría el teclado** sin que el usuario lo pidiera.

**Qué se hizo** ([`js/ai/panel.js`](js/ai/panel.js)): nuevo `focusInput()` que solo enfoca en punteros
**no táctiles**; aplicado en `setOpen` (abrir panel), `setRef` (adjuntar cita) y el textarea de objetivo
del onboarding. En móvil el teclado sale solo al tocar el campo para escribir; en escritorio, sin cambios.

Sin bump de `sw.js`. Verificado con Playwright (escritorio: se enfoca objetivo e input; móvil: no se
enfoca ninguno) y 19/19 E2E.

---

## 2026-07-01 — Móvil: barras que encogen el texto en vez de taparlo (estilo Play Books)

En móvil, con las barras visibles (no inmersivo), el overlay **tapaba las primeras/últimas líneas**. En
escritorio se resolvió con barras en flujo, pero en móvil eso re-paginaría en cada toque (y el usuario
pierde por dónde iba). Solución fiel a Play Books: **al mostrar las barras, el texto se ENCOGE para
caber** (misma página, mismas palabras) en vez de taparse o reflujar.

**Qué se hizo** ([`js/epub-reader.js`](js/epub-reader.js) `updateReaderScale`, [`js/app.js`](js/app.js),
[`css/main.css`](css/main.css)):
- **`updateReaderScale()`**: en móvil, cuando las barras están visibles, aplica un `transform: scale`
  (con `translateY` del alto de cabecera) al **`#reader-viewport`** para que la página quepa entre las
  barras. Al ser **solo transform**, epub.js **NO re-pagina** → el texto de la página no cambia y no se
  pierde la posición. Va en el viewport (ancestro), no en `#epub-container`, para no chocar con la
  animación de swipe. Se recalcula al alternar barras, al cargar y al rotar/redimensionar.
- **Por defecto sin barras en móvil:** al abrir un libro en punteros *coarse* se arranca en `immersive`
  (texto a pantalla completa). Tocar el centro las muestra (encogiendo) y vuelve a ocultarlas.
- Transición suave del encogido (solo `transform`, sin reflujo). Escritorio sin cambios (allí no aplica).

Sin bump de `sw.js`. Verificado con Playwright (contexto móvil *coarse*: por defecto `immersive` y sin
transform; tocar el centro → barras + `scale(0.88)` con `#epub-container` a **850px constante en todos
los estados = sin re-paginar**; volver a tocar → pantalla completa; 0 errores), capturas y 19/19 E2E.

---

## 2026-07-01 — Zoom en imágenes del libro (lightbox)

En libros técnicos (diagramas, tablas como imagen…) no se podía ampliar una figura, y menos en
inmersivo: tocar la imagen solo pasaba página o alternaba barras.

**Qué se hizo** (nuevo [`js/image-zoom.js`](js/image-zoom.js) + integración):
- **Tocar/clicar una imagen abre un lightbox** a pantalla completa. Zoom con **pinch** (táctil),
  **rueda** (escritorio) y **doble toque/clic** (alterna 1×↔2.5×); se **desplaza arrastrando** al estar
  ampliada; se cierra con la **✕**, **Escape** o tocando el fondo.
- **Detección del toque:** en móvil, un toque en la **zona central** sobre una `<img>` abre el zoom
  ([`js/touch-select.js`](js/touch-select.js)); los toques en los bordes siguen pasando página (para
  páginas que son una imagen a sangre completa). En escritorio, clic sobre la imagen
  ([`js/epub-reader.js`](js/epub-reader.js) `registerTapHandler`). Nuevo `EpubReader.onImageTap`.
- La imagen del iframe de lectura es same-origin (el lector le inyecta estilos), así que el lightbox
  reutiliza su `src` (blob:) directamente.

`sw.js` → **v38** (nuevo fichero en el precache). Verificado con Playwright (clic en la portada → abre
el lightbox; doble clic → 2.5×; rueda → reduce; doble clic → 1×; ✕ → cierra; 0 errores), captura visual
y 19/19 E2E.

**Fix móvil (mismo día):** en táctil el visor abría y se cerraba solo. Dos causas de los eventos
sintéticos del toque: (1) el **click "fantasma"** ~300 ms tras el toque caía en el fondo (imagen aún
sin cargar) y cerraba el visor → se ignora un breve margen tras abrir (`openedAt`); (2) el **dblclick
fantasma** del doble-toque deshacía el zoom que ya había aplicado `onUp` → se ignora el `dblclick` si
viene justo tras un toque (`lastTouchUp`). Verificado en contexto móvil *coarse* (abre y se queda;
doble-toque → 2.5×; ✕ cierra; 0 errores).

---

## 2026-07-01 — Inmersivo en móvil: pantalla completa real + borde a borde

En móvil, el modo inmersivo solo ocultaba nuestras barras (CSS), no las del sistema: quedaban la
**barra de estado** arriba y franjas negras en el **recorte de cámara** (izquierda en landscape) y en
la **barra de gestos** (abajo).

**Qué se hizo** ([`js/app.js`](js/app.js) `initImmersive`, [`css/main.css`](css/main.css)):
- **Pantalla completa nativa desde el botón ⤢** (no desde el toque central). En móvil el botón de la
  cabecera alterna `requestFullscreen`/`exitFullscreen`, ocultando la barra de estado y la de gestos y
  dibujando de borde a borde (con `viewport-fit=cover`). El toque central sigue alternando solo las
  barras. `fullscreenchange` oculta/muestra las barras y sincroniza el icono ⤢/⤡, y salir a la
  biblioteca cierra el fullscreen. iOS Safari (sin Fullscreen API) mantiene el overlay de barras.
- **Safe-area izquierdo/derecho:** el área de lectura reserva `env(safe-area-inset-left/right)` en
  móvil, así el fondo de página rellena la franja del recorte de cámara (adiós al borde negro) y el
  texto no queda debajo de la cámara. En portrait los insets son 0 → sin efecto.

**Por qué desde el botón y no desde el toque central** (corrige el primer intento, que no funcionaba):
el toque en el texto ocurre DENTRO del iframe de lectura. Ese iframe es **same-origin** (epub.js lo
necesita para paginar y para que inyectemos tema/selección/teclado), pero **sin `allow-scripts`**: un
`<script>` de un EPUB malicioso no corre, así que no puede leer la API key del `localStorage` del padre
(defensa reforzada además por la CSP `script-src 'self'`, que la srcdoc hereda). Aun siendo same-origin,
el iframe de contenido de epub.js **no puede iniciar `requestFullscreen()`** de forma fiable desde un
gesto suyo en todos los navegadores, y el rechazo era silencioso → "no funcionaba". El botón ⤢ vive en
el documento padre, así que su gesto sí puede iniciar fullscreen.

_Nota de seguridad (rectificación):_ una versión anterior de esta entrada afirmaba que el iframe era de
**origen opaco sin `allow-same-origin`**. Es incorrecto: epub.js requiere `allow-same-origin`. La key se
protege quitando `allow-scripts` (ningún script del EPUB corre) + la CSP heredada, no por aislamiento de
origen. Ver [`tests/security.spec.ts`](tests/security.spec.ts) (regresión que falla si la key se vuelve
legible desde el contenido del libro).

Sin bump de `sw.js`. Verificado con Playwright (contexto móvil *coarse*, Fullscreen API stubbeada: botón
→ `requestFullscreen` + barras ocultas + icono ⤡; salir del sistema → barras vuelven; reentrar → vuelve
a pedirlo; ir a la biblioteca → `exitFullscreen`; 0 errores) y 19/19 E2E.

Había un handler de teclado en el `document`, pero al leer el **foco está dentro del iframe** de
epub.js, cuyas teclas no llegan al documento padre, así que las flechas no pasaban página (mismo motivo
que el `mousemove` del auto-ocultar).

**Qué se hizo** ([`js/epub-reader.js`](js/epub-reader.js), [`js/app.js`](js/app.js)):
- Listener `keydown` dentro de cada iframe de sección (hook de contenido) que reenvía **←/→** a
  `prev()`/`next()`. Se ignora con modificadores (Alt+← = atrás del navegador, Shift+← = selección).
- El handler del `document` padre (que cubre foco fuera del iframe y el PDF) gana el mismo guard de
  modificadores y también ignora `TEXTAREA`.

Sin bump de `sw.js`. Verificado con Playwright (foco dentro del iframe: `→→→` avanza de página y `←←`
retrocede; 0 errores) y 19/19 E2E.

El pie del lector solo mostraba el %; el tiempo restante estaba escondido en un popup que se abría al
pulsar la barra, y no había forma de saltar a una parte del libro desde ahí.

**Qué se hizo** ([`index.html`](index.html), [`css/main.css`](css/main.css),
[`js/epub-reader.js`](js/epub-reader.js), [`js/pdf-reader.js`](js/pdf-reader.js),
[`js/progress.js`](js/progress.js), [`js/app.js`](js/app.js)):
- **Info siempre visible** sobre la barra: **página** (izq.) · **%** (centro) · **tiempo restante**
  (der.). En EPUB la página sale de las localizaciones de epub.js (`location.start.location` /
  `locations.length()`); en PDF, de `currentPage/totalPages`.
- **Tiempo restante movido del popup a la barra**: `updateProgressDetail` ahora escribe en
  `#progress-time` y se actualiza en cada `relocated`. Se eliminó el panel `#progress-detail`.
- **Pulsar la barra salta** a esa parte del libro: se calcula la fracción del clic y se convierte a
  posición — EPUB `seekToFraction` (`locations.cfiFromPercentage` → `display`), PDF `seekToFraction`
  (fracción → `goTo(página)`). La zona de pulsación se amplía con un `::before` para acertar fácil.

Sin bump de `sw.js`. Verificado con Playwright (EPUB: "Pág. 1/191 · 0% · ~2 h 36 min"; clic al 75% de la
barra → salta a "Pág. 129/191 · 68%"; 0 errores) y 19/19 E2E.

Al subrayar, salir del libro y volver a entrar, el resaltado **no se veía sobre el texto** (aunque
seguía guardado y en la lista "Subrayados"). Causa: `applyHighlightToRendition` solo se llamaba al
**crear** un subrayado; al reabrir, epub.js crea un `rendition` nuevo con el set de anotaciones vacío y
**nada volvía a añadir** los guardados.

**Qué se hizo** ([`js/highlights-ui.js`](js/highlights-ui.js), [`js/app.js`](js/app.js)):
- Nueva **`applyStoredHighlights()`**: recorre `Highlights.getAll()` y re-dibuja cada uno en el
  rendition (`annotations.highlight`). Se llama en `loadEpub()` tras `setupHighlights()`, así cubre
  tanto abrir como reabrir desde la biblioteca (ambos pasan por `loadEpub`).

Sin bump de `sw.js`. Verificado con Playwright (creando un subrayado real con CFI válido: se dibuja en
la sesión y **sigue dibujado tras salir a la biblioteca y reabrir**; 0 errores) y 19/19 E2E.

Las respuestas largas del agente (análisis del Artesano del Texto, etc.) se cortaban en mitad de una
frase. Causa: `max_tokens: 2048` (~1500 palabras) y, peor, el parser **ni miraba `finish_reason`**, así
que el corte por longitud era **silencioso** (sin aviso ni recurso).

**Qué se hizo** ([`js/ai/llm.js`](js/ai/llm.js), [`js/ai/panel.js`](js/ai/panel.js)):
- **Tope subido a 4096** tokens (~3000 palabras): cabe casi cualquier respuesta.
- **Detección del corte:** `_chatStream` captura `finish_reason` y lo emite por `onDone({ truncated })`.
- **Botón "Continuar":** si el proveedor cortó por longitud (`finish_reason: 'length'`), la respuesta
  muestra un botón que **retoma exactamente donde se cortó** y streamea el resto en una nueva burbuja.
  No añade una burbuja de usuario (el modelo ya ve su parte previa en el historial); el botón se
  deshabilita al pulsarlo. El núcleo del turno se extrajo a `deliver()`, reutilizado por `send()` y por
  la continuación.

**Decisión:** botón manual en vez de auto-continuar sin límite — respeta el coste (BYOK) y evita bucles;
el usuario decide si quiere el resto. Sin bump de `sw.js`. Verificado con Playwright (stream mockeado con
`finish_reason: 'length'` → aparece "Continuar"; al pulsarlo, continuación en burbuja nueva sin turno de
usuario, botón deshabilitado, la parte con `stop` no reofrece continuar; 0 errores) y 19/19 E2E.

En escritorio el campo Modelo era un `<input list=datalist>`, y el datalist **no se despliega si el
input ya tiene valor**: parecía que "no dejaba cambiar el modelo" (en móvil el navegador sí lo muestra
como selector, de ahí que allí funcionara). Además no había forma de saber **qué modelos** ofrece el
proveedor.

**Qué se hizo** ([`js/ai/llm.js`](js/ai/llm.js), [`js/ui/app-settings.js`](js/ui/app-settings.js),
[`css/main.css`](css/main.css)):
- **`LLM.listModels({ baseUrl, key })`**: `GET /models` (OpenAI-compatible, `{ data: [{ id }] }`),
  devuelve los ids ordenados. Acepta base URL/key sueltos para consultarlos con lo que hay en el
  formulario **antes de guardar**. Misma política CORS que `/chat/completions`.
- **Botón "Descubrir"** junto al campo Modelo: consulta `/models` del proveedor y rellena la lista.
- **Chips de modelos** clicables debajo del campo (el activo, resaltado): modo fiable de ver y elegir
  el modelo en escritorio y móvil, sin depender del datalist. Al cambiar de proveedor se actualizan a
  sus modelos sugeridos; "Descubrir" los reemplaza por los reales.

**Decisión:** no forzar un `<select>` cerrado (rompería modelos personalizados): se mantiene el input
libre para escribir cualquier id, y los chips + Descubrir aportan la parte de descubrimiento. Errores
de `/models` se muestran como pista (algunos proveedores requieren key o no permiten `/models` desde el
navegador). Sin bump de `sw.js`. Verificado con Playwright (`/models` mockeado: chips iniciales y activo,
clic de chip cambia el modelo, Descubrir repuebla con los reales, cambio de proveedor actualiza; 0
errores) y 19/19 E2E.

Ahora puedes **enviar una pregunta al agente, cerrar el panel y seguir leyendo**: cuando llega la
respuesta, un **punto** en el botón del agente te avisa. (El stream ya sobrevivía al cierre del panel
—`abortCtrl.abort()` no se llama en ningún sitio—, así que la respuesta se completaba y guardaba en
segundo plano; solo faltaba el aviso.)

**Qué se hizo** ([`js/ai/panel.js`](js/ai/panel.js) + [`css/main.css`](css/main.css)):
- Dos clases en `body`: **`ai-busy`** (generando) y **`ai-unread`** (respuesta lista), aplicadas solo
  con el panel **cerrado**. Pintan un punto sobre el **punto de entrada visible**: `#ai-toggle` (header,
  escritorio) o `.ai-fab` (móvil) — el otro es `display:none` y no pinta.
- **`ai-busy`**: punto en color de acento con **pulso** mientras el agente genera. **`ai-unread`**:
  punto rojo fijo al terminar. Se **limpia al abrir** el panel (`setOpen`), como el patrón `ai-tab-unread`.

**Decisión:** aviso **in-app** (punto en el botón), no notificación del sistema. Es una app de lectura
que tienes en la misma ventana, las respuestas son rápidas (streaming), y evita el permiso de
notificaciones (que muchos navegadores limitan). Además, en pantalla completa el panel del agente no
es accesible, así que el chat ocurre en modo ventana, donde el botón —y su punto— sí se ven; no hay
hueco. Sin bump de `sw.js`. Verificado con Playwright (LLM mockeado: cerrar mientras genera → `ai-busy`;
al terminar → `ai-unread`; reabrir → limpio; 0 errores) y 19/19 E2E.

Dos problemas relacionados en PC. (1) El botón ⤢ entraba en el overlay inmersivo propio pero **no
había forma de salir** (el botón se ocultaba con las barras, el toque-al-centro es solo táctil, `Esc`
no lo gestionaba). (2) Más de fondo: en modo lectura las barras son un **overlay** sobre un área a
altura completa (para no re-paginar al ocultarlas), pero en escritorio nunca se ocultaban, así que
**tapaban siempre la 1ª/última línea** — nunca se veía la página entera, ni en ventana ni en fullscreen.

**Qué se hizo** ([`js/app.js`](js/app.js) `initImmersive`, [`css/main.css`](css/main.css),
[`js/epub-reader.js`](js/epub-reader.js), icono `compress` en [`js/ui/icons.js`](js/ui/icons.js)):
- **Overlay de barras solo donde SÍ se ocultan.** El `position:absolute` de cabecera/pie pasa a
  depender del puntero: en **móvil** (`pointer: coarse`) siempre (se ocultan tocando el centro); en
  **escritorio** (`pointer: fine`) **solo en pantalla completa** (`body.fs`). En **ventana de
  escritorio** las barras vuelven al **flujo normal** (flex) y el área de lectura se ajusta entre
  ellas → se ve **todo el texto** sin gestos.
- **Escritorio → pantalla completa nativa.** El botón ⤢ usa la **Fullscreen API** (`requestFullscreen`
  /`exitFullscreen`, con fallback `webkit*`): llena el monitor y oculta el chrome del navegador/SO. Se
  **sale con `Esc`/F11**; un listener de `fullscreenchange` sincroniza icono (⤢ ⇄ ⤡) y estado.
- **Auto-ocultar en fullscreen (Play Books), sin tapar texto.** En pantalla completa las barras
  arrancan ocultas y **reaparecen solo al llevar el ratón al borde superior/inferior** (no con
  cualquier movimiento). Además el texto **reserva la franja** de las barras (`padding` = alto de
  cabecera/pie), de modo que la barra revelada nunca se dibuja sobre el texto: así se puede
  **seleccionar/subrayar también la 1ª y la última línea**. Como el texto vive en un iframe (sus
  `mousemove` no llegan al document), `EpubReader.onActivity` reemite la actividad sobre la página para
  ocultar las barras cuando lees.
- **Móvil:** sin cambios (overlay + toque central).

**Decisiones:** ventana de escritorio con barras fijas (acceso a menús sin gestos, esperado en una
ventana) y fullscreen con auto-ocultar por borde (máxima lectura sin perder acceso a menús ni a la
selección en los bordes) — elegido por el usuario. Reveal **por borde** en vez de por cualquier
movimiento tras detectar que este último hacía imposible subrayar la 1ª/última línea. Sin bump de
`sw.js` (cambio de contenido, sin ficheros nuevos). Verificado con Playwright (Fullscreen API
stubbeada: ventana → barras en flujo con hueco; fullscreen → oculto con franja reservada de 52px, ratón
al borde revela sin pisar texto, ratón sobre el texto oculta, Esc sale al flujo; 0 errores) y 19/19 E2E.

---

## 2026-07-01 — Recorte de contexto e historial al LLM (IA1, fase 1+2, ex T5/E3.2/E3.3)

El agente dejaba de mandar el **libro anotado entero + todo el historial** en *cada* turno (caro y
lento; un libro de ~100k palabras ≈ ~125k tokens de input por mensaje). Ahora manda solo los
**capítulos relevantes** al objetivo y una **ventana de historial**.

**Qué se hizo** (nuevo [`js/ai/context.js`](js/ai/context.js), integrado en `send()` de
[`js/ai/panel.js`](js/ai/panel.js)):
- **Retrieval por capítulo:** reusa la relevancia por capítulo que ya se calcula y cachea por
  conversación (`DB.getRatings(convo.id)`, la misma que atenúa el índice). `selectContext` trocea el
  libro por sus marcadores `## capítulo` y selecciona por **presupuesto de tokens** (60k), añadiendo
  capítulos de mayor a menor relevancia hasta el tope.
- **Ventana de historial:** solo se reenvían los **últimos 6 mensajes** (el chat completo sigue
  guardado y visible; solo no se manda entero cada turno).
- **Guard de tokens:** si el prompt final supera **~120k tokens**, se avisa/confirma antes de enviar
  (absorbe E2.3) en vez de fallar de forma opaca.

**Decisiones y porqué:**
- **Por objetivo, no por pregunta.** NotebookLM hace retrieval por *pregunta* con embeddings; aquí se
  hace por *objetivo* (una selección por conversación) reusando los ratings existentes. Da ~80% del
  beneficio **sin necesidad de un endpoint de embeddings** (el BYOK actual solo asume chat). El
  retrieval por pregunta con `/embeddings` queda como fase futura opcional.
- **Presupuesto de tokens, no umbral fijo.** Con un umbral duro, un rating malo dejaría fuera algo
  útil; con presupuesto, si "sobra sitio" entran más capítulos igualmente. Degradación amable.
- **Inclusiones forzadas:** el **capítulo actual** (donde está el lector) y el **front matter** van
  siempre, aunque puntúen bajo, para no perder el contexto inmediato. Los subtítulos que no están en
  el TOC se **pliegan a su capítulo** (heredan su relevancia), no se tratan como capítulos sueltos.
- **Sin regresión:** si aún no hay puntuaciones (conversación recién creada; el rating es asíncrono),
  `selectContext` devuelve el **libro entero** —comportamiento anterior— y el siguiente turno ya
  filtra. Un capítulo del TOC que el modelo no llegó a puntuar también se conserva (no se descarta lo
  que no se puede juzgar).
- **Orden y caching intactos:** los capítulos se reensamblan en su orden original (anclas `[[aN]]`
  intactas) y el prompt mantiene el prefijo estable `[system][libro]` primero para el prompt caching.
- **Historial: ventana, no resumen (aún).** La ventana de N mensajes es gratis y sin coste extra; el
  **resumen rodante** (fase 3) añadiría una llamada por turno, así que se deja para después.
- Impacto esperado: reducción típica **~2–3×** de tokens de input por turno en objetivos enfocados,
  y respuestas más rápidas. SW: `context.js` al precache, `CACHE_NAME` → v37.
- Verificado: lint 0 errores · 19/19 E2E · **11/11** casos de `selectContext` (sin scores→libro
  entero, presupuesto amplio/medio/0, capítulo actual forzado, front matter, subtítulos plegados,
  capítulo sin puntuar conservado, orden y anclas) · integración en la app (petición de chat con
  `[system, libro, …, pregunta]`, fallback a libro completo sin ratings, historial acotado ≤6) sin
  errores de consola.

---

## 2026-07-01 — Proveedor de LLM configurable (BYOK a cualquier OpenAI-compatible) (TEC3, ex E1.2)

El agente deja de estar atado a nan: el usuario puede apuntar a **cualquier proveedor
OpenAI-compatible** (OpenAI, OpenRouter, Groq, un endpoint propio…) desde *Ajustes → Agente*.

- [`js/ai/llm.js`](js/ai/llm.js): `getBaseUrl/setBaseUrl` (default nan, se normaliza sin barra
  final), el modelo pasa a **texto libre** (cada proveedor usa IDs distintos), `PROVIDERS` con
  presets (nan, OpenAI, OpenRouter, Groq) y `currentProvider()`. Errores genéricos (ya no dicen
  "nan"). El resto ya era OpenAI-compatible.
- UI *Agente* ([`js/ui/app-settings.js`](js/ui/app-settings.js)): selector **Proveedor** (presets +
  *Personalizado*) que prefija Base URL + sugerencias de modelo (datalist), con **Base URL y Modelo
  editables** y la API key. La base URL se incluye en el backup global (P3); la key no.
- **CSP:** `connect-src` pasa de `… https://api.nan.builders` a `'self' blob: https:` para permitir
  cualquier endpoint HTTPS. La protección clave (`script-src 'self'`, que impide scripts inyectados
  y por tanto la exfiltración de la key) **se mantiene intacta**. Decisión de seguridad tomada por el
  usuario. Los modelos locales (Ollama/LM Studio) por `http://localhost` no funcionan desde una PWA
  servida por HTTPS (mixed-content del navegador), aparte del CSP.
- Verificado: lint 0 errores · 19/19 E2E · prueba manual (defaults nan, preset OpenAI prefija
  baseURL/modelo, config personalizada round-trip, `currentProvider()=null` en personalizado, y que
  el CSP **no bloquea** un host HTTPS distinto de nan) sin errores de consola.

---

## 2026-07-01 — Deslizamiento al pasar página en móvil (efecto tipo Kindle)

Al arrastrar con el dedo para pasar página, la página ahora **sigue al dedo** y **gira con una
animación de deslizamiento** (no el curl 3D de Play Books —inviable sobre epub.js porque no se puede
"fotografiar" el contenido de sus iframes a una textura sin *tainting* del canvas— pero sí un
deslizamiento tipo Kindle, robusto).

- [`js/touch-select.js`](js/touch-select.js): el arrastre horizontal dominante (sin selección en
  curso) emite `onSwipeMove(dx)` en vivo y `onSwipeEnd(dx)` al soltar. Sigue coexistiendo con el
  long-press (selección) y con los toques de navegación por zonas.
- [`js/epub-reader.js`](js/epub-reader.js): traslada `#epub-container` (nuestro; epub.js pinta
  dentro) siguiendo al dedo. Al soltar, si se supera el umbral (~18% del ancho) la página termina de
  salir, se cambia con epub.js **fuera de pantalla** y la nueva **entra desde el lado contrario**; si
  no, vuelve (*bounce*). Guard `swipeBusy` contra swipes solapados.
- **Sin franja de color:** el fondo del viewport en modo lectura usa `--page-bg` (fondo real de la
  página según el tema, fijado por epub-reader), así el hueco que se revela al arrastrar no muestra
  otro color (importaba en oscuro/sepia). Los toques en los bordes siguen pasando página al instante.
- **Fix parpadeo:** con el dedo quieto a media transición, los micro-`touchmove` (jitter sub-píxel)
  repintaban el iframe cada frame → el texto parpadeaba. Ahora se traslada con `translate3d` (capa
  GPU) redondeando a píxeles enteros y con *dedupe* (si el entero no cambia, no se repinta); además
  una animación en curso ya no se interrumpe por un segundo gesto.
- Verificado: lint 0 errores · 19/19 E2E · prueba manual con emulación táctil (sigue el dedo, giro al
  superar el umbral en ambos sentidos, *bounce* por debajo, transform reseteado, `--page-bg` fijado)
  sin errores de consola.

---

## 2026-06-30 — Perfil de agente: nombre en el prompt + chip visible (P1)

Dos retoques sobre los perfiles (P1) para que el perfil activo sea visible y coherente:

- **El agente conoce su nombre:** `promptBlock` ([`js/ai/profiles.js`](js/ai/profiles.js)) antepone
  ahora *"Te llamas {nombre}; preséntate por ese nombre si te lo preguntan."* Sigue siendo prefijo
  estable (no rompe el prompt caching).
- **Chip del perfil activo en el panel:** bajo la barra de estado, un chip clicable con icono +
  nombre del perfil (nuevo icono `user` en [`js/ui/icons.js`](js/ui/icons.js)). Solo visible si hay
  perfil activo; al tocarlo abre *Ajustes → Perfiles*. Se actualiza en vivo: activar/desactivar/editar
  un perfil emite `appsettings:profile-changed` y el panel refresca el chip.
- Verificado: lint 0 errores · 19/19 E2E · prueba manual (nombre en `systemPrompt`, chip con el
  nombre, ocultar/mostrar en vivo al desactivar/reactivar) sin errores de consola.

---

## 2026-06-30 — Modo inmersivo estilo Play Books (las barras no mueven el texto)

Al tocar el centro en modo lectura para mostrar/ocultar las barras, el texto **ya no salta**.
Antes, el inmersivo sacaba cabecera y pie del flujo → el área de lectura crecía → epub.js
re-paginaba → el texto se recolocaba.

- Las barras pasan a ser un **overlay** (`position:absolute`) sobre un área de lectura que ocupa
  **siempre toda la altura**, pero solo con un libro abierto (nueva clase `body.reading`, para no
  afectar a biblioteca/landing). Mostrar/ocultar las barras ya no cambia el tamaño del contenedor,
  así que epub.js no re-pagina y el texto permanece fijo.
- `setImmersive()` ([`js/app.js`](js/app.js)) ya no llama a `resize()` (la geometría no cambia al
  alternar). `body.reading` se añade al abrir EPUB/PDF y se quita al volver a la biblioteca.
- Contrapartida (como en Play Books): mientras las barras están visibles tapan una franja fina del
  texto en el borde superior/inferior; al ocultarlas se ve a altura completa. El re-paginado por
  cambio de ancho (sidebar/panel) y por rotación sigue igual.
- Verificado: lint 0 errores · 19/19 E2E · prueba manual en viewport móvil (altura del contenedor y
  posición del texto idénticas al alternar; capturas con/sin barras) sin errores de consola.

---

## 2026-06-30 — Perfiles de agente (P1, ex B1) — overlay completo

Sección **Perfiles** de *Ajustes generales* funcional: persona del agente reutilizable **entre
libros** (a diferencia de las convos, que son por libro). Con esto el overlay de Ajustes generales
queda completo (Agente · Perfiles · Plantillas · Datos).

- Nuevo módulo [`js/ai/profiles.js`](js/ai/profiles.js): un perfil = `soul` (personalidad/rol) +
  `userProfile` (quién es el usuario) + `notes` (notas permanentes). CRUD + un perfil **activo**
  (puntero `active_profile`). Persistencia en **localStorage** (no IndexedDB): `systemPrompt()` se
  construye de forma **síncrona**, así que un store síncrono evita caché en memoria y carreras de
  arranque; además el backup global (P3) lo incluye sin tocar nada.
- **Inyección en el prompt:** el bloque del perfil activo se antepone al system prompt
  ([`js/ai/panel-template.js`](js/ai/panel-template.js), `systemPrompt(goal, template, profile)`),
  **primero** por ser lo más estable (reutilizable entre libros/convos) → mejor prefijo para el
  prompt caching del proveedor. Único call site en [`js/ai/panel.js`](js/ai/panel.js) pasa
  `Profiles.getActive()`.
- UI en [`js/ui/app-settings.js`](js/ui/app-settings.js): lista con perfil activo, botón
  activar/desactivar (toggle), editar/borrar, y formulario (nombre + 3 campos). El primer perfil
  creado se activa solo; borrar el activo deja al agente sin perfil. Validación (nombre + ≥1 campo).
- SW: `profiles.js` al precache, `CACHE_NAME` → v36.
- Verificado: lint 0 errores · 19/19 E2E · prueba manual (crear/auto-activar/persistir, **inyección
  real en `systemPrompt`** con soul/usuario/notas, toggle off lo quita, editar, validar, borrar →
  limpia el activo) sin errores de consola.

---

## 2026-06-30 — Export / import global (P3, ex B3)

Sección **Datos** de *Ajustes generales* funcional: backup round-trip de los datos del usuario
para guardarlos o migrar entre dispositivos (la PWA es local-first, sin servidor). Cierra la última
sección pendiente del overlay salvo Perfiles (P1).

- Nuevo módulo [`js/backup.js`](js/backup.js): `buildBackup`/`importBackup` (JSON round-trip),
  `buildMarkdown` (resumen legible) y descargas (mismo patrón CSP-safe que la exportación de
  subrayados). `getAll(store)` genérico añadido a [`js/ai/db.js`](js/ai/db.js).
- **Incluye:** todo `localStorage` (ajustes, subrayados, marcadores, plantillas propias, posiciones,
  modelo/auto) + IndexedDB IA (conversaciones, mensajes, notas, relevancia, metadatos de libros).
- **Excluye a propósito:** la **API key** (`ai_key`, secreto — no se escribe a un fichero descargable),
  el texto segmentado/anclas (`bookText`/`anchors`, voluminoso y regenerable) y los archivos de los
  libros (binarios fuera de alcance).
- **Import** fusiona (sobrescribe lo que coincida, no borra el resto); valida el `format` y avisa con
  un botón de recarga para aplicar. Markdown: libretas por conversación/campo + subrayados por libro.
- SW: `backup.js` al precache, `CACHE_NAME` → v35.
- Verificado: lint 0 errores · 19/19 E2E · prueba manual del round-trip (exportar JSON+MD con
  descargas reales, comprobar que la key se excluye, mutar estado, reimportar y verificar restauración
  de ajuste/convo/nota, y archivo inválido → error controlado) sin errores de consola.

---

## 2026-06-30 — Plantillas de libreta propias (P2, ex B2)

Sección **Plantillas** de *Ajustes generales* ya funcional: CRUD de plantillas de libreta del
usuario, además de las 6 de fábrica.

- Nuevo módulo [`js/ai/custom-templates.js`](js/ai/custom-templates.js): persistencia en
  **localStorage** (no IndexedDB) — la API de plantillas es **síncrona** (`getTemplate`/`isValidField`
  se llaman en caliente durante el streaming), así que un store síncrono encaja sin caché en memoria
  ni carrera de arranque; el payload es diminuto. Normaliza el borrador (bloque válido, defaults) y
  genera **claves de campo únicas** slugificando la etiqueta (preserva la clave al editar para no
  huérfanar notas).
- [`js/ai/templates.js`](js/ai/templates.js) fusiona fábrica + propias vía `allTemplates()`;
  `getTemplate`/`templatesByBlock` (y, colgando de ellas, `isValidField`/`fieldLabel`) las incluyen.
  **El onboarding del agente las muestra automáticamente** junto a las de fábrica, sin tocarlo
  (definir-vs-usar: se crean en Ajustes, se eligen en el onboarding).
- UI en [`js/ui/app-settings.js`](js/ui/app-settings.js): lista por enfoque (fábrica con etiqueta
  *de fábrica* de solo lectura; propias con editar/borrar) + formulario (nombre, enfoque, ideal,
  pregunta de objetivo, rol del agente y campos dinámicos texto/lista con añadir/quitar). Validación
  (nombre + ≥1 campo) y aviso al borrar (las convos que la usen pierden su estructura).
- SW: `custom-templates.js` al precache, `CACHE_NAME` → v34.
- Verificado: lint 0 errores · 19/19 E2E · prueba manual (crear con 2 campos, persistencia, presencia
  en `getTemplate`/`templatesByBlock`, editar, validación, borrar) sin errores de consola.

---

## 2026-06-30 — Base de "Ajustes generales" (overlay global, hogar de P1–P3)

Fundación de la decisión de diseño homónima del BACKLOG. Nuevo overlay global
[`js/ui/app-settings.js`](js/ui/app-settings.js) (`#app-settings`), mismo patrón modal que el
onboarding, montado en `<body>` bajo demanda. Cuatro secciones: **Agente**, **Perfiles** (P1),
**Plantillas** (P2), **Datos** (P3); las tres últimas son placeholders a la espera de su feature.

- **Config del agente movida** fuera del panel: key/modelo/auto-rellenar salen de `#ai-config`
  ([`js/ai/panel-template.js`](js/ai/panel-template.js)) a la sección *Agente*. Sigue respaldada
  por el módulo `LLM` (localStorage), así que es la **misma fuente de verdad**, sin duplicar estado.
  Al guardar se emite `appsettings:agent-saved` y el panel refresca su estado.
- **Entradas:** rail de la estantería ([`js/library/view.js`](js/library/view.js)) y pie de la
  sidebar (`#open-app-settings`). El engranaje del panel del agente ahora también abre aquí.
- **Separación de ámbitos respetada:** las settings de *lectura* (tema/fuente/ancho) siguen en la
  sidebar (contextual del libro); las *globales* viven en este overlay.
- Cierre por botón, click en el fondo y `Escape`. SW: `app-settings.js` al precache, `CACHE_NAME` → v33.
- Verificado: lint 0 errores · 19/19 E2E (los selectores `name: 'Ajustes'` de los tests pasan a
  `exact: true` por el nuevo botón "Ajustes generales") · prueba manual del overlay (abrir, guardar
  + persistencia + evento, cambiar de sección, cerrar) sin errores de consola.

---

## 2026-06-30 — Swipe para pasar página en móvil (P4, ex B5)

Gesto de swipe horizontal en el lector táctil ([`js/touch-select.js`](js/touch-select.js)),
estilo Play Books: deslizar a la izquierda = página siguiente, a la derecha = anterior.
Reutiliza el callback `onTap` (`prev`/`next`), sin tocar `app.js`. Coexistencia de gestos
resuelta por el long-press existente (380 ms), que intercepta los "mantener pulsado" antes de
que un arrastre llegue a contarse como swipe; además se exige dominancia horizontal
(`|dx| ≥ 45px` y `|dx| > 1.2·|dy|`) para no confundir un scroll vertical con un cambio de
página. Los toques cortos en los bordes y el toque central (inmersivo) siguen igual.

---

## 2026-06-30 — Endurecimiento técnico y refactor (T1–T10, T8)

Auditoría de buenas prácticas, seguridad, performance y arquitectura → backlog técnico
ejecutado. Cada cambio verificado con **19/19 E2E + lint 0 errores**.

### Seguridad
- **T1 — SRI en libs de CDN:** `integrity` sha384 + `crossorigin` en jszip/epub.js/pdf.js.
  Eliminado el `<link>` muerto a `epub.min.css` (404: epubjs 0.3.93 no publica CSS).
  *(Superado luego por T6: las libs se vendorizaron.)*
- **T2 — CSP:** meta `Content-Security-Policy`. `script-src 'self'` (protege la API key en
  localStorage) + `connect-src` limitado a `self`/`blob:`/`api.nan.builders`. Estilos/fuentes/
  imágenes permisivos para render fiel del EPUB; `worker-src`/`frame-src` con `blob:`.
- **T3 — Escapado centralizado:** nuevo [`js/ui/escape.js`](js/ui/escape.js) (`escapeHtml`
  escapa también comillas, válido en contenido y atributos). Borradas las 3 copias locales;
  `src` del cover escapado; corregido un hueco en `data-cfi` de panel.js.
- **T4 — Aviso de privacidad** en la config del agente (la key vive solo en el navegador; el
  libro se envía al proveedor). Icono `shield` nuevo.

### Performance / PWA
- **T6 — PWA offline real:** jszip, epub.js, pdf.js **y el worker de pdf.js** vendorizados a
  [`vendor/`](vendor/); HTML y `workerSrc` a local; los 4 al precache del SW. Sin dependencia
  de CDN. Habilita la CSP estricta de T2.
- **T7 — Service worker stale-while-revalidate:** sirve de caché y refresca en segundo plano
  (GET mismo origen); ya no hace falta bumpear `CACHE_NAME` para propagar cambios.

### Arquitectura — T8 (trocear app.js / panel.js)
Extracción de 6 módulos de bajo acoplamiento. **`app.js` 848→451 · `panel.js` 920→782.**
- [`js/progress.js`](js/progress.js) — progreso detallado + estimación de palabras (de app.js).
- [`js/highlights-ui.js`](js/highlights-ui.js) — selección + barra de acciones + lista de
  subrayados (de app.js).
- [`js/bookmarks-ui.js`](js/bookmarks-ui.js) — botón de marcar + lista de marcadores (de app.js).
- [`js/ai/render.js`](js/ai/render.js) — `renderWithCitations` (Markdown + chips de cita).
- [`js/ai/attenuation.js`](js/ai/attenuation.js) — relevancia/atenuación de capítulos.
- [`js/ai/panel-template.js`](js/ai/panel-template.js) — `TEMPLATE` (HTML) + `systemPrompt`.
- **Decisión arquitectónica:** el núcleo de `panel.js` se deja entero por cohesión (`convo`
  75×, `els` 65×); no se trocea con estado mutable compartido. Si hiciera falta: store con API
  explícita y solo con tests del panel IA. Ver [`BACKLOG.md`](BACKLOG.md).

### Buenas prácticas
- **T9 — Lint + formatter:** ESLint flat ([`eslint.config.mjs`](eslint.config.mjs)) + Prettier;
  scripts `lint`/`format`. `npm run lint` en 0 errores.
- **T10 — Metadatos de `package.json`** + `"private": true`.
- **B4 — Borrar un subrayado:** el botón ✕ refresca la lista y quita el resaltado pintado
  (`rendition.annotations.remove(cfi, 'highlight')`). Verificado E2E.

---

## 2026-06-29 — Rediseño visual (F1–F5) y mejoras del agente

### Rediseño (estética NotebookLM → Apple/SF Symbols)
- **F1 · Tokens y primitivas:** `themes.css` reescrito (paleta neutra + acento, oscuro menos
  saturado, sepia; escalas de radio/espaciado/sombra/tipografía). Tema por defecto = sistema
  (`prefers-color-scheme`) con override claro/oscuro/sepia.
- **F2 · Responsive / móvil:** breakpoints (≥1024 empuja, <1024 superpone, <768 sheets).
  Agente y onboarding como **bottom sheets**; índice como drawer; scrim; FAB; safe-areas
  (`env(...)`) + `100dvh`.
- **F3 · Restyle de componentes:** chat estilo NotebookLM, **chips de cita pill**, pestañas
  segmented control, header translúcido, botones pill, libreta con eyebrow, shimmer de estado.
- **F4 · PWA + lector inmersivo:** `manifest.json` completo + iconos 192/512/maskable/apple,
  theme-color dinámico, SW cachea módulos IA. Modo inmersivo (oculta header/footer; zonas
  táctiles izq/centro/der).
- **F5 · Estilo Apple + SF Symbols:** se eliminan TODOS los emojis. Sistema de iconos de línea
  SVG ([`js/ui/icons.js`](js/ui/icons.js), ~24 glifos, `currentColor`, hidratados vía
  `[data-icon]`). Paleta iOS (acento azul Apple), serif New York para el libro, selector de
  tema como muestras de color.

Verificado en cada fase: 18/19 E2E + screenshots desktop (1200px) y móvil (390×844), claro/oscuro.
Decisiones de diseño y tokens vivos: ver [`DESIGN.md`](DESIGN.md).

### Agente
- Render de **Markdown** en respuestas/notas ([`js/ai/markdown.js`](js/ai/markdown.js), seguro,
  sin deps) + botón **Copiar** + **auto-extracción** a la libreta (toggle ON) + **libreta
  editable** (añadir/editar/borrar) + **atenuación de capítulos** en el índice (E6.4).
- Serialización de todas las llamadas a nan (`llm.js`) — nan da "network error" con peticiones
  concurrentes a la misma key.

---

## 2026-06-28 — Feature de IA: Lectura Orientada a Objetivos (E0–E7)

Agente que lee el libro **completo** (contexto 1M, sin RAG) según el **objetivo** del usuario
y rellena una **libreta estructurada** por plantilla. Citas vía anclas→CFI. BYOK contra nan
(OpenAI-compatible, default DeepSeek V4 Flash). Persistencia en IndexedDB. Verificado E2E
contra la API real (19/19).

### E0 — Spikes / de-risk
- **E0.1 — Prompt caching en nan:** el caching de prefijo **funciona a nivel de inferencia**
  (repetición exacta 13s→0.9s) pero nan **no lo reporta** (`cached_tokens` 0) ni lo descuenta
  (tarifa plana). Latencia turno-a-turno con libro caliente: mediana ~5s (3–15s); frío ~13–26s.
  Decisión: seguir con contexto-completo + streaming obligatorio + estado "leyendo…".
- **E0.2 — Ancla→CFI:** `section.cfiFromElement(el)` → CFI navegable con `display(cfi)`,
  verificado de punta a punta. Mecanismo de citas de-risked.

### E1 — Proveedores
- **E1.1 — `LLMProvider` (nan):** [`js/ai/llm.js`](js/ai/llm.js): `fetch` + `Bearer`, streaming
  SSE (`chatStream`), tool-calling no-streaming (`chatTools`), errores 401/429/5xx + abort.
- **E1.2 — Config BYOK:** key + modelo en localStorage (no se loguea); modelos en `MODELS`.
  🟡 `baseURL` fijo (no editable en UI).

### E2 — Segmentación + anclas (reemplaza chunking/embeddings)
- **E2.1** recorrido estructural del spine ([`js/ai/segment.js`](js/ai/segment.js)).
- **E2.2** anclas `[[a<n>]]` por bloque + mapa ancla→CFI.
- **E2.3** cacheo del libro por hash SHA-256 en IndexedDB; no re-segmenta; `tokenEstimate`.
  🟡 Pendiente el aviso si supera el contexto → ver [`BACKLOG.md`](BACKLOG.md).

### E3 — Motor del agente
- **E3.1** system prompt orientado a objetivo + contrato de citas (prefijo cacheable).
- **E3.2** ensamblado de contexto por turno. 🟡 Sin presupuesto de tokens ni recorte de turnos
  → ver [`BACKLOG.md`](BACKLOG.md).
- **E3.4** tool `upsert_note` (valida campo contra plantilla, persiste, libreta en vivo) +
  auto-extracción tras cada respuesta.

### E4 — Persistencia (IndexedDB)
- **E4.1** [`js/ai/db.js`](js/ai/db.js): apertura versionada; stores `books`, `bookText`,
  `anchors`, `messages`, `sessions`/`convos`, `notes`, `ratings`; `hashBuffer`. Cacheo
  verificado (reabrir = "Listo (cacheado)").
- **E4.2** modelo de sesión/convo: reabrir reanuda objetivo + plantilla + notas + chat.

### E5 — Plantillas
- **E5.1** las 6 plantillas ([`js/ai/templates.js`](js/ai/templates.js) / [`templates.md`](templates.md)).
- **E5.2** roles por plantilla: 🟢 HQ&A al subrayar (genera Pregunta + Respuesta a la libreta).
  🟡 Falta "Pepito Grillo" → ver [`BACKLOG.md`](BACKLOG.md).

### E6 — UI
- **E6.1** onboarding (bloque→plantilla→objetivo). **E6.2** split-screen colapsable.
- **E6.3** panel chat (streaming + citas clicables) + libreta editable (CRUD persistente).
- **E6.4** atenuación de capítulos en el TOC (una llamada `rate_chapters`, perezosa, cacheada).

### E7 — Robustez / tests
- **E7.1** estados de error/vacío (key ausente/inválida, 401/429, segmentando). 🟡 Sin reintentos.
- **E7.3** tests E2E de la IA ([`tests/ai.spec.ts`](tests/ai.spec.ts), `@live` contra API real),
  separados del suite determinista. Tests "no JS errors" endurecidos (capturan `pageerror`).

### Decisiones cerradas
BYOK + selector de modelo (nan) · contexto-completo + anclas-CFI (sin RAG) · IndexedDB ·
2 bloques → 6 plantillas · EPUB primero · default DeepSeek V4 Flash.

---

## 2026-06-28 — Bugs del lector resueltos (ex ISSUES.md)

- **CRÍTICO — Layout a 2 columnas:** `#epub-container` medía el viewport completo mientras a
  `renderTo()` se le pasaba un `width` menor → el offset de página se colaba. Fix:
  `sizeContainer()` fija el contenedor al ancho del render (`columnWidth + 60`), `max-width:100%`,
  centrado; se quitó `display:flex` del contenedor; la inyección de tema ya no toca
  `max-width/margin/padding` del `body`. ([`js/epub-reader.js`](js/epub-reader.js) + `main.css`).
- **MEDIO — Themes en el iframe:** una sola estrategia de inyección
  (`injectThemeIntoContent()` en `rendition.hooks.content` + reaplicado vía `getContents()`);
  se eliminó `injectThemeIntoAllFrames()` y `themes.default/override`.
- **MEDIO — Botón de bookmark con estado obsoleto:** en `rendered` se refresca `currentCfi`
  con `rendition.currentLocation()` antes de notificar.
- **BAJO — PDF texto seleccionable:** text layer de pdf.js sobre el canvas
  (`page.getTextContent()` + `renderTextLayer`) en wrapper `.pdf-page` con `--scale-factor`;
  CSS `.textLayer` transparente. *(Highlights persistentes en PDF siguen pendientes → BACKLOG.)*
- **BAJO — Reabrir el mismo EPUB:** `fileInput.value = ''` tras cargar
  ([`js/app.js`](js/app.js)).
```
