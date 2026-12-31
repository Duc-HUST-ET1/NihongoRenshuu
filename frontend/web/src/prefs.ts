import type { QuizResult } from './quiz';
import { QUIZ_PREFS_KEY } from './quizStorage';
import type { StudyView } from './study';

export type Prefs = StudyView & { history: number[]; quizResults: QuizResult[] };

export const defaultPrefs: Prefs = {
  level: 'N5', dailyQuizzes: 2, furigana: false, name: 'Minh Anh', onboarded: false,
  review: [], schedule: {}, learned: [], history: [], quizResults: [],
};

export function readPrefs(): Prefs {
  try { return { ...defaultPrefs, ...JSON.parse(localStorage.getItem(QUIZ_PREFS_KEY) || '{}') }; }
  catch { return { ...defaultPrefs }; }
}
