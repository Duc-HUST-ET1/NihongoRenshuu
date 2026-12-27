import { openDatabase, migrateDatabase, seedDatabase } from './database.mjs';
import { createListeningServer } from './server.mjs';

const command = process.argv[2] ?? 'serve';
let db;
const closeDatabase = () => {
  if (!db) return;
  db.close();
  db = undefined;
};
try {
  if (!['migrate', 'seed', 'serve'].includes(command)) throw new Error('Use migrate, seed or serve.');
  const port = Number(process.env.PORT ?? 3002);
  if (command === 'serve' && (!Number.isInteger(port) || port < 0 || port > 65535)) {
    throw new Error('PORT must be an integer between 0 and 65535.');
  }
  db = openDatabase(process.env.LISTENING_DB_PATH || undefined);
  if (command === 'migrate') {
    const versions = migrateDatabase(db);
    console.log(versions.length ? `Applied: ${versions.join(', ')}` : 'Database migrations are up to date.');
    closeDatabase();
  } else if (command === 'seed') {
    for (const { lessonId, questionCount } of seedDatabase(db)) {
      console.log(`Seeded lesson ${lessonId}: ${questionCount} questions.`);
    }
    closeDatabase();
  } else {
    const server = createListeningServer(db);
    server.once('close', closeDatabase);
    server.once('error', error => {
      console.error(`Cannot start Listening API: ${error.message}`);
      closeDatabase();
      process.exitCode = 1;
    });
    process.once('SIGINT', () => server.close());
    process.once('SIGTERM', () => server.close());
    const host = process.env.HOST || '127.0.0.1';
    server.listen(port, host, () => {
      console.log(`Listening API: http://${host}:${server.address().port}`);
    });
  }
} catch (error) {
  closeDatabase();
  console.error(`Listening Service: ${error.message}`);
  console.error('Initialize the database with npm run db:migrate and npm run db:seed.');
  process.exitCode = 1;
}
