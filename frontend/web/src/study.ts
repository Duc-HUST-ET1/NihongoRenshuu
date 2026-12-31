import { isReviewSchedule, type ReviewSchedules } from './schedule.ts';

// Learned lessons, the review list with its schedule and settings of signed-in accounts, as kept in this browser:
// the last state the server confirmed plus the changes it has not confirmed yet. Guests keep
// theirs in the device preferences.
export const STUDY_KEY = 'kotoba-account-study-v1';

export type StudySettings = { level: string; dailyQuizzes: number; furigana: boolean; name: string; onboarded: boolean };
// `schedule` holds the lessons of the review list that were rated at least once.
export type StudyLists = { learned: string[]; review: string[]; schedule: ReviewSchedules };
export type Study = StudyLists & { settings: Partial<StudySettings> };
export type StudyView = StudyLists & StudySettings;
// `true` adds a lesson to the list and `false` removes it.
type ListChanges = Record<string, boolean>;
export type PendingStudy = { learned: ListChanges; review: ListChanges; schedule: ReviewSchedules; settings: Partial<StudySettings> };
export type StudyEntry = { study: Study | null; pending: PendingStudy };
export type StudyStore = { current: string | null; accounts: Record<string, StudyEntry> };

const levels = ['N5', 'N4', 'N3', 'N2', 'N1'];
const lessonId = /^[kvgrl][1-9]\d{0,5}$/;
const settingRules: Record<keyof StudySettings, (value: unknown) => boolean> = {
  level: value => typeof value === 'string' && levels.includes(value),
  dailyQuizzes: value => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 20,
  furigana: value => typeof value === 'boolean',
  name: value => typeof value === 'string' && value.length <= 80,
  onboarded: value => typeof value === 'boolean',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const readIds = (value: unknown) => Array.isArray(value)
  ? [...new Set(value.filter((id): id is string => typeof id === 'string' && lessonId.test(id)))] : [];
const readSettings = (value: unknown): Partial<StudySettings> => isRecord(value)
  ? Object.fromEntries(Object.entries(settingRules).filter(([key, valid]) => valid(value[key])).map(([key]) => [key, value[key]])) : {};
const readListChanges = (value: unknown): ListChanges => isRecord(value)
  ? Object.fromEntries(Object.entries(value).filter((item): item is [string, boolean] => lessonId.test(item[0]) && typeof item[1] === 'boolean')) : {};
const readSchedules = (value: unknown): ReviewSchedules => isRecord(value)
  ? Object.fromEntries(Object.entries(value).flatMap(([id, item]) => lessonId.test(id) && isReviewSchedule(item)
    ? [[id, { stage: item.stage, dueOn: item.dueOn }]] : [])) : {};

// Removing a lesson from the review list ends its schedule.
export const keepSchedules = (schedule: ReviewSchedules, review: string[]): ReviewSchedules =>
  Object.fromEntries(Object.entries(schedule).filter(([id]) => review.includes(id)));

export const emptyPending = (): PendingStudy => ({ learned: {}, review: {}, schedule: {}, settings: {} });
export const hasPending = (pending: PendingStudy) => Object.values(pending).some(part => Object.keys(part).length > 0);

export function readStudy(value: unknown): Study | null {
  if (!isRecord(value) || !Array.isArray(value.learned) || !Array.isArray(value.review) || !isRecord(value.settings)) return null;
  return { learned: readIds(value.learned), review: readIds(value.review), schedule: readSchedules(value.schedule), settings: readSettings(value.settings) };
}

// Changes the server would reject are dropped here, so one bad value cannot block the rest.
export function readStudyStore(storage: Pick<Storage, 'getItem'>): StudyStore {
  try {
    const stored: unknown = JSON.parse(storage.getItem(STUDY_KEY) ?? '{}');
    if (!isRecord(stored) || !isRecord(stored.accounts)) return { current: null, accounts: {} };
    const accounts = Object.entries(stored.accounts).filter((item): item is [string, Record<string, unknown>] => isRecord(item[1]))
      .map(([id, { study, pending }]) => [id, {
        study: readStudy(study),
        pending: isRecord(pending) ? {
          learned: readListChanges(pending.learned), review: readListChanges(pending.review),
          schedule: readSchedules(pending.schedule), settings: readSettings(pending.settings),
        } : emptyPending(),
      }]);
    return { current: typeof stored.current === 'string' ? stored.current : null, accounts: Object.fromEntries(accounts) };
  } catch {
    return { current: null, accounts: {} };
  }
}

export const studyEntry = (store: StudyStore, accountId: string): StudyEntry =>
  store.accounts[accountId] ?? { study: null, pending: emptyPending() };

const setEntry = (store: StudyStore, accountId: string, entry: StudyEntry): StudyStore =>
  ({ ...store, accounts: { ...store.accounts, [accountId]: entry } });

function applyList(ids: string[], changes: ListChanges) {
  return [...ids.filter(id => changes[id] !== false), ...Object.keys(changes).filter(id => changes[id] && !ids.includes(id))];
}

// Until an account's settings are known, this device's settings stand in for them.
export function viewStudy({ study, pending }: StudyEntry, device: StudyView): StudyView {
  const { level, dailyQuizzes, furigana, name, onboarded } = device;
  const review = applyList(study?.review ?? [], pending.review);
  return {
    level, dailyQuizzes, furigana, name, onboarded, ...study?.settings, ...pending.settings,
    learned: applyList(study?.learned ?? [], pending.learned),
    review,
    schedule: keepSchedules({ ...study?.schedule, ...pending.schedule }, review),
  };
}

function mergeList(pending: ListChanges, changes: ListChanges = {}) {
  const merged = { ...pending };
  // Delete first: the newest change goes last, which is where a newly saved lesson belongs.
  for (const [id, added] of Object.entries(changes)) {
    delete merged[id];
    merged[id] = added;
  }
  return merged;
}

export function changeStudy(store: StudyStore, accountId: string, changes: Partial<PendingStudy>): StudyStore {
  const { study, pending } = studyEntry(store, accountId);
  return setEntry(store, accountId, { study, pending: {
    learned: mergeList(pending.learned, changes.learned),
    review: mergeList(pending.review, changes.review),
    schedule: Object.fromEntries(Object.entries({ ...pending.schedule, ...changes.schedule }).filter(([id]) => changes.review?.[id] !== false)),
    settings: { ...pending.settings, ...changes.settings },
  } });
}

// Compared by content: both sides were read from storage separately.
function unconfirmed<T extends object>(pending: T, sent: T): T {
  return Object.fromEntries(Object.entries(pending)
    .filter(([key, value]) => JSON.stringify((sent as Record<string, unknown>)[key]) !== JSON.stringify(value))) as T;
}

// A change made while `sent` was on its way stays pending.
export function confirmStudy(store: StudyStore, accountId: string, study: Study, sent: PendingStudy): StudyStore {
  const { pending } = studyEntry(store, accountId);
  return setEntry(store, accountId, { study, pending: {
    learned: unconfirmed(pending.learned, sent.learned),
    review: unconfirmed(pending.review, sent.review),
    schedule: unconfirmed(pending.schedule, sent.schedule),
    settings: unconfirmed(pending.settings, sent.settings),
  } });
}

// Settings an account has never saved start from this device, as a guest may have set them up.
export function fillMissingSettings(store: StudyStore, accountId: string, settings: StudySettings): StudyStore {
  const { study, pending } = studyEntry(store, accountId);
  return changeStudy(store, accountId, { settings: { ...readSettings(settings), ...study?.settings, ...pending.settings } });
}

// Other accounts stay only while they still have changes to send.
function keepUnsent(store: StudyStore, accountId: string | null): StudyStore {
  return { current: accountId, accounts: Object.fromEntries(Object.entries(store.accounts)
    .filter(([id, entry]) => id === accountId || hasPending(entry.pending))) };
}

export function signInStudy(store: StudyStore, accountId: string, guest: StudyLists): StudyStore {
  const added = (ids: unknown) => Object.fromEntries(readIds(ids).map(id => [id, true]));
  return changeStudy(keepUnsent(store, accountId), accountId, {
    learned: added(guest.learned), review: added(guest.review),
    schedule: keepSchedules(readSchedules(guest.schedule), readIds(guest.review)),
  });
}

export const signOutStudy = (store: StudyStore): StudyStore => keepUnsent(store, null);

export function studyRequest({ learned, review, schedule, settings }: PendingStudy) {
  const list = (changes: ListChanges) => ({
    add: Object.keys(changes).filter(id => changes[id]), remove: Object.keys(changes).filter(id => !changes[id]),
  });
  return { learned: list(learned), review: list(review), ...(Object.keys(schedule).length ? { schedule } : {}), settings };
}
