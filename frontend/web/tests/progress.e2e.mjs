// Use temporary Auth and Progress databases. See frontend/web/README.md for ports.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CdpConnection, waitFor } from './browser-cdp.mjs';

const web = new URL(process.env.WEB_TEST_URL || 'http://localhost:5173');
const cdp = new URL(process.env.BROWSER_CDP_URL || 'http://127.0.0.1:9230');
const control = process.env.PROGRESS_E2E_CONTROL_DIR;
const attemptsPath = '/api/progress/attempts';
const listPath = attemptsPath + '?lessonId=k1';
const history = '[aria-labelledby="account-progress-heading"]';
const quiz = '/quiz?lessonId=k1';
const form = '.auth-form form';
const prefsKey = 'kotoba-prototype-v1';
const answers = [0, 1, 0, null];
const password = 'Local Sprint 13 test phrase';
const questions = JSON.parse(await readFile(new URL('../../../shared/api-contracts/learning-k1/questions.json', import.meta.url)));
const profiles = [];
const byId = (id, prefix) => `a[href="${prefix}/${id}"]`;
const q = selector => `document.querySelector(${JSON.stringify(selector)})`;
const exists = selector => `!!${q(selector)}`;
const { webSocketDebuggerUrl } = await (await fetch(new URL('/json/version', cdp))).json();
const browser = await CdpConnection.open(webSocketDebuggerUrl);

async function openProfile() {
  const { browserContextId } = await browser.send('Target.createBrowserContext');
  const profile = { browserContextId };
  profiles.push(profile);
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const tab = await waitFor(async () =>
    (await (await fetch(new URL('/json/list', cdp))).json()).find(tab => tab.id === targetId), 'new browser profile');
  const page = await CdpConnection.open(tab.webSocketDebuggerUrl);
  profile.page = page;
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Network.setBlockedURLs', { urls: ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*'] });
  return page;
}

async function go(page, path) {
  await page.evaluate("document.documentElement.dataset.qaLeaving = '1'");
  await page.send('Page.navigate', { url: new URL(path, web).href });
  await page.wait(`document.documentElement && !document.documentElement.dataset.qaLeaving
    && location.pathname+location.search === ${JSON.stringify(path)}
    && !!document.querySelector('.page-container')`, path);
}

async function click(page, selector) {
  await page.wait(exists(selector) + ` && !${q(selector)}.disabled`, selector);
  await page.evaluate(q(selector) + '.click()', true);
}

async function clickText(page, selector, label) {
  const button = `[...document.querySelectorAll(${JSON.stringify(selector)})]
    .find(node => node.textContent.trim() === ${JSON.stringify(label)})`;
  await page.wait(`!!(${button}) && !(${button}).disabled`, label);
  await page.evaluate(`(${button}).click()`, true);
}

async function responseSince(page, mark, method, path, status) {
  const url = new URL(path, web).href;
  const response = await waitFor(() => page.responses.slice(mark).find(entry =>
    entry.method === method && entry.url === url && page.finished.has(entry.requestId)), `${method} ${url}`);
  assert.equal(response.status, status, path);
  const { body, base64Encoded } = await page.send('Network.getResponseBody', { requestId: response.requestId });
  return { requestId: response.requestId, value: JSON.parse(base64Encoded ? Buffer.from(body, 'base64') : body) };
}

async function account(page, email, register) {
  await go(page, '/auth');
  await page.wait(exists(`${form} input[name=email]`), 'guest auth form');
  if (register) await clickText(page, '.auth-form button[type=button]', 'Đăng ký');
  const fields = { email, password, ...(register ? { name: email.startsWith('s13-a-') ? 'Người học A' : 'Người học B' } : {}) };
  await page.evaluate(`(() => {
    const form = ${q(form)};
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    for (const [name, value] of Object.entries(${JSON.stringify(fields)})) {
      const input = form.elements.namedItem(name);
      setValue.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  })()`);
  const mark = page.responses.length;
  await click(page, `${form} button[type=submit]`);
  const response = await responseSince(page, mark, 'POST', register ? '/api/auth/register' : '/api/auth/login', register ? 201 : 200);
  assert.equal(response.value.user.email, email);
  await page.wait(`document.querySelector('.auth-account')?.textContent.includes(${JSON.stringify(email)})`, 'signed-in account');
  return response.value.user;
}

async function logout(page) {
  await go(page, '/auth');
  const mark = page.responses.length;
  await clickText(page, '.auth-account button', 'Đăng xuất');
  assert.deepEqual((await responseSince(page, mark, 'POST', '/api/auth/logout', 200)).value, { user: null });
  await page.wait(exists(`${form} input[name=email]`), 'guest auth after logout');
}

