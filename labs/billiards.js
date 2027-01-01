// One ball hits another at a good part of the speed of light. SRKit finds the touch and what comes of it; Newton's right angle does not survive.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { arrow, inside, label } from "./parts/draw.js";
import { SECONDS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const DEGREE = Math.PI / 180;
const R = 0.5; // radius of a ball at rest
const FROM = 3.5; // how far off the first ball starts
const size = (v) => Math.hypot(...v);
const gammaOf = (u) => Math.sqrt(1 + u[0] ** 2 + u[1] ** 2);
const plain = (u) => u.map((k) => k / gammaOf(u)); // a velocity from a proper velocity

/** The hit: a ball of mass `heavy` at `speed` along x, off the other's middle by `off` of the distance at which it would only graze. */
export function hit({ speed, off, heavy }) {
  const u = [speed / Math.sqrt(1 - speed * speed), 0, 0];
  const [a, b] = [{ t: 0, X: [-FROM, off * 2 * R, 0], u, m: heavy, r: R }, { t: 0, X: [0, 0, 0], u: [0, 0, 0], m: 1, r: R }];
  const it = SR.collide.contact(a, b);
  return { ...it, u, v: [plain(it.ua), plain(it.ub)] };
}
/** The angle between the ways of the two afterwards, and what Newton has for it. */
export function opening({ ua, ub, u }, heavy) {
  const between = (p, q) => (size(p) < 1e-9 || size(q) < 1e-9 ? null : Math.acos(Math.min(1, Math.max(-1, (p[0] * q[0] + p[1] * q[1]) / (size(p) * size(q))))));
  return { angle: between(ua, ub), energy: heavy * gammaOf(u) + 1, after: heavy * gammaOf(ua) + gammaOf(ub) };
}
/** The same hit with Newton's rules, along the same line between the middles. */
function newton(speed, normal, heavy) {
  const along = speed * normal[0];
  const push = (2 * along) / (1 + 1 / heavy);
  return [[speed - (push * normal[0]) / heavy, (-push * normal[1]) / heavy, 0], [push * normal[0], push * normal[1], 0]];
}

class Table {
  t = 0;
  constructor(params) { this.set(params); }
  set(params) {
    const share = this.it ? this.t / this.end : 0;
    this.params = params;
    this.it = hit(params);
    this.more = opening(this.it, params.heavy);
    this.old = newton(params.speed, this.it.normal, params.heavy);
    this.t = share * this.end;
    return true;
  }
  get end() { return this.it.eb.t + 5.5; }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { t, it, more, old, params: { speed, off } } = this;
    const ball = (e, before, after) => (t < e.t ? e.X.map((x, i) => x + before[i] * (t - e.t)) : e.X.map((x, i) => x + after[i] * (t - e.t)));
    const [va, vb] = it.v;
    return {
      t, a: ball(it.ea, [speed, 0, 0], va), b: ball(it.eb, [0, 0, 0], vb), va: t < it.ea.t ? [speed, 0, 0] : va, vb: t < it.eb.t ? [0, 0, 0] : vb,
      start: [-FROM, off * 2 * R, 0], ea: it.ea.X, eb: it.eb.X, out: it.v, old, hitA: t >= it.ea.t, hitB: t >= it.eb.t, angle: more.angle,
      energy: more.energy, after: more.after, speeds: [size(va), size(vb)],
    };
  }
}
const place = ({ w, h, room }) => {
  const small = w < 560;
  const bottom = h - room - 10;
  const scale = Math.min(w / 9.6, bottom / 7.2);
  return { small, scale, at: ([x, y]) => [w * 0.42 + scale * x, bottom / 2 - scale * y + 4], from: (x, y) => [(x - w * 0.42) / scale, (bottom / 2 + 4 - y) / scale] };
};

