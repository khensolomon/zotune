-- The dictionary's headwords, for readers that run no scripts (search
-- engines, link previews): the Worker writes a word's title and one sentence
-- into its definition page, and lists every word in the sitemap
-- (worker/routes/page.js, docs/search-engines.md).
--
-- The dictionary itself stays on the reader's device. This table is a copy
-- of its headwords, filled again at each data release by
-- scripts/headwords.mjs; nothing else writes to it.
CREATE TABLE headwords (
  key     TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 120),     -- the matching key (app/js/text.js, matchKey)
  word    TEXT NOT NULL CHECK (length(word) BETWEEN 1 AND 120),    -- the spelling shown
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 400), -- (noun, verb): love, affection, …
  PRIMARY KEY (key, word)
) WITHOUT ROWID;

-- One row: the data release the headwords were taken from, and when.
CREATE TABLE headwords_release (
  id        INTEGER PRIMARY KEY CHECK (id = 1),
  ref       TEXT    NOT NULL,
  words     INTEGER NOT NULL,
  loaded_at INTEGER NOT NULL DEFAULT (unixepoch())
);
