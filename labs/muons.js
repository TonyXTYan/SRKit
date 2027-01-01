// Muons made high in the air live for two millionths of a second, and yet they reach the ground. SRKit gives each one's own clock on the way down.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { inside, label } from "./parts/draw.js";
import { mix, over } from "./parts/over.js";
import { straight } from "./parts/slice.js";
import { SECONDS, fast } from "./parts/units.js";

export const LIFE = 2.1969811; // microseconds, a muon's mean life at rest (Particle Data Group)
const C = 0.299792458; // kilometres in a microsecond
const MANY = 400;
const SPREAD = 0.55; // of the fall's time over which they are made
const BUNCH = 0.2; // the same for the muons' own frame, in which a shower of 27 µs would be 130 km long and have hardly three in the air at once: there they are made close together
const AFTER = 0.05; // and how long that run goes on once the ground has met the last, so that there is something to read

/** A fall of `height` kilometres at `speed`: how long it takes for the ground and for the muon, and which share of them lives to its end. */
export function fall(speed, height) {
  const t = height / (speed * C);
  const line = straight([0, 0], speed, 0, 1e4);
  const tau = line.tau(t * C) / C; // the line is in kilometres and kilometres of light time
  line.free();
  return { time: t, tau, gamma: t / tau, share: Math.exp(-tau / LIFE), without: Math.exp(-t / LIFE) };
}

/** True for the frame of the muons. A world in which clocks on the move did not run slow would have no such thing. */
const ownFrame = ({ frame, clocks }) => frame === "muon" && clocks === "slow";

class Shower {
  t = 0;
  constructor(params, random) {
    // Each has a place, a time to be made, and a life of its own on its own clock.
    this.all = Array.from({ length: MANY }, (_, i) => ({ x: random(), born: (i + random()) / MANY, life: -Math.log(1 - random()) * LIFE }));
    this.set(params);
  }
  set(params) {
    const share = this.it ? this.t / this.end : 0;
    this.params = params;
    this.it = fall(params.speed, params.height);
    this.own = ownFrame(params);
    this.spread = this.own ? BUNCH : SPREAD;
    this.fall = this.own ? this.it.tau : this.it.time; // by the clocks of the frame
    this.t = share * this.end;
    return true;
  }
  get end() { return this.fall * (1 + this.spread + (this.own ? AFTER : 0)); }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { it, t, own, spread, params: { clocks } } = this;
    const slow = clocks === "slow" && !own ? it.gamma : 1;
    let [made, there, gone] = [0, 0, 0];
    const muons = this.all.map(({ x, born, life }) => {
      const since = t - born * this.fall * spread;
      if (since < 0) return null;
      made++;
      const lives = life * slow; // by the clocks of the frame
      const end = Math.min(lives, this.fall);
      const down = Math.min(since, end) / this.fall;
      const state = since < end ? "on" : lives < this.fall ? "gone" : "there";
      if (state === "gone") gone++;
      if (state === "there") there++;
      return { x, born, down, state, age: since - end, tau: Math.min(since, end) / slow };
    });
    return { t, own, muons, made, there, gone, ...it, fall: this.fall, came: t / this.fall, expect: clocks === "slow" ? it.share : it.without, length: this.params.height / it.gamma };
  }
}

