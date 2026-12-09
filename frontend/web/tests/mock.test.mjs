import test from 'node:test';
import assert from 'node:assert/strict';
import { mockExam, mockQuestions, createMockAttempt, mockSectionScores } from '../src/mock.ts';
import { createQuizAttempt, gradeQuiz, quizReview } from '../src/quiz.ts';

test('N5 sample sections have valid, unique and disjoint question coverage', () => {
  assert.ok(mockExam.id);
  assert.ok(mockExam.title.includes('N5'));
  assert.equal(mockExam.level, 'N5');
  assert.ok(mockExam.sections.length >= 2);
  assert.equal(new Set(mockExam.sections.map(section => section.id)).size, mockExam.sections.length);
  const ids = mockExam.sections.flatMap(section => section.questionIds);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(mockQuestions.map(question => question.id)).size, mockQuestions.length);
  assert.deepEqual([...ids].sort(), mockQuestions.map(question => question.id).sort());
  for (const section of mockExam.sections) {
    assert.ok(section.title.trim(), section.id);
    assert.ok(section.description.trim(), section.id);
    assert.ok(Number.isSafeInteger(section.durationSeconds) && section.durationSeconds > 0, section.id);
    assert.ok(section.questionIds.length >= 2, section.id);
  }
  for (const question of mockQuestions) {
    assert.equal(question.level, 'N5', question.id);
    assert.ok(question.prompt.trim(), question.id);
    assert.ok(question.explanation.trim(), question.id);
    assert.ok(question.options.length >= 2, question.id);
    assert.equal(new Set(question.options).size, question.options.length, question.id);
    assert.ok(question.options.every(option => typeof option === 'string' && option.trim()), question.id);
    assert.ok(Number.isInteger(question.answer) && question.answer >= 0 && question.answer < question.options.length, question.id);
  }
});

test('only configured N5 scopes can start', () => {
  assert.equal(createMockAttempt('missing-section'), null);
  assert.equal(createMockAttempt('all', 'N4'), null);
  assert.equal(createMockAttempt(mockExam.sections[0].id, 'N4'), null);
  const all = createMockAttempt('all');
  assert.ok(all);
  assert.equal(all.type, 'mock');
  assert.equal(all.level, 'N5');
  assert.deepEqual(all.questions.map(question => question.id), mockExam.sections.flatMap(section => section.questionIds));
  for (const section of mockExam.sections) {
    const attempt = createMockAttempt(section.id);
    assert.ok(attempt, section.id);
    assert.deepEqual(attempt.questions.map(question => question.id), section.questionIds, section.id);
  }
});

test('full and section attempts grade only their frozen scope', () => {
  const all = createMockAttempt('all');
  const allCorrect = gradeQuiz(all, all.questions.map(question => question.answer));
  assert.equal(allCorrect.correctCount, mockQuestions.length);
  assert.equal(allCorrect.totalCount, mockQuestions.length);
  assert.equal(allCorrect.type, 'mock');
  assert.equal(allCorrect.level, 'N5');
  for (const section of mockExam.sections) {
    const attempt = createMockAttempt(section.id);
    const result = gradeQuiz(attempt, [attempt.questions[0].answer]);
    assert.equal(result.correctCount, 1, section.id);
    assert.equal(result.totalCount, section.questionIds.length, section.id);
    assert.deepEqual(result.questionIds, section.questionIds, section.id);
    assert.equal(result.answers.filter(answer => answer.selectedOption === null).length, section.questionIds.length - 1, section.id);
    const scores = mockSectionScores(result);
    assert.equal(scores.length, 1, section.id);
    assert.equal(scores[0].id, section.id);
    assert.equal(scores[0].correctCount, 1);
    assert.equal(scores[0].totalCount, section.questionIds.length);
  }
});

