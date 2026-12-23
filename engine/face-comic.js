// Mặt kiểu truyện tranh hài: mặt nghỉ tỉnh bơ, biểu cảm phóng đại và lệch hai bên, đổi mặt bật nhanh rồi giữ yên.
// Bật cho cả phim bằng "faceStyle": "comic". Lông mày và ký hiệu (mồ hôi, gân giận...) vẽ lên lớp riêng nằm trên tóc.
//
// Cặp [a, b] là [bên phải, bên trái] của nhân vật.
//   lid 0..1 mí sụp · under 0..1 mí dưới đẩy lên · eye cỡ mắt · pupil cỡ con ngươi · look [ngang, dọc] -1..1
//   brow cao/thấp -1..1.5 · tilt >0 cau, <0 lo · smile -1..1 · skew -1..1 miệng lệch · open 0..1 · wide 0..1
//   eyes: normal | arc | shut | squeeze | spiral | sparkle · mouth: line | wave | grit | cat | tongue | o
//   blush, tears, sweat, vein, gloom, bags 0..1 · jolt: đầu nảy khi vào mặt này · loud: há miệng to hơn khi nói · still: không đảo mắt
const { PI, sin, cos, max, min, abs, floor, exp } = Math;
export const REST = { lid: [0.30, 0.30], under: 0, eye: 1, pupil: 1, look: [0, 0], brow: [0, 0], tilt: [0, 0], smile: 0.12, skew: 0, open: 0, wide: 0.35, eyes: 'normal', mouth: 'line', blush: 0, tears: 0, sweat: 0, vein: 0, gloom: 0, bags: 0, jolt: 0, loud: 1, still: 0 };
export const COMIC = {
  neutral: {},
  deadpan: { lid: [0.52, 0.52], pupil: 0.8, brow: [-0.25, -0.25], smile: 0, wide: 0.1, still: 1 },
  happy: { lid: [0.05, 0.05], under: 0.3, pupil: 1.25, brow: [0.6, 0.6], smile: 0.95, wide: 0.75, blush: 0.8, jolt: 0.03 },
  excited: { lid: [0, 0], eye: 1.15, eyes: 'sparkle', brow: [1, 1], smile: 1, open: 0.55, wide: 0.8, blush: 1, jolt: 0.07 },
  laughing: { eyes: 'arc', brow: [0.9, 0.9], smile: 1, open: 0.95, wide: 1, blush: 0.6, jolt: 0.05, loud: 1.3 },
  sad: { lid: [0.3, 0.3], pupil: 1.35, look: [0, -0.5], brow: [0.35, 0.35], tilt: [-1, -1], smile: -0.75, mouth: 'wave', wide: 0.3 },
  crying: { eyes: 'squeeze', brow: [0.2, 0.2], tilt: [-1.2, -1.2], smile: -1, open: 0.75, mouth: 'wave', wide: 0.8, tears: 1, blush: 0.6, jolt: 0.05 },
  angry: { lid: [0.22, 0.22], pupil: 0.8, brow: [-0.75, -0.75], tilt: [1.1, 1.1], smile: -0.7, wide: 0.7, skew: -0.3, jolt: 0.04, loud: 1.35 },
  furious: { lid: [0, 0], eye: 1.2, pupil: 0.42, brow: [-0.7, -0.7], tilt: [1.5, 1.5], smile: -0.6, mouth: 'grit', open: 0.35, wide: 1, vein: 1, blush: 1, jolt: 0.10, loud: 1.6 },
  surprised: { lid: [0, 0], eye: 1.18, pupil: 0.62, brow: [1.1, 1.1], smile: 0, mouth: 'o', open: 0.16, wide: 0.05, jolt: 0.06 },
  shocked: { lid: [0, 0], eye: 1.42, pupil: 0.3, brow: [1.5, 1.5], tilt: [-0.5, -0.5], smile: -0.2, mouth: 'o', open: 1, wide: 0.55, sweat: 1, gloom: 0.7, jolt: 0.15, still: 1 },
  panicked: { lid: [0, 0], eye: 1.3, pupil: 0.38, brow: [0.9, 0.9], tilt: [-1.2, -1.2], smile: -0.5, mouth: 'grit', open: 0.3, wide: 0.9, sweat: 1, jolt: 0.10 },
  sly: { lid: [0.55, 0.36], pupil: 0.95, look: [0.75, 0], brow: [-0.5, 0.9], tilt: [0.7, 0.1], smile: 0.8, skew: 0.8, wide: 0.6 },
  smug: { lid: [0.58, 0.58], under: 0.25, look: [0.2, -0.1], brow: [0.7, 0.7], smile: 0.9, mouth: 'cat', wide: 0.45, blush: 0.5, still: 1 },
  skeptical: { lid: [0.58, 0.05], eye: 1.05, pupil: 0.8, brow: [-0.7, 1.3], tilt: [0.6, -0.1], smile: -0.35, skew: -0.7, wide: 0.35, still: 1 },
  sideEye: { lid: [0.45, 0.45], pupil: 0.85, look: [0.95, 0.05], brow: [-0.3, -0.3], smile: -0.1, wide: 0.1, still: 1 },
  disgusted: { lid: [0.5, 0.2], under: 0.45, pupil: 0.7, brow: [-0.6, 0.3], tilt: [0.9, 0.5], smile: -0.8, skew: 0.7, mouth: 'wave', wide: 0.6, gloom: 0.45 },
  tired: { lid: [0.66, 0.66], pupil: 0.85, brow: [-0.1, -0.1], tilt: [-0.5, -0.5], smile: -0.3, wide: 0.25, bags: 1, still: 1 },
  determined: { lid: [0.18, 0.18], brow: [-0.55, -0.55], tilt: [0.8, 0.8], smile: 0.1, skew: 0.35, wide: 0.45 },
  shy: { lid: [0.2, 0.2], pupil: 1.1, look: [-0.7, -0.3], brow: [0.35, 0.35], tilt: [-0.9, -0.9], smile: 0.55, mouth: 'wave', wide: 0.5, blush: 1, sweat: 0.6 },
  pleading: { lid: [0, 0], eye: 1.2, eyes: 'sparkle', brow: [0.7, 0.7], tilt: [-1.2, -1.2], smile: -0.3, mouth: 'wave', wide: 0.12, blush: 1 },
  dizzy: { lid: [0, 0], eyes: 'spiral', eye: 1.1, brow: [0.4, -0.1], tilt: [-0.7, -0.7], smile: -0.2, mouth: 'wave', open: 0.3, wide: 0.6, sweat: 0.6 },
  gloomy: { lid: [0.55, 0.55], pupil: 0.6, look: [0, -0.4], tilt: [-0.7, -0.7], smile: -0.6, wide: 0.25, gloom: 1, still: 1 },
};
const POP = ['eye', 'pupil', 'brow', 'tilt', 'smile', 'open', 'skew'], lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => max(a, min(b, v));

