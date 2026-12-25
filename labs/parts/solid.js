// Solid things that go past, as a camera sees them: each point where its light left it. SRKit's rigid bodies give those places (`seenBatch`),
// and where the points are at one instant (`pointAt`). Nothing here knows a formula of relativity.

import SR from "../srkit.js";

/** A shape made of patches: `points` as x, y, z in its own rest frame, and `faces` of `[corner, corner, …]`, each with a `side` and maybe `mark`. */
class Shape {
  points = [];
  faces = [];
  lines = [];
  add(x, y, z) { return this.points.push([x, y, z]) - 1; }
}
/** The six sides of a die, as `[outward axis, its sign, pips]`. Opposite sides add up to seven, and the one is in front. */
const SIDES = [[0, 1, 1], [0, -1, 6], [1, -1, 2], [1, 1, 5], [2, 1, 3], [2, -1, 4]];
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [-1, 1], [1, -1], [1, 1]] };
PIPS[5] = [...PIPS[4], [0, 0]];
PIPS[6] = [...PIPS[4], [0, -1], [0, 1]];

/** Adds a die with edges `size` long about `at`, whose sides are cut into `n` by `n` patches so that they can be seen to bend. */
function die(shape, size, at, n = 6) {
  const half = size / 2;
  SIDES.forEach(([axis, sign, pips], side) => {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const point = (a, b) => {
      const p = [0, 0, 0];
      p[axis] = sign * half;
      p[u] = a * half * sign; // so that all sides go round the same way, seen from outside
      p[v] = b * half;
      return shape.add(...p.map((x, i) => x + at[i]));
    };
    const grid = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => point((2 * i) / n - 1, (2 * j) / n - 1)));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) shape.faces.push({ side, body: at, corners: [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]] });
    const rim = [];
    for (let i = 0; i < n; i++) rim.push(grid[i][0]);
    for (let j = 0; j < n; j++) rim.push(grid[n][j]);
    for (let i = n; i > 0; i--) rim.push(grid[i][n]);
    for (let j = n; j > 0; j--) rim.push(grid[0][j]);
    shape.lines.push({ side, corners: rim });
    for (const [a, b] of PIPS[pips]) {
      const ring = Array.from({ length: 12 }, (_, k) => point(a * 0.5 + 0.17 * Math.cos((k * Math.PI) / 6), b * 0.5 + 0.17 * Math.sin((k * Math.PI) / 6)));
      shape.faces.push({ side, body: at, corners: ring, mark: true });
    }
  });
}
/** A ball of radius `r`, in patches of two shades. */
function ball(shape, r, [na, nb] = [24, 12]) {
  const at = Array.from({ length: nb + 1 }, (_, j) => Array.from({ length: na }, (_, i) => {
    const [a, b] = [(2 * Math.PI * i) / na, (Math.PI * j) / nb];
    return shape.add(r * Math.sin(b) * Math.cos(a), r * Math.sin(b) * Math.sin(a), r * Math.cos(b));
  }));
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
    const k = (i + 1) % na;
    shape.faces.push({ side: 6, body: [0, 0, 0], corners: [at[j][i], at[j + 1][i], at[j + 1][k], at[j][k]], dim: (Math.floor(i / 2) + Math.floor(j / 2)) % 2 === 1 });
  }
  for (const j of [nb / 2]) shape.lines.push({ side: 6, corners: at[j] });
}
export const SHAPES = {
  die: (s) => die(s, 1, [0, 0, 0]),
  ball: (s) => ball(s, 0.5),
  row: (s) => { for (let i = -2; i <= 2; i++) die(s, 0.7, [1.4 * i, 0, 0], 3); },
};
const made = new Map();
export function shape(name) {
  if (!made.has(name)) {
    const it = new Shape();
    SHAPES[name](it);
    made.set(name, Object.assign(it, { flat: Float64Array.from(it.points.flat()) }));
  }
  return made.get(name);
}
/** A body at `speed` along x that is at `place` at time 0. */
export const going = (speed, place) => ({ kind: "inertial", t0: 0, X0: place, w: [Math.atanh(speed), 0, 0] });
/** What a camera at `eye` sees at time `T`: for each point where it was when its light left, and the light's Doppler factor. */
export function seen(body, flat, T, eye) {
  const out = SR.body.seenBatch(body, flat, T, eye);
  const n = flat.length / 3;
  const it = { at: new Array(n), D: new Float64Array(n), t: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    it.t[i] = out[8 * i];
    it.at[i] = [out[8 * i + 1], out[8 * i + 2], out[8 * i + 3]];
    it.D[i] = out[8 * i + 4];
  }
  return it;
}
/** Where all its points are at one instant of the camera's frame. */
export const measured = (body, points, t) => points.map((xi) => SR.body.pointAt(body, xi, t).X);

/** A camera at `eye` that looks along `way`: gives a function from a point to `[across, up, depth]`, each across and up as a share of the depth. */
export function camera(eye, way) {
  const long = Math.hypot(...way);
  const f = way.map((v) => v / long);
  const flat = Math.hypot(f[0], f[1]);
  const r = [f[1] / flat, -f[0] / flat, 0];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return (X) => {
    const d = [X[0] - eye[0], X[1] - eye[1], X[2] - eye[2]];
    const z = dot(d, f);
    return [dot(d, r) / z, dot(d, u) / z, z];
  };
}
