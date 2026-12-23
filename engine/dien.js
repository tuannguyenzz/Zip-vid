// Diễn xuất: biến danh sách sự kiện của một nhân vật trong một cảnh thành hàm thuần theo thời gian:
//   dang(t) -> tư thế (dang.js), mat(t) -> trạng thái mặt (mat.js), cho(t) -> [x, z] để máy quay theo.
// Sự kiện: { luc, nv, lam: 'di'|'chay'|'quay'|<cử chỉ>, toi, nhanh, dai } · { luc, nv, mat: 'vui' } · { luc, nv, nhin: 'ten'|[x,z]|'may'|null }
import * as D from './dang.js';
import { CAM_XUC, TRUNG_TINH } from './mat.js';
const { PI, atan2, hypot, sin, cos, abs, floor, max, min } = Math, DO = 180 / PI;
export const goc_ngan = (a) => ((a + 180) % 360 + 360) % 360 - 180;
const hash = (n) => { const s = sin(n * 127.1 + 7.7) * 43758.5453; return s - floor(s); };

export class Dien {
  // o: { ten, H (chiều cao), x, z, huong, viec: [sự kiện đã đổi mốc ra giây], thoai: [{tu, den, mo:[...], cam}], ai: (ten) => Dien, pha }
  constructor(o) { Object.assign(this, o); this._chuyen_dong(); }
  _chuyen_dong() { // nối các đoạn di chuyển và quay thành một dãy không chồng nhau
    this.doan = []; let x = this.x, z = this.z, h = this.huong ?? 0, ban = 0; const H = this.H;
    for (const v of this.viec.filter((v) => ['di', 'chay', 'quay'].includes(v.lam)).sort((a, b) => a.t - b.t)) {
      let t = max(v.t, ban);
      if (v.lam === 'quay') { let den = typeof v.toi === 'number' ? v.toi : this._huong_toi(v.toi, x, z, t); const g = goc_ngan(den - h); if (abs(g) < 2) continue; const d = v.dai ?? 0.42 + abs(g) / 300; this.doan.push({ k: 'quay', t0: t, t1: t + d, x, z, h0: h, h1: h + g }); h += g; ban = t + d * 0.92; continue; }
      const [tx, tz] = Array.isArray(v.toi) ? v.toi : [v.toi, z], L = hypot(tx - x, tz - z); if (L < 0.02) continue;
      const den = atan2(tx - x, tz - z) * DO, g = goc_ngan(den - h); if (abs(g) > 12) { const d = 0.36 + abs(g) / 340; this.doan.push({ k: 'quay', t0: t, t1: t + d, x, z, h0: h, h1: h + g }); t += d * 0.62; } h += g;
      const chay = v.lam === 'chay', chu = (chay ? D.quang_chay() : D.quang(v.sai)) * (this.Hc || H), nhip = (chay ? 1.45 : 0.98) * (v.nhanh ?? 1), d = max(L / (chu * nhip), 0.35), n = max(0.5, Math.round((L / chu) * 2) / 2); // số chu kỳ chẵn nửa bước để dừng khép chân
      this.doan.push({ k: chay ? 'chay' : 'di', t0: t, t1: t + d, x, z, tx, tz, h1: h, n, sai: ((L / (n * (this.Hc || H))) * (chay ? 0.40 / 1.95 : D.DI.tru / 2)), kieu: v.kieu || {} }); x = tx; z = tz; ban = t + d;
    }
  }
  _huong_toi(toi, x, z, t) { if (toi === 'may' || toi == null) return 0; const p = Array.isArray(toi) ? toi : this.ai(toi).cho(t); return atan2(p[0] - x, p[1] - z) * DO; }
  cho(t) { let x = this.x, z = this.z; for (const d of this.doan) { if (t < d.t0) break; if (d.k === 'quay') continue; const u = min(1, (t - d.t0) / (d.t1 - d.t0)); x = d.x + (d.tx - d.x) * u; z = d.z + (d.tz - d.z) * u; } return [x, z]; }
  huong_luc(t) { let h = this.huong ?? 0; for (const d of this.doan) { if (t < d.t0) break; h = d.k === 'quay' ? (t < d.t1 ? D.quay(t - d.t0, d.t1 - d.t0, d.h0, d.h1).xoay : d.h1) : d.h1; } return h; }

