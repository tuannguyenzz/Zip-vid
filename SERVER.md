# Chạy trên server Linux

```bash
unzip lam-phim.zip && cd lam-phim
bash cai-dat.sh
export CHROME_ANGLE=swiftshader          # nếu server không có card đồ hoạ
node tools/dung.mjs phim/mau video --khung 960x540
.venv/bin/python tools/tron.py phim/mau --hinh phim/mau/ra/hinh-toon.mp4 --ra phim/mau/ra/mau-toon.mp4
```

- Cần sẵn: Node 20+, Python 3.11+ (kèm venv), FFmpeg có rubberband, Chrome hoặc Chromium.
- Trong tài liệu ghi `.venv/Scripts/python` thì trên Linux là `.venv/bin/python`.
- Không có card đồ hoạ thì dựng chậm hơn nhiều.
- Nên chạy bằng user thường. Trong container buộc phải dùng root thì đặt `CHROME_NO_SANDBOX=1`.
- Tạo giọng (`tools/giong.py`) cần server ra được internet tới `ottsy.weilbyte.dev`.
- Không kèm trong gói: `.mcp.json` và môi trường headroom (bản hiện tại trỏ tới file Windows), phim đã xuất, phim Cây Tre cũ.
