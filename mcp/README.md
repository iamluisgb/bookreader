# BookReader MCP — leer tu biblioteca desde un agente externo

Un servidor **MCP local (stdio)** que lee los datos de BookReader y los pone a disposición de un
agente externo (Claude Desktop, Claude Code, cualquier cliente MCP). **Solo lectura**: aquí no se
crea ni se modifica nada.

No es una API pública ni expone tu biblioteca en la red: es un puente local en tu máquina, con tus
datos, bajo tu control. No toca una línea de la app.

Dos fuentes, la misma superficie de tools:

| | **F1 · backup** | **F2 · layout de sync** |
| --- | --- | --- |
| De dónde lee | El JSON de «Descargar backup (JSON)» | `library.json` (el catálogo), `manifest.json`, `settings.json`, `books/<id>.json` |
| Credenciales | Ninguna | Refresh token de Google (o una carpeta copiada) |
| Datos | Foto del momento | Vivos |
| `reading_stats` | **No existe** (el backup no lleva el registro de lectura) | Sí |
| `list_decks`, `get_deck`, `list_artifacts`, `get_artifact` | Sí, **si el backup es del formato actual** (lleva `ai.decks`/`ai.artifacts`); un backup viejo no las anuncia | Sí |
| Títulos | Solo si el libro pasó por el agente (`title: null` si no) | Del catálogo (`library.json`); sin él, del manifest |

F2 lista los libros desde `library.json` —el catálogo: es el que sabe **qué libros tienes** y cuáles están
borrados (`deleted`)—, no desde `manifest.json`, que es el índice de los ficheros de datos de lectura.
Sin `library.json` (layout viejo) cae al manifest.

Prueba F1 primero: responde si el caso de uso aporta algo antes de pagar el peaje de Drive.

El layout de F2 puede estar en Google Drive o en el **sync de BookReader** (MON4, cifrado de
extremo a extremo): misma lectura, mismas tools. Ver «La fuente del sync de BookReader», abajo.

---

## F1 · la limitación, primero

La fuente de backup es una **foto**, y eso tiene consecuencias que conviene saber antes de probarla:

1. **No hay estadísticas de lectura.** El registro vive en su propia IndexedDB
   (`app/js/reading-log.js`) y `buildBackup()` no lo incluye. Por eso `reading_stats` **no se
   anuncia** con esta fuente: una tool que siempre contesta «no hay datos» es peor que una tool que
   no existe, porque el modelo la llama.
2. **Los mazos y artefactos dependen del formato del backup.** Desde el arreglo de backup
   completo, `buildBackup()` exporta también `decks` y `artifacts`, así que un backup **nuevo** sí
   los trae y las cuatro tools se anuncian. Un backup **viejo** (exportado antes de ese cambio) no
   los lleva y el MCP no las anuncia — la capacidad se **detecta** en el fichero, no se declara
   (mismo criterio que `reading_stats`: una tool que siempre contesta «no hay datos» es peor que
   una tool que no existe).
3. **Puede no haber títulos.** El backup no lleva la biblioteca (está en IndexedDB), así que el
   título solo existe si el libro pasó por el agente. Si no, `list_books` devuelve `title: null` y
   el cliente usa el `id`.
4. **Lo que lees durante la sesión no aparece** hasta que vuelvas a exportar el backup.

Lo que sí trae: subrayados (con su nota al margen), marcadores, notas de libreta con su contexto de
conversación y los metadatos del agente.

## Lo que este MCP nunca lee ni devuelve

Está en código, no en una costumbre: [`src/redact.mjs`](src/redact.mjs).

| Clave | Por qué |
| --- | --- |
| `ai_key` | Es tu API key (BYOK): un secreto que no sale del dispositivo. |
| `drive_refresh_token` | Es el permiso permanente sobre tu Drive. |
| `device_id` | No es inocuo: es la mitad de la clave con la que cada equipo escribe sus días de lectura. Si se clona, dos equipos escriben la misma fila y uno deja de contar. |
| `license`, `sync_state`, `sync_schema_migrated` | Ninguna tool las necesita; se vetan por conservadoras. |

El backup ya las excluye al exportar, pero **el layout de sync SÍ lleva el `deviceId`**: cada
registro de `settings.reading_days` es `{ key: '<día>|<deviceId>', deviceId, … }`. Por eso la
fuente de Drive tira el campo *y* el `key` (que lo lleva dentro) antes de sumar nada, y el test
busca el identificador literal en la salida entera de cada tool.

`scrub()` borra lo vetado de cualquier estructura a cualquier profundidad y `findForbidden()` lo
comprueba: [`test/redaction.test.mjs`](test/redaction.test.mjs) planta secretos en un backup y en
un layout, y verifica que ninguna tool los devuelve.

---

## Probarlo en 3 comandos

```bash
cd mcp && npm install
node cli.mjs --backup ~/Descargas/bookreader-backup-2026-09-23.json list_books
node server.mjs --backup ~/Descargas/bookreader-backup-2026-09-23.json   # servidor MCP por stdio
```

El backup se saca de la app: **Ajustes (⚙) → Datos → «Descargar backup (JSON)»**. El servidor
escribe sus diagnósticos por **stderr** (stdout es el canal del protocolo y ahí no se toca nada).

Con la fuente viva, si ya tienes una carpeta copiada del layout:

```bash
node cli.mjs --dir ~/bookreader-layout tools                       # qué tools anuncia esta fuente
node cli.mjs --dir ~/bookreader-layout reading_stats '{"range":"7d"}'
```

## Las tools

