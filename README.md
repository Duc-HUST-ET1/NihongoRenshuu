# NihongoRenshuu

## Project overview
Japanese Learning Platform is an online platform for Japanese learning, covering Kanji, vocabulary, grammar, listening practice, JLPT levels N5–N1, authentication, learning history, progress tracking, responsive web access, and content administration.

## Run with Docker Compose

One command builds and starts the web app, the Gateway and the four services. Only Docker is needed, with Compose v2 and Buildx. On Ubuntu:

```sh
sudo apt install docker.io docker-compose-v2 docker-buildx
sudo usermod -aG docker "$USER"   # then sign out and in again; members of this group have root access
```

```sh
docker compose up --build --wait
node scripts/smoke-stack.mjs        # optional check, needs Node.js 24
```

Open `http://localhost:8080`. Migrations and lesson seeds run when the services start, so run the same command again after pulling new code.

| Command | Purpose |
| --- | --- |
| `docker compose ps` | State and health of each container |
| `docker compose logs -f progress` | Follow the log of one service |
| `docker compose up --build --wait progress` | Rebuild and replace one service |
| `docker compose down` | Stop and remove the containers. Accounts and progress stay in the volumes. |
| `docker compose down --volumes` | Also **delete every account and all progress** |

Set `WEB_PORT` in the shell or in a `.env` file next to `compose.yaml` to use another port. This stack has its own databases, separate from the `data/` folders used below. [How the containers are set up](infrastructure/README.md#containers)

### Run a published version

After every merge to `master`, CI publishes the six images it has just tested to GitHub Container Registry. To run them without building, give Compose a tag:

```sh
export KOTOBA_TAG=latest            # or the full commit ID of a published version
docker compose pull
docker compose up --no-build --wait
```

To go back to an older version, set `KOTOBA_TAG` to its commit ID and run the last two commands again. Accounts and progress stay, but database migrations are not undone. With `sudo`, pass the variable on the same line: `sudo KOTOBA_TAG=latest docker compose pull`. Without `KOTOBA_TAG`, Compose uses the images built on this machine. [How publishing works](infrastructure/README.md#ci-and-published-images)

## Run locally

This runs every part from source, with live reload for the web app. Use **Node.js 24.x** and npm. Open six terminals at the repository root and start the processes in the following order.

### 1. Start the Learning Service

```sh
cd backend/learning-service
npm run db:migrate
npm run db:seed
npm start
```

This service uses `backend/learning-service/data/learning.sqlite` and listens on `http://127.0.0.1:3001` by default. On an existing Sprint 10 database, run `db:migrate` and `start`. The migration removes the old `l1` lesson and its linked questions in place. Use `db:seed` for a fresh database, after pulling new lessons, or to reload the sample content. [Learning Service README](backend/learning-service/README.md)

To start with a temporary database, run `export LEARNING_DB_PATH="$(mktemp -d)/learning.sqlite"` in this terminal before the migration.

### 2. Start the Listening Service

```sh
cd backend/listening-service
npm run db:migrate
npm run db:seed
npm start
```

This service uses `backend/listening-service/data/listening.sqlite` and listens on `http://127.0.0.1:3002` by default. Its seed loads every lesson in `seeds/`, currently **Ở quán cà phê** (`l1`). [Listening Service README](backend/listening-service/README.md)

To start with a temporary database, run `export LISTENING_DB_PATH="$(mktemp -d)/listening.sqlite"` in this terminal before the migration.

### 3. Start the Auth Service

```sh
cd backend/auth-service
npm run db:migrate
npm start
```

Auth uses its own SQLite file at `backend/auth-service/data/auth.sqlite` and listens on `http://127.0.0.1:3003` by default. To use a temporary database, run `export AUTH_DB_PATH="$(mktemp -d)/auth.sqlite"` before migrating. Create an account through `/auth` when the frontend is running. [Auth commands, configuration and quick checks](backend/auth-service/README.md)

### 4. Start the Progress Service

```sh
cd backend/progress-service
npm run db:migrate
npm start
```

Progress uses `backend/progress-service/data/progress.sqlite` and listens on `http://127.0.0.1:3004` by default. It verifies sessions through `AUTH_API_TARGET`, which defaults to `http://127.0.0.1:3003`. To use a temporary database, run `export PROGRESS_DB_PATH="$(mktemp -d)/progress.sqlite"` before migrating. [Progress Service README](backend/progress-service/README.md)

To upgrade a Sprint 15 installation, stop Progress, keep `PROGRESS_DB_PATH` pointed at the existing file if you set it, and run `npm run db:migrate` before restarting. Migration `004` keeps the existing accounts, attempt IDs, submission times, and snapshots, including saved `r1` and `l1` material and mixed skill retry links.

Migration `005` lets Progress store results for any N5 lesson ID and keeps every existing row. After updating to Sprint 19, run `db:migrate` in Progress and `db:seed` in Learning. Without the migration, results for the added lessons cannot be saved.

Migration `006` adds learned lessons, the review list and settings per account. After updating to Sprint 20, run `db:migrate` in Progress before starting it. Progress does not start without the new tables.

Migration `007` adds the review schedule and keeps every list. After updating to Sprint 22, run `db:migrate` in Progress before starting it.

Learning has its own migration `005`, which adds word lists to lessons. After updating to Sprint 25, run `db:migrate` and then `db:seed` in Learning to get the 28 new lessons. Docker Compose does both when it starts.

### 5. Start the API Gateway

```sh
cd backend/api-gateway
npm start
```

The Gateway listens on `http://127.0.0.1:3000`. It forwards `/api/lessons` and `/api/practice` to Learning, `/api/listening` to Listening, `/api/auth` to Auth, and `/api/progress` to Progress. Set `LEARNING_API_TARGET`, `LISTENING_API_TARGET`, `AUTH_API_TARGET` and `PROGRESS_API_TARGET` in the Gateway terminal when the services use different addresses. [API Gateway README](backend/api-gateway/README.md)

### 6. Start the web frontend

```sh
cd frontend/web
npm ci
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`. Vite sends `/api` requests to the Gateway. Set `GATEWAY_API_TARGET` in this terminal if the Gateway uses a different address. Open **Thư viện → N5 → Nghe hiểu → Có bài luyện** to find `l1`. Vite serves its audio from `/audio/n5/l1-cafe.wav` on the same origin.

Open `/auth` to register or sign in. Reload to check the session, then sign out and reload to check the guest state. For a quick request through the Gateway, run `curl -i http://127.0.0.1:3000/api/auth/session`. A new guest session returns `200` with `{"user":null}`.

For a two-profile check, sign in and open **Thi thử JLPT → Toàn đề mẫu**. Choose **A, C, skip, D, A, skip, C, C, A** in the nine questions and confirm **Nộp bài**. Open the same web URL in another browser profile, sign in with the same account, and open the result from **Tiến độ → Kết quả trên tài khoản**. The example scores **4/9** overall, with **2/4**, **1/3**, and **1/2** in the three sections. **Làm lại** starts the same saved scope with blank choices and a fresh timer. A single section also syncs after manual submission or automatic submission at the deadline.

Account history also includes quizzes for every N5 lesson and **Luyện tổng hợp N5** with skill retries grouped below their original attempt. Guest results and existing device history stay on the device.

Saved lessons come back for review after 1, 3, 7, 14 and 30 days as long as they are remembered. **Tổng quan** and **Ôn tập** show how many are due today.

Learned lessons, the review list with its schedule, and settings follow the account too. Mark a lesson as learned and save another for review as a guest, then sign in: both move to the account and appear in any profile signed in to it. [How syncing works](frontend/web/README.md#account-study-data)

In **Tiến độ → Kết quả trên tài khoản**, use **Loại lượt** to show all results, lesson practice, N5 mixed practice, or mock exams. For lesson practice, use **Bài N5** to select a lesson. For example, `/progress?type=lesson&lessonId=k1` keeps that selection on reload and when returning from a review. The matching Gateway request is `GET /api/progress/attempts?type=lesson&lessonId=k1`. [Gateway quick check](backend/progress-service/README.md#quick-check-through-gateway)

### Preview the production build

With all five backend processes running, run these commands in `frontend/web` and open the preview URL printed by Vite.

```sh
npm run build
npm run preview
```

See the [frontend README](frontend/web/README.md#verify-quiz-data-and-scoring) for local tests and browser integration checks.

## Project goals
Establish a technology-neutral monorepo structure for independently developed, tested, built, and deployed frontend and backend components, with a future VPS deployment and CI/CD direction.

## High-level architecture
The frontend is separated from the backend. The backend contains an API Gateway and four microservices: Auth, Learning, Listening, and Progress. Services own their business logic and data and communicate through defined boundaries. Shared areas contain only contracts and schemas. Infrastructure supports operations and deployment without product business logic.

## Directory structure and responsibilities
- `frontend/web/`: responsive web client, organized by UI concerns and learning features.
- `backend/api-gateway/`: client-facing API entry and service routing boundary.
- `backend/auth-service/`: authentication and identity responsibilities.
- `backend/learning-service/`: kanji, vocabulary, grammar, lessons, and quizzes.
- `backend/listening-service/`: listening practice.
- `backend/progress-service/`: learning history and progress tracking.
- `infrastructure/`: operational and deployment concerns, organized by area.
- `shared/`: API contracts, event contracts, and schemas only; no business logic.
- `docs/`: requirements, architecture decisions, database and API documentation, UI/UX, testing, and deployment documentation.
- `.github/workflows/`: CI for the frontend, each service and the container stack, and publishing of the images.
- `scripts/`: repository-level helper scripts.

Each service is intended to build, test, and deploy independently. Services must not access another service's database directly. The frontend uses API contracts and does not import backend internals.

## Current development phase
The web frontend is a React, TypeScript, and Vite prototype. Learning serves the N5 Kanji, vocabulary, grammar and reading lessons and an N5 mixed practice set of twelve random questions. Listening serves the listening lessons. Each lesson is one seed file, and [adding a lesson](shared/api-contracts/lessons/README.md) needs no code change. Auth manages accounts and sessions. Progress stores each account's learned lessons, review list and settings, and signed-in results for those lessons, N5 mixed practice and its skill retries, and the full or section-based N5 sample exam. Each service uses Node.js 24, `node:http` and its own SQLite database. The HTTP Gateway routes requests to all four services. The browser grades attempts and uses saved snapshots for review and retry, including for guests. [Local proxy settings](frontend/web/README.md#learning-api-for-k1)

`compose.yaml` runs the whole application in containers on one machine. CI tests every part, builds the images, runs the browser suites against the running stack and publishes the images from `master`. Nothing is deployed yet.

## Pending architecture decisions
- Technology choices for the other backend services.
- API versioning and contract lifecycle for the Learning API.
- Inter-service communication patterns and event delivery requirements.
- Persistence technologies for the other services and further data ownership details.
- Identity, authorization, and session model.
- Content administration roles and publishing workflow.
- File and audio storage approach.
- VPS topology, networking, secrets handling, and deployment strategy.
- Observability, logging, backup, and recovery requirements.
- Image registry, delivery to the VPS and independent release policy.
