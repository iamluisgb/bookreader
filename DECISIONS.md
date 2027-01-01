# DECISIONS.md — BookReader (IA / Agente)

Registro de decisiones de arquitectura (ADR ligero) del **agente de IA**: el _qué_ y,
sobre todo, el _porqué_. Lo pendiente vive en [`BACKLOG.md`](BACKLOG.md); lo entregado, en
[`CHANGELOG.md`](CHANGELOG.md). Aquí se documenta el razonamiento para no re-litigar
decisiones ni perder el contexto que llevó a ellas.

Formato de cada entrada: **Contexto → Decisión → Porqué → Consecuencias**. Estado:
`ACEPTADA` · `SUPERADA por ADR-N` · `PENDIENTE` (decidida pero no implementada).

---

## ADR-001 — Retrieval a nivel de PASAJE, no de capítulo · `ACEPTADA`

**Contexto.** La primera versión (IA1) recortaba el contexto por **capítulo**: puntuaba
cada capítulo del TOC contra el _objetivo_ de la conversación y metía capítulos enteros
hasta un presupuesto de tokens. Falló en un caso real (DDIA, "flashcards del capítulo 9"):
el capítulo más relevante del libro (0.95) quedó fuera porque, siendo grande, el
empaquetado codicioso metió varios capítulos pequeños en su lugar.

**Decisión.** Recuperar **pasajes** (los bloques `[[aN]]` que ya produce
[`segment.js`](js/ai/segment.js)), no capítulos.

**Porqué.** El capítulo (~30k tokens) es una unidad demasiado gruesa: entra entero o no
entra. A nivel de pasaje nunca "no cabe un capítulo"; se meten los N mejores párrafos de
donde sea, con recall mucho mayor y sin que un capítulo grande expulse a otros. Es la
granularidad estándar de cualquier RAG serio.

**Consecuencias.** Índice por pasaje ([`js/ai/retrieval.js`](js/ai/retrieval.js)). Cada
pasaje conserva su CFI (cita) y su capítulo (metadato). Ver ADR-006 para la atribución de
capítulo. IA1/[`context.js`](js/ai/context.js) queda superado para la selección de _libro_
(la selección de _historial_ de IA1 se mantiene).

---

## ADR-002 — Recuperar por PREGUNTA, no una vez por objetivo · `ACEPTADA`

**Contexto.** IA1 seleccionaba el contexto **una sola vez por conversación** contra el
objetivo. Preguntar por el capítulo 9 no lo traía: solo se forzaba el capítulo donde estaba
el lector.

**Decisión.** Recuperar en **cada turno**, con la pregunta como query.

**Porqué.** El objetivo es estable pero cada pregunta pide cosas distintas. Un sistema
ciego a la query no puede servir "explícame el consenso" si el objetivo no lo priorizó.
Recuperar por pregunta es el comportamiento esperable de un asistente sobre un documento.

**Consecuencias.** `buildContext(question)` en [`js/ai/panel.js`](js/ai/panel.js) corre en
cada `deliver()`. Coste: un pase BM25 en memoria por turno (milisegundos, sin red).

---

## ADR-003 — BM25 primero; embeddings después · `ACEPTADA` (embeddings `PENDIENTE`, Fase 2)

**Contexto.** El retrieval semántico "de libro" usa embeddings. Pero somos **BYOK**: no
todos los proveedores exponen `/embeddings`, y no queremos un backend (la app es
local-first, GitHub Pages).

**Decisión.** Empezar con **BM25 léxico** en el navegador. Los embeddings (+ fusión híbrida)
son una **fase posterior**, activada solo si el proveedor los expone.

**Porqué.**
- BM25 sirve a **cualquier** proveedor, es determinista, gratis y sin dependencias.
- Es **fuerte justo donde fallaba** el recorte por objetivo: nombres propios y locators
  ("capítulo 9", "Raft", "consensus", "linearizability").
- Los embeddings mejoran el _recall_ semántico (paráfrasis), pero es un refinamiento, no un
  prerrequisito: entregan ~20% extra sobre el 80% que ya da BM25 + router.

**Consecuencias.** Cero coste/latencia añadidos hoy. Cuando lleguen embeddings: calcular una
vez por libro, cachear en IndexedDB, coseno en JS, fusión RRF con BM25. Ver IA5 Fase 2 en el
[`BACKLOG.md`](BACKLOG.md).

---

## ADR-004 — Router de capítulo determinista · `ACEPTADA`

**Contexto.** "flashcards del capítulo 9" no tiene palabras de contenido: BM25 no encuentra
nada relevante con esa query. La intención es estructural, no semántica.

**Decisión.** Un **router** ([`retrieval.js`](js/ai/retrieval.js) `matchChapters`) detecta
referencias estructurales explícitas (número: "capítulo 9"/"chapter 9"; o título) y trae ese
capítulo entero, además de expandir la query BM25 con el **título** del capítulo.

**Porqué.** Resolver el caso reportado de forma **determinista** (no dependiente del azar
léxico). La expansión por título recupera el contenido del capítulo por tema aunque la
etiqueta variara.

**Consecuencias.** El caso "dame el capítulo N" funciona siempre que el capítulo esté bien
atribuido (ADR-006). Prioridad de relleno en `buildContext`: (1) capítulos nombrados →
(2) BM25 de todo el libro → (3) capítulo del lector.

---

## ADR-005 — Grounding honesto: el modelo sabe que ve un EXTRACTO · `ACEPTADA`

**Contexto.** Con el recorte, al modelo se le entregaba el texto como "LIBRO ANOTADO" sin
avisar de que era parcial. Ante una pregunta cuyo capítulo no estaba en el recorte, el modelo
**inventaba** que el usuario le había pegado un texto incompleto y **pedía que pegara más** —
absurdo en una app donde el libro entero ya está cargado.

**Decisión.** El system prompt ([`panel-template.js`](js/ai/panel-template.js)) recibe el
**TOC completo como mapa** y declara explícitamente que el texto es un **extracto recuperado**.
Si falta algo: que lo diga y sugiera abrir/nombrar el capítulo — **nunca** pedir que peguen
texto.

**Porqué.** Un modelo que no sabe que su contexto está filtrado alucina explicaciones
falsas. Darle el mapa del libro le permite saber que el capítulo _existe_ aunque no esté en
el extracto, y comportarse con coherencia con el producto.

**Consecuencias.** Requiere pasar `tocLabels` al prompt en cada turno (barato).

---

## ADR-006 — La atribución de capítulo usa SOLO etiquetas del TOC · `ACEPTADA`

**Contexto.** `segment.js` emite un marcador `## X` por **cada encabezado** (H1–H6), no solo
por capítulo. La primera versión de `parsePassages` tomaba todo `## ` como frontera de
capítulo, así que los pasajes del cap. 9 quedaban atribuidos a sus **subtítulos**
("Linearizability", "Total Order Broadcast"…) y `passagesByChapter("9. …")` devolvía casi
nada. Este fue el bug que hizo que el agente siguiera "sin ver" el capítulo 9 tras el fix
inicial.

**Decisión.** `parsePassages(annotated, anchors, tocLabels)` solo **abre capítulo** cuando la
etiqueta está en el TOC; los subtítulos heredan el capítulo en curso (igual que ya hacía
[`context.js`](js/ai/context.js)). Complemento: `passagesByChapter` con matching tolerante
(por número o núcleo del título).

**Porqué.** El "capítulo" de un pasaje debe ser su capítulo del TOC, no el subtítulo más
cercano. Sin esto, todo el retrieval por capítulo (ADR-004) es inútil en libros con muchos
encabezados.

**Consecuencias.** Verificado sobre el DDIA real: el cap. 9 pasa de un puñado de pasajes a
543. Test de regresión determinista en [`tests/retrieval.spec.ts`](tests/retrieval.spec.ts).

---

## ADR-007 — Presupuesto de contexto adaptativo · `ACEPTADA`

**Contexto.** Presupuesto fijo de 60k tokens de libro por turno. Un capítulo grande (DDIA
cap. 9 ≈ 60k) lo llena entero, sin margen; capítulos aún más largos se truncarían al pedir
"dame el capítulo entero".

**Decisión.** Presupuesto **por turno según la intención**: turnos normales mantienen el
límite lean (60k, baratos); cuando el usuario **nombra un capítulo** (intención de leerlo
entero) se amplía el margen hasta un techo (~110k) para que quepa completo. El guard de
tokens (aviso "esto es grande/caro") se mantiene como red para casos patológicos.

**Porqué.** No inflar el coste de cada pregunta por un caso minoritario. El coste extra solo
se paga cuando el usuario pide explícitamente un capítulo completo, que es cuando lo vale.

**Consecuencias.** Constantes `CTX_BUDGET` / `CTX_BUDGET_CHAPTER` en
[`panel.js`](js/ai/panel.js). Alternativa descartada: subir el base a 100k para todos
(encarece cada turno sin necesidad).

---

## ADR-008 — Reintentos con backoff en errores transitorios (IA3) · `ACEPTADA`

**Contexto.** Ante 429 (rate limit) o 5xx del proveedor, o un fallo de red puntual, la app
solo mostraba el error. Los proveedores BYOK (nan, OpenRouter…) dan 429/503 transitorios con
frecuencia.

**Decisión.** `fetchRetrying` en [`llm.js`](js/ai/llm.js): reintenta ante red caída y estados
retryables (408, 425, 429, 500, 502, 503, 504) con **backoff exponencial + jitter**,
honrando la cabecera **`Retry-After`** cuando viene. 3 reintentos. Respeta `AbortSignal`. El
reintento ocurre **antes** de empezar a consumir el stream (no se re-emiten tokens ya
mostrados).

**Porqué.** La mayoría de estos fallos se resuelven solos en segundos; reintentar con backoff
es el patrón estándar y evita que un hipo del proveedor rompa la conversación. Honrar
`Retry-After` es cortés con el rate limit y más efectivo que un backoff ciego.

**Consecuencias.** Helpers puros y testables (`isRetryableStatus`, `parseRetryAfter`,
`backoffDelay`). Usado por `chatStream` y `chatTools`. Las llamadas ya estaban serializadas
(nan rechaza concurrencia), así que el backoff no solapa peticiones.

---

## ADR-009 — Retrieval agéntico (herramientas), gateado, sin perder streaming · `ACEPTADA`

**Contexto.** El retrieval por defecto es **pre-inyección**: `buildContext` decide el contexto
y se streamea la respuesta. La alternativa **agéntica** expone `search_book`/`read_chapter` y
deja que el modelo pida lo que necesita — pero añade round-trips/latencia y, en BYOK, los
`tool_calls` solo son fiables **sin streaming** (nan/DeepSeek).

**Decisión (diseño final).** Recolección agéntica **en dos fases, gateada**:
1. **Fase de recolección** (no-streaming, `chatToolsLoop` en [`llm.js`](js/ai/llm.js)): el
   modelo llama a `search_book`/`read_chapter`; ejecutamos el retrieval local y le devolvemos
   pasajes citables. Su único trabajo es **reunir contexto**, no responder.
2. **Fase de respuesta** (streaming, como siempre): se streamea la respuesta con el contexto
   inicial **fusionado** con lo que el agente recolectó.
   
   La Fase 1 **solo se activa en turnos difíciles**: sin capítulo nombrado (router) y con pocos
   aciertos BM25 (`bm25Count < AGENTIC_MIN_HITS`). Los turnos normales van directos a streaming.

**Porqué.** Este diseño concilia las tres restricciones: (a) **preserva el streaming** en el
90% de turnos (los normales); (b) respeta que los `tool_calls` BYOK van sin streaming (la fase
de recolección lo es); (c) solo paga la latencia extra cuando el retrieval léxico es débil, que
es justo cuando aporta. Se descartó "tools siempre en cada turno" (rompería el streaming en
todos) y "un único paso streaming con tools" (no fiable en BYOK).

**Consecuencias.** `chatToolsLoop` preserva `tool_call_id` y hace hasta N rondas; la última
fuerza `tool_choice:'none'` para cerrar. Degrada con gracia: si la recolección falla, se
responde con el contexto inicial. Constantes `AGENTIC_MIN_HITS`, `AGENTIC_MAX_ROUNDS` en
[`panel.js`](js/ai/panel.js). Tests en [`tests/llm.spec.ts`](tests/llm.spec.ts).

---

## ADR-010 — Ventana de historial fija; resumen rodante diferido · `ACEPTADA` (resumen `PENDIENTE`)

**Contexto.** El chat completo puede crecer mucho; reenviarlo entero cada turno es caro.

**Decisión.** Reenviar solo los **últimos N mensajes** (ventana, hoy 6). El resumen rodante
de lo que sale de la ventana queda **diferido** (IA1 Fase 3).

**Porqué.** La ventana da el 90% del beneficio con cero coste extra. El resumen rodante añade
una llamada LLM por turno; solo compensa en conversaciones muy largas, que son minoría.

**Consecuencias.** `HISTORY_MSGS` en [`panel.js`](js/ai/panel.js). El chat completo sigue
guardado y visible; solo no se manda entero al modelo.

---

## ADR-011 — Sentence-window: expandir vecinos del pasaje · `ACEPTADA`

**Contexto.** El retrieval por pasaje puede devolver fragmentos **sueltos** (un párrafo cuyo
sentido depende del anterior/siguiente), lo que degrada la coherencia de lo que lee el modelo.

**Decisión.** Cada acierto BM25 arrastra sus **vecinos inmediatos** en orden de lectura (±1,
mismo capítulo) antes del empaquetado por presupuesto. `withNeighbors` en
[`retrieval.js`](js/ai/retrieval.js).

**Porqué.** Es el patrón _sentence-window / small-to-big_ de RAG: recuperar preciso (el pasaje
relevante) pero **entregar con contexto** (sus vecinos). Barato (un `Map` de posiciones) y
mejora la coherencia sin inflar demasiado el presupuesto. No cruza frontera de capítulo (un
vecino de otro capítulo no aporta contexto local).

**Consecuencias.** `buildIndex` guarda `pos` (id → índice). Solo se aplica a los aciertos BM25
(los capítulos nombrados ya vienen enteros). Radio 1 por defecto.

---

## ADR-012 — Evaluación del retrieval (recall@k) · `ACEPTADA`

**Contexto.** "Mejoré el retrieval" sin medir es fe. Cada cambio (BM25, router, vecinos,
futuros embeddings) puede subir o bajar la calidad sin que se note.

**Decisión.** Un arné de evaluación mínimo: un conjunto **dorado** (pregunta → pasaje esperado)
y la métrica **recall@k** (¿está el pasaje esperado en el top-k?). Hoy sobre corpus sintético
en [`tests/retrieval.spec.ts`](tests/retrieval.spec.ts), como **suelo de regresión** (falla el
test si el recall baja).

**Porqué.** Convierte la calidad del retrieval en un número reproducible y en una red de
seguridad. Es el paso que separa ingeniería de tuneo a ojo (lo que ya avisaba ADR-003).

**Consecuencias.** Ampliable a conjuntos dorados por libro real cuando haya embeddings (Fase 2)
para comparar BM25 vs híbrido con la misma vara.

---

## ADR-013 — IA2: interrupción al TERMINAR capítulo (no en "puntos de quiebre") · `ACEPTADA`

**Contexto.** IA2 ("Pepito Grillo", modelado de comportamiento) quería que el agente interrumpa
para forzar recuerdo activo. El backlog lo planteaba como "puntos de quiebre" del libro.

**Decisión.** El disparador es **el fin de capítulo**: al ENTRAR en un capítulo nuevo (no
visto), el anterior se da por terminado y, **con la plantilla HQ&A activa**, el agente
interrumpe con **UNA** pregunta de recuerdo sobre ese capítulo (sin dar la respuesta). Solo
hacia delante (no al volver atrás) y una vez por capítulo.

**Porqué.** "Punto de quiebre" es difuso, caro (requiere análisis semántico continuo) y
propenso a interrumpir de más. El fin de capítulo es una frontera **natural, barata y
predecible** (ya tenemos el evento de capítulo), y es justo el momento pedagógico para
consolidar (efecto de test). Se ata a **HQ&A** porque es la plantilla de recuerdo activo; en
otras no encaja. Elegido por el usuario frente a "puntos de quiebre" / "solo a petición".

**Consecuencias.** epub-reader emite `reader:chapter-changed` solo en cambio real; el panel
([`panel.js`](js/ai/panel.js)) gatea por plantilla HQ&A + key + no-ocupado y genera la pregunta
con los pasajes del capítulo. Respeta INFO/COGNICIÓN (no responde). Test de emisión en
[`tests/chapter-event.spec.ts`](tests/chapter-event.spec.ts). Extensible a otras plantillas o
a un modo "solo a petición" si se pide.

---

## ADR-014 — Embeddings (Fase 2) aplazados · `PENDIENTE` (decisión: no ahora)

**Contexto.** La Fase 2 de IA5 añadiría retrieval semántico (embeddings) + fusión híbrida con
BM25.

**Decisión.** **Aplazar.** No se construye por ahora.

**Porqué.** (1) BM25 + router + sentence-window ya cubren la mayoría de casos (ADR-003 lo
estimaba en ~80%); (2) depende de que el proveedor BYOK exponga `/embeddings`, que no está
garantizado; (3) no es verificable de extremo a extremo sin un proveedor real, así que
entregarlo sería enviar código no probado del todo. El coste/riesgo supera al beneficio
marginal hoy. Decidido con el usuario.

**Consecuencias.** Queda documentado en el [`BACKLOG.md`](BACKLOG.md) como IA5 Fase 2. Cuando se
retome: calcular embeddings una vez por libro, cachear en IndexedDB, coseno en JS, fusión RRF
con BM25, y medir con el arné de ADR-012 (BM25 vs híbrido) para justificar el cambio.

---

## ADR-015 — PDF: mismo pipeline de retrieval, locator de página · `ACEPTADA`