| Tool | Argumentos | Qué devuelve |
| --- | --- | --- |
| `list_books` | — | Libros con contadores (subrayados, marcadores, notas, conversaciones), última actividad y última posición. Con el sync de BookReader, también autor, estado, estanterías, formato, tamaño y `fileInSync`. ~1,3 s y ~40 KB con 90 libros: para estudiar no hace falta (ver `next_cards`). |
| `get_highlights` | `bookId` o `book`, `limit?`, `offset?` | Subrayados del libro con texto, nota, capítulo/página, color y CFI. |
| `get_notes` | `bookId` o `book`, `limit?`, `offset?` | Notas de libreta con `fieldKey`, etiqueta, objetivo y conversación de origen. |
| `search_highlights` | `query`, `bookId?`/`book?`, `limit?` | Busca en el texto de los subrayados y en sus notas, sin distinguir mayúsculas ni acentos. Todos los términos deben aparecer (AND). |
| `reading_stats` | `range?`, `bookId?`/`book?`, `groupBy?` | **Solo F2.** Minutos, palabras y unidades de lectura real, con desglose por día/semana/mes y por libro. |
| `list_decks` | `bookId?`/`book?`, `tzOffset?`, `includeEmpty?` | **Solo F2.** Mazos de flashcards con contadores de repaso: tarjetas, vencidas hoy, nuevas y suspendidas, y el total `due` de todo lo listado. Sin el texto de las tarjetas. Sin libro solo salen los libros que tienen mazos (`includeEmpty: true` para todos); con `tzOffset`, «hoy» es el del lector. |
| `get_deck` | `bookId` o `book`, `deckUid?` (o `deckId?`/`scope?`), `limit?`, `dueOnly?`, `tzOffset?` | **Solo F2.** Las tarjetas de un mazo: frente, dorso, capítulo, suspensión y estado SRS (`due` en días desde epoch y `dueDate` como fecha, `reps`, `stability`, `difficulty`). Con `dueOnly: true`, solo las que tocan hoy para el lector (su `tzOffset`): vencidas primero, la más atrasada antes, y después las nuevas, con un bloque `study` (`today`, `due`, `new`); las opciones de las `mcq` y los ejercicios del mazo (`exercises`: matrices con su «la última vez»). Mejor por `deckUid`: el `deckId` numérico cambia de un dispositivo a otro. |
| `next_cards` | `bookId?`/`book?`, `deckUid?`, `n?` (10; tope 50), `tzOffset?`, `cursor?`, `includeNew?` | **Solo F2.** La siguiente tanda para estudiar: las N tarjetas que tocan hoy, vencidas primero (la más atrasada antes) y luego nuevas (sin suspendidas), de un mazo, un libro o toda la biblioteca. Por tarjeta, lo justo para preguntar y apuntar la nota: `uid`, `deckUid`, `bookId`, `kind` (`due`·`new`), `type`, `front`, `back`, `options` (mcq: `text`, `correct`) y `src`; los nombres van una vez en `books` y `decks`. `nextCursor` pide la tanda siguiente (null = no quedan): lo puntuado con `review_cards` sale solo y lo saltado no se repite en la pasada. |
| `get_attempts` | `bookId` o `book`, `deckUid?`, `mode?`, `days?`, `limit?` | **Solo F2.** Intentos de repaso y de ejercicios de un libro (P42) con un resumen: acierto total y **a la primera** por modo (`reveal`, `written`, `spoken`, `choice`, `widget`), celdas de matriz acertadas y matrices generadas frente a hechas. Lo escrito por el lector, solo con permiso de texto. |
| `list_artifacts` | `bookId?`/`book?`, `kind?` | **Solo F2.** Qué salió del Studio (summary, mindmap, infographic, figures), con una `preview` de como mucho 200 caracteres: nunca el contenido entero. |
| `get_artifact` | `bookId` o `book`, `key` | **Solo F2.** El `result` completo de un artefacto, serializado, con tope de 20000 caracteres (`truncated: true` y `totalChars` si se recorta). |

`book` es el título o parte de él, sin tildes ni mayúsculas; si casa con varios libros, la tool lo dice con los candidatos. Un argumento que la tool no conoce es un error que lista los que sí acepta: antes se ignoraba y el filtro no se aplicaba.

**Con el sync de BookReader**, según los permisos del token (Ajustes → Datos → Agentes):

