// Two stars whose pull takes time to get from one to the other. If each were pulled to where the other was when the pull set out, they would speed
// up and fly apart, as Laplace found. SRKit can do that, and also what general relativity does instead: point to where the other has got to.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { arrow, inside, label } from "./parts/draw.js";
import { doubt, percent } from "./parts/trust.js";
import { SECONDS } from "./parts/units.js";
import SR from "./srkit.js";

const TURN = 2 * Math.PI;
const LAPS = 5;
const EACH = 96; // places kept of a lap
const FINE = 6; // SRKit's steps from one to the next
const BOUND = 0.125; // GMm/2r, the energy that keeps them together, with G, both masses' sum and the distance 1

/** The run: two equal masses a distance 1 apart that go round once in 2π, `speed` being each one's in light's. */
export function pairing({ speed, pull }, laps = LAPS) {
  const c = 0.5 / speed;
  const sim = new SR.gravity.Nbody({ g: 1, c, propagation: pull });
  sim.add(0.5, [0.5, 0, 0], [0, 0.5, 0]);
  sim.add(0.5, [-0.5, 0, 0], [0, -0.5, 0]);
  const list = [];
  const { energy } = sim.invariants();
  for (let i = 0; i <= laps * EACH; i++) {
    if (i) sim.step(TURN / EACH / FINE, FINE);
    const s = sim.state();
    list.push({ x: s[1], y: s[2], x2: s[8], y2: s[9], gained: (sim.invariants().energy - energy) / BOUND });
  }
  sim.free();
  return { c, list };
}
/** By how much of that energy a real pair would lose each lap to gravitational waves: Peters' formula for a circle of equal masses, 643 (v/c)⁵. */
export const waves = (speed) => ((TURN * 0.4) / BOUND) * (speed / 0.5) ** 5;

