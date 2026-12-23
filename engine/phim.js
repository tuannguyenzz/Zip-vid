// Trang dựng phim: ?phim=/phim/<ten>/phim.json&pc=toon|scifi. Giao ước với tools/dung.mjs: DUR, READY, render(t), grab(t, w, h).
// Lớp vẽ, từ dưới lên: nền SVG (đi theo máy quay, chậm hơn nhân vật) -> nhân vật và đạo cụ 3D có bóng -> tiền cảnh SVG -> chữ.
import { THREE } from '../vendor/moodreel/kit/three.js';
import { NhanVat } from './nhan_vat.js';
import { Dien } from './dien.js';
import { CU_CHI, doan, em, tl, kep } from './dang.js';
import { tinh } from './thoi_gian.js';
import { PHONG_CACH, CHUNG } from './chat_lieu.js';

const Q = new URLSearchParams(location.search), W = 1920, H = 1080, V = (x, y, z) => new THREE.Vector3(x, y, z), J = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('không mở được ' + u); return r.json(); };
const DAI_MAC_DINH = { vay: 2.0, chi: 1.5, dang_tay: 2.4, noi: 2, khoanh_tay: 3, chong_nanh: 2.5, xoa_tay: 2.4, cui_chao: 1.8, khoc: 3, cuoi: 2.2, gai_dau: 1.9, ngac_nhien: 1.5, dua_do: 1.8, hoan_ho: 2.4, quy: 3, ngoi: 4, nga: 3 };
const PPM = 296, DAT = 900; // trong ảnh nền SVG: 1 mét = 296 px, mặt đất ở y = 900

