"""Dựng người 3D có xương từ một bản mô tả (dict), theo chuẩn spec của moodreel (moodreel/model3d/build.py).

    spec = tao(dict(ten="khoai", cao=1.62, dau=5.2, ...))     # xem MAC_DINH: mọi trường đều có sẵn giá trị

Đơn vị mét, y lên trên, mặt hướng +z, bên trái của nhân vật là +x. Dáng nghỉ là chữ A (tay chếch 40 độ).
Quần áo là khối bọc ngoài thân, bám xương bằng trọng số tính từ khoảng cách tới từng đoạn xương, nên không lòi da
khi cử động. Miếng vá, túi, viền, nẹp là lát mỏng cắt ra từ chính mặt áo nên luôn ôm theo áo.
"""
from __future__ import annotations

import types

import numpy as np

from moodreel.model3d import sdf
from moodreel.model3d.build import Part

BEN = {"l": 1.0, "r": -1.0}
NGON = ("index", "middle", "ring", "pinky")
TRUOC = np.array([0.0, 0.0, 1.0])

MAC_DINH = dict(
    ten="nguoi", cao=1.62, dau=5.2,          # chiều cao (m) và số đầu: người thật khoảng 7-7,5; hoạt hình 5-5,5
    ngang=1.0, bung=0.0, vai=1.0, tay_to=1.0, chan_to=1.0, nguc=0.0, co=1.0,
    dau_rong=0.78, dau_sau=0.84, ham=0.5,    # bề ngang, chiều sâu đầu theo chiều cao đầu; ham: 0 tròn, 1 thon cằm
    mat_khuon="trai_xoan",                   # tên trong KHUON_MAT, hoặc dict(kieu=..., cam_rong=..., ...)
    mui=1.0, mui_rong=1.0, mui_hech=0.0, tai=1.0,
    mau={},                                  # tên chất liệu -> màu
    toc=dict(kieu="ngan"),                   # ngan, bui, duoi_ga, bob, hoi, bac, khong
    ao=dict(tay=0.62, dai=0.16, loe=0.10, day=0.016, co="tron", nep=True, tui=2, va=[]),
    quan=dict(dai=0.72, rong=0.02, xan=True, va=[]),
    giay="dep",                              # dep, giay, guoc
    phu_kien=[],                             # khan_ran, non_la, the, khan_xep, khan_van, dai_cheo, that_lung, rau, ria, kinh, gay
)


# khuôn mặt: rong = bề ngang đầu, tran = trán, ma = gò má, ham = bề ngang góc hàm, cam_rong / cam_dai / cam_dua = cằm
# (mọi số là tỷ lệ quanh 1; cam_dua là độ nhô ra trước). Trường "mat_khuon" nhận tên hoặc dict ghi đè từng số.
KHUON_MAT = {
    "trai_xoan": dict(rong=1.0, tran=1.0, ma=1.0, ham=1.0, cam_rong=1.0, cam_dai=1.0, cam_dua=1.0),
    "tron": dict(rong=1.08, tran=1.0, ma=1.05, ham=1.15, cam_rong=1.35, cam_dai=0.80, cam_dua=0.9),
    "vuong": dict(rong=1.02, tran=1.02, ma=0.99, ham=1.17, cam_rong=1.65, cam_dai=0.98, cam_dua=1.1),
    "dai": dict(rong=0.92, tran=1.0, ma=0.98, ham=1.02, cam_rong=1.05, cam_dai=1.16, cam_dua=1.1),
    "tim": dict(rong=1.04, tran=1.05, ma=1.02, ham=0.88, cam_rong=0.62, cam_dai=0.98, cam_dua=1.0),
    "v_line": dict(rong=0.97, tran=1.0, ma=1.0, ham=0.87, cam_rong=0.58, cam_dai=1.03, cam_dua=1.0),
    "phuc_hau": dict(rong=1.12, tran=0.96, ma=1.10, ham=1.27, cam_rong=1.60, cam_dai=0.84, cam_dua=0.9),
}


def _v(*a):
    return np.asarray(a, float)


def _dv(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def tien(prof, tron=0.008):
    """Khối tiện mặt cắt bầu dục. prof = [(y, rx, rz, z0), ...] xếp từ dưới lên; tron = bo mép trên dưới."""
    p = np.asarray(prof, float)
    y = p[:, 0]
    from scipy.interpolate import PchipInterpolator
    f = PchipInterpolator(y, p[:, 1:], axis=0)

    def fn(P):
        yy = np.clip(P[:, 1], y[0], y[-1])
        r = f(yy)
        q = np.sqrt((P[:, 0] / r[:, 0]) ** 2 + ((P[:, 2] - r[:, 2]) / r[:, 1]) ** 2)
        g = np.sqrt((P[:, 0] / r[:, 0] ** 2) ** 2 + ((P[:, 2] - r[:, 2]) / r[:, 1] ** 2) ** 2)
        d = np.where(q > 1e-6, (q - 1.0) * q / np.maximum(g, 1e-9), -np.minimum(r[:, 0], r[:, 1]))
        h = np.maximum(P[:, 1] - y[-1], y[0] - P[:, 1])
        a, b = d + tron, h + tron
        return np.minimum(np.maximum(a, b), 0) + np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) - tron
    rx, rz, z0 = p[:, 1].max(), p[:, 2], p[:, 3]
    return sdf.Field(fn, (-rx, y[0], (z0 - rz).min()), (rx, y[-1], (z0 + rz).max()))


def luoi(f, buoc=0.0062, le=0.03):
    """Lấy mẫu một trường khoảng cách vào lưới rồi nội suy bậc 3: nhanh hơn nhiều khi hàng chục chi tiết cùng cần mặt áo."""
    from scipy.ndimage import map_coordinates, spline_filter
    lo, hi = f.lo - le, f.hi + le
    n = np.ceil((hi - lo) / buoc).astype(int) + 1
    ax = [lo[i] + buoc * np.arange(n[i]) for i in range(3)]
    G = np.empty(tuple(n), np.float32)
    yy, zz = np.meshgrid(ax[1], ax[2], indexing="ij")
    for i in range(n[0]):
        G[i] = f(np.column_stack([np.full(yy.size, ax[0][i]), yy.ravel(), zz.ravel()])).reshape(yy.shape)
    G = spline_filter(np.clip(G, -0.08, 0.08), order=3, output=np.float32)
    return sdf.Field(lambda P: map_coordinates(G, ((P - lo) / buoc).T, order=3, mode="nearest", prefilter=False).astype(float), f.lo, f.hi)


# Đầu là một khối trơn, tả bằng các lát cắt ngang từ cằm (0) lên đỉnh (0.965), đơn vị là chiều cao đầu:
#   y, nửa bề ngang, mặt trước z, mặt sau z. Cột ngang vẽ nên đường viền chính diện, cột trước vẽ nên góc nghiêng.
_LAT_DAU = np.array([
    (0.000, 0.060, 0.276, 0.150), (0.030, 0.118, 0.330, 0.085), (0.075, 0.172, 0.341, 0.005), (0.125, 0.218, 0.330, -0.062), (0.185, 0.262, 0.345, -0.135),
    (0.245, 0.297, 0.350, -0.200), (0.330, 0.335, 0.357, -0.283), (0.440, 0.366, 0.347, -0.360), (0.560, 0.382, 0.366, -0.405),
    (0.650, 0.384, 0.366, -0.415), (0.760, 0.358, 0.338, -0.385), (0.860, 0.286, 0.262, -0.300), (0.930, 0.180, 0.160, -0.185), (0.965, 0.050, 0.045, -0.050)])


