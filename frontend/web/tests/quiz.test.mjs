import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { questions, sampleLessons } from '../src/data.ts';
import { isCourseLessonId } from '../src/learningApi.ts';
import { answerState, createQuizAttempt, gradeQuiz, groupQuizHistory, missedQuizQuestions, mixedSkillScores, n5MixedQuizTitle, parseMixedSkillId, quizPercentage, quizReview, quizScore } from '../src/quiz.ts';

const mixedQuestions = JSON.parse(readFileSync(new URL('../../../shared/api-contracts/practice-n5-mixed/questions.json', import.meta.url), 'utf8'));
const mixedScope = { type: 'mixed', level: 'N5' };

const contractLesson = id => JSON.parse(readFileSync(
  new URL(`../../../shared/api-contracts/${id === 'l1' ? 'listening' : 'learning'}-${id}/lesson.json`, import.meta.url), 'utf8'));

test('question IDs, lesson links, options and answer indices are valid', () => {
  assert.equal(new Set(questions.map(question => question.id)).size, questions.length);
  for (const question of questions) {
    assert.ok(question.id);
    assert.equal(new Set(question.options).size, 4, question.id);
    assert.ok(Number.isInteger(question.answer) && question.answer >= 0 && question.answer < 4, question.id);
    assert.ok(question.explanation.trim(), question.id);
    if (question.lessonId) {
      const lesson = question.level === 'N4' ? sampleLessons.find(item => item.id === question.lessonId)
        : contractLesson(question.lessonId);
      assert.equal(isCourseLessonId(question.lessonId), question.level === 'N5', question.id);
      assert.equal(question.level, lesson.level, question.id);
      assert.equal(question.skill, lesson.skill, question.id);
    }
  }
});

test('three representative N5 lessons have balanced sets of 3–5 questions', () => {
  for (const lessonId of ['k1', 'v1', 'g1']) {
    const selected = questions.filter(question => question.lessonId === lessonId);
    assert.ok(selected.length >= 3 && selected.length <= 5, lessonId);
    assert.deepEqual(selected.map(question => question.answer).sort(), [0, 1, 2, 3], lessonId);
  }
});

test('an attempt snapshots content and question order independently of source changes', () => {
  const selected = structuredClone(questions.slice(0, 3));
  const attempt = createQuizAttempt(selected, { type: 'custom', level: 'Tất cả' });
  const original = structuredClone(attempt.questions);
  selected[0].options[0] = 'changed';
  selected[0].answer = 3;
  selected.reverse();
  assert.deepEqual(attempt.questions, original);
});

test('grading stores ordered IDs, explicit skipped choices and the real denominator', () => {
  const selected = questions.filter(question => question.lessonId === 'k1');
  const attempt = createQuizAttempt(selected, { type: 'lesson', lessonId: 'k1', level: 'N5' });
  const result = gradeQuiz(attempt, [selected[0].answer, (selected[1].answer + 1) % 4, null]);
  assert.equal(result.id, attempt.id);
  assert.equal(result.type, 'lesson');
  assert.equal(result.lessonId, 'k1');
  assert.equal(result.level, 'N5');
  assert.equal(result.correctCount, 1);
  assert.equal(result.totalCount, 4);
  assert.deepEqual(result.questionIds, selected.map(question => question.id));
  assert.deepEqual(result.answers.map(answer => answer.selectedOption), [0, 2, null, null]);
  assert.deepEqual(result.answers.map(answer => answer.questionId), result.questionIds);
  assert.ok(Date.parse(result.startedAt) <= Date.parse(result.submittedAt));
  assert.deepEqual(JSON.parse(JSON.stringify(result)).answers, result.answers);
  assert.equal(answerState(0, 0), 'correct');
  assert.equal(answerState(1, 0), 'incorrect');
  assert.equal(answerState(null, 0), 'skipped');
});

