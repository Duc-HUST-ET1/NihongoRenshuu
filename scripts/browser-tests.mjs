// Runs every browser suite against a running app: node scripts/browser-tests.mjs [url] [--outages] [--suite name]
// The suites register accounts, so the app must use databases that can be thrown away.
// --outages lets the Progress suite really stop and start services of the Compose stack.
import { execFile, spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { CdpConnection } from '../frontend/web/tests/browser-cdp.mjs';

const run = promisify(execFile);
const { values: options, positionals } = parseArgs({ allowPositionals: true, options: {
  outages: { type: 'boolean' }, suite: { type: 'string', multiple: true },
} });
const url = new URL(positionals[0] ?? 'http://localhost:8080').origin;
const root = fileURLToPath(new URL('..', import.meta.url));
const tests = join(root, 'frontend/web/tests');
const logs = process.env.BROWSER_TEST_LOGS ?? join(tmpdir(), 'kotoba-browser-tests');
const suiteTimeout = 8 * 60_000;
const lanes = 3;

async function findBrowser() {
  const names = process.env.CHROME_PATH ? [process.env.CHROME_PATH]
    : ['google-chrome', 'chromium', 'chromium-browser', 'brave-browser'];
  for (const name of names) {
    try {
      await run(name, ['--version']);
      return name;
    } catch { /* Not installed under this name. */ }
  }
  throw new Error(`No browser found (${names.join(', ')}). Set CHROME_PATH to a Chrome or Chromium program.`);
}

// Resolves once the process has ended, whatever the reason.
const ended = child => new Promise(resolve => {
  child.once('error', error => resolve(error.message));
  child.once('close', (code, signal) => resolve(code ?? signal));
});

async function startBrowser(program, profile) {
  // A scroll bar that takes up width would leave less than the 320 px a phone has.
  const child = spawn(program, ['--headless', '--hide-scrollbars', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const closed = ended(child);
  // Chrome picks a free port and writes it to this file.
  for (let attempt = 0; attempt < 200; attempt++) {
    const [port, path] = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').then(text => text.split('\n'), () => []);
    if (path) return {
      address: `http://127.0.0.1:${port}`,
      // The program is often a shell script, so killing it could leave the real browser running.
      async stop() {
        const connection = await CdpConnection.open(`ws://127.0.0.1:${port}${path}`);
        connection.send('Browser.close').catch(() => {});
        await closed;
      },
    };
    await sleep(100);
  }
  child.kill();
  throw new Error('The browser did not start.');
}

// The suite asks for an outage by creating a file such as `stop-progress`.
async function serveOutages(directory, signal) {
  const done = new Set();
  while (!signal.aborted) {
    for (const name of await readdir(directory)) {
      const [, action, service] = /^(stop|start)-([a-z]+)$/.exec(name) ?? [];
      if (!action || done.has(name)) continue;
      done.add(name);
      await run('docker', ['compose', action, service], { cwd: root });
    }
    await sleep(100);
  }
}

async function runSuite(program, file, outages = false) {
  const name = file.replace('.e2e.mjs', '');
  const startedAt = Date.now();
  const work = await mkdtemp(join(tmpdir(), `kotoba-${name}-`));
  const finished = new AbortController();
  let browser;
  let result;
  try {
    browser = await startBrowser(program, join(work, 'profile'));
    const control = join(work, 'control');
    await mkdir(control);
    const log = createWriteStream(join(logs, `${name}.log`));
    const suite = spawn(process.execPath, [join(tests, file)], {
      timeout: suiteTimeout,
      env: { ...process.env, WEB_TEST_URL: url, GATEWAY_TEST_URL: url, BROWSER_CDP_URL: browser.address,
        ...(outages && { PROGRESS_E2E_CONTROL_DIR: control }) },
    });
    let output = '';
    for (const stream of [suite.stdout, suite.stderr]) {
      stream.on('data', chunk => { output += chunk; });
      stream.pipe(log, { end: false });
    }
    const exit = ended(suite);
    const outage = outages ? serveOutages(control, finished.signal) : undefined;
    // A failed stop or start ends the suite at once instead of leaving it to time out.
    const code = await (outage ? Promise.race([exit, outage.then(() => exit)]) : exit).catch(error => {
      suite.kill();
      output += `\n${error.message}`;
      return 1;
    });
    finished.abort();
    log.end();
    result = { code, output, passed: output.match(/^PASS /gm)?.length ?? 0 };
  } catch (error) {
    result = { code: 1, output: error.message, passed: 0 };
  } finally {
    finished.abort();
    await browser?.stop().catch(() => {}); // It may have crashed already.
    await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  const ok = result.code === 0 && result.passed > 0;
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${result.passed} checks, ${seconds} s${ok ? '' : ` (exit ${result.code})`}`);
  if (!ok) {
    console.error(result.output.trimEnd());
    // Shown on the run page of GitHub Actions, where the full log needs a sign-in.
    const reason = result.output.split('\n').filter(line => !line.startsWith('PASS ')).join('\n').trim().slice(0, 1500);
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=Browser suite ${name}::${reason.replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A')}`);
    process.exitCode = 1;
  }
}

const program = await findBrowser();
await mkdir(logs, { recursive: true });
console.log(`Testing ${url} with ${program}. Logs: ${logs}`);
const all = (await readdir(tests)).filter(name => name.endsWith('.e2e.mjs'));
const files = options.suite ? options.suite.map(name => `${name}.e2e.mjs`) : all;
for (const file of files) if (!all.includes(file)) throw new Error(`No suite ${file}. Found: ${all.join(', ')}`);
// Stopping a service would break the other suites, so the outage run waits until they are done.
const alone = options.outages ? files.filter(name => name === 'progress.e2e.mjs') : [];
// The longest suite goes first, so it does not run on its own at the end.
const queue = files.filter(name => !alone.includes(name))
  .sort((a, b) => Number(b.startsWith('learning-')) - Number(a.startsWith('learning-')));
await Promise.all(Array.from({ length: lanes }, async () => {
  while (queue.length) await runSuite(program, queue.shift());
}));
for (const file of alone) await runSuite(program, file, true);
