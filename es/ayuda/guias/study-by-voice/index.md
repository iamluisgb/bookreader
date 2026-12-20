---
updated: 2026-12-11
---

# Estudia por voz con un agente

Repasa tus mazos hablando, sin abrir la app: el agente te pregunta las tarjetas que tocan hoy, tú
respondes en alto con tus palabras, él juzga la respuesta, te explica lo que falló con el pasaje del
libro y apunta la nota. El repaso cuenta igual que uno hecho en la app: mueve el calendario de
repasos y sale en Análisis.

!!! note "Llega con Plus"
    Usa la conexión con agentes (MCP), que forma parte de **BookReader Plus** y todavía está en
    pruebas.

## Lo que necesitas

1. Un agente conectado a tu biblioteca: [Conecta un agente](connect-an-agent.md).
2. Con dos permisos además de leer:
    - **Escritura**, para apuntar los repasos (y crear una tarjeta si descubres un hueco).
    - **Texto**, para que el agente lea el pasaje del libro al explicar un fallo.
3. Un mazo con tarjetas: [Convierte lo leído en repaso](turn-reading-into-review.md).

Para hablar de verdad, un cliente con voz: ChatGPT (modo de voz con BookReader activo en la
conversación) o cualquier agente con entrada y salida de voz. Con texto también funciona.

## La guía «estudio-por-voz»

BookReader trae lista la forma de llevar la sesión, para que el agente no la improvise. Se llama
**`estudio-por-voz`** y el servidor MCP la ofrece de tres maneras:

| Forma | Quién la usa | Cómo |
| --- | --- | --- |
| **Skill** | Claude Code en la terminal (sesión interactiva) | Aparece en el menú `/` como `/bookreader:estudio-por-voz` |
| **Prompt MCP** | Clientes que enseñan prompts | `estudio-por-voz`, con un argumento opcional `libro` |
| **Recurso** | Cualquier cliente que lea recursos | `skill://bookreader/estudio-por-voz/SKILL.md` |

En Claude Code sale **dos veces** en el menú `/`: como skill (`/bookreader:estudio-por-voz`) y como
prompt (`estudio-por-voz (MCP)`). Son el mismo texto; usa cualquiera. Claude Code sin sesión
interactiva (`claude -p`) y los agentes hechos con el Agent SDK no cargan skills por MCP: allí,
pide el prompt.

ChatGPT y claude.ai no cargan la skill, pero el servidor les dice que existe. Basta con pedirlo:
«usa la guía de estudio por voz de BookReader».

## Qué hace el agente en una sesión

1. **Elige qué repasar.** Te pregunta libro, mazo o todo. Pide las que tocan hoy por tandas de
   diez, según tu zona horaria: primero las vencidas, después las nuevas. Cuando acaba una tanda,
   pide la siguiente sin volver a empezar.
2. **Pregunta.** Convierte cada tarjeta en una pregunta natural (nunca lee la sintaxis de las
   tarjetas de huecos) y espera, sin pistas salvo que las pidas.
3. **Juzga el fondo, no la redacción.** Si está bien, lo dice en una frase y añade el matiz que
   falte. Si falla, lee el pasaje del libro de esa tarjeta y te lo explica en dos o tres frases;
   después te pide que lo digas otra vez. La tarjeta vuelve al final.
4. **Apunta la nota** de tu primer intento: again, hard, good o easy, con lo que dijiste, su juicio
   (completa, a medias, falta la idea clave) y una frase de por qué.
5. **Cierra** con un resumen: cuántas hiciste, cuáles fallaste y qué concepto te cuesta. Si un fallo
   muestra algo que no está en el mazo, te propone una tarjeta nueva.

## Ejemplo de sesión

> **Tú:** Repasemos en voz alta las tarjetas de hoy de *Designing Data-Intensive Applications*.
>
> **Agente:** Te tocan 12: 7 vencidas y 5 nuevas. Primera: ¿qué garantiza la linealizabilidad?
>
> **Tú:** Que todas las réplicas ven las escrituras en el mismo orden.
>
> **Agente:** A medias. Eso es orden total; falta la recencia. El libro dice que, en cuanto una
> lectura devuelve un valor nuevo, todas las lecturas posteriores también lo devuelven, como si
> hubiera una sola copia. ¿Me lo dices con tus palabras?
>
> **Tú:** Que se comporta como una sola copia: una vez que alguien lee el valor nuevo, nadie vuelve a
> ver el viejo.
>
> **Agente:** Eso es. Te la vuelvo a preguntar al final. Siguiente…

## Dónde ver lo que repasaste

- En la app, los repasos por voz cuentan en **Análisis** como práctica, igual que los escritos. No
  entran en la calibración (cuánto aciertas cuando dices que lo sabes), porque ahí la nota la pone
  el agente.
- El agente puede consultar tu historial con `get_attempts`: cada intento por voz guarda lo que
  dijiste y el juicio.

## Para agentes: herramientas que usa la guía

| Paso | Herramienta | Argumentos clave |
| --- | --- | --- |
| La siguiente tanda | `next_cards` | `tzOffset` (minutos, como `Date#getTimezoneOffset`: −60 en invierno y −120 en verano en la España peninsular), `n` (10 por defecto), y opcionales `bookId` o `deckUid`; para seguir, `cursor` = el `nextCursor` anterior |
| Mazos con vencidas (si quieres proponer uno) | `list_decks` | `tzOffset` |
| Explicar un fallo | `get_passage` | `bookId`, `src` de la tarjeta (`a1402` o `[[a1402]]`), `words` (50–1500, por defecto 300) |
| Apuntar la nota | `review_cards` | `bookId` y `deckUid` de la tarjeta, `tzOffset`, `reviews: [{uid, rating, reviewId, latencyMs, mode: "spoken", answer, verdict, comment}]`; prueba antes con `dry_run: true` |
| Una tarjeta nueva | `add_cards` | con su `src` |

`rating` es again, hard, good o easy y es lo que mueve el calendario. `verdict` es good, partial o
wrong y queda en el historial. `reviewId` es un identificador único por repaso: repetir la llamada
no apunta el repaso dos veces. Apunta solo el primer intento de cada tarjeta. `next_cards` ya no
devuelve lo que puntuaste, y una tarjeta que saltaste no vuelve en esa pasada. Para estudiar no hace
falta `list_books`.

## Siguiente paso

- [Conecta un agente](connect-an-agent.md).
- [Convierte lo leído en repaso](turn-reading-into-review.md).