test('retry creates an independent ID and custom quiz uses only its frozen questions', () => {
  const selected = questions.filter(question => question.level === 'N5' && question.skill === 'Ngữ pháp');
  const first = createQuizAttempt(selected, { type: 'custom', level: 'N5' });
  const retry = createQuizAttempt(first.questions, { type: first.type, level: first.level });
  assert.notEqual(first.id, retry.id);
  assert.equal(gradeQuiz(first, selected.map(question => question.answer)).correctCount, selected.length);
  assert.equal(gradeQuiz(retry, []).correctCount, 0);
  assert.ok(gradeQuiz(retry, []).answers.every(answer => answer.selectedOption === null));
});

test('percentages share one rounding rule and reject missing or invalid denominators', () => {
  assert.equal(quizPercentage(1, 4), 25);
  assert.equal(quizPercentage(1, 6), 17);
  assert.equal(quizPercentage(2, 3), 67);
  assert.equal(quizPercentage(0, 4), 0);
  assert.equal(quizPercentage(4, 4), 100);
  for (const [correct, total] of [[1, undefined], [0, 0], [1, 0], [1, -1], [1, NaN], [1, Infinity], [5, 4], [-1, 4], [0.5, 4], [1, '4']]) {
    assert.equal(quizPercentage(correct, total), null);
  }
  assert.deepEqual(quizScore({ correctCount: 1 }), { percentage: null, label: '1 câu đúng' });
  assert.deepEqual(quizScore({ correctCount: 1, totalCount: 4 }), { percentage: 25, label: '1/4 câu đúng' });
});

test('rounds 12.5 percent up to 13', () => {
  assert.equal(quizPercentage(1, 8), 13);
});

function lessonResult(choices) {
  const selected = questions.filter(question => question.lessonId === 'k1');
  return gradeQuiz(createQuizAttempt(selected, { type: 'lesson', lessonId: 'k1', level: 'N5' }), choices);
}

test('review filters distinguish wrong answers from explicitly skipped choices', () => {
  const review = quizReview(lessonResult([0, 2, null, null]), questions);
  assert.deepEqual(review.map(item => item.status), ['correct', 'incorrect', 'skipped', 'skipped']);
  assert.equal(review.filter(item => item.status === 'incorrect').length, 1);
  assert.equal(review.filter(item => item.status === 'skipped').length, 2);
  assert.deepEqual(review.map(item => item.number), [1, 2, 3, 4]);
  assert.ok(quizReview(lessonResult([0, 1, 2, 3]), questions).every(item => item.status === 'correct'));
  assert.ok(quizReview(lessonResult([]), questions).every(item => item.status === 'skipped'));
});

test('mixed skill scores use verified saved answers and reconcile with the whole attempt', () => {
  const result = gradeQuiz(createQuizAttempt(mixedQuestions, mixedScope), [0, 1, 0, 3, 1, null]);
  const saved = JSON.parse(JSON.stringify(result));
  saved.questions.reverse();
  saved.answers.reverse();

  const review = quizReview(saved, []);
  assert.deepEqual(review.filter(item => item.status !== 'correct').map(({ question, status }) => [question.id, question.lessonId, status]), [
    ['v1-request', 'v1', 'incorrect'], ['g1-write', 'g1', 'skipped'],
  ]);
  const scores = mixedSkillScores(review);
  assert.deepEqual(scores.map(({ missedQuestions, ...score }) => ({ ...score, missedIds: missedQuestions.map(q => q.id) })), [
    { skillId: 'kanji', skill: 'Kanji', correctCount: 2, totalCount: 2, wrongCount: 0, skippedCount: 0, missedIds: [] },
    { skillId: 'vocabulary', skill: 'Từ vựng', correctCount: 1, totalCount: 2, wrongCount: 1, skippedCount: 0, missedIds: ['v1-request'] },
    { skillId: 'grammar', skill: 'Ngữ pháp', correctCount: 1, totalCount: 2, wrongCount: 0, skippedCount: 1, missedIds: ['g1-write'] },
  ]);
  assert.deepEqual(quizScore(saved), { label: '4/6 câu đúng', percentage: 67 });
  assert.equal(scores.reduce((count, score) => count + score.totalCount, 0), saved.totalCount);
  assert.equal(scores.reduce((count, score) => count + score.correctCount, 0), saved.correctCount);
});

