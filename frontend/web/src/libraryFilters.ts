import { lessonSkills, questionsForLesson, sampleLessons } from './data.ts';
import { isListeningLessonId, type LessonSummary } from './learningApi.ts';

export const libraryFilterKeys = ['q', 'level', 'skill', 'topic', 'status', 'practice'] as const;
type FilterKey = typeof libraryFilterKeys[number];
export type LibraryLesson = LessonSummary & { source: 'api' | 'sample' };
const levels = ['N5', 'N4', 'N3', 'N2', 'N1'];
const all = 'Tất cả';
const sampleTopics = [...new Set(sampleLessons.map(lesson => lesson.topic))];
const validValue = (value: string | null, options: string[], fallback: string) =>
  value !== null && options.includes(value) ? value : fallback;

// Skill order first, then k2 before k10, so new lessons follow the existing ones.
const byCourseOrder = (a: LibraryLesson, b: LibraryLesson) =>
  lessonSkills.indexOf(a.skill) - lessonSkills.indexOf(b.skill) || a.id.localeCompare(b.id, 'en', { numeric: true });

export function mergeLibraryLessons(learningLessons: LessonSummary[], listeningLessons: LessonSummary[] = []): LibraryLesson[] {
  const byId = new Map<string, LibraryLesson>();
  for (const { id, title, skill, level, topic, japanese, reading, meaning } of sampleLessons) {
    byId.set(id, { id, title, skill, level, topic, japanese, reading, meaning,
      source: 'sample', questionCount: questionsForLesson(id).length });
  }
  for (const lesson of learningLessons) {
    if (!isListeningLessonId(lesson.id)) byId.set(lesson.id, { ...lesson, source: 'api' });
  }
  for (const lesson of listeningLessons) {
    if (isListeningLessonId(lesson.id)) byId.set(lesson.id, { ...lesson, source: 'api' });
  }
  return [...byId.values()].sort(byCourseOrder);
}

export function readLibraryFilters(params: URLSearchParams, targetLevel: string, topics = sampleTopics) {
  return {
    query: params.get('q') ?? '',
    level: validValue(params.get('level'), [all, ...levels], validValue(targetLevel, levels, 'N5')),
    skill: validValue(params.get('skill'), [all, ...lessonSkills], all),
    topic: validValue(params.get('topic'), [all, ...topics], all),
    status: validValue(params.get('status'), [all, 'Đã học', 'Chưa học'], all),
    practice: params.get('practice') === '1',
  };
}

export function updateLibraryFilters(params: URLSearchParams, changes: Partial<Record<FilterKey, string>>) {
  const next = new URLSearchParams(params);
  for (const key of libraryFilterKeys) {
    const value = changes[key];
    if (value === undefined) continue;
    if (value === '' || (key === 'practice' && value !== '1')) next.delete(key);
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
