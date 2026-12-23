---
name: lam-phim
description: Làm phim hoạt hình có lồng tiếng Việt từ kịch bản (docx, md, txt) hoặc từ một ý tưởng. Dùng khi người dùng đưa kịch bản và muốn dựng thành phim, muốn tạo nhân vật hoạt hình, hoặc muốn làm tiếp một phim trong thư mục phim/.
---

# Làm phim từ kịch bản

Lệnh và quy ước nằm trong `CLAUDE.md`. Mỗi phim là một thư mục `phim/<tên-không-dấu>/`. Đang làm dở thì xem file nào đã có và làm tiếp từ đó.

## 1. Đọc kịch bản

`python tools/doc.py "<file>" phim/<tên>/kichban.md`, rồi đọc hết. Ghi lại: nhân vật, bối cảnh, đạo cụ, chỗ còn trống, chỗ tự mâu thuẫn, thứ chưa có trong `assets/` hay `engine/`.

- **Kịch bản có sẵn:** sang bước 2.
- **Chỉ có ý tưởng:** dùng skill `short-drama-develop` để dựng ý chính và xung đột, viết kịch bản tiếng Việt ngắn, đưa người dùng xem cùng lượt hỏi ở bước 2.
- **Truyện dài:** `python tools/doc.py "<file>" --chuong phim/<tên>/chuong`, rồi theo skill `write-screenplay` (`chapter_index.py` → chọn giữ, bỏ → `episodes.json` → `outline_check.py`). Chốt danh sách tập với người dùng; mỗi tập là một phim.

Các skill này viết bằng tiếng Trung. Bản đưa người dùng luôn là tiếng Việt. Bỏ qua mọi số đếm chữ và ước lượng thời gian của chúng: chúng tách sai từ tiếng Việt có dấu. Thời lượng lấy từ `doc.py` và từ giọng đọc thật. Bỏ qua phần viết prompt cho AI tạo video. Chạy script của chúng với `PYTHONUTF8=1`.

## 2. Hỏi một lượt

Chỉ hỏi điều kịch bản không trả lời được: phong cách (`toon` hay `scifi`), độ dài, chỗ trống, chỗ mâu thuẫn, giọng các vai chính, nhạc. **Luôn hỏi nội dung có mật không**, vì lời thoại đi qua máy chủ TTS bên thứ ba; nếu mật thì dùng bản thu của người dùng. Ghi câu trả lời vào `hoidap.md`.

## 3. Viết phim.json

Lấy `phim/mau/phim.json` làm khuôn. Mỗi cảnh có `nen`, `dien` (ai đứng đâu), `thoai`, `su_kien` (ai làm gì), `may` (cỡ cảnh), `chu`, `am`.

- Cảnh từ ba người trở lên, hoặc nhiều người vào ra: đọc `novel-staging/references/staging-pass.md` và `novel-storyboard/references/storyboard-pass.md` trước khi xếp chỗ và chia cú máy. Nếu đã làm ra `script.json`, `staging.json`, `storyboard.json` thì `node tools/chuyen.mjs` đổi thành khung `phim.json` và in danh sách việc còn phải làm tay.
- Mỗi cú máy 2–5 giây. Đổi cỡ cảnh khi đổi người nói hoặc có phản ứng đáng xem.
- Người đang nói nhìn người nghe (`nhin`), người nghe cũng phải có biểu cảm.
- Chỗ gây cười: chừa một nhịp im bằng câu `"cho": 1.2`.
- Phụ đề tối đa khoảng 110 chữ cái. Từ viết tắt, tiếng Anh thì ghi cách đọc vào `doc`.
- Động tác có sẵn: `CU_CHI` trong `engine/dang.js`. Biểu cảm: `CAM_XUC` trong `engine/mat.js`. Thiếu thì thêm vào đó.

Soát lại bằng tiêu chí trong `short-drama-review/references/rubric-story-script.md` (câu chuyện) và `rubric-visual-motion.md` (liền mạch giữa các cú máy), tự sửa. Chạy `node tools/kiem.mjs phim/<tên> --nhanh` cho tới khi chỉ còn báo thiếu giọng. Không dừng để duyệt lời.

## 4. Tạo hình nhân vật — DỪNG DUYỆT

Chép mô tả gần giống nhất trong `engine/nhanvat/thu_vien/` rồi sửa. Các trường: `MAC_DINH` trong `engine/nhanvat/nguoi.py`; khuôn mặt: `KHUON_MAT`; phụ kiện: `engine/nhanvat/phukien.py`. Đồ vật có mặt mũi tay chân: `"loai": "do_vat"`, xem `engine/nhanvat/dovat.py` và mẫu `dot_tre.json`; `chu_than` là chữ ghi trên thân. Dựng mô hình, chạy `kiem_dang.mjs`, làm bảng, **tự mở ảnh xem** (xoay, dáng, biểu cảm, đi), sửa hết lỗi rồi mới đưa `ra/duyet.jpg` cho người dùng.

## 5. Giọng và cảnh mẫu — DỪNG DUYỆT

Tạo giọng cho cả phim. Chọn cảnh khó nhất, dựng trọn hình, tiếng, phụ đề. Xem ảnh rồi mới đưa.

## 6. Bản nháp toàn phim — DỪNG DUYỆT

Dựng 960×540, ghép tiếng, chạy `kiem.mjs`. Sửa mọi dòng LỖI, đọc từng dòng NHẮC.

## 7. Bản cuối

Dựng 1920×1080, ghép tiếng, chạy `kiem.mjs --mp4`, xem khung hình trích từ chính file MP4. Bàn giao MP4 và `.srt`; nói rõ phần nào người dùng cần tự nghe hoặc tự xác nhận quyền dùng (giọng, nhạc).
