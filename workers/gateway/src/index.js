// MON1 F1 · bookreader-gateway — proxy OpenAI-compatible con tokens propios.
//
// bookreader ──Bearer br-…──▶ este Worker ──alias→modelo──▶ nan
// arete      ──Bearer br-…──▶
//
// F4: sirve a las DOS apps. Cada token nace con su `product` y solo puede usar los
// alias de ese producto, que es lo que hace que el consumo se pueda atribuir (y que
// una demo de arete no se gaste por la puerta de bookreader).
//
// - Valida el token contra D1 y decrementa su cuota de forma ATÓMICA por petición.
// - Expone ALIAS propios (bookreader-fast…), nunca nombres de modelos del proveedor:
//   cambiar de proveedor = cambiar una fila de ROUTING, nadie reconfigura (ver ADR-021).
// - Passthrough transparente del stream SSE (el body upstream se devuelve tal cual).
// - Privacidad: retención cero — jamás se loguean prompts ni respuestas.
// - Anti-abuso F1: cuota por token + allowlist de alias + tope de max_tokens server-side.
//   (rate-limit rpm y pool de keys → F2, si la medición lo pide.)
//
// Riesgo aceptado F1: todos los usuarios comparten la key de nan. Se aceptó porque nan
// rechazaba las peticiones concurrentes por key; medido el 2026-08-02, ya no lo hace
// (12/12 simultáneas correctas), así que el riesgo es menor de lo que decía esta nota.
// Los reintentos del cliente (IA3) siguen absorbiendo transitorios; el pool de keys (F2)
// solo si la telemetría muestra colisiones reales.

// Productos que sirve el gateway (F4). Cada uno tiene sus propios alias: el alias es
// la cara pública del contrato, y "bookreader-fast" en la app de entrenamiento sería
// una filtración de que ambas comparten tubería. `product` viaja en el token y se
// verifica en cada llamada, que es lo que hace fiable el desglose de consumo.
export const PRODUCTS = ['bookreader', 'arete'];
const DEFAULT_PRODUCT = 'bookreader';   // los clientes ya desplegados no lo mandan

// Tabla de routing: alias público → destino real + capacidades. Una fila por
// alias; `provider` está para el día que haya un segundo backend (OpenRouter…).
//
// `caps.vision` es una DECLARACIÓN DE PAPEL, no una medida: dice cuál es el alias que
// se ofrece para ver, no qué modelos son capaces. deepseek-v4-flash también describe
// imágenes (medido el 2026-09-16), y aun así `bookreader-fast` sigue declarando
// `vision: false`: el turno de visión tiene que ir a un sitio previsible, y el modelo
// verificado para leer figuras de libro es el otro.
export const ROUTING = {
  'bookreader-fast': {
    product: 'bookreader',
    provider: 'nan',
    model: 'deepseek-v4-flash',
    // thinkingOff: el modelo acepta `thinking: {type: 'disabled'}` (ver forwardThinking).
    caps: { tools: true, vision: false, thinkingOff: true },
  },
  // Visión del producto: deepseek-v4-flash tiene entrada de imagen verificada y la key
  // del gateway tiene acceso. Antes apuntaba a mimo-v2.5, que responde 401 con la key
  // (el modelo dejó de estar disponible para esta cuenta) y dejaba sin visión tanto la
  // explicación de figuras como la oclusión y la revisión de bocetos.
  'bookreader-vision': {
    product: 'bookreader',
    provider: 'nan',
    model: 'deepseek-v4-flash',
    caps: { tools: false, vision: true, thinkingOff: true },
  },
  // Llamadas auxiliares del cliente (query-expand, attenuation): modelo pequeño y
  // rápido (~0.8s vs ~3s del fast, que gasta tokens razonando donde no aporta).
  //
  // `free`: NO descuenta cuota. El usuario no pide estas llamadas ni las percibe, así
  // que cobrárselas hacía que el contador bajara de dos en dos por una sola pregunta
  // — con el cupo en porcentaje eso se lee directamente como un timo. El proveedor es
  // tarifa plana: lo que cuestan no es el problema. Siguen contando para los disyuntores
  // diarios, que son antiabuso y no presupuesto.
  //
  // qwen3.8-flash y no qwen3.6: el 3.6 se volvió un modelo de razonamiento que gasta el
  // presupuesto entero pensando y devuelve `content` VACÍO con finish_reason 'length'
  // (medido 2026-10-28 con el tope del carril: 0 caracteres de respuesta). Falla en
  // silencio, que es lo peor para una llamada que nadie ve. `thinkingOff` importa aquí
  // más que en ningún sitio: con `thinking: {type: 'disabled'}` el 3.8-flash responde
  // con 1 token de salida y sin traza, que es todo lo que este carril necesita.
  'bookreader-lite': {
    product: 'bookreader',
    provider: 'nan',
    model: 'qwen3.8-flash',
    caps: { tools: true, vision: false, thinkingOff: true },
    free: true,
  },
  // Dictado por proveedor (voz → texto). `kind: 'stt'` porque NO es un modelo de chat:
  // vive en otro endpoint y el cliente lo configura en otro campo (Ajustes → Modelo de
  // transcripción). Sin distinguirlo, "Descubrir" lo ofrecería como modelo de respuesta
  // y la primera pregunta moriría con un 404 del proveedor.
  //
  // Por qué existe: el motor del navegador (SpeechRecognition) se corta en cada pausa y
  // no admite `prompt`, que es justo lo que arregla el vocabulario técnico ("bajo rago"
  // → "bajo rango"). Ver `app/js/ai/llm.js:transcribe`.
  //
  // `modelEnv`: el id real del proveedor se puede cambiar desde `wrangler.jsonc` sin
  // desplegar código, que es lo mismo que ya hace `urlEnv` con la base URL.
  'bookreader-voice': {
    product: 'bookreader',
    provider: 'nan',
    kind: 'stt',
    // `whisper` a secas es el id que nan tiene habilitado para nuestra key: los
    // nombres largos (whisper-large-v3, whisper-1, gpt-4o-transcribe) devuelven
    // "This API key does not have access to the requested model" (medido 2026-09-15).
    model: 'whisper',
    modelEnv: 'NAN_STT_MODEL',
  },
  // arete (Quirón). El chat es streaming CON tools, igual que el de bookreader.
  'arete-fast': {
    product: 'arete',
    provider: 'nan',
    model: 'deepseek-v4-flash',
    // thinkingOff: el modelo acepta `thinking: {type: 'disabled'}` (ver forwardThinking).
    caps: { tools: true, vision: false, thinkingOff: true },
  },
  // Visión: qwen3.8-flash y no mimo-v2.5 porque es el que arete tiene verificado para
  // leer capturas de entrenos (ver su js/ai/llm.js) — y además acepta tools. Era
  // qwen3.6 hasta el 2026-10-28: el 3.8-flash se midió antes de cambiar (describe una
  // imagen de 16×16 y devuelve el color correcto, y emite tool_calls bien formados).
  'arete-vision': {
    product: 'arete',
    provider: 'nan',
    model: 'qwen3.8-flash',
    caps: { tools: true, vision: true },
  },
};

