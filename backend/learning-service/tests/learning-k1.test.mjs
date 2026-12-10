import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { openDatabase, migrateDatabase, seedDatabase } from '../src/database.mjs';
import { createLearningServer } from '../src/server.mjs';

const contracts = new URL('../../../shared/api-contracts/learning-k1/', import.meta.url);
const fixture = async name => JSON.parse(await readFile(new URL(name, contracts), 'utf8'));
const runFile = promisify(execFile);

async function context(t, { seed = true, serve = false } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'kotoba-learning-k1-'));
  const path = join(directory, 'nested', 'learning.sqlite');
  let db;
  let server;
  t.after(async () => {
    if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    db?.close();
    await rm(directory, { recursive: true, force: true });
  });
  db = openDatabase(path);
  migrateDatabase(db);
  if (seed) seedDatabase(db);
  let base;
  if (serve) {
    server = createLearningServer(db);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen({ host: '127.0.0.1', port: 0 }, resolve);
    });
    base = `http://127.0.0.1:${server.address().port}`;
  }
  return {
    get db() { return db; },
    base,
    reopen() {
      db.close();
      db = undefined;
      db = openDatabase(path);
      return db;
    },
  };
}

async function jsonResponse(base, path, status = 200) {
  const response = await fetch(`${base}${path}`);
  assert.equal(response.status, status, path);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json;\s*charset=utf-?8$/i, path);
  return response.json();
}

function counts(db) {
  return {
    lessons: db.prepare('SELECT COUNT(*) AS count FROM lessons').get().count,
    questions: db.prepare('SELECT COUNT(*) AS count FROM questions').get().count,
  };
}

test('HTTP lesson and ordered questions exactly match the shared k1 contracts', async t => {
  const app = await context(t, { serve: true });
  const expectedLesson = await fixture('lesson.json');
  const expectedQuestions = await fixture('questions.json');
  const lesson = await jsonResponse(app.base, '/api/lessons/k1');
  const questions = await jsonResponse(app.base, '/api/lessons/k1/questions');
  assert.deepEqual(lesson, expectedLesson);
  assert.deepEqual(questions, expectedQuestions);
  assert.equal(lesson.id, 'k1');
  assert.equal(lesson.level, 'N5');
  assert.equal(questions.length, 4);
  assert.equal(new Set(questions.map(question => question.id)).size, 4);
  for (const question of questions) {
    assert.equal(question.lessonId, lesson.id);
    assert.equal(question.level, lesson.level);
    assert.equal(question.skill, lesson.skill);
    assert.equal(question.topic, lesson.topic);
    assert.ok(Array.isArray(question.options) && question.options.length >= 2);
    assert.ok(question.options.every(option => typeof option === 'string' && option.trim()));
    assert.ok(Number.isInteger(question.answer) && question.answer >= 0 && question.answer < question.options.length);
    assert.ok(question.explanation.trim());
  }
});

test('both lesson routes return the same explicit 404 contract for unseeded IDs', async t => {
  const app = await context(t, { serve: true });
  const template = await fixture('not-found.json');
  for (const id of ['unknown', 'unknown-lesson', 'k2']) {
    const expected = { ...template, error: { ...template.error, lessonId: id } };
    assert.equal(expected.error.code, 'LESSON_NOT_FOUND');
    assert.equal(expected.error.message, 'Không tìm thấy bài học.');
    assert.deepEqual(await jsonResponse(app.base, `/api/lessons/${id}`, 404), expected);
    assert.deepEqual(await jsonResponse(app.base, `/api/lessons/${id}/questions`, 404), expected);
  }
});

