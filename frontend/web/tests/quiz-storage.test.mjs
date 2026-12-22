import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { QUIZ_PREFS_KEY, persistQuizResult } from '../src/quizStorage.ts';
import { createMockAttempt } from '../src/mock.ts';
import { questions } from '../src/data.ts';
import { createQuizAttempt, gradeQuiz, missedQuizQuestions, quizReview, quizScore } from '../src/quiz.ts';

function memoryStorage(initial = null) {
  let raw = initial;
  let writes = 0;
  return {
    getItem(key) { assert.equal(key, QUIZ_PREFS_KEY); return raw; },
    setItem(key, value) { assert.equal(key, QUIZ_PREFS_KEY); raw = value; writes += 1; },
    get raw() { return raw; },
    get writes() { return writes; },
  };
}

function result() {
  const attempt = createMockAttempt('all');
  return gradeQuiz(attempt, [attempt.questions[0].answer]);
}

test('saving reads current preferences and preserves results newer than a stale render', () => {
  const earlier = result();
  const latest = result();
  const incoming = result();
  const fallback = { quizResults: [earlier], level: 'N5', history: [1], learned: ['k1'], fallbackOnly: true };
  const before = structuredClone(fallback);
  const storage = memoryStorage(JSON.stringify({ quizResults: [earlier, latest], level: 'N4', history: [1, 3], learned: ['k1', 'v1'], extra: { keep: true } }));
  const saved = persistQuizResult(storage, fallback, incoming);
  assert.equal(storage.writes, 1);
  assert.equal(saved.result, incoming);
  assert.deepEqual(saved.prefs.quizResults.map(item => item.id), [earlier.id, latest.id, incoming.id]);
  assert.equal(saved.prefs.level, 'N4');
  assert.deepEqual(saved.prefs.history, [1, 3]);
  assert.deepEqual(saved.prefs.learned, ['k1', 'v1']);
  assert.deepEqual(saved.prefs.extra, { keep: true });
  assert.equal(saved.prefs.fallbackOnly, true);
  assert.deepEqual(JSON.parse(storage.raw), saved.prefs);
  assert.deepEqual(fallback, before);
});

test('an already saved ID acknowledges the original snapshot without another write', () => {
  const original = result();
  const incoming = { ...structuredClone(original), correctCount: 9, submittedAt: '2099-01-01T00:00:00.000Z' };
  incoming.questions[0].prompt = 'Changed after first submission';
  const storage = memoryStorage(JSON.stringify({ quizResults: [null, 4, 'unknown', { unrelated: true }, original], history: [2] }));
  const raw = storage.raw;
  const saved = persistQuizResult(storage, { quizResults: [], history: [] }, incoming);
  assert.deepEqual(saved.result, original);
  assert.equal(saved.result.correctCount, 1);
  assert.equal(saved.prefs.quizResults.length, 5);
  assert.deepEqual(saved.prefs.history, [2]);
  assert.equal(storage.writes, 0);
  assert.equal(storage.raw, raw);
});

test('legacy preferences without quizResults retain numeric history and existing fallback results', () => {
  const earlier = result();
  const incoming = result();
  const storage = memoryStorage(JSON.stringify({ history: [0, 3, 1], name: 'An', legacy: 'kept' }));
  const saved = persistQuizResult(storage, { quizResults: [earlier], history: [], name: 'Minh' }, incoming);
  assert.deepEqual(saved.prefs.history, [0, 3, 1]);
  assert.deepEqual(saved.prefs.quizResults.map(item => item.id), [earlier.id, incoming.id]);
  assert.equal(saved.prefs.name, 'An');
  assert.equal(saved.prefs.legacy, 'kept');
  assert.deepEqual(JSON.parse(storage.raw), saved.prefs);
});

test('a first result can be saved when preferences have no storage entry yet', () => {
  const storage = memoryStorage();
  const incoming = result();
  const fallback = { quizResults: [], history: [2], level: 'N5' };
  const saved = persistQuizResult(storage, fallback, incoming);
  assert.deepEqual(saved.prefs.quizResults, [incoming]);
  assert.deepEqual(saved.prefs.history, [2]);
  assert.equal(storage.writes, 1);
  assert.deepEqual(fallback.quizResults, []);
});

test('a missed retry appends its subset score and preserves the original result after reload', () => {
  const storage = memoryStorage();
  const prefs = { quizResults: [], history: [3] };
  const scope = { type: 'lesson', lessonId: 'g1', level: 'N5' };
  const attempt = createQuizAttempt(questions.filter(question => question.lessonId === 'g1'), scope);
  const original = gradeQuiz(attempt, [0, 1, 0, null]);
  persistQuizResult(storage, prefs, original);

  const [reloaded] = JSON.parse(storage.raw).quizResults;
  const retry = createQuizAttempt(missedQuizQuestions(reloaded), { ...scope, missedRetryOf: reloaded.id });
  const completed = gradeQuiz(retry, [2, 3]);
  persistQuizResult(storage, prefs, completed);
  persistQuizResult(storage, prefs, completed);

  const saved = JSON.parse(storage.raw);
  assert.deepEqual(saved.quizResults, [original, completed]);
  assert.deepEqual(saved.quizResults.map(item => [item.correctCount, item.totalCount]), [[2, 4], [2, 2]]);
  assert.equal(saved.quizResults[1].missedRetryOf, saved.quizResults[0].id);
  assert.deepEqual(saved.history, [3]);
  assert.equal(storage.writes, 2);
});

