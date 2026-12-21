# Plan de distribución de BookReader: 90 días

*Escrito: 28-nov-2026 · Horizonte: 28-nov-2026 → 26-feb-2027 · Desarrolla
[`docs/EXPERIMENTO-DISTRIBUCION.md`](../EXPERIMENTO-DISTRIBUCION.md), no lo sustituye.*

Convención: **[supuesto]** marca lo que no está medido. **[umbral]** marca un número que se fija
antes de empezar para poder decidir; no es un dato. Fuentes al final, con fecha.

## 1. Pregunta

La del experimento, sin cambios: *¿cuál es el primer canal que produce señal medible de que
BookReader llega a gente, con el menor coste en horas?*

**Supuesto de métrica (bloqueo 4 del experimento, lo decide Luis):** durante los 90 días se mide
**llegar a gente** (indexación → clics → altas en la lista de espera de Plus → primer mazo). No se
mide cobrar: Plus no está lanzado y Polar sigue en simulado. Si Luis decide medir cobro, este plan no
vale y hay que reescribir los días 29-90.

## 2. Lo que he comprobado hoy y cambia el punto de partida

| Hecho (28-nov-2026) | Cómo | Qué cambia |
|---|---|---|
| Cloudflare responde **403** a GPTBot, ClaudeBot y **PerplexityBot**, y **200** a OAI-SearchBot, Claude-SearchBot, ChatGPT-User, Claude-User, Perplexity-User, Googlebot y Bingbot. | `curl -A <UA>` contra `/` y `/samples/` | La búsqueda de ChatGPT y de Claude **ya puede** leer el sitio; lo cerrado es el entrenamiento y el índice de Perplexity. H3 está menos bloqueada de lo que dice el experimento. **[supuesto]** Cloudflare verifica bots por IP; mi prueba solo cambia el User-Agent. |
| No hay verificación de Search Console visible: ni TXT en `raiatech.com` ni en `bookreader.raiatech.com`, ni fichero ni meta en el repo. | `dig TXT`, `grep` | Puede estar verificada por otro método que no veo. Si no lo está, **ninguna métrica primaria existe todavía**. |
| No hay baliza de Cloudflare Web Analytics en el HTML del repo. | `grep cloudflareinsights` | Puede estar inyectada desde el panel de Pages. Hay que mirarlo, no suponerlo. |
| La lista de espera de Plus ya existe (`/api/waitlist`, tabla `waitlist` en D1) y el Worker cuenta sus filas (`usage()`). El MCP escribe `{mcp:'call', tools}` en Workers Logs (sin decir qué token). | `workers/sync/src/index.js:188,710`, `mcp.js:423` | Ya hay dos métricas de servidor sin telemetría de lectura: **altas** = filas nuevas en `waitlist`; **uso del MCP** = líneas `mcp:'call'`. |
| El índice del catálogo tiene título, autor, idioma, clase LoC y año de nacimiento del autor. **No hay sinopsis ni materia.** Reparto: 35.393 obras en inglés y 2.776 en español. | `assets/muestra/catalogo*.json` | Una página por obra hecha solo con el índice sería una copia de la ficha de Gutenberg o Elejandría. Ver §4. |
| `/samples/` se titula «Four books, free to read» aunque la landing ofrece el catálogo entero. | `curl /samples/` | No se toca durante el experimento (congelado). Se anota para el día 29. |

## 3. Hipótesis

Se mantienen H1 (indexación), H2 (utilidad) y H3 (citación) del experimento. Hay una sola
corrección, la de H3: el acceso para citar ya está abierto para ChatGPT y Claude (§2). Por eso H3
**no** necesita tocar `robots.txt` para probarse. Se mide por los referentes `chatgpt.com` y
`claude.ai` en Cloudflare Web Analytics.

## 4. Un único canal primario los días 1-30: búsqueda orgánica de Google

**Por qué este canal y no otro:**

1. **Es el único que se lee sin telemetría de producto y sin cookies.** Search Console da
   indexación, impresiones, clics y posición por URL.
