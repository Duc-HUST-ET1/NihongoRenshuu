// Learned lessons, reviews and settings following an account across two browser profiles.
// Needs Vite, the Gateway and all four services. Registers two accounts, so use temporary databases.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { addDays, dayKey } from '../src/schedule.ts';
import { CdpConnection, waitFor } from './browser-cdp.mjs';

const web = new URL(process.env.WEB_TEST_URL || 'http://127.0.0.1:5176');
const cdp = new URL(process.env.BROWSER_CDP_URL || 'http://127.0.0.1:9230');
const deviceKey = 'kotoba-prototype-v1';
const accountKey = 'kotoba-account-study-v1';
const fonts = ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*'];
const password = 'Local study test phrase';
// Remembered for the first time today. Node and the browser share this machine's time zone.
const tomorrow = { stage: 1, dueOn: addDays(dayKey(new Date()), 1) };
const js = value => JSON.stringify(value);
const q = selector => `document.querySelector(${js(selector)})`;

const { webSocketDebuggerUrl } = await (await fetch(new URL('/json/version', cdp))).json();
const browser = await CdpConnection.open(webSocketDebuggerUrl);
const contexts = [];
const pages = [];

async function openProfile() {
  const { browserContextId } = await browser.send('Target.createBrowserContext');
  contexts.push(browserContextId);
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const tab = await waitFor(async () =>
    (await (await fetch(new URL('/json/list', cdp))).json()).find(item => item.id === targetId), 'browser tab');
  const page = await CdpConnection.open(tab.webSocketDebuggerUrl);
  pages.push(page);
  for (const domain of ['Page', 'Runtime', 'Network']) await page.send(`${domain}.enable`);
  await page.send('Network.setBlockedURLs', { urls: fonts });

  const profile = {
    page,
    async go(path) {
      await page.evaluate("document.documentElement.dataset.qaLeaving = '1'");
      await page.send('Page.navigate', { url: new URL(path, web).href });
      await page.wait(`document.documentElement && !document.documentElement.dataset.qaLeaving
        && !!document.querySelector('#main-content') && !document.querySelector('[data-part=page-loading]')`, path);
    },
    async clickText(selector, label) {
      const node = `[...document.querySelectorAll(${js(selector)})].find(item => item.textContent.trim().startsWith(${js(label)}))`;
      await page.wait(`!!(${node}) && !(${node}).disabled`, label);
      await page.evaluate(`(${node}).click()`, true);
    },
    async setValue(selector, value) {
      await page.wait(`!!${q(selector)}`, selector);
      await page.evaluate(`(() => {
        const node = ${q(selector)};
        const prototype = node instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value').set.call(node, ${js(value)});
        node.dispatchEvent(new Event(node instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      })()`);
    },
    stored: key => page.evaluate(`JSON.parse(localStorage.getItem(${js(key)}) || '{}')`),
    // What the server holds, asked with this profile's own session.
    server: () => page.evaluate("fetch('/api/progress/study').then(response => response.json()).then(body => body.study)"),
    async learn(id) {
      await profile.go(`/learn/${id}`);
      await profile.clickText('[data-part=practice-callout] ~ button, [data-part=detail-panel] button', 'Đánh dấu đã học');
      await page.wait(`${q('[data-part=aside-number]')}?.textContent.startsWith('100')`, `${id} learned`);
    },
    async toggleReview(id, saved) {
      await profile.go(`/learn/${id}`);
      await profile.clickText('[data-part=page-heading] button', saved ? 'Lưu ôn tập' : 'Đã lưu');
      await page.wait(`${q('[data-part=page-heading] button')}.textContent.trim() === ${js(saved ? 'Đã lưu' : 'Lưu ôn tập')}`, `${id} review state`);
    },
    // Reviews the lessons that are due with these answers, then leaves the session.
    async reviewDue(answers) {
      await profile.go('/review/session?due=1');
      for (const answer of answers) {
        await profile.clickText('[data-session-card] button', 'Hiện đáp án');
        await profile.clickText('[data-session-actions] button', answer);
      }
      await profile.clickText('[data-part=page-heading] button', 'Kết thúc');
      await page.wait(`!!${q('[data-session-summary]')}`, 'session summary');
    },
    async reviewCount(count) {
      await page.wait(count ? `${q('[data-due-card]')}?.textContent.includes(${js(`/ ${count} mục đã lưu`)})`
        : `${q('[data-slot=empty-title]')}?.textContent === 'Danh sách đang trống'`, `${count} reviews`);
    },
    async sign(fields) {
      await profile.go('/auth');
      if (fields.name) await profile.clickText('[data-part=auth-form] button[type=button]', 'Đăng ký');
      for (const [name, value] of Object.entries(fields)) await profile.setValue(`[data-part=auth-form] input[name=${name}]`, value);
      await profile.clickText('[data-part=auth-form] button[type=submit]', fields.name ? 'Tạo tài khoản' : 'Đăng nhập');
      await page.wait(`${q('[data-part=auth-account]')}?.textContent.includes(${js(fields.email)})`, 'signed in');
    },
    async synced() {
      await waitFor(async () => {
        const { current, accounts } = await profile.stored(accountKey);
        const entry = accounts?.[current];
        return entry?.study && Object.values(entry.pending).every(part => !Object.keys(part).length);
      }, 'every change confirmed');
    },
    focus: () => page.evaluate("document.dispatchEvent(new Event('visibilitychange'))"),
  };
  return profile;
}

