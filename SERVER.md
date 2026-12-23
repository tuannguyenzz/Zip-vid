# Chạy trên server Linux

```bash
bash setup.sh
export CHROME_ANGLE=swiftshader          # nếu server không có card đồ họa
node tools/render.js sample video --size 960x540
node tools/mix.js sample                 # cần giọng: node tools/voice.js sample
```

- Cần sẵn: Node 20+, FFmpeg có rubberband, Chrome hoặc Chromium.
- Không có card đồ họa thì dựng chậm hơn nhiều.
- Nên chạy bằng user thường. Trong container buộc phải dùng root thì đặt `CHROME_NO_SANDBOX=1`.
- Tạo giọng (`tools/voice.js`) cần server ra được internet tới `ottsy.weilbyte.dev`.
- `output/` không nằm trong git, nên server mới phải tạo lại giọng, hoặc chép `output/<film>/voice/` sang.
