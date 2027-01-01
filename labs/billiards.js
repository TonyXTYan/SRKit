// One ball hits another at a good part of the speed of light. SRKit finds the touch and what comes of it; Newton's right angle does not survive.

import { STORY, choice, define, range } from "./kit/define.js";
import { SANS, disc, polyline } from "./kit/draw.js";
import { canvas } from "./kit/pictures.js";
import { calm } from "./kit/style.js";
import { arrow, inside, label } from "./parts/draw.js";
import { heat, heatKey } from "./parts/heat.js";
import { mix, over } from "./parts/over.js";
import { press } from "./parts/press.js";
import { sequence, timeline } from "./parts/sequence.js";
import { into } from "./parts/slice.js";
import { SECONDS, fast } from "./parts/units.js";
import SR from "./srkit.js";

const DEGREE = Math.PI / 180;
const R = 0.5; // radius of a ball at rest
const FROM = 3.5; // how far off the first ball starts
const STEEL = 5900 / 299792458; // sound in it, against c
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
 * The hit as the frame at `share` of the way has it, `t` seconds into the picture: SRKit's boost of what happens in the centre of momentum, and of the velocities. A ball that were hit all at once would turn in `ea` or `eb`. The other
 * one has that at the same moment and the same place of the picture in all frames.
 * `base` is { speed, heavy, sound, normal, ea, eb, touch, out, old }, as the table has it.
 */
export function seen({ speed, heavy, sound, normal, ea, eb, touch: met, out, old }, share, t) {
  const u = Math.tanh(share * Math.atanh(speed));
  const velocity = ([x, y]) => { const [dt, dx] = into(u, [1, x]); return [dx / dt, y / dt, 0]; };
  const [pa, pb, pt] = [ea, eb, met].map(({ t: at, X }) => into(u, [at, X[0]]));
  const back = eb.X[0] - pb[1];
  const [ka, kb] = [[pa[0] - pb[0] + eb.t, [pa[1] + back, ea.X[1], 0]], [eb.t, eb.X]];
  const [before, after] = [[[speed, 0], [0, 0]].map(velocity), out.map(velocity)];
  // Newton's frames have velocities taken off, and his middle of the two goes at another speed.
  const cut = middle(speed, heavy) / Math.atanh(speed);
  const his = (speed * heavy) / (heavy + 1);
  const less = share <= cut ? (his * share) / cut : his + ((speed - his) * (share - cut)) / (1 - cut);
  const touch = { t: pt[0] - pb[0] + eb.t, X: [pt[1] + back, met.X[1], 0] };
  const balls = pressed({ speed, heavy, sound, normal }, share, touch);
  const crushed = balls.some((it) => it.crushed);
  const middles = balls.map((it, i) => {
    const { at, phase } = it.find(it.middle, t);
    const [stop, leave] = it.events(it.middle);
    return { at: [...at, 0], phase, v: [...it.ways[phase], 0], stop, leave: crushed ? null : leave, start: [ka, kb][i][1].map((x, j) => x - before[i][j] * [ka, kb][i][0]) };
  });
  const [v, w] = after;
  const sizes = [size(v), size(w)];
  return {
    touch, middles, crushed, needs: Math.max(...balls.map((it) => it.beta)), phase: middles.map((it) => it.phase),
    span: [Math.min(touch.t, ...middles.map(({ stop }) => stop.t)), Math.max(...middles.map(({ stop, leave }) => (crushed ? stop : leave).t))],
    a: middles[0].at, b: middles[1].at, va: middles[0].v, vb: middles[1].v,
    start: middles[0].start, from: middles[1].start, ea: ka[1], eb: kb[1], out: after, old: old.map(([x, y]) => [x - less, y, 0]), speeds: sizes, came: before.map(size),
    angle: crushed || Math.min(...sizes) < 1e-9 ? null : Math.acos(Math.min(1, Math.max(-1, (v[0] * w[0] + v[1] * w[1]) / (sizes[0] * sizes[1])))),
    energy: [before, after].map(([p, q]) => heavy / Math.sqrt(1 - size(p) ** 2) + 1 / Math.sqrt(1 - size(q) ** 2)), apart: ka[0] - kb[0], u,
  };
}
/**
 * The two balls as they are pressed against each other, for the frame at `share` of the way. Each is worked out in the centre of momentum by `press` and carried over part by part. What `press` has for a wall is the line through the
 * touch that is square to the push.
 */
