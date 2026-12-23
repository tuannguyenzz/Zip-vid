"""Đồ vật có mặt mũi tay chân (đốt tre, hộp quà, cái chuông...). Cùng bộ xương với người (nguoi.py) nên dùng chung
mọi động tác, biểu cảm, khớp miệng. Mặt vẽ thẳng lên thân; tay chân là que mềm, bàn tay 4 ngón và ngón cái.

    {"loai": "do_vat", "ten": "dot_tre", "hinh": "dot_tre", "cao": 0.95, "chu_than": "Khách EU", "mau": {"da": "#83c455"}}
"""
import types

import numpy as np

from moodreel.model3d import sdf
from moodreel.model3d.build import Part

from .nguoi import BEN, NGON, TRUOC, _dv, _v, _Xuong, luoi, nhanh, tien

MAC_DINH = dict(ten="do_vat", loai="do_vat", hinh="dot_tre", cao=0.95, ngang=1.0, chan=0.20, than=None, mat=[0.33, 1.00], phu=True, mau={})
# dáng thân: [phần chiều cao thân từ dưới lên, nửa bề ngang, nửa bề sâu] theo chiều cao người
HINH = {
    "dot_tre": [(0, .150, .150), (.05, .162, .162), (.12, .150, .150), (.5, .147, .147), (.88, .150, .150), (.95, .164, .164), (1, .152, .152)],
    "hop": [(0, .200, .165), (.04, .215, .180), (.96, .215, .180), (1, .200, .165)],
    "cau": [(0, .060, .060), (.08, .150, .150), (.25, .235, .225), (.5, .275, .262), (.75, .235, .225), (.92, .150, .150), (1, .060, .060)],
    "chuong": [(0, .235, .235), (.06, .245, .245), (.16, .205, .205), (.45, .172, .172), (.75, .155, .155), (.92, .110, .110), (1, .050, .050)],
    "chai": [(0, .135, .135), (.05, .150, .150), (.60, .150, .150), (.78, .085, .085), (.88, .058, .058), (1, .060, .060)],
}


