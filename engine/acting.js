// Diễn xuất: biến danh sách sự kiện của một nhân vật trong một cảnh thành hàm thuần theo thời gian:
//   poseAt(t) -> tư thế (poses.js), faceAt(t) -> trạng thái mặt (face.js), positionAt(t) -> [x, z] để máy quay theo.
// Sự kiện: { at, actor, action: 'walk'|'run'|'turn'|<cử chỉ>, to, speed, duration } · { at, actor, emotion: 'happy' } · { at, actor, lookAt: 'tên'|[x,z]|'camera'|null }
import * as D from './poses.js';
import { EMOTIONS, NEUTRAL } from './face.js';
import { blendComic, comicFace, joltAt } from './face-comic.js';
import { RAMP, filterPose, rampProgress, sway } from './fluid.js';
const { PI, atan2, hypot, sin, cos, abs, floor, max, min } = Math, DO = 180 / PI;
export const shortestAngle = (a) => ((a + 180) % 360 + 360) % 360 - 180;
const hash = (n) => { const s = sin(n * 127.1 + 7.7) * 43758.5453; return s - floor(s); };

export class Performer {
  // o: { ten, H (chiều cao), x, z, huong, viec: [sự kiện đã đổi mốc ra giây], thoai: [{start, end, open:[...], wide:[...]}], ai: (ten) => Performer, pha }
  constructor(o) { Object.assign(this, o); this._chuyen_dong(); }
  _chuyen_dong() { // nối các đoạn di chuyển và quay thành một dãy không chồng nhau
    this.segments = []; let x = this.x, z = this.z, h = this.huong ?? 0, ban = 0; const H = this.H;
    for (const v of this.viec.filter((v) => ['walk', 'run', 'turn'].includes(v.action)).sort((a, b) => a.t - b.t)) {
      const gait = { ...this.gait, ...v.gait }, sai = v.stride ?? (gait.natural ? 0.175 : gait.straight ? 0.14 : undefined);
      let t = max(v.t, ban);
      if (v.action === 'turn') { let den = typeof v.to === 'number' ? v.to : this._huong_toi(v.to, x, z, t); const g = shortestAngle(den - h); if (abs(g) < 2) continue; const d = v.duration ?? 0.42 + abs(g) / 300; this.segments.push({ k: 'turn', t0: t, t1: t + d, x, z, h0: h, h1: h + g }); h += g; ban = t + d * 0.92; continue; }
      const [tx, tz] = Array.isArray(v.to) ? v.to : [v.to, z], L = hypot(tx - x, tz - z); if (L < 0.02) continue;
      const den = atan2(tx - x, tz - z) * DO, g = shortestAngle(den - h); if (abs(g) > 12) { const d = 0.36 + abs(g) / 340; this.segments.push({ k: 'turn', t0: t, t1: t + d, x, z, h0: h, h1: h + g }); t += d * 0.62; } h += g;
      const chay = v.action === 'run', chu = (chay ? D.runDistance() : D.walkDistance(sai)) * (this.Hc || H), nhip = (chay ? 1.45 : gait.natural ? 0.88 : 0.98) * (v.speed ?? 1), d = max(L / (chu * nhip), 0.35), n = max(0.5, Math.round((L / chu) * 2) / 2), da = this.fluid && d > 2 * RAMP ? RAMP : 0; // da: giây lấy đà và hãm; số chu kỳ chẵn nửa bước để dừng khép chân
      this.segments.push({ k: chay ? 'run' : 'walk', t0: t, t1: t + d + da, da, x, z, tx, tz, h1: h, n, sai: ((L / (n * (this.Hc || H))) * (chay ? 0.40 / 1.95 : D.WALK.tru / 2)), gait }); x = tx; z = tz; ban = t + d + da;
    }
  }
  _huong_toi(toi, x, z, t) { if (toi === 'camera' || toi == null) return 0; const p = Array.isArray(toi) ? toi : this.ai(toi).positionAt(t); return atan2(p[0] - x, p[1] - z) * DO; }
  positionAt(t) { let x = this.x, z = this.z; for (const d of this.segments) { if (t < d.t0) break; if (d.k === 'turn') continue; const u = rampProgress(t - d.t0, d.t1 - d.t0, d.da); x = d.x + (d.tx - d.x) * u; z = d.z + (d.tz - d.z) * u; } return [x, z]; }
  facingAt(t) { let h = this.huong ?? 0; for (const d of this.segments) { if (t < d.t0) break; h = d.k === 'turn' ? (t < d.t1 ? D.turn(t - d.t0, d.t1 - d.t0, d.h0, d.h1).xoay : d.h1) : d.h1; } return h; }

