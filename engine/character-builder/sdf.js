// Signed distance fields: the shapes a character is carved from. A field is a function f(x, y, z) -> distance in metres,
// negative inside, carrying f.lo and f.hi, a box its surface lies in. Only the zero set and the gradient direction near it
// have to be right: the mesher (mesh.js) pulls every vertex onto the zero set.
// Ported from moodreel/model3d/sdf.py (MIT, see vendor/moodreel) to scalar JavaScript.
const { min, max, abs, sqrt, hypot } = Math;

// ---- vectors: plain [x, y, z]
export const vec = (x, y, z) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const along = (p, dir, k) => [p[0] + dir[0] * k, p[1] + dir[1] * k, p[2] + dir[2] * k];
export const mix = (a, b, t) => along(a, sub(b, a), t);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a) => sqrt(dot(a, a));
export const unit = (a) => mul(a, 1 / length(a));
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lower = (a, b) => a.map((v, i) => min(v, b[i])), upper = (a, b) => a.map((v, i) => max(v, b[i])), pad = (a, k) => a.map((v) => v + k);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const field = (fn, lo, hi) => Object.assign(fn, { lo, hi });

// ---- primitives
export function sphere(r, c = [0, 0, 0]) {
  const [cx, cy, cz] = c;
  return field((x, y, z) => sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - r, pad(c, -r), pad(c, r));
}

// The convex hull of the spheres (a, ra) and (b, rb): a limb that tapers.
export function roundCone(a, b, ra, rb) {
  const axis = sub(b, a), L = length(axis);
  if (L <= abs(ra - rb) + 1e-12) return ra >= rb ? sphere(ra, a) : sphere(rb, b); // one sphere swallows the other
  const [ax, ay, az] = a, [ux, uy, uz] = mul(axis, 1 / L), ny = (ra - rb) / L, nx = sqrt(max(0, 1 - ny * ny)), end = nx * L;
  return field((x, y, z) => {
    const rx = x - ax, ry = y - ay, rz = z - az, h = rx * ux + ry * uy + rz * uz, d2 = max(0, rx * rx + ry * ry + rz * rz - h * h), d = sqrt(d2), s = nx * h - ny * d;
    if (s < 0) return sqrt(d2 + h * h) - ra;
    if (s > end) return sqrt(d2 + (h - L) ** 2) - rb;
    return nx * d + ny * h - ra;
  }, lower(pad(a, -ra), pad(b, -rb)), upper(pad(a, ra), pad(b, rb)));
}
export const capsule = (a, b, r) => roundCone(a, b, r, r);

// Exact to first order at its surface, smooth and monotone further out.
export function ellipsoid(c, radii) {
  const [cx, cy, cz] = c, [a, b, d] = radii, a2 = a * a, b2 = b * b, d2 = d * d, inner = -min(a, b, d);
  return field((x, y, z) => {
    const px = x - cx, py = y - cy, pz = z - cz, k0 = sqrt(px * px / a2 + py * py / b2 + pz * pz / d2), k1 = sqrt((px / a2) ** 2 + (py / b2) ** 2 + (pz / d2) ** 2);
    return k1 > 1e-12 ? k0 * (k0 - 1) / k1 : inner;
  }, sub(c, radii), add(c, radii));
}

// A box with outer half-sizes `half` and edges rounded to radius r.
export function roundBox(c, half, r = 0) {
  const [cx, cy, cz] = c, [hx, hy, hz] = pad(half, -r);
  return field((x, y, z) => {
    const qx = abs(x - cx) - hx, qy = abs(y - cy) - hy, qz = abs(z - cz) - hz, ox = max(qx, 0), oy = max(qy, 0), oz = max(qz, 0);
    return sqrt(ox * ox + oy * oy + oz * oz) + min(max(qx, qy, qz), 0) - r;
  }, sub(c, half), add(c, half));
}
export const box = (c, half) => roundBox(c, half, 0);

export function cylinder(a, b, r, rounding = 0) {
  const L = length(sub(b, a)), u = mul(sub(b, a), 1 / L), [ux, uy, uz] = u, [mx, my, mz] = mix(a, b, 0.5), half = L / 2 - rounding, rad = r - rounding;
  const rim = u.map((v) => sqrt(clamp(1 - v * v, 0, 1)) * r);
  return field((x, y, z) => {
    const rx = x - mx, ry = y - my, rz = z - mz, h = rx * ux + ry * uy + rz * uz, dx = sqrt(max(0, rx * rx + ry * ry + rz * rz - h * h)) - rad, dy = abs(h) - half, ox = max(dx, 0), oy = max(dy, 0);
    return sqrt(ox * ox + oy * oy) + min(max(dx, dy), 0) - rounding;
  }, sub(lower(a, b), rim), add(upper(a, b), rim));
}

