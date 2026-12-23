"""Dựng nhân vật 3D từ mô tả JSON.

  python tools/dung_nv.py engine/nhanvat/thu_vien/khoai.json [...] --ra <thư mục>

Ghi <ten>.json, <ten>.bin (mô hình) và <ten>.meta.json (số đo cho engine). Mô tả và mã dựng không đổi thì bỏ qua.
"""
import os
for _k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"): os.environ.setdefault(_k, "1")
import argparse, hashlib, json, pathlib, sys, time

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "vendor" / "moodreel")]
sys.stdout.reconfigure(encoding="utf-8")


def theo_phong_cach(m: dict, pc: str) -> dict:
    """Sci-Fi Sitcom: đầu to hơn, mũi to, cằm dài. Trường "scifi" trong mô tả ghi đè từng số nếu cần."""
    if pc != "scifi" or m.get("loai") == "do_vat": return m
    g = dict(m, dau=m.get("dau", 5.2) * 0.86, mui=m.get("mui", 1.0) * 1.9, dau_rong=m.get("dau_rong", 0.78) * 0.93, tai=1.15)
    g.update(m.get("scifi", {})); return g


def dung(mota: dict, ra: pathlib.Path, ep=False):
    from engine.nhanvat import dovat, nguoi
    from moodreel.model3d import build
    ma = hashlib.sha1((json.dumps(mota, sort_keys=True, ensure_ascii=False) + "".join((ROOT / "engine/nhanvat" / f).read_text(encoding="utf-8") for f in (("nguoi.py", "phukien.py") if mota.get("loai") != "do_vat" else ("dovat.py",)))).encode()).hexdigest()
    f = ra / f"{mota['ten']}.meta.json"
    if f.exists() and not ep and json.loads(f.read_text(encoding="utf-8")).get("ma") == ma:
        print(mota["ten"], "không đổi"); return
    t = time.time(); ra.mkdir(parents=True, exist_ok=True)
    spec = dovat.tao(mota) if mota.get("loai") == "do_vat" else nguoi.tao({k: v for k, v in mota.items() if k in nguoi.MAC_DINH or k == "chi_dau"})
    build.build_to(spec, ra, workers=3, log=lambda s: print(mota["ten"], s, flush=True))
    f.write_text(json.dumps({**spec.META, "ma": ma}, ensure_ascii=False), encoding="utf-8")
    print(mota["ten"], f"xong {time.time() - t:.1f}s")


if __name__ == "__main__":
    p = argparse.ArgumentParser(); p.add_argument("mota", nargs="+"); p.add_argument("--ra", required=True); p.add_argument("--ep", action="store_true"); p.add_argument("--pc", default="toon"); a = p.parse_args()
    for pc in a.pc.split(","):
        for m in a.mota: dung(theo_phong_cach(json.loads(pathlib.Path(m).read_text(encoding="utf-8")), pc), pathlib.Path(a.ra) / pc, a.ep)
