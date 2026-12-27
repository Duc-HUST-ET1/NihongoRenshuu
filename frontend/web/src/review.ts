import type { Lesson } from './data.ts';

export type ReviewSort = 'Mới lưu' | 'A → Z' | 'Cấp độ';

export function removeFromReview(review: string[], ids: string[]): string[] {
  const removed = new Set(ids);
  return review.filter(id => !removed.has(id));
}

// The saved list keeps the order in which items were added, so the newest is last.
export function sortReviewItems(items: Lesson[], review: string[], sort: ReviewSort): Lesson[] {
  return [...items].sort((a, b) =>
    sort === 'A → Z' ? a.title.localeCompare(b.title, 'vi')
      : sort === 'Cấp độ' ? a.level.localeCompare(b.level)
        : review.indexOf(b.id) - review.indexOf(a.id));
}

export function reviewSessionPath(ids: string[]): string {
  return `/review/session?${new URLSearchParams({ ids: ids.join(',') })}`;
}

// Without `ids` a session covers the whole saved list; with it, only the chosen items.
export function reviewSessionPool(review: string[], ids: string | null): string[] {
  if (ids === null) return review;
  const chosen = new Set(ids.split(','));
  return review.filter(id => chosen.has(id));
}