| Tool | Permiso | Qué hace |
| --- | --- | --- |
| `get_toc` | texto | Capítulos de un libro con su tamaño en palabras. |
| `read_chapter` | texto | Un capítulo por páginas (~6000 palabras; `offset`/`nextOffset`), con las anclas `[[aN]]` de la app. |
| `search_book` | texto | Los pasajes que mejor responden a una búsqueda (BM25), con ancla y capítulo. |
| `get_passage` | texto | El pasaje de un ancla `aN` (el `src` de una tarjeta) con sus vecinos del mismo capítulo, ~300 palabras (`words` de 50 a 1500): para explicar un fallo sin leer el capítulo entero. |
| `search_library` | texto | Busca en TODOS los libros a la vez (índice que construye la app, IA10): los libros que mejor tratan el tema con sus pasajes, varias formulaciones (`queries`), filtro por estantería y `notSearched`. |
| `add_cards` | escritura | Tarjetas nuevas (basic, cloze o mcq) en un mazo, validadas como en la app; la cita de una mcq y el `src` se comprueban contra el texto del capítulo. |
| `update_cards` | escritura | Cambia anverso, reverso, tipo, capítulo, pasaje (`src`) o suspensión. **El repaso se conserva.** |
| `delete_cards` | escritura | Borra tarjetas (tombstone: el borrado llega a todos los dispositivos). |
| `create_deck` | escritura | Un mazo nuevo para un libro o capítulo, con sus primeras tarjetas si se quiere. |
| `add_exercise` | escritura | Una matriz para rellenar (P43) en un mazo, validada como en la app; las citas de cada celda se comprueban contra el texto del capítulo. |
| `delete_exercise` | escritura | Borra una matriz de un mazo (tombstone); las tarjetas que salieron de ella se quedan. |
| `review_cards` | escritura | Apunta repasos que hizo el lector fuera de la app (nota again/hard/good/easy) como el modo Estudiar: FSRS con sus parámetros, `srsAt` y registro de intentos. Idempotente con `reviewId`; `tzOffset` decide qué día es «hoy». La racha no se toca. Por repaso, opcionales `mode` (`reveal` por defecto, `spoken` si respondió en alto a un agente, `written` si lo escribió) y, con los dos últimos, `answer` (lo que dijo), `verdict` (good · partial · wrong) y `comment` (el juicio en una frase). |
| `add_highlights` | escritura | Subraya pasajes a partir del `text` literal; el lector lo busca al abrir el libro y lo coloca, o lo deja «sin colocar» con el motivo (no está / aparece en varios sitios). **PDF:** con `page` (se busca ahí, ±2 y, si no, en todo el libro) y `rects` opcionales. **EPUB:** sin `page`; el lector le pone el CFI que habría dado seleccionarlo; `chapter` opcional. `color` y `note` opcionales. Rechaza duplicados y libros que no existen. |
| `delete_highlights` | escritura | Borra subrayados por su `uid` (de `get_highlights`), con su nota al margen; deja tombstone para que el borrado llegue a todos los dispositivos. Todo o nada: un uid que no existe no borra ninguno. Para quitar duplicados. |
| `copy_annotations` | escritura | Pasa subrayados y notas de libreta de un libro a otra versión suya, PDF o EPUB (otro fichero es otro `bookId`): subrayados como anclas de texto que coloca el lector; notas con su conversación y las citas `[[aN]]` re-ancladas al pasaje del libro nuevo con el mismo texto (las que no casan se quitan y se cuentan). Si falta el texto de un libro en el sync, las notas con citas esperan en vez de copiarse con anclas viejas. Idempotente. |
| `create_mindmap` | escritura | Un mapa mental en el Studio (2–8 ramas, hasta 6 conceptos cada una). |
| `create_infographic` | escritura | Una infografía con la plantilla de la app (tesis, ideas, paneles, cita). |
| `create_summary` | escritura | Un resumen por capítulos, con viñetas que citan el pasaje. |
| `delete_artifact` | escritura | Borra un mapa, infografía o resumen (tombstone). |
| `list_shelves` | — | Estanterías (anidadas con «/», inteligentes con su regla), cuántos libros tiene cada una y cuáles (`bookIds`, con la regla de las inteligentes ya aplicada), su marca en la app (`icon`, `hue`) y para qué es (`goal`). `list_books` trae autor, estado y `shelfIds`. |
| `move_books` | biblioteca | Mete y saca libros de estanterías, en lote (por id o por título). |
| `update_books` | biblioteca | Título, autor y estado (unread/reading/finished) de libros, en lote. |
| `create_shelf` | biblioteca | Estantería normal (con libros, si se quiere), anidada o inteligente (`rule`). |
| `update_shelf` | biblioteca | Renombrar (también moverla en el árbol), cambiar su regla o su marca: `icon` (de una lista cerrada; `null` = la inicial), `hue` (uno de ocho tonos; `null` = el que sale del nombre) y `goal` (una línea, ≤140). El id no cambia. |
| `reorder_shelves` | biblioteca | El orden de las estanterías de un nivel. |
| `delete_shelf` | biblioteca | Borra una estantería: los libros salen de ella y las reglas que la citan se limpian. |
| `create_book_upload` | subir | Paso 1 de subir un EPUB o PDF: con nombre, tamaño y SHA-256, devuelve una URL de un solo uso para el PUT (o `exists` si ya está). |
| `get_book_upload` | subir | Cómo quedó una subida: `pending`, `done`, `failed` (con el motivo) o `expired`. |
| `delete_books` | borrar | Borra libros (por id o título, hasta 50) como «Borrar» en la app. Subrayados, notas y mazos se conservan. |

Organizar la biblioteca pide su propio permiso («Organizar mi biblioteca»). Cada libro tocado
lleva el sello de su grupo (`shelvesAt`, `statusAt`, `metaAt`), así que un pase de página en otro
dispositivo que aún no bajó el cambio no lo revierte. Cada cambio guarda su deshacer: los valores
anteriores de lo que tocó, cifrados con la clave del sync. En la app, Ajustes → Datos → Agentes
lista los cambios recientes con «Deshacer», que solo revierte lo que hizo el agente.

Subir libros pide su propio permiso («Subir libros»). Los bytes no pasan por el modelo ni por
JSON-RPC: `create_book_upload` devuelve una URL de un solo uso (15 minutos, ese tamaño, ese hash)
y el agente sube el fichero con un PUT (`curl -sS -T libro.epub "<url>"`). El Worker comprueba
tamaño, formato (cabecera de zip o `%PDF-`), DRM (Adobe, Apple, LCP) y SHA-256, lo cifra trozo a
trozo con la clave del sync, lo guarda en `files/<sha>.<ext>` como la app y lo da de alta en
`library.json`. El bookId es el hash, así que el mismo libro no se duplica; si el fichero ya
estaba en el sync, vuelve a la biblioteca sin subir nada. La cuota se comprueba antes de dar la
URL. En la URL va un secreto: D1 guarda su hash y, cifrados con él, la clave y lo declarado (sin
títulos ni hashes en claro). Va a R2 por partes según se cifra, así que en memoria no hay más de
unos 12 MB. Máximo `MCP_UPLOAD_MAX_BYTES` (95 MB): Cloudflare corta las peticiones de más de
100 MB en los planes Free y Pro; lo que pase de ahí se sube desde la app. El alta se deshace desde la app como los cambios de biblioteca. La portada la saca la
app la primera vez que abre el libro. Código en `src/upload-tools.mjs` y
`workers/sync/src/upload.js`.

Borrar libros pide su propio permiso («Borrar libros»), desmarcado al crear el token. Hace lo
mismo que «Borrar» en la app: deja la ficha de `library.json` como tombstone. Cada dispositivo,
al bajarlo, suelta su copia, y el primero borra el fichero del sync. `books/<id>.json`
(subrayados, notas, mazos) no se toca: el bookId es el hash del fichero, así que si se vuelve a
subir el mismo libro, vuelve todo. El deshacer guarda la ficha entera y la app la repone. El
fichero solo vuelve si sigue en el sync: si un dispositivo ya sincronizó y lo borró, el libro
vuelve a la biblioteca sin fichero y hay que subirlo otra vez.

