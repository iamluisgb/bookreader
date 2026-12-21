import { createServer, Server } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

// Servidor propio para probar el service worker DE VERDAD (TEC14): cuenta lo que sale por el
// cable, se puede «caer» (la conexión se corta, como sin red) y deja cambiar un fichero al vuelo
// para simular un despliegue. `context.setOffline` no sirve para esto: no corta siempre las
// peticiones que hace el propio worker, y con él un hueco en la caché pasaría por bueno.

const APP = path.join(__dirname, '..', 'app');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
};

export type Salida = { url: string; bytes: number; gzip: number };

export class SwServer {
  base = '';
  /** Sin red: toda conexión se corta sin respuesta. */
  caido = false;
  /** Se cae solo al pedir una URL que case (perder la red a mitad de una actualización). */
  caerEn: RegExp | null = null;
  /** Solo estas rutas se cortan; el resto va (un bloqueador de anuncios). */
  cortar: RegExp | null = null;
  /** Cuerpo propio para una ruta, o `null` para un 404. */
  cambios = new Map<string, string | Buffer | null>();
  /** Content-Type forzado para una ruta. */
  tipos = new Map<string, string>();
  /** Respuestas CON cuerpo (un 304 no cuenta). */
  salidas: Salida[] = [];
  /** Con las cabeceras de producción (vendor inmutable). Si no, `no-store`: así, lo que se abre
   *  sin red sale de la caché del service worker y no de la del navegador. */
  comoPages = false;
  private srv!: Server;

  async arrancar() {
    this.srv = createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
      if (this.caerEn?.test(p)) this.caido = true;
      if (this.caido || this.cortar?.test(p)) { req.socket.destroy(); return; }
      const rel = p.endsWith('/') ? p + 'index.html' : p;
      let body: Buffer | null = null;
      if (this.cambios.has(p)) { const c = this.cambios.get(p); body = c == null ? null : Buffer.from(c as any); }
      else { const f = path.join(APP, path.normalize(rel)); try { if (statSync(f).isFile()) body = readFileSync(f); } catch { /* 404 */ } }
      if (!body) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('404'); return; }
      const etag = `"${createHash('sha1').update(body).digest('hex')}"`;
      const cc = !this.comoPages ? 'no-store'
        : p.startsWith('/vendor/') ? 'public, max-age=31536000, immutable'
          : /^\/(fonts|icons)\//.test(p) ? 'public, max-age=604800' : 'public, max-age=0, must-revalidate';
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, { etag, 'cache-control': cc }); res.end(); return; }
      this.salidas.push({ url: p, bytes: body.length, gzip: gzipSync(body).length });
      res.writeHead(200, { 'content-type': this.tipos.get(p) || TYPES[path.extname(rel)] || 'application/octet-stream', 'content-length': body.length, 'cache-control': cc, etag });
      res.end(body);
    });
    await new Promise<void>((ok) => this.srv.listen(0, ok));
    this.base = `http://localhost:${(this.srv.address() as any).port}`;
    return this;
  }

  parar() { this.srv.closeAllConnections(); return new Promise((ok) => this.srv.close(ok)); }

  vendor() { return this.salidas.filter((s) => s.url.startsWith('/vendor/')).map((s) => s.url); }

  /** Espera a que pase un rato sin que salga nada (instalación y calentado terminados). */
  async quieto(ms = 1500) {
    for (let n = -1; n !== this.salidas.length;) { n = this.salidas.length; await new Promise((r) => setTimeout(r, ms)); }
  }
}
