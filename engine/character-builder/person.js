// A skinned 3D person from a character file (characters/people/*.json; every field is optional, see DEFAULTS).
// Metres, y up, facing +z, the figure's left is +x. Rest pose: arms 40 degrees off the body. Clothes are solids wrapped
// around the body and bound by distance to the bones, so skin never pokes through; patches, pockets and trims are thin
// layers cut from the garment's own surface, so they always follow it.
import * as S from './sdf.js';
import { boneWeights, keepFour } from './build.js';
import { ACCESSORIES } from './accessories.js';
const { vec, add, sub, mul, along, mix, unit } = S, { min, max, abs, exp, sin, cos } = Math;
const clamp01 = (v) => min(1, max(0, v)), smoothstep = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };
export const linspace = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
export const round4 = (v) => Math.round(v * 1e4) / 1e4;

export const SIDES = [['l', 1], ['r', -1]], FINGERS = ['index', 'middle', 'ring', 'pinky'], DIGITS = [...FINGERS, 'thumb'], FORWARD = [0, 0, 1];
const DEFAULTS = {
  height: 1.62, headCount: 5.2, // metres, and height in heads: a real adult is about 7-7.5, a cartoon 5-5.5
  girth: 1, belly: 0, shoulders: 1, armThickness: 1, legThickness: 1, chest: 0, neck: 1,
  headWidth: 0.78, headDepth: 0.84, faceShape: 'oval', nose: 1, noseWidth: 1, noseTilt: 0, ears: 1,
  hair: { style: 'short' }, // short, bun, ponytail, bob, receding, topknot, none
  top: { sleeve: 0.62, length: 0.16, flare: 0.10, thickness: 0.016, collar: 'round', placket: true, pockets: 2, patches: [] },
  pants: { length: 0.72, looseness: 0.02, cuffs: true, patches: [] },
  shoes: 'sandals', // sandals, shoes, clogs
  accessories: [], // names from accessories.js, or { name, ...options }
};
// Ratios around 1; chinForward pushes the chin out. faceShape takes a name or { base, ...overrides }.
const FACE_SHAPES = {
  oval: { width: 1, forehead: 1, cheeks: 1, jaw: 1, chinWidth: 1, chinLength: 1, chinForward: 1 },
  round: { width: 1.08, forehead: 1, cheeks: 1.05, jaw: 1.15, chinWidth: 1.35, chinLength: 0.80, chinForward: 0.9 },
  square: { width: 1.02, forehead: 1.02, cheeks: 0.99, jaw: 1.17, chinWidth: 1.65, chinLength: 0.98, chinForward: 1.1 },
  long: { width: 0.92, forehead: 1, cheeks: 0.98, jaw: 1.02, chinWidth: 1.05, chinLength: 1.16, chinForward: 1.1 },
  heart: { width: 1.04, forehead: 1.05, cheeks: 1.02, jaw: 0.88, chinWidth: 0.62, chinLength: 0.98, chinForward: 1 },
  vLine: { width: 0.97, forehead: 1, cheeks: 1, jaw: 0.87, chinWidth: 0.58, chinLength: 1.03, chinForward: 1 },
  fullCheeks: { width: 1.12, forehead: 0.96, cheeks: 1.10, jaw: 1.27, chinWidth: 1.60, chinLength: 0.84, chinForward: 0.9 },
};
// The head in horizontal slices from chin (0) to crown (0.965), in head heights: y, half width, front z, back z.
const HEAD_SLICES = [
  [0.000, 0.060, 0.276, 0.150], [0.030, 0.118, 0.330, 0.085], [0.075, 0.172, 0.341, 0.005], [0.125, 0.218, 0.330, -0.062], [0.185, 0.262, 0.345, -0.135],
  [0.245, 0.297, 0.350, -0.200], [0.330, 0.335, 0.357, -0.283], [0.440, 0.366, 0.347, -0.360], [0.560, 0.382, 0.366, -0.405],
  [0.650, 0.384, 0.366, -0.415], [0.760, 0.358, 0.338, -0.385], [0.860, 0.286, 0.262, -0.300], [0.930, 0.180, 0.160, -0.185], [0.965, 0.050, 0.045, -0.050]];
const oneOf = (table, name, what) => { if (!(name in table)) throw new Error(`${what} "${name}": chọn một trong ${Object.keys(table).join(', ')}`); return table[name]; };

function headShape(shape, hh, chinY, rx, rz) {
  const slices = HEAD_SLICES.map(([y, w, front, back]) => {
    const bell = (t, r) => exp(-(((y - t) / r) ** 2)); // soft influence around a height
    w *= (1 + (shape.chinWidth - 1) * bell(0.02, 0.085) + (shape.jaw - 1) * bell(0.19, 0.10) + (shape.cheeks - 1) * bell(0.36, 0.10) + (shape.forehead - 1) * bell(0.70, 0.13)) * rx / (0.384 * hh);
    front += 0.10 * (shape.chinForward - 1) * bell(0.03, 0.08); const depth = rz / (0.392 * hh);
    const level = y < 0.45 ? 0.45 - (0.45 - y) * (1 + 0.45 * (shape.chinLength - 1)) : y; // a longer chin stretches what is below the eyes
    return [chinY + level * hh, w * hh, front * depth * hh, back * depth * hh];
  });
  const at = S.pchip(slices), w = [0, 0, 0], y0 = slices[0][0], y1 = slices.at(-1)[0], n = 2.25; // a superellipse: the face a little flatter than round
  const R = max(...slices.map((s) => max(s[1], s[2], -s[3])));
  return S.field((x, y, z) => {
    at(y, w); const z0 = (w[1] + w[2]) / 2, dz = z - z0, q = (abs(x / w[0]) ** n + abs(dz / ((w[1] - w[2]) / 2)) ** n + 1e-12) ** (1 / n);
    return S.roundedCap(Math.sqrt(x * x + dz * dz) * (1 - 1 / max(q, 1e-3)), max(y0 - y, y - y1), 0.030 * hh) * 0.85;
  }, [-R, y0 - 0.002, min(...slices.map((s) => s[3]))], [R, y1 + 0.002, max(...slices.map((s) => s[2]))]);
}

