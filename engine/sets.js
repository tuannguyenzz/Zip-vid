// Bối cảnh 3D tô kiểu hoạt hình: khối thật tính bằng mét, đứng chung cảnh với nhân vật nên máy quay tự cho đúng phối cảnh.
// Bật cho cả phim bằng "backgroundStyle": "3d"; tên bối cảnh giữ nguyên như bản SVG.
// Trục: x sang phải, y lên trên, z về phía máy; mặt sân khấu y = 0, nhân vật đứng quanh z = 0.
// Mảng màu phẳng hai sắc (sáng/tối), nét mực là khối mảnh có bề dày thật: ở xa tự nhỏ lại và nhạt dần theo sương.
import { THREE } from '../vendor/moodreel/kit/three.js';
const { PI, sin, cos, max, hypot } = Math;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const makeRandom = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

class SetBuilder {
  constructor(seed, ink) {
    this.random = makeRandom(seed); this.ink = ink;
    this.front = { position: [], normal: [], color: [], lit: [], sway: [] }; this.hull = { position: [], normal: [], color: [], lit: [], sway: [] };
  }
  range(a, b) { return a + (b - a) * this.random(); }
  pick(list) { return list[Math.floor(this.random() * list.length)]; }
  _push(to, p, n, c, lit, sway) { to.position.push(p.x, p.y, p.z); to.normal.push(n.x, n.y, n.z); to.color.push(c.r, c.g, c.b); to.lit.push(lit); to.sway.push(...sway); }
  // o: at [x,y,z], rotate [x,y,z] độ, ink: bề dày nét ở cạnh gãy, outline: bề dày viền ngoài của khối tròn, lit: 0 = màu phẳng, sway: (điểm) => [biên độ m, pha]
  add(geometry, color, o = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone(), c = new THREE.Color(color), ink = new THREE.Color(o.inkColor || this.ink), still = [0, 0];
    g.applyMatrix4(new THREE.Matrix4().compose(V(...(o.at || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rotate || [0, 0, 0]).map((a) => (a * PI) / 180))), V(1, 1, 1)));
    const p = g.attributes.position, n = g.attributes.normal, a = V(), b = V();
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(n, i); const s = o.sway ? o.sway(a) : still; this._push(this.front, a, b, c, o.lit ?? 1, s);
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
  build(look) {
    const uniforms = { uTime: { value: 0 }, uWind: { value: 0 }, uHaze: { value: new THREE.Color(look.haze) }, uHazeRange: { value: new THREE.Vector3(...look.hazeRange) }, uDark: { value: new THREE.Color(look.dark) }, uDarkness: { value: look.darkness ?? 0.3 }, uLamp: { value: new THREE.Vector4(...(look.lamp || [0, 0, 0, 0])) }, uLampColor: { value: new THREE.Color(look.lampColor || '#ffffff') } };
    const mesh = (data, side) => {
      const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['color', 3], ['lit', 1], ['sway', 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(data[k], n));
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms, side, polygonOffset: side === THREE.DoubleSide, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
        vertexShader: `
          attribute vec3 color; attribute float lit; attribute vec2 sway; uniform float uTime, uWind;
          varying vec3 vColor, vNormalW, vWorld; varying float vLit;
          void main(){
            vec3 p = position; float w = uWind * sway.x, a = sway.y;
            p.x += w * (sin(uTime * 1.1 + a) + .45 * sin(uTime * 2.7 + a * 2.3) + .4 * sin(uTime * .37)); p.z += w * .35 * sin(uTime * 1.6 + a * 1.4);
            vColor = color; vNormalW = normal; vWorld = p; vLit = lit; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
          }`,
        fragmentShader: `
          uniform vec3 uHaze, uHazeRange, uDark, uLampColor; uniform vec4 uLamp; uniform float uDarkness;
          varying vec3 vColor, vNormalW, vWorld; varying float vLit;
          void main(){
            vec3 n = normalize(vNormalW), c = vColor; float k = dot(n, normalize(vec3(-.42, .72, .55))), e = fwidth(k) + .004;
            c = mix(c, mix(c, uDark, uDarkness) * .93, vLit * (1. - smoothstep(.2 - e, .2 + e, k)));
            if (uLamp.w > 0.) { vec3 to = uLamp.xyz - vWorld; float d = length(to) / uLamp.w, f = fwidth(d) + .002, face = mix(1., step(-.05, dot(n, to)), vLit), g = (1. - smoothstep(1. - f, 1. + f, d)) * .5 + (1. - smoothstep(.6 - f, .6 + f, d)) * .5; c = mix(c, min(c * uLampColor * 1.5, vec3(1.)), g * face * .42); }
            c = mix(c, uHaze, smoothstep(uHazeRange.x, uHazeRange.y, distance(cameraPosition, vWorld)) * uHazeRange.z);
            gl_FragColor = vec4(c, 1.);
            #include <colorspace_fragment>
          }` })); m.frustumCulled = false; return m;
    };
    const group = new THREE.Group(), sky = makeSky(look); group.add(sky, mesh(this.front, THREE.DoubleSide)); if (this.hull.position.length) group.add(mesh(this.hull, THREE.BackSide));
    return { group, lamp: look.lamp ? V(...look.lamp.slice(0, 3)) : null, update(t, wind, camera) { uniforms.uTime.value = t; uniforms.uWind.value = wind; sky.position.copy(camera.position); } };
  }
}