El texto para agentes de esos libros y su almacén de pasajes salen del servidor en la misma petición, sin
esperar a que se abra una app: el Worker calcula sus rutas con la clave del token y los borra solo si
`library.json` no ha cambiado desde que comprobó que el libro está borrado (`mcp.js` · `removeWhile`).
`textRemoved: false` en la respuesta es que no pudo, y lo hará la app. Quitar el libro del índice de la
biblioteca (títulos de capítulo y postings) le toca siempre a la app, porque obliga a rehacerlo entero; hasta
entonces `search_library` lo ignora. «Deshacer» vuelve a subir el texto desde la app si queda un agente con
permiso para leerlo.

Los artefactos se CREAN siempre (el Studio guarda el historial de cada tipo): mejorar un mapa
es crear otro y borrar el viejo si sobra. Pasan por los mismos techos que los que genera la app
(`app/js/ai/artifact-schema.js`, compartido), y sus citas (`src`) solo se guardan si existen en
el texto del libro; las demás se quitan y se cuentan (`citationsDropped`).

Todas las de escritura aceptan `dry_run: true` (el antes y el después, sin escribir). Escriben
como un dispositivo más: leen el fichero del libro con su etag, lo cambian, lo cifran y lo
guardan solo si nadie escribió entre medias (si alguien lo hizo, se relee y se reaplica); la
versión anterior queda en el historial de la app. Cada tarjeta tocada lleva `editedBy`
(«agent:<nombre del token>»). Texto y repaso se funden por separado en los dispositivos
(`textAt`/`srsAt`, app/js/ai/db.js · mergeCardPair): reescribir una tarjeta mientras el móvil la
repasa sin conexión no pierde ninguna de las dos cosas.

El texto de los libros lo sube la app solo si algún agente tiene ese permiso. Al retirar el último, o
cuando caduca, el texto y el índice salen del servidor; al crear otro, vuelven a subirse. Formato en
`app/js/sync/book-text-build.js`: pensado para que ninguna tool lea el libro entero (el Worker
tiene muy poco tiempo de CPU por petición).

Los resultados van como JSON **compacto** (sin sangrado: en voz cada KB cuenta) en el contenido de la tool. Los errores esperables (libro
o mazo desconocido, argumento que falta, rango que no existe) se devuelven como resultado con
`isError` y un mensaje que el modelo puede leer y corregir: la sesión no se cae.

Mazos y artefactos **exigen la fuente viva** (`--dir` o Drive): los lleva cada `books/<id>.json`
del layout de sync, y el backup de la app no los exporta. Con `--backup` esas cuatro tools ni
siquiera se anuncian — mismo criterio que `reading_stats`.

### `reading_stats`, en detalle

- **Qué cuenta**: la app no mide «tiempo con el libro abierto», mide **palabras a ritmo plausible**
  (`app/js/reading-log.js`). Los saltos, el café y el barrido rápido no suman.
- **Ventanas**: `today`, `7d`, `30d`, `90d`, `365d`, `all` (por defecto `7d`).
- **Agrupación**: `day`, `week` (semana ISO), `month`. Escope opcional por `bookId`.
- **Suma entre dispositivos**: el registro son filas por día y dispositivo, y leerlas es sumar (el
  martes leído en el PC y en la tableta son dos filas). **No hay desglose por dispositivo** a
  propósito: sería publicar el `deviceId`.
- `daysRead` cuenta días distintos con actividad en la ventana, no días naturales.

## Registrarlo

### Claude Desktop

En `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/`; Windows:
`%APPDATA%\Claude\`; Linux: `~/.config/Claude/`):

```json
{
  "mcpServers": {
    "bookreader": {
      "command": "node",
      "args": ["/ruta/absoluta/bookreader/mcp/server.mjs", "--backup", "/ruta/absoluta/backup.json"]
    }
  }
}
```

Reinicia Claude Desktop. Si la ruta del backup cambia, mejor exporta `BOOKREADER_MCP_BACKUP` y deja
el `args` sin ella. Para la fuente viva, cambia los argumentos por
`["--dir", "/ruta/al/layout"]` (o `["--refresh-token-file", "/ruta/refresh-token"]`).

### Claude Code

```bash
claude mcp add bookreader -- node /ruta/absoluta/bookreader/mcp/server.mjs --backup /ruta/absoluta/backup.json
claude mcp add --scope user bookreader -- node ...   # para todos tus proyectos
```

O un `.mcp.json` en la raíz del proyecto, con la misma forma que el de Claude Desktop.

### pi

**Esta versión de pi (0.87.1) no trae cliente MCP**: no hay `mcpServers` en su configuración, así
que no hay dónde registrarlo. La vía que sí funciona hoy es el CLI, que un agente con shell puede
ejecutar:

```bash
node mcp/cli.mjs --backup /ruta/backup.json list_books
node mcp/cli.mjs --backup /ruta/backup.json search_highlights '{"query":"consenso"}'
node mcp/cli.mjs --dir /ruta/layout reading_stats '{"range":"30d","groupBy":"week"}'
```

Si tu pi incorpora cliente MCP, este servidor se registra como cualquier otro de stdio (el
`command`/`args` de arriba).

## La fuente de Drive (F2)

### Qué se puede probar hoy, sin credenciales

Tres proveedores detrás de la misma interfaz (`{ read(path) }`):

| Proveedor | Cuándo se usa | Qué demuestra |
| --- | --- | --- |
| `google-drive` | `--source drive` con refresh token | El camino de verdad: `appDataFolder`, misma API REST que la app, versiones como etags, reintento único tras un 401. |
| `fs` | `--dir <carpeta>` | El layout completo (manifest + settings + libros) leído de disco, sin red. |
| `memory` | Solo tests | La misma fuente sin tocar el disco. |

El de disco es la vía para probar F2 **ahora**: copia la carpeta `bookreader/` de tu
`appDataFolder` (o exporta el layout con las DevTools) y apunta el MCP ahí:

```bash
node mcp/server.mjs --dir ~/bookreader-layout
```

### Lo que falta para probarlo contra Drive de verdad

1. **Un refresh token.** Se obtiene conectando el sync en la app (Ajustes → Datos → Google Drive) y
   copiando `bookreader_drive_refresh_token` de su localStorage (DevTools → Application), o
   dejando la app conectada y exportándolo a un fichero con permisos solo para ti:
   `--refresh-token-file ~/.bookreader/refresh-token` (chmod 600).
2. **OAuth interactivo desde el MCP: no está, a propósito.** El flujo que abriría el navegador
   necesita un `redirect_uri` registrado en el cliente OAuth de Google. El de la app es
   `auth/callback.html` de su propio origen, así que un redirect a `http://localhost:<puerto>` daría
   `redirect_uri_mismatch`. Implementarlo «de mentira» habría sido peor que no tenerlo: para
   hacerlo de verdad hay que registrar un redirect propio (otro cliente OAuth) o añadir el canje en
   el Worker `workers/auth`. **No se ha ejecutado ni una llamada real contra la API de Drive**: el
   doble de `fetch` de los tests reproduce la forma de la API, no su comportamiento exacto.
