// Accessories: name -> (ctx, options), adding parts (and a spare bone when the thing swings). ctx comes from person.js.
// Whatever is worn on the body sits a small gap away from the top, so it does not sink in when the figure moves.
import * as S from './sdf.js';
import { boneWeights } from './build.js';
const { vec, add, sub, along, mix, unit, length } = S, { max, min, abs } = Math, clamp01 = (v) => min(1, max(0, v));
const needTop = (ctx, what) => { if (!ctx.top) throw new Error(`phụ kiện ${what} cần có áo ("top")`); };
const FORWARD = [0, 0, 1], BACK = [0, 0, -1];
const topFront = (ctx, x, y, reach, n) => S.firstExit(ctx.top, vec(x, y, 0), FORWARD, reach, n);
const bar = (a, b, half, r, extra = 0) => S.frame(S.roundBox([0, 0, 0], vec(length(sub(b, a)) / 2 + extra, half[0], half[1]), r), mix(a, b, 0.5), sub(b, a), [1, 0, 0]);

function checkeredScarf(ctx) { // two loops, a knot on the left, two tails on their own bones
  needTop(ctx, 'checkeredScarf'); const { part, bones, segments, weights, H, neckY: y } = ctx;
  part('scarf', S.lathe([[y - 0.022 * H, 0.060 * H, 0.056 * H, -0.004 * H], [y - 0.006 * H, 0.064 * H, 0.060 * H, -0.004 * H], [y + 0.013 * H, 0.057 * H, 0.054 * H, -0.006 * H], [y + 0.027 * H, 0.052 * H, 0.050 * H, -0.008 * H]], 0.008), 'scarf', 0.0062, weights(['chest', 'neck'], 0.05));
  const knot = vec(0.034 * H, y - 0.014 * H, 0.062 * H), hang = (x, down) => vec(x * H, y - down * H, (topFront(ctx, x * H, y - down * H, 0.30 * H, 200) || 0.1 * H) + 0.013 * H);
  part('scarf_knot', S.ellipsoid(knot, vec(0.017 * H, 0.015 * H, 0.014 * H)), 'scarf', 0.0045, 'chest');
  const a = add(knot, vec(0.002 * H, -0.006 * H, 0.004 * H)), b = hang(0.040, 0.085), c = hang(0.046, 0.165);
  bones.scarf1 = ['chest', a]; bones.scarf2 = ['scarf1', b]; segments.scarf1 = [a, b]; segments.scarf2 = [b, c];
  part('scarf_tail', S.smoothUnion(bar(a, b, [0.019 * H, 0.0055], 0.005, 0.004), bar(b, c, [0.0225 * H, 0.0055], 0.005, 0.004), 0.008), 'scarf', 0.0045, boneWeights(segments, ['scarf1', 'scarf2'], 0.014));
}

function conicalHat(ctx) { // worn on the back
  needTop(ctx, 'conicalHat'); const { part, H, shoulderY } = ctx, y = shoulderY - 0.075 * H, z = -S.firstExit(ctx.top, vec(0, y, 0), BACK, 0.35 * H, 240) - 0.030 * H, R = 0.150 * H, tall = 0.105 * H, thick = 0.0045, L = Math.hypot(R, tall);
  const cone = S.field((x, h, d) => { const r = Math.sqrt(x * x + d * d), out = (r * tall + h * R - R * tall) / L, inside = (r * tall + (h + 2.4 * thick) * R - R * tall) / L; return max(out, -inside, -h) - 0.0022; }, [-R - 0.01, -0.01, -R - 0.01], [R + 0.01, tall + 0.01, R + 0.01]);
  const set = (f) => S.frame(f, vec(0, y, z), [1, 0, 0], [0, 0.16, -1]), ring = (t, r) => S.torus(vec(0, tall * (1 - t) + 0.001, 0), R * t, r);
  part('hat', set(cone), 'hat', 0.0062, 'chest'); part('hat_rings', set(S.union(ring(1, 0.0042), ring(0.66, 0.0026), ring(0.36, 0.0026))), 'hatRim', 0.0036, 'chest');
}