export default define({
  name: "billiards",
  title: "Billiards near the speed of light",
  tab: "Fast billiards",
  line: "Two equal balls part at a right angle. Not when they are this fast.",
  backends: ["js"],
  params: {
    speed: range("Speed of the first ball", [0.1, 0.98, 0.01], 0.8, { of: "speed", text: (v) => `$${v.toFixed(2)}\\,c$` }),
    off: range("How far off the middle it hits", [-0.95, 0.95, 0.01], 0.6, { text: (v) => (Math.abs(v) < 0.005 ? "straight on" : `${Math.round(Math.abs(v) * 100)}% ${v > 0 ? "above" : "below"}`) }),
    heavy: range("Its mass, against the other's", [0.25, 4, 0.25], 1, { text: (v) => `${v}×` }),
    old: choice("Newton's way for them", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true }),
  },
  presets: {
    "At $0.8\\,c$": { speed: 0.8, off: 0.6, heavy: 1 },
    "At a tenth of $c$": { speed: 0.1, off: 0.6, heavy: 1 },
    "At $0.98\\,c$": { speed: 0.98, off: 0.75, heavy: 1 },
  },
  units: SECONDS,
  clock: { unit: "s", pace: (p, run) => run.end / 7, rest: 1.5, step: 0.25 },
  still: (p) => hit(p).eb.t + 3.6,
  simulate: (p) => new Table(p),
  readings: ({ t, angle, speeds, energy, after }) => ({ t, angle: angle === null ? null : angle / DEGREE, first: speeds[0], other: speeds[1], energy, after }),

  pictures: { stage: canvas(draw, {
    hint: null,
    label: "A table seen from above. A ball comes in from the left and hits another that is at rest. They part at less than a right angle; dashed lines show where Newton's rules would send them. The first ball can be dragged up or down.",
    cursor: "default",
    hand: {
      over(p, state) {
        const near = nearFirst(p, state);
        if (near === Boolean(state.keep.near)) return false;
        state.keep.near = near;
      },
      leave(p, state) { state.keep.near = false; },
      down(p, state) {
        if (!nearFirst(p, state)) return false;
        state.keep.held = true;
      },
      move(p, state, view) { view.set({ off: Math.min(Math.max(place(state).from(p.x, p.y)[1] / (2 * R), -0.95), 0.95) }); },
      up(p, state) { state.keep.held = false; },
      cancel(p, state) { state.keep.held = false; },
    },
  }) },
  sound: {
    says: "A knock when the balls meet.",
    hear: ({ frame, t, params }, was) => {
      const at = hit(params).eb.t;
      return frame && at > was.t && at <= t ? [{ body: "tone", pitch: 520, seconds: 0.12, loud: 0.35, t: at }] : [];
    },
  },
  words: [
    STORY,
    "Newton's right angle is Pythagoras: with equal masses the squares of the speeds add up, and so do the arrows. At high speed energy goes as $\\sqrt{1 + p^2}$, not as $p^2$, and the triangle closes to less than a right angle.",
    "Particle physicists saw this in cloud chambers in 1932, with fast electrons that hit electrons at rest. It was one of the first direct looks at how energy and momentum really go together.",
  ],
  tell: ({ angle, speeds, hitB, energy }, { speed, heavy, off }, say) => {
    const deg = angle === null ? null : angle / DEGREE;
    return {
      story: !hitB
        ? `A ball comes in at ${fast(say, speed)}. The other is at rest.`
        : deg === null
          ? "Straight on, with equal masses: the first ball stops and the other goes on in its place. That is so at any speed."
          : heavy === 1
            ? `They part at ${deg.toFixed(1)}°. Newton has 90° for two equal balls, however they hit.`
            : `They part at ${deg.toFixed(1)}°, the first at ${fast(say, speeds[0], 3)} and the other at ${fast(say, speeds[1], 3)}.`,
      figure: [deg === null ? "one stops" : `${deg.toFixed(1)}°`, deg === null ? "and the other takes over" : "between the two, once they have parted"],
      rows: [
        ["The first ball, afterwards", fast(say, speeds[0], 3)],
        ["The other, afterwards", fast(say, speeds[1], 3)],
        ["Hits off the middle by", `${Math.round(Math.abs(off) * 100)}%`],
        ["Energy, before and after", `$${energy.toFixed(3)}\\,mc^2$`],
      ],
    };
  },
  notes: [
    ["What is computed", "SRKit finds when the two touch, in the frame where their momenta cancel, and turns the momenta there about the line between the middles. Energy and momentum are the same before and after, to the last digits."],
    ["Not at one time", "A ball on the move is flat, 0.6 as thick at $0.8\\,c$. In this frame the kinks in the two ways come at slightly different times, as each is put at its own ball's middle."],
    ["What is left out", "No ball could take this. Think of electrons or protons: the rule needs only that nothing is lost to heat or to new particles."],
  ],
});
function nearFirst({ x, y, touch }, state) {
  const { at } = place(state);
  const [sx, sy] = at(state.frame.start);
  return Math.hypot(x - sx, y - sy) < (touch ? 34 : 22);
}

