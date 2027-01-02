// A spacetime diagram to play with: put events where you like, change your speed, and see what may change its order and what may not.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline, signed } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { names } from "./parts/draw.js";
import { into, rail, railHand } from "./parts/slice.js";
import { SECONDS, fast } from "./parts/units.js";

const TOP = 0.95; // the most speed, either way
const HALF = 5; // what the diagram shows on either side of the middle, in seconds and light-seconds
const NAMES = ["A", "B"];
const MARKS = Array.from({ length: 5 }, (_, i) => i + 1);

/** How two events stand to each other: the interval between them, and which can have caused which. */
export function between([t1, x1], [t2, x2]) {
  const [dt, dx] = [t2 - t1, x2 - x1];
  const s2 = dt * dt - dx * dx;
  const kind = Math.abs(s2) < 1e-9 * Math.max(1, dt * dt + dx * dx) ? "light" : s2 > 0 ? "time" : "space";
  // The speed at which the two are at one time, or at one place.
  return { dt, dx, s2, kind, size: Math.sqrt(Math.abs(s2)), level: kind === "space" ? dt / dx : kind === "time" ? dx / dt : null };
}

class Diagram {
  t = 0;
  constructor(params) { this.set(params); }
  set(params) {
    this.params = params;
    return true;
  }
  seek(t) { this.t = Math.max(t, 0); }
  advance(by) { this.seek(this.t + by); }
  /** The speed swings to and fro while it plays, round the one that is set. */
  get u() {
    const { speed, swing } = this.params;
    if (swing === "no") return speed;
    return Math.tanh(Math.atanh(TOP) * Math.sin(2 * Math.PI * this.t) * 0.45);
  }
  frame() {
    const { at, ax, bt, bx } = this.params;
    const u = this.u;
    const events = [[at, ax], [bt, bx]];
    return { t: this.t, u, gamma: 1 / Math.sqrt(1 - u * u), events, mine: events.map((e) => into(u, e)), ...between(...events), kind_: between(...events).kind };
  }
}
const place = ({ w, h, room, slide }) => {
  const small = w < 560;
  const bottom = h - room - (slide ? 4 : small ? 34 : 38); // a slide has a slider of its own in place of the rail
  const scale = Math.max((bottom - 12) / (2 * HALF), 2);
  const [x0, y0] = [w / 2, 6 + (bottom - 6) / 2];
  return { small, bottom, scale, at: ([t, x]) => [x0 + scale * x, y0 - scale * t], from: (px, py) => [(y0 - py) / scale, (px - x0) / scale], rail: { x0: w * 0.2, x1: w * 0.8, y: bottom + (small ? 17 : 19) } };
};
const byRail = railHand((state) => place(state).rail, (share) => ({ speed: Math.tanh((2 * share - 1) * Math.atanh(TOP)), swing: "no" }));
const spot = (words, value) => range(words, [-4, 4, 0.01], value, { text: (v) => v.toFixed(2), advanced: true, note: "By the clocks and rulers of the frame at rest, in seconds and light-seconds." });

