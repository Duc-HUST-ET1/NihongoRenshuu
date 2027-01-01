import { lookup as lookupName } from 'node:dns';
import { createServer, request as requestHttp } from 'node:http';
import { request as requestHttps } from 'node:https';

const hopByHopHeaders = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade',
]);

function endToEndHeaders(headers) {
  const connectionFields = new Set(headers.connection?.toLowerCase().split(',').map(field => field.trim()));
  return Object.fromEntries(Object.entries(headers).filter(([name]) =>
    !hopByHopHeaders.has(name) && !connectionFields.has(name)));
}

function configuredOrigin(value, name) {
  const target = URL.parse(value);
  if (!target || !['http:', 'https:'].includes(target.protocol) || target.username || target.password
    || target.href !== `${target.origin}/`) {
    throw new Error(`${name} must be an HTTP or HTTPS origin without a path, query or credentials.`);
  }
  return target;
}

function sendError(response, status, code, message) {
  if (response.writableEnded || response.destroyed) return;
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify({ error: { code, message } }));
}

// Docker drops the name of a stopped container, and looking it up can then hang for seconds. Node runs
// only a few lookups at once, so one per request would soon block the running services as well.
// Requests for the same name share the lookup that is already under way.
function shareLookups(lookup) {
  const waiting = new Map();
  return (hostname, options, callback) => {
    const key = JSON.stringify([hostname, options]);
    if (waiting.has(key)) {
      waiting.get(key).push(callback);
      return;
    }
    const callbacks = [callback];
    waiting.set(key, callbacks);
    lookup(hostname, options, (...result) => {
      waiting.delete(key);
      for (const done of callbacks) done(...result);
    });
  };
}

export function createGateway({ learningTarget = 'http://127.0.0.1:3001', listeningTarget = 'http://127.0.0.1:3002',
  authTarget = 'http://127.0.0.1:3003', progressTarget = 'http://127.0.0.1:3004', upstreamTimeoutMs = 5000,
  lookup = lookupName } = {}) {
  const sharedLookup = shareLookups(lookup);
  const learning = { name: 'Learning', origin: configuredOrigin(learningTarget, 'LEARNING_API_TARGET') };
  const listening = { name: 'Listening', origin: configuredOrigin(listeningTarget, 'LISTENING_API_TARGET') };
  const auth = { name: 'Auth', origin: configuredOrigin(authTarget, 'AUTH_API_TARGET') };
  const progress = { name: 'Progress', origin: configuredOrigin(progressTarget, 'PROGRESS_API_TARGET') };
  const routes = [['/api/lessons', learning], ['/api/practice', learning], ['/api/listening', listening],
    ['/api/auth', auth], ['/api/progress', progress]];
  if (!Number.isInteger(upstreamTimeoutMs) || upstreamTimeoutMs < 1 || upstreamTimeoutMs > 2_147_483_647) {
    throw new Error('UPSTREAM_TIMEOUT_MS must be an integer between 1 and 2147483647.');
  }

  return createServer((request, response) => {
    const [path] = request.url.split('?', 1);
    // Only about the Gateway itself: a stopped service must not get it restarted.
    if (path === '/health') {
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ status: 'ok' }));
      return;
    }
    const route = routes.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
    if (!route) {
      sendError(response, 404, 'NOT_FOUND', 'Không tìm thấy đường dẫn.');
      return;
    }

    const [, { name, origin }] = route;
    const unavailable = () => sendError(response, 502, 'UPSTREAM_UNAVAILABLE',
      `Không thể kết nối hoặc đọc phản hồi từ dịch vụ ${name}. Vui lòng thử lại.`);
    const forward = origin.protocol === 'https:' ? requestHttps : requestHttp;
    const upstream = forward(origin, {
      method: request.method,
      path: request.url,
      headers: { ...endToEndHeaders(request.headers), host: origin.host },
      lookup: sharedLookup,
    }, upstreamResponse => {
      upstreamResponse.on('error', unavailable);
      response.writeHead(upstreamResponse.statusCode, endToEndHeaders(upstreamResponse.headers));
      upstreamResponse.pipe(response);
    });
    const deadline = setTimeout(() => {
      sendError(response, 504, 'UPSTREAM_TIMEOUT', `Dịch vụ ${name} phản hồi quá lâu. Vui lòng thử lại.`);
      upstream.destroy();
    }, upstreamTimeoutMs);

    response.once('finish', () => clearTimeout(deadline));
    response.once('close', () => {
      clearTimeout(deadline);
      if (!response.writableFinished) upstream.destroy();
    });
    request.once('error', () => upstream.destroy());
    upstream.once('error', unavailable);
    request.pipe(upstream);
  });
}
