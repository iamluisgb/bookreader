// Gasto del sync de BookReader (workers/sync) frente a lo GRATIS de R2. Con los topes de
// wrangler.jsonc el Worker se niega antes de cobrar; con la opción A de ADR-056 los topes
// suben y esto es la alarma.
//
//   SYNC_USAGE_TOKEN=… npm run sync:usage
//   … npm run -s sync:usage -- --aviso   solo habla si algo pasa del 80 % de su tope (o si no puede
//                                     mirar): para un cron que manda lo que se imprime.
// (el token es el secret USAGE_TOKEN del Worker; también se lee de .env).
import { readFileSync, existsSync } from 'node:fs';

const BASE = process.env.SYNC_URL || 'https://bookreader-sync.luisgonzalezb93.workers.dev/v1';
let token = process.env.SYNC_USAGE_TOKEN || process.env.BOOKREADER_SYNC_USAGE_TOKEN;
if (!token && existsSync('.env')) token = (readFileSync('.env', 'utf8').match(/^SYNC_USAGE_TOKEN=(.+)$/m) || [])[1]?.trim();
if (!token) { console.error('Falta SYNC_USAGE_TOKEN (en el entorno o en .env).'); process.exit(1); }

const res = await fetch(`${BASE}/usage`, { headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) { console.error(`bookreader-sync · /v1/usage: HTTP ${res.status}`); process.exit(1); }
const u = await res.json();
const gb = (b) => (b / 1024 ** 3).toFixed(2) + ' GB';
const topes = [['almacenamiento', u.storage, gb(u.storage.bytes), gb(u.storage.cap)], ['escrituras', u.classA, u.classA.ops, u.classA.cap], ['lecturas', u.classB, u.classB.ops, u.classB.cap]];
if (process.argv.includes('--aviso')) {
  if (u.alert) console.log('⚠ bookreader-sync cerca de su tope: ' + topes.filter(([, t]) => t.pctOfCap >= 80).map(([n, t, v, cap]) => `${n} al ${t.pctOfCap} % (${v} de ${cap})`).join(', ') + '. Al 100 % deja de aceptar.');
  process.exit(0);
}
const bar = (p) => '█'.repeat(Math.min(20, Math.round(p / 5))).padEnd(20, '·');
console.log(`Mes ${u.month} · ${u.users.active} suscriptores activos · ${u.users.withData} con datos · ${u.refused} rechazados por tope`);
console.log(`Almacenamiento  ${bar(u.storage.pctOfFree)} ${String(u.storage.pctOfFree).padStart(5)} % de 10 GB   (${gb(u.storage.bytes)}; ${u.storage.pctOfCap ?? '?'} % del tope, ${gb(u.storage.cap)})`);
console.log(`Escrituras (A)  ${bar(u.classA.pctOfFree)} ${String(u.classA.pctOfFree).padStart(5)} % de 1 M     (${u.classA.ops}; ${u.classA.pctOfCap ?? '?'} % del tope, ${u.classA.cap})`);
console.log(`Lecturas (B)    ${bar(u.classB.pctOfFree)} ${String(u.classB.pctOfFree).padStart(5)} % de 10 M    (${u.classB.ops}; ${u.classB.pctOfCap ?? '?'} % del tope, ${u.classB.cap})`);
