// Which quizzes were submitted on this device, and when. Account results live on the
// server only, so the daily goal cannot be counted from the local history alone.
export const ACTIVITY_KEY = 'kotoba-activity-v1';
export const DAILY_QUIZ_OPTIONS = [1, 2, 3, 5];

export type Submission = { id: string; submittedAt: string };

const isSubmission = (value: unknown): value is Submission =>
  typeof value === 'object' && value !== null
  && typeof (value as Submission).id === 'string' && typeof (value as Submission).submittedAt === 'string';

export function readActivity(storage: Pick<Storage, 'getItem'>): Submission[] {
  try {
    const stored: unknown = JSON.parse(storage.getItem(ACTIVITY_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter(isSubmission) : [];
  } catch {
    return [];
  }
}

export function recordSubmission(storage: Pick<Storage, 'getItem' | 'setItem'>, { id, submittedAt }: Submission): void {
  const activity = readActivity(storage);
  if (activity.some(item => item.id === id)) return;
  try {
    storage.setItem(ACTIVITY_KEY, JSON.stringify([...activity, { id, submittedAt }].slice(-200)));
  } catch {
    // The result itself is already saved; a full storage must not fail the submission.
  }
}

// Counts each quiz once, on the learner's local calendar day.
export function countQuizzesOn(day: Date, ...lists: Submission[][]): number {
  const wanted = day.toDateString();
  return new Set(lists.flat()
    .filter(item => new Date(item.submittedAt).toDateString() === wanted)
    .map(item => item.id)).size;
}
