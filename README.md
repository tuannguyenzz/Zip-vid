# Zip-vid

Làm phim hoạt hình 3D có lồng tiếng Việt từ kịch bản `.txt` hoặc `.md`. Viết hoàn toàn bằng JavaScript.

## Cài đặt

Cần Node 20+, Chrome và FFmpeg (Windows: `winget install Gyan.FFmpeg`).

```bash
npm ci
npm test
```

Chạy trên server Linux: xem [SERVER.md](SERVER.md).

## Làm một phim

1. Đặt kịch bản vào `input/<film>/script.txt` (hoặc `.md`), tên thư mục viết kiểu `my-film`.
2. Mở Claude Code ở thư mục này, nói "làm phim my-film". Claude viết `film.json`, chọn hoặc tạo nhân vật, và dừng cho bạn duyệt ba lần.
3. Lấy phim ở `output/<film>/`: file `.mp4` và phụ đề `.srt`.

Tự chạy từng bước với phim mẫu:

```bash
node tools/render.js sample video --size 960x540
node tools/mix.js sample
```

Lời thoại được gửi tới một máy chủ đọc chữ bên thứ ba, trừ khi bạn đặt bản thu của mình vào `input/<film>/recordings/`.

## Thư mục

| Thư mục | Nội dung |
| --- | --- |
| `input/` | Kịch bản và dàn dựng của từng phim |
| `output/` | Mọi thứ máy sinh ra; không commit, dựng lại được (giọng phải tải lại) |
| `characters/` | Kho nhân vật; tìm bằng `node tools/list-characters.js <từ khóa>` |
| `engine/`, `tools/` | Bộ dựng và các lệnh |
| `assets/` | Nền, đạo cụ, nhạc, tiếng động; giấy phép ở [assets/SOURCES.md](assets/SOURCES.md) |

Danh sách lệnh và quy ước đầy đủ: [CLAUDE.md](CLAUDE.md).
