// Trang dựng phim: ?film=<tên>&style=toon|scifi (thêm &play để xem chạy). Giao ước với tools/render.js: DUR, READY, render(t), grab(t, w, h).
// Lớp vẽ, từ dưới lên: nền SVG (đi theo máy quay, chậm hơn nhân vật) -> nhân vật và đạo cụ 3D có bóng -> tiền cảnh SVG -> chữ.
// Nền gồm tối đa 4 file: <tên>-back, -wind (cây cối, đung đưa theo gió), -near (đứng yên, che gốc cây), -front (sương, cỏ sát ống kính).
import { THREE } from '../vendor/moodreel/kit/three.js';
import { Character } from './character.js';
import { Performer } from './acting.js';
import { buildSet } from './sets.js';
import { DepthOfField } from './depth.js';
import { CLIPS, GESTURES, addMotion, smooth, ease, lerp, clamp } from './poses.js';
import { buildTimeline } from './timeline.js';
import { STYLES, SHARED } from './materials.js';
import { drift } from './fluid.js';

const Q = new URLSearchParams(location.search), W = 1920, H = 1080, V = (x, y, z) => new THREE.Vector3(x, y, z), J = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('không mở được ' + u); return r.json(); };
const DAI_MAC_DINH = { wave: 2.0, point: 1.5, openArms: 2.4, talk: 2, crossArms: 3, handsOnHips: 2.5, rubHands: 2.4, bow: 1.8, cry: 3, laugh: 2.2, scratchHead: 1.9, surprised: 1.5, offer: 1.8, cheer: 2.4, kneel: 3, sit: 4, hush: 1.8, write: 3, search: 4, cower: 3, fall: 3 };
const PPM = 296, DAT = 900; // trong ảnh nền SVG: 1 mét = 296 px, mặt đất ở y = 900