function draw(c, state) {
  const { frame, params, theme, w, h, hands, keep } = state;
  const { small, scale, at } = place(state);
  const { a, b, va, vb, start, ea, eb, out, old, hitA, hitB, angle, t } = frame;
  const text = small ? 11 : 12;
  c.font = `${text}px ${SANS}`;
  const on = (from, v, long) => {
    const s = size(v);
    return s < 1e-9 ? from : from.map((x, i) => x + (v[i] / s) * long);
  };
  // The ways: gone in full, to come in dots, and Newton's dashed.
  polyline(c, [at(start), at(ea)], theme.line, 1.4, [2, 5]);
  if (params.old === "yes") for (const [from, v] of [[ea, old[0]], [eb, old[1]]]) if (size(v) > 1e-6) polyline(c, [at(from), at(on(from, v, 9))], theme.rule, 1.4, [7, 6]);
  if (hitA) for (const [from, v] of [[ea, out[0]], [eb, out[1]]]) if (size(v) > 1e-6) polyline(c, [at(from), at(on(from, v, 9))], theme.line, 1.4, [2, 5]);
  polyline(c, [at(start), ...(hitA ? [at(ea)] : []), at(a)], theme.soft, 2);
  if (hitB) polyline(c, [at(eb), at(b)], theme.soft, 2);

  if (hitB && angle !== null) {
    const [p, q] = out.map((v) => Math.atan2(v[1], v[0]));
    const mid = [(ea[0] + eb[0]) / 2, (ea[1] + eb[1]) / 2];
    const n = 24;
    polyline(c, Array.from({ length: n + 1 }, (_, i) => at([mid[0] + 1.25 * Math.cos(p + ((q - p) * i) / n), mid[1] + 1.25 * Math.sin(p + ((q - p) * i) / n)])), theme.strong, 1.6);
    const m = at([mid[0] + 1.75 * Math.cos((p + q) / 2), mid[1] + 1.75 * Math.sin((p + q) / 2)]);
    inside(c, theme, `${(angle / DEGREE).toFixed(1)}°`, m[0], m[1] + 5, w, { align: "center", size: small ? 14 : 17, colour: theme.strong });
  }
  if (hands) {
    const [x, y] = at(start);
    disc(c, x, y, keep.held || keep.near ? R * scale + 6 : R * scale + 2, null, keep.held || keep.near ? theme.strong : theme.rule, 1.4);
    if (t > 0.15) inside(c, theme, "drag me", x, y + R * scale + 18, w, { align: "center", size: text, colour: theme.soft });
  }
  for (const [X, v, fill] of [[b, vb, theme.soft], [a, va, theme.strong]]) {
    // Flat along its way, by its γ.
    const s = size(v);
    const g = Math.sqrt(1 - s * s);
    const dir = s > 1e-9 ? Math.atan2(v[1], v[0]) : 0;
    const round = Array.from({ length: 41 }, (_, i) => {
      const [p, q] = [R * g * Math.cos((i * Math.PI) / 20), R * Math.sin((i * Math.PI) / 20)];
      return at([X[0] + p * Math.cos(dir) - q * Math.sin(dir), X[1] + p * Math.sin(dir) + q * Math.cos(dir)]);
    });
    c.beginPath();
    round.forEach((p, i) => c[i ? "lineTo" : "moveTo"](...p));
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (s > 1e-6) arrow(c, at(on(X, v, R * 1.15)), at(on(X, v, R * 1.15 + 0.9 * s)), theme.ink, 2, 9);
  }
  if (params.old === "yes") label(c, theme, "dashed: Newton", 12, 20, { size: text, colour: theme.soft });
}
