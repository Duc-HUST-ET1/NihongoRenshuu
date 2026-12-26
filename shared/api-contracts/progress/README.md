# Progress API

These routes pass through Gateway to Progress Service. Progress forwards the request cookie to Auth's `GET /api/auth/session` and resolves ownership from the confirmed `user.id`. JSON responses include `Cache-Control: no-store`.

An optional `X-Progress-Account` header carries the account that the client expects. A mismatch with the verified session returns `409 SESSION_CHANGED` before reading or saving an attempt. Auth is the source of the account ID used for lookup and storage.

| Method and path | Success |
| --- | --- |
| `POST /api/progress/attempts` | `201` `{"attempt":{…}}` for a new attempt, `200` `{"attempt":{…}}` for an attempt already saved with the same ID and account |
| `GET /api/progress/attempts` | `200` `{"attempts":[…]}` for the current account's lesson attempts, mixed attempts and skill retries, and mock exams, ordered by submission time and then ID, both descending |
| `GET /api/progress/attempts?type=mixed` | Same list shape and order, limited to the requested `lesson`, `mixed`, or `mock` type. Mixed results include both original attempts and their skill retries. |
| `GET /api/progress/attempts?type=lesson&lessonId=k1` | Same list shape and order, limited to `lesson` attempts for the requested supported lesson ID. `?lessonId=k1` is equivalent. |
| `GET /api/progress/attempts/:id` | `200` `{"attempt":{…}}` for an attempt owned by the current account |

The collection query accepts at most one `type` and one `lessonId`. Omit both to list all attempts. When both are present, `type` must be `lesson`. Empty values, unknown parameters or values, repeated parameters, and incompatible combinations return `400 INVALID_REQUEST`.

The POST body is the JSON attempt itself. The attempt returned by POST, list and detail uses the same shape. `attempt` includes these fields.

| Field | Value |
| --- | --- |
| `id`, `type`, `level` | UUID, `lesson`, `mixed`, or `mock`, and `N5` |
| `lessonId`, `lessonTitle` | For `lesson` only. A supported lesson ID and an optional saved display title. |
| `startedAt`, `submittedAt` | UTC ISO dates with milliseconds in chronological order |
| `questionIds`, `questions`, `answers` | Matching arrays in attempt order with a question snapshot and one `{ "questionId": "…", "selectedOption": 0 }` for each question. Choices are zero-based indexes or `null` for skipped questions. |
| `correctCount`, `totalCount` | Integers consistent with the answers and the question snapshot |
| `missedRetryOf` | UUID of the source attempt for a missed-question retry. Required for mixed skill retries. |
| `retrySkill` | `kanji`, `vocabulary`, or `grammar`. Required for mixed skill retries. |
| `passage` | Required for `r1`. The nonempty passage shown when the learner took the quiz. |
| `listening` | Required for `l1`. Contains `audioPath` for a same-origin audio file under `/audio/` and a nonempty `transcript` ordered as `{ "speaker": "…", "text": "…" }` lines. |
| `exam`, `completionReason` | Required for `mock`. The saved exam scope and section snapshots, and `manual` or `timeout`. |

### Lesson attempts

Full lesson attempts must match the ordered question IDs for the lesson. A lesson retry can contain any nonempty subset in that order, including the full set. Each question snapshot carries its lesson ID, `N5` level, skill, topic, prompt, options, correct answer index and explanation. The question contracts show the IDs and their order.

| Lesson | Skill | Full set |
| --- | --- | --- |
| `k1` | Kanji | [4 questions](../learning-k1/questions.json) |
| `k2` | Kanji | [4 questions](../learning-k2/questions.json) |
| `v1` | Từ vựng | [4 questions](../learning-v1/questions.json) |
| `g1` | Ngữ pháp | [4 questions](../learning-g1/questions.json) |
| `r1` | Đọc hiểu | [3 questions](../learning-r1/questions.json) |
| `l1` | Nghe hiểu | [3 questions](../listening-l1/questions.json) |

### Mixed attempts and skill retries

An original mixed attempt has `type: 'mixed'` and all six questions in the order in the N5 mixed practice contract. Each question retains its own `lessonId` and skill. At the attempt level, only lesson attempts have `lessonId`. [Mixed question contract](../practice-n5-mixed/README.md)

A mixed skill retry has `type: 'mixed'` and supplies both `missedRetryOf` and `retrySkill`. The source must be a saved original mixed attempt owned by the current account. Progress derives the expected list from the original's wrong or skipped answers in that skill. The retry must have at least one question and carry the entire derived list in the original order, with the same question snapshots. Its choices and score apply to the new attempt. The history list stays flat. The client groups skill retries by `missedRetryOf` and opens each entry by its own ID.

### Mock-exam attempts

Submitted N5 sample exams have `type: 'mock'` and an `exam` object with `id: 'n5-sample-v1'`, `title`, `scope`, `durationSeconds`, and `sections`. Each section records `id`, `title`, `description`, `durationSeconds`, and ordered `questionIds`. The scope `all` has the three sections in the specified order and all nine questions. The scope `section` has exactly one supported section. The exam duration is the sum of the selected section durations. At the attempt level, `lessonId` is reserved for lesson results. Questions inside an exam carry their own metadata. [N5 sample exam definition](../mock-n5/exam.json)

The question snapshots, choices, and scores cover the selected sections in order. Unanswered questions use a `null` choice in both `manual` and `timeout` submissions. The client records `timeout` when the deadline completes the attempt and `manual` when the learner confirms before it. Review and replay use the saved material. A replay gets a new attempt ID and time limit.

### Saving and errors

The browser grades the result and sends the complete snapshot. Progress checks the structure and score consistency before inserting. Review uses the saved prompts, choices, explanations and lesson material. Audio playback uses the saved path to load the file from the web origin. For an existing `(user.id, id)`, Progress returns the stored snapshot and keeps it intact, including when requests arrive concurrently.

Errors are JSON with `error.code` and `error.message`. Typical responses are as follows.

| HTTP | Code | Condition |
| --- | --- | --- |
| `400` | `INVALID_ATTEMPT` | Invalid JSON, scope, dates, question order, answers or score. For a mixed skill retry, this also covers a missing or foreign original, and differences from its missed-question snapshots. |
| `400` | `INVALID_REQUEST` | The list query contains an invalid, repeated, unknown, or conflicting filter |
| `401` | `AUTH_REQUIRED` | Auth confirms the session is a guest session |
| `404` | `ATTEMPT_NOT_FOUND` | The ID is missing from the current account's history |
| `409` | `SESSION_CHANGED` | The expected account header differs from the current session |
| `503` | `AUTH_UNAVAILABLE` | Progress cannot confirm the session with Auth |
