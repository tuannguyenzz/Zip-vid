// Chất liệu hoạt hình cho lưới có xương: hai mảng sáng/tối cạnh cứng (nhận cả bóng đổ), hoạ tiết, mặt vẽ tay,
// và viền mực bằng lớp vỏ lật mặt. Hai phong cách: toon (2.5D nâng cấp) và scifi (Sci-Fi Sitcom).
import { THREE } from '../vendor/moodreel/kit/three.js';

export const STYLES = {
  toon: { muc: '#2b1d26', net: 3.2, rung: 0.0, nguong: 0.26, mem: 0.035, toi: 0.20, toi_mau: '#5a2f55', sang: 0.0, nhip: 2 },
  scifi: { muc: '#1a1220', net: 4.2, rung: 0.32, nguong: 0.20, mem: 0.008, toi: 0.16, toi_mau: '#3a2450', sang: 0.0, nhip: 2 },
};
// đồng bộ cho mọi chất liệu: số hình vẽ hiện tại (để nét rung theo hình, không theo khung) và kích thước khung
export const SHARED = { hinh: { value: 0 }, khung: { value: new THREE.Vector2(1920, 1080) }, ti_le: { value: 1 }, anh_sang: { value: new THREE.Color('#ffffff') } }; // anh_sang: màu ánh sáng của cảnh, nhân vào màu nhân vật

const NHIEU = `
float h31(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float nhieu(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

// gió trên nhân vật: gio = [hướng x, hướng z theo thân, giây, sức gió], vung = [cao độ đứng yên, cao độ bay mạnh nhất, biên độ m]
const BAY = 'uniform vec4 uGio, uVung;\nvec3 gioBay(vec3 p){ float w = clamp((p.y - uVung.x) / (uVung.y - uVung.x), 0., 1.); return vec3(uGio.x, 0., uGio.y) * uGio.w * uVung.z * w * w * (.6 + .3 * sin(uGio.z * 6.1 - p.y * 11. + p.x * 7.) + .16 * sin(uGio.z * 9.7 + p.z * 13. - p.y * 6.)); }\n';
export const noWind = () => ({ gio: { value: new THREE.Vector4() }, vung: { value: new THREE.Vector4(0, 1, 0, 0) } });

export function shadeColor(mau, pc) {
  const c = new THREE.Color(mau), t = new THREE.Color(pc.toi_mau);
  return c.clone().lerp(t, pc.toi).multiplyScalar(0.94);
}

// opt: { mat: {texture, tam:[x,y,z], cam, hh}, hoa: 'checkered'|'swirl'|'stripes', mau2, ngung }
export function toonMaterial(mau, pc, opt = {}) {
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  const u = { uMau: { value: new THREE.Color(mau) }, uToi: { value: opt.toi ? new THREE.Color(opt.toi) : shadeColor(mau, pc) }, uMau2: { value: new THREE.Color(opt.mau2 || mau) },
    uNguong: { value: opt.nguong ?? pc.nguong }, uMem: { value: pc.mem }, uSang: { value: opt.sang ?? pc.sang }, uHinh: SHARED.hinh, uAnhSang: SHARED.anh_sang, uRung: { value: pc.rung },
    uMat: { value: opt.mat ? opt.mat.texture : null }, uTam: { value: new THREE.Vector3(...(opt.mat ? opt.mat.tam : [0, 0, 0])) }, uTamV: { value: new THREE.Vector3(...(opt.mat ? opt.mat.tam : [0, 0, 0])) }, uCam: { value: opt.mat ? opt.mat.cam : opt.cam || 0 }, uHH: { value: opt.mat ? opt.mat.hh : opt.hh || 1 }, uCao: { value: opt.cao || 1.6 } };
  const bay = opt.wind || noWind(); u.uGio = bay.gio; u.uVung = bay.vung; m.userData.u = u;
  const hoa = { checkered: 1, swirl: 2, stripes: 3, hair: 4 }[opt.hoa] || 0;
  m.defines = { HOA: hoa, ...(opt.mat ? { CO_MAT: 1 } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = 'varying vec3 vNghi;\nuniform vec3 uTamV;\n' + BAY + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vNghi = position; transformed += gioBay(position);')
      // mặt: bóng đổ theo khối trứng trơn như vẽ tay, chỉ giữ chút gợi ý của mũi và cằm
      .replace('#include <beginnormal_vertex>', opt.mat ? '#include <beginnormal_vertex>\n { vec3 dt = position - uTamV; objectNormal = normalize(mix(normal, normalize(dt * vec3(1., .55, .92)), .93)); }' : '#include <beginnormal_vertex>');
    s.fragmentShader = ('varying vec3 vNghi;\nuniform vec3 uMau, uToi, uMau2, uTam, uAnhSang; uniform float uNguong, uMem, uSang, uHinh, uRung, uCam, uHH, uCao; uniform sampler2D uMat;\n' + NHIEU + '\n' + s.fragmentShader)
      .replace('#include <opaque_fragment>', `
      float k = reflectedLight.directDiffuse.r;
      float ng = uNguong + (nhieu(vNghi * 34. + mod(uHinh, 3.) * 7.7) - .5) * (.05 + uRung * .12);
      float s1 = smoothstep(ng - uMem, ng + uMem, k);
      vec3 nen = uMau, toi = uToi;
      #if HOA == 1
        float g = atan(vNghi.x, vNghi.z);
        vec2 q = vec2(mix(vNghi.x * 40., g * 5.5, step(uCao * .795, vNghi.y)), vNghi.y * 40.) * 1.6 / uCao;
        vec2 f = abs(fract(q) - .5);
        float ke = max(smoothstep(.36, .39, f.x), smoothstep(.36, .39, f.y));
        nen = mix(nen, uMau2, ke); toi = mix(toi, uMau2 * .72, ke);
      #elif HOA == 2
        float g2 = atan(vNghi.x, vNghi.z);
        float v2 = smoothstep(.40, .46, abs(fract(g2 * 3.2 + vNghi.y * 9. / uCao) - .5));
        nen = mix(nen, uMau2, v2); toi = mix(toi, uMau2 * .7, v2);
      #elif HOA == 3
        float v3 = smoothstep(.40, .44, abs(fract(vNghi.y * 60. / uCao) - .5));
        nen = mix(nen, uMau2, v3); toi = mix(toi, uMau2 * .75, v3);
      #endif
      #ifdef CO_MAT
        vec3 d = vNghi - uTam;
        float az = atan(d.x, d.z) * 57.29578;
        vec2 uvm = vec2(az / 200. + .5, (vNghi.y - uCam) / uHH);
        if (abs(az) < 99. && uvm.y > 0.005 && uvm.y < .995) { vec3 c = texture2D(uMat, uvm).rgb; float me = smoothstep(99., 90., abs(az)); nen = mix(nen, c, me); toi = mix(toi, c * (uToi / uMau), me); }
      #endif
      vec3 mauRa = mix(toi, nen, s1);
      #if HOA == 4
        float g4 = atan(vNghi.x, vNghi.z), rc = abs(fract(g4 * 3.6) - .5) * 2.;
        float yb = (vNghi.y - uCam) / uHH, bd = smoothstep(.862, .868, yb + rc * .020) * (1. - smoothstep(.888, .894, yb - rc * .006)) * step(.18, fract(g4 * 1.1 + .3));
        mauRa = mix(mauRa, uMau2, bd * s1);
      #endif
      mauRa = mix(mauRa, mix(nen, vec3(1., .96, .86), .45), uSang * smoothstep(.90, .93, k) * s1);
      outgoingLight = mauRa * uAnhSang;
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'son' + hoa + (opt.mat ? 'm' : '');
  return m;
}

