// Gió và chiều sâu cho bối cảnh 3D: cơn gió chạy ngang sân khấu, lá bay, xóa phông theo khoảng cách, tiền cảnh mờ sát ống kính.
// Mọi thứ là hàm của t để tua xuôi tua ngược ra cùng một hình.
import { THREE } from '../vendor/moodreel/kit/three.js';

// cơn gió: sóng mạnh yếu đi từ trái sang phải; bản GLSL và bản JS phải giống nhau để cây, đèn và áo cùng một nhịp
export const GUST = 'float gust(float t, float x){ return .6 + .4 * sin(t * 1.15 - x * .42) * (.65 + .35 * sin(t * .43 - x * .15 + 1.3)); }\nfloat blow(float t, float x, float a){ return gust(t, x) * (.75 + .62 * sin(t * 1.7 + a) + .3 * sin(t * 3.9 + a * 2.3)); }';
export const gust = (t, x) => 0.6 + 0.4 * Math.sin(t * 1.15 - x * 0.42) * (0.65 + 0.35 * Math.sin(t * 0.43 - x * 0.15 + 1.3));
export const blow = (t, x, a) => gust(t, x) * (0.75 + 0.62 * Math.sin(t * 1.7 + a) + 0.3 * Math.sin(t * 3.9 + a * 2.3));

// độ nhòe 0..1 của một điểm cách máy d khi máy lấy nét ở f, theo thấu kính thật: cận cảnh phông mờ hẳn, toàn cảnh gần như nét hết
export const COC = 'float coc(float d, float f){ return clamp(2.4 * (d - f - .5) / (d * f), 0., 1.); }';
export const coc = (d, f) => Math.min(1, Math.max(0, (2.4 * (d - f - 0.5)) / (d * f)));

// xóa phông: chất liệu của bối cảnh ghi 1 - coc vào kênh alpha, nhân vật ghi 1 (nét), nên không cần vẽ thêm lượt độ sâu
export class DepthOfField {
  constructor() {
    this.camera = new THREE.Camera(); this.scene = new THREE.Scene(); this.uniforms = { uImage: { value: null }, uPixel: { value: new THREE.Vector2() }, uRadius: { value: 0 } };
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `
      varying vec2 vUv; uniform sampler2D uImage; uniform vec2 uPixel; uniform float uRadius;
      void main(){
        vec4 c = texture2D(uImage, vUv); float blur = 1. - c.a; vec3 sum = c.rgb; float total = 1.;
        if (blur * uRadius > .4) for (int i = 1; i <= 28; i++) { // xoắn ốc góc vàng; điểm đang nét (nhân vật) không được lem ra phông
          float a = float(i) * 2.39996, r = sqrt(float(i) / 28.) * blur * uRadius; vec4 s = texture2D(uImage, vUv + vec2(cos(a), sin(a)) * r * uPixel); float w = smoothstep(.15, .7, (1. - s.a) / blur); sum += s.rgb * w; total += w;
        }
        gl_FragColor = vec4(sum / total, 1.);
      }` })); quad.frustumCulled = false; this.scene.add(quad);
  }
  render(renderer, width, height) { // gọi ngay sau khi vẽ cảnh lên khung chính
    if (this.image?.image.width !== width || this.image.image.height !== height) { this.image?.dispose(); this.image = new THREE.FramebufferTexture(width, height); this.image.minFilter = this.image.magFilter = THREE.LinearFilter; this.uniforms.uImage.value = this.image; }
    this.uniforms.uPixel.value.set(1 / width, 1 / height); this.uniforms.uRadius.value = (15 * height) / 1080; renderer.copyFramebufferToTexture(this.image); renderer.render(this.scene, this.camera);
  }
}

