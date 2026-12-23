// A figure spec into one skinned model file that vendor/moodreel/kit/figure.js reads. Metres, y up, the figure faces +z and
// its left is +x. A spec is { name, bones: { bone: [parent, [x, y, z]] }, parts: { part: { sdf, material, step, bone | weights } } }.
// `weights` is { bones: [names], at(x, y, z, out) }: at() writes one weight per name. The .bin keeps five little-endian arrays:
// position f32x3, normal f32x3, skin_weight f32x4, skin_index u16x4, index u32x3, each on a 4-byte boundary.
import fs from 'node:fs';
import path from 'node:path';
import { cached } from './sdf.js';
import { extract } from './mesh.js';

// Bones with parents first, otherwise in the order given.
function orderBones(bones) {
  const placed = []; let pending = Object.entries(bones).map(([name, [parent, head]]) => ({ name, parent, head }));
  while (pending.length) {
    const held = []; for (const b of pending) if (b.parent === null || placed.some((p) => p.name === b.parent)) placed.push(b); else held.push(b);
    if (held.length === pending.length) throw new Error('xương không có gốc hoặc nối vòng: ' + held.map((b) => b.name).join(', ')); pending = held;
  }
  return placed;
}

// Weights by distance to each bone's segment, at most 4 bones; a small sigma bends sharply, a large one softly.
export function boneWeights(segments, names, sigma) {
  const S = names.map((n) => { const [[ax, ay, az], b] = segments[n], dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az; return [ax, ay, az, dx, dy, dz, Math.max(dx * dx + dy * dy + dz * dz, 1e-9)]; }), n = S.length;
  return { bones: names, at(x, y, z, out) {
    let near = Infinity, total = 0;
    for (let i = 0; i < n; i++) { const [ax, ay, az, dx, dy, dz, l2] = S[i], px = x - ax, py = y - ay, pz = z - az, t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / l2)), d = Math.sqrt((px - t * dx) ** 2 + (py - t * dy) ** 2 + (pz - t * dz) ** 2); out[i] = d; if (d < near) near = d; }
    for (let i = 0; i < n; i++) out[i] = Math.exp(-(out[i] - near) / sigma);
    keepFour(out, n); for (let i = 0; i < n; i++) total += out[i]; for (let i = 0; i < n; i++) out[i] /= total;
  } };
}
export function keepFour(w, n) {
  if (n <= 4) return; let a = -1, b = -1, c = -1, d = -1;
  for (let i = 0; i < n; i++) { const v = w[i]; if (v > a) { d = c; c = b; b = a; a = v; } else if (v > b) { d = c; c = b; b = v; } else if (v > c) { d = c; c = v; } else if (v > d) d = v; }
  for (let i = 0; i < n; i++) if (w[i] < d) w[i] = 0;
}

export function buildPart(name, part, boneIndex) {
  const size = Math.max(...part.sdf.hi.map((v, i) => v - part.sdf.lo[i])), step = part.step;
  if (!Number.isFinite(size)) throw new Error(`${name}: khối không có giới hạn`);
  const m = extract(size / step > 40 ? cached(part.sdf, step * 3.5) : part.sdf, step), count = m.verts.length / 3; if (!m.faces.length) throw new Error(`${name}: khối rỗng`);
  if (m.bad) console.warn(`${name}: lưới hở ${m.bad} cạnh`);
  const weights = part.weights || { bones: [part.bone], at: (x, y, z, out) => { out[0] = 1; } }, ids = weights.bones.map((b) => { if (!(b in boneIndex)) throw new Error(`${name}: không có xương ${b}`); return boneIndex[b]; });
  const W = new Float64Array(ids.length), skinIndex = new Uint16Array(count * 4), skinWeight = new Float32Array(count * 4), total = new Map(), order = ids.map((_, i) => i);
  for (let v = 0; v < count; v++) {
    weights.at(m.verts[v * 3], m.verts[v * 3 + 1], m.verts[v * 3 + 2], W);
    const top = [...order].sort((a, b) => W[b] - W[a]).slice(0, 4), sum = top.reduce((s, i) => s + W[i], 0); if (!(sum > 0)) throw new Error(`${name}: có đỉnh không bám xương nào`);
    top.forEach((i, k) => { skinIndex[v * 4 + k] = ids[i]; skinWeight[v * 4 + k] = W[i] / sum; total.set(ids[i], (total.get(ids[i]) || 0) + W[i] / sum); });
  }
  const main = [...total].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  return { name, material: part.material, step, bone: Object.keys(boneIndex)[main], position: Float32Array.from(m.verts), normal: Float32Array.from(m.normals), skinWeight, skinIndex, faces: m.faces };
}

export function buildModel(spec) {
  const bones = orderBones(spec.bones), boneIndex = Object.fromEntries(bones.map((b, i) => [b.name, i]));
  return { name: spec.name, bones, parts: Object.entries(spec.parts).map(([name, part]) => buildPart(name, part, boneIndex)) };
}

export function writeModel(model, dir) {
  const { parts } = model, vertices = parts.reduce((s, p) => s + p.position.length / 3, 0), triangles = parts.reduce((s, p) => s + p.faces.length / 3, 0);
  const layout = {}; let size = 0; for (const [key, type, count, width, bytes] of [['position', 'float32', vertices, 3, 4], ['normal', 'float32', vertices, 3, 4], ['skin_weight', 'float32', vertices, 4, 4], ['skin_index', 'uint16', vertices, 4, 2], ['index', 'uint32', triangles, 3, 4]]) { layout[key] = { offset: size, type, count, size: width }; size += count * width * bytes; }
  const bin = Buffer.alloc(size), put = (key, data, at) => Buffer.from(data.buffer, data.byteOffset, data.byteLength).copy(bin, layout[key].offset + at); let first = 0, faceFirst = 0; const list = [];
  for (const p of parts) {
    const count = p.position.length / 3, faceCount = p.faces.length / 3;
    put('position', p.position, first * 12); put('normal', p.normal, first * 12); put('skin_weight', p.skinWeight, first * 16); put('skin_index', p.skinIndex, first * 8); put('index', Uint32Array.from(p.faces, (v) => v + first), faceFirst * 12);
    list.push({ name: p.name, material: p.material, first, count, face_first: faceFirst, face_count: faceCount, bone: p.bone, step: p.step }); first += count; faceFirst += faceCount;
  }
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, model.name + '.bin'), bin);
  fs.writeFileSync(path.join(dir, model.name + '.json'), JSON.stringify({ format: 'moodreel-figure', version: 1, name: model.name, unit: 'm', up: '+y', front: '+z', bin: model.name + '.bin', byteLength: size, layout, vertexCount: vertices, triangleCount: triangles, parts: list, bones: model.bones }));
  return { parts: parts.length, vertices };
}
