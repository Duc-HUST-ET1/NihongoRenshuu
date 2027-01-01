import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { sampleLessons } from '../src/data.ts';
import { isApiLessonId, isCourseLessonId, isListeningLessonId, LearningApiError, loadLesson, loadLessonList, loadListeningLessonList, loadN5MixedQuestions, loadQuestions, n5MixedPractice, parseLesson, parseLessonList, parseN5MixedQuestions, parseQuestions, requestLearning } from '../src/learningApi.ts';
import { createQuizAttempt, gradeQuiz, quizReview, quizScore } from '../src/quiz.ts';

const fixture = (name, id = 'k1') => JSON.parse(readFileSync(new URL(`../../../shared/api-contracts/${id === 'l1' ? 'listening' : 'learning'}-${id}/${name}.json`, import.meta.url), 'utf8'));
const mixedFixture = name => JSON.parse(readFileSync(new URL(`../../../shared/api-contracts/practice-n5-mixed/${name}.json`, import.meta.url), 'utf8'));
const parseK1Lesson = value => parseLesson(value, 'k1');
const parseK1Questions = value => parseQuestions(value, 'k1');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
const isKind = kind => error => error instanceof LearningApiError && error.kind === kind;

test('the list request uses the same-origin N5 endpoint and accepts a zero count', async t => {
  const { detail, examples, ...fields } = fixture('lesson');
  const summary = { ...fields, questionCount: 0 };
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/api/lessons?level=N5');
    return json([summary]);
  });
  assert.deepEqual(await loadLessonList('N5', new AbortController().signal), [summary]);
  assert.deepEqual(parseLessonList([]), []);
  for (const invalid of [null, { data: [summary] }, [summary, summary],
    ...[ { level: 'N4' }, { reading: '' }, { questionCount: -1 }, { questionCount: 2.5 }, { questionCount: '4' }, { questionCount: undefined }]
      .map(change => [{ ...summary, ...change }])]) {
    assert.throws(() => parseLessonList(invalid), isKind('contract'));
  }
});

test('the Listening catalog uses its own same-origin URL and retries independently', async t => {
  const { detail, examples, listening, ...fields } = fixture('lesson', 'l1');
  const summary = { ...fields, questionCount: 3 };
  const paths = [];
  let listeningAvailable = false;
  t.mock.method(globalThis, 'fetch', async path => {
    paths.push(path);
    if (path === '/api/lessons?level=N5') return json([]);
    if (listeningAvailable) return json([summary]);
    throw new TypeError('Listening connection failed');
  });
  const signal = new AbortController().signal;
  await assert.rejects(loadListeningLessonList('N5', signal), isKind('network'));
  assert.deepEqual(await loadLessonList('N5', signal), []);
  listeningAvailable = true;
  assert.deepEqual(await loadListeningLessonList('N5', signal), [summary]);
  assert.deepEqual(paths, ['/api/listening/lessons?level=N5', '/api/lessons?level=N5', '/api/listening/lessons?level=N5']);
});

test('the published lesson and all four ordered questions map directly to existing UI types', () => {
  for (const id of ['k1', 'k2', 'v1', 'g1']) {
    assert.deepEqual(parseLesson(fixture('lesson', id), id), fixture('lesson', id));
    assert.deepEqual(parseQuestions(fixture('questions', id), id), fixture('questions', id));
  }
});

test('v1 requires matching metadata, a complete example and consistent questions', () => {
  const lesson = fixture('lesson', 'v1');
  for (const change of [{ id: 'k1' }, { topic: ' ' }, { skill: 'Kanji' }, { japanese: '' }, { examples: [] },
    { examples: [{ ...lesson.examples[0], vi: '' }] }]) {
    assert.throws(() => parseLesson({ ...lesson, ...change }, 'v1'), isKind('contract'));
  }
  const questions = fixture('questions', 'v1');
  for (const change of [{ id: 'k1-reading' }, { lessonId: 'k1' }, { topic: '' }, { level: 'N4' },
    { skill: 'Kanji' }, { options: ['Nước', 'Nước'] }, { answer: 4 }]) {
    assert.throws(() => parseQuestions([{ ...questions[0], ...change }, ...questions.slice(1)], 'v1'), isKind('contract'));
  }
});

