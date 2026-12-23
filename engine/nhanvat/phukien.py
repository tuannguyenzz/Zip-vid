"""Phụ kiện. Mỗi hàm thêm khối (và xương phụ nếu cần đung đưa) vào nhân vật: ham(P, n, opt).

n là ngữ cảnh do nguoi.tao() đưa: H chiều cao, hh chiều cao đầu, ao mặt áo, X xương, W bộ trọng số... Phụ kiện đeo
trên người luôn đặt cách mặt áo một khe nhỏ, để không ăn vào áo khi cử động.
"""
import numpy as np

from moodreel.model3d import sdf
from moodreel.model3d.build import Part

from .nguoi import _dv, _v, _Xuong, lop, tien


def khan_ran(P, n, o):
    """Khăn rằn quấn cổ: vòng khăn hai lớp, nút bên trái, hai đuôi có xương riêng (khan1, khan2)."""
    H, y = n["H"], n["y_co"]
    vong = tien([(y - 0.022 * H, 0.060 * H, 0.056 * H, -0.004 * H), (y - 0.006 * H, 0.064 * H, 0.060 * H, -0.004 * H), (y + 0.013 * H, 0.057 * H, 0.054 * H, -0.006 * H), (y + 0.027 * H, 0.052 * H, 0.050 * H, -0.008 * H)], 0.008)
    P["khan"] = Part(vong, None, "khan", step=0.0062, weights=n["W"](["chest", "neck"], 0.05))
    nut = _v(0.034 * H, y - 0.014 * H, 0.062 * H)
    P["nut_khan"] = Part(sdf.ellipsoid(nut, (0.017 * H, 0.015 * H, 0.014 * H)), "chest", "khan", step=0.0045)
    truoc = _v(0.036 * H, y - 0.10 * H, 0)
    # tìm mặt áo phía trước để đuôi khăn nằm ngoài áo
    def mat_ao(x, yy):
        zz = np.linspace(0, 0.30 * H, 200)
        d = n["ao"](np.column_stack([np.full(200, x), np.full(200, yy), zz]))
        return float(zz[np.argmax(d > 0)]) if np.any(d > 0) else 0.1 * H
    a = nut + _v(0.002 * H, -0.006 * H, 0.004 * H)
    b = _v(0.040 * H, y - 0.085 * H, mat_ao(0.040 * H, y - 0.085 * H) + 0.013 * H)
    c = _v(0.046 * H, y - 0.165 * H, mat_ao(0.046 * H, y - 0.165 * H) + 0.013 * H)
    n["X"]["khan1"], n["X"]["khan2"] = ("chest", a), ("khan1", b)
    n["doan"]["khan1"], n["doan"]["khan2"] = (a, b), (b, c)

    def dai(p, q, rong):
        h = _dv(q - p)
        return sdf.frame(sdf.round_box((0, 0, 0), (np.linalg.norm(q - p) / 2 + 0.004, rong, 0.0055), 0.005), (p + q) / 2, h, _v(1, 0, 0))
    P["duoi_khan"] = Part(sdf.smooth_union(dai(a, b, 0.019 * H), dai(b, c, 0.0225 * H), 0.008), None, "khan", step=0.0045, weights=_Xuong(n["doan"])(["khan1", "khan2"], 0.014))


