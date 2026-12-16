# Contract API bài N5 水（みず） (`v1`)

| Request | Status | Body mẫu |
| --- | --- | --- |
| `GET /api/lessons/v1` | `200 OK` | [lesson.json](./lesson.json) — đối tượng `Lesson` |
| `GET /api/lessons/v1/questions` | `200 OK` | [questions.json](./questions.json) — mảng `Question` |
| `GET /api/lessons/unknown` hoặc `GET /api/lessons/unknown/questions` | `404 Not Found` | [not-found.json](../learning-k1/not-found.json) — lỗi dùng chung |

Các route trả JSON với `Content-Type: application/json; charset=utf-8`. Body thành công là đối tượng hoặc mảng trực tiếp. Với ID chưa seed, `error.code` là `LESSON_NOT_FOUND` và `error.lessonId` chứa ID được yêu cầu.

| `position` trong DB | ID câu | `answer` | `options[answer]` |
| --- | --- | --- | --- |
| 1 | `v1-reading` | 0 | みず |
| 2 | `v1-meaning` | 1 | Nước |
| 3 | `v1-request` | 2 | Cho tôi một cốc nước. |
| 4 | `v1-complete` | 3 | 水 |

API trả câu theo `position` tăng dần. Mỗi câu có `lessonId`, `answer`, `explanation` và metadata lấy từ bài học (`N5`, `Từ vựng`, `Đồ ăn`). `position` chỉ dùng trong DB. Trình duyệt tiếp tục chấm điểm và lưu lịch sử.

Nội dung bài, ví dụ và bốn câu lấy từ [data.ts](../../../frontend/web/src/data.ts). Dữ liệu nạp vào DB nằm trong [v1.json](../../../backend/learning-service/seeds/v1.json).