  poseAt(t) {
    if (!this.fluid) return this._he_dau(this._dang(t), t);
    const p = filterPose((x) => this._nho_dang(x), t, this._di(t)); p.dau.nay = this._nho_dang(t).dau.nay || 0; return this._he_dau(p, t);
  }
  _nho_dang(t) { // các khung liền nhau dùng chung mẫu: chỉ nhớ những mốc rơi đúng lưới 1/60 giây
    const i = Math.round(t * 60); if (abs(t * 60 - i) > 1e-4) return this._dang(t); this._nho ||= new Map(); let p = this._nho.get(i); if (!p) this._nho.set(i, (p = this._dang(t))); return p;
  }
  _di(t) { let di = 0; for (const d of this.segments) if (d.k !== 'turn') di = max(di, min(D.smooth(t, d.t0 - 0.16, d.t0 + 0.2), 1 - D.smooth(t, d.t1 - 0.2, d.t1 + 0.2))); return di; }
  _dang(t) {
    let p = D.breathe(D.standPose(), t, 1, this.pha); const [x, z] = this.positionAt(t); let h = this.huong ?? 0, dang_quay = null, di = 0;
    for (const d of this.segments) {
      if (t < d.t0 - 0.16) break;
      if (d.k === 'turn') { if (t >= d.t0) { if (t < d.t1) dang_quay = D.turn(t - d.t0, d.t1 - d.t0, d.h0, d.h1); h = t < d.t1 ? dang_quay.xoay : d.h1; } continue; }
      if (t >= d.t0) h = dang_quay ? h : d.h1;
      const k = min(D.smooth(t, d.t0 - 0.16, d.t0 + 0.14), 1 - D.smooth(t, d.t1 - 0.12, d.t1 + 0.22)); if (k <= 0) continue;
      const u = rampProgress(t - d.t0, d.t1 - d.t0, d.da), pha = 0.31 + u * d.n; di = max(di, k); p = D.blendPose(p, d.k === 'run' ? D.run(pha, { ...d.gait, stride: d.sai }) : D.walk(pha, { stride: d.sai, ...d.gait }), k);
    }
    if (this.fluid) p = sway(p, t, this.pha, 1 - di);
    p.goc.x = x; p.goc.y += this.y ?? 0; p.goc.z = z; if (dang_quay) p = D.applyTurn(p, dang_quay); else p.goc.xoay = h;
    // tay nói chuyện tự động khi có lời mà không được giao cử chỉ
    let ban_tay = false; for (const v of this.viec) if (D.GESTURES[v.action] && t >= v.t && t < v.t + v.duration) ban_tay = true;
    for (const c of this.thoai) { const L = c.end - c.start; if (t > c.start - 0.12 && t < c.end + 0.3) { if (!ban_tay && di < 0.3 && L > 0.8) p = D.applyGesture(p, 'talk', t - c.start + 0.12, L + 0.42); const a = this._to(c, t); p.dau.gap += 3.4 * a - 1; p.lung.gap += 1.2 * a; p.hong.len += 0.0025 * a; } }
    for (const v of this.viec) if (D.GESTURES[v.action]) p = D.applyGesture(p, this.vat && v.action === 'crossArms' ? 'handsOnHips' : v.action, t - v.t, v.duration, v);
    if (this.comic) { const v = this.viec.filter((v) => v.emotion && v.t <= t).reduce((a, b) => (a && a.t > b.t ? a : b), null); if (v) p.dau.nay = joltAt(comicFace(v.emotion).jolt, t - v.t); }
    // nhìn: đầu quay về phía mục tiêu, lưng theo một phần
    const n = this._nhin(t); if (n) { const g = shortestAngle(n.goc - p.goc.xoay - p.lung.xoay), kg = D.clamp(g, -68, 68) * n.k * (dang_quay ? 0.35 : 1); p.dau.xoay += kg * 0.80; p.lung.xoay += kg * 0.18; p.dau.gap += n.len * n.k; }
    if (this.vat) { // đồ vật có mặt vẽ trên thân: quay ngang quá thì tự hé về phía khán giả để luôn thấy mặt
      const q = shortestAngle(p.goc.xoay + p.lung.xoay * 0.8 + p.dau.xoay), du = abs(q) < 140 ? max(0, abs(q) - 40) * Math.sign(q) : 0; p.lung.xoay -= D.clamp(du * 0.45, -30, 30) / 0.8; p.dau.xoay -= D.clamp(du * 0.55, -45, 45); }
    return p;
  }
  _he_dau(p, t) { const he = this._he(t); p.dau.xoay -= he * 0.78; p.lung.xoay -= he * 0.22; return p; }
  _nhin(t) { // hướng nhìn hiện tại, chuyển mềm giữa hai mục tiêu
    const ds = this.viec.filter((v) => 'lookAt' in v && v.t <= t); if (!ds.length) return null; const v = ds.at(-1), tr = ds.at(-2), k = D.smooth(t, v.t, v.t + 0.34), [x, z] = this.positionAt(t);
    const g = (w) => (w && w.lookAt != null ? { goc: this._huong_toi(w.lookAt, x, z, t), k: 1, len: w.lookAt === 'camera' || Array.isArray(w.lookAt) ? 0 : D.clamp((this.H - this.ai(w.lookAt).H) * 16, -10, 10) } : { goc: this.facingAt(t), k: 0, len: 0 });
    const a = g(tr), b = g(v); return { goc: a.goc + shortestAngle(b.goc - a.goc) * k, k: a.k + (b.k - a.k) * k, len: a.len + (b.len - a.len) * k };
  }
  // mẹo sân khấu của mặt comic: đứng nghiêng thì hé đầu về phía máy (huong_may, độ) để luôn thấy ba phần tư mặt, mắt vẫn liếc người kia
  _he(t) {
    if (!this.comic || this.vat || this.huong_may == null) return 0; const n = this._nhin(t), f = this.facingAt(t), q = shortestAngle(f + (n ? D.clamp(shortestAngle(n.goc - f), -68, 68) * n.k : 0) - this.huong_may);
    return D.clamp(max(0, abs(q) - 32), 0, 40) * Math.sign(q) * (1 - D.smooth(abs(q), 112, 140)) * (1 - 0.6 * this._di(t));
  }
  _to(c, t) { if (!c.open || !c.open.length) return t > c.start && t < c.end ? 0.35 + 0.35 * abs(sin((t - c.start) * 14)) : 0; const i = (t - c.start) * 24, j = floor(i); if (j < 0 || j >= c.open.length) return 0; const a = c.open[j], b = c.open[min(j + 1, c.open.length - 1)]; return a + (b - a) * (i - j); }
  // mặt comic: bật sang mặt mới, đảo mắt vặt, nhướn mày theo nhịp nói
  comicAt(t, base) {
    const ds = this.viec.filter((v) => v.emotion).sort((a, b) => a.t - b.t), i = ds.findLastIndex((v) => v.t <= t), name = (j) => (j >= 0 ? ds[j].emotion : this.mat0), s = i < 0 ? comicFace(this.mat0) : blendComic(comicFace(name(i - 1)), comicFace(name(i)), t - ds[i].t);
    const o = floor((t + this.pha) / 1.3), dao = s.still > 0.5 ? 0 : 0.16, n = this._nhin(t), side = n && n.k > 0.1 ? D.clamp(shortestAngle(n.goc - this.facingAt(t)) / 90, -1, 1) * 0.35 : 0, liec = this._he(t) / 65;
    s.look = [D.clamp(s.look[0] + side + liec + (hash(o + this.pha * 17) - 0.5) * 2 * dao, -1, 1), s.look[1] + (hash(o * 3 + this.pha * 5) - 0.5) * dao];
    if (base.nham > 0.5 && s.eye < 1.1 && (i < 0 || t - ds[i].t > 0.45)) s.lid = [1, 1];
    for (const c of this.thoai) if (t >= c.start - 0.04 && t < c.end + 0.05) { const m = this._to(c, t); s.open = base.mo > 0 ? min(1.15, base.mo * s.loud) : 0; s.wide = D.clamp(s.wide * 0.6 + base.rong * 0.4, 0.15, 1); if (s.mouth !== 'cat' && base.mo > 0) s.mouth = 'line'; s.brow = s.brow.map((v) => v + 0.35 * m); }
    return s;
  }
  faceAt(t) {
    const ds = this.viec.filter((v) => v.emotion).sort((a, b) => a.t - b.t); const lay = (v) => ({ ...NEUTRAL, to: 0, ...(v ? EMOTIONS[v.emotion] || {} : EMOTIONS[this.mat0] || {}) });
    let i = -1; ds.forEach((v, j) => { if (v.t <= t) i = j; }); const b = lay(ds[i]), a = lay(ds[i - 1]), k = i < 0 ? 1 : D.smooth(t, ds[i].t, ds[i].t + 0.17), s = {};
    for (const x in b) s[x] = Array.isArray(b[x]) ? b[x].map((v, j) => D.lerp((a[x] || [0, 0])[j], v, k)) : D.lerp(a[x] ?? 0, b[x], k); s.vui = b.vui > 0.5 && k > 0.5 ? 1 : 0;
    // chớp mắt không đều nhưng cố định theo thời gian; lúc đổi cảm xúc chớp một cái
    const o = floor((t + this.pha * 3) / 2.6), l = (t + this.pha * 3) - o * 2.6 - hash(o + this.pha * 91) * 1.7, ch = l >= 0 && l < 0.17 ? 1 : 0, dc = i >= 0 && t - ds[i].t < 0.09 && t - ds[i].t >= 0 ? 1 : 0; s.nham = max(s.nham, ch, dc);
    const n = this._nhin(t); if (n && n.k > 0.1) { const du = shortestAngle(n.goc - this.facingAt(t)); s.nhin = [D.clamp(s.nhin[0] + D.clamp(du / 90, -1, 1) * 0.45, -1, 1), s.nhin[1]]; }
    for (const c of this.thoai) if (t >= c.start - 0.04 && t < c.end + 0.05) { const m = this._to(c, t), j = min((c.wide || []).length - 1, max(0, floor((t - c.start) * 24))); s.mo = m < 0.07 ? 0 : 0.10 + 0.80 * m; if (c.wide && j >= 0) s.rong = c.wide[j]; s.vui = s.vui && m < 0.5 ? s.vui : s.vui; }
    if (this.comic) s.comic = this.comicAt(t, s);
    return s;
  }
}
