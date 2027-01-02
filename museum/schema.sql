CREATE TABLE IF NOT EXISTS records (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('work', 'exhibition', 'artist', 'space')),
  title      TEXT NOT NULL CHECK (length(title) > 0),
  details    TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS links (
  from_id TEXT NOT NULL REFERENCES records(id),
  to_id   TEXT NOT NULL REFERENCES records(id),
  place   INTEGER NOT NULL,
  number  TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (from_id, to_id)
);

CREATE INDEX IF NOT EXISTS links_to ON links(to_id);

CREATE TABLE IF NOT EXISTS citations (
  id        TEXT PRIMARY KEY,
  record_id TEXT NOT NULL REFERENCES records(id),
  place     INTEGER NOT NULL,
  item_id   TEXT,
  isbn      TEXT,
  doi       TEXT,
  sha256    TEXT CHECK (sha256 IS NULL OR length(sha256) = 64),
  title     TEXT NOT NULL CHECK (length(title) > 0),
  authors   TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(authors)),
  year      TEXT NOT NULL DEFAULT '',
  passage   TEXT NOT NULL DEFAULT '',
  note      TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS citations_record ON citations(record_id, place);
CREATE INDEX IF NOT EXISTS citations_item ON citations(item_id);

CREATE TABLE IF NOT EXISTS pictures (
  id        TEXT PRIMARY KEY,
  record_id TEXT NOT NULL REFERENCES records(id),
  place     INTEGER NOT NULL,
  sha256    TEXT NOT NULL CHECK (length(sha256) = 64),
  name      TEXT NOT NULL,
  ending    TEXT NOT NULL,
  width     INTEGER NOT NULL CHECK (width > 0),
  height    INTEGER NOT NULL CHECK (height > 0),
  tint      TEXT NOT NULL CHECK (length(tint) = 6),
  caption   TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS pictures_record ON pictures(record_id, place);

CREATE TABLE IF NOT EXISTS sounds (
  record_id TEXT PRIMARY KEY REFERENCES records(id),
  sha256    TEXT NOT NULL CHECK (length(sha256) = 64),
  name      TEXT NOT NULL,
  ending    TEXT NOT NULL
);
