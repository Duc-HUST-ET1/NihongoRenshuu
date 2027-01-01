import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createMockAttempt, mockExam, mockQuestions, mockSectionScores } from '../../../frontend/web/src/mock.ts';
import { gradeQuiz } from '../../../frontend/web/src/quiz.ts';
import { createGateway } from '../../api-gateway/src/server.mjs';
import { migrateDatabase, openDatabase } from '../src/database.mjs';
import { createProgressServer } from '../src/server.mjs';

const attemptsPath = '/api/progress/attempts';
const studyPath = '/api/progress/study';
const listPath = `${attemptsPath}?lessonId=k1`;
const lessonIds = ['k1', 'k2', 'v1', 'g1', 'r1', 'l1'];
const initialMigration = '001_attempts.sql';
const n5Migration = '002_n5_lesson_attempts.sql';
const mixedMigration = '003_n5_mixed_attempts.sql';
const mockMigration = '004_n5_mock_attempts.sql';
const anyLessonMigration = '005_any_lesson_attempts.sql';
const studyMigration = '006_study_state.sql';
const scheduleMigration = '007_review_schedule.sql';
const migrationVersions = [initialMigration, n5Migration, mixedMigration, mockMigration, anyLessonMigration, studyMigration, scheduleMigration];
const mixedQuestions = JSON.parse(await readFile(new URL(
  '../../../shared/api-contracts/practice-n5-mixed/questions.json', import.meta.url,
), 'utf8'));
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

function makeMixedAttempt({
  questions = mixedQuestions,
  choices = questions.map(question => question.answer),
  submittedAt = '2026-12-24T10:00:00.000Z',
} = {}) {
  return {
    id: randomUUID(), type: 'mixed', level: 'N5', startedAt: '2026-12-24T09:00:00.000Z', submittedAt,
    questionIds: questions.map(question => question.id),
    questions: structuredClone(questions),
    answers: questions.map((question, index) => ({ questionId: question.id, selectedOption: choices[index] })),
    correctCount: questions.filter((question, index) => question.answer === choices[index]).length,
    totalCount: questions.length,
  };
}

function makeSkillRetry(original, retrySkill, questions, submittedAt = '2026-12-24T11:00:00.000Z') {
  return { ...makeMixedAttempt({ questions, submittedAt }), missedRetryOf: original.id, retrySkill };
}

