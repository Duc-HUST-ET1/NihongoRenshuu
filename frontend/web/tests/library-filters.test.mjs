import test from 'node:test';
import assert from 'node:assert/strict';
import { readLibraryFilters, updateLibraryFilters, resetLibraryFilters } from '../src/libraryFilters.ts';

test('Japanese search and Vietnamese filter values survive a URL round trip', () => {
  const query = '  みず 水 + nước uống  ';
  const params = updateLibraryFilters(new URLSearchParams(), {
    q: query,
    level: 'N5',
    skill: 'Từ vựng',
    topic: 'Đồ ăn',
    status: 'Chưa học',
  });
  const restored = readLibraryFilters(new URLSearchParams(params.toString()), 'N4');
  assert.deepEqual(restored, {
    query,
    level: 'N5',
    skill: 'Từ vựng',
    topic: 'Đồ ăn',
    status: 'Chưa học',
  });
});

test('missing or invalid filters use the learner target and safe defaults', () => {
  const defaults = { query: '', level: 'N4', skill: 'Tất cả', topic: 'Tất cả', status: 'Tất cả' };
  assert.deepEqual(readLibraryFilters(new URLSearchParams(), 'N4'), defaults);
  const invalid = new URLSearchParams({ level: 'N9', skill: 'reading', topic: 'missing', status: 'false' });
  assert.deepEqual(readLibraryFilters(invalid, 'N4'), defaults);
  assert.equal(readLibraryFilters(invalid, 'unknown-target').level, 'N5');
  assert.equal(readLibraryFilters(new URLSearchParams({ level: 'Tất cả' }), 'N4').level, 'Tất cả');
  assert.equal(readLibraryFilters(new URLSearchParams({ level: 'N3' }), 'N4').level, 'N3');
});

test('changing one filter preserves the others, unrelated parameters and the source URL', () => {
  const source = new URLSearchParams({ q: '水', level: 'N5', skill: 'Từ vựng', topic: 'Đồ ăn', status: 'Chưa học', campaign: 'học hè' });
  source.append('tag', 'one');
  source.append('tag', 'two');
  const original = source.toString();
  const next = updateLibraryFilters(source, { q: 'みず' });
  assert.equal(source.toString(), original);
  assert.notEqual(next, source);
  assert.equal(next.get('q'), 'みず');
  for (const key of ['level', 'skill', 'topic', 'status', 'campaign']) assert.equal(next.get(key), source.get(key), key);
  assert.deepEqual(next.getAll('tag'), ['one', 'two']);
  const cleared = updateLibraryFilters(next, { q: '', topic: '' });
  assert.equal(cleared.has('q'), false);
  assert.equal(cleared.has('topic'), false);
  assert.equal(cleared.get('status'), 'Chưa học');
  assert.equal(next.get('q'), 'みず');
  assert.equal(next.get('topic'), 'Đồ ăn');
});

test('reset removes all active filters together and follows the current target', () => {
  const source = new URLSearchParams({ q: 'みず', level: 'N5', skill: 'Kanji', topic: 'Đồ ăn', status: 'Đã học', source: 'dashboard' });
  const original = source.toString();
  const reset = resetLibraryFilters(source);
  assert.equal(source.toString(), original);
  assert.equal(reset.toString(), 'source=dashboard');
  assert.deepEqual(readLibraryFilters(reset, 'N4'), {
    query: '', level: 'N4', skill: 'Tất cả', topic: 'Tất cả', status: 'Tất cả',
  });
  const all = resetLibraryFilters(source, true);
  assert.equal(all.get('level'), 'Tất cả');
  assert.equal(all.get('source'), 'dashboard');
  assert.deepEqual(readLibraryFilters(all, 'N4'), {
    query: '', level: 'Tất cả', skill: 'Tất cả', topic: 'Tất cả', status: 'Tất cả',
  });
  assert.deepEqual([...all.keys()].sort(), ['level', 'source']);
});

test('updating or clearing a repeated filter leaves no stale duplicate values', () => {
  const source = new URLSearchParams('q=old&q=stale&topic=invalid&topic=invalid-again&keep=1');
  const next = updateLibraryFilters(source, { q: 'みず', topic: 'Đồ ăn' });
  assert.deepEqual(next.getAll('q'), ['みず']);
  assert.deepEqual(next.getAll('topic'), ['Đồ ăn']);
  assert.equal(next.get('keep'), '1');
  const cleared = updateLibraryFilters(source, { q: '', topic: '' });
  assert.equal(cleared.toString(), 'keep=1');
  assert.deepEqual(source.getAll('q'), ['old', 'stale']);
});