// Arm and hand geometry shared by people and objects: joints, plus a finger's [root, direction, length, radius].
export function armJoints(k, shoulder, upperArm, forearm) {
  const a = 40 * Math.PI / 180, dir = vec(k * sin(a), -cos(a), 0);
  return { shoulder, elbow: along(shoulder, dir, upperArm), wrist: along(shoulder, dir, upperArm + forearm), dir, palm: vec(-k * cos(a), -sin(a), 0) };
}
export function addHandBones(bones, side, fingers) {
  for (const n of DIGITS) { const [root, dir, len] = fingers[n]; bones[`${side}_${n}`] = [`${side}_hand`, root]; bones[`${side}_${n}2`] = [`${side}_${n}`, along(root, dir, 0.52 * len)]; }
}
export function handWeights(side, fingers, segments, sigma) {
  const seg = { ...segments }; for (const n of DIGITS) { const [root, dir, len] = fingers[n]; seg[`${side}_${n}`] = [along(root, dir, 0.04 * len), along(root, dir, 0.50 * len)]; seg[`${side}_${n}2`] = [along(root, dir, 0.54 * len), along(root, dir, len)]; }
  return boneWeights(seg, [`${side}_twist`, `${side}_hand`, ...DIGITS.flatMap((n) => [`${side}_${n}`, `${side}_${n}2`])], sigma);
}

