#!/usr/bin/env bash
# Cài môi trường trên Linux. Chạy trong thư mục đã giải nén: bash cai-dat.sh
set -euo pipefail
cd "$(dirname "$0")"
thieu=0
can() { command -v "$1" >/dev/null 2>&1 || { echo "THIẾU $1: $2"; thieu=1; }; }
can node "cần Node 20 trở lên"
can npm "đi kèm Node"
can python3 "cần Python 3.11 trở lên, kèm gói venv"
can ffmpeg "sudo apt install ffmpeg"
[ -n "${CHROME:-}" ] || command -v google-chrome >/dev/null || command -v chromium >/dev/null || command -v chromium-browser >/dev/null || { echo "THIẾU Chrome hoặc Chromium (hoặc đặt biến CHROME trỏ tới file chạy)"; thieu=1; }
[ "$thieu" = 0 ] || exit 1
python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' || { echo "Python quá cũ, cần 3.11 trở lên"; exit 1; }
ffmpeg -hide_banner -filters 2>/dev/null | grep -q rubberband || echo "LƯU Ý: FFmpeg này không có bộ lọc rubberband nên không chỉnh được cao độ giọng"
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/python -m pip install --disable-pip-version-check "numpy>=2.0" "scipy>=1.13" "pillow>=10.0" "requests>=2.32"
npm ci
echo
echo "Xong. Thử: node tools/dung.mjs phim/mau anh 1,8,17   -> phim/mau/ra/anh-toon.jpg"
echo "Server không có card đồ hoạ thì thêm ở trước lệnh: CHROME_ANGLE=swiftshader"
