// Cifras de la semana para la skill medir-semana (docs/marketing/PLAN.md §5 y §7).
//
// Escribe docs/marketing/semanas/<fecha>.json con las líneas 2-8 del informe de diez líneas y los
// datos de los que salen, con la semana anterior al lado. Las líneas 1, 9 y 10 las escribe el agente.
// Regla: si una fuente falta, la línea dice `sin dato (<motivo>)`. Ni cero ni estimación.
//
//   node scripts/medir-semana.mjs [--desde AAAA-MM-DD] [--hasta AAAA-MM-DD] [--semanas DIR] [--marketing DIR] [--no-escribir]
//   node scripts/medir-semana.mjs --csv-gsc rendimiento.csv --csv-paginas paginas.csv   (Search Console a mano)
//
// Fuentes (ninguna lee contenido ni telemetría de lectura; todo es de solo lectura):
//   - Altas: filas de `waitlist` en D1 con `wrangler d1 execute bookreader-sync --remote` desde
//     workers/sync (necesita CLOUDFLARE_API_TOKEN en el entorno).
//   - MCP: Workers Observability (CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID), líneas
//     {"mcp":"call"} del Worker bookreader-sync. Los tokens distintos salen de D1 (`last_used_at` de
//     `mcp_tokens`): el registro no dice qué token llamó (workers/sync/src/registro.js). Si la consulta sale muestreada
//     (sampleInterval > 1) se repite por días y por tramos de 6 h; si aun así está muestreada, no se
//     da la cifra.
//   - Search Console: searchanalytics.query y URL Inspection con una cuenta de servicio cuya clave
//     JSON está en el fichero que diga GSC_CREDENTIALS (propiedad GSC_SITE, por defecto
//     sc-domain:raiatech.com). Sin API, --csv-gsc y --csv-paginas suman las exportaciones manuales.
//   - Referentes: Cloudflare Web Analytics (GraphQL rumPageloadEventsAdaptiveGroups) filtrado por
//     requestHost = bookreader.raiatech.com en los sitios RUM de la cuenta.
//   - Página → /app/ y activación: Umami (UMAMI_API_KEY para Umami Cloud, o UMAMI_USER/UMAMI_PASSWORD
//     con UMAMI_URL, por defecto https://cloud.umami.is).
// Nunca se imprime ni se escribe un secreto: los motivos de error llevan el estado HTTP y el mensaje
// de la API, no la petición.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { createSign } from 'node:crypto';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HOST = 'bookreader.raiatech.com';
const SITE = `https://${HOST}`;
const UMAMI_WEBSITE = '08c1619b-4bb8-471b-9dc9-9b6cda88e8ae';
const DIA = 86400000;
const RETENCION_LOGS_DIAS = 7;
const IA = ['chatgpt.com', 'claude.ai'];
const GOOGLE = /(^|\.)google\.[a-z.]+$/;

// ── utilidades puras (exportadas para los tests) ─────────────────────────────────────────────
export const sinDato = (motivo) => ({ ok: false, motivo });
const fmt = (n) =>
  n === null || n === undefined ? '?' : Number.isInteger(n) ? String(n) : n.toFixed(1);

// CSV con comillas (las exportaciones de Search Console las usan cuando hay comas en la URL).
export function parseCsv(texto) {
  const filas = [];
  let fila = [];
  let campo = '';
  let comillas = false;
  const t = String(texto).replace(/^\ufeff/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',') {
      fila.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(campo);
      if (fila.some((x) => x !== '')) filas.push(fila);
      fila = [];
      campo = '';
    } else campo += c;
  }
  fila.push(campo);
  if (fila.some((x) => x !== '')) filas.push(fila);
  return filas;
}

// Números de la exportación: «1.234» o «1,234» (miles), «3,5» o «3.5» (decimal), «12 %».
export function numero(s) {
  let x = String(s ?? '').replace(/[%\s\u00a0]/g, '');
  if (!x) return null;
  if (/^\d{1,3}([.,]\d{3})+$/.test(x)) x = x.replace(/[.,]/g, '');
  else x = x.replace(',', '.');
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}

const col = (cab, re) => cab.findIndex((h) => re.test(h.trim()));

