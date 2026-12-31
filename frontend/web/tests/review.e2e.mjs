// Review list, review sessions and the daily quiz goal, in a real browser.
// Needs Vite, the Gateway and all four services. Registers one account, so use temporary databases.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { addDays, dayKey } from '../src/schedule.ts';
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

async function seed(review, schedule = {}) {
  await go('/');
  await page.evaluate(`localStorage.clear(); localStorage.setItem(${js(prefsKey)},
    ${js(JSON.stringify({ review, schedule, goal: 20, language: 'English', notifyDaily: true }))})`);
}

const rows = () => texts('[data-slot=item] [data-slot=item-title]');
const check = row => click(`[data-slot=item]:nth-child(${row}) [data-slot=checkbox]`);

async function startSession(skill, mode) {
  await setValue('[data-session-setup] select', 0, skill);
  await setValue('[data-session-setup] select', 1, mode);
  await clickText('[data-session-setup] button', 'Bắt đầu');
}

// Answer every card with the right option and return the prompts that were asked.
// Ends on the summary, with every lesson remembered.
async function playReviewQuiz(questions, inspect = async () => {}) {
  for (const [index, question] of questions.entries()) {
    await page.wait(`${q('[data-question]')}?.textContent === ${js(question.prompt)}`, question.id);
    assert.equal((await texts('[data-part=page-heading] [data-part=eyebrow]'))[0], `TRẮC NGHIỆM · ${index + 1}/${questions.length}`);
    await inspect(question);
    await click(`[data-session-card] [data-option]:nth-child(${question.answer + 1})`);
    await clickText('[data-session-actions] button', 'Kiểm tra đáp án');
    await page.wait(`${q('[data-session-answer] b')}?.textContent === 'Chính xác!'`, 'correct answer');
    await clickText('[data-session-actions] button', index === questions.length - 1 ? 'Xem kết quả' : 'Câu tiếp theo');
  }
  await page.wait(`${q('[data-remembered]')}?.textContent === '1' && ${q('[data-forgotten]')}.textContent === '0'`, 'session summary');
}

async function takeQuiz(lessonId, count) {
  await go(`/quiz?lessonId=${lessonId}`);
  for (let index = 0; index < count; index += 1) {
    await click('[data-part=quiz-answer-options] input[value="0"]');
    if (index < count - 1) await click('[data-part=quiz-step-controls] [data-variant=default]');
  }
  await click('[data-part=quiz-top] > button');
  await click('[role=dialog] [data-variant=default]');
  await page.wait(`!!${q('[data-part=quiz-result-summary]')}`, `${lessonId} result`);
}

async function assertGoal(done) {
  await go('/');
  await page.wait(`!!${q('[data-part=goal-total]')}`, 'daily goal');
  assert.equal(await page.evaluate(`${q('[data-part=goal-total]')}.textContent`), `${done} / 2 lượt quiz`);
}

