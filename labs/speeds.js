// All the speeds there are, as one disc with the speed of light for its rim. A ship is a point in it. What the ship throws at one speed in every
// direction is a ring round that point, which is pressed against the rim and never gets over it.

import { STORY, choice, define, range } from "./kit/define.js";
import { disc, polyline } from "./kit/draw.js";
import { gentle } from "./kit/gentle.js";
import { canvas } from "./kit/pictures.js";
import { arrow, label, names } from "./parts/draw.js";
import { over } from "./parts/over.js";
import { SECONDS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const DEGREE = Math.PI / 180;
const [LEAST, MOST] = [0, 0.98];
const size = (v) => Math.hypot(...v);

/** What the world makes of a throw at speed `w` and `angle` by the ship's own measure, when the ship goes at `speed` along x. */
export function thrown(speed, w, angle) {
  const [ship, own] = [[speed, 0, 0], [w * Math.cos(angle), w * Math.sin(angle), 0]];
  const first = SR.optics.compose(ship, own);
  const other = SR.optics.compose(own, ship); // the two the other way round: a ship that goes as the ball did, and throws as the ship went
  const turn = Math.atan2(other[1], other[0]) - Math.atan2(first[1], first[0]);
  return { v: first, other, own, plain: [speed + own[0], own[1], 0], turn: Math.atan2(Math.sin(turn), Math.cos(turn)) };
}
const shareOf = ({ frame }) => (frame === "ship" ? 1 : 0);
/** A velocity of the world, as it is for whoever goes at `u` along x: SRKit puts −u before it. */
export const from = (u, [x, y]) => SR.optics.compose([-u, 0, 0], [x, y, 0]).slice(0, 2);

class Throws {
  t = 0;
  end = 360;
  constructor(params) { this.set(params); }
  set(params) {
    this.params = params;
    const { speed, thrown: w } = params;
    const n = 90;
    this.ring = Array.from({ length: n + 1 }, (_, i) => thrown(speed, w, (2 * Math.PI * i) / n).v.slice(0, 2));
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), 360); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { speed, thrown: w } = this.params;
    const it = thrown(speed, w, this.t * DEGREE);
    const v = size(it.v);
    return { ...it, angle: this.t, speed: v, rapidity: Math.atanh(v), sum: size(it.plain), ring: this.ring };
  }
}
const place = ({ w, h, room }) => {
  const small = w < 560;
  const r = Math.max(Math.min((h - room - 26) / 2, w / 2 - 14), 20);
  return { small, r, x0: w / 2, y0: 14 + r, at: ([x, y]) => [w / 2 + r * x, 14 + r - r * y], back: (x, y) => [(x - w / 2) / r, (14 + r - y) / r] };
};

