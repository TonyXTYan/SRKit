// A ship that never turns comes back turned: four pushes along its own axes, or once round a circle with a gyroscope. SRKit's thrusts and boosts
// carry the ship's axes; nothing here puts the turning in.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { arrow, inside, label } from "./parts/draw.js";
import { SECONDS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const DEGREE = Math.PI / 180;
const PUSHES = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]];
const FINE = 120; // steps that a push, or a quarter of the circle, is cut into
/** The angle by which a ship's axes are turned against the world's, once its speed is taken off by a pure boost. */
const turned = ({ q }) => 2 * Math.atan2(q[3], q[0]);
const speedOf = ({ w }) => { // the world velocity from the rapidity vector
  const phi = Math.hypot(...w);
  return phi < 1e-15 ? [0, 0, 0] : w.map((v) => (v * Math.tanh(phi)) / phi);
};

/** Four pushes of rapidity `push` each, along +x, +y, −x and −y of the ship's own axes: the ship after each step, with the way it has gone. */
export function square(push, fine = FINE) {
  let att = SR.lorentz.rest();
  let [t, x, y] = [0, 0, 0];
  const steps = [{ t, x, y, att }];
  const d = push / fine; // of rapidity, and of its own time too with a pull of 1
  for (const way of PUSHES) for (let i = 0; i < fine; i++) {
    const half = SR.lorentz.thrust(att, way.map((v) => (v * d) / 2));
    const go = SR.lorentz.toWorld(half, d, [0, 0, 0]);
    [t, x, y] = [t + go.t, x + go.X[0], y + go.X[1]];
    att = SR.lorentz.thrust(att, way.map((v) => v * d));
    steps.push({ t, x, y, att });
  }
  return steps;
}
/** Once round a circle at `speed`, pulled inwards by pushes along the ship's own axes with no turning of its own. */
export function circle(speed, fine = FINE) {
  const n = 4 * fine;
  const orbit = SR.orbit.ofSpeed(1, speed);
  // It starts at the right and goes up. Each push takes it from one velocity on the circle to the next, by what its own axes make of that.
  let att = SR.lorentz.thrust(SR.lorentz.rest(), [0, Math.atanh(speed), 0]);
  const steps = [];
  for (let i = 0; i <= n; i++) {
    const a = (2 * Math.PI * i) / n;
    steps.push({ t: (orbit.period * i) / n, x: Math.cos(a), y: Math.sin(a), att });
    // The next velocity as the ship measures it, in its own axes: their parts of the four-velocity.
    const next = [orbit.gamma, -orbit.gamma * speed * Math.sin(a + (2 * Math.PI) / n), orbit.gamma * speed * Math.cos(a + (2 * Math.PI) / n)];
    const own = [[1, 0, 0], [0, 1, 0]].map((axis) => {
      const { t, X } = SR.lorentz.toWorld(att, 0, axis);
      return next[1] * X[0] + next[2] * X[1] - next[0] * t;
    });
    const u = Math.hypot(...own);
    att = SR.lorentz.thrust(att, [...own.map((v) => (v * Math.asinh(u)) / u), 0]);
  }
  return steps;
}

class Turning {
  t = 0;
  end = 4;
  constructor(params) { this.set(params); }
  set(params) {
    this.params = params;
    this.steps = params.way === "square" ? square(params.push) : circle(params.speed);
    // The turn as it adds up, which can go past half a turn.
    let [last, sum] = [0, 0];
    this.angles = this.steps.map(({ att }) => {
      const a = turned(att);
      sum += Math.atan2(Math.sin(a - last), Math.cos(a - last));
      last = a;
      return sum;
    });
    this.path = this.steps.map(({ x, y }) => [x, y]);
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), 4); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const at = this.t * FINE;
    const i = Math.min(Math.floor(at), this.steps.length - 2);
    const f = at - i;
    const [a, b] = [this.steps[i], this.steps[i + 1]];
    const mix = (p, q) => p + f * (q - p);
    const V = speedOf(a.att).map((v, k) => mix(v, speedOf(b.att)[k]));
    const angle = mix(this.angles[i], this.angles[i + 1]);
    return {
      quarter: this.t, x: mix(a.x, b.x), y: mix(a.y, b.y), V, speed: Math.hypot(...V), angle, path: this.path, step: at,
      leg: this.t >= 4 ? null : Math.floor(this.t + 1e-9), total: this.angles.at(-1), corners: [1, 2, 3, 4].map((k) => this.path[k * FINE]),
    };
  }
}

