---
updated: 2026-12-11
---

# Conecta un agente a tu biblioteca

BookReader puede dejar que un agente de IA consulte tus libros: subrayados, notas, estadísticas,
mazos y el texto de los libros. Funciona con cualquier cliente **MCP**: Claude Code, Hermes,
ChatGPT, claude.ai, Claude Desktop y otros. Tú decides qué puede hacer cada agente y lo revocas
cuando quieras.

!!! note "Llega con Plus"
    Esta conexión forma parte de **BookReader Plus** y todavía está en pruebas. Cuando esté abierta,
    el interruptor aparecerá en **Ajustes → Datos**, dentro de la sección del sync de BookReader.
    Mientras tanto solo la ven quienes tienen acceso a la versión de prueba del sync.

## Qué es MCP

MCP (Model Context Protocol) es un estándar para que un agente use herramientas de una app. En vez
de copiar y pegar pasajes, el agente pregunta a BookReader y recibe los resultados con su cita, sin
salir de la conversación.

## Datos de la conexión

| Dato | Valor |
| --- | --- |
| URL del servidor MCP | `https://bookreader-sync.luisgonzalezb93.workers.dev/mcp` |
| Transporte | HTTP («streamable HTTP») |
| Autenticación | Token en cabecera (`Authorization: Bearer br-mcp-…`) **u** OAuth 2.1 |
| Qué método usar | Token para clientes que lo admiten (Claude Code, Hermes); OAuth para los que solo admiten OAuth (ChatGPT, claude.ai) |

Los dos métodos llegan a las mismas herramientas. Lo que el agente puede hacer lo deciden los
**permisos**:

| Permiso | Qué deja hacer |
| --- | --- |
| Leer (siempre) | Libros, subrayados, notas, estadísticas y mazos |
| Escritura | Cambiar mazos y tarjetas, apuntar repasos y crear mapas mentales, infografías y resúmenes |
| Texto | Leer el texto de los libros (buscar, leer capítulos, citar pasajes) |
| Biblioteca | Organizar la biblioteca: estanterías, estado y títulos de los libros |
| Subir | Subir libros (EPUB y PDF) |
| Borrar | Borrar libros (no sus subrayados ni notas) |

## Con token: Claude Code, Hermes y otros clientes

### Crear el token

1. **Ajustes → Datos**.
2. En la sección del **sync de BookReader**, baja hasta **Agentes (MCP)**.
3. **Conectar un agente** y ponle un nombre: te servirá para reconocerlo en la lista y revocarlo.
4. Marca los permisos. Por defecto **solo puede leer**.
5. Copia el **token** (`br-mcp-…`) en el momento: no se vuelve a enseñar. La app te da también el
   comando listo para Claude Code. El token caduca a los 90 días.

Guarda el token como una contraseña: en una variable de entorno o en un fichero que solo puedas leer
tú, nunca en un repositorio ni en un chat.

### Claude Code

```bash
claude mcp add --transport http bookreader https://bookreader-sync.luisgonzalezb93.workers.dev/mcp \
  --header "Authorization: Bearer $BOOKREADER_MCP_TOKEN"
```

Comprueba con `claude mcp list` que `bookreader` sale conectado. En una sesión, pide «lista mis
libros de BookReader».

### Hermes

En `~/.hermes/config.yaml`, con el token en el `.env` de Hermes (`BOOKREADER_MCP_TOKEN=br-mcp-…`)
y no en el YAML:

```yaml
mcp_servers:
  bookreader:
    url: https://bookreader-sync.luisgonzalezb93.workers.dev/mcp
    headers:
      Authorization: Bearer ${BOOKREADER_MCP_TOKEN}
    enabled: true
```

Reinicia Hermes para que cargue el servidor.

### Otros clientes MCP

Cualquier cliente que permita una URL y una cabecera: la URL de arriba y
`Authorization: Bearer <token>`. Si el cliente solo admite OAuth, sigue la sección siguiente.

## Con OAuth: ChatGPT y claude.ai

ChatGPT y los conectores de claude.ai no aceptan un token pegado: piden **OAuth**. No hay que crear
nada en el servidor: el cliente se registra solo y tú das el permiso en BookReader.

### Antes de empezar

1. **El sync de BookReader activo en el navegador del ordenador donde vas a conectar.** El permiso se
   da en la app de BookReader de ese navegador. Desde la app móvil de ChatGPT no funciona: su
   navegador interno no tiene tu sync.
2. **Un token creado a mano con los permisos que quieras dar** (sección anterior). Es el **tope**: lo
   que conectes por OAuth nunca puede más que tus tokens creados a mano. Sin ninguno, OAuth solo
   puede leer. Para estudiar por voz hacen falta escritura y texto.

