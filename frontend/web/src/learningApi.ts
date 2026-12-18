import type { Lesson, Question } from './data';

export type LearningErrorKind = 'not-found' | 'network' | 'http' | 'contract';
type LessonCardFields = Pick<Lesson, 'id' | 'title' | 'level' | 'skill' | 'topic' | 'japanese' | 'reading' | 'meaning'>;
export type LessonSummary = LessonCardFields & { questionCount: number };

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

const lessonContracts = {
  k1: {
    skill: 'Kanji', japanese: '日', exampleCount: 2,
    questionIds: ['k1-meaning', 'k1-reading', 'k1-sunday', 'k1-example'],
  },
  k2: {
    skill: 'Kanji', topic: 'Đời sống', japanese: '食', exampleCount: 1,
    questionIds: ['k2-meaning', 'k2-reading', 'k2-breakfast', 'k2-complete'],
    optionCount: 4,
    answers: [0, 1, 2, 3],
  },
  v1: {
    skill: 'Từ vựng', topic: 'Đồ ăn', japanese: '水', exampleCount: 1,
    questionIds: ['v1-reading', 'v1-meaning', 'v1-request', 'v1-complete'],
    answers: [0, 1, 2, 3],
  },
  g1: {
    skill: 'Ngữ pháp', topic: 'Yêu cầu', japanese: 'ここに名前を書いてください。', exampleCount: 1,
    questionIds: ['g1-meaning', 'g1-form', 'g1-write', 'g1-request'],
    optionCount: 4,
    answers: [0, 1, 2, 3],
  },
} as const;

export type ApiLessonId = keyof typeof lessonContracts;

export function isApiLessonId(id: string | undefined): id is ApiLessonId {
  return id !== undefined && Object.hasOwn(lessonContracts, id);
}

const isLessonLevel = (level: unknown) => level === 'N5' || level === 'N4';
const isLessonSkill = (skill: unknown) => typeof skill === 'string' && ['Kanji', 'Từ vựng', 'Ngữ pháp', 'Nghe hiểu'].includes(skill);
const hasCardFields = (value: unknown): value is Record<string, unknown> & LessonCardFields =>
  record(value) && isLessonLevel(value.level) && isLessonSkill(value.skill)
  && ['id', 'title', 'topic', 'japanese', 'reading', 'meaning'].every(field => text(value[field]));

export function parseLessonList(value: unknown): LessonSummary[] {
  if (!Array.isArray(value)) return invalid('danh sách bài học phải là một mảng.');
  const ids = new Set<string>();
  for (const lesson of value) {
    if (!hasCardFields(lesson) || lesson.level !== 'N5' || ids.has(lesson.id)
      || typeof lesson.questionCount !== 'number' || !Number.isSafeInteger(lesson.questionCount) || lesson.questionCount < 0) {
      return invalid('danh sách N5 có bài trùng ID, thiếu nội dung hoặc sai số câu luyện.');
    }
    ids.add(lesson.id);
  }
  return value as LessonSummary[];
}

export function parseLesson(value: unknown, lessonId: string): Lesson {
  const contract = isApiLessonId(lessonId) ? lessonContracts[lessonId] : undefined;
  if (!hasCardFields(value) || value.id !== lessonId || !text(value.detail)
    || (contract && (value.level !== 'N5' || value.skill !== contract.skill
      || value.japanese !== contract.japanese || ('topic' in contract && value.topic !== contract.topic)))
    || !Array.isArray(value.examples) || (contract && value.examples.length !== contract.exampleCount)
    || !value.examples.every(example => record(example) && ['jp', 'reading', 'vi'].every(field => text(example[field])))) {
    return invalid(`bài ${lessonId} thiếu nội dung, metadata hoặc ví dụ hợp lệ.`);
  }
  return value as Lesson;
}

export function parseQuestions(value: unknown, lessonId: string): Question[] {
  const contract = isApiLessonId(lessonId) ? lessonContracts[lessonId] : undefined;
  if (!Array.isArray(value) || (contract && value.length !== contract.questionIds.length)) {
    return invalid(contract ? `bài ${lessonId} phải có đúng bốn câu luyện.` : 'câu hỏi phải là một mảng.');
  }
  const ids = new Set<string>();
  for (const [index, question] of value.entries()) {
    if (!record(question) || !text(question.id) || ids.has(question.id) || question.lessonId !== lessonId
      || !isLessonLevel(question.level) || !isLessonSkill(question.skill)
      || (contract && (question.id !== contract.questionIds[index] || question.level !== 'N5' || question.skill !== contract.skill
        || ('topic' in contract && question.topic !== contract.topic)))
      || !['prompt', 'explanation', 'topic'].every(field => text(question[field]))
      || !Array.isArray(question.options) || question.options.length < 2 || !question.options.every(text)
      || (contract && 'optionCount' in contract && question.options.length !== contract.optionCount)
      || new Set(question.options).size !== question.options.length
      || typeof question.answer !== 'number' || !Number.isInteger(question.answer)
      || question.answer < 0 || question.answer >= question.options.length
      || (contract && 'answers' in contract && question.answer !== contract.answers[index])) {
      return invalid(`câu ${index + 1} có ID, thứ tự, nội dung hoặc đáp án không hợp lệ.`);
    }
    ids.add(question.id);
  }
  return value as Question[];
}

// There was no API client/base URL in the prototype. Use the published /api
// prefix on this origin; Vite proxies it locally, deployment needs the same route.
const apiBase = (import.meta.env?.VITE_LEARNING_API_BASE_URL || '/api').replace(/\/+$/, '');

async function requestLearningJson<T>(
  path: string,
  parse: (value: unknown) => T,
  signal?: AbortSignal,
  base = apiBase,
  lessonId?: string,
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
    if (lessonId !== undefined && response.status === 404 && record(body) && record(body.error)
      && body.error.code === 'LESSON_NOT_FOUND' && body.error.lessonId === lessonId && text(body.error.message)) {
      throw new LearningApiError('not-found', `Không tìm thấy bài ${lessonId} trên máy chủ.`);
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

export function requestLearning<T>(
  lessonId: string,
  resource: 'lesson' | 'questions',
  parse: (value: unknown) => T,
  signal?: AbortSignal,
  base = apiBase,
): Promise<T> {
  const path = `/lessons/${encodeURIComponent(lessonId)}${resource === 'questions' ? '/questions' : ''}`;
  return requestLearningJson(path, parse, signal, base, lessonId);
}

export const loadLessonList = (level: 'N5', signal: AbortSignal) =>
  requestLearningJson(`/lessons?${new URLSearchParams({ level })}`, parseLessonList, signal);
export const loadLesson = (lessonId: string, signal: AbortSignal) =>
  requestLearning(lessonId, 'lesson', value => parseLesson(value, lessonId), signal);
export const loadQuestions = (lessonId: string, signal: AbortSignal) =>
  requestLearning(lessonId, 'questions', value => parseQuestions(value, lessonId), signal);
