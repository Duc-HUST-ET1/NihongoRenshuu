import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LearningApiError } from '../src/learningApi.ts';
import { createMockAttempt, mockExam, mockQuestions, mockSectionScores } from '../src/mock.ts';
import { isAccountQuizAttempt, loadProgressAttempt, loadProgressAttempts, progressFilterSearch, ProgressSessionError, readProgressFilters, saveProgressAttempt } from '../src/progressApi.ts';
import { createQuizAttempt, gradeQuiz } from '../src/quiz.ts';
import { k1Choices, k1Questions } from './fixtures/k1.ts';

const signal = () => new AbortController().signal;
const json = (data, status = 200) => Response.json(data, { status });
const createAttempt = () => gradeQuiz(createQuizAttempt(k1Questions, { type: 'lesson', lessonId: 'k1', level: 'N5' }), k1Choices);
const apiLessons = ['k1', 'k2', 'v1', 'g1', 'r1', 'l1'];
const mixedQuestions = JSON.parse(readFileSync(new URL('../../../shared/api-contracts/practice-n5-mixed/questions.json', import.meta.url), 'utf8'));
const mixedScope = { type: 'mixed', level: 'N5' };

const mockResult = (scope, completionReason) => {
  const attempt = createMockAttempt(scope);
  return {
    ...gradeQuiz(attempt, attempt.questions.map((question, index) => index % 2 ? null : question.answer)),
    completionReason,
  };
};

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

test('progress filters round-trip through the URL and discard invalid combinations', () => {
  const cases = [
    ['', {}],
    ['type=mixed', { type: 'mixed' }],
    ['type=mock&lessonId=k1', { type: 'mock' }],
    ['type=lesson', { type: 'lesson' }],
    ['lessonId=k1', { type: 'lesson', lessonId: 'k1' }],
    ['type=lesson&lessonId=r1', { type: 'lesson', lessonId: 'r1' }],
    ['type=lesson&lessonId=k3', { type: 'lesson' }],
    ['type=lesson&lessonId=k1&lessonId=k2', { type: 'lesson' }],
    ['type=mixed&type=mock', {}],
    ['type=unknown&lessonId=k1', {}],
  ];
  for (const [value, expected] of cases) {
    const filters = readProgressFilters(new URLSearchParams(value));
    assert.deepEqual(filters, expected);
    assert.deepEqual(readProgressFilters(new URLSearchParams(progressFilterSearch(filters))), expected);
  }
  const base = new URLSearchParams('type=lesson&lessonId=k1&from=dashboard');
  assert.equal(progressFilterSearch({ type: 'mock' }, base), '?from=dashboard&type=mock');
  assert.equal(progressFilterSearch({}, base), '?from=dashboard');
  assert.equal(base.toString(), 'type=lesson&lessonId=k1&from=dashboard');
});

test('progress sends the selected account and filters, then retries the same request', async t => {
  const lesson = createAttempt();
  const mock = mockResult('reading', 'manual');
  const mixed = gradeQuiz(createQuizAttempt(mixedQuestions, mixedScope), [0, 1, 0, 3, 1, null]);
  const requests = [];
  const rows = new Map([
    ['/api/progress/attempts', [mock, mixed, lesson]],
    ['/api/progress/attempts?type=lesson', [lesson]],
    ['/api/progress/attempts?type=lesson&lessonId=k1', [lesson]],
    ['/api/progress/attempts?lessonId=k1', [lesson]],
    ['/api/progress/attempts?type=mixed', [mixed]],
    ['/api/progress/attempts?type=mock', [mock]],
  ]);
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(init.method, 'GET');
    requests.push([path, init.headers['X-Progress-Account']]);
    if (requests.length === 1) return json({ error: { message: 'Dịch vụ đang gián đoạn.' } }, 503);
    return json({ attempts: rows.get(path) });
  });

  const filters = { type: 'lesson', lessonId: 'k1' };
  await assert.rejects(loadProgressAttempts('account-a', signal(), filters), /Dịch vụ đang gián đoạn/);
  assert.deepEqual(await loadProgressAttempts('account-a', signal(), filters), [lesson]);
  assert.deepEqual(await loadProgressAttempts('account-a', signal(), { type: 'lesson' }), [lesson]);
  assert.deepEqual(await loadProgressAttempts('account-a', signal(), { lessonId: 'k1' }), [lesson]);
  assert.deepEqual(await loadProgressAttempts('account-a', signal(), { type: 'mixed' }), [mixed]);
  assert.deepEqual(await loadProgressAttempts('account-b', signal(), { type: 'mock' }), [mock]);
  assert.deepEqual(await loadProgressAttempts('account-b', signal()), [mock, mixed, lesson]);
  assert.deepEqual(requests, [
    ['/api/progress/attempts?type=lesson&lessonId=k1', 'account-a'],
    ['/api/progress/attempts?type=lesson&lessonId=k1', 'account-a'],
    ['/api/progress/attempts?type=lesson', 'account-a'],
    ['/api/progress/attempts?lessonId=k1', 'account-a'],
    ['/api/progress/attempts?type=mixed', 'account-a'],
    ['/api/progress/attempts?type=mock', 'account-b'],
    ['/api/progress/attempts', 'account-b'],
  ]);
});

