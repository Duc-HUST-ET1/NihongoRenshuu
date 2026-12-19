# Kotoba React Prototype

This frontend is a React, TypeScript, and Vite prototype. The lesson pages and new practice sessions for N5 日 (`k1`), 食 (`k2`), 水（みず） (`v1`), and 〜てください (`g1`) read each lesson and its four questions from the Learning API. Learner preferences, review items, progress, grading, and assessment history stay in `localStorage`.

## Run locally

```sh
npm install
npm run dev
```

Create a production build with `npm run build` and serve it with `npm run preview`.

<a id="learning-api-for-k1"></a>

## Learning API for k1, k2, v1, and g1

Start the [Learning Service](../../backend/learning-service/README.md) first (Node.js 24, migrate → seed → start). It listens on `http://127.0.0.1:3001` by default. Vite **dev and preview** forward `/api/lessons` and `/api/practice` to that server, so the browser uses the same origin without requiring CORS on the backend.

If an existing local database returns `404 LESSON_NOT_FOUND` for `/api/lessons/k2`, run `npm run db:seed` from `backend/learning-service` with the same `LEARNING_DB_PATH` as the running service. Verify with `curl -i http://127.0.0.1:3001/api/lessons/k2`.

There was no API base URL/client configured in the prototype. The integration adds these settings; copy `.env.example` to `.env.local` only if you need to change the defaults, then restart Vite (and rebuild for a production bundle):

| Setting | Default | Purpose |
| --- | --- | --- |
| `VITE_LEARNING_API_BASE_URL` | `/api` | Browser API prefix for lessons and practice. Compiled into the bundle. |
| `LEARNING_API_TARGET` | `http://127.0.0.1:3001` | Vite dev/preview proxy target; never exposed to the browser. |

A static production host needs a reverse proxy for `/api/lessons` and `/api/practice` to the Learning Service. An absolute browser base URL requires CORS from the destination. Vite provides the proxy for local runs.

The client validates each direct JSON body, including the lesson metadata, examples, and ordered question IDs, options, explanations, and answer indexes. See the contracts for [`k1`](../../shared/api-contracts/learning-k1/README.md), [`k2`](../../shared/api-contracts/learning-k2/README.md), [`v1`](../../shared/api-contracts/learning-v1/README.md), and [`g1`](../../shared/api-contracts/learning-g1/README.md). The quiz waits for both responses and checks that the questions belong to the lesson and use its metadata. Each failed request has its own **Thử lại** action. A mismatch between the two resources retries both requests. A 404 maps to a missing lesson when the response contains `LESSON_NOT_FOUND` and the matching `error.lessonId`. Requests time out after 15 seconds and are aborted or ignored when the learner leaves or changes lesson ID.

New attempts snapshot the fetched question list once. Saved results and **Làm lại** continue using the existing browser snapshot (including older local results); they do not need a new API call. Library filters and the lesson return destination remain in the existing navigation state.

The Library loads [N5 lesson summaries](../../shared/api-contracts/learning-list/README.md) through the same proxy. It combines the API rows with the remaining local sample lessons by ID. API fields and question counts take precedence for matching IDs. The **Có bài luyện** filter uses `practice=1` in the URL and includes lessons with at least one linked question. If the catalog request fails, local sample lessons stay visible and **Thử lại** reloads the catalog with the active filters intact.

## Prototype coverage

- Mock login, registration, and onboarding for JLPT target and daily study goal.
- Responsive dashboard, content library, and N5/N4 sample content across Kanji, vocabulary, grammar, and listening.
- Lesson details with interactive ruby furigana, review list, flashcards, and quiz review.
- Custom quizzes, section-based and full mock-test flows, results, progress, and preferences.
- Lesson practice at `/quiz?lessonId=...`, with four questions each for N5 日, 食, 水, and 〜てください. A practice attempt fixes its questions and order when it starts.
- **Luyện tổng hợp N5** on `/quiz` opens `/quiz?practice=n5-mixed`. It loads six questions from the Learning API, two each for Kanji, vocabulary and grammar. **Thử lại** requests the set again after a loading error. Progress shows the set name and opens a saved attempt after reload. **Làm lại** starts from that attempt's snapshot. [N5 mixed practice contract](../../shared/api-contracts/practice-n5-mixed/README.md)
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
node --experimental-strip-types tests/learning-api.test.mjs
node --experimental-strip-types --test tests/*.test.mjs
npm run build
```

Browser integration tests use only Node.js built-ins and a separate incognito browser context. With the Learning Service running, start these in separate terminals:

```sh
npm run dev -- --host 127.0.0.1 --port 5176 --strictPort
brave --headless --no-sandbox --disable-gpu --disable-dev-shm-usage --remote-debugging-port=9230 --user-data-dir=/tmp/kotoba-k1-api-test about:blank
node tests/learning-k1.e2e.mjs
```

Use your Chrome/Chromium/Brave executable in the second command. `WEB_TEST_URL` and `BROWSER_CDP_URL` override the test defaults (`http://127.0.0.1:5176`, `http://127.0.0.1:9230`). Successful test requests reach the real API through Vite; explicit fetch fault injection covers slow/error/invalid responses and transports resolving after navigation. The suite checks the four-question flow, local results/history/retry, duplicate submit, library filters, independent request retry, and mobile loading/error layout. It blocks external Google Fonts requests to keep navigation checks independent of that service (screenshots use fallback fonts). Screenshots are written under `/tmp/learning-k1-*.png`.

For each seeded API lesson, the suite opens the lesson from a filtered library, submits `[0, 1, 0, null]`, and verifies the 2/4 score, 50% result, review and local history after reload. It starts a missed-question retry for `k2`, checks that the 2/2 and 2/4 results both reopen from Progress, and exercises the direct `k2` routes and their request retry. It also checks slow, failed and invalid responses, switches lesson IDs while requests are pending, and verifies the library's **Có bài luyện** labels at 1440, 768, 390 and 320 px. The catalog cases cover saved URL filters, reset, zero counts and retry at 320 px.

For N5 mixed practice, the suite recovers from an API error, plays the real six-question set for 4/6 (67%), reopens the result after reload and verifies that **Làm lại** uses the saved questions during an API outage. It also submits a custom quiz using the local question bank.
