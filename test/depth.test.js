import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blow, coc, gust } from '../engine/depth.js';

test('focus stays on the actor: only what is behind gets blurred, close-ups most of all', () => {
  assert.equal(coc(2, 2), 0); assert.equal(coc(1, 4), 0);
  assert.ok(coc(6, 2) > 3 * coc(10, 6)); assert.ok(coc(60, 6) <= 1);
});

test('wind gusts travel across the stage, never stop and never explode', () => {
  for (let t = 0; t < 60; t += 0.1) for (const x of [-8, 0, 8]) { assert.ok(gust(t, x) > 0.1 && gust(t, x) <= 1); assert.ok(Math.abs(blow(t, x, 1)) < 1.7); }
  assert.notEqual(gust(3, -8), gust(3, 8));
});