try {
  // Saved in the order v1, k1, k2, r1, l1, so the newest is l1.
  await seed(['v1', 'k1', 'k2', 'r1', 'l1']);
  await go('/review');
  // Rows appear once the lesson list has loaded.
  await waitFor(async () => (await rows()).length === 5, 'five saved rows');
  const title = Object.fromEntries((await rows()).map((name, index) => [['l1', 'r1', 'k2', 'k1', 'v1'][index], name]));
  assert.deepEqual([title.l1, title.r1], [l1Lesson.title, r1Lesson.title]);
  assert.ok((await texts('[data-filter=skill] option')).includes('Đọc hiểu'));
  console.log('PASS newest saved items come first and Reading is a filter');

  // Choose r1 (row 2) and k2 (row 3).
  await check(2);
  await check(3);
  await clickText('[data-bulkbar] button', 'Ôn các mục đã chọn');
  await page.wait(`location.pathname === '/review/session' && !!${q('[data-session-setup]')}`, 'review session');
  assert.equal(await page.evaluate("new URLSearchParams(location.search).get('ids')"), 'r1,k2');
  assert.deepEqual(await texts('[data-session-setup] label:first-child option'), ['Tất cả kỹ năng', 'Kanji', 'Đọc hiểu']);
  assert.deepEqual(await texts('[data-session-setup] button'), ['Bắt đầu · 2 mục']);
  console.log('PASS a review session holds only the chosen items');

  await startSession('Kanji', 'quiz');
  await playReviewQuiz(k2);
  console.log('PASS k2 review asks the k2 questions');

  await go('/review/session?ids=r1,k2');
  await startSession('Đọc hiểu', 'quiz');
  await playReviewQuiz(r1, async () => {
    assert.deepEqual(await texts('[data-session-card] [data-part=reading-passage-text]'), [r1Lesson.passage.trim()]);
  });
  console.log('PASS r1 review shows its passage and questions');

  await go('/review/session?ids=l1');
  await startSession('Nghe hiểu', 'quiz');
  await playReviewQuiz(l1, async () => {
    const source = await page.evaluate(`${q('[data-session-card] [data-part=listening-player] audio')}?.getAttribute('src')`);
    assert.equal(source, l1Lesson.listening.audioPath);
  });
  console.log('PASS l1 review plays its audio');

  // Remove l1, k2 and k1 (rows 1, 3 and 4) in one action.
  await go('/review');
  await waitFor(async () => (await rows()).length === 5, 'five saved rows');
  for (const row of [1, 3, 4]) await check(row);
  await clickText('[data-bulkbar] button', 'Xóa khỏi danh sách');
  await waitFor(async () => (await rows()).length === 2, 'two rows left');
  assert.deepEqual(await rows(), [title.r1, title.v1]);
  assert.deepEqual((await prefs()).review, ['v1', 'r1']);
  assert.equal(await page.evaluate(`!!${q('[data-bulkbar]')}`), false);
  console.log('PASS bulk removal drops every chosen item');

  // k1 and r1 are due, v1 was never rated and g1 comes back in a week.
  const today = dayKey(new Date());
  const later = { stage: 3, dueOn: addDays(today, 7) };
  await seed(['k1', 'v1', 'g1', 'r1'], { k1: { stage: 2, dueOn: today }, g1: later, r1: { stage: 5, dueOn: addDays(today, -4) } });
  await go('/');
  await page.wait(`${q('[data-due-count]')}?.textContent === '3 / 4 mục'`, 'lessons due on the dashboard');
  await clickText('a', 'Ôn 3 mục đến hạn');
  const card = async total => {
    await page.wait(`!!${q('[data-session-card] [lang=ja]')}`, 'flashcard');
    return [(await texts('[data-part=page-heading] [data-part=eyebrow]'))[0].replace(`/${total}`, ''), (await texts('[data-session-card] [lang=ja]'))[0]];
  };
  const answer = async label => {
    await clickText('[data-session-card] button', 'Hiện đáp án');
    await page.wait(`document.activeElement === ${q('[data-session-answer]')}`, 'focus on the answer');
    await clickText('[data-session-actions] button', label);
  };
  const [, firstCard] = await card(3);
  await answer('Chưa nhớ');
  assert.deepEqual((await prefs()).schedule.k1, { stage: 0, dueOn: today });
  for (const done of [0, 1]) {
    const [progress, shown] = await card(3);
    assert.equal(progress, `FLASHCARD · ĐÃ NHỚ ${done}`);
    assert.notEqual(shown, firstCard);
    await answer('Đã nhớ');
  }
  assert.deepEqual(await card(3), ['FLASHCARD · ĐÃ NHỚ 2', firstCard]);
  await answer('Đã nhớ');
  await page.wait(`${q('[data-remembered]')}?.textContent === '2' && ${q('[data-forgotten]')}.textContent === '1'`, 'session summary');
  assert.deepEqual((await prefs()).schedule, {
    k1: { stage: 1, dueOn: addDays(today, 1) }, v1: { stage: 1, dueOn: addDays(today, 1) }, g1: later, r1: { stage: 5, dueOn: addDays(today, 30) },
  });
  assert.deepEqual((await prefs()).learned.sort(), ['k1', 'r1', 'v1']);
  console.log('PASS the lessons due today are asked, a forgotten one returns, and each gets its next day');

  await go('/review');
  await page.wait(`${q('[data-due-card] strong')}?.textContent === '0'`, 'nothing due');
  assert.equal(await page.evaluate(`${q('[data-due-card]')}.textContent.includes('Lần tới: ngày mai, 2 mục')`), true);
  await clickText('[role=tab]', 'Sắp tới');
  await setValue('[data-filter=sort]', 0, 'Đến hạn trước');
  await waitFor(async () => (await texts('[data-slot=item] [data-slot=badge]')).join() === 'Ngày mai,Ngày mai,Sau 7 ngày,Sau 30 ngày', 'soonest first');
  await clickText('[role=tab]', 'Hôm nay');
  await page.wait(`${q('[data-slot=empty-title]')}?.textContent === 'Không có mục nào ở đây'`, 'empty tab');
  await go('/review/session?due=1');
  await page.wait(`${q('[data-slot=empty-title]')}?.textContent === 'Không có mục nào cần ôn lúc này'`, 'no session');
  console.log('PASS the review list shows what comes back when');

  // One wrong answer is enough: the lesson stays due. Extra practice leaves g1 where it was.
  await go('/review/session?ids=k1');
  await startSession('Kanji', 'quiz');
  for (const [index, question] of k1.entries()) {
    await page.wait(`${q('[data-question]')}?.textContent === ${js(question.prompt)}`, question.id);
    await click(`[data-session-card] [data-option]:nth-child(${(index ? question.answer : (question.answer + 1) % question.options.length) + 1})`);
    await clickText('[data-session-actions] button', 'Kiểm tra đáp án');
    await clickText('[data-session-actions] button', index === k1.length - 1 ? 'Xem kết quả' : 'Câu tiếp theo');
  }
  await page.wait(`${q('[data-forgotten]')}?.textContent === '1'`, 'forgotten lesson');
  await go('/review/session?ids=g1');
  await clickText('[data-session-setup] button', 'Bắt đầu');
  await answer('Đã nhớ');
  await page.wait(`!!${q('[data-session-summary]')}`, 'session summary');
  const { k1: missed, g1: practised } = (await prefs()).schedule;
  assert.deepEqual([missed, practised], [{ stage: 0, dueOn: today }, later]);
  console.log('PASS a quiz with a wrong answer keeps the lesson due and practice before the day changes nothing');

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
  await clickText('[data-part=auth-form] button[type=button]', 'Đăng ký');
  const fields = { name: 'Người học ôn tập', email: `review-${randomUUID()}@example.test`, password: 'Local review test phrase' };
  for (const [name, value] of Object.entries(fields)) await setValue(`[data-part=auth-form] input[name=${name}]`, 0, value);
  await click('[data-part=auth-form] button[type=submit]');
  await page.wait(`${q('[data-part=auth-account]')}?.textContent.includes(${js(fields.email)})`, 'signed in');
  const local = (await prefs()).quizResults.length;
  await takeQuiz('k1', k1.length);
  assert.ok((await page.evaluate('location.pathname')).startsWith('/progress/attempts/'));
  assert.equal((await prefs()).quizResults.length, local);
  await assertGoal(1);
  console.log('PASS an account quiz counts toward the goal');

  await go('/settings');
  const settings = (await texts('[data-part=settings-panels] label')).join(' | ');
  assert.ok(settings.includes('Hiện furigana'), settings);
  assert.ok(!/Ngôn ngữ|Nhắc nhở|Thông báo/.test(settings), settings);
  assert.deepEqual(await texts('#learning label:last-child option'),
    [1, 2, 3, 5].map(count => `${count} lượt quiz mỗi ngày`));
  console.log('PASS settings hold only options that do something');

  const dark = () => page.evaluate(`[document.documentElement.classList.contains('dark'), document.querySelector('meta[name=theme-color]').content]`);
  const system = value => page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
  await system('light');
  await clickText('[data-part=theme-choices] button', 'Tối');
  assert.deepEqual(await dark(), [true, '#1e1b2b']);
  await go('/progress');
  assert.deepEqual(await dark(), [true, '#1e1b2b'], 'the choice is kept');
  await go('/settings');
  await clickText('[data-part=theme-choices] button', 'Theo máy');
  assert.deepEqual(await dark(), [false, '#ffffff']);
  await system('dark');
  await page.wait(`document.documentElement.classList.contains('dark')`, 'the device theme');
  await clickText('[data-part=theme-choices] button', 'Sáng');
  assert.deepEqual(await dark(), [false, '#ffffff']);
  await system('light');
  console.log('PASS the theme is kept, and follows the device when asked to');

  await go('/progress');
  await page.wait(`!!${q('[data-part=daily-chart] .recharts-bar-rectangle')}`, 'chart');
  // One guest quiz yesterday and one account quiz today.
  assert.deepEqual((await texts('[data-part=daily-chart] tbody td')).slice(-3), ['0', '1', '1']);
  const correct = 2 * k1.filter(question => question.answer === 0).length;
  assert.ok((await texts('[data-part=skill-accuracy] li'))[0].startsWith(`Kanji${correct}/${2 * k1.length} câu · ${Math.round(correct / (2 * k1.length) * 100)}%`));
  assert.match((await texts('[data-part=study-calendar]'))[0], /2 ngày liên tiếp/);
  assert.equal(await page.evaluate(`[...document.querySelectorAll('[data-part=study-calendar] td')].filter(cell => /hôm nay, 1 lượt quiz/.test(cell.ariaLabel)).length`), 1);
  console.log('PASS Progress charts count device and account quizzes on their own days');
} finally {
  await browser.send('Target.disposeBrowserContext', { browserContextId });
  page.socket.close();
  browser.socket.close();
}