function idCard(ctx) { // a lanyard around the neck and a card that swings
  needTop(ctx, 'idCard'); const { part, bones, segments, H, shoulderY, neckY } = ctx, x = -0.022 * H, y = shoulderY - 0.105 * H, z = topFront(ctx, x, y, 0.35 * H, 240) + 0.012 * H, c = vec(x, y, z), hook = vec(x, y + 0.034 * H, z);
  bones.card = ['chest', hook]; segments.card = [hook, c]; const plate = (name, dx, dy, dz, half, r, material, step) => part(name, S.roundBox(add(c, vec(dx * H, dy * H, dz)), vec(half[0] * H, half[1] * H, half[2]), r), material, step, 'card');
  plate('card', 0, 0, 0, [0.0185, 0.025, 0.0028], 0.0026, 'card', 0.0028); plate('card_header', 0, 0.0175, 0.0012, [0.0186, 0.0068, 0.0030], 0.0024, 'lanyard', 0.0028); plate('card_photo', -0.0075, -0.004, 0.0014, [0.0068, 0.0092, 0.0028], 0.0020, 'skin', 0.0024);
  for (let i = 0; i < 2; i++) plate(`card_line${i}`, 0.0075, 0.001 - 0.0085 * i, 0.0014, [0.0065, 0.0016, 0.0026], 0.0014, 'ink', 0.0018);
  const strap = (k) => { const p = vec(k * 0.052 * H, neckY, 0), q = vec(x, hook[1], 0), d = unit(sub(q, p)); return S.frame(S.box([0, 0, 0], vec(length(sub(q, p)) / 2 + 0.004, 0.0042 * H, 0.30)), add(mix(p, q, 0.5), vec(0, 0, 0.30)), d, vec(-d[1], d[0], 0)); };
  part('lanyard', S.layer(ctx.top, 0.0055, S.union(strap(1), strap(-1))), 'lanyard', 0.0036, ctx.topWeights);
}

function turban({ part, hh, chinY, headRx, headRz }) { // several folds, flat on top
  const folds = [0, 1, 2, 3].map((i) => { const r = 1.10 - 0.022 * i; return S.place(S.ellipseRing(headRx * r, headRz * r, 0.041 * hh), vec(0, chinY + (0.735 + 0.062 * i) * hh, -0.02 * hh), [-7, 0, 0]); });
  part('turban', folds.reduce((f, g) => S.smoothUnion(f, g, 0.010 * hh)), 'headwrap', hh / 60, 'head');
}
function velvetHeadband({ part, hh, chinY, headRx, headRz }) { part('headband', S.place(S.ellipseRing(headRx * 1.03, headRz * 1.05, 0.062 * hh), vec(0, chinY + 0.79 * hh, -0.03 * hh), [-17, 0, 0]), 'headwrap', hh / 55, 'head'); }

function sash(ctx, { width = 0.021 }) { // from the right shoulder to the left hip
  needTop(ctx, 'sash'); const { H } = ctx, a = vec(-0.066 * H, ctx.shoulderY + 0.045 * H, 0), b = vec(0.175 * H * max(1, ctx.girth), ctx.hipY - 0.010 * H, 0), d = unit(sub(b, a));
  ctx.part('sash', S.layer(ctx.top, 0.009, S.frame(S.box([0, 0, 0], vec(length(sub(b, a)) / 2 + 0.012 * H, width * H, 0.5 * H)), mix(a, b, 0.5), d, vec(-d[1], d[0], 0))), 'sash', 0.0042, ctx.topWeights);
}

