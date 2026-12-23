import assert from 'node:assert/strict';
import test from 'node:test';
import { loadAuthSession, loginAccount, logoutAccount, registerAccount } from '../src/authApi.ts';

const user = { id: 'auth-user', name: 'An', email: 'an@example.test' };
const credentials = { email: user.email, password: 'TestPass123' };
const registration = { ...credentials, name: user.name };
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
});

test('auth operations send same-origin requests and leave cookie handling to the browser', async t => {
  const values = [json({ user: null }), json({ user }, 201), json({ user }), json({ user }), json({ user: null })];
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.headers.Accept, 'application/json');
    assert.equal(options.headers.Cookie, undefined);
    if (options.method === 'POST') assert.equal(options.headers['Content-Type'], 'application/json');
    calls.push([path, options.method, options.body]);
    return values.shift();
  });
  const signal = new AbortController().signal;
  assert.equal(await loadAuthSession(signal), null);
  assert.deepEqual(await registerAccount(registration, signal), user);
  assert.deepEqual(await loginAccount(credentials, signal), user);
  assert.deepEqual(await loadAuthSession(signal), user);
  assert.equal(await logoutAccount(signal), null);
  assert.deepEqual(calls, [
    ['/api/auth/session', 'GET', undefined],
    ['/api/auth/register', 'POST', JSON.stringify(registration)],
    ['/api/auth/login', 'POST', JSON.stringify(credentials)],
    ['/api/auth/session', 'GET', undefined],
    ['/api/auth/logout', 'POST', '{}'],
  ]);
});

test('auth presents API errors and treats malformed success and gateway failure as errors', async t => {
  const values = [
    json({ error: { code: 'EMAIL_TAKEN', message: 'Email này đã được đăng ký.' } }, 409),
    json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không đúng.' } }, 401),
    json({ user: null }),
    json({ user: { id: user.id, name: user.name } }),
    new Response('Gateway error', { status: 502 }),
  ];
  t.mock.method(globalThis, 'fetch', async () => values.shift());
  const signal = new AbortController().signal;
  await assert.rejects(registerAccount(registration, signal), { message: 'Email này đã được đăng ký.' });
  await assert.rejects(loginAccount(credentials, signal), { message: 'Email hoặc mật khẩu không đúng.' });
  await assert.rejects(loginAccount(credentials, signal), /Dữ liệu tài khoản không hợp lệ/);
  await assert.rejects(loadAuthSession(signal), /Dữ liệu tài khoản không hợp lệ/);
  await assert.rejects(loadAuthSession(signal), /HTTP 502/);
});