async function answerQuiz(page, choices) {
  await go(page, quiz);
  for (const [idx, choice] of choices.entries()) {
    const id = questions[idx].id;
    await page.wait(`${q('.quiz-answer-options input')}?.name.endsWith(${JSON.stringify(id)})`, id);
    if (choice !== null) await click(page, `.quiz-answer-options input[value="${choice}"]`);
    if (idx < choices.length - 1) await click(page, '.quiz-step-controls .primary');
  }
  await click(page, '.quiz-top > button');
  await page.wait(exists('dialog[open] .modal-actions .primary'), 'submit dialog');
}

async function api(page, path, options = {}) {
  return page.evaluate(`fetch(${JSON.stringify(path)}, ${JSON.stringify(options)}).then(async response =>
    ({ status: response.status, body: await response.json() }))`);
}

async function requestService(action, service) {
  await writeFile(join(control, `${action}-${service}`), '', { flag: 'wx' });
}

async function waitStatus(page, path, status) {
  return waitFor(async () => {
    const response = await api(page, path);
    return response.status === status && response.body;
  }, `${path} to return ${status}`);
}

async function injectSaveFailure(page) {
  const listener = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method !== 'Fetch.requestPaused') return;
    const { request, requestId } = message.params;
    if (request.method === 'POST') {
      void page.send('Fetch.fulfillRequest', {
        requestId, responseCode: 502, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify({ error: { code: 'UPSTREAM_UNAVAILABLE', message: 'Dịch vụ Progress không phản hồi.' } })).toString('base64'),
      });
    } else void page.send('Fetch.continueRequest', { requestId });
  };
  page.socket.addEventListener('message', listener);
  await page.send('Fetch.enable', { patterns: [{ urlPattern: new URL(attemptsPath, web).href }] });
  return async () => {
    await page.send('Fetch.disable');
    page.socket.removeEventListener('message', listener);
  };
}

