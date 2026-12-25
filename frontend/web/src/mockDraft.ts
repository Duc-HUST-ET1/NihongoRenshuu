import type { Question } from './data';
import { gradeQuiz, type ExamScope, type QuizAttempt, type QuizResult } from './quiz.ts';

export const MOCK_DRAFT_KEY = 'kotoba-mock-draft-v1';

type MockCompletion = {
  reason: NonNullable<QuizResult['completionReason']>;
  submittedAt: string;
};

export type MockDraft = {
  version: 1;
  attempt: QuizAttempt;
  retryId: string | null;
  answers: (number | null)[];
  flagged: number[];
  index: number;
  deadline: number;
  accountId?: string;
  completion?: MockCompletion;
};

export type MockDraftRead =
  | { status: 'empty' }
  | { status: 'invalid' }
  | { status: 'ready'; draft: MockDraft };

type MockAttempt = QuizAttempt & { type: 'mock'; exam: ExamScope };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function indexIn(value: unknown, length: number): value is number {
  return integer(value) && value >= 0 && value < length;
}

function question(value: unknown): value is Question {
  if (!record(value) || !text(value.id) || value.level !== 'N5'
    || !text(value.prompt) || !text(value.explanation)
    || !text(value.skill) || !text(value.topic)
    || (value.lessonId !== undefined && !text(value.lessonId))
    || !Array.isArray(value.options) || value.options.length < 2
    || !value.options.every(text)
    || new Set(value.options).size !== value.options.length) return false;
  return indexIn(value.answer, value.options.length);
}

// Validate the saved snapshot rather than comparing it with today's question bank.
// A valid attempt keeps its own content, order and section membership after reload.
function mockAttempt(value: unknown): value is MockAttempt {
  if (!record(value) || !text(value.id) || value.type !== 'mock' || value.level !== 'N5'
    || !text(value.startedAt) || !Number.isFinite(Date.parse(value.startedAt))
    || !Array.isArray(value.questions) || !value.questions.length
    || !value.questions.every(question)
    || new Set(value.questions.map(item => item.id)).size !== value.questions.length
    || !record(value.exam)) return false;

  const exam = value.exam;
  if (!text(exam.id) || !text(exam.title)
    || (exam.scope !== 'all' && exam.scope !== 'section')
    || !integer(exam.durationSeconds) || exam.durationSeconds <= 0
    || !Array.isArray(exam.sections) || !exam.sections.length
    || (exam.scope === 'section' && exam.sections.length !== 1)) return false;

  const sectionIds = new Set<string>();
  const questionIds = new Set<string>();
  const snapshotIds = new Set(value.questions.map(item => item.id));
  for (const section of exam.sections) {
    if (!record(section) || !text(section.id) || sectionIds.has(section.id)
      || !text(section.title) || !text(section.description)
      || !integer(section.durationSeconds) || section.durationSeconds <= 0
      || !Array.isArray(section.questionIds) || !section.questionIds.length) return false;
    sectionIds.add(section.id);
    for (const id of section.questionIds) {
      if (!text(id) || questionIds.has(id) || !snapshotIds.has(id)) return false;
      questionIds.add(id);
    }
  }
  return questionIds.size === snapshotIds.size;
}

function validDraft(value: unknown): value is MockDraft {
  if (!record(value) || value.version !== 1 || !mockAttempt(value.attempt)
    || (value.retryId !== null && !text(value.retryId))
    || (value.accountId !== undefined && !text(value.accountId))
    || !integer(value.deadline) || value.deadline <= 0
    || value.deadline < Date.parse(value.attempt.startedAt)
    || !Array.isArray(value.answers)
    || value.answers.length !== value.attempt.questions.length
    || !Array.isArray(value.flagged)
    || !indexIn(value.index, value.attempt.questions.length)) return false;

  const { completion } = value;
  if (completion !== undefined && (!record(completion)
    || (completion.reason !== 'manual' && completion.reason !== 'timeout')
    || !text(completion.submittedAt) || !Number.isFinite(Date.parse(completion.submittedAt))
    || Date.parse(completion.submittedAt) < Date.parse(value.attempt.startedAt))) return false;

  const { questions } = value.attempt;
  return value.answers.every((answer, index) => answer === null || indexIn(answer, questions[index].options.length))
    && value.flagged.every(flag => indexIn(flag, questions.length))
    && new Set(value.flagged).size === value.flagged.length;
}

export function createMockDraft(attempt: QuizAttempt, retryId: string | null = null, now = Date.now(), accountId?: string): MockDraft {
  if (!mockAttempt(attempt)) throw new Error('Invalid mock attempt');
  const draft: MockDraft = {
    version: 1,
    attempt: structuredClone(attempt),
    retryId,
    answers: attempt.questions.map(() => null),
    flagged: [],
    index: 0,
    deadline: now + attempt.exam.durationSeconds * 1000,
    ...(accountId !== undefined ? { accountId } : {}),
  };
  if (!validDraft(draft)) throw new Error('Invalid mock draft');
  return draft;
}

export function finalizeMockDraft(draft: MockDraft, now = Date.now()): MockDraft {
  if (draft.completion) return draft;
  return {
    ...draft,
    completion: {
      reason: now >= draft.deadline ? 'timeout' : 'manual',
      submittedAt: new Date(Math.max(now, Date.parse(draft.attempt.startedAt))).toISOString(),
    },
  };
}

export function gradeFinalizedMockDraft(draft: MockDraft): QuizResult {
  if (!draft.completion) throw new Error('The mock draft is not finalized');
  return {
    ...gradeQuiz(draft.attempt, draft.answers),
    completionReason: draft.completion.reason,
    submittedAt: draft.completion.submittedAt,
  };
}

export function parseMockDraft(raw: string | null): MockDraftRead {
  if (raw === null) return { status: 'empty' };
  try {
    const value: unknown = JSON.parse(raw);
    return validDraft(value) ? { status: 'ready', draft: value } : { status: 'invalid' };
  } catch {
    return { status: 'invalid' };
  }
}

export function readMockDraft(storage: Pick<Storage, 'getItem'>): MockDraftRead {
  try {
    return parseMockDraft(storage.getItem(MOCK_DRAFT_KEY));
  } catch {
    return { status: 'invalid' };
  }
}

export function writeMockDraft(storage: Pick<Storage, 'setItem'>, draft: MockDraft) {
  storage.setItem(MOCK_DRAFT_KEY, JSON.stringify(draft));
}

export function clearMockDraft(storage: Pick<Storage, 'getItem' | 'removeItem'>, attemptId?: string) {
  if (attemptId === undefined) {
    storage.removeItem(MOCK_DRAFT_KEY);
    return;
  }
  const saved = readMockDraft(storage);
  if (saved.status === 'ready' && saved.draft.attempt.id === attemptId) storage.removeItem(MOCK_DRAFT_KEY);
}

export function remainingMockSeconds(deadline: number, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
