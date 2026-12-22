import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const defaultDatabasePath = fileURLToPath(new URL('../data/listening.sqlite', import.meta.url));
const migrationsDirectory = new URL('../migrations/', import.meta.url);
const seedFile = new URL('../seeds/l1.json', import.meta.url);
const questionIds = ['l1-audio-order', 'l1-audio-place', 'l1-audio-price'];
const answers = [0, 1, 2];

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

const text = value => typeof value === 'string' && value.trim().length > 0;

function validateSeed({ lesson, questions }) {
  const lessonFields = ['title', 'topic', 'japanese', 'reading', 'meaning', 'detail'];
  if (lesson?.id !== 'l1' || lesson.level !== 'N5' || lesson.skill !== 'Nghe hiểu'
    || !lessonFields.every(field => text(lesson[field]))
    || !Array.isArray(lesson.examples) || lesson.examples.length !== 0) {
    throw new Error('Seed must contain the complete l1 listening lesson.');
  }
  const { audioPath, transcript } = lesson.listening ?? {};
  if (typeof audioPath !== 'string' || !/^\/audio\/(?:[a-z\d_-]+\/)*[a-z\d_-]+\.(?:wav|mp3|ogg|m4a|webm)$/i.test(audioPath)
    || !Array.isArray(transcript) || !transcript.length
    || !transcript.every(line => line && text(line.speaker) && text(line.text))) {
    throw new Error('Seed must contain a valid audio path and transcript for l1.');
  }
  if (!Array.isArray(questions) || questions.length !== questionIds.length) {
    throw new Error('Seed must contain exactly three l1 questions.');
  }
  for (const [index, question] of questions.entries()) {
    if (!question || question.id !== questionIds[index] || question.lessonId !== lesson.id
      || question.position !== index + 1 || question.answer !== answers[index]
      || question.level !== lesson.level || question.skill !== lesson.skill || question.topic !== lesson.topic
      || !text(question.prompt) || !text(question.explanation)
      || !Array.isArray(question.options) || question.options.length !== 4
      || !question.options.every(text) || new Set(question.options).size !== question.options.length) {
      throw new Error(`Invalid question, order, options or answer in seed: ${questionIds[index]}.`);
    }
  }
}

export function seedDatabase(db, seed = JSON.parse(readFileSync(seedFile, 'utf8'))) {
  validateSeed(seed);
  const { lesson, questions } = seed;
  const saveLesson = db.prepare(`INSERT INTO lessons
    (id, title, skill, level, topic, japanese, reading, meaning, detail, examples_json, listening_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title, skill = excluded.skill, level = excluded.level, topic = excluded.topic,
      japanese = excluded.japanese, reading = excluded.reading, meaning = excluded.meaning,
      detail = excluded.detail, examples_json = excluded.examples_json, listening_json = excluded.listening_json`);
  const saveQuestion = db.prepare(`INSERT INTO questions
    (id, lesson_id, position, prompt, options_json, answer, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      lesson_id = excluded.lesson_id, position = excluded.position, prompt = excluded.prompt,
      options_json = excluded.options_json, answer = excluded.answer, explanation = excluded.explanation`);
  return transaction(db, () => {
    saveLesson.run(lesson.id, lesson.title, lesson.skill, lesson.level, lesson.topic,
      lesson.japanese, lesson.reading, lesson.meaning, lesson.detail,
      JSON.stringify(lesson.examples), JSON.stringify(lesson.listening));
    for (const question of questions) {
      saveQuestion.run(question.id, question.lessonId, question.position, question.prompt,
        JSON.stringify(question.options), question.answer, question.explanation);
    }
    return { lessonId: lesson.id, questionCount: questions.length };
  });
}