export default define({
  name: "turn",
  title: "Turned without turning",
  line: "Four pushes, forwards, left, back and right, and the ship points another way.",
  backends: ["js"],
  params: {
    way: choice("The ship goes", [["square", "Four pushes"], ["circle", "Round a circle"]], "square"),
    push: range("Each push is worth", [0.1, 1.5, 0.05], 1, { of: "speed", is: Math.tanh, text: (v) => `$${Math.tanh(v).toFixed(2)}\\,c$ from rest`, when: (p) => p.way === "square" }),
    speed: range("Speed on the circle", [0.1, 0.9, 0.01], 0.6, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$`, when: (p) => p.way === "circle" }),
  },
  presets: {
    "Four pushes": { way: "square", push: 1 },
    "Four small pushes": { way: "square", push: 0.2 },
    "A gyroscope at $0.6\\,c$": { way: "circle", speed: 0.6 },
  },
  units: SECONDS,
  clock: { unit: "quarters of the way", pace: () => 0.42, rest: 2, step: 0.25 },
  still: 3.4,
  simulate: (p) => new Turning(p),
  readings: ({ quarter, speed, angle, total }) => ({ quarter, speed, angle: angle / DEGREE, total: total / DEGREE }),

  pictures: { stage: canvas(draw, {
    label: "A map of a ship's way, seen from above. An arrow aboard, held by gyroscopes, starts out pointing right. Without the ship ever turning, the arrow ends up pointing another way.",
  }) },
  words: [
    STORY,
    "A change of speed in one direction and then in another is not one change of speed: there is a turn left over. A single push has none, and neither have two along one line.",
    "It is no force that does it. An electron that goes round in an atom has its spin turned like this, which halves a splitting of spectral lines that would come out twice too large. Thomas found that in 1926.",
  ],
  tell: ({ angle, speed, leg, total }, { way, push, speed: v }, say) => {
    const names = ["forwards", "to its left", "backwards", "to its right"];
    const deg = Math.abs(angle / DEGREE);
    return {
      story: way === "square"
        ? leg === null
          ? `The four pushes should cancel, by its own measure. The ship is left going at ${fast(say, speed)}, and pointing ${deg.toFixed(0)}° to the right of where it did. It never turned.`
          : `Push ${leg + 1} of 4, ${names[leg]} by the ship's own axes. ${leg === 0 ? "One push turns nothing." : `The ship points ${deg.toFixed(0)}° off by now.`}`
        : leg === null
          ? `Once round, and the gyroscope points ${deg.toFixed(0)}° backwards of where it did, against the way the ship went round. It is $(\\gamma - 1)$ of a whole turn, with nothing to turn it.`
          : `Always pushed towards the middle and never turned, by its own gyroscopes. For the world the arrow has gone ${deg.toFixed(0)}° backwards.`,
      figure: [`${deg.toFixed(1)}°`, "is how far it has turned"],
      rows: [
        ["At the end", `${Math.abs(total / DEGREE).toFixed(2)}°`],
        ["Speed now", fast(say, speed, 3)],
        [way === "square" ? "Each push" : "$\\gamma - 1$, in whole turns", way === "square" ? `rapidity ${push.toFixed(2)}, or ${fast(say, Math.tanh(push), 3)} from rest` : ((1 / Math.sqrt(1 - v * v) - 1) * 360).toFixed(1) + "°"],
      ],
    };
  },
  leavesOut: "What the pushes do to the ship: it is a point that carries gyroscopes. So is gravity, which turns a gyroscope in ways of its own.",
  notes: [
    ["What is computed", "SRKit holds the ship's state as a boost and a rotation, and each push is one more boost along the ship's own axes. The rotation that the picture shows is what then comes out. On the circle each small push is what takes the ship from one point's velocity to the next one's."],
    ["What the arrow is", "An arrow kept by gyroscopes aboard, drawn after the ship's speed is taken off by a plain boost, so that it can be held against the world's directions. While the ship moves, a camera would see the arrow slanted and shortened besides."],
    ["The size of it", "For slow things the turn is $v^2/2c^2$ of what goes round. On an airliner that is about a third of a millionth of a millionth."],
  ],
});