// lá bay theo gió ở nhiều độ xa; hết sân khấu bên phải thì quay lại bên trái
export function flyingLeaves(count, colors, uniforms, random) {
  const g = new THREE.BufferGeometry(), position = [], seed = [], color = [], phase = [];
  for (let i = 0; i < count; i++) { const s = [random(), random(), random()], c = new THREE.Color(colors[i % colors.length]), q = random() * 6.28, L = 0.045 + random() * 0.05; for (const [x, y] of [[-1, 0], [0, 0.42], [1, 0], [-1, 0], [1, 0], [0, -0.42]]) { position.push(x * L, y * L, 0); seed.push(...s); color.push(c.r, c.g, c.b); phase.push(q); } }
  for (const [k, a, n] of [['position', position, 3], ['seed', seed, 3], ['color', color, 3], ['phase', phase, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide, vertexShader: `
      attribute vec3 seed, color; attribute float phase; uniform float uTime, uWind; varying vec3 vColor; varying float vDistance;
      void main(){
        float t = uTime, turn = t * (1.6 + seed.x * 2.) + phase, tilt = t * (2.3 + seed.y * 2.) + phase * 2.; vec3 p = position;
        p.yz = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * p.yz; p.xy = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p.xy;
        float run = seed.x * 16. + t * uWind * (1.1 + seed.y * 1.3) - .5 * sin(t * 1.15 + seed.x * 4.) * uWind;
        vec3 c = vec3(mod(run, 16.) - 8., .25 + mod(seed.y * 3.6 - t * (.12 + .16 * seed.z), 3.6) + .22 * sin(t * 1.7 + phase), mix(-2., 2.4, seed.z) + .3 * sin(t * .9 + phase));
        vColor = color; vec4 w = vec4(c + p, 1.); vDistance = distance(cameraPosition, w.xyz); gl_Position = projectionMatrix * viewMatrix * w;
      }`, fragmentShader: `varying vec3 vColor; varying float vDistance; uniform float uFocus; ${COC}
      void main(){ gl_FragColor = vec4(vColor, 1. - coc(vDistance, uFocus));
        #include <colorspace_fragment>
      }` })); mesh.frustumCulled = false; return mesh;
}

// chỉ cộng ánh sáng vào màu, không đụng kênh alpha đang giữ độ nét
export const LIGHT_ONLY = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// nắng xuyên cửa sổ: các lớp sáng mỏng từ khung cửa xuống sàn, kèm bụi lơ lửng. from, to: hai góc trái dưới, phải trên của cửa; fall: độ dời từ cửa tới vệt nắng
export function sunShaft({ x0, x1, y0, y1, z, fall, color, dust = 70 }, uniforms, random) {
  const group = new THREE.Group(), shared = { ...uniforms, uColor: { value: new THREE.Color(color) } }, position = [], uv = [], N = 9;
  for (let i = 0; i < N; i++) { const y = y0 + ((i + 0.5) / N) * (y1 - y0), a = [x0, y, z], b = [x1, y, z], c = [x1 + fall[0], y + fall[1], z + fall[2]], d = [x0 + fall[0], y + fall[1], z + fall[2]]; for (const [p, q] of [[a, [0, 0]], [b, [1, 0]], [c, [1, 1]], [a, [0, 0]], [c, [1, 1]], [d, [0, 1]]]) { position.push(...p); uv.push(...q); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  group.add(new THREE.Mesh(g, new THREE.ShaderMaterial({ ...LIGHT_ONLY, side: THREE.DoubleSide, uniforms: shared, vertexShader: 'varying vec2 q; varying float y; void main(){ q = uv; y = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 q; varying float y; uniform vec3 uColor; uniform float uTime; void main(){ float bar = mix(.72, 1., smoothstep(.0, .09, abs(q.x - .5))), edge = smoothstep(0., .06, q.x) * smoothstep(1., .94, q.x); gl_FragColor = vec4(uColor, .055 * bar * edge * (1. - .75 * q.y) * step(0., y) * (.85 + .15 * sin(uTime * .7 + q.x * 5.))); }' })));
  const p = [], seed = []; for (let i = 0; i < dust; i++) { const r = [random(), random(), random()]; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { p.push(x, y, 0.0035 + 0.004 * r[2]); seed.push(...r); } }
  const d = new THREE.BufferGeometry(); d.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); d.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 3));
  const motes = new THREE.Mesh(d, new THREE.ShaderMaterial({ ...LIGHT_ONLY, uniforms: { ...shared, uLow: { value: new THREE.Vector3(x0 + fall[0], 0.1, z) }, uSize: { value: new THREE.Vector3(x1 - x0 - fall[0], y1, fall[2] + 0.5) } }, vertexShader: `
      attribute vec3 seed; uniform float uTime; uniform vec3 uLow, uSize; varying vec2 q; varying float a;
      void main(){ float t = uTime; vec3 u = fract(seed + vec3(t * .011 + .03 * sin(t * .4 + seed.y * 20.), -t * .013 * (.5 + seed.z) + .02 * sin(t * .6 + seed.x * 20.), .03 * sin(t * .3 + seed.x * 9.))); q = position.xy; vec3 edge = smoothstep(0., .08, u) * smoothstep(1., .92, u); a = edge.x * edge.y * edge.z * (.45 + .45 * sin(t * 1.3 + seed.x * 40.));
        vec4 v = viewMatrix * vec4(uLow + u * uSize, 1.); v.xy += position.xy * position.z; gl_Position = projectionMatrix * v; }`, fragmentShader: 'varying vec2 q; varying float a; uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, a * max(0., 1. - length(q))); }' }));
  group.add(motes); for (const m of group.children) m.frustumCulled = false; return group;
}
