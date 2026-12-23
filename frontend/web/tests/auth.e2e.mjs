// Run through Vite with Gateway, Auth, Learning and Listening running on test DBs.
// WEB_TEST_URL, GATEWAY_TEST_URL and BROWSER_CDP_URL override the local defaults.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const web = new URL(process.env.WEB_TEST_URL || 'http://localhost:5173');
const gateway = new URL(process.env.GATEWAY_TEST_URL || 'http://127.0.0.1:3000');
const cdp = new URL(process.env.BROWSER_CDP_URL || 'http://127.0.0.1:9230');
const authPrefix = '/api/auth';
const prefsKey = 'kotoba-prototype-v1';
const cookieName = 'nihongo_session';
const email = `sprint12-${randomUUID()}@example.test`;
const name = 'Người học Sprint 12';
const password = 'Local sprint 12 test phrase';
const form = '.auth-form form';
const account = '.auth-account';
const alert = '.auth-form [role="alert"]';

async function waitFor(check, description) {
  const expiresAt = Date.now() + 20_000;
  while (Date.now() < expiresAt) {
    const result = await check();
    if (result) return result;
    await sleep(50);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

class CdpConnection {
  nextId = 0;
  pending = new Map();
  methods = new Map();
  finished = new Set();
  responses = [];

  static async open(url) {
    const connection = new CdpConnection();
    connection.socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      connection.socket.addEventListener('open', resolve, { once: true });
      connection.socket.addEventListener('error', reject, { once: true });
    });
    connection.socket.addEventListener('message', event => connection.receive(JSON.parse(event.data)));
    connection.socket.addEventListener('close', () => {
      for (const request of connection.pending.values()) request.reject(new Error('CDP connection closed'));
      connection.pending.clear();
    });
    return connection;
  }

  receive({ id, method, params, result, error }) {
    const pending = this.pending.get(id);
    if (pending) {
      this.pending.delete(id);
      if (error) pending.reject(new Error(`${pending.method}: ${error.message}`));
      else pending.resolve(result);
      return;
    }
    if (method === 'Network.requestWillBeSent') {
      this.methods.set(params.requestId, params.request.method);
    }
    if (method === 'Network.responseReceived') {
      this.responses.push({ requestId: params.requestId, method: this.methods.get(params.requestId),
        url: params.response.url, status: params.response.status });
    }
    if (method === 'Network.loadingFinished') this.finished.add(params.requestId);
  }

  send(method, params = {}) {
    const id = ++this.nextId;
    const promise = new Promise((resolve, reject) => this.pending.set(id, { method, resolve, reject }));
    this.socket.send(JSON.stringify({ id, method, params }));
    return promise;
  }

  async evaluate(expression, userGesture = false) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression, userGesture, returnByValue: true, awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(result.description || exceptionDetails.text);
    return result.value;
  }

  async wait(expression, description) {
    return waitFor(() => this.evaluate(expression), description);
  }
}

const { webSocketDebuggerUrl } = await (await fetch(new URL('/json/version', cdp))).json();
const browser = await CdpConnection.open(webSocketDebuggerUrl);
let browserContextId;
let page;

function query(selector) {
  return `document.querySelector(${JSON.stringify(selector)})`;
}

async function click(selector) {
  await page.wait(`!!${query(selector)}`, selector);
  await page.evaluate(`${query(selector)}.click()`, true);
}

async function clickText(selector, text) {
  const button = `[...document.querySelectorAll(${JSON.stringify(selector)})]
    .find(node => node.textContent.trim() === ${JSON.stringify(text)})`;
  await page.wait(`!!(${button}) && !(${button}).disabled`, text);
  await page.evaluate(`(${button}).click()`, true);
}

async function go(path) {
  await page.evaluate(`document.documentElement.dataset.authTestLeaving = '1'`);
  await page.send('Page.navigate', { url: new URL(path, web).href });
  await page.wait(`document.documentElement && !document.documentElement.dataset.authTestLeaving
    && location.pathname+location.search === ${JSON.stringify(path)} && !!document.querySelector('.page-container')`, path);
}

