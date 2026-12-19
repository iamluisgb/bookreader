// Denuncias de perfiles públicos (MON7), de la más nueva a la más vieja. Solo lee: retirar un perfil
// sigue siendo a mano (ADR-064).
//
//   SYNC_USAGE_TOKEN=… npm run sync:reports [-- <handle>]
// (el mismo token que `npm run sync:usage`; también se lee de .env).
import { readFileSync, existsSync } from 'node:fs';

const BASE = process.env.SYNC_URL || 'https://bookreader-sync.luisgonzalezb93.workers.dev/v1';
const REASONS = { offensive: 'ofensivo', impersonation: 'suplantación', personal: 'datos personales', copyright: 'derechos de autor', spam: 'spam', other: 'otro' };
let token = process.env.SYNC_USAGE_TOKEN;
if (!token && existsSync('.env')) token = (readFileSync('.env', 'utf8').match(/^SYNC_USAGE_TOKEN=(.+)$/m) || [])[1]?.trim();
if (!token) { console.error('Falta SYNC_USAGE_TOKEN (en el entorno o en .env).'); process.exit(1); }

const handle = (process.argv[2] || '').replace(/^@/, '').toLowerCase();
const res = await fetch(`${BASE}/reports${handle ? `?handle=${encodeURIComponent(handle)}` : ''}`, { headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) { console.error(`HTTP ${res.status}`); process.exit(1); }
const { reports } = await res.json();
if (!reports.length) console.log('Ninguna denuncia.');
for (const r of reports) {
  console.log(`${new Date(r.at).toISOString().slice(0, 16).replace('T', ' ')}  @${r.handle}${r.live ? '' : ' (ya no está)'}  ${REASONS[r.reason] || r.reason}${r.source ? `  red ${r.source}` : ''}`);
  if (r.text) console.log(`    ${r.text}`);
}
