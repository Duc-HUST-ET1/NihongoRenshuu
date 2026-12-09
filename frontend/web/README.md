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
- Lesson practice at `/quiz?lessonId=...`, with four questions each for N5 日, 水, and 〜てください. A practice attempt fixes its questions and order when it starts.
- `/mock` offers **Đề luyện N5 mẫu**: 4 language-knowledge, 3 reading, and 2 conversation-transcript questions. Select the full 9-question/15-minute sample or one section; N4 is marked unavailable and cannot start. Conversation practice displays its transcript and does not simulate audio.

Quiz submissions are saved in `quizResults` inside the existing `kotoba-prototype-v1` preferences. Each result includes an attempt ID, scope, lesson ID when applicable, level, timestamps, ordered question IDs, explicit `null` choices for skipped questions, the score/total, and a snapshot of its questions. Existing preferences and numeric `history` entries remain available.

Saved results open at `/quiz/results/:resultId`, including after a page reload. Review filters separate incorrect answers from skipped questions. New snapshots preserve the original content; older structured results can use question IDs when the available data verifies their score. Incomplete records show a summary. Results, quiz history, and Progress share the same percentage calculation (`Math.round(correct / total * 100)`); missing or zero totals display the known correct count without a percentage. Numeric legacy records are never assigned a guessed total.

Mock-exam results use `type: 'mock'` in the same `quizResults` history. Their `exam` snapshot includes the selected scope, section IDs and ordered question IDs, and sample duration. Results retain the manual/timeout completion reason and show raw correct/total counts for each included section. The deadline and manual submit button share one completion guard. Retry creates a new attempt with clean choices and a new deadline.

Listening lessons use a mock player because no audio assets are included. N3–N1 remain selectable for future content; sample learning data currently covers N5 and N4. The client data types and mock-data layer are isolated so API services can replace them later.

## Verify quiz data and scoring

With Node.js 22.6+:

```sh
node --experimental-strip-types tests/quiz.test.mjs
node --experimental-strip-types tests/mock.test.mjs
npm run build
```