// lớp ký hiệu của mặt comic: cùng lưới đầu, đẩy sát về phía máy quay để nằm trên tóc và kính mà vẫn đúng chỗ trên màn hình
export function marksMaterial(texture, meta, lift = 0.05) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uMat: { value: texture }, uTam: { value: new THREE.Vector3(...meta.faceCenter) }, uCam: { value: meta.chinY }, uHH: { value: meta.headHeight }, uAnhSang: SHARED.anh_sang, uLift: { value: lift } },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 vNghi; uniform float uLift;
      void main(){
        vNghi = position;
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 mv = modelViewMatrix * vec4(transformed, 1.);
        mv.xyz *= 1. - uLift / length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vNghi; uniform sampler2D uMat; uniform vec3 uTam, uAnhSang; uniform float uCam, uHH;
      void main(){
        vec3 d = vNghi - uTam; vec2 uv = vec2(atan(d.x, d.z) * 57.29578 / 200. + .5, (vNghi.y - uCam) / uHH);
        if (uv.x < .01 || uv.x > .99 || uv.y < .005 || uv.y > .995) discard;
        vec4 c = texture2D(uMat, uv); if (c.a < .02) discard;
        gl_FragColor = vec4(c.rgb * uAnhSang, c.a);
        #include <colorspace_fragment>
      }`,
  });
  return m;
}

// viền mực: vỏ nở ra theo pháp tuyến trong không gian màn hình, bề dày tính bằng px ở khung 1080; đứng xa máy hơn 2,8 m thì mảnh dần
export function outlineMaterial(pc, day = 1, bay = noWind()) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uMuc: { value: new THREE.Color(pc.muc) }, uDay: { value: pc.net * day }, uKhung: SHARED.khung, uTiLe: SHARED.ti_le, uHinh: SHARED.hinh, uRung: { value: pc.rung }, uGio: bay.gio, uVung: bay.vung },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      ${BAY}
      uniform float uDay, uHinh, uRung, uTiLe; uniform vec2 uKhung;
      ${NHIEU}
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        transformed += gioBay(position);
        #include <skinning_vertex>
        vec4 mv = modelViewMatrix * vec4(transformed, 1.);
        vec3 n = normalize(normalMatrix * objectNormal);
        gl_Position = projectionMatrix * mv;
        float xa = clamp(2.8 / -mv.z, .45, 1.);
        float r = 1. + uRung * (nhieu(position * 26. + mod(uHinh, 3.) * 13.1) - .5) * 2.;
        vec2 h = n.xy / max(length(n.xy), 1e-4) * smoothstep(0., .25, length(n.xy));
        gl_Position.xy += h * uDay * xa * r * uTiLe / uKhung.y * 2. * vec2(uKhung.y / uKhung.x, 1.) * gl_Position.w;
      }`,
    fragmentShader: `uniform vec3 uMuc; void main(){ gl_FragColor = vec4(uMuc, 1.); #include <colorspace_fragment>
    }`.replace('1.); #include', '1.);\n#include'),
  });
}