function makeMockResult(scope, {
  choices,
  completionReason = 'manual',
  startedAt = '2026-12-25T08:00:00.000Z',
  submittedAt = '2026-12-25T08:02:00.000Z',
} = {}) {
  const attempt = createMockAttempt(scope);
  return {
    ...gradeQuiz(attempt, choices ?? attempt.questions.map(() => null)),
    startedAt, submittedAt, completionReason,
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

async function startStack(t, {
  authTimeoutMs = 500, onAuthRequest = authResponse, databaseSource, appliedMigrations = [], viaGateway = false,
} = {}) {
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
  assert.deepEqual(migrateDatabase(db), migrationVersions.slice(appliedMigrations.length));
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

test('Gateway lists history by type and lesson while preserving account scope and descending order', async t => {
  const { request } = await startStack(t, { viaGateway: true });
  const lowerId = makeAttempt({ id: '00000000-0000-4000-8000-000000000001' });
  const higherId = makeAttempt({ id: '00000000-0000-4000-8000-000000000002' });
  const otherLesson = makeAttempt({ lessonId: 'k2', submittedAt: '2026-12-24T10:30:00.000Z' });
  const original = makeMixedAttempt({ choices: [0, 1, 0, 3, 1, null] });
  const vocabulary = makeSkillRetry(original, 'vocabulary', [original.questions[2]]);
  const grammar = makeSkillRetry(original, 'grammar', [original.questions[5]], '2026-12-24T12:00:00.000Z');
  const mock = makeMockResult('all');
  const bobLesson = makeAttempt({ id: lowerId.id, choices: [0, 1, 2, 3] });
  const bobMock = makeMockResult('reading');

  const savedByOwner = [
    [alice, [higherId, lowerId, original, grammar, mock, otherLesson, vocabulary]],
    [bob, [bobLesson, bobMock]],
  ];
  for (const [cookie, attempts] of savedByOwner) {
    for (const attempt of attempts) {
      assert.deepEqual(await request(attemptsPath, { method: 'POST', body: attempt, cookie }), {
        status: 201, body: { attempt },
      });
    }
  }

  const cases = [
    ['', [mock, grammar, vocabulary, otherLesson, original, higherId, lowerId], [bobMock, bobLesson]],
    ['?type=lesson', [otherLesson, higherId, lowerId], [bobLesson]],
    ['?type=mixed', [grammar, vocabulary, original], []],
    ['?type=mock', [mock], [bobMock]],
    ['?lessonId=k1', [higherId, lowerId], [bobLesson]],
    ['?type=lesson&lessonId=k1', [higherId, lowerId], [bobLesson]],
    ['?lessonId=k2&type=lesson', [otherLesson], []],
  ];
  for (const [query, aliceAttempts, bobAttempts] of cases) {
    assert.deepEqual(await request(`${attemptsPath}${query}`, { cookie: alice }), {
      status: 200, body: { attempts: aliceAttempts },
    }, `Alice ${query}`);
    assert.deepEqual(await request(`${attemptsPath}${query}`, { cookie: bob }), {
      status: 200, body: { attempts: bobAttempts },
    }, `Bob ${query}`);
  }

  const guest = await request(`${attemptsPath}?type=mixed`);
  assert.equal(guest.status, 401);
  assert.equal(guest.body.error.code, 'AUTH_REQUIRED');
  const staleSession = await request(`${attemptsPath}?type=mock`, { cookie: bob, expectedAccount: 'account-a' });
  assert.equal(staleSession.status, 409);
  assert.equal(staleSession.body.error.code, 'SESSION_CHANGED');
});

test('Gateway preserves INVALID_REQUEST for invalid, repeated or conflicting history filters', async t => {
  const { request } = await startStack(t, { viaGateway: true });
  const invalidQueries = [
    'type', 'type=', 'type=Lesson', 'type=custom', 'type=%20lesson',
    'type=mixed&type=mixed', 'type=lesson&type=mock', 'type=lesson&%74ype=lesson',
    'type=lesson&lessonId=', 'type=lesson&lessonId=n4', 'type=lesson&lessonId=k1&lessonId=k2',
    'type=mixed&lessonId=k1', 'lessonId=k1&type=mock', 'attemptType=mixed', 'type=lesson&sort=oldest',
  ];
  for (const query of invalidQueries) {
    const response = await request(`${attemptsPath}?${query}`, { cookie: alice });
    assert.equal(response.status, 400, query);
    assert.equal(response.body.error.code, 'INVALID_REQUEST', query);
    assert.equal(typeof response.body.error.message, 'string', query);
  }
});

test('mixed attempts and their skill retries round trip through Gateway with account and lesson scopes', async t => {
  const { request, db } = await startStack(t, { viaGateway: true });
  const send = (body, cookie = alice) => request(attemptsPath, { method: 'POST', body, cookie });
  const lesson = makeAttempt();
  const original = makeMixedAttempt({ choices: [0, 1, 0, 3, 1, null] });
  const vocabulary = makeSkillRetry(original, 'vocabulary', [original.questions[2]]);
  const grammar = makeSkillRetry(original, 'grammar', [original.questions[5]], '2026-12-24T12:00:00.000Z');
  const otherOwner = makeMixedAttempt();
  assert.deepEqual([original.correctCount, original.totalCount], [4, 6]);
  for (const retry of [vocabulary, grammar]) assert.deepEqual([retry.correctCount, retry.totalCount], [1, 1]);

  for (const attempt of [lesson, original, vocabulary]) {
    assert.deepEqual(await send(attempt), { status: 201, body: { attempt } });
  }
  assert.deepEqual(await send(otherOwner, bob), { status: 201, body: { attempt: otherOwner } });
  const duplicates = await Promise.all([send(grammar), send(grammar)]);
  assert.deepEqual(duplicates.map(result => result.status).sort(), [200, 201]);
  for (const result of duplicates) assert.deepEqual(result.body, { attempt: grammar });
  assert.deepEqual(await send({ id: grammar.id }), { status: 200, body: { attempt: grammar } });

  assert.deepEqual(await request(attemptsPath, { cookie: alice }), {
    status: 200, body: { attempts: [grammar, vocabulary, original, lesson] },
  });
  assert.deepEqual(await request(attemptsPath, { cookie: bob }), { status: 200, body: { attempts: [otherOwner] } });
  assert.deepEqual(await request(listPath, { cookie: alice }), { status: 200, body: { attempts: [lesson] } });
  assert.deepEqual(await request(listPath, { cookie: bob }), { status: 200, body: { attempts: [] } });
  for (const attempt of [original, vocabulary, grammar]) {
    assert.deepEqual(await request(`${attemptsPath}/${attempt.id}`, { cookie: alice }), {
      status: 200, body: { attempt },
    });
    assert.equal((await request(`${attemptsPath}/${attempt.id}`, { cookie: bob })).status, 404);
  }
  assert.equal(db.prepare('SELECT count(*) AS count FROM attempts WHERE id = ?').get(grammar.id).count, 1);
  const scopes = db.prepare('SELECT attempt_type, lesson_id FROM attempts WHERE user_id = ? ORDER BY submitted_at').all('account-a');
  assert.deepEqual(scopes.map(row => [row.attempt_type, row.lesson_id]), [
    ['lesson', 'k1'], ['mixed', null], ['mixed', null], ['mixed', null],
  ]);
});

test('mixed validation requires the saved full parent and its exact ordered missed snapshot for the requested skill', async t => {
  const { request } = await startStack(t);
  const send = (body, cookie = alice) => request(attemptsPath, { method: 'POST', body, cookie });
  const updatedQuestions = structuredClone(mixedQuestions);
  updatedQuestions[2].answer = 3;
  updatedQuestions[2].explanation = 'Giải thích trong bản chụp đã lưu của lượt gốc.';
  const original = makeMixedAttempt({ questions: updatedQuestions, choices: [0, 1, 2, null, 1, 2] });
  const invalidFull = [
    ['missing skill', makeMixedAttempt({ questions: mixedQuestions.slice(0, 4) })],
    ['repeated question', makeMixedAttempt({ questions: [...mixedQuestions, mixedQuestions[0]] })],
    ['a skill outside mixed practice', makeMixedAttempt({ questions: [...mixedQuestions,
      { ...mixedQuestions[0], id: 'r1-1', lessonId: 'r1', skill: 'Đọc hiểu' }] })],
    ['a question without a lesson ID', makeMixedAttempt({ questions: [...mixedQuestions, { ...mixedQuestions[0], id: 'extra', lessonId: undefined }] })],
    ['too many questions', makeMixedAttempt({ questions: Array.from({ length: 51 }, (_, index) =>
      index < 6 ? mixedQuestions[index] : { ...mixedQuestions[0], id: `k1-${index}` }) })],
    ['extra lesson scope', { ...original, lessonId: 'k1' }],
    ['wrong score', { ...original, correctCount: 5 }],
    ['wrong skill metadata', { ...original, questions: [{ ...original.questions[0], skill: 'Ngữ pháp' }, ...original.questions.slice(1)] }],
    ['wrong lesson metadata', { ...original, questions: [{ ...original.questions[0], lessonId: 'k2' }, ...original.questions.slice(1)] }],
  ];
  for (const [name, body] of invalidFull) {
    const result = await send(body);
    assert.equal(result.status, 400, name);
    assert.equal(result.body.error.code, 'INVALID_ATTEMPT', name);
  }

  // Learning draws twelve random questions, which Progress has never seen.
  const drawn = makeMixedAttempt({ questions: Array.from({ length: 12 }, (_, index) =>
    ({ ...mixedQuestions[Math.floor(index / 4) * 2], id: `${mixedQuestions[Math.floor(index / 4) * 2].lessonId}-${index + 1}` })) });
  assert.deepEqual(await send(drawn, bob), { status: 201, body: { attempt: drawn } });

  const lesson = makeAttempt();
  assert.equal((await send(lesson)).status, 201);
  assert.deepEqual(await send(original), { status: 201, body: { attempt: original } });
  const missed = original.questions.slice(2, 4);
  const retry = makeSkillRetry(original, 'vocabulary', missed);
  const missing = { ...retry, missedRetryOf: randomUUID() };
  const invalidRetries = [
    ['missing parent', missing],
    ['lesson parent', { ...retry, missedRetryOf: lesson.id }],
    ['self parent', { ...retry, missedRetryOf: retry.id }],
    ['without parent ID', { ...retry, missedRetryOf: undefined }],
    ['without skill', { ...retry, retrySkill: undefined }],
    ['invalid skill', { ...retry, retrySkill: 'listening' }],
    ['skill with no misses', makeSkillRetry(original, 'grammar', [original.questions[5]])],
    ['missing one missed question', makeSkillRetry(original, 'vocabulary', missed.slice(0, 1))],
    ['mixed skill questions', makeSkillRetry(original, 'vocabulary', [missed[0], original.questions[5]])],
    ['missed questions in wrong order', makeSkillRetry(original, 'vocabulary', missed.toReversed())],
    ['fixture content replacing a question in the saved snapshot',
      makeSkillRetry(original, 'vocabulary', mixedQuestions.slice(2, 4))],
  ];
  for (const [name, body] of invalidRetries) {
    const result = await send(body);
    assert.equal(result.status, 400, name);
    assert.equal(result.body.error.code, 'INVALID_ATTEMPT', name);
  }
  assert.deepEqual(await send(retry, bob), await send(missing, bob));
  assert.deepEqual(await request(attemptsPath, { cookie: bob }), { status: 200, body: { attempts: [drawn] } });
  assert.deepEqual(await send(retry), { status: 201, body: { attempt: retry } });
  const nested = await send(makeSkillRetry(retry, 'vocabulary', missed));
  assert.equal(nested.status, 400);
  assert.equal(nested.body.error.code, 'INVALID_ATTEMPT');
});

test('the N5 mock contract matches the existing exam sections and question metadata', async () => {
  const contractPath = new URL('../../../shared/api-contracts/mock-n5/exam.json', import.meta.url);
  const contract = JSON.parse(await readFile(contractPath, 'utf8'));
  assert.deepEqual(contract, {
    ...mockExam,
    questions: mockQuestions.map(({ id, lessonId, skill }) => ({
      id, ...(lessonId === undefined ? {} : { lessonId }), skill,
    })),
  });
});

test('full manual and partial timeout mock results round trip through Gateway with account scope and idempotency', async t => {
  const { request, db } = await startStack(t, { viaGateway: true });
  const send = (body, cookie = alice, expectedAccount) => request(attemptsPath, {
    method: 'POST', body, cookie, expectedAccount,
  });
  const lesson = makeAttempt();
  const full = makeMockResult('all', { choices: [0, 1, null, 0, 0, 2, null, 2, 0] });
  const partial = makeMockResult('reading', {
    choices: [null, 2, null], completionReason: 'timeout', submittedAt: '2026-12-25T08:06:00.000Z',
  });
  const otherOwner = makeMockResult('conversation', { choices: [0, 3] });
  full.questions[4].prompt = '閉館日はいつですか。';
  full.questions[4].explanation = 'Giải thích nằm trong bản chụp của lượt thi thử.';

  assert.equal((await send(lesson)).status, 201);
  assert.deepEqual(await send(full, alice, 'account-a'), { status: 201, body: { attempt: full } });
  assert.deepEqual(await send(otherOwner, bob, 'account-b'), { status: 201, body: { attempt: otherOwner } });
  const firstWrites = await Promise.all([send(partial), send(partial)]);
  assert.deepEqual(firstWrites.map(result => result.status).sort(), [200, 201]);
  for (const result of firstWrites) assert.deepEqual(result.body, { attempt: partial });

  const changed = { ...partial, completionReason: 'manual', correctCount: 0,
    answers: partial.answers.map(answer => ({ ...answer, selectedOption: null })) };
  assert.deepEqual(await send(changed, alice, 'account-a'), { status: 200, body: { attempt: partial } });
  const wrongSession = await send(partial, bob, 'account-a');
  assert.equal(wrongSession.status, 409);
  assert.equal(wrongSession.body.error.code, 'SESSION_CHANGED');

  assert.deepEqual(await request(attemptsPath, { cookie: alice }), {
    status: 200, body: { attempts: [partial, full, lesson] },
  });
  assert.deepEqual(await request(listPath, { cookie: alice }), { status: 200, body: { attempts: [lesson] } });
  assert.deepEqual(await request(attemptsPath, { cookie: bob }), { status: 200, body: { attempts: [otherOwner] } });
  for (const saved of [full, partial]) {
    const path = `${attemptsPath}/${saved.id}`;
    const detail = await request(path, { cookie: alice });
    assert.deepEqual(detail, { status: 200, body: { attempt: saved } });
    assert.equal((await request(path, { cookie: bob })).status, 404);
    assert.equal((await request(path)).status, 401);
    const sectionPoints = mockSectionScores(detail.body.attempt).map(({ id, correctCount, totalCount }) => [
      id, correctCount, totalCount,
    ]);
    assert.deepEqual(sectionPoints, saved === full ? [['language', 2, 4], ['reading', 2, 3], ['conversation', 1, 2]]
      : [['reading', 1, 3]]);
  }
  assert.equal(full.correctCount, 5);
  assert.equal(partial.answers.filter(answer => answer.selectedOption === null).length, 2);
  const stored = db.prepare('SELECT attempt_type, lesson_id FROM attempts WHERE id = ?').all(partial.id);
  assert.deepEqual(stored.map(row => [row.attempt_type, row.lesson_id]), [['mock', null]]);
});

test('mock validation checks the submitted exam scope, question metadata, choices, score and completion reason', async t => {
  const { request } = await startStack(t, { viaGateway: true });
  const full = makeMockResult('all');
  const partial = makeMockResult('reading', { completionReason: 'timeout', submittedAt: '2026-12-25T08:06:00.000Z' });
  const send = body => request(attemptsPath, { method: 'POST', body, cookie: alice });
  const setQuestionOrder = (value, order) => {
    value.questions = order.map(id => value.questions.find(question => question.id === id));
    value.answers = order.map(id => value.answers.find(answer => answer.questionId === id));
    value.questionIds = order;
  };
  const invalid = [
    ['unrecognized exam', full, value => { value.exam.id = 'n5-sample-v2'; }],
    ['unsupported scope', full, value => { value.exam.scope = 'practice'; }],
    ['wrong expected section count', full, value => { value.exam.scope = 'section'; }],
    ['incomplete full scope', partial, value => { value.exam.scope = 'all'; }],
    ['unexpected exam level', full, value => { value.level = 'N4'; }],
    ['missing exam', full, value => { delete value.exam; }],
    ['empty exam title', full, value => { value.exam.title = ''; }],
    ['wrong section order', full, value => {
      value.exam.sections.reverse();
      setQuestionOrder(value, value.exam.sections.flatMap(section => section.questionIds));
    }],
    ['unknown section', partial, value => { value.exam.sections[0].id = 'language'; }],
    ['non-matching time budget', partial, value => { value.exam.durationSeconds += 30; }],
    ['non-matching section duration', full, value => { value.exam.sections[0].durationSeconds += 30; }],
    ['wrong order within section', full, value => {
      value.exam.sections[0].questionIds.reverse();
      setQuestionOrder(value, value.exam.sections.flatMap(section => section.questionIds));
    }],
    ['wrong question sequence', partial, value => setQuestionOrder(value, value.questionIds.toReversed())],
    ['wrong question type', partial, value => { value.questions[0].skill = 'Nghe hiểu'; }],
    ['unexpected question lesson ID', partial, value => { value.questions[0].lessonId = 'r1'; }],
    ['removed question lesson ID', full, value => { delete value.questions[0].lessonId; }],
    ['duplicate choice labels', partial, value => { value.questions[0].options[1] = value.questions[0].options[0]; }],
    ['invalid selected index', partial, value => { value.answers[0].selectedOption = 4; }],
    ['missing skipped value', partial, value => { delete value.answers[0].selectedOption; }],
    ['inconsistent score', partial, value => { value.correctCount = 3; }],
    ['unknown completion reason', full, value => { value.completionReason = 'draft'; }],
    ['missing completion reason', full, value => { delete value.completionReason; }],
    ['lesson metadata on mock', full, value => { value.lessonId = 'k1'; }],
    ['lesson material on mock', full, value => { value.passage = '既存のテキスト'; }],
    ['mixed retry link on mock', full, value => { value.missedRetryOf = randomUUID(); }],
  ];
  for (const [name, fixture, mutate] of invalid) {
    const body = structuredClone(fixture);
    mutate(body);
    const result = await send(body);
    assert.equal(result.status, 400, name);
    assert.equal(result.body.error.code, 'INVALID_ATTEMPT', name);
  }
  assert.deepEqual(await request(attemptsPath, { cookie: alice }), { status: 200, body: { attempts: [] } });
  assert.deepEqual(await send(partial), { status: 201, body: { attempt: partial } });
  assert.deepEqual(await send(full), { status: 201, body: { attempt: full } });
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

test('only self-consistent k1 snapshots can be stored, including valid missed-question subsets', async t => {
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
    { ...attempt, questionIds: [], questions: [], answers: [], correctCount: 0, totalCount: 0 },
    Object.fromEntries(Object.entries(attempt).map(([key, value]) =>
      [key, ['questionIds', 'questions', 'answers'].includes(key) ? value.map(() => value[0]) : value])),
    JSON.parse(JSON.stringify(attempt).replaceAll('"k1-', '"k2-')),
    ...['k0', 'k', 'n5', 'K1', 'k1x', ['k1'], 'k1234567'].map(lessonId => ({ ...attempt, lessonId })),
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

test('a lesson Progress has never seen is saved and filtered by its ID', async t => {
  const { request, db } = await startStack(t, { viaGateway: true });
  const send = body => request(attemptsPath, { method: 'POST', body, cookie: alice });
  const attempts = [['k1', 'k42'], ['r1', 'r7'], ['l1', 'l12']].map(([source, id]) =>
    JSON.parse(JSON.stringify(makeAttempt({ lessonId: source })).replaceAll(`"${source}`, `"${id}`)));
  for (const attempt of attempts) {
    assert.deepEqual(await send(attempt), { status: 201, body: { attempt } }, attempt.lessonId);
    assert.deepEqual(await request(`${attemptsPath}?type=lesson&lessonId=${attempt.lessonId}`, { cookie: alice }),
      { status: 200, body: { attempts: [attempt] } });
  }
  assert.deepEqual(await request(`${attemptsPath}?lessonId=v99`, { cookie: alice }), { status: 200, body: { attempts: [] } });
  // Skill, passage and audio still have to match what the ID stands for.
  const { passage, ...withoutPassage } = attempts[1];
  assert.equal((await send({ ...withoutPassage, id: randomUUID() })).status, 400);
  assert.equal((await send(JSON.parse(JSON.stringify({ ...attempts[0], id: randomUUID() }).replaceAll('"k42', '"v42')))).status, 400);

  const insert = db.prepare(`INSERT INTO attempts (user_id, id, attempt_type, lesson_id, submitted_at, attempt_json)
    VALUES ('account-a', ?, 'lesson', ?, 0, '{}')`);
  for (const lessonId of ['k0', 'k', 'k1x', 'n5', '', null]) {
    assert.throws(() => insert.run(randomUUID(), lessonId), /CHECK constraint failed/, String(lessonId));
  }
});

function storedRows(db, includeType = false) {
  const fields = includeType ? 'user_id, id, attempt_type, lesson_id, submitted_at, attempt_json'
    : 'user_id, id, lesson_id, submitted_at, attempt_json';
  return db.prepare(`SELECT ${fields} FROM attempts ORDER BY user_id, id`).all();
}
const appliedMigrations = db => db.prepare('SELECT version, applied_at FROM schema_migrations ORDER BY version').all();

async function createLegacyDatabase(t, versions, attempts) {
  const directory = await mkdtemp(join(tmpdir(), 'nihongo-progress-legacy-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const databaseSource = join(directory, 'progress.sqlite');
  const legacy = openDatabase(databaseSource);
  try {
    legacy.exec('CREATE TABLE schema_migrations (version TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL) STRICT');
    const recordMigration = legacy.prepare('INSERT INTO schema_migrations VALUES (?, ?)');
    for (const version of versions) {
      legacy.exec(await readFile(new URL(`../migrations/${version}`, import.meta.url), 'utf8'));
      recordMigration.run(version, '2026-12-20T08:00:00.000Z');
    }
    const includeType = versions.includes(mixedMigration);
    const insert = includeType
      ? legacy.prepare('INSERT INTO attempts (user_id, id, attempt_type, lesson_id, submitted_at, attempt_json) VALUES (?, ?, ?, ?, ?, ?)')
      : legacy.prepare('INSERT INTO attempts (user_id, id, lesson_id, submitted_at, attempt_json) VALUES (?, ?, ?, ?, ?)');
    for (const [account, attempt] of attempts) {
      const type = includeType ? [attempt.type] : [];
      insert.run(account, attempt.id, ...type, attempt.lessonId ?? null,
        Date.parse(attempt.submittedAt), JSON.stringify(attempt, null, 2));
    }
    return { databaseSource, expectedRows: storedRows(legacy, includeType), expectedMigrations: appliedMigrations(legacy) };
  } finally {
    legacy.close();
  }
}

test('migrating a Sprint 13 SQLite copy preserves exact k1 rows, owners and retry links', async t => {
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
  const versions = [initialMigration];
  const { databaseSource, expectedRows, expectedMigrations } = await createLegacyDatabase(t, versions, [
    ['account-a', original], ['account-a', missed], ['account-b', otherOwner],
  ]);

  const { db, request } = await startStack(t, { databaseSource, appliedMigrations: versions, viaGateway: true });
  assert.equal(expectedRows.length, 3);
  assert.deepEqual(storedRows(db), expectedRows);
  assert.deepEqual(appliedMigrations(db).map(row => row.version), migrationVersions);
  assert.deepEqual(appliedMigrations(db).slice(0, 1), expectedMigrations);
  assert.deepEqual(migrateDatabase(db), []);
  assert.deepEqual(storedRows(db), expectedRows);
  assert.deepEqual(await request(listPath, { cookie: alice }), { status: 200, body: { attempts: [missed, original] } });
  assert.deepEqual(await request(attemptsPath, { cookie: bob }), { status: 200, body: { attempts: [otherOwner] } });
  for (const [cookie, attempt] of [[alice, original], [alice, missed], [bob, otherOwner]]) {
    assert.deepEqual(await request(`${attemptsPath}/${attempt.id}`, { cookie }), { status: 200, body: { attempt } });
  }
  assert.equal((await request(`${attemptsPath}/${missed.id}`, { cookie: bob })).status, 404);
  assert.deepEqual(await request(attemptsPath, { method: 'POST', cookie: alice, body: otherOwner }),
    { status: 200, body: { attempt: original } });
  assert.deepEqual(storedRows(db), expectedRows);
  const newAttempt = makeAttempt({ lessonId: 'r1' });
  assert.equal((await request(attemptsPath, { method: 'POST', cookie: alice, body: newAttempt })).status, 201);
  assert.equal(storedRows(db).length, 4);
});

test('migrating a Sprint 14 SQLite copy preserves exact rows and saved reading and listening material', async t => {
  const kanji = makeAttempt();
  const reading = makeAttempt({ lessonId: 'r1', submittedAt: '2026-12-24T10:00:00.000Z' });
  const listening = makeAttempt({ lessonId: 'l1', submittedAt: '2026-12-24T11:00:00.000Z' });
  const otherOwner = makeAttempt({ id: kanji.id, choices: [0, 1, 2, 3] });
  reading.passage = '図書館は土曜日に休みです。\n日曜日は開いています。';
  listening.listening.audioPath = '/audio/n5/cafe-sprint14.wav';
  listening.listening.transcript[0].text = 'こんにちは。';
  const versions = [initialMigration, n5Migration];
  const { databaseSource, expectedRows, expectedMigrations } = await createLegacyDatabase(t, versions, [
    ['account-a', kanji], ['account-a', reading], ['account-a', listening], ['account-b', otherOwner],
  ]);

  const { db, request } = await startStack(t, { databaseSource, appliedMigrations: versions, viaGateway: true });
  assert.equal(expectedRows.length, 4);
  assert.deepEqual(storedRows(db), expectedRows);
  assert.deepEqual(appliedMigrations(db).slice(0, 2), expectedMigrations);
  assert.equal(db.prepare("SELECT count(*) AS count FROM attempts WHERE attempt_type = 'lesson'").get().count, 4);
  assert.deepEqual(migrateDatabase(db), []);
  assert.deepEqual(storedRows(db), expectedRows);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');

  assert.deepEqual(await request(attemptsPath, { cookie: alice }), {
    status: 200, body: { attempts: [listening, reading, kanji] },
  });
  assert.deepEqual(await request(listPath, { cookie: alice }), { status: 200, body: { attempts: [kanji] } });
  assert.deepEqual(await request(listPath, { cookie: bob }), { status: 200, body: { attempts: [otherOwner] } });
  for (const attempt of [kanji, reading, listening]) {
    assert.deepEqual(await request(`${attemptsPath}/${attempt.id}`, { cookie: alice }), {
      status: 200, body: { attempt },
    });
  }
  assert.equal((await request(`${attemptsPath}/${listening.id}`, { cookie: bob })).status, 404);
  const mixed = makeMixedAttempt();
  assert.deepEqual(await request(attemptsPath, { method: 'POST', cookie: alice, body: mixed }),
    { status: 201, body: { attempt: mixed } });
  assert.equal(storedRows(db).length, 5);
});

test('migrating a Sprint 15 SQLite copy preserves lesson, mixed and skill retry rows before storing mock results', async t => {
  const kanji = makeAttempt();
  const reading = makeAttempt({ lessonId: 'r1', submittedAt: '2026-12-24T09:15:00.000Z' });
  const listening = makeAttempt({ lessonId: 'l1', submittedAt: '2026-12-24T09:30:00.000Z' });
  const mixed = makeMixedAttempt({ choices: [0, 1, 0, 3, 1, null] });
  const vocabulary = makeSkillRetry(mixed, 'vocabulary', [mixed.questions[2]]);
  const grammar = makeSkillRetry(mixed, 'grammar', [mixed.questions[5]], '2026-12-24T12:00:00.000Z');
  const otherOwner = makeAttempt({ id: kanji.id, choices: [0, 1, 2, 3] });
  const olderAttempts = [kanji, reading, listening, mixed, vocabulary, grammar];
  const versions = [initialMigration, n5Migration, mixedMigration];
  const { databaseSource, expectedRows, expectedMigrations } = await createLegacyDatabase(t, versions, [
    ...olderAttempts.map(attempt => ['account-a', attempt]), ['account-b', otherOwner],
  ]);
  const { db, request } = await startStack(t, { databaseSource, appliedMigrations: versions, viaGateway: true });

  assert.equal(expectedRows.length, 7);
  assert.deepEqual(storedRows(db, true), expectedRows);
  assert.deepEqual(appliedMigrations(db).slice(0, versions.length), expectedMigrations);
  assert.deepEqual(appliedMigrations(db).map(row => row.version), migrationVersions);
  assert.deepEqual(migrateDatabase(db), []);
  assert.deepEqual(storedRows(db, true), expectedRows);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');

  assert.deepEqual(await request(attemptsPath, { cookie: alice }), {
    status: 200, body: { attempts: olderAttempts.toReversed() },
  });
  assert.deepEqual(await request(listPath, { cookie: alice }), { status: 200, body: { attempts: [kanji] } });
  assert.deepEqual(await request(attemptsPath, { cookie: bob }), { status: 200, body: { attempts: [otherOwner] } });
  for (const attempt of olderAttempts) {
    const detailPath = `${attemptsPath}/${attempt.id}`;
    assert.deepEqual(await request(detailPath, { cookie: alice }), { status: 200, body: { attempt } });
    if (attempt.id !== kanji.id) assert.equal((await request(detailPath, { cookie: bob })).status, 404);
  }

  const mock = makeMockResult('language');
  assert.deepEqual(await request(attemptsPath, { method: 'POST', cookie: alice, body: mock }),
    { status: 201, body: { attempt: mock } });
  const rowsAfterMock = storedRows(db, true);
  assert.equal(rowsAfterMock.length, 8);
  assert.deepEqual(rowsAfterMock.filter(row => row.attempt_type !== 'mock'), expectedRows);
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

test('migrating a Sprint 18 SQLite copy preserves every row before storing a new lesson', async t => {
  const olderAttempts = [
    makeAttempt(),
    makeAttempt({ lessonId: 'l1', submittedAt: '2026-12-24T09:30:00.000Z' }),
    makeMixedAttempt({ choices: [0, 1, 0, 3, 1, null] }),
    makeMockResult('all'),
  ];
  const otherOwner = makeAttempt({ id: olderAttempts[0].id, choices: [0, 1, 2, 3] });
  const versions = migrationVersions.slice(0, migrationVersions.indexOf(anyLessonMigration));
  const { databaseSource, expectedRows, expectedMigrations } = await createLegacyDatabase(t, versions, [
    ...olderAttempts.map(attempt => ['account-a', attempt]), ['account-b', otherOwner],
  ]);
  const { db, request } = await startStack(t, { databaseSource, appliedMigrations: versions, viaGateway: true });

  assert.equal(expectedRows.length, 5);
  assert.deepEqual(storedRows(db, true), expectedRows);
  assert.deepEqual(appliedMigrations(db).slice(0, versions.length), expectedMigrations);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'attempts_%' ORDER BY name").all()
    .map(row => row.name), ['attempts_account_history', 'attempts_history']);
  assert.deepEqual(await request(attemptsPath, { cookie: alice }), { status: 200, body: { attempts: olderAttempts.toReversed() } });
  assert.deepEqual(await request(attemptsPath, { cookie: bob }), { status: 200, body: { attempts: [otherOwner] } });

  const added = JSON.parse(JSON.stringify(makeAttempt({ submittedAt: '2026-12-28T09:00:00.000Z' })).replaceAll('"k1', '"k4'));
  assert.equal((await request(attemptsPath, { method: 'POST', cookie: alice, body: added })).status, 201);
  assert.deepEqual(storedRows(db, true).filter(row => row.lesson_id !== 'k4'), expectedRows);
});

const emptyStudy = { learned: [], review: [], schedule: {}, settings: {} };

test('study lists and settings round trip through Gateway and stay with their account', async t => {
  const { request } = await startStack(t, { viaGateway: true });
  const change = (body, cookie = alice) => request(studyPath, { method: 'PATCH', cookie, body });
  assert.deepEqual(await request(studyPath, { cookie: alice }), { status: 200, body: { study: emptyStudy } });

  const settings = { level: 'N4', dailyQuizzes: 3, furigana: true, name: 'Lan', onboarded: true };
  assert.deepEqual(await change({ learned: { add: ['k1'] }, review: { add: ['v1', 'k3', 'r1'] }, settings }), {
    status: 200, body: { study: { learned: ['k1'], review: ['v1', 'k3', 'r1'], schedule: {}, settings } },
  });
  const changed = await change({ review: { add: ['l1'], remove: ['k3'] }, settings: { level: 'N5' } });
  const expected = { learned: ['k1'], review: ['v1', 'r1', 'l1'], schedule: {}, settings: { ...settings, level: 'N5' } };
  assert.deepEqual(changed, { status: 200, body: { study: expected } });
  assert.deepEqual(await request(studyPath, { cookie: alice }), changed);
  assert.deepEqual(await request(studyPath, { cookie: bob }), { status: 200, body: { study: emptyStudy } });
});

test('repeated and concurrent study changes from two devices keep both', async t => {
  const { request } = await startStack(t);
  const change = body => request(studyPath, { method: 'PATCH', cookie: alice, body });
  await change({ review: { add: ['k1', 'k2'] } });
  await Promise.all([
    change({ review: { add: ['v1'] }, settings: { furigana: true } }),
    change({ review: { remove: ['k1'] }, settings: { dailyQuizzes: 5 } }),
    change({ review: { remove: ['k1'] } }),
  ]);
  // A resend after a lost response, and a removal of a lesson that is not in the list.
  const repeated = await change({ review: { add: ['v1', 'v1'], remove: ['g1'] } });
  assert.deepEqual(repeated.body.study, { learned: [], review: ['k2', 'v1'], schedule: {}, settings: { furigana: true, dailyQuizzes: 5 } });
  // Adding a lesson again after removing it makes it the newest.
  assert.deepEqual((await change({ review: { remove: ['k2'] } })).body.study.review, ['v1']);
  assert.deepEqual((await change({ review: { add: ['k2'] } })).body.study.review, ['v1', 'k2']);
});

test('a review schedule follows its lesson in the review list', async t => {
  const { request } = await startStack(t, { viaGateway: true });
  const change = async body => (await request(studyPath, { method: 'PATCH', cookie: alice, body })).body.study;
  const first = { stage: 1, dueOn: '2027-01-02' };
  const later = { stage: 2, dueOn: '2027-01-05' };
  // Saved and rated in one request, as a guest's list arrives at sign-in. v1 was never rated.
  let study = await change({ review: { add: ['v1', 'k1'] }, schedule: { k1: first } });
  assert.deepEqual([study.review, study.schedule], [['v1', 'k1'], { k1: first }]);
  // A resend, a newer rating, and adding the lesson again leave its place and schedule intact.
  await change({ schedule: { k1: later } });
  study = await change({ review: { add: ['k1'] }, schedule: { k1: later } });
  assert.deepEqual([study.review, study.schedule], [['v1', 'k1'], { k1: later }]);
  // Another device removed the lesson before this rating arrived. Only the review list has schedules.
  study = await change({ learned: { add: ['g1'] }, review: { remove: ['k1'] } });
  assert.deepEqual(study.schedule, {});
  study = await change({ schedule: { k1: later, g1: later } });
  assert.deepEqual([study.review, study.schedule], [['v1'], {}]);
  assert.deepEqual((await change({ review: { add: ['k1'] } })).schedule, {});
  assert.deepEqual((await request(studyPath, { cookie: bob })).body.study, emptyStudy);
});

test('the schedule migration keeps the study lists of a Sprint 21 database', async t => {
  const versions = migrationVersions.slice(0, migrationVersions.indexOf(scheduleMigration));
  const { databaseSource } = await createLegacyDatabase(t, versions, [['account-a', makeAttempt()]]);
  const older = openDatabase(databaseSource);
  older.exec(`INSERT INTO study_lessons (user_id, list, lesson_id)
    VALUES ('account-a', 'review', 'r1'), ('account-a', 'learned', 'k1'), ('account-a', 'review', 'k1')`);
  older.close();
  const { db, request } = await startStack(t, { databaseSource, appliedMigrations: versions });
  assert.deepEqual((await request(studyPath, { cookie: alice })).body.study, { ...emptyStudy, learned: ['k1'], review: ['r1', 'k1'] });
  assert.equal((await request(attemptsPath, { cookie: alice })).body.attempts.length, 1);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  // The table itself refuses half a schedule and one outside the review list.
  for (const update of ["stage = 1 WHERE list = 'review'", "stage = 1, due_on = '2027-01-01' WHERE list = 'learned'"]) {
    assert.throws(() => db.exec(`UPDATE study_lessons SET ${update}`), /CHECK constraint/);
  }
});

test('study changes need a session and an invalid request changes nothing', async t => {
  const { request, db } = await startStack(t);
  const change = (body, options = { cookie: alice }) => request(studyPath, { method: 'PATCH', body, ...options });
  for (const response of [await request(studyPath), await change({ learned: { add: ['k1'] } }, {})]) {
    assert.deepEqual([response.status, response.body.error.code], [401, 'AUTH_REQUIRED']);
  }
  const stale = await change({ learned: { add: ['k1'] } }, { cookie: bob, expectedAccount: 'account-a' });
  assert.deepEqual([stale.status, stale.body.error.code], [409, 'SESSION_CHANGED']);

  const valid = { learned: { add: ['k1'] } };
  for (const body of [
    [], null, 'k1', { ...valid, quizResults: [] }, { ...valid, review: ['k1'] }, { ...valid, review: { add: 'k1' } },
    { ...valid, review: { set: ['k1'] } }, { ...valid, review: { add: ['x1'] } }, { ...valid, review: { remove: [1] } },
    { ...valid, review: { add: ['k2'], remove: ['k2'] } }, { ...valid, review: { add: Array(501).fill('k1') } },
    { ...valid, settings: null }, { ...valid, settings: { level: 'N6' } }, { ...valid, settings: { dailyQuizzes: 0 } },
    { ...valid, settings: { dailyQuizzes: '2' } }, { ...valid, settings: { furigana: 1 } },
    { ...valid, settings: { name: 'a'.repeat(81) } }, { ...valid, settings: { theme: 'dark' } },
    { ...valid, settings: { toString: true } },
    { ...valid, schedule: null }, { ...valid, schedule: ['k1'] }, { ...valid, schedule: { k1: null } },
    { ...valid, schedule: { x1: { stage: 1, dueOn: '2027-01-01' } } }, { ...valid, schedule: { k1: { stage: 1 } } },
    { ...valid, schedule: { k1: { stage: 6, dueOn: '2027-01-01' } } }, { ...valid, schedule: { k1: { stage: 0.5, dueOn: '2027-01-01' } } },
    { ...valid, schedule: { k1: { stage: 1, dueOn: '2027-02-30' } } }, { ...valid, schedule: { k1: { stage: 1, dueOn: '2027-01-01T00:00:00Z' } } },
    { ...valid, schedule: { k1: { stage: 1, dueOn: '2027-01-01', ease: 2 } } },
  ]) {
    const response = await change(body);
    assert.deepEqual([response.status, response.body.error?.code], [400, 'INVALID_STUDY'], JSON.stringify(body)?.slice(0, 80));
  }
  assert.deepEqual((await request(studyPath, { cookie: alice })).body.study, emptyStudy);
  assert.equal(db.prepare('SELECT count(*) AS count FROM study_lessons').get().count, 0);

  for (const [path, method] of [[studyPath, 'POST'], [studyPath, 'DELETE'], [attemptsPath, 'PATCH']]) {
    assert.equal((await request(path, { method, cookie: alice })).status, 405, `${method} ${path}`);
  }
});

test('health does not depend on Auth and fails when the database cannot be read', async t => {
  const { request, auth, authRequests, db } = await startStack(t);
  await close(auth);
  assert.deepEqual(await request('/health'), { status: 200, body: { status: 'ok' } });
  assert.deepEqual(authRequests, []);
  db.exec('DROP TABLE schema_migrations');
  t.mock.method(console, 'error', () => {});
  assert.equal((await request('/health')).status, 500);
});