export function pressed({ speed, heavy, sound, normal }, share, touch) {
  const mid = middle(speed, heavy);
  const V = Math.tanh(mid - share * Math.atanh(speed));
  const [[tt, xt], [tx, xx]] = [into(-V, [1, 0]), into(-V, [0, 1])];
  const centre = Math.tanh(mid);
  const two = [speed, 0].map((v, i) => { const [t, x] = into(centre, [1, v]); return press([x / t, 0], normal.slice(0, 2).map((n) => (i ? -n : n)), R, sound); });
  const until = Math.max(...two.map((it) => it.end));
  const over = ({ T, X }) => (T === Infinity ? { t: Infinity, X: [0, 0] } : { t: touch.t + tt * T + tx * X[0], X: [touch.X[0] + xt * T + xx * X[0], touch.X[1] + X[1]] });
  const crushed = two.some((it) => it.crushed);
  return two.map((it) => {
    const ways = it.ways.map(([x, y]) => { const t = tt + tx * x; return [(xt + xx * x) / t, y / t]; });
    const events = (part) => { const [stop, leave] = it.events(part, until); return [over(stop), over(crushed ? { T: Infinity } : leave)]; };
    return {
      ...it, ways, events,
      /** Where a part is at the time t of this frame, and what it does: 0 as it comes, 1 while it is held, 2 as it goes. */
      find(part, t) {
        const [stop, leave] = events(part);
        const phase = t < stop.t ? 0 : t < leave.t ? 1 : 2;
        const from = phase === 2 ? leave : stop;
        return { at: from.X.map((x, i) => x + ways[phase][i] * (t - from.t)), phase, since: t - stop.t, left: t - leave.t };
      },
    };
  });
}
/** What of a ball from `pressed` is held at the time t, as tiles `{ points, dense }` that cover it. `dense` is how dense it is there, against the ball before the hit, for who is held with it. */
export function tiles(ball, t) {
  const rows = ball.rows.map((row) => row.filter((_, k) => k % 2 === 0).map((part) => ({ ...ball.find(part, t), dense: part[3] })));
  const all = [];
  for (let j = 0; j + 1 < rows.length; j++) for (let k = 0; k + 1 < rows[j].length; k++) {
    const four = [rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]];
    const held = four.filter(({ phase }) => phase === 1);
    if (held.length) all.push({ points: four.map((it) => it.at), dense: held.reduce((sum, it) => sum + it.dense, 0) / held.length });
  }
  return all;
}
/** The outline of a ball from `pressed` at the time t, and the outline of what of it is held, or null. */
export function outline(ball, t) {
  const edges = ball.rows.map((row) => {
    const parts = row.map((part) => ball.find(part, t));
    const held = parts.flatMap(({ phase }, k) => (phase === 1 ? [k] : []));
    if (!held.length) return null;
    const edge = (k, next) => { // between a part that is held and the next one, which isn't
      const [p, q] = [parts[k], parts[next]];
      if (!q) return p.at;
      const [x, y] = q.phase === 0 ? [p.since, q.since] : [p.left, q.left];
      const s = Number.isFinite(x) && Number.isFinite(y) && x !== y ? Math.min(Math.max(x / (x - y), 0), 1) : 0;
      return mix(p.at, q.at, s);
    };
    return [edge(held[0], held[0] - 1), edge(held.at(-1), held.at(-1) + 1)];
  }).filter(Boolean);
  return { rim: ball.rim.map((part) => ball.find(part, t).at), held: edges.length > 1 ? [...edges.map(([p]) => p), ...edges.map(([, q]) => q).reverse()] : null };
}
/**
 * The way of a ball from `pressed` as a whole: `at(t)` is the middle of all its parts, each of which counts for as much of the disc as it stands for, and `way(t)` is how fast that goes. Away from the hit it is the middle of the ball. In the
 * hit the parts stop and leave one after another, so it turns without a corner. `first` and `last` are when the first part stops and when the last one leaves, or is stopped for good, and `turn` is when the last one stops.
 */
