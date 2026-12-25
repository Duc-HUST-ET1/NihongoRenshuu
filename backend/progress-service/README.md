# Progress Service

Stores and serves account history for six N5 lessons (`k1`, `k2`, `v1`, `g1`, `r1`, `l1`), N5 mixed practice, and its skill retries. Progress checks the incoming session cookie with Auth Service on each request and stores snapshots in its own SQLite database. Each mixed skill retry uses the exact missed questions from an original attempt saved to the same account. [Progress API contract](../../shared/api-contracts/progress/README.md)

## Run locally

Use Node.js 24.x. Start Auth Service first, then run these commands from the repo root. [Auth setup](../auth-service/README.md)

```sh
cd backend/progress-service
npm run db:migrate
npm start
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Listen address |
| `PORT` | `3004` | HTTP port |
| `PROGRESS_DB_PATH` | `backend/progress-service/data/progress.sqlite` | Progress SQLite file |
| `AUTH_API_TARGET` | `http://127.0.0.1:3003` | Origin of Auth Service |
| `AUTH_TIMEOUT_MS` | `3000` | Auth request deadline in milliseconds |

For a disposable database, run `export PROGRESS_DB_PATH="$(mktemp -d)/progress.sqlite"` before migrating. Use the same value for `npm start`. Keep `AUTH_TIMEOUT_MS` shorter than the Gateway upstream deadline so that the client receives the Progress error when Auth is slow. [Gateway configuration](../api-gateway/README.md)

For a Sprint 14 database, stop Progress and run `npm run db:migrate` with the existing database path before starting it again. Migration `003_n5_mixed_attempts.sql` copies existing rows in one transaction with `attempt_type = 'lesson'`, preserving account and attempt IDs, submission times, and the stored JSON. New mixed rows use `attempt_type = 'mixed'` and a `NULL` lesson ID. Running the command again reports that the migrations are up to date.

## Quick check through Gateway

Start Gateway and run the following commands against temporary Auth and Progress databases. The guest request returns `401 AUTH_REQUIRED`. Both authenticated list requests return `200` with `{"attempts":[]}` for the new account.

```sh
gateway=http://127.0.0.1:3000
cookie_jar="$(mktemp)"
curl -i "$gateway/api/progress/attempts"
curl -i -c "$cookie_jar" -H 'Content-Type: application/json' \
  -d '{"name":"Progress Demo","email":"progress-demo@example.test","password":"temporary-demo-password"}' \
  "$gateway/api/auth/register"
curl -i -b "$cookie_jar" "$gateway/api/progress/attempts"
curl -i -b "$cookie_jar" "$gateway/api/progress/attempts?lessonId=k1"
```

Use a fresh email if the demonstration account already exists. Sign in with that account on the web frontend, submit **Luyện tổng hợp N5**, and retry a skill with a missed question. Open the same account in another browser profile and verify the grouped results in **Tiến độ**. The unfiltered request lists every supported attempt for that account. The filtered request lists its `k1` lesson attempts. [Two-profile quick check](../../README.md#6-start-the-web-frontend)

## Test

Run `npm test` from `backend/progress-service`. Tests use temporary databases and local HTTP endpoints. They cover upgrading existing databases, lesson and mixed snapshots, validation of the original attempt and missed questions for a skill retry, account isolation, concurrent retry of the same ID, and Auth outage handling.
