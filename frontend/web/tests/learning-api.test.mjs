import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LearningApiError, parseK1Lesson, parseK1Questions, requestLearning } from '../src/learningApi.ts';
import { createQuizAttempt, gradeQuiz } from '../src/quiz.ts';

const fixture = name => JSON.parse(readFileSync(new URL(`../../../shared/api-contracts/learning-k1/${name}.json`, import.meta.url), 'utf8'));
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
const isKind = kind => error => error instanceof LearningApiError && error.kind === kind;

test('the published lesson and all four ordered questions map directly to existing UI types', () => {
  assert.deepEqual(parseK1Lesson(fixture('lesson')), fixture('lesson'));
  assert.deepEqual(parseK1Questions(fixture('questions')), fixture('questions'));
});

test('incomplete lessons, wrong scope and missing/invalid examples are rejected', () => {
  const lesson = fixture('lesson');
  for (const value of [null, [], { data: lesson }, ...['title', 'reading', 'meaning', 'detail', 'topic'].map(field => ({ ...lesson, [field]: ' ' })),
    { ...lesson, id: 'k2' }, { ...lesson, level: 'N4' }, { ...lesson, skill: 'Từ vựng' }, { ...lesson, japanese: '水' },
    { ...lesson, examples: [] }, { ...lesson, examples: [lesson.examples[0]] },
    { ...lesson, examples: [{ ...lesson.examples[0], reading: null }, lesson.examples[1]] }]) {
    assert.throws(() => parseK1Lesson(value), isKind('contract'));
  }
});

test('question count, identities/order, scope, content, options and answer indexes are validated before a session', () => {
  const questions = fixture('questions');
  for (const value of [null, {}, [], questions.slice(0, 3), [...questions, questions[0]], questions.toReversed(),
    ...[{ id: questions[1].id }, { lessonId: 'k2' }, { level: 'N4' }, { skill: 'Từ vựng' }, { topic: '' },
      { prompt: '' }, { explanation: null }, { options: ['one'] }, { options: ['a', 'a'] }, { options: ['a', ''] },
      { options: 'a,b' }, { answer: -1 }, { answer: 4 }, { answer: 0.5 }, { answer: '0' }]
      .map(change => [{ ...questions[0], ...change }, ...questions.slice(1)])]) {
    assert.throws(() => parseK1Questions(value), isKind('contract'));
  }
});

test('requests use the configured API prefix and preserve server content; attempts snapshot the fetched data', async t => {
  const source = fixture('questions');
  source[0].prompt = 'Nội dung mới từ máy chủ';
  source[0].answer = 1;
  let call;
  t.mock.method(globalThis, 'fetch', async (url, init) => { call = { url, init }; return json(source); });
  const controller = new AbortController();
  const loaded = await requestLearning('/lessons/k1/questions', parseK1Questions, controller.signal, 'https://learning.example/api/');
  assert.equal(call.url, 'https://learning.example/api/lessons/k1/questions');
  assert.equal(call.init.cache, 'no-store');
  assert.equal(call.init.headers.Accept, 'application/json');
  const attempt = createQuizAttempt(loaded, { type: 'lesson', lessonId: 'k1', level: 'N5' });
  loaded[0].prompt = 'Changed after start';
  loaded[0].options.reverse();
  loaded[0].answer = 0;
  assert.equal(attempt.questions[0].prompt, 'Nội dung mới từ máy chủ');
  assert.deepEqual(attempt.questions[0].options, fixture('questions')[0].options);
  const result = gradeQuiz(attempt, [1, 1, null, 3]);
  assert.equal(result.correctCount, 3);
  assert.deepEqual(result.answers.map(answer => answer.selectedOption), [1, 1, null, 3]);
});

test('only the explicit k1 LESSON_NOT_FOUND response is classified as a missing lesson', async t => {
  const missing = { error: { code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học.', lessonId: 'k1' } };
  const fetch = t.mock.method(globalThis, 'fetch', async () => json(missing, 404));
  await assert.rejects(requestLearning('/lessons/k1', parseK1Lesson), isKind('not-found'));
  for (const response of [json({ error: { ...missing.error, lessonId: 'unknown' } }, 404),
    json({ error: { code: 'NOT_FOUND' } }, 404), new Response('<h1>Not found</h1>', { status: 404 })]) {
    fetch.mock.mockImplementation(async () => response);
    await assert.rejects(requestLearning('/lessons/k1', parseK1Lesson), isKind('http'));
  }
});

test('HTTP, network and invalid success payloads remain distinct and retry calls fetch again', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('Unavailable', { status: 503 }));
  await assert.rejects(requestLearning('/lessons/k1', parseK1Lesson), isKind('http'));
  fetch.mock.mockImplementation(async () => { throw new TypeError('offline'); });
  await assert.rejects(requestLearning('/lessons/k1', parseK1Lesson), isKind('network'));
  for (const response of [new Response('not json', { headers: { 'Content-Type': 'application/json' } }),
    new Response('<html>Vite fallback</html>'), json({}), json({ data: fixture('lesson') })]) {
    fetch.mock.mockImplementation(async () => response);
    await assert.rejects(requestLearning('/lessons/k1', parseK1Lesson), isKind('contract'));
  }
  fetch.mock.mockImplementation(async () => json(fixture('lesson')));
  assert.deepEqual(await requestLearning('/lessons/k1', parseK1Lesson), fixture('lesson'));
  assert.equal(fetch.mock.callCount(), 7);
});

test('timeouts become a visible retryable connection error; navigation aborts are preserved', async t => {
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort(new DOMException('Timed out', 'TimeoutError')));
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => { signal.throwIfAborted(); });
  await assert.rejects(requestLearning('/lessons/k1', parseK1Lesson), error => isKind('network')(error) && /quá lâu/.test(error.message));
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(requestLearning('/lessons/k1', parseK1Lesson, controller.signal), error => error.name === 'AbortError');
});

test('a connection failure while reading the response body is not reported as invalid JSON', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, status: 200,
    headers: new Headers({ 'Content-Type': 'application/json' }),
    json: async () => { throw new TypeError('Connection closed while reading'); },
  }));
  await assert.rejects(requestLearning('/lessons/k1', parseK1Lesson), isKind('network'));
});
