// Review list, review sessions and the daily quiz goal, in a real browser.
// Needs Vite, the Gateway and all four services. Registers one account, so use temporary databases.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { CdpConnection, waitFor } from './browser-cdp.mjs';

const web = new URL(process.env.WEB_TEST_URL || 'http://127.0.0.1:5176');
const cdp = new URL(process.env.BROWSER_CDP_URL || 'http://127.0.0.1:9230');
const prefsKey = 'kotoba-prototype-v1';
const activityKey = 'kotoba-activity-v1';

const contract = async path => JSON.parse(await readFile(new URL(`../../../shared/api-contracts/${path}`, import.meta.url), 'utf8'));
const k1 = await contract('learning-k1/questions.json');
const k2 = await contract('learning-k2/questions.json');
const r1 = await contract('learning-r1/questions.json');
const r1Lesson = await contract('learning-r1/lesson.json');
const l1 = await contract('listening-l1/questions.json');
const l1Lesson = await contract('listening-l1/lesson.json');

const { webSocketDebuggerUrl } = await (await fetch(new URL('/json/version', cdp))).json();
const browser = await CdpConnection.open(webSocketDebuggerUrl);
const { browserContextId } = await browser.send('Target.createBrowserContext');
const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
const tab = await waitFor(async () =>
  (await (await fetch(new URL('/json/list', cdp))).json()).find(item => item.id === targetId), 'browser tab');