export function whole(ball) {
  const parts = ball.rows.flatMap((row) => row.map((part, k) => {
    const [stop, leave] = ball.events(part);
    const across = 1 - part[1] ** 2; // the rows are as far apart as their angles, and as long as its cosine
    return { stop, leave, weight: across * (k && k < row.length - 1 ? 1 : 0.5) };
  }));
  const all = parts.reduce((sum, { weight }) => sum + weight, 0);
  const every = [...parts, ...ball.rim.map((part) => { const [stop, leave] = ball.events(part); return { stop, leave }; })];
  const phase = ({ stop, leave }, t) => (t < stop.t ? 0 : t < leave.t ? 1 : 2);
  const mean = (of) => [0, 1].map((i) => parts.reduce((sum, part) => sum + part.weight * of(part, i), 0) / all);
  return {
    at: (t) => mean((part, i) => { const n = phase(part, t); const from = n === 2 ? part.leave : part.stop; return from.X[i] + ball.ways[n][i] * (t - from.t); }),
    way: (t) => mean((part, i) => ball.ways[phase(part, t)][i]),
    first: Math.min(...every.map(({ stop }) => stop.t)),
    turn: Math.max(...every.map(({ stop }) => stop.t)),
    last: Math.max(...every.map(({ stop, leave }) => (leave.t === Infinity ? stop : leave).t)),
  };
}
const kept = new Map();
const MARKS = { few: 10, some: 50, many: 100 };
/** What the picture of `base` from the frame at `share` needs at every moment alike: the two balls, their ways through the hit and the times to mark, of which there are `few`, `some` or `many`. */
export function course(base, share, end, ticks = "some") {
  const key = [base.speed, base.heavy, base.sound, ...base.normal, share, end, ticks].join();
  if (kept.has(key)) return kept.get(key);
  const { touch } = seen(base, share, 0);
  const balls = pressed(base, share, touch);
  const ways = balls.map(whole);
  const first = Math.min(touch.t, ...ways.map((it) => it.first)); // the touch is the first in the centre of momentum. For others the faces can meet a little earlier elsewhere
  const last = Math.max(...ways.map((it) => it.last));
  const N = 72;
  const turns = Array.from({ length: N + 1 }, (_, i) => first + ((last - first) * i) / N);
  const times = sequence(first, last, end, MARKS[ticks]);
  const turn = Math.max(...ways.map((it) => it.turn));
  const dense = balls.filter((ball) => !ball.crushed).flatMap((ball) => ball.rows.flat().map((part) => part[3])); // one that goes flat has no number for that
  const most = dense.length ? Math.max(...dense) : null;
  const it = { balls, flat: balls.map((ball) => ball.crushed), turn, most, ways, times, marks: ways.map((way) => times.marks.map((mark) => ({ ...mark, X: way.at(mark.t), v: way.way(mark.t) }))), lines: ways.map((way) => [0, ...turns, end].map((t) => ({ t, X: way.at(t) }))) };
  if (kept.size > 3) kept.delete(kept.keys().next().value);
  kept.set(key, it);
  return it;
}
/** How near the hit it is, from 0 to 1, for the slowing down and the closer look: 1 from a little before the first ball is stopped to a little after the other has left. */
export function nearness({ span: [first, last] }, speed, t) {
  const [since, full, none] = t < (first + last) / 2 ? [first - t, 0.5 / speed, 1.5 / speed] : [t - last, Math.min(0.5 / speed, 1.2), Math.min(1.5 / speed, 3)];
  const s = Math.min(Math.max((none - since) / (none - full), 0), 1);
  return s * s * (3 - 2 * s);
}
const baseOf = ({ speed, heavy, off, push }) => {
  const it = hit({ speed, off, heavy });
  return { speed, heavy, sound: Math.max(push, STEEL), normal: it.normal, ea: it.ea, eb: it.eb, touch: it.touch, out: it.v, old: newton(speed, it.normal, heavy) };
};
/**
 * When the picture ends, whoever looks: some time after the middles are off, and not before every part of both balls has done what it does. How late an event is after the turn of the other ball goes as e^φ and e^−φ of the frame's
 * rapidity, so in no frame on the way from the table's to the first ball's is it later than in both of these.
 */