3. **Nada de esto escribe.** F3 (crear nota, crear tarjeta) queda fuera de P28: el merge del sync
   fusiona por unión y exige `uid`, y un registro sin él deja el digest distinto en los dos
   dispositivos → push en bucle. Si algún día se hace, el MCP reutiliza las funciones de creación
   de la app, no compone JSON a mano.

### El token, en claro

El refresh token se manda al **mismo Worker de Cloudflare que usa la app**
(`bookreader-auth.luisgonzalezb93.workers.dev`, ver `app/js/sync/drive-auth.js`), que es quien
custodia el `client_secret` y devuelve un access token. No hay un segundo servidor de confianza ni
un segundo cliente OAuth: es el camino que ya existe. El token no se escribe en ningún log.

## El MCP remoto (sin instalar nada)

Con el sync de BookReader, el MCP también se sirve desde el Worker del sync:
`https://bookreader-sync.luisgonzalezb93.workers.dev/mcp` (MCP por HTTP). Mismas tools.

1. En la app: Ajustes → Datos → **Agentes (MCP)** → **Conectar un agente**. Le das un nombre y
   te enseña un token `br-mcp-…` **una sola vez**, con el comando de Claude Code ya hecho:

   ```bash
   claude mcp add --transport http bookreader https://bookreader-sync.luisgonzalezb93.workers.dev/mcp \
     --header "Authorization: Bearer br-mcp-…"
   ```

2. Para agentes sin cliente MCP (pi, en Hermes), la terminal:

   ```bash
   export BOOKREADER_MCP_TOKEN=br-mcp-…      # o --token-file <fichero de modo 600>
   node mcp/cli.mjs --remote tools
   node mcp/cli.mjs --remote search_highlights '{"query":"consenso"}'
   ```

**Qué ve el servidor.** Para responder, el Worker necesita la clave del sync: la app se la manda
al crear el token y él la guarda cifrada con una clave que se deriva del propio token (del token
solo guarda el hash). Sin el token no se puede descifrar; con él, el Worker descifra lo que pide
el agente mientras dura cada consulta. Es menos privado que el MCP local de abajo, a cambio de no
instalar nada. Cada token se revoca en la app al momento; caduca a los 90 días; «Empezar de cero»
los anula todos. La licencia se revalida cada día.

### OAuth: ChatGPT, claude.ai y otros clientes con navegador

ChatGPT y los conectores de claude.ai no aceptan un token pegado en una cabecera: piden OAuth. El
Worker es a la vez servidor de recursos y de autorización (`workers/sync/src/oauth.js`), y **el token
en cabecera sigue funcionando igual**: Claude Code, Hermes y `mcp/cli.mjs` no cambian nada. Decisión y
alternativas: [ADR-065](../DECISIONS.md).

**El flujo, visto desde el cliente**

1. `POST /mcp` sin token → `401` con
   `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/mcp"`.
2. Metadatos del recurso (RFC 9728) → `resource: …/mcp` y el servidor de autorización (el mismo
   origen). Metadatos del servidor (RFC 8414) en `/.well-known/oauth-authorization-server` (también
   `/.well-known/openid-configuration`).
3. El cliente se identifica con **CIMD** (su `client_id` es una URL https con su documento de
   metadatos; el Worker lo baja con 5 s y 10 KB de tope y exige que el `client_id` del documento
   sea esa URL) o se registra con **DCR** (`POST /register`, RFC 7591). Solo clientes públicos
   (`token_endpoint_auth_method: none`) y `redirect_uri` https o de `localhost`.
4. `GET /authorize` con PKCE **S256** (obligatorio), `state`, `scope` y `resource` (RFC 8707: tiene
   que ser `…/mcp`). El Worker guarda la petición y manda al navegador a
   `https://bookreader.raiatech.com/app/#mcp-connect=<id>`.
5. **El consentimiento lo da el usuario en su app**, con su sesión del sync: la app enseña qué
   cliente pide acceso, a qué dominio volverá y qué podrá hacer (las casillas solo ofrecen lo que el
   usuario ya tiene; ver abajo). **Permitir** manda al Worker la clave del sync y la licencia, como
   al crear un token a mano; **Rechazar** vuelve con `error=access_denied`. Ese dispositivo tiene que
   tener activo el sync de BookReader (hoy, con `?sync-preview=1`); si no, la app lo dice y no sigue.
6. Vuelta al `redirect_uri` con `code`, `state` e **`iss`** (RFC 9207). El código es de un solo uso
   y caduca a los 5 minutos.
