// A clock in orbit against one on the ground: its speed makes it slow, by special relativity, and its height makes it fast, which is what gravity
// adds. At half a radius up they cancel, to first order. Round the Earth the sum is what satellite navigation has to put right.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { gentle } from "./kit/gentle.js";
import { canvas } from "./kit/pictures.js";
import { arrow, inside, label } from "./parts/draw.js";
import { doubt, percent, verdict } from "./parts/trust.js";
import SR from "./srkit.js";

const { units } = SR;
const c2 = units.C ** 2;
/** Mass in kg and radius in m: the Earth's GM is 3.986004418e14 m³/s² and its mean radius 6371 km. The other two are as in "Starlight past a star". */
const WORLDS = {
  earth: ["the Earth", 3.986004418e14 / units.G, 6.371e6],
  dwarf: ["Sirius B", (1.018 * units.GM_SUN) / units.G, 0.0081 * units.R_SUN],
  neutron: ["the neutron star", (1.4 * units.GM_SUN) / units.G, 12e3],
};
const DAY = 86400;
const FURTHEST = 8;
const LAPS = 6;

/** How fast a clock on a circle `out` radii from the middle goes against one on the ground, less 1: by its speed, by its height, by both, and in general relativity. */
export function rates(world, out) {
  const [, mass, R] = WORLDS[world];
  const r = out * R;
  const mu = units.G * mass;
  const v = Math.sqrt(mu / r);
  const { gamma } = SR.orbit.ofSpeed(r / units.C, v / units.C); // special relativity's, as for any ring of clocks that turns
  const [high, low] = [mu / (r * c2), mu / (R * c2)];
  const speed = -(v * v) / c2 / (1 + 1 / gamma); // 1/γ − 1, with no digits lost
  const height = (low - high) / (1 - low); // (1 − GM/rc²)/(1 − GM/Rc²) − 1
  const both = height + speed + height * speed;
  // √(1 − 3m/r)/√(1 − 2m/R) − 1, both roots from SRKit's formulas for general relativity. The difference is formed before the roots.
  const [up, down] = [1 / SR.gr.circularOrbitDtDtau(mass, r), SR.gr.staticDtauDt(mass, R)];
  const true_ = (2 * low - 3 * high) / (down * (up + down));
  return { r, v, period: (2 * Math.PI * r) / v, speed, height, both, true: true_, R };
}
const suited = (a) => (a < 1e-6 ? [1e-9, "ns"] : a < 1e-3 ? [1e-6, "µs"] : a < 1 ? [1e-3, "ms"] : a < 60 ? [1, "s"] : a < 3600 ? [60, "min"] : [3600, "h"]);
/** A length of time in words, from nanoseconds to hours. */
export function lasting(s) {
  const a = Math.abs(s);
  const sign = s < 0 ? "−" : "";
  const [unit, words] = suited(a);
  const n = a / unit;
  return `${n < 5e-3 ? "0" : sign + n.toFixed(n < 9.995 ? 2 : n < 99.95 ? 1 : 0)} ${words}`;
}

class Orbiter {
  t = 0;
  end = LAPS;
  constructor(params) { this.set(params); }
  set(params) {
    this.params = params;
    this.now = rates(params.world, params.out);
    const [, mass] = WORLDS[params.world];
    this.mu = units.G * mass;
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { now, mu, t, params } = this;
    const { X } = SR.gravity.kepler(mu, [now.r, 0, 0], [0, now.v, 0], (t % 1) * now.period);
    const counted = { both: now.both, speed: now.speed, height: now.height }[params.count];
    return { t, ...now, at: X.map((v) => v / now.R), out: params.out, counted, gained: counted * t * now.period, off: now.both / (now.true || 1) - 1, curve: this.curve(params.world) };
  }
  curve(world) {
    if (this.drawn?.world !== world) this.drawn = { world, list: Array.from({ length: 61 }, (_, i) => { const out = FURTHEST ** (i / 60); const { speed, height, both, true: true_ } = rates(world, out); return { out, speed, height, both, true: true_ }; }) };
    return this.drawn.list;
  }
}
const km = (v) => `${Math.round(v / 1e3).toLocaleString("en-AU")} km`;

