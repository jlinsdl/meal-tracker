-- Temporary table for the connection test. Dropped once the real schema lands.
CREATE TABLE connection_tests (
  request_id TEXT PRIMARY KEY,
  dish TEXT NOT NULL,
  kcal REAL NOT NULL,
  protein_g REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