// Rendimiento → pestaña «Páginas» exportada a CSV: página, clics, impresiones, CTR, posición.
export function leerCsvRendimiento(texto) {
  const [cab, ...filas] = parseCsv(texto);
  if (!cab) throw new Error('CSV de rendimiento vacío');
  const iP = col(cab, /p[aá]gina|page|url/i);
  const iC = col(cab, /^cli(c|ck)/i);
  const iI = col(cab, /^impres/i);
  const iPos = col(cab, /posici|position/i);
  if (iP < 0 || iC < 0 || iI < 0)
    throw new Error(
      `CSV de rendimiento sin columnas de página, clics e impresiones (cabecera: ${cab.join(', ')})`,
    );
  return filas.map((f) => ({
    url: f[iP],
    clics: numero(f[iC]) ?? 0,
    impresiones: numero(f[iI]) ?? 0,
    posicion: iPos >= 0 ? numero(f[iPos]) : null,
  }));
}

// Indexación → Páginas → «Ver datos sobre las páginas indexadas» exportado a CSV: una URL por fila.
export function leerCsvPaginas(texto) {
  const [cab, ...filas] = parseCsv(texto);
  if (!cab) throw new Error('CSV de páginas vacío');
  let i = col(cab, /^url$|p[aá]gina|page/i);
  if (i < 0) i = 0;
  return filas.map((f) => f[i]).filter((u) => /^https?:\/\//.test(u || ''));
}

const sinBarra = (u) =>
  String(u || '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
export const mismaUrl = (a, b) => sinBarra(a) === sinBarra(b);

// Agrega filas de rendimiento para un conjunto de URLs: clics, impresiones, posición media
// ponderada por impresiones y la URL con más clics.
export function agregarRendimiento(filas, urls) {
  const sel = filas.filter((f) => urls.some((u) => mismaUrl(u, f.url)));
  const clics = sel.reduce((s, f) => s + f.clics, 0);
  const impresiones = sel.reduce((s, f) => s + f.impresiones, 0);
  const conPos = sel.filter((f) => f.posicion !== null && f.impresiones > 0);
  const pesos = conPos.reduce((s, f) => s + f.impresiones, 0);
  const posicion = pesos
    ? conPos.reduce((s, f) => s + f.posicion * f.impresiones, 0) / pesos
    : null;
  const top = [...sel].sort((a, b) => b.clics - a.clics)[0];
  return {
    clics,
    impresiones,
    posicion,
    top: top && top.clics > 0 ? { ruta: top.url.replace(SITE, '') || '/', clics: top.clics } : null,
  };
}

// URLs nuevas = las anotadas al publicar cada lote (docs/marketing/lotes/*/publicado.md) y las de
// las páginas de utilidad (docs/marketing/utilidad.txt), en URL completa o en ruta.
export function extraerUrls(texto) {
  const out = new Set();
  for (const m of String(texto).matchAll(/https:\/\/bookreader\.raiatech\.com(\/[^\s)<>"'`]*)/g))
    out.add(SITE + m[1]);
  for (const m of String(texto).matchAll(/(?:^|[\s(`])(\/(?:read|es\/leer)\/[^\s)<>"'`]+)/gm))
    out.add(SITE + m[1]);
  return [...out];
}

export function urlsNuevas(marketing) {
  const urls = new Set();
  const lotes = join(marketing, 'lotes');
  if (existsSync(lotes))
    for (const d of readdirSync(lotes)) {
      const f = join(lotes, d, 'publicado.md');
      if (existsSync(f)) extraerUrls(readFileSync(f, 'utf8')).forEach((u) => urls.add(u));
    }
  const util = join(marketing, 'utilidad.txt');
  if (existsSync(util)) extraerUrls(readFileSync(util, 'utf8')).forEach((u) => urls.add(u));
  return [...urls];
}

export function urlsSitemap(xml) {
  return [...String(xml).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
}

const pct = (a, b) => (b >= 10 ? ` (${Math.round((100 * a) / b)} %)` : '');
const antes = (prev, k) =>
  prev && prev[k] !== undefined && prev[k] !== null ? ` (antes ${fmt(prev[k])})` : '';

// Las líneas 2-8 del formato de la skill. `d` son los datos de esta semana; `prev`, los de la
// anterior (o null). Cada línea con su fuente caída dice «sin dato (motivo)».
export function lineas(d, prev = null) {
  const L = {};
  const s = d.fuentes;
  // 2 · Indexadas
  if (!s.indexacion.ok) L[2] = `2. Indexadas: sin dato (${s.indexacion.motivo})`;
  else {
    const nuevas = d.publicadas_nuevas
      ? `${d.indexadas_nuevas}/${d.publicadas_nuevas}${pct(d.indexadas_nuevas, d.publicadas_nuevas)}`
      : 'sin URLs nuevas publicadas';
    const total =
      d.indexadas_total === null
        ? `sin dato (${s.indexacion.motivo_total || 'no medido'})`
        : `${d.indexadas_total}${antes(prev, 'indexadas_total')}`;
    L[2] = `2. Indexadas: ${nuevas} · total sitio ${total}`;
  }
  // 3 y 4 · Rendimiento de las URLs nuevas
  if (!s.rendimiento.ok) {
    L[3] = `3. Impresiones URLs nuevas: sin dato (${s.rendimiento.motivo})`;
    L[4] = `4. Clics URLs nuevas: sin dato (${s.rendimiento.motivo})`;
  } else if (!d.publicadas_nuevas) {
    L[3] = '3. Impresiones URLs nuevas: sin URLs nuevas publicadas';
    L[4] = '4. Clics URLs nuevas: sin URLs nuevas publicadas';
  } else {
    L[3] = `3. Impresiones URLs nuevas: ${d.impresiones_nuevas}${antes(prev, 'impresiones_nuevas')} · posición media ${d.posicion_media === null ? 'sin impresiones' : d.posicion_media.toFixed(1)}`;
    L[4] = `4. Clics URLs nuevas: ${d.clics_nuevas}${antes(prev, 'clics_nuevas')} · la URL con más clics: ${d.top_url ? `${d.top_url.ruta} (${d.top_url.clics})` : 'ninguna'}`;
  }
  // 5 · Referentes
  if (!s.referentes.ok) L[5] = `5. Referentes no-Google: sin dato (${s.referentes.motivo})`;
  else {
    const hosts = Object.entries(d.referentes)
      .filter(([h]) => h && h !== '(directo)' && h !== HOST && !GOOGLE.test(h) && !IA.includes(h))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([h, n]) => `${h} ${n}`);
    L[5] = `5. Referentes no-Google: ${hosts.length ? hosts.join(', ') : 'ninguno'} · IA: ${IA.map((h) => `${h} ${d.referentes[h] || 0}`).join(', ')}`;
  }
  // 6 · Página → /app/
  L[6] = s.umami.ok
    ? `6. Página → /app/: ${d.app_visitas}${antes(prev, 'app_visitas')}`
    : `6. Página → /app/: sin dato (${s.umami.motivo})`;
  // 7 · Altas
  L[7] = s.waitlist.ok
    ? `7. Altas (waitlist): +${d.altas_semana} (total ${d.altas_total})`
    : `7. Altas (waitlist): sin dato (${s.waitlist.motivo})`;
  // 8 · MCP y activación
  const mcp = s.mcp.ok
    ? `${d.mcp_llamadas} llamadas en ${fmt(d.mcp_tokens)} tokens distintos`
    : `sin dato (${s.mcp.motivo})`;
  const act = s.umami.ok
    ? `primer mazo ${d.primer_mazo ?? `sin dato (${s.umami.motivo_activacion || 'sin evento'})`}, vuelta a 7 d ${d.vuelta_7d ?? `sin dato (${s.umami.motivo_vuelta || 'sin evento'})`}`
    : `sin dato (${s.umami.motivo})`;
  L[8] = `8. MCP: ${mcp} · activación: ${act}`;
  return L;
}

// Observability: suma por token y dice si algún grupo salió muestreado.
export function resumirObservability(result) {
  const aggs = (result?.calculations || []).flatMap((c) => c.aggregates || []);
  const porGrupo = {};
  let muestreo = 1;
  for (const a of aggs) {
    const k = a.groupKey ?? a.groups?.map((g) => g.value).join('|') ?? '?';
    porGrupo[k] = (porGrupo[k] || 0) + Number(a.count ?? a.value ?? 0);
    muestreo = Math.max(muestreo, Number(a.sampleInterval || 1));
  }
  return { porGrupo, muestreo };
}

// ── red ───────────────────────────────────────────────────────────────────────────────────────
async function pedirJson(url, opciones = {}) {
  let res;
  try {
    res = await fetch(url, { ...opciones, signal: AbortSignal.timeout(60000) });
  } catch (e) {
    throw new Error(`sin conexión con ${new URL(url).host} (${e.cause?.code || e.name})`, {
      cause: e,
    });
  }
  const texto = await res.text();
  let j = null;
  try {
    j = JSON.parse(texto);
  } catch {
    /* no es JSON */
  }
  if (!res.ok) {
    const msg = j?.errors?.[0]?.message || j?.error?.message || j?.error || res.statusText;
    throw new Error(
      `${new URL(url).host} HTTP ${res.status}${msg ? `: ${String(msg).slice(0, 160)}` : ''}`,
    );
  }
  return j;
}

const cf = () => {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const cuenta = process.env.CLOUDFLARE_ACCOUNT_ID;
  return token && cuenta ? { token, cuenta } : null;
};

// ── altas: D1 por wrangler ────────────────────────────────────────────────────────────────────
function wrangler(args, cwd) {
  const local = join(REPO, 'node_modules/.bin/wrangler');
  const [cmd, pre] = existsSync(local) ? [local, []] : ['npx', ['--yes', 'wrangler@4']];
  return new Promise((ok, ko) =>
    execFile(
      cmd,
      [...pre, ...args],
      { cwd, maxBuffer: 1 << 24, timeout: 120000 },
      (err, stdout, stderr) => {
        if (err) {
          const ultima = String(stderr || err.message)
            .split('\n')
            .map((l) => l.trim())
            .filter((l) => l && !/token|bearer/i.test(l))
            .slice(-1)[0];
          return ko(new Error(`wrangler: ${ultima || 'falló'}`));
        }
        ok(stdout);
      },
    ),
  );
}

// Una fila de la D1 del sync. Los límites de las consultas son números calculados aquí, no entrada
// del usuario: van en la SQL tal cual.
async function filaD1(sql) {
  const out = await wrangler(
    ['d1', 'execute', 'bookreader-sync', '--remote', '--json', '--command', sql],
    join(REPO, 'workers/sync'),
  );
  return JSON.parse(out.slice(out.indexOf('[')))[0]?.results?.[0];
}

async function medirWaitlist({ desdeMs, hastaMs }) {
  if (!process.env.CLOUDFLARE_API_TOKEN) return sinDato('falta CLOUDFLARE_API_TOKEN para wrangler');
  const sql = `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN created_at >= ${desdeMs} AND created_at < ${hastaMs} THEN 1 ELSE 0 END), 0) AS semana FROM waitlist`;
  try {
    const r = await filaD1(sql);
    if (!r) return sinDato('D1 no devolvió filas');
    return { ok: true, total: Number(r.total), semana: Number(r.semana) };
  } catch (e) {
    return sinDato(e.message);
  }
}

// ── MCP: Workers Observability ────────────────────────────────────────────────────────────────
async function consultaMcp(c, from, to) {
  const body = {
    queryId: 'medir-semana-mcp',
    timeframe: { from, to },
    view: 'calculations',
    limit: 1000,
    parameters: {
      datasets: ['cloudflare-workers'],
      filters: [
        { key: '$metadata.service', operation: 'eq', value: 'bookreader-sync', type: 'string' },
        { key: 'mcp', operation: 'eq', value: 'call', type: 'string' },
      ],
      calculations: [{ operator: 'count' }],
    },
  };
  const j = await pedirJson(
    `https://api.cloudflare.com/client/v4/accounts/${c.cuenta}/workers/observability/telemetry/query`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  return resumirObservability(j.result);
}

async function medirMcp({ desdeMs, hastaMs }, avisos) {
  const c = cf();
  if (!c) return sinDato('faltan CLOUDFLARE_API_TOKEN o CLOUDFLARE_ACCOUNT_ID');
  const limite = Date.now() - RETENCION_LOGS_DIAS * DIA;
  let desde = desdeMs;
  if (desde < limite) {
    desde = limite;
    avisos.push(
      `MCP: Workers Logs guarda ${RETENCION_LOGS_DIAS} días; la cuenta empieza el ${new Date(limite).toISOString().slice(0, 16).replace('T', ' ')} UTC, no el ${new Date(desdeMs).toISOString().slice(0, 10)}`,
    );
  }
  const hasta = Math.min(hastaMs, Date.now());
  try {
    let r = await consultaMcp(c, desde, hasta);
    if (r.muestreo > 1) {
      avisos.push(
        `MCP: la consulta de la semana entera salió muestreada (sampleInterval ${r.muestreo}); se repite por tramos`,
      );
      for (const paso of [DIA, DIA / 4]) {
        const total = { porGrupo: {}, muestreo: 1 };
        for (let t = desde; t < hasta; t += paso) {
          const p = await consultaMcp(c, t, Math.min(t + paso, hasta));
          for (const [k, v] of Object.entries(p.porGrupo))
            total.porGrupo[k] = (total.porGrupo[k] || 0) + v;
          total.muestreo = Math.max(total.muestreo, p.muestreo);
        }
        r = total;
        if (r.muestreo === 1) break;
      }
      if (r.muestreo > 1) {
        avisos.push(
          `MCP: sigue muestreada (sampleInterval ${r.muestreo}) incluso por tramos de 6 h`,
        );
        return sinDato(`Workers Observability muestrea 1:${r.muestreo} incluso por tramos de 6 h`);
      }
    }
    // Tokens usados desde el principio del tramo. Aproximado: uno revocado ya no está en la tabla, y
    // si el informe se hace tarde entra también quien llamó después de `hasta`.
    let tokens = null;
    try {
      const f = await filaD1(
        `SELECT COUNT(*) AS n FROM mcp_tokens WHERE last_used_at >= ${Math.floor(desde)} AND created_at < ${Math.floor(hasta)}`,
      );
      tokens = f ? Number(f.n) : null;
    } catch (e) {
      avisos.push(`MCP: sin dato de tokens distintos (${e.message})`);
    }
    return {
      ok: true,
      llamadas: Object.values(r.porGrupo).reduce((s, n) => s + n, 0),
      tokens,
      desde: new Date(desde).toISOString(),
    };
  } catch (e) {
    return sinDato(e.message);
  }
}

// ── referentes: Cloudflare Web Analytics ──────────────────────────────────────────────────────
async function medirReferentes({ desdeMs, hastaMs }, avisos) {
  const c = cf();
  if (!c) return sinDato('faltan CLOUDFLARE_API_TOKEN o CLOUDFLARE_ACCOUNT_ID');
  const auth = { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' };
  try {
    const sitios =
      (
        await pedirJson(
          `https://api.cloudflare.com/client/v4/accounts/${c.cuenta}/rum/site_info/list?per_page=100`,
          { headers: auth },
        )
      ).result || [];
    if (!sitios.length) return sinDato('la cuenta no tiene sitios de Web Analytics');
    const query = `query($a: String!, $f: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject) {
      viewer { accounts(filter: {accountTag: $a}) {
        rumPageloadEventsAdaptiveGroups(filter: $f, limit: 1000) { count avg { sampleInterval } dimensions { refererHost } }
      } } }`;
    const referentes = {};
    let cargas = 0;
    let muestreo = 1;
    const usados = [];
    for (const s of sitios) {
      const f = {
        AND: [
          { siteTag: s.site_tag },
          { requestHost: HOST },
          { datetime_geq: new Date(desdeMs).toISOString() },
          { datetime_lt: new Date(hastaMs).toISOString() },
        ],
      };
      const j = await pedirJson('https://api.cloudflare.com/client/v4/graphql', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ query, variables: { a: c.cuenta, f } }),
      });
      if (j.errors?.length)
        throw new Error(`GraphQL: ${String(j.errors[0].message).slice(0, 160)}`);
      const grupos = j.data?.viewer?.accounts?.[0]?.rumPageloadEventsAdaptiveGroups || [];
      if (grupos.length) usados.push(s.ruleset?.zone_name || s.host || 'sitio sin nombre');
      for (const g of grupos) {
        const h = g.dimensions?.refererHost || '(directo)';
        referentes[h] = (referentes[h] || 0) + g.count;
        cargas += g.count;
        muestreo = Math.max(muestreo, Number(g.avg?.sampleInterval || 1));
      }
    }
    if (!cargas) return sinDato(`ningún sitio de Web Analytics registra ${HOST} en estas fechas`);
    if (muestreo > 1)
      avisos.push(
        `Referentes: Web Analytics muestrea 1:${muestreo.toFixed(1)}; las cifras son de la muestra`,
      );
    avisos.push(
      `Referentes: Web Analytics por inyección automática en ${usados.join(', ')}; cuenta solo las cargas con la baliza, no todas`,
    );
    return { ok: true, referentes, cargas, sitios: usados };
  } catch (e) {
    return sinDato(e.message);
  }
}

// ── Search Console ────────────────────────────────────────────────────────────────────────────
const b64url = (x) =>
  Buffer.from(x).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function tokenGoogle(fichero) {
  const cred = JSON.parse(readFileSync(fichero, 'utf8'));
  if (!cred.client_email || !cred.private_key)
    throw new Error('GSC_CREDENTIALS no es la clave JSON de una cuenta de servicio');
  const ahora = Math.floor(Date.now() / 1000);
  const cab = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const cuerpo = b64url(
    JSON.stringify({
      iss: cred.client_email,
      scope: 'https://www.googleapis.com/auth/webmasters.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      iat: ahora,
      exp: ahora + 3600,
    }),
  );
  const firma = createSign('RSA-SHA256').update(`${cab}.${cuerpo}`).sign(cred.private_key);
  const jwt = `${cab}.${cuerpo}.${b64url(firma)}`;
  const j = await pedirJson('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  return j.access_token;
}

async function gscApi({ desde, hasta }, nuevas, sitemap) {
  const fichero = process.env.GSC_CREDENTIALS;
  if (!fichero)
    return {
      rendimiento: sinDato('Search Console sin API: falta GSC_CREDENTIALS (o usa --csv-gsc)'),
      indexacion: sinDato('Search Console sin API: falta GSC_CREDENTIALS (o usa --csv-paginas)'),
    };
  if (!existsSync(fichero))
    return {
      rendimiento: sinDato('no existe el fichero de GSC_CREDENTIALS'),
      indexacion: sinDato('no existe el fichero de GSC_CREDENTIALS'),
    };
  const site = process.env.GSC_SITE || 'sc-domain:raiatech.com';
  let token;
  try {
    token = await tokenGoogle(fichero);
  } catch (e) {
    const m = `credenciales de Search Console: ${e.message}`;
    return { rendimiento: sinDato(m), indexacion: sinDato(m) };
  }
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  let rendimiento;
  try {
    const j = await pedirJson(
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`,
      {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({
          startDate: desde,
          endDate: hasta,
          dimensions: ['page'],
          rowLimit: 25000,
          dimensionFilterGroups: [
            { filters: [{ dimension: 'page', operator: 'contains', expression: HOST }] },
          ],
        }),
      },
    );
    const filas = (j.rows || []).map((r) => ({
      url: r.keys[0],
      clics: r.clicks,
      impresiones: r.impressions,
      posicion: r.position,
    }));
    rendimiento = { ok: true, filas, nota: 'Search Console va 2-3 días por detrás' };
  } catch (e) {
    rendimiento = sinDato(`searchanalytics.query: ${e.message}`);
  }
  let indexacion;
  try {
    const estado = {};
    for (const u of [...new Set([...nuevas, ...sitemap])]) {
      const j = await pedirJson(
        'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ inspectionUrl: u, siteUrl: site }),
        },
      );
      estado[u] = j.inspectionResult?.indexStatusResult?.verdict === 'PASS';
    }
    indexacion = { ok: true, indexadas: Object.keys(estado).filter((u) => estado[u]) };
  } catch (e) {
    indexacion = sinDato(`URL Inspection: ${e.message}`);
  }
  return { rendimiento, indexacion };
}

// ── Umami ─────────────────────────────────────────────────────────────────────────────────────
async function medirUmami({ desdeMs, hastaMs }) {
  let base;
  let headers;
  try {
    if (process.env.UMAMI_API_KEY) {
      base = 'https://api.umami.is/v1';
      headers = { 'x-umami-api-key': process.env.UMAMI_API_KEY, Accept: 'application/json' };
    } else if (process.env.UMAMI_USER && process.env.UMAMI_PASSWORD) {
      const url = (process.env.UMAMI_URL || 'https://cloud.umami.is').replace(/\/$/, '');
      const j = await pedirJson(`${url}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: process.env.UMAMI_USER,
          password: process.env.UMAMI_PASSWORD,
        }),
      });
      if (!j?.token) return sinDato('el login de Umami no devolvió token');
      base = `${url}/api`;
      headers = { Authorization: `Bearer ${j.token}`, Accept: 'application/json' };
    } else
      return sinDato('no hay credenciales de Umami (UMAMI_API_KEY o UMAMI_USER/UMAMI_PASSWORD)');
    const q = (extra) => `startAt=${desdeMs}&endAt=${hastaMs}&${extra}`;
    const urls = await pedirJson(
      `${base}/websites/${UMAMI_WEBSITE}/metrics?${q('type=url&limit=500')}`,
      { headers },
    );
    const app = (urls || [])
      .filter((r) => /^\/app(\/|$|\?)/.test(r.x || ''))
      .reduce((s, r) => s + Number(r.y || 0), 0);
    const out = { ok: true, app_visitas: app, primer_mazo: null, vuelta_7d: null };
    try {
      const ev = await pedirJson(
        `${base}/websites/${UMAMI_WEBSITE}/metrics?${q('type=event&limit=500')}`,
        { headers },
      );
      const fila = (ev || []).find((r) => r.x === 'First deck');
      out.primer_mazo = fila ? Number(fila.y) : 0;
    } catch (e) {
      out.motivo_activacion = `eventos de Umami: ${e.message}`;
    }
    try {
      // «Vuelta a 7 d» = sesiones de repaso en la semana 1 después del primer mazo (study.js).
      const v = await pedirJson(
        `${base}/websites/${UMAMI_WEBSITE}/event-data/values?${q('eventName=Review%20session&propertyName=week')}`,
        { headers },
      );
      const fila = (v || []).find((r) => String(r.value) === '1');
      out.vuelta_7d = fila ? Number(fila.total) : 0;
    } catch (e) {
      out.motivo_vuelta = `event-data de Umami: ${e.message}`;
    }
    return out;
  } catch (e) {
    return sinDato(`Umami: ${e.message}`);
  }
}

// ── argumentos y principal ────────────────────────────────────────────────────────────────────
function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) o[a.slice(2)] = true;
    else {
      o[a.slice(2)] = v;
      i++;
    }
  }
  return o;
}