function makeSky({ sky, stars = 0 }) { // vòm trời đi theo máy quay nên luôn ở xa vô cùng
  const group = new THREE.Group(), random = makeRandom(5), [top, low] = sky.map((c) => new THREE.Color(c));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: top }, b: { value: low } }, vertexShader: 'varying float h; void main(){ h = position.y / 60.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 a, b; varying float h; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(-.02, .32, h)), 1.);\n#include <colorspace_fragment>\n}' }));
  dome.renderOrder = -10; group.add(dome);
  for (let i = 0; i < stars; i++) { const a = -PI / 2 + (random() - 0.5) * 2.6, h = 0.06 + random() * 0.5, m = new THREE.Mesh(new THREE.CircleGeometry(0.035 + random() * 0.05, 8), new THREE.MeshBasicMaterial({ color: '#dfe6ff', depthWrite: false })); m.position.set(cos(a) * 55 * cos(h), sin(h) * 55, sin(a) * 55 * cos(h)); m.lookAt(0, 0, 0); m.renderOrder = -9; group.add(m); }
  return group;
}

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
    return b.build({ sky: ['#ffd9a0', '#ff9f7a'], haze: '#f2ab84', hazeRange: [14, 60, 0.35], dark: '#5a2f45', darkness: 0.18, lamp, lampColor: '#fff0b8' });
  },

  'village-gate-night'() { // cổng nhà cụ Nghị: cổng z = -2.6, lũy tre sau tường, đường lát chạy về phía máy
    const b = new SetBuilder(81, '#2a2347'), gz = -2.75, brick = ['#6f5a6c', '#77606f', '#685468', '#7c6472'], mortar = '#4b3c55', plaster = '#a08a80', roof = '#5b3345', wood = '#74402f';
    b.floor([[-45, -45], [45, -45], [45, 10], [-45, 10]], -0.02, '#3a3a5c'); b.flat([[-45, -3], [-45, 3.4], [-30, 4.6], [-16, 3.2], [-4, 5], [9, 3.4], [22, 4.8], [45, 3], [45, -3]], -40, '#263560', { lit: 0 });
    for (let i = 0; i < 26; i++) { const x = (i % 2 ? 1 : -1) * b.range(2.2, 9), z = b.range(-2.2, 5), w = b.range(0.4, 1.3); b.floor(Array.from({ length: 12 }, (_, k) => [x + cos((k * PI) / 6) * w * b.range(0.85, 1.1), z + sin((k * PI) / 6) * w * 0.42 * b.range(0.85, 1.1)]), -0.016 + i * 0.0002, b.pick(['#343556', '#414164']), { lit: 0 }); }
    // đường lát gạch: hàng càng xa càng nhỏ là do máy quay, không phải vẽ
    for (let z = gz + 0.75, r = 0; z < 7; z += 0.44, r++) for (let i = -3; i <= 3; i++) { const w = 0.52, x = i * 0.54 + (r % 2) * 0.27 - 0.13; if (Math.abs(x) > 1.62) continue; b.box(w, 0.03, 0.415, x + b.range(-0.012, 0.012), -0.022, z, b.pick(['#5c5676', '#56506e', '#625b7c', '#504a69']), { rotate: [0, b.range(-1.2, 1.2), 0], ink: 0.0045, inkColor: '#2f2c4a' }); }
    // tường gạch hai bên, từng viên nhô khỏi mạch vữa, mũ tường lợp ngói
    for (const s of [-1, 1]) {
      const from = 1.62, to = 11, h = 1.62, x = s * (from + to) / 2, w = to - from; b.box(w, h, 0.34, x, h / 2, gz, mortar);
      for (let y = 0.02, r = 0; y < h - 0.1; y += 0.125, r++) for (let u = from + 0.17 - (r % 2) * 0.16; u < to - 0.1; u += 0.33) b.box(0.305, 0.1, 0.03, s * (u + 0.01), y + 0.055, gz + 0.175, b.pick(brick), { ink: 0.0035, inkColor: '#3a2d47' });
      b.box(w, 0.09, 0.56, x, h + 0.045, gz, roof); for (let u = from + 0.1; u < to; u += 0.19) b.tube(0.05, 0.05, 0.3, s * u, h + 0.13, gz + 0.16, '#6b3a48', { rotate: [68, 0, 0], sides: 8 }); b.tube(0.075, 0.075, w, x, h + 0.21, gz, '#532b39', { rotate: [0, 0, 90] });
    }
    // nhà cổng: khối dày có vòm khoét thật
    const gw = 1.62, gh = 2.95, depth = 1.1, shape = new THREE.Shape([[-gw, 0], [gw, 0], [gw, gh], [-gw, gh]].map((p) => new THREE.Vector2(...p))), hole = new THREE.Path(); hole.moveTo(-0.86, 0); hole.lineTo(-0.86, 1.55); hole.absarc(0, 1.55, 0.86, PI, 0, true); hole.lineTo(0.86, 0); hole.closePath(); shape.holes.push(hole);
    b.add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 20 }), plaster, { at: [0, 0, gz - depth / 2] }); const rim = [], N = 22; for (let i = 0; i <= N; i++) rim.push([-0.93 * cos((PI * i) / N), 1.55 + 0.93 * sin((PI * i) / N)]); const fz = gz + depth / 2;
    for (let i = 0; i < N; i++) { const a = rim[i], c = rim[i + 1], m = Math.atan2(c[1] - a[1], c[0] - a[0]); b.box(hypot(c[0] - a[0], c[1] - a[1]) * 0.9, 0.15, 0.06, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, fz + 0.02, i % 2 ? '#7a5a5e' : '#86656a', { rotate: [0, 0, (m * 180) / PI], ink: 0.004 }); }
    for (const s of [-1, 1]) { b.box(0.3, 2.62, 0.14, s * 1.46, 1.31, fz + 0.05, '#927b75').box(0.4, 0.2, 0.24, s * 1.46, 0.1, fz + 0.08, '#6f6076').box(0.4, 0.14, 0.22, s * 1.46, 2.6, fz + 0.07, '#6f6076'); }
    b.box(2.1, 0.1, 0.5, 0, 0.03, fz + 0.12, '#6f6a86').box(3.3, 0.12, depth + 0.1, 0, gh, gz, '#432230');
    // hai cánh cửa gỗ lùi trong vòm
    const leaf = (s) => { const d = new THREE.Shape(); d.moveTo(0, 0.06); d.lineTo(s * 0.86, 0.06); d.lineTo(s * 0.86, 1.55); d.absarc(0, 1.55, 0.86, s > 0 ? 0 : PI, PI / 2, s < 0); d.closePath(); return d; };
    for (const s of [-1, 1]) { b.add(new THREE.ExtrudeGeometry(leaf(s), { depth: 0.07, bevelEnabled: false, curveSegments: 16 }), wood, { at: [0, 0, gz + 0.12] }); for (let i = 1; i < 5; i++) { const x = s * i * 0.172; b.line(V(x, 0.08, gz + 0.192), V(x, 1.55 + Math.sqrt(0.86 ** 2 - x * x) - 0.02, gz + 0.192), 0.005, '#3f2028'); } for (const y of [0.42, 1.45]) b.box(0.8, 0.11, 0.03, s * 0.43, y, gz + 0.205, '#5a3028'); for (const y of [0.42, 1.45]) for (let i = 0; i < 5; i++) b.ball(0.018, s * (0.1 + i * 0.165), y, gz + 0.222, '#c79a45', { outline: 0.004 }); b.add(new THREE.TorusGeometry(0.075, 0.014, 8, 20), '#e0b04f', { at: [s * 0.13, 1.0, gz + 0.215], ink: 0, outline: 0.006 }); }
    b.box(1.5, 0.3, 0.05, 0, 2.7, fz + 0.03, '#432230').box(1.36, 0.18, 0.03, 0, 2.7, fz + 0.06, '#c79a45', { ink: 0.005 });
    // mái ngói hai dốc, từng hàng ngói ống, đầu đao cong
    const eave = gh + 0.02, ridge = gh + 0.82, reach = 0.98, half = 2.05, slope = hypot(ridge - eave, reach), pitch = (Math.atan2(ridge - eave, reach) * 180) / PI;
    for (const s of [-1, 1]) { b.box(half * 2, 0.06, slope, 0, (eave + ridge) / 2, gz + (s * reach) / 2, roof, { rotate: [s * pitch, 0, 0] }); for (let x = -half + 0.08; x < half; x += 0.158) b.tube(0.052, 0.052, slope + 0.05, x, (eave + ridge) / 2 + 0.045, gz + (s * reach) / 2, x * 50 % 2 > 1 ? '#6b3a48' : '#734050', { rotate: [90 + s * pitch, 0, 0], sides: 8 }); b.box(half * 2 + 0.06, 0.07, 0.07, 0, eave, gz + s * reach, '#432230'); }
    for (const s of [-1, 1]) { b.add(new THREE.ShapeGeometry(new THREE.Shape([[-reach, eave], [reach, eave], [0, ridge]].map((p) => new THREE.Vector2(...p)))), plaster, { at: [s * (half - 0.32), 0, gz], rotate: [0, 90, 0] }); const curl = new THREE.CatmullRomCurve3([V(s * (half - 0.3), ridge + 0.08, gz), V(s * half, ridge + 0.1, gz), V(s * (half + 0.2), ridge + 0.22, gz), V(s * (half + 0.24), ridge + 0.42, gz)]); b.add(new THREE.TubeGeometry(curl, 14, 0.06, 8), '#532b39', { ink: 0, outline: 0.009 }); } b.tube(0.085, 0.085, half * 2 - 0.5, 0, ridge + 0.07, gz, '#532b39', { rotate: [0, 0, 90] });
    // chuông gọi cổng
    const bx = 1.2; b.box(0.03, 0.03, 0.26, bx, 2.36, fz + 0.12, '#2a2440'); b.add(new THREE.LatheGeometry([[0.02, 0.17], [0.05, 0.15], [0.06, 0.06], [0.09, 0]].map((p) => new THREE.Vector2(...p)), 16), '#e0b04f', { at: [bx, 2.14, fz + 0.23], ink: 0, outline: 0.007 }); const rope = (p) => [0.05 * max(0, (2.14 - p.y) / 1), 1]; b.line(V(bx, 2.14, fz + 0.23), V(bx, 1.3, fz + 0.23), 0.009, '#e8dcc0', rope); b.box(0.05, 0.1, 0.05, bx, 1.26, fz + 0.23, '#c4574e', { sway: rope });
    // lũy tre nhiều lớp sau tường, bụi cây xa, cỏ chân tường và ven đường
    for (let i = 0; i < 60; i++) { const layer = i % 3, z = gz - 0.9 - layer * 1.5 - b.range(0, 1.1); b.bamboo(((i + 0.5) / 60 - 0.5) * 19 + b.range(-0.3, 0.3), z, b.range(5.2, 7.6), b.range(0.045, 0.075), ['#2f6e6c', '#27595f', '#1f4753'][layer], [['#2c6f6b', '#3a8477', '#25605f'], ['#235459', '#2d6767'], ['#1b3f4c', '#224c57']][layer]); }
    for (let i = 0; i < 16; i++) b.ball([b.range(1.6, 2.8), b.range(1.2, 2.2), 1], (i - 7.5) * 3.4 + b.range(-0.8, 0.8), 0.4, -17 + b.range(-3, 2), b.pick(['#1b2a4c', '#1f3154', '#18254a']), { outline: 0 });
    for (let i = 0; i < 90; i++) { const s = i % 2 ? 1 : -1; b.tuft(s * b.range(1.75, 8), i % 3 ? gz + b.range(0.24, 0.5) : b.range(-1.6, 1.4), b.range(0.12, 0.3), b.pick(['#27506a', '#1f4056', '#2d5f70']), 6); }
    return b.build({ sky: ['#161d44', '#2b3a72'], stars: 130, haze: '#2a3a70', hazeRange: [6, 26, 0.85], dark: '#141b3c', darkness: 0.3 });
  },
};

export const setNames = Object.keys(SETS);
export function buildSet(name) { if (!SETS[name]) throw new Error(`chưa có bối cảnh 3D "${name}" (có: ${setNames.join(', ')})`); return SETS[name](); }
