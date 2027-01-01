# Bài học N5: quy ước chung và cách thêm bài

Mỗi tệp `<id>.json` trong `backend/learning-service/seeds/` hoặc `backend/listening-service/seeds/` là một bài học. Web, Learning, Listening và Progress không giữ danh sách bài trong code, nên thêm bài chỉ cần thêm một tệp seed.

## ID bài học

ID gồm một chữ cái chỉ kỹ năng và một số nguyên dương không có số 0 ở đầu.

| Chữ đầu | Kỹ năng | Service |
| --- | --- | --- |
| `k` | Kanji | Learning |
| `v` | Từ vựng | Learning |
| `g` | Ngữ pháp | Learning |
| `r` | Đọc hiểu | Learning |
| `l` | Nghe hiểu | Listening |

`k3`, `v2`, `g2` và `l2` đang là ID của bài mẫu N4 trong `frontend/web/src/data.ts`. Không dùng các ID này cho bài N5. Test frontend báo lỗi nếu một seed trùng ID mẫu.

Web dùng chữ đầu của ID để chọn service. Progress dùng ID để kiểm tra kỹ năng của lượt làm. Vì vậy không đổi ID của bài đã phát hành.

## Thêm một bài

1. Sao chép một seed cùng kỹ năng, đặt tên tệp trùng với `lesson.id`.
2. Điền nội dung theo quy tắc bên dưới.
3. Trong thư mục của service, chạy `npm test` rồi `npm run db:seed`. Không cần khởi động lại service.

Quy tắc mà seed kiểm tra trước khi ghi DB:

- Bài có `level` là `N5`, `skill` khớp chữ đầu của ID và các trường chữ không rỗng.
- Bài có ít nhất một ví dụ `{ "jp", "reading", "vi" }`. Bài Đọc hiểu được để `examples` rỗng nhưng phải có `passage`. Bài Nghe hiểu phải có `listening` gồm `audioPath` và `transcript`.
- `words` là tùy chọn: danh sách từ của bài, mỗi từ có `{ "jp", "reading", "vi" }` không rỗng. Web hiện danh sách này trong bài học và ở mặt sau flashcard.
- Có ít nhất ba câu. ID câu bắt đầu bằng `<id bài>-` và `position` tăng từ 1.
- Mỗi câu có đúng bốn lựa chọn khác nhau. `answer` là vị trí đáp án đúng, tính từ 0.
- `lessonId`, `level`, `skill` và `topic` của câu trùng với bài.

Bài dạy nhiều chữ cùng lúc ghi các chữ trong `japanese` cách nhau bằng dấu cách, và `reading` theo cùng thứ tự. Web đặt từng cách đọc lên đúng chữ của nó.

Chạy lại seed sẽ thay toàn bộ câu của bài bằng các câu trong tệp. Xóa một tệp seed không xóa bài khỏi DB đã có. Kết quả đã lưu giữ bản chụp riêng nên không đổi theo nội dung mới.

[Danh sách bài](../learning-list/README.md) và các contract `learning-*`, `listening-l1` mô tả hình dạng phản hồi. Sáu contract theo từng bài là dữ liệu mẫu cho test, bài mới không cần thêm contract.
