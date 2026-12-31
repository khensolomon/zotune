-- zotune app database: zotune (binding APP). Cloudflare D1 / SQLite.
--
-- Accounts: members, the provider accounts they sign in with, their
-- sessions, who gave which level, and the site's settings. The dictionary
-- is not here: the app reads the tables of laisiangtho/bible/cite.
--
-- Shaped as MyOrdbok's are after its migrations, so the sign-in code is the
-- same (worker/routes/auth.js, worker/lib/session.js).

PRAGMA foreign_keys = ON;

-- A member. email is the verified address a provider gave, lower case: the
-- same verified address through another provider is the same member. Used to
-- recognise members, never for marketing. insights: shown the site's
-- statistics without being an editor (shared/roles.js).
CREATE TABLE IF NOT EXISTS users (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  avatar_url  TEXT,
  role        TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'editor', 'admin', 'owner')),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  seen_at     INTEGER,
  email       TEXT,
  insights    INTEGER NOT NULL DEFAULT 0 CHECK (insights IN (0, 1))
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users (email) WHERE email IS NOT NULL;

-- The provider accounts of a member; one person may use several.
CREATE TABLE IF NOT EXISTS identities (
  provider          TEXT NOT NULL CHECK (provider IN ('google', 'github', 'apple')),
  provider_user_id  TEXT NOT NULL,
  user_id           INTEGER NOT NULL REFERENCES users (id),
  created_at        INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (provider, provider_user_id)
);
CREATE INDEX IF NOT EXISTS identities_user ON identities (user_id);

-- Server-side sessions: deleting a row signs the device out at once.
-- device: NULL a browser (a cookie); otherwise the app the session belongs to.
CREATE TABLE IF NOT EXISTS sessions (
  id_hash     TEXT PRIMARY KEY,          -- SHA-256 of the cookie value
  user_id     INTEGER NOT NULL REFERENCES users (id),
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at  INTEGER NOT NULL,
  device      TEXT CHECK (device IS NULL OR device IN ('ios', 'android', 'desktop'))
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

-- Who gave or took which level, and when. users.role is the current level;
-- this is its history.
CREATE TABLE IF NOT EXISTS role_grants (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users (id),
  role        TEXT NOT NULL CHECK (role IN ('member', 'editor', 'admin', 'owner')),
  granted_by  INTEGER REFERENCES users (id),  -- NULL only for the command line (scripts/grant.mjs)
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS role_grants_user ON role_grants (user_id, created_at);

-- Site settings (worker/lib/settings.js): value is JSON. A key with no row
-- has its default.
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_by INTEGER NOT NULL DEFAULT 0
);
