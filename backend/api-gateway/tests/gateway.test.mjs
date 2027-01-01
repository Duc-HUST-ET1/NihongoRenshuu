import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import test from 'node:test';
import { createGateway } from '../src/server.mjs';

async function listen(server, port = 0) {
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

async function stop(server) {
  if (!server.listening) return;
  const closed = once(server, 'close');
  server.close();
  server.closeAllConnections();
  await closed;
}

const readBody = async stream => {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
};

function rawRequest(url, options, body) {
  return new Promise((resolve, reject) => {
    const outgoing = request(url, options, async response => {
      try { resolve({ response, body: await readBody(response) }); }
      catch (error) { reject(error); }
    });
    outgoing.on('error', reject);
    outgoing.end(body);
  });
}

function echo(name) {
  return createServer(async (request, response) => {
    const body = await readBody(request);
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ service: name, method: request.method, path: request.url, body: body.toString() }));
  });
}

async function testStack(t, learning, listening, upstreamTimeoutMs = 1000) {
  t.after(async () => { await Promise.all([stop(learning), stop(listening)]); });
  const [learningTarget, listeningTarget] = await Promise.all([listen(learning), listen(listening)]);
  const gateway = createGateway({ learningTarget, listeningTarget, upstreamTimeoutMs });
  t.after(() => stop(gateway));
  return { base: await listen(gateway), learningTarget, listeningTarget };
}

test('routes the published prefixes and forwards raw query strings, methods and bodies', async t => {
  const { base } = await testStack(t, echo('Learning'), echo('Listening'));
  for (const [path, service] of [
    ['/api/lessons?level=N5&level=N5&text=a%2fb+%2B', 'Learning'],
    ['/api/lessons/r1/questions', 'Learning'],
    ['/api/practice/n5-mixed?keep=%25', 'Learning'],
    ['/api/listening/lessons?level=N5&tag=%E6%97%A5', 'Listening'],
  ]) {
    const result = await fetch(`${base}${path}`);
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { service, method: 'GET', path, body: '' });
  }
  const posted = await fetch(`${base}/api/listening/lessons/l1/questions`, {
    method: 'POST', body: 'body sent unchanged',
  });
  assert.deepEqual(await posted.json(), {
    service: 'Listening', method: 'POST', path: '/api/listening/lessons/l1/questions', body: 'body sent unchanged',
  });
});

test('rejects unknown routes and paths with similar prefixes', async t => {
  const { base } = await testStack(t, echo('Learning'), echo('Listening'));
  for (const path of ['/audio/n5/l1-cafe.wav', '/api/unknown', '/api/lessons-other', '/api/practice-old', '/api/listening-old',
    '/api/auth-old', '/api/progress-old']) {
    const result = await fetch(`${base}${path}`);
    assert.equal(result.status, 404);
    assert.equal((await result.json()).error.code, 'NOT_FOUND');
  }
});

test('preserves upstream statuses, response bytes and end-to-end headers', async t => {
  const missing = '{"error":{"code":"LESSON_NOT_FOUND","lessonId":"missing","message":"Không tìm thấy bài học."}}\n';
  const cases = [
    { path: '/api/lessons/missing', status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: missing },
    { path: '/api/lessons', method: 'POST', status: 405, headers: { Allow: 'GET' }, body: 'Method rejected' },
    { path: '/api/practice/n5-mixed', status: 503, headers: { 'Retry-After': '3' }, body: 'Unavailable practice' },
    { path: '/api/lessons/redirect', status: 307, headers: { Location: '/api/lessons/r1' }, body: '' },
    { path: '/api/lessons/bytes', status: 200, headers: { 'Content-Type': 'application/octet-stream' }, body: Buffer.from([0, 255, 10]) },
  ];
  const learning = createServer((request, response) => {
    const target = cases.find(item => item.path === request.url && request.method === (item.method ?? 'GET'));
    response.writeHead(target.status, target.headers);
    response.end(target.body);
  });
  const { base } = await testStack(t, learning, echo('Listening'));
  for (const { path, method, status, headers, body } of cases) {
    const result = await fetch(`${base}${path}`, { method, redirect: 'manual' });
    assert.equal(result.status, status);
    for (const [name, value] of Object.entries(headers)) assert.equal(result.headers.get(name), value);
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), Buffer.from(body));
  }
});

