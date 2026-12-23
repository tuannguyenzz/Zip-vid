// Lấy clip chuyển động CC0 của Mesh2Motion, đổi sang tư thế của phim (poses.js) và ghi assets/motions/<clip>.json.
//   node tools/import-motion.js idle-talking greeting ...
// Tay được đổi thành điểm đặt bàn tay, khuỷu, hướng ngón, hướng lòng bàn tay, độ nắm từng ngón, nên phần chống lún của character.js vẫn chạy.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ROOT, isMain, relative } from './paths.js';

const COMMIT = '342da14956893dab0d2a4687588c2ce09f423e01', FPS = 24;
const SOURCE = `https://raw.githubusercontent.com/Mesh2Motion/mesh2motion-app/${COMMIT}/static/assets/human/animations/`;
const FINGERS = ['index', 'middle', 'ring', 'pinky'], DEG = 180 / Math.PI;
// Người mẫu 5,2 đầu của poses.js: vai và chiều dài tay theo chiều cao người.
const SHOULDER = [0.110, 0.7023], WAIST = 0.55, ARM = 0.300;
const round = (v, n = 4) => +v.toFixed(n), clamp01 = (v) => Math.max(0, Math.min(1, v));

async function open(clip) {
  const r = await fetch(`${SOURCE}${clip}.glb`); if (!r.ok) throw new Error(`Mesh2Motion không có clip "${clip}" (${r.status})`);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await r.arrayBuffer(), ''), mixer = new THREE.AnimationMixer(gltf.scene), animation = gltf.animations[0];
  mixer.clipAction(animation).play();
  return { duration: animation.duration, at: (t) => { mixer.setTime(t); gltf.scene.updateMatrixWorld(true); return (name) => gltf.scene.getObjectByName(name); } };
}
const position = (bone) => bone.getWorldPosition(new THREE.Vector3()), turned = (bone) => bone.getWorldQuaternion(new THREE.Quaternion());
const euler = (q) => { const e = new THREE.Euler().setFromQuaternion(q, 'XYZ'); return [e.x, e.y, e.z].map((v) => v * DEG); };

function bend(bone, side, finger, forward) { // tổng góc gập của một ngón so với hướng bàn tay
  const [a, b, c, tip] = ['01', '02', '03', '04_leaf'].map((n) => position(bone(`${finger}_${n}_${side}`))), parts = [b.clone().sub(a), c.clone().sub(b), tip.sub(c)];
  return parts.reduce(([sum, last], v) => [sum + last.angleTo(v) * DEG, v], [0, forward])[0];
}

// upright: xoay cả người về dáng đứng thẳng của khung đầu; lean: độ xoay thân còn lại, vai đi theo quanh eo
function arm(bone, side, rest, upright, lean) {
  const s = side === 'l' ? 1 : -1, [shoulder, elbow, wrist, index, middle, pinky] = [`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, `index_01_${side}`, `middle_01_${side}`, `pinky_01_${side}`].map((n) => position(bone(n)).applyQuaternion(upright));
  const scale = ARM / (elbow.distanceTo(shoulder) + wrist.distanceTo(elbow)), place = (p) => { const v = p.clone().sub(shoulder).multiplyScalar(scale); v.add(new THREE.Vector3(s * SHOULDER[0], SHOULDER[1] - WAIST, 0).applyQuaternion(lean)); return [round(v.x), round(v.y + WAIST), round(v.z)]; };
  const forward = middle.sub(wrist).normalize(), palm = pinky.sub(index).cross(forward).multiplyScalar(s).normalize(), curl = {};
  for (const f of [...FINGERS, 'thumb']) curl[f] = bend(bone, side, f, forward);
  if (!rest) return curl;
  const [ex, ey, ez] = place(elbow); // khuyu: x > 0 là phía ngoài của cả hai tay
  return { toi: place(wrist), khuyu: [s * ex, ey, ez], ngon: forward.toArray().map((v) => round(v, 3)), long: palm.toArray().map((v) => round(v, 3)), nam: FINGERS.map((f) => round(clamp01((curl[f] - rest[f]) / 215), 3)), cai: round(clamp01((curl.thumb - rest.thumb) / 80), 3) };
}

export async function importMotion(clip, model) {
  const source = await open(clip), rest = model.at(0), still = new THREE.Quaternion(), curl = { l: arm(rest, 'l', null, still, still), r: arm(rest, 'r', null, still, still) }, chest0 = turned(rest('spine_03')).invert(), head0 = turned(rest('head')).invert(), frames = [];
  const upright = turned(source.at(0)('spine_03')).multiply(chest0).invert();
  for (let i = 0; i <= Math.round(source.duration * FPS); i++) {
    const bone = source.at(Math.min(i / FPS, source.duration - 1e-4)), world = turned(bone('spine_03')).multiply(chest0), chest = upright.clone().multiply(world), head = world.clone().invert().multiply(turned(bone('head')).multiply(head0));
    const angles = (q) => { const [gap, xoay, nghieng] = euler(q).map((v) => round(v, 2)); return { gap, xoay, nghieng }; };
    frames.push({ tayL: arm(bone, 'l', curl.l, upright, chest), tayR: arm(bone, 'r', curl.r, upright, chest), lung: angles(chest), dau: angles(head) });
  }
  return { clip, source: `Mesh2Motion/mesh2motion-app@${COMMIT.slice(0, 8)}`, license: 'CC0-1.0', fps: FPS, frames };
}

if (isMain(import.meta.url)) {
  const clips = process.argv.slice(2); if (!clips.length) { console.error('cách dùng: xem đầu file tools/import-motion.js'); process.exit(2); }
  await MeshoptDecoder.ready; const model = await open('rest-pose'), dir = path.join(ROOT, 'assets', 'motions'); fs.mkdirSync(dir, { recursive: true });
  for (const clip of clips) { const motion = await importMotion(clip, model), file = path.join(dir, `${clip}.json`); fs.writeFileSync(file, JSON.stringify(motion)); console.log('ghi', relative(file), motion.frames.length, 'khung', JSON.stringify(motion.frames[Math.floor(motion.frames.length / 2)])); }
}
