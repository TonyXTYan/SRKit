// Radar past the Sun: the echo of a planet that goes behind the Sun comes back later than the distance says, by up to a fifth of a thousandth of a
// second. SRKit's correction gives the light its way and its time, and Irwin Shapiro's measurement of 1964 to 1971 is what it is about.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { inside, label } from "./parts/draw.js";
import * as exact from "./parts/exact.js";
import { delay } from "./parts/gravity.js";
import { percent, verdict } from "./parts/trust.js";
import SR from "./srkit.js";

const { units } = SR;
const M = units.GM_SUN / units.C ** 2; // metres
const AU = units.AU / M;
const RADIUS = units.R_SUN / M;
const MICRO = (1e6 * M) / units.C; // GM/c³ in microseconds
const SUN = units.GM_SUN / units.G;
const POINTS = 25; // of the curve, on either side of the middle
/** Distances from the Sun in AU, taken as circles in one plane but for the little that the beam misses the Sun by. */
const PLANETS = { mercury: ["Mercury", 0.3871, 12], venus: ["Venus", 0.7233, 60], mars: ["Mars", 1.5237, 60], saturn: ["Saturn", 9.537, 16] };

/** The echo so many days from when the planet is behind the Sun: how close the beam goes by, in radii of the Sun, and how late it is, in microseconds. */
export function echo({ planet, miss }, days, { true_ = false } = {}) {
  const [, far] = PLANETS[planet];
  const turn = 2 * Math.PI * (1 - far ** -1.5) * (days / 365.25); // what the planet gains on the Earth
  const up = miss * RADIUS * (1 + far); // so that the beam misses the Sun's middle by that much, at the least
  const [e, p] = [[AU, 0, 0], [-far * AU * Math.cos(turn), far * AU * Math.sin(turn), up]];
  const [r1, r2] = [AU, Math.hypot(...p)];
  const [s, across] = [Math.hypot(e[0] - p[0], p[1], p[2]), AU * Math.hypot(p[1], p[2])]; // twice the triangle's surface
  const height = across / s;
  const round = Math.PI - Math.asin(Math.min(across / (r1 * r2), 1));
  const beyond = r1 * r1 > height * height && r2 * r2 + s * s > r1 * r1; // the beam goes past the Sun, and not only towards it
  const late = beyond ? 2 * delay(r1, r2, round) * MICRO : null;
  const out = { days, close: height / RADIUS, late, trip: (2 * s * MICRO) / 1e6, at: [Math.cos(turn), Math.sin(turn)] };
  if (!true_) return out;
  const more = 2 * exact.delay(r1, r2, round) * MICRO;
  return { ...out, true: more, formula: 2e6 * SR.gr.shapiroDelay(SUN, r1 * M, r2 * M, height * M), off: late / more - 1 };
}

class Echo {
  t = 0;
  constructor(params) { this.set(params); }
  set(params) {
    const share = this.params ? this.t / this.end : 0;
    this.params = params;
    [, this.far, this.half] = PLANETS[params.planet];
    this.end = 2 * this.half;
    this.t = share * this.end;
    // Close together where the planet is behind the Sun, because there the echo changes fast.
    this.curve = Array.from({ length: 2 * POINTS + 1 }, (_, i) => {
      const u = i / POINTS - 1;
      return echo(params, this.half * Math.sign(u) * Math.abs(u) ** 2.4);
    });
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const now = echo(this.params, this.t - this.half, { true_: true });
    return { t: this.t, half: this.half, far: this.far, curve: this.curve, ...now, most: Math.max(...this.curve.map((p) => p.late)) };
  }
}
const day = (d) => (Math.abs(d) < 0.05 ? "behind the Sun" : `${Math.abs(d).toFixed(Math.abs(d) < 9.95 ? 1 : 0)} days ${d < 0 ? "before" : "after"}`);
const micro = (v) => `${v.toFixed(v < 9.95 ? 2 : 1)} µs`;

