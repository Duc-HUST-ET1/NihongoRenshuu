// Spaced review: each time a lesson is remembered it comes back later, and forgetting it starts
// over. Days are the learner's own calendar days, written as YYYY-MM-DD so they compare as text.
export const REVIEW_INTERVALS = [1, 3, 7, 14, 30];
export const MAX_STAGE = REVIEW_INTERVALS.length;

// `stage` counts how often the lesson was remembered in a row. A lesson without a schedule is due.
export type ReviewSchedule = { stage: number; dueOn: string };
export type ReviewSchedules = Record<string, ReviewSchedule>;

export function dayKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const parseDay = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
};

export function addDays(day: string, count: number): string {
  const date = parseDay(day);
  date.setDate(date.getDate() + count);
  return dayKey(date);
}

// Rounded, as a day around a clock change is not 24 hours long.
export const daysUntil = (day: string, today: string): number =>
  Math.round((parseDay(day).getTime() - parseDay(today).getTime()) / 86_400_000);

export function isReviewSchedule(value: unknown): value is ReviewSchedule {
  if (typeof value !== 'object' || value === null) return false;
  const { stage, dueOn } = value as Partial<ReviewSchedule>;
  return Number.isInteger(stage) && stage! >= 0 && stage! <= MAX_STAGE
    && typeof dueOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dueOn) && dayKey(parseDay(dueOn)) === dueOn;
}

export const isDue = (schedule: ReviewSchedule | undefined, today: string): boolean => !schedule || schedule.dueOn <= today;

export const dueLessons = (review: string[], schedules: ReviewSchedules, today: string): string[] =>
  review.filter(id => isDue(schedules[id], today));

export function rateReview(schedule: ReviewSchedule | undefined, remembered: boolean, today: string): ReviewSchedule {
  if (!remembered) return { stage: 0, dueOn: today };
  // Extra practice before the day keeps the plan: repeating a lesson five times today is not
  // the same as still knowing it in a month.
  if (schedule && !isDue(schedule, today)) return schedule;
  const stage = Math.min((schedule?.stage ?? 0) + 1, MAX_STAGE);
  return { stage, dueOn: addDays(today, REVIEW_INTERVALS[stage - 1]) };
}

export function describeDue(schedule: ReviewSchedule | undefined, today: string): string {
  if (isDue(schedule, today)) return 'Ôn hôm nay';
  const days = daysUntil(schedule!.dueOn, today);
  return days === 1 ? 'Ngày mai' : `Sau ${days} ngày`;
}

// The soonest day on which something not due yet comes back, and how many lessons that day brings.
export function nextReviewDay(review: string[], schedules: ReviewSchedules, today: string): { day: string; count: number } | null {
  const days = review.filter(id => !isDue(schedules[id], today)).map(id => schedules[id].dueOn).sort();
  return days.length ? { day: days[0], count: days.filter(day => day === days[0]).length } : null;
}

// One review session. A forgotten lesson goes to the back of the queue and returns until it is
// remembered, so a session always ends.
export type ReviewSession = { queue: string[]; total: number; forgotten: string[]; done: string[] };

export const startSession = (ids: string[]): ReviewSession => ({ queue: ids, total: ids.length, forgotten: [], done: [] });

export function answerSession({ queue: [current, ...rest], total, forgotten, done }: ReviewSession, remembered: boolean): ReviewSession {
  return remembered
    ? { queue: rest, total, forgotten, done: [...done, current] }
    : { queue: [...rest, current], total, done, forgotten: forgotten.includes(current) ? forgotten : [...forgotten, current] };
}
