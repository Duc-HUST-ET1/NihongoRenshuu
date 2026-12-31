import assert from 'node:assert/strict';
import test from 'node:test';
import { LearningApiError } from '../src/learningApi.ts';
import { loadStudy, ProgressSessionError, saveStudy } from '../src/progressApi.ts';
import { changeStudy, confirmStudy, emptyPending, fillMissingSettings, hasPending, readStudyStore, signInStudy, signOutStudy, STUDY_KEY, studyEntry, studyRequest, viewStudy } from '../src/study.ts';

const settings = { level: 'N5', dailyQuizzes: 2, furigana: false, name: 'Khách', onboarded: false };
const device = { ...settings, learned: [], review: [], schedule: {} };
const empty = { current: null, accounts: {} };
const guest = { learned: [], review: [], schedule: {} };
const server = (study = {}) => ({ learned: [], review: [], schedule: {}, settings: {}, ...study });
const storage = value => ({ getItem: key => key === STUDY_KEY ? value : null });
const view = (store, id = 'a') => viewStudy(studyEntry(store, id), device);
const signal = () => new AbortController().signal;

test('guest lists move to the account on top of what it already has', () => {
  let store = signInStudy(empty, 'a', { learned: ['k1', 'bad'], review: ['v1', 'k2'] });
  assert.deepEqual([view(store).learned, view(store).review], [['k1'], ['v1', 'k2']]);
  store = confirmStudy(store, 'a', server({ learned: ['g1'], review: ['v1'], settings: { level: 'N4' } }), emptyPending());
  assert.deepEqual([view(store).learned, view(store).review, view(store).level], [['g1', 'k1'], ['v1', 'k2'], 'N4']);
  assert.deepEqual(studyRequest(studyEntry(store, 'a').pending),
    { learned: { add: ['k1'], remove: [] }, review: { add: ['v1', 'k2'], remove: [] }, settings: {} });
});

test('a change made while another is being sent stays pending', () => {
  let store = signInStudy(empty, 'a', guest);
  store = changeStudy(store, 'a', { review: { k1: true, k2: true }, settings: { name: 'La', level: 'N4' } });
  const sent = studyEntry(store, 'a').pending;
  store = changeStudy(store, 'a', { review: { k1: false }, settings: { name: 'Lan' } });
  store = confirmStudy(store, 'a', server({ review: ['k1', 'k2'], settings: { name: 'La', level: 'N4' } }), sent);
  assert.deepEqual(studyEntry(store, 'a').pending, { learned: {}, review: { k1: false }, schedule: {}, settings: { name: 'Lan' } });
  assert.deepEqual([view(store).review, view(store).name, view(store).level], [['k2'], 'Lan', 'N4']);
});

test('a lesson removed and saved again before sending becomes the newest', () => {
  let store = changeStudy(empty, 'a', { review: { k1: true, k2: true } });
  store = changeStudy(changeStudy(store, 'a', { review: { k1: false } }), 'a', { review: { k1: true } });
  assert.deepEqual(view(store).review, ['k2', 'k1']);
});

test('a guest schedule moves to the account and a removed lesson loses its own', () => {
  const plan = (stage, dueOn) => ({ stage, dueOn });
  let store = signInStudy(empty, 'a', { learned: [], review: ['k1', 'v1'], schedule: { k1: plan(1, '2027-01-01'), v1: { stage: 9 }, g1: plan(1, '2027-01-01') } });
  assert.deepEqual(studyRequest(studyEntry(store, 'a').pending).schedule, { k1: plan(1, '2027-01-01') });

  // Rated again while the first rating is on its way: only the newer one is still to be sent.
  const sent = studyEntry(store, 'a').pending;
  store = changeStudy(store, 'a', { schedule: { k1: plan(0, '2026-12-31') } });
  store = confirmStudy(store, 'a', server({ review: ['k1', 'v1'], schedule: { k1: plan(1, '2027-01-01') } }), sent);
  assert.deepEqual(studyEntry(store, 'a').pending.schedule, { k1: plan(0, '2026-12-31') });
  assert.deepEqual(view(store).schedule, { k1: plan(0, '2026-12-31') });

  // The same rating read back from storage is a different object but not a different change.
  const stored = JSON.parse(JSON.stringify(studyEntry(store, 'a').pending));
  assert.equal(hasPending(studyEntry(confirmStudy(store, 'a', server({ review: ['k1'] }), stored), 'a').pending), false);

  store = changeStudy(store, 'a', { review: { k1: false } });
  assert.deepEqual(view(store).schedule, {});
  assert.deepEqual(studyRequest(studyEntry(store, 'a').pending), { learned: { add: [], remove: [] }, review: { add: [], remove: ['k1'] }, settings: {} });
  // Saving it again before the removal was sent undoes the removal, schedule included.
  store = changeStudy(store, 'a', { review: { k1: true } });
  assert.deepEqual(view(store).schedule, { k1: plan(1, '2027-01-01') });
});

