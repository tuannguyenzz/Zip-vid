# Làm phim hoạt hình từ kịch bản

Kịch bản → hỏi đáp → tạo hình nhân vật 3D tô kiểu hoạt hình → phim MP4 có lồng tiếng Việt. Trả lời người dùng bằng tiếng Việt.

Chỉ có hai phong cách, là hai bộ tham số của cùng một bộ dựng: `toon` (2.5D nâng cấp) và `scifi` (Sci-Fi Sitcom).

## Thư mục

```
input/<film>/          người và Claude viết, có commit
  script.md|script.txt   kịch bản
  film.json              dàn dựng
  characters/            nhân vật chỉ dùng cho phim này (nếu có)
  recordings/  audio/    bản thu thật; nhạc và tiếng riêng
output/<film>/         máy sinh ra, không commit: models/ voice/ previews/ *.mp4 *.srt
characters/            kho nhân vật dùng chung: people/, objects/
engine/                nhân vật, mặt, dáng, chất liệu, máy quay, phụ đề (chạy trong Chrome, three.js)
  character-builder/     dựng người 3D từ mô tả JSON (chạy trong Node)
tools/                 mỗi bước một lệnh
assets/                fonts, backgrounds, props, music, sfx; giấy phép ở SOURCES.md
test/                  npm test
vendor/moodreel/       ghim một commit, chỉ đọc; tải lại bằng node tools/fetch-vendor.js
```

`input/sample/` là phim mẫu, dùng làm khuôn khi viết phim mới.

## Lệnh

Chạy từ thư mục gốc. `<film>` là tên thư mục trong `input/`.

| Bước | Lệnh |
| --- | --- |
| Đếm độ dài, tìm chỗ trống | `node tools/read-script.js <file>` (truyện dài: `--chapters <thư mục>`) |
| Tìm nhân vật trong kho | `node tools/list-characters.js [từ khóa]` |
| Đổi dàn cảnh của skill kịch bản sang film.json | `node tools/convert-storyboard.js <film> <script.json> --staging ... --storyboard ...` |
| Dựng mô hình | `node tools/build-characters.js <film> --style toon,scifi` |
| Bảng duyệt nhân vật | `node tools/character-sheet.js <film>` → `previews/characters.jpg` |
| Quét mọi động tác xem tay có lún vào thân, đầu | `node tools/check-poses.js <film>` |
| Giọng | `node tools/voice.js <film>` |
| Ảnh xem nhanh | `node tools/render.js <film> stills even:16` |
| Hình nháp | `node tools/render.js <film> video --size 960x540` (thêm `--scene id` cho một cảnh) |
| Hình bản cuối | `node tools/render.js <film> video` |
| Ghép tiếng, phụ đề .srt | `node tools/mix.js <film>` |
| Kiểm tra | `node tools/check-film.js <film> --mp4 <phim.mp4>` |
| Test | `npm test` |

Mô hình và giọng không đổi thì tự bỏ qua. Xem trực tiếp bằng trình duyệt: `engine/film.html?film=<film>&play`.

## Skill

`.claude/skills/make-film` là quy trình chính. Sáu skill kịch bản còn lại lấy từ ngoài, ghim phiên bản; chỗ khác bản gốc ghi ở `.claude/skills/SOURCES.md`.

## Quy ước

