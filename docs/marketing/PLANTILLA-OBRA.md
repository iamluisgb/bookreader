# Plantilla de la página por obra

*28-nov-2026 · La usa la skill [`page-por-obra`](skills/page-por-obra/SKILL.md).*

Hay una regla que decide todo lo demás: **si un competidor puede pegar su nombre en la página y
usarla tal cual, no se publica.** La ficha de Gutenberg o de Elejandría ya existe y está mejor
posicionada (ver la SERP de *Niebla* en `PLAN.md` §6). La página solo entra en el índice si reúne
datos que nadie más pone juntos.

## Ruta

- EN: `/read/<autor-slug>/<obra-slug>/` · ES: `/es/leer/<autor-slug>/<obra-slug>/`
- Solo se crea el par de idioma si la obra existe en ese idioma en el catálogo. No se traduce una
  ficha para tener el par.

## Estructura (por orden)

1. **H1:** `<Título>, de <Autor>`. Ni «gratis» ni «descargar».
2. **Entrada (una línea):** «Léela en el navegador y conviértela en tarjetas de repaso. BookReader no
   guarda el libro: lo abre desde <fuente>.»
3. **Ficha de datos** (tabla, todo sale del índice o de la fuente):
   - autor y fechas (nacimiento del índice; muerte de la fuente);
   - traductor y año de su muerte, si es traducción;
   - **estado en España**: «dominio público en España» solo si todos los firmantes, traductor
     incluido, murieron antes de 1946 (es el filtro de `pg-espana.json`). Si no se puede comprobar,
     la página no se publica;
   - ediciones disponibles: fuente, formato, licencia y enlace a la ficha original;
   - extensión: palabras o páginas, solo si la fuente las da. Si no, el campo se omite.
4. **Sinopsis:** ≤ 80 palabras, escritas para esta página, sin destripar el final. Luis la lee.
5. **Por dónde empezar** (es el bloque propio): 3 preguntas de repaso reales, hechas con BookReader
   sobre el primer capítulo, con el capítulo citado. Muestran lo que el producto hace con esta obra en
   concreto.
6. **CTA único:** «Abrir en BookReader» → `/app/?sample=<id>` (es el parámetro que entiende la app). Sin precios: la landing tampoco los
   enseña.
7. **Enlaces internos:** 2 obras del mismo autor o de la misma clase LoC que ya estén publicadas, y la
   página de utilidad que corresponda.
8. **Pie de procedencia:** «Datos comprobados el <fecha> en <fuente>.»

## Campos obligatorios (sin ellos, no se publica)

`title`, `author`, `lang`, `source` + `source_url` (responde 200), `estado_es` comprobado, `sinopsis`
revisada por Luis, `preguntas` (3), `checked_at`, `canonical`, `hreflang` (si hay par),
`meta_description` (≤ 155 caracteres, sin «gratis»).

## Qué no poner

- «Gratis», «descargar», «PDF gratis», «epub gratis» ni variantes. Es la SERP pirata.
- El texto del libro, fragmentos largos o el EPUB alojado. BookReader no guarda ficheros.
- `AggregateRating` o estrellas de otras webs. Va contra las normas de Google para los fragmentos de
  reseña.
- Sinopsis copiada de la fuente o de la Wikipedia.
- «El mejor», «imprescindible», «obra maestra» ni ningún otro adjetivo de catálogo.
- Campos vacíos con «N/D». Si no hay dato, la fila no aparece.
- Precios, Plus o la lista de espera. Esta página es de lectura; Plus vive en la landing.
- Fechas inventadas de publicación original. Si la fuente no la da, no aparece.

## Datos estructurados

`schema.org/Book` con `name`, `author`, `inLanguage` e `isAccessibleForFree: true`. Sin `offers` ni
`aggregateRating`.
