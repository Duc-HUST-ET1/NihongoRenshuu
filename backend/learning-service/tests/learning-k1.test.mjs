import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { openDatabase, migrateDatabase, seedDatabase } from '../src/database.mjs';
import { createLearningServer } from '../src/server.mjs';

const contracts = new URL('../../../shared/api-contracts/', import.meta.url);
const fixture = async (name, id = 'k1') => JSON.parse(await readFile(new URL(`learning-${id}/${name}`, contracts), 'utf8'));
const mixedFixture = async name => JSON.parse(await readFile(new URL(`practice-n5-mixed/${name}`, contracts), 'utf8'));
const seedFixture = async id => JSON.parse(await readFile(new URL(`../seeds/${id}.json`, import.meta.url), 'utf8'));
const runFile = promisify(execFile);

async function context(t, { seed = true, serve = false, migrate = true } = {}) {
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
  if (migrate) migrateDatabase(db);
  if (seed) seedDatabase(db);
  async function start() {
    server = createLearningServer(db);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen({ host: '127.0.0.1', port: 0 }, resolve);
    });
    return `http://127.0.0.1:${server.address().port}`;
  }
  return {
    get db() { return db; },
    base: serve ? await start() : undefined,
    start,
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

function questionCounts(db) {
  const rows = db.prepare(`SELECT l.id, COUNT(q.id) AS count FROM lessons l
    LEFT JOIN questions q ON q.lesson_id = l.id GROUP BY l.id`).all();
  return Object.fromEntries(rows.map(({ id, count }) => [id, count]));
}

// Read from seeds/ so that adding a lesson needs no test change either. k2 comes before k10.
const seeds = await Promise.all((await readdir(new URL('../seeds/', import.meta.url))).map(name => name.slice(0, -5))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(seedFixture));
const seededCounts = Object.fromEntries(seeds.map(({ lesson, questions }) => [lesson.id, questions.length]));

test('N5 lesson list matches all seeded lesson summaries and question counts', async t => {
  const { base } = await context(t, { serve: true });
  const expected = seeds.map(({ lesson: { detail, examples, passage, words, ...summary }, questions }) =>
    ({ ...summary, questionCount: questions.length }));
  assert.deepEqual(await jsonResponse(base, '/api/lessons?level=N5'), expected);
});

test('N5 lesson list reflects SQLite updates, includes lessons with no questions and excludes other levels', async t => {
  const { base, db } = await context(t, { serve: true });
  const copy = db.prepare(`INSERT INTO lessons
    (id, title, skill, level, topic, japanese, reading, meaning, detail, examples_json)
    SELECT ?, ?, skill, ?, topic, japanese, reading, meaning, detail, examples_json
    FROM lessons WHERE id = 'k1'`);
  copy.run('empty-n5', 'Bài N5 không có câu hỏi', 'N5');
  copy.run('empty-n4', 'Bài N4 không có câu hỏi', 'N4');
  db.prepare("UPDATE lessons SET title = ? WHERE id = 'v1'").run('Tiêu đề đã sửa trong SQLite');
  db.prepare("DELETE FROM questions WHERE id = 'v1-reading'").run();
  const rows = await jsonResponse(base, '/api/lessons?level=N5');
  assert.deepEqual(Object.fromEntries(rows.map(({ id, questionCount }) => [id, questionCount])),
    { ...seededCounts, 'empty-n5': 0, v1: seededCounts.v1 - 1 });
  assert.equal(rows.find(({ id }) => id === 'v1').title, 'Tiêu đề đã sửa trong SQLite');
});

test('lesson list returns an empty array or existing JSON errors as appropriate', async t => {
  const { base } = await context(t, { seed: false, serve: true });
  assert.deepEqual(await jsonResponse(base, '/api/lessons?level=N5'), []);
  for (const path of ['/api/lessons', '/api/lessons?level=N4', '/api/lessons?level=N5&level=N5']) {
    const body = await jsonResponse(base, path, 400);
    assert.equal(body.error.code, 'INVALID_REQUEST');
  }
  const response = await fetch(`${base}/api/lessons?level=N5`, { method: 'POST' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
  assert.equal((await response.json()).error.code, 'METHOD_NOT_ALLOWED');
});

const mixedPath = '/api/practice/n5-mixed';
const mixedOrder = ['Kanji', 'Từ vựng', 'Ngữ pháp'].flatMap(skill => Array(4).fill(skill));

test('N5 mixed practice draws four questions per skill from different lessons, and a new set each time', async t => {
  const { base, db } = await context(t, { serve: true });
  const seeded = new Map(seeds.flatMap(({ questions }) => questions.map(({ position, ...question }) => [question.id, question])));
  const sets = [];
  for (let i = 0; i < 5; i += 1) {
    const questions = await jsonResponse(base, mixedPath);
    assert.deepEqual(questions.map(question => question.skill), mixedOrder);
    assert.equal(new Set(questions.map(question => question.lessonId)).size, 12);
    for (const question of questions) assert.deepEqual(question, seeded.get(question.id));
    sets.push(questions.map(question => question.id).join());
  }
  assert.ok(new Set(sets).size > 1, 'Five draws returned the same set.');

  db.prepare('UPDATE questions SET prompt = ?').run('Câu hỏi đã cập nhật trong SQLite.');
  assert.ok((await jsonResponse(base, mixedPath)).every(question => question.prompt === 'Câu hỏi đã cập nhật trong SQLite.'));

  const response = await fetch(`${base}${mixedPath}`, { method: 'POST' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
});

test('N5 mixed practice repeats a lesson only when needed and returns a retryable 503 when a skill runs short', async t => {
  const { base, db } = await context(t, { serve: true });
  const keepLessons = (prefix, ...ids) => db.prepare(`DELETE FROM lessons WHERE id LIKE ? AND id NOT IN (${ids.map(() => '?').join()})`).run(`${prefix}%`, ...ids);
  keepLessons('k', 'k1', 'k2');
  const kanji = (await jsonResponse(base, mixedPath)).slice(0, 4);
  assert.deepEqual(new Set(kanji.slice(0, 2).map(question => question.lessonId)), new Set(['k1', 'k2']));
  assert.equal(new Set(kanji.map(question => question.id)).size, 4);

  keepLessons('k', 'k1');
  assert.equal((await jsonResponse(base, mixedPath)).length, 12);
  db.prepare("DELETE FROM questions WHERE id = 'k1-meaning'").run();
  assert.deepEqual(await jsonResponse(base, mixedPath, 503), await mixedFixture('unavailable.json'));
  seedDatabase(db, await seedFixture('k1'));
  db.exec("UPDATE lessons SET level = 'N4' WHERE id = 'k1'");
  assert.deepEqual(await jsonResponse(base, mixedPath, 503), await mixedFixture('unavailable.json'));
});

test('a word list is served only for lessons that have one and is checked when seeding', async t => {
  const { base, db } = await context(t, { serve: true });
  const seed = await seedFixture('k5');
  assert.deepEqual((await jsonResponse(base, '/api/lessons/k5')).words, seed.lesson.words);
  assert.equal(Object.hasOwn(await jsonResponse(base, '/api/lessons/k1'), 'words'), false);
  for (const words of [[], 'words', [{ jp: '一', reading: 'いち' }], [null]]) {
    assert.throws(() => seedDatabase(db, { ...seed, lesson: { ...seed.lesson, words } }), /word list of k5/);
  }
});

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

test('both v1 routes match the shared contracts and read question metadata from the lesson', async t => {
  const { db, base } = await context(t, { serve: true });
  const lesson = await fixture('lesson.json', 'v1');
  const questions = await fixture('questions.json', 'v1');
  assert.deepEqual(await jsonResponse(base, '/api/lessons/v1'), lesson);
  assert.deepEqual(await jsonResponse(base, '/api/lessons/v1/questions'), questions);

  db.prepare('UPDATE lessons SET topic = ? WHERE id = ?').run('Đồ uống', 'v1');
  assert.deepEqual(await jsonResponse(base, '/api/lessons/v1/questions'),
    questions.map(question => ({ ...question, topic: 'Đồ uống' })));
});

test('both g1 routes match the shared contracts with the reviewed g1-form choice and explanation', async t => {
  const { base } = await context(t, { serve: true });
  assert.deepEqual(await jsonResponse(base, '/api/lessons/g1'), await fixture('lesson.json', 'g1'));
  const questions = await jsonResponse(base, '/api/lessons/g1/questions');
  assert.deepEqual(questions, await fixture('questions.json', 'g1'));
  const form = questions[1];
  assert.equal(form.id, 'g1-form');
  assert.equal(form.options[3], 'Thể từ điển + ことができる');
  assert.equal(form.explanation, 'Dùng động từ ở thể て + ください để lịch sự yêu cầu hoặc nhờ ai đó làm một việc.');
  assert.equal(form.answer, 1);
  assert.equal(form.options[form.answer], 'Thể て + ください');
});

test('both k2 routes match the shared contracts and the reviewed answers in order', async t => {
  const { base } = await context(t, { serve: true });
  assert.deepEqual(await jsonResponse(base, '/api/lessons/k2'), await fixture('lesson.json', 'k2'));
  const questions = await jsonResponse(base, '/api/lessons/k2/questions');
  assert.deepEqual(questions, await fixture('questions.json', 'k2'));
  assert.deepEqual(questions.map(({ id, answer, options }) => [id, answer, options[answer], options.length]), [
    ['k2-meaning', 0, 'Ăn, thức ăn', 4],
    ['k2-reading', 1, 'たべる', 4],
    ['k2-breakfast', 2, 'Tôi ăn sáng.', 4],
    ['k2-complete', 3, '食べます', 4],
  ]);
});

test('r1 reads the shared passage and three ordered questions from SQLite', async t => {
  const { db, base } = await context(t, { serve: true });
  const lesson = await fixture('lesson.json', 'r1');
  const questions = await jsonResponse(base, '/api/lessons/r1/questions');
  assert.deepEqual(await jsonResponse(base, '/api/lessons/r1'), lesson);
  assert.deepEqual(questions, await fixture('questions.json', 'r1'));
  assert.deepEqual(questions.map(({ id, answer, options }) => [id, options[answer], new Set(options).size]), [
    ['r1-closed-days', '土曜日と日曜日', 4],
    ['r1-opening-time', '午前９時', 4],
    ['r1-closing-time', '午後５時', 4],
  ]);

  const passage = '今日、図書館は午前１０時から開いています。';
  db.prepare('UPDATE lessons SET passage = ? WHERE id = ?').run(passage, 'r1');
  assert.deepEqual(await jsonResponse(base, '/api/lessons/r1'), { ...lesson, passage });
  assert.deepEqual(await jsonResponse(base, '/api/lessons/r1/questions'), questions);
});

test('both Learning lesson routes return the same 404 for unknown IDs and l1', async t => {
  const app = await context(t, { serve: true });
  const template = await fixture('not-found.json');
  for (const id of ['unknown', 'unknown-lesson', 'l1']) {
    const expected = { ...template, error: { ...template.error, lessonId: id } };
    assert.equal(expected.error.code, 'LESSON_NOT_FOUND');
    assert.equal(expected.error.message, 'Không tìm thấy bài học.');
    assert.deepEqual(await jsonResponse(app.base, `/api/lessons/${id}`, 404), expected);
    assert.deepEqual(await jsonResponse(app.base, `/api/lessons/${id}/questions`, 404), expected);
  }
});

test('versioned migrations and repeated seeding retain per-lesson question counts after reopen', async t => {
  const app = await context(t, { seed: false });
  migrateDatabase(app.db);
  seedDatabase(app.db);
  seedDatabase(app.db);
  assert.deepEqual(questionCounts(app.db), seededCounts);
  app.reopen();
  assert.equal(app.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  migrateDatabase(app.db);
  seedDatabase(app.db);
  assert.deepEqual(questionCounts(app.db), seededCounts);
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

test('the passage migration upgrades the original schema and repeated seeding adds one r1', async t => {
  const app = await context(t, { seed: false, migrate: false });
  const initialMigration = '001_learning_content.sql';
  app.db.exec(await readFile(new URL(`../migrations/${initialMigration}`, import.meta.url), 'utf8'));
  app.db.exec('CREATE TABLE schema_migrations (version TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL) STRICT');
  app.db.prepare('INSERT INTO schema_migrations VALUES (?, ?)').run(initialMigration, new Date().toISOString());

  const lesson = await fixture('lesson.json');
  app.db.prepare('INSERT INTO lessons VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    lesson.id, lesson.title, lesson.skill, lesson.level, lesson.topic, lesson.japanese, lesson.reading,
    lesson.meaning, lesson.detail, JSON.stringify(lesson.examples));
  const question = (await fixture('questions.json'))[0];
  app.db.prepare('INSERT INTO questions VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    question.id, lesson.id, 1, question.prompt, JSON.stringify(question.options), question.answer, question.explanation);
  const oldLesson = app.db.prepare('SELECT * FROM lessons WHERE id = ?').get('k1');
  const oldQuestion = app.db.prepare('SELECT * FROM questions WHERE id = ?').get(question.id);

  app.reopen();
  assert.deepEqual(migrateDatabase(app.db), ['002_lesson_passage.sql', '003_lesson_listening.sql', '004_move_l1_to_listening.sql', '005_lesson_words.sql']);
  assert.deepEqual(migrateDatabase(app.db), []);
  assert.deepEqual({ ...app.db.prepare('SELECT * FROM lessons WHERE id = ?').get('k1') }, {
    ...oldLesson, passage: null, listening_json: null, words_json: null,
  });
  assert.deepEqual(app.db.prepare('SELECT * FROM questions WHERE id = ?').get(question.id), oldQuestion);

  for (let i = 0; i < 2; i += 1) {
    seedDatabase(app.db);
    assert.deepEqual(questionCounts(app.db), seededCounts);
  }
  const reading = await fixture('lesson.json', 'r1');
  assert.equal(app.db.prepare('SELECT passage FROM lessons WHERE id = ?').get('r1').passage, reading.passage);
  assert.deepEqual(app.db.prepare('SELECT position, answer FROM questions WHERE lesson_id = ? ORDER BY position').all('r1')
    .map(({ position, answer }) => [position, answer]), [[1, 0], [2, 1], [3, 2]]);
});

// Today's seeding code needs the newest schema, so this writes what Sprint 10 stored.
function saveOldLesson(db, lesson, questions) {
  db.prepare(`INSERT INTO lessons (id, title, skill, level, topic, japanese, reading, meaning, detail, examples_json, passage, listening_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(lesson.id, lesson.title, lesson.skill, lesson.level,
    lesson.topic, lesson.japanese, lesson.reading, lesson.meaning, lesson.detail, JSON.stringify(lesson.examples),
    lesson.passage ?? null, lesson.listening ? JSON.stringify(lesson.listening) : null);
  const insertQuestion = db.prepare('INSERT INTO questions VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const [index, question] of questions.entries()) {
    insertQuestion.run(question.id, lesson.id, index + 1, question.prompt, JSON.stringify(question.options),
      question.answer, question.explanation);
  }
}

test('a Sprint 10 Learning database drops l1 in place and keeps every other row', async t => {
  const app = await context(t, { seed: false, migrate: false });
  const { db } = app;
  db.exec('CREATE TABLE schema_migrations (version TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL) STRICT');
  const record = db.prepare('INSERT INTO schema_migrations VALUES (?, ?)');
  for (const version of ['001_learning_content.sql', '002_lesson_passage.sql', '003_lesson_listening.sql']) {
    db.exec(await readFile(new URL(`../migrations/${version}`, import.meta.url), 'utf8'));
    record.run(version, new Date().toISOString());
  }
  for (const { lesson, questions } of seeds) saveOldLesson(db, lesson, questions);
  db.prepare('UPDATE lessons SET passage = passage || ? WHERE id = ?').run('\n学習者のメモ。', 'r1');
  db.prepare('UPDATE questions SET explanation = ? WHERE id = ?').run('Giải thích lưu cục bộ.', 'k1-meaning');
  const snapshots = () => ({
    lessons: app.db.prepare('SELECT * FROM lessons ORDER BY id').all().filter(lesson => lesson.id !== 'l1').map(lesson => ({ ...lesson })),
    questions: app.db.prepare('SELECT * FROM questions ORDER BY id').all().filter(question => question.lesson_id !== 'l1'),
  });
  const otherRows = snapshots();

  const lesson = JSON.parse(await readFile(new URL('listening-l1/lesson.json', contracts), 'utf8'));
  const questions = JSON.parse(await readFile(new URL('listening-l1/questions.json', contracts), 'utf8'));
  saveOldLesson(db, lesson, questions);
  assert.equal(questionCounts(db).l1, 3);

  app.reopen();
  assert.deepEqual(migrateDatabase(app.db), ['004_move_l1_to_listening.sql', '005_lesson_words.sql']);
  assert.deepEqual(migrateDatabase(app.db), []);
  assert.deepEqual(snapshots(), { ...otherRows, lessons: otherRows.lessons.map(lesson => ({ ...lesson, words_json: null })) });
  assert.deepEqual(questionCounts(app.db), seededCounts);
  assert.equal(app.db.prepare('SELECT id FROM questions WHERE lesson_id = ?').all('l1').length, 0);
  assert.throws(() => seedDatabase(app.db, { lesson, questions }), /k, v, g or r ID/);

  const base = await app.start();
  const rows = await jsonResponse(base, '/api/lessons?level=N5');
  assert.deepEqual(rows.map(row => row.id), Object.keys(seededCounts));
  const template = await fixture('not-found.json');
  const expected = { ...template, error: { ...template.error, lessonId: 'l1' } };
  assert.deepEqual(await jsonResponse(base, '/api/lessons/l1', 404), expected);
  assert.deepEqual(await jsonResponse(base, '/api/lessons/l1/questions', 404), expected);
  assert.equal((await jsonResponse(base, '/api/lessons/k1/questions'))[0].explanation, 'Giải thích lưu cục bộ.');
});

test('repeated seeding in a database that already has only k1 adds the missing lessons without duplicates', async t => {
  const app = await context(t, { seed: false });
  seedDatabase(app.db, await seedFixture('k1'));
  assert.deepEqual(questionCounts(app.db), { k1: 4 });
  app.reopen();
  for (let i = 0; i < 2; i += 1) {
    seedDatabase(app.db);
    assert.deepEqual(questionCounts(app.db), seededCounts);
  }
  const rows = app.db.prepare('SELECT id, position, answer FROM questions WHERE lesson_id = ? ORDER BY position').all('v1');
  assert.deepEqual(rows.map(({ id, position, answer }) => [id, position, answer]), [
    ['v1-reading', 1, 0],
    ['v1-meaning', 2, 1],
    ['v1-request', 3, 2],
    ['v1-complete', 4, 3],
  ]);
});

test('repeated seeding in a database that already has k1 and v1 adds exactly one g1 with four ordered questions', async t => {
  const app = await context(t, { seed: false });
  seedDatabase(app.db, await seedFixture('k1'));
  seedDatabase(app.db, await seedFixture('v1'));
  assert.deepEqual(questionCounts(app.db), { k1: 4, v1: 4 });
  app.reopen();
  for (let i = 0; i < 2; i += 1) {
    seedDatabase(app.db);
    assert.deepEqual(questionCounts(app.db), seededCounts);
  }
  const rows = app.db.prepare('SELECT id, position, answer FROM questions WHERE lesson_id = ? ORDER BY position').all('g1');
  assert.deepEqual(rows.map(({ id, position, answer }) => [id, position, answer]), [
    ['g1-meaning', 1, 0],
    ['g1-form', 2, 1],
    ['g1-write', 3, 2],
    ['g1-request', 4, 3],
  ]);
});

test('seeding twice upgrades a database with k1, v1 and g1 and keeps one k2 with four questions', async t => {
  const { db, base } = await context(t, { seed: false, serve: true });
  for (const id of ['k1', 'v1', 'g1']) seedDatabase(db, await seedFixture(id));
  assert.deepEqual(questionCounts(db), { k1: 4, v1: 4, g1: 4 });
  const before = await jsonResponse(base, '/api/lessons?level=N5');
  assert.equal((await jsonResponse(base, '/api/lessons/k2', 404)).error.lessonId, 'k2');

  for (let i = 0; i < 2; i += 1) {
    seedDatabase(db);
    assert.deepEqual(questionCounts(db), seededCounts);
    const list = await jsonResponse(base, '/api/lessons?level=N5');
    assert.deepEqual(list.filter(lesson => ['g1', 'k1', 'v1'].includes(lesson.id)), before);
    assert.deepEqual(list.filter(lesson => lesson.id === 'k2').map(lesson => lesson.questionCount), [4]);
    assert.deepEqual(await jsonResponse(base, '/api/lessons/k2/questions'), await fixture('questions.json', 'k2'));
  }
});

test('question storage enforces lesson references and unique positions within a lesson', async t => {
  const { db } = await context(t);
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  const insert = db.prepare('INSERT INTO questions (id, lesson_id, position, prompt, options_json, answer, explanation) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const position = db.prepare('SELECT position FROM questions WHERE lesson_id = ? ORDER BY position LIMIT 1').get('k1').position;
  assert.throws(() => insert.run('missing-parent', 'not-seeded', 100, 'Câu hỏi?', '["A","B"]', 0, 'Giải thích.'));
  assert.throws(() => insert.run('duplicate-position', 'k1', position, 'Câu hỏi?', '["A","B"]', 0, 'Giải thích.'));
  assert.deepEqual(questionCounts(db), seededCounts);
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
  assert.deepEqual(questionCounts(db), seededCounts);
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
  const source = await seedFixture('k1');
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

for (const id of ['v1', 'g1', 'k2']) {
  test(`${id} validation rejects changed metadata, examples, position, order or answer`, async t => {
    const { db } = await context(t, { seed: false });
    const source = await seedFixture(id);
    const alterations = [
      seed => { seed.lesson.level = 'N4'; },
      seed => { seed.lesson.skill = 'Nghe hiểu'; },
      seed => { seed.lesson.topic = 'Khác'; },
      seed => { seed.questions[0].topic = 'Khác'; },
      seed => { seed.lesson.examples = []; },
      seed => { seed.lesson.passage = 'Đoạn đọc'; },
      seed => { seed.questions[1].id = seed.questions[0].id; },
      seed => { seed.questions[0].id = 'k9-other'; },
      seed => { seed.questions[0].options.pop(); },
      seed => { delete seed.questions[0].position; },
      seed => { seed.questions[0].position = 2; },
      seed => { seed.questions.reverse(); },
      seed => { seed.questions[0].answer = 4; },
    ];
    for (const alter of alterations) {
      const invalid = structuredClone(source);
      alter(invalid);
      assert.throws(() => seedDatabase(db, invalid), new RegExp(`complete N5 ${id} lesson|passage.*: ${id}\\.|in seed: ${id} question`));
      assert.deepEqual(questionCounts(db), {});
    }
  });
}

test('r1 requires a passage, three questions and consistent positions', async t => {
  const { db } = await context(t, { seed: false });
  const source = await seedFixture('r1');
  for (const alter of [
    seed => { delete seed.lesson.passage; },
    seed => { seed.lesson.passage = '   '; },
    seed => { seed.questions.pop(); },
    seed => { seed.questions.reverse(); },
    seed => { seed.questions[1].position = 3; },
    seed => { seed.questions[2].options[0] = seed.questions[2].options[1]; },
  ]) {
    const invalid = structuredClone(source);
    alter(invalid);
    assert.throws(() => seedDatabase(db, invalid), /have a passage|at least three r1 questions|in seed: r1 question/);
    assert.deepEqual(questionCounts(db), {});
  }
});

test('reseeding a lesson replaces renamed, reordered and removed questions', async t => {
  const { db } = await context(t);
  const seed = await seedFixture('k2');
  const [first, second, third] = seed.questions;
  seed.questions = [third, { ...first, id: 'k2-renamed' }, second].map((question, index) => ({ ...question, position: index + 1 }));
  seedDatabase(db, seed);
  assert.deepEqual(db.prepare("SELECT id FROM questions WHERE lesson_id = 'k2' ORDER BY position").all().map(row => row.id),
    [third.id, 'k2-renamed', second.id]);
  assert.equal(questionCounts(db).k1, 4);
});

test('a new lesson is accepted by its ID prefix without a code change', async t => {
  const { db, base } = await context(t, { serve: true });
  const seed = JSON.parse(JSON.stringify(await seedFixture('v1')).replaceAll('"v1', '"v99'));
  assert.deepEqual(seedDatabase(db, seed), [{ lessonId: 'v99', questionCount: 4 }]);
  assert.equal((await jsonResponse(base, '/api/lessons/v99')).id, 'v99');
  for (const id of ['l9', 'x1', 'k0', 'v', 'V1', undefined]) {
    assert.throws(() => seedDatabase(db, { ...seed, lesson: { ...seed.lesson, id } }), /k, v, g or r ID/);
  }
});

test('a database failure while writing k2 rolls back lesson and question upserts for the entire batch', async t => {
  const { db } = await context(t, { seed: false });
  const source = await seedFixture('k1');
  seedDatabase(db, source);
  db.prepare('UPDATE lessons SET title = ? WHERE id = ?').run('Tiêu đề trước khi seed lại', 'k1');
  db.prepare('UPDATE questions SET prompt = ? WHERE id = ?').run('Câu hỏi trước khi seed lại', 'k1-meaning');
  const beforeLesson = db.prepare('SELECT * FROM lessons WHERE id = ?').get('k1');
  const beforeQuestions = db.prepare('SELECT * FROM questions ORDER BY lesson_id, position').all();
  db.exec(`CREATE TEMP TRIGGER reject_seed_question BEFORE INSERT ON questions
    WHEN NEW.id = 'k2-breakfast'
    BEGIN SELECT RAISE(ABORT, 'Test failure after earlier upserts'); END;`);
  assert.throws(() => seedDatabase(db), /Test failure after earlier upserts/);
  assert.deepEqual(db.prepare('SELECT * FROM lessons WHERE id = ?').get('k1'), beforeLesson);
  assert.deepEqual(db.prepare('SELECT * FROM questions ORDER BY lesson_id, position').all(), beforeQuestions);
  assert.deepEqual(questionCounts(db), { k1: 4 });
  db.exec('DROP TRIGGER reject_seed_question');
  assert.doesNotThrow(() => seedDatabase(db));
  assert.deepEqual(questionCounts(db), seededCounts);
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
    assert.match(seeded.stdout, /Seeded lesson k2: 4 questions/);
    assert.match(seeded.stdout, /Seeded lesson v1: 4 questions/);
    assert.match(seeded.stdout, /Seeded lesson g1: 4 questions/);
    assert.match(seeded.stdout, /Seeded lesson r1: 3 questions/);
    assert.doesNotMatch(seeded.stdout, /Seeded lesson l1/);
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
  assert.deepEqual(await jsonResponse(base, '/api/lessons/k2'), await fixture('lesson.json', 'k2'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/k2/questions'), await fixture('questions.json', 'k2'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/v1'), await fixture('lesson.json', 'v1'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/v1/questions'), await fixture('questions.json', 'v1'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/g1'), await fixture('lesson.json', 'g1'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/g1/questions'), await fixture('questions.json', 'g1'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/r1'), await fixture('lesson.json', 'r1'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/r1/questions'), await fixture('questions.json', 'r1'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/unknown', 404), await fixture('not-found.json'));
  assert.deepEqual(await jsonResponse(base, '/api/lessons/unknown/questions', 404), await fixture('not-found.json'));
  child.kill('SIGTERM');
  assert.deepEqual(await within(exited, 5000, 'CLI did not stop after SIGTERM'), { code: 0, signal: null });
  const reopened = openDatabase(path);
  try {
    assert.deepEqual(questionCounts(reopened), seededCounts);
    assert.equal(reopened.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  } finally {
    reopened.close();
  }
});

test('health fails when the database cannot be read', async t => {
  const { base, db } = await context(t, { serve: true });
  assert.deepEqual(await jsonResponse(base, '/health'), { status: 'ok' });
  db.exec('DROP TABLE schema_migrations');
  t.mock.method(console, 'error', () => {});
  await jsonResponse(base, '/health', 500);
});