test('g1 requires matching metadata, a complete example and consistent questions', () => {
  const lesson = fixture('lesson', 'g1');
  for (const change of [{ level: 'N4' }, { skill: 'Từ vựng' }, { examples: [] }, { examples: [{ ...lesson.examples[0], reading: '' }] }]) {
    assert.throws(() => parseLesson({ ...lesson, ...change }, 'g1'), isKind('contract'));
  }
  const questions = fixture('questions', 'g1');
  for (const change of [{ lessonId: 'v1' }, { options: questions[1].options.slice(0, 1) },
    { answer: -1 }, { explanation: '' }]) {
    assert.throws(() => parseQuestions([questions[0], { ...questions[1], ...change }, ...questions.slice(2)], 'g1'), isKind('contract'));
  }
});

test('lesson IDs name their skill and service without a list of lessons', () => {
  for (const id of ['k1', 'k2', 'v3', 'g12', 'r1', 'l1', 'l7']) {
    assert.equal(isApiLessonId(id), true, id);
    assert.equal(isCourseLessonId(id), true, id);
    assert.equal(isListeningLessonId(id), id.startsWith('l'), id);
  }
  // The N4 samples have the same kind of ID but no service behind them.
  for (const { id } of sampleLessons) {
    assert.equal(isApiLessonId(id), false, id);
    assert.equal(isCourseLessonId(id), false, id);
    assert.equal(isListeningLessonId(id), false, id);
  }
  for (const id of [undefined, '', 'k0', 'k', 'n5', 'K1', 'catalog-extra']) assert.equal(isCourseLessonId(id), false, String(id));
  assert.equal(isApiLessonId('catalog-extra'), true);
  assert.equal(isApiLessonId(undefined), false);
});

test('every service seed is valid for the web and avoids the sample lesson IDs', () => {
  for (const service of ['learning', 'listening']) {
    const directory = new URL(`../../../backend/${service}-service/seeds/`, import.meta.url);
    for (const name of readdirSync(directory)) {
      const { lesson, questions } = JSON.parse(readFileSync(new URL(name, directory), 'utf8'));
      assert.equal(isCourseLessonId(lesson.id), true, name);
      assert.equal(isListeningLessonId(lesson.id), service === 'listening', name);
      assert.deepEqual(parseLesson(lesson, lesson.id), lesson);
      assert.deepEqual(parseQuestions(questions, lesson.id), questions);
    }
  }
});

test('r1 requires a reading passage and validates its questions', () => {
  const lesson = fixture('lesson', 'r1');
  const questions = fixture('questions', 'r1');
  const { detail, examples, passage, ...fields } = lesson;
  const summary = { ...fields, questionCount: 3 };
  assert.equal(isApiLessonId('r1'), true);
  assert.deepEqual(parseLessonList([summary]), [summary]);
  assert.deepEqual(parseLesson(lesson, 'r1'), lesson);
  assert.deepEqual(parseQuestions(questions, 'r1'), questions);

  for (const change of [{ passage: undefined }, { passage: '  ' }, { passage: [passage] }, { skill: 'Nghe hiểu' }]) {
    assert.throws(() => parseLesson({ ...lesson, ...change }, 'r1'), isKind('contract'));
  }
  for (const invalid of [[], [...questions, questions[0]],
    ...[{ answer: 4 }, { skill: 'Nghe hiểu' }, { options: [] }, { explanation: '' }]
      .map(change => [{ ...questions[0], ...change }, ...questions.slice(1)])]) {
    assert.throws(() => parseQuestions(invalid, 'r1'), isKind('contract'));
  }
});

test('l1 requires a same-origin audio path and transcript and validates its questions', () => {
  const lesson = fixture('lesson', 'l1');
  const questions = fixture('questions', 'l1');
  assert.equal(isApiLessonId('l1'), true);
  assert.deepEqual(parseLesson(lesson, 'l1'), lesson);
  assert.deepEqual(parseQuestions(questions, 'l1'), questions);
  for (const listening of [undefined, { ...lesson.listening, transcript: [] },
    { ...lesson.listening, transcript: [{ speaker: '客', text: ' ' }] },
    ...['https://example.com/l1.wav', '//example.com/l1.wav', '/audio/../l1.wav', '/audio/n5/l1.html']
      .map(audioPath => ({ ...lesson.listening, audioPath }))]) {
    assert.throws(() => parseLesson({ ...lesson, listening }, 'l1'), isKind('contract'));
  }
  for (const badQuestions of [[], [{ ...questions[0], answer: 4 }, ...questions.slice(1)]]) {
    assert.throws(() => parseQuestions(badQuestions, 'l1'), isKind('contract'));
  }
});

