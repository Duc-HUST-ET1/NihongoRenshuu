import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createGateway } from '../../api-gateway/src/server.mjs';
import { migrateDatabase, openDatabase } from '../src/database.mjs';
import { createProgressServer } from '../src/server.mjs';

const attemptsPath = '/api/progress/attempts';
const listPath = `${attemptsPath}?lessonId=k1`;
const lessonIds = ['k1', 'k2', 'v1', 'g1', 'r1', 'l1'];
const initialMigration = '001_attempts.sql';
const n5Migration = '002_n5_lesson_attempts.sql';
const fixtures = new Map(await Promise.all(lessonIds.map(async id => {
  const directory = new URL(`../../../shared/api-contracts/${id === 'l1' ? 'listening' : 'learning'}-${id}/`, import.meta.url);
  const load = async file => JSON.parse(await readFile(new URL(file, directory), 'utf8'));
  return [id, { lesson: await load('lesson.json'), questions: await load('questions.json') }];
})));
const alice = 'nihongo_session=alice';
const bob = 'nihongo_session=bob';
const accounts = new Map([[alice, 'account-a'], [bob, 'account-b']]);

function makeAttempt({ id = randomUUID(), lessonId = 'k1', submittedAt = '2026-12-24T09:00:00.000Z', choices } = {}) {
  const { lesson, questions } = fixtures.get(lessonId);
  const { passage, listening } = lesson;
  choices ??= questions.length === 3 ? [0, 0, null] : [0, 1, 0, null];
  return {
    id, type: 'lesson', level: 'N5', lessonId, startedAt: '2026-12-24T08:00:00.000Z', submittedAt,
    ...(lessonId === 'k1' ? {} : { lessonTitle: lesson.title }),
    ...(passage ? { passage } : {}),
    ...(listening ? { listening: structuredClone(listening) } : {}),
    questionIds: questions.map(question => question.id),
    questions: structuredClone(questions),
    answers: questions.map((question, index) => ({ questionId: question.id, selectedOption: choices[index] })),
    correctCount: questions.filter((question, index) => question.answer === choices[index]).length,
    totalCount: questions.length,
  };
}

async function listen(server) {
  const ready = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await ready;
  return `http://127.0.0.1:${server.address().port}`;
}

async function close(server) {
  if (!server.listening) return;
  const closed = once(server, 'close');
  server.close();
  server.closeAllConnections();
  await closed;
}

function authResponse(request, response) {
  const id = accounts.get(request.headers.cookie);
  response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify({ user: id ? { id, name: 'Learner', email: `${id}@example.test` } : null }));
}

