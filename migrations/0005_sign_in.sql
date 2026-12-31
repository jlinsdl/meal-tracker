-- An invite can also link a Google account to someone who already has data, such as the owner.
ALTER TABLE invites ADD COLUMN for_user TEXT REFERENCES users (id) ON DELETE CASCADE;

-- Signed-in browsers. Only the hash of the cookie is stored.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_by_user ON sessions (user_id);
