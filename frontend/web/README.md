# Kotoba React Prototype

This frontend is a standalone React, TypeScript, and Vite prototype. It uses local mock content and persists learner preferences, review items, progress, and assessment history in `localStorage`. No backend or real authentication is connected.

## Run locally

```sh
npm install
npm run dev
```

Create a production build with `npm run build` and serve it with `npm run preview`.

## Prototype coverage

- Mock login, registration, and onboarding for JLPT target and daily study goal.
- Responsive dashboard, content library, and N5/N4 sample content across Kanji, vocabulary, grammar, and listening.
- Lesson details with interactive ruby furigana, review list, flashcards, and quiz review.
- Custom quizzes, section-based and full mock-test flows, results, progress, and preferences.

Listening lessons use a mock player because no audio assets are included. N3–N1 remain selectable for future content; sample learning data currently covers N5 and N4. The client data types and mock-data layer are isolated so API services can replace them later.
