import assert from 'node:assert/strict';
import test from 'node:test';
import { LearningApiError } from '../src/learningApi.ts';
import { loadProgressAttempt, loadProgressAttempts, ProgressSessionError, saveProgressAttempt } from '../src/progressApi.ts';
import { createQuizAttempt, gradeQuiz } from '../src/quiz.ts';
import { k1Choices, k1Questions } from './fixtures/k1.ts';

const signal = () => new AbortController().signal;
const json = (data, status = 200) => Response.json(data, { status });
const createAttempt = () => gradeQuiz(createQuizAttempt(k1Questions, { type: 'lesson', lessonId: 'k1', level: 'N5' }), k1Choices);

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

test('progress reads are account-scoped and reject a missing or mismatched snapshot', async t => {
  const attempt = createAttempt();
  const requests = [];
  let detail = attempt;
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(init.method, 'GET');
    assert.equal(init.headers['X-Progress-Account'], 'account-a');
    requests.push(path);
    return path.includes('?') ? json({ attempts: [attempt] }) : json({ attempt: detail });
  });
  assert.deepEqual(await loadProgressAttempts('account-a', signal()), [attempt]);
  assert.deepEqual(await loadProgressAttempt(attempt.id, 'account-a', signal()), attempt);
  assert.deepEqual(requests, ['/api/progress/attempts?lessonId=k1', `/api/progress/attempts/${attempt.id}`]);
  for (const value of [{ ...attempt, questions: undefined }, { ...attempt, id: 'another-id' }]) {
    detail = value;
    await assert.rejects(loadProgressAttempt(attempt.id, 'account-a', signal()),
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
