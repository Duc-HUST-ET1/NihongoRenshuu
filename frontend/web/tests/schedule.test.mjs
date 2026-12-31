import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { addDays, answerSession, dayKey, daysUntil, describeDue, dueLessons, isReviewSchedule, nextReviewDay, rateReview, startSession } from '../src/schedule.ts';

const today = '2026-12-31';

test('remembering a lesson each time it is due spaces it 1, 3, 7, 14 and then 30 days apart', () => {
  let schedule;
  let day = today;
  const gaps = [];
  for (let round = 0; round < 7; round += 1) {
    schedule = rateReview(schedule, true, day);
    gaps.push(daysUntil(schedule.dueOn, day));
    day = schedule.dueOn;
  }
  assert.deepEqual(gaps, [1, 3, 7, 14, 30, 30, 30]);
  assert.equal(schedule.stage, 5);
});

test('forgetting starts over and extra practice does not push a lesson away', () => {
  const later = { stage: 4, dueOn: '2027-01-10' };
  assert.equal(rateReview(later, true, today), later);
  const forgotten = rateReview(later, false, today);
  assert.deepEqual(forgotten, { stage: 0, dueOn: today });
  assert.deepEqual(rateReview(forgotten, true, today), { stage: 1, dueOn: '2027-01-01' });
  // Reviewing late counts from the day of the review, not from the day it was due.
  assert.deepEqual(rateReview({ stage: 1, dueOn: '2026-12-01' }, true, today), { stage: 2, dueOn: '2027-01-03' });
});

test('a lesson is due from its day on, or when it was never rated', () => {
  const schedules = { k1: { stage: 1, dueOn: today }, v1: { stage: 1, dueOn: '2027-01-01' }, r1: { stage: 2, dueOn: '2026-12-01' }, l1: { stage: 3, dueOn: '2027-01-01' } };
  const review = ['k1', 'v1', 'g1', 'r1', 'l1'];
  assert.deepEqual(dueLessons(review, schedules, today), ['k1', 'g1', 'r1']);
  assert.deepEqual(nextReviewDay(review, schedules, today), { day: '2027-01-01', count: 2 });
  assert.equal(nextReviewDay(['k1', 'g1'], schedules, today), null);
  assert.deepEqual([undefined, schedules.r1, schedules.v1, { stage: 3, dueOn: '2027-01-07' }].map(item => describeDue(item, today)),
    ['Ôn hôm nay', 'Ôn hôm nay', 'Ngày mai', 'Sau 7 ngày']);
});

test('days follow the local calendar, across months, leap years and clock changes', () => {
  assert.equal(dayKey(new Date(2027, 0, 5, 23, 59)), '2027-01-05');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-12-31', 30), '2027-01-30');
  // New York changes its clocks on 14 March 2027, and late evening there is already the next day in UTC.
  const script = `import { addDays, daysUntil, dayKey } from ${JSON.stringify(new URL('../src/schedule.ts', import.meta.url).href)};
    console.log(JSON.stringify([addDays('2027-03-13', 3), daysUntil('2027-03-16', '2027-03-13'), dayKey(new Date('2027-03-14T03:30:00Z'))]))`;
  const output = execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', script],
    { env: { ...process.env, TZ: 'America/New_York' }, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(output), ['2027-03-16', 3, '2027-03-13']);
});

test('a stored schedule must hold a possible stage and a real day', () => {
  assert.ok(isReviewSchedule({ stage: 0, dueOn: today }));
  for (const value of [null, 'k1', {}, { stage: 1 }, { stage: 6, dueOn: today }, { stage: 1.5, dueOn: today },
    { stage: 1, dueOn: '2027-02-30' }, { stage: 1, dueOn: '31/12/2026' }]) assert.equal(isReviewSchedule(value), false, JSON.stringify(value));
});

test('a session asks a forgotten lesson again and ends once everything was remembered', () => {
  let session = startSession(['k1', 'v1', 'r1']);
  for (const remembered of [false, true, true]) session = answerSession(session, remembered);
  assert.deepEqual(session, { queue: ['k1'], total: 3, forgotten: ['k1'], done: ['v1', 'r1'] });
  session = answerSession(answerSession(session, false), true);
  assert.deepEqual(session, { queue: [], total: 3, forgotten: ['k1'], done: ['v1', 'r1', 'k1'] });
});
