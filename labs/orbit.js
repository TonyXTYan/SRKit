// The orbit that never closes: with SRKit's first correction to Newton's pull the closest place moves on from lap to lap, by 43 seconds of arc a
// century for Mercury. Beside it is what general relativity says for a light body round a heavy one.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { inside, label } from "./parts/draw.js";
import * as exact from "./parts/exact.js";
import { angle, doubt, percent, verdict } from "./parts/trust.js";
import SR from "./srkit.js";

const { units } = SR;
const YEAR = 365.25 * 86400;
const TURN = 2 * Math.PI;
const LAPS = 8;
const POINTS = 180; // of one lap
const DEGREE = Math.PI / 180;

/** Of a pair: its masses in the Sun's, eccentricity, and either its size in AU or how long a lap takes in days. `share` is the lighter one's part of the mass. */
const PAIRS = {
  mercury: { name: "Mercury", heavy: 1, light: 0, e: 0.20563, au: 0.38709893, per: [100, "a century"], seen: ["Found, less what other planets do", "43.0″ a century"] },
  s2: { name: "The star S2", heavy: 4.297e6, light: 0, e: 0.88441, au: 1034.2, per: null, seen: ["Found by GRAVITY in 2020", "1.10 ± 0.19 of 12.1′ a lap"] },
  pulsar: { name: "The pair of neutron stars", heavy: 1.438, light: 1.39, e: 0.6171340, days: 0.322997448918, per: [1, "a year"], seen: ["Found by timing the pulsar", "4.2266° a year"] },
};
const GM_C3 = units.GM_SUN / units.C ** 3; // the Sun's, in seconds
/** The size of a pair's ellipse in GM/c² of both together, how long a lap takes in seconds by Kepler, and its shape. */
export function pair({ which, size, ecc }) {
  const it = PAIRS[which];
  if (!it) return { e: ecc, a: size / (1 - ecc * ecc), light: 0, lap: null, name: "This body" };
  const mass = it.heavy + it.light;
  const second = GM_C3 * mass;
  const a = it.au ? (it.au * units.AU) / units.C / second : Math.cbrt(((it.days * 86400) / second / TURN) ** 2);
  return { ...it, a, light: it.light / mass, lap: TURN * a ** 1.5 * second };
}