function waistSash(ctx) { // silk belt with two tails in front on the left
  needTop(ctx, 'waistSash'); const { part, H } = ctx, y = ctx.hipY + 0.30 * ctx.trunk;
  part('waist_sash', S.layer(ctx.top, 0.008, S.box(vec(0, y, 0), vec(0.5 * H, 0.017 * H, 0.5 * H))), 'waistSash', 0.0055, ctx.topWeights);
  [[0.030, 0.17], [0.052, 0.13]].forEach(([x, len], i) => {
    const z = (h) => topFront(ctx, x * H, h, 0.3 * H, 240) + (0.014 + 0.006 * i) * H, a = vec(x * H, y, z(y)), b = vec((x + 0.006) * H, y - len * H, z(y - 0.05 * H) + 0.010 * H), bone = `sash${i + 1}`;
    ctx.bones[bone] = ['hips', a]; ctx.segments[bone] = [a, b]; part(`waist_sash_tail${i}`, bar(a, b, [0.0125 * H, 0.0045], 0.004), i ? 'waistSashAlt' : 'waistSash', 0.0042, bone);
  });
}

function mustache({ part, hh, chinY, headRz: rz }, { goatee = true }) {
  const half = (k) => { const m = vec(k * 0.085 * hh, chinY + 0.300 * hh, rz * 0.87); return S.smoothUnion(S.roundCone(vec(k * 0.012 * hh, chinY + 0.315 * hh, rz * 0.905), m, 0.021 * hh, 0.024 * hh), S.roundCone(m, vec(k * 0.165 * hh, chinY + 0.350 * hh, rz * 0.79), 0.024 * hh, 0.005 * hh), 0.01 * hh); };
  part('mustache', S.union(half(1), half(-1)), 'beard', hh / 85, 'head');
  if (goatee) part('goatee', S.roundCone(vec(0, chinY + 0.055 * hh, rz * 0.66), vec(0, chinY - 0.075 * hh, rz * 0.70), 0.036 * hh, 0.007 * hh), 'beard', hh / 80, 'head');
}

function longBeard(ctx) { // a wise old man's beard, on its own bone
  const { part, bones, segments, hh, chinY, headRz: rz } = ctx, a = vec(0, chinY + 0.10 * hh, rz * 0.66), b = vec(0, chinY - 0.55 * hh, rz * 0.92);
  bones.beard1 = ['head', a]; segments.beard1 = [a, b];
  part('beard', S.smoothUnion(S.ellipsoid(vec(0, chinY + 0.11 * hh, rz * 0.62), vec(0.20 * hh, 0.13 * hh, 0.13 * hh)), S.roundCone(a, b, 0.13 * hh, 0.015 * hh), 0.06 * hh), 'beard', hh / 60, boneWeights(segments, ['head', 'beard1'], 0.03));
  mustache(ctx, { goatee: false });
}

function glasses({ part, hh, chinY, headRx: rx, headRz: rz }) {
  const lens = (k) => { const c = vec(k * 0.165 * hh, chinY + 0.465 * hh, rz * 0.98); return S.union(S.rotate(S.torus(c, 0.098 * hh, 0.0095 * hh, FORWARD), [0, k * 14, 0], c), S.capsule(add(c, vec(k * 0.10 * hh, 0.012 * hh, -0.02 * hh)), vec(k * rx * 1.02, chinY + 0.47 * hh, -0.02 * hh), 0.0085 * hh)); };
  part('glasses', S.union(lens(1), lens(-1), S.capsule(vec(-0.068 * hh, chinY + 0.475 * hh, rz), vec(0.068 * hh, chinY + 0.475 * hh, rz), 0.0085 * hh)), 'ink', hh / 110, 'head');
}

