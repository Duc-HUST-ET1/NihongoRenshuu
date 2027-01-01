# Danh sách bài học N5

`GET /api/lessons?level=N5` trả `200 OK` với `Content-Type: application/json; charset=utf-8`. Body là mảng trực tiếp, sắp xếp theo chữ đầu của `id` rồi đến số, nên `k2` đứng trước `k10`. Mỗi phần tử gồm các trường sau.

```json
{
  "id": "k1",
  "title": "日 — Mặt trời, ngày",
  "level": "N5",
  "skill": "Kanji",
  "topic": "Thiên nhiên",
  "japanese": "日",
  "reading": "にち・ひ",
  "meaning": "ngày, mặt trời",
  "questionCount": 4
}
```

`questionCount` là số nguyên không âm, đếm các câu gắn với bài trong SQLite tại thời điểm truy vấn. Danh sách bao gồm bài có 0 câu. Seed Learning nạp mọi bài trong `backend/learning-service/seeds/`. [Cách thêm bài](../lessons/README.md). Nếu DB chưa có bài N5, body là `[]`. Thư viện lấy bài Nghe hiểu [`l1`](../listening-l1/README.md) từ `GET /api/listening/lessons?level=N5`.

Tham số `level=N5` xuất hiện đúng một lần. Giá trị thiếu hoặc không hợp lệ trả `400 INVALID_REQUEST`. Phương thức ngoài GET trả `405 METHOD_NOT_ALLOWED` và `Allow: GET`. Hai route chi tiết vẫn dùng contract của từng bài.
