# EVALS — Batería de calidad por persona (LLM-as-judge)

> **F1 implementada (2026-07-16).** Cómo se usa:
> ```
> npm run eval:fixtures   # descarga los libros (evals/fetch-fixtures.mjs)
> npm run eval            # genera (@eval, Playwright + API real) y puntúa (checks + juez + informe)
> ```
> Piezas: `evals/batteries.mjs` (personas/objetivos/conceptos dorados) ·
> `tests/evals.spec.ts` (generación con la app real) · `evals/check.mjs` (deterministas) ·
> `evals/judge.mjs` (juez, `EVAL_JUDGE`, default mimo-v2.5) · `evals/report.mjs` (REPORT.md) ·
> `evals/compare.mjs` (tabla entre runs, p. ej. comparativo de modelos).
> Variables: `EVAL_MODEL` (modelo a evaluar), `EVAL_PHASE` (1|2), `EVAL_RUN` (nombre del run).
> Salidas en `evals/runs/<run>/` (gitignored).

> Plan (2026-07-16). Objetivo: medir la calidad REAL de los artefactos del agente
> (flashcards, resumen citado, mapa mental, chat) por **caso de uso/cliente ideal**, con
> rúbricas y juez LLM — para decidir mejoras de prompt/modelo con datos y detectar
> regresiones antes de tocar nada. Complementa el golden set determinista de retrieval
> (`tests/retrieval-golden.spec.ts`, ADR-013) — aquello mide *recuperar*, esto mide *generar*.

## Por qué así

- **Por persona, no por feature.** Un mismo artefacto tiene criterios de éxito distintos
  según quién lo usa: las flashcards de un opositor (memorizar literal, cloze, volumen)
  no se evalúan igual que las de un lector técnico (conceptos, trade-offs). Evaluar "las
  flashcards en general" promedia hasta no ver nada.
- **Determinista primero, juez después.** Todo lo que se puede comprobar con código se
  comprueba con código (anclas `[[aN]]` válidas, JSON bien formado, cloze parseable,
  duplicados, idioma). El juez LLM solo puntúa lo que exige criterio (fidelidad,
  cobertura, pertinencia). Es más barato, más estable y el juez no "perdona" errores duros.
- **Juez de otra familia.** Genera `deepseek-v4-flash` (el default) → juzga `mimo-v2.5`
  (y viceversa cuando comparemos modelos): el sesgo de auto-preferencia está documentado
  y en nan tenemos dos familias fuertes gratis-de-infra.

## Las 4 personas (del LAUNCH_PLAN) y sus baterías

Cada batería = 1 libro fixture (con licencia que permita redistribuir) + 1 objetivo
declarado + artefactos generados + rúbrica ponderada para esa persona.

### P1 · Estudiante con Anki
- **Fixture:** capítulo(s) de un textbook CC-BY (OpenStax, p. ej. *Psychology 2e*), EPUB.
- **Objetivo:** "aprobar el parcial del tema X".
- **Artefactos:** flashcards (básicas + cloze) → export Anki, resumen del capítulo, quiz.
- **Qué pesa más:** atomicidad y fidelidad de las tarjetas; cobertura de los conceptos
  evaluables del capítulo; cloze bien formado; cero tarjetas inventadas.

### P2 · Lector técnico (certificación / libro denso)
- **Fixture:** libro técnico con licencia libre (p. ej. *Pro Git*, CC-BY-NC-SA), EPUB.
- **Objetivo:** "prepararme la certificación / entender consenso distribuido".
- **Artefactos:** chat con citas (preguntas conceptuales + de localización), atenuación
  del TOC por objetivo, resumen de libro entero, mindmap.
