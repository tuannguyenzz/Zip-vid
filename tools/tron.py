"""Trộn tiếng và ghép vào hình: thoại + nhạc (tự nhỏ khi có thoại) + hiệu ứng, đưa về -14 LUFS, kèm phụ đề .srt.

  python tools/tron.py phim/<ten> --hinh phim/<ten>/ra/hinh-toon.mp4 --ra phim/<ten>/ra/<ten>-toon.mp4 [--tu s] [--den s]

--tu/--den: khi file hình chỉ là một đoạn (cảnh mẫu) thì cắt tiếng đúng đoạn đó.
Nhạc và hiệu ứng tìm trong phim/<ten>/am/ trước, rồi tới assets/nhac và assets/sfx.
"""
import argparse, json, pathlib, re, subprocess, sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from giong import ffmpeg

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding="utf-8")


def tim(P, loai, ten):
    for d in (P / "am", ROOT / "assets" / loai):
        for e in ("mp3", "wav", "m4a", "ogg"):
            if (d / f"{ten}.{e}").exists():
                return d / f"{ten}.{e}"
    sys.exit(f"không thấy {loai} '{ten}'. Có: " + ", ".join(sorted(x.stem for x in (ROOT / 'assets' / loai).glob('*.*'))))


def gio(t):
    ms = round(max(0, t) * 1000)
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"


def do_to(FF, f):
    e = subprocess.run([FF, "-hide_banner", "-i", str(f), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-vn", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8").stderr
    return json.loads(re.findall(r"\{[^{}]*input_i[^{}]*\}", e)[-1])


def main():
    p = argparse.ArgumentParser(); p.add_argument("phim"); p.add_argument("--hinh", required=True); p.add_argument("--ra", required=True); p.add_argument("--tu", type=float, default=0); p.add_argument("--den", type=float)
    a = p.parse_args()
    FF, P, ra = ffmpeg(), pathlib.Path(a.phim), pathlib.Path(a.ra)
    r = subprocess.run(["node", str(ROOT / "tools/moc.mjs"), str(P)], capture_output=True, text=True, encoding="utf-8")
    if r.returncode:
        sys.exit(r.stderr)
    M = json.loads(r.stdout)
    if M["thieu"]:
        sys.exit("thiếu giọng: " + ", ".join(M["thieu"]) + ". Chạy tools/giong.py trước.")
    dai, vao, loc, thoai, nen = M["dai"], [], [], [], []
    them = lambda *x: (vao.extend(x), sum(1 for v in vao if v == "-i") - 1)[1]
    for x in M["thoai"]:
        i = them("-i", str(P / "giong" / f"{x['id']}.mp3"))
        loc.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,volume={x['to']},adelay={round(x['tu'] * 1000)}:all=1[t{i}]"); thoai.append(f"[t{i}]")
    for x in M["nhac"]:
        d = x["den"] - x["tu"]
        if d < 0.3: continue
        i = them("-stream_loop", "-1", "-ss", str(x["bat_dau"]), "-t", f"{d:.3f}", "-i", str(tim(P, "nhac", x["ten"])))
        loc.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-16:TP=-2,aresample=48000,volume={x['to']},afade=t=in:d=0.35,afade=t=out:st={max(0, d - 0.7):.3f}:d=0.7,adelay={round(x['tu'] * 1000)}:all=1[t{i}]"); nen.append(f"[t{i}]")
    hieu = []
    for x in M["am"]:
        i = them("-i", str(tim(P, "sfx", x["ten"])))
        loc.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,volume={x['to']},adelay={round(max(0, x['tu']) * 1000)}:all=1[t{i}]"); hieu.append(f"[t{i}]")
    def gop(ds, ten):
        loc.append((f"{''.join(ds)}amix=inputs={len(ds)}:normalize=0:duration=longest," if ds else "anullsrc=r=48000:cl=stereo,") + f"apad,atrim=0:{dai:.3f}[{ten}]")
    gop(thoai, "v0"); gop(nen, "n0"); gop(hieu, "h")
    loc += ["[v0]asplit=2[v][vk]", "[n0][vk]sidechaincompress=threshold=0.03:ratio=5:attack=40:release=450[n]", f"[v][n][h]amix=inputs=3:normalize=0,atrim={a.tu}:{a.den or dai},asetpts=PTS-STARTPTS[ra]"]
    tam = ra.with_suffix(".tieng.wav"); ra.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([FF, "-y", "-v", "error", *vao, "-filter_complex", ";".join(loc), "-map", "[ra]", str(tam)], check=True)
    d = do_to(FF, tam)
    ln = f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={d['input_i']}:measured_TP={d['input_tp']}:measured_LRA={d['input_lra']}:measured_thresh={d['input_thresh']}:offset={d['target_offset']},aresample=48000"
    subprocess.run([FF, "-y", "-v", "error", "-i", a.hinh, "-i", str(tam), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", ln, "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", str(ra)], check=True)
    tam.unlink()
    ds = [x for x in M["thoai"] if x["den"] > a.tu and x["tu"] < (a.den or dai)]
    ra.with_suffix(".srt").write_text("\n".join(f"{i}\n{gio(x['tu'] - a.tu)} --> {gio(x['den'] - a.tu + 0.2)}\n{x['loi']}\n" for i, x in enumerate(ds, 1)), encoding="utf-8")
    print("ghi", ra, f"· độ to {do_to(FF, ra)['input_i']} LUFS · đỉnh {do_to(FF, ra)['input_tp']} dBTP")


if __name__ == "__main__":
    main()
