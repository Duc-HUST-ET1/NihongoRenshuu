import { createGateway } from './server.mjs';

try {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT must be an integer between 0 and 65535.');
  }
  const server = createGateway({
    learningTarget: process.env.LEARNING_API_TARGET,
    listeningTarget: process.env.LISTENING_API_TARGET,
    authTarget: process.env.AUTH_API_TARGET,
    progressTarget: process.env.PROGRESS_API_TARGET,
    upstreamTimeoutMs: Number(process.env.UPSTREAM_TIMEOUT_MS ?? 5000),
  });
  server.once('error', error => {
    console.error(`Cannot start API Gateway: ${error.message}`);
    process.exitCode = 1;
  });
  process.once('SIGINT', () => server.close());
  process.once('SIGTERM', () => server.close());
  server.listen(port, host, () => {
    const address = server.address();
    const hostname = address.family === 'IPv6' ? `[${address.address}]` : address.address;
    console.log(`API Gateway: http://${hostname}:${address.port}`);
  });
} catch (error) {
  console.error(`Cannot start API Gateway: ${error.message}`);
  process.exitCode = 1;
}
