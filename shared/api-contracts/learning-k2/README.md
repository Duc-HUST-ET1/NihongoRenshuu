# Contract API bài N5 食 — Ăn (`k2`)

| Request | Status | Body mẫu |
| --- | --- | --- |
| `GET /api/lessons/k2` | `200 OK` | [lesson.json](./lesson.json) |
| `GET /api/lessons/k2/questions` | `200 OK` | [questions.json](./questions.json) |
| `GET /api/lessons/unknown` hoặc `GET /api/lessons/unknown/questions` | `404 Not Found` | [not-found.json](../learning-k1/not-found.json) |

Các phản hồi dùng `Content-Type: application/json; charset=utf-8`. Body thành công là đối tượng bài học hoặc mảng câu hỏi trực tiếp. Với ID chưa seed, `error.code` là `LESSON_NOT_FOUND` và `error.lessonId` chứa ID được yêu cầu.

| Vị trí trong SQLite | ID câu | `answer` | Đáp án |
| --- | --- | --- | --- |
| 1 | `k2-meaning` | 0 | Ăn, thức ăn |
| 2 | `k2-reading` | 1 | たべる |
| 3 | `k2-breakfast` | 2 | Tôi ăn sáng. |
| 4 | `k2-complete` | 3 | 食べます |

API trả các câu theo thứ tự trên. Mỗi câu có bốn lựa chọn, giải thích tiếng Việt và metadata `N5`, `Kanji`, `Đời sống`. Vị trí chỉ dùng trong SQLite. [API danh sách N5](../learning-list/README.md) trả một mục `k2` với `questionCount: 4` sau khi seed.

Nội dung bài học khớp mục `k2` trong [data.ts](../../../frontend/web/src/data.ts). Dữ liệu bài học và câu hỏi được nạp từ [k2.json](../../../backend/learning-service/seeds/k2.json).
