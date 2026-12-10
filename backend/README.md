# Backend

## Microservices overview
Backend consists of an API Gateway and the authentication, learning, listening, and progress services. Each service can be built, tested, and deployed independently, and components need not be deployed together.

## Preliminary responsibilities
- **API Gateway:** entry point for client requests; routes requests to service APIs and provides a consistent external boundary.
- **Auth Service:** owns authentication and identity related behavior.
- **Learning Service:** owns learning content and lesson or quiz behavior for kanji, vocabulary, and grammar.
- **Listening Service:** owns listening practice content and related behavior.
- **Progress Service:** owns learning history and progress tracking.

These are initial responsibility boundaries and do not prescribe implementation technology.

The first implemented scope is the [Learning Service k1 read API](learning-service/README.md), using Node.js 24, JavaScript ES modules, `node:http`, and SQLite through `node:sqlite`. Its [published contract](../shared/api-contracts/learning-k1/README.md) covers one N5 lesson and four questions. The other services remain skeletons; grading and history stay in the browser.

## Isolation and data ownership
Each microservice owns its business logic and data. A service must not read or write another service's database directly.

## Communication boundaries
The frontend calls the backend through published API contracts. Backend services communicate through explicit service interfaces and shared contracts where needed; shared packages contain contracts and schemas, never business logic or internal service source.
