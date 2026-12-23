// Bảng duyệt nhân vật: ?model=<url mô hình không đuôi>&style=toon|scifi&view=turnaround|expressions|poses|walk|closeup
import { THREE } from '../vendor/moodreel/kit/three.js';
import { Character } from './character.js';
import { SHARED } from './materials.js';
import { EMOTIONS } from './face.js';
import { COMIC, comicFace } from './face-comic.js';
import * as D from './poses.js';
const Q = new URLSearchParams(location.search), pc = Q.get('style') || 'toon', cv = document.getElementById('c'), g = cv.getContext('2d');
export function createStage(w, h) {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); r.setPixelRatio(1); r.setSize(w, h, false); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 60), den = new THREE.DirectionalLight('#fff', Math.PI); den.castShadow = true; den.shadow.mapSize.set(2048, 2048); den.shadow.bias = -0.0006; den.shadow.normalBias = 0.012; Object.assign(den.shadow.camera, { left: -1.6, right: 1.6, top: 2, bottom: -1, near: 0.1, far: 12 }); s.add(den, den.target);
  return { r, s, cam, den };
}
const nap = async () => {
  for (const a of (Q.get('motions') || '').split(',').filter(Boolean)) D.addMotion(a, await (await fetch(`/assets/motions/${a}.json`)).json());
  const nv = await Character.load(Q.get('model'), pc), H = nv.meta.height, loai = Q.get('view') || 'turnaround';
  const o = []; const O = (ten, yaw, dang, mat = {}, gan = 0) => o.push({ ten, yaw, dang, mat, gan });
  const dung = D.breathe(D.standPose(), 0.4);
  if (loai === 'turnaround') { for (let i = 0; i < 8; i++) O(['Chính diện', 'Chéo 45°', 'Ngang', 'Chéo sau', 'Sau lưng', 'Chéo sau', 'Ngang', 'Chéo 45°'][i], i * 45, dung); for (let i = 0; i < 8; i++) O('Đi · ' + i * 45 + '°', i * 45, D.walk(i / 8 + 0.06)); }
  if (loai === 'expressions') if (Q.get('brief')) { O('chính diện', 0, dung, EMOTIONS.neutral, 1); O('chéo', 38, dung, EMOTIONS.happy, 1); O('ngang', 90, dung, EMOTIONS.neutral, 1); } else for (const [i, k] of ['neutral', 'happy', 'laughing', 'sad', 'angry', 'surprised', 'sly', 'crying'].entries()) O(k, i % 2 ? 24 : -18, dung, EMOTIONS[k], 1);
  if (loai === 'comic') { nv.enableComicFace(); for (const [i, k] of Object.keys(COMIC).entries()) O(k, [-24, 0, 24, 38][i % 4], dung, { comic: comicFace(k) }, 1); }
  if (loai === 'poses') for (const [k, yaw, t, m] of [['wave', 10, 1.0, 'happy'], ['openArms', -15, 1, 'laughing'], [nv.meta.isObject ? 'handsOnHips' : 'crossArms', 20, 1, 'sly'], ['rubHands', 30, 1, 'sly'], ['cry', 25, 1, 'crying'], ['kneel', 40, 1.2, 'happy'], ['point', 35, 1, 'determined'], ['bow', 60, 1.2, 'happy'], ['scratchHead', -20, 1, 'shy'], [Q.get('nanh') ? 'handsOnHips' : 'surprised', 15, 1, 'surprised'], ['cheer', 0, 1, 'laughing'], ['laugh', 30, 1, 'laughing'], ['fall', 30, 2, 'tired'], ['sit', 55, 1.4, 'neutral'], ['offer', 45, 1, 'happy'], ['talk', 20, 1, 'happy']]) O(k, yaw, D.applyGesture(dung, k, t, 2.6), EMOTIONS[m]);
  if (loai === 'walk') { for (let i = 0; i < 8; i++) O('đi ' + i + '/8', 90, D.walk(i / 8)); for (let i = 0; i < 8; i++) O('chạy ' + i + '/8', 90, D.run(i / 8)); }
  if (loai === 'clips') for (const a of (Q.get('motions') || '').split(',')) for (let i = 0; i < 8; i++) O(`${a} ${i}/8`, +(Q.get('yaw') ?? 70), D.clipPose(a, i / 8)); // clip cả người, mỗi clip 8 khung
  if (loai === 'closeup') for (const lam of Q.get('action').split(',')) for (const [yaw, t] of [[0, 1], [-35, 1], [-90, 1], [-25, 0.18]]) O(`${lam} ${t}s · ${yaw}°`, yaw, D.applyGesture(dung, lam, t, 2.6), EMOTIONS[lam === 'cry' ? 'crying' : 'happy'], 1); // cận cảnh một động tác: ?view=closeup&action=cry
  const cot = Q.get('brief') ? 3 : ['expressions', 'closeup', 'comic'].includes(loai) ? 4 : 8, hang = Math.ceil(o.length / cot), w = Q.get('brief') ? 400 : ['expressions', 'closeup', 'comic'].includes(loai) ? 480 : 240, h = 480; cv.width = cot * w; cv.height = hang * h;
  const { r, s, cam, den } = createStage(w, h); s.add(nv.root); SHARED.khung.value.set(w, h); SHARED.ti_le.value = Math.min(1, h / 1080 * 1.35);
  const gl = r.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info'); window.GPU = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?';
  window.PENETRATION = [];
  window.render = () => { g.fillStyle = pc === 'scifi' ? '#a9e0c6' : '#cfe0ee'; g.fillRect(0, 0, cv.width, cv.height);
    o.forEach((x, i) => { const cx = (i % cot) * w, cy = Math.floor(i / cot) * h, p = structuredClone(x.dang); p.goc.xoay += x.yaw; if (x.ten === 'fall') { p.goc.x += H * 0.16; p.goc.z += H * 0.45; } const f = () => p; nv.update(1, f, 0); nv.face.draw(x.mat); PENETRATION.push([x.ten, +(nv.penetration * 1000).toFixed(1)]);
      const ty = x.gan ? nv.meta.chinY + nv.meta.headHeight * 0.42 : H * 0.51, kc = x.gan ? H * 1.02 : H * 2.75; cam.position.set(0, ty + (x.gan ? 0.02 : H * 0.10), kc); cam.lookAt(0, ty, 0); den.position.set(-1.6, H + 1.7, 2.6); den.target.position.set(0, H * 0.5, 0);
      SHARED.hinh.value = i; r.render(s, cam); g.fillStyle = 'rgba(30,20,50,.16)'; if (!x.gan) { g.beginPath(); g.ellipse(cx + w / 2, cy + h * 0.927, 62, 11, 0, 0, 7); g.fill(); } g.drawImage(r.domElement, cx, cy); g.fillStyle = '#2b1d26'; g.font = '600 17px sans-serif'; g.textAlign = 'center'; g.fillText(x.ten, cx + w / 2, cy + 24); }); };
  // quét mọi cử chỉ ở mọi thời điểm: độ lún còn lại của tay vào thân và đầu (mm)
  window.sweepPoses = (H_ = 2.4) => { const o = []; for (const k of Object.keys(D.GESTURES)) { let max = [0, 0]; for (let t = 0; t <= H_; t += 1 / 12) { const p = D.applyGesture(D.breathe(D.standPose(), t), k, t, H_); nv.setPose(p); if (nv.penetration * 1000 > max[0]) max = [+(nv.penetration * 1000).toFixed(1), +t.toFixed(2)]; } if (max[0] > 1) o.push([k, ...max]); } return o; };
  // đo tốc độ ở 1080p: một nhân vật, đủ viền, bóng đổ
  window.benchmark = (n = 12) => { r.setSize(1920, 1080, false); cam.aspect = 16 / 9; cam.updateProjectionMatrix(); const t0 = performance.now(); let c = 0; const px = new Uint8Array(4); for (let i = 0; i < n; i++) { nv.update(i / 12, (t) => D.walk(t), 0); const a = performance.now(); r.render(s, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); c += performance.now() - a; } r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); return { total: (performance.now() - t0) / n, draw: c / n }; };
  cam.aspect = w / h; cam.updateProjectionMatrix(); render(0); window.DUR = 1; window.READY = true;
};
nap().catch((e) => { window.ERROR = e.stack || String(e); console.error(e); });