2. **Su activo ya existe:** el catálogo, las guías de ayuda y las landings `/anki/` y `/privacy/`.
   No hay que crear audiencia antes.
3. **Los otros canales están descartados por dato o por decisión.** X en español queda fuera por
   decisión. HN y PH, por el experimento §7. Los directorios de MCP traen máquinas, no personas: un
   operador midió en sus logs «zero human signups» en semanas (r/mcp, ago-2026). La IA como canal
   de referencia es pequeña frente al buscador: Claude envió el 0,8 % del tráfico de referencia de
   chatbots y ChatGPT el 95,1 % (BrightEdge, sep-2026). Además, la IA ya puede leer el sitio (§2),
   así que no hace falta trabajar ese canal aparte.

**Riesgo principal, con fuente: publicar páginas en lote.** En 2026 hay dos casos documentados con
Search Console:

- Un directorio de 13.493 páginas: 6 % indexado y 3 clics en tres meses. Otro de 17 páginas
  comprobadas a mano: todas indexadas y 61 clics en diez semanas (CapitalSEO, 26-oct-2026).
- 262 páginas publicadas de golpe: indexadas al 100 % y desindexadas hasta quedar 1 entre 1,5 y
  2 meses después (Atastic, 1-jun-2026).

Google lanzó actualizaciones de spam en junio y en agosto de 2026, y la de agosto castigó contenido
programático a escala (GSQi, 31-ago-2026).

**Por eso este plan corrige dos cosas del experimento:**

- **Lotes de 10, no de 200-500.** Un lote nuevo solo sale si el anterior tiene ≥ 80 % de URLs
  indexadas a 60 días (la regla de CapitalSEO). Cada página lleva datos que solo BookReader reúne
  (plantilla en [`PLANTILLA-OBRA.md`](PLANTILLA-OBRA.md)).
- **Dos páginas de utilidad, no cinco.** El experimento estima 6-10 h por página. Cinco páginas son
  30-50 h y no caben en una semana de 6-10 h. Las dos elegidas son las de SERP más abierta (§6).

## 5. Calendario (semanas de sábado a viernes; día 0 = sáb 28-nov-2026)

| Semana | Fechas | Trabajo (≈ h) | Éxito al cerrar la semana (todo legible sin telemetría) |
|---|---|---|---|
| S1 | 28-nov → 4-dic | Verificar Search Console (dominio `raiatech.com`, TXT) y enviar `sitemap.xml`. Ver si Cloudflare Web Analytics está activo. Credenciales de Umami para el baseline de 90 días. Escribir la decisión de `robots.txt` (recomendación: **no tocarlo**, §2). Escribir la línea base. (5-6 h) | Search Console verificado = sí. Sitemap «Correcto». Línea base escrita: URLs indexadas de las 38, impresiones y clics de 28 días, filas de `waitlist`, llamadas MCP/semana. Decisión de `robots.txt` en `DECISIONS.md`. |
| S2 | 5 → 11-dic | Plantilla y script de páginas por obra. **Lote 0: 10 obras** (5 EN y 5 ES) elegidas por demanda pública (§6). Luis revisa el 100 % del texto libre. (7-9 h) | 10/10 pasan el checklist. 10 URLs en el sitemap con indexación solicitada. |
| S3 | 12 → 18-dic | Página de utilidad 1, «Connect Claude or ChatGPT to your ebook library», y su par ES. Probada en 3 dispositivos. (8-10 h) | 2 URLs publicadas. **[umbral]** ≥ 5 de las 10 del lote 0 en estado «Rastreada» o «Indexada». |
| S4 | 19 → 25-dic | Página de utilidad 2, «EPUB to flashcards», y su par ES. **[supuesto]** semana de Navidad: si hay < 6 h, sale solo la EN. (6-10 h) | 2 URLs publicadas. **[umbral]** ≥ 1 impresión en ≥ 5 de las 14 URLs nuevas. |
| **Día 28** | **sáb 26-dic** | `medir-semana` + la tabla del §7. (1 h) | Una fila de la tabla elegida y escrita en `docs/marketing/semanas/`. |
| S5-S8 | 27-dic → 22-ene | La acción de la fila elegida (§7). Sin lotes nuevos: el lote 0 aún no cumple 60 días. | Lo que fije la fila. |
| **Día 56** | **sáb 23-ene** | Releer la indexación del lote 0: los desindexados de Atastic cayeron a los 1,5-2 meses. | **[umbral]** El lote 0 conserva ≥ 80 % de lo que tenía indexado el día 28. |
| S9-S13 | 23-ene → 26-feb | Si el lote 0 tiene ≥ 80 % indexado a 60 días (**3-feb**), sale el lote 1 de 10. Después de una fila 4 con activación, se decide la fecha de Plus. | Día 90 (**vie 26-feb**): informe con la tabla aplicada dos veces. |

