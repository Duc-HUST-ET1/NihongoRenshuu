# Learning Service

Backend đọc nội dung cho năm bài N5 **日 — Mặt trời, ngày (`k1`)**, **食 — Ăn (`k2`)**, **水（みず） (`v1`)**, **〜てください (`g1`)** và **Thông báo thư viện (`r1`)**. Service dùng Node.js 24, JavaScript ES modules, `node:http` và SQLite qua `node:sqlite`. Có thể chạy trực tiếp bằng Node.js, không cần cài dependency npm.

## Phạm vi

| API | Phản hồi thành công |
| --- | --- |
| `GET /api/lessons?level=N5` | `200`, mảng thẻ bài N5 với `questionCount` từ SQLite |
| `GET /api/lessons/k1` | `200`, object bài học trực tiếp |
| `GET /api/lessons/k1/questions` | `200`, mảng bốn câu trực tiếp |
| `GET /api/lessons/k2` | `200`, object bài học trực tiếp |
| `GET /api/lessons/k2/questions` | `200`, mảng bốn câu trực tiếp |
| `GET /api/lessons/v1` | `200`, object bài học trực tiếp |
| `GET /api/lessons/v1/questions` | `200`, mảng bốn câu trực tiếp |
| `GET /api/lessons/g1` | `200`, object bài học trực tiếp |
| `GET /api/lessons/g1/questions` | `200`, mảng bốn câu trực tiếp |
| `GET /api/lessons/r1` | `200`, object bài học có đoạn đọc `passage` |
| `GET /api/lessons/r1/questions` | `200`, mảng ba câu trực tiếp |
| `GET /api/practice/n5-mixed` | `200`, mảng sáu câu N5 theo thứ tự cố định |

Contract và JSON mẫu cho [danh sách N5](../../shared/api-contracts/learning-list/README.md), [`k1`](../../shared/api-contracts/learning-k1/README.md), [`k2`](../../shared/api-contracts/learning-k2/README.md), [`v1`](../../shared/api-contracts/learning-v1/README.md), [`g1`](../../shared/api-contracts/learning-g1/README.md) và [`r1`](../../shared/api-contracts/learning-r1/README.md). Bài [`l1`](../../shared/api-contracts/listening-l1/README.md) do [Listening Service](../listening-service/README.md) cung cấp.

Seed nạp bài học và câu luyện từ các tệp JSON trong `seeds/`. Màn bài học và lượt luyện mới đọc API. Tạo lượt luyện, chấm điểm, bản chụp, làm lại kết quả đã lưu và lịch sử tiếp tục ở trình duyệt. Cấu hình proxy local và kiểm thử nằm trong [README frontend](../../frontend/web/README.md).

Learning Service sở hữu DB riêng và cung cấp API đọc nội dung đã seed.

Bộ luyện tổng hợp đọc lại sáu câu đã seed của `k1`, `k2`, `v1`, `g1` từ SQLite. Mỗi kỹ năng Kanji, Từ vựng và Ngữ pháp có hai câu. DB cũ thiếu `k2` có thể nạp dữ liệu hiện tại bằng `npm run db:seed`. [Contract bộ luyện tổng hợp](../../shared/api-contracts/practice-n5-mixed/README.md)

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
curl -i 'http://127.0.0.1:3001/api/lessons?level=N5'
curl -i http://127.0.0.1:3001/api/lessons/k1
curl -i http://127.0.0.1:3001/api/lessons/k1/questions
curl -i http://127.0.0.1:3001/api/lessons/k2
curl -i http://127.0.0.1:3001/api/lessons/k2/questions
curl -i http://127.0.0.1:3001/api/lessons/v1
curl -i http://127.0.0.1:3001/api/lessons/v1/questions
curl -i http://127.0.0.1:3001/api/lessons/g1
curl -i http://127.0.0.1:3001/api/lessons/g1/questions
curl -i http://127.0.0.1:3001/api/lessons/r1
curl -i http://127.0.0.1:3001/api/lessons/r1/questions
curl -i http://127.0.0.1:3001/api/practice/n5-mixed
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

Schema được tạo bởi migration `001`. Migration `002` thêm cột `passage`. Migration `003` được giữ trong lịch sử để nhận diện schema Sprint 10. Migration `004` xóa riêng bài `l1` và các câu gắn với bài khỏi SQLite Learning, kể cả trên DB đã chạy Sprint 10. Chạy `npm run db:migrate` với cùng `LEARNING_DB_PATH` để giữ nguyên các bài khác. Sau migration, hai route Learning chi tiết cũ của `l1` trả `404 LESSON_NOT_FOUND`. [Migration chuyển `l1`](./migrations/004_move_l1_to_listening.sql)

