import { isProgressLessonId } from './attempt.mjs';

const listNames = ['learned', 'review'];
const maxListChanges = 500;
const maxStage = 5;
const levels = new Set(['N5', 'N4', 'N3', 'N2', 'N1']);
const settingRules = {
  level: value => levels.has(value),
  dailyQuizzes: value => Number.isInteger(value) && value >= 1 && value <= 20,
  furigana: value => typeof value === 'boolean',
  name: value => typeof value === 'string' && value.length <= 80,
  onboarded: value => typeof value === 'boolean',
};

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOnlyKeys(value, allowed) {
  return Object.keys(value).every(key => allowed.includes(key));
}

function readListChanges(value = {}) {
  if (!isRecord(value) || !hasOnlyKeys(value, ['add', 'remove'])) return null;
  const { add = [], remove = [] } = value;
  if (![add, remove].every(ids => Array.isArray(ids) && ids.length <= maxListChanges && ids.every(isProgressLessonId))) return null;
  // Adding and removing the same lesson at once has no defined result.
  return add.some(id => remove.includes(id)) ? null : { add, remove };
}

// A real calendar day, so 2027-02-30 is refused.
function isDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function isSchedule(value) {
  return isRecord(value) && Object.keys(value).length === 2
    && Number.isInteger(value.stage) && value.stage >= 0 && value.stage <= maxStage && isDay(value.dueOn);
}

// Returns null unless every part is valid, so a request is applied completely or not at all.
export function readStudyChanges(value) {
  if (!isRecord(value) || !hasOnlyKeys(value, [...listNames, 'schedule', 'settings'])) return null;
  const [learned, review] = listNames.map(name => readListChanges(value[name]));
  const { schedule = {}, settings = {} } = value;
  if (!learned || !review || !isRecord(schedule) || !isRecord(settings)
    || Object.keys(schedule).length > maxListChanges
    || !Object.entries(schedule).every(([id, entry]) => isProgressLessonId(id) && isSchedule(entry))
    || !Object.entries(settings).every(([key, setting]) => Object.hasOwn(settingRules, key) && settingRules[key](setting))) return null;
  return { learned, review, schedule, settings };
}