def non_la(P, n, o):
    """Nón lá đeo sau lưng, nghiêng theo lưng, cách áo một khe."""
    H = n["H"]
    y = n["y_vai"] - 0.075 * H
    zz = -np.linspace(0, 0.35 * H, 240)
    d = n["ao"](np.column_stack([np.zeros(240), np.full(240, y), zz]))
    z = float(zz[np.argmax(d > 0)]) - 0.030 * H
    R, cao, day = 0.150 * H, 0.105 * H, 0.0045

    def fn(Q):                                                # nón: trục +y là chóp
        r = np.sqrt(Q[:, 0] ** 2 + Q[:, 2] ** 2)
        L = np.hypot(R, cao)
        ngoai = (r * cao + Q[:, 1] * R - R * cao) / L
        trong = (r * cao + (Q[:, 1] + 2.4 * day) * R - R * cao) / L
        return np.maximum(np.maximum(ngoai, -trong), -Q[:, 1]) - 0.0022
    non = sdf.Field(fn, (-R - 0.01, -0.01, -R - 0.01), (R + 0.01, cao + 0.01, R + 0.01))
    huong = _dv(_v(0, 0.16, -1))
    M = np.column_stack([_v(1, 0, 0), huong, np.cross(_v(1, 0, 0), huong)])
    tam = _v(0, y, z)
    P["non"] = Part(sdf.place(non, tam, M), "chest", "non", step=0.0062)
    vanh = sdf.place(sdf.torus((0, 0.001, 0), R, 0.0042), tam, M)
    for t in (0.66, 0.36):
        vanh = sdf.union(vanh, sdf.place(sdf.torus((0, cao * (1 - t) + 0.001, 0), R * t, 0.0026), tam, M))
    P["non_vanh"] = Part(vanh, "chest", "non_vanh", step=0.0036)


def the(P, n, o):
    """Thẻ nhân viên: dây đeo ôm cổ và thẻ treo trước ngực (xương the, đung đưa)."""
    H = n["H"]
    y = n["y_vai"] - 0.105 * H
    zz = np.linspace(0, 0.35 * H, 240)
    d = n["ao"](np.column_stack([np.full(240, -0.022 * H), np.full(240, y), zz]))
    z = float(zz[np.argmax(d > 0)]) + 0.012 * H
    tam, dinh = _v(-0.022 * H, y, z), _v(-0.022 * H, y + 0.034 * H, z)
    n["X"]["the"] = ("chest", dinh)
    n["doan"]["the"] = (dinh, tam)
    P["the"] = Part(sdf.round_box(tam, (0.0185 * H, 0.025 * H, 0.0028), 0.0026), "the", "the", step=0.0028)
    P["the_dau"] = Part(sdf.round_box(tam + _v(0, 0.0175 * H, 0.0012), (0.0186 * H, 0.0068 * H, 0.0030), 0.0024), "the", "day", step=0.0028)
    P["the_anh"] = Part(sdf.round_box(tam + _v(-0.0075 * H, -0.004 * H, 0.0014), (0.0068 * H, 0.0092 * H, 0.0028), 0.0020), "the", "da", step=0.0024)
    for i in range(2):
        P[f"the_chu{i}"] = Part(sdf.round_box(tam + _v(0.0075 * H, (0.001 - 0.0085 * i) * H, 0.0014), (0.0065 * H, 0.0016 * H, 0.0026), 0.0014), "the", "ink", step=0.0018)
    wa, day = n["w_ao"], None
    for k in (1, -1):
        p, q = _v(k * 0.052 * H, n["y_co"] + 0.0 * H, 0), dinh * _v(1, 1, 0)
        tam_ = (p + q) / 2
        h = _dv(q - p)
        dai = sdf.frame(sdf.box((0, 0, 0), (np.linalg.norm(q - p) / 2 + 0.004, 0.0042 * H, 0.30)), tam_ + _v(0, 0, 0.30), h, _dv(_v(-h[1], h[0], 0)))
        day = dai if day is None else sdf.union(day, dai)
    P["day_the"] = Part(lop(n["ao"], 0.0055, day), None, "day", step=0.0036, weights=wa)


def khan_xep(P, n, o):
    """Khăn xếp: vành khăn nhiều nếp, đỉnh phẳng."""
    hh, C, rx, rz, cam = n["hh"], n["C"], n["rx"], n["rz"], n["cam"]
    nep = None
    for i in range(4):
        y = cam + (0.735 + 0.062 * i) * hh
        r = 1.10 - 0.022 * i
        f = sdf.place(_vong(rx * r, rz * r, 0.041 * hh), (0, y, -0.02 * hh), (-7, 0, 0))
        nep = f if nep is None else sdf.smooth_union(nep, f, 0.010 * hh)
    P["khan_xep"] = Part(nep, "head", "khan_dau", step=hh / 60)