// El alias de VISIÓN del producto: el declarado para ver (`caps.vision`). Viaja al
// cliente en la emisión y en `/quota` por el mismo motivo que `sttModel` — sin él, la
// demo mandaba a Ajustes a configurar un modelo con visión que un token de demo no
// puede escribir (cualquier id que no sea alias nuestro es un 400).
export function visionFor(product) {
  return aliasesFor(product).find((id) => ROUTING[id].caps?.vision) || '';
}

// Alias visibles para un producto. Un token solo puede usar los suyos.
//
// `kind` separa dos catálogos que NO son intercambiables: los de chat van en el campo
// "modelo" del cliente y los de transcripción en el suyo. Por defecto 'chat' para que
// todo lo que ya preguntaba por los alias (modelos, /quota, mensajes de error) siga
// devolviendo exactamente lo mismo.
export function aliasesFor(product, kind = 'chat') {
  return Object.keys(ROUTING)
    .filter((id) => ROUTING[id].product === product && (ROUTING[id].kind || 'chat') === kind);
}

// `urlEnv` permite apuntar el proveedor a otro sitio sin tocar código: un mock en
// `wrangler dev` (así se verifican allowlist y devolución de cuota sin gastar
// llamadas reales) o un endpoint de staging. En producción no está definido.
const PROVIDERS = {
  nan: { baseUrl: 'https://api.nan.builders/v1', keyEnv: 'NAN_API_KEY', urlEnv: 'NAN_BASE_URL' },
};

const MAX_TOKENS_CAP = 8192; // mismo techo que usa el cliente; nadie lo sube desde fuera

// P43 · El cliente puede pedir que el modelo NO razone (la matriz de práctica: con razonamiento,
// deepseek-v4-flash gasta todo el cupo pensando y no llega a escribir el JSON). Solo se reenvía
// el apagado, y solo a rutas que lo admiten: encenderlo o darle presupuesto no es cosa del
// cliente, y apagarlo solo abarata la llamada.
export function forwardThinking(body, route) {
  return route?.caps?.thinkingOff && body?.thinking?.type === 'disabled'
    ? { thinking: { type: 'disabled' } } : {};
}

