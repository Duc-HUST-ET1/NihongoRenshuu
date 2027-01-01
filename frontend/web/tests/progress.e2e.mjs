// Use temporary Auth and Progress databases. See frontend/web/README.md for ports.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CdpConnection, fixMixedPractice, waitFor } from './browser-cdp.mjs';
import { mockExam, mockQuestions } from '../src/mock.ts';

const web = new URL(process.env.WEB_TEST_URL || 'http://localhost:5173');
const cdp = new URL(process.env.BROWSER_CDP_URL || 'http://127.0.0.1:9230');
const control = process.env.PROGRESS_E2E_CONTROL_DIR;
const migratedFixturePath = process.env.PROGRESS_E2E_MIGRATED_FIXTURE;
const attemptsPath = '/api/progress/attempts';
const listPath = attemptsPath + '?lessonId=k1';
const history = '[aria-labelledby="account-progress-heading"]';
const historyType = '#account-progress-type';
const historyLesson = '#account-progress-lesson';
const mixedQuizPath = '/quiz?practice=n5-mixed';
const mixedApiPath = '/api/practice/n5-mixed';
const form = '[data-part=auth-form] form';
const prefsKey = 'kotoba-prototype-v1';
const mockDraftKey = 'kotoba-mock-draft-v1';
const answers = [0, 1, 0, null];
const mixedChoices = [0, 1, 0, 3, 1, null];
const password = 'Local Progress test phrase';
const mixedQuestions = JSON.parse(await readFile(new URL('../../../shared/api-contracts/practice-n5-mixed/questions.json', import.meta.url), 'utf8'));
const fixtures = new Map(await Promise.all(['k1', 'r1', 'l1'].map(async id => {
  const directory = new URL(`../../../shared/api-contracts/${id === 'l1' ? 'listening' : 'learning'}-${id}/`, import.meta.url);
  const load = async file => JSON.parse(await readFile(new URL(file, directory), 'utf8'));
  return [id, { lesson: await load('lesson.json'), questions: await load('questions.json') }];
})));
const profiles = [];
const blockedFonts = ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*'];
const byId = (id, prefix, search = '') => `a[href="${prefix}/${id}${search}"]`;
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
  await page.send('Network.setBlockedURLs', { urls: blockedFonts });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: fixMixedPractice(mixedQuestions) });
  return page;
}

