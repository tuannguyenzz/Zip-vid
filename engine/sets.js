// Bối cảnh 3D tô kiểu hoạt hình: khối thật tính bằng mét, đứng chung cảnh với nhân vật nên máy quay tự cho đúng phối cảnh.
// Bật cho cả phim bằng "backgroundStyle": "3d"; tên bối cảnh giữ nguyên như bản SVG.
// Trục: x sang phải, y lên trên, z về phía máy; mặt sân khấu y = 0, nhân vật đứng quanh z = 0.
// Mảng màu phẳng hai sắc (sáng/tối), nét mực là khối mảnh có bề dày thật: ở xa tự nhỏ lại và nhạt dần theo sương.
import { THREE } from '../vendor/moodreel/kit/three.js';
import { COC, GUST, LIGHT_ONLY, blow, flyingLeaves, sunShaft } from './depth.js';
const { PI, sin, cos, max, hypot } = Math;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const makeRandom = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

class SetBuilder {
  constructor(seed, ink) {
    this.random = makeRandom(seed); this.ink = ink;
    this.front = { position: [], normal: [], color: [], lit: [], sway: [], age: [] }; this.hull = { position: [], normal: [], color: [], lit: [], sway: [], age: [] };
  }
  shade(w, h, d, x, y, z) { (this.shades ||= []).push([w, h, d, x, y, z]); } // khối vô hình chỉ để đổ bóng lên tường
  range(a, b) { return a + (b - a) * this.random(); }
  pick(list) { return list[Math.floor(this.random() * list.length)]; }
  _push(to, p, n, c, lit, sway, age = 0) { to.age.push(age); to.position.push(p.x, p.y, p.z); to.normal.push(n.x, n.y, n.z); to.color.push(c.r, c.g, c.b); to.lit.push(lit); to.sway.push(...sway); }
  // o: at [x,y,z], rotate [x,y,z] độ, ink: bề dày nét ở cạnh gãy, outline: bề dày viền ngoài của khối tròn, lit: 0 = màu phẳng, age 0..1: vết ố, rêu, vệt nước mưa, sway: (điểm) => [biên độ m, pha]
  add(geometry, color, o = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone(), c = new THREE.Color(color), ink = new THREE.Color(o.inkColor || this.ink), still = [0, 0];
    g.applyMatrix4(new THREE.Matrix4().compose(V(...(o.at || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rotate || [0, 0, 0]).map((a) => (a * PI) / 180))), V(1, 1, 1)));
    const p = g.attributes.position, n = g.attributes.normal, a = V(), b = V();
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(n, i); const s = o.sway ? o.sway(a) : still; this._push(this.front, a, b, c, o.lit ?? 1, s, o.age ?? 0);
      if (o.outline) this._push(this.hull, a.clone().addScaledVector(b, o.outline), b, ink, 0, s);
    }
    if (o.ink !== 0) { const e = new THREE.EdgesGeometry(g, 28).attributes.position; for (let i = 0; i < e.count; i += 2) this.line(V().fromBufferAttribute(e, i), V().fromBufferAttribute(e, i + 1), o.ink ?? 0.005, ink, o.sway); }
    return this;
  }
  line(a, b, radius, color = this.ink, sway) { // nét mực: thanh bốn mặt
    const d = b.clone().sub(a), c = new THREE.Color(color); if (d.length() < 1e-5) return; d.normalize();
    const u = V().crossVectors(d, Math.abs(d.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(), v = V().crossVectors(d, u), at = (p, k) => p.clone().addScaledVector(u, cos((k * PI) / 2) * radius).addScaledVector(v, sin((k * PI) / 2) * radius);
    for (let k = 0; k < 4; k++) for (const p of [at(a, k), at(a, k + 1), at(b, k), at(b, k), at(a, k + 1), at(b, k + 1)]) this._push(this.front, p, d, c, 0, sway ? sway(p) : [0, 0]);
  }
  box(w, h, d, x, y, z, color, o = {}) { return this.add(new THREE.BoxGeometry(w, h, d), color, { at: [x, y, z], ...o }); } // tâm khối ở (x, y, z)
  tube(r0, r1, h, x, y, z, color, o = {}) { return this.add(new THREE.CylinderGeometry(r0, r1, h, o.sides || 14), color, { at: [x, y, z], outline: 0.005, ink: 0, ...o }); }
  ball(r, x, y, z, color, o = {}) { const g = new THREE.SphereGeometry(1, 20, 14); g.scale(...(Array.isArray(r) ? r : [r, r, r])); return this.add(g, color, { at: [x, y, z], outline: 0.006, ink: 0, ...o }); }
  flat(points, z, color, o = {}) { return this.add(new THREE.ShapeGeometry(new THREE.Shape(points.map((p) => new THREE.Vector2(...p)))), color, { at: [0, 0, z], ink: 0, ...o }); } // hình phẳng quay mặt về máy
  floor(points, y, color, o = {}) { return this.add(new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)))), color, { rotate: [-90, 0, 0], at: [0, y, 0], ink: 0, ...o }); } // hình phẳng nằm trên sàn, điểm là [x, z]
  tuft(x, z, height, color, blades = 5) { // bụi cỏ
    const phase = x * 1.7 + z; for (let i = 0; i < blades; i++) { const h = height * this.range(0.6, 1), lean = this.range(-0.5, 0.5) * height, x0 = x + this.range(-0.5, 0.5) * height, w = height * 0.09; this.flat([[x0 - w, 0], [x0 + w, 0], [x0 + lean, h]], z + this.range(-0.05, 0.05), color, { lit: 0, sway: (p) => [0.05 * max(0, p.y / height), phase] }); }
  }
  bamboo(x, z, height, radius, color, leafColors) {
    const lean = this.range(-0.05, 0.05), phase = x * 0.8 + z * 0.5, bend = (y) => lean * y + 0.012 * Math.sign(lean) * y * y, sway = (p) => [0.24 * (max(0, p.y) / height) ** 2, phase], step = this.range(0.42, 0.56);
    for (let y = 0; y < height; y += step) {
      const x0 = x + bend(y), x1 = x + bend(y + step), r = radius * (1 - (0.55 * y) / height), tilt = (-Math.atan2(x1 - x0, step) * 180) / PI, mid = [(x0 + x1) / 2, y + step / 2, z];
      this.add(new THREE.CylinderGeometry(r * 0.94, r, step, 8), color, { at: mid, rotate: [0, 0, tilt], ink: 0, outline: 0.008, sway }); this.add(new THREE.CylinderGeometry(r * 1.2, r * 1.2, 0.028, 8), color, { at: [x0, y, z], rotate: [0, 0, tilt], ink: 0, outline: 0.006, sway });
      if (y > height * 0.28 && this.random() < 0.85) for (let i = 0, n = 5 + Math.floor(this.random() * 4), side = this.random() < 0.5 ? -1 : 1; i < n; i++) { // chùm lá rủ
        const a = side * this.range(0.15, 1.5) - 0.35, L = this.range(0.34, 0.62), w = L * 0.11, bx = x1 + side * this.range(0.05, 0.42), by = y + step + this.range(-0.1, 0.16), dx = cos(a) * side * L, dy = -Math.abs(sin(a)) * L, nx = -dy / L, ny = dx / L, zz = z + this.range(-0.25, 0.25);
        this.flat([[bx, by], [bx + dx * 0.35 + nx * w, by + dy * 0.35 + ny * w], [bx + dx, by + dy], [bx + dx * 0.35 - nx * w, by + dy * 0.35 - ny * w]], zz, this.pick(leafColors), { lit: 0, sway: (p) => [0.24 * (max(0, p.y) / height) ** 2 + 0.05, phase + i] });
      }
    }
  }
  blob(x, y, w, h, n = 12) { return Array.from({ length: n }, (_, k) => { const a = (k * 2 * PI) / n, r = this.range(0.72, 1.12); return [x + cos(a) * w * r, y + sin(a) * h * r]; }); } // mảng méo tự nhiên
  roof(z, half, reach, eave, ridge, colors, wall, { x: x0 = 0, step = 0.128, curls = true } = {}) { // mái ngói ống hai dốc, đầu đao cong, bờ nóc
    const slope = hypot(ridge - eave, reach), pitch = (Math.atan2(ridge - eave, reach) * 180) / PI, mid = (eave + ridge) / 2, at = (x, y, up) => [x, y + up * cos((pitch * PI) / 180)];
    for (const s of [-1, 1]) {
      this.box(half * 2, 0.06, slope, x0, mid, z + (s * reach) / 2, colors.base, { rotate: [s * pitch, 0, 0] });
      for (let x = -half + 0.08, i = 0; x < half; x += step, i++) { const lost = this.random() < 0.05 ? this.range(0.25, 0.5) : 0, L = slope * (1 - lost) + 0.05, off = (slope * lost) / 2; this.tube(step * 0.36, step * 0.36, L, ...at(x0 + x, mid + off * sin((pitch * PI) / 180) + 0.02, 0.028), z + s * (reach / 2 - off * cos((pitch * PI) / 180)), this.pick(colors.tiles), { rotate: [90 + s * pitch, 0, 0], sides: 8, age: 0.8 }); this.add(new THREE.CylinderGeometry(step * 0.39, step * 0.39, 0.03, 10), colors.trim, { at: [x0 + x, eave + 0.05, z + s * (reach + 0.025)], rotate: [90, 0, 0], ink: 0, outline: 0.005 }); }
      this.box(half * 2 + 0.06, 0.08, 0.07, x0, eave - 0.02, z + s * reach, colors.trim, { age: 0.6 });
      this.add(new THREE.ShapeGeometry(new THREE.Shape([[-reach, eave], [reach, eave], [0, ridge]].map((p) => new THREE.Vector2(...p)))), wall, { at: [x0 + s * (half - 0.3), 0, z], rotate: [0, 90, 0], age: 1 });
      if (curls) for (const f of [-1, 1]) { const curl = new THREE.CatmullRomCurve3([V(s * (half - 0.45), eave + 0.12, z + f * reach * 0.86), V(s * half, eave + 0.06, z + f * reach), V(s * (half + 0.2), eave + 0.16, z + f * (reach + 0.1)), V(s * (half + 0.3), eave + 0.4, z + f * (reach + 0.12)), V(s * (half + 0.2), eave + 0.5, z + f * (reach + 0.1))]); this.add(new THREE.TubeGeometry(curl, 18, 0.042, 7), colors.trim, { ink: 0, outline: 0.008 }); }
      if (!curls) continue; const tail = new THREE.CatmullRomCurve3([V(s * (half - 0.35), ridge + 0.08, z), V(s * (half - 0.02), ridge + 0.1, z), V(s * (half + 0.13), ridge + 0.24, z), V(s * (half + 0.06), ridge + 0.4, z), V(s * (half - 0.06), ridge + 0.34, z)]); this.add(new THREE.TubeGeometry(tail, 18, 0.052, 8), colors.trim, { ink: 0, outline: 0.009 });
    }
    this.box(half * 2 - 0.5, 0.17, 0.13, x0, ridge + 0.09, z, colors.trim, { age: 0.8 }); for (let x = -half + 0.45; x < half - 0.4; x += 0.2) this.box(0.1, 0.07, 0.145, x0 + x, ridge + 0.09, z, colors.base, { ink: 0.003 });
    for (let i = 0; i < 9; i++) { const k = this.range(0.1, 0.9), x = this.range(-half + 0.2, half - 0.2); this.sprout(x0 + x, ridge + (eave - ridge) * k + 0.08, z + reach * k, this.range(0.1, 0.22), '#4c7a5c'); } // cỏ mọc trên mái
  }
  arch(x, y, w, h, z, color, o = {}) { return this.flat([[x - w / 2, y], [x + w / 2, y], ...Array.from({ length: 13 }, (_, k) => [x + (w / 2) * cos((k * PI) / 12), y + h - w / 2 + (w / 2) * sin((k * PI) / 12)])], z, color, o); } // ô vòm, y là mép dưới
  sign(text, x, y, height, z, color) { // chữ nổi ghép bằng nét thẳng; dấu nặng viết sau chữ cái: 'U.'
    const bow = (from, to, cx = 0.36, cy = 0.5, rx = 0.36, ry = 0.5) => Array.from({ length: 11 }, (_, k) => { const a = ((from + ((to - from) * k) / 10) * PI) / 180; return [cx + rx * cos(a), cy + ry * sin(a)]; });
    const font = { C: [bow(50, 310)], G: [bow(50, 335), [[0.42, 0.45], [0.7, 0.45], [0.7, 0.2]]], H: [[[0, 0], [0, 1]], [[0.62, 0], [0.62, 1]], [[0, 0.5], [0.62, 0.5]]], I: [[[0, 0], [0, 1]]], N: [[[0, 0], [0, 1], [0.64, 0], [0.64, 1]]], U: [[[0, 1], ...bow(180, 360, 0.32, 0.32, 0.32, 0.32), [0.64, 1]]] }, wide = (c) => (c === ' ' ? 0.45 : c === '.' ? 0 : c === 'I' ? 0.3 : 1);
    let u = x - ([...text].reduce((n, c) => n + wide(c), 0) * height - 0.3 * height) / 2, last = 0;
    for (const c of text) { if (c === '.') this.ball(height * 0.09, u - last * height + (last > 0.5 ? 0.32 : 0) * height, y - height * 0.24, z, color, { outline: 0, lit: 0 }); for (const stroke of font[c] || []) for (let i = 1; i < stroke.length; i++) this.line(V(u + stroke[i - 1][0] * height, y + stroke[i - 1][1] * height, z), V(u + stroke[i][0] * height, y + stroke[i][1] * height, z), height * 0.085, color); if (c !== '.') last = wide(c); u += wide(c) * height; }
  }
  sprout(x, y, z, height, color) { for (let i = 0; i < 4; i++) { const lean = this.range(-0.5, 0.5) * height, x0 = x + this.range(-0.3, 0.3) * height, w = height * 0.09; this.flat([[x0 - w, y], [x0 + w, y], [x0 + lean, y + height * this.range(0.6, 1)]], z + this.range(-0.02, 0.02), color, { lit: 0, sway: (p) => [0.05 * max(0, (p.y - y) / height), x] }); } }
  banyan(x, z, height, bark, leafColors, reach) { // cây đa: thân bện nhiều rễ, cành vươn, rễ buông, tán lá nhiều lớp; reach: hướng tán nghiêng về phía sân khấu
    const limb = (points, r0, r1, o = {}) => { const c = new THREE.CatmullRomCurve3(points.map((p) => V(...p))), N = 12; for (let i = 0; i < N; i++) { const a = c.getPoint(i / N), d = c.getPoint((i + 1) / N), m = a.clone().add(d).multiplyScalar(0.5), len = a.distanceTo(d), q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().sub(a).normalize())), r = (u) => r0 + (r1 - r0) * u; this.add(new THREE.CylinderGeometry(r((i + 1) / N), r(i / N), len * 1.12, 9), bark[i % 2 ? 0 : o.tone ?? 0], { at: m.toArray(), rotate: [q.x, q.y, q.z].map((v) => (v * 180) / PI), ink: 0, outline: 0.012, age: 1 }); } };
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * PI, w = 0.3 + 0.1 * (i % 3); limb([[x + cos(a) * (w + 0.42), -0.05, z + sin(a) * (w + 0.3)], [x + cos(a) * w * 0.8, 0.3, z + sin(a) * w * 0.7], [x + cos(a + 0.5) * w * 0.52, 1.3, z + sin(a + 0.5) * w * 0.45], [x + cos(a + 1) * 0.2 + 0.1 * reach, height * 0.52, z + sin(a + 1) * 0.18]], 0.13, 0.12, { tone: i % 2 }); }
    const tips = []; for (const [dx, dy, dz] of [[1.7, 0.86, 0.5], [2.5, 0.98, -0.3], [0.9, 1.12, 0.1], [-0.9, 0.95, 0.3], [-1.6, 0.85, -0.3], [0.2, 1.2, -0.6]]) { const tip = [x + dx * reach, height * dy, z + dz]; limb([[x + 0.1 * reach, height * 0.46, z], [x + dx * 0.35 * reach, height * (0.52 + dy * 0.14), z + dz * 0.5], [x + dx * 0.72 * reach, height * dy * 0.88, z + dz * 0.8], tip], 0.13, 0.045); tips.push(tip); for (let i = 0; i < 4; i++) { const u = this.range(0.35, 0.85), rx = x + dx * u * reach, top = height * (0.52 + (dy - 0.52) * u), low = Math.abs(rx) < 1.8 ? 2.5 : this.range(0.9, 2), phase = rx * 2; this.line(V(rx, top, z + dz * u), V(rx + this.range(-0.06, 0.06), low, z + dz * u + 0.02), this.range(0.007, 0.016), bark[1], (p) => [0.12 * max(0, (top - p.y) / top), phase]); } }
    for (const [cx, cy, cz] of tips) for (let k = 0; k < 190; k++) { const a = this.range(0, 2 * PI), r = Math.sqrt(this.random()), px = cx + cos(a) * r * 1.05, py = cy + sin(a) * r * 0.52 + 0.12, pz = cz + this.range(-0.5, 0.5), L = this.range(0.15, 0.27), g = this.range(-2.6, 0.2), ux = cos(g) * L, uy = sin(g) * L, w = 0.26, tone = py > cy + 0.22 ? 2 : py > cy - 0.08 ? 1 : 0; this.flat([[px, py], [px + ux * 0.45 - uy * w, py + uy * 0.45 + ux * w], [px + ux, py + uy], [px + ux * 0.45 + uy * w, py + uy * 0.45 - ux * w]], pz, leafColors[tone], { lit: 0, sway: () => [0.07, px + py] }); }
    for (const [cx, cy, cz] of tips) this.add(new THREE.SphereGeometry(1, 14, 10).scale(0.86, 0.38, 0.12), leafColors[0], { at: [cx, cy + 0.1, cz - 0.62], ink: 0, lit: 0, sway: () => [0.05, cx] });
  }
  nearLayer(draw) { const keep = this.front; this.front = { position: [], normal: [], color: [], lit: [], sway: [], age: [] }; draw(); this.near = { front: this.front }; this.front = keep; }
  build(look) {
    const uniforms = { uTime: { value: 0 }, uWind: { value: 0 }, uHaze: { value: new THREE.Color(look.haze) }, uHazeRange: { value: new THREE.Vector3(...look.hazeRange) }, uDark: { value: new THREE.Color(look.dark) }, uDarkness: { value: look.darkness ?? 0.3 }, uLamp: { value: new THREE.Vector4(...(look.lamp || [0, 0, 0, 0])) }, uLampColor: { value: new THREE.Color(look.lampColor || '#ffffff') }, uMoss: { value: new THREE.Color(look.moss || '#4f6b52') }, uMist: { value: look.mist ?? 0 }, uFocus: { value: 6 }, uRoom: { value: new THREE.Vector4(...(look.room || [0, 0, 0, 0])) } };
    const mesh = (data, side) => {
      const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['color', 3], ['lit', 1], ['sway', 2], ['age', 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(data[k], n));
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...uniforms }, lights: true, side, polygonOffset: side === THREE.DoubleSide, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
        vertexShader: `
          attribute vec3 color; attribute float lit, age; attribute vec2 sway; uniform float uTime, uWind; ${GUST}
          #include <common>
          #include <shadowmap_pars_vertex>
          varying vec3 vColor, vNormalW, vWorld; varying float vLit, vAge;
          void main(){
            vAge = age; vec3 p = position; float w = uWind * sway.x, a = sway.y, f = w * 1.25 * blow(uTime, p.x, a);
            p.x += f; p.z += w * .35 * sin(uTime * 1.6 + a * 1.4); p.y -= abs(f) * .22;
            vColor = color; vNormalW = normal; vWorld = p; vLit = lit; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
            vec4 worldPosition = vec4(p, 1.); vec3 transformedNormal = normalMatrix * normal;
            #include <shadowmap_vertex>
          }`,
        fragmentShader: `
          #include <common>
          #include <packing>
          #include <lights_pars_begin>
          #include <shadowmap_pars_fragment>
          #include <shadowmask_pars_fragment>
          uniform float uFocus; uniform vec4 uRoom; ${COC}
          uniform vec3 uHaze, uHazeRange, uDark, uLampColor; uniform vec4 uLamp; uniform float uDarkness, uTime, uMist; uniform vec3 uMoss;
          varying vec3 vColor, vNormalW, vWorld; varying float vLit, vAge;
          float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
          float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
          float fbm(vec2 p){ return noise(p) * .55 + noise(p * 2.1 + 7.) * .28 + noise(p * 4.3 + 3.) * .17; }
          void main(){
            vec3 n = normalize(vNormalW), c = vColor;
            if (vAge > 0.) { // thời gian: vết ố hai sắc, vệt nước mưa chảy dọc, rêu bò từ chân lên
              vec2 q = abs(n.x) > .6 ? vWorld.zy : abs(n.y) > .6 ? vWorld.xz : vWorld.xy; float o = fbm(q * 1.9), w = fwidth(o) + .01, streak = noise(vec2(q.x * 9., q.y * .55)), m = fbm(q * 3.1 + 20.) - .16 * vWorld.y, mw = fwidth(m) + .01;
              c = mix(c, c * .86, vAge * smoothstep(.5 - w, .5 + w, o)); c = mix(c, c * .8, vAge * smoothstep(.62 - w, .62 + w, o)); c = mix(c, c * .87, vAge * smoothstep(.68, .72, streak) * step(abs(n.y), .6)); c = mix(c, uMoss, vAge * .62 * smoothstep(.42 - mw, .42 + mw, m));
            } float k = dot(n, normalize(vec3(-.42, .72, .55))), e = fwidth(k) + .004;
            c = mix(c, mix(c, uDark, uDarkness) * .93, vLit * (1. - smoothstep(.2 - e, .2 + e, k)));
            if (vLit > 0. && n.y < .6) c = mix(c, mix(c, uDark, .3) * .86, vLit * (1. - getShadowMask())); // bóng người, bóng mái đổ lên tường; mặt đất đã có lớp bóng riêng
            if (uRoom.z > 0. && vWorld.z > uRoom.w - .3) { // trong nhà: ánh sáng tắt dần vào góc tường, trần, chân tường
              vec3 wall = abs(n), d = max(vec3(min(vWorld.x - uRoom.x, uRoom.y - vWorld.x), min(vWorld.y, uRoom.z - vWorld.y), vWorld.z - uRoom.w), 0.); vec3 o = (1. - smoothstep(0., 1., d / vec3(1.5, .8, 1.1))) * (1. - step(.6, wall)); float k = 1. - (1. - .55 * o.x) * (1. - .4 * o.y) * (1. - .42 * o.z); c = mix(c, c * mix(uDark, vec3(1.), .32) * 1.15, k); }
            if (uLamp.w > 0.) { vec3 to = uLamp.xyz - vWorld; float d = length(to) / uLamp.w, f = fwidth(d) + .002, face = mix(1., step(-.05, dot(n, to)), vLit), g = (1. - smoothstep(1. - f, 1. + f, d)) * .5 + (1. - smoothstep(.6 - f, .6 + f, d)) * .5; c = mix(c, min(c * uLampColor * 1.5, vec3(1.)), g * face * .42); }
            c = mix(c, uHaze, smoothstep(uHazeRange.x, uHazeRange.y, distance(cameraPosition, vWorld)) * uHazeRange.z);
            if (uMist > 0.) { float far = distance(cameraPosition, vWorld), d = smoothstep(3.5, 11., far), h = exp(-max(vWorld.y, 0.) * 1.5), f = fbm(vec2(vWorld.x * .35 + uTime * .06, vWorld.z * .5 + vWorld.y * .8 - uTime * .02)); c = mix(c, uHaze * 1.55, uMist * d * h * smoothstep(.2, .75, f)); } // sương sát đất, trôi chậm
            gl_FragColor = vec4(c, 1. - coc(distance(cameraPosition, vWorld), uFocus)); // alpha: độ nét, cho engine/depth.js
            #include <colorspace_fragment>
          }` })); m.frustumCulled = false; m.receiveShadow = true; return m;
    };
    const group = new THREE.Group(), sky = makeSky(look, uniforms); group.add(sky, mesh(this.front, THREE.DoubleSide)); if (this.hull.position.length) group.add(mesh(this.hull, THREE.BackSide));
    for (const [w, h, d, x, y, z] of this.shades || []) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); m.position.set(x, y, z); m.castShadow = true; group.add(m); }
    if (look.sun) group.add(sunShaft(look.sun, uniforms, makeRandom(11)));
    if (look.leaves) group.add(flyingLeaves(look.leaves.count, look.leaves.colors, uniforms, makeRandom(9)));
    const lampAt = look.lamp ? V(...look.lamp.slice(0, 3)) : null, hang = look.lampHang ?? 0, glow = look.lampHang ? new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...LIGHT_ONLY, uniforms: { uColor: { value: new THREE.Color(look.lampColor) } }, vertexShader: 'varying vec2 q; void main(){ q = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 q; uniform vec3 uColor; void main(){ float k = max(0., 1. - length(q)); gl_FragColor = vec4(uColor, .34 * k * k); }' })) : null; if (glow) { glow.scale.setScalar(2.1); group.add(glow); } // quầng sáng quanh đèn
    let near = null; if (this.near) { near = new THREE.Group(); near.add(mesh(this.near.front, THREE.DoubleSide)); near.children[0].material.uniforms = { ...near.children[0].material.uniforms, uHazeRange: { value: new THREE.Vector3(0, 1, 0) }, uMist: { value: 0 }, uLamp: { value: new THREE.Vector4() } }; }
    return { group, near, lamp: lampAt, update(t, wind, camera, focus) { uniforms.uTime.value = t; uniforms.uWind.value = wind; uniforms.uFocus.value = focus; sky.position.copy(camera.position); if (hang) { lampAt.x = look.lamp[0] + 1.25 * wind * hang * blow(t, look.lamp[0], 2); uniforms.uLamp.value.x = lampAt.x; glow.position.copy(lampAt); glow.quaternion.copy(camera.quaternion); } } };
  }
}

