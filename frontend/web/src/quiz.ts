import type { Question } from './data';
import type { ListeningMaterial } from './listening';

export type QuizKind = 'lesson' | 'custom' | 'mock' | 'mixed';
export const n5MixedTitle = 'Luyện tổng hợp N5';
const mixedSkills = { kanji: 'Kanji', vocabulary: 'Từ vựng', grammar: 'Ngữ pháp' } as const;
type MixedSkillId = keyof typeof mixedSkills;

export function parseMixedSkillId(value: unknown): MixedSkillId | undefined {
  return typeof value === 'string' && Object.hasOwn(mixedSkills, value) ? value as MixedSkillId : undefined;
}

export function n5MixedQuizTitle(retrySkill?: MixedSkillId) {
  const skill = parseMixedSkillId(retrySkill);
  return skill ? `Luyện lại · ${mixedSkills[skill]}` : n5MixedTitle;
}

export type ExamSection = {
  id: string;
  title: string;
  description: string;
  durationSeconds: number;
  questionIds: string[];
};
export type ExamScope = {
  id: string;
  title: string;
  scope: 'all' | 'section';
  durationSeconds: number;
  sections: ExamSection[];
};
export type QuizAttempt = {
  id: string;
  type: QuizKind;
  lessonId?: string;
  lessonTitle?: string;
  passage?: string;
  listening?: ListeningMaterial;
  level: string;
  startedAt: string;
  questions: Question[];
  exam?: ExamScope;
  missedRetryOf?: string;
  retrySkill?: MixedSkillId;
};

export type QuizScope = Pick<QuizAttempt, 'type' | 'level' | 'lessonId' | 'lessonTitle' | 'passage' | 'listening' | 'exam' | 'missedRetryOf' | 'retrySkill'>;

export type QuizResult = Omit<QuizAttempt, 'questions'> & {
  submittedAt: string;
  questionIds: string[];
  answers: { questionId: string; selectedOption: number | null }[];
  correctCount: number;
  totalCount?: number;
  questions?: Question[];
  completionReason?: 'manual' | 'timeout';
};

type QuizHistoryEntry = { result: QuizResult; retries: QuizResult[] };

function submittedTime(result: QuizResult) {
  const time = Date.parse(result.submittedAt);
  return Number.isNaN(time) ? -Infinity : time;
}

export function groupQuizHistory(results: readonly QuizResult[]): QuizHistoryEntry[] {
  const entries = results.slice().reverse().map((result): QuizHistoryEntry => ({ result, retries: [] }));
  const originals = new Map(entries.filter(({ result }) => result.type === 'mixed' && result.level === 'N5'
    && result.missedRetryOf === undefined && result.retrySkill === undefined)
    .map(entry => [entry.result.id, entry]));

  const history: QuizHistoryEntry[] = [];
  for (const entry of entries) {
    const { id, type, level, missedRetryOf, retrySkill } = entry.result;
    const original = type === 'mixed' && level === 'N5' && parseMixedSkillId(retrySkill)
      && typeof missedRetryOf === 'string' && missedRetryOf.trim() && missedRetryOf !== id
      ? originals.get(missedRetryOf) : undefined;
    if (original) original.retries.push(entry.result);
    else history.push(entry);
  }
  // Stable sorting keeps reverse save order for ties and for missing dates.
  for (const { retries } of history) {
    retries.sort((a, b) => submittedTime(b) - submittedTime(a) || 0);
  }
  return history;
}

export function createQuizAttempt(
  selected: Question[],
  scope: QuizScope,
): QuizAttempt {
  return {
    ...scope,
    ...(scope.exam ? { exam: structuredClone(scope.exam) } : {}),
    ...(scope.listening ? { listening: structuredClone(scope.listening) } : {}),
    id: crypto.randomUUID(),
    startedAt: new Date().toISOString(),
    // Keep the content and order fixed even if preferences or filters change.
    questions: selected.map(question => ({ ...question, options: [...question.options] })),
  };
}

