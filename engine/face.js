// Khuôn mặt vẽ lên canvas rồi dán theo góc quanh đầu (materials.js, CO_MAT). Ngang: -100..100 độ; dọc: 0 = cằm, 1 = đỉnh.
// Trạng thái: { nham, nhin:[x,y], may, may_len, cuoi, mo, rong, vui, buon, li, do, nuoc_mat, toat }
//   nham 0..1 nhắm mắt · nhin hướng nhìn -1..1 · may >0 cau, <0 lo · cuoi -1..1 · mo 0..1 há miệng · rong 0..1 miệng bè
//   li 0..1 mí sụp · do 0..1 đỏ mặt
import { THREE } from '../vendor/moodreel/kit/three.js';
import { drawComicEyes, drawComicMouth } from './face-comic.js';

const N = 1024, PX = 752, PY = 1024; // px cho một chiều cao đầu, theo ngang và dọc
export const NEUTRAL = { nham: 0, nhin: [0, 0], may: 0, may_len: 0, cuoi: 0.35, mo: 0, rong: 0.5, vui: 0, li: 0, do: 0.35, nuoc_mat: 0, toat: 0 };
// kiểu mắt: [bề cao, độ xếch (px), cong mí trên, cong mí dưới]; kiểu lông mày: [độ dày, độ cong, độ xếch]
export const EYE_SHAPES = { almond: [1, 0, 1, 1], round: [1.26, 0, 1.08, 1.15], monolid: [0.74, 4, 0.92, 0.80], upturned: [0.92, 16, 1, 0.92], droopy: [0.90, -13, 0.98, 1.05], long: [0.80, 6, 1, 0.95] };
export const BROW_SHAPES = { arched: [1, 1, 0], straight: [1.1, 0.25, 0], upturned: [1.05, 0.7, 12], downturned: [1, 0.9, -11], bushy: [1.75, 0.7, 3], thin: [0.6, 1.15, 2] };
export const EMOTIONS = {
  neutral: {}, happy: { cuoi: 1, may_len: 0.35, do: 0.6 }, laughing: { cuoi: 1, vui: 1, mo: 0.75, may_len: 0.5, do: 0.7 },
  sad: { cuoi: -0.7, may: -0.9, li: 0.25, nhin: [0, -0.4] }, crying: { cuoi: -1, may: -1, mo: 0.45, vui: 0, nham: 1, nuoc_mat: 1, do: 0.8 },
  angry: { cuoi: -0.6, may: 1, li: 0.2, rong: 0.7 }, surprised: { cuoi: 0, mo: 0.6, rong: 0.1, may_len: 1, to: 0.25 },
  sly: { cuoi: 0.9, may: 0.75, li: 0.45, nhin: [0.8, 0], may_len: 0.1 }, tired: { cuoi: -0.25, li: 0.6, may: -0.4 }, determined: { cuoi: 0.15, may: 0.6, li: 0.1 }, shy: { cuoi: 0.6, may: -0.35, nhin: [-0.7, -0.5], do: 1 },
};

