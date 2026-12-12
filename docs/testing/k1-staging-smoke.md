# Smoke test bài N5 日 (`k1`) trên môi trường thử nghiệm

## Chạy kiểm tra API

Dùng Node.js 24 và chạy từ thư mục gốc repo. Thay tên miền ví dụ bằng URL web của môi trường thử nghiệm, nơi người dùng mở ứng dụng trên trình duyệt.

```sh
node scripts/smoke-k1.mjs 'https://staging.example.com'
```

Script gọi hai đường dẫn `/api` từ gốc của cùng origin, theo [cấu hình mặc định của web](../../frontend/web/README.md#learning-api-for-k1). Dùng URL cuối cùng của web nếu URL cũ chuyển hướng. Mỗi request có giới hạn 15 giây và được kiểm tra tại chính URL ghi trong log, kể cả khi server trả chuyển hướng.

1. `GET /api/lessons/k1` phải trả `200` với JSON có `id: "k1"`, `japanese: "日"` và `level: "N5"`.
2. `GET /api/lessons/k1/questions` phải trả `200` với mảng JSON gồm đúng bốn đối tượng câu hỏi. Xem [contract và payload mẫu](../../shared/api-contracts/learning-k1/README.md).
3. Đọc URL, mã HTTP và trạng thái `ĐẠT` hoặc `LỖI` của từng request. Script chạy cả hai bước kể cả khi một bước lỗi. Mã thoát `0` nghĩa là hai bước API đạt. Mã `1` nghĩa là đầu vào hoặc ít nhất một bước API lỗi. Hai dòng `CẦN THỬ TAY` vẫn cần xác nhận riêng.

## Xác nhận phiên bản đang phục vụ

**CẦN THỬ TAY.** Repo hiện cung cấp hai route đọc dữ liệu và workflow kiểm thử PR. Chưa thấy endpoint, header hoặc manifest công bố commit của bản đang phục vụ. Trường `version` trong `package.json` cũng chưa gắn với bản đang chạy. [Handler Learning API](../../backend/learning-service/src/server.mjs) · [Workflow hiện có](../../.github/workflows/quiz-test.yml)

Mở trang chi tiết hoặc log lần triển khai trong hệ thống quản lý môi trường thử nghiệm. Xác định bản đang nhận lưu lượng ở URL đã kiểm tra rồi đối chiếu commit SHA với SHA dự kiến. Nếu hệ thống hiển thị mã artifact hoặc image digest, tra bản ghi build để xác nhận mã đó được tạo từ commit dự kiến. Kiểm tra cả frontend và Learning Service nếu hai thành phần được triển khai riêng. Ghi lại bằng chứng đối chiếu hoặc giữ trạng thái `CẦN THỬ TAY` nếu chưa tìm được dữ liệu phiên bản.

## Kiểm tra trên trình duyệt

**CẦN THỬ TAY.** Mở cùng URL môi trường thử nghiệm trong hồ sơ trình duyệt sạch. [Kịch bản trình duyệt hiện có](../../frontend/web/tests/learning-k1.e2e.mjs) · [Kết quả QA local](k1-api-integration-qa-2026-12-10.md)

1. Trong Thư viện, lọc N5 Kanji, tìm **日** và mở `/learn/k1`. Kiểm tra bài 日, nội dung, hai ví dụ và bật/tắt furigana. Trong DevTools → Network, xác nhận request bài học trả `200` qua origin của web.
2. Bấm **Luyện bài này** và kiểm tra `/quiz?lessonId=k1` hiển thị bốn câu. Xác nhận request câu hỏi trả `200` qua cùng origin và nội dung hiển thị khớp phản hồi.
3. Chọn **A, B, A**, bỏ trống câu 4, rồi nộp và xác nhận. Màn kết quả phải hiển thị **2/4 (50%)**, phân biệt một câu sai và một câu bỏ qua. Mở **Tiến độ** và tải lại để kiểm tra kết quả còn trong lịch sử.

## Khi rollback

Xác nhận SHA hoặc artifact của bản đích đang nhận lưu lượng. Khi quay về bản có trước tích hợp API `k1`, dùng bộ tiêu chí nghiệm thu đã thống nhất cho chính bản đích. Hai API và luồng mới trong tài liệu này áp dụng cho bản có tích hợp. Repo chưa ghi bộ tiêu chí rollback cụ thể, nên cần lấy checklist của bản đích từ hồ sơ nghiệm thu hoặc triển khai trước khi kết luận rollback đạt.
