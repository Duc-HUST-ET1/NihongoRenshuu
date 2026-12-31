import { closeSync, mkdirSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const defaultDatabasePath = fileURLToPath(new URL('../data/progress.sqlite', import.meta.url));
const migrationsDirectory = new URL('../migrations/', import.meta.url);

export function openDatabase(path = defaultDatabasePath) {
  if (path !== ':memory:') {
    mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, 'a', 0o600));
  }
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    return db;
  } catch (error) {
    db.close();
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
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!applied.get(version)) {
        db.exec(readFileSync(new URL(version, migrationsDirectory), 'utf8'));
        record.run(version, new Date().toISOString());
        changed.push(version);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return changed;
}

export function createProgressRepository(db) {
  const insert = db.prepare(`INSERT INTO attempts (user_id, id, attempt_type, lesson_id, submitted_at, attempt_json)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, id) DO NOTHING`);
  const find = db.prepare('SELECT attempt_json FROM attempts WHERE user_id = ? AND id = ?');
  const listAccount = db.prepare(`SELECT attempt_json FROM attempts WHERE user_id = ?
    ORDER BY submitted_at DESC, id DESC`);
  const listType = db.prepare(`SELECT attempt_json FROM attempts WHERE user_id = ? AND attempt_type = ?
    ORDER BY submitted_at DESC, id DESC`);
  const listLesson = db.prepare(`SELECT attempt_json FROM attempts WHERE user_id = ? AND attempt_type = 'lesson' AND lesson_id = ?
    ORDER BY submitted_at DESC, id DESC`);

  function getAttempt(userId, id) {
    const row = find.get(userId, id);
    return row ? JSON.parse(row.attempt_json) : null;
  }

  return {
    getAttempt,
    listAttempts(userId, lessonId, type) {
      let rows;
      if (lessonId !== undefined) rows = listLesson.all(userId, lessonId);
      else if (type !== undefined) rows = listType.all(userId, type);
      else rows = listAccount.all(userId);
      return rows.map(row => JSON.parse(row.attempt_json));
    },
    saveAttempt(userId, attempt) {
      const { changes } = insert.run(userId, attempt.id, attempt.type, attempt.lessonId ?? null,
        Date.parse(attempt.submittedAt), JSON.stringify(attempt));
      return changes ? { attempt, created: true } : { attempt: getAttempt(userId, attempt.id), created: false };
    },
  };
}

export function createStudyRepository(db) {
  const list = db.prepare('SELECT lesson_id, stage, due_on FROM study_lessons WHERE user_id = ? AND list = ? ORDER BY sequence');
  const add = db.prepare(`INSERT INTO study_lessons (user_id, list, lesson_id) VALUES (?, ?, ?)
    ON CONFLICT (user_id, list, lesson_id) DO NOTHING`);
  const remove = db.prepare('DELETE FROM study_lessons WHERE user_id = ? AND list = ? AND lesson_id = ?');
  const plan = db.prepare("UPDATE study_lessons SET stage = ?, due_on = ? WHERE user_id = ? AND list = 'review' AND lesson_id = ?");
  const findSettings = db.prepare('SELECT settings_json FROM study_settings WHERE user_id = ?');
  const saveSettings = db.prepare(`INSERT INTO study_settings (user_id, settings_json) VALUES (?, ?)
    ON CONFLICT (user_id) DO UPDATE SET settings_json = excluded.settings_json`);

  function getStudy(userId) {
    const review = list.all(userId, 'review');
    const row = findSettings.get(userId);
    return {
      learned: list.all(userId, 'learned').map(item => item.lesson_id),
      review: review.map(item => item.lesson_id),
      schedule: Object.fromEntries(review.filter(item => item.due_on !== null)
        .map(item => [item.lesson_id, { stage: item.stage, dueOn: item.due_on }])),
      settings: row ? JSON.parse(row.settings_json) : {},
    };
  }

  return {
    getStudy,
    // Changes instead of whole lists: two devices can edit the same account, and a repeated
    // request leaves the same result.
    changeStudy(userId, { learned, review, schedule, settings }) {
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const [name, changes] of [['learned', learned], ['review', review]]) {
          for (const id of changes.remove) remove.run(userId, name, id);
          for (const id of changes.add) add.run(userId, name, id);
        }
        // After the lists: a schedule applies to a lesson added in the same request, and one for a
        // lesson that another device removed meanwhile changes nothing.
        for (const [id, { stage, dueOn }] of Object.entries(schedule)) plan.run(stage, dueOn, userId, id);
        if (Object.keys(settings).length) {
          saveSettings.run(userId, JSON.stringify({ ...getStudy(userId).settings, ...settings }));
        }
        const study = getStudy(userId);
        db.exec('COMMIT');
        return study;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
