import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LearningApiError } from '../src/learningApi.ts';
import { isAccountQuizAttempt, loadProgressAttempt, loadProgressAttempts, ProgressSessionError, saveProgressAttempt } from '../src/progressApi.ts';
import { createQuizAttempt, gradeQuiz } from '../src/quiz.ts';
import { k1Choices, k1Questions } from './fixtures/k1.ts';

const signal = () => new AbortController().signal;
const json = (data, status = 200) => Response.json(data, { status });
const createAttempt = () => gradeQuiz(createQuizAttempt(k1Questions, { type: 'lesson', lessonId: 'k1', level: 'N5' }), k1Choices);
const apiLessons = ['k1', 'k2', 'v1', 'g1', 'r1', 'l1'];

function createApiAttempt(lessonId) {
  const contract = lessonId === 'l1' ? 'listening-l1' : `learning-${lessonId}`;
  const directory = new URL(`../../../shared/api-contracts/${contract}/`, import.meta.url);
  const { title, passage, listening } = JSON.parse(readFileSync(new URL('lesson.json', directory), 'utf8'));
  const questions = JSON.parse(readFileSync(new URL('questions.json', directory), 'utf8'));
  return gradeQuiz(createQuizAttempt(questions, {
    type: 'lesson', lessonId, level: 'N5', lessonTitle: title,
    ...(passage ? { passage } : {}), ...(listening ? { listening } : {}),
  }), questions.map(question => question.answer));
}

test('the k1 progress client sends the same attempt and account across a retry', async t => {
  const attempt = createAttempt();
  const submissions = [];
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(path, '/api/progress/attempts');
    assert.equal(init.method, 'POST');
    assert.equal(init.credentials, 'same-origin');
    assert.equal(init.headers['X-Progress-Account'], 'account-a');
    submissions.push(init.body);
    return submissions.length === 1 ? json({ error: { message: 'Dịch vụ đang gián đoạn.' } }, 503)
      : json({ attempt }, 200);
  });
  await assert.rejects(saveProgressAttempt(attempt, 'account-a', signal()), /Dịch vụ đang gián đoạn/);
  assert.deepEqual(await saveProgressAttempt(attempt, 'account-a', signal()), attempt);
  assert.deepEqual(submissions, [JSON.stringify(attempt), JSON.stringify(attempt)]);
});

test('progress reads all six account lesson snapshots in the server order', async t => {
  const attempts = apiLessons.map(createApiAttempt).reverse();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(init.method, 'GET');
    assert.equal(init.headers['X-Progress-Account'], 'account-a');
    requests.push(path);
    if (path === '/api/progress/attempts') return json({ attempts });
    return json({ attempt: attempts.find(attempt => path === `/api/progress/attempts/${attempt.id}`) });
  });
  assert.deepEqual(await loadProgressAttempts('account-a', signal()), attempts);
  assert.deepEqual(requests, ['/api/progress/attempts']);
  for (const attempt of attempts) {
    assert.equal(isAccountQuizAttempt(attempt), true);
    assert.deepEqual(await loadProgressAttempt(attempt.id, 'account-a', signal()), attempt);
  }
  const attempt = attempts[0];
  assert.equal(isAccountQuizAttempt({ ...attempt, type: 'mixed' }), false);
  assert.equal(isAccountQuizAttempt({ ...attempt, level: 'N4' }), false);
  assert.equal(isAccountQuizAttempt({ ...attempt, lessonId: 'mock-only' }), false);
});

test('progress rejects a mismatched snapshot or missing lesson material', async t => {
  const attempt = createAttempt();
  const reading = createApiAttempt('r1');
  const listening = createApiAttempt('l1');
  let detail = attempt;
  t.mock.method(globalThis, 'fetch', async () => json({ attempt: detail }));
  assert.deepEqual(await loadProgressAttempt(attempt.id, 'account-a', signal()), attempt);
  for (const [id, value] of [
    [attempt.id, { ...attempt, questions: undefined }],
    [attempt.id, { ...attempt, id: 'another-id' }],
    [reading.id, { ...reading, passage: '' }],
    [listening.id, { ...listening, listening: { ...listening.listening, audioPath: 'https://example.test/l1.wav' } }],
    [listening.id, { ...listening, listening: { ...listening.listening, transcript: [] } }],
  ]) {
    detail = value;
    await assert.rejects(loadProgressAttempt(id, 'account-a', signal()),
      error => error instanceof LearningApiError && error.kind === 'contract');
  }
});

test('the progress client distinguishes a changed session and an inaccessible result', async t => {
  let status = 409;
  t.mock.method(globalThis, 'fetch', async () => json({ error: { code: 'SESSION_CHANGED', message: 'Phiên đăng nhập đã đổi.' } }, status));
  await assert.rejects(loadProgressAttempts('account-a', signal()), ProgressSessionError);
  status = 401;
  await assert.rejects(loadProgressAttempts('account-a', signal()), ProgressSessionError);
  status = 404;
  await assert.rejects(loadProgressAttempt('attempt-a', 'account-b', signal()),
    error => error instanceof LearningApiError && error.kind === 'not-found');
});