test('section correct, wrong and skipped counts add up to the whole attempt', () => {
  const attempt = createMockAttempt('all');
  const choices = attempt.questions.map((question, index) => index % 3 === 0 ? question.answer
    : index % 3 === 1 ? (question.answer + 1) % question.options.length : null);
  const result = gradeQuiz(attempt, choices);
  const scores = mockSectionScores(result);
  assert.equal(scores.length, mockExam.sections.length);
  assert.equal(scores.reduce((sum, section) => sum + section.correctCount, 0), result.correctCount);
  assert.equal(scores.reduce((sum, section) => sum + section.totalCount, 0), result.totalCount);
  assert.equal(scores.reduce((sum, section) => sum + section.skippedCount, 0), choices.filter(choice => choice === null).length);
  const review = quizReview(result, []);
  assert.ok(review);
  for (const score of scores) {
    const definition = mockExam.sections.find(section => section.id === score.id);
    const rows = review.filter(item => definition.questionIds.includes(item.question.id));
    assert.equal(score.title, definition.title);
    assert.equal(score.totalCount, rows.length);
    assert.equal(score.correctCount, rows.filter(item => item.status === 'correct').length);
    assert.equal(score.wrongCount, rows.filter(item => item.status === 'incorrect').length);
    assert.equal(score.skippedCount, rows.filter(item => item.status === 'skipped').length);
    assert.equal(score.correctCount + score.wrongCount + score.skippedCount, score.totalCount);
  }
  const skipped = mockSectionScores(gradeQuiz(attempt, []));
  assert.ok(skipped.every(section => section.correctCount === 0 && section.wrongCount === 0 && section.skippedCount === section.totalCount));
  const correct = mockSectionScores(gradeQuiz(attempt, attempt.questions.map(question => question.answer)));
  assert.ok(correct.every(section => section.correctCount === section.totalCount && section.wrongCount === 0 && section.skippedCount === 0));
});

test('saved exam questions and section metadata survive JSON reload independently', () => {
  const attempt = createMockAttempt('all');
  const result = gradeQuiz(attempt, [attempt.questions[0].answer]);
  const saved = JSON.parse(JSON.stringify(result));
  const originalQuestions = structuredClone(saved.questions);
  const originalExam = structuredClone(saved.exam);
  attempt.questions[0].options[0] = 'Changed after submission';
  attempt.questions.reverse();
  attempt.exam.sections[0].questionIds.reverse();
  assert.deepEqual(saved.questions, originalQuestions);
  assert.deepEqual(saved.exam, originalExam);
  assert.deepEqual(result.questions, originalQuestions);
  assert.deepEqual(result.exam, originalExam);
  assert.equal(quizReview(saved, []).length, saved.totalCount);
  assert.equal(mockSectionScores(saved).reduce((sum, section) => sum + section.totalCount, 0), saved.totalCount);
});

test('retry has a fresh ID and independent question and exam snapshots', () => {
  const first = createMockAttempt(mockExam.sections[0].id);
  const retry = createQuizAttempt(first.questions, { type: 'mock', level: first.level, exam: first.exam });
  assert.notEqual(first.id, retry.id);
  assert.deepEqual(retry.questions, first.questions);
  assert.deepEqual(retry.exam, first.exam);
  const retryResult = gradeQuiz(retry, []);
  assert.equal(retryResult.correctCount, 0);
  assert.ok(retryResult.answers.every(answer => answer.selectedOption === null));
  const originalQuestions = structuredClone(retry.questions);
  const originalExam = structuredClone(retry.exam);
  first.questions[0].options[0] = 'Changed before retry';
  first.exam.sections[0].questionIds.pop();
  assert.deepEqual(retry.questions, originalQuestions);
  assert.deepEqual(retry.exam, originalExam);
});

test('invalid or incomplete exam coverage stays summary-only', () => {
  const attempt = createMockAttempt('all');
  const original = gradeQuiz(attempt, [attempt.questions[0].answer]);
  for (const alter of [
    result => { delete result.exam; },
    result => { result.exam.sections = []; },
    result => { result.exam.sections[0].questionIds.pop(); },
    result => { result.exam.sections[0].questionIds[0] = 'unknown-question'; },
    result => { result.exam.sections[1].questionIds[0] = result.exam.sections[0].questionIds[0]; },
    result => { result.correctCount += 1; },
    result => { result.answers.pop(); },
  ]) {
    const result = structuredClone(original);
    alter(result);
    assert.equal(mockSectionScores(result), null);
  }
});
