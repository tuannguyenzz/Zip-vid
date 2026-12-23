#!/usr/bin/env bash
# Cài môi trường trên Linux: bash setup.sh
set -euo pipefail
cd "$(dirname "$0")"
missing=0
need() { command -v "$1" >/dev/null 2>&1 || { echo "THIẾU $1: $2"; missing=1; }; }
need node "cần Node 20 trở lên"
need npm "đi kèm Node"
need ffmpeg "sudo apt install ffmpeg"
[ -n "${CHROME:-}" ] || command -v google-chrome >/dev/null || command -v chromium >/dev/null || command -v chromium-browser >/dev/null || { echo "THIẾU Chrome hoặc Chromium (hoặc đặt biến CHROME trỏ tới file chạy)"; missing=1; }
[ "$missing" = 0 ] || exit 1
node -e 'process.exit(parseInt(process.versions.node) < 20)' || { echo "Node quá cũ, cần 20 trở lên"; exit 1; }
ffmpeg -hide_banner -filters 2>/dev/null | grep -q rubberband || echo "LƯU Ý: FFmpeg này không có bộ lọc rubberband nên không chỉnh được cao độ giọng"
npm ci
echo
echo "Xong. Thử: node tools/render.js sample stills 1,8,17   -> output/sample/previews/"
echo "Server không có card đồ họa thì thêm ở trước lệnh: CHROME_ANGLE=swiftshader"