// A ring of tube radius r whose centre line is the circle of radius R about `axis` through c.
export function torus(c, R, r, axis = [0, 1, 0]) {
  const [cx, cy, cz] = c, n = unit(axis), [nx, ny, nz] = n, reach = n.map((v) => sqrt(clamp(1 - v * v, 0, 1)) * R + r);
  return field((x, y, z) => {
    const px = x - cx, py = y - cy, pz = z - cz, h = px * nx + py * ny + pz * nz, ring = sqrt(max(0, px * px + py * py + pz * pz - h * h)) - R;
    return sqrt(ring * ring + h * h) - r;
  }, sub(c, reach), add(c, reach));
}

// An elliptical ring about y with semi-axes a (x), b (z) and tube radius r.
export function ellipseRing(a, b, r) {
  return field((x, y, z) => {
    const q = hypot(x / a, z / b), g = hypot(x / (a * a), z / (b * b)), d = q > 1e-6 ? (q - 1) * q / max(g, 1e-9) : -min(a, b);
    return sqrt(d * d + y * y) - r;
  }, [-a - r, -r, -b - r], [a + r, r, b + r]);
}

// The half-space behind the plane through p; n points out of the solid. Unbounded: intersect it.
export function plane(p, normal) {
  const [nx, ny, nz] = unit(normal), k = dot(p, [nx, ny, nz]);
  return field((x, y, z) => x * nx + y * ny + z * nz - k, [-Infinity, -Infinity, -Infinity], [Infinity, Infinity, Infinity]);
}

// Monotone cubic interpolation (PCHIP, Fritsch-Carlson, the same as scipy's) of rows [t, v1, v2, ...] sorted by t.
// Returns at(t, out), which writes v1.. into out; t is clamped to the table.
export function pchip(rows) {
  const n = rows.length, m = rows[0].length - 1, T = rows.map((r) => r[0]), h = T.slice(1).map((t, i) => t - T[i]);
  const slopes = Array.from({ length: m }, (_, c) => {
    const v = rows.map((r) => r[c + 1]), s = h.map((hi, i) => (v[i + 1] - v[i]) / hi); if (n === 2) return [s[0], s[0]];
    const edge = (h0, h1, s0, s1) => { const d = ((2 * h0 + h1) * s0 - h0 * s1) / (h0 + h1); return Math.sign(d) !== Math.sign(s0) ? 0 : Math.sign(s0) !== Math.sign(s1) && abs(d) > 3 * abs(s0) ? 3 * s0 : d; };
    return v.map((_, k) => {
      if (k === 0) return edge(h[0], h[1], s[0], s[1]);
      if (k === n - 1) return edge(h[n - 2], h[n - 3], s[n - 2], s[n - 3]);
      if (s[k - 1] * s[k] <= 0) return 0;
      const w1 = 2 * h[k] + h[k - 1], w2 = h[k] + 2 * h[k - 1]; return (w1 + w2) / (w1 / s[k - 1] + w2 / s[k]);
    });
  });
  return (t, out) => {
    t = clamp(t, T[0], T[n - 1]); let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
    const H = h[i], u = (t - T[i]) / H, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * H, c = 3 * u2 - 2 * u3, d = (u3 - u2) * H;
    for (let k = 0; k < m; k++) out[k] = a * rows[i][k + 1] + b * slopes[k][i] + c * rows[i + 1][k + 1] + d * slopes[k][i + 1];
    return out;
  };
}

// Joins a side distance d and a cap distance h into one solid whose rim is rounded by r.
export function roundedCap(d, h, r) {
  const a = d + r, b = h + r, oa = max(a, 0), ob = max(b, 0);
  return min(max(a, b), 0) + sqrt(oa * oa + ob * ob) - r;
}

// A lathe with elliptical sections. profile = [[y, rx, rz, z0], ...] from the bottom up.
export function lathe(profile, rounding = 0.008) {
  const at = pchip(profile), y0 = profile[0][0], y1 = profile.at(-1)[0], w = [0, 0, 0], rx = max(...profile.map((p) => p[1]));
  return field((x, y, z) => {
    at(y, w); const a = w[0], b = w[1], pz = z - w[2], q = sqrt((x / a) ** 2 + (pz / b) ** 2), g = sqrt((x / (a * a)) ** 2 + (pz / (b * b)) ** 2);
    return roundedCap(q > 1e-6 ? (q - 1) * q / max(g, 1e-9) : -min(a, b), max(y - y1, y0 - y), rounding);
  }, [-rx, y0, min(...profile.map((p) => p[3] - p[2]))], [rx, y1, max(...profile.map((p) => p[3] + p[2]))]);
}

