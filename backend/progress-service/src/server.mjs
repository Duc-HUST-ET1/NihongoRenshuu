import { createServer } from 'node:http';
import { isAttemptId, isProgressLessonId, readAttempt } from './attempt.mjs';
import { createProgressRepository, createStudyRepository } from './database.mjs';
import { readStudyChanges } from './study.mjs';

const attemptsPath = '/api/progress/attempts';
const studyPath = '/api/progress/study';
const maxBodyBytes = 32 * 1024;
const attemptTypes = new Set(['lesson', 'mixed', 'mock']);

class RequestError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function invalidAttempt(message = 'Kết quả luyện tập N5 không hợp lệ.') {
  return new RequestError(400, 'INVALID_ATTEMPT', message);
}

function invalidStudy(message = 'Thay đổi dữ liệu học không hợp lệ.') {
  return new RequestError(400, 'INVALID_STUDY', message);
}

function readAttemptFilters(searchParams) {
  const types = searchParams.getAll('type');
  const lessonIds = searchParams.getAll('lessonId');
  const [type] = types;
  const [lessonId] = lessonIds;
  if ([...searchParams.keys()].some(key => key !== 'type' && key !== 'lessonId')) {
    throw new RequestError(400, 'INVALID_REQUEST', 'Bộ lọc kết quả chỉ hỗ trợ type và lessonId.');
  }
  if (types.length > 1 || (type !== undefined && !attemptTypes.has(type))) {
    throw new RequestError(400, 'INVALID_REQUEST', 'Bộ lọc type phải là lesson, mixed hoặc mock.');
  }
  if (lessonIds.length > 1 || (lessonId !== undefined && !isProgressLessonId(lessonId))) {
    throw new RequestError(400, 'INVALID_REQUEST', 'Bộ lọc lessonId phải chỉ định một bài luyện N5 được hỗ trợ.');
  }
  if (lessonId !== undefined && type !== undefined && type !== 'lesson') {
    throw new RequestError(400, 'INVALID_REQUEST', 'Chỉ dùng lessonId cùng type=lesson.');
  }
  return { type, lessonId };
}

function sendJson(response, status, payload, headers) {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(payload));
}

function sendError(response, status, code, message, headers) {
  sendJson(response, status, { error: { code, message } }, headers);
}

async function readJson(request, invalid) {
  const contentType = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') throw invalid('Yêu cầu phải có định dạng JSON.');
  const tooLarge = () => invalid('Dữ liệu gửi lên quá lớn.');
  if (Number(request.headers['content-length']) > maxBodyBytes) throw tooLarge();
  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxBodyBytes) throw tooLarge();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw invalid('Dữ liệu JSON không hợp lệ.');
  }
}

async function getUserId(cookie, sessionUrl, signal) {
  try {
    const response = await fetch(sessionUrl, {
      headers: { accept: 'application/json', ...(cookie ? { cookie } : {}) },
      redirect: 'error',
      signal,
    });
    if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      await response.body?.cancel();
      throw new Error('Invalid Auth response');
    }
    const { user } = await response.json();
    if (user === null) return null;
    if (typeof user?.id === 'string' && user.id.length <= 128 && user.id.trim()) return user.id;
    throw new Error('Invalid Auth user');
  } catch {
    throw new RequestError(503, 'AUTH_UNAVAILABLE', 'Không thể kiểm tra phiên với dịch vụ Auth. Vui lòng thử lại.');
  }
}

export function createProgressServer(db, { authTarget = 'http://127.0.0.1:3003', authTimeoutMs = 3000 } = {}) {
  const authOrigin = URL.parse(authTarget);
  if (!authOrigin || !['http:', 'https:'].includes(authOrigin.protocol) || authOrigin.href !== `${authOrigin.origin}/`) {
    throw new Error('AUTH_API_TARGET must be an HTTP(S) origin.');
  }
  if (!Number.isInteger(authTimeoutMs) || authTimeoutMs < 1 || authTimeoutMs > 2_147_483_647) {
    throw new Error('AUTH_TIMEOUT_MS must be a positive integer in milliseconds.');
  }
  const sessionUrl = new URL('/api/auth/session', authOrigin);
  const repository = createProgressRepository(db);
  const study = createStudyRepository(db);
  // Reads a migrated table, so a missing or broken database is not reported as healthy.
  const checkDatabase = db.prepare('SELECT version FROM schema_migrations LIMIT 1');

  return createServer(async (request, response) => {
    try {
      const { pathname, searchParams } = new URL(request.url, 'http://localhost');
      if (pathname === '/health') {
        checkDatabase.get();
        sendJson(response, 200, { status: 'ok' });
        return;
      }
      const isCollection = pathname === attemptsPath;
      const detail = /^\/api\/progress\/attempts\/([^/]+)$/.exec(pathname);
      const isStudy = pathname === studyPath;
      if (!isCollection && !detail && !isStudy) {
        sendError(response, 404, 'NOT_FOUND', 'Không tìm thấy đường dẫn.');
        return;
      }
      const methods = isCollection ? ['GET', 'POST'] : isStudy ? ['GET', 'PATCH'] : ['GET'];
      if (!methods.includes(request.method)) {
        sendError(response, 405, 'METHOD_NOT_ALLOWED', 'Phương thức không được hỗ trợ.', { Allow: methods.join(', ') });
        return;
      }

      const controller = new AbortController();
      response.once('close', () => controller.abort());
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(authTimeoutMs)]);
      const userId = await getUserId(request.headers.cookie, sessionUrl, signal);
      if (!userId) throw new RequestError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập để dùng dữ liệu tài khoản.');
      const expectedAccount = request.headers['x-progress-account'];
      if (expectedAccount !== undefined && expectedAccount !== userId) {
        throw new RequestError(409, 'SESSION_CHANGED', 'Phiên đăng nhập đã đổi. Vui lòng kiểm tra tài khoản rồi thử lại.');
      }

      if (isStudy) {
        if (request.method === 'GET') {
          sendJson(response, 200, { study: study.getStudy(userId) });
          return;
        }
        const changes = readStudyChanges(await readJson(request, invalidStudy));
        if (!changes) throw invalidStudy();
        sendJson(response, 200, { study: study.changeStudy(userId, changes) });
      } else if (detail) {
        const attempt = isAttemptId(detail[1]) ? repository.getAttempt(userId, detail[1]) : null;
        if (!attempt) throw new RequestError(404, 'ATTEMPT_NOT_FOUND', 'Không tìm thấy lượt luyện.');
        sendJson(response, 200, { attempt });
      } else if (request.method === 'GET') {
        const { type, lessonId } = readAttemptFilters(searchParams);
        sendJson(response, 200, { attempts: repository.listAttempts(userId, lessonId, type) });
      } else {
        const body = await readJson(request, invalidAttempt);
        const existing = isAttemptId(body?.id) ? repository.getAttempt(userId, body.id) : null;
        if (existing) {
          sendJson(response, 200, { attempt: existing });
          return;
        }
        const validated = readAttempt(body, attemptId => repository.getAttempt(userId, attemptId));
        if (!validated) throw invalidAttempt();
        const { attempt, created } = repository.saveAttempt(userId, validated);
        sendJson(response, created ? 201 : 200, { attempt });
      }
    } catch (error) {
      if (response.destroyed || response.writableEnded) return;
      request.resume();
      if (error instanceof RequestError) sendError(response, error.status, error.code, error.message);
      else {
        console.error('Progress API request failed:', error);
        sendError(response, 500, 'INTERNAL_ERROR', 'Không thể xử lý dữ liệu tiến độ. Vui lòng thử lại.');
      }
    }
  });
}
