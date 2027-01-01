// Starlight past a star: how far it is turned by nothing, by Newton's pull alone, by SRKit's correction and by general relativity, all for the
// same ray. A small graph has the ratio of each to the last one, down to where the correction gives out.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { gentle } from "./kit/gentle.js";
import { canvas } from "./kit/pictures.js";
import { inside, label } from "./parts/draw.js";
import * as exact from "./parts/exact.js";
import { Ray, bend, graze } from "./parts/gravity.js";
import { angle, doubt, percent, verdict } from "./parts/trust.js";
import SR from "./srkit.js";

const { units } = SR;
const SUN = units.GM_SUN / units.C ** 2 / units.R_SUN; // GM/(Rc²)
/** GM/(Rc²) of the stars to pick from. Sirius B has 1.018 of the Sun's mass in 0.0081 of its radius, and the neutron star 1.4 in 12 km. */
export const STARS = { sun: SUN, dwarf: (1.018 / 0.0081) * SUN, neutron: (1.4 * units.GM_SUN) / units.C ** 2 / 12e3 };
const FAN = [1, 1.5, 2.1, 2.9, 3.9, 5.1]; // of the ray that just touches the star
const WIDE = 6.5; // star radii that are shown on either side
const STEPS = 120;
const BACK = 12; // where in those radii a ray is followed from
const LONG = 26; // and for how long, in the time that light takes for one

const nice = (v) => {
  const ten = 10 ** Math.floor(Math.log10(v));
  return Math.max(1, [1, 2, 5, 10].findLast((n) => n * ten <= v) * ten);
};
/**
 * The `b` of the ray that just clears the star, both as SRKit has it and in general relativity. Near a heavy star the second has to aim up to 1.6%
 * wider, and without that the dashed line would go through the star.
 */
export const clear = (R) => Math.max(graze(R), exact.graze(exact.areal(R)));
/** Where the light of a ray is, from when the outermost ray's comes into the picture, at the same times for every ray. All set out together. */
function follow(b, R, order) {
  const outer = FAN.at(-1) * clear(R);
  const from = 1e3 * Math.max(outer, 1e3);
  const start = sync(outer, R, from);
  const ray = new Ray(b, { order, from });
  const out = [];
  for (let i = 0; i <= STEPS; i++) {
    const { x, y } = ray.to(start + (LONG * R * i) / STEPS);
    out.push([x / R, y / R]);
  }
  ray.free();
  return out;
}
let synced = {};
function sync(b, R, from) {
  if (synced.R !== R) {
    const ray = new Ray(b, { from });
    let q = ray.to(from - BACK * R);
    for (let i = 0; i < 4; i++) q = ray.by((-BACK * R - q.x) / q.vx);
    ray.free();
    synced = { R, t: q.t };
  }
  return synced.t;
}
/** The same way in general relativity, in the same harmonic distances. */
function truth(b, R) {
  const all = exact.sweep(b);
  const near = exact.closest(b);
  const far = exact.areal(1.6 * WIDE * R);
  const at = (r, side) => {
    const a = Math.PI - all - side * exact.sweep(b, r);
    return [((r - 1) * Math.cos(a)) / R, ((r - 1) * Math.sin(a)) / R];
  };
  const rs = Array.from({ length: 41 }, (_, i) => near + (far - near) * (i / 40) ** 2);
  return [...rs.map((r) => at(r, -1)).reverse(), ...rs.slice(1).map((r) => at(r, 1))];
}
export const weightOf = ({ star, weight }) => STARS[star] ?? weight;

