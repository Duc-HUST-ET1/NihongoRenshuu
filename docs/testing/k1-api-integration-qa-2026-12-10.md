# Kết quả QA tích hợp k1 — 10/12/2026

**Kết quả: 4/4 mục ĐẠT.** Tổng hợp lần QA đã thực hiện, không chạy lại test.

Môi trường: working tree local, Node.js 24, Vite, Learning Service SQLite; hồ sơ Brave sạch và DB test sao chép từ dữ liệu có sẵn. Không chạy migration hoặc seed.

| Mục kiểm tra | Kết quả | Ghi nhận |
| --- | --- | --- |
| Hai màn đọc API | ĐẠT | `/learn/k1` gọi `GET /api/lessons/k1`; `/quiz?lessonId=k1` gọi thêm `GET /api/lessons/k1/questions`. Đều trả `200`; bài 日, hai ví dụ và nội dung/lựa chọn của bốn câu hiển thị khớp response. |
| Dữ liệu từ DB | ĐẠT | Truy vấn DB test chỉ đọc khớp toàn bộ response và seed hiện có; mã handler gọi repository thực hiện SELECT. DB nguồn không đổi. |
| Offline và Thử lại | ĐẠT | Ngắt mạng trước khi tải dữ liệu ở từng màn: có thông báo lỗi. Bật lại mạng và bấm “Thử lại”: Network có request mới trả `200`, dữ liệu hiển thị đúng. |
| Điểm, xem lại và lịch sử | ĐẠT | Chọn A, B, A, bỏ trống câu 4 rồi nộp: **2/4 — 50%**. Xem lại phân biệt một câu sai và một câu bỏ qua. Tiến độ giữ cùng kết quả sau reload trong cùng hồ sơ. Không thấy request gửi kết quả/lịch sử trong luồng đã thử; reload chỉ tải trang và tài nguyên. |

Chưa kiểm tra tải toàn trang từ đầu khi offline hoặc đóng rồi mở lại hẳn trình duyệt. Auth, chấm/lưu lượt làm trên server, thi thử và cấp độ khác nằm ngoài phạm vi.

Phiên QA không sửa mã, tests, config, lockfile hay DB nguồn. Bước tổng hợp chỉ giữ tệp Markdown này trong repo; bằng chứng gốc vẫn ở `/tmp/k1-readonly-qa-20261210-d4c9/`.