export function comicFace(name) { const e = COMIC[name || 'neutral']; if (!e) throw new Error(`không có vẻ mặt "${name}" (có: ${Object.keys(COMIC).join(', ')})`); return { ...REST, ...e }; }
// chuyển mặt: hai khung nhắm mắt, bật quá đích rồi về đúng dáng sau khoảng 1/3 giây
export function blendComic(a, b, t) {
  if (t >= 0.45) return { ...b }; const k = clamp((t - 0.06) / 0.08, 0, 1), over = k < 1 ? k : 1 + 0.28 * exp(-14 * (t - 0.14)) * cos((t - 0.14) * 20), o = {};
  for (const f in b) { const q = POP.includes(f) ? over : k; o[f] = typeof b[f] === 'string' ? (k > 0.4 ? b[f] : a[f]) : Array.isArray(b[f]) ? b[f].map((v, i) => lerp(a[f][i], v, q)) : lerp(a[f], b[f], q); }
  if (t < 0.085) o.lid = [1, 1]; return o;
}
export const joltAt = (jolt, t) => (jolt && t >= 0 && t < 0.7 ? (t < 0.085 ? -jolt * sin((t / 0.085) * PI / 2) : jolt * 1.3 * exp(-7 * (t - 0.085)) * cos((t - 0.085) * 19 + 0.6)) : 0);

// d: { g, X, Y, PX, PY, skin, ink, browColor, eyeW, eyeH, female, browWeight, covered (đội mũ, khăn: mày không vượt vành), fringe (tóc mái: mày nằm trên tóc nên sáng và dày hơn) } ; m: ngữ cảnh lớp trên tóc
const path = (g, points, close) => { g.beginPath(); points.forEach((p, i) => (i ? (p.length === 4 ? g.quadraticCurveTo(...p) : p.length === 6 ? g.bezierCurveTo(...p) : g.lineTo(...p)) : g.moveTo(...p))); if (close) g.closePath(); };
const ink = (g, points, width, color) => { g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = 'round'; path(g, points); g.stroke(); };