const page = await CdpConnection.open(tab.webSocketDebuggerUrl);
await page.send('Page.enable');
await page.send('Runtime.enable');
await page.send('Network.enable');
await page.send('Network.setBlockedURLs', { urls: ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*'] });

const js = value => JSON.stringify(value);
const q = selector => `document.querySelector(${js(selector)})`;
const texts = selector => page.evaluate(`[...document.querySelectorAll(${js(selector)})].map(node => node.textContent.trim())`);
const prefs = () => page.evaluate(`JSON.parse(localStorage.getItem(${js(prefsKey)}) || '{}')`);

async function go(path) {
  await page.evaluate("document.documentElement.dataset.qaLeaving = '1'");
  await page.send('Page.navigate', { url: new URL(path, web).href });
  await page.wait(`document.documentElement && !document.documentElement.dataset.qaLeaving
    && !!document.querySelector('.page-container')`, path);
}

async function click(selector) {
  await page.wait(`!!${q(selector)} && !${q(selector)}.disabled`, selector);
  await page.evaluate(`${q(selector)}.click()`, true);
}

async function clickText(selector, label) {
  const node = `[...document.querySelectorAll(${js(selector)})].find(item => item.textContent.trim().startsWith(${js(label)}))`;
  await page.wait(`!!(${node}) && !(${node}).disabled`, label);
  await page.evaluate(`(${node}).click()`, true);
}

async function setValue(selector, index, value) {
  await page.wait(`!!document.querySelectorAll(${js(selector)})[${index}]`, selector);
  await page.evaluate(`(() => {
    const node = document.querySelectorAll(${js(selector)})[${index}];
    const prototype = node instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(node, ${js(value)});
    node.dispatchEvent(new Event(node instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  })()`);
}

async function seed(review) {
  await go('/');
  await page.evaluate(`localStorage.clear(); localStorage.setItem(${js(prefsKey)},
    ${js(JSON.stringify({ review, goal: 20, language: 'English', notifyDaily: true }))})`);
}

const rows = () => texts('.review-row .review-content b');
const check = title => click(`.review-row:nth-child(${title}) input[type=checkbox]`);

async function startSession(skill, mode) {
  await setValue('.setup-card select', 0, skill);
  await setValue('.setup-card select', 1, mode);
  await clickText('.setup-card button', 'Bắt đầu');
}

// Answer every card with the right option and return the prompts that were asked.
async function playReviewQuiz(questions, inspect = async () => {}) {
  for (const [index, question] of questions.entries()) {
    await page.wait(`${q('.review-question')}?.textContent === ${js(question.prompt)}`, question.id);
    assert.equal((await texts('.page-heading .eyebrow'))[0], `TRẮC NGHIỆM · ${index + 1}/${questions.length}`);
    await inspect(question);
    await click(`.review-options button:nth-child(${question.answer + 1})`);
    await clickText('.session-card button', 'Kiểm tra đáp án');
    await page.wait(`${q('.session-answer b')}?.textContent === 'Chính xác!'`, 'correct answer');
    await clickText('.session-actions button', 'Câu tiếp theo');
  }
}

async function takeQuiz(lessonId, count) {
  await go(`/quiz?lessonId=${lessonId}`);
  for (let index = 0; index < count; index += 1) {
    await click('.quiz-answer-options input[value="0"]');
    if (index < count - 1) await click('.quiz-step-controls [data-variant=default]');
  }
  await click('.quiz-top > button');
  await click('[role=dialog] [data-variant=default]');
  await page.wait(`!!${q('.quiz-result-summary')}`, `${lessonId} result`);
}

async function assertGoal(done) {
  await go('/');
  await page.wait(`!!${q('.goal-total')}`, 'daily goal');
  assert.equal(await page.evaluate(`${q('.goal-total')}.textContent`), `${done} / 2 lượt quiz`);
}

try {
  // Saved in the order v1, k1, k2, r1, l1, so the newest is l1.
  await seed(['v1', 'k1', 'k2', 'r1', 'l1']);
  await go('/review');
  // Rows appear once the lesson list has loaded.
  await waitFor(async () => (await rows()).length === 5, 'five saved rows');
  const title = Object.fromEntries((await rows()).map((name, index) => [['l1', 'r1', 'k2', 'k1', 'v1'][index], name]));
  assert.deepEqual([title.l1, title.r1], [l1Lesson.title, r1Lesson.title]);
  assert.ok((await texts('.filter-panel select:first-of-type option')).includes('Đọc hiểu'));
  console.log('PASS newest saved items come first and Reading is a filter');

  // Choose r1 (row 2) and k2 (row 3).
  await check(2);
  await check(3);
  await clickText('.bulkbar button', 'Ôn các mục đã chọn');
  await page.wait(`location.pathname === '/review/session' && !!${q('.setup-card')}`, 'review session');
  assert.equal(await page.evaluate("new URLSearchParams(location.search).get('ids')"), 'r1,k2');
  assert.deepEqual(await texts('.setup-card label:first-child option'), ['Kanji', 'Đọc hiểu']);
  assert.deepEqual(await texts('.setup-card button'), ['Bắt đầu · 1 mục']);
  console.log('PASS a review session holds only the chosen items');

  await startSession('Kanji', 'quiz');
  await playReviewQuiz(k2);
  console.log('PASS k2 review asks the k2 questions');

  await go('/review/session?ids=r1,k2');
  await startSession('Đọc hiểu', 'quiz');
  await playReviewQuiz(r1, async () => {
    assert.deepEqual(await texts('.session-card .reading-passage-text'), [r1Lesson.passage.trim()]);
  });
  console.log('PASS r1 review shows its passage and questions');

  await go('/review/session?ids=l1');
  await startSession('Nghe hiểu', 'quiz');
  await playReviewQuiz(l1, async () => {
    const source = await page.evaluate(`${q('.session-card .listening-player audio')}?.getAttribute('src')`);
    assert.equal(source, l1Lesson.listening.audioPath);
  });
  console.log('PASS l1 review plays its audio');

  // Remove l1, k2 and k1 (rows 1, 3 and 4) in one action.
  await go('/review');
  await waitFor(async () => (await rows()).length === 5, 'five saved rows');
  for (const row of [1, 3, 4]) await check(row);
  await clickText('.bulkbar button', 'Xóa khỏi danh sách');
  await waitFor(async () => (await rows()).length === 2, 'two rows left');
  assert.deepEqual(await rows(), [title.r1, title.v1]);
  assert.deepEqual((await prefs()).review, ['v1', 'r1']);
  assert.equal(await page.evaluate(`!!${q('.bulkbar')}`), false);
  console.log('PASS bulk removal drops every chosen item');

  await seed([]);
  await assertGoal(0);
  await takeQuiz('k1', k1.length);
  await assertGoal(1);
  await page.evaluate(`(() => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    const stored = JSON.parse(localStorage.getItem(${js(prefsKey)}));
    stored.quizResults.forEach(result => { result.submittedAt = yesterday; });
    localStorage.setItem(${js(prefsKey)}, JSON.stringify(stored));
    const activity = JSON.parse(localStorage.getItem(${js(activityKey)}));
    activity.forEach(entry => { entry.submittedAt = yesterday; });
    localStorage.setItem(${js(activityKey)}, JSON.stringify(activity));
  })()`);
  await assertGoal(0);
  console.log('PASS a guest quiz counts today and not the next day');

  await go('/auth');
  await clickText('.auth-form button[type=button]', 'Đăng ký');
  const fields = { name: 'Người học ôn tập', email: `review-${randomUUID()}@example.test`, password: 'Local review test phrase' };
  for (const [name, value] of Object.entries(fields)) await setValue(`.auth-form input[name=${name}]`, 0, value);
  await click('.auth-form button[type=submit]');
  await page.wait(`${q('.auth-account')}?.textContent.includes(${js(fields.email)})`, 'signed in');
  const local = (await prefs()).quizResults.length;
  await takeQuiz('k1', k1.length);
  assert.ok((await page.evaluate('location.pathname')).startsWith('/progress/attempts/'));
  assert.equal((await prefs()).quizResults.length, local);
  await assertGoal(1);
  console.log('PASS an account quiz counts toward the goal');

  await go('/settings');
  const settings = (await texts('.settings-panels label')).join(' | ');
  assert.ok(settings.includes('Hiện furigana'), settings);
  assert.ok(!/Ngôn ngữ|Nhắc nhở|Thông báo/.test(settings), settings);
  assert.deepEqual(await texts('#learning label:last-child option'),
    [1, 2, 3, 5].map(count => `${count} lượt quiz mỗi ngày`));
  console.log('PASS settings hold only options that do something');
} finally {
  await browser.send('Target.disposeBrowserContext', { browserContextId });
  page.socket.close();
  browser.socket.close();
}
