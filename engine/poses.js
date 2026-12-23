// Tư thế và động tác. Tư thế là một object số thuần, trộn được với nhau (blendPose). Mọi độ dài tính theo chiều cao người.
//   goc: chỗ đứng (mét) và hướng (độ) · hong, lung, dau: gập/xoay/nghiêng · tayL, tayR · chanL, chanR (cổ chân, tính từ gốc)
// tay: ha 40 = buông sát, 0 = chếch như chữ A, -90 = giơ cao; dua ra trước; gap khuỷu; sap xoay cẳng tay; nam 0..1 nắm;
//      kh 0..1 ép hướng bàn tay: ngon = hướng ngón tay, long = hướng lòng bàn tay;
//      kt 0..1 kéo bàn tay tới điểm `toi` [x, y, z] (x > 0 là bên trái nhân vật); dau = 1: `toi` là điểm trên mặt mà lòng
//      bàn tay úp vào, tính theo chiều cao đầu từ cằm (mắt ở y 0.47), và hướng tay đi theo đầu.
const { sin, cos, PI, abs, max, min, exp } = Math;
export const clamp = (v, a, b) => max(a, min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
export const ease = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
export const smooth = (t, a, b) => ease((t - a) / (b - a || 1e-6));
// có lấy đà rồi vượt nhẹ quá đích
export const overshoot = (t, a, b, da = 0.10, vuot = 0.07) => { const u = (t - a) / (b - a); if (u <= 0) return 0; if (u >= 1) return 1 + vuot * exp(-6 * (u - 1)) * sin((u - 1) * 9); if (u < 0.22) return -da * sin((u / 0.22) * PI / 2) * (1 - 0) + 0; const v = (u - 0.22) / 0.78; return lerp(-da, 1, ease(v)); };

const tay = (o = {}) => ({ ha: 31, dua: 2, gap: 16, van: 0, sap: 20, co: [4, 0], nam: 0.20, xoe: 0, kt: 0, dau: 0, toi: [0, 0.6, 0.15], khuyu: [0.24, 0.55, -0.10], nhun: 0, kh: 0, ngon: [0, 1, 0], long: [0, 0, 1], ...o });
const chan = (o = {}) => ({ x: 0.064, y: 0.046, z: 0, ngua: 0, xoe: 11, goi: 0, ...o });
export const standPose = () => ({ goc: { x: 0, y: 0, z: 0, xoay: 0, nga: 0, nghieng: 0 }, hong: { len: -0.004, truoc: 0, sang: 0, gap: 0, xoay: 0, nghieng: 0 }, lung: { gap: 1, xoay: 0, nghieng: 0 }, dau: { gap: 0, xoay: 0, nghieng: 0 }, tayL: tay(), tayR: tay(), chanL: chan(), chanR: chan() });

export function blendPose(a, b, k) { // trộn hai tư thế
  if (k <= 0) return a; if (k === 1) return b;
  const o = {}; for (const i in a) { const x = a[i], y = b[i]; if (y === undefined) o[i] = x; else if (typeof x === 'number' && typeof y === 'number') o[i] = lerp(x, y, k); else if (Array.isArray(x) && Array.isArray(y)) o[i] = x.map((v, j) => lerp(v, y[j] ?? v, k)); else if (typeof x === 'object' && typeof y === 'object') o[i] = blendPose(x, y, k); else o[i] = k < 0.5 ? x : y; }
  for (const i in b) if (!(i in o)) o[i] = b[i]; return o;
}
// chồng thêm: chỉ ghi đè các trường nêu trong `them`, theo mức k
const chong_so = (a, them, k = 1) => { const o = structuredClone(a); (function gan(x, y) { for (const i in y) { if (y[i] && typeof y[i] === 'object' && !Array.isArray(y[i])) { x[i] = x[i] || {}; gan(x[i], y[i]); } else if (typeof y[i] === 'number' && typeof x[i] === 'number') x[i] = lerp(x[i], y[i], k); else if (Array.isArray(y[i]) && Array.isArray(x[i])) x[i] = x[i].map((v, j) => lerp(v, y[i][j] ?? v, k)); else if (k > 0.5 || x[i] === undefined) x[i] = y[i]; } })(o, them); return o; };
// tay đang buông mà cử chỉ giao điểm đặt thì đi thẳng tới điểm đó, không trộn với điểm đặt mặc định giữa ngực
export const overlayPose = (a, them, k = 1) => { const o = chong_so(a, them, k); for (const s of ['tayL', 'tayR']) if (them[s] && them[s].kt && a[s].kt < 0.05) for (const f of ['toi', 'khuyu', 'ngon', 'long', 'dau']) if (them[s][f] !== undefined) o[s][f] = them[s][f]; return o; };

// ---------- thở, dồn trọng tâm khi đứng yên
export function breathe(p, t, k = 1, pha = 0) {
  const o = structuredClone(p), a = sin(t * 2.1 + pha), b = sin(t * 0.63 + pha * 1.7);
  o.lung.gap += a * 0.7 * k; o.hong.len += (a * 0.0010 - abs(b) * 0.0012) * k; o.hong.sang += b * 0.007 * k; o.hong.nghieng += b * 1.3 * k; o.lung.nghieng -= b * 1.7 * k; o.dau.nghieng += b * 0.9 * k; o.dau.xoay += sin(t * 0.41 + pha * 2.3) * 3 * k;
  for (const s of ['tayL', 'tayR']) { o[s].gap += a * 1.3 * k; o[s].dua += b * 1.2 * k; } return o;
}

// ---------- bước đi. p: pha 0..1 của chân trái; sai: sải chân (nửa bước) theo chiều cao
const DE = 0.058, GOT = -0.036, MC = 0.046; // mũi bàn chân, gót, cổ chân (theo chiều cao)
function co_chan(z, nang, ngua) { // cổ chân khi bàn chân nghiêng `ngua` độ quanh mũi (>0) hoặc quanh gót (<0)
  const a = (ngua * PI) / 180, zt = ngua > 0 ? DE : GOT, dz = -zt, dy = MC; return { z: z + zt + dz * cos(a) + dy * sin(a), y: nang + dy * cos(a) - dz * sin(a), ngua };
}
function mot_chan(p, sai, nhac, tru = 0.62) {
  p = ((p % 1) + 1) % 1;
  if (p < tru) { const u = p / tru, z = lerp(sai, -sai, u), ng = u < 0.13 ? lerp(-19, 0, ease(u / 0.13)) : u > 0.60 ? 40 * Math.pow((u - 0.60) / 0.40, 1.5) : 0; return co_chan(z, 0, ng); }
  const u = (p - tru) / (1 - tru), z = lerp(-sai, sai, ease(u) * 0.7 + u * 0.3), ng = u < 0.55 ? lerp(40, -8, ease(u / 0.55)) : lerp(-8, -19, ease((u - 0.55) / 0.45)); return co_chan(z, nhac * sin(PI * Math.pow(u, 0.8)), ng);
}
export const footAt = co_chan; // tools/import-motion.js đặt bàn chân của clip cùng một cách
// Bàn chân của kiểu đi `natural`: các hằng số khớp theo đường cong đùi, gối, bàn chân của người thật (CMU mocap, mocap.cs.cmu.edu, NSF EIA-0196217)
const ruou = (u) => 54 * Math.pow((u - 0.509) / 0.491, 3.94);
function chan_that(p, sai, tru = 0.62) {
  p = ((p % 1) + 1) % 1; const lui = -0.146 * sai;
  if (p < tru) { const u = p / tru; return co_chan(lui + lerp(sai, -sai, u), 0, u < 0.16 ? lerp(-19, 0, ease(u / 0.16)) : u > 0.509 ? ruou(u) : 0); }
  const u = (p - tru) / (1 - tru); return co_chan(lui + lerp(-sai, sai, ease(u)), 0.032 * sin(PI * Math.pow(u, 0.494)), lerp(54, -19, ease(Math.pow(u, 1.33))));
}
export const WALK = { sai: 0.158, tru: 0.62 };
// quãng đường (theo chiều cao) đi được trong một chu kỳ
export const walkDistance = (sai = WALK.sai, tru = WALK.tru) => (2 * sai) / tru;
export function walk(p, k = {}) {
  const o = standPose(), c = 2 * PI, sai = k.stride ?? WALK.sai, vui = k.bounce ?? 0.5, met = k.tired ?? 0, A = (k.armSwing ?? 24) * (1 - met * 0.6);
  const L = mot_chan(p, sai, 0.030 + 0.012 * vui), R = mot_chan(p + 0.5, sai, 0.030 + 0.012 * vui);
  const bx = k.stepWidth ?? 0.040; o.chanL = chan({ ...L, x: bx, xoe: 6 }); o.chanR = chan({ ...R, x: bx, xoe: 6 });
  o.hong.len = -0.0165 - 0.0095 * cos(2 * c * (p - 0.095)) - met * 0.008; if (k.straight) { const thap = 0.047 + Math.sqrt(0.1917 - (0.8 * sai) ** 2) - 0.481, cao = 0.002; o.hong.len = lerp(o.hong.len, (thap + cao) / 2 - ((cao - thap) / 2) * cos(2 * c * (p - 0.06)), k.straight); } /* straight 0..1: hông lên cao vừa đủ để chân trụ gần thẳng; đùi + cẳng = 0.439 chiều cao */ if (k.natural) { o.chanL = chan({ ...chan_that(p, sai), x: bx, xoe: 6 }); o.chanR = chan({ ...chan_that(p + 0.5, sai), x: bx, xoe: 6 }); o.hong.len = -0.006 - 0.0055 * cos(2 * c * (p - 0.04)) - met * 0.008; } o.hong.sang = 0.0125 * sin(c * (p - 0.02)); o.hong.xoay = -7.5 * cos(c * p); o.hong.nghieng = -3.2 * sin(c * (p + 0.02)); o.hong.gap = 2;
  o.lung.gap = 2.5 + met * 15 + (k.lean ?? 0); o.lung.xoay = 15.5 * cos(c * (p - 0.015)); o.lung.nghieng = 3.6 * sin(c * (p + 0.02));
  o.dau.xoay = -7 * cos(c * (p - 0.03)); o.dau.gap = -1.5 + met * 10 + 1.8 * cos(2 * c * (p - 0.17)); o.dau.nghieng = -1.2 * sin(c * p) + vui * 1.6 * sin(c * (p - 0.06));
  const tr = -A * cos(c * (p - 0.035)), ph = -tr, kh = (x, q) => 17 + 15 * max(0, x / A) + 7 * sin(c * (p - 0.18) + q);
  o.tayL = tay({ ha: 31, dua: tr + 2, gap: kh(tr, PI * 1.5), co: [4 + 9 * sin(c * (p - 0.16)), 0], nam: 0.3 }); o.tayR = tay({ ha: 31, dua: ph + 2, gap: kh(ph, PI * 0.5), co: [4 - 9 * sin(c * (p - 0.16)), 0], nam: 0.3 });
  return o;
}
export function run(p, k = {}) {
  const o = standPose(), c = 2 * PI, sai = k.stride ?? 0.215, tru = 0.40, f = (q) => { q = ((q % 1) + 1) % 1; if (q < tru) { const u = q / tru; return co_chan(lerp(sai * 0.85, -sai * 1.1, u), 0, u < 0.2 ? lerp(-8, 0, u / 0.2) : u > 0.5 ? 48 * Math.pow((u - 0.5) / 0.5, 1.4) : 0); } const u = (q - tru) / (1 - tru); return co_chan(lerp(-sai * 1.1, sai * 0.85, ease(u)), (k.lift ?? 0.135) * sin(PI * Math.pow(u, 0.72)), lerp(62, -8, ease(u))); };
  o.chanL = chan({ ...f(p), x: 0.034, xoe: 4 }); o.chanR = chan({ ...f(p + 0.5), x: 0.034, xoe: 4 });
  o.hong.len = -0.020 - 0.022 * cos(2 * c * (p - 0.17)) + 0.016 * (k.straight ?? 0); o.hong.xoay = -11 * cos(c * p); o.hong.gap = 6; o.lung.gap = 13; o.lung.xoay = 23 * cos(c * p); o.dau.gap = -11; o.dau.xoay = -11 * cos(c * p);
  const A = 46, a = -A * cos(c * (p - 0.02)); o.tayL = tay({ ha: 26, dua: a + 6, gap: 84 + a * 0.35, nam: 0.75 }); o.tayR = tay({ ha: 26, dua: -a + 6, gap: 84 - a * 0.35, nam: 0.75 }); return o;
}
export const runDistance = (sai = 0.215) => (sai * 1.95) / 0.40;

// ---------- cử chỉ: trả về phần chồng lên tư thế nền. t tính từ lúc bắt đầu
const giua = (t, D, v = 0.32, r = 0.35) => max(0, min(overshoot(t, 0, v), 1 - smooth(t, D - r, D)) + (t < v ? 0 : t < D - r ? overshoot(t, 0, v) - 1 : 0));
export const GESTURES = {
  wave: (t, D) => [{ tayR: { ha: 4, dua: 30, gap: 8, kt: 1, toi: [-0.205 + 0.045 * sin(t * 13), 0.93 + 0.008 * cos(t * 26), 0.115], khuyu: [0.36, 0.60, 0.05], nam: 0.03, xoe: 1, kh: 1, ngon: [0.42 * sin(t * 13 - 0.7) - 0.08, 1, 0.05], long: [0, 0, 1], cai: 0 }, lung: { nghieng: 3 }, dau: { nghieng: -5 } }, giua(t, D)],
  point: (t, D, o = {}) => [{ [o.leftHand ? 'tayL' : 'tayR']: { ha: 20, dua: 82, gap: 6, nam: [0, 0.95, 0.97, 1], cai: 0.8, sap: 70, co: [0, 0] }, lung: { gap: 3, xoay: o.leftHand ? -9 : 9 } }, giua(t, D, 0.28)],
  openArms: (t, D) => [{ tayL: { ha: -14 + 4 * sin(t * 7), dua: 34, gap: 42 + 7 * sin(t * 7 + 1), nam: 0.04, xoe: 0.9, sap: -58, co: [-20, 0], cai: 0 }, tayR: { ha: -14 + 4 * sin(t * 7 + 0.5), dua: 34, gap: 42 + 7 * sin(t * 7 + 1.5), nam: 0.04, xoe: 0.9, sap: -58, co: [-20, 0], cai: 0 }, lung: { gap: -5 }, dau: { gap: -4 } }, giua(t, D, 0.36)],
  talk: (t, D) => { const a = sin(t * 5.2), b = sin(t * 3.1 + 1); return [{ tayR: { ha: 25, dua: 26 + 9 * a, gap: 74 + 12 * a, nam: 0.12, xoe: 0.4, sap: -48 - 14 * b, co: [-8 + 10 * a, 0] }, tayL: { ha: 28, dua: 12 + 5 * b, gap: 42 + 8 * b, nam: 0.2, sap: -20 }, dau: { gap: 2.4 * sin(t * 6.4), nghieng: 3 * b, xoay: 4 * a }, lung: { gap: 1.5 * a } }, giua(t, D, 0.4)]; },
  crossArms: (t, D) => [{ tayL: { kt: 1, toi: [-0.055, 0.650, 0.120], khuyu: [0.24, 0.55, 0.05], nam: 0.18, kh: 1, ngon: [-1, 0.12, -0.15], long: [0, -0.2, -1] }, tayR: { kt: 1, toi: [0.050, 0.612, 0.150], khuyu: [0.24, 0.55, 0.05], nam: 0.18, kh: 1, ngon: [1, 0.10, -0.25], long: [0, -0.2, -1] }, lung: { gap: -4 } }, giua(t, D, 0.45)],
  handsOnHips: (t, D) => [{ tayL: { kt: 1, toi: [0.118, 0.535, 0.02], khuyu: [0.40, 0.60, -0.02], nam: 0.55, kh: 1, ngon: [-0.75, -0.55, 0.35], long: [-0.6, 0, -0.8] }, tayR: { kt: 1, toi: [-0.118, 0.535, 0.02], khuyu: [0.40, 0.60, -0.02], nam: 0.55, kh: 1, ngon: [0.75, -0.55, 0.35], long: [0.6, 0, -0.8] }, lung: { gap: -3 } }, giua(t, D, 0.4)],
  rubHands: (t, D) => { const r = 0.020 * sin(t * 15), b = (k) => ({ kt: 1, toi: [k * 0.022, 0.640 + k * r, 0.205 + k * r * 0.5], khuyu: [0.255, 0.55, 0.0], nam: 0.05, cai: 0.1, kh: 1, ngon: [-k * 0.10, 0.80, 0.62], long: [-k, 0, 0.05] }); return [{ tayL: b(1), tayR: b(-1), lung: { gap: 10 }, dau: { gap: 6, nghieng: 6 } }, giua(t, D, 0.4)]; },
  bow: (t, D) => [{ hong: { gap: 8, truoc: -0.02 }, lung: { gap: 40 }, dau: { gap: 16 }, tayL: { ha: 30, dua: 30, gap: 8 }, tayR: { ha: 30, dua: 30, gap: 8 } }, giua(t, D, 0.55, 0.6)],
  cry: (t, D) => { const b = (k) => ({ kt: 1, dau: 1, toi: [k * 0.175, 0.47 + 0.014 * sin(t * 22 + k), 0.42], khuyu: [0.17, 0.58, 0.14], nam: 0.10, cai: 0.15, kh: 1, ngon: [-k * 0.20, 1, -0.10], long: [-k * 0.55, 0, -1] }); return [{ tayL: b(1), tayR: b(-1), lung: { gap: 16 + 2.2 * sin(t * 11) }, dau: { gap: 14 + 1.6 * sin(t * 11 - 0.6) }, hong: { len: -0.012 } }, giua(t, D, 0.55)]; },
  laugh: (t, D) => { const a = abs(sin(t * 9.5)); return [{ lung: { gap: -8 + 6 * a }, dau: { gap: -9 + 7 * a }, hong: { len: -0.006 - 0.008 * a }, tayL: { kt: 1, toi: [0.085, 0.585, 0.16], khuyu: [0.30, 0.52, -0.02], nam: 0.15, kh: 1, ngon: [-1, -0.1, 0.2], long: [0, 0, -1] }, tayR: { ha: 26, dua: 10 + 6 * a, gap: 40 + 10 * a } }, giua(t, D, 0.35)]; },
  scratchHead: (t, D) => [{ tayR: { kt: 1, dau: 1, toi: [-0.30 + 0.03 * sin(t * 19), 0.88 + 0.03 * cos(t * 19), -0.20], khuyu: [0.42, 0.78, 0.02], nam: 0.32, cai: 0.3, kh: 1, ngon: [0.60, 0.70, -0.10], long: [0.62, -0.60, 0.20] }, dau: { nghieng: 9, gap: 6 }, lung: { nghieng: 3 } }, giua(t, D, 0.4)],
  surprised: (t, D) => [{ tayL: { ha: 8, dua: 40, gap: 95, nam: 0, xoe: 1, sap: -70, co: [-28, 0], cai: 0 }, tayR: { ha: 8, dua: 40, gap: 95, nam: 0, xoe: 1, sap: -70, co: [-28, 0], cai: 0 }, lung: { gap: -9 }, dau: { gap: -7 }, hong: { len: -0.014, truoc: -0.02 } }, giua(t, D, 0.2)],
  offer: (t, D) => [{ tayR: { ha: 26, dua: 62, gap: 22, nam: 0.42, sap: -70, co: [-6, 0] }, lung: { gap: 6 } }, giua(t, D, 0.45)],
  cheer: (t, D) => { const a = abs(sin(t * 7.5)), b = (k) => ({ kt: 1, toi: [k * (0.185 + 0.020 * a), 0.985 + 0.050 * a, 0.055], khuyu: [0.36, 0.86, 0.02], nam: 0.92, cai: 0.75, kh: 1, ngon: [k * (0.10 + 0.22 * a), 1, 0.10], long: [-k * 0.25, 0, 1] }); return [{ tayL: b(1), tayR: b(-1), hong: { len: -0.020 * (1 - a) }, goc: { y: 0.07 * a }, dau: { gap: -8 }, lung: { gap: -5 }, chanL: { ngua: 26 * a }, chanR: { ngua: 26 * a } }, giua(t, D, 0.3)]; },
  kneel: (t, D) => [{ hong: { len: -0.262, truoc: -0.02 }, lung: { gap: 4 }, chanL: { z: 0.135, x: 0.062 }, chanR: { z: -0.215, x: 0.062, y: 0.062, ngua: 58 }, tayL: { kt: 1, toi: [0.020, 0.41, 0.175], khuyu: [0.23, 0.33, 0], nam: 0.05, kh: 1, ngon: [-0.08, 0.86, 0.5], long: [-1, 0, 0] }, tayR: { kt: 1, toi: [-0.020, 0.41, 0.175], khuyu: [0.23, 0.33, 0], nam: 0.05, kh: 1, ngon: [0.08, 0.86, 0.5], long: [1, 0, 0] }, dau: { gap: -12 } }, giua(t, D, 0.6, 0.6)],
  sit: (t, D, o = {}) => [{ hong: { len: -(0.525 - (o.seatHeight ?? 0.30) - 0.045), truoc: -0.10 }, lung: { gap: 5 }, chanL: { z: 0.115 }, chanR: { z: 0.115 }, tayL: { kt: 1, toi: [0.075, (o.seatHeight ?? 0.30) + 0.085, 0.085], khuyu: [0.25, 0.42, -0.08], nam: 0.15, kh: 1, ngon: [0, -0.25, 1], long: [0, -1, -0.2] }, tayR: { kt: 1, toi: [-0.075, (o.seatHeight ?? 0.30) + 0.085, 0.085], khuyu: [0.25, 0.42, -0.08], nam: 0.15, kh: 1, ngon: [0, -0.25, 1], long: [0, -1, -0.2] } }, giua(t, D, 0.7, 0.7)],
  hush: (t, D) => [{ tayR: { kt: 1, dau: 1, toi: [-0.04, 0.06, 0.64], khuyu: [0.26, 0.60, 0.10], nam: [0, 1, 1, 1], cai: 0.8, kh: 1, ngon: [0.18, 1, -0.10], long: [1, -0.1, -0.25] }, lung: { gap: 5 }, dau: { gap: 3 } }, giua(t, D, 0.3)], // ngón trỏ trước miệng: suỵt
  write: (t, D) => [{ tayL: { kt: 1, toi: [0.045, 0.655, 0.190], khuyu: [0.25, 0.55, 0.02], nam: 0.35, cai: 0.4, kh: 1, ngon: [-0.75, 0.35, 0.50], long: [0, 0.6, -0.8] }, tayR: { kt: 1, toi: [-0.055 + 0.014 * sin(t * 17), 0.690 + 0.006 * sin(t * 5), 0.205], khuyu: [0.27, 0.56, 0.02], nam: 0.75, cai: 0.6, kh: 1, ngon: [0.70, 0.25, 0.55], long: [0.2, -0.75, -0.6] }, dau: { gap: 13 }, lung: { gap: 5 } }, giua(t, D, 0.4)], // hí hoáy ghi sổ
  cower: (t, D) => { const r = sin(t * 26), [ngoi] = GESTURES.sit(t, D, { seatHeight: 0.10 }), [khoc] = GESTURES.cry(t, D); return [{ ...ngoi, tayL: khoc.tayL, tayR: khoc.tayR, lung: { gap: 14, xoay: 1.2 * r }, dau: { gap: 10 + r } }, giua(t, D, 0.25)]; }, // ngồi thụp, ôm mặt, run
  search: (t, D) => [{ hong: { len: -0.050, gap: 10, truoc: -0.05 }, lung: { gap: 46, xoay: 13 * sin(t * 1.5) }, dau: { gap: -4, xoay: 20 * sin(t * 1.5 - 0.4) }, tayL: { ha: 18, dua: 44, gap: 14, nam: 0.2 }, tayR: { ha: 18, dua: 52 + 6 * sin(t * 3), gap: 10, nam: 0.2 } }, giua(t, D, 0.6, 0.6)], // còng lưng tìm dưới đất
  fall: (t, D) => { const k = t < 0.55 ? Math.pow(clamp(t / 0.55, 0, 1), 2) : 1 - 0.05 * exp(-7 * (t - 0.55)) * abs(sin((t - 0.55) * 16)); return [{ goc: { nga: -87, y: 0.055, z: 0 }, tayL: { ha: -25, dua: 5, gap: 18, nam: 0.1 }, tayR: { ha: -25, dua: 5, gap: 18, nam: 0.1 }, dau: { gap: -6 }, chanL: { x: 0.085 }, chanR: { x: 0.085 } }, k * (1 - smooth(t, D - 0.6, D) * 0)]; },
};
// clip chuyển động thật (assets/motions, tạo bằng tools/import-motion.js) dùng như một cử chỉ; dài hơn clip thì lặp lại
export const CLIPS = {}; // clip cả người (full): dùng làm dáng đi, dáng đứng
export function clipPose(clip, phase, stretch = 1) { // tư thế cả người ở pha 0..1; stretch: sải chân so với clip gốc
  const { frames } = CLIPS[clip], n = frames.length - 1, i = (((phase % 1) + 1) % 1) * n, a = Math.floor(i), p = blendPose(blendPose(standPose(), frames[a], 1), frames[a + 1], i - a), o = { ...standPose(), ...p }; o.goc = standPose().goc;
  for (const s of ['tayL', 'tayR']) o[s] = { ...tay(), ...p[s], kt: 1, kh: 1 }; for (const s of ['chanL', 'chanR']) o[s] = { ...chan(), ...p[s], z: p[s].z * stretch }; return o;
}
export function addMotion(name, motion) {
  const { fps, frames } = motion, n = frames.length - 1; if (motion.full) CLIPS[name] = motion;
  GESTURES[name] = (t, D, o = {}) => { const i = (max(0, t) * (o.speed ?? 1) + (o.from ?? 0)) * fps % n, a = Math.floor(i), p = { ...blendPose(frames[a], frames[a + 1], i - a) }; if (o.upper) for (const x of ['hong', 'chanL', 'chanR']) delete p[x]; /* upper: chỉ lấy thân trên, chân vẫn đi */ return [{ ...p, tayL: { ...p.tayL, kt: 1, kh: 1 }, tayR: { ...p.tayR, kt: 1, kh: 1 } }, min(smooth(t, 0, 0.35), 1 - smooth(t, D - 0.4, D))]; };
  GESTURES[name].duration = n / fps;
}
// cộng chồng một cử chỉ vào tư thế nền
export function applyGesture(p, ten, t, D, opt) { if (t < 0 || t > D) return p; const c = GESTURES[ten]; if (!c) throw new Error('không có cử chỉ: ' + ten + ' (có: ' + Object.keys(GESTURES).join(', ') + ')'); const [them, k] = c(t, D, opt); if (c.duration) p = tung_ngon(p); return k === 0 ? p : chong_cong(p, them, k); }
const tung_ngon = (p) => { const o = { ...p }; for (const s of ['tayL', 'tayR']) if (!Array.isArray(p[s].nam)) o[s] = { ...p[s], cai: p[s].cai ?? p[s].nam, nam: [0, 1, 2, 3].map((i) => p[s].nam + i * 0.035) }; return o; }; // cùng dáng bàn tay, viết theo từng ngón để trộn mượt với clip
const chong_cong = (p, them, k) => { const o = overlayPose(p, them, k); if (them.goc) { o.goc = { ...p.goc }; for (const i in them.goc) o.goc[i] = p.goc[i] + them.goc[i] * k; } return o; };

// ---------- turn người: mắt và đầu trước, vai theo, rồi hông; chân bước đổi chỗ, không xoay trượt
export function turn(t, D, tu, den) { // trả về { xoay, dau, vai, chan } để cộng vào tư thế
  const g = den - tu, u = t / D, h = ease((u - 0.22) / 0.78), v = ease((u - 0.10) / 0.72), d = ease(u / 0.55); return { xoay: tu + g * h, vai: clamp(g * (v - h), -38, 38), dau: clamp(g * (d - v), -58, 58), buoc: h > 0 && h < 1 ? h : 0, g };
}
export function applyTurn(p, q) {
  const o = structuredClone(p); o.goc.xoay = q.xoay; o.lung.xoay += q.vai; o.dau.xoay += q.dau; o.hong.len -= 0.006 * sin(PI * q.buoc);
  if (q.buoc > 0) { const n = max(1, Math.round(abs(q.g) / 75)), w = q.buoc * n, i = Math.floor(w), f = w - i, s = (i % 2 === 0) === q.g > 0 ? 'chanL' : 'chanR', kia = s === 'chanL' ? 'chanR' : 'chanL', nh = sin(PI * f); o[s].y += 0.034 * nh; o[s].ngua += 16 * nh; o[s].z += 0.020 * nh; o[kia].xoe += (q.g > 0) === (kia === 'chanL') ? 0 : 0; o.hong.sang += (s === 'chanL' ? -1 : 1) * 0.012 * nh; }
  return o;
}
