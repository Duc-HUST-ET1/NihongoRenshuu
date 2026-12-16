# Contract API bài N5 〜てください (`g1`)

| Request | Status | Body mẫu |
| --- | --- | --- |
| `GET /api/lessons/g1` | `200 OK` | [lesson.json](./lesson.json) — đối tượng `Lesson` |
| `GET /api/lessons/g1/questions` | `200 OK` | [questions.json](./questions.json) — mảng bốn `Question` |
| `GET /api/lessons/unknown` hoặc `GET /api/lessons/unknown/questions` | `404 Not Found` | [not-found.json](../learning-k1/not-found.json) — lỗi dùng chung |

Các phản hồi dùng `Content-Type: application/json; charset=utf-8`. Body thành công là đối tượng hoặc mảng trực tiếp. Với ID chưa seed, `error.code` là `LESSON_NOT_FOUND` và `error.lessonId` chứa ID được yêu cầu.

| `position` trong DB | ID câu | `answer` | `options[answer]` |
| --- | --- | --- | --- |
| 1 | `g1-meaning` | 0 | Xin hãy nói chậm. |
| 2 | `g1-form` | 1 | Thể て + ください |
| 3 | `g1-write` | 2 | 書いて |
| 4 | `g1-request` | 3 | ここに名前を書いてください。 |

API sắp xếp theo `position`. Mỗi câu có `lessonId`, `answer`, `explanation` và metadata từ bài học (`N5`, `Ngữ pháp`, `Yêu cầu`). `position` chỉ dùng trong DB. Với `g1-form`, lựa chọn D là “Thể từ điển + ことができる” và đáp án đúng là B. Trình duyệt chấm điểm và lưu lịch sử.

Dữ liệu mẫu lấy từ [data.ts](../../../frontend/web/src/data.ts). Dữ liệu nạp vào SQLite nằm trong [g1.json](../../../backend/learning-service/seeds/g1.json).
