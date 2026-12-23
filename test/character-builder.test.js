import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildModel } from '../engine/character-builder/build.js';
import { badEdges, extract } from '../engine/character-builder/mesh.js';
import { buildObject } from '../engine/character-builder/object.js';
import { capsule, pchip, smoothUnion, sphere } from '../engine/character-builder/sdf.js';
import { ROOT, readJson } from '../tools/paths.js';

test('pchip matches scipy', () => {
  const at = pchip([[0, 0], [1, 1], [2, 1.5], [4, 0.5]]);
  const out = [0];
  for (const [t, expected] of [[0.5, 0.572917], [1.5, 1.333333], [3, 1.291667]]) {
    at(t, out);
    assert.ok(Math.abs(out[0] - expected) < 1e-6, `${t}: ${out[0]} thay vì ${expected}`);
  }
});

test('extracted mesh is closed and lies on the surface', () => {
  const field = smoothUnion(sphere(0.1), capsule([0, 0, 0], [0.2, 0.1, 0], 0.04), 0.03);
  const { verts, faces } = extract(field, 0.01);
  assert.equal(badEdges(faces), 0);
  for (let i = 0; i < verts.length; i += 3) assert.ok(Math.abs(field(verts[i], verts[i + 1], verts[i + 2])) < 5e-4);
});

test('a library character builds into closed parts with normalized weights', () => {
  const model = buildModel(buildObject(readJson(`${ROOT}/characters/objects/bamboo-segment.json`)).spec);
  assert.ok(model.parts.length > 3);
  for (const { name, faces, skinWeight } of model.parts) {
    assert.equal(badEdges(faces), 0, `${name} hở lưới`);
    for (let i = 0; i < skinWeight.length; i += 4) {
      const sum = skinWeight[i] + skinWeight[i + 1] + skinWeight[i + 2] + skinWeight[i + 3];
      assert.ok(Math.abs(sum - 1) < 1e-5, `${name}: tổng trọng số ${sum}`);
    }
  }
});
