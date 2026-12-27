# Backlog — histórico de BookReader

Lo hecho hasta el 27-dic-2026, con su identificador de siempre y sin cambiar una palabra. Lo pendiente está en
[`BACKLOG.md`](BACKLOG.md), y qué se entregó cada día, en [`CHANGELOG.md`](CHANGELOG.md). Los textos son de cuando
se escribieron: un «pendiente» de aquí puede estar ya hecho.

Solo cambian los enlaces internos, que apuntan a donde está ahora cada ficha, y una frase sobre accesos, marcada con
`[retirado]`.

A estas fichas les quedaba algo, y ahora es una feature:

| Antes | Lo que queda |
|---|---|
| EV5 | BR-47 |
| IA1 | BR-50 |
| IA5 | BR-9 |
| IA6 | BR-12 |
| IA7 | BR-47 |
| IA10 | BR-9, BR-10 |
| MON1 | BR-7 |
| P7 | BR-17 |
| P14 | BR-47, BR-51 |
| P15 | BR-26 |
| P18 | BR-33 |
| P24 (dossier) | BR-19 |
| P24 (repaso) | BR-33 |
| P30 | BR-48 |
| P38 | BR-14 |
| P40 | BR-23, BR-24 |
| P43 | BR-30 |
| P46 | BR-29 |
| P55 | BR-28 |
| P58 | BR-48 |
| P60 | BR-24 |
| PDF7 | BR-2 |
| TEC3 | BR-44 |
| TEC9 (atenuación) | BR-47 |
| TEC12 | BR-46 |
| TEC13 | BR-46 |
| TEC20 | BR-2 |
| TEC21 | BR-42 |

---

## 🤖 IA / Agente

### OFF1 — Preguntar al libro sin cobertura · **✓ (2026-09-11)** `M`

**El caso.** Leer en un avión y querer seguir preguntándole al agente. Entregado: sin red se
responde con los pasajes del propio libro (BM25 local, anclas clicables), la pregunta queda en cola
y se responde entera al reconectar, y «Preparar para sin conexión» deja cacheado el resumen del
libro entero antes de despegar. Ver [ADR-035](DECISIONS.md) y `js/ai/offline.js`.

**Lo que NO cubre, por orden de lo que más se va a echar de menos:**
- La cola solo se vacía en la conversación **activa**: las preguntas de otro libro esperan a que
  abras ese libro. Responder a ciegas dejaría respuestas donde nadie las ve.
- Sin conexión no hay **visión** (explicar una figura) ni generación de artefactos nuevos: los dos
  son el modelo, no el índice.
- La respuesta por pasajes no reordena ni resume: es recall crudo. Si el retrieval falla, falla a
  la vista — que es preferible a inventar, pero sigue siendo un fallo.

### IA1 — Recorte de contexto y de historial al LLM · **fase 1+2 ✓** _(ex T5, E3.2, E3.3)_
**Hecho (ver CHANGELOG):** retrieval por capítulo con presupuesto de tokens (60k), ventana de
historial (6 mensajes), guard de tokens (~120k), fallback a libro entero sin ratings, prefijo estable
para caching. Módulo [`js/ai/context.js`](js/ai/context.js) + integración en `send()`.

Pendiente (fases futuras, menor prioridad):
- **Fase 3 — resumen rodante del historial · _no planificado (bajo ROI)_:** resumir los turnos que salen
  de la ventana añade una llamada LLM por turno y solo aporta en conversaciones larguísimas (minoría).
  Ver [DECISIONS.md ADR-010](DECISIONS.md). Se retomará solo si aparece la necesidad real.
