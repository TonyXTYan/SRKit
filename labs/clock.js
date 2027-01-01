// A clock made of light and two mirrors, at rest and on the move, standing across its way and lying along it. SRKit gives where the light meets
// each mirror.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { inside } from "./parts/draw.js";
import { pitch } from "./kit/shift.js";
import { rail, railHand } from "./parts/slice.js";
import { METRES } from "./parts/units.js";
import SR from "./srkit.js";

const LONG = 6; // metres between the mirrors at rest
const TICKS = 5; // of the moving clock, in one run
const MOST = 0.95;

/** One tick of a clock that goes along x at `v`: the events at which its light leaves, meets the far mirror and is back, in metres. */
export function tick(v, lying, length = LONG) {
  const O = [0, 0, 0];
  const V = [v, 0, 0];
  if (lying) {
    const far = SR.shoot.lightIntercept(0, O, 0, [length, 0, 0], V);
    return [{ t: 0, X: O }, far, SR.shoot.lightIntercept(far.t, far.X, 0, O, V)];
  }
  // Aboard the light goes straight across. The world has it slanting, and the mirror as far away as ever, as across the way nothing gets shorter.
  const n = SR.shoot.lightDirection([v / Math.sqrt(1 - v * v), 0, 0], [0, 1, 0]);
  const t = length / n[1];
  return [{ t: 0, X: O }, { t, X: n.map((k) => k * t) }, { t: 2 * t, X: [2 * t * n[0], 0, 0] }];
}
/** Where the light is at `t`, how many ticks there have been, and the points at which it has turned. */
function light(one, t) {
  const [, far, back] = one;
  const n = Math.floor(t / back.t + 1e-9);
  const rest = Math.max(t - n * back.t, 0);
  const on = (k, X) => X.map((x, i) => x + (i === 0 ? k * back.X[0] : 0));
  const [from, to, share] = rest < far.t ? [[0, 0, 0], far.X, rest / far.t] : [far.X, back.X, (rest - far.t) / (back.t - far.t)];
  const X = on(n, from.map((x, i) => x + share * (to[i] - x)));
  const turns = Array.from({ length: n + 1 }, (_, k) => (k < n || rest >= far.t ? [on(k, [0, 0, 0]), on(k, far.X)] : [on(k, [0, 0, 0])])).flat();
  return { X, n, turns };
}

class Clocks {
  t = 0;
  constructor(params) { this.#open(params); }
  #open(params) {
    const { speed: v, shrink } = params;
    this.params = params;
    this.gamma = SR.optics.boost([Math.atanh(v), 0, 0], 1, [0, 0, 0]).t;
    this.length = shrink === "yes" ? LONG / this.gamma : LONG;
    this.ticks = { rest: tick(0, false), up: tick(v, false), lying: tick(v, true, this.length) };
  }
  get end() { return TICKS * this.ticks.up[2].t; }
  set(params) {
    const share = this.t / this.end;
    this.#open(params);
    this.t = share * this.end;
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { t, gamma, length, ticks, params: { speed } } = this;
    return {
      now: t, gamma, length, x: speed * t, one: Object.fromEntries(Object.entries(ticks).map(([k, v]) => [k, v[2].t])),
      ...Object.fromEntries(Object.entries(ticks).map(([k, v]) => [k, light(v, t)])),
    };
  }
}
const place = ({ w, h, room }) => {
  const small = w < 560;
  const bottom = h - room - (small ? 34 : 38);
  return { small, bottom, rail: { x0: w * 0.2, x1: w * 0.8, y: bottom + (small ? 17 : 19) } };
};

