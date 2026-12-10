# Dữ liệu gốc và fixture `k1`

> Ghi chép lịch sử của bước fixture trước khi có backend. Hiện Learning Service và hai màn k1 đã được nối API; xem [contract hiện hành](../../shared/api-contracts/learning-k1/README.md) và [hướng dẫn tích hợp/kiểm thử frontend](../../frontend/web/README.md#learning-api-for-k1). Các giới hạn bên dưới mô tả thời điểm khảo sát fixture, không phải trạng thái hiện tại.

Kiểm tra working tree local ngày 2026-12-10, HEAD `1e0e96fa144018dff6d6b37b77e0ba06b58cd6a9`. Theo phạm vi công việc, tạm coi checklist giao diện `k1` đã đạt; lần này kiểm tra dữ liệu và fixture, không chạy lại checklist trình duyệt.

Nguồn chuẩn đang phục vụ hai màn là [frontend/web/src/data.ts](../../frontend/web/src/data.ts): một bài `k1`, hai ví dụ và đúng bốn câu có `lessonId === 'k1'`. [LessonPage và QuizSession](../../frontend/web/src/App.tsx) lần lượt đọc `lessons` và `questionsForLesson()` từ file này, giữ thứ tự mảng khi tạo lượt luyện.

[Fixture](../../frontend/web/tests/fixtures/k1.ts) chụp nguyên văn dữ liệu theo các kiểu `Lesson` và `Question` hiện có của frontend. Fixture giữ đầy đủ ID, nội dung Nhật/Việt, ví dụ, thứ tự câu, thứ tự lựa chọn, đáp án và giải thích. Đây là dữ liệu đối chiếu để chuẩn bị cho seed; chưa phải seed DB hoặc hợp đồng phản hồi API.

File HTML độc lập [Luyện Kanji N5.html](../../Luyện%20Kanji%20N5.html) cũng có chữ 日 trong bảng Kanji, dùng trường âm On/Kun riêng (`ニチ・ジツ`, `ひ・か`). Hai route React hiện tại không lấy dữ liệu từ bảng đó; không ghép cách đọc này vào bản `k1` của `data.ts`. Không thấy bản khác cùng các ID `k1-meaning`, `k1-reading`, `k1-sunday`, `k1-example` trong mã nguồn ứng dụng.

`Question.options` hiện là `string[]`; `answer` và lựa chọn người học là chỉ số bắt đầu từ 0, bỏ qua là `null`. Chưa có ID cho từng lựa chọn. Không tạo ID mới hoặc đổi thứ tự lựa chọn.

| Thứ tự | ID câu | `answer` gốc | Lựa chọn đúng | Fixture người học | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| 1 | `k1-meaning` | `0` | Ngày, mặt trời | `0` | Đúng |
| 2 | `k1-reading` | `1` | にち・ひ | `1` | Đúng |
| 3 | `k1-sunday` | `2` | Tôi nghỉ vào Chủ nhật. | `0` | Sai |
| 4 | `k1-example` | `3` | 日本語を勉強します。 | `null` | Bỏ qua |

[Kiểm thử fixture](../../frontend/web/tests/k1-fixture.test.mjs) đối chiếu toàn bộ bài và mảng câu bằng deep equality, không sort hoặc chuẩn hóa chuỗi. Bộ lựa chọn cố định `[0, 1, 0, null]` được chấm bằng `createQuizAttempt()` / `gradeQuiz()` hiện có: **2/4 câu đúng, 50%**, trạng thái lần lượt `correct`, `correct`, `incorrect`, `skipped`. Mẫu số bao gồm câu bỏ qua. Sau JSON round trip, snapshot giữ nguyên bốn câu, lựa chọn `null`, điểm và dữ liệu xem lại qua `quizReview()` ngay cả khi không truyền ngân hàng câu hỏi.

Các bước đã chạy từ `frontend/web`, với Node.js `v24.22.2` và dependency local có sẵn:

```sh
node --experimental-strip-types --test tests/k1-fixture.test.mjs tests/quiz.test.mjs tests/quiz-storage.test.mjs tests/lesson-navigation.test.mjs
```

Kết quả: cả bốn file kiểm thử qua, không có file thất bại. Sau khi hoàn thiện kiểm tra JSON round trip, chạy riêng fixture:

```sh
node --experimental-strip-types tests/k1-fixture.test.mjs
```

Kết quả cuối: **3 kiểm thử qua, 0 thất bại** (đối chiếu nguồn; chấm `2/4`; bảo toàn kết quả và nội dung qua JSON).

```sh
./node_modules/.bin/tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution Bundler --lib ES2022,DOM tests/fixtures/k1.ts
```

Kết quả: exit code `0`; fixture phù hợp các kiểu frontend hiện có.

Đã đọc các khối JSON trong [tài liệu đề xuất đang có](../api/k1-backend-proposal.md), parse thành dữ liệu và dùng `assert.deepEqual` đối chiếu hai ví dụ phản hồi bài/câu hỏi với `lessons.find(...k1)` và `questionsForLesson('k1')`: khớp toàn bộ. Việc này chỉ xác nhận ví dụ trong tài liệu, chưa xác nhận phản hồi HTTP thực tế. Tài liệu đề xuất được giữ nguyên.

Các điểm vướng trong checkout:

- `backend/learning-service` và API Gateway chỉ có README/khung thư mục; chưa có mã chạy, dependency backend, DB, migration hoặc cơ chế seed. Chưa thể nạp DB hay kiểm tra seed chạy lại.
- `shared/api-contracts` và `shared/schemas` đang rỗng. `docs/api/k1-backend-proposal.md` ghi rõ “Đề xuất, chờ Đức duyệt stack và contract”; không coi stack, schema hoặc JSON trong tài liệu này là quyết định đã chốt.
- Chưa có handler cho `GET /api/lessons/k1`, `GET /api/lessons/k1/questions`, hoặc đường gọi API từ hai màn hiện có. Chưa thể kiểm chứng status/body HTTP, dữ liệu đọc từ DB, hoặc hai màn hiển thị dữ liệu API. Không dùng HTML do Vite trả về làm bằng chứng API.
- Kiểm thử ở Node xác nhận dữ liệu, logic chấm và JSON của kết quả. Chưa xác minh lưu/reload `localStorage` bằng trình duyệt trong lần này. Đọc mã cho thấy `/quiz` vẫn chấm ở client và thêm kết quả vào `quizResults` của preferences lưu bằng `localStorage`.

Chưa thay đổi UI, dữ liệu nguồn hay logic chấm/lưu lịch sử. Chưa chọn stack backend, tạo schema API, triển khai seed hoặc endpoint. Auth, chấm/lưu lượt làm bài trên server, đề thi thử và các cấp độ khác nằm ngoài thay đổi này. Mọi thay đổi giữ ở local; không checkout, commit, push hoặc mở PR.