Cada semana cierra con `medir-semana` el viernes: 10 líneas, unos 20 minutos.

## 6. Consultas y SERP reales (buscado el 28-nov-2026)

| Consulta | Qué hay arriba | Lectura |
|---|---|---|
| `read epub in browser` (EN) | 10/10 son lectores web de un solo uso: epub.tools, quireapps, onlineepubreader, epubreader.net y otros. | Saturada de clones. **No se ataca.** |
| `leer epub online` (ES) | Lo mismo: epub.tools/es, Aspose, mv.tools, epub.to. | **No se ataca.** |
| `epub reader MCP server Claude` (EN) | Solo repos de GitHub (ownbook, co-reading-mcp, claude-reader, lyceum), fichas de lobehub y un hilo de r/ClaudeAI que pide justo esto. Ningún producto alojado con página propia. | **Utilidad 1.** Hueco real. Volumen: sin dato público. |
| `crear flashcards de un libro epub` (ES) | MyMap, VitalSource de 2019-2020, pypi, YouTube. Resultados débiles y viejos. | **Utilidad 2 (ES).** La versión EN (`make flashcards from epub book`) tiene más competencia: pypi, apps y GitHub. |
| `Niebla Unamuno leer online` (ES, obra) | Google Books, PDF de uchile, cultodepapel, archive.org, Gutenberg (3.442 descargas en 30 días), textos.info y **Elejandría**, que es una fuente propia. | Hay demanda, pero la página compite con sus propias fuentes. Solo entra con datos propios (plantilla). |

**Cómo se mide la demanda de una obra.** En inglés y en Gutenberg ES: «Downloads in the last 30
days» de la ficha pública de Gutenberg. En Elejandría: **sin dato público**, así que se mira la SERP
a mano. No hay volumen de búsqueda público sin cuenta de Keyword Planner: **sin dato público**.

## 7. Tabla de decisión del día 28 (sáb 26-dic-2026)

Se lee por orden y vale la primera fila que se cumpla. Las cuatro cubren el embudo entero: cada una
es el primer punto donde se rompe. «Nuevas» = las 14 URLs de S2-S4. **[umbral]** en todas las cifras.