test('ID-based loaders select the right paths and the requested contract', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const [, id, questions] = /\/lessons\/([^/]+)(\/questions)?$/.exec(url);
    calls.push(url);
    return json(fixture(questions ? 'questions' : 'lesson', id));
  });
  const signal = new AbortController().signal;
  const ids = ['k1', 'k2', 'v1', 'g1', 'r1', 'l1'];
  for (const id of ids) {
    assert.deepEqual(await loadLesson(id, signal), fixture('lesson', id));
    assert.deepEqual(await loadQuestions(id, signal), fixture('questions', id));
  }
  assert.deepEqual(calls, ids.flatMap(id => {
    const path = id === 'l1' ? '/api/listening/lessons/l1' : `/api/lessons/${id}`;
    return [path, `${path}/questions`];
  }));
});

test('N5 mixed practice accepts any set with every skill and validates content, IDs, lesson sources, level and skill', () => {
  const questions = mixedFixture('questions');
  assert.deepEqual(parseN5MixedQuestions(questions), questions);
  const drawn = questions.flatMap((question, index) => [question, { ...question, id: `${question.lessonId}-${index + 20}` }]);
  assert.deepEqual(parseN5MixedQuestions(drawn), drawn);
  for (const value of [{}, [], questions.slice(0, 4), [...questions, questions[0]],
    [...questions, { ...questions[0], id: 'r1-1', lessonId: 'r1', skill: 'Đọc hiểu' }],
    ...[{ id: questions[1].id }, { lessonId: 'k2' }, { level: 'N4' }, { skill: 'Ngữ pháp' },
      { options: ['only option'] }, { answer: 4 }, { explanation: '' }]
      .map(change => [{ ...questions[0], ...change }, ...questions.slice(1)])]) {
    assert.throws(() => parseN5MixedQuestions(value), isKind('contract'));
  }
});

test('N5 mixed practice uses the same-origin path, surfaces the 503 reason and loads on retry', async t => {
  const unavailable = mixedFixture('unavailable');
  const requests = t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/api/practice/n5-mixed');
    return json(unavailable, 503);
  });
  const signal = new AbortController().signal;
  await assert.rejects(loadN5MixedQuestions(n5MixedPractice, signal),
    error => isKind('http')(error) && error.message === unavailable.error.message);
  const questions = mixedFixture('questions');
  requests.mock.mockImplementation(async url => {
    assert.equal(url, '/api/practice/n5-mixed');
    return json(questions);
  });
  assert.deepEqual(await loadN5MixedQuestions(n5MixedPractice, signal), questions);
  assert.equal(requests.mock.callCount(), 2);
});

test('N5 mixed scores and reopens from the attempt snapshot after server content changes', () => {
  const source = mixedFixture('questions');
  const attempt = createQuizAttempt(parseN5MixedQuestions(source), { type: 'mixed', level: 'N5' });
  const expected = structuredClone(source);
  source[0].options.reverse();
  source[0].answer = 3;
  source.reverse();

  const saved = JSON.parse(JSON.stringify(gradeQuiz(attempt, [0, 1, 2, 3, 0, null])));
  assert.equal(saved.type, 'mixed');
  assert.deepEqual(quizScore(saved), { percentage: 67, label: '4/6 câu đúng' });
  const review = quizReview(saved, source);
  assert.deepEqual(review.map(item => item.question), expected);
  assert.deepEqual(review.map(item => item.status), ['correct', 'correct', 'correct', 'correct', 'incorrect', 'skipped']);
  assert.equal(quizReview({ ...saved, questions: undefined }, expected), null);
});

test('incomplete lessons, wrong scope and missing/invalid examples are rejected', () => {
  const lesson = fixture('lesson');
  for (const value of [null, [], { data: lesson }, ...['title', 'reading', 'meaning', 'detail', 'topic'].map(field => ({ ...lesson, [field]: ' ' })),
    { ...lesson, id: 'k2' }, { ...lesson, level: 'N4' }, { ...lesson, skill: 'Từ vựng' }, { ...lesson, japanese: '' },
    { ...lesson, examples: [] },
    { ...lesson, examples: [{ ...lesson.examples[0], reading: null }, lesson.examples[1]] }]) {
    assert.throws(() => parseK1Lesson(value), isKind('contract'));
  }
});