def _vong(a, b, r):
    """Vành bầu dục bán trục a (x), b (z), ống r."""
    def fn(Q):
        q = np.sqrt((Q[:, 0] / a) ** 2 + (Q[:, 2] / b) ** 2)
        g = np.sqrt((Q[:, 0] / a ** 2) ** 2 + (Q[:, 2] / b ** 2) ** 2)
        d = np.where(q > 1e-6, (q - 1) * q / np.maximum(g, 1e-9), -min(a, b))
        return np.sqrt(d * d + Q[:, 1] ** 2) - r
    return sdf.Field(fn, (-a - r, -r, -b - r), (a + r, r, b + r))


def khan_van(P, n, o):
    """Khăn vấn của phụ nữ: một vành nhung quấn quanh đầu, ngả ra sau, có vân xoắn."""
    hh, rx, rz, cam = n["hh"], n["rx"], n["rz"], n["cam"]
    P["khan_van"] = Part(sdf.place(_vong(rx * 1.03, rz * 1.05, 0.062 * hh), (0, cam + 0.79 * hh, -0.03 * hh), (-17, 0, 0)), "head", "khan_dau", step=hh / 55)


def dai_cheo(P, n, o):
    """Dải băng chéo từ vai phải xuống hông trái, ôm theo bụng."""
    H = n["H"]
    a, b = _v(-0.066 * H, n["y_vai"] + 0.045 * H, 0), _v(0.175 * H * max(1, n["ng"]), n["y_hong"] - 0.010 * H, 0)
    h = _dv(b - a)
    hop = sdf.frame(sdf.box((0, 0, 0), (np.linalg.norm(b - a) / 2 + 0.012 * H, o.get("rong", 0.021) * H, 0.5 * H)), (a + b) / 2, h, _v(-h[1], h[0], 0))
    P["dai"] = Part(lop(n["ao"], 0.009, hop), None, "dai", step=0.0042, weights=n["w_ao"])


def that_lung(P, n, o):
    """Thắt lưng lụa có hai dải rủ phía trước bên trái (xương lung1, lung2)."""
    H, y = n["H"], n["y_hong"] + 0.30 * n["T"]
    P["lung"] = Part(lop(n["ao"], 0.008, sdf.box(_v(0, y, 0), (0.5 * H, 0.017 * H, 0.5 * H))), None, "lung", step=0.0055, weights=n["w_ao"])
    zz = np.linspace(0, 0.3 * H, 240)
    for i, (x, dai) in enumerate(((0.030, 0.17), (0.052, 0.13))):
        def z(yy):
            d = n["ao"](np.column_stack([np.full(240, x * H), np.full(240, yy), zz]))
            return float(zz[np.argmax(d > 0)]) + (0.014 + 0.006 * i) * H
        a, b = _v(x * H, y, z(y)), _v((x + 0.006) * H, y - dai * H, z(y - 0.05 * H) + 0.010 * H)
        ten = f"lung{i + 1}"
        n["X"][ten] = ("hips", a)
        n["doan"][ten] = (a, b)
        P[f"dai_lung{i}"] = Part(sdf.frame(sdf.round_box((0, 0, 0), (np.linalg.norm(b - a) / 2, 0.0125 * H, 0.0045), 0.004), (a + b) / 2, _dv(b - a), _v(1, 0, 0)), ten, "lung" if i == 0 else "lung_phu", step=0.0042)


def ria(P, n, o):
    """Ria mép hai chùm."""
    hh, cam, rz = n["hh"], n["cam"], n["rz"]
    f = None
    for k in (1, -1):
        g = sdf.smooth_union(sdf.round_cone(_v(k * 0.012 * hh, cam + 0.315 * hh, rz * 0.905), _v(k * 0.085 * hh, cam + 0.300 * hh, rz * 0.87), 0.021 * hh, 0.024 * hh),
                             sdf.round_cone(_v(k * 0.085 * hh, cam + 0.300 * hh, rz * 0.87), _v(k * 0.165 * hh, cam + 0.350 * hh, rz * 0.79), 0.024 * hh, 0.005 * hh), 0.01 * hh)
        f = g if f is None else sdf.union(f, g)
    P["ria"] = Part(f, "head", "rau", step=hh / 85)
    if o.get("chom", True):
        P["chom_rau"] = Part(sdf.round_cone(_v(0, cam + 0.055 * hh, rz * 0.66), _v(0, cam - 0.075 * hh, rz * 0.70), 0.036 * hh, 0.007 * hh), "head", "rau", step=hh / 80)


