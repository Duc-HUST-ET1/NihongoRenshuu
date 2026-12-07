# Frontend Web

## Responsibility
The web client provides the responsive interface for Japanese learning, learner progress, and administrative workflows as those are defined.

## UI/UX organization
Shared visual components, layouts, pages, routes, styles, and common client utilities belong in their corresponding `src` areas. Keep presentation concerns organized so the interface can evolve consistently.

## Feature organization
Kanji, vocabulary, grammar, listening, quizzes, and dashboard concerns are grouped under `src/features`. Feature folders organize the client experience; they do not own backend business rules.

## Backend communication
The frontend communicates with backend services through the API boundary and shared API contracts. It must not import internal backend source code.

## Responsive design
All user-facing screens must support responsive use across phone, tablet, and desktop viewport sizes.