- **Dừng cho người dùng duyệt ba lần:** tạo hình nhân vật, cảnh mẫu có tiếng, bản nháp toàn phim. Không dừng ở khâu lời thoại.
- Chỉ dùng JavaScript (Node 20+, ES module). Đặt tên tiếng Anh: file, thư mục, id nhân vật `kebab-case`; hàm, trường JSON `camelCase`; class `PascalCase`. Biến cục bộ tiếng Việt trong `engine/` là code cũ, không cần đổi.
- Giọng đọc là đồng hồ: viết mốc theo câu thoại (`"c1_02+0.4"`, `"c1_02.end"`, `"end-1"`), tránh số giây cố định. Cách viết đầy đủ ở đầu `engine/timeline.js`.
- Lời thoại được gửi tới máy chủ TTS bên thứ ba. Hỏi người dùng về nội dung mật rồi mới đặt `"allowExternalTts": true`. Bản thu thật đặt ở `input/<film>/recordings/<id>.wav` sẽ được dùng thay giọng máy.
- Xóa `output/` là mất luôn giọng đã tạo, lần sau phải gọi lại máy chủ TTS.
- Chỉ có hai giọng Việt gốc (nam, nữ); các vai khác nhau nhờ chỉnh cao độ, tốc độ (bảng `VOICES` trong `tools/voice.js`).
- Nền có gió: `"wind": 0..1` ở cảnh; thiêu thân: `"moths": [[x, y, số con]]` theo tọa độ ảnh nền, hoặc `"moths": 5` ở đạo cụ. Đạo cụ cầm tay: `anchor` là điểm trên ảnh khớp vào bàn tay. Màu đêm phủ lên nhân vật: `lightColor`; đứng cao hơn mặt đất: `y` trong `cast`; đi thẳng chân cho cả phim: `"gait": { "straight": 1 }` ở đầu phim, từng cú đi ghi đè bằng `gait` riêng; nền của phong cách kia: `backgroundStyle` ở đầu phim. Tường, sàn đứng yên trong cảnh: đạo cụ có `rotate: [x, y, z]` (độ), không có thì đạo cụ luôn quay mặt về máy. Tiếng nền chạy chồng dưới nhạc: `"layer": true` trong `music`.
- Diễn xuất kiểu mới, đặt ở đầu phim, không đặt thì phim cũ giữ nguyên hình: `"poseRate": 24` (dáng đổi 24 lần/giây), `"gait": { "natural": 1 }` (dáng đi theo số đo người thật), `"faceStyle": "comic"` (mặt hài phóng đại, đầu tự hé về phía máy). Tên các vẻ mặt ở `COMIC` trong `engine/face-comic.js`; xem cả bảng bằng `engine/sheet.html?...&view=comic`. Mặt nghỉ để `deadpan`, chỉ bùng lên đúng câu cần buồn cười.
- Chuyển động kiểu game nhập vai: `"motionStyle": "rpg"`, `"fps": 60` ở đầu phim. Dáng đứng, đi, chạy lấy từ clip cả người; đi vòng cung bằng `via: [[x, z], ...]`; đổi dáng một lần đi bằng `"gait": { "clip": "crouch-walk", "stretch": 0.6 }`. Clip cả người dùng làm cử chỉ thì chân đứng yên, muốn cả chân thêm `legs: true`. `"motionStyle": "fluid"` chỉ làm mềm, vẫn dáng đi cũ. Thêm clip: `node tools/import-motion.js --full <tên>=<tên trong thư viện>`; xem bảng: `engine/sheet.html?...&view=clips&motions=walk,jog`.
- Nền 3D: `"backgroundStyle": "3d"`, dựng bằng mã trong `engine/sets.js`; hiện có `writer-room` và `village-gate-night` (nhà cụ Nghị). Bối cảnh phải nói rõ đó là đâu: vẽ thứ thuộc về nơi ấy, không lấp chỗ trống bằng tre.
- Chiều sâu và gió của nền 3D ở `engine/depth.js`: phông tự nhòe theo khoảng cách tới chỗ lấy nét; `"wind"` ở cảnh thổi cả cây, đèn, lá, mây, tóc, vạt áo. Cú toàn đừng chụp chính diện: đặt `angle` 20–30 và `"fov": 36..44` (mặc định 26) để tường chạy hút vào xa. Tiền cảnh mờ ở góc khung tự có, tắt từng cú máy bằng `"near": false`. Khối đổ bóng lên tường khai bằng `b.shade(...)`; không cho mái, cây đổ bóng lên nhân vật.
- Động tác thu sẵn ở `assets/motions/`: dùng tên file làm `action`, thêm `from` (giây bắt đầu), `speed` nếu cần. Tải thêm: `node tools/import-motion.js <tên>`.
- Động tác diễn riêng cho một câu thoại: làm trong Blender trên bộ xương của Universal Animation Library, xuất GLB (khung 0 là dáng nghỉ, diễn từ khung 4, 48 khung/giây), rồi `node tools/import-motion.js --blender <tên>=<file.glb>`; dùng với `legs: true`. Blender là bản giải nén ở `%LOCALAPPDATA%\Programs\Blender`, máy này không có quyền admin. Đừng dùng nội suy Back có sẵn của Blender: nó vọt ngay từ khung đầu, nhìn giật.
- Nhân vật mới xuất hiện (kể cả chỉ nghe tiếng) phải có thẻ giới thiệu ngay lúc đó: `"kind": "card"` trong `titles`, gồm `name`, `stats: [[nhãn, giá trị, phần trăm]]`, `color`, `side`, `y`. Chụp ảnh xem thẻ có che đầu ai không.
- Nhạc Kevin MacLeod phải ghi nguồn trên phim (`"kind": "credit"` trong `titles`).
- Sau mỗi lần sửa hình, mở ảnh ra xem; lệnh chạy xong chưa chứng minh hình đúng.
- Mỗi lúc chỉ chạy một lệnh dựng hình.

## Bẫy đã gặp

- Động tác chạm mặt, chạm tóc phải đặt `dau: 1` (điểm tính theo đầu, tay đi theo khi đầu cúi). Sửa hay thêm động tác xong thì chạy `check-poses.js` và xem cận cảnh: `engine/sheet.html?...&view=closeup&action=<động tác>`. Từng bị lỗi ngón tay chọc vào đầu làm mắt hiện trên mu bàn tay.
- Tay áo là khối riêng, không nhập vào thân áo; nhập vào thì giơ tay sẽ kéo thành gai.
- Mốc thân người tính theo khoảng hông–vai, không theo chiều cao tuyệt đối, vì đầu to nhỏ khác nhau (`engine/character-builder/person.js`).
- Mọi thứ trong `render(t)` phải là hàm của `t`. `check-film.js` tua xuôi, tua ngược và so ảnh để bắt lỗi này.
- Dùng FFmpeg cài bằng winget; các công cụ tự tìm, hoặc đặt biến `FFMPEG`.