def rau(P, n, o):
    """Râu dài trắng của ông Bụt, có xương rau1."""
    hh, cam, rz = n["hh"], n["cam"], n["rz"]
    a, b = _v(0, cam + 0.10 * hh, rz * 0.66), _v(0, cam - 0.55 * hh, rz * 0.92)
    n["X"]["rau1"] = ("head", a)
    n["doan"]["rau1"] = (a, b)
    f = sdf.smooth_union(sdf.ellipsoid(_v(0, cam + 0.11 * hh, rz * 0.62), (0.20 * hh, 0.13 * hh, 0.13 * hh)), sdf.round_cone(a, b, 0.13 * hh, 0.015 * hh), 0.06 * hh)
    P["rau"] = Part(f, None, "rau", step=hh / 60, weights=_Xuong(n["doan"])(["head", "rau1"], 0.03))
    ria(P, n, {"chom": False})


def kinh(P, n, o):
    """Kính gọng tròn."""
    hh, cam, rx, rz = n["hh"], n["cam"], n["rx"], n["rz"]
    f = None
    for k in (1, -1):
        c = _v(k * 0.165 * hh, cam + 0.465 * hh, rz * 0.98)
        g = sdf.rotate(sdf.torus(c, 0.098 * hh, 0.0095 * hh, (0, 0, 1)), (0, k * 14, 0), c)
        g = sdf.union(g, sdf.capsule(c + _v(k * 0.10 * hh, 0.012 * hh, -0.02 * hh), _v(k * rx * 1.02, cam + 0.47 * hh, -0.02 * hh), 0.0085 * hh))
        f = g if f is None else sdf.union(f, g)
    f = sdf.union(f, sdf.capsule(_v(-0.068 * hh, cam + 0.475 * hh, rz * 1.0), _v(0.068 * hh, cam + 0.475 * hh, rz * 1.0), 0.0085 * hh))
    P["kinh"] = Part(f, "head", "ink", step=hh / 110)


def tu_than(P, n, o):
    """Áo tứ thân: hai tà mở phía trước, trên lộ yếm, dưới lộ váy; mép tà có nẹp. Đi cùng that_lung."""
    H, y_eo, duoi = n["H"], n["y_hong"] + 0.30 * n["T"], n["duoi"]
    y_cao = n["y_vai"] + 0.030 * H

    def rong(Y):
        t, u = np.clip((Y - y_eo) / (y_cao - y_eo), 0, 1), np.clip((y_eo - Y) / (y_eo - duoi), 0, 1)
        return (0.010 + 0.040 * t ** 0.85 + 0.050 * u) * H

    def vung(kieu, tren):
        def fn(Q):
            d = np.abs(Q[:, 0]) - rong(Q[:, 1])
            d = (np.abs(d + 0.001 * H) - 0.0062 * H if kieu == "nep" else d) * 0.92
            return np.maximum(np.maximum(d, 0.01 - Q[:, 2]), (y_eo - Q[:, 1]) if tren else (Q[:, 1] - y_eo))
        lo, hi = (y_eo, y_cao + 0.05 * H) if tren else (duoi - 0.01, y_eo)
        return sdf.Field(fn, (-0.075 * H, lo, 0.01), (0.075 * H, hi, 0.4 * H))
    for ten, tren, ml in (("yem", True, "yem"), ("vay_trong", False, "vay")):
        P[ten] = Part(lop(n["ao"], 0.0050, vung("trong", tren)), None, ml, step=0.0036, weights=n["w_ao"])
        P["nep_" + ten] = Part(lop(n["ao"], 0.0085, vung("nep", tren)), None, "ao_vien", step=0.0036, weights=n["w_ao"])
