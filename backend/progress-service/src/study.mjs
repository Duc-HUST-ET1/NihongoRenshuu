import { isProgressLessonId } from './attempt.mjs';

const listNames = ['learned', 'review'];
const maxListChanges = 500;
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

// Returns null unless every part is valid, so a request is applied completely or not at all.
export function readStudyChanges(value) {
  if (!isRecord(value) || !hasOnlyKeys(value, [...listNames, 'settings'])) return null;
  const [learned, review] = listNames.map(name => readListChanges(value[name]));
  const { settings = {} } = value;
  if (!learned || !review || !isRecord(settings)
    || !Object.entries(settings).every(([key, setting]) => Object.hasOwn(settingRules, key) && settingRules[key](setting))) return null;
  return { learned, review, settings };
}
