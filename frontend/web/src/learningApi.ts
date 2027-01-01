import { lessonSkills, sampleLessons, type Lesson, type Question, type Skill } from './data.ts';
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
const isPhrase = (value: unknown) => record(value) && ['jp', 'reading', 'vi'].every(field => text(value[field]));
const invalid = (detail: string): never => {
  throw new LearningApiError('contract', `Dữ liệu API thiếu hoặc không đúng contract: ${detail}`);
};

// A lesson ID is its skill's prefix and a number. The services enforce the same rule on
// their seeds, so the web needs no list of lessons to route, validate or save one.
const skillsByPrefix: Record<string, Skill> = { k: 'Kanji', v: 'Từ vựng', g: 'Ngữ pháp', r: 'Đọc hiểu', l: 'Nghe hiểu' };
const courseLessonId = /^[kvgrl][1-9]\d{0,5}$/;

export function isApiLessonId(id: string | undefined): id is string {
  return Boolean(id) && !sampleLessons.some(lesson => lesson.id === id);
}

export function isCourseLessonId(id: string | undefined): id is string {
  return isApiLessonId(id) && courseLessonId.test(id);
}

export function isListeningLessonId(id: string): boolean {
  return isCourseLessonId(id) && id.startsWith('l');
}

const courseSkill = (id: string) => isCourseLessonId(id) ? skillsByPrefix[id[0]] : undefined;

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
const mixedSkills: readonly Skill[] = ['Kanji', 'Từ vựng', 'Ngữ pháp'];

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
  const skill = courseSkill(lessonId);
  if (!hasCardFields(value) || value.id !== lessonId || value.level !== 'N5' || !text(value.detail)
    || (skill && value.skill !== skill) || !Array.isArray(value.examples)
    || !value.examples.every(isPhrase)
    || (value.words !== undefined && (!Array.isArray(value.words) || !value.words.every(isPhrase)))
    || (skill && !value.examples.length && skill !== 'Đọc hiểu' && skill !== 'Nghe hiểu')) {
    return invalid(`bài ${lessonId} thiếu nội dung, metadata hoặc ví dụ hợp lệ.`);
  }
  if ((value.skill === 'Đọc hiểu' || value.passage !== undefined) && !text(value.passage)) {
    return invalid(`bài ${lessonId} thiếu đoạn đọc hợp lệ.`);
  }
  if ((value.skill === 'Nghe hiểu' || value.listening !== undefined) && !isListeningMaterial(value.listening)) {
    return invalid(`bài ${lessonId} thiếu đường dẫn audio hoặc lời thoại hợp lệ.`);
  }
  return value as Lesson;
}

export function parseQuestions(value: unknown, lessonId: string): Question[] {
  const skill = courseSkill(lessonId);
  if (!Array.isArray(value)) return invalid('câu hỏi phải là một mảng.');
  if (skill && !value.length) return invalid(`bài ${lessonId} chưa có câu luyện.`);
  const ids = new Set<string>();
  for (const [index, question] of value.entries()) {
    if (!isLearningQuestion(question) || ids.has(question.id) || question.lessonId !== lessonId || question.level !== 'N5'
      || (skill && (question.skill !== skill || !question.id.startsWith(`${lessonId}-`)))) {
      return invalid(`câu ${index + 1} có ID, nội dung hoặc đáp án không hợp lệ.`);
    }
    ids.add(question.id);
  }
  return value as Question[];
}

export function parseN5MixedQuestions(value: unknown): Question[] {
  if (!Array.isArray(value)) return invalid('bộ luyện tổng hợp N5 phải là một mảng.');
  const ids = new Set<string>();
  for (const [index, question] of value.entries()) {
    if (!isLearningQuestion(question) || ids.has(question.id) || question.level !== 'N5' || !mixedSkills.includes(question.skill)
      || courseSkill(question.lessonId) !== question.skill || !question.id.startsWith(`${question.lessonId}-`)) {
      return invalid(`câu ${index + 1} của bộ luyện tổng hợp N5 sai nội dung, bài học hoặc kỹ năng.`);
    }
    ids.add(question.id);
  }
  if (!mixedSkills.every(skill => value.some(question => question.skill === skill))) {
    return invalid('bộ luyện tổng hợp N5 thiếu câu hỏi của một kỹ năng.');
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
