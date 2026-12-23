import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { Performer } from '../engine/acting.js';
import { addMotion } from '../engine/poses.js';
import { plantFeet } from '../tools/import-motion.js';

const clip = (name) => JSON.parse(fs.readFileSync(new URL(`../assets/motions/${name}.json`, import.meta.url)));

test('planted feet move back at one steady speed and swinging feet stay continuous', () => {
  const n = 40, foot = (shift) => Array.from({ length: n + 1 }, (_, i) => { const p = ((i + shift) % n) / n; return p < 0.6 ? { z: 0.15 - 0.5 * p + 0.01 * Math.sin(p * 20), lift: 0.003 } : { z: -0.15 + 0.75 * (p - 0.6), lift: 0.05 }; });
  const feet = { l: foot(0), r: foot(20) }, speed = plantFeet(feet, 40, true);
  assert.ok(Math.abs(speed - 0.5) < 0.12, `tốc độ ${speed}`);
  for (let i = 2; i < 20; i++) { assert.ok(Math.abs((feet.l[i].z - feet.l[i + 1].z) * 40 - speed) < 1e-9); assert.equal(feet.l[i].lift, 0); }
});

test('a curved walk starts and ends where asked and turns with the path', () => {
  for (const name of ['idle', 'walk', 'jog']) addMotion(name, clip(name));
  const p = new Performer({ ten: 'a', H: 1.7, x: 0, z: 0, huong: 90, rpg: true, fluid: true, mat0: 'neutral', thoai: [], pha: 0, viec: [{ t: 0, actor: 'a', action: 'walk', via: [[2, 0]], to: [2, 2] }] });
  const end = p.segments.at(-1).t1; assert.deepEqual(p.positionAt(0), [0, 0]);
  const [x, z] = p.positionAt(end); assert.ok(Math.hypot(x - 2, z - 2) < 1e-6);
  assert.ok(Math.abs(p.facingAt(end)) < 30, `hướng cuối ${p.facingAt(end)}`);
  let last = p.positionAt(0); for (let t = 0.02; t < end; t += 0.02) { const q = p.positionAt(t); assert.ok(Math.hypot(q[0] - last[0], q[1] - last[1]) < 0.04); last = q; }
});