const dia = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`fecha no válida: ${s} (AAAA-MM-DD)`);
  return Date.parse(`${s}T00:00:00Z`);
};

function semanaAnterior(dir, fecha) {
  if (!existsSync(dir)) return null;
  const f = readdirSync(dir)
    .filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x) && x.slice(0, 10) < fecha)
    .sort()
    .pop();
  return f ? JSON.parse(readFileSync(join(dir, f), 'utf8')) : null;
}

export async function medir(o) {
  const hasta = o.hasta || new Date().toISOString().slice(0, 10);
  // Siete días completos por defecto. Los dos extremos entran: [desde 00:00, hasta 24:00) en UTC, así
  // que la semana siguiente empieza el día después de este --hasta (si no, ese día cuenta dos veces).
  const desde = o.desde || new Date(dia(hasta) - 6 * DIA).toISOString().slice(0, 10);
  const rango = { desde, hasta, desdeMs: dia(desde), hastaMs: dia(hasta) + DIA };
  if (rango.desdeMs >= rango.hastaMs) throw new Error('--desde tiene que ser anterior a --hasta');
  const marketing = resolve(o.marketing || join(REPO, 'docs/marketing'));
  const dirSemanas = resolve(o.semanas || join(marketing, 'semanas'));
  const avisos = [];
  const nuevas = urlsNuevas(marketing);
  const sitemap = existsSync(join(REPO, 'sitemap.xml'))
    ? urlsSitemap(readFileSync(join(REPO, 'sitemap.xml'), 'utf8'))
    : [];

  const [waitlist, mcp, referentes, umami, gsc] = await Promise.all([
    medirWaitlist(rango),
    medirMcp(rango, avisos),
    medirReferentes(rango, avisos),
    medirUmami(rango),
    o['csv-gsc'] || o['csv-paginas'] ? Promise.resolve(null) : gscApi(rango, nuevas, sitemap),
  ]);

  let rendimiento = gsc?.rendimiento;
  let indexacion = gsc?.indexacion;
  if (o['csv-gsc']) {
    try {
      rendimiento = {
        ok: true,
        filas: leerCsvRendimiento(readFileSync(o['csv-gsc'], 'utf8')),
        nota: `exportación manual ${o['csv-gsc']}: el periodo es el que se eligió al exportar`,
      };
      avisos.push(
        `Rendimiento: de la exportación manual de Search Console (${o['csv-gsc']}); el periodo es el que se eligió al exportarla`,
      );
    } catch (e) {
      rendimiento = sinDato(`CSV de rendimiento: ${e.message}`);
    }
  } else if (!rendimiento) rendimiento = sinDato('Search Console sin API ni --csv-gsc');
  if (o['csv-paginas']) {
    try {
      indexacion = { ok: true, indexadas: leerCsvPaginas(readFileSync(o['csv-paginas'], 'utf8')) };
      avisos.push(
        `Indexación: de la exportación manual de páginas indexadas (${o['csv-paginas']})`,
      );
    } catch (e) {
      indexacion = sinDato(`CSV de páginas: ${e.message}`);
    }
  } else if (!indexacion) indexacion = sinDato('Search Console sin API ni --csv-paginas');

  const datos = {
    publicadas_nuevas: nuevas.length,
    indexadas_nuevas: indexacion.ok
      ? nuevas.filter((u) => indexacion.indexadas.some((x) => mismaUrl(x, u))).length
      : null,
    indexadas_total: indexacion.ok
      ? indexacion.indexadas.filter((u) => u.includes(HOST)).length
      : null,
    impresiones_nuevas: null,
    clics_nuevas: null,
    posicion_media: null,
    top_url: null,
    referentes: referentes.ok ? referentes.referentes : null,
    app_visitas: umami.ok ? umami.app_visitas : null,
    primer_mazo: umami.ok ? umami.primer_mazo : null,
    vuelta_7d: umami.ok ? umami.vuelta_7d : null,
    altas_semana: waitlist.ok ? waitlist.semana : null,
    altas_total: waitlist.ok ? waitlist.total : null,
    mcp_llamadas: mcp.ok ? mcp.llamadas : null,
    mcp_tokens: mcp.ok ? mcp.tokens : null,
  };
  if (rendimiento.ok) {
    const a = agregarRendimiento(rendimiento.filas, nuevas);
    Object.assign(datos, {
      impresiones_nuevas: a.impresiones,
      clics_nuevas: a.clics,
      posicion_media: a.posicion,
      top_url: a.top,
    });
    const sitio = agregarRendimiento(
      rendimiento.filas,
      rendimiento.filas.map((f) => f.url).filter((u) => u.includes(HOST)),
    );
    Object.assign(datos, { impresiones_sitio: sitio.impresiones, clics_sitio: sitio.clics });
  }
  const motivo = (r) => (r.ok ? null : r.motivo);
  const fuentes = {
    indexacion: indexacion.ok ? { ok: true } : indexacion,
    rendimiento: rendimiento.ok ? { ok: true, nota: rendimiento.nota } : rendimiento,
    referentes: referentes.ok
      ? { ok: true, sitios: referentes.sitios, cargas: referentes.cargas }
      : referentes,
    umami: umami.ok
      ? { ok: true, motivo_activacion: umami.motivo_activacion, motivo_vuelta: umami.motivo_vuelta }
      : umami,
    waitlist: waitlist.ok ? { ok: true } : waitlist,
    mcp: mcp.ok ? { ok: true, desde: mcp.desde } : mcp,
  };
  const prevJson = semanaAnterior(dirSemanas, hasta);
  const prev = prevJson?.datos || null;
  const L = lineas({ ...datos, fuentes }, prev);
  const informe = {
    fecha: hasta,
    desde,
    hasta,
    generado: new Date().toISOString(),
    lineas: L,
    datos,
    fuentes,
    avisos,
    sin_dato: Object.fromEntries(
      Object.entries({ indexacion, rendimiento, referentes, umami, waitlist, mcp })
        .filter(([, r]) => !r.ok)
        .map(([k, r]) => [k, motivo(r)]),
    ),
    anterior: prevJson ? { fecha: prevJson.fecha, datos: prevJson.datos } : null,
  };
  if (!o['no-escribir']) {
    mkdirSync(dirSemanas, { recursive: true });
    const f = join(dirSemanas, `${hasta}.json`);
    writeFileSync(f, JSON.stringify(informe, null, 2) + '\n');
    informe.fichero = f;
  }
  return informe;
}

async function main() {
  const o = args(process.argv.slice(2));
  const r = await medir(o);
  console.log(
    `Semana ${r.desde} → ${r.hasta}${r.anterior ? ` (anterior: ${r.anterior.fecha})` : ' (sin semana anterior en JSON)'}`,
  );
  for (const k of ['2', '3', '4', '5', '6', '7', '8']) console.log(r.lineas[k]);
  for (const a of r.avisos) console.log(`aviso: ${a}`);
  if (r.fichero) console.log(`→ ${r.fichero}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`error: ${e.message}`);
    process.exit(1);
  });
}
