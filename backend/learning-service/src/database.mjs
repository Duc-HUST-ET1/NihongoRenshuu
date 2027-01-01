import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const defaultDatabasePath = fileURLToPath(new URL('../data/learning.sqlite', import.meta.url));
const migrationsDirectory = new URL('../migrations/', import.meta.url);
const seedsDirectory = new URL('../seeds/', import.meta.url);
// A lesson ID is its skill's prefix and a number. Clients route and validate by the same rule.
const skillsByPrefix = { k: 'Kanji', v: 'Từ vựng', g: 'Ngữ pháp', r: 'Đọc hiểu' };
const lessonIdFormat = /^([kvgr])[1-9]\d*$/;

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

const isPhrase = value => Boolean(value) && ['jp', 'reading', 'vi'].every(field => text(value[field]));

function validateSeed(seed) {
  const { lesson, questions } = seed ?? {};
  const prefix = lessonIdFormat.exec(lesson?.id)?.[1];
  if (!prefix) throw new Error('Seed must identify a lesson with a k, v, g or r ID such as k1.');

  const { id } = lesson;
  const isReading = prefix === 'r';
  const lessonFields = ['title', 'topic', 'japanese', 'reading', 'meaning', 'detail'];
  if (!lessonFields.every(field => text(lesson[field]))
    || lesson.level !== 'N5' || lesson.skill !== skillsByPrefix[prefix]
    || !Array.isArray(lesson.examples) || (!isReading && !lesson.examples.length)
    || !lesson.examples.every(isPhrase)) {
    throw new Error(`Seed must contain the complete N5 ${id} lesson and its examples.`);
  }
  if (lesson.words !== undefined && (!Array.isArray(lesson.words) || !lesson.words.length || !lesson.words.every(isPhrase))) {
    throw new Error(`The word list of ${id} needs jp, reading and vi for every word.`);
  }
  if (isReading ? !text(lesson.passage) : lesson.passage !== undefined) {
    throw new Error(`Only reading lessons have a passage, and it cannot be empty: ${id}.`);
  }
  if (!Array.isArray(questions) || questions.length < 3) {
    throw new Error(`Seed must contain at least three ${id} questions.`);
  }
  const questionIds = new Set();
  for (const [index, question] of questions.entries()) {
    if (!text(question?.id) || !question.id.startsWith(`${id}-`) || questionIds.has(question.id)
      || question.lessonId !== id || question.position !== index + 1
      || question.level !== lesson.level || question.skill !== lesson.skill || question.topic !== lesson.topic
      || !text(question.prompt) || !text(question.explanation)
      || !Array.isArray(question.options) || question.options.length !== 4
      || !question.options.every(text) || new Set(question.options).size !== question.options.length
      || !Number.isInteger(question.answer) || question.answer < 0 || question.answer >= question.options.length) {
      throw new Error(`Invalid question, position, options or answer in seed: ${id} question ${index + 1}.`);
    }
    questionIds.add(question.id);
  }
}

// Every file in seeds/ is one lesson, so adding a lesson needs no code change.
function readSeeds() {
  return readdirSync(seedsDirectory).filter(name => name.endsWith('.json')).sort().map(name => {
    const seed = JSON.parse(readFileSync(new URL(name, seedsDirectory), 'utf8'));
    if (`${seed?.lesson?.id}.json` !== name) throw new Error(`Seed ${name} must contain lesson ${name.slice(0, -5)}.`);
    return seed;
  });
}

export function seedDatabase(db, seed) {
  const seeds = seed === undefined ? readSeeds() : [seed];
  seeds.forEach(validateSeed);
  const saveLesson = db.prepare(`INSERT INTO lessons
    (id, title, skill, level, topic, japanese, reading, meaning, detail, examples_json, passage, words_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title, skill = excluded.skill, level = excluded.level,
      topic = excluded.topic, japanese = excluded.japanese, reading = excluded.reading,
      meaning = excluded.meaning, detail = excluded.detail, examples_json = excluded.examples_json,
      passage = excluded.passage, words_json = excluded.words_json`);
  const removeQuestions = db.prepare('DELETE FROM questions WHERE lesson_id = ?');
  const saveQuestion = db.prepare(`INSERT INTO questions
    (id, lesson_id, position, prompt, options_json, answer, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  return transaction(db, () => seeds.map(({ lesson, questions }) => {
    saveLesson.run(lesson.id, lesson.title, lesson.skill, lesson.level, lesson.topic,
      lesson.japanese, lesson.reading, lesson.meaning, lesson.detail, JSON.stringify(lesson.examples),
      lesson.passage ?? null, lesson.words ? JSON.stringify(lesson.words) : null);
    // Replace the whole set so renamed, reordered or removed questions leave nothing behind.
    removeQuestions.run(lesson.id);
    questions.forEach(question => {
      saveQuestion.run(question.id, question.lessonId, question.position, question.prompt,
        JSON.stringify(question.options), question.answer, question.explanation);
    });
    return { lessonId: lesson.id, questionCount: questions.length };
  }));
}
