# NihongoRenshuu

## Project overview
Japanese Learning Platform is an online platform for Japanese learning, covering Kanji, vocabulary, grammar, listening practice, JLPT levels N5–N1, authentication, learning history, progress tracking, responsive web access, and content administration.

## Run locally

Use **Node.js 24.x** and npm. Run each backend and the web frontend in a separate terminal, starting each from the repository root.

### 1. Start the Learning Service

```sh
cd backend/learning-service
npm run db:migrate
npm run db:seed
npm start
```

This service uses `backend/learning-service/data/learning.sqlite` and listens on `http://127.0.0.1:3001` by default. On an existing Sprint 10 database, run `db:migrate` and `start`. The migration removes the old `l1` lesson and its linked questions in place. Use `db:seed` for a fresh database or to reload the sample content. [Learning Service README](backend/learning-service/README.md)

### 2. Start the Listening Service

```sh
cd backend/listening-service
npm run db:migrate
npm run db:seed
npm start
```

This service uses `backend/listening-service/data/listening.sqlite` and listens on `http://127.0.0.1:3002` by default. Its seed loads **Ở quán cà phê** (`l1`) and the three listening questions. [Listening Service README](backend/listening-service/README.md)

### 3. Start the web frontend

```sh
cd frontend/web
npm ci
npm run dev
```

Open the URL printed by Vite, usually `http://localhost:5173`. Vite proxies `/api/lessons` and `/api/practice` to Learning, and `/api/listening` to Listening. Open **Thư viện → N5 → Nghe hiểu → Có bài luyện** to find `l1`. The frontend serves its audio from `/audio/n5/l1-cafe.wav`.

### Preview the production build

With both services running, run these commands in `frontend/web` and open the preview URL printed by Vite.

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
- `.github/workflows/`: reserved for future workflow definitions.
- `scripts/`: repository-level helper scripts.

Each service is intended to build, test, and deploy independently. Services must not access another service's database directly. The frontend uses API contracts and does not import backend internals.

## Current development phase
The web frontend is a React, TypeScript, and Vite prototype. Learning serves `k1`, `k2`, `v1`, `g1`, `r1` and the six-question N5 mixed practice set. Listening serves `l1`. Each service uses Node.js 24, `node:http` and its own SQLite database. The browser grades attempts and uses saved snapshots for review and retry. [Local proxy settings](frontend/web/README.md#learning-api-for-k1)

Other backend services and infrastructure remain at the skeleton stage. No deployment/container stack or executable CI/CD workflow is selected here.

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
- CI/CD design and independent release policy.