test('mixed skill scores follow the actual group sizes in the saved attempt', () => {
  const selected = mixedQuestions.filter(question => !['v1-complete', 'g1-form'].includes(question.id)).reverse();
  const result = gradeQuiz(createQuizAttempt(selected, mixedScope), [null, 2, 3, 0]);
  assert.deepEqual(mixedSkillScores(quizReview(result, [])).map(({ skill, totalCount, correctCount }) => [skill, totalCount, correctCount]), [
    ['Kanji', 2, 1], ['Từ vựng', 1, 1], ['Ngữ pháp', 1, 0],
  ]);
});

test('mixed skill retries use each ordered saved subset and grade independently', () => {
  const attempt = createQuizAttempt(mixedQuestions, mixedScope);
  attempt.questions[0].explanation = 'Giải thích từ bản chụp đã lưu';
  const original = gradeQuiz(attempt, attempt.questions.map((question, index) =>
    index % 2 === 0 ? null : (question.answer + 1) % question.options.length));
  const saved = JSON.parse(JSON.stringify(original));
  saved.questions.reverse();
  saved.answers.reverse();
  const before = structuredClone(saved);

  const scores = mixedSkillScores(quizReview(saved, []));
  for (const { skill, skillId, missedQuestions, wrongCount, skippedCount } of scores) {
    assert.equal(parseMixedSkillId(skillId), skillId);
    assert.equal(n5MixedQuizTitle(skillId), `Luyện lại · ${skill}`);
    assert.deepEqual(missedQuestions, original.questions.filter(question => question.skill === skill));
    assert.equal(missedQuestions.length, wrongCount + skippedCount);
    const retry = createQuizAttempt(missedQuestions, { ...mixedScope, missedRetryOf: saved.id, retrySkill: skillId });
    assert.notEqual(retry.id, saved.id);
    assert.ok(gradeQuiz(retry, []).answers.every(answer => answer.selectedOption === null));
    const completed = JSON.parse(JSON.stringify(gradeQuiz(retry, missedQuestions.map(question => question.answer))));
    assert.equal(completed.retrySkill, skillId);
    assert.equal(completed.missedRetryOf, saved.id);
    assert.equal(completed.totalCount, missedQuestions.length);
    assert.equal(quizScore(completed).percentage, 100);
    assert.deepEqual(quizReview(completed, []).map(item => item.question), missedQuestions);
  }
  assert.deepEqual(saved, before);
});

function savedMixedResult(id, fields = {}) {
  const submittedAt = '2026-12-20T08:00:00Z';
  return { id, ...mixedScope, startedAt: submittedAt, submittedAt, correctCount: 1, questionIds: [], answers: [], ...fields };
}

test('quiz history groups skill retries by original ID and sorts retries independently of saved order', () => {
  const first = savedMixedResult('first', { submittedAt: '2026-12-20T08:30:00Z' });
  const second = savedMixedResult('second');
  const vocabulary = { missedRetryOf: first.id, retrySkill: 'vocabulary' };
  const grammar = { missedRetryOf: first.id, retrySkill: 'grammar' };
  const newer = savedMixedResult('newer', { ...vocabulary, submittedAt: '2026-12-20T09:30:00Z' });
  const older = savedMixedResult('older', { ...grammar, submittedAt: '2026-12-20T09:00:00Z' });
  const tied = savedMixedResult('tied', { ...grammar, submittedAt: newer.submittedAt });
  const undated = savedMixedResult('undated', { ...vocabulary, submittedAt: undefined });
  const invalidDate = savedMixedResult('invalid-date', { ...vocabulary, submittedAt: 'bad date' });
  const kanji = savedMixedResult('kanji', { missedRetryOf: second.id, retrySkill: 'kanji' });
  const saved = JSON.parse(JSON.stringify([first, newer, second, older, undated, kanji, tied, invalidDate]));
  const before = structuredClone(saved);

  assert.deepEqual(groupQuizHistory(saved).map(({ result, retries }) => [result.id, retries.map(retry => retry.id)]), [
    ['second', ['kanji']],
    ['first', ['tied', 'newer', 'older', 'invalid-date', 'undated']],
  ]);
  assert.deepEqual(saved, before);
});

