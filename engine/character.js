// Một nhân vật: nạp mô hình (figure.js của moodreel), tô chất liệu, và mỗi khung nhận một tư thế (poses.js) để
// xoay xương: thân và tay theo góc, chân theo điểm đặt (IK), tay bị đẩy ra khỏi thân và phụ kiện, khăn/thẻ/tóc đung đưa.
import { THREE } from '../vendor/moodreel/kit/three.js';
import * as figure from '../vendor/moodreel/kit/figure.js';
import { STYLES, toonMaterial, outlineMaterial, marksMaterial, noWind, shadeColor } from './materials.js';
import { gust } from './depth.js';
import { Face } from './face.js';

const RAD = Math.PI / 180, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), kep = (v, a, b) => Math.max(a, Math.min(b, v));
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const eul = (x, y, z) => new THREE.Quaternion().setFromEuler(e1.set(x * RAD, y * RAD, z * RAD, 'XYZ'));
const NGON = ['index', 'middle', 'ring', 'pinky'];
export const DEFAULT_COLORS = { skin: '#f0bd94', hair: '#2a1d20', top: '#8f5c33', topTrim: '#74461f', pants: '#4a3f3f', pantsTrim: '#5f5250', button: '#ecd391', shoe: '#6b4326', sole: '#3a2a22', patch1: '#dda55c', patch2: '#6787b3', patch3: '#b04f3d',
  scarf: '#f8f1e2', scarf2: '#37303c', hat: '#ecd391', hatRim: '#c9a75c', card: '#ffffff', lanyard: '#2b6fd6', ink: '#2b1d26', headwrap: '#2d2740', headwrap2: '#5b5278', sash: '#d83232', waistSash: '#f4c542', waistSashAlt: '#58b27a', beard: '#231a1c', trim: '#f2b632', limb: '#3b2a30', glove: '#fffdf4', inner: '#f3ecc4', leaf: '#4f9a3c', bodice: '#d6283c', skirt: '#33262f', medallion: '#f2b632', staff: '#7da84a' };

const khung = (a, n) => new THREE.Matrix4().makeBasis(a, n, V().crossVectors(a, n));
function ban_le(u0, f0, truoc) { const n = V().crossVectors(u0, f0); if (n.length() > 1e-3) return n.normalize(); const f = V(0, 0, truoc); f.addScaledVector(u0, -u0.dot(f)); return n.crossVectors(u0, f).normalize(); }

// cao độ viết cho người mẫu 5,2 đầu -> cao độ thật của nhân vật (hông, vai, cằm, đỉnh)
const MOC = [0, 0.485, 0.7023, 0.8077, 1];
export function mapHeight(y, moc) { if (!moc) return y; let i = 1; while (i < 4 && MOC[i] < y) i++; return moc[i - 1] + (moc[i] - moc[i - 1]) * (y - MOC[i - 1]) / (MOC[i] - MOC[i - 1]); }

