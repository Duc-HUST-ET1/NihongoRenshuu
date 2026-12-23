CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_salt BLOB NOT NULL CHECK (length(password_salt) = 16),
  password_digest BLOB NOT NULL CHECK (length(password_digest) = 64),
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE sessions (
  token_digest BLOB PRIMARY KEY NOT NULL CHECK (length(token_digest) = 32),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX sessions_expires_at ON sessions(expires_at);