- **El retrieval de contenido (por objetivo, a nivel de capítulo) se rehace en [IA5](#ia5--retrieval-profesional-rag-por-pasaje-agéntico--l--sustituye-a-ia4).** La
  selección de historial de IA1 se mantiene; IA5 sustituye la selección de *libro*.

### IA2 — Interrupción "Pepito Grillo" · **✓** _(ex E5.2)_
**Hecho** (ver CHANGELOG · [DECISIONS.md ADR-013](DECISIONS.md)): repaso **al terminar capítulo** — con
la plantilla HQ&A activa, al entrar en un capítulo nuevo el agente interrumpe con una pregunta de
recuerdo sobre el anterior (sin darla respuesta; solo hacia delante; una vez por capítulo). Se descartó
"puntos de quiebre" (difuso/caro) frente al fin de capítulo (frontera natural y barata).

### IA3 — Reintentos automáticos en errores transitorios · **✓** _(ex E7.1)_
**Hecho** (ver CHANGELOG · [DECISIONS.md ADR-008](DECISIONS.md)): `fetchRetrying` en
[`llm.js`](js/ai/llm.js) reintenta ante red caída y 408/425/429/5xx con backoff exponencial + jitter,
honrando `Retry-After`. Usado por `chatStream` y `chatTools`. Tests en [`tests/llm.spec.ts`](tests/llm.spec.ts).

- **Hueco tapado (2026-09-12): faltaban los 5xx de Cloudflare.** La lista no incluía 520-524, y
  el **524 ("origin timed out")** es lo que devuelve Cloudflare —que está delante de varios
  proveedores— cuando el modelo tarda más que su ventana: precisamente en las peticiones largas
  (resumen de libro entero, mapa), que son las que peor sienta perder. Lo destapó el juez de los
  evals, que murió dos veces seguidas con un 524 sin reintentar; al usuario le estallaba igual.
  525/526 quedan fuera a propósito: son TLS mal configurado, no un transitorio. Con test.

### IA4 — Retrieval por pregunta con embeddings · ~~`M`~~ · **absorbido por [IA5](#ia5--retrieval-profesional-rag-por-pasaje-agéntico--l--sustituye-a-ia4)** _(ex E7.2)_
Era "añadir embeddings al retrieval por capítulo". El rediseño correcto no es *añadir embeddings* sino
*cambiar de granularidad y de disparo* (pasaje + por pregunta + agéntico); los embeddings son la Fase 2
de IA5, no una feature suelta.

### IA6 — Visión: "Explicar lo que veo" (figuras) · **fase 1 ✓** `M`
Fase 1 hecha (ver CHANGELOG · ADR-018): modelo de visión configurable e independiente + acción "Ver" que
manda la **página actual del PDF** (imagen reescalada + texto de la página) al modelo de visión, con
degradación honesta si no hay VL configurado.
- **v2 — recorte de región ✓ (2026-07-27)**: botón **Zona** en el composer → el usuario arrastra un
  marco sobre la figura/ecuación y se adjunta SOLO ese recorte, con hasta 3 zonas etiquetadas en el
  mismo turno ([`region-select.js`](app/js/region-select.js), `captureRegionImage`). Ver CHANGELOG.

### IA5 — Retrieval profesional (RAG por pasaje, agéntico) · `L` · **sustituye a IA4**
**Motivación (caso real, verificado en backup del 2026-07-02).** Con DDIA y el objetivo *"System Design
senior-staff para entrevistas MAANG"*, el agente dijo no tener el Capítulo 9 y **pidió al usuario que se
lo pegara**. Pero en las puntuaciones guardadas, *"9. Consistency and Consensus"* tenía **0.95 — la
relevancia MÁS ALTA de todo el libro**. No se descartó por irrelevante: lo expulsó el empaquetado.
**Evidencia adicional (evals, 2026-07-17):** la `pertinencia_citas` del resumen en P4 quedó plana
en ~3/5 tras 3 ciclos de prompt (EVALS.md §Segundo ciclo): el muestreo cuela el aparato crítico de
la edición (prólogos/cronologías, que `isBoilerplate` no caza) — es selección de contenido, no prompt.

**Diagnóstico — 3 pecados del retrieval actual** ([`js/ai/context.js`](js/ai/context.js)):
1. **Ciego a la query:** selecciona una vez por conversación contra el *objetivo*, no por cada pregunta.
   Preguntar por el cap. 9 no lo trae al contexto (solo se fuerza el capítulo donde está el lector).
2. **Granularidad tosca:** la unidad es el *capítulo* (~30k tokens → entra entero o nada). Con el
   presupuesto de 60k y el empaquetado codicioso ([context.js L68-72](js/ai/context.js#L68-L72), `continue`
   en vez de `break`), un capítulo grande y muy relevante pierde frente a varios pequeños y menos
   relevantes → justo lo que pasó con el 9.
3. **Framing deshonesto:** al modelo se le entrega el recorte como *"LIBRO ANOTADO"*
   ([panel.js L567](js/ai/panel.js#L567)) sin decirle que es parcial → inventa que el usuario pegó un texto
   incompleto y pide que pegue más. Sin sentido en una app donde el libro entero ya está cargado.

**Solución — RAG por pasaje, agéntico, cacheado en el cliente.** Aprovecha dos activos ya montados:
las anclas `[[aN]]` a nivel de bloque ([`js/ai/segment.js`](js/ai/segment.js)) = pasajes con CFI listos
para indexar y citar, y el function-calling (`chatTools`, ya usado en
[`attenuation.js`](js/ai/attenuation.js)).

- **Índice de pasajes por libro** (keyed por hash, en IndexedDB):
  - **BM25 léxico** siempre (índice invertido en el navegador; cero API, cero coste). Fuerte en nombres
    propios y locators ("capítulo 9", "Raft", "consensus").
  - **Embeddings** cuando el proveedor BYOK expone `/embeddings`: se calculan una vez, se cachean, y la
    similitud coseno se hace en JS (miles de vectores → ms, sin servidor).
- **Retrieval como herramienta del agente** (no pre-inyección fija):
  `search_book(query)` (top-k híbrido, fusión RRF) y `read_chapter(n|título)` (filtro por metadato del
  TOC). Así *"flashcards del capítulo 9"* dispara `read_chapter(9)` automáticamente.
- **Router de query:** referencia estructural → `read_chapter`; conceptual → `search_book`. Resuelve el
  caso reportado de forma determinista.
- **Grounding honesto:** pasar el **TOC completo como mapa** + decirle que el texto es un extracto
  recuperado; si le falta algo, que llame a la herramienta o pida abrir el capítulo, **nunca** que peguen
  texto. (Toca [`js/ai/panel-template.js`](js/ai/panel-template.js) `systemPrompt`.)
- **Evaluación (no opcional):** ~15-20 preguntas doradas por libro (pregunta → ancla esperada) y medir
  *recall@k*. Sin eso, "mejoré el retrieval" es fe.

**Fases (por ROI):**
- **Fase 1a ✓** _(entregada, ver CHANGELOG 2026-07-02)_ — retrieval **por pregunta** a nivel de **pasaje**
  con BM25 ([`js/ai/retrieval.js`](js/ai/retrieval.js)) + router de capítulo (número/título) + prompt
  honesto con mapa TOC. Inyección (mantiene streaming), sin bucle de herramientas. **Arregla el bug
  reportado.**
- **Fase 1b ✓** _(entregada, ver CHANGELOG · [DECISIONS.md ADR-009](DECISIONS.md))_ — retrieval como
- **Fase 3 ✓** _(entregada, ver CHANGELOG · [DECISIONS.md ADR-011/012](DECISIONS.md))_ — *sentence-window*
  (`withNeighbors`, cada acierto arrastra sus vecinos del mismo capítulo) + arné de **evaluación recall@k**
  ([`tests/retrieval.spec.ts`](tests/retrieval.spec.ts)) como suelo de regresión.

**Prerrequisito — ✓ verificado** (2026-07-03, sobre el EPUB real de DDIA): la segmentación **sí** emite
`## 9. Consistency and Consensus` idéntico al TOC. El bug real era otro (atribución por subtítulos, ver
[DECISIONS.md ADR-006](DECISIONS.md) y CHANGELOG), ya corregido. Presupuesto de contexto ahora adaptativo
([ADR-007](DECISIONS.md)): 60k normal, ~110k al nombrar un capítulo.

### IA7 — Reescritura de consulta por defecto (HyDE-lite) · `M` · **F1+F2 ✓ · F3 ✓ (2026-09-22)**

> **Estado: F1+F2 entregadas (2026-07-30); F3 (caché + gate agéntico) entregada 2026-09-22** —
> y al medir el baseline salió que la expansión estaba ROTA en producción (hallazgo abajo).

**Contrato (EV5, antes de implementar F3).**
- Batería: golden IA7 ([`tests/retrieval-hyde.spec.ts`](tests/retrieval-hyde.spec.ts), @live DDIA) —
  la única que mide recall cross-lingüe real sobre el libro canónico.
- Métrica primaria: **ES→EN top-40 ≥ 4/5 con expansión** (baseline F2, 2026-07-30). Determinista
  (targets léxicos en top-40, sin juez).
- Baseline del día: **roto — ES→EN 0/5 con expansión** (run `evals/runs/ia7-f3-baseline-2026-09-22.log`,
  2026-09-22): 11/11 expansiones `null`. El test de F2 ya no pasaba de fiable.
- Secundarias (invariante): EN top-40 no empeora (la unión nunca quita); latencia de expansión
  p50 < 7 s (el timeout actual).
- Time-box: 2 ciclos. Si el gate agéntico sobre el union baja el recall de la primaria, se revierte
  el gate (la caché no toca calidad) y se cierra con hallazgo.

**Hallazgo F3 (la causa de los `null` — la abierta del BACKLOG, resuelta midiendo).** El modelo
lite del preset `nan` era `qwen3.6`, que hoy es un modelo reasoning que **no emite `content`**:
con el prompt real de expansión gasta ~16 s y ~4.000 caracteres en `reasoning_content` y devuelve
`content` vacío → `parseExpansion` → `null` SIEMPRE (el fallback a pregunta cruda lo cubría en
silencio, y el cross-lingüe —su único caso donde mueve la aguja— quedó sin puente léxico). Sondeo
con el prompt real (2026-09-22): `qwen3.6` 16,2 s/0 ch/NO · `deepseek-v4-flash` 3,2 s/373 ch/**OK** ·
`gemma4` 7,0 s/235 ch/OK al límite. Fix: el preset pasa a `liteModel: 'deepseek-v4-flash'`
(measured, dentro del presupuesto con margen). Caché y gate no tocan calidad: la caché solo
evita repeticiones, y el gate pasa a mirar el union (crudo ∪ expansión) en vez del crudo, ahora
que la 1ª recuperación es buena — el comentario antiguo de `buildContext` lo tenía deliberadamente
congelado al crudo; F3 es la decisión contraria, medida.

**Problema.** BM25 falla en preguntas **conceptuales/parafraseadas** (las palabras de la pregunta no están
en el texto) y devuelve pasajes de alta coincidencia léxica pero sentido equivocado. La expansión agéntica
(Fase 1b de [IA5](#ia5--retrieval-profesional-rag-por-pasaje-agéntico--l--sustituye-a-ia4)) solo salta en
retrieval débil (sin capítulo nombrado + pocos aciertos BM25), así que ese caso se cuela.

**Solución — unión, no sustitución.** Una llamada barata al LLM (BYOK, sin infra nueva) genera una
**expansión** de la pregunta: `{ terms: [palabras clave en el idioma del libro], hypothetical: "respuesta
plausible de 1-2 frases" }` (HyDE). El retrieval hace BM25 sobre la pregunta **cruda ∪ la expansión** y
une (dedup) los aciertos. La unión conserva la precisión léxica de BM25 en nombres/términos y **suma**
recall conceptual → riesgo de regresión mínimo (en el peor caso no ayuda, nunca quita).

**Integración** ([`js/ai/query-expand.js`](js/ai/query-expand.js) nuevo + `deliver`/`buildContext` en
[`panel.js`](js/ai/panel.js)): la expansión se genera en `deliver` (estado "entendiendo la pregunta…"),
con **gate** (solo si hay key, libro listo y NO se nombró capítulo — ahí la intención ya es explícita),
**timeout + fallback** a la pregunta cruda ante cualquier fallo. El router y el capítulo actual siguen
sobre la pregunta cruda; solo el paso BM25 usa la unión.

**Resultado F3 (post-fix, run `evals/runs/ia7-f3-post-2026-09-22.log`, DDIA real):**
- **ES→EN: crudo 0/5 → con expansión 4/5** — métrica primaria del contrato cumplida; queda
  en el nivel del hallazgo histórico de F2. Las expansiones parseadas pasan de 0/11 a 10/11
  (el `null` restante es la variación conocida; el fallback lo cubre y el golden pasa).
- Invariante EN intacta: top-40 5/6 → 5/6 (la unión nunca quita).
- Latencia: el golden entero bajó de ~1,5 min a ~45 s (llamadas de expansión que antes
  colgaban hasta el timeout de 7 s ahora resuelven en ~3 s).
- Gate agéntico sobre el union: cubierto deterministamente en
  [`tests/query-gate.spec.ts`](tests/query-gate.spec.ts) — con expansión buena el turno
  cross-lingüe NO dispara la ronda agéntica (2 llamadas, no 4); con expansión rota el
  fallback conserva la red de seguridad. La caché (misma pregunta → 1 llamada, null no
  cacheado) también ahí.

**Fases:** F1 ✓ (módulo + integración con unión y fallback) · F2 ✓ (golden @live sobre DDIA real,
[`tests/retrieval-hyde.spec.ts`](tests/retrieval-hyde.spec.ts)) · **F3 ✓ (2026-09-22)**: caché por
pregunta (en memoria, LRU 40, solo aciertos, clave con modelo lite), gate agéntico sobre el union,
y el fix del lite model que resucitó todo. Pendiente menor: el `null` residual de expansión
(variación del modelo; el fallback ya lo cubre) · presupuesto de latencia con el modelo lite ya
verificado en el sondeo F3.

**Hallazgo de F2 (medido, DDIA real, `npm run test:ai`):**
- **Mismo idioma (EN):** BM25 crudo ya recupera **6/6** a top-40; la expansión **no mejora el recall**
  (coherente con [ADR-014](DECISIONS.md): BM25 es fuerte en consultas léxicas) pero **nunca empeora**
  (invariante de la unión, verificado).
- **Cross-lingüe (ES→EN, el caso real del usuario):** crudo **0/5** → con expansión **4/5**. Aquí HyDE
  **mueve la aguja de verdad**: el usuario lee libros técnicos en inglés preguntando en español, y sin la
  expansión BM25 no cruza la barrera del idioma. Este es el valor principal de IA7, no el mismo-idioma.

**Abiertas:** ~~¿subir el gate al idioma?~~ **cerrada en sí (2026-07-30, ADR-028)**: cruzando idiomas
se expande SIEMPRE, aunque se nombre capítulo — sin puente léxico BM25 no tiene nada que emparejar. ·
~~reducir los `null` de expansión~~ **cerrada en F3 (2026-09-22)**: la causa no era variación del
modelo sino el modelo lite (`qwen3.6` no emitía content; ver hallazgo arriba) — 10/11 parseadas ·
~~presupuesto de latencia~~ **verificado en el sondeo F3** (~3 s con `deepseek-v4-flash`, margen
dentro del timeout de 7 s). Nota 2026-07-16: la expansión (y la atenuación) ya van con el
**modelo lite** ([ADR-022](DECISIONS.md)) — con el fix, esa promesa vuelve a ser cierta.

### EV1 — Batería de evals por persona (LLM-as-judge) · `M` · **plan escrito**

> Plan completo en [`docs/EVALS.md`](docs/EVALS.md) (2026-07-16).

Medir la calidad de los artefactos (flashcards, resumen citado, mindmap, chat) por **persona del
LAUNCH_PLAN** (estudiante Anki, lector técnico, opositor PDF, no-ficción), con fixtures con licencia
libre, checks deterministas (anclas `[[aN]]`, cloze, dedupe) + juez LLM de otra familia con rúbrica
ponderada, y un informe por run con deltas. Primer uso: validar [ADR-022](DECISIONS.md) comparando
`deepseek-v4-flash` vs `qwen3.6` vs `mimo-v2.5` como modelo principal. Fases F1-F3 en el doc.

> **Plan de mejora derivado de los evals (2026-07-16), por prioridad:**
> **1** [EV2](#ev2--batería-smoke--doble-juez-f3--s---2026-07-16) smoke+doble juez ✓ ·
> **2** [IA8](#ia8--flashcards-guiadas-por-objetivo-en-libros-grandes--m---2026-07-16) flashcards por objetivo ✓ ·
> **3** [P14 F2](#p14--mapa-mental---l--artefacto-de-marketing) mindmap map-reduce ✓ ·
> **4** [PDF6](#pdf6--segmentación-estructural-de-pdfs-planos-temarioslegales--m---2026-07-16) PDFs planos ✓ ·
> **5** [EV3](#ev3--re-candidatear-mimo-v25-como-modelo-principal--s---evaluado-2026-07-17-deepseek-se-queda) mimo principal ✓ (veredicto: deepseek se queda) ·
> **6** prompts de fidelidad/pertinencia (dentro de EV2) ✓ (2026-07-17: tarjetas 3.6→3.9
> con atom/util 4.8/4.8 vía prompt procedimental; pertinencia de citas NO se mueve por
> prompt — es retrieval del aparato crítico → insumo de IA5 Fase 2; EVALS.md §Segundo ciclo) ·
> **7** [IA5 Fase 2](#ia5--retrieval-profesional-rag-por-pasaje-agéntico--l--sustituye-a-ia4) embeddings activables.

### EV2 — Batería smoke + doble juez (F3) · `S` · **✓ (2026-07-16)**

El multiplicador del resto del plan. Dos piezas:
- **Smoke**: 1 fixture pequeño, 5 tarjetas, 1 trozo, resumen breve (~90s por ciclo) para iterar
  prompts sin pagar los ~35 min del run completo. Primeros usos: fidelidad en literatura (P4
  estancada en ~3.8 — las tarjetas extrapolan al parafrasear narrativa) y pertinencia de citas
  del resumen (3-4/5 persistente).
- **Doble juez con medición de acuerdo** (F3 de EVALS.md): un juez solo tiene ruido de ±0.5
  (medido: el mismo artefacto puntuó 4.2 y 3.7). Dos jueces + flag de desacuerdo convierten
  "creo que mejoró" en "mejoró". El código del juez ya está parametrizado (`EVAL_JUDGE`).

### IA8 — Flashcards guiadas por objetivo en libros grandes · `M` · **✓ (2026-07-16)**

**Evidencia (EVALS.md §F2):** cobertura de conceptos 1/8 en Pro Git y 3/8 en la Constitución —
15 tarjetas repartidas a ciegas (round-robin uniforme) sobre 40k tokens muestreados.
**Diseño:** conectar dos sistemas que ya existen — los **ratings de atenuación** (cacheados en
DB, discriminan Δ+0.65) ponderan el muestreo `BOOK_TOKENS` de `gatherScope`: más cupo a los
capítulos relevantes al objetivo, menos a la paja. Sin ratings (sin objetivo/TOC), round-robin
actual. Además: sugerir 30 tarjetas en la UI cuando el libro es grande. Cierre: re-run de P2/P3.

### EV3 — Re-candidatear mimo-v2.5 como modelo principal · `S` · **✓ evaluado (2026-07-17): deepseek se queda**

Run `ev3-mimo` (P1+P4, flujo completo, juez deepseek): **el fix de idioma funcionó** (cero
gates de idioma, tarjetas fid 4.9) y es ~30-40% más rápido (tarjetas 94-125s vs 115-167s;
resumen 72-78s vs 102-148s). PERO la **pertinencia de citas del resumen es su punto débil
persistente (3/5 en ambas baterías**, vs 4-5 de deepseek) — y las citas son el foso del
producto. **Veredicto: deepseek sigue de principal**; mimo queda como visión (donde es el
único fiable) y como alternativa documentada para quien priorice velocidad sobre citas.
Se re-evalúa si mimo mejora o si la pertinencia se arregla por prompt (EV2/smoke).

### EV5 — Presupuesto y contrato ANTES de implementar · `S` · **✓ (2026-09-12)**

El bucle de mejora medía **después**: sin baseline previo, una mejora de +0.3 y el ruido del
juez (±0.4-0.5) son indistinguibles — y ya se gastaron 4 runs en `pertinencia_citas` antes de
concluir que no era el prompt. Además, las comparaciones eran "contra el run anterior" y los
runs están gitignored: la mejora verificada no dejaba rastro que la protegiera.

**Entregado:**
- [`evals/budgets.mjs`](evals/budgets.mjs) — la valla, hermana de la de `tests/perf.spec.ts`.
  Valla = mínimo observado en runs completos comparables − margen, citando los runs de cada
  número. Cubre lo GRADUAL (notas del juez, contadores); los gates de `check.mjs` siguen
  cubriendo lo binario y no se duplican.
- `eval:score` **sale con código 1** si un presupuesto se rompe; el REPORT.md lista los rotos.
  Una métrica ausente cuenta como rota (el arnés se pudre sin avisar — pasó con EV1 y Studio);
  los runs smoke y los `evalVersion: 1` avisan pero no fallan, porque no son comparables.
- El **contrato** de [`docs/EVALS.md` § EV5](docs/EVALS.md): baseline con nombre de run,
  métrica primaria determinista o que sobreviva al ruido, y time-box pactado antes.

**Verificado en caliente (runs `2026-09-12` P1+P4 y `2026-09-13` las 4):** 36/36 en verde tras
recalibrar dos presupuestos con lo que enseñaron. La valla ya ha pagado su coste tres veces:
- Destapó que la cobertura dorada salía **0/N en las 4 baterías** por un JSON truncado —la
  llamada del juez sin cupo propio ni aviso de parseo—, un fallo que llevaba meses saliendo como
  "ruido del criterio". Arreglado; **pendiente re-medir si ahora es señal y merece valla**.
- Bajó `p3 · summary.*` de 4 a 2: el 5/5 que la fijó venía de UN run y no se reprodujo (3/3 en
  los otros dos). El comentario ya avisaba del riesgo; ahora está medido.
- Bajó `mindmap_branches` de 6 a 5: las 8 ramas del baseline eran el índice copiado, anterior a
  P14 F7. La valla medía el comportamiento viejo.

Y dos rojos del 12-sep resultaron ser varianza al repetir 24 h después (P14 F7 y TEC9) — la regla
del efecto mínimo detectable evitó "arreglar" dos cosas que no estaban rotas.

---

### IA10 — Pregúntale a tu biblioteca: búsqueda en todos los libros para agentes · `L` · **F0 ✓ · F1 ✓ · F2 ✓ · F3 ✓ (2026-10-20); falta medir en el Worker con tu índice**

> Decisiones en [ADR-059](DECISIONS.md) (`ACEPTADA` con las medidas de F0). Hermana de
> [IA9](BACKLOG.md#br-10--preguntar-a-varios-libros-a-la-vez-desde-la-app): IA9 cruza fuentes **dentro
> de la app**; IA10 lo hace para un agente externo por el MCP remoto (P28 + MON4). Comparten el
> núcleo de ranking (F2), no la plomería.

**El caso (medido el 2026-10-20 con el MCP remoto).** «¿Qué tenemos sobre ontologías?»:
- Hicieron falta **9 llamadas**. El agente eligió los candidatos **adivinando por el título**.
- De los 5 candidatos sin leer, **4 no tenían texto en el sync**: Building Knowledge Graphs,
  Agentic GraphRAG, Data Mesh y DDD Distilled. Son justo los libros que más interesaba consultar.
- Essential GraphRAG dio **0 resultados** para «ontology»: la búsqueda es por palabras.
- La respuesta solo pudo salir de los dos libros ya trabajados.

**El diagnóstico.** El texto del sync se diseñó para que un agente lea **un** libro contigo:
- se trocea al **abrirlo** (`sync/book-text.js`: «se sube en cuanto se trocea»);
- se busca libro a libro (`search_book` descifra el `search.txt` de ese libro);
- y solo por palabras.

«¿Qué dice mi biblioteca de X?» es otro caso de uso: **toda** la biblioteca, incluidos los libros
sin abrir, y por significado. No se arregla estirando `search_book`; hace falta una capa nueva.

**Lo que ya existe y se reutiliza (no se reinventa):**
- Formato del texto en el sync y plegado `foldSearch`: `sync/book-text-build.js`, puro y compartido
  app ↔ MCP.
- **Trocear sin abrir el lector:** `ensureSegmented` en `ai/study.js` ya parsea el EPUB/PDF sin IA,
  para la cola de repaso.
- Reglas de IA9 que aplican tal cual:
  - ids cualificados `bookId:aN`;
  - puntuar **por fuente** y mezclar en round-robin, porque el idf de índices distintos no se
    compara y un top-k global lo acapara el libro más verboso.
- Expansión de la consulta (IA7): ES→EN de 0/5 a 4/5 en DDIA.
- Arnés de recall@k (`tests/retrieval.spec.ts`) y el contrato EV5.

**Las restricciones que mandan sobre el diseño (números, no opiniones):**
1. **CPU del Worker: 10 ms** por petición en el plan gratuito. Las tools de hoy ya gastan 13–32 ms
   (ver MON4: vigilar el 1102).
   - Descifrar y recorrer el `search.txt` de 30 libros en cada consulta no cabe.
   - Tampoco el coseno sobre todos los pasajes: 60k × 1024 floats son ~245 MB.
2. **R2:** el sync en prueba va con `CAP_CLASS_A` 100k/mes y 1 GB (`workers/sync/wrangler.jsonc`),
   y lo gratis se comparte con `share`. **Nunca se paga.**
   - Un índice que reescriba 256 ficheros por libro importado agota las escrituras con pocos
     usuarios.
3. **Cifrado de extremo a extremo:** el Worker solo lee el texto con un token `text`, descifrando
   en memoria durante la petición (`mcp.js · unwrap`).
   - Nada de una base vectorial en claro (Vectorize): **los embeddings se pueden invertir** y dejan
     ver el texto.
   - Mandar el texto a un proveedor de embeddings es una decisión de privacidad explícita, no un
     detalle técnico.

**Diseño (resumen; el porqué, en ADR-059):**
- **A — El índice se construye en el dispositivo, al importar el libro, no al abrirlo.**
  - Un trabajo de fondo trocea todo libro con fichero en el equipo.
  - El Worker no construye nada.
- **B — Un índice de biblioteca particionado por término.**
  - Una consulta lee unos pocos ficheros pequeños: uno por término, más uno de estadísticas.
  - No descifra libros enteros.
  - La forma exacta (cuántas particiones, base más deltas por libro y compactación) se decide en F0
    con medidas de CPU y de operaciones R2.
- **C — Resultados agrupados por libro**, con k pasajes por libro.
  - Cada pasaje lleva capítulo, ancla y la marca «lo subrayaste».
  - Hay un apartado **«no buscado»** con cada libro que no entró y por qué: sin texto, fichero en
    otro equipo o índice viejo.
  - El agente no puede afirmar «no hay nada» sin saber qué se quedó fuera.
- **D — La semántica, primero por el agente que llama.** El cliente del MCP ya es un LLM.
  - `search_library` acepta `queries[]` (hasta 5) y su descripción le pide sinónimos y los términos
    en el idioma del libro. Es IA7 hecho por quien llama, gratis.
  - Los embeddings solo entran si la medición de F4 enseña un hueco.
- **E — Los subrayados y notas puntúan.** Lo que el lector marcó pesa más, y se dice.
- **F — Un núcleo puro de ranking compartido**, como `book-text-build.js`.
  - Lo usan el MCP (Node y Worker) y, más adelante, IA9 en la app.
  - Así hay una sola implementación del BM25 por fuente y de la mezcla.

**Contrato (EV5, antes de escribir código):**
- **Batería:** 15–20 preguntas reales sobre la biblioteca de Luis.
  - Cada una con los **libros** esperados y, cuando se pueda, el ancla.
  - Mezcla: concepto en español sobre libros en inglés («ontologías»), término exacto («Raft»),
    paráfrasis («cómo acordar entre réplicas») y tema transversal («evaluar agentes»).
  - **Va fuera del repo** (`evals/private/`, en `.gitignore`), porque el repo es público y la
    biblioteca es personal.
  - Gemela pública con libros de dominio público para CI.
- **Métrica primaria:** recall de libros @5 ≥ 90 % (está en los 5 primeros libros devueltos).
- **Secundarias:**
  - pasaje esperado en el top-3 de su libro ≥ 70 %;
  - **≤ 3 llamadas** por pregunta (hoy, 9);
  - CPU p95 de `search_library` ≤ 40 ms en `wrangler tail`, y ningún 1102 con 10 consultas en
    paralelo. Revisado en F0: el plan decía ≤ 10 ms, pero solo el coste fijo de autenticar ya son
    unos 10 ms.
  - ≤ 40 lecturas R2 por consulta (el plan decía ≤ 1 + términos, pero los bloques de texto de los
    pasajes también cuentan);
  - escrituras R2 por libro importado ≤ 20.
- **Baseline:** el flujo de hoy (list_books, search_highlights y search_book por candidato), medido
  sobre la misma batería **antes** de F1, con nombre de run.
- **Time-box:** F0–F4 en 2 ciclos de medición. Si con `queries[]` la primaria no llega al 90 %, F5
  se abre con ese dato; si llega, F5 se cierra con hallazgo.

**Fases:**
- **F0 — Medir y decidir** `S` · **✓ (2026-10-20)**
  - Batería de 20 preguntas en `evals/private/ia10-library.json`, revisada por Luis. El runner
    reproducible es [`evals/ia10-baseline.mjs`](evals/ia10-baseline.mjs).
  - **Baseline** (runs `ia10-f0-baseline-2026-10-20` e `ia10-baseline-2026-10-20`):
    - recall de libros @5: **65–70 %**, según cuántas búsquedas se pierdan por el 1102 (72 en el
      segundo run, aun con reintentos);
    - al menos un libro esperado en el top-5: 85–90 %;
    - **55 llamadas y 38 s por pregunta**.
  - En el primer run, los 13 fallos fueron **11 de cobertura** (16 de 32 libros sin texto) y **2 de ranking** (Harness, el
    libro pequeño, queda por debajo de los grandes).
  - **CPU** (`wrangler tail`): `search_book` gasta unos 10 ms fijos más unos 10 ms por MB, hasta
    41 ms en el libro de 3 MB. **Con 10 a la vez sobre ese libro, 3 dan el error 1102**, y en la
    batería salieron 540.
  - La búsqueda solo casa la palabra exacta: en Essential GraphRAG, «ontology» da 0 y «ontologies»
    da 1.
  - Diseño fijado en ADR-059:
    - 64 particiones, una base y hasta 4 deltas, compactadas en el dispositivo;
    - stemmer EN/ES;
    - BM25 por libro, con el libro ordenado por sus mejores pasajes y no por cuántos aciertos tiene;
    - almacén de pasajes en bloques de 16 KB leídos por rango.
  - Aparte, `list_books` gastó **97 ms** de CPU y 4,5 s; mirarlo junto a F3.
- **F1 — Todos los libros con texto** `M`
  - Sacar `ensureSegmented` de `study.js` a un módulo compartido.
  - Cola de fondo: un libro cada vez, en `requestIdleCallback`, se pausa si el lector abre un libro,
    y se reanuda.
  - Arranca al conectar un token con `text` y tras cada sync bien acabado (los mismos disparadores
    que `backfill`).
  - **Estado visible en Ajustes → Datos → Agentes:** «Texto para agentes: 28 de 32 libros», y cuáles
    faltan y por qué. El caso típico: el fichero solo está en otro equipo.
  - **Varios equipos:** qué está subido lo dice el servidor (las huellas en el índice del texto), no
    el `localStorage` de cada uno. Así dos equipos no trocean ni suben el mismo libro.
  - **Cupo:** el texto cuenta en el almacenamiento del usuario. Antes de subir se comprueba el tope,
    y si no cabe se avisa, sin bloquear la app.
  - **Hecho (2026-10-20):**
    - `ai/segment-file.js` trocea sin lector; lo usan `study.js` y la cola.
    - `sync/book-text.js · backfill` es ahora la cola: recorre la biblioteca, no solo lo troceado.
      Espera en reposo y, con el lector abierto, hasta que se cierre (observa la clase `reading`).
    - El servidor manda: lista `text/*.json` (D1, sin operaciones R2) y lee solo los índices cuyo
      etag cambió, para saber su `TEXT_FORMAT` y `SEG_VERSION`.
    - Un libro que no da texto (no se abre, o un PDF escaneado) se anota con su `SEG_VERSION` y no
      se reintenta en cada sync.
    - `coverage()` alimenta «Texto para agentes: X de N libros» con los que faltan agrupados por
      motivo, y un botón «Preparar ahora».
    - Test: `tests/bookreader-mcp.spec.ts` · «Texto para agentes…».
  - **Pendiente, para F2:** borrar el texto de un libro dado de baja; va con las lápidas del índice.
- **F2 — Índice de la biblioteca** `M`–`L`
  - Constructor puro (`sync/library-index-build.js`): términos plegados y **reducidos a su raíz**
    (stemmer EN/ES compartido) → postings `(bookId, aN, tf)` más estadísticas por libro (pasajes,
    longitud media y df).
  - **64 particiones, base más ≤ 4 deltas**, compactación en el dispositivo y lápidas al borrar
    (ADR-059). Versionado con `INDEX_FORMAT`.
  - Almacén de pasajes por libro: bloques de 16 KB sellados por separado y leídos por rango.
  - **Se actualiza por libro**: alta, re-segmentación (`SEG_VERSION`) y **baja**. Borrar un libro
    borra su rastro del índice; es un requisito, no una mejora.
  - El texto de las particiones va cifrado como el resto (`sync-crypto.js`, `pathId`).
  - Tests de propiedad: un índice construido de golpe ≡ uno construido libro a libro, y añadir y
    quitar un libro deja el índice como estaba.
  - **Hecho (2026-10-20):**
    - **Núcleo puro** en `sync/library-index-build.js`:
      - raíces y palabras vacías EN/ES;
      - postings con delta en base 36, `*tf` y la longitud del pasaje en una letra (escala log);
      - ficheros con tabla de libros, y en los deltas, secciones por partición;
      - almacén y `searchIndex`, con BM25 por libro, idf de la biblioteca y `focus`.
    - **Constructor** `sync/library-index.js` (`createIndexer(io, base)`, sin navegador):
      - indexa desde el texto del servidor, no el local, para que las anclas sean las que lee el
        agente;
      - un alta son 3 escrituras;
      - compacta al pasar de 4 deltas, con una generación nueva y el manifiesto por CAS;
      - la baja es una lápida más compactación;
      - un barrido quita lo huérfano con más de 10 min.
    - **En la cola de `book-text.js`**, tras el texto: indexa lo nuevo y da de baja los libros
      borrados, también su texto, que era lo pendiente de F1. Ajustes cuenta cuántos hay en el
      índice.
    - **Almacén:** `sync-crypto.js · sealBlocks/openBlock`, con la ruta, la posición y el total como
      datos asociados.
      - `writeBlocks` en el proveedor de la app.
      - `readBlocks` en el Worker (rango de R2), en el MCP local y en el de memoria.
    - **Tests:**
      - `mcp/test/library-index.test.mjs` (10);
      - `workers/sync/test/mcp-index.test.mjs` (rango y manipulación);
      - `tests/bookreader-mcp.spec.ts` · «Índice de la biblioteca…».
    - **Escala**, con una biblioteca sintética de 32 libros y 5M palabras Zipf (`scratch/ia10/scale.mjs`):
      - 15,2 escrituras por libro;
      - particiones de 213 KB de media (658 KB la mayor), deltas de unos 490 KB y manifiesto de
        43 KB;
      - una consulta de 5 frases y 15 términos: 14 lecturas, 7 ms de CPU p50 y 24 ms p95 en Node,
        sin descifrar.
      - La medida en el Worker de verdad va en F3.
- **F3 — `search_library` en el MCP** `M`
  - Argumentos:
    - `query` o `queries[]` (≤ 5);
    - `shelf` opcional, para limitar el ámbito a una estantería, como en P12 e IA9 D;
    - `perBook` (3 por defecto) y `books` (8 por defecto).
  - Devuelve por libro: puntuación, pasajes (`bookId:aN`, capítulo, texto con contexto) y
    `highlighted`. Fuera de los libros, `notSearched`.
  - Funciona en el MCP remoto (Worker) y en el local (Node), con el mismo núcleo. Permiso `text`.
  - La descripción de la tool enseña el método: expandir la pregunta y después `read_chapter` sobre
    lo prometedor.
  - Test de presupuesto: una consulta de 5 términos sobre 40 libros sintéticos no pasa de N lecturas
    ni de 10 ms de CPU medidos en Miniflare.
  - **Hecho (2026-10-20):**
    - **Dónde:** `mcp/src/library-search.mjs`, en el MCP remoto (Worker, desplegado) y en el
      local. La fuente lee el índice con `indexFile` e `indexBlocks`.
    - **Presupuesto:** `MAX_READS` = 40. Si los pasajes no caben, salen sin texto y la respuesta
      lo dice en `notes`.
    - **`notSearched`:** los libros de la biblioteca (o de la estantería) que no están en el índice.
    - **`shelf`:** incluye las subestanterías y las inteligentes (`booksIn`).
    - **Desviación del plan:** no se marca `highlighted` por pasaje. Saberlo obliga a leer el
      fichero de cada libro (con conversaciones, a veces megas), y no cabe en la CPU del
      Worker. La descripción manda a `search_highlights`.
    - **Tests:** `workers/sync/test/mcp-index.test.mjs`, con un dispositivo que indexa con
      `createIndexer` cifrando como la app y un agente por `/mcp`. La consulta de prueba gasta 7
      lecturas de R2.
    - **Pendiente:** CPU p95 y la prueba de 10 consultas en paralelo contra el Worker real, en
      cuanto un equipo de Luis construya el índice. Va con F4.
- **F4 — Medir y decidir la semántica** `S` · **medido 2026-11-24 (run `ia10-f4-2026-11-24`)**
  - La batería entera contra producción: `queries[]` ON y OFF.
  - Runner: [`evals/ia10-f4.mjs`](evals/ia10-f4.mjs), con cuatro modos y una llamada a
    `search_library` por pregunta.
  - **Resultado** (recall de libros @5, 80 libros en la biblioteca):

    | Modo | Recall @5 | Al menos uno |
    |---|---|---|
    | `off`: la pregunta tal cual | 33 % | 39 % |
    | `on`: las `queries` de la batería | **92 %** | 100 % |
    | `both`: pregunta más queries | 90 % | 100 % |
    | `agent`: queries de `deepseek-v4-flash` leyendo la descripción de la tool | 78 % (18 de 20) | 100 % |

  - **La primaria pasa** (`on` ≥ 90 %): según el contrato, F5 se cierra con hallazgo. La
    semántica la pone quien expande la consulta.
  - **Pero el caso realista (`agent`) se queda en 78 %.** Dos causas:
    - **Batería vieja.** Se escribió con 32 libros y hoy hay 80. Varios «fallos» son libros nuevos
      que también responden («Evals for AI Engineers», «AI Agents: The Definitive Guide»,
      «CS336»). Hay que revisar los `expect` con Luis.
    - **El agente no siempre traduce.** En `atahualpa` solo escribió queries en español y no salió
      «Guns, Germs, and Steel», que está en inglés. Es justo el hueco que cerrarían los embeddings
      multilingües. Lo barato primero: reforzar en la descripción de la tool que al menos una
      query vaya en el idioma de cada libro.
  - **Fiabilidad:** en la segunda pasada, 38 respuestas 5xx (503) y 8 consultas perdidas tras 3
    reintentos. Cloudflare confirma el 1102 (CPU): 30 cortes el 24-nov y ninguno desde el 11-dic. El
    22-dic la búsqueda pasó a leer en lotes (−40 % de CPU en local), pero sigue por encima de los
    10 ms del plan gratuito: si vuelven los cortes, toca el plan de pago de Workers o partir la consulta.

**Riesgos:**
- **CPU 1102:** la tool corta por presupuesto (lee menos particiones y lo dice en `notSearched`),
  nunca falla a medias.
- **Índice viejo tras re-segmentar:** las anclas cambian. La huella del texto va en el índice, y si
  no casa, ese libro sale en `notSearched` hasta reconstruirlo.
- **Inyección de instrucciones:** el texto de los libros no es de fiar; la salida va marcada como
  contenido, como en `read_chapter`.
- **Coste en el móvil:** trocear 30 libros gasta batería. Va de uno en uno, en reposo, y se puede
  pausar.

**Fuera de alcance:**
- Descubrir libros fuera de la biblioteca.
- Una base vectorial en claro.
- El plan de pago de Workers.
- Buscar en libros cuyo fichero no está en ningún equipo del usuario.

### IA11 — Materia final fuera del índice de búsqueda · `S`–`M` · **✓ hecho 2026-11-03 (ver CHANGELOG)**

> **Entregado** (`baa3211`, Worker `87d95fb2`, Pages `55e97ac`): decidido al buscar con los títulos
> del TOC, sin marcar nada al construir (así vale para los libros ya subidos). hit@5 0,654 → 1,0 y
> materia auxiliar en el top 5 53,8 % → 0 % sobre 26 consultas cortas. Detalle en CHANGELOG.

**El caso (medido el 2026-11-02).** `search.txt` lleva una línea por pasaje con **todo** el texto del libro,
así que el índice analítico del propio libro compite con el cuerpo. En *Protocols* (Huberman),
`search_book "melatonin"` devolvió **sólo** entradas del capítulo `Index` — ninguna del cuerpo que las
explica.

**Cuánto pesa, medido por libro** (capítulos cuyo título es exactamente `Index`/`Notes`/`Glossary`/etc.):

| Libro | Basura | Palabras |
|---|---|---|
| Protocols | 22,2 % | 52.227 (Notes 41.850 + Index 10.377) |
| AI Agents: The Definitive Guide | 16,7 % | 15.913 |
| Agentic GraphRAG | 13,1 % | 15.222 |
| SRE 2nd | 7,4 % | 22.239 |

**Lo que ya existe.** `searchLines()` ([`mcp/src/text-tools.mjs`](mcp/src/text-tools.mjs)) puntúa BM25
sobre esas líneas, y el `toc.chapters` que genera
[`app/js/sync/book-text-build.js`](app/js/sync/book-text-build.js) ya lleva `title` por capítulo: clasificar
es leer un campo que ya está. En la app el camino equivalente es
[`js/ai/retrieval.js`](app/js/ai/retrieval.js) (IA5 Fase 1a).

**Diseño.** Al construir `text/<id>.json`, marcar el capítulo `aux: true` con una regla por título
(`^index|notes|glossary|references|bibliography$`), y en `searchLines` **omitirlos** del puntuado — o
penalizarlos ×0,2 si se prefiere degradar en vez de excluir. `read_chapter` sigue devolviéndolos si alguien
los pide: no se borra texto, se deja de premiarlo.

**Contrato (antes de implementar).**
- Batería: la de IA5 que ya existe **más** una nueva de «queries cortas» (10 preguntas de un término con
  respuesta conocida en el cuerpo, en libros con índice pesado).
- Métrica primaria: `recall@5` del ancla del cuerpo. **Determinista** (ancla esperada, no juez).
- Baseline: **sin medir** — es lo primero que hay que tomar, con la biblioteca de hoy.
- Time-box: una tarde de medición, una de implementación.

**Fuera, a propósito.** Recortar el texto que ve el humano: el índice del libro le sirve.

### IA15 — La expansión IA7 sin razonamiento: no caducar en silencio · `S`

**El caso (medido en IA14, 2026-11-07).** `expandQuery` llama al modelo lite con el razonamiento
encendido (`chatStream` lo trae por defecto). Con `deepseek-v4-flash` eso tarda 8–40 s, pasa el
`EXPAND_TIMEOUT_MS` de 7 s y devuelve `null`: el turno sigue con la pregunta cruda sin avisar. Falló en
6 de 36 preguntas, y en una pregunta en español sobre un libro en inglés dejó BM25 sin un solo pasaje.
Con `thinking: false` la misma llamada tarda 2,6–3,3 s.

**Contrato (antes de implementar).**
- Batería: la de IA14 (`evals/private/ia14-battery.json`), solo el brazo rag.
- Métrica primaria: **expansiones que llegan a tiempo**, 30/36 hoy. Gate: ≥35/36. **Determinista.**
- Guarda (no puede bajar): % de preguntas de dato que citan el pasaje dorado, 0,92 hoy.
- Baseline: brazo rag de `ia14-2026-11-07`.
- Secundarias: nota del juez y cobertura de síntesis (tendencia).
- Time-box: un run.

**Resultado ✓ (2026-11-07, run `ia14-2026-11-07-ia15b`, brazo rag).** Gate cumplido: 36/36 expansiones a
tiempo (antes 30/36); guarda intacta (cita el pasaje dorado 0,92 → 0,92). Pasaje dorado en el contexto
0,96 → 1,00; nota del juez en las de dato 1,88 → 2,00 (en español, 1,80 → 2,00). La pregunta cruzada que
llegaba con contexto vacío pasa de 0 a 2.
- **Hacía falta un segundo cambio.** Solo con `thinking: false` (run `-ia15`), el modelo devolvía a veces
  los términos en el idioma de la pregunta y no en el del libro: una pregunta en español sobre *Harness
  Engineering* bajó de 18k a 1k tokens de contexto. Ahora el prompt dice el idioma del libro
  (`Retrieval.indexLang()`), y la caché de expansiones lo incluye en la clave.
- La cobertura de síntesis bajó (0,97 → 0,80) por **respuestas truncadas**, no por la recuperación: el
  modelo principal razona hasta agotar `MAX_TOKENS = 4096` (`app/js/ai/llm.js`), que incluye el
  razonamiento. Salen al azar en los dos brazos de IA14 (3 con el libro entero, 1–2 con RAG), y una
  pregunta de síntesis sale **vacía** en ambos. Ítem aparte: tope de salida o razonamiento acotado en el
  chat, y qué ve el usuario cuando la respuesta llega vacía: **IA16**.

### IA16 — Respuestas del chat cortadas o vacías por el razonamiento · `S`

**El caso (medido en IA14/IA15, 2026-11-07).** `MAX_TOKENS = 4096` (`app/js/ai/llm.js`) es el tope de
salida del chat y en nan **incluye el razonamiento**. En una pregunta de síntesis `deepseek-v4-flash`
razona 2.400–3.700 tokens y escribe ~1.300: queda en el borde y se corta al azar. Si el razonamiento se
come todo, la burbuja sale **vacía** con un «Continuar» que pide seguir algo que no se escribió. nan
acepta `max_tokens: 16384` (probado) y solo se paga lo que se genera.

**Contrato (antes de implementar).**
- Batería: las 8 de síntesis de IA14, brazo rag, **3 repeticiones** por condición (24 respuestas): el
  truncado es aleatorio y una pasada no lo mide.
- Métrica primaria: respuestas truncadas + vacías. **Determinista** (`finish_reason: length`). Gate:
  0 vacías y ≤1/24 truncadas.
- Baseline: el mismo run con el tope de hoy (4096), tomado en la misma sesión.
- Guarda: las 24 de dato con el tope nuevo, sin bajar la nota del juez (2,00 en `ia15b`) ni subir más de
  un 30 % la latencia mediana.
- Time-box: un run por condición.

**Resultado ✓ (2026-11-07, runs `ia16-syn-4096` / `ia16-syn-16384` / `ia16-needle-16384`).**

| | 4096 (antes) | 16384 |
|---|---|---|
| Truncadas | 3/24 | **0/24** |
| Vacías | 1/24 | **0/24** |
| Cobertura de síntesis | 0,88 | 0,92 |
| Latencia mediana (síntesis) | 28,7 s | 30,4 s |

Guarda: nota del juez en las de dato 2,00 → 2,00; latencia mediana 12,4 → 9,5 s. Entregado:
`CHAT_MAX_TOKENS = 16384` solo en el chat (`panel.js`; los demás llamantes ya fijan su tope), y si aun
así la respuesta llega vacía y cortada, se repite **una** vez sin razonamiento (test
`tests/chat-truncation.spec.ts`).
- **Trampa de medición:** nan devuelve la misma respuesta, en <1 s, a una petición idéntica. La primera
  pasada con 3 repeticiones dio 8 respuestas distintas de 24. El arnés marca ahora cada repetición en el
  system prompt; sin eso, «N repeticiones» es una sola muestra contada N veces.

### P61 — Subrayar por texto: que el lector coloque lo que escribe un agente · `M` + `S` · **las anotaciones sobreviven a una recompilación** · **✓ PDF y EPUB (F1 + F2, 2026-11-30, ver CHANGELOG)**

**El caso (2026-11-30).** Un PDF propio (informe de ontologías de Palantir) se rehízo: más
secciones, otra portada, fuentes en tabla. El `bookId` es el SHA-256, así que la versión nueva es
otro libro y sus 8 subrayados y la nota de libreta se quedaron en el viejo. Pasarlos costó media
sesión: primero hubo que escribir `add_highlights` (eb34213, Worker `5528ade9`), que exige que el
agente mande los `rects` fraccionales ya calculados, así que el agente necesitó el PDF exacto en
local, PyMuPDF, casar las palabras del pasaje en orden, agruparlas por línea y pintarlas para
comprobarlas antes de escribir. En EPUB ni eso: el ancla es un CFI que solo calcula el lector. Y la
nota de libreta no se pudo pasar. No es un caso raro: cada recompilación de video-a-pdf, de un
informe o de un artefacto deja subrayados huérfanos y un duplicado (ver «Re-subir un documento
corregido crea un libro NUEVO» en la skill).

**Lo que ya existe y se reutiliza.**
- La forma del subrayado de PDF: `addPdf` ([`highlights.js`](app/js/highlights.js)), ancla
  `{page, rects}` fraccional; `fractionalFromRects` ([`highlights-ui.js`](app/js/highlights-ui.js))
  pasa rectángulos de pantalla a fracciones de la página.
- La fusión: `local['highlights_<id>']` se une por `uid` con LWW y tombstones
  (`MERGE_PREFIXES`, [`sync/layout.js`](app/js/sync/layout.js)), así que un subrayado que llega del
  MCP sin rects y luego se completa en un dispositivo se propaga como cualquier edición.
- El pintado ya salta lo que no tiene rects: `drawPdfHighlights` hace `if (!rects.length) continue;`.
  Hoy eso es silencio; es exactamente el punto donde colocar.
- Las anclas de pasaje: `segment.js` guarda `aN → {cfi, chapter, href}` (CFI de bloque) en EPUB y
  `segment-pdf.js` `aN → {page, chapter}` en PDF. El MCP ya habla en `aN` (`read_chapter`,
  `search_book`, `src` de las tarjetas).

**F1 · Ancla de texto, colocada por el lector** (`M`).
- `add_highlights` acepta `rects` opcional: sin él, guarda `{text, page?}` en PDF o
  `{text, src: 'aN'}` en EPUB, con `rects: []`/`cfi: null` y `anchor: 'text'`. Lo de hoy sigue
  valiendo (con rects, entra tal cual).
- PDF: al abrir el libro, para cada página con pendientes, `page.getTextContent()` y buscar el
  texto **con la geometría de los items** (transform + width/height sobre el viewport), sin
  renderizar la página ni depender del DOM; rects por línea → `Highlights.update(id, {rects})`. La
  página es una pista: si no está, buscar en ±2 y luego en todo el libro.
- EPUB: el `aN` da el bloque; al cargar esa sección, buscar el texto dentro del rango del bloque y
  `cfiFromRange`. Riesgo a comprobar antes de escribir código: en EPUB el `uid` de un subrayado
  propio ES su CFI y `removeById` busca por `id ?? cfi`; uno colocado tarde tendrá un `uid` UUID y
  un CFI que llega después. Revisar todos los consumidores que asumen `uid === cfi`.
- Normalizar antes de casar: espacios y saltos de línea, comillas rectas/curvas, guion de corte
  de palabra a final de línea, ligaduras (`ﬁ`).
- **Lo que no se coloca no desaparece:** en la pestaña Subrayados sale como «sin colocar», con el
  motivo («no está en el libro» / «aparece N veces») y, si es ambiguo, las páginas candidatas para
  elegir. Nada de quedarse con la primera coincidencia en silencio.

**F2 · `copy_annotations {from, to, dry_run}`** (`S`, sobre F1).
- Subrayados del libro `from` → anclas de texto en `to`, con su color, nota y página como pista.
- Notas de libreta: se copian, y sus `sourceCfis`/`[[aN]]` se re-anclan buscando el texto del pasaje
  citado en `to` (los `aN` cambian entre versiones); los que no aparezcan se quitan y se cuentan,
  como `citationsDropped` en los artefactos.
- Devuelve copiados, pendientes de colocar y no encontrados. Dos ejecuciones no duplican (mismo
  criterio que `add_highlights`: página + texto normalizado).

**Contrato.** Baseline medido hoy: 8 subrayados pasados a mano, ~media sesión, 0 en EPUB, 0 notas.
- Primaria: con el par real de este caso (`eebbabcd…` → `745083cb…`), `copy_annotations` coloca
  **8/8** y los rects quedan a ≤0,5 % de página de los que calculó PyMuPDF el 30-nov (están en el
  libro nuevo: sirven de oráculo). La nota de libreta llega con sus 3 citas re-ancladas o contadas.
- Guardas: 0 subrayados colocados en un sitio equivocado (un ambiguo se marca, no se elige); un
  EPUB del dataset de tests con 5 pasajes, uno partido entre dos bloques, otro repetido.
- Time-box: F1 + F2 en dos sesiones; si la colocación en EPUB se atasca en la identidad
  `uid`/`cfi`, se entrega F1 solo para PDF y EPUB queda como ítem aparte.

**Fuera, a propósito:** casar texto que cambió entre versiones (parafraseado o corregido): eso es
«no encontrado», no un parecido aproximado que coloque mal; copiar conversaciones, mazos y
artefactos (sus `src` sí cambian, pero es otro ítem); borrar el libro viejo, que el token de
biblioteca no puede (`delete_books` no está en el MCP).

---

## 🎨 Producto / UX

> **Decisión de diseño — "Ajustes generales" (hogar de P1–P3).** P1, P2 y P3 son config
> **global de la app** (no dependen del libro abierto), así que NO van en la sidebar *Ajustes*
> (que es contextual de lectura: fuente/ancho/papel/brillo; el TEMA es la excepción — tiñe
> toda la app y también vive en Ajustes generales → Aplicación, ver ADR-055). Su hogar es un
> **overlay de ajustes
> generales** —como el patrón ya existente `#ai-onboarding`— anclado a la **estantería**
> (`#library`, el estado *home* sin libro), con dos puntos de entrada: un engranaje en la
> cabecera de la estantería **y** otro en el pie de la sidebar mientras se lee (accesible desde
> ambos contextos sin acoplarlo al DOM de `#library`).
>
> Estructura: **Agente** · **Perfiles** (P1) · **Plantillas** (P2) · **Datos** (P3). Principio
> clave: **definir vs usar** — en Ajustes generales se *gestiona* el catálogo (CRUD de perfiles y
> plantillas); en el **onboarding del panel se sigue *eligiendo*** cuál usar para cada conversación
> (no duplicar la elección).
>
> **✅ Completo** (ver CHANGELOG): existe el overlay [`js/ui/app-settings.js`](js/ui/app-settings.js)
> con las 4 secciones funcionales, entradas desde estantería + pie de la sidebar: **Agente**
> (key/modelo/auto, movido desde `#ai-config`), **Perfiles** (P1 ✓), **Plantillas** (P2 ✓) y **Datos**
> (P3 ✓). El principio *definir-vs-usar* se cumple: el catálogo se gestiona aquí y se elige en el
> onboarding/runtime.

### P5 — Búsqueda de texto en el libro · **✓** `M`
**Hecho** (ver CHANGELOG): pestaña "Buscar" en el sidebar sobre el corpus segmentado del agente
(pasajes `[[aN]]` + anclas) → EPUB por CFI, PDF por página, un solo camino ([`js/search.js`](js/search.js)).
Insensible a acentos/mayúsculas, fragmento con match resaltado, clic → navega.
_(v2 posible: match exacto a nivel de palabra con `section.find` de epub.js, y navegación entre
resultados con ↑/↓.)_

### P7 — Sync entre dispositivos · **fases 0-2 y A-C ✓** `L`
Plan completo en [`SYNC_PLAN.md`](SYNC_PLAN.md). **Fase 0**: modelo mergeable
(uid/updatedAt/tombstones) + migración. **Fase 1**: DriveProvider (PKCE + Worker +
appDataFolder + etag/412) y Guardar/Restaurar manual. **Fase 2** (ver CHANGELOG): merge por
item (unión por uid + LWW + tombstones) y **SyncEngine automático** — pull→merge→push con
triggers (arranque/debounce/periódico/visibilitychange), 412-retry, multi-pestaña (Web
Locks), badge de estado, posición de lectura sincronizada. Sync sin botones al conectar Drive.
**Infra**: Worker desplegado, OAuth de Google en producción (sin caducidad de tokens).
**Fases A-C ✓** (ver CHANGELOG · [DECISIONS.md ADR-024](DECISIONS.md)): la **biblioteca entera**
sincroniza (fichas, portadas, estanterías, tombstones) y los **ficheros de libro** se suben a Drive
y se descargan bajo demanda en otro dispositivo, estilo Play Books. Metadatos gratis, binarios Pro;
subida automática hasta 50 MB, panel de cuota en Ajustes.
**Fase 3 en curso**: recuperación de versiones ✓ (`recovery.js` + Ajustes → Datos →
Historial). **Pendiente de Fase 3**: WebDAV como 2º proveedor (sync sin Worker, público
r/selfhosted) — nótese que `WebDavProvider` tendrá que implementar también `readBinary`/

### P10 — Modo Estudiar (repetición espaciada in-app) · `M`–`L` · **✓ (F1–F3)**

> **Estado: entregado (2026-07-08, F1–F3; ver CHANGELOG).** La feature nueva de mayor impacto tras
> las flashcards: convertir las tarjetas que ya se generan en un **hábito de repaso dentro de la
> app**, no solo un export a Anki.

**Problema que resuelve.** Un lector con IA es intrínsecamente de *uso único por libro* (abres, preguntas,
no vuelves): **no hay bucle de retención**, hoy el punto más débil del producto. Y el export a Anki, aunque
es la feature estrella para ese nicho, **deja fuera a la mayoría** (no usa Anki ni quiere su curva) y saca
al usuario de BookReader en vez de retenerlo.

**Qué es.** Un modo **"Estudiar"** sobre los mazos que ya viven en IndexedDB (`decks`, ver
[`flashcards.js`](js/ai/flashcards.js)/[`db.js`](js/ai/db.js)): voltear tarjeta, autoevaluación
(otra vez / difícil / bien / fácil) y **agendado por repetición espaciada** (SM-2 o FSRS, ~100 líneas,
**sin backend** — el estado de scheduling vive en IndexedDB junto a cada tarjeta). Cola diaria de repaso
("tienes N tarjetas hoy") como bucle de retorno.

**Por qué impacta (en orden):**
1. **Retención** — crea el hábito diario que hoy no existe; es lo más difícil de conseguir para este tipo
   de herramienta.
2. **Amplía el mercado** más allá del nicho Anki (estudiantes/oposiciones/certificaciones que no usan Anki):
   un botón "Estudiar" elimina la barrera de instalar y configurar otra app.
3. **Sostiene la monetización**: uso diario > compra de una vez. Gates Pro naturales (repaso ilimitado,
   todos los mazos, estadísticas/racha).
4. **On-brand**: 100% local, sin backend, privacy-first.

**El moat (lo que ni Anki ni ChatGPT+PDF ni Readwise pueden):** **repaso citado**. Las tarjetas salen del
libro y la capa de retrieval tiene anclas a página/CFI; al repasar, **"saltar a la fuente"** reabre la
página exacta de origen. Hoy la tarjeta guarda solo el capítulo (en la generación se quitaron las anclas
para ahorrar tokens): incluir el ancla de origen al generar es un cambio pequeño y es lo que lo vuelve
único. Reusa la navegación de citas que ya existe en el panel.

**Fases:** F1 ✓ (repaso básico: [`srs.js`](js/ai/srs.js) SM-2 + [`study.js`](js/ai/study.js) overlay +
botón por mazo + chip estantería) · F2 ✓ (fuente citada: ancla `src` en generación + "Ver en el libro"
vía deep-link) · F3 ✓ (racha + mini-stats por mazo). Ver CHANGELOG 2026-07-08.
- **Pendiente (fuera de alcance de F3):** gate Pro (repaso ilimitado / todos los mazos / estadísticas)
  — requiere infra de licencias/monetización que hoy no existe; retomar cuando esa infra llegue.

**Decisiones (2026-07-08, resueltas al planificar):**
- **SM-2, no FSRS.** ~40 líneas puras y testables; FSRS solo rinde con historial largo que nadie tendrá
  en meses. El estado `srs` por tarjeta guarda `reps/lapses/ease/interval/due/lastReview` → migrable a
  FSRS después sin romper.
  > **Revisado (2026-07-27): la segunda mitad de esta razón es falsa.** FSRS con parámetros por
  > defecto —sin historial ni optimización— ya predice mejor que SM-2 en el 99,5% de los usuarios.
  > La migración es ahora [P19](#p19--migrar-el-scheduler-a-fsrs--s---entregada-2026-09-28-ver-changelog).
  > La primera mitad (simple y testable) sigue siendo cierta y por eso no urge.
- **Overlay a pantalla completa, no pestaña de sidebar.** La sidebar es contextual de lectura; el hábito
  empieza SIN libro abierto. Dos puertas: botón "Estudiar" por mazo (modal de flashcards) + chip
  "Repasar hoy (N)" en la estantería (el bucle de retorno).
- **Por-libro Y global, misma UI.** Desde el modal se estudia ese mazo; desde la estantería, la cola une
  lo vencido de todos los mazos.
- **Datos sin bump de esquema:** `card.srs` inline en `deck.cards` (sin `srs` = nueva); `updateDeck` ya
  persiste y el editor conserva el campo (spread). `due` en días (medianoche local).

### P11 — Compartir frase subrayada en redes (tarjeta-cita) · **✓** `M` · **distribución**
**Hecho** (ver CHANGELOG): botón Compartir → tarjeta-cita PNG (canvas, estilo content-engine, con portada). Web Share o descarga.
Al subrayar (o desde un highlight existente), botón "Compartir" que genera una **tarjeta-cita**
(imagen PNG, canvas, CSP-safe) con la frase + título/autor + marca discreta "hecho con BookReader",
para postear en redes. Reusar el enfoque del **content-engine**. Temas claro/oscuro.
- **Por qué:** acción viral natural (la gente comparte citas de libros) → marketing gratis, ataca la
  debilidad de distribución. Coherente con privacy: la imagen se genera en local, el usuario elige
  compartir, nada se sube solo.
- Prioridad alta como jugada de distribución. Ver también [P6](BACKLOG.md#br-14--la-barra-y-los-subrayados-hacen-lo-que-falta).

### P24 — Compartir material entre lectores (dossier de estantería y método) · `M` · **distribución**

Pasarle a otra persona lo que has sacado de un libro: subrayados + libreta. Sin backend, sin cuentas:
un **fichero** que se manda por donde ya se manda todo (el grupo de la clase). A diferencia de
[P11](#p11--compartir-frase-subrayada-en-redes-tarjeta-cita---m--distribución)/[P23](BACKLOG.md#br-19--compartir-lo-leído-trae-lectores),
que comparten una **imagen** que se ve igual sin la app, aquí lo compartido **no sirve sin BookReader**
→ bucle de invitación real, no impresiones.

**Ámbito: la estantería, no el libro** (revisado 2026-10-02). El caso que lo motivó: una investigación
sobre *knowledge graphs* con varios papers y libros, cada uno con subrayados, notas y libretas, que se
quiere pasar a otra persona. La unidad es **la investigación**, y en BookReader eso ya existe: la
**estantería** ([`library/store.js`](app/js/library/store.js): `shelves` + `shelfIds`), que ya es ámbito
de repaso ([P12](#p12--flashcards-por-libro-y-por-estantería-selector-de-repaso---sm)) y de conversación.
Un libro suelto es una estantería de uno: mismo formato, `books: [ … ]` con una entrada.
- **Por libro** viaja: metadatos (título, autores, formato y, si es un paper, **DOI / URL de arXiv**),
  `bookId`, subrayados, notas, libretas y, opcional, artefactos del agente (store `artifacts` de
  [`ai/db.js`](app/js/ai/db.js): resúmenes, tarjetas).
- **El enlace de origen es lo que hace funcionar los papers:** quien recibe descarga el mismo PDF, el
  SHA-256 coincide y las notas se pintan en el pasaje exacto. En libros, otra edición → modo lectura
  (ver *Regla de hash*).
- **Al recibir** aparece una estantería ajena («Knowledge graphs · según el fichero: Luis») con cada
  título en uno de tres estados: **lo tienes** (anclado) · **consíguelo** (enlace de origen) ·
  **solo notas** (sin fichero coincidente). Abrir un libro tuyo cuyo hash coincide enciende su carril
  compartido.
- **Ficheros de libro: SÍ viajan, por defecto** (revisado 2026-10-02 a petición de Luis; la versión
  anterior decía «nunca»). El `.bookreader` es un **ZIP**: `dossier.json` + `files/<bookId>.<ext>`
  (STORE, sin recomprimir). El receptor abre el dossier y tiene libro y notas a la vez, y al importar se
  verifica que el SHA-256 de cada fichero sea su `bookId` (si no, se descarta). Casilla desmarcable, con
  el peso a la vista. Las fichas fantasma (fichero solo en Drive) van sin libro; se avisa en la casilla.
  *Riesgo aceptado:* pasar libros comerciales es responsabilidad de quien comparte; BookReader no sube
  nada a ningún servidor, el fichero va de persona a persona.
- **Foto, no documento vivo.** El fichero es el estado de hoy; reenviarlo sustituye la estantería ajena
  anterior del mismo autor + nombre (no la mezcla). Lo vivo —seguir investigando y que el otro vea lo
  nuevo— exige una carpeta de Drive compartida, y el sync actual vive en `appDataFolder`, que **no se
  puede compartir**: otro scope/proveedor, otro ítem. Se aborda solo si la foto circula.

**Son DOS documentos, no uno.** Comparten sobre (`{ format: 'bookreader-bundle', version, kind,
exportedAt, author }`) y el 80% del código; separarlos desde el día uno es lo que permite **ver cuál de
los dos se mueve**, que es la pregunta abierta de verdad:
- **Dossier** (`kind: 'dossier'`) — una estantería: N libros, cada uno atado por `bookId`. Contiene texto de obra ajena.
- **Método** (`kind: 'method'`) — perfil de agente + plantilla, **sin libro**. Reutilizable en cualquier
  lectura, no contiene una línea de nadie → es lo único de aquí que se podría **vender** sin recibir un
  DMCA, y con coste marginal cero (el comprador pone su key BYOK y su libro).

**Lo que el código ya regala.** `bookId` es el **SHA-256 del fichero** ([`hashBuffer`](app/js/ai/db.js)):
dos personas con el mismo EPUB/PDF comparten id, así que la capa ajena aterriza **en el pasaje exacto**
sin distribuir el libro. Y [`profiles.js`](app/js/ai/profiles.js) + [`custom-templates.js`](app/js/ai/custom-templates.js)
ya son datos puros en localStorage: el "Método" está a un `JSON.stringify` de existir.

**Restricción no negociable — carril separado.** En EPUB `uid = cfi` ([`highlights.js`](app/js/highlights.js)):
meter los subrayados de otro en el mismo array hace que `mergeCollections` **machaque los tuyos** en cada
pasaje que ambos hayáis subrayado. Lo ajeno va a un **store `shared` en IndexedDB** (keyPath `id`, índice
`bookId`), no a localStorage: no compite por la cuota de los subrayados propios y queda fuera del sync de
Drive y del backup. *Coste aceptado en v1:* el dossier no viaja entre tus dispositivos; se reimporta.

**Regla de hash.** `bookId` coincide → se pinta anclado. No coincide (otra edición) → se importa en **modo
lectura**, legible pero sin pintar. Pintar CFIs de otra edición coloca los subrayados en sitios
equivocados, y eso es peor que no pintarlos.

**Encaje con las plantillas.** Las de fábrica viajan por `templateId` (las tiene todo el mundo); una
`custom: true` viaja **con su definición incrustada**, o los `fieldKey` de la libreta importada no se
pueden renderizar. Al importar recibe id nuevo (`shared-…`) para no pisar una plantilla tuya homónima.
La **plantilla 2 (HQ&A)** de [`templates.md`](templates.md) es el caso canónico: subrayado → pregunta →
respuesta propia, pasaje a pasaje, *es* el cuaderno de una asignatura. Demo y primer test, ahí.

**Seguridad — frontera de confianza nº1 de [P9](BACKLOG.md#br-18--el-agente-gana-habilidades-que-el-lector-edita-y-comparte):**
importar = datos, jamás ejecución. Pero una plantilla/perfil ajeno **inyecta texto en el system prompt**
(`promptBlock()`, `agentRole`): el import de un Método **muestra el prompt completo antes de aceptar**.
Con BYOK el daño se limita a gastar tu clave y mentirte, pero el usuario tiene que ver qué acepta.
`author` es texto libre y se muestra siempre como *"según el fichero"*, nunca como identidad verificada.

**Fases:**
- **F0 — Formato** `S` · **✓ 2026-10-02**: `js/share/bundle.js` con `build()`/`parse()`/`validate()`, funciones puras sin DOM.
  Hermano de [`backup.js`](app/js/backup.js), reusando su `download()` CSP-safe.
- **F1 — Exportar dossier** `S` · **✓ 2026-10-02** (estantería; falta la entrada de libro suelto y editar el
  enlace de origen a mano — hoy solo se detecta arXiv por el nombre del fichero): «Compartir estantería» en el menú de la estantería (y «Compartir» en la
  cabecera del panel para un libro suelto, junto al export `.md` de
  [P8](BACKLOG.md#br-16--exportar-solo-lo-que-elijas)). Casillas: libros (con su peso) / subrayados /
  libretas / chat / artefactos / mazos. Campo de enlace de origen (DOI/arXiv) por libro, precargado si se
  puede sacar de los metadatos del PDF.
- **F2 — Importar + carril** `M` · **✓ 2026-10-02** (entradas: «Subir archivos», soltar en la biblioteca,
  *share target* de Android y *file handler* de la PWA de escritorio; salida: «Quitar lo de X…» en el menú
  de la estantería. La lista ajena va agrupada «De X» bajo la tuya, sin filtro. **Sin verificar en
  dispositivo real:** el selector de iOS sin `accept` y el share target desde WhatsApp en Android): «Abrir dossier…» en la biblioteca (+ arrastrar). Los libros del paquete
  entran en TU biblioteca (si ya lo tienes, mismo hash, no se duplica) en una estantería «<nombre> · de X»;
  lo ajeno (subrayados, libretas, artefactos, mazos) va al store `shared`. Estados por título: *lo tienes* /
  *consíguelo* / *solo notas* (estos dos, solo para lo que llegó sin fichero). Libreta ajena en **solo lectura**.
  ~~Distinción visual por trazo~~ — **revisado 2026-10-02**: lo ajeno se pinta IGUAL que lo propio (relleno
  de su color); el punteado no «llegaba igual» (amarillo claro casi invisible, raya suelta en los subrayados
  de un rect por párrafo). De quién es lo dicen la cabecera «De X» de la barra lateral y el tooltip.
- **F3 — Método** `S`: mismo sobre, `kind: 'method'`, con la pantalla de revisión del prompt.
- **F4 — Compartir por enlace** `M` · **hecho y desplegado 2026-10-04** (Worker `bookreader-share` + R2 + D1 con topes al 80 % de lo gratis; ver [ADR-053](DECISIONS.md)). Decidido: opción A (Worker + R2, cifrado de extremo a extremo, 7 días), libros dentro si caben en 100 MB. Hecho también: retirar desde el menú de la estantería y vista previa propia (`/s/`). Idea para después: vista previa personalizada («Luis te comparte «LLM» · 3 libros»), que exige mandar esos datos al servidor en claro — decisión de privacidad pendiente. Hoy el dossier llega por WhatsApp como
  un fichero que hay que guardar y elegir desde «Subir archivos» (o, en Android con la PWA instalada,
  mantener pulsado → Compartir → BookReader). Ni Android ni iOS dejan a una PWA abrir un fichero con un
  toque. Un **enlace** sí: `bookreader.raiatech.com/app/#d=<id>.<clave>` abre la app con la revisión
  del dossier ya puesta, en iPhone, Android y escritorio, sin instalar nada.
  - **Cifrado de extremo a extremo**: AES-GCM en el navegador del emisor; la clave va en el fragmento
    (`#`), que el navegador nunca envía, así que el servidor guarda bytes que no puede leer.
  - **Caduca** (7 días) y se borra; sin cuentas ni listados — sin el enlace completo no hay nada.
  - **Infra**: Worker + R2 junto a `workers/gateway` (subida, descarga, purga por cron). Capa gratuita
    de R2 con el volumen previsto. Límite de tamaño (¿200 MB?; «Técnico/LLM» con libros pesa 66 MB) y,
    si se pasa, ofrecer el enlace sin libros.
  - **Decisión pendiente — ¿libros dentro?** Por fichero, los libros van de móvil a móvil. Por enlace,
    pasan 7 días por almacenamiento nuestro (cifrados e ilegibles para nosotros, pero el enlace es
    nuestro ante una reclamación de copyright). Alternativa: enlace solo con notas y artefactos; los
    libros siguen por fichero o por su `source`.
  - **Choca con un principio**: «los datos del lector nunca pasan por un servidor nuestro» (ADR-036, ADR
    de sync). El cifrado con la clave en el fragmento es lo que lo hace defendible; antes de implementar,
    un ADR que lo diga.
  - El fichero sigue como alternativa (sin red, o para quien no quiera enlace).
- **Test que justifica el diseño:** round-trip con `test.epub` — exportar, importar en perfil limpio,
  verificar que aparece en el carril compartido y que **los subrayados propios del mismo CFI siguen intactos**.
  Segundo test: estantería de dos libros donde el receptor tiene solo uno → uno *lo tienes* (pintado) y
  otro *solo notas*.

**Fuera de alcance en v1, explícitamente:** enlaces/servidor, cuentas, pagos, firma de autoría, versiones,
licencias. Un formato de intercambio entre dos personas y un formato de catálogo son cosas distintas;
forzar el segundo ahora encarece el primero y probablemente acierta en el sitio equivocado.

> **Por qué no un marketplace de apuntes (todavía).** Wuolah, Studocu, Course Hero: la parte difícil no es
> el fichero, es la **liquidez del catálogo** y las retiradas por copyright — competir en "apuntes de
> Cálculo I" es una guerra que no se gana desde un lector. La señal que hay que observar primero es cuál
> de los dos documentos circula. Si circula el **Método** → directorio de métodos con Polar. Si circula el
> **Dossier** → el producto no es una tienda sino **grupos de clase**, y eso es Perusall: B2B2C
> institucional, otra empresa. Brazo de distribución natural de
> [P21](BACKLOG.md#br-37--estudiar-una-oposición-de-principio-a-fin).

### P12 — Flashcards por libro y por estantería (selector de repaso) · **✓** `S`–`M`
**Hecho** (ver CHANGELOG): chip "Repasar hoy" abre selector Todo/estantería; `study.js` filtra por ámbito.
Hoy "Repasar hoy" mezcla los mazos de todos los libros. Añadir un **selector**: repasar todo / este
libro / esta estantería. Quita la fricción ("está todo mezclado") que **bloquea el hábito de repaso**.
- **Infra casi toda existe:** mazos ya son por `bookId`; las **estanterías ya existen**
  ([`library/store.js`](js/library/store.js): `shelves` + `shelfIds`); el modo Estudiar ya acepta un
  subconjunto (`Study.open({ decks })`). Falta sobre todo el **selector** (UI) que filtre los mazos por
  libro/estantería antes de pasarlos a `Study.open`.
- Habilita gate Pro natural (repaso por estantería). Empezar por aquí (mejor ratio esfuerzo/valor).

### P13 — Resumen elegante citado · **✓** `M` · **artefacto**
**Hecho** (ver CHANGELOG): `summary.js` — TL;DR + puntos citados clicables, export Markdown.
Resumen del libro/capítulo bonito y **citado** (cada punto enlaza a su pasaje `[[aN]]`), compartible.
Sirve al pitch "entender más rápido" y explota el foso citado (Atlas no puede saltar a la frase exacta).

### P14 — Mapa mental · **✓** `L` · **artefacto de marketing**
**Hecho** (ver CHANGELOG): `mindmap.js` + `mindmap-render.js` — mapa radial SVG citado con
zoom/pan, plegado, expansión bajo demanda y export PNG/SVG con marca.
Mapa mental (jerarquía radial, render SVG/HTML) del libro/capítulo, exportable/compartible. El artefacto
con mayor techo de marketing (la gente postea mapas mentales), pero el más caro (layout + render). Hacer
**después** de las victorias baratas (P11/P12/P13).

- **F2 — map-reduce con presupuesto** `M` · **✓ (2026-07-16)**. Evidencia
  (EVALS.md §F2): es el artefacto peor medido — no terminó en 7 min con Pro Git (14MB), 1 rama
  en el PDF de la Constitución, cobertura 2/5 incluso cuando sale. Feature Pro que falla justo
  en los libros gordos por los que la gente paga. Diseño: el mismo patrón que salvó al resumen —
  puntos por trozo con presupuesto acotado + un reduce que arma el árbol, con **esqueleto
  inicial desde el TOC** (gratis, garantiza ramas y jerarquía). El gate del eval ("mindmap
  generado con ramas") ya existe: el ciclo se mide solo.

- **F3 — el export se ve como la pantalla** `S` · **✓ (2026-08-03)**. Inter embebida como
  `data:` URI en el SVG (un SVG cargado como `<img>` no puede pedir fuentes externas: el PNG
  salía con la del sistema), pie con procedencia y marca, paleta a tonos 700 (los 500 daban
  2.1–2.2:1 con blanco, AA pide 4.5), y fondo/tinta desde el tema en vez de clavados.
- **F4 — medida real y anticolisión** `S` · **✓ (2026-08-03)**. `canvas.measureText` en lugar
  de `CHARW = 8` fijo; radio de cada anillo derivado de la cuerda que piden sus vecinos (antes
  solo las hojas tenían anticolisión); ramas curvas con grosor decreciente.
  **Revisión el mismo día, sobre un mapa real** (*Los últimos días incas*): la anticolisión por
  cuerda no bastaba —solo compara el mismo anillo, así que una hoja tapaba a su propia rama, y
  el `stagger` no separa nada cerca del eje vertical—. Se añade relajación radial hasta cero
  solapes, y reparto por sector con **calle entre ramas** para que cada una se lea como un
  bloque. El caso está congelado como test.
- **F5 — de imagen a herramienta** `M` · **✓ (2026-08-03)**. Zoom (rueda/pinza), pan, plegado
  de ramas, detalle del nodo en panel propio (el `<title>` de SVG no existe en táctil, y esto
  es una PWA) y nodos focusables con `role="button"`.
- **F6 — profundidad bajo demanda** `M` · **✓ (2026-08-03)**. "Expandir" una hoja con una
  llamada acotada a su subárbol → tercer nivel solo donde interesa, aceptando únicamente
  subconceptos citados con un ancla real. Y "Preguntar", que siembra el chat con el nodo y su
  pasaje.

- **Pendiente (no planificado).** Edición manual del mapa (renombrar/mover/borrar nodos antes
  de publicar) y persistir el plegado entre sesiones. Ninguna de las dos se ha hecho a
  propósito: la primera es un editor de grafos —mucho alcance para el retorno— y la segunda
  choca con querer ver el mapa entero al reabrirlo. Se retomarán si el uso lo pide.

- **Sin medir todavía.** El eval de P14 sigue puntuando el CONTENIDO del árbol (ramas,
  cobertura), no el render. F3–F6 se cubren con tests (`tests/mindmap-render.spec.ts`:
  colisión, medida, contraste, plegado, fuente embebida), pero el efecto de "Expandir" sobre
  la cobertura del mapa no está en la batería. Es el siguiente ciclo natural de EV2.

### P14 F7 — El mapa era el índice del libro · **✓ (2026-08-04)** `M`
**Hecho** (ver CHANGELOG): esqueleto del TOC fuera, objetivo como criterio organizador,
`isHeadingPassage()` para que los titulares no entren como contenido, título del libro fuera
del prompt, validación en cliente (aviso, no veto) y viñetas sin ancla descartadas. Medido:
Pedro Páramo 0/4 ramas-capítulo, Constitución 7/8 (correcto, su objetivo son los títulos).

- **Límite conocido — libros que el modelo se sabe.** Relatividad sigue en 7/8: con capítulos
  titulados y una obra que el modelo conoce, reconstruye el índice de memoria aunque no se le
  dé el título ni los encabezados. Un aviso no vence a ese anclaje. Vías no probadas: exigir
  que cada rótulo se derive léxicamente de sus hijos, o un segundo aviso más duro. No se ha
  seguido porque el rendimiento de los ciclos de eval era decreciente.
- **Sin verificar.** Quitar el título del libro del prompt está razonado sobre la evidencia del
  run `p14-validado` (ramas en inglés que no estaban en la entrada) pero **no medido**: la
  batería de Relatividad agotó el tiempo del arnés tres veces seguidas antes de llegar al mapa.
- **Medido por fin, y el límite cayó: 0 de 6 ramas-capítulo** en Relatividad (era 7/8) en los
  runs `2026-09-12` y `2026-09-13`. El mapa ya no reconstruye el índice ni en un libro que el
  modelo se sabe: el arreglo de F7 funciona también en el caso que quedó como límite conocido.
- **El "peaje" que pareció acompañarlo era ruido.** El 12-sep la no-invención cayó de 5 a 3 y
  rompió la valla de EV5; al día siguiente, mismo prompt y mismo modelo, volvió a **5** (y
  jerarquía a 4). Un punto en una escala entera con un solo run no es una regresión, es la
  varianza del juez — exactamente lo que la regla del efecto mínimo detectable dice que no se
  puede leer. Se quedó sin tocar el prompt, que era la decisión correcta.

### EV4 — El arnés del eval no llega a los libros grandes · `S` · **✓ cerrado con hallazgo (2026-09-13): era la red, no el libro**
Las flashcards de Pro Git (14 MB) y de Relatividad agotan los 600 s del gate en
[`tests/evals.spec.ts`](tests/evals.spec.ts) y tumban la batería ENTERA, así que resumen, mapa y
chat de esos libros se quedan sin medir. Pasó en 3 de las 5 corridas de P14 F7 y dejó sin
verificar justo el caso que se estaba arreglando. Subir el límite es el parche obvio, pero
enmascara el problema real: esos libros tardan demasiado. Medir primero dónde se va el tiempo
(¿nº de llamadas del map? ¿ventanas lentas de nan?) y decidir con eso.

**Contrato (antes de implementar)** — formato de [`docs/EVALS.md` § EV5](docs/EVALS.md):
- **Batería:** `p2-tecnico` (Pro Git, 14 MB) y `p1-estudiante` (Relatividad) — los dos que
  agotan el gate. P3/P4 son control: no deben empeorar.
- **Métrica primaria:** `meta.timings.flashcards` < 600 s **sin** subir el límite del gate, y
  la batería completa con sus 4 artefactos. **Determinista** — no interviene el juez.
- **Baseline:** batería entera DNF en 3 de las 5 corridas de P14 F7 (2026-08-04). Tiempos de
  referencia con libro grande que SÍ terminó: `verif-prio-deepseek`, P2 tarjetas 30 en el run
  que pasó. Primer paso del ítem: **un run con los tiempos por fase**, no un arreglo.
- **Secundaria (tendencia, no gate):** calidad de las tarjetas de P2 — el troceado no puede
  acelerarse a costa de `cards.fidelidad`, que ya tiene valla en 4.1.
- **Time-box:** 2 ciclos. Si la instrumentación apunta a ventanas lentas del proveedor y no a
  nº de llamadas, se cierra con el hallazgo y se sube el límite a conciencia, documentándolo.

**Medido (run `2026-09-13`, las 4 baterías): NO reprodujo, y eso es el hallazgo.** Ninguna
batería hizo DNF y las tarjetas quedaron holgadas dentro del gate de 600 s — Pro Git **176 s**
con sus 30 tarjetas, Relatividad 63 s, Pedro Páramo 164 s, Constitución 123 s. El run entero
—4 libros × 6 artefactos— cupo en ~35 min.

Lectura: el DNF de P14 F7 era una **ventana lenta del proveedor**, no un coste estructural de los
libros grandes. Se cumple la condición de cierre del time-box: se cierra con el hallazgo, sin
tocar el límite ni el troceado. Queda como aviso ya escrito en docs/EVALS.md — *un "DNF" del eval
siempre merece un re-run antes de concluir*—, ahora con números detrás. **Se reabre** solo si un
DNF vuelve a aparecer con tiempos por fase que señalen al nº de llamadas y no a la red.

- **Límite conocido del layout.** Sin solapes, pero en mapas muy desiguales quedan **cruces de
  aristas** entre subárboles: la relajación mueve en radio y nunca en ángulo, así que una hoja
  empujada lejos puede cruzar el territorio de la rama vecina. Evitarlo pide enrutado de
  aristas o reordenar ramas por afinidad; no compensa hoy.

### P29 — Infografía del libro: el póster-resumen · `M`–`L` · **✓ entregada (2026-09-20)** · artefacto de marketing

> **Estado.** Ruta completa en la app: tarjeta en el **Studio** (Pro), modal con zoom/arrastre y
export **PNG/SVG**, i18n ES/EN y tests ([`tests/infographic-render.spec.ts`](tests/infographic-render.spec.ts),
> `infographic.spec.ts`, `infographic-generate.spec.ts`).
>
> **Baseline medido** (run `2026-09-21-p29-baseline`, p2+p4, `deepseek-v4-flash` + juez `mimo-v2.5`):
> los tres gates deterministas ✓ en las dos (esquema en rango, **anclas 8/8**, **densidad 1.9** ≤ 2.4,
> latencia 51-80 s ≤ 120 s). El juez da tesis 4/4 y cobertura 3-4: cubre la tesis y **omite parte de lo
> que pide el objetivo** (cobertura, no fidelidad). Los gates viven en
> [`evals/check.mjs`](evals/check.mjs) (`evalVersion 3`); las métricas del juez quedan como **tendencia
> sin valla** hasta un 2º run. Detalle en [docs/EVALS.md § Baseline de infografía](docs/EVALS.md).
>
> **Ciclo 1 (cobertura) cerrado con hallazgo (2026-09-21).** Prompt de cobertura + sesgo por scores del
> objetivo: la cobertura **no se movió** (p2 3 → 2,5 en 2 runs; p4 4 → 4) y el contenido se desvió a
> internals. **Revertido.** El techo es **estructural** — 8 ideas + 3 paneles no dan para una lista
> dorada de 9 conceptos: el póster es tesis + hilos, no un checklist. Detalle en
> [docs/EVALS.md § Baseline de infografía](docs/EVALS.md).

**La pregunta.** «¿Podríamos sacar una infografía de un libro como las que se ven en redes?» Sí, y
encaja donde ya viven resumen y mapa.

**Lo que descarta la opción fácil: NO es una imagen generada.** Un modelo de difusión no sabe
escribir: el texto sale deforme, inventado y sin poder citar el pasaje — justo lo contrario del foso
del producto. La infografía es **plantilla fija + contenido estructurado**: el modelo decide *qué*
dice cada bloque (un JSON: tesis, ideas numeradas, cadena del argumento, comparativa, «cómo leerlo»,
cierre y cita) y la plantilla decide *dónde* va. Mismo reparto que el mapa mental: geometría pura,
determinista y testeable sola ([`infographic-render.js`](app/js/ai/infographic-render.js)).

**Lo que ya está hecho y probado a mano** (prototipo, no feature):
- El renderizador a 1080 px, con portada real (marco de proporción variable), acento por libro de una
  paleta con AA garantizado, y export **PNG + PDF A4 en una página**.
- La decisión de medio, que la medición dejó clara: **el póster no es un activo de feed**. A 380 px
  el cuerpo cae a 3,7–4,6 px y no se lee — igual que en las referencias. Es un resumen **para leer
  con zoom (o imprimir)**. El derivado social (varias láminas legibles a 380) es otra feature.
- Ver [`infographic-proto.html`](app/infographic-proto.html) (local; excluido del deploy).

**Lo que montó la ruta en la app:**
- `ai/infographic.js`: la llamada — alcance de **libro entero**, mismo troceado y presupuesto que el
  mapa ([`bookScopePassages`](app/js/ai/summary.js), `Jobs`) — que devuelve el JSON del esquema, y un
  **validador que lo recorta** (máx. 8 ideas, 4 columnas, longitudes por bloque) antes de pintar.
- La **portada**: `cover` de la biblioteca (dataURL) o la primera página del PDF, **con su
  proporción**. El acento se elige de `ACCENTS`; nunca lo inventa el modelo.
- Entrada en el **Studio** (`stateful`, con historial como resumen y mapa) + modal con zoom/arrastre
  y export PNG/PDF (lo del prototipo, portado).
- i18n ES/EN, tests deterministas y la valla en `evals/budgets.mjs` cuando el run lo respalde.

**Contrato (antes de implementar)** — formato de [`docs/EVALS.md` § EV5](docs/EVALS.md):
- **Batería:** `p4-noficcion` y `p2-tecnico` — los dos perfiles a los que sirve un póster-resumen
  (ensayo y técnico). P1/P3 son control: no deben empeorar.
- **Métrica primaria (determinista, sin juez):**
  1. `infografia.esquema`: 1/1 generaciones con esquema válido (bloques del tipo esperado, listas no
     vacías y dentro de rango). **Gate.**
  2. `infografia.anclas`: 100 % de las citas `[[aN]]` existen en el libro. **Gate.**
  3. `infografia.densidad`: alto/ancho ≤ **2,4** (la valla que ya usa el test del render). **Gate.**
- **Baseline:** **no existe** — el primer paso del ítem es un run con nombre, no un arreglo. Lo único
  medido hasta hoy son las 4 muestras escritas a mano (ratio 1,96–2,04) y el coste que se presupone
  análogo al del mapa (≤ 3 llamadas).
- **Secundaria (tendencia, no gate):** `cobertura_infografia` (juez, lista dorada de conceptos por
  fixture) y `fidelidad_tesis` (juez), **2 runs para promediar** — con ±0,5 de varianza, un solo run
  no distingue una mejora del ruido. Y `latencia_infografia` ≤ 120 s.
- **Time-box:** 3 ciclos. Si la cobertura del juez no se mueve > 0,5 con dos runs, se clasifica el
  fallo (¿prompt? ¿troceado? ¿el libro no da para póster?) y se cierra con el hallazgo.

**Riesgo declarado.** La densidad es el riesgo real del artefacto: a un modelo al que se le piden
«ideas clave» le salen veinte. El recorte del validador no es cosmético — es lo que impide que el
póster deje de ser legible, y por eso `infografia.densidad` es gate y no tendencia.

### P15 — Internacionalización EN/ES (UI + prompts) · `L` · **F1+F2 ✓** · **lanzamiento**

> **Estado: F1+F2 entregadas (2026-07-15, ver CHANGELOG); queda F3 (opcional, post-lanzamiento).**
> Prerrequisito del [LAUNCH_PLAN](LAUNCH_PLAN.md), no
> expansión: todos los canales del plan (Show HN, Product Hunt, r/Anki, r/selfhosted) son
> angloparlantes y las plantillas de posts ya están en inglés, pero la UI (~180 cadenas) y los
> prompts del agente están 100% en español (el system prompt dice literalmente *"Respondes en
> español"*, [panel-template.js](app/js/ai/panel-template.js)). Un visitante de HN hoy rebota.

**Decisiones de diseño:**
- **Inglés por defecto, español secundario.** El mercado de lanzamiento es EN; `navigator.language`
  decide la primera vez (es\* → es, resto → en), persistido en localStorage `bookreader_lang`,
  selector en Ajustes generales (cambiar = reload, sin re-render en caliente).
- **Sin framework, estilo gettext:** módulo [`js/i18n.js`](app/js/i18n.js) con `t(cadena, params)`
  donde la **clave es la cadena española original** (fuente) y el diccionario EN traduce. Falta de
  traducción → cae al español (nunca muestra una key). Interpolación `{x}`. Coherente con
  "sin build, sin dependencias".
- **HTML estático** ([app/index.html](app/index.html)): atributos `data-i18n` (textContent) y
  `data-i18n-attrs="aria-label,title,placeholder"`; `translateDom()` en el arranque usa el valor
  actual (español) como clave. También fija `<html lang>`.
- **Prompts del LLM (los "artefactos" salen de aquí):** NO se reescriben al inglés en esta fase
  (riesgo de regresión de comportamiento afinado); se sustituye *"Respondes en español"* por una
  directiva de idioma: **responde en el idioma en que escribe el usuario; por defecto, el idioma
  de la UI**. Misma directiva en los generadores (flashcards, resumen, mapa mental, quiz). Los
  labels de campos de plantilla son UI+prompt → van por `t()`.
- **Tests:** `locale: 'es-ES'` en [playwright.config.ts](playwright.config.ts) mantiene verdes los
  E2E existentes (asertan texto español); nuevo `tests/i18n.spec.ts` cubre default EN, toggle y
  persistencia.

**Fases:** F1 — módulo + chrome principal (sidebar, header, panel del agente, ajustes) · F2 —
resto de superficies (biblioteca, flashcards/estudio, sync, licencia, errores de llm.js) + selector
de idioma · F3 *(post-lanzamiento, opcional)* — reescribir prompts a inglés con eval del arné de
retrieval (ADR-012) para medir que no regresa.

### P16 — Landing EN + landings por nicho · `M` · **✓** · **distribución**

> **Estado: entregado (2026-07-15, ver CHANGELOG).** Complemento de P15 para el lanzamiento; la idea ya
> estaba latente en el LAUNCH_PLAN ("A quién", pivotada nº3, SEO programático W3-4).

- **Raíz = inglés** (mercado de lanzamiento), **`/es/` = la landing española actual**, con
  `hreflang` cruzado y canonical propio. Misma estructura/CSS (beats), solo copy.
- **Dos landings de nicho** (inglés), apuntadas cada una desde su canal en la ola de Reddit:
  - **`/anki/`** — ángulo flashcards/estudio: *"Turn any EPUB/PDF into Anki flashcards"*
    (r/Anki, r/GetStudying, r/medicalschool). Hero = tarjeta volteable + export .apkg.
  - **`/privacy/`** — ángulo privacidad/selfhosted: *"Your books never leave your machine"*
    (r/privacy, r/selfhosted, HN). Hero = valores (sin cuenta, sin servidor, BYOK).
- **No más variantes antes de lanzar**: multiplicar landings sin señal = multiplicar hipótesis sin
  poder distinguir cuál funciona. Con analytics por landing (Plausible/GoatCounter, pendiente en
  LAUNCH_PLAN) se decide cuáles escalar (oposiciones/medicina/ES, SEO programático).
- Los CTA de todas apuntan a `app/` (demo instantánea, prioridad nº1 del plan).

### P25 — Sección de análisis: lo leído de verdad · `M` · **✓ entregada (2026-09-12)** · F1–F3

Una pantalla de "lo leído esta semana/este mes": minutos, páginas, libros tocados, subrayados y
notas creadas, racha. La mitad de los datos **ya existe y está datada** — subrayados con
`timestamp` ([`highlights.js`](app/js/highlights.js)), libreta y sesiones en IndexedDB, racha en
[`srs.js`](app/js/ai/srs.js). Lo que no existe es la otra mitad, y ahí está el único problema de
diseño real:

**Distinguir lectura de rastreo.** Pasar páginas buscando una cita no es leer, y "tiempo con el
libro abierto" —lo que mide casi todo el mundo— cuenta las dos cosas igual y además cuenta el café.
La salida no es medir tiempo sino **palabras a ritmo plausible**: en cada `relocated`
([`epub-reader.js`](app/js/epub-reader.js)) hay posición en *locations*, y una location son 1024
caracteres ≈ 205 palabras (`CHARS_PER_LOCATION` en [`progress.js`](app/js/progress.js)). Entre dos
eventos salen Δpalabras y Δt, y su cociente es el discriminador:

- **< 50 wpm** → no se estaba leyendo (móvil en la mesa). Lo corta la inactividad, no suma.
- **50–600 wpm** → lectura: suman tiempo y palabras.
- **> 600 wpm** → nadie lee a eso. Barrido: no suma.
- **Salto no contiguo** (Δlocations grande) → navegación. Ni suma ni rompe nada.

**El segundo signo es más fuerte que cualquier umbral y sale gratis: el ORIGEN del movimiento.**
`app.js` ya sabe si la posición cambió por pasar página (tap/swipe/flecha) o por un salto desde
índice, búsqueda, marcador o cita del agente. Tras un salto el tramo entra en modo *consulta* y solo
vuelve a contar como lectura al encadenar ~3 pases contiguos a ritmo plausible. Eso mata el caso que
motiva la ficha —buscar algo y dar vueltas por el capítulo— sin castigar a quien salta a un marcador
y se pone a leer.

Tres detalles que separan una cifra honesta de una inflada:
- **Cortes duros**: `visibilitychange`/`pagehide` (ya enganchados en `epub-reader.js`) cierran el
  tramo, y sin input durante ~2 min se cierra en el último evento.
- **Deduplicar por location**: cada location suma palabras **una sola vez**. Releer un párrafo tres
  veces es lectura real, pero no son tres párrafos leídos; el tiempo sí sigue contando aparte.
- **Calibrar con el propio usuario**: arrancar en las 250 wpm de `progress.js` y ajustar a la mediana
  de sus tramos válidos. 50/600 se quedan como topes físicos, no como su velocidad.

En PDF no hay `locations`, pero `countPdfWords()` ya da palabras totales: palabras/página × cambio de
página sirve igual, y el scroll continuo rápido cae solo por el techo de wpm.

**La trampa del almacenamiento.** Agregado diario en IndexedDB con clave `${día}|${deviceId}`,
**nunca `${día}` a secas**: dos dispositivos leyendo el mismo martes se machacarían en el merge LWW —
el problema que ya está documentado para la racha en [`sync/layout.js`](app/js/sync/layout.js). Con
la clave por dispositivo el merge es **unión**, sin conflicto posible, y al leer se suma.

**En la UI, una sola cifra de tiempo: la validada.** Si al lado se enseña "tiempo abierto", el
usuario se queda con la grande y la sección pierde el sentido.

**Fases:**
- **F1 — Contador** `S`–`M` · **✓ (2026-09-12, ver CHANGELOG)**: [`js/reading-log.js`](app/js/reading-log.js)
  + enganche en `relocated` (que ahora entrega la localización junto al %) y en el cambio de página
  del PDF. Sin UI, solo acumulando.
  - **Corrección salida de probarlo en la app real:** el corte por inactividad no puede medirse
    contra el tramo entero. En móvil o con letra grande **la página es más pequeña que una
    localización**, así que se pasan varias páginas sin que la unidad se mueva, y medir así
    descartaba como ausente justo al lector lento. Va contra el **hueco sin señales de vida**: cada
    vuelta de página es señal aunque no cambie de unidad; del ritmo global ya responde MIN_WPM.
  - **2ª corrección (PDF técnico):** el hueco tampoco puede tener un corte fijo. Una página densa
    de un manual se tarda cinco minutos en leer **sin pasar nada entre medias**, y los 2 min fijos
    la descartaban entera. El techo de inactividad ahora crece con las palabras de la unidad (suelo
    2 min, techo 10 min): una página corta sigue igual de vigilada y una densa tolera su lectura.
- **F2 — Pantalla** `M` · **✓ (2026-09-12, ver CHANGELOG)**: [`js/analysis.js`](app/js/analysis.js),
  overlay hermano de Ajustes generales con entrada desde el rail de la estantería (carga perezosa:
  arrastra registro + libreta + SRS, y nada de eso hace falta para pintar la estantería). Semana/mes,
  cifra de tiempo validada como héroe, tarjetas (páginas, palabras, subrayados, notas, racha),
  columnas por día y desglose por libro **ordenado por tiempo** — un técnico de 40 páginas puede
  haber costado más que una novela de 200.
  - **Una sola cifra de tiempo, la validada.** El "tiempo con el libro abierto" no aparece ni como
    nota al pie: puesto al lado, siempre es mayor y el usuario se queda con él.
  - **Sin lectura validada no se pinta un cero:** se explica qué se cuenta, que es la pregunta que
    trae quien abre la sección por primera vez.
- **F3 — Sync** `S` · **✓ (2026-09-12, ver CHANGELOG)**: los días viajan dentro de `settings.json`
  (dato global, y el fichero ya sube solo cuando cambia su huella), como una fila por día Y
  dispositivo. La lista de unidades no viaja, solo su cuenta.
  - **Lo que el test destapó:** `device_id` viajaba en `settings.json` —donde va todo
    `bookreader_*`— y el segundo dispositivo lo adoptaba al rellenar lo que le faltaba. Los dos
    pasaban a escribir la MISMA fila y uno dejaba de contar, en silencio. Ahora es clave local
    (`SKIP_KEYS` del layout) y tampoco sale en el backup descargable.

---

### P28 — MCP: que un agente externo lea tu biblioteca · `M` · **✓ (F1–F2)**

> **Estado: F1 y F2 entregadas en `feat/p28-mcp` (2026-09-23; ver CHANGELOG y ADR-036/037/038).**
> El MCP vive en `mcp/`, con la app intacta. **Falta probarlo contra Drive real** (no hay
> credenciales en la máquina de desarrollo): el OAuth interactivo no se implementó a propósito —el
> `redirect_uri` de la app no está registrado para localhost— y el camino documentado es el refresh
> token que la app ya tiene, o una carpeta copiada del layout (`--dir`). **F3 (escritura) sigue
> fuera** hasta que F1/F2 demuestren uso.

**La pregunta.** «¿Se puede añadir un MCP o una API para que Claude se conecte?» Sí, pero el sitio
por el que se entra no es obvio, y elegir mal rompe la promesa del producto.

**Lo que descarta la opción fácil.** BookReader **no tiene servidor con datos de usuario**: todo vive
en el navegador (localStorage + IndexedDB) y, con sync activo, en la carpeta Drive **del usuario**.
El único worker propio ([`workers/gateway`](workers/gateway/README.md), MON1) es un proxy de LLM con
tokens — no guarda un subrayado. Poner un `GET /highlights` ahí obliga a **subir los datos del lector
a un servidor nuestro**, que es justo el modelo del que huye toda la arquitectura (ADR de sync,
[`SYNC_PLAN.md`](SYNC_PLAN.md)). No es la vía.

**La vía: un servidor MCP local (stdio) que lea la fuente que ya existe.** El layout en el proveedor
está definido y es estable ([`sync/layout.js` L3–L7](app/js/sync/layout.js#L3)) —
`manifest.json`, `settings.json`, `books/<id>.json` con subrayados, marcadores, posición, convos,
mensajes, notas, ratings, artefactos del Studio y mazos con su estado de repaso. Un MCP que lea eso
**no toca una línea de la app**: cero riesgo de regresión en el lector, y se apoya en un contrato que
ya se mantiene por otro motivo.

**Fases:**
- **F1 — MCP sobre el fichero de backup** `S` · **✓**: la fuente es el JSON que ya produce
  [`backup.js` · `buildBackup()`](app/js/backup.js#L47). Sin OAuth, sin red, sin cuenta. Tools:
  `list_books`, `get_highlights(bookId)`, `get_notes(bookId)`, `search_highlights(query)`.
  La limitación está en el README del MCP, no para descubrirla: el backup es una **foto**, y
  **no lleva el registro de lectura** (`reading-log.js` vive en su propia IDB y `backup.js` no lo
  incluye) → en F1 no hay estadísticas, y `reading_stats` ni se anuncia.
- **F2 — MCP sobre Drive** `M` · **✓ (sin verificar contra Drive real)**: misma superficie de tools,
  fuente viva, y con el OAuth de [`sync/drive-auth.js`](app/js/sync/drive-auth.js). Aquí **sí**
  entra `reading_stats(range)`, porque el registro de lectura viaja en el layout (P25·F3).
  Funciona con el navegador cerrado. La fuente depende de una interfaz de proveedor (Google,
  carpeta con el layout, memoria), así que se prueba entera sin credenciales.
- **F3 — Escritura (crear nota, crear tarjeta)** `M` · **solo si F1/F2 demuestran uso**: ver el aviso.

> ⚠️ **Escribir es donde se rompe el sync, no donde se rompe el JSON.** El merge fusiona **por unión
> y exige `uid`**: un registro sin él en un store de id autoincremental (`messages`, `notes`, `decks`)
> **no lo acepta jamás el otro dispositivo**, y además deja el digest permanentemente distinto en los
> dos lados → **push en bucle** ([`layout.js` · `LOCAL_ID_STORES`](app/js/sync/layout.js)). La regla:
> el MCP no compone JSON a mano, reutiliza las mismas funciones de creación que usa la app.

**Lo que el MCP no lee nunca**, y conviene que sea una lista explícita en el código y no una
costumbre: `ai_key` y `drive_refresh_token` (secretos que no salen del dispositivo) y `device_id` —
este último no es inocuo: es la mitad de la clave con la que cada equipo escribe sus días de lectura;
si se clona, dos equipos escriben la misma fila y **uno deja de contar** (mismo motivo que
`SKIP_KEYS` en layout y `LOCAL_ONLY_KEYS` en backup).

**Lo que NO es esta épica:** una API pública de BookReader, ni exponer la biblioteca en la red. Es
**un puente local en la máquina del lector**, con sus datos, bajo su control. Si algún día hay
demanda de lo otro, es otra épica y otra conversación sobre privacidad.

#### F4 — WebMCP: las tools dentro de la propia PWA · `S` · **experimental, time-boxed** · investigado 2026-09-24

**El problema que ataca.** El MCP de F1/F2 es Node: los módulos de la app son de navegador (IDB,
DOM), así que `mcp/` **re-implementa** la lectura del backup y del layout (ADR-036). Son dos copias
de la misma lógica y nada avisa si divergen: los tests de `mcp/` usan fixtures escritas a mano con
la forma de hoy, no generadas por el código de la app. Si cambia el formato de `buildBackup()` o del
layout, el MCP se rompe en silencio. _(Arreglo barato para F1/F2, independiente de F4: un test que
genere el backup con el `buildBackup()` real y se lo dé al MCP.)_

**La idea.** [WebMCP](https://webmachinelearning.github.io/webmcp/) deja que una página registre
tools en JavaScript (`document.modelContext.registerTool`) para que un agente del navegador las
llame. Las tools corren **dentro de BookReader** y llaman a su propio código (`highlights.js`,
`reading-log.js`, IDB). Tres cosas que F1/F2 no pueden dar:
1. **Cero duplicación**: el contrato es el código de la app, no una copia en Node.
2. **Datos en vivo sin backup ni OAuth**, registro de lectura incluido (`reading_stats` sin Drive).
3. **Hace viable F3.** El aviso de F3 exige que el MCP «no componga JSON a mano, reutilice las
   funciones de creación de la app». Con WebMCP eso es gratis: «crear nota» desde un agente llama a
   la misma función que el botón, con su `uid`, y el sync no se rompe. Es el argumento más fuerte:
   la escritura segura que el MCP de Node nunca podrá hacer bien.

**Estado del estándar (septiembre 2026) — por qué es pronto:**
- **Spec**: W3C _Draft Community Group Report_ (Web Machine Learning CG), editores de Google y
  Microsoft. No es estándar y la API se mueve: en julio de 2026 pasó de `navigator.modelContext` a
  `document.modelContext`; Chrome 150 depreca la vieja
  ([Spronta, jul 2026](https://www.spronta.com/blog/state-of-webmcp-july-2026/)).
- **Navegadores**: Chrome en **origin trial 149–156** (o `chrome://flags/#enable-webmcp-testing` en
  local), estable esperado Q4 2026 ([Chrome](https://developer.chrome.com/blog/ai-webmcp-origin-trial));
  Edge tras flag; Firefox y Safari sin compromiso
  ([DEV](https://dev.to/ai-agent-economy/webmcp-in-2026-which-browsers-support-navigatormodelcontext-complete-compatibility-status-1oe4)).
- **Consumidores: prácticamente ninguno.** Google anunció en I/O 2026 que Gemini in Chrome será el
  primero, pero a finales de agosto aún no había salido; ni Claude, ni ChatGPT, ni Perplexity llaman
  a estas tools ([Medium, ago 2026](https://topuzas.medium.com/i-tried-building-with-webmcp-before-gemini-in-chrome-could-even-call-it-16b0d93f42f1)).
- **Puente a agentes de escritorio: existe.** `@mcp-b/webmcp-local-relay` es un MCP stdio (se
  registra en Claude Desktop / Claude Code) que recoge las tools de la pestaña por WebSocket en
  `localhost:9333`; no necesita el WebMCP nativo de Chrome, el `embed.js` de la página hace de
  polyfill ([MCP-B](https://docs.mcp-b.ai/how-to/connect-desktop-agents-with-local-relay)).

**Frenos y riesgos concretos para BookReader:**
- **Solo con la pestaña abierta.** El MCP de Node funciona con el navegador cerrado; WebMCP no.
- **Solo Chrome, y con token de origin trial** (caduca) hasta que llegue a estable.
- **CSP estricta**: el puente de MCP-B se sirve desde jsdelivr → habría que vendorizarlo (como
  `vendor/`) y abrir `connect-src ws://localhost:9333`. Por defecto el relay **acepta tools de
  cualquier origen**: exigir `--widget-origin https://<dominio de bookreader>`. Sin verificar: si
  Chrome pide el permiso de acceso a red local para que una página https hable con localhost.
- **Prompt injection**: el texto de los libros y los subrayados es contenido no controlado que el
  agente lee. Guía de Chrome: `untrustedContentHint` en esas salidas, `readOnlyHint` en las tools de
  lectura, `consequentialHint` en las de escritura, y salidas acotadas (~1,5K caracteres por tool;
  descripciones ≤ 500) ([Chrome · seguridad](https://developer.chrome.com/docs/ai/webmcp/secure-tools)).
- **Permisos**: la Permissions Policy `tools` es `self` por defecto (sin iframes cross-origin);
  `exposedTo` restringe orígenes. `requestUserInteraction()` para pedir confirmación aún está en
  diseño.

**Alcance propuesto (el experimento):**
- Registrar las **mismas 5 tools** que `mcp/` (mismos nombres y esquemas: `list_books`,
  `get_highlights`, `get_notes`, `search_highlights`, `reading_stats`), **solo lectura**, con
  `readOnlyHint` y `untrustedContentHint`.
- **Detección de capacidad** (`'modelContext' in document`, con fallback a `navigator` mientras dure
  la migración) → en cualquier otro navegador no hace nada, riesgo cero para la app.
- Tras un **ajuste desactivado por defecto**: «Permitir que agentes del navegador lean tu
  biblioteca».
- Reutilizar la **lista vetada** de `mcp/src/redact.mjs` (`ai_key`, `drive_refresh_token`,
  `device_id`) — idealmente moverla a un módulo compartido que importen los dos.
- El puente de MCP-B **no entra en la app**: para probar con Claude Code se carga en local.
- **Fuera**: escritura (sería F3 por esta vía, con su propio ADR), y cualquier exposición
  cross-origin.

**Criterio de salida del experimento → feature:** que se cumpla una de tres — Gemini in Chrome
consume tools, un agente de Claude lo soporta, o WebMCP llega a Chrome estable. Hasta entonces, no
invertir más allá del time-box. El MCP de Node (F1/F2) sigue siendo **la vía estable y sin
pestaña**; WebMCP sería la vía **en vivo** y la que abre la escritura.

---

### P30 — Descubrimiento de features: el producto que no se ve · **✓ (2026-09-22)** `M`

**Hecho (ver CHANGELOG):** landing con la sección *what's in the box* (EN+ES, commit previo);
en la app, motor de hints one-shot ([`js/ui/hints.js`](app/js/ui/hints.js)) con los 3 hints de
momento, «Primeros pasos» derivado de estado real en la estantería, guía rápida con `?` y desde
ajustes generales, y el registro local de uso como suelo de medición. El epicentro — el funnel
key+objetivo — ya lo cubría el onboarding del panel, que no se toca.

**Pendiente (señal, no calendario):** si la auditoría local del `usage-log` muestra hints
descartados al instante o pasos que nadie completa, se itera el copy; los landings por nicho
(P16) seleccionarán de esta lista cuando existan.

**El caso.** La app es deliberadamente minimalista (header de 4 iconos, footer de navegación) y casi
toda la superficie funcional vive **detrás de contextos**: la barra de selección (Explícame, Por qué
importa, Con números, Zona…), la pestaña de ajustes (luz cálida, brillo, papel, columnas), el panel
del agente (objetivos, plantillas, offline, sync). Un usuario nuevo que no seleccione texto ni abra
el panel no sabe que eso existe. El coste no es estético: la feature que define el producto (el
agente) requiere un funnel (key + objetivo) que hoy depende de que el usuario **encuentre** el panel.

**Lo que ya existe y no hay que repetir.** El onboarding del agente (objetivo + plantilla,
`#ai-onboarding` en [`panel.js`](app/js/ai/panel.js)) ya cubre el funnel crítico **una vez dentro del
panel**; y los `data-tip` del header ya dan nombre a los 4 iconos. El hueco es lo demás: nadie lleva
al usuario a la selección con IA, al modo sin conexión, a Pepito Grillo o al registro de análisis.

**La decisión de diseño: contextual > constante.** Nada de tours bloqueantes (en un lector son
veneno), ni tooltips persistentes, ni un quinto icono en el header — el minimalismo es parte del
producto ([DESIGN.md](DESIGN.md)). Cuatro instrumentos, todos one-shot y descartables:

1. **Hints ligados al momento natural** — un módulo [`js/ui/hints.js`](app/js/ui/hints.js) muestra
   como máximo UN hint a la vez, en el momento en que la feature se vuelve relevante, y lo marca
   visto en localStorage para no repetirlo jamás:
   - Primera selección de texto → la barra de selección se estrena sola: «Puedo explicarte esto o
     decirte por qué importa».
   - Primer libro cerrado pasado el ~25% → «¿Sabías que puedes prepararlo para leer sin conexión?»
     (puente a [OFF1](#off1--preguntar-al-libro-sin-cobertura---2026-09-11-m)).
   - Primera vez que HQ&A interrumpe (IA2) → explicar de dónde viene, que no parezca un bug.
2. **«Primeros pasos» en la estantería.** La vista de biblioteca vacía/nueva es el único sitio con
   atención garantizada sin coste de lectura. Checklist de 3 hitos (importa un libro · configura tu
   clave · dale objetivo a tu primer libro) que se van marcando solos; desaparece al completarse.
3. **Guía rápida agrupada por contexto.** Un «¿qué puedo hacer aquí?» (entrada discreta en ajustes
   generales + atajo `?`) que lista las features en tres bloques: *leyendo*, *con texto
   seleccionado*, *con el agente*. Índice a coste de una pantalla, para quien ya está enganchado.
4. **El mismo inventario, en la landing.** La landing (los «beats» narrativos) cuenta muy bien la
   historia pero muy poc features: offline, Estudiar, análisis, Zona, sync viven en una línea de FAQ
   o no salen. En la app el usuario está *leyendo* (hint contextual); en la landing está
   *evaluando* (ahí un listado sí funciona). Se añade una sección «what's in the box» entre los
   beats y la FAQ, agrupada **por momento de lectura y no por módulo interno** — y alimentada de la
   misma fuente que la guía rápida (F5): una sola lista, dos ropajes, cero desincronización. No
   toca la narrativa: los beats son la estructura de conversión y se quedan como están.

**Fases:**
- **F1 — `js/ui/hints.js`** `S`: motor de hints (cola, máximo uno activo, persistencia de vistos,
  `data-i18n` obligatorio — P15 está hecho). Test E2E: hint de selección aparece una vez y no vuelve
  tras recargar.
- **F2 — Los 3 hints del momento** `S`: contenido + disparadores (arriba). Sin copys en inglés
desincronizados: todo por el diccionario.
- **F3 — Primeros pasos en la estantería** `M`: estados derivados de lo que ya sabe la app (hay
  libros, hay key, hay objetivo en alguna conversación) — no contador propio que se desincronice.
- **F4 — Guía rápida** `S`: contenido estático agrupado por contexto; primera versión sin buscar
  dentro, solo listar.
- **F5 — Fuente compartida: guía in-app + sección de landing** `S`: el inventario vive en un único
  módulo (dict i18n estructurado por momento de lectura) del que beben la guía rápida (F4) y una
  sección nueva de la landing («what's in the box», entre beats y FAQ). Regla: una feature nueva
  entra al diccionario una vez y aparece en ambos sitios o en ninguno. Los landings por nicho
  (P16) luego *seleccionan* de esa lista; no reescriben.

**Medir antes de rediseñar (y después).** Sin telemetría no hay forma de saber qué feature «no se
encuentra». F1 deja puesto el suelo mínimo: un registro local (localStorage, rotación acotada, nada
sale del dispositivo) de qué controles se pulsan; se audita exportando el backup. Si algún día el
signal pide telemetría real, es otra decisión con su propio ADR — nunca un inline en este módulo.

**Lo que NO es esta épica:** rediseñar la landing ni tocar su narrativa (los beats y las landings
por nicho son distribución, P16/P23 — la excepción es la sección-inventario de F5, que no añade
historia) ni añadir features nuevas: aquí solo se **da a ver lo que ya hay**. Si un hint necesita
existir para que la feature se entienda, el bug probablemente sea de la feature.

---

### P57 — La ayuda publicada: tareas, no features · `M` · **✓ (2026-11-15)**

**El caso.** La landing cuenta la historia y la app descubre sus features con hints, pero no hay
documentación: quien se atasca (un PDF sin índice, el sync en otro dispositivo, qué ve la IA) solo
tiene el correo. FnF ya había resuelto lo mismo con una sección `/ayuda` por cuadrantes (Diátaxis),
buscador y la marca del sitio; aquí no existía nada.

**Entregado.** Sitio propio en `/help/` (EN) y `/es/ayuda/` (ES), generado con MkDocs Material desde
[`docs-help/`](docs-help/) y commiteado (el deploy sale de HEAD y no instala Python). Trece artículos
por lengua, agrupados en **guías** (una tarea), **tutoriales** (un recorrido), **explicación** (el
porqué) y **referencia** (formatos y límites), con buscador y navegación. El tema es la landing: los
tokens de `app/css/themes.css`, Inter y Source Serif 4 desde `/app/fonts`, Umami con el mismo guard
de producción. Hreflang entre las dos lenguas y bloque del sitemap global generado. Seis
**capturas reales por lengua** (biblioteca, ajustes, selección, agente, Studio y repaso), hechas con
la app y las fixtures de evals, sin datos personales.

**Cómo se mantiene.** Un artículo = un objetivo. Se escribe en Markdown, en las dos lenguas, y se
reconstruye con `npm run help:build` (usa `.venv-docs/bin/mkdocs` o el `mkdocs` del PATH; el venv no
se versiona). La lista blanca de [`scripts/build-pages.mjs`](scripts/build-pages.mjs) incluye `help`.
Enlaces desde las landings (nav y pie) y desde Ajustes → **Ayuda completa**.

**Fuera.** Ayuda embebida en la app (solo el enlace y la guía rápida) y una página de novedades. Si
aparece una duda que se repite, entra como artículo o como sección de uno existente; no se abre un
blog. Las capturas se recapturan a mano si cambia la interfaz: no hay script versionado porque
depende de la app arrancada y de las fixtures.

---

### P31 — Análisis con historia: escope y rangos · señal-driven · `S` · **✓ (2026-10-18, con P44 y P45)**

*Entregados:* el tope de 5 libros con «Ver todos» y el filtro por libro (P44); Año y Todo, y el
filtro por estantería que aquí se descartaba (P45, a petición del usuario: era la señal).

**Seguimiento de P25** (el registro ya guarda y sincroniza ~400 días; la pantalla enseña máximo
30). No es un panel de filtros: el rango sigue siendo el ÚNICO interruptor, y lo que se añade es
escope cuando los listados crecen. Orden de llegada según duela, no según calendario:

1. **Tope en «Por libro»** (lo primero, y llega con biblioteca grande, no con tiempo): el desglose
   va ordenado por tiempo pero sin tope — 40 libros y la tarjeta no acaba. Cap + «ver todos».
2. **Rango «Este año»/«Todo»**: cuando 30 días deje de responder «¿cuánto he leído en total?».
   Barato de añadir salvo la gráfica: 400 columnas diarias no caben — agregar por semana.
3. **Filtro por libro como escope, no como barra**: «¿cuánto llevo este mes en *este* libro?».
   Contextual > constante: cada fila de «Por libro» clicable y escope el análisis al libro dentro
   del rango activo, con salida clara para volver al total.

**Lo que NO es esta épica:** comparativas (esta semana vs. la anterior), heatmaps, filtro por
estantería o formato — responden preguntas que nadie se hace al abrir la pantalla, y añaden justo
el ruido que P25 evita. Antes de implementar cualquiera de los tres puntos, mirar el
`usage-log` (P30·F5): si nadie llega a «Mes», el año no lo pide nadie.

### P38 — La barra de selección, rehecha: compacta, y enfoques con lo que vas a recibir · `M` · **F1+F2 ✓ (2026-10-14)** · inspirado en Gloss

**Entregado (ver CHANGELOG 2026-10-14):** F1 y F2. **Queda:** la variante sin clave de «Dónde más
lo trata» (ranking local de pasajes), el contrato de EV5 en la batería del eval (que los enfoques
nuevos no se confundan con Explícame) y F3, que sigue siendo dudoso. Y revisar con el `usage-log`
qué dos acciones del agente merecen la fila: hoy son Explícame y Por qué importa por defecto.

**Referencia.** [Gloss](https://www.usegloss.io/) (revisado el 2026-10-14) es un lector de textos
sueltos con una sola función: seleccionas una línea y le preguntas a la IA. Su menú de selección
está mejor resuelto que el nuestro. Cada opción tiene **dos líneas**: la pregunta que haces y debajo
**lo que vas a recibir**. Por ejemplo, «What does this word mean here?» → «The word, as this author
uses it», o «Where else does the text take this up?» → «Where else the text takes this up». Los
enfoques que trae son: qué significa aquí, dilo más simple, la objeción más fuerte, dónde más lo
trata el texto y ¿sigue siendo válido? (este último busca en la web). La respuesta sale **en el
margen**, con citas al texto.

**El hueco nuestro.** La barra (`app/index.html`, `#highlight-tooltip`) tiene 11 botones en dos filas
sin orden: tres preguntas al agente (Explícame, Por qué importa, Con números), tres de guardar
(Tarjeta, A la libreta, Nota) y utilidades (colores, Copiar, Compartir). «Con números» sale siempre,
aunque hayas seleccionado una frase de novela. La etiqueta de un botón dice qué haces, no qué
recibes, y el `title` con esa información no se ve en móvil.

**Lo barato ya existe.** Todas las acciones rápidas pasan por `QUICK_ACTIONS` en
[`panel.js`](app/js/ai/panel.js) → `deliver()`, así que heredan retrieval, citas, historial y export.
Un enfoque nuevo son 3 cosas: su `MODE` de sistema, su `ask` y su etiqueta. No hay arquitectura
nueva que montar.

**Fases:**
- **F1 — Enfoques nuevos** `S`. Se añaden a `QUICK_ACTIONS` con su modo:
  - **«La objeción más fuerte»**: qué le diría un crítico informado a este pasaje, y si el propio
    libro responde a esa crítica más adelante (con `[[aN]]`). Si no hay una objeción seria, se dice.
    Encaja con el lector técnico y con el investigador de [P22](BACKLOG.md#br-38--un-paper-se-lee-sin-texto-falso-y-se-cita-bien).
  - **«Dónde más lo trata el libro»**: lista de 3–5 pasajes con cita `[[aN]]` y una línea por pasaje
    explicando qué añade cada uno. Usa el retrieval que ya existe. **Variante sin clave:** el ranking
    de pasajes funciona sin LLM, solo con embeddings o con el índice de búsqueda de [P5](#p5--búsqueda-de-texto-en-el-libro---m).
    Es la primera acción de la barra que serviría sin clave de IA.
  - **«Qué significa aquí»** (selección de 1–3 palabras): el término **como lo usa este autor**, no
    la definición de diccionario, y dónde lo define el libro si lo hace.
- **F2 — Barra compacta de una fila que se despliega con ⋯** `M`. Así es la de Gloss, vista en el
  navegador el 2026-10-14 (escritorio 1280 px y móvil 390 px):
  - **Una sola píldora oscura con 6 elementos:** `Ask▏` · Explain · Simplify · ⋯ · subrayar · nota.
    Cabe en 390 px sin partirse.
  - **Ask lleva un cursor:** seleccionas y **empiezas a escribir**, sin pulsar nada («Select any
    passage, then just start typing to ask»). La pregunta libre cuesta cero clics.
  - **Subrayar es un toque** con el último color usado; un punto de color en el icono dice cuál es.
    Los 4 colores no ocupan sitio en la barra.
  - **⋯ abre un menú en dos líneas** (icono, nombre y lo que vas a recibir): Define · Fact-check ·
    Related · Counterpoint, una raya, y Copy quote («With the title and paragraph number»).
  - **En escritorio flota sobre la selección; en móvil va fija abajo** y el menú se abre hacia arriba,
    así que no tapa el texto seleccionado ni choca con el menú nativo del sistema.
  - Un fallo suyo que no hay que copiar: en móvil, el aviso de primera vez se monta encima del menú.

  **Para nosotros**, de 11 botones en dos filas a una fila:
  `Preguntar▏` · Explícame · Por qué importa · ⋯ · subrayar (último color) · nota.
  - En ⋯, en dos líneas: Qué significa aquí · Dónde más lo trata el libro · La objeción más fuerte ·
    Con números (solo si hay fórmula, código o cifras) · raya · Tarjeta · A la libreta · Copiar
    (con libro y capítulo) · Compartir.
  - El color se cambia manteniendo pulsado subrayar, o desde el subrayado ya hecho (la barra en
    modo edición, con Eliminar, ya existe).
  - Las dos acciones visibles junto a Preguntar se eligen con el `usage-log` de P30·F5, no a ojo.
    Si «Tarjeta» o «A la libreta» se usan más que «Por qué importa», suben ellas.
  - Lo que pide la selección: con 1–3 palabras, «Qué significa aquí» pasa a la fila visible.
  - Móvil: la píldora fija abajo sustituye a la barra flotante. Resuelve de paso la última línea
    de [P6](BACKLOG.md#br-14--la-barra-y-los-subrayados-hacen-lo-que-falta), que pedía *bottom sheet*.
  - Escribir directamente tras seleccionar choca con el teclado en móvil: allí `Preguntar` abre el
    composer con el foco. En escritorio, cualquier tecla imprimible con selección activa empieza la
    pregunta, menos los atajos que ya existen en el lector.
- **Fuera por ahora: «¿Sigue siendo válido?».** Exige búsqueda web. Hoy no la tenemos, el modelo es
  BYOK y la CSP es de mismo origen. Si el gateway de [MON1](#mon1--gateway-de-tokens-propios-proxy-openai-compatible-sobre-nan--ml--f1-) llega a dar búsqueda,
  se retoma como opt-in. Para libros técnicos de hace 5 años es muy valioso.

**Contrato (EV5) antes de F1:** medir con la batería del eval que cada enfoque nuevo **no se repite

**Lo que NO es esta épica:** más botones. La barra visible baja de 11 botones a 6.
Lo nuevo entra en el menú y lo poco usado sale de la barra.

### P40 — Biblioteca vacía con libros de ejemplo y preguntas listas · `S`–`M` · **F1 ✓ (2026-12-21)** · **activación**

**F1 ✓** — La biblioteca vacía ofrece cuatro libros del catálogo que se abren con un toque, en el
idioma de la app, más el enlace al catálogo entero (ver [CHANGELOG](CHANGELOG.md)). Se reutiliza
`?sample=` ([`samples.js`](app/js/samples.js)) en vez de servir EPUB aparte, y son libros normales: se
quitan y viajan por el sync como cualquier otro (se descartó marcarlos `sample: true`).

---

### P58 — La estantería como espacio de estudio: icono, cabecera y estado en el rail · `M` · **F1–F3 ✓ (2026-11-19) · falta medir con uso propio**

**El caso.** Con el rail plegado a franja de iconos (CHANGELOG 2026-11-18) cada estantería es una
inicial sobre un tono, y en la biblioteca de Luis las iniciales chocan: **S** es «Salud y hábitos» y
«Sistemas», **N** es «Negocio y personas» y «Novela». Y al elegir una estantería solo cambian el título
y la rejilla: el estado de ese tema —qué llevo leído, qué toca repasar, cuánto recuerdo— está repartido
entre la tarjeta global de «Repaso de hoy», el selector «Elegir» (P12) y Análisis (P45). La estantería
es un filtro, no un sitio.

**Lo que ya existe** (por eso es `M` y no `L`):
- Repaso por estantería: `openToday({ scope: { type: 'shelf', shelfId } })` y `dueToday(scope)` en
  [`study.js`](app/js/ai/study.js) (`decksForScope` resuelve con `Shelves.booksIn`, reglas incluidas).
- Dominio por libro: `Srs.knowledge()` sobre las tarjetas de sus mazos, ya pintado en cada tarjeta
  (`paintMastery` en [`view.js`](app/js/library/view.js)).
- Pertenencia: `Shelves.booksIn(books, shelf, now)`; progreso y `status` por libro en la ficha;
  `lastOpenedAt` para «seguir leyendo».
- Marcas del rail: `shelfMarkHtml` (inicial + `--mark-h` derivado del nombre, mezclado con los tokens
  del tema) y el juego de iconos de [`icons.js`](app/js/ui/icons.js) (hay `book`, `books`, `bookmark`,
  `target`, `flame`, `chart`, `users`, `user`, `sparkles`, `shield`, `function`, `scale`, `trash`…).

**Lo que falta:**
- **Dónde guardar icono y color.** La estantería viaja como `shelfEntry` en
  [`library-sync.js`](app/js/sync/library-sync.js) con campos fijos (`name`, `order`, `rule`…) y
  `mergeMaps` hace LWW por registro sobre `updatedAt`. Hay que añadir `icon`, `hue` y `goal` a
  `shelfEntry` y a `updateShelf`. **Riesgo:** un cliente viejo que edite la estantería (renombrar,
  reordenar) gana el LWW con una entrada sin esos campos y los borra. Se acepta: la PWA se actualiza sola
  en días y el coste es volver a elegir un icono, no perder datos de lectura.
- **Los grupos no son registros.** «Técnico» cuando solo existen «Técnico/LLM»… no tiene fila en
  `shelves`, así que no puede guardar icono. Se queda con la inicial; si se quiere icono, se crea la
  estantería «Técnico» (ya es un gesto del menú). Repasar un grupo necesita un `scope` nuevo
  (`{ type: 'shelves', shelfIds }`, unión), porque `decksForScope` solo sabe de una.
- **El dominio es una PREDICCIÓN.** `knowledge()` estima (Σ retrievabilidad) y crece al añadir
  tarjetas; en la cabecera va como «~70 % recordado (estimado)», con el número de tarjetas al lado, y
  nunca en la misma fila que una cifra observada.

**Fases:**
- **F1 · Icono y color · `S`–`M`.** ~24 iconos de línea para temas (los que faltan: chip, código,
  corazón, maletín, globo, columna clásica, pluma, birrete, matraz, estrella, reloj, bandera, hoja,
  pesa, paleta, nota musical), del mismo trazo que `icons.js`. «Icono y color» en el ⋯ de la estantería:
  cuadrícula de iconos + 8 tonos + «Sin icono» (vuelve la inicial). Se pinta en el rail (entero y
  plegado), la tira móvil, la hoja «Estanterías» y el selector de repaso. Las automáticas conservan el
  embudo salvo que se les elija uno.
- **F2 · Cabecera de estantería · `M`.** Con UNA estantería (o grupo) elegida, en lugar de las tarjetas
  globales de «Continuar» y «Repaso de hoy»: icono y nombre, una línea opcional de para qué es
  (`goal`, editable en el sitio), el estado en una frase —«4 de 12 terminados · 2 en curso · 38
  tarjetas para hoy · ~70 % recordado (estimado, 412 tarjetas)»— y tres acciones: **Seguir leyendo**
  (el último abierto de la estantería), **Repasar esta estantería** (oculto si no hay vencidas) y
  **Añadir libro aquí** (el alta lo mete en la estantería). Con varias elegidas o con «Sin estantería»,
  todo como hoy.
- **F3 · Estado en el rail · `S`–`M`.** Anillo fino alrededor del icono con la fracción terminada, y un
  punto si hay tarjetas para hoy; el `aria-label` lo dice con palabras. Un solo cálculo para todas las
  filas (el de `studyScopes`), asíncrono como `paintMastery`, y en reposo con `prefers-reduced-motion`.
  Solo esas dos señales: un tercer indicador ya es ruido.

**Medida.** No hay telemetría (el cifrado es del navegador). Uso propio durante dos semanas: si los
repasos se lanzan desde la cabecera de una estantería y no solo desde «Repasar hoy», la estantería ya
es un sitio; si «Seguir leyendo» de la cabecera se usa más que la rejilla para volver a un libro, F2
se queda. Si nada de eso pasa, F3 no se hace.

**Fuera, a propósito:** portadas como marca (probado y retirado en `e2ea913`: ilegibles a 28 px y
cambian solas), emoji (cada sistema los dibuja distinto y chocan con los iconos de línea), iconos
subidos por el usuario e icono adivinado por el nombre («Ahora», «Platzi» o «Borrar» no tienen icono
obvio). Preguntar a toda la estantería es [P59](BACKLOG.md#br-10--preguntar-a-varios-libros-a-la-vez-desde-la-app).

---

### P60 — Biblioteca libre, fase 2: Gutenberg (sobre todo en español) · `M` · **✓ cerrado el 2026-11-25**

**Cerrado en la rama `biblioteca-completa`** (entregado en `CHANGELOG.md`, entrada del 2026-11-25):
44.673 obras de Gutenberg en dominio público en España, 1.973 de Elejandría con ePub resuelto,
filtros por idioma / materia / época / edición en las dos landings y rutas `/pg/<n>` y `/el/<id>` en
el Worker `bookreader-libros`. Lo de abajo se conserva como registro de lo medido para llegar aquí.

**Estado de partida (fase 1, en producción el 2026-11-24, commits `e4420a1` y `4f14694`).**
`/samples/` y `/es/muestra/` buscan en `assets/muestra/catalogo.json`: 1.548 clásicos de Standard
Ebooks + técnicos de `assets/muestra/tecnicos.json`. Ningún libro vive en el sitio:
`app/js/samples.js` resuelve `?sample=se:<ruta>` o `?sample=tec:<id>` **solo contra el catálogo** y
baja el fichero de su fuente en el navegador del lector; lo que no manda CORS pasa por el Worker
`bookreader-libros` (`workers/libros`), que reenvía en streaming sin guardar, solo ids del catálogo
empaquetado y con cada redirección comprobada contra una lista de dominios. Detalle y decisiones en
`CHANGELOG.md` (entrada del 2026-11-24). Todo esto se ofrece **gratis siempre** (decisión de Luis).

**Caso.** La biblioteca libre no tiene nada en español salvo Pro Git; la landing es bilingüe.
Project Gutenberg tiene cientos de libros en español.

**Medido el 2026-11-24 (no repetir a ciegas, comprobar si cambió):**
- `www.gutenberg.org` respondía **503 «Temporarily Down for Maintenance»** desde el lab, desde
  Cloudflare Workers y desde otra red. No se pudo medir si manda CORS. Desde el Mac (IP doméstica)
  puede ir distinto: es lo primero que hay que mirar.
- El espejo `https://gutenberg.pglaf.org/cache/epub/<n>/pg<n>-images-3.epub` **sí sirve** (EPUB
  real), pero **sin CORS**, y por un Worker tardó de 2 a 20 s (el Quijote, 1 MB, 20 s).
- Standard Ebooks rechaza a los Workers (403), por eso va directo; no lo cambies.
- Recién desplegado, el Worker devolvió una vez un 404 «error code: 1042» de Cloudflare; al
  segundo intento, 200. `samples.js` ya reintenta una vez.

**Qué hacer:**
1. **Comprobar Gutenberg**: `curl -sS -o /dev/null -D - -H 'Origin: https://bookreader.raiatech.com'
   https://www.gutenberg.org/ebooks/2000.epub3.images` → código, redirecciones y si trae
   `access-control-allow-origin` en **cada** salto (el navegador lo exige en todos). Si sigue en 503,
   usar el espejo y decirlo.
2. **Catálogo desde `pg_catalog.csv`** (`https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz`,
   el camino que Gutenberg ofrece para esto; nada de rastrear su web ni bajar libros en bloque).
   Ampliar `scripts/catalogo-libros.mjs` con una clave `pg: [{n, t, a, l}]`. Filtro:
   `Type == Text`, `Language` contiene `es` (el inglés ya lo cubre Standard Ebooks; decidir aparte).
   **Dominio público en España: TODOS los que firman** (autores **y traductores**, que en `Authors`
   llevan `[Translator]`) con año de muerte **≤ 1945** (80 años para quien murió antes de 1987). Sin
   año para alguno → fuera. Anónimos: fuera salvo que Luis diga otra cosa. Contar cuántos quedan y
   enseñar 10 al azar con sus años antes de publicar.
3. **Descarga**: si gutenberg.org manda CORS, directo desde el navegador. Si no, ruta nueva del
   Worker `GET /pg/<n>` que construya la URL él mismo (nunca la recibe del cliente) y **solo para los
   `n` del catálogo filtrado** (empaquetar la lista de números en el bundle, como ya se hace con
   `tecnicos.json`). Añadir `www.gutenberg.org` y/o `gutenberg.pglaf.org` a `HOSTS`. El fichero pasa
   **sin modificar** (la licencia de Gutenberg va dentro del EPUB).
4. **App**: `samples.js` acepta `pg:<n>`, resuelto contra el catálogo como los otros dos.
   `assets/landing/catalogo.js`: tipo «Clásico», idioma ES, etiqueta «Dominio público en España»
   (este filtro sí lo garantiza). Valorar un filtro por idioma si la lista se mezcla demasiado.
5. **Tests**: casos `pg:` en `workers/libros/test/libros.test.mjs` (id fuera del catálogo → 404 sin
   salir a la red) y en `tests/samples-catalog.spec.ts` (fuente simulada, abre y `body.reading`).
   Si se añade un módulo bajo `app/js`, va a `ASSETS` de `app/sw.js` con bump de `CACHE_NAME`.
6. **Créditos**: línea de Project Gutenberg en `/samples/` y `/es/muestra/` y una frase en `fine`.
7. **Desplegar**: `npm run test:libros`, `npm test`; Worker con `cd workers/libros && npx wrangler
   deploy` ([retirado]; apuntar `Current Version ID`);
   web con `npm run deploy:pages` tras push a `main`. Verificar leyendo lo servido (`/build.json`) y
   **abriendo un libro real en el navegador** desde `bookreader.raiatech.com` (uno, no en bloque).
   Entrada en `CHANGELOG.md` y quitar este ítem.

**Decisión pendiente de Luis (no la tomes tú):** Standard Ebooks es dominio público en EE. UU.; en
España algunos pueden no serlo. Hoy la página lo dice («Dominio público en EE. UU.»). Si Luis quiere
filtrarlo, los años de muerte pueden salir de cruzar con `pg_catalog.csv` por autor; proponer el
recuento de cuántos caerían, no borrarlos.

**Trampas del repo:** el árbol suele traer trabajo ajeno sin commitear (pies de página de las
páginas públicas, `motion.css`…): commitear por hunks, nunca un fichero entero sin mirar el diff.
`tests/css-vars.spec.ts` tenía 4 fallos ajenos (`modern.css`/`agent.css`) el 24-nov: no son tuyos.

**Fuera, a propósito:** guardar libros en R2 o en el sitio; aceptar URLs arbitrarias en
`?sample=`; libros solo «gratis para leer» sin licencia que permita redistribuir; cobrar por esto.

---

## 🎓 Aprendizaje basado en evidencia

> **Contexto (2026-07-27).** Revisión de la literatura de tutoría y aprendizaje. El hallazgo que
> ordena esta épica son **dos RCT con resultados opuestos usando la misma tecnología**:
> - [Bastani et al., PNAS (2025)](https://www.pnas.org/doi/10.1073/pnas.2422633122) — preinscrito,
>   ~1.000 alumnos: con GPT-4 **sin guardarraíles** durante la práctica, **+127% resolviendo
>   ejercicios** y **−17% en el examen** frente al control. Lo usan de muleta. Con guardarraíles
>   pedagógicos el daño desaparece (pero tampoco hay beneficio).
> - [Kestin et al., Scientific Reports (2025)](https://www.nature.com/articles/s41598-025-97652-6) —
>   Harvard, física, n=194: un tutor **diseñado con andamiaje experto** dobla el aprendizaje de una
>   clase de aprendizaje activo, en menos tiempo. (Una sola sede: no es ley.)
>
> **La variable no es "usar IA": es si el sistema deja al lector hacer el trabajo cognitivo.** El
> mecanismo del daño tiene nombre —**pereza metacognitiva**
> ([BJET 2024](https://arxiv.org/pdf/2412.09315))—: el usuario delega planificación y evaluación,
> obtiene mejor producto y peor aprendizaje.
>
> **Consecuencia para el producto.** En el marco **ICAP** de Chi (pasivo < activo < constructivo <
> interactivo, ~8-10% más de aprendizaje por escalón,
> [Chi & Wylie 2014](https://education.asu.edu/sites/g/files/litvpz656/files/lcl/chiwylie2014icap_2.pdf)),
> **resumen, mapa mental y flashcards generadas producen el artefacto POR el lector**: mitad baja de
> la escala. HQ&A, "Con números" y el Feynman son la mitad alta. No hay que quitar las primeras —son
> las que traen usuarios— pero el centro de gravedad debe moverse hacia **"tú produces, él
> comprueba"**, que además es un diferenciador que ningún "chatea con tu PDF" tiene.
>
> **Nota de posicionamiento:** el "2 sigma de Bloom" que cita todo el marketing de tutores con IA no
> sobrevive a la revisión de [VanLehn (2011)](https://www.tandfonline.com/doi/full/10.1080/00461520.2011.611369):
> tutores humanos **0.79**, sistemas de tutoría inteligente **0.76**. La afirmación honesta y fuerte
> es esa segunda cifra, no el 2.0.

### P18 — Modo Feynman: explicas tú, el libro te contrasta · `M` · **cima del ICAP**

**Qué es.** Eliges un concepto, lo explicas **con tus palabras** (voz o texto) y el sistema contrasta
tu explicación contra el libro. Diseño revisado sobre literatura de tutoría — la versión ingenua
(«dime qué he dicho mal») falla de tres formas conocidas:

1. **Las expectativas se calculan ANTES, no al corregir.** Mecanismo central de AutoTutor:
   *expectation & misconception-tailored dialogue* — una lista previa de unidades de contenido
   esperadas **y de errores anticipados**, y se marca cuáles cubres
   ([Graesser et al.](https://link.springer.com/content/pdf/10.3758/BF03195563.pdf)). Improvisar el
   listón mientras corrige es la receta del juicio injusto ("has omitido X" cuando X estaba
   implícito), que es el riesgo nº1 de esta feature. Con la lista precalculada **y su cita**, el
   criterio es auditable. Las *misconceptions* salen casi gratis: los libros técnicos avisan de las
   confusiones típicas explícitamente.
2. **No dar el veredicto: escalar.** AutoTutor recorre **pump → hint → prompt → assert**: "¿qué
   más?" → pista → pedir la pieza que falta → y **sólo al final** afirmarlo. Soltar el diagnóstico de
   entrada es empezar por el último escalón.
3. **Por defecto, sólo preguntar.** En [Chi et al. (2001)](https://onlinelibrary.wiley.com/doi/10.1207/s15516709cog2504_1)
   suprimieron a los tutores explicar y dar feedback, dejándoles sólo preguntar: **los alumnos
   aprendieron igual de bien**. Doble premio: **más barato** (una llamada por vuelta, no dos) y **más
   seguro** (si casi nunca emite veredicto, casi nunca puede ser injusto). El diagnóstico completo
   pasa a ser una acción explícita de cierre.

**Granularidad: por expectativa, no por frase.** En VanLehn, la tutoría *step-based* rinde 0.76
(≈ humano) pero la *sub-step*, más fina, cae a **0.40**. Más granular no es mejor.

**Piezas:** artefacto con estado en el Studio (hermano de Flashcards, no un perfil ni un rol de chat:
el valor está en el ciclo, y un rol de chat pierde el estado en dos turnos) · dos llamadas
**separadas** (la que pregunta nunca ve tu respuesta) · entrada por **voz** (`SpeechRecognition`,
del navegador, con fallback a textarea: explicar en voz alta *es* el ejercicio) · enganche con
`srs.js` (los conceptos flojos son los candidatos; un hueco detectado genera tarjeta).

**Riesgos:** que se sienta injusto (mitigado por 1); coste (mitigado por 3); no es para todo el
mundo — Pro, no gancho de landing.

### P19 — Migrar el scheduler a FSRS · `S` · **✓ entregada (2026-09-28, ver CHANGELOG)**

> **Entregada junto a ST2.** FSRS-5 con parámetros por defecto en [`ai/srs.js`](app/js/ai/srs.js):
> modelo DSR (estabilidad + dificultad por tarjeta), intervalo = estabilidad con retención objetivo
> 0,9, techo de un año y orden de botones garantizado (difícil ≤ bien < fácil). El estado viejo de
> SM-2 se convierte al vuelo en su primer repaso FSRS: la estabilidad sale de su intervalo y la
> dificultad, de su ease — nadie pierde programaciones. Los tests fijan propiedades, no decimales.

[P10](#p10--modo-estudiar-repetición-espaciada-in-app--ml---f1f3) eligió SM-2 con este argumento:
*"FSRS solo rinde con historial largo que nadie tendrá en meses"*. Los datos de referencia lo
refutan: sobre **>500 millones de repasos reales**, FSRS predice el recuerdo mejor que SM-2 en el
**99,6%** de las colecciones y —**sin optimización personalizada, con parámetros por defecto y sin
historial**— ya gana en el **99,5%** de los usuarios, con un **20-30% menos de repasos** para la
misma retención ([comparativa](https://deepwiki.com/open-spaced-repetition/fsrs-optimizer/7.3-comparison-with-sm-2)).
Anki lo puso por defecto en la 23.10 ([FAQ](https://faqs.ankiweb.net/what-spaced-repetition-algorithm)).

La premisa era razonable al escribirla; el benchmark la contradice. El estado por tarjeta ya se
diseñó migrable (`reps/lapses/ease/interval/due/lastReview`), así que el coste es bajo: modelo
D/S/R + los parámetros por defecto, conservando el estado viejo para no perder programaciones.

### P20 — Continuidad del ciclo flashcards → estudiar · **✓ entregada** (2026-07-27) · F1–F4

> **Entregada entera.** Se implementó en el orden F1 → **F3** → F2 → F4: F3 antes que F2 porque ataca
> la causa (querías releer una frase, no abandonar el repaso) y así F2 quedó como la red de seguridad
> del caso que de verdad quiere ir al libro. Ver CHANGELOG 2026-07-27. Dos cosas que la ficha no
> podía saber, porque el sync de mazos entró ese mismo día:
> - **F4 necesitaba un prerrequisito**: `Jobs.start()` guardaba el resultado en `artifacts` siempre, y
>   desde que los artefactos sincronizan, usarlo para flashcards no dejaba una fila muerta en local
>   sino un **duplicado del mazo entero viajando a todos los dispositivos**. De ahí `persist: false`.
> - **F4 tenía un fallo latente propio**: el índice de Retrieval es global y el job sobrevive al
>   modal, así que si el lector se iba a otro libro, las citas de las tarjetas salían del libro
>   equivocado. Ahora los pasajes se capturan al arrancar el trabajo.
>
> **No se hizo** (decisión consciente): capar la cola de tarjetas nuevas por sesión al estilo Anki
> (20/día). Cambia el scheduling de todas las superficies, no solo de F1; de momento el botón
> **dice** cuántas va a encolar, que era el problema real de sorprender al usuario.

Las piezas del ciclo (generar → revisar → estudiar → volver al libro) están todas construidas, pero
**no se conectan entre sí**: en tres puntos el usuario tiene que salir, reabrir o reiniciar. Dos de
las tres son incoherencias con infraestructura que la app ya tiene y que flashcards no usa.

**F1 · Estudiar desde la pantalla de "listo" · `XS`.** Tras generar, `renderReview()`
([flashcards.js L618-688](app/js/ai/flashcards.js#L618-L688)) solo ofrece `.apkg` y `.txt` — pero el
mazo ya se guardó en IndexedDB ([L583](app/js/ai/flashcards.js#L583)) y `Study.open()` ya se llama
desde la lista de mazos ([L201](app/js/ai/flashcards.js#L201)). La vista post-generación es la única
que no lo ofrece: la pantalla de éxito empuja fuera de la app justo donde [P10](#p10--modo-estudiar-repetición-espaciada-in-app--ml---f1f3)
quería retener. **Estudiar ahora** como primario, export degradado a secundario.

**F2 · "Ver en el libro" no debe matar la sesión · `S`.** `goToSource()`
([study.js L258-272](app/js/ai/study.js#L258-L272)) hace `close()`, y `close()` vacía `queue` y
`done`. El scheduling SRS sobrevive (se persiste tras cada tarjeta), pero la **sesión** no: se
pierden la cola, el contador de pendientes y los "otra vez" re-encolados — hay que reiniciar el
repaso. **Minimizar en vez de cerrar:** ocultar el overlay con una clase sin tocar `queue`, y sacar
un chip *"Volver al repaso · N pendientes"* (familia visual de `.ai-taskchip`). Como la navegación
es SPA por `hashchange` ([app.js L229](app/js/app.js#L229)) y no recarga la página, el estado en
memoria sobrevive. Persistir la sesión en localStorage queda como F2b, solo si el uso real muestra
recargas de por medio.

**F3 · Pasaje citado inline al voltear · `S`–`M`.** La mayoría de los "ver en el libro" son *"quiero
releer esa frase"*, no *"quiero abandonar el repaso"*. Con `card.src` y `anchorsFor()` ya se puede
mostrar el pasaje **dentro** de la tarjeta, dejando el salto al libro como acción secundaria. Ataca
la causa de F2 en vez del síntoma.

**F4 · Generación en segundo plano · `M`.** `onGenerate()`
([flashcards.js L528](app/js/ai/flashcards.js#L528)) corre el map-reduce **dentro del modal** y
aborta al cerrarlo (`if (!overlay) return;`). Resumen y mapa mental ya corren en
[jobs.js](app/js/ai/jobs.js)/[jobs-ui.js](app/js/ai/jobs-ui.js) con chip + toast; flashcards, que es
la generación *más lenta* (N llamadas encadenadas), es la única que secuestra al lector. Migrar a
`Jobs.start({ kind: 'flashcards', run })` con el `DB.addDeck` dentro del `run`, añadir el tipo a
`NAMES` ([jobs-ui.js L8](app/js/ai/jobs-ui.js#L8)) y registrar el opener junto a los otros dos
([panel.js L117-118](app/js/ai/panel.js#L117-L118)). El chip hace visible la promesa de *"puedes
seguir leyendo"* sin necesidad de un cartel que la anuncie.
- **Ojo:** `Jobs` es exclusivo (uno a la vez) → generar tarjetas cancelaría un resumen en curso.
  Consistente con lo que ya pasa entre resumen y mapa.
- **Ojo:** `Jobs` persiste en `artifacts` y flashcards vive en `decks`. Usarlo solo como
  ejecutor/progreso; el `run` devuelve el `deckId`.

**Orden por esfuerzo/impacto:** F1 → F2 → F3 → F4.

### ST2 — La sesión de repaso, rediseñada · **✓ entregada (2026-09-28, ver CHANGELOG)**

> La tarjeta como objeto: 3D con montón de progreso, color y portada del libro
> ([`ui/book-accent.js`](app/js/ui/book-accent.js)), dos botones por defecto (configurables),
> recuerdo activo con corrección del agente, reescribir con el agente (leech y menú «⋯»), pasaje
> citado plegado, swipe en móvil y cierre con métricas (heatmap 5 semanas + previsión 7 días).
> En la biblioteca, la tarjeta «Repaso de hoy» sustituye al chip; «Tarjeta» en la barra de
> selección convierte subrayados en clozes; badge PWA con las pendientes.

### P43 — Widgets de estudio: siete tipos que el agente rellena para cualquier libro · `L` · **F1–F5 ✓ (2026-10-19)**

**Contexto (2026-10-16).** Cuatro prototipos a mano sobre DDIA (anomalías, lease, rebalanceo,
timeout, en el lab) gustaron, pero cada uno lleva su propio motor y no valen para otro libro. La
investigación [`docs/INVESTIGACION_WIDGETS.md`](docs/INVESTIGACION_WIDGETS.md) elige **siete tipos
genéricos**: el agente rellena un JSON, la app lo pinta con un motor propio y lo corrige sin juez
salvo en el tipo 7. Lo que más mueve el aprendizaje es **comprometerse antes de ver** (predecir:
explicaciones correctas 22 % → 30 %, Crouch 2004) y **construir** (matriz conceptos × atributos,
d = 1.07, Fiorella y Mayer 2016). El tutor por chat no basta: en el ensayo de Khanmigo, el 17 % de
las sesiones con error tuvieron un mensaje al tutor (NBER w35620).

**Decisión de arquitectura** ([ADR-057](DECISIONS.md)): el agente produce **datos**, nunca HTML ni
código. El motor de cada tipo es nuestro y escapa todo. Para la práctica, esto sustituye al
`<iframe sandbox>` de [P9 F3](BACKLOG.md#br-18--el-agente-gana-habilidades-que-el-lector-edita-y-comparte).

**Los siete tipos** (orden de construcción):

| # | Tipo | Se corrige | Estado |
|---|---|---|---|
| 2 | Rellena la matriz | celda a celda, exacto | **F1 ✓** |
| 1 | Predice y comprueba | fila de una tabla de casos | — |
| 3 | Ordena la secuencia | orden, exacto o parcial | — |
| 4 | Problema con números (y reto con restricciones) | fórmula en mini-lenguaje seguro | — |
| 5 | Pregunta con distractores que enseñan | clave, con feedback por opción | — |
| 6 | Recuerda con tus palabras | comparador local (P42) y juez si no coincide | existe en parte (cloze) |
| 7 | Explícaselo a alguien | juez con rúbrica | existe (Feynman) |

«Encuentra el error» es un modo de 1, 3 y 4, no un tipo. Las preguntas antes del capítulo (P17) son
5 y 6 en modo «antes de leer».

**Carcasa común** ([`app/js/ai/widgets/core.js`](app/js/ai/widgets/core.js)), la misma para todos:
spec con `type`, `version`, `bookId`, `chapter`, `title`, `prompt` y citas por ítem; compromiso
antes de revelar; feedback con el porqué y la cita; intento en el store `attempts` de P42
(`mode: 'widget'`, `widget: {type, specHash}`, `answer` como JSON recortado a 500); tarjetas
básicas para lo fallado, que vuelven con FSRS.

**Contrato (antes de implementar F2).**
- Batería: 20 capítulos de 3 libros de géneros distintos (técnico, ciencia o economía, humanidades),
  elegidos por Luis de su biblioteca. Por qué: la pregunta es si el tipo generaliza, no si sale
  bien en DDIA.
- Métrica primaria: `widget_spec_valid` ≥ 85 %, % de specs generados que pasan `validate*` **y**
  `verifyQuotes` contra el texto del capítulo. **Determinista.**
- Baseline: no existe. El primer paso de F2 es correr la batería con el prompt v1 y sin reintentos
  (run con nombre); hasta entonces no se toca el prompt.
- Secundaria (tendencia, no gate): % de celdas que un revisor humano da por correctas frente al
  pasaje, sobre una muestra de 5 specs por libro.
- Time-box: 3 ciclos de prompt. Si no llega, se clasifica el fallo (cobertura, citas inventadas,
  celdas ambiguas) y se cierra con el hallazgo.

**F1 · Carcasa común + tipo «Rellena la matriz» · `M`** · ✓ (2026-10-16)
- `core.js` (puro): validación común, `verifyQuotes(spec, text)` con la normalización de
  `cloze-check.js`, `specHash` (FNV-1a), registro de intento y tarjetas de lo fallado.
- `matrix.js`: `validateMatrix`, `scoreMatrix`, `matrixCards` (puros) y `renderMatrix` (DOM). Filas
  = conceptos, columnas = atributos con opciones cerradas; algunas celdas vienen dadas (como los
  mapas parcialmente rellenos); el lector rellena el resto, marca su seguridad, comprueba y ve el
  porqué con la cita de cada celda fallada.
- Patrón en `patterns.html`, estilos en `modern.css` (solo tokens), cadenas por `t()` con EN.
- Tests deterministas en `tests/widgets.spec.ts`.
- **Sin superficie en la app todavía:** el motor existe y se prueba, pero nadie lo abre. Eso es F3.

**F2 · Generación por el agente · `M`** · ✓ (2026-10-16, contrato cumplido)
- [`generate.js`](app/js/ai/widgets/generate.js) (puro): prompt de la matriz con citas literales,
  parseo tolerante (`<think>`, ```` ```json ````, comas colgantes), `finishSpec` pone lo que no decide
  el modelo, `specErrors` = `validateMatrix` + `verifyQuotes`, un reintento con los errores
  concretos y `qualityFlags` (columna constante, respuesta en la etiqueta, columna de emparejar,
  opciones largas). La app y el eval usan el mismo módulo.
- Eval [`evals/widgets.mjs`](evals/widgets.mjs) sobre 20 capítulos de 4 libros (Pro Git,
  Relativity, On Liberty, Constitución), con `deepseek-v4-flash`:

  | Run | Prompt | 1.ª respuesta | Tras reintento | Ida y vuelta |
  |---|---|---|---|---|
  | baseline-v1 | v1, con razonamiento | 70 % (6 sin JSON: el razonamiento agota los tokens) | 95 % | 100 % (149/149) |
  | c1-nothink | v1, sin razonamiento | **90 %** | 100 % | 95 % (198/208) |
  | c2-v2 | v2 (opciones cortas, que se repitan) | **85 %** | 95 % | 88 % (138/157, 10 specs) |
  | c3-v2-nothink | v2, sin razonamiento, con `repairAnswers` (**lo que usa la app**) | **95 %** | 100 % | — |

  c2 quita las dos señales que hacían la matriz trivial (columna de emparejar 15/20 → 0/19,
  opciones largas 10/20 → 0/19) a cambio de bajar a la valla justa. **Pendiente:** a ciegas, sin el
  capítulo, el solver acierta el 82 % de las celdas de c2: muchas matrices se responden con cultura
  general. Es la señal para el siguiente ciclo de prompt, no un bloqueo.
- **En la app, sin razonamiento** (2026-10-19). La primera prueba real por la app falló siempre: con
  el razonamiento encendido, `deepseek-v4-flash` gastaba los 12 000 tokens pensando (45 000
  caracteres) y el content llegaba vacío. La llamada de la matriz pide ahora `thinking: false`
  (`llm.js` lo manda solo al preset nan y al gateway, que lo reenvía solo a las rutas de deepseek)
  y tarda ~9 s. `repairAnswers` arregla en código la respuesta que no está entre las opciones de su
  columna («Ninguna» en Pro Git, repetida en el reintento): la normaliza o la añade si cabe.
- Calidad vista en la matriz real de Pro Git «Git Basics»: columnas con «No aplica» y opciones de
  dos familias mezcladas en una columna. Candidatas para el siguiente ciclo de prompt.
- La ida y vuelta se queda en el eval; en la app no se hace (dobla el coste de cada matriz). Si los
  intentos reales muestran celdas que todo el mundo falla, se mira ahí.

**F3 · Superficie · `M`** · ✓ (2026-10-19, [ADR-058](DECISIONS.md))
- Dónde aparece: en el **menú de tipos de flashcards**, sección «Práctica · Matriz para rellenar»,
  solo con un capítulo de alcance. Cambio frente al plan de la libreta: reutiliza el trabajo en
  segundo plano y el sitio donde ya se decide estudiar un libro, sin pantalla nueva.
- La matriz es un ejercicio del mazo (`deck.exercises`), no una tarjeta: no entra en FSRS ni en
  Anki. Se abre sola si solo se pidió la matriz; si no, «Practicar la matriz» en la revisión y en la
  fila del mazo (icono `grid`), con «La última vez: k de n».
- Al comprobar: intento a `attempts` (`mode: 'widget'`), lo fallado o dudado al mazo como tarjetas
  básicas (sin repetir frentes) y el resultado en el ejercicio. Sync por uid.
- [`practice.js`](app/js/ai/widgets/practice.js); test de punta a punta en
  [`tests/practice.spec.ts`](tests/practice.spec.ts) con el modelo simulado.
- **Queda:** (a) rehacer la matriz desde el repaso de hoy con solo las celdas flojas en blanco, si los
  intentos muestran que se rehace; (b) el «Te toca» de la libreta, cuando haya más tipos; (c) medir
  con uso real cuántas matrices pedidas se hacen.

**F4 · Tipo 5 «Pregunta con distractores que enseñan» · `M`** *(contrato escrito el 2026-10-19,
antes de implementar)*
- Forma: por capítulo, un conjunto de 5 preguntas de **aplicación** (no de definición), cada una con
  3–4 opciones, **exactamente una correcta**, feedback por opción (por qué esa opción es o no es) y
  la cita literal que sostiene la correcta. Las opciones se barajan al pintar. Es atómico: cada
  pregunta será una tarjeta del mazo con FSRS (no un ejercicio como la matriz).
- Contrato:
  - Batería: los mismos 20 capítulos de 4 libros que la matriz.
  - Métrica primaria: `mcq_item_valid` ≥ 85 %, % de las preguntas pedidas (5 × 20) que pasan
    `validateMcqItem` **y** `verifyQuotes` a la primera respuesta. Por pregunta y no por capítulo:
    una pregunta mala se descarta y las demás valen. **Determinista.**
  - Baseline: prompt `mcq-v1`, sin razonamiento (como la app), un reintento solo con las preguntas
    que fallen. Run con nombre; hasta tenerlo no se toca el prompt.
  - Secundarias (tendencia, no valla): ida y vuelta (otro modelo con el capítulo elige la clave: un
    desacuerdo marca la pregunta como dudosa) ≥ 85 %; a ciegas, sin el capítulo, lo más bajo posible
    (al azar ≈ 27–33 %); señal «la correcta es la más larga» (el truco clásico de examen).
  - Time-box: 3 ciclos de prompt.
- **F4a · ✓ (2026-10-19)** motor puro [`mcq.js`](app/js/ai/widgets/mcq.js) (validación por pregunta,
  corrección, barajado estable, señales), generación
  [`generate-mcq.js`](app/js/ai/widgets/generate-mcq.js) (reintento solo de las preguntas que
  fallan; entero si no hay spec usable) y eval [`evals/mcq.mjs`](evals/mcq.mjs). Tests en
  `tests/mcq.spec.ts`. Todavía sin superficie.

  | Run | Prompt | 1.ª respuesta | Tras reintento | Ida y vuelta | A ciegas |
  |---|---|---|---|---|---|
  | baseline-v1 | v1 | **86 %** (86/100) | 90 % | 100 % | 97 % (azar 25 %) |
  | c1-v2 | v2 (falsas que un experto sostendría; correcta no «la más prudente»; opciones ≤ 120) | **86 %** | 90 % | 100 % | 98 % |

  **Contrato cumplido** (≥ 85 %). Fallos: opciones o enunciados largos (4) y JSON con una llave de
  menos (2 capítulos), que arregla el reintento entero. La correcta más larga baja de 5/90 a 2/90
  con v2.
  **Hallazgo:** a ciegas, el solver acierta el 97–98 % en los cuatro libros, y el prompt no lo mueve.
  Primera hipótesis: memoria de textos famosos. **Descartada** con un libro posterior al corte de los
  modelos, *SRE* 2.ª ed. (O'Reilly, 16-sep-2026; 5 capítulos, fixture local con copyright, nunca en
  git):

  | Run (SRE 2.ª ed.) | Prompt | 1.ª | Tras reintento | Ida y vuelta | A ciegas |
  |---|---|---|---|---|---|
  | sre2-v2 | v2 | 100 % (25/25) | — | 100 % | **96 %** |
  | sre2-c2-v3 | v3 (todas las opciones con el mismo tono, falsas que fallan en un punto) | 84 % | 100 % | 100 % | **100 %** |
  | matriz, config. de la app | matrix-v2 | 100 % (5/5) | — | 88 % (3 caps.) | 68 % (13/15 SLO, 4/15 incidentes) |

  Las falsas del v2 eran tajantes («obligatorio», «nunca») y la correcta la matizada: nueva señal
  `absolutas` (6/25 en v2, 4/25 en v3). Pero con el v3 las preguntas son buenas (sesgo
  retrospectivo, parche como puente…) y el solver las acierta igual: el libro enseña el buen criterio
  del oficio y un modelo fuerte ya lo tiene. **Conclusión del ciclo 2:** «a ciegas con un modelo
  fuerte» mide «lo respondería un experto», no «lo respondería quien no leyó»; bajarlo con el prompt
  empuja a trivialidades del texto (cifras, nombres), que la investigación desaconseja. Se vuelve al
  v2 (mejor validez) y no se gasta el ciclo 3. Lo que decide ahora es el uso real: el % de acierto
  a la primera de los lectores en el registro de intentos (P42). Si es ~100 %, la pregunta no enseña.
- **F4b · Superficie · ✓ (2026-10-19)**. «Pregunta con opciones» en el menú de flashcards, junto a
  los tipos de texto: con un capítulo de alcance, 5 por capítulo, aparte del total. Tarjeta `mcq`
  del mazo (`front` enunciado, `back` la correcta y su porqué, `options` con el feedback de cada
  una, `quote` la cita): atómica, con FSRS. En el repaso, elegir una opción (o las teclas 1–4) es
  girar; las opciones salen barajadas, distinto en cada repaso; al girar se ven todas con su porqué
  y la cita en «Ver el pasaje del libro», y la nota se sugiere (bien / otra vez). El intento va con
  `mode: 'choice'` y `exact` (cuenta como practicado en Análisis). A Anki viaja como básica con las
  opciones en el frente. Probado con el modelo real en *SRE* 2.ª ed., «Learning from Incidents»:
  5 preguntas en 13 s.
  - De paso, dos fallos del repaso que destapó una tarjeta larga: la tarjeta desbordaba por encima
    y por debajo de las notas (el cuerpo encogía por debajo de su contenido) y en escritorio la
    pantalla no se desplazaba; y un nombre de mazo largo se aplastaba en una columna en la cabecera.
  - **Queda:** medir con uso real el acierto a la primera (el registro de intentos lo guarda); si
    ronda el 100 %, las preguntas no enseñan.

**F5 · Plan por capítulos y capítulos sin leer · ✓ (2026-10-19)**
- **Las tarjetas nuevas esperan a que leas su capítulo** ([`chapter-gate.js`](app/js/ai/chapter-gate.js)).
  Al entrar en un capítulo del índice (EPUB), los anteriores quedan leídos en la ficha del libro
  (`chapterOrder`, `chaptersDone`, sincronizados); el que lees aún no. El **repaso de hoy**
  (biblioteca, ámbitos, globo de la PWA) retiene las nuevas de capítulos sin leer y al terminar
  dice cuántas esperan; las ya empezadas siguen su calendario. Abrir un mazo a mano desde
  Flashcards no filtra. Sin datos (PDF, EPUB sin reabrir) no se filtra nada; un libro terminado
  lo desbloquea todo. Las tarjetas cuyo capítulo no es una entrada del índice tampoco se filtran.
- **Preguntas con opciones en el plan**: con el plan activo se pueden pedir; salen DE la cifra de
  cada fila (un tercio, 1–5; la fila entera, hasta 8, si no hay tipos de texto), así que el total
  del plan no cambia, y el coste estimado suma una llamada por capítulo (`planMcqSplit`).
- **La matriz, al terminar un capítulo**, no en el plan: al pasar al siguiente, la libreta ofrece
  «¿Una matriz con los conceptos del capítulo que se confunden?» (sin interrumpir: punto de no
  leído). «Practicar» abre la de ese capítulo si ya existe o la genera (~9 s) y la guarda en su
  mazo; «Ahora no» la quita para ese capítulo. Solo con agente, capítulos de texto (no
  preliminares) y de 4 000 caracteres o más. Con la plantilla HQ&A coincide con el repaso del
  capítulo (aviso flotante); si molesta, se ofrece solo una de las dos.
- Tests: `chapter-gate.spec.ts`, `chapter-matrix.spec.ts` y el del plan en `card-plan-ui.spec.ts`.

### P44 — Análisis del estudio: retención real, memoria por libro, carga y FSRS personal · `M` · **✓ entregada (2026-10-18)** · F1–F5

Investigación y propuesta: [`docs/INVESTIGACION_ANALISIS.md`](docs/INVESTIGACION_ANALISIS.md). La
pantalla de Análisis (P25) contaba solo lectura; el estudio estaba repartido entre el cierre de sesión
y la biblioteca, y medido con un «% a la primera» que es rendimiento, no memoria. Ahora responde
cuatro preguntas con datos que ya existían (store `attempts` de P42 F1 y `card.srs`):

- **F1 · Estudio:** tiempo de repaso (latencias con tope), repasos, días, racha, **retención real**
  (criterio de Anki: primera nota del día de tarjetas con intervalo previo ≥ 1, jóvenes/maduras,
  frente al 90 %; valla de 30 repasos) y practicado frente a solo girar.
- **F2 · Por libro:** «Recuerdas ~k de n tarjetas» = Σ retrievabilidad (el «conocimiento estimado»
  de Anki), tarjetas que cuestan (≥ 3 fallos) con «Revisar» que abre el mazo señalándolas, y la
  fila filtra la pantalla al libro con «Repasar este libro». La biblioteca usa la misma cifra
  (sustituye al «dominio» ponderado por intervalo de T2).
- **F3 · Lo que viene:** vencidas (+ nuevas aparte), previsión de 7 días, carga media (Σ 1/intervalo)
  y, si lo que viene supera un 30 % el ritmo habitual, «Pausar nuevas hoy» (solo ese día).
- **F4 · Ajustado a tu memoria:** FSRS-5 → **FSRS-6** (contrastado con fsrs-rs) y optimizador de
  fsrs-rs en WebAssembly (`vendor/fsrs-browser-6.6.0`, en un worker, sin hilos ni COOP/COEP). Se
  ofrece desde 400 repasos de historias completas; enseña la mejora de predicción y los repasos de
  los próximos 30 días con los de serie y con los tuyos, y solo aplica si se acepta.
- **F5 · Calibración:** en respuestas escritas juzgadas (≥ 20), «te pones bien en el X %, el agente
  las da por buenas en el Y %».

**Fuera, a propósito:** el calendario por retención del día del cierre de sesión (la retención de un
día es ruido; `study_log` queda solo con `n` para la meta), comparativas, histogramas de D/S y la
retrievabilidad media. **Queda:** medir con uso real si alguien llega a los 400 repasos y si acepta
sus parámetros; el tamaño del optimizador (338 KB de wasm) solo se descarga al pulsar el botón.

### P45 — Análisis navegable: periodos de calendario, año, estantería e historia de un libro · `M` · **✓ entregada (2026-10-18)**

Pedido por el usuario tras P44: revisar la semana o el mes pasados, ver un año, filtrar por estantería
y ver cómo se ha ido leyendo un libro. **Periodos de calendario** (día, semana de lunes a domingo, mes,
año, todo) con flechas y «volver a ahora»; la flecha se apaga antes del primer dato. **Comparación
solo contigo** y con el periodo anterior, recortado al mismo tramo si el actual va a medias, y nunca
contra un periodo sin registro. **Año y todo** con columnas por mes (o por año) que llevan a ese mes al
tocarlas, y «N libros empezados · M terminados» (`finishedAt`, que el store sella desde ahora al
pasar a terminado y viaja por sync). **Selector de ámbito** (biblioteca, estantería —también las
inteligentes— o libro) que filtra lectura, estudio y carga, con «Repasar esta estantería/este libro».
**Un libro entero:** al elegirlo se abre en «Todo», con ritmo (palabras/min), semanas, terminado en N
días o por dónde vas, y la curva de páginas acumuladas. Tests: `analysis-periods.spec.ts`.

### P46 — Preguntar desde la tarjeta: el agente dentro del repaso · `F1 S` + `F2 M` · **F1 ✓ entregada (2026-10-26)** · **aprendizaje basado en evidencia**

> **F1 entregada (ver CHANGELOG 2026-10-26), con dos cambios sobre lo escrito abajo.** (1) La
> puerta no es fallar: «¿Por qué?» sale **siempre que la tarjeta está girada**. El veredicto solo
> existe si escribes la respuesta, y en el modo «revelar», el habitual, el botón casi nunca habría
> salido. (2) Sin guardarraíl de «no te doy la respuesta»: antes de girar el botón no existe y
> después la respuesta ya está a la vista, así que no hay nada que filtrar. El control de 0 % de
> fuga del contrato se cumple por construcción. Falta: el baseline del contrato (dudas/semana,
> ahora medibles con `asked` en `attempts`) antes de decidir F2.

**El caso (2026-10-19).** Estudiando con las tarjetas la duda no espera: por qué esta respuesta es
esta, de dónde sale, en qué se diferencia de lo de al lado. Hoy la única salida es minimizar el
repaso (F2 de [ST2](#st2--la-sesión-de-repaso-rediseñada---entregada-2026-09-28-ver-changelog)), abrir
el libro, preguntar en el panel y volver con la cola a medias y la duda ya medio olvidada. Poder
preguntar en el sitio, sin abandonar la tarjeta.

**Lo que ordena el diseño es el riesgo, no la feature.** Esta épica existe por
[Bastani et al. (2025)](https://www.pnas.org/doi/10.1073/pnas.2422633122): GPT-4 **sin
guardarraíles** durante la práctica dio **+127 % resolviendo ejercicios y −17 % en el examen**. Un
chat libre encima de la tarjeta es exactamente ese brazo del experimento. Así que esto **no es una
caja de chat en el repaso**: son tres puertas, y la primera regla es que el agente nunca responde lo
que la tarjeta pregunta.

1. **«¿Por qué?» tras el veredicto** — solo cuando ya has intentado responder y has fallado o
   dudado. Explica la respuesta con el pasaje de origen citado. Antes de intentar, no existe.
2. **Preguntar por contexto** (menú `⋯`, junto a «Reescribir con el agente»): «¿en qué se diferencia
   de Raft?», «¿esto no contradice el capítulo 6?». BM25 sobre los pasajes del libro, con el pasaje
   de la tarjeta como semilla; respuesta citada y acotada.
3. **Rechazo explícito** a «dame la respuesta»: devuelve la pregunta al lector («¿qué crees tú que
   es?») en vez de contestarla. Es la frontera ICAP de la épica — tú produces, él comprueba.

**Lo que ya existe y hace esto barato.**
- El hueco `.study-tools` de la cabecera y su menú ya están, con `LLM.hasKey()` como puerta.
- `LLM.chatStream` ya se usa desde el repaso (`rewriteCurrent`) sin pasar por el panel.
- `passageOf(deck, card)` y `passagesFor(bookId)` dan el texto del libro desde `bookText` en
  IndexedDB, **sin lector abierto** — que es la condición real: la cola del día cruza libros y
  ninguno tiene por qué estar indexado. `ensureSegmented` cubre el mazo llegado por sync, que aquí
  no trae anclas. El BM25 ya está hecho ([`retrieval.js`](app/js/ai/retrieval.js): `buildIndex(key,
  passages)` + `search(query, k)`), aunque mantiene **un índice global a la vez**: en una cola que
  cruza libros hay que reconstruirlo al cambiar de libro — milisegundos, cacheado por `bookId`.
- `markdown.js` pinta la respuesta y `cloze-check.js` sabe qué es el hueco, así que no se filtra.

**Lo que cuesta (por eso no es `S`).**
- **El panel no se reutiliza.** [`panel.js`](app/js/ai/panel.js) exige el objeto epub vivo
  (`setBook` + `segReady` + anchors) y guarda conversaciones por libro; el repaso no tiene lector
  abierto. Abrir el libro en segundo plano para poder usar el panel obligaría a parsear el EPUB/PDF
  entero por cada duda. Chat propio, efímero, sin libreta ni plantillas.
- **Teclado.** `onKey` es global: espacio voltea, 1-4 califican, Z deshace. `typingInRecall` ya
  protege el input de respuesta; hay que extender el mismo guard al del chat, o escribir una
  pregunta califica la tarjeta a media frase.
- **Fuga de la respuesta.** El contexto natural de la tarjeta incluye `back`; si se inyecta antes
  del veredicto, el primer «¿por qué?» contesta justo lo que la tarjeta pregunta. El bloque de
  contexto tiene que ser distinto antes y después de voltear.
- **Ritmo y coste:** una llamada por duda. Tope por sesión y, si el uso lo pide, modelo barato.

**F1 · «¿Por qué?» tras fallar · `S` · ✓ (con la puerta en «girada», ver la nota de arriba).** Veredicto negativo → botón en el veredicto y en la tarjeta
de leech, con el pasaje de origen y la respuesta en el contexto. Un solo turno, sin historial. Test
de punta a punta con el modelo simulado, como [`practice.spec.ts`](tests/practice.spec.ts).

**Fuera, a propósito:** varias tarjetas en una misma pregunta, chat con historial largo dentro del
repaso (la libreta ya existe para eso) y sustituir el «Reescribir con el agente» que ya está.

### P24 — Higiene de la sesión de repaso · **✓ entregada** (2026-08-01) · F1–F4

> **Entregada entera.** Ver CHANGELOG 2026-08-01. Cuatro arreglos de la sesión, ninguno
> con LLM ni esquema nuevo, todos sobre la misma pregunta: **¿por qué no hay una segunda
> sesión?** [P10](#p10--modo-estudiar-repetición-espaciada-in-app--ml---f1f3) construyó el
> hábito y [P20](#p20--continuidad-del-ciclo-flashcards--estudiar---entregada-2026-07-27--f1f4)
> conectó el ciclo; lo que faltaba era que la sesión se pudiera **sobrevivir**.

**F1 · Tope de nuevas, barajado y hermanas separadas.** La cola encolaba todo lo vencido en
orden de mazo: tres mazos de 30 = 90 tarjetas el primer día, seguidas y por capítulo, con
los cloze del mismo pasaje pegados cantándose la respuesta. `buildQueue()` (pura, en
`study.js`) recorta las NUEVAS al tope (20 por defecto, ajustable en Ajustes → Aplicación,
0 = sin tope), baraja y separa hermanas por `src`. Las que no entran se ofrecen al
terminar — el tope es una recomendación, no una cárcel. **Lo que P20 decidió no hacer**
("cambia el scheduling de todas las superficies") sí había que hacerlo: el aviso de cuántas
encola no evitaba las 90, solo las anunciaba.

**F2 · Deshacer.** Las notas van en las teclas 1-4 y se persisten al instante: un "fácil"
mal pulsado mandaba la tarjeta a meses sin vuelta atrás. Pila de hasta 30, tecla `Z`. Se
guarda la cola ENTERA, no solo el `srs`: con "otra vez" re-encolando, restaurar solo el
estado dejaría una repetición fantasma en la sesión.

**F3 · Editar / suspender / borrar durante el repaso, y leeches.** El más importante y el
más específico de este producto: **las tarjetas las escribe un LLM**, así que un porcentaje
son malas, y el único momento en que se descubre es repasándolas — pero para arreglarlas
había que cerrar la sesión y llegar hasta la vista de revisión por cuatro pantallas. Barra
de acciones en la cabecera (disponible con la tarjeta boca abajo: una tarjeta mala se
reconoce muchas veces desde el frente). A los 8 fallos (`LEECH_LAPSES`, el umbral que ya
exportábamos en el `.apkg`) se avisa de que **lo probable es que esté mal formulada**, no
que el tema sea difícil. Las suspendidas se reactivan desde la revisión del mazo.

**F4 · Regenerar amplía en vez de duplicar.** `prevFronts` solo dedupe DENTRO de una
generación, así que regenerar un capítulo creaba un mazo paralelo y las dos copias competían
en la misma cola diaria. Ahora, si ya hay mazo de ese alcance y tipo, se ofrece marcado
añadirle solo lo nuevo: sus frentes entran como "no repitas esto" desde el primer trozo
(más barato evitar el duplicado que descartarlo) y lo repetido se filtra por frente
normalizado.

**Pendiente que esto deja a la vista:** las tarjetas solo pueden nacer de una generación
masiva. No hay "crear tarjeta desde este subrayado", ni desde una respuesta del chat, ni
desde un hueco detectado por el Feynman —que [P18](#p18--modo-feynman-explicas-tú-el-libro-te-contrasta--m--cima-del-icap)
prometía y `feynman.js` no implementa—. Es el siguiente paso natural: convierte el SRS de
"producto de una generación masiva" en algo que crece mientras lees, y es el escalón ICAP
que esta épica dice que falta (tú produces, él comprueba).

> **Grupo Singapur (2026-10-25).** Los cuatro ítems siguientes (P49-P52) salen de revisar qué se puede
> coger del sistema educativo de Singapur. Se descartó lo que ya teníamos (preguntar antes de leer en
> P17, Feynman, FSRS, calibración en P44 F5, ejemplos resueltos que se retiran en P43 tipo 4) y lo que
> no aplica a un lector adulto: los exámenes de alto riesgo, la cultura de academias y la lectura
> guiada de STELLAR. Quedan cuatro piezas. Las dos primeras son de **representación** (cómo se explica)
> y las dos últimas de **secuencia** (qué se practica y cuándo).
>
> **Orden (2026-10-25, tras revisar P43):** P53 primero, porque sin medir no se puede decidir nada
> de lo demás. Luego P49 (barato, se nota en cada respuesta) y P51 (usa lo que ya está hecho). P50
> va con el tipo 1 de P43. P52 queda para cuando haya fallos que avisar: hoy el repaso está parado.

### P53 — El MCP lee intentos y ejercicios: medir el estudio desde fuera · `S` · **✓ (2026-10-25, ver CHANGELOG)**

**El hueco.** Todas las decisiones abiertas del grupo de aprendizaje dependen del uso real: si las
preguntas con opciones se aciertan siempre (P43 F4), cuántas matrices pedidas se hacen (P43 F3), si
la escalera de P51 sube o se atasca y si los avisos de P52 llevan a repasar. Los datos ya existen y
ya viajan por sync (`attempts` y `deck.exercises`, en
[`sync/layout.js`](app/js/sync/layout.js)), pero el MCP no los enseña: `get_deck` devuelve tarjetas
y su `srs`, y nada más. Hoy, para saber si un widget enseña, hay que abrir la app y mirar Análisis a
mano.

**Qué hacer.**
- `get_attempts` (solo lectura): intentos por libro o mazo y rango, con `mode`, `verdict`, `exact`,
  `grade` y `latencyMs`. `answer` solo si el token puede leer texto.
- `get_deck` añade `exercises` (tipo, capítulo, «la última vez: k de n», fecha).
- Un resumen ya calculado: acierto a la primera por `mode` y por tipo de widget, y matrices
  generadas frente a hechas.

**Por qué ahora.** Cuesta poco y convierte cada pregunta pendiente de P43 en algo que un agente
puede responder en una llamada. Sin esto, los contratos de P49-P52 se miden a ojo.

**Fuera, a propósito:** escribir intentos desde el MCP. Un intento lo hace el lector; si un agente
pudiera escribirlos, la medida dejaría de valer.

### P55 — Preguntas de comprobación: medir lo que se aprende, no lo que se repasa · `M` · **F1 ✓ (2026-11-09)** · *anti-vanidad*

**Contexto (2026-11-09).** Investigación: [`docs/INVESTIGACION_METRICAS_APRENDIZAJE.md`](docs/INVESTIGACION_METRICAS_APRENDIZAJE.md).
Ninguna cifra de Análisis mide aprendizaje. La retención real es recuerdo de la **misma** tarjeta y
FSRS la lleva al 90 % por construcción; `knowledge()` es una predicción que crece al añadir tarjetas;
racha, tiempo y páginas son actividad. La regla que sale de la investigación (§ 6.1): **solo hay
aprendizaje si la prueba es diferida, sin ayuda y con una pregunta que nunca se vio.** Rendimiento
durante la práctica y aprendizaje pueden ir en sentidos opuestos (Soderstrom & Bjork 2015); con IA,
la práctica asistida subió un 48–127 % y el examen sin IA bajó un 17 % o se quedó igual (Bastani et
al., PNAS 2025).

**Qué es.** Al dejar atrás un capítulo, la app apunta cuándo. A los ≥ 14 días, el repaso del día
trae **una** pregunta nueva sobre ese capítulo (de aplicación o de «¿por qué?», escrita por el agente
en ese momento a partir del texto), tras las dos primeras tarjetas. Se responde escribiendo, sin
agente y sin pasaje; el agente corrige contra la respuesta esperada y los pasajes; la pregunta no
vuelve nunca y no toca FSRS. Análisis enseña **«Comprensión a las 2 semanas: k de n»** como primera
cifra del estudio.

**F1 · Entregada (2026-11-09).**
- [`chapter-gate.js`](app/js/ai/chapter-gate.js) · `advance` fecha `chaptersDoneAt[etiqueta]`: solo
  el capítulo **inmediatamente anterior** y solo la primera vez (saltar del 1 al 8 por el índice no
  fecha del 2 al 7). Viaja en la ficha del libro (`SYNCED_FIELDS`, `bookEntry`), así que leer en el
  móvil y repasar en el ordenador funciona.
- [`probes.js`](app/js/ai/probes.js): `candidates` (PURA: ≥ 14 días, capítulo **trabajado** —con
  subrayado o tarjeta— y sin pregunta previa, la más antigua primero), `generate` (solo los pasajes
  del capítulo, tope 24 k caracteres), `judge`, `recordOf`.
- [`study.js`](app/js/ai/study.js): paso propio en el repaso del día (`gate`), no una tarjeta: sin
  girar, sin notas, sin deshacer, sin menú, sin «¿Por qué?». **Comprobar**, **No lo sé** (cuenta como
  fallo) o **Saltar**; las tres cierran el capítulo para siempre (si saltar la devolviera, se
  saltarían las difíciles). Cerrar con la pregunta a la vista y sin responder no la gasta.
- Registro: un intento inmutable en `attempts` con `mode: 'probe'`, sin `grade`, con `probe:
  {chapter, readAt, delayDays, question, expected, keyIdeas, src, outcome, disputed}`. Sync y backup
  sin cambios (unión por uid). `study-stats.js` lo deja fuera de retención, calibración, practicado y
  repasos por día; `probeStats` da la cifra.
- **Validación del juez on-device**: tras la corrección, «La corrección no es justa» anota `disputed`;
  Análisis lo enseña al lado de la cifra junto a las saltadas, que son las dos formas de que mienta.
  Por debajo de 10 respondidas se dice «k de n» con el aviso, sin porcentaje.
- **PDF (mismo día)**: el lector de PDF no fechaba nada (el bloqueo de tarjetas es solo de EPUB) y
  DDIA, que es PDF, se quedaba sin preguntas. Ahora `app.js · recordPdfChapter` fecha con
  `chapter-gate.js · stampLeft` el capítulo que queda atrás, con el criterio de capítulo de la
  segmentación (`segment-pdf.js · chapterStarts`: raíz única y «Parte N» se saltan), que es la
  etiqueta de los pasajes y los mazos. Sin `chapterOrder`: el PDF sigue sin bloquear tarjetas.
- **Muestras repartidas**: un capítulo de más de 32 k caracteres (los de DDIA tienen 70–150 k) se
  manda en 8 tramos seguidos de todo el capítulo (`sampleLines`), no cortado por el final.
- **Prueba**: `?probes-test=<parte del título o del id>` fecha hace 14 días los capítulos que ya
  quedaron atrás (EPUB: `chaptersDone`; PDF: capítulos que acaban antes de `progress`, con las
  páginas del texto segmentado) y avisa de cuántos tienen pregunta lista. Solo los que no tenían
  fecha.
- Tests: [`tests/probes.spec.ts`](tests/probes.spec.ts) (8; el del lector de PDF necesita
  `evals/fixtures/p3-constitucion.pdf`).

**Fuera, a propósito.** Más de una pregunta por sesión; preguntas fuera del repaso (al abrir el
libro); PDF sin índice (no hay capítulos que fechar); fechar capítulos leídos antes de hoy salvo con
`?probes-test`; que la
pregunta se convierta en tarjeta (dejaría de medir); excluir `asked` de la retención (P46 pregunta
con la tarjeta YA girada: la nota es de antes de la ayuda, así que no contamina el recuerdo).

---

## 📄 PDF — paridad de features con EPUB

> **Contexto.** Hoy el PDF es solo *visor*: navega, guarda página, progreso, marcadores con nº de
> página y deep-links por URL. Todo lo que da valor a BookReader —**IA/chat, subrayados,
> selección→agente, modo scroll, tipografía**— es hoy **solo-EPUB** porque se construye sobre epub.js
> (`book.spine`, CFIs, `rendition.annotations`). El PDF es raster fijo (`<canvas>`) con una capa de
> texto invisible encima ([`js/pdf-reader.js`](js/pdf-reader.js)).
>
> **Raíz del problema:** el modelo de ancla es `cfi` (EPUB). Para PDF hay que anclar por
> `{página, rects}`. Ese es el cambio transversal que habilita subrayados e IA con enlace al pasaje.
>
> **Prueba real** (Michael Albada, *Building Applications with AI Agents*, O'Reilly, 355 pág.):
> PDF **digital, no escaneado** (0/12 páginas sin texto), con **outline completo** (capítulos +
> subsecciones vía `getOutline()`) y extracción de prosa **limpia y en orden** (código incluido,
> legible). Conclusión: para un PDF así el agente leería con **calidad equivalente a EPUB**,
> capítulos incluidos. La estructura NO se pierde cuando hay outline → el recorte de contexto de IA1
> funciona igual. Artefactos menores: guiones de corte de línea (`over‐ all`) y código aplanado sin
> saltos.
>
> **Prerrequisito:** los bugs de bajo nivel de **TEC1** (ArrayBuffer *detached* al guardar, HiDPI,
> teclado, errores). Conviene cerrar TEC1 antes o a la par de PDF1.

### PDF1 — IA/agente sobre PDF (fase 1, mayor impacto) · **✓** `L`
Es el salto de "visor de PDF" a "BookReader con PDF". El agente lee los PDF con **el mismo pipeline de
retrieval** que los EPUB (BM25 + router + vecinos + agéntico). Entregado (ver ADR-015):
- ✓ Extracción por página con `page.getTextContent()` → `js/ai/segment-pdf.js` produce el mismo "libro
  anotado" (`[[aN]]`) que el EPUB, pero con locator de **página** (la cita salta a la página).
- ✓ **Detección de PDF escaneado:** media de caracteres/página en la muestra inicial; si es ~0 se avisa
  («este PDF no tiene texto seleccionable…») y no se indexa. (Sin OCR; fuera de alcance.)
- ✓ Capítulos por `pdf.getOutline()`: `## capítulo` con **solo el nivel superior abriendo capítulo**
  (subsecciones heredan → evita el bug de atribución tipo "capítulo 9"). Verificado sobre PDF real
  (Albada, 355 pág, 1505 pasajes, 13 capítulos).
- ✓ De-hyphenation de guiones de corte de línea (`over-\nall` → `overall`).
- ✓ Segmentador por formato: `setBook(doc, id, title, {format:'pdf'})` ramifica a `segmentPdf` sin
  tocar el camino EPUB. Tests: [`tests/segment-pdf.spec.ts`](tests/segment-pdf.spec.ts).

### PDF2 — Selección→agente en PDF · **✓** `M`
Seleccionar texto en la capa del PDF (documento padre, sin iframe) muestra la barra de selección en
**modo PDF**: solo "Preguntar al agente" (`AiPanel.quoteSelection`) y "Copiar". Subrayar/Nota se ocultan
porque dependen del modelo de ancla CFI (llegan en PDF3). Reutiliza el mismo `#highlight-tooltip` y su
posicionamiento; wiring en [`highlights-ui.js`](js/highlights-ui.js) (`setupPdfSelection`) llamado desde
`loadPdf`. Test en [`tests/pdf.spec.ts`](tests/pdf.spec.ts). _(HQ&A al subrayar en PDF → depende de PDF3.)_

### PDF3 — Subrayados/anotaciones en PDF · **✓** `L`
- ✓ **Modelo de ancla nuevo `{página, rects}`** en `js/highlights.js` (`addPdf`, `getByPage`,
  `removeById`) conviviendo con el modelo CFI del EPUB (identidad genérica `id ?? cfi`). Los `rects`
  se guardan en **coordenadas fraccionales (0..1)** de la página → nítidos a cualquier escala/HiDPI.
- ✓ Overlay `<div>` (`.pdf-hl-layer` con multiply) sobre el canvas, `pointer-events:none` para no
  romper la selección de texto. Se re-pinta en cada `onPage` y al crear/borrar.
- ✓ Persistencia + re-pintado al volver a la página; lista lateral y borrado generalizados a PDF/EPUB.
- ✓ Barra de selección con Subrayar/Nota/Preguntar/Copiar (completa lo que PDF2 dejó a medias).
- ✓ **Bonus (robustez):** `renderPage` cancela el `RenderTask` en curso → arreglado el crash "Cannot
  use the same canvas during multiple render()" al pasar páginas rápido. Ver ADR-016.
- Tests: [`tests/pdf.spec.ts`](tests/pdf.spec.ts) (crear/persistir/re-pintar). _(HQ&A al subrayar en PDF
  queda como mejora futura: hoy HQ&A está atado al evento `selected` de epub.js.)_

### PDF4 — Modo scroll (capítulo continuo) en PDF · **✓** `M`
Toggle **Páginas/Scroll** (pestaña Ajustes del lector) ahora también en PDF. En scroll se apilan
todas las páginas con **render perezoso** (IntersectionObserver: solo se pintan las cercanas al
viewport, las lejanas se liberan → memoria acotada; verificado con Albada: ~2-3 canvas vivos de 355).
La página actual se deriva del scroll; el modo se recuerda por libro. Render por-wrapper con `data-page`
(común a ambos modos) que conserva PDF3 (subrayados por página). Ver ADR-017. Test en
[`tests/pdf.spec.ts`](tests/pdf.spec.ts).

### PDF5 — Tipografía / tema en PDF · límite de formato · **máximo alcanzable ✓ (2026-07-30)**
**No portable de raíz:** el texto del PDF es layout fijo (imagen), no reflowable. No hay tamaño de
fuente, ni reflow, ni recolorear texto. Máximo alcanzable: **zoom** y, para modo oscuro, un filtro
`invert` sobre el canvas (funciona pero degrada figuras/colores). Reflow real exigiría reconvertir el
PDF a HTML → **fuera de alcance**. Documentado aquí para no reabrir el debate.

**Ese máximo ya está entregado** (ver ADR-026 y CHANGELOG): ajuste **Papel (PDF)** con tintes claros
en `multiply` y **Noche** por inversión, todo en CSS sobre `data-pdf-paper` (sin re-render). La
degradación de figuras en Noche se asume y **se avisa en la UI**. Lo que sigue fuera de alcance es el
reflow; esto no lo reabre.

### PDF6 — Segmentación estructural de PDFs planos (temarios/legales) · `M` · **✓ (2026-07-16)**

**Evidencia (EVALS.md §F2):** con la Constitución del BOE (PDF sin TOC) el resumen rindió 3/3/3
con solo 7 citas, y sin TOC no hay atenuación ni selector de capítulos útil. Es EXACTAMENTE el
material del nicho opositor — el pivot que el LAUNCH_PLAN señala como el que "paga más y más
rápido". **Diseño:** detectar encabezados estructurales en el texto extraído (`TÍTULO`,
`CAPÍTULO`, `Artículo N.`, `Tema N` — los temarios y textos legales son regularísimos) y usarlos
como capítulos sintéticos del TOC. De golpe mejoran: resumen (trozos coherentes), atenuación
(hay capítulos que puntuar), flashcards (ámbito por tema) y anclas. Bonus opositor: cloze sobre
literales ("Artículo {{c1::168}}"). Cierre: re-run de la batería P3, que ya existe.

### PDF7 — Gate de marcadores: un PDF sin outline no entra a la biblioteca · `S` · **✓ hecho 2026-11-03 (en el workspace)**

> **Entregado.** `tools/pdf_indice.py` relee el PDF tras escribir y sale 1 si el outline quedó vacío o no
> cuadra (con `set -e`, `render_curso` ya no publica un documento plano); `--check <pdf>` comprueba
> cualquier PDF (0 · 1 sin outline · 3 con <3 entradas de primer nivel). `tools/br-upload` lo pasa antes
> de subir y **avisa sin bloquear**; sin PyMuPDF cae a buscar `/Outlines` en los bytes (coincide con
> PyMuPDF en los 5 PDF probados). **Causa encontrada:** `pdf_indice.py` funcionaba (37 entradas sobre
> claude-code-dev); las «v2, con talleres» se re-imprimieron fuera de `render_curso` y nada lo detectó.
> Los 13 libros sin mapa siguen así: re-subirlos deja duplicados (ver «Fuera, a propósito»).

**El caso (medido el 2026-11-02 sobre la biblioteca real, 57 libros).** Doce libros llegan al agente con
**un solo capítulo**: `get_toc` devuelve `chapters: 1`, cada resultado de `search_book` sale con
`chapterTitle: null` y `read_chapter` no admite «capítulo 3» porque no existe. El agente puede buscar, pero
no puede decir dónde está lo que encontró ni pedir el entorno del pasaje.

**La causa es de origen, no del lector.** Los 12 son exactamente los PDF que genera el pipeline de
documentos del workspace (MEAE ×8, Kryterion 2026 ×2, Platzi ×2), todos ≤10.162 palabras. En el origen,
**19 de los 30 PDF de `~/workspace/artefactos/` tienen `get_toc()` vacío**, incluidos los rotulados «v2,
con índice»: el «índice» era la página impresa del documento, no marcadores. Contraprueba dentro de la
misma serie: *MEAE 2025 — Obra completa* es el único con 9 capítulos, porque ese sí conservó el outline.

**Lo que ya existe y se reutiliza.** `tools/pdf_indice.py` escribe el outline (`set_toc` + `saveIncr`) y
`render_curso` lo encadena como paso 3; [`js/ai/segment-pdf.js`](app/js/ai/segment-pdf.js) lee ese outline
con `getOutline()` y sólo el nivel superior abre capítulo (PDF1). El eslabón que falta no es el lector: es
que **nadie comprueba** que el outline exista antes de publicar o de subir.

**Lo que falta.**
- `pdf_indice.py`: verificar con `doc.get_toc()` que hay ≥1 entrada con página localizada y salir != 0
  si no. Hoy imprime «N entradas» y nada impide publicar un documento plano.
- `tools/br-upload`: si el fichero es PDF sin marcadores, avisarlo en la salida (no bloquear: un PDF
  legítimamente plano existe).
- Humo: renderizar un resumen de dos clases y comprobar los dos gates.

**Fuera, a propósito.** Re-subir los 12 de hoy: el `bookId` es el SHA-256 y no hay tool de borrado, así
que cada uno dejaría un duplicado. Además son cortos (≤10k palabras) y `read_chapter` los lee enteros en
1-2 llamadas: el defecto cuesta, no rompe.

---

## 💰 Monetización / Infra

### MON1 — Gateway de tokens propios (proxy OpenAI-compatible sobre nan) · `M`–`L` · **F1 ✓**

> **Estado: F1 entregada (2026-07-15, ver CHANGELOG y ADR-021); F2–F4 pendientes.**
> Primera pieza con **backend** del proyecto. No rompe el
> posicionamiento local-first: el cliente sigue siendo 100% estático (GitHub Pages); el gateway es un
> servicio aparte con su propio repo/despliegue, y **BYOK sigue existiendo tal cual** — esto es una
> *tercera vía* (demo/tokens gestionados), no un sustituto.

**Motivación (3 en 1):**
1. **Demo sin fricción** — [LAUNCH_PLAN](LAUNCH_PLAN.md): *"la fricción 'sube un EPUB + pon tu key' mata
   la conversión"*. Un token demo de ~100 llamadas elimina la barrera de conseguir una API key para
   probar el agente.
2. **Control de límites** — tokens emitidos por nosotros, con cuota, revocables, con allowlist de modelos
   y tope de `max_tokens` para acotar coste.
3. **Seguridad** — la key real de nan vive como secret del gateway; **nunca llega al navegador**.

**Arquitectura — proxy OpenAI-compatible (Cloudflare Worker + D1):**
```
bookreader ──Bearer br-demo-x8f──▶ gateway ──routing──▶ nan / opencode / <proveedor N>
           model: bookreader-fast  valida token · cuota · CORS
                                   alias → {proveedor, modelo, key}
                                   decrementa contador (D1)
                                   passthrough del stream SSE
```
- Endpoints: `/v1/chat/completions` y `/v1/models` (passthrough transparente, streaming incluido).
- Tokens `br-…` en D1: `{ token, remaining, active, created, note }`. Decremento atómico por petición;
  a 0 → `429` con mensaje claro ("demo agotada" + CTA a conseguir su propia key / Pro).
- **Cero cambios necesarios en el cliente**: base URL y key ya son configurables
  ([llm.js](js/ai/llm.js)). Opcional: preset en `PROVIDERS` (F3).
- **Bonus CORS:** controlamos las cabeceras → `/models` funciona desde el navegador, arreglando la
  limitación documentada en [llm.js L66-70](js/ai/llm.js#L66-L70) para quien use el gateway.

**Propiedad de diseño — routing multi-proveedor con alias propios (desde F1).** El gateway NO expone
nombres de modelos del proveedor: expone **alias nuestros** (`bookreader-fast`, `bookreader-smart`,
`bookreader-vision`) que una **tabla de routing** traduce a `{proveedor, modelo, key, capacidades}`.
Mismo modelo que OpenRouter, en miniatura. Consecuencias:
- **Proveedor intercambiable sin que el usuario note nada**: si nan sube precios o se cae, se cambia una
  fila (→ opencode o quien convenga) y nadie reconfigura. `/v1/models` devuelve los alias, así que la UI
  los lista sola.
- **Routing por regla**: por tier del token (demo → proveedor barato, Pro → el bueno), por fallback ante
  5xx del primario, o por coste.
- **La tabla existe desde el día uno aunque solo tenga una fila (nan)**: barato ahora, caro de
  retrofitear si los usuarios ya vieron nombres de modelos del proveedor en su config.
- **Caveats**: la tabla debe declarar **capacidades** por backend (function calling —lo usa el retrieval
  agéntico vía `chatTools`—, visión, `/embeddings`) para no rutar una llamada con tools a un modelo que
  no las soporta; y para tokens de pago, los alias deben apuntar a modelos de nivel equivalente (cambiar
  la inferencia cambia la calidad de las respuestas — en demo da igual, en Pro no).

**Punto de diseño delicado — concurrencia sobre una sola key.** nan rechaza peticiones concurrentes a
la misma key ([llm.js L88-89](js/ai/llm.js#L88-L89)); hoy se serializa **en el cliente**, pero tras el
gateway todos los usuarios comparten la key → dos usuarios simultáneos colisionan. Opciones: cola global
con **Durable Object** (serializa; añade latencia bajo carga), **pool de N keys** de nan (round-robin),
o **desbordar al segundo proveedor** de la tabla de routing (el multi-proveedor relaja el problema).
F1 lo asume como riesgo aceptado (tráfico demo bajo + los reintentos de IA3 en el cliente absorben
transitorios); F2 lo resuelve de verdad **si la medición lo pide**.

**Anti-abuso:** además del contador por token — rate-limit por token (rpm), límite por IP en la emisión
self-service (F3), Turnstile si hiciera falta, allowlist de modelos y tope de `max_tokens` server-side.

> **Corregido en F1.1 (2026-07-26)** — el `max_tokens` server-side solo acotaba la SALIDA, así que
> los disyuntores diarios no acotaban el gasto: **todo límite cuenta llamadas, y una llamada tenía
> coste ilimitado por el lado de la entrada**. Ahora hay techos de entrada (1 MB de body, 90K tokens
> de texto, 2 imágenes; rechazan antes de gastar cuota), **allowlist de parámetros** al proveedor (`n`
> y `best_of` multiplicaban el coste de una llamada contada como una), **bucket de red /64+/24** en la
> emisión de demos (con la IP exacta, IPv6 hacía inútil el "1 por IP y día") y **devolución de cuota
> si el upstream da 5xx**. Detalle en `workers/gateway/README.md`.

**Fases:**
- **F1 — Worker MVP** `M` · **✓** _(2026-07-15, ver CHANGELOG · ADR-021)_: `workers/gateway/`
  desplegado (D1 + secret + alias `bookreader-fast`/`bookreader-vision`), verificado end-to-end
  incluida la app real (`tests/gateway.spec.ts` @live). Nota: demo agotada devuelve **403** (no
  429) porque IA3 reintenta los 429 — ver ADR-021.
- **F1.1 — Techos de entrada** `S` · **✓** _(2026-07-26)_: límites de body/contexto/imágenes,
  allowlist de parámetros al proveedor, bucket de red en la emisión de demos y devolución de cuota
  ante 5xx del upstream. Helpers puros con tests (`npm run test:gateway`).
- **F1.2 — Medición de coste** `S` · **✓** _(2026-07-26)_: `daily_stats` acumula tokens por día
  (agregados, nunca contenido). Estimación propia en todas las llamadas + `usage` real del proveedor
  en las no-streaming, para calibrar. **Responde la pregunta abierta de abajo**: con una semana de
  datos, `DEMO_QUOTA` y `MAX_DAILY_CALLS` dejan de ser números inventados (consulta en el README).
  Incluye barrido de `demo_grants` de más de 30 días.
- **F3 — Demo self-service** `M` · **✓** _(2026-07-15, ver CHANGELOG)_: `POST /demo-token` con
  guardas en capas — 1 demo por IP (SHA-256 con salt secreto, sin IPs crudas) y día, disyuntor de
  emisión diaria (`MAX_DAILY_TOKENS`) y disyuntor de llamadas demo/día (`MAX_DAILY_CALLS`) que
  acota el gasto máximo aunque el abuso sea distribuido. Botón "Probar la demo (sin API key)" en
  Ajustes → Agente (visible solo sin key): autoconfigura base URL + token + alias sin que el
  usuario vea nada. Cuota por token: 500 llamadas desde 2026-10-20 (`DEMO_QUOTA`; antes 30 y 100). Pendiente de F3: el botón en el
  onboarding del propio panel (hoy el flujo sin key ya desemboca en Ajustes → Agente) y Turnstile
  si aparece abuso con scripts.
- **F3.1 — Traspaso entre dispositivos** `S` · **✓** _(2026-08-23, ver CHANGELOG · ADR-032)_: la
  demo se emitía y se quedaba encerrada en el dispositivo donde se pulsó el botón — pedir otra
  desde el móvil da `demo_already_granted`, porque el bucket de red de F1.1 cuenta 1 demo por RED
  y día y el móvil está en la misma wifi. "Usar esta demo en otro dispositivo" genera un enlace
  `#demo=br-…` que traspasa la CONFIGURACIÓN entera (base URL + token + alias), no la credencial
  suelta: el token en el fragmento (no llega al servidor), borrado de la URL al abrirla, y
  validado contra un `GET /quota` nuevo que no consume cupo. Solo para tokens demo.

**Requiere ADR al arrancar:** primer backend del proyecto (dónde vive, repo propio vs `gateway/` aquí),
esquema de contadores (D1 vs Durable Object), política de límites y de datos (el gateway ve los prompts →
declarar retención cero y logging mínimo, coherente con el posicionamiento privacy-first).

---

## 🔧 Técnico (calidad / seguridad / perf / bugs)

### TEC21 — Lint en verde y CI en cada push · **✓**
**Hecho** (ver CHANGELOG, 2026-12-19). [`.github/workflows/ci.yml`](.github/workflows/ci.yml) corre el
lint y `npm test` en cada PR y en cada push a `main`. Queda:

### TEC1 — Revisar el lector PDF · **✓** _(ex T11)_
**Hecho** (ver CHANGELOG). Desbloquea la épica [PDF — paridad de features](#-pdf--paridad-de-features-con-epub).
Antes 0 cobertura E2E; ahora [`tests/pdf.spec.ts`](tests/pdf.spec.ts) con fixture propia (`tests/test.pdf`).
- **✓ Bug del ArrayBuffer *detached*** (crítico, pérdida de datos): pdf.js transfería el buffer y
  `persistToLibrary` petaba en `slice` → el PDF **no se guardaba**. Fix: `PdfReader.load` clona el buffer
  antes de `getDocument`. Test que **falla sin el fix**.
- **✓ Nitidez HiDPI:** el canvas se pinta a `scale·devicePixelRatio` y se muestra al tamaño lógico → nítido
  en retina. Test con `deviceScaleFactor:2`.
- **✓ Navegación por teclado / botones / barra de progreso** en PDF: ya estaba cableada en `app.js`.
- **✓ Limpieza:** `onProgress` de `load()` cableado al `loadingTask`; catch del `destroy` con `warn`;
  `loadPdf` ya surface error (alert). _(Subrayados/selección/IA en PDF → épica PDF1–PDF3.)_
- _Nota:_ **acoplamiento a pdf.js 3.11** (`renderTextLayer` cambia en 4.x) se documenta; no bloquea.

### TEC2 — Tests del panel IA (characterization) · **✓** _(recomendación staff)_
**Hecho** (ver CHANGELOG): tests deterministas del panel con `fetch` stubbeado
([`tests/panel.spec.ts`](tests/panel.spec.ts)): onboarding→sesión lista, envío→respuesta, y el **gating
del retrieval agéntico** (pregunta con match no dispara herramientas; pregunta vaga sí). Unit de citas en
[`tests/render.spec.ts`](tests/render.spec.ts). Escribir los tests **destapó y corrigió** un fallo del
gating (el retrieval vacío no disparaba el agéntico). Complementan a los ya existentes de `llm.spec.ts`,
`retrieval.spec.ts` y `chapter-event.spec.ts`.

### TEC5 — La posición de lectura vivía en OTRO espacio de ids que el resto · **✓ (2026-08-19)** `M`
**Síntoma:** la página de lectura no cruza bien entre dispositivos, aunque los subrayados sí.

**Causa (verificada con `buildSnapshot()`).** La posición del EPUB se guarda bajo
`lastPosition_<book.key()>`, y `book.key()` de epub.js es
`epubjs:<versión>:<dc:identifier del OPF>` — no el **SHA-256 del fichero**, que es el id
canónico de todo lo demás (biblioteca, subrayados, marcadores, convos, mazos, alias). Medido
con `tests/test.epub`, el snapshot que sube al proveedor contiene un **libro fantasma**:

```
{ id: "epubjs:0.3:9780525566533",
  claves: ["lastPosition_epubjs:0.3:9780525566533", "lastPositionAt_…"],
  titulo: null }
```

Sin título y sin fichero, separado del libro de verdad. Consecuencias, de menor a mayor:
1. **La reconciliación de alias no le llega.** [`sync/aliases.js`](app/js/sync/aliases.js) exige
   `/^[0-9a-f]{64}$/` para considerar un id canónico. El caso que la app ya resuelve para los
   subrayados —el mismo libro descargado de dos mirrors, con hash distinto— deja la posición
   fuera: cruzan los subrayados y no cruza la página.
2. **Los EPUB sin `dc:identifier` COLISIONAN.** `key()` cae a `this.url.filename`, que al abrir
   desde un ArrayBuffer es cadena vacía (comprobado): la clave queda en `epubjs:0.3:` para
   **todos** ellos → comparten una única posición y se pisan entre libros distintos.
3. El manifest acumula entradas fantasma sin título ni fichero.

_(El PDF tiene el mismo patrón con `pdfDoc.fingerprints[0]` en vez del hash — mismo diagnóstico,
mismo arreglo.)_

**Arreglo propuesto — `S` de código, `M` por la migración.** Guardar la posición bajo el **id
canónico**, igual que todo lo demás, y migrar lo que ya existe. Lo delicado no es el cambio sino
que estas claves **ya están sincronizadas en el Drive de los usuarios**:
- Migración perezosa al abrir el libro: si existe `lastPosition_<clave vieja>` y no existe la
  nueva, copiar y **dejar la vieja** una temporada (un dispositivo sin actualizar sigue
  escribiendo en ella; borrarla resucitaría la posición vieja en el siguiente sync).
- Al leer, ganar por `lastPositionAt` entre ambas: es el mismo LWW de escalares que ya usa
  [`sync/layout.js`](app/js/sync/layout.js), sin campos nuevos en el esquema.
- Purgar las entradas fantasma del manifest en una limpieza posterior, no en el mismo cambio.
- Test obligatorio: dos dispositivos con **hash distinto del mismo libro** (el caso que ya
  cubre `sync-two-devices.spec.ts` para subrayados) tienen que converger también en la página.

**Hecho.** Los dos lectores reciben el id canónico en `load(buffer, onProgress, bookId)` y lo usan en
su único punto de construcción de clave (`bookKey()`); app.js pasa `Aliases.canonicalOf(aiBookId)`, el
mismo id que subrayados y marcadores. `migrateLegacyKeys()` traslada lo guardado una vez por libro
—resolviendo por `lastPositionAt`/`pdfLastPageAt`, el LWW de escalares que ya usa el sync— y borra la
clave vieja. `purgeOrphans()` limpia además las claves de posición y modo huérfanas (antes solo
`highlights`/`bookmarks`), con la lista de prefijos alineada con `BOOK_PREFIXES` de layout.js.

Cubierto por [`tests/position-key.spec.ts`](tests/position-key.spec.ts): clave canónica en EPUB y PDF,
migración de la clave vieja, y `buildSnapshot()` con **una sola** entrada (antes salían dos: el libro
real y el fantasma).

_Nota del montaje del test, que costó un intento:_ sembrar la clave vieja **antes** de navegar no vale
—`pagehide` vacía la posición actual bajo la canónica con sello fresco y el LWW prefiere esa, con
razón—. Hay que sembrar ya en la página nueva. Y la aserción va a nivel de SECCIÓN, no de CFI exacto:
epub.js muestra la página que CONTIENE el CFI migrado y luego guarda el INICIO de esa página (/62 para
un pin en /80); exigir igualdad byte a byte comprobaría el redondeo de la paginación, no la migración.

### TEC6 — La selección se dibujaba en un espacio de coordenadas y se tocaba en otro · **✓ (2026-08-19)** `M`

**Síntoma**: en móvil, a veces no se dejaba subrayar, y la barra de acciones aparecía donde no debía.

**Causa**: el contenido del EPUB va en un iframe dentro de `#reader-viewport`, y ese viewport lleva
una **escala** en táctil con las barras a la vista (`updateReaderScale()` encoge el texto para que
quepa entre cabecera y pie). La capa de selección (`#ts-overlay`) y la barra (`#highlight-tooltip`)
cuelgan de `<body>`, **fuera** del viewport, en coordenadas de pantalla. El código sumaba solo el
_offset_ del iframe a rects medidos **dentro**, mezclando los dos espacios.

Medido en un móvil de 390 px: el iframe mide **390×780 px CSS** por dentro y ocupa **338×676 en
pantalla** — factor 0,867. El error crece con la distancia al origen de la transformación: **~65 px
de desvío vertical** a media página. De ahí los tres síntomas a la vez — el resaltado no cubría lo
marcado, la barra salía descolocada, y los tiradores no se dejaban agarrar (el hit-test se hacía en
coordenadas del iframe, correctas, contra un círculo pintado en otro sitio: 65 px de separación
frente a un radio de agarre de 26).

Solo pasaba con las barras **a la vista**, en paginado y en móvil. En inmersivo la escala es 1 y todo
cuadraba — de ahí el «a veces».

**Dos defectos más en el mismo camino**, encontrados al medir:

- **El bounding box como ancla de la barra.** `getBoundingClientRect()` de una selección de varias
  líneas abarca todo el bloque: su centro cae en medio del párrafo, y si la selección cruza un salto
  de columna, en el canalón. Medido en el libro real: centro del bounding en **x = −20**, fuera de
  pantalla. Ahora se ancla en la **primera línea** (`anchorRect`). Aplica igual al PDF.
- **Rects degenerados.** `getClientRects()` devuelve rects de ancho o alto cero en los saltos de
  línea y de columna. `draw()` los filtraba para el resaltado pero **no** para elegir los extremos, así
  que un tirador podía ir a parar donde no hay texto. Ahora los filtra `usableRects()` en un solo sitio.

**Implementación**: `app/js/ui/frame-rect.js` — `frameTransform` (offset y escala derivados del propio
iframe: caja en pantalla ÷ caja CSS, así que sale 1 cuando no hay transformación y no hay que leer la
matriz), `toScreen`, `usableRects`, `anchorRect`. Lo consumen `touch-select.js` (dibujo, extremos y
hit-test, ahora todo en pantalla) y `highlights-ui.js` (EPUB de escritorio y PDF). El hit-test de los
tiradores se hace contra **el círculo que se ve**: las constantes `HANDLE_CY_*` salen de las reglas CSS
de `#ts-overlay`, que antes iban por su cuenta (≈10 px de desfase incluso sin escala).

`positionTooltip` avisa por consola cuando le llega la barra sin rect, en vez de aterrizar en el centro
de la pantalla en silencio.

**Tests** — `tests/selection-geometry.spec.ts` (3):

- El del tirador **falla sin el arreglo**: reproduce el gesto tal como llega del navegador —un toque en
  pantalla se entrega al iframe convertido por la escala— y comprueba que la selección crece.
- Los otros dos fijan el contrato de `frame-rect` sobre un layout sintético de columnas. Va así a
  propósito: sobre el libro real **no se puede** asertar el sitio final de la barra, porque
  `positionTooltip` la acota al viewport y ese recorte iguala los dos anclajes en cuanto la selección
  está cerca de un borde (medido: 301 px con y sin arreglo).
- Los gestos se dispatchan en el iframe **desde el contexto de la página padre** (`contentDocument`):
  epub.js recicla la vista y un contexto de frame guardado se destruye a medio test.

**Pendiente, si el síntoma no desaparece del todo**: los umbrales del gesto. `MOVE_CANCEL` (10 px
cancelan la pulsación larga) y `SWIPE_START` (10 px inician el pase de página) son **el mismo número**,
así que un temblor de 11 px al posar el dedo cancela la selección _y_ arranca a pasar página. Y `moved`
no se rearma: moverse pronto inutiliza el long-press para todo ese gesto. Subir `SWIPE_START` a ~18 px
separaría los dos gestos. No se ha tocado porque es una decisión de tacto, no un defecto medible.

### TEC7 — En el PDF, seleccionar un párrafo se tragaba lo de arriba · **✓ (2026-08-19)** `M`

**Síntoma**: arrastrar sobre un párrafo seleccionaba además bloques de más arriba de la página.

**Causa**: la capa de texto de pdf.js son `<span>` posicionados en absoluto, y su orden en el DOM
es el del flujo de contenido del PDF, que no tiene por qué parecerse a lo que se ve. Cuando el
puntero cae en un **hueco** —el margen, el aire entre dos bloques, más allá del final de una línea—
el navegador resuelve el cursor por proximidad **en el DOM**, no en la página, y aterriza donde le
parece.

Medido sobre `tests/test-multipage.pdf`, queriendo un párrafo de **223** caracteres:

| caso | obtenido antes | después |
| --- | --- | --- |
| sobre el texto (control) | 222 | 222 |
| arranca en el margen izquierdo | **684** — ancla en la cabecera de la página | 222 |
| arranca fuera de la caja de la página | **684** | 222 |
| suelta 120 px a la derecha del final | **592** | 223 |

Los dos extremos estaban rotos, no solo el ancla.

**Lo que NO lo arregla**: el mecanismo `.endOfContent` del visor de pdf.js. Se implementó y se
midió: cero efecto en los cuatro casos. Ataca el desbordamiento hacia abajo al arrastrar fuera de
la página, no el anclaje. (`renderTextLayer`, que es lo que usa la app, no lo trae: es del visor.)

**Implementación**: `app/js/pdf-text-select.js`. La selección con ratón se lleva en la app, como ya
se hacía en táctil para el EPUB (`touch-select.js`): en cada extremo del arrastre se busca el span
**más cercano en la página** —la línea manda sobre la columna, de ahí el peso vertical—, se mete el
punto dentro de su rectángulo y ahí sí se le pide el cursor al navegador, que sobre texto acierta.
Si el punto cae fuera de toda página, se repliega a la más cercana. Lo instala `setupPdfSelection`.

Lo que se deja al navegador: el **doble y triple clic** (`e.detail >= 2`), que ya seleccionan
palabra y párrafo bien, y **todo el táctil**, donde la selección la hace el sistema.

**Tests** — `tests/pdf-selection.spec.ts` (4), los cuatro fallan sin el arreglo. Tres van
extremo a extremo sobre el PDF de prueba. El cuarto —el caso reportado: un hueco grande de aire
entre un bloque y el párrafo de abajo— va sobre un layout sintético montado dentro del
`#pdf-container` de verdad, porque un PDF de prueba corriente tiene los párrafos seguidos y no sabe
expresar ese hueco. El layout sintético necesita `z-index` alto: si no, `caretRangeFromPoint`
devuelve el texto de la biblioteca que hay debajo.

**De paso**: `ui/frame-rect.js` (TEC6) se había quedado fuera del precache del service worker. No
saltó al commitear porque `sw-precache.spec.ts` mira `git ls-files` y el fichero aún no estaba
seguido. Añadidos los dos módulos y subido `CACHE_NAME` a v116.

### TEC9 — Las ratings de la atenuación desaparecen a mitad de sesión · `S` · **✓ (2026-12-19)**

**Nadie las borraba: no habían llegado a existir.** La evidencia de partida («el runner las
encuentra a los 680 ms») era falsa. El runner esperaba con `page.waitForFunction(async …)`, y
Playwright no espera a la promesa del predicado: la toma por un valor verdadero y vuelve a la
primera. En los siete runs guardados de octubre a diciembre esa «espera» dura 96–265 ms también con
45 capítulos, menos de lo que tarda cualquier llamada al modelo. P4 acabó en 0 el 12-sep porque la
llamada falló o volvió sin puntuaciones; cuál de las dos no se puede saber, porque nada lo anotaba.

**Descartado, leyendo todo lo que toca el store `ratings`:** solo lo borra `DB.deleteConvo` (borrar
la conversación a mano); el sync y la copia de seguridad solo escriben (`put`); borrar un libro, la
limpieza de huérfanos y las migraciones de ids no lo tocan, y la clave es el id de la conversación,
no el del libro (no es un eco de TEC5). El volcado lee el store entero, sin filtrar por ids.

**Pero el síntoma que preocupaba sí era del producto**, por otras causas, y están arregladas: el
índice no se resaltaba aunque hubiera ratings, un fallo del modelo no se reintentaba ni se anotaba,
y una puntuación lenta se guardaba con el objetivo equivocado. Detalle en
[`CHANGELOG.md`](CHANGELOG.md) (2026-12-19) y pruebas en `tests/attenuation.spec.ts`.

**Queda por ver** en el próximo `npm run eval` (cuesta API): `meta.attenuation` trae ahora cuántas
ratings hay tras el índice, tras el mapa y al final, y los avisos de la app. Si vuelve a faltar,
dirá por qué; un `finish_reason: length` señalaría al tope de tokens, que en P4 (8 capítulos) es el
más justo de las baterías.

### TEC8 — Selección táctil propia en el PDF, con ajuste por líneas · **✓ (2026-08-20)** `L`

**Síntoma**: en móvil, subrayar tres líneas de un PDF era una lotería — «se pierde y empieza a
seleccionar mucho texto».

**Causa**: la selección táctil del PDF era **100 % nativa** (no había `user-select: none` en la
capa de texto para punteros gruesos), así que sufría el mismo defecto de raíz que TEC7 —el orden
de los spans en el DOM no es el de la página— pero por una vía que no controlábamos: **el arrastre
de un asa nativa no emite eventos táctiles a la página**, cosa ya medida y documentada en
`setupPdfSelection`, que por eso tuvo que recurrir a `selectionchange`.

**Lo que se descartó**: cualquier arreglo que conservara la selección nativa. Aunque acertara, no
es verificable —las asas nativas no se pueden accionar desde los tests— y corregir la selección
desde `selectionchange` es pelearse con el navegador en mitad del gesto.

**Decisión**: tomar el control, como ya se hacía en el EPUB. Dos diferencias que salen de cómo es
un PDF:

1. **Ajuste por líneas.** Dentro de la línea donde empiezas, precisión de carácter; al cruzarla,
   líneas **completas**. Con el dedo no se puede apuntar al carácter exacto tres líneas más abajo,
   y «tres líneas» es lo que se quiere subrayar. Los tiradores siguen afinando por caracteres
   después — gesto deliberado y con la selección ya a la vista.
2. **La selección no es un rango del DOM.** Justamente porque el orden del DOM no es el de la
   página, un `Range` de la línea A a la B se tragaría lo que hubiera entre medias. Se modela como
   un tramo sobre las líneas en orden **visual**, y el texto y los rectángulos se construyen
   recorriéndolo, con un rango **por span**. Encaja con el almacenamiento sin adaptador: el
   subrayado de PDF ya se guarda como rectángulos fraccionales, no como rango.

**Implementación**:

- `app/js/ui/selection-engine.js` — extraído de `touch-select.js`: capa de dibujo, tiradores,
  hit-test del agarre y utilidades de rango. Lo que **no** se extrajo es el gesto: el del EPUB
  compite con el pase de página y el toque en una imagen, el del PDF no, y un tronco común habría
  salido más enrevesado que las dos versiones. `draw`/`handlePoints`/`hitHandle` toman
  **rectángulos**, no un rango, precisamente por el punto 2.
- `app/js/pdf-touch-select.js` — el adaptador del PDF. Agrupa los spans en líneas por
  solapamiento vertical (no por `top` exacto: dentro de una línea conviven versalitas,
  superíndices y cambios de fuente, cada uno con su top).
- `touch-select.js` pasa a ser el adaptador del EPUB (317 → 216 líneas), sin cambio de conducta:
  `selection-geometry.spec.ts` sigue en verde.
- `highlights-ui.js` bifurca en `setupPdfSelection`. `pdfFractionalRects` delega en un
  `fractionalFromRects` nuevo, que es por donde entra la selección táctil.
- CSS: `@media (pointer: coarse)` desactiva la selección nativa en la capa de texto.

**Un detalle que costó un ciclo de tests**: al bifurcar quité el `touchend` del camino nativo, y
cayeron dos tests de `pdf.spec.ts`. Tenían razón: `isCoarsePointer()` mira el puntero **primario**,
así que un portátil con pantalla táctil (o un iPad con ratón) reporta puntero fino y entra por el
camino nativo **con gestos de dedo**. El `touchend` se queda ahí.

**Corregido el mismo día (reportado con captura)**: al desplazarse con la selección puesta, el
resaltado se quedaba clavado y la barra flotaba lejos de lo marcado. La capa se pinta en
coordenadas de **pantalla** (`position: fixed`) y solo se redibujaba al **redimensionar**; el PDF
vive en un contenedor con `overflow: auto`. Medido: 30 px de desplazamiento = 30 px de deriva,
exactamente. Ahora se redibuja al desplazar —una pasada por frame, `rafThrottle`— y la barra va
detrás. El EPUB tenía el mismo agujero latente en modo continuo y se ha tapado igual, con un
`onSelectionMove` nuevo en `epub-reader`. `positionTooltip` se parte en dos: `placeTooltip` coloca
con la barra ya medida, porque recolocarla en cada frame pasando por el `display`/`visibility`/rAF
la haría parpadear. Los rects GUARDADOS del subrayado son fraccionales sobre la página, así que
sobreviven al scroll solos: lo único que había que refrescar era el ancla de la barra.

**Tests** — `tests/pdf-touch-select.spec.ts` (4). El del ajuste por líneas se verificó
desactivando la regla: falla. Que estos tests puedan existir es parte del argumento — con las
asas nativas no se podía simular nada.

Se pierde: el menú del sistema en táctil (que aquí estorbaba, tapaba la barra) y la selección
nativa para lectores de pantalla.

### TEC9 — Auto-desplazamiento al seleccionar, umbrales del gesto, y una recursión escondida · **✓ (2026-08-20)** `M`

**1 · Auto-desplazamiento (PDF).** La selección NATIVA se desplazaba sola al llegar al borde; al
tomarle el control en TEC8 eso se perdió y no se repuso. Un párrafo que se sale por abajo quedaba
inseleccionable: el dedo llega al borde de la pantalla y ahí se acaba. Ahora, sostenido contra el
borde, el lector avanza solo —velocidad proporcional a lo dentro que esté el dedo en una banda de
64 px, tope de 16 px por frame— y la selección **sigue creciendo con el dedo quieto**, porque bajo
el mismo punto de pantalla hay texto nuevo en cada frame.

Al hacerlo salió un segundo defecto: al arrastrar más allá del final de la página, el punto ya caía
en la **página siguiente**, el span resuelto no estaba en el tramo y la selección dejaba de crecer
justo cuando el desplazamiento empezaba. Un subrayado de PDF se guarda contra **una** página, así
que el arrastre se clava a la suya: `cursorEnPagina` nuevo en `pdf-text-select.js`.

**2 · Umbrales del gesto (EPUB).** `MOVE_CANCEL` y `SWIPE_START` valían **10 los dos**, así que un
temblor de 11 px al posar el dedo cancelaba la pulsación larga **y** arrancaba a pasar página a la
vez: perdías la selección y encima se movía el libro. Ahora 12 y 18, con una franja muerta entre
medias — que es lo correcto: el dedo se ha movido un poco y todavía no se sabe qué quiere. Estaba
anotado desde TEC6 sin hacer.

**3 · Una recursión que llevaba ahí desde siempre.** `hideHighlightTooltip` suelta la selección
táctil, y la selección táctil avisa de que se ha soltado llamando a `hideHighlightTooltip`. Es un
ciclo. **Medido: 5047 llamadas anidadas en cada cierre de la barra**, hasta reventar la pila. No se
veía porque la llamada va dentro de un `try/catch` que se tragaba el `RangeError`: el síntoma no
era un error, eran 11 ms de trabajo inútil cada vez.

Apareció investigando dos tests de `pdf.spec.ts` que fallaban **solo bajo carga** de la suite
completa y pasaban aislados. Con el ciclo cortado dejaron de fallar, así que probablemente era la
causa. El ciclo existía igual en el camino del EPUB desde que se escribió `touch-select.js`.

El corte es no avisar cuando no hay nada que soltar. Se comprueba **en el aviso**, que es lo
observable, y no en el tiempo ni en la profundidad de pila.

**Tests** — `tests/pdf-touch-select.spec.ts` sube a 6 y `selection-geometry.spec.ts` a 5. Los tres
nuevos fallan sin su arreglo (el de umbrales, con `SWIPE_START` a 10, mueve el libro 13 px).

**Dos cosas que costaron un intento cada una en el test del borde**: las páginas del PDF de prueba
miden ~450 px, así que a tamaño normal una cabe entera en pantalla, el dedo en el borde ya alcanza
su última línea y no queda nada por descubrir — hace falta **zoom 2,6 y viewport bajo**. Y bajo
carga el cambio de modo puede re-renderizar la capa de texto y dejarla vacía un instante: la
medición espera a que haya algo que medir en vez de medir a ciegas.

### TEC3 — Arnés de medición de rendimiento del lector · **✓ (2026-08-19)** `S`
**Hecho:** [`tests/perf.spec.ts`](tests/perf.spec.ts) (`npm run perf`, etiqueta `@perf`, fuera de
`npm test`). Fixtures pesadas reales vía `npm run eval:fixtures` (Pro Git, 14 MB, 21 secciones
grandes; Constitución en PDF); sin ellas los tests se **saltan con instrucciones**, no fallan. Cada
medida se contrasta con un presupuesto y la corrida entera se vuelca a `test-results/perf.json`.

**Decisiones de medición que costaron un intento cada una** (documentadas en la cabecera del spec):
- El reloj vive **dentro del navegador**, desde el `change` del `<input type=file>` hasta que hay
  página pintada. Medir desde Playwright metía su propia latencia en la cifra.
- "Página pintada" en EPUB **no puede exigir texto**: la primera página de muchos EPUB es la portada,
  un SVG sin una letra. La señal es documento maquetado con altura real.
- Las **fronteras de sección se miden a propósito** (`rendition.display(href)` sobre 13 secciones del
  último 60 % del spine), no contando cruces al azar: con capítulos grandes, 30 pases cruzan una
  frontera o ninguna según dónde caiga el arranque → test intermitente.
- Los pases intra-capítulo se miden **tras entrar al cuerpo del libro**. Desde la portada solo se
  recorre el preliminar (cubierta, créditos, índice), secciones diminutas cuyo coste no lo vive nadie.
- El cambio de cuerpo de letra **no emite `relocated`** (el handler de `settings:changed` solo hace
  resize + re-inyección de tema). La señal de reflow terminado es el `scrollWidth` del documento:
  cambia y se estabiliza.
- **`Documents` no es valla, solo observación.** Medido con 140 pases: va de 1 a 5 con un único iframe
  enganchado y el heap plano → es retraso del GC en soltar documentos desenganchados, no una fuga.
  La valla es el heap.

**Primera medición (MacBook, 3 corridas estables) — y desmiente la hipótesis de TEC4:**

| Métrica | Medido | Presupuesto |
|---|---|---|
| `app.coldStart` | 140–265 ms | 600 |
| `epub.ttfp` (14 MB) | 640–870 ms | 2000 |
| `epub.turn.intra` p95 | 66–80 ms | 200 |
| **`epub.section.load` p95** | **477–584 ms** | 900 |
| `epub.locations` | ~2 200 ms | 6000 |
| `epub.typography` | ~55 ms | 500 |
| `epub.heap` | 10,6 MB | 30 MB |
| `pdf.ttfp` | ~410 ms | 1500 |
| `pdf.turn` p95 | ~67 ms | 250 |

**Lectura:** el diagnóstico cualitativo de TEC4 era correcto en la FORMA (entrar en sección nueva
cuesta ~7× un pase normal) pero **exagerado en la MAGNITUD**. Nada está roto: ni fuga de memoria, ni
arranque lento, ni el reflow tipográfico caro que se suponía, y las locations son 2 s, no los
"segundos de main thread" que se temían. **El único número con recorrido real es `section.load`.**
Los presupuestos son valla anti-regresión, no objetivo: que pasen no significa que esté bien, sino
que no ha empeorado.

---

_TEC12–TEC18 salen de una auditoría de capacidades del navegador (2026-10-07). Los números son de
carga fría sobre `bookreader-2h5.pages.dev` con la caché HTTP desactivada
(`performance.getEntriesByType('resource')`, `decodedBodySize`/`transferSize`) y del recuento de
`ASSETS` en [`sw.js`](app/sw.js) a `v181`. El soporte de cada API está leído de
`@mdn/browser-compat-data@8.1.4`, no de memoria._

### TEC12 — El lector no retiene la pantalla encendida · **✓ (2026-12-19)** `S` · **bug**

**Hecho** (ver CHANGELOG): [`ui/wake-lock.js`](app/js/ui/wake-lock.js) pide el bloqueo al abrir un
EPUB o un PDF, lo suelta al cerrarlo y lo vuelve a pedir al volver a primer plano. Tests en
[`tests/wake-lock.spec.ts`](tests/wake-lock.spec.ts). **Falta** verlo en un móvil real.

### TEC13 — Un trabajo que termina con la app cerrada no deja señal · **✓ en escritorio (2026-12-19)** `S`

**Hecho** (ver CHANGELOG): [`ai/job-badge.js`](app/js/ai/job-badge.js) suma 1 al badge de las tarjetas
pendientes cuando un trabajo termina con la página oculta, y lo quita al volver.

**Lo que el badge no cubre: el móvil**, que era el caso de partida. Chrome de Android no tiene
`setAppBadge` (`@mdn/browser-compat-data@8.1.4`) e iOS solo lo enseña con el
[permiso de notificaciones](https://webkit.org/blog/14112/badging-for-home-screen-web-apps/)
concedido, que no pedimos. Y si el sistema mata la página antes de que acabe, el trabajo se pierde:
vive en la página, no guarda lo parcial y hay que generarlo de nuevo. Cubrir el móvil exige
`showNotification` desde el service worker con permiso, pedido al arrancar el trabajo y no al abrir la
app; y para que el trabajo sobreviva, sacarlo de la página. Las dos son decisiones aparte.

### TEC14 — El precache son 5,95 MB y desactiva el lazy-load por formato · **✓ (2026-12-19)** `M`

**Hecho** (ver [CHANGELOG](CHANGELOG.md)): el service worker guarda al instalar solo el shell; las
librerías van por grupos (`LIBRERIAS` en [`sw.js`](app/sw.js)) a la caché permanente
`bookreader-static` la primera vez que hacen falta, pedidas por
[`js/vendor-cache.js`](app/js/vendor-cache.js).

| Primera visita en frío, sin abrir un libro | Antes | Objetivo | Después |
|---|---|---|---|
| Bytes servidos | 10,54 MB | ≤ 4,2 MB | **3,48 MB** |
| Con gzip | 3,73 MB | ≤ 1,5 MB | **1,34 MB** |
| Respuestas con cuerpo | 393 | — | 196 |
| De ellas, librerías | 39 (4,03 MB) | 0 | **0** |

Lo mide y lo vigila `tests/sw-niveles.spec.ts`. Los 5,95 MB del título eran el tamaño de la lista en
la `v181`, no lo que salía por la red: los módulos propios se bajaban dos veces (página y worker).

**Lo que sigue sin cubrirse:**
- Sin red, la primera fórmula o el primer diagrama de un dispositivo que nunca ha pintado ninguno se
  ve como texto o código. «Preparar para sin conexión» lo evita.
- Importar el primer libro sin red exige haber instalado la app o haber abierto antes uno del mismo
  formato.

### TEC20 — Auditoría del procesado por libro (`tools/br-audit`) · `S` · **✓ hecho 2026-11-03 (en el workspace)**

> **Entregado.** `~/workspace/tools/br-audit` (sobre el cliente de `tools/br-mcp`). Por libro: `get_toc`,
> `read_chapter` de 200 palabras desde la mitad del capítulo más largo del cuerpo, y `search_book` con la
> palabra larga más rara de ese trozo como sonda: así la sonda sale del propio libro y no se elige a ojo.
> Materia auxiliar = título **exacto** de final (`Index`, `Notes`, `Glossary`, `Bibliografía`…) o de
> delante (`Contents`, `Table of Contents`, `Contents at a Glance`…). Va a ~1 llamada/s porque el token
> admite 60/min; reintenta los 503 pasajeros del Worker. `--only <estantería>`, `--book <texto>`,
> `--json <fichero>`; sale 1 si algún libro incumple.
>
> **Línea base (2026-11-03, 58 libros, 5.189.270 palabras, 3,5 min):** texto 57/58 (falta *Data Mesh*),
> mapa 45/57, materia auxiliar <5 % 48/57, sonda con hit del cuerpo en el top 5 56/57. Incumplen 22:
> 13 sin mapa (los PDF del pipeline: MEAE ×8, Platzi ×3, Kryterion ×2 → PDF7), 9 con materia auxiliar
> ≥5 % (Protocols 22,2 %, AI Agents 16,7 %, Agentic GraphRAG 13,1 %, SRE with AIOps 10,5 %, Building
> AI-Powered Products 10,1 %, DDIA 7,5 %, SRE 2nd 7,4 %, Incas 7,1 %, Building Applications 6,2 % → IA11)
> y 1 sin texto. **El síntoma de IA11 sale solo en la sonda:** en *SRE 2nd*, «infrastructure» devuelve
> los 5 primeros resultados del `Index` y ninguno del cuerpo.
>
> Lo de abajo es la especificación original.

**El caso.** «¿Este libro está listo para que un agente lo consulte?» se contesta hoy a mano, y cuesta 2-3
llamadas por libro: medir la biblioteca entera me llevó **114 llamadas** el 2026-11-02.

**Criterio, con evidencia detrás** (medido sobre 57 libros): texto troceado (`get_toc` con `words>0`), mapa
con ≥3 capítulos y títulos, materia final <5 %, y coste de una pasada completa (`ceil(words/6000)` llamadas
de `read_chapter`). Estado de hoy: 56/57 con texto, 44 con mapa utilizable, 4 con basura >7 %.

**Diseño.** Script en `~/workspace/tools/br-audit` (hermano de `tools/br-mcp`, mismo `.env`): por libro,
`get_toc` + `search_book` de un término sonda + `read_chapter` del capítulo 2; tabla por pantalla (palabras,
capítulos, capítulo máximo, % materia final, llamadas por pasada) y `--only <estantería>` para auditar una
parte. Sale != 0 si algún libro incumple, para poder encadenarlo.

**Lo que falta.** Una sonda por libro (el término que se sabe que existe: hoy lo elijo a ojo) y decidir si
el umbral de materia final es 5 % u 8 % — con los datos de arriba, 8 % dejaría *SRE 2nd* (7,4 %) fuera del
aviso.

**Fuera, a propósito.** No comprueba la calidad de extracción (columnas, guiones de corte): eso se ve
leyendo un pasaje, no contando palabras.