try {
  const first = await openProfile();
  await first.go('/');
  await first.learn('k1');
  await first.toggleReview('v1', true);
  await first.toggleReview('r1', true);
  await first.reviewDue(['Đã nhớ']);
  await first.go('/settings');
  await first.setValue('#learning label:nth-of-type(2) select', '5');
  const account = { name: 'Người học hai máy', email: `study-${randomUUID()}@example.test`, password };
  await first.sign(account);
  await first.synced();
  const settings = { level: 'N5', dailyQuizzes: 5, furigana: false, name: account.name, onboarded: false };
  assert.deepEqual(await first.server(), { learned: ['k1', 'v1'], review: ['v1', 'r1'], schedule: { v1: tomorrow }, settings });
  const device = await first.stored(deviceKey);
  assert.deepEqual([device.learned, device.review, device.schedule], [[], [], {}]);
  console.log('PASS guest lessons, reviews with their next day and settings move to a new account');

  const second = await openProfile();
  await second.sign({ email: account.email, password });
  await second.go('/review');
  await second.reviewCount(2);
  await second.go('/');
  await second.page.wait(`${q('[data-part=ledger-facts] dd')}?.textContent.startsWith('2')`, 'two learned lessons');
  await second.page.wait(`${q('[data-due-count]')}?.textContent === '1 / 2 mục'`, 'one lesson due');
  await second.page.wait(`${q('[data-part=goal-total]')}?.textContent === '0 / 5 lượt quiz'`, 'daily goal from the account');
  await second.page.wait(`${q('[data-profile]')}?.getAttribute('aria-label').includes(${js(account.name)})`, 'account name');
  console.log('PASS a second device shows the same lessons, reviews and settings');

  // Neither device has seen the other's change when it makes its own.
  await first.go('/review');
  await first.reviewCount(2);
  await second.toggleReview('k2', true);
  await second.synced();
  await first.clickText('[data-slot=item]:nth-child(2) [data-save]', '');
  await first.reviewCount(2);
  await first.synced();
  const merged = await first.server();
  assert.deepEqual([merged.review, merged.schedule], [['r1', 'k2'], {}]);
  await second.go('/review');
  await second.reviewCount(2);
  await first.toggleReview('g1', true);
  await first.synced();
  await second.focus();
  await second.reviewCount(3);
  console.log('PASS changes from both devices are kept and returning to a tab refreshes it');

  // Fails inside the page: a request sent while a page unloads can slip past DevTools blocking.
  const outage = `(() => {
    const send = window.fetch;
    window.fetch = (path, init) => window.studyOnline || !String(path).startsWith('/api/progress/study')
      ? send(path, init) : Promise.reject(new TypeError('Failed to fetch'));
  })()`;
  const { identifier } = await second.page.send('Page.addScriptToEvaluateOnNewDocument', { source: outage });
  await second.learn('k4');
  // r1 is forgotten and k2 remembered; g1 is not reached.
  await second.reviewDue(['Chưa nhớ', 'Đã nhớ']);
  await second.page.wait(`${q('[data-part=sync-notice]')}?.textContent.includes('Chưa lưu được thay đổi')`, 'unsent notice');
  await second.page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
  assert.equal(await second.page.evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  await second.page.send('Emulation.clearDeviceMetricsOverride');
  await second.go('/progress');
  await second.page.wait(`${q('[data-part=stat-card] dd')}?.textContent === '4'`, 'unsent lessons after reload');
  const before = await first.server();
  assert.deepEqual([before.learned, before.schedule], [['k1', 'v1'], {}]);
  await second.page.wait(`!!${q('[data-part=sync-notice]')}`, 'notice after reload');
  await second.page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  await second.page.evaluate('window.studyOnline = true');
  await second.clickText('[data-part=sync-notice] button', 'Đồng bộ lại');
  await second.synced();
  await second.page.wait(`!${q('[data-part=sync-notice]')}`, 'notice gone');
  const after = await first.server();
  assert.deepEqual([after.learned, after.schedule], [['k1', 'v1', 'k4', 'k2'], { r1: { stage: 0, dueOn: dayKey(new Date()) }, k2: tomorrow }]);
  await first.go('/review');
  await first.page.wait(`${q('[data-due-card] strong')}?.textContent === '2'`, 'two lessons due on the first device');
  console.log('PASS a change made while Progress is unreachable survives a reload and is sent later');

  await first.go('/settings');
  await first.setValue('#profile input', 'Tên mới');
  // Straight to signing out, before the change had time to go out on its own.
  await first.clickText('[data-part=auth-account] button', 'Đăng xuất');
  await first.page.wait(`${q('#account')}?.textContent.includes('tư cách khách')`, 'signed out');
  await second.focus();
  await second.page.wait(`${q('[data-profile]')}?.getAttribute('aria-label').includes('Tên mới')`, 'renamed on the second device');
  assert.deepEqual((await first.stored(accountKey)).accounts, {});
  await first.go('/review');
  await first.reviewCount(0);
  await first.sign({ name: 'Người khác', email: `study-${randomUUID()}@example.test`, password });
  await first.synced();
  const other = await first.server();
  assert.deepEqual([other.learned, other.review, other.settings.name], [[], [], 'Người khác']);
  console.log('PASS signing out sends the last change and the next account starts empty');
} finally {
  for (const browserContextId of contexts) await browser.send('Target.disposeBrowserContext', { browserContextId });
  for (const page of pages) page.socket.close();
  browser.socket.close();
}
