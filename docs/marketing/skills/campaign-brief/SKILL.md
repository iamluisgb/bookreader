---
name: campaign-brief
description: Use when turning BookReader (or one feature) into a one-page campaign brief before writing any page or post.
---

# campaign-brief

Convierte un producto o una feature en un brief de **una página**. El brief es lo que se escribe
antes de cualquier página de utilidad, post o hilo. Sin brief no hay pieza.

## Entradas (léelas, no las resumas de memoria)

1. `DECISIONS.md`: el ADR vigente de precios (hoy ADR-061) y el de la feature, si existe.
2. `docs/EXPERIMENTO-DISTRIBUCION.md` y `docs/marketing/PLAN.md`: canal, variable congelada y la
   lista del NO.
3. La guía de ayuda de la feature (`help/guias/*`), si existe. Es la prueba de que funciona.
4. La SERP real de la consulta objetivo, buscada hoy. Anota la fecha.

Si alguna falta, para y dilo. No rellenes con generalidades.

## Salida: `docs/marketing/briefs/<slug>.md`, con exactamente estos campos

```
# Brief: <nombre>  ·  <fecha>
Producto en una frase: <qué hace, verbo + objeto; sin adjetivos>
Para quién: <quien lee para trabajar o estudiar; un caso concreto>
Problema que ya tiene: <con sus palabras; cita de un hilo o una SERP, con URL>
Prueba: <qué hace BookReader, verificable en una URL o una guía del repo>
Consulta objetivo: <la consulta exacta> · SERP de <fecha>: <3 primeros resultados>
Por qué podemos ganar esa SERP: <qué falta en los 10 primeros; si no falta nada, NO hay brief>
Canal: <solo el primario del PLAN, salvo decisión escrita>
CTA único: <una acción, una URL>
Métrica: <una cifra de Search Console, Cloudflare WA, waitlist o logs MCP. Nunca telemetría de lectura>
Umbral y fecha de lectura: <número [umbral] y día>
Lo que NO decimos: <precios (la landing no los muestra), "gratis epub", promesas sin fuente>
Supuestos: <lista, cada uno marcado [supuesto]>
```

## Checklist (si falla un punto, el brief no sale)

- [ ] Cabe en una página (≤ 350 palabras).
- [ ] Cada afirmación de mercado lleva URL y fecha, o pone «sin dato público».
- [ ] Hay **un** canal y **un** CTA.
- [ ] La métrica se puede leer sin telemetría de producto.
- [ ] No contradice la lista del NO de `PLAN.md` §9.
- [ ] Pasa el lint de voz: ninguna palabra de `docs/marketing/voz-prohibida.txt` («revolucionario»,
      «potente», «sin esfuerzo», «desbloquea», «el mejor»…). Créalo si no existe.
- [ ] Luis lo ha leído. El brief es texto libre, y el agente solo corrige parte de los fallos de
      marca (Marketing-Bench).
