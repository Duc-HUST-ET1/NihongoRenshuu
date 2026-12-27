import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTIVITY_KEY, countQuizzesOn, readActivity, recordSubmission } from '../src/activity.ts';

function memoryStorage(initial) {
  const values = new Map(initial);
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

// Built from local time, so the assertions hold in any time zone.
const at = (day, hour) => new Date(2026, 11, day, hour).toISOString();

test('counts each quiz once on the day it was submitted', () => {
  const account = [{ id: 'a', submittedAt: at(27, 0) }, { id: 'b', submittedAt: at(27, 23) }];
  const device = [{ id: 'b', submittedAt: at(27, 23) }, { id: 'c', submittedAt: at(26, 23) }];
  assert.equal(countQuizzesOn(new Date(2026, 11, 27, 12), account, device), 2);
  assert.equal(countQuizzesOn(new Date(2026, 11, 26, 12), account, device), 1);
  assert.equal(countQuizzesOn(new Date(2026, 11, 28, 0), account, device), 0);
});

test('records a submission once', () => {
  const storage = memoryStorage();
  recordSubmission(storage, { id: 'a', submittedAt: at(27, 9), answers: ['not kept'] });
  recordSubmission(storage, { id: 'a', submittedAt: at(27, 10) });
  assert.deepEqual(readActivity(storage), [{ id: 'a', submittedAt: at(27, 9) }]);
});

test('damaged or full storage never breaks a submission', () => {
  assert.deepEqual(readActivity(memoryStorage([[ACTIVITY_KEY, '{']])), []);
  assert.deepEqual(readActivity(memoryStorage([[ACTIVITY_KEY, '[1,null,{"id":"x"}]']])), []);
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
  assert.doesNotThrow(() => recordSubmission(full, { id: 'a', submittedAt: at(27, 9) }));
});
