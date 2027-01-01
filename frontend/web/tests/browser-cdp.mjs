import { setTimeout as sleep } from 'node:timers/promises';

export async function waitFor(check, description) {
  const expiresAt = Date.now() + 20_000;
  while (Date.now() < expiresAt) {
    const result = await check();
    if (result) return result;
    await sleep(50);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

// Learning draws the mixed set at random. Once the real API has answered, the page gets this known
// set instead, so a suite can check every answer.
export const fixMixedPractice = questions => `{
  const send = window.fetch;
  window.fetch = async (input, init) => {
    const response = await send(input, init);
    if (!response.ok || new URL(String(input), location.href).pathname !== '/api/practice/n5-mixed') return response;
    return new Response(${JSON.stringify(JSON.stringify(questions))}, { headers: { 'Content-Type': 'application/json' } });
  };
}`;

export class CdpConnection {
  nextId = 0;
  pending = new Map();
  methods = new Map();
  finished = new Set();
  responses = [];

  static async open(url) {
    const connection = new CdpConnection();
    connection.socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      connection.socket.addEventListener('open', resolve, { once: true });
      connection.socket.addEventListener('error', reject, { once: true });
    });
    connection.socket.addEventListener('message', event => connection.receive(JSON.parse(event.data)));
    connection.socket.addEventListener('close', () => {
      for (const request of connection.pending.values()) request.reject(new Error('CDP connection closed'));
      connection.pending.clear();
    });
    return connection;
  }

  receive({ id, method, params, result, error }) {
    const pending = this.pending.get(id);
    if (pending) {
      this.pending.delete(id);
      if (error) pending.reject(new Error(`${pending.method}: ${error.message}`));
      else pending.resolve(result);
      return;
    }
    if (method === 'Network.requestWillBeSent') {
      this.methods.set(params.requestId, params.request.method);
    }
    if (method === 'Network.responseReceived') {
      this.responses.push({ requestId: params.requestId, method: this.methods.get(params.requestId),
        url: params.response.url, status: params.response.status });
    }
    if (method === 'Network.loadingFinished') this.finished.add(params.requestId);
  }

  send(method, params = {}) {
    const id = ++this.nextId;
    const promise = new Promise((resolve, reject) => this.pending.set(id, { method, resolve, reject }));
    this.socket.send(JSON.stringify({ id, method, params }));
    return promise;
  }

  async evaluate(expression, userGesture = false) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression, userGesture, returnByValue: true, awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(result.description || exceptionDetails.text);
    return result.value;
  }

  async wait(expression, description) {
    // A poll can land while the page is being replaced; the next one reads the new page.
    return waitFor(() => this.evaluate(expression).catch(error => {
      if (!/target navigated or closed|context was destroyed|Cannot find context/.test(error.message)) throw error;
    }), description);
  }
}

