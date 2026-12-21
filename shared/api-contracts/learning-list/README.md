# Danh sách bài học N5

`GET /api/lessons?level=N5` trả `200 OK` với `Content-Type: application/json; charset=utf-8`. Body là mảng trực tiếp, sắp xếp theo `id` tăng dần. Mỗi phần tử gồm các trường sau.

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

`questionCount` là số nguyên không âm, đếm các câu gắn với bài trong SQLite tại thời điểm truy vấn. Danh sách bao gồm bài có 0 câu. Seed nạp bốn câu cho mỗi bài `g1`, `k1`, `k2`, `v1` và ba câu cho [`r1`](../learning-r1/README.md). Nếu DB chưa có bài N5, body là `[]`.

Tham số `level=N5` xuất hiện đúng một lần. Giá trị thiếu hoặc không hợp lệ trả `400 INVALID_REQUEST`. Phương thức ngoài GET trả `405 METHOD_NOT_ALLOWED` và `Allow: GET`. Hai route chi tiết vẫn dùng contract của từng bài.
