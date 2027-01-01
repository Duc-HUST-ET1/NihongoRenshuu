# API Gateway

Gateway là điểm vào HTTP chung cho Learning, Listening, Auth và Progress. Nó chuyển tiếp phương thức, path và query gốc tới dịch vụ tương ứng, rồi trả mã HTTP và nội dung phản hồi từ dịch vụ. Header `Cookie` và `Set-Cookie` đi qua Gateway để Auth quản lý phiên và Progress xác nhận phiên qua Auth API. Mỗi dịch vụ quản lý dữ liệu và SQLite của mình. Vite phục vụ audio của `l1` tại `/audio/n5/l1-cafe.wav`.

| Tiền tố | Dịch vụ |
| --- | --- |
| `/api/lessons` | Learning |
| `/api/practice` | Learning |
| `/api/listening` | Listening |
| `/api/auth` | Auth |
| `/api/progress` | Progress |

## Chạy local

Dùng Node.js 24.x. Khởi động Learning, Listening, Auth và Progress, rồi chạy từ thư mục gốc repo trong terminal riêng. [Hướng dẫn chạy local](../../README.md#run-locally)

```sh
cd backend/api-gateway
npm start
```

Gateway mặc định lắng nghe tại `http://127.0.0.1:3000`. Các biến sau có thể được đặt trong môi trường của tiến trình.

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Địa chỉ lắng nghe |
| `PORT` | `3000` | Cổng lắng nghe |
| `LEARNING_API_TARGET` | `http://127.0.0.1:3001` | Origin HTTP(S) của Learning |
| `LISTENING_API_TARGET` | `http://127.0.0.1:3002` | Origin HTTP(S) của Listening |
| `AUTH_API_TARGET` | `http://127.0.0.1:3003` | Origin HTTP(S) của Auth |
| `PROGRESS_API_TARGET` | `http://127.0.0.1:3004` | Origin HTTP(S) của Progress |
| `UPSTREAM_TIMEOUT_MS` | `5000` | Hạn chót chuyển tiếp một yêu cầu, tính bằng mili giây |

`GET /health` trả `200 {"status":"ok"}` cho riêng Gateway, không phụ thuộc các dịch vụ phía sau.

Địa chỉ dịch vụ là origin gồm giao thức, máy chủ và cổng. Nếu đổi cổng Gateway, đặt `GATEWAY_API_TARGET` ở Vite dev hoặc preview cho khớp.

## Kiểm tra nhanh

```sh
curl -i 'http://127.0.0.1:3000/api/lessons?level=N5'
curl -i http://127.0.0.1:3000/api/lessons/r1
curl -i http://127.0.0.1:3000/api/practice/n5-mixed
curl -i 'http://127.0.0.1:3000/api/listening/lessons?level=N5'
curl -i http://127.0.0.1:3000/api/listening/lessons/l1/questions
curl -i http://127.0.0.1:3000/api/auth/session
curl -i 'http://127.0.0.1:3000/api/progress/attempts?lessonId=k1'
curl -i http://127.0.0.1:3000/api/lessons/missing
```

Yêu cầu Progress của khách trả `401 AUTH_REQUIRED`, và lệnh cuối trả `404 LESSON_NOT_FOUND` từ Learning. Khi dừng một dịch vụ, yêu cầu tới dịch vụ đó nhận `502 UPSTREAM_UNAVAILABLE` nếu mất kết nối hoặc `504 UPSTREAM_TIMEOUT` nếu quá hạn. Gateway trả các lỗi này dưới dạng JSON `{"error":{"code":"...","message":"..."}}`, để frontend hiển thị thông báo và nút **Thử lại**. Nếu kết nối đứt sau khi Gateway đã gửi header, Gateway đóng phản hồi đang dang dở.

Trong Docker, tên của container đã dừng bị xóa khỏi DNS và lần tra tên có thể treo nhiều giây. Node chỉ chạy được ít lần tra tên cùng lúc, nên các yêu cầu tới cùng một service dùng chung một lần tra. Image đặt `UV_THREADPOOL_SIZE=8` để mỗi service có một chỗ riêng. Nhờ vậy một service dừng không làm nghẽn các service còn lại.

## Test

Chạy `npm test` trong `backend/api-gateway`. Bộ test tạo các máy chủ HTTP loopback tạm để kiểm tra định tuyến, path và query, phản hồi nguyên vẹn, hai chiều cookie Auth, lỗi kết nối, thời gian chờ và phục hồi của từng đích.