// Techos de ENTRADA. `MAX_TOKENS_CAP` solo acota la salida: sin esto, una llamada
// puede llevar megas de mensajes y sigue contando **1** contra la cuota y contra
// MAX_DAILY_CALLS — es decir, los disyuntores diarios no acotarían el gasto real.
// El cliente presupuesta 60K tokens de libro por turno (`context.js`
// DEFAULT_BUDGET_TOKENS) + historial + system: 90K deja margen holgado sin dejar
// hueco al abuso. Las imágenes van aparte porque una captura de página (1024px,
// JPEG q0.85) son ~350 KB de data URI y no son "texto" que estimar.
const LIMITS = {
  bodyChars: 1_048_576,  // 1 MB; el peor caso legítimo (visión: imagen + texto) ronda 500 KB
  inputTokens: 90_000,   // solo texto, misma estimación de ~4 chars/token que context.js
  images: 2,             // el cliente adjunta 1 página por turno
  // Audio del dictado. El techo de Whisper es 25 MB; el peor caso legítimo está muy por
  // debajo (una explicación de 10 minutos en opus ronda los 5 MB), así que 20 MB deja
  // margen de sobra sin regalar un canal de subida: una transcripción cuesta UNA llamada
  // de cuota dure lo que dure, así que el tamaño es el único freno real al abuso.
  audioBytes: 20 * 1024 * 1024,
};

// Parámetros que se reenvían al proveedor. Allowlist y no `...body` a propósito:
// campos como `n` o `best_of` multiplican el coste de una llamada que la cuota
// sigue contando como una. Lo que el cliente usa (llm.js): messages, stream,
// max_tokens, tools, tool_choice; el resto son estándar e inocuos en coste.
const PASSTHROUGH = [
  'messages', 'stream', 'max_tokens', 'tools', 'tool_choice',
  'temperature', 'top_p', 'stop', 'response_format', 'seed',
];

// F3 · Demo self-service (los topes viven en vars de wrangler.jsonc para ajustarlos
// sin tocar código): cuota por token, tokens emitidos/día e llamadas demo/día.
const num = (v, d) => Number.isFinite(Number(v)) ? Number(v) : d;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      if (url.pathname === '/v1/models' && request.method === 'GET') {
        return withCors(await handleModels(request, env), cors);
      }
      if (url.pathname === '/v1/chat/completions' && request.method === 'POST') {
        return withCors(await handleChat(request, env, ctx), cors);
      }
      if (url.pathname === '/v1/audio/transcriptions' && request.method === 'POST') {
        return withCors(await handleTranscription(request, env, ctx), cors);
      }
      if (url.pathname === '/demo-token' && request.method === 'POST') {
        return withCors(await handleDemoToken(request, env), cors);
      }
      if (url.pathname === '/quota' && request.method === 'GET') {
        return withCors(await handleQuota(request, env), cors);
      }
      const cat = /^\/catalog\/([a-z0-9-]+)$/.exec(url.pathname);
      if (cat && request.method === 'GET') {
        return withCors(await handleCatalog(request, env, ctx, cat[1]), cors);
      }
      return withCors(oaiError(404, 'not_found', 'Unknown endpoint.'), cors);
    } catch (e) {
      // Nunca filtrar detalles internos; el error real queda en observability.
      console.error('gateway:', e.message);
      return withCors(oaiError(500, 'internal', 'Gateway error.'), cors);
    }
  },
};

// ---- endpoints ---------------------------------------------------------------

// GET /v1/models — lista los ALIAS (así la UI de bookreader los descubre sola).
// Requiere token válido pero NO consume cuota.
async function handleModels(request, env) {
  const tok = await getToken(request, env);
  if (!tok.ok) return tok.response;
  // Solo los alias del producto del token: ofrecer los de la otra app sería ofrecer
  // modelos que van a devolver 403 en cuanto se elijan.
  const data = aliasesFor(tok.product).map((id) => ({ id, object: 'model', owned_by: tok.product }));
  return json(200, { object: 'list', data });
}

// GET /catalog/:provider — los modelos que ofrece un proveedor, para que el cliente BYOK los
// enseñe en un desplegable en vez de pedir que se escriban a mano.
//
// Existe porque nan responde a `GET /v1/models` SIN cabeceras CORS: el navegador no puede
// leer esa lista aunque el usuario tenga su clave. Aquí se pide con NUESTRA clave y se sirve
// con CORS. La clave del usuario no pasa por el gateway (regla BYOK): el catálogo es el mismo
// para todos. Lo que solo ve una cuenta premium (p. ej. `glm5.3`) no sale aquí; para eso el
// cliente conserva el campo de texto. Público y sin cuota: se cachea UNA HORA en el edge, así
// que el proveedor recibe como mucho una petición por hora y colo.
//
// `kind` sale del nombre: el cliente solo ofrece los `chat` en el selector de modelo.
export function modelKind(id) {
  const s = String(id).toLowerCase();
  if (/embed/.test(s)) return 'embedding';
  if (/rerank/.test(s)) return 'rerank';
  if (/whisper|stt|transcri/.test(s)) return 'stt';
  if (/kokoro|tts|speech/.test(s)) return 'tts';
  if (/flux|image|sdxl|diffusion/.test(s)) return 'image';
  return 'chat';
}

const CATALOG_TTL = 3600;

