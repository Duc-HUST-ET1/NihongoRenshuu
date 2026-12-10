# Learning Service

Backend đọc nội dung cho bài N5 **日 — Mặt trời, ngày (`k1`)**, dùng Node.js 24, JavaScript ES modules, `node:http` và SQLite qua `node:sqlite`. Không có dependency npm bổ sung; không cần chạy `npm install`.

## Phạm vi

| API | Phản hồi thành công |
| --- | --- |
| `GET /api/lessons/k1` | `200`, object bài học trực tiếp |
| `GET /api/lessons/k1/questions` | `200`, mảng bốn câu trực tiếp |

Contract và JSON mẫu: [shared/api-contracts/learning-k1](../../shared/api-contracts/learning-k1/README.md).

Chỉ seed bài `k1` và bốn câu hiện có trong `frontend/web/src/data.ts`, không dùng demo ba câu cũ. Hai màn `/learn/k1` và lượt mới ở `/quiz?lessonId=k1` đã đọc hai API này; cấu hình proxy local và kiểm thử nằm trong [README frontend](../../frontend/web/README.md#learning-api-for-k1). Tạo lượt luyện, chấm điểm, snapshot, làm lại kết quả đã lưu và lịch sử tiếp tục ở trình duyệt.

Auth, attempts/chấm điểm/lịch sử trên server, đề thi thử và nội dung khác ngoài `k1` nằm ngoài mốc này. Learning Service sở hữu DB riêng; service khác và API Gateway không truy cập trực tiếp DB này.

## Chạy local

Yêu cầu Node.js **24.x**. Từ thư mục gốc repo:

```sh
cd backend/learning-service
npm run db:migrate
npm run db:seed
npm start
```

API mặc định chạy tại `http://127.0.0.1:3001`. Startup chỉ mở API, không tự seed lại dữ liệu. Nếu DB chưa được khởi tạo, chạy migration và seed trước.

```sh
curl -i http://127.0.0.1:3001/api/lessons/k1
curl -i http://127.0.0.1:3001/api/lessons/k1/questions
curl -i http://127.0.0.1:3001/api/lessons/unknown
curl -i http://127.0.0.1:3001/api/lessons/unknown/questions
```

Biến môi trường:

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `LEARNING_DB_PATH` | `backend/learning-service/data/learning.sqlite`, tính từ vị trí mã service | Đường dẫn DB; giá trị tương đối do người dùng đặt được tính từ thư mục chạy lệnh |
| `HOST` | `127.0.0.1` | Địa chỉ listen local |
| `PORT` | `3001` | Cổng HTTP; `0` dùng cổng tạm do hệ điều hành chọn |

`data/` được bỏ qua bởi Git; DB local không nằm trong mã nguồn. `SIGINT`/`SIGTERM` đóng HTTP server và kết nối DB.

## Schema, migration và seed

Migration: [001_learning_content.sql](./migrations/001_learning_content.sql). Bộ dữ liệu seed: [seeds/k1.json](./seeds/k1.json).

| Bảng | Cột |
| --- | --- |
| `lessons` | `id` PK, `title`, `skill`, `level`, `topic`, `japanese`, `reading`, `meaning`, `detail`, `examples_json` |
| `questions` | `id` PK, `lesson_id` FK → `lessons.id`, `position`, `prompt`, `options_json`, `answer`, `explanation` |
| `schema_migrations` | `version` PK, `applied_at` |

- Bật khóa ngoại trên mỗi kết nối. `UNIQUE(lesson_id, position)` giữ vị trí câu duy nhất trong từng bài.
- `position` là số nguyên dương, từ 1 đến 4 cho seed này; truy vấn câu luôn dùng `ORDER BY position ASC`.
- `examples_json` và `options_json` giữ nguyên thứ tự mảng. Lựa chọn phải là các chuỗi không rỗng; `answer` là số nguyên bắt đầu từ 0 và nhỏ hơn số lựa chọn. SQLite kiểm tra cả khi ghi trực tiếp vào bảng.
- Metadata `level`, `skill`, `topic` của câu được join từ `lessons`; API trả `lesson_id` dưới tên `lessonId` và không trả `position` hay chuỗi JSON nội bộ.
- Migration có version và chạy trong transaction. Seed kiểm tra đủ bốn ID/thứ tự/metadata/đáp án trước khi ghi; upsert theo ID trong một transaction nên chạy lại không tạo bản ghi trùng.

| Thứ tự | ID câu | `answer` | Đáp án đúng |
| --- | --- | --- | --- |
| 1 | `k1-meaning` | `0` | Ngày, mặt trời |
| 2 | `k1-reading` | `1` | にち・ひ |
| 3 | `k1-sunday` | `2` | Tôi nghỉ vào Chủ nhật. |
| 4 | `k1-example` | `3` | 日本語を勉強します。 |

## Phản hồi lỗi

Cả hai route kiểm tra bài tồn tại trong DB trước khi trả dữ liệu. ID chưa seed, ví dụ `unknown` hoặc `k2`, trả `404` với `Content-Type: application/json; charset=utf-8`:

```json
{
  "error": {
    "code": "LESSON_NOT_FOUND",
    "message": "Không tìm thấy bài học.",
    "lessonId": "unknown"
  }
}
```

`lessonId` thay bằng ID được yêu cầu. Hai route chỉ hỗ trợ GET; phương thức khác trả `405` với `Allow: GET`. Đường dẫn ngoài hai route trả `404 NOT_FOUND`.

## Kiểm thử

```sh
cd backend/learning-service
npm test
```

Các test dùng DB file tạm, migration/seed thực tế và HTTP server trên cổng loopback tạm, rồi dọn tài nguyên. Payload được so sánh với JSON contract dùng chung. Chín test kiểm tra hai phản hồi thành công, đủ bốn câu đúng nội dung/thứ tự, 404 ở cả hai route, chạy lại migration/seed, mở lại DB, ràng buộc dữ liệu, việc HTTP phản ánh thay đổi trong SQLite, từ chối seed không hợp lệ, rollback khi seed lỗi và vòng đời CLI migrate → seed → serve → đóng server.

Môi trường chạy test cần cho phép listen trên `127.0.0.1`; lỗi `listen EPERM` cho biết sandbox đang chặn cổng local.

## Cấu trúc mã

- `src/database.mjs`: kết nối SQLite, migration, xác thực và seed dữ liệu.
- `src/lessons.mjs`: prepared SQL và ánh xạ dữ liệu DB sang contract.
- `src/server.mjs`: hai route HTTP; import module không tự mở cổng.
- `src/cli.mjs`: các lệnh migrate, seed, serve và vòng đời server.
- `tests/learning-k1.test.mjs`: kiểm thử contract, HTTP và DB tạm.