export default define({
  name: "diagram",
  title: "Whose now is it?",
  line: "Drag two events about, and find out who may say which came first.",
  backends: ["js"],
  params: {
    speed: range("Your speed", [-TOP, TOP, 0.01], 0, { of: "speed", text: (v) => (Math.abs(v) < 0.005 ? "at rest" : `$${Math.abs(v).toFixed(2)}\\,c$ to the ${v > 0 ? "right" : "left"}`), when: (p) => p.swing === "no" }),
    swing: choice("Your speed changes", [["yes", "To and fro"], ["no", "By hand"]], "yes"),
    curves: choice("Behind the events", [["both", "Grid and curves"], ["grid", "Their grid"], ["none", "Nothing"]], "both", { look: true }),
    at: spot("Time of A", 0), ax: spot("Place of A", 0), bt: spot("Time of B", 1), bx: spot("Place of B", 2.5),
  },
  presets: {
    "Who was first?": { at: 0, ax: 0, bt: 1, bx: 2.5 },
    "A before B, for all": { at: 0, ax: 0, bt: 2.5, bx: 1 },
    "Joined by light": { at: -1, ax: -1, bt: 1, bx: 1 },
  },
  units: { ...SECONDS, also: ["length", "interval"] },
  clock: { unit: "of a swing", pace: () => 1 / 9, step: 0.05 },
  still: 0.16,
  simulate: (p) => new Diagram(p),
  readings: ({ u, gamma, mine, s2, dt, dx }) => ({ you: u, gamma, dt, dx, dt_yours: mine[1][0] - mine[0][0], dx_yours: mine[1][1] - mine[0][1], interval2: s2 }),

  pictures: { stage: canvas(draw, {
    hint: null,
    label: "A spacetime diagram in your own axes, time upwards and distance to the right. Two events, A and B, can be dragged about. As your speed changes they slide along curves, and light lines stay at 45 degrees.",
    cursor: "default",
    hand: {
      ...byRail,
      over(p, state) {
        const near = nearest(p, state);
        const was = state.keep.over;
        state.keep.over = near;
        return byRail.over(p, state) !== false || near !== was;
      },
      leave(p, state) {
        state.keep.over = null;
        byRail.leave(p, state);
      },
      down(p, state, view) {
        const near = nearest(p, state);
        if (near === null) return byRail.down(p, state, view);
        state.keep.event = near;
        // It stands still for the hand, at the speed that it has.
        view.set({ speed: state.frame.u, swing: "no" });
      },
      move(p, state, view) {
        if (!Number.isInteger(state.keep.event)) return byRail.move(p, state, view);
        const [t, x] = into(-state.frame.u, place(state).from(p.x, p.y)).map((v) => Math.min(Math.max(v, -4), 4));
        view.set(state.keep.event === 0 ? { at: t, ax: x } : { bt: t, bx: x });
      },
      up(p, state) {
        state.keep.event = null;
        byRail.up(p, state);
      },
      cancel(p, state) {
        state.keep.event = null;
        byRail.cancel(p, state);
      },
    },
  }) },
  words: [
    STORY,
    "Distance and time both change with the speed of whoever measures. One thing made of both does not: the interval, which is in the list of readings with the sign you pick. An event keeps to the curve on which that is the same, a hyperbola.",
    "The light lines cut the diagram in parts that no change of speed can mix. If light has time enough to get from A to B, then A is first for everybody, and that is what makes cause and effect safe.",
  ],
  conventions: ["signature"],
  tell: ({ u, mine, kind, size, level, dt, s2 }, params, say) => {
    const mineDt = mine[1][0] - mine[0][0];
    const far = (it, n) => say(it, "length", `${it.toFixed(n)} light-seconds`);
    const first = mineDt > 0 ? "A is first" : "B is first";
    const flat = Math.abs(mineDt) < 0.02;
    return {
      story: kind === "space"
        ? `${flat ? "For you they are at one time." : `For you ${first}, by ${Math.abs(mineDt).toFixed(2)} s.`} Not even light gets from one to the other in time, so that is nobody's business but yours. At ${fast(say, Math.abs(level))} to the ${level > 0 ? "right" : "left"} they are at one time.`
        : kind === "time"
          ? `For you ${first}, by ${Math.abs(mineDt).toFixed(2)} s, and it is so for everybody. A clock that is at both reads ${size.toFixed(2)} s between them, the least that anyone finds.`
          : "Light can go from the one to the other. That is so for everybody, whatever times and distances they find.",
      figure: [`${Math.abs(mineDt).toFixed(2)} s`, flat ? "between them, for you" : `between them for you, and ${first}`],
      rows: [
        ["Distance between them, for you", far(Math.abs(mine[1][1] - mine[0][1]), 2)],
        ["For somebody at rest", `${Math.abs(dt).toFixed(2)} s`],
        [kind === "space" ? "Apart, when they are at one time" : "On a clock that is at both", kind === "light" ? null : kind === "time" ? `${size.toFixed(3)} s` : far(size, 3)],
        [`The interval, ${say.called("signature")}`, say(say.as("signature", kind === "light" ? 0 : s2), "interval", `${signed(say.as("signature", kind === "light" ? 0 : s2), 3)} square light-seconds`)],
        ["You go at", fast(say, Math.abs(u))],
      ],
    };
  },
  leavesOut: "Two of the three directions in space, and gravity. With all three the light lines become a cone, and what is said here stays true.",
  notes: [
    ["What is computed", "SRKit's boost carries the two events, and the grid of the frame at rest, into your frame. The curves are the places that an event a second, two and so on from the middle can come to."],
    ["The grid", "The slanting lines are the clocks and the nows of the frame at rest, a second and a light-second apart. In your frame they lean towards the light line from both sides, and never cross it."],
    ["Dragging", "While you drag an event your speed stands still. The handle under the picture changes it."],
  ],
  slide: {
    words: { A: "$A$", B: "$B$", light: "light" },
    at: { swing: "no", at: 0, ax: 0, bt: 1, bx: 2.5 },
    steps: [
      { speed: 0, say: "At rest, $A$ comes first. Light from $A$ can't get to $B$ in time." },
      { speed: 0.4, seconds: 2, say: "At $0.4\\,c$ the two are at one time." },
      { speed: 0.8, seconds: 2, say: "Faster still, and $B$ comes first. Nobody is wrong." },
    ],
    controls: { speed: { caption: "Your speed, as a share of $c$" } },
    notes: "Drag A or B to another place. Once light can get from one to the other, no speed changes their order.",
  },
});
function nearest({ x, y, touch }, state) {
  const { at } = place(state);
  const far = state.frame.mine.map((e) => {
    const [px, py] = at(e);
    return Math.hypot(px - x, py - y);
  });
  const i = far[0] < far[1] ? 0 : 1;
  return far[i] < (touch ? 32 : 18) ? i : null;
}