const cv = document.getElementById('c'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
function anh(u) { return new Promise((r, x) => { const i = new Image(); i.onload = () => { const k = document.createElement('canvas'), s = Math.min(1, 1); k.width = i.naturalWidth * s; k.height = i.naturalHeight * s; k.getContext('2d').drawImage(i, 0, 0, k.width, k.height); r(k); }; i.onerror = () => x(new Error('không mở được ảnh ' + u)); i.src = u; }); }

async function nap() {
  const goc = Q.get('phim').replace(/[^/]+$/, ''), phim = await J(Q.get('phim')), pc_ten = Q.get('pc') || phim.phong_cach || 'toon', pc = PHONG_CACH[pc_ten];
  let dur = {}, khau = {}; try { const d = await J(goc + 'giong/khau_hinh.json'); for (const k in d) { dur[k] = d[k].dai; khau[k] = d[k]; } } catch { /* chưa có giọng: dùng ước lượng */ }
  const TG = tinh(phim, dur); await document.fonts.load('800 40px "Baloo 2"', 'Đốt'); await document.fonts.load('700 40px "Noto Sans JP"', '検').catch(() => 0);
  // ---- nhân vật
  const NV = {}; for (const [ten, c] of Object.entries(phim.nhan_vat)) if (!c.chi_giong) { const mota = await J(c.mota.startsWith('/') ? c.mota : goc + c.mota); NV[ten] = await NhanVat.nap(`${goc}ra/mo_hinh/${pc_ten}/${mota.ten}`, mota, pc_ten); }
  const NEN = {}; for (const c of TG.canh) for (const lop of ['back', 'front']) { const k = `${c.canh.nen}-${lop}`; if (!(k in NEN)) NEN[k] = await anh(`/assets/nen/${pc_ten}/${k}.svg`).catch((e) => { if (lop === 'back') throw e; return null; }); }
  const VAT = {}; for (const c of phim.canh) for (const v of c.vat || []) VAT[v.anh] ||= await anh(v.anh.startsWith('/') ? v.anh : `/assets/vat/${v.anh}.svg`);
  // ---- sân khấu 3D
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true, premultipliedAlpha: true }); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setClearColor(0, 0);
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, W / H, 0.05, 80), den = new THREE.DirectionalLight('#fff', Math.PI); den.castShadow = true; den.shadow.mapSize.set(2048, 2048); den.shadow.bias = -0.0006; den.shadow.normalBias = 0.014; Object.assign(den.shadow.camera, { left: -3.2, right: 3.2, top: 2.6, bottom: -2.2, near: 0.1, far: 14 }); s.add(den, den.target);
  const san = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.24, color: '#2a1838' })); san.rotation.x = -Math.PI / 2; san.receiveShadow = true; s.add(san);
  for (const n in NV) { s.add(NV[n].goc); NV[n].goc.visible = false; }
  let kt = [0, 0]; const co = (w, h) => { if (kt[0] === w && kt[1] === h) return; kt = [w, h]; r.setSize(w, h, false); CHUNG.khung.value.set(w, h); CHUNG.ti_le.value = h / 1080; }; co(W, H);

  // ---- chuẩn bị từng cảnh
  const CANH = TG.canh.map((c, ic) => {
    const D = {}, viec = (c.canh.su_kien || []).map((v) => { if (!v.nv || !phim.nhan_vat[v.nv]) throw new Error(`${c.id}: sự kiện thiếu nhân vật đúng tên: ${JSON.stringify(v)}`); if (v.lam && !['di', 'chay', 'quay'].includes(v.lam) && !CU_CHI[v.lam]) throw new Error(`${c.id}: không có động tác "${v.lam}"`); return { ...v, t: c.moc(v.luc), dai: v.dai ?? (v.den != null ? c.moc(v.den) - c.moc(v.luc) : DAI_MAC_DINH[v.lam]) }; });
    (c.canh.dien || []).forEach((d, i) => {
      const thoai = (c.canh.thoai || []).filter((x) => x.nv === d.nv && x.loi).map((x) => ({ ...c.M[x.id], ...(khau[x.id] || {}), id: x.id }));
      D[d.nv] = new Dien({ ten: d.nv, H: NV[d.nv].meta.cao, Hc: NV[d.nv].meta.hc, vat: NV[d.nv].meta.vat, x: d.x ?? 0, z: d.z ?? 0, huong: d.huong ?? 0, mat0: d.mat || 'thuong', viec: viec.filter((v) => v.nv === d.nv).sort((a, b) => a.t - b.t), thoai, pha: i * 1.37 + ic * 0.7, ai: (n) => { if (!D[n]) throw new Error(`${c.id}: "${n}" không có mặt trong cảnh`); return D[n]; } });
    });
    const may = (c.canh.may || [{ luc: 0, co: 'rong' }]).map((m) => ({ ...m, t: c.moc(m.luc) })).sort((a, b) => a.t - b.t);
    const chu = (c.canh.chu || []).map((x) => ({ ...x, t: c.moc(x.luc), dai: x.dai ?? (x.den != null ? c.moc(x.den) - c.moc(x.luc) : 2.5) }));
    const vat = (c.canh.vat || []).map((v) => { const k = VAT[v.anh], tx = new THREE.CanvasTexture(k); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; const rg = v.rong ?? 0.4, m = new THREE.Mesh(new THREE.PlaneGeometry(rg, (rg * k.height) / k.width), new THREE.MeshBasicMaterial({ map: tx, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide })); m.castShadow = true; m.visible = false; s.add(m); return { ...v, m, t: c.moc(v.luc ?? 0), den: v.den != null ? c.moc(v.den) : 1e9, cao: (rg * k.height) / k.width }; });
    const phu = (c.canh.thoai || []).filter((x) => x.loi).map((x) => ({ loi: x.loi, ghi: x.ghi, nv: x.nv, tu: c.M[x.id].tu, den: Math.max(c.M[x.id].den + 0.25, c.M[x.id].tu + 1.3) })); phu.forEach((p, i) => { if (phu[i + 1]) p.den = Math.min(p.den, phu[i + 1].tu - 0.03); });
    return { ...c, D, may, chu, vat, phu };
  });

  // ---- máy quay: mỗi cỡ cảnh suy ra từ vị trí nhân vật, nên đổi chỗ đứng không phải chỉnh lại máy
  function khung_hinh(C, m, t) {
    const ten = m.ai ? [].concat(m.ai) : Object.keys(C.D), P = ten.map((n) => { const [x, z] = C.D[n].cho(t); return { x, z, H: NV[n].meta.cao, hh: NV[n].meta.hh, h: C.D[n].huong_luc(t) }; }), gx = P.reduce((a, p) => a + p.x, 0) / (P.length || 1), gz = P.reduce((a, p) => a + p.z, 0) / (P.length || 1), Hm = Math.max(1.6, ...P.map((p) => p.H)), rong = P.length ? Math.max(...P.map((p) => p.x)) - Math.min(...P.map((p) => p.x)) : 0, f = 26, tg = Math.tan((f / 2) * Math.PI / 180), xa = (cao) => cao / (2 * tg);
    const goc = ((m.goc ?? 0) * Math.PI) / 180, cao_may = m.cao ?? 0; let nh, d, p0 = P[0];
    if (m.co === 'can') { nh = V(p0.x, p0.H - p0.hh * 0.50, p0.z); d = xa(p0.hh * 2.05); }
    else if (m.co === 'trung') { nh = V(gx, Hm * 0.735, gz); d = Math.max(xa(Hm * 0.70), xa((rong + 1.0) * H / W)); }
    else if (m.co === 'doi') { nh = V(gx, Hm * 0.66, gz); d = Math.max(xa(Hm * 0.92), xa((rong + 1.15) * H / W)); }
    else if (m.co === 'qua_vai') { // sau vai m.vai, nhìn sang m.ai
      const [vx, vz] = C.D[m.vai].cho(t), Hv = NV[m.vai].meta.cao, tu = V(vx, 0, vz), den_ = V(p0.x, 0, p0.z), h = den_.clone().sub(tu).setY(0).normalize(), ben = V(-h.z, 0, h.x).multiplyScalar(m.ben === 'trai' ? 1 : -1), mat = tu.clone().addScaledVector(h, -(m.lui ?? 1.25)).addScaledVector(ben, m.sang ?? 0.78).setY(Hv * 0.99); return { mat, nhin: V(p0.x, p0.H * 0.80, p0.z).addScaledVector(ben, -0.26), f: 30 };
    } else { nh = V(m.x ?? gx, Hm * 0.60, m.z ?? gz); d = Math.max(xa(Hm * 1.42), xa((rong + 1.9) * H / W)); if (m.rong) d = xa((m.rong * H) / W); }
    d /= m.phong ?? 1; nh.x += (m.lech ?? 0) * d * tg * W / H; nh.y += (m.len ?? 0) * d * tg; return { mat: V(nh.x + Math.sin(goc) * d, nh.y + Hm * 0.045 + cao_may, nh.z + Math.cos(goc) * d), nhin: nh, f };
  }
  function may_quay(C, t) {
    let i = 0; C.may.forEach((m, j) => { if (m.t <= t + 1e-6) i = j; }); const m = C.may[i], truoc = C.may[i - 1], di_chuyen = (m.ai ? [].concat(m.ai) : []).some((n) => C.D[n]?.doan.some((d) => d.k !== 'quay' && d.t1 > m.t)), giu = m.theo ?? di_chuyen ? t : m.t, a = khung_hinh(C, m, giu), het = C.may[i + 1]?.t ?? C.dai, u = kep((t - m.t) / Math.max(0.1, het - m.t), 0, 1);
    if (m.day) { const k = m.day * em(u) * 0.6 + m.day * u * 0.4; a.mat.lerp(a.nhin, k); } if (m.truot) a.mat.x += m.truot * (u - 0.5), a.nhin.x += m.truot * (u - 0.5) * 0.7;
    if (m.quet) { const q = (m.quet * Math.PI / 180) * (em(u) - 0.5), v = a.mat.clone().sub(a.nhin).applyAxisAngle(V(0, 1, 0), q); a.mat.copy(a.nhin).add(v); }
    if (m.noi && truoc) { const b = khung_hinh(C, truoc, truoc.theo ? t : truoc.t), k = doan(t, m.t, m.t + m.noi); a.mat.lerpVectors(b.mat, a.mat, k); a.nhin.lerpVectors(b.nhin, a.nhin, k); a.f = tl(b.f, a.f, k); }
    if (m.rung && t - m.t < 0.5) { const k = (1 - (t - m.t) / 0.5) * m.rung; a.nhin.x += Math.sin(t * 83) * k; a.nhin.y += Math.cos(t * 97) * k; } return a;
  }

  // ---- chữ
  const FONT = (w, c) => `${w} ${c}px "Baloo 2", "Noto Sans JP", sans-serif`;
  const xuong_dong = (s, max) => { const o = []; for (const d of String(s).split('\n')) { let l = ''; for (const w of d.split(' ')) { const n = l ? l + ' ' + w : w; if (g.measureText(n).width > max && l) { o.push(l); l = w; } else l = n; } o.push(l); } if (o.length === 2 && !String(s).includes('\n')) { const all = o.join(' ').split(' '); let best = null; for (let i = 1; i < all.length; i++) { const a = g.measureText(all.slice(0, i).join(' ')).width, b = g.measureText(all.slice(i).join(' ')).width; if (Math.max(a, b) <= max && (!best || Math.max(a, b) < best[0])) best = [Math.max(a, b), all.slice(0, i).join(' '), all.slice(i).join(' ')]; } if (best) return best.slice(1); } return o; };
  const vien_chu = (s, x, y, c, mau, day = 0.2) => { g.lineJoin = 'round'; g.lineWidth = c * day; g.strokeStyle = pc.muc; g.strokeText(s, x, y); g.fillStyle = mau; g.fillText(s, x, y); };
  function phu_de(C, t) {
    const p = C.phu.find((p) => t >= p.tu - 0.02 && t < p.den); if (!p) return; const c = 54, mau = phim.nhan_vat[p.nv]?.mau_chu || '#ffffff'; g.font = FONT(800, c); g.textAlign = 'center'; const ds = xuong_dong(p.loi, 1500), y0 = 1000 - (ds.length - 1) * c * 1.12 - (p.ghi ? 40 : 0), k = em(kep((t - p.tu + 0.02) / 0.10, 0, 1));
    g.globalAlpha = k; const rg = Math.max(...ds.map((d) => g.measureText(d).width)) + 70; g.fillStyle = 'rgba(24,14,30,.46)'; g.beginPath(); g.roundRect(W / 2 - rg / 2, y0 - c * 0.98, rg, ds.length * c * 1.12 + 22, 24); g.fill(); ds.forEach((d, i) => vien_chu(d, W / 2, y0 + i * c * 1.12, c, mau, 0.17));
    if (p.ghi && t > p.tu + 0.45) { g.font = FONT(700, 36); vien_chu(p.ghi, W / 2, 1000 + 30, 36, '#ffe9c4', 0.2); } g.globalAlpha = 1;
  }
  const nay_ = (u) => { u = kep(u, 0, 1); const s1 = 1.9; return 1 + (s1 + 1) * (u - 1) ** 3 + s1 * (u - 1) ** 2; };
  function chu_canh(C, t) {
    for (const x of C.chu) { const u = t - x.t; if (u < 0 || u > x.dai) continue; const k = nay_(u / 0.34), ra = 1 - doan(u, x.dai - 0.22, x.dai); g.save(); g.globalAlpha = kep(u / 0.12, 0, 1) * ra;
      if (x.kieu === 'the') { // thẻ nhân vật kiểu game: { ten, so: [[nhan, gia_tri, phan_tram]], mau, ben }
        const w = 560, h = 116 + x.so.length * 78, px = x.ben === 'trai' ? 110 : W - w - 110, py = 170; g.translate(px + w / 2, py + h / 2); g.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k); g.translate(-w / 2, -h / 2); g.fillStyle = '#fffaf0'; g.strokeStyle = pc.muc; g.lineWidth = 7; g.beginPath(); g.roundRect(0, 0, w, h, 26); g.fill(); g.stroke(); g.save(); g.clip(); g.fillStyle = x.mau || '#ffcf3f'; g.fillRect(0, 0, w, 88); g.restore(); g.beginPath(); g.moveTo(0, 88); g.lineTo(w, 88); g.stroke(); g.font = FONT(800, 46); g.textAlign = 'center'; g.fillStyle = pc.muc; g.fillText(x.ten, w / 2, 62);
        x.so.forEach(([a, b, q], i) => { const y = 136 + i * 78; g.font = FONT(700, 34); g.textAlign = 'left'; g.fillStyle = pc.muc; g.fillText(a, 34, y); g.textAlign = 'right'; g.fillStyle = '#c2263a'; g.font = FONT(800, 38); g.fillText(b, w - 34, y); g.fillStyle = '#e7dccb'; g.beginPath(); g.roundRect(34, y + 14, w - 68, 18, 9); g.fill(); g.fillStyle = x.mau || '#ffcf3f'; g.beginPath(); g.roundRect(34, y + 14, Math.max(18, (w - 68) * (q / 100) * doan(u, 0.25 + i * 0.15, 0.8 + i * 0.15)), 18, 9); g.fill(); });
      } else if (x.kieu === 'nhan') { g.font = FONT(800, 44); g.textAlign = 'center'; const w = g.measureText(x.loi).width + 64; g.translate(W / 2, x.y ?? 120); g.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k); g.fillStyle = x.mau || '#ffe071'; g.strokeStyle = pc.muc; g.lineWidth = 6; g.beginPath(); g.roundRect(-w / 2, -40, w, 74, 37); g.fill(); g.stroke(); g.fillStyle = pc.muc; g.fillText(x.loi, 0, 15); }
      else if (x.kieu === 'nguon') { g.font = FONT(700, 30); g.textAlign = 'right'; g.globalAlpha *= 0.95; vien_chu(x.loi, W - 48, 60, 30, '#fff', 0.22); }
      else { const c = x.co ?? 150; g.textAlign = 'center'; g.font = FONT(800, c); const ds = xuong_dong(x.loi, 1700); g.translate(W / 2, x.y ?? 470); g.scale(0.55 + 0.45 * k, 0.55 + 0.45 * k); ds.forEach((d, i) => vien_chu(d, 0, (i - (ds.length - 1) / 2) * c * 0.98, c, x.mau || '#ffe071', 0.2)); if (x.nho) { g.font = FONT(700, c * 0.3); vien_chu(x.nho, 0, ((ds.length - 1) / 2) * c * 0.98 + c * 0.55, c * 0.3, '#fff', 0.24); } }
      g.restore(); }
  }

  // ---- một khung hình
  window.DUR = TG.dai; window.NV = NV; let cu = null;
  window.render = (t) => {
    t = kep(t, 0, TG.dai - 1e-4); const C = CANH.find((c) => t < c.tu + c.dai) || CANH.at(-1), u = t - C.tu, h = Math.floor(u * 12 + 1e-4) / 12; CHUNG.hinh.value = Math.round(h * 12); // nhân vật 12 hình/giây, máy quay mượt
    if (cu !== C) { cu = C; for (const n in NV) NV[n].goc.visible = !!C.D[n]; CANH.forEach((c) => c.vat.forEach((v) => (v.m.visible = false))); for (const n in C.D) { const d = C.D[n]; d.f = (x) => d.dang(x); } }
    for (const n in C.D) { NV[n].dat(h, C.D[n].f, 0); NV[n].mat.ve(C.D[n].mat(h)); }
    const m = may_quay(C, u); cam.position.copy(m.mat); cam.fov = m.f; cam.updateProjectionMatrix(); cam.lookAt(m.nhin); cam.updateMatrixWorld();
    den.target.position.set(m.nhin.x, 0.7, m.nhin.z); den.position.set(m.nhin.x - 2.3, 4.6, m.nhin.z + 3.6);
    for (const v of C.vat) { v.m.visible = u >= v.t && u < v.den; if (!v.m.visible) continue; const k = nay_((u - v.t) / 0.3); if (v.tay) { const nv = NV[v.tay], b = nv.f.bones[(v.ben === 'trai' ? 'l' : 'r') + '_hand'], p = V(0, 0, 0).applyMatrix4(b.matrixWorld); v.m.position.set(p.x + (v.x ?? 0), p.y + (v.y ?? 0), p.z + (v.z ?? 0.06)); } else v.m.position.set(v.x ?? 0, (v.y ?? 0) + v.cao / 2, v.z ?? 0); v.m.quaternion.copy(cam.quaternion); if (v.nghieng) v.m.rotateZ((v.nghieng * Math.PI) / 180); v.m.scale.setScalar(Math.max(0.01, k)); }
    // nền: khớp mặt đất và tỷ lệ với cảnh 3D, trôi chậm hơn
    const p0 = V(m.nhin.x, 0, m.nhin.z - 0.9).project(cam), p1 = V(m.nhin.x, 1, m.nhin.z - 0.9).project(cam), yd = (1 - p0.y) / 2 * H, ppm = Math.abs(p1.y - p0.y) / 2 * H, huong = Math.atan2(m.nhin.x - m.mat.x, m.mat.z - m.nhin.z);
    const tyle = Math.max(1.02, Math.pow(ppm / PPM, 0.72)), ve = (k, them) => { const i = NEN[`${C.canh.nen}-${k}`]; if (!i) return; const q = tyle * them, w = W * q, hh = H * q; let x = W / 2 - w / 2 - m.nhin.x * PPM * q * 0.55 - huong * W * 0.55, y = kep(yd - DAT * q, H - hh, 0); const du = (w - W); x = ((x % w) - w) % w; for (let a = x; a < W; a += w) { const lat = Math.round((a - x) / w) % 2 !== Math.abs(Math.round((W / 2 - w / 2 - m.nhin.x * PPM * q * 0.55 - huong * W * 0.55 - x) / w)) % 2; g.save(); if (lat) { g.translate(a + w, y); g.scale(-1, 1); g.drawImage(i, 0, 0, w, hh); } else g.drawImage(i, a, y, w, hh); g.restore(); } };
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; ve('back', 1); r.render(s, cam); g.drawImage(r.domElement, 0, 0, W, H); if (tyle < 1.25) ve('front', 1.06);
    chu_canh(C, u); phu_de(C, u);
    const mo = C.canh.vao === 'den' ? 1 - doan(u, 0, 0.5) : 0, tat = C.canh.ra === 'den' ? doan(u, C.dai - 0.5, C.dai) : 0, toi = Math.max(mo, tat); if (toi > 0) { g.fillStyle = `rgba(12,6,16,${toi})`; g.fillRect(0, 0, W, H); }
  };
  // đo để kiểm tra: độ lún của tay, nhân vật chính có trong khung không
  window.do_khung = (t) => { render(t); const C = cu, o = { t, canh: C.id, lun: {}, ngoai: [] }; for (const n in C.D) { o.lun[n] = +(NV[n].lun * 1000).toFixed(2); const v = NV[n], hc = v.meta.hc || v.meta.cao; (o.mui ||= {})[n] = ['l', 'r'].map((s) => { const q = V().setFromMatrixPosition(v.f.bones[s + '_toe'].matrixWorld); return [q.x, q.y / hc, q.z]; }); o.cao = { ...o.cao, [n]: v.meta.cao }; } o.di = Object.keys(C.D).filter((n) => C.D[n].doan.some((d) => d.k !== 'quay' && t - C.tu > d.t0 + 0.2 && t - C.tu < d.t1 - 0.2)); const noi = C.phu.find((p) => t - C.tu >= p.tu && t - C.tu < p.den); if (noi && C.D[noi.nv]) { const [x, z] = C.D[noi.nv].cho(t - C.tu), v = V(x, NV[noi.nv].meta.cao * 0.9, z).project(cam); if (Math.abs(v.x) > 0.96 || Math.abs(v.y) > 1 || v.z > 1) o.ngoai.push(noi.nv); } return o; };
  const k2 = document.createElement('canvas'), g2 = k2.getContext('2d'); window.grab = (t, w = W, h = H) => { co(Math.min(W, w * 1.5) | 0, Math.min(H, h * 1.5) | 0); render(t); if (w === W) return cv.toDataURL('image/jpeg', 0.95).slice(23); k2.width = w; k2.height = h; g2.imageSmoothingQuality = 'high'; g2.drawImage(cv, 0, 0, w, h); return k2.toDataURL('image/jpeg', 0.93).slice(23); };
  render(0); window.THONG_TIN = { dai: TG.dai, canh: TG.canh.map((c) => ({ id: c.id, tu: c.tu, dai: c.dai, uoc: Object.values(c.M).some((m) => m.uoc) })) }; window.READY = true;
  if (Q.has('xem')) { const t0 = performance.now() - (+Q.get('xem') || 0) * 1000; (function f() { render(((performance.now() - t0) / 1000) % TG.dai); requestAnimationFrame(f); })(); }
}
nap().catch((e) => { window.LOI = e.stack || String(e); console.error(e); });