async function go(page, path) {
  const url = new URL(path, web).href;
  const alreadyThere = await page.evaluate(`location.href === ${JSON.stringify(url)}`);
  await page.evaluate("document.documentElement.dataset.qaLeaving = '1'");
  if (alreadyThere) await page.send('Page.reload', { ignoreCache: true });
  else await page.send('Page.navigate', { url });
  await page.wait(`document.documentElement && !document.documentElement.dataset.qaLeaving
    && location.pathname+location.search === ${JSON.stringify(path)}
    && !!document.querySelector('#main-content') && !document.querySelector('[data-part=page-loading]')`, path);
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

async function responseSince(page, mark, method, path, ...statuses) {
  const url = new URL(path, web).href;
  const response = await waitFor(() => page.responses.slice(mark).find(entry =>
    entry.method === method && entry.url === url && page.finished.has(entry.requestId)), `${method} ${url}`);
  assert.ok(statuses.includes(response.status), `${path} returned ${response.status}, expected ${statuses.join(' or ')}`);
  const { body, base64Encoded } = await page.send('Network.getResponseBody', { requestId: response.requestId });
  return { requestId: response.requestId, value: JSON.parse(base64Encoded ? Buffer.from(body, 'base64') : body) };
}

async function account(page, email, register) {
  await go(page, '/auth');
  await page.wait(exists(`${form} input[name=email]`), 'guest auth form');
  if (register) await clickText(page, '[data-part=auth-form] button[type=button]', 'Đăng ký');
  const fields = { email, password, ...(register ? { name: email.startsWith('progress-a-') ? 'Người học A' : 'Người học B' } : {}) };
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
  await page.wait(`document.querySelector('[data-part=auth-account]')?.textContent.includes(${JSON.stringify(email)})`, 'signed-in account');
  return response.value.user;
}

async function logout(page) {
  await go(page, '/auth');
  const mark = page.responses.length;
  await clickText(page, '[data-part=auth-account] button', 'Đăng xuất');
  assert.deepEqual((await responseSince(page, mark, 'POST', '/api/auth/logout', 200)).value, { user: null });
  await page.wait(exists(`${form} input[name=email]`), 'guest auth after logout');
}

async function answerQuiz(page, choices, lessonId = 'k1') {
  await go(page, `/quiz?lessonId=${lessonId}`);
  await answerQuestions(page, fixtures.get(lessonId).questions, choices);
}

async function answerQuestions(page, questions, choices) {
  await chooseAnswers(page, questions, choices);
  await click(page, '[data-part=quiz-top] > button');
  await page.wait(exists('[role=dialog] [data-variant=default]'), 'submit dialog');
}

async function chooseAnswers(page, questions, choices) {
  assert.equal(choices.length, questions.length);
  for (const [idx, choice] of choices.entries()) {
    const id = questions[idx].id;
    await page.wait(`${q('[data-part=quiz-answer-options] input')}?.name.endsWith(${JSON.stringify(id)})`, id);
    assert.equal(await page.evaluate(exists('[data-part=quiz-answer-options] input:checked')), false);
    if (choice !== null) await click(page, `[data-part=quiz-answer-options] input[value="${choice}"]`);
    if (idx < choices.length - 1) await click(page, '[data-part=quiz-step-controls] [data-variant=default]');
  }
}

async function submitLesson(page, lessonId, choices) {
  const { lesson, questions } = fixtures.get(lessonId);
  await answerQuiz(page, choices, lessonId);
  const attempt = await submitAccountAttempt(page);
  assert.equal(attempt.lessonId, lessonId);
  assert.equal(attempt.lessonTitle, lesson.title);
  assert.deepEqual(attempt.questions, questions);
  assert.deepEqual(attempt.answers.map(answer => answer.selectedOption), choices);
  assert.deepEqual([attempt.correctCount, attempt.totalCount], [1, 3]);
  assert.equal(attempt.passage, lesson.passage);
  assert.deepEqual(attempt.listening, lesson.listening);
  return attempt;
}

async function submitAccountAttempt(page) {
  const mark = page.responses.length;
  await click(page, '[role=dialog] [data-variant=default]');
  return readAccountSave(page, mark);
}

async function readAccountSave(page, mark) {
  const { value: { attempt } } = await responseSince(page, mark, 'POST', attemptsPath, 201);
  await page.wait(exists('[data-part=quiz-result-summary]'), `account result ${attempt.id}`);
  assert.equal(await page.evaluate('location.pathname'), `/progress/attempts/${attempt.id}`);
  return attempt;
}

async function reviewFromProgress(page, attempt, choices, title = `Luyện bài: ${fixtures.get(attempt.lessonId).lesson.title}`) {
  const { questions, correctCount, totalCount } = attempt;
  const score = `${correctCount}/${totalCount} câu đúng`;
  const percentage = `${Math.round(correctCount / totalCount * 100)}%`;
  const selector = attempt.type === 'mixed' && attempt.retrySkill ? 'h4' : 'h3';
  const row = `${history} [data-result-id="${attempt.id}"]`;
  await go(page, '/progress');
  await page.wait(exists(row), `${attempt.id} in account history`);
  assert.equal(await page.evaluate(`${q(`${row} ${selector}`)}.textContent`), title);
  assert.ok((await page.evaluate(`${q(row + ' p')}.textContent`)).includes(score));
  await click(page, `${history} ${byId(attempt.id, '/progress/attempts')}`);
  await page.wait(`${q('[data-part=quiz-result-summary] strong')}?.textContent === ${JSON.stringify(percentage)}`, `${attempt.id} review in a new profile`);
  assert.equal(await page.evaluate(`${q('[data-part=quiz-result-score] h2')}.textContent`), score);
  const review = await page.evaluate(`[...document.querySelectorAll('[data-part=answer-review]')].map(item => ({
    id: item.dataset.questionId, state: item.dataset.answerState, prompt: item.querySelector('h3').textContent,
    choices: [...item.querySelectorAll('[data-part=answer-choices] dd')].map(dd => dd.textContent),
    explanation: item.querySelector('[data-part=answer-explanation]').textContent,
  }))`);
  const label = (question, option) => `${'ABCD'[option]}. ${question.options[option]}`;
  assert.deepEqual(review, questions.map((question, index) => {
    const choice = choices[index];
    return {
      id: question.id, state: choice === null ? 'skipped' : choice === question.answer ? 'correct' : 'incorrect',
      prompt: question.prompt, choices: [choice === null ? 'Chưa trả lời' : label(question, choice), label(question, question.answer)],
      explanation: 'Giải thích: ' + question.explanation,
    };
  }));
}

async function verifyListeningReview(page, listening) {
  const audio = q('[data-part=quiz-result-page] [data-part=listening-player] audio');
  assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('[data-part=quiz-result-page] [data-part=listening-transcript] > div')]
    .map(line => ({ speaker: line.querySelector('dt').textContent, text: line.querySelector('dd').textContent }))`), listening.transcript);
  await page.wait(`${audio}?.duration > 0`, 'saved listening recording');
  assert.equal(await page.evaluate(`${audio}.getAttribute('src')`), listening.audioPath);
  await clickText(page, '[data-part=quiz-result-page] [data-part=listening-player] button', 'Phát');
  await page.wait(`${audio}.currentTime > 0.2 && !${audio}.paused`, 'saved listening recording playback');
}

function assertMixedAttempt(attempt, questions, choices, correctCount, relation = {}) {
  assert.equal(attempt.type, 'mixed');
  assert.equal(attempt.level, 'N5');
  assert.equal(Object.hasOwn(attempt, 'lessonId'), false);
  assert.deepEqual([attempt.retrySkill, attempt.missedRetryOf], [relation.skill, relation.parentId]);
  assert.deepEqual(attempt.questions, questions);
  assert.deepEqual(attempt.answers, questions.map((question, index) => ({ questionId: question.id, selectedOption: choices[index] })));
  assert.deepEqual([attempt.correctCount, attempt.totalCount], [correctCount, questions.length]);
}

function skillLink(skill) {
  return `[data-part=skill-retry-link][aria-label="Luyện lại ${skill} (1 câu)"]`;
}

async function assertMixedGroup(page, parent, children, search = '') {
  const parentRow = `${history} > ul > li[data-result-id="${parent.id}"]`;
  await page.wait(exists(parentRow), 'mixed parent in account history');
  const childRows = `${parentRow} > ul > li`;
  assert.deepEqual(await page.evaluate(`[...document.querySelectorAll(${JSON.stringify(childRows)})]
    .map(row => row.dataset.resultId)`), children.map(child => child.id));
  for (const { id } of [parent, ...children]) {
    const selector = `${history} ${byId(id, '/progress/attempts', search)}`;
    assert.equal(await page.evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`), 1);
  }
}