| Bảng | Cột |
| --- | --- |
| `lessons` | `id` PK, `title`, `skill`, `level`, `topic`, `japanese`, `reading`, `meaning`, `detail`, `examples_json`, `passage`, `listening_json` |
| `questions` | `id` PK, `lesson_id` FK → `lessons.id`, `position`, `prompt`, `options_json`, `answer`, `explanation` |
| `schema_migrations` | `version` PK, `applied_at` |

- Bật khóa ngoại trên mỗi kết nối. `UNIQUE(lesson_id, position)` giữ vị trí câu duy nhất trong từng bài.
- `position` là số nguyên dương. Truy vấn câu luôn dùng `ORDER BY position ASC`.
- `examples_json` và `options_json` giữ nguyên thứ tự mảng. Lựa chọn phải là các chuỗi không rỗng; `answer` là số nguyên bắt đầu từ 0 và nhỏ hơn số lựa chọn. SQLite kiểm tra cả khi ghi trực tiếp vào bảng.
- Metadata `level`, `skill`, `topic` của câu được join từ `lessons`; API trả `lesson_id` dưới tên `lessonId` và không trả `position` hay chuỗi JSON nội bộ.
- Migration có version và chạy trong transaction. Seed xác thực dữ liệu trước khi upsert theo ID trong cùng một transaction. Với DB cũ, chạy `npm run db:migrate` rồi `npm run db:seed` để nạp các bài và câu luyện hiện có trong thư mục `seeds/`. Mỗi ID bài và ID câu có một bản ghi sau khi chạy lại seed.

| Thứ tự | ID câu | `answer` | Đáp án đúng |
| --- | --- | --- | --- |
| 1 | `k1-meaning` | `0` | Ngày, mặt trời |
| 2 | `k1-reading` | `1` | にち・ひ |
| 3 | `k1-sunday` | `2` | Tôi nghỉ vào Chủ nhật. |
| 4 | `k1-example` | `3` | 日本語を勉強します。 |

## Phản hồi lỗi

Hai route chi tiết kiểm tra bài tồn tại trong DB trước khi trả dữ liệu. ID chưa seed như `unknown` trả `404` với `Content-Type: application/json; charset=utf-8`:

```json
{
  "error": {
    "code": "LESSON_NOT_FOUND",
    "message": "Không tìm thấy bài học.",
    "lessonId": "unknown"
  }
}
```

`lessonId` thay bằng ID được yêu cầu. Các route chỉ hỗ trợ GET. Phương thức khác trả `405` với `Allow: GET`. Đường dẫn không khớp route trả `404 NOT_FOUND`. Route danh sách trả `400 INVALID_REQUEST` nếu thiếu `level=N5` hoặc có nhiều tham số `level`.

`/api/practice/n5-mixed` trả `503 PRACTICE_UNAVAILABLE` khi thiếu câu hoặc metadata không khớp cấp độ, bài hay kỹ năng đã chốt.

## Kiểm thử

```sh
cd backend/learning-service
npm test
```

Các test dùng DB file tạm, migration/seed thực tế và HTTP server trên cổng loopback tạm, rồi dọn tài nguyên. Test đối chiếu danh sách và các phản hồi chi tiết với JSON contract dùng chung, kiểm tra 404 và chạy lại seed trên DB mới lẫn DB cũ. Các test khác kiểm tra ràng buộc dữ liệu, việc HTTP phản ánh thay đổi trong SQLite, từ chối seed không hợp lệ, rollback toàn bộ batch khi seed lỗi và vòng đời CLI migrate → seed → serve → đóng server.

Môi trường chạy test cần cho phép listen trên `127.0.0.1`; lỗi `listen EPERM` cho biết sandbox đang chặn cổng local.

## Cấu trúc mã

- `src/database.mjs`: kết nối SQLite, migration, xác thực và seed dữ liệu.
- `src/lessons.mjs`: prepared SQL và ánh xạ dữ liệu DB sang contract.
- `src/server.mjs`: các route danh sách, chi tiết, câu hỏi theo bài và bộ luyện tổng hợp.
- `src/cli.mjs`: các lệnh migrate, seed, serve và vòng đời server.
- `tests/learning-k1.test.mjs`: kiểm thử contract, HTTP và DB tạm.
