# Backlog — BookReader

Prefijo: BR
Siguiente código: BR-67
Quirón: bookreader, biblioteca-lista-para-agentes, cobrar-plus-y-pro, distribucion-bookreader-90-dias
Norma: docs/backlog-y-features.md del repo quiron

Lo pendiente, y nada más. Lo hecho antes del 27-dic-2026 está en [`BACKLOG-HISTORICO.md`](BACKLOG-HISTORICO.md), con su
identificador de siempre; lo entregado, en [`CHANGELOG.md`](CHANGELOG.md). Referencia:
[`AGENTS.md`](AGENTS.md) (guía), [`DESIGN.md`](DESIGN.md) (diseño), [`templates.md`](templates.md)
(plantillas de libreta).

Cada ficha conserva en `Contexto:` el texto antiguo de lo que queda por hacer. Un identificador viejo
(`P42`, `IA9`…) se busca en [Códigos antiguos](#códigos-antiguos).

**Leyenda esfuerzo:** S < 0.5d · M ~1d · L ~2–3d.

## En curso

## En revisión

### BR-65 · La web no enseña cubiertas de editorial

- Estado: En revisión
- Hecha cuando: en producción, ni la web ni la ayuda sirven cubiertas de editorial.
- Esfuerzo: M

Tareas:
- [x] BR-65.1 Borrar las cubiertas sin uso y dibujar las del perfil de pruebas (2027-01-02)
- [x] BR-65.2 Rehacer las capturas de la ayuda con libros de dominio público (2027-01-02)

Registro:
- 2027-01-02 · En revisión · PR hecho · claude (worker)

Contexto:

El perfil público de cada lector queda fuera: enseña la portada que la app saca de sus libros, y por decisión del 2027-01-02 se queda como está.

### BR-66 · La torre de la portada se recorre arriba y abajo, y cada lomo es un libro

- Estado: En revisión
- Hecha cuando: en producción, la torre se gira y se sube con ratón, dedo («Explorar») y teclado sin atrapar el scroll de la página; cualquier lomo que se toca abre la obra que dice; el buscador lleva a su sitio; y en un equipo y un móvil reales va a 60 y a 30 fps o más.
- Esfuerzo: M

Tareas:
- [x] BR-66.1 Arrastre en cualquier dirección con inercia y topes, teclado y «Explorar» en el móvil (2027-01-02)
- [x] BR-66.2 Cada sitio lleva una obra, los títulos llegan por bloques y el buscador va a su sitio (2027-01-02)
- [x] BR-66.3 Barra de altura, y el titular se aparta al arrastrar (2027-01-02)
- [ ] BR-66.4 Desplegar y medir los fotogramas en un equipo y un móvil reales
- [ ] BR-66.5 Menos detalle en aparatos flojos: hoy solo baja la resolución; quitar sombras y baldas lejanas cuando ya no baste

Registro:
- 2027-01-02 · En revisión · Luis ve la torre y pide publicarla; rematada y en PR, sin fusionar · claude (worker)

Contexto:
Cómo era: 47.710 lomos, pero solo los 2.789 de la primera tanda (4.272 en inglés) respondían hasta que alguien buscaba, y
arrastrar solo giraba. Aquí no hay GPU, así que los fotogramas por segundo están sin comprobar.

## Bloqueada

### BR-1 · Decidir con datos cuánto texto del libro recibe el agente

- Estado: Bloqueada (Luis: exportar la copia de la app a Drive y decir si la comparación aún interesa)
- Hecha cuando: la comparación S0/S1/S2 tiene resultado escrito en `docs/EVALS.md` con las preguntas reales, y dice qué estrategia se queda.
- Esfuerzo: M
- Antes: EV6, IA13 (relacionada: IA14, en BR-49)
- Detalle: docs/EVALS.md § EV6

Tareas:
- [x] BR-1.1 Arnés, caché de textos y cargador de preguntas (2026-12-19)
- [ ] BR-1.2 Escribir el contrato: métrica primaria y umbral
- [ ] BR-1.3 Correr S0, S1 y S2 con las ~50 preguntas reales
- [ ] BR-1.4 Prefijo de capítulo en el pasaje (IA13): decidir el formato con el resultado de S2

Registro:
- 2026-12-27 · Bloqueada · viene del backlog antiguo; faltan las preguntas reales; IA14 ya salió «no se implementa» y Luis dice si la pregunta sigue viva · orqui (worker)

Contexto:

#### EV6 — Arnés de preguntas a la biblioteca (calidad × coste) · `M` · **arnés listo; faltan las preguntas reales y la pasada**

_Viene del GTD (proyecto `biblioteca-lista-para-agentes`, 12-dic-2026)._

**El caso.** IA13 e IA14 se decidieron con baterías por libro. Falta medir lo mismo con preguntas
reales sobre **los libros de la biblioteca**, y con el coste al lado.

**Hecho (2026-12-19).** [`evals/ev6.mjs`](evals/ev6.mjs), con el uso y el formato de las preguntas en
[`docs/EVALS.md` § EV6](docs/EVALS.md):
1. `buildContext` vive en [`app/js/ai/build-context.js`](app/js/ai/build-context.js), sin DOM. La app y
   los evals usan el mismo código; `ia14-whole-vs-rag.mjs` ya no lleva su copia.
2. Caché de textos en `evals/private/books/`, que aprovecha lo que ya bajaron IA10 e IA14.
3. Cargador de preguntas: backup de la app, formato propio o la batería de IA14. Probado con un backup
   sintético y con uno exportado por la app en un test.
4. S0, S1 (≤25k y ≤60k) y S2 con su tabla de calidad y tokens reales.

**Falta:**
- Las ~50 preguntas, del backup real (`bookreader-backup-eval.json`, que exporta Luis a Drive: es su
  tarea en el GTD).
- Correr la comparación. IA14 dice «medido 2026-11-07: no se implementa», así que la pregunta de si
  S0/S1/S2 sigue viva la decide Luis (tarea en el GTD). Solo se ha hecho una prueba de humo con 3
  preguntas de un libro, que no sirve para decidir.

**Contrato antes de la pasada: sin escribir.** La métrica primaria y el umbral se fijan cuando se
decida correrla (EV5).

#### IA13 — Contexto estructural dentro del pasaje (contextual retrieval sin LLM) · `S` · **pendiente de validar**

**El caso.** Un pasaje suelto —«el comité elige un líder y reaplica el log»— no dice de qué capítulo
habla. La técnica con mejor evidencia publicada para esto es *contextual retrieval* (Anthropic): anteponer
a cada chunk una frase que lo sitúe en el documento antes de indexarlo. Sus números: **−35 %** de fallos
de recuperación con embeddings contextuales, **−49 %** al sumar BM25 contextual y **−67 %** con un
reranker encima. Su versión canónica paga una llamada al modelo por chunk.

**Lo que BookReader ya tiene y los papers no.** El segmentador sabe exactamente en qué capítulo y bajo qué
encabezado cayó cada pasaje: `book-text-build.js` escribe `aN<TAB>capítulo<TAB>texto` y el TOC lleva los
títulos. Prefijar `capítulo · sección` al texto plegado del pasaje es la misma idea **sin coste de LLM**,
y sin embeddings: aprovecha el mapa de capítulos que PDF7/PDF8 arreglan.

**Lo que falta.** (a) decidir el formato del prefijo (sólo título de capítulo, o capítulo + último `##`
de sección) y si entra en `search.txt` (afecta a la puntuación) o sólo en el ancla que se cita; (b) que el
prefijo no infle el pasaje hasta romper el corte a ~400 caracteres; (c) medir — el prefijo puede favorecer
pasajes de capítulos con nombre largo.

**Contrato (antes de implementar).** Batería de IA5 + 10 preguntas cuya respuesta exige saber el capítulo;
métrica primaria `recall@5` del ancla; **determinista**; baseline sin medir; time-box una tarde.

**Fuera, a propósito.** La versión con LLM (una llamada por chunk): 78.234 pasajes × 57 libros es dinero
que no compra nada sobre el prefijo barato, y hay que medirlo antes de descartarlo del todo.

### BR-3 · Medir la distribución a 90 días

- Estado: Bloqueada (Luis: verificar el dominio en Search Console)
- Hecha cuando: el 26-feb-2027 hay una lectura de las 13 semanas con impresiones, clics, altas y uso, y una decisión escrita.
- Detalle: docs/marketing/PLAN.md

Tareas:
- [ ] BR-3.1 Completar la línea base con Search Console: la del 28-nov está hecha a medias y sin esas cifras
- [ ] BR-3.2 Lectura del día 28 (26-dic): no consta que se haya hecho
- [ ] BR-3.3 Lectura del día 56 (23-ene)
- [ ] BR-3.4 Lectura del día 90 (26-feb) y decisión

Registro:
- 2026-12-27 · Bloqueada · la línea base salió sin indexadas, impresiones ni clics; no venía del backlog, sino del plan de marketing · orqui (worker)

### BR-4 · Cobrar Plus

- Estado: Bloqueada (Luis: crear la cuenta y el producto en Polar)
- Hecha cuando: alguien paga Plus en producción, recibe su licencia y la app la reconoce; un reembolso la retira.
- Esfuerzo: M
- Antes: MON2, MON5 (relacionada: MON1, en BR-7)
- Detalle: docs/GUIA_MONETIZACION.md

Tareas:
- [x] BR-4.1 Módulo de licencia con Polar simulado (2026-07-15)
- [x] BR-4.2 Drive sin gate (2026-10-20)
- [x] BR-4.3 Todo lo del dispositivo, gratis (2026-11-01)
- [ ] BR-4.4 Rellenar `CONFIG` con los datos de Polar y pasar las 7 comprobaciones en sandbox
- [ ] BR-4.5 Humo en producción con un descuento del 100 %
- [ ] BR-4.6 Decidir el precio anual y comprobar que se cobra en euros
- [ ] BR-4.7 Prueba de Plus de 60 días al haber intención, con su tope
- [ ] BR-4.8 Paywall de Plus solo donde hay intención
- [ ] BR-4.9 Página de precios con dos columnas
- [ ] BR-4.10 Tope de IA de Plus en el gateway
- [ ] BR-4.11 Empujón de instalar la PWA al activar la licencia
- [ ] BR-4.12 Espacio del sync según el plan: 10 GB en Plus y 2 GB en la prueba (hoy es el mismo para todos)
- [ ] BR-4.13 Subir el tope global de R2 antes de vender Plus: los 4 GiB reservados no cubren ni a una persona con 10 GB

Registro:
- 2026-12-27 · Bloqueada · viene del backlog antiguo; `CONFIG.organizationId` sigue vacío; el código está hecho en modo simulado · orqui (worker)

Contexto:

#### MON2 — BookReader Pro: licencias Polar + gate de features · `M` · **hecho (modo simulado)**

> **Estado: código entregado (2026-07-15, ver CHANGELOG)** con la API de Polar **simulada**
> (`CONFIG.organizationId` vacío → keys `BKRD-…` activan Pro localmente; `-REVOKED`/`-LIMIT`
> reproducen los errores reales). **Pendiente para producción:** crear cuenta/producto en Polar
> (guía, pasos 1-5), rellenar `CONFIG` (organizationId, checkoutUrl, portalUrl, sandbox),
> pasar la verificación end-to-end en sandbox (guía, paso 7), el humo en producción con
> compra de $0 vía discount 100% (guía, paso 7b) y el empujón de instalación PWA
> al activar Pro (mitigación nº 3 de la purga).
> Contraparte de código de [docs/GUIA_MONETIZACION.md](docs/GUIA_MONETIZACION.md) (Polar, MoR +
> license keys). **Sin backend**: los endpoints de license keys del customer portal de Polar
> tienen CORS abierto (verificado 2026-07-15: `access-control-allow-origin: *` en `api.polar.sh`)
> → llamables desde GitHub Pages. Sandbox: `sandbox-api.polar.sh` (base URL por config).

**Piezas:**
1. **`js/license.js`** — módulo único dueño del estado de licencia:
   - `activate(key)` → `POST /v1/customer-portal/license-keys/activate` `{key, organization_id,
     label}` → persiste `{key, activationId, validatedAt, status}` vía [storage.js](js/storage.js).
     `label` legible: `<navegador> · <SO>` (es lo que el usuario ve en el portal al liberar huecos).
   - `validate()` al arrancar, **en background, nunca bloquea**: 200 → refresca `validatedAt`;
     inválida/revocada → `status: 'free'` con aviso (**no borrar datos**); sin red/error de red →
     Pro sigue válido si `validatedAt` < **30 días** (ventana offline fija).
   - Evento `license:changed` para que la UI reaccione sin acoplarse al módulo.
   - `organization_id` es público: va en el frontend sin problema, no hay secretos de Polar.
2. **UI en Settings** — sección "Licencia": input de key, estado (Pro activo / Free), botón
   "gestionar dispositivos" → portal de cliente de Polar.
3. **Gate `isPro()` en los puntos de intención** (paywall al usar la feature, no antes): export
   Anki/Markdown/Obsidian · templates avanzadas (HQ&A, resumen progresivo) · mapas mentales ·
   quizzes · perfiles. Paywall = modal con pitch + botón de checkout (link primero; embed/overlay
   de Polar en v2). Free nunca pierde lo que ya tenía gratis.
4. **Error de límite de activaciones (5) con salida**: mensaje que explica la causa probable
   ("¿datos de navegación borrados?") + enlace directo al portal para desactivar una instancia
   y reintentar.
5. **Key + `activationId` en el export/import de backup** ([backup.js](js/backup.js)): restaurar
   backup restaura la licencia **sin quemar activación** (mitiga la purga de storage de Safari/ITP;
   ver guía, paso 6). Al activar Pro, empujar instalación PWA (exenta de purga).
6. **Tests**: unit de `license.js` con fetch mockeado (activa OK, revocada, offline dentro/fuera de
   la ventana de 30 días, límite de activaciones) + e2e del gate (Free ve paywall, Pro no).

**Fuera de alcance:** emisión de tokens Pro del gateway (ver enlace en MON1), checkout embebido
(v2), tier Supporter $49 (LAUNCH_PLAN, decisión de pricing aparte).

**❓ Abiertas:** ¿cuota total (100 llamadas) o diaria? · ¿tokens de pago post-demo ligados a Pro/Polar
o solo demo? · ~~¿cuenta de Cloudflare disponible?~~ (sí: desplegado) · ~~medir el coste por llamada real
en nan~~ → **instrumentado en F1.2**; queda *leer* los datos tras unos días de tráfico y ajustar
`DEMO_QUOTA`/`MAX_DAILY_CALLS` con ellos.

#### MON5 — Planes y precios: gratis y Plus · `M` · **Pro gratis ✓ (2026-11-01), resto pendiente ([ADR-061](DECISIONS.md))**

> **Gratis:** todo lo que hace la app en el dispositivo (lector, agente con tu key, tarjetas, repaso,
> mapas, infografías, perfiles), **sync por Drive con libros** y MCP local. **Plus, 8 €/mes**
> (anual por decidir; propuesta 80 €/año): Claude o ChatGPT conectados a tu biblioteca (MCP remoto),
> sync de BookReader con 10 GB e IA incluida. Prueba de Plus de 60 días sin tarjeta, con 2 GB. ADR-061 supera ADR-060;
> investigación en [`docs/INVESTIGACION_PRECIOS.md`](docs/INVESTIGACION_PRECIOS.md).

**Tareas:**
1. ✓ **Drive sin gate** (2026-10-20).
2. ✓ **Pro gratis** (2026-11-01, ADR-061). Fuera `ui/paywall.js`, la prueba inversa de Pro e
   `isPro()`. Cualquier licencia válida es de Plus (`isPlus()`); en simulado, cualquier `BKRD-…`.
3. **Precio anual y moneda.** Decidir el anual y comprobar que Polar cobra en euros.
4. **Prueba de Plus (60 días) al haber intención:** «Conectar con Claude», activar el sync o agotar
   la demo. Tope propio en el Worker: unos 2 GB y 1 € de inferencia en total. Ver cómo emitirla
   sin cuentas (¿licencia de prueba en Polar ligada a un email?).
   **Espacio, decidido por Luis (2027-01-01): 10 GB en Plus y 2 GB en la prueba**, entre libros y datos.
   Falta decidir cómo se reparte entre los dos y qué pasa con lo que sobre al acabar la prueba.
5. **Paywall de Plus**, solo donde hay intención: conectar un agente, activar el sync de BookReader
   o agotar la demo de IA.
6. **Página de precios** con dos columnas (Gratis y Plus) y la línea de los topes: «IA incluida para
   uso normal; si un mes te pasas, sigues con tu propia key».
7. **Lanzar Plus:**
   - el plan de pago de Workers;
   - en ADR-056, la opción A (los `CAP_*` como alarma; mandan las cuotas por usuario);
   - el tope de IA (unos 1,70 € al mes) en el gateway (ADR-031);
   - publicar el [PR 7](https://github.com/iamluisgb/bookreader/pull/7) (denunciar un perfil y direcciones
     bloqueadas, MON7): antes hay que rebasarlo y volver a probarlo, porque choca con los registros del
     sync del PR 10; lleva migración de D1 (`0012`), que va antes que el Worker.

**Métricas (3 primeros meses) → acción:**
- **Activación del estudio:** quien crea su primer mazo y vuelve a repasar la semana siguiente. Es
  la audiencia a la que se ofrece Plus.
- **Conversión de la prueba de Plus:** <10 % → acortarla (60 días es más que lo habitual: riesgo aceptado).
- **Plus en anual** (cuando exista): <40 % → reforzar el anual en el paywall.
- **Coste de IA por usuario de Plus:** p95 >2 € → bajar el tope o cambiar de modelo, nunca en silencio.
- **Plus que llega al tope:** >10 % → subirlo.
- **Churn de Plus:** >8 %/mes → encuesta al cancelar.
- **Reembolsos:** >5 % → la promesa no es la que el producto da.

### BR-5 · El sync de BookReader y el MCP remoto aguantan bibliotecas grandes y se abren

- Estado: Bloqueada (Luis: decidir el plan de pago de Workers)
- Hecha cuando: cualquier usuario de Plus activa el sync sin `?sync-preview=1`, y una semana de uso no deja cortes por CPU.
- Esfuerzo: L
- Antes: MON4 (relacionada: IA10)
- Detalle: DECISIONS.md § ADR-056

Tareas:
- [x] BR-5.1 Motor, Worker, cifrado, ficheros y migración desde Drive (2026-10-19)
- [x] BR-5.2 OAuth en el MCP remoto (2026-12-11)
- [ ] BR-5.3 Resolver la CPU del MCP: partir el layout o plan de pago
- [ ] BR-5.4 Medir la CPU p95 de `search_library` y 10 consultas en paralelo contra el Worker real (de IA10 F2)
- [ ] BR-5.5 Variables de Polar en el Worker y prueba de punta a punta en sandbox
- [ ] BR-5.6 Humo con dos dispositivos reales y una migración desde Drive real
- [ ] BR-5.7 Probar en producción la subida por MCP de un libro de 95 MB
- [ ] BR-5.8 Subir por MCP libros de más de 100 MB
- [ ] BR-5.9 Notas de la libreta por MCP
- [ ] BR-5.10 Probar ChatGPT con OAuth, en modo desarrollador y en voz
- [ ] BR-5.11 `LAUNCHED = true`, cuando BR-4 cobre
- [x] BR-5.12 Subir el tope por persona a 2 GiB de libros y 512 MiB de datos, y desplegarlo (2027-01-01)

Registro:
- 2026-12-27 · Bloqueada · viene del backlog antiguo; la CPU del MCP pasa del tope gratuito; la salida barata es una decisión de pago · orqui (worker)
- 2027-01-01 · Bloqueada · Luis sube el tope por persona a 2 GiB de libros y 512 MiB de datos (BR-5.12); sigue pendiente el plan de pago · claude (worker)

Contexto:

#### MON4 — Sync de BookReader: sync gestionado en la suscripción · `L` · **código hecho, desplegado en prueba ([ADR-056](DECISIONS.md))**

> **Estado (2026-10-19):** F0–F5 en código y en verde (`npm run test:sync`, `bookreader-sync*.spec.ts`,
> `sync-crypto.spec.ts`; ver CHANGELOG). **El Worker está desplegado en PRUEBA:** bucket R2 y D1
> `bookreader-sync` creados, migraciones aplicadas, secrets `USER_SALT` y `USAGE_TOKEN` puestos
> [retirado]. Sin `POLAR_ORG_ID` solo entran las keys
> de prueba; el resto recibe `not_configured`. Topes de prueba: 4 GiB (desde
> el 20-dic-2026; `share`, otros 4, y `arete-sync`, 0,5: 9,13 GB de los 10 gratis), 100 k y 1 M (`share`,
> 800 k y 8 M); libros activados. **Tope por usuario** (desde el 1-ene-2027): 2 GiB de libros y 512 MiB de datos; con
> dos personas que lo llenen se pasa antes del global, y el sync deja de aceptar subidas de todos. El perfil público (hasta 16 MB) no cuenta en ningún tope. La opción se ve con `?sync-preview=1`. **Para lanzar, en orden:**
> 0. Resolver la CPU del MCP (ver «la CPU del Worker» abajo): partir el layout o plan de pago.
> 1. MON2 en producción (Polar real) y la suscripción de ADR-031 con su producto y su benefit.
> 2. Decidir A/B y dejarlo en `workers/sync/wrangler.jsonc`: `CAP_*` y `FILES_ENABLED`. Lo gratis de
>    R2 es POR CUENTA: el espacio ya está repartido; con B faltan las operaciones
>    (p. ej., 400 k/4 M cada uno). Desplegar los dos.
> 3. Las vars `POLAR_ORG_ID` y `SYNC_BENEFIT_IDS`; `npx wrangler deploy` desde `workers/sync` y
>    probar en sandbox de Polar de punta a punta. `TEST_LICENSES` se puede borrar o dejar.
> 4. Humo con dos dispositivos reales (móvil + escritorio) y una migración desde Drive real.
> 5. Publicar el PR 7 (denunciar perfiles), rebasado y vuelto a probar: ver el punto 7 de MON5.
> 6. `LAUNCHED = true` en `app/js/sync/bookreader-auth.js`: hasta entonces la opción no se ve en
>    Ajustes sin la vista previa.
>
> **MCP:** lee también el sync de BookReader: local (`--pair-file`) y **remoto** en el Worker
> (`/mcp`, tokens de agente desde Ajustes → Datos → Agentes, con permisos de escritura y de texto).
> Escribe tarjetas, mazos y artefactos del Studio, organiza la biblioteca (estanterías, estado,
> títulos; con «Deshacer» en la app), sube libros (permiso «Subir libros»: URL de un solo uso y
> PUT, migración 0006; hay que aplicarla con `wrangler d1 migrations apply` al desplegar) y lee el
> texto troceado de los libros (ver `mcp/README.md`). **OAuth hecho** (11-dic-2026, ADR-065):
> ChatGPT y claude.ai conectan por OAuth con el consentimiento en la app; falta que Luis lo pruebe
> en ChatGPT (modo desarrollador y voz «Live») con su cuenta. **Pendiente:** probar la subida por MCP en producción (DigestStream y CPU de un
> libro de 95 MB solo se ven en workerd: `wrangler tail`), subir por MCP libros de más de 100 MB
> (varios PUT y un paso final que relea y descifre el fichero entero para comprobar el hash: pide
> el plan de pago de Workers, que llega con Plus), notas de la
> libreta por MCP, y la CPU del Worker: las tools del MCP gastan 13–32 ms por petición, por
> encima de los 10 ms del plan gratuito. **Ya corta:** el 20-oct, de 08:36 a 10:00 UTC, un agente
> llamó a `/mcp` una vez por segundo y Cloudflare cortó 1.187 llamadas (correo «hit the free tier
> CPU time limit»). Desde `e998c77`: tope de 60 llamadas a tools por token y minuto (`MCP_CALLS`,
> error que el agente lee) y dos líneas JSON por petición (una antes de trabajar,
> `mcp: call`, y la de la petición, con tools, carpetas leídas y bytes; sin argumentos). Desde el
> 20-dic-2026 salen sin URL, IP ni token (`workers/sync/src/registro.js`) y ya no llevan la CPU al lado:
> esa se mira en las métricas del Worker. **Siguiente:** con
> esos datos, aligerar la tool que más gaste (claves derivadas en memoria del isolate, `move_books`
> y compañía en lote). **Bloquea el lanzamiento:** cada llamada descifra y parsea el JSON entero
> (`library.json`, el libro), y eso crece con la biblioteca: o se parte en objetos pequeños
> (cambia el layout del sync, app y Worker) o el plan de pago de Workers (5 $/mes, 30 s de CPU).
> Vender el sync sobre 10 ms no se sostiene con bibliotecas grandes. **Pendiente o fuera:** los límites de D1 del plan gratuito (100 k escrituras
> al día, unas 5 por PUT) dan un techo parecido al de R2: ~400 usuarios activos con 50
> escrituras al día cada uno; pasarlo pide el plan de pago de Workers.

**El caso.** Quien paga la suscripción (inferencia vía nan) se lleva también el sync: sin Google Drive
y sin configurar nada. Va sobre el patrón de compartir por enlace (R2 + contabilidad en D1 + cifrado
de extremo a extremo), en un Worker aparte. Diseño y alternativas en
[ADR-056](DECISIONS.md#adr-056--sync-de-bookreader-sync-gestionado-dentro-de-la-suscripción-con-el-patrón-de-compartir--aceptada-código-ab-abierta).

**El despliegue está bloqueado por:** MON2 en producción (Polar real) · MON5 (planes y pruebas en la
licencia). A/B y precio ya decididos en [ADR-060](DECISIONS.md): opción A, Plus a 7 $/mes o 60 $/año.

**Fases:**
- **F0 — Motor agnóstico** · `M` · **✓** · *vale también para WebDAV (P7 F3).*
  `engine.js`, `blobs.js` y `recovery.js` dejan de importar `drive-provider.js` y hablan con un
  proveedor activo (`sync/provider.js`). Sin cambio de comportamiento: todos los tests de sync en verde
  con Drive.
- **F1 — Worker `workers/sync`** · `M` · **✓**. R2 `bookreader-sync` + D1 `bookreader-sync` (índice por
  usuario: path, etag, tamaño, fecha; versiones; contadores mensuales). `POST /sync-token` contra
  Polar; `GET/PUT/DELETE /v1/o/<path>` con `If-Match` → `onlyIf` de R2; `GET /v1/list` desde D1, nunca
  listando R2. Cuota por usuario, límite de escrituras por minuto y retención cero. `npm run sync:usage`
  y alerta del cron al 80 % del tope. *Hecho de otra forma:* el `If-Match` no va con `onlyIf` sino con un CAS
  en D1 sobre claves inmutables de R2 (ver ADR-056 § Implementación), la ruta es
  `/v1/sync-token`, y los tests van con SQLite real (`node:sqlite`) como los de `share`.
- **F2 — Cifrado y emparejamiento** · `M` · **✓**. Clave AES-GCM aleatoria por usuario. Se cifra en el
  navegador cada objeto, ruta incluida (hash de la ruta con la clave), para que el servidor no vea ni
  títulos ni ids de libro. Enlace de emparejamiento `#pair=…` y frase de recuperación. La UI explica
  qué se pierde sin ella.
- **F3 — `BookReaderProvider` con datos pequeños** · `M` · **✓**. Ajustes → Sync con las tres salidas (sin sync ·
  Drive · BookReader). Sincroniza todo menos los ficheros de libro. Historial de versiones desde las
  N copias del Worker. **Con la opción B, aquí se acaba.**
- **F4 — Ficheros de libro** · `M` · **✓** · *solo con la opción A.* `readBinary`/`writeBinary` con cuota de GB
  por usuario y subida por partes (multipart de R2) para los libros de más de 100 MB, el tope de
  cuerpo de Workers. Al tope, el motivo a la vista en la tarjeta del libro.
- **F5 — Migrar desde Drive** · `S` · **✓**. «Pasar mi sync de Drive a BookReader» en un paso: pull de Drive,
  push al nuevo proveedor y desconectar Drive. Y al revés, para quien cancela.

**Métrica:** suscriptores con el sync de BookReader activo y conflictos/412 por semana (la salud del
motor con el proveedor nuevo). **Riesgo:** pérdida de la clave → pérdida de datos. Se mitiga con la
frase de recuperación y diciéndolo claro; no se mitiga guardando la clave nosotros.

### BR-6 · El perfil público se puede denunciar y se sabe si alguien lo usa

- Estado: Bloqueada (BR-4: el PR 7 se publica al lanzar Plus)
- Hecha cuando: un perfil se denuncia desde su página en producción, las direcciones ofensivas se rechazan y hay cifras de clics leídas.
- Esfuerzo: L
- Antes: MON7
- Detalle: DECISIONS.md § ADR-064

Tareas:
- [x] BR-6.1 Perfiles alojados en R2 y servidos por el Worker (2026-11-24)
- [ ] BR-6.2 Rebasar el PR 7 (denunciar y palabras bloqueadas) y volver a probarlo
- [ ] BR-6.3 Publicarlo en orden: migración `0012`, Worker de sync y Pages
- [ ] BR-6.4 Leer en Umami los clics del perfil: la ventana era del 14 al 21 de diciembre y no consta
- [ ] BR-6.5 Imágenes para compartir por estantería
- [ ] BR-6.6 Quitar `?perfil-preview=1` al abrir el sync (BR-5)
- [ ] BR-6.7 Lomos y portadas de paper en la foto

Registro:
- 2026-12-27 · Bloqueada · viene del backlog antiguo; el PR 7 está abierto, en borrador y con conflictos, y el propio backlog lo ata al lanzamiento · orqui (worker)

Contexto:

#### MON7 — Perfil público para usuarios de Plus (`/@usuario`, paso 2) · `L` · **hecho lo básico (2026-11-24, [ADR-064](DECISIONS.md)); falta denunciar y medir**

> **El caso:** `/@luis/` empezó como experimento estático (23-nov-2026). Para que cualquiera con
> Plus tenga el suyo, los perfiles no pueden vivir en el repo ni desplegarse con un build de Pages.

**Hecho (24-nov-2026, sin esperar a Umami por decisión de Luis):** perfiles alojados en R2 y
servidos por el Worker en `/@handle/` (`workers/sync/src/profiles.js`), lista blanca de campos, sin
`bookId`, CSP con hash, dirección única con reservadas, retirar, y borrado con la cuenta. Ver
ADR-064 y el CHANGELOG del 24-nov.

**Pendiente:**
- **Denunciar** un perfil desde la página (hoy se retira a mano) y una lista de palabras bloqueadas
  para direcciones.
- **Imágenes para compartir** por estantería generadas en la app (canvas), en lugar del icono.
- **Medir:** en Umami, entre el 14 y el 21 de diciembre, los eventos del perfil
  (`Profile: open app`, `open book`, `home`, `want shelf`) y las visitas `?ref=widget|share`; en
  `/v1/usage`, lo que ocupan los perfiles. Si nadie hace clic, no se invierte más.
- **Quitar la bandera** `?perfil-preview=1` cuando el sync de BookReader se lance (hoy también va
  con bandera y Polar no está configurado: sin MON5 nadie puede pagar).
- Lomos y portadas de paper (arXiv) en la foto de la app: el `/@luis/` estático los tenía hechos a
  mano y el alojado no (hoy no hay ningún paper visible en su perfil).

**Fuera, a propósito:** perfiles sin Plus, seguir a otros, feed, comentarios.

### BR-8 · Saber si un plan de lectura para equipos cabe en la formación bonificada

- Estado: Bloqueada (Luis: preguntarlo a una consultora de FUNDAE)
- Hecha cuando: hay una respuesta escrita: se descarta, o se sabe qué informe y qué entidad hacen falta.
- Esfuerzo: S
- Antes: MON6

Tareas:
- [ ] BR-8.1 Preguntar si encaja y qué informe piden
- [ ] BR-8.2 Decidir: descartar o pasar a ventas

Registro:
- 2026-12-27 · Bloqueada · viene del backlog antiguo; nadie lo ha verificado y no se resuelve con código · orqui (worker)

Contexto:

#### MON6 — Formación bonificada (FUNDAE) como canal para equipos · `S` (investigar) · **tentativo** · **distribución**

> **Tentativo (2026-10-25).** Sale de la misma revisión que P49-P52. Singapur da a cada adulto un
> crédito para formarse (SkillsFuture). En España, el equivalente para empresas es el crédito de
> formación bonificada que gestiona FUNDAE. **No está verificado** que un lector con IA pueda entrar
> como acción formativa bonificable: eso es lo primero que hay que averiguar.

**La idea.** Vender a empresas un «plan de lectura técnica para el equipo» (estantería común,
mazos, análisis de progreso por persona) pagado con el crédito de formación que ya tienen y que muchas
no gastan. Es B2B, con un comprador que tiene presupuesto asignado: lo contrario de convencer a lectores
sueltos.

**Lo que hay que saber antes de escribir código (F0, solo investigación):**
- Si encaja como formación bonificada (modalidad e-learning/teleformación, requisitos de plataforma,
  registro de horas y seguimiento) o si exige una entidad organizadora intermedia.
- Qué informe pide FUNDAE. El análisis de lectura ([P25](BACKLOG-HISTORICO.md#p25--sección-de-análisis-lo-leído-de-verdad--m---entregada-2026-09-12--f1f3))
  y el del estudio (P44) ya miden tiempo real y retención por libro; puede que baste con exportarlos.
- Si los datos por persona chocan con la privacidad local-first. El empleado tendría que elegir qué
  comparte con la empresa.

**Decisión al cerrar F0:** si exige ser centro acreditado o una plataforma LMS completa, se descarta.
Si basta con una consultora que gestione la bonificación, el ítem pasa a ser de ventas, no de producto.

### BR-9 · La búsqueda en la biblioteca encuentra por significado

- Estado: Bloqueada (Luis: decidir quién calcula los embeddings: clave propia, gateway o la de cada lector)
- Hecha cuando: con la batería revisada, el recall de libros @5 llega al 90 % sin perder los aciertos léxicos que hoy tiene BM25.
- Esfuerzo: L
- Antes: IA5, IA10 (lo hecho, en el histórico)
- Detalle: evals/ia10-f5/

Tareas:
- [x] BR-9.1 Medir BM25, embeddings e híbrido fuera de línea (2026-11-24)
- [ ] BR-9.2 Revisar con Luis las respuestas esperadas de la batería: es de cuando había 32 libros
- [ ] BR-9.3 Pedir en la descripción de la tool una consulta en el idioma de cada libro
- [ ] BR-9.4 Router semántico por secciones
- [ ] BR-9.5 Fusión que no pierda los aciertos léxicos fuertes (`web-vitals`)
- [ ] BR-9.6 Embeddings dentro del libro, activables según el proveedor (IA5, fase 2)

Registro:
- 2026-12-27 · Bloqueada · viene del backlog antiguo; el texto sale hacia un tercero y eso pide su sí explícito · orqui (worker)

Contexto:

#### Pendiente de IA5 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#ia5--retrieval-profesional-rag-por-pasaje-agéntico--l--sustituye-a-ia4))

  **herramienta agéntica** (`search_book` + `read_chapter`) vía `chatToolsLoop` (bucle multi-turno en
  [`llm.js`](js/ai/llm.js)). Recolección gateada (solo turnos difíciles: sin capítulo nombrado + BM25
  débil), fusión con el contexto inicial y respuesta en streaming. Degrada con gracia si falla.
- **Fase 2** `L` · **en estudio** · **prioridad 7 del plan de evals** _(reabre lo aplazado en
  [ADR-014](DECISIONS.md); el bloqueo original —"no todos los BYOK exponen `/embeddings`"— se
  resuelve con diseño ACTIVABLE/DESACTIVABLE por capacidades, no asumiendo el endpoint)_:
  - **Detección de capacidad, no configuración**: al guardar proveedor (o al primer uso), un
    probe único a `/embeddings` (y al modelo `rerank` si existe); resultado cacheado por base
    URL. Con nan hay ambos (`qwen3-embedding`, `rerank`); con un BYOK sin ellos, la app ni lo
    intenta.
  - **Encendido/apagado limpio**: activado → índice semántico por libro (embeddings una vez,
    cacheados en IndexedDB, coseno en JS) + fusión híbrida RRF con BM25 (+ rerank opcional).
    Desactivado o fallo en runtime (endpoint caído, key sin cupo) → **BM25 puro, el
    comportamiento actual, sin regresión** — la fusión es unión, como IA7. Toggle visible en
    Ajustes → Agente ("Retrieval semántico, si tu proveedor lo soporta") para poder apagarlo
    aunque la capacidad exista.
  - **Qué desbloquea**: anclas de tarjeta semánticas (el fallo nº1 del primer run de evals),
    recall en paráfrasis/cross-lingüe sin depender de HyDE, rerank del contexto. Cierre:
    re-run de la batería completa + el golden de recall@k (ADR-012), comparando ON vs OFF.

#### Pendiente de IA10 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#ia10--pregúntale-a-tu-biblioteca-búsqueda-en-todos-los-libros-para-agentes--l--f0---f1---f2---f3--2026-10-20-falta-medir-en-el-worker-con-tu-índice))

- **F5 — Router semántico (condicional)** `L`
  - **Solo si F4 enseña el hueco.**
  - Vectores **por sección, no por pasaje** (~100 por libro), truncados a 256 dimensiones (MRL de
    `qwen3-embedding`) e int8: ~25 KB por libro, cifrados.
  - El router elige secciones candidatas y BM25 busca dentro.
  - Antes, decidir quién calcula los embeddings: el proveedor BYOK, o el gateway (MON1) en la
    suscripción. **Esta decisión necesita el sí explícito de Luis**, porque el texto sale hacia un
    tercero.
  - **Medido offline el 2026-11-24** ([`evals/ia10-f5/`](evals/ia10-f5/eval.mjs)). Se mandó la
    biblioteca de Luis a NaN, a petición suya y solo para medir: 68 libros, 8.350 secciones de ~800
    palabras, 8,4 M tokens y 26 min.
    - **Configuración:** `qwen3-embedding` con instrucción de consulta. El libro puntúa por su mejor
      sección y el híbrido es RRF entre BM25 (queries del agente) y embeddings.
    - **Recall de libros @5** con las 20 preguntas revisadas:

      | Modo | Recall @5 |
      |---|---|
      | BM25 con la pregunta tal cual | 33 % |
      | BM25 con queries del agente (deepseek-v4-flash) | 75 % |
      | Embeddings con la pregunta tal cual | 80 % |
      | Embeddings a 256 dimensiones int8 | 77 % |
      | **Híbrido** | **84 %** |
      | Híbrido a 256 dimensiones int8 | 83 % |

    - **8 preguntas extra** en lenguaje natural (sin revisar, en `evals/private/`): BM25 con agente
      94 %, embeddings e híbrido 100 %.
    - **Lectura:**
      - Los embeddings con la pregunta cruda ya igualan a BM25 con un agente que expande. La
        búsqueda deja de depender de lo bien que expanda quien llama.
      - El híbrido suma unos 9 puntos sobre lo de hoy.
      - Comprimir a 256 dimensiones int8 casi no cuesta (2,1 MB para toda la biblioteca, frente a
        137 MB en float32): el diseño de arriba vale.
      - Sigue por debajo del 90 %. Casi todos los fallos son de la batería vieja: libros nuevos
        que también responden.
    - **Regresión:** en `web-vitals`, el término exacto que BM25 acierta, la fusión RRF lo perdió
      (de 100 a 0). La fusión tiene que proteger los aciertos léxicos fuertes.
    - **Coste que falta por decidir:** embeber la consulta en cada búsqueda exige una clave en el
      Worker del MCP (¿la de Luis para todos?), y el índice exige un proveedor con `/embeddings`.

### BR-24 · El catálogo libre recupera lo que falta y abre deprisa

- Estado: Bloqueada (Luis: decidir si se pide permiso a Standard Ebooks y de dónde salen los libros de Gutenberg)
- Hecha cuando: *The Time Machine* vuelve a estar en producción, y Standard Ebooks y Gutenberg tienen una decisión aplicada.
- Esfuerzo: M
- Antes: P40, P60 (lo hecho, en el histórico)

Tareas:
- [ ] BR-24.1 Reponer *The Time Machine*, desde el 1-ene-2027
- [ ] BR-24.2 Pedir permiso a Standard Ebooks, o dejarlo fuera
- [ ] BR-24.3 Gutenberg: otro espejo o copia propia de los más pedidos
- [ ] BR-24.4 Pasar la regla del catálogo a «muertos antes de 1947»

Registro:
- 2026-12-27 · Bloqueada · viene del backlog antiguo; reponer el libro no espera a esa decisión: se puede desde el 1-ene-2027 · orqui (worker)

Contexto:

#### Pendiente de P40 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#p40--biblioteca-vacía-con-libros-de-ejemplo-y-preguntas-listas--sm--f1--2026-12-21--activación))

- **Reponer The Time Machine a partir del 1-ene-2027** · `S`: H. G. Wells murió en agosto de 1946 y
  en España sus obras no son de dominio público hasta esa fecha. Retirado el 21-dic-2026 de la
  biblioteca vacía en inglés (su sitio lo ocupa Civil Disobedience), de la portada, de los listados y
  del sitio (EPUB y cubierta); los enlaces antiguos acaban en el aviso con salida al catálogo. Para
  reponerlo: `git revert` del commit «The Time Machine no se ofrece hasta 2027» (conservando el
  CHANGELOG), regenerar con `--sin-red`, subir `CACHE_NAME`, quitar su redirección de
  `scripts/build-pages.mjs` y desplegar el Worker `libros` antes que Pages. Con la misma fecha, la regla «muertos antes de 1946» del catálogo pasa a «antes de 1947»:
  pide refrescar `pg-espana.json` (`--actualizar-gutenberg`) y los textos de las dos páginas.
- **Standard Ebooks, fuera del catálogo hasta que nos den acceso** (2026-12-21) · **decidir**: con
  `?source=download` contesta su página de «gracias» con un 200 y un enlace de un solo uso, que no se
  debe extraer sin su permiso. Sus libros ya no se ofrecen; se queda el que servimos nosotros
  (Frankenstein). Las 571 obras que también están en Gutenberg salen ahora de allí;
  para el resto no hay allí otra con el mismo título y autor entre las que ofrecemos. Los enlaces antiguos `?sample=se:…` lo dicen y llevan
  a su web. **Para volver a ponerlos**: `OFRECER_SE = true` en
  [`catalogo-libros.mjs`](scripts/catalogo-libros.mjs), regenerar con `--sin-red`, poner al día los
  textos (los tests dicen cuáles) y desplegar el Worker `libros` antes que Pages. Queda decidir si se
  les escribe para pedir acceso.
- **Gutenberg es lento por su espejo** · `S` · **decidir**: `gutenberg.pglaf.org` da ~74 KB/s, igual con
  el Worker que sin él, así que solo abre en menos de 4 s lo que pesa hasta ~150 KB.
  - *Técnicamente, `www.gutenberg.org` sirve a un Worker* (2026-12-21, 2 peticiones desde una vista
    previa de `wrangler dev --remote`, sin desplegar nada): el Quijote (1,1 MB) en 195 ms y The Prince
    (368 KB) en 26 ms, los dos 200, EPUB y ya en su caché.
  - *Sus condiciones van en contra*: la web es «for human users only» y el uso automatizado puede acabar
    en bloqueo de la IP; piden no enlazar a ficheros concretos y no permiten «large-scale deep-linking to
    eBook files», con reserva de medidas legales y técnicas
    ([condiciones](https://www.gutenberg.org/policy/terms_of_use.html),
    [acceso de robots](https://www.gutenberg.org/policy/robot_access.html)). Para lo automatizado remiten
    a los espejos, y sugieren alojar copia propia.
  - **Propuesta**: no cambiar la fuente sin su permiso. Alternativas: medir otro espejo de su lista o
    guardar copia propia (R2) de los más pedidos.

### BR-27 · Saber si el ajuste tras un fallo se retiene

- Estado: Bloqueada (Luis: repasar tres semanas y exportar la copia de la app)
- Hecha cuando: `docs/EVALS.md` recoge el resultado del contrato, sea a favor o en contra.
- Esfuerzo: M
- Antes: P42
- Detalle: docs/EVALS.md § EV5

Tareas:
- [x] BR-27.1 Registro de intentos (F1, sin el baseline) (2026-10-15)
- [ ] BR-27.2 `evals/learning.mjs`
- [ ] BR-27.3 Baseline de tres semanas
- [ ] BR-27.4 Corrección propia tras el fallo, con brazo de control
- [ ] BR-27.5 Contar los fallos con corrección aceptada

Registro:
- 2026-12-27 · Bloqueada · viene del backlog antiguo; sin repasos reales no hay baseline; el código deja `arm` siempre a `null` · orqui (worker)

Contexto:

#### P42 — El ajuste que sobrevive: registro de intentos y corrección propia tras el fallo · `M` · **práctica deliberada**

**Contexto (2026-10-15).** Revisión del producto contra la definición operativa de práctica
deliberada de Justin Skycak (Math Academy): repetición *consciente* sobre tareas en el borde de
lo que sabes, con un ciclo **acción → feedback → ajuste** en cada repetición, a gran volumen y con
medición objetiva del rendimiento. Lo que compone son los ajustes, no las repeticiones. Por qué
ahora: el repaso ya tiene volumen (FSRS, P19; sesión rehecha, ST2) y ya corrige lo que escribes
(`checkRecall`, [`study.js:1206-1243`](app/js/ai/study.js#L1206-L1243)), pero **nada de eso deja
rastro**. Cualquier ítem de calidad del aprendizaje (niveles de práctica, P21 F2, el Feynman con
memoria) necesita primero saber qué pasó en cada intento.

**Diagnóstico.**
1. **El ajuste no sobrevive.** El texto escrito y la nota sugerida viven en `recallText`/`suggested`
   ([`study.js:299-300`](app/js/ai/study.js#L299-L300)) y se borran en cada tarjeta
   ([`:913-914`](app/js/ai/study.js#L913-L914)). «Otra vez» re-encola **la misma tarjeta idéntica**
   ([`:1315`](app/js/ai/study.js#L1315)): es repetición sin ajuste, justo lo que el texto llama
   «hacerlo mal». El Feynman tampoco recuerda nada: no importa `db.js`
   ([`feynman.js:27-37`](app/js/ai/feynman.js#L27-L37)) y la sesión es una variable del módulo
   ([`:447-453`](app/js/ai/feynman.js#L447-L453)).
2. **No hay historial de intentos.** `card.srs` es estado, no historia
   ([`srs.js:28-29`](app/js/ai/srs.js#L28-L29)). Sin un registro por intento no se puede responder
   «¿mejora este lector?».
3. **La única medida del alumno se basa en la nota que se pone él mismo, y además está mal
   etiquetada.** `study_log` dice guardar «aciertos a la primera»
   ([`study.js:266-269`](app/js/ai/study.js#L266-L269)), pero suma `ok` en cada nota que no sea
   «otra vez» ([`:1313`](app/js/ai/study.js#L1313)). Una tarjeta fallada y luego acertada cuenta
   1 de 2, no 0 de 1, y el heatmap pinta eso como retención
   ([`:1352-1366`](app/js/ai/study.js#L1352-L1366)). El dominio sale de intervalos, que también
   dependen de la autoevaluación ([`srs.js:204-218`](app/js/ai/srs.js#L204-L218)).
4. **La racha mezcla reconocer con producir.** Solo `gradeCurrent` la mueve
   ([`study.js:1312`](app/js/ai/study.js#L1312)), y girar la tarjeta y ponerse «Bien» cuenta igual
   que escribir la respuesta y que la corrijan. La unidad que compone (el ciclo con ajuste) no se
   cuenta en ninguna parte. P25 ya distingue leer de rastrear; falta distinguir practicar de mirar.
5. **Dos filosofías en conflicto, resuelto a medias.** La especificación de HQ&A dice que la IA
   redacte «un borrador de la Columna 3 para que el usuario solo tenga que refinarlo»
   ([`templates.md:15`](templates.md)). El código ya no lo hace: genera solo la pregunta y deja la
   respuesta al lector ([`panel.js:825-833`](app/js/ai/panel.js#L825-L833)). El Feynman «por
   defecto solo pregunta» ([`feynman.js:19-22`](app/js/ai/feynman.js#L19-L22)). El único sitio
   donde el agente sigue **redactando primero** es «Reescribir con el agente»
   ([`study.js:1011-1041`](app/js/ai/study.js#L1011-L1041)), que el aviso de tarjeta problemática
   (leech) ofrece como primera opción ([`:961-968`](app/js/ai/study.js#L961-L968)).

**Decisión de producto que este ítem fija: el agente pregunta y juzga; nunca redacta primero.** Una
propuesta del agente solo aparece **después** de un intento del lector. Aplica a todo artefacto de
práctica; los de consumo (resumen, mapa) no son práctica y no entran.

**Hipótesis.** Si tras un fallo el lector escribe su corrección, el agente la valida contra el
pasaje y **esa corrección viaja con la tarjeta** a la siguiente repetición, el ajuste se retiene
mejor que repitiendo la tarjeta idéntica. Efecto colateral buscado: las tarjetas problemáticas son
sobre todo tarjetas del LLM mal formuladas ([`srs.js:39-46`](app/js/ai/srs.js#L39-L46)), y una capa
redactada por el lector ataca esa causa.

**F1 · Registro de intentos y medida honesta · `S`–`M`** *(sin cambio visible salvo el heatmap)*
- Store `attempts` en la BD del agente (`DB_VERSION` 7 → 8,
  [`db.js:27`](app/js/ai/db.js#L27)). Solo se añade, nunca se edita. Registro (14 campos):
  `{uid, cardUid, deckUid, bookId, ts, mode: 'reveal'|'written', verdict: 'good'|'partial'|'wrong'|null,
  exact: bool|null, grade, prevInterval, latencyMs, arm: null, answer: string|null, cardHash: string}`.
  `answer` es el texto escrito, recortado a 500 caracteres (`null` si solo se giró): sin él, la medida
  no se podría re-juzgar fuera de la app (ver Contrato). `cardHash` es la huella del frente y el dorso
  EN el momento del intento (FNV-1a, detección de cambio, no criptografía): si la tarjeta se edita
  después, el juez lo detecta comparando con la tarjeta actual del backup. La clave es `card.uid`, que ya
  existe por el sync ([`db.js:351-354`](app/js/ai/db.js#L351-L354)), no la posición en el mazo.
- `mode` es el sustrato de los niveles de práctica (reconocer frente a recordar): se registra, no se
  usa todavía.
- `exact` (solo cloze): comparación local normalizada del hueco. **Solo mide**: la llamada de
  corrección al modelo no se toca.
- `gradeCurrent` y `checkRecall` escriben el intento, y «deshacer» lo retira
  ([`study.js:1091-1105`](app/js/ai/study.js#L1091-L1105)).
- **Arreglo del heatmap:** `ok` pasa a contar solo la primera nota de cada tarjeta en el día, el
  mismo criterio que `failedOnce` ([`:1316`](app/js/ai/study.js#L1316)).
- Un **run con nombre** de 3 semanas, solo registrando: es el baseline del contrato.

**F2 · El fallo lleva a corrección, no a la misma tarjeta · `M`** *(con brazo de control)*
- Tras «Otra vez» en una tarjeta de texto (básica o cloze; las visuales tienen su propia revisión),
  un paso **«Tu corrección»** muestra el comentario del agente (si hubo intento escrito) y el
  pasaje. El lector escribe con sus palabras qué le faltó. El agente **solo juzga** contra el
  pasaje: veredicto y una frase. Si la acepta, se guarda como `card.mine = {text, ts, attemptUid}`.
- `mine` **no sustituye** `front`/`back`: se muestra encima de la respuesta original al girar, y el
  original sigue a un toque. Una reformulación equivocada nunca borra el material del libro.
- **Escritura por nivel, no universal.** La tarjeta fallada exige respuesta escrita al volver, en la
  misma sesión y en su siguiente día. El resto del repaso sigue igual de rápido. Escribir cuesta
  ciclos, y aquí entra solo donde aporta.
- **Brazo de control:** el hash de `card.uid` asigna cada tarjeta fallada a `ajuste` o `control`
  (50/50, estable entre dispositivos, sin estado). En `control` no hay paso de corrección, **pero sí
  la misma exigencia de escribir al volver**: los brazos difieren solo en el ajuste y el resultado
  se observa igual en los dos. Se analiza por brazo asignado, aunque el lector se salte el paso.
- **La regla aplicada:** el aviso de leech ofrece primero «Reformúlala tú» (pregunta y respuesta,
  juzgadas contra el pasaje). «Reescribir con el agente» solo aparece después de ese intento.
- Sin API key no hay juez, así que no hay `mine` ni experimento (`arm: null`). La reformulación sin
  validar no se guarda en la tarjeta.

**F3 · Contar lo que compone · `S`** · *en parte con P44 (2026-10-18): Análisis separa «Practicado»
(escrito o ejercicio) de «Solo girar» y enseña la calibración nota propia/veredicto. Falta «fallo con
corrección aceptada», que depende de F2.*
- **Ciclos válidos por libro y semana**, separados de la lectura, en la pantalla de análisis
  ([`analysis.js`](app/js/analysis.js), P25): *intento escrito con veredicto* y *fallo con
  corrección aceptada*. Los repasos de solo girar se cuentan aparte, no se suman.
- El cierre de sesión enseña ciclos con ajuste junto al «a la primera», que ya será honesto.
- La curva del atleta (acierto escrito diferido por semana) solo se pinta cuando la semana tenga
  N suficiente. Con menos datos, la pantalla lo dice en vez de dibujar ruido.

**Piezas.**
- [`app/js/ai/db.js`](app/js/ai/db.js): store `attempts`, `addAttempt`/`getAttempts(bookId)` y
  `card.mine` en el merge tarjeta a tarjeta.
- [`app/js/ai/study.js`](app/js/ai/study.js): registro en `gradeCurrent`/`checkRecall`/`undo`,
  paso «Tu corrección», escritura obligatoria en las tarjetas falladas, `mine` en `backHtml`, y
  leech con la nueva regla.
- [`app/js/sync/layout.js`](app/js/sync/layout.js): `attempts` viaja **por unión de `uid`**, sin
  conflicto posible porque nunca se editan. Mismo criterio que `reading_days`
  ([`layout.js:113-117`](app/js/sync/layout.js#L113-L117),
  [`:272-278`](app/js/sync/layout.js#L272-L278)).
- [`app/js/backup.js`](app/js/backup.js): `attempts` en `AI_STORES` (L34). Es la única vía por la que
  los datos salen del dispositivo, y solo si el usuario exporta (mismo principio que `usage-log.js`).
- `evals/learning.mjs`: calcula las métricas del contrato desde un backup exportado. Sin API.
- [`app/js/analysis.js`](app/js/analysis.js): sección «Practicado» (F3).
- [`templates.md`](templates.md): alinear el rol del agente de la plantilla 2 con el código
  (pregunta sí, borrador de respuesta no).
- Tests deterministas: comparador de cloze con casos dorados (acentos, mayúsculas, artículos),
  asignación de brazo estable y deshacer que retira el intento.

**Riesgos.**
- **Fijar un error en la tarjeta.** Una corrección equivocada que se repite se convierte en un
  error aprendido. Mitigación: juez contra el pasaje, `mine` como capa y nunca como reemplazo.
- **Inflar la propia métrica.** El lector reproduce mejor sus palabras. Por eso la primaria es el
  hueco de cloze (determinista, no depende de `mine`) y el juez de las básicas corrige siempre
  contra el pasaje y la respuesta original, **sin ver `mine`**.
- **Estrangular el volumen.** El paso de corrección cuesta tiempo y una llamada por fallo. Hay una
  valla de volumen en la secundaria (b).
- **N pequeño.** Con un solo lector haciendo dogfooding puede no llegarse a la potencia. Se declara
  tendencia, no se fuerza.
- **Contaminación entre brazos.** El mismo lector aprende a corregirse también en `control`. Eso
  sesga hacia no ver efecto, nunca hacia uno falso.
- **Crecimiento del store.** ~150 B por intento; 50 al día dan ~3 MB al año. Compactar lo de más de
  12 meses a agregados si molesta.

**Medida.** Lo que el usuario nota: su tarjeta fallada vuelve con *su* corrección, y la pantalla de
análisis separa lo practicado de lo mirado. Lo que decide si el ítem sigue: el contrato.

**Contrato (antes de implementar)** — formato de [`docs/EVALS.md` § EV5](docs/EVALS.md).
*Revisado el 2026-10-15, antes de arrancar el baseline:* la primaria era `exact` sobre cloze, y
`exact` solo perdona la forma (`consenso` ≠ `acuerdo`). Eso no es solo ruido: en F2 el brazo `ajuste`
entrena a decirlo con palabras propias (`mine`), así que el error **cae más en un brazo que en el
otro** y podía tapar un efecto real. Se cambia ahora porque ahora es barato: no hay datos ni análisis.
- **Batería:** no aplica la de personas (esa mide al agente; esto mide al lector). Cohorte = uso real en
  dogfooding, leído desde un backup exportado. **Pieza necesaria antes de *analizar* el baseline,
  no antes de arrancarlo:** `evals/learning.mjs` (sigue sin existir). Más el test determinista del
  comparador de cloze.
- **Métrica primaria (juez fijo, congelado):** `retencion_ajuste`. De las tarjetas de texto (cloze
  y básicas) falladas en un intento escrito (la **primera** falla de cada tarjeta en la ventana: una
  observación por tarjeta), el % juzgado correcto en su primer intento escrito de **un día
  posterior**. Se compara `ajuste` frente a `control`, **estratificado por tipo** (cloze / básica) y
  con el resultado de cada tipo publicado aparte. El juez:
  - corre **fuera de la app**, en `evals/learning.mjs`, sobre el texto guardado en `answer`;
  - es siempre el **mismo modelo y el mismo prompt**, y los dos entran en la **clave de caché**;
    temperature 0;
  - es **ciego al brazo y nunca ve `mine`**: compara la respuesta contra el hueco o el dorso
    ORIGINAL de la tarjeta y su pasaje;
  - los intentos cuya `cardHash` ya no coincide con la huella de la tarjeta actual (se editó
    después del intento) se **excluyen** de la primaria y se cuentan aparte: el juez no puede
    puntuar una respuesta contra un texto que no era el que el lector vio;
  - su veredicto se **congela en caché por `uid` del intento**: lo juzgado no se re-juzga. Cambiar de
    modelo o de prompt es un juez nuevo con clave nueva, y entonces se re-juzga TODO, nunca una mezcla.
  El `verdict` que guarda la app no sirve de primaria: lo da el modelo que el lector tenga en ese
  momento (BYOK), y un cambio de modelo a mitad de ventana rompe la comparación entre semanas. Queda
  como diagnóstico.
- **Umbral y N, con el ruido del juez dentro.** El juez se equivoca con sensibilidad Se y
  especificidad Sp. Si el error no depende del brazo (por eso es ciego), el contraste sigue siendo
  válido, pero la diferencia observada se **encoge** por el factor J = Se + Sp − 1:
  p_obs = Se·p + (1 − Sp)·(1 − p), y Δ_obs = J·Δ. Con n por brazo =
  (1,96 + 0,84)² · [p₀(1−p₀) + p₁(1−p₁)] / (p₁ − p₀)² sobre las proporciones *observadas*
  (α = 0,05 bilateral, 1−β = 0,8), para un efecto real de 0,60 → 0,75:
  juez perfecto **≈ 149**; Se = Sp = 0,95 (J = 0,90) **≈ 190**; Se = Sp = 0,90 (J = 0,80) **≈ 250**.
  El umbral de producto sigue siendo **+15 pp sobre el efecto corregido** (Δ_obs / J, con Se y Sp
  estimados en la regla (a)); el contraste de hipótesis se hace sobre lo observado. Que entren las
  básicas sube el volumen y compensa parte de esa N extra. Se y Sp salen de ~100 etiquetas, así que
  su intervalo es ancho: se usa el **extremo pesimista** del intervalo para fijar N.
- **Secundarias (tendencia, no gate):**
  (a) **`exact` sobre cloze, el suelo determinista**, publicado siempre junto a la primaria; y
  **control del juez**: un intento con `exact = true` que el juez da por malo es un error del juez y
  se cuenta como tal;
  (b) **valla de volumen:** el paso de corrección ≤ 15 % del tiempo de sesión en el brazo `ajuste`;
  (c) ciclos válidos por libro y semana (F3);
  (d) incidencia de tarjetas problemáticas por brazo, a largo plazo, que es la hipótesis de H1;
  (e) acierto escrito a la primera con intervalo previo ≥ 7 d (la curva del atleta).
- **Baseline: no existe.** `study_log` no sirve (autoevaluado y mal etiquetado, ver Diagnóstico 3).
  Primer paso: el run `learn-baseline-2026-11` (F1, 3 semanas, sin tocar la experiencia). Mide:
  acierto honesto a la primera, % de intentos escritos **por tipo**, brecha entre «Bien»
  autoevaluado y veredicto, **tarjetas de texto falladas por semana** (dimensiona la ventana de
  F2), y lo que piden las reglas de abajo.
- **Reglas de revisión, PRE-REGISTRADAS** (fijadas hoy, antes de mirar el baseline; se aplican en
  este orden al cerrarlo):
  (a) **Fiabilidad del juez.** ~100 respuestas escritas del baseline etiquetadas a mano,
  estratificadas por `exact` × juez (las cuatro casillas, no una muestra al azar que saldría casi
  toda de la diagonal). De ahí salen κ, Se y Sp. **Si κ < 0,7**, el juez no vale: la primaria pasa
  a `exact` sobre los cloze **literales** (plazos, artículos, cifras, enumeraciones) y F2 corre como
  **tendencia sin gate**.
  (b) **¿Hay paráfrasis?** Si **menos del 5 %** de las cloze escritas son paráfrasis correctas
  (juez «bien» con `exact` falso), el sesgo es despreciable en la práctica: `exact` vuelve a ser la
  primaria por simple y determinista, sobre cloze, con la N original (≈ 150-167 por brazo). El juez
  pasa a secundaria.
  (c) **Volumen.** Si al ritmo medido de intentos escritos fallados no se llega a la N que toque
  (la de (a)/(b)) en 6 semanas, F2 empieza como **tendencia sin gate**: antes de abrir, no después.
- **Privacidad.** `answer` es texto escrito por el lector. Sale del dispositivo exactamente por
  donde ya salen sus notas y sus mensajes: **su** sync (`books/<id>.json` en su Drive) y **su**
  backup. El juez de `learning.mjs` lo lee del backup que exporta quien analiza; nunca hay envío
  automático.
- **Time-box:** F1 = 3 semanas de baseline. F2 = **una** ventana de hasta 6 semanas o hasta
  150 por brazo, y **una segunda** solo si la primera queda en el umbral con n recalculado. Si no
  se mueve, se clasifica (volumen insuficiente / el ajuste no se retiene / el juez rechaza las
  correcciones / tarjetas irrecuperables) y se cierra con el hallazgo. F1 y F3 se quedan aunque F2
  no entre: el registro y la medida honesta valen por sí solos.
- **Si se verifica:** el brazo `ajuste` pasa al 100 %, se retira la asignación, y el resultado y
  el run se anotan en `docs/EVALS.md` como primera medida del lector, no del agente.

**Queda fuera a propósito:** tocar FSRS o su retención objetivo 0,9 · implementar el modelo de
niveles de práctica por concepto (aquí solo se registra `mode` como sustrato) · persistir el Feynman
y pasar sus expectativas no cubiertas a tarjetas (el store admitirá `kind` cuando llegue) · P17,
P21 F1-F2 y P41 · sustituir la llamada de corrección de cloze por la comparación local (aquí solo
mide) · cambiar la semántica de la racha · la mejora de generación al estilo Math Academy (huecos
cuya literal ES la respuesta: término, fecha, cifra), que es trabajo futuro del prompt de
generación de tarjetas y no de la medida.

### BR-39 · La primera visita recibe siempre el JavaScript del último despliegue

- Estado: Bloqueada (Luis: crear la regla de caché en Cloudflare)
- Hecha cuando: `curl -sI https://bookreader.raiatech.com/app/js/app.js` devuelve `cache-control: public, max-age=0, must-revalidate`.
- Esfuerzo: S
- Antes: TEC19

Tareas:
- [ ] BR-39.1 Regla de caché que respete las cabeceras del origen
- [ ] BR-39.2 Repetir el `curl`

Registro:
- 2026-12-27 · Bloqueada · viene del backlog antiguo; comprobado el 27-dic: sigue saliendo `max-age=14400` · orqui (worker)

Contexto:

#### TEC19 — Cloudflare: que `bookreader.raiatech.com` respete las cabeceras de caché · `S`

**El caso.** La zona `raiatech.com` tiene el «Browser Cache TTL» por defecto (4 h, verificado por la
API: `14400`), que **pisa** las cabeceras de la app: en el dominio propio JS y CSS llegan con
`max-age=14400`; en `pages.dev`, con `max-age=0`. El 2026-10-18 eso tuvo a la tablet y al móvil
horas con JS viejo mientras la etiqueta de versión decía la nueva. El service worker ya lo esquiva
(`17c9a6a`: network-first con `cache: 'no-cache'`, precache con `reload`), pero la PRIMERA visita
de alguien nuevo, sin service worker, aún puede llevarse JS de hasta 4 h tras un despliegue.

**Qué hacer (en el panel):**
Caching → Cache Rules → regla «BookReader: respetar cabeceras» → *Hostname equals
`bookreader.raiatech.com`* → **Browser TTL: Respect origin TTL**. No cambiar el ajuste de toda la
zona sin ver antes qué otros sitios cuelgan de ella.

**Hecho cuando** `curl -sI https://bookreader.raiatech.com/app/js/app.js` devuelve
`cache-control: public, max-age=0, must-revalidate`.

### BR-46 · Lo del móvil está comprobado en móviles de verdad

- Estado: Bloqueada (Luis: probarlo en un iPhone y en un Android)
- Hecha cuando: cada comprobación de la lista tiene fecha, dispositivo y resultado.
- Esfuerzo: S
- Antes: TEC12, TEC13 (lo hecho, en el histórico)

Tareas:
- [ ] BR-46.1 La pantalla no se apaga leyendo
- [ ] BR-46.2 Decidir si un trabajo que acaba con la app cerrada avisa en el móvil

Registro:
- 2026-12-27 · Bloqueada · viene del backlog antiguo; el código está hecho; desde el lab no hay dispositivo · orqui (worker)

## Lista

### BR-2 · Ningún libro sin texto ni mapa

- Estado: Lista
- Hecha cuando: `tools/br-audit` da texto en todos los libros, y ninguno se queda en un solo capítulo por no tener marcadores.
- Esfuerzo: M
- Antes: PDF8 (relacionadas: PDF7 y TEC20, en el histórico)
- Detalle: docs/EVALS.md

Tareas:
- [ ] BR-2.1 Trocear *Data Mesh*: abrirlo en la app, con el sync puesto, y usar el agente una vez
- [ ] BR-2.2 PDF8: juego de tres PDF de referencia y comprobar que ningún libro con índice real cambia de capítulos
- [ ] BR-2.3 PDF8: detector de encabezados para PDF sin índice, solo si pasa lo anterior
- [ ] BR-2.4 Decidir si se vuelven a subir los 13 PDF sin mapa: el MCP ya sabe borrar libros, así que no tienen por qué quedar duplicados

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; el 27-dic *Data Mesh* sigue sin texto en el sync; la tarea 1 pide un dispositivo con el fichero y no frena las demás · orqui (worker)

Contexto:

#### PDF8 — Índice sintético para documentos planos que no son legales · `M` · **pendiente de validar**

**El caso.** PDF6 sintetiza TOC con patrones de temario y texto legal (`TÍTULO`, `CAPÍTULO`,
`Artículo N.`, `Tema N`). Un informe, un paper o un resumen propio con encabezados visuales pero sin
marcadores no casa con ningún patrón y cae a **un capítulo**: mismo síntoma que PDF7, pero sin arreglo en
origen posible porque el PDF no es nuestro.

**Evidencia.** De los 12 libros con `chapters: 1`, diez son documentos de ese tipo (informes y resúmenes,
no legislación). `detectHeading` es conservador a propósito — línea corta, patrón al inicio, descartando
líneas que acaben en número de página — y esa prudencia es correcta: el riesgo aquí no son los falsos
negativos, es **romper el TOC de los 44 libros que hoy funcionan**.

**Diseño a validar.** Dos señales que `getTextContent()` ya da sin coste: altura de fuente
(`item.height`, tipografía de encabezado frente a cuerpo) y línea sin puntuación final con longitud
acotada. Un detector nuevo que **sólo actúa cuando `getOutline()` viene vacío**, exige ≥4 encabezados con
separación mínima entre ellos, y si no los encuentra se queda con un capítulo como hoy.

**Gate obligatorio antes de implementarlo:** gold set de tres PDF (un resumen MEAE plano, un resumen
Platzi plano y la Constitución del BOE como no-regresión) y comprobar que ninguno de los 44 libros con TOC
real cambia de capítulos. Sin ese gate no se toca el segmentador.

**Fuera, a propósito.** OCR y detección de tablas: otro problema (PDF escaneado), no éste.

### BR-13 · Explícame enseña en tres escalones: ejemplo, dibujo y definición

- Estado: Lista
- Hecha cuando: el modo nuevo está en producción y pasa su contrato en la batería; si no llega en dos ciclos, se deja el de hoy y se escribe.
- Esfuerzo: S
- Antes: P49
- Detalle: BACKLOG-HISTORICO.md § Grupo Singapur

Tareas:
- [ ] BR-13.1 Comprobar que los enfoques de la barra no se confunden con Explícame (contrato que quedó de P38)
- [ ] BR-13.2 Cambiar el modo y pasar la batería

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; `EXPLAIN_MODE` sigue como antes; tiene contrato y nada la frena · orqui (worker)

Contexto:

#### P49 — Escalera concreto → dibujo → definición en «Explícame» · `S` · **Singapur (CPA)**

**Qué es.** El método CPA de Singapore Math (concreto, pictórico, abstracto; viene de los tres modos
de Bruner) aplicado a la respuesta del agente. «Explícame» deja de dar un párrafo y responde en tres
escalones: (1) un **caso concreto** sacado del libro, con cita; (2) un **diagrama** que lo dibuja
(Mermaid, que ya pinta [`diagram.js`](app/js/ai/diagram.js)); (3) la **definición** del autor, con
cita. Se lee de arriba abajo y se para cuando se entiende.

**Por qué.** La revisión de *concreteness fading* (Fyfe, McNeil, Son y Goldstone, *Educational
Psychology Review*, 2014) encuentra que ir de lo concreto a lo abstracto supera tanto a empezar por lo
abstracto como a quedarse en lo concreto. Los libros técnicos suelen ir al revés: definición primero y
ejemplo después, si lo hay. Cuando un lector selecciona algo para pedir que se lo expliquen es
justo porque la definición no le ha bastado.

**Por qué es barato.** Un enfoque de la barra son tres cosas: su `MODE`, su `ask` y su etiqueta
([P38](BACKLOG-HISTORICO.md#p38--la-barra-de-selección-rehecha-compacta-y-enfoques-con-lo-que-vas-a-recibir--m--f1f2--2026-10-14--inspirado-en-gloss)).
No hay que crear un enfoque nuevo: se reescribe el `MODE` de Explícame. Así no crece la barra y no
aparece un «Explícame con dibujo» que haya que distinguir del otro.

**Reglas.**
- El escalón 2 es opcional: si el concepto no tiene forma (una definición jurídica, una frase de
  novela), se salta. Un diagrama decorativo es peor que ninguno.
- El caso concreto tiene que **venir del libro** con su ancla `[[aN]]`. Si el libro no trae ningún
  ejemplo, el agente lo dice y propone uno marcado como suyo. Nunca lo presenta como del autor.
- *Expertise reversal* (Kalyuga): al que ya sabe, lo concreto le estorba. Por eso la definición va
  **plegada al final y no se elimina**, y el orden no se fuerza en «Dilo más simple» ni en la objeción.

**Contrato (EV5, antes de tocar el prompt).** Baseline: la batería de Explícame del eval con el
`MODE` actual (run con nombre). Métrica primaria: % de respuestas cuyo caso concreto tiene cita
válida al libro (juez fijo: el ancla existe y el pasaje contiene el ejemplo) **≥ 80 %**. Secundarias:
la longitud media no crece más de un 30 % y no se confunde con los demás enfoques (el control
pendiente de P38). Time-box: 2 ciclos de prompt. Si no llega, se queda el `MODE` de hoy.

### BR-15 · El lector elige lo larga que es la respuesta

- Estado: Lista
- Hecha cuando: Ajustes ofrece Breve, Normal y Con matices en producción, y Breve mide como mucho el 60 % de Normal sin bajar la valla de citas.
- Esfuerzo: S
- Antes: P39

Tareas:
- [ ] BR-15.1 Los tres niveles en Ajustes → Agente
- [ ] BR-15.2 Medir la longitud y las citas por nivel
- [ ] BR-15.3 Cambiarlo por conversación, solo si se pide

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; tiene contrato y no depende de nada · orqui (worker)

Contexto:

#### P39 — Longitud de la respuesta, elegida por el lector · `S` · **inspirado en Gloss**

Gloss tiene tres niveles como ajuste global: «A sentence or three», «About a paragraph» y «Room for
nuance, up to a short paragraph or two». Ataca la queja de que el agente se enrolla. Nosotros fijamos
la longitud dentro de cada modo (`WHY_MODE`: 120 palabras como mucho) y en el prompt general.

- **F1** `S`: segmentado de tres niveles en Ajustes generales → Agente (*Breve · Normal · Con
  matices*). Se inyecta como una línea al final del bloque de sistema y **pisa** los topes de cada
  modo. Por defecto, *Normal* (= lo de hoy, sin cambio de comportamiento).
- **F2** `S` · si la señal lo pide: cambiarlo por conversación desde la cabecera del panel.
- **Excepciones:** artefactos (resumen, mapa, póster) y libretas tienen su propia forma y no lo
  heredan. Solo afecta a chat y acciones rápidas.
- **Contrato:** el eval mide la longitud media por nivel; *Breve* ≤ 60 % de *Normal*, sin que baje la
  pertinencia de citas por debajo de su valla en `evals/budgets.mjs`.

### BR-16 · Exportar solo lo que elijas

- Estado: Lista
- Hecha cuando: desde el panel se exporta libreta, chat o ambos, de cualquier conversación, y se copia o se imprime en PDF.
- Esfuerzo: M
- Antes: P8 (relacionada: P6)

Tareas:
- [x] BR-16.1 Exportar la conversación activa a Markdown (2026-07-03)
- [ ] BR-16.2 Elegir solo libreta, solo chat o ambos
- [ ] BR-16.3 Copiar al portapapeles e imprimir en PDF
- [ ] BR-16.4 Exportar desde la lista de conversaciones
- [ ] BR-16.5 Exportar los subrayados de un color (de P6)

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; comprobado: el panel sigue exportando solo la conversación activa · orqui (worker)

Contexto:

#### P8 — Exportar libretas y conversaciones · **fase 1 ✓** `M`
**Fase 1 hecha** (ver CHANGELOG): botón "Exportar" en el panel → `.md` de la conversación activa
(`buildConvoMarkdown`), **incluye el chat**, preserva formato y resuelve citas a pág./capítulo.
**v2 pendiente:** elegir *solo libreta / solo chat / ambos* desde un menú; formato **PDF** (print) y
copia al portapapeles; export desde la lista de conversaciones (no solo la activa).

<details><summary>Spec original</summary>
**Qué falta hoy.** El único export "legible" es [`buildMarkdown()`](js/backup.js) en Ajustes → Datos
(P3): un **volcado global** de TODAS las libretas + subrayados que, además, **omite el chat** (nunca lee
el store `messages`) y aplana las notas con `oneLine()` (pierde el formato/markdown). No hay forma de
exportar **una** conversación o **una** libreta concreta, ni desde donde se usan (el panel).

Distinguir de lo existente: **P3 = backup/restore** (JSON completo, cifra-nada, para *migrar* de
dispositivo, ida y vuelta). **P8 = export legible y selectivo** (para *compartir/archivar/estudiar*, solo
salida). No lo reinventa: reutiliza el patrón `download()` CSP-safe de backup.js.

- **Export por conversación desde el panel** (botón en la cabecera de Chat/Libreta), no solo el volcado
  global de Ajustes.
- **Incluir el chat:** transcripción de `messages` (rol + contenido), que hoy no se exporta. Opción de
  exportar *solo libreta*, *solo chat* o *ambos*.
- **Preservar formato:** no aplanar con `oneLine()`; respetar markdown de notas y las citas `[[aN]]`
  (idealmente resueltas a "cap. · pág." con `EpubReader.getPageInfo`).
- **Formatos:** Markdown de serie; valorar **PDF** (print-to-PDF del navegador, sin dependencias) y
  copia al portapapeles.
- Refactor menor: generalizar `buildMarkdown()` para aceptar un scope (`{ convoId }` | global) y una
  opción `includeChat`, en vez de duplicar lógica.
</details>

### BR-17 · El sync con Drive dice qué pasa y no se atasca

- Estado: Lista
- Hecha cuando: un libro que no sube dice por qué en su tarjeta, y un ciclo de Drive ya no busca cada fichero por nombre.
- Esfuerzo: M
- Antes: P7 (lo hecho, en el histórico)

Tareas:
- [ ] BR-17.1 «Solo notas» con su motivo real, también con Drive
- [ ] BR-17.2 Guardar el `fileId` del listado y usarlo al leer y escribir
- [ ] BR-17.3 Historial de versiones sin nombres repetidos ni hashes
- [ ] BR-17.4 WebDAV como otro proveedor, si alguien lo pide

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; comprobado: `drive-provider.js` sigue buscando por nombre y la tarjeta no da el motivo · orqui (worker)

Contexto:

#### Pendiente de P7 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#p7--sync-entre-dispositivos--fases-0-2-y-a-c--l))

`writeBinary`, no solo los 4 métodos de texto.
- **El sync de ficheros no dice nunca POR QUÉ no sube un libro** · `S` · **medido en uso real
  (2026-09-12).** Un libro de 113 MB llevaba días en el móvil sin subir y la tarjeta del otro
  dispositivo solo ponía *"Solo notas"*. La causa era legítima —pasa de `MAX_AUTO_UPLOAD` (50 MB),
  así que no se sube solo a propósito— pero **eso no se cuenta en ningún sitio**: hay que abrir el
  menú del libro en el dispositivo de origen para descubrir el botón "Subir a Drive (113 MB)".
  El badge dice lo mismo para cuatro situaciones distintas: no eres Pro, Drive desconectado,
  interruptor `sync_files` apagado, o el fichero pasa del techo. Y `Blobs.schedule()` hace `return`
  en silencio si `canTransfer()` es falso ([`blobs.js`](app/js/sync/blobs.js)) — con el agravante de
  que `isPro()` caduca sola a los 30 días sin revalidar ([`license.js`](app/js/license.js)), así que
  un dispositivo puede dejar de subir sin que pase nada visible.
  - **Arreglo:** que "Solo notas" lleve el motivo real (`title` + toque en táctil), y que el error de
    cuota —que **ya existe traducido** en `transferMessage`— llegue a la tarjeta en vez de morir en
    un evento que nadie pinta. Es decir la verdad que el código ya sabe, no lógica nueva.
- **Cachear el `fileId` del listado para eliminar el `findByName` por lectura/escritura** · `M` ·
  **la mitad estructural del diagnóstico de sync (2026-09-21, ver CHANGELOG).** Cada `read`/`write`
  de Drive hace un `files.list` previo ([`drive-provider.js`](app/js/sync/drive-provider.js)):
  un ciclo con ~20 libros y cambios son 40-60 peticiones, y con pushes con debounce de 4 s
  mientras se lee es fácil rozar el rate limit de Drive → 403 → el ciclo entero falla → reintento
  invisible en 90 s. La sospecha principal detrás del "abro la tablet y no sincroniza". El listado
  del inicio del ciclo **ya devuelve el `id` de cada fichero**: guardarlo en `sync_state` por path
  y usarlo en `read`/`write`/`exists` (con fallback a buscar si el fileId da 404) elimina el N+1.
  - *Hermano del bug de progreso arreglado el 2026-09-12 (ver CHANGELOG): el patrón que falla es
    siempre el mismo — el estado existe en `blobs.js` y no llega a la tarjeta.*
- **Pulir la vista de histórico de versiones (`recovery.js` · `listBooks`):** hoy la lista de
  libros sale fea — **nombres repetidos** (mismo título en varios `id`, p. ej. re-importados o
  datos de prueba) y **algunos son solo el hash/UUID** (cuando el libro no tiene título en los
  metadatos, cae a `info.title || id` → muestra el SHA-256). Mejoras: agrupar/deduplicar por
  título, mostrar el título real (buscar en la biblioteca local si el manifest no lo trae),
  y para los sin título usar un nombre legible + fecha en vez del hash crudo.

### BR-22 · Leer apuntes, artículos y notas, no solo libros

- Estado: Lista
- Hecha cuando: se sube un `.md`, un `.txt` o un `.html` en producción y se lee, se subraya y se pregunta como un libro.
- Esfuerzo: M
- Antes: P27

Tareas:
- [ ] BR-22.1 Constructor puro de EPUB
- [ ] BR-22.2 Markdown y texto plano
- [ ] BR-22.3 HTML de fichero y, después, artículo web
- [ ] BR-22.4 Varios ficheros a la vez

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; comprobado: hoy solo entran `.epub`, `.pdf` y `.bookreader` · orqui (worker)

Contexto:

#### P27 — Importar material suelto: apuntes, artículos y notas · `M`

**El hueco.** [`index.html` L233](app/index.html#L233) → `accept=".epub,.pdf"`. Un artículo web, un
`.md` de Obsidian, un `.txt`, un export de Notion: no entran. **Esto ya no es un lujo, es requisito de
entrada**: Gemini Notebook ingiere PDFs, webs, YouTube y audio (50 fuentes en gratis); Readwise Reader
se alimenta de clipper web, Kindle e Instapaper. El caso del usuario —«papers, apuntes y más
material»— no cabe hoy en la app.

**La decisión de diseño: no hay tercer lector.** El camino caro es un renderer de Markdown con su
propia paginación, su propio sistema de anclas y su propia integración con subrayados, segmentación,
retrieval, agente y sync. El barato es **envolver el texto en un EPUB mínimo en el cliente** —jszip ya
está vendorizado, [`vendor-loader.js`](app/js/vendor-loader.js) ya lo carga— y de ahí para dentro
**no cambia una línea**: paginación, CFI, subrayados, `bookText`, anclas `[[aN]]`, panel de IA,
flashcards y `sync/blobs.js` funcionan tal cual porque el registro dice `format: 'epub'`.

> ⚠️ **El detalle que hay que clavar a la primera: el EPUB generado debe ser DETERMINISTA.**
> El `id` es el SHA-256 del fichero ([`hashBuffer`](app/js/ai/db.js)). Si el zip lleva un timestamp,
> reimportar el mismo apunte produce **otro id** → biblioteca duplicada y, peor, **subrayados,
> sesiones y flashcards huérfanos**. Timestamps a cero, orden de entradas fijo, sin compresión
> variable. Es el primer test que hay que escribir, no el último.

**Fases:**
- **F1 — `js/import/text-epub.js`** `S`: función **pura** `buildEpub({ title, author, html })` →
  `ArrayBuffer` determinista. Test: dos llamadas con la misma entrada → mismo hash.
- **F2 — Markdown y texto plano** `S`: `accept` amplía a `.md,.txt`; conversión con el
  [`markdown.js`](app/js/ai/markdown.js) que **ya existe** para el panel (no se añade dependencia).
  Título: primer `# H1`, si no el nombre del fichero — y editable desde [P26](#br-20--cada-libro-tiene-ficha-completa-y-se-navega-por-ella).
- **F3 — HTML y artículo web** `M`: `.html` de fichero primero (sin red, sin CORS, sin CSP que
  negociar). **Pegar una URL es otra cosa y va aparte**: la CSP es estricta y de mismo origen —
  descargar una página ajena desde el cliente se choca con `connect-src` y con el CORS del sitio.
  Si se hace, es un Worker de Cloudflare que devuelve el HTML limpio, y **eso rompe la promesa
  local-first** → opt-in explícito, y nunca para un PDF.
- **F4 — Varios ficheros a la vez** `S`: soltar una carpeta de apuntes y que entren todos. Barato una
  vez F1 existe, y es lo que convierte «probé uno» en «migré mi carpeta».

**Referencia (2026-10-14):** [Gloss](https://www.usegloss.io/) entra por aquí: pegar texto con ⌘V en
cualquier sitio, abrir `.txt`/`.md`/PDF o pegar el enlace de un artículo (lo resuelve en su servidor,
`/api/import`). Confirma el orden de fases: pegar texto cabe en F2 (es el mismo camino que un `.txt`), es barato y es lo que más se usa;
el enlace web (F3) necesita servidor, igual que ellos.

**Lo que NO es esta épica:** escribir apuntes **dentro** de BookReader. Eso es un editor, es otra
épica, y hoy lo más parecido son las notas de subrayado y los campos `fill: 'user'` de las libretas
([`templates.js`](app/js/ai/templates.js)). Aquí solo se **lee lo tuyo**; si la señal aparece
(gente importando y re-exportando el mismo apunte), entonces se plantea editar.

**Coste oculto honesto:** un `.md` importado deja de estar vivo — editarlo en Obsidian no actualiza
la copia de BookReader. Hay que decirlo en la UI («copia del <fecha>»), no esconderlo. La alternativa
—sincronizar con la carpeta del usuario— es un producto distinto.

### BR-23 · El primer libro de ejemplo abre con preguntas listas

- Estado: Lista
- Hecha cuando: al abrir un ejemplo en producción salen 3 o 4 preguntas como chips y una de ellas llega al agente.
- Esfuerzo: S
- Antes: P40 (lo hecho, en el histórico)

Tareas:
- [ ] BR-23.1 Chips con preguntas por libro de ejemplo

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; la F1 está entregada; esta no depende de nada · orqui (worker)

Contexto:

#### Pendiente de P40 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#p40--biblioteca-vacía-con-libros-de-ejemplo-y-preguntas-listas--sm--f1--2026-12-21--activación))

**Pendiente:**

- **F2** `S`: al abrir uno, 3–4 preguntas preparadas salen como chips en el panel del agente (idea de
  Gloss: «Is he being elitist?»), para ver el producto funcionando en el primer minuto. Sin clave
  arranca la demo. Medida: cuántos llegan al primer mensaje; el evento «First book» ya distingue
  `sample` de `import`.

### BR-25 · Un agente entiende BookReader leyendo su documentación

- Estado: Lista
- Hecha cuando: `/llms.txt` y los dos de la ayuda responden 200, y un test falla si un enlace o una tool se desvía.
- Esfuerzo: S
- Antes: P62

Tareas:
- [x] BR-25.1 Gemelas `.md` de la ayuda (2026-12-20)
- [x] BR-25.2 `readOnlyHint` en las tools de lectura (2026-12-20)
- [ ] BR-25.3 `llms.txt` en la raíz y en las dos ayudas
- [ ] BR-25.4 Test de drift de enlaces y de tools
- [ ] BR-25.5 Dominio propio para el MCP, al abrir el sync (BR-5)

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; comprobado el 27-dic: los tres `llms.txt` dan 404 y no hay PR abierto que los traiga · orqui (worker)

Contexto:

#### P62 — La documentación para agentes: `llms.txt`, gemelas `.md` y las tools del MCP · `S`–`M` · **en marcha (20-dic-2026): gemelas y anotaciones hechas; el `llms.txt` lo lleva el agente de Orca**

**El caso.** Auditoría de la doc con consumidor-agente (20-dic-2026; método en la skill
`agent-facing-docs`, datos en `~/workspace/docs/docu-para-agentes-2026-12-20.md`). Con la ayuda
publicada (P57) y el MCP (P28) ya hechos, faltaba la capa que usa un agente: un índice, gemelas
`.md` y la descripción de las tools.

**Medido el 20-dic (antes).** `/llms.txt` → 404. `/es/ayuda/guias/<x>.md` → 404 (y el HTML no
llevaba `<link rel="alternate" type="text/markdown">`). El servidor MCP no declaraba
`readOnlyHint` en ninguna tool. La guía pública de MCP (`connect-an-agent`) da como URL
`bookreader-sync.luisgonzalezb93.workers.dev/mcp` (host de workers, en pruebas de Plus).

**Lo que sí estaba.** `AGENTS.md`, `mcp/README.md` (tools con ejemplos, OAuth, skills, prompts),
la guía pública de MCP, `referencia/formats-and-limits`, robots con `Content-Signal:
search=yes, ai-train=no` que deja pasar a los asistentes (Claude-User, Claude-SearchBot,
ChatGPT-User, OAI-SearchBot, PerplexityBot) mientras bloquea a los de entrenamiento, y
descripciones de tools que ya decían cuándo usarlas y cuándo no (`list_decks` manda a `get_deck`
y `next_cards`; `review_cards`, «sólo cuando el LECTOR ha repasado»).

**Hecho el 20-dic.**
- **Gemelas `.md`**: `on_post_build` en `docs-help/hooks.py` copia cada página a `<url>/index.md`
  (`/es/ayuda/guias/read-a-book/index.md`) y `overrides/main.html` la anuncia con
  `<link rel="alternate" type="text/markdown">`. `node scripts/build-help.mjs` regenera `help/`
  y `es/ayuda/` — HTML y gemelas se commitean, como el resto de la ayuda.
- **MCP**: `readOnlyHint: true` en las 19 tools de lectura (`toolsFor` en `mcp/src/tools.mjs`,
  por el verbo del nombre: `list_|get_|search_|read_` y `reading_stats`, `next_cards`; las de
  escritura van sin anotación) y test en `mcp/test/tools.test.mjs` (132 en verde). El cambio
  vale para el MCP local y el del Worker: los dos llaman a `toolsFor`.

**Falta.**
- `llms.txt` en la raíz (patrón del de FnF) y, por la v2.1, `/es/ayuda/llms.txt` y
  `/help/llms.txt` — **lo lleva el agente de Orca** (20-dic).
- URL pública del MCP con dominio propio (p. ej. `mcp.bookreader.raiatech.com`) cuando salga de
  la prueba de Plus; mientras tanto la página ya dice que está en pruebas ([Luis]).
- Test de drift: recorrer los enlaces del `llms.txt` y comprobar 200; que la lista de tools del
  README y la del servidor coincidan.

**Fuera.** Un `llms-full.txt` con todo volcado: la v2.1 pide índice + gemelas `.md`, y las
guidance de tools piden paginado.

### BR-38 · Un paper se lee sin texto falso y se cita bien

- Estado: Lista
- Hecha cuando: en el paper de prueba ninguna figura, tabla ni nota al pie entra en la prosa, y `[41]` lleva a su referencia.
- Esfuerzo: L
- Antes: P22

Tareas:
- [ ] BR-38.1 Figuras, tablas y gráficas fuera del texto (bug)
- [ ] BR-38.2 Notas al pie que parten frases (bug)
- [ ] BR-38.3 Resolver las citas `[41]`
- [ ] BR-38.4 Citar por sección y figura
- [ ] BR-38.5 Ficha de paper con columnas del usuario
- [ ] BR-38.6 Exportar a CSV y BibTeX
- [ ] BR-38.7 Matriz de literatura, tras BR-10

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; los dos primeros son bugs medidos y nada los frena; la base de conocimiento va detrás · orqui (worker)

Contexto:

#### P22 — Vertical investigador: papers y base de conocimiento · `L`

**Contexto (2026-07-28).** Medido sobre un paper real (ResNet, CVPR, dos columnas) pasando el
segmentador de producción [`segment-pdf.js`](app/js/ai/segment-pdf.js).

> **Panorama competitivo (investigado 2026-09-12).** El mercado está partido en **cuatro** categorías
> y conviene saber en cuál NO estamos:
> 1. **Descubrimiento** — Semantic Scholar, ResearchRabbit, Connected Papers, Consensus, scite.
>    Exigen índice y servidor. **Fuera de alcance permanente**, no es una decisión que revisar.
> 2. **Extracción estructurada + matriz** — [Elicit](https://elicit.com), SciSpace. Es el rival directo
>    de F5/F6. Elicit hace **columnas definidas por el usuario** (no plantilla fija), extrae sobre N
>    papers a la vez, cita a nivel de frase y **exporta CSV** —lo que sus propias reseñas destacan como
>    su punto fuerte—. Admite ~90% de acierto y recomienda verificar leyendo el original: confunde
>    tamaños de muestra y grupos.
> 3. **Lector puro** — Readwise Reader (el mejor lector PDF/web que existe, highlights que sincronizan
>    y **repaso espaciado diario de pago**), [alphaXiv](https://alphaxiv.org) (nativo de arXiv:
>    subrayas y **preguntas ahí mismo**, y con `@` traes contexto de **otros papers** — literalmente
>    [IA9](#br-10--preguntar-a-varios-libros-a-la-vez-desde-la-app)).
> 4. **Grounding genérico** — Gemini Notebook (ex NotebookLM, renombrado el 2026-07-16): 50 fuentes en
>    el plan gratis, PDFs + webs + YouTube + audio, citas a la fuente, y un Studio que genera **mapa
>    mental, flashcards, quizzes y tablas**.
>
> **Tres consecuencias que cambian decisiones de este backlog:**
> - **Generar artefactos ya no diferencia.** Google regala mindmap + flashcards + quiz sobre 50
>   fuentes. [P13](BACKLOG-HISTORICO.md#p13--resumen-elegante-citado---m--artefacto)/[P14](BACKLOG-HISTORICO.md#p14--mapa-mental---l--artefacto-de-marketing)
>   están bien y están hechos, pero **no son el foso**: no invertir más ahí.
> - **El campo de batalla declarado es «¿citan la página correcta?»** — hay comparativas dedicadas solo
>   a eso, y el líder del sector admite que hay que verificar a mano. Por eso **F1+F2 no son deuda
>   técnica: son el producto**. Si aquí se ancla a `§3.2` y el clic lleva *ahí*, se gana justo donde
>   ellos reconocen fallar.
> - **Nadie es end-to-end**: Zotero guarda la referencia, los lectores con IA guardan la lectura, y los
>   investigadores apilan dos herramientas (existe `zotero2readwise` por eso). El lado libre es el de
>   los **metadatos** → [P26](#br-20--cada-libro-tiene-ficha-completa-y-se-navega-por-ella).
>
> **Dónde queda el foso, en una frase:** el momento de la lectura, con citas verificables **y
> retención**. Readwise cobra por el repaso espaciado y Elicit/SciSpace no retienen nada; aquí
> [P10](BACKLOG-HISTORICO.md#p10--modo-estudiar-repetición-espaciada-in-app--ml---f1f3)/[P20](BACKLOG-HISTORICO.md#p20--continuidad-del-ciclo-flashcards--estudiar---entregada-2026-07-27--f1f4)
> ya están construidos. Es lo único del stack que ningún rival junta.

**Lo que SÍ aguanta** (comprobado, no asumido): el **orden de lectura a dos columnas**. `reconstruct()`
declara *"No dependemos de coordenadas"* y une por `hasEOL`; el orden del stream de pdf.js respeta las
columnas en un LaTeX típico. También cubren bien su parte el recorte de región + visión
([IA6](BACKLOG-HISTORICO.md#ia6--visión-explicar-lo-que-veo-figuras--fase-1--m)) para preguntar por una figura, y las
fórmulas en MathML.

> ⚠️ **F1 y F2 no son features: son corrección.** Hoy indexamos texto FALSO de un paper, y eso se
> propaga a citas, tarjetas y resúmenes. **No vender a investigadores antes de F1+F2**, y no construir
> la base de conocimiento (F5–F6) encima: acumular mala extracción no da una base de conocimiento, da
> N fichas erróneas que ahora *parecen* datos.

**F1 — Figuras, tablas y gráficas fuera del flujo de texto** · `M` · **bug**
Medido en la página 4: **~1.500 caracteres seguidos** de etiquetas del diagrama tratadas como prosa —
`3x3 conv, 512 3x3 conv, 512 … pool, /2 fc 4096 fc 4096 fc 1000 image output size: 112`. En la 5,
celdas de tabla (`1×1, 512 3×3, 512 1×1, 2048 ×3`) y ejes de gráfica (`0 10 20 30 40 50 … iter. (1e4)
error (%) plain-18 plain-34`). Todo eso entra en el índice BM25 y en el muestreo de flashcards. En un
libro no ocurre; en un paper **media página es figura o tabla**.
- Daños de borde medidos: el pie se pega sin separación (`34-layer residual` **`Figure 3.`** `Example
  network…`) y `stride of 2.` se fusionó con el eje en `stride of 2.0 10 20 30 40 50`.
- **Arreglo:** usar coordenadas (`transform[4]`/`[5]`) para descartar bloques fuera de la caja de la
  columna, y tratar `Figure N.` / `Table N.` como unidad propia. Es exactamente lo que hoy evitamos.

**F2 — Notas al pie que parten frases** · `S`–`M` · **bug**
Literal del final de la página 3: `F = W2σ(W1x) in which σ denotes` **`2This hypothesis, however, is
still an open question. See [28].`** `ReLU [29`. La frase era *"σ denotes ReLU"*. **El pasaje indexado
dice otra cosa → produce citas literalmente falsas.** Mismo arreglo que F1: el pie está fuera del
cuerpo de la columna.

**F3 — Las citas `[41]` están muertas** · `M`
En un paper `[41]` es un enlace. Hoy no lleva a ningún sitio y, peor, la sección References está
**filtrada como front matter**: `FRONT_MATTER_RE` ([retrieval.js L151](app/js/ai/retrieval.js#L151))
incluye `references|bibliograf`. Correcto para un libro, **al revés para un paper** — ahí la
bibliografía es contenido de primera clase. Resolver `[41]` → *Simonyan & Zisserman, VGG* + salto es
barato una vez deja de descartarse.

**F4 — Citar por sección y figura** · `S`
`§3.2` y `Fig. 3`, no `pág. 4`. Es lo que se pega en un manuscrito o en un review. Hermana de
[P21·F3](#br-37--estudiar-una-oposición-de-principio-a-fin) (`art. 103.1`).

---

##### Base de conocimiento (F5–F7) — *la libreta YA es la primitiva*

[`templates.js`](app/js/ai/templates.js) define fichas con **campos tipados** (`key`,
`type: 'text'|'list'`, `fill: 'agent'|'user'`). Eso no es «una plantilla de notas»: es un **registro
estructurado por documento**. Una ficha de paper es una plantilla más, no arquitectura nueva.

Lo que falta no es dónde guardar: es que **cada libreta es una isla**. Un `key` como `metodo` existe
en 40 papers y nadie los junta nunca.

**F5 — Ficha de paper: columnas del USUARIO, no plantilla fija** · `S` (dado F1–F2)

> **Corrección de diseño (2026-09-12, tras investigar el mercado).** La versión original de F5 era
> «una plantilla `ficha-paper` con estos 9 campos». Elicit demuestra que el valor **no** está en los
> campos que elegimos nosotros: está en que **el investigador defina sus columnas** —cada revisión de
> literatura pregunta cosas distintas— y eso ya existe aquí en
> [`custom-templates.js`](app/js/ai/custom-templates.js). Así que F5 **no es arquitectura**: es
> publicar la de abajo como **plantilla de fábrica de ejemplo**, y que F6 alinee por el `key` de
> *cualquier* plantilla, no de una fija. El coste de equivocarse era grande: con campos fijos, el
> primer usuario que quisiera una columna propia se quedaba fuera de la matriz entera.

Plantilla de ejemplo (punto de partida editable, no contrato):
```
pregunta        text   agent   ¿qué pregunta responde?
metodo          text   agent   diseño, no resultados
datos           text   agent   n, fuente, periodo
comparacion     list   agent   contra qué se mide (baselines)
resultado       list   agent   con CIFRA y ancla [[aN]]
limitaciones    list   agent   las que EL PAPER declara
────────────────────────────────────────────────────────
vale_para_mi    text   user    por qué lo estoy leyendo
no_me_convence  list   user    dónde flaquea, a mi juicio
citar_para      text   user    en qué sección de MI paper
```
Tres decisiones que **sí** son contrato, y aplican a toda columna venga de donde venga (aquí somos
mejores que Elicit, que mezcla extracción y juicio y luego te pide que verifiques):
1. **«No consta» es un valor legal.** Si el modelo debe rellenar `n` sí o sí, se lo inventa. Un dato
   de método falso es peor que un hueco.
2. **Cada campo lleva su ancla `[[aN]]`.** Sin cita a la página la ficha no es verificable → no sirve
   para citar.
3. **La frontera `agent`/`user` no es arbitraria.** Lo mecánico (qué dice el paper) lo extrae la IA;
   **el juicio lo escribe el usuario**. Es la tesis ICAP de esta épica y además es lo correcto
   profesionalmente: si la IA escribe «esto flaquea en X», el investigador firma una opinión ajena.

**F6 — Matriz de literatura** · `M` · **depende de [IA9](#br-10--preguntar-a-varios-libros-a-la-vez-desde-la-app)**
Filas = papers, columnas = los `key` de la plantilla **que el usuario haya elegido para esa
revisión** (ver corrección en F5). **Es el entregable real de una revisión de literatura**, y es lo
que Elicit vende. Sale casi gratis en cuanto los `key` son *los mismos* en todas las fichas — de ahí
la única disciplina de diseño que importa: **claves estables y valores cortos, no prosa libre**. El
ámbito natural de una matriz es **la estantería**, igual que en [IA9·D](#br-10--preguntar-a-varios-libros-a-la-vez-desde-la-app):
una estantería *es* una literatura.
Necesita lo único estructural de esta épica —que el agente vea más de un documento, porque para un
investigador la unidad no es un documento sino **una literatura**—, pero eso **ya no vive aquí**:
está diseñado en [IA9](#br-10--preguntar-a-varios-libros-a-la-vez-desde-la-app), y resultó
bastante más barato de lo que esta épica asumía (el corpus ya está persistido en `bookText` y
`study.js` ya tiene el patrón de leerlo sin abrir el libro). F6 es la **capa de agregación** encima:
recorrer las fichas, alinear por `key`, pintar la tabla.

**F7 — Exports que alimentan SU sistema** · `S`–`M` · **posicionamiento** · *va ANTES que F6*
El investigador **ya tiene** base de conocimiento —Zotero, Obsidian, Notion, con años de notas—. El
coste de cambio es brutal y esa pelea no se gana. **Nuestra posición no es el almacén, es el momento
de la lectura.** Así que la salida correcta no es retenerlo: es alimentar la suya — Markdown con
`[[wikilinks]]`, **BibTeX** de la referencia, **CSV** de la matriz. [P8](#br-16--exportar-solo-lo-que-elijas)
ya montó el patrón `download()` CSP-safe: son formas nuevas, no un sistema nuevo.
*«Lee aquí, se archiva allí»* se acepta mucho más fácil que *«múdate»*.
**El CSV es la pieza que más pesa** —las reseñas de Elicit lo señalan como su punto fuerte— y no
necesita esperar a F6: exportar **una** ficha ya es una fila. Por eso F7 se adelanta a F6. El BibTeX
depende de tener `year`/`venue`/`doi`, que los pone [P26](#br-20--cada-libro-tiene-ficha-completa-y-se-navega-por-ella).

**Ventaja que ya tenemos gratis — pero con el matiz corregido (2026-09-12):** manuscritos sin
publicar, material de peer review y PDFs de pago. Elicit/SciSpace/Gemini Notebook son servidor: el PDF
sube. Con BYOK + IndexedDB **el paper no sale del dispositivo**, y a un investigador eso le importa.
**Lo que ya NO es cierto es que esto sea exclusivo:** hay local-first de sobra (Empty, HAVEN, NovaKit
BYOK, PDFgear, y todo el stack AnythingLLM/Ollama/LM Studio). Lo raro no es «local», es **local y web
sin instalar nada, en cualquier dispositivo, con sync propio** — así hay que redactarlo en la landing
del nicho, o la afirmación se cae al primer lector informado.

**Orden (revisado 2026-09-12 tras la investigación de mercado):**
**F1+F2** (ya no «corrección»: es el eje competitivo — citar la página correcta) →
[**P26**](#br-20--cada-libro-tiene-ficha-completa-y-se-navega-por-ella) (metadatos: el
enchufe con el mundo Zotero, y sin ellos no hay BibTeX) →
[**P27**](#br-22--leer-apuntes-artículos-y-notas-no-solo-libros) (requisito de entrada: todos
los rivales ingieren web y texto suelto) → **F3+F4** (baratas, y cierran visiblemente F1+F2) →
**F5** (barata: es publicar una plantilla, no arquitectura) → **F7** (CSV/BibTeX; adelantada a F6) →
[**IA9 A+B**](#br-10--preguntar-a-varios-libros-a-la-vez-desde-la-app) → **F6**.

**Lo que esta revisión saca del plan, explícitamente:** descubrimiento de papers, más artefactos
generados por el agente, y vender la privacidad como exclusiva.

### BR-40 · En el móvil, un salto cae en la página del subrayado

- Estado: Lista
- Hecha cuando: un test que salta con las barras a medio aparecer cae en la página del subrayado, y está en producción.
- Esfuerzo: S
- Antes: TEC22

Tareas:
- [ ] BR-40.1 Leer la escala en curso, o esperar a que acabe la transición, con su test

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; bug abierto: `sinEscala` sigue leyendo `style.transform` · orqui (worker)

Contexto:

#### TEC22 — En móvil, un salto con las barras apareciendo cae una página antes · `S` · **bug**

**El caso.** En móvil, ir a un subrayado o a un marcador mientras las barras se están mostrando deja al
lector una página antes. Lo halló el PR 12 (20-dic-2026) y es anterior a él.

**Causa.** `sinEscala` ([`epub-reader.js`](app/js/epub-reader.js)) deshace el encogido del viewport con la
escala final, leída de `style.transform`, y no con la que hay en ese momento de la transición.

**Qué hacer:** leer la escala en curso (`getComputedStyle(vp).transform`) o esperar a que termine la
transición antes de medir. **Hecho cuando** un test que salta con las barras a medio aparecer cae en la
página del subrayado; `tests/reader-scale-position.spec.ts` ya espera a que paren y no lo cubre.

### BR-41 · Los hallazgos menores de la auditoría de seguridad quedan cerrados

- Estado: Lista
- Hecha cuando: los puntos que el informe deja abiertos están corregidos, con test, y desplegados.
- Esfuerzo: S
- Antes: TEC10
- Detalle: docs/security-audit-2026-10-05.md

Tareas:
- [x] BR-41.1 Hallazgos 1, 2 y 4: aplicados el 22-oct y vistos en producción (2026-12-27)
- [ ] BR-41.2 Hallazgo 5: `redirect_uri` con lista propia
- [ ] BR-41.3 Hallazgo 6: comparaciones de tiempo constante

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; comprobado: las cabeceras están en producción y los dos menores siguen en el código · orqui (worker)

Contexto:

#### TEC10 — Auditoría de seguridad (2026-10-05) · `S`–`M` · **pendiente**

Revisión con el workflow de seguridad del contenedor. Informe completo:
[`docs/security-audit-2026-10-05.md`](docs/security-audit-2026-10-05.md). Veredicto: **nada crítico**;
dos medios que conviene cerrar antes de crecer, y deuda menor.

**Estado (2026-10-22): hallazgos 1, 2 y 4 aplicados; sin desplegar.** `esc()` de
[`markdown.js`](app/js/ai/markdown.js) pasa ya por `escapeHtml` (comillas incluidas) y la URL del
enlace va con `encodeURI` + comillas forzadas a `%22`/`%27` y `rel="noopener noreferrer"`; el nuevo
test de [`tests/render.spec.ts`](tests/render.spec.ts) («la URL de un enlace del modelo no inyecta
atributos») lo fija sobre el DOM, no sobre el string. La constante `HEADERS` de
[`scripts/build-pages.mjs`](scripts/build-pages.mjs) —origen de `dist/_headers`— lleva `nosniff`,
`X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `frame-ancestors 'none'`
en una segunda política CSP (el CSP del `<meta>` no puede expresarlo) y HSTS **sin**
`includeSubDomains` (raiatech.com sirve más apps). `corsHeaders` del gateway ya no cae a
`allowed[0] || '*'`: sin origen permitido no emite `ACAO`. **Sigue abierto:** 5 (`redirect_uri` sin
allowlist propia) y 6 (comparaciones no constantes en `share`).

**1 · XSS latente en el render de markdown (Medio, CONFIRMADO).** `esc()` en
[`js/ai/markdown.js`](app/js/ai/markdown.js) escapa `& < >` pero **no las comillas**, y la URL de un
enlace `[x](url)` se inserta cruda en `<a href="$2">`. Una `"` cierra el atributo e inyecta otros
(p. ej. `onmouseover`). Reproducido ejecutando la función real:
`mdToHtml('…[e](https://evil/"onmouseover="alert\`document.domain\`)')` → `<a href="https://evil/"
onmouseover="alert\`document.domain\`" …>`. Importa porque la salida viene del LLM y el LLM lee el
contenido del libro → un EPUB/PDF hostil puede fabricar el enlace (prompt injection).

- **Por qué Medio y no Crítico (no inflar):** el CSP `script-src 'self' 'wasm-unsafe-eval'` **no**
  lleva `'unsafe-inline'`, así que el navegador bloquea los handlers inline. Hoy el impacto es
  inyección de atributos / spoofing de UI, no ejecución — pero queda **a una directiva de CSP** de
  ser Alto, y el `drive_refresh_token` vive en `localStorage`.
- **Fix (2 líneas):** escapar también `"` y `'` en `esc()` (o reusar [`js/ui/escape.js`](app/js/ui/escape.js),
  que es lo que manda AGENTS.md: «escapar SIEMPRE con `escape.js`») y `encodeURI` en el `href`.

**2 · Faltan headers de seguridad (Medio).** `dist/_headers` solo define `Cache-Control`; no hay
`X-Frame-Options`/`frame-ancestors` (clickjacking), `X-Content-Type-Options: nosniff` ni
`Referrer-Policy`. El CSP va por `<meta>`, que no puede expresar `frame-ancestors`. HSTS a confirmar
en Cloudflare. Fix: añadirlos en `dist/_headers` (o `_headers` de Pages).

**3 · Menores (Bajo).**
- Gateway CORS cae a `allowed[0] || '*'` para orígenes no permitidos en vez de omitir `ACAO`
  ([`workers/gateway/src/index.js`](workers/gateway/src/index.js) `corsHeaders`); incoherente con
  `share`/`auth`, que sí lo omiten. Quitar el `|| '*'`.
- `redirect_uri` reenviado a Google sin allowlist propia ([`workers/auth/src/index.js`](workers/auth/src/index.js)).
- Comparaciones de token no constantes en `share` (`usage`, `stats`).

**Sin hallazgos (verificado, no reworkear):** `.env` nunca commiteado ni en `dist/` (build con lista
blanca), `npm audit` limpio (raíz y `mcp`), CORS con allowlist y fail-closed en `share`/`auth`, diseño
de compartir por enlace (id de 128 bits, clave en el fragmento, bytes cifrados), CSP estricta en
scripts, Mermaid `securityLevel: 'strict'`, `drive_refresh_token`/`ai_key` excluidos de backup y sync.

### BR-42 · El CI cubre también los Workers y el MCP

- Estado: Lista
- Hecha cuando: cada PR corre los tests de los Workers y del MCP, y el lint sale sin avisos.
- Esfuerzo: S
- Antes: TEC21 (lo hecho, en el histórico)

Tareas:
- [x] BR-42.1 Lint y `npm test` en cada PR (2026-12-19)
- [ ] BR-42.2 Tests de los Workers y del MCP en el CI
- [ ] BR-42.3 `tests/tmp-touch.spec.ts`: test o borrar
- [ ] BR-42.4 Los 6 avisos de ESLint
- [ ] BR-42.5 Decidir si el swipe se escucha en `.study-stage`

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; son restos de una entrega y nada los frena · orqui (worker)

Contexto:

#### Pendiente de TEC21 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#tec21--lint-en-verde-y-ci-en-cada-push--))

- `tests/tmp-touch.spec.ts` no corre en CI: es una sonda sin aserciones. Convertirla en test o borrarla.
- Los tests de los Workers y del MCP (`test:gateway`, `test:share`, `test:sync`, `test:mcp`…) siguen
  siendo solo locales.
- 6 avisos de ESLint (`no-unused-vars`) que no rompen el lint.
- Lo que destapó `study-interaction.spec.ts:182` (22-dic-2026; el test ya está arreglado). Si se
  empieza a deslizar mientras la tarjeta aún gira (0,55 s tras «Mostrar respuesta») y desde un punto
  donde todavía no está dibujada, el dedo cae en `.study-stage`, que no tiene `pan-y`. El navegador se
  queda el gesto (`pointercancel`) y no se califica. No hay nota errónea ni se pierde nada: basta con
  volver a deslizar. Si alguna vez molesta, habría que escuchar el swipe en `.study-stage` (con
  `pan-y`) en vez de en `.study-card3d`; solo `pan-y` no basta, porque el gesto no empieza en la
  tarjeta. Decidir si vale la pena; hoy no hay queja.

### BR-45 · La app aprovecha lo que ya da el navegador

- Estado: Lista
- Hecha cuando: el manifest lleva `id` y accesos directos, abrir un libro tiene transición y las listas largas no pintan lo que no se ve, todo en producción.
- Esfuerzo: M
- Antes: TEC15, TEC16, TEC17, TEC18
- Detalle: BACKLOG-HISTORICO.md § Técnico

Tareas:
- [ ] BR-45.1 Manifest: `id`, `shortcuts` y `display_override`
- [ ] BR-45.2 `content-visibility` en las listas largas
- [ ] BR-45.3 Transición al abrir y cerrar libro
- [ ] BR-45.4 Elegir destino al exportar, solo en Chromium

Registro:
- 2026-12-27 · Lista · viene del backlog antiguo; comprobado: nada de esto está en el código · orqui (worker)

Contexto:

#### TEC15 — View Transitions al abrir y cerrar libro · `S`

**El caso.** Abrir un libro es el corte más duro de la app: se cambia el layout entero y se repinta el
iframe del EPUB. `document.startViewTransition()` (Chrome 111 · Safari 18 · Firefox 144) da un
cross-fade nativo con una línea, **degrada solo** donde no exista y no necesita polyfill.

**A vigilar.** No dar `view-transition-name` al contenedor del iframe: al tomar la captura del estado
nuevo su primer pintado puede no estar listo y se cuela un frame en blanco. Que la transición cruce
el **shell** (estantería ↔ lector) y el iframe aparezca ya montado.

#### TEC16 — `content-visibility: auto` en las listas largas · `S`

Biblioteca, subrayados, marcadores, resultados de búsqueda y el selector de mazos pintan todas sus
filas aunque estén fuera de pantalla. `content-visibility: auto` (Chrome 85 · Safari 18 · Firefox 125)
deja que el navegador se salte layout y pintado de lo que no se ve. Con `contain-intrinsic-size`
puesto, o la barra de scroll baila al desplazarse rápido.

#### TEC17 — Manifest: `id`, `shortcuts` y `display_override` · `S`

Al manifest le faltan tres cosas que ya cuestan cero:

- **`id`** (Chrome 96 · Safari 17). Sin él, la identidad de la app instalada se deriva de `start_url`:
  mover algún día la página de arranque deja **huérfanas** las instalaciones que ya existen. Ponerlo
  ahora es gratis; ponerlo después no las arregla.
- **`shortcuts`** (Chrome 96 · Safari 17.4). «Continuar lectura» en la pulsación larga del icono — la
  acción que el usuario quiere el 90 % de las veces.
- **`display_override`** (solo Chromium). Habilita `window-controls-overlay` en escritorio.

**Ojo con `file_handlers`, que ya está declarado.** Funciona en escritorio (Chrome 102) pero **Chrome
Android no lo soporta** (`chrome_android: false` en BCD). En Android la vía que funciona para "abrir
este .epub" es `share_target`, que ya está — no construir asociación de ficheros en Android sobre esa
clave.

#### TEC18 — File System Access para export e import · `M` · **solo Chromium**

`.bookreader` y el `.apkg` de Anki salen hoy por descarga. `showSaveFilePicker` (Chrome/Edge 86 ·
Chrome Android 132; **sin** Safari ni Firefox) permite elegir destino, y con `showDirectoryPicker` +
un handle recordado, apuntar la biblioteca a una carpeta real del disco en vez de depender solo de
Drive para la copia local.

**Solo mejora progresiva**: el camino de descarga se queda como fallback. En iOS Safari estas APIs no
existen y no hay negociación posible.

### BR-59 · Una subida o una apertura de la app no gastan la cuota diaria de D1

- Estado: Lista
- Hecha cuando: una tanda como la del 1-ene-2027 (1.334 inserciones de blob y 1.318 lecturas del manifest) lee menos de 100.000 filas de D1, medido con la Analytics API (`d1QueriesAdaptiveGroups`), y ningún día de pruebas pasa del 25 % de las 5 M diarias.
- Esfuerzo: M
- Antes: sin código (relacionadas: BR-5, BR-55)

Tareas:
- [ ] BR-59.1 Contador de bytes por persona y tipo (y del total del servicio) escrito en la misma transacción que el `INSERT` del blob y descontado al borrar: fuera los dos `SUM(size) FROM blobs` de `reserve()` (`workers/sync/src/index.js`)
- [ ] BR-59.2 El espacio usado de BR-55 y el recuento de objetos por persona salen del contador: fuera `SELECT kind, state, SUM(size) … FROM blobs WHERE user = ? GROUP BY kind, state` y `COUNT(*) FROM objects WHERE user = ?`
- [ ] BR-59.3 El manifest no se vuelca entero en cada ciclo: `since` o ETag en `/v1/list`, con el ciclo de la app y el test del sync actualizados
- [ ] BR-59.4 Medir la tanda antes y después con `d1QueriesAdaptiveGroups` y dejar las cifras en `CHANGELOG.md`

Registro:
- 2027-01-02 · Lista · correo de Cloudflare «D1 operations are nearing the daily cap»: el 1-ene se leyeron 4,62 M de 5 M filas y tres consultas suman el 95 % · hermes

Contexto:

El 1-ene-2027 la base `bookreader-sync` leyó **4.621.309 filas** de un tope gratuito de 5 M al día (escritas, 25.521 de 100 k; 37.178 consultas para 25.481 peticiones) y Cloudflare mandó el aviso. Fue un día de pruebas con la licencia de pruebas, que escribe en la biblioteca real (1.077 objetos): 1.334 inserciones de blob y 1.318 lecturas del manifest. El 29-dic ya pasó algo parecido (3,74 M).

- **`reserve()`** (`workers/sync/src/index.js`): el `INSERT INTO blobs` con la guarda de cuota suma `size` de `blobs` por persona y tipo **y de la tabla entera** (todos los usuarios) en cada intento: 1.334 intentos → 2.498.226 filas (54 %). Crece con la tabla y la paga también el intento que no inserta.
- **Espacio usado** (el aviso de BR-55): `SELECT kind, state, SUM(size) … FROM blobs WHERE user = ? GROUP BY kind, state`, 462 veces → 927.608 filas (20 %).
- **Manifest**: `SELECT path, name, etag, size, kind, updated_at FROM objects WHERE user = ?`, 1.318 veces → 899.486 filas (19,5 %); con la biblioteca llena son unas 700 filas por sincronización.
- **Recuento**: `COUNT(*) FROM objects WHERE user = ?`, 209 veces → 195.914 filas (4 %).

Al llegar al tope, D1 deja de responder hasta las 00:00 UTC y se caen el sync y el MCP. El arreglo es la consulta, no el tráfico de pruebas, y los topes por persona y del servicio siguen igual.

## Idea

### BR-7 · El gateway aguanta varios usuarios a la vez y se gestiona sin SQL

- Estado: Idea
- Esfuerzo: M
- Antes: MON1 (lo hecho, en el histórico)
- Detalle: DECISIONS.md § ADR-021

Tareas:
- [ ] BR-7.1 Cola o varias claves, solo si hay colisiones reales
- [ ] BR-7.2 Listar tokens, ver su uso y revocar
- [ ] BR-7.3 `POST /pro-token`: licencia válida, token de Plus; un reembolso lo revoca (con BR-4)
- [ ] BR-7.4 Botón de la demo en el onboarding del panel

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; solo hace falta si aparecen colisiones o al cobrar Plus · orqui (worker)

Contexto:

#### Pendiente de MON1 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#mon1--gateway-de-tokens-propios-proxy-openai-compatible-sobre-nan--ml--f1-))

- **F2 — Concurrencia** `S`–`M`: cola (Durable Object) o pool de keys. Solo si F1 muestra colisiones
  reales.

#### Pendiente de MON1 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#mon1--gateway-de-tokens-propios-proxy-openai-compatible-sobre-nan--ml--f1-))

- **F4 — Gestión** `S`: listar tokens, uso, revocar (CLI ampliada o mini-admin).

**Enlace con MON2 (licencias Polar) — los tokens Pro no se emiten a mano.** El flujo natural:
`license key válida → POST /pro-token` — el gateway valida la key contra la API de Polar **server-side**
(sin depender del cliente) y emite/renueva un token con routing de tier Pro (→ el modelo bueno). Dos
consecuencias de diseño *baratas ahora, caras después*: (1) la tabla de tokens en D1 lleva campo
`license_key` **desde F1** aunque vaya vacío (evita migración); (2) el módulo de licencia de MON2
expone la key para este flujo. Revocación de key en Polar (reembolso) → revocar sus tokens en el
gateway (job o check perezoso al validar el token).

### BR-10 · Preguntar a varios libros a la vez desde la app

- Estado: Idea
- Esfuerzo: L
- Antes: IA9, P59, IA10 (lo hecho, en el histórico)

Tareas:
- [ ] BR-10.1 Decidir el plan: índice del sync o recorrido local
- [ ] BR-10.2 Puntuar por libro y mezclar, sin cambio visible
- [ ] BR-10.3 Ámbito «esta estantería» en la conversación, con la cita que dice de qué libro viene
- [ ] BR-10.4 Contrato de coste por pregunta

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; falta decidir si va con Plus o en local; `P59` ya decía «sin decidir» · orqui (worker)

Contexto:

#### IA9 — Retrieval multi-fuente (cruzar libros, papers y posts) · `M`

**El caso.** «El paper, el post y las docs dicen cosas distintas de lo mismo; quiero **esa**
comparación.» Hoy es imposible: [`retrieval.js`](app/js/ai/retrieval.js) mantiene `let index = null`,
un singleton con `key` de UN libro. Desbloquea [P22·F6](#br-38--un-paper-se-lee-sin-texto-falso-y-se-cita-bien)
(matriz de literatura) y el caso del lector que se prepara un tema con fuentes heterogéneas.

**Tres de las cuatro piezas duras YA existen** (verificado 2026-07-28):
1. **El corpus está persistido.** Store `bookText` (`{bookId, annotatedText, tokenEstimate}`) + `anchors`
   en [`db.js`](app/js/ai/db.js). Indexar un libro cerrado **no** reabre el EPUB ni repagina el PDF:
   es leer de IndexedDB y tokenizar.
2. **Hay precedente de usarlo sin abrir el libro.** [`study.js` L322](app/js/ai/study.js#L322)
   (`passagesFor`) ya lo hace para la cola diaria — *"la cola diaria cruza libros y ninguno tiene por
   qué estar abierto ni indexado"*—, con caché por libro y **liberación al cerrar sesión** («si no,
   serían varios MB retenidos por libro»). **Copiar ese patrón de memoria, no inventar otro.**
3. **Ya se navega a otro libro.** `goToSource` usa `#book=<id>&loc=<cfi|página>` y el router **abre**
   el libro si no está abierto. Una cita de una fuente cerrada ya es clicable.

> ⚠️ **Las dos trampas del arreglo obvio.**
> **(a) No convertir el índice en una sopa multi-libro.** ~15 llamadas asumen que «el índice» es «el
> libro abierto»: `allPassages()` alimenta el muestreo de flashcards y
> [flashcards.js L553](app/js/ai/flashcards.js#L553) ya avisa del peligro. Se corromperían **en
> silencio** (mazos con tarjetas de tres libros).
> **(b) Top-k global es PEOR para este caso de uso.** Devuelve 8 pasajes del documento más largo y
> verboso. No queremos los mejores pasajes del corpus: queremos **qué dice cada fuente**. La
> comparación exige representación equilibrada, no ranking puro.

**Diseño:**
- **A — El singleton se queda y significa «libro activo».** Nada se vuelve multi por defecto; lo multi
  es **opt-in y se pide por su nombre**. Encima, una capa explícita:
  ```
  Map<bookId, index>   con presupuesto y desalojo LRU
  Retrieval.load(bookId)                    // bookText+anchors → parse → índice, cacheado
  Retrieval.searchAcross(ids, q, kPorFuente)
  ```
- **B — Ids cualificados (`bookId:a12`).** `a12` existe en los tres libros; sin cualificar, los chips
  de cita resuelven contra el libro equivocado y navegan a una página aleatoria. **Es el detalle más
  peligroso de la épica: entra en la primera línea de código, no después.**
- **C — Puntuar por fuente, mezclar en round-robin.** El `idf` de BM25 es relativo al corpus: las
  puntuaciones crudas de índices distintos no son comparables. Puntuar cada fuente por separado y
  tomar **k por fuente** es a la vez lo correcto estadísticamente y lo que resuelve la trampa (b).
- **D — El ámbito es la estantería.** Sin UI nueva: [P12](BACKLOG-HISTORICO.md#p12--flashcards-por-libro-y-por-estantería-selector-de-repaso---sm) ya
  estableció la estantería como ámbito de repaso. Aquí es «ámbito de esta conversación: *este libro* /
  *esta estantería*».
- **E — Las citas dicen de dónde vienen.** «*Attention Is All You Need* · pág. 4», no «pág. 47». El
  salto ya funciona (pieza 3): falta la etiqueta.

**Lo que sí es trabajo nuevo:** el **presupuesto de contexto**. Con una fuente caben 60 pasajes; con
seis no caben 360. Hay que repartir —¿a partes iguales o proporcional a la relevancia?— y eso toca la
lógica de relleno de [`panel.js`](app/js/ai/panel.js). Es la parte que pide criterio, no código.

**Limitación honesta:** BM25 sufre más cruzando fuentes que dentro de un libro, porque el paper, el
post y las docs **llaman a lo mismo con palabras distintas**. Aquí la expansión de query de
[IA7](BACKLOG-HISTORICO.md#ia7--reescritura-de-consulta-por-defecto-hyde-lite--m--f1f2---f3--2026-09-22) deja de ser un extra y pasa a
ser necesaria.

**Orden:** A+B primero — son el cimiento, se entregan con tests y **sin cambiar nada visible**.

#### P59 — Pregunta a la estantería: el agente sobre todos sus libros · `L` · **tentativo, sin decidir**

> **Tentativo (2026-11-19).** Salió al pensar P58: la cabecera de una estantería pide un «pregúntale».

**El caso.** «¿Qué dicen mis libros de Agentes sobre la memoria a largo plazo?», con la respuesta citada
libro a libro y enlace al pasaje. Hoy el agente de la app trabaja **por libro** ([`retrieval.js`](app/js/ai/retrieval.js)
recupera dentro del libro abierto). El índice de toda la biblioteca existe (IA10,
[`library-index.js`](app/js/sync/library-index.js)), pero lo lee **el MCP**, desde el texto del sync
de BookReader.

**Lo que hay que decidir antes de código:**
- **Plan.** Si va sobre el índice del sync, solo funciona con el sync de BookReader, que es de Plus
  (ADR-061). La alternativa es un recorrido local por los libros descargados en el dispositivo (sin
  servidor, pero lento y limitado a lo que esté en ese equipo). Es una decisión de producto con ADR.
- **Coste por pregunta.** Varios libros por pregunta multiplican el contexto; hace falta contrato EV5
  (baseline, métrica primaria, presupuesto de tokens) igual que IA5/IA9.

**Fuera, a propósito:** responder sin citas, y mezclar libros de fuera de la estantería.

#### Pendiente de IA10 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#ia10--pregúntale-a-tu-biblioteca-búsqueda-en-todos-los-libros-para-agentes--l--f0---f1---f2---f3--2026-10-20-falta-medir-en-el-worker-con-tu-índice))

- **F6 — En la app (opcional)**
  - IA9 usa el núcleo de F2 para la conversación con ámbito «esta estantería».
  - Si «Pregúntale a tu biblioteca» se vende como parte de la suscripción (ADR-031, MON4), es
    decisión de producto con su propio ítem.

### BR-11 · Un libro largo se recorre por su mapa, no a ciegas

- Estado: Idea
- Esfuerzo: S
- Antes: IA12

Tareas:
- [ ] BR-11.1 Añadir `chapter` a cada sección del resumen y saltar desde ella

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; pendiente de validar; el esquema de artefactos aún no lleva capítulo · orqui (worker)

Contexto:

#### IA12 — Mapa de orientación para libros largos, con capítulos referenciados · `S` · **pendiente de validar**

**El caso.** Antes de preguntar a un libro de 490.000 palabras hace falta saber por dónde entrar, y una
pasada completa de `read_chapter` se paga en llamadas: **Security Engineering 82** (490.589 palabras, 30
capítulos >6.000), *El Turrero Post* 81 (520 capítulos), *SRE 2nd* 50.

**Lo que ya existe.** `create_summary` produce un artefacto con `tldr`, `ideas` y hasta **40 secciones**
(`SUMMARY_LIMITS` en [`js/ai/artifact-schema.js`](app/js/ai/artifact-schema.js)), y el agente lo lee en
**una** llamada (`get_artifact`). Es el mapa que falta, ya construido.

**Lo que falta.** Las secciones no están **ancoradas a un capítulo**: el mapa dice de qué va el libro pero
no permite saltar a «capítulo 12». Añadir `chapter: n` por sección (el generador ya sabe en qué capítulo
cayó cada pasaje que usó) convierte el resumen en índice navegable, para el agente y para ti.

**Fuera, a propósito y explícito.** No es una mejora de retrieval: la búsqueda nunca lee artefactos
(`searchLines` sólo mira `search.txt`). Se vende como orientación — una llamada en vez de 40-80 — no como
«respuestas mejores».

### BR-12 · Preguntar por una figura sin buscar su página

- Estado: Idea
- Esfuerzo: M
- Antes: IA6 (lo hecho, en el histórico)
- Detalle: DECISIONS.md § ADR-018

Tareas:
- [ ] BR-12.1 Localizar la página de «Figura N.M» desde la pregunta
- [ ] BR-12.2 Botón «Ver figura» al seleccionar un pie
- [ ] BR-12.3 «Explicar lo que veo» en EPUB
- [ ] BR-12.4 Leer con visión un PDF escaneado

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; es la v2 de una feature entregada; sin fecha · orqui (worker)

Contexto:

#### Pendiente de IA6 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#ia6--visión-explicar-lo-que-veo-figuras--fase-1--m))

- **v2 pendiente:**
  - Auto-detectar "Figure/Figura N.M" en la pregunta y **localizar su página por el índice BM25** →
    mandar esa página aunque no estés en ella (sin acción manual).
  - "Explicar lo que veo" en **EPUB** (requiere rasterizar el iframe de contenido).
  - **PDF escaneado:** usar el modelo de visión como lector cuando no hay capa de texto (OCR-por-VLM).
  - **Seleccionar el pie de una figura → botón "Ver figura":** al seleccionar texto tipo "Figure/Figura
    N.M …" en la barra de selección, ofrecer una acción que **adjunte la página de esa figura** (la
    actual, o la localizada por el pie) al composer —reutilizando el flujo "Ver" ya existente
    (`pendingImage`)— para que preguntes por la figura sin buscar el botón. Evita el camino solo-texto
    que hoy responde a ciegas al preguntar por una figura desde la selección.

### BR-14 · La barra y los subrayados hacen lo que falta

- Estado: Idea
- Esfuerzo: M
- Antes: P6, P38 (lo hecho, en el histórico)

Tareas:
- [ ] BR-14.1 Ver sobre el texto qué subrayado tiene nota
- [ ] BR-14.2 Al tocar un subrayado en el móvil, comprobar que ya sale abajo y no flotando
- [ ] BR-14.3 «Dónde más lo trata» sin clave de IA
- [ ] BR-14.4 Elegir con el `usage-log` las dos acciones visibles
- [ ] BR-14.5 Prototipo de respuesta corta en el sitio, y decidir

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; son restos de dos entregas; la respuesta en el sitio está marcada como dudosa · orqui (worker)

Contexto:

#### P6 — Mejoras de subrayados · `S`–`M`
- Exportar por color (solo amarillos, etc.).
- Señal de que un subrayado TIENE nota sobre el propio texto (hoy solo se ve en la lista;
  en PDF hay un `title` nativo y en EPUB nada).
- Al pulsar un subrayado en móvil, la barra debería ser *bottom sheet* y no flotante
  (DESIGN.md §1.5); el patrón ya existe en `ai-sheet`.
- ~~Borrar desde el propio resaltado en el lector~~ ✓ 2026-08-16 (con Deshacer en vez de
  confirmación, y edición de color/nota in situ — ver CHANGELOG).
- _(El backup/restore de highlights y bookmarks ya lo cubre P3, ver CHANGELOG.)_
- _(Copiar el texto de un highlight al portapapeles ya está en la barra de selección.)_

#### Pendiente de P38 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#p38--la-barra-de-selección-rehecha-compacta-y-enfoques-con-lo-que-vas-a-recibir--m--f1f2--2026-10-14--inspirado-en-gloss))

- **F3 — Respuesta corta en el sitio** `M` · **dudoso, probar antes de decidir**. Lo de Gloss es que
  la respuesta sale en el margen y no te saca de la lectura. Probaría un popover anclado a la
  selección para los enfoques breves («Qué significa aquí», Explícame corto), con «Seguir en el
  chat» para pasarlo a la conversación. Riesgo: un tercer sitio donde vive una respuesta (panel,
  libreta y popover), y sin historial si no se pasa al chat. Hacer primero un prototipo en
  `patterns.html`.

#### Pendiente de P38 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#p38--la-barra-de-selección-rehecha-compacta-y-enfoques-con-lo-que-vas-a-recibir--m--f1f2--2026-10-14--inspirado-en-gloss))

con Explícame**: un juez que reciba las dos respuestas al mismo pasaje tiene que distinguirlas.
Para «Dónde más lo trata el libro», que ≥ 3 de los pasajes citados no sean el pasaje seleccionado
ni el inmediatamente vecino. Time-box: F1 en un día.

### BR-18 · El agente gana habilidades que el lector edita y comparte

- Estado: Idea
- Esfuerzo: L
- Antes: P9
- Detalle: DECISIONS.md

Tareas:
- [ ] BR-18.1 Decidir si sigue viva: los widgets (ADR-057) ya sustituyen su fase 3 para la práctica
- [ ] BR-18.2 Runtime y skills de fábrica
- [ ] BR-18.3 Skills editables
- [ ] BR-18.4 Compartirlas por fichero

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; el propio texto dice «idea en discusión» · orqui (worker)

Contexto:

#### P9 — Skills + Artefactos (plataforma extensible de salidas del agente) · `L` · **futuro**
> **Estado: idea en discusión (2026-07-04).** Capturada para abordarla más adelante. Las decisiones
> abiertas están al final, sin resolver.
> **Nota (2026-07-06):** las **flashcards** ya se entregaron como feature dedicada con export a Anki
> (.apkg/.txt) — ver CHANGELOG y [ADR-020](DECISIONS.md); cuando esta épica arranque, el skill de
> flashcards debería absorber/reusar [`js/ai/flashcards.js`](js/ai/flashcards.js) en vez de duplicarlo.

**Visión.** Pasar de "ofrecer N artefactos sueltos" a **una plataforma de _skills_**: una primitiva que
**unifica plantilla + artefacto + formato de salida**, con skills de fábrica y **creados/compartidos por
el usuario**, y un **visor de artefactos** (al estilo de los *Artifacts* de Claude). Construye sobre lo que
ya existe: [`custom-templates.js`](js/ai/custom-templates.js) (plantillas del usuario) y el hogar
*definir-vs-usar* de Ajustes generales.

**Qué artefactos pide la gente** (catálogo de la ideación, por intención de lectura):
- **Comprender/estudiar:** resumen progresivo (1 línea → detallado), **flashcards**, **quiz/autoevaluación**,
  guía de estudio / chuleta, esquema del argumento.
- **Referencia:** **glosario citado**, índice temático, **mapa de personajes** (ficción),
  **cronología/timeline** (historia/biografía/novela).
- **Análisis:** mapa del argumento (tesis→evidencia→contra), supuestos del autor + crítica, comparación con
  otras obras.
- **Acción (no ficción):** **takeaways/checklist** (el "artefacto de salida" que T1 ya nombra), frameworks y
  modelos extraídos, ejercicios resueltos (técnico).
- **Compartir:** borrador de **reseña**, digest de subrayados, preguntas de club de lectura, ELI5.
- **Meta/decisión:** **"¿me interesa este libro?"** (en la estantería, antes de abrir), **plan de lectura**
  según objetivo+tiempo, **recap desde la última sesión**.
- **Visual:** **mapa mental** (jerarquía radial), luego mapa conceptual (grafo) y timeline visual.

**La primitiva _skill_ (dato declarativo, NUNCA código):**
```
{ name, icon, whenToUse,                 // el agente lo autosugiere por género/objetivo
  scope: book|chapter|here|selection,
  spoilerSafe: true,
  prompt,                                // instrucciones curadas
  output: 'markdown'|'html'|'flashcards'|'svg',
  cite: true }                           // exige anclas [[aN]]
```
Que el skill sea **datos** (no JS) es lo que hace **seguro compartirlo**: importar un skill ajeno = importar
un JSON, no ejecutar código.

**Decisión de arquitectura crítica — output HTML = seguridad.** La CSP actual (`script-src 'self'`) existe
para proteger la **API key BYOK** en localStorage; renderizar HTML del LLM en la app la rompería. Modelo
(como los Artifacts de Claude):
- El artefacto HTML se pinta en un **`<iframe sandbox>`** con `allow-scripts` pero **sin `allow-same-origin`**
  → no accede a localStorage/key ni al DOM padre.
- **CSP del iframe sin red** (`default-src 'none'; connect-src 'none'`) → aunque el LLM emita HTML malicioso,
  no exfiltra ni llama a casa. Contenido **autocontenido** (CSS/JS inline).
- **Dos fronteras de confianza:** (1) *definición del skill* = datos → importar es seguro; (2) *artefacto
  generado* = sandbox aislado → seguro aunque el prompt sea malicioso.
- **Interactividad citada a través del sandbox:** canal **`postMessage` mínimo** — el artefacto solo emite
  intenciones `{navigate:{page|cfi}}`, el host **valida** y navega. Nada más cruza. Así los mapas/glosarios
  siguen siendo clicables→saltan a la página sin abrir el sandbox. **Requerirá su propio ADR de seguridad.**

**Compartir sin backend (local-first):** v1 = **export/import de un skill como JSON** (archivo o pega-enlace),
offline, cero servidor. Galería pública de descubrimiento = necesita backend (ligado a [P7](BACKLOG-HISTORICO.md#p7--sync-entre-dispositivos--fases-0-2-y-a-c--l)), fase posterior.

**Visor de artefactos:** galería en IndexedDB (por libro o global): miniatura, tipo, fecha, libro; reabrir ·
regenerar · exportar (reusa [P8](#br-16--exportar-solo-lo-que-elijas)) · borrar. Superficie nueva (¿pestaña "Artefactos" en la sidebar o
sección por-libro en la estantería? → pregunta abierta).

**Género-consciente:** el agente **sugiere** 2-3 skills pertinentes según género (técnico/humanista, ya en
las plantillas) + objetivo, en vez de un menú plano.

**Fases (épica muy derisk-able):**
- **F1 — Runtime + skills de fábrica (texto):** motor "correr skill" (prompt+scope → retrieval → bloque en la
  libreta), 5-6 skills built-in en markdown (resumen sin spoilers, flashcards, glosario citado, quiz,
  takeaways, "¿me interesa?"). Reusa casi todo lo existente. **Alcance común:** selector libro/capítulo/hasta
  aquí/selección + política de spoilers (por defecto: hasta donde voy).
- **F2 — Skills editables por el usuario:** CRUD en Ajustes generales (evolución de `custom-templates`),
  autosugeridos por género/objetivo.
- **F3 — Artefactos HTML sandbox + visor:** el iframe seguro + CSP sin red + canal `postMessage` de
  navegación + la galería. El **mapa mental** cae aquí (`output: html|svg`; o renderer JSON→SVG citado como
  caso especial, reutilizando el rasterizado SVG→PNG del pipeline de iconos).
- **F4 — Compartir:** export/import JSON de skills.
- **F5 — Galería remota (descubrir skills de otros):** requiere backend → fuera de alcance inicial.

**❓ Preguntas abiertas (a resolver antes de arrancar):**
1. **¿El HTML sandbox (F3) entra en esta épica o se separa como épica propia** por su peso de seguridad?
   _(voto inicial: misma épica, pero F3 con su ADR de seguridad explícito.)_
2. **¿El visor de artefactos es pestaña en la sidebar o vive en la estantería (por libro)?**
3. ¿La salida de un skill es **un formato** (md|html|svg|flashcards) o puede declarar varios?
4. ¿Los artefactos generados viven **en la libreta** como bloques o en un **espacio propio** ("Artefactos")?

### BR-19 · Compartir lo leído trae lectores

- Estado: Idea
- Esfuerzo: M
- Antes: P23, P24 (dossier) (lo hecho, en el histórico)
- Detalle: DECISIONS.md § ADR-053

Tareas:
- [ ] BR-19.1 Tarjeta de biblioteca: criterio de selección y versión vertical
- [ ] BR-19.2 Compartir un libro suelto, no solo la estantería
- [ ] BR-19.3 Editar a mano el enlace de origen
- [ ] BR-19.4 Compartir un método, con pantalla de revisión
- [ ] BR-19.5 Decidir si el enlace lleva vista previa con nombre
- [ ] BR-19.6 Probar el dossier en iOS y desde WhatsApp en Android

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; la tarjeta es una demo y el método no está empezado · orqui (worker)

Contexto:

#### P23 — Tarjeta de BIBLIOTECA compartible · `S`–`M` · **distribución** · demo hecha (2026-07-28)

Hermana de [P11](BACKLOG-HISTORICO.md#p11--compartir-frase-subrayada-en-redes-tarjeta-cita---m--distribución) y del mismo
molde: [`share-card.js`](app/js/share-card.js) ya hace lienzo 1080², papel a sangre, canvas 2D,
`navigator.share` con descarga de reserva y **todo en el dispositivo**. Cambia la composición, no la
maquinaria: se reutilizan `roundRect`, `loadImage` y la sombra editorial de `drawCover`.

**Diferencia de ritmo con P11:** la tarjeta-cita se comparte **en caliente** y muchas veces, mientras
lees. Esta se comparte **poco y por ocasión** — pero llega más lejos, porque habla del lector y no de
un libro. No compiten.

**Composición — portadas DE FRENTE, sin perspectiva.** Medido el 2026-07-28: reescalada a 380 px (el
tamaño real en un feed), una estantería en 3/4 se convierte en **papilla de lomos ilegibles**; solo
sobrevive el libro que mira de frente. El escorzo se come el diseño de la tapa, que es justo lo único
reconocible y lo que hace parar el scroll. Abanico solapado, las centrales **encima** de las de los
extremos (jerarquía, no baraja plana), y sombra fina en el canto izquierdo de cada una para que no
parezcan pegatinas.

**La ocasión y la cifra mandan** (tercio superior: «Mi año en libros · 2026» + el número enorme).
Sin eso es «una foto de mis libros» y no se publica: se comparte un **logro**, no un objeto — es lo
que hace funcionar el resumen anual de Goodreads o el Wrapped. En el pie, la **racha de estudio**:
dato que casi ninguna app de lectura tiene y esta sí.

**Ventaja sobre la vista de biblioteca: la tarjeta CURA.** Si un libro no trae portada, se queda
fuera. La vista tiene que enseñarlos todos; la tarjeta elige. El agujero de «EPUB sin portada» que
bloquea otras ideas aquí no existe.

**Pendiente de decidir:** criterio de selección cuando hay 15-20 libros (¿últimos? ¿terminados? ¿solo
con portada?) — la demo se solapaba hasta ser ilegible hasta que el paso se calculó desde el ancho
disponible; y la **variante vertical 9:16** para stories.

> **Descartado, y por qué:** reutilizar la estantería 3D del prototipo. Aparte de lo de arriba, es CSS
> 3D en el DOM y **eso no se puede capturar como imagen**: `canvas` no rasteriza DOM y html2canvas ni
> soporta transformaciones 3D ni pasaría la CSP. Habría que **redibujar la escena en canvas 2D con la
> proyección a mano** — una segunda implementación entera, no una reutilización.

### BR-20 · Cada libro tiene ficha completa y se navega por ella

- Estado: Idea
- Esfuerzo: M
- Antes: P26, P47, P48

Tareas:
- [ ] BR-20.1 Campos de referencia: año, publicación, DOI, ISBN, serie y editorial
- [ ] BR-20.2 Portada sustituible
- [ ] BR-20.3 Rellenar por ISBN, con permiso expreso
- [ ] BR-20.4 Autores, series y etiquetas en el rail

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; dos de las tres fichas decían «sin decidir»; hoy solo se editan título y autor · orqui (worker)

Contexto:

#### P26 — Ficha de referencia: el documento tiene nombre · `S`–`M` · **bloquea P22·F7**

**El bug de fondo.** Al importar un PDF, [`app.js` L656-657](app/js/app.js#L656) pone `title` = nombre
del fichero y `author` = `''`. Y el menú de la tarjeta de libro ([`library/view.js` L945-959](app/js/library/view.js#L945))
tiene abrir · terminar · estantería · borrar: **no hay "Renombrar"** — solo las estanterías se
renombran. Con 20 novelas se nota poco; con 40 papers la biblioteca es `2103.00020v1`,
`s41586-021-03819-2`, `Downloaded (3)`.

**Lo que arrastra, que es lo que importa:**
- Las estanterías **inteligentes** filtran por `author`/`title` ([`shelves.js` RULE_FIELDS](app/js/library/shelves.js)).
  Sin metadatos, media función del rail no aplica a papers.
- Las citas con fuente de [IA9·E](#br-10--preguntar-a-varios-libros-a-la-vez-desde-la-app)
  («*Attention Is All You Need* · pág. 4») **no tienen nombre que poner**.
- Sin `año`/`venue`/`DOI` no hay BibTeX, y sin BibTeX [P22·F7](#br-38--un-paper-se-lee-sin-texto-falso-y-se-cita-bien)
  no existe.

**Por qué esta pieza y no otra (evidencia de mercado, 2026-09-12).** El panorama está partido en dos y
**nadie es end-to-end**: Zotero guarda la **referencia** (metadatos + bibliografía) y los lectores con
IA guardan la **lectura**; los investigadores apilan las dos herramientas y existen puentes
(`zotero2readwise`) precisamente por eso. Los metadatos son el lado que los lectores con IA **no**
cubren y es barato cubrir. No es una feature de comodidad: es el enchufe.

**Diseño:**
- **A — Editar la ficha.** Acción `data-act="edit"` en el menú de la tarjeta → hoja con `title`,
  `author` y los campos de referencia. Reusa el patrón de `promptBox` ya usado en `renameShelf`.
- **B — Campos de referencia opcionales**, en el registro de `books`: `year`, `venue`, `doi`, `url`.
  Vacíos por defecto y **no se inventan**: misma regla que [P22·F5](#br-38--un-paper-se-lee-sin-texto-falso-y-se-cita-bien)
  — «No consta» es un valor legal.
- **C — Al store hay que tocarlo con cuidado.** Los campos nuevos **entran en `SYNCED_FIELDS`**
  ([`library/store.js`](app/js/library/store.js)) o no viajan entre dispositivos; y como bumpean
  `updatedAt`, editar la ficha gana el LWW, que es lo correcto (una edición manual siempre debe
  ganarle a un import automático).
- **D — Autorrelleno, solo si es verificable.** El PDF trae `getMetadata()` (title/author del XMP),
  que en papers está **mal más veces de las que está bien**. Propuesta: rellenar desde ahí **como
  sugerencia visible y editable**, nunca en silencio. Un DOI extraído de la primera página es más
  fiable que el XMP; una llamada a Crossref sería lo definitivo, pero **rompe la promesa de que el
  paper no sale del dispositivo** → si se hace, opt-in explícito y solo el DOI, nunca el fichero.
- **E — Añadir `year`/`venue` a `RULE_FIELDS`** para que las estanterías inteligentes hagan
  «papers de 2024 en adelante». Ojo a la regla de `shelves.js`: solo campos **sincronizados**, y
  estos lo son por (C). Encaja sin excepción.

**Fuera de alcance:** importar `.bib`, buscar en Crossref/Semantic Scholar, gestionar PDFs por
referencia. Eso es ser Zotero, y esa pelea no se gana desde un lector (lo dice [P22·F7](#br-38--un-paper-se-lee-sin-texto-falso-y-se-cita-bien)).

#### P47 — Metadatos del libro: serie, editorial, etiquetas e ISBN · `M` · **tentativo, sin decidir**

> **Tentativo (2026-10-22).** Sale de mirar una captura de Calibre-Web: su rail navega por Categorías ·
> Series · Autores · Editores · Idiomas · Formatos. No está aprobado; se escribe para no perder el
> hallazgo y poder decidirlo más adelante sin rehacer el reconocimiento.

**Esto no es P26 desde cero, es su mitad de libros.**
[P26](#br-20--cada-libro-tiene-ficha-completa-y-se-navega-por-ella) ya especifica la tubería: hoja de edición
en el menú de la tarjeta, campos nuevos en el registro de `books`, entrada en `SYNCED_FIELDS`,
autorrelleno **como sugerencia visible y nunca en silencio**, y la regla «no se inventan: “No consta” es
un valor legal». Ese diseño es de papers (`year`, `venue`, `doi`, `url`). Lo que falta es el eje
**bibliográfico**: `series` (con su número), `publisher`, `tags`, `language`, `isbn`, y poder
**sustituir la portada**. Duplicar la hoja de edición dos veces es el error a evitar: este ítem aterriza
con P26 o después, nunca antes.

**Lo que hoy hay, medido.**
- La hoja solo edita **título y autor**
  ([`book-meta.js` L61-70](app/js/library/book-meta.js#L61)).
- `SYNCED_FIELDS` ([`store.js` L40](app/js/library/store.js#L40)) no tiene ninguno de esos campos: lo que
  no esté ahí **no viaja entre dispositivos** ni bumpea `updatedAt`.
- `isbn` no aparece ni una vez en `app/`, `workers/` ni `mcp/`.
- «Series» y «Editorial» no existen ni como cadena de i18n (`app/js/i18n.js`).
- La portada **se extrae del fichero** ([`app.js` L975](app/js/app.js#L975)) y no se puede cambiar.
  Calibre sí: es su gesto más usado con libros que vienen sin portada decente.

**El dato que estamos tirando.** El EPUB trae el ISBN en el OPF.
[`epub-reader.js` L847-851](app/js/epub-reader.js#L847) documenta que `dc:identifier` se usó como clave
de libro y **se abandonó** (colisionaba entre ediciones y falta en EPUB sin identifier), pero el paquete
sigue exponiendo `packaging.metadata` justo al lado de las funciones que ya leen `title` y `creator`
([L1779-1783](app/js/epub-reader.js#L1779)). Recuperar el ISBN es leer un campo que ya está en memoria;
lo que hay que añadir es **validarlo** (checksum ISBN-10/13), no inventarlo cuando no pase.

**Fases.**
- **F1** `S`: campos en el registro + `SYNCED_FIELDS` + la hoja de P26 ampliada (serie y número, editorial,
  etiquetas como lista, idioma, ISBN). Bumpean `updatedAt` → LWW, y una edición manual gana al import,
  que es la misma regla que
  [P26·C](#br-20--cada-libro-tiene-ficha-completa-y-se-navega-por-ella).
- **F2** `S`: ISBN del OPF al importar, validado antes de guardarlo; si no valida, vacío. Nunca el
  `dc:identifier` crudo, que muchas veces es un UUID de la editorial o un `urn:uuid:`.
- **F3** `S`–`M`: **portada sustituible**. El camino ya existe entero: `File` → redimensionar → `dataUrl`
  → `updateBook({ cover, coverThumb: null })`, con la invalidación de la miniatura cacheada ya escrita
  ([`app.js` L943-946](app/js/app.js#L943)).
- **F4** `M`: autorrelleno por ISBN contra Open Library / Google Books, **opt-in explícito y solo el
  ISBN** — misma frontera que
  [P26·D](#br-20--cada-libro-tiene-ficha-completa-y-se-navega-por-ella) pone con Crossref. A diferencia de un
  paper, aquí el ISBN no identifica tu copia ni tu lectura.

**EV5:** no aplica (no toca prompts, retrieval ni modelo). Lo que sí se mide: % de libros con serie y
editorial no vacías, y % con ISBN válido, sobre lo que ya registra `usage-log`.

**Fuera, a propósito:** columnas personalizadas, importar/exportar `.bib`, sinopsis descargada y campos
inventados. Eso es ser Calibre, y
[P26](#br-20--cada-libro-tiene-ficha-completa-y-se-navega-por-ella) ya cerró esa puerta.

#### P48 — El rail navegable: autores, series y etiquetas · `S`–`M` · **tentativo, sin decidir**

> **Tentativo (2026-10-22).** Pareja de P47 y por la misma captura de Calibre-Web. Sin los campos, esta
> pantalla no tiene nada que listar.

**El hueco.** El rail de Calibre-Web lista «Navegar: Autores · Series · Editores · Idiomas · Formatos»,
cada uno como un índice con contador. El nuestro tiene «Todos / Sin estantería / Estanterías / Automáticas»
más cuatro botones ([`view.js` L241-257](app/js/library/view.js#L241)): se navega por **estanterías**, que
es una organización que el usuario construye a mano.

**Y sin embargo la pieza lógica ya está escrita.** Una vista por autor es una **estantería automática con
una regla de un solo campo**: [`shelves.js` L72](app/js/library/shelves.js#L72) ya resuelve `matchesRule`
sobre `RULE_FIELDS` ([L36](app/js/library/shelves.js#L36)), `buildNodes`/`shelfRows` ya construyen el
árbol con contador, y la selección del rail **ya es un `Map` de filas con ramas** que cruza en Y/O. Un
autor entra como una fila más, sin tocar el modelo de datos.

**Lo que falta de verdad:**
- **Campos que agrupar**, es decir P47. Con lo de hoy solo hay `author`, y está sucio («Apellido, Nombre;
  Editorial»): agrupar por el campo crudo da un autor por variante.
  [`book-meta.js` L40](app/js/library/book-meta.js#L40) (`naturalAuthor`) ya normaliza; se reutiliza, no
  se reinventa.
- **Un segmento «Explorar»** en el rail con tres listas plegables (Autores, Series, Etiquetas), rellenas
  con un recuento sobre `allBooks` —que ya es la caché del último render— y **tope + buscador**: con 300
  libros hay 200 autores y una lista plana no se usa. El patrón de tope existe ya para estanterías
  (`STRIP_SHELVES`).
- **Decidir qué no es una fila.** Formato o idioma no son navegación útil en una biblioteca de decenas de
  libros; lo son en una de miles, que es el caso de Calibre. Autores, series y etiquetas sí.

**Coste:** `S` si P47 ya está; `M` si se hace antes, porque habría que sacar autores del campo sucio y sin
serie no hay segunda lista que enseñar.

**Medida:** sesiones que abren «Explorar» y, sobre todo, si desde ahí se **abre un libro**. Mirar el índice
y volver a la rejilla es un fracaso disfrazado de uso.

**Fuera, a propósito:** páginas de autor con foto y biografía (eso es un catálogo, no un lector) y
**OPDS**. El feed OPDS es lo único de Calibre-Web que no se puede copiar barato: el catálogo lo serviría
el Worker y [`sync-crypto.js`](app/js/sync/sync-crypto.js) cifra biblioteca y binarios **en el
navegador**, así que un feed navegable exigiría texto en claro en el servidor o un «feed de exportación»
por dispositivo. No se hace.

### BR-21 · El índice de un EPUB sale completo aunque lo traiga el NCX

- Estado: Idea
- Esfuerzo: S
- Antes: P56
- Detalle: DECISIONS.md § ADR-062

Tareas:
- [ ] BR-21.1 Medir en la biblioteca cuántos EPUB tienen el NCX más profundo
- [ ] BR-21.2 Usarlo solo si pasa los dos criterios

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; tentativo: hay que medir antes · orqui (worker)

Contexto:

#### P56 — Índice del EPUB: usar el NCX cuando es más profundo que el `nav` · `S` · **tentativo, sin decidir**

> **Tentativo (2026-11-15).** Sale del arreglo del índice (ADR-062, CHANGELOG del mismo día).

**El caso.** *Site Reliability Engineering* (O'Reilly) trae dos índices: el `nav.xhtml` de EPUB 3
(`toc01.html`, 693 entradas en 3 niveles) y el NCX heredado de EPUB 2 (`toc.ncx`, **926** navPoints en 5
niveles: 39/181/472/209/25). epub.js toma el `nav` si existe, así que *Breakage scenarios*, *Breadth*,
*Initiative* o *Teamwork* (niveles 4-5, solo en el NCX) no están en el índice de BookReader. Tras ADR-062
el índice pinta las 693 del `nav` y ninguna más: «no se pierde ninguna entrada del índice que publica el
libro», pero sí del NCX.

**Por qué no se hizo ya.** En EPUB 3 el índice es el `nav`; el NCX está para lectores EPUB 2. Un NCX
puede estar desfasado respecto del `nav` del mismo libro, y preferirlo cambiaría qué entrada se marca y
qué dice el pie en libros que hoy están bien. Hace falta medirlo sobre la biblioteca antes.

**Qué haría falta.** Tras `book.ready` en `load()` (`app/js/epub-reader.js`), si `book.packaging` trae
`navPath` **y** `ncxPath`: cargar el NCX con `book.load`, contar nodos con el mismo recorrido de
`parseNcx` del epub.js vendorizado, y usarlo solo si (a) tiene más nodos y (b) sus entradas de primer y
segundo nivel coinciden en `href` con las del `nav` (mismo libro, más detalle). `resolveToc` y la marca ya
funcionan a cualquier profundidad, así que no se toca nada más.

**Medida.** Sobre la biblioteca real: cuántos EPUB tienen NCX más profundo que su `nav` y, en esos, que
el criterio (b) no rechace ninguno bueno ni acepte uno desfasado (revisión a mano de los que cambien). Si
son solo los de O'Reilly, puede bastar con documentarlo.

**Fuera, a propósito:** mezclar los dos índices entrada a entrada.

### BR-26 · Los prompts del agente funcionan igual en inglés

- Estado: Idea
- Esfuerzo: M
- Antes: P15 (lo hecho, en el histórico)

Tareas:
- [ ] BR-26.1 Reescribir los prompts en inglés y medir que no empeoran

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; era opcional y para después del lanzamiento · orqui (worker)

### BR-28 · Medir lo que se aprende, no lo que se repasa

- Estado: Idea
- Esfuerzo: M
- Antes: P55 (lo hecho, en el histórico)
- Detalle: docs/INVESTIGACION_METRICAS_APRENDIZAJE.md

Tareas:
- [ ] BR-28.1 Validar el juez con ~50 respuestas etiquetadas a mano
- [ ] BR-28.2 Pedir la confianza antes de responder
- [ ] BR-28.3 Recuerdo libre por capítulo
- [ ] BR-28.4 Efecto dentro del usuario
- [ ] BR-28.5 Subrayados de PDF como señal de capítulo
- [ ] BR-28.6 Bajar de rango las cifras que no miden aprendizaje

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; la F1 está entregada; lo primero, validar el juez, pide respuestas reales que hoy no hay · orqui (worker)

Contexto:

#### Pendiente de P55 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#p55--preguntas-de-comprobación-medir-lo-que-se-aprende-no-lo-que-se-repasa--m--f1--2026-11-09--anti-vanidad))

**Pendiente.**
- **F0 · Validar el juez offline (S, antes de fiarse de la cifra).** En `evals/`: ~50 respuestas
  reales exportadas por backup, etiquetadas a mano, κ del juez frente a la etiqueta. Regla de la
  casa (P42): κ < 0,7 → la cifra sale como tendencia y se revisa el prompt. Y la **dificultad de las
  preguntas**: que no se respondan copiando una frase (muestra a mano de 20).
- **F2 · Calibración honesta (S–M).** Pedir la confianza **antes** de responder la pregunta («¿la
  sabes?»: sí / creo / no) y medir AUROC2 + sesgo, no gamma (Masson & Rotello 2009). La pregunta de
  comprobación es el sitio bueno: diferida y en otra sesión, que es cuando el juicio acierta más.
- **F3 · Recuerdo libre por capítulo (M).** «Cuéntame lo que recuerdas de X» a ≥ 7 días, puntuado
  contra las ideas clave del capítulo. Más caro de responder: opcional, desde el libro.
- **F4 · Efecto dentro del usuario (M).** Aleatorizar por ítem (p. ej. un subrayado pasa a tarjeta
  o queda de control) y comparar en las preguntas de comprobación. Con n = 1 solo se ven efectos
  grandes (≈ 300 ítems por brazo para 70 → 80 %): solo como experimento declarado, nunca en pantalla
  antes de tener el N.
- **Subrayados de PDF como señal de capítulo trabajado (S).** Se guardan con `chapter: «Pág. N»`,
  así que hoy solo cuentan las tarjetas. Resolver la página al capítulo con `anchors` (`page` →
  `chapter`).
- **Cifras que bajan de rango** (S): «Recuerdas ~k de n» de la biblioteca (`knowledge()`) se
  etiqueta como estimación; la racha sale del titular de Análisis.

**Contrato (EV5).** Mide al lector, no al agente: sin batería de personas.
- Métrica primaria: **% «bien» en preguntas de comprobación** (`probeStats.rate`), con n a la vista.
  **Juez** (LLM): no se publica como dato hasta F0 (κ ≥ 0,7).
- Secundarias (coste y honestidad): tasa de saltadas, de discutidas y de «no lo sé»; latencia.
- Gate de producto: si la tasa de saltadas pasa del 30 % en 4 semanas, la pregunta molesta más de lo
  que mide → revisar cuándo sale o cuántas.

### BR-29 · Preguntar durante el repaso sin salir de él

- Estado: Idea
- Esfuerzo: M
- Antes: P46 (lo hecho, en el histórico)

Tareas:
- [ ] BR-29.1 Contar las dudas que hoy se consultan fuera (2 semanas)
- [ ] BR-29.2 Caja de una pregunta con citas al pasaje
- [ ] BR-29.3 Guardar la duda como nota o como tarjeta

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; su contrato pide medir antes de escribir el prompt · orqui (worker)

Contexto:

#### Pendiente de P46 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#p46--preguntar-desde-la-tarjeta-el-agente-dentro-del-repaso--f1-s--f2-m--f1--entregada-2026-10-26--aprendizaje-basado-en-evidencia))

**F2 · Preguntar con retrieval · `M`.** Caja de una pregunta con BM25 sobre `passagesFor`, citas al
pasaje dentro del propio panel (no salto al lector: abrir el libro mata la sesión), guardarraíl del
punto 3 y tope por sesión.

**F3 · Si el uso lo justifica.** Guardar la duda como nota de la libreta del libro, convertir «no
recuerdo ni por qué» en tarjeta nueva, y extender [OFF1](BACKLOG-HISTORICO.md#off1--preguntar-al-libro-sin-cobertura---2026-09-11-m):
sin red, responder con los pasajes locales como ya hace el panel.

**Contrato (EV5, antes de escribir el prompt).** Baseline: dudas por sesión que hoy se consultan
fuera del repaso (instrumentar primero, 2 semanas). Métrica primaria: **precisión de la explicación
sobre el pasaje** (juez fijo: la cita existe en el libro y responde a la pregunta). Control
obligatorio: con el veredicto pendiente, **0 %** de respuestas que contengan la respuesta de la
tarjeta. Time-box: 2 semanas; si no llega a ~10 dudas/semana, F2 en tendencia y se queda F1.

### BR-30 · Los ejercicios del capítulo enseñan, no solo entretienen

- Estado: Idea
- Esfuerzo: L
- Antes: P43 (lo hecho, en el histórico), P50
- Detalle: docs/INVESTIGACION_WIDGETS.md

Tareas:
- [ ] BR-30.1 Usar matriz y preguntas con opciones dos semanas en libros reales, y leer el resultado por MCP
- [ ] BR-30.2 Volver con otra variante de la pregunta
- [ ] BR-30.3 Predice y comprueba
- [ ] BR-30.4 El modelo del libro como diagrama base
- [ ] BR-30.5 Ordena y Números
- [ ] BR-30.6 Rehacer solo las celdas flojas de la matriz

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; falta uso real antes de hacer más tipos · orqui (worker)

Contexto:

#### Pendiente de P43 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#p43--widgets-de-estudio-siete-tipos-que-el-agente-rellena-para-cualquier-libro--l--f1f5--2026-10-19))

**F5+ · Los demás tipos**, cada uno con su contrato y su batería, en este orden (revisado el
2026-10-19): **5 · distractores que enseñan** (es atómico: entra como tipo de tarjeta en FSRS, no
como ejercicio), **1 · predice y comprueba**, y **3 · ordena** y **4 · números** según el uso de la
matriz. Los tipos 1–4 son ejercicios del mazo (ADR-058); 5 y 6 son tarjetas.

**Revisión (2026-10-25): la generación está resuelta; falta saber si enseñan.**
- **Hecho:** carcasa, tipos 2 y 5 con su contrato de generación cumplido (95 % y 86 % de specs
  válidos a la primera), superficie en el menú de flashcards, la matriz ofrecida al terminar un
  capítulo y las tarjetas nuevas que esperan a que se lea su capítulo.
- **Sin dato de uso.** Las dos preguntas que el propio ítem deja al uso real («cuántas matrices
  pedidas se hacen» y «acierto a la primera en las preguntas con opciones; si ronda el 100 %, no
  enseñan») no tienen respuesta. Mirado por el MCP el 2026-10-25, la única biblioteca real (la de
  Luis) tiene 18 mazos y **ninguna tarjeta `mcq`**. El mazo más reciente (DDIA, cap. 8, 37 tarjetas)
  tiene la mayoría con 0–1 repasos y vencidas desde el ~20-oct. El MCP no expone `deck.exercises`
  ni `attempts`, así que de las matrices no se sabe nada desde fuera: eso lo arregla
  [P53](BACKLOG-HISTORICO.md#p53--el-mcp-lee-intentos-y-ejercicios-medir-el-estudio-desde-fuera--s---2026-10-25-ver-changelog).
- **El tipo con más evidencia sigue sin hacer.** La investigación ponía primero «predice y
  comprueba» (comprometerse antes de ver: 22 % → 30 % de explicaciones correctas). Se adelantó el 5
  por el vertical opositor. Es razonable, pero el diferencial frente a NotebookLM sigue siendo el 1.
- **Reglas de la investigación que faltan:** la 4 (si el lector falla más de la mitad, bajar un
  escalón o dar el ejemplo resuelto) y la 5 (volver con **otra variante**). Hoy la pregunta con
  opciones vuelve igual, solo barajada, y la matriz se rehace entera (F3 «queda» a).
- **Las dos señales «a ciegas» (82 % en matriz, 97 % en opciones)** dicen que un modelo fuerte las
  responde sin el capítulo. No prueban que un lector también: la medida buena es el acierto a la
  primera de lectores reales, y para eso hace falta uso.
- **Orden propuesto:** P53 (medir) → usar la matriz y las opciones dos semanas en libros reales
  → con datos, la regla 5 (variantes) en las preguntas con opciones, que es barata → tipo 1 junto con
  [P50](#br-30--los-ejercicios-del-capítulo-enseñan-no-solo-entretienen).
  Los tipos 3 y 4, después del 1.

#### P50 — El modelo del libro: un diagrama base que vuelve · `M` · **Singapur (bar model)** · *después de P49*

**Qué es.** El modelo de barras de Singapur no vale por el dibujo, vale porque **siempre es el mismo**.
El alumno lo usa en cien problemas distintos y deja de gastar esfuerzo en entender la
representación: solo piensa el problema. Para un libro sería esto: **un diagrama base por libro** (en
DDIA, el líder y las réplicas con su log; en un libro de contabilidad, el balance de dos columnas; en
uno de negociación, las dos partes con sus intereses y su BATNA). Las respuestas, las tarjetas
visuales y los widgets lo reutilizan y solo cambian lo que marcan.

**El hueco.** Hoy cada artefacto dibuja desde cero: el diagrama de una respuesta del chat, el mapa
mental ([P14](BACKLOG-HISTORICO.md#p14--mapa-mental---l--artefacto-de-marketing)), la infografía
([P29](BACKLOG-HISTORICO.md#p29--infografía-del-libro-el-póster-resumen--ml---entregada-2026-09-20--artefacto-de-marketing))
y los widgets de [P43](BACKLOG-HISTORICO.md#p43--widgets-de-estudio-siete-tipos-que-el-agente-rellena-para-cualquier-libro--l--f1f5--2026-10-19)
no comparten nada. El lector tiene que volver a leer cada dibujo.

**Diseño (en la línea de ADR-057: el agente produce datos, el motor es nuestro).**
- **F1** `S`–`M`: al terminar la segmentación, una llamada propone el modelo: **nodos con nombre +
  relaciones + el tipo Mermaid** (de los tres permitidos), guardado en la ficha del libro y con
  sync. El lector lo ve en la ficha y puede rechazarlo. Muchos libros no tienen modelo (novela,
  ensayo de ideas sueltas), así que «no hay» es una respuesta válida y no se inventa uno.
- **F2** `M`: con modelo, el escalón 2 de P49 y los widgets 1 y 3 parten de él: se resaltan nodos o
  aristas en vez de dibujar otro diagrama. El spec lleva `{ base: 'book-model', highlight: [...] }`.
  **El sitio natural es el tipo 1 de P43 (predice y comprueba)**, que necesita un escenario con
  actores y una traza. Si se construye el tipo 1, el modelo del libro es su escenario y se hacen
  juntos, no en dos ítems.
- **F3**, si F2 funciona: tarjetas visuales ([P35](#br-34--las-tarjetas-visuales-salen-de-cualquier-figura))
  sobre el modelo: «¿qué nodo falla aquí?».

**Contrato (EV5, antes de F1).** Golden de 6 libros de la biblioteca (3 con modelo evidente y 3 sin
modelo). Métrica primaria: en los 3 con modelo, que un juez fijo lo acepte como la representación
que usa el propio autor (≥ 2/3), y en los 3 sin modelo, que el agente devuelva «no hay» (3/3).
Time-box: 2 ciclos.

**Riesgo:** forzar un modelo a un libro que no lo tiene. El control negativo del contrato existe para
eso.

### BR-31 · El repaso sabe qué ideas dependen de cuáles

- Estado: Idea
- Esfuerzo: L
- Antes: P51, P52, P54
- Detalle: BACKLOG-HISTORICO.md § Grupo Singapur

Tareas:
- [ ] BR-31.1 Vocabulario y etiquetas de concepto en las tarjetas
- [ ] BR-31.2 Conjunto de referencia y contrato
- [ ] BR-31.3 Modo sombra del crédito a lo básico
- [ ] BR-31.4 Pocas ideas grandes y tarjetas que suben de nivel
- [ ] BR-31.5 Aviso de prerrequisitos antes del capítulo

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; ningún código lo usa todavía; el aviso esperaba a que hubiera fallos · orqui (worker)

Contexto:

#### P51 — Pocas ideas grandes y tarjetas que suben de nivel · `M` · **Singapur (espiral)** · *sobre P42 F1 y P43, ya entregados*

**Qué es.** Dos ideas del currículo de Singapur. «Teach Less, Learn More» (2004): menos temas, más a
fondo. Y la espiral de Bruner: el mismo concepto vuelve más tarde, pero con más dificultad. FSRS ya
resuelve **cuándo** vuelve una tarjeta. Nada decide **a qué nivel** vuelve: una tarjeta consolidada
sigue pidiendo lo mismo.

**Piezas.**
1. **Ideas grandes del libro** `S`: entre 5 y 8 por libro, con cita, propuestas por el agente y
   editables por el lector. El plan por capítulo ([`card-plan.js`](app/js/ai/card-plan.js)) las
   usa como criterio: una tarjeta de detalle que no cuelga de ninguna idea grande baja de
   prioridad. Esto es el «menos temas» aplicado al mazo, que hoy crece con cada dato del libro.
2. **Escalera por idea** `M`: recordar → aplicar → transferir (un caso fuera del libro). El
   escalón de aplicar **ya existe**: la pregunta con opciones de P43 F4 se genera como pregunta de
   aplicación y la matriz contrasta conceptos. No hay que esperar a los tipos 1 y 4. Cuando FSRS da por estables las tarjetas de recordar de una idea (estabilidad por encima
   de un umbral), el siguiente repaso de esa idea es un ejercicio del nivel siguiente. Si se falla,
   se baja un escalón y no se reinicia la tarjeta.
3. **Se ve en el análisis** `S`: por libro, en qué escalón está cada idea grande
   ([P44](BACKLOG-HISTORICO.md#p44--análisis-del-estudio-retención-real-memoria-por-libro-carga-y-fsrs-personal--m---entregada-2026-10-18--f1f5)).
   Es una medida de dominio más honesta que «tarjetas al día».

**Lo que ya está hecho (P42 F1).** El store `attempts` registra cada intento con `mode`
(`reveal`, `written`, `choice`, `widget`), `verdict` y `exact`, y viaja por sync. P42 lo dejó escrito
como «sustrato de los niveles de práctica: se registra, no se usa todavía». Este ítem es el que lo
usa. Lo nuevo es la **idea grande** como clave común a tarjetas, preguntas con opciones y celdas de
matriz, para poder decir «de esta idea recuerdas y aplicas, pero no transfieres».

**Contrato (EV5, antes de la pieza 2).** Baseline: tras P42, % de intentos de aplicación (widgets)
acertados sobre ideas cuyas tarjetas de recuerdo están estables. Métrica primaria: con la escalera
activa, ese % no cae y los ejercicios de nivel 2 a 4 semanas superan al grupo sin escalera (dentro
del mismo usuario, ideas alternas). Time-box: 4 semanas de uso real; si no hay volumen, se queda en
tendencia.

**Fuera, a propósito:** bloquear tarjetas hasta dominar las anteriores (ver P52: se avisa, no se
bloquea) y puntos o niveles de juego.

#### P52 — Prerrequisitos que avisan antes del capítulo · `M` · **Singapur (dominio antes de avanzar)**

**Qué es.** En Singapur no se pasa de tema hasta dominar el anterior, y el Learning Support Programme
detecta pronto a quien se queda atrás. Aquí no se bloquea nada (la lectura nunca se interrumpe y una
sola pausa por capítulo, ver [NB2](templates.md)), pero se puede avisar. Al abrir el capítulo 7, si
depende de un concepto del 3 que el lector ha fallado dos veces en el repaso, aparece **una línea**:
«El cap. 7 usa *quorum*; lo fallaste el martes · [Repasar 2 min] [Seguir]».

**Por qué aquí.** Es la misma ventaja que [P17](#br-32--preguntas-antes-de-leer-el-capítulo):
solo un lector sabe a la vez **qué viene después** en el libro y **qué ha fallado** el lector. Un
Anki no conoce el libro y un chat con el PDF no conoce tus fallos.

**Lo que ya existe.**
- [`chapter-gate.js`](app/js/ai/chapter-gate.js) ya tiene `chapterOrder` y `chaptersDone` en la ficha
  sincronizada y detecta la entrada en un capítulo (`advance`). El disparador está hecho.
- Las tarjetas guardan su capítulo y su pasaje, y FSRS sabe cuáles se fallan.

**Lo que falta.**
- **F1** `S`–`M`: el **mapa de dependencias** se calcula una vez por libro. Por capítulo, qué
  conceptos de capítulos anteriores usa, con cita al pasaje donde los usa. Va en la ficha del libro,
  con el mismo cuidado de presupuesto que el plan de tarjetas (títulos + muestra, no el libro entero).
- **F2** `S`: el aviso. Concepto requerido ∩ tarjetas con ≥ 2 fallos o *lapses* recientes. Como
  mucho uno por capítulo. «Seguir» lo recuerda para ese capítulo. «Repasar» abre un repaso corto
  con esas tarjetas y vuelve al punto de lectura.
- Si el libro no tiene mazo, no hay aviso. No se pregunta nada para averiguarlo.

**Contrato (EV5, antes de F1).** Golden: 2 libros técnicos con dependencias marcadas a mano (≥ 10
pares capítulo → concepto). Métrica primaria: precisión del mapa ≥ 80 % (que no avise de lo que no
hace falta; el recall importa menos). En uso real: % de avisos que acaban en «Repasar» y el acierto
en esas tarjetas en el siguiente repaso. Time-box: 2 ciclos de prompt para el mapa.

**Riesgo:** que se sienta como un examen al abrir el capítulo. Se mitiga con una sola línea, nunca un
modal, y con apagarlo en un toque.

#### P54 — Repaso jerárquico: acertar lo avanzado repasa lo básico · `M`–`L` · **Math Academy (FIRe)** · *MVP = F0–F3, en sombra*

**Contexto (2026-11-03).** Sale de leer *The Math Academy Way* (Skycak), caps. 18 y 29. Su idea
central para el repaso: cuando resuelves algo avanzado, practicas sin querer lo básico que contiene,
y eso debería contar como repaso de lo básico. Ellos lo llaman *Fractional Implicit Repetition*
(FIRe): el acierto **baja** por el grafo con un descuento (crédito implícito) y el fallo **sube**.
Con eso eliminan repasos redundantes: dicen que la mayoría de sus cursos se aprenden con **una
revisión explícita por tema** de media (pág. 384).

El libro también dice algo de nosotros: un sistema de tarjetas independientes, como Anki o
BookReader hoy, está en la **eficiencia mínima teórica** (pág. 385), porque cada repaso tiene que
hacerse a mano. Y la queja nº1 de la repetición espaciada es la avalancha de repasos (pág. 279).
Nuestro caso: el 2026-10-25, el mazo de DDIA cap. 8 tenía la mayoría de las tarjetas con 0–1
repasos y vencidas desde el ~20-oct (ver P43). Si hay que repasar menos, se repasa.

**El problema de fondo es clasificar las dependencias.** El grafo de Math Academy lo hacen a mano
expertos, con miles de temas de matemáticas. Un LLM que adivina pesos («quorum pesa 0,6 en
consenso») no es fiable. Por eso este diseño **no pide pesos al modelo**: los calcula.

**Diseño.**

1. **Vocabulario de conceptos del libro.** Uno por cada 3–5 tarjetas (en DDIA, unos 40–70), con id estable, nombre,
   definición de una línea y capítulo donde aparecen. Hace falta porque las tarjetas se generan por
   capítulo en llamadas separadas ([`card-plan.js`](app/js/ai/card-plan.js)): sin una lista común,
   «quorum» y «quórum de lectura» serían dos conceptos. Las ideas grandes de P51 (5–8) pueden
   agrupar estos conceptos, pero no son lo mismo.
2. **Etiqueta por tarjeta.** Cada tarjeta lleva `concept` (el concepto que pregunta) y `uses`
   (0–4 conceptos que la respuesta **necesita usar**). Por ejemplo, «¿Por qué Raft necesita
   mayoría?» → `concept: consenso`, `uses: [quorum, líder]`. La etiqueta se puede comprobar con el
   texto de la tarjeta, sin leer el libro. La pregunta que decide si un concepto entra en `uses`
   es: **«¿se puede acertar esta tarjeta sin saber A?»** Si la respuesta es no, entra. Si es «sí,
   pero ayuda», **no** entra: eso es «requiere entender», que es asunto de P52 y no da crédito.
3. **Peso calculado, no adivinado.** El peso de «B contiene A» es la fracción de tarjetas de B
   cuyo `uses` incluye A. Es la definición del libro (pág. 366): la probabilidad de que un problema
   cualquiera de B incluya uno de A, contada sobre nuestras tarjetas.
4. **Cuatro relaciones, cada una con su uso:**

| Relación | De dónde sale | Uso |
|---|---|---|
| **Contiene** (peso 0–1) | Calculada de las etiquetas `uses` | Crédito implícito (este ítem) |
| **Requiere entender** (sin crédito) | El capítulo usa el concepto (mapa de P52 F1) | Solo el aviso de P52 |
| **Equivalente** | El mismo concepto en otro capítulo o libro | Crédito completo en ambos sentidos (fase posterior, entre libros) |
| **Se confunde con** | El agente marca la pareja | Separar nuevas y preguntas «¿A o B?»; nunca crédito |

**Reglas del crédito (del libro).**
- **El acierto baja y el fallo sube.** Acertar X da crédito a las tarjetas cuyo `concept` está en
  `X.uses`, con un factor `c` por tarjeta, porque X ejercita una faceta de A y no todas. Fallar
  una tarjeta de A adelanta las tarjetas que usan A. La propagación llega como mucho a 2 saltos,
  usando el peso de «contiene» en el segundo.
- **Lo implícito vale menos.** Se aplica como un «Bien» de FSRS que solo puede **aplazar** el
  vencimiento, y nunca adelantarlo: `due' = due + c·w·(dueBien − due)`. FSRS ya da poca
  estabilidad a un repaso hecho antes de tiempo, así que el descuento viene incorporado.
- **Las tarjetas difíciles no reciben crédito.** Con 2 o más fallos recientes, con leech o con
  `reps = 0`, solo cuenta el repaso explícito. El libro hace lo mismo cuando un tema va lento
  para ese alumno (pág. 263).
- **Las tarjetas sin etiqueta ni dan ni reciben crédito.** Con datos incompletos, el
  comportamiento es el de hoy.

**Fases.**
- **F0 — Vocabulario** `S`. Una llamada por libro sobre **las tarjetas que ya tiene el mazo**, no
  sobre el libro: es barato y se ciñe a lo que realmente se repasa. Va en la ficha del libro
  sincronizada, como `chapterOrder` en [`chapter-gate.js`](app/js/ai/chapter-gate.js). La
  validación es código: ids únicos, sin duplicados por nombre normalizado y tamaño entre tarjetas/5 y tarjetas/3 (tope 80).
- **F1 — Etiquetado** `S`. Un trabajo que etiqueta los mazos **existentes** (tarjetas y
  vocabulario, sin texto del libro) y añade la etiqueta al generar tarjetas nuevas
  ([`flashcards.js`](app/js/ai/flashcards.js), en el esquema de `front/back/chapter/src`). La
  validación también es código: los ids existen, `concept ∉ uses` y `uses ≤ 4`. Si una tarjeta no
  valida, se queda sin etiqueta.
- **F2 — Golden y contrato (EV5)** `S`. Se etiquetan a mano unas 40 tarjetas reales (DDIA caps.
  6 y 10, ver «MVP con DDIA») con `concept` y `uses`. Métrica primaria: **precisión de `uses`
  ≥ 80 %**, porque un `uses` falso da crédito sin haber repaso detrás y esconde tarjetas. El recall de `uses` debe ser ≥ 50 %,
  ya que perder crédito solo cuesta eficiencia. Time-box: 2 ciclos de prompt. Si no se llega, el
  ítem se para aquí y el vocabulario queda para P52 y P51.
- **F3 — Modo sombra** `S`–`M`. Al calificar ([`study.js` `finishAttempt`](app/js/ai/study.js))
  se calcula el crédito que **se habría dado** y se guarda en el intento como
  `implicit: [{ cardUid, w, dueAntes, dueSombra }]`. **No se toca ningún `srs`.** Los intentos ya
  viajan por sync y el MCP los lee (`get_attempts`, P53), así que la medida se puede hacer desde
  fuera.
- **F4 — Activar** `M`. Detrás de un ajuste, desactivado por defecto, y solo si F3 lo valida.
  Deshacer una nota deshace también el crédito que dio (pila de deshacer de `study.js`).
- **Después:** equivalentes entre libros, reutilizar el vocabulario en P52 F1 (avisos), en P51
  (ideas grandes) y en las parejas «se confunde con».

**MVP = F0 + F1 + F2 + F3.** No cambia la programación de nadie y responde la única pregunta que
importa: si el crédito implícito es seguro.

**MVP con DDIA (decidido 2026-11-03).** El MVP se hace solo con *Designing Data-Intensive
Applications*: es técnico, sus capítulos dependen unos de otros y es el libro con más tarjetas.
Hay que fijarse en tres cosas: el vocabulario es de todo el libro, el crédito cruza mazos y en el
estado actual casi no hay volumen para medir.

*Estado de partida (MCP, 2026-11-03).* `bookId c0acb8da…80f2`, con **11 mazos, uno por capítulo**
(caps. 1–11; el 8 es el más grande, con 42 tarjetas), y **203 tarjetas: unas 180 nuevas** (`srs`
nulo) y unas 23 con algún repaso. Hay **42 intentos en total** (39 `reveal`, con un 60,6 % de
acierto a la primera, y 3 `choice`) y 9 matrices generadas, ninguna hecha. Todos los mazos tienen
casi todo vencido.

*Lo que dicen las tarjetas reales (caps. 6 y 10, leídas por el MCP).*
- **Las dependencias cruzan capítulos.** Las del cap. 10 usan conceptos del 6: «Which replication
  methods can be linearizable?» necesita líder único, multi-líder, sin líder y quórum. Por eso el
  vocabulario es **del libro** y el crédito va **entre mazos**. Un vocabulario por mazo no
  serviría.
- **Las comparaciones (`X vs Y`) son la fuente natural de «contiene».** Casi un tercio de las
  tarjetas lo son: «Serializability vs linearizability?», «Lamport/hybrid clocks vs vector
  clocks?», «Read repair vs hinted handoff?».
- **Las tarjetas de definición tienen `uses` vacío** («What does linearizability promise?», «What
  is a version vector?»). Reciben crédito, pero no lo dan, y es lo correcto.
- **Las de opciones aplican conceptos de otras tarjetas.** «A Raft leader is paused…» aplica
  quórum y época; «n = 5, w = 3, r = 3…» aplica la condición w + r > n. Son las que más crédito
  dan.
- **Ya hay parejas que se confunden.** La de opciones «refreshes twice…» pide distinguir lecturas
  monótonas, *read-after-write* y *consistent prefix*. Se anotan para «se confunde con», pero no
  entran en el MVP.
- **El tope de `uses` es 4, no 3.** La tarjeta de qué métodos de replicación son linealizables
  necesita 4 conceptos.

*Ejemplos de etiqueta (orientativos; el golden decide).*

| Tarjeta | `concept` | `uses` | A quién da crédito si se acierta |
|---|---|---|---|
| Do Lamport timestamps give linearizability? | lamport-clock | linearizability | Las de qué promete la linealizabilidad y sus usos |
| What is a sloppy quorum, and what does it give up? | sloppy-quorum | quorum-condition | El cloze w + r > n y la de opciones n = 5 |
| (opciones) A Raft leader is paused… | leader-election-consensus | quorum, epoch | Las de quórum y época |
| What is a version vector? | version-vector | concurrency | Las de qué es concurrente |
| What does linearizability promise? | linearizability | — | No da crédito (definición) |

*Golden (F2).* Las 41 tarjetas de los caps. **6 y 10**, que son donde más dependencias hay y donde
las del 10 usan las del 6. Primero las etiqueta el agente como propuesta y después las corrige
Luis, todas. Se guarda en `evals/private/`, que está en `.gitignore`: el repo es público y las tarjetas citan
el libro. El resultado y el nombre del run se anotan en `docs/EVALS.md`. **El golden no puede
salir del mismo prompt que se evalúa:** se mide la tasa de acuerdo entre la propuesta y la
corrección, y la métrica de F2 se calcula contra la corrección. El prompt de F1 se itera sobre los
caps. 1–5 y 7–9, nunca sobre el golden.

*El problema del volumen y cómo se mide igualmente.* Con 180 tarjetas nuevas, casi ninguna puede
recibir crédito: las que tienen `reps = 0` no reciben. Al ritmo actual, el contrato de acierto de
F3 → F4 no cierra en 3 semanas. Por eso la medida del MVP tiene tres partes, por orden:
1. **Simulación sin esperar (F3a)** `S`. Un script en `scripts/` que tome las 203 tarjetas
   etiquetadas y simule 30 días de repaso con FSRS y la nota «Bien», con y sin crédito. Saca el %
   de repasos explícitos ahorrados y cuántos enlaces «contiene» se usan. Si el ahorro sale por
   debajo del 15 % ya con el modelo ideal, se para antes de tocar la app.
2. **Auditoría de los créditos en sombra (F3b).** Los primeros 30 créditos que registre la sombra
   se revisan a mano: ¿tiene sentido que acertar X aplace Y? Hace falta un 90 % de créditos
   razonables. Es la medida de precisión del enlace en uso real, y no necesita volumen.
3. **Contrato de acierto** (el de abajo). Se queda en tendencia mientras no haya volumen. Para que
   lo haya, Luis repasa DDIA a diario con el tope de nuevas por defecto durante las 3 semanas. Con
   unos 15 repasos al día salen unos 300 intentos: suficiente para ver la tendencia, no para
   cerrar el contrato.

*Orden de trabajo y piezas.*
1. F0 + F1 como **trabajo de agente** sobre los 11 mazos (una llamada para el vocabulario con las
   203 tarjetas, y una por mazo para etiquetar). Los campos `concept` y `uses` van en la tarjeta y
   el vocabulario en la ficha del libro. Hay que comprobar que el sync y `deck-repair.js` conservan
   los campos nuevos y que el `.apkg` de [`anki-export.js`](app/js/ai/anki-export.js) los ignora.
2. El golden de F2 sobre los caps. 6 y 10, con la métrica.
3. La simulación F3a (script), que no toca la app.
4. La sombra F3b en `finishAttempt`, con el campo `implicit` en el intento, y que el resumen de
   `get_attempts` cuente los créditos en sombra.
5. Tests: unitarios del cálculo del peso y de la propagación, que es pura y va en un módulo nuevo
   junto a `srs.js`. Y uno de `study` que compruebe que en sombra **ningún** `srs` cambia.

*Hecho cuando:* DDIA tiene vocabulario y tarjetas etiquetadas; el golden está corregido y la
precisión de `uses` medida; la simulación da el % de ahorro; y la sombra registra créditos que se
pueden leer por el MCP. Con eso se decide F4, o se para.

**Contrato de F3 → F4 (la medida que decide).** Hay que fijarse en las tarjetas que en sombra se
habrían aplazado (`dueSombra > fecha` en que de verdad se repasaron). Su acierto en ese repaso
explícito tiene que ser **igual o mejor**, dentro de 5 puntos, que el de las tarjetas con el mismo
`prevInterval` que no recibieron crédito. Si es peor, el crédito esconde tarjetas que hacían falta,
y el registro dice qué conceptos y qué enlaces fallan. Lo secundario es cuántos repasos explícitos
se habrían ahorrado (% de vencidas que el crédito habría cubierto); si es menos del 15 %, no
compensa activarlo. `c` se ajusta en sombra: se empieza en 0,5. Time-box: 3 semanas de uso real; si
no hay volumen, se queda en tendencia y no se activa.

**Riesgos.**
- **Libros que no son técnicos.** En ensayo o narrativa casi no hay «contiene»: `uses` saldrá
  vacío y el ítem no hará nada, que es lo correcto.
- **Etiquetas viejas.** Si se edita una tarjeta, su etiqueta deja de valer. Se borra al editar
  `front` o `back` (el `cardHash` de `attempts` ya detecta el cambio).
- **El MCP** puede crear tarjetas (`add_cards`) sin etiqueta. Esas no participan hasta que el
  trabajo de F1 las etiquete.

**Fuera, a propósito:** pesos escritos a mano o pedidos al modelo; propagar más de 2 saltos;
adelantar repasos por crédito (solo se aplaza); grafo entre libros en el MVP; tocar la retención
objetivo de FSRS; cualquier UI más allá del ajuste de F4.

### BR-32 · Preguntas antes de leer el capítulo

- Estado: Idea
- Esfuerzo: M
- Antes: P17
- Detalle: BACKLOG-HISTORICO.md § Aprendizaje basado en evidencia

Tareas:
- [ ] BR-32.1 Generarlas al abrir el capítulo, sin frenar la lectura
- [ ] BR-32.2 Cerrarlas al terminar, con corrección y cita
- [ ] BR-32.3 Las falladas dos veces, a tarjeta

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; no está en el código; falta decidir cómo se salta · orqui (worker)

Contexto:

#### P17 — Preguntas ANTES de leer (efecto pretesting) · `M` · **evidencia fuerte, nadie lo tiene**

**Qué es.** Al abrir un capítulo, 2-3 preguntas sobre material que **todavía no has leído**. Fallas,
lees, y al terminar te las devuelve para responderlas de verdad.

**Por qué.** El **efecto de pretesting/prequestioning** está sólidamente establecido: preguntar antes
mejora la retención posterior **incluso cuando el lector falla todas las respuestas** — el error
genera atención, curiosidad y mejor organización de lo que viene
([Pan & Carpenter, 2023](https://link.springer.com/article/10.1007/s10648-023-09814-5)). Es
*generación*, no recuperación: encaja en el escalón constructivo del ICAP.

**Por qué aquí.** Es la feature que mejor encaja con un LECTOR y que no tiene la competencia: sabemos
qué capítulo abres y cuál viene después. Y el objeto es casi el mismo que ya extrae
[`flashcards.js`](js/ai/flashcards.js) (unidad de contenido + cita al pasaje): cambia **cuándo** se
pregunta, no qué se extrae.

**Piezas:**
1. Generación al abrir capítulo (o precalculada para el siguiente, sin bloquear la lectura).
2. **Ver la respuesta está deshabilitado hasta leer**: el valor está en fallar, no en acertar. Si se
   puede desplegar la solución, es un resumen con pasos extra.
3. Cierre al terminar el capítulo: las mismas preguntas, ahora con corrección y cita.
4. Las falladas dos veces → tarjeta en el mazo del libro (engancha con [`srs.js`](js/ai/srs.js)).

**Riesgos:** interrumpir al que solo quiere leer (debe ser saltable y recordar la elección);
preguntas triviales o que se responden solas si el modelo ve demasiado contexto del capítulo.

### BR-33 · Las tarjetas nacen también de una duda o de un hueco

- Estado: Idea
- Esfuerzo: S
- Antes: P18, P24 (repaso) (lo hecho, en los dos casos, en el histórico)

Tareas:
- [ ] BR-33.1 Tarjeta desde una respuesta del chat
- [ ] BR-33.2 Tarjeta desde un hueco del Feynman

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; comprobado: ya nacen de un subrayado y de una nota, pero no de estos dos sitios · orqui (worker)

### BR-34 · Las tarjetas visuales salen de cualquier figura

- Estado: Idea
- Esfuerzo: M
- Antes: P35
- Detalle: odd/tasks/tarjetas-visuales.md

Tareas:
- [ ] BR-34.1 Detectar figuras vectoriales y las de CSS
- [ ] BR-34.2 Medir la calidad en más libros
- [ ] BR-34.3 Estilos propios para la revisión del boceto
- [ ] BR-34.4 Decidir si la figura viaja a Anki

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; son los restos de la primera entrega · orqui (worker)

Contexto:

#### P35 — Tarjetas visuales: lo que quedó pendiente de la primera entrega · `M` acumulado

> **Entregado (ver CHANGELOG 2026-09-28 · [ADR-039..043](DECISIONS.md)):** tres tipos de tarjeta
> junto a `basic`/`cloze` — oclusión sobre la figura real del libro, diagrama SVG generado y
> dibujo de memoria revisado con visión —, pipeline de dos modelos con grounding verificado
> (52/52 etiquetas), extracción de figuras de PDF (operator list) y EPUB (zip), menú de tipos en
> flashcards, render en estudio y campos visuales sellados en el sync. Especificación y evidencia:
> [`odd/tasks/tarjetas-visuales.md`](odd/tasks/tarjetas-visuales.md). Lo de abajo es lo que NO
> entró.

- **La extracción no ve todas las figuras** · `M`. En PDF solo se detectan imágenes raster
  embebidas (objetos de imagen pintados en la operator list, con filtros de lado mínimo y área
  2%–95% de la página): una figura vectorial dibujada a trazos no se detecta. En EPUB se recorren
  `<img>`/`<image>` de los XHTML del zip: quedan fuera las imágenes referenciadas por CSS, y el
  grounding con visión sobre figuras SVG no está validado (el prompt pide píxeles). Tope de 12
  figuras por libro. Las figuras de EPUB no llevan página (`page`/`rect` null), así que desde la
  tarjeta no hay «ver en el libro».
- **Calidad de oclusiones y diagramas sin medir a escala** · `M`. El grounding se verificó sobre
  4 figuras de prueba (52/52 etiquetas); la guarda de la spec pide validar el prompt sobre más
  libros y estilos antes de confiar. Tampoco hay batería de evals para la selección de oclusión ni
  para los diagramas — qué tan bien elige el modelo QUÉ ocluir (regla de Mayer) es hoy una
  impresión de la demo, no un número.
- **La revisión del boceto no tiene CSS propio** · `S`. WU7 reutilizó las clases existentes
  (`.study-steps`) porque el CSS quedó fuera del alcance; las nuevas (`study-review-*`,
  `study-step-*`) no tienen estilos en `modern.css`: funciona, pero se ve crudo.
- **Anki: la figura no viaja** · `S`–`M`. El comportamiento de WU8 ya está definido: el export es de
  TEXTO — `buildApkg`/`buildAnkiTxt` solo leen `front`/`back`, las visuales salen como pregunta +
  explicación y el modal lo avisa («Las tarjetas visuales viajan como texto…»). Lo pendiente es si
  vale la pena un export rico: embeber la figura o el SVG en el modelo Anki en vez de solo avisar.

### BR-35 · Gestionar mazos sin borrar y rehacer

- Estado: Idea
- Esfuerzo: L
- Antes: P36, P37
- Detalle: odd/tasks/gestor-mazos.md

Tareas:
- [ ] BR-35.1 Mover tarjetas entre mazos
- [ ] BR-35.2 Duplicar un mazo
- [ ] BR-35.3 Una sola fila de tarjeta para el repaso y el gestor
- [ ] BR-35.4 Importar mazos de Anki
- [ ] BR-35.5 Editor de oclusiones a mano
- [ ] BR-35.6 Segunda tanda del plan por capítulos
- [ ] BR-35.7 Test determinista de una corrida con dos tipos
- [ ] BR-35.8 Plan para un solo capítulo
- [ ] BR-35.9 Coste en dinero de una corrida, si alguien lo pide

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; son los restos de dos entregas y falta elegir cuáles valen la pena · orqui (worker)

Contexto:

#### P36 — Gestor de mazos: lo que quedó pendiente de la primera entrega · `M` acumulado

> **Entregado (ver CHANGELOG 2026-09-29 · [ADR-044..046](DECISIONS.md)):** reparación de
> identidad por título (ambigüedad nunca adivinada), remapeo de mazos dentro de `reconcile()` y
> pantalla «Mazos» en la biblioteca con reparación manual, edición en el sitio y creación a mano
> de tarjetas de TEXTO (P→R y cloze). Especificación: [`odd/tasks/gestor-mazos.md`](odd/tasks/gestor-mazos.md).
> Lo de abajo es lo que NO entró.

- **Crear a mano tarjetas visuales (editor de oclusiones)** · `L`. Fase 3 de la spec, fuera de
  alcance a propósito: una oclusión pintada a mano exige el editor de recuadros (arrastrar una
  caja sobre la figura real del libro, la misma maquinaria de figuras que ADR-039 extrajo) más la
  validación de la tarjeta resultante. Las visuales hoy solo nacen del generador.
- **Importar mazos** · `M`. Traer un mazo de fuera (el caso natural: un export Anki `.apkg` — el
  builder ya existe, falta el camino inverso— o el `.txt`). Decide qué gana el usuario: estudiar
  material ajeno sin pasar por el generador.
- **Mover tarjetas entre mazos** · `S`. Hoy la única manera de reagrupar es borrar y recrear. Con
  `remapDecks` como precedente, mover una tarjeta es tocar su `deckId`/array y sellar `updatedAt`
  para el merge por tarjeta — el caso de uso es separar el mazo que el generador mezcló.
- **Duplicar un mazo** · `S`. Estudiar dos variantes del mismo material (p. ej. un mazo «intenso»
  con suspensos distintos) sin regenerar nada: copia profunda con `uid` nuevos en las tarjetas
  para que el sync no los mezcle.
- **Extraer la fila de tarjeta compartida** · `S`. El markup de la fila está duplicado entre el
  repaso de flashcards (modal) y el gestor: dos sitios que pintar y editar la misma cosa. Un
  componente compartido evita que el próximo arreglo de fila se haga dos veces y quede distinto.

#### P37 — Multi-tipo y plan por capítulo: lo que quedó pendiente de la entrega · `M` acumulado

> **Entregado (ver CHANGELOG 2026-09-29 · [ADR-047..050](DECISIONS.md)):** multi-selección de
> tipos de texto (basic + cloze) con dos pasadas y arbitraje de formato por concepto, plan de
> tarjetas por capítulo sugerido por el agente, validado deterministamente y editable, con
> generación por capítulo en mazos separados. Especificación y cierre EV5:
> [`odd/tasks/multi-tipo-y-plan-capitulos.md`](odd/tasks/multi-tipo-y-plan-capitulos.md). Lo de
> abajo es lo que NO entró.

- **El camino multi-tipo no está medido por la batería** (hueco declarado del cierre EV5) · `S`–`M`.
  La batería del eval conduce el modal con la selección por defecto (un solo tipo), así que la
  cláusula de arbitraje y las dos pasadas quedan fuera de la medición — el cierre EV5 solo prueba
  que el camino de un tipo no cambió. Falta un **check determinista**: que una corrida de dos tipos
  produzca ambos formatos y que los cloze traigan huecos `{{c1::…}}` válidos; si se quiere juez,
  una variante de batería con ambos tipos seleccionados.
- **El tope de 12 capítulos por corrida** · `S`. Con un libro grande, el plan deja el resto de los
  capítulos para una segunda pasada (capítulos × tipos = llamadas pagas). Falta el flujo de
  «segunda tanda»: retomar los capítulos que quedaron fuera sin re-generar los ya hechos.
- **Plan para un solo capítulo** · `S`. El botón «Sugerir cantidades» solo aparece con el alcance
  de libro entero — que es donde tiene sentido repartir. Para el alcance de un capítulo no hay
  plan que editar; habría que definir qué significaría (¿reparto dentro de las secciones del
  capítulo?).
- **Presupuesto de coste en dinero** · `S`. Declarado fuera de alcance a propósito en la spec: la
  UI avisa el número de llamadas estimadas (capítulos × tipos), no su coste en dinero. Queda
  apuntado por si alguien lo pide; el aviso de llamadas cubre la decisión de lanzar o no.

### BR-36 · Los subrayados vuelven sin convertirlos en tarjetas

- Estado: Idea
- Esfuerzo: M
- Antes: P41

Tareas:
- [ ] BR-36.1 De 3 a 5 subrayados al día en «Hoy»
- [ ] BR-36.2 Sacar del repaso o pasar a tarjeta

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; no está en el código; su medida depende del `usage-log` · orqui (worker)

Contexto:

#### P41 — Repaso de subrayados, sin convertirlos en tarjetas · `M` · **bucle de retención**

El repaso de hoy es de **tarjetas** (P10, FSRS en P19): exige crear la tarjeta y responder. Gloss (y
Readwise antes) devuelve **los subrayados tal cual**: «Today, from your highlights», con una
frecuencia que se espacia («In a few days, then less often»), y un gesto para sacar un subrayado del
repaso sin borrarlo («It stays a highlight, but leaves the review»). Pide mucho menos esfuerzo y le
sirve al lector que no quiere estudiar, que es la mayoría (ver el hueco de retención en P10).

- **F1** `M`: 3–5 subrayados al día en la tarjeta «Hoy» de la biblioteca, con la cita, el libro y
  «Ver en el libro». Espaciado simple por subrayado (1 d → 3 d → 7 d → 21 d…) guardado junto al
  subrayado. No usa el scheduler de tarjetas: es mostrar, no evaluar.
- **F2** `S`: dos gestos por subrayado: «Fuera del repaso» (sigue siendo subrayado) y «A tarjeta»
  (reusa `cardFromSelection`, que ya existe). Así el subrayado que de verdad quieres retener pasa a
  FSRS sin pasos intermedios.
- **Sync:** el estado de repaso viaja con el subrayado, igual que el color y la nota.
- **Medida:** días con al menos un subrayado visto, frente a los días con repaso de tarjetas, en el
  `usage-log`. Si no sube la frecuencia de vuelta a la app, no se sigue.

### BR-37 · Estudiar una oposición de principio a fin

- Estado: Idea
- Esfuerzo: L
- Antes: P21

Tareas:
- [ ] BR-37.1 Test con penalización y simulacro cronometrado
- [ ] BR-37.2 Citar por artículo
- [ ] BR-37.3 Vueltas al temario
- [ ] BR-37.4 Cantar el tema
- [ ] BR-37.5 Literales exactos

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; es un vertical entero: antes hay que elegirlo · orqui (worker)

Contexto:

#### P21 — Vertical opositor: del estudio al examen · `L` · **el nicho que [`LAUNCH_PLAN.md`](LAUNCH_PLAN.md#L75) señala**

**Contexto (2026-07-27).** El plan de lanzamiento nombra el pivote — *"pivotar el mensaje 100% a
estudiantes de oposiciones/certificaciones/medicina […] Este público paga más y más rápido"* — y
[PDF6](BACKLOG-HISTORICO.md#pdf6--segmentación-estructural-de-pdfs-planos-temarioslegales--m---2026-07-16) ya entregó la
mitad de contenido: detección de `TÍTULO`, `CAPÍTULO`, `Artículo N`, `Tema N` en PDFs planos, que es
exactamente el material del nicho. Lo que falta **no es contenido: es el formato de evaluación.**

La app entrena **recuerdo libre** (flashcards + SRS). Al opositor le evalúan con **test de opciones y
penalización por fallo**, y en muchos cuerpos con **desarrollo o exposición oral de un tema entero**.
Son habilidades distintas de la que entrenamos hoy.

> **Deuda de promesa.** [`paywall.js` L20](app/js/ui/paywall.js#L20) ya vende la feature Pro como
> *"Repaso espaciado (**quizzes**)"*, y [MON2](#br-4--cobrar-plus)
> lista "quizzes" entre los puntos de gate. Un opositor lee «quiz» y entiende test con opciones.
> Estamos cobrando por una palabra que el producto todavía no cumple: F1 la cumple.

**F1 — Modo test con penalización** · `M` · *la pieza que decide*
Opción múltiple (4 opciones) generada desde los pasajes del temario, con puntuación real:
aciertos − fallos/k, con `k` configurable por convocatoria (3, 4, o sin penalización — **varía y no
debemos asumir una**). Enseña lo que las flashcards no pueden: **cuándo no contestar**.
- **Lo difícil son los distractores, no la pregunta.** Tienen que salir del propio temario —el
  artículo vecino, el plazo parecido, el órgano que se confunde—. Un distractor absurdo convierte el
  test en un regalo y destruye el valor de la penalización. Materia prima: los pasajes hermanos que
  ya devuelve [`retrieval.js`](app/js/ai/retrieval.js) (mismo capítulo/sección).
- Cada pregunta conserva su ancla `[[aN]]` → justificación citada al corregir.

**F2 — Simulacro cronometrado** · `M` · *convierte la app en donde MIDES si apruebas*
N preguntas, T minutos, nota con la penalización aplicada y **desglose por tema** («fallas el Título
VIII»). Las falladas entran automáticamente al mazo SRS del libro
([`srs.js`](app/js/ai/srs.js)) — el bucle que cierra estudio y examen.
Misma pieza que F1: hacerlas juntas.

**F3 — Citar por artículo, no por página** · `S` · *la más barata, se apoya en PDF6*
Que citas y tarjetas digan **«art. 103.1 CE»** y no «pág. 47». Para un opositor la cita *es* el
contenido: sin el artículo no puntúa en el desarrollo. PDF6 ya reconoce el literal `Artículo N`;
falta propagarlo al `label` de la cita.

**F4 — Vueltas al temario (SRS a nivel de TEMA)** · `M`
El opositor no piensa en tarjetas: piensa en **temas** y en **vueltas** (primera, segunda…).
Necesita «qué tema toca hoy» y «cuándo repaso el tema 12». Hoy el SRS programa *tarjetas*
y [P12](BACKLOG-HISTORICO.md#p12--flashcards-por-libro-y-por-estantería-selector-de-repaso---sm) da ámbitos por
libro/estantería; falta el **tema como unidad programable** con su propio estado de madurez. El
scheduler es puro y reutilizable → menos código del que parece.

**F5 — «Cantar el tema»** · `M` · *extiende [P18](BACKLOG-HISTORICO.md#p18--modo-feynman-explicas-tú-el-libro-te-contrasta--m--cima-del-icap)*
Exponer un tema **completo contra reloj**, en voz. El Feynman ya reconoce voz (`speechSupported` /
`createDictation` en [`feynman.js`](app/js/ai/feynman.js)) — la infraestructura está construida y
desaprovechada. Lo que cambia es la **unidad** (tema entero, no un concepto) y el **criterio**: no
diálogo socrático, sino **rúbrica** — epígrafes cubiertos, artículos citados, orden, tiempo.

**F6 — Literales exactos** · `S`
Enumeraciones y plazos se memorizan palabra por palabra. El cloze ya existe; falta un tipo *literal*
que compare **estrictamente** y señale la palabra que falta, en vez de la autoevaluación generosa del
repaso actual. Encaja con el «bonus opositor» ya anotado en PDF6 (`Artículo {{c1::168}}`).

**Fuera de alcance — decidido, no pendiente:**
- **Actualización normativa automática** («tu PDF cita la ley derogada»). Suena irresistible y es una
  trampa: exige fuentes vivas, mantenimiento perpetuo y nos hace responsables. Un opositor que
  suspende porque le dijimos que un artículo seguía vigente no vuelve.
- **Banco de preguntas de convocatorias pasadas.** Lo más pedido y lo peor: derechos de terceros y
  curación infinita. Generar desde *su* temario es defendible; redistribuir exámenes ajenos, no.

**Orden:** F1+F2 juntos (formato de evaluación + cierra la deuda del paywall) → F3 (barata, PDF6) →
F4 → F5 → F6.

### BR-43 · La fiabilidad de las piezas críticas tiene presupuesto

- Estado: Idea
- Esfuerzo: L
- Antes: TEC11
- Detalle: docs/EVALS.md

Tareas:
- [ ] BR-43.1 Convergencia del sync con varios dispositivos
- [ ] BR-43.2 Peor caso de segmentación, y Web Worker si hace falta
- [ ] BR-43.3 Cobertura de texto perdido al segmentar
- [ ] BR-43.4 Presupuesto de fallos del agente
- [ ] BR-43.5 Completar las métricas del lector PDF

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; pide un baseline por pieza antes de tocar nada · orqui (worker)

Contexto:

#### TEC11 — Performance y fiabilidad de las piezas críticas: cerrar la brecha a nivel staff · `M`–`L` · **pendiente**

**El caso.** Revisión de arquitectura (2026-10-05) de las cuatro piezas con más superficie de la app
—segmentación, motor de sync, lector PDF y pipeline del agente—. Las cuatro están a nivel **senior
alto**; lo que las separa de staff no es criterio ni features, sino **presupuesto medido, degradación
explícita y cobertura de los modos de fallo**. No hay que reescribirlas: hay que medir lo que no está
medido y blindar los huecos que ya se conocen.

**Segmentación** ([`segment.js`](app/js/ai/segment.js), [`segment-pdf.js`](app/js/ai/segment-pdf.js)).
- **Perf:** cede el hilo (`scheduler.yield`, lotes de 200 bloques) pero sigue en el hilo principal; un
  libro grande lo congela a saltos. Candidata a **Web Worker**; mientras tanto, **presupuesto de peor
  caso** en el arnés para EPUB y PDF grandes.
- **Dato:** el estado intermedio es un **string** `[[aN]] texto` que cada consumidor re-parsea con
  regex ([`retrieval.js`](app/js/ai/retrieval.js), [`context.js`](app/js/ai/context.js)). Persistir
  **pasajes estructurados** quita el round-trip y el acoplamiento formato↔parsers.
- **Fiabilidad:** el fallo de una sección o página se traga (`console.warn` + `continue`) sin registrar
  **cuánto** se perdió. Exponer cobertura (bloques leídos vs. fallidos).

**Motor de sync** ([`sync/`](app/js/sync)) — la pieza más compleja de la app.
- **Fiabilidad:** la convergencia descansa en invariantes sutiles (contadores monótonos, digests,
  tombstones). Falta un test de **convergencia multi-dispositivo** —fuzz de ciclos pull/push
  concurrentes—; hoy solo hay casos sueltos con proveedores simulados ([ADR-038](DECISIONS.md)).
- **Presupuesto:** ni el coste por ciclo (peticiones + bytes) ni la tasa de «ciclos que convergen sin
  reescritura» están medidos.

**Lector PDF** ([`pdf-reader.js`](app/js/pdf-reader.js)).
- **Perf:** el arnés mide el lector **EPUB** (TEC3/TEC4); falta la **paridad para PDF** (cola de render
  por prioridad, ghosts, zoom de dos capas sin re-render).
- **Fiabilidad:** es la pieza con más estado mutable de módulo (`active`, `claimSeq`, `zoom`,
  `jumpGuardUntil`…); los tests son E2E y no hay invariantes de la cola de render/zoom.

**Pipeline del agente** ([`ai/`](app/js/ai)).
- La **calidad** ya tiene presupuesto ([`npm run eval`](docs/EVALS.md), EV5). Falta el de
  **fiabilidad**: tasa de fallback a BM25, 5xx/524, cola offline ([ADR-035](DECISIONS.md)).

**Contrato (EV5).** Cada pieza escribe su baseline medido + métrica primaria + time-box **antes** de
tocarla, igual que un ítem de calidad. Sin baseline no se «optimiza»; y lo que ya tiene presupuesto
(EPUB, evals) no se reworkea.

### BR-44 · Cambiar de capítulo en un EPUB no se nota

- Estado: Idea
- Esfuerzo: M
- Antes: TEC4, TEC3 (lo hecho, en el histórico)

Tareas:
- [x] BR-44.1 Medir el lector (F0) (2026-08-19)
- [ ] BR-44.2 Medir en un móvil de gama media y con `p1-relativity.epub`
- [ ] BR-44.3 `manager: 'continuous'` y volver a medir
- [ ] BR-44.4 Pintar el PDF fuera del hilo principal
- [ ] BR-44.5 foliate-js: congelado; solo si se cumple una de las dos condiciones del veredicto

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; falta la medida en móvil, que decide si vale la pena · orqui (worker)

Contexto:

#### TEC4 — El motor EPUB: ¿techo o sospecha? · `S` (F1) · **F2 congelada tras medir**
**Diagnóstico.** El PDF está en la parte alta del mercado web: virtualización con `IntersectionObserver`
(`rootMargin: 150%`) + liberación de canvas lejanos, zoom de dos capas (base oversampleada 1.5×·dpr +
parche de detalle al detenerse) con el gesto resuelto en `transform` sobre GPU sin tocar pdf.js, y
cancelación de `renderTask`. Ver [`js/pdf-reader.js`](app/js/pdf-reader.js) y TEC1.

El EPUB no, y **no es por el código propio sino por [epub.js 0.3.93](app/vendor/epub-0.3.93.min.js)**,
que está efectivamente sin mantenimiento y cuya arquitectura —un iframe por sección + CSS multicolumn—
impone costes inatacables desde fuera:
1. **Frontera de capítulo = iframe nuevo + layout completo + medición de columnas.** Los pases dentro
   de un capítulo son baratos; los de frontera no. En secciones grandes, parpadeo visible.
2. **Cambiar tipografía o tema rehace la maquetación entera** del iframe.
3. **`locations.generate(1024)` recorre el libro completo en el hilo principal**
   ([epub-reader.js L1011](app/js/epub-reader.js#L1011)). Ya se cachea en IDB —el arreglo correcto—
   pero la *primera* apertura de un libro grande sigue quemando main thread.
4. **`pinnedCfi` existe porque el layout es inestable.** Es un parche excelente sobre cimiento frágil.

> ⚠️ **El diagnóstico de arriba es la HIPÓTESIS de partida; se deja tal cual por trazabilidad. F0 la
> midió y solo sostiene el punto 1.** El 2 es falso (cambiar el cuerpo de letra: ~55 ms) y el 3 está
> muy inflado (~2,2 s una vez por libro, ya cacheado). Ver el veredicto al final.

**Plan por fases — no big-bang.**

- **F0 · [TEC3](BACKLOG-HISTORICO.md#tec3--arnés-de-medición-de-rendimiento-del-lector---2026-08-19-s) ✓.** Hecho, y **reordena lo que sigue.**
- **F1 · Quick wins sin cambiar de motor** `S`, reordenada con los datos de F0:
  - **`manager: 'continuous'` en `renderTo`** ([L493](app/js/epub-reader.js#L493), hoy el default).
    **El único con recorrido demostrado:** `section.load` p95 es 477–584 ms contra 66–80 ms de un pase
    normal. Pre-renderizar vecinos lo esconde. Cuesta memoria — hay 20 MB de margen sobre el
    presupuesto del heap para gastarlos aquí, y el arnés dirá cuánto.
  - ~~**Locations en Web Worker**~~ · **archivado**: medido, son **~2,2 s** en un EPUB de 14 MB, una
    sola vez por libro y ya cacheado en IDB. No es el pico que se suponía. Se reabre solo si el móvil
    de gama media lo desmiente.
  - ~~**`modulepreload`**~~ · **archivado**: el arranque en frío mide **155 ms**. La cascada de módulos
    ES no es un problema; no hay nada que colapsar.
- **F2 · Migrar a [foliate-js](https://github.com/johnfactotum/foliate-js)** `L`. Motor de Foliate/Readest,
  mantenido. Gana: paginador sin el thrash de recarga por sección, fixed-layout decente (cómic/manual
  ilustrado, hoy pobre) y progreso proporcional sin pre-pase de locations.
  **Riesgos reales, en orden:**
  - **CFIs.** De ellos cuelgan subrayados, marcadores, progreso, [`sync/layout.js`](app/js/sync/layout.js),
    el pin de reflow y las anclas de citas del agente. foliate-js implementa CFI, pero hay usuarios con
    datos sincronizados. **Bloqueante: test de migración que abra un backup real y verifique que los N
    subrayados siguen resolviendo.** Sin eso, no se toca.
  - **Sandbox.** Reproducir `allow-same-origin` SIN `allow-scripts` (defensa de la key BYOK, ver
    [L505-511](app/js/epub-reader.js#L505)).
  - **Re-cableado:** `touch-select.js`, tap-to-turn, inyección de tema, selección→agente.
  - **Vendorizado:** foliate-js son módulos ES; los vendor de hoy son scripts clásicos con global.
    Ampliar `vendor-loader.js` con `import()` (la CSP `script-src 'self'` lo permite).
- **F3 · Paginación propia fuera del iframe-por-sección.** Solo si F0 dice que ni con foliate se llega.
  Hoy no está justificado.

**Extra PDF (independiente):** render base a `OffscreenCanvas` en worker para que el scroll no comparta
hilo con la rasterización. Verificar soporte en pdf.js 3.11 — puede exigir subir a 4.x/5.x, que rompe
`renderTextLayer` (acoplamiento ya anotado en TEC1).

**Veredicto tras F0 (2026-08-19).** El diagnóstico era correcto en la forma y **exagerado en la
magnitud**: entrar en sección nueva cuesta ~7× un pase normal, sí, pero son ~500 ms en el peor
percentil, no el desastre que se describía. No hay fuga de memoria, ni arranque lento, ni reflow
tipográfico caro. **F2 (foliate-js) queda congelada**: es cambiar el motor —con los CFIs de subrayados
de usuarios reales de por medio— para ganar medio segundo en una transición que ocurre una vez cada
varias decenas de páginas. Se reabre solo si se cumple una de dos condiciones:
1. La medición en **móvil de gama media** o en un EPUB de **secciones pequeñas y numerosas**
   (`p1-relativity.epub`) multiplica el coste hasta hacerlo constante en la lectura.
2. Aparece una necesidad de **producto** que epub.js no puede dar (fixed-layout decente para cómic o
   manual ilustrado es la candidata real), y entonces el rendimiento es el acompañante, no el motivo.

**Y la pregunta estratégica sigue en pie:** en EPUB **nadie gana el mercado por rendimiento** — es
higiene, no diferenciación. La ventaja de BookReader es el agente sobre el libro entero. Los datos de
F0 dicen que la higiene ya está hecha.

#### Pendiente de TEC3 (la ficha, en el [histórico](BACKLOG-HISTORICO.md#tec3--arnés-de-medición-de-rendimiento-del-lector---2026-08-19-s))

**Pendiente:** medir en un móvil de gama media (el techo real; el portátil esconde el problema) y en
`p1-relativity.epub`, de secciones pequeñas y numerosas — el perfil **opuesto** a Pro Git, donde las
fronteras dominan la lectura y `section.load` se paga cada pocas páginas.

### BR-47 · Los evals miden lo que hoy se da por bueno

- Estado: Idea
- Esfuerzo: M
- Antes: EV5, P14, TEC9 (atenuación) (lo hecho, en el histórico)
- Detalle: docs/EVALS.md

Tareas:
- [ ] BR-47.1 Volver a medir la métrica que era ruido del criterio y decidir si merece valla (EV5)
- [ ] BR-47.2 Cobertura del mapa al expandir (P14)
- [ ] BR-47.3 Mirar `meta.attenuation` en la próxima pasada (TEC9)
- [ ] BR-47.4 El `null` de la expansión de consulta (IA7)

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; restos sueltos de fichas cerradas; se hacen cuando toque pagar una pasada · orqui (worker)

### BR-48 · Saber qué usa de verdad un lector

- Estado: Idea
- Esfuerzo: S
- Antes: P30, P58 (lo hecho, en el histórico)

Tareas:
- [ ] BR-48.1 Leer el `usage-log`: qué ayudas se descartan y qué pasos nadie completa
- [ ] BR-48.2 Dos semanas de uso de la cabecera de estantería, y decidir si se queda

Registro:
- 2026-12-27 · Idea · viene del backlog antiguo; las dos entregas quedaron pendientes de una medida con uso real · orqui (worker)

### BR-57 · Un agente se puede conectar nada más activar el sync

- Estado: Idea
- Esfuerzo: S
- Antes: sin código (relacionadas: BR-5, BR-56)

Tareas:
- [ ] BR-57.1 Que el Worker reconozca la clave también por su fichero de control, no solo por el manifest

Registro:
- 2027-01-01 · Idea · salió al arreglar BR-56; cambia el Worker, así que quedó fuera de aquel arreglo · claude (worker)

Contexto:

Para saber si la clave es la buena, el Worker mira si existe el manifest, que es lo último que se sube. Entre activar el
sync y acabar el primer ciclo, crear un agente contesta `wrong_key` con la clave correcta. La app ya deja un fichero de
control al activar el sync (`bookreader/keycheck`), y es lo que mira ella misma al emparejar. Visto en los tests de BR-56.

### BR-58 · Una ficha de libro dañada no para el sync de los demás

- Estado: Idea
- Esfuerzo: S
- Antes: sin código (relacionada: BR-56)

Tareas:
- [ ] BR-58.1 Reproducirlo con un test: una ficha que no se descifra y otra que no es JSON válido
- [ ] BR-58.2 Decidir qué se hace con ella: saltarla y decirlo, o volver a una versión anterior. Nunca pisarla sin avisar

Registro:
- 2027-01-01 · Idea · visto en el código al arreglar BR-56; sin reproducir y sin casos conocidos · claude (worker)

Contexto:

Al bajar las fichas de libro, un error al descifrar o al leer una corta el ciclo entero, y el siguiente vuelve a tropezar
con la misma: no se sincroniza nada más. Hay que distinguirlo de un fallo de red, que sí debe parar y reintentar.

### BR-62 · La app abre en Safari anterior a 16.4

- Estado: Idea
- Antes: sin código (relacionada: BR-60)

Registro:
- 2027-01-02 · Idea · visto en el código al revisar BR-60; sin probar en un Safari antiguo · claude (worker)

Contexto:

`app/js/ai/sources.js:45` usa un *lookbehind* (`(?<=…)`), que Safari no entiende antes de la 16.4: es un error de sintaxis y
el módulo no carga, ni `panel.js`, que lo importa: la app arranca (el panel se carga aparte), pero el agente no. El repo
no declara qué navegadores admite. Falta probarlo y decidir si se reescribe la expresión o se declara el mínimo.

### BR-63 · Abrir un libro no marca como leída la posición que llegó de otro aparato

- Estado: Idea
- Antes: sin código (relacionada: BR-61)

Registro:
- 2027-01-02 · Idea · visto al medir BR-61 y comprobado en Chromium con un libro libre · claude (worker)

Contexto:

Al abrir un EPUB con una posición que llegó por sync, el lector la re-emite como comienzo de la página de este aparato, que
no es la misma cadena, y `flushLastPosition` (`epub-reader.js`) la vuelve a sellar con la hora actual sin haber leído. Para
el LWW del sync pasa a ser «la más reciente», y el `lastReadAt` del MCP la da por leída. En PDF, `saveLastPage` sella en
cada apertura; el MCP no lee ese sello. Falta decidir el arreglo.

### BR-64 · Decidir si las pausas largas cuentan como lectura

- Estado: Idea
- Esfuerzo: S

Tareas:
- [ ] BR-64.1 Decidir qué hacer cuando una página supera el techo de silencio (antes BR-61.5)

Registro:
- 2027-01-02 · Idea · sale de BR-61 al cerrarlo · claude (worker)

Contexto:
Contarlas cambiaría qué significa la cifra de Análisis, que hoy es tiempo entre vueltas de página a ritmo plausible. BR-61 no lo tocó.

## Descartada

### BR-49 · Mandar el libro entero al modelo cuando cabe

- Estado: Descartada (medido el 7-nov-2026: no mejora lo bastante)
- Esfuerzo: M
- Antes: IA14
- Detalle: evals/ia14-whole-vs-rag.mjs

Registro:
- 2026-12-27 · Descartada · viene del backlog antiguo; medido el 2026-11-07: no se implementa · orqui (worker)

Contexto:

#### IA14 — Routing por tamaño: si el libro cabe, se entrega entero · `S`–`M` · **medido 2026-11-07: no se implementa**

**El caso.** La recomendación de Anthropic que casi nadie aplica: por debajo de ~200.000 tokens no hace
falta RAG — se entrega la obra completa, con prompt caching. Medido en la biblioteca (2026-11-02):
**24 de 56 libros** caben en el presupuesto actual de 60k tokens (≤45.000 palabras), **41** en un modelo
de 200k (≤100.000) y **49** en una ventana completa (≤200.000). Para esos libros, mejorar el índice es
trabajo perdido.

**Lo que ya existe.** IA1 dejó el presupuesto de tokens y el **prefijo estable para caching** en
[`js/ai/context.js`](app/js/ai/context.js) y [`js/ai/panel-template.js`](app/js/ai/panel-template.js);
`estimateTokens` ya existe y la app conoce el tamaño del libro segmentado. Falta la regla: si
`tokens(libro) ≤ presupuesto`, no trocear ni recuperar; si no, RAG como hoy.

**Por qué puede fallar y hay que medirlo.** Entregar 60k tokens en cada turno encarece el turno (mitigado
por caching) y puede diluir la atención del modelo frente a 5 pasajes quirúrgicos. La hipótesis es que en
un libro que cabe entero, «lo tiene todo» gana a «tiene los 5 mejores trozos»; hay que comprobarlo, no
asumirlo.

**Contrato (antes de implementar, 2026-11-07).**
- Batería: `evals/private/ia14-battery.json`, congelada antes de correr. Cuatro libros reales de la
  biblioteca que caben en 60k tokens (*DDD Distilled*, *Essential GraphRAG*, *Harness Engineering*,
  *La Revolución de la Comida Real*; 30–37k palabras, tres en inglés y uno en español). Por libro: 6
  preguntas de dato sobre un pasaje elegido con semilla fija (la mitad en español, como pregunta el
  usuario), 2 de síntesis de ≥3 capítulos y 1 trampa. La de IA5 no sirve tal cual: sus libros no son
  los que el usuario lee ni tienen preguntas de síntesis.
- Brazos, con el código real de la app (`evals/ia14-whole-vs-rag.mjs`): **rag** = `buildContext` de
  hoy con la expansión IA7 de verdad; **whole** = libro anotado entero con el encuadre «libro
  completo». Mismo modelo (`deepseek-v4-flash`) y mismo `systemPrompt`.
- Métrica primaria: en las preguntas de dato, **% de respuestas que citan el pasaje dorado (±1
  ancla)**. **Determinista.** Gate: whole ≥ rag + 10 puntos.
- Baseline: el brazo rag del mismo run (`evals/runs/ia14-<fecha>.json`).
- Secundarias (tendencia, no gate; juez `glm5.3-flash`): nota 0–2 en las de dato, cobertura de puntos
  clave en síntesis, honestidad en trampas, tokens por pregunta y latencia.
- Time-box: un run. Si el gate no se cumple, se cierra con el hallazgo y no se implementa.
- No replicado (se dice en el informe): la ronda agéntica de IA5 1b (se anota cuándo habría saltado),
  el capítulo del lector y la libreta.

**Resultado (run `ia14-2026-11-07`, 36 preguntas, juez sin razonamiento): gate NO cumplido → no se
implementa.**

| | RAG (hoy) | Libro entero |
|---|---|---|
| Dato · cita el pasaje dorado (±1) — **primaria** | 0,92 | 0,96 |
| Dato · nota del juez (0–2) | 1,88 | 2,00 |
| Síntesis · cobertura de puntos clave | 0,97 | 0,63 |
| Trampa · honesta | 1,00 | 1,00 |
| Tokens de contexto por pregunta | 19k | 58k |
| Respuestas truncadas | 0 | 3 |

- +4 puntos en la primaria, menos de los +10 del gate: es **una** pregunta, en español sobre un libro en
  inglés, en la que el RAG llegó con contexto vacío.
- El libro entero **empeora la síntesis**: con 50–60k tokens de entrada, `deepseek-v4-flash` razona más y
  agota `MAX_TOKENS` (3 de 8 respuestas de síntesis cortadas, una vacía). Y eso que el generador de las
  preguntas de síntesis veía el libro entero, un sesgo a favor de ese brazo.
- Cuesta 3× tokens por pregunta con la misma latencia mediana (12,9 s).

**El hallazgo que sí mueve algo (ítem aparte):** el fallo del RAG no es de recuperación. `expandQuery`
(IA7) llama al modelo lite con razonamiento: tarda 8–40 s, pasa el `EXPAND_TIMEOUT_MS` de 7 s y cae en
silencio a la pregunta cruda. Falló en 6 de 36 preguntas del run, y en una pregunta cruzada de idioma
eso deja BM25 sin nada. Con `thinking: false` la misma llamada tarda 2,6–3,3 s (medido con las dos
preguntas que fallaban). Arreglo de una línea en `app/js/ai/query-expand.js`, con su contrato.

**Fuera, a propósito.** Subir el presupuesto sin condición: lo que se entrega de más en un libro grande se
paga en cada pregunta y tapa lo relevante.

### BR-50 · Resumir el historial del chat que sale de la ventana

- Estado: Descartada (una llamada más por turno para muy pocas conversaciones)
- Antes: IA1 (lo hecho, en el histórico)
- Detalle: DECISIONS.md § ADR-010

Registro:
- 2026-12-27 · Descartada · viene del backlog antiguo; el backlog lo daba por «no planificado, bajo ROI»; se retoma solo si aparece la necesidad · orqui (worker)

### BR-51 · Editar a mano el mapa mental

- Estado: Descartada (es un editor de grafos: mucho alcance para el retorno)
- Antes: P14 (lo hecho, en el histórico)

Registro:
- 2026-12-27 · Descartada · viene del backlog antiguo; el backlog lo daba por «no planificado»; incluye guardar el plegado entre sesiones · orqui (worker)

## Hecha (las últimas 10; el resto, en BACKLOG-HISTORICO.md)

### BR-61 · Análisis deja de descartar lectura real

- Estado: Hecha
- Hecha cuando: en producción, leer en doble página en un PC con letra pequeña suma en Análisis; volver una página atrás, cambiar de app a media página, la primera página de un PDF y recargar no restan lo leído; tras saltar desde el índice y seguir leyendo cuentan también las primeras páginas; y el libro abierto sin nadie delante sigue sin sumar.
- Esfuerzo: M

Tareas:
- [x] BR-61.1 El paso máximo y el techo de silencio siguen a lo que cabe en pantalla (2027-01-02)
- [x] BR-61.2 Un tramo rápido se juzga con los anteriores, y volver atrás cuenta su tiempo (2027-01-02)
- [x] BR-61.3 La primera página de un PDF se ancla, y restaurar la posición al recargar no es un salto (2027-01-02)
- [x] BR-61.4 Desplegar y comprobarlo en producción con Chromium y reloj simulado (2027-01-02)
- [x] BR-61.6 Tras un salto, lo leído se guarda y cuenta al encadenar tres tramos (2027-01-02)

Registro:
- 2027-01-02 · En revisión · medido con reloj simulado y en Chromium; PR hecho, sin desplegar · claude (worker)
- 2027-01-02 · Hecha · PR 35 fusionado y desplegado en Pages (a0fbd47, v319); doble página, atrás, cambiar de app, salto, recarga, libro abandonado y primera página de PDF comprobados en producción; sin probar en iOS, Android ni tabletas reales; las pausas largas pasan a BR-64 · claude (worker)

Contexto:

El registro juzgaba el ritmo con la unidad nominal (localización de EPUB, página media del PDF). En pantallas anchas una vuelta de página pasa de 4 localizaciones y se tomaba por un salto. Lo descartado no se guardó, así que no se puede recuperar. No cambia qué significa la cifra: sigue siendo tiempo real entre vueltas de página a ritmo plausible. BR-61.5 sí la cambiaría. Lo guardado tras un salto vive solo en memoria: si iOS mata la pestaña se pierde (unas páginas). El resellado de la posición visto al medir es BR-63.

### BR-60 · Los botones de repaso anuncian lo que de verdad sale, y tres detalles de aspecto

- Estado: Hecha
- Hecha cuando: en producción, el número de «Estudiar todo», «Repasar hoy» y «Repasar» es el de la sesión que abre (y sin número si no toca nada); una tarjeta propia del capítulo que se está leyendo sale en «Estudiar todo»; editar una nota no enseña `[[aN]]` y guardar conserva la cita; `_así_` se ve en cursiva en el chat; y «Estudiar todo» se ve entero a 360 y 390 px.
- Esfuerzo: S

Tareas:
- [x] BR-60.1 Una sola cuenta para los botones de repaso, la de la cola de la sesión (2027-01-02)
- [x] BR-60.2 El editor de la libreta enseña la cita con su rótulo y la devuelve al guardar (2027-01-02)
- [x] BR-60.3 Cursiva con guion bajo y «Estudiar todo» con su relleno (2027-01-02)
- [x] BR-60.4 Las tarjetas que hace el lector no esperan a su capítulo (2027-01-02)
- [x] BR-60.5 Desplegar y comprobarlo en producción (2027-01-02)

Registro:
- 2027-01-02 · En revisión · vistos en la app publicada (v317); PR hecho, sin desplegar · claude (worker)
- 2027-01-02 · Hecha · PR 33 fusionado y desplegado en Pages (d80977e, v318); los cuatro fallos, vistos en v317 y corregidos con el mismo perfil · claude (worker)

Contexto:

«Estudiar todo» contaba las vencidas en bruto, pero abre la cola diaria, que no saca las tarjetas nuevas del capítulo que
aún estás leyendo (ni las que pasan del tope de nuevas). La tarjeta que guardas desde tu propia pregunta es justo de ese
capítulo. Por eso las tarjetas que hace el propio lector ya no esperan (`isOwnCard` en `chapter-gate.js`); las generadas en
bloque sí, y se dice. A mano, el mazo sale entero. El MCP (`next_cards`) nunca ha aplicado la regla de capítulos.

### BR-56 · Una sincronización que se corta se recupera sola

- Estado: Hecha
- Hecha cuando: en producción, con la primera sincronización cortada después de que el servidor guarde un libro y antes de que llegue la respuesta, la siguiente apertura acaba bien, no falta ninguna nota ni subrayado, el progreso es el último, y se puede conectar un agente; y una cuenta atascada por la v316 sale sola al abrir la versión nueva.
- Esfuerzo: S
- Antes: sin código (relacionadas: BR-17, BR-54)

Tareas:
- [x] BR-56.1 Reproducir con tests el corte en cada escritura, con los dos proveedores (2027-01-01)
- [x] BR-56.2 Leer y fusionar los libros que ya están en el servidor, haya manifest o no (2027-01-01)
- [x] BR-56.3 Que un libro que no entra no pare a los demás y el error se entienda (2027-01-01)
- [x] BR-56.4 Comprobar que una cuenta atascada por la v316 se recupera sola (2027-01-01)
- [x] BR-56.5 Desplegar Pages y comprobarlo en producción, con el servidor del sync simulado (2027-01-01)

Registro:
- 2027-01-01 · En revisión · salió al probar BR-54 en producción y Luis pidió arreglarlo; PR hecho, sin desplegar · claude (worker)
- 2027-01-01 · Hecha · en producción (caa44d9), con la app publicada y el servidor del sync simulado en el navegador (el código del Worker, sin tocar el real): perfiles atascados con la v316 durante tres aperturas, con uno y con dos equipos, salen solos en la primera apertura de la v317, con todas las notas, subrayados y progreso, y dejan conectar un agente; los cortes repetidos con la v317 acaban bien, también con Google Drive simulado · claude (worker)

Contexto:

El motor sube los libros y, lo último, el manifest. Si aún no había manifest, se saltaba la lectura de los libros: no
miraba que ya hubiera alguno. Cuando la app se cerraba (o se perdía la respuesta) justo al guardar un libro, ese libro se
intentaba crear en cada ciclo, el servidor contestaba que ya existía (412) y el manifest no llegaba a subirse nunca. Con
el sync ya en marcha no pasa: hay manifest y se lee todo lo que salga en el listado.

`wrong_key` al conectar un agente era lo mismo visto desde el Worker, que reconoce la clave por el manifest.

Con Google Drive no se atascaba, pero era peor en silencio: al no comprobar si el libro ya existía, el segundo equipo
pisaba lo que había subido el primero. Volvía solo si el primero sincronizaba otra vez.

**Fuera, a propósito:**
- Conectar un agente antes de que acabe el primer ciclo sigue dando `wrong_key`: BR-57.
- Google Drive no tiene escritura condicionada: entre mirar si existe y escribir queda un hueco corto, como siempre.
- Una ficha de libro dañada en el servidor sigue parando el ciclo entero: BR-58.

### BR-54 · Una limpieza del índice que se corta se acaba al abrir la app

- Estado: Hecha
- Hecha cuando: en producción, con un agente que lee el texto, borrar un libro y cerrar la app mientras quita los ficheros viejos del índice no deja nada del libro: al abrirla otra vez se van, el índice de los demás libros sigue entero y una apertura sin restos no hace más peticiones que antes.
- Esfuerzo: S
- Antes: sin código (relacionadas: BR-52, BR-53)

Tareas:
- [x] BR-54.1 Reproducir con un test el corte en cada punto de la limpieza (2027-01-01)
- [x] BR-54.2 Que el manifiesto apunte lo que jubila, y que al abrir se quite solo eso (2027-01-01)
- [x] BR-54.3 Desplegar Pages y comprobarlo en producción con una licencia de prueba (2027-01-01)

Registro:
- 2027-01-01 · En revisión · salió al probar BR-52 en producción y Luis pidió prepararlo; PR hecho, sin desplegar · claude (worker)
- 2027-01-01 · Hecha · en producción (b38b87a), cerrada la app tras 12 borrados del índice: al abrirla se van los 52 ficheros que quedaban y no queda texto, pasajes, índice ni palabras del libro; los otros dos se siguen encontrando y abrir sin restos no hace ningún borrado ni listado de más · claude (worker)

Contexto:

Al borrar un libro, la app escribe un índice nuevo, cambia el manifiesto y quita los ficheros viejos de uno en uno (en
producción, uno o dos minutos en total). Cerrada en ese último tramo, nadie sabía ya qué sobraba hasta rehacer otra vez
el índice. Sin ningún agente no pasa: BR-53 lo quita todo.

Se descartó barrer por antigüedad al abrir: podía quitar ficheros que otro equipo lleva un rato escribiendo y aún no
nombra el manifiesto, y dependía del reloj del equipo.

**Fuera, a propósito:**
- Los restos que dejara una versión anterior (v315 o menos) no están apuntados: se van, como hasta ahora, la próxima vez
  que se rehaga el índice.
- Si la app se cierra antes, mientras **escribe** el índice nuevo, esa copia a medias no la nombra nadie. No lleva el libro
  borrado, pero sí los demás: si luego se borra otro, sus palabras siguen ahí hasta que se rehaga el índice pasados
  10 minutos. Visto en producción (10 ficheros); las búsquedas no lo devuelven.
- Si la app se cierra a mitad de indexar un libro que nunca llegó al índice y luego se borra, sus ficheros esperan también
  a esa próxima vez. Visto en el código, no reproducido.

### BR-55 · Ver cuánto espacio del sync queda y qué libros ocupan más

- Estado: Hecha
- Hecha cuando: en producción, con una licencia de prueba, Ajustes → Datos enseña lo ocupado, lo libre y el total de libros y de notas con los topes que da el servidor, y desde «Los libros que más ocupan» se llega a un libro, se elimina y la barra baja.
- Esfuerzo: M
- Antes: sin código (relacionada: BR-4)

Tareas:
- [x] BR-55.1 Comprobar en el código qué deja de funcionar al llenarse cada tope (2027-01-01)
- [x] BR-55.2 Barras, avisos al 80 % y al llenarse, y lista de libros por tamaño (2027-01-01)
- [x] BR-55.3 Desplegar Pages y comprobarlo en producción: las pantallas con respuestas simuladas; los topes, con una licencia de prueba (2027-01-01)

Registro:
- 2027-01-01 · En revisión · lo pidió Luis; PR hecho, sin desplegar · claude (worker)
- 2027-01-01 · Hecha · en producción (5b3bacf). Con la app publicada y las respuestas del sync simuladas en el navegador: a medias, al 80 %, lleno, solo lectura, la lista, el menú de un libro y eliminarlo (la barra bajó de 300 a 294 MB). Con el servidor real y una licencia de prueba, solo leyendo: `/v1/status` da los topes de libros (768 MB) y de notas (256 MB). Sin probar: eliminar un libro de una cuenta real · claude (worker)

Contexto:

Con el tope de datos lleno, un dispositivo sigue recibiendo lo de los demás y no envía nada suyo. Borrar notas no hace
sitio: para quitarlas hay que escribir el fichero nuevo, que no cabe, y el viejo se queda como versión.

**Fuera, a propósito:**
- Quitar un libro del sync sin eliminarlo de la biblioteca: no existe esa acción. «Quitar descarga» solo libera el
  dispositivo.
- El código BR-54 lo lleva otra rama abierta a la vez.

### BR-53 · Sin agentes que lean el texto, en el servidor no queda ni texto ni índice

- Estado: Hecha
- Hecha cuando: en producción, al retirar el último agente con permiso de texto desaparecen del servidor el texto y el índice de todos los libros, ningún equipo vuelve a subirlos, los libros y las notas siguen igual, y al crear otro agente con ese permiso los textos vuelven.
- Esfuerzo: M
- Antes: sin código (relacionada: BR-52)

Tareas:
- [x] BR-53.1 Reproducir con un test los dos fallos: el texto se queda y el equipo que creó el agente sigue subiendo (2027-01-01)
- [x] BR-53.2 Que el Worker diga en cada listado si queda algún agente, y lo compruebe en la misma operación al borrar y al escribir texto (2027-01-01)
- [x] BR-53.3 Que la app quite el texto y el índice cuando no queda ninguno, y los vuelva a subir con uno nuevo (2027-01-01)
- [x] BR-53.4 Que el MCP local explique que hace falta un agente con permiso de texto (2027-01-01)
- [x] BR-53.5 Desplegar el Worker y después Pages, y comprobarlo en producción con una licencia de prueba (2027-01-01)

Registro:
- 2027-01-01 · En revisión · Luis pidió prepararlo tras ver BR-52; PR hecho, sin desplegar · claude (worker)
- 2027-01-01 · Hecha · en producción (aa4d0fd), comprobado: con otro agente no se borra nada, al retirar el último salen texto e índice y el resto queda idéntico, ningún equipo vuelve a subirlos, y con un agente nuevo vuelven · claude (worker)

Contexto:

El Worker no puede borrar por su cuenta: las rutas van cifradas y no sabe cuáles son texto. Borra la app, en el
primer sync tras quedarse sin agentes (retirados, caducados o de una cuenta que ya estaba así). Sin migración de D1.

**Fuera, a propósito:**
- Con todas las apps cerradas, el texto espera a que se abra una: el Worker no tiene la clave.
- Una app v311 o anterior que siga abierta no dice que sube texto y el Worker no lo distingue: lo quita después
  cualquier equipo al día.

### BR-52 · Al borrar un libro, su texto para agentes sale del servidor sin esperar

- Estado: Hecha
- Hecha cuando: en producción, borrar un libro mientras la app prepara textos para agentes deja el servidor sin su texto ni su índice al acabar esa preparación, y los demás libros conservan los suyos. Y lo mismo si lo borra un agente con todas las apps cerradas (el texto, en el momento; su sitio en el índice, al abrir una) o si ya no hay ningún agente con permiso de texto.
- Esfuerzo: S
- Antes: sin código (relacionada: IA10, en el histórico)

Tareas:
- [x] BR-52.1 Reproducir con un test el borrado durante la pasada (2026-12-31)
- [x] BR-52.2 Que un borrado interrumpa la pasada en marcha y pida otra (2026-12-31)
- [x] BR-52.3 Quitar también el texto con el espacio lleno y los trozos de una subida cortada (2026-12-31)
- [x] BR-52.4 Que guardar la portada no devuelva a la biblioteca un libro recién borrado (2026-12-31)
- [x] BR-52.5 Que el Worker quite el texto cuando borra un agente, sin esperar a que se abra una app (2026-12-31)
- [x] BR-52.6 Que la app limpie lo borrado aunque no haya agentes con permiso de texto (2026-12-31)
- [x] BR-52.7 Desplegar el Worker y Pages, y comprobar las dos partes en producción con una licencia de prueba nueva (2027-01-01)

Registro:
- 2026-12-31 · En revisión · un test del CI fallaba a veces y el fallo era de la app; arreglo y PR hechos · claude (worker)
- 2026-12-31 · En revisión · la primera parte ya está en producción; PR de la segunda (app cerrada y sin agentes) · claude (worker)
- 2027-01-01 · Hecha · en producción (31a34d8), comprobado: borrar con la cola en marcha, borrar un agente con la app cerrada, deshacer, y borrar sin agentes desde otro equipo · claude (worker)

Contexto:

La cola de `app/js/sync/book-text.js` leía la biblioteca una vez. Un borrado posterior no se veía hasta la pasada
siguiente, que arranca con el sync. El texto y el índice, cifrados, seguían mientras tanto en el servidor.

**Segunda parte.** Cuando borra un agente, el Worker tiene la clave durante la petición: quita el texto y el almacén de
pasajes, solo si el catálogo dice en ese momento que el libro está borrado. El índice de la biblioteca no lo rehace:
son 64 particiones cifradas y no caben en su CPU (ADR-059). Eso lo acaba la app al abrirse.

**Fuera, a propósito:**
- Los libros que siguen en la biblioteca al retirar el último permiso de texto: BR-53.

**Visto al probar en producción:** si la app se cierra al final de la limpieza, quedan palabras cifradas del libro
borrado en ficheros viejos del índice: BR-54.

## Códigos antiguos

«Histórico» quiere decir que está hecho. Donde hay código e histórico, el código lleva lo que queda.

| Antes | Ahora |
|---|---|
| E3.2 | Histórico (en IA1) |
| E3.3 | Histórico (en IA1) |
| E5.2 | Histórico (en IA2) |
| E7.1 | Histórico (en IA3) |
| E7.2 | Histórico (en IA4) |
| EV1 | Histórico |
| EV2 | Histórico |
| EV3 | Histórico |
| EV4 | Histórico |
| EV5 | Histórico · queda BR-47 |
| EV6 | BR-1 |
| IA1 | Histórico · queda BR-50 |
| IA2 | Histórico |
| IA3 | Histórico |
| IA4 | Histórico |
| IA5 | Histórico · queda BR-9 |
| IA6 | Histórico · queda BR-12 |
| IA7 | Histórico · queda BR-47 |
| IA8 | Histórico |
| IA9 | BR-10 |
| IA10 | Histórico · queda BR-9, BR-10 |
| IA11 | Histórico |
| IA12 | BR-11 |
| IA13 | BR-1 |
| IA14 | BR-49 |
| IA15 | Histórico |
| IA16 | Histórico |
| MON1 | Histórico · queda BR-7 |
| MON2 | BR-4 |
| MON4 | BR-5 |
| MON5 | BR-4 |
| MON6 | BR-8 |
| MON7 | BR-6 |
| OFF1 | Histórico |
| P1 | Histórico (nota de diseño de Producto) |
| P2 | Histórico (nota de diseño de Producto) |
| P3 | Histórico (nota de diseño de Producto) |
| P5 | Histórico |
| P6 | BR-14 |
| P7 | Histórico · queda BR-17 |
| P8 | BR-16 |
| P9 | BR-18 |
| P10 | Histórico |
| P11 | Histórico |
| P12 | Histórico |
| P13 | Histórico |
| P14 | Histórico · queda BR-47, BR-51 |
| P14 F7 | Histórico |
| P15 | Histórico · queda BR-26 |
| P16 | Histórico |
| P17 | BR-32 |
| P18 | Histórico · queda BR-33 |
| P19 | Histórico |
| P20 | Histórico |
| P21 | BR-37 |
| P22 | BR-38 |
| P23 | BR-19 |
| P24 (dossier) | Histórico · queda BR-19 |
| P24 (repaso) | Histórico · queda BR-33 |
| P25 | Histórico |
| P26 | BR-20 |
| P27 | BR-22 |
| P28 | Histórico |
| P29 | Histórico |
| P30 | Histórico · queda BR-48 |
| P31 | Histórico |
| P35 | BR-34 |
| P36 | BR-35 |
| P37 | BR-35 |
| P38 | Histórico · queda BR-14 |
| P39 | BR-15 |
| P40 | Histórico · queda BR-23, BR-24 |
| P41 | BR-36 |
| P42 | BR-27 |
| P43 | Histórico · queda BR-30 |
| P44 | Histórico |
| P45 | Histórico |
| P46 | Histórico · queda BR-29 |
| P47 | BR-20 |
| P48 | BR-20 |
| P49 | BR-13 |
| P50 | BR-30 |
| P51 | BR-31 |
| P52 | BR-31 |
| P53 | Histórico |
| P54 | BR-31 |
| P55 | Histórico · queda BR-28 |
| P56 | BR-21 |
| P57 | Histórico |
| P58 | Histórico · queda BR-48 |
| P59 | BR-10 |
| P60 | Histórico · queda BR-24 |
| P61 | Histórico |
| P62 | BR-25 |
| PDF1 | Histórico |
| PDF2 | Histórico |
| PDF3 | Histórico |
| PDF4 | Histórico |
| PDF5 | Histórico |
| PDF6 | Histórico |
| PDF7 | Histórico · queda BR-2 |
| PDF8 | BR-2 |
| ST2 | Histórico |
| T5 | Histórico (en IA1) |
| T11 | Histórico (en TEC1) |
| TEC1 | Histórico |
| TEC2 | Histórico |
| TEC3 | Histórico · queda BR-44 |
| TEC4 | BR-44 |
| TEC5 | Histórico |
| TEC6 | Histórico |
| TEC7 | Histórico |
| TEC8 | Histórico |
| TEC9 (atenuación) | Histórico · queda BR-47 |
| TEC9 (selección) | Histórico |
| TEC10 | BR-41 |
| TEC11 | BR-43 |
| TEC12 | Histórico · queda BR-46 |
| TEC13 | Histórico · queda BR-46 |
| TEC14 | Histórico |
| TEC15 | BR-45 |
| TEC16 | BR-45 |
| TEC17 | BR-45 |
| TEC18 | BR-45 |
| TEC19 | BR-39 |
| TEC20 | Histórico · queda BR-2 |
| TEC21 | Histórico · queda BR-42 |
| TEC22 | BR-40 |