async function startStack(t, { authTimeoutMs = 500, onAuthRequest = authResponse, databaseSource, viaGateway = false } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'nihongo-progress-test-'));
  const path = join(directory, 'progress.sqlite');
  if (databaseSource) await copyFile(databaseSource, path);
  const db = openDatabase(path);
  const servers = [];
  t.after(async () => {
    await Promise.all(servers.map(close));
    db.close();
    await rm(directory, { recursive: true, force: true });
  });
  assert.deepEqual(migrateDatabase(db), databaseSource ? [n5Migration] : [initialMigration, n5Migration]);
  if (!databaseSource) assert.deepEqual(migrateDatabase(db), []);

  const authRequests = [];
  const auth = createServer((request, response) => {
    authRequests.push({ method: request.method, path: request.url, cookie: request.headers.cookie });
    onAuthRequest(request, response);
  });
  servers.push(auth);
  const authTarget = await listen(auth);
  const progress = createProgressServer(db, { authTarget, authTimeoutMs });
  servers.push(progress);
  const progressTarget = await listen(progress);
  let origin = progressTarget;
  if (viaGateway) {
    const gateway = createGateway({ authTarget, progressTarget });
    servers.push(gateway);
    origin = await listen(gateway);
  }

  async function request(path, { cookie, body, expectedAccount, method = 'GET' } = {}) {
    const response = await fetch(`${origin}${path}`, {
      method,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(expectedAccount !== undefined ? { 'x-progress-account': expectedAccount } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return { status: response.status, body: await response.json() };
  }
  return { request, auth, authRequests, db };
}

test('each request verifies the session and guests cannot access or store attempts', async t => {
  const { request, authRequests, db } = await startStack(t);
  const attempt = makeAttempt();
  for (const [path, options] of [[listPath], [`${attemptsPath}/${attempt.id}`], [attemptsPath, { method: 'POST', body: attempt }]]) {
    const response = await request(path, options);
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'AUTH_REQUIRED');
  }
  const empty = await request(listPath, { cookie: alice });
  assert.deepEqual(empty, { status: 200, body: { attempts: [] } });
  assert.deepEqual(authRequests, [undefined, undefined, undefined, alice].map(cookie => ({
    method: 'GET', path: '/api/auth/session', cookie,
  })));
  assert.equal(db.prepare('SELECT count(*) AS count FROM attempts').get().count, 0);
});

test('account history and details are isolated and a stale expected account cannot save', async t => {
  const { request, db } = await startStack(t);
  const first = makeAttempt();
  const later = makeAttempt({ submittedAt: '2026-12-24T10:00:00.000Z' });
  const foreign = makeAttempt();
  const send = (attempt, cookie, expectedAccount) => request(attemptsPath, { cookie, method: 'POST', body: attempt, expectedAccount });
  assert.deepEqual(await send({ ...first, userId: 'account-b' }, alice, 'account-a'), { status: 201, body: { attempt: first } });
  assert.deepEqual(await send(later, alice), { status: 201, body: { attempt: later } });
  const stale = await send(foreign, bob, 'account-a');
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, 'SESSION_CHANGED');
  assert.deepEqual(await send(foreign, bob), { status: 201, body: { attempt: foreign } });

  assert.deepEqual(await request(listPath, { cookie: alice }), { status: 200, body: { attempts: [later, first] } });
  assert.deepEqual(await request(listPath, { cookie: bob }), { status: 200, body: { attempts: [foreign] } });
  assert.deepEqual(await request(`${attemptsPath}/${first.id}`, { cookie: alice }), { status: 200, body: { attempt: first } });
  const wrongOwner = await request(`${attemptsPath}/${first.id}`, { cookie: bob });
  assert.equal(wrongOwner.status, 404);
  assert.equal(wrongOwner.body.error.code, 'ATTEMPT_NOT_FOUND');
  assert.deepEqual(wrongOwner, await request(`${attemptsPath}/${randomUUID()}`, { cookie: bob }));
  assert.equal(db.prepare('SELECT user_id FROM attempts WHERE id = ?').get(first.id).user_id, 'account-a');
});

test('all six lesson snapshots round trip through Gateway and list filters retain account scope', async t => {
  const { request } = await startStack(t, { viaGateway: true });
  const attempts = [];
  for (const [index, lessonId] of lessonIds.entries()) {
    const id = `00000000-0000-4000-8000-00000000000${index}`;
    const attempt = makeAttempt({ id, lessonId });
    attempt.questions[0].explanation = 'Giải thích đã lưu tại thời điểm làm bài.';
    if (attempt.passage) attempt.passage = '図書館は土曜日に休みです。';
    if (attempt.listening) {
      attempt.listening.audioPath = '/audio/n5/cafe-recording-v1.wav';
      attempt.listening.transcript[0].text = 'こんにちは。';
    }

    assert.deepEqual(await request(attemptsPath, { method: 'POST', body: attempt, cookie: alice }), {
      status: 201, body: { attempt },
    }, lessonId);
    assert.deepEqual(await request(`${attemptsPath}/${id}`, { cookie: alice }), { status: 200, body: { attempt } }, lessonId);
    assert.deepEqual(await request(`${attemptsPath}?lessonId=${lessonId}`, { cookie: alice }), {
      status: 200, body: { attempts: [attempt] },
    }, lessonId);
    assert.equal((await request(`${attemptsPath}/${id}`, { cookie: bob })).status, 404, lessonId);
    attempts.push(attempt);
  }

  assert.deepEqual(await request(attemptsPath, { cookie: alice }), {
    status: 200, body: { attempts: attempts.toReversed() },
  });
  assert.deepEqual(await request(attemptsPath, { cookie: bob }), { status: 200, body: { attempts: [] } });
  for (const query of ['lessonId=', 'lessonId=n4', 'lessonId=k1&lessonId=k1']) {
    const response = await request(`${attemptsPath}?${query}`, { cookie: alice });
    assert.equal(response.status, 400, query);
    assert.equal(response.body.error.code, 'INVALID_REQUEST');
  }
});