class Pairing {
  t = 0;
  end = LAPS;
  constructor(params) { this.set(params); }
  set(params) {
    this.params = params;
    Object.assign(this, pairing(params));
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  /** Where they are after so many laps, or before the start, when they went round on a circle. */
  at(laps) {
    if (laps < 0) return { x: Math.cos(TURN * laps) / 2, y: Math.sin(TURN * laps) / 2, x2: -Math.cos(TURN * laps) / 2, y2: -Math.sin(TURN * laps) / 2, gained: 0 };
    const k = Math.min(laps * EACH, this.list.length - 1 - 1e-9);
    const i = Math.floor(k);
    const [a, b] = [this.list[i], this.list[i + 1]];
    return Object.fromEntries(Object.keys(a).map((key) => [key, a[key] + (b[key] - a[key]) * (k - i)]));
  }
  frame() {
    const { t, c, list, params } = this;
    const now = this.at(t);
    // When the pull that is felt now left the other one: a few steps of the light's way over the distance.
    let was = now;
    for (let i = 0; i < 12; i++) was = this.at(t - Math.hypot(now.x - was.x2, now.y - was.y2) / c / TURN);
    const apart = Math.hypot(now.x - now.x2, now.y - now.y2);
    return { t, ...now, was: [was.x2, was.y2], apart, list, c, waves: waves(params.speed), each: this.at(1).gained, rule: 4 * Math.PI * params.speed };
  }
}

export default define({
  name: "laplace",
  about: "gravity",
  title: "Pulled to where it was",
  tab: "Late gravity",
  line: "If gravity pointed to where things were, every orbit would fly apart.",
  backends: ["js"],
  params: {
    pull: choice("Each star is pulled to where the other", [["retarded", "Was, when the pull left it"], ["extrapolated", "Has got to since, going by that"], ["instant", "Is, at once"]], "retarded"),
    speed: range("How fast each goes", [0.002, 0.15, 0.001], 0.03, { log: true, of: "speed", text: (v) => `$${v.toFixed(3)}\\,c$` }),
    arrows: choice("The pull", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true }),
  },
  presets: {
    "As Laplace thought of it": { pull: "retarded", speed: 0.03 },
    "As it is": { pull: "extrapolated", speed: 0.03 },
    "Faster stars": { pull: "retarded", speed: 0.12 },
  },
  units: SECONDS,
  clock: { unit: "times round", pace: () => LAPS / 16, rest: 1.5, step: 0.05 },
  still: 2.3,
  simulate: (p) => new Pairing(p),
  readings: ({ gained, each, apart, rule, waves: w }) => ({ gained, each, apart, rule, waves: w }),

  pictures: { stage: canvas(draw, {
    label: "Two equal stars go round each other. The pull on one points a little behind the other, to where that was. It speeds them up, and lap by lap they get further apart. A small graph shows the energy they gain.",
  }) },
  words: [
    STORY,
    "The other star was a bit further back when the pull left it. So the pull has a small part along the way each star goes, and pushes it on.",
    "Laplace saw this in 1805. As the planets don't fly off, he said that gravity had to be millions of times faster than light. It isn't. In general relativity what sets out from a star knows how it was moving, and points to where it will have got to.",
  ],
  tell: (f, { pull, speed }) => ({
    story: pull === "retarded"
      ? f.apart > 3
        ? "They have flown apart. The pull to where the other was has pushed each on until it got away."
        : `The pull points ${((speed * 180) / Math.PI).toFixed(1)}° behind the other star, and gives them ${percent(f.each).slice(1)} of the energy that holds them in the first lap.`
      : pull === "extrapolated"
        ? "The pull takes just as long to get there. But it points to where the other has got to by now, so the orbit holds."
        : "Newton's gravity: the pull is there at once, whatever the distance, and the orbit closes.",
    figure: [Math.abs(f.each) < 5e-6 ? "0%" : percent(f.each), "of the energy that holds them is gained in the first lap"],
    rows: [
      ...(pull === "retarded" ? [["At the rate it starts with, $4\\pi v/c$", percent(f.rule)]] : []),
      ["The pull is on its way for", pull === "instant" ? "no time" : `${((100 / f.c) / TURN).toFixed(2)}% of a lap`],
      ["They are apart by", `${f.apart.toFixed(3)} of the first distance`],
      ["Gravitational waves would take", `${percent(f.waves).slice(1)} a lap`],
      ["Can it be trusted here?", pull === "extrapolated" ? (f.waves < 0.01 ? "Yes, but for the waves above" : "No, the waves count here") : pull === "retarded" ? "Never: nature doesn't do this" : "As far as Newton's gravity can"],
    ],
  }),
  notes: [
    ["What is computed", "SRKit moves both stars by Newton's force, which travels at $c$. It finds when the pull that arrives now set out, from the other star's own past. Then it points the pull either to where that star was, or to where its place, speed and acceleration at that time would have brought it by now."],
    ["A rule put on special relativity", "In general relativity this cancelling comes out of Einstein's equations (Carlip, 2000). Here it is put in by hand, and only the force is Newton's. Without the first corrections of the other labs the orbit doesn't turn, and what is left of the delay changes its energy by about $29\\,(v/c)^5$ a lap."],
    ["What is left out", "A real pair sends out gravitational waves, loses $643\\,(v/c)^5$ of the energy that holds it each lap and spirals in. That is not in SRKit's correction. The panel has it, because from a tenth of $c$ on it can't be left out."],
    ["How it is checked", "What a pair gains in one lap at $v/c = 0.0005$ is a row of SRKit's oracle, 0.63%, and comes out as 0.62%."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w, h, room } = state;
  const { t, x, y, x2, y2, was, list } = frame;
  const small = w < 560;
  const high = h - room;
  const text = small ? 11 : 12;
  const wide = small ? w : w - 210;
  const [x0, y0] = [wide / 2, high / 2];
  const scale = Math.min(high - 20, wide - 20) / 3; // room for three times the first distance
  const at = (a, b) => [x0 + scale * a, y0 - scale * b];
  const now = Math.min(Math.floor(t * EACH), list.length - 1);
  c.save();
  c.beginPath();
  c.rect(0, 0, w, high);
  c.clip();
  disc(c, x0, y0, scale / 2, null, theme.rule, 1);
  for (const [a, b, style] of [["x2", "y2", theme.rule], ["x", "y", theme.soft]]) polyline(c, [...list.slice(0, now + 1).map((p) => at(p[a], p[b])), at(frame[a], frame[b])], style, 1.6);
  if (params.arrows === "yes" && params.pull !== "instant") {
    const [from, to] = [at(x, y), at(...was)];
    disc(c, ...to, 7, null, theme.soft, 1.4);
    if (!small) inside(c, theme, "was here", to[0] + (was[0] > 0 ? 12 : -12), to[1] + 18, w, { size: 11, align: was[0] > 0 ? "left" : "right", colour: theme.soft });
    if (params.pull === "retarded") polyline(c, [from, to], theme.line, 1, [3, 4]);
  }
  if (params.arrows === "yes") {
    const [a, b] = params.pull === "retarded" ? was : [x2, y2];
    const [from, to] = [at(x, y), at(a, b)];
    const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    const long = Math.min(scale * 0.34 * Math.min(1, 1.2 / frame.apart ** 2), d * 0.8);
    arrow(c, from, [from[0] + ((to[0] - from[0]) / d) * long, from[1] + ((to[1] - from[1]) / d) * long], theme.strong, 2.4, 10);
  }
  disc(c, ...at(x2, y2), 8, theme.soft, theme.paper, 1.5);
  disc(c, ...at(x, y), 8, theme.strong, theme.paper, 1.5);
  c.restore();

  // The energy, lap by lap.
  const box = small ? [w - 118, 12, 106, 62] : [w - 214, high / 2 - 84, 176, 150];
  const [bx, by, bw, bh] = box;
  const most = Math.max(0.05, ...list.map((p) => p.gained)) * 1.1;
  const [ax, ay] = [(s) => bx + (bw * s) / LAPS, (v) => by + bh - (bh * Math.max(v, 0)) / most];
  c.fillStyle = theme.sheer(0.85);
  c.fillRect(bx - 6, by - 6, bw + 12, bh + 12);
  polyline(c, [[bx, by], [bx, by + bh], [bx + bw, by + bh]], theme.rule, 1);
  if (params.pull === "retarded") polyline(c, [[ax(0), ay(0)], [ax(Math.min(LAPS, most / frame.rule)), ay(Math.min(LAPS * frame.rule, most))]], theme.soft, 1.2, [2, 4]);
  polyline(c, list.map((p, i) => [ax(i / EACH), ay(p.gained)]), theme.rule, 1.4);
  polyline(c, [...list.slice(0, now + 1).map((p, i) => [ax(i / EACH), ay(p.gained)]), [ax(t), ay(frame.gained)]], theme.strong, 2.2);
  disc(c, ax(t), ay(frame.gained), 4, theme.strong);
  c.font = `${text}px ${SANS}`;
  if (!small) {
    label(c, theme, "energy gained", bx, by - 26, { size: 12, colour: theme.soft });
    label(c, theme, "of what holds them", bx, by - 11, { size: 12, colour: theme.soft });
    label(c, theme, `${LAPS} laps`, bx + bw - 36, by + bh + 18, { size: 12, colour: theme.soft });
  }
  inside(c, theme, Math.abs(frame.gained) < 5e-6 ? "0%" : percent(frame.gained), ax(t) + 6, ay(frame.gained) - 8, w, { size: text, colour: theme.strong });
  if (params.pull === "extrapolated") doubt(c, theme, w, frame.waves);
}
