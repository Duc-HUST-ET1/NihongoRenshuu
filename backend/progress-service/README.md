# Progress Service

Stores and serves account history for the N5 日 (`k1`) lesson. Progress checks the incoming session cookie with Auth Service on each request and stores snapshots in its own SQLite database. [Progress API contract](../../shared/api-contracts/progress/README.md)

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

## Quick check through Gateway

Start Gateway and run the following commands against a temporary Auth database. The guest request returns `401 AUTH_REQUIRED`. The second list request uses the session from registration and returns `200` with `{"attempts":[]}` for the new account.

```sh
gateway=http://127.0.0.1:3000
cookie_jar="$(mktemp)"
curl -i "$gateway/api/progress/attempts?lessonId=k1"
curl -i -c "$cookie_jar" -H 'Content-Type: application/json' \
  -d '{"name":"Progress Demo","email":"progress-demo@example.test","password":"temporary-demo-password"}' \
  "$gateway/api/auth/register"
curl -i -b "$cookie_jar" "$gateway/api/progress/attempts?lessonId=k1"
```

Use a fresh email if the demonstration account already exists. To save a result, sign in on the web frontend, submit `k1`, then open it from **Tiến độ**.

## Test

Run `npm test` from `backend/progress-service`. Tests use temporary databases and local HTTP endpoints. They cover session checks, account isolation, validation, concurrent retry of the same ID, and Auth outage handling.
