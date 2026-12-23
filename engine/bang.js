// Bảng duyệt nhân vật: ?nv=<url mô hình không đuôi>&mota=<url json>&pc=toon|scifi&loai=xoay|bieu_cam|dang|di|toc_do
import { THREE } from '../vendor/moodreel/kit/three.js';
import { NhanVat } from './nhan_vat.js';
import { CHUNG } from './chat_lieu.js';
import { CAM_XUC } from './mat.js';
import * as D from './dang.js';
const Q = new URLSearchParams(location.search), pc = Q.get('pc') || 'toon', cv = document.getElementById('c'), g = cv.getContext('2d');
export function san_khau(w, h) {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); r.setPixelRatio(1); r.setSize(w, h, false); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 60), den = new THREE.DirectionalLight('#fff', Math.PI); den.castShadow = true; den.shadow.mapSize.set(2048, 2048); den.shadow.bias = -0.0006; den.shadow.normalBias = 0.012; Object.assign(den.shadow.camera, { left: -1.6, right: 1.6, top: 2, bottom: -1, near: 0.1, far: 12 }); s.add(den, den.target);
  return { r, s, cam, den };
}
const nap = async () => {
  const mota = await (await fetch(Q.get('mota'))).json(), nv = await NhanVat.nap(Q.get('nv'), mota, pc), H = nv.meta.cao, loai = Q.get('loai') || 'xoay';
  const o = []; const O = (ten, yaw, dang, mat = {}, gan = 0) => o.push({ ten, yaw, dang, mat, gan });
  const dung = D.tho(D.DUNG(), 0.4);
  if (loai === 'xoay') { for (let i = 0; i < 8; i++) O(['Chính diện', 'Chéo 45°', 'Ngang', 'Chéo sau', 'Sau lưng', 'Chéo sau', 'Ngang', 'Chéo 45°'][i], i * 45, dung); for (let i = 0; i < 8; i++) O('Đi · ' + i * 45 + '°', i * 45, D.di(i / 8 + 0.06)); }
  if (loai === 'bieu_cam') if (Q.get('it')) { O('chính diện', 0, dung, CAM_XUC.thuong, 1); O('chéo', 38, dung, CAM_XUC.vui, 1); O('ngang', 90, dung, CAM_XUC.thuong, 1); } else for (const [i, k] of ['thuong', 'vui', 'cuoi_lon', 'buon', 'gian', 'ngac_nhien', 'gian_xao', 'khoc'].entries()) O(k, i % 2 ? 24 : -18, dung, CAM_XUC[k], 1);
  if (loai === 'dang') for (const [k, yaw, t, m] of [['vay', 10, 1.0, 'vui'], ['dang_tay', -15, 1, 'cuoi_lon'], [nv.meta.vat ? 'chong_nanh' : 'khoanh_tay', 20, 1, 'gian_xao'], ['xoa_tay', 30, 1, 'gian_xao'], ['khoc', 25, 1, 'khoc'], ['quy', 40, 1.2, 'vui'], ['chi', 35, 1, 'quyet_tam'], ['cui_chao', 60, 1.2, 'vui'], ['gai_dau', -20, 1, 'nguong'], [Q.get('nanh') ? 'chong_nanh' : 'ngac_nhien', 15, 1, 'ngac_nhien'], ['hoan_ho', 0, 1, 'cuoi_lon'], ['cuoi', 30, 1, 'cuoi_lon'], ['nga', 30, 2, 'met'], ['ngoi', 55, 1.4, 'thuong'], ['dua_do', 45, 1, 'vui'], ['noi', 20, 1, 'vui']]) O(k, yaw, D.cu_chi(dung, k, t, 2.6), CAM_XUC[m]);
  if (loai === 'di') { for (let i = 0; i < 8; i++) O('đi ' + i + '/8', 90, D.di(i / 8)); for (let i = 0; i < 8; i++) O('chạy ' + i + '/8', 90, D.chay(i / 8)); }
  if (loai === 'can') for (const lam of Q.get('lam').split(',')) for (const [yaw, t] of [[0, 1], [-35, 1], [-90, 1], [-25, 0.18]]) O(`${lam} ${t}s · ${yaw}°`, yaw, D.cu_chi(dung, lam, t, 2.6), CAM_XUC[lam === 'khoc' ? 'khoc' : 'vui'], 1); // cận cảnh một động tác: ?loai=can&lam=khoc
  const cot = Q.get('it') ? 3 : ['bieu_cam', 'can'].includes(loai) ? 4 : 8, hang = Math.ceil(o.length / cot), w = Q.get('it') ? 400 : ['bieu_cam', 'can'].includes(loai) ? 480 : 240, h = 480; cv.width = cot * w; cv.height = hang * h;
  const { r, s, cam, den } = san_khau(w, h); s.add(nv.goc); CHUNG.khung.value.set(w, h); CHUNG.ti_le.value = Math.min(1, h / 1080 * 1.35);
  const gl = r.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info'); window.GPU = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?';
  window.LUN = [];
  window.render = () => { g.fillStyle = pc === 'scifi' ? '#a9e0c6' : '#cfe0ee'; g.fillRect(0, 0, cv.width, cv.height);
    o.forEach((x, i) => { const cx = (i % cot) * w, cy = Math.floor(i / cot) * h, p = structuredClone(x.dang); p.goc.xoay += x.yaw; if (x.ten === 'nga') { p.goc.x += H * 0.16; p.goc.z += H * 0.45; } const f = () => p; nv.dat(1, f, 0); nv.mat.ve(x.mat); LUN.push([x.ten, +(nv.lun * 1000).toFixed(1)]);
      const ty = x.gan ? nv.meta.cam + nv.meta.hh * 0.42 : H * 0.51, kc = x.gan ? H * 1.02 : H * 2.75; cam.position.set(0, ty + (x.gan ? 0.02 : H * 0.10), kc); cam.lookAt(0, ty, 0); den.position.set(-1.6, H + 1.7, 2.6); den.target.position.set(0, H * 0.5, 0);
      CHUNG.hinh.value = i; r.render(s, cam); g.fillStyle = 'rgba(30,20,50,.16)'; if (!x.gan) { g.beginPath(); g.ellipse(cx + w / 2, cy + h * 0.927, 62, 11, 0, 0, 7); g.fill(); } g.drawImage(r.domElement, cx, cy); g.fillStyle = '#2b1d26'; g.font = '600 17px sans-serif'; g.textAlign = 'center'; g.fillText(x.ten, cx + w / 2, cy + 24); }); };
  // quét mọi cử chỉ ở mọi thời điểm: độ lún còn lại của tay vào thân và đầu (mm)
  window.quet = (H_ = 2.4) => { const o = []; for (const k of Object.keys(D.CU_CHI)) { let max = [0, 0]; for (let t = 0; t <= H_; t += 1 / 12) { const p = D.cu_chi(D.tho(D.DUNG(), t), k, t, H_); nv.tu_the(p); if (nv.lun * 1000 > max[0]) max = [+(nv.lun * 1000).toFixed(1), +t.toFixed(2)]; } if (max[0] > 1) o.push([k, ...max]); } return o; };
  // đo tốc độ ở 1080p: một nhân vật, đủ viền, bóng đổ
  window.toc_do = (n = 12) => { r.setSize(1920, 1080, false); cam.aspect = 16 / 9; cam.updateProjectionMatrix(); const t0 = performance.now(); let c = 0; const px = new Uint8Array(4); for (let i = 0; i < n; i++) { nv.dat(i / 12, (t) => D.di(t), 0); const a = performance.now(); r.render(s, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); c += performance.now() - a; } r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); return { tong: (performance.now() - t0) / n, ve: c / n }; };
  cam.aspect = w / h; cam.updateProjectionMatrix(); render(0); window.DUR = 1; window.READY = true;
};
nap().catch((e) => { window.LOI = e.stack || String(e); console.error(e); });
