# NihongoRenshuu

## Project overview
Japanese Learning Platform is an online platform for Japanese learning, covering Kanji, vocabulary, grammar, listening practice, JLPT levels N5–N1, authentication, learning history, progress tracking, responsive web access, and content administration.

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
The web frontend is a React, TypeScript, and Vite prototype with local learning state. The [Learning Service](backend/learning-service/README.md) implements two read APIs for the N5 日 (`k1`) lesson and its four practice questions, using Node.js 24, JavaScript ES modules, `node:http`, and SQLite through `node:sqlite`. The [shared API contract](shared/api-contracts/learning-k1/README.md) defines the payloads. `/learn/k1` and new `/quiz?lessonId=k1` sessions use these APIs with runtime validation, loading/error states and retry. Grading, saved snapshots, retrying saved results, and assessment history remain in the browser. Local proxy configuration and integration checks are documented in the [frontend README](frontend/web/README.md#learning-api-for-k1).

Other backend services and infrastructure remain at the skeleton stage. No deployment/container stack or executable CI/CD workflow is selected here.

## Pending architecture decisions
- Technology choices for the other backend services.
- API versioning and contract lifecycle beyond the scoped k1 read APIs.
- Inter-service communication patterns and event delivery requirements.
- Persistence technologies for the other services and further data ownership details.
- Identity, authorization, and session model.
- Content administration roles and publishing workflow.
- File and audio storage approach.
- VPS topology, networking, secrets handling, and deployment strategy.
- Observability, logging, backup, and recovery requirements.
- CI/CD design and independent release policy.
