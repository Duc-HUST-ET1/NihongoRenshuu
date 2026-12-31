import { isCourseLessonId, LearningApiError, parseN5MixedQuestions } from './learningApi.ts';
import { isListeningMaterial } from './listening.ts';
import { hasN5MockSnapshot } from './mock.ts';
import { parseMixedSkillId, quizReview, type QuizResult } from './quiz.ts';
import { readStudy, studyRequest, type PendingStudy } from './study.ts';

const attemptsPath = '/api/progress/attempts';
const studyPath = '/api/progress/study';
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const accountAttemptPath = (id: string) => `/progress/attempts/${encodeURIComponent(id)}`;

type ProgressAttemptType = 'lesson' | 'mixed' | 'mock';

export type ProgressFilters = { type?: 'lesson'; lessonId?: string }
  | { type: 'mixed' | 'mock'; lessonId?: never };

export function isProgressAttemptType(value: string): value is ProgressAttemptType {
  return value === 'lesson' || value === 'mixed' || value === 'mock';
}

export function readProgressFilters(params: URLSearchParams): ProgressFilters {
  const types = params.getAll('type');
  const lessonIds = params.getAll('lessonId');
  const [type] = types;
  const [lessonId] = lessonIds;
  const validType = types.length === 1 && isProgressAttemptType(type) ? type : undefined;
  if (lessonIds.length === 1 && isCourseLessonId(lessonId) && (types.length === 0 || validType === 'lesson')) {
    return { type: 'lesson', lessonId };
  }
  return validType ? { type: validType } : {};
}

export function progressFilterSearch(filters: ProgressFilters, base?: URLSearchParams) {
  const params = new URLSearchParams(base);
  params.delete('type');
  params.delete('lessonId');
  if (filters.type) params.set('type', filters.type);
  if (filters.lessonId) params.set('lessonId', filters.lessonId);
  return params.size ? `?${params}` : '';
}

export type QuizSubmission = { account: boolean; save: (signal: AbortSignal) => string | Promise<string> };
export type PrepareQuizSubmission = (result: QuizResult, options?: { deviceOnly: boolean } | { accountId: string }) => QuizSubmission;

// The account cannot be known right now, so the attempt was not saved anywhere yet.
export class QuizSessionUnavailable extends Error {}

export function isAccountQuizAttempt(attempt: { type?: unknown; level?: unknown; lessonId?: unknown }) {
  if (attempt.level !== 'N5') return false;
  if (attempt.type === 'mixed' || attempt.type === 'mock') return attempt.lessonId === undefined;
  return attempt.type === 'lesson' && typeof attempt.lessonId === 'string' && isCourseLessonId(attempt.lessonId);
}

export class ProgressSessionError extends LearningApiError {
  constructor(message: string) {
    super('http', message);
  }
}

function invalidResponse(): never {
  throw new LearningApiError('contract', 'Dữ liệu kết quả từ máy chủ không hợp lệ. Vui lòng thử lại.');
}

function readAttempt(value: unknown, expectedId?: string): QuizResult {
  if (!record(value) || typeof value.id !== 'string' || !value.id
    || (expectedId !== undefined && value.id !== expectedId)
    || !isAccountQuizAttempt(value)
    || typeof value.submittedAt !== 'string') {
    return invalidResponse();
  }
  const review = quizReview(value as QuizResult, []);
  if (!review) return invalidResponse();
  if (value.type === 'mock' && !hasN5MockSnapshot(value as QuizResult)) return invalidResponse();
  if (value.type === 'mixed') {
    if (value.missedRetryOf === undefined && value.retrySkill === undefined) {
      parseN5MixedQuestions(review.map(({ question }) => question));
    } else if (!parseMixedSkillId(value.retrySkill) || typeof value.missedRetryOf !== 'string'
      || !value.missedRetryOf.trim() || value.missedRetryOf === value.id || review.length < 1 || review.length > 2) {
      return invalidResponse();
    }
  }
  const skill = value.type === 'lesson' ? review[0]?.question.skill : undefined;
  if (skill === 'Đọc hiểu' && (typeof value.passage !== 'string' || !value.passage.trim())) return invalidResponse();
  if (skill === 'Nghe hiểu' && !isListeningMaterial(value.listening)) return invalidResponse();
  return value as QuizResult;
}

async function requestProgress(path: string, accountId: string, signal: AbortSignal,
  send?: { method: 'POST' | 'PATCH'; body: unknown }) {
  const timeout = AbortSignal.timeout(15000);
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Progress-Account': accountId };
  if (send) headers['Content-Type'] = 'application/json';
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(path, {
      method: send?.method ?? 'GET', headers, credentials: 'same-origin', cache: 'no-store',
      signal: AbortSignal.any([signal, timeout]), body: send ? JSON.stringify(send.body) : undefined,
    });
    body = await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) return undefined;
      throw error;
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new LearningApiError('network', timeout.aborted ? 'Dịch vụ tiến độ phản hồi quá lâu. Vui lòng thử lại.'
      : 'Không thể kết nối với dịch vụ tiến độ. Vui lòng thử lại.');
  }
  if (!response.ok) {
    const detail = record(body) ? body.error : undefined;
    const message = record(detail) && typeof detail.message === 'string' && detail.message.trim()
      ? detail.message : `Dịch vụ tiến độ trả lỗi HTTP ${response.status}. Vui lòng thử lại.`;
    if (response.status === 401 || (response.status === 409 && record(detail) && detail.code === 'SESSION_CHANGED')) {
      throw new ProgressSessionError(message);
    }
    throw new LearningApiError(response.status === 404 ? 'not-found' : 'http', message);
  }
  if (!record(body)) return invalidResponse();
  return body;
}

export async function loadProgressAttempts(accountId: string, signal: AbortSignal, filters: ProgressFilters = {}): Promise<QuizResult[]> {
  const { attempts } = await requestProgress(`${attemptsPath}${progressFilterSearch(filters)}`, accountId, signal);
  if (!Array.isArray(attempts)) return invalidResponse();
  return attempts.map(attempt => readAttempt(attempt));
}

export async function loadProgressAttempt(id: string, accountId: string, signal: AbortSignal) {
  const { attempt } = await requestProgress(`${attemptsPath}/${encodeURIComponent(id)}`, accountId, signal);
  return readAttempt(attempt, id);
}

export async function saveProgressAttempt(result: QuizResult, accountId: string, signal: AbortSignal) {
  const { attempt } = await requestProgress(attemptsPath, accountId, signal, { method: 'POST', body: result });
  return readAttempt(attempt, result.id);
}

function readStudyResponse({ study }: Record<string, unknown>) {
  return readStudy(study) ?? invalidResponse();
}

export async function loadStudy(accountId: string, signal: AbortSignal) {
  return readStudyResponse(await requestProgress(studyPath, accountId, signal));
}

export async function saveStudy(accountId: string, changes: PendingStudy, signal: AbortSignal) {
  return readStudyResponse(await requestProgress(studyPath, accountId, signal, { method: 'PATCH', body: studyRequest(changes) }));
}
