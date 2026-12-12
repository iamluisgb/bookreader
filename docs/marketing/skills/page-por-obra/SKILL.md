---
name: page-por-obra
description: Use when generating a batch of per-work pages for BookReader from the catalog index.
---

# page-por-obra

Genera un **lote de 10** páginas de obra a partir del índice del catálogo, con la plantilla de
`docs/marketing/PLANTILLA-OBRA.md`. El código hace los datos y las comprobaciones. El agente escribe
dos campos y Luis los lee.

## Antes de empezar: comprueba la puerta

- Si ya hay un lote publicado, ¿tiene ≥ 80 % de URLs indexadas a 60 días o más (Search Console)?
  Si no, **para**: no se genera otro lote. Es la regla de `PLAN.md` §4.
- Entre el 5-dic y el 26-dic-2026 solo se permite el lote 0. El experimento tiene la variable
  congelada.

## Pasos

1. **Candidatos (código).** `node scripts/paginas-obra.mjs candidatos --lang en|es --n 30`.
   - Lee `assets/muestra/catalogo-completo.json`, `catalogo-es.json` y `catalogo.json` (`se`,
     `wiki`, `tecnicos`).
   - Demanda: «Downloads in the last 30 days» de la ficha pública de Gutenberg (una petición por
     obra, con pausa de 1,5 s y el UA del builder, como `catalogo-libros.mjs`). En Elejandría y
     Standard Ebooks: `demanda: null` («sin dato público»).
   - Descarta las obras que ya tienen página y las que no tienen el estado en España comprobado.
   - Ordena por demanda y escribe `docs/marketing/lotes/<n>/candidatos.json`.
   - *El script no existe todavía (28-nov-2026). Lo escribe un worker con esta especificación.*
2. **Selección (agente).** Elige 10 obras (5 EN y 5 ES si hay par). Para cada obra ES sin demanda
   medible, mira la SERP de `<título> <autor> leer` y anota los 3 primeros resultados. Si los 10
   primeros ya tienen una ficha con los mismos datos que tendríamos, descártala.
3. **Datos (código).** `node scripts/paginas-obra.mjs datos --lote <n>` rellena la ficha desde el
   índice y la fuente, y comprueba que `source_url` responde 200.
4. **Texto (agente).** Por obra: `sinopsis` (≤ 80 palabras, sin destripar el final, sin adjetivos de
   catálogo) y 3 `preguntas` sobre el primer capítulo. Las preguntas se sacan **abriendo la obra en
   BookReader** (MCP `read_chapter` o la app), no de memoria. Cada una cita el capítulo.
5. **Render y lint (código).** `node scripts/paginas-obra.mjs render --lote <n>` genera el HTML, el
   sitemap y el `hreflang`, y pasa el checklist de abajo. Si falla una página, sale el lote sin ella.
6. **Revisión (Luis, una vez por lote).** El agente abre **un PR** con el lote y `informe.md` (el
   checklist por página más todo el texto libre junto). Luis lee el texto libre entero (≈ 800
   palabras) y hace merge. El agente **no** publica ni despliega.

## Checklist ejecutable (lo comprueba `render`, no el agente)

- [ ] Están todos los campos obligatorios de la plantilla.
- [ ] `source_url` y la ficha original responden 200 hoy.
- [ ] `estado_es` está comprobado: firmantes y traductor muertos antes de 1946.
- [ ] Sinopsis ≤ 80 palabras. Meta ≤ 155 caracteres.
- [ ] Ninguna palabra de `docs/marketing/voz-prohibida.txt`, y ni «gratis» ni «descargar».
- [ ] La sinopsis no tiene 8 o más palabras seguidas iguales a la ficha de la fuente (anti-copia).
- [ ] Canonical propio, `hreflang` en pares que se apuntan entre sí, URL en `sitemap.xml`.
- [ ] Los enlaces internos apuntan a páginas que ya existen.
- [ ] Sin `aggregateRating` ni `offers` en el JSON-LD.
- [ ] El lote tiene ≤ 10 páginas.

## Después de publicar

Solicita la indexación de cada URL en Search Console y anota el lote y la fecha en
`docs/marketing/lotes/<n>/publicado.md`. `medir-semana` lo leerá.