try {
  const emailA = `s13-a-${randomUUID()}@example.test`;
  const emailB = `s13-b-${randomUUID()}@example.test`;
  const first = await openProfile();
  const a = await account(first, emailA, true);
  await answerQuiz(first, answers);

  let restore;
  if (control) {
    await requestService('stop', 'progress');
    assert.equal((await waitStatus(first, listPath, 502)).error.code, 'UPSTREAM_UNAVAILABLE');
    restore = async () => {
      await requestService('start', 'progress');
      assert.deepEqual(await waitStatus(first, listPath, 200), { attempts: [] });
    };
  } else restore = await injectSaveFailure(first);
  let mark = first.responses.length;
  await click(first, 'dialog[open] .modal-actions .primary');
  const failed = await responseSince(first, mark, 'POST', attemptsPath, 502);
  const originalBody = JSON.parse((await first.send('Network.getRequestPostData', { requestId: failed.requestId })).postData);
  await first.wait(`document.querySelector('dialog[open] [role="alert"]')?.textContent.includes('Chưa lưu')`, 'unsaved attempt');
  await restore();

  mark = first.responses.length;
  await clickText(first, 'dialog[open] button', 'Thử lại');
  const created = await responseSince(first, mark, 'POST', attemptsPath, 201);
  assert.deepEqual(JSON.parse((await first.send('Network.getRequestPostData', { requestId: created.requestId })).postData), originalBody);
  const attemptA = created.value.attempt;
  assert.equal(attemptA.id, originalBody.id);
  assert.deepEqual([attemptA.correctCount, attemptA.totalCount], [2, 4]);
  assert.deepEqual(attemptA.questions, questions);
  assert.deepEqual(attemptA.answers.map(answer => answer.selectedOption), answers);
  await first.wait(`document.querySelector('.quiz-result-summary strong')?.textContent === '50%'`, '50% result');
  assert.equal(await first.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(prefsKey)})||'{}').quizResults?.length ?? 0`), 0);

  const changed = { ...attemptA, answers: attemptA.answers.map((answer, index) =>
    index === 0 ? { ...answer, selectedOption: 1 } : answer), correctCount: 1 };
  const duplicate = () => api(first, attemptsPath, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Progress-Account': a.id },
    body: JSON.stringify(changed),
  });
  for (const response of await Promise.all([duplicate(), duplicate()])) {
    assert.deepEqual(response, { status: 200, body: { attempt: attemptA } });
  }
  assert.deepEqual(await api(first, listPath), { status: 200, body: { attempts: [attemptA] } });
  console.log(`PASS A saves 2/4 via Gateway; ${control ? 'real Progress restart' : 'injected save failure'} retries the same frozen payload; duplicate writes keep one original`);

  const second = await openProfile();
  assert.equal((await account(second, emailA, false)).id, a.id);
  assert.equal(await second.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(prefsKey)})||'{}').quizResults?.length ?? 0`), 0);
  await go(second, '/progress');
  await click(second, `${history} ${byId(attemptA.id, '/progress/attempts')}`);
  await second.wait(`document.querySelector('.quiz-result-summary strong')?.textContent === '50%'`, 'account review in a new profile');
  const review = await second.evaluate(`[...document.querySelectorAll('.answer-review')].map(item => ({
    id: item.dataset.questionId, state: item.dataset.answerState, prompt: item.querySelector('h3').textContent,
    choices: [...item.querySelectorAll('.answer-choices dd')].map(dd => dd.textContent),
    explanation: item.querySelector('.answer-explanation').textContent,
  }))`);
  const label = (question, option) => `${'ABCD'[option]}. ${question.options[option]}`;
  assert.deepEqual(review, questions.map((question, index) => ({
    id: question.id, state: ['correct', 'correct', 'incorrect', 'skipped'][index], prompt: question.prompt,
    choices: [answers[index] === null ? 'Chưa trả lời' : label(question, answers[index]), label(question, question.answer)],
    explanation: 'Giải thích: ' + question.explanation,
  })));
  console.log('PASS same account in a new profile reopens the ordered questions, choices, answers and explanations from Tiến độ');

  await logout(second);
  assert.equal((await api(second, listPath)).status, 401);
  const b = await account(second, emailB, true);
  assert.notEqual(b.id, a.id);
  await answerQuiz(second, [0, 1, 2, 3]);
  mark = second.responses.length;
  await click(second, 'dialog[open] .modal-actions .primary');
  const attemptB = (await responseSince(second, mark, 'POST', attemptsPath, 201)).value.attempt;
  assert.equal(attemptB.correctCount, 4);
  await second.wait(exists('.quiz-result-score'), 'B result');
  await go(second, '/progress');
  await second.wait(exists(`${history} ${byId(attemptB.id, '/progress/attempts')}`), 'B account result');
  assert.equal(await second.evaluate(exists(byId(attemptA.id, '/progress/attempts'))), false);
  assert.equal((await api(second, `${attemptsPath}/${attemptA.id}`)).status, 404);
  assert.deepEqual((await api(second, listPath)).body.attempts.map(attempt => attempt.id), [attemptB.id]);
  assert.equal((await api(second, listPath, { headers: { 'X-Progress-Account': a.id } })).status, 409);
  console.log('PASS switching to B in the same profile isolates B history; A detail is 404 and stale account is 409');

  if (control) {
    await requestService('stop', 'auth');
    const outage = await waitStatus(second, listPath, 503);
    assert.equal(outage.error.code, 'AUTH_UNAVAILABLE');
    await click(second, '.sidebar nav a[href="/"]');
    await click(second, '.sidebar nav a[href="/progress"]');
    await second.wait(`${q(`${history} [role=alert]`)}?.textContent.includes(${JSON.stringify(outage.error.message)})`, 'account history Auth failure');
    await requestService('start', 'auth');
    await waitStatus(second, listPath, 200);
    await clickText(second, `${history} button`, 'Thử lại');
    await second.wait(exists(`${history} ${byId(attemptB.id, '/progress/attempts')}`), 'B history after Auth restart');
    console.log('PASS real Auth outage returns AUTH_UNAVAILABLE and the same page retries after Auth restart');
  }

  await logout(second);
  assert.equal((await api(second, listPath)).status, 401);
  await answerQuiz(second, [0, null, null, null]);
  mark = second.responses.length;
  await click(second, 'dialog[open] .modal-actions .primary');
  await second.wait(`location.pathname.startsWith('/quiz/results/') && document.querySelector('.quiz-result-score h2')?.textContent === '1/4 câu đúng'`, 'guest local result');
  const guestId = await second.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(prefsKey)})).quizResults[0].id`);
  assert.ok(!second.responses.slice(mark).some(response => response.method === 'POST' && new URL(response.url).pathname === attemptsPath));
  await go(second, '/progress');
  await click(second, byId(guestId, '/quiz/results'));
  await second.wait(`document.querySelector('.quiz-result-score h2')?.textContent === '1/4 câu đúng'`, 'guest result from local history');
  console.log('PASS logout returns to guest who can submit k1 locally and reopen it from Tiến độ');
} finally {
  for (const { browserContextId, page } of profiles) {
    await browser.send('Target.disposeBrowserContext', { browserContextId });
    page?.socket.close();
  }
  browser.socket.close();
}