test('quiz history leaves missing, invalid, and indirect retry relationships at the top level', () => {
  const original = savedMixedResult('original');
  const otherLevel = savedMixedResult('other-level', { level: 'N4' });
  const lesson = savedMixedResult('lesson', { type: 'lesson' });
  const skillRetry = { missedRetryOf: original.id, retrySkill: 'grammar' };
  const valid = savedMixedResult('valid', skillRetry);
  const ungrouped = [
    savedMixedResult('orphan', { ...skillRetry, missedRetryOf: 'removed' }),
    savedMixedResult('self', { ...skillRetry, missedRetryOf: 'self' }),
    savedMixedResult('indirect', { ...skillRetry, missedRetryOf: valid.id }),
    savedMixedResult('wrong-parent-level', { ...skillRetry, missedRetryOf: otherLevel.id }),
    savedMixedResult('wrong-parent-type', { ...skillRetry, missedRetryOf: lesson.id }),
    savedMixedResult('wrong-retry-level', { ...skillRetry, level: 'N4' }),
    savedMixedResult('lesson-retry', { ...skillRetry, type: 'lesson', missedRetryOf: lesson.id }),
    savedMixedResult('custom', { ...skillRetry, type: 'custom' }),
    savedMixedResult('mock', { ...skillRetry, type: 'mock' }),
    savedMixedResult('unknown-skill', { ...skillRetry, retrySkill: 'constructor' }),
    savedMixedResult('no-skill', { missedRetryOf: original.id }),
    savedMixedResult('no-parent-id', { retrySkill: 'grammar' }),
    savedMixedResult('bad-parent-id', { ...skillRetry, missedRetryOf: 3 }),
  ];

  assert.deepEqual(groupQuizHistory([original, otherLevel, lesson, valid, ...ungrouped]), [
    ...ungrouped.slice().reverse().map(result => ({ result, retries: [] })),
    { result: lesson, retries: [] },
    { result: otherLevel, retries: [] },
    { result: original, retries: [valid] },
  ]);
});

test('a perfect mixed result has no missed questions in any skill', () => {
  const original = gradeQuiz(createQuizAttempt(mixedQuestions, mixedScope), mixedQuestions.map(question => question.answer));
  const scores = mixedSkillScores(quizReview(original, []));
  assert.ok(scores.every(score => score.missedQuestions.length === 0));
  for (const invalid of [null, '', 'KANJI', 'listening', 'constructor', 'Từ vựng']) {
    assert.equal(parseMixedSkillId(invalid), undefined);
  }
});

test('missing or invalid mixed snapshot data does not fabricate a skill breakdown', () => {
  const original = gradeQuiz(createQuizAttempt(mixedQuestions, mixedScope), [0, 1, 0, 3, 1, null]);
  for (const alter of [
    result => { delete result.questions; },
    result => { result.questions.pop(); },
    result => { delete result.answers[2].selectedOption; },
    result => { delete result.questions[2].level; },
    result => { delete result.questions[2].skill; },
    result => { result.questions[2].skill = 'Nghe hiểu'; },
    result => { result.questions[4].skill = 'Từ vựng'; result.questions[5].skill = 'Từ vựng'; },
  ]) {
    const result = structuredClone(original);
    alter(result);
    assert.equal(mixedSkillScores(quizReview(result, mixedQuestions)), null);
    assert.deepEqual(quizScore(result), { label: '4/6 câu đúng', percentage: 67 });
  }
});