function fourPanelDress(ctx) { // two flaps open in front over a bodice and a skirt, edged with trim. Goes with waistSash.
  needTop(ctx, 'fourPanelDress'); const { part, H } = ctx, waist = ctx.hipY + 0.30 * ctx.trunk, bottom = ctx.topBottom, high = ctx.shoulderY + 0.030 * H;
  const region = (edge, upper) => S.field((x, y, z) => {
    let d = abs(x) - (0.010 + 0.040 * clamp01((y - waist) / (high - waist)) ** 0.85 + 0.050 * clamp01((waist - y) / (waist - bottom))) * H; if (edge) d = abs(d + 0.001 * H) - 0.0062 * H;
    return max(d * 0.92, 0.01 - z, upper ? waist - y : y - waist);
  }, vec(-0.075 * H, upper ? waist : bottom - 0.01, 0.01), vec(0.075 * H, upper ? high + 0.05 * H : waist, 0.4 * H));
  for (const [name, upper] of [['bodice', true], ['skirt', false]]) { part(name, S.layer(ctx.top, 0.0050, region(false, upper)), name, 0.0036, ctx.topWeights); part(`${name}_trim`, S.layer(ctx.top, 0.0085, region(true, upper)), 'topTrim', 0.0036, ctx.topWeights); }
}

function fedora({ part, hh, chinY, headRx: rx, headRz: rz }) { // felt hat pulled low over the brow, dented on top
  const at = vec(0, chinY + 0.785 * hh, -0.03 * hh), tilt = [7, 0, 0], set = (f) => S.place(f, at, tilt), tall = 0.40 * hh;
  const crown = S.lathe([[-0.02 * hh, rx * 1.13, rz * 1.13, 0], [0.12 * hh, rx * 1.10, rz * 1.12, 0], [0.28 * hh, rx * 0.98, rz * 1.04, 0], [tall, rx * 0.80, rz * 0.92, 0]], 0.05 * hh);
  const brim = S.lathe([[-0.030 * hh, rx * 1.62, rz * 1.58, 0.02 * hh], [0.012 * hh, rx * 1.66, rz * 1.62, 0.02 * hh]], 0.018 * hh);
  part('fedora', set(S.smoothUnion(S.smoothDifference(crown, S.ellipsoid(vec(0, tall + 0.05 * hh, 0), vec(0.10 * hh, 0.12 * hh, rz * 0.95)), 0.05 * hh), brim, 0.03 * hh)), 'hat', hh / 62, 'head');
  part('fedora_band', set(S.difference(S.lathe([[0.02 * hh, rx * 1.15, rz * 1.155, 0], [0.115 * hh, rx * 1.125, rz * 1.145, 0]], 0.012 * hh), S.lathe([[-0.05 * hh, rx * 1.05, rz * 1.05, 0], [0.2 * hh, rx * 1.05, rz * 1.05, 0]], 0.01 * hh))), 'hatRim', hh / 80, 'head');
}

function necktie(ctx) { // a knot at the collar and a blade lying on the shirt
  needTop(ctx, 'necktie'); const { part, H, shoulderY, neckY, hipY, trunk } = ctx, low = hipY + 0.22 * trunk, high = neckY - 0.012 * H;
  const blade = S.field((x, y, z) => max((abs(x) - (0.007 + 0.013 * clamp01((high - y) / (high - low))) * H) * 0.9, 0.01 - z, low + abs(x) * 0.8 - y, y - high), vec(-0.03 * H, low, 0.01), vec(0.03 * H, high, 0.4 * H));
  part('necktie', S.layer(ctx.top, 0.0075, blade), 'necktie', 0.0036, ctx.topWeights); part('necktie_knot', S.ellipsoid(vec(0, high - 0.004 * H, topFront(ctx, 0, high - 0.012 * H, 0.3 * H, 200) + 0.004 * H), vec(0.0135 * H, 0.0120 * H, 0.0100 * H)), 'necktie', 0.0036, 'chest');
}

export const ACCESSORIES = { checkeredScarf, conicalHat, idCard, turban, velvetHeadband, sash, waistSash, mustache, longBeard, glasses, fourPanelDress, fedora, necktie };
