// Meshes from distance fields: surface nets with one vertex per surface piece in a cell, then every vertex pulled onto the
// true surface by Newton steps. Every edge lies on exactly two faces, so the mesh is closed; winding is counter-clockwise
// from outside. Ported from moodreel/model3d/mesh.py (MIT, see vendor/moodreel).
const corner = (o) => o[0] + 2 * o[1] + 4 * o[2];
// The 12 edges of a cell: edge 4a + ob + 2oc runs along axis a, offset ob and oc along the next two axes.
const EDGES = [0, 1, 2].flatMap((a) => [0, 1].flatMap((oc) => [0, 1].map((ob) => { const lo = [0, 0, 0]; lo[(a + 1) % 3] = ob; lo[(a + 2) % 3] = oc; const hi = [...lo]; hi[a] = 1; return [a, corner(lo), corner(hi)]; })));
// For each inside/outside pattern of a cell's corners: which surface piece each crossed edge belongs to (-1: not crossed).
const PIECE = new Int8Array(256 * 12).fill(-1), PIECES = new Uint8Array(256);
{
  const byCorners = new Map(EDGES.map(([, p, q], i) => [p < q ? p * 8 + q : q * 8 + p, i])), edgeOf = (p, q) => byCorners.get(p < q ? p * 8 + q : q * 8 + p);
  const rings = [0, 1, 2].flatMap((a) => [0, 1].map((side) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([ob, oc]) => { const v = [0, 0, 0]; v[a] = side; v[(a + 1) % 3] = ob; v[(a + 2) % 3] = oc; return corner(v); })));
  for (let code = 0; code < 256; code++) {
    const inside = (k) => code >> k & 1, root = new Map(); EDGES.forEach(([, p, q], i) => { if (inside(p) !== inside(q)) root.set(i, i); });
    const top = (i) => { while (root.get(i) !== i) i = root.get(i); return i; }, tie = (i, j) => root.set(top(i), top(j));
    for (const ring of rings) {
      const s = ring.map((c, k) => edgeOf(c, ring[(k + 1) % 4])), hit = s.filter((e) => root.has(e));
      if (hit.length === 2) tie(...hit);
      else if (hit.length === 4) { if (inside(ring[0])) { tie(s[3], s[0]); tie(s[1], s[2]); } else { tie(s[0], s[1]); tie(s[2], s[3]); } } // diagonal corners inside: cut each one off
    }
    const names = new Map(); for (const i of root.keys()) { const t = top(i); if (!names.has(t)) names.set(t, names.size); PIECE[code * 12 + i] = names.get(t); } PIECES[code] = names.size;
  }
}

// Edges that do not lie on exactly two faces. 0 means the mesh is closed.
export function badEdges(faces) {
  const keys = new Float64Array(faces.length); let n = 0; for (const v of faces) if (v >= n) n = v + 1;
  for (let i = 0; i < faces.length; i++) { const a = faces[i], b = faces[i % 3 === 2 ? i - 2 : i + 1]; keys[i] = a < b ? a * n + b : b * n + a; }
  keys.sort(); let bad = 0; for (let i = 0; i < keys.length;) { let j = i; while (j < keys.length && keys[j] === keys[i]) j++; if (j - i !== 2) bad++; i = j; } return bad;
}

const H = 1e-3; // gradient probe, in grid steps
function gradient(f, x, y, z, h, g) { g[0] = (f(x + h, y, z) - f(x - h, y, z)) / (2 * h); g[1] = (f(x, y + h, z) - f(x, y - h, z)) / (2 * h); g[2] = (f(x, y, z + h) - f(x, y, z - h)) / (2 * h); }

// Newton steps onto f = 0, each capped at half a cell, never ending more than 1.5 cells from the start.
function project(f, V, step) {
  const g = [0, 0, 0], h = step * H;
  for (let i = 0; i < V.length; i += 3) {
    const sx = V[i], sy = V[i + 1], sz = V[i + 2]; let x = sx, y = sy, z = sz;
    for (let it = 0; it < 8; it++) {
      const d = f(x, y, z); if (Math.abs(d) <= 1e-8) break;
      gradient(f, x, y, z, h, g); const gg = Math.max(g[0] * g[0] + g[1] * g[1] + g[2] * g[2], 1e-12), len = Math.abs(d) / Math.sqrt(gg), k = d / gg * Math.min(1, 0.5 * step / Math.max(len, 1e-30));
      const mx = x - g[0] * k - sx, my = y - g[1] * k - sy, mz = z - g[2] * k - sz, c = Math.min(1, 1.5 * step / Math.max(Math.sqrt(mx * mx + my * my + mz * mz), 1e-30));
      x = sx + mx * c; y = sy + my * c; z = sz + mz * c;
    }
    V[i] = x; V[i + 1] = y; V[i + 2] = z;
  }
}

