# Làm phim hoạt hình từ kịch bản

Kịch bản → hỏi đáp → tạo hình nhân vật 3D tô kiểu hoạt hình → phim MP4 có lồng tiếng Việt. Trả lời người dùng bằng tiếng Việt.

Chỉ có hai phong cách, là hai bộ tham số của cùng một bộ dựng: `toon` (2.5D nâng cấp) và `scifi` (Sci-Fi Sitcom).

## Thư mục

```
engine/                nhân vật, mặt, dáng, chất liệu, máy quay, phụ đề (chạy trong Chrome, three.js)
  nhanvat/             dựng người 3D từ mô tả JSON (Python); thu_vien/ là nhân vật mẫu
tools/                 mỗi bước một lệnh
assets/                fonts, nen, vat, nhac, sfx; giấy phép ở NGUON.md
phim/<tên>/            phim.json, nhan_vat/, giong/, ra/ (thành phẩm)
phim/mau/              phim mẫu, dùng làm khuôn khi viết phim mới
phim/cay-tre-tram-dot/ thành phẩm phim cũ, không dựng lại được từ repo này
vendor/moodreel/       ghim một commit, chỉ đọc; tải lại bằng node tools/lay_vendor.mjs
```

## Lệnh

Python là `.venv/Scripts/python`, chạy từ thư mục gốc.

| Bước | Lệnh |
| --- | --- |
| Đọc kịch bản | `python tools/doc.py "kịch bản.docx" ra.md` (truyện dài: `--chuong <thư mục>`) |
| Đổi dàn cảnh của skill kịch bản sang phim.json | `node tools/chuyen.mjs script.json --staging ... --storyboard ... --ra phim/<tên>/phim.json` |
| Dựng mô hình | `node tools/dung.mjs phim/<tên> mo_hinh --pc toon,scifi` |
| Bảng duyệt nhân vật | `node tools/bang_nv.mjs <mota.json> phim/<tên>/ra/mo_hinh phim/<tên>/ra/bang` rồi `node tools/bang_duyet.mjs phim/<tên>/ra/bang phim/<tên>/ra/duyet.jpg <nhân vật...>` |
| Quét mọi động tác xem tay có lún vào thân, đầu | `node tools/kiem_dang.mjs phim/<tên>/ra/mo_hinh phim/<tên>/nhan_vat/*.json` |
| Giọng | `python tools/giong.py phim/<tên>` |
| Ảnh xem nhanh | `node tools/dung.mjs phim/<tên> anh deu:16` |
| Hình nháp | `node tools/dung.mjs phim/<tên> video --khung 960x540` (thêm `--canh id` cho một cảnh) |
| Hình bản cuối | `node tools/dung.mjs phim/<tên> video` |
| Ghép tiếng, phụ đề .srt | `python tools/tron.py phim/<tên> --hinh <hình.mp4> --ra <phim.mp4>` |
| Kiểm tra | `node tools/kiem.mjs phim/<tên> --mp4 <phim.mp4>` |

Mô hình và giọng không đổi thì tự bỏ qua. Xem trực tiếp bằng trình duyệt: `engine/phim.html?phim=/phim/<tên>/phim.json&xem`.

## Skill và công cụ kèm theo

- `.claude/skills/lam-phim` là quy trình chính. Năm skill kịch bản còn lại lấy từ ngoài, ghim phiên bản, không sửa (`.claude/skills/NGUON.md`).
- MCP `headroom` (`.mcp.json`, chạy từ `.venv-headroom/`): nén log hoặc JSON dài bằng `headroom_compress`, lấy lại nguyên văn bằng `headroom_retrieve`. Đã tắt gửi số liệu. Không dùng `headroom wrap`, `proxy`, `learn`.
- Dựng lại môi trường: `python -m venv .venv`, cài các gói trong `pyproject.toml`; `npm install`; `node tools/lay_vendor.mjs`.

## Quy ước

- **Dừng cho người dùng duyệt ba lần:** tạo hình nhân vật, cảnh mẫu có tiếng, bản nháp toàn phim. Không dừng ở khâu lời thoại.
- Giọng đọc là đồng hồ: viết mốc theo câu thoại (`"c1_02+0.4"`, `"c1_02.het"`, `"het-1"`), tránh số giây cố định. Cách viết đầy đủ ở đầu `engine/thoi_gian.js`.
- Lời thoại được gửi tới máy chủ TTS bên thứ ba. Hỏi người dùng về nội dung mật rồi mới đặt `"gui_loi_thoai_ra_ngoai": true`. Bản thu thật đặt ở `giong/thu_am/<id>.wav` sẽ được dùng thay giọng máy.
- Chỉ có hai giọng Việt gốc (nam, nữ); các vai khác nhau nhờ chỉnh cao độ, tốc độ (bảng `GIONG` trong `tools/giong.py`).
- Nhạc Kevin MacLeod phải ghi nguồn trên phim (`"kieu": "nguon"` trong `chu`).
- Sau mỗi lần sửa hình, mở ảnh ra xem; lệnh chạy xong chưa chứng minh hình đúng.
- Máy 8 GB RAM, không card rời: mỗi lúc chỉ chạy một lệnh dựng.

## Bẫy đã gặp

- Động tác chạm mặt, chạm tóc phải đặt `dau: 1` (điểm tính theo đầu, tay đi theo khi đầu cúi). Sửa hay thêm động tác xong thì chạy `kiem_dang.mjs` và xem cận cảnh: `engine/bang.html?...&loai=can&lam=<động tác>`. Từng bị lỗi ngón tay chọc vào đầu làm mắt hiện trên mu bàn tay.
- Tay áo là khối riêng, không nhập vào thân áo; nhập vào thì giơ tay sẽ kéo thành gai.
- Mốc thân người tính theo khoảng hông–vai (`T`, `yt()` trong `nguoi.py`), không theo chiều cao tuyệt đối, vì đầu to nhỏ khác nhau.
- Mọi thứ trong `render(t)` phải là hàm của `t`. `kiem.mjs` tua xuôi, tua ngược và so ảnh để bắt lỗi này.
- Dùng FFmpeg cài bằng winget; các công cụ tự tìm, hoặc đặt biến `FFMPEG`.