| # | Resultado | Cómo se lee | Acción en los días 29-60 |
|---|---|---|---|
| 1 | **No hay indexación:** < 50 % de las URLs nuevas indexadas | Search Console → Páginas, e Inspección de URL | El problema es la autoridad del dominio. **Cero páginas nuevas.** Una respuesta por semana en el hilo o comunidad donde la página de utilidad responde una pregunta abierta (r/ClaudeAI, r/Anki), firmada y con el enlace como respuesta, no como anuncio. Formato: quién eres y qué hiciste en una línea («he hecho un lector que conecta tus EPUB con Claude, pregúntame lo que quieras»), la respuesta concreta y el enlace a la guía al final. Se mide con los dominios que enlazan en Search Console → Enlaces. |
| 2 | **Indexación sin clics:** ≥ 50 % indexadas y < 5 clics en total | Search Console → Rendimiento, filtrado por las 14 URLs | Si hay impresiones, el problema es la consulta: se reescriben título y meta de las URLs con posición media entre 4 y 20 y se relee a los 14 días. Por encima del 3, en móvil, apenas se hace clic. **[supuesto]** El umbral sale de un resumen de charlas de YC sin fuente por cifra (@irabukht en X, 27-nov-2026). Si no hay impresiones, el problema es la demanda: el lote 1 se elige solo con obras de ≥ 1.000 descargas/30 días en Gutenberg. |
| 3 | **Clics sin altas:** ≥ 5 clics y 0 filas nuevas en `waitlist` y 0 visitas a `/app/` con esas páginas como referente | Search Console más Umami (página → `/app/`) más el contador del Worker | El problema es la página o la propuesta. Se cambia **solo el CTA** de las dos páginas de utilidad y se compara su paso a `/app/` con el de la home. Sin páginas nuevas. |
| 4 | **Hay altas:** ≥ 1 fila nueva en `waitlist` o ≥ 1 entrada en `/app/` desde una página nueva | Lo mismo, más el embudo `brTrack` (primer mazo) | Si hay primer mazo, el canal funciona: lote 1 en cuanto cumpla la regla del 80 % y fecha de Plus. Si no hay primer mazo, el problema es el primer minuto del producto: **se para el marketing** y se trabaja el onboarding. |

Ninguna fila se arregla añadiendo agentes.

**Única excepción a «sin telemetría de producto»:** el «primer mazo» de la fila 4 sale del embudo
`brTrack` de Umami. Es un evento agregado, sin cookies y sin contenido, pero es un evento del
producto. Las filas 1-3 y la condición «hay altas» de la fila 4 se leen solo con Search Console,
Cloudflare, Umami (páginas vistas) y el contador de `waitlist`. Si Luis no quiere usar eventos, la
fila 4 se decide solo con las altas.

## 8. Reparto de agentes

**Un solo loop de agente** (Claude Code en el repo) con tres skills que se cargan cuando hacen
falta: [`campaign-brief`](skills/campaign-brief/SKILL.md),
[`page-por-obra`](skills/page-por-obra/SKILL.md) y [`medir-semana`](skills/medir-semana/SKILL.md).
Todo lo que es contar o comprobar va **en código** y el agente solo lee el resultado (40× más barato
y 13× más rápido, LangChain). Los dos scripts aún no existen: `scripts/paginas-obra.mjs` y
`scripts/medir-semana.mjs`, especificados en sus skills.

**Subagentes: ninguno.** Estos son los candidatos que descarto y por qué:

| Candidato | ¿Cumple 1, 2 o 3? | Decisión |
|---|---|---|
| Un agente por canal (SEO, comunidad, X) | No. Es un departamento. | Prohibido. Además, solo hay un canal activo. |
| Un generador por página, en paralelo | Cumpliría la 2, pero cada página es una plantilla que rellena código. El texto libre (≤ 80 palabras × 10 obras) cabe de sobra en un contexto. | Skill más script. El paralelismo da +1-5 puntos a 3,8× el coste (arXiv 2611.33893). |
| Revisor de voz de marca | Podría cumplir la 3: «rellena todos los campos» choca con «déjalo vacío si no hay fuente». | Se resuelve con orden en la skill (primero datos, después texto, después lint). El modelo solo corrige el 53-75 % de los fallos de marca (Marketing-Bench), así que **Luis lee el 100 % del texto libre**: unas 800 palabras por lote, unos 10 minutos. Solo se abre un revisor aparte si dos lotes seguidos tienen > 2 fallos de voz que el lint no vio. Eso es la condición 1, medida. |
| Analista semanal | No: es aritmética sobre dos APIs. | Script más skill de 10 líneas. |
| Supervisor que coordina | No. | Prohibido. Lo que funciona es verificar las costuras (Vals AI), y eso lo hace el checklist ejecutable: enlaces que responden 200, `hreflang` en pares, presencia en el sitemap, canonical. |

**Aprobación humana: por lote, no por acción.** La aprobación acción por acción deja pasar el 40,4 %
del overreach y se habitúa (arXiv 2608.27443, 2606.22721). El agente no publica: abre un PR con el
lote y el informe del checklist, y Luis hace un solo merge por lote.

