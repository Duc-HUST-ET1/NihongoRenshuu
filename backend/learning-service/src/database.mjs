import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const defaultDatabasePath = fileURLToPath(new URL('../data/learning.sqlite', import.meta.url));
const migrationsDirectory = new URL('../migrations/', import.meta.url);
const seedRequirements = new Map([
  ['k1', {
    skill: 'Kanji',
    questionIds: ['k1-meaning', 'k1-reading', 'k1-sunday', 'k1-example'],
  }],
  ['v1', {
    skill: 'Từ vựng',
    topic: 'Đồ ăn',
    exampleCount: 1,
    questionIds: ['v1-reading', 'v1-meaning', 'v1-request', 'v1-complete'],
    answers: [0, 1, 2, 3],
  }],
  ['g1', {
    skill: 'Ngữ pháp',
    topic: 'Yêu cầu',
    exampleCount: 1,
    questionIds: ['g1-meaning', 'g1-form', 'g1-write', 'g1-request'],
    answers: [0, 1, 2, 3],
  }],
  ['k2', {
    skill: 'Kanji',
    topic: 'Đời sống',
    japanese: '食',
    exampleCount: 1,
    questionIds: ['k2-meaning', 'k2-reading', 'k2-breakfast', 'k2-complete'],
    optionCount: 4,
    answers: [0, 1, 2, 3],
  }],
  ['r1', {
    skill: 'Đọc hiểu',
    topic: 'Thông báo',
    japanese: '図書館のお知らせ',
    exampleCount: 0,
    requiresPassage: true,
    questionIds: ['r1-closed-days', 'r1-opening-time', 'r1-closing-time'],
    optionCount: 4,
    answers: [0, 1, 2],
  }],
]);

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

function validateSeed(seed) {
  const { lesson, questions } = seed ?? {};
  const requirements = seedRequirements.get(lesson?.id);
  if (!requirements) throw new Error('Seed must identify a supported lesson.');

  const lessonFields = ['id', 'title', 'skill', 'level', 'topic', 'japanese', 'reading', 'meaning', 'detail'];
  if (!lessonFields.every(field => text(lesson[field]))
    || lesson.level !== 'N5' || lesson.skill !== requirements.skill
    || (requirements.topic !== undefined && lesson.topic !== requirements.topic)
    || (requirements.japanese !== undefined && lesson.japanese !== requirements.japanese)
    || !Array.isArray(lesson.examples)
    || (requirements.exampleCount === undefined ? lesson.examples.length === 0 : lesson.examples.length !== requirements.exampleCount)
    || !lesson.examples.every(example => example && ['jp', 'reading', 'vi'].every(field => text(example[field])))) {
    throw new Error(`Seed must contain the complete N5 ${lesson.id} lesson and its examples.`);
  }
  if ((requirements.requiresPassage || lesson.passage !== undefined) && !text(lesson.passage)) {
    throw new Error(`Seed must contain a valid reading passage for ${lesson.id}.`);
  }
  const { questionIds, optionCount, answers } = requirements;
  if (!Array.isArray(questions) || questions.length !== questionIds.length) {
    throw new Error(`Seed must contain exactly ${questionIds.length} ${lesson.id} questions.`);
  }
  for (const [index, question] of questions.entries()) {
    if (!question || question.id !== questionIds[index] || question.lessonId !== lesson.id
      || question.level !== lesson.level || question.skill !== lesson.skill || question.topic !== lesson.topic
      || !text(question.prompt) || !text(question.explanation)
      || !Array.isArray(question.options) || question.options.length < 2
      || (optionCount !== undefined && question.options.length !== optionCount)
      || !question.options.every(text) || new Set(question.options).size !== question.options.length
      || !Number.isInteger(question.answer) || question.answer < 0 || question.answer >= question.options.length) {
      throw new Error(`Invalid question, order, options or answer in seed: ${questionIds[index]}.`);
    }
    if (answers && (question.position !== index + 1 || question.answer !== answers[index])) {
      throw new Error(`Invalid position or answer in seed: ${question.id}. Expected position ${index + 1} and answer ${answers[index]}.`);
    }
  }
}

export function seedDatabase(db, seed) {
  const seeds = seed === undefined
    ? [...seedRequirements.keys()].map(id => {
      const file = new URL(`../seeds/${id}.json`, import.meta.url);
      const content = JSON.parse(readFileSync(file, 'utf8'));
      if (content?.lesson?.id !== id) throw new Error(`Seed ${id}.json must contain lesson ${id}.`);
      return content;
    })
    : [seed];
  seeds.forEach(validateSeed);
  const saveLesson = db.prepare(`INSERT INTO lessons
    (id, title, skill, level, topic, japanese, reading, meaning, detail, examples_json, passage)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title, skill = excluded.skill, level = excluded.level,
      topic = excluded.topic, japanese = excluded.japanese, reading = excluded.reading,
      meaning = excluded.meaning, detail = excluded.detail, examples_json = excluded.examples_json,
      passage = excluded.passage`);
  const saveQuestion = db.prepare(`INSERT INTO questions
    (id, lesson_id, position, prompt, options_json, answer, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      lesson_id = excluded.lesson_id, position = excluded.position, prompt = excluded.prompt,
      options_json = excluded.options_json, answer = excluded.answer, explanation = excluded.explanation`);
  return transaction(db, () => seeds.map(({ lesson, questions }) => {
    saveLesson.run(lesson.id, lesson.title, lesson.skill, lesson.level, lesson.topic,
      lesson.japanese, lesson.reading, lesson.meaning, lesson.detail, JSON.stringify(lesson.examples),
      lesson.passage ?? null);
    questions.forEach((question, index) => {
      saveQuestion.run(question.id, question.lessonId, index + 1, question.prompt,
        JSON.stringify(question.options), question.answer, question.explanation);
    });
    return { lessonId: lesson.id, questionCount: questions.length };
  }));
}
