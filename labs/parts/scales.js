// The scales that a spacetime diagram can be drawn on, as SR Navigator has them: each keeps what is near as it is and draws what is far together. They are about whoever is at rest in
// the frame that the diagram is in, home or the ship, at the time there that the ship is at, and linear within a distance `s` of that. So that one's line stays straight up. docs/labs.md has them under "From frame to frame".
//
// On "log axes" a function is applied to the time from now and to the distance, each by itself, and light bends. The three others apply it to the two that light keeps, time less place and time
// plus place, so every ray of light stays at 45 degrees. arctan and tanh then bring all of spacetime into a diamond round that place, a Penrose diagram, whose edges are where light comes from and goes to for ever.

import { choice, range } from "../kit/define.js";

const LIN = { f: (x) => x, back: (x) => x, end: Infinity };
/** Each function of x/s with its inverse, and how far it goes at most, in s. */
const FUNCTIONS = {
  lin: () => LIN,
  log: (s) => ({ f: (x) => s * Math.asinh(x / s), back: (x) => s * Math.sinh(x / s), end: Infinity }),
  atan: (s) => ({ f: (x) => s * Math.atan(x / s), back: (x) => (Math.abs(x) < (s * Math.PI) / 2 ? s * Math.tan(x / s) : Math.sign(x) * Infinity), end: (s * Math.PI) / 2 }),
  tanh: (s) => ({ f: (x) => s * Math.tanh(x / s), back: (x) => (Math.abs(x) < s ? s * Math.atanh(x / s) : Math.sign(x) * Infinity), end: s }),
};
const NULL = { log45: "log", penrose: "atan", tanh: "tanh" };
const AXES = [["lin", "Linear"], ["log", "Log"], ["atan", "Arctan"], ["tanh", "Tanh"]];

/** The settings for a lab: the scale, what it is made of where time and distance have one each, and how near it is linear. */
export const SCALES = {
  scale: choice("Scale of the diagram", [["lin", "Linear"], ["log", "Log axes"], ["log45", "Log, light at 45°"], ["penrose", "Penrose (arctan)"], ["tanh", "Penrose (tanh)"], ["mixed", "Time and distance apart"]], "lin", { look: true }),
  across: choice("Distance", AXES, "log", { look: true, when: (p) => p.scale === "mixed" }),
  upwards: choice("Time", AXES, "lin", { look: true, when: (p) => p.scale === "mixed" }),
  core: range("Linear within", [0.05, 10, 0.05], 1, { look: true, log: true, of: "length", text: (v) => `${v.toFixed(2)} light-years`, when: (p) => p.scale !== "lin" && !(p.scale === "mixed" && p.across === "lin" && p.upwards === "lin") }),
};

/**
 * The scale that these settings ask for, or null for a linear one: `put(event, centre)` and its inverse `back`, for `[time, place]`, `ends` for how far it goes from the centre in time and in
 * place, and `light`, whether light stays at 45 degrees.
 */
export function scaled({ scale = "lin", across = "log", upwards = "lin", core = 1 }) {
  const own = (light, parts, more) => ({ id: [scale, across, upwards, core].join(), core, light, ...parts, ...more });
  if (NULL[scale]) {
    const { f, back, end } = FUNCTIONS[NULL[scale]](core);
    const by = (g) => ([t, x], [t0, x0]) => {
      const [u, w] = [g(t - t0 - (x - x0)), g(t - t0 + (x - x0))];
      return [t0 + (w + u) / 2, x0 + (w - u) / 2];
    };
    return own(true, { put: by(f), back: by(back) }, { ends: [end, end], diamond: Number.isFinite(end) });
  }
  const [a, b] = scale === "log" ? ["log", "log"] : scale === "mixed" ? [upwards, across] : ["lin", "lin"];
  if (a === "lin" && b === "lin") return null;
  const [time, place] = [a, b].map((name) => FUNCTIONS[name](core));
  const by = (k) => ([t, x], [t0, x0]) => [t0 + time[k](t - t0), x0 + place[k](x - x0)];
  return own(false, { put: by("f"), back: by("back") }, { ends: [time.end, place.end], diamond: false });
}

/**
 * Where a straight way from `a` to `b` has to be looked at on such a scale, as shares of it, with the middle of the scale at the event `t`, `x` and its line going at the rapidity `phi`. It turns over within about `core` of the places where one of the two numbers that
 * the scale takes is 0: on the two rays of light through the middle, or else on the lines of its time and its place. From the place nearest to the middle on it changes more and more slowly.
 */
export function seeds(warp, a, b, { t, x, phi }) {
  const way = [b[0] - a[0], b[1] - a[1]];
  const long = Math.hypot(...way);
  if (!(long > 1e-9)) return [];
  const v = Math.tanh(phi);
  const near = ((t - a[0]) * way[0] + (x - a[1]) * way[1]) / long ** 2;
  const out = [near];
  for (let by = warp.core / 4; by < long; by *= 2.5) out.push(near - by / long, near + by / long);
  for (const [m, n] of warp.light ? [[1, 1], [1, -1]] : [[1, 0], [0, 1], [1, -v], [-v, 1]]) { // where m (t − now) + n (x − now) is 0
    const s = (m * (t - a[0]) + n * (x - a[1])) / (m * way[0] + n * way[1]);
    if (Number.isFinite(s)) out.push(...[-1, -0.25, 0, 0.25, 1].map((by) => s + (by * warp.core) / long));
  }
  return out.filter((s) => s > 1e-6 && s < 1 - 1e-6);
}
