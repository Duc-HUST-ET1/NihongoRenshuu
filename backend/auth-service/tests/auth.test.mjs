import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { migrateDatabase, openDatabase } from '../src/database.mjs';
import { createAuthServer } from '../src/server.mjs';

const account = { name: ' Người học ', email: ' N5@example.test ', password: 'test-passphrase' };
const cookieName = 'nihongo_session';

async function fixture(t, options) {
  const directory = await mkdtemp(join(tmpdir(), 'kotoba-auth-'));
  let db;
  let server;
  t.after(async () => {
    try {
      if (server?.listening) {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      }
    } finally {
      db?.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
  db = openDatabase(join(directory, 'auth.sqlite'));
  assert.deepEqual(migrateDatabase(db), ['001_auth.sql']);
  assert.deepEqual(migrateDatabase(db), []);

  server = createAuthServer(db, options);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;

  return {
    db,
    async request(endpoint, { cookie, body, expectedStatus = 200, headers = {}, method = body === undefined ? 'GET' : 'POST' } = {}) {
      const response = await fetch(`${origin}/api/auth/${endpoint}`, {
        method,
        headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      });
      const payload = await response.json();
      assert.equal(response.status, expectedStatus, JSON.stringify(payload));
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return { payload, cookies: response.headers.getSetCookie(), headers: response.headers };
    },
  };
}

function checkCookie(cookies, maxAge, secure = false) {
  assert.equal(cookies.length, 2);
  const [api, legacy] = cookies;
  assert.match(api, /; Path=\/api; HttpOnly; SameSite=Lax; Max-Age=\d+/);
  assert.match(legacy, /^nihongo_session=; Path=\/api\/auth; HttpOnly; SameSite=Lax; Max-Age=0(?:; Secure)?$/);
  assert.equal(api.match(/Max-Age=(\d+)/)?.[1], String(maxAge));
  assert.equal(api.endsWith('; Secure'), secure);
  assert.equal(legacy.endsWith('; Secure'), secure);
  return api.split(';')[0];
}

test('registration normalizes account fields and rejects a duplicate email', async t => {
  const { db, request } = await fixture(t);
  assert.deepEqual(await request('session').then(response => response.payload), { user: null });
  const registered = await request('register', { body: account, expectedStatus: 201 });
  const user = { id: registered.payload.user.id, name: 'Người học', email: 'n5@example.test' };
  assert.ok(user.id);
  assert.deepEqual(registered.payload, { user });

  const cookie = checkCookie(registered.cookies, 604800);
  assert.match(cookie, /^nihongo_session=[A-Za-z0-9_-]{43}$/);
  const duplicate = await request('register', {
    body: { name: 'Tên khác', email: 'n5@EXAMPLE.TEST', password: 'different-password' }, expectedStatus: 409,
  });
  assert.equal(duplicate.payload.error.code, 'EMAIL_TAKEN');
  assert.deepEqual(duplicate.cookies, []);
  assert.deepEqual((await request('session', { cookie })).payload, { user });
  assert.equal(db.prepare('SELECT count(*) AS n FROM users').get().n, 1);
  const { password_salt, password_digest } = db.prepare('SELECT password_salt, password_digest FROM users').get();
  assert.equal(password_salt.length, 16);
  assert.equal(password_digest.length, 64);
  assert.notEqual(Buffer.from(password_digest).toString(), account.password);
  assert.equal(db.prepare('SELECT length(token_digest) AS n FROM sessions').get().n, 32);
});

test('login rejects invalid credentials, rotates the session, and revokes it on logout', async t => {
  const { db, request } = await fixture(t);
  const registered = await request('register', { body: account, expectedStatus: 201 });
  const previous = checkCookie(registered.cookies, 604800);
  const mismatch = { email: account.email, password: 'wrong-password' };
  const failed = await request('login', { body: mismatch, expectedStatus: 401 });
  const missing = await request('login', { body: { ...mismatch, email: 'missing@example.test' }, expectedStatus: 401 });
  assert.equal(failed.payload.error.code, 'INVALID_CREDENTIALS');
  assert.deepEqual(failed.payload, missing.payload);
  assert.deepEqual(failed.cookies, []);

  const loggedIn = await request('login', { body: { email: account.email, password: account.password }, cookie: previous });
  assert.deepEqual(loggedIn.payload, registered.payload);
  const current = checkCookie(loggedIn.cookies, 604800);
  assert.notEqual(current, previous);
  assert.deepEqual((await request('session', { cookie: previous })).payload, { user: null });
  assert.deepEqual((await request('session', { cookie: current })).payload, registered.payload);

  const loggedOut = await request('logout', { cookie: current, body: {} });
  assert.deepEqual(loggedOut.payload, { user: null });
  assert.equal(checkCookie(loggedOut.cookies, 0), `${cookieName}=`);
  assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get().n, 0);
  const replayed = await request('session', { cookie: current });
  assert.deepEqual(replayed.payload, { user: null });
  assert.deepEqual(replayed.cookies, []);
});

test('session lookup migrates legacy cookie scope without extending server expiry', async t => {
  let now = 1_000_000;
  const { db, request } = await fixture(t, { sessionTtlSeconds: 60, clock: () => now, cookieSecure: true });
  const registered = await request('register', { body: account, expectedStatus: 201 });
  const legacyValue = checkCookie(registered.cookies, 60, true);

  // Request Cookie headers carry the value without its original browser Path.
  now += 15_000;
  const migrated = await request('session', { cookie: `${cookieName}=invalid; ${legacyValue}` });
  assert.deepEqual(migrated.payload, registered.payload);
  assert.equal(checkCookie(migrated.cookies, 45, true), legacyValue);
  assert.equal(db.prepare('SELECT expires_at FROM sessions').get().expires_at, 1_060_000);

  now = 1_060_000;
  const expired = await request('session', { cookie: legacyValue });
  assert.deepEqual(expired.payload, { user: null });
  assert.deepEqual(expired.cookies, []);
  assert.equal(checkCookie((await request('logout', { cookie: legacyValue, body: {} })).cookies, 0, true), `${cookieName}=`);
});

test('logout revokes both valid cookies during a scope transition', async t => {
  const { request } = await fixture(t);
  const previous = await request('register', { body: account, expectedStatus: 201 });
  const first = checkCookie(previous.cookies, 604800);
  const next = await request('login', { body: { email: account.email, password: account.password } });
  const second = checkCookie(next.cookies, 604800);
  assert.notEqual(first, second);

  const signedOut = await request('logout', { cookie: `${first}; ${second}`, body: {} });
  assert.equal(checkCookie(signedOut.cookies, 0), `${cookieName}=`);
  for (const cookie of [first, second]) {
    assert.deepEqual((await request('session', { cookie })).payload, { user: null });
  }
});

test('invalid requests, methods, and paths leave an empty account table', async t => {
  const { db, request } = await fixture(t);
  const invalid = await request('register', { body: { ...account, password: 'short' }, expectedStatus: 400 });
  assert.equal(invalid.payload.error.code, 'INVALID_INPUT');
  assert.equal((await request('register', { body: '{', expectedStatus: 400 })).payload.error.code, 'INVALID_INPUT');
  assert.equal((await request('login', { body: [], expectedStatus: 400 })).payload.error.code, 'INVALID_INPUT');
  assert.equal((await request('register', {
    body: account, headers: { 'Content-Type': 'text/plain' }, expectedStatus: 415,
  })).payload.error.code, 'UNSUPPORTED_MEDIA_TYPE');
  assert.equal((await request('register', { body: 'x'.repeat(8193), expectedStatus: 413 })).payload.error.code, 'BODY_TOO_LARGE');
  const wrongMethod = await request('session', { body: {}, expectedStatus: 405 });
  assert.equal(wrongMethod.payload.error.code, 'METHOD_NOT_ALLOWED');
  assert.equal(wrongMethod.headers.get('allow'), 'GET');
  assert.equal((await request('unknown', { expectedStatus: 404 })).payload.error.code, 'NOT_FOUND');
  assert.equal(db.prepare('SELECT count(*) AS n FROM users').get().n, 0);
});

test('health needs no session and fails when the database cannot be read', async t => {
  const { db, request } = await fixture(t);
  assert.deepEqual((await request('../../health')).payload, { status: 'ok' });
  db.exec('DROP TABLE schema_migrations');
  t.mock.method(console, 'error', () => {});
  await request('../../health', { expectedStatus: 500 });
});
