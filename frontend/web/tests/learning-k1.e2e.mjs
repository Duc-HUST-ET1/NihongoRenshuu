// Requires the Learning and Listening APIs, Vite dev/preview, and a headless Chrome/Brave CDP port.
// Run: node tests/learning-k1.e2e.mjs. Set LEGACY_LISTENING_RESULT_PATH to use a captured Sprint 10 result.
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fixMixedPractice } from './browser-cdp.mjs';

const mixedSample = JSON.parse(await readFile(new URL('../../../shared/api-contracts/practice-n5-mixed/questions.json', import.meta.url), 'utf8'));
const base = process.env.WEB_TEST_URL || 'http://127.0.0.1:5176';
const cdp = process.env.BROWSER_CDP_URL || 'http://127.0.0.1:9230';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
class Connection {
  seq = 0;
  pending = new Map();
  exceptions = [];
  static async open(url) {
    const connection = new Connection();
    connection.ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      connection.ws.addEventListener('open', resolve, { once: true });
      connection.ws.addEventListener('error', reject, { once: true });
    });
    connection.ws.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.method === 'Runtime.exceptionThrown') connection.exceptions.push(message.params);
      const pending = connection.pending.get(message.id);
      if (!pending) return;
      connection.pending.delete(message.id);
      if (message.error) pending.reject(new Error(`${pending.method}: ${JSON.stringify(message.error)}`));
      else pending.resolve(message.result);
    });
    return connection;
  }
  send(method, params = {}) {
    const id = ++this.seq;
    const promise = new Promise((resolve, reject) => this.pending.set(id, { method, resolve, reject }));
    this.ws.send(JSON.stringify({ id, method, params }));
    return promise;
  }
  async evaluate(expression) {
    const response = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  }
  async wait(expression) {
    for (let i = 0; i < 600; i++) {
      try {
        if (await this.evaluate(expression)) return;
      } catch (error) {
        // DevTools can briefly lose the evaluation target during hard navigation.
        if (!error.message.includes('"message":"Inspected target navigated or closed"')) throw error;
      }
      await pause(50);
    }
    throw new Error(`Timed out: ${expression}\n${await this.evaluate('document.body.innerText')}`);
  }
  async click(selector) {
    await this.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  }
  async go(path, rules = {}) {
    if (this.scriptId) await this.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: this.scriptId });
    // Successful requests use the real API. Faults/delays are explicit test-only
    // injection; ignoreAbort simulates transports that still resolve after exit.
    const injection = `(() => {
      const original = window.fetch.bind(window);
      const test = window.__learningTest = {rules: ${JSON.stringify(rules)}, calls: [], listCalls: [], listeningListCalls: []};
      window.fetch = async (input, init) => {
        const { pathname: path, search } = new URL(String(input), location.href);
        const match = /^\\/api\\/(listening\\/)?lessons\\/([^/]+)(\\/questions)?$/.exec(path);
        const isLearningList = path === '/api/lessons';
        const isListeningList = path === '/api/listening/lessons';
        const isMixed = path === '/api/practice/n5-mixed';
        if (!isLearningList && !isListeningList && !isMixed && !match) return original(input, init);
        const [, listening, lessonId, questions] = match ?? [];
        const resource = isLearningList ? 'list' : isListeningList ? 'listeningList' : isMixed ? 'mixed'
          : listening ? questions ? 'listeningQuestions' : 'listeningLesson' : questions ? 'questions' : 'lesson';
        const rule = {...(test.rules[lessonId]?.[resource] ?? test.rules[resource])};
        if (isLearningList) test.listCalls.push(path + search);
        else if (isListeningList) test.listeningListCalls.push(path + search);
        else test.calls.push({path, resource, lessonId});
        if (rule.delay) await new Promise(resolve => setTimeout(resolve, rule.delay));
        if (rule.network) throw new TypeError('Test connection failure');
        if (rule.status) return new Response(rule.raw ?? JSON.stringify(rule.body), {
          status: rule.status, headers: {'Content-Type': rule.contentType || 'application/json'}
        });
        const response = await original(input, rule.ignoreAbort ? {...init, signal: undefined} : init);
        if (!rule.patch && !rule.empty && !rule.append) return response;
        let body = await response.json();
        if (rule.empty) body = [];
        if (rule.patch) Object.assign(rule.patchId ? body.find(item => item.id === rule.patchId)
          : Array.isArray(body) ? body[0] : body, rule.patch);
        if (rule.append) body.push(rule.append);
        return new Response(JSON.stringify(body), {status: response.status, headers: {'Content-Type': 'application/json'}});
      };
    })();`;
    const source = rules.randomMixed ? injection : `${fixMixedPractice(mixedSample)}\n${injection}`;
    const { identifier } = await this.send('Page.addScriptToEvaluateOnNewDocument', { source });
    this.scriptId = identifier;
    const url = new URL(path, base).href;
    const alreadyThere = await this.evaluate(`location.href === ${JSON.stringify(url)}`);
    await this.evaluate(`document.documentElement.dataset.learningLeaving='yes'`);
    if (alreadyThere) await this.send('Page.reload', { ignoreCache: true });
    else await this.send('Page.navigate', { url });
    await this.wait(`document.documentElement && !document.documentElement.dataset.learningLeaving && location.pathname===${JSON.stringify(path.split('?')[0])} && !!document.querySelector('#main-content') && !document.querySelector('[data-part=page-loading]')`);
  }
  async navigate(path) {
    await this.evaluate(`history.pushState(history.state, '', ${JSON.stringify(path)});
      window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));`);
  }
  async screenshot(name) {
    const result = await this.send('Page.captureScreenshot', { format: 'png' });
    const path = `/tmp/learning-k1-${name}.png`;
    await writeFile(path, Buffer.from(result.data, 'base64'));
    return path;
  }
}

const browser = await Connection.open((await (await fetch(`${cdp}/json/version`)).json()).webSocketDebuggerUrl);
const { browserContextId } = await browser.send('Target.createBrowserContext');
const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
const tab = (await (await fetch(`${cdp}/json/list`)).json()).find(item => item.id === targetId);
const page = await Connection.open(tab.webSocketDebuggerUrl);
await page.send('Page.enable');
await page.send('Runtime.enable');
await page.send('Network.enable');
await page.send('Network.setCacheDisabled', { cacheDisabled: true });
// These content/interaction checks should not wait for an external font service.
const blockedFonts = ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*'];
await page.send('Network.setBlockedURLs', { urls: blockedFonts });
await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
const observe = expression => page.evaluate(expression);
const historyCount = () => observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')||'{}').quizResults?.length||0`);
const calls = () => observe(`window.__learningTest.calls.reduce((sum, call) => ({...sum, [call.resource]: (sum[call.resource]||0)+1}), {})`);
const readyQuiz = () => page.wait(`!!document.querySelector('[data-part=quiz-answer-options]')`);
const readyCatalog = () => page.wait(`!!document.querySelector('[data-part=library-page]') && window.__learningTest.listCalls.length>0
  && window.__learningTest.listeningListCalls.length>0 && !document.querySelector('[data-part=library-catalog-status]')`);
const learningCatalogStatus = '[data-part=library-catalog-status][data-catalog="learning"]';
const listeningCatalogStatus = '[data-part=library-catalog-status][data-catalog="listening"]';
const practiceFilter = '[data-part=library-practice-filter] input';
const alert = () => page.wait(`!!document.querySelector('[role=alert]')`);
const retryResource = (resource, id = 'k1') => page.click(`section[aria-label="${resource === 'lesson' ? 'bài học' : 'câu hỏi'} ${id}"] button`);
const clickResultButton = label => observe(`[...document.querySelectorAll('[data-part=result-actions] button')]
  .find(button => button.textContent.trim() === ${JSON.stringify(label)}).click()`);
