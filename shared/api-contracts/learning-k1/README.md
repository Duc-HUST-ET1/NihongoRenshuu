# Contract API bài N5 日 (`k1`)

Phạm vi và stack đã được duyệt: Learning Service dùng Node.js 24, JavaScript ES modules, `node:http`, SQLite qua `node:sqlite` và kiểm thử bằng `node:test`. Contract này giữ nguyên cấu trúc `Lesson` và `Question` của prototype.

Mốc này chỉ cung cấp hai API đọc:

| Request | Status | Body mẫu |
| --- | --- | --- |
| `GET /api/lessons/k1` | `200 OK` | [lesson.json](./lesson.json): đối tượng bài học |
| `GET /api/lessons/k1/questions` | `200 OK` | [questions.json](./questions.json): mảng bốn câu hỏi |
| `GET /api/lessons/unknown` hoặc `GET /api/lessons/unknown/questions` | `404 Not Found` | [not-found.json](./not-found.json): lỗi bài không tồn tại |

Các phản hồi dùng `Content-Type: application/json; charset=utf-8`. Body thành công là đối tượng hoặc mảng trực tiếp, không có lớp bọc `data`. `error.lessonId` trong phản hồi 404 là ID được yêu cầu. Mốc này chỉ seed bài `k1`; các bài khác chưa có trong DB cũng trả 404.

## Thứ tự và đáp án

Dữ liệu mẫu khớp bài `k1` và bốn câu trong [frontend/web/src/data.ts](../../../frontend/web/src/data.ts), gồm đầy đủ ví dụ, cách đọc và giải thích tiếng Việt. Seed tương ứng nằm tại [backend/learning-service/seeds/k1.json](../../../backend/learning-service/seeds/k1.json).

| Thứ tự trong mảng | ID câu | `answer` | `options[answer]` |
| --- | --- | --- | --- |
| 1 | `k1-meaning` | `0` | Ngày, mặt trời |
| 2 | `k1-reading` | `1` | にち・ひ |
| 3 | `k1-sunday` | `2` | Tôi nghỉ vào Chủ nhật. |
| 4 | `k1-example` | `3` | 日本語を勉強します。 |

- API trả câu theo thứ tự `position` tăng dần trong DB, từ 1 đến 4. Trường nội bộ `position` không thêm vào body câu hỏi.
- Thứ tự `options` và `examples` giữ nguyên nguồn. `answer` là chỉ số bắt đầu từ 0 của phần tử trong `options`, không phải thứ tự câu hỏi.
- ID bài và ID câu giữ nguyên qua các lần seed.
- Metadata `level`, `skill`, `topic` của mỗi câu lấy qua phép join với bài học; `lesson_id` được trả dưới tên `lessonId`.
- `answer` và `explanation` được trả về để trình duyệt tiếp tục chấm điểm và hiển thị phần xem lại.

## Ranh giới tích hợp

Tạo lượt luyện, chọn đáp án, chấm điểm, snapshot câu hỏi và lưu lịch sử vẫn do trình duyệt xử lý. Hai API không nhận bài làm và không ghi attempts, tiến độ hoặc dữ liệu localStorage. Lựa chọn bỏ qua trong kết quả frontend tiếp tục được biểu diễn bằng `null`.

Auth, chấm điểm phía server, lưu lịch sử phía server, đề thi thử và nội dung ngoài bài `k1` nằm ngoài mốc này. Mã truy vấn và DB thuộc Learning Service; contract dùng chung chỉ chứa tài liệu và payload, không chứa logic nghiệp vụ hay mã nội bộ backend.