def _khoi_dau(km, hh, cam, rx, rz):
    from scipy.interpolate import PchipInterpolator
    L = _LAT_DAU.copy()
    y = L[:, 0]
    chuong = lambda t, r: np.exp(-((y - t) / r) ** 2)          # vùng ảnh hưởng mềm quanh một cao độ
    he = 1 + (km["cam_rong"] - 1) * chuong(0.02, 0.085) + (km["ham"] - 1) * chuong(0.19, 0.10) + (km["ma"] - 1) * chuong(0.36, 0.10) + (km["tran"] - 1) * chuong(0.70, 0.13)
    L[:, 1] *= he * rx / (0.384 * hh)
    L[:, 2] += 0.10 * (km["cam_dua"] - 1) * chuong(0.03, 0.08)
    L[:, 2:] *= rz / (0.392 * hh)
    if km["cam_dai"] != 1:                                    # cằm dài/ngắn: kéo giãn phần dưới mắt
        L[:, 0] = np.where(y < 0.45, 0.45 - (0.45 - y) * (1 + 0.45 * (km["cam_dai"] - 1)), y)
    L[:, 0] = cam + L[:, 0] * hh
    L[:, 1:] *= hh
    f = PchipInterpolator(L[:, 0], L[:, 1:], axis=0)
    y0, y1 = L[0, 0], L[-1, 0]
    n = 2.25                                                  # siêu bầu dục: mặt trước hơi phẳng hơn hình tròn

    def fn(P):
        yy = np.clip(P[:, 1], y0, y1)
        w = f(yy)
        rx_, z0, rz_ = w[:, 0], (w[:, 1] + w[:, 2]) / 2, (w[:, 1] - w[:, 2]) / 2
        a, b = np.abs(P[:, 0]) / rx_, np.abs(P[:, 2] - z0) / rz_
        q = (a ** n + b ** n + 1e-12) ** (1 / n)
        r = np.sqrt(P[:, 0] ** 2 + (P[:, 2] - z0) ** 2)
        d = r * (1 - 1 / np.maximum(q, 1e-3))
        h = np.maximum(y0 - P[:, 1], P[:, 1] - y1)
        t = 0.030 * hh
        u, v = d + t, h + t
        return (np.minimum(np.maximum(u, v), 0) + np.sqrt(np.maximum(u, 0) ** 2 + np.maximum(v, 0) ** 2) - t) * 0.85
    R = max(L[:, 1].max(), L[:, 2].max(), -L[:, 3].min())
    return sdf.Field(fn, (-R, y0 - 0.002, L[:, 3].min()), (R, y1 + 0.002, L[:, 2].max()))


def _mat_truoc(f, y):
    z = np.linspace(0, f.hi[2] + 0.03, 500)
    return z[np.argmax(f(np.column_stack([np.zeros(500), np.full(500, y), z])) > 0)]


def nhanh(f, buoc):
    """Cùng bề mặt với f nhưng tính nhanh: dò thô trên lưới bước `buoc`, chỉ gọi f thật cho các điểm sát bề mặt."""
    from scipy.ndimage import map_coordinates
    lo, hi = f.lo - 3 * buoc, f.hi + 3 * buoc
    n = np.ceil((hi - lo) / buoc).astype(int) + 1
    ax = [lo[i] + buoc * np.arange(n[i]) for i in range(3)]
    G = f(np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)).reshape(tuple(n)).astype(np.float32)

    def fn(P):
        d = map_coordinates(G, ((P - lo) / buoc).T, order=1, mode="nearest").astype(float)
        gan = np.abs(d) < 2.0 * buoc
        if gan.any():
            d[gan] = f(P[gan])
        return d
    return sdf.Field(fn, f.lo, f.hi)


def lop(f, day, vung):
    """Lát mỏng ôm mặt f: phần của lớp vỏ dày `day` nằm trong khối `vung`."""
    return sdf.intersection(sdf.difference(sdf.offset(f, day), sdf.offset(f, -0.004)), vung)


class _Xuong:
    """Trọng số bám xương theo khoảng cách tới đoạn xương; sigma nhỏ thì gập gọn, lớn thì mềm."""

    def __init__(self, doan):
        self.doan = doan

    def __call__(self, ten, sigma=0.022):
        ds = [(b, np.asarray(self.doan[b][0], float), np.asarray(self.doan[b][1], float)) for b in ten]

        def w(P):
            P = np.asarray(P, float)
            d = []
            for _, a, b in ds:
                ab = b - a
                s = np.clip(((P - a) @ ab) / max(float(ab @ ab), 1e-9), 0, 1)
                d.append(np.linalg.norm(P - a - s[:, None] * ab, axis=1))
            d = np.stack(d, 1)
            e = np.exp(-(d - d.min(1, keepdims=True)) / sigma)
            # giữ tối đa 4 xương mỗi đỉnh
            if e.shape[1] > 4:
                nho = np.sort(e, 1)[:, -4][:, None]
                e = np.where(e >= nho, e, 0)
            e /= e.sum(1, keepdims=True)
            return {ds[i][0]: e[:, i] for i in range(len(ds))}
        return w