export function ending(base) {
  const done = [0, 1].map((share) => {
    const { touch } = seen(base, share, 0);
    return Math.max(...pressed(base, share, touch).flatMap((ball) => [...ball.rim, ...ball.rows.flat()].map((part) => { const [stop, leave] = ball.events(part); return leave.t === Infinity ? stop.t : leave.t; })));
  });
  return Math.max(seen(base, 0, 0).span[1] + 5, ...done.map((t) => t + 2));
}

class Table {
  t = 0;
  constructor(params) { this.set(params); }
  set(params) {
    const share = this.base ? this.t / this.end : 0; // of the picture that there was
    this.params = params;
    this.base = baseOf(params);
    this.end = ending(this.base);
    this.t = share * this.end;
    return true;
  }
  /** Seven seconds for all of it, and about five for the hit alone where that is slowed down. */
  get pace() {
    const { speed, hit: look } = this.params;
    if (look !== "close") return this.end / 7;
    const it = this.frame();
    return mix(this.end / 7, (it.span[1] - it.span[0] + 0.5 / speed + Math.min(0.5 / speed, 1.2)) / 5, nearness(it, speed, this.t));
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const { t, base, params } = this;
    const now = seen(base, shareOf(params), t);
    const { times: { first, last }, turn, most, flat } = course(base, shareOf(params), this.end); // for all parts of both, and not only their middles
    return { t, end: this.end, base, first, turn, last, most, flat, ...now, energy: now.energy[0], after: now.energy[1] };
  }
}
const place = ({ w, h, room, params, frame, over: to = shareOf(params) }) => {
  const small = w < 560;
  const x0 = w * (0.42 + 0.16 * to); // more room on the side that they go to
  const bottom = h - room - 50; // the time has the rest
  const cut = shareOf({ ...params, frame: "centre" });
  const even = to <= cut ? to / cut : (1 - to) / (1 - cut); // 1 where the momenta cancel. There they don't get as far, and go up as much as down
  const far = Math.min(w / 9.6, bottom / 7.2) * (1 + 0.07 * even);
  const middleOf = bottom / 2 - 3;
  const lift = far * R * even; // for each of `off`
  const near = params.hit === "close" ? nearness(frame, params.speed, frame.t) : 0;
  const scale = far * (globalThis.matchMedia && calm() ? 1 : 1 + near); // closer round the touch, which stays where it is, but not for somebody who wants less motion
  const [cx, cy] = [x0 + (far - scale) * frame.touch.X[0], middleOf + lift * params.off - (far - scale) * frame.touch.X[1]];
  return { small, scale, near, rail: { x0: 22, x1: w - 22, y: h - room - 26 }, at: ([x, y]) => [cx + scale * x, cy - scale * y], off: (y) => (middleOf - (far - scale) * frame.touch.X[1] - y) / (scale * 2 * R - lift) };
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
    frame: choice("The picture is for", [["table", "The table"], ["centre", "The centre of momentum"], ["first", "The first ball, as it comes"]], "centre"),
    push: range("Speed of sound in the balls", [0, 1, 0.01], 1, { text: (v) => (v < 0.005 ? "5.9 km/s, as in steel" : v > 0.995 ? "$c$, the most there can be" : `$${v.toFixed(2)}\\,c$`) }),
    hit: choice("At the hit", [["plain", "As fast as the rest"], ["close", "Slowly and close up"]], "plain"),
    ticks: choice("Time marks", [["few", "Few"], ["some", "Some"], ["many", "Many"]], "some", { look: true }),
    old: choice("Newtonian paths", [["yes", "Shown"], ["no", "Hidden"]], "yes", { look: true }),
  },
  presets: {
    "At $0.8\\,c$": { speed: 0.8, off: 0.6, heavy: 1 },
    "At a tenth of $c$": { speed: 0.1, off: 0.6, heavy: 1 },
    "At $0.98\\,c$": { speed: 0.98, off: 0.75, heavy: 1 },
    "In steel": { speed: 0.8, off: 0.6, heavy: 1, push: 0 },
    "On the table": { speed: 0.8, off: 0.6, heavy: 1, frame: "table" },
  },
  units: SECONDS,
  clock: { unit: "s", pace: (p, run) => run.pace, rest: 1.5, step: 0.25 },
  scrub: { label: "Time", step: 0.01, text: (t, p, say) => say(t, "time", `${t.toFixed(2)} s`) },
  still: (p) => ending(baseOf(p)) - 1.9,
  simulate: (p) => new Table(p),
  readings: ({ t, angle, speeds, crushed, energy, after }) => ({ t, angle: angle === null ? null : angle / DEGREE, first: crushed ? null : speeds[0], other: crushed ? null : speeds[1], energy, after: crushed ? null : after }), // a hit without a bounce has no afterwards here

  pictures: { stage: over(canvas(draw, {
    hint: null,
    label: "Two balls seen from above, in the frame in which their momenta cancel. They come at each other, meet off the middle and part back to back. The same hit can be seen from the table, where one of them is at rest at first and they part at less than a right angle, or by the first ball. Ticks on their ways and on the time below are equal times apart. Dashed lines show where Newton's rules would send them. The first ball can be dragged up or down, and a handle below goes through the time.",
    cursor: "default",
    hand: {
      over(p, state) {
        const near = nearest(p, state);
        if (near === (state.keep.near ?? null)) return false;
        state.keep.near = near;
      },
      leave(p, state) { state.keep.near = null; },
      down(p, state, view) {
        const held = nearest(p, state);
        if (!held) return false;
        state.keep.held = held;
        if (held === "time") { view.hold(true); view.seek(timeAt(p, state)); }
      },
      move(p, state, view) {
        if (state.keep.held === "time") view.seek(timeAt(p, state));
        else view.set({ off: Math.min(Math.max(place(state).off(p.y), -0.95), 0.95) });
      },
      up(p, state, view) { letGo(state, view); },
      cancel(p, state, view) { letGo(state, view); },
    },
  }), shareOf) },
  sound: {
    says: "A knock when the balls meet.",
    hear: ({ frame, t }, was) => {
      const at = frame?.touch.t;
      return frame && at > was.t && at <= t ? [{ body: "tone", pitch: 520, seconds: 0.12, loud: 0.35, t: at }] : [];
    },
  },
  words: [
    STORY,
    "Newton's right angle is Pythagoras: with equal masses the squares of the speeds add up, and so do the arrows. At high speed energy goes as $\\sqrt{1 + p^2}$, not as $p^2$, and the triangle closes to less than a right angle.",
    "Particle physicists saw this in cloud chambers in 1932, with fast electrons that hit electrons at rest. It was one of the first direct looks at how energy and momentum really go together.",
  ],
  tell: ({ t, base, first, turn, last, most, flat, angle, speeds, crushed, needs, energy, came }, { speed, heavy, off, frame, push }, say) => {
    const deg = angle === null ? null : angle / DEGREE;
    const met = t >= first;
    const parted = !crushed && t >= last; // the last part of both has left
    const through = push < 0.005 ? "5.9 km/s" : push > 0.995 ? "the speed of light" : fast(say, push);
    const before = !met;
    const table = crushed ? null : seen(base, 0, 0).angle;
    const onTable = table === null ? null : table / DEGREE;
    return {
      story: met && crushed
        ? flat[0] !== flat[1]
          ? `They don't bounce. The push goes through each ball at ${through}. ${flat[0] ? "The first ball" : "The other ball"} runs into its partner faster than that, so its far side gets to the front first and it is pressed flat. In the heavier one the push gets through, so that is only squeezed. But with nothing springy in front of it, it isn't thrown back here. For both to bounce they need a sound above ${fast(say, needs)}.`
          : `They don't bounce. The push goes through ${push < 0.005 ? "steel" : "them"} at ${through}, and the far side of each ball gets to the front before the push gets to it. So each is pressed flat. To bounce they need a sound above ${fast(say, needs)}. No solid that we know comes near that, and real balls would be a flash of plasma.`
      : met && !parted && t >= turn
        ? "All of each ball has been stopped. Now it goes the other way: one part after another gets going again and leaves, the last to be stopped first, until both are as round as they were."
      : met && !parted
        ? `The push goes through each ball at ${through}. The part that it has got to is stopped by the other ball and pressed together. The rest goes on as if nothing had happened, as no news has got there yet.`
      : frame === "centre"
        ? before
          ? `Here the two momenta cancel. The balls come at each other at ${fast(say, came[0], 3)} and ${fast(say, came[1], 3)}.`
          : `They part back to back, as fast as they came. Newton has that as well. All that is different is how to get back to the table, where ${onTable === null ? "one of them stops" : `they part at ${onTable.toFixed(1)}°`}${heavy === 1 && onTable !== null ? " and not at a right angle" : ""}.`
        : frame === "first"
          ? before
            ? `For the first ball the other one comes, and the table with it, at ${fast(say, came[1])}.`
            : deg === null
              ? "Straight on, with equal masses: the other ball stops, and the first goes off in its place."
              : `They part at ${deg.toFixed(1)}°${heavy === 1 ? ", as for the table. With equal masses nobody can say which of them was hit" : ""}.`
      : before
        ? `A ball comes in at ${fast(say, speed)}. The other is at rest.`
        : deg === null
          ? "Straight on, with equal masses: the first ball stops and the other goes on in its place. That is so at any speed."
          : heavy === 1
            ? `They part at ${deg.toFixed(1)}°. Newton has 90° for two equal balls, however they hit.`
            : `They part at ${deg.toFixed(1)}°, the first at ${fast(say, speeds[0], 3)} and the other at ${fast(say, speeds[1], 3)}.`,
      figure: crushed ? ["no bounce", flat[0] && flat[1] ? "the push is slower than the balls" : "one of them is pressed flat"] : [deg === null ? "one stops" : `${deg.toFixed(1)}°`, deg === null ? "and the other takes over" : frame === "centre" ? `between the two${onTable === null ? "" : `, and ${onTable.toFixed(1)}° for the table`}` : "between the two, once they have parted"],
      rows: [
        ["The first ball, afterwards", crushed ? (flat[0] ? "pressed flat" : "squeezed, no bounce") : fast(say, speeds[0], 3)],
        ["The other, afterwards", crushed ? (flat[1] ? "pressed flat" : "squeezed, no bounce") : fast(say, speeds[1], 3)],
        ["Squeezed at most to", most === null ? "flat" : `${most.toFixed(2)}× as dense${crushed ? ", and one flat" : ""}`],
        ["Hits off the middle by", `${Math.round(Math.abs(off) * 100)}%`],
        ["To bounce they need a sound above", fast(say, needs, 3)],
        [crushed ? "Energy, before" : "Energy, before and after", `$${energy.toFixed(3)}\\,mc^2$`],
      ],
    };
  },
  notes: [
    ["What is computed", "The two are flat, and where their momenta cancel their outlines touch in one point. SRKit turns the momenta there about the line square to both outlines in it. Energy and momentum are the same before and after, to the last digits. Newton's way is for a push along the same line."],
    ["The push in the balls", "Nothing in a ball can know of the hit before news of it gets there, at the speed of sound of its stuff. Each ball runs into the other as into a wall. Point after point of its face gets there and sends the push on, and a part stops when the first of it arrives, for the ball's own clock. The coloured part has stopped and is squeezed. When the push is at the far side, all of it runs backwards, as it must if nothing is lost, and the ball comes off as the one that it was."],
    ["The colours", "They say how dense a part is while it is held, against the ball before the hit: 2× is half the room. It is counted for who is held with that part, so it is the same in every frame, and what is flat because it moves doesn't count. Straight on and with sound at $c$ it is $\\sqrt{(1 + \\beta)/(1 - \\beta)}$ for a face that comes at $\\beta$. Parts off to the side get the push at a slant and are squeezed less."],
    ["How fast is sound?", "In steel 5.9 km/s, in diamond 18 km/s. Balls that come at a good part of $c$ outrun that tens of thousands of times over. The far side is at the front before any push gets to it, so there is no bounce. What bounces here needs the stiffest stuff that relativity allows, with sound at $c$, or close to that. Seen from the ball, the sound has to be faster than the other ball's face comes at it."],
    ["The time and the ticks", "The handle under the picture goes through the time. Its ticks and those on the two ways are at the same times, all equally far apart, and \"Time marks\" sets how many there are. Each line follows the middle of all the parts of a ball, each part counted by its mass at rest. As the parts stop and leave one after another the line turns in a curve, and its ticks draw together where the ball is slowed down. That middle is a way to draw it and not the centre of energy, as the energy of the squeeze isn't worked out."],
    ["What is only drawn", "How the push spreads is worked out from its speed, but not how hard it presses. Nobody has solved here how such stuff would move, and the way out is taken to be the way in, backwards. Between balls of unlike mass the wall wouldn't quite stand still. The ways and the speeds afterwards don't hang on any of this. They follow from energy and momentum."],
    ["Not at one time", "A ball on the move is flat, 0.6 as thick at $0.8\\,c$. In the centre of momentum two equal balls are pressed and let go together. For the table that is not at one time, and the first ball's middle stops and leaves before the other's."],
    ["For whom", "SRKit's boost takes all events of the hit and all velocities over to another frame that goes the first ball's way. What is across the way stays. In the centre of momentum the angle is 180° for Einstein and Newton alike. Going back adds a velocity to both balls, and Newton's sum and Einstein's are not the same. The pictures on the way from one frame to another are real ones, each for somebody who goes at a speed between."],
    ["What is left out", "No ball could take this. Think of electrons or protons: the rule for the angle needs only that nothing is lost to heat or to new particles."],
  ],
});
/** What there is to take hold of at a point: the first ball where it starts, the time below, or null. */
function nearest({ x, y, touch }, state) {
  const { at, rail } = place(state);
  if (Math.abs(y - rail.y) < (touch ? 24 : 16)) return "time";
  const [sx, sy] = at(state.frame.start);
  return Math.hypot(x - sx, y - sy) < (touch ? 34 : 22) ? "ball" : null;
}
function timeAt({ x }, state) {
  const { x0, x1 } = place(state).rail;
  return (state.frame.end * (x - x0)) / (x1 - x0); // which seek() keeps between the ends
}
function letGo(state, view) {
  if (state.keep.held === "time") view.hold(false);
  state.keep.held = null;
}

