import assert from 'node:assert/strict';
import test from 'node:test';
import { lessons } from '../src/data.ts';
import { removeFromReview, reviewSessionPath, reviewSessionPool, sortReviewItems } from '../src/review.ts';

const saved = ['v1', 'k1', 'r1'];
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

test('a session covers the whole list or only the chosen items', () => {
  const chosen = new URL(reviewSessionPath(['r1', 'v1']), 'http://kotoba.test').searchParams.get('ids');
  assert.deepEqual(reviewSessionPool(saved, chosen), ['v1', 'r1']);
  assert.deepEqual(reviewSessionPool(saved, null), saved);
  assert.deepEqual(reviewSessionPool(saved, 'k2'), []);
  assert.deepEqual(reviewSessionPool(saved, ''), []);
});