export function buildPerson(character) {
  const c = { ...DEFAULTS, ...character };
  for (const k of ['hair', 'top', 'pants']) c[k] = c[k] === null ? null : { ...DEFAULTS[k], ...character[k] };
  const { height: H, girth, belly, shoulders, top, pants } = c, hh = H / c.headCount, chinY = H - hh;
  const neckY = chinY - 0.040 * H, shoulderY = chinY - 0.106 * H, hipY = 0.485 * H, kneeY = 0.262 * H, ankleY = 0.046 * H, trunk = shoulderY - hipY;
  const levelY = (f) => (f > 0.485 ? hipY + (f - 0.485) * trunk / 0.217 : f * H); // a height on the 5.2-head model -> the real height, whatever the head size
  const footX = 0.056 * H * (0.8 + 0.2 * girth), shoulderX = 0.106 * H * shoulders * (0.9 + 0.1 * girth), upperArm = 0.158 * H, forearm = 0.142 * H, palm = 0.060 * H * (0.92 + 0.08 * c.armThickness);
  const parts = {}, part = (name, sdf, material, step, bind) => { parts[name] = { sdf, material, step, ...(typeof bind === 'string' ? { bone: bind } : { weights: bind }) }; };

  // ---- bones
  const bones = {
    hips: [null, vec(0, hipY + 0.15 * trunk, 0)], spine: ['hips', vec(0, hipY + 0.35 * trunk, 0)], spine2: ['spine', vec(0, hipY + 0.55 * trunk, 0)], chest: ['spine2', vec(0, hipY + 0.75 * trunk, 0)],
    neck: ['chest', vec(0, neckY, -0.006 * H)], head: ['neck', vec(0, chinY + 0.03 * hh, -0.004 * H)],
  }, arms = {}, fingers = {};
  for (const [s, k] of SIDES) {
    const a = arms[s] = armJoints(k, vec(k * shoulderX, shoulderY, 0), upperArm, forearm);
    bones[`${s}_clav`] = ['chest', vec(k * 0.018 * H, shoulderY + 0.012 * H, 0)]; bones[`${s}_upperarm`] = [`${s}_clav`, a.shoulder]; bones[`${s}_forearm`] = [`${s}_upperarm`, a.elbow];
    bones[`${s}_twist`] = [`${s}_forearm`, along(a.elbow, a.dir, 0.55 * forearm)]; bones[`${s}_hand`] = [`${s}_twist`, a.wrist];
    bones[`${s}_thigh`] = ['hips', vec(k * footX, hipY, 0)]; bones[`${s}_shin`] = [`${s}_thigh`, vec(k * footX, kneeY, 0.004 * H)]; bones[`${s}_foot`] = [`${s}_shin`, vec(k * footX, ankleY, -0.006 * H)]; bones[`${s}_toe`] = [`${s}_foot`, vec(k * footX, 0.016 * H, 0.058 * H)];
  }
  for (const [s] of SIDES) {
    const { wrist, dir, palm: inward } = arms[s];
    fingers[s] = Object.fromEntries(FINGERS.map((n, i) => [n, [along(along(wrist, dir, 0.93 * palm), FORWARD, (0.42 - 0.28 * i) * palm), unit(along(dir, FORWARD, 0.13 - 0.085 * i)), palm * [0.80, 0.88, 0.82, 0.64][i], palm * [0.145, 0.15, 0.142, 0.125][i]]]));
    fingers[s].thumb = [along(along(along(wrist, dir, 0.26 * palm), FORWARD, 0.36 * palm), inward, 0.05 * palm), unit(add(add(mul(dir, 0.62), mul(FORWARD, 0.70)), mul(inward, 0.28))), palm * 0.80, palm * 0.165];
    addHandBones(bones, s, fingers[s]);
  }
  const at = (b) => bones[b][1], segments = { hips: [vec(0, hipY, 0), at('spine')], spine: [at('spine'), at('spine2')], spine2: [at('spine2'), at('chest')], chest: [at('chest'), vec(0, shoulderY, 0)], neck: [at('neck'), at('head')], head: [at('head'), vec(0, H, 0)] };
  for (const [s] of SIDES) {
    const { shoulder, elbow, wrist, dir } = arms[s];
    Object.assign(segments, { [`${s}_clav`]: [at(`${s}_clav`), along(shoulder, dir, -0.012 * H)], [`${s}_upperarm`]: [shoulder, elbow], [`${s}_forearm`]: [elbow, at(`${s}_twist`)], [`${s}_twist`]: [at(`${s}_twist`), wrist], [`${s}_hand`]: [wrist, along(wrist, dir, palm)], [`${s}_thigh`]: [at(`${s}_thigh`), at(`${s}_shin`)], [`${s}_shin`]: [at(`${s}_shin`), at(`${s}_foot`)], [`${s}_foot`]: [at(`${s}_foot`), at(`${s}_toe`)], [`${s}_toe`]: [at(`${s}_toe`), along(at(`${s}_toe`), FORWARD, 0.04 * H)] });
  }
  const weights = (names, sigma) => boneWeights(segments, names, sigma);

  // ---- head and neck
  const face = typeof c.faceShape === 'string' ? { base: c.faceShape } : c.faceShape, shape = { ...oneOf(FACE_SHAPES, face.base || 'oval', 'faceShape'), ...face };
  const headRx = c.headWidth * shape.width * hh / 2, headRz = c.headDepth * hh / 2, skull = headShape(shape, hh, chinY, headRx, headRz);
  const earX = S.firstExit(skull, vec(0, chinY + 0.43 * hh, -0.045 * hh), [1, 0, 0], skull.hi[0] + 0.02, 400), noseZ = S.firstExit(skull, vec(0, chinY + 0.40 * hh, 0), FORWARD, skull.hi[2] + 0.03, 500), { nose } = c;
  let noseShape = S.roundCone(vec(0, chinY + 0.475 * hh, noseZ - 0.022 * hh), vec(0, chinY + (0.352 + 0.022 * c.noseTilt) * hh, noseZ + (0.012 + 0.030 * nose) * hh), 0.020 * hh, 0.034 * hh * (0.72 + 0.28 * nose));
  for (const k of [1, -1]) noseShape = S.smoothUnion(noseShape, S.ellipsoid(vec(k * 0.034 * hh * c.noseWidth, chinY + 0.340 * hh, noseZ + 0.012 * nose * hh), vec(0.021 * hh * c.noseWidth, 0.020 * hh, 0.028 * hh)), 0.020 * hh);
  let head = S.smoothUnion(skull, noseShape, 0.030 * hh);
  for (const k of [1, -1]) {
    const e = vec(k * (earX + 0.008 * hh), chinY + 0.43 * hh, -0.045 * hh), turn = [8, k * 22, k * -8];
    const ear = S.rotate(S.ellipsoid(e, vec(0.034 * hh, 0.104 * hh * c.ears, 0.066 * hh * c.ears)), turn, e), hollow = S.rotate(S.ellipsoid(add(e, vec(k * 0.034 * hh, 0.006 * hh, 0.012 * hh)), vec(0.020 * hh, 0.062 * hh, 0.034 * hh)), turn, e);
    head = S.smoothUnion(head, S.smoothDifference(ear, hollow, 0.014 * hh), 0.018 * hh);
  }
  part('head', head, 'faceSkin', hh / 78, 'head');
  const neckR = 0.034 * H * c.neck;
  part('neck', S.capsule(vec(0, shoulderY + 0.005 * H, -0.010 * H), vec(0, chinY + 0.12 * hh, -0.012 * H), neckR), 'skin', 0.006, weights(['chest', 'neck', 'head'], 0.03));

  // ---- bare arms (what the sleeves leave out) and hands
  const thick = c.armThickness, rShoulder = 0.0290 * H * thick, rElbow = 0.0225 * H * thick, rWrist = 0.0165 * H * thick, sleeve = top ? top.sleeve : 0;
  for (const [s] of SIDES) {
    const { shoulder, elbow, wrist, dir, palm: inward } = arms[s], from = sleeve < 0.05 ? 0 : max(0, sleeve - 0.16), t = max(0, 2 * from - 1);
    let arm = S.roundCone(along(elbow, dir, t * forearm), along(wrist, dir, -0.20 * palm), rElbow + (rWrist - rElbow) * t, rWrist);
    if (from < 0.5) arm = S.smoothUnion(S.roundCone(along(shoulder, dir, 2 * from * upperArm), elbow, rShoulder + (rElbow - rShoulder) * 2 * from, rElbow), arm, 0.012);
    part(`${s}_arm`, arm, 'skin', 0.0055, weights([`${s}_upperarm`, `${s}_forearm`, `${s}_twist`, `${s}_hand`], 0.014));
    const block = (half, r, d) => S.frame(S.roundBox([0, 0, 0], mul(half, palm), r * palm), along(wrist, dir, d * palm), dir, inward);
    let hand = block([0.56, 0.185, 0.50], 0.17, 0.50);
    for (const n of DIGITS) {
      const [root, h, len, r] = fingers[s][n], middle = along(root, h, 0.52 * len);
      hand = S.smoothUnion(hand, S.roundCone(along(root, h, -0.18 * palm), middle, r * (n === 'thumb' ? 1.12 : 1), r * 0.98), 0.045 * palm);
      hand = S.smoothUnion(hand, S.roundCone(middle, along(root, h, len - r), r * 0.98, r * 0.86), 0.045 * palm);
    }
    hand = S.smoothUnion(hand, S.roundCone(along(wrist, dir, -0.52 * palm), along(wrist, dir, 0.10 * palm), rWrist * 1.04, rWrist), 0.20 * palm); // wrist
    hand = S.smoothUnion(hand, block([0.16, 0.17, 0.33], 0.15, 0.16), 0.20 * palm); // heel of the hand
    part(`${s}_hand`, hand, 'skin', palm / 26, handWeights(s, fingers[s], { [`${s}_hand`]: [along(wrist, dir, 0.10 * palm), along(wrist, dir, 0.80 * palm)], [`${s}_twist`]: [along(wrist, dir, -0.9 * palm), along(wrist, dir, -0.10 * palm)] }, 0.0085));
  }

  // ---- legs and shoes
  const rThigh = 0.046 * H * c.legThickness, rKnee = 0.033 * H * c.legThickness, rAnkle = 0.0215 * H * c.legThickness;
  for (const [s, k] of SIDES) {
    const x = k * footX, hip = vec(x, hipY, 0), knee = vec(x, kneeY, 0.004 * H), ankle = vec(x, ankleY, -0.006 * H), from = max(0, (pants ? pants.length : 0) - 0.12), t = max(0, 2 * from - 1);
    let leg = S.roundCone(mix(knee, ankle, t), ankle, rKnee + (rAnkle - rKnee) * t, rAnkle);
    if (from < 0.5) leg = S.smoothUnion(S.roundCone(mix(hip, knee, 2 * from), knee, rThigh + (rKnee - rThigh) * 2 * from, rKnee), leg, 0.02);
    if (t < 0.3) leg = S.smoothUnion(leg, S.ellipsoid(add(mix(knee, ankle, 0.32), vec(0, 0, -0.006 * H)), vec(rKnee * 0.96, 0.07 * H, rKnee)), 0.02); // calf
    part(`${s}_leg`, leg, 'skin', 0.0065, weights([`${s}_thigh`, `${s}_shin`, `${s}_foot`], 0.016));
    const wf = weights([`${s}_foot`, `${s}_toe`], 0.012);
    let foot = S.smoothUnion(S.ellipsoid(vec(x, 0.030 * H, -0.012 * H), vec(0.0245 * H, 0.026 * H, 0.030 * H)), S.ellipsoid(vec(x + k * 0.004 * H, 0.0225 * H, 0.050 * H), vec(0.030 * H, 0.0165 * H, 0.052 * H)), 0.03 * H);
    foot = S.smoothUnion(foot, S.capsule(vec(x, 0.03 * H, -0.006 * H), ankle, rAnkle), 0.012 * H);
    if (c.shoes === 'sandals') {
      for (let i = 0; i < 5; i++) foot = S.smoothUnion(foot, S.ellipsoid(vec(x + k * (-0.017 + 0.0092 * i) * H, 0.018 * H, (0.098 - 0.0045 * i) * H), vec(i ? 0.0068 * H : 0.0092 * H, 0.0095 * H, 0.013 * H)), 0.006 * H); // toes
      part(`${s}_foot`, foot, 'skin', 0.0048, wf);
      const outline = S.smoothUnion(S.ellipsoid(vec(x, 0, -0.012 * H), vec(0.031 * H, 0.05, 0.036 * H)), S.ellipsoid(vec(x + k * 0.004 * H, 0, 0.056 * H), vec(0.037 * H, 0.05, 0.062 * H)), 0.03 * H);
      part(`${s}_sole`, S.intersection(outline, S.roundBox(vec(x, 0.0055 * H, 0.03 * H), vec(0.06 * H, 0.0055 * H, 0.14 * H), 0.004)), 'shoe', 0.0042, wf);
      part(`${s}_strap`, S.layer(foot, 0.0055, S.box(vec(x, 0.05 * H, 0.052 * H), vec(0.06 * H, 0.05 * H, 0.0155 * H))), 'shoe', 0.0036, wf);
    } else {
      const shoe = S.intersection(S.smoothUnion(S.offset(foot, 0.006), S.ellipsoid(vec(x + k * 0.003 * H, 0.026 * H, 0.066 * H), vec(0.034 * H, 0.025 * H, 0.046 * H)), 0.02 * H), S.box(vec(x, 0.034 * H, 0.03 * H), vec(0.1 * H, 0.030 * H, 0.2 * H)));
      part(`${s}_shoe`, shoe, 'shoe', 0.0048, wf);
      part(`${s}_sole`, S.intersection(S.offset(shoe, 0.005), S.box(vec(x, 0.005 * H, 0.03 * H), vec(0.1 * H, 0.0062 * H, 0.2 * H))), 'sole', 0.0042, wf);
    }
  }

  // ---- trunk: the same sections serve the bare body, the top and the hand collision table
  const seatY = hipY - 0.045 * H;
  function trunkShape(thickness, bottom, flare, topY) {
    const r = (f) => f * H * girth + thickness, b = H * belly, bz = 0.050 * b;
    let rows = [
      [seatY, r(0.088) + flare * 0.35 * H + 0.024 * b, r(0.070) + flare * 0.30 * H + 0.056 * b, bz * 0.85], [hipY + 0.10 * trunk, r(0.092) + 0.030 * b, r(0.071) + 0.074 * b, bz * 1.20],
      [hipY + 0.33 * trunk, r(0.082) + 0.030 * b, r(0.063) + 0.070 * b, bz * 1.15], [hipY + 0.60 * trunk, r(0.085) + 0.010 * b, r(0.065) + 0.028 * b, bz * 0.60],
      [hipY + 0.80 * trunk, r(0.090), r(0.063) + 0.006 * b + 0.010 * H * c.chest, bz * 0.15 + 0.008 * H * c.chest], [shoulderY - 0.006 * H, r(0.088) * shoulders, r(0.052), -0.004 * H],
      [shoulderY + 0.032 * H, r(0.054) * shoulders, r(0.038), -0.008 * H], [neckY + 0.012 * H, 0.036 * H * c.neck + thickness, 0.034 * H * c.neck + thickness, -0.010 * H],
    ].filter((row) => row[0] <= topY);
    if (bottom < seatY - 1e-4) {
      const n = Math.floor((seatY - bottom) / (0.09 * H)) + 1, [y1, rx1, rz1, z1] = rows[0], skirt = [];
      for (let i = n; i > 0; i--) { const t = i / n; skirt.push([y1 + (bottom - y1) * t, rx1 + flare * H * t * 0.7, rz1 + flare * H * t * 0.75 - 0.010 * b * t, z1 * (1 - 0.45 * t)]); }
      rows = [...skirt, ...rows];
    }
    return S.lathe(rows.sort((p, q) => p[0] - q[0]), 0.006 + thickness * 0.2);
  }

  // ---- pants
  let pantsShape = null;
  if (pants) {
    const { looseness, length: len } = pants;
    pantsShape = S.lathe([[hipY - 0.05 * H, 0.090 * H * girth, 0.070 * H * girth + 0.01 * H * belly, 0], [0.525 * H, 0.0915 * H * girth, 0.069 * H * girth + 0.03 * H * belly, 0.02 * H * belly], [0.56 * H, 0.082 * H * girth + 0.02 * H * belly, 0.062 * H * girth + 0.06 * H * belly, 0.05 * H * belly]]);
    for (const [s, k] of SIDES) {
      const x = k * footX, hip = vec(x, hipY - 0.01 * H, 0), knee = vec(x, kneeY, 0.004 * H), ankle = vec(x, ankleY, -0.006 * H), r0 = rThigh + 0.008 + looseness * 0.4, r1 = rKnee + 0.010 + looseness * 0.7, r2 = rAnkle + 0.013 + looseness, u = min(1, 2 * len);
      let end = mix(hip, knee, u), dir = unit(sub(knee, hip)), leg = S.roundCone(hip, end, r0, r0 + (r1 - r0) * u);
      if (len > 0.5) { end = mix(knee, ankle, 2 * len - 1); dir = unit(sub(ankle, knee)); leg = S.smoothUnion(leg, S.roundCone(knee, end, r1, r1 + (r2 - r1) * (2 * len - 1)), 0.012); }
      pantsShape = S.smoothUnion(pantsShape, S.intersection(leg, S.plane(end, dir)), 0.022 * H);
      if (pants.cuffs) {
        const r = len > 0.5 ? r1 + (r2 - r1) * (2 * len - 1) : r0 + (r1 - r0) * 2 * len;
        part(`${s}_pants_cuff`, S.difference(S.cylinder(along(end, dir, -0.030 * H), along(end, dir, 0.004 * H), r + 0.007, 0.006), S.cylinder(along(end, dir, -0.004 * H), along(end, dir, 0.06 * H), r - 0.010, 0.002)), 'pantsTrim', 0.0052, weights([`${s}_thigh`, `${s}_shin`, `${s}_foot`], 0.016));
      }
    }
    const legs = SIDES.map(([s, k]) => [k, weights([`${s}_thigh`, `${s}_shin`], 0.016)]), w = [0, 0], bind = { bones: ['hips', 'l_thigh', 'l_shin', 'r_thigh', 'r_shin'], at(x, y, z, out) {
      const t = smoothstep((hipY + 0.012 * H - y) / (0.055 * H)); out[0] = 1 - t;
      legs.forEach(([k, leg], i) => { const side = clamp01(0.5 + k * x / (0.020 * H)); leg.at(x, y, z, w); out[1 + 2 * i] = w[0] * side * t; out[2 + 2 * i] = w[1] * side * t; });
    } };
    // a long top covers the knees: drop the hidden part of the pants so it cannot poke out when kneeling or sitting
    part('pants', top && top.length > 0.4 ? S.intersection(pantsShape, S.plane(vec(0, min(hipY, seatY - top.length * (hipY - 0.09 * H) + 0.065 * H), 0), [0, 1, 0])) : pantsShape, 'pants', 0.0078, bind);
    pantsShape = S.cached(pantsShape, 0.02);
    pants.patches.forEach(([side, u, material], i) => {
      const x = (side === 'l' ? 1 : -1) * footX, y = hipY + (ankleY - hipY) * u;
      part(`pants_patch${i}`, S.layer(pantsShape, 0.0045, S.rotate(S.roundBox(vec(x, y, 0.11), vec(0.027 * H, 0.027 * H, 0.11), 0.004), [0, 0, 6], vec(x, y, 0))), material, 0.0042, bind);
    });
  } else if (!top || top.length < 0.5) part('hips', trunkShape(0, seatY, 0, 0.56 * H), 'skin', 0.008, weights(['hips', 'spine'], 0.03));

  // ---- top
  let topShape = null, topWeights = null; const topBottom = top ? seatY - top.length * (hipY - 0.09 * H) : 0, collarTop = neckY + 0.013 * H;
  if (top) {
    const { thickness } = top, sleeveShapes = {}, sleeveR = 0.0395 * H * thick * (0.75 + 0.25 * girth) + thickness * 0.55, sleeveFlare = top.sleeveFlare || 0;
    // follows spine and collarbones; below the hips it splits between the thighs so the legs can push the hem. A soft belly bends softly.
    const spine = weights(['hips', 'spine', 'spine2', 'chest', 'l_clav', 'r_clav'], 0.026 + 0.022 * belly), split = (0.075 + (top.length > 0.4 ? 0.075 : 0)) * H;
    topWeights = { bones: [...spine.bones, 'l_thigh', 'r_thigh', 'l_shin', 'r_shin'], at(x, y, z, out) {
      spine.at(x, y, z, out); const t = abs(x) < 0.24 * H ? smoothstep((hipY + 0.030 * H - y) / (0.085 * H)) * 0.93 : 0, left = smoothstep(0.5 + x / split), g = smoothstep((kneeY + 0.045 * H - y) / (0.11 * H));
      for (let i = 0; i < 6; i++) out[i] *= 1 - t;
      out[6] = t * left * (1 - g); out[7] = t * (1 - left) * (1 - g); out[8] = t * left * g; out[9] = t * (1 - left) * g; keepFour(out, 10);
    } };
    const sleeveEnd = ({ shoulder, elbow, dir }) => (top.sleeve <= 0.5 ? along(shoulder, dir, top.sleeve * (upperArm + forearm)) : along(elbow, dir, (top.sleeve - 0.5) * 2 * forearm));
    topShape = trunkShape(thickness, topBottom, top.flare, collarTop);
    for (const [s, k] of SIDES) { // sleeves are parts of their own: melted into the body they would tear into spikes when an arm lifts
      const { shoulder, elbow, dir } = arms[s], end = sleeveEnd(arms[s]);
      let f = S.roundCone(along(shoulder, dir, -0.006 * H), along(shoulder, dir, min(top.sleeve, 0.5) * 2 * upperArm), sleeveR, sleeveR * 0.90);
      if (top.sleeve > 0.5) f = S.smoothUnion(f, S.roundCone(elbow, end, sleeveR * 0.90, sleeveR * (0.80 + sleeveFlare)), 0.01);
      sleeveShapes[s] = S.intersection(f, S.plane(end, dir));
      topShape = S.smoothUnion(topShape, S.roundCone(vec(k * 0.026 * H, neckY - 0.020 * H, -0.010 * H), sub(shoulder, vec(k * 0.008 * H, -0.003 * H, 0.002 * H)), 0.027 * H + thickness * 0.5, sleeveR * 0.95), 0.022 * H);
      part(`${s}_sleeve`, sleeveShapes[s], 'top', 0.0062, weights([`${s}_upperarm`, `${s}_forearm`, `${s}_twist`], 0.016));
    }
    if (pantsShape) topShape = S.smoothUnion(topShape, S.intersection(S.offset(pantsShape, 0.011), S.box(vec(0, topBottom + 0.5 * H, 0), vec(0.4 * H, 0.5 * H, 0.4 * H))), 0.03); // always outside the pants
    part('top', topShape, 'top', 0.0078, topWeights);
    topShape = S.cached(topShape, 0.02);
    const trim = (name, thickness_, region, material, step) => part(name, S.layer(topShape, thickness_, region), material, step, topWeights), depth = 0.4 * H;
    if (top.cuffs !== false && top.sleeve > 0.1) for (const [s] of SIDES) {
      const end = sleeveEnd(arms[s]), { dir } = arms[s], r = sleeveR * (top.sleeve <= 0.5 ? 0.93 : 0.88 + sleeveFlare);
      part(`${s}_sleeve_cuff`, S.difference(S.cylinder(along(end, dir, -0.024 * H), along(end, dir, 0.003 * H), r + 0.006, 0.005), S.cylinder(along(end, dir, -0.004 * H), along(end, dir, 0.05 * H), r - 0.012, 0.002)), 'topTrim', 0.005, weights([`${s}_upperarm`, `${s}_forearm`, `${s}_twist`], 0.014));
    }
    if (top.placket) {
      trim('placket', 0.0055, S.box(vec(0, (topBottom + shoulderY) / 2, depth / 2 + 0.02), vec(0.0095 * H, (shoulderY - topBottom) / 2 + 0.006 * H, depth / 2)), 'topTrim', 0.0036);
      const count = top.buttons ?? 4, high = shoulderY - 0.035 * H, low = hipY - 0.01 * H, pegs = Array.from({ length: count }, (_, i) => { const y = high - i * (high - low) / max(1, count - 1); return S.cylinder(vec(0, y, 0.01), vec(0, y, depth), 0.0062 * H); });
      if (count) trim('buttons', 0.0115, S.union(...pegs), 'button', 0.003);
    }
    for (let i = 0; i < top.pockets; i++) {
      const x = (i ? -1 : 1) * 0.052 * H * girth;
      trim(`pocket${i}`, 0.005, S.roundBox(vec(x, hipY + 0.006 * H, depth / 2 + 0.01), vec(0.026 * H, 0.028 * H, depth / 2), 0.006), 'top', 0.0042);
      trim(`pocket_flap${i}`, 0.0075, S.roundBox(vec(x, hipY + 0.032 * H, depth / 2 + 0.01), vec(0.028 * H, 0.006 * H, depth / 2), 0.003), 'topTrim', 0.0038);
    }
    if (top.hemTrim) trim('hem_trim', 0.0045, S.box(vec(0, topBottom + 0.010 * H, 0), vec(0.5 * H, 0.0095 * H, 0.5 * H)), 'trim', 0.005);
    top.patches.forEach(([x, y, side, r, material], i) => { // [x, height, 1 front | -1 back, half size, material]
      const p = vec(x * H, levelY(y), side * (depth / 2 + 0.01)); trim(`patch${i}`, 0.0045, S.rotate(S.roundBox(p, vec(r * H, r * 0.92 * H, depth / 2), 0.004), [0, 0, i % 2 ? -7 : 7], vec(p[0], p[1], 0)), material, 0.0042);
    });
    (top.medallions || []).forEach(([x, y, side, r, material], i) => { // brocade coins: a ring around a square
      const p = (z) => vec(x * H, levelY(y), side * z), square = (k, d) => S.box(p(depth / 2), vec(r * k * H, r * k * H, d));
      trim(`medallion${i}`, 0.0035, S.union(S.difference(S.cylinder(p(0.01), p(depth), r * H), S.cylinder(p(0), p(depth * 1.1), r * 0.76 * H)), S.difference(square(0.42, depth / 2), square(0.2, depth / 2 + 0.05))), material, 0.0032);
    });
    if (top.sleevePatches) for (const [s] of SIDES) part(`${s}_sleeve_patch`, S.layer(sleeveShapes[s], 0.006, S.cylinder(along(arms[s].shoulder, arms[s].dir, 0.60 * upperArm), along(arms[s].shoulder, arms[s].dir, 0.86 * upperArm), 0.075 * H)), 'patch3', 0.0045, weights([`${s}_upperarm`, `${s}_forearm`], 0.016));
    const y = neckY + 0.006 * H;
    if (top.collar === 'standing') part('collar', S.difference(S.lathe([[y - 0.012 * H, 0.049 * H, 0.046 * H, -0.008 * H], [y + 0.018 * H, 0.043 * H, 0.041 * H, -0.010 * H]], 0.004), S.capsule(vec(0, y - 0.1, -0.010 * H), vec(0, y + 0.2, -0.010 * H), neckR + 0.004)), 'topTrim', 0.0045, weights(['chest', 'neck'], 0.03));
    else if (top.collar === 'folded') trim('collar', 0.007, S.difference(S.sphere(0.062 * H, vec(0, neckY - 0.004 * H, 0.006 * H)), S.box(vec(0, neckY - 0.05 * H, 0.06 * H), vec(0.007 * H, 0.05 * H, 0.06 * H))), 'topTrim', 0.004);
  }

  const ctx = { part, bones, segments, weights, H, hh, chinY, headRx, headRz, skull, neckY, shoulderY, hipY, trunk, girth, top: topShape, topWeights, topBottom };
  if (c.hair && c.hair.style !== 'none') addHair(ctx, c.hair);
  for (const a of c.accessories) { const [name, options] = typeof a === 'string' ? [a, {}] : [a.name, a]; oneOf(ACCESSORIES, name, 'accessories')(ctx, options); }

  // ---- tables the engine uses to keep hands outside the body and the head: [y, half width, front, back]
  const solid = trunkShape(top ? top.thickness : 0, top ? topBottom : seatY, top ? top.flare : 0, collarTop), reach = (y, dir) => S.firstExit(solid, vec(0, y, 0), dir, 0.45 * H, 400);
  const bodySections = linspace(solid.lo[1] + 0.004, shoulderY + 0.004 * H, 26).map((y) => [y, reach(y, [1, 0, 0]), reach(y, FORWARD) + (c.accessories.length ? 0.006 : 0), reach(y, [0, 0, -1])].map(round4));
  const headFields = ['head', 'hair', 'turban', 'headband', 'fedora'].filter((n) => parts[n]).map((n) => parts[n].sdf);
  const headReach = (y, x, dir) => { for (let i = 299; i >= 0; i--) { const t = 0.9 * hh * i / 299; if (headFields.some((f) => f(x + dir[0] * t, y, dir[2] * t) < 0)) return max(t, 0.01); } return 0.01; };
  const crown = headFields.length > 2 ? max(...headFields.filter((_, i) => i !== 1).map((f) => f.hi[1])) : chinY + hh;
  const headSections = linspace(chinY + 0.01 * hh, crown, 26).map((y) => [y, headReach(y, 0, [1, 0, 0]), headReach(y, 0.10 * hh, FORWARD), headReach(y, 0, [0, 0, -1])].map(round4));
  // hanging parts that swing: [stiffness, damping, gravity, clearance from the body]
  const SPRINGS = { scarf1: [70, 7.5, 0.25, 0.012], scarf2: [46, 5.5, 0.45, 0.013], card: [60, 5, 0.6, 0.010], hair1: [85, 7, 0.15, 0.01], hair2: [50, 5, 0.35, 0.01], sash1: [55, 5.5, 0.6, 0.012], sash2: [62, 5.5, 0.6, 0.014], beard1: [110, 9, 0.35, 0.006] };
  const springs = Object.entries(SPRINGS).filter(([b]) => bones[b]).map(([bone, [stiffness, damping, gravity, clearance]]) => ({ bone, from: segments[bone][0], to: segments[bone][1], stiffness, damping, gravity, clearance }));
  const shown = character.headOnly ? Object.fromEntries(Object.entries(parts).filter(([n]) => ['head', 'neck', 'hair', 'bun', 'ponytail'].includes(n))) : parts;
  return { spec: { name: c.id, bones, parts: shown }, meta: { levels: [0, hipY / H, shoulderY / H, chinY / H, 1], height: H, headHeight: hh, chinY, headRx, faceCenter: [0, chinY + 0.50 * hh, 0], footX, palmLength: palm, belly, bodySections, headSections, springs } };
}