export function gradeQuiz(attempt: QuizAttempt, choices: (number | null)[]): QuizResult {
  const { questions, ...metadata } = attempt;
  const answers = questions.map((question, index) => {
    const choice = choices[index];
    return {
      questionId: question.id,
      selectedOption: typeof choice === 'number' && Number.isInteger(choice)
        && choice >= 0 && choice < question.options.length ? choice : null,
    };
  });
  return {
    ...metadata,
    ...(metadata.exam ? { exam: structuredClone(metadata.exam) } : {}),
    ...(metadata.listening ? { listening: structuredClone(metadata.listening) } : {}),
    questions: questions.map(question => ({ ...question, options: [...question.options] })),
    submittedAt: new Date().toISOString(),
    questionIds: questions.map(question => question.id),
    answers,
    correctCount: questions.reduce((score, question, index) =>
      score + Number(answers[index].selectedOption === question.answer), 0),
    totalCount: questions.length,
  };
}

export function answerState(choice: number | null, answer: number) {
  return choice === null ? 'skipped' : choice === answer ? 'correct' : 'incorrect';
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function quizPercentage(correct: unknown, total: unknown): number | null {
  return isCount(correct) && isCount(total) && total > 0 && correct <= total
    ? Math.round(correct / total * 100) : null;
}

export function quizScore(result: { correctCount: number; totalCount?: number }) {
  const percentage = quizPercentage(result.correctCount, result.totalCount);
  const label = !isCount(result.correctCount) ? 'Chưa có số câu đúng hợp lệ'
    : percentage === null ? `${result.correctCount} câu đúng`
    : `${result.correctCount}/${result.totalCount} câu đúng`;
  return { percentage, label };
}

export type QuizReviewItem = {
  question: Question;
  number: number;
  choice: number | null;
  status: ReturnType<typeof answerState>;
};

// Older structured results can be reviewed through their IDs. Missing answers or
// changed questions must not be presented as skipped or silently regraded.
export function quizReview(result: QuizResult, bank: Question[]): QuizReviewItem[] | null {
  if (quizPercentage(result.correctCount, result.totalCount) === null
    || !Array.isArray(result.questionIds) || !Array.isArray(result.answers)
    || result.questionIds.length !== result.totalCount
    || result.answers.length !== result.totalCount
    || new Set(result.questionIds).size !== result.totalCount) return null;

  const source = result.questions ?? (result.type === 'mixed' ? [] : bank);
  if (!Array.isArray(source) || (result.questions && source.length !== result.totalCount)) return null;
  const questionMap = new Map(source.map(question => [question?.id, question]));
  const answerMap = new Map(result.answers.map(answer => [answer?.questionId, answer]));
  if (answerMap.size !== result.totalCount) return null;
  const review: QuizReviewItem[] = [];
  for (const [index, id] of result.questionIds.entries()) {
    const question = questionMap.get(id);
    const answer = answerMap.get(id);
    if (!question || typeof question.prompt !== 'string' || typeof question.explanation !== 'string'
      || !Array.isArray(question.options) || question.options.length < 2
      || !question.options.every(option => typeof option === 'string')
      || !isCount(question.answer) || question.answer >= question.options.length || !answer) return null;
    const choice = answer.selectedOption;
    if (choice !== null && (!isCount(choice) || choice >= question.options.length)) return null;
    review.push({ question, number: index + 1, choice, status: answerState(choice, question.answer) });
  }
  return review.filter(item => item.status === 'correct').length === result.correctCount ? review : null;
}

export function mixedSkillScores(review: readonly QuizReviewItem[] | null) {
  if (!review || review.some(item => item.question.level !== 'N5')) return null;

  const scores = (Object.keys(mixedSkills) as MixedSkillId[]).map(skillId => {
    const skill = mixedSkills[skillId];
    const items = review.filter(item => item.question.skill === skill);
    const missed = items.filter(item => item.status !== 'correct');
    const skippedCount = missed.filter(item => item.status === 'skipped').length;
    return {
      skillId,
      skill,
      totalCount: items.length,
      correctCount: items.length - missed.length,
      wrongCount: missed.length - skippedCount,
      skippedCount,
      missedQuestions: missed.map(item => item.question),
    };
  });

  const covered = scores.reduce((total, score) => total + score.totalCount, 0);
  return covered === review.length && scores.every(score => score.totalCount > 0) ? scores : null;
}

export function missedQuizQuestions(result: QuizResult): Question[] | null {
  if (result.type !== 'lesson' || result.level !== 'N5' || !result.lessonId
    || !Array.isArray(result.questions)) return null;

  const review = quizReview(result, []);
  return review?.filter(item => item.status !== 'correct').map(item => item.question) ?? null;
}