def tao(mota):
    c = {**MAC_DINH, **{k: v for k, v in mota.items() if k in MAC_DINH}}
    if not c["than"] and c["hinh"] not in HINH:
        raise ValueError(f"hinh {c['hinh']!r}: chọn một trong {', '.join(HINH)} hoặc tự cho 'than'")
    H, ng = c["cao"], c["ngang"]
    prof = c["than"] or HINH[c["hinh"]]
    y0, hc = c["chan"] * H, c["chan"] * H / 0.485            # đáy thân; hc = chiều cao "người" tương ứng với đôi chân này
    L = H - y0
    than_ = tien([(y0 + a * L, b * H * ng, d * H * ng, 0.0) for a, b, d in prof], 0.022 * H)
    if c["hinh"] == "hop":                                    # hộp: tiết diện vuông bo góc thay cho bầu dục
        rx, rz = prof[1][1] * H * ng, prof[1][2] * H * ng
        than_ = sdf.round_box(_v(0, y0 + L / 2, 0), (rx, L / 2, rz), 0.05 * H)
    y_vai, y_tay = y0 + 0.30 * L, y0 + 0.30 * L
    xs = np.linspace(0, 0.5 * H, 500)
    ban_kinh = lambda y, h: float(xs[np.argmax(than_(_v(0, y, 0) + xs[:, None] * np.asarray(h, float)) > 0)])
    x_vai = ban_kinh(y_tay, (1, 0, 0)) + 0.012 * H
    cam, hh = c["mat"][0] * H, (c["mat"][1] - c["mat"][0]) * H
    r_mat = ban_kinh(cam + 0.45 * hh, (1, 0, 0))
    canh, cang, bt, goc = 0.195 * H, 0.185 * H, 0.084 * H, np.radians(40.0)
    x_chan = max(0.050 * H, 0.42 * ban_kinh(y0 + 0.06 * L, (1, 0, 0)))
    y_goi, y_mc = 0.262 * hc, 0.046 * hc
    X = {"hips": (None, _v(0, y0 + 0.04 * L, 0)), "spine": ("hips", _v(0, y0 + 0.16 * L, 0)), "spine2": ("spine", _v(0, y0 + 0.28 * L, 0)), "chest": ("spine2", _v(0, y0 + 0.38 * L, 0)),
         "neck": ("chest", _v(0, y0 + 0.50 * L, 0)), "head": ("neck", _v(0, y0 + 0.58 * L, 0))}
    tay, ngon = {}, {}
    for s, k in BEN.items():
        a, d, p = _v(k * x_vai, y_tay, 0), _v(k * np.sin(goc), -np.cos(goc), 0), _v(-k * np.cos(goc), -np.sin(goc), 0)
        kh, w = a + canh * d, a + (canh + cang) * d
        tay[s] = (a, kh, w, d, p)
        X[f"{s}_clav"], X[f"{s}_upperarm"] = ("spine2", a - _v(k * 0.02 * H, 0, 0)), (f"{s}_clav", a)
        X[f"{s}_forearm"], X[f"{s}_twist"], X[f"{s}_hand"] = (f"{s}_upperarm", kh), (f"{s}_forearm", kh + 0.55 * cang * d), (f"{s}_twist", w)
        X[f"{s}_thigh"], X[f"{s}_shin"] = ("hips", _v(k * x_chan, y0, 0)), (f"{s}_thigh", _v(k * x_chan, y_goi, 0.004 * hc))
        X[f"{s}_foot"], X[f"{s}_toe"] = (f"{s}_shin", _v(k * x_chan, y_mc, -0.006 * hc)), (f"{s}_foot", _v(k * x_chan, 0.016 * hc, 0.058 * hc))
        for i, n in enumerate(NGON):
            ngon[s, n] = (w + 0.80 * bt * d + (0.42 - 0.28 * i) * bt * TRUOC, _dv(d + (0.13 - 0.085 * i) * TRUOC), bt * (.66, .72, .66, .54)[i], bt * .165)
        ngon[s, "thumb"] = (w + 0.26 * bt * d + 0.36 * bt * TRUOC, _dv(0.62 * d + 0.70 * TRUOC + 0.28 * p), bt * .70, bt * .18)
        for n in (*NGON, "thumb"):
            g, h, l_, _ = ngon[s, n]
            X[f"{s}_{n}"], X[f"{s}_{n}2"] = (f"{s}_hand", g), (f"{s}_{n}", g + 0.52 * l_ * h)
    dt = {b: v[1] for b, v in X.items()}
    doan = {"hips": (_v(0, y0, 0), dt["spine"]), "spine": (dt["spine"], dt["spine2"]), "spine2": (dt["spine2"], dt["chest"]), "chest": (dt["chest"], dt["neck"]), "neck": (dt["neck"], dt["head"]), "head": (dt["head"], _v(0, H, 0))}
    P = {}
    W = _Xuong(doan)(["hips", "spine", "spine2", "chest", "neck", "head"], 0.05 * H)
    than_nhanh = luoi(than_, 0.0075)
    P["dau"] = Part(than_nhanh, None, "da_mat", step=0.0072, weights=W)
    if c["phu"] and c["hinh"] == "dot_tre":                  # hai vành mắt tre, miệng ống sáng màu, nhánh lá
        for i, y in enumerate((y0 + 0.075 * L, y0 + 0.925 * L)):
            r = ban_kinh(y, (1, 0, 0))
            P[f"vanh{i}"] = Part(sdf.torus((0, y, 0), r + 0.001, 0.0085 * H), None, "vien", step=0.0045, weights=W)
        P["mieng_ong"] = Part(sdf.cylinder(_v(0, H - 0.012 * H, 0), _v(0, H + 0.006 * H, 0), 0.118 * H * ng, 0.004), "head", "ruot", step=0.005)
        g = _v(0.10 * H * ng, H - 0.03 * H, 0)
        P["canh_la"] = Part(sdf.round_cone(g, g + _v(0.05, 0.13, 0) * H, 0.010 * H, 0.006 * H), "head", "vien", step=0.004)
        la = None
        for a_, goc_ in ((0.55, 15), (1.0, 62), (1.0, -8)):
            tam = g + _v(0.05, 0.13, 0) * H * a_
            h = _v(np.sin(np.radians(goc_)), np.cos(np.radians(goc_)), 0)
            f = sdf.frame(sdf.ellipsoid((0, 0, 0), (0.075 * H, 0.0060 * H, 0.022 * H)), tam + 0.070 * H * h, h, _v(0, 0, 1))
            la = f if la is None else sdf.union(la, f)
        P["la"] = Part(la, "head", "la", step=0.0042)
    if c["phu"] and c["hinh"] == "hop":                      # ruy băng chữ thập và nơ
        rx, rz = prof[1][1] * H * ng, prof[1][2] * H * ng
        P["bang"] = Part(sdf.intersection(sdf.difference(sdf.offset(than_, 0.005), sdf.offset(than_, -0.004)), sdf.box(_v(0, H, 0), (0.5 * H, 0.10 * H, 0.030 * H))), None, "dai", step=0.0045, weights=W)
        no = None
        for k in (1, -1):
            f = sdf.rotate(sdf.torus(_v(k * 0.055 * H, H + 0.040 * H, 0), 0.040 * H, 0.013 * H, (0, 0, 1)), (0, 0, k * 25), _v(0, H, 0))
            no = f if no is None else sdf.union(no, f)
        P["no"] = Part(sdf.union(no, sdf.ellipsoid(_v(0, H + 0.015 * H, 0), (0.024 * H, 0.022 * H, 0.022 * H))), "head", "dai", step=0.0045)
    if c["phu"] and c["hinh"] == "chuong":
        P["quai"] = Part(sdf.torus(_v(0, H + 0.030 * H, 0), 0.040 * H, 0.013 * H, (0, 0, 1)), "head", "vien", step=0.0045)
        P["vien_mieng"] = Part(sdf.torus((0, y0 + 0.05 * L, 0), ban_kinh(y0 + 0.05 * L, (1, 0, 0)), 0.012 * H), None, "vien", step=0.005, weights=W)
    for s, k in BEN.items():
        a, kh, w, d, p = tay[s]
        dd = {f"{s}_upperarm": (a, kh), f"{s}_forearm": (kh, dt[f"{s}_twist"]), f"{s}_twist": (dt[f"{s}_twist"], w - 0.1 * bt * d), f"{s}_hand": (w + 0.1 * bt * d, w + 0.8 * bt * d)}
        r = 0.0150 * H
        P[f"{s}_tay"] = Part(sdf.capsule(a - _v(k * 0.022 * H, 0, 0), w + 0.05 * bt * d, r), None, "chi", step=0.0045, weights=_Xuong(dd)([f"{s}_upperarm", f"{s}_forearm", f"{s}_twist"], 0.018))
        ban = sdf.frame(sdf.round_box((0, 0, 0), (0.50 * bt, 0.21 * bt, 0.50 * bt), 0.20 * bt), w + 0.42 * bt * d, d, p)
        for n in (*NGON, "thumb"):
            g, h, l_, rn = ngon[s, n]
            dd[f"{s}_{n}"], dd[f"{s}_{n}2"] = (g + 0.04 * l_ * h, g + 0.50 * l_ * h), (g + 0.54 * l_ * h, g + l_ * h)
            ban = sdf.smooth_union(ban, sdf.capsule(g - 0.2 * bt * h, g + (l_ - rn) * h, rn), 0.05 * bt)
        P[f"{s}_ban_tay"] = Part(ban, None, "gang", step=bt / 24, weights=_Xuong(dd)([f"{s}_twist", f"{s}_hand"] + [f"{s}_{n}{j}" for n in (*NGON, "thumb") for j in ("", "2")], 0.0085))
        x = k * x_chan
        dc = {f"{s}_thigh": (dt[f"{s}_thigh"], dt[f"{s}_shin"]), f"{s}_shin": (dt[f"{s}_shin"], dt[f"{s}_foot"]), f"{s}_foot": (dt[f"{s}_foot"], dt[f"{s}_toe"]), f"{s}_toe": (dt[f"{s}_toe"], dt[f"{s}_toe"] + _v(0, 0, 0.04 * hc))}
        wl = _Xuong(dc)
        P[f"{s}_chan"] = Part(sdf.capsule(_v(x, y0 + 0.03 * H, 0), dt[f"{s}_foot"], r * 1.08), None, "chi", step=0.0045, weights=wl([f"{s}_thigh", f"{s}_shin"], 0.016))
        gi = sdf.smooth_union(sdf.ellipsoid(_v(x, 0.040 * hc, -0.010 * hc), (0.052 * hc, 0.045 * hc, 0.050 * hc)), sdf.ellipsoid(_v(x + k * 0.006 * hc, 0.032 * hc, 0.068 * hc), (0.060 * hc, 0.040 * hc, 0.070 * hc)), 0.03 * hc)
        P[f"{s}_giay"] = Part(sdf.intersection(gi, sdf.box(_v(x, 0.1 * hc, 0), (0.3 * hc, 0.1 * hc, 0.3 * hc))), None, "giay", step=0.0045, weights=wl([f"{s}_foot", f"{s}_toe"], 0.012))
    for p_ in P.values():
        if p_.step and float((p_.sdf.hi - p_.sdf.lo).max()) / p_.step > 60 and p_ is not P["dau"]:
            p_.sdf = nhanh(p_.sdf, p_.step * 3.5)
    m = types.ModuleType("nv_" + c["ten"])
    m.NAME, m.PARTS, m.POSES, m.MATERIALS, m.COLLIDE = c["ten"], P, {}, c["mau"], []
    m.BONES = {b: (cha, tuple(float(v) for v in d_)) for b, (cha, d_) in X.items()}
    m.LANDMARKS = {"dinh_dau": (0, H, 0), "mat": (0, cam + 0.45 * hh, r_mat)}
    cat = [[round(float(y), 4), round(ban_kinh(y, (1, 0, 0)), 4), round(ban_kinh(y, (0, 0, 1)), 4), round(ban_kinh(y, (0, 0, -1)), 4)] for y in np.linspace(y0 + 0.004, H - 0.004, 26)]
    m.META = dict(vat=True, moc=[0, c["chan"], y_vai / H, c["mat"][0] + 0.02, 1], cao=H, hc=hc, hh=hh, cam=cam, rx=r_mat, rz=r_mat, tam=[0.0, cam + 0.45 * hh, 0.0], y_vai=y_vai, x_vai=x_vai, y_hong=y0, x_chan=x_chan, y_goi=y_goi, y_mat_ca=y_mc,
                  canh=canh, cang=cang, bt=bt, bung=0, ngang=ng, ao_dai=0, day=0, chan_than=cat, lo_xo=[])
    return m
