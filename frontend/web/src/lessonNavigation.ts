const labels = { '/': 'Tổng quan', '/library': 'Thư viện', '/review': 'Ôn tập' } as const;
export type LessonReturnTo = {
  pathname: keyof typeof labels;
  search: string;
  label: typeof labels[keyof typeof labels];
};
export type LessonNavigationState = { lessonReturnTo: LessonReturnTo };
const defaultReturnTo = (): LessonReturnTo => ({ pathname: '/library', search: '', label: 'Thư viện' });
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function destination(value: unknown): LessonReturnTo | null {
  if (!isRecord(value) || typeof value.pathname !== 'string' || !Object.hasOwn(labels, value.pathname)) return null;
  const search = value.search === undefined ? '' : value.search;
  if (typeof search !== 'string' || (search !== '' && !search.startsWith('?')) || /[#\u0000-\u001f\u007f]/.test(search)) return null;
  const pathname = value.pathname as LessonReturnTo['pathname'];
  return { pathname, search, label: labels[pathname] };
}

export function getLessonReturnTo(state?: unknown): LessonReturnTo {
  if (!isRecord(state)) return defaultReturnTo();
  if (state.lessonReturnTo !== undefined) return destination(state.lessonReturnTo) ?? defaultReturnTo();
  // Preserve browser history entries created by the earlier Library filter flow.
  const legacy = destination(state.libraryReturnTo);
  return legacy?.pathname === '/library' ? legacy : defaultReturnTo();
}

export function createLessonNavigationState(origin?: unknown): LessonNavigationState {
  return { lessonReturnTo: destination(origin) ?? defaultReturnTo() };
}