export function drawComicEyes(d, m, s) {
  const { g, X, Y } = d, line = 13;
  if (s.gloom > 0.02) { const top = Y(1), low = Y(0.42), q = g.createLinearGradient(0, Y(0.85), 0, low); q.addColorStop(0, `rgba(58,40,104,${0.62 * s.gloom})`); q.addColorStop(1, 'rgba(58,40,104,0)'); g.fillStyle = q; g.fillRect(X(-75), top, X(75) - X(-75), low - top); g.globalAlpha = 0.55 * s.gloom; for (let i = 0; i < 6; i++) ink(g, [[X(26 + i * 6), Y(0.72)], [X(26 + i * 6), Y(0.50 + 0.05 * (i % 2))]], 5, '#3a2868'); g.globalAlpha = 1; }
  if (s.blush > 0.02) for (const k of [-1, 1]) { const x = X(k * 40), y = Y(0.315); g.globalAlpha = 0.42 * s.blush; g.fillStyle = '#f0605c'; g.beginPath(); g.ellipse(x, y, 52, 30, 0, 0, 7); g.fill(); g.globalAlpha = 0.75 * s.blush; for (const i of [-1, 0, 1]) ink(g, [[x + i * 24 + 8, y - 15], [x + i * 24 - 8, y + 15]], 6, '#c9403f'); g.globalAlpha = 1; }
  for (const i of [0, 1]) {
    const k = i ? 1 : -1, a = d.eyeW * (1 + (s.eye - 1) * 0.75), b = d.eyeH * s.eye, x = X(k * 21.5) + k * max(0, a - d.eyeW) * 0.55, y = Y(0.475) - b * 0.04, lid = clamp(s.lid[i], 0, 1);
    if (s.eyes === 'arc') ink(g, [[x - a * 0.95, y + b * 0.38], [x, y - b * 1.1, x + a * 0.95, y + b * 0.38]], line * 1.5, d.ink);
    else if (s.eyes === 'squeeze') ink(g, [[x + k * a * 0.85, y - b * 0.55], [x - k * a * 0.75, y], [x + k * a * 0.85, y + b * 0.5]], line * 1.5, d.ink);
    else if (s.eyes === 'shut' || lid > 0.9) { ink(g, [[x - a, y + b * 0.1], [x, y + b * 0.7, x + a, y + b * 0.1]], line * 1.35, d.ink); if (d.female) ink(g, [[x + k * a * 0.8, y + b * 0.3], [x + k * a * 1.15, y + b * 0.5]], line * 0.8, d.ink); }
    else {
      const ball = new Path2D(); ball.ellipse(x, y, a, b, 0, 0, 7); g.fillStyle = '#fffdf8'; g.fill(ball); g.save(); g.clip(ball);
      const px = x + s.look[0] * a * 0.55, py = y - s.look[1] * b * 0.5 + b * 0.05, r = a * 0.27 * s.pupil;
      if (s.eyes === 'spiral') { g.strokeStyle = d.ink; g.lineWidth = line * 0.75; g.beginPath(); for (let q = 0; q < 60; q++) { const w = q * 0.3, v = (q / 60) * 0.88; g.lineTo(x + cos(w * k) * a * v, y + sin(w * k) * b * v); } g.stroke(); }
      else if (s.eyes === 'sparkle') { const q = a * 0.66; g.fillStyle = d.ink; g.beginPath(); g.ellipse(px, py, q, q * 1.36, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; for (const [u, v, w] of [[-0.32, -0.45, 0.34], [0.35, 0.35, 0.2], [-0.25, 0.62, 0.11]]) { g.beginPath(); g.ellipse(px + u * q, py + v * q * 1.3, w * q, w * q * 1.36, 0, 0, 7); g.fill(); } }
      else { g.fillStyle = d.ink; g.beginPath(); g.ellipse(px, py, r, r * 1.36, 0, 0, 7); g.fill(); if (r > a * 0.24) { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(px - r * 0.3, py - r * 0.5, r * 0.28, r * 0.36, 0, 0, 7); g.fill(); } }
      if (lid > 0.02) { const at = y - b + 2 * b * lid, slope = clamp(s.tilt[i], -1, 1) * k * b * 0.20; g.fillStyle = d.skin; path(g, [[x - a * 1.3, y - b * 1.4], [x + a * 1.3, y - b * 1.4], [x + a * 1.3, at - slope], [x - a * 1.3, at + slope]], 1); g.fill(); g.fillStyle = 'rgba(60,20,60,.14)'; g.fill(); ink(g, [[x - a * 1.3, at + slope], [x + a * 1.3, at - slope]], line, d.ink); }
      if (s.under > 0.02) { const at = y + b - 2 * b * s.under * 0.6; g.fillStyle = d.skin; path(g, [[x - a * 1.3, y + b * 1.4], [x - a * 1.3, at + b * 0.25], [x, at - b * 0.25, x + a * 1.3, at + b * 0.25], [x + a * 1.3, y + b * 1.4]], 1); g.fill(); ink(g, [[x - a * 1.3, at + b * 0.25], [x, at - b * 0.25, x + a * 1.3, at + b * 0.25]], line * 0.9, d.ink); }
      g.restore(); g.strokeStyle = d.ink; g.lineWidth = line; g.stroke(ball);
      if (d.female) for (const [u, v] of [[0.72, -0.72], [0.95, -0.36]]) ink(g, [[x + k * a * u, y + b * v], [x + k * a * (u + 0.34), y + b * (v - 0.30)]], line * 0.9, d.ink);
    }
    if (s.bags > 0.02) { g.globalAlpha = s.bags; ink(g, [[x - a * 0.7, y + b * 1.26], [x, y + b * 1.6, x + a * 0.7, y + b * 1.26]], line * 0.7, d.ink); ink(g, [[x - a * 0.4, y + b * 1.52], [x, y + b * 1.78, x + a * 0.4, y + b * 1.52]], line * 0.5, d.ink); g.globalAlpha = 1; }
    if (s.tears > 0.02) { const w = 24 * s.tears, y0 = y + b * 0.35, y1 = Y(0.06); g.fillStyle = 'rgba(128,208,250,.92)'; path(g, [[x - w, y0], [x - w * 1.3, (y0 + y1) / 2, x - w * 1.5, y1], [x, y1 + 26, x + w * 1.5, y1], [x + w * 1.3, (y0 + y1) / 2, x + w, y0]], 1); g.fill(); ink(g, [[x - w * 0.2, y0 + 24], [x - w * 0.35, y1 - 24]], 7, '#ffffff'); }
    // lông mày: viền màu da để nổi trên tóc
    const by = Y(d.covered ? 0.638 : 0.645) - (d.covered ? min(s.brow[i], 0.35) * 0.05 : s.brow[i] * 0.07) * d.PY - (d.covered ? 0 : max(0, s.eye - 1.1) * d.eyeH * 0.7), lean = k * s.tilt[i] * 34, h = d.fringe ? max(d.browWeight, 34) : d.browWeight, mx = d.eyeW * 1.12, arch = 20 + 12 * max(0, s.brow[i]) - 14 * max(0, s.tilt[i]);
    const brow = [[x - k * mx, by + k * lean + h * 0.4], [x - k * mx * 0.1, by - arch - h * 0.55, x + k * mx * 1.1, by - k * lean + 4], [x - k * mx * 0.05, by - arch + h * 0.9, x - k * mx, by + k * lean + h * 1.3]];
    m.lineJoin = 'round'; path(m, brow, 1); m.strokeStyle = d.skin; m.lineWidth = d.fringe ? 12 : 18; m.stroke(); m.fillStyle = d.browColor; m.fill(); if (!d.fringe) { m.strokeStyle = d.ink; m.lineWidth = 6; m.stroke(); }
  }
  if (s.vein > 0.02) { m.save(); m.translate(X(d.covered ? 50 : 38), Y(d.covered ? 0.60 : 0.80)); m.scale(s.vein, s.vein); for (let i = 0; i < 4; i++) { m.rotate(PI / 2); for (const [w, c] of [[26, '#fff6ee'], [14, '#d8202c']]) ink(m, [[12, 46], [14, 14, 46, 12]], w, c); } m.restore(); }
  if (s.sweat > 0.02) for (const [az, v, q] of [[47, 0.70, 1], [-46, 0.62, 0.7]]) { if (q < 1 && s.sweat < 0.8) continue; const x = X(az), y = Y(v), r = 24 * q * (0.6 + 0.4 * s.sweat); path(m, [[x, y - r * 2.4], [x + r * 1.5, y, x, y + r * 0.9], [x - r * 1.5, y, x, y - r * 2.4]], 1); m.fillStyle = '#aee3fb'; m.fill(); m.strokeStyle = d.ink; m.lineWidth = 7; m.lineJoin = 'round'; m.stroke(); }
}

export function drawComicMouth(d, s, talking) {
  const { g, X, Y, PX, PY } = d, line = 13, w = (0.040 + 0.105 * s.wide) * PX, x = X(2) + s.skew * w * 0.35, y = Y(0.200), bow = s.smile * 34, tilt = s.skew * 20, left = [x - w, y - bow * 0.8 + tilt], right = [x + w, y - bow * 0.8 - tilt], open = clamp(s.open, 0, 1.25);
  if (s.mouth === 'grit' && !talking) { // nghiến răng
    const h = (0.035 + 0.10 * open) * PY, box = [[left[0], left[1] - h * 0.4], [x, y - h * 0.75 + bow * 0.5, right[0], right[1] - h * 0.4], [right[0] + 14, y + h * 0.2, right[0], right[1] + h * 0.7], [x, y + h * 1.0 + bow * 0.4, left[0], left[1] + h * 0.7], [left[0] - 14, y + h * 0.2, left[0], left[1] - h * 0.4]];
    path(g, box, 1); g.fillStyle = '#fffdf6'; g.fill(); g.save(); g.clip(); ink(g, [[left[0] - 20, y + h * 0.12], [right[0] + 20, y + h * 0.12]], line * 0.6, d.ink); for (let i = 1; i < 6; i++) ink(g, [[x - w + (2 * w * i) / 6, y - h * 1.4], [x - w + (2 * w * i) / 6, y + h * 1.4]], line * 0.5, d.ink); g.restore(); path(g, box, 1); g.strokeStyle = d.ink; g.lineWidth = line; g.stroke(); return;
  }
  if (open > 0.06) {
    const round = s.mouth === 'o' && !talking, h = (0.03 + (round ? 0.17 : 0.155) * open) * PY, hole = new Path2D();
    if (round) hole.ellipse(x, y + h * 0.22, w * (0.45 + 0.35 * open), h * 0.62, 0, 0, 7);
    else { hole.moveTo(...left); hole.quadraticCurveTo(x, y + bow * 0.45 - 6, ...right); hole.bezierCurveTo(x + w * 0.95, y + h * 1.2 - tilt * 0.4, x - w * 0.95, y + h * 1.2 + tilt * 0.4, ...left); }
    g.fillStyle = '#6a1622'; g.fill(hole); g.save(); g.clip(hole); g.fillStyle = '#e2696c'; g.beginPath(); g.ellipse(x, y + h * (round ? 0.75 : 1.0), w * 0.62, h * 0.40, 0, 0, 7); g.fill();
    if (!round && open > 0.16) { g.fillStyle = '#fffdf6'; path(g, [[left[0], left[1] - 6], [x, y + bow * 0.45 - 10, right[0], right[1] - 6], [right[0], right[1] + h * 0.2], [x, y + bow * 0.45 + h * 0.2, left[0], left[1] + h * 0.2]], 1); g.fill(); }
    g.restore(); g.strokeStyle = d.ink; g.lineWidth = line; g.stroke(hole); return;
  }
  if (s.mouth === 'cat') ink(g, [left, [x - w * 0.5, y + bow * 0.9, x, y - bow * 0.15], [x + w * 0.5, y + bow * 0.9, ...right]], line * 1.1, d.ink);
  else if (s.mouth === 'wave') { const p = [left]; for (let i = 1; i <= 6; i++) { const u = i / 6, base = y - bow * 0.8 * (1 - 4 * (u - u * u) * 1.6) + tilt * (1 - 2 * u), uh = (i - 0.5) / 6; p.push([x - w + 2 * w * uh, y - bow * 0.8 * (1 - 4 * (uh - uh * uh) * 1.6) + tilt * (1 - 2 * uh) + (i % 2 ? 17 : -17), x - w + 2 * w * u, base]); } ink(g, p, line * 1.05, d.ink); }
  else { ink(g, [left, [x, y + bow * 0.95, ...right]], line * 1.1, d.ink); if (abs(s.smile) > 0.5) { const e = s.skew < 0 ? left : right, q = e === left ? -1 : 1; ink(g, [[e[0] + q * 2, e[1] - 16], [e[0] + q * 16, e[1], e[0] + q * 2, e[1] + 12]], line * 0.7, d.ink); } }
  if (s.mouth === 'tongue') { path(g, [[x + w * 0.05, y + bow * 0.35], [x + w * 0.1, y + bow * 0.4 + 62, x + w * 0.42, y + bow * 0.35 + 34], [x + w * 0.62, y + 18, x + w * 0.6, y + bow * 0.1]], 1); g.fillStyle = '#e8747a'; g.fill(); g.strokeStyle = d.ink; g.lineWidth = line * 0.8; g.stroke(); }
}