const cases = [];
const passed = name => { cases.push(name); console.log(`PASS ${name}`); };
try {
  // Real SQLite -> HTTP -> Vite proxy -> lesson -> four questions -> local result.
  await page.go('/library?q=%E6%97%A5&level=N5&skill=Kanji&practice=1');
  await readyCatalog();
  const libraryUrl = await observe('location.pathname+location.search');
  await page.click('[data-part=lesson-card] a[aria-label="Bắt đầu bài 日 — Mặt trời, ngày"]');
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  assert.match(await observe(`document.querySelector('[data-part=detail-panel]').innerText`), /日本語を勉強します。/);
  assert.equal((await calls()).lesson >= 1, true);
  await page.click('[data-part=detail-japanese]');
  assert.equal(await observe(`document.querySelectorAll('[data-part=detail-panel] rt').length`), 3);
  await page.click('[data-part=detail-panel] > [data-variant=default]');
  await page.click('[data-part=practice-callout] a');
  await readyQuiz();
  assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-desktop-nav] [data-part=qmap] button').length`), 4);
  const attemptName = await observe(`document.querySelector('[data-part=quiz-answer-options] input').name`);
  await page.click('[data-part=quiz-answer-options] input[value="0"]');
  await page.click('[data-part=quiz-step-controls] [data-variant=default]');
  await page.click('[data-part=quiz-answer-options] input[value="1"]');
  await page.click('[data-part=quiz-step-controls] [data-variant=default]');
  await page.click('[data-part=quiz-answer-options] input[value="0"]');
  await page.click('[data-part=quiz-step-controls] [data-variant=default]');
  // Leave the fourth question unanswered.
  // Re-renders, focus/visibility events and preferences must not reload a session.
  const before = await calls();
  await observe(`window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));document.querySelector('[data-slot=target-level] select').value='N4';document.querySelector('[data-slot=target-level] select').dispatchEvent(new Event('change',{bubbles:true}))`);
  await page.click('[data-part=quiz-desktop-nav] [data-part=qmap] button');
  assert.equal(await observe(`document.querySelector('[data-part=quiz-answer-options] input').name`), attemptName);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-answer-options] input:checked').value`), '0');
  assert.deepEqual(await calls(), before);
  await page.click('[data-part=quiz-top] > button');
  await page.wait(`!!document.querySelector('[role=dialog]')`);
  await observe(`(() => {const button=document.querySelector('[role=dialog] [data-variant=default]');button.click();button.click()})()`);
  await page.wait(`!!document.querySelector('[data-part=quiz-result-score]')`);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-result-score] h2').innerText`), '2/4 câu đúng');
  assert.equal(await historyCount(), 1);
  const result = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults[0]`);
  assert.deepEqual(result.questionIds, ['k1-meaning', 'k1-reading', 'k1-sunday', 'k1-example']);
  assert.deepEqual(result.answers.map(item => item.selectedOption), [0, 1, 0, null]);
  assert.equal(await observe(`document.querySelectorAll('[data-part=answer-explanation]').length`), 4);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-result-percentage] strong').innerText`), '50%');
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-review]')].map(item=>item.dataset.answerState)`), ['correct', 'correct', 'incorrect', 'skipped']);
  await page.click('[data-part=review-filters] button:nth-child(2)');
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-review]')].map(item=>item.dataset.answerState)`), ['incorrect']);
  await page.click('[data-part=review-filters] button:nth-child(3)');
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-review]')].map(item=>item.dataset.answerState)`), ['skipped']);
  await page.click('[data-part=review-filters] button:first-child');
  await page.click('[data-part=result-actions] a[href="/learn/k1"]');
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  await page.click('[data-part=back-link]');
  await page.wait(`location.pathname==='/library'`);
  assert.equal(await observe('location.pathname+location.search'), libraryUrl);
  await page.go('/progress');
  assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-history-row]').length`), 1);
  await observe(`document.documentElement.dataset.learningLeaving='yes'`);
  await page.send('Page.reload', { ignoreCache: true });
  await page.wait(`document.documentElement && !document.documentElement.dataset.learningLeaving && document.querySelectorAll('[data-part=quiz-history-row]').length===1`);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-history-row]').dataset.resultId`), result.id);
  await page.click('[data-part=quiz-history-row] a');
  await page.wait(`!!document.querySelector('[data-part=quiz-result-score]')`);
  // Reloaded results and retry use the saved snapshot while the API is offline.
  await page.go(`/quiz/results/${result.id}`, { lesson: { network: true }, questions: { network: true } });
  await page.wait(`!!document.querySelector('[data-part=quiz-result-score]')`);
  await clickResultButton('Làm lại');
  await readyQuiz();
  assert.deepEqual(await calls(), {});
  assert.notEqual(await observe(`document.querySelector('[data-part=quiz-answer-options] input').name`), attemptName);
  for (let i = 1; i <= 4; i++) {
    await page.click(`[data-part=quiz-desktop-nav] [data-part=qmap] button:nth-child(${i})`);
    assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-answer-options] input:checked').length`), 0);
  }
  assert.equal(await historyCount(), 1);
  passed('real API flow, 4 ordered questions, snapshot, score/explanations/history, double submit, filters and offline retry');

  for (const resource of ['lesson', 'questions']) {
    await page.go('/quiz?lessonId=k1', { [resource]: { delay: 1000 } });
    await page.wait(`!!document.querySelector('[role=status]')`);
    assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
    assert.equal(await historyCount(), 1);
    await readyQuiz();
    passed(`slow ${resource} waits before creating the session`);

    await page.go('/quiz?lessonId=k1', { [resource]: { status: 503, raw: '<html>Unavailable</html>', contentType: 'text/html' } });
    await alert();
    assert.match(await observe(`document.querySelector('[role=alert]').innerText`), /HTTP 503/);
    // Wait for the other successful resource so retry can only affect the failure.
    await page.wait(`document.querySelectorAll('[role=status]').length===0`);
    const failedCalls = await calls();
    await observe(`window.__learningTest.rules={}`);
    await retryResource(resource);
    await readyQuiz();
    assert.deepEqual(await calls(), { ...failedCalls, [resource]: failedCalls[resource] + 1 });
    passed(`${resource} HTTP error retries only its endpoint`);

    await page.go('/quiz?lessonId=k1', { [resource]: { status: 404, body: { error: { code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học.', lessonId: 'k1' } } } });
    await alert();
    assert.match(await observe(`document.querySelector('[role=alert]').innerText`), /Không tìm thấy bài/);
    assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
    passed(`${resource} explicit missing k1 never falls back to mock`);
  }

  for (const [name, rules, message] of [
    ['lesson network error', { lesson: { network: true } }, /kết nối/],
    ['proxy 404 is HTTP error', { lesson: { status: 404, raw: '<html>Not found</html>', contentType: 'text/html' } }, /HTTP 404/],
    ['invalid JSON', { lesson: { status: 200, raw: '{broken' } }, /không hợp lệ/],
    ['missing lesson field', { lesson: { patch: { reading: '' } } }, /không hợp lệ/],
    ['no questions', { questions: { empty: true } }, /chưa có câu luyện/],
    ['invalid answer index', { questions: { patch: { answer: 99 } } }, /không hợp lệ/],
    ['metadata mismatch', { questions: { patch: { skill: 'Từ vựng' } } }, /không hợp lệ/],
  ]) {
    await page.go('/quiz?lessonId=k1', rules);
    await alert();
    assert.match(await observe(`document.querySelector('[role=alert]').innerText`), message);
    assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
    assert.equal(await historyCount(), 1);
    passed(name);
  }

  // The lesson screen also owns an independent request and retry action.
  await page.go('/learn/k1', { lesson: { network: true } });
  await alert();
  assert.equal(await observe(`!!document.querySelector('[data-part=detail-panel]')`), false);
  await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
  // Phones replace the sidebar with the tab bar.
  await page.wait(`!document.querySelector('[data-slot=sidebar]')&&document.querySelector('[data-slot=phone-nav]').getClientRects().length===1`);
  assert.equal(await observe(`document.documentElement.scrollWidth<=innerWidth`), true);
  await page.screenshot('mobile-error');
  const failed = await calls();
  await observe(`window.__learningTest.rules={lesson:{delay:500}}`);
  await retryResource('lesson');
  await page.wait(`!!document.querySelector('[role=status]')`);
  await page.screenshot('mobile-loading');
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  assert.equal((await calls()).lesson, failed.lesson + 1);
  passed('lesson public network error, loading, retry and 375px layout');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

  for (const [name, rule, message] of [
    ['lesson screen missing k1', { status: 404, body: { error: { code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học.', lessonId: 'k1' } } }, /Không tìm thấy bài/],
    ['lesson screen invalid examples', { patch: { examples: [] } }, /không hợp lệ/],
  ]) {
    await page.go('/learn/k1', { lesson: rule });
    await alert();
    assert.match(await observe(`document.querySelector('[role=alert]').innerText`), message);
    assert.equal(await observe(`!!document.querySelector('[data-part=detail-panel]')`), false);
    passed(name);
  }

  await page.go('/learn/k1', { lesson: { delay: 1300, ignoreAbort: true, patch: { title: 'STALE RESPONSE' } } });
  await page.wait(`!!document.querySelector('[role=status]')`);
  await page.click('[data-slot=sidebar] a[href="/library"]');
  await page.wait(`location.pathname==='/library'&&!!document.querySelector('#library-level')`);
  await observe(`document.querySelector('#library-level').value='N5';document.querySelector('#library-level').dispatchEvent(new Event('change',{bubbles:true}))`);
  await page.wait(`!!document.querySelector('[data-part=lesson-card] a[aria-label="Bắt đầu bài 日 — Mặt trời, ngày"]')`);
  await observe(`window.__learningTest.rules={}`);
  await page.click('[data-part=lesson-card] a[aria-label="Bắt đầu bài 日 — Mặt trời, ngày"]');
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  await pause(1500);
  assert.equal(await observe(`document.querySelector('[data-part=page-heading] h1').innerText`), '日 — Mặt trời, ngày');
  assert.equal(await historyCount(), 1);
  passed('late lesson responses after leave/re-entry cannot overwrite the new screen');

  await page.go('/quiz?lessonId=k1', { questions: { delay: 1000, ignoreAbort: true } });
  await page.wait(`!!document.querySelector('[role=status]')`);
  await page.click('[data-slot=sidebar] a[href="/quiz"]');
  await page.wait(`!!document.querySelector('[data-part=quiz-setup]')`);
  await pause(1200);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-setup]')`), true);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
  assert.equal(await historyCount(), 1);
  passed('late questions after navigation cannot create a session or history entry');

  await page.go('/learn/k1', { lesson: { patch: { title: '日 — Nội dung API', meaning: 'Nghĩa do API trả về' } } });
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  assert.equal(await observe(`document.querySelector('[data-part=page-heading] h1').innerText`), '日 — Nội dung API');
  assert.match(await observe(`document.querySelector('[data-part=detail-panel]').innerText`), /Nghĩa do API trả về/);
  await page.go('/quiz?lessonId=k1', { questions: { patch: { prompt: 'Câu hỏi mới từ API', answer: 1, explanation: 'Giải thích mới từ API' } } });
  await readyQuiz();
  assert.equal(await observe(`document.querySelector('#quiz-question-heading').innerText`), 'Câu hỏi mới từ API');
  await page.click('[data-part=quiz-answer-options] input[value="1"]');
  await page.click('[data-part=quiz-top] > button');
  await page.wait(`!!document.querySelector('[role=dialog]')`);
  await page.click('[role=dialog] [data-variant=default]');
  await page.wait(`!!document.querySelector('[data-part=quiz-result-score]')`);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-result-score] h2').innerText`), '1/4 câu đúng');
  assert.match(await observe(`document.querySelector('[data-part=answer-explanation]').innerText`), /Giải thích mới từ API/);
  assert.equal(await historyCount(), 2);
  passed('lesson content, question prompts, answer keys and explanations come from the API response');

  await page.go('/library?q=%E6%B0%B4&level=N5&skill=T%E1%BB%AB+v%E1%BB%B1ng&practice=1');
  await readyCatalog();
  const v1LibraryUrl = await observe('location.pathname+location.search');
  await page.click('[data-part=lesson-card] a[aria-label="Bắt đầu bài 水（みず）"]');
  await page.wait(`document.querySelector('[data-part=page-heading] h1')?.textContent==='水（みず）'`);
  assert.match(await observe(`document.querySelector('[data-part=detail-panel]').innerText`), /水を一杯ください。/);
  await page.click('[data-part=detail-japanese]');
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=detail-panel] rt')].map(item=>item.textContent)`),
    ['みず', 'みずをいっぱいください。']);
  await page.click('[data-part=practice-callout] a');
  await readyQuiz();
  const v1Choices = [0, 1, 0];
  for (const choice of v1Choices) {
    await page.click(`[data-part=quiz-answer-options] input[value="${choice}"]`);
    await page.click('[data-part=quiz-step-controls] [data-variant=default]');
  }
  assert.match(await observe(`document.querySelector('#quiz-question-heading').textContent`), /Điền từ chỉ/);
  assert.deepEqual(await observe(`[...new Set(window.__learningTest.calls.map(call=>call.path))]`),
    ['/api/lessons/v1', '/api/lessons/v1/questions']);
  await page.click('[data-part=quiz-step-controls] [data-variant=default]');
  await page.wait(`!!document.querySelector('[role=dialog]')`);
  await page.click('[role=dialog] [data-variant=default]');
  await page.wait(`!!document.querySelector('[data-part=quiz-result-score]')`);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-result-score] h2').innerText`), '2/4 câu đúng');
  assert.equal(await observe(`document.querySelector('[data-part=quiz-result-percentage] strong').innerText`), '50%');
  const waterResult = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  assert.equal(waterResult.lessonId, 'v1');
  assert.deepEqual(waterResult.questionIds, ['v1-reading', 'v1-meaning', 'v1-request', 'v1-complete']);
  assert.deepEqual(waterResult.answers.map(item => item.selectedOption), [0, 1, 0, null]);
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-review]')].map(item=>item.dataset.answerState)`),
    ['correct', 'correct', 'incorrect', 'skipped']);
  assert.equal(await observe(`document.querySelectorAll('[data-part=answer-explanation]').length`), 4);
  await page.click('[data-part=review-filters] button:nth-child(3)');
  assert.match(await observe(`document.querySelector('[data-part=answer-explanation]').textContent`), /Cho tôi một cốc nước/);
  await page.click('[data-part=result-actions] a[href="/learn/v1"]');
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  await page.click('[data-part=back-link]');
  await page.wait(`location.pathname==='/library'`);
  assert.equal(await observe('location.pathname+location.search'), v1LibraryUrl);
  await page.go('/progress', { lesson: { network: true }, questions: { network: true } });
  await observe(`document.documentElement.dataset.learningLeaving='yes'`);
  await page.send('Page.reload', { ignoreCache: true });
  const historyRow = `[data-part=quiz-history-row][data-result-id="${waterResult.id}"]`;
  await page.wait(`document.documentElement && !document.documentElement.dataset.learningLeaving && !!document.querySelector(${JSON.stringify(historyRow)})`);
  await page.click(`${historyRow} a`);
  await page.wait(`document.querySelector('[data-part=quiz-result-percentage] strong')?.textContent==='50%'`);
  await clickResultButton('Làm lại');
  await readyQuiz();
  assert.deepEqual(await calls(), {});
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options] input:checked')`), false);
  assert.equal(await historyCount(), 3);
  passed('real v1 API, furigana, return filters, 2/4 and review, reload and saved retry');

  await page.go('/learn/k1');
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  await observe(`window.__learningTest.rules={v1:{lesson:{delay:1000,ignoreAbort:true,patch:{title:'STALE V1'}}}}`);
  await page.navigate('/learn/v1');
  await page.wait(`!!document.querySelector('[role=status]')&&window.__learningTest.calls.some(call=>call.lessonId==='v1')`);
  assert.equal(await observe(`!!document.querySelector('[data-part=detail-panel]')`), false);
  await page.navigate('/learn/k1');
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  await pause(1100);
  assert.equal(await observe(`document.querySelector('[data-part=page-heading] h1').textContent`), '日 — Mặt trời, ngày');
  passed('rapid lesson ID switch clears old content and ignores a late response');

  await page.go('/quiz?lessonId=k1');
  await readyQuiz();
  await page.click('[data-part=quiz-answer-options] input[value="0"]');
  await observe(`window.__learningTest.rules={v1:{questions:{delay:1000,ignoreAbort:true}}}`);
  await page.navigate('/quiz?lessonId=v1');
  await page.wait(`!!document.querySelector('[role=status]')&&window.__learningTest.calls.some(call=>call.lessonId==='v1'&&call.resource==='questions')`);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
  await page.navigate('/quiz?lessonId=k1');
  await readyQuiz();
  await pause(1100);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-top] h1').textContent`), '日 — Mặt trời, ngày');
  await observe(`window.__learningTest.rules={}`);
  await page.navigate('/quiz?lessonId=v1');
  await page.wait(`document.querySelector('[data-part=quiz-top] h1')?.textContent==='水（みず）'`);
  assert.match(await observe(`document.querySelector('#quiz-question-heading').textContent`), /読み方/);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options] input:checked')`), false);
  assert.equal(await historyCount(), 3);
  passed('rapid quiz ID switch ignores late questions and resets choices for the new lesson');

  await page.go('/learn/k1');
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  const network = offline => page.send('Network.emulateNetworkConditions', {
    offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  await network(true);
  try {
    await page.navigate('/learn/v1');
    await alert();
    assert.match(await observe(`document.querySelector('[role=alert]').textContent`), /kết nối/);
    assert.equal(await observe(`!!document.querySelector('[data-part=detail-panel]')`), false);
  } finally {
    await network(false);
  }
  const offlineRequests = (await calls()).lesson;
  await retryResource('lesson', 'v1');
  await page.wait(`document.querySelector('[data-part=page-heading] h1')?.textContent==='水（みず）'&&!!document.querySelector('[data-part=detail-panel]')`);
  assert.equal((await calls()).lesson, offlineRequests + 1);
  passed('v1 offline lesson uses a fresh API request after reconnect');

  await page.go('/quiz?lessonId=v1', { questions: { network: true } });
  await alert();
  await page.wait(`document.querySelectorAll('[role=status]').length===0`);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
  const beforeRetry = await calls();
  await observe(`window.__learningTest.rules={}`);
  await retryResource('questions', 'v1');
  await readyQuiz();
  assert.deepEqual(await calls(), { ...beforeRetry, questions: beforeRetry.questions + 1 });
  passed('v1 quiz retries only the failed questions request before starting');

  for (const [name, rules, message] of [
    ['missing v1', { questions: { status: 404, body: { error: {
      code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học.', lessonId: 'v1',
    } } } }, /Không tìm thấy bài v1/],
    ['404 names a different lesson', { lesson: { status: 404, body: { error: {
      code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học.', lessonId: 'k1',
    } } } }, /HTTP 404/],
    ['v1 invalid example', { lesson: { patch: { examples: [] } } }, /không hợp lệ/],
    ['v1 answer outside the options', { questions: { patch: { answer: 4 } } }, /không hợp lệ/],
    ['v1 questions from another lesson', { questions: { patch: { lessonId: 'k1' } } }, /không hợp lệ/],
  ]) {
    await page.go('/quiz?lessonId=v1', rules);
    await alert();
    assert.match(await observe(`document.querySelector('[role=alert]').textContent`), message);
    assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
    assert.equal(await historyCount(), 3);
    passed(name);
  }

  const readingFixture = async name => JSON.parse(await readFile(new URL(`../../../shared/api-contracts/learning-r1/${name}.json`, import.meta.url), 'utf8'));
  const readingLesson = await readingFixture('lesson');
  // The catalog is whatever the services were seeded with, plus the four N4 samples.
  const seededLessons = [];
  for (const service of ['learning', 'listening']) {
    const seeds = new URL(`../../../backend/${service}-service/seeds/`, import.meta.url);
    for (const name of await readdir(seeds)) seededLessons.push(JSON.parse(await readFile(new URL(name, seeds), 'utf8')).lesson);
  }
  seededLessons.sort((a, b) => 'kvglr'.indexOf(a.id[0]) - 'kvglr'.indexOf(b.id[0]) || Number(a.id.slice(1)) - Number(b.id.slice(1)));
  const n5PracticeTitles = seededLessons.map(lesson => lesson.title);
  const practiceByTitle = {
    ...Object.fromEntries(n5PracticeTitles.map(title => [title, true])),
    '新 — Mới': false, '約束（やくそく）': true, '〜たことがある': true, 'Hẹn gặp cuối tuần': false,
  };
  const catalogSize = Object.keys(practiceByTitle).length;
  const allLessonsUrl = '/library?level=' + encodeURIComponent('Tất cả');
  for (const [width, height] of [[1440, 1000], [768, 1024], [390, 844], [320, 720]]) {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await page.go(allLessonsUrl);
    await readyCatalog();
    const cards = await observe(`[...document.querySelectorAll('[data-part=library-grid] [data-part=lesson-card]')].map(card => {
      const cardRect = card.getBoundingClientRect();
      const label = card.querySelector('[data-part=lesson-practice-label]');
      const meta = [...card.querySelector('[data-part=lesson-meta]').children].map(item => item.getBoundingClientRect());
      const controls = [...card.querySelectorAll('a, button')].map(item => item.getBoundingClientRect());
      const contained = rect => rect.width > 0 && rect.left >= cardRect.left && rect.right <= cardRect.right;
      const disjoint = ([a, ...rest]) => !a || rest.every(b =>
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
      return {
        title: card.querySelector('h3').textContent, practice: label?.textContent === 'Có bài luyện',
        fits: [...meta, ...controls].every(contained) && meta.every((_, i) => disjoint(meta.slice(i))) && disjoint(controls),
      };
    })`);
    assert.equal(cards.length, catalogSize, `No duplicate cards at ${width}px`);
    assert.deepEqual(Object.fromEntries(cards.map(({ title, practice }) => [title, practice])), practiceByTitle, `${width}px`);
    assert.ok(cards.every(card => card.fits), `Card labels and controls fit at ${width}px`);
    assert.ok(await observe('document.documentElement.scrollWidth<=innerWidth'), `No page overflow at ${width}px`);
    assert.deepEqual(await calls(), {});
    await observe(`document.querySelector('[data-part=library-grid]').scrollIntoView({ behavior:'instant', block:'start' })`);
    await page.screenshot(`library-practice-${width}`);
    passed(`library practice labels match all ${catalogSize} lessons and fit at ${width}px`);
  }
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.go(allLessonsUrl);
  await readyCatalog();
  const openLesson = title => page.click(`[data-part=lesson-card] a[aria-label=${JSON.stringify(`Bắt đầu bài ${title}`)}]`);
  for (const [title, available] of Object.entries(practiceByTitle)) {
    await openLesson(title);
    await page.wait(`!!document.querySelector('[data-part=practice-callout]')`);
    assert.equal(await observe(`!!document.querySelector('[data-part=practice-callout] a')`), available, title);
    await page.click('[data-part=back-link]');
    await page.wait(`document.querySelectorAll('[data-part=library-grid] [data-part=lesson-card]').length===${catalogSize}`);
  }
  passed('library labels and lesson practice buttons agree for all sample lessons');

  const grammarLibrary = '/library?' + new URLSearchParams({ q: 'てください', level: 'N5', skill: 'Ngữ pháp', topic: 'Yêu cầu', practice: '1' });
  const grammarQuestions = JSON.parse(await readFile(new URL('../../../shared/api-contracts/learning-g1/questions.json', import.meta.url), 'utf8'));
  await page.go(grammarLibrary);
  await readyCatalog();
  assert.equal(await observe(`document.querySelectorAll('[data-part=library-grid] [data-part=lesson-card]').length`), 1);
  await page.click('[data-part=lesson-card] [data-save]');
  assert.equal(await observe(`document.querySelector('[data-part=lesson-card] [data-save]').getAttribute('aria-pressed')`), 'true');
  await openLesson('〜てください');
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  assert.match(await observe(`document.querySelector('[data-part=detail-panel]').textContent`), /ゆっくり話してください。/);
  await page.click('[data-part=practice-callout] a');
  await readyQuiz();
  const grammarChoices = [0, 1, 0, null];
  for (const [index, question] of grammarQuestions.entries()) {
    assert.equal(await observe(`document.querySelector('#quiz-question-heading').textContent`), question.prompt);
    assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=quiz-option-text]')].map(option=>option.textContent)`),
      question.options.map((option, i) => `${'ABCD'[i]}. ${option}`));
    const choice = grammarChoices[index];
    if (choice !== null) await page.click(`[data-part=quiz-answer-options] input[value="${choice}"]`);
    await page.click('[data-part=quiz-step-controls] [data-variant=default]');
  }
  assert.deepEqual(await observe(`[...new Set(window.__learningTest.calls.map(call=>call.path))]`),
    ['/api/lessons/g1', '/api/lessons/g1/questions']);
  await page.wait(`!!document.querySelector('[role=dialog]')`);
  await page.click('[role=dialog] [data-variant=default]');
  await page.wait(`document.querySelector('[data-part=quiz-result-percentage] strong')?.textContent==='50%'`);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-result-score] h2').textContent`), '2/4 câu đúng');
  const grammarResult = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  const missedAction = '[data-part=result-actions] a[href$="&mode=missed"]';
  const missedPath = resultId => `/quiz?retry=${encodeURIComponent(resultId)}&mode=missed`;
  assert.equal(grammarResult.lessonId, 'g1');
  assert.deepEqual(grammarResult.questions, grammarQuestions);
  assert.deepEqual(grammarResult.answers.map(item => item.selectedOption), grammarChoices);
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-review]')].map(item=>item.dataset.answerState)`),
    ['correct', 'correct', 'incorrect', 'skipped']);
  assert.equal(await observe(`document.querySelector('${missedAction}').textContent`), 'Luyện lại câu sai và bỏ qua (2 câu)');
  assert.equal(await observe(`document.querySelector('${missedAction}').getAttribute('href')`), missedPath(grammarResult.id));
  await page.click('[data-part=result-actions] a[href="/learn/g1"]');
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  await page.click('[data-part=back-link]');
  await page.wait(`!!document.querySelector('[data-part=library-page]')`);
  await readyCatalog();
  assert.equal(await observe('location.pathname+location.search'), grammarLibrary);
  assert.equal(await observe(`document.querySelector('[data-part=lesson-card] [data-save]').getAttribute('aria-pressed')`), 'true');
  await page.go('/progress');
  const grammarHistory = `[data-part=quiz-history-row][data-result-id="${grammarResult.id}"]`;
  await observe(`document.documentElement.dataset.learningLeaving='yes'`);
  await page.send('Page.reload', { ignoreCache: true });
  await page.wait(`document.documentElement && !document.documentElement.dataset.learningLeaving && !!document.querySelector(${JSON.stringify(grammarHistory)})`);
  await page.click(`${grammarHistory} a`);
  await page.wait(`document.querySelector('[data-part=quiz-result-percentage] strong')?.textContent==='50%'`);
  assert.ok(await observe(`[...document.querySelectorAll('[data-part=answer-explanation]')].some(item=>item.textContent.includes(${JSON.stringify(grammarQuestions[1].explanation)}))`));
  passed('real g1 API, 2/4, review, reload history, saved state, and return to filtered library');

  await page.go('/quiz?lessonId=g1', { questions: { status: 503, raw: 'Unavailable', contentType: 'text/plain' } });
  await alert();
  assert.match(await observe(`document.querySelector('[role=alert]').textContent`), /HTTP 503/);
  await page.wait(`document.querySelectorAll('[role=status]').length===0`);
  const grammarFailed = await calls();
  await observe(`window.__learningTest.rules={questions:{delay:800}}`);
  await retryResource('questions', 'g1');
  await page.wait(`!!document.querySelector('[role=status]')`);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
  await readyQuiz();
  assert.deepEqual(await calls(), { ...grammarFailed, questions: grammarFailed.questions + 1 });
  passed('g1 questions show an error and retry only the failed endpoint before starting');

  await page.go('/quiz?lessonId=g1', { questions: { patch: { answer: 4 } } });
  await alert();
  assert.match(await observe(`document.querySelector('[role=alert]').textContent`), /không hợp lệ/);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
  passed('g1 rejects an invalid answer key without starting a quiz');

  await page.go('/quiz?lessonId=g1', { g1: { questions: { delay: 900, ignoreAbort: true } } });
  await page.wait(`!!document.querySelector('[role=status]') && window.__learningTest.calls.some(call=>call.lessonId==='g1'&&call.resource==='questions')`);
  await page.navigate('/quiz?lessonId=v1');
  await readyQuiz();
  await pause(1000);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-top] h1').textContent`), '水（みず）');
  await page.click('[data-part=quiz-answer-options] input[value="0"]');
  await observe(`window.__learningTest.rules={}`);
  await page.navigate('/quiz?lessonId=g1');
  await page.wait(`document.querySelector('[data-part=quiz-top] h1')?.textContent==='〜てください'`);
  assert.equal(await observe(`document.querySelector('#quiz-question-heading').textContent`), grammarQuestions[0].prompt);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options] input:checked')`), false);
  assert.equal(await historyCount(), 4);
  passed('switching between g1 and v1 clears stale questions and choices');

  const questionPrompt = () => observe(`document.querySelector('#quiz-question-heading').textContent`);
  const checkedChoices = () => observe(`document.querySelectorAll('[data-part=quiz-answer-options] input:checked').length`);
  const visibleReview = () => observe(`[...document.querySelectorAll('[data-part=answer-review] h3')].map(item=>item.textContent)`);
  const grammarResultPath = `/quiz/results/${grammarResult.id}`;
  const perfectResult = `document.querySelector('[data-part=quiz-result-percentage] strong')?.textContent==='100%'`;
  await page.go('/progress');
  await page.click(`${grammarHistory} a`);
  await page.wait(`!!document.querySelector('${missedAction}')`);
  await clickResultButton('Ôn câu sai (1)');
  assert.equal(await observe(`document.querySelector('[data-part=review-filters] button[aria-pressed="true"]').textContent`), 'Câu sai (1)');
  assert.deepEqual(await visibleReview(), [grammarQuestions[2].prompt]);
  await page.wait(`document.activeElement?.id==='quiz-review-heading'`);
  await clickResultButton('Làm lại');
  await readyQuiz();
  for (const [index, question] of grammarQuestions.entries()) {
    await page.click(`[data-part=quiz-desktop-nav] [data-part=qmap] button:nth-child(${index + 1})`);
    assert.equal(await questionPrompt(), question.prompt);
    assert.equal(await checkedChoices(), 0);
  }
  assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-desktop-nav] [data-part=qmap] button').length`), 4);
  assert.equal(await observe('location.search'), `?retry=${grammarResult.id}`);
  assert.deepEqual(await calls(), {});
  passed('g1 Ôn câu sai still focuses the wrong-answer filter and Làm lại restarts all four saved questions');

  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: false });
  await page.go(grammarResultPath);
  const actionBounds = await observe(`(() => {
    const action = document.querySelector('${missedAction}').getBoundingClientRect();
    return { width: action.width, left: action.left, right: action.right, pageWidth: document.documentElement.scrollWidth, viewport: innerWidth };
  })()`);
  assert.ok(actionBounds.width > 0 && actionBounds.left >= 0 && actionBounds.right <= actionBounds.viewport, JSON.stringify(actionBounds));
  assert.ok(actionBounds.pageWidth <= actionBounds.viewport, JSON.stringify(actionBounds));
  await page.screenshot('missed-retry-result-320');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.click(missedAction);
  await readyQuiz();
  assert.equal(await observe('location.pathname+location.search'), missedPath(grammarResult.id));
  assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-desktop-nav] [data-part=qmap] button').length`), 2);
  assert.match(await observe(`document.querySelector('[data-part=quiz-desktop-nav] p').textContent`), /0\/2 câu đã trả lời/);
  const missedQuestions = grammarQuestions.slice(2);
  for (const [index, question] of missedQuestions.entries()) {
    assert.equal(await questionPrompt(), question.prompt);
    assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=quiz-option-text]')].map(option=>option.textContent)`),
      question.options.map((option, i) => `${'ABCD'[i]}. ${option}`));
    assert.match(await observe(`document.querySelector('[data-part=question-card] [data-slot=badge]').textContent`), new RegExp(`Câu ${index + 1}/2`));
    assert.equal(await checkedChoices(), 0);
    await page.click(`[data-part=quiz-answer-options] input[value="${question.answer}"]`);
    await page.click('[data-part=quiz-step-controls] [data-variant=default]');
  }
  await page.wait(`!!document.querySelector('[role=dialog]')`);
  await page.click('[role=dialog] [data-variant=default]');
  await page.wait(perfectResult);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-result-score] h2').textContent`), '2/2 câu đúng');
  assert.match(await observe(`document.querySelector('[data-part=quiz-result-page] header p').textContent`), /Luyện lại câu sai và bỏ qua/);
  assert.equal(await observe(`!!document.querySelector('${missedAction}')`), false);
  assert.deepEqual(await visibleReview(), missedQuestions.map(question => question.prompt));
  const [originalAfterRetry, retryResult] = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.slice(-2)`);
  assert.deepEqual(originalAfterRetry, grammarResult);
  assert.notEqual(retryResult.id, grammarResult.id);
  assert.equal(retryResult.missedRetryOf, grammarResult.id);
  assert.deepEqual(retryResult.questions, missedQuestions);
  assert.deepEqual(retryResult.answers.map(item => item.selectedOption), [2, 3]);
  assert.equal(await historyCount(), 5);
  await page.go('/progress');
  const retryHistory = `[data-part=quiz-history-row][data-result-id="${retryResult.id}"]`;
  await observe(`document.documentElement.dataset.learningLeaving='yes'`);
  await page.send('Page.reload', { ignoreCache: true });
  await page.wait(`document.documentElement && !document.documentElement.dataset.learningLeaving && !!document.querySelector('${retryHistory}')`);
  assert.equal(await observe(`document.querySelector('${grammarHistory} [data-part=score-tag]').textContent`), '50%');
  assert.equal(await observe(`document.querySelector('${retryHistory} [data-part=score-tag]').textContent`), '100%');
  assert.match(await observe(`document.querySelector('${retryHistory} h3').textContent`), /Luyện lại câu sai và bỏ qua/);
  await page.click(`${retryHistory} a`);
  await page.wait(perfectResult);
  assert.deepEqual(await visibleReview(), missedQuestions.map(question => question.prompt));
  await page.go('/progress');
  await page.click(`${grammarHistory} a`);
  await page.wait(`location.pathname===${JSON.stringify(grammarResultPath)} && !!document.querySelector('[data-part=quiz-result-score]')`);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-result-score] h2').textContent`), '2/4 câu đúng');
  assert.deepEqual(await visibleReview(), grammarQuestions.map(question => question.prompt));
  passed('g1 missed retry opens two blank ordered questions and saves separate 2/2 and 2/4 rows that reopen after reload');

  // Every page loads the lesson lists, so saved results have to work while both of them fail.
  const learningOffline = { lesson: { network: true }, questions: { network: true },
    list: { network: true }, listeningList: { network: true } };
  await page.go('/quiz?lessonId=g1', learningOffline);
  await alert();
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
  await page.go('/progress', learningOffline);
  await page.click(`${grammarHistory} a`);
  await page.wait(`!!document.querySelector('${missedAction}')`);
  await page.click(missedAction);
  await readyQuiz();
  assert.deepEqual(await calls(), {});
  assert.equal(await questionPrompt(), missedQuestions[0].prompt);
  assert.equal(await checkedChoices(), 0);
  passed('g1 missed retry opens from Progress while Learning API requests fail and frontend stays online');

  const legacyGrammar = { ...grammarResult, id: 'g1-before-snapshot' };
  delete legacyGrammar.questions;
  await observe(`(() => {
    const key = 'kotoba-prototype-v1';
    const prefs = JSON.parse(localStorage.getItem(key));
    prefs.quizResults.push(${JSON.stringify(legacyGrammar)});
    localStorage.setItem(key, JSON.stringify(prefs));
  })()`);
  for (const [resultId, message, backPath] of [
    ['missing-result', /Không tìm thấy lượt luyện gốc/, '/progress'],
    [legacyGrammar.id, /Cần bản chụp câu hỏi/, `/quiz/results/${legacyGrammar.id}`],
    [retryResult.id, /không có câu sai hoặc bỏ qua/, `/quiz/results/${retryResult.id}`],
  ]) {
    await page.go(missedPath(resultId));
    await alert();
    assert.match(await observe(`document.querySelector('[role=alert]').textContent`), message);
    assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
    assert.equal(await observe(`document.querySelector('[role=alert] a').getAttribute('href')`), backPath);
    await page.click('[role=alert] a');
    await page.wait(`location.pathname===${JSON.stringify(backPath)}`);
  }
  await page.go(`/quiz/results/${legacyGrammar.id}`);
  assert.equal(await observe(`!!document.querySelector('${missedAction}')`), false);
  assert.deepEqual(await visibleReview(), grammarQuestions.map(question => question.prompt));
  await clickResultButton('Làm lại');
  await readyQuiz();
  assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-desktop-nav] [data-part=qmap] button').length`), 4);
  assert.deepEqual(await calls(), {});
  passed('missed retry links handle missing, incomplete and perfect results with working return links and preserve legacy full retry');

  const libraryTitles = () => observe(`[...document.querySelectorAll('[data-part=library-grid] h3')].map(item=>item.textContent)`);
  // The list follows the address a few frames later, so wait for it before comparing.
  const expectLibraryTitles = async expected => {
    await page.wait(`JSON.stringify([...document.querySelectorAll('[data-part=library-grid] h3')].map(item=>item.textContent)) === ${JSON.stringify(JSON.stringify(expected))}`).catch(() => {});
    assert.deepEqual(await libraryTitles(), expected);
  };
  const selectLibraryFilter = async (key, value) => {
    await observe(`(() => {
      const select = document.querySelector('#library-${key}');
      select.value = ${JSON.stringify(value)};
      select.dispatchEvent(new Event('change', { bubbles:true }));
    })()`);
    await page.wait(`new URLSearchParams(location.search).get('${key}')===${JSON.stringify(value)}`);
  };
  const togglePractice = async enabled => {
    await page.click(practiceFilter);
    await page.wait(`(new URLSearchParams(location.search).get('practice')==='1')===${enabled}
      && document.querySelector('${practiceFilter}').checked===${enabled}`);
  };
  const k2Lesson = JSON.parse(await readFile(new URL('../../../shared/api-contracts/learning-k2/lesson.json', import.meta.url), 'utf8'));
  const k2Questions = JSON.parse(await readFile(new URL('../../../shared/api-contracts/learning-k2/questions.json', import.meta.url), 'utf8'));
  await page.go('/library');
  await readyCatalog();
  await selectLibraryFilter('level', 'N5');
  await selectLibraryFilter('skill', 'Kanji');
  await togglePractice(true);
  await observe(`document.querySelector('#library-search').focus()`);
  await page.send('Input.insertText', { text: '食' });
  await page.wait(`new URLSearchParams(location.search).get('q')==='食'
    && document.querySelector('[data-part=library-results-toolbar] [data-part=result-count] span')?.textContent.includes('“食”')`);
  await expectLibraryTitles([k2Lesson.title]);
  assert.equal(await observe(`document.querySelector('[data-part=lesson-practice-label]').textContent`), 'Có bài luyện');
  const k2LibraryUrl = await observe('location.pathname+location.search');
  await openLesson(k2Lesson.title);
  await page.wait(`!!document.querySelector('[data-part=detail-panel]')`);
  assert.match(await observe(`document.querySelector('[data-part=detail-panel]').textContent`), /朝ご飯を食べます。/);
  assert.deepEqual(Object.keys(await calls()), ['lesson']);
  await page.click('[data-part=back-link]');
  await readyCatalog();
  assert.equal(await observe('location.pathname+location.search'), k2LibraryUrl);
  await expectLibraryTitles([k2Lesson.title]);
  assert.deepEqual(await observe(`['search', 'level', 'skill'].map(key=>document.querySelector('#library-'+key).value)`),
    ['食', 'N5', 'Kanji']);
  assert.equal(await observe(`document.querySelector('${practiceFilter}').checked`), true);
  await page.screenshot('k2-library-filter');
  passed('k2 appears once under N5, Kanji and practice filters and returns to the same search');

  const checkBlankQuestion = async (question, index, total) => {
    assert.equal(await questionPrompt(), question.prompt);
    assert.equal(await observe(`document.querySelector('[data-part=question-card] [data-slot=badge]').textContent`),
      `Câu ${index + 1}/${total} · ${question.level} · ${question.skill}`);
    assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=quiz-option-text]')].map(option=>option.textContent)`),
      question.options.map((option, i) => `${'ABCD'[i]}. ${option}`));
    assert.equal(await checkedChoices(), 0);
  };
  const submitQuestions = async (orderedQuestions, choices, activate = selector => page.click(selector)) => {
    assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-desktop-nav] [data-part=qmap] button').length`), orderedQuestions.length);
    for (const [index, question] of orderedQuestions.entries()) {
      await checkBlankQuestion(question, index, orderedQuestions.length);
      if (choices[index] !== null) await activate(`[data-part=quiz-answer-options] input[value="${choices[index]}"]`);
      await activate('[data-part=quiz-step-controls] [data-variant=default]');
    }
    await page.wait(`!!document.querySelector('[role=dialog]')`);
    await activate('[role=dialog] [data-variant=default]');
    await page.wait(`!!document.querySelector('[data-part=quiz-result-score]')`);
  };
  const readK2Results = () => observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.filter(item=>item.lessonId==='k2')`);
  const scoreText = () => observe(`document.querySelector('[data-part=quiz-result-score] h2').textContent`);
  const rateText = () => observe(`document.querySelector('[data-part=quiz-result-percentage] strong').textContent`);
  const answerStates = () => observe(`[...document.querySelectorAll('[data-part=answer-review]')].map(item=>item.dataset.answerState)`);

  await openLesson(k2Lesson.title);
  await page.wait(`!!document.querySelector('[data-part=practice-callout] a')`);
  await page.click('[data-part=practice-callout] a');
  await readyQuiz();
  assert.deepEqual(await observe(`[...new Set(window.__learningTest.calls.map(call=>call.path))]`),
    ['/api/lessons/k2', '/api/lessons/k2/questions']);
  const k2Choices = [0, 1, 0, null];
  await submitQuestions(k2Questions, k2Choices);
  assert.equal(await scoreText(), '2/4 câu đúng');
  assert.equal(await rateText(), '50%');
  assert.deepEqual(await answerStates(), ['correct', 'correct', 'incorrect', 'skipped']);
  assert.equal(await observe(`!!document.querySelector('#quiz-skill-results-title, [data-part=answer-lesson-link]')`), false);
  assert.equal(await observe(`document.querySelector('${missedAction}').textContent`), 'Luyện lại câu sai và bỏ qua (2 câu)');
  const [k2Original] = await readK2Results();
  assert.deepEqual(k2Original.questions, k2Questions);
  assert.deepEqual(k2Original.answers.map(answer => answer.selectedOption), k2Choices);
  passed('k2 quiz displays the four real API questions and saves the 2/4, 50% result');

  const k2Missed = k2Questions.slice(2);
  const k2ApiCalls = await calls();
  await page.click(missedAction);
  await readyQuiz();
  assert.equal(await observe('location.pathname+location.search'), missedPath(k2Original.id));
  await submitQuestions(k2Missed, [2, 3]);
  assert.equal(await scoreText(), '2/2 câu đúng');
  assert.equal(await rateText(), '100%');
  assert.deepEqual(await calls(), k2ApiCalls);
  const k2Results = await readK2Results();
  assert.equal(k2Results.length, 2);
  const [k2OriginalAfterRetry, k2Retry] = k2Results;
  assert.deepEqual(k2OriginalAfterRetry, k2Original);
  assert.notEqual(k2Retry.id, k2Original.id);
  assert.equal(k2Retry.missedRetryOf, k2Original.id);
  assert.deepEqual(k2Retry.questions, k2Missed);
  passed('k2 missed retry starts blank in order and scores 2/2 without another API request');

  const progressLink = 'nav[aria-label="Điều hướng chính"] a[href="/progress"]';
  await page.click(progressLink);
  await page.wait(`location.pathname==='/progress'`);
  await observe(`document.documentElement.dataset.learningLeaving='yes'`);
  await page.send('Page.reload', { ignoreCache: true });
  await page.wait(`document.documentElement && !document.documentElement.dataset.learningLeaving
    && !!document.querySelector('[data-part=quiz-history-row][data-result-id="${k2Retry.id}"]')`);
  for (const [result, expectedQuestions, expectedStates, score, rate] of [
    [k2Original, k2Questions, ['correct', 'correct', 'incorrect', 'skipped'], '2/4 câu đúng', '50%'],
    [k2Retry, k2Missed, ['correct', 'correct'], '2/2 câu đúng', '100%'],
  ]) {
    const row = `[data-part=quiz-history-row][data-result-id="${result.id}"]`;
    assert.equal(await observe(`document.querySelector('${row} [data-part=score-tag]').textContent`), rate);
    await page.click(`${row} a`);
    await page.wait(`location.pathname==='/quiz/results/${result.id}' && !!document.querySelector('[data-part=quiz-result-score]')`);
    assert.equal(await scoreText(), score);
    assert.equal(await rateText(), rate);
    assert.deepEqual(await visibleReview(), expectedQuestions.map(question => question.prompt));
    assert.deepEqual(await answerStates(), expectedStates);
    const explanations = await observe(`[...document.querySelectorAll('[data-part=answer-explanation]')].map(item=>item.textContent)`);
    assert.deepEqual(explanations, expectedQuestions.map(question => `Giải thích: ${question.explanation}`));
    await page.click(progressLink);
    await page.wait(`location.pathname==='/progress' && !!document.querySelector('${row}')`);
  }
  assert.deepEqual(await calls(), {});
  passed('k2 original and retry reopen from reloaded Progress with separate scores and the saved explanations');

  await page.go('/learn/k2', { lesson: { network: true } });
  await alert();
  assert.equal(await observe(`!!document.querySelector('[data-part=detail-panel]')`), false);
  assert.equal(await observe(`document.querySelector('[data-part=back-link]').getAttribute('href')`), '/library');
  const k2LessonCalls = await calls();
  await observe('window.__learningTest.rules={}');
  await retryResource('lesson', 'k2');
  await page.wait(`!!document.querySelector('[data-part=practice-callout] a')`);
  assert.equal(await observe(`document.querySelector('[data-part=page-heading] h1').textContent`), k2Lesson.title);
  assert.deepEqual(await calls(), { lesson: k2LessonCalls.lesson + 1 });
  passed('direct /learn/k2 shows API errors and retries into the real lesson');

  await page.go('/quiz?lessonId=k2', { questions: { delay: 750, status: 503 } });
  await page.wait(`!!document.querySelector('section[aria-label="câu hỏi k2"] [role=status]')`);
  await alert();
  assert.match(await observe(`document.querySelector('[role=alert]').textContent`), /HTTP 503/);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
  await page.wait(`!document.querySelector('[role=status]')`);
  const k2FailedQuizCalls = await calls();
  await observe('window.__learningTest.rules={}');
  await retryResource('questions', 'k2');
  await readyQuiz();
  assert.deepEqual(await calls(), { ...k2FailedQuizCalls, questions: k2FailedQuizCalls.questions + 1 });
  assert.equal(await questionPrompt(), k2Questions[0].prompt);
  assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-desktop-nav] [data-part=qmap] button').length`), 4);
  passed('direct /quiz?lessonId=k2 waits for the real API and retries only the failed questions request');

  await page.go('/library');
  await readyCatalog();
  await selectLibraryFilter('level', 'N5');
  await togglePractice(true);
  await readyCatalog();
  assert.equal(await observe(`new URLSearchParams(location.search).get('level')`), 'N5');
  await expectLibraryTitles(n5PracticeTitles);
  assert.equal(await observe(`document.querySelectorAll('[data-part=library-grid] [data-part=lesson-practice-label]').length`), n5PracticeTitles.length);
  assert.deepEqual(await observe(`[...new Set(window.__learningTest.listCalls)]`), ['/api/lessons?level=N5']);
  assert.deepEqual(await observe(`[...new Set(window.__learningTest.listeningListCalls)]`), ['/api/listening/lessons?level=N5']);
  await selectLibraryFilter('skill', 'Từ vựng');
  await selectLibraryFilter('topic', 'Đồ ăn');
  await selectLibraryFilter('status', 'Chưa học');
  await observe(`document.querySelector('#library-search').focus()`);
  await page.send('Input.insertText', { text: 'みず' });
  await page.wait(`new URLSearchParams(location.search).get('q')==='みず'`);
  await expectLibraryTitles(['水（みず）']);
  const practiceUrl = await observe('location.search');
  await observe(`document.documentElement.dataset.learningLeaving='yes'`);
  await page.send('Page.reload', { ignoreCache: true });
  await page.wait(`document.documentElement&&!document.documentElement.dataset.learningLeaving&&!!document.querySelector('[data-part=library-page]')`);
  await readyCatalog();
  assert.equal(await observe('location.search'), practiceUrl);
  await expectLibraryTitles(['水（みず）']);
  assert.equal(await observe(`document.querySelector('#library-search').value`), 'みず');
  assert.equal(await observe(`document.querySelector('${practiceFilter}').checked`), true);
  await togglePractice(false);
  assert.equal(await observe(`new URLSearchParams(location.search).has('practice')`), false);
  await togglePractice(true);
  await page.click('[data-part=library-reset]');
  await page.wait(`location.search===''&&document.querySelector('#library-level').value==='N4'`);
  assert.equal(await observe('location.search'), '');
  assert.equal(await observe(`document.querySelector('#library-level').value`), 'N4');
  assert.equal(await observe(`document.querySelector('${practiceFilter}').checked`), false);
  passed('N5 practice filter composes with keyword, skill, topic and progress, survives reload and resets to target defaults');

  const zeroCountUrl = '/library?' + new URLSearchParams({ level: 'N5', skill: 'Ngữ pháp', topic: 'Chủ đề từ API' });
  await page.go(zeroCountUrl, { list: { patchId: 'g1', patch: { title: 'Ngữ pháp từ API', topic: 'Chủ đề từ API', questionCount: 0 } } });
  await readyCatalog();
  await expectLibraryTitles(['Ngữ pháp từ API']);
  assert.equal(await observe(`!!document.querySelector('[data-part=lesson-practice-label]')`), false);
  await openLesson('Ngữ pháp từ API');
  await page.wait(`!!document.querySelector('[data-part=practice-callout]')`);
  assert.equal(await observe(`!!document.querySelector('[data-part=practice-callout] a')`), false);
  await page.click('[data-part=back-link]');
  await readyCatalog();
  await togglePractice(true);
  await expectLibraryTitles([]);
  assert.match(await observe(`document.querySelector('[data-part=library-empty] h2').textContent`), /Không tìm thấy bài học phù hợp/);
  passed('API metadata replaces local cards and a server zero count hides practice and shows an empty filtered result');

  const extraLesson = { id: 'catalog-extra', title: 'Bài mới từ danh sách', level: 'N5', skill: 'Ngữ pháp',
    topic: 'Yêu cầu', japanese: 'お待ちください。', reading: 'おまちください。', meaning: 'Xin hãy đợi.' };
  await page.go('/library?level=N5&practice=1&q=' + encodeURIComponent(extraLesson.title), {
    list: { append: { ...extraLesson, questionCount: 1 } },
    'catalog-extra': {
      lesson: { status: 200, body: { ...extraLesson, detail: extraLesson.meaning, examples: [] } },
      questions: { status: 200, body: [{ ...grammarQuestions[0], id: 'extra-question', lessonId: extraLesson.id }] },
    },
  });
  await readyCatalog();
  await expectLibraryTitles([extraLesson.title]);
  await openLesson(extraLesson.title);
  await page.wait(`!!document.querySelector('[data-part=practice-callout] a')`);
  await page.click('[data-part=practice-callout] a');
  await readyQuiz();
  assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-desktop-nav] [data-part=qmap] button').length`), 1);
  assert.deepEqual(await observe(`[...new Set(window.__learningTest.calls.map(call=>call.path))]`),
    ['/api/lessons/catalog-extra', '/api/lessons/catalog-extra/questions']);
  passed('an API-only catalog row opens a lesson and quiz through the existing routes');

  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: false });
  await page.go('/library?level=N5&practice=1',
    { list: { delay: 600, status: 503, raw: 'Unavailable', contentType: 'text/plain' } });
  await page.wait(`!!document.querySelector('${learningCatalogStatus} [role=status]')`);
  await page.wait(`!!document.querySelector('${learningCatalogStatus} [role=alert]') && !document.querySelector('${listeningCatalogStatus}')`);
  assert.match(await observe(`document.querySelector('${learningCatalogStatus} [role=alert]').textContent`), /HTTP 503/);
  await expectLibraryTitles(['Ở quán cà phê']);
  const selectedFilters = await observe('location.search');
  const failedListCalls = await observe('window.__learningTest.listCalls.length');
  const successfulListeningListCalls = await observe('window.__learningTest.listeningListCalls.length');
  await observe(`window.__learningTest.rules={list:{delay:500}}`);
  await page.click(`${learningCatalogStatus} button`);
  await page.wait(`!!document.querySelector('${learningCatalogStatus} [role=status]')`);
  await readyCatalog();
  assert.equal(await observe('window.__learningTest.listCalls.length'), failedListCalls + 1);
  assert.equal(await observe('window.__learningTest.listeningListCalls.length'), successfulListeningListCalls);
  assert.equal(await observe('location.search'), selectedFilters);
  await expectLibraryTitles(n5PracticeTitles);
  assert.ok(await observe('document.documentElement.scrollWidth<=innerWidth'));
  assert.equal(await observe(`document.querySelector('${practiceFilter}').checked`), true);
  await page.screenshot('library-filter-320');
  passed('a Learning catalog failure leaves the Listening catalog visible and retry keeps the selected filters at 320px');

  const mixedFixture = async name => JSON.parse(await readFile(new URL(`../../../shared/api-contracts/practice-n5-mixed/${name}.json`, import.meta.url), 'utf8'));
  const mixedQuestions = mixedSample;
  const mixedUnavailable = await mixedFixture('unavailable');
  const mixedPath = '/quiz?practice=n5-mixed';
  const mixedAction = `[data-part=page-heading] a[href="${mixedPath}"]`;
  const mixedTitle = 'Luyện tổng hợp N5';
  await page.go('/quiz');
  assert.equal(await observe(`document.querySelector('${mixedAction}').textContent`), mixedTitle);
  assert.ok(await observe('document.documentElement.scrollWidth<=innerWidth'));

  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.go('/quiz', { mixed: { delay: 750, status: 503, body: mixedUnavailable } });
  const beforeMixed = await historyCount();
  assert.deepEqual(await calls(), {});
  await page.click(mixedAction);
  await page.wait(`!!document.querySelector('section[aria-label="bộ luyện tổng hợp N5"] [role=status]')`);
  assert.equal(await observe('location.pathname+location.search'), mixedPath);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
  await alert();
  assert.equal(await observe(`document.querySelector('[role=alert] :is(p, [data-slot=empty-description])').textContent`), mixedUnavailable.error.message);
  assert.equal(await historyCount(), beforeMixed);
  const failedMixedCalls = await calls();
  await observe('window.__learningTest.rules={}');
  await page.click('section[aria-label="bộ luyện tổng hợp N5"] button');
  await readyQuiz();
  assert.deepEqual(await calls(), { mixed: failedMixedCalls.mixed + 1 });
  assert.deepEqual(await observe(`[...new Set(window.__learningTest.calls.map(call=>call.path))]`), ['/api/practice/n5-mixed']);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-top] h1').textContent`), mixedTitle);
  passed('mixed practice starts from Kiểm tra, shows loading and the 503 reason, then retries against the real API');

  await page.go(mixedPath, { randomMixed: true });
  await page.wait(`!!document.querySelector('[data-part=quiz-answer-options]')`);
  const drawn = await observe(`fetch('/api/practice/n5-mixed').then(response=>response.json())`);
  assert.deepEqual(drawn.map(question => question.skill), ['Kanji', 'Từ vựng', 'Ngữ pháp'].flatMap(skill => Array(4).fill(skill)));
  assert.match(await observe(`document.querySelector('[data-part=quiz-top]').parentElement.textContent`), /\b12\b/);
  passed('the real mixed API draws twelve questions, four per skill, and the quiz starts with all of them');
  await page.go(mixedPath);
  await page.wait(`!!document.querySelector('[data-part=quiz-answer-options]')`);

  const mixedChoices = mixedQuestions.map(({ id, answer }) => id === 'v1-request' ? (answer === 0 ? 1 : 0) : id === 'g1-write' ? null : answer);
  const mixedAnswerStates = mixedQuestions.map(({ id }) => id === 'v1-request' ? 'incorrect' : id === 'g1-write' ? 'skipped' : 'correct');
  const skillsSection = '[aria-labelledby="quiz-skill-results-title"]';
  const readBreakdown = section => observe(`[...document.querySelectorAll(${JSON.stringify(`${section} dl > div`)})]
    .map(row => ['dt', 'strong', 'span'].map(tag => row.querySelector(tag).textContent))`);
  const expectedSkills = [
    ['Kanji', '2/2 câu đúng', '0 sai · 0 bỏ qua'],
    ['Từ vựng', '1/2 câu đúng', '1 sai · 0 bỏ qua'],
    ['Ngữ pháp', '1/2 câu đúng', '0 sai · 1 bỏ qua'],
  ];
  const skillRetryPath = (resultId, skill) => `/quiz?retry=${encodeURIComponent(resultId)}&mode=missed&skill=${skill}`;
  const skillRetryLink = (resultId, skill) => `[data-part=skill-retry-link][href="${skillRetryPath(resultId, skill)}"]`;
  const skillRetryActions = () => observe(`[...document.querySelectorAll(${JSON.stringify(`${skillsSection} [data-part=skill-retry-link]`)})]
    .map(link => [link.closest('dd').previousElementSibling.textContent, link.textContent, link.getAttribute('aria-label'), link.getAttribute('href')])`);
  const checkAttemptTitle = async (skill) => {
    assert.equal(await observe(`document.querySelector('[data-part=quiz-top] h1').textContent`), `Luyện lại · ${skill}`);
  };
  const vocabularyQuestion = mixedQuestions.find(question => question.id === 'v1-request');
  const grammarQuestion = mixedQuestions.find(question => question.id === 'g1-write');
  const lessonLinks = () => observe(`Object.fromEntries([...document.querySelectorAll('[data-part=answer-lesson-link]')]
    .map(link => [link.closest('[data-part=answer-review]').dataset.questionId, link.getAttribute('href')]))`);
  const expectedLinks = { 'v1-request': '/learn/v1', 'g1-write': '/learn/g1' };
  const filterButtons = '[data-part=review-filters] button';
  const lessonLink = id => `[data-part=answer-review][data-question-id="${id}"] [data-part=answer-lesson-link]`;
  await submitQuestions(mixedQuestions, mixedChoices);
  assert.equal(await scoreText(), '4/6 câu đúng');
  assert.equal(await rateText(), '67%');
  assert.deepEqual(await answerStates(), mixedAnswerStates);
  assert.equal(await observe(`document.querySelector('#quiz-skill-results-title').textContent`), 'Kết quả theo kỹ năng');
  assert.deepEqual(await readBreakdown(skillsSection), expectedSkills);
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=quiz-result-counts] dd')].map(item=>item.textContent)`), ['1', '1']);
  assert.deepEqual(await lessonLinks(), expectedLinks);
  const mixedResult = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  assert.equal(mixedResult.type, 'mixed');
  assert.equal(mixedResult.level, 'N5');
  assert.deepEqual(mixedResult.questions, mixedQuestions);
  assert.equal(new Set(mixedResult.questionIds).size, 6);
  assert.deepEqual(mixedResult.questionIds, mixedQuestions.map(question => question.id));
  assert.deepEqual(mixedResult.answers.map(answer => answer.selectedOption), mixedChoices);
  assert.equal(await historyCount(), beforeMixed + 1);
  assert.deepEqual(await skillRetryActions(), [
    ['Từ vựng', 'Luyện lại (1 câu)', 'Luyện lại Từ vựng (1 câu)', skillRetryPath(mixedResult.id, 'vocabulary')],
    ['Ngữ pháp', 'Luyện lại (1 câu)', 'Luyện lại Ngữ pháp (1 câu)', skillRetryPath(mixedResult.id, 'grammar')],
  ]);
  passed('the 4/6 (67%) result shows one-question retry links for Từ vựng and Ngữ pháp and no link for Kanji 2/2');

  const mixedResultPath = `/quiz/results/${mixedResult.id}`;
  await page.click(`${filterButtons}:nth-of-type(2)`);
  assert.deepEqual(await lessonLinks(), { 'v1-request': '/learn/v1' });
  assert.deepEqual(await readBreakdown(skillsSection), expectedSkills);
  await page.click(lessonLink('v1-request'));
  await page.wait(`location.pathname==='/learn/v1' && !!document.querySelector('[data-part=detail-panel]')`);
  assert.equal(await observe(`document.querySelector('[data-part=page-heading] h1').textContent`), '水（みず）');
  assert.ok(await observe(`window.__learningTest.calls.some(call => call.path === '/api/lessons/v1')`));
  passed('the incorrect v1-request under Câu sai opens the real v1 lesson');

  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: false });
  await page.go(mixedResultPath);
  assert.deepEqual(await readBreakdown(skillsSection), expectedSkills);
  assert.ok(await observe(`document.documentElement.scrollWidth<=document.documentElement.clientWidth`));
  const pressKey = async (key, virtualKey) => {
    const params = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: virtualKey };
    await page.send('Input.dispatchKeyEvent', { ...params, type: 'keyDown', ...(key === 'Enter' ? { text: '\r' } : {}) });
    await page.send('Input.dispatchKeyEvent', { ...params, type: 'keyUp' });
  };
  const mobileLinkIsFocused = (link, inset = 0) => observe(`(() => {
    const active = document.activeElement;
    const bounds = active.getBoundingClientRect();
    const bar = document.querySelector('[data-slot=topbar]').getBoundingClientRect();
    const nav = document.querySelector('[data-slot=phone-nav]').getBoundingClientRect();
    return active.matches(${JSON.stringify(`${link}:focus-visible`)})
      && getComputedStyle(active).outlineWidth === '3px' && bounds.height >= 44
      && bounds.left >= 0 && bounds.right <= document.documentElement.clientWidth
      && bounds.top - ${inset} >= Math.max(0, bar.bottom) && bounds.bottom + ${inset} <= nav.top
      && active.scrollWidth <= active.clientWidth;
  })()`);
  await observe(`document.querySelector('[data-part=result-actions] a:last-child').focus()`);
  for (const skill of ['vocabulary', 'grammar']) {
    await pressKey('Tab', 9);
    await page.wait(`document.activeElement.matches(${JSON.stringify(skillRetryLink(mixedResult.id, skill))})`);
    assert.equal(await mobileLinkIsFocused(skillRetryLink(mixedResult.id, skill)), true, skill);
  }
  await page.screenshot('mixed-skills-320');
  await pressKey('Enter', 13);
  await readyQuiz();
  assert.equal(await observe('location.pathname+location.search'), skillRetryPath(mixedResult.id, 'grammar'));
  await checkAttemptTitle('Ngữ pháp');
  await checkBlankQuestion(grammarQuestion, 0, 1);
  await page.screenshot('mixed-grammar-retry-320');
  passed('at 320px both skill links receive visible Tab focus, and Enter opens only the blank g1-write snapshot');

  await page.go(mixedResultPath);
  await observe(`document.querySelector('${filterButtons}:first-of-type').focus()`);
  await pressKey('Tab', 9);
  await pressKey('Tab', 9);
  assert.equal(await observe(`document.activeElement.textContent`), 'Bỏ qua (1)');
  await pressKey('Enter', 13);
  await page.wait(`!!document.querySelector('${filterButtons}[aria-pressed="true"]:last-of-type')`);
  assert.deepEqual(await lessonLinks(), { 'g1-write': '/learn/g1' });
  await pressKey('Tab', 9);
  assert.equal(await observe(`document.activeElement.matches('${lessonLink('g1-write')}:focus-visible')`), true);
  assert.ok(await observe(`(() => {
    const bounds = document.activeElement.getBoundingClientRect();
    return bounds.width > 0 && bounds.left >= 0 && bounds.right <= document.documentElement.clientWidth
      && document.documentElement.scrollWidth <= document.documentElement.clientWidth;
  })()`));
  await pressKey('Enter', 13);
  await page.wait(`location.pathname==='/learn/g1' && !!document.querySelector('[data-part=detail-panel]')`);
  assert.equal(await observe(`document.querySelector('[data-part=page-heading] h1').textContent`), '〜てください');
  assert.ok(await observe(`window.__learningTest.calls.some(call => call.path === '/api/lessons/g1')`));
  passed('at 320px the skill breakdown fits, and Tab and Enter filter Bỏ qua and open the real g1 lesson');

  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const mixedOffline = { ...learningOffline, mixed: { network: true } };
  const historyRowFor = id => `[data-part=quiz-history-row][data-result-id="${id}"]`;
  const historyDetailsLink = id => `${historyRowFor(id)} > [data-part=quiz-history-actions] > a`;
  const savedResultIds = () => observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.map(result => result.id)`);
  const displayedResultIds = selector => observe(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(row => row.dataset.resultId)`);
  const topLevelResults = '[data-part=quiz-history-list] > [data-part=quiz-history-row][data-result-id]';
  const childResults = id => `${historyRowFor(id)} > [data-part=quiz-history-retries] > [data-part=quiz-history-row][data-result-id]`;
  const checkSavedReview = async (result, title) => {
    await page.wait(`location.pathname===${JSON.stringify(`/quiz/results/${result.id}`)} && !!document.querySelector('[data-part=quiz-result-score]')`);
    assert.equal(await scoreText(), `${result.correctCount}/${result.totalCount} câu đúng`);
    assert.equal(await observe(`document.querySelector('[data-part=quiz-result-page] [data-part=page-heading] p').textContent`), title);
    assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-review]')].map(item=>item.dataset.questionId)`), result.questionIds);
    assert.deepEqual(await visibleReview(), result.questions.map(question => question.prompt));
    assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-explanation]')].map(item=>item.textContent)`),
      result.questions.map(question => `Giải thích: ${question.explanation}`));
    assert.deepEqual(await calls(), {});
  };
  await page.go(mixedPath, mixedOffline);
  await alert();
  assert.match(await observe(`document.querySelector('[role=alert] :is(p, [data-slot=empty-description])').textContent`), /Không thể kết nối/);
  await page.go('/progress', mixedOffline);
  const mixedRow = historyRowFor(mixedResult.id);
  await observe(`document.documentElement.dataset.learningLeaving='yes'`);
  await page.send('Page.reload', { ignoreCache: true });
  await page.wait(`document.documentElement && !document.documentElement.dataset.learningLeaving && !!document.querySelector('${mixedRow}')`);
  assert.equal(await observe(`document.querySelector('${mixedRow} h3').textContent`), mixedTitle);
  assert.equal(await observe(`document.querySelector('${mixedRow} [data-part=score-tag]').textContent`), '67%');
  await page.click(historyDetailsLink(mixedResult.id));
  await page.wait(`!!document.querySelector('[data-part=quiz-result-score]')`);
  assert.equal(await scoreText(), '4/6 câu đúng');
  assert.equal(await rateText(), '67%');
  assert.deepEqual(await readBreakdown(skillsSection), expectedSkills);
  assert.deepEqual(await lessonLinks(), expectedLinks);
  assert.deepEqual(await visibleReview(), mixedQuestions.map(question => question.prompt));
  assert.deepEqual(await answerStates(), mixedAnswerStates);
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-choices] div:nth-child(2) dd')].map(item=>item.textContent)`),
    mixedQuestions.map(question => `${'ABCD'[question.answer]}. ${question.options[question.answer]}`));
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-explanation]')].map(item=>item.textContent)`),
    mixedQuestions.map(question => `Giải thích: ${question.explanation}`));
  await page.click(skillRetryLink(mixedResult.id, 'vocabulary'));
  await readyQuiz();
  assert.equal(await observe('location.pathname+location.search'), skillRetryPath(mixedResult.id, 'vocabulary'));
  await checkAttemptTitle('Từ vựng');
  await checkBlankQuestion(vocabularyQuestion, 0, 1);
  assert.deepEqual(await calls(), {});
  passed('during an API network failure Progress reopens the original and starts only the blank v1-request with zero Learning API calls');

  await submitQuestions([vocabularyQuestion], [vocabularyQuestion.answer]);
  assert.equal(await scoreText(), '1/1 câu đúng');
  assert.equal(await rateText(), '100%');
  assert.equal(await observe(`document.querySelector('[data-part=quiz-result-page] [data-part=page-heading] p').textContent`), 'Luyện lại · Từ vựng');
  const [mixedAfterRetry, vocabularyResult] = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.slice(-2)`);
  assert.deepEqual(mixedAfterRetry, mixedResult);
  assert.notEqual(vocabularyResult.id, mixedResult.id);
  assert.equal(vocabularyResult.missedRetryOf, mixedResult.id);
  assert.equal(vocabularyResult.retrySkill, 'vocabulary');
  assert.deepEqual(vocabularyResult.questions, [vocabularyQuestion]);
  assert.deepEqual(vocabularyResult.answers, [{ questionId: vocabularyQuestion.id, selectedOption: vocabularyQuestion.answer }]);

  await page.go(mixedPath);
  await readyQuiz();
  await submitQuestions(mixedQuestions, mixedQuestions.map(question => question.answer));
  assert.equal(await scoreText(), '6/6 câu đúng');
  assert.equal(await rateText(), '100%');
  assert.deepEqual(await skillRetryActions(), []);
  const perfectMixed = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  passed('a perfect 6/6 mixed result shows no skill retry link');

  await page.go(mixedResultPath, mixedOffline);
  await page.click(skillRetryLink(mixedResult.id, 'grammar'));
  await readyQuiz();
  await checkAttemptTitle('Ngữ pháp');
  await checkBlankQuestion(grammarQuestion, 0, 1);
  await submitQuestions([grammarQuestion], [grammarQuestion.answer]);
  assert.equal(await scoreText(), '1/1 câu đúng');
  assert.equal(await rateText(), '100%');
  const grammarSkillResult = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  assert.equal(grammarSkillResult.missedRetryOf, mixedResult.id);
  assert.equal(grammarSkillResult.retrySkill, 'grammar');
  assert.deepEqual(grammarSkillResult.questions, [grammarQuestion]);
  assert.deepEqual(grammarSkillResult.answers, [{ questionId: grammarQuestion.id, selectedOption: grammarQuestion.answer }]);

  await page.go('/progress', mixedOffline);
  await observe(`document.documentElement.dataset.learningLeaving='yes'`);
  await page.send('Page.reload', { ignoreCache: true });
  await page.wait(`!!document.documentElement && !document.documentElement.dataset.learningLeaving && !!document.querySelector('${historyRowFor(grammarSkillResult.id)}')`);
  const latestFirst = (await savedResultIds()).reverse();
  const retryIds = [grammarSkillResult.id, vocabularyResult.id];
  assert.deepEqual(await displayedResultIds(topLevelResults), latestFirst.filter(id => !retryIds.includes(id)));
  assert.deepEqual(await displayedResultIds(childResults(mixedResult.id)), retryIds);
  assert.deepEqual(await displayedResultIds(childResults(perfectMixed.id)), []);
  assert.deepEqual((await displayedResultIds('[data-part=quiz-history-row][data-result-id]')).sort(), [...latestFirst].sort());
  const groupedReviewCases = [
    [mixedResult, mixedTitle, '4/6 câu đúng', '67%'],
    [grammarSkillResult, 'Luyện lại · Ngữ pháp', '1/1 câu đúng', '100%'],
    [vocabularyResult, 'Luyện lại · Từ vựng', '1/1 câu đúng', '100%'],
  ];
  for (const [result, title, score, rate] of [...groupedReviewCases, [perfectMixed, mixedTitle, '6/6 câu đúng', '100%']]) {
    const row = historyRowFor(result.id);
    assert.equal(await observe(`document.querySelector('${row} > [data-part=quiz-history-copy] :is(h3,h4)').textContent`), title);
    assert.equal(await observe(`document.querySelector('${row} > [data-part=quiz-history-copy] p').textContent`), `${score} · N5`);
    assert.equal(await observe(`document.querySelector('${row} > [data-part=quiz-history-actions] [data-part=score-tag]').textContent`), rate);
    assert.equal(await observe(`document.querySelector('${historyDetailsLink(result.id)}').getAttribute('href')`), `/quiz/results/${result.id}`);
  }
  passed('reloaded Progress groups both 1/1 skill retries under the 4/6 mixed result, newest first, with the separate 6/6 and every other result shown once');
  await observe(`document.querySelector('${mixedRow}').scrollIntoView({ block: 'center', behavior: 'instant' })`);
  await page.screenshot('mixed-skill-history');
  for (const [result, title] of groupedReviewCases) {
    await page.click(historyDetailsLink(result.id));
    await checkSavedReview(result, title);
    await page.go('/progress', mixedOffline);
  }
  passed('all three grouped links reopen the saved scores, questions, and explanations with the Learning API offline');

  await page.go('/quiz', mixedOffline);
  assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-history-retries]').length`), 0);
  assert.deepEqual(await displayedResultIds(topLevelResults), latestFirst);
  passed('Kiểm tra keeps the flat quiz history in reverse save order');

  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: false });
  await page.go('/progress', mixedOffline);
  assert.ok(await observe('document.documentElement.scrollWidth<=document.documentElement.clientWidth'));
  await observe(`document.querySelector('${historyDetailsLink(perfectMixed.id)}').focus()`);
  for (const [result] of groupedReviewCases) {
    const link = historyDetailsLink(result.id);
    await pressKey('Tab', 9);
    await page.wait(`document.activeElement.matches(${JSON.stringify(link)})`);
    assert.equal(await mobileLinkIsFocused(link, 6), true, result.id);
  }
  await page.screenshot('mixed-skill-history-320');
  await pressKey('Enter', 13);
  await checkSavedReview(vocabularyResult, 'Luyện lại · Từ vựng');
  passed('at 320px grouped history fits, Tab follows parent and child order with visible focus, and Enter opens the vocabulary result');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.screenshot('mixed-vocabulary-result');
  await clickResultButton('Làm lại');
  await readyQuiz();
  await checkAttemptTitle('Từ vựng');
  await checkBlankQuestion(vocabularyQuestion, 0, 1);
  await page.go('/progress', mixedOffline);
  await page.click(historyDetailsLink(mixedResult.id));
  await page.wait(`!!document.querySelector('[data-part=quiz-result-score]')`);
  assert.equal(await scoreText(), '4/6 câu đúng');
  assert.deepEqual(await visibleReview(), mixedQuestions.map(question => question.prompt));
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-explanation]')].map(item=>item.textContent)`),
    mixedQuestions.map(question => `Giải thích: ${question.explanation}`));
  await clickResultButton('Làm lại');
  await readyQuiz();
  assert.equal(await observe('location.search'), `?retry=${mixedResult.id}`);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-top] h1').textContent`), mixedTitle);
  assert.equal(await observe(`document.querySelectorAll('[data-part=quiz-desktop-nav] [data-part=qmap] button').length`), 6);
  assert.ok(await observe(`!document.querySelector('[data-part=quiz-answer-options] input').name.includes('${mixedResult.id}')`));
  for (const [index, question] of mixedQuestions.entries()) {
    await page.click(`[data-part=quiz-desktop-nav] [data-part=qmap] button:nth-child(${index + 1})`);
    await checkBlankQuestion(question, index, mixedQuestions.length);
  }
  assert.deepEqual(await calls(), {});
  assert.equal(await historyCount(), beforeMixed + 4);
  passed('Làm lại opens the same six blank snapshot questions with a new attempt and zero API requests');

  const olderMixed = [
    { ...mixedResult, id: 'mixed-without-snapshot', questions: undefined },
    { ...mixedResult, id: 'mixed-incomplete-snapshot', questions: mixedResult.questions.slice(1) },
    { ...mixedResult, id: 'mixed-without-skill', questions: mixedResult.questions.map(question =>
      question.id === 'v1-request' ? { ...question, skill: undefined } : question) },
    { ...mixedResult, id: 'mixed-without-source-lessons', questions: mixedResult.questions.map(question =>
      question.id === 'v1-request' ? { ...question, lessonId: 'unknown-source' }
        : question.id === 'g1-write' ? { ...question, lessonId: undefined } : question) },
  ];
  const standaloneRetries = [
    { ...vocabularyResult, id: 'mixed-retry-missing-parent', missedRetryOf: 'missing-parent' },
    { ...vocabularyResult, id: 'mixed-retry-invalid-parent', missedRetryOf: grammarResult.id },
  ];
  await observe(`(() => {
    const key = 'kotoba-prototype-v1';
    const prefs = JSON.parse(localStorage.getItem(key));
    prefs.quizResults.push(...${JSON.stringify([...olderMixed, ...standaloneRetries])});
    (prefs.history ??= []).push(3);
    localStorage.setItem(key, JSON.stringify(prefs));
  })()`);
  for (const result of standaloneRetries) {
    await page.go('/progress', mixedOffline);
    assert.ok((await displayedResultIds(topLevelResults)).includes(result.id));
    assert.equal(await observe(`document.querySelectorAll('${historyRowFor(result.id)}').length`), 1);
    await page.click(historyDetailsLink(result.id));
    await checkSavedReview(result, 'Luyện lại · Từ vựng');
  }
  passed('skill retries with a missing parent or a lesson parent remain standalone and open their saved reviews offline');
  for (const id of ['mixed-without-snapshot', 'mixed-incomplete-snapshot']) {
    await page.go('/progress', mixedOffline);
    const historyLink = `[data-part=quiz-history-row][data-result-id="${id}"] a`;
    assert.equal(await observe(`document.querySelector('${historyLink}').textContent`), 'Xem tóm tắt');
    await page.click(historyLink);
    await page.wait(`!!document.querySelector('[data-part=result-summary-only]')`);
    assert.equal(await scoreText(), '4/6 câu đúng');
    assert.equal(await rateText(), '67%');
    assert.deepEqual(await readBreakdown(skillsSection), []);
    assert.deepEqual(await calls(), {});
  }
  await page.go('/quiz/results/mixed-without-source-lessons', mixedOffline);
  assert.deepEqual(await readBreakdown(skillsSection), expectedSkills);
  assert.deepEqual(await lessonLinks(), {});
  assert.deepEqual(await visibleReview(), mixedQuestions.map(question => question.prompt));
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-explanation]')].map(item=>item.textContent)`),
    mixedQuestions.map(question => `Giải thích: ${question.explanation}`));
  passed('missing or invalid snapshots keep the saved summary and unknown sources keep explanations without lesson links');

  await page.go(mixedPath);
  await readyQuiz();
  const kanjiQuestions = mixedQuestions.filter(question => question.skill === 'Kanji');
  await submitQuestions(mixedQuestions, mixedQuestions.map(question =>
    question.id === kanjiQuestions[0].id ? (question.answer + 1) % question.options.length
      : question.id === kanjiQuestions[1].id ? null : question.answer));
  const kanjiSource = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  assert.deepEqual(await skillRetryActions(), [
    ['Kanji', 'Luyện lại (2 câu)', 'Luyện lại Kanji (2 câu)', skillRetryPath(kanjiSource.id, 'kanji')],
  ]);
  const callsBeforeKanjiRetry = await calls();
  await page.click(skillRetryLink(kanjiSource.id, 'kanji'));
  await readyQuiz();
  await checkAttemptTitle('Kanji');
  await submitQuestions(kanjiQuestions, kanjiQuestions.map(question => question.answer));
  assert.equal(await scoreText(), '2/2 câu đúng');
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-review]')].map(item=>item.dataset.questionId)`),
    kanjiQuestions.map(question => question.id));
  assert.deepEqual(await calls(), callsBeforeKanjiRetry);
  passed('a wrong and skipped Kanji produce one two-question retry in original order, blank and independently graded 2/2');

  const beforeInvalidSkillLinks = await historyCount();
  for (const [path, message, backPath] of [
    [skillRetryPath('missing-mixed-result', 'vocabulary'), /Không tìm thấy lượt luyện gốc/, '/progress'],
    [skillRetryPath(mixedResult.id, 'constructor'), /Kỹ năng cần luyện lại không hợp lệ/, mixedResultPath],
    [skillRetryPath(mixedResult.id, ''), /Kỹ năng cần luyện lại không hợp lệ/, mixedResultPath],
    [missedPath(mixedResult.id), /Hãy chọn một kỹ năng/, mixedResultPath],
    [skillRetryPath(grammarResult.id, 'grammar'), /cần một kết quả Luyện tổng hợp N5/, `/quiz/results/${grammarResult.id}`],
    [skillRetryPath(mixedResult.id, 'kanji'), /Kanji không có câu sai hoặc bỏ qua/, mixedResultPath],
    [skillRetryPath(perfectMixed.id, 'grammar'), /Ngữ pháp không có câu sai hoặc bỏ qua/, `/quiz/results/${perfectMixed.id}`],
    ...['mixed-without-snapshot', 'mixed-incomplete-snapshot', 'mixed-without-skill'].map(id =>
      [skillRetryPath(id, 'vocabulary'), /Cần bản chụp câu hỏi, kỹ năng và lựa chọn đã lưu đầy đủ/, `/quiz/results/${id}`]),
  ]) {
    await page.go(path, mixedOffline);
    await alert();
    assert.match(await observe(`document.querySelector('[role=alert] :is(p, [data-slot=empty-description])').textContent`), message);
    assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
    assert.equal(await observe(`document.querySelector('[role=alert] a').getAttribute('href')`), backPath);
    await page.click('[role=alert] a');
    await page.wait(`location.pathname===${JSON.stringify(backPath)}`);
    assert.deepEqual(await calls(), {});
  }
  assert.equal(await historyCount(), beforeInvalidSkillLinks);
  passed('invalid skill retry links show a reason and a working return link without starting a quiz or fetching questions');

  await page.go('/quiz', mixedOffline);
  await observe(`(() => {
    const [level, skill] = document.querySelectorAll('[data-part=quiz-setup] select');
    level.value = 'N5';
    level.dispatchEvent(new Event('change', { bubbles: true }));
    skill.value = 'Kanji';
    skill.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await page.click('[data-part=quiz-setup] [data-variant=default]');
  await readyQuiz();
  assert.equal(await observe(`document.querySelector('[data-part=quiz-top] h1').textContent`), 'Bài kiểm tra tự chọn');
  const customQuestions = JSON.parse(await readFile(new URL('../../../shared/api-contracts/learning-k1/questions.json', import.meta.url), 'utf8'));
  await submitQuestions(customQuestions, [0, null, null, null]);
  assert.equal(await scoreText(), '1/4 câu đúng');
  assert.equal(await rateText(), '25%');
  const customResult = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  assert.equal(customResult.type, 'custom');
  assert.deepEqual(await calls(), {});
  passed('custom N5 Kanji quiz still uses its local question bank and saves a graded result while the API is offline');

  const readingQuestions = await readingFixture('questions');
  const readingQuizPath = '/quiz?lessonId=r1';
  const readingPassage = '[data-part=reading-passage] [lang=ja]';
  const readingApiPaths = () => observe(`[...new Set(window.__learningTest.calls.map(call=>call.path))]`);
  const checkReadingPassage = async (width = 1440) => {
    assert.deepEqual(await observe(`[...document.querySelectorAll('${readingPassage}')].map(item=>item.textContent)`), [readingLesson.passage]);
    assert.ok(await observe(`(() => {
      const passage = document.querySelector('${readingPassage}');
      const styles = getComputedStyle(passage);
      const fontSize = parseFloat(styles.fontSize);
      const range = document.createRange();
      range.selectNodeContents(passage);
      const lines = [...range.getClientRects()];
      const bounds = passage.getBoundingClientRect();
      return innerWidth === ${width} && document.documentElement.scrollWidth <= document.documentElement.clientWidth
        && bounds.width > 0 && bounds.left >= 0 && bounds.right <= document.documentElement.clientWidth
        && fontSize >= 16 && parseFloat(styles.lineHeight) >= 1.5 * fontSize
        && lines.length >= ${width === 320 ? 2 : 1}
        && lines.every(line => line.left >= bounds.left - 1 && line.right <= bounds.right + 1);
    })()`), `The reading passage wraps and fits at ${width}px`);
  };
  await page.go('/library');
  await readyCatalog();
  await selectLibraryFilter('level', 'N5');
  await selectLibraryFilter('skill', 'Đọc hiểu');
  await togglePractice(true);
  const readingTitles = seededLessons.filter(lesson => lesson.skill === readingLesson.skill).map(lesson => lesson.title);
  const readingLibraryUrl = await observe('location.pathname+location.search');
  await expectLibraryTitles(readingTitles);
  assert.equal(await observe(`document.querySelector('[data-part=lesson-practice-label]').textContent`), 'Có bài luyện');
  assert.deepEqual(await observe(`fetch('/api/lessons?level=N5').then(response=>response.json()).then(rows=>rows
    .filter(row=>row.id==='r1').map(({id,skill,questionCount})=>({id,skill,questionCount})))`),
    [{ id: 'r1', skill: 'Đọc hiểu', questionCount: 3 }]);
  await openLesson(readingLesson.title);
  await page.wait(`location.pathname==='/learn/r1' && !!document.querySelector('${readingPassage}')`);
  await checkReadingPassage();
  await page.screenshot('r1-lesson-desktop');
  await page.click('[data-part=back-link]');
  await readyCatalog();
  assert.equal(await observe('location.pathname+location.search'), readingLibraryUrl);
  await expectLibraryTitles(readingTitles);
  await openLesson(readingLesson.title);
  await page.wait(`!!document.querySelector('[data-part=practice-callout] a')`);
  await page.click('[data-part=practice-callout] a');
  await readyQuiz();
  assert.equal(await observe('location.pathname+location.search'), readingQuizPath);
  assert.deepEqual(await readingApiPaths(), ['/api/lessons/r1', '/api/lessons/r1/questions']);
  await checkReadingPassage();
  passed('N5 Reading and practice filters show r1 once, with three API questions, a desktop passage and preserved library filters');

  const beforeReading = await historyCount();
  const readingChoices = [0, 0, null];
  const readingStates = ['correct', 'incorrect', 'skipped'];
  await submitQuestions(readingQuestions, readingChoices);
  assert.equal(await scoreText(), '1/3 câu đúng');
  assert.equal(await rateText(), '33%');
  assert.deepEqual(await answerStates(), readingStates);
  await checkReadingPassage();
  const readingOriginal = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  assert.equal(readingOriginal.lessonId, 'r1');
  assert.equal(readingOriginal.passage, readingLesson.passage);
  assert.deepEqual(readingOriginal.questions, readingQuestions);
  assert.deepEqual(readingOriginal.answers.map(answer => answer.selectedOption), readingChoices);
  passed('the r1 original saves the passage, three ordered questions and the 1/3 (33%) score');

  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: false });
  await page.go('/learn/r1');
  await page.wait(`!!document.querySelector('${readingPassage}')`);
  assert.deepEqual(await readingApiPaths(), ['/api/lessons/r1']);
  await checkReadingPassage(320);
  await page.screenshot('r1-lesson-320');
  await page.go(readingQuizPath);
  await readyQuiz();
  assert.deepEqual(await readingApiPaths(), ['/api/lessons/r1', '/api/lessons/r1/questions']);
  assert.equal(await observe(`document.querySelector('[data-part=quiz-top] h1').textContent`), readingLesson.title);
  await checkBlankQuestion(readingQuestions[0], 0, 3);
  await checkReadingPassage(320);
  await page.screenshot('r1-quiz-320');
  passed('direct r1 lesson and quiz routes use the real API and the passage wraps without overflow at 320px');

  await page.go(readingQuizPath, learningOffline);
  await alert();
  assert.match(await observe(`document.querySelector('[role=alert] :is(p, [data-slot=empty-description])').textContent`), /Không thể kết nối/);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
  await page.go('/progress', learningOffline);
  await page.click(historyDetailsLink(readingOriginal.id));
  await checkSavedReview(readingOriginal, `Luyện bài: ${readingLesson.title}`);
  assert.equal(await observe(`document.querySelector('${missedAction}').textContent`), 'Luyện lại câu sai và bỏ qua (2 câu)');
  await page.click(missedAction);
  await readyQuiz();
  assert.equal(await observe('location.pathname+location.search'), missedPath(readingOriginal.id));
  await checkReadingPassage(320);
  const readingMissed = readingQuestions.slice(1);
  await submitQuestions(readingMissed, readingMissed.map(question => question.answer));
  assert.equal(await scoreText(), '2/2 câu đúng');
  assert.equal(await rateText(), '100%');
  assert.deepEqual(await answerStates(), ['correct', 'correct']);
  const readingRetry = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  assert.notEqual(readingRetry.id, readingOriginal.id);
  assert.equal(readingRetry.missedRetryOf, readingOriginal.id);
  assert.equal(readingRetry.passage, readingLesson.passage);
  assert.deepEqual(readingRetry.questions, readingMissed);
  assert.equal(await historyCount(), beforeReading + 2);
  assert.deepEqual(await calls(), {});
  passed('the r1 missed retry opens only the incorrect and skipped questions offline and independently scores 2/2');

  await page.go('/progress', learningOffline);
  await observe(`document.documentElement.dataset.learningLeaving='yes'`);
  await page.send('Page.reload', { ignoreCache: true });
  await page.wait(`document.documentElement && !document.documentElement.dataset.learningLeaving
    && !!document.querySelector('${historyRowFor(readingRetry.id)}')`);
  for (const [result, title, rate, states] of [
    [readingRetry, `Luyện lại câu sai và bỏ qua · ${readingLesson.title}`, '100%', ['correct', 'correct']],
    [readingOriginal, `Luyện bài: ${readingLesson.title}`, '33%', readingStates],
  ]) {
    const row = historyRowFor(result.id);
    assert.equal(await observe(`document.querySelectorAll('${row}').length`), 1);
    assert.equal(await observe(`document.querySelector('${row} h3').textContent`), title);
    assert.equal(await observe(`document.querySelector('${row} [data-part=score-tag]').textContent`), rate);
    await page.click(historyDetailsLink(result.id));
    await checkSavedReview(result, title);
    assert.equal(await rateText(), rate);
    assert.deepEqual(await answerStates(), states);
    await checkReadingPassage(320);
    await page.screenshot(`r1-${result.missedRetryOf ? 'retry' : 'original'}-result-320`);
    await clickResultButton('Làm lại');
    await readyQuiz();
    await checkReadingPassage(320);
    for (const [index, question] of result.questions.entries()) {
      await checkBlankQuestion(question, index, result.questions.length);
      if (index < result.questions.length - 1) await page.click('[data-part=quiz-step-controls] [data-variant=default]');
    }
    assert.deepEqual(await calls(), {});
    await page.go('/progress', learningOffline);
  }
  assert.equal(await historyCount(), beforeReading + 2);
  passed('reloaded Progress opens both saved r1 passages, explanations and scores, and both full replays work offline');

  const listeningFixture = async name => JSON.parse(await readFile(new URL(`../../../shared/api-contracts/listening-l1/${name}.json`, import.meta.url), 'utf8'));
  const [listeningLesson, listeningQuestions] = await Promise.all([listeningFixture('lesson'), listeningFixture('questions')]);
  const { audioPath, transcript } = listeningLesson.listening;
  const listeningQuizPath = '/quiz?lessonId=l1';
  const listeningListPath = '/api/listening/lessons?level=N5';
  const listeningDetailPath = '/api/listening/lessons/l1';
  const listeningQuestionsPath = `${listeningDetailPath}/questions`;
  const attemptedApiPaths = () => observe(`[...new Set(window.__learningTest.calls.map(call=>call.path))]`);
  const listeningOffline = {
    listeningList: { network: true }, listeningLesson: { network: true }, listeningQuestions: { network: true },
  };
  const savedListeningOffline = { ...learningOffline, ...listeningOffline };
  const listeningChoices = [0, 0, null];
  const legacyListeningResultPath = process.env.LEGACY_LISTENING_RESULT_PATH;
  // Mirror the Sprint 10 saved shape without using the current grading implementation.
  const legacyListeningResult = legacyListeningResultPath ? JSON.parse(await readFile(legacyListeningResultPath, 'utf8')) : {
    id: 'l1-before-listening-service', type: 'lesson', level: listeningLesson.level, lessonId: listeningLesson.id,
    lessonTitle: listeningLesson.title, listening: listeningLesson.listening,
    startedAt: '2026-12-20T03:00:00.000Z', submittedAt: '2026-12-20T03:01:00.000Z',
    questions: listeningQuestions, questionIds: listeningQuestions.map(question => question.id),
    answers: listeningQuestions.map((question, index) => ({ questionId: question.id, selectedOption: listeningChoices[index] })),
    correctCount: 1, totalCount: 3,
  };
  assert.deepEqual([legacyListeningResult.type, legacyListeningResult.lessonId, legacyListeningResult.correctCount, legacyListeningResult.totalCount],
    ['lesson', 'l1', 1, 3]);
  assert.deepEqual(legacyListeningResult.listening, listeningLesson.listening);
  assert.deepEqual(legacyListeningResult.questions, listeningQuestions);
  assert.deepEqual(legacyListeningResult.answers.map(answer => answer.selectedOption), listeningChoices);
  await observe(`(() => {
    const key = 'kotoba-prototype-v1';
    const prefs = JSON.parse(localStorage.getItem(key));
    prefs.quizResults.push(${JSON.stringify(legacyListeningResult)});
    localStorage.setItem(key, JSON.stringify(prefs));
  })()`);
  const audio = `document.querySelector('[data-part=listening-player] audio')`;
  const listeningControl = name => `[...document.querySelectorAll('[data-part=listening-player] button')]
    .find(button => (button.getAttribute('aria-label') ?? button.textContent.trim()) === ${JSON.stringify(name)})`;
  const readyListeningAudio = async () => {
    await page.wait(`${audio}?.readyState >= 1 && Number.isFinite(${audio}.duration) && ${audio}.duration > 2`);
    assert.deepEqual(await observe(`(() => {
      const source = new URL(${audio}.currentSrc);
      return [source.origin === location.origin, source.pathname];
    })()`), [true, audioPath]);
  };
  const activateAudio = async name => {
    await page.wait(`!!(${listeningControl(name)}) && !(${listeningControl(name)}).disabled`);
    await observe(`(${listeningControl(name)}).focus()`);
    await pressKey('Enter', 13);
  };
  const checkTranscript = async () => {
    assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=listening-transcript] > div')].map(line => ({
      speaker: line.querySelector('dt[lang=ja]').textContent, text: line.querySelector('dd[lang=ja]').textContent,
    }))`), transcript);
  };
  const checkNoTranscript = async () => {
    assert.equal(await observe(`!!document.querySelector('[data-part=listening-transcript]')`), false);
  };

  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.go('/library');
  await readyCatalog();
  await selectLibraryFilter('level', 'N5');
  await selectLibraryFilter('skill', listeningLesson.skill);
  await togglePractice(true);
  await readyCatalog();
  await expectLibraryTitles([listeningLesson.title]);
  assert.equal(await observe(`document.querySelector('[data-part=lesson-practice-label]').textContent`), 'Có bài luyện');
  assert.deepEqual(await observe(`fetch('${listeningListPath}').then(response=>response.json()).then(rows=>rows
    .filter(row=>row.id==='l1').map(({id,skill,questionCount})=>({id,skill,questionCount})))`),
    [{ id: 'l1', skill: 'Nghe hiểu', questionCount: 3 }]);
  await openLesson(listeningLesson.title);
  await page.wait(`location.pathname==='/learn/l1' && !!(${audio})`);
  assert.deepEqual(await attemptedApiPaths(), [listeningDetailPath]);
  await readyListeningAudio();
  const disclosure = '[data-part=listening-transcript-disclosure]';
  assert.equal(await observe(`document.querySelector('${disclosure}').open`), false);
  await observe(`document.querySelector('${disclosure} > summary').focus()`);
  await pressKey('Enter', 13);
  assert.equal(await observe(`document.querySelector('${disclosure}').open`), true);
  await checkTranscript();
  await activateAudio('Phát');
  await page.wait(`!${audio}.paused && ${audio}.currentTime > 1.1`);
  await activateAudio('Tạm dừng');
  await page.wait(`${audio}.paused`);
  const pausedTime = await observe(`${audio}.currentTime`);
  await pause(250);
  assert.equal(await observe(`${audio}.currentTime`), pausedTime);
  assert.ok(await observe(`(() => {
    const progress = document.querySelector('[data-part=listening-player-progress]');
    const time = document.querySelector('[data-part=listening-player-time]').textContent;
    return Math.abs(Number(progress.getAttribute('aria-valuenow')) - ${audio}.currentTime) < 0.1 && Number(progress.getAttribute('aria-valuemax')) === ${audio}.duration
      && !time.startsWith('0:00');
  })()`));
  await activateAudio('Nghe lại');
  await page.wait(`!${audio}.paused && ${audio}.currentTime < ${pausedTime - 0.4}`);
  await activateAudio('Tạm dừng');
  await page.screenshot('l1-lesson-desktop');
  await page.click('[data-part=practice-callout] a');
  await readyQuiz();
  assert.equal(await observe('location.pathname+location.search'), listeningQuizPath);
  await readyListeningAudio();
  await checkNoTranscript();
  assert.deepEqual(await attemptedApiPaths(), [listeningDetailPath, listeningQuestionsPath]);
  assert.deepEqual(await observe(`fetch('${listeningDetailPath}').then(response=>response.json())`), listeningLesson);
  assert.deepEqual(await observe(`fetch('${listeningQuestionsPath}').then(response=>response.json())`), listeningQuestions);
  const [learningList, oldLessonStatus, oldQuestionsStatus] = await Promise.all([
    fetch(`${base}/api/lessons?level=N5`).then(response => response.json()),
    fetch(`${base}/api/lessons/l1`).then(response => response.status),
    fetch(`${base}/api/lessons/l1/questions`).then(response => response.status),
  ]);
  assert.equal(learningList.some(lesson => lesson.id === 'l1'), false);
  assert.deepEqual([oldLessonStatus, oldQuestionsStatus], [404, 404]);
  passed('the N5 listening filter shows l1 once from the Listening Service, retired Learning routes return 404, and lesson audio plays, pauses and restarts');

  const { detail, examples, listening, ...listeningMetadata } = listeningLesson;
  const staleLearningL1 = { ...listeningMetadata, title: 'Bài nghe từ danh sách Learning cũ', questionCount: 2 };
  const combinedCatalog = '/library?level=N5&practice=1';
  await page.go(combinedCatalog, { ...listeningOffline, list: { append: staleLearningL1 } });
  const readyLearningWhileListeningFails = () => page.wait(`!!document.querySelector('${listeningCatalogStatus} [role=alert]')
    && !document.querySelector('${learningCatalogStatus}') && !!document.querySelector('[data-part=library-grid] [data-part=lesson-card]')`);
  await readyLearningWhileListeningFails();
  assert.match(await observe(`document.querySelector('${listeningCatalogStatus} [role=alert] :is(p, [data-slot=empty-description])').textContent`), /Không thể kết nối/);
  await expectLibraryTitles(n5PracticeTitles.filter(title => title !== listeningLesson.title));
  await openLesson(k2Lesson.title);
  await page.wait(`location.pathname==='/learn/k2' && !!document.querySelector('[data-part=detail-panel]')`);
  assert.deepEqual(await attemptedApiPaths(), ['/api/lessons/k2']);
  const callsBeforeReturn = await observe('window.__learningTest.listeningListCalls.length');
  await page.click('[data-part=back-link]');
  // The page retries a failed list when it opens; until then it still shows the old error.
  await page.wait(`window.__learningTest.listeningListCalls.length>${callsBeforeReturn}`);
  await readyLearningWhileListeningFails();
  const failedListeningListCalls = await observe('window.__learningTest.listeningListCalls.length');
  const successfulLearningListCalls = await observe('window.__learningTest.listCalls.length');
  await observe('delete window.__learningTest.rules.listeningList');
  await page.click(`${listeningCatalogStatus} button`);
  await readyCatalog();
  assert.equal(await observe('window.__learningTest.listeningListCalls.length'), failedListeningListCalls + 1);
  assert.equal(await observe('window.__learningTest.listCalls.length'), successfulLearningListCalls);
  assert.equal(await observe('location.pathname+location.search'), combinedCatalog);
  await expectLibraryTitles(n5PracticeTitles);
  passed('a Listening catalog outage preserves Learning lessons and one catalog retry restores the Listening-owned l1');

  await page.go('/learn/l1', listeningOffline);
  await page.wait(`!!document.querySelector('section[aria-label="bài học l1"] [role=alert]')`);
  assert.match(await observe(`document.querySelector('section[aria-label="bài học l1"] [role=alert] :is(p, [data-slot=empty-description])').textContent`), /Không thể kết nối/);
  assert.equal(await observe(`!!(${audio})`), false);
  assert.deepEqual(await attemptedApiPaths(), [listeningDetailPath]);
  const failedListeningDetail = await calls();
  await observe('delete window.__learningTest.rules.listeningLesson');
  await retryResource('lesson', 'l1');
  await readyListeningAudio();
  assert.deepEqual(await calls(), { listeningLesson: failedListeningDetail.listeningLesson + 1 });

  await page.go(listeningQuizPath, { listeningQuestions: { network: true } });
  await page.wait(`!!document.querySelector('section[aria-label="câu hỏi l1"] [role=alert]')
    && !document.querySelector('section[aria-label="bài học l1"] [role=status]')`);
  assert.match(await observe(`document.querySelector('section[aria-label="câu hỏi l1"] [role=alert] :is(p, [data-slot=empty-description])').textContent`), /Không thể kết nối/);
  assert.equal(await observe(`!!document.querySelector('[data-part=quiz-answer-options]')`), false);
  assert.deepEqual(await attemptedApiPaths(), [listeningDetailPath, listeningQuestionsPath]);
  const failedListeningQuiz = await calls();
  await observe('delete window.__learningTest.rules.listeningQuestions');
  await retryResource('questions', 'l1');
  await readyQuiz();
  await readyListeningAudio();
  assert.deepEqual(await calls(), { ...failedListeningQuiz, listeningQuestions: failedListeningQuiz.listeningQuestions + 1 });
  passed('direct l1 lesson and quiz reuse the existing errors and retry only the affected Listening API endpoint');

  await page.send('Network.setBlockedURLs', { urls: [...blockedFonts, `*${audioPath}*`] });
  try {
    await page.go('/learn/l1');
    await page.wait(`!!document.querySelector('[data-part=listening-player] [role=alert]') && !!(${listeningControl('Thử lại')})`);
    assert.ok(await observe(`!!${audio}.error`));
  } finally {
    await page.send('Network.setBlockedURLs', { urls: blockedFonts });
  }
  await activateAudio('Thử lại');
  await readyListeningAudio();
  await activateAudio('Phát');
  await page.wait(`!${audio}.paused && ${audio}.currentTime > 0.25`);
  assert.equal(await observe(`!!document.querySelector('[data-part=listening-player] [role=alert]')`), false);
  passed('direct l1 lesson reports a blocked WAV and Thử lại reloads the restored recording');

  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: false });
  const beforeListening = await historyCount();
  await page.go(listeningQuizPath);
  await readyQuiz();
  await readyListeningAudio();
  assert.deepEqual(await attemptedApiPaths(), [listeningDetailPath, listeningQuestionsPath]);
  assert.ok(await observe(`(() => {
    const bounds = document.querySelector('[data-part=listening-player]').getBoundingClientRect();
    return innerWidth === 320 && document.documentElement.scrollWidth <= innerWidth
      && bounds.left >= 0 && bounds.right <= document.documentElement.clientWidth;
  })()`));
  await checkNoTranscript();
  await activateAudio('Phát');
  await page.wait(`!${audio}.paused && ${audio}.currentTime > 0.6`);
  await pressKey('Tab', 9);
  assert.equal(await observe(`document.activeElement === (${listeningControl('Nghe lại')})`), true);
  assert.equal(await mobileLinkIsFocused('[data-part=listening-player] button'), true);
  await pressKey('Enter', 13);
  await page.wait(`!${audio}.paused && ${audio}.currentTime < 0.4`);
  await activateAudio('Tạm dừng');
  await page.screenshot('l1-quiz-320');
  const keyboardQuizControl = async selector => {
    await observe(`document.querySelector(${JSON.stringify(selector)}).focus()`);
    if (selector.startsWith('[data-part=quiz-answer-options]')) await pressKey(' ', 32);
    else await pressKey('Enter', 13);
  };
  await submitQuestions(listeningQuestions, listeningChoices, keyboardQuizControl);
  assert.equal(await scoreText(), '1/3 câu đúng');
  assert.equal(await rateText(), '33%');
  const listeningStates = ['correct', 'incorrect', 'skipped'];
  assert.deepEqual(await answerStates(), listeningStates);
  assert.deepEqual(await observe(`[...document.querySelectorAll('[data-part=answer-choices] > div:last-child dd')].map(answer => answer.textContent)`),
    listeningQuestions.map(({ options, answer }) => `${'ABCD'[answer]}. ${options[answer]}`));
  await checkTranscript();
  const listeningOriginal = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  assert.equal(listeningOriginal.lessonId, 'l1');
  assert.deepEqual(listeningOriginal.answers.map(answer => answer.selectedOption), listeningChoices);
  assert.deepEqual(listeningOriginal.questions, listeningQuestions);
  assert.deepEqual(listeningOriginal.listening, listeningLesson.listening);
  passed('the direct l1 quiz keeps the transcript hidden, plays with keyboard controls at 320px, and A/A/blank scores 1/3 with review');

  await page.go('/progress', savedListeningOffline);
  await page.click(historyDetailsLink(listeningOriginal.id));
  await checkSavedReview(listeningOriginal, `Luyện bài: ${listeningLesson.title}`);
  await page.click(missedAction);
  await readyQuiz();
  assert.equal(await observe('location.pathname+location.search'), missedPath(listeningOriginal.id));
  await readyListeningAudio();
  await checkNoTranscript();
  const listeningMissed = listeningQuestions.slice(1);
  await submitQuestions(listeningMissed, listeningMissed.map(question => question.answer));
  assert.equal(await scoreText(), '2/2 câu đúng');
  assert.equal(await rateText(), '100%');
  assert.deepEqual(await answerStates(), ['correct', 'correct']);
  const listeningRetry = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  assert.equal(listeningRetry.missedRetryOf, listeningOriginal.id);
  assert.deepEqual(listeningRetry.listening, listeningOriginal.listening);
  assert.deepEqual(listeningRetry.questions, listeningMissed);
  assert.equal(await historyCount(), beforeListening + 2);
  passed('l1 missed retry opens the two saved questions in order with blank choices and independently scores 2/2');

  await page.go('/progress', savedListeningOffline);
  await observe(`document.documentElement.dataset.learningLeaving='yes'`);
  await page.send('Page.reload', { ignoreCache: true });
  await page.wait(`document.documentElement && !document.documentElement.dataset.learningLeaving
    && !!document.querySelector('${historyRowFor(listeningRetry.id)}')`);
  for (const [result, title, rate] of [
    [listeningRetry, `Luyện lại câu sai và bỏ qua · ${listeningLesson.title}`, '100%'],
    [listeningOriginal, `Luyện bài: ${listeningLesson.title}`, '33%'],
    [legacyListeningResult, `Luyện bài: ${listeningLesson.title}`, '33%'],
  ]) {
    const row = historyRowFor(result.id);
    assert.equal(await observe(`document.querySelectorAll('${row}').length`), 1);
    assert.equal(await observe(`document.querySelector('${row} [data-part=score-tag]').textContent`), rate);
    await page.click(historyDetailsLink(result.id));
    await checkSavedReview(result, title);
    await checkTranscript();
    await readyListeningAudio();
    await activateAudio('Phát');
    await page.wait(`!${audio}.paused && ${audio}.currentTime > 0.25`);
    await clickResultButton('Làm lại');
    await readyQuiz();
    await readyListeningAudio();
    await checkNoTranscript();
    for (const [index, question] of result.questions.entries()) {
      await checkBlankQuestion(question, index, result.questions.length);
      if (index < result.questions.length - 1) await page.click('[data-part=quiz-step-controls] [data-variant=default]');
    }
    assert.deepEqual(await calls(), {});
    await page.go('/progress', savedListeningOffline);
  }
  await page.click(historyDetailsLink(legacyListeningResult.id));
  await checkSavedReview(legacyListeningResult, `Luyện bài: ${listeningLesson.title}`);
  await page.click(missedAction);
  await readyQuiz();
  await readyListeningAudio();
  await checkNoTranscript();
  assert.equal(await observe('location.pathname+location.search'), missedPath(legacyListeningResult.id));
  for (const [index, question] of listeningMissed.entries()) {
    await checkBlankQuestion(question, index, listeningMissed.length);
    if (index < listeningMissed.length - 1) await page.click('[data-part=quiz-step-controls] [data-variant=default]');
  }
  assert.deepEqual(await calls(), {});
  assert.equal(await historyCount(), beforeListening + 2);
  const legacySource = legacyListeningResultPath ? 'a result captured before the move' : 'a Sprint 10-format fixture';
  passed(`after reloading Progress, l1 attempts from Listening and ${legacySource} reopen, replay and retry from snapshots with both APIs offline`);

  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.go('/mock');
  await observe(`(() => {
    const level = document.querySelector('[data-part=mock-level-label] select');
    level.value = 'N5';
    level.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await page.wait(`!document.querySelector('[data-part=mock-config-bottom] button').disabled`);
  await page.click('[data-part=mock-config-bottom] button');
  await readyQuiz();
  await page.click('[data-part=quiz-answer-options] input[value="0"]');
  await page.click('[data-part=mock-exam-sections] button:nth-of-type(2)');
  assert.equal(await observe(`document.querySelector('[data-part=mock-exam-sections] [aria-current=step]').textContent`), 'Đọc hiểu (3)');
  assert.equal(await questionPrompt(), `Đọc thông báo sau:\n${readingLesson.passage}\n\n図書館はいつ休みですか。`);
  await page.click('[data-part=quiz-step-controls] [data-variant=default]');
  assert.equal(await questionPrompt(), `Đọc thông báo sau:\n${readingLesson.passage}\n\n月曜日、図書館は何時まで開いていますか。`);
  await page.click('[data-part=mock-exam-toolbar] button');
  await page.wait(`!!document.querySelector('[role=dialog]')`);
  await page.click('[role=dialog] [data-variant=default]');
  await page.wait(`!!document.querySelector('#mock-section-results-title')`);
  assert.equal(await scoreText(), '1/9 câu đúng');
  assert.equal(await observe(`document.querySelector('#mock-section-results-title').textContent`), 'Kết quả theo phần');
  assert.deepEqual(await readBreakdown('[data-part=mock-section-results]'), [
    ['Kiến thức ngôn ngữ', '1/4 câu đúng', '0 sai · 3 bỏ qua'],
    ['Đọc hiểu', '0/3 câu đúng', '0 sai · 3 bỏ qua'],
    ['Hội thoại mẫu', '0/2 câu đúng', '0 sai · 2 bỏ qua'],
  ]);
  assert.deepEqual(await readBreakdown(skillsSection), []);
  assert.deepEqual(await lessonLinks(), {});
  passed('the mock exam keeps its two original library prompts, Kết quả theo phần and all three section counts');

  const mockResult = await observe(`JSON.parse(localStorage.getItem('kotoba-prototype-v1')).quizResults.at(-1)`);
  await page.go('/progress', mixedOffline);
  const legacyRow = '[data-part=quiz-history-list] > [data-part=quiz-history-row]:not([data-result-id])';
  assert.equal(await observe(`document.querySelector('${legacyRow} h3').textContent`), 'Kết quả đã lưu trước đây / thi thử');
  assert.equal(await observe(`document.querySelector('${legacyRow} p').textContent`), '3 câu đúng');
  assert.equal(await observe(`document.querySelectorAll('${legacyRow} :is([data-part=score-tag],a)').length`), 0);
  for (const [result, title] of [
    [grammarResult, 'Luyện bài: 〜てください'],
    [retryResult, 'Luyện lại câu sai và bỏ qua · 〜てください'],
    [customResult, 'Bài kiểm tra tự chọn'],
    [mockResult, 'Thi thử · Đề luyện N5 mẫu · Toàn đề mẫu'],
  ]) {
    assert.ok((await displayedResultIds(topLevelResults)).includes(result.id));
    assert.equal(await observe(`document.querySelector('${historyRowFor(result.id)} h3').textContent`), title);
    await page.click(historyDetailsLink(result.id));
    await checkSavedReview(result, title);
    await page.go('/progress', mixedOffline);
  }
  passed('lesson practice, lesson retries, custom quizzes, mock exams and numeric legacy scores keep their own Progress rows');

  assert.deepEqual(page.exceptions, []);
  console.log(`${cases.length} browser scenarios passed`);
} catch (error) {
  try {
    console.error(`Screenshot: ${await page.screenshot('failure')}`);
  } catch (screenshotError) {
    console.error('Could not capture the failure screenshot:', screenshotError.message);
  }
  throw error;
} finally {
  await browser.send('Target.disposeBrowserContext', { browserContextId });
  page.ws.close();
  browser.ws.close();
}
