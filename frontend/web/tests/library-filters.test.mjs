import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeLibraryLessons, readLibraryFilters, updateLibraryFilters, resetLibraryFilters } from '../src/libraryFilters.ts';

test('Japanese search and Vietnamese filter values survive a URL round trip', () => {
  const query = '  みず 水 + nước uống  ';
  const params = updateLibraryFilters(new URLSearchParams(), {
    q: query,
    level: 'N5',
    skill: 'Từ vựng',
    topic: 'Đồ ăn',
    status: 'Chưa học',
    practice: '1',
  });
  const restored = readLibraryFilters(new URLSearchParams(params.toString()), 'N4', ['Đồ ăn']);
  assert.deepEqual(restored, {
    query,
    level: 'N5',
    skill: 'Từ vựng',
    topic: 'Đồ ăn',
    status: 'Chưa học',
    practice: true,
  });
});

test('missing or invalid filters use the learner target and safe defaults', () => {
  const defaults = { query: '', level: 'N4', skill: 'Tất cả', topic: 'Tất cả', status: 'Tất cả', practice: false };
  assert.deepEqual(readLibraryFilters(new URLSearchParams(), 'N4'), defaults);
  const invalid = new URLSearchParams({ level: 'N9', skill: 'reading', topic: 'missing', status: 'false', practice: 'true' });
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
  const source = new URLSearchParams({ q: 'みず', level: 'N5', skill: 'Kanji', topic: 'Đồ ăn', status: 'Đã học', practice: '1', source: 'dashboard' });
  const original = source.toString();
  const reset = resetLibraryFilters(source);
  assert.equal(source.toString(), original);
  assert.equal(reset.toString(), 'source=dashboard');
  assert.deepEqual(readLibraryFilters(reset, 'N4'), {
    query: '', level: 'N4', skill: 'Tất cả', topic: 'Tất cả', status: 'Tất cả', practice: false,
  });
  const all = resetLibraryFilters(source, true);
  assert.equal(all.get('level'), 'Tất cả');
  assert.equal(all.get('source'), 'dashboard');
  assert.deepEqual(readLibraryFilters(all, 'N4'), {
    query: '', level: 'Tất cả', skill: 'Tất cả', topic: 'Tất cả', status: 'Tất cả', practice: false,
  });
  assert.deepEqual([...all.keys()].sort(), ['level', 'source']);
});

test('removing the practice filter preserves the query and other filters', () => {
  const params = new URLSearchParams('q=%E6%B0%B4&skill=T%E1%BB%AB+v%E1%BB%B1ng&practice=1&practice=1');
  const next = updateLibraryFilters(params, { practice: '' });
  assert.equal(next.has('practice'), false);
  assert.deepEqual(readLibraryFilters(next, 'N5'), {
    query: '水', level: 'N5', skill: 'Từ vựng', topic: 'Tất cả', status: 'Tất cả', practice: false,
  });
});

test('catalog counts and metadata override local duplicates, including a zero count', () => {
  const changed = { id: 'v1', title: 'Nước từ API', level: 'N5', skill: 'Từ vựng',
    topic: 'Đồ uống', japanese: '水', reading: 'みず', meaning: 'nước', questionCount: 0 };
  const k2 = { id: 'k2', title: '食 — Ăn', level: 'N5', skill: 'Kanji',
    topic: 'Đời sống', japanese: '食', reading: 'しょく・た', meaning: 'ăn, thức ăn', questionCount: 4 };
  const apiOnly = { ...changed, id: 'api-only', title: 'Bài mới từ API', questionCount: 2 };
  const merged = mergeLibraryLessons([changed, k2, apiOnly]);
  assert.equal(merged.length, new Set(merged.map(lesson => lesson.id)).size);
  assert.deepEqual(merged.find(lesson => lesson.id === 'v1'), { ...changed, source: 'api' });
  assert.deepEqual(merged.find(lesson => lesson.id === 'api-only'), { ...apiOnly, source: 'api' });
  assert.equal(merged.find(lesson => lesson.id === 'l1'), undefined);
  assert.deepEqual(merged.filter(lesson => lesson.id === 'k2'), [{ ...k2, source: 'api' }]);
  assert.equal(readLibraryFilters(new URLSearchParams({ topic: 'Đồ uống' }), 'N5', merged.map(lesson => lesson.topic)).topic, 'Đồ uống');
});

test('without a catalog response, only sample-only lessons and their exact linked counts are available', () => {
  const lessons = mergeLibraryLessons([]);
  assert.deepEqual(lessons.map(({ id, questionCount }) => [id, questionCount]),
    [['k3', 0], ['v2', 1], ['g2', 1], ['l2', 0]]);
});

test('the N5 reading and practice filters survive a URL round trip and keep the r1 catalog row', () => {
  const { detail, examples, passage, ...summary } = JSON.parse(readFileSync(
    new URL('../../../shared/api-contracts/learning-r1/lesson.json', import.meta.url), 'utf8'));
  const r1 = { ...summary, questionCount: 3 };
  const params = updateLibraryFilters(new URLSearchParams(), { level: 'N5', skill: 'Đọc hiểu', practice: '1' });
  assert.deepEqual(readLibraryFilters(new URLSearchParams(params.toString()), 'N4'), {
    query: '', level: 'N5', skill: 'Đọc hiểu', topic: 'Tất cả', status: 'Tất cả', practice: true,
  });
  assert.deepEqual(mergeLibraryLessons([r1]).filter(lesson => lesson.skill === 'Đọc hiểu'),
    [{ ...r1, source: 'api' }]);
});

test('the l1 summary is shown once from Listening and a stale Learning row stays hidden', () => {
  const { detail, examples, listening, ...summary } = JSON.parse(readFileSync(
    new URL('../../../shared/api-contracts/listening-l1/lesson.json', import.meta.url), 'utf8'));
  const l1 = { ...summary, questionCount: 3 };
  const stale = { ...l1, title: 'Lượt cũ', questionCount: 1 };
  assert.deepEqual(mergeLibraryLessons([stale], [l1]).filter(lesson => lesson.id === 'l1'),
    [{ ...l1, source: 'api' }]);
  assert.equal(mergeLibraryLessons([stale]).some(lesson => lesson.id === 'l1'), false);
  assert.deepEqual(mergeLibraryLessons([], [l1]).filter(lesson => lesson.id === 'l1'),
    [{ ...l1, source: 'api' }]);
});

test('lessons are ordered by skill and then by number, whatever order the API returns', () => {
  const row = (id, skill) => ({ id, title: id, level: 'N5', skill, topic: 'x', japanese: 'x', reading: 'x', meaning: 'x', questionCount: 3 });
  const merged = mergeLibraryLessons([row('r2', 'Đọc hiểu'), row('v1', 'Từ vựng'), row('k10', 'Kanji'), row('k4', 'Kanji')], [row('l1', 'Nghe hiểu')]);
  assert.deepEqual(merged.map(lesson => lesson.id), ['k3', 'k4', 'k10', 'v1', 'v2', 'g2', 'l1', 'l2', 'r2']);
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