export class Character {
  static async load(url, style) { const o = new Character(); await o._load(url, style); return o; } // url: output/<film>/models/<style>/<id>, không đuôi
  async _load(url, ten_pc) {
    const pc = STYLES[ten_pc]; this.pc = pc; this.ten_pc = ten_pc;
    const meta = await (await fetch(url + '.meta.json')).json(), c = meta.character; this.meta = meta; this.c = c;
    const mau = { ...DEFAULT_COLORS, ...(c.colors || {}) }, da_toi = '#' + shadeColor(mau.skin, pc).getHexString();
    this.face = new Face(meta, ten_pc, { da: mau.skin, da_toi, toc: mau.brows || mau.hair, muc: pc.muc, mat: mau.iris, mat_sang: mau.irisLight, nu: c.female, tran: (c.hair && c.hair.hairline) || 0.74, re_ngoi: c.hair && c.hair.middlePart, che_tran: this._che_tran(meta), toc_mai: c.hair && c.hair.bangs > 0, mui: c.nose ?? 1, mat_kieu: c.eyeShape, may_kieu: c.browShape, moi: c.lips, mau_moi: mau.lips, mat_to: c.eyeSize, vat: meta.isObject, chu_than: c.bodyText, mau_chu_than: c.bodyTextColor, may_day: c.browThickness, rau_lun: c.stubble && ten_pc === 'scifi' ? da_toi : null });
    this.gio = noWind().gio; const bay = {}, wind = (m) => (bay[m] ||= { gio: this.gio, vung: noWind().vung }); // mỗi chất liệu một vùng bay, chung một luồng gió
    const kho = {}, tao = (p, m) => {
      const k = m; if (kho[k]) return kho[k];
      if (m === 'faceSkin') return (kho[k] = toonMaterial(mau.skin, pc, { nguong: pc.nguong * 0.42, mat: { texture: this.face.texture, tam: meta.faceCenter, cam: meta.chinY, hh: meta.headHeight }, cao: meta.height }));
      const hoa = { scarf: 'checkered', headwrap: 'swirl', hair: 'hair' }[m];
      kho[k] = toonMaterial(mau[m] || '#cccccc', pc, { wind: wind(m), cao: meta.height, hoa: (c.patterns && c.patterns[m]) || hoa, cam: meta.chinY, hh: meta.headHeight, mau2: mau[m + '2'] || (m === 'hair' ? '#' + new THREE.Color(mau.hair).lerp(new THREE.Color('#d8a987'), 0.20).getHexString() : undefined) }); kho[k].userData.key = m; return kho[k];
    };
    const f = (this.f = await figure.load(url + '.json', { material: tao }));
    const manh = /button|card_|necktie|fedora_band|placket|bodice|pocket|patch|skirt|headband|medallion|lanyard|strap|handle|^ring|hat_rings|mustache|glasses/;
    const V1 = outlineMaterial(pc, 1), V2 = outlineMaterial(pc, 0.5);
    const H = meta.height, day = (n) => { const g = f.meshes.find((m) => m.name === n)?.geometry; g?.computeBoundingBox(); return g?.boundingBox; }, ao = day('top'), cv = day('necktie');
    const quan = f.meshes.find((m) => m.name === 'pants')?.geometry; if (ao && quan) { const p = quan.attributes.position, n = quan.attributes.normal; for (let i = 0; i < p.count; i++) { const k = kep((p.getY(i) - ao.min.y - 0.015) / 0.04, 0, 1) * 0.018; if (k) p.setXYZ(i, p.getX(i) - n.getX(i) * k, p.getY(i), p.getZ(i) - n.getZ(i) * k); } } // phần quần khuất dưới áo co vào, để cúi người không chọc thủng áo
    if (ao && ao.min.y < H * 0.36) for (const k of ['top', 'topTrim', 'trim']) wind(k).vung.value.set(H * 0.42, ao.min.y, 0.075, 0); // áo dài: vạt dưới đùi bay, tay áo ở cao hơn nên đứng yên
    if (cv) wind('necktie').vung.value.set(cv.max.y - 0.05, cv.min.y, 0.07, 0); wind('hair').vung.value.set(meta.chinY + meta.headHeight * 0.86, meta.chinY + meta.headHeight * 1.05, 0.03, 0);
    for (const m of [...f.meshes]) {
      m.castShadow = !manh.test(m.name); m.receiveShadow = m.name !== 'head';
      const o = new THREE.SkinnedMesh(m.geometry, bay[m.material.userData.key]?.vung.value.z ? outlineMaterial(pc, manh.test(m.name) ? 0.5 : 1, bay[m.material.userData.key]) : manh.test(m.name) ? V2 : V1); o.bind(f.skeleton, new THREE.Matrix4()); o.frustumCulled = false; o.name = 'outline_' + m.name; o.renderOrder = -1; f.root.add(o);
    }
    this.root = new THREE.Group(); this.root.add(f.root);
    this.nghi = {}; for (const [b, v] of Object.entries(f.rest)) this.nghi[b] = v.clone();
    this.cuc_bo = {}; for (const [b, x] of Object.entries(f.bones)) this.cuc_bo[b] = x.position.clone();
    this.lo_xo = (meta.springs || []).map((l) => ({ ...l, from: V(...l.from), to: V(...l.to) }));
    // mẫu đỉnh của lưới bàn tay, để chạm mặt bằng da thật chứ không bằng vài điểm xương
    this.da_tay = {}; for (const m of f.meshes) { const k = /^([lr])_(?:hand|sleeve_cuff)$/.exec(m.name); if (k) { const n = m.geometry.attributes.position.count, b = Math.max(1, Math.floor(n / (m.name.endsWith('hand') ? 260 : 90))); (this.da_tay[k[1]] ||= []).push({ m, i: Array.from({ length: Math.floor(n / b) }, (_, j) => j * b) }); } }
    this._bo = null; this.penetration = 0;
  }
  _che_tran(meta) { return (meta.character.accessories || []).some((a) => /hat|fedora|headwrap|headband|turban|cap/i.test(typeof a === 'string' ? a : a.name)); } // mũ, khăn che trán
  blow(t, strength) { const a = this.root.rotation.y; this.gio.value.set(Math.cos(a), Math.sin(a), t, strength * gust(t, this.root.position.x)); } // gió thổi về +x của sân khấu, đổi sang hướng của thân
  enableComicFace() { const h = this.f.meshes.find((m) => m.name === 'head'), o = new THREE.SkinnedMesh(h.geometry, marksMaterial(this.face.enableMarks(), this.meta, this._che_tran(this.meta) ? 0.02 : 0.05)); o.bind(this.f.skeleton, new THREE.Matrix4()); o.frustumCulled = false; o.name = 'face_marks'; o.renderOrder = 2; this.f.root.add(o); }
  // vị trí thế giới của một điểm nghỉ gắn trên xương
  diem(xuong, p) { const b = this.f.bones[xuong]; return V(p.x, p.y, p.z).sub(this.nghi[xuong]).applyMatrix4(b.matrixWorld); }

