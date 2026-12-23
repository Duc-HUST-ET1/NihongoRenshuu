# Progress API

These routes pass through Gateway to Progress Service. Progress forwards the request cookie to Auth's `GET /api/auth/session` and resolves ownership from the confirmed `user.id`. JSON responses include `Cache-Control: no-store`.

An optional `X-Progress-Account` header carries the account that the client expects. A mismatch with the verified session returns `409 SESSION_CHANGED` before reading or saving an attempt. Auth is the source of the account ID used for lookup and storage.

| Method and path | Success |
| --- | --- |
| `POST /api/progress/attempts` | `201` `{"attempt":{…}}` for a new attempt, `200` `{"attempt":{…}}` for an attempt already saved with the same ID and account |
| `GET /api/progress/attempts?lessonId=k1` | `200` `{"attempts":[…]}` in descending submission time, with ID as the tiebreaker |
| `GET /api/progress/attempts/:id` | `200` `{"attempt":{…}}` for an attempt owned by the current account |

The POST body is the JSON attempt itself. The attempt returned by POST, list and detail uses the same shape. `attempt` includes these fields.

| Field | Value |
| --- | --- |
| `id`, `type`, `lessonId`, `level` | UUID, `lesson`, `k1`, `N5` |
| `startedAt`, `submittedAt` | UTC ISO dates with milliseconds in chronological order |
| `questionIds`, `questions`, `answers` | Matching arrays in lesson order with a question snapshot and one `{ "questionId": "…", "selectedOption": 0 }` for each question. Choices are zero-based indexes or `null` for skipped questions. |
| `correctCount`, `totalCount` | Integers consistent with the answers and the question snapshot |
| `lessonTitle`, `missedRetryOf` | Optional display title and UUID of the source attempt for a missed-question retry |

Full attempts contain `k1-meaning`, `k1-reading`, `k1-sunday` and `k1-example` in that order. A missed-question retry can contain an ordered subset. Question snapshots include the prompt, options, correct answer, explanation and lesson metadata. The lesson fixture illustrates the shape. [Question snapshot example](../learning-k1/questions.json)

The browser grades the result and sends the complete snapshot. Progress checks the structure and score consistency before inserting. For an existing `(user.id, id)`, it returns the stored snapshot and keeps it intact, including when requests arrive concurrently.

Errors are JSON with `error.code` and `error.message`. Typical responses are as follows.

| HTTP | Code | Condition |
| --- | --- | --- |
| `400` | `INVALID_ATTEMPT` | Invalid JSON, scope, dates, question order, answers or score |
| `400` | `INVALID_REQUEST` | The list is requested with a missing, repeated or unsupported `lessonId` |
| `401` | `AUTH_REQUIRED` | Auth confirms the session is a guest session |
| `404` | `ATTEMPT_NOT_FOUND` | The ID is missing from the current account's history |
| `409` | `SESSION_CHANGED` | The expected account header differs from the current session |
| `503` | `AUTH_UNAVAILABLE` | Progress cannot confirm the session with Auth |
