import type { QuizResult } from './quiz';

export const QUIZ_PREFS_KEY = 'kotoba-prototype-v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Read again at submission time so a stale React render cannot replace newer
// preferences or results. Returning from this function acknowledges a saved ID.
export function persistQuizResult<T extends { quizResults: QuizResult[] }>(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  fallback: T,
  result: QuizResult,
): { prefs: T; result: QuizResult } {
  const raw = storage.getItem(QUIZ_PREFS_KEY);
  const stored: unknown = raw === null ? {} : JSON.parse(raw);
  if (!isRecord(stored)) throw new Error('Dữ liệu học tập đã lưu không hợp lệ.');
  if (Object.hasOwn(stored, 'quizResults') && !Array.isArray(stored.quizResults)) {
    throw new Error('Lịch sử luyện tập đã lưu không hợp lệ.');
  }
  const results: unknown[] = Object.hasOwn(stored, 'quizResults')
    ? stored.quizResults as unknown[] : fallback.quizResults;
  const prefs = { ...fallback, ...stored, quizResults: results } as T;
  const existing = results.find((item): item is QuizResult => isRecord(item) && item.id === result.id);
  if (existing) return { prefs, result: existing };

  const next = { ...prefs, quizResults: [...results, result] } as T;
  storage.setItem(QUIZ_PREFS_KEY, JSON.stringify(next));
  return { prefs: next, result };
}
