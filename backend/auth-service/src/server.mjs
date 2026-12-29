import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { createAuthRepository } from './database.mjs';

const deriveKey = promisify(scrypt);
const scryptOptions = { N: 65_536, r: 8, p: 2, maxmem: 128 * 1024 * 1024 };
const dummySalt = Buffer.alloc(16);
const dummyDigest = Buffer.alloc(64);
const cookieName = 'nihongo_session';
const cookiePath = '/api';
const legacyCookiePath = '/api/auth';
const maxBodyBytes = 8 * 1024;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const methods = new Map([
  ['/api/auth/register', 'POST'],
  ['/api/auth/login', 'POST'],
  ['/api/auth/session', 'GET'],
  ['/api/auth/logout', 'POST'],
]);

export const defaultSessionTtlSeconds = 604_800;

class RequestError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function invalidInput(message) {
  return new RequestError(400, 'INVALID_INPUT', message);
}

function sendJson(response, status, value, headers) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  response.end(JSON.stringify(value));
}

function errorResponse(response, status, code, message, headers) {
  sendJson(response, status, { error: { code, message } }, headers);
}

async function readJson(request) {
  const contentType = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new RequestError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Yêu cầu phải có định dạng JSON.');
  }
  const tooLarge = () => new RequestError(413, 'BODY_TOO_LARGE', 'Dữ liệu gửi lên quá lớn.');
  if (Number(request.headers['content-length']) > maxBodyBytes) throw tooLarge();

  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxBodyBytes) throw tooLarge();
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw invalidInput('Dữ liệu JSON không hợp lệ.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw invalidInput('Dữ liệu gửi lên phải là một đối tượng JSON.');
  }
  return value;
}

function credentials(body, isRegistration) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !emailPattern.test(email)) throw invalidInput('Vui lòng nhập email hợp lệ.');
  const { password } = body;
  const minimumLength = isRegistration ? 8 : 1;
  if (typeof password !== 'string' || password.length < minimumLength || password.length > 128) {
    throw invalidInput(isRegistration ? 'Mật khẩu cần từ 8 đến 128 ký tự.' : 'Vui lòng nhập mật khẩu hợp lệ.');
  }
  return { email, password };
}

function displayName(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 80) throw invalidInput('Tên hiển thị cần từ 1 đến 80 ký tự.');
  return name;
}

function digestToken(token) {
  return createHash('sha256').update(token).digest();
}

function readSessionTokens(request) {
  const prefix = `${cookieName}=`;
  const tokens = new Set();
  for (const field of request.headers.cookie?.split(';') ?? []) {
    const cookie = field.trim();
    if (!cookie.startsWith(prefix)) continue;
    const token = cookie.slice(prefix.length);
    if (/^[A-Za-z0-9_-]{43}$/.test(token)) tokens.add(token);
  }
  return [...tokens].map(token => ({ token, digest: digestToken(token) }));
}

function makeSession(now, ttlSeconds) {
  const token = randomBytes(32).toString('base64url');
  return { token, digest: digestToken(token), expiresAt: now + ttlSeconds * 1000 };
}

function sessionCookie(token, maxAge, secure, path) {
  return `${cookieName}=${token}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function sessionCookies(token, maxAge, secure) {
  return {
    'Set-Cookie': [sessionCookie(token, maxAge, secure, cookiePath), sessionCookie('', 0, secure, legacyCookiePath)],
  };
}

export function createAuthServer(db, { cookieSecure = false, sessionTtlSeconds = defaultSessionTtlSeconds, clock = Date.now } = {}) {
  if (!Number.isSafeInteger(sessionTtlSeconds) || sessionTtlSeconds < 1 || sessionTtlSeconds > 2_147_483_647) {
    throw new Error('AUTH_SESSION_TTL_SECONDS must be an integer between 1 and 2147483647.');
  }
  const repository = createAuthRepository(db);
  // Reads a migrated table, so a missing or broken database is not reported as healthy.
  const checkDatabase = db.prepare('SELECT version FROM schema_migrations LIMIT 1');

  return createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, 'http://localhost');
      if (pathname === '/health') {
        checkDatabase.get();
        sendJson(response, 200, { status: 'ok' });
        return;
      }
      const method = methods.get(pathname);
      if (!method) {
        errorResponse(response, 404, 'NOT_FOUND', 'Không tìm thấy đường dẫn.');
        return;
      }
      if (request.method !== method) {
        errorResponse(response, 405, 'METHOD_NOT_ALLOWED', `Chỉ hỗ trợ ${method}.`, { Allow: method });
        return;
      }

      const tokens = readSessionTokens(request);
      const secure = cookieSecure || request.socket.encrypted === true;
      if (pathname === '/api/auth/session') {
        const now = clock();
        for (const { token, digest } of tokens) {
          const session = repository.getSession(digest, now);
          if (!session) continue;
          const { expires_at, ...user } = session;
          // A browser may still hold the Sprint 12 cookie scoped to /api/auth.
          const remainingSeconds = Math.floor((expires_at - now) / 1000);
          sendJson(response, 200, { user }, sessionCookies(token, remainingSeconds, secure));
          return;
        }
        sendJson(response, 200, { user: null });
        return;
      }

      const body = await readJson(request);
      const previousDigests = tokens.map(({ digest }) => digest);
      if (pathname === '/api/auth/logout') {
        repository.revokeSessions(previousDigests);
        sendJson(response, 200, { user: null }, sessionCookies('', 0, secure));
        return;
      }

      const register = pathname === '/api/auth/register';
      const { email, password } = credentials(body, register);
      let user;
      let session;
      if (register) {
        user = { id: randomUUID(), name: displayName(body), email };
        const salt = randomBytes(16);
        const digest = await deriveKey(password, salt, 64, scryptOptions);
        const now = clock();
        session = makeSession(now, sessionTtlSeconds);
        if (!repository.register(user, { salt, digest }, session, previousDigests, now)) {
          errorResponse(response, 409, 'EMAIL_TAKEN', 'Email này đã được đăng ký.');
          return;
        }
      } else {
        const account = repository.getUserByEmail(email);
        // Derive a key even when the email is unknown and use one response for both failures.
        const digest = await deriveKey(password, account?.password_salt ?? dummySalt, 64, scryptOptions);
        const matches = timingSafeEqual(digest, account?.password_digest ?? dummyDigest);
        if (!account || !matches) {
          errorResponse(response, 401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
          return;
        }
        user = { id: account.id, name: account.name, email: account.email };
        const now = clock();
        session = makeSession(now, sessionTtlSeconds);
        repository.startSession(user.id, session, previousDigests, now);
      }
      sendJson(response, register ? 201 : 200, { user }, sessionCookies(session.token, sessionTtlSeconds, secure));
    } catch (error) {
      if (response.destroyed || response.writableEnded) return;
      request.resume();
      if (error instanceof RequestError) errorResponse(response, error.status, error.code, error.message);
      else {
        console.error('Auth API request failed:', error);
        errorResponse(response, 500, 'INTERNAL_ERROR', 'Không thể xử lý yêu cầu. Vui lòng thử lại.');
      }
    }
  });
}