test('removes connection-scoped fields and points Host to the configured origin', async t => {
  let received;
  const learning = createServer((request, response) => {
    received = request.headers;
    response.writeHead(200, {
      Connection: 'x-response-hop', 'x-response-hop': 'upstream-only',
      'x-response-end-to-end': 'keep', 'Set-Cookie': ['a=1', 'b=2'],
    });
    response.end('ok');
  });
  const { base, learningTarget } = await testStack(t, learning, echo('Listening'));
  const { response, body } = await rawRequest(`${base}/api/lessons`, {
    headers: { Host: 'example.test', Connection: 'X-Request-Hop', 'x-request-hop': 'client-only', 'x-client-header': 'keep' },
  });
  assert.equal(received.host, new URL(learningTarget).host);
  assert.equal(received['x-request-hop'], undefined);
  assert.equal(received['x-client-header'], 'keep');
  assert.equal(response.headers['x-response-hop'], undefined);
  assert.equal(response.headers['x-response-end-to-end'], 'keep');
  assert.deepEqual(response.headers['set-cookie'], ['a=1', 'b=2']);
  assert.equal(body.toString(), 'ok');
});

test('routes Auth requests and preserves Cookie and separate Set-Cookie headers', async t => {
  const requests = [];
  const session = 'nihongo_session=test-session; Max-Age=3600; Path=/api/auth; HttpOnly; SameSite=Lax; Secure';
  const extra = 'test=1; Path=/api/auth; SameSite=Lax';
  const auth = createServer(async (request, response) => {
    requests.push({ path: request.url, method: request.method, cookie: request.headers.cookie,
      body: (await readBody(request)).toString() });
    response.writeHead(201, {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': [session, extra],
    });
    response.end('{"user":{"id":"test-id","name":"Test","email":"test@example.test"}}');
  });
  t.after(() => stop(auth));
  const gateway = createGateway({ authTarget: await listen(auth) });
  t.after(() => stop(gateway));
  const base = await listen(gateway);
  const sent = '{"name":"Test","email":"test@example.test","password":"test-password"}';
  const { response, body } = await rawRequest(`${base}/api/auth/register?client=web%2Bpreview`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'nihongo_session=old-session' },
  }, sent);
  assert.deepEqual(requests, [{
    path: '/api/auth/register?client=web%2Bpreview', method: 'POST', cookie: 'nihongo_session=old-session', body: sent,
  }]);
  assert.equal(response.statusCode, 201);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(response.headers['set-cookie'], [session, extra]);
  assert.equal(JSON.parse(body.toString()).user.email, 'test@example.test');
});

test('routes Progress with the incoming session cookie, raw path and body', async t => {
  const progress = createServer(async (request, response) => {
    assert.equal(request.url, '/api/progress/attempts?lessonId=k1');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.cookie, 'nihongo_session=test-session');
    assert.equal((await readBody(request)).toString(), '{"id":"attempt"}');
    response.writeHead(201, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end('{"attempt":{"id":"attempt"}}');
  });
  t.after(() => stop(progress));
  const gateway = createGateway({ progressTarget: await listen(progress) });
  t.after(() => stop(gateway));
  const base = await listen(gateway);
  const { response, body } = await rawRequest(`${base}/api/progress/attempts?lessonId=k1`, {
    method: 'POST', headers: { Cookie: 'nihongo_session=test-session', 'Content-Type': 'application/json' },
  }, '{"id":"attempt"}');
  assert.equal(response.statusCode, 201);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.equal(body.toString(), '{"attempt":{"id":"attempt"}}');
});

