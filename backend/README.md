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

## Isolation and data ownership
Each microservice owns its business logic and data. A service must not read or write another service's database directly.

## Communication boundaries
The frontend calls the backend through published API contracts. Backend services communicate through explicit service interfaces and shared contracts where needed; shared packages contain contracts and schemas, never business logic or internal service source.