function draw(c, state) {
  const { params, theme, w, h, hands, keep, over: to } = state;
  const frame = to === shareOf(params) ? state.frame : { ...state.frame, ...seen(state.frame.base, to, state.frame.t) };
  const { small, scale, at, rail } = place({ ...state, frame });
  const { balls, ways, times, flat, most, lines, marks } = course(frame.base, to, frame.end, params.ticks);
  const { touch, crushed, middles, start, out, old, angle, t } = frame;
  const text = small ? 11 : 12;
  c.font = `${text}px ${SANS}`;
  const on = (from, v, long) => {
    const s = size(v);
    return s < 1e-9 ? from : from.map((x, i) => x + (v[i] / s) * long);
  };
  const ends = middles.map(({ stop, leave }) => (crushed ? stop : leave).X); // from where they go off
  c.save();
  c.beginPath();
  c.rect(0, 0, w, rail.y - 30); // what is below is for the time
  c.clip();
  // The ways: gone in full, to come in dots, and Newton's dashed.
  if (params.old === "yes") ends.forEach((from, i) => { if (size(old[i]) > 1e-6) polyline(c, [at(from), at(on(from, old[i], 9))], theme.rule, 1.4, [7, 6]); });
  const now = ways.map((way) => way.at(t));
  lines.forEach((line, i) => {
    polyline(c, [now[i], ...line.filter((it) => it.t > t).map(({ X }) => X)].reverse().map(at), theme.line, 1.4, [2, 5]); // from its far end, which stays, or its dots would run along with the ball
    polyline(c, [...line.filter((it) => it.t <= t).map(({ X }) => X), now[i]].map(at), theme.soft, 2);
    const moved = (X) => Math.hypot(X[0] - line[0].X[0], X[1] - line[0].X[1]) > 1e-9;
    for (const { t: when, main, X, v } of marks[i]) if (when <= t && moved(X)) { // across the way, like those on the time below
      const [x, y] = at(X);
      const s = Math.hypot(...v);
      const [p, q] = s > 1e-3 ? [v[1] / s, v[0] / s] : [0, 1]; // one that stands still for a moment came straight on
      const long = main ? 6 : 3.5;
      polyline(c, [[x - long * p, y - long * q], [x + long * p, y + long * q]], main ? theme.ink : theme.soft, main ? 1.6 : 1.1);
    }
  });

  if (t >= times.last && angle !== null) {
    const [p, far] = out.map((v) => Math.atan2(v[1], v[0]));
    const turn = Math.atan2(Math.sin(far - p), Math.cos(far - p)); // the short way round
    const q = p + (Math.PI - Math.abs(turn) < 1e-6 ? -Math.sign(Math.sin(p) || 1) * Math.PI : turn); // and where both are as long, the one ahead
    const mid = [(ends[0][0] + ends[1][0]) / 2, (ends[0][1] + ends[1][1]) / 2];
    const n = 24;
    polyline(c, Array.from({ length: n + 1 }, (_, i) => at([mid[0] + 1.25 * Math.cos(p + ((q - p) * i) / n), mid[1] + 1.25 * Math.sin(p + ((q - p) * i) / n)])), theme.strong, 1.6);
    const m = at([mid[0] + 1.75 * Math.cos((p + q) / 2), mid[1] + 1.75 * Math.sin((p + q) / 2)]);
    inside(c, theme, `${(angle / DEGREE).toFixed(1)}°`, m[0], m[1] + 5, w, { align: "center", size: small ? 14 : 17, colour: theme.strong });
  }
  if (hands) {
    const [x, y] = at(start);
    const ballOn = (keep.held ?? keep.near) === "ball";
    disc(c, x, y, ballOn ? R * scale + 6 : R * scale + 2, null, ballOn ? theme.strong : theme.rule, 1.4);
    if (t > 0.15 * frame.touch.t) inside(c, theme, "drag me", x, y + R * scale + 18, w, { align: "center", size: text, colour: theme.soft });
  }
  // The light of the touch, which goes out from it at c for everybody.
  const since = t - touch.t;
  const lit = since < 0 ? 0 : Math.max(0, 1 - since / 1.6);
  if (lit > 0) {
    const [x, y] = at(touch.X);
    disc(c, x, y, since * scale, null, theme.veil(0.7 * lit), 1.5);
  }
  const FLAT = theme.apart[0]; // not one of the colours that stand for a number
  const around = (points) => {
    c.beginPath();
    points.forEach((p, k) => c[k ? "lineTo" : "moveTo"](...at(p)));
    c.closePath();
  };
  for (const [i, fill] of [[1, theme.soft], [0, theme.strong]]) {
    const [X, v] = [now[i], ways[i].way(t)];
    const { rim, held } = outline(balls[i], t);
    around(rim);
    c.fillStyle = fill;
    c.fill();
    if (held) {
      c.save();
      around(held);
      c.strokeStyle = c.fillStyle = flat[i] ? FLAT : heat(theme, 1);
      c.lineWidth = 1.5;
      c.stroke(); // which can be seen when it is pressed flat as well
      c.fill();
      c.clip();
      if (!flat[i]) for (const { points, dense } of tiles(balls[i], t)) {
        around(points);
        c.strokeStyle = c.fillStyle = heat(theme, Math.log(dense) / Math.log(most));
        c.lineWidth = 0.8; // over the seams
        c.stroke();
        c.fill();
      }
      c.restore();
    }
    const s = size(v);
    if (s > 1e-6) arrow(c, at(on(X, v, R * 1.15)), at(on(X, v, R * 1.15 + 0.9 * s)), theme.ink, 2, 9);
  }
  c.restore();
  const every = (v) => `${Number(v.toPrecision(3))} s`;
  label(c, theme, `ticks: every ${every(times.step)}`, 12, 20, { size: text, colour: theme.soft });
  if (params.old === "yes") label(c, theme, `dashed: Newtonian${to === shareOf({ ...params, frame: "centre" }) ? ", the same way here" : ""}`, 12, 38, { size: text, colour: theme.soft });
  heatKey(c, theme, 12, params.old === "yes" ? 56 : 38, { says: "squeezed:", scale: most === null ? null : ["1×", `${most.toFixed(most < 1.1 ? 3 : 2)}× as dense`], also: flat.includes(true) ? [FLAT, "flat"] : null, size: text, long: small ? 48 : 72 });
  timeline(c, state, rail, times, t, { hot: most === null ? FLAT : heat(theme, 0.66), on: (keep.held ?? keep.near) === "time", names: small ? ["touch", crushed ? "stopped" : "apart"] : ["they touch", crushed ? "all stopped" : "they let go"] });
}