7. `POST /token` (`grant_type=authorization_code`, `code_verifier`, `client_id`, `redirect_uri`,
   `resource` si lo mandó al autorizar) → `{access_token, token_type: "Bearer", expires_in, scope}`.
   No hay refresh token: al caducar, el cliente repite el flujo.

| Endpoint | Para qué |
| --- | --- |
| `/.well-known/oauth-protected-resource/mcp` | Metadatos del recurso (RFC 9728) |
| `/.well-known/oauth-authorization-server` | Metadatos del servidor (RFC 8414): S256, `authorization_response_iss_parameter_supported`, `client_id_metadata_document_supported`, `scopes_supported` |
| `/register` | Registro dinámico (RFC 7591) |
| `/authorize` | Inicio del flujo; redirige a la app |
| `/token` | Código → token |
| `/revoke` | Revocación (RFC 7009; siempre `200`) |
| `/v1/oauth/requests/<id>` | Solo la app (sesión del sync): `GET` la petición, `POST` aprobar o rechazar |

**Permisos.** `read` siempre; `write`, `text`, `library`, `upload` y `delete` solo si el usuario los
marca. **Un token OAuth nunca puede más que los tokens del usuario**: el tope es la unión de los
permisos de sus tokens creados a mano que sigan vivos, y el Worker lo vuelve a comprobar al aprobar
(`403 scope_exceeds`). Sin ningún token creado a mano, OAuth solo puede leer. Para dar a ChatGPT
permiso de escritura o de texto, primero tiene que existir un token con ese permiso.

Si el cliente no manda `scope` (claude.ai por CIMD no lo manda), el consentimiento **propone todo
el tope** y el usuario desmarca lo que no quiera; un `scope` con nombres que no son de aquí (`openid`)
cuenta como no mandado.

**«Cliente OAuth desconocido».** `/authorize` responde `400` en texto (no redirige: no se sabe
adónde) con el `client_id`, el motivo y cómo recuperarse. Motivos: el `client_id` de registro
dinámico no está en este servidor (se perdió o es de otro), o el documento CIMD no baja, redirige,
pasa de 10 KB, no es JSON, su `client_id` no es su URL o no trae `redirect_uris` válidas. Arreglo
para el usuario: quitar el conector en el cliente y volver a añadirlo (se registra de nuevo); si no,
token personal en cabecera. Hasta el 11-dic-2026 **todo CIMD fallaba en producción** así: el Worker
pedía el documento con `redirect: 'error'`, que en Workers lanza una excepción («won't be
implemented»); ahora va con `redirect: 'manual'` y un 3xx se rechaza. El Worker anota solo
el motivo (`op: oauth.autorizar`, `motivo: cimd_redirige`, `cliente_no_registrado`…), no el
`client_id`: ver `workers/sync/src/registro.js`.

**Caducidad y revocación.** El token OAuth caduca a los **90 días**. Sale en Ajustes → Datos →
Agentes con el nombre del cliente y se revoca ahí al momento, como los demás; el cliente también
puede revocarlo por `/revoke`. «Empezar de cero» los anula todos. La petición de consentimiento
caduca a los 15 minutos y las que nadie respondió se borran solas (cron diario).


Para quien sincroniza con BookReader en vez de con Drive (MON4). El servidor del sync no ve nada en
claro, así que el MCP hace lo mismo que un dispositivo emparejado: pide un token con tu **licencia**
y descifra en local con la **clave** del sync. Las dos van en el enlace de emparejamiento.

1. En la app: Ajustes → Datos → **Enlace para otro dispositivo** (se copia al portapapeles).
2. Guárdalo en un fichero que solo puedas leer tú. El MCP **se niega a arrancar** si el fichero lo
   pueden leer otros usuarios de la máquina:

   ```bash
   mkdir -p ~/.config/bookreader && umask 077
   read -rs -p 'Enlace: ' L && printf %s "$L" > ~/.config/bookreader/sync-pair; unset L; echo
   ```

3. Regístralo:

   ```bash
   claude mcp add --scope user bookreader -- node /ruta/absoluta/bookreader/mcp/server.mjs \
     --pair-file ~/.config/bookreader/sync-pair
   ```

**El texto de los libros necesita además un agente con permiso de texto** (Ajustes → Datos → Agentes
(MCP)), aunque no lo uses: este MCP local entra con la clave del sync y el servidor no lo cuenta como
agente. Sin ninguno, la app quita los textos del servidor y `get_toc`, `read_chapter`, `get_passage`,
`search_book` y `search_library` contestan que falta ese permiso. Libros, subrayados, notas y mazos se leen igual.

Ese fichero da acceso de lectura a **todo** tu sync: trátalo como una contraseña. Si se filtra, en la
app → **Empezar de cero** cambia la clave (y el enlace viejo deja de servir).

El cifrado no se replica: el MCP importa `app/js/sync/sync-crypto.js`, el mismo módulo que usa la
app. Habla solo con el Worker del sync (`bookreader-sync.luisgonzalezb93.workers.dev`), sin
cabecera `Origin`: el Worker la exige a los navegadores, no a los programas del usuario.

## Opciones

```
--backup <fichero.json>    fuente F1: el backup de la app
--dir <carpeta>            fuente F2 con proveedor local: carpeta con el layout de sync
--source <backup-file|drive|bookreader>
--base <prefijo>           prefijo del layout en el proveedor (por defecto `bookreader/`)
--cache-ms <n>             TTL de la caché del proveedor (por defecto 15000; 0 la desactiva)
--access-token <token>     access token de Google para una prueba de una hora
--refresh-token-file <p>   fichero con el refresh token de la app
--pair-file <p>            fuente bookreader: fichero (modo 600) con el enlace de emparejamiento
--help, --version
```