test('the reading passage and question snapshots survive storage and a missed retry', () => {
  const fixture = name => JSON.parse(readFileSync(
    new URL(`../../../shared/api-contracts/learning-r1/${name}.json`, import.meta.url), 'utf8'));
  const lesson = fixture('lesson');
  const selected = fixture('questions');
  const storage = memoryStorage();
  const prefs = { quizResults: [] };
  const attempt = createQuizAttempt(selected, {
    type: 'lesson', lessonId: lesson.id, level: lesson.level, passage: lesson.passage, lessonTitle: lesson.title,
  });
  const original = gradeQuiz(attempt, [0, 0, null]);
  persistQuizResult(storage, prefs, original);

  const [reloaded] = JSON.parse(storage.raw).quizResults;
  const { type, lessonId, level, lessonTitle, passage } = reloaded;
  const missed = missedQuizQuestions(reloaded);
  assert.deepEqual(missed, selected.slice(1));
  const retry = gradeQuiz(createQuizAttempt(missed, {
    type, lessonId, level, lessonTitle, passage, missedRetryOf: reloaded.id,
  }), missed.map(question => question.answer));
  persistQuizResult(storage, prefs, retry);

  const saved = JSON.parse(storage.raw).quizResults;
  assert.deepEqual(saved.map(quizScore), [
    { percentage: 33, label: '1/3 câu đúng' }, { percentage: 100, label: '2/2 câu đúng' },
  ]);
  assert.deepEqual(saved.map(result => [result.lessonTitle, result.passage]), [
    [lesson.title, lesson.passage], [lesson.title, lesson.passage],
  ]);
  assert.deepEqual(saved.map(result => quizReview(result, []).map(item => item.question)), [selected, selected.slice(1)]);
  assert.equal(saved[1].missedRetryOf, saved[0].id);
});

test('listening media is snapshotted independently for saved results and missed retries', () => {
  const fixture = name => JSON.parse(readFileSync(
    new URL(`../../../shared/api-contracts/listening-l1/${name}.json`, import.meta.url), 'utf8'));
  const { id, title, level, listening } = fixture('lesson');
  const selected = fixture('questions');
  const expected = structuredClone(listening);
  const scope = { type: 'lesson', lessonId: id, level, lessonTitle: title, listening };
  const attempt = createQuizAttempt(selected, scope);
  listening.transcript[0].text = 'Changed at source';
  const completed = gradeQuiz(attempt, [0, 0, null]);
  attempt.listening.transcript[0].speaker = 'Changed in session';
  const storage = memoryStorage();
  const prefs = { quizResults: [] };
  persistQuizResult(storage, prefs, completed);
  const [original] = JSON.parse(storage.raw).quizResults;
  const missed = missedQuizQuestions(original);
  assert.deepEqual(missed, selected.slice(1));
  const retry = createQuizAttempt(missed, { ...scope, listening: original.listening, missedRetryOf: original.id });
  persistQuizResult(storage, prefs, gradeQuiz(retry, [1, 2]));

  const results = JSON.parse(storage.raw).quizResults;
  assert.deepEqual(results.map(result => result.listening), [expected, expected]);
  assert.deepEqual(results.map(quizScore), [
    { percentage: 33, label: '1/3 câu đúng' }, { percentage: 100, label: '2/2 câu đúng' },
  ]);
});

test('read and write failures do not acknowledge success or mutate fallback data', () => {
  const incoming = result();
  const fallback = { quizResults: [], history: [3] };
  const before = structuredClone(fallback);
  let writes = 0;
  const readFailure = new Error('Read blocked');
  assert.throws(() => persistQuizResult({
    getItem() { throw readFailure; },
    setItem() { writes += 1; },
  }, fallback, incoming), error => error === readFailure);
  assert.equal(writes, 0);
  const raw = JSON.stringify({ quizResults: [], history: [1] });
  const writeFailure = new Error('Storage full');
  const storage = {
    getItem() { return raw; },
    setItem() { throw writeFailure; },
  };
  assert.throws(() => persistQuizResult(storage, fallback, incoming), error => error === writeFailure);
  assert.equal(storage.getItem(QUIZ_PREFS_KEY), raw);
  assert.deepEqual(fallback, before);
});

test('corrupt preference data is never replaced by a new result', () => {
  const incoming = result();
  const fallback = { quizResults: [], history: [3] };
  const before = structuredClone(fallback);
  for (const raw of ['{broken', 'null', '[]', 'false', '42', '"text"', '{"quizResults":null}', '{"quizResults":{}}', '{"quizResults":3}']) {
    const storage = memoryStorage(raw);
    assert.throws(() => persistQuizResult(storage, fallback, incoming), undefined, raw);
    assert.equal(storage.writes, 0, raw);
    assert.equal(storage.raw, raw);
    assert.deepEqual(fallback, before);
  }
});
