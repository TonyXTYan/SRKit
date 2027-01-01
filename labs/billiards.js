// One ball hits another at a good part of the speed of light. SRKit finds the touch and what comes of it; Newton's right angle does not survive.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, glow, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { calm } from "./kit/style.js";
import { arrow, inside, label } from "./parts/draw.js";
import { mix, over } from "./parts/over.js";
import { into } from "./parts/slice.js";
import { SECONDS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const DEGREE = Math.PI / 180;
const R = 0.5; // radius of a ball at rest
const FROM = 3.5; // how far off the first ball starts
const size = (v) => Math.hypot(...v);
const gammaOf = (u) => Math.sqrt(1 + u[0] ** 2 + u[1] ** 2);
const plain = (u) => u.map((k) => k / gammaOf(u)); // a velocity from a proper velocity

/**
 * The hit: a ball of mass `heavy` at `speed` along x, whose middle passes the other's by `off` of the distance at which it would only graze.
 * Both are flat in the frame where their momenta cancel, and there, at one time, they touch. With the normal n of both outlines in that point, a ball that is g as thick as wide has the point at
 * R(g²nx, ny)/h from its middle, h² = g²nx² + ny². SRKit turns the momenta about n.
 */
export function hit({ speed, off, heavy }) {
  const u = [speed / Math.sqrt(1 - speed * speed), 0, 0];
  const V = Math.tanh(middle(speed, heavy));
  const ways = [speed, 0].map((v) => { const [t, x] = into(V, [1, v]); return x / t; });
  const thin = ways.map((v) => 1 - v * v); // g²
  const wide = (ny) => thin.map((g) => Math.sqrt(g * (1 - ny * ny) + ny * ny));
  let [lo, hi] = [0, 1]; // the normal's part across the way: the more off the middle, the more of it
  for (let i = 0; i < 60; i++) { const ny = (lo + hi) / 2; wide(ny).reduce((sum, h) => sum + ny / h, 0) < 2 * Math.abs(off) ? (lo = ny) : (hi = ny); }
  const ny = off === 0 ? 0 : (lo + hi) / 2;
  const normal = [Math.sqrt(1 - ny * ny), -Math.sign(off) * ny, 0];
  const reach = wide(ny).map((h, i) => [(R * thin[i] * normal[0]) / h, (R * normal[1]) / h]); // from each middle to the point
  const [t1, x1] = into(V, [0, -FROM]);
  const T = (ways[0] * t1 - x1 - reach[0][0] - reach[1][0]) / (ways[0] - ways[1]);
  const event = (x, y) => { const [t, X] = into(-V, [T, x]); return { t, X: [X, y, 0] }; };
  const at = x1 + ways[0] * (T - t1);
  const [ua, ub] = SR.collide.elastic(heavy, u, 1, [0, 0, 0], normal);
  return { ea: event(at, 2 * R * off), eb: event(ways[1] * T, 0), touch: event(at + reach[0][0], 2 * R * off + reach[0][1]), normal, ua, ub, u, v: [plain(ua), plain(ub)] };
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

/** How far a frame is from the table's towards the first ball's, as a share of that ball's rapidity: 0 for the table, 1 for the ball as it comes, and between them the one in which the momenta cancel. */
export const shareOf = ({ frame, speed, heavy }) => (frame === "table" ? 0 : frame === "first" ? 1 : middle(speed, heavy) / Math.atanh(speed));
const middle = (speed, heavy) => { const u = speed / Math.sqrt(1 - speed * speed); return Math.atanh((heavy * u) / (heavy * Math.sqrt(1 + u * u) + 1)); };

/**
 * The hit as the frame at `share` of the way has it, `t` seconds into the picture: SRKit's boost of the two kinks and of the velocities. The other ball is hit at the same moment and the same place of the picture in all of them.
 * `base` is { speed, heavy, ea, eb, touch, out, old }, as the table has it.
 */
export function seen({ speed, heavy, ea, eb, touch: met, out, old }, share, t) {
  const u = Math.tanh(share * Math.atanh(speed));
  const velocity = ([x, y]) => { const [dt, dx] = into(u, [1, x]); return [dx / dt, y / dt, 0]; };
  const [pa, pb, pt] = [ea, eb, met].map(({ t: at, X }) => into(u, [at, X[0]]));
  const back = eb.X[0] - pb[1];
  const [ka, kb] = [[pa[0] - pb[0] + eb.t, [pa[1] + back, ea.X[1], 0]], [eb.t, eb.X]];
  const [before, after] = [[[speed, 0], [0, 0]].map(velocity), out.map(velocity)];
  const on = ([at, X], v) => X.map((x, i) => x + v[i] * (t - at));
  const [hitA, hitB] = [ka, kb].map(([at]) => t >= at);
  // Newton's frames have velocities taken off, and his middle of the two goes at another speed.
  const cut = middle(speed, heavy) / Math.atanh(speed);
  const his = (speed * heavy) / (heavy + 1);
  const less = share <= cut ? (his * share) / cut : his + ((speed - his) * (share - cut)) / (1 - cut);
  const [v, w] = after;
  const sizes = [size(v), size(w)];
  const V = Math.tanh(middle(speed, heavy) - share * Math.atanh(speed));
  const touch = { t: pt[0] - pb[0] + eb.t, X: [pt[1] + back, met.X[1], 0] };
  return {
    touch, V, turns: [ka, kb].map(([at, X], i) => ({ off: [at - touch.t, X[0] - touch.X[0], X[1] - touch.X[1]], ways: [before[i], after[i]] })),
    a: on(ka, hitA ? v : before[0]), b: on(kb, hitB ? w : before[1]), va: hitA ? v : before[0], vb: hitB ? w : before[1],
    start: ka[1].map((x, i) => x - before[0][i] * ka[0]), from: kb[1].map((x, i) => x - before[1][i] * kb[0]), ea: ka[1], eb: kb[1], out: after, old: old.map(([x, y]) => [x - less, y, 0]), hitA, hitB, speeds: sizes, came: before.map(size),
    angle: Math.min(...sizes) < 1e-9 ? null : Math.acos(Math.min(1, Math.max(-1, (v[0] * w[0] + v[1] * w[1]) / (sizes[0] * sizes[1])))),
    energy: [before, after].map(([p, q]) => heavy / Math.sqrt(1 - size(p) ** 2) + 1 / Math.sqrt(1 - size(q) ** 2)), apart: ka[0] - kb[0], u,
  };
}

/**
 * The outline of ball `i` at the time `t` of a frame from `seen`, as points. In the centre of momentum a ball turns all at once. Its parts do so at one time there and not in another frame, so each is carried over on its own.
 * How it goes over from being flat along the one way to being flat along the other, in the time that light takes to cross it, is a drawing. SRKit has it turn in no time.
 */
export function outline({ touch, V, turns }, i, t, points = 72) {
  const { off, ways } = turns[i];
  const X = into(V, off)[1]; // the middle as it turns, in the centre of momentum, from the touch
  const [[tt, xt], [tx, xx]] = [into(-V, [1, 0]), into(-V, [0, 1])];
  const v = ways.map(([x, y]) => { const [dt, dx] = into(V, [1, x]); return [dx / dt, y / dt]; });
  const late = (x, w) => (t - touch.t - tx * x) / (tt + tx * w[0]); // the time there, since it turned, of what is at x and is seen at the time t here
  const wayAt = (x) => v[late(x, v[0]) <= 0 ? 0 : 1];
  const [slide, bounce] = [-1, 1].map((sign) => v[0].map((k, j) => (k - sign * v[1][j]) / 2)); // across the line between the middles, and along it
  return Array.from({ length: points }, (_, j) => {
    const at = [R * Math.cos((2 * Math.PI * j) / points), R * Math.sin((2 * Math.PI * j) / points)];
    const spot = (w) => { // flat along the way w
      const ww = w[0] ** 2 + w[1] ** 2;
      const along = ww < 1e-18 ? 0 : ((Math.sqrt(1 - ww) - 1) * (at[0] * w[0] + at[1] * w[1])) / ww;
      return [X + at[0] + along * w[0], off[2] + at[1] + along * w[1]];
    };
    const [was] = spot(v[0]);
    const T = late(was, wayAt(was));
    const s = Math.min(Math.max(T / (2 * R), 0), 1);
    const back = 1 - 2 * s * s * (3 - 2 * s);
    let [x, y] = spot(slide.map((k, j) => k + back * bounce[j]));
    const past = Math.max(x * bounce[0] + y * bounce[1], 0) / (bounce[0] ** 2 + bounce[1] ** 2); // it stays on its own side of the line through the touch
    [x, y] = [x - past * bounce[0], y - past * bounce[1]];
    const way = wayAt(x);
    const then = late(x, way);
    return [touch.X[0] + xt * then + xx * (x + way[0] * then), touch.X[1] + y + way[1] * then];
  });
}
/** How near the hit it is, from 0 to 1, for the slowing down and the closer look: 1 from a little before the first ball turns to a little after the other has. */
export function nearness({ touch, apart }, speed, t) {
  const since = Math.abs(t - touch.t) - Math.abs(apart) / 2;
  const [full, none] = t < touch.t ? [0.5 / speed, 1.5 / speed] : [Math.min(0.5 / speed, 1.2), Math.min(1.5 / speed, 3)];
  const s = Math.min(Math.max((none - since) / (none - full), 0), 1);
  return s * s * (3 - 2 * s);
}

class Table {
  t = 0;
  constructor(params) { this.set(params); }
  set(params) {
    const share = this.it ? this.t / this.end : 0;
    this.params = params;
    this.it = hit(params);
    this.old = newton(params.speed, this.it.normal, params.heavy);
    this.t = share * this.end;
    return true;
  }
  get end() { return this.it.eb.t + 5.5; }
  /** Seven seconds for all of it, and about four for the hit alone where that is slowed down. */
  get pace() {
    const { speed, hit: look } = this.params;
    const it = this.frame();
    return look === "close" ? mix(this.end / 7, (Math.abs(it.apart) + 0.5 / speed + Math.min(0.5 / speed, 1.2)) / 4, nearness(it, speed, this.t)) : this.end / 7;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { t, it, old, params } = this;
    const base = { speed: params.speed, heavy: params.heavy, ea: { t: it.ea.t, X: [...it.ea.X] }, eb: { t: it.eb.t, X: [...it.eb.X] }, touch: it.touch, out: it.v, old };
    const now = seen(base, shareOf(params), t);
    return { t, base, ...now, energy: now.energy[0], after: now.energy[1] };
  }
}
const place = ({ w, h, room, params, frame, over: to = shareOf(params) }) => {
  const small = w < 560;
  const x0 = w * (0.42 + 0.16 * to); // more room on the side that they go to
  const bottom = h - room - 10;
  const far = Math.min(w / 9.6, bottom / 7.2);
  const near = params.hit === "close" ? nearness(frame, params.speed, frame.t) : 0;
  const scale = far * (globalThis.matchMedia && calm() ? 1 : 1 + near); // closer round the touch, which stays where it is, but not for somebody who wants less motion
  const [cx, cy] = [x0 + (far - scale) * frame.touch.X[0], bottom / 2 + 4 - (far - scale) * frame.touch.X[1]];
  return { small, scale, near, at: ([x, y]) => [cx + scale * x, cy - scale * y], from: (x, y) => [(x - cx) / scale, (cy - y) / scale] };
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
    frame: choice("The picture is for", [["table", "The table"], ["centre", "The centre of momentum"], ["first", "The first ball, as it comes"]], "table"),
    hit: choice("At the hit", [["close", "Slowly and close up"], ["plain", "Like the rest"]], "close"),
    old: choice("Newton's way for them", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true }),
  },
  presets: {
    "At $0.8\\,c$": { speed: 0.8, off: 0.6, heavy: 1 },
    "At a tenth of $c$": { speed: 0.1, off: 0.6, heavy: 1 },
    "At $0.98\\,c$": { speed: 0.98, off: 0.75, heavy: 1 },
    "In the centre of momentum": { speed: 0.8, off: 0.6, heavy: 1, frame: "centre" },
  },
  units: SECONDS,
  clock: { unit: "s", pace: (p, run) => run.pace, rest: 1.5, step: 0.25 },
  still: (p) => hit(p).eb.t + 3.6,
  simulate: (p) => new Table(p),
  readings: ({ t, angle, speeds, energy, after }) => ({ t, angle: angle === null ? null : angle / DEGREE, first: speeds[0], other: speeds[1], energy, after }),

  pictures: { stage: over(canvas(draw, {
    hint: null,
    label: "A table seen from above. A ball comes in from the left and hits another that is at rest. They part at less than a right angle; dashed lines show where Newton's rules would send them. The first ball can be dragged up or down. The same hit can be seen from the centre of momentum, where they part back to back, or by the first ball.",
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
  }), shareOf) },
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
  tell: ({ angle, speeds, hitA, hitB, energy, came, apart }, { speed, heavy, off, frame }, say) => {
    const deg = angle === null ? null : angle / DEGREE;
    return {
      story: hitA !== hitB
        ? `${frame === "table" ? "For the table" : "For the first ball as it came"} ${hitA ? "the first ball has turned and the other turns" : "the other ball has turned and the first turns"} ${say(Math.abs(apart), "time", `${Math.abs(apart).toFixed(2)} s`)} later. Where their momenta cancel both turn at one time, as they touch.`
      : frame === "centre"
        ? !hitB
          ? `Here the two momenta cancel. The balls come at each other at ${fast(say, came[0], 3)} and ${fast(say, came[1], 3)}.`
          : "They part back to back, as fast as they came. Newton has that as well. All that is different is how to get back to the table, so that is where the right angle is lost."
        : frame === "first"
          ? !hitB
            ? `For the first ball the other one comes, and the table with it, at ${fast(say, came[1])}.`
            : deg === null
              ? "Straight on, with equal masses: the other ball stops, and the first goes off in its place."
              : `They part at ${deg.toFixed(1)}°${heavy === 1 ? ", as for the table. With equal masses nobody can say which of them was hit" : ""}.`
      : !hitB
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
    ["What is computed", "The two are flat, and where their momenta cancel their outlines touch in one point. SRKit turns the momenta there about the line square to both outlines in it. Energy and momentum are the same before and after, to the last digits. Newton's way is for a push along the same line."],
    ["The hit, close up", "The playing slows down and the picture comes nearer. The ring is light from the touch, which goes out at $c$ for everybody. In the centre of momentum each ball turns all at once. For the table that is not at one time: the first ball turns from its back to its front, and the other from the side that is hit. So while they turn, each is bent. How its flatness goes over from the old way to the new is a drawing. A ball that turns at once is an idea too: news of the touch can't cross it faster than light, so a real one would ring."],
    ["Not at one time", "A ball on the move is flat, 0.6 as thick at $0.8\\,c$. In the table's frame the kinks in the two ways come at slightly different times, as each is put at its own ball's middle, and the first one before the two touch. In the centre of momentum all of it comes at one time."],
    ["For whom", "SRKit's boost takes both kinks and all four velocities over to another frame that goes the first ball's way. What is across the way stays. In the centre of momentum the angle is 180° for Einstein and Newton alike. Going back adds a velocity to both balls, and Newton's sum and Einstein's are not the same. The pictures on the way from one frame to another are real ones, each for somebody who goes at a speed between."],
    ["What is left out", "No ball could take this. Think of electrons or protons: the rule needs only that nothing is lost to heat or to new particles."],
  ],
});
function nearFirst({ x, y, touch }, state) {
  const { at } = place(state);
  const [sx, sy] = at(state.frame.start);
  return Math.hypot(x - sx, y - sy) < (touch ? 34 : 22);
}