export default define({
  name: "muons",
  title: "Muons that reach the ground",
  tab: "Muons",
  line: "They live long enough to fall 660 metres. They fall 15 kilometres.",
  backends: ["js"],
  params: {
    speed: range("Their speed", [0.9, 0.9995, 0.0005], 0.998, { of: "speed", text: (v) => `$${v.toFixed(4)}\\,c$`, exact: true, unit: "c" }),
    height: range("Made at a height of", [2, 20, 0.5], 15, { text: (v) => `${v.toFixed(1)} km` }),
    clocks: choice("Their clocks", [["slow", "Run slow, as they do"], ["same", "What if they did not"]], "slow"),
    frame: choice("The picture is for", [["ground", "The ground"], ["muon", "The muons"]], "ground", { when: (p) => p.clocks === "slow" }),
  },
  presets: {
    "As it is": { speed: 0.998, height: 15, clocks: "slow", frame: "ground" },
    "As the muons have it": { speed: 0.998, height: 15, clocks: "slow", frame: "muon" },
    "What if clocks did not run slow": { speed: 0.998, height: 15, clocks: "same" },
    "From a mountain, 2 km": { speed: 0.995, height: 2, clocks: "slow" },
  },
  units: SECONDS,
  clock: { unit: "µs", pace: (p, run) => run.end / 10, rest: 2, step: 2 },
  still: (p) => (ownFrame(p) ? fall(p.speed, p.height).tau * 0.6 : fall(p.speed, p.height).time * 1.12),
  simulate: (p, { random }) => new Shower(p, random),
  readings: ({ t, time, made, there, gone, gamma, tau, share, without }) => ({ t, made, there, gone, gamma, fall_ground: time, fall_own: tau, share, without }),

  pictures: { stage: over(canvas(draw, {
    numbers: true,
    label: "Air from the ground up to where muons are made. Muons fall as short bright strokes, and each ends in a small flash at a height of its own, or gets to the ground and is counted there. In the muons' own frame they stand still, and a thin layer of air goes up past them with the ground under it.",
  }), (p) => (ownFrame(p) ? 1 : 0)) },
  words: [
    STORY,
    "To the ground a muon's clock runs slow, by γ, so it lives longer than one at rest. To the muon its own clock is right and it is the air that is short: 15 kilometres are less than one. Either way the same ones get through.",
    "Rossi and Hall measured it in 1941, by counting muons in Denver and higher up on a mountain. About one muon goes through each square centimetre of you every minute.",
  ],
  tell: ({ made, there, tau, gamma, share, without, length, time, muons, own }, { clocks, speed }, say) => {
    const done = muons.every((m) => m && m.state !== "on");
    const seen = `${there} of ${MANY} got to the ground, where ${Math.round(100 * share)}% were to be expected.`;
    return {
      story: clocks === "same"
        ? `If their clocks kept time with ours, ${(100 * without).toPrecision(2)}% would live to reach the ground. ${done ? `Here ${there} of ${MANY} did.` : ""}`
        : own
          ? done
            ? `${seen} They are the same ones as for the ground. Their clocks were right all along, and the air was short.`
            : `For the muons it is the ground that comes, at ${fast(say, speed, 4)}, and the air over it is ${length.toFixed(2)} km thick. It is there in ${tau.toFixed(1)} µs, ${(tau / LIFE).toFixed(1)} of their mean lives.`
          : done
          ? `${seen} Without slow clocks it would be ${(100 * without).toPrecision(2)}%.`
          : `By the ground's clock the fall takes ${time.toFixed(1)} µs, which is ${(time / LIFE).toFixed(0)} mean lives of a muon at rest. By the muon's own it takes ${tau.toFixed(1)} µs.`,
      figure: [`${there} of ${made}`, `made so far ${there === 1 ? "has" : "have"} reached the ground`],
      rows: [
        ["A muon's mean life at rest", `${LIFE.toFixed(3)} µs`],
        ["The fall, by its own clock", `${tau.toFixed(2)} µs`],
        ["How slow its clock runs", `${gamma.toFixed(1)}×`],
        ["The air, as the muon has it", `${length.toFixed(2)} km thick`],
        ["Share that gets through", `${(100 * (clocks === "slow" ? share : without)).toPrecision(3)}%`],
      ],
    };
  },
  notes: [
    ["What is computed", "SRKit gives the proper time of the fall. Each of the 400 muons then has a life drawn at random, as radioactive decay has it with a mean of 2.197 µs, and lives it by its own clock."],
    ["Why these numbers", "Muons are made by cosmic rays, mostly at around 15 km. A typical one at the ground has an energy of 4 GeV, a γ of nearly 40. At $0.998\\,c$ γ is 16."],
    ["As the muons have it", "In their frame each stands where it was made, when the top of the air went by, and lives as long as at rest. All lengths along the way are γ times shorter for them, of the air and of the marks on it. The picture is enlarged to fit, and only a bunch made close together is in it. The shower that the ground has in the other picture would be spread over a hundred kilometres for them. On the way from one picture to the other everything goes straight to its new place, which is a drawing and nobody's frame."],
    ["What is left out", "Real muons are made at many heights and speeds and lose some 2 GeV in the air, so that they slow down on the way. All of these fall straight down at one speed."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w, h, room, over: to } = state;
  const small = w < 560;
  const text = small ? 11 : 12;
  const [top, ground] = [26, h - room - (small ? 30 : 36)];
  const [left, right] = [small ? 44 : 64, w - (small ? 12 : 24)];
  // For the ground the air stands still, from `top` to `ground`. For the muons it goes up past the line on which the first of them stand, and it is as thick as leaves room for all of its way.
  const thick = (ground - top) / (2 + BUNCH + AFTER);
  const line = ground - thick;
  const air = (down) => mix(top + down * (ground - top), line + (down - frame.came) * thick, to);
  const floor = air(1);
  c.font = `${text}px ${SANS}`;
  if (to > 0) {
    c.fillStyle = theme.veil(0.07 * to);
    c.fillRect(left, air(0), right - left, floor - air(0));
  }
  // Heights, by the ground's measure.
  const step = params.height > 9 ? 5 : params.height > 4 ? 2 : 1;
  for (let k = 0; k <= params.height + 1e-9; k += step) {
    const at = air(1 - k / params.height);
    polyline(c, [[left - 5, at], [right, at]], theme.line, 1);
    label(c, theme, `${k} km`, left - 10, at + 4, { align: "right", size: text, colour: theme.soft });
  }
  polyline(c, [[left - 5, air(0)], [right, air(0)]], theme.rule, 1.2, [4, 5]);
  polyline(c, [[left - 5, floor], [right, floor]], theme.strong, 2);
  for (const m of frame.muons) {
    if (!m) continue;
    const [px, py] = [left + 8 + m.x * (right - left - 16), mix(top + m.down * (ground - top), line - m.born * BUNCH * thick, to)];
    if (m.state === "on") {
      if (to < 1) polyline(c, [[px, Math.max(top, py - 16 * (1 - to))], [px, py]], theme.veil(0.5), 1.6);
      disc(c, px, py, 2.2, theme.strong);
    } else if (m.state === "gone") {
      const age = m.age / (frame.fall * 0.05);
      if (age < 1) disc(c, px, py, 2 + 6 * age, null, theme.veil(0.8 * (1 - age)), 1.3);
      disc(c, px, py, 1.1, theme.rule);
    } else disc(c, px, floor + 5, 2.6, theme.strong);
  }
  const from = params.clocks === "slow" ? frame.gamma : 1;
  const mean = (LIFE * from * params.speed * C) / params.height;
  if (mean < 1) {
    polyline(c, [[left, air(mean)], [right, air(mean)]], theme.ink, 1.3, [7, 5]);
    inside(c, theme, to > 0.5 ? "how much goes by in a mean life" : "how far one gets in a mean life", right - 6, air(mean) - 6, w, { align: "right", size: text, colour: theme.ink });
  }
  if (to > 0.5) inside(c, theme, `the air: ${frame.length.toFixed(2)} km thick`, left + 8, air(0) + text + 6, w, { size: text, colour: theme.strong });
  inside(c, theme, `reached the ground: ${frame.there} of ${frame.made}`, (left + right) / 2, ground + (small ? 23 : 27), w, { align: "center", size: small ? 12 : 14, colour: theme.strong });
}