/** Two bodies whose closest and furthest distances are `near` and `far`: SRKit's from the closest on, over `POINTS` places of one lap. */
class Lap {
  constructor({ near, far, light, order }) {
    Object.assign(this, { near, far, light, order });
    this.a = (near + far) / 2;
    this.e = (far - near) / (far + near);
    this.kepler = TURN * this.a ** 1.5;
  }
  #sim(v) {
    const { near, light, order } = this;
    const sim = new SR.gravity.Nbody({ g: 1, c: 1, order });
    sim.add(1 - light, [-near * light, 0, 0], [0, -v * light, 0]);
    sim.add(light, [near * (1 - light), 0, 0], [0, v * (1 - light), 0]);
    return sim;
  }
  static between(sim) {
    const s = sim.state();
    const [x, y, vx, vy] = [s[8] - s[1], s[9] - s[2], s[11] - s[4], s[12] - s[5]];
    return { t: sim.t, x, y, r: Math.hypot(x, y), out: x * vx + y * vy, v2: vx * vx + vy * vy };
  }
  /** To the furthest place, near the time `t`: where the distance stops growing. */
  #apart(sim, t) {
    const tol = 1e-13;
    const go = (to) => { sim.advance(to - sim.t, { tol }); return Lap.between(sim); };
    let [t0, t1] = [t * 0.98, t * 1.02];
    let [f0, q] = [go(t0).out, go(t1)];
    for (let i = 0; i < 14; i++) {
      const next = t1 - (q.out * (t1 - t0)) / (q.out - f0);
      if (!Number.isFinite(next) || Math.abs(next - t1) < 1e-12 * t) break;
      [t0, f0, t1] = [t1, q.out, Math.min(Math.max(next, 0.6 * t), 1.6 * t)];
      q = go(t1);
    }
    return q;
  }
  /** The speed at the closest place that takes it out as far as it has to go, and that half lap. */
  find() {
    const { near, far, order, a, e, kepler } = this;
    const newton = Math.sqrt((1 + e) / near);
    if (!order) return { v: newton, half: { t: kepler / 2, turn: 0 } };
    const half = (v) => {
      const sim = this.#sim(v);
      const q = this.#apart(sim, (kepler / 2) * (1 + 4 / a));
      sim.free();
      const round = Math.atan2(q.y, q.x); // half a turn and a bit: from −π up
      return { ...q, turn: 2 * (round > 0 ? round - Math.PI : round + Math.PI) };
    };
    let v0 = exact.fastest(exact.areal(near), exact.areal(far));
    let h0 = half(v0);
    let v1 = v0 * (1 + (0.25 * (far / h0.r - 1)) * (near / far) + 1e-9);
    let h1 = half(v1);
    for (let i = 0; i < 8 && Math.abs(h1.r / far - 1) > 1e-9; i++) {
      const next = v1 - ((1 / h1.r - 1 / far) * (v1 - v0)) / (1 / h1.r - 1 / h0.r);
      if (!Number.isFinite(next)) break;
      [v0, h0, v1] = [v1, h1, next];
      h1 = half(v1);
    }
    return { v: v1, half: h1 };
  }
  /** The lap as distances and angles, at times that crowd where it is fast. */
  drawn() {
    const { v, half } = this.find();
    this.turn = half.turn;
    this.time = 2 * half.t;
    const sim = this.#sim(v);
    this.points = [];
    let last = 0;
    for (let i = 0; i <= POINTS; i++) {
      const E = (TURN * i) / POINTS;
      const t = (this.time * (E - this.e * Math.sin(E))) / TURN;
      sim.advance(t - sim.t, { tol: 1e-11 });
      const q = Lap.between(sim);
      let round = Math.atan2(q.y, q.x);
      while (round < last - 1) round += TURN;
      last = round;
      this.points.push([q.r, round]);
    }
    sim.free();
    return this;
  }
  /** Distance and angle after so many laps. */
  at(laps) {
    const whole = Math.floor(laps);
    const E = SR.kepler(TURN * (laps - whole), this.e);
    const k = Math.min(Math.max((E / TURN) * POINTS, 0), POINTS - 1e-9);
    const i = Math.floor(k);
    const [a, b] = [this.points[i], this.points[i + 1]];
    return [a[0] + (b[0] - a[0]) * (k - i), a[1] + (b[1] - a[1]) * (k - i) + whole * (TURN + this.turn)];
  }
}
/** The same distances in general relativity, for a body without mass of its own: how far round it is at each. */
function truth({ near, far, points }) {
  const [n, f] = [exact.areal(near), exact.areal(far)];
  const turn = exact.advance(n, f);
  const all = TURN + turn;
  const list = points.map(([r], i) => {
    const round = exact.swing(n, f, exact.areal(Math.min(Math.max(r, near), far)));
    return [r, i <= POINTS / 2 ? round : all - round];
  });
  return { turn, points: list };
}

class Orbit {
  t = 0;
  end = LAPS;
  constructor(params) { this.set(params, ["which"]); }
  set(params) {
    this.params = params;
    const it = (this.pair = pair(params));
    const [near, far] = [it.a * (1 - it.e), it.a * (1 + it.e)];
    this.lap = new Lap({ near, far, light: it.light, order: params.law === "newton" ? 0 : 1 }).drawn();
    this.true = it.light ? null : truth(this.lap);
    this.short = (6 * Math.PI) / (it.a * (1 - it.e * it.e));
    // Turns too small to see are drawn larger.
    this.larger = this.short > 5 * DEGREE ? 1 : nice((14 * DEGREE) / this.short);
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { lap, pair: it, short, larger, t } = this;
    const { turn } = lap;
    const now = lap.at(t);
    const lapse = it.lap ?? null;
    return {
      t, r: now[0], round: now[1], turn, true: this.true?.turn ?? null, short, larger, near: lap.near, far: lap.far, points: lap.points, truePoints: this.true?.points ?? null,
      off: this.true && turn ? turn / this.true.turn - 1 : 0, light: it.light, name: it.name, e: it.e, size: it.a * (1 - it.e * it.e), a: it.a,
      each: it.per ? (turn * it.per[0] * YEAR) / lapse : turn, lapse,
    };
  }
}
const nice = (v) => {
  const ten = 10 ** Math.floor(Math.log10(v));
  return Math.max(1, [1, 2, 5, 10].findLast((n) => n * ten <= v) * ten);
};
const lapsing = (s) => (s < 86400 * 2 ? `${(s / 3600).toFixed(2)} hours` : s < YEAR ? `${(s / 86400).toFixed(1)} days` : `${(s / YEAR).toFixed(1)} years`);