async function reloadAuth() {
  const mark = page.responses.length;
  await page.evaluate(`document.documentElement.dataset.authTestLeaving = '1'`);
  await page.send('Page.reload', { ignoreCache: true });
  await page.wait(`document.documentElement && !document.documentElement.dataset.authTestLeaving && location.pathname === '/auth'`, 'new auth document');
  return authResponse(mark, 'GET', 'session', 200);
}

async function authResponse(mark, method, endpoint, status) {
  const expectedUrl = new URL(`${authPrefix}/${endpoint}`, web).href;
  const entry = await waitFor(() => page.responses.slice(mark).find(response => (
    response.url === expectedUrl && response.method === method && page.finished.has(response.requestId)
  )), `${method} ${expectedUrl}`);
  assert.equal(entry.status, status, `${method} ${expectedUrl}`);
  const { body, base64Encoded } = await page.send('Network.getResponseBody', { requestId: entry.requestId });
  return JSON.parse(base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body);
}

async function submit(fields) {
  const values = JSON.stringify(fields);
  await page.evaluate(`(() => {
    const form = ${query(form)};
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    for (const [name, value] of Object.entries(${values})) {
      const input = form.elements.namedItem(name);
      setValue.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  })()`);
  await click(`${form} button[type="submit"]`);
}

async function waitForGuest() {
  await page.wait(`!!${query(`${form} [name="email"]`)} && !${query(account)}`, 'guest sign-in form');
}

async function waitForUser() {
  await page.wait(`${query(account)}?.textContent.includes(${JSON.stringify(email)})
    && ${query(account)}?.textContent.includes(${JSON.stringify(name)})`, 'signed-in account');
}

async function sessionCookie() {
  const { cookies } = await page.send('Network.getCookies', { urls: [new URL(`${authPrefix}/session`, web).href] });
  return cookies.find(cookie => cookie.name === cookieName);
}