export default define({
  name: "clock",
  title: "The light clock",
  line: "A clock with one moving part, which goes at the speed of light. Set it moving and it ticks late.",
  backends: ["js"],
  params: {
    speed: range("Speed of the clocks", [0, MOST, 0.01], 0.6, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    which: choice("On the move", [["both", "Both clocks"], ["up", "The upright one"], ["lying", "The lying one"]], "both", { look: true }),
    shrink: choice("The lying clock, by your measure", [["yes", "Is shorter, as it is"], ["no", "What if it were not"]], "yes"),
  },
  presets: {
    "At $0.6\\,c$": { speed: 0.6, shrink: "yes" },
    "What if it did not shrink": { speed: 0.6, which: "both", shrink: "no" },
    "At a tenth of $c$": { speed: 0.1 },
  },
  units: METRES,
  clock: { unit: "m of light time", real: { unit: "m of light time", of: "time", per: () => 1 }, pace: (p, run) => run.end / 12, rest: 1.5, step: 1 },
  still: (p) => tick(p.speed, false)[2].t * 2.72,
  simulate: (p) => new Clocks(p),
  readings: ({ now, gamma, length, one, rest, up, lying }) => ({ now, gamma, length, tick_rest: one.rest, tick_up: one.up, tick_lying: one.lying, rest: rest.n, up: up.n, lying: lying.n }),

  pictures: { stage: canvas(draw, {
    hint: "Drag the handle for another speed.",
    label: "A clock at rest, whose light goes straight up and down between two mirrors, and two that go past. In the upright one the light takes a slanting way, in the lying one it chases one mirror and runs into the other. A handle sets their speed.",
    cursor: "default",
    hand: railHand((state) => place(state).rail, (share) => ({ speed: share * MOST })),
  }) },
  sound: {
    says: "A high tick for the clock at rest, a lower one for the upright clock on the move, and the lowest for the lying one. The last two sound together.",
    hear: ({ frame, params, t }, was) => [["rest", 3], ["up", 2], ["lying", 1.5]].filter(([k]) => k === "rest" || params.which === "both" || params.which === k)
      .filter(([k]) => Math.floor(t / frame.one[k] + 1e-9) > Math.floor(was.t / frame.one[k] + 1e-9)).map(([k, D]) => ({ body: "tone", pitch: pitch(D, 300), seconds: 0.09, loud: 0.22, t: Math.floor(t / frame.one[k] + 1e-9) * frame.one[k] })),
  },
  words: [
    STORY,
    "The light in the upright clock has a longer way to go, and light does not go faster for being in a clock that moves. So each tick takes longer. The sides of the triangle give by how much: $\\gamma = 1/\\sqrt{1 - v^2/c^2}$.",
    "The lying clock has to agree, or its owner could tell by comparing the two that they move. It takes light longer to chase the front mirror than it saves on the way back, so it agrees only if the clock is shorter, by the same γ. That is where the contraction of lengths comes from.",
  ],
  tell: ({ gamma, one, length, rest, up, lying }, { speed, shrink, which }, say) => {
    const long = (it, n, own = "m of light time") => say(it, "time", `${it.toFixed(n)} ${own}`);
    const off = Math.abs(one.lying - one.up) > 1e-9;
    return {
      story: speed < 0.005
        ? "All three clocks are at rest, and tick together. Take the handle and set two of them going."
        : off && which !== "up"
          ? `If the lying clock kept its ${LONG} m it would need ${long(one.lying, 1)} for a tick and the upright one ${long(one.up, 1, "m")}. Somebody riding with them would see them drift apart, and know that they move. Nobody ever has.`
          : `The clock at rest has ticked ${rest.n} times and the moving ones ${which === "lying" ? lying.n : up.n}. Each tick of theirs takes ${gamma.toFixed(3)} times as long.`,
      figure: [`${gamma.toFixed(2)}×`, "as long for one tick on the move"],
      rows: [
        ["A tick at rest", long(one.rest, 2)],
        ["Upright, on the move", long(one.up, 2, "m")],
        ["Lying, on the move", long(one.lying, 2, "m")],
        ["The lying clock's length", `${length.toFixed(2)} m of ${LONG} m`],
      ],
    };
  },
  notes: [
    ["What is computed", "SRKit gives the way that the upright clock's light goes, from the aberration of a beam sent straight across, and the events at which light meets a moving mirror. The count of ticks follows from those."],
    ["Nothing wrong with the clocks", "Someone who rides with them sees light going straight up and down over 6 metres, and finds your clock to be the slow one. Both are right: see the train and the twins for how that can be."],
    ["What is left out", "The light is drawn as a spot, which you could not see from the side in empty space. It keeps one colour, because the pitch of light depends on its way and here only its place matters."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w } = state;
  const { small, bottom, rail: at } = place(state);
  const { rest, up, lying, x, length, one } = frame;
  const size = small ? 11 : 12;
  const both = params.which === "both";
  const shown = [params.which !== "lying" && ["up", up], params.which !== "up" && ["lying", lying]].filter(Boolean);
  // One scale for all. The moving clocks go off one side and come back in at the other, with their trail.
  const scale = Math.min((bottom - 40) / (LONG * (both ? 1.75 : 1.35) + 1), w / 26);
  const side = small ? 34 : 60;
  const [left, wide] = [side * 1.9 + 10, w - side * 1.9 - 10];
  const high = LONG * scale;
  const line = 24 + high; // the lower mirror of the upright clocks
  const low = both ? line + Math.max((bottom - line) * 0.55, 26) : 24 + high * 0.6;
  c.font = `${size}px ${SANS}`;

  const mirror = (a, b, style = theme.strong) => polyline(c, [a, b], style, 3.5);
  const spot = (px, py) => {
    disc(c, px, py, 9, theme.veil(0.2));
    disc(c, px, py, 4.5, theme.strong);
  };
  const reach = Math.min(1.1 * scale, side * 0.6);

  // At rest, at the left.
  mirror([side - reach, line - high], [side + reach, line - high]);
  mirror([side - reach, line], [side + reach, line]);
  polyline(c, [[side, line], [side, line - high]], theme.line, 1.4);
  spot(side, line - rest.X[1] * scale);
  inside(c, theme, `at rest: ${rest.n}`, side, line + 18, w, { align: "center", size, colour: theme.ink });

  // On the move. The camera follows them once they are past the middle.
  const from = left + 1.2 * scale;
  const slide = Math.max(0, from + x * scale - (left + wide * 0.62));
  const px = (v) => from + v * scale - slide;
  c.save();
  c.beginPath();
  c.rect(left, 0, w - left, bottom);
  c.clip();
  polyline(c, [[left, line + 5], [w, line + 5]], theme.line, 1);
  for (let m = 0; m < 200; m++) {
    const at = px(m * 2);
    if (at > left && at < w) polyline(c, [[at, line + 5], [at, line + (m % 5 ? 8 : 11)]], theme.rule, 1);
  }
  for (const [name, { X, n, turns }] of shown) {
    if (name === "up") {
      polyline(c, [...turns, X].map((p) => [px(p[0]), line - p[1] * scale]), theme.soft, 1.8);
      mirror([px(x) - reach, line - high], [px(x) + reach, line - high]);
      mirror([px(x) - reach, line], [px(x) + reach, line]);
      spot(px(X[0]), line - X[1] * scale);
      inside(c, theme, `upright: ${n}`, px(x), line - high - 8, w, { align: "center", size, colour: theme.ink });
    } else {
      // Its trail lies on itself, so the last turns are drawn a little lower each.
      const tail = [...turns, X].slice(-4);
      tail.forEach((p, i) => i && polyline(c, [[px(tail[i - 1][0]), low + 3 * (tail.length - 1 - i)], [px(p[0]), low + 3 * (tail.length - 1 - i)]], theme.veil(0.18 + 0.16 * i), 1.8));
      mirror([px(x), low - reach], [px(x), low + reach]);
      mirror([px(x + length), low - reach], [px(x + length), low + reach]);
      spot(px(X[0]), low);
      inside(c, theme, `lying: ${n}`, px(x + length / 2), low + reach + 14, w, { align: "center", size, colour: theme.ink });
    }
  }
  c.restore();
  if (Math.abs(one.up - one.lying) > 1e-9 && both) inside(c, theme, "what if: not how it is", w - 10, 16, w, { align: "right", size, colour: theme.soft });
  rail(c, state, at, params.speed / MOST, small ? ["rest", "0.95 c"] : ["at rest", "0.95 c"]);
}