export default define({
  name: "orbiter",
  about: "gravity",
  title: "The clock in orbit",
  tab: "Clock in orbit",
  line: "Its speed slows it, its height hurries it. Navigation needs both.",
  backends: ["js"],
  params: {
    world: choice("It goes round", [["earth", "The Earth"], ["dwarf", "Sirius B, a white dwarf"], ["neutron", "A neutron star"]], "earth"),
    out: range("At a distance from the middle of", [1.01, FURTHEST, 0.001], 4.168, { log: true, text: (v, p) => (p?.world === "earth" || !p ? `${v.toFixed(2)} radii, ${km((v - 1) * WORLDS.earth[2])} up` : `${v.toFixed(2)} radii`) }),
    count: choice("Count", [["both", "Speed and height"], ["speed", "Speed alone"], ["height", "Height alone"]], "both"),
  },
  presets: {
    "The Space Station": { world: "earth", out: 1.066, count: "both" },
    "Navigation satellites": { world: "earth", out: 4.168, count: "both" },
    "Where they cancel": { world: "earth", out: 1.5, count: "both" },
    "Round a neutron star": { world: "neutron", out: 1.5, count: "both" },
  },
  clock: { unit: "times round", pace: () => LAPS / 18, rest: 1, step: 0.1 },
  still: 2.1,
  simulate: (p) => new Orbiter(p),
  readings: ({ speed, height, both, true: t, off, v, period, gained }) => ({ speed: speed * DAY, height: height * DAY, both: both * DAY, exact: t * DAY, off, v, period, gained }),

  pictures: { stage: canvas(draw, {
    hint: "Drag along the curve to another orbit.",
    label: "On the left a clock on its orbit round the Earth, and one on the ground. On the right, how much the one in orbit gains in a day for every distance: a part below zero for its speed, one above for its height, and their sum, which crosses zero at one and a half radii, or a little nearer round a neutron star.",
    cursor: "default",
    hand: gentle({
      down(p, state, view) { state.keep.held = false; return pull(p, state, view); },
      move: pull,
      up(p, state) { state.keep.held = false; },
    }, {
      takes: (p, state) => p.x >= place(state).left - 30,
      near(p, state) {
        const { left, right } = place(state);
        return Math.abs(p.x - (left + ((right - left) * (state.params.out - 1)) / (FURTHEST - 1))) < 20;
      },
    }),
  }) },
  words: [
    STORY,
    "Special relativity has the moving clock run slow. Gravity adds that a clock high up runs fast, by $GM/(rc^2)$ less than the one below is held back. A low orbit is fast and hardly any higher, so its clock loses. Further out it is the other way round.",
    "Satellite navigation times light from clocks 20,000 km up. Left alone they would gain 38 millionths of a second a day, and light goes 11 km in that time.",
  ],
  tell: (f, { world, count }) => {
    const day = f.counted * DAY;
    const [name] = WORLDS[world];
    const way = Math.abs(day) < 5e-10 || Math.abs(f.counted) < 1e-9 * f.height ? 0 : day;
    const say = way === 0 ? "keeps time with the one on the ground" : `${way > 0 ? "gains" : "loses"} ${lasting(Math.abs(day))} a day`;
    return {
      story: count === "speed"
        ? `Special relativity alone: the clock goes round ${name} at ${(f.v / 1e3).toLocaleString("en-AU", { maximumFractionDigits: f.v < 1e5 ? 2 : 0 })} km/s and ${say}.`
        : count === "height"
          ? `The height alone: held up there at rest, the clock ${say}.`
          : `With both, the clock in orbit ${say}.${Math.abs(f.off) >= 0.05 && Math.abs(f.both) > 0.05 * f.height ? " So near a star this heavy that is no longer right." : ""}`,
      figure: [`${way > 0 ? "+" : ""}${lasting(day)}`, "a day is what the clock in orbit gains"],
      rows: [
        ["By its speed", `${lasting(f.speed * DAY)} a day`],
        ["By its height", `+${lasting(f.height * DAY)} a day`],
        ["Both, by general relativity", `${f.true > 0 ? "+" : ""}${lasting(f.true * DAY)} a day`],
        ["Wrong place after a day by", way === 0 ? "nothing" : km(Math.abs(day) * units.C)],
        ["Once round takes", lasting(f.period)],
        ["The sum is off by", Math.abs(f.true) < 1e-3 * f.height ? `${lasting((f.both - f.true) * DAY)} a day` : percent(f.off)],
        ["Can it be trusted here?", verdict(error(f))],
      ],
    };
  },
  notes: [
    ["What is computed", "The part for the speed is $1/\\gamma$, from SRKit's clocks on a ring that turns. The part for the height is $1 - GM/(rc^2)$ for each clock, which is what gravity adds at first order. Kepler's orbit, also SRKit's, gives the speed for the distance. The sum is the two rates multiplied together, less 1."],
    ["A correction, not general relativity", "What is left out goes as the square of $GM/(rc^2)$: a part in a billion of the sum for the Earth, one in a few thousand for a white dwarf. For a neutron star the parts themselves are out by a tenth or more, and the lab says so. The dashed line is general relativity's $\\sqrt{1 - 3GM/(rc^2)}$ against $\\sqrt{1 - 2GM/(Rc^2)}$, from SRKit's formulas for it."],
    ["Where they cancel", "At first order the sum is $GM/(Rc^2) - 3GM/(2rc^2)$, which is 0 at $r = 1.5\\,R$ for every round body. General relativity's own formula has its zero at exactly that place. The correction's has it there but for the terms of second order: nothing to notice for the Earth, a millisecond a day for the white dwarf, and for the neutron star nine minutes a day, with its zero at $1.45\\,R$."],
    ["What is left out", "The ground turns with the Earth, which costs the clock on the equator 0.1 µs a day, and the Earth is a little flat. Orbits are circles here. A real one takes the clock up and down, and its receiver has to put that right as well."],
  ],
});
/** The error as a share of the larger part, which stays sensible where the sum goes through zero. */
const error = (f) => (f.both - f.true) / Math.max(Math.abs(f.true), 0.2 * f.height, Math.abs(f.speed) * 0.5);
function place({ w, h, room, frame: { out } }) {
  const small = w < 560;
  const high = h - room;
  const half = small ? w * 0.42 : w * 0.46;
  const scale = Math.min(half - 30, high - 40) / 2 / Math.max(out, 2.4);
  const [left, right, top, low] = [half + (small ? 52 : 84), w - (small ? 10 : 24), small ? 20 : 34, high - (small ? 32 : 40)];
  return { small, high, x0: half / 2 + 4, y0: high / 2, scale, left, right, top, low, across: (out) => left + ((right - left) * (out - 1)) / (FURTHEST - 1) };
}
function pull(p, state, view) {
  const { left, right } = place(state);
  if (p.x < left - 30 && !state.keep.held) return false; // only on the graph
  state.keep.held = true;
  view.set({ out: Math.min(Math.max(1 + ((FURTHEST - 1) * (p.x - left)) / (right - left), 1.01), FURTHEST) });
}
function draw(c, state) {
  const { frame, params, theme, w } = state;
  const { small, x0, y0, scale, left, right, top, low, across } = place(state);
  const { at: [x, y], out, curve, R } = frame;
  const text = small ? 11 : 12;
  // The orbit to scale.
  disc(c, x0, y0, scale * out, null, theme.rule, 1.2);
  disc(c, x0, y0, 1.5 * scale, null, theme.rule, 1);
  disc(c, x0, y0, scale, theme.light ? theme.well : theme.mid ?? theme.soft, theme.soft, 1.2);
  const p = [x0 + scale * x, y0 - scale * y];
  const a = Math.atan2(y, x);
  arrow(c, p, [p[0] - Math.sin(a) * 26, p[1] - Math.cos(a) * 26], theme.soft, 1.6, 7);
  disc(c, ...p, 5, theme.strong, theme.paper, 1.5);
  disc(c, x0, y0 - scale, 3.5, theme.strong, theme.paper, 1);
  if (!small && out > 1.6) inside(c, theme, params.world === "earth" ? "clocks agree at 1.5 radii" : "clocks agree at 1.5 radii in general relativity", x0, y0 + 1.5 * scale + 16, w, { align: "center", size: 11, colour: theme.soft });

  // What it gains in a day, for every distance.
  const last = curve.at(-1);
  const [most, least] = [last.height * 1.08, curve[0].speed * 1.15];
  const up = (v) => low - ((low - top) * (v - least)) / (most - least);
  c.font = `${text}px ${SANS}`;
  c.textBaseline = "alphabetic";
  polyline(c, [[left, up(0)], [right, up(0)]], theme.soft, 1.2);
  const [unit, word] = suited(most * DAY);
  const step = nice(((most - least) * DAY) / unit / 5) * unit;
  for (let v = Math.ceil((least * DAY) / step) * step; v <= most * DAY; v += step) {
    const zero = Math.abs(v) < step / 2;
    if (!zero) polyline(c, [[left, up(v / DAY)], [right, up(v / DAY)]], theme.line, 1);
    c.fillStyle = theme.soft;
    c.textAlign = "right";
    c.fillText(zero ? "0" : `${v < 0 ? "−" : ""}${+Math.abs(v / unit).toFixed(1)} ${word}`, left - 6, up(v / DAY) + 4);
  }
  c.textAlign = "center";
  for (let r = 1; r <= FURTHEST; r += small ? 2 : 1) c.fillText(String(r), across(r), low + 15);
  c.fillText(small ? "radii out" : "distance from the middle, in radii", (left + right) / 2, low + (small ? 28 : 32));
  label(c, theme, small ? "gained in a day" : "what the clock in orbit gains in a day", left, top - (small ? 8 : 16), { size: text, colour: theme.soft });
  const on = (k) => params.count === "both" || params.count === k;
  c.save();
  c.beginPath();
  c.rect(left, top, right - left, low - top);
  c.clip();
  const line = (k, style, width, dash) => polyline(c, curve.map((q) => [across(q.out), up(q[k])]), style, width, dash);
  line("height", on("height") ? theme.ink : theme.rule, 1.5, [2, 5]);
  line("speed", on("speed") ? theme.ink : theme.rule, 1.5, [2, 5]);
  if (params.count === "both") {
    line("true", theme.ink, 1.5, [9, 6]);
    line("both", theme.strong, 2.6);
  }
  c.restore();
  const mid = across(small ? 6 : 6.4);
  label(c, theme, "height", mid, up(curve.find((q) => q.out > 6.2).height) - 8, { size: text, colour: on("height") ? theme.ink : theme.soft });
  label(c, theme, "speed", mid, up(curve.find((q) => q.out > 6.2).speed) + 18, { size: text, colour: on("speed") ? theme.ink : theme.soft });
  polyline(c, [[across(out), top], [across(out), low]], theme.rule, 1);
  disc(c, across(out), up(frame.counted), 5.5, theme.strong, theme.paper, 1.5);
  inside(c, theme, `${frame.counted > 0 ? "+" : ""}${lasting(frame.counted * DAY)}`, across(out) + 9, up(frame.counted) + (frame.counted > 0 ? 20 : -8), w, { size: text + 1, colour: theme.strong });
  if (params.count === "both") doubt(c, theme, w, error(frame));
}
const nice = (v) => {
  const ten = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 5, 10].find((n) => n * ten >= v) * ten;
};