export default define({
  name: "radar",
  about: "gravity",
  title: "The late radar echo",
  tab: "Late radar echo",
  line: "A planet goes behind the Sun, and its echo is late by 200 millionths of a second.",
  backends: ["js"],
  params: {
    planet: choice("Radar goes to", [["mercury", "Mercury"], ["venus", "Venus"], ["mars", "Mars"], ["saturn", "Saturn"]], "venus"),
    miss: range("The beam gets as close to the Sun as", [1.05, 12, 0.05], 1.6, { log: true, text: (v) => `${v.toFixed(2)} of its radii` }),
    law: choice("Light goes by", [["both", "SRKit's correction"], ["none", "Special relativity alone"]], "both", { look: true }),
  },
  presets: {
    "Venus": { planet: "venus", miss: 1.6 },
    "Cassini, on its way to Saturn": { planet: "saturn", miss: 1.6 },
    "Just past the Sun's edge": { planet: "mars", miss: 1.05 },
  },
  clock: { unit: "days", pace: (p, run) => run.end / 14, rest: 1.5, step: 1 },
  scrub: { label: "Day", step: 0.25, text: (t, p) => day(t - PLANETS[p.planet][2]) },
  still: (p) => PLANETS[p.planet][2] * 1.12,
  simulate: (p) => new Echo(p),
  readings: ({ late, close, trip, true: t, formula, off }) => ({ late, close, trip, exact: t, formula, off }),

  pictures: { stage: canvas(draw, {
    label: "Above, the Earth and a planet on either side of the Sun, seen from above, with the radar beam between them. Below, how late the echo is, day by day: a sharp peak on the day when the beam goes by next to the Sun. The left and right arrow keys go by a day.",
    cursor: "ew-resize",
    hand: {
      cursor: "ew-resize",
      key(name, state, view) {
        const by = { ArrowLeft: -1, ArrowRight: 1 }[name];
        if (!by) return false;
        view.seek(Math.min(Math.max(view.t + by, 0), view.end));
      },
    },
    touch: (x, y, state) => { const { left, wide } = place(state); return ((x - left) / wide) * 2 * state.frame.half; },
  }) },
  words: [
    STORY,
    "Light is slower near a mass, for somebody who times it from far away with their own clock and ruler. The beam also goes a slightly longer way, but that hardly counts.",
    "Irwin Shapiro saw in 1964 that radar was just good enough to notice. The echoes of Venus and Mercury showed it by 1968, and in 2002 radio to the Cassini probe agreed with general relativity to two parts in 100,000.",
    "Drag along the days, or go by one at a time with the left and right arrow keys.",
  ],
  tell: (f, { planet, law }) => ({
    story: law === "none"
      ? "By special relativity alone light goes at $c$ everywhere, and the echo comes exactly when the distance says."
      : `The beam passes ${f.close < 20 ? f.close.toFixed(1) : f.close.toFixed(0)} of the Sun's radii from its middle, and the echo of ${PLANETS[planet][0]} is ${micro(f.late)} late.`,
    figure: law === "none" ? ["0 µs", "late, as light always goes at c"] : [micro(f.late), "is how late the echo is, by SRKit's correction"],
    rows: [
      ["There and back takes", `${(f.trip / 60).toFixed(1)} minutes`],
      ...(law === "none" ? [] : [
        ["Late by general relativity", micro(f.true)],
        ["and by Shapiro's formula", micro(f.formula)],
        ["As if the planet were further by", `${((f.late * units.C) / 2e9).toFixed(1)} km`],
        ["The correction is off by", percent(Math.abs(f.off) < 1e-6 ? 0 : f.off)],
        ["Can it be trusted here?", verdict(f.off)],
      ]),
    ],
  }),
  notes: [
    ["What is computed", "SRKit sends a ray, a body of no mass at the speed of light, from the Earth to the planet in flat space, under Newton's pull and the first post-Newtonian terms. It is aimed so that it gets there. What it takes beyond the distance over $c$, twice, is how late the echo is. The curve is 51 such rays."],
    ["A correction, not general relativity", "Near the Sun $GM/(rc^2)$ is at most two millionths, so what the correction leaves out is less than a billionth of a second here. Next to a neutron star it would not do. That is for the other labs."],
    ["What late means", "Nobody can put a ruler from here to Venus past the Sun. What is measured is how the echo's time changes over months, against the orbits. How late it is on any one day depends on how distances are counted. Here they are harmonic ones, and by Schwarzschild's it would be 20 µs less on every day."],
    ["What is left out", "Both planets stand still while the beam is under way, and their orbits are circles. The gas around the Sun delays radio waves as well, by more than this at low frequencies, and has to be taken out. The Earth's clock runs slow by a hundred-millionth, which is not counted."],
  ],
});