test('progress saves mixed retries and reads lesson and mixed snapshots together', async t => {
  const parent = gradeQuiz(createQuizAttempt(mixedQuestions, mixedScope), [0, 1, 0, 3, 1, null]);
  const vocabulary = gradeQuiz(createQuizAttempt([mixedQuestions[2]], {
    ...mixedScope, missedRetryOf: parent.id, retrySkill: 'vocabulary',
  }), [2]);
  const grammar = gradeQuiz(createQuizAttempt([mixedQuestions[5]], {
    ...mixedScope, missedRetryOf: parent.id, retrySkill: 'grammar',
  }), [2]);
  const attempts = [grammar, createAttempt(), vocabulary, parent];
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(init.headers['X-Progress-Account'], 'account-a');
    if (init.method === 'POST') {
      assert.equal(path, '/api/progress/attempts');
      assert.deepEqual(JSON.parse(init.body), vocabulary);
      return json({ attempt: vocabulary }, 201);
    }
    if (path === '/api/progress/attempts') return json({ attempts });
    return json({ attempt: attempts.find(attempt => path === `/api/progress/attempts/${attempt.id}`) });
  });

  assert.equal(isAccountQuizAttempt(parent), true);
  assert.equal(isAccountQuizAttempt(vocabulary), true);
  assert.deepEqual(await saveProgressAttempt(vocabulary, 'account-a', signal()), vocabulary);
  assert.deepEqual(await loadProgressAttempts('account-a', signal()), attempts);
  assert.deepEqual(await loadProgressAttempt(grammar.id, 'account-a', signal()), grammar);
});

test('progress rejects an incomplete mixed run or an invalid retry relationship', async t => {
  const parent = gradeQuiz(createQuizAttempt(mixedQuestions, mixedScope), [0, 1, 0, 3, 1, null]);
  const retry = gradeQuiz(createQuizAttempt([mixedQuestions[2]], {
    ...mixedScope, missedRetryOf: parent.id, retrySkill: 'vocabulary',
  }), [2]);
  let attempt;
  t.mock.method(globalThis, 'fetch', async () => json({ attempt }));
  for (const invalid of [
    { ...parent, lessonId: 'k1' },
    gradeQuiz(createQuizAttempt(mixedQuestions.slice(0, 4), mixedScope), [0, 1, 0, 3]),
    { ...retry, missedRetryOf: undefined, retrySkill: undefined },
    { ...retry, missedRetryOf: undefined },
    { ...retry, retrySkill: undefined },
    { ...retry, retrySkill: 'listening' },
    { ...retry, missedRetryOf: retry.id },
  ]) {
    attempt = invalid;
    await assert.rejects(loadProgressAttempt(attempt.id, 'account-a', signal()),
      error => error instanceof LearningApiError && error.kind === 'contract');
  }
});

test('the mock sample and Progress contract agree on scope, durations, order and question metadata', () => {
  const contract = JSON.parse(readFileSync(new URL('../../../shared/api-contracts/mock-n5/exam.json', import.meta.url), 'utf8'));
  assert.deepEqual(contract, {
    ...mockExam, questions: mockQuestions.map(({ id, lessonId, skill }) => ({ id, ...(lessonId ? { lessonId } : {}), skill })),
  });
});

test('progress saves and reads the complete mock and a timed-out section with scores and reasons', async t => {
  const full = mockResult('all', 'manual');
  const section = mockResult('reading', 'timeout');
  const attempts = [section, full, createAttempt()];
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    assert.equal(init.headers['X-Progress-Account'], 'account-a');
    if (init.method === 'POST') {
      assert.equal(path, '/api/progress/attempts');
      assert.deepEqual(JSON.parse(init.body), full);
      return json({ attempt: full }, 201);
    }
    if (path === '/api/progress/attempts') return json({ attempts });
    return json({ attempt: section });
  });
  assert.equal(isAccountQuizAttempt(full), true);
  assert.equal(isAccountQuizAttempt({ ...section, lessonId: 'r1' }), false);
  assert.deepEqual(await saveProgressAttempt(full, 'account-a', signal()), full);
  assert.deepEqual(await loadProgressAttempts('account-a', signal()), attempts);
  const saved = await loadProgressAttempt(section.id, 'account-a', signal());
  assert.deepEqual(saved, section);
  assert.equal(saved.completionReason, 'timeout');
  assert.deepEqual(mockSectionScores(saved).map(({ id, correctCount, totalCount }) => [id, correctCount, totalCount]), [['reading', 2, 3]]);
});

test('progress rejects inconsistent mock sections and completion metadata', async t => {
  const full = mockResult('all', 'manual');
  let attempt;
  t.mock.method(globalThis, 'fetch', async () => json({ attempt }));
  for (const invalid of [
    { ...full, completionReason: undefined },
    { ...full, completionReason: 'quit' },
    { ...full, exam: { ...full.exam, scope: 'section' } },
    { ...full, exam: { ...full.exam, durationSeconds: 18 } },
    { ...full, exam: { ...full.exam, sections: [...full.exam.sections].reverse() } },
    { ...full, answers: [...full.answers].reverse() },
    { ...full, questions: [...full.questions].reverse() },
  ]) {
    attempt = invalid;
    await assert.rejects(loadProgressAttempt(full.id, 'account-a', signal()),
      error => error instanceof LearningApiError && error.kind === 'contract');
  }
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
