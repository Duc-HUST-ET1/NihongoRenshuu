# Listening Service

Listening Service serves the N5 listening catalog, lesson content, and ordered practice questions. Each file in `seeds/` is one lesson, currently **Ở quán cà phê (`l1`)**. [Adding a lesson](../../shared/api-contracts/lessons/README.md) It uses Node.js 24, `node:http`, and `node:sqlite`.

## Run locally

Run from the repository root in a terminal dedicated to Listening Service.

```sh
cd backend/listening-service
npm run db:migrate
npm run db:seed
npm start
```

The service defaults to `127.0.0.1:3002`. `HOST` and `PORT` configure the address. `LISTENING_DB_PATH` configures the SQLite file and defaults to `backend/listening-service/data/listening.sqlite`. Use a distinct SQLite file for each service. Vite uses `LISTENING_API_TARGET` for its dev and preview proxy if the Listening Service address changes.

## API boundary
| Method | Route | Response |
| --- | --- | --- |
| GET | `/api/listening/lessons?level=N5` | Lesson summaries with SQLite-backed `questionCount` |
| GET | `/api/listening/lessons/l1` | Lesson metadata, audio path and transcript |
| GET | `/api/listening/lessons/l1/questions` | Three questions in seed order |

The browser loads `/audio/n5/l1-cafe.wav` from Vite's public assets on the same origin. [Listening API contract](../../shared/api-contracts/listening-l1/README.md)

## Data ownership
The versioned migration creates the listening schema. Seeding upserts each lesson and replaces its questions in one transaction, so running it again adds no duplicates. [Migration](migrations/001_listening_content.sql) · [Seed](seeds/l1.json)

## Tests

```sh
npm test
```

Tests exercise repeat migrations and seeding, SQLite-backed HTTP responses, question order, error payloads, and seed validation with isolated databases.