Entorno: `BOOKREADER_MCP_BACKUP`, `BOOKREADER_MCP_DIR`, `BOOKREADER_MCP_BASE`,
`BOOKREADER_MCP_CACHE_MS`, `BOOKREADER_DRIVE_REFRESH_TOKEN`, `BOOKREADER_DRIVE_REFRESH_TOKEN_FILE`,
`BOOKREADER_DRIVE_ACCESS_TOKEN`, `BOOKREADER_APP_ORIGIN`, `BOOKREADER_SYNC_PAIR_FILE`.

`BOOKREADER_APP_ORIGIN` es el `Origin` con el que el MCP llama al Worker de auth. **El Worker lo
exige** (mira su `ALLOWED_ORIGINS`), y un navegador lo pone solo pero Node no: sin él responde
`403 Forbidden` antes de llegar a Google. Por defecto es `https://bookreader.raiatech.com`; para
desarrollo en local, `BOOKREADER_APP_ORIGIN=http://localhost:8000`.

## Tests

```bash
cd mcp && npm test      # o, desde la raíz del repo: npm run test:mcp
```

`node --test`, sin navegador y sin red: 106 tests. La fuente del sync de BookReader se prueba
contra el Worker de verdad (`workers/sync/src`, sobre el arnés de sus tests) con datos cifrados como
los cifra la app, y tiene que devolver lo mismo que el layout en claro. Fixtures con la forma real de la app (backup y
layout), un cliente MCP de verdad hablando con el servidor como proceso hijo, un doble de la API de
Drive, un test de paridad entre las dos fuentes y las comprobaciones de que los secretos y el
`deviceId` no salen.

## Privacidad

- Los datos se leen del fichero o del Drive **del usuario**, en la máquina del usuario; no se
  copian a ningún sitio.
- En F1 el servidor no habla con la red: stdio y el fichero, nada más. En F2 solo habla con la API
  de Drive (para leer tus datos) y con el Worker del token (para renovar el permiso). Con el sync
  de BookReader, solo con su Worker, y lo que baja se descifra en tu máquina.
- Todo lo que devuelven las tools pasa por `src/redact.mjs` (ver la tabla de arriba).


## Por título

`get_highlights` y `get_notes` aceptan `book` (título o parte, sin tildes ni mayúsculas) en vez de
`bookId`: `node mcp/cli.mjs --backup backup.json get_highlights '{"book":"pepita jimenez"}'`. Si casa
con varios libros, el error trae los candidatos con su id.

## Skills y prompts (solo el MCP remoto)

El MCP del sync sirve guías de uso además de tools. Hoy, una: **`estudio-por-voz`** (el agente
pregunta las tarjetas que tocan, juzga lo que el lector responde en alto, explica los fallos con
`get_passage` y apunta la nota con `review_cards` `mode: spoken`). Se sirve de tres formas, para
que la encuentre cualquier cliente:

- **Skill** (extensión `io.modelcontextprotocol/skills`, revisión 2026-07-28): capacidad
  declarada en `server/discover` y en `initialize`; `skills/list` y `skills/get` dan el
  manifiesto (`digest` sha256 y `size` de los bytes servidos) y el fichero se lee con
  `resources/read` en `skill://bookreader/estudio-por-voz/SKILL.md`.
- **Prompt MCP**: `prompts/list` / `prompts/get` (`estudio-por-voz`, argumento opcional `libro`).
- **Recurso**: el mismo SKILL.md sale en `resources/list` para los clientes que no conocen la extensión.

Las `instructions` del servidor lo mencionan. El servidor atiende las dos épocas del protocolo:
`initialize` (hasta 2025-11-25, sin cambios para Claude Code, Hermes o claude.ai) y peticiones con
la versión en `_meta` (2026-07-28: `resultType` en todo, `ttlMs`/`cacheScope` en lo cacheable,
`-32022` con una versión que no conoce). La guía vive en `mcp/src/skills.mjs`.

**Qué clientes la cargan hoy** (comprobado el 11-dic-2026):

| Cliente | ¿Carga la skill? | Cómo se ve |
| --- | --- | --- |
| Claude Code en la terminal (v2.1.331+, planes Pro/Max/Ultra, beta activa por defecto) | Sí. El log de `claude --debug` dice «Found 1 skill via skills/list» y «Loaded MCP skill 'estudio-por-voz'» | **Dos veces** en el menú `/`: `/bookreader:estudio-por-voz` (la skill) y `estudio-por-voz (MCP)` (el prompt). Son el mismo texto |
| Claude Code no interactivo (`claude -p`), Agent SDK, Orca | No piden `skills/list` | Solo el prompt MCP, si el cliente enseña prompts |
| SDK oficiales de MCP (TS 1.30, Python 1.30) | Negocian 2025-11-25: ven el prompt y el recurso, no la extensión | — |
| ChatGPT, claude.ai | Usan las tools; la guía les llega por las `instructions` y, si la piden, como recurso o prompt | — |

## Estudio por voz: ejemplos

El caso: el lector repasa en alto con un agente de voz (ChatGPT «Live», Claude), sin abrir la app.
El agente pide lo que toca, pregunta, juzga lo que oye, explica los fallos con el libro y apunta la
nota. Lo que se apunta es un repaso de verdad: FSRS, `srsAt` y un intento con `mode: "spoken"` que
Análisis cuenta como practicado (pero no en la calibración, que es solo de lo escrito).

**1. Qué toca hoy**: `next_cards` con el huso del lector (`tzOffset` como `Date#getTimezoneOffset`:
−60 en invierno en España, −120 en verano). Sin filtro recorre toda la biblioteca; con `bookId`/`book`
o `deckUid`, ese libro o ese mazo. No hace falta llamar antes a `list_books` ni a `list_decks`.

```json
{ "name": "next_cards", "arguments": { "tzOffset": -60, "n": 10 } }
```