async function handleCatalog(request, env, ctx, providerId) {
  const provider = PROVIDERS[providerId];
  if (!provider) return oaiError(404, 'unknown_provider', 'Unknown provider.');
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(new URL(`/catalog/${providerId}`, request.url).toString(), { method: 'GET' });
  const hit = cache && await cache.match(key);
  if (hit) return hit;

  const baseUrl = env[provider.urlEnv] || provider.baseUrl;
  const upstream = await fetch(`${baseUrl}/models`, {
    headers: { 'Authorization': `Bearer ${env[provider.keyEnv]}` },
  });
  if (!upstream.ok) return oaiError(502, 'upstream_error', `The provider answered ${upstream.status}.`);
  const body = await upstream.json().catch(() => null);
  const list = Array.isArray(body?.data) ? body.data : [];
  const models = list
    .filter((m) => m && typeof m.id === 'string' && m.id.length <= 80)
    .map((m) => ({ id: m.id, kind: modelKind(m.id) }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const res = new Response(JSON.stringify({ provider: providerId, updatedAt: new Date().toISOString(), models }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CATALOG_TTL}` },
  });
  if (cache) ctx?.waitUntil?.(cache.put(key, res.clone()));
  return res;
}

// GET /quota — estado del token SIN gastar una llamada. Existe para el traspaso de la
// demo a otro dispositivo (F3.1): el que recibe el enlace tiene que saber, antes de
// preguntar nada, si el token vale y con cuánto cuenta. Sin este endpoint el cliente
// solo puede averiguarlo por `X-Quota-Remaining`, que llega con la primera respuesta —
// demasiado tarde para rechazar un enlace inválido y para pintar el medidor.
//
// Devuelve también los alias, que es la otra mitad de la configuración: un token suelto
// no basta para llamar (hace falta base URL y modelo), y ese fue siempre el motivo de
// no enseñarlo. `getToken` ya distingue token desconocido/revocado (401).
async function handleQuota(request, env) {
  const tok = await getToken(request, env);
  if (!tok.ok) return tok.response;
  const models = aliasesFor(tok.product);
  // `sttModel` viaja por el mismo motivo que `models`: la configuración que recibe el
  // dispositivo del enlace tiene que estar COMPLETA. Sin él, el dictado por proveedor
  // quedaba apagado en el móvil (o peor: heredaba el modelo del proveedor anterior).
  const res = json(200, {
    remaining: tok.remaining, quota: tok.quota, tier: tok.tier,
    product: tok.product, model: models[0], models,
    sttModel: aliasesFor(tok.product, 'stt')[0] || '',
    visionModel: visionFor(tok.product),
  });
  // Las mismas cabeceras que el chat: el cliente tiene UN solo camino para leer el cupo.
  const h = new Headers(res.headers);
  h.set('X-Quota-Remaining', String(tok.remaining));
  h.set('X-Quota-Total', String(tok.quota));
  return new Response(res.body, { status: res.status, headers: h });
}

// POST /v1/chat/completions — valida, decrementa, enruta y hace passthrough
// (streaming incluido: se devuelve el body upstream sin tocarlo).
async function handleChat(request, env, ctx) {
  const tok = await getToken(request, env);
  if (!tok.ok) return tok.response;

  // Se lee como texto para poder medir ANTES de parsear: un JSON.parse de 100 MB
  // ya es trabajo (y memoria) hecho a cuenta de quien abusa.
  const raw = await request.text();
  if (raw.length > LIMITS.bodyChars) {
    return oaiError(413, 'request_too_large',
      `Request body too large (max ${Math.round(LIMITS.bodyChars / 1024)} KB).`);
  }

  let body;
  try { body = JSON.parse(raw); } catch {
    return oaiError(400, 'invalid_request', 'Body must be JSON.');
  }

  const size = measureInput(body.messages);
  if (size.images > LIMITS.images) {
    return oaiError(400, 'too_many_images', `At most ${LIMITS.images} images per request.`);
  }
  if (size.tokens > LIMITS.inputTokens) {
    return oaiError(413, 'context_too_large',
      `Input context too large (~${size.tokens} tokens, max ${LIMITS.inputTokens}).`);
  }

  // El alias tiene que existir Y ser del producto del token. Sin lo segundo, el
  // desglose por producto sería decorativo: cualquier token podría gastar por la
  // puerta de la otra app y el consumo quedaría atribuido al alias, no a quien paga.
  // …y ser un alias de CHAT: el de dictado enruta a otro endpoint del proveedor, así
  // que mandarlo aquí sería un 404 suyo disfrazado de error nuestro.
  const route = ROUTING[body.model];
  if (!route || route.product !== tok.product || (route.kind || 'chat') !== 'chat') {
    return oaiError(400, 'model_not_found',
      `Unknown model "${body.model}". Available: ${aliasesFor(tok.product).join(', ')}.`);
  }

  const charge = await chargeCall(env, tok, route);
  if (charge.error) return charge.error;

  const provider = PROVIDERS[route.provider];
  const baseUrl = env[provider.urlEnv] || provider.baseUrl;
  const upstream = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env[provider.keyEnv]}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...pick(body, PASSTHROUGH),
      ...forwardThinking(body, route),
      model: route.model,
      max_tokens: Math.min(Number(body.max_tokens) || MAX_TOKENS_CAP, MAX_TOKENS_CAP),
    }),
  });

  const remaining = await refundIfUpstreamFailed(env, tok, route, upstream.status, charge.remaining);

  // El TOTAL viaja con cada respuesta para que el cliente pueda pintar el consumo en
  // porcentaje sin recordar nada: si tuviera que guardarse con cuánto empezó, limpiar
  // el navegador (o cambiar de dispositivo) dejaría la barra sin denominador.
  const headers = {
    'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
    'X-Quota-Remaining': String(remaining),
    'X-Quota-Total': String(tok.quota),
  };

  // MEDICIÓN (F1.2). Contadores agregados por día, jamás contenido: retención cero
  // intacta. La estimación de entrada se registra siempre; el `usage` real solo se
  // puede leer en las respuestas NO streaming (las de tools y visión) — el stream se
  // reenvía sin parsear, como manda ADR-021 §5. Con las dos series se calibra la
  // estimación y se extrapola al total.
  const stats = { calls: 1, est_input_tokens: size.tokens };

  if (body.stream === true || !upstream.ok) {
    // Passthrough intacto del stream (o del error): no se toca el body.
    ctx?.waitUntil(addStats(env, stats, null, tok.product));
    return new Response(upstream.body, { status: upstream.status, headers });
  }

  // No streaming: la respuesta es un JSON pequeño que hay que leer entero de todas
  // formas para reenviarlo, así que leer `usage` de paso no cuesta nada.
  const text = await upstream.text();
  const usage = extractUsage(text);
  if (usage) {
    stats.measured_calls = 1;
    // La estimación de ESTA llamada, aparte: es el término comparable con
    // real_input_tokens. Contra `est_input_tokens` (que incluye las de streaming,
    // sin `usage`) el cociente no mide el error de la estimación sino el mix de
    // tráfico.
    stats.est_input_measured = size.tokens;
    stats.real_input_tokens = usage.input;
    stats.real_output_tokens = usage.output;
  }
  ctx?.waitUntil(addStats(env, stats, null, tok.product));
  return new Response(text, { status: upstream.status, headers });
}

// POST /v1/audio/transcriptions — dictado por proveedor (voz → texto), formato OpenAI.
//
// El motor del navegador no necesita gateway; ESTE sí, y sin la ruta el cliente recibía
// el 404 genérico y lo traducía a "el proveedor no ofrece transcripción" — un mensaje
// que apuntaba al modelo cuando el que faltaba era el endpoint.
//
// No es passthrough del multipart tal cual: se reconstruye con una allowlist de campos,
// por el mismo motivo que `PASSTHROUGH` en el chat. Aquí además importa que `file` no
// pueda colarse por duplicado (varios ficheros = varias transcripciones cobradas como
// una). Retención cero intacta: el audio se reenvía y no se guarda ni se loguea.
async function handleTranscription(request, env, ctx) {
  const tok = await getToken(request, env);
  if (!tok.ok) return tok.response;

  // El tamaño, ANTES de leer el cuerpo: un multipart enorme no debe llegar a memoria
  // solo para acabar rechazado. `Content-Length` puede faltar (chunked), y entonces el
  // que decide es el tamaño del fichero ya parseado, unas líneas más abajo.
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > LIMITS.audioBytes) return audioTooLarge();

  let form;
  try { form = await request.formData(); } catch {
    return oaiError(400, 'invalid_request', 'Body must be multipart/form-data.');
  }

  const files = form.getAll('file');
  const file = files[0];
  if (files.length !== 1 || typeof file === 'string' || !file?.size) {
    return oaiError(400, 'invalid_request', 'Exactly one audio file is required (field "file").');
  }
  if (file.size > LIMITS.audioBytes) return audioTooLarge();

  const alias = String(form.get('model') || '');
  const route = ROUTING[alias];
  if (!route || route.product !== tok.product || route.kind !== 'stt') {
    return oaiError(400, 'model_not_found',
      `Unknown transcription model "${alias}". Available: ${aliasesFor(tok.product, 'stt').join(', ')}.`);
  }

  const charge = await chargeCall(env, tok, route);
  if (charge.error) return charge.error;

  const provider = PROVIDERS[route.provider];
  const baseUrl = env[provider.urlEnv] || provider.baseUrl;

  const out = new FormData();
  // El nombre del fichero viaja porque algunos proveedores deciden el formato por la
  // extensión (el cliente ya lo elige según el MIME en `extFor`).
  out.append('file', file, file.name || 'audio.webm');
  out.append('model', (route.modelEnv && env[route.modelEnv]) || route.model);
  // `prompt` es lo que justifica el dictado por proveedor: sesga el vocabulario con el
  // contexto del capítulo. El recorte es el mismo que aplica el cliente (224 tokens de
  // Whisper ≈ 900 caracteres); aquí se repite porque el cliente no es la única puerta.
  const prompt = form.get('prompt');
  if (typeof prompt === 'string' && prompt) out.append('prompt', prompt.slice(0, 900));
  const language = form.get('language');
  if (typeof language === 'string' && language) out.append('language', language.slice(0, 8));

  // Sin `Content-Type`: lo pone fetch con el boundary del multipart.
  const upstream = await fetch(`${baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${env[provider.keyEnv]}` },
    body: out,
  });

  const remaining = await refundIfUpstreamFailed(env, tok, route, upstream.status, charge.remaining);

  // Sin `est_input_tokens`: la entrada es audio, y estimarla en "tokens de texto a 4
  // chars" mezclaría peras con manzanas justo en la serie que calibra la estimación.
  ctx?.waitUntil(addStats(env, { calls: 1 }, null, tok.product));

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
      'X-Quota-Remaining': String(remaining),
      'X-Quota-Total': String(tok.quota),
    },
  });
}

function audioTooLarge() {
  return oaiError(413, 'audio_too_large',
    `Audio too large (max ${Math.round(LIMITS.audioBytes / 1024 / 1024)} MB).`);
}

// ---- cuota por llamada (compartido por chat y transcripción) --------------------

// DISYUNTOR global (F3) + decremento ATÓMICO. Devuelve `{ remaining }` o `{ error }`.
//
// El disyuntor diario protege el gasto máximo aunque el abuso sea distribuido (VPNs,
// muchas IPs). El decremento solo pasa si el token sigue activo y con cuota, y el
// RETURNING evita la carrera leer-luego-escribir entre peticiones simultáneas.
async function chargeCall(env, tok, route) {
  if (tok.tier === 'demo') {
    const st = await bumpStat(env, 'demo_calls', tok.product);
    if (st > num(env.MAX_DAILY_CALLS, 2000)) {
      return { error: oaiError(403, 'demo_paused',
        'The demo is taking a breather today (daily budget reached). Come back tomorrow, or add your own API key in Settings → Agent.') };
    }
  }

  // Los alias `free` no descuentan, pero SÍ exigen cuota viva: si no, el cupo agotado
  // dejaría media app funcionando y el usuario no entendería qué se ha roto.
  const dec = route.free
    ? (tok.remaining > 0 ? { remaining: tok.remaining } : null)
    : await env.DB
      .prepare('UPDATE tokens SET remaining = remaining - 1 WHERE token = ?1 AND active = 1 AND remaining > 0 RETURNING remaining')
      .bind(tok.token).first();
  if (!dec) {
    // El token existía (getToken lo validó) → la cuota se agotó entre medias o justo ahora.
    // 403 y no 429 a propósito: el cliente (IA3) reintenta los 429 con backoff y aquí
    // reintentar no ayuda; el 403 aflora el mensaje al usuario a la primera.
    return { error: oaiError(403, 'demo_exhausted',
      'Demo quota exhausted. Add your own API key in Settings → Agent (BYOK) to keep using the agent.') };
  }
  return { remaining: dec.remaining };
}

// El fallo del proveedor no lo paga el usuario: si el upstream se cae (o rechaza por
// concurrencia sobre la key compartida — riesgo aceptado en ADR-021 §6), se devuelve la
// llamada a la cuota. Perder llamadas de la demo sin recibir nada es la peor primera
// impresión posible justo donde queremos convertir.
async function refundIfUpstreamFailed(env, tok, route, status, remaining) {
  if (status < 500 || route.free) return remaining;
  const back = await env.DB
    .prepare('UPDATE tokens SET remaining = remaining + 1 WHERE token = ?1 RETURNING remaining')
    .bind(tok.token).first();
  return back ? back.remaining : remaining;
}

// POST /demo-token — emite un token demo self-service (F3). Guardas, en orden:
// (1) disyuntor de emisión diaria; (2) DEMO_PER_NETWORK demos por IP (hasheada) y día. El botón
// "Probar la demo" del cliente llama aquí y se autoconfigura con la respuesta.
async function handleDemoToken(request, env) {
  const product = await readProduct(request);
  if (!product) {
    return oaiError(400, 'unknown_product', `Unknown product. Available: ${PRODUCTS.join(', ')}.`);
  }

  const issued = await bumpStat(env, 'tokens_issued', product);
  if (issued > num(env.MAX_DAILY_TOKENS, 200)) {
    return oaiError(429, 'demo_sold_out',
      'No demo tokens left today. Come back tomorrow, or add your own API key (BYOK).');
  }

  const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
  const red = `${env.IP_HASH_SALT || ''}|${ipBucket(ip)}`;
  // La concesión es por (red, día, PRODUCTO): haber probado una app no puede dejarte
  // sin probar la otra. Y hay varias por red (DEMO_PER_NETWORK): una oficina, una clase o la
  // red de un móvil comparten IP. Cada hueco es una fila con su propio hash, sin tocar la tabla.
  let grant = null;
  const huecos = Math.max(1, num(env.DEMO_PER_NETWORK, 1));
  for (let i = 0; i < huecos && !grant; i++) {
    grant = await env.DB
      .prepare("INSERT INTO demo_grants (ip_hash, day, product) VALUES (?1, date('now'), ?2) ON CONFLICT DO NOTHING RETURNING ip_hash")
      .bind(await sha256Hex(i ? `${red}#${i}` : red), product).first();
  }
  if (!grant) {
    return oaiError(429, 'demo_already_granted',
      'This network has used its demos for today. Try again tomorrow, or add your own API key (BYOK).');
  }

  // Higiene: las concesiones viejas ya no sirven para nada (el límite es por día).
  // Se barren aquí y no en un cron para no añadir otra pieza que operar.
  await env.DB.prepare("DELETE FROM demo_grants WHERE day < date('now', '-30 day')").run();

  const token = 'br-demo-' + randomHex(12);
  const quota = num(env.DEMO_QUOTA, 30);
  // `quota` se congela con el token: es el denominador del porcentaje que enseña el
  // cliente, y subir DEMO_QUOTA mañana no puede hacer que a los tokens vivos les
  // crezca el total y su barra salte hacia atrás.
  await env.DB
    .prepare("INSERT INTO tokens (token, remaining, quota, tier, product, note) VALUES (?1, ?2, ?2, 'demo', ?3, 'self-service')")
    .bind(token, quota, product).run();
  // `model` es el alias de texto del producto: el cliente se autoconfigura con lo que
  // venga aquí y no tiene que saberse la tabla de alias.
  const models = aliasesFor(product);
  return json(200, {
    token, remaining: quota, quota, product, model: models[0], models,
    sttModel: aliasesFor(product, 'stt')[0] || '',
    visionModel: visionFor(product),
  });
}

// Producto pedido en /demo-token. Los clientes ya desplegados llaman SIN body, así
// que la ausencia significa bookreader; un valor desconocido, en cambio, es un error
// y no un silencioso "pues bookreader": emitiría el token equivocado.
async function readProduct(request) {
  const fromQuery = new URL(request.url).searchParams.get('product');
  let fromBody = null;
  try { fromBody = (await request.json())?.product ?? null; } catch { /* sin body o no JSON */ }
  const p = (fromBody ?? fromQuery ?? DEFAULT_PRODUCT);
  return PRODUCTS.includes(p) ? p : null;
}

// Columnas de daily_stats que se pueden incrementar. Los nombres se interpolan en
// el SQL (D1 no parametriza identificadores), así que la allowlist es lo que evita
// que un nombre inesperado acabe en la sentencia.
const STAT_COLS = [
  'tokens_issued', 'demo_calls', 'calls',
  'est_input_tokens', 'measured_calls', 'est_input_measured',
  'real_input_tokens', 'real_output_tokens',
];

// Incrementa (y crea si no existe) el contador diario indicado; devuelve el TOTAL del
// día (todos los productos): los disyuntores acotan el gasto que se paga, que es uno.
async function bumpStat(env, col, product) {
  const row = await addStats(env, { [col]: 1 }, col, product);
  return row ? row[col] : 0;
}

// Suma varios contadores del día en una sola sentencia atómica. `returning` pide
// de vuelta una columna (la usa el disyuntor para decidir en el acto). Con `product`
// además se anota el mismo delta en el desglose por producto (F4): dos escrituras
// pequeñas, pero la global sigue siendo la que decide y la que se lee en un solo sitio.
async function addStats(env, deltas, returning, product) {
  const cols = Object.keys(deltas).filter((c) => STAT_COLS.includes(c));
  if (!cols.length) return null;
  const vals = cols.map((c) => Number(deltas[c]) || 0);
  const params = cols.map((_, i) => `?${i + 1}`);
  const sets = cols.map((c, i) => `${c} = ${c} + ?${i + 1}`);
  const tail = returning && STAT_COLS.includes(returning) ? ` RETURNING ${returning}` : '';

  const global = env.DB
    .prepare(`INSERT INTO daily_stats (day, ${cols.join(', ')}) VALUES (date('now'), ${params.join(', ')})
              ON CONFLICT(day) DO UPDATE SET ${sets.join(', ')}${tail}`)
    .bind(...vals)
    .first();

  if (!PRODUCTS.includes(product)) return global;

  // El desglose nunca puede tumbar una llamada: si falla, se pierde una fila de
  // telemetría, no la respuesta del usuario.
  const byProduct = env.DB
    .prepare(`INSERT INTO product_stats (day, product, ${cols.join(', ')})
              VALUES (date('now'), ?${cols.length + 1}, ${params.join(', ')})
              ON CONFLICT(day, product) DO UPDATE SET ${sets.join(', ')}`)
    .bind(...vals, product)
    .run()
    .catch((e) => { console.error('gateway: product_stats:', e.message); });

  const [row] = await Promise.all([global, byProduct]);
  return row;
}

// Saca {input, output} del `usage` de una respuesta OpenAI-compatible. Solo mira
// esos dos números: el resto del cuerpo ni se guarda ni se registra.
export function extractUsage(text) {
  let u;
  try { u = JSON.parse(text)?.usage; } catch { return null; }
  if (!u) return null;
  const input = Number(u.prompt_tokens);
  const output = Number(u.completion_tokens);
  if (!Number.isFinite(input) && !Number.isFinite(output)) return null;
  return { input: input || 0, output: output || 0 };
}

// ---- límites de entrada (puros: testeados en test/limits.test.mjs) --------------

// Copia solo las claves permitidas (ver PASSTHROUGH).
export function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

// Estima el tamaño de entrada de `messages` (formato OpenAI). Devuelve tokens de
// TEXTO (~4 chars/token, igual que context.js) e imágenes contadas aparte: un data
// URI de imagen son cientos de KB que no tiene sentido medir como texto.
export function measureInput(messages) {
  let chars = 0, images = 0;
  for (const m of Array.isArray(messages) ? messages : []) {
    const c = m?.content;
    if (typeof c === 'string') { chars += c.length; continue; }
    for (const part of Array.isArray(c) ? c : []) {
      if (part?.type === 'image_url') images++;
      else if (typeof part?.text === 'string') chars += part.text.length;
    }
    // tool_calls: los argumentos son JSON y también ocupan contexto.
    for (const tc of Array.isArray(m?.tool_calls) ? m.tool_calls : []) {
      chars += (tc?.function?.arguments || '').length;
    }
  }
  return { tokens: Math.round(chars / 4), images };
}

// Agrupa la IP en su bloque de red antes de hashearla. Con la IP exacta, "1 demo
// por IP y día" no frena nada en IPv6: a un usuario doméstico le sobran direcciones
// dentro de su propia /64 para pedir tokens indefinidamente y vaciar la demo del
// día (MAX_DAILY_TOKENS) para todos. /64 en IPv6 y /24 en IPv4 (que además agrupa
// el CGNAT móvil). Coste: vecinos de la misma red comparten cupo — aceptable para
// una demo de 30 llamadas, y `MAX_DAILY_TOKENS` sigue siendo el techo global.
export function ipBucket(ip) {
  if (!ip.includes(':')) return ip.split('.').slice(0, 3).concat('0/24').join('.');
  // Expandir `::` para que 2001:db8::1 y 2001:db8:0:0:0:0:0:1 caigan en el mismo bucket.
  const [head, tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t]
    : ip.split(':');
  return groups.slice(0, 4).map((g) => (g || '0').replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

async function sha256Hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomHex(bytes) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---- auth / util ---------------------------------------------------------------

// Valida el Bearer br-… contra D1. Devuelve { ok, token } o { ok:false, response }.
async function getToken(request, env) {
  const m = (request.headers.get('Authorization') || '').match(/^Bearer\s+(br-[\w-]+)$/i);
  if (!m) return { ok: false, response: oaiError(401, 'invalid_token', 'Missing or malformed token (expected "Bearer br-…").') };
  const row = await env.DB.prepare('SELECT active, remaining, tier, product, quota FROM tokens WHERE token = ?1').bind(m[1]).first();
  if (!row || !row.active) return { ok: false, response: oaiError(401, 'invalid_token', 'Unknown or revoked token.') };
  return {
    ok: true, token: m[1], remaining: row.remaining, tier: row.tier, quota: row.quota,
    // Los tokens anteriores a F4 no tienen producto: son todos de bookreader.
    product: PRODUCTS.includes(row.product) ? row.product : DEFAULT_PRODUCT,
  };
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    // Sin exponerlas, el navegador las recibe pero NO deja que el JS las lea: el
    // medidor de cupo del cliente se quedaría siempre a ciegas.
    'Access-Control-Expose-Headers': 'X-Quota-Remaining, X-Quota-Total',
    'Vary': 'Origin',
  };
  // Origen no permitido = sin ACAO. Caer al primero de la lista (o a '*') servía
  // la respuesta a un origen ajeno; `share`/`auth` ya lo omiten en ese caso.
  if (allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function withCors(response, cors) {
  const h = new Headers(response.headers);
  for (const [k, v] of Object.entries(cors)) h.set(k, v);
  return new Response(response.body, { status: response.status, headers: h });
}

function json(status, obj) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}

// Errores con la forma OpenAI ({error:{message,code}}): los clientes compatibles
// (bookreader incluido) enseñan `message` al usuario.
function oaiError(status, code, message) {
  return json(status, { error: { message, code, type: 'gateway_error' } });
}