  _ik(a, b, c, dich, cuc, truoc) { // hai khớp a-b-c: đưa gốc xương c tới `dich`, khớp giữa hướng về `cuc` (điểm thế giới)
    const B = this.f.bones, R = this.nghi, A = B[a], M = B[b];
    A.parent.updateWorldMatrix(true, false);
    const L1 = R[b].distanceTo(R[a]), L2 = R[c].distanceTo(R[b]), u0 = R[b].clone().sub(R[a]).normalize(), f0 = R[c].clone().sub(R[b]).normalize(), n0 = ban_le(u0, f0, truoc);
    const tren = m1.extractRotation(A.parent.matrixWorld).clone(), vai = V().copy(A.position).applyMatrix4(A.parent.matrixWorld);
    const to = dich.clone().sub(vai); let d = to.length(); const t = to.divideScalar(d || 1); d = kep(d, Math.abs(L1 - L2) + 1e-4, (L1 + L2) * 0.9985);
    const ng = cuc.clone().sub(vai); ng.addScaledVector(t, -ng.dot(t)); if (ng.length() < 1e-6) ng.set(0, 0, truoc).addScaledVector(t, -t.z * truoc); ng.normalize();
    const al = (L1 * L1 - L2 * L2 + d * d) / (2 * d), of = Math.sqrt(Math.max(L1 * L1 - al * al, 0)), k = vai.clone().addScaledVector(t, al).addScaledVector(ng, of);
    const u1 = k.clone().sub(vai).normalize(), f1 = vai.clone().addScaledVector(t, d).sub(k).normalize(), n1 = V().crossVectors(ng, t).normalize(); if (truoc < 0) n1.negate(); if (truoc < 0) n1.negate();
    const W1 = khung(u1, n1).multiply(khung(u0, n0).transpose()), W2 = khung(f1, n1).multiply(khung(f0, n0).transpose());
    A.quaternion.setFromRotationMatrix(tren.clone().transpose().multiply(W1)); M.quaternion.setFromRotationMatrix(W1.clone().transpose().multiply(W2));
    A.updateMatrixWorld(true);
  }

