-- OAuth 2.1 para el MCP remoto (MON4): lo que necesitan ChatGPT, claude.ai y los clientes MCP
-- con navegador. Cada conexión aprobada acaba siendo un token más de `mcp_tokens` (kind
-- 'oauth'), que se ve y se revoca en la app como los demás. Ver src/oauth.js.

-- Registro dinámico de clientes (RFC 7591). Los clientes CIMD (client_id = URL de su
-- documento de metadatos) no se guardan: se leen en cada /authorize.
CREATE TABLE oauth_clients (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  redirect_uris  TEXT NOT NULL,     -- JSON: lista exacta de URIs admitidas
  created_at     INTEGER NOT NULL
);

-- Una petición de /authorize, desde que llega hasta que se canjea su código (o caduca).
-- Al aprobarla en la app, la clave y la licencia se guardan cifradas con una clave que se
-- deriva del CÓDIGO (del código, solo el hash): un solo uso y cinco minutos.
CREATE TABLE oauth_requests (
  id            TEXT PRIMARY KEY,
  client_id     TEXT NOT NULL,
  client_name   TEXT NOT NULL,
  redirect_uri  TEXT NOT NULL,
  state         TEXT,
  challenge     TEXT NOT NULL,      -- PKCE S256
  scope         TEXT,               -- lo que pidió el cliente (nombres de este servidor)
  issuer        TEXT NOT NULL,      -- para el `iss` de la respuesta (RFC 9207)
  created_at    INTEGER NOT NULL,
  code_hash     TEXT UNIQUE,
  user          TEXT,
  wrapped       TEXT,
  granted       TEXT,               -- permisos aprobados (coma), nunca más que los tokens personales
  approved_at   INTEGER
);