export default define({
  name: "speeds",
  title: "Adding speeds",
  line: "0.8 c and 0.6 c make 0.946 c. Every speed there is fits on this disc.",
  backends: ["js"],
  params: {
    speed: range("Speed of the ship", [LEAST, MOST, 0.01], 0.8, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    thrown: range("It throws a ball at", [0.05, 0.95, 0.01], 0.6, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    frame: choice("In the middle of the disc is", [["world", "The world"], ["ship", "The ship"]], "world", { look: true }),
    order: choice("The other way round too", [["no", "No"], ["yes", "Yes"]], "no", { look: true }),
    plain: choice("If speeds just added", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true }),
  },
  presets: {
    "$0.8\\,c$ and $0.6\\,c$": { speed: 0.8, thrown: 0.6, order: "no" },
    "As the ship has it": { speed: 0.8, thrown: 0.6, order: "no", frame: "ship" },
    "In which order?": { speed: 0.76, thrown: 0.76, order: "yes", plain: "no" },
    "Slow enough for Newton": { speed: 0.1, thrown: 0.1, order: "no", plain: "yes" },
  },
  units: SECONDS,
  clock: { unit: "degrees", pace: () => 24, step: 15 },
  still: 62,
  simulate: (p) => new Throws(p),
  readings: ({ angle, speed, rapidity, sum, turn }) => ({ angle, speed, rapidity, sum, turn: turn / DEGREE }),

  pictures: { stage: over(canvas(draw, {
    hint: null,
    label: "A disc of all speeds, with rest in the middle and the speed of light for its rim. A point is the ship, a ring round it what the ship can throw at one speed. The ring is flattened against the rim. The ship's point can be dragged. With the ship in the middle the ring is a circle, and the world is a point on the other side.",
    cursor: "default",
    hand: gentle({
      over(p, state) {
        const near = Boolean(nearShip(p, state));
        if (near === Boolean(state.keep.near)) return false;
        state.keep.near = near;
      },
      leave(p, state) { state.keep.near = false; },
      down(p, state, view) {
        const { back } = place(state);
        if (size(back(p.x, p.y)) > 1.05) return false;
        state.keep.held = nearShip(p, state) ? "ship" : "ball";
        if (state.keep.held === "ball") aim(p, state, view);
      },
      move(p, state, view) {
        if (state.keep.held === "ship") view.set({ speed: Math.min(Math.max((shareOf(state.params) ? -1 : 1) * place(state).back(p.x, p.y)[0], LEAST), MOST) });
        else aim(p, state, view);
      },
      up(p, state) { state.keep.held = null; },
      cancel(p, state) { state.keep.held = null; },
    }, { takes: (p, state) => size(place(state).back(p.x, p.y)) <= 1.05 && !nearShip(p, state) }),
  }), shareOf) },
  words: [
    STORY,
    "What adds up is not the speed but the rapidity, $\\mathrm{artanh}(v/c)$. Along one line two rapidities just add, and since every speed below $c$ has a finite one, no number of throws gets anything to $c$.",
    "Sideways there is one thing more. The ship's clock runs slow and its sideways lengths don't shrink, so the sideways part of a throw is slower for the world by $\\sqrt{1 - v^2/c^2}$.",
  ],
  tell: ({ angle, speed, sum, turn, rapidity }, { speed: v, thrown: w, order, frame }, say) => {
    const way = angle < 8 || angle > 352 ? "forwards" : Math.abs(angle - 180) < 8 ? "backwards" : Math.abs(angle - 90) < 8 || Math.abs(angle - 270) < 8 ? "sideways" : `${angle.toFixed(0)}° off its way`;
    const whose = frame === "ship" ? ", for the world" : ""; // the picture is the ship's there, and these are not
    return {
      story: order === "yes"
        ? `The ship's ${fast(say, v)} and then the ball's ${fast(say, w)}, or the other way round: both come to ${fast(say, speed, 3)}, but ${Math.abs(turn / DEGREE).toFixed(1)}° apart. That angle is the Wigner rotation.${frame === "ship" ? " All of that is for the world. With the ship in the middle of the disc the two are not equally fast, as the second has nothing to do with this ship." : ""}`
        : frame === "ship"
          ? `For the ship all its throws go at ${fast(say, w)}, so they make a circle round it. The world goes the other way at ${fast(say, v)}. From there the same circle is pressed flat against the rim, and the ball goes at ${fast(say, speed, 3)}.`
        : `Thrown ${way} at ${fast(say, w)} from a ship at ${fast(say, v)}, the ball goes at ${fast(say, speed, 3)}. Adding would have given ${fast(say, sum)}${sum >= 1 ? ", which is no speed at all" : ""}.`,
      figure: [fast(say, speed, 3), "is how fast the ball goes for the world"],
      rows: [
        [`If speeds just added${whose}`, fast(say, sum, 3)],
        ["Thrown at, from the ship's way", `${angle.toFixed(0)}°`],
        [`The ball's rapidity${whose}`, rapidity.toFixed(3)],
        ["The ship's and the throw's", `${Math.atanh(v).toFixed(3)} and ${Math.atanh(w).toFixed(3)}`],
        [`Between the two orders${whose}`, `${Math.abs(turn / DEGREE).toFixed(2)}°`],
      ],
    };
  },
  leavesOut: "How long the throw takes, and how heavy the ship and the ball are. Only velocities are put together here, all in one plane, and there is no gravity.",
  notes: [
    ["What is computed", "SRKit puts the ship's velocity and the throw together, at 90 angles for the ring and at one for the ball. The dashed ring is what adding the two as arrows gives, which was right for Galileo and is nearly right for anything slow."],
    ["The disc", "A place on it is a velocity: its direction, and its share of $c$ as the distance from the middle. The thin circles are half a unit of rapidity apart. There is no end of them inside the rim, and each is as far from the last for whoever is there."],
    ["Who is in the middle", "Nobody has to be. Put the ship there, and SRKit takes the ship's velocity off every other. The rim stays where it is, as $c$ is $c$ for all, and what was straight stays straight. Each picture on the way is that of somebody at a speed between. The dashed ring is left out there, as it goes past $c$ and is no set of speeds that anybody could have."],
    ["Which came first", "The ship's push and then the ball's is not the same as the ball's and then the ship's. The speeds agree and the directions don't. The lab where four pushes turn a ship shows what that does to a ship."],
  ],
});

function nearShip({ x, y, touch }, state) {
  const [sx, sy] = place(state).at([shareOf(state.params) ? -state.params.speed : state.params.speed, 0]); // what can be dragged is the one that is not in the middle
  return Math.hypot(x - sx, y - sy) < (touch ? 30 : 18);
}
/** Turns the throw so that the ball comes to lie the way the pointer is from the ship, by the ship's own measure. */
function aim(p, state, view) {
  const at = place(state).back(p.x, p.y);
  const far = size(at);
  const v = far > 0.995 ? at.map((k) => (k * 0.995) / far) : at;
  const own = shareOf(state.params) ? v : from(state.params.speed, v);
  if (size(own) < 1e-6) return;
  const angle = Math.atan2(own[1], own[0]) / DEGREE;
  view.pause();
  view.seek(angle < 0 ? angle + 360 : angle);
}

function draw(c, state) {
  const { params, theme, w, h, keep, hands, over: to } = state;
  const { small, r, x0, y0, at } = place(state);
  const { plain } = state.frame;
  const u = Math.tanh(to * Math.atanh(params.speed)); // how fast whoever is in the middle goes
  const seen = to > 0 ? (v) => from(u, v) : (v) => v;
  const [v, other, own, ship, world] = [state.frame.v, state.frame.other, state.frame.own, [params.speed, 0], [0, 0]].map(seen);
  const ring = state.frame.ring.map(seen);
  const wrong = params.plain === "yes" ? Math.max(0, 1 - 3 * to) : 0; // speeds that just add are for the world only
  for (let k = 0.5; k < 3.1; k += 0.5) disc(c, x0, y0, r * Math.tanh(k), null, theme.line, 1);
  disc(c, x0, y0, r, theme.veil(0.04), theme.strong, 2);
  polyline(c, [at([-1, 0]), at([1, 0])], theme.line, 1);
  const beside = names(c, theme, w, h);

  if (wrong) {
    if (wrong < 1) c.globalAlpha = wrong;
    polyline(c, Array.from({ length: 73 }, (_, i) => at([params.speed + params.thrown * Math.cos(i * 5 * DEGREE), params.thrown * Math.sin(i * 5 * DEGREE)])), theme.rule, 1.3, [4, 5]);
    disc(c, ...at(plain), 4, theme.paper, theme.soft, 1.4);
    if (wrong < 1) c.globalAlpha = 1;
  }
  // The ring of all throws, and this one.
  c.beginPath();
  ring.forEach((p, i) => c[i ? "lineTo" : "moveTo"](...at(p)));
  c.closePath();
  c.fillStyle = theme.veil(0.1);
  c.fill();
  polyline(c, ring.map(at), theme.ink, 1.8);
  const [o, s, b] = [at(world), at(ship), at(v)];
  arrow(c, o, s, theme.soft, 2.2, 10);
  arrow(c, s, b, theme.strong, 2.6, 10);
  if (params.order === "yes") {
    const [p, q] = [at(own), at(other)];
    arrow(c, o, p, theme.soft, 1.4, 8);
    arrow(c, p, q, theme.soft, 1.8, 9);
    polyline(c, [o, q], theme.rule, 1, [2, 4]);
    polyline(c, [o, b], theme.rule, 1, [2, 4]);
    disc(c, ...q, 5, theme.paper, theme.strong, 1.8);
  }
  const middle = to > 0.5;
  if (hands) disc(c, ...(middle ? o : s), keep.held === "ship" || keep.near ? 15 : 11, theme.sheer(0.6), keep.held === "ship" || keep.near ? theme.strong : theme.rule, 1.5);
  disc(c, ...s, 5.5, theme.strong);
  disc(c, ...b, 6, theme.strong, theme.paper, 2);
  disc(c, ...o, 3.5, theme.soft);

  const text = small ? 11 : 12;
  for (const p of [o, s, b]) beside.keep([...p, 7]);
  beside.put("the ball", b, { size: text, colour: theme.strong });
  beside.put(hands && !middle ? "ship: drag me" : "ship", s, { size: text, colour: theme.soft, gap: 15 });
  if (params.order === "yes") beside.put("the other way round", at(other), { size: text, colour: theme.soft });
  if (wrong === 1 && at(plain)[0] < w - 60 && !small && size([plain[0] - v[0], plain[1] - v[1]]) * r > 60) beside.put("if speeds just added", at(plain), { size: text, colour: theme.soft });
  beside.put(middle ? (hands ? "the world: drag me" : "the world") : "at rest", o, { size: text, colour: theme.soft, ...(middle && { gap: 15 }) });
  label(c, theme, "rim: c", x0 - r * 0.7071 - 6, y0 - r * 0.7071 - 6, { align: "right", size: text, colour: theme.soft });
}