function draw(c, state) {
  const { frame, params, theme, w, keep, hands, slide } = state;
  const spots = place(state);
  const { small, bottom, scale, at } = spots;
  const { u, mine, kind } = frame;
  const text = small ? 11 : 12;
  const wide = w / 2 / scale + 1;
  c.font = `${text}px ${SANS}`;
  c.save();
  c.beginPath();
  c.rect(0, 0, w, bottom);
  c.clip();
  if (params.curves !== "none") {
    // The other frame's clocks and nows. Long enough to go out of the picture at any speed.
    const long = 60;
    for (let k = -30; k <= 30; k++) {
      const main = k === 0;
      polyline(c, [at(into(u, [-long, k])), at(into(u, [long, k]))], main ? theme.rule : theme.line, main ? 1.5 : 0.8);
      polyline(c, [at(into(u, [k, -long])), at(into(u, [k, long]))], main ? theme.rule : theme.line, main ? 1.5 : 0.8);
    }
  }
  if (params.curves === "both") {
    for (const k of MARKS) for (const s of [-1, 1]) {
      const up = Array.from({ length: 61 }, (_, i) => (i - 30) / 9);
      polyline(c, up.map((f) => at([s * k * Math.cosh(f), k * Math.sinh(f)])), theme.veil(0.2), 1.1);
      polyline(c, up.map((f) => at([k * Math.sinh(f), s * k * Math.cosh(f)])), theme.veil(0.2), 1.1);
    }
  }
  // Light through A, and what it leaves open.
  const [a, b] = mine;
  const L = 2 * (HALF + wide);
  c.beginPath();
  for (const s of [-1, 1]) {
    c.moveTo(...at(a));
    c.lineTo(...at([a[0] + s * L, a[1] - L]));
    c.lineTo(...at([a[0] + s * L, a[1] + L]));
    c.closePath();
  }
  c.fillStyle = theme.veil(0.07);
  c.fill();
  for (const s of [-1, 1]) polyline(c, [at([a[0] - L, a[1] - s * L]), at([a[0] + L, a[1] + s * L])], theme.soft, 1.3);
  // Your now through each, and what joins them.
  for (const e of mine) polyline(c, [at([e[0], -wide]), at([e[0], wide])], theme.ink, 1, [6, 6]);
  polyline(c, [at(a), at(b)], theme.strong, kind === "space" ? 1.6 : 2.6, kind === "space" ? [2, 4] : []);
  c.restore();

  const beside = names(c, theme, w, bottom);
  mine.forEach((e) => beside.keep([...at(e), 12]));
  mine.forEach((e, i) => {
    const p = at(e);
    if (p[1] > bottom + 6) return;
    const hot = keep.event === i || keep.over === i;
    if (hands) disc(c, ...p, hot ? 15 : 11, theme.sheer(0.6), hot ? theme.strong : theme.rule, 1.5);
    disc(c, ...p, 6, theme.strong, theme.paper, 2);
    beside.put(hands && i === 1 && !small ? `${NAMES[i]}: drag me` : NAMES[i], p, { size: text + 2, colour: theme.strong, gap: 14, name: NAMES[i] });
  });
  const [ax, ay] = at([a[0] + 1.6, a[1] - 1.6]);
  if ((slide || !small) && ay > 20 && ax > 60) beside.put("light", [ax, ay], { size: text, colour: theme.soft, gap: 4 });
  rail(c, state, spots.rail, (Math.atanh(Math.max(-TOP, Math.min(TOP, u))) / Math.atanh(TOP) + 1) / 2, small ? ["left", "right"] : ["to the left", "to the right"]);
}