function draw(c, state) {
  const { frame, params, theme, w, h, room } = state;
  const { path, x, y, V, angle, step, leg, corners } = frame;
  const small = w < 560;
  const [xs, ys] = [0, 1].map((k) => path.map((p) => p[k]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [pad, foot] = [small ? 46 : 74, h - room - (small ? 34 : 48)];
  const scale = Math.min((w - 2 * pad) / Math.max(x1 - x0, 1e-3), (foot - pad * 0.8) / Math.max(y1 - y0, 1e-3));
  const mid = [(x0 + x1) / 2, (y0 + y1) / 2];
  const at = ([a, b]) => [w / 2 + scale * (a - mid[0]), (foot + pad * 0.8) / 2 - scale * (b - mid[1]) + 4];
  const gone = [...path.slice(0, Math.floor(step) + 1), [x, y]];

  polyline(c, path.map(at), theme.line, 1.6, [3, 5]);
  polyline(c, gone.map(at), theme.soft, 2.2);
  disc(c, ...at(path[0]), 4, theme.paper, theme.soft, 1.6);
  if (params.way === "square") for (const [i, p] of corners.slice(0, 3).entries()) if (step >= (i + 1) * FINE) disc(c, ...at(p), 3, theme.soft);
  if (params.way === "circle") disc(c, ...at([0, 0]), 3, theme.rule);

  // The ship, its arrow, and the arrow as it was at the start.
  const p = at([x, y]);
  const long = small ? 38 : 58;
  const tip = (a, k = 1) => [p[0] + k * long * Math.cos(a), p[1] - k * long * Math.sin(a)];
  polyline(c, [p, tip(0, 1.1)], theme.rule, 1.6, [4, 5]);
  if (Math.abs(angle) > 0.02) {
    const n = 40;
    polyline(c, Array.from({ length: n + 1 }, (_, i) => tip((angle * i) / n, 0.55)), theme.soft, 1.4);
  }
  if (leg !== null) {
    // The push, along the ship's own axes, as a flame on the other side.
    const way = params.way === "square" ? angle + (leg * Math.PI) / 2 : Math.atan2(-y, -x);
    polyline(c, [p, tip(way + Math.PI, 0.5 + 0.06 * Math.sin(step * 1.5))], theme.veil(0.55), 7);
  }
  disc(c, ...p, small ? 9 : 12, theme.paper, theme.strong, 2.2);
  arrow(c, p, tip(angle), theme.strong, 3, 12);
  const speed = Math.hypot(...V);
  c.font = `12px ${SANS}`;
  const text = small ? 11 : 12;
  const told = Math.abs(angle) > 0.6 ? tip(angle / 2, 0.8) : tip(0.35, 0.95); // clear of the arrows while they are close
  inside(c, theme, `${Math.abs(angle / DEGREE).toFixed(0)}°`, told[0], told[1] + 4, w, { align: "center", size: small ? 12 : 14, colour: theme.strong });
  label(c, theme, "dashed: as it pointed at the start", 12, 20, { size: text, colour: theme.soft });
  if (!small) label(c, theme, `going at ${speed.toFixed(2)} c`, 12, 38, { size: text, colour: theme.soft });
}