### ChatGPT (modo desarrollador)

Los nombres de los menús de ChatGPT cambian a menudo; estos son los de diciembre de 2026.

1. En chatgpt.com, **Ajustes → Apps** (o **Plugins**) → **Ajustes avanzados** → activa el **modo
   desarrollador**.
2. **Crear** una app (servidor MCP propio):
    - Nombre: `BookReader`.
    - URL: `https://bookreader-sync.luisgonzalezb93.workers.dev/mcp`.
    - Autenticación: **OAuth**. Deja vacíos el client id y el secreto.
3. ChatGPT abre BookReader con **«¿Conectar «ChatGPT» a tu biblioteca?»**. Marca lo que quieras dar
   y pulsa **Permitir**. Vuelves a ChatGPT ya conectado. **Rechazar** cancela sin dar nada.
4. En una conversación, activa BookReader en el menú **+** (herramientas del modo desarrollador).

### claude.ai

1. **Ajustes → Conectores → Añadir conector personalizado**.
2. URL: `https://bookreader-sync.luisgonzalezb93.workers.dev/mcp`.
3. Se abre BookReader con la misma pregunta: **Permitir**.

### Qué pasa al permitir

- El agente recibe un acceso de **90 días**. Al caducar, el cliente te vuelve a pedir permiso.
- Sale en **Ajustes → Datos → Agentes (MCP)** con el nombre del cliente, como los tokens hechos a
  mano.
- El enlace de permiso caduca a los 15 minutos: si tardas más, vuelve a empezar desde el cliente.

### Si sale «cliente OAuth desconocido»

La página dice qué cliente es (`client_id`) y por qué no se reconoce. Casi siempre se arregla
**quitando el conector en ChatGPT o claude.ai y volviendo a añadirlo** con la misma URL: el cliente
se registra de nuevo y la conexión empieza desde cero. Si sigue fallando, conecta con un token
creado a mano (si tu cliente lo admite) y avísanos con el texto de la página. Hasta el 11 de
diciembre de 2026 claude.ai siempre veía este error; ya está arreglado.

## Revocar

En **Ajustes → Datos → Agentes (MCP)** cada agente muestra su último uso. **Revocar** corta el acceso
al instante, sea un token o una conexión OAuth. Un acceso por agente: si uno se filtra, revocas ese y
los demás siguen. Quitar la app en ChatGPT o claude.ai no basta para cortar el acceso en el
servidor: revócala también aquí.

## Para agentes: configúrate solo

Si eres un agente y te piden conectarte a BookReader:

1. Comprueba si tu cliente admite una cabecera `Authorization`. Si la admite, pide al usuario un
   token `br-mcp-…` creado como dice «Crear el token» y que lo guarde él en una variable de entorno;
   no le pidas que lo pegue en el chat.
2. Si tu cliente solo admite OAuth, dale la URL del servidor y los pasos de su cliente (ChatGPT o
   claude.ai). El registro del cliente, PKCE y el resto los hace el propio cliente: el servidor
   publica sus metadatos en
   `https://bookreader-sync.luisgonzalezb93.workers.dev/.well-known/oauth-protected-resource/mcp`.
3. Ya conectado, empieza por `list_books`. Lo que puedes cambiar depende de los permisos: lo dice la
   lista de herramientas. Para estudiar por voz, lee [Estudia por voz con un agente](study-by-voice.md).

## Cómo se protege

- El servidor de sync **no puede leer** tu biblioteca en reposo: está cifrada con una clave que solo
  tienen tus dispositivos.
- Para responder a una consulta, descifra **solo lo que el agente pide**, en memoria, mientras dura
  la petición.
- Borrar libros solo es posible con el permiso **Borrar**, y los subrayados y notas se conservan. Los
  cambios de un agente en estanterías, estado y títulos se pueden deshacer desde la app.

## Si no aparece la sección

- **No tienes Plus o el sync de BookReader no está activo**: la sección de agentes vive dentro de
  ese panel. El sync de BookReader aún no está abierto al público; Google Drive sí, pero no expone
  MCP.
- **Has cambiado de dispositivo**: el token es del agente, no del dispositivo. Vuelve a crear uno
  si lo perdiste; no se puede recuperar.
- **ChatGPT dice que BookReader no está activo**: abre el permiso en el navegador donde tienes el
  sync de BookReader, no en el móvil.

## Siguiente paso

- [Estudia por voz con un agente](study-by-voice.md).
- [Cómo responde el agente](../explicacion/how-the-agent-works.md).
- [Qué pasa con tus datos](../explicacion/your-data.md).
