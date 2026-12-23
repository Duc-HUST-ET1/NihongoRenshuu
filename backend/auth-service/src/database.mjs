import { closeSync, mkdirSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const defaultDatabasePath = fileURLToPath(new URL('../data/auth.sqlite', import.meta.url));
const migrationsDirectory = new URL('../migrations/', import.meta.url);

export function openDatabase(path = defaultDatabasePath) {
  if (path !== ':memory:') {
    mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, 'a', 0o600));
  }
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function migrateDatabase(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY NOT NULL,
    applied_at TEXT NOT NULL
  ) STRICT`);
  const applied = db.prepare('SELECT version FROM schema_migrations WHERE version = ?');
  const record = db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)');
  const versions = readdirSync(migrationsDirectory).filter(name => /^\d+_.+\.sql$/.test(name)).sort();
  const changed = [];
  for (const version of versions) {
    transaction(db, () => {
      if (applied.get(version)) return;
      db.exec(readFileSync(new URL(version, migrationsDirectory), 'utf8'));
      record.run(version, new Date().toISOString());
      changed.push(version);
    });
  }
  return changed;
}

export function createAuthRepository(db) {
  const insertUser = db.prepare(`INSERT INTO users (id, name, email, password_salt, password_digest, created_at)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING`);
  const findUser = db.prepare('SELECT id, name, email, password_salt, password_digest FROM users WHERE email = ?');
  const findSession = db.prepare(`SELECT users.id, users.name, users.email, sessions.expires_at FROM sessions
    JOIN users ON users.id = sessions.user_id WHERE token_digest = ? AND expires_at > ?`);
  const insertSession = db.prepare('INSERT INTO sessions (token_digest, user_id, expires_at) VALUES (?, ?, ?)');
  const deleteSession = db.prepare('DELETE FROM sessions WHERE token_digest = ?');
  const deleteExpiredSessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');

  function revokeSessions(digests) {
    for (const digest of digests) deleteSession.run(digest);
  }

  function replaceSession(userId, session, previousDigests, now) {
    deleteExpiredSessions.run(now);
    revokeSessions(previousDigests);
    insertSession.run(session.digest, userId, session.expiresAt);
  }

  return {
    register(user, password, session, previousDigests, now) {
      return transaction(db, () => {
        const { changes } = insertUser.run(user.id, user.name, user.email, password.salt, password.digest, now);
        if (!changes) return false;
        replaceSession(user.id, session, previousDigests, now);
        return true;
      });
    },
    getUserByEmail(email) {
      return findUser.get(email);
    },
    startSession(userId, session, previousDigests, now) {
      transaction(db, () => replaceSession(userId, session, previousDigests, now));
    },
    getSession(digest, now) {
      return findSession.get(digest, now);
    },
    revokeSessions(digests) {
      if (digests.length) transaction(db, () => revokeSessions(digests));
    },
  };
}
