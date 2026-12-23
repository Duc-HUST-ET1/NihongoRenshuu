import { openDatabase, migrateDatabase } from './database.mjs';
import { createAuthServer } from './server.mjs';

const command = process.argv[2] ?? 'serve';
let db;
const closeDatabase = () => {
  if (!db) return;
  db.close();
  db = undefined;
};

try {
  if (!['migrate', 'serve'].includes(command)) throw new Error('Use migrate or serve.');
  db = openDatabase(process.env.AUTH_DB_PATH || undefined);
  if (command === 'migrate') {
    const versions = migrateDatabase(db);
    console.log(versions.length ? `Applied: ${versions.join(', ')}` : 'Database migrations are up to date.');
    closeDatabase();
  } else {
    const host = process.env.HOST || '127.0.0.1';
    const port = Number(process.env.PORT ?? 3003);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be between 0 and 65535.');
    const cookieSecure = process.env.AUTH_COOKIE_SECURE ?? '0';
    if (!['0', '1'].includes(cookieSecure)) throw new Error('AUTH_COOKIE_SECURE must be 0 or 1.');

    const server = createAuthServer(db, {
      cookieSecure: cookieSecure === '1',
      sessionTtlSeconds: process.env.AUTH_SESSION_TTL_SECONDS === undefined ? undefined
        : Number(process.env.AUTH_SESSION_TTL_SECONDS),
    });
    server.once('close', closeDatabase);
    server.once('error', error => {
      console.error(`Cannot start Auth API: ${error.message}`);
      closeDatabase();
      process.exitCode = 1;
    });
    process.once('SIGINT', () => server.close());
    process.once('SIGTERM', () => server.close());
    server.listen(port, host, () => {
      const address = server.address();
      const hostname = address.family === 'IPv6' ? `[${address.address}]` : address.address;
      console.log(`Auth API: http://${hostname}:${address.port}`);
    });
  }
} catch (error) {
  closeDatabase();
  console.error(`Auth Service: ${error.message}`);
  if (command === 'serve') console.error('Initialize the database with npm run db:migrate.');
  process.exitCode = 1;
}
