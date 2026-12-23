# Auth Service

Auth quản lý tài khoản và phiên trong SQLite riêng. Đăng ký và đăng nhập cấp cookie phiên. Đăng xuất thu hồi các phiên được gửi trong request và xóa cookie.

## Chạy local

Dùng Node.js 24.x. Chạy từ thư mục gốc repo.

```bash
cd backend/auth-service
npm run db:migrate
npm start
```

Để kiểm tra trên DB tạm, dùng `export AUTH_DB_PATH="$(mktemp -d)/auth.sqlite"` trước khi migrate. Gateway mặc định chuyển `/api/auth` tới `http://127.0.0.1:3003`. Khởi động Gateway ở một terminal khác và đặt `AUTH_API_TARGET` tại Gateway nếu đổi cổng Auth. [Cấu hình Gateway](../api-gateway/README.md)

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Địa chỉ Auth lắng nghe. |
| `PORT` | `3003` | Cổng Auth lắng nghe. |
| `AUTH_DB_PATH` | `backend/auth-service/data/auth.sqlite` | Đường dẫn tệp SQLite. Đường dẫn tương đối được tính từ thư mục chạy lệnh. |
| `AUTH_SESSION_TTL_SECONDS` | `604800` | Tuổi thọ phiên tính từ lúc đăng ký hoặc đăng nhập, tính bằng giây. |
| `AUTH_COOKIE_SECURE` | `0` | Đặt `1` khi truy cập qua HTTPS, kể cả khi TLS được kết thúc ở proxy trước Auth. |

Auth lưu bản tóm lược token và thời điểm hết hạn trong DB. Mật khẩu được xử lý bằng scrypt với salt ngẫu nhiên riêng. Cookie `nihongo_session` dùng `HttpOnly`, `SameSite=Lax` và `Path=/api` để phiên đi cùng request Auth và Progress qua Gateway. Phiên hợp lệ lưu từ Sprint 12 được chuyển sang đường dẫn cookie hiện tại khi trình duyệt kiểm tra phiên, với thời hạn còn lại của phiên. [Hợp đồng API](../../shared/api-contracts/auth/README.md)

## Kiểm tra qua Gateway

Ví dụ sau dùng DB tạm mới. Dùng cùng cookie jar trong cả luồng.

```bash
auth_jar="$(mktemp)"
curl -i http://127.0.0.1:3000/api/auth/session
curl -i -c "$auth_jar" -H 'Content-Type: application/json' \
  -d '{"name":"Người học N5","email":"n5@example.test","password":"test-passphrase"}' \
  http://127.0.0.1:3000/api/auth/register
curl -i -b "$auth_jar" -c "$auth_jar" http://127.0.0.1:3000/api/auth/session
curl -i -b "$auth_jar" -c "$auth_jar" -H 'Content-Type: application/json' \
  -d '{}' http://127.0.0.1:3000/api/auth/logout
curl -i -b "$auth_jar" http://127.0.0.1:3000/api/auth/session
```

Lần kiểm tra đầu trả `{"user":null}`. Đăng ký trả `201` và phiên mới. Lần kiểm tra tiếp theo trả thông tin tài khoản. Sau khi đăng xuất, kiểm tra phiên trả `{"user":null}` lần nữa.

## Test

```bash
npm test
```

Các ca HTTP chạy với SQLite tạm và cổng loopback ngẫu nhiên. Chúng kiểm tra đăng ký, email trùng, đăng nhập, kiểm tra phiên, chuyển đường dẫn cookie, hết hạn và thu hồi phiên khi đăng xuất.
