import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { questions, questionsForLesson } from '../src/data.ts';
import { createQuizAttempt, gradeQuiz, quizReview, quizScore } from '../src/quiz.ts';
import { k1Lesson, k1Questions, k1Choices } from './fixtures/k1.ts';

test('k1 source matches the complete lesson and ordered four-question snapshot', () => {
  assert.deepEqual(JSON.parse(readFileSync(new URL('../../../shared/api-contracts/learning-k1/lesson.json', import.meta.url), 'utf8')), k1Lesson);
  assert.deepEqual(questions.filter(question => question.lessonId === 'k1'), k1Questions);
  assert.deepEqual(questionsForLesson('k1'), k1Questions);
  assert.deepEqual(k1Questions.map(question => question.id), [
    'k1-meaning', 'k1-reading', 'k1-sunday', 'k1-example',
  ]);
  assert.deepEqual(k1Questions.map(question => question.answer), [0, 1, 2, 3]);
});

function mixedResult() {
  return gradeQuiz(createQuizAttempt(questionsForLesson('k1'), {
    type: 'lesson', lessonId: 'k1', level: 'N5',
  }), k1Choices);
}

const expectedAnswers = [
  { questionId: 'k1-meaning', selectedOption: 0 },
  { questionId: 'k1-reading', selectedOption: 1 },
  { questionId: 'k1-sunday', selectedOption: 0 },
  { questionId: 'k1-example', selectedOption: null },
];
const expectedStatuses = ['correct', 'correct', 'incorrect', 'skipped'];

test('k1 fixture grades two correct, one incorrect and one skipped as 2/4', () => {
  const result = mixedResult();
  assert.equal(result.type, 'lesson');
  assert.equal(result.lessonId, 'k1');
  assert.equal(result.level, 'N5');
  assert.equal(result.correctCount, 2);
  assert.equal(result.totalCount, 4);
  assert.deepEqual(result.questionIds, k1Questions.map(question => question.id));
  assert.deepEqual(result.answers, expectedAnswers);
  assert.deepEqual(result.questions, k1Questions);
  assert.deepEqual(quizScore(result), { percentage: 50, label: '2/4 câu đúng' });
  assert.deepEqual(quizReview(result, questions).map(item => item.status), expectedStatuses);
});

test('k1 result snapshot retains 2/4, skipped choice and original content through JSON serialization', () => {
  const result = mixedResult();
  const storedResult = JSON.parse(JSON.stringify(result));
  assert.deepEqual(storedResult, result);
  assert.deepEqual(storedResult.answers, expectedAnswers);
  assert.deepEqual(storedResult.questions, k1Questions);
  assert.deepEqual(quizScore(storedResult), { percentage: 50, label: '2/4 câu đúng' });
  const review = quizReview(storedResult, []);
  assert.deepEqual(review.map(item => item.question), k1Questions);
  assert.deepEqual(review.map(item => item.status), expectedStatuses);
});
