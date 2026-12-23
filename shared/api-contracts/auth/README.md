# Auth API

Gateway chuyển các đường dẫn sau đến Auth Service. Các phản hồi dùng JSON và `Cache-Control: no-store`.

| Phương thức | Đường dẫn | Yêu cầu | Thành công |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | `{"name":"…","email":"…","password":"…"}` | `201`, người dùng và cookie phiên |
| POST | `/api/auth/login` | `{"email":"…","password":"…"}` | `200`, người dùng và cookie phiên mới |
| GET | `/api/auth/session` | Cookie phiên nếu có | `200`, người dùng hoặc `{"user":null}` |
| POST | `/api/auth/logout` | JSON `{}` và cookie phiên nếu có | `200`, `{"user":null}` và chỉ thị xóa cookie |

Dữ liệu người dùng có dạng `{"user":{"id":"…","name":"…","email":"…"}}`. Các request POST dùng `Content-Type: application/json`. Email được bỏ khoảng trắng ngoài và chuẩn hóa chữ thường. Mật khẩu đăng ký dài 8–128 ký tự. Cookie có tên `nihongo_session` và phạm vi `/api`. Auth xác thực thời hạn phiên phía máy chủ. Progress chuyển cookie đến API phiên để nhận ID người dùng sở hữu lịch sử.

Lỗi có dạng `{"error":{"code":"…","message":"…"}}`.

| HTTP | Mã | Điều kiện |
| --- | --- | --- |
| 400 | `INVALID_INPUT` | Dữ liệu JSON hoặc trường đầu vào sai. |
| 401 | `INVALID_CREDENTIALS` | Email hoặc mật khẩu không khớp. |
| 404 | `NOT_FOUND` | Đường dẫn không thuộc hợp đồng Auth. |
| 405 | `METHOD_NOT_ALLOWED` | Phương thức sai. |
| 409 | `EMAIL_TAKEN` | Email đăng ký đã có tài khoản. |
| 413 | `BODY_TOO_LARGE` | Nội dung request vượt quá 8 KiB. |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Request POST thiếu kiểu nội dung JSON. |
