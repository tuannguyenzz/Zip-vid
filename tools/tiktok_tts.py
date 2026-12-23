"""Giọng TikTok không cần cookie, dùng độc lập cho mọi dự án (chỉ cần: pip install requests).

  python tiktok_tts.py "Xin chào cả nhà" chao.mp3                      # giọng nam
  python tiktok_tts.py "Xin chào cả nhà" chao.mp3 --voice BV074_streaming
  python tiktok_tts.py --batch cau.json --out thu_muc                  # [{"id","text","voice"?}, ...]

Đi qua proxy công cộng của Weilbyte/tiktok-tts (MIT): lời thoại được gửi tới
máy chủ bên thứ ba này, không gửi nội dung mật. API không chính thức, có thể ngừng bất cứ lúc nào.
Gọi tuần tự, nghỉ giữa các câu, file đã có thì bỏ qua, gặp lỗi thì dừng (chạy lại là làm tiếp)."""
import argparse, base64, json, pathlib, sys, time
import requests

URL = "https://ottsy.weilbyte.dev/api/generation"
VOICES = {"BV075_streaming": "Việt nam", "BV074_streaming": "Việt nữ", "jp_006": "Nhật nam", "jp_003": "Nhật nữ",
          "kr_002": "Hàn nam", "en_us_006": "Anh-Mỹ nam", "en_us_010": "Anh-Mỹ nam 2", "en_uk_001": "Anh-Anh nam"}
MAX_BYTES = 300  # giới hạn một lần gọi


def tts(text, out, voice="BV075_streaming"):
    size = len(text.encode("utf-8"))
    if size > MAX_BYTES:
        raise ValueError(f"câu dài {size} byte, tối đa {MAX_BYTES}: hãy tách câu")
    r = requests.post(URL, json={"text": text, "voice": voice}, timeout=30)
    try:
        j = r.json()
    except ValueError:
        raise RuntimeError(f"HTTP {r.status_code}, không phải JSON") from None
    if not j.get("success") or not j.get("data"):
        raise RuntimeError(f"HTTP {r.status_code}: {str(j)[:200]}")
    out = pathlib.Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(base64.b64decode(j["data"]))
    return out


def main():
    for s in (sys.stdout, sys.stderr):
        s.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description="TikTok TTS không cookie", epilog="Giọng: " + ", ".join(f"{k} ({v})" for k, v in VOICES.items()))
    p.add_argument("text", nargs="?")
    p.add_argument("file", nargs="?", default="out.mp3")
    p.add_argument("--voice", default="BV075_streaming")
    p.add_argument("--batch")
    p.add_argument("--out", default="voice")
    p.add_argument("--gap", type=float, default=3, help="giây nghỉ giữa hai câu")
    a = p.parse_args()
    if a.batch:
        jobs = [(l["text"], pathlib.Path(a.out) / f"{l['id']}.mp3", l.get("voice", a.voice)) for l in json.loads(pathlib.Path(a.batch).read_text(encoding="utf-8"))]
    elif a.text:
        jobs = [(a.text, pathlib.Path(a.file), a.voice)]
    else:
        p.error("cần câu thoại hoặc --batch")
    called = False
    for text, out, voice in jobs:
        if out.exists():
            print("có sẵn", out)
            continue
        if called:
            time.sleep(a.gap)
        called = True
        try:
            print("OK", tts(text, out, voice), voice, flush=True)
        except (RuntimeError, ValueError, requests.RequestException) as e:
            sys.exit(f"LỖI {out.stem}: {e}")


if __name__ == "__main__":
    main()
