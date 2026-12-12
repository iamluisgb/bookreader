# Experimento de distribución — BookReader

*Creado: 2026-11-28 · Estado: diseñado, sin ejecutar · Duración: 4 semanas (28-nov → 26-dic-2026)*

## 1. La pregunta

¿Cuál es el primer canal que produce **señal medible** de que BookReader llega a gente, con el coste en horas más bajo?

No es «cómo hacer marketing». Es: dado un producto terminado, 0 licencias vendidas y 48.700 obras
dentro, ¿dónde está la primera fuga?

## 2. Lo que está medido hoy (28-nov-2026)

| Hecho | Dato | Cómo se comprobó |
|---|---|---|
| Licencias vendidas | **0** — Polar en modo simulado, nunca se vendió Pro | `DECISIONS.md` ADR-061 |
| Catálogo | ~48.700 obras; el número exacto lo imprime cada build | build de `catalogo-libros.mjs` |
| Superficie indexable | **38 URLs** en `sitemap.xml`, 1 post de blog | `grep -c "<url>" sitemap.xml` |
| Analítica | Umami sin cookies + embudo `brTrack` (primer mazo, vuelta a 7 d) | `app/js/analytics.js` |
| Bots de IA | **Bloqueados por Cloudflare** (ClaudeBot, GPTBot, Google-Extended, CCBot…) | `curl …/robots.txt` |
| Plan de lanzamiento | **No existe**; `LAUNCH_PLAN.md` se cita y nunca se commiteó | git log + 6 ficheros que lo citan |
| Precio | Plus 8 €/mes; cuota de almacenamiento sin decidir (hoy 768 MiB + 256 MiB) | ADR-061 |

**El diagnóstico en una frase:** el activo (el catálogo) es invisible, el canal diferencial (MCP) está
cerrado por configuración, y no hay plan porque nunca se escribió.

## 3. Hipótesis y variable

**H1 — Indexación.** El catálogo no está expuesto como páginas por obra; si se publican N páginas de
títulos con demanda real, Google las indexa y empieza a haber impresiones en 4 semanas.

**H2 — Utilidad.** Las páginas de tarea («importar de Kindle», «EPUB sin DRM», «leer en el navegador»)
convierten mejor que cualquier landing porque el usuario llega con el fichero en la mano.

**H3 — Citación.** Abrir el sitio a los asistentes de IA (sin permitir entrenamiento) recupera el único
canal donde BookReader no tiene competencia: que un agente pueda consultar la biblioteca.

**Variable única del experimento:** la **superficie publicada** (páginas nuevas). Todo lo demás queda
congelado durante 4 semanas: no se toca el precio, no se cambia la landing, no se lanzan campañas.

Por qué una sola variable: con dos cambios simultáneos, ninguna cifra de las que salgan se puede
atribuir. Es el mismo motivo por el que el registro de publicaciones tiene una fila y no cinco.

## 4. Mediciones (todas externas o de servidor; ninguna lee contenido)

- **Primaria:** URLs indexadas e impresiones en Search Console para las páginas nuevas.
- **Secundaria:** clics por página y posición media de esas URLs.
- **Terciaria:** referentes en Cloudflare Web Analytics (separa HN de Reddit de X sin cookies).
- **Cuarta:** altas por email y llamadas al MCP (logs del Worker, sin contenido).
- **Nunca:** DAU, tiempo de lectura, retención en app. El cifrado es del navegador y no se toca.

## 5. Calendario

**Semana 1 (28-nov → 4-dic) — desbloquear la medida.**
Leer el baseline de Umami (90 días), dar de alta Search Console si no está, y decidir el `robots.txt`.
Sin esto, las tres semanas siguientes producen anécdotas.

**Semana 2 (5 → 11-dic) — cinco páginas de utilidad.**
Las cinco consultas con intención y con flujo resoluble en un clic. Coste: 6-10 h cada una.
Cada una probada de verdad en 3 dispositivos antes de publicar.

**Semanas 3-4 (12 → 26-dic) — lote de 200-500 páginas por obra.**
Solo títulos con demanda verificable por nombre, no las 48.700. Metadatos ya presentes en el índice;
si faltan sinopsis o materia, el lote baja a 100 antes que publicar páginas pobres.

## 6. Criterios de decisión (escritos antes de empezar)

- **Si al día 28 hay < 100 URLs nuevas indexadas:** el problema es la autoridad del dominio, no la
  superficie. El siguiente movimiento no es más contenido, es enlaces y comunidad.
- **Si hay indexación pero 0 clics:** el problema es la consulta (título/meta), no el producto.
- **Si hay clics pero 0 altas:** el problema es la landing o la propuesta de valor. Se mide la
  conversión de la página de utilidad contra la de la home.
- **Si hay altas pero 0 aperturas de la app:** el problema es el primer minuto del producto.

Cada uno de esos cuatro resultados tiene una acción distinta. Ninguno se arregla añadiendo agentes.

## 7. Lo que este experimento NO hace

- No crea un «departamento de marketing» con un bot por canal.
- No publica en Product Hunt ni en HN (son amplificadores de un día; mediana de 2 puntos en 639 Show HN
  comparables, y 34 altas con 0 pagos en el mejor caso documentado de PH).
- No persigue «epub gratis» en español: ese SERP es de piratas y hereda su problema legal.
- No compra publicidad.
- No promete ingresos: en este nicho los primeros pagos reales aparecen en el mes 4-6, en unidades.

## 8. Bloqueos abiertos

1. **Credenciales de Umami** (`UMAMI_USER`/`UMAMI_PASSWORD` en `~/workspace/.secrets`, 600). Sin ellas
   no hay baseline y el experimento arranca a ciegas.
2. **Search Console**: no hay TXT de verificación en `bookreader.raiatech.com`. Confirmar si el dominio
   está dado de alta o hay que verificarlo.
3. **Decisión del `robots.txt`**: el bloque gestionado por Cloudflare contradice el `Content-Signal` del
   mismo fichero. Abrir a citación (manteniendo `ai-train=no`) es una decisión de producto, no técnica.
4. **Decisión de la métrica**: llegar a gente (visitas + altas) o cobrar (licencias). No son el mismo
   experimento ni el mismo plazo.
