"""Lồng tiếng cho một phim: phim.json -> giong/<id>.mp3 và giong/khau_hinh.json (thời lượng + khẩu hình 24 khung/giây).

  python tools/giong.py phim/<ten>            tạo giọng còn thiếu, câu không đổi thì bỏ qua
  python tools/giong.py phim/<ten> --lai c1_02,c1_03     tạo lại vài câu
  python tools/giong.py --thu "Câu nghe thử" nam_tre out/thu.mp3

Giọng của mỗi nhân vật: "giong": "<tên trong GIONG>" hoặc {"goc": "nam_tre", "cao": -2, "nhanh": 1.05}.
Có bản thu thật thì đặt vào giong/thu_am/<id>.wav (mp3, m4a cũng được): file đó được dùng thay cho giọng máy.

Giọng máy lấy từ TikTok qua máy chủ công cộng của bên thứ ba (ottsy.weilbyte.dev, dự án Weilbyte/tiktok-tts, MIT),
không cần tài khoản. LỜI THOẠI ĐƯỢC GỬI RA NGOÀI, nên phim.json phải có "gui_loi_thoai_ra_ngoai": true (đã hỏi người
dùng). API không chính thức: gọi lần lượt, có nghỉ, gặp lỗi thì dừng để chạy lại sau.
"""
import base64, hashlib, json, os, pathlib, re, shutil, subprocess, sys, time, unicodedata

import numpy as np
import requests

sys.stdout.reconfigure(encoding="utf-8")
URL, NGHI, SR = "https://ottsy.weilbyte.dev/api/generation", 3, 24000
NAM, NU = "BV075_streaming", "BV074_streaming"
# tên: (mã giọng TikTok, cao độ theo nửa cung, tốc độ, hiệu ứng thêm). Chỉ có 2 giọng Việt gốc, vai khác nhau nhờ chỉnh.
GIONG = {
    "nam_tre": (NAM, 0, 1.05, ""), "nam_tram": (NAM, -3, 1.0, ""), "ong_gia": (NAM, -2, 1.0, "khan"), "ong_but": (NAM, -4.5, 0.98, "vang"),
    "nu_ke": (NU, -1, 1.06, ""), "nu_tre": (NU, 3, 1.0, ""), "ba_gia": (NU, -3.5, 0.95, "khan"), "be_trai": (NAM, 9, 1.08, ""), "be_gai": (NU, 6, 1.10, ""),
    "tinh_nghich": (NAM, 11, 1.12, ""), "robot": (NAM, -1, 1.0, "robot"),
    "nhat_nam": ("jp_006", 0, 1.0, ""), "nhat_nu": ("jp_003", 0, 1.0, ""), "han_nam": ("kr_002", 0, 1.0, ""), "my_nam": ("en_us_006", 0, 1.0, ""), "anh_nam": ("en_uk_001", 0, 1.0, ""),
}


def ffmpeg():
    f = os.environ.get("FFMPEG") or shutil.which("ffmpeg")
    if not f:
        g = pathlib.Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/WinGet/Packages"
        f = next((str(x) for x in g.glob("*FFmpeg*/*/bin/ffmpeg.exe")), None)
    if not f:
        sys.exit("Không thấy FFmpeg. Cài bằng: winget install Gyan.FFmpeg")
    return f


def loc(cao, nhanh, hieu):
    r = f"rubberband=pitch={2 ** (cao / 12):.5f}:tempo={nhanh}:formant=shifted" if cao or nhanh != 1 else "anull"
    if hieu == "khan":      # khàn: lớp rè bám theo giọng cộng lớp hơi thở
        return (f"[0:a]aresample=44100,aformat=channel_layouts=mono,{r},vibrato=f=5.5:d=0.1,asplit=3[a][b][k];[b]tremolo=f=38:d=0.6,highpass=f=300,volume=8dB,asoftclip=type=tanh,volume=-6dB[r];"
                "anoisesrc=c=pink:r=44100:a=0.5:d=30,highpass=f=1200,lowpass=f=6500[n];[k]lowpass=f=3000,volume=6dB[kk];[n][kk]amultiply,volume=1.5[br];[a][r][br]amix=inputs=3:duration=first:normalize=0,highpass=f=90")
    them = {"vang": ",aecho=0.8:0.6:60|130:0.28|0.16", "robot": ",aecho=0.8:0.7:12:0.5,tremolo=f=60:d=0.35"}.get(hieu, "")
    return f"[0:a]aresample=44100,aformat=channel_layouts=mono,{r}{them}"


def goi(ma, text, f):
    if len(text.encode()) > 300:
        raise RuntimeError(f"câu dài {len(text.encode())} byte, tối đa 300: tách thành hai câu")
    r = requests.post(URL, json={"text": text, "voice": ma}, timeout=30)
    try:
        j = r.json()
    except ValueError:
        raise RuntimeError(f"HTTP {r.status_code}, không phải JSON") from None
    if not j.get("success") or not j.get("data"):
        raise RuntimeError(f"HTTP {r.status_code}: {str(j)[:160]}")
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(base64.b64decode(j["data"]))


def cau_hinh(g):
    if isinstance(g, dict):
        m, c, n, h = GIONG[g["goc"]]
        return m, g.get("cao", c), g.get("nhanh", n), g.get("hieu_ung", h)
    if g not in GIONG:
        sys.exit(f"không có giọng '{g}'. Có: {', '.join(GIONG)}")
    return GIONG[g]


CAT = "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse"


