# Listening API contract for N5 Ở quán cà phê (`l1`)

| Route | Response |
| --- | --- |
| `GET /api/listening/lessons?level=N5` | `200`, a catalog array that includes `l1` with `questionCount: 3` |
| `GET /api/listening/lessons/l1` | `200`, the lesson object with its audio path and transcript |
| `GET /api/listening/lessons/l1/questions` | `200`, the ordered question array |

The lesson stores the transcript in `listening.transcript` and the same-origin audio URL in `listening.audioPath`. [Lesson fixture](lesson.json)

| Position | Question ID | Answer index | Correct choice |
| --- | --- | --- | --- |
| 1 | `l1-audio-order` | 0 | Một cà phê |
| 2 | `l1-audio-place` | 1 | Tại quán |
| 3 | `l1-audio-price` | 2 | 300 yên |

The IDs, order, answer indices, and content match the previous `l1` responses. Saved attempts continue to use their snapshots. [Question fixture](questions.json)

The catalog accepts one `level=N5` query parameter. Missing and unsupported levels return `400 INVALID_REQUEST`. An unknown lesson returns `404 LESSON_NOT_FOUND` with `error.lessonId`. Requests using other methods on these routes return `405 METHOD_NOT_ALLOWED` and `Allow: GET`.
