# Luyện tổng hợp N5

`GET /api/practice/n5-mixed` trả `200 OK` với một mảng 12 câu hỏi và `Content-Type: application/json; charset=utf-8`. Mỗi lần gọi là một bộ câu mới, lấy ngẫu nhiên từ mọi bài N5 đã seed.

- Thứ tự kỹ năng cố định: bốn câu Kanji, bốn câu Từ vựng, bốn câu Ngữ pháp.
- Các câu cùng kỹ năng đến từ các bài khác nhau. Một bài chỉ lặp lại khi kỹ năng đó có ít hơn bốn bài.
- Mỗi câu dùng cùng cấu trúc với API câu hỏi theo bài: `id`, `lessonId`, `prompt`, `options`, `answer`, `explanation`, `level`, `skill` và `topic`. `answer` là chỉ số bắt đầu từ 0.

Web và Progress không cố định số câu. Cả hai nhận mọi bộ câu N5 có đủ ba kỹ năng, không trùng ID, và `skill` khớp chữ đầu của `lessonId`. Progress nhận tối đa 50 câu. Nhờ vậy, kết quả sáu câu đã lưu từ các bản trước vẫn mở và làm lại được. [questions.json](./questions.json) là một bộ sáu câu như vậy, dùng cho test.

Trình duyệt chấm theo đáp án trong bộ câu đã nhận lúc bắt đầu lượt luyện. **Làm lại** dùng bộ câu đã lưu, không lấy bộ mới.

Nếu một kỹ năng có ít hơn bốn câu, API trả `503 Service Unavailable` với `error.code: PRACTICE_UNAVAILABLE` và thông báo tiếng Việt trong `error.message`. Xem [mẫu lỗi thiếu câu](./unavailable.json).

Phương thức ngoài GET trả `405 METHOD_NOT_ALLOWED` cùng header `Allow: GET`.
