# Contract API bài N5 Thông báo thư viện (`r1`)

| Request | Status | Body mẫu |
| --- | --- | --- |
| `GET /api/lessons?level=N5` | `200 OK` | [Danh sách N5](../learning-list/README.md) có một mục `r1` với `questionCount: 3` |
| `GET /api/lessons/r1` | `200 OK` | [lesson.json](./lesson.json) |
| `GET /api/lessons/r1/questions` | `200 OK` | [questions.json](./questions.json) |

Chi tiết bài trả `passage`, một chuỗi tiếng Nhật dùng chung cho cả ba câu. Nội dung là đoạn thông báo thư viện trong [đề luyện N5 mẫu](../../../frontend/web/src/mock.ts). Mỗi câu có bốn lựa chọn và một đáp án đúng theo chỉ số bắt đầu từ 0.

| Vị trí | ID câu | `answer` | Đáp án |
| --- | --- | --- | --- |
| 1 | `r1-closed-days` | 0 | 土曜日と日曜日 |
| 2 | `r1-opening-time` | 1 | 午前９時 |
| 3 | `r1-closing-time` | 2 | 午後５時 |

API trả câu hỏi theo vị trí lưu trong SQLite. Seed lưu bài học và ba câu trong [r1.json](../../../backend/learning-service/seeds/r1.json).