test('concurrent retries keep the first snapshot for one account and the same ID is independent across accounts', async t => {
  const { request, db } = await startStack(t);
  const original = makeAttempt();
  const alternate = makeAttempt({ id: original.id, choices: [0, 1, 2, 3] });
  const send = (body, cookie = alice) => request(attemptsPath, { method: 'POST', body, cookie });
  const results = await Promise.all([send(original), send(alternate)]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
  const stored = results.find(result => result.status === 201).body.attempt;
  assert.deepEqual(results.find(result => result.status === 200).body.attempt, stored);
  assert.deepEqual(await send({ ...alternate, correctCount: 0 }), { status: 200, body: { attempt: stored } });
  assert.deepEqual(await request(listPath, { cookie: alice }), { status: 200, body: { attempts: [stored] } });

  assert.deepEqual(await send(alternate, bob), { status: 201, body: { attempt: alternate } });
  assert.equal(db.prepare('SELECT count(*) AS count FROM attempts WHERE id = ?').get(original.id).count, 2);
});

test('only consistent and ordered k1 snapshots can be stored, including valid missed-question subsets', async t => {
  const { request } = await startStack(t);
  const attempt = makeAttempt();
  const send = (body) => request(attemptsPath, { method: 'POST', body, cookie: alice });
  const invalid = [
    { ...attempt, id: 'not-a-uuid' },
    { ...attempt, lessonId: 'k2' },
    { ...attempt, submittedAt: '2026-02-30T10:00:00.000Z' },
    { ...attempt, submittedAt: '2026-12-24T07:00:00.000Z' },
    { ...attempt, correctCount: 4 },
    { ...attempt, questionIds: [...attempt.questionIds].reverse() },
    { ...attempt, questions: [...attempt.questions.slice(0, 3), { ...attempt.questions[3], explanation: '' }] },
    { ...attempt, answers: [...attempt.answers.slice(0, 3), { questionId: attempt.questionIds[3], selectedOption: 4 }] },
    { ...attempt, answers: [...attempt.answers.slice(0, 3), { questionId: attempt.questionIds[3] }] },
  ];
  for (const body of invalid) {
    const response = await send(body);
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'INVALID_ATTEMPT');
  }
  assert.deepEqual(await request(listPath, { cookie: alice }), { status: 200, body: { attempts: [] } });
  const partial = makeAttempt({ choices: [0, 1, 2, 3] });
  partial.questionIds = partial.questionIds.slice(2);
  partial.questions = partial.questions.slice(2);
  partial.answers = partial.answers.slice(2);
  partial.correctCount = 2;
  partial.totalCount = 2;
  assert.equal((await send(partial)).status, 400);
  partial.missedRetryOf = attempt.id;
  assert.deepEqual(await send(partial), { status: 201, body: { attempt: partial } });
});