test('a stopped upstream returns 502 while the other service and subsequent retries work', async t => {
  const learning = echo('Learning');
  const listening = echo('Listening');
  const { base, learningTarget, listeningTarget } = await testStack(t, learning, listening);
  const lessonPath = '/api/lessons/r1';
  const listeningPath = '/api/listening/lessons/l1';

  for (const { target, old, name, path, otherPath, otherName } of [
    { target: learningTarget, old: learning, name: 'Learning', path: lessonPath, otherPath: listeningPath, otherName: 'Listening' },
    { target: listeningTarget, old: listening, name: 'Listening', path: listeningPath, otherPath: lessonPath, otherName: 'Learning' },
  ]) {
    await stop(old);
    const failed = await fetch(`${base}${path}`);
    assert.equal(failed.status, 502);
    const error = (await failed.json()).error;
    assert.equal(error.code, 'UPSTREAM_UNAVAILABLE');
    assert.ok(error.message.includes(name));
    const other = await fetch(`${base}${otherPath}`);
    assert.equal(other.status, 200);
    assert.equal((await other.json()).service, otherName);

    const replacement = echo(name);
    t.after(() => stop(replacement));
    await listen(replacement, Number(new URL(target).port));
    const retried = await fetch(`${base}${path}`);
    assert.equal(retried.status, 200);
    assert.equal((await retried.json()).service, name);
  }
});

test('an upstream without headers returns 504 and the abandoned request is closed', { timeout: 3000 }, async t => {
  const learning = createServer();
  const arrived = once(learning, 'request');
  const { base } = await testStack(t, learning, echo('Listening'), 150);
  const pending = fetch(`${base}/api/lessons/r1`);
  const [, upstreamResponse] = await arrived;
  const canceled = once(upstreamResponse, 'close');
  const result = await pending;
  assert.equal(result.status, 504);
  assert.equal((await result.json()).error.code, 'UPSTREAM_TIMEOUT');
  await canceled;
  assert.equal(upstreamResponse.writableFinished, false);
  const other = await fetch(`${base}/api/listening/lessons/l1`);
  assert.equal((await other.json()).service, 'Listening');
});

test('requests to a stopped service share one name lookup, and the next request after it ends looks again', async t => {
  const lookups = [];
  const gateway = createGateway({ learningTarget: 'http://learning:3001', lookup: (...call) => lookups.push(call) });
  t.after(() => stop(gateway));
  const base = await listen(gateway);
  const failNext = async count => {
    const arrived = Array.from({ length: count }, () => once(gateway, 'request'));
    const answers = Array.from({ length: count }, () => fetch(`${base}/api/lessons`));
    await Promise.all(arrived);
    await new Promise(resolve => setTimeout(resolve, 100));
    const [hostname, , done] = lookups.at(-1);
    assert.equal(hostname, 'learning');
    done(Object.assign(new Error('getaddrinfo EAI_AGAIN learning'), { code: 'EAI_AGAIN' }));
    for (const answer of await Promise.all(answers)) {
      assert.equal(answer.status, 502);
      assert.equal((await answer.json()).error.code, 'UPSTREAM_UNAVAILABLE');
    }
  };
  await failNext(5);
  assert.equal(lookups.length, 1);
  await failNext(1);
  assert.equal(lookups.length, 2);
});

test('checks upstream origins and timeout at startup', () => {
  for (const target of ['example.test', 'file:///tmp/example', 'http://example.test/extra', 'http://example.test/?q=',
    'http://user@example.test', 'http://example.test/#foo']) {
    assert.throws(() => createGateway({ learningTarget: target }), /LEARNING_API_TARGET/);
  }
  assert.throws(() => createGateway({ authTarget: 'http://example.test/auth' }), /AUTH_API_TARGET/);
  assert.throws(() => createGateway({ progressTarget: 'http://example.test/progress' }), /PROGRESS_API_TARGET/);
  for (const timeout of [0, -1, 0.5, NaN, 2_147_483_648]) {
    assert.throws(() => createGateway({ upstreamTimeoutMs: timeout }), /UPSTREAM_TIMEOUT_MS/);
  }
});

test('health answers for the Gateway alone while services are down', async t => {
  const learning = echo('Learning');
  const listening = echo('Listening');
  const { base } = await testStack(t, learning, listening);
  await Promise.all([stop(learning), stop(listening)]);
  const health = await fetch(`${base}/health`);
  assert.deepEqual([health.status, await health.json()], [200, { status: 'ok' }]);
  assert.equal((await fetch(`${base}/api/lessons`)).status, 502);
  assert.equal((await fetch(`${base}/health/learning`)).status, 404);
});
