# Progress API

These routes pass through Gateway to Progress Service. Progress forwards the request cookie to Auth's `GET /api/auth/session` and resolves ownership from the confirmed `user.id`. JSON responses include `Cache-Control: no-store`.

An optional `X-Progress-Account` header carries the account that the client expects. A mismatch with the verified session returns `409 SESSION_CHANGED` before reading or saving an attempt. Auth is the source of the account ID used for lookup and storage.

| Method and path | Success |
| --- | --- |
| `POST /api/progress/attempts` | `201` `{"attempt":{…}}` for a new attempt, `200` `{"attempt":{…}}` for an attempt already saved with the same ID and account |
| `GET /api/progress/attempts` | `200` `{"attempts":[…]}` for all supported lessons owned by the current account, ordered by submission time and then ID, both descending |
| `GET /api/progress/attempts?lessonId=k1` | Same list shape and order, limited to one supported lesson ID |
| `GET /api/progress/attempts/:id` | `200` `{"attempt":{…}}` for an attempt owned by the current account |

The POST body is the JSON attempt itself. The attempt returned by POST, list and detail uses the same shape. `attempt` includes these fields.

| Field | Value |
| --- | --- |
| `id`, `type`, `lessonId`, `level` | UUID, `lesson`, one of `k1`, `k2`, `v1`, `g1`, `r1`, `l1`, and `N5` |
| `startedAt`, `submittedAt` | UTC ISO dates with milliseconds in chronological order |
| `questionIds`, `questions`, `answers` | Matching arrays in lesson order with a question snapshot and one `{ "questionId": "…", "selectedOption": 0 }` for each question. Choices are zero-based indexes or `null` for skipped questions. |
| `correctCount`, `totalCount` | Integers consistent with the answers and the question snapshot |
| `lessonTitle`, `missedRetryOf` | Optional display title and UUID of the source attempt for a missed-question retry |
| `passage` | Required for `r1`. The nonempty passage shown when the learner took the quiz. |
| `listening` | Required for `l1`. Contains `audioPath` for a same-origin audio file under `/audio/` and a nonempty `transcript` ordered as `{ "speaker": "…", "text": "…" }` lines. |

Full attempts must match the ordered question IDs for the lesson. A missed-question retry can contain any nonempty subset in that order, including the full set. Each question snapshot carries its lesson ID, `N5` level, skill, topic, prompt, options, correct answer index and explanation. The question contracts show the IDs and their order.

| Lesson | Skill | Full set |
| --- | --- | --- |
| `k1` | Kanji | [4 questions](../learning-k1/questions.json) |
| `k2` | Kanji | [4 questions](../learning-k2/questions.json) |
| `v1` | Từ vựng | [4 questions](../learning-v1/questions.json) |
| `g1` | Ngữ pháp | [4 questions](../learning-g1/questions.json) |
| `r1` | Đọc hiểu | [3 questions](../learning-r1/questions.json) |
| `l1` | Nghe hiểu | [3 questions](../listening-l1/questions.json) |

The browser grades the result and sends the complete snapshot. Progress checks the structure and score consistency before inserting. Review uses the saved prompts, choices, explanations and lesson material. Audio playback uses the saved path to load the file from the web origin. For an existing `(user.id, id)`, Progress returns the stored snapshot and keeps it intact, including when requests arrive concurrently.

Errors are JSON with `error.code` and `error.message`. Typical responses are as follows.

| HTTP | Code | Condition |
| --- | --- | --- |
| `400` | `INVALID_ATTEMPT` | Invalid JSON, scope, dates, question order, answers or score |
| `400` | `INVALID_REQUEST` | The list query contains a repeated or unsupported `lessonId` |
| `401` | `AUTH_REQUIRED` | Auth confirms the session is a guest session |
| `404` | `ATTEMPT_NOT_FOUND` | The ID is missing from the current account's history |
| `409` | `SESSION_CHANGED` | The expected account header differs from the current session |
| `503` | `AUTH_UNAVAILABLE` | Progress cannot confirm the session with Auth |