test('versioned migrations and repeated seeding retain one lesson and four questions after reopen', async t => {
  const app = await context(t, { seed: false });
  migrateDatabase(app.db);
  seedDatabase(app.db);
  seedDatabase(app.db);
  assert.deepEqual(counts(app.db), { lessons: 1, questions: 4 });
  app.reopen();
  assert.equal(app.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  migrateDatabase(app.db);
  seedDatabase(app.db);
  assert.deepEqual(counts(app.db), { lessons: 1, questions: 4 });
  const lesson = await fixture('lesson.json');
  const questions = await fixture('questions.json');
  const storedLesson = app.db.prepare('SELECT * FROM lessons WHERE id = ?').get('k1');
  assert.equal(storedLesson.title, lesson.title);
  assert.equal(storedLesson.japanese, lesson.japanese);
  assert.equal(storedLesson.reading, lesson.reading);
  assert.equal(storedLesson.meaning, lesson.meaning);
  assert.equal(storedLesson.detail, lesson.detail);
  assert.deepEqual(JSON.parse(storedLesson.examples_json), lesson.examples);
  const rows = app.db.prepare('SELECT * FROM questions WHERE lesson_id = ? ORDER BY position ASC').all('k1');
  assert.deepEqual(rows.map(row => row.id), questions.map(question => question.id));
  rows.forEach((row, index) => {
    assert.equal(row.prompt, questions[index].prompt);
    assert.deepEqual(JSON.parse(row.options_json), questions[index].options);
    assert.equal(row.answer, questions[index].answer);
    assert.equal(row.explanation, questions[index].explanation);
  });
});

test('question storage enforces lesson references and unique positions within a lesson', async t => {
  const { db } = await context(t);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  const insert = db.prepare('INSERT INTO questions (id, lesson_id, position, prompt, options_json, answer, explanation) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const position = db.prepare('SELECT position FROM questions WHERE lesson_id = ? ORDER BY position LIMIT 1').get('k1').position;
  assert.throws(() => insert.run('missing-parent', 'not-seeded', 100, 'Câu hỏi?', '["A","B"]', 0, 'Giải thích.'));
  assert.throws(() => insert.run('duplicate-position', 'k1', position, 'Câu hỏi?', '["A","B"]', 0, 'Giải thích.'));
  assert.deepEqual(counts(db), { lessons: 1, questions: 4 });
});

test('question storage rejects invalid option arrays and non-integer or out-of-range answers', async t => {
  const { db } = await context(t);
  const insert = db.prepare('INSERT INTO questions (id, lesson_id, position, prompt, options_json, answer, explanation) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const invalid = [
    ['["A","B"]', -1], ['["A","B"]', 2], ['["A","B"]', 0.5],
    ['[]', 0], ['{}', 0], ['null', 0], ['"A"', 0],
    ['["A",3]', 0], ['["A",null]', 0], ['["A",{}]', 0], ['broken-json', 0],
  ];
  invalid.forEach(([options, answer], index) => {
    assert.throws(() => insert.run(`invalid-${index}`, 'k1', 100 + index, 'Câu hỏi?', options, answer, 'Giải thích.'), undefined, `${options}; answer=${answer}`);
  });
  assert.deepEqual(counts(db), { lessons: 1, questions: 4 });
  insert.run('valid-independent-question', 'k1', 200, 'Câu hợp lệ?', '["A","B","C"]', 2, 'Chọn C.');
  const valid = db.prepare('SELECT answer, options_json FROM questions WHERE id = ?').get('valid-independent-question');
  assert.equal(valid.answer, 2);
  assert.deepEqual(JSON.parse(valid.options_json), ['A', 'B', 'C']);
});

test('HTTP reads changed SQLite content and question position rather than returning hardcoded seed data', async t => {
  const app = await context(t, { serve: true });
  const originalLesson = await fixture('lesson.json');
  const originalQuestions = await fixture('questions.json');
  app.db.prepare('UPDATE lessons SET detail = ? WHERE id = ?').run('Nội dung đã cập nhật trong SQLite.', 'k1');
  app.db.prepare('UPDATE questions SET prompt = ?, options_json = ?, answer = ?, explanation = ? WHERE id = ?')
    .run('Câu hỏi đã cập nhật trong SQLite?', '["Một","Hai","Ba"]', 2, 'Giải thích lấy từ SQLite.', originalQuestions[0].id);
  app.db.prepare('UPDATE questions SET position = position + 1000 WHERE lesson_id = ?').run('k1');
  const reversed = [...originalQuestions].reverse();
  const move = app.db.prepare('UPDATE questions SET position = ? WHERE id = ?');
  reversed.forEach((question, index) => move.run(index + 1, question.id));
  const lesson = await jsonResponse(app.base, '/api/lessons/k1');
  assert.deepEqual(lesson, { ...originalLesson, detail: 'Nội dung đã cập nhật trong SQLite.' });
  const questions = await jsonResponse(app.base, '/api/lessons/k1/questions');
  const expected = reversed.map(question => question.id === originalQuestions[0].id ? {
    ...question, prompt: 'Câu hỏi đã cập nhật trong SQLite?', options: ['Một', 'Hai', 'Ba'], answer: 2,
    explanation: 'Giải thích lấy từ SQLite.',
  } : question);
  assert.deepEqual(questions, expected);
});

test('invalid seeds are rejected before existing lesson and question data can change', async t => {
  const { db } = await context(t);
  const source = { lesson: await fixture('lesson.json'), questions: await fixture('questions.json') };
  const snapshot = () => ({
    lessons: db.prepare('SELECT * FROM lessons ORDER BY id').all(),
    questions: db.prepare('SELECT * FROM questions ORDER BY id').all(),
  });
  const before = snapshot();
  for (const alter of [
    seed => { seed.questions[1].answer = -1; },
    seed => { seed.questions[1].answer = seed.questions[1].options.length; },
    seed => { seed.questions[1].answer = 0.5; },
    seed => { seed.questions[1].options = { A: 'Lựa chọn' }; },
    seed => { seed.questions[1].options[0] = 3; },
    seed => { seed.questions[1].lessonId = 'k2'; },
    seed => { seed.questions.reverse(); },
    seed => { delete seed.questions[1].explanation; },
  ]) {
    const invalid = structuredClone(source);
    invalid.lesson.title = 'Không được ghi thay đổi này';
    alter(invalid);
    assert.throws(() => seedDatabase(db, invalid));
    assert.deepEqual(snapshot(), before);
  }
});

test('a seed database failure rolls back earlier lesson and question upserts', async t => {
  const { db } = await context(t);
  const source = { lesson: await fixture('lesson.json'), questions: await fixture('questions.json') };
  const beforeLesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get('k1');
  const beforeQuestions = db.prepare('SELECT * FROM questions ORDER BY position').all();
  const changed = structuredClone(source);
  changed.lesson.title = 'Tiêu đề phải được rollback';
  changed.questions[0].prompt = 'Câu hỏi phải được rollback';
  db.exec(`CREATE TEMP TRIGGER reject_third_seed_question BEFORE INSERT ON questions
    WHEN NEW.id = 'k1-sunday'
    BEGIN SELECT RAISE(ABORT, 'Test failure after earlier upserts'); END;`);
  assert.throws(() => seedDatabase(db, changed), /Test failure after earlier upserts/);
  assert.deepEqual(db.prepare('SELECT * FROM lessons WHERE id = ?').get('k1'), beforeLesson);
  assert.deepEqual(db.prepare('SELECT * FROM questions ORDER BY position').all(), beforeQuestions);
  db.exec('DROP TRIGGER reject_third_seed_question');
  assert.doesNotThrow(() => seedDatabase(db, source));
  assert.deepEqual(counts(db), { lessons: 1, questions: 4 });
});

async function within(promise, milliseconds, message) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

test('documented CLI commands migrate, seed twice, serve HTTP and stop cleanly', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'kotoba-learning-cli-'));
  const path = join(directory, 'nested', 'cli.sqlite');
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const env = { ...process.env, LEARNING_DB_PATH: path, HOST: '127.0.0.1', PORT: '0' };
  let child;
  let exited;
  t.after(async () => {
    try {
      if (child && child.exitCode === null && child.signalCode === null) {
        child.kill('SIGTERM');
        try { await within(exited, 5000, 'CLI did not stop after SIGTERM'); }
        catch { child.kill('SIGKILL'); await exited; }
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
  const migration = await runFile(process.execPath, [cli, 'migrate'], { env });
  assert.match(migration.stdout, /Applied:|up to date/);
  for (let i = 0; i < 2; i += 1) {
    const seeded = await runFile(process.execPath, [cli, 'seed'], { env });
    assert.match(seeded.stdout, /Seeded lesson k1: 4 questions/);
  }
  child = spawn(process.execPath, [cli, 'serve'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  exited = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  let stdout = '';
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk.toString(); });
  const ready = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => reject(new Error(`CLI exited before ready: ${code}/${signal}\n${stderr}`)));
    child.stdout.on('data', chunk => {
      stdout += chunk.toString();
      const url = /Learning API:\s+(http:\/\/127\.0\.0\.1:\d+)/.exec(stdout)?.[1];
      if (url) resolve(url);
    });
  });
  const base = await within(ready, 10000, 'CLI did not print its listening URL');
  assert.deepEqual(await jsonResponse(base, '/api/lessons/k1'), await fixture('lesson.json'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/k1/questions'), await fixture('questions.json'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/unknown', 404), await fixture('not-found.json'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/unknown/questions', 404), await fixture('not-found.json'));
  child.kill('SIGTERM');
  assert.deepEqual(await within(exited, 5000, 'CLI did not stop after SIGTERM'), { code: 0, signal: null });
  const reopened = openDatabase(path);
  try {
    assert.deepEqual(counts(reopened), { lessons: 1, questions: 4 });
    assert.equal(reopened.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  } finally {
    reopened.close();
  }
});