  dang(t) {
    let p = D.tho(D.DUNG(), t, 1, this.pha); const [x, z] = this.cho(t); let h = this.huong ?? 0, dang_quay = null, di = 0;
    for (const d of this.doan) {
      if (t < d.t0 - 0.16) break;
      if (d.k === 'quay') { if (t >= d.t0) { if (t < d.t1) dang_quay = D.quay(t - d.t0, d.t1 - d.t0, d.h0, d.h1); h = t < d.t1 ? dang_quay.xoay : d.h1; } continue; }
      if (t >= d.t0) h = dang_quay ? h : d.h1;
      const k = min(D.doan(t, d.t0 - 0.16, d.t0 + 0.14), 1 - D.doan(t, d.t1 - 0.12, d.t1 + 0.22)); if (k <= 0) continue;
      const u = min(1, max(0, (t - d.t0) / (d.t1 - d.t0))), pha = 0.31 + u * d.n; di = max(di, k); p = D.tron(p, d.k === 'chay' ? D.chay(pha, { sai: d.sai }) : D.di(pha, { sai: d.sai, ...d.kieu }), k);
    }
    p.goc.x = x; p.goc.z = z; if (dang_quay) p = D.ap_quay(p, dang_quay); else p.goc.xoay = h;
    // tay nói chuyện tự động khi có lời mà không được giao cử chỉ
    let ban_tay = false; for (const v of this.viec) if (D.CU_CHI[v.lam] && t >= v.t && t < v.t + v.dai) ban_tay = true;
    for (const c of this.thoai) { const L = c.den - c.tu; if (t > c.tu - 0.12 && t < c.den + 0.3) { if (!ban_tay && di < 0.3 && L > 0.8) p = D.cu_chi(p, 'noi', t - c.tu + 0.12, L + 0.42); const a = this._to(c, t); p.dau.gap += 3.4 * a - 1; p.lung.gap += 1.2 * a; p.hong.len += 0.0025 * a; } }
    for (const v of this.viec) if (D.CU_CHI[v.lam]) p = D.cu_chi(p, this.vat && v.lam === 'khoanh_tay' ? 'chong_nanh' : v.lam, t - v.t, v.dai, v);
    // nhìn: đầu quay về phía mục tiêu, lưng theo một phần
    const n = this._nhin(t); if (n) { const g = goc_ngan(n.goc - p.goc.xoay - p.lung.xoay), kg = D.kep(g, -68, 68) * n.k * (dang_quay ? 0.35 : 1); p.dau.xoay += kg * 0.80; p.lung.xoay += kg * 0.18; p.dau.gap += n.len * n.k; }
    if (this.vat) { // đồ vật có mặt vẽ trên thân: quay ngang quá thì tự hé về phía khán giả để luôn thấy mặt
      const q = goc_ngan(p.goc.xoay + p.lung.xoay * 0.8 + p.dau.xoay), du = abs(q) < 140 ? max(0, abs(q) - 40) * Math.sign(q) : 0; p.lung.xoay -= D.kep(du * 0.45, -30, 30) / 0.8; p.dau.xoay -= D.kep(du * 0.55, -45, 45); }
    return p;
  }
  _nhin(t) { // hướng nhìn hiện tại, chuyển mềm giữa hai mục tiêu
    const ds = this.viec.filter((v) => 'nhin' in v && v.t <= t); if (!ds.length) return null; const v = ds.at(-1), tr = ds.at(-2), k = D.doan(t, v.t, v.t + 0.34), [x, z] = this.cho(t);
    const g = (w) => (w && w.nhin != null ? { goc: this._huong_toi(w.nhin, x, z, t), k: 1, len: w.nhin === 'may' || Array.isArray(w.nhin) ? 0 : D.kep((this.H - this.ai(w.nhin).H) * 16, -10, 10) } : { goc: this.huong_luc(t), k: 0, len: 0 });
    const a = g(tr), b = g(v); return { goc: a.goc + goc_ngan(b.goc - a.goc) * k, k: a.k + (b.k - a.k) * k, len: a.len + (b.len - a.len) * k };
  }
  _to(c, t) { if (!c.mo || !c.mo.length) return t > c.tu && t < c.den ? 0.35 + 0.35 * abs(sin((t - c.tu) * 14)) : 0; const i = (t - c.tu) * 24, j = floor(i); if (j < 0 || j >= c.mo.length) return 0; const a = c.mo[j], b = c.mo[min(j + 1, c.mo.length - 1)]; return a + (b - a) * (i - j); }
  mat(t) {
    const ds = this.viec.filter((v) => v.mat).sort((a, b) => a.t - b.t); const lay = (v) => ({ ...TRUNG_TINH, to: 0, ...(v ? CAM_XUC[v.mat] || {} : CAM_XUC[this.mat0] || {}) });
    let i = -1; ds.forEach((v, j) => { if (v.t <= t) i = j; }); const b = lay(ds[i]), a = lay(ds[i - 1]), k = i < 0 ? 1 : D.doan(t, ds[i].t, ds[i].t + 0.17), s = {};
    for (const x in b) s[x] = Array.isArray(b[x]) ? b[x].map((v, j) => D.tl((a[x] || [0, 0])[j], v, k)) : D.tl(a[x] ?? 0, b[x], k); s.vui = b.vui > 0.5 && k > 0.5 ? 1 : 0;
    // chớp mắt không đều nhưng cố định theo thời gian; lúc đổi cảm xúc chớp một cái
    const o = floor((t + this.pha * 3) / 2.6), l = (t + this.pha * 3) - o * 2.6 - hash(o + this.pha * 91) * 1.7, ch = l >= 0 && l < 0.17 ? 1 : 0, dc = i >= 0 && t - ds[i].t < 0.09 && t - ds[i].t >= 0 ? 1 : 0; s.nham = max(s.nham, ch, dc);
    const n = this._nhin(t); if (n && n.k > 0.1) { const du = goc_ngan(n.goc - this.huong_luc(t)); s.nhin = [D.kep(s.nhin[0] + D.kep(du / 90, -1, 1) * 0.45, -1, 1), s.nhin[1]]; }
    for (const c of this.thoai) if (t >= c.tu - 0.04 && t < c.den + 0.05) { const m = this._to(c, t), j = min((c.rong || []).length - 1, max(0, floor((t - c.tu) * 24))); s.mo = m < 0.07 ? 0 : 0.10 + 0.80 * m; if (c.rong && j >= 0) s.rong = c.rong[j]; s.vui = s.vui && m < 0.5 ? s.vui : s.vui; }
    return s;
  }
}
