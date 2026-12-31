# Progress Service

Stores and serves account history for N5 lessons, N5 mixed practice and its skill retries, and submitted N5 sample exams. It also keeps each account's learned lessons, review list and settings. Progress checks the incoming session cookie with Auth Service on each request and stores snapshots in its own SQLite database. [Progress API contract](../../shared/api-contracts/progress/README.md)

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

For a Sprint 15 database, stop Progress and run `npm run db:migrate` with the existing database path before starting it again. Migration `004_n5_mock_attempts.sql` copies existing rows in one transaction, preserving account and attempt IDs, type, submission times, and the stored JSON. New exam results use `attempt_type = 'mock'` and a `NULL` lesson ID. Running the command again reports that the migrations are up to date.

Migration `005_any_lesson_attempts.sql` replaces the fixed list of lesson IDs in the table with a check on the ID format and copies every row. Progress keeps no list of lessons. Back up the SQLite file before migrating data you want to keep.

Migration `006_study_state.sql` adds the tables for learned lessons, reviews and settings and leaves saved attempts alone. Run it before starting the updated service.

Migration `007_review_schedule.sql` adds the review stage and next review day to saved lessons. Existing lessons have neither and count as due.

## Quick check through Gateway

Start Gateway and run the following commands against temporary Auth and Progress databases. The guest request returns `401 AUTH_REQUIRED`. The valid authenticated lists return `200` with `{"attempts":[]}` for the new account. The conflicting query returns `400 INVALID_REQUEST`.

```sh
gateway=http://127.0.0.1:3000
cookie_jar="$(mktemp)"
curl -i "$gateway/api/progress/attempts"
curl -i -c "$cookie_jar" -H 'Content-Type: application/json' \
  -d '{"name":"Progress Demo","email":"progress-demo@example.test","password":"temporary-demo-password"}' \
  "$gateway/api/auth/register"
curl -i -b "$cookie_jar" "$gateway/api/progress/attempts"
curl -i -b "$cookie_jar" "$gateway/api/progress/attempts?type=lesson"
curl -i -b "$cookie_jar" "$gateway/api/progress/attempts?type=lesson&lessonId=k1"
curl -i -b "$cookie_jar" "$gateway/api/progress/attempts?lessonId=k1"
curl -i -b "$cookie_jar" "$gateway/api/progress/attempts?type=mixed"
curl -i -b "$cookie_jar" "$gateway/api/progress/attempts?type=mock"
curl -i -b "$cookie_jar" "$gateway/api/progress/attempts?type=mock&lessonId=k1"
curl -i -b "$cookie_jar" -X PATCH -H 'Content-Type: application/json' \
  -d '{"learned":{"add":["k1"]},"review":{"add":["r1"]},"settings":{"level":"N4"}}' \
  "$gateway/api/progress/study"
curl -i -b "$cookie_jar" "$gateway/api/progress/study"
```

Use a fresh email if the demonstration account already exists. Sign in with that account on the web frontend and submit a lesson quiz, **Luyện tổng hợp N5** with a skill retry, and **Đề luyện N5 mẫu**. Compare the lists through Gateway, then verify the same filters under **Tiến độ → Kết quả trên tài khoản**. Each list is newest first and scoped to the signed-in account. The mixed filter includes the original and its skill retries. [Two-profile quick check](../../README.md#6-start-the-web-frontend)

## Test

Run `npm test` from `backend/progress-service`. Tests use temporary databases and local HTTP endpoints. They cover list filters through Gateway, study changes from two devices, upgrading existing databases, saved snapshots, account isolation, concurrent retry of the same ID, and Auth outage handling.
