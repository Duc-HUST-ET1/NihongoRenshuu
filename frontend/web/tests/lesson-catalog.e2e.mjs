// Every lesson in the services' seeds/ works on every page, with no list of lessons in the web.
// Needs Vite, the Gateway and all four services. Registers one account, so use temporary databases.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { CdpConnection, waitFor } from './browser-cdp.mjs';

const web = new URL(process.env.WEB_TEST_URL || 'http://127.0.0.1:5176');
const cdp = new URL(process.env.BROWSER_CDP_URL || 'http://127.0.0.1:9230');
const prefsKey = 'kotoba-prototype-v1';

const seeds = [];
for (const service of ['learning', 'listening']) {
  const directory = new URL(`../../../backend/${service}-service/seeds/`, import.meta.url);
  for (const name of await readdir(directory)) seeds.push(JSON.parse(await readFile(new URL(name, directory), 'utf8')));
}
seeds.sort((a, b) => 'kvglr'.indexOf(a.lesson.id[0]) - 'kvglr'.indexOf(b.lesson.id[0])
  || Number(a.lesson.id.slice(1)) - Number(b.lesson.id.slice(1)));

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
    && !!document.querySelector('#main-content') && !document.querySelector('[data-part=page-loading]')`, path);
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

async function blockLessonList(blocked) {
  await page.send('Network.setBlockedURLs', { urls: ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*',
    ...(blocked ? ['*/api/lessons*level=N5'] : [])] });
}

async function saveLocal(value) {
  await go('/');
  await page.evaluate(`localStorage.clear(); localStorage.setItem(${js(prefsKey)}, ${js(JSON.stringify(value))})`);
}

// Answer each question in the order shown, wrong on the first one only.
async function takeQuiz({ lesson, questions }) {
  await go(`/quiz?lessonId=${lesson.id}`);
  for (const [index, question] of questions.entries()) {
    await page.wait(`${q('#main-content')}.textContent.includes(${js(question.prompt)})
      && !!${q('[data-part=quiz-answer-options]')}`, question.id);
    const choice = index ? question.answer : (question.answer + 1) % question.options.length;
    await click(`[data-part=quiz-answer-options] input[value="${choice}"]`);
    if (index < questions.length - 1) await click('[data-part=quiz-step-controls] [data-variant=default]');
  }
  await click('[data-part=quiz-top] > button');
  await click('[role=dialog] [data-variant=default]');
  await page.wait(`!!${q('[data-part=quiz-result-score] h2')}`, `${lesson.id} result`);
  assert.equal(await page.evaluate(`${q('[data-part=quiz-result-score] h2')}.textContent`), `${questions.length - 1}/${questions.length} câu đúng`);
}

try {
  await saveLocal({ goal: 20, level: 'N5', learned: [], review: [] });
  await blockLessonList(true);
  await go('/');
  const suggestion = () => page.evaluate(`${q('#today-lesson-title')}?.textContent ?? ''`);
  await page.wait(`${q('#today-lesson-title')}?.textContent === 'Chưa tải được danh sách bài học'
    || !!${q('[data-catalog=learning] [role=alert]')}`, 'dashboard outage');
  assert.ok(!(await texts('#main-content')).join('').includes('Bạn đã học hết'));
  await blockLessonList(false);
  await click('[data-catalog=learning] button');
  await page.wait(`!${q('[data-catalog]')}`, 'dashboard catalog');
  assert.equal(await suggestion(), seeds[0].lesson.title);
  console.log('PASS the dashboard reports a failed lesson list and suggests a lesson after a retry');

  const added = seeds.filter(({ lesson }) => lesson.id === 'k4' || lesson.id === 'r3');
  await saveLocal({ goal: 20, level: 'N5', learned: ['g3'], review: added.map(({ lesson }) => lesson.id) });
  await go('/review');
  await page.wait(`document.querySelectorAll('[data-slot=item]').length === ${added.length}`, 'saved rows');
  assert.deepEqual((await texts('[data-slot=item] [data-slot=item-title]')).sort(), added.map(({ lesson }) => lesson.title).sort());
  await go('/review/session');
  await clickText('[data-session-setup] button', 'Bắt đầu');
  const shown = await waitFor(async () => (await texts('[data-session-card] [lang=ja]'))[0], 'flashcard');
  await clickText('[data-session-card] button', 'Hiện đáp án');
  const { lesson } = added.find(item => item.lesson.japanese === shown);
  await page.wait(`${q('[data-session-answer]')}?.textContent.includes(${js(lesson.detail)})`, 'flashcard note');
  console.log('PASS added lessons appear in the review list and their flashcards load the full note');

  const withWords = seeds.find(({ lesson }) => lesson.words)?.lesson;
  await go(`/learn/${withWords.id}`);
  await page.wait(`!!${q('[data-part=word-list]')}`, 'word list');
  const words = await page.evaluate(`${q('[data-part=word-list]')}.textContent`);
  for (const { jp, reading, vi } of withWords.words) assert.ok([jp, reading, vi].every(text => words.includes(text)), jp);
  console.log('PASS a lesson with a word list shows every word, reading and meaning');

  await go('/auth');
  await clickText('[data-part=auth-form] button[type=button]', 'Đăng ký');
  const fields = { name: 'Người học danh mục', email: `catalog-${randomUUID()}@example.test`, password: 'Local catalog test phrase' };
  for (const [name, value] of Object.entries(fields)) await setValue(`[data-part=auth-form] input[name=${name}]`, 0, value);
  await click('[data-part=auth-form] button[type=submit]');
  await page.wait(`${q('[data-part=auth-account]')}?.textContent.includes(${js(fields.email)})`, 'signed in');
  for (const seed of seeds) {
    await takeQuiz(seed);
    assert.ok((await page.evaluate('location.pathname')).startsWith('/progress/attempts/'), seed.lesson.id);
    const { attempts } = await page.evaluate(`fetch('/api/progress/attempts?lessonId=${seed.lesson.id}').then(response => response.json())`);
    assert.deepEqual(attempts.map(({ lessonId, lessonTitle, correctCount, questionIds }) => ({ lessonId, lessonTitle, correctCount, questionIds })),
      [{ lessonId: seed.lesson.id, lessonTitle: seed.lesson.title, correctCount: seed.questions.length - 1,
        questionIds: seed.questions.map(question => question.id) }]);
  }
  console.log(`PASS all ${seeds.length} seeded lessons run a quiz and save it to the account`);

  await go('/progress?type=lesson&lessonId=r3');
  await page.wait(`document.querySelectorAll('#account-progress-lesson option').length === ${seeds.length + 1}`, 'lesson filter');
  assert.equal(await page.evaluate(`${q('#account-progress-lesson')}.value`), 'r3');
  const optionValues = await page.evaluate(`[...${q('#account-progress-lesson')}.options].map(option => option.value)`);
  assert.deepEqual(optionValues, ['', ...seeds.map(seed => seed.lesson.id)]);
  await page.wait(`document.querySelectorAll('[aria-labelledby="account-progress-heading"] [data-part=quiz-history-row]').length === 1`, 'filtered row');
  console.log('PASS the account history filter offers every seeded lesson');
} finally {
  await browser.send('Target.disposeBrowserContext', { browserContextId });
  page.socket.close();
  browser.socket.close();
}
