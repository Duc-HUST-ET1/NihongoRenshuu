import type { Lesson, Question } from './data';

export type LearningErrorKind = 'not-found' | 'network' | 'http' | 'contract';

export class LearningApiError extends Error {
  readonly kind: LearningErrorKind;

  constructor(kind: LearningErrorKind, message: string) {
    super(message);
    this.name = 'LearningApiError';
    this.kind = kind;
  }
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const invalid = (detail: string): never => {
  throw new LearningApiError('contract', `Dữ liệu API thiếu hoặc không đúng contract: ${detail}`);
};

export function parseK1Lesson(value: unknown): Lesson {
  if (!record(value) || value.id !== 'k1' || value.level !== 'N5' || value.skill !== 'Kanji'
    || value.japanese !== '日'
    || !['title', 'topic', 'reading', 'meaning', 'detail'].every(field => text(value[field]))
    || !Array.isArray(value.examples) || value.examples.length !== 2
    || !value.examples.every(example => record(example) && ['jp', 'reading', 'vi'].every(field => text(example[field])))) {
    return invalid('bài k1 cần đủ nội dung N5 日 và hai ví dụ có cách đọc, bản dịch.');
  }
  return value as Lesson;
}

const k1QuestionIds = ['k1-meaning', 'k1-reading', 'k1-sunday', 'k1-example'];

export function parseK1Questions(value: unknown): Question[] {
  if (!Array.isArray(value) || value.length !== k1QuestionIds.length) {
    return invalid('bài k1 phải có đúng bốn câu luyện.');
  }
  for (const [index, question] of value.entries()) {
    if (!record(question) || question.id !== k1QuestionIds[index] || question.lessonId !== 'k1'
      || question.level !== 'N5' || question.skill !== 'Kanji'
      || !['prompt', 'explanation', 'topic'].every(field => text(question[field]))
      || !Array.isArray(question.options) || question.options.length < 2 || !question.options.every(text)
      || new Set(question.options).size !== question.options.length
      || typeof question.answer !== 'number' || !Number.isInteger(question.answer)
      || question.answer < 0 || question.answer >= question.options.length) {
      return invalid(`câu ${index + 1} có ID, thứ tự, nội dung hoặc đáp án không hợp lệ.`);
    }
  }
  return value as Question[];
}

// There was no API client/base URL in the prototype. Use the published /api
// prefix on this origin; Vite proxies it locally, deployment needs the same route.
const apiBase = (import.meta.env?.VITE_LEARNING_API_BASE_URL || '/api').replace(/\/+$/, '');

export async function requestLearning<T>(
  path: string,
  parse: (value: unknown) => T,
  signal?: AbortSignal,
  base = apiBase,
): Promise<T> {
  const timeout = AbortSignal.timeout(15000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const response = await fetch(`${base.replace(/\/+$/, '')}${path}`, {
      signal: requestSignal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const isJson = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json';
    let body: unknown;
    if (isJson) {
      try { body = await response.json(); }
      catch (error) {
        if (requestSignal.aborted) throw error;
        if (response.ok) {
          if (error instanceof SyntaxError) return invalid('phản hồi không phải JSON hợp lệ.');
          throw error;
        }
      }
    }
    if (response.status === 404 && record(body) && record(body.error)
      && body.error.code === 'LESSON_NOT_FOUND' && body.error.lessonId === 'k1' && text(body.error.message)) {
      throw new LearningApiError('not-found', 'Không tìm thấy bài k1 trên máy chủ.');
    }
    if (!response.ok) throw new LearningApiError('http', `API trả lỗi HTTP ${response.status}. Vui lòng thử lại.`);
    if (response.status !== 200 || !isJson) return invalid('cần phản hồi 200 với Content-Type application/json.');
    return parse(body);
  } catch (error) {
    if (signal?.aborted || error instanceof LearningApiError) throw error;
    throw new LearningApiError('network', timeout.aborted
      ? 'Yêu cầu quá lâu. Vui lòng kiểm tra kết nối rồi thử lại.'
      : 'Không thể kết nối hoặc đọc phản hồi từ API. Vui lòng kiểm tra kết nối rồi thử lại.');
  }
}

export const loadK1Lesson = (signal: AbortSignal) => requestLearning('/lessons/k1', parseK1Lesson, signal);
export const loadK1Questions = (signal: AbortSignal) => requestLearning('/lessons/k1/questions', parseK1Questions, signal);
