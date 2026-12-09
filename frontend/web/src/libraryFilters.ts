import { lessons } from './data.ts';

export const libraryFilterKeys = ['q', 'level', 'skill', 'topic', 'status'] as const;
type FilterKey = typeof libraryFilterKeys[number];
const levels = ['N5', 'N4', 'N3', 'N2', 'N1'];
const all = 'Tất cả';
const validValue = (value: string | null, options: string[], fallback: string) =>
  value !== null && options.includes(value) ? value : fallback;

export function readLibraryFilters(params: URLSearchParams, targetLevel: string) {
  return {
    query: params.get('q') ?? '',
    level: validValue(params.get('level'), [all, ...levels], validValue(targetLevel, levels, 'N5')),
    skill: validValue(params.get('skill'), [all, ...new Set(lessons.map(lesson => lesson.skill))], all),
    topic: validValue(params.get('topic'), [all, ...new Set(lessons.map(lesson => lesson.topic))], all),
    status: validValue(params.get('status'), [all, 'Đã học', 'Chưa học'], all),
  };
}

export function updateLibraryFilters(params: URLSearchParams, changes: Partial<Record<FilterKey, string>>) {
  const next = new URLSearchParams(params);
  for (const key of libraryFilterKeys) {
    const value = changes[key];
    if (value === undefined) continue;
    if (value === '') next.delete(key);
    else next.set(key, value);
  }
  return next;
}

export function resetLibraryFilters(params: URLSearchParams, allLevels = false) {
  const next = new URLSearchParams(params);
  for (const key of libraryFilterKeys) next.delete(key);
  // An absent level follows the learner's target; "all" must be explicit.
  if (allLevels) next.set('level', all);
  return next;
}
