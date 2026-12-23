# Progress Service

Stores and serves account history for six N5 lessons (`k1`, `k2`, `v1`, `g1`, `r1`, `l1`). Progress checks the incoming session cookie with Auth Service on each request and stores snapshots in its own SQLite database. [Progress API contract](../../shared/api-contracts/progress/README.md)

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

For a Sprint 13 database, stop Progress and run `npm run db:migrate` with the existing database path before starting it again. Migration `002_n5_lesson_attempts.sql` copies existing rows in one transaction, keeping account and attempt IDs, submission times, and the stored JSON. Running the command again reports that the migrations are up to date.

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

Use a fresh email if the demonstration account already exists. Sign in with that account on the web frontend, submit a supported lesson quiz, then open it from **Tiến độ**. The unfiltered request lists all saved lesson attempts for the account. The second request filters that list to `k1`.

## Test

Run `npm test` from `backend/progress-service`. Tests use temporary databases and local HTTP endpoints. They cover upgrading a Sprint 13 database, saving and reading all six lessons, session checks, account isolation, validation, concurrent retry of the same ID, and Auth outage handling.
