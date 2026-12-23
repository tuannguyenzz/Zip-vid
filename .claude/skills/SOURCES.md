# Nguồn các skill bên ngoài (ghim phiên bản, không tự cập nhật)

| Skill | Repo, commit | Giấy phép | Không chép |
| --- | --- | --- | --- |
| novel-staging, novel-storyboard, novel-characters | eternityspring/shuohao-skills, 6b00bd69f472bc6b89863d390274e2d90424cba0 | Apache-2.0 | bài tự kiểm, dữ liệu thử, README |
| short-drama-develop, short-drama-review | zenstory-ai/drama-skills, 76fc60bb0d5ec99464afea746955993dde8f8843 | MIT | cấu hình cho agent khác |
| write-screenplay | egguy886/write-screenplay-skill, 01c01769236d5d4c78f0707e96d842fd7736ba22 | MIT | `install.py`, `viewer_test.py` (gọi Codex) |

Nội dung giữ nguyên bản gốc, tiếng Trung. Cách dùng trong dự án này: xem `make-film/SKILL.md`.

## Đã khác bản gốc

Script Python được viết lại bằng JavaScript, cùng quy tắc và cùng định dạng file; lệnh trong tài liệu đã sửa theo. Muốn lấy bản mới từ nguồn thì phải chuyển lại phần script.

- `short-drama-develop/scripts/episode-intake.js` ← `episode_intake.py`
- `write-screenplay/scripts/*.js` ← `*.py` cùng tên. Riêng `merge-cards.js` đọc thẻ từ file `.json` (mảng đối tượng), không còn từ file `.py`.
- `outline-check.js` chạy được khi `source` là mảng, hoặc là chữ ở chế độ `original`; bản Python báo lỗi rồi dừng.
