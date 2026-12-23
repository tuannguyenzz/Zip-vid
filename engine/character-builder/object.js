// A thing with a face, arms and legs (a bamboo segment, a gift box, a bell...), from characters/objects/*.json. It has the
// same skeleton as a person, so every gesture, expression and lip movement works. The face is painted on the body itself.
import * as S from './sdf.js';
import { boneWeights } from './build.js';
import { DIGITS, FINGERS, FORWARD, SIDES, addHandBones, armJoints, handWeights, linspace, round4 } from './person.js';
const { vec, add, mul, along, unit } = S;

const DEFAULTS = { shape: 'bambooSegment', height: 0.95, girth: 1, legHeight: 0.20, bodyProfile: null, faceRange: [0.33, 1.00], trim: true };
// [share of the body's height from the bottom, half width, half depth], in figure heights
const SHAPES = {
  bambooSegment: [[0, .150, .150], [.05, .162, .162], [.12, .150, .150], [.5, .147, .147], [.88, .150, .150], [.95, .164, .164], [1, .152, .152]],
  box: [[0, .200, .165], [.04, .215, .180], [.96, .215, .180], [1, .200, .165]],
  ball: [[0, .060, .060], [.08, .150, .150], [.25, .235, .225], [.5, .275, .262], [.75, .235, .225], [.92, .150, .150], [1, .060, .060]],
  bell: [[0, .235, .235], [.06, .245, .245], [.16, .205, .205], [.45, .172, .172], [.75, .155, .155], [.92, .110, .110], [1, .050, .050]],
  bottle: [[0, .135, .135], [.05, .150, .150], [.60, .150, .150], [.78, .085, .085], [.88, .058, .058], [1, .060, .060]],
};