function makeSky({ sky, stars = 0, clouds = 0, haze }, { uTime, uWind, uFocus }) { // vòm trời đi theo máy quay nên luôn ở xa vô cùng
  const group = new THREE.Group(), random = makeRandom(5), [top, low] = sky.map((c) => new THREE.Color(c));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: top }, b: { value: low }, uCloud: { value: new THREE.Color(haze).lerp(new THREE.Color('#9fb0e6'), 0.28) }, uClouds: { value: clouds }, uTime, uWind, uFocus }, vertexShader: 'varying vec3 d; void main(){ d = position / 60.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `uniform vec3 a, b, uCloud; uniform float uClouds, uTime, uWind, uFocus; varying vec3 d; ${COC}
    float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); } float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    void main(){ vec3 c = mix(b, a, smoothstep(-.02, .32, d.y)); if (uClouds > 0.) { vec2 p = vec2(d.x * 5. - uTime * .05 * uWind, d.y * 19.); float n = noise(p) * .6 + noise(p * 2.3 + 5.) * .28 + noise(p * 5.1) * .12; c = mix(c, uCloud, uClouds * (smoothstep(.5, .53, n) * .55 + smoothstep(.62, .65, n) * .45)); }
      gl_FragColor = vec4(c, 1. - coc(60., uFocus));
      #include <colorspace_fragment>
    }` }));
  dome.renderOrder = -10; group.add(dome);
  for (let i = 0; i < stars; i++) { const a = -PI / 2 + (random() - 0.5) * 2.6, h = 0.06 + random() * 0.5, m = new THREE.Mesh(new THREE.CircleGeometry(0.035 + random() * 0.05, 8), new THREE.MeshBasicMaterial({ color: '#dfe6ff', depthWrite: false })); m.position.set(cos(a) * 55 * cos(h), sin(h) * 55, sin(a) * 55 * cos(h)); m.lookAt(0, 0, 0); m.renderOrder = -9; group.add(m); }
  return group;
}

function palmLeaf(b, x, y, z, w, side, dir, color, phase, h) { b.flat([[x, y], [x + 0.13 * dir + side * 0.02, y - w * 0.5 * side - 0.03], [x + 0.2 * dir, y - w * side * 0.95 - 0.08], [x + 0.05 * dir, y - w * 0.42 * side - 0.05]], z, color, { lit: 0, sway: () => [0.12, phase + x] }); } // một lá kép của tàu cau

const SETS = {
  'writer-room'() { // phòng khách nhà văn, chiều muộn: tường sau z = -2.4, tường trái x = -4.4, tường phải x = 3.9
    const b = new SetBuilder(77, '#3b2018'), back = -2.4, left = -4.4, right = 3.9, front = 8, top = 3.3, wall = '#e6c084', trim = '#6d412b', panel = '#8f5a3c', window = { x0: -0.6, x1: 1.15, y0: 1.08, y1: 2.6 };
    // sàn ván chạy về phía máy
    for (let x = left, i = 0; x < right - 0.01; x += 0.2305, i++) { b.floor([[x, back], [x + 0.2305, back], [x + 0.2305, front], [x, front]], -0.008, b.pick(['#ab6b45', '#a56541', '#b17049', '#9f603d'])); b.line(V(x, -0.007, back), V(x, -0.007, front), 0.0045, '#7f4a30'); for (let z = back + b.range(0.4, 1.8); z < front; z += b.range(1.5, 2.4)) b.line(V(x, -0.007, z), V(x + 0.2305, -0.007, z), 0.0045, '#7f4a30'); }
    // tường: bốn mảnh quanh cửa sổ, sọc giấy dán, ốp gỗ có ô
    const { x0, x1, y0, y1 } = window, slab = (a, c, lo, hi) => b.box(c - a, hi - lo, 0.16, (a + c) / 2, (lo + hi) / 2, back - 0.08, wall, { ink: 0 });
    slab(left, x0, 0, top); slab(x1, right, 0, top); slab(x0, x1, 0, y0); slab(x0, x1, y1, top); b.box(0.16, top, front - back, left - 0.08, top / 2, (front + back) / 2, wall, { ink: 0 }); b.box(0.16, top, front - back, right + 0.08, top / 2, (front + back) / 2, wall, { ink: 0 }); b.box(right - left, 0.1, front - back, (left + right) / 2, top + 0.05, (front + back) / 2, '#d9b27a');
    for (let x = left + 0.14; x < right; x += 0.28) for (const [lo, hi] of x + 0.06 > x0 && x - 0.06 < x1 ? [[0.8, y0], [y1, top]] : [[0.8, top]]) b.box(0.07, hi - lo, 0.004, x, (lo + hi) / 2, back, '#dcb272', { ink: 0 });
    for (const x of [left, right]) for (let z = back + 0.2; z < 3; z += 0.28) b.box(0.004, top - 0.8, 0.07, x, 0.8 + (top - 0.8) / 2, z, '#dcb272', { ink: 0 });
    const wide = right - left, deep = front - back, cx = (left + right) / 2, cz = (front + back) / 2;
    b.box(wide, 0.78, 0.05, cx, 0.39, back + 0.025, panel).box(wide, 0.06, 0.09, cx, 0.8, back + 0.045, trim).box(wide, 0.12, 0.08, cx, 0.06, back + 0.04, trim).box(wide, 0.12, 0.1, cx, top - 0.06, back + 0.05, trim);
    for (let x = left + 0.3; x < right - 0.2; x += 0.42) b.box(0.32, 0.5, 0.02, x, 0.44, back + 0.055, '#a2694a', { ink: 0.005 });
    for (const [x, s] of [[left, 1], [right, -1]]) { b.box(0.05, 0.78, deep, x + s * 0.025, 0.39, cz, panel).box(0.09, 0.06, deep, x + s * 0.045, 0.8, cz, trim).box(0.08, 0.12, deep, x + s * 0.04, 0.06, cz, trim).box(0.1, 0.12, deep, x + s * 0.05, top - 0.06, cz, trim); for (let z = back + 0.35; z < 4; z += 0.42) b.box(0.02, 0.5, 0.32, x + s * 0.055, 0.44, z, '#a2694a', { ink: 0.005 }); }
    // cửa sổ: khung nhô, song, ngoài kia là mái phố và núi ở đúng độ xa
    const wx = (x0 + x1) / 2, wy = (y0 + y1) / 2, ww = x1 - x0, wh = y1 - y0, frame = '#5f3826';
    for (const x of [x0, x1]) b.box(0.1, wh + 0.1, 0.24, x, wy, back - 0.04, frame); for (const y of [y0, y1]) b.box(ww + 0.1, 0.1, 0.24, wx, y, back - 0.04, frame); b.box(ww + 0.34, 0.06, 0.3, wx, y0 - 0.06, back + 0.06, frame).box(0.06, wh, 0.05, wx, wy, back - 0.08, frame).box(ww, 0.06, 0.05, wx, wy - 0.05, back - 0.08, frame);
    b.flat([[-30, -8], [-22, 3.4], [-17, 1.2], [-11, 4.6], [-5, 1.8], [1, 5.2], [7, 2], [12, 4.2], [18, 1.4], [26, 3.8], [32, -8]], -34, '#a85a5c', { lit: 0 }); b.flat([[-20, -6], [-14, 2.2], [-7, 0.6], [-1, 2.6], [5, 0.4], [11, 2.4], [20, -6]], -22, '#8f4a55', { lit: 0 });
    for (const [x, w, y] of [[-4.2, 3.4, 0.9], [-0.4, 2.8, 0.4], [2.9, 3.2, 1.05]]) { b.box(w, 3, 2, x, y - 1.5, -10, '#b77a5c', { ink: 0.012 }); b.add(new THREE.ConeGeometry(w * 0.78, 0.9, 4, 1), '#7a3f42', { at: [x, y + 0.45, -10], rotate: [0, 45, 0], ink: 0.014 }); }
    // rèm: dải vải gấp nếp
    b.tube(0.022, 0.022, ww + 0.9, wx, y1 + 0.18, back + 0.29, '#4c2b1d', { rotate: [0, 0, 90] }); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const x = wx + s * (ww / 2 + 0.3 - i * 0.1); b.tube(0.062, 0.05 + 0.02 * (i % 2), y1 + 0.16 - (y0 - 0.22), x, (y1 + 0.16 + y0 - 0.22) / 2, back + 0.27 + 0.02 * (i % 2), i % 2 ? '#b84c45' : '#c9594f', { sides: 10, sway: (p) => [0.05 * max(0, (2.6 - p.y) / 1.6), i * 0.5 + s] }); }
    // giá sách: hốc sâu thật, sách dựng từng quyển
    const sx = -2.75, sw = 1.62, sh = 2.36, sd = 0.4, sz = back + 0.05 + sd / 2, rows = 5, rh = (sh - 0.1) / rows;
    b.box(sw, sh, 0.03, sx, sh / 2, back + 0.065, '#43261b'); for (const s of [-1, 1]) b.box(0.06, sh, sd, sx + s * (sw / 2 - 0.03), sh / 2, sz, trim); b.box(sw + 0.1, 0.07, sd + 0.06, sx, sh + 0.03, sz, trim); for (let r = 0; r < rows; r++) b.box(sw - 0.12, 0.045, sd - 0.02, sx, 0.08 + r * rh, sz, '#7b4a31');
    for (let r = 0; r < rows; r++) for (let x = sx - sw / 2 + 0.09; x < sx + sw / 2 - 0.12; ) { const w = b.range(0.04, 0.085), h = b.range(0.24, rh - 0.09), d = b.range(0.2, 0.27), tilt = b.random() < 0.07 ? 9 : 0; if (b.random() < 0.09) { x += 0.12; continue; } b.box(w, h, d, x + w / 2 + (tilt ? 0.02 : 0), 0.105 + r * rh + h / 2, back + 0.1 + d / 2, b.pick(['#c4574e', '#4f8d8b', '#e0b04f', '#7a6aa0', '#e8dcc0', '#5b7f4d']), { rotate: [0, 0, tilt], ink: 0.0045 }); if (w > 0.055) b.box(w * 0.7, 0.02, 0.004, x + w / 2, 0.105 + r * rh + h * 0.78, back + 0.1 + d + 0.002, '#f1dfae', { ink: 0 }); x += w + (tilt ? 0.06 : 0.004); }
    // lịch treo tường
    b.box(0.46, 0.64, 0.02, -1.35, 1.78, back + 0.012, '#fff8e6').box(0.46, 0.16, 0.026, -1.35, 2.02, back + 0.014, '#c4574e', { ink: 0.005 }); for (const [y, w] of [[1.8, 0.24], [1.7, 0.3], [1.6, 0.2]]) b.box(w, 0.025, 0.004, -1.35, y, back + 0.025, '#b9a88a', { ink: 0 });
    // bàn viết, ghế, đèn dầu, giấy, lọ mực
    const dx = 2.75, dz = back + 0.55, dy = 0.86; b.box(1.7, 0.06, 0.78, dx, dy, dz, frame).box(1.56, 0.2, 0.68, dx, dy - 0.13, dz, '#7b4a31'); for (const x of [-0.72, 0.72]) for (const z of [-0.28, 0.28]) b.box(0.075, dy - 0.2, 0.075, dx + x, (dy - 0.2) / 2, dz + z, frame); for (const x of [-0.38, 0.38]) { b.box(0.62, 0.13, 0.02, dx + x, dy - 0.13, dz + 0.345, '#8b563a', { ink: 0.005 }); b.ball(0.022, dx + x, dy - 0.13, dz + 0.37, '#e0b04f'); }
    b.box(0.46, 0.05, 0.44, 2.35, 0.48, dz + 0.62, '#7b4a31', { rotate: [0, 18, 0] }); for (const [x, z] of [[-0.17, -0.16], [0.17, -0.16], [-0.17, 0.16], [0.17, 0.16]]) b.box(0.045, 0.46, 0.045, 2.35 + x, 0.23, dz + 0.62 + z, frame);
    const ly = dy + 0.03, lamp = [3.15, ly + 0.27, dz, 1.5]; b.tube(0.1, 0.12, 0.03, lamp[0], ly + 0.015, dz, '#3f7674').ball([0.1, 0.075, 0.1], lamp[0], ly + 0.09, dz, '#4f8d8b').tube(0.045, 0.06, 0.04, lamp[0], ly + 0.17, dz, '#e0b04f'); b.add(new THREE.LatheGeometry([[0.045, 0], [0.085, 0.08], [0.07, 0.16], [0.04, 0.26], [0.042, 0.34]].map((p) => new THREE.Vector2(...p)), 18), '#fff3cc', { at: [lamp[0], ly + 0.19, dz], lit: 0, ink: 0, outline: 0.006 });
    b.box(0.34, 0.025, 0.24, 2.5, ly + 0.013, dz + 0.08, '#fffdf4', { rotate: [0, 12, 0], ink: 0.004 }).box(0.34, 0.012, 0.24, 2.53, ly + 0.033, dz + 0.06, '#fff8e6', { rotate: [0, -8, 0], ink: 0.004 }).box(0.08, 0.09, 0.08, 2.86, ly + 0.045, dz - 0.06, '#2c3450'); b.line(V(2.87, ly + 0.08, dz - 0.06), V(2.97, ly + 0.34, dz - 0.1), 0.012, '#f4ead0');
    // nắng chiều hắt qua cửa sổ xuống sàn, bóng dưới chân đồ đạc
    for (const [a, c] of [[x0 + 0.06, wx - 0.05], [wx + 0.05, x1 - 0.06]]) b.floor([[a - 0.25, -1.75], [c - 0.25, -1.75], [c - 0.75, -0.55], [a - 0.75, -0.55]], -0.0035, '#d08a58', { lit: 0 }); b.floor([[sx - sw / 2, back], [sx + sw / 2 + 0.22, back], [sx + sw / 2 + 0.22, back + 0.62], [sx - sw / 2, back + 0.55]], -0.003, '#7d4a34', { lit: 0 }).floor([[dx - 0.8, back], [dx + 0.95, back], [dx + 0.95, dz + 0.5], [dx - 0.75, dz + 0.5]], -0.003, '#7d4a34', { lit: 0 });
    // thảm dệt giữa phòng, xà trần, quạt giấy và tranh cuộn, kệ thấp có ấm chén, chậu cau cảnh, giá treo mũ, chồng sách: mỗi thứ một độ sâu
    const rug = (h, d, y, c) => b.floor([[-h, -d - 0.25], [h, -d - 0.25], [h, d - 0.25], [-h, d - 0.25]], y, c, { lit: 0 }); rug(1.95, 1.0, -0.0015, '#7a3038'); rug(1.86, 0.91, -0.0012, '#d9a45c'); rug(1.81, 0.86, -0.0009, '#96404a'); rug(1.5, 0.6, -0.0006, '#803540');
    const gem = (x, w, d, y, c) => b.floor([[x - w, -0.25], [x, -0.25 - d], [x + w, -0.25], [x, -0.25 + d]], y, c, { lit: 0 }); gem(0, 1.2, 0.52, -0.0004, '#b8743f'); gem(0, 1.1, 0.475, -0.0003, '#96404a'); gem(0, 0.62, 0.27, -0.0002, '#4f7f7c'); gem(0, 0.5, 0.215, -0.0001, '#803540');
    for (let z = back + 0.7; z < front - 1; z += 1.15) b.box(right - left, 0.2, 0.17, cx, top - 0.1, z, trim); b.box(0.2, 0.16, front - back, cx, top - 0.2, cz, frame);
    const scroll = (x, y, z, ry, w, h) => { const o = { rotate: [0, ry, 0] }, side = ry ? 1 : 0, at = (d) => (side ? [x + d, z] : [x, z + d]); const put = (sw, sh, dy, d, c, extra = {}) => { const [px, pz] = at(d); b.box(sw, sh, 0.012, px, y + dy, pz, c, { ...o, ...extra }); }; put(w, h, 0, 0.01, '#c7a06a'); put(w * 0.78, h * 0.74, 0, 0.02, '#f5ead0', { ink: 0.003 }); for (const [dy, k] of [[-0.12, 0.5], [0.02, 0.34], [0.14, 0.2]]) put(w * k, 0.03, dy * h, 0.028, '#7d8f88', { ink: 0 }); for (const q of [-1, 1]) put(w + 0.1, 0.05, (q * h) / 2, 0.022, '#4c2b1d'); };
    scroll(1.72, 1.98, back, 0, 0.42, 1.05); scroll(left, 1.95, -0.9, 90, 0.5, 1.15); scroll(left, 1.95, 0.7, 90, 0.5, 1.15);
    b.box(0.44, 0.05, 1.3, left + 0.27, 0.72, -1.35, frame).box(0.38, 0.06, 1.2, left + 0.27, 0.28, -1.35, '#7b4a31'); for (const z of [-1.95, -0.75]) for (const x of [0.09, 0.45]) b.box(0.05, 0.7, 0.05, left + x, 0.35, z, frame);
    const tx = left + 0.27; b.ball([0.11, 0.09, 0.11], tx, 0.84, -1.2, '#e9e2cf').tube(0.035, 0.045, 0.03, tx, 0.935, -1.2, '#4f7f9a').tube(0.012, 0.018, 0.14, tx + 0.1, 0.87, -1.12, '#e9e2cf', { rotate: [35, 0, -35] }); for (const z of [-0.95, -0.85]) b.tube(0.032, 0.022, 0.045, tx + 0.06, 0.77, z, '#f5efe0'); b.add(new THREE.LatheGeometry([[0.001, 0], [0.07, 0], [0.12, 0.12], [0.1, 0.24], [0.045, 0.32], [0.06, 0.4]].map((p) => new THREE.Vector2(...p)), 20), '#4f7f9a', { at: [tx, 0.745, -1.7], ink: 0, outline: 0.006 }); for (let i = 0; i < 9; i++) { const a = b.range(0, 6.28), h = b.range(0.16, 0.34); b.line(V(tx, 1.13, -1.7), V(tx + cos(a) * 0.14, 1.13 + h, -1.7 + sin(a) * 0.14), 0.005, '#5b4a35'); b.ball(0.03, tx + cos(a) * 0.14, 1.13 + h, -1.7 + sin(a) * 0.14, b.pick(['#e88a8a', '#f2b3a8', '#d96a72']), { outline: 0.004 }); }
    const px = 1.62, pz = back + 0.42; b.tube(0.2, 0.15, 0.32, px, 0.16, pz, '#3f7674', { sides: 18 }).tube(0.215, 0.215, 0.05, px, 0.32, pz, '#4f8d8b', { sides: 18 }); for (let k = 0; k < 11; k++) { const a = (k / 11) * 6.28, dir = cos(a), L = b.range(0.4, 0.62), rise = b.range(0.65, 1.0); for (let j = 1; j < 9; j++) { const u = j / 9, w = 0.1 * sin(PI * (0.1 + u * 0.85)); for (const q of [-1, 1]) b.flat([[px + dir * L * u, 0.34 + rise * u * (1.5 - 0.75 * u)], [px + dir * L * (u + 0.1), 0.34 + rise * u * (1.5 - 0.75 * u) + q * w], [px + dir * L * (u + 0.2), 0.34 + rise * u * (1.5 - 0.75 * u) + q * w * 0.5]], pz + 0.05 + sin(a) * u * 0.28, ['#3f7a55', '#4f8f60', '#346a4c'][k % 3], { lit: 0, sway: (p) => [0.05 * max(0, p.y - 0.4), k] }); } }
    b.tube(0.025, 0.03, 1.75, 3.55, 0.88, -0.75, frame).tube(0.2, 0.22, 0.04, 3.55, 0.02, -0.75, frame); for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.4; b.line(V(3.55, 1.6, -0.75), V(3.55 + cos(a) * 0.15, 1.72, -0.75 + sin(a) * 0.15), 0.013, frame); } b.ball([0.17, 0.03, 0.17], 3.5, 1.79, -0.72, '#efe2bd').ball([0.1, 0.09, 0.1], 3.5, 1.83, -0.72, '#efe2bd'); b.tube(0.05, 0.012, 0.8, 3.76, 0.42, -0.35, '#37303c', { rotate: [8, 0, -7] });
    [[0.42, '#c4574e', 5], [0.38, '#4f8d8b', -8], [0.4, '#e0b04f', 3], [0.33, '#7a6aa0', -14], [0.36, '#e8dcc0', 10]].forEach(([w, c, r], i) => b.box(w, 0.065, w * 0.7, -1.72, 0.033 + i * 0.066, back + 0.42, c, { rotate: [0, r, 0], ink: 0.004 }));
    b.shade(sw, sh, sd, sx, sh / 2, sz); b.shade(1.7, 0.06, 0.78, dx, dy, dz);
    // tiền cảnh mờ: lá cây cảnh ở góc dưới, mép rèm ở góc trên
    b.nearLayer(() => { for (let i = 0; i < 15; i++) { const a = 0.5 + (i / 14) * 1.75, L = b.range(0.16, 0.3), bx = -0.66, by = -0.4, ex = bx + cos(a) * L, ey = by + sin(a) * L, w = 0.026; b.flat([[bx, by], [bx + cos(a) * L * 0.55 - sin(a) * w, by + sin(a) * L * 0.55 + cos(a) * w], [ex, ey], [bx + cos(a) * L * 0.55 + sin(a) * w, by + sin(a) * L * 0.55 - cos(a) * w]], -1.5 + i * 0.006, b.pick(['#2f5a43', '#27503c', '#38694c']), { lit: 0, sway: (p) => [0.05 * max(0, (p.y + 0.4) / 0.3), i * 0.4] }); } });
    return b.build({ sky: ['#ffd9a0', '#ff9f7a'], haze: '#f2ab84', hazeRange: [14, 60, 0.35], dark: '#5a2f45', darkness: 0.18, lamp, lampColor: '#fff0b8', lampHang: 0.0001, room: [left, right, top, back], sun: { x0: x0 + 0.06, x1: x1 - 0.06, y0: y0 + 0.05, y1: y1 - 0.05, z: back + 0.1, fall: [-0.85, -2.3, 2.5], color: '#ffd08a' } });
  },

  'village-gate-night'() { // cổng cổ nhà cụ Nghị: hai tầng mái, cây đa, chó đá, chum nước; cổng z = -2.6, lũy tre sau tường, đường lát chạy về phía máy
    const b = new SetBuilder(81, '#2a2347'), gz = -2.75, brick = ['#6f5a6c', '#77606f', '#685468', '#7c6472'], mortar = '#4b3c55', plaster = '#a08a80', roof = '#5b3345', wood = '#74402f';
    b.floor([[-45, -45], [45, -45], [45, 10], [-45, 10]], -0.02, '#3a3a5c'); b.flat([[-45, -3], [-45, 3.4], [-30, 4.6], [-16, 3.2], [-4, 5], [9, 3.4], [22, 4.8], [45, 3], [45, -3]], -40, '#263560', { lit: 0 });
    for (let i = 0; i < 26; i++) { const x = (i % 2 ? 1 : -1) * b.range(2.2, 9), z = b.range(-2.2, 5), w = b.range(0.4, 1.3); b.floor(Array.from({ length: 12 }, (_, k) => [x + cos((k * PI) / 6) * w * b.range(0.85, 1.1), z + sin((k * PI) / 6) * w * 0.42 * b.range(0.85, 1.1)]), -0.016 + i * 0.0002, b.pick(['#343556', '#414164']), { lit: 0 }); }
    // đường lát gạch: hàng càng xa càng nhỏ là do máy quay, không phải vẽ
    for (let z = gz + 0.75, r = 0; z < 7; z += 0.44, r++) for (let i = -3; i <= 3; i++) { const w = 0.52, x = i * 0.54 + (r % 2) * 0.27 - 0.13; if (Math.abs(x) > 1.62) continue; b.box(w, 0.03, 0.415, x + b.range(-0.012, 0.012), -0.022, z, b.pick(['#5c5676', '#56506e', '#625b7c', '#504a69']), { rotate: [0, b.range(-1.2, 1.2), 0], ink: 0.0045, inkColor: '#2f2c4a', age: 0.8 }); if (b.random() < 0.22 && (Math.abs(x + 0.27) > 1.65 || Math.abs(z) > 1.25)) b.sprout(x + 0.27, -0.01, z + b.range(-0.15, 0.15), b.range(0.05, 0.1), '#3f6b5e'); }
    // tường gạch hai bên, từng viên nhô khỏi mạch vữa, mũ tường lợp ngói
    for (const s of [-1, 1]) {
      const from = 1.62, to = 17, h = 1.62, x = s * (from + to) / 2, w = to - from; b.box(w, h, 0.34, x, h / 2, gz, mortar);
      for (let y = 0.02, r = 0; y < h - 0.1; y += 0.125, r++) for (let u = from + 0.17 - (r % 2) * 0.16; u < to - 0.1; u += 0.33) b.box(0.305, 0.1, 0.03, s * (u + 0.01), y + 0.055, gz + 0.175, b.pick(brick), { ink: 0.0035, inkColor: '#3a2d47', age: 0.9 });
      b.box(w, 0.09, 0.56, x, h + 0.045, gz, roof); b.box(w, 0.16, 0.2, x, h + 0.15, gz, roof, { ink: 0 }); for (let u = from + 0.1; u < to; u += 0.19) b.tube(0.05, 0.05, 0.3, s * u, h + 0.13, gz + 0.16, '#6b3a48', { rotate: [68, 0, 0], sides: 8 }); b.tube(0.075, 0.075, w, x, h + 0.21, gz, '#532b39', { rotate: [0, 0, 90] });
    }
    // nhà cổng: khối dày có vòm khoét thật
    const gw = 1.62, gh = 2.95, depth = 1.1, shape = new THREE.Shape([[-gw, 0], [gw, 0], [gw, gh], [-gw, gh]].map((p) => new THREE.Vector2(...p))), hole = new THREE.Path(); hole.moveTo(-0.86, 0); hole.lineTo(-0.86, 1.55); hole.absarc(0, 1.55, 0.86, PI, 0, true); hole.lineTo(0.86, 0); hole.closePath(); shape.holes.push(hole);
    b.add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 20 }), plaster, { at: [0, 0, gz - depth / 2], age: 1 }); const rim = [], N = 22; for (let i = 0; i <= N; i++) rim.push([-0.93 * cos((PI * i) / N), 1.55 + 0.93 * sin((PI * i) / N)]); const fz = gz + depth / 2;
    for (let i = 0; i < N; i++) { const a = rim[i], c = rim[i + 1], m = Math.atan2(c[1] - a[1], c[0] - a[0]); b.box(hypot(c[0] - a[0], c[1] - a[1]) * 0.9, 0.15, 0.06, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, fz + 0.02, i % 2 ? '#7a5a5e' : '#86656a', { rotate: [0, 0, (m * 180) / PI], ink: 0.004, age: 0.8 }); }
    for (const s of [-1, 1]) { b.box(0.3, 2.62, 0.14, s * 1.46, 1.31, fz + 0.05, '#927b75', { age: 1 }).box(0.4, 0.2, 0.24, s * 1.46, 0.1, fz + 0.08, '#6f6076', { age: 1 }).box(0.36, 0.1, 0.2, s * 1.46, 0.25, fz + 0.07, '#7c6b7e', { age: 1 }).box(0.4, 0.14, 0.22, s * 1.46, 2.6, fz + 0.07, '#6f6076', { age: 1 }).box(0.46, 0.06, 0.26, s * 1.46, 2.7, fz + 0.08, '#7c6b7e');
      b.box(0.2, 1.62, 0.02, s * 1.46, 1.42, fz + 0.13, '#7a2f38', { ink: 0.006 }).box(0.15, 1.52, 0.012, s * 1.46, 1.42, fz + 0.142, '#63242f', { ink: 0.004, inkColor: '#c79a45' }); for (let k = 0; k < 5; k++) { const y = 2.0 - k * 0.29, c = '#c79a45', z = fz + 0.152; b.box(0.085, 0.012, 0.004, s * 1.46, y + 0.06, z, c, { ink: 0 }).box(0.085, 0.012, 0.004, s * 1.46, y - 0.06, z, c, { ink: 0 }).box(0.012, 0.13, 0.004, s * 1.46 - 0.042, y, z, c, { ink: 0 }).box(0.012, 0.13, 0.004, s * 1.46 + 0.042, y, z, c, { ink: 0 }).box(0.034, 0.034, 0.004, s * 1.46, y, z, c, { rotate: [0, 0, 45], ink: 0 }); } } // hai dải liễn sơn son, hoa văn ô vuông thếp vàng
    b.box(2.1, 0.1, 0.5, 0, 0.03, fz + 0.12, '#6f6a86').box(3.3, 0.12, depth + 0.1, 0, gh, gz, '#432230');
    // hai cánh cửa gỗ lùi trong vòm
    const leaf = (s) => { const d = new THREE.Shape(); d.moveTo(0, 0.06); d.lineTo(s * 0.86, 0.06); d.lineTo(s * 0.86, 1.55); d.absarc(0, 1.55, 0.86, s > 0 ? 0 : PI, PI / 2, s < 0); d.closePath(); return d; };
    for (const s of [-1, 1]) { b.add(new THREE.ExtrudeGeometry(leaf(s), { depth: 0.07, bevelEnabled: false, curveSegments: 16 }), wood, { at: [0, 0, gz + 0.12] }); for (let i = 1; i < 5; i++) { const x = s * i * 0.172; b.line(V(x, 0.08, gz + 0.192), V(x, 1.55 + Math.sqrt(0.86 ** 2 - x * x) - 0.02, gz + 0.192), 0.005, '#3f2028'); } for (const y of [0.42, 1.45]) b.box(0.8, 0.11, 0.03, s * 0.43, y, gz + 0.205, '#5a3028'); for (const y of [0.42, 1.45]) for (let i = 0; i < 5; i++) b.ball(0.018, s * (0.1 + i * 0.165), y, gz + 0.222, '#c79a45', { outline: 0.004 }); b.add(new THREE.TorusGeometry(0.075, 0.014, 8, 20), '#e0b04f', { at: [s * 0.13, 1.0, gz + 0.215], ink: 0, outline: 0.006 }); }
    b.box(1.5, 0.3, 0.05, 0, 2.7, fz + 0.03, '#432230').box(1.36, 0.22, 0.03, 0, 2.7, fz + 0.06, '#c79a45', { ink: 0.005 }); b.sign('CU. NGHI.', 0, 2.665, 0.115, fz + 0.08, '#5a1f2a');
    b.shade(4.1, 0.08, 1.96, 0, gh + 0.06, gz); for (const s of [-1, 1]) b.shade(15.4, 0.05, 0.6, s * 9.3, 1.74, gz);
    // hai tầng mái ngói, giữa là lầu nhỏ có cửa tròn
    const tiles = { base: roof, tiles: ['#6b3a48', '#734050', '#643544', '#7a4a52'], trim: '#532b39' }; b.roof(gz, 2.05, 0.98, gh + 0.04, gh + 0.62, tiles, plaster);
    const uy = gh + 0.5, uh = 0.95; b.box(2.1, uh, 0.8, 0, uy + uh / 2, gz, '#98837b', { age: 1 }); for (const x of [-1, -0.36, 0.36, 1]) b.box(0.12, uh, 0.06, x, uy + uh / 2, gz + 0.42, '#7d6a72', { age: 1 }); b.roof(gz, 1.5, 0.82, uy + uh, uy + uh + 0.56, tiles, plaster);
    for (const [x, r] of [[-0.68, 0.17], [0, 0.23], [0.68, 0.17]]) { const y = uy + 0.58, z = gz + 0.405; b.add(new THREE.CylinderGeometry(r, r, 0.03, 24), '#2a1d33', { at: [x, y, z], rotate: [90, 0, 0], ink: 0 }); b.add(new THREE.TorusGeometry(r, 0.03, 8, 28), '#6f5058', { at: [x, y, z + 0.02], ink: 0, outline: 0.005 }); for (const k of [-0.4, 0, 0.4]) { b.box(0.022, 2 * r * Math.sqrt(1 - k * k), 0.02, x + k * r, y, z + 0.025, '#6f5058', { ink: 0 }).box(2 * r * Math.sqrt(1 - k * k), 0.022, 0.02, x, y + k * r, z + 0.025, '#6f5058', { ink: 0 }); } }
    const sun = uy + uh + 0.9; b.ball(0.13, 0, sun, gz, '#c79a45', { outline: 0.008 }); for (let k = 0; k < 7; k++) { const a = (k * PI) / 6; b.add(new THREE.ConeGeometry(0.035, 0.13, 5), '#b98a3c', { at: [cos(a) * 0.2, sun + sin(a) * 0.2, gz], rotate: [0, 0, (a * 180) / PI - 90], ink: 0, outline: 0.005 }); }
    for (const s of [-1, 1]) { const long = new THREE.CatmullRomCurve3([V(s * 1.0, sun - 0.14, gz), V(s * 0.85, sun + 0.05, gz), V(s * 0.66, sun - 0.1, gz), V(s * 0.48, sun + 0.06, gz), V(s * 0.33, sun + 0.02, gz)]); b.add(new THREE.TubeGeometry(long, 24, 0.036, 7), '#7a4a52', { ink: 0, outline: 0.007 }); b.ball([0.07, 0.05, 0.045], s * 0.31, sun + 0.03, gz, '#7a4a52'); } // đôi rồng chầu mặt trời
    // vữa bong lộ gạch, vết nứt
    for (const [x, y, w, h] of [[-1.12, 2.25, 0.2, 0.26], [1.13, 0.62, 0.17, 0.3], [-1.15, 0.5, 0.16, 0.2]]) { b.flat(b.blob(x, y, w, h), fz + 0.004, '#5d4452', { lit: 0 }); for (let r = -2; r <= 2; r++) for (let k = -1; k <= 1; k++) { const bx0 = x + k * 0.13 + (r % 2) * 0.06, by = y + r * 0.085; if (((bx0 - x) / w) ** 2 + ((by - y) / h) ** 2 < 0.55) b.box(0.115, 0.062, 0.012, bx0, by, fz + 0.008, b.pick(['#8a5a58', '#7d5052', '#93645e']), { ink: 0.003 }); } }
    for (const start of [[-0.98, 2.42], [1.05, 1.95], [1.22, 1.15]]) { let [x, y] = start; for (let k = 0; k < 6; k++) { const nx = x + b.range(-0.055, 0.055), ny = y - b.range(0.05, 0.11); b.line(V(x, y, fz + 0.004), V(nx, ny, fz + 0.004), 0.0035 - k * 0.0004, '#4b3646'); x = nx; y = ny; } }
    // chó đá ngồi canh hai bên, bậc tam cấp mòn
    for (const s of [-1, 1]) { const x = s * 1.78, z = fz + 0.52, c = '#77748c', o = { age: 1 }; b.box(0.46, 0.2, 0.56, x, 0.1, z, '#5f5b74', o).box(0.4, 0.06, 0.5, x, 0.23, z, '#6b677f', o); b.ball([0.15, 0.2, 0.19], x, 0.42, z - 0.07, c, o).ball([0.115, 0.2, 0.12], x, 0.55, z + 0.05, c, o).ball([0.12, 0.115, 0.13], x, 0.79, z + 0.09, c, o).ball([0.065, 0.05, 0.08], x, 0.755, z + 0.2, c, o); for (const k of [-1, 1]) { b.tube(0.042, 0.05, 0.3, x + k * 0.075, 0.4, z + 0.15, c, o).ball([0.055, 0.035, 0.075], x + k * 0.075, 0.275, z + 0.19, c, o); b.add(new THREE.ConeGeometry(0.045, 0.11, 6), c, { at: [x + k * 0.075, 0.9, z + 0.06], rotate: [0, 0, -k * 14], ink: 0, outline: 0.005 }); b.ball(0.014, x + k * 0.045, 0.81, z + 0.205, '#2a2440', { outline: 0, lit: 0 }); } b.add(new THREE.TorusGeometry(0.1, 0.02, 6, 18), '#a5483f', { at: [x, 0.68, z + 0.07], rotate: [80, 0, 0], ink: 0, outline: 0.004 }); }
    b.box(2.5, 0.07, 0.32, 0, 0.0, fz + 0.5, '#66617c', { age: 1 });
    // chum nước, gáo dừa, cối đá
    const jar = (x, z, k, c) => { b.add(new THREE.LatheGeometry([[0.001, 0], [0.2, 0], [0.31, 0.18], [0.34, 0.38], [0.27, 0.6], [0.2, 0.68], [0.23, 0.74], [0.21, 0.745], [0.18, 0.69]].map(([r, y]) => new THREE.Vector2(r * k, y * k)), 22), c, { at: [x, 0, z], ink: 0, outline: 0.008, age: 0.7 }); b.add(new THREE.TorusGeometry(0.325 * k, 0.012, 6, 26), '#5a3a3c', { at: [x, 0.47 * k, z], rotate: [90, 0, 0], ink: 0 }); };
    jar(2.55, gz + 0.72, 1, '#7d4f46'); jar(3.2, gz + 0.62, 0.78, '#6b4648'); b.tube(0.22, 0.22, 0.035, 2.55, 0.76, gz + 0.72, '#8a6a4c', { sides: 20 }); b.ball([0.08, 0.055, 0.08], 2.6, 0.81, gz + 0.74, '#4a2f2a').tube(0.011, 0.011, 0.34, 2.74, 0.86, gz + 0.76, '#9a7a52', { rotate: [0, 0, -68] }); b.tube(0.27, 0.3, 0.26, -2.75, 0.13, gz + 0.85, '#6b677f', { sides: 18, age: 1 }).tube(0.17, 0.17, 0.02, -2.75, 0.265, gz + 0.85, '#3d3954', { sides: 18, outline: 0 });
    // cây đa bên trái vươn tán che cổng, hàng cau sau tường
    b.banyan(-4.1, gz + 1.15, 4.3, ['#5a4a5e', '#463a50'], ['#1f4a50', '#2f6a62', '#4a8a70'], 1);
    for (const [x, z, h] of [[3.3, gz - 1.6, 5.2], [4.6, gz - 2.4, 6], [-6.8, gz - 1.8, 5.6], [8, gz - 1.6, 5.4]]) { for (let y = 0; y < h; y += 0.32) b.tube(0.075, 0.08, 0.32, x + 0.012 * y * y * 0.4, y + 0.16, z, y / 0.32 % 2 < 1 ? '#5f6a74' : '#525d6a', { sides: 9, outline: 0.007, sway: (p) => [0.1 * (max(0, p.y) / h) ** 2, x] }); const tx = x + 0.0048 * h * h; for (let k = 0; k < 9; k++) { const a = (k / 9) * 2 * PI, L = 1.35, n = 9, dir = cos(a), rise = 0.55 + 0.25 * sin(a); for (let j = 1; j < n; j++) { const u = j / n, px = tx + dir * L * u, py = h + 0.1 + rise * u - 1.35 * u * u, w = 0.3 * sin(PI * (0.15 + u * 0.8)); for (const q of [-1, 1]) palmLeaf(b, px, py, z + sin(a) * u * 0.8, w, q, dir, ['#275f60', '#2f7068', '#1f4e56'][k % 3], x, h); } } }
    // lồng đèn giấy treo hiên, lá rụng
    const lx = -1.12, ly = 2.2, lz = fz + 0.42, swing = (p) => [0.3 * max(0, 2.55 - p.y), 2]; b.box(0.035, 0.035, 0.5, lx, 2.56, fz + 0.24, '#432230'); b.line(V(lx, 2.55, lz), V(lx, ly + 0.2, lz), 0.006, '#2a2440', swing); for (let k = -2; k <= 2; k++) b.tube(0.15 * Math.sqrt(1 - (k / 3.4) ** 2), 0.15 * Math.sqrt(1 - (k / 3.4) ** 2), 0.066, lx, ly + k * 0.068, lz, k % 2 ? '#ffc873' : '#ffdc92', { sides: 16, lit: 0, sway: swing }); b.tube(0.07, 0.07, 0.03, lx, ly + 0.185, lz, '#7a2f38', { sway: swing }).tube(0.07, 0.07, 0.03, lx, ly - 0.185, lz, '#7a2f38', { sway: swing }); for (const k of [-0.02, 0, 0.02]) b.line(V(lx + k, ly - 0.2, lz), V(lx + k * 1.6, ly - 0.42, lz), 0.005, '#c4574e', swing);
    for (let i = 0; i < 46; i++) { const x = b.range(-5.4, 3.4), z = b.range(-1.9, 2.6), a = b.range(0, 6.3), L = b.range(0.05, 0.1); b.floor([[x, z], [x + cos(a) * L * 0.5 - sin(a) * L * 0.25, z + sin(a) * L * 0.5 + cos(a) * L * 0.25], [x + cos(a) * L, z + sin(a) * L], [x + cos(a) * L * 0.5 + sin(a) * L * 0.25, z + sin(a) * L * 0.5 - cos(a) * L * 0.25]], 0.002, b.pick(['#7a5a4a', '#8a6a4a', '#5e6a52']), { lit: 0 }); }
    // chuông gọi cổng
    const bx = 1.2; b.box(0.03, 0.03, 0.26, bx, 2.36, fz + 0.12, '#2a2440'); b.add(new THREE.LatheGeometry([[0.02, 0.17], [0.05, 0.15], [0.06, 0.06], [0.09, 0]].map((p) => new THREE.Vector2(...p)), 16), '#e0b04f', { at: [bx, 2.14, fz + 0.23], ink: 0, outline: 0.007 }); const rope = (p) => [0.05 * max(0, (2.14 - p.y) / 1), 1]; b.line(V(bx, 2.14, fz + 0.23), V(bx, 1.3, fz + 0.23), 0.009, '#e8dcc0', rope); b.box(0.05, 0.1, 0.05, bx, 1.26, fz + 0.23, '#c4574e', { sway: rope });
    // dinh cơ sau tường: nhà hai tầng kiểu Tây lợp ngói, cửa chớp, cửa sổ sáng đèn
    const hz = gz - 6.2, hw = 5.6, wallColor = '#a58f78', stone = '#8a7a72', shutter = '#355a55', light = '#ffd27a', far = { base: '#4f2d3e', tiles: ['#603645', '#683d4b', '#5a3341'], trim: '#472636' };
    b.box(hw * 2, 6.1, 3, 0, 3.05, hz - 1.5, wallColor, { age: 1 }); for (const y of [3.15, 5.95]) b.box(hw * 2 + 0.24, 0.16, 0.24, 0, y, hz + 0.06, stone, { age: 0.7 }); for (let k = 0; k <= 7; k++) b.box(0.26, 6, 0.14, -hw + (k * hw * 2) / 7, 3, hz + 0.05, stone, { age: 0.8 });
    for (let k = 0; k < 7; k++) for (const [y, h] of [[0.7, 2], [3.7, 1.75]]) { const x = -hw + ((k + 0.5) * hw * 2) / 7, lit = y < 1 ? k !== 1 && k !== 5 : k === 0 || k === 2 || k === 4 || k === 5; b.arch(x, y - 0.07, 0.86, h + 0.14, hz + 0.02, stone, { lit: 0 }); b.arch(x, y, 0.7, h, hz + 0.03, lit ? light : '#2b2a48', { lit: 0 }); b.box(0.04, h, 0.02, x, y + h / 2, hz + 0.05, shutter, { ink: 0 }); for (const u of [0.32, 0.66]) b.box(0.7, 0.04, 0.02, x, y + h * u, hz + 0.05, shutter, { ink: 0 }); for (const q of [-1, 1]) { b.box(0.3, h - 0.36, 0.05, x + q * 0.56, y + (h - 0.36) / 2, hz + 0.07, shutter); for (let j = 1; j < 9; j++) b.box(0.24, 0.02, 0.01, x + q * 0.56, y + (j * (h - 0.36)) / 9, hz + 0.1, '#27453f', { ink: 0 }); } }
    b.box(hw * 2 - 1, 0.1, 0.9, 0, 3.27, hz + 0.45, stone); b.box(hw * 2 - 1, 0.09, 0.1, 0, 3.98, hz + 0.85, stone); for (let x = -hw + 0.6; x < hw - 0.5; x += 0.24) b.tube(0.05, 0.065, 0.62, x, 3.63, hz + 0.85, '#9a897c', { sides: 8 }); // bao lơn
    b.roof(hz - 1.5, hw + 0.5, 2.1, 6.05, 7.75, far, wallColor, { step: 0.24, curls: false }); b.box(0.5, 1.3, 0.5, 3.4, 7.7, hz - 1.9, '#7d5b58', { age: 1 }).box(0.6, 0.12, 0.6, 3.4, 8.4, hz - 1.9, stone);
    // nhà ngang hai bên, cây rơm
    for (const [x, w] of [[-9.6, 2.7], [9.8, 2.9]]) { b.box(w * 2 - 0.6, 2.5, 2, x, 1.25, hz + 0.9, '#8f7a70', { age: 1 }); b.roof(hz + 0.9, w, 1.4, 2.5, 3.65, far, '#8f7a70', { x, step: 0.24, curls: false }); b.box(0.8, 0.75, 0.04, x - 0.9, 1.95, hz + 1.92, light, { lit: 0 }).box(0.05, 0.75, 0.06, x - 0.9, 1.95, hz + 1.93, '#4a3038', { ink: 0 }); }
    b.add(new THREE.LatheGeometry([[0.001, 0], [1.05, 0], [1.2, 0.9], [1, 1.9], [0.5, 2.8], [0.1, 3.3], [0.05, 3.7], [0.001, 3.72]].map((p) => new THREE.Vector2(...p)), 20), '#8d7648', { at: [6.3, 0, gz - 2.4], ink: 0, outline: 0.012, age: 0.8 }); for (let k = 0; k < 70; k++) { const a = b.range(0, PI), y = b.range(0.7, 3), q = y < 1.9 ? 1.16 - 0.1 * y : 1.0 - (y - 1.9) * 0.6, x = 6.3 + cos(a) * q, z = gz - 2.4 + sin(a) * q; b.line(V(x, y, z + 0.02), V(x + b.range(-0.1, 0.1), y - b.range(0.15, 0.35), z + 0.06), 0.006, '#6f5a38'); }
    // tre chỉ còn vài bụi ở rìa; bụi cây xa, cỏ chân tường và ven đường
    for (let i = 0; i < 18; i++) b.bamboo((i % 2 ? 1 : -1) * b.range(9.2, 12.5), gz - b.range(1, 2.4), b.range(4.6, 6.4), b.range(0.045, 0.07), '#25565d', ['#225459', '#2d6664', '#1d4850']);
    for (let i = 0; i < 16; i++) b.ball([b.range(1.6, 2.8), b.range(1.2, 2.2), 1], (i - 7.5) * 3.4 + b.range(-0.8, 0.8), 0.4, -17 + b.range(-3, 2), b.pick(['#1b2a4c', '#1f3154', '#18254a']), { outline: 0 });
    for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) b.bamboo(s * b.range(17.4, 21), gz + b.range(-2.5, 3), b.range(4.5, 6.5), b.range(0.05, 0.075), '#25565d', ['#225459', '#2d6664', '#1d4850']); // ngõ xóm hai đầu tường: khóm tre, mái tranh, rặng cây vòng quanh để máy chụp chéo không thấy đất trống
      for (const [x, z, w] of [[21, -9, 2.6], [25, 1.5, 3]]) { b.box(w * 1.7, 1.9, 2.4, s * x, 0.95, z, '#6d5f68', { age: 1 }); b.roof(z, w, 1.9, 1.75, 3.4, { base: '#5a4a48', tiles: ['#66554c', '#5c4c48', '#705d50'], trim: '#4a3d42' }, '#6d5f68', { x: s * x, step: 0.3, curls: false }); b.box(0.7, 0.7, 0.04, s * x - s * 0.8, 1.05, z + 1.22, '#ffd27a', { lit: 0 }); }
      for (let i = 0; i < 16; i++) { const a = (i / 15) * 1.75 - 0.1, r = b.range(29, 33); b.ball([b.range(2.4, 3.6), b.range(1.8, 3.6), 1.6], s * cos(a) * r, 0.5, -sin(a) * r, b.pick(['#1b2a4c', '#1f3154', '#18254a']), { outline: 0 }); } }
    for (let i = 0; i < 130; i++) { const s = i % 2 ? 1 : -1; b.tuft(s * b.range(1.75, 13), i % 3 ? gz + b.range(0.24, 0.5) : b.range(-1.6, 1.4), b.range(0.12, 0.3), b.pick(['#27506a', '#1f4056', '#2d5f70']), 6); }
    // tiền cảnh sát ống kính: cành đa rủ ở góc trên, cỏ ở góc dưới; tọa độ của máy quay ở cự ly 1,5 m (nửa khung 0,62 x 0,35)
    b.nearLayer(() => { const c = ['#0f2230', '#132c38', '#18363e']; for (let i = 0; i < 52; i++) { const u = b.random(), x = -0.7 + u * 0.44, y = 0.37 - b.random() * 0.17 * (1 - u) ** 0.7, L = b.range(0.05, 0.085), a = b.range(-2.4, -0.5), dx = cos(a) * L, dy = sin(a) * L; b.flat([[x, y], [x + dx * 0.45 - dy * 0.28, y + dy * 0.45 + dx * 0.28], [x + dx, y + dy], [x + dx * 0.45 + dy * 0.28, y + dy * 0.45 - dx * 0.28]], -1.5 + b.range(-0.08, 0.08), b.pick(c), { lit: 0, sway: () => [0.022, x * 6 + i * 0.3] }); }
      for (let i = 0; i < 16; i++) { const x = 0.7 - b.random() * 0.24, h = b.range(0.06, 0.15) * (0.35 + (x - 0.46) * 3), lean = b.range(-0.05, 0.03); b.flat([[x - 0.007, -0.38], [x + 0.007, -0.38], [x + lean, -0.36 + h]], -1.5 + b.range(-0.05, 0.05), b.pick(c), { lit: 0, sway: (p) => [0.05 * max(0, (p.y + 0.38) / 0.2), x * 5] }); } });
    return b.build({ sky: ['#161d44', '#2b3a72'], stars: 130, clouds: 0.5, lampHang: 0.1, leaves: { count: 34, colors: ['#a8794f', '#c08a55', '#7f8a5e', '#8f6a4c'] }, haze: '#2a3a70', hazeRange: [9, 30, 0.72], dark: '#141b3c', darkness: 0.3, lamp: [lx, ly, lz, 2.7], lampColor: '#ffdca0', moss: '#3f6458', mist: 0.75 });
  },
};

export const setNames = Object.keys(SETS);
export function buildSet(name) { if (!SETS[name]) throw new Error(`chưa có bối cảnh 3D "${name}" (có: ${setNames.join(', ')})`); return SETS[name](); }