/** All about one ray, `pass` times as far out as the one that just touches. */
export function ray(x, pass) {
  const R = 1 / x;
  const touch = clear(R);
  const b = touch * pass;
  const it = { b, touch, patch: bend(b), newton: bend(b, 0), exact: exact.bend(b), first: 4 / b };
  return { ...it, off: it.patch / it.exact - 1, near: exact.closest(b) - 1 };
}
let ratios = null;
/** What share of the true bend each gives, from the last ray that gets away to one that is hardly bent. */
const graph = () => (ratios ??= Array.from({ length: 46 }, (_, i) => {
  const b = 5.25 * (1000 / 5.25) ** ((i / 45) ** 1.35);
  const true_ = exact.bend(b);
  return { b, patch: bend(b) / true_, newton: bend(b, 0) / true_, first: 4 / b / true_ };
}));

class Starlight {
  t = 0;
  end = 100;
  constructor(params) { this.set(params); }
  set(params) {
    const x = weightOf(params);
    const R = 1 / x;
    if (x !== this.x) { // a new star
      this.x = x;
      const touch = clear(R);
      const most = bend(touch);
      this.larger = most > 0.12 ? 1 : nice(0.45 / most);
      this.fan = FAN.map((k) => follow(touch * k, R, 1));
    }
    this.ray = ray(x, params.pass);
    const { b } = this.ray;
    this.paths = { patch: follow(b, R, 1), newton: follow(b, R, 0), exact: truth(b, R) };
    this.params = params;
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() { return { t: this.t, x: this.x, R: 1 / this.x, larger: this.larger, fan: this.fan, paths: this.paths, graph: graph(), ...this.ray }; }
}

export default define({
  name: "bend",
  about: "gravity",
  title: "Starlight past a star",
  tab: "Starlight past a star",
  line: "It is turned twice as far as Newton's pull would turn it.",
  backends: ["js"],
  params: {
    star: choice("The star", [["sun", "The Sun"], ["dwarf", "Sirius B, a white dwarf"], ["neutron", "A neutron star"], ["own", "One of my own"]], "own"),
    weight: range("Its weight, $GM/(Rc^2)$", [0.002, 0.2, 0.002], 0.05, { text: (v) => v.toFixed(3), when: (p) => p.star === "own", note: "How strong gravity is at the star's surface, from its mass $M$ and its radius $R$. Light that just clears the star is turned by about $4GM/(Rc^2)$ radians, and a little more where gravity is strong: 12° at 0.05. The Sun has 0.000002, and a neutron star about 0.17." }),
    pass: range("The ray keeps away", [1, 5.4, 0.05], 1.5, { text: (v) => (v < 1.001 ? "just enough not to hit it" : `${v.toFixed(2)} times as far as it has to`) }),
    also: choice("To compare", [["all", "All"], ["exact", "General relativity"], ["newton", "Newton's pull alone"], ["none", "Nothing"]], "all", { look: true }),
  },
  presets: {
    "The eclipse of 1919": { star: "sun", pass: 1 },
    "Past a neutron star": { star: "neutron", pass: 1 },
    "Well outside": { star: "neutron", pass: 4 },
  },
  clock: { unit: "% of the way", pace: () => 100 / 7, rest: 1.5, step: 1 },
  still: 78,
  simulate: (p) => new Starlight(p),
  readings: ({ b, patch, newton, exact: x, off }) => ({ b, patch, newton, exact: x, off }),

  pictures: { stage: canvas(draw, {
    hint: "Drag the marked ray up or down.",
    label: "Light comes in from the left in level rays and passes a star. Each ray is turned towards the star, those near it most, and after it they cross. One ray is marked, with where general relativity, Newton's pull alone and a straight line would have it.",
    cursor: "ns-resize",
    hand: gentle({ down: pull, move: pull }, { takes: () => true, near: nearRay }),
  }) },
  words: [
    STORY,
    "A ray is turned by gravity as a stone is, and once more by the same amount, because the correction to Newton's pull goes with the square of the speed. For planets that is next to nothing. For light it is as large as the pull itself.",
    "In 1919 two expeditions looked at stars next to the eclipsed Sun, to see which of the two angles it was.",
    "Drag the ray up and down.",
  ],
  tell: (f, { star }) => ({
    story: `This ray is turned by ${angle(f.patch)}${f.larger > 1 ? `, too little to see, so it is drawn ${f.larger.toLocaleString("en-AU")} times as much` : ""}. ${Math.abs(f.off) >= 0.05
      ? `General relativity says ${angle(f.exact)}. So near a star this heavy the correction gives out.`
      : star === "sun" ? `General relativity says the same. Newton's pull alone would do half of it.` : `General relativity says ${angle(f.exact)}, and Newton's pull alone would do ${angle(f.newton)}.`}`,
    figure: [angle(f.patch), "is how far the light is turned, by SRKit's correction"],
    rows: [
      ["By general relativity", angle(f.exact)],
      ["By the short formula, $4GM/(bc^2)$", angle(f.first)],
      ["By Newton's pull alone", angle(f.newton)],
      ["By special relativity alone", "0"],
      ["The correction is off by", percent(f.off)],
      ["Can it be trusted here?", verdict(f.off)],
    ],
  }),
  notes: [
    ["What is computed", "Each ray is a body of no mass that SRKit sends past the star at the speed of light, in flat space, under Newton's pull and the first post-Newtonian terms. The same run without those terms is the ray by Newton's pull alone. Nothing is told the answer $4GM/(bc^2)$: it comes out."],
    ["A correction, not general relativity", "The small graph has the share of the true angle that each way gives, against how far out the ray aims in units of $GM/c^2$. The correction is right to 1% from 14 on, 5% short at 10 and 25% short at 7. General relativity lets no light out again that aims within 5.2, and the correction knows nothing of that."],
    ["How it is checked", "The true angle is that of Schwarzschild's solution, worked out in the page and checked against GRKit. For the Sun's edge both give 1.75 seconds of arc."],
    ["What is left out", "The star is round and doesn't spin, and has no air or glow that would bend or drown the light. The Sun's own corona does, which is why it took an eclipse, and later radio waves."],
  ],
});
/** Whether a finger is on the height that the ray comes in at. */
function nearRay(p, state) {
  const { y0, scale } = place(state);
  const { R, touch } = state.frame;
  return Math.abs(p.y - (y0 - (state.params.pass * scale * touch) / R)) < 24;
}
function pull(p, state, view) {
  const { y0, scale } = place(state);
  const { R, touch } = state.frame;
  view.set({ star: state.params.star, pass: Math.min(Math.max(((y0 - p.y) / scale) * (R / touch), 1), 5.4) });
}

function place({ w, h, room }) {
  const small = w < 560;
  const high = h - room;
  return { small, high, x0: w / 2, y0: high / 2, scale: Math.min(w / (2 * WIDE), high / (2 * 5.6)) }; // points for a star radius
}
function draw(c, state) {
  const { frame, params, theme, w } = state;
  const { small, high, x0, y0, scale } = place(state);
  const { fan, paths, larger, t, R, b } = frame;
  const text = small ? 11 : 12;
  // What is drawn is how far a ray has left its straight line, so many times as large.
  const at = ([x, y], line, side = 1) => [x0 + scale * x, y0 - side * scale * (line + larger * (y - line))];
  const now = ((BACK - WIDE + (t / 100) * 2.15 * WIDE) / LONG) * STEPS;
  const i = Math.min(Math.floor(now), STEPS - 1);
  const here = (path) => path[i].map((v, k) => v + (path[i + 1][k] - v) * (now - i));
  c.save();
  c.beginPath();
  c.rect(0, 0, w, high);
  c.clip();
  for (const side of [1, -1]) {
    const front = [];
    for (const path of fan) {
      const line = path[0][1];
      polyline(c, path.map((p) => at(p, line, side)), theme.rule, 1);
      front.push(at(here(path), line, side));
    }
    polyline(c, front, theme.soft, 1.2);
    for (const p of front) disc(c, ...p, 2.2, theme.soft);
  }
  disc(c, x0, y0, scale, theme.light ? theme.well : theme.mid ?? theme.soft, theme.soft, 1.2);

  const line = b / R;
  const { also } = params;
  polyline(c, [at([-WIDE * 2, line], line), at([WIDE * 2, line], line)], theme.soft, 1, [1, 4]);
  if (also === "all" || also === "newton") polyline(c, paths.newton.map((p) => at(p, line)), theme.ink, 1.4, [2, 5]);
  polyline(c, paths.patch.map((p) => at(p, line)), theme.strong, 2.6);
  if (also === "all" || also === "exact") polyline(c, paths.exact.map((p) => at(p, line)), theme.ink, 1.6, [9, 6]);
  disc(c, ...at(here(paths.patch), line), 5, theme.strong, theme.paper, 1.5);
  c.restore();

  if (larger > 1) label(c, theme, small ? `turns drawn ${larger.toLocaleString("en-AU")}×` : `turns are drawn ${larger.toLocaleString("en-AU")} times as large as they are`, 12, high - 12, { size: text, colour: theme.soft });
  doubt(c, theme, w, frame.off);
  if (!small) legend(c, theme, [14, Math.abs(frame.off) >= 0.05 ? 34 : 14], also);
  if (!small && high > 330) small_(c, state, [w - 232, high - 158, 218, 144]);
}
function legend(c, theme, [x, y], also) {
  const rows = [["SRKit's correction", theme.strong, 2.6, []], ...(also === "all" || also === "exact" ? [["general relativity", theme.ink, 1.6, [9, 6]]] : []), ...(also === "all" || also === "newton" ? [["Newton's pull alone", theme.ink, 1.4, [2, 5]]] : []), ["no gravity", theme.soft, 1, [1, 4]]];
  rows.forEach(([name, style, width, dash], i) => {
    polyline(c, [[x, y + 18 * i], [x + 30, y + 18 * i]], style, width, dash);
    label(c, theme, name, x + 38, y + 4 + 18 * i, { size: 12, colour: theme.soft });
  });
}
/** The small graph: what share of the true angle each way gives. */
function small_(c, { frame, theme }, [x, y, w, h]) {
  const { graph: list, b } = frame;
  c.fillStyle = theme.sheer(0.95);
  c.fillRect(x - 10, y - 10, w + 20, h + 20);
  const [left, top, wide, high] = [x + 30, y + 16, w - 34, h - 46];
  const across = (v) => left + (wide * Math.log(v / 5)) / Math.log(1000 / 5);
  const up = (v) => top + high * (1 - v / 1.15);
  c.font = `11px ${SANS}`;
  c.fillStyle = theme.soft;
  c.textAlign = "left";
  c.fillText("share of the true angle", x, y + 4);
  for (const v of [0, 0.5, 1]) {
    polyline(c, [[left, up(v)], [left + wide, up(v)]], theme.rule, 1);
    c.textAlign = "right";
    c.fillText(`${100 * v}%`, left - 5, up(v) + 4);
  }
  c.textAlign = "center";
  for (const v of [5, 10, 30, 100, 300, 1000]) c.fillText(String(v), across(v), top + high + 14);
  c.fillText("how far out it aims, in GM/c²", left + wide / 2, top + high + 28);
  polyline(c, list.map((p) => [across(p.b), up(p.newton)]), theme.ink, 1.4, [2, 5]);
  polyline(c, list.map((p) => [across(p.b), up(p.patch)]), theme.strong, 2.2);
  const share = frame.patch / frame.exact;
  const on = Math.min(b, 1000);
  disc(c, across(on), up(share), 4.5, theme.strong, theme.paper, 1.5);
  if (b > 1000) {
    c.textAlign = "right";
    c.fillStyle = theme.ink;
    c.fillText(`${Math.round(b).toLocaleString("en-AU")} →`, left + wide, up(0.72));
  }
}
