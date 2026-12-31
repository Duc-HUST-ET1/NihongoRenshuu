import assert from 'node:assert/strict';
import test from 'node:test';
import { lastDays, quizDays, reviewDays, skillAccuracy, streak } from '../src/insights.ts';

// Built from local time, so the assertions hold in any time zone.
const quiz = (id, day, hour = 12) => ({ id, submittedAt: new Date(2026, 11, day, hour).toISOString() });

test('quizzes are counted once per local day, wherever they were saved', () => {
  const days = quizDays([quiz('a', 30, 0), quiz('b', 30, 23)], [quiz('b', 30, 23), quiz('c', 31)], [{ id: 'd', submittedAt: 'broken' }]);
  assert.deepEqual([...days], [['2026-12-30', 2], ['2026-12-31', 1]]);
});

test('the last days include quiet ones and cross into the previous month', () => {
  assert.deepEqual(lastDays(new Map([['2026-12-01', 3]]), '2026-12-02', 4), [
    { day: '2026-11-29', count: 0 }, { day: '2026-11-30', count: 0 }, { day: '2026-12-01', count: 3 }, { day: '2026-12-02', count: 0 },
  ]);
});

test('a streak survives until today is over and ends at a missed day', () => {
  const days = quizDays([quiz('a', 27), quiz('b', 29), quiz('c', 30)]);
  assert.equal(streak(days, '2026-12-30'), 2);
  assert.equal(streak(days, '2026-12-31'), 2);
  assert.equal(streak(days, '2027-01-01'), 0);
  assert.equal(streak(new Map(), '2026-12-31'), 0);
});

test('lessons come back on their own day and overdue ones today', () => {
  const schedules = { late: { stage: 1, dueOn: '2026-12-20' }, soon: { stage: 2, dueOn: '2027-01-02' }, later: { stage: 3, dueOn: '2027-01-09' }, removed: { stage: 1, dueOn: '2027-01-05' } };
  assert.deepEqual([...reviewDays(['later', 'soon', 'late', 'new'], schedules, '2026-12-31')],
    [['2026-12-31', 2], ['2027-01-02', 1], ['2027-01-09', 1]]);
});

const question = (id, skill) => ({ id, level: 'N5', skill, topic: 'x', prompt: 'p', options: ['a', 'b'], answer: 0, explanation: 'e' });
const result = (id, questions, choices) => ({
  id, type: 'custom', level: 'N5', submittedAt: '2026-12-31T00:00:00.000Z', questions,
  questionIds: questions.map(item => item.id), totalCount: questions.length,
  answers: questions.map((item, index) => ({ questionId: item.id, selectedOption: choices[index] })),
  correctCount: choices.filter(choice => choice === 0).length,
});

test('accuracy per skill counts skipped answers as missed and each result once', () => {
  const kanji = question('k', 'Kanji'); const word = question('w', 'Từ vựng');
  const first = result('r1', [kanji, word], [0, null]);
  assert.deepEqual(skillAccuracy([first, first, result('r2', [kanji], [1])], []), [
    { skill: 'Kanji', total: 2, correct: 1 }, { skill: 'Từ vựng', total: 1, correct: 0 },
  ]);
});

test('results without their questions use the built-in ones or are left out', () => {
  const kanji = question('k', 'Kanji');
  const { questions: _, ...old } = result('r1', [kanji], [0]);
  assert.deepEqual(skillAccuracy([old], [kanji]), [{ skill: 'Kanji', total: 1, correct: 1 }]);
  assert.deepEqual(skillAccuracy([old], []), []);
});