## 9. Lo que NO se hace en estos 90 días

- Usar X como motor de adquisición. Sigue como prueba de vida.
- Show HN, Product Hunt o publicidad pagada.
- Atacar «epub gratis» o «leer epub online». La primera es la SERP de los piratas; la segunda está
  saturada (§6).
- Publicar más de 10 páginas por obra por lote, o un lote nuevo antes de que el anterior tenga 80 %
  indexado a 60 días.
- Publicar texto generado sin que Luis lo haya leído, o marcado `AggregateRating` con valoraciones
  ajenas.
- Tocar el precio, la landing, `/samples/` o `robots.txt` entre el 5-dic y el 26-dic: la única
  variable es la superficie publicada.
- Alta en directorios de MCP antes del día 29. Atraen bots, no personas (§4). Después, como señal y
  no como canal.
- Añadir telemetría de lectura o leer contenido cifrado para medir.
- Un «departamento» de agentes o un supervisor (§8).

## 10. Primera acción de 30 minutos (hoy, 28-nov)

**Verificar `raiatech.com` como propiedad de dominio en Search Console y enviar el sitemap.**

1. search.google.com/search-console → Añadir propiedad → **Dominio** → `raiatech.com` → copiar el
   TXT.
2. Cloudflare → DNS de `raiatech.com` → registro TXT en `@` con ese valor → Verificar.
3. Sitemaps → `https://bookreader.raiatech.com/sitemap.xml` → Enviar.
4. Inspección de URL de `https://bookreader.raiatech.com/` → anotar «indexada sí/no» en
   `docs/marketing/semanas/2026-11-28.md`. Es la primera línea de la línea base.

Hasta que esto esté hecho, ninguna cifra de este plan se puede leer.

## Fuentes

- CapitalSEO, *Programmatic SEO Case Study: 13,493 Pages, Almost No Clicks*, 26-oct-2026: https://capitalseo.ca/programmatic-seo-case-study
- Atastic, *262 Programmatic SEO Pages Built, Indexed, and De-Indexed*, 1-jun-2026: https://atastic.com/case-studies/programmatic-seo-case-study
- Glenn Gabe (GSQi), *Google's August 2026 Spam Update*, 31-ago-2026: https://www.gsqi.com/marketing-blog/august-2026-google-spam-update-case-studies/
- The Next Web / BrightEdge, *ChatGPT now sends 95.1% of AI referral traffic*, 24-sep-2026: https://thenextweb.com/news/chatgpt-ai-referral-traffic-95-percent-brightedge
- r/mcp, comparativa de directorios MCP con comentario de logs de servidor, ago-2026: https://www.reddit.com/r/mcp/comments/1vwwa42/
- Competencia (distribución observada; cifras de conversión: **sin dato público**):
  - **Readest:** lanzamientos en r/opensource (ene-2025) y r/macapps (feb-2025), tiendas de apps y GitHub; 26.342 estrellas el 16-nov-2026 (+596 desde el 30-oct): https://opensourcesoftware.ai/projects/readest
  - **Readwise:** afiliados con un 33 % de comisión de una vez, invitaciones que alargan la prueba 30 días y regalo de 3 meses por 30 $: https://docs.readwise.io/affiliates, https://readwise.io/invite, https://readwise.io/gift
  - **Kavita:** un post de «development update» por versión mayor en r/selfhosted (jul-2025, ene-2026) y fichas en directorios de self-hosting: https://selfhost.directory/project/kavita
  - **Thorium:** Microsoft Store como canal recomendado en Windows y el respaldo institucional de EDRLab, sin ánimo de lucro: https://thoriumreader.com/en/download
- SERP del §6: búsquedas del 28-nov-2026 con geolocalización US/en y ES/es.
- Evidencia sobre agentes: la del encargo (Vals AI 9-oct-2026; arXiv 2604.02460, 2611.33893,
  2608.27443, 2606.22721, 2611.32012; LangChain 13-sep-2026). No la he vuelto a verificar.