function nets(f, lo, step, n) {
  const [nx, ny, nz] = n, row = ny * nz, F = new Float64Array(nx * row), stride = [row, nz, 1], cornerAt = Array.from({ length: 8 }, (_, b) => (b & 1) * row + (b >> 1 & 1) * nz + (b >> 2 & 1));
  for (let i = 0, at = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++, at++) {
    const v = f(lo[0] + step * i, lo[1] + step * j, lo[2] + step * k), rim = i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1;
    F[at] = v === 0 || (rim && v < 1e-12) ? 1e-12 : v; // the outer layer counts as outside, so the surface always closes
  }
  // one vertex per surface piece in a cell, at the mean of the piece's edge crossings
  const first = new Int32Array(nx * row).fill(-1), kind = new Uint8Array(nx * row), pts = [], sum = new Float64Array(12), hits = new Uint8Array(4);
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    const at = i * row + j * nz + k; let code = 0; for (let b = 0; b < 8; b++) if (F[at + cornerAt[b]] < 0) code |= 1 << b; if (code === 0 || code === 255) continue;
    first[at] = pts.length / 3; kind[at] = code; sum.fill(0); hits.fill(0);
    for (let e = 0; e < 12; e++) {
      const piece = PIECE[code * 12 + e]; if (piece < 0) continue; const [a, p, q] = EDGES[e], f0 = F[at + cornerAt[p]], f1 = F[at + cornerAt[q]], o = piece * 3;
      sum[o] += i + (p & 1); sum[o + 1] += j + (p >> 1 & 1); sum[o + 2] += k + (p >> 2 & 1); sum[o + a] += f0 / (f0 - f1); hits[piece]++;
    }
    for (let p = 0; p < PIECES[code]; p++) for (let a = 0; a < 3; a++) pts.push(lo[a] + step * sum[p * 3 + a] / hits[p]);
  }
  const verts = Float64Array.from(pts); project(f, verts, step);
  // one quad per crossed grid edge through the four cells around it, split across its shorter diagonal
  const faces = [], dist = (p, q) => (verts[p * 3] - verts[q * 3]) ** 2 + (verts[p * 3 + 1] - verts[q * 3 + 1]) ** 2 + (verts[p * 3 + 2] - verts[q * 3 + 2]) ** 2;
  for (let a = 0; a < 3; a++) {
    const sa = stride[a], sb = stride[(a + 1) % 3], sc = stride[(a + 2) % 3], N = [nx, ny, nz]; N[a]--;
    for (let i = 0; i < N[0]; i++) for (let j = 0; j < N[1]; j++) for (let k = 0; k < N[2]; k++) {
      const at = i * row + j * nz + k, out = F[at] < 0; if (out === F[at + sa] < 0) continue;
      const v = (db, dc) => { const c = at - db * sb - dc * sc; return first[c] + PIECE[kind[c] * 12 + 4 * a + db + 2 * dc]; }, ring = [v(1, 1), v(0, 1), v(0, 0), v(1, 0)], [p, q, r, s] = out ? ring : ring.reverse();
      if (dist(p, r) <= dist(q, s)) faces.push(p, q, r, p, r, s); else faces.push(p, q, s, q, r, s);
    }
  }
  return { verts, faces };
}

function normalsOf(f, verts, faces, step) {
  const N = new Float64Array(verts.length), g = [0, 0, 0]; let around = null;
  for (let i = 0; i < verts.length; i += 3) {
    gradient(f, verts[i], verts[i + 1], verts[i + 2], step * H, g); let len = Math.hypot(...g);
    if (len < 1e-9) { around ||= faceNormals(verts, faces); for (let a = 0; a < 3; a++) g[a] = around[i + a]; len = Math.hypot(...g); } // no gradient in a crease's exact middle
    for (let a = 0; a < 3; a++) N[i + a] = g[a] / Math.max(len, 1e-30);
  }
  return N;
}
function faceNormals(V, faces) {
  const N = new Float64Array(V.length);
  for (let t = 0; t < faces.length; t += 3) {
    const [a, b, c] = [faces[t] * 3, faces[t + 1] * 3, faces[t + 2] * 3], u = [0, 1, 2].map((k) => V[b + k] - V[a + k]), w = [0, 1, 2].map((k) => V[c + k] - V[a + k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v + k] += n[k];
  }
  return N;
}

// The surface of field f, sampled every `step` metres: { verts, normals, faces } as flat arrays.
export function extract(f, step) {
  const lo = f.lo.map((v) => v - 2 * step), hi = f.hi.map((v) => v + 2 * step); let best = null;
  for (let attempt = 0; attempt < 4; attempt++) { // a surface folded inside one cell: shift the grid a little and sample again
    const from = lo.map((v, i) => v - [0.37, 0.61, 0.23][i] * attempt * step), n = hi.map((v, i) => Math.max(3, Math.ceil((v - from[i]) / step - 1e-9) + 1)), m = nets(f, from, step, n);
    m.bad = badEdges(m.faces); if (!best || m.bad < best.bad) best = m; if (!m.bad) break;
  }
  return { ...best, normals: normalsOf(f, best.verts, best.faces, step) };
}