function readMockDraft(page) {
  return page.evaluate(`JSON.parse(sessionStorage.getItem(${JSON.stringify(mockDraftKey)}))`);
}

async function startMock(page, section) {
  await go(page, '/mock');
  if (section) {
    const mode = `[data-part=mock-modes] button:nth-child(${mockExam.sections.findIndex(item => item.id === section.id) + 2})`;
    await click(page, mode);
    assert.equal(await page.evaluate(`${q(mode)}.getAttribute('aria-pressed')`), 'true');
  }
  await click(page, '[data-part=mock-config-bottom] button');
  await page.wait(exists('[data-part=mock-exam-toolbar]'), 'active mock exam');
  return readMockDraft(page);
}

// Advance the browser's clock while leaving the real interval and network active.
async function setMockTime(page, timestamp) {
  await page.evaluate(`(() => {
    const BrowserDate = Date;
    const now = ${JSON.stringify(timestamp)};
    window.Date = new Proxy(BrowserDate, {
      get: (target, name) => name === 'now' ? () => now : Reflect.get(target, name),
      construct: (target, args) => new target(...(args.length ? args : [now])),
    });
  })()`);
}

function assertMockAttempt(attempt, sections, choices, reason) {
  const scope = sections.length === 1 ? 'section' : 'all';
  const durationSeconds = sections.reduce((total, section) => total + section.durationSeconds, 0);
  const ids = sections.flatMap(section => section.questionIds);
  const questions = ids.map(id => mockQuestions.find(question => question.id === id));
  assert.deepEqual(attempt.exam, { id: mockExam.id, title: mockExam.title, scope, durationSeconds, sections });
  assert.deepEqual(attempt.questionIds, ids);
  assert.deepEqual(attempt.questions, questions);
  assert.deepEqual(attempt.answers, ids.map((questionId, index) => ({ questionId, selectedOption: choices[index] })));
  assert.equal(attempt.type, 'mock');
  assert.equal(attempt.level, 'N5');
  assert.equal(attempt.completionReason, reason);
  assert.equal(Object.hasOwn(attempt, 'lessonId'), false);
  assert.equal(attempt.totalCount, ids.length);
  assert.equal(attempt.correctCount, questions.filter((question, index) => question.answer === choices[index]).length);
}

async function verifyMockBreakdown(page, expected) {
  const sections = await page.evaluate(`[...document.querySelectorAll('[data-part=mock-section-results] [data-section-id]')]
    .map(section => [section.dataset.sectionId, section.querySelector('strong').textContent, section.querySelector('span').textContent])`);
  assert.deepEqual(sections, expected);
}

async function api(page, path, options = {}) {
  return page.evaluate(`fetch(${JSON.stringify(path)}, ${JSON.stringify(options)}).then(async response =>
    ({ status: response.status, body: await response.json() }))`);
}

async function requestService(action, service) {
  await writeFile(join(control, `${action}-${service}`), '', { flag: 'wx' });
}

