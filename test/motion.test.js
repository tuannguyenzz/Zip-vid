import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMotion, applyGesture, standPose, walk } from '../engine/poses.js';
import idle from '../assets/motions/idle-talking.json' with { type: 'json' };

const biggestStep = (at, times) => {
  let worst = 0;
  for (let i = 1; i < times.length; i++) {
    const [a, b] = [at(times[i - 1]), at(times[i])];
    worst = Math.max(worst, Math.hypot(...a.map((v, j) => v - b[j])));
  }
  return worst;
};

test('motion clip loops without a jump and hands stay on their own elbow side', () => {
  addMotion('idle-talking', idle);
  const length = (idle.frames.length - 1) / idle.fps, times = Array.from({ length: 24 }, (_, i) => length - 0.5 + i / 24);
  const wrist = (t) => applyGesture(standPose(), 'idle-talking', t, 20).tayR.toi;
  assert.ok(biggestStep(wrist, times) < 0.03);
  for (const f of idle.frames) for (const arm of [f.tayL, f.tayR]) assert.ok(arm.khuyu[0] > 0);
});

test('natural walk keeps the planted foot moving at one speed and extends the hip', () => {
  const stride = 0.175, foot = (p) => walk(p, { natural: 1, stride }).chanL.z, expected = (2 * stride) / 0.62 / 100;
  for (let p = 0.12; p < 0.3; p += 0.01) assert.ok(Math.abs(foot(p) - foot(p + 0.01) - expected) < 1e-6);
  assert.ok(Math.min(...Array.from({ length: 100 }, (_, i) => foot(i / 100))) < -0.14);
});