**Contexto.** El agente ya leía EPUB (segmentación → anclas `[[aN]]`→CFI → BM25/router/vecinos). Para
que lea PDF (los O'Reilly del usuario) había dos caminos: (a) un pipeline nuevo específico de PDF, o
(b) reusar el existente produciendo el mismo "libro anotado" desde el PDF.

**Decisión.** (b). `js/ai/segment-pdf.js` emite el **mismo formato** que `segment.js` (`## capítulo` +
`[[aN]] texto`), cambiando solo el **locator de la ancla: número de página** en vez de CFI. `setBook`
recibe `{format}` y ramifica el segmentador; el resto del pipeline (BM25, router, sentence-window,
agéntico, MAPA, grounding) es idéntico. La cita clicable navega con `PdfReader.goTo(page)`.

**Porqué.**
1. **Una sola fuente de verdad de retrieval.** Todo lo probado y afinado para EPUB (ADR-002..012)
   aplica tal cual; no se duplica lógica ni tests.
2. **Página como locator es lo honesto en PDF.** El PDF no tiene DOM estable ni CFIs; la página es la
   unidad navegable real. Basta para citar y saltar.
3. **Capítulos por `getOutline()` con solo nivel superior abriendo capítulo.** Mismo criterio que el
   TOC del EPUB: las subsecciones son marcadores `##` que **heredan** el capítulo padre, evitando el
   bug de atribución que ya nos mordió con "capítulo 9" en DDIA (ADR-006). Verificado sobre el PDF de
   Albada (355 pág → 13 capítulos limpios, 1505 pasajes).
4. **PDF escaneado se detecta, no se finge.** Si la muestra inicial no tiene texto, se avisa y no se
   indexa (coherente con ADR-005: no inventar contexto). OCR queda fuera de alcance.

**Consecuencias.** La caché de segmentación (`db.js`) es agnóstica (`entries` genéricos), así que el
`{page,chapter}` persiste sin cambios de esquema. La atenuación por capítulo (ADR-oriented a EPUB)
degrada limpia en PDF (sin `navigation.toc` → no-op). PDF2/PDF3 (selección→agente, subrayados)
construirán sobre esto.

---

## ADR-016 — Subrayados de PDF: ancla `{página, rects}` en coords fraccionales · `ACEPTADA`

**Contexto.** Los subrayados del EPUB se anclan por CFI y se pintan con `rendition.annotations`
(epub.js). El PDF no tiene ni CFI ni ese sistema de anotaciones: es un canvas rasterizado con una capa
de texto transparente encima.

**Decisión.** Modelo de ancla propio para PDF: `{page, rects}`, donde `rects` son los rectángulos de la
selección en **coordenadas fraccionales (0..1)** relativas a la página. Se dibujan como un overlay de
`<div>`s (`.pdf-hl-layer`, `mix-blend-mode: multiply`, `pointer-events:none`) sobre el canvas, re-pintado
en cada render de página. Conviven con el modelo CFI: identidad genérica `id ?? cfi`; `highlights.js`
gana `addPdf/getByPage/removeById` sin tocar el camino EPUB.

**Porqué.**
1. **Fraccional, no píxeles.** El canvas se re-renderiza a distinto tamaño según zoom/HiDPI (ADR-oriented
   a TEC1). Guardar píxeles ataría el subrayado a una escala concreta; las fracciones se re-escalan al
   tamaño actual del wrapper y quedan siempre nítidas y alineadas.
2. **Overlay propio, no `annotations`.** `rendition.annotations` es de epub.js; el PDF necesita su
   propia capa. `pointer-events:none` mantiene la capa de texto de encima seleccionable.
3. **Convivencia sin refactor arriesgado.** El EPUB (muy probado) no se toca; solo se generaliza la
   identidad y el render de la lista.

**Consecuencias.** El export ya contemplaba `page`, así que sale gratis. HQ&A al subrayar sigue atado al
evento `selected` de epub.js (mejora futura para PDF). **Efecto colateral positivo:** al probar el
re-pintado se destapó una re-entrancia de `renderPage` (dos `render()` sobre el mismo canvas al pasar
páginas rápido); se arregla cancelando el `RenderTask` en curso antes de iniciar otro.

---

## ADR-017 — Modo scroll de PDF: render por-wrapper + lazy con IntersectionObserver · `ACEPTADA`

**Contexto.** El EPUB ya tiene modo scroll (epub.js `scrolled-doc`). El PDF renderizaba una sola página
reutilizando un `.pdf-page`. Para el modo continuo hay que montar muchas páginas; un PDF de O'Reilly
ronda las 300-500. Pintarlas todas a la vez (canvas HiDPI) reventaría la memoria del navegador.

**Decisión.** Render **por wrapper** con `data-page` (común a paginado y scroll: `renderInto(wrapper,
n)`). En scroll se crean N placeholders dimensionados con el aspecto de la página 1, y un
**IntersectionObserver** (root = contenedor, `rootMargin` amplio) pinta las páginas al acercarse al
viewport y **libera** (canvas 0×0, capas vacías) las que se alejan. La página actual se deriva de la
posición de scroll (la más centrada). El modo se recuerda por libro.

**Porqué.**
1. **Memoria acotada.** Solo ~2-3 canvas vivos a la vez, sin importar el nº de páginas (verificado:
   355 páginas → 2-3 renderizadas). Es la única forma sostenible de scroll continuo en PDF.
2. **Placeholders dimensionados por adelantado.** Da la altura total correcta (scroll y observer
   funcionan) sin cargar las N páginas; se asume aspecto uniforme (cierto en la práctica; si una
   difiere, se re-dimensiona al pintarse).
3. **Un solo camino de render (`renderInto`).** Paginado y scroll comparten HiDPI, capa de texto y la
   cancelación de `RenderTask` —ahora **por wrapper**— así que PDF3 (subrayados por `data-page`) y el
   fix de re-entrancia (ADR-016) siguen valiendo en ambos modos sin duplicar lógica.

**Consecuencias.** La selección/subrayado usa el `data-page` del wrapper que contiene la selección
(correcto con varias páginas montadas). Zoom por pinch/tipografía siguen fuera de alcance (PDF5, límite
de formato). Si aparecieran PDFs con páginas de tamaños muy dispares, habría que medir cada página para
el placeholder (hoy no compensa).

---

## ADR-018 — Visión: enrutado por capacidad (modelo de texto + modelo de visión) · `ACEPTADA`

**Contexto.** El agente lee el PDF por su TEXTO (`getTextContent`), pero una **figura/diagrama es
píxeles**: no está en el extracto y el modelo por defecto (`deepseek-v4-flash`) es solo-texto. Ante
"explícame la Figure 6.2" lo honesto era decir "no la veo" (grounding, ADR-005), pero el usuario quiere
una respuesta. nan ofrece modelos con visión, así que la capacidad está disponible en el mismo BYOK.

**Decisión.** **Enrutado por capacidad, no un único modelo multimodal para todo.** Se añade un
**modelo de visión configurable e independiente** (`ai_vision_model`) del modelo de texto. El RAG/chat
sigue en el modelo de texto barato; **solo el turno que necesita ver una página** se manda al modelo de
visión. Disparador explícito: acción **"Explicar lo que veo"** en el composer (solo PDF) que captura la
**página actual** del canvas ya renderizado (`capturePageImage`, reescalada a ~1024px JPEG), adjunta el
texto extraído de esa página como contexto, y hace **un** turno multimodal (`content` con `image_url`,
formato OpenAI-compatible). La respuesta cae en el mismo chat/libreta.

**Porqué.**
1. **Coste/latencia acotados.** El 95% de turnos son texto; pagar visión en todos (modelo único
   multimodal) sería más caro y lento sin beneficio. Se escala solo cuando hay una figura de por medio.
2. **Separación de capacidades y agnosticismo.** Texto y visión son ejes independientes; cualquier VL
   OpenAI-compatible (nan, gpt-4o, gemini…) encaja sin tocar el RAG ya afinado (capa aditiva).
3. **Explícito antes que mágico.** Un botón discoverable, el usuario controla cuándo se envía la imagen
   (coste/privacidad). La localización automática por "Figure N.M" queda como v2.
4. **Se descarta la visión como *tool* del bucle agéntico:** los `role:'tool'` de la API OpenAI son
   solo-texto; devolver una imagen como resultado de tool no es portable → inyectamos la imagen en el
   turno de usuario.

**Consecuencias.** Sin modelo de visión configurado, la acción **degrada honesto** (guía a configurarlo,
no finge ver). Reescalar la imagen acota tokens. **Bonus:** es el camino natural para leer **PDFs
escaneados** (sin texto, la visión es la única vía). Pendiente v2: auto-detectar "Figure N.M" y localizar
su página por el índice BM25; y "explicar lo que veo" en EPUB (necesitaría rasterizar el iframe).

---

## ADR-019 — Zoom fluido de PDF: oversample + transform, sin re-render · `ACEPTADA`

**Contexto.** El pinch-zoom en móvil re-renderizaba el canvas con pdf.js al soltar (la "recarga" que
notaba el usuario) y el preview salía borroso (el canvas estaba pintado solo al zoom actual). Se pedía
fluidez tipo Adobe —zoom sin re-rasterizar— y en **ambos modos** (paginado y scroll), porque el scroll
continuo es la forma natural de leer PDFs técnicos en móvil/tablet.

**Decisión.** **El zoom vive en el layout, no en pdf.js.** El canvas se pinta **oversampleado**
(`fit·OVERSAMPLE·dpr`, con tope `MAX_BACKING_PX`), así ampliar hasta ~OVERSAMPLE× sigue nítido escalando
el bitmap por CSS, **sin volver a rasterizar**. Estructura por página:
`.pdf-page` = caja de tamaño **fit·zoom** (define el área de scroll → **paneo nativo**) que contiene un
`.pdf-scaler` (tamaño fit, `transform: scale(zoom)`) con el canvas + la capa de texto. Las páginas viven
dentro de `#pdf-zoom-layer`.
- **Durante el pinch** (2 dedos, touch events): escalamos EN VIVO el `#pdf-zoom-layer` (`transform`, GPU,
  mantecoso), anclado al punto medio de los dedos. **1 dedo = scroll/selección nativos** (no se tocan).
- **Al soltar, "horneo":** cada caja pasa a fit·zoom y su scaler a `scale(zoom)` (una operación de layout),
  y se reposiciona el scroll para mantener el foco bajo los dedos. **Cero llamadas a pdf.js.**
- Subrayados PDF pasan a **porcentajes** → escalan solos con la caja, sin recalcular.

**Porqué.**
1. **Fluidez real.** El zoom/paneo es compositor puro (transform + scroll nativo); nunca toca CPU/render.
2. **Sin "recarga".** El canvas no se recrea ni se re-rasteriza al hacer zoom (verificado: mismo canvas,
   `backing` intacto).
3. **Unificado.** Mismo modelo en paginado y scroll; el paneo es siempre scroll nativo → **conserva
   selección de texto, subrayados e inercia** sin lógica de paneo propia.
4. **Nitidez acotada por memoria.** Oversample con tope del lado mayor del canvas; el lazy de scroll
   (ADR-017) mantiene ~2-3 canvas vivos.

**Consecuencias.** Más allá de ~OVERSAMPLE× el bitmap se ablanda. Esa consecuencia queda **resuelta en
[ADR-025](#adr-025)**, que añade una segunda capa de detalle y permite abaratar el base. Tests en
[`tests/pdf.spec.ts`](tests/pdf.spec.ts): anclaje focal, cero re-render (canvas/backing intactos) y zoom
en modo scroll.

## ADR-020 — Export a Anki: .apkg client-side con sql.js (+ 'wasm-unsafe-eval' en CSP) · `ACEPTADA`

**Contexto.** La feature estrella del plan de lanzamiento es exportar flashcards a Anki. El formato
nativo `.apkg` (un zip con una SQLite `collection.anki2`) es lo que da la experiencia "doble clic y
las tarjetas aparecen en Anki" en Desktop/AnkiDroid/AnkiMobile; el import de texto exige pasos manuales.
Generar una SQLite en el navegador requiere WebAssembly (sql.js) y la CSP era `script-src 'self'` a secas.

**Decisión.** **Builder propio de `.apkg` (esquema legacy v11, el que siguen genanki y aceptan todos los
clientes) sobre sql.js vendorizado** (`vendor/sql-wasm-1.13.0.*`), cargado **perezosamente** solo al
exportar (660 KB de wasm fuera del arranque). El zip lo hace JSZip (ya vendorizado). Se añade
**`'wasm-unsafe-eval'` a `script-src`**: permite únicamente compilar wasm **de mismo origen**, no habilita
`eval()` de JS — la protección de la API key (bloquear JS inyectado) queda intacta. Modelos propios con
id fijo ("BookReader Basic"/"BookReader Cloze") para no chocar con los del usuario y que re-importar
actualice en vez de duplicar. Se ofrece además **`.txt`** (cabeceras `#separator/#notetype column/#deck`)
como fallback sin wasm.

**Porqué.** (1) Sin backend: todo local, coherente con el posicionamiento privacy-first. (2) Escribir el
esquema a mano (~150 líneas) evita depender de genanki-js (licencia/peso) manteniendo compatibilidad
verificada: el paquete se valida en tests con un round-trip real (unzip + abrir la SQLite + consultas)
y con `sqlite3` nativo (integrity_check ok). (3) La carga perezosa mantiene el TTI y el precache PWA
sirve el wasm offline.

**Consecuencias.** El esquema legacy no incluye scheduling moderno (irrelevante: se exportan tarjetas
nuevas). Si Anki retirase el import legacy (no anunciado), habría que emitir `collection.anki21b`.
Tests en [`tests/flashcards.spec.ts`](tests/flashcards.spec.ts).

## ADR-021 — Gateway de tokens propios: Worker+D1, alias de modelos, 403 al agotar · `ACEPTADA`

**Contexto.** MON1 F1: primer backend del proyecto — un proxy OpenAI-compatible para la demo sin
fricción del LAUNCH_PLAN (probar el agente sin conseguir API key). El cliente no cambia: base URL
y key ya son configurables.

**Decisiones.**
1. **Vive en `workers/gateway/` de este repo** (no repo propio): mismo patrón que `workers/auth`
   (sync). Un solo repo mientras una sola persona lo opere; separarlo es barato después.
2. **Contadores en D1, no Durable Objects.** El decremento atómico con
   `UPDATE … WHERE remaining > 0 RETURNING` elimina la carrera leer-escribir sin serializar
   nada; a escala demo, D1 sobra y es más simple de inspeccionar (SQL directo por CLI).
3. **Alias propios desde el día uno** (`bookreader-fast`, `bookreader-vision`) con tabla de
   routing de una fila por alias → `{provider, model, caps}`. El usuario nunca ve nombres del
   proveedor: cambiar de proveedor no rompe ninguna config guardada. Barato ahora, caro de
   retrofitear.
4. **Demo agotada → HTTP 403, no 429** (desviación consciente de la spec del BACKLOG): el
   cliente (IA3, `fetchRetrying`) reintenta los 429 con backoff — reintentar una cuota agotada
   solo quema tiempo; el 403 aflora el mensaje ("añade tu propia key, BYOK") a la primera.
5. **Retención cero**: el body upstream se devuelve en streaming sin parsearlo ni registrarlo;
   observability solo captura errores del propio Worker. Coherente con el posicionamiento
   privacy-first (y con lo que promete la landing).
6. **Riesgo aceptado F1 — key única compartida**: nan rechaza concurrencia por key; los
   reintentos del cliente absorben transitorios a tráfico demo. Pool de keys / cola (F2) solo
   si la telemetría muestra colisiones reales.

**Consecuencias.** MON2 puede emitir tokens Pro contra esta misma tabla (columna `license_key`
ya existe). El `X-Quota-Remaining` habilita UI de "te quedan N" en F3 (demo self-service).
Verificado end-to-end el 2026-07-15: modelos, chat, streaming SSE, agotamiento, revocación y
la app real respondiendo vía gateway (tests/gateway.spec.ts @live).

## ADR-022 — Routing de modelo por tarea: modelo lite para llamadas auxiliares · `ACEPTADA`

**Contexto.** Todas las llamadas de texto usaban UN modelo global (`ai_model`). Pero hay dos
clases de llamada con necesidades opuestas: las de **valor** (chat, resumen, flashcards,
mindmap — la calidad se nota y se cita) y las **auxiliares** (query-expand/HyDE y atenuación
del TOC — baratas, estructuradas y sensibles a latencia). Sondeo sobre nan (2026-07-16):
`deepseek-v4-flash` tarda ~2-4s porque razona incluso en tareas triviales; `qwen3.6` responde
en ~0.8s y soporta tools. La expansión además compite contra su propio timeout de 7s: cada
segundo de "pensar" es recall perdido.

**Decisiones.**
1. **`model` opcional en `chatStream`/`chatTools`** (fallback: `getModel()`). Las tareas de
   valor no pasan nada — siguen con el modelo principal.
2. **Resolución del modelo lite** (`getLiteModel()`): ajuste explícito del usuario
   (`ai_model_lite`, campo opcional en Ajustes) → `liteModel` del preset del proveedor →
   alias `bookreader-lite` si la base URL es el gateway → modelo principal. Solo el preset
   de nan declara `liteModel` (`qwen3.6`, verificado); en proveedores no verificados el
   comportamiento no cambia (cero regresión BYOK).
3. **Alias `bookreader-lite` en el gateway** (→ `qwen3.6`), siguiendo ADR-021: el cliente
   demo nunca ve nombres del proveedor.
4. **Fallo blando ya cubierto**: si un lite mal configurado no soporta tools o falla,
   query-expand devuelve `null` (búsqueda cruda) y attenuation devuelve `null` (sin teñir) —
   los dos caminos ya eran tolerantes a fallo por diseño (IA7, T8).

**Consecuencias.** Expansión y atenuación ~3-4x más rápidas en nan sin tocar la calidad de los
artefactos. Nuevo ajuste opcional "Modelo rápido" en Ajustes → Agente. La misma palanca sirve
para futuros usos auxiliares (rerank LLM, clasificar intención). De paso, `.appset-card` gana
`max-height` + scroll en escritorio: la sección Agente ya superaba la altura de viewports bajos
y el tope del modal quedaba inalcanzable (lo destapó gateway.spec.ts).

---

## ADR-023 — No adoptar LangGraph: la orquestación se mantiene hand-rolled · `ACEPTADA`

**Contexto.** El agente no usa ningún framework: la orquestación es control de flujo en
`panel.js` (contexto → ronda agéntica condicional con `chatToolsLoop` → streaming) sobre un
endpoint OpenAI-compatible vía `llm.js`. Recurrente la pregunta de si deberíamos montarlo sobre
**LangGraph**. Aclaración técnica primero: **LangGraph (Python) no corre en el navegador**;
**LangGraph.js** (`@langchain/langgraph`) sí —es JS, agnóstico del entorno—, así que "sin
backend" es viable. Pero orquestar no es llamar al modelo: la llamada al LLM seguiría saliendo
por `fetch` con la **key en el navegador**, igual que ahora (LangGraph no cambia ese perfil).

**Decisión.** **No adoptar LangGraph** por ahora; la orquestación sigue hand-rolled. Si en algún
momento se quiere más estructura sin la dependencia, adoptar el **patrón `StateGraph`** (estado
explícito + nodos + transiciones) en código propio, no la librería.

**Porqué.**
- **El flujo actual ya *es* el grafo, y más ligero.** Es casi lineal con una sola bifurcación
  (la puerta de retrieval débil, ADR-009) y una ronda de herramientas. LangGraph brilla en
  grafos de verdad —multi-agente, ciclos de auto-corrección, ramas densas— que hoy no tenemos.
- **Choca con la línea "lean, cero build".** Servimos **ES modules planos sin bundler**;
  LangChain.js + LangGraph.js pesa y obligaría a un pipeline de build. Cambiaríamos simplicidad
  por una abstracción que no explotamos.
- **Persistencia = trabajo extra.** El core corre en navegador, pero los checkpointers con
  estado (SQLite/Postgres) son solo-Node; `MemorySaver` no persiste. Para sobrevivir a recargas
  habría que escribir un checkpointer propio sobre IndexedDB.
- **Reconocer dónde SÍ pagaría** (para no re-litigar a ciegas): su `interrupt()` + checkpointer
  es exactamente el patrón human-in-the-loop que montamos a mano en `resolveBookScope` (pausar →
  pedir permiso con `confirmBox` → reanudar). Con UN solo punto de interrupción y sin necesidad
  de persistirlo entre sesiones, hacerlo a pelo es más barato que traer el framework.

**Reconsiderar si** el agente evoluciona hacia: varios sub-agentes coordinados, ciclos de
auto-corrección, o human-in-the-loop **con estado que deba sobrevivir a recargas**. En ese
escenario, el `interrupt`/checkpointing de LangGraph.js ahorra código real y justificaría montar
el bundler + un checkpointer sobre IndexedDB.

**Consecuencias.** El agente permanece sin dependencias de framework, en ES modules planos y sin
build step. La deuda que asumimos es que cualquier orquestación nueva (p. ej. el human-in-the-loop
de ADR sobre `resolveBookScope`) se implementa a mano; si se acumulan varios de esos patrones, se
reevalúa `StateGraph` propio antes que LangGraph.

---

## ADR-024 — Sync de biblioteca en dos ficheros y de binarios write-once, fuera del lock de sync · `ACEPTADA`

**Contexto.** El sync (Fases 0-2) llevaba anotaciones pero no la biblioteca ni los ficheros. Eso
producía un estado sin sentido: en el segundo dispositivo llegaban subrayados de libros que no
existían allí. Faltaba decidir tres cosas: qué estructura tiene la biblioteca en el proveedor, cómo
se sincronizan binarios de decenas de MB, y dónde va la línea de Pro.

**Decisión.**

1. **Dos ficheros para la biblioteca, separados por ritmo de escritura, no por tipo de dato.**
   `library.json` (fichas + estanterías) es ligero y se reescribe constantemente porque el progreso
   de lectura cambia mientras lees. `covers.json` (portadas en miniatura, JPEG a 200px) es ~90% del
   peso y solo cambia al añadir o quitar libros. En un único fichero, cada avance de página habría
   subido cientos de KB. El manifest lleva `libraryUpdatedAt`/`coversUpdatedAt` para no descargar
   ninguno de los dos cuando no han cambiado.

2. **Los binarios son write-once, sin merge ni concurrencia.** El `bookId` ya era el SHA-256 del
   fichero, así que `files/<bookId>` es contenido direccionable: si existe en remoto, es byte a byte
   el que subiríamos. Eso elimina etags, `ifMatch` y el bucle de 412 para los blobs, permite
   verificar la descarga re-hasheando, y hace que las anotaciones enganchen solas —el dispositivo
   que descarga obtiene el mismo hash, sin pasar por la reconciliación por título de `aliases.js`.

3. **Cola de ficheros con lock propio, fuera del ciclo de sync.** El ciclo corre bajo el Web Lock
   `bookreader-sync`; una descarga de 50 MB dentro de él dejaría a todas las pestañas sin
   sincronizar anotaciones durante minutos. `js/sync/blobs.js` tiene su propio lock
   (`bookreader-blobs`), es serie, prioriza descargas (el usuario las está esperando) sobre subidas
   (trabajo de fondo), y el engine solo la despierta al terminar.

4. **La línea de Pro va entre metadatos y bytes.** La Fase A (biblioteca, estanterías, portadas) es
   gratis: es barata y sin ella el sync de anotaciones está roto. Los ficheros son Pro: son lo que
   consume cuota de Drive y ancho de banda, y "tu biblioteca en todos tus dispositivos" es un
   argumento de compra más fuerte que "tus subrayados sincronizados".

5. **Techo de subida automática en 50 MB.** Por encima, el libro se sube solo si el usuario lo pide
   desde su menú. Gastar varios cientos de MB de la cuenta de Google de alguien sin que lo haya
   pedido no es una decisión que nos corresponda tomar por defecto.

**Alternativas descartadas.**
- *Un solo blob de biblioteca con las portadas dentro*: simple, pero convierte cada avance de página
  en una subida de cientos de KB. Es el error que ya cometía arete a otra escala.
- *Portadas como ficheros sueltos (`covers/<id>.jpg`)*: el ritmo de escritura sería óptimo, pero un
  dispositivo nuevo con 100 libros necesitaría 200 peticiones (buscar + descargar por portada) solo
  para pintar la rejilla. Un único `covers.json` cuesta una.
- *Subir los binarios dentro del ciclo de sync*: menos código, pero bloquea el sync de anotaciones
  de todas las pestañas durante toda la transferencia.
- *Sync de ficheros gratis y solo la IA de pago*: deja fuera el argumento de conversión más claro y
  regala la parte que cuesta ancho de banda.

**Consecuencias.** Aparece el estado "ficha fantasma" (libro en la biblioteca sin binario local),
que la UI tiene que representar y todo el código que abre libros tiene que contemplar
(`LibStore.hasFile`). El borrado pasa a ser lógico (tombstone) porque ahora se propaga. Y
`getAllBooks()` deja de devolver el binario —cargaba en memoria el de todos los libros para pintar
la rejilla—, así que quien necesite el fichero pide `getRaw(id)` explícitamente.

<a id="adr-025"></a>
## ADR-025 — PDF a zoom alto: capa de detalle bajo demanda (base barata + parche nítido) · `ACEPTADA`

**Contexto.** [ADR-019](#adr-019--zoom-fluido-de-pdf-oversample--transform-sin-re-render--aceptada) dejó
la nitidez atada al oversample del canvas base, y ese único bitmap tenía que servir para todo el rango
`ZOOM_MIN..ZOOM_MAX` (1..6). Con `OVERSAMPLE = 2.5` y tope `MAX_BACKING_PX = 3800`, una A4 salía a
~10 Mpx = **~40 MB de backing por página**; con el lazy de scroll (`rootMargin: 150%`) hay ~4 páginas
montadas a la vez, o sea **~150 MB solo en canvas** — medido: 148,7 MB en un viewport de 390×780 a
dpr 3. Ese es territorio donde iOS Safari descarta la pestaña, que el usuario vive como perder la
sesión de estudio. Y aun pagándolo, más allá de ~2,5× (en escritorio, donde el tope recortaba, ~1,5×)
la página seguía blanda: precisamente en figuras, tablas y fórmulas, lo único por lo que se amplía.
Subir el oversample no era salida: el coste crece con el zoom **y** con las páginas montadas.

**Decisión.** **Dos capas, como MuPDF/PDF.js.** El canvas base baja a `OVERSAMPLE = 1.5` /
`MAX_BACKING_PX = 3000` y deja de ser el responsable de la nitidez a zoom alto; encima, al **quedarse
quieto** (`DETAIL_IDLE_MS = 220`, tras zoom o paneo), se rasteriza **solo el trozo visible** a la
resolución exacta del zoom y se superpone como `canvas.pdf-detail` dentro del `.pdf-scaler` (recorte
vía `transform` en `page.render`, no reescalado). El parche está acotado por lado y por área
(`DETAIL_MAX_PX`, `DETAIL_MAX_AREA` ≈ 18 MB), así que **su memoria no crece con el zoom**: a más zoom,
menos página cabe en el mismo viewport.

**Porqué.**
1. **La base nunca se retira.** El parche solo AÑADE nitidez, así que en ningún instante del gesto hay
   hueco en blanco — el fallo clásico de los visores que re-rasterizan la vista al hacer zoom.
2. **El parche sobrevive al zoom.** Vive dentro del `.pdf-scaler` posicionado en **unidades fit**, así
   que sigue siendo geométricamente correcto a cualquier zoom posterior: al ampliar más se ablanda (y
   se repinta al parar), al reducir sobra resolución (y se suelta). Por eso **no hay que esconderlo
   durante el pinch**: escala con todo lo demás y el gesto sigue siendo compositor puro.
3. **Memoria: −64% medido.** 148,7 MB → **53,5 MB** (móvil dpr 3, 4 páginas montadas). Y el pico no
   empeora al ampliar: a zoom 4 y 6, **38,9 MB** incluido el parche (menos páginas visibles y patch
   acotado). De paso, cada página se rasteriza más rápido → menos placeholders vacíos en scroll rápido.
4. **Nitidez real de 1,5× a 6×**, que antes no existía a ningún precio razonable.

**Alternativas descartadas.**
- *Subir `OVERSAMPLE`*: paga la nitidez en TODAS las páginas montadas y en todo el rango de zoom, para
  un caso que solo ocurre parado y en un trozo de una página. Es justo el intercambio que este ADR
  invierte.
- *Jerarquía de tiles multi-resolución (SumatraPDF)*: correcta para un visor de escritorio nativo con
  zoom arbitrario sobre documentos enormes; aquí un solo parche por página visible cubre el caso real
  y evita gestionar una caché de tiles con invalidación propia.
- *Re-renderizar el base a la escala del zoom al soltar*: vuelve a meter pdf.js en el camino del gesto
  (lo que ADR-019 sacó) y el coste crece con el zoom sin tope.

**Consecuencias.** El preview EN VIVO durante el pinch ahora se ablanda antes (a partir de ~1,5×, y
en escritorio antes por el tope) porque el base es más barato; se resuelve solo al parar los dedos. Los
parches se sueltan en `refit` (cambia `fit` → las unidades dejan de encajar), en `freeWrapper` y en
`rerender`, y no se piden mientras hay un gesto en curso (`zoomPreviewing`), donde las medidas son las
del transform en vivo y no las del zoom horneado. Test en
[`tests/pdf.spec.ts`](tests/pdf.spec.ts): el parche aparece a zoom alto, es más denso que el base, el
base queda intacto, el orden es base → parche → capa de texto (seleccionable), el área está acotada y
al volver a zoom bajo el parche se suelta.

<a id="adr-026"></a>
## ADR-026 — Papel del PDF: tinte en multiply y noche por inversión, resueltos en CSS · `ACEPTADA`

**Contexto.** La app tiene tres temas (`light`/`sepia`/`dark`) y el PDF era la **única superficie
que los ignoraba**: el contenedor se teñía (`--surface-3`) pero la página seguía blanca. Leer de
noche en tema oscuro significaba un folio deslumbrando dentro de un marco negro. PDF5 había cerrado
el debate de "tema en PDF" concluyendo que el reflow es imposible y que el máximo alcanzable es zoom
+ un `invert`; esta decisión ejecuta ese máximo, sin reabrir el reflow.

**Decisión.** **Una sola palanca y todo el pintado en CSS.** `settings.js` resuelve el ajuste
`pdfPaper` (`auto` sigue al tema; si no, valor explícito) a un valor concreto y lo publica como
`data-pdf-paper` en `<html>`. Nadie más decide el papel. `pdf-reader.js` **no se toca**.

Debajo hay **dos mecanismos distintos**, y esa es la parte no obvia:
- **Tintes claros** (crema, sepia, gris) → capa en `multiply` (`.pdf-page::after`). Multiplicar solo
  puede **oscurecer**, que es exactamente lo que hace falta: papel blanco × crema = crema, y la tinta
  (ya negra) no se mueve.
- **Noche** → `invert(1) hue-rotate(180deg) contrast(0.88)` sobre los canvas. Un tinte **no sirve**:
  multiplicar por negro deja la página entera en negro, tinta incluida. Por eso «Noche» se presenta
  separada en la UI y no como un color más de la paleta.

**Porqué.**
1. **CSS y no rasterizado.** El cambio es instantáneo, no vuelve a pdf.js y no re-rasteriza nada, así
   que respeta ADR-019/025: el zoom sigue siendo compositor puro. La alternativa (`background` en
   `page.render`) obligaría a repintar **las dos capas** de cada página en cada cambio de color.
2. **El agente de visión sigue viendo la página real.** `capturePageImage`/`captureRegionImage` leen
   el canvas, que no se toca: teñir en CSS no contamina lo que se le manda al modelo. Con tinte al
   rasterizar, el modelo recibiría páginas sepia o en negativo. Hay un test que lo fija comparando
   la captura byte a byte entre papeles.
3. **Cero DOM nuevo por página.** El tinte es un `::after` del wrapper que ya existe, y solo se pinta
   cuando hay tinte (`display:none` por defecto): con papel blanco no se paga ni un contexto de mezcla.
4. **`hue-rotate` en noche.** Sin él, invertir gira el tono: un diagrama azul sale naranja. Con él,
   los colores se reconocen (verificado sobre el PDF del BOE: el logo sigue azul).
5. **`contrast(0.88)`.** Evita el par negro puro / blanco puro, que es agresivo en la sesión larga
   que es justo cuando se usa este modo.

**Consecuencias.**
- **Los subrayados conmutan de blend.** `.pdf-hl-group` usa `multiply`; sobre papel negro, color ×
  negro = negro y desaparecerían. En noche pasan a `screen`. Es una línea, pero sin ella el bug se
  reporta como "se me borraron los subrayados por la noche".
- **`.pdf-page` gana `isolation: isolate`**, para que el tinte y los subrayados se mezclen con el
  papel y entre sí, nunca con el fondo de la app ni con la sombra de la caja.
- **En noche las fotos salen en negativo.** El `hue-rotate` salva diagramas y texto de color; una
  fotografía o un escaneado no tiene arreglo barato. Es la contrapartida que PDF5 ya anticipaba, se
  asume a conciencia y **se avisa en la propia UI** bajo el selector.
- El ajuste es **global**, no por libro: es una preferencia de confort visual (como el brillo), no
  una propiedad del documento.
- `theme: 'system'` ahora reacciona **en caliente** a `prefers-color-scheme` (antes solo se leía al
  arrancar). Sin eso, `auto` no cumple lo que promete: quien lee de noche con el tema del sistema se
  quedaba con papel claro hasta recargar.

Tests en [`tests/pdf.spec.ts`](tests/pdf.spec.ts) (`PDF papel`): tinte solo en los claros, inversión
solo en noche, conmutación del blend de subrayados, captura de visión idéntica entre papeles, y
`auto` siguiendo al tema.

<a id="adr-027"></a>
## ADR-027 — Cola de llamadas al LLM: prioridad para lo interactivo, serialización solo donde hace falta · `ACEPTADA`

**Contexto.** nan rechaza peticiones concurrentes contra la misma key (devuelve "network error"),
así que `llm.js` serializaba **todas** las llamadas de la app con una cadena de promesas. Eso trajo
dos problemas. Uno menor: es un límite de UN proveedor aplicado a todos, y en OpenAI/Groq/OpenRouter
estábamos regalando paralelismo. Y uno grave: **el chat quedaba detrás de los trabajos en segundo
plano**. Un resumen es un map-reduce de muchas llamadas; preguntarle algo al agente durante esa
generación encolaba la pregunta detrás de **todos** los trozos pendientes.
[`jobs.js`](app/js/ai/jobs.js) promete *"puede seguir leyendo"*, y era cierto — pero el agente
quedaba inutilizable durante minutos, sin explicación visible. El propio código ya tenía el
argumento escrito: `transcribe` estaba fuera de la cola porque *"el usuario espera con el modal
delante"*. El chat es **la** interacción donde el usuario espera mirando.

**Decisión.** Una cola con **dos carriles** y un límite de concurrencia **por proveedor**.
- `INTERACTIVE` (por defecto) y `BACKGROUND` (`background: true` en las opciones de la llamada).
  Al liberarse un hueco se despacha primero el carril interactivo; FIFO dentro de cada carril.
- `maxConcurrent()` lee `concurrent` del preset del proveedor: declarado solo donde está
  verificado (OpenAI, OpenRouter, Groq). **Sin declarar → serializa**, que es el comportamiento
  que había: ningún proveedor BYOK personalizado puede empeorar con este cambio.
- `Jobs.start` pasa `background: true` al `run` de cada trabajo, y summary/mindmap/flashcards lo
  propagan a sus llamadas. Explícito en el sitio de la llamada, no un flag ambiental global.

**Porqué.**
1. **El default correcto es "interactivo".** Si alguien añade una ruta nueva y olvida marcarla, el
   fallo es que va rápida — no que el usuario se queda esperando. El fallo por omisión debe ser el
   benigno.
2. **No hay preempción, y está bien.** Una llamada en vuelo se termina (abortarla desperdicia
   tokens ya pagados y deja el artefacto a medias). Lo que se gana es no esperar a los trozos **que
   faltan**, que es donde estaba el minuto de espera.
3. **El paralelismo es del proveedor, no de la app.** Codificarlo en `PROVIDERS`, junto a
   `liteModel`, mantiene en un solo sitio lo que sabemos de cada uno.

**Consecuencias.** `queueState()` expone el estado para tests y diagnóstico. `transcribe` sigue
fuera de la cola por su propio motivo (documentado); en nan eso implica que transcribir durante una
generación puede chocar con el límite de concurrencia — es previo a este ADR y no lo empeora, pero
queda anotado. Tests en [`tests/llm.spec.ts`](tests/llm.spec.ts): el chat adelanta a dos trabajos
encolados antes que él, y un proveedor concurrente despacha en paralelo.

**Actualización 2026-08-02 — la premisa sobre nan ha caducado.** El contrato con el proveedor
([ADR-030](#adr-030)) mide 12/12 peticiones simultáneas correctas contra nan, en dos ejecuciones
independientes (2026-08-01 y 2026-08-02). "nan rechaza la concurrencia" era cierto cuando se
escribió esto y ya no lo es, así que su preset pasa a `concurrent: true`: el proveedor por defecto
—el de la demo y el de la mayoría de usuarios— deja de serializar y gana paralelismo real justo
donde se nota, en los map-reduce de resumen y mapa mental. El mecanismo del ADR no cambia; cambia
un dato sobre un proveedor, que es exactamente para lo que se escribió ADR-030. Si nan volviera a
rechazarla, el test lo dirá y se quita la bandera.

<a id="adr-028"></a>
## ADR-028 — El gate de la expansión de consulta lo decide el idioma · `ACEPTADA`

**Contexto.** [IA7](BACKLOG.md) expandía la consulta (HyDE-lite) solo cuando **no** se nombraba un
capítulo: si lo nombras, la intención ya es explícita. La fase F2 midió sobre el DDIA real que ese
criterio deja fuera el caso que importa. Mismo idioma (EN→EN): BM25 crudo ya recupera 6/6 a top-40 y
la expansión no mejora el recall (aunque por la unión tampoco lo empeora nunca). **Cruzado (ES→EN):
crudo 0/5 → con expansión 4/5.** Y el cruzado es el caso real del usuario: lee libros técnicos en
inglés y pregunta en español. El BACKLOG dejaba abierta la pregunta de si subir el gate al idioma.

**Decisión.** Sí. `QueryExpand.shouldExpand({ question, chapterNamed })` devuelve `true` **siempre**
que el idioma de la pregunta difiera del idioma del libro; si coinciden, se mantiene el criterio
anterior. La política vive en `query-expand.js` —es de IA7, no de `panel.js`, que solo comprueba sus
precondiciones (turno normal, con key, libro listo, sin fragmento adjunto).

**Porqué.** Cruzando idiomas BM25 no tiene **nada** que emparejar: da igual lo explícita que sea la
intención o que se nombre el capítulo, sin puente léxico no hay aciertos. El idioma no es una señal
más dentro del gate, es la que lo domina. Además la decisión es barata: `detectLang` es una
heurística de stopwords, y no podía ser otra cosa — decidir el idioma no puede costar una llamada al
LLM, porque justo sirve para decidir si merece la pena hacerla.

**Consecuencias.** `detectLang` se mueve de `flashcards.js` a
[`retrieval.js`](app/js/ai/retrieval.js) (ahora tiene dos consumidores, y quien sabe qué texto
tenemos es el índice); flashcards lo re-exporta por compatibilidad. Nuevo `Retrieval.indexLang()`,
cacheado por índice y medido sobre una **muestra repartida** del libro: las primeras páginas
(portada, créditos, cita inicial) mienten sobre el idioma del cuerpo. Sin libro indexado el gate cae
al criterio de siempre. Más llamadas de expansión en sesiones cruzadas — es el coste que la medición
justifica, y va con el modelo lite ([ADR-022](#adr-022)). Tests deterministas en
[`tests/query-gate.spec.ts`](tests/query-gate.spec.ts); el golden con modelo real sigue en
`retrieval-hyde.spec.ts` (@live).

<a id="adr-029"></a>
## ADR-029 — Probar un slot de modelo desde Ajustes · `ACEPTADA`

**Contexto.** Hay **cuatro** slots de modelo (principal, rápido, visión, transcripción) y los cuatro
son texto libre, porque en BYOK no siempre se pueden enumerar (`/models` existe, pero nan —el
proveedor por defecto— lo bloquea por CORS). Un id mal escrito no se nota al guardar: se nota mucho
después y en otro sitio. `hasVision()` solo comprueba que la cadena no esté vacía, así que un typo
deja "Explicar lo que veo" **aparentemente activado** y fallando en el momento de usarlo.

**Decisión.** Un botón **Probar** por slot. `LLM.probeModel({ kind, model, baseUrl, key })` hace la
llamada mínima **del tipo que le corresponde**: texto → `/chat/completions` con `max_tokens: 1`;
visión → el mismo endpoint con un PNG de 1×1; transcripción → `/audio/transcriptions` con un WAV de
silencio. Prueba con los valores **del formulario**, no con los guardados.

**Porqué.**
1. **Del tipo que le corresponde, o no prueba nada.** Verificar el slot de visión con una llamada de
   texto suelto no distingue un modelo multimodal de uno que no lo es — que es justo el error que se
   quiere cazar. Hay un test que falla si el probe de visión deja de mandar imagen.
2. **Antes de guardar.** Igual que `listModels`: la gracia es comprobar antes de comprometerse.
3. **"Vacío = automático" deja de ser una caja negra.** Al probar el modelo rápido en blanco, se
   resuelve el que se usaría de verdad (el `liteModel` del preset) y **se dice cuál es**.

**Consecuencias.** El probe va por el carril interactivo de [ADR-027](#adr-027), no fuera de la cola:
en nan una llamada suelta durante una generación chocaría con el límite de concurrencia. Un WAV de
silencio que transcribe a cadena vacía **es un éxito**: lo que se verifica es que la llamada no
revienta (endpoint, id de modelo y key), no el contenido. Tests en
[`tests/model-probe.spec.ts`](tests/model-probe.spec.ts).

<a id="adr-030"></a>
## ADR-030 — Contrato con el proveedor: un @live que afirma capacidades, no contenido · `ACEPTADA`

**Contexto.** Ya había dos niveles de test contra modelos reales: los `@live` (comportamiento del
producto: responder con citas, el ciclo Feynman, el golden de retrieval) y la batería `@eval`
(calidad de los artefactos con doble juez). Faltaba un tercero, y era el que fallaba en silencio:
**nadie verificaba las afirmaciones sobre el proveedor** que viven como comentarios en el código y
sobre las que se apoyan ADRs enteros — que nan rechaza concurrencia ([ADR-027](#adr-027)), que
`qwen3.6` soporta tools y es rápido ([ADR-022](#adr-022)), que `mimo-v2.5` interpreta imágenes, que
`/models` está bloqueado por CORS. El proveedor cambia y nuestros presets mienten sin que nada se
ponga rojo.

**Decisión.** `tests/provider-contract.spec.ts` (@live, `npm run test:provider`), con **una regla
que es la que lo hace viable: se afirman CAPACIDADES, nunca CONTENIDO.** Nada de "la respuesta
menciona X" — eso es flaky por construcción y además ya lo mide el juez de `@eval`. Aquí se afirma
"devolvió un `tool_call`", "aceptó una imagen", "el stream emitió deltas parseables". Seis
capacidades, unos segundos, céntimos. La salida no es un semáforo sino una **matriz** impresa y
volcada a `evals/runs/provider-contract.json`: el valor está en enterarse de *qué* ha cambiado.

**Porqué.**
1. **Sin esa regla, un test contra un modelo real es ruido rojo intermitente** y acaba desactivado.
   Afirmar capacidades lo hace estable sin renunciar a que sea real.
2. **Los tests que NO afirman son igual de útiles.** Concurrencia y `/models` solo anotan y avisan:
   fallar cuando el proveedor **mejora** sería absurdo.
3. **Sin `mode: 'serial'`.** Aborta el resto al primer fallo, y eso escondería el estado de las
   demás capacidades — justo lo contrario de una matriz. La ejecución ya es secuencial (un worker),
   que es lo único necesario para no dispararle peticiones a la vez a un proveedor que puede
   rechazarlas.

**Primer hallazgo, ya en la primera ejecución: nan ACEPTA concurrencia** (12/12 en 3 rondas de 4).
La premisa de [ADR-027](#adr-027) —"nan rechaza peticiones concurrentes a la misma key"— ya no se
sostiene, así que `concurrent: true` en su preset daría paralelismo gratis. **No se ha cambiado**:
afecta a todas las llamadas del proveedor por defecto y es una decisión de producto, no del test.
El test lo deja anotado en la matriz y avisa por consola.

**Segundo hallazgo, sobre nosotros mismos.** La primera versión del test de streaming daba 0 tokens
y parecía que el proveedor estaba roto. Lo roto era el test: `max_tokens: 16` a un modelo de
**razonamiento**, que se gasta el cupo entero pensando y no emite contenido visible. El repo ya lo
sabía (`mindmap.js` pide 5000 tokens "porque los modelos de razonamiento gastan miles de tokens
pensando antes del JSON"). Queda escrito en el test: es el error clásico al escribir pruebas contra
un modelo real.

**Consecuencias.** Fuera de `npm test` (cuesta dinero y red). Parametrizable por entorno
(`PROVIDER_BASE_URL`, `PROVIDER_MODEL`, `PROVIDER_LITE_MODEL`, `PROVIDER_VISION_MODEL`) para correr
el mismo contrato contra otro proveedor BYOK. Se apoya en `probeModel` y en los clientes reales de
`llm.js`, no en peticiones duplicadas — salvo el test de concurrencia, que llama a `fetch` a pelo
**a propósito**: la cola de ADR-027 serializaría justo lo que se quiere medir.

## ADR-031 — Tres fuentes de inferencia, saldo en dinero y el token Pro sale de la licencia · `PROPUESTA` (§1 superado por ADR-060)

**Contexto.** MON1 dejó el gateway (ADR-021) sirviendo una demo. MON3 añade una segunda forma de
pagar: **pago único** por las features premium (sync, biblioteca en todos los dispositivos,
flashcards, repaso, mapas) y **suscripción aparte** para que la inferencia la pongamos nosotros.
BYOK sigue siendo gratis y sin cupo. Son tres orígenes de inferencia sobre el mismo cliente, que
ya habla OpenAI-compatible contra una base URL configurable.

**Decisiones.**

1. **Dos productos separados, y se dice.** El pago único NO incluye inferencia; la suscripción NO
   incluye las features premium. Un coste recurrente no se financia con un pago único: el usuario
   que más usa el agente sería el que más pérdida genera, para siempre. El paywall de features
   declara explícitamente qué no incluye — el fallo caro aquí no es de código, es alguien pagando
   29 $ esperando que la IA funcione.

2. **La unidad de cuenta es DINERO, no llamadas.** `tokens.remaining` (llamadas) no sirve para un
   plan de pago: con el techo de entrada en 90K tokens, dos llamadas legítimas se diferencian en
   dos órdenes de magnitud. Pasa a `credits_remaining` en microcents de coste de proveedor.
   Reserva antes de llamar (entrada estimada + `max_tokens` al precio del alias) y liquidación al
   coste real al terminar: la reserva es lo que impide vaciar el saldo con llamadas simultáneas.
   El tier `demo` sigue contando llamadas — es un cupo de prueba, no una cuenta.

3. **Se mide también el streaming.** Hoy `real_output_tokens` solo existe en las llamadas de tools
   y visión: el chat, que es el grueso del gasto, no se mide (ADR-021 §5 devuelve el body sin
   parsear). Con `stream_options: {include_usage: true}` y un `TransformStream` que mira los chunks
   al pasar, se liquida en `ctx.waitUntil` sin bufferizar nada. La retención cero se mantiene: se
   lee el último chunk de `usage`, jamás el contenido.

4. **OpenRouter como backend de la suscripción, por la contabilidad — no por el catálogo.**
   Devuelve el coste real en dólares de cada generación, así que el saldo se lleva en dinero sin
   mantener una tabla de precios por modelo: cambiar el modelo detrás de `bookreader-fast` no
   descuadra nada. Créditos prepago = pérdida máxima acotada (un contrato directo te la enseña en
   la factura de fin de mes). Coste: ~5% al comprar créditos y precio de tarifa. A este volumen
   sale más barato que operar varios proveedores; cuando un modelo concreto domine el gasto, se
   mueve a contrato directo cambiando **una fila** de `ROUTING` (esa es toda la gracia de ADR-021 §3).
   **Condición**: `provider: { data_collection: 'deny' }` y sin fallback a proveedores que
   entrenan con los datos. Sin eso, lo que promete la landing es falso.

5. **El token Pro se emite contra la licencia, sin webhooks.** `POST /pro-token` recibe la license
   key, la valida **server-side** contra Polar y devuelve un `br-pro-…` ligado a ella (la columna
   `license_key` existe desde ADR-021), recargando el saldo si el periodo venció. No se duplica el
   estado de la suscripción y la revocación llega sola en la siguiente recarga. Un endpoint, cero
   infraestructura de webhooks.

6. **La UI elige FUENTE, no configuración.** Ajustes → Agente arranca con tres opciones excluyentes
   (demo · inferencia de BookReader · tu propia key) y el formulario técnico actual —base URL y los
   cuatro slots de modelo— se despliega **solo** bajo BYOK. Quien paga una suscripción no ve nunca
   "Base URL (endpoint OpenAI-compatible)". El catálogo del proveedor NO se expone en el plan de
   pago: dos o tres alias, que es lo que hace predecible el coste y lo que promete la app (elegimos
   nosotros el modelo bueno para leer). Quien quiera elegir tiene BYOK, gratis.

7. **El saldo se ve donde se gasta.** El gateway ya devuelve `X-Quota-Remaining` y **el cliente no
   lo lee** (no aparece en `app/js`): hoy el usuario se entera de que se acabó la demo cuando le
   falla una respuesta a medias. El medidor va en la cabecera del panel del agente, no solo en
   Ajustes, y en unidades que se entiendan ("~35 respuestas"), nunca en créditos ni tokens. Las
   acciones caras (resumen de libro, mapa mental: map-reduce de muchas llamadas) declaran su coste
   estimado antes de lanzarse.

8. **El 403 de cupo agotado es el momento de conversión.** Llega a mitad de una respuesta, que es
   justo cuando el usuario quiere seguir. El mensaje ofrece las dos salidas (suscribirse · poner
   tu key) y dice que lo escrito no se pierde. Hoy solo dice "añade tu propia key".

**Consecuencias.** BYOK no se penaliza nunca: es la credibilidad de todo el discurso de privacidad
y se anuncia como gratis para siempre. La app sigue leyéndose entera sin inferencia. Requiere
migración de D1 (`credits_remaining`, periodo de recarga) y precio por alias para la reserva previa;
los `daily_stats` que ya existen dan el coste real por usuario activo con el que poner precio a la
suscripción — ponerlo antes de medir sería inventárselo.

## ADR-032 — La demo se traspasa de dispositivo por enlace, no enseñando el token · `ACEPTADA`

**Contexto.** La demo se emite y se autoconfigura en el dispositivo donde se pulsa el botón, y
el token no se enseña nunca (ADR-021: el usuario no ve token ni URLs). Eso dejó un agujero: quien
prueba la app en el portátil y quiere seguir en el móvil **no puede**. Pedir otra demo allí
devuelve `demo_already_granted`, porque el gateway cuenta 1 demo por RED y día (ipBucket, /24 y
/64) y los dos dispositivos están en la misma wifi. La demo queda encerrada donde se emitió.

La salida obvia —enseñar el token para copiarlo— es justo la que ya nos costó un bug: pegado
suelto en "API key" contra el proveedor del desplegable, viaja a api.nan.builders y muere con
401. De ahí `gateway-repair.js` y `tests/demo-settings.spec.ts`.

**Decisiones.**
1. **Se traspasa la CONFIGURACIÓN, no la credencial.** Un enlace `#demo=br-…` lleva implícitos
   los tres campos (base URL, token, alias): el dispositivo que lo abre queda configurado entero.
   El token suelto no vale para nada sin los otros dos, que es exactamente el motivo por el que
   no se enseñaba.
2. **En el fragmento, no en la query.** El hash no se envía al servidor: el token no aparece en
   los logs de acceso de Pages ni del gateway. Y se **borra de la URL** (`replaceState`) antes de
   usarlo, para que no quede en el historial ni en un enlace que el usuario copie después.
3. **Validar antes de guardar**, contra un `GET /quota` nuevo que no consume cupo. Guardar a
   ciegas un enlace mal copiado dejaría la app pidiendo al gateway con una key que solo sabe
   devolver 401 — el mismo síntoma de siempre, otra vez. El endpoint devuelve también el alias
   y el cupo, así que el medidor existe antes de la primera pregunta.
4. **Se atiende en el arranque** (`app.js`), no en el panel del agente: el enlace se abre en
   frío. `llm.js` se trae con `import()` dinámico para no meterlo en el grafo de arranque por un
   caso que casi nunca ocurre.
5. **Solo para el token de la demo** (`canTransferDemo`). Una key BYOK jamás va en una URL.
6. **El modo manual enseña los tres campos juntos**, nunca el token solo.

**Consecuencias.** Riesgo aceptado: quien reenvíe el enlace regala su cupo. Es un token de 100
llamadas, revocable por SQL y sin dato personal alguno, y la UI lo dice. El cupo es del TOKEN,
así que los dispositivos comparten bolsa — también se dice, porque si no el segundo parece roto
cuando se agota. `GET /quota` sirve además para cualquier cliente que quiera pintar el medidor
sin gastar una llamada.

---

## ADR-033 — PDF: la unidad de ajuste es la mancha, no el papel · `ACEPTADA`

**Contexto.** Al ampliar un PDF para que el texto llenara la pantalla aparecía scroll horizontal, y
leyendo en vertical cualquier desvío del dedo o del trackpad descolocaba la columna de lado. La
petición que llegó fue "una opción para bloquear el scroll horizontal".

Pero el eje X no era el problema, era el **síntoma**. El zoom mínimo del lector era "página entera,
márgenes blancos incluidos": `ZOOM_MIN = 1` y `fitScale()` ajustaba el **ancho de papel**. Para que
la mancha llenara el ancho había que pasar de zoom 1, y a partir de ahí el contenido excede el
viewport **por construcción**. En un A4 con márgenes normales eso es ~25% de ancho tirado, que en
móvil es justo la diferencia entre leer y no leer.

**Decisión.** No se bloquea nada. Se añade un ajuste de ancho por libro —**Página** (papel) o
**Texto** (mancha)— y en «Texto» se recorta una **ventana horizontal** sobre la página. Con eso la
mancha llena el ancho **a zoom 1**, `scrollWidth === clientWidth`, y no queda eje que bloquear.

El recorte vive en el **layout**, igual que el zoom y por las mismas razones (ADR-025: el zoom es
compositor puro):

- `.pdf-page` → caja de ancho `fitw · cropW · zoom`. Es lo que se ve y lo que define el área de scroll.
- `.pdf-scaler` → **sigue siendo la página entera**, desplazada `-fitw · cropX · zoom`.

Que el sistema de coordenadas interno del scaler no cambie es lo que hace la decisión barata: el
parche de detalle, la capa de texto y el re-fit siguen midiendo en unidades fit exactamente igual.
Solo hay que sumar el desplazamiento donde el borde de la caja se cruza con el contenido — un
sumando en `renderDetail` y el mapeo de los overlays.

**Porqué así y no de las otras formas.**

1. **Recortar en vez de bloquear el eje.** Un candado congela el síntoma: te deja con una vista
   permanentemente descentrada, un modo más que mantener y —si se implementa restaurando
   `scrollLeft`— rompe `scrollIntoView`, o sea la búsqueda, el foco de teclado y los lectores de
   pantalla. Es un estado del que el usuario de teclado no puede salir. El recorte quita la causa.
2. **Uniforme para todo el documento, no por página.** Un recorte por página haría que la anchura
   bailara al pasar páginas en modo scroll. Se muestrean 8 páginas y se agrega por **percentil**
   (0.15 / 0.85), no por mínimo: una sola página a sangre —una portada, una lámina— no puede anular
   el recorte de las otras trescientas.
3. **Se mide sobre píxeles, no sobre la capa de texto.** Rasterizar la muestra a ~200 px de ancho y
   buscar la primera y la última columna con tinta funciona igual en un PDF digital, en uno
   **escaneado** (que no tiene capa de texto y con el método del texto no se recortaría nunca) y en
   uno con figuras. El umbral es **relativo a la mediana** de luminancia de la página: un escaneo
   sobre papel gris no es "todo tinta".
4. **Conservador por construcción, que es el escape.** Nunca se quita más de la mitad del ancho
   (`CROP_MIN_W`), así que una tabla más ancha que la mancha se sigue viendo casi entera; y el
   recorte se quita con un toque en «Página». No hace falta un escape por página.
5. **El tope de `fitScale` acota el ANCHO resultante, no la escala.** Acotando la escala, en una
   pantalla ancha —donde el tope ya mordía— el recorte no podía crecer para compensar y la página
   quedaba en una tira estrecha en el centro: pedías "ajustar al texto" y salía **más pequeño**. Sin
   recorte las dos formas son idénticas, así que el cambio no toca el comportamiento de «Página».
6. **Los subrayados se guardan en fracciones de PÁGINA COMPLETA**, no de la caja visible. El recorte
   es una preferencia que se puede quitar, cambiar o recalcular; un subrayado tiene que seguir sobre
   el mismo texto en cualquiera de esos estados. `fractionalFromRects` suma el recorte al capturar y
   `pdfRectToBox` lo resta al pintar (identidad cuando no hay recorte).
7. **Por libro, no por dispositivo.** El margen es una propiedad del PDF, no del aparato: sigue el
   precedente de `pdfMode` y viaja en el sync. El recorte **calculado** (`pdfCrop_*`) es dato
   derivado, idéntico en cualquier dispositivo y barato de rehacer: se cachea en local y **no** se
   sincroniza.

**Consecuencias.**
- Cambiar de ajuste **re-rasteriza** (cambia `fit`), a diferencia del zoom. Por eso pasa por
  `rerender()`, que ya sabe recolocarse en la página actual, y el botón se deshabilita mientras tanto.
- Al activar «Texto» el zoom vuelve a 1: el zoom que hubiera era el apaño para llenar el ancho, y
  dejarlo puesto amplía **sobre** el recorte y devuelve el scroll horizontal que veníamos a quitar.
- El primer «Texto» de un libro cuesta el muestreo (8 rasterizados de 200 px). Se cachea por libro.
- `.pdf-page` pasa a `overflow: hidden`: la caja es una ventana y lo que cae fuera hay que cortarlo.

---

## ADR-034 — PDF: el eje se decide por gesto, no con un candado · `ACEPTADA`

**Contexto.** ADR-033 quitó la causa del desvío lateral haciendo que la unidad de ajuste fuera la
mancha: con «Texto», a zoom 1, `scrollWidth === clientWidth` y no hay eje que descolocar. Lo que
ese ADR no cubre es el **zoom**. `layoutWrapper` da a la caja `fitw · cropW · zoom` y `ZOOM_MAX` es
6: quien amplía sobre el recorte —una tabla, un escaneo torcido, un PDF a dos columnas, uno donde
el recorte tocó su tope `CROP_MIN_W`— vuelve a tener recorrido horizontal por construcción, y con
él la deriva de lado al leer en vertical.

**Decisión.** Sigue sin haber candado. El eje se decide **por gesto**: al arrancar un arrastre (o
una ráfaga de rueda), si el recorrido es claramente vertical —`|dy| ≥ 1.5·|dx|` una vez recorridos
12 px— la componente X de **ese** gesto se ignora; el siguiente arrastre panea con total
normalidad. Vive en [`js/pdf-axis-lock.js`](js/pdf-axis-lock.js), lo instala `ensureZoomHandlers`.

**Porqué así y no de las otras formas.**

1. **Por gesto y no por modo.** Un candado persistente es lo que ADR-033 ya rechazó, y sigue siendo
   malo por la misma razón más una nueva: en móvil —sin rueda ni teclado— el dedo es el **único**
   modo de alcanzar lo que queda fuera del viewport; a zoom 4 un eje X bloqueado es una trampa. Un
   veredicto que muere con el gesto no deja nada fuera de alcance, no hay estado que recordar,
   sincronizar ni explicar, y no hay nada que anunciar en la UI.
2. **Reponer `scrollLeft`, y aun así no ser el candado.** `touch-action` se fija cuando el dedo baja
   y no se puede cambiar a mitad de gesto; el scroll táctil lo lleva el compositor. No hay forma
   declarativa de quitar un eje una vez empezado el arrastre, así que se deja scrollear nativo y se
   repone `scrollLeft` en el evento `scroll`. La objeción de ADR-033 a esa técnica —rompe
   `scrollIntoView`, la búsqueda, el foco de teclado— era contra un estado **permanente**: aquí solo
   hay reposición mientras el dedo está abajo (más la inercia), y fuera de eso `scrollIntoView`, el
   anclaje del zoom y el auto-desplazamiento de la selección mueven el eje X sin nada enfrente.
3. **El umbral es 12 px porque es el `MOVE_CANCEL` de `pdf-touch-select`.** Por debajo de eso el
   gesto todavía puede ser una pulsación larga (selección), no un scroll. Alinearlos hace que los
   dos módulos no puedan reclamar el mismo gesto; además se suelta el eje en cuanto un `touchmove`
   llega con `defaultPrevented` (pinch o selección: ahí no hay scroll nativo que gobernar).
4. **La inercia hereda el veredicto.** El fling sale de la velocidad de los últimos puntos del dedo,
   componente X incluida: soltar el eje en el `touchend` devolvería por la cola justo la deriva que
   se acaba de quitar. Se mantiene mientras sigan llegando eventos de scroll y se suelta tras 140 ms
   sin ellos — el mismo criterio de ráfaga que ya usa el zoom de rueda.
5. **El trackpad entra por el mismo sitio.** La queja original nombraba el dedo **y** el trackpad, y
   una ráfaga de `wheel` es el mismo gesto con otra entrada: se clasifica con los primeros deltas
   acumulados y se cierra por inactividad. `Ctrl/⌘+rueda` es zoom y queda fuera.
6. **Si no hay eje X, no hay nada que hacer.** La clasificación exige
   `scrollWidth - clientWidth > 1`, así que en el caso normal —zoom 1, con o sin recorte— el módulo
   no llega ni a bloquear: no compite con ADR-033, lo remata donde ADR-033 no llega.

**Consecuencias.**
- `setZoom` suelta el eje antes de anclar al foco: ancla moviendo `scrollLeft` a mano y con un
  veredicto vivo se repondría justo después.
- Con rueda se cuelan ~3 px de deriva antes de clasificar (el umbral se consume en scroll real). Con
  el dedo son 0: el *slop* táctil del navegador se come el arranque antes de que el compositor
  empiece a desplazar.
- Verificado con gestos **reales** del compositor (CDP `Input.synthesizeScrollGesture`), no solo con
  eventos sintéticos: un arrastre de −300 px con 45 px de deriva mueve 0 en X; uno lateral panea los
  300. La regresión de la suite emula el desplazamiento porque Playwright no simula el compositor.

---

## ADR-035 — Sin cobertura, el agente da pasajes; la prosa se encola · `ACEPTADA`

**Contexto.** «A veces leo sin cobertura —en un avión— y quiero seguir preguntándole cosas al
agente.» Hoy ese turno acaba en un error de red crudo.

La observación que abre la puerta: de las dos mitades de una respuesta, **solo una necesita red**.
ENCONTRAR el pasaje es local —`retrieval.js` es BM25 en el navegador, «cero API, cero coste»— y
REDACTARLO es lo que vive al otro lado de la conexión. Sin cobertura el agente no se queda mudo:
se queda **sin prosa**. Y el índice ya sobrevive al vuelo, porque la segmentación se cachea en
IndexedDB (`DB.saveSegmented`) al abrir el libro.

**Decisiones.**
1. **Respuesta degradada honesta, no simulada.** Sin red se muestran los pasajes que eligió el
   retrieval de ESE turno —los mismos que habrían ido al prompt— con sus anclas `[[aN]]`
   clicables, encabezados por «Sin conexión: no puedo redactarte una respuesta». No se inventa
   nada ni se disfraza de respuesta del agente.
2. **No entran en la ventana del modelo.** El mensaje se persiste con `offline: true` y
   `restoreChat` no lo mete en `history`: si entrara, el modelo leería esos pasajes como suyos y
   al turno siguiente hablaría de «mi respuesta anterior» sobre un texto que no escribió.
3. **Cola, no olvido.** La pregunta se guarda (`ai_offline_queue`, localStorage) y se responde de
   verdad al volver la conexión, disparada por `online` y por volver a la pestaña — en móvil el
   dispositivo reconecta con la pantalla apagada y `online` llega cuando nadie mira. Solo se vacía
   la cola de la conversación ACTIVA: responder en una que no está a la vista deja respuestas
   donde nadie las lee, y cada turno depende del libro cargado (índice, anclas, capítulo).
4. **`navigator.onLine` no es el único camino.** Miente en un sentido conocido (dice `true` con el
   wifi de un avión sin salida), así que un fallo de red a mitad de turno cae al mismo sitio. Un
   4xx/5xx del proveedor NO: ahí sí hay red y su mensaje es más útil que un puñado de pasajes.
5. **Preparar el vuelo.** «Preparar para sin conexión» genera y cachea el resumen del libro entero
   (artefacto en IndexedDB, legible offline desde el Studio). Es lo caro que no se puede improvisar
   a 10.000 metros; el índice ya estaba.

**Descartado: modelo local en el dispositivo.** La CSP lo permitiría (`wasm-unsafe-eval`,
`connect-src https:`), pero son 1-2 GB de pesos servidos desde Pages, se come la batería y un
modelo de 1-3B no hace `tool_call` fiable ni respeta las anclas de cita: degrada **el foso del
producto** (las citas) justo en el escenario donde nadie puede verificar nada. La variante sin
descarga —Gemini Nano vía Prompt API— es solo Chrome de escritorio: en un iPad en un avión, no
existe.

**Consecuencias.** Sin cobertura se puede seguir preguntando y se obtiene el libro, no un error.
El coste es explicar una respuesta de segunda clase, y por eso el encabezado es explícito. Queda
pendiente lo que no cubre: responder en conversaciones no activas exige abrir ese libro.

---

## ADR-036 — El MCP es un puente local de SOLO LECTURA, y vive en su propia carpeta · `ACEPTADA`

**Contexto.** P28: «¿se puede añadir un MCP para que Claude se conecte?». La opción fácil —un
`GET /highlights` en el Worker `workers/gateway`— obliga a **subir los datos del lector a un
servidor nuestro**, que es justo el modelo del que huye la arquitectura (ADR de sync, local-first).
La otra vía es leer lo que ya existe en el dispositivo del usuario.

**Decisión.** Un **servidor MCP local por stdio** en `mcp/`, con la app intacta: no se toca una
línea de `app/`, `index.html`, `sw.js` ni `css/`. Dos fuentes detrás de la misma interfaz —el
fichero de backup (F1) y el layout de sync en el proveedor, `manifest.json` + `settings.json` +
`books/<id>.json` (F2)— y **cero escritura**: F3 (crear nota o tarjeta) queda fuera hasta que haya
uso real.

**Porqué.** El layout del proveedor es un contrato que ya se mantiene por otro motivo (el sync), así
que leerlo no añade superficie de regresión al lector: si el MCP se rompe, el lector no se entera.
Y stdio no abre puertos ni publica nada: es un puente en la máquina del lector, con sus datos, bajo
su control. La tentación contraria —un endpoint en el Worker— convertiría una app sin servidor de
datos en una app con servidor de datos, que es la decisión que este ADR evita.

**Consecuencias.**
- El MCP **re-implementa la lectura del layout en Node**: los módulos de la app (`backup.js`,
  `layout.js`, `storage.js`) son de navegador (localStorage, DOM, IndexedDB) y no se pueden
  importar. El precio es duplicar la *forma* de los datos; el test de paridad entre las dos fuentes
  es la red que impide que se separen.
- Única dependencia directa: el **SDK oficial de MCP** (con su árbol transitivo, que incluye
  servidores HTTP que un stdio no usa). El precio de la conformidad del protocolo y de tener un
  cliente real en los tests; la alternativa era escribir JSON-RPC a mano.
- Las libretas viajan con `fieldKey` + etiqueta humanizada, no con el `label` de `templates.js`
  (tira de i18n y de plantillas del usuario: DOM y localStorage).
- F3 no existe, y cuando exista tendrá su propio ADR: el merge del sync fusiona por unión y exige
  `uid`, así que escribir no es «añadir un POST».

---

## ADR-037 — El `device_id` no sale por el MCP, ni siquiera dentro del registro de lectura · `ACEPTADA`

**Contexto.** `backup.js` excluye `ai_key`, `drive_refresh_token` y `device_id` del fichero que se
descarga, y `layout.js` hace lo mismo con los secretos. Pero el **layout de sync sí lleva el
identificador de cada equipo**: `settings.reading_days` es una lista de filas
`{ key: '<día>|<deviceId>', day, deviceId, updatedAt, books }` (P25 F3), y el `deviceId` está en el
campo **y dentro de `key`**.

`device_id` no es un dato inocuo: es la mitad de la clave con la que cada dispositivo escribe SUS
días de lectura. Si se clona, dos equipos escriben la misma fila, la partición por dispositivo se
deshace en silencio y **uno de los dos deja de contar**.

**Decisión.** `ai_key`, `drive_refresh_token` y `device_id` (en sus dos grafías) están en una lista
explícita en código (`mcp/src/redact.mjs`), no en una costumbre. Todo lo que devuelve una tool pasa
por `scrub()`, que las borra a cualquier profundidad, y los registros de lectura se proyectan a
`{ day, updatedAt, books }` (fuera `key` y `deviceId`). `reading_stats` **no ofrece desglose por
dispositivo**, y por eso tampoco puede preguntarse. `license`, `sync_state` y
`sync_schema_migrated` se vetan por el mismo criterio conservador: ninguna tool las necesita.

**Porqué.** El MCP habla con un modelo de lenguaje al que el lector ha dado acceso a SUS datos; un
identificador de dispositivo no es un dato del libro, es una capacidad de escritura disfrazada. Y la
defensa se pone **a la salida**: aunque algún día otro módulo meta una de esas claves en el backup o
en el layout, el MCP sigue sin devolverla.

**Consecuencias.** `reading_stats` no puede decir «desde qué equipo», que es justo lo que no debe
decir. Un test planta secretos en un backup y en un layout (manifest, settings, `local`, `meta`) y
comprueba que ninguna tool los devuelve, incluido el identificador literal buscado en la salida
entera. La app sigue excluyéndolos por su cuenta: son dos defensas, no una.

---

## ADR-038 — La fuente de Drive se prueba con proveedores simulados, y el OAuth interactivo no se implementa · `ACEPTADA`

**Contexto.** F2 necesita credenciales de Google que esta máquina no tiene, y el flujo OAuth de la
app (`sync/drive-auth.js`) es de navegador: PKCE con popup y un `redirect_uri` que apunta a
`auth/callback.html` **del origen de la app**. Un redirect a `http://localhost:<puerto>` no está
registrado en ese cliente OAuth: Google devolvería `redirect_uri_mismatch` a la primera.

**Decisión.** La fuente de Drive depende de una **interfaz de proveedor** (`{ read(path) }`) con
tres implementaciones: `google-drive` (el `appDataFolder` de verdad, mismas llamadas REST que la
app), `fs` (una carpeta con el layout exportado) y `memory` (tests). El **OAuth interactivo no se
implementa**: el camino es el *refresh token* que la app ya tiene, canjeado en el **mismo Worker de
Cloudflare** que usa `drive-auth.js`, que es quien custodia el `client_secret`.

**Porqué.** Un `--connect` que no puede funcionar —porque el `redirect_uri` no está registrado— es
peor que no tenerlo: promete algo que falla en el paso 1. Y el refresh token reutiliza la única vía
de confianza que ya existe, sin inventar un segundo cliente OAuth ni un segundo servidor que vería
los permisos del usuario.

**Consecuencias.**
- Para probarlo contra Drive real hay que copiar el refresh token a mano (documentado en el README,
  con `--refresh-token-file`) o probar con `--dir` sobre el layout copiado.
- **No se ha ejecutado ni una llamada real contra la API de Drive.** El doble de `fetch` de los
  tests reproduce la forma de la API (búsqueda por nombre, `alt=media`, `version` como etag,
  `nextPageToken`), no su comportamiento exacto: queda como riesgo residual declarado.
- Lo que sí queda probado sin credenciales: el layout completo, las cinco tools, la paridad con la
  fuente de backup, el reintento único tras un 401, el mapeo de errores y el canje del token.

---

## ADR-039 — Figuras desde la estructura del contenedor (operator list / zip), no OCR ni selección manual · `ACEPTADA`

**Contexto.** Para ocluir hay que UBICAR las figuras del libro. Tres caminos posibles: OCR o
detección visual sobre páginas renderizadas, que el usuario marque las figuras a mano, o leer la
estructura del contenedor.

**Decisión.** Leer la estructura. En **PDF**, detectar los objetos de imagen pintados en la
operator list de pdf.js ([`figures-pdf.js`](app/js/ai/figures-pdf.js)): el rectángulo de la figura
es el cuadrado unitario transformado por el CTM vigente. En **EPUB**, recorrer las referencias
`<img>`/`<image>` de los XHTML dentro del zip ([`figures-epub.js`](app/js/ai/figures-epub.js)).
Con el rect, render offscreen de solo las páginas con imágenes y recorte con la misma semántica de
`captureRegionImage` ([`visual-figures.js`](app/js/ai/visual-figures.js)).

**Porqué.** El experimento de grounding midió que las figuras del libro son **raster embebido, una
por página, sin capa de texto**: el OCR del PDF no aporta nada ahí, y la localización exigiría
visión píxel a píxel por página — la percepción que ya se paga una vez, y bien hecha, en el
grounding de la figura recortada. La operator list en cambio da el rect exacto, gratis y
determinista: validado contra pdf.js 3.11.174 real con el fixture `tests/test-figure.pdf` (rect
(120,300,480,525) → fraccional exacto, y vacío en la página sin imágenes). La selección manual no
escala a libro entero y le traslada al usuario la decisión de QUÉ figura vale — que es justo lo que
el paso pedagógico (regla de Mayer) hace mejor.

**Consecuencias.** Una figura vectorial dibujada a trazos (paths, sin objeto de imagen) no se
detecta; los filtros de lado/área descartan iconos y fondos a página completa; tope de 12 figuras
por libro. En EPUB solo se cubren `<img>`/`<image>` de los XHTML y las figuras no llevan página.
Ver [BACKLOG § P35](BACKLOG.md).

---

## ADR-040 — Dos modelos: la visión localiza, el texto enseña · `ACEPTADA`

**Contexto.** El pipeline necesita dos cosas de naturaleza distinta: (1) LEER la figura — etiquetas y
sus cajas — y (2) pedagogía: elegir qué ocluir, escribir las preguntas, generar el diagrama,
revisar el boceto. Un único modelo multimodal podría intentar ambas.

**Decisión.** Mantener la separación sobre el par `ai_vision_model` / `ai_model` que ya existía
(BYOK): el modelo de visión hace el grounding (prompt 1) y el modelo de texto hace el resto
(prompts 2–4). Sin UI nueva: es la configuración que ya tenía quien usaba «Explicar lo que veo»
(ADR-018).

**Porqué.** Medido, no asumido ([experimento de grounding](odd/tasks/tarjetas-visuales.md)):
`deepseek-v4-flash` como grounder devolvía labels correctos pero **cajas desplazadas
verticalmente**; `glm5.3-flash` clavó **52/52 etiquetas** verificadas por cross-check (recorte del
bbox → transcripción por otro modelo → coincide: mq 6/6, metrics 12/12, lbs 18/18, datastore
16/16, cero cajas fuera de límites). Y la pedagogía es el fuerte del modelo de texto principal
(EV3: deepseek se quedó como principal por fidelidad/pertinencia). Separar además acota el coste:
la visión corre una vez por figura, no por tarjeta.

**Consecuencias.** Las guardas del experimento viven en código ([`visual-cards.js`](app/js/ai/visual-cards.js)):
presupuesto de salida ≥4000 tokens en el grounding (el modelo de visión razona y con menos trunca
el JSON a mitad — con 1500 se truncaba), detección de truncamiento con reintento, parseo tolerante
(`balancedObjects`) y descarte de cajas degeneradas o fuera de la imagen con dedupe de labels.
Sin modelo de visión configurado la llamada falla con error explícito («No hay modelo de visión
configurado.»), no en silencio.

---

## ADR-041 — La tarjeta guarda `figureKey`, no la imagen en base64 · `ACEPTADA`

**Contexto.** Una tarjeta de oclusión necesita la figura. O la embebe (data URL dentro de la
tarjeta) o referencia un artefacto persistido.

**Decisión.** Referencia. La tarjeta trae `figureKey` (apunta al store `artifacts`, clave
`${bookId}:figures:...`) + `bbox`; la figura vive una vez por libro y se resuelve async al render.

**Porqué.** El sync manda los mazos completos: cada cambio LWW reescribe el fichero del mazo, así
que embeber un JPEG por tarjeta multiplicaría el payload en cada regeneración de bbox o
re-guardado — exactamente el tipo de carga que el sync de biblioteca ya aprendió a evitar
separando portadas de fichas (ADR-024). Una figura sirve hasta 3 oclusiones (tope del
prompt) y potencialmente varios mazos: una copia, N referencias. Y persistir dimensiones
(`width`/`height`) junto a la figura permite al grounding resolver el tamaño sin re-decodificar el
data URL (WU5c/5d).

**Consecuencias.** El render de la oclusión es asíncrono (montaje del overlay con guardia de
carrera); borrar figura es tombstone del artefacto y se propaga por sync; una tarjeta cuya figura
no está en este dispositivo degrada con placeholder, no con error.

---

## ADR-042 — Los campos visuales entran en la whitelist del merge LWW (`sameCard`) · `ACEPTADA`

**Contexto.** El sync de mazos resuelve conflictos por tarjeta con LWW guiado por `sameCard`
([`db.js`](app/js/ai/db.js)): si dos copias difieren solo en algo que `sameCard` no mira, se leen
como «iguales» y gana la copia con `updatedAt` mayor — aunque sea la vieja.

**Decisión.** Enumerar los campos visuales en `sameCard`: `figureKey`, `occludedLabel`, `bbox`,
`svg`, `answerNodeId`, `steps` — con normalización defensiva (bbox canónico `{x,y,w,h}` tanto si
llega como array del modelo como si llega canónico; ausente → `null`/`[]`).

**Porqué.** Regenerar el SVG, corregir un bbox o editar la rúbrica son exactamente los cambios que
esta feature produce, y fuera de la whitelist no se sellan: la copia vieja del otro dispositivo
los pisa en el próximo sync. Es la misma clase de fallo silencioso entre dispositivos que ya
mordió al repaso (el botón «Ver en el libro» muerto con mazos llegados por sync). La
normalización evita el ruido inverso: dos
representaciones del mismo rectángulo no deben leerse como cambio y re-sellar la tarjeta en cada
ciclo.

**Consecuencias.** Tests en [`tests/sync-decks.spec.ts`](tests/sync-decks.spec.ts). La lista es el
contrato: toda tarjeta futura con campos propios debe pasar por `sameCard` o el sync la corromperá
en silencio entre dispositivos.

---

## ADR-043 — Diagramas como SVG generado por código y re-validado en render, no imagen raster · `ACEPTADA`

**Contexto.** El tipo `diagram` necesita un dibujo con un nodo en blanco en el frente y resaltado
en el dorso (Paivio/Mayer: el aprendizaje verbal + visual y la coherencia del diagrama mueven la
aguja — d=1,39 y d=0,86 en las referencias de la spec). Había que elegir el formato de ese dibujo.

**Decisión.** SVG autocontenido generado por el modelo de texto (viewBox 720×180–280, clases
propias), validado por código AL generarse (parseo XML, `answerNodeId` presente, rechazo de
`<script>`, `on*=`) y OTRA VEZ en cada render ([`sanitizeSvg`](app/js/ai/visual-cards.js) desde
[`study.js`](app/js/ai/study.js): rechaza `script`, `on*`, `javascript:` y `foreignObject`). El
frente reemplaza en render el texto del nodo respuesta por «?»; el dorso lo muestra tal como lo
generó el modelo.

**Porqué.** El SVG es TEXTO: viaja dentro de la tarjeta por el sync sin binarios (ADR-041/042),
pesa una fracción de un raster y — lo decisivo — se puede AUDITAR con un parser. Una imagen
generada no se puede validar más allá de confiar: el LLM que la produjo podría haber escondido lo
que sea y la app no tendría cómo saberlo; el SVG malicioso se rechaza por estructura. Y la
pedagogía pide estados: el frente/dorso son una transformación de DOM sobre el mismo SVG (enmascarar
el nodo vs mostrarlo), no dos imágenes que mantener coherentes. La re-validación en render cubre
además el caso de una tarjeta vieja llegada por sync que ya no pasaría la validación actual.

**Consecuencias.** Un diagrama que no valida muestra placeholder silencioso — nunca markup crudo.
El tamaño queda acotado por `LIMITS.svg` y por CSS (max-height 240px). Los diagramas solo salen si
el concepto tiene estructura relacional; el gate lo decide el modelo y un `usable: false` no es un
fallo.

---

## ADR-044 — Reparación de mazos por título normalizado, con «título ambiguo nunca se adivina» · `ACEPTADA`

**Contexto.** Un mazo guarda el `bookId` con el que se creó y nunca lo actualizaba. La biblioteca
sí migra identidades (el id es el SHA-256 del fichero; los libros viejos conservan ids heredados
que `reconcile()` reconcilia al canónico), pero ese remapeo solo cubría subrayados y marcadores —
los mazos quedaban huérfanos: sus vencidas contaban en «Repasar hoy» y ninguna fila las alcanzaba.
La reparación por cadena de alias no basta sola: `computeAliases()` excluye a propósito los ids
heredados (los legacy los trata `purgeOrphans`), así que un mazo nacido bajo un id legacy no puede
enlazar por alias aunque su libro esté en la biblioteca.

**Decisión.** Doble camino. (1) **Matcher puro por título** (`matchDecksByTitle` en
[`deck-repair.js`](app/js/ai/deck-repair.js)): si el nombre del mazo normalizado (`normTitle`)
coincide con el título de EXACTAMENTE UN libro de la biblioteca, se propone reasignar; si hay dos
libros con el mismo título, no se propone nada — el mazo queda huérfano. (2) **Los mazos entran en
`reconcile()`** vía `DB.remapDecks` ([`aliases.js`](app/js/sync/aliases.js)): cuando el libro
migra de id, sus mazos lo siguen. La reparación por título corre además al arrancar
(`repairOrphanDecks`, idempotente) para los huérfanos históricos.

**Porqué.** El título es el único atributo que sobrevive a la pérdida de identidad: el mazo se
creó con el nombre del libro, y ese nombre sigue ahí aunque el registro del libro viejo ya no
exista. La regla de no adivinar no es timidez: reasignar a un libro equivocado silencia las
tarjetas (aparecen en el mazo de otro libro) peor que dejarlas visiblemente huérfanas — la
ambigüedad se resuelve A MANO en la pantalla «Mazos» («asignar a…» o borrar), donde el usuario ve
los candidatos. El matcher es puro y DOM-free a propósito: testeable fuera de la página y
reutilizable sin arrastrar interfaz.

**Consecuencias.** La reparación automática no cubre el caso de títulos duplicados ni de mazos
renombrados a mano — quedan en la sección «Mazos sin libro» esperando decisión humana, y así se
diseñó. `DB.remapDecks` sella `updatedAt` y avisa al sync, así que el remapeo se propaga entre
dispositivos. Tests en [`tests/deck-repair.spec.ts`](tests/deck-repair.spec.ts): heredado con
título único → reparado; ambiguo → intacto; correcto → intacto; idempotente.

---

## ADR-045 — El gestor de mazos vive en la biblioteca, no dentro del modal de flashcards · `ACEPTADA`

**Contexto.** Con los mazos huérfanos sobre la mesa había que decidir dónde vive su gestión. El
modal de flashcards era el sitio donde ya se editaba y borraba por tarjeta, pero está atado al
libro abierto (filtra por su `bookId`): un mazo huérfano —justo el que hay que reparar— no tiene
libro abierto que lo alcance, y por eso ninguna fila lo listaba.

**Decisión.** Una pantalla **«Mazos» en la biblioteca** ([`decks.js`](app/js/decks.js)), hermana
de Análisis (misma concha `.appset`, mismo arranque perezoso desde el rail), que enseña TODOS los
mazos agrupados por libro con los huérfanos en su propia sección, y concentra ahí la reparación
manual, el detalle por mazo y la creación a mano.

**Porqué.** Solo la vista de biblioteca puede ver la estantería completa: es la única que puede
cruzar todos los mazos contra todos los libros y detectar a los huérfanos — exactamente el
trabajo que este feature tenía que hacer. Poner el gestor dentro del modal habría hecho imposible
su caso de uso estrella, y además el hábito ya demostró que la biblioteca es su hogar: el chip
de repaso y «Repasar hoy» viven ahí, sin libro abierto ([P10](BACKLOG.md)). El modal queda como
está: generar desde el libro, que es lo que hace bien.

**Consecuencias.** El markup de la fila de tarjeta queda duplicado entre el modal y el gestor (la
extracción a un componente compartido está apuntada en [BACKLOG § P36](BACKLOG.md)); a cambio, la
pantalla reutiliza el patrón de Análisis sin UI nueva de cero. La entrada en el rail es perezosa
(`import('../decks.js')`) y los tres módulos van al precache del SW.

---

## ADR-046 — El gestor es read-mostly: helpers puros en `deck-manager.js`, persistencia solo en `DB` · `ACEPTADA`

**Contexto.** La pantalla «Mazos» necesita agrupar, resumir, validar y mutar tarjetas. La pregunta
de diseño era dónde vive esa lógica: repartida en el módulo de UI (como creció el modal de
flashcards) o separada de la persistencia.

**Decisión.** El gestor es **read-mostly con dos capas**: [`deck-manager.js`](app/js/ai/deck-manager.js)
concentra los helpers PUROS y sin DOM — agrupar por libro (resolviendo la cadena de alias
canónica), resumen por mazo (los cubos los calcula `Srs.deckStats`), validación y construcción de
tarjeta manual, y mutaciones que devuelven un mazo NUEVO sin tocar el original — mientras que toda
escritura en IndexedDB pasa por `DB.updateDeck`/`DB.deleteDeck`/`DB.remapDecks`; la pantalla
([`decks.js`](app/js/decks.js)) solo decide CUÁNDO guardar.

**Porqué.** La separación mantiene testable lo que decide el comportamiento (la agrupación, las
validaciones de tarjeta manual, el sellado de `updatedAt` para el merge por tarjeta) sin IndexedDB
ni página: 6 tests de [`tests/deck-manager.spec.ts`](tests/deck-manager.spec.ts) ejercen el
contrato completo en puro. Y respeta la arquitectura que ya existe: el sellado y el aviso al sync
viven en `DB` (donde están para TODOS los escritores, no solo este), y las mutaciones puras que
devuelven copia dejan al caller decidir el guardado — que es la única decisión con efecto real.
Ninguna función lanza: la entrada malformada se ignora, igual que en `deck-repair.js`.

**Consecuencias.** Un cambio en el esquema de persistencia no toca la lógica de la pantalla, y
viceversa. El coste es el doble salto (helper → caller → `DB`) en cada escritura, aceptado a
cambio del aislamiento. Las tarjetas visuales (`occlusion`, `diagram`, `drawing`) siguen naciendo
del generador (`visual-deck.js`): los tipos manuales son deliberadamente solo `basic` y `cloze`.

---

<a id="adr-047"></a>
## ADR-047 — Multi-tipo de texto: el total es un REPARTO entre tipos, no cupos por tipo · `ACEPTADA`

**Contexto.** El generador de texto era de un solo tipo por corrida: `cardsPrompt(count, type, …)`
lleva el tipo fijo y el mazo nace con ese `cardType`. Las familias visuales sí son multi-selección
porque cada una es una llamada aparte (`buildVisualCards`). Para permitir P→R **y** cloze a la vez
había que decidir qué significa el total pedido cuando hay dos tipos.

**Decisión.** El total es un **reparto entre los tipos elegidos**: por cada tipo corre una pasada
(map-reduce completo con `allocateCounts` por trozo y su déficit arrastrado) con **su cupo de la
mitad** — 10 tarjetas con basic + cloze son 5 y 5, no 10 y 10. El mazo queda
`cardType: 'mixed'` (ya soportado desde WU5e). Orden de pasadas estable: `basic`, `cloze`.

**Porqué.** Duplicar el total al marcar un segundo tipo sería una sorpresa de coste (la fase de
texto ya se multiplica por los tipos elegidos) y rompería la expectativa de «pedí 10». Los cupos
por tipo son predecibles y el deficit de una pasada se arrastra **dentro** de esa pasada, no entre
pasadas: forzar cupos cruzados para compensar una pasada que omitió reintroduciría el problema de
monotema que cazó EV1. Test fijado: con total 10 y ambos tipos, cada pasada pide 5
([tests/flashcards.spec.ts](tests/flashcards.spec.ts)).

**Consecuencias.** Si las pasadas «omiten» mucho (el arbitraje de ADR-048), el mazo sale corto:
el trabajo ya reporta `generated` vs `requested` y la UI lo dice — se acepta y se avisa, no se
fuerza. Coste y tiempo ≈ ×(tipos elegidos), avisado en la UI.

---

<a id="adr-048"></a>
## ADR-048 — El arbitraje de formato vive en cada pasada con anti-duplicados cruzados, no en un clasificador aparte ni un prompt mixto · `ACEPTADA`

**Contexto.** Con dos tipos activos había que decidir quién decide el formato de cada concepto.
Tres caminos: un prompt mixto que genere los dos formatos en una llamada, un clasificador previo
(una llamada que etiquete cada concepto con su formato), o una cláusula de arbitraje dentro de
cada pasada.

**Decisión.** **Cláusula de arbitraje en cada pasada** (`cardsPrompt`, `otherTypes`): la pasada
genera SOLO los conceptos cuyo formato natural es el suyo («si el concepto funciona mejor como
hueco, omitilo aquí: lo cubre la pasada de Cloze. No fuerces el formato sobre un concepto que no
le sienta»). La cláusula entra al prompt **solo con dos o más tipos de texto** — con un solo tipo
el prompt queda byte-idéntico. La segunda pasada recibe los frentes de la primera como
`prevFronts` (el mecanismo anti-duplicados que ya existía contra el mazo), acumulados entre
pasadas.

**Porqué.** No añade ninguna llamada pagada (el clasificador sería una llamada entera más por
trozo, y encima con juicio menos informado — no ve cómo salen las tarjetas). El prompt mixto
rompería la sintaxis por tipo (la de cloze es estricta) y los cupos por tipo de ADR-047. Y
`prevFronts` es gratis: sin él, el arbitraje podría producir el mismo concepto en los dos
formatos, que es exactamente el fallo que la dualidad introduce. La condición «solo con 2+
tipos» es lo que hace demostrable el no-regresión del EV5 (ADR-050): si el camino de un tipo
no cambia de bytes, cualquier diferencia medida no puede venir de la cláusula.

**Consecuencias.** El camino multi-tipo NO queda medido por la batería del eval (conduce el modal
con la selección por defecto) — hueco declarado en [BACKLOG § P37](BACKLOG.md). Si las pasadas
omiten mucho, el mazo sale corto (ADR-047). Tests: la cláusula nombra al otro tipo con dos tipos y
NO aparece con uno; los frentes de la primera pasada llegan a la segunda
([tests/flashcards.spec.ts](tests/flashcards.spec.ts)).

---

<a id="adr-049"></a>
## ADR-049 — El plan por capítulo se valida DETERMINISTAMENTE en código con fallback proporcional; el agente sugiere, no decide · `ACEPTADA`

**Contexto.** El reparto proporcional de tarjetas por tokens (`allocateCounts`) existía pero era
invisible. La spec pidió que el agente propusiera cuántas tarjetas merece cada capítulo, editable
y con generación por capítulo. La respuesta del modelo es texto libre sobre un contrato JSON:
nombres que pueden no existir, números que pueden concentrar todo en un capítulo, sumas que no
cuadran.

**Decisión.** Un planificador con **prompt nuevo** (no toca prompts existentes:
[card-plan.js](app/js/ai/card-plan.js)) que ve títulos, tamaños y una muestra corta por capítulo —
estructura, no contenido profundo— y entrega `{"chapters":[{name,cards,reason}],"total"}`. La
**validación es código, no prompt** (`validatePlan`): nombres que no existen (comparados con
`normalizeText`) o duplicados se descartan y se avisan; `cards` entero ≥ 0; tope por capítulo de
`max(1, 3 × su reparto proporcional)`; cada capítulo con contenido recibe al menos 1; los no
mencionados toman su proporcional; y la suma se normaliza EXACTAMENTE al total pedido. Si la
respuesta no valida → 1 reintento → **fallback al reparto proporcional** (criterio espejo de
`allocateCounts`): nunca bloquea la generación. El plan llega editable (tabla capítulo → N +
motivo, total vivo, coste en llamadas: capítulos × tipos) y «Generar» corre un trabajo `Jobs` por
capítulo que fusiona en un mazo por capítulo (mismo `mergeInto` por scope+tipo; si no hay mazo, lo
crea con el título del capítulo).

**Porqué.** El plan del agente es una **sugerencia** que el lector edita — tratarlo como autoridad
pondría la generación rehén de un JSON caprichoso. La validación determinista es lo único
testeable sin red (14 tests con `fetch` stubbeado en
[tests/card-plan.spec.ts](tests/card-plan.spec.ts)) y el fallback garantiza que el peor caso del
modelo sea «reparto proporcional como siempre», no un bloqueo — una regresión frente a lo que ya
había. El tope de 3× evita que el agente concentre el mazo en un capítulo; el mínimo de 1 ejecuta
en código el contrato del prompt.

**Consecuencias.** Tope de **12 capítulos con generación en una corrida** (`MAX_PLAN_CHAPTERS`;
libro grande = demasiadas llamadas pagas; el resto queda para una segunda pasada —
[BACKLOG § P37](BACKLOG.md)). Los ajustes y descartes del validador se informan como notas, no en
silencio. Progreso `i/n` por capítulo y resumen `generated`/`requested`; un capítulo fallido no
tira el resto. La UI del plan solo aparece con alcance de libro entero (6 tests en
[tests/card-plan-ui.spec.ts](tests/card-plan-ui.spec.ts)).

---

<a id="adr-050"></a>
## ADR-050 — EV5: el baseline se mide ANTES de tocar un prompt, y el camino de un solo tipo queda byte-idéntico · `ACEPTADA`

**Contexto.** La cláusula de arbitraje (ADR-048) modifica `cardsPrompt`, un prompt medido por la
batería de evals. La regla del repo ([docs/EVALS.md § EV5](docs/EVALS.md)) es que todo ítem que
toque la calidad del agente abre con contrato y baseline **antes** de la primera línea de código:
sin baseline previo, una mejora de +0,3 y el ruido del juez (±0,5 medido en EV2) son
indistinguibles.

**Decisión.** El contrato EV5 se escribió y el baseline se midió **antes de implementar** (run
`2026-09-29-12-18-deepseek-v4-flash`, juez `glm5.3-flash`; golden IA7 saltado por falta de
fixture): p1-estudiante 4,8/4,8/4,6 con cobertura 6/9 y p4-noficcion 4,3/4,7/4,3 con 7/8, 15
tarjetas · 15 anclas válidas · 0 duplicados en ambas, y **2/17 presupuestos ya rotos antes de
tocar nada** (preexistentes, fuera de alcance: la vara era no empeorarlos). Regla dura: la
cláusula de arbitraje solo entra al prompt con dos o más tipos de texto, así que **el prompt de
un solo tipo queda byte-idéntico**. Cierre con dos corridas (mismo generador, mismo juez): checks
deterministas idénticos, diferencias del juez dentro del ruido de una corrida y **17/17
presupuestos dentro**. Hueco declarado: la batería conduce el modal con la selección por defecto,
así que el camino multi-tipo no queda medido ([BACKLOG § P37](BACKLOG.md)).

**Porqué.** La identidad byte a byte convierte el «deterministas idénticos entre corridas» de una
coincidencia en una **prueba**: si el camino de un tipo no cambia ni un byte, cualquier diferencia
medida no puede venir de este feature. Y medir primero es lo que separó «sin regresión» de «creo
que no rompí nada»: la vara fue un número con nombre de run, no una impresión. El cierre también
obligó a elegir juez con medición (no con gusto): `mimo-v2.5` responde 401 con la key disponible;
`deepseek-v4-flash` como juez es el propio generador y no respeta el esquema (omitió `utilidad`,
typo `pertinidad_citas` → métricas `NaN` que EV5 cuenta como rotas, gates en rojo permanente);
`glm5.3-flash` completó el esquema en ambas baterías y es neutral — es el default, y
`EVAL_JUDGE` sigue permitiendo otro. Los números solo son comparables entre corridas con el MISMO
juez.

**Consecuencias.** Los presupuestos rotos del baseline (p1·cards.utilidad, p4·chat.honestidad) y
el gate de densidad de infografía siguen siendo deuda preexistente, no de este feature. El hueco
declarado vive como ítem en [BACKLOG § P37](BACKLOG.md) (check determinista de una corrida de dos
tipos: ambos formatos con huecos cloze válidos). Contrato y cierre completos, con tablas, en
[`odd/tasks/multi-tipo-y-plan-capitulos.md`](odd/tasks/multi-tipo-y-plan-capitulos.md).

---

## ADR-051 — Sin clave, la demo se pide sola al usar el agente (no al cargar la página) · `ACEPTADA`

**Contexto.** Onboarding desde cero: quien abría BookReader sin API key tenía un paso «Configura
tu clave de IA» en Primeros pasos, y cada acción del agente le mandaba a Ajustes con «Introduce
tu API key primero». La demo existía (ADR-021) pero detrás de un botón en Ajustes → Agente.

**Decisión.** `LLM.ensureKey()` pide la demo cuando hace falta y no hay clave. Se llama al
**abrir el panel** (la intención de usar el agente) y en cada puerta que antes exigía clave
(enviar, acciones rápidas, visión, resumen, mapa, tarjetas, infografía, Feynman). Las peticiones
concurrentes comparten una; un fallo se recuerda **hasta mañana** y solo entonces se manda a
Ajustes, con el motivo. Primeros pasos queda en dos pasos (importar, dar un objetivo) y una nota.

**Porqué no al cargar la página.** El gateway da una demo por red y día y tiene un disyuntor de
emisión diaria: pedirla en cada visita que nunca toca el agente gastaría el cupo global y la
demo de esa red (quien vuelve mañana desde la misma wifi se la encontraría gastada).

**Consecuencias.**
- Un navegador automatizado (`navigator.webdriver`) no la pide salvo `bookreader_demo_auto_webdriver`:
  si no, cada test que abre el agente sin clave gastaría una demo real de producción.
- La licencia Pro no cambia nada aquí: desbloquea funciones, no trae inferencia (ADR de MON3), así
  que «sin clave» es la única condición.

## ADR-052 — Diagramas en el chat: el modelo escribe Mermaid y la app lo dibuja · `ACEPTADA`

**Contexto.** El prompt del chat prohibía dibujar («NUNCA dibujes diagramas… con ASCII») sin dar
alternativa: ante «explícame las limitaciones de TCP con un diagrama» el agente se disculpaba y
daba una lista. Las tablas no tenían ese problema: el modelo escribe Markdown y la app lo pinta.

**Decisión.** Lo mismo para los diagramas: el modelo escribe un bloque ```mermaid y
`js/ai/diagram.js` lo convierte en SVG (marcador en `markdown.js` + carga perezosa, el patrón
de las fórmulas). Solo `sequenceDiagram`, `flowchart` y `timeline`: los que se leen en un móvil.
Las citas `[[aN]]` salen del bloque y se pintan como chips debajo. Si algo falla, queda el código.

**Alternativas descartadas.**
- *Motor propio con un JSON propio*: el mejor control de estilo y móvil, pero hay que enseñar el
  formato en cada prompt (DeepSeek es el que más falla con formatos nuevos) y colocar nodos de un
  flujo sin cruces es la parte cara.
- *SVG escrito por el modelo*: muchos tokens y textos que se pisan con modelos pequeños.
- *Mermaid completo*: 24 MB en npm; la build IIFE son 5,5 MB. Se vendoriza la build ESM
  recortada a los módulos de los tres tipos (~1 MB, ~300 KB gzip) con `layout: 'dagre'`
  (sin él baja ELK, +1,6 MB). Un tipo no vendorizado se queda como código, a propósito.

**Seguridad.** Lo escribe un modelo: `securityLevel: 'strict'`, `htmlLabels: false` (con HTML,
`A["<img src=…>"]` dejaba una `<img>` real que pediría una URL externa) y una limpieza propia del
SVG (sin `img`, `a`, `on*` ni `href` externos). Lo cubre `tests/diagram.spec.ts`.

**Criterio de revisión.** Los evals miden si las preguntas de diagrama traen uno y si se pinta
(`check.mjs`: gate ≥90%). Si con el modelo principal falla más del 10% de los bloques, o el estilo
desentona en el uso real, se sustituye el dibujo por un motor propio para esos tres tipos
**conservando la sintaxis Mermaid** que el modelo ya escribe.

## ADR-053 — Compartir por enlace: el dossier pasa por un servidor nuestro, pero cifrado de extremo a extremo · `ACEPTADA`

**Contexto.** P24 compartía una estantería como fichero `.bookreader`. Por WhatsApp llega un ZIP que
hay que guardar y subir a mano: ni Android ni iOS dejan a una PWA abrir un fichero con un toque. Un
enlace sí se abre con un toque en cualquier móvil, y es lo que hace que una biblioteca compartida
circule (viralidad, 2026-10-04). Pero un enlace necesita que el paquete esté en algún sitio, y la
app tenía un principio: los datos del lector no pasan por un servidor nuestro.

**Decisión.** Un Worker propio, `workers/share`, con R2 detrás, separado del gateway de IA.
- El dossier se **cifra en el navegador del emisor** (AES-GCM 256, clave aleatoria por enlace). Se
  sube solo el texto cifrado. La clave va en el **fragmento** del enlace
  (`/app/#d=<id>.<clave>`), que el navegador no envía nunca: el servidor guarda bytes que no puede
  leer, y ni siquiera ve títulos, autores ni cuántos libros hay.
- Id de 128 bits aleatorios; sin cuentas ni listados. Caduca a los **7 días** (410 al descargar lo
  caducado y purga diaria por cron). Quien sube recibe un token para revocarlo (se guarda su hash).
- Subida anónima con **límite por IP** (10/min) y **tope de 100 MB** (el del cuerpo de petición de
  Workers). Si con libros se pasa, la app ofrece el enlace sin libros o el fichero.
- Los **libros van** si caben (por fichero ya viajaban por defecto, a petición del dueño). Pasan 7
  días por nuestro almacenamiento, cifrados e ilegibles para nosotros.
- El fichero sigue como alternativa en el mismo diálogo (sin red, o para quien no quiera servidor).
- **Nunca pagar.** R2 cobra al pasar de 10 GB, 1 M de operaciones de clase A o 10 M de clase B al
  mes. Un D1 lleva la cuenta (cada enlace con su tamaño y un contador mensual de operaciones) y el
  Worker se niega **al 80 %** (8 GB, 800 k, 8 M): reserva en D1 con un `INSERT` condicionado antes
  de tocar R2, y responde 507/503 al llegar. La purga lee de D1 en vez de listar R2 (listar es
  clase A). Si D1 falla, 503: nunca R2 a ciegas. D1 y Workers del plan gratuito no cobran (al pasar
  su límite, fallan). La app, ante el tope, ofrece mandar el fichero. `npm run share:usage` enseña
  el gasto frente a lo gratis; el cron diario lo deja en los logs con `alert: true` desde el 80 % del
  tope. *(20-dic-2026: lo gratis es por cuenta; el tope de espacio baja a 4 GiB para repartirlo con
  `sync`. Ver la enmienda de ADR-056.)*

- **Administrar los enlaces** (2026-10-05). Quien crea un enlace guarda su `deleteToken` y la
  URL (con la clave) en sus ajustes; viajan en `settings.json` a **su** Drive como el resto de sus
  datos, fusionados por unión y con marca de retirado, así que puede copiarlos o retirarlos desde
  cualquiera de sus dispositivos (Ajustes → Datos → Enlaces compartidos). El servidor cuenta las
  **aperturas** de cada enlace (solo el número; ni quién ni desde dónde) y solo se las enseña a
  quien presenta el token.

**Por qué es compatible con el principio.** Lo que el principio protege es que no podamos leer ni
perfilar lo que el lector hace. Con la clave en el fragmento no podemos; guardamos un blob opaco que
desaparece solo. No guardamos IP (solo cuenta para el límite).

**Alternativas.** Drive de quien comparte (sin servidor nuestro, pero solo vale a quien tiene Drive
y pelea con ficheros grandes; queda para una estantería «viva»). Todo en el enlace (solo cabe algo
pequeño; WhatsApp rompe enlaces enormes). Sin cifrar (más simple, inaceptable).

**Riesgo aceptado.** Una reclamación de copyright sobre un libro compartido apunta a un enlace
nuestro, aunque no podamos ver qué contiene; la caducidad corta y la revocación lo acotan.

## ADR-054 — WebMCP: BookReader se ofrece como herramienta de solo lectura a agentes del navegador, apagado por defecto · `ACEPTADA`

**Contexto.** Queremos la mejor integración entre lectura y bases de conocimiento (Obsidian…).
WebMCP (borrador del W3C CG; Chrome tras opción experimental / origin trial, 2026) deja que una
página declare herramientas que un agente del navegador llama. Hoy ningún agente de uso general lo
consume (Gemini en Chrome, anunciado) y la API ya cambió de sitio (`navigator` → `document`).

**Decisión.** Capa experimental y barata, no la base de la integración: `app/js/webmcp.js` registra
cinco herramientas de **solo lectura** (`list_books`, `get_highlights`, `get_notebook`,
`search_book`, `export_markdown`) que leen los datos locales de la pestaña. Solo si el navegador lo
trae **y** el usuario lo activa (Ajustes → Aplicación; el interruptor no aparece donde no hay
soporte). Libro por id o por título; si es ambiguo, error con candidatos. La integración de verdad
con Obsidian va por vías estables (exportación Markdown, carpeta del vault, `obsidian://`) y, para
agentes de escritorio, por el MCP local (ADR-036), que ahora también acepta el libro por título.

**Por qué apagado.** Exponer la biblioteca a un agente es una decisión del lector; el modelo de
amenaza de WebMCP incluye inyección de prompts y agentes engañados.

## ADR-055 — El tema vive en DOS sitios: Ajustes generales → Aplicación y los ajustes de lectura · `ACEPTADA`

**Contexto.** El tema tiñe toda la app (`data-theme` en `<html>` y tokens de `themes.css`:
estantería, análisis, panel del agente, ajustes; hasta el `theme-color` de la PWA), pero el
único selector estaba en los ajustes de lectura (`#reading-pop`), que solo existen con un libro
abierto. La decisión de «Ajustes generales» (BACKLOG) excluyó el tema por vivir en la sidebar
contextual — y así quedó atrapado: desde la estantería no se podía poner la app en noche.

**Decisión.** Enmienda parcial, no revocación. El tema es el único ajuste de la sidebar de
lectura que ES apariencia global de la app, así que se expone en **Ajustes generales →
Aplicación** (junto al idioma, su misma familia) **y** se conserva el acceso rápido en los
ajustes de lectura: cambiar a noche mientras se lee es un gesto contextual que no debe exigir
abrir ajustes generales. Una sola fuente de verdad (`settings.js`): `set()` persiste y
`applySettings()` sincroniza el estado activo de todos los `.theme-btn` del documento. Los
demás ajustes de lectura (fuente, ancho, papel, brillo, luz nocturna) siguen siendo solo
contextuales: dependen del libro, el tema no.

## ADR-056 — Sync de BookReader: sync gestionado dentro de la suscripción, con el patrón de compartir · `ACEPTADA` (A/B → A y Drive gratis en ADR-060)

**Contexto.** Hoy el sync es Pro (pago único) y va contra el Google Drive del propio usuario (P7,
ADR-024). Funciona, pero pide una cuenta de Google y pelea con los límites de Drive: el N+1 de
`files.list` del BACKLOG y los libros de más de 50 MB que no suben. La suscripción de ADR-031 ya
pone la inferencia (vía nan en la prueba gratuita). La propuesta es que **también ponga el sync**:
sin Drive, sin configurar nada, «simplemente funciona». La duda de partida (2026-10-13) era si
puede ir sobre lo mismo que compartir por enlace (`workers/share`, ADR-053).

**Decisión (propuesta).** Sí al **patrón**, no al mismo Worker.

1. **Worker y bucket propios: `workers/sync` con R2 `bookreader-sync` y D1 `bookreader-sync`.** De
   `share` se copia el código y las reglas: R2 detrás de un Worker, la cuenta de uso en D1 (R2 no
   la da barata), reserva antes de escribir, **nunca listar R2**, retención cero en los logs. Pero
   va separado, para que un sync lleno no tumbe los enlaces (ni al revés) y cada gasto se vea por su
   lado (`npm run sync:usage`, hermano de `share:usage`).

2. **Va en la suscripción, no en el pago único.** Es lo que ya decide ADR-031 §1: un coste recurrente
   no se financia con un pago único. El sync por Drive se queda en Pro: no nos cuesta nada y es el
   discurso BYOS. Quedan tres salidas: sin sync (gratis) · Drive (Pro) · Sync de BookReader
   (suscripción).

3. **Identidad: la licencia, sin cuentas.** Igual que el token Pro (ADR-031 §5): `POST /sync-token`
   recibe la license key, la valida **server-side** contra Polar y devuelve un token `br-sync-…`. El
   espacio del usuario en R2 es `u/<hash(license_key)>/…`. Cuando la suscripción caduca, el token
   deja de renovarse: los datos se pueden **leer y exportar** durante 30 días y después se purgan
   (y se avisa antes).

4. **Cifrado de extremo a extremo con una clave que NO sale de la licencia.** La license key llega
   al servidor, así que una clave derivada de ella la podríamos descifrar nosotros. La clave de sync
   es aleatoria, se genera en el primer dispositivo y pasa a los demás con un **enlace de
   emparejamiento**, con la clave en el fragmento (`#pair=…`): el mismo truco que compartir (ADR-053)
   y que el traspaso de la demo (ADR-032). Para no perderla, se ofrece guardarla como **frase de
   recuperación** (o en un fichero). **Riesgo aceptado y dicho en la UI:** quien pierde todos sus
   dispositivos y la frase pierde lo sincronizado. Es el precio de que no podamos leerlo.

5. **Un proveedor más en el motor: `BookReaderProvider`.** Implementa la interfaz de `SYNC_PLAN.md`
   (`list`/`read`/`write` con `ifMatch`/`remove`, más `readBinary`/`writeBinary`). El `ifMatch` se
   hace con las **escrituras condicionadas de R2** (`onlyIf` por etag), y un 412 vuelve al motor como
   ya hace con Drive. `list` **no** lista R2 (listar es clase A): el Worker responde desde el índice
   en D1 (path, etag, tamaño, fecha), que además da la cuota por usuario sin coste.
   **Prerrequisito:** hoy el motor no es agnóstico. `engine.js`, `blobs.js` y `recovery.js` importan
   `drive-provider.js` directamente (unas 26 llamadas `Drive.*`). Hay que pasarlos a un proveedor
   activo antes de escribir el segundo, y eso también deja hecho el camino de WebDAV.

6. **Historial de versiones.** `recovery.js` usa las revisiones de Drive, y R2 no tiene versiones. El
   Worker guarda las **N últimas versiones** de `settings.json` y de cada `books/<id>.json`
   (`…/v/<ts>`, apuntadas en D1). Ocupan KB, cuentan contra la cuota del usuario y se purgan por
   antigüedad.

7. **Cuotas por usuario, no solo del servicio.** Cada licencia tiene un tope de almacenamiento (datos
   + versiones + libros) y un límite de escrituras por minuto (el motor ya agrupa los pushes con
   debounce de 4 s). Al tope, el sync de **datos** sigue y los **libros** dejan de subir, con el
   motivo a la vista (la lección del BACKLOG de P7: «Solo notas» sin decir por qué).

**❓ La decisión abierta: «nunca pagar» frente a un servicio de pago.** ADR-053 se niega al 80 % de lo
gratis de R2, y en algo gratuito y viral es lo correcto: el enlace falla y se ofrece el fichero. En
un servicio de pago, llegar al tope significa que **el sync de un cliente que paga deja de
funcionar**. Dos opciones:

- **(A) Se paga R2 pasado lo gratis, y lo pagan los suscriptores.** Los topes globales pasan a ser una
  alarma (aviso al 50 % y al 80 %, como el cron de `share`) más un tope de gasto alto como seguro, y
  lo que manda son las cuotas por usuario. R2 cuesta unos 0,015 $/GB-mes, 4,50 $ por millón de
  escrituras y 0,36 $ por millón de lecturas, sin coste de salida. Un usuario con 2 GB de libros
  cuesta unos 0,03 $ al mes: es ruido frente a cualquier precio de suscripción. **Recomendada.**
- **(B) También dentro de lo gratis, siempre.** Solo cabe si el sync gestionado se limita a los
  **datos pequeños** (anotaciones, progreso, artefactos, flashcards: KB por usuario) y los libros
  siguen por Drive. Techo aproximado: unas 50 escrituras al día por usuario activo dan el tope de
  800 k al mes hacia los **500 usuarios activos**. Los 8 GB no son el límite para los datos, pero sí
  lo serían con libros (unos 100 usuarios con biblioteca).

**Dependencias.** MON2 en producción: Polar sigue **simulado**, y sin licencias reales no hay a
quién emitir el token. La suscripción de ADR-031 (también `PROPUESTA`), con su precio puesto **tras
medir** el coste de inferencia por usuario activo. Este ADR solo añade una línea de coste más
pequeña a esa cuenta.

**Implementación (2026-10-19, MON4 F0–F5).** Lo que cambió al escribirlo, y por qué:

- **Escrituras sobre claves inmutables y CAS en D1, no `onlyIf` de R2.** Cada PUT va a una clave
  nueva (`u/<usuario>/<ruta>/<id>`) y luego se mueve el puntero en D1 con un `UPDATE … WHERE etag =`
  lo leído. El `If-Match` es atómico igual, pero además quien lee nunca ve un objeto a medio
  escribir, el perdedor de una carrera se limpia borrando su clave (gratis), y las versiones del §6
  salen sin copiar nada: la clave anterior pasa a 'version' en vez de borrarse. Cuesta lo mismo:
  una escritura de clase A por PUT.
- **`If-None-Match: *` cuando el motor no conoce el etag.** El motor hace el pull antes del push en
  el mismo ciclo, así que no conocer el etag de una ruta significa que no existía al listar. Con
  Drive, dos dispositivos que creaban el mismo fichero a la vez se pisaban hasta el ciclo
  siguiente; aquí uno recibe 412 y reintenta fusionando.
- **El enlace de emparejamiento lleva también la licencia** (`#pair=<clave>.<licencia>`): un
  dispositivo con otra licencia caería en otro espacio y quedaría «emparejado» con nada. Si ya tiene
  otra, se le pregunta.
- **Las versiones se piden por fichero** (`X-Keep-Versions`): el servidor no puede saber qué es un
  libro y qué es la biblioteca, porque las rutas le llegan como HMAC.
- **La opción A/B queda como configuración** del Worker (`CAP_*`, `FILES_ENABLED`), con B por
  defecto: sin tocar nada, no se paga nunca. Pasar a A es cambiar números, no código.
- **Un techo más que el de R2: D1.** Su plan gratuito da 100 k escrituras al día y cada PUT hace unas
  cinco: unos 400 usuarios activos a 50 escrituras al día. Es del mismo orden que el de R2 en la
  opción B, y se levanta con el plan de pago de Workers (5 $/mes).

**Alternativas.** El mismo Worker `share` con un prefijo (menos código, pero los topes y el gasto se
mezclan, y cualquier cambio del sync arriesga la viralidad). Dexie Cloud o Supabase con cifrado
(`LAUNCH_PLAN.md` lo apuntaba: otra cuenta, otro coste fijo y otro proveedor que vigilar, cuando lo
nuestro ya está montado en Cloudflare). Sin cifrar (más simple, inaceptable: rompe lo que promete
la landing). Clave derivada de la licencia (sin emparejamiento, pero podríamos leer los datos).

**Enmienda (2026-12-20) · Registros sin IP ni URL, y reparto del espacio.**
- **Registros.** Los de invocación de Cloudflare guardaban URL, IP, país y user agent 7 días, contra lo
  que promete `/privacy/`. Se apagan (`invocation_logs: false`). **No basta:** Cloudflare añade a cada
  `console.*` los datos del evento que lo provocó, y en un `fetch` eso incluye la URL (medido en
  producción: `$workers.event.request.url` y `.path`; sin IP ni cabeceras). Por eso la línea propia se
  emite desde otro punto de entrada del mismo Worker (`ctx.exports.registro`), cuyo evento es siempre
  `POST https://registro/`. Una línea por petición: operación, método, estado, duración y motivo, todo de
  listas cerradas (`workers/sync/src/registro.js`).
- **Descartado:** `redact_query_string` (solo tapa la query, y los ids van en la ruta); guardar las líneas
  en D1 (una escritura más por petición, con 100 k al día gratis); apagar los registros del todo (sin
  ellos no se diagnostica un emparejamiento fallido).
- **Coste:** no se puede seguir a un usuario ni a un agente entre líneas, y la CPU ya no sale al lado de
  cada una (está en las métricas del Worker). `wrangler tail` sigue enseñando URL e IP en directo, sin
  guardarlas: para mirar, el panel de registros.
- **Espacio.** Lo gratis de R2 (10 GB) es por cuenta: 4 GiB `sync`, 4 GiB `share`, 0,5 GiB `arete-sync`.
  El aviso del cron pasa del 50 % de lo gratis, que con topes tan bajos no podía saltar, al 80 % del tope.

## ADR-057 — Widgets de estudio: el agente rellena un spec y el motor es nuestro · `ACEPTADA`

**Contexto.** P43 añade widgets de práctica (matriz, predecir, ordenar, problema con números…).
[P9 F3](BACKLOG.md#br-18--el-agente-gana-habilidades-que-el-lector-edita-y-comparte)
preveía que el agente escribiera artefactos HTML y pintarlos en un `<iframe sandbox>` sin red. Para
la práctica eso tiene dos problemas: un widget hecho por el modelo no se puede **corregir** de forma
fiable (la respuesta correcta sería lo que diga su JS), y la investigación
([`docs/INVESTIGACION_WIDGETS.md`](docs/INVESTIGACION_WIDGETS.md)) muestra que lo que funciona son
pocos formatos, repetidos y corregidos por código: es lo que hace Khan Academy con Perseus.

**Decisión.**
1. El agente produce **datos** (un spec JSON por tipo), nunca HTML ni código. Cada tipo tiene un
   motor nuestro en `app/js/ai/widgets/` que valida, pinta y corrige. Todo texto del spec se escapa.
2. Cada ítem corregible lleva la **cita literal** del pasaje (`cite.quote`, y `cite.src` si hay
   ancla). Antes de enseñar un widget se comprueba que la cita está en el texto del capítulo
   (`verifyQuotes`). Un spec que no pasa no se enseña.
3. El intento va al store `attempts` de P42 con el mismo registro que el repaso (`mode: 'widget'`,
   `widget: {type, correct, total, confidentMisses}`, `cardHash` = huella del spec). Así viaja por
   sync y backup sin código nuevo, y el análisis lo distingue por `mode`.
4. Lo fallado (y lo acertado con duda) se convierte en tarjetas básicas con la forma del mazo.
5. Para la práctica, esto **sustituye** al sandbox de P9 F3. El sandbox sigue abierto para
   artefactos de consumo (P9), que no se corrigen.

**Consecuencias.** Un tipo nuevo cuesta código nuestro, no un prompt: es deliberado (pocos tipos,
bien hechos). Los motores de dominio a medida, como los cuatro prototipos de DDIA, quedan fuera del
producto hasta que los datos digan que un dominio se repite.

## ADR-058 — Los ejercicios de práctica viven en el mazo, aparte de las tarjetas · `ACEPTADA`

**Contexto.** P43 F3 saca la matriz a la app. Hay que decidir dónde vive y cuándo vuelve. Una
matriz son 6–20 respuestas y 2–3 minutos; FSRS programa preguntas sueltas con una nota cada una, y
P44 calcula retención y tiempo de repaso suponiendo una respuesta por tarjeta. Repetir la misma
matriz entera, además, acaba enseñando dónde está cada respuesta.

**Decisión.**
1. Se pide desde el **menú de tipos de flashcards** («Práctica · Matriz para rellenar»), solo con un
   capítulo de alcance, y corre en el mismo trabajo en segundo plano que las tarjetas.
2. Se guarda en el mazo de ese capítulo, en **`deck.exercises`** (`{uid, type, spec, createdAt,
   updatedAt, last}`), no en `deck.cards`. Así no entra en la cola de FSRS, ni en el export a Anki,
   ni en ninguna cuenta de tarjetas, sin tocar a quien las lee.
3. El sync la funde **por uid y LWW por ejercicio**, con el mismo `mergeCards` de las tarjetas: el
   resultado hecho en el móvil no lo pisa una edición del mazo en el PC. Un mazo sin `exercises`
   equivale a `[]` (no rebota en el sync).
4. Al comprobar: el intento va a `attempts` (`mode: 'widget'`, ya excluido de las cuentas de
   tarjetas en P44) y lo fallado o dudado entra al mazo como tarjetas básicas, que sí vuelven con
   FSRS. El ejercicio guarda solo `last` (aciertos de la última vez).

**Consecuencias.** La superficie llega sin pantalla nueva. El «Te toca» de la libreta al cerrar un
capítulo queda para cuando haya más tipos. Volver a la matriz con solo las celdas flojas en blanco
(desde el repaso de hoy) es el siguiente paso si los intentos muestran que la gente la rehace.

## ADR-059 — Buscar en toda la biblioteca: el índice se construye en el dispositivo y el Worker solo lee particiones · `ACEPTADA (2026-10-20, medidas de IA10 F0)`

**Contexto.** Un agente externo, por el MCP remoto (P28 y MON4), quiere preguntar a toda la
biblioteca: «¿qué tenemos sobre ontologías?». El texto del sync se diseñó para leer un libro
(`search_book` descifra el `search.txt` de ese libro) y solo existe para los libros ya abiertos. La
primera prueba real necesitó 9 llamadas, eligió candidatos adivinando por el título y no pudo leer
4 de 5. Tres límites mandan:
- la CPU del Worker gratuito (10 ms);
- las escrituras R2 del sync (100k al mes, compartidas, y nunca se paga);
- el cifrado de extremo a extremo (el Worker solo descifra con un token `text` y en memoria).

**Decisión.**
1. **El dispositivo construye; el Worker solo lee.**
   - El troceado y el índice se hacen en la app, en segundo plano y al importar.
   - El Worker no reconstruye ni recorre libros enteros en una consulta.
2. **Un índice de biblioteca particionado por término**, cifrado como el resto del sync.
   - Una consulta lee una partición por término y un fichero de estadísticas.
   - El número de particiones y si hay deltas por libro con compactación los fijan las medidas de
     F0: CPU por MB y operaciones R2 por importación.
3. **Se puntúa por libro y se mezcla por libro** (IA9 C), con ids `bookId:aN`.
   - La respuesta incluye siempre qué libros **no** se buscaron y por qué.
4. **La semántica la pone primero el agente que llama.** `search_library` acepta varias consultas
   y la tool le pide expandirlas.
   - Los embeddings solo entran si la batería lo justifica.
   - En ese caso van por sección, cuantizados y cifrados; nunca en una base vectorial en claro, porque
     un embedding deja reconstruir el texto.
   - Quién los calcula requiere decisión explícita del dueño del producto, porque el texto sale hacia
     un tercero.
5. **Un núcleo puro de ranking** compartido por el MCP (Node y Worker) y por IA9 en la app.

**Medidas de F0 (2026-10-20, runs `ia10-f0-baseline-2026-10-20` e `ia10-baseline-2026-10-20`) y lo que fijan.**
- **CPU de `search_book` en producción** (`wrangler tail`): unos 10 ms fijos más unos 10 ms por MB
  del `search.txt` (Harness, 0,2 MB: 11–12 ms; SRE, 1,8 MB: 28–43 ms; El Turrero Post, 3 MB:
  31–41 ms).
  - **Con 10 peticiones en paralelo sobre el libro de 3 MB, 3 acaban en el error 1102** («Worker
    exceeded resource limits»).
  - En la batería, con 4 a la vez, hubo 540 y 622 respuestas 1102 en los dos runs; en el
    segundo, **72 búsquedas se perdieron aun con 3 reintentos**.
  - Recorrer libros en el Worker ya falla hoy, no solo a futuro.
- **Tamaño:** 16 libros con texto suman 2,46 M palabras (unos 15 MB de búsqueda plegada); la
  biblioteca entera, unos 30 MB.
- **Baseline con las tools de hoy:**
  - 55 llamadas y 38 s por pregunta;
  - recall de libros @5: 70 % y 65 % (la diferencia son las búsquedas perdidas por el 1102);
  - al menos un libro esperado en el top-5: 90 % y 85 %.
  - En el primer run, de los 13 fallos, **11 son de cobertura** (el libro no tiene texto) y **2 de ranking**: Harness
    Engineering (0,2 MB) queda por debajo de libros grandes, porque contar aciertos premia el
    volumen.
- **La búsqueda solo casa la palabra exacta:** en Essential GraphRAG, «ontology» da 0 y
  «ontologies» da 1.

**Con eso, el diseño queda así:**
1. **Postings por término en 64 particiones**, por hash del término raíz.
   - Una **base** más hasta 4 **deltas**: cada libro nuevo o re-segmentado es un delta de 1 fichero.
   - Al quinto, el dispositivo compacta: baja las 64 particiones y los deltas, los funde y los sube.
     Fundir usa el propio índice, no los textos, así que vale en un equipo que no tiene todos los
     libros.
   - Coste amortizado: unas 17 escrituras por libro.
   - Borrar un libro deja una lápida en el manifiesto (la consulta lo ignora al momento) y fuerza una
     compactación, que lo borra de verdad.
2. **Raíces, no palabras:** un stemmer ligero EN/ES en el núcleo compartido, el mismo al indexar y al
   consultar.
3. **Estadísticas BM25 por libro** (pasajes, longitud media y df por libro): el idf no se mezcla entre
   libros. El libro se ordena por sus mejores pasajes normalizados, no por cuántos aciertos tiene;
   los 2 fallos de ranking son la prueba de que contar no vale.
4. **El texto de los pasajes devueltos** sale de un almacén por libro: un solo objeto con bloques de
   16 KB sellados por separado (el esquema de `sync-crypto.js`, con bloque pequeño). El Worker lee
   solo los bloques que necesita, con lecturas por rango de R2. Cuesta 1 escritura más por libro.
5. **Presupuestos que sustituyen a los del plan:**
   - CPU p95 de `search_library` ≤ 40 ms (lo que hoy gasta un `search_book` grande), y **ningún
     1102 con 10 consultas en paralelo**;
   - ≤ 40 lecturas R2 por consulta (particiones, deltas, manifiesto y bloques);
   - ≤ 20 escrituras R2 por libro, amortizadas.

   El «≤ 10 ms» del plan no se puede cumplir: solo el coste fijo de autenticar y descifrar la clave
   ya son unos 10 ms.

**Alternativas descartadas.**
- **Recorrer el `search.txt` de cada libro en el Worker.** Es simple, pero el coste crece con la
  biblioteca y ya hoy rompe los 10 ms.
- **Vectorize o una base vectorial gestionada.** Rompe el cifrado de extremo a extremo y el tope
  gratuito: 60k pasajes × 1024 dimensiones superan lo gratis.
- **Plan de pago de Workers.** Contra la regla de no pagar; además, no arregla la cobertura de texto.
- **Construir el índice en el Worker al subir el texto.** El Worker tendría que descifrar libros
  enteros, otra vez sin CPU.

**Consecuencias.**
- La cobertura (cuántos libros tienen texto) pasa a ser algo que el lector ve y que se mide.
- Borrar un libro tiene que borrar su rastro del índice.
  - Si lo borra un agente (31-dic-2026, BR-52), el Worker quita en la petición el texto y el almacén de pasajes, que
    son ficheros enteros. Rehacer manifiesto y particiones sigue siendo del dispositivo, por la misma CPU. El cron no
    puede: no tiene la clave.
  - Cada compactación apunta en el manifiesto (`trash`) la generación y los deltas que jubila (1-ene-2027, BR-54). Si se
    corta antes de quitarlos, la pasada siguiente sabe qué sobra sin mirar fechas.
- El formato del índice es un contrato versionado (`INDEX_FORMAT`), como `TEXT_FORMAT`.
- Detalle y fases en BACKLOG · IA10.

## ADR-060 — Planes y precios: gratis, Pro de pago único y Plus por suscripción · `SUPERADA por ADR-061`

**Contexto.** El producto ya cobra en tres frentes que se habían decidido por separado. Pro es un
pago único (MON2). La suscripción pone la inferencia (ADR-031) y el sync gestionado (ADR-056). El
MCP remoto con `search_library` (IA10) también tiene coste: CPU del Worker y lecturas de R2. Faltaba
juntarlo en una oferta con precio. El 2026-10-20 se investigaron precios y estrategias de venta
de apps comparables (Obsidian, Readwise, Raycast, Granola, Nova): informe con fuentes en
[`docs/INVESTIGACION_PRECIOS.md`](docs/INVESTIGACION_PRECIOS.md), cuya propuesta es más
compleja que la decidida aquí. La primera versión tenía más de diez reglas (precios de lanzamiento, descuentos por
país, referidos…), y se recortó por una prueba: cada plan se tiene que poder explicar en una frase.

**Decisión.**

1. **Tres planes, una frase cada uno.**
   - **Gratis:** lees, subrayas, usas el agente con tu propia key y sincronizas por **tu Drive**,
     libros incluidos.
   - **Pro, 29 $ una vez (19 $ las primeras 72 h):** conviertes tus libros en conocimiento
     (tarjetas y Anki, repaso, mapas, infografías, plantillas avanzadas y perfiles). Para siempre.
   - **Plus, 7 $/mes o 60 $/año:** todo lo de Pro, y nosotros nos encargamos del resto: el sync de
     BookReader, la IA incluida y Claude o ChatGPT conectados a tu biblioteca (MCP remoto).
2. **El sync por Drive pasa a ser gratis.** No nos cuesta nada y así «sincronizar» deja de
   aparecer en dos planes. Pro queda como «el plan del que estudia» y Plus como «el del que no
   quiere configurar nada». El MCP local de solo lectura también es gratis.
3. **Plus incluye Pro, y tras 12 meses pagados Pro es tuyo para siempre.** Supera ADR-031 §1,
   que separaba los dos productos. El peligro era que la inferencia entrara en un pago único, y
   eso sigue sin pasar. En la otra dirección no cuesta nada, y pedir 29 $ más la suscripción
   espanta. La regla de los 12 meses quita el miedo a perderlo todo al cancelar, que es la queja
   clásica contra las suscripciones de apps locales.
4. **El MCP es el titular de Plus, no un plan aparte.** La landing vende «tu biblioteca entera
   dentro de Claude y ChatGPT», no un «sync gestionado».
5. **Pruebas de 60 días, sin tarjeta.**
   - **Pro:** prueba inversa. Todo usuario nuevo tiene Pro 60 días y luego vuelve a gratis sin
     perder lo que creó (lo creado se puede leer y exportar).
   - **Plus:** empieza cuando hay intención (pulsar «Conectar con Claude», activar el sync o agotar
     la demo), no al instalar. Lleva un tope propio para que no salga gratis encadenar pruebas:
     unos 2 GB y 1 $ de inferencia en total.
   - **Aviso** a 7 días del final, y al terminar, 30 días para leer y exportar (ADR-056 §3).
6. **Tope de la IA de Plus: el 25 % del ingreso neto, unos 1,50 $ de coste al mes.** Se muestra
   en respuestas, nunca en tokens. Al llegar al tope no se rompe nada ni se cobra extra: se ofrece
   la propia key o esperar al mes siguiente. Se revisa con datos reales a las 4 semanas.
7. **Fuera del lanzamiento:**
   - licencias de por vida (con la inferencia y R2, Plus de por vida pierde dinero seguro);
   - descuentos por país;
   - el descuento a quien ya tiene Pro (lo cubre el punto 3);
   - el precio de lanzamiento de Plus;
   - referidos.

   Se añaden cuando lo pidan los datos. Estudiantes, el −40 %, sí.
8. **R2 se paga si se pasa de lo gratis (ADR-056, opción A).** Con suscriptores que pagan, un
   sync que se corta al tope global no vale. Las cuotas por usuario son las que mandan. El plan de
   pago de Workers (5 $/mes) entra al lanzar Plus, por la CPU del MCP y los límites de D1.

**Porqué de los precios.**
- **Referencias:** Obsidian Sync cuesta 4–8 $/mes en anual solo por el sync, y Readwise, 9,99 $
  en anual o 12,99 $ al mes. Plus a 5 $/mes en anual queda por debajo de los dos y no parece «el
  barato».
- **Comisión de Polar:** los 0,50 $ fijos son el 13 % de un cobro de 6 $ y el 6 % de uno de 60 $,
  por eso se empuja el anual.
- **Riesgo aceptado: la prueba de 60 días es más larga que la de las referencias** (Readwise da
  30, y en apps de suscripción la conversión no mejora pasados 10–16 días). Más días de Plus son
  más coste sin cobrar, por eso la prueba lleva su propio tope. Se mide (punto siguiente).

**Consecuencias.**
- **ADR-031 §1 queda superado.** El resto de ADR-031 sigue igual: saldo en dinero, token Pro
  emitido contra la licencia y la UI que elige fuente.
- **Lo que se mide los primeros 3 meses:**
  - conversión a Pro y a Plus al acabar la prueba;
  - qué parte de Plus va en anual;
  - el coste de IA por usuario de Plus (p50 y p95);
  - qué parte llega al tope;
  - churn y reembolsos.

  Umbrales y acciones en BACKLOG · MON5.
- **El código pendiente va en MON5:**
  - Drive sin gate;
  - estado de prueba con caducidad en `license.js`;
  - Plus ⊃ Pro;
  - la regla de los 12 meses (hay que ver qué expone Polar);
  - el paywall de una sola oferta por función;
  - la página de precios.

## ADR-061 — Pro pasa a ser gratis; el único plan de pago es Plus, a 8 €/mes · `ACEPTADA (2026-11-01)`

**Contexto.** ADR-060 tenía tres planes: gratis, Pro (29 $ una vez) y Plus (7 $/mes). Pro nunca se
llegó a vender: Polar sigue en modo simulado y nadie tiene una licencia real. Mientras tanto el
cuello de botella es que la app llegue a gente, no cobrar la primera semana, y el paywall de Pro se
ponía justo delante de lo que mejor enseña el producto: tarjetas, preguntas con opciones, repaso y
memoria medida. Lo que nos cuesta dinero de verdad es lo de Plus (R2, CPU del Worker del MCP y la
inferencia), no lo de Pro, que corre entero en el dispositivo.

**Decisión.**
1. **Todo lo que era Pro es gratis**, sin prueba ni caducidad: tarjetas de todos los tipos y export a
   Anki, repaso FSRS, análisis del estudio, mapas mentales, infografías, Feynman, plantillas
   avanzadas y perfiles. Se borran el paywall (`ui/paywall.js`), la prueba inversa de 60 días y
   `isPro()`.
2. **Un solo plan de pago: Plus, 8 €/mes.** Una frase: *«Tu biblioteca entera dentro de Claude y
   ChatGPT, sin configurar nada»*. Incluye el MCP remoto (el titular, como fijaba ADR-060 §4), el sync
   de BookReader y la IA incluida. Cualquier licencia válida es de Plus.
3. **Se mantiene de ADR-060:** sync por Drive y MCP local gratis (§2), prueba de Plus de 60 días al
   haber intención con su tope propio (§5), tope de IA del 25 % del ingreso neto (§6, ahora unos
   1,70 € al mes), lo que queda fuera del lanzamiento (§7) y R2 de pago si hace falta (§8).
4. **Se cae de ADR-060:** Pro de pago, su precio de lanzamiento, «Plus incluye Pro» y «Pro tuyo
   tras 12 meses» (ya no hay nada que quedarse), y la métrica de conversión de Pro.

**Pendiente de decidir:** el precio anual. La comisión fija de Polar pesa mucho más en un cobro de
8 € que en uno anual (ADR-060, «Porqué de los precios»). Propuesta: **80 €/año** (dos meses gratis).
Y comprobar que Polar cobra en euros; si solo cobra en dólares, el precio equivalente.

**Consecuencias.**
- La landing puede decir «todo es gratis» sin asterisco, y la página de precios tiene dos columnas.
- Hasta que se lance Plus no hay ingresos. Es el precio aceptado de quitar el freno a la adopción.
- La métrica que sustituye a la conversión de Pro: usuarios que crean su primer mazo y vuelven a
  repasar la semana siguiente. Es la audiencia a la que luego se ofrece Plus.

## ADR-062 — El índice del EPUB resuelve cada ancla a un CFI, en memoria, y marca por sección · `ACEPTADA (2026-11-15)`

**Contexto.** El índice de un EPUB técnico (O'Reilly, un fichero por capítulo y decenas de secciones
por ancla) mentía en sus dos respuestas. Medido con *Site Reliability Engineering* en iPad y modo
scroll: los números de un capítulo eran todos el de su inicio (241/241/241 en vez de 241/265/312)
porque `getTocPages` pedía `getElementById` a lo que devuelve `section.load()` —en el epub.js
vendorizado, el `documentElement`, no el `Document`— y el `catch` lo tragaba; y la marca devolvía la
primera entrada del fichero, así que nunca bajaba de capítulo. Además el sidebar recorría dos niveles
de 3 (221 enlaces de 693 entradas).

**Decisión.**
1. **Se guarda el CFI de cada entrada, no solo su página.** `resolveToc(hrefs)` (antes
   `getTocPages`) devuelve `Map<href, {cfi, page}>` y deja en el módulo `tocTargets: Map<href,
   {spine, cfi}>` con el CFI ya parseado. `cfi: null` = la entrada es el fichero entero (sin ancla, o
   con un ancla que el libro no contiene) y empieza donde empieza su sección. La página sale del CFI;
   es el CFI lo que permite marcar sin otra pasada.
2. **Resolución una vez por apertura, en memoria.** Tras las localizaciones (o sin ellas, si fallan),
   sin bloquear la lectura: 173-201 ms medidos con 693 entradas. No se persiste: un almacén más (y su
   invalidación por libro) no compensa dos décimas. Se descarta resolver anclas de forma perezosa por
   capítulo: la marca y los números necesitan todas a la vez.
3. **La marca es la última entrada que empezó sin pasar de la posición** (orden: fichero del spine;
   el fichero entero antes que sus anclas; entre anclas, `EpubCFI.compare`). A igualdad gana la más
   anidada. Dos excepciones donde cuenta lo que se ve y no el borde superior: la entrada del último
   salto mientras siga a la vista, y en scroll con el documento al fondo (una sección final corta no
   puede subir arriba). Se recalcula en cada `relocated` con la ubicación que epub.js ya dejó en
   `rendition.location` (0,15 ms; `currentLocation()` cuesta ~6 ms). El pie hereda la marca.
4. **El índice se pinta entero, a cualquier profundidad**, en EPUB y en PDF. Del tercer nivel abajo,
   una sola sangría más (`.subitem--deep`) y `aria-level` con la profundidad real.

**Consecuencias.**
- El pie dice la sección, no el capítulo («Career Management» en vez de «5. SRE Hiring…»). Es lo que
  ya hacía el PDF con dos niveles; el evento de capítulo para el estudio (`onChapter`) no cambia.
- Hasta que `resolveToc` termina (el primer instante de la apertura) la marca usa el criterio viejo,
  la primera entrada del fichero.
- El índice que se pinta es `book.navigation.toc`, que epub.js toma del `nav.xhtml` EPUB 3 si existe.
  Un NCX heredado más profundo (en este libro, 926 entradas en 5 niveles frente a 693 en 3) no se
  usa: es lo que dice la especificación y queda como [P56](BACKLOG.md).


## ADR-063 — La ayuda es un sitio estático propio, en dos builds y con el HTML commiteado · `ACEPTADA (2026-11-15)`

**Contexto.** La landing cuenta la historia y la app descubre sus features con hints (P30), pero no
había documentación. Las dudas que no resuelve un hint —un PDF sin índice, el sync en otro
dispositivo, qué ve la IA, cómo se conecta un agente— acababan en el correo, una a una. FnF ya
tenía resuelto lo mismo con una sección `/ayuda` por cuadrantes (Diátaxis), buscador y la marca del
sitio. Copiar la forma no era el problema: el problema era dónde vive la fuente y cómo se publica
sin meter un build nuevo en el deploy.

**Decisión.**
1. **La fuente vive en `docs-help/`**, no en `docs/`: `docs/` es documentación interna y no se
   publica. Allí van el Markdown, los dos `mkdocs.*.yml`, el CSS, el hook y los overrides.
2. **MkDocs Material**, con el tema vestido con los tokens de la app. Un solo CSS
   (`docs-help/theme/ayuda.css`) publicado en `/help/assets/ayuda.css` y compartido por las dos
   lenguas; las fuentes se piden a `/app/fonts`, así el navegador no las descarga dos veces.
3. **Dos builds, no un i18n plugin.** `mkdocs.en.yml` y `mkdocs.es.yml` compilan el mismo árbol de
   rutas a `/help/` y `/es/ayuda/`: URLs limpias, buscador por lengua y `hreflang` recíproco sin
   prefijos anidados (`/help/es/…`). [`hooks.py`](docs-help/hooks.py) pone en el selector de idioma
   el enlace a la página equivalente, no a la portada de la otra lengua.
4. **El HTML generado se commitea** (`help/`, `es/ayuda/`). El deploy sale de `HEAD` con
   [`scripts/build-pages.mjs`](scripts/build-pages.mjs) y no instala Python; `npm run help:build`
   reconstruye con el `mkdocs` de `.venv-docs/` (fuera de git) o el del PATH. MkDocs no es
   dependencia de Node ni de runtime.
5. **Cuadrantes y una regla.** Guías (una tarea), tutoriales (un recorrido), explicación (el porqué)
   y referencia (datos). Un artículo = un objetivo; no se mezclan.
6. **Publicación.** `help` entra en la lista blanca del build (y `es/` ya estaba). El sitemap global
   gana un bloque generado con los pares EN/ES y `x-default` → EN; los sitemaps por idioma de
   Material se quedan porque su prefetch los pide. Las landings enlazan desde la barra y el pie, y
   Ajustes tiene **Ayuda completa**; la ayuda carga Umami con el mismo guard de producción.

**Consecuencias.**
- Mantener la ayuda es escribir Markdown y ejecutar `npm run help:build`. No toca el build de la app.
- La versión de Material vive en el venv local y no está fijada: una actualización se ve en el diff
  del HTML generado, que es la única señal de que conviene revisar la salida.
- El contenido está duplicado por lengua: una traducción puede quedarse atrás. El selector de idioma
  y el `hreflang` hacen visible cuál es cuál; no hay forma barata de detectar el desfase.
- Material pide `sitemap.xml` relativo a la página para su prefetch, así que las páginas internas
  dejan un 404 de sitemap en la consola. Es de la librería, no rompe nada y no justifica duplicar
  sitemaps en cada carpeta.
- **Las capturas son reales, y eso se paga en mantenimiento.** Seis pantallas por lengua, tomadas de
  la app con las fixtures de evals (sin datos personales) y recortadas para que el texto se lea en
  la columna. No hay script de captura versionado —necesita la app arrancada, una clave y las
  fixtures—, así que un cambio de interfaz que afecte a esas seis pantallas obliga a recapturarlas a
  mano.
- **No hay ayuda embebida** en la app: solo el enlace y la guía rápida. Si la ayuda se usa de verdad,
  el paso siguiente es enlazar el artículo concreto desde cada pantalla, no meter el sitio en un
  iframe.

## ADR-064 — El perfil público se publica en claro, aparte del sync cifrado, y lo sirve el Worker · `ACEPTADA (2026-11-24)`

**Contexto.** El perfil público (`/@luis/`, experimento del 23-nov) se publicaba con un script y un
commit, y desde el 24-nov con una GitHub Action. Para que cualquiera con Plus tenga el suyo
(MON7), los perfiles no pueden vivir en el repo. Y publicar choca con la promesa de la app: el sync
se cifra en el navegador y el servidor no ve nada. La puerta de MON7 era mirar Umami entre el 14 y
el 21 de diciembre; Luis decidió no esperar (24-nov).

**Decisión.**
1. **Publicar es un acto aparte y explícito, en claro.** La foto del perfil no sale del sync: la
   arma la app al pulsar «Publicar» (`app/js/library/publish.js`) y viaja sola a
   `POST /v1/profile/publish`. Lleva solo lo que la persona marcó: título, autor, estado, progreso
   (si lo activa), páginas estimadas, lomo, portada en miniatura, nota y enlace que escribe ella,
   nombre, presentación y foto. Nada del sync cambia: sigue cifrado y el servidor sigue sin leerlo.
2. **Lista blanca en el servidor.** `workers/sync/src/profiles.js` reconstruye el perfil campo a
   campo: textos recortados, colores solo `#rrggbb`, enlaces solo http(s), imágenes solo
   webp/jpeg/png con tope de tamaño. **El `bookId` (SHA-256 del fichero) no se publica**: el id
   público es un hash del handle y el libro, para que no se pueda saber qué fichero exacto tiene.
3. **Lo sirve el Worker desde R2**, por la ruta `bookreader.raiatech.com/@*`, con la plantilla de
   `assets/perfil/plantilla.html`. Mismo origen que la app, así que la página va con una CSP que solo
   permite los scripts de la plantilla (hash calculado al servir). Sin iframes, salvo la variante
   `?embed=1` (la estantería sola), que cualquier web puede incrustar: es de solo lectura. Lo que no
   es un perfil alojado sigue a Pages. **`/@luis/` también es alojado** desde el 24-nov: el camino
   anterior (script, commit y una GitHub Action con un token de GitHub en el Worker) se retiró.
4. **Quién:** cualquiera con token de sync de BookReader, es decir, con Plus (ADR-061). Con la
   suscripción caducada no publica (solo lectura) y su página deja de servirse; al acabar el
   periodo de gracia, o al borrar la cuenta, el perfil se borra con el resto.
5. **Dirección (handle):** 3-30 caracteres `a-z0-9-`, única, primera que llega. Hay una lista de
   reservadas (rutas del sitio y la marca). Cambiarla libera la anterior al momento.
6. **Retirar** borra la página y sus portadas de R2 y libera la dirección; la configuración se queda
   en la app.

**Consecuencias.**
- La frase «tus libros no salen del dispositivo» sigue siendo cierta para el sync, no para lo que se
  publica: la pantalla de Ajustes dice qué sale, y lo nuevo en una estantería pública entra oculto.
- Las portadas son de las editoriales. Se publican en miniatura y se retiran a petición; no hay
  sistema de denuncias todavía (MON7, pendiente).
- Ocupan R2 gratis compartido con el sync y «compartir por enlace»: tope de 12 MB por perfil y 300
  libros. Cada visita son 1-3 lecturas de R2 y una de D1, con caché de 60 s en el navegador.
- Sin imágenes para compartir por estantería (`?og=1` necesitaba Playwright en la Action): las
  tarjetas usan el icono de la app. Si los perfiles prenden, se generan en la app con canvas.
- Sin moderación previa: un nombre o una nota ofensivos se retiran a mano
  (`DELETE FROM profiles` + borrar `profiles/<handle>/` en R2).

## ADR-065 — El MCP remoto hace OAuth con el consentimiento en la app y el tope de los tokens propios · `ACEPTADA (2026-12-11)`

**Contexto.** El MCP remoto (`/mcp` del Worker del sync) solo aceptaba un token `br-mcp-…` en la
cabecera, creado a mano en Ajustes → Datos → Agentes. Claude Code y Hermes lo usan bien. ChatGPT
(servidores MCP propios en modo desarrollador, y su voz «Live», que usa las apps conectadas) solo
admite «OAuth», «Sin autenticación» o las dos, y los conectores de claude.ai también piden OAuth.
Sin autenticación no es una opción: el MCP descifra la biblioteca del usuario. El Worker no tiene
cuentas con contraseña: la identidad es la licencia y el acceso a los datos es la clave del sync,
que solo tienen los dispositivos.

**Decisión.**
1. **El Worker es servidor de recursos y de autorización** (`workers/sync/src/oauth.js`), con lo
   que piden la especificación de MCP y ChatGPT: metadatos RFC 9728 y RFC 8414, PKCE **S256**
   obligatorio, `iss` en la respuesta (RFC 9207), `resource` como audiencia (RFC 8707), revocación
   (RFC 7009) y las dos formas de identificar al cliente: **CIMD** (la preferida por ChatGPT) y
   registro dinámico (RFC 7591). Solo clientes públicos y `redirect_uri` https o `localhost`.
2. **El consentimiento se da en la app, no en una página del Worker.** `/authorize` guarda la
   petición y manda a `bookreader.raiatech.com/app/#mcp-connect=<id>`. La app, con la sesión del
   sync, enseña el cliente, el dominio de vuelta y los permisos; al permitir manda la clave del
   sync y la licencia, igual que al crear un token a mano. Así el Worker sigue sin guardar la clave
   en claro (la envuelve con el token, como los tokens a mano) y no hace falta un login nuevo: quien
   puede abrir su biblioteca en ese navegador es quien da permiso.
3. **Un token OAuth nunca puede más que los tokens del usuario.** El tope es la unión de los
   permisos de sus tokens creados a mano que sigan vivos; la app solo ofrece esos y el Worker lo
   vuelve a comprobar. Sin ninguno, OAuth solo lee. Dar escritura, texto o subida a un agente con
   navegador sigue siendo una decisión que se toma primero en Ajustes.
4. **Caduca y se revoca como los demás.** 90 días, sin refresh token (al caducar, el cliente repite
   el flujo). Sale en la lista de Agentes con el nombre del cliente; «Revocar» y «Empezar de cero»
   lo anulan. Código de un solo uso a 5 minutos; petición a 15.
5. **El token en cabecera no cambia.** Mismo formato, misma tabla (`mcp_tokens`, con `kind`
   `pat`/`oauth`), mismas tools.

**Alternativas descartadas.**
- *Página de login en el Worker con la licencia.* La licencia identifica, pero no abre los datos:
  haría falta pedir también la clave del sync (32 bytes) en un formulario, o guardarla en el
  servidor. Peor en seguridad y en uso que pedirlo a la app, que ya la tiene.
- *Proveedor externo (Cloudflare Access, Auth0…).* Un sistema de cuentas que la app no tiene, y
  seguiría haciendo falta la clave del sync.
- *Permisos libres en OAuth.* Un clic en un diálogo de ChatGPT podría dar más que lo que el usuario
  eligió con calma en Ajustes.

**Consecuencias.**
- El consentimiento necesita el sync de BookReader activo **en el navegador donde se abre**. Desde
  la app móvil de ChatGPT, el navegador interno no lo tiene: hay que conectar desde el ordenador
  donde se usa BookReader. Mientras el sync esté en vista previa, también `?sync-preview=1`.
- El tope obliga a crear antes un token a mano con los permisos deseados (se puede revocar después;
  el tope se mide al aprobar, no después).
- CIMD está probado solo en test (con `fetch` simulado); el flujo completo con registro dinámico,
  en producción.
