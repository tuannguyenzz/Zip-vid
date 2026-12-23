---
name: make-film
description: Làm phim hoạt hình có lồng tiếng Việt từ kịch bản (md, txt) hoặc từ một ý tưởng. Dùng khi người dùng đưa kịch bản và muốn dựng thành phim, muốn tạo nhân vật hoạt hình, hoặc muốn làm tiếp một phim trong thư mục input/.
---

# Làm phim từ kịch bản

Lệnh và quy ước nằm trong `CLAUDE.md`. Mỗi phim là một thư mục `input/<film>/` (tên tiếng Anh, `kebab-case`); mọi thứ máy sinh ra nằm ở `output/<film>/`. Đang làm dở thì xem file nào đã có và làm tiếp từ đó.

## 1. Đọc kịch bản

Đặt kịch bản vào `input/<film>/script.md` hoặc `script.txt`. Chạy `node tools/read-script.js <file>` để lấy độ dài và chỗ còn trống, rồi đọc hết. Ghi lại: nhân vật, bối cảnh, đạo cụ, chỗ tự mâu thuẫn, thứ chưa có trong `characters/`, `assets/` hay `engine/`.

- **Kịch bản có sẵn:** sang bước 2.
- **Chỉ có ý tưởng:** dùng skill `short-drama-develop` để dựng ý chính và xung đột, viết kịch bản tiếng Việt ngắn, đưa người dùng xem cùng lượt hỏi ở bước 2.
- **Truyện dài:** `node tools/read-script.js <file> --chapters input/<film>/chapters`, rồi theo skill `write-screenplay` (`chapter-index.js` → chọn giữ, bỏ → `episodes.json` → `outline-check.js`). Chốt danh sách tập với người dùng; mỗi tập là một phim.

Các skill này viết bằng tiếng Trung. Bản đưa người dùng luôn là tiếng Việt. Bỏ qua mọi số đếm chữ và ước lượng thời gian của chúng: chúng tách sai từ tiếng Việt có dấu. Thời lượng lấy từ `read-script.js` và từ giọng đọc thật. Bỏ qua phần viết prompt cho AI tạo video.

## 2. Hỏi một lượt

Chỉ hỏi điều kịch bản không trả lời được: phong cách (`toon` hay `scifi`), độ dài, chỗ trống, chỗ mâu thuẫn, giọng các vai chính, nhạc. **Luôn hỏi nội dung có mật không**, vì lời thoại đi qua máy chủ TTS bên thứ ba; nếu mật thì dùng bản thu của người dùng. Ghi câu trả lời vào `input/<film>/decisions.md`.

## 3. Viết film.json

Lấy `input/sample/film.json` làm khuôn. Mỗi cảnh có `background`, `cast` (ai đứng đâu), `dialogue`, `events` (ai làm gì), `shots` (cỡ cảnh), `titles`, `sounds`.

- Cảnh từ ba người trở lên, hoặc nhiều người vào ra: đọc `novel-staging/references/staging-pass.md` và `novel-storyboard/references/storyboard-pass.md` trước khi xếp chỗ và chia cú máy. Nếu đã làm ra `script.json`, `staging.json`, `storyboard.json` thì `node tools/convert-storyboard.js` đổi thành khung `film.json` và in danh sách việc còn phải làm tay.
- Mỗi cú máy 2–5 giây. Đổi cỡ cảnh khi đổi người nói hoặc có phản ứng đáng xem.
- Người đang nói nhìn người nghe (`lookAt`), người nghe cũng phải có biểu cảm.
- Chỗ gây cười: chừa một nhịp im bằng câu `"wait": 1.2`.
- Phụ đề tối đa khoảng 110 chữ cái. Từ viết tắt, tiếng Anh thì ghi cách đọc vào `spokenText`.
- Động tác có sẵn: `GESTURES` trong `engine/poses.js`. Biểu cảm: `EMOTIONS` trong `engine/face.js`. Thiếu thì thêm vào đó.

Soát lại bằng tiêu chí trong `short-drama-review/references/rubric-story-script.md` (câu chuyện) và `rubric-visual-motion.md` (liền mạch giữa các cú máy), tự sửa. Chạy `node tools/check-film.js <film> --quick` cho tới khi chỉ còn báo thiếu giọng. Không dừng để duyệt lời.

## 4. Tạo hình nhân vật — DỪNG DUYỆT

Tìm trong kho trước: `node tools/list-characters.js <từ khóa>`. Có sẵn thì gọi bằng id trong `film.json`. Chưa có thì chép mô tả gần giống nhất trong `characters/` rồi sửa:

- Nhân vật có thể dùng lại: đặt vào `characters/people/` hoặc `characters/objects/`, điền đủ `id` (trùng tên file), `name`, `description`, `category`, `tags` để sau còn tìm được.
- Nhân vật chỉ dùng cho một phim: đặt vào `input/<film>/characters/`.

Các trường: `DEFAULTS` trong `engine/character-builder/person.js`; khuôn mặt: `FACE_SHAPES` cùng file; phụ kiện: `ACCESSORIES` trong `accessories.js`. Đồ vật có mặt mũi tay chân: `"type": "object"`, xem `object.js` và mẫu `characters/objects/bamboo-segment.json`; `bodyText` là chữ ghi trên thân.

Dựng mô hình (`build-characters.js`), chạy `check-poses.js`, làm bảng (`character-sheet.js`), **tự mở ảnh xem** (xoay, dáng, biểu cảm, đi), sửa hết lỗi rồi mới đưa `output/<film>/previews/characters.jpg` cho người dùng.

## 5. Giọng và cảnh mẫu — DỪNG DUYỆT

Tạo giọng cho cả phim. Chọn cảnh khó nhất, dựng trọn hình, tiếng, phụ đề. Xem ảnh rồi mới đưa.

## 6. Bản nháp toàn phim — DỪNG DUYỆT

Dựng 960×540, ghép tiếng, chạy `check-film.js`. Sửa mọi dòng LỖI, đọc từng dòng NHẮC.

## 7. Bản cuối

Dựng 1920×1080, ghép tiếng, chạy `check-film.js <film> --mp4 <phim.mp4>`, xem khung hình trích từ chính file MP4. Bàn giao MP4 và `.srt`; nói rõ phần nào người dùng cần tự nghe hoặc tự xác nhận quyền dùng (giọng, nhạc).