// The name of a stopped container can fail at once or hang in DNS, so Gateway answers 502 or 504.
async function waitStopped(page, path) {
  const body = await waitFor(async () => {
    const response = await api(page, path);
    return [502, 504].includes(response.status) && response.body;
  }, `${path} to fail while its service is stopped`);
  assert.match(body.error.code, /^UPSTREAM_(UNAVAILABLE|TIMEOUT)$/);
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

async function selectHistoryValue(page, selector, value) {
  await page.wait(exists(selector), selector);
  await page.evaluate(`(() => {
    const select = ${q(selector)};
    select.value = ${JSON.stringify(value)};
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
}

async function expectHistoryRows(page, results) {
  const selector = `${history} [data-result-id]`;
  const ids = results.map(result => result.id).sort();
  await page.wait(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(selector)})]
    .map(row => row.dataset.resultId).sort()) === ${JSON.stringify(JSON.stringify(ids))}`, `history has ${ids.length} expected attempt links`);
}

async function pressKey(page, key, windowsVirtualKeyCode) {
  const params = { key, code: key, windowsVirtualKeyCode };
  await page.send('Input.dispatchKeyEvent', { ...params, type: 'keyDown' });
  await page.send('Input.dispatchKeyEvent', { ...params, type: 'keyUp' });
}

async function verifyHistoryFilters(page, { emailB, b, attemptB, attemptA, mixed, vocabulary, grammar }) {
  const lessonSearch = '?type=lesson&lessonId=k1';
  const mixedSearch = '?type=mixed';
  const mockSearch = '?type=mock';
  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: false });
  await go(page, '/progress');
  const { body: { attempts: all } } = await api(page, attemptsPath);
  const lessons = all.filter(attempt => attempt.type === 'lesson');
  const mixedResults = all.filter(attempt => attempt.type === 'mixed');
  const mocks = all.filter(attempt => attempt.type === 'mock');
  assert.deepEqual([lessons.length, mixedResults.length, mocks.length], [3, 4, 2]);
  await expectHistoryRows(page, all);
  assert.deepEqual(await page.evaluate(`[...${q(historyType)}.options].map(option => option.text)`), [
    'Tất cả', 'Luyện theo bài', 'Luyện tổng hợp N5', 'Thi thử',
  ]);

  await page.evaluate(`${q(historyType)}.focus()`);
  let mark = page.responses.length;
  await pressKey(page, 'ArrowDown', 40);
  await page.wait(`${q(historyType)}?.value === 'lesson' && ${exists(historyLesson)}`, 'lesson type selected by keyboard');
  await responseSince(page, mark, 'GET', `${attemptsPath}?type=lesson`, 200);
  await expectHistoryRows(page, lessons);
  assert.equal(await page.evaluate(`document.activeElement.id`), 'account-progress-type');
  await pressKey(page, 'Tab', 9);
  assert.equal(await page.evaluate(`document.activeElement.id`), 'account-progress-lesson');
  mark = page.responses.length;
  await pressKey(page, 'ArrowDown', 40);
  await page.wait(`location.search === ${JSON.stringify(lessonSearch)}`, 'k1 selected by keyboard');
  await responseSince(page, mark, 'GET', attemptsPath + lessonSearch, 200);
  await expectHistoryRows(page, [attemptA]);
  assert.ok(await page.evaluate(`document.documentElement.scrollWidth <= 320
    && [${q(historyType)}, ${q(historyLesson)}].every(control => {
      const bounds = control.getBoundingClientRect();
      return bounds.left >= 0 && bounds.right <= 320;
    })`));
  console.log('PASS at 320px keyboard selects lesson then k1, controls fit, and Gateway returns the current filter');

  await go(page, '/progress' + lessonSearch);
  await expectHistoryRows(page, [attemptA]);
  assert.equal(await page.evaluate(`${q(historyLesson)}.value`), 'k1');
  await click(page, `${history} ${byId(attemptA.id, '/progress/attempts', lessonSearch)}`);
  const filteredDetail = `/progress/attempts/${attemptA.id}${lessonSearch}`;
  await go(page, filteredDetail);
  await page.wait(exists('[data-part=quiz-result-summary]'), 'reloaded filtered detail');
  await click(page, `[data-part=result-actions] a[href="/progress${lessonSearch}"]`);
  await expectHistoryRows(page, [attemptA]);
  assert.equal(await page.evaluate(`location.search`), lessonSearch);

  await selectHistoryValue(page, historyLesson, 'k2');
  await page.wait(`${q(`${history} [data-part=empty-state]`)}?.textContent.includes('Không có kết quả phù hợp với bộ lọc.')`, 'empty filtered lesson');
  await selectHistoryValue(page, historyType, 'mixed');
  await expectHistoryRows(page, mixedResults);
  await assertMixedGroup(page, mixed, [grammar, vocabulary], mixedSearch);
  for (const [attempt, score] of [[mixed, '4/6'], [grammar, '1/1'], [vocabulary, '1/1']]) {
    await click(page, `${history} ${byId(attempt.id, '/progress/attempts', mixedSearch)}`);
    await page.wait(`${q('[data-part=quiz-result-score] h2')}?.textContent === ${JSON.stringify(`${score} câu đúng`)}`, 'filtered mixed review score');
    await click(page, `[data-part=result-actions] a[href="/progress${mixedSearch}"]`);
    await expectHistoryRows(page, mixedResults);
  }
  console.log('PASS mixed filter keeps both linked children with one detail link each, and filtered reload/back and empty state work');

  await selectHistoryValue(page, historyType, '');
  await expectHistoryRows(page, all);
  assert.equal(await page.evaluate(`location.search`), '');
  await page.evaluate(`(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, options) => {
      if (input === ${JSON.stringify(attemptsPath + mixedSearch)}) {
        const reply = await original(input, { ...options, signal: undefined });
        await new Promise(resolve => { window.releaseOldFilter = resolve; });
        return reply;
      }
      if (input === ${JSON.stringify(attemptsPath + mockSearch)} && !window.mockFilterRecovered) {
        return new Response(JSON.stringify({error: {code: 'UPSTREAM_UNAVAILABLE', message: 'Không thể tải kết quả thử nghiệm.'}}), {
          status: 503, headers: {'Content-Type': 'application/json'},
        });
      }
      return original(input, options);
    };
  })()`);
  await selectHistoryValue(page, historyType, 'mixed');
  await page.wait(`typeof window.releaseOldFilter === 'function' && ${exists(`${history} [role="status"]`)}`, 'delayed mixed result and loading status');
  assert.equal(await page.evaluate(`document.querySelectorAll(${JSON.stringify(`${history} [data-result-id]`)}).length`), 0);
  await selectHistoryValue(page, historyType, 'mock');
  await page.wait(`${q(`${history} [role="alert"]`)}?.textContent.includes('Không thể tải kết quả thử nghiệm')`, 'mock filter error');
  assert.equal(await page.evaluate(`location.search`), mockSearch);
  await page.evaluate('window.mockFilterRecovered = true');
  mark = page.responses.length;
  await clickText(page, `${history} button`, 'Thử lại');
  await responseSince(page, mark, 'GET', attemptsPath + mockSearch, 200);
  await expectHistoryRows(page, mocks);
  await page.evaluate('window.releaseOldFilter(); new Promise(resolve => setTimeout(resolve, 100))');
  await expectHistoryRows(page, mocks);
  assert.equal(await page.evaluate(`${q(historyType)}.value`), 'mock');
  console.log('PASS retry retains mock filter, the delayed response for the old filter cannot replace it, and all restores the list');

  await logout(page);
  await go(page, '/progress' + lessonSearch);
  assert.equal(await page.evaluate(exists(historyType)), false);
  await page.wait(exists('[data-part=quiz-history-row] a[href^="/quiz/results/"]'), 'guest device history after logout');
  assert.equal((await account(page, emailB, false)).id, b.id);
  await go(page, '/progress' + lessonSearch);
  await expectHistoryRows(page, [attemptB]);
  assert.equal(await page.evaluate(`${q(historyLesson)}.value`), 'k1');
  console.log('PASS B sees only the B k1 result with the same filter, while guest device history remains accessible');
}

