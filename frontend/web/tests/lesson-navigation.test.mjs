import test from 'node:test';
import assert from 'node:assert/strict';
import { createLessonNavigationState, getLessonReturnTo } from '../src/lessonNavigation.ts';
import { questions, questionsForLesson } from '../src/data.ts';

const defaultReturn = { pathname: '/library', search: '', label: 'Thư viện' };

test('lesson navigation uses known destinations and derives the visible label', () => {
  for (const [pathname, label] of [['/', 'Tổng quan'], ['/library', 'Thư viện'], ['/review', 'Ôn tập']]) {
    const destination = { pathname, search: '', label: 'Untrusted label' };
    assert.deepEqual(getLessonReturnTo({ lessonReturnTo: destination }), { pathname, search: '', label });
    assert.deepEqual(createLessonNavigationState(destination), {
      lessonReturnTo: { pathname, search: '', label },
    });
  }
});

test('direct lessons and results opened from history default to the library', () => {
  for (const state of [undefined, null, false, 'previous page', 123, [], {}, { unrelated: '/review' }]) {
    assert.deepEqual(getLessonReturnTo(state), defaultReturn);
  }
  assert.deepEqual(createLessonNavigationState(), { lessonReturnTo: defaultReturn });
});

test('a filtered library URL preserves Japanese and Vietnamese through the whole practice flow', () => {
  const search = `?${new URLSearchParams({ q: 'みず 水 + nước uống', level: 'N5', topic: 'Đồ ăn', status: 'Chưa học' })}`;
  const source = { pathname: '/library', search };
  const expected = { ...source, label: 'Thư viện' };
  const original = structuredClone(source);
  let state = createLessonNavigationState(source);

  // Detail -> quiz -> result -> retry/result -> lesson must carry the same URL.
  for (let hop = 0; hop < 5; hop++) {
    const destination = getLessonReturnTo(state);
    assert.deepEqual(destination, expected);
    const next = createLessonNavigationState(destination);
    assert.notEqual(next, state);
    assert.notEqual(next.lessonReturnTo, destination);
    state = next;
  }

  assert.deepEqual(source, original);
  const restored = new URLSearchParams(getLessonReturnTo(state).search);
  assert.equal(restored.get('q'), 'みず 水 + nước uống');
  assert.equal(restored.get('topic'), 'Đồ ăn');
  assert.equal(restored.get('status'), 'Chưa học');
});

test('navigation state is copied so one flow cannot change an earlier destination', () => {
  const source = { pathname: '/library', search: '?q=みず&topic=Đồ%20ăn' };
  const first = createLessonNavigationState(source);
  const destination = getLessonReturnTo(first);
  const second = createLessonNavigationState(destination);
  assert.notEqual(first.lessonReturnTo, source);
  assert.notEqual(destination, first.lessonReturnTo);
  assert.notEqual(second.lessonReturnTo, first.lessonReturnTo);
  second.lessonReturnTo.search = '?q=changed';
  destination.label = 'Changed';
  assert.deepEqual(getLessonReturnTo(first), { ...source, label: 'Thư viện' });
  assert.equal(source.search, '?q=みず&topic=Đồ%20ăn');
});

test('external, malformed and unrelated paths cannot become a lesson return destination', () => {
  const paths = [
    'https://example.com/library', '//example.com/library', 'javascript:alert(1)',
    '/quiz', '/learn/k1', '/review/session', '/library/', '/library?q=みず',
    '/library#saved', ' /library', '/library\n', '', null, 123,
  ];
  for (const pathname of paths) {
    const destination = { pathname, search: '', label: 'Tổng quan' };
    assert.deepEqual(getLessonReturnTo({ lessonReturnTo: destination }), defaultReturn, String(pathname));
    assert.deepEqual(createLessonNavigationState(destination), { lessonReturnTo: defaultReturn }, String(pathname));
  }
});

test('return queries reject raw fragments and controls while allowing encoded filter text', () => {
  for (const search of ['q=みず', '?q=水#section', '?q=\n水', '?q=\r水', '?q=\u0000水', '?q=\u007f水', 123, null]) {
    assert.deepEqual(getLessonReturnTo({ lessonReturnTo: { pathname: '/review', search } }), defaultReturn, String(search));
  }
  const search = '?q=%23%E6%B0%B4&topic=%C4%90%E1%BB%93+%C4%83n';
  assert.deepEqual(getLessonReturnTo({ lessonReturnTo: { pathname: '/library', search } }), {
    pathname: '/library', search, label: 'Thư viện',
  });
});

test('existing library return state remains supported without enabling other legacy destinations', () => {
  const search = '?topic=%C4%90%E1%BB%93+%C4%83n&q=%E3%81%BF%E3%81%9A';
  assert.deepEqual(getLessonReturnTo({ libraryReturnTo: { pathname: '/library', search } }), {
    pathname: '/library', search, label: 'Thư viện',
  });
  for (const pathname of ['/', '/review', '//example.com/library']) {
    assert.deepEqual(getLessonReturnTo({ libraryReturnTo: { pathname, search: '' } }), defaultReturn);
  }
});

test('practice availability uses only questions explicitly linked to the requested lesson', () => {
  for (const lessonId of [undefined, '', 'unknown', 'k2']) {
    assert.deepEqual(questionsForLesson(lessonId), [], String(lessonId));
  }
  for (const lessonId of ['k1', 'v1', 'g1']) {
    const selected = questionsForLesson(lessonId);
    assert.equal(selected.length, 4, lessonId);
    assert.ok(selected.every(question => question.lessonId === lessonId), lessonId);
    assert.deepEqual(selected.map(question => question.id), questions.filter(question => question.lessonId === lessonId).map(question => question.id));
  }
});
