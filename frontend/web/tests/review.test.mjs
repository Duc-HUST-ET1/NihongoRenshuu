import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { sampleLessons } from '../src/data.ts';
import { removeFromReview, reviewCards, reviewSessionPath, reviewSessionPool, sortReviewItems } from '../src/review.ts';

const saved = ['v1', 'k1', 'r1'];
const contract = id => JSON.parse(readFileSync(new URL(`../../../shared/api-contracts/learning-${id}/lesson.json`, import.meta.url), 'utf8'));
const lessons = [...['k1', 'k2', 'v1', 'r1'].map(contract), ...sampleLessons];
const items = lessons.filter(lesson => saved.includes(lesson.id));
const ids = list => list.map(lesson => lesson.id);

test('bulk removal drops every chosen item at once', () => {
  assert.deepEqual(removeFromReview(saved, ['v1', 'r1']), ['k1']);
  assert.deepEqual(removeFromReview(saved, saved), []);
  assert.deepEqual(saved, ['v1', 'k1', 'r1']);
});

test('newest sort follows the order items were saved in', () => {
  assert.deepEqual(ids(sortReviewItems(items, saved, 'Mới lưu')), ['r1', 'k1', 'v1']);
});

test('the lesson due soonest comes first, after those never rated', () => {
  const schedule = { v1: { stage: 2, dueOn: '2027-01-02' }, k1: { stage: 1, dueOn: '2026-12-30' } };
  assert.deepEqual(ids(sortReviewItems(items, saved, 'Đến hạn trước', schedule)), ['r1', 'k1', 'v1']);
});

test('a session covers the whole list or only the chosen items', () => {
  const chosen = new URL(reviewSessionPath(['r1', 'v1']), 'http://kotoba.test').searchParams.get('ids');
  assert.deepEqual(reviewSessionPool(saved, chosen), ['v1', 'r1']);
  assert.deepEqual(reviewSessionPool(saved, null), saved);
  assert.deepEqual(reviewSessionPool(saved, 'k2'), []);
  assert.deepEqual(reviewSessionPool(saved, ''), []);
});

test('review questions come only from the chosen lessons', () => {
  const lesson = id => lessons.find(item => item.id === id);
  const question = id => ({ id, prompt: id, options: ['a', 'b'], answer: 0 });
  const { cards, withoutQuestions } = reviewCards([
    { lesson: lesson('k2'), questions: [question('k2-a'), question('k2-b')] },
    { lesson: lesson('v2'), questions: [] },
    { lesson: { ...lesson('r1'), passage: 'お知らせ' }, questions: [question('r1-a')] },
  ]);
  assert.deepEqual(cards.map(card => [card.lessonId, card.question.id, card.last, card.passage]),
    [['k2', 'k2-a', false, undefined], ['k2', 'k2-b', true, undefined], ['r1', 'r1-a', true, 'お知らせ']]);
  assert.deepEqual(withoutQuestions, [lesson('v2').title]);
});