try {
  ({ browserContextId } = await browser.send('Target.createBrowserContext'));
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const tab = await waitFor(async () => (
    (await (await fetch(new URL('/json/list', cdp))).json()).find(tab => tab.id === targetId)
  ), 'browser tab');
  page = await CdpConnection.open(tab.webSocketDebuggerUrl);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Network.setBlockedURLs', { urls: ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*'] });

  // Produce history through the real Learning flow before creating an account.
  await go('/learn/r1');
  await page.wait(`!!${query('.reading-passage')}`, 'guest reading lesson');
  await click('.practice-callout button');
  await page.wait(`!!${query('.quiz-answer-options')} && location.search === '?lessonId=r1'`, 'guest r1 quiz');
  await click('.quiz-answer-options input[value="0"]');
  await click('.quiz-top > button');
  await click('dialog[open] .modal-actions .primary');
  await page.wait(`!!${query('.quiz-result-score')}`, 'guest r1 result');
  const saved = await page.evaluate(`(() => {
    const key = ${JSON.stringify(prefsKey)};
    const prefs = JSON.parse(localStorage.getItem(key));
    prefs.loggedIn = true;
    localStorage.setItem(key, JSON.stringify(prefs));
    return prefs.quizResults[0];
  })()`);
  assert.equal(saved.lessonId, 'r1');
  assert.deepEqual([saved.correctCount, saved.totalCount], [1, 3]);
  console.log('PASS guest Learning lesson, quiz and existing device history');

  let mark = page.responses.length;
  await go('/auth');
  assert.deepEqual(await authResponse(mark, 'GET', 'session', 200), { user: null });
  await waitForGuest();
  await clickText('.auth-form button[type="button"]', 'Đăng ký');
  mark = page.responses.length;
  await submit({ name, email, password });
  const { user } = await authResponse(mark, 'POST', 'register', 201);
  assert.ok(typeof user.id === 'string' && user.id.length > 0);
  assert.deepEqual(user, { id: user.id, name, email });
  await waitForUser();

  const cookie = await sessionCookie();
  assert.ok(cookie, 'Browser stored the session cookie returned through the web origin');
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, 'Lax');
  assert.equal(cookie.path, authPrefix);
  if (web.protocol === 'https:') assert.equal(cookie.secure, true);
  assert.equal(await page.evaluate(`document.cookie.includes(${JSON.stringify(cookieName + '=')})`), false);
  const gatewayResponse = await fetch(new URL(`${authPrefix}/session`, gateway), {
    headers: { Cookie: `${cookieName}=${cookie.value}` },
  });
  assert.equal(gatewayResponse.status, 200);
  assert.deepEqual(await gatewayResponse.json(), { user });
  console.log('PASS registration through Vite/Gateway and HttpOnly cookie accepted by Gateway');

  mark = page.responses.length;
  await clickText(`${account} button`, 'Đăng xuất');
  assert.deepEqual(await authResponse(mark, 'POST', 'logout', 200), { user: null });
  await waitForGuest();
  assert.equal(Boolean(await sessionCookie()), false);
  const revoked = await fetch(new URL(`${authPrefix}/session`, gateway), {
    headers: { Cookie: `${cookieName}=${cookie.value}` },
  });
  assert.equal(revoked.status, 200);
  assert.deepEqual(await revoked.json(), { user: null });

  await clickText('.auth-form button[type="button"]', 'Đăng ký');
  mark = page.responses.length;
  await submit({ name, email, password });
  const { error: duplicate } = await authResponse(mark, 'POST', 'register', 409);
  assert.equal(duplicate.code, 'EMAIL_TAKEN');
  await page.wait(`${query(alert)}?.textContent.includes(${JSON.stringify(duplicate.message)})`, 'duplicate email message');

  await clickText('.auth-form button[type="button"]', 'Đăng nhập');
  mark = page.responses.length;
  await submit({ email, password: 'Wrong local test password' });
  const { error: incorrect } = await authResponse(mark, 'POST', 'login', 401);
  assert.equal(incorrect.code, 'INVALID_CREDENTIALS');
  await page.wait(`${query(alert)}?.textContent.includes(${JSON.stringify(incorrect.message)})`, 'incorrect password message');
  assert.equal(Boolean(await sessionCookie()), false);
  console.log('PASS duplicate email and incorrect password display the service errors');

  mark = page.responses.length;
  await submit({ email, password });
  assert.deepEqual(await authResponse(mark, 'POST', 'login', 200), { user });
  await waitForUser();
  const loginCookie = await sessionCookie();
  assert.ok(loginCookie && loginCookie.value !== cookie.value, 'Login established a different session');
  assert.deepEqual(await reloadAuth(), { user });
  await waitForUser();
  console.log('PASS login establishes a new session and reload restores the same account');

  await go('/settings');
  await waitForUser();
  mark = page.responses.length;
  await clickText(`${account} button`, 'Đăng xuất');
  assert.deepEqual(await authResponse(mark, 'POST', 'logout', 200), { user: null });
  await page.wait(`!!${query('#account a[href="/auth"]')} && !${query(account)}`, 'guest account settings');
  await go('/auth');
  await waitForGuest();
  assert.deepEqual(await reloadAuth(), { user: null });
  await waitForGuest();
  assert.equal(Boolean(await sessionCookie()), false);
  await go('/progress');
  await click(`.quiz-history-row[data-result-id="${saved.id}"] a`);
  await page.wait(`location.pathname === ${JSON.stringify(`/quiz/results/${saved.id}`)}
    && ${query('.quiz-result-score h2')}?.textContent === '1/3 câu đúng'`, 'original result after logout');
  assert.deepEqual(await page.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(prefsKey)})).quizResults[0]`), saved);
  const browserStorage = await page.evaluate('[...Object.values(localStorage), ...Object.values(sessionStorage)]');
  assert.equal(browserStorage.some(value => value.includes(password) || value.includes(loginCookie.value)), false);
  console.log('PASS logout revokes the server session, reload remains guest and saved result reopens');

  await go('/quiz?lessonId=l1');
  const audio = query('.listening-player audio');
  await page.wait(`!!${query('.quiz-answer-options')} && ${audio}?.readyState >= 1`, 'guest Listening quiz');
  assert.equal(await page.evaluate(`new URL(${audio}.currentSrc).href`), new URL('/audio/n5/l1-cafe.wav', web).href);
  await clickText('.listening-player button', 'Phát');
  await page.wait(`!${audio}.paused && ${audio}.currentTime > 0.2`, 'guest audio playback');
  console.log('PASS guest Listening quiz plays the l1 audio asset from the web origin');
} finally {
  if (browserContextId) await browser.send('Target.disposeBrowserContext', { browserContextId });
  page?.socket.close();
  browser.socket.close();
}
