// Lấy clip chuyển động CC0 của Mesh2Motion, đổi sang tư thế của phim (poses.js) và ghi assets/motions/<clip>.json.
//   node tools/import-motion.js idle-talking greeting ...
//   node tools/import-motion.js --full walk=Walk_Loop crouch-walk=Crouch_Fwd_Loop ...   (cả hông và chân, từ Universal Animation Library của Quaternius, CC0)
//   node tools/import-motion.js --blender greet-audience=duong/dan/file.glb   (động tác tự diễn trong Blender trên cùng bộ xương; khung 0 là dáng nghỉ, diễn từ khung 4)
// Tay được đổi thành điểm đặt bàn tay, khuỷu, hướng ngón, hướng lòng bàn tay, độ nắm từng ngón, nên phần chống lún của character.js vẫn chạy.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ROOT, isMain, relative } from './paths.js';
import { footAt } from '../engine/poses.js';

const COMMIT = '342da14956893dab0d2a4687588c2ce09f423e01', FPS = 24;
const SOURCE = `https://raw.githubusercontent.com/Mesh2Motion/mesh2motion-app/${COMMIT}/static/assets/human/animations/`;
const LIBRARY_COMMIT = 'eddcd29d7a0605803a6c26b76871b255e284f076', LIBRARY = [1, 2].map((n) => `https://raw.githubusercontent.com/2600th/Kinema/${LIBRARY_COMMIT}/assets-src/ual/UAL${n}_Standard.glb`);
const FINGERS = ['index', 'middle', 'ring', 'pinky'], DEG = 180 / Math.PI;
// Người mẫu 5,2 đầu của poses.js: vai và chiều dài tay theo chiều cao người.
const SHOULDER = [0.110, 0.7023], WAIST = 0.55, ARM = 0.300, LEG = 0.439, FOOT_X = 0.064, FULL_FPS = 48;
const UPRIGHT = [-12, -8].map((a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a / DEG)); // dáng gốc của thư viện ngả lưng ra sau: bù lại ngực, đầu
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
function arm(bone, side, rest, upright, lean, shift = [0, 0, 0]) { // shift: hông dời đi bao nhiêu thì tay đi theo bấy nhiêu
  const s = side === 'l' ? 1 : -1, [shoulder, elbow, wrist, index, middle, pinky] = [`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, `index_01_${side}`, `middle_01_${side}`, `pinky_01_${side}`].map((n) => position(bone(n)).applyQuaternion(upright));
  const scale = ARM / (elbow.distanceTo(shoulder) + wrist.distanceTo(elbow)), place = (p) => { const v = p.clone().sub(shoulder).multiplyScalar(scale); v.add(new THREE.Vector3(s * SHOULDER[0], SHOULDER[1] - WAIST, 0).applyQuaternion(lean)); return [round(v.x + shift[0]), round(v.y + WAIST + shift[1]), round(v.z + shift[2])]; };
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

// ---------- cả người: thêm hông, chân và quãng đường mỗi chu kỳ
export async function openLibrary() {
  const clips = {}; let scene;
  for (const url of LIBRARY) { const r = await fetch(url); if (!r.ok) throw new Error(`không tải được ${url} (${r.status})`); const gltf = await new GLTFLoader().parseAsync(await r.arrayBuffer(), ''); scene ||= gltf.scene; for (const a of gltf.animations) clips[a.name] ||= a; }
  const mixer = new THREE.AnimationMixer(scene), bone = (name) => scene.getObjectByName(name === 'head' ? 'Head' : name);
  return { names: Object.keys(clips), open(name) { if (!clips[name]) throw new Error(`thư viện không có "${name}" (có: ${Object.keys(clips).join(', ')})`); return { duration: clips[name].duration, at(t) { mixer.stopAllAction(); mixer.clipAction(clips[name]).play(); mixer.setTime(t); scene.updateMatrixWorld(true); return bone; } }; } };
}

// file GLB xuất từ Blender: một clip, khung 0 là dáng nghỉ chữ A, màn diễn bắt đầu sau 4 khung
async function openPerformance(file) {
  const data = fs.readFileSync(file), gltf = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), ''), clip = gltf.animations[0], lead = 4 / FULL_FPS, mixer = new THREE.AnimationMixer(gltf.scene), bone = (name) => gltf.scene.getObjectByName(name === 'head' ? 'Head' : name);
  if (!clip || !bone('spine_03')) throw new Error(`${file}: cần một clip trên bộ xương của Universal Animation Library`); mixer.clipAction(clip).play();
  return { source: 'Tự diễn trong Blender', license: 'Của dự án', posture: [0, 0], open: (name) => { const from = name === 'A_TPose' ? 0 : lead; return { duration: clip.duration - lead, at(t) { mixer.setTime(from + t); gltf.scene.updateMatrixWorld(true); return bone; } }; } };
}

// Bàn chân đang chạm đất phải trôi đều đúng bằng tốc độ đi, không thì trượt: đo tốc độ, kéo thẳng đoạn chạm đất, chia phần lệch cho đoạn nhấc chân.
export function plantFeet(feet, fps, loop) {
  const n = feet.l.length - 1, down = (f) => f.lift < 0.007, speeds = [];
  for (const list of Object.values(feet)) for (let i = 0; i < n; i++) if (down(list[i]) && down(list[i + 1])) speeds.push((list[i].z - list[i + 1].z) * fps);
  speeds.sort((a, b) => a - b); let speed = speeds.length ? speeds[speeds.length >> 1] : 0; if (!loop || speed < 0.05) speed = 0;
  for (const list of Object.values(feet)) {
    const fix = Array(n).fill(null), low = Array(n).fill(null), back = (i) => ((list[(i + n - 1) % n].z - list[(i + 1) % n].z) * fps) / 2, ground = list.slice(0, n).map((f, i) => f.lift < 0.014 && (!speed || (back(i) > speed * 0.45 && back(i) < speed * 1.8))); // chân lướt sát đất về phía trước không phải là đang đứng
    if (ground.every(Boolean) && !speed) { const z = list.reduce((s, f) => s + f.z, 0) / list.length; for (const f of list) { f.z = z; f.lift = 0; } continue; }
    for (let i = 0; i < n; i++) if (ground[i] && !ground[(i + n - 1) % n]) { const run = []; for (let j = i; ground[j % n] && run.length < n; j++) run.push(j); const at = run.reduce((s, j) => s + list[j % n].z + (speed * (j - i)) / fps, 0) / run.length; for (const j of run) { fix[j % n] = at - (speed * (j - i)) / fps - list[j % n].z; low[j % n] = -list[j % n].lift; } }
    if (fix.every((v) => v === null)) continue;
    for (const gap of [fix, low]) { const known = gap.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0), full = gap.map((v, i) => { if (v !== null) return v; const b = known.find((k) => k > i) ?? known[0] + n, a = known.findLast((k) => k < i) ?? known.at(-1) - n; return gap[((a % n) + n) % n] + ((gap[b % n] - gap[((a % n) + n) % n]) * (i - a)) / (b - a); }); full.forEach((v, i) => (gap[i] = v)); }
    for (let i = 0; i < n; i++) { list[i].z += fix[i]; list[i].lift = Math.max(0, list[i].lift + low[i]); }
    for (let i = 0; i < n; i++) if (speed && !ground[i] && ground[(i + n - 1) % n]) { let m = 1; while (!ground[(i + m) % n] && m < n) m++; for (let j = 0; j < m; j++) { const f = list[(i + j) % n]; f.lift = Math.max(f.lift, 0.03 * Math.sin((Math.PI * (j + 1)) / (m + 1))); } } // chân đang đưa tới phải nhấc khỏi đất, không lê
    if (loop) Object.assign(list[n], list[0]);
  }
  return speed;
}

export async function importFullMotion(clip, name, library) {
  const upright = library.posture ? library.posture.map((a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a / DEG)) : UPRIGHT;
  const model = library.open('A_TPose').at(0), still = new THREE.Quaternion(), curl = { l: arm(model, 'l', null, still, still), r: arm(model, 'r', null, still, still) }, inverse = (b) => turned(model(b)).invert(), rest = { pelvis: inverse('pelvis'), chest: inverse('spine_03'), head: inverse('head'), foot: { l: inverse('foot_l'), r: inverse('foot_r') } };
  const hips0 = position(model('pelvis')), ankle0 = position(model('foot_l')), ball0 = position(model('ball_l')), scale = LEG / (position(model('thigh_l')).distanceTo(position(model('calf_l'))) + position(model('calf_l')).distanceTo(ankle0)), heel = new THREE.Vector3(0, -ankle0.y, -ankle0.y * 0.75);
  const source = library.open(name), loop = /_Loop$/.test(name), count = Math.round(source.duration * FULL_FPS), frames = [], feet = { l: [], r: [] };
  const angles = (q) => { const [gap, xoay, nghieng] = euler(q).map((v) => round(v, 2)); return { gap, xoay, nghieng }; };
  for (let i = 0; i <= count; i++) {
    const bone = source.at(Math.min((i / count) * source.duration, source.duration - 1e-4)), hips = turned(bone('pelvis')).multiply(rest.pelvis), chest = turned(bone('spine_03')).multiply(rest.chest).premultiply(upright[0]), head = turned(bone('head')).multiply(rest.head).premultiply(upright[1]), move = position(bone('pelvis')).sub(hips0).multiplyScalar(scale), shift = [move.x, move.y, move.z];
    for (const side of ['l', 'r']) {
      const s = side === 'l' ? 1 : -1, q = turned(bone(`foot_${side}`)).multiply(rest.foot[side]), toe = new THREE.Vector3(0, 0, 1).applyQuaternion(q), pitch = -Math.asin(Math.max(-1, Math.min(1, toe.y))) * DEG, ankle = position(bone(`foot_${side}`)), ball = position(bone(`ball_${side}`)), back = heel.clone().applyQuaternion(q).add(ankle), toes = pitch > 0;
      feet[side].push({ x: Math.max(0.03, FOOT_X + (s * ankle.x - ankle0.x) * scale), z: (toes ? ball.z - (ball0.z - ankle0.z) : back.z - heel.z) * scale, lift: Math.max(0, (toes ? ball.y - ball0.y : back.y) * scale), pitch, turn: s * Math.atan2(toe.x, toe.z) * DEG });
    }
    frames.push({ hong: { sang: round(move.x), len: round(move.y), truoc: round(move.z), ...angles(hips) }, lung: angles(hips.clone().invert().multiply(chest)), dau: angles(chest.clone().invert().multiply(head)), tayL: arm(bone, 'l', curl.l, still, chest, shift), tayR: arm(bone, 'r', curl.r, still, chest, shift) });
  }
  const speed = library.posture ? 0 : plantFeet(feet, FULL_FPS, loop); // tự diễn thì chân đã khóa bằng IK
  frames.forEach((f, i) => { for (const [side, key] of [['l', 'chanL'], ['r', 'chanR']]) { const p = feet[side][i], { z, y } = footAt(p.z, p.lift, p.pitch); f[key] = { x: round(p.x), y: round(y), z: round(z), ngua: round(p.pitch, 2), xoe: round(p.turn, 2) }; } });
  // khép chân: khung hai bàn chân ngang nhau, để bước đầu và bước cuối bắt đầu từ dáng đứng
  let start = 0; if (speed) for (let i = 0; i < count; i++) if (Math.abs(feet.l[i].z - feet.r[i].z) < Math.abs(feet.l[start].z - feet.r[start].z)) start = i;
  return { clip, source: library.source || `Quaternius Universal Animation Library: ${name}, 2600th/Kinema@${LIBRARY_COMMIT.slice(0, 8)}`, license: library.license || 'CC0-1.0', fps: FULL_FPS, full: true, ...(speed ? { distance: round(speed * source.duration), start: round(start / count) } : {}), frames };
}

async function importAll(pairs, dir, blender) {
  const shared = blender ? null : await openLibrary(); fs.mkdirSync(dir, { recursive: true });
  for (const pair of pairs) { const [clip, name] = pair.split('='); if (!name) throw new Error(`"${pair}": viết <tên file>=<tên trong thư viện>. Có: ${shared?.names.join(', ')}`); const library = shared || (await openPerformance(name)), m = await importFullMotion(clip, name, library), file = path.join(dir, `${clip}.json`); fs.writeFileSync(file, JSON.stringify(m)); console.log('ghi', relative(file), m.frames.length, 'khung', m.distance ? `mỗi chu kỳ đi ${m.distance} chiều cao` : 'đứng tại chỗ'); }
}

if (isMain(import.meta.url) && ['--full', '--blender'].includes(process.argv[2])) await importAll(process.argv.slice(3), path.join(ROOT, 'assets', 'motions'), process.argv[2] === '--blender');
else if (isMain(import.meta.url)) {
  const clips = process.argv.slice(2); if (!clips.length) { console.error('cách dùng: xem đầu file tools/import-motion.js'); process.exit(2); }
  await MeshoptDecoder.ready; const model = await open('rest-pose'), dir = path.join(ROOT, 'assets', 'motions'); fs.mkdirSync(dir, { recursive: true });
  for (const clip of clips) { const motion = await importMotion(clip, model), file = path.join(dir, `${clip}.json`); fs.writeFileSync(file, JSON.stringify(motion)); console.log('ghi', relative(file), motion.frames.length, 'khung', JSON.stringify(motion.frames[Math.floor(motion.frames.length / 2)])); }
}