def tao(mota: dict):
    c = {**MAC_DINH, **{k: v for k, v in mota.items() if k in MAC_DINH}}
    for k in ("toc", "ao", "quan"):
        c[k] = {**MAC_DINH[k], **(mota.get(k) or {})} if c[k] is not None else None
    H, hh = c["cao"], c["cao"] / c["dau"]
    ng, bu, vai = c["ngang"], c["bung"], c["vai"]
    cam = H - hh                                             # cao độ cằm
    y_co, y_vai = cam - 0.040 * H, cam - 0.106 * H
    y_hong, y_goi, y_mat_ca = 0.485 * H, 0.262 * H, 0.046 * H
    T = y_vai - y_hong                                       # chiều dài thân: mọi mốc trên hông tính theo T để đầu to nhỏ gì vẫn cân
    yt = lambda f: y_hong + (f - 0.485) * T / 0.217 if f > 0.485 else f * H   # cao độ "theo người mẫu 5,2 đầu" -> cao độ thật
    x_chan, x_vai = 0.056 * H * (0.8 + 0.2 * ng), 0.106 * H * vai * (0.9 + 0.1 * ng)
    canh, cang = 0.158 * H, 0.142 * H
    goc = np.radians(40.0)
    C_dau = _v(0, cam + 0.50 * hh, 0.0)

    # ---------- xương
    X = {"hips": (None, _v(0, y_hong + 0.15 * T, 0)), "spine": ("hips", _v(0, y_hong + 0.35 * T, 0)), "spine2": ("spine", _v(0, y_hong + 0.55 * T, 0)),
         "chest": ("spine2", _v(0, y_hong + 0.75 * T, 0)), "neck": ("chest", _v(0, y_co, -0.006 * H)), "head": ("neck", _v(0, cam + 0.03 * hh, -0.004 * H))}
    tay = {}
    for s, k in BEN.items():
        xuong_vai, huong = _v(k * x_vai, y_vai, 0), _v(k * np.sin(goc), -np.cos(goc), 0)
        long_ban = _v(-k * np.cos(goc), -np.sin(goc), 0)     # hướng lòng bàn tay
        khuyu, co_tay = xuong_vai + canh * huong, xuong_vai + (canh + cang) * huong
        tay[s] = (xuong_vai, khuyu, co_tay, huong, long_ban)
        X[f"{s}_clav"] = ("chest", _v(k * 0.018 * H, y_vai + 0.012 * H, 0))
        X[f"{s}_upperarm"] = (f"{s}_clav", xuong_vai)
        X[f"{s}_forearm"] = (f"{s}_upperarm", khuyu)
        X[f"{s}_twist"] = (f"{s}_forearm", khuyu + 0.55 * cang * huong)
        X[f"{s}_hand"] = (f"{s}_twist", co_tay)
        X[f"{s}_thigh"] = ("hips", _v(k * x_chan, y_hong, 0))
        X[f"{s}_shin"] = (f"{s}_thigh", _v(k * x_chan, y_goi, 0.004 * H))
        X[f"{s}_foot"] = (f"{s}_shin", _v(k * x_chan, y_mat_ca, -0.006 * H))
        X[f"{s}_toe"] = (f"{s}_foot", _v(k * x_chan, 0.016 * H, 0.058 * H))

    # ---------- bàn tay: lòng bàn + 5 ngón, mỗi ngón 2 đốt
    bt = 0.060 * H * (0.92 + 0.08 * c["tay_to"])             # chiều dài lòng bàn tay
    ngon = {}
    for s in BEN:
        _, _, w, d, p = tay[s]
        for i, n in enumerate(NGON):
            ngang_ = (0.42 - 0.28 * i) * bt
            dai_ = bt * (0.80, 0.88, 0.82, 0.64)[i]
            h = _dv(d + (0.13 - 0.085 * i) * TRUOC)
            g = w + 0.93 * bt * d + ngang_ * TRUOC
            ngon[s, n] = (g, h, dai_, bt * (0.145, 0.15, 0.142, 0.125)[i])
        g = w + 0.26 * bt * d + 0.36 * bt * TRUOC + 0.05 * bt * p
        ngon[s, "thumb"] = (g, _dv(0.62 * d + 0.70 * TRUOC + 0.28 * p), bt * 0.80, bt * 0.165)
        for n in (*NGON, "thumb"):
            g, h, L, _ = ngon[s, n]
            X[f"{s}_{n}"] = (f"{s}_hand", g)
            X[f"{s}_{n}2"] = (f"{s}_{n}", g + 0.52 * L * h)

    ends = {}
    for b, (cha, dau_) in X.items():
        ends[b] = dau_
    doan = {"hips": (_v(0, y_hong, 0), X["spine"][1]), "spine": (X["spine"][1], X["spine2"][1]), "spine2": (X["spine2"][1], X["chest"][1]),
            "chest": (X["chest"][1], _v(0, y_vai, 0)), "neck": (X["neck"][1], X["head"][1]), "head": (X["head"][1], _v(0, H, 0))}
    for s in BEN:
        a, k_, w, d, _ = tay[s]
        doan[f"{s}_clav"] = (X[f"{s}_clav"][1], a - 0.012 * H * d)
        doan[f"{s}_upperarm"], doan[f"{s}_forearm"] = (a, k_), (k_, X[f"{s}_twist"][1])
        doan[f"{s}_twist"], doan[f"{s}_hand"] = (X[f"{s}_twist"][1], w), (w, w + bt * d)
        doan[f"{s}_thigh"] = (X[f"{s}_thigh"][1], X[f"{s}_shin"][1])
        doan[f"{s}_shin"] = (X[f"{s}_shin"][1], X[f"{s}_foot"][1])
        doan[f"{s}_foot"], doan[f"{s}_toe"] = (X[f"{s}_foot"][1], X[f"{s}_toe"][1]), (X[f"{s}_toe"][1], X[f"{s}_toe"][1] + _v(0, 0, 0.04 * H))
    W = _Xuong(doan)
    P: dict[str, Part] = {}

    # ---------- đầu
    kd = c["mat_khuon"] if isinstance(c["mat_khuon"], dict) else {"kieu": c["mat_khuon"]}
    if kd.get("kieu", "trai_xoan") not in KHUON_MAT:
        raise ValueError(f"mat_khuon {kd.get('kieu')!r}: chọn một trong {', '.join(KHUON_MAT)}")
    km = {**KHUON_MAT[kd.get("kieu", "trai_xoan")], **{k: v for k, v in kd.items() if k != "kieu"}}
    rx, rz = c["dau_rong"] * km["rong"] * hh / 2, c["dau_sau"] * hh / 2
    khoi = dau = _khoi_dau(km, hh, cam, rx, rz)
    xs_ = np.linspace(0, khoi.hi[0] + 0.02, 400)
    x_tai = float(xs_[np.argmax(khoi(np.column_stack([xs_, np.full(400, cam + 0.43 * hh), np.full(400, -0.045 * hh)])) > 0)])
    m, mr = c["mui"], c["mui_rong"]
    zm = float(_mat_truoc(dau, cam + 0.40 * hh))              # mặt trước ngay trên mũi
    dinh_mui = _v(0, cam + (0.352 + 0.022 * c["mui_hech"]) * hh, zm + (0.012 + 0.030 * m) * hh)
    mui = sdf.round_cone(_v(0, cam + 0.475 * hh, zm - 0.022 * hh), dinh_mui, 0.020 * hh, 0.034 * hh * (0.72 + 0.28 * m))
    for k in (1, -1):                                         # cánh mũi
        mui = sdf.smooth_union(mui, sdf.ellipsoid(_v(k * 0.034 * hh * mr, cam + 0.340 * hh, zm + (0.000 + 0.012 * m) * hh), (0.021 * hh * mr, 0.020 * hh, 0.028 * hh)), 0.020 * hh)
    dau = sdf.smooth_union(dau, mui, 0.030 * hh)
    for k in (1, -1):
        tc = _v(k * (x_tai + 0.008 * hh), cam + 0.43 * hh, -0.045 * hh)
        vanh = sdf.rotate(sdf.ellipsoid(tc, (0.034 * hh, 0.104 * hh * c["tai"], 0.066 * hh * c["tai"])), (8, k * 22, k * -8), tc)
        lom = sdf.rotate(sdf.ellipsoid(tc + _v(k * 0.034 * hh, 0.006 * hh, 0.012 * hh), (0.020 * hh, 0.062 * hh, 0.034 * hh)), (8, k * 22, k * -8), tc)
        dau = sdf.smooth_union(dau, sdf.smooth_difference(vanh, lom, 0.014 * hh), 0.018 * hh)
    P["dau"] = Part(dau, "head", "da_mat", step=hh / 78)
    co_r = 0.034 * H * c["co"]
    P["co"] = Part(sdf.capsule(_v(0, y_vai + 0.005 * H, -0.010 * H), _v(0, cam + 0.12 * hh, -0.012 * H), co_r), None, "da", step=0.006,
                   weights=W(["chest", "neck", "head"], 0.03))

    # ---------- tay chân trần (phần lộ ra ngoài quần áo)
    ao, quan = c["ao"], c["quan"]
    tt, ct = c["tay_to"], c["chan_to"]
    r_vai, r_khuyu, r_cotay = 0.0290 * H * tt, 0.0225 * H * tt, 0.0165 * H * tt
    tay_ao = ao["tay"] if ao else 0.0
    for s in BEN:
        a, k_, w, d, p = tay[s]
        u0 = 0.0 if tay_ao < 0.05 else max(0.0, tay_ao - 0.16)
        manh = []
        if u0 < 0.5:
            manh.append(sdf.round_cone(a + 2 * u0 * canh * d, k_, r_vai + (r_khuyu - r_vai) * 2 * u0, r_khuyu))
        t0 = max(0.0, 2 * u0 - 1)
        manh.append(sdf.round_cone(k_ + t0 * cang * d, w - 0.20 * bt * d, r_khuyu + (r_cotay - r_khuyu) * t0, r_cotay))
        P[f"{s}_tay"] = Part(sdf.blend(manh, 0.012) if len(manh) > 1 else manh[0], None, "da", step=0.0055,
                             weights=W([f"{s}_upperarm", f"{s}_forearm", f"{s}_twist", f"{s}_hand"], 0.014))
        long_ = sdf.frame(sdf.round_box((0, 0, 0), (0.56 * bt, 0.185 * bt, 0.50 * bt), 0.17 * bt), w + 0.50 * bt * d, d, p)
        g = [long_]
        for n in (*NGON, "thumb"):
            goc_, h, L, r = ngon[s, n]
            g.append(sdf.round_cone(goc_ - 0.18 * bt * h, goc_ + 0.52 * L * h, r * (1.12 if n == "thumb" else 1.0), r * 0.98))
            g.append(sdf.round_cone(goc_ + 0.52 * L * h, goc_ + (L - r) * h, r * 0.98, r * 0.86))
        g.append(sdf.round_cone(w - 0.52 * bt * d, w + 0.10 * bt * d, r_cotay * 1.04, r_cotay * 1.00))      # đoạn cổ tay
        g.append(sdf.frame(sdf.round_box((0, 0, 0), (0.16 * bt, 0.17 * bt, 0.33 * bt), 0.15 * bt), w + 0.16 * bt * d, d, p))   # gót bàn tay
        ban = g[0]
        for x in g[1:]:
            ban = sdf.smooth_union(ban, x, (0.20 if x in g[-2:] else 0.045) * bt)
        ds = [f"{s}_twist", f"{s}_hand"] + [f"{s}_{n}{j}" for n in (*NGON, "thumb") for j in ("", "2")]
        dd = dict(doan)
        dd[f"{s}_hand"], dd[f"{s}_twist"] = (w + 0.10 * bt * d, w + 0.80 * bt * d), (w - 0.9 * bt * d, w - 0.10 * bt * d)
        for n in (*NGON, "thumb"):
            goc_, h, L, _ = ngon[s, n]
            dd[f"{s}_{n}"], dd[f"{s}_{n}2"] = (goc_ + 0.04 * L * h, goc_ + 0.50 * L * h), (goc_ + 0.54 * L * h, goc_ + L * h)
        P[f"{s}_ban_tay"] = Part(ban, None, "da", step=bt / 26, weights=_Xuong(dd)(ds, 0.0085))

    # ---------- chân và giày
    r_dui, r_goi, r_cc = 0.046 * H * ct, 0.033 * H * ct, 0.0215 * H * ct
    dq = quan["dai"] if quan else 0.0
    for s, k in BEN.items():
        x = k * x_chan
        hong, goi, ca = _v(x, y_hong, 0), _v(x, y_goi, 0.004 * H), _v(x, y_mat_ca, -0.006 * H)
        u0 = max(0.0, dq - 0.12)
        manh = []
        if u0 < 0.5:
            manh.append(sdf.round_cone(hong + (goi - hong) * 2 * u0, goi, r_dui + (r_goi - r_dui) * 2 * u0, r_goi))
        t0 = max(0.0, 2 * u0 - 1)
        bap = goi + (ca - goi) * 0.32 + _v(0, 0, -0.006 * H)
        manh.append(sdf.round_cone(goi + (ca - goi) * t0, ca, r_goi + (r_cc - r_goi) * t0, r_cc))
        if t0 < 0.3:
            manh.append(sdf.ellipsoid(bap, (r_goi * 0.96, 0.07 * H, r_goi * 1.0)))
        P[f"{s}_chan"] = Part(sdf.blend(manh, 0.02) if len(manh) > 1 else manh[0], None, "da", step=0.0065,
                              weights=W([f"{s}_thigh", f"{s}_shin", f"{s}_foot"], 0.016))
        wf = W([f"{s}_foot", f"{s}_toe"], 0.012)
        ban_chan = sdf.smooth_union(sdf.ellipsoid(_v(x, 0.030 * H, -0.012 * H), (0.0245 * H, 0.026 * H, 0.030 * H)),
                                    sdf.ellipsoid(_v(x + k * 0.004 * H, 0.0225 * H, 0.050 * H), (0.030 * H, 0.0165 * H, 0.052 * H)), 0.03 * H)
        ban_chan = sdf.smooth_union(ban_chan, sdf.capsule(_v(x, 0.03 * H, -0.006 * H), ca, r_cc), 0.012 * H)
        if c["giay"] == "dep":
            for i in range(5):                               # ngón chân
                ban_chan = sdf.smooth_union(ban_chan, sdf.ellipsoid(_v(x + k * (-0.017 + 0.0092 * i) * H, 0.018 * H, (0.098 - 0.0045 * i) * H), (0.0068 * H if i else 0.0092 * H, 0.0095 * H, 0.013 * H)), 0.006 * H)
            P[f"{s}_ban_chan"] = Part(ban_chan, None, "da", step=0.0048, weights=wf)
            de = sdf.intersection(sdf.offset(sdf.smooth_union(sdf.ellipsoid(_v(x, 0, -0.012 * H), (0.031 * H, 0.05, 0.036 * H)), sdf.ellipsoid(_v(x + k * 0.004 * H, 0, 0.056 * H), (0.037 * H, 0.05, 0.062 * H)), 0.03 * H), 0),
                                  sdf.round_box(_v(x, 0.0055 * H, 0.03 * H), (0.06 * H, 0.0055 * H, 0.14 * H), 0.004))
            P[f"{s}_de"] = Part(de, None, "giay", step=0.0042, weights=wf)
            P[f"{s}_quai"] = Part(lop(ban_chan, 0.0055, sdf.box(_v(x, 0.05 * H, 0.052 * H), (0.06 * H, 0.05 * H, 0.0155 * H))), None, "giay", step=0.0036, weights=wf)
        else:
            gi = sdf.smooth_union(sdf.offset(ban_chan, 0.006), sdf.ellipsoid(_v(x + k * 0.003 * H, 0.026 * H, 0.066 * H), (0.034 * H, 0.025 * H, 0.046 * H)), 0.02 * H)
            gi = sdf.intersection(gi, sdf.box(_v(x, 0.034 * H, 0.03 * H), (0.1 * H, 0.030 * H, 0.2 * H)))
            P[f"{s}_giay"] = Part(gi, None, "giay", step=0.0048, weights=wf)
            P[f"{s}_de"] = Part(sdf.intersection(sdf.offset(gi, 0.005), sdf.box(_v(x, 0.005 * H, 0.03 * H), (0.1 * H, 0.0062 * H, 0.2 * H))), None, "de_giay", step=0.0042, weights=wf)

    # ---------- thân: mặt cắt dùng chung cho thân trần, áo, phụ kiện
    def than(day=0.0, duoi=y_hong - 0.045 * H, loe=0.0, tren=None):
        r = lambda f: f * H * ng + day
        z_b = 0.050 * H * bu
        hang = [(y_hong - 0.045 * H, r(0.088) + loe * 0.35 * H + 0.024 * H * bu, r(0.070) + loe * 0.30 * H + 0.056 * H * bu, z_b * 0.85),
                (y_hong + 0.10 * T, r(0.092) + 0.030 * H * bu, r(0.071) + 0.074 * H * bu, z_b * 1.20),
                (y_hong + 0.33 * T, r(0.082) + 0.030 * H * bu, r(0.063) + 0.070 * H * bu, z_b * 1.15),
                (y_hong + 0.60 * T, r(0.085) + 0.010 * H * bu, r(0.065) + 0.028 * H * bu, z_b * 0.60),
                (y_hong + 0.80 * T, r(0.090), r(0.063) + 0.006 * H * bu + 0.010 * H * c["nguc"], z_b * 0.15 + 0.008 * H * c["nguc"]),
                (y_vai - 0.006 * H, r(0.088) * vai, r(0.052), -0.004 * H),
                (y_vai + 0.032 * H, r(0.054) * vai, r(0.038), -0.008 * H),
                (y_co + 0.012 * H, 0.036 * H * c["co"] + day, 0.034 * H * c["co"] + day, -0.010 * H)]
        hang = [h for h in hang if tren is None or h[0] <= tren]
        if duoi < hang[0][0] - 1e-4:
            n = max(1, int((hang[0][0] - duoi) / (0.09 * H)) + 1)
            y1, rx1, rz1, z1 = hang[0]
            them = []
            for i in range(n, 0, -1):
                t = i / n
                them.append((y1 + (duoi - y1) * t, rx1 + loe * H * t * 0.7, rz1 + loe * H * t * 0.75 - 0.010 * H * bu * t, z1 * (1 - 0.45 * t)))
            hang = them + hang
        return tien(sorted(set(hang)), 0.006 + day * 0.2)

    vt = ["hips", "spine", "spine2", "chest", "l_clav", "r_clav"]

    def w_ao():
        """Thân áo: theo cột sống và xương đòn; phần dưới hông chia theo hai đùi để chân đẩy được vạt. Tay áo là khối riêng."""
        goc_w = W(vt, 0.026 + 0.022 * bu)                       # bụng to thì chuyển xương mềm hơn cho khỏi gãy nếp

        def w(Q):
            Q = np.asarray(Q, float)
            o = goc_w(Q)
            t = np.clip((y_hong + 0.030 * H - Q[:, 1]) / (0.085 * H), 0, 1) * (np.abs(Q[:, 0]) < 0.24 * H)
            t = t * t * (3 - 2 * t) * 0.93
            trai = np.clip(0.5 + Q[:, 0] / ((0.075 + 0.075 * (ao["dai"] > 0.4)) * H), 0, 1)
            trai = trai * trai * (3 - 2 * trai)
            tong = sum(o.values())
            o = {b: v / np.maximum(tong, 1e-9) * (1 - t) for b, v in o.items()}
            g = np.clip((y_goi + 0.045 * H - Q[:, 1]) / (0.11 * H), 0, 1)
            g = g * g * (3 - 2 * g)
            o["l_thigh"], o["r_thigh"] = t * trai * (1 - g), t * (1 - trai) * (1 - g)
            o["l_shin"], o["r_shin"] = t * trai * g, t * (1 - trai) * g
            # tối đa 4 xương
            ten = list(o)
            M = np.stack([o[b] for b in ten], 1)
            if M.shape[1] > 4:
                nho = np.sort(M, 1)[:, -4][:, None]
                M = np.where(M >= nho, M, 0)
            M /= np.maximum(M.sum(1, keepdims=True), 1e-9)
            return {b: M[:, i] for i, b in enumerate(ten)}
        return w

    qs = None
    # ---------- quần
    if quan:
        rong = quan["rong"]
        qs = tien([(y_hong - 0.05 * H, 0.090 * H * ng, 0.070 * H * ng + 0.01 * H * bu, 0), (0.525 * H, 0.0915 * H * ng, 0.069 * H * ng + 0.03 * H * bu, 0.02 * H * bu), (0.56 * H, 0.082 * H * ng + 0.02 * H * bu, 0.062 * H * ng + 0.06 * H * bu, 0.05 * H * bu)])
        for s, k in BEN.items():
            x = k * x_chan
            hong, goi, ca = _v(x, y_hong - 0.01 * H, 0), _v(x, y_goi, 0.004 * H), _v(x, y_mat_ca, -0.006 * H)
            r0, r1, r2 = r_dui + 0.008 + rong * 0.4, r_goi + 0.010 + rong * 0.7, r_cc + 0.013 + rong
            u = quan["dai"]
            f = sdf.round_cone(hong, hong + (goi - hong) * min(1, 2 * u), r0, r0 + (r1 - r0) * min(1, 2 * u))
            het, h_ = hong + (goi - hong) * min(1, 2 * u), _dv(goi - hong)
            if u > 0.5:
                het, h_ = goi + (ca - goi) * (2 * u - 1), _dv(ca - goi)
                f = sdf.smooth_union(f, sdf.round_cone(goi, het, r1, r1 + (r2 - r1) * (2 * u - 1)), 0.012)
            f = sdf.intersection(f, sdf.plane(het, h_))
            qs = sdf.smooth_union(qs, f, 0.022 * H)
            wl = W([f"{s}_thigh", f"{s}_shin", f"{s}_foot"], 0.016)
            if quan.get("xan"):
                rr = r1 + (r2 - r1) * (2 * u - 1) if u > 0.5 else r0 + (r1 - r0) * 2 * u
                P[f"{s}_gau_quan"] = Part(sdf.difference(sdf.cylinder(het - 0.030 * H * h_, het + 0.004 * H * h_, rr + 0.007, 0.006), sdf.cylinder(het - 0.004 * H * h_, het + 0.06 * H * h_, rr - 0.010, 0.002)), None, "quan_vien", step=0.0052, weights=wl)
        def w_quan(Q):
            Q = np.asarray(Q, float)
            t = np.clip((y_hong + 0.012 * H - Q[:, 1]) / (0.055 * H), 0, 1)
            t = t * t * (3 - 2 * t)
            o = {"hips": 1 - t}
            for s, k in BEN.items():
                ben = np.clip(0.5 + k * Q[:, 0] / (0.020 * H), 0, 1)
                for b, v in W([f"{s}_thigh", f"{s}_shin"], 0.016)(Q).items():
                    o[b] = v * ben * t
            return o
        qs_hien = qs
        if ao and ao["dai"] > 0.4:                            # áo dài phủ gối: bỏ phần quần khuất bên trong để không chọc ra khi quỳ, ngồi
            qs_hien = sdf.intersection(qs, sdf.plane(_v(0, min(y_hong, y_hong - 0.045 * H - ao["dai"] * (y_hong - 0.09 * H) + 0.065 * H), 0), _v(0, 1, 0)))
        P["quan"] = Part(qs_hien, None, "quan", step=0.0078, weights=w_quan)
        qs = luoi(qs)
        for i, (ben, u_, ml) in enumerate(quan.get("va", [])):
            x = BEN[ben] * x_chan
            y_ = y_hong + (y_mat_ca - y_hong) * u_
            P[f"va_quan{i}"] = Part(lop(qs, 0.0045, sdf.rotate(sdf.round_box(_v(x, y_, 0.11), (0.027 * H, 0.027 * H, 0.11), 0.004), (0, 0, 6), _v(x, y_, 0))), None, ml, step=0.0042, weights=w_quan)
    elif not ao or ao["dai"] < 0.5:
        P["hong"] = Part(than(0.0, tren=0.56 * H), None, "da", step=0.008, weights=W(["hips", "spine"], 0.03))

    ao_sdf, tay_ao_sdf = None, {}
    if ao:
        day, duoi = ao["day"], y_hong - 0.045 * H - ao["dai"] * (y_hong - 0.09 * H)
        ao_sdf = than(day, duoi, ao["loe"], tren=y_co + 0.013 * H)
        L = canh + cang
        for s in BEN:
            a, k_, w, d, _ = tay[s]
            rs, L1 = 0.0395 * H * tt * (0.75 + 0.25 * ng) + day * 0.55, min(ao["tay"], 0.5) * 2 * canh
            b1 = a + L1 * d
            f = sdf.round_cone(a - 0.006 * H * d, b1, rs, rs * 0.90)
            if ao["tay"] > 0.5:
                f = sdf.smooth_union(f, sdf.round_cone(k_, k_ + (ao["tay"] - 0.5) * 2 * cang * d, rs * 0.90, rs * (0.80 + ao.get("tay_loe", 0.0))), 0.01)
            het = a + ao["tay"] * L * d if ao["tay"] <= 0.5 else k_ + (ao["tay"] - 0.5) * 2 * cang * d
            f = sdf.intersection(f, sdf.plane(het, d))        # cắt phẳng gấu tay
            f = sdf.Field(f.fn, f.lo - 0 if np.all(np.isfinite(f.lo)) else a - 0.5, f.hi)
            tay_ao_sdf[s] = f
            cau = sdf.round_cone(_v(BEN[s] * 0.026 * H, y_co - 0.020 * H, -0.010 * H), a - _v(BEN[s] * 0.008 * H, -0.003 * H, 0.002 * H), 0.027 * H + day * 0.5, rs * 0.95)   # cầu vai
            ao_sdf = sdf.smooth_union(ao_sdf, cau, 0.022 * H)
            P[f"{s}_tay_ao"] = Part(f, None, "ao", step=0.0062, weights=W([f"{s}_upperarm", f"{s}_forearm", f"{s}_twist"], 0.016))
        if qs is not None:                                    # áo luôn phủ ngoài quần ở đoạn hông
            phu = sdf.intersection(sdf.offset(qs, 0.011), sdf.box(_v(0, duoi + 0.5 * H, 0), (0.4 * H, 0.5 * H, 0.4 * H)))
            ao_sdf = sdf.smooth_union(ao_sdf, phu, 0.03)
        P["ao"] = Part(ao_sdf, None, "ao", step=0.0078, weights=w_ao())
        ao_sdf = luoi(ao_sdf)
        wa = w_ao()
        # gấu tay áo xắn
        if ao.get("xan", True) and ao["tay"] > 0.1:
            for s in BEN:
                a, k_, w, d, _ = tay[s]
                het = a + ao["tay"] * L * d if ao["tay"] <= 0.5 else k_ + (ao["tay"] - 0.5) * 2 * cang * d
                r_ = (0.0395 * H * tt * (0.75 + 0.25 * ng) + day * 0.55) * (0.93 if ao["tay"] <= 0.5 else 0.88 + ao.get("tay_loe", 0.0))
                P[f"{s}_gau_tay"] = Part(sdf.difference(sdf.cylinder(het - 0.024 * H * d, het + 0.003 * H * d, r_ + 0.006, 0.005), sdf.cylinder(het - 0.004 * H * d, het + 0.05 * H * d, r_ - 0.012, 0.002)),
                                         None, "ao_vien", step=0.005, weights=W([f"{s}_upperarm", f"{s}_forearm", f"{s}_twist"], 0.014))
        z_tr = 0.4 * H
        if ao.get("nep"):
            P["nep"] = Part(lop(ao_sdf, 0.0055, sdf.box(_v(0, (duoi + y_vai) / 2, z_tr / 2 + 0.02), (0.0095 * H, (y_vai - duoi) / 2 + 0.006 * H, z_tr / 2))), None, "ao_vien", step=0.0036, weights=wa)
            cuc = None
            for i in range(ao.get("cuc", 4)):
                y_ = y_vai - 0.035 * H - i * (y_vai - 0.035 * H - (y_hong - 0.01 * H)) / max(1, ao.get("cuc", 4) - 1)
                q = lop(ao_sdf, 0.0115, sdf.cylinder(_v(0, y_, 0.01), _v(0, y_, z_tr), 0.0062 * H, 0))
                cuc = q if cuc is None else sdf.union(cuc, q)
            P["cuc"] = Part(cuc, None, "cuc", step=0.003, weights=wa)
        for i in range(ao.get("tui", 0)):
            k = 1 if i == 0 else -1
            hop = sdf.round_box(_v(k * 0.052 * H * ng, y_hong + 0.006 * H, z_tr / 2 + 0.01), (0.026 * H, 0.028 * H, z_tr / 2), 0.006)
            P[f"tui{i}"] = Part(lop(ao_sdf, 0.005, hop), None, "ao", step=0.0042, weights=wa)
            P[f"mieng_tui{i}"] = Part(lop(ao_sdf, 0.0075, sdf.round_box(_v(k * 0.052 * H * ng, y_hong + 0.032 * H, z_tr / 2 + 0.01), (0.028 * H, 0.006 * H, z_tr / 2), 0.003)), None, "ao_vien", step=0.0038, weights=wa)
        if ao.get("vien"):                                    # viền gấu áo
            P["vien_gau"] = Part(lop(ao_sdf, 0.0045, sdf.box(_v(0, duoi + 0.010 * H, 0), (0.5 * H, 0.0095 * H, 0.5 * H))), None, "vien", step=0.005, weights=wa)
        for i, (x_, y_, mat, r, ml) in enumerate(ao.get("va", [])):   # miếng vá: (x, y theo chiều cao, 1 trước/-1 sau, nửa cạnh, chất liệu)
            hop = sdf.rotate(sdf.round_box(_v(x_ * H, yt(y_), mat * (z_tr / 2 + 0.01)), (r * H, r * 0.92 * H, z_tr / 2), 0.004), (0, 0, 7 * (-1) ** i), _v(x_ * H, yt(y_), 0))
            P[f"va{i}"] = Part(lop(ao_sdf, 0.0045, hop), None, ml, step=0.0042, weights=wa)
        for i, (x_, y_, mat, r, ml) in enumerate(ao.get("tron", [])):  # hoa văn tròn (đồng tiền áo gấm)
            vong = sdf.difference(sdf.cylinder(_v(x_ * H, yt(y_), mat * 0.01), _v(x_ * H, yt(y_), mat * z_tr), r * H), sdf.cylinder(_v(x_ * H, yt(y_), 0), _v(x_ * H, yt(y_), mat * z_tr * 1.1), r * 0.76 * H))
            o_ = sdf.difference(sdf.box(_v(x_ * H, yt(y_), mat * z_tr / 2), (r * 0.42 * H, r * 0.42 * H, z_tr / 2)), sdf.box(_v(x_ * H, yt(y_), mat * z_tr / 2), (r * 0.2 * H, r * 0.2 * H, z_tr / 2 + 0.05)))
            P[f"tron{i}"] = Part(lop(ao_sdf, 0.0035, sdf.union(vong, o_)), None, ml, step=0.0032, weights=wa)
        if ao.get("va_tay"):
            for s in ("l", "r"):
                a, k_, w, d, _ = tay[s]
                P[f"{s}_va_tay"] = Part(lop(tay_ao_sdf[s], 0.006, sdf.cylinder(a + 0.60 * canh * d, a + 0.86 * canh * d, 0.075 * H)), None, "va3", step=0.0045, weights=W([f"{s}_upperarm", f"{s}_forearm"], 0.016))
        # cổ áo
        yc = y_co + 0.006 * H
        if ao["co"] == "dung":
            P["co_ao"] = Part(sdf.difference(tien([(yc - 0.012 * H, 0.049 * H, 0.046 * H, -0.008 * H), (yc + 0.018 * H, 0.043 * H, 0.041 * H, -0.010 * H)], 0.004), sdf.capsule(_v(0, yc - 0.1, -0.010 * H), _v(0, yc + 0.2, -0.010 * H), co_r + 0.004)), None, "ao_vien", step=0.0045, weights=W(["chest", "neck"], 0.03))
        elif ao["co"] == "be":
            be = sdf.intersection(sdf.difference(sdf.offset(ao_sdf, 0.007), sdf.offset(ao_sdf, -0.003)), sdf.difference(sdf.sphere(0.062 * H, _v(0, y_co - 0.004 * H, 0.006 * H)), sdf.box(_v(0, y_co - 0.05 * H, 0.06 * H), (0.007 * H, 0.05 * H, 0.06 * H))))
            P["co_ao"] = Part(be, None, "ao_vien", step=0.004, weights=wa)
    # ---------- tóc
    t = c["toc"]
    if t and t["kieu"] != "khong":
        _toc(P, t, hh, cam, C_dau, rx, rz, khoi, X, doan, H)
    ngu_canh = dict(T=T, duoi=duoi if ao else 0.0, H=H, hh=hh, cam=cam, C=C_dau, rx=rx, rz=rz, y_co=y_co, y_vai=y_vai, y_hong=y_hong, x_vai=x_vai, dau=dau, ao=ao_sdf, than=than,
                    w_ao=w_ao() if ao else None, W=W, X=X, doan=doan, tay=tay, bt=bt, ng=ng, bu=bu, day=ao["day"] if ao else 0.0, co_r=co_r)
    from . import phukien
    for pk in c["phu_kien"]:
        ten, opt = (pk, {}) if isinstance(pk, str) else (pk["ten"], pk)
        getattr(phukien, ten)(P, ngu_canh, opt)

    if mota.get("chi_dau"):                                  # chỉ dựng đầu và cổ: dùng cho bảng thử khuôn mặt
        P = {k_: v for k_, v in P.items() if k_ in ("dau", "co", "toc", "bui_toc", "duoi_toc")}
    for ten_, p_ in P.items():                               # khối lớn: lấy mẫu nhanh
        canh_ = float((p_.sdf.hi - p_.sdf.lo).max())
        if p_.step and canh_ / p_.step > 40:
            p_.sdf = nhanh(p_.sdf, p_.step * 3.5)
    nguoi = types.ModuleType("nv_" + c["ten"])
    nguoi.NAME = c["ten"]
    nguoi.BONES = {b: (cha, tuple(float(v) for v in d_)) for b, (cha, d_) in X.items()}
    nguoi.PARTS = P
    nguoi.POSES = {}
    nguoi.MATERIALS = c["mau"]
    nguoi.LANDMARKS = {"dinh_dau": (0, H, 0), "tam_dau": tuple(map(float, C_dau)), "cam": (0, cam, rz * 0.7), "mat": (0, cam + 0.47 * hh, rz)}
    nguoi.META = dict(moc=[0, y_hong / H, y_vai / H, cam / H, 1], cao=H, hh=hh, cam=cam, rx=rx, rz=rz, tam=[float(v) for v in C_dau], y_vai=y_vai, x_vai=x_vai, y_hong=y_hong, x_chan=x_chan, y_goi=y_goi,
                      y_mat_ca=y_mat_ca, canh=canh, cang=cang, bt=bt, bung=bu, ngang=ng, ao_dai=(ao or {}).get("dai", 0), day=(ao or {}).get("day", 0))
    # mặt cắt thân theo chiều cao: [y, nửa bề ngang, tới mặt trước, tới mặt sau] để engine đẩy tay ra ngoài
    day_ = nguoi.META["day"]
    tx = than(day_, y_hong - 0.045 * H - (ao["dai"] * (y_hong - 0.09 * H) if ao else 0), ao["loe"] if ao else 0.0, tren=y_co + 0.013 * H)
    ds = np.linspace(0, 0.45 * H, 400)

    def cham(y, huong):
        d = tx(np.asarray([0, y, 0]) + ds[:, None] * np.asarray(huong, float))
        return float(ds[np.argmax(d > 0)]) if (d < 0).any() else 0.0
    cat = []
    for y in np.linspace(tx.lo[1] + 0.004, y_vai + 0.004 * H, 26):
        cat.append([round(float(y), 4), round(cham(y, (1, 0, 0)), 4), round(cham(y, (0, 0, 1)) + (0.006 if c["phu_kien"] else 0), 4), round(cham(y, (0, 0, -1)), 4)])
    nguoi.META["chan_than"] = cat
    # mặt cắt đầu (kể cả tóc, khăn) theo chiều cao, để tay ôm lên mặt, gãi đầu mà không chọc vào trong
    khoi_dau = [P[k_].sdf for k_ in ("dau", "toc", "khan_xep", "khan_van") if k_ in P]
    dsd = np.linspace(0, 0.9 * hh, 300)

    def cham_dau(y, goc_, huong):
        Q = np.asarray([goc_, y, 0.0]) + dsd[:, None] * np.asarray(huong, float)
        am = np.min([f(Q) for f in khoi_dau], axis=0) < 0
        return float(dsd[np.flatnonzero(am)[-1]]) if am.any() else 0.0
    dinh = max(float(f.hi[1]) for f in khoi_dau[:1] + khoi_dau[2:]) if len(khoi_dau) > 2 else cam + 1.0 * hh
    nguoi.META["chan_dau"] = [[round(float(y), 4), round(max(cham_dau(y, 0, (1, 0, 0)), 0.01), 4), round(max(cham_dau(y, 0.10 * hh, (0, 0, 1)), 0.01), 4), round(max(cham_dau(y, 0, (0, 0, -1)), 0.01), 4)] for y in np.linspace(cam + 0.01 * hh, dinh, 26)]
    LX = {"khan1": (70, 7.5, 0.25, 0.012), "khan2": (46, 5.5, 0.45, 0.013), "the": (60, 5.0, 0.6, 0.010), "toc1": (85, 7, 0.15, 0.01), "toc2": (50, 5, 0.35, 0.01), "lung1": (55, 5.5, 0.6, 0.012), "lung2": (62, 5.5, 0.6, 0.014), "rau1": (110, 9, 0.35, 0.006)}
    nguoi.META["lo_xo"] = [dict(xuong=b, dau=[float(v) for v in doan[b][0]], cuoi=[float(v) for v in doan[b][1]], cung=k_, can=c_, trong=g_, khe=e_) for b, (k_, c_, g_, e_) in LX.items() if b in X]
    # cặp cần đo độ lún: tay với thân áo, đầu và phụ kiện cứng
    chan_ = [n for n in P if n in ("ao", "dau", "non", "the", "khan", "bung")]
    nguoi.COLLIDE = [(f"{s}_ban_tay", n) for s in BEN for n in chan_] + [(f"{s}_tay", n) for s in BEN for n in chan_ if n not in ("ao",)]
    nguoi.COLLIDE = [c_ for c_ in nguoi.COLLIDE if c_[0] in P and c_[1] in P]
    return nguoi


