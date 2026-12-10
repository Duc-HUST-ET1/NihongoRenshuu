# Đề xuất backend và API cho bài N5 日 (`k1`)

**Trạng thái: Đã được Đức duyệt và triển khai trong working tree local.**

Tài liệu lưu lại khảo sát và phương án cho mốc backend đầu tiên. Đức đã chốt Node.js 24, JavaScript ES modules, `node:http`, SQLite qua `node:sqlite`, `node:test` và hai GET bên dưới. Contract hiện hành nằm trong [shared/api-contracts/learning-k1](../../shared/api-contracts/learning-k1/README.md); cách chạy và schema thực tế nằm trong [README Learning Service](../../backend/learning-service/README.md).

## 1. Mốc nguồn và kết quả khảo sát ban đầu

- Nhánh khi khảo sát: `master`.
- Commit: `1e0e96fa144018dff6d6b37b77e0ba06b58cd6a9`.
- Working tree sạch khi khảo sát; dữ liệu đối chiếu lấy từ working tree local.
- [README gốc](../../README.md#current-development-phase) ghi các quyết định công nghệ còn mở.
- [README backend](../../backend/README.md#preliminary-responsibilities) chưa quy định công nghệ triển khai.
- Tại thời điểm khảo sát ban đầu, backend chỉ có README và khung thư mục; chưa có dependency, API, schema hay migration.
- [Learning Service](../../backend/learning-service/README.md) sở hữu nội dung bài học và câu hỏi. Mỗi service sở hữu DB riêng; service khác và API Gateway không truy cập trực tiếp DB này.
- Frontend hiện dùng React 19, TypeScript 5.7 và Vite 6. Máy local khi khảo sát có Node.js `v24.22.2` và SQLite tích hợp `3.53.4`.

## 2. Phạm vi mốc này

Đưa đúng bài N5 日 — Mặt trời, ngày (`k1`) và bốn câu luyện hiện có vào DB, rồi cung cấp hai API đọc:

- `GET /api/lessons/k1`
- `GET /api/lessons/k1/questions`

Chấm điểm, tạo lượt luyện và lưu lịch sử tiếp tục ở trình duyệt. Auth, chấm điểm và lưu attempts trên server, đề thi thử, các bài và cấp độ khác nằm ngoài mốc này.

## 3. Nguồn dữ liệu và hành vi frontend hiện tại

Nguồn chuẩn là [frontend/web/src/data.ts](../../frontend/web/src/data.ts): đủ bài `k1` và đúng bốn câu, không thấy nguồn mâu thuẫn. Không dùng demo ba câu cũ.

Tại thời điểm khảo sát backend, hai màn [LessonPage và QuizSession](../../frontend/web/src/App.tsx) đọc trực tiếp `lessons` và `questionsForLesson()` trong frontend:

- `/learn/k1` lấy nghĩa, cách đọc, ghi nhớ và ví dụ của bài từ `lessons`.
- `/quiz?lessonId=k1` lấy các câu có `lessonId === 'k1'`, giữ thứ tự trong dữ liệu và chốt nội dung khi bắt đầu lượt.
- [createQuizAttempt và gradeQuiz](../../frontend/web/src/quiz.ts) giữ snapshot câu hỏi, so sánh chỉ số lựa chọn với `answer`, biểu diễn câu bỏ qua bằng `null` và tạo dữ liệu kết quả để lưu trong trình duyệt.

Contract đề xuất giữ nguyên tên trường và cấu trúc `Lesson` / `Question` đang dùng để thuận tiện cho bước nối dữ liệu API.

**Cập nhật tích hợp:** `/learn/k1` và lượt mới ở `/quiz?lessonId=k1` đã chuyển sang hai API theo contract hiện hành, có kiểm tra dữ liệu, trạng thái tải/lỗi và thử lại riêng từng request. Lượt luyện chốt snapshot khi bắt đầu; kết quả/lịch sử và hành vi làm lại vẫn ở trình duyệt. Đã đối chiếu HTTP thật với SQLite tạm trước khi viết tích hợp. Cấu hình API/proxy và cách chạy kiểm thử nằm trong [README frontend](../../frontend/web/README.md#learning-api-for-k1).

## 4. Stack đề xuất

**Node.js 24 + JavaScript ES modules + `node:http` + SQLite qua `node:sqlite`. Kiểm thử bằng `node:test`.**

Phương án tận dụng Node.js đang có và SQLite tích hợp, không cần thêm framework HTTP, ORM hay DB server cho phạm vi hai GET.

Mã thực thi và DB thuộc `backend/learning-service`. Contract thuộc `shared/api-contracts`; frontend dùng API contract, không import mã nội bộ backend.

## 5. Schema DB đề xuất

| Bảng | Nội dung |
| --- | --- |
| `lessons` | `id` khóa chính; `title`, `skill`, `level`, `topic`, `japanese`, `reading`, `meaning`, `detail`, `examples_json` |
| `questions` | `id` khóa chính; `lesson_id` khóa ngoại tới `lessons.id`; `position`, `prompt`, `options_json`, `answer`, `explanation` |
| `schema_migrations` | Phiên bản migration và thời điểm áp dụng |

Quy ước lưu và truy vấn:

- `UNIQUE(lesson_id, position)` giữ thứ tự câu trong từng bài; dùng `position` từ 1 đến 4 cho bộ `k1`.
- API truy vấn câu bằng `ORDER BY position ASC`.
- `examples_json` và `options_json` giữ nguyên thứ tự phần tử của nguồn hiện tại.
- `answer` là chỉ số bắt đầu từ 0 trong mảng lựa chọn và phải nằm trong phạm vi của mảng.
- `level`, `skill`, `topic` của câu trong phản hồi API lấy từ bài học.
- Seed có thể chạy lại mà vẫn chỉ có một bài `k1` và bốn câu, giữ nguyên ID.

## 6. JSON contract đề xuất

Hai phản hồi thành công dùng `200 OK` và `Content-Type: application/json; charset=utf-8`. Giữ nguyên tên trường frontend hiện có, không thêm lớp bọc `data`.

### 6.1. `GET /api/lessons/k1`

Status: **200 OK**.

```json
{
  "id": "k1",
  "title": "日 — Mặt trời, ngày",
  "skill": "Kanji",
  "level": "N5",
  "topic": "Thiên nhiên",
  "japanese": "日",
  "reading": "にち・ひ",
  "meaning": "ngày, mặt trời",
  "detail": "Bộ 日 thường xuất hiện trong từ chỉ thời gian và mặt trời.",
  "examples": [
    {
      "jp": "日本語を勉強します。",
      "reading": "にほんごをべんきょうします。",
      "vi": "Tôi học tiếng Nhật."
    },
    {
      "jp": "日曜日に休みます。",
      "reading": "にちようびにやすみます。",
      "vi": "Tôi nghỉ vào Chủ nhật."
    }
  ]
}
```

### 6.2. `GET /api/lessons/k1/questions`

Status: **200 OK**. Body là mảng câu hỏi theo thứ tự cố định dưới đây.

```json
[
  {
    "id": "k1-meaning",
    "lessonId": "k1",
    "prompt": "Chữ Kanji「日」có nghĩa nào sau đây?",
    "options": ["Ngày, mặt trời", "Nước", "Ngọn núi", "Ăn"],
    "answer": 0,
    "explanation": "日 mang nghĩa ngày hoặc mặt trời, thường gặp trong từ chỉ thời gian.",
    "level": "N5",
    "skill": "Kanji",
    "topic": "Thiên nhiên"
  },
  {
    "id": "k1-reading",
    "lessonId": "k1",
    "prompt": "Chọn cặp cách đọc của「日」đã học trong bài.",
    "options": ["みず・すい", "にち・ひ", "しょく・た", "しん・あたら"],
    "answer": 1,
    "explanation": "Bài học giới thiệu hai cách đọc にち và ひ của 日.",
    "level": "N5",
    "skill": "Kanji",
    "topic": "Thiên nhiên"
  },
  {
    "id": "k1-sunday",
    "lessonId": "k1",
    "prompt": "「日曜日に休みます。」có nghĩa là gì?",
    "options": [
      "Tôi học tiếng Nhật.",
      "Tôi ăn sáng.",
      "Tôi nghỉ vào Chủ nhật.",
      "Tôi uống nước."
    ],
    "answer": 2,
    "explanation": "日曜日（にちようび）là Chủ nhật; 休みます nghĩa là nghỉ.",
    "level": "N5",
    "skill": "Kanji",
    "topic": "Thiên nhiên"
  },
  {
    "id": "k1-example",
    "lessonId": "k1",
    "prompt": "Chọn câu có nghĩa “Tôi học tiếng Nhật.” trong ví dụ của bài.",
    "options": [
      "日曜日に休みます。",
      "朝ご飯を食べます。",
      "水を一杯ください。",
      "日本語を勉強します。"
    ],
    "answer": 3,
    "explanation": "日本語（にほんご）là tiếng Nhật; 勉強します là học.",
    "level": "N5",
    "skill": "Kanji",
    "topic": "Thiên nhiên"
  }
]
```

### 6.3. ID, thứ tự và tham chiếu đáp án

| Thứ tự | ID câu | `answer` | Đáp án đúng |
| --- | --- | --- | --- |
| 1 | `k1-meaning` | `0` | Ngày, mặt trời |
| 2 | `k1-reading` | `1` | にち・ひ |
| 3 | `k1-sunday` | `2` | Tôi nghỉ vào Chủ nhật. |
| 4 | `k1-example` | `3` | 日本語を勉強します。 |

- Thứ tự mảng câu hỏi và mảng `options` là thứ tự hiển thị cố định.
- Đáp án đúng được tham chiếu bằng `options[answer]`.
- ID câu giữ nguyên khi seed lại và được dùng trong snapshot kết quả.
- `answer` và `explanation` được trả về để frontend tiếp tục chấm và hiển thị phần xem lại.
- Lựa chọn người học vẫn là chỉ số hoặc `null`; hai API không nhận hay lưu bài làm.

### 6.4. Không tìm thấy bài học

Khi bài không tồn tại trong DB, cả `GET /api/lessons/unknown` và `GET /api/lessons/unknown/questions` trả cùng cấu trúc lỗi.

Status: **404 Not Found**. Content-Type: `application/json; charset=utf-8`.

```json
{
  "error": {
    "code": "LESSON_NOT_FOUND",
    "message": "Không tìm thấy bài học.",
    "lessonId": "unknown"
  }
}
```

`error.lessonId` là ID được yêu cầu. Trong mốc chỉ seed `k1`, các ID bài khác chưa có trong DB cũng trả 404.

## 7. Phạm vi triển khai đã duyệt

1. Ghi nhận stack và contract được duyệt.
2. Triển khai migration và seed đúng bài `k1`, hai ví dụ và bốn câu từ working tree đã đối chiếu.
3. Triển khai truy vấn DB và hai GET, gồm lỗi 404 khi không tìm thấy bài.
4. Kiểm thử trên DB tạm:
   - Phản hồi bài học thành công và khớp toàn bộ dữ liệu mẫu.
   - Phản hồi câu hỏi có đúng bốn câu theo thứ tự đã thống nhất.
   - ID, thứ tự lựa chọn, chỉ số đáp án và giải thích khớp nguồn chuẩn.
   - Seed chạy lại không tạo bản ghi trùng.
   - Cả hai endpoint trả đúng status và body 404 cho bài không tồn tại.
5. Bàn giao danh sách tệp thay đổi, schema thực tế, payload, lệnh kiểm thử và kết quả chạy; ghi rõ phần chưa xác minh.

## 8. Trạng thái kiểm chứng

Đã đọc repo, kiểm tra git status, dependency hiện có, dữ liệu `k1`, cách hai màn lấy dữ liệu và logic chấm điểm phía trình duyệt.

Đã triển khai migration có version, seed trong transaction và hai API truy vấn SQLite. Chạy `npm test` trong `backend/learning-service`: **9/9 test qua**, gồm HTTP trên DB tạm, payload khớp JSON mẫu, đủ bốn câu theo thứ tự, 404 ở cả hai route, seed chạy lại không trùng, ràng buộc dữ liệu, rollback khi seed lỗi và CLI migrate → seed → serve → đóng server. Test cũng xác minh HTTP phản ánh nội dung thực tế trong DB. DB local đã được migrate và seed hai lần: một bài, bốn câu; `PRAGMA integrity_check` trả `ok`, không có vi phạm khóa ngoại.

Tại thời điểm bàn giao backend, frontend vẫn đọc dữ liệu mẫu và luồng UI qua API chưa được kiểm thử. Bước tích hợp tiếp theo đã nối hai màn k1, xác minh HTTP thật trên SQLite tạm, chạy build, tám test API client và 20 tình huống browser trên bản build qua Vite preview, gồm luồng API → học → bốn câu luyện → kết quả → lịch sử local/làm lại. Các ca tải chậm, thử lại riêng từng endpoint, 404 chuẩn, lỗi mạng/HTTP, dữ liệu sai và phản hồi đến muộn đều được kiểm thử. Chưa xác minh môi trường production/reverse proxy hoặc thiết bị điện thoại thật.