test('missed retry keeps saved content and order, with a new ID and its own denominator', () => {
  const grammar = questions.filter(question => question.lessonId === 'g1');
  const scope = { type: 'lesson', lessonId: 'g1', level: 'N5' };
  const first = createQuizAttempt(grammar, scope);
  first.questions[0].prompt = 'Nội dung gốc từ API';
  first.questions[0].answer = 2;
  const original = gradeQuiz(first, [null, 1, 0, 3]);
  original.questions.reverse();
  original.answers.reverse();
  const before = structuredClone(original);

  const selected = missedQuizQuestions(original);
  assert.deepEqual(selected.map(question => question.id), ['g1-meaning', 'g1-write']);
  assert.equal(selected[0].prompt, 'Nội dung gốc từ API');
  assert.equal(selected[0].answer, 2);
  const retry = createQuizAttempt(selected, { ...scope, missedRetryOf: original.id });
  assert.notEqual(retry.id, original.id);
  assert.deepEqual(gradeQuiz(retry, []).answers.map(answer => answer.selectedOption), [null, null]);
  const completed = gradeQuiz(retry, [2, 2]);
  assert.equal(completed.missedRetryOf, original.id);
  assert.deepEqual(quizScore(completed), { label: '2/2 câu đúng', percentage: 100 });
  assert.deepEqual(missedQuizQuestions(completed), []);
  assert.deepEqual(original, before);
});

test('missed retry requires a complete N5 lesson snapshot and includes skipped-only results', () => {
  const result = lessonResult([0, 1, 2, null]);
  assert.deepEqual(missedQuizQuestions(result).map(question => question.id), ['k1-example']);
  const older = { ...result, questions: undefined };
  assert.equal(quizReview(older, questions).length, 4);
  assert.equal(missedQuizQuestions(older), null);
  assert.equal(missedQuizQuestions({ ...result, questions: result.questions.slice(1) }), null);
  assert.equal(missedQuizQuestions({ ...result, answers: result.answers.slice(1) }), null);
  assert.equal(missedQuizQuestions({ ...result, level: 'N4' }), null);
  assert.equal(missedQuizQuestions({ ...result, type: 'custom' }), null);
  assert.equal(missedQuizQuestions({ ...result, type: 'mock' }), null);
});

test('new results retain review content after serialization and bank changes', () => {
  const result = JSON.parse(JSON.stringify(lessonResult([0, 2, null, null])));
  const stored = structuredClone(result.questions);
  const changedBank = questions.map(question => ({ ...question, answer: (question.answer + 1) % 4 }));
  assert.deepEqual(quizReview(result, changedBank).map(item => item.question), stored);
  assert.equal(quizReview(result, []).length, 4);
});

test('older structured results resolve answer IDs independently of array order', () => {
  const result = lessonResult([0, 2, null, null]);
  delete result.questions;
  result.answers.reverse();
  assert.deepEqual(quizReview(result, questions).map(item => item.choice), [0, 2, null, null]);
  assert.equal(quizReview(result, []), null);
});

test('incomplete or inconsistent details remain summary-only', () => {
  const original = lessonResult([0, 2, null, null]);
  for (const alter of [
    result => { delete result.totalCount; },
    result => { result.totalCount = 0; },
    result => { result.answers.pop(); },
    result => { delete result.answers[2].selectedOption; },
    result => { result.answers[1].selectedOption = 99; },
    result => { result.questionIds[1] = result.questionIds[0]; },
    result => { result.answers[1].questionId = result.answers[0].questionId; },
    result => { result.correctCount = 2; },
  ]) {
    const result = structuredClone(original);
    alter(result);
    assert.equal(quizReview(result, questions), null);
  }
});
