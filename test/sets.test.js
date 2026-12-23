import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSet, setNames } from '../engine/sets.js';

test('3D sets have clean geometry and keep the acting area empty', () => {
  for (const name of setNames) {
    const meshes = buildSet(name).group.children.filter((m) => m.geometry?.attributes.sway);
    assert.ok(meshes.length, name);
    for (const m of meshes) {
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
        assert.ok(Number.isFinite(x + y + z), name);
        assert.ok(!(Math.abs(x) < 1.5 && Math.abs(z) < 1 && y > 0.01 && y < 2), `${name}: vật cản ở ${x}, ${y}, ${z}`);
      }
    }
  }
  assert.throws(() => buildSet('no-such-set'), /no-such-set/);
});