def _toc(P, t, hh, cam, C, rx, rz, dau, X, doan, H):
    """Tóc: chỏm ôm sọ + các lọn, cắt theo đường chân tóc."""
    kieu, day = t["kieu"], t.get("day", 0.036) * hh
    so = sdf.offset(dau, day)                                # chỏm tóc là chính khối đầu phồng ra, nên ôm mọi khuôn mặt
    y_tran = cam + t.get("tran", 0.74) * hh                   # chân tóc trước trán
    y_gay = cam + {"ngan": 0.20, "hoi": 0.24, "bob": -0.02, "bui": 0.16, "duoi_ga": 0.16, "bac": 0.02}.get(kieu, 0.2) * hh
    # mặt cắt: phía trước cao, sau tai hạ xuống gáy
    def cat(Q):
        ph = np.arctan2(np.abs(Q[:, 0]), Q[:, 2] + 0.02 * hh)  # 0 trước mặt, pi sau gáy
        a = np.clip((ph - 0.95) / 0.42, 0, 1)
        a = a * a * (3 - 2 * a)
        b = np.clip((ph - 1.75) / 0.35, 0, 1)
        b = b * b * (3 - 2 * b)
        y_tai = cam + (0.50 if kieu not in ("bob",) else 0.0) * hh
        y = y_tran + (y_tai - y_tran) * a
        if t.get("re_ngoi"):                                  # rẽ ngôi giữa: chân tóc vồng lên ở giữa trán, lượn xuống thái dương
            y = y + 0.075 * hh * np.exp(-(ph / 0.42) ** 2) - 0.10 * hh * np.clip(ph / 0.95, 0, 1) ** 2 * (1 - a)
        y = y + (y_gay - y) * b
        rang = 0.022 * (t.get("mai", 6) > 0) * hh * np.abs(np.sin(ph * (9 if kieu != "bob" else 14))) * (kieu != "bac")
        return (y + rang - Q[:, 1]) * 0.75
    vung = sdf.Field(cat, so.lo - 0.1, so.hi + 0.1)
    mu = sdf.intersection(so, vung)
    if kieu == "bob":
        mu = sdf.smooth_union(mu, sdf.intersection(sdf.ellipsoid(C + _v(0, -0.12 * hh, -0.07 * hh), (rx * 1.16, 0.44 * hh, rz * 1.05)), vung), 0.05 * hh)
    lon = []
    rng = np.random.default_rng(t.get("hat", 3))
    if kieu in ("ngan", "duoi_ga", "bui", "bob"):             # mái: các lọn dẹt rủ trước trán, lệch một bên
        n = t.get("mai", 6)
        for i in range(n):
            a = np.radians(-54 + 108 * (i + 0.5) / n + rng.uniform(-3, 3))
            a2, dl = a + np.radians(t.get("re", 13)), t.get("dai_mai", 0.115) * hh * rng.uniform(0.7, 1.25)
            g = _v(np.sin(a) * (rx - 0.035 * hh), y_tran + 0.13 * hh, np.cos(a) * (rz - 0.035 * hh) - 0.026 * hh)   # gốc chìm trong chỏm tóc
            m_ = _v(np.sin((a + a2) / 2) * (rx + day * 0.1), y_tran + 0.02 * hh, np.cos((a + a2) / 2) * (rz + day * 0.1) - 0.022 * hh)
            e = _v(np.sin(a2) * (rx + day * 0.35), y_tran - dl, np.cos(a2) * (rz + day * 0.55) - 0.012 * hh)
            lon.append(sdf.smooth_union(sdf.round_cone(g, m_, 0.085 * hh, 0.058 * hh), sdf.round_cone(m_, e, 0.058 * hh, 0.006 * hh), 0.02 * hh))
    if kieu == "ngan":                                        # lọn đỉnh đầu ngả về sau
        for x_, z_, h_, n_ in ((-0.10, 0.10, 0.13, -0.05), (0.07, 0.06, 0.15, 0.05), (-0.02, -0.08, 0.13, 0.02), (0.14, -0.08, 0.09, 0.07), (-0.16, -0.06, 0.08, -0.07)):
            g = _v(x_ * hh, cam + 0.93 * hh, z_ * hh)
            lon.append(sdf.round_cone(g, g + _v(n_ * hh, h_ * hh, -0.10 * hh), 0.075 * hh, 0.010 * hh))
    if t.get("mai_ben"):                                      # hai lọn tóc mai rủ trước tai
        for k in (1, -1):
            g, e = _v(k * (rx * 0.97 + day * 0.2), cam + 0.62 * hh, 0.10 * hh), _v(k * rx * 0.95, cam + (0.60 - 0.42 * t["mai_ben"]) * hh, 0.13 * hh)
            lon.append(sdf.smooth_union(sdf.round_cone(g, (g + e) / 2 + _v(k * 0.022 * hh, 0, 0), 0.036 * hh, 0.024 * hh), sdf.round_cone((g + e) / 2 + _v(k * 0.022 * hh, 0, 0), e, 0.024 * hh, 0.004 * hh), 0.015 * hh))
    for l in lon:
        mu = sdf.smooth_union(mu, l, 0.030 * hh)
    P["toc"] = Part(mu, "head", "toc", step=hh / 62)
    if kieu in ("duoi_ga", "bui", "bac"):
        if kieu == "duoi_ga":
            goc = _v(0, cam + 0.70 * hh, -rz - 0.02 * hh)
            dt = t.get("dai_duoi", 1.0)
            d1, d2 = goc + _v(0, -0.20 * hh * dt, -0.17 * hh), goc + _v(0, -0.62 * hh * dt, -0.12 * hh)
            X["toc1"], X["toc2"] = ("head", goc), ("toc1", d1)
            doan["toc1"], doan["toc2"] = (goc, d1), (d1, d2)
            f = sdf.smooth_union(sdf.round_cone(goc + _v(0, 0, 0.03 * hh), d1, 0.062 * hh, 0.098 * hh), sdf.round_cone(d1, d2, 0.098 * hh, 0.016 * hh), 0.02 * hh)
            P["duoi_toc"] = Part(f, None, "toc", step=hh / 50, weights=_Xuong(doan)(["toc1", "toc2"], 0.02))
        else:
            P["bui_toc"] = Part(sdf.ellipsoid(_v(0, cam + (1.03 if kieu == "bac" else 0.66) * hh, -0.02 * hh if kieu == "bac" else -rz - 0.06 * hh), (0.13 * hh, 0.12 * hh, 0.12 * hh)), "head", "toc", step=hh / 55)