const cv = document.getElementById('c'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
function anh(u) { return new Promise((r, x) => { const i = new Image(); i.onload = () => { const k = document.createElement('canvas'), s = Math.min(1, 1); k.width = i.naturalWidth * s; k.height = i.naturalHeight * s; k.getContext('2d').drawImage(i, 0, 0, k.width, k.height); r(k); }; i.onerror = () => x(new Error('không mở được ảnh ' + u)); i.src = u; }); }

async function nap() {
  const slug = Q.get('film'), phim = await J(`/input/${slug}/film.json`), pc_ten = Q.get('style') || phim.style || 'toon', pc = STYLES[pc_ten], nen_pc = phim.backgroundStyle || pc_ten; // nền có thể lấy từ phong cách khác
  let dur = {}, khau = {}; try { const d = await J(`/output/${slug}/voice/visemes.json`); for (const k in d) { dur[k] = d[k].duration; khau[k] = d[k]; } } catch { /* chưa có giọng: dùng ước lượng */ }
  const TG = buildTimeline(phim, dur); await document.fonts.load('800 40px "Baloo 2"', 'Đốt'); await document.fonts.load('700 40px "Noto Sans JP"', '検').catch(() => 0);
  // ---- nhân vật
  const NV = {}; for (const [ten, c] of Object.entries(phim.characters)) if (!c.voiceOnly) { NV[ten] = await Character.load(`/output/${slug}/models/${pc_ten}/${c.character}`, pc_ten); NV[ten].stepRate = (phim.fps ?? 24) % 24 ? 60 : 48; if (phim.faceStyle === 'comic') NV[ten].enableComicFace(); }
  for (const a of new Set(phim.scenes.flatMap((c) => (c.events || []).map((v) => v.action)))) if (a && !['walk', 'run', 'turn'].includes(a) && !GESTURES[a]) addMotion(a, await J(`/assets/motions/${a}.json`));
  for (const a of new Set([...(phim.motionStyle === 'rpg' ? ['idle', 'walk', 'jog'] : []), phim.gait?.clip, ...phim.scenes.flatMap((c) => (c.events || []).map((v) => v.gait?.clip))])) if (a && !CLIPS[a]) addMotion(a, await J(`/assets/motions/${a}.json`)); // dáng đứng, dáng đi cả người // động tác không có trong poses.js là clip
  const rpg = phim.motionStyle === 'rpg', mem = rpg || phim.motionStyle === 'fluid', nhip = phim.poseRate ?? (mem ? phim.fps ?? 24 : 12); // số dáng nhân vật mỗi giây: 12 kiểu hoạt hình vẽ tay, 24 mượt
  const KHOI = {}; if (nen_pc === '3d') for (const c of TG.scenes) KHOI[c.scene.background] ||= buildSet(c.scene.background); // bối cảnh 3D đứng chung cảnh với nhân vật
  const NEN = {}; if (nen_pc !== '3d') for (const c of TG.scenes) for (const lop of ['back', 'wind', 'near', 'front']) { const k = `${c.scene.background}-${lop}`; if (!(k in NEN)) NEN[k] = await anh(`/assets/backgrounds/${nen_pc}/${k}.svg`).catch((e) => { if (lop === 'back') throw e; return null; }); }
  const VAT = {}; for (const c of phim.scenes) for (const v of c.props || []) VAT[v.image] ||= await anh(v.image.startsWith('/') ? v.image : `/assets/props/${v.image}.svg`);
  // ---- sân khấu 3D
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true, premultipliedAlpha: true }); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setClearColor(0, 0);
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, W / H, 0.05, 80), den = new THREE.DirectionalLight('#fff', Math.PI); den.castShadow = true; den.shadow.mapSize.set(2048, 2048); den.shadow.bias = -0.0006; den.shadow.normalBias = 0.014; Object.assign(den.shadow.camera, { left: -3.2, right: 3.2, top: 2.6, bottom: -2.2, near: 0.1, far: 14 }); s.add(den, den.target);
  const san = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.16, color: '#2a1838' })); san.rotation.x = -Math.PI / 2; san.receiveShadow = true; s.add(san);
  for (const n in NV) { s.add(NV[n].root); NV[n].root.visible = false; } for (const k in KHOI) s.add(KHOI[k].group);
  const net = nen_pc === '3d' ? new DepthOfField() : null, gan = new THREE.Scene(); if (net) Object.assign(den.shadow.camera, { left: -6, right: 6, top: 5, bottom: -4.5, far: 18 }); for (const k in KHOI) if (KHOI[k].near) gan.add(KHOI[k].near); // gan: tiền cảnh mờ, vẽ sau cùng
  let kt = [0, 0]; const co = (w, h) => { if (kt[0] === w && kt[1] === h) return; kt = [w, h]; r.setSize(w, h, false); SHARED.khung.value.set(w, h); SHARED.ti_le.value = h / 1080; }; co(W, H);

  // ---- chuẩn bị từng cảnh
  const CANH = TG.scenes.map((c, ic) => {
    const D = {}, viec = (c.scene.events || []).map((v) => { if (!v.actor || !phim.characters[v.actor]) throw new Error(`${c.id}: sự kiện thiếu nhân vật đúng tên: ${JSON.stringify(v)}`); if (v.action && !['walk', 'run', 'turn'].includes(v.action) && !GESTURES[v.action]) throw new Error(`${c.id}: không có động tác "${v.action}"`); return { ...v, t: c.resolve(v.at), duration: v.duration ?? (v.until != null ? c.resolve(v.until) - c.resolve(v.at) : DAI_MAC_DINH[v.action] ?? GESTURES[v.action]?.duration) }; });
    (c.scene.cast || []).forEach((d, i) => {
      const thoai = (c.scene.dialogue || []).filter((x) => x.actor === d.actor && x.text).map((x) => ({ ...c.lines[x.id], ...(khau[x.id] || {}), id: x.id }));
      D[d.actor] = new Performer({ ten: d.actor, H: NV[d.actor].meta.height, Hc: NV[d.actor].meta.bodyHeight, vat: NV[d.actor].meta.isObject, x: d.x ?? 0, y: d.y ?? 0, z: d.z ?? 0, huong: d.facing ?? 0, gait: phim.gait, comic: phim.faceStyle === 'comic', fluid: mem, rpg, mat0: d.emotion || 'neutral', viec: viec.filter((v) => v.actor === d.actor).sort((a, b) => a.t - b.t), thoai, pha: i * 1.37 + ic * 0.7, ai: (n) => { if (!D[n]) throw new Error(`${c.id}: "${n}" không có mặt trong cảnh`); return D[n]; } });
    });
    const may = (c.scene.shots || [{ at: 0, size: 'wide' }]).map((m) => ({ ...m, t: c.resolve(m.at) })).sort((a, b) => a.t - b.t);
    const chu = (c.scene.titles || []).map((x) => ({ ...x, t: c.resolve(x.at), duration: x.duration ?? (x.until != null ? c.resolve(x.until) - c.resolve(x.at) : 2.5) }));
    const vat = (c.scene.props || []).map((v) => { const k = VAT[v.image], tx = new THREE.CanvasTexture(k); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; const rg = v.width ?? 0.4, m = new THREE.Mesh(new THREE.PlaneGeometry(rg, (rg * k.height) / k.width), new THREE.MeshBasicMaterial({ map: tx, transparent: true, alphaTest: v.glow ? 0.01 : 0.35, depthWrite: !v.glow, side: THREE.DoubleSide })); if (v.anchor) m.geometry.translate((0.5 - v.anchor[0]) * rg, ((v.anchor[1] - 0.5) * rg * k.height) / k.width, 0); /* anchor: điểm [ngang, dọc] 0..1 trên ảnh nằm đúng vị trí đặt, và là tâm khi xoay tilt */ m.castShadow = !v.glow && !v.rotate; m.visible = false; if (v.rotate) m.renderOrder = -1; /* tường, sàn vẽ trước để bóng người đổ lên trên */ s.add(m); return { ...v, m, t: c.resolve(v.at ?? 0), until: v.until != null ? c.resolve(v.until) : 1e9, cao: (rg * k.height) / k.width }; });
    const phu = (c.scene.dialogue || []).filter((x) => x.text).map((x) => ({ text: x.text, note: x.note, actor: x.actor, tu: c.lines[x.id].start, den: Math.max(c.lines[x.id].end + 0.25, c.lines[x.id].start + 1.3) })); phu.forEach((p, i) => { if (phu[i + 1]) p.den = Math.min(p.den, phu[i + 1].tu - 0.03); });
    return { ...c, D, may, chu, vat, phu };
  });

  // ---- máy quay: mỗi cỡ cảnh suy ra từ vị trí nhân vật, nên đổi chỗ đứng không phải chỉnh lại máy
  function khung_hinh(C, m, t) {
    const ten = m.target ? [].concat(m.target) : Object.keys(C.D), P = ten.map((n) => { const [x, z] = C.D[n].positionAt(t); return { x, y: C.D[n].y, z, H: NV[n].meta.height, hh: NV[n].meta.headHeight, h: C.D[n].facingAt(t) }; }), gx = P.reduce((a, p) => a + p.x, 0) / (P.length || 1), gz = P.reduce((a, p) => a + p.z, 0) / (P.length || 1), gy = P.reduce((a, p) => a + p.y, 0) / (P.length || 1), Hm = Math.max(1.6, ...P.map((p) => p.H)), rong = P.length ? Math.max(...P.map((p) => p.x)) - Math.min(...P.map((p) => p.x)) : 0, f = m.fov ?? 26, /* fov rộng: máy tiến lại gần, chiều sâu rõ hơn mà nhân vật vẫn cỡ cũ */ tg = Math.tan((f / 2) * Math.PI / 180), xa = (cao) => cao / (2 * tg);
    const goc = ((m.angle ?? 0) * Math.PI) / 180, cao_may = m.height ?? 0; let nh, d, p0 = P[0];
    if (m.size === 'close') { nh = V(p0.x, p0.y + p0.H - p0.hh * 0.50, p0.z); d = xa(p0.hh * 2.05); }
    else if (m.size === 'medium') { nh = V(gx, gy + Hm * 0.735, gz); d = Math.max(xa(Hm * 0.70), xa((rong + 1.0) * H / W)); }
    else if (m.size === 'two') { nh = V(gx, gy + Hm * 0.66, gz); d = Math.max(xa(Hm * 0.92), xa((rong + 1.15) * H / W)); }
    else if (m.size === 'overShoulder') { // sau vai m.shoulder, nhìn sang m.target
      const [vx, vz] = C.D[m.shoulder].positionAt(t), Hv = NV[m.shoulder].meta.height, tu = V(vx, 0, vz), den_ = V(p0.x, 0, p0.z), h = den_.clone().sub(tu).setY(0).normalize(), ben = V(-h.z, 0, h.x).multiplyScalar(m.side === 'left' ? 1 : -1), mat = tu.clone().addScaledVector(h, -(m.distance ?? 1.25)).addScaledVector(ben, m.sideOffset ?? 0.78).setY(C.D[m.shoulder].y + Hv * 0.99); return { mat, nhin: V(p0.x, p0.y + p0.H * 0.80, p0.z).addScaledVector(ben, -0.26), f: 30 };
    } else { nh = V(m.x ?? gx, gy + Hm * 0.60, m.z ?? gz); d = Math.max(xa(Hm * 1.42), xa((rong + 1.9) * H / W)); if (m.width) d = xa((m.width * H) / W); }
    d /= m.zoom ?? 1; nh.x += (m.offsetX ?? 0) * d * tg * W / H; nh.y += (m.offsetY ?? 0) * d * tg; return { mat: V(nh.x + Math.sin(goc) * d, nh.y + Hm * 0.045 + cao_may, nh.z + Math.cos(goc) * d), nhin: nh, f };
  }
  function may_quay(C, t) {
    let i = 0; C.may.forEach((m, j) => { if (m.t <= t + 1e-6) i = j; }); const goc = C.may[i], m = mem ? { ...goc, pushIn: goc.pushIn ?? 0.035, orbit: goc.orbit ?? (i % 2 ? -3.5 : 3.5) } : goc, /* máy luôn trôi nhẹ, hai cảnh liền nhau trôi ngược chiều */ truoc = C.may[i - 1], di_chuyen = (m.target ? [].concat(m.target) : []).some((n) => C.D[n]?.segments.some((d) => d.k !== 'turn' && d.t1 > m.t)), giu = m.follow ?? di_chuyen ? t : m.t, a = khung_hinh(C, m, giu), het = C.may[i + 1]?.t ?? C.duration, u = clamp((t - m.t) / Math.max(0.1, het - m.t), 0, 1);
    const troi = mem ? u : ease(u); // mềm: máy đang trôi sẵn khi cắt vào, không khởi động lại từ số 0
    if (m.pushIn) { const k = m.pushIn * troi * 0.6 + m.pushIn * u * 0.4; a.mat.lerp(a.nhin, k); } if (m.truck) a.mat.x += m.truck * (u - 0.5), a.nhin.x += m.truck * (u - 0.5) * 0.7;
    if (m.orbit) { const q = (m.orbit * Math.PI / 180) * (troi - 0.5), v = a.mat.clone().sub(a.nhin).applyAxisAngle(V(0, 1, 0), q); a.mat.copy(a.nhin).add(v); }
    if (m.blend && truoc) { const b = khung_hinh(C, truoc, truoc.follow ? t : truoc.t), k = smooth(t, m.t, m.t + m.blend); a.mat.lerpVectors(b.mat, a.mat, k); a.nhin.lerpVectors(b.nhin, a.nhin, k); a.f = lerp(b.f, a.f, k); }
    if (m.shake && t - m.t < 0.5) { const k = (1 - (t - m.t) / 0.5) * m.shake; a.nhin.x += Math.sin(t * 83) * k; a.nhin.y += Math.cos(t * 97) * k; }
    if (mem) { const d = a.mat.distanceTo(a.nhin), k = (m.handheld ?? 1) * d * 0.004; a.mat.x += drift(t * 0.45, 71) * k * 1.6; a.mat.y += drift(t * 0.38, 72) * k; a.nhin.x += drift(t * 0.6, 73) * k; a.nhin.y += drift(t * 0.7, 74) * k; } return { ...a, index: i, shot: m, start: khung_hinh(C, m, m.t).mat }; // tay người cầm máy
  }

  // ---- thiêu thân lượn quanh đèn: tâm (cx, cy), bán kính R, `so` con
  function thieu_than(cx, cy, R, so, t, hat, co) {
    for (let i = 0; i < so; i++) { const a = hat + i * 2.39, v = 1.5 + ((i * 0.618) % 1) * 1.6, r = R * (0.35 + 0.65 * Math.abs(Math.sin(t * 0.61 * v + a * 1.7))), goc = t * v * (i % 2 ? -1.35 : 1.35) + a, x = cx + Math.cos(goc) * r + Math.sin(t * 7.3 + a) * R * 0.06, y = cy + Math.sin(goc) * r * 0.62 + Math.cos(t * 9.1 + a * 3) * R * 0.07, canh = 0.35 + 0.65 * Math.abs(Math.sin(t * 24 + a)), z = co * (6.5 + (i % 3) * 1.6);
      g.save(); g.translate(x, y); g.rotate(Math.sin(t * 3 + a) * 0.7); g.fillStyle = '#fff3cf'; g.strokeStyle = '#5a4636'; g.lineWidth = Math.max(1, z * 0.16); for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * z * 0.62 * canh, -z * 0.18, z * 0.66 * canh, z * 0.86, s * 0.45, 0, 7); g.fill(); g.stroke(); } g.fillStyle = '#5a4636'; g.beginPath(); g.ellipse(0, 0, z * 0.2, z * 0.62, 0, 0, 7); g.fill(); g.restore(); }
  }

  // ---- chữ
  const FONT = (w, c) => `${w} ${c}px "Baloo 2", "Noto Sans JP", sans-serif`;
  const xuong_dong = (s, max) => { const o = []; for (const d of String(s).split('\n')) { let l = ''; for (const w of d.split(' ')) { const n = l ? l + ' ' + w : w; if (g.measureText(n).width > max && l) { o.push(l); l = w; } else l = n; } o.push(l); } if (o.length === 2 && !String(s).includes('\n')) { const all = o.join(' ').split(' '); let best = null; for (let i = 1; i < all.length; i++) { const a = g.measureText(all.slice(0, i).join(' ')).width, b = g.measureText(all.slice(i).join(' ')).width; if (Math.max(a, b) <= max && (!best || Math.max(a, b) < best[0])) best = [Math.max(a, b), all.slice(0, i).join(' '), all.slice(i).join(' ')]; } if (best) return best.slice(1); } return o; };
  const vien_chu = (s, x, y, c, mau, day = 0.2) => { g.lineJoin = 'round'; g.lineWidth = c * day; g.strokeStyle = pc.muc; g.strokeText(s, x, y); g.fillStyle = mau; g.fillText(s, x, y); };
  function phu_de(C, t) {
    const p = C.phu.find((p) => t >= p.tu - 0.02 && t < p.den); if (!p) return; const c = 54, mau = phim.characters[p.actor]?.subtitleColor || '#ffffff'; g.font = FONT(800, c); g.textAlign = 'center'; const ds = xuong_dong(p.text, 1500), y0 = 1000 - (ds.length - 1) * c * 1.12 - (p.note ? 40 : 0), k = ease(clamp((t - p.tu + 0.02) / 0.10, 0, 1));
    g.globalAlpha = k; const rg = Math.max(...ds.map((d) => g.measureText(d).width)) + 70; g.fillStyle = 'rgba(24,14,30,.46)'; g.beginPath(); g.roundRect(W / 2 - rg / 2, y0 - c * 0.98, rg, ds.length * c * 1.12 + 22, 24); g.fill(); ds.forEach((d, i) => vien_chu(d, W / 2, y0 + i * c * 1.12, c, mau, 0.17));
    if (p.note && t > p.tu + 0.45) { g.font = FONT(700, 36); vien_chu(p.note, W / 2, 1000 + 30, 36, '#ffe9c4', 0.2); } g.globalAlpha = 1;
  }
  const nay_ = (u) => { u = clamp(u, 0, 1); const s1 = 1.9; return 1 + (s1 + 1) * (u - 1) ** 3 + s1 * (u - 1) ** 2; };
  function chu_canh(C, t) {
    for (const x of C.chu) { const u = t - x.t; if (u < 0 || u > x.duration) continue; const k = nay_(u / 0.34), ra = 1 - smooth(u, x.duration - 0.22, x.duration); g.save(); g.globalAlpha = clamp(u / 0.12, 0, 1) * ra;
      if (x.kind === 'card') { // thẻ nhân vật kiểu game: { name, stats: [[nhãn, giá trị, phần trăm]], color, side, y }
        const w = 560, h = 116 + x.stats.length * 78, px = x.side === 'left' ? 110 : W - w - 110, py = x.y ?? 170; g.translate(px + w / 2, py + h / 2); g.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k); g.translate(-w / 2, -h / 2); g.fillStyle = '#fffaf0'; g.strokeStyle = pc.muc; g.lineWidth = 7; g.beginPath(); g.roundRect(0, 0, w, h, 26); g.fill(); g.stroke(); g.save(); g.clip(); g.fillStyle = x.color || '#ffcf3f'; g.fillRect(0, 0, w, 88); g.restore(); g.beginPath(); g.moveTo(0, 88); g.lineTo(w, 88); g.stroke(); g.font = FONT(800, 46); g.textAlign = 'center'; g.fillStyle = pc.muc; g.fillText(x.name, w / 2, 62);
        x.stats.forEach(([a, b, q], i) => { const y = 136 + i * 78; g.font = FONT(700, 34); g.textAlign = 'left'; g.fillStyle = pc.muc; g.fillText(a, 34, y); g.textAlign = 'right'; g.fillStyle = '#c2263a'; g.font = FONT(800, 38); g.fillText(b, w - 34, y); g.fillStyle = '#e7dccb'; g.beginPath(); g.roundRect(34, y + 14, w - 68, 18, 9); g.fill(); g.fillStyle = x.color || '#ffcf3f'; g.beginPath(); g.roundRect(34, y + 14, Math.max(18, (w - 68) * (q / 100) * smooth(u, 0.25 + i * 0.15, 0.8 + i * 0.15)), 18, 9); g.fill(); });
      } else if (x.kind === 'label') { g.font = FONT(800, 44); g.textAlign = 'center'; const w = g.measureText(x.text).width + 64; g.translate(W / 2, x.y ?? 120); g.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k); g.fillStyle = x.color || '#ffe071'; g.strokeStyle = pc.muc; g.lineWidth = 6; g.beginPath(); g.roundRect(-w / 2, -40, w, 74, 37); g.fill(); g.stroke(); g.fillStyle = pc.muc; g.fillText(x.text, 0, 15); }
      else if (x.kind === 'credit') { g.font = FONT(700, 30); g.textAlign = 'right'; g.globalAlpha *= 0.95; vien_chu(x.text, W - 48, x.y ?? 60, 30, '#fff', 0.22); }
      else { const c = x.fontSize ?? 150; g.textAlign = 'center'; g.font = FONT(800, c); const ds = xuong_dong(x.text, 1700); g.translate(W / 2, x.y ?? 470); g.scale(0.55 + 0.45 * k, 0.55 + 0.45 * k); ds.forEach((d, i) => vien_chu(d, 0, (i - (ds.length - 1) / 2) * c * 0.98, c, x.color || '#ffe071', 0.2)); if (x.subtext) { g.font = FONT(700, c * 0.3); vien_chu(x.subtext, 0, ((ds.length - 1) / 2) * c * 0.98 + c * 0.55, c * 0.3, '#fff', 0.24); } }
      g.restore(); }
  }

  // ---- một khung hình
  window.DUR = TG.duration; window.NV = NV; let cu = null;
  window.render = (t) => {
    t = clamp(t, 0, TG.duration - 1e-4); const C = CANH.find((c) => t < c.start + c.duration) || CANH.at(-1), u = t - C.start, h = Math.floor(u * nhip + 1e-4) / nhip; SHARED.hinh.value = Math.floor(u * 12 + 1e-4); // máy quay luôn mượt, nét viền rung 12 lần/giây
    if (cu !== C) { cu = C; SHARED.anh_sang.value.set(C.scene.lightColor || '#ffffff'); for (const v of C.vat) v.m.material.color.set(v.glow ? '#ffffff' : C.scene.lightColor || '#ffffff'); for (const n in NV) NV[n].root.visible = !!C.D[n]; for (const k in KHOI) KHOI[k].group.visible = k === C.scene.background; CANH.forEach((c) => c.vat.forEach((v) => (v.m.visible = false))); for (const n in C.D) { const d = C.D[n]; d.f = (x) => d.poseAt(x); } }
    const m = may_quay(C, u), gio_canh = C.scene.wind ?? 0;
    for (const n in C.D) { const [x, z] = C.D[n].positionAt(h); C.D[n].huong_may = Math.atan2(m.mat.x - x, m.mat.z - z) * 180 / Math.PI; NV[n].update(h, C.D[n].f, 0); NV[n].blow(t, gio_canh); NV[n].face.draw(C.D[n].faceAt(h)); }
    cam.position.copy(m.mat); cam.fov = m.f; cam.updateProjectionMatrix(); cam.lookAt(m.nhin); cam.updateMatrixWorld();
    den.target.position.set(m.nhin.x, 0.7, m.nhin.z); den.position.set(m.nhin.x - 2.3, 4.6, m.nhin.z + 3.6);
    for (const v of C.vat) { v.m.visible = u >= v.t && u < v.until; if (!v.m.visible) continue; const k = nay_((u - v.t) / 0.3); if (v.heldBy) { const nv = NV[v.heldBy], b = nv.f.bones[(v.side === 'left' ? 'l' : 'r') + '_hand'], p = V(0, 0, 0).applyMatrix4(b.matrixWorld); v.m.position.set(p.x + (v.x ?? 0), p.y + (v.y ?? 0), p.z + (v.z ?? 0.06)); } else v.m.position.set(v.x ?? 0, (v.y ?? 0) + v.cao / 2, v.z ?? 0); if (v.rotate) v.m.rotation.set(...v.rotate.map((a) => (a * Math.PI) / 180)); else v.m.quaternion.copy(cam.quaternion); /* rotate [x, y, z] độ: đứng yên trong cảnh (tường, sàn); không có thì luôn quay mặt về máy */ if (v.tilt) v.m.rotateZ((v.tilt * Math.PI) / 180); v.m.scale.setScalar(Math.max(0.01, k)); }
    const khoi = KHOI[C.scene.background]; if (khoi) khoi.update(t, gio_canh, cam, m.mat.distanceTo(m.nhin));
    // nền: khớp mặt đất và tỷ lệ với cảnh 3D, trôi chậm hơn
    const p0 = V(m.nhin.x, 0, m.nhin.z - 0.9).project(cam), p1 = V(m.nhin.x, 1, m.nhin.z - 0.9).project(cam), yd = (1 - p0.y) / 2 * H, ppm = Math.abs(p1.y - p0.y) / 2 * H, huong = Math.atan2(m.nhin.x - m.mat.x, m.mat.z - m.nhin.z);
    const tyle = Math.max(1.02, Math.pow(ppm / PPM, 0.72)), gio = C.scene.wind ?? 0, ve = (k, them) => { const i = NEN[`${C.scene.background}-${k}`]; if (!i) return; const q = tyle * them, w = W * q, hh = H * q; let x = W / 2 - w / 2 - m.nhin.x * PPM * q * 0.55 - huong * W * 0.55 - (k === 'front' ? gio * u * 22 : 0), y = clamp(yd - DAT * q, H - hh, 0); const du = (w - W); x = ((x % w) - w) % w; for (let a = x; a < W; a += w) { const lat = Math.round((a - x) / w) % 2 !== Math.abs(Math.round((W / 2 - w / 2 - m.nhin.x * PPM * q * 0.55 - huong * W * 0.55 - (k === 'front' ? gio * u * 22 : 0) - x) / w)) % 2; g.save();
      if (k === 'wind') { if (lat) { g.translate(a + w, y); g.scale(-1, 1); } else g.translate(a, y); for (let d = 0; d < H; d += 6) { const len = Math.max(0, (DAT - d) / DAT), bg = gio * 26 * len * len * (Math.sin(t * 1.1) + 0.45 * Math.sin(t * 2.7 + d * 0.012) + 0.4 * Math.sin(t * 0.37)); g.drawImage(i, 0, d, W, 6, bg * q, d * q, w, 6 * q + 0.7); } g.restore(); continue; } // gốc đứng yên, ngọn đưa nhiều
      if (lat) { g.translate(a + w, y); g.scale(-1, 1); g.drawImage(i, 0, 0, w, hh); } else g.drawImage(i, a, y, w, hh); g.restore(); } };
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; ve('back', 1); ve('wind', 1); ve('near', 1);
    const q0 = tyle, bx = W / 2 - (W * q0) / 2 - m.nhin.x * PPM * q0 * 0.55 - huong * W * 0.55, by = clamp(yd - DAT * q0, H - H * q0, 0), den_ban = khoi?.lamp?.clone().project(cam); (C.scene.moths || []).forEach(([x, y, k = 6], i) => khoi ? den_ban && thieu_than((den_ban.x + 1) / 2 * W, (1 - den_ban.y) / 2 * H, ppm * 0.3, k, t, i * 17 + 3, ppm / PPM) : thieu_than(bx + x * q0, by + y * q0, 95 * q0, k, t, i * 17 + 3, q0));
    r.render(s, cam); if (khoi) net.render(r, ...kt); g.drawImage(r.domElement, 0, 0, W, H); for (const v of C.vat) if (v.moths && v.m.visible) { const p = v.m.position.clone().addScaledVector(V(1, 0, 0).applyQuaternion(v.m.quaternion), v.mothsAt ?? 0.6).project(cam); thieu_than((p.x + 1) / 2 * W, (1 - p.y) / 2 * H, ppm * 0.2, v.moths, t, 91, ppm / PPM); }
    if (khoi?.near && m.shot.near !== false) { // tiền cảnh bám góc khung; máy đi đâu nó trôi ngược lại, nhanh hơn hậu cảnh
      const n = khoi.near, lui = m.mat.clone().sub(m.start).applyQuaternion(cam.quaternion.clone().invert()), k = Math.tan((m.f * Math.PI) / 360) / Math.tan((13 * Math.PI) / 180), lech = (x) => -0.12 * Math.tanh(x * 2.2);
      n.position.copy(cam.position).add(V(lech(lui.x), lech(lui.y) * 0.4, 0).applyQuaternion(cam.quaternion)); n.quaternion.copy(cam.quaternion); n.scale.set(k * (m.index % 2 ? -1 : 1), k, 1); r.render(gan, cam);
      g.save(); g.filter = `blur(${(7 * H) / 1080}px)`; g.drawImage(r.domElement, 0, 0, W, H); g.restore();
    }
    if (tyle < 1.25) ve('front', 1.06);
    chu_canh(C, u); phu_de(C, u);
    const mo = C.scene.fadeIn ? 1 - smooth(u, 0, 0.5) : 0, tat = C.scene.fadeOut ? smooth(u, C.duration - 0.5, C.duration) : 0, toi = Math.max(mo, tat); if (toi > 0) { g.fillStyle = `rgba(12,6,16,${toi})`; g.fillRect(0, 0, W, H); }
  };
  // đo để kiểm tra: độ lún của tay, nhân vật chính có trong khung không
  window.measureFrame = (t) => { render(t); const C = cu, o = { t, scene: C.id, penetration: {}, offscreen: [] }; for (const n in C.D) { o.penetration[n] = +(NV[n].penetration * 1000).toFixed(2); const v = NV[n], hc = v.meta.bodyHeight || v.meta.height; (o.toes ||= {})[n] = ['l', 'r'].map((s) => { const q = V().setFromMatrixPosition(v.f.bones[s + '_toe'].matrixWorld); return [q.x, q.y / hc, q.z]; }); o.heights = { ...o.heights, [n]: v.meta.height }; } o.walking = Object.keys(C.D).filter((n) => C.D[n].segments.some((d) => d.k !== 'turn' && t - C.start > d.t0 + 0.2 && t - C.start < d.t1 - 0.2)); const noi = C.phu.find((p) => t - C.start >= p.tu && t - C.start < p.den); if (noi && C.D[noi.actor]) { const [x, z] = C.D[noi.actor].positionAt(t - C.start), v = V(x, C.D[noi.actor].y + NV[noi.actor].meta.height * 0.9, z).project(cam); if (Math.abs(v.x) > 0.96 || Math.abs(v.y) > 1 || v.z > 1) o.offscreen.push(noi.actor); } return o; };
  const k2 = document.createElement('canvas'), g2 = k2.getContext('2d'); window.grab = (t, w = W, h = H) => { co(Math.min(W, w * 1.5) | 0, Math.min(H, h * 1.5) | 0); render(t); if (w === W) return cv.toDataURL('image/jpeg', 0.95).slice(23); k2.width = w; k2.height = h; g2.imageSmoothingQuality = 'high'; g2.drawImage(cv, 0, 0, w, h); return k2.toDataURL('image/jpeg', 0.93).slice(23); };
  render(0); window.INFO = { duration: TG.duration, scenes: TG.scenes.map((c) => ({ id: c.id, start: c.start, duration: c.duration, estimated: Object.values(c.lines).some((m) => m.estimated) })) }; window.READY = true;
  if (Q.has('play')) { const t0 = performance.now() - (+Q.get('play') || 0) * 1000; (function f() { render(((performance.now() - t0) / 1000) % TG.duration); requestAnimationFrame(f); })(); }
}
nap().catch((e) => { window.ERROR = e.stack || String(e); console.error(e); });