export default define({
  name: "orbit",
  about: "gravity",
  title: "The orbit that never closes",
  tab: "Open orbit",
  line: "Each lap comes closest a little further round. Mercury does it by 43″ a century.",
  backends: ["js"],
  params: {
    which: choice("Whose orbit", [["mercury", "Mercury"], ["s2", "S2, round our galaxy's black hole"], ["pulsar", "Two neutron stars"], ["own", "One of my own"]], "own"),
    size: range("How wide it is, $a(1 - e^2)$", [30, 3000, 1], 120, { log: true, text: (v) => `$${Math.round(v).toLocaleString("en-AU")}\\,GM/c^2$`, when: (p) => p.which === "own", note: "How far out the orbit is a quarter turn from its closest place. The smaller it is, the stronger the gravity and the larger the turn: about 9° a lap at 120. Mercury's is 38 million, and its turn a tenth of a second of arc." }),
    ecc: range("How long it is, $e$", [0.05, 0.8, 0.01], 0.6, { text: (v) => v.toFixed(2), when: (p) => p.which === "own", note: "0 would be a circle, and close to 1 is long and thin. At 0.6 the furthest place is four times as far out as the closest, by $(1 + e)/(1 - e)$." }),
    law: choice("Gravity is", [["patch", "Newton's and SRKit's correction"], ["newton", "Newton's alone"]], "patch"),
    also: choice("General relativity", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true, when: (p) => p.which !== "pulsar" }),
  },
  presets: {
    "Mercury": { which: "mercury", law: "patch" },
    "The Hulse–Taylor pulsar": { which: "pulsar", law: "patch" },
    "Where it goes wrong": { which: "own", size: 32, ecc: 0.5, law: "patch" },
  },
  clock: { unit: "laps", pace: () => LAPS / 18, rest: 2, step: 0.1 },
  still: 4.4,
  simulate: (p) => new Orbit(p),
  readings: ({ turn, true: x, short, off, each, r }) => ({ turn: turn / DEGREE, exact: x === null ? null : x / DEGREE, short: short / DEGREE, off, each: each / DEGREE, r }),

  pictures: { stage: canvas(draw, {
    label: "A body goes round a heavy one on a long loop. Every lap its closest place has moved on, so the loops make a flower. A dashed line has the same by general relativity.",
  }) },
  words: [
    STORY,
    "Newton's pull goes exactly as one over the square of the distance, and just for that do orbits close. The correction makes it a little stronger close in and at high speed. So the body is turned by a little more than a full turn before it is furthest out again.",
    "Mercury's extra 43 seconds of arc a century had been known since 1859. In November 1915 Einstein found that his new theory gave just that.",
  ],
  tell: (f, { which, law }) => {
    const it = PAIRS[which];
    const each = (turn) => (it?.per ? `${angle((turn * f.each) / (f.turn || 1))} ${it.per[1]}` : `${angle(turn)} a lap`);
    const newton = law === "newton";
    return {
      story: newton
        ? "By Newton's pull alone every lap is the same ellipse."
        : `${f.name} comes closest ${angle(f.turn)} further round every lap.${f.larger > 1 ? ` That is drawn ${f.larger.toLocaleString("en-AU")} times as large.` : ""}${Math.abs(f.off) >= 0.05 ? ` General relativity says ${angle(f.true)}: so close in the correction falls short.` : ""}`,
      figure: [newton ? "0°" : each(f.turn), "is how far its closest place moves on"],
      rows: [
        ...(newton ? [] : [
          ...(f.true === null ? [] : [["By general relativity", each(f.true)]]),
          ["By the short formula, $6\\pi GM/(c^2a(1 - e^2))$", each(f.short)],
        ]),
        ...(it ? [it.seen, ["A lap takes", lapsing(f.lapse)]] : []),
        ["It is this wide, in $GM/c^2$", Math.round(f.size).toLocaleString("en-AU")],
        ...(newton ? [] : f.true === null
          ? [["Can it be trusted here?", "Yes, by its width"]]
          : [["The correction is off by", percent(f.off)], ["Can it be trusted here?", verdict(f.off)]]),
      ],
    };
  },
  notes: [
    ["What is computed", "SRKit moves the two bodies in flat space, under Newton's pull and the first post-Newtonian terms (Einstein, Infeld and Hoffmann's equations). How far the closest place moves on is measured on the run. Nothing is told the formula."],
    ["A correction, not general relativity", "The turn falls short of the true one by about $2.4\\,GM/c^2$ over the width of the orbit: 1% at a width of 240, a tenth at 30. For Mercury that is less than a ten-millionth. The dashed line is a geodesic of Schwarzschild's solution between the same two distances, worked out in the page."],
    ["How it is checked", "Mercury's 42.98″ a century is a row of SRKit's oracle, which shares no code with it. There is no such exact answer for two bodies of like mass, so for the neutron stars the check is the turn that Hulse and Taylor's pulsar has been seen to make."],
    ["What is left out", "The other planets turn Mercury's orbit by twelve times as much, and the Sun is a little flat. The two neutron stars also lose energy to gravitational waves and come closer by 3.5 metres a year, which no first correction has in it. S2's hole may spin."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w, h, room } = state;
  const { t, near, far, turn, true: true_, points, truePoints, larger, light, off } = frame;
  const small = w < 560;
  const high = h - room;
  const text = small ? 11 : 12;
  const [x0, y0] = [w / 2, high / 2 + 4];
  const scale = Math.min(high - 34, w - 40) / 2 / (far * (1 - light));
  // Laps go on by the turn, times what it is drawn larger by.
  const place = (list, more, laps, share = 1 - light, sign = 1) => {
    const whole = Math.floor(laps);
    const k = (laps - whole) * POINTS;
    const i = Math.min(Math.floor(k), POINTS - 1);
    const [r, a] = [0, 1].map((n) => list[i][n] + (list[i + 1][n] - list[i][n]) * (k - i));
    const drawn = a + whole * (TURN + more) + (larger - 1) * more * (whole + a / (TURN + more));
    return [x0 + sign * scale * share * r * Math.cos(drawn), y0 - sign * scale * share * r * Math.sin(drawn)];
  };
  // `points` are even in the anomaly and not in time, so the trail goes by that too.
  const { e } = frame;
  const anomaly = (laps) => Math.floor(laps) + SR.kepler(TURN * (laps - Math.floor(laps)), e) / TURN;
  const now = anomaly(t);
  const trail = (list, more, share, sign, style, width, dash) => {
    const from = 0;
    const n = Math.max(2, Math.ceil((now - from) * (small ? 90 : 140)));
    for (let k = 0; k < Math.ceil(now); k++) { // lap by lap, the latest strongest
      const [a, b] = [k, Math.min(k + 1, now)];
      const m = Math.max(2, Math.ceil(((b - a) / (now - from || 1)) * n));
      c.globalAlpha = dash.length ? 1 : Math.max(0.28, 1 - 0.16 * (Math.ceil(now) - 1 - k));
      polyline(c, Array.from({ length: m + 1 }, (_, i) => place(list, more, Math.min(a + ((b - a) * i) / m, b - 1e-9), share, sign)), style, width, dash);
    }
    c.globalAlpha = 1;
  };
  const beside = truePoints && params.also === "yes" && params.law !== "newton";
  if (beside && larger === 1) trail(truePoints, true_, 1, 1, theme.ink, 1.1, [6, 5]);
  trail(points, turn, 1 - light, 1, theme.strong, small ? 1.6 : 2, []);
  if (light) trail(points, turn, light, -1, theme.soft, small ? 1.4 : 1.8, []);

  // The line to the closest place, at the start and by now.
  const laps = Math.floor(t);
  const tip = (a, r) => [x0 + scale * r * (1 - light) * Math.cos(a), y0 - scale * r * (1 - light) * Math.sin(a)];
  const gone = larger * turn * laps;
  polyline(c, [[x0, y0], tip(0, near)], theme.soft, 1.2, [2, 4]);
  if (laps && turn) {
    polyline(c, [[x0, y0], tip(gone, near)], theme.ink, 1.2, [2, 4]);
    disc(c, ...tip(gone, near), 3, theme.ink);
  }
  if (light) {
    polyline(c, [[x0 - 4, y0], [x0 + 4, y0]], theme.soft, 1);
    polyline(c, [[x0, y0 - 4], [x0, y0 + 4]], theme.soft, 1);
    disc(c, ...place(points, turn, now, light, -1), 6, theme.soft, theme.paper, 1.5);
  } else {
    disc(c, x0, y0, 16, theme.veil(0.12));
    disc(c, x0, y0, 6.5, theme.strong);
  }
  if (beside && larger === 1) disc(c, ...place(truePoints, true_, now, 1), 5, null, theme.ink, 1.6);
  disc(c, ...place(points, turn, now), 5.5, theme.strong, theme.paper, 1.5);

  const low = high - 12;
  if (larger > 1 && turn) label(c, theme, small ? `turn drawn ${larger.toLocaleString("en-AU")}×` : `the turn is drawn ${larger.toLocaleString("en-AU")} times as large as it is`, 12, low, { size: text, colour: theme.soft });
  else if (beside) label(c, theme, "dashed: general relativity", 12, low, { size: text, colour: theme.soft });
  inside(c, theme, laps ? `after ${laps} ${laps === 1 ? "lap" : "laps"}: ${angle(turn * laps)}` : "first lap", w - 12, low, w, { align: "right", size: text, colour: theme.ink });
  c.font = `${text}px ${SANS}`;
  if (turn) doubt(c, theme, w, off);
}
