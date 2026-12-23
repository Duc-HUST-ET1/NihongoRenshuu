import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { migrateDatabase, openDatabase } from '../src/database.mjs';
import { createProgressServer } from '../src/server.mjs';

const attemptsPath = '/api/progress/attempts';
const listPath = `${attemptsPath}?lessonId=k1`;
const fixture = new URL('../../../shared/api-contracts/learning-k1/questions.json', import.meta.url);
const questions = JSON.parse(await readFile(fixture, 'utf8'));
const alice = 'nihongo_session=alice';
const bob = 'nihongo_session=bob';
const accounts = new Map([[alice, 'account-a'], [bob, 'account-b']]);

function makeAttempt({ id = randomUUID(), submittedAt = '2026-12-24T09:00:00.000Z', choices = [0, 1, 0, null] } = {}) {
  return {
    id, type: 'lesson', level: 'N5', lessonId: 'k1', startedAt: '2026-12-24T08:00:00.000Z', submittedAt,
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

async function startStack(t, { authTimeoutMs = 500, onAuthRequest = authResponse } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'nihongo-progress-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const db = openDatabase(join(directory, 'progress.sqlite'));
  assert.deepEqual(migrateDatabase(db), ['001_attempts.sql']);
  assert.deepEqual(migrateDatabase(db), []);

  const authRequests = [];
  const auth = createServer((request, response) => {
    authRequests.push({ method: request.method, path: request.url, cookie: request.headers.cookie });
    onAuthRequest(request, response);
  });
  const authTarget = await listen(auth);
  const progress = createProgressServer(db, { authTarget, authTimeoutMs });
  t.after(async () => {
    await Promise.all([close(auth), close(progress)]);
    db.close();
  });
  const origin = await listen(progress);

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
  const wrongLesson = await request(`${attemptsPath}?lessonId=k2`, { cookie: alice });
  assert.equal(wrongLesson.status, 400);
  assert.equal(wrongLesson.body.error.code, 'INVALID_REQUEST');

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
