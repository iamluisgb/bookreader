---
name: medir-semana
description: Use every Friday (and on day 28/56/90) to read Search Console, referrers, waitlist and MCP logs and write the 10-line weekly report.
---

# medir-semana

Lee las fuentes externas y de servidor y escribe un informe de **diez líneas exactas**. Las cifras
salen de un script. El agente solo escribe las dos últimas líneas.

## Fuentes (ninguna lee contenido ni telemetría de lectura)

| Métrica | Fuente | Acceso |
|---|---|---|
| URLs indexadas (nuevas y totales) | Search Console: URL Inspection API sobre las URLs de `docs/marketing/lotes/*/publicado.md` y las de utilidad | Propiedad de dominio `raiatech.com` |
| Impresiones, clics y posición de las URLs nuevas | Search Console: `searchanalytics.query`, últimos 7 días (el dato tiene 2-3 días de retraso) | Ídem |
| Referentes (HN, Reddit, X, chatgpt.com, claude.ai) | Cloudflare Web Analytics: GraphQL `rumPageloadEventsAdaptiveGroups` por `refererHost` | Token de la API de Cloudflare, solo lectura |
| Paso página → `/app/` | Umami: pageviews de `/app/` por referente interno | `UMAMI_USER`/`UMAMI_PASSWORD` en `~/workspace/.secrets` |
| Altas | Filas de `waitlist` (`usage()` del Worker de sync, `npm run sync:usage`) | `SYNC_USAGE_TOKEN` |
| Uso del MCP | Workers Logs: líneas `{"mcp":"call"}` del Worker de sync, contadas por día. Los tokens distintos, de D1 (`mcp_tokens.last_used_at`): el registro no dice qué token llamó | Panel o API de Workers Observability. **[supuesto]** La retención es corta (días), así que se lee cada viernes; si no, se pierde la semana. |
| Activación | Umami: eventos del embudo `brTrack` (primer mazo, vuelta a los 7 días) | Ídem Umami |

Las credenciales nunca se pegan en el chat ni en el informe.

## Pasos

1. `node scripts/medir-semana.mjs --desde <viernes anterior> --hasta <hoy>` escribe
   `docs/marketing/semanas/<fecha>.json` con todas las cifras y la semana anterior al lado.
   *El script no existe todavía (28-nov-2026). Hasta que exista, Luis exporta a mano el CSV de
   Rendimiento y el de Páginas de Search Console, y el agente los suma **con código**
   (`node -e` o `python`), nunca de cabeza.*
2. El agente escribe `docs/marketing/semanas/<fecha>.md` con exactamente estas 10 líneas:

```
1. Semana <S#> (<desde> → <hasta>) · variable: <qué se publicó esta semana o "nada">
2. Indexadas: <nuevas indexadas>/<nuevas publicadas> (<%>) · total sitio <n> (antes <n>)
3. Impresiones URLs nuevas: <n> (antes <n>) · posición media <x>
4. Clics URLs nuevas: <n> (antes <n>) · la URL con más clics: <ruta> (<n>)
5. Referentes no-Google: <host n, host n, host n> · IA: chatgpt.com <n>, claude.ai <n>
6. Página → /app/: <n> (antes <n>)
7. Altas (waitlist): +<n> (total <n>)
8. MCP: <n> llamadas en <n> tokens distintos · activación: primer mazo <n>, vuelta a 7 d <n>
9. Lectura: <una frase; qué fila de PLAN.md §7 se cumpliría hoy y por qué>
10. Próximo paso: <una acción del calendario o de la fila; "ninguno" si toca esperar>
```

## Reglas

- Si falta una fuente, la línea dice `sin dato (<motivo>)`. Ni cero ni estimación.
- Una cifra solo se compara con la semana anterior. Nada de porcentajes sobre bases de menos de 10.
- La línea 9 no puede proponer nada que esté en la lista del NO (`PLAN.md` §9).
- Los días 28, 56 y 90 la línea 9 cita la fila de la tabla y la línea 10 su acción, literal.