function place({ w, h, room }) {
  const small = w < 560;
  const high = h - room;
  const top = Math.round(high * (small ? 0.42 : 0.46));
  return { small, high, top, left: small ? 44 : 62, wide: w - (small ? 56 : 86), low: high - (small ? 24 : 30) };
}
function draw(c, state) {
  const { frame, params, theme, w } = state;
  const { small, top, left, wide, low } = place(state);
  const { half, days, late, curve, at: [cos, sin], far, close, most } = frame;
  const text = small ? 11 : 12;
  const plain = params.law === "none";

  // From above, to scale but for the bodies themselves.
  const span = 1 + far;
  const scale = Math.min((w * 0.84) / span, far > 3 ? Infinity : (top - 24) / (2 * Math.max(1, Math.min(far, 1.2)) * 0.62));
  const y0 = top / 2 + 4;
  const sun = w / 2 + ((far - 1) * scale) / 2;
  const earth = [sun + scale, y0];
  const planet = [sun - scale * far * cos, y0 - scale * far * sin];
  c.save();
  c.beginPath();
  c.rect(0, 0, w, top);
  c.clip();
  for (const r of [1, far]) disc(c, sun, y0, r * scale, null, theme.rule, 1);
  disc(c, sun, y0, 26, theme.veil(0.1));
  disc(c, sun, y0, 9, theme.strong);
  polyline(c, [earth, planet], plain ? theme.soft : theme.strong, 1.8);
  // A pulse on its way out and another on its way back, only to show which way it goes: the picture's days are far too long for a real one.
  const way = ((frame.t / (2 * half)) * 40) % 2;
  const k = way < 1 ? way : 2 - way;
  disc(c, ...earth.map((v, i) => v + k * (planet[i] - v)), 3.4, theme.strong, theme.paper, 1.5);
  disc(c, ...earth, 6, theme.ink);
  disc(c, ...planet, 5, theme.ink);
  c.restore();
  inside(c, theme, "Earth", earth[0], earth[1] + 22, w, { align: "center", size: text, colour: theme.soft });
  inside(c, theme, PLANETS[params.planet][0], planet[0], Math.min(planet[1] + 22, top - 4), w, { align: "center", size: text, colour: theme.soft });
  inside(c, theme, `${close < 20 ? close.toFixed(1) : close.toFixed(0)} radii from the middle`, sun, small ? 14 : y0 - 18, w, { align: "center", size: text, colour: theme.ink });

  // Day by day.
  const above = top + (small ? 16 : 24);
  const tall = Math.max(50, Math.ceil((most * 1.1) / 50) * 50);
  const x = (d) => left + wide * (0.5 + d / (2 * half));
  const y = (v) => low - ((low - above) * v) / tall;
  c.font = `${text}px ${SANS}`;
  c.textAlign = "right";
  c.textBaseline = "alphabetic";
  c.fillStyle = theme.soft;
  const step = tall > 200 ? 100 : 50;
  for (let v = 0; v <= tall; v += step) {
    polyline(c, [[left, y(v)], [left + wide, y(v)]], v ? theme.line : theme.rule, 1);
    c.fillText(`${v}${small ? "" : " µs"}`, left - 6, y(v) + 4);
  }
  c.textAlign = "center";
  for (const d of [-half, -half / 2, 0, half / 2, half]) c.fillText(d ? `${d > 0 ? "+" : "−"}${Math.abs(d)}` : "behind the Sun", x(d), low + 16);
  label(c, theme, small ? "echo late by, µs" : "how late the echo is, day by day", left + 6, above + 2, { size: text, colour: theme.soft });
  polyline(c, curve.map((p) => [x(p.days), y(p.late)]), plain ? theme.rule : theme.strong, plain ? 1.2 : 2.4, plain ? [3, 5] : []);
  polyline(c, [[left, y(0)], [left + wide, y(0)]], plain ? theme.strong : theme.soft, plain ? 2.4 : 1.2, plain ? [] : [1, 4]);
  polyline(c, [[x(days), low], [x(days), above]], theme.rule, 1);
  const here = plain ? 0 : late;
  disc(c, x(days), y(here), 5.5, theme.strong, theme.paper, 1.5);
  inside(c, theme, micro(here), x(days) + 10, y(here) - 8, w, { size: text + 1, colour: theme.strong });
}
