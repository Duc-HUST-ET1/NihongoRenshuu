import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrateDatabase, openDatabase, seedDatabase } from '../src/database.mjs';
import { createListeningServer } from '../src/server.mjs';

const prefix = '/api/listening/lessons';
const fixture = async file => JSON.parse(await readFile(new URL(`../../../shared/api-contracts/listening-l1/${file}`, import.meta.url), 'utf8'));

async function start(t, db) {
  const server = createListeningServer(db);
  t.after(async () => {
    try {
      if (server.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    } finally {
      db.close();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

async function jsonResponse(base, path, status = 200) {
  const response = await fetch(`${base}${path}`);
  assert.equal(response.status, status, path);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json;\s*charset=utf-?8$/i);
  return response.json();
}

test('migration and reseeding preserve one SQLite lesson and three questions across reopen', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'kotoba-listening-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'listening.sqlite');
  const db = openDatabase(path);
  try {
    assert.deepEqual(migrateDatabase(db), ['001_listening_content.sql']);
    assert.deepEqual(seedDatabase(db), [{ lessonId: 'l1', questionCount: 3 }]);
  } finally {
    db.close();
  }

  const reopened = openDatabase(path);
  try {
    assert.deepEqual(migrateDatabase(reopened), []);
    assert.deepEqual(seedDatabase(reopened), [{ lessonId: 'l1', questionCount: 3 }]);
    assert.equal(reopened.prepare('SELECT COUNT(*) AS n FROM lessons').get().n, 1);
    assert.equal(reopened.prepare('SELECT COUNT(*) AS n FROM questions').get().n, 3);
    assert.deepEqual(reopened.prepare('SELECT id, position, answer FROM questions ORDER BY position').all()
      .map(({ id, position, answer }) => [id, position, answer]), [
      ['l1-audio-order', 1, 0], ['l1-audio-place', 2, 1], ['l1-audio-price', 3, 2],
    ]);
  } finally {
    reopened.close();
  }
});

test('catalog, lesson, and ordered questions serve the copied l1 API contract', async t => {
  const db = openDatabase(':memory:');
  migrateDatabase(db);
  seedDatabase(db);
  const base = await start(t, db);
  const lesson = await fixture('lesson.json');
  const questions = await fixture('questions.json');
  const { detail, examples, listening, ...summary } = lesson;
  assert.deepEqual(await jsonResponse(base, `${prefix}?level=N5`), [{ ...summary, questionCount: 3 }]);
  assert.deepEqual(await jsonResponse(base, `${prefix}/l1`), lesson);
  assert.deepEqual(await jsonResponse(base, `${prefix}/l1/questions`), questions);
  assert.deepEqual(questions.map(question => question.options[question.answer]), ['Một cà phê', 'Tại quán', '300 yên']);

  const updatedListening = { ...listening, audioPath: '/audio/n5/l1-test.wav' };
  db.prepare('UPDATE lessons SET listening_json = ?, detail = ? WHERE id = ?')
    .run(JSON.stringify(updatedListening), `${detail} Đã cập nhật.`, 'l1');
  assert.deepEqual(await jsonResponse(base, `${prefix}/l1`), { ...lesson, detail: `${detail} Đã cập nhật.`, listening: updatedListening });
  db.prepare('UPDATE questions SET position = 4 WHERE id = ?').run(questions[0].id);
  assert.deepEqual(await jsonResponse(base, `${prefix}/l1/questions`), [...questions.slice(1), questions[0]]);
  db.prepare('DELETE FROM questions WHERE id = ?').run(questions[2].id);
  assert.deepEqual(await jsonResponse(base, `${prefix}?level=N5`), [{ ...summary, questionCount: 2 }]);
});

test('listening routes return existing JSON error shapes and honor GET', async t => {
  const db = openDatabase(':memory:');
  migrateDatabase(db);
  const base = await start(t, db);
  assert.deepEqual(await jsonResponse(base, `${prefix}?level=N5`), []);
  for (const suffix of ['', '/questions']) {
    assert.deepEqual(await jsonResponse(base, `${prefix}/l1${suffix}`, 404), {
      error: { code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học.', lessonId: 'l1' },
    });
  }
  for (const path of [prefix, `${prefix}?level=N4`, `${prefix}?level=N5&level=N5`, `${prefix}/%ZZ`]) {
    const { error } = await jsonResponse(base, path, 400);
    assert.equal(error.code, 'INVALID_REQUEST');
  }
  assert.equal((await jsonResponse(base, '/api/lessons/l1', 404)).error.code, 'NOT_FOUND');
  const response = await fetch(`${base}${prefix}/l1`, { method: 'POST' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
  assert.equal((await response.json()).error.code, 'METHOD_NOT_ALLOWED');
});

test('invalid listening metadata or question order is rejected before any rows change', async () => {
  const db = openDatabase(':memory:');
  try {
    migrateDatabase(db);
    seedDatabase(db);
    const seed = JSON.parse(await readFile(new URL('../seeds/l1.json', import.meta.url), 'utf8'));
    for (const change of [
      data => { data.lesson.listening.audioPath = 'https://example.org/l1.wav'; },
      data => { data.lesson.listening.transcript[0].text = ''; },
      data => { data.questions.pop(); },
      data => { data.questions.reverse(); },
      data => { data.questions[0].answer = 4; },
      data => { data.lesson.id = 'k1'; },
      data => { data.questions[1].id = data.questions[0].id; },
    ]) {
      const invalid = structuredClone(seed);
      invalid.lesson.title = 'Không lưu thay đổi';
      change(invalid);
      assert.throws(() => seedDatabase(db, invalid), /valid audio path|at least three l1 questions|Invalid question|ID such as l1/);
    }
    assert.equal(db.prepare('SELECT title FROM lessons WHERE id = ?').get('l1').title, seed.lesson.title);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM questions').get().n, 3);
  } finally {
    db.close();
  }
});

test('health fails when the database cannot be read', async t => {
  const db = openDatabase(':memory:');
  migrateDatabase(db);
  const base = await start(t, db);
  assert.deepEqual(await jsonResponse(base, '/health'), { status: 'ok' });
  db.exec('DROP TABLE schema_migrations');
  t.mock.method(console, 'error', () => {});
  await jsonResponse(base, '/health', 500);
});