def xu_ly(FF, vao, ra, cao, nhanh, hieu):
    ra.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([FF, "-y", "-v", "error", "-i", str(vao), "-filter_complex", f"{loc(cao, nhanh, hieu)},{CAT},loudnorm=I=-16:TP=-1.5,apad=pad_dur=0.06", "-ar", "44100", "-ac", "1", "-b:a", "128k", str(ra)], check=True)


# miệng bè hay tròn theo nguyên âm chính của âm tiết
BE = {"i": 1.0, "y": 1.0, "e": 0.8, "a": 0.6, "o": 0.2, "u": 0.0}


def nguyen_am(text):
    s = unicodedata.normalize("NFD", text.lower().replace("đ", "d"))
    out = []
    for w in re.findall(r"[^\W\d_]+", re.sub(r"[\u0300-\u036f]", "", s)):
        v = re.findall(r"[aeiouy]+", re.sub(r"^(qu|gi(?=[aeou]))", "", w))
        out.append(BE.get(v[0][1] if v and len(v[0]) > 1 and v[0][0] in "iu" else v[0][0], 0.5) if v else 0.5)
    return out or [0.5]


def khau_hinh(FF, f, text):
    p = subprocess.run([FF, "-v", "error", "-i", str(f), "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(p, np.int16).astype(float) / 32768
    n = SR // 24
    k = max(1, int(np.ceil(len(x) / n)))
    x = np.pad(x, (0, k * n - len(x)))
    e = np.sqrt((x.reshape(k, n) ** 2).mean(1))
    t = np.percentile(e, 92) or 1
    m = np.clip((e / t - 0.10) / 0.90, 0, 1) ** 0.8
    m = np.clip(0.75 * m + 0.25 * np.concatenate([m[1:], [0]]), 0, 1)                     # miệng mở sớm hơn tiếng một chút
    am, noi = nguyen_am(text), np.flatnonzero(e > 0.10 * t)
    rong = np.full(k, 0.5)
    if len(noi):
        a, b = noi[0], noi[-1] + 1
        for i in range(k):
            rong[i] = am[min(len(am) - 1, max(0, int((i - a) / max(1, b - a) * len(am))))]
        rong = np.convolve(np.pad(rong, 1, mode="edge"), [0.25, 0.5, 0.25], "valid")
    return dict(dai=round(len(p) / 2 / SR, 3), mo=[round(float(v), 2) for v in m], rong=[round(float(v), 2) for v in rong])


def main():
    FF = ffmpeg()
    if sys.argv[1] == "--thu":
        _, _, text, g, ra = sys.argv
        ma, cao, nhanh, h = cau_hinh(g)
        raw = pathlib.Path(ra).with_suffix(".goc.mp3")
        goi(ma, text, raw); xu_ly(FF, raw, pathlib.Path(ra), cao, nhanh, h); print("ghi", ra); return
    P = pathlib.Path(sys.argv[1])
    phim = json.loads((P / "phim.json").read_text(encoding="utf-8"))
    lai = set(sys.argv[sys.argv.index("--lai") + 1].split(",")) if "--lai" in sys.argv else set()
    G = P / "giong"
    G.mkdir(exist_ok=True)
    fk = G / "khau_hinh.json"
    K = json.loads(fk.read_text(encoding="utf-8")) if fk.exists() else {}
    da_goi, moi, tong = False, 0, []
    for c in phim["canh"]:
        for t in c.get("thoai", []):
            if not t.get("loi"):
                continue
            i, text = t["id"], t.get("doc") or t["loi"]
            tong.append(i)
            thu = next((x for x in (G / "thu_am").glob(i + ".*") if x.suffix.lower() in (".wav", ".mp3", ".m4a", ".ogg")), None) if (G / "thu_am").exists() else None
            ma, cao, nhanh, h = cau_hinh(t.get("giong") or phim["nhan_vat"][t["nv"]]["giong"])
            dau = hashlib.sha1(f"{thu.stat().st_mtime_ns if thu else (ma, cao, nhanh, h)}|{text}".encode()).hexdigest()[:12]
            if K.get(i, {}).get("dau") == dau and (G / f"{i}.mp3").exists() and i not in lai:
                continue
            if thu:
                vao, cao, nhanh, h = thu, 0, 1, ""
            else:
                vao = G / "goc" / f"{hashlib.sha1(f'{ma}|{text}'.encode()).hexdigest()[:12]}.mp3"
                if not vao.exists() or i in lai:
                    if phim.get("gui_loi_thoai_ra_ngoai") is not True:
                        sys.exit('DỪNG: cần người dùng đồng ý gửi lời thoại tới máy chủ TTS bên thứ ba, rồi đặt "gui_loi_thoai_ra_ngoai": true trong phim.json (hoặc dùng bản thu ở giong/thu_am/).')
                    if da_goi:
                        time.sleep(NGHI)
                    da_goi = True
                    try:
                        goi(ma, text, vao)
                    except (RuntimeError, requests.RequestException) as e:
                        sys.exit(f"LỖI TTS ở câu {i}: {e}\nĐã xong {moi} câu mới; chạy lại lệnh này để làm tiếp.")
            xu_ly(FF, vao, G / f"{i}.mp3", cao, nhanh, h)
            K[i] = dict(khau_hinh(FF, G / f"{i}.mp3", text), dau=dau)
            fk.write_text(json.dumps(K, ensure_ascii=False), encoding="utf-8")
            moi += 1
            print(i, t["nv"], f"{K[i]['dai']:.2f}s", flush=True)
    for i in [k for k in K if k not in tong]:
        del K[i]
    fk.write_text(json.dumps(K, ensure_ascii=False), encoding="utf-8")
    print(f"giọng: {len(tong)} câu, mới {moi}, tổng {sum(K[i]['dai'] for i in tong):.1f}s")


if __name__ == "__main__":
    main()
