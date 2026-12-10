import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const defaultDatabasePath = fileURLToPath(new URL('../data/learning.sqlite', import.meta.url));
const migrationsDirectory = new URL('../migrations/', import.meta.url);
const seedFile = new URL('../seeds/k1.json', import.meta.url);
const questionIds = ['k1-meaning', 'k1-reading', 'k1-sunday', 'k1-example'];

export function openDatabase(path = defaultDatabasePath) {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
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

function text(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateSeed({ lesson, questions } = {}) {
  const lessonFields = ['id', 'title', 'skill', 'level', 'topic', 'japanese', 'reading', 'meaning', 'detail'];
  if (!lesson || !lessonFields.every(field => text(lesson[field]))
    || lesson.id !== 'k1' || lesson.level !== 'N5' || lesson.skill !== 'Kanji'
    || !Array.isArray(lesson.examples) || !lesson.examples.length
    || !lesson.examples.every(example => example && ['jp', 'reading', 'vi'].every(field => text(example[field])))) {
    throw new Error('Seed must contain the complete N5 k1 lesson and its examples.');
  }
  if (!Array.isArray(questions) || questions.length !== questionIds.length) {
    throw new Error('Seed must contain exactly four k1 questions.');
  }
  for (const [index, question] of questions.entries()) {
    if (!question || question.id !== questionIds[index] || question.lessonId !== lesson.id
      || question.level !== lesson.level || question.skill !== lesson.skill || question.topic !== lesson.topic
      || !text(question.prompt) || !text(question.explanation)
      || !Array.isArray(question.options) || question.options.length < 2
      || !question.options.every(text) || new Set(question.options).size !== question.options.length
      || !Number.isInteger(question.answer) || question.answer < 0 || question.answer >= question.options.length) {
      throw new Error(`Invalid question, order, options or answer in seed: ${questionIds[index]}.`);
    }
  }
}

export function seedDatabase(db, seed = JSON.parse(readFileSync(seedFile, 'utf8'))) {
  validateSeed(seed);
  const { lesson, questions } = seed;
  const saveLesson = db.prepare(`INSERT INTO lessons
    (id, title, skill, level, topic, japanese, reading, meaning, detail, examples_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title, skill = excluded.skill, level = excluded.level,
      topic = excluded.topic, japanese = excluded.japanese, reading = excluded.reading,
      meaning = excluded.meaning, detail = excluded.detail, examples_json = excluded.examples_json`);
  const saveQuestion = db.prepare(`INSERT INTO questions
    (id, lesson_id, position, prompt, options_json, answer, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      lesson_id = excluded.lesson_id, position = excluded.position, prompt = excluded.prompt,
      options_json = excluded.options_json, answer = excluded.answer, explanation = excluded.explanation`);
  return transaction(db, () => {
    saveLesson.run(lesson.id, lesson.title, lesson.skill, lesson.level, lesson.topic,
      lesson.japanese, lesson.reading, lesson.meaning, lesson.detail, JSON.stringify(lesson.examples));
    questions.forEach((question, index) => {
      saveQuestion.run(question.id, question.lessonId, index + 1, question.prompt,
        JSON.stringify(question.options), question.answer, question.explanation);
    });
    return { lessonId: lesson.id, questionCount: questions.length };
  });
}
