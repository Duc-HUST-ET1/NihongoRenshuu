import { openDatabase, migrateDatabase } from './database.mjs';
import { createProgressServer } from './server.mjs';

const command = process.argv[2] ?? 'serve';
let db;
function closeDatabase() {
  db?.close();
  db = undefined;
}

try {
  if (!['migrate', 'serve'].includes(command)) throw new Error('Use migrate or serve.');
  db = openDatabase(process.env.PROGRESS_DB_PATH || undefined);
  if (command === 'migrate') {
    const versions = migrateDatabase(db);
    console.log(versions.length ? `Applied: ${versions.join(', ')}` : 'Database migrations are up to date.');
    closeDatabase();
  } else {
    const host = process.env.HOST || '127.0.0.1';
    const port = Number(process.env.PORT ?? 3004);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be between 0 and 65535.');

    const server = createProgressServer(db, {
      authTarget: process.env.AUTH_API_TARGET,
      authTimeoutMs: Number(process.env.AUTH_TIMEOUT_MS ?? 3000),
    });
    server.once('close', closeDatabase);
    server.once('error', error => {
      console.error(`Cannot start Progress API: ${error.message}`);
      closeDatabase();
      process.exitCode = 1;
    });
    process.once('SIGINT', () => server.close());
    process.once('SIGTERM', () => server.close());
    server.listen(port, host, () => {
      const address = server.address();
      const hostname = address.family === 'IPv6' ? `[${address.address}]` : address.address;
      console.log(`Progress API: http://${hostname}:${address.port}`);
    });
  }
} catch (error) {
  closeDatabase();
  console.error(`Progress Service: ${error.message}`);
  if (command === 'serve') console.error('Initialize the database with npm run db:migrate.');
  process.exitCode = 1;
}