  // đẩy một điểm ra khỏi thân (mặt cắt bầu dục theo chiều cao); trả về độ lún trước khi đẩy
  _day_ra(p, khe) {
    const cat = this.meta.bodySections, B = this.f.bones, d = this._d || (this._d = V()); let xau = 0;
    for (const xg of ['chest', 'spine2', 'hips']) {
      const M = m2.copy(B[xg].matrixWorld), nguoc = M.clone().invert(); d.copy(p).applyMatrix4(nguoc).add(this.nghi[xg]);
      const y0 = xg === 'chest' ? this.nghi.chest.y : xg === 'spine2' ? this.nghi.spine.y : -9, y1 = xg === 'chest' ? 9 : xg === 'spine2' ? this.nghi.chest.y : this.nghi.spine.y;
      if (d.y < y0 || d.y >= y1 || d.y < cat[0][0] || d.y > cat[cat.length - 1][0]) continue;
      let i = 1; while (i < cat.length - 1 && cat[i][0] < d.y) i++;
      const a = cat[i - 1], b = cat[i], s = kep((d.y - a[0]) / (b[0] - a[0] || 1), 0, 1), L = (j) => a[j] + (b[j] - a[j]) * s, rx = L(1) + khe, rz = (d.z > 0 ? L(2) : L(3)) + khe;
      const q = Math.hypot(d.x / rx, d.z / rz); if (q >= 1) continue;
      const k = 1 / Math.max(q, 0.15); xau = Math.max(xau, (k - 1) * Math.hypot(d.x, d.z));
      if (q < 0.05) d.z = rz; else { d.x *= k; d.z *= k; }
      p.copy(d.sub(this.nghi[xg]).applyMatrix4(B[xg].matrixWorld));
    }
    return xau;
  }

