import type { Lesson, Question } from './data.ts';
import type { ReviewSchedules } from './schedule.ts';

export type ReviewSort = 'Mới lưu' | 'Đến hạn trước' | 'A → Z' | 'Cấp độ';

export function removeFromReview(review: string[], ids: string[]): string[] {
  const removed = new Set(ids);
  return review.filter(id => !removed.has(id));
}

// The saved list keeps the order in which items were added, so the newest is last.
export function sortReviewItems<T extends Pick<Lesson, 'id' | 'title' | 'level'>>(
  items: T[], review: string[], sort: ReviewSort, schedules: ReviewSchedules = {},
): T[] {
  // A lesson that was never rated has waited longest.
  const dueOn = (id: string) => schedules[id]?.dueOn ?? '';
  return [...items].sort((a, b) =>
    sort === 'A → Z' ? a.title.localeCompare(b.title, 'vi')
      : sort === 'Cấp độ' ? a.level.localeCompare(b.level)
        : sort === 'Đến hạn trước' ? dueOn(a.id).localeCompare(dueOn(b.id))
        : review.indexOf(b.id) - review.indexOf(a.id));
}

export const DUE_SESSION_PATH = '/review/session?due=1';

export function reviewSessionPath(ids: string[]): string {
  return `/review/session?${new URLSearchParams({ ids: ids.join(',') })}`;
}

// Without `ids` a session covers the whole saved list; with it, only the chosen items.
export function reviewSessionPool(review: string[], ids: string | null): string[] {
  if (ids === null) return review;
  const chosen = new Set(ids.split(','));
  return review.filter(id => chosen.has(id));
}

export type ReviewSource = { lesson: Lesson; questions: Question[] };
export type ReviewCard = { lessonId: string; last: boolean; question: Question; passage?: string; listening?: Lesson['listening'] };

// Each question stays with its own lesson, including the passage or audio it asks about.
export function reviewCards(sources: ReviewSource[]): { cards: ReviewCard[]; withoutQuestions: string[] } {
  return {
    cards: sources.flatMap(({ lesson, questions }) => questions.map((question, index) => ({
      lessonId: lesson.id, last: index === questions.length - 1, question, passage: lesson.passage, listening: lesson.listening,
    }))),
    withoutQuestions: sources.filter(source => !source.questions.length).map(source => source.lesson.title),
  };
}