```json
{ "today": 20798, "todayDate": "2026-12-11", "tzOffset": -60, "due": 19, "new": 23, "remaining": 32,
  "returned": 10, "nextCursor": "WzAsMjA3OTUs…",
  "books": { "0ce7…": "Designing Data-Intensive Applications" },
  "decks": { "56b5…": { "name": "Cap. 9", "bookId": "0ce7…" } },
  "cards": [ { "uid": "c-…", "deckUid": "56b5…", "bookId": "0ce7…", "kind": "due", "type": "basic",
               "front": "¿Qué garantiza la linealizabilidad?", "back": "…", "src": "a1402" } ] }
```

Primero las vencidas (la más atrasada antes), después las nuevas. Una tarjeta fallada que volvió a
cero repeticiones cuenta como vencida, no como nueva. Para la tanda siguiente, el mismo filtro y
`"cursor": "<nextCursor>"`. El cursor es la posición de la última entregada, no un número de página:
lo que ya se puntuó desaparece de la lista y una tarjeta saltada no vuelve en esa pasada. Si hace
falta el estado SRS completo de un mazo, `get_deck` con `dueOnly: true` sigue ahí.

**2. Explicar un fallo con el libro**: `get_passage` con el `src` de la tarjeta (acepta `a1402` o
`[[a1402]]`). Devuelve ~300 palabras alrededor del pasaje sin salir del capítulo (`words` de 50 a
1500). Pide permiso de texto.

```json
{ "name": "get_passage", "arguments": { "book": "Designing Data", "src": "a1402", "words": 300 } }
```

```json
{ "src": "a1402", "chapter": 9, "chapterTitle": "Consistency and Consensus",
  "passage": "<el texto del pasaje a1402>", "from": "a1399", "to": "a1406", "words": 297,
  "text": "[[a1399]] …\n[[a1400]] …\n…" }
```

**3. Apuntar la nota**: `review_cards` con `mode: "spoken"`, lo que dijo (`answer`), el juicio del
agente (`verdict`: `good` · `partial` · `wrong`) y una frase de por qué (`comment`). La nota FSRS
la sigue poniendo `rating` (again · hard · good · easy); `verdict` es lo que se ve en el historial de intentos. `answer`, `verdict`
y `comment` solo valen con `spoken` o `written` (tope 2000 y 500 caracteres). Ensáyalo con
`dry_run: true`; `reviewId` lo hace idempotente.

```json
{ "name": "review_cards", "arguments": { "book": "Designing Data", "deckUid": "…", "tzOffset": -60, "dry_run": true,
  "reviews": [ { "uid": "c-…", "rating": "hard", "mode": "spoken", "reviewId": "voz-2026-12-11-1",
                 "answer": "que todas las réplicas ven las escrituras en el mismo orden",
                 "verdict": "partial", "comment": "Confunde linealizabilidad con orden total; falta la recencia." } ] } }
```

Cada fila de la respuesta trae `mode` y la próxima fecha (`dueDate`). `get_attempts` devuelve
después esos intentos con su `comment` (si el token lee texto) y un resumen por modo con `spoken`.

## Conectar cada cliente

**Claude Code** (token en cabecera). En la app, Ajustes → Datos → Agentes (MCP) → Conectar un
agente, con los permisos que quieras (para estudiar por voz: escritura y texto). Copia el comando:

```bash
claude mcp add --transport http bookreader https://bookreader-sync.luisgonzalezb93.workers.dev/mcp \
  --header "Authorization: Bearer br-mcp-…"
```

En una sesión interactiva, `/bookreader:estudio-por-voz` carga la guía (ver la tabla de arriba).

**Hermes** (token en cabecera). En `~/.hermes/config.yaml`, con el token en el `.env` de Hermes y
no en el YAML:

```yaml
mcp_servers:
  bookreader:
    url: https://bookreader-sync.luisgonzalezb93.workers.dev/mcp
    headers:
      Authorization: Bearer ${BOOKREADER_MCP_TOKEN}
    enabled: true
```

Sin cliente MCP (pi, scripts): `node mcp/cli.mjs --remote …` o `tools/br-mcp` del workspace, con
`BOOKREADER_MCP_TOKEN`. Hermes también sabe hacer OAuth (`auth: oauth`), pero el token en cabecera
le sirve sin abrir un navegador.

**ChatGPT** (OAuth; modo desarrollador, en la web). Menús a fecha 11-dic-2026; los nombres cambian:

1. Antes, en BookReader: el sync de BookReader activo **en el navegador del ordenador donde vas a
   abrir ChatGPT** (el consentimiento se abre en ese navegador) y un token creado a mano con los
   permisos que quieras darle a ChatGPT: es el tope de lo que podrá marcar.
2. En chatgpt.com: Ajustes → Apps (o Plugins) → Ajustes avanzados → activa el **modo
   desarrollador**.
3. Crea una app / servidor MCP propio: nombre `BookReader`, URL
   `https://bookreader-sync.luisgonzalezb93.workers.dev/mcp`, autenticación **OAuth**. No rellenes
   client id ni secreto: ChatGPT se registra solo (CIMD o registro dinámico).
4. ChatGPT abre BookReader con «¿Conectar «ChatGPT» a tu biblioteca?». Marca lo que quieras dar
   (para estudiar por voz: cambiar mazos y leer el texto) y pulsa **Permitir**. Vuelves a ChatGPT
   ya conectado.
5. En una conversación, activa BookReader en el menú de herramientas (+ → modo desarrollador). Para
   estudiar: «Repasemos en voz alta las tarjetas de hoy de *Designing Data-Intensive Applications*».
6. **Voz**: el modo de voz de ChatGPT que usa apps conectadas es el actual («Live»; los antiguos
   Avanzado y Estándar se retiran el 11-dic-2026). Inicia la voz en esa misma conversación con
   BookReader activo.

Para quitarle el acceso: revoca «ChatGPT» en Ajustes → Datos → Agentes de BookReader (o borra la
app en ChatGPT; el token caduca solo a los 90 días).

**claude.ai** (OAuth): mismo servidor como conector propio (Ajustes → Conectores → Añadir
conector personalizado, misma URL); el consentimiento es el mismo.