// ---- placement
// The rotation three.js builds from Euler(x, y, z, 'XYZ') in degrees, as rows.
function eulerRows([dx, dy, dz]) {
  const r = Math.PI / 180, [cx, sx, cy, sy, cz, sz] = [dx, dy, dz].flatMap((d) => [Math.cos(d * r), Math.sin(d * r)]);
  return [[cy * cz, -cy * sz, sy], [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy], [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy]];
}
function placeRows(f, o, R) {
  const [[a, b, c], [d, e, g], [h, i, j]] = R, [ox, oy, oz] = o, corners = Array.from({ length: 8 }, (_, k) => { const p = [0, 1, 2].map((m) => (k >> m & 1 ? f.hi : f.lo)[m]); return add(R.map((row) => dot(row, p)), o); });
  return field((x, y, z) => { x -= ox; y -= oy; z -= oz; return f(x * a + y * d + z * h, x * b + y * e + z * i, x * c + y * g + z * j); }, corners.reduce(lower), corners.reduce(upper));
}
// f modelled about the origin, turned by XYZ Euler degrees and set down at `origin`.
export const place = (f, origin, degrees) => placeRows(f, origin, eulerRows(degrees));
export function rotate(f, degrees, c) {
  const [cx, cy, cz] = c; return place(field((x, y, z) => f(x + cx, y + cy, z + cz), sub(f.lo, c), sub(f.hi, c)), c, degrees);
}
// f placed with its x axis along `xAxis` and its y axis as close to `yAxis` as stays square to it.
export function frame(f, origin, xAxis, yAxis) {
  const x = unit(xAxis), y = unit(along(yAxis, x, -dot(yAxis, x))), z = cross(x, y);
  return placeRows(f, origin, [0, 1, 2].map((i) => [x[i], y[i], z[i]]));
}

// ---- booleans
export const union = (...fs) => fs.reduce((f, g) => field((x, y, z) => min(f(x, y, z), g(x, y, z)), lower(f.lo, g.lo), upper(f.hi, g.hi)));
export const intersection = (...fs) => fs.reduce((f, g) => field((x, y, z) => max(f(x, y, z), g(x, y, z)), upper(f.lo, g.lo), lower(f.hi, g.hi)));
export const difference = (f, g) => field((x, y, z) => max(f(x, y, z), -g(x, y, z)), f.lo, f.hi);
const smin = (a, b, k) => { const w = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return a * w + b * (1 - w) - k * w * (1 - w); };
// f and g melted together with a fillet about k wide.
export const smoothUnion = (f, g, k) => field((x, y, z) => smin(f(x, y, z), g(x, y, z), k), pad(lower(f.lo, g.lo), -k / 2), pad(upper(f.hi, g.hi), k / 2));
export const smoothDifference = (f, g, k) => field((x, y, z) => -smin(-f(x, y, z), g(x, y, z), k), f.lo, f.hi);
export const offset = (f, d) => field((x, y, z) => f(x, y, z) - d, pad(f.lo, -d), pad(f.hi, d));
// A thin sheet hugging the outside of f, `thickness` thick, kept where it lies inside `region`: patches, trims, straps.
export const layer = (f, thickness, region) => field((x, y, z) => { const d = f(x, y, z); return max(d - thickness, -d - 0.004, region(x, y, z)); }, upper(pad(f.lo, -thickness), region.lo), lower(pad(f.hi, thickness), region.hi));

// The same surface as f, faster: a coarse grid answers far away, f itself only within two grid steps of the surface.
export function cached(f, step) {
  const lo = pad(f.lo, -3 * step), n = f.hi.map((v, i) => Math.ceil((v + 3 * step - lo[i]) / step) + 1), [nx, ny, nz] = n, G = new Float32Array(nx * ny * nz), row = ny * nz, near = 2 * step;
  for (let i = 0, at = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) G[at++] = f(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
  return field((x, y, z) => {
    const u = clamp((x - lo[0]) / step, 0, nx - 1.000001), v = clamp((y - lo[1]) / step, 0, ny - 1.000001), w = clamp((z - lo[2]) / step, 0, nz - 1.000001), i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k, p = i * row + j * nz + k, q = p + row;
    const d = (1 - a) * ((1 - b) * ((1 - c) * G[p] + c * G[p + 1]) + b * ((1 - c) * G[p + nz] + c * G[p + nz + 1])) + a * ((1 - b) * ((1 - c) * G[q] + c * G[q + 1]) + b * ((1 - c) * G[q + nz] + c * G[q + nz + 1]));
    return abs(d) < near ? f(x, y, z) : d;
  }, f.lo, f.hi);
}

// Steps from `origin` along `dir` in `n` samples up to `reach`: the first distance where f turns positive (0 if none does).
export function firstExit(f, origin, dir, reach, n) {
  for (let i = 0; i < n; i++) { const t = reach * i / (n - 1); if (f(origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t) > 0) return t; }
  return 0;
}
