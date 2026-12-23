// Chuyển động mềm cho cả phim ("motionStyle": "fluid"). Ba việc, đều là hàm thuần theo thời gian nên tua xuôi, tua ngược vẫn giống nhau:
//   filterPose   lọc cả dãy tư thế theo "The Cartoon Animation Filter" (Wang và cộng sự, SIGGRAPH 2006): trừ đi gia tốc đã làm mượt,
//                nhờ đó tự có lấy đà trước khi động và dư âm sau khi dừng; thân, đầu, tay, bàn tay lệch nhịp nhau một chút
//   sway         dồn trọng tâm từ chân này sang chân kia theo nhịp không đều, thay cho lắc hình sin
//   rampProgress quãng đường có tăng tốc và hãm lại
const { exp, floor, max, min, sin } = Math;

const STEP = 0.05, REACH = 5; // 11 mẫu, trước và sau 0,25 giây; STEP chia hết cho 1/60 nên các khung dùng lại mẫu của nhau
const OFFSETS = Array.from({ length: 2 * REACH + 1 }, (_, i) => (i - REACH) * STEP);
const bell = (width, delay) => { const w = OFFSETS.map((o) => exp(-(((o + delay) / width) ** 2) / 2)), s = w.reduce((a, b) => a + b); return w.map((v) => v / s); };
const kernel = (strength, delay) => { const near = bell(0.04, delay), wide = bell(0.12, delay); return near.map((v, i) => v + strength * (v - wide[i])); }; // tổng luôn bằng 1: đứng yên thì giữ nguyên
export const KERNELS = { hips: kernel(0.25, 0), torso: kernel(0.6, 0), head: kernel(0.5, 0.03), arm: kernel(0.45, 0.02), hand: kernel(0.4, 0.06) };

const clamp01 = (v) => max(0, min(1, v));
const mix = (values, weights) => {
  const list = values.find(Array.isArray); if (!list) return values.reduce((s, v, i) => s + v * weights[i], 0);
  return list.map((_, k) => values.reduce((s, v, i) => s + (Array.isArray(v) ? v[k] : v) * weights[i], 0)); // độ nắm tay: một số chung hoặc bốn số theo ngón
};
const mixPart = (samples, part, weights) => Object.fromEntries(Object.keys(samples[REACH][part]).map((k) => [k, mix(samples.map((s) => s[part][k] ?? 0), weights)]));

function mixArm(samples, side) {
  const arms = samples.map((s) => s[side]), out = { ...arms[REACH] };
  for (const k of ['ha', 'dua', 'gap', 'van', 'sap', 'nhun', 'kt', 'kh']) out[k] = mix(arms.map((a) => a[k]), KERNELS.arm);
  out.co = mix(arms.map((a) => a.co), KERNELS.hand); out.nam = mix(arms.map((a) => a.nam), KERNELS.hand); out.xoe = mix(arms.map((a) => a.xoe), KERNELS.hand); out.cai = mix(arms.map((a) => a.cai ?? (Array.isArray(a.nam) ? a.nam[0] : a.nam)), KERNELS.hand);
  // điểm đặt bàn tay chỉ có nghĩa khi tay đang được giao điểm (kt > 0) và cùng hệ (theo đầu hay theo người): mẫu nào không hợp thì lấy mẫu hợp gần nhất
  const placed = arms.map((a, i) => i).filter((i) => arms[i].kt > 0.05).sort((a, b) => Math.abs(a - REACH) - Math.abs(b - REACH));
  if (placed.length) {
    const mode = arms[placed[0]].dau, valid = placed.filter((i) => arms[i].dau > 0.001 === mode > 0.001), nearest = arms.map((_, i) => arms[valid.reduce((best, j) => (Math.abs(j - i) < Math.abs(best - i) ? j : best))]);
    for (const k of ['toi', 'khuyu']) out[k] = mix(nearest.map((a) => a[k]), KERNELS.arm); for (const k of ['ngon', 'long']) out[k] = mix(nearest.map((a) => a[k]), KERNELS.hand); out.dau = mode;
  }
  for (const k of ['kt', 'kh', 'xoe', 'cai']) out[k] = clamp01(out[k]); out.nam = Array.isArray(out.nam) ? out.nam.map(clamp01) : clamp01(out.nam);
  return out;
}

// at(t) -> tư thế gốc; walking 0..1: đang đi thì hông và chân giữ nguyên để bàn chân không trượt
export function filterPose(at, t, walking) {
  const samples = OFFSETS.map((o) => at(t + o)), now = samples[REACH], hips = mixPart(samples, 'hong', KERNELS.hips); for (const k in hips) hips[k] += (now.hong[k] - hips[k]) * walking;
  return { ...now, goc: { ...now.goc }, hong: hips, lung: mixPart(samples, 'lung', KERNELS.torso), dau: mixPart(samples, 'dau', KERNELS.head), tayL: mixArm(samples, 'tayL'), tayR: mixArm(samples, 'tayR') };
}

const hash = (n) => { const s = sin(n * 127.1 + 311.7) * 43758.5453; return s - floor(s); };
export const drift = (t, seed) => { const i = floor(t), f = t - i, k = f * f * f * (f * (f * 6 - 15) + 10); return (hash(i + seed * 57) * (1 - k) + hash(i + 1 + seed * 57) * k) * 2 - 1; }; // nhiễu mượt -1..1

export function sway(p, t, seed, k) { // k: 1 lúc đứng, 0 lúc đi
  const side = drift(t * 0.42, seed) * k, turn = drift(t * 0.33, seed + 3) * k, nod = drift(t * 0.7, seed + 5) * k;
  p.hong.sang += side * 0.020; p.hong.len -= Math.abs(side) * 0.004; p.hong.nghieng += side * 2.6; p.hong.xoay += turn * 4; p.lung.nghieng -= side * 3.4; p.lung.xoay += turn * 2.5; p.lung.gap += nod * 1.6; p.dau.nghieng += side * 1.6; p.dau.xoay -= turn * 3.5; p.dau.gap -= nod * 1.4;
  return p;
}

export const RAMP = 0.4; // giây tăng tốc, giây hãm
export function rampProgress(x, total, ramp) { // 0..1 theo thời gian đã đi x trong tổng total
  if (!ramp) return clamp01(x / total); if (x <= 0) return 0; if (x >= total) return 1; const v = 1 / (total - ramp);
  return x < ramp ? (v * x * x) / (2 * ramp) : x > total - ramp ? 1 - (v * (total - x) ** 2) / (2 * ramp) : v * (x - ramp / 2);
}
