-- What the workspace's sections keep: the site's own counting, likes and
-- votes, suggestions, searches, comments, messages and notices.
--
-- Entries and senses are named by the dictionary's own ids (text), with the
-- headword beside them: an id belongs to one build of the dictionary, the
-- spelling survives a rebuild.

-- ---------------------------------------------------------------- counting
-- The day's totals (worker/routes/counting.js, docs/usage.md), worked out
-- hourly from Analytics Engine by worker/lib/usage-rollup.js. A row is one
-- total: metric and key. Only ever raised, never lowered.
CREATE TABLE usage_daily (
  site   TEXT    NOT NULL,            -- local, beta or live (USAGE_SITE)
  day    TEXT    NOT NULL,            -- 2026-12-31, UTC
  metric TEXT    NOT NULL,
  key    TEXT    NOT NULL DEFAULT '',
  n      INTEGER NOT NULL,
  PRIMARY KEY (site, day, metric, key)
);

-- The rollup's last run per site: when, whether it went through, what it said.
CREATE TABLE usage_rollups (
  site    TEXT    PRIMARY KEY,
  ran_at  INTEGER NOT NULL,
  ok      INTEGER NOT NULL,
  message TEXT    NOT NULL DEFAULT '',
  rows    INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------- ratings
-- A member's like of an entry.
CREATE TABLE likes (
  user_id    INTEGER NOT NULL REFERENCES users (id),
  entry_id   TEXT    NOT NULL CHECK (length(entry_id) BETWEEN 1 AND 80),
  word       TEXT    NOT NULL DEFAULT '' CHECK (length(word) <= 120),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, entry_id)
);
CREATE INDEX likes_entry ON likes (entry_id);

-- A member's answer on one meaning: is it helpful, is it correct.
CREATE TABLE sense_votes (
  user_id    INTEGER NOT NULL REFERENCES users (id),
  sense_id   TEXT    NOT NULL CHECK (length(sense_id) BETWEEN 1 AND 80),
  kind       TEXT    NOT NULL CHECK (kind IN ('helpful', 'correct')),
  value      TEXT    NOT NULL CHECK (value IN ('yes', 'no')),
  entry_id   TEXT    NOT NULL DEFAULT '' CHECK (length(entry_id) <= 80),
  word       TEXT    NOT NULL DEFAULT '' CHECK (length(word) <= 120),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, sense_id, kind)
);
CREATE INDEX sense_votes_sense ON sense_votes (sense_id, kind);

-- ---------------------------------------------------------------- suggestions
-- A change to an entry, or a new word, as the editor page sends it. Nothing
-- here writes to the dictionary: an approved suggestion waits for the
-- dictionary's data, which is built elsewhere (Tools, Export).
--   pending → approved | rejected   an editor reviews it
--   pending → withdrawn             its author takes it back
--   approved → exported             it left with an export
CREATE TABLE suggestions (
  id           INTEGER PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users (id),
  entry_id     TEXT    CHECK (entry_id IS NULL OR length(entry_id) BETWEEN 1 AND 80),  -- NULL: a new word
  word         TEXT    NOT NULL CHECK (length(word) BETWEEN 1 AND 120),
  fields       TEXT    NOT NULL CHECK (json_valid(fields) AND length(fields) <= 8000),
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn', 'exported')),
  reviewed_by  INTEGER REFERENCES users (id),
  review_note  TEXT    CHECK (review_note IS NULL OR length(review_note) <= 500),
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  reviewed_at  INTEGER
);
CREATE INDEX suggestions_status ON suggestions (status, created_at);
CREATE INDEX suggestions_user ON suggestions (user_id, created_at);

-- ---------------------------------------------------------------- searches
-- Words looked up, per day, and whether the dictionary had them. Nothing
-- about who searched is kept. term is lower case, at most 60 characters.
CREATE TABLE search_counts (
  day   TEXT    NOT NULL,                              -- YYYY-MM-DD, UTC
  term  TEXT    NOT NULL CHECK (length(term) BETWEEN 1 AND 60),
  found INTEGER NOT NULL CHECK (found IN (0, 1)),      -- as of the latest search that day
  hits  INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, term)
);
CREATE INDEX search_counts_term ON search_counts (term);

-- What editors say a word never found is: to add, a misspelling, or noise.
CREATE TABLE search_marks (
  term      TEXT PRIMARY KEY CHECK (length(term) BETWEEN 1 AND 60),
  label     TEXT CHECK (label IN ('add', 'misspelling', 'noise')),
  note      TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 500),
  marked_by INTEGER,
  marked_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (label IS NOT NULL OR note IS NOT NULL)
) WITHOUT ROWID;

-- ---------------------------------------------------------------- comments
CREATE TABLE comments (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users (id),
  entry_id   TEXT    NOT NULL CHECK (length(entry_id) BETWEEN 1 AND 80),
  word       TEXT    NOT NULL CHECK (length(word) BETWEEN 1 AND 120),
  body       TEXT    NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  status     TEXT    NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX comments_entry ON comments (entry_id, created_at);
CREATE INDEX comments_user ON comments (user_id);

-- ---------------------------------------------------------------- messages
-- What the contact form sends, and the admins' Inbox. A member reads the
-- answer in their own Inbox; a visitor leaves an address (reply_to).
--   new → read → replied → done; any can be set again.
CREATE TABLE messages (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER REFERENCES users (id),            -- NULL: a visitor
  kind        TEXT    NOT NULL CHECK (kind IN ('question', 'problem', 'idea', 'thanks', 'other')),
  body        TEXT    NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  reply_to    TEXT    CHECK (reply_to IS NULL OR length(reply_to) <= 200),
  page        TEXT    CHECK (page IS NULL OR length(page) <= 300),
  status      TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'replied', 'done')),
  note        TEXT    CHECK (note IS NULL OR length(note) <= 1000),     -- the admins' own
  answer      TEXT    CHECK (answer IS NULL OR length(answer) <= 4000),
  answered_by INTEGER,
  answered_at INTEGER,
  seen_at     INTEGER,                                   -- when the member saw the answer
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX messages_status ON messages (status, created_at);
CREATE INDEX messages_user ON messages (user_id, created_at);

-- ---------------------------------------------------------------- notices
-- Notices admins schedule: maintenance and information show as a bar on
-- every page. Shown from announce_at (or starts_at) until ends_at.
CREATE TABLE notices (
  id          INTEGER PRIMARY KEY,
  kind        TEXT    NOT NULL CHECK (kind IN ('maintenance', 'info')),
  text        TEXT    NOT NULL CHECK (length(text) BETWEEN 1 AND 280),
  link        TEXT    CHECK (link IS NULL OR length(link) <= 300),
  audience    TEXT    NOT NULL DEFAULT 'everyone' CHECK (audience IN ('everyone', 'member', 'editor')),
  announce_at INTEGER,
  starts_at   INTEGER NOT NULL,
  ends_at     INTEGER NOT NULL,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_by  INTEGER NOT NULL DEFAULT 0,
  CHECK (ends_at > starts_at),
  CHECK (announce_at IS NULL OR announce_at <= starts_at)
);
CREATE INDEX notices_ends ON notices (ends_at);
