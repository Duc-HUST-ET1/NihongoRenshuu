import { lessonSkills, type Lesson, type Question } from './data.ts';
import { isListeningMaterial } from './listening.ts';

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
  r1: {
    skill: 'Đọc hiểu', topic: 'Thông báo', japanese: '図書館のお知らせ', exampleCount: 0,
    questionIds: ['r1-closed-days', 'r1-opening-time', 'r1-closing-time'],
    optionCount: 4,
    answers: [0, 1, 2],
  },
  l1: {
    skill: 'Nghe hiểu', topic: 'Đời sống', japanese: 'コーヒーを一つお願いします。', exampleCount: 0,
    questionIds: ['l1-audio-order', 'l1-audio-place', 'l1-audio-price'],
    optionCount: 4,
    answers: [0, 1, 2],
  },
} as const;

export type ApiLessonId = keyof typeof lessonContracts;

export function isApiLessonId(id: string | undefined): id is ApiLessonId {
  return id !== undefined && Object.hasOwn(lessonContracts, id);
}

export function isListeningLessonId(id: string): id is 'l1' {
  return id === 'l1';
}

const isLessonLevel = (level: unknown) => level === 'N5' || level === 'N4';
const isLessonSkill = (skill: unknown) => lessonSkills.some(value => value === skill);
const hasCardFields = (value: unknown): value is Record<string, unknown> & LessonCardFields =>
  record(value) && isLessonLevel(value.level) && isLessonSkill(value.skill)
  && ['id', 'title', 'topic', 'japanese', 'reading', 'meaning'].every(field => text(value[field]));

function isLearningQuestion(value: unknown): value is Question & { lessonId: string } {
  return record(value) && text(value.id) && text(value.lessonId)
    && isLessonLevel(value.level) && isLessonSkill(value.skill)
    && ['prompt', 'explanation', 'topic'].every(field => text(value[field]))
    && Array.isArray(value.options) && value.options.length >= 2 && value.options.every(text)
    && new Set(value.options).size === value.options.length
    && typeof value.answer === 'number' && Number.isInteger(value.answer)
    && value.answer >= 0 && value.answer < value.options.length;
}

export const n5MixedPractice = 'n5-mixed';
const n5MixedSelection = [
  { id: 'k1-meaning', lessonId: 'k1', skill: 'Kanji' },
  { id: 'k2-reading', lessonId: 'k2', skill: 'Kanji' },
  { id: 'v1-request', lessonId: 'v1', skill: 'Từ vựng' },
  { id: 'v1-complete', lessonId: 'v1', skill: 'Từ vựng' },
  { id: 'g1-form', lessonId: 'g1', skill: 'Ngữ pháp' },
  { id: 'g1-write', lessonId: 'g1', skill: 'Ngữ pháp' },
] as const;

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
  if ((value.skill === 'Đọc hiểu' || value.passage !== undefined) && !text(value.passage)) {
    return invalid(`bài ${lessonId} thiếu đoạn đọc hợp lệ.`);
  }
  if ((isListeningLessonId(lessonId) || value.listening !== undefined) && !isListeningMaterial(value.listening)) {
    return invalid(`bài ${lessonId} thiếu đường dẫn audio hoặc lời thoại hợp lệ.`);
  }
  return value as Lesson;
}

export function parseQuestions(value: unknown, lessonId: string): Question[] {
  const contract = isApiLessonId(lessonId) ? lessonContracts[lessonId] : undefined;
  if (!Array.isArray(value)) return invalid('câu hỏi phải là một mảng.');
  if (contract && value.length !== contract.questionIds.length) {
    const count = contract.questionIds.length;
    return invalid(`bài ${lessonId} phải có đúng ${count === 4 ? 'bốn' : 'ba'} câu luyện.`);
  }
  const ids = new Set<string>();
  for (const [index, question] of value.entries()) {
    if (!isLearningQuestion(question) || ids.has(question.id) || question.lessonId !== lessonId
      || (contract && (question.id !== contract.questionIds[index] || question.level !== 'N5' || question.skill !== contract.skill
        || ('topic' in contract && question.topic !== contract.topic)))
      || (contract && 'optionCount' in contract && question.options.length !== contract.optionCount)
      || (contract && 'answers' in contract && question.answer !== contract.answers[index])) {
      return invalid(`câu ${index + 1} có ID, thứ tự, nội dung hoặc đáp án không hợp lệ.`);
    }
    ids.add(question.id);
  }
  return value as Question[];
}

export function parseN5MixedQuestions(value: unknown): Question[] {
  if (!Array.isArray(value) || value.length !== n5MixedSelection.length) {
    return invalid('Bộ luyện tổng hợp N5 phải có đúng sáu câu.');
  }
  for (const [index, question] of value.entries()) {
    const { id, lessonId, skill } = n5MixedSelection[index];
    if (!isLearningQuestion(question) || question.id !== id || question.lessonId !== lessonId
      || question.skill !== skill || question.level !== 'N5') {
      return invalid(`Câu ${index + 1} của bộ luyện tổng hợp N5 sai nội dung, thứ tự hoặc kỹ năng.`);
    }
  }
  return value as Question[];
}

// The default API prefixes are served on the same origin through Vite's proxy.
const apiBase = (import.meta.env?.VITE_LEARNING_API_BASE_URL || '/api').replace(/\/+$/, '');
const listeningBase = (import.meta.env?.VITE_LISTENING_API_BASE_URL || '/api/listening').replace(/\/+$/, '');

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
    if (path === `/practice/${n5MixedPractice}` && response.status === 503 && record(body) && record(body.error)
      && body.error.code === 'PRACTICE_UNAVAILABLE' && text(body.error.message)) {
      throw new LearningApiError('http', body.error.message);
    }
    const gatewayErrorCode = response.status === 502 ? 'UPSTREAM_UNAVAILABLE'
      : response.status === 504 ? 'UPSTREAM_TIMEOUT' : undefined;
    if (gatewayErrorCode && record(body) && record(body.error)
      && body.error.code === gatewayErrorCode && text(body.error.message)) {
      throw new LearningApiError('http', body.error.message);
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
  base = isListeningLessonId(lessonId) ? listeningBase : apiBase,
): Promise<T> {
  const path = `/lessons/${encodeURIComponent(lessonId)}${resource === 'questions' ? '/questions' : ''}`;
  return requestLearningJson(path, parse, signal, base, lessonId);
}

export const loadLessonList = (level: 'N5', signal: AbortSignal) =>
  requestLearningJson(`/lessons?${new URLSearchParams({ level })}`, parseLessonList, signal);
export const loadListeningLessonList = (level: 'N5', signal: AbortSignal) =>
  requestLearningJson(`/lessons?${new URLSearchParams({ level })}`, parseLessonList, signal, listeningBase);
export const loadLesson = (lessonId: string, signal: AbortSignal) =>
  requestLearning(lessonId, 'lesson', value => parseLesson(value, lessonId), signal);
export const loadQuestions = (lessonId: string, signal: AbortSignal) =>
  requestLearning(lessonId, 'questions', value => parseQuestions(value, lessonId), signal);
export const loadN5MixedQuestions = (practice: typeof n5MixedPractice, signal: AbortSignal) =>
  requestLearningJson(`/practice/${practice}`, parseN5MixedQuestions, signal);
