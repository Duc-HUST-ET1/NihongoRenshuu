# Kotoba React Prototype

This frontend is a React, TypeScript, and Vite prototype. Learning supplies the N5 Kanji, vocabulary, grammar and reading lessons and N5 mixed practice. Listening supplies the listening lessons. The browser grades attempts, and Progress stores signed-in results for those lessons, mixed practice and its skill retries, and the N5 sample exam. Progress also keeps each account's learned lessons, review list and settings. Guests keep theirs in `localStorage`, along with device history and the log of submitted quizzes.

## Run locally

Start Learning, Listening, Auth, Progress and API Gateway before running the frontend. [Six-terminal setup](../../README.md#run-locally)

```sh
npm ci
npm run dev
```

Create a production build with `npm run build` and serve it with `npm run preview`.

<a id="learning-api-for-k1"></a>

## Components and styles

Controls are [shadcn/ui](https://ui.shadcn.com) components, copied into `src/components/ui` and adapted to Kotoba. To add one, run this from `frontend/web`, then adjust its sizes and texts:

```sh
npx shadcn@latest add calendar
```

The command reads `components.json`. It never replaces a component that exists unless `--overwrite` is passed, which would drop our changes. `@/` in an import means `src/`. [Design rules](../../docs/DESIGN_SYSTEM.md#implementation)

Each page is a file of its own (`src/*Page.tsx`), listed in `src/lazyPages.tsx`. The browser loads the open page first and the others when it is idle. The charts load only when **Tiến độ** opens.

## Learning and Listening APIs for N5 lessons

With Node.js 24, start the services in the order above. Vite **dev and preview** send `/api` to Gateway on port `3000`. It routes `/api/lessons` and `/api/practice` to Learning, `/api/listening` to Listening, `/api/auth` to Auth, and `/api/progress` to Progress. Vite serves `/audio/n5/l1-cafe.wav` directly from the web origin. [Gateway configuration](../../backend/api-gateway/README.md)

To upgrade a Sprint 10 Learning database, run `npm run db:migrate` against its existing `LEARNING_DB_PATH`. The migration removes the old `l1` rows in place. Listening uses its own SQLite file configured by `LISTENING_DB_PATH`.

To change a default, copy `.env.example` to `.env.local` and restart Vite. Rebuild after changing a browser API prefix.

| Setting | Default | Purpose |
| --- | --- | --- |
| `VITE_LEARNING_API_BASE_URL` | `/api` | Browser API prefix for lessons and practice. Compiled into the bundle. |
| `VITE_LISTENING_API_BASE_URL` | `/api/listening` | Browser API prefix for the listening catalog, lesson and questions. |
| `GATEWAY_API_TARGET` | `http://127.0.0.1:3000` | Gateway target shared by Vite dev and preview. |

A static host needs equivalent routing from `/api` to the Gateway. An absolute browser API prefix requires CORS support at its destination.

The client validates each direct JSON body, including the lesson metadata, examples, and ordered question IDs, options, explanations, and answer indexes. See the contracts for [`k1`](../../shared/api-contracts/learning-k1/README.md), [`k2`](../../shared/api-contracts/learning-k2/README.md), [`v1`](../../shared/api-contracts/learning-v1/README.md), and [`g1`](../../shared/api-contracts/learning-g1/README.md). The quiz waits for both responses and checks that the questions belong to the lesson and use its metadata. Each failed request has its own **Thử lại** action. A mismatch between the two resources retries both requests. A 404 maps to a missing lesson when the response contains `LESSON_NOT_FOUND` and the matching `error.lessonId`. Requests time out after 15 seconds and are aborted or ignored when the learner leaves or changes lesson ID.

New attempts snapshot the fetched question list when the quiz starts. Saved reviews and **Làm lại** use that snapshot. Account results load their snapshots from Progress, and device results read them from the browser. Library filters and the lesson return destination remain in the existing navigation state.

One catalog (`src/lessonCatalog.tsx`) loads [Learning summaries](../../shared/api-contracts/learning-list/README.md) and the [Listening catalog](../../shared/api-contracts/listening-l1/README.md) and feeds the dashboard, Library, reviews and progress filter. The bundle only holds the N4 samples, so [a new N5 lesson](../../shared/api-contracts/lessons/README.md) needs no change here. Custom quizzes still draw on the local question bank in `src/data.ts` and do not include added lessons. **Có bài luyện** uses `practice=1` in the URL and requires at least one question. When one catalog fails, the other catalog and the available local lessons remain visible. **Thử lại** reloads the failed catalog with the active filters intact.

## Prototype coverage

- `/auth` uses the same-origin Auth API for registration, sign-in, session lookup and sign-out. Onboarding and lesson and quiz history remain available to guests. [Auth contract](../../shared/api-contracts/auth/README.md)
- Signed-in attempts for every N5 lesson save their snapshots through `/api/progress`. Open them in **Tiến độ → Kết quả trên tài khoản** from any profile signed in to the same account. The review keeps a reading passage or a listening transcript and audio path. If saving fails, **Thử lại** resends the same attempt ID and snapshot. [Progress contract](../../shared/api-contracts/progress/README.md)
- Responsive dashboard, content library, and N5/N4 sample content across Kanji, vocabulary, grammar, and listening.
- Lesson details with interactive ruby furigana, review list, flashcards, and quiz review.
- **Ôn tập** lists saved lessons with the day each comes back. **Ôn N mục** opens `/review/session?due=1` with the lessons due today. **Ôn các mục đã chọn** opens `/review/session?ids=...` with only those items, and `/review/session` offers the whole list. A flashcard answered **Chưa nhớ** returns later in the same session. **Trắc nghiệm** asks every question of the chosen lessons, with the reading passage or audio they need; a lesson counts as remembered when all its answers are correct. Every session ends with a summary. Leaving early keeps the schedule of lessons that were not finished.
- Saved lessons follow a schedule (`src/schedule.ts`): each time a lesson is remembered on or after its day, it comes back after 1, 3, 7, 14 and then 30 days. Forgetting it starts over and leaves it due today. Remembering it before its day changes nothing. Days are calendar days on the learner's device. The dashboard and the sidebar show how many lessons are due.
- The daily goal is a number of quizzes (lesson, mixed, custom or mock exam) submitted on this device on the learner's local calendar day. Account results are counted too: `kotoba-activity-v1` keeps the ID and submission time of the last 200 submissions. It is not synced between devices.
- **Tiến độ** shows quizzes per day for the last 14 days, the share of correct answers per skill, and a calendar of study days and coming reviews. The numbers come from the results on the device, the activity log and, when signed in, the account's results; each attempt counts once (`src/insights.ts`). Flashcard reviews are not logged, so they do not mark a day.
- **Cài đặt → Giao diện** offers light, dark or the device's own theme. The choice stays on the device (`kotoba-theme`). A short script in `index.html` applies it before the first paint and must follow the same rule as `src/theme.ts`.
- Custom quizzes, section-based and full mock-test flows, results, progress, and preferences.
- Lesson practice at `/quiz?lessonId=...`, with four questions each for N5 日, 食, 水, and 〜てください. A practice attempt fixes its questions and order when it starts.
- **Ở quán cà phê** (`l1`) loads its lesson and three questions from the Listening API. Vite serves the Japanese audio from `/audio/n5/l1-cafe.wav` on the same origin. The lesson lets learners reveal the transcript. The quiz reveals it in the review after submission. Snapshots saved both before and after the service move retain the transcript and audio path for review and retry. [Listening API contract](../../shared/api-contracts/listening-l1/README.md) · [Audio credits](public/audio/n5/l1-cafe-credits.txt)
- **Luyện tổng hợp N5** on `/quiz` opens `/quiz?practice=n5-mixed`. It loads twelve random questions from the Learning API, four each for Kanji, vocabulary and grammar. **Thử lại** requests a set again after a loading error. In **Tiến độ**, skill retries appear below their original mixed attempt and have their own review links. **Làm lại** on the original starts all the saved questions, and a skill retry uses the saved missed questions for that skill. Both work from the account history while Learning is unavailable and Auth and Progress are running. [N5 mixed practice contract](../../shared/api-contracts/practice-n5-mixed/README.md)
- `/mock` offers **Đề luyện N5 mẫu** with 4 language-knowledge, 3 reading, and 2 conversation-transcript questions. Select the full 9-question, 15-minute sample or one section. N4 is marked unavailable. Conversation practice displays its transcript.

Guest submissions and quizzes outside the account sync scope are saved in `quizResults` inside the existing `kotoba-prototype-v1` preferences. Existing device history and skill retries tied to device-only results stay on the device after sign-in. Snapshots include the attempt ID, scope, lesson ID when applicable, level, timestamps, ordered question IDs, explicit `null` choices for skipped questions, the score and total, and the original questions. Existing preferences and numeric `history` entries remain available.

Device results open at `/quiz/results/:resultId` and account results at `/progress/attempts/:resultId`, including after a page reload. Review filters separate incorrect answers from skipped questions. New snapshots preserve the original content. Older structured results can use question IDs when the available data verifies their score. Incomplete records show a summary. Results, quiz history, and Progress share the same percentage calculation (`Math.round(correct / total * 100)`). Missing or zero totals display the known correct count without a percentage.

Account history in **Tiến độ** uses server-side filters for lesson practice, mixed practice, and mock exams. **Luyện theo bài** also offers every N5 lesson. The selections travel in the URL, such as `/progress?type=lesson&lessonId=k1`, and carry through review links so **Về Tiến độ** restores them. **Luyện tổng hợp N5** keeps skill retries beneath their original result. Choose **Tất cả** for the combined account history. [Progress query examples](../../backend/progress-service/README.md#quick-check-through-gateway)

Mock-exam results carry an `exam` snapshot with the scope, ordered sections and question IDs, and duration. A signed-in draft is bound to the account that started it. Guest and older device drafts resume in the same tab and save to device history. The manual submit button and deadline share one save. If saving fails, **Thử lại** sends the same ID, choices, submission time, and completion reason. In another browser profile, sign in with the same account and open **Tiến độ → Kết quả trên tài khoản** to see the total, scores by section and answer review. **Làm lại** uses the saved scope and questions with blank choices, a new ID, and a fresh timer. [Two-profile quick check](../../README.md#6-start-the-web-frontend)

The N4 listening sample has no audio. N3–N1 remain selectable for future content; sample learning data currently covers N5 and N4. The client data types and mock-data layer are isolated so API services can replace them later.

## Account study data

Learned lessons, the review list with its schedule, and settings (level, daily goal, furigana, display name, finished onboarding) belong to the account while a learner is signed in. `src/study.ts` holds the rules and `src/useAccountStudy.ts` talks to [`/api/progress/study`](../../shared/api-contracts/progress/README.md#study-state).

- Every change is written to `kotoba-account-study-v1` first and sent about 0.4 seconds later. It stays there until Progress confirms it, so learning goes on while the network or Progress is down, including after a reload. A notice says that the change is not saved yet, and sending is retried on the next change, on return to the tab, when the network is back, and every 30 seconds.
- Changes are sent as additions and removals, so edits from two devices are combined. For the same setting or the schedule of the same lesson, the last change wins. Another device's changes appear on page load or on return to the tab, not live.
- On sign-in, the guest's learned lessons, review list and schedule move to the account and leave the device list. Settings the account has never saved start from the device; otherwise the account's settings win.
- Signing out sends unsent changes first, waiting up to 3 seconds. Changes that could not be sent stay in the browser for the next sign-in of the same account. The guest view then starts with empty lists.
- Guest quiz results and the daily quiz count stay on the device.

## Verify quiz data and scoring

Run the following commands with Node.js 24.

```sh
node --experimental-strip-types tests/quiz.test.mjs
node --experimental-strip-types tests/mock.test.mjs
node --experimental-strip-types tests/learning-api.test.mjs
node --experimental-strip-types --test tests/*.test.mjs
npm run build
```

Browser integration tests use Node.js built-ins and separate browser contexts. With Learning, Listening, Auth, Progress and API Gateway running, start these in separate terminals:

```sh
npm run dev -- --host 127.0.0.1 --port 5176 --strictPort
node ../../scripts/browser-tests.mjs http://127.0.0.1:5176
```

The script runs all six suites, three at a time, and takes about a minute. It starts a separate headless Chrome, Chromium or Brave for each one; set `CHROME_PATH` if yours has another name. Do not edit the source while it runs, because Vite reloads the page.

To run one suite, start a browser yourself:

```sh
brave-browser --headless --hide-scrollbars --no-sandbox --disable-gpu --remote-debugging-port=9230 --user-data-dir=/tmp/kotoba-browser about:blank
WEB_TEST_URL=http://127.0.0.1:5176 node tests/review.e2e.mjs
```

CI runs the frontend unit tests, the build and every backend service's tests on pull requests and on pushes to `master`. CI also builds the containers and runs `scripts/smoke-stack.mjs` and all browser suites against them. `review.e2e.mjs` covers the review list, review sessions, the daily goal, settings, the theme and the progress charts; `lesson-catalog.e2e.mjs` takes every seeded lesson through a quiz and the account history; `study.e2e.mjs` checks learned lessons, reviews and settings across two browser profiles, an outage and signing out. All three register accounts, so use temporary Auth and Progress databases.

`WEB_TEST_URL` and `BROWSER_CDP_URL` override the test defaults (`http://127.0.0.1:5176`, `http://127.0.0.1:9230`). Successful requests travel through Vite and the Gateway to the real APIs. Explicit fetch fault injection covers slow responses, errors, invalid payloads, and transports resolving after navigation. The suite checks quiz flows, audio playback, local results/history/retry, duplicate submit, library filters, independent request retry, and mobile loading/error layout. It blocks external Google Fonts requests to keep navigation checks independent of that service (screenshots use fallback fonts). Screenshots are written under `/tmp/learning-k1-*.png`.

Use temporary Auth and Progress databases for the browser tests. The Progress suite checks account filters at 320 px with the keyboard, reload and return links, errors, and responses that arrive after the learner has changed filters. It also covers reopening saved results in a second profile, mock-exam timing and replay, and device history after logout.

To check migrated results in the browser, set `PROGRESS_E2E_MIGRATED_FIXTURE` to a JSON file with `email` and an `attempts` array of the original `k1`, `r1`, and `l1` snapshots in that order. To also check grouping, include a `mixed` array with the original 4/6 mixed snapshot, its 1/1 vocabulary retry and its 1/1 grammar retry. Use a temporary account with the test password from `tests/progress.e2e.mjs` and start Progress on its upgraded database. The suite opens the migrated reviews before creating its own test accounts.

The suites also run against the Docker Compose stack: `node scripts/browser-tests.mjs http://localhost:8080 --outages` from the repository root. They create accounts, so use a fresh stack. `--outages` makes the Progress suite stop and start real containers. Add `--suite progress` to run one suite, and repeat it for more. To run a suite file directly, set both `WEB_TEST_URL` and `GATEWAY_TEST_URL` to that address, as the Gateway has no port of its own there.

The Auth E2E defaults to the README Vite URL `http://localhost:5173`. Run it against a temporary `AUTH_DB_PATH` because it creates an account. It checks registration, duplicate and invalid login errors, the session cookie through Gateway, persistence on reload, sign-out, and guest access to history and both learning services.

To exercise an actual pre-move `l1` result, pass its single `QuizResult` JSON object using `LEGACY_LISTENING_RESULT_PATH=/path/to/result.json node tests/learning-k1.e2e.mjs`. Use a result submitted with A, A and the last question skipped. The suite otherwise uses a record with the Sprint 10 snapshot format.

For the four-question API lessons (`k1`, `k2`, `v1`, `g1`), the suite submits `[0, 1, 0, null]` and verifies the 2/4 score, 50% result, review and local history after reload. It starts a missed-question retry for `k2`, checks that the 2/2 and 2/4 results both reopen from Progress, and exercises the direct `k2` routes and their request retry. It also checks slow, failed and invalid responses, switches lesson IDs while requests are pending, and verifies the library's **Có bài luyện** labels at 1440, 768, 390 and 320 px. The catalog cases cover saved URL filters, reset, zero counts and retry at 320 px.

For N5 mixed practice, the suite recovers from an API error, starts a real random set of twelve, then plays a known six-question set for 4/6 (67%), reopens the result after reload and verifies that **Làm lại** uses the saved questions during an API outage. It also submits a custom quiz using the local question bank.