test('device settings fill only what the account has never saved', () => {
  let store = confirmStudy(signInStudy(empty, 'a', guest), 'a', server({ settings: { level: 'N3', furigana: false } }), emptyPending());
  store = changeStudy(store, 'a', { settings: { dailyQuizzes: 5 } });
  store = fillMissingSettings(store, 'a', { ...settings, furigana: true, name: 'x'.repeat(81) });
  assert.deepEqual(view(store), { ...device, level: 'N3', furigana: false, dailyQuizzes: 5 });
  assert.equal('name' in studyEntry(store, 'a').pending.settings, false);
});

test('accounts on one device stay apart and unsent changes survive signing out', () => {
  let store = changeStudy(signInStudy(empty, 'a', { learned: ['k1'], review: [], schedule: {} }), 'a', { review: { k2: true } });
  store = signInStudy(signOutStudy(store), 'b', guest);
  assert.deepEqual([view(store, 'b').learned, view(store, 'b').review], [[], []]);
  const back = signInStudy(signOutStudy(store), 'a', guest);
  assert.deepEqual([view(back).learned, view(back).review], [['k1'], ['k2']]);
  assert.deepEqual(Object.keys(back.accounts), ['a']);

  const sent = confirmStudy(back, 'a', server({ learned: ['k1'], review: ['k2'] }), studyEntry(back, 'a').pending);
  assert.equal(hasPending(studyEntry(sent, 'a').pending), false);
  assert.deepEqual(signOutStudy(sent), empty);
});

test('a damaged store loses only its invalid parts', () => {
  for (const raw of [null, '{', '[]', '{"accounts":[]}']) assert.deepEqual(readStudyStore(storage(raw)), empty);
  const store = readStudyStore(storage(JSON.stringify({ current: 'a', accounts: { b: null, a: {
    study: { learned: 'k1', review: [], schedule: { k1: null }, settings: {} },
    pending: { learned: { k1: true, x9: true }, review: { k2: 'yes' }, settings: { level: 'N9', furigana: true, theme: 'dark' } },
  } } })));
  assert.deepEqual(store, { current: 'a', accounts: { a: {
    study: null, pending: { learned: { k1: true }, review: {}, schedule: {}, settings: { furigana: true } },
  } } });
});

test('the study client loads, sends changes for one account and reports failures', async t => {
  const calls = [];
  let reply = () => Response.json({ study: server({ review: ['k1'] }) });
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    calls.push([path, init.method, init.headers['X-Progress-Account'], init.body && JSON.parse(init.body)]);
    return reply();
  });
  const pending = { ...emptyPending(), review: { k1: true, v1: false } };
  assert.deepEqual(await loadStudy('a', signal()), server({ review: ['k1'] }));
  assert.deepEqual(await saveStudy('a', pending, signal()), server({ review: ['k1'] }));
  assert.deepEqual(calls, [
    ['/api/progress/study', 'GET', 'a', undefined],
    ['/api/progress/study', 'PATCH', 'a', { learned: { add: [], remove: [] }, review: { add: ['k1'], remove: ['v1'] }, settings: {} }],
  ]);

  reply = () => Response.json({ study: { learned: [] } });
  await assert.rejects(loadStudy('a', signal()), error => error instanceof LearningApiError && error.kind === 'contract');
  reply = () => Response.json({ error: { code: 'AUTH_REQUIRED', message: 'Vui lòng đăng nhập.' } }, { status: 401 });
  await assert.rejects(saveStudy('a', pending, signal()), ProgressSessionError);
});
