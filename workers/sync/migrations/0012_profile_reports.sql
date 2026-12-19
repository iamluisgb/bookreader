-- Denuncias de perfiles públicos (MON7). Las escribe cualquiera desde `/@<handle>/` y las lee Luis
-- (GET /v1/reports, `npm run sync:reports`). Ninguna retira nada por sí sola.
-- `user` es el dueño del perfil en ese momento (la dirección puede cambiar de manos después).
-- `reporter` NO es la IP: es un hash con secreto que cambia cada día, solo para el tope diario por
-- red y para ver si varias denuncias vienen del mismo sitio. La purga lo pone a NULL a los 2 días.
CREATE TABLE profile_reports (
  id         TEXT PRIMARY KEY,
  handle     TEXT NOT NULL,
  user       TEXT NOT NULL,
  reason     TEXT NOT NULL,
  text       TEXT NOT NULL DEFAULT '',
  reporter   TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX profile_reports_at ON profile_reports (created_at);
CREATE INDEX profile_reports_reporter ON profile_reports (reporter);
CREATE INDEX profile_reports_user ON profile_reports (user);
