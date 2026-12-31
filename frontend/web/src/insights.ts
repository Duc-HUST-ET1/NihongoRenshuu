import type { Submission } from './activity';
import { lessonSkills, type Question } from './data.ts';
import { quizReview, type QuizResult } from './quiz.ts';
import { addDays, dayKey, isDue, type ReviewSchedules } from './schedule.ts';

// What the learner has done, taken from saved results. Days are local calendar days (YYYY-MM-DD).

// The same quiz can be saved on the device, on the account and in the activity list.
export function quizDays(...lists: Submission[][]): Map<string, number> {
  const submitted = new Map(lists.flat().map(item => [item.id, new Date(item.submittedAt)]));
  const days = new Map<string, number>();
  for (const date of submitted.values()) {
    if (Number.isNaN(date.getTime())) continue;
    const day = dayKey(date);
    days.set(day, (days.get(day) ?? 0) + 1);
  }
  return days;
}

export const lastDays = (days: Map<string, number>, today: string, length: number) =>
  Array.from({ length }, (_, index) => {
    const day = addDays(today, index - length + 1);
    return { day, count: days.get(day) ?? 0 };
  });

// Days in a row with a quiz. Today only counts once it has one, but does not end the streak before that.
export function streak(days: Map<string, number>, today: string): number {
  let day = days.has(today) ? today : addDays(today, -1);
  let length = 0;
  while (days.has(day)) { length += 1; day = addDays(day, -1); }
  return length;
}

// How many saved lessons come back on each day. What is overdue is waiting today.
export function reviewDays(review: string[], schedules: ReviewSchedules, today: string): Map<string, number> {
  const days = new Map<string, number>();
  for (const id of review) {
    const day = isDue(schedules[id], today) ? today : schedules[id].dueOn;
    days.set(day, (days.get(day) ?? 0) + 1);
  }
  return new Map([...days].sort(([a], [b]) => a.localeCompare(b)));
}

// Skipped questions count as not correct, as in the quiz score. Results without their questions are left out.
export function skillAccuracy(results: QuizResult[], bank: Question[]) {
  const answered = new Map(results.map(result => [result.id, result]));
  const reviews = [...answered.values()].flatMap(result => quizReview(result, bank) ?? []);
  return lessonSkills.map(skill => {
    const items = reviews.filter(item => item.question.skill === skill);
    return { skill, total: items.length, correct: items.filter(item => item.status === 'correct').length };
  }).filter(({ total }) => total > 0);
}
