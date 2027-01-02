// The outlines of what goes past, and where a camera sees each point of them: SRKit's rigid bodies give those places (`seenBatch`),
// and where the points are at one instant (`pointAt`). Nothing here knows a formula of relativity. The solids themselves are in things.js, and trace.js draws them.

import { LOW, THINGS } from "./things.js";
import SR from "../srkit.js";

/** An outline: `points` as x, y, z in its own rest frame, `lines` from corner to corner, each closed, `rays` the points whose light is worth following, and `round` if it bulges nowhere inwards and has no edges. */
class Shape {
  points = [];
  lines = [];
  rays = [];
  round = false;
  add(x, y, z) { return this.points.push([x, y, z]) - 1; }
}
/** The sides of a box about `at`, cut into `n` by `n` patches so that they can be seen to bend, with the rim of each as a line. */
function box(shape, at, half, n = 6) {
  for (const axis of [0, 1, 2]) for (const sign of [1, -1]) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const point = (a, b) => {
      const p = [0, 0, 0];
      p[axis] = sign * half[axis];
      p[u] = a * half[u] * sign; // so that all sides go round the same way, seen from outside
      p[v] = b * half[v];
      return shape.add(...p.map((x, i) => x + at[i]));
    };
    const grid = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => point((2 * i) / n - 1, (2 * j) / n - 1)));
    const rim = [];
    for (let i = 0; i < n; i++) rim.push(grid[i][0]);
    for (let j = 0; j < n; j++) rim.push(grid[n][j]);
    for (let i = n; i > 0; i--) rim.push(grid[i][n]);
    for (let j = n; j > 0; j--) rim.push(grid[0][j]);
    shape.lines.push(rim);
  }
}
/** Circles of radius `r` across the way, at each of `across`. */
function rings(shape, [x, z], r, across, n = 48) {
  for (const y of across) shape.lines.push(Array.from({ length: n }, (_, i) => shape.add(x + r * Math.cos((2 * Math.PI * i) / n), y, z + r * Math.sin((2 * Math.PI * i) / n))));
}
function ball(shape, r, [na, nb] = [24, 12]) {
  const at = Array.from({ length: nb + 1 }, (_, j) => Array.from({ length: na }, (_, i) => {
    const [a, b] = [(2 * Math.PI * i) / na, (Math.PI * j) / nb];
    return shape.add(r * Math.sin(b) * Math.cos(a), r * Math.sin(b) * Math.sin(a), r * Math.cos(b));
  }));
  shape.lines.push(at[nb / 2]);
  rings(shape, [0, 0], r, [0]);
  shape.round = true;
}
const corners = (s, [a, b, c]) => { for (const x of [-a, a]) for (const y of [-b, b]) for (const z of [-c, c]) s.rays.push(s.add(x, y, z)); };
const about = (s, r, ys, n = 8) => { for (const y of ys) for (let i = 0; i < n; i++) s.rays.push(s.add(r * Math.cos((2 * Math.PI * i) / n), y, r * Math.sin((2 * Math.PI * i) / n))); };
export const SHAPES = {
  die: (s) => (box(s, [0, 0, 0], [0.5, 0.5, 0.5]), corners(s, [0.5, 0.5, 0.5])),
  ball: (s) => {
    ball(s, 0.5);
    for (let i = 0; i < 8; i++) s.rays.push(s.add(0.5 * Math.cos((Math.PI * i) / 4), 0.5 * Math.sin((Math.PI * i) / 4), 0));
  },
  row: (s) => {
    for (let i = -2; i <= 2; i++) {
      box(s, [1.4 * i, 0, 0], [0.35, 0.35, 0.35], 3);
      for (const x of [-0.35, 0.35]) s.rays.push(s.add(1.4 * i + x, -x, 0.35));
    }
  },
  train: (s) => {
    for (const x of [-2.95, -0.35]) box(s, [x, 0, -0.02], [1.2, 0.4, 0.44], 8);
    box(s, [1.5, 0, 0.02], [0.38, 0.4, 0.48], 4);
    box(s, [2.65, 0, -0.06], [0.85, 0.31, 0.31], 6);
    for (const x of [-4.15, -1.75, 0.85, 3.5]) for (const y of [-0.4, 0.4]) s.rays.push(s.add(x, y, 0.3));
  },
  wheel: (s) => {
    rings(s, [0, 0], -LOW - 0.1, [-0.07, 0.07]);
    s.round = true;
    about(s, -LOW - 0.1, [0]);
  },
  clock: (s) => {
    rings(s, [0, 0], 0.72, [-0.12, 0.12]);
    s.round = true;
    about(s, 0.72, [-0.12, 0.12], 6);
  },
  lattice: (s) => (box(s, [0, 0, 0], [2.1, 0.7, 0.7], 12), corners(s, [2.1, 0.7, 0.7])),
};
const made = new Map();
export function shape(name) {
  if (!made.has(name)) {
    const it = new Shape();
    SHAPES[name](it);
    made.set(name, Object.assign(it, { flat: Float64Array.from(it.points.flat()), ...THINGS[name] }));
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