export class Face {
  constructor(meta, pc_ten, c) {
    this.c = c; this.pc = pc_ten; this.meta = meta;
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = N; this.g = this.cv.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.cv); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4; this.texture.generateMipmaps = true; this.texture.minFilter = THREE.LinearMipmapLinearFilter; 
    this.khoa = '';
  }
  enableMarks() { // lớp trong suốt nằm trên tóc: lông mày, mồ hôi, gân giận của mặt comic
    const cv = document.createElement('canvas'); cv.width = cv.height = N; this.marks = cv.getContext('2d'); this.marksTexture = new THREE.CanvasTexture(cv); this.marksTexture.colorSpace = THREE.SRGBColorSpace; this.marksTexture.anisotropy = 4; return this.marksTexture;
  }
  draw(tt) {
    const khoa = JSON.stringify({ ...NEUTRAL, to: 0, ...tt }, (k, v) => (typeof v === 'number' ? Math.round(v * 50) / 50 : v)), s = JSON.parse(khoa);
    if (khoa === this.khoa) return; this.khoa = khoa;
    const g = this.g, c = this.c, sf = this.pc === 'scifi', X = (az) => (az / 200 + 0.5) * N, Y = (v) => (1 - v - (c.chu_than ? 0.075 : 0)) * N, muc = c.muc || '#2b1d26';
    g.fillStyle = c.da; g.fillRect(0, 0, N, N); g.lineCap = g.lineJoin = 'round';
    const bau = (x, y, rx, ry, r = 0) => { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx * PX), Math.max(0.1, ry * PY), r, 0, 7); };
    const net = (pts, w, mau = muc) => { g.strokeStyle = mau; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => (i ? (i % 2 ? 0 : g.quadraticCurveTo(...pts[i - 1], ...p)) : g.moveTo(...p))); if (pts.length === 2) g.lineTo(...pts[1]); g.stroke(); };
    const dam = sf ? 13 : 10;
    { const v = c.tran - 0.055; if (!c.re_ngoi && !c.vat) { g.fillStyle = c.da_toi; g.globalAlpha = 0.50; g.beginPath(); g.moveTo(X(-99), Y(1)); g.lineTo(X(99), Y(1)); g.lineTo(X(99), Y(v - 0.03)); for (let i = 0; i <= 16; i++) { const a = 80 - i * 10; g.quadraticCurveTo(X(a + 5), Y(v - (i % 2 ? 0.035 : 0.012)), X(a), Y(v - (i % 2 ? 0.012 : 0.034))); } g.lineTo(X(-99), Y(v)); g.fill(); g.globalAlpha = 1; } } // bóng mái tóc trên trán
    // má hồng
    const comic = s.comic && this.marks; if (!comic && !sf) for (const k of [-1, 1]) { const x = X(k * 41), y = Y(0.315), r = g.createRadialGradient(x, y, 4, x, y, 62); r.addColorStop(0, `rgba(240,92,84,${0.22 + 0.40 * s.do})`); r.addColorStop(1, 'rgba(240,92,84,0)'); g.fillStyle = r; g.save(); g.translate(x, y); g.scale(1, 0.72); g.translate(-x, -y); g.fillRect(x - 70, y - 70, 140, 140); g.restore(); }
    if (c.rau_lun) { g.fillStyle = c.rau_lun; for (let i = 0; i < 46; i++) { const a = -44 + 88 * ((i * 0.618) % 1), v = 0.06 + 0.17 * ((i * 0.377) % 1); g.beginPath(); g.arc(X(a), Y(v), 3.2, 0, 7); g.fill(); } }
    // ---- mắt. Người thật: bề ngang mắt = 1/5 bề ngang đầu, hai mắt cách nhau một con mắt, nằm giữa chiều cao đầu
    const W = this.meta.headRx * 2 / this.meta.headHeight, ti = c.mat_to || (sf ? 1.42 : 1.24), rw = (W / 10) * ti, [mk_cao, mk_xech, mk_tren, mk_duoi] = EYE_SHAPES[c.mat_kieu || 'almond'], [ky_day, ky_cong, ky_xech] = BROW_SHAPES[c.may_kieu || 'arched'], rh = rw * (sf ? 0.98 : c.nu ? 0.76 : 0.70) * (sf ? 1 : mk_cao) * (1 + s.to), az = sf ? 21.5 : 24.5, v0 = sf ? 0.475 : 0.468;
    const ve = comic && { g, X, Y, PX, PY, skin: c.da, ink: muc, browColor: '#' + new THREE.Color(c.toc || '#2a1d20').lerp(new THREE.Color(c.da), c.toc_mai ? 0.22 : 0).getHexString(), covered: c.che_tran || c.re_ngoi, fringe: c.toc_mai, eyeW: rw * PX, eyeH: rw * 0.98 * PY, female: c.nu, browWeight: (c.may_day || 1.9) * 15 * ky_day };
    if (comic) { this.marks.clearRect(0, 0, N, N); drawComicEyes(ve, this.marks, s.comic); this.marksTexture.needsUpdate = true; }
    for (const k of comic ? [] : [-1, 1]) {
      const x = X(k * az), y = Y(v0), xe = sf ? 0 : mk_xech, a = rw * PX, b = rh * PY, mo = Math.max(0, 1 - s.nham), li = Math.max(sf ? 0.36 : 0, s.li) * mo;
      const tren = b * (1 - 2 * Math.max(0, li - 0) * 0.92), kh = mo < 0.12;
      if (s.vui > 0.5) { net([[x - a, y + b * 0.35], [x, y - b * 1.05], [x + a, y + b * 0.35]], dam * 1.35); }
      else if (kh) { net([[x - a, y + b * 0.05], [x, y + b * 0.75], [x + a, y + b * 0.05]], dam * 1.25); for (const u of c.nu ? [0.55, 0.95] : []) net([[x + k * a * u, y + b * (0.55 - u * 0.4)], [x + k * a * (u + 0.28), y + b * (0.75 - u * 0.4)]], dam * 0.6); }
      else {
        // lòng trắng: hình hạnh nhân bo (toon) hoặc tròn (scifi); mí trên hạ theo li và nham
        const day = new Path2D(), tr = b * mo, d = b * (0.55 + 0.45 * mo);
        if (sf) day.ellipse(x, y, a, b * Math.max(0.25, mo), 0, 0, 7);
        else { const n = c.nu ? 0.16 : 0.08; day.moveTo(x - k * a, y + b * 0.12 + xe * 0.5); day.bezierCurveTo(x - k * a * 0.72, y - tr * 1.28 * mk_tren, x + k * a * 0.50, y - tr * 1.36 * mk_tren - xe * 0.5, x + k * a, y - b * n * 2 - xe); day.bezierCurveTo(x + k * a * 0.80, y + d * 0.95 * mk_duoi - xe * 0.5, x - k * a * 0.55, y + d * 1.18 * mk_duoi, x - k * a, y + b * 0.12 + xe * 0.5); }
        g.fillStyle = '#fffdf8'; g.fill(day); g.save(); g.clip(day);
        const nx = x + s.nhin[0] * a * 0.42, ny = y - s.nhin[1] * b * 0.40 + (sf ? 0 : b * 0.02);
        if (sf) { g.fillStyle = muc; g.beginPath(); g.ellipse(nx, ny + b * 0.10, a * 0.17, a * 0.17 * PY / PX, 0, 0, 7); g.fill(); }
        else {
          const r = rw * 0.60, R = (q, m, dy = 0) => { g.fillStyle = m; bau(nx, ny + dy * b, r * q, r * q * 1.06); g.fill(); };
          R(1.0, '#2c1712'); R(0.90, c.mat || '#6d3f22');
          g.fillStyle = c.mat_sang || '#a9683a'; g.beginPath(); g.ellipse(nx, ny + r * PY * 0.34, r * PX * 0.62, r * PY * 0.42, 0, 0, 7); g.fill();
          R(0.46, '#160c0c'); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(nx - r * PX * 0.30, ny - r * PY * 0.34, r * PX * 0.24, r * PY * 0.25, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(nx + r * PX * 0.34, ny + r * PY * 0.36, r * PX * 0.11, r * PY * 0.11, 0, 0, 7); g.fill();
          g.fillStyle = 'rgba(70,30,60,.30)'; g.fillRect(x - a * 1.2, y - b * 1.5, a * 2.4, b * 0.72 + b * (1 - mo)); // bóng mí
        }
        if (li > 0.02) { g.fillStyle = c.da; g.fillRect(x - a * 1.3, y - b * 1.6, a * 2.6, b * 1.6 - tren); if (sf) { g.fillStyle = 'rgba(60,20,60,.14)'; g.fillRect(x - a * 1.3, y - b * 1.6, a * 2.6, b * 1.6 - tren); } net([[x - a * 1.2, y - tren + k * -3], [x + a * 1.2, y - tren + k * 3]], dam); }
        g.restore();
        if (sf) { g.strokeStyle = muc; g.lineWidth = dam; g.stroke(day); }
        else { // mí trên dày, thuôn về đuôi mắt; mí dưới mảnh
          g.strokeStyle = muc; g.lineWidth = dam * (c.nu ? 1.6 : 1.3); g.beginPath(); g.moveTo(x - k * a, y + b * 0.12 + xe * 0.5); const n = c.nu ? 0.16 : 0.08; g.bezierCurveTo(x - k * a * 0.72, y - tr * 1.28 * mk_tren, x + k * a * 0.50, y - tr * 1.36 * mk_tren - xe * 0.5, x + k * a * 1.04, y - b * n * 2 - xe); g.stroke();
          if (c.nu) { net([[x + k * a * 0.92, y - b * 0.45], [x + k * a * 1.32, y - b * 0.95]], dam * 0.9); net([[x + k * a * 0.62, y - b * 0.85], [x + k * a * 0.95, y - b * 1.42]], dam * 0.75); }
          g.globalAlpha = 0.55; net([[x - k * a * 0.35, y + d * 0.96], [x + k * a * 0.35, y + d * 0.98], [x + k * a * 0.84, y + d * 0.42]], dam * 0.55); g.globalAlpha = 0.6; net([[x - k * a * 0.75, y - tr * 1.12], [x, y - tr * 1.62], [x + k * a * 0.86, y - tr * 0.98]], dam * 0.5, c.da_toi); g.globalAlpha = 1;
        }
      }
      if (sf) { net([[x - a * 0.62, y + b * 1.32], [x, y + b * 1.56], [x + a * 0.62, y + b * 1.32]], dam * 0.55); }
      // lông mày
      const my = Y((sf ? 0.635 : 0.605) + 0.035 * s.may_len - (s.may > 0 ? 0.012 * s.may : 0)), ng = k * (s.may * 15 + ky_xech), day_ = (c.may_day || (sf ? 2.1 : c.nu ? 0.85 : 1.45)) * 15 * ky_day, ko = 17 * ky_cong, mx = a * (sf ? 1.15 : 1.12);
      g.fillStyle = c.toc || '#2a1d20'; g.beginPath(); g.moveTo(x - k * mx, my + k * ng * 1 + day_ * 0.35); g.quadraticCurveTo(x - k * mx * 0.1, my - ko - day_ * 0.4, x + k * mx * 1.05, my - k * ng * 0.9 + 6); g.quadraticCurveTo(x - k * mx * 0.05, my - ko + day_ * 0.75, x - k * mx, my + k * ng + day_ * 1.15); g.closePath(); g.fill(); if (sf) { g.strokeStyle = muc; g.lineWidth = 6; g.stroke(); }
      if (s.nuoc_mat > 0) { g.fillStyle = 'rgba(120,200,245,.85)'; const L = 0.17 * s.nuoc_mat * PY; g.beginPath(); g.moveTo(x - 13, y + b * 0.9); g.lineTo(x + 13, y + b * 0.9); g.lineTo(x + 17, y + b * 0.9 + L); g.quadraticCurveTo(x, y + b * 0.9 + L + 26, x - 17, y + b * 0.9 + L); g.fill(); }
    }
    // ---- mũi: mảng bóng bên cạnh sống mũi + nét chân mũi, luôn thấy được dù nhìn thẳng
    if (!c.vat) { const q = 0.8 + 0.2 * (c.mui ?? 1), yt = Y(0.352), r = 0.040 * q; g.fillStyle = c.da_toi; g.globalAlpha = 0.62; g.beginPath(); g.moveTo(X(1.2), Y(0.455)); g.quadraticCurveTo(X(3.2), Y(0.40), X(7.4 * q), Y(0.350)); g.quadraticCurveTo(X(7.6 * q), Y(0.322), X(2.5), Y(0.322)); g.quadraticCurveTo(X(4.2), Y(0.352), X(1.2), Y(0.455)); g.fill(); g.globalAlpha = 1;
      net([[X(-7.0 * q), Y(0.346)], [X(-5.4 * q), Y(0.326)], [X(-1.8), Y(0.331)]], dam * 0.78); net([[X(1.8), Y(0.331)], [X(5.4 * q), Y(0.326)], [X(7.0 * q), Y(0.346)]], dam * 0.78); g.globalAlpha = 0.8; net([[X(-2.2), Y(0.330)], [X(0), Y(0.3205)], [X(2.2), Y(0.330)]], dam * 0.62); g.globalAlpha = 1; if (sf) net([[X(6.4), Y(0.445)], [X(9.4 * q), Y(0.385)], [X(7.2 * q), Y(0.344)]], dam * 0.8); }
    // ---- miệng
    const my = Y(0.205), w = (0.066 + 0.050 * s.rong) * (1 + 0.18 * Math.max(0, s.cuoi)) * PX * (sf ? 1.12 : 1), cong = s.cuoi * 26, x = X(sf ? 3 : 0);
    if (comic) drawComicMouth(ve, s.comic, s.mo > 0.06);
    const moi = comic ? 0 : c.moi ?? (c.nu ? 0.75 : 0), mm = c.mau_moi || (c.nu ? '#cf4a5a' : '#c67a66');
    if (moi > 0.02 && s.mo <= 0.06) { const dy = 9 + 20 * moi, yg = my + cong * 0.02, ph = new Path2D(); ph.moveTo(x - w * 0.92, my - cong * 0.72); ph.quadraticCurveTo(x - w * 0.36, yg - dy * 0.95 + cong * 0.3, x, yg - dy * 0.42 + cong * 0.36); ph.quadraticCurveTo(x + w * 0.36, yg - dy * 0.95 + cong * 0.3, x + w * 0.92, my - cong * 0.72); ph.quadraticCurveTo(x, yg + dy * 1.75 + cong * 0.95, x - w * 0.92, my - cong * 0.72); g.fillStyle = mm; g.fill(ph); }
    if (comic) { /* đã vẽ ở trên */ } else if (s.mo > 0.06) {
      const h = (0.03 + 0.125 * s.mo) * PY, d = new Path2D(), len = -cong * 0.75;
      d.moveTo(x - w, my + len); d.quadraticCurveTo(x, my + cong * 0.55 - 6, x + w, my + len); d.bezierCurveTo(x + w * 0.86, my + h * 1.15, x - w * 0.86, my + h * 1.15, x - w, my + len);
      g.fillStyle = '#6a1622'; g.fill(d); g.save(); g.clip(d); g.fillStyle = '#e2696c'; g.beginPath(); g.ellipse(x, my + h * 1.02, w * 0.62, h * 0.42, 0, 0, 7); g.fill();
      if (s.mo > 0.16 && s.cuoi > -0.5) { g.fillStyle = '#fffdf6'; g.beginPath(); g.moveTo(x - w, my + len - 4); g.quadraticCurveTo(x, my + cong * 0.55 - 8, x + w, my + len - 4); g.lineTo(x + w * 0.9, my + len + h * 0.24); g.quadraticCurveTo(x, my + cong * 0.55 + h * 0.22, x - w * 0.9, my + len + h * 0.24); g.fill(); }
      g.restore(); if (moi > 0.02) { g.strokeStyle = mm; g.lineWidth = dam * (1.2 + 2.2 * moi); g.stroke(d); } g.strokeStyle = muc; g.lineWidth = dam * 0.95; g.stroke(d);
    } else {
      net([[x - w, my - cong * 0.8], [x, my + cong * 0.85], [x + w, my - cong * 0.8 + (sf ? 7 : 0)]], dam * 1.05);
      if (Math.abs(s.cuoi) > 0.55) for (const k of [-1, 1]) net([[x + k * (w + 5), my - cong * 0.8 - 11], [x + k * (w + 11), my - cong * 0.8], [x + k * (w + 4), my - cong * 0.8 + 9]], dam * 0.6);
      if (!sf) { g.globalAlpha = 0.7; net([[x - w * 0.30, my + cong * 0.35 + 34], [x, my + cong * 0.35 + 39], [x + w * 0.30, my + cong * 0.35 + 34]], dam * 0.55, c.da_toi); g.globalAlpha = 1; }
    }
    if (c.chu_than) { let co = 104; const rong = 0.92 * PX * W; g.textAlign = 'center'; do { co -= 4; g.font = `800 ${co}px "Baloo 2", sans-serif`; } while (g.measureText(c.chu_than).width > rong && co > 36); g.fillStyle = 'rgba(255,253,240,.92)'; g.strokeStyle = muc; g.lineWidth = 7; g.beginPath(); g.roundRect(X(0) - rong / 2 - 22, (0.985 * N) - 98, rong + 44, 104, 26); g.fill(); g.stroke(); g.fillStyle = c.mau_chu_than || muc; g.textBaseline = 'middle'; g.fillText(c.chu_than, X(0), (0.985 * N) - 42); g.textBaseline = 'alphabetic'; }
    if (s.toat > 0) for (const [a, v] of [[52, 0.66], [-50, 0.58]]) { const x1 = X(a), y1 = Y(v - 0.1 * ((s.toat * 1) % 1)); g.fillStyle = '#aee3fb'; g.strokeStyle = muc; g.lineWidth = 4; g.beginPath(); g.moveTo(x1, y1 - 34); g.quadraticCurveTo(x1 + 20, y1, x1, y1 + 10); g.quadraticCurveTo(x1 - 20, y1, x1, y1 - 34); g.fill(); g.stroke(); }
    this.texture.needsUpdate = true;
  }
}