test('question identities, scope, content, options and answer indexes are validated before a session', () => {
  const questions = fixture('questions');
  for (const value of [null, {}, [], [...questions, questions[0]],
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
  const loaded = await requestLearning('k1', 'questions', parseK1Questions, controller.signal, 'https://learning.example/api/');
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

test('404 classification matches the requested ID and URL paths encode the ID', async t => {
  const id = '水 /?#';
  const missing = { error: { code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học.', lessonId: id } };
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, 'https://learning.example/api/lessons/%E6%B0%B4%20%2F%3F%23/questions');
    return json(missing, 404);
  });
  await assert.rejects(
    requestLearning(id, 'questions', parseK1Questions, undefined, 'https://learning.example/api/'),
    error => isKind('not-found')(error) && error.message.includes(id),
  );
  for (const response of [json({ error: { ...missing.error, lessonId: 'k1' } }, 404),
    json({ error: { code: 'NOT_FOUND' } }, 404), new Response('<h1>Not found</h1>', { status: 404 })]) {
    fetch.mock.mockImplementation(async () => response);
    await assert.rejects(loadLesson('v1', new AbortController().signal), isKind('http'));
  }
  fetch.mock.mockImplementation(async () => json({ error: { ...missing.error, lessonId: 'v1' } }, 404));
  await assert.rejects(loadLesson('v1', new AbortController().signal),
    error => isKind('not-found')(error) && /v1/.test(error.message));
});

test('HTTP, network and invalid success payloads remain distinct and retry calls fetch again', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('Unavailable', { status: 503 }));
  await assert.rejects(requestLearning('k1', 'lesson', parseK1Lesson), isKind('http'));
  fetch.mock.mockImplementation(async () => { throw new TypeError('offline'); });
  await assert.rejects(requestLearning('k1', 'lesson', parseK1Lesson), isKind('network'));
  for (const response of [new Response('not json', { headers: { 'Content-Type': 'application/json' } }),
    new Response('<html>Vite fallback</html>'), json({}), json({ data: fixture('lesson') })]) {
    fetch.mock.mockImplementation(async () => response);
    await assert.rejects(requestLearning('k1', 'lesson', parseK1Lesson), isKind('contract'));
  }
  fetch.mock.mockImplementation(async () => json(fixture('lesson')));
  assert.deepEqual(await requestLearning('k1', 'lesson', parseK1Lesson), fixture('lesson'));
  assert.equal(fetch.mock.callCount(), 7);
});

test('Gateway connection and timeout errors keep their retryable messages', async t => {
  const cases = [
    { status: 502, code: 'UPSTREAM_UNAVAILABLE', message: 'Không thể kết nối tới Learning.' },
    { status: 504, code: 'UPSTREAM_TIMEOUT', message: 'Listening phản hồi quá thời gian chờ.' },
  ];
  const fetch = t.mock.method(globalThis, 'fetch');
  for (const { status, code, message } of cases) {
    fetch.mock.mockImplementation(async () => json({ error: { code, message } }, status));
    await assert.rejects(loadLesson('k1', new AbortController().signal),
      error => isKind('http')(error) && error.message === message);
  }
  fetch.mock.mockImplementation(async () => json({ error: { code: 'UPSTREAM_TIMEOUT', message: 'Không khớp mã HTTP.' } }, 502));
  await assert.rejects(loadLesson('k1', new AbortController().signal),
    error => isKind('http')(error) && /HTTP 502/.test(error.message));
});

test('timeouts become a visible retryable connection error; navigation aborts are preserved', async t => {
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort(new DOMException('Timed out', 'TimeoutError')));
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => { signal.throwIfAborted(); });
  await assert.rejects(requestLearning('k1', 'lesson', parseK1Lesson), error => isKind('network')(error) && /quá lâu/.test(error.message));
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(requestLearning('k1', 'lesson', parseK1Lesson, controller.signal), error => error.name === 'AbortError');
});

test('a connection failure while reading the response body is not reported as invalid JSON', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true, status: 200,
    headers: new Headers({ 'Content-Type': 'application/json' }),
    json: async () => { throw new TypeError('Connection closed while reading'); },
  }));
  await assert.rejects(requestLearning('k1', 'lesson', parseK1Lesson), isKind('network'));
});
