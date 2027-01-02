-- Linking the Zotune app to an account made on the website
-- (worker/routes/link.js): the app shows a short code, a member signed in on
-- the website approves it at /link, and the app's session begins.
--
-- One row per code while it waits (10 minutes); the app's own secret for
-- asking after it is kept only as its SHA-256. The session an approved code
-- gives is a row of sessions with its device named (0001_accounts.sql),
-- listed on the account card as a linked app.
CREATE TABLE device_links (
  user_code    TEXT PRIMARY KEY CHECK (length(user_code) = 8),
  device_hash  TEXT NOT NULL UNIQUE,
  device       TEXT NOT NULL CHECK (device IN ('ios', 'android', 'desktop')),
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied')),
  user_id      INTEGER REFERENCES users (id),
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at   INTEGER NOT NULL
);
