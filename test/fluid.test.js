import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KERNELS, filterPose, rampProgress } from '../engine/fluid.js';
import { applyGesture, standPose } from '../engine/poses.js';

test('fluid filter keeps a still pose, anticipates before a move and settles after it', () => {
  for (const w of Object.values(KERNELS)) assert.ok(Math.abs(w.reduce((a, b) => a + b) - 1) < 1e-9);
  const still = standPose(), same = filterPose(() => standPose(), 1, 0);
  assert.ok(Math.abs(same.tayR.dua - still.tayR.dua) < 1e-9 && Math.abs(same.tayR.nam - still.tayR.nam) < 1e-9);
  const step = (t) => { const p = standPose(); p.lung.gap = t < 1 ? 0 : 10; return p; }, bend = (t) => filterPose(step, t, 0).lung.gap;
  assert.ok(bend(0.9) < -0.2, 'lấy đà ngược chiều');
  assert.ok(bend(1.15) > 10.2, 'vượt quá đích rồi về');
  assert.equal(+bend(2).toFixed(6), 10);
});

test('fluid hands never jump when a gesture hands them a target point', () => {
  const pose = (t) => applyGesture(standPose(), 'scratchHead', t - 1, 2), at = (t) => filterPose(pose, t, 0).tayR;
  for (let t = 0.7; t < 3.4; t += 1 / 60) { const [a, b] = [at(t), at(t + 1 / 60)]; assert.ok(Math.abs(a.kt - b.kt) < 0.2 && a.kt >= 0 && a.kt <= 1); }
});

test('walks speed up and slow down but still cover the whole distance', () => {
  const at = (x) => rampProgress(x, 3, 0.4), speed = (x) => (at(x + 0.01) - at(x)) / 0.01;
  assert.equal(at(0), 0); assert.equal(at(3), 1);
  assert.ok(speed(0) < speed(0.2) && speed(0.2) < speed(1) && speed(2.8) < speed(1.5));
  assert.ok(Math.abs(at(0.4) - (0.4 / 2.6) / 2) < 1e-9);
});
