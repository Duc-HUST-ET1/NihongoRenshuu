# Luyện tổng hợp N5

`GET /api/practice/n5-mixed` trả `200 OK` với mảng sáu câu hỏi trực tiếp và `Content-Type: application/json; charset=utf-8`. Mỗi câu dùng cùng cấu trúc với API câu hỏi theo bài, gồm `id`, `lessonId`, `prompt`, `options`, `answer`, `explanation`, `level`, `skill` và `topic`. `answer` là chỉ số bắt đầu từ 0. Xem [questions.json](./questions.json).

| Thứ tự | ID câu | Bài | Kỹ năng | Đáp án từ seed |
| --- | --- | --- | --- | --- |
| 1 | `k1-meaning` | `k1` | Kanji | A (`0`) · Ngày, mặt trời |
| 2 | `k2-reading` | `k2` | Kanji | B (`1`) · たべる |
| 3 | `v1-request` | `v1` | Từ vựng | C (`2`) · Cho tôi một cốc nước. |
| 4 | `v1-complete` | `v1` | Từ vựng | D (`3`) · 水 |
| 5 | `g1-form` | `g1` | Ngữ pháp | B (`1`) · Thể て + ください |
| 6 | `g1-write` | `g1` | Ngữ pháp | C (`2`) · 書いて |

API đọc nội dung và metadata hiện tại từ SQLite theo các ID đã chốt. Cả sáu câu phải thuộc N5 và đúng bài, đúng kỹ năng trong bảng. Đáp án trong bảng dùng để đối chiếu seed. Trình duyệt chấm theo đáp án trong phản hồi đã chụp lúc bắt đầu lượt luyện.

Nếu thiếu câu hoặc metadata sai, API trả `503 Service Unavailable`, dùng `error.code: PRACTICE_UNAVAILABLE` và thông báo tiếng Việt trong `error.message`. Phản hồi lỗi chỉ chứa thông tin lỗi. Xem [mẫu lỗi thiếu câu](./unavailable.json).

Phương thức ngoài GET trả `405 METHOD_NOT_ALLOWED` cùng header `Allow: GET`.