async function verifyAccountMocks(first, second, { a, b, emailA, emailB, attemptB }) {
  const [language, reading, conversation] = mockExam.sections;
  const fullChoices = mockQuestions.map((question, index) => {
    if ([0, 3, 4, 7].includes(index)) return question.answer;
    if ([2, 5].includes(index)) return null;
    return (question.answer + 1) % question.options.length;
  });
  const draft = await startMock(first);
  assert.equal(draft.accountId, a.id);
  await chooseAnswers(first, mockQuestions, fullChoices);
  await click(first, '[data-part=mock-exam-toolbar] button');
  const restore = await injectSaveFailure(first);
  let mark = first.responses.length;
  await click(first, '[role=dialog] [data-variant=default]');
  const failed = await responseSince(first, mark, 'POST', attemptsPath, 502);
  const frozen = JSON.parse((await first.send('Network.getRequestPostData', { requestId: failed.requestId })).postData);
  assertMockAttempt(frozen, mockExam.sections, fullChoices, 'manual');
  assert.equal(frozen.id, draft.attempt.id);
  await first.wait(`${q('[data-part=mock-save-status]')}?.textContent.includes('Chưa lưu được kết quả')`, 'frozen mock save error');
  await restore();

  await logout(first);
  assert.equal((await account(first, emailB, false)).id, b.id);
  mark = first.responses.length;
  await go(first, '/mock');
  await first.wait(`${q('[data-part=mock-draft-owner]')}?.textContent.includes('Lượt này thuộc tài khoản khác')`, 'mock draft ownership screen');
  assert.equal(await first.evaluate(exists('[data-part=mock-save-status] button')), false);
  assert.equal(await first.evaluate(exists('[data-part=quiz-answer-options]')), false);
  assert.deepEqual(await api(first, attemptsPath), { status: 200, body: { attempts: [attemptB] } });
  assert.equal((await readMockDraft(first)).attempt.id, draft.attempt.id);
  assert.ok(!first.responses.slice(mark).some(response => response.method === 'POST' && new URL(response.url).pathname === attemptsPath));

  await logout(first);
  assert.equal((await account(first, emailA, false)).id, a.id);
  await go(first, '/mock');
  await first.wait(`${q('[data-part=mock-save-status]')}?.textContent.includes('Chưa lưu được kết quả')`, 'restored frozen mock');
  await setMockTime(first, draft.deadline + 1000);
  mark = first.responses.length;
  await clickText(first, '[data-part=mock-save-status] button', 'Thử lại');
  const manual = await readAccountSave(first, mark);
  assert.deepEqual(manual, frozen);
  assert.equal(await readMockDraft(first), null);
  const duplicate = await api(first, attemptsPath, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(frozen),
  });
  assert.deepEqual(duplicate, { status: 200, body: { attempt: manual } });
  assert.equal((await api(first, attemptsPath)).body.attempts.filter(item => item.id === manual.id).length, 1);
  console.log('PASS manual mock survives failed save, account switch, reload and elapsed deadline, with an identical successful retry and one row');

  const readingDraft = await startMock(first, reading);
  const readingQuestions = mockQuestions.filter(question => reading.questionIds.includes(question.id));
  const readingChoices = [readingQuestions[0].answer, null, null];
  await chooseAnswers(first, readingQuestions, readingChoices);
  await click(first, '[data-part=mock-exam-toolbar] button');
  mark = first.responses.length;
  await setMockTime(first, readingDraft.deadline + 1000);
  const timed = await readAccountSave(first, mark);
  assert.equal(timed.id, readingDraft.attempt.id);
  assertMockAttempt(timed, [reading], readingChoices, 'timeout');
  assert.ok(Date.parse(timed.submittedAt) >= readingDraft.deadline);
  const writes = first.responses.slice(mark).filter(response => response.method === 'POST' && new URL(response.url).pathname === attemptsPath);
  assert.equal(writes.length, 1);
  assert.ok((await first.evaluate(`${q('[data-part=mock-completion-note]')}.textContent`)).includes('Đã tự nộp khi hết giờ'));
  console.log('PASS reading section auto-submits on the controlled clock while the manual dialog is open, with two skipped questions and one write');

  for (const attempt of [manual, timed]) {
    assert.equal((await api(second, `${attemptsPath}/${attempt.id}`)).status, 404);
  }
  assert.deepEqual(await api(second, attemptsPath), { status: 200, body: { attempts: [attemptB] } });
  await logout(second);
  assert.equal((await account(second, emailA, false)).id, a.id);
  await reviewFromProgress(second, manual, fullChoices, `Thi thử · ${mockExam.title} · Toàn đề mẫu`);
  await verifyMockBreakdown(second, [
    [language.id, '2/4 câu đúng', '1 sai · 1 bỏ qua'],
    [reading.id, '1/3 câu đúng', '1 sai · 1 bỏ qua'],
    [conversation.id, '1/2 câu đúng', '1 sai · 0 bỏ qua'],
  ]);
  await reviewFromProgress(second, timed, readingChoices, `Thi thử · ${mockExam.title} · ${reading.title}`);
  await verifyMockBreakdown(second, [[reading.id, '1/3 câu đúng', '0 sai · 2 bỏ qua']]);
  assert.ok((await second.evaluate(`${q('[data-part=mock-completion-note]')}.textContent`)).includes('Đã tự nộp khi hết giờ'));
  await go(second, `/progress/attempts/${manual.id}`);
  await clickText(second, '[data-part=result-actions] button', 'Làm lại');
  await second.wait(exists('[data-part=mock-exam-toolbar]'), 'account mock replay');
  const replay = await readMockDraft(second);
  assert.equal(replay.accountId, a.id);
  assert.equal(replay.retryId, manual.id);
  assert.notEqual(replay.attempt.id, manual.id);
  assert.deepEqual(replay.attempt.exam, manual.exam);
  assert.deepEqual(replay.attempt.questions, manual.questions);
  assert.deepEqual(replay.answers, Array(9).fill(null));
  const remaining = await second.evaluate(`${replay.deadline} - Date.now()`);
  assert.ok(remaining >= 890_000 && remaining <= 900_000, 'new 15-minute deadline');
  console.log('PASS a second profile reviews both mock results and starts the saved nine-question replay with clean choices, a new ID and timer');

  await logout(first);
  const guestDraft = await startMock(first, conversation);
  await chooseAnswers(first, guestDraft.attempt.questions, [2, null]);
  await go(first, '/mock');
  await first.wait(exists('[data-part=mock-exam-toolbar]'), 'restored guest mock draft');
  assert.deepEqual(await readMockDraft(first), { ...guestDraft, answers: [2, null], index: 1 });
  mark = first.responses.length;
  await click(first, '[data-part=mock-exam-toolbar] button');
  await click(first, '[role=dialog] [data-variant=default]');
  await first.wait(`location.pathname.startsWith('/quiz/results/') && ${q('[data-part=quiz-result-score] h2')}?.textContent === '1/2 câu đúng'`, 'guest mock result');
  const local = await first.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(prefsKey)})).quizResults.find(attempt => attempt.id === ${JSON.stringify(guestDraft.attempt.id)})`);
  assertMockAttempt(local, [conversation], [2, null], 'manual');
  assert.ok(!first.responses.slice(mark).some(response => response.method === 'POST' && new URL(response.url).pathname === attemptsPath));
  console.log('PASS a guest restores a mock draft after reload and saves the result on the device');
}

try {
  const emailA = `progress-a-${randomUUID()}@example.test`;
  const emailB = `progress-b-${randomUUID()}@example.test`;
  const first = await openProfile();
  if (migratedFixturePath) {
    const { email, attempts, mixed: migratedMixed } = JSON.parse(await readFile(migratedFixturePath, 'utf8'));
    assert.deepEqual(attempts.map(attempt => attempt.lessonId), ['k1', 'r1', 'l1']);
    await account(first, email, false);
    for (const attempt of attempts) {
      await reviewFromProgress(first, attempt, attempt.answers.map(answer => answer.selectedOption));
      if (attempt.passage) assert.equal(await first.evaluate(`${q('[data-part=reading-passage-text]')}.textContent`), attempt.passage);
      if (attempt.listening) await verifyListeningReview(first, attempt.listening);
    }
    if (migratedMixed) {
      const [parent, vocabulary, grammar] = migratedMixed;
      await go(first, '/progress');
      await assertMixedGroup(first, parent, [grammar, vocabulary]);
      await reviewFromProgress(first, parent, mixedChoices, 'Luyện tổng hợp N5');
      await reviewFromProgress(first, vocabulary, [2], 'Luyện lại · Từ vựng');
      await reviewFromProgress(first, grammar, [2], 'Luyện lại · Ngữ pháp');
      console.log('PASS the migrated mixed 4/6 result and both grouped 1/1 children reopen with their original reviews');
    }
    await logout(first);
    console.log('PASS migrated k1, r1 and l1 open in the browser with original scores and content, including audio playback');
  }
  const a = await account(first, emailA, true);
  await answerQuiz(first, answers);

  let restore;
  if (control) {
    await requestService('stop', 'progress');
    await waitStopped(first, listPath);
    restore = async () => {
      await requestService('start', 'progress');
      assert.deepEqual(await waitStatus(first, listPath, 200), { attempts: [] });
    };
  } else restore = await injectSaveFailure(first);
  let mark = first.responses.length;
  await click(first, '[role=dialog] [data-variant=default]');
  const failed = await responseSince(first, mark, 'POST', attemptsPath, 502, ...(control ? [504] : []));
  const originalBody = JSON.parse((await first.send('Network.getRequestPostData', { requestId: failed.requestId })).postData);
  await first.wait(`document.querySelector('[role=dialog] [role="alert"]')?.textContent.includes('Chưa lưu')`, 'unsaved attempt');
  await restore();

  mark = first.responses.length;
  await clickText(first, '[role=dialog] button', 'Thử lại');
  const created = await responseSince(first, mark, 'POST', attemptsPath, 201);
  assert.deepEqual(JSON.parse((await first.send('Network.getRequestPostData', { requestId: created.requestId })).postData), originalBody);
  const attemptA = created.value.attempt;
  assert.equal(attemptA.id, originalBody.id);
  assert.deepEqual([attemptA.correctCount, attemptA.totalCount], [2, 4]);
  assert.deepEqual(attemptA.questions, fixtures.get('k1').questions);
  assert.deepEqual(attemptA.answers.map(answer => answer.selectedOption), answers);
  await first.wait(`document.querySelector('[data-part=quiz-result-summary] strong')?.textContent === '50%'`, '50% result');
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

  const mediaChoices = [0, 0, null];
  const reading = await submitLesson(first, 'r1', mediaChoices);
  const listening = await submitLesson(first, 'l1', mediaChoices);
  await go(first, mixedQuizPath);
  await answerQuestions(first, mixedQuestions, mixedChoices);
  const mixed = await submitAccountAttempt(first);
  assertMixedAttempt(mixed, mixedQuestions, mixedChoices, 4);

  await click(first, skillLink('Từ vựng'));
  await answerQuestions(first, [mixedQuestions[2]], [2]);
  const vocabulary = await submitAccountAttempt(first);
  assertMixedAttempt(vocabulary, [mixedQuestions[2]], [2], 1, { skill: 'vocabulary', parentId: mixed.id });

  await go(first, `/progress/attempts/${mixed.id}`);
  await click(first, skillLink('Ngữ pháp'));
  await answerQuestions(first, [mixedQuestions[5]], [2]);
  const grammar = await submitAccountAttempt(first);
  assertMixedAttempt(grammar, [mixedQuestions[5]], [2], 1, { skill: 'grammar', parentId: mixed.id });

  const repeated = await api(first, attemptsPath, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(grammar),
  });
  assert.deepEqual(repeated, { status: 200, body: { attempt: grammar } });
  assert.deepEqual(await api(first, attemptsPath), { status: 200, body: { attempts: [grammar, vocabulary, mixed, listening, reading, attemptA] } });
  assert.deepEqual(await api(first, listPath), { status: 200, body: { attempts: [attemptA] } });

  const second = await openProfile();
  assert.equal((await account(second, emailA, false)).id, a.id);
  assert.equal(await second.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(prefsKey)})||'{}').quizResults?.length ?? 0`), 0);
  await second.send('Network.setBlockedURLs', { urls: [...blockedFonts, '*/api/lessons*', '*/api/listening*'] });
  await reviewFromProgress(second, attemptA, answers);
  await reviewFromProgress(second, reading, mediaChoices);
  assert.equal(await second.evaluate(`${q('[data-part=quiz-result-page] [data-part=reading-passage-text]')}.textContent`), reading.passage);
  await reviewFromProgress(second, listening, mediaChoices);
  await verifyListeningReview(second, listening.listening);
  console.log('PASS same account reopens k1, r1 and l1 with scores, choices and explanations in a new profile; r1 passage and l1 transcript and audio work with content APIs blocked');

  const missedLink = `[data-part=result-actions] a[href="/quiz?retry=${listening.id}&mode=missed&source=account"]`;
  await click(second, missedLink);
  for (const question of listening.questions.slice(1)) {
    await second.wait(`${q('[data-part=quiz-answer-options] input')}?.name.endsWith(${JSON.stringify(question.id)})`, `${question.id} in saved retry`);
    assert.equal(await second.evaluate(exists('[data-part=quiz-answer-options] input:checked')), false);
    assert.equal(await second.evaluate(`${q('[data-part=listening-player] audio')}.getAttribute('src')`), listening.listening.audioPath);
    if (question.id !== listening.questionIds.at(-1)) await click(second, '[data-part=quiz-step-controls] [data-variant=default]');
  }
  await second.send('Network.setBlockedURLs', { urls: blockedFonts });
  console.log('PASS account listening retry opens only the two missed questions, unselected and with saved audio');

  if (control) {
    await requestService('stop', 'learning');
    await waitStopped(second, mixedApiPath);
  } else {
    await second.send('Network.setBlockedURLs', { urls: [...blockedFonts, `*${mixedApiPath}`] });
  }

  await reviewFromProgress(second, mixed, mixedChoices, 'Luyện tổng hợp N5');
  await reviewFromProgress(second, vocabulary, [2], 'Luyện lại · Từ vựng');
  await reviewFromProgress(second, grammar, [2], 'Luyện lại · Ngữ pháp');
  await go(second, '/progress');
  await assertMixedGroup(second, mixed, [grammar, vocabulary]);
  console.log('PASS A reopens one grouped 4/6 mixed result and both 1/1 skill retries in another profile with Learning unavailable');

  await click(second, `${history} ${byId(mixed.id, '/progress/attempts')}`);
  await click(second, skillLink('Từ vựng'));
  await answerQuestions(second, [mixedQuestions[2]], [2]);
  await go(second, `/progress/attempts/${mixed.id}`);
  await clickText(second, '[data-part=result-actions] button', 'Làm lại');
  const allCorrect = mixedQuestions.map(question => question.answer);
  await answerQuestions(second, mixedQuestions, allCorrect);
  const replay = await submitAccountAttempt(second);
  assertMixedAttempt(replay, mixedQuestions, allCorrect, 6);
  await go(second, '/progress');
  await assertMixedGroup(second, replay, []);
  await assertMixedGroup(second, mixed, [grammar, vocabulary]);
  console.log('PASS skill and six-question replays use the saved snapshot with Learning unavailable, and the new full attempt stays separate');

  if (control) {
    await requestService('start', 'learning');
    assert.deepEqual(await waitStatus(second, mixedApiPath, 200), mixedQuestions);
  } else await second.send('Network.setBlockedURLs', { urls: blockedFonts });

  await logout(second);
  assert.equal((await api(second, listPath)).status, 401);
  const b = await account(second, emailB, true);
  assert.notEqual(b.id, a.id);
  await answerQuiz(second, [0, 1, 2, 3]);
  mark = second.responses.length;
  await click(second, '[role=dialog] [data-variant=default]');
  const attemptB = (await responseSince(second, mark, 'POST', attemptsPath, 201)).value.attempt;
  assert.equal(attemptB.correctCount, 4);
  await second.wait(exists('[data-part=quiz-result-score]'), 'B result');
  await go(second, '/progress');
  await second.wait(exists(`${history} ${byId(attemptB.id, '/progress/attempts')}`), 'B account result');
  for (const attempt of [attemptA, reading, listening, mixed, vocabulary, grammar, replay]) {
    assert.equal(await second.evaluate(exists(byId(attempt.id, '/progress/attempts'))), false);
    assert.equal((await api(second, `${attemptsPath}/${attempt.id}`)).status, 404);
  }
  assert.deepEqual(await api(second, attemptsPath), { status: 200, body: { attempts: [attemptB] } });
  assert.equal((await api(second, listPath, { headers: { 'X-Progress-Account': a.id } })).status, 409);
  console.log('PASS switching to B in the same profile isolates B history; A detail is 404 and stale account is 409');

  if (control) {
    await requestService('stop', 'auth');
    const outage = await waitStatus(second, listPath, 503);
    assert.equal(outage.error.code, 'AUTH_UNAVAILABLE');
    await click(second, '[data-slot=sidebar] nav a[href="/"]');
    await second.wait(`!${exists(history)}`, 'dashboard before returning to Progress');
    await click(second, '[data-slot=sidebar] nav a[href="/progress"]');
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
  await click(second, '[role=dialog] [data-variant=default]');
  await second.wait(`location.pathname.startsWith('/quiz/results/') && document.querySelector('[data-part=quiz-result-score] h2')?.textContent === '1/4 câu đúng'`, 'guest local result');
  const guestId = await second.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(prefsKey)})).quizResults[0].id`);
  assert.ok(!second.responses.slice(mark).some(response => response.method === 'POST' && new URL(response.url).pathname === attemptsPath));
  await go(second, '/progress');
  await click(second, byId(guestId, '/quiz/results'));
  await second.wait(`document.querySelector('[data-part=quiz-result-score] h2')?.textContent === '1/4 câu đúng'`, 'guest result from local history');
  console.log('PASS logout returns to guest who can submit k1 locally and reopen it from Tiến độ');

  await go(second, mixedQuizPath);
  await answerQuestions(second, mixedQuestions, mixedChoices);
  await click(second, '[role=dialog] [data-variant=default]');
  await second.wait(`location.pathname.startsWith('/quiz/results/') && ${q('[data-part=quiz-result-score] h2')}?.textContent === '4/6 câu đúng'`, 'guest mixed result');
  const localMixedId = await second.evaluate('location.pathname.split("/").at(-1)');

  mark = second.responses.length;
  assert.equal((await account(second, emailB, false)).id, b.id);
  await go(second, '/progress');
  await second.wait(exists(`${history} ${byId(attemptB.id, '/progress/attempts')}`), 'account result after signing in with local history');
  assert.equal(await second.evaluate(exists(byId(guestId, '/quiz/results'))), true);
  await click(second, byId(localMixedId, '/quiz/results'));
  await click(second, skillLink('Từ vựng'));
  await answerQuestions(second, [mixedQuestions[2]], [2]);
  await click(second, '[role=dialog] [data-variant=default]');
  await second.wait(`location.pathname.startsWith('/quiz/results/') && ${q('[data-part=quiz-result-score] h2')}?.textContent === '1/1 câu đúng'`, 'device mixed retry while signed in');
  const localRetryId = await second.evaluate('location.pathname.split("/").at(-1)');
  await go(second, '/progress');
  await second.wait(exists(`[data-result-id="${localMixedId}"] [data-part=quiz-history-retries] ${byId(localRetryId, '/quiz/results')}`), 'grouped device-only retry');
  assert.deepEqual(await api(second, attemptsPath), { status: 200, body: { attempts: [attemptB] } });
  assert.ok(!second.responses.slice(mark).some(response => response.method === 'POST' && new URL(response.url).pathname === attemptsPath));
  console.log('PASS signing in preserves device history and a skill retry of a device-only mixed result stays grouped on the device');
  await verifyAccountMocks(first, second, { a, b, emailA, emailB, attemptB });
  await verifyHistoryFilters(second, { emailB, b, attemptB, attemptA, mixed, vocabulary, grammar });
} finally {
  for (const { browserContextId, page } of profiles) {
    await browser.send('Target.disposeBrowserContext', { browserContextId });
    page?.socket.close();
  }
  browser.socket.close();
}