  // vectơ cần dời bàn tay để không đỉnh nào nằm trong đầu (hệ thế giới); null nếu không chạm
  _tay_trong_dau(s) {
    const cat = this.meta.headSections, T = this.da_tay[s]; if (!cat || !T) return null; const D = this.f.bones.head, H_ = this.f.bones[`${s}_hand`], hh = this.meta.headHeight, tam = this.diem('head', V(...this.meta.faceCenter));
    if (V().setFromMatrixPosition(H_.matrixWorld).distanceTo(tam) > 1.25 * hh) return null;
    const M = D.matrixWorld, nguoc = M.clone().invert(), g = this.nghi.head, v = V(), day = V(), xa = V(); let max = 0;
    for (const { m, i: ds } of T) for (const i of ds) {
      v.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld).applyMatrix4(nguoc).add(g);
      if (v.y < cat[0][0] || v.y > cat[cat.length - 1][0]) continue; let j = 1; while (j < cat.length - 1 && cat[j][0] < v.y) j++;
      const a = cat[j - 1], b = cat[j], u = (v.y - a[0]) / (b[0] - a[0] || 1), L = (k) => a[k] + (b[k] - a[k]) * u + 0.002, rx = L(1), rz = v.z > 0 ? L(2) : L(3), q = Math.hypot(v.x / rx, v.z / rz); if (q >= 1) continue;
      if (v.z > 0 && Math.abs(v.x) < 0.8 * rx) xa.set(0, 0, rz * Math.sqrt(1 - (v.x / rx) ** 2) - v.z); else { const k = 1 / Math.max(q, 0.2) - 1; xa.set(v.x * k, 0, v.z * k); } // trước mặt thì lùi thẳng ra, bên cạnh thì toả ra
      if (xa.length() > max) { max = xa.length(); day.copy(xa); }
    }
    return max > 0 ? day.transformDirection(M).multiplyScalar(max) : null;
  }

  setPose(p) { // đặt mọi xương theo tư thế p
    if (this.meta.isObject) p = { ...p, lung: { gap: p.lung.gap * 0.5, xoay: p.lung.xoay * 0.8, nghieng: p.lung.nghieng }, dau: { gap: p.dau.gap * 0.5, xoay: p.dau.xoay, nghieng: p.dau.nghieng } }; // thân cứng: gập ít hơn người
    const f = this.f, B = f.bones, H = this.meta.height;
    for (const b in B) { B[b].quaternion.identity(); B[b].position.copy(this.cuc_bo[b]); }
    this.root.position.set(p.goc.x, p.goc.y, p.goc.z); this.root.rotation.set(p.goc.nga * RAD, p.goc.xoay * RAD, p.goc.nghieng * RAD, 'YXZ'); this.root.updateMatrixWorld(true);
    const hc = this.meta.bodyHeight || H; B.hips.position.x += p.hong.sang * hc; B.hips.position.y += p.hong.len * hc; B.hips.position.z += p.hong.truoc * hc; B.hips.quaternion.copy(eul(p.hong.gap, p.hong.xoay, p.hong.nghieng));
    for (const [b, k] of [['spine', 0.30], ['spine2', 0.35], ['chest', 0.35]]) B[b].quaternion.copy(eul(p.lung.gap * k, p.lung.xoay * k, p.lung.nghieng * k));
    B.neck.quaternion.copy(eul(p.dau.gap * 0.4, p.dau.xoay * 0.42, p.dau.nghieng * 0.45)); B.head.quaternion.copy(eul(p.dau.gap * 0.6, p.dau.xoay * 0.58, p.dau.nghieng * 0.55));
    const nay = p.dau.nay || 0; B.head.scale.set(1 - nay * 0.5, 1 + nay, 1 - nay * 0.5); // đầu nảy khi đổi mặt
    f.root.updateMatrixWorld(true); this.penetration = 0;
    for (const s of ['l', 'r']) {
      const k = s === 'l' ? 1 : -1, t = s === 'l' ? p.tayL : p.tayR, d0 = this.nghi[`${s}_forearm`].clone().sub(this.nghi[`${s}_upperarm`]).normalize();
      const cao_ = Math.max(0, 40 - t.ha - 55, t.dua - 60); B[`${s}_clav`].quaternion.copy(eul(0, -k * Math.max(0, t.dua) * 0.10, k * kep(cao_, 0, 90) * 0.24 + k * (t.nhun || 0)));
      B[`${s}_upperarm`].quaternion.copy(eul(-t.dua, 0, -k * t.ha)).multiply(q1.setFromAxisAngle(d0, k * t.van * RAD));
      B[`${s}_forearm`].quaternion.setFromAxisAngle(ban_le(d0, d0, 1), t.gap * RAD);
      B[`${s}_clav`].updateMatrixWorld(true);
      if (t.kt < 0.999) { // người bụng to: tay buông tự dạng ra vừa đủ để khỏi chạm hông (dò nhị phân nên chuyển động vẫn liền)
        const rong_ = (this.meta.isObject ? 0.0165 : 0.026) * H, cham = (g) => { B[`${s}_upperarm`].quaternion.copy(eul(-t.dua, 0, -k * (t.ha - g))).multiply(q1.setFromAxisAngle(d0, k * t.van * RAD)); B[`${s}_upperarm`].updateMatrixWorld(true); const c = V().setFromMatrixPosition(B[`${s}_hand`].matrixWorld), n = V().setFromMatrixPosition(B[`${s}_forearm`].matrixWorld), g2 = c.clone().lerp(n, 0.45), m = this.diem(`${s}_hand`, this.nghi[`${s}_hand`].clone().addScaledVector(d0, this.meta.palmLength * 0.8)); return Math.max(this._day_ra(n, rong_ * 1.15), this._day_ra(g2, rong_ * 1.04), this._day_ra(c, 0.025 * H), this._day_ra(m, 0.020 * H)); };
        if (cham(0) > 4e-4) { let a = 0, b = this.meta.isObject ? 60 : 42; if (cham(b) < 4e-4) for (let i = 0; i < 9; i++) { const g = (a + b) / 2; if (cham(g) > 4e-4) a = g; else b = g; } cham(b); }
      }
      const H_ = B[`${s}_hand`], E = B[`${s}_forearm`], tay = V().setFromMatrixPosition(H_.matrixWorld), khuyu = V().setFromMatrixPosition(E.matrixWorld);
      let dich = tay.clone(), can = false;
      if (t.kt > 0.001) { const mt = t.dau > 0.001 && this.meta.headHeight ? this.diem('head', V(t.toi[0] * this.meta.headHeight, this.meta.chinY + t.toi[1] * this.meta.headHeight, t.toi[2] * this.meta.headHeight)).addScaledVector(V(...t.ngon).applyMatrix4(m1.extractRotation(B.head.matrixWorld)).normalize(), -0.95 * this.meta.palmLength) : this.root.localToWorld(V(t.toi[0] * H, mapHeight(t.toi[1], this.meta.levels) * H, (t.toi[2] + (this.meta.belly || 0) * (t.toi[1] < 0.5 ? 0.115 : 0)) * H)); this._day_ra(mt, 0.034 * H); dich.lerp(mt, t.kt); // đích nằm trong bụng thì đưa ra mặt bụng
        can = true; khuyu.lerp(this.root.localToWorld(V(k * (t.khuyu ? t.khuyu[0] : 0.30) * H, mapHeight(t.khuyu ? t.khuyu[1] : 0.52, this.meta.levels) * H, (t.khuyu ? t.khuyu[2] : -0.12) * H)), t.kt * 0.9); }
      if (can) this._ik(`${s}_upperarm`, `${s}_forearm`, `${s}_hand`, dich, khuyu, 1);
      // chống xuyên: bàn tay, cổ tay, giữa cẳng tay, khuỷu
      const rt = (this.meta.isObject ? 0.0165 : 0.026) * H, bt = this.meta.palmLength;
      const so_lan = this.meta.isObject || this.meta.belly > 0.4 ? 24 : 8; for (let lan = 0; lan < so_lan; lan++) {
        const c = V().setFromMatrixPosition(H_.matrixWorld), n = V().setFromMatrixPosition(E.matrixWorld), dau = this.diem(`${s}_hand`, this.nghi[`${s}_hand`].clone().addScaledVector(d0, bt * 1.1));
        const diem = [[dau, 0.018 * H, 1], [c.clone().lerp(dau, 0.5), 0.024 * H, 1], [c, 0.022 * H, 1], [c.clone().lerp(n, 0.45), rt, 0.9], [n, rt * 1.05, 0]]; let max = 0; const dayT = V(), dayN = V();
        for (const [q, khe, tay_] of diem) { const g = q.clone(), x = this._day_ra(g, khe); if (x > 1e-4) { const dl = g.sub(q); if (tay_ && dl.length() > dayT.length()) dayT.copy(dl); if (!tay_) dayN.copy(dl); max = Math.max(max, x); } }
        if (lan === so_lan - 1) this.penetration = Math.max(this.penetration, max);
        if (max < 5e-4) break;
        if (lan < 8) { dich = c.add(dayT.multiplyScalar(1.04)); khuyu.copy(n).add(dayN.multiplyScalar(3)); if (dayN.length() < 1e-5) khuyu.addScaledVector(dayT, 0.6); }
        else { dich.addScaledVector(dayT, 0.7).addScaledVector(dayN, 1.6); khuyu.addScaledVector(dayN, 2.5).addScaledVector(dayT, 0.8); } // còn chạm: cộng dồn nhẹ dần thay vì đặt lại, để không dao động
        this._ik(`${s}_upperarm`, `${s}_forearm`, `${s}_hand`, dich, khuyu, 1);
      }
      // xoay cẳng tay, cổ tay (giới hạn như người), ngón tay
      const ban_tay = () => {
      B[`${s}_twist`].quaternion.setFromAxisAngle(d0, k * kep(t.sap, -85, 85) * RAD);
      const ngang = V(0, 0, 1), long_ = V().crossVectors(d0, ngang).multiplyScalar(k).normalize(); // trục gập cổ tay
      B[`${s}_hand`].quaternion.setFromAxisAngle(ngang, -k * kep(t.co[0], -60, 65) * RAD).multiply(q2.setFromAxisAngle(long_, kep(t.co[1], -25, 30) * RAD));
      if (t.kh > 0.001) { // hướng mong muốn: ngon = hướng các ngón, long = hướng lòng bàn tay chỉ tới (trục nhân vật)
        const R = m1.extractRotation(t.dau > 0.001 ? B.head.matrixWorld : this.root.matrixWorld), F = V(...t.ngon).applyMatrix4(R).normalize(), N = V(...t.long).applyMatrix4(R); N.addScaledVector(F, -N.dot(F)).normalize();
        const N0 = V(-k * Math.cos(40 * RAD), -Math.sin(40 * RAD), 0), den = new THREE.Quaternion().setFromRotationMatrix(khung(F, N).multiply(khung(d0, N0).transpose()));
        const q = E.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(den); // so với cẳng tay
        const dt = q.x * d0.x + q.y * d0.y + q.z * d0.z, xo = new THREE.Quaternion(d0.x * dt, d0.y * dt, d0.z * dt, q.w); if (xo.length() < 1e-5) xo.identity(); xo.normalize();
        let g = 2 * Math.atan2(xo.x * d0.x + xo.y * d0.y + xo.z * d0.z, xo.w); if (g > Math.PI) g -= 2 * Math.PI; if (g < -Math.PI) g += 2 * Math.PI; const gx = kep(g, -100 * RAD, 100 * RAD), xo2 = new THREE.Quaternion().setFromAxisAngle(d0, gx);
        const gap = xo.clone().invert().premultiply(q); let ga = 2 * Math.acos(kep(Math.abs(gap.w), 0, 1)); if (ga > 72 * RAD) gap.slerp(new THREE.Quaternion(), 1 - (72 * RAD) / ga);
        // gap đang tính trong khung cẳng tay; đưa về khung sau khi đã xoay
        B[`${s}_twist`].quaternion.slerp(xo2, t.kh); B[`${s}_hand`].quaternion.slerp(xo2.clone().invert().multiply(gap).multiply(xo2), t.kh); B[`${s}_twist`].updateMatrixWorld(true);
      }
      const long2 = V(-k * Math.cos(40 * RAD), -Math.sin(40 * RAD), 0);
      NGON.forEach((n, i) => {
        const a = this.nghi[`${s}_${n}`], b = this.nghi[`${s}_${n}2`], h = b.clone().sub(a).normalize(), truc = V().crossVectors(h, long2).normalize(), xoe = (t.xoe || 0) * (9 - 6.5 * i);
        const nam = Array.isArray(t.nam) ? t.nam[i] : t.nam + i * 0.035;
        B[`${s}_${n}`].quaternion.setFromAxisAngle(long2, k * xoe * RAD).multiply(q1.setFromAxisAngle(truc, kep(nam, 0, 1) * 86 * RAD)); B[`${s}_${n}2`].quaternion.setFromAxisAngle(truc, kep(nam, 0, 1) * 96 * RAD);
      });
      const a = this.nghi[`${s}_thumb`], b = this.nghi[`${s}_thumb2`], h = b.clone().sub(a).normalize(), truc = V().crossVectors(h, d0.clone().multiplyScalar(0.5).add(long2)).normalize(), nc = t.cai ?? (Array.isArray(t.nam) ? 0.6 : t.nam);
      B[`${s}_thumb`].quaternion.setFromAxisAngle(truc, nc * 34 * RAD); B[`${s}_thumb2`].quaternion.setFromAxisAngle(truc, nc * 46 * RAD); B[`${s}_twist`].updateMatrixWorld(true);
      };
      // chống xuyên đầu: dời cả bàn tay ra cho tới khi da tay vừa chạm mặt, tóc
      for (let lan = 0; lan < 9; lan++) { ban_tay(); const d = this._tay_trong_dau(s); if (!d) break; if (lan === 8) { this.penetration = Math.max(this.penetration, d.length()); break; } this._ik(`${s}_upperarm`, `${s}_forearm`, `${s}_hand`, V().setFromMatrixPosition(H_.matrixWorld).add(d), can ? khuyu : V().setFromMatrixPosition(E.matrixWorld), 1); }
    }
    for (const s of ['l', 'r']) { // chân: cổ chân tới điểm đặt, bàn chân giữ góc với mặt đất
      const k = s === 'l' ? 1 : -1, c = s === 'l' ? p.chanL : p.chanR, cx = c.x * hc + (this.meta.isObject ? this.meta.footX - 0.064 * hc : 0), dich = this.root.localToWorld(V(k * cx, c.y * hc, c.z * hc)), goi = this.root.localToWorld(V(k * (cx + (0.03 + (c.goi || 0)) * hc), 0.3 * hc, 0.9 * hc));
      if (c.tu_do) { B[`${s}_thigh`].quaternion.copy(eul(-c.dui, 0, k * (c.dang || 0))); B[`${s}_shin`].quaternion.copy(eul(c.gap, 0, 0)); B[`${s}_foot`].quaternion.copy(eul(c.ban || 0, 0, 0)); continue; }
      this._ik(`${s}_thigh`, `${s}_shin`, `${s}_foot`, dich, goi, 1);
      const cha = new THREE.Quaternion().setFromRotationMatrix(m1.extractRotation(B[`${s}_shin`].matrixWorld)).invert(), the_ = new THREE.Quaternion().setFromRotationMatrix(m1.extractRotation(this.root.matrixWorld));
      B[`${s}_foot`].quaternion.copy(cha.multiply(the_).multiply(eul(c.ngua, k * (c.xoe ?? 9), 0))); B[`${s}_toe`].quaternion.copy(eul(-Math.max(0, c.ngua) * 0.85, 0, 0));
    }
    f.root.updateMatrixWorld(true);
  }

  // tư thế tại t, có khăn/thẻ/tóc đung đưa. dang(t) phải là hàm thuần; mô phỏng bước cố định từ t0 nên tua tới lui đều như nhau
  update(t, dang, t0 = 0) {
    if (!this.lo_xo.length) { this.setPose(dang(t)); return; }
    const h = 1 / (this.stepRate ?? 48), n = Math.max(0, Math.round((t - t0) / h));
    if (!this._bo || this._bo.dang !== dang || this._bo.t0 !== t0) this._bo = { dang, t0, luu: [] };
    const luu = this._bo.luu;
    const buoc = (i) => {
      this.setPose(dang(t0 + i * h)); const cu = luu[i - 1], moi = [];
      this.lo_xo.forEach((l, j) => {
        const b = this.f.bones[l.bone]; b.quaternion.identity(); b.updateMatrixWorld(true);
        const dau = V().setFromMatrixPosition(b.matrixWorld), nghi = this.diem(l.bone, l.to), L = l.to.distanceTo(l.from), roi = dau.clone().add(V(0, -L, 0)), dich = nghi.clone().lerp(roi, l.gravity).sub(dau).setLength(L).add(dau);
        let p, v; if (!cu) { p = dich.clone(); v = V(); } else { p = cu[j].p.clone(); v = cu[j].v.clone(); v.addScaledVector(dich.clone().sub(p), l.stiffness * h).multiplyScalar(Math.exp(-l.damping * h)); p.addScaledVector(v, h); }
        p.sub(dau).setLength(L).add(dau); this._day_ra(p, l.clearance); p.sub(dau).setLength(L).add(dau); if (cu) { v.copy(p).sub(cu[j].p).divideScalar(h); if (v.length() > 6) v.setLength(6); }
        this._xoay(l, dau, p); moi.push({ p, v });
      });
      luu[i] = moi;
    };
    for (let i = luu.length; i < n; i++) buoc(i);
    if (luu.length <= n) buoc(n);
    else { this.setPose(dang(t0 + n * h)); this.lo_xo.forEach((l, j) => { const b = this.f.bones[l.bone]; b.quaternion.identity(); b.updateMatrixWorld(true); this._xoay(l, V().setFromMatrixPosition(b.matrixWorld), luu[n][j].p); }); }
  }
  _xoay(l, dau, p) { // quay xương để đầu mút hướng tới p
    const b = this.f.bones[l.bone], tu = this.diem(l.bone, l.to).sub(dau).normalize(), den = p.clone().sub(dau).normalize(), the_ = new THREE.Quaternion().setFromUnitVectors(tu, den), cha = b.parent.getWorldQuaternion(new THREE.Quaternion());
    b.quaternion.copy(cha.clone().invert().multiply(the_).multiply(cha)); b.updateMatrixWorld(true);
  }
}