function draw(c, state) {
  const { params, theme, w, h, hands, keep, over: to } = state;
  const frame = to === shareOf(params) ? state.frame : { ...state.frame, ...seen(state.frame.base, to, state.frame.t) };
  const { small, scale, at, near } = place({ ...state, frame });
  const { a, b, touch, apart, va, vb, start, from: other, ea, eb, out, old, hitA, hitB, angle, t } = frame;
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
  if (to > 0) { // the other one comes too
    polyline(c, [at(other), at(eb)], theme.line, 1.4, [2, 5]);
    polyline(c, [at(other), at(hitB ? eb : b)], theme.soft, 2);
  }
  if (hitB) polyline(c, [at(eb), at(b)], theme.soft, 2);

  if (hitA && hitB && angle !== null) {
    const [p, far] = out.map((v) => Math.atan2(v[1], v[0]));
    const turn = Math.atan2(Math.sin(far - p), Math.cos(far - p)); // the short way round
    const q = p + (Math.PI - Math.abs(turn) < 1e-6 ? -Math.sign(Math.sin(p) || 1) * Math.PI : turn); // and where both are as long, the one ahead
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
  // The light of the touch, which goes out from it at c for everybody.
  const since = t - touch.t;
  const lit = since < 0 ? 0 : near * Math.max(0, 1 - since / 1.6);
  if (lit > 0) {
    const [x, y] = at(touch.X);
    glow(c, x, y, 0.45 * scale * lit + 1, theme);
    disc(c, x, y, since * scale, null, theme.veil(0.7 * lit), 1.5);
  }
  for (const [i, X, v, fill] of [[1, b, vb, theme.soft], [0, a, va, theme.strong]]) {
    c.beginPath();
    outline(frame, i, t).forEach((p, k) => c[k ? "lineTo" : "moveTo"](...at(p)));
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    const s = size(v);
    if (s > 1e-6) arrow(c, at(on(X, v, R * 1.15)), at(on(X, v, R * 1.15 + 0.9 * s)), theme.ink, 2, 9);
  }
  if (params.old === "yes") label(c, theme, "dashed: Newton", 12, 20, { size: text, colour: theme.soft });
}
