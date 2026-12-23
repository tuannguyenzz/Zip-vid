import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Performer } from '../engine/acting.js';
import { COMIC, REST, blendComic, comicFace, joltAt } from '../engine/face-comic.js';

test('every comic face uses known fields and settles exactly on its target', () => {
  for (const name in COMIC) {
    for (const field in COMIC[name]) assert.ok(field in REST, `${name}.${field}`);
    const face = comicFace(name);
    assert.deepEqual(blendComic(comicFace('neutral'), face, 0.45), face);
    assert.equal(joltAt(face.jolt, 0.7), 0);
  }
  assert.throws(() => comicFace('no-such-face'), /no-such-face/);
});

test('comic head opens toward the camera in profile, never when seen from behind', () => {
  const make = (extra) => new Performer({ x: 0, z: 0, huong: 90, H: 1.6, pha: 0, viec: [], thoai: [], mat0: 'neutral', huong_may: 0, ...extra });
  const headYaw = (p) => { const s = p.poseAt(1); return s.dau.xoay + s.lung.xoay; };
  const plain = headYaw(make({ comic: false }));
  assert.ok(Math.abs(headYaw(make({ comic: true })) - (plain - 40)) < 1e-6);
  assert.equal(headYaw(make({ comic: true, huong_may: -90 })), plain);
  assert.equal(headYaw(make({ comic: true, huong_may: 90 })), plain);
});