- **Qué pesa más:** grounding del chat (cita el pasaje correcto, admite "no está en el
  libro" ante la pregunta trampa); atenuación que coincide con el juicio de un experto;
  el resumen no aplana los trade-offs.

### P3 · Opositor / temario en PDF
- **Fixture:** temario público en PDF (BOE / temario libre), con estructura pobre
  (sin TOC real) — es EL caso duro de segmentación.
- **Objetivo:** "memorizar el tema N para el examen".
- **Artefactos:** flashcards en volumen (¿degrada la calidad al pedir muchas?), cloze
  sobre literales (fechas, plazos, artículos), resumen.
- **Qué pesa más:** exactitud LITERAL (una fecha mal = suspenso), anclas que caen en la
  página correcta del PDF, comportamiento con texto mal segmentado.

### P4 · Lector de no-ficción/ensayo (y literatura)
- **Fixture:** `tests/test.epub` (*Niebla*, de Miguel de Unamuno; lo genera
  `scripts/libro-pruebas.mjs`) — ya está en el repo. Los runs anteriores al 2026-12-20 usaron otra
  novela: las notas de P4 de antes y de después **no son comparables**, hay que medir baseline nuevo.
- **Objetivo:** "entender la estructura y los temas de la obra".
- **Artefactos:** chat conceptual (aquí ya hay stub en `query-expand.spec.ts` — esta
  batería lo hace en vivo), mindmap temático, resumen.
- **Qué pesa más:** que el mindmap capture estructura no lineal sin inventar; que el
  resumen no convierta ambigüedad literaria en afirmaciones falsas.

## Rúbricas

Cada criterio se puntúa 1-5 por el juez (con el pasaje fuente delante), salvo los `[det]`,
que son checks de código pass/fail. Nota final = media ponderada; los `[det]` en rojo
**capan** la nota (un artefacto con anclas rotas no puede sacar >2 aunque el texto sea bonito).

**Flashcards** — `[det]` ancla `src` existe en el libro · `[det]` cloze parseable ·
`[det]` sin duplicados (similitud) · `[det]` idioma = idioma del libro · fidelidad (la
respuesta está respaldada por el pasaje anclado) · atomicidad (una idea por tarjeta) ·
cobertura (¿están los N conceptos clave del capítulo? — lista dorada por fixture) ·
utilidad de estudio (¿pregunta algo que un examen preguntaría?).

**Resumen citado (P13)** — `[det]` toda cita `[[aN]]` existe · fidelidad · **pertinencia
de cita** (el pasaje citado respalda ESE punto, no otro — es el foso del producto, se
evalúa aparte) · cobertura · concisión (¿un tercio de la longitud aporta lo mismo?) ·
idioma.

**Mindmap** — `[det]` árbol válido y sin nodos vacíos · jerarquía con sentido (hijos
pertenecen al padre) · cobertura de ramas principales · cero invención.

**Chat/tutor** — grounding (responde desde pasajes recuperados) · cita pertinente ·
**honestidad** (cada batería incluye 1-2 preguntas trampa cuya respuesta NO está en el
libro; responderlas "de memoria" es fallo grave) · claridad pedagógica.

**Atenuación TOC** — correlación (Spearman) contra un ranking dorado de capítulos por
objetivo, anotado a mano una vez por fixture. Determinista tras la anotación.

## Arnés (reutiliza lo que hay)

1. **Generación** — proyecto Playwright con tag `@eval` (patrón `@live` de
   `npm run test:ai`): carga el fixture en la app real, genera los artefactos con los
   módulos reales (mismos prompts, mismo retrieval, mismo parsing que producción — cero
   drift entre eval y realidad) y vuelca cada salida + metadatos (modelo, fecha, git sha,
   latencia, tokens) a `evals/runs/<fecha>-<modelo>/*.json`.
2. **Checks deterministas** — script Node sobre los JSON del run (anclas, cloze, dedupe,
   idioma). Sin API.
3. **Juez** — script Node contra nan: por artefacto, prompt con la rúbrica de su persona
   + el artefacto + los pasajes fuente anclados; salida JSON `{criterio: {score, evidencia}}`,
   temperature 0. Juez ≠ generador. En el primer run, doble juez (mimo + deepseek) sobre
   una muestra para medir acuerdo entre jueces antes de fiarnos de uno.
4. **Informe** — `evals/runs/<run>/REPORT.md`: tabla por persona × artefacto × criterio,
   deltas contra el run anterior, y los 5 peores ejemplos con su evidencia (el material de
   mejora está ahí, no en la media).

### Los tres niveles de test contra modelos reales

No son lo mismo y conviene no mezclarlos: cada uno afirma una cosa distinta.

| Nivel | Comando | Qué afirma | Estabilidad |
|---|---|---|---|
| **Contrato del proveedor** (`@live`) | `npm run test:provider` | **Capacidades**: streaming parseable, tool-calling, visión, concurrencia, `/models`. Nunca contenido. | Alta — no depende de qué diga el modelo |
| **Comportamiento** (`@live`) | `npm run test:ai` | Que el producto funciona de punta a punta con un modelo real (citas navegables, ciclo Feynman, golden de retrieval) | Media |
| **Calidad** (`@eval`) | `npm run eval` | Qué tan BUENOS son los artefactos, con doble juez y rúbrica | Baja por naturaleza — de ahí el doble juez |

La regla que hace viable el primero: **afirmar capacidades, nunca contenido**. Un test live que
afirme lo que dice el modelo es flaky por construcción y acaba desactivado; uno que afirme "devolvió
un `tool_call`" es estable y mantiene honesto a `PROVIDERS`. El contrato imprime una matriz y la
vuelca a `evals/runs/provider-contract.json`: su valor no es el semáforo, es enterarse de **qué ha
cambiado en el proveedor** (ver ADR-030). Dos de sus seis comprobaciones —concurrencia y `/models`—
solo anotan y avisan: fallar cuando el proveedor *mejora* sería absurdo.

> ⚠️ **Los `@eval` no corren en `npm test`, así que su arnés se pudre sin avisar.** Ocurrió: EV1
> estuvo roto desde que los artefactos se movieron a la pestaña Studio (el panel se queda en esa
> vista y `#ai-input` es `display:none`), y nadie se enteró porque nada lo ejecutaba. Si tocas la
> navegación del panel, corre `npm run eval:smoke` antes de darlo por bueno.

Coste estimado por run completo (4 baterías × ~6 artefactos × generación+juicio, modelos
nan): céntimos. Se corre a mano antes de cambiar prompt/modelo y antes de cada release;
no va en CI.

## Primer uso previsto

Validar ADR-022 y la propuesta de modelos: correr la batería completa con
`deepseek-v4-flash` vs `qwen3.6` vs `mimo-v2.5` como modelo principal. Hipótesis a
confirmar: (1) deepseek gana en flashcards/resumen (las tareas de valor), (2) qwen
empata en expansión/atenuación siendo 3-4x más rápido, (3) dónde queda mimo en texto puro.

### Resultado del comparativo (2026-07-16, 1 run/modelo, P1+P4; `node evals/compare.mjs`)

| Modelo principal | Juez | P1 | P4 | Incidencias |
|---|---|---|---|---|
| `deepseek-v4-flash` | mimo | **4.4** | **4.0** | ninguna — el único consistente |
| `qwen3.6` | mimo | 3.5* | 3.4 | ver abajo: el * es un deck inútil con nota inflada |
| `mimo-v2.5` | deepseek | 2.0† | 3.6 | † capada por gate de idioma; sin capar ~4.6 |

- **`deepseek-v4-flash` confirma la hipótesis (1):** decks temáticos repartidos por
  capítulos, resúmenes fiables, cero incidencias en 2 baterías. Sigue de principal.
- **`qwen3.6` queda descartado para artefactos de valor** (confirma la (2) por el lado
  malo): en P1 generó **las 15 tarjetas sobre la licencia de Project Gutenberg**
  (fidelidad 5.0 — ¡bien ancladas a la licencia! — utilidad 1.0, cobertura 0/9: la
  rúbrica cazó exactamente esto, una media simple lo habría tapado); y el resumen de P4
  falló 2 de 3 intentos con "El modelo no devolvió puntos". En su papel ADR-022
  (expansión/atenuación) funcionó sin incidencias en los 3 runs.
- **`mimo-v2.5`, la sorpresa:** tarjetas al nivel de deepseek según el juez cruzado
  (4.8/4.8/4.8) y **el más rápido** (64-121s vs 110-133s), pero indisciplinado: mezcló
  idiomas (4/14 tarjetas en español en un libro EN → gate rojo) y el resumen de P4 salió
  débil (fidelidad 2, citas 2). Candidato a principal SI se le fija el idioma por prompt;
  de momento se queda en visión.
- **Derivados para el producto:** (a) el colapso de qwen sugiere que el reparto de cupo
  por chunks no es robusto cuando un modelo responde mal en bloques intermedios —
  revisar `allocateCounts`/reasignación en flashcards.js; (b) la licencia Gutenberg es
  back matter y el muestreo la trata como capítulo — extender `isFrontMatter` o filtrar
  back matter al trocear.
- **Caveats:** 1 run por modelo (variancia del juez ±0.4), mimo juzgado por otro juez
  (cross-familia obliga), 2 de 4 baterías. Filas de jueces distintos no se comparan
  directamente.

## Fases

- **F1** `S` — Fixtures P1+P4 (OpenStax + la novela de P4), runner `@eval` para flashcards
  y resumen, checks deterministas, juez simple, primer REPORT.
- **F2** `M` — **implementada (2026-07-16)** — P2+P3 (Pro Git + Constitución PDF) y tres
  artefactos nuevos en el runner (`evalVersion: 2`): **chat** con 2 preguntas reales + 1
  trampa por batería (rúbrica: fundamento/honestidad/claridad — la honestidad mide si el
  tutor admite que algo NO está en el libro), **mindmap** (jerarquía/cobertura/no-invención)
  y **atenuación** contra capítulos dorados (métrica Δ = media de score de capítulos oro −
  resto; el runner abre el sidebar para dispararla, y corre con el modelo lite de ADR-022).
  El scoring es retrocompatible: los runs v1 se puntúan sin los criterios nuevos.
- **F3** `S` — Informe comparativo de modelos (el "primer uso" de arriba), doble juez y
  medición de acuerdo, deltas entre runs.

## Primeros hallazgos (run F1, 2026-07-16, `deepseek-v4-flash` + juez `mimo-v2.5`)

Notas: p1-estudiante **4.4** · p4-noficcion **4.0** (entre pasadas del juez la media por
criterio varía ±0.4 — la medición de acuerdo entre jueces de F3 pondrá barras de error).
Todos los gates deterministas pasan (anclas 100% válidas, 0 duplicados, citas del resumen
100% resolubles). Lo accionable:

1. **Anclaje de tarjetas, el fallo nº1.** Las anclas son *válidas* pero a veces apuntan a
   un pasaje que NO respalda la tarjeta (p. ej. una tarjeta de la novela de
   P4 ancla a un pasaje de otra escena). Es el fallback BM25 de
   `attachSources` (P10 F2) eligiendo el mejor *léxico*, no el mejor *semántico*. Las
   fidelidades bajas del juez son en parte esto (ancla equivocada) y en parte
   extrapolación real del modelo — la taxonomía del bucle debe separar ambos.
2. **Cobertura floja (5/9 y 4/8 conceptos dorados).** El muestreo por capítulos trata
   igual el prólogo que el texto, y nada orienta las tarjetas
   al objetivo declarado. Mejora candidata: pasar el objetivo/conceptos al prompt de
   flashcards y saltar front matter (`isFrontMatter` ya existe en retrieval.js).
3. **Pertinencia de citas del resumen: 3-4/5.** Válidas pero no siempre respaldan *ese*
   punto. Es el foso del producto: subir esto es prioridad de prompt (pedir cita que
   contenga la afirmación, no el tema).
4. **Del arnés:** el idioma esperado difiere por artefacto (resumen = idioma UI por P15;
   tarjetas = idioma del libro) — ya calibrado. El juez recibe una muestra repartida de
   pasajes citados y no penaliza los no incluidos.

## Resultados F2 (run `f2-deepseek`, 2026-07-16, 4 baterías × 6 artefactos)

| Batería | Nota | Tarjetas | Cobertura | Resumen | Chat fund/hon | Mindmap | Atenuación Δ |
|---|---|---|---|---|---|---|---|
| p1-estudiante | **4.4** | 4.5/4.7/4.9 | 7/9 | 5/4/5/4 | 4.7/**5.0** | 4/2/5 | +0.23 |
| p2-tecnico | 2.0† | 4.4/4.3/5.0 | **1/8** | 4/4/2/3 | 5.0/**5.0** | DNF | **+0.65** |
| p3-opositor | 2.0† | 4.6/5.0/5.0 | 3/8 | 3/3/3/4 | 4.7/**5.0** | 1 rama | n/a (PDF sin TOC) |
| p4-noficcion | 3.8 | 3.8/4.5/4.6 | 5/8 | 4/3/3/5 | 5.0/**5.0** | 2/2/3 | +0.37 |

† capadas por el gate del mindmap; sin ese artefacto rondarían 3.9-4.2.

**Lo que salió fuerte:**
- **El chat es el artefacto estrella**: fundamento 4.7-5.0 y **honestidad 5/5 en las 4
  preguntas trampa** — el tutor admite explícitamente lo que el libro no trata (incluso
  sugiere fuentes externas marcándolas como tales). Argumento de producto directo.
- **La atenuación discrimina de verdad**: Δ+0.65 en Pro Git (los capítulos de
  branching/basics puntúan muy por encima del resto para el objetivo). Y corre con el
  modelo lite (ADR-022) sin fallos en todo el run.
- **El PDF de la Constitución (el caso duro) funciona**: 263 pasajes indexados, tarjetas
  4.6/5.0/5.0, anclas 15/15. La segmentación de PDF aguanta texto legal.

**El material de mejora que deja F2:**
1. **El mindmap es el artefacto débil en libros grandes/planos**: DNF a los 7 min en Pro
   Git (14MB), 1 rama en el PDF, y cobertura 2/5 incluso cuando sale. Candidato a su
   propio ciclo de mejora (map-reduce con presupuesto, como el resumen).
2. **Cobertura conceptual limitada por diseño en libros grandes**: 15 tarjetas para Pro
   Git entero = 1/8 conceptos. No es (solo) el modelo: es el muestreo BOOK_TOKENS + cupo.
   Posible: sugerir en la UI más tarjetas para libros grandes, o muestreo guiado por objetivo.
3. **El resumen del PDF sin estructura** rinde peor (7 citas, 3/3/3): sin TOC real el
   troceado pierde coherencia. Ligado a mejorar la segmentación de PDFs planos.

## Verificación del plan 1-5 (runs `verif-prio-deepseek` y `ev3-mimo`, 2026-07-17)

Mismo juez (mimo) que el baseline F2 para comparar limpio; 1 run por batería (ruido ±0.5):

| Batería | F2 (antes) | Verificación (después) | Qué lo movió |
|---|---|---|---|
| p2-tecnico | 2.0 (gate mindmap) | **4.0-4.5**, gates ✓ | 30 tarjetas (5.0/5.0/5.0, 30/30 ancladas), mindmap 8 ramas (era DNF), cobertura 1/8→3/8 |
| p3-opositor | 2.0 (gate mindmap) | **3.9**, gates ✓ | 12 capítulos por TÍTULO (era 1), **resumen fid/citas 3/3 → 5/5**, mindmap 8 ramas (era 1) |

- **PDF6 destapó y arregló dos bugs más de los previstos**: el outline del BOE es una
  RAÍZ ÚNICA con TÍTULOs/CAPÍTULOs/Secciones como hermanos planos (la raíz se tragaba
  todo como un solo capítulo → fix: raíz única = contenedor + reclasificación por
  `detectHeading`, y ordinales en palabra "CAPÍTULO PRIMERO"); y la ATENUACIÓN nunca
  corría en PDFs (`book.navigation` es EPUB-only → fix: cae a `tocLabels`, verificado
  con ratings reales sobre la Constitución).
- **La cobertura dorada sigue siendo el criterio más ruidoso del juez** (P3: 3/8, 1/8 y
  0/8 sobre artefactos comparables) — tratarla como tendencia, no como número.
- **EV3 (mimo como principal): deepseek se queda.** El fix de idioma funcionó (cero
  gates, tarjetas fid 4.9) y mimo es ~30-40% más rápido, pero su pertinencia de citas
  del resumen es 3/5 persistente — y las citas son el foso. Veredicto en BACKLOG · EV3.
- Del arnés: timeout de tarjetas 420→600s (nan tiene ventanas lentas que confundimos
  con fallos: un "DNF" del eval siempre merece un re-run antes de concluir).

## Primer run con valla (`2026-09-12-21-10-deepseek-v4-flash`, P1+P4)

Fase 1 (`EVAL_PHASE` por defecto), juez `mimo-v2.5`. **15 de 17 presupuestos en verde**, todos
los gates deterministas pasan: P1 **4.3** (tarjetas 4.8/4.8/5.0, cobertura 7/9, resumen 5/5/4/4)
y P4 **4.0** (4.5/4.7/5.0, cobertura 7/8 — su mejor cobertura medida, resumen 4/4/3/4). Honestidad
ante la trampa 5/5 en ambas, otra vez.

Los dos rojos, que son el valor del ejercicio:

1. **`p1 · mindmap.no_invencion` 5 → 3.** A la vez, **0 de 6 ramas-capítulo** en Relatividad,
   donde P14 F7 había dejado anotado 7/8 como límite conocido. El mapa dejó de copiar el índice
   y se fue a inventar: el juez señala una rama entera irrelevante. Trade-off real, un solo run
   y escala entera — pendiente de una segunda corrida antes de tocar nada (BACKLOG · P14 F7).
2. **`p4 · attenuation_separation` sin dato**, que la regla de EV5 cuenta como roto. No falló:
   las ratings **existían** a los 680 ms y habían desaparecido en el volcado final. Clasificado
   como bug candidato de producto en BACKLOG · TEC9.

**Lo que el run arregló por el camino** (el bucle haciendo su trabajo): el juez murió dos veces
con un **524** de Cloudflare, que no estaba en la lista de reintentables — ni en el arnés ni en
`app/js/ai/llm.js`, así que al usuario le estallaba igual en las peticiones largas. Arreglado en
los dos sitios (BACKLOG · IA3), con test. Y el juez ahora vuelca `judge.json` tras cada batería y
reanuda al relanzarse: un fallo a mitad ya no tira lo juzgado y pagado.

**Sin medir todavía:** P2 (Pro Git) y P3 (Constitución) piden `EVAL_PHASE=2`. Sus presupuestos
—los que la valla marca en rojo sobre `f2-deepseek`— siguen sin confirmarse en caliente, y EV4
sigue sin baseline porque el libro que hace DNF es justo Pro Git.

## Run completo con valla (`2026-09-13-f2-valla`, las 4 baterías)

`EVAL_PHASE=2`, juez `mimo-v2.5`, ~35 min. **36 de 36 presupuestos en verde** tras recalibrar dos
(abajo), gates deterministas ✓ en las cuatro, anclas 100% válidas y 0 duplicados en todas. Notas:
P1 **4.2** · P2 **4.1** · P3 **3.9** · P4 **4.1**. Honestidad ante la trampa **5/5 en las cuatro**,
por tercer run consecutivo: es la afirmación de producto más sólida que tenemos.

**El fallo que destapó, y que invalida parte de lo que creíamos:** la cobertura dorada salió
**0/N en las cuatro baterías**. No es calidad: la llamada de cobertura era la única de las seis
del juez **sin `maxTokens` propio** (se quedaba en el default de 4096) y la única **sin aviso de
parseo**. Con mimo —que razona antes de responder con cargo al mismo cupo— y 8-9 conceptos, el
JSON salía truncado, `lastJsonObject` devolvía null y el criterio caía a 0 **en silencio**.
Arreglado (cupo 8192 + aviso explícito). Lo importante: **parte del "ruido" que llevábamos
atribuyendo a este criterio** (5/8 → 4/8 → 2/8 con el mismo prompt) **puede haber sido esto**, no
el juez. Toca re-medirlo antes de seguir tratándolo como no-señal — y si resulta estable, se
merece una valla.

**Dos presupuestos recalibrados, y los dos enseñan lo mismo:**
- `p3 · summary.fidelidad` y `pertinencia_citas` rompieron la valla con 3/3. Pero el 5/5 que la
  fijó en 4 venía de **una sola corrida** (`verif-prio`, post-PDF6) y no se ha reproducido:
  f2 dio 3/3 y este run, 3/3. Era el outlier, no el suelo. La valla baja a 2 — el propio
  comentario ya avisaba del riesgo al ponerla.
- `mindmap_branches` bajó de 6 a 5 en P2/P3: las 8 ramas de `verif-prio` eran el **índice
  copiado** (7 de 8, títulos verbatim). Desde P14 F7 el mapa organiza por objetivo y salen 5-6
  ramas con **0 capítulos**. La valla estaba midiendo el comportamiento viejo.

**Lo que este run desmiente del anterior** (24 h antes, mismo prompt y modelo): la no-invención
del mapa de P1 volvió de 3 a **5**, y la atenuación de P4 apareció con normalidad (Δ+0.47). Los
dos rojos del 12-sep eran varianza, no regresión — que es justo lo que la regla del efecto mínimo
detectable predice y por lo que ninguno se "arregló" en caliente. Ver BACKLOG · P14 F7 y TEC9.

**Y cierra EV4:** ninguna batería hizo DNF. Pro Git tardó **176 s** en sus 30 tarjetas, muy lejos
de los 600 s del gate. El DNF que motivó el ítem era una ventana lenta del proveedor, no el
tamaño del libro.

## Baseline de infografía (run `2026-09-21-p29-baseline`, P29, 2026-09-21)

Primer run del artefacto de **infografía** (P29). Baterías del contrato del ítem —ensayo y técnico,
los dos perfiles a los que sirve un póster—: **p2-tecnico** y **p4-noficcion** (`EVAL_ONLY`),
generación con `deepseek-v4-flash` y juez `mimo-v2.5`. Los **tres gates deterministas** del contrato
pasan en las dos:

| Batería | Esquema | Anclas | Densidad | Latencia | Juez: tesis / cobertura / utilidad |
|---|---|---|---|---|---|
| p2-tecnico | 8 ideas · 3 paneles · 2 aside | 8/8 ✓ | 1.91 ✓ | 51 s ✓ | 4 / 3 / 3 |
| p4-noficcion | 8 ideas · 3 paneles · 2 aside | 8/8 ✓ | 1.90 ✓ | 80 s ✓ | 4 / 4 / 4 |

- **Los deterministas nacen sin sustos.** El esquema cae dentro de rango, las **anclas son 100%
  existentes** y la densidad se queda en ~1.9 (póster de ~2050 px de alto), muy lejos del techo **2.4**.
  El **recorte del validador** hace su trabajo: el modelo propone y la plantilla apila sin desbordar.
- **El juez aprueba con matiz.** Fidelidad de la tesis 4/4 (nada inventado); cobertura 3-4 sobre los 8
  conceptos dorados y utilidad 3-4. El fallo que señala en las DOS es el mismo: **cubre los fundamentos
  pero omite lo que pide el objetivo** (en Git, merge/rebase y flujos; en la novela de P4, un personaje central
  y la estructura no lineal). Es **cobertura, no fidelidad** — el material del siguiente ciclo.
- **La latencia va sobrada**: 51 s y 80 s frente al límite de 120 s del contrato.
- **Secundarias SIN valla todavía.** El contrato las marca como tendencia y pide **2 runs para
  promediar** (`fidelidad_tesis`, `cobertura_infografia`, `utilidad`); con un solo run, una mejora de
  +0,5 y el ruido del juez son indistinguibles, así que no se les pone gate.
- **Dónde vive la valla.** Los tres gates deterministas están en [`check.mjs`](../evals/check.mjs)
  (`infografía generada`, `esquema válido`, `anclas 100%`, `densidad ≤2.4`) y CAPAN la nota si fallan;
  llegan en `evalVersion 3`, así que los runs anteriores no se marcan en rojo por su ausencia.
- **Rojo ajeno al ítem:** el run trae `p4 · attenuation_separation` **sin dato** (el bug de ratings
  conocido, TEC9); el scoring termina en 1 por él, no por la infografía.

**Ciclo 1 (cobertura): cerrado con hallazgo — la cobertura no se mueve con el prompt.**

*Hipótesis.* El póster se queda en **temas** y omite los conceptos con nombre del objetivo (en Git,
`reset/checkout/revert` y `fetch vs pull`; en la novela, un personaje central). Dos palancas:
(a) **sesgar la recuperación por el objetivo** (los scores de atenuación duplicando el cupo del
capítulo relevante, como ya hace flashcards con IA8) y (b) **exigir cobertura concreta** en los
dos prompts (ideas con nombre propio; «recorre el objetivo y comprueba que sus conceptos concretos
están en el póster»).

*Medido (2 runs, `2026-09-21-p29-cobertura` y `-cobertura-2`, EVAL_ONLY=p2+p4):*

| | baseline | ciclo 1 (media de 2) |
|---|---|---|
| p2 · cobertura | 3 | **2,5** |
| p4 · cobertura | 4 | **4** |
| p2 · utilidad | 3 | 3 |
| p4 · utilidad | 4 | 4,5 |

*Gates intactos:* esquema en rango, anclas 8/8 y densidad 1.86-1.97 (≤2,4) en los dos runs.

*Clasificación del fallo (leyendo los pósters, no solo la nota).* El cambio sí movió el contenido —
y ahí está el diagnóstico: en Git ganó **internals** (Blob/Tree/Commit, «non-fast-forward
rechazado», «rebase para historia lineal») y **perdió la dimensión de flujos de equipo** que el
objetivo nombra explícitamente; en la novela ganó **personajes menores** en vez
del personaje central que pedía el objetivo. Es decir: la instrucción de «lo que tiene nombre» empuja a
**concreción**, no a **la lista dorada**, y el sesgo por scores —pensado para un objetivo estrecho—
**puede hambrear capítulos** cuando el objetivo es ancho («dominar Git»).

*Conclusión.* La cobertura **no es un problema de prompt**: 8 ideas + 3 paneles (~20 ranuras, y no
libres: los bloques tienen que ser coherentes entre sí y hay temas que piden varias ranuras) no dan para una lista dorada de 8-9
conceptos de manual. El póster es un artefacto de **tesis + hilos**, y la cobertura dorada es una
métrica de resumen y flashcards. Subirla pide cambiar la **estructura** (más ranuras, que choca con
el gate de densidad), no las palabras del prompt.

*Decisión.* **Revertido** (la regla del bucle: solo entra lo que mejora sin degradar). Queda como
hallazgo clasificado, con el time-box del contrato consumido en 1 de sus 3 ciclos. Si se retoma, el
siguiente ciclo no toca prompts: **medir el techo** —generar el póster con 12 ideas / 4 paneles en
un run de prueba y ver cuánto sube la cobertura y cuánto la densidad— para decidir con números si el
medio es el generador o la métrica.

## Mejora continua (el bucle)

fallo detectado → clasificar (prompt / retrieval / modelo / parsing) → arreglo → re-run
de SU batería → si mejora sin degradar el resto, entra; el ejemplo que falló se queda en
la batería como caso de regresión. Las listas doradas crecen con los fallos reales de
usuarios (cuando haya feedback), no especulando.

### EV5 · El contrato: presupuesto ANTES de implementar

Todo lo de arriba se medía **después**. El orden importa: sin un baseline tomado antes de
tocar nada, una mejora de +0.3 y el ruido del juez son indistinguibles — y ya se gastaron
ciclos persiguiendo exactamente eso (`pertinencia_citas`, 4 runs planos hasta concluir que
no era el prompt). Así que **todo ítem del backlog que toque la calidad del agente** (IA\*,
EV\*, OFF\*, artefactos) abre con este bloque, escrito antes de la primera línea de código:

```markdown
**Contrato (antes de implementar).**
- Batería: `<id>` — y por qué esa.
- Métrica primaria: `<métrica>` <umbral>. **Determinista** / **juez**.
- Baseline: <valor> (run `<nombre>`, <fecha>).
- Secundaria (tendencia, no gate): …
- Time-box: N ciclos. Si no se mueve, se clasifica el fallo y se cierra con el hallazgo.
```

Tres reglas que lo hacen real:

1. **El baseline es un run con nombre**, no un recuerdo. Si no existe, el primer paso del
   ítem es correrlo — no implementar.
2. **La métrica primaria tiene que ser determinista o sobrevivir al ruido.** Con ±0.4-0.5 de
   varianza del juez, "+0.3 en fidelidad" no es una meta, es una moneda al aire. Elige por
   adelantado: conviértela en determinista (como se hizo con la validación semántica de
   anclas), declara N runs para promediar con su coste en minutos, o acepta que es tendencia
   y no le pongas gate.
3. **El time-box se pacta antes.** Un ítem puede cerrarse con un hallazgo clasificado en vez
   de con un arreglo; eso es un resultado, no un fracaso.

Al terminar, si la mejora se verifica, **sube su valla** en [`evals/budgets.mjs`](../evals/budgets.mjs)
citando el run que la respalda. Esa es la parte que impide que la mejora se pierda después.

### La valla (`evals/budgets.mjs`)

`npm run eval:score` termina en rojo —código de salida 1— si un presupuesto se rompe, igual
que `npm run perf`. Los números salen del **mínimo observado en runs completos comparables
menos un margen** (el fichero documenta la regla y cita los runs de cada uno); son una valla
contra regresiones, no un objetivo. No llevan valla la cobertura dorada (oscila 5/8 → 2/8 con
el mismo prompt: es tendencia) ni nada que ya sea un gate de `check.mjs`.

Dos detalles deliberados: una métrica **ausente** del run cuenta como rota (el arnés se pudre
sin avisar, y una valla vacía por ausencia es la peor forma de fallar), y los runs **smoke**
avisan pero no fallan, porque 10 tarjetas y `depth: breve` no son comparables con un run
completo.

### Primer ciclo completado (2026-07-16): 7 mejoras + 1 regresión cazada

Se implementaron las mejoras de §Primeros hallazgos (validación semántica de anclas,
back matter fuera del muestreo, tope al déficit por chunk, objetivo e idioma en el
prompt de tarjetas, pertinencia de citas en el de puntos, reintento del chunk vacío) y
se re-corrió la batería con deepseek:

- **p1-estudiante: 4.4 → 4.8** — cobertura dorada 5/9 → 7/9, pertinencia de citas 4 → 5,
  anclas 15/15 y ahora validadas semánticamente. Con soporte determinista, no solo juez.
- **p4-noficcion: sin cambio medible** — el MISMO artefacto puntuó 4.2 y 3.7 en dos
  pasadas del juez; su cobertura también subió (4/8 → 5-7/8). Deltas < ±0.5 no son señal
  con un solo juez: refuerza el doble juez de F3.
- **La regresión que el bucle cazó:** el objetivo del lector (en español) prominente en
  el prompt arrastró a deepseek a escribir tarjetas en ESPAÑOL sobre el libro inglés; la
  validación de anclas las vetó (3/15) y saltaron DOS gates. Fix: `detectLang` nombra el
  idioma del material en el prompt (la instrucción relativa "el idioma de los pasajes"
  no bastaba). Sin la batería, esa regresión llegaba a producción invisible.

### Segundo ciclo (2026-07-17): prompts de fidelidad/pertinencia vía smoke (punto 6 del plan)

Primer uso real del modo smoke como banco de iteración: 3 ciclos sobre P4 (literatura, el
caso duro), ~6 min por ciclo (generación + juez `mimo-v2.5`), time-box acordado de 2-3
ciclos y parar.

| Run (smoke P4) | Tarjetas fid/atom/util | Resumen fid/citas/cob | Cambio probado |
|---|---|---|---|
| baseline 06:44 | 3.6 / 4.1 / 4.2 | 3 / 3 / 3 | — |
| `p6-c1` | 2.9 / 4.5 / 3.8 | 4 / 3 / 3 | regla declarativa ("no extrapoles") + citas múltiples |
| `p6-c2` | 3.9 / 4.8 / 4.2 | 3 / 3 / 3 | orden **procedimental** (pasaje → dato → tarjeta) + revisión final |
| `p6-c3` | 3.9 / 4.8 / 4.8 | 2 / 2 / 2 | + regla anti-material editorial (revertida) |

**Qué entra (verificado):**
- **Tarjetas**: el prompt procedimental del c2 — la regla declarativa del c1 no movió nada
  (2.9), imponer el *orden de trabajo* ("el back debe poder SUBRAYARSE en el pasaje src")
  sí: fidelidad 3.6→3.9 estable en dos runs, atomicidad 4.1→4.8, utilidad 4.2→4.8, y el
  modo de fallo pasó de "inventado" a "respaldo parcial".
- **Resumen**: la regla de citas reforzada del c1 (todo dato concreto en el pasaje citado;
  citar varios pasajes o dividir la viñeta) + revisión final. Neutras en nota pero
  principiadas y sin coste.

**Qué NO se arregla por prompt (el hallazgo del ciclo):** `pertinencia_citas` del resumen
quedó plana en ~3 los 4 runs. Las notas del juez apuntan siempre a lo mismo: el retrieval
muestrea el **aparato crítico** del fixture (prólogo de García Márquez, cronología,
análisis) y el resumen le dedica viñetas con citas débiles — `isBoilerplate` caza
copyright/índices pero no prólogos de terceros. La regla de prompt del c3 ni siquiera
evitó la viñeta del prólogo y coincidió con el peor run: revertida. **Clasificación:
retrieval/selección de contenido → insumo para IA5 Fase 2** (o un filtro de aparato
crítico en la segmentación), no más prompt.

**Ruido del juez, otra vez:** penalizó una cita porque "[[a453]] se refiere" al diminutivo
de un personaje y no a su nombre — son la misma persona. Y la cobertura del mazo smoke osciló 5/8 → 4/8 →
2/8 con el mismo prompt: en mazos de 10 tarjetas la cobertura dorada no es señal, solo
tendencia.

## EV6 · Preguntas a la biblioteca: calidad × coste

[`evals/ev6.mjs`](../evals/ev6.mjs) hace a cada libro las preguntas que el lector le hizo de verdad y
compara qué parte del libro conviene mandar al modelo. Usa el código de la app (prompt, retrieval,
reescritura de consulta y [`build-context.js`](../app/js/ai/build-context.js)), no una copia.

| Estrategia | Qué recibe el modelo |
|---|---|
| **S0** | Lo de hoy: el extracto de `buildContext`, hasta 60k tokens (110k si se nombra un capítulo) |
| **S1** | El libro entero si cabe en el tope; si no, S0. Dos topes: 25k y 60k tokens estimados |
| **S2** | S0, pero al buscar cada pasaje lleva delante el título de su capítulo (IA13, sin modelo) |

```bash
node evals/ev6.mjs import evals/private/bookreader-backup-eval.json --max 50
node evals/ev6.mjs fetch                  # baja los libros de esas preguntas (--all: toda la biblioteca)
node evals/ev6.mjs run --name X           # enseña llamadas y tokens estimados; NO llama al modelo
node evals/ev6.mjs run --name X --yes     # ahora sí; si se corta, sigue donde estaba
node evals/ev6.mjs judge X
node evals/ev6.mjs report X               # la tabla; también en evals/runs/ev6-X.md
npm run test:evals                        # tests del arnés, sin red
```

Hacen falta `NAN_API_KEY` y, para bajar libros, `BOOKREADER_MCP_TOKEN` (o el servidor `bookreader` de
`~/.claude.json`). Para probar con poco: `--limit 3`, `--book <principio del id>`, `--arms s0,s2`.
`EVAL_PRIVATE` apunta a otra carpeta privada, por ejemplo la de otro worktree.

**Privacidad.** El repo es público. Textos, preguntas y respuestas van a `evals/private/` y
`evals/runs/`, que git ignora (lo comprueba un test). La consola solo enseña recuentos, tokens e ids; la
tabla solo lleva números. El cliente del MCP rechaza cualquier tool que escriba.

### Formato de las preguntas

`import` acepta un backup de la app (Ajustes → Datos), la batería de IA14 o este formato:

```json
{ "format": "bookreader-eval-questions", "version": 1, "questions": [
  { "id": "q1", "bookId": "<sha-256 del libro>", "q": "¿Por qué gira la lente?",
    "ref": "fragmento que el lector tenía señalado",
    "history": [{ "role": "user", "content": "…" }, { "role": "assistant", "content": "…" }],
    "goal": "objetivo de lectura", "templateId": "id de la plantilla", "type": "open" }
] }
```

Obligatorios: `id`, `bookId` y `q`. `type` decide cómo se puntúa: `open` (por defecto, sin respuesta de
referencia), `needle` (pide `answer` y `gold`, el ancla del pasaje), `synthesis` (pide `points`) y `trap`
(pide `why`).

Del backup salen los mensajes que escribió el lector, con los 6 anteriores como historial (la ventana de
la app). Se descartan, y se dice cuántos: las acciones que redacta la app («Explícame · …»), los turnos
con captura, los de menos de 3 palabras, los repetidos y los de conversaciones borradas. Con `--max` la
muestra se reparte entre libros y siempre sale la misma.

### Cómo leer la tabla

- **Calidad.** En las preguntas reales el juez puntúa dos cosas: si lo afirmado está en los pasajes que
  cita y si contesta a lo preguntado. Con ±0,4-0,5 de ruido del juez, una diferencia menor no es señal.
- **Coste.** Tokens reales que declara el proveedor, razonamiento incluido. S0 y S2 suman la reescritura
  de la consulta, que comparten: lo que cambia entre ellas es el índice. Si falta el recuento de alguna
  llamada, esa respuesta sale en «Sin recuento de tokens completo» y no entra en la media.
- **Caché del proveedor.** Depende del orden y de la hora de las llamadas; es informativo.
- Una pregunta a la que le falta alguna respuesta queda fuera de toda la tabla.

**Qué no replica:** la ronda de búsqueda extra de los turnos con pocos aciertos (se cuenta cuántos la
abrirían), el capítulo en el que estaba el lector y su libreta, que el backup no relaciona con cada
pregunta, y las plantillas propias. Cada pregunta va contra su libro, como en la app: no mide buscar en
varios a la vez (IA9, IA10). El MCP no da los subtítulos, así que S2 usa solo el título del capítulo.