// Hair: a cap that is the skull itself inflated, so it fits any face, plus locks, all cut along the hairline.
function addHair({ part, bones, segments, hh, chinY, headRx: rx, headRz: rz, skull }, hair) {
  const { style } = hair, thickness = (hair.thickness ?? 0.036) * hh, cap = S.offset(skull, thickness), bangs = hair.bangs ?? 6;
  const frontY = chinY + (hair.hairline ?? 0.74) * hh, napeY = chinY + oneOf({ short: 0.20, receding: 0.24, bob: -0.02, bun: 0.16, ponytail: 0.16, topknot: 0.02 }, style, 'hair.style') * hh, sideY = chinY + (style === 'bob' ? 0 : 0.50) * hh;
  const jag = bangs > 0 && style !== 'topknot' ? 0.022 * hh : 0, teeth = style === 'bob' ? 14 : 9;
  const above = S.field((x, y, z) => { // high in front, down behind the ears to the nape
    const a0 = Math.atan2(abs(x), z + 0.02 * hh), a = smoothstep((a0 - 0.95) / 0.42), b = smoothstep((a0 - 1.75) / 0.35); let line = frontY + (sideY - frontY) * a;
    if (hair.middlePart) line += 0.075 * hh * exp(-((a0 / 0.42) ** 2)) - 0.10 * hh * clamp01(a0 / 0.95) ** 2 * (1 - a); // rises at the parting, sweeps down to the temples
    line += (napeY - line) * b; return (line + jag * abs(sin(a0 * teeth)) - y) * 0.75;
  }, cap.lo.map((v) => v - 0.1), cap.hi.map((v) => v + 0.1));
  let f = S.intersection(cap, above);
  if (style === 'bob') f = S.smoothUnion(f, S.intersection(S.ellipsoid(vec(0, chinY + 0.38 * hh, -0.07 * hh), vec(rx * 1.16, 0.44 * hh, rz * 1.05)), above), 0.05 * hh);
  const locks = [], random = randomFrom(hair.seed ?? 3), uniform = (a, b) => a + (b - a) * random();
  if (['short', 'ponytail', 'bun', 'bob'].includes(style)) for (let i = 0; i < bangs; i++) { // flat locks over the forehead, swept to one side
    const deg = Math.PI / 180, a = (-54 + 108 * (i + 0.5) / bangs + uniform(-3, 3)) * deg, end = a + (hair.bangSweep ?? 13) * deg, mid = (a + end) / 2, drop = (hair.bangLength ?? 0.115) * hh * uniform(0.7, 1.25);
    const root = vec(sin(a) * (rx - 0.035 * hh), frontY + 0.13 * hh, cos(a) * (rz - 0.035 * hh) - 0.026 * hh), m = vec(sin(mid) * (rx + thickness * 0.1), frontY + 0.02 * hh, cos(mid) * (rz + thickness * 0.1) - 0.022 * hh), tip = vec(sin(end) * (rx + thickness * 0.35), frontY - drop, cos(end) * (rz + thickness * 0.55) - 0.012 * hh);
    locks.push(S.smoothUnion(S.roundCone(root, m, 0.085 * hh, 0.058 * hh), S.roundCone(m, tip, 0.058 * hh, 0.006 * hh), 0.02 * hh));
  }
  if (style === 'short') for (const [x, z, h, n] of [[-0.10, 0.10, 0.13, -0.05], [0.07, 0.06, 0.15, 0.05], [-0.02, -0.08, 0.13, 0.02], [0.14, -0.08, 0.09, 0.07], [-0.16, -0.06, 0.08, -0.07]]) { // crown locks leaning back
    const root = vec(x * hh, chinY + 0.93 * hh, z * hh); locks.push(S.roundCone(root, add(root, vec(n * hh, h * hh, -0.10 * hh)), 0.075 * hh, 0.010 * hh));
  }
  if (hair.sideLocks) for (const k of [1, -1]) { // two locks in front of the ears
    const root = vec(k * (rx * 0.97 + thickness * 0.2), chinY + 0.62 * hh, 0.10 * hh), tip = vec(k * rx * 0.95, chinY + (0.60 - 0.42 * hair.sideLocks) * hh, 0.13 * hh), m = add(mix(root, tip, 0.5), vec(k * 0.022 * hh, 0, 0));
    locks.push(S.smoothUnion(S.roundCone(root, m, 0.036 * hh, 0.024 * hh), S.roundCone(m, tip, 0.024 * hh, 0.004 * hh), 0.015 * hh));
  }
  for (const l of locks) f = S.smoothUnion(f, l, 0.030 * hh);
  part('hair', f, 'hair', hh / 62, 'head');
  if (style === 'ponytail') {
    const root = vec(0, chinY + 0.70 * hh, -rz - 0.02 * hh), len = hair.tailLength ?? 1, mid = add(root, vec(0, -0.20 * hh * len, -0.17 * hh)), tip = add(root, vec(0, -0.62 * hh * len, -0.12 * hh));
    bones.hair1 = ['head', root]; bones.hair2 = ['hair1', mid]; segments.hair1 = [root, mid]; segments.hair2 = [mid, tip];
    part('ponytail', S.smoothUnion(S.roundCone(add(root, vec(0, 0, 0.03 * hh)), mid, 0.062 * hh, 0.098 * hh), S.roundCone(mid, tip, 0.098 * hh, 0.016 * hh), 0.02 * hh), 'hair', hh / 50, boneWeights(segments, ['hair1', 'hair2'], 0.02));
  } else if (style === 'bun' || style === 'topknot') part('bun', S.ellipsoid(style === 'topknot' ? vec(0, chinY + 1.03 * hh, -0.02 * hh) : vec(0, chinY + 0.66 * hh, -rz - 0.06 * hh), vec(0.13 * hh, 0.12 * hh, 0.12 * hh)), 'hair', hh / 55, 'head');
}
const randomFrom = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