test('reading and listening require valid saved media and keep it on missed-question retries', async t => {
  const { request } = await startStack(t);
  const send = body => request(attemptsPath, { method: 'POST', body, cookie: alice });
  const reading = makeAttempt({ lessonId: 'r1' });
  const listening = makeAttempt({ lessonId: 'l1' });
  const invalid = [
    { ...reading, passage: undefined },
    { ...reading, passage: '   ' },
    { ...reading, listening: listening.listening },
    { ...reading, questions: [{ ...reading.questions[0], skill: 'Nghe hiểu' }, ...reading.questions.slice(1)] },
    { ...listening, listening: undefined },
    { ...listening, passage: reading.passage },
    { ...listening, listening: { ...listening.listening, audioPath: 'https://example.test/cafe.wav' } },
    { ...listening, listening: { ...listening.listening, audioPath: '/audio/../cafe.wav' } },
    { ...listening, listening: { ...listening.listening, transcript: [] } },
    { ...listening, listening: { ...listening.listening, transcript: [{ speaker: '', text: 'コーヒー' }] } },
  ];
  for (const body of invalid) {
    const response = await send(body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(response.body.error.code, 'INVALID_ATTEMPT');
  }

  for (const attempt of [reading, listening]) {
    assert.equal((await send(attempt)).status, 201);
    const questions = attempt.questions.slice(1);
    const missed = {
      ...attempt, id: randomUUID(), missedRetryOf: attempt.id,
      questions, questionIds: questions.map(question => question.id),
      answers: questions.map(question => ({ questionId: question.id, selectedOption: question.answer })),
      correctCount: 2, totalCount: 2,
    };
    assert.equal((await send({ ...missed, questionIds: missed.questionIds.toReversed() })).status, 400);
    assert.deepEqual(await send(missed), { status: 201, body: { attempt: missed } });
  }
});

test('migrating a Sprint 13 SQLite copy preserves exact k1 rows, owners and retry links', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'nihongo-progress-sprint13-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const databaseSource = join(directory, 'progress-sprint13.sqlite');
  const legacy = openDatabase(databaseSource);
  const original = makeAttempt();
  original.questions[0].explanation = 'Giải thích được lưu từ Sprint 13.';
  const questions = original.questions.slice(2);
  const missed = {
    ...makeAttempt({ submittedAt: '2026-12-24T10:00:00.000Z' }), missedRetryOf: original.id,
    questions, questionIds: questions.map(question => question.id),
    answers: questions.map(question => ({ questionId: question.id, selectedOption: question.answer })),
    correctCount: 2, totalCount: 2,
  };
  const otherOwner = makeAttempt({ id: original.id, choices: [0, 1, 2, 3] });
  const rows = db => db.prepare('SELECT * FROM attempts ORDER BY user_id, id').all();
  const applied = db => db.prepare('SELECT version, applied_at FROM schema_migrations ORDER BY version').all();
  let expectedRows;
  let originalMigration;
  try {
    legacy.exec('CREATE TABLE schema_migrations (version TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL) STRICT');
    legacy.exec(await readFile(new URL(`../migrations/${initialMigration}`, import.meta.url), 'utf8'));
    legacy.prepare('INSERT INTO schema_migrations VALUES (?, ?)').run(initialMigration, original.startedAt);
    const insert = legacy.prepare('INSERT INTO attempts (user_id, id, lesson_id, submitted_at, attempt_json) VALUES (?, ?, ?, ?, ?)');
    for (const [account, attempt] of [['account-a', original], ['account-a', missed], ['account-b', otherOwner]]) {
      insert.run(account, attempt.id, attempt.lessonId, Date.parse(attempt.submittedAt), JSON.stringify(attempt, null, 2));
    }
    expectedRows = rows(legacy);
    originalMigration = applied(legacy)[0];
  } finally {
    legacy.close();
  }

  const { db, request } = await startStack(t, { databaseSource, viaGateway: true });
  assert.equal(expectedRows.length, 3);
  assert.deepEqual(rows(db), expectedRows);
  assert.deepEqual(applied(db).map(row => row.version), [initialMigration, n5Migration]);
  assert.deepEqual(applied(db)[0], originalMigration);
  assert.deepEqual(migrateDatabase(db), []);
  assert.deepEqual(rows(db), expectedRows);
  assert.deepEqual(await request(listPath, { cookie: alice }), { status: 200, body: { attempts: [missed, original] } });
  assert.deepEqual(await request(attemptsPath, { cookie: bob }), { status: 200, body: { attempts: [otherOwner] } });
  for (const [cookie, attempt] of [[alice, original], [alice, missed], [bob, otherOwner]]) {
    assert.deepEqual(await request(`${attemptsPath}/${attempt.id}`, { cookie }), { status: 200, body: { attempt } });
  }
  assert.equal((await request(`${attemptsPath}/${missed.id}`, { cookie: bob })).status, 404);
  assert.deepEqual(await request(attemptsPath, { method: 'POST', cookie: alice, body: otherOwner }),
    { status: 200, body: { attempt: original } });
  assert.deepEqual(rows(db), expectedRows);
  const newAttempt = makeAttempt({ lessonId: 'r1' });
  assert.equal((await request(attemptsPath, { method: 'POST', cookie: alice, body: newAttempt })).status, 201);
  assert.equal(rows(db).length, 4);
});

test('Auth timeout, malformed response and outage are recoverable errors and do not write history', async t => {
  let mode = 'stall';
  const { request, auth, db } = await startStack(t, {
    authTimeoutMs: 200,
    onAuthRequest(incoming, response) {
      if (mode === 'stall') return;
      if (mode === 'malformed') {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end('{}');
      } else authResponse(incoming, response);
    },
  });
  const options = { method: 'POST', body: makeAttempt(), cookie: alice };
  for (const nextMode of ['stall', 'malformed']) {
    mode = nextMode;
    const result = await request(attemptsPath, options);
    assert.equal(result.status, 503);
    assert.equal(result.body.error.code, 'AUTH_UNAVAILABLE');
  }
  assert.equal(db.prepare('SELECT count(*) AS count FROM attempts').get().count, 0);
  mode = 'healthy';
  assert.deepEqual(await request(attemptsPath, options), { status: 201, body: { attempt: options.body } });
  await close(auth);
  const list = await request(listPath, { cookie: alice });
  assert.equal(list.status, 503);
  assert.equal(list.body.error.code, 'AUTH_UNAVAILABLE');
});
