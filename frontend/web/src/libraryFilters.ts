import { lessons, lessonSkills, questionsForLesson } from './data.ts';
import { isApiLessonId, isListeningLessonId, type LessonSummary } from './learningApi.ts';

export const libraryFilterKeys = ['q', 'level', 'skill', 'topic', 'status', 'practice'] as const;
type FilterKey = typeof libraryFilterKeys[number];
type LibraryLesson = LessonSummary & { source: 'api' | 'sample' };
const levels = ['N5', 'N4', 'N3', 'N2', 'N1'];
const all = 'Tất cả';
const sampleTopics = [...new Set(lessons.map(lesson => lesson.topic))];
const validValue = (value: string | null, options: string[], fallback: string) =>
  value !== null && options.includes(value) ? value : fallback;

export function mergeLibraryLessons(learningLessons: LessonSummary[], listeningLessons: LessonSummary[] = []): LibraryLesson[] {
  const byId = new Map<string, LibraryLesson | null>();
  for (const lesson of lessons) {
    byId.set(lesson.id, isApiLessonId(lesson.id) ? null
      : { ...lesson, source: 'sample', questionCount: questionsForLesson(lesson.id).length });
  }
  for (const lesson of learningLessons) {
    if (!isListeningLessonId(lesson.id)) byId.set(lesson.id, { ...lesson, source: 'api' });
  }
  for (const lesson of listeningLessons) {
    if (isListeningLessonId(lesson.id)) byId.set(lesson.id, { ...lesson, source: 'api' });
  }
  return [...byId.values()].filter(lesson => lesson !== null);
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