export function buildObject(character) {
  const c = { ...DEFAULTS, ...character }, { height: H, girth, shape } = c, profile = c.bodyProfile || SHAPES[shape];
  if (!profile) throw new Error(`shape "${shape}": chọn một trong ${Object.keys(SHAPES).join(', ')} hoặc tự cho "bodyProfile"`);
  const y0 = c.legHeight * H, person = y0 / 0.485, L = H - y0, rx = profile[1][1] * H * girth, rz = profile[1][2] * H * girth; // person: the height of someone with these legs
  const body = shape === 'box' ? S.roundBox(vec(0, y0 + L / 2, 0), vec(rx, L / 2, rz), 0.05 * H) : S.lathe(profile.map(([a, w, d]) => [y0 + a * L, w * H * girth, d * H * girth, 0]), 0.022 * H);
  const reach = (y, dir = [1, 0, 0]) => S.firstExit(body, vec(0, y, 0), dir, 0.5 * H, 500), parts = {}, part = (name, sdf, material, step, bind) => { parts[name] = { sdf, material, step, ...(typeof bind === 'string' ? { bone: bind } : { weights: bind }) }; };
  const armY = y0 + 0.30 * L, armX = reach(armY) + 0.012 * H, chinY = c.faceRange[0] * H, hh = (c.faceRange[1] - c.faceRange[0]) * H, faceR = reach(chinY + 0.45 * hh), palm = 0.084 * H, footX = Math.max(0.050 * H, 0.42 * reach(y0 + 0.06 * L)), kneeY = 0.262 * person, ankleY = 0.046 * person;

  const up = (f) => vec(0, y0 + f * L, 0), bones = { hips: [null, up(0.04)], spine: ['hips', up(0.16)], spine2: ['spine', up(0.28)], chest: ['spine2', up(0.38)], neck: ['chest', up(0.50)], head: ['neck', up(0.58)] }, at = (b) => bones[b][1], spine = boneWeights({ hips: [vec(0, y0, 0), up(0.16)], spine: [up(0.16), up(0.28)], spine2: [up(0.28), up(0.38)], chest: [up(0.38), up(0.50)], neck: [up(0.50), up(0.58)], head: [up(0.58), vec(0, H, 0)] }, Object.keys(bones), 0.05 * H);
  part('head', body, 'faceSkin', 0.0072, spine);

  if (c.trim && shape === 'bambooSegment') { // two node rings, the pale tube mouth, a leafy twig
    [0.075, 0.925].forEach((f, i) => part(`ring${i}`, S.torus(vec(0, y0 + f * L, 0), reach(y0 + f * L) + 0.001, 0.0085 * H), 'trim', 0.0045, spine));
    part('rim', S.cylinder(vec(0, H - 0.012 * H, 0), vec(0, H + 0.006 * H, 0), 0.118 * H * girth, 0.004), 'inner', 0.005, 'head');
    const root = vec(0.10 * H * girth, H - 0.03 * H, 0), stem = vec(0.05 * H, 0.13 * H, 0); part('twig', S.roundCone(root, add(root, stem), 0.010 * H, 0.006 * H), 'trim', 0.004, 'head');
    part('leaves', S.union(...[[0.55, 15], [1, 62], [1, -8]].map(([k, deg]) => { const a = deg * Math.PI / 180, d = vec(Math.sin(a), Math.cos(a), 0); return S.frame(S.ellipsoid([0, 0, 0], vec(0.075 * H, 0.0060 * H, 0.022 * H)), along(along(root, stem, k), d, 0.070 * H), d, FORWARD); })), 'leaf', 0.0042, 'head');
  }
  if (c.trim && shape === 'box') { // ribbon and bow
    part('ribbon', S.layer(body, 0.005, S.box(vec(0, H, 0), vec(0.5 * H, 0.10 * H, 0.030 * H))), 'sash', 0.0045, spine);
    const loop = (k) => S.rotate(S.torus(vec(k * 0.055 * H, H + 0.040 * H, 0), 0.040 * H, 0.013 * H, FORWARD), [0, 0, k * 25], vec(0, H, 0)); part('bow', S.union(loop(1), loop(-1), S.ellipsoid(vec(0, H + 0.015 * H, 0), vec(0.024 * H, 0.022 * H, 0.022 * H))), 'sash', 0.0045, 'head');
  }
  if (c.trim && shape === 'bell') { part('handle', S.torus(vec(0, H + 0.030 * H, 0), 0.040 * H, 0.013 * H, FORWARD), 'trim', 0.0045, 'head'); part('mouth_rim', S.torus(vec(0, y0 + 0.05 * L, 0), reach(y0 + 0.05 * L), 0.012 * H), 'trim', 0.005, spine); }

  for (const [s, k] of SIDES) {
    const { shoulder, elbow, wrist, dir, palm: inward } = armJoints(k, vec(k * armX, armY, 0), 0.195 * H, 0.185 * H), x = k * footX, r = 0.0150 * H;
    Object.assign(bones, { [`${s}_clav`]: ['spine2', add(shoulder, vec(-k * 0.02 * H, 0, 0))], [`${s}_upperarm`]: [`${s}_clav`, shoulder], [`${s}_forearm`]: [`${s}_upperarm`, elbow], [`${s}_twist`]: [`${s}_forearm`, along(elbow, dir, 0.55 * 0.185 * H)], [`${s}_hand`]: [`${s}_twist`, wrist], [`${s}_thigh`]: ['hips', vec(x, y0, 0)], [`${s}_shin`]: [`${s}_thigh`, vec(x, kneeY, 0.004 * person)], [`${s}_foot`]: [`${s}_shin`, vec(x, ankleY, -0.006 * person)], [`${s}_toe`]: [`${s}_foot`, vec(x, 0.016 * person, 0.058 * person)] });
    const fingers = Object.fromEntries(FINGERS.map((n, i) => [n, [along(along(wrist, dir, 0.80 * palm), FORWARD, (0.42 - 0.28 * i) * palm), unit(along(dir, FORWARD, 0.13 - 0.085 * i)), palm * [.66, .72, .66, .54][i], palm * .165]]));
    fingers.thumb = [along(along(wrist, dir, 0.26 * palm), FORWARD, 0.36 * palm), unit(add(add(mul(dir, 0.62), mul(FORWARD, 0.70)), mul(inward, 0.28))), palm * .70, palm * .18]; addHandBones(bones, s, fingers);
    const twist = at(`${s}_twist`), seg = { [`${s}_upperarm`]: [shoulder, elbow], [`${s}_forearm`]: [elbow, twist], [`${s}_twist`]: [twist, along(wrist, dir, -0.1 * palm)], [`${s}_hand`]: [along(wrist, dir, 0.1 * palm), along(wrist, dir, 0.8 * palm)] };
    part(`${s}_arm`, S.capsule(add(shoulder, vec(-k * 0.022 * H, 0, 0)), along(wrist, dir, 0.05 * palm), r), 'limb', 0.0045, boneWeights(seg, [`${s}_upperarm`, `${s}_forearm`, `${s}_twist`], 0.018));
    let hand = S.frame(S.roundBox([0, 0, 0], vec(0.50 * palm, 0.21 * palm, 0.50 * palm), 0.20 * palm), along(wrist, dir, 0.42 * palm), dir, inward);
    for (const n of DIGITS) { const [root, d, len, rn] = fingers[n]; hand = S.smoothUnion(hand, S.capsule(along(root, d, -0.2 * palm), along(root, d, len - rn), rn), 0.05 * palm); }
    part(`${s}_hand`, hand, 'glove', palm / 24, handWeights(s, fingers, seg, 0.0085));
    const foot = at(`${s}_foot`), toe = at(`${s}_toe`), leg = { [`${s}_thigh`]: [at(`${s}_thigh`), at(`${s}_shin`)], [`${s}_shin`]: [at(`${s}_shin`), foot], [`${s}_foot`]: [foot, toe], [`${s}_toe`]: [toe, along(toe, FORWARD, 0.04 * person)] };
    part(`${s}_leg`, S.capsule(vec(x, y0 + 0.03 * H, 0), foot, r * 1.08), 'limb', 0.0045, boneWeights(leg, [`${s}_thigh`, `${s}_shin`], 0.016));
    const shoe = S.smoothUnion(S.ellipsoid(vec(x, 0.040 * person, -0.010 * person), vec(0.052 * person, 0.045 * person, 0.050 * person)), S.ellipsoid(vec(x + k * 0.006 * person, 0.032 * person, 0.068 * person), vec(0.060 * person, 0.040 * person, 0.070 * person)), 0.03 * person);
    part(`${s}_shoe`, S.intersection(shoe, S.box(vec(x, 0.1 * person, 0), vec(0.3 * person, 0.1 * person, 0.3 * person))), 'shoe', 0.0045, boneWeights(leg, [`${s}_foot`, `${s}_toe`], 0.012));
  }
  const bodySections = linspace(y0 + 0.004, H - 0.004, 26).map((y) => [y, reach(y), reach(y, FORWARD), reach(y, [0, 0, -1])].map(round4));
  return { spec: { name: c.id, bones, parts }, meta: { isObject: true, levels: [0, c.legHeight, armY / H, c.faceRange[0] + 0.02, 1], height: H, bodyHeight: person, headHeight: hh, chinY, headRx: faceR, faceCenter: [0, chinY + 0.45 * hh, 0], footX, palmLength: palm, belly: 0, bodySections, springs: [] } };
}
