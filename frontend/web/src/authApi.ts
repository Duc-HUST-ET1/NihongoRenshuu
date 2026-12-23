export type AuthUser = { id: string; name: string; email: string };
export type AuthCredentials = { email: string; password: string };
export type Registration = AuthCredentials & { name: string };

type AuthAction = 'session' | 'register' | 'login' | 'logout';
type AuthBody = AuthCredentials | Registration | Record<string, never>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function readUser(body: unknown, action: AuthAction): AuthUser | null {
  if (isRecord(body)) {
    const { user } = body;
    if (user === null && (action === 'session' || action === 'logout')) return null;
    if (action !== 'logout' && isRecord(user) && isText(user.id) && isText(user.name) && isText(user.email)) {
      return { id: user.id, name: user.name, email: user.email };
    }
  }
  throw new Error('Dữ liệu tài khoản không hợp lệ. Vui lòng thử lại.');
}

async function requestAuth(action: AuthAction, signal: AbortSignal, body?: AuthBody) {
  const timeout = AbortSignal.timeout(15000);
  let response: Response;
  let payload: unknown;
  try {
    response = await fetch(`/api/auth/${action}`, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.any([signal, timeout]),
      headers: body === undefined ? { Accept: 'application/json' }
        : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    payload = await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) return undefined;
      throw error;
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error(timeout.aborted ? 'Dịch vụ tài khoản phản hồi quá lâu. Vui lòng thử lại.'
      : 'Không thể kết nối với dịch vụ tài khoản. Vui lòng thử lại.');
  }
  if (!response.ok) {
    const detail = isRecord(payload) ? payload.error : undefined;
    throw new Error(isRecord(detail) && isText(detail.message) ? detail.message
      : `Dịch vụ tài khoản trả lỗi HTTP ${response.status}. Vui lòng thử lại.`);
  }
  return readUser(payload, action);
}

export const loadAuthSession = (signal: AbortSignal) => requestAuth('session', signal);
export const registerAccount = (registration: Registration, signal: AbortSignal) => requestAuth('register', signal, registration);
export const loginAccount = (credentials: AuthCredentials, signal: AbortSignal) => requestAuth('login', signal, credentials);
export const logoutAccount = (signal: AbortSignal) => requestAuth('logout', signal, {});
