// Checks a running stack from the outside, through one address: node scripts/smoke-stack.mjs [url]
// Only reads, so it is safe against an environment with real accounts.
import assert from 'node:assert/strict';

const base = new URL(process.argv[2] ?? 'http://localhost:8080');
const get = (path, headers) => fetch(new URL(path, base), { headers, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
const type = response => response.headers.get('content-type')?.split(';')[0];

async function json(path, status = 200) {
  const response = await get(path);
  assert.deepEqual([response.status, type(response)], [status, 'application/json']);
  return response.json();
}

const checks = {
  'web serves the app and its assets': async () => {
    const page = await get('/');
    const html = await page.text();
    assert.deepEqual([page.status, type(page), page.headers.get('cache-control')], [200, 'text/html', 'no-cache']);
    const [, script] = /<script[^>]+src="(\/assets\/[^"]+)"/.exec(html) ?? assert.fail('The page has no built script.');
    const asset = await get(script);
    assert.deepEqual([asset.status, type(asset)], [200, 'application/javascript']);
  },
  'an app route opens directly, a missing file does not': async () => {
    const route = await get('/progress?type=lesson');
    assert.deepEqual([route.status, type(route)], [200, 'text/html']);
    for (const path of ['/assets/missing.js', '/audio/missing.wav']) assert.equal((await get(path)).status, 404, path);
  },
  'Learning has lessons': async () => {
    const lessons = await json('/api/lessons?level=N5');
    assert.ok(lessons.length > 0, 'The lesson list is empty.');
    assert.equal((await json(`/api/lessons/${lessons[0].id}`)).id, lessons[0].id);
  },
  'Listening has a lesson and its audio can be sought': async () => {
    const [{ id }] = await json('/api/listening/lessons?level=N5');
    const { listening } = await json(`/api/listening/lessons/${id}`);
    const audio = await get(listening.audioPath, { Range: 'bytes=0-99' });
    assert.equal(audio.status, 206);
    assert.match(type(audio), /^audio\//);
    assert.equal((await audio.arrayBuffer()).byteLength, 100);
  },
  'Auth answers a guest': async () => assert.deepEqual(await json('/api/auth/session'), { user: null }),
  // Progress can only say this after Auth has confirmed the session.
  'Progress reaches Auth': async () => assert.equal((await json('/api/progress/attempts', 401)).error.code, 'AUTH_REQUIRED'),
};

for (const [name, check] of Object.entries(checks)) {
  try {
    await check();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}${error.cause ? ` (${error.cause.message})` : ''}`);
    process.exitCode = 1;
  }
}
