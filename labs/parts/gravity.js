// Light and gravity as SRKit has them: a correction added to special relativity, and not general relativity. Space stays flat, and a mass pulls
// at what goes by with Newton's force and the first terms after it in 1/c² (srkit-gravity's `order: 1`). Those terms hold for a body at any
// speed as long as GM/(rc²) is small, so a body of no mass that goes at c far from everything is a ray of light. That is all that is asked of
// SRKit here. parts/exact.js has what general relativity says about the same ray, to compare.
//
// Lengths are in GM/c² and times in GM/c³ throughout, so the mass, G and c are 1, and GM/(rc²) is 1/r.

import SR from "../srkit.js";

const { Nbody } = SR.gravity;
const CAREFUL = 1e-10;

/** The speed at which light goes where GM/(rc²) is `phi`, so that it goes at c far away. What the same equations of motion keep: docs/labs.md#gravity. */
export const pace = (phi) => Math.sqrt(5 / 9 - (4 / 3) * phi + (4 / 9) * Math.exp(-6 * phi));

/** A ray that comes in along x from far on the left, and would pass the mass at `b` above it if it went straight. */
export class Ray {
  constructor(b, { order = 1, from = 1e3 * Math.max(b, 1e3), tol = CAREFUL, at = [-from, b], tilt = 0 } = {}) {
    this.tol = tol;
    this.sim = new Nbody({ g: 1, c: 1, order });
    this.sim.add(1, [0, 0, 0], [0, 0, 0]);
    const phi = 1 / Math.hypot(...at);
    // Newton's light falls as a stone does, and goes faster near the mass.
    const v = order ? pace(phi) : Math.sqrt(1 + 2 * phi);
    this.sim.add(0, [...at, 0], [v * Math.cos(tilt), v * Math.sin(tilt), 0]);
  }
  free() { this.sim.free(); }
  get now() {
    const s = this.sim.state();
    const [x, y, vx, vy] = [s[8], s[9], s[11], s[12]];
    return { t: this.sim.t, x, y, vx, vy, r: Math.hypot(x, y) };
  }
  by(dt) {
    if (dt) this.sim.advance(dt, { tol: this.tol });
    return this.now;
  }
  to(t) { return this.by(t - this.sim.t); }
  /** On to where `x·v = s`, which grows all along a ray that passes: 0 is the closest it gets. */
  #till(goal) {
    let q = this.now;
    for (let i = 0; i < 40; i++) {
      const left = goal(q);
      if (Math.abs(left) <= 1e-11 * Math.max(q.r, 1)) return q;
      q = this.by(left);
    }
    return q;
  }
  closest() { return this.#till(({ x, y, vx, vy }) => -(x * vx + y * vy) / (vx * vx + vy * vy)); }
  /** On to the distance `r`, which has to be ahead: on the way in, or on the way out where `out` is true. */
  reach(r, out) {
    if (out) this.closest();
    return this.#till(({ x, y, vx, vy }) => {
      const v2 = vx * vx + vy * vy;
      const along = (x * vx + y * vy) / v2;
      const across2 = Math.max(x * x + y * y - along * along * v2, 0);
      return (out ? 1 : -1) * Math.sqrt(Math.max(r * r - across2, 0) / v2) - along;
    });
  }
}
const with_ = (ray, ask) => {
  try { return ask(ray); } finally { ray.free(); }
};
/** By how much a ray is turned on its whole way past, in radians. `order` 0 is Newton's pull alone. */
export const bend = (b, order = 1) => {
  const from = 1e4 * Math.max(b, 100);
  return with_(new Ray(b, { order, from }), (ray) => {
    const { vx, vy } = ray.by(2 * from);
    return -Math.atan2(vy, vx);
  });
};
/** How close a ray gets. */
export const closest = (b) => with_(new Ray(b), (ray) => ray.closest().r);
/** The `b` of the ray that just touches a star of radius `R`. */
export function graze(R) {
  let [b0, b1] = [R + 2, R + 2.5];
  let f0 = closest(b0) - R;
  for (let i = 0; i < 20; i++) {
    const f1 = closest(b1) - R;
    if (Math.abs(f1) < 1e-9 * R) break;
    [b0, b1, f0] = [b1, b1 - (f1 * (b1 - b0)) / (f1 - f0), f1];
  }
  return b1;
}
/**
 * Someone at rest at the distance `D` looks at `angle` from the middle of the star and gets the ray of `b`: where on the sky did it come from,
 * `from`, as an angle from the star's middle too? It is below zero for light that came round the other side. `out` is false for light that gets
 * to them before it has gone past the star.
 */
export const sight = (b, D, out = true) => with_(new Ray(b, { from: 1e3 * Math.max(b, D) }), (ray) => {
  const { x, y, vx, vy } = ray.reach(D, out);
  const turn = (ax, ay) => Math.atan2(-x * ay + y * ax, -x * ax - y * ay); // from the star's way, (−x, −y), to (ax, ay)
  return { angle: -turn(-vx, -vy), from: -turn(-1, 0) };
});
/**
 * How much later light is than over the straight line, from one place to another at the distances `r1` and `r2` from the mass, `round` further round
 * it. The ray is aimed so that it gets there.
 */
export function delay(r1, r2, round) {
  const straight = Math.hypot(r1 - r2 * Math.cos(round), r2 * Math.sin(round));
  const height = (r1 * r2 * Math.sin(round)) / straight;
  const from = Math.sqrt((r1 - height) * (r1 + height));
  const shoot = (tilt) => with_(new Ray(height, { at: [-from, height], tilt, tol: 1e-13 }), (ray) => {
    let q = ray.by(straight);
    for (let i = 0; i < 6; i++) q = ray.by((straight - from - q.x) / q.vx);
    return { t: q.t, high: q.y - height };
  });
  let [a, b] = [0, (4 / height) * ((straight - from) / straight)];
  let [f, g] = [shoot(a), shoot(b)];
  for (let i = 0; i < 6 && Math.abs(g.high) > 1e-9 * height; i++) {
    [a, b, f] = [b, b - (g.high * (b - a)) / (g.high - f.high), g];
    g = shoot(b);
  }
  return g.t - straight;
}
