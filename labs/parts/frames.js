// What somebody who does not keep to one velocity can mean by "my frame", and the way from a spacetime diagram in one frame to the same diagram in
// another. docs/labs.md derives the maps, under "From frame to frame". Everything is along one line, x, with c = 1, and an event is `[time, place]`.
//
// A lab takes `pieces(segments)` of the one who travels, puts that in its frame as plain data, and draws every event where `screens(…)` puts it:
//
//     const at = screens({ pieces, now, chart: "radar", ride: 0.4, outline, area });
//     polyline(c, along([0, 0], [10, 0], at).map(at), theme.ink);
//
// The reader picks one of the two frames by the setting `frame`, as `FRAME` has it, and `ride` is how far the diagram has gone over. `gliding(picture)` takes it there when either
// `frame` or `chart` changes, `selector(c, …)` draws the two names to pick from and `selecting(…)` is the hand for them. The twins lab uses all of it.

import { choice } from "../kit/define.js";
import { SANS, polyline } from "../kit/draw.js";
import { calm } from "../kit/style.js";
import { scaled, seeds } from "./scales.js";
import SR from "../srkit.js";

/** The frames that a traveller can be given, as options for a setting called `chart`. */
export const CHARTS = [["radar", "Its radar"], ["nows", "Its nows, one on another"], ["rest", "Its rest frame now"], ["seen", "What it sees"]];

const EVER = 1e12; // for the time before the first segment and after the last: a frame has to be plain numbers, so it is not without end
const FINE = 0.15; // the most that the rapidity changes from one of the `states` to the next
const OFF = 0.1; // how far, in points of the picture, the middle of a straight piece may be from the true curve. The rest of it then stays within about twice that, which the tests look at, and within four times that where it is enlarged the most on a log scale
const BEND = 0.03; // and how much a drawn curve may turn from one piece to the next, in radians: an eye sees a corner of a few degrees where it sees no tenth of a point
const { cosh, sinh, tanh, atanh, log1p, hypot, sqrt, sign, abs, min, max } = Math;

// --- the one who travels ---------------------------------------------------------------------------------------------------------

/**
 * A worldline along x as plain data, from SRKit's segments (at rest, at one velocity, or pulled evenly). Each piece starts at the proper time `tau` and the
 * event `t`, `x` with the rapidity `phi`, and is pulled by `g` while its own clock goes from `tau + lo` to `tau + hi`. Where the velocity leaps there is a piece
 * that takes no time and goes `to` another rapidity: it is what a harder and harder pull comes to. `before` and `after` are the rapidities ahead of the first segment and
 * behind the last, for ever. Left out, the velocity stays what it is there. With `ever` the last segment itself goes on for good, as far as it is given: light that has not met it by
 * its end never does, and has no echo.
 */
export function pieces(segments, { tau = 0, before = null, after = null, ever = false } = {}) {
  const out = [];
  let phi = before;
  for (const s of segments) {
    const [x] = s.P ?? s.P0;
    const way = s.kind === "hyp" ? s.n[0] : 1;
    const one = { tau, t: s.t0, x, phi: s.kind === "hyp" ? s.ph0 * way : s.kind === "lin" ? atanh(s.V[0]) : 0, g: s.kind === "hyp" ? s.al * way : 0, lo: 0, hi: SR.seg.properDuration(s) };
    if (!["rest", "lin", "hyp"].includes(s.kind)) throw new TypeError(`no frame for a segment of the kind ${s.kind}`);
    if (!out.length) out.push({ ...one, phi: phi ?? one.phi, g: 0, lo: -EVER, hi: 0 });
    if (phi !== null && abs(one.phi - phi) > 1e-9) out.push({ ...one, phi, to: one.phi, g: 0, hi: 0 });
    out.push(one);
    phi = one.phi + one.g * one.hi;
    tau += one.hi;
  }
  if (ever) return out;
  const end = state(out, tau);
  if (after !== null && abs(after - phi) > 1e-9) out.push({ ...end, phi, to: after, g: 0, lo: 0, hi: 0 });
  out.push({ ...end, phi: after ?? phi, g: 0, lo: 0, hi: EVER });
  return out;
}
function within({ tau, t, x, phi, g }, by) {
  if (!g) return { tau: tau + by, t: t + by * cosh(phi), x: x + by * sinh(phi), phi };
  const [half, mean] = [(g * by) / 2, phi + (g * by) / 2];
  return { tau: tau + by, t: t + (2 * sinh(half) * cosh(mean)) / g, x: x + (2 * sinh(half) * sinh(mean)) / g, phi: phi + g * by };
}
/** Where the traveller is at a time of their own, `{ tau, t, x, phi }`. At a leap it is as they are after it. */
export function state(list, tau) {
  const p = list.findLast((one) => one.to === undefined && tau >= one.tau + one.lo) ?? list[0];
  return within(p, min(tau - p.tau, p.hi));
}
/** The traveller's time when `t − x` (`way` = 1, light that goes right) or `t + x` (`way` = −1) is `value` where they are. Both only grow along a worldline. */
function when(list, way, value) {
  for (const p of list) {
    if (p.to !== undefined) continue;
    const far = (value - (p.t - way * p.x)) * Math.exp(way * p.phi); // the clock's own time, if the velocity stayed
    const pull = -way * p.g;
    const by = !p.g ? far : 1 + pull * far > 0 ? log1p(pull * far) / pull : Infinity;
    if (by <= p.hi) return p.tau + by;
  }
  return Infinity;
}
/** When the traveller would have to send a ping for it to be at the event, and when its echo is back, by their own clock. */
export function pings(list, [t, x]) {
  const [a, b] = [when(list, 1, t - x), when(list, -1, t + x)];
  return { sent: min(a, b), back: max(a, b), side: b < a ? -1 : 1 }; // side: the echo comes from the left or from the right
}
/**
 * Every now of the traveller's that an event is on, as `{ tau, x, back }`: their time, how far away the event is by that now, and whether later nows come to it from its later side, so that time there
 * runs backwards by them. An event can be on none, one or several. In a leap `tau` stays, and only the slope changes.
 */
export function nows(list, [t, x]) {
  const out = [];
  for (const p of list) {
    const [dt, dx] = [t - p.t, x - p.x];
    const turns = p.to !== undefined;
    const slack = 1e-9 + 4e-16 * (abs(p.t) + abs(p.x)) * cosh(p.phi); // what rounding can make of `by` where one piece goes over into the next
    if (!p.g && !turns) {
      const by = dt * cosh(p.phi) - dx * sinh(p.phi);
      if (by >= p.lo - slack && by <= p.hi + slack) out.push({ tau: p.tau + by, x: dx * cosh(p.phi) - dt * sinh(p.phi), back: false });
      continue;
    }
    // All the nows of an even pull go through one event, 1/g behind the traveller, and turn about it. In a leap that event is the traveller's own place.
    const r = turns ? 0 : 1 / p.g;
    const [T, X] = [dt + r * sinh(p.phi), dx + r * cosh(p.phi)];
    if (abs(T) >= abs(X)) continue;
    const phi = Math.log((X + T) / (X - T)) / 2; // artanh(T/X), with its digits kept where T/X is close to 1, as at the end of a long pull
    const by = turns ? (phi - p.phi) / (p.to - p.phi) : (phi - p.phi) / p.g;
    if (by < -slack || by > (turns ? 1 : p.hi) + slack) continue;
    const far = sign(X) * sqrt((X - T) * (X + T));
    out.push({ tau: p.tau + (turns ? 0 : by), x: far - r, back: far * (turns ? p.to - p.phi : p.g) < 0 });
  }
  return out;
}
/**
 * Where the traveller's nows run backwards, a stretch of their time for each pull and each leap: `{ side, cross, states }`. During these `states` an event does, if it is more than `cross` away by the
 * now on the `side` that the pull comes from, 1 for the right and −1 for the left. Nothing ends these parts of a now further out. An even pull `g` has 1/|g| for `cross`, and a leap has 0.
 */
export function folds(list) {
  const out = [];
  let was = 0;
  for (const p of list) {
    const pull = p.to === undefined ? p.g : (p.to - p.phi) * Infinity;
    const all = states([p]);
    if (pull && (pull === was || abs(pull - was) < 1e-9)) out.at(-1).states.push(...all.slice(1));
    else if (pull) out.push({ side: -sign(pull), cross: 1 / abs(pull), states: all });
    was = pull;
  }
  return out;
}

// --- the frames ------------------------------------------------------------------------------------------------------------------

/**
 * Where the traveller's frame puts an event, as `[time, place]` with the traveller at place 0. `now` is the traveller's state at the moment of the picture.
 *   nows    the time of the now that the event is on, and its distance along it. Of several nows it takes the one by which the event is nearest
 *   rest    the frame of one velocity that the traveller is at rest in now. With a `share` below 1 it is that of a part of the rapidity, all of them frames that somebody has
 *   radar   half way between the ping and the echo, and half the time between them
 *   seen    for what the traveller has seen by now, how long its light took in their rest frame when it came in. For the rest of spacetime, `rest`
 */
export function place(chart, list, now, event, share = 1) {
  if (chart === "nows") {
    const all = nows(list, event);
    if (!all.length) return [NaN, NaN];
    const one = all.reduce((a, b) => (abs(b.x) < abs(a.x) - 1e-9 ? b : a));
    return [one.tau, one.x];
  }
  if (chart === "radar") {
    const { sent, back, side } = pings(list, event);
    return [(sent + back) / 2, (side * (back - sent)) / 2];
  }
  const [dt, dx] = [event[0] - now.t, event[1] - now.x];
  if (chart === "seen" && abs(dx) <= -dt + 1e-9) {
    const { back, side } = pings(list, event);
    const it = state(list, back);
    const far = abs(event[1] - it.x) * Math.exp(side * it.phi);
    return [back - far, side * far];
  }
  const phi = share * now.phi;
  return [share * now.tau + (1 - share) * now.t + dt * cosh(phi) - dx * sinh(phi), (1 - share) * now.x + dx * cosh(phi) - dt * sinh(phi)];
}
/** The event at radar time `time` and radar distance `x`, below 0 on the left. */
export function byRadar(list, time, x) {
  const [a, b] = [state(list, time - x), state(list, time + x)]; // light goes right from the one and left from the other
  const [u, v] = [a.t - a.x, b.t + b.x];
  return [(u + v) / 2, (v - u) / 2];
}
/** The traveller's states all along the way, with every start and end of a pull, and each leap in steps too. */
export const states = (list) => list.flatMap((p) => {
  const n = Math.max(1, Math.ceil(abs(p.to === undefined ? (p.g ? p.g * p.hi : 0) : p.to - p.phi) / FINE));
  if (p.to !== undefined) return Array.from({ length: n + 1 }, (_, i) => ({ tau: p.tau, t: p.t, x: p.x, phi: p.phi + ((p.to - p.phi) * i) / n }));
  return Array.from({ length: n + 1 }, (_, i) => (p.hi - p.lo >= EVER ? 0 : (p.hi * i) / n)).map((by) => within(p, by));
});

// --- the picture -----------------------------------------------------------------------------------------------------------------

/**
 * Events along a curve, close enough together that the straight lines between their places in the picture pass for the curve: the middle of each is within `OFF` of it, and they turn by no more than about `BEND` from one to the next. `event(s)` gives the curve,
 * and `cuts` are the values of `s`, in order and with both ends, at which it may have a corner.
 */
export function curve(event, cuts, at) {
  const out = [event(cuts[0])];
  const go = (s, p, q, r, left) => { // from s[0] to s[1], whose places are p and q, with r the event at s[1]
    const mid = (s[0] + s[1]) / 2;
    const e = event(mid);
    const m = at(e);
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const off = abs(dx * (m[1] - p[1]) - dy * (m[0] - p[0])) / max(hypot(dx, dy), 1e-9);
    const [ax, ay, bx, by] = [m[0] - p[0], m[1] - p[1], q[0] - m[0], q[1] - m[1]];
    const bend = hypot(ax, ay) > 0.2 && hypot(bx, by) > 0.2 ? abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) : 0;
    if (left && (off > OFF || bend > BEND)) {
      go([s[0], mid], p, m, e, left - 1);
      go([mid, s[1]], m, q, r, left - 1);
    } else out.push(r);
  };
  let p = at(out[0]);
  for (let i = 1; i < cuts.length; i++) {
    const r = event(cuts[i]);
    const q = at(r);
    go([cuts[i - 1], cuts[i]], p, q, r, abs(cuts[i] - cuts[i - 1]) < 1e-6 ? 0 : 8); // not across a leap
    p = q;
  }
  return out;
}
/** Events on the straight way from `a` to `b`, with both ends: where one of the frames of `at` may bend it, and as many between as its curve needs. */
export function along(a, b, at) {
  const { charts, steps, list, warps = [], middles = [] } = at.bends;
  if (list && warps.every((w) => w.light) && !charts.includes("nows") && abs(abs(b[0] - a[0]) - abs(b[1] - a[1])) < 1e-9) { // light is straight by radar, and in what is seen if it comes to the traveller
    const [p, q] = [a, b].map((e) => pings(list, e));
    if (!charts.includes("seen") || abs(p.back - q.back) < 1e-9) return [a, b];
  }
  const out = [0, 1];
  const mid = (s) => [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])];
  const cut = (f) => {
    const [p, q] = [f(a), f(b)];
    const s = p / (p - q);
    if (s > 1e-6 && s < 1 - 1e-6) out.push(s);
  };
  for (const it of steps) {
    if (charts.includes("nows")) cut(([t, x]) => (t - it.t) * cosh(it.phi) - (x - it.x) * sinh(it.phi));
    if (charts.includes("radar") || charts.includes("seen")) for (const way of [1, -1]) cut(([t, x]) => t - way * x - (it.t - way * it.x));
  }
  for (const warp of warps) for (const middle of middles) out.push(...seeds(warp, a, b, middle));
  // What is seen leaps where the traveller's velocity does, so there it takes a place on either side.
  const all = charts.includes("seen") ? out.flatMap((s) => (s > 0 && s < 1 ? [s - 1e-7, s + 1e-7] : [s])) : out;
  const cuts = [...new Set(all)].sort((p, q) => p - q);
  return typeof at === "function" ? curve(mid, cuts, at) : cuts.map(mid);
}

const box = (points) => {
  const fine = points.filter(([t]) => Number.isFinite(t));
  return [0, 1].map((i) => [min(...fine.map((p) => p[i])), max(...fine.map((p) => p[i]))]);
};
/**
 * The way from events to points of the picture, `at(event)`, for a diagram on its way from home's frame, `ride` = 0, to the traveller's, `ride` = 1. Time and distance
 * have one scale, so in every frame where light keeps its speed it goes at 45 degrees.
 *   pieces, now   the traveller, and their state at this moment
 *   chart         which of their frames
 *   was           { chart, share } while it changes from one frame to another, with how much of the change is done
 *   outline       ways between two events that are to stay in the picture, `[[a, b], …]`
 *   shows         what is to be seen of the traveller's frame, where that is not the whole outline: `shows(chart, [time, place])`, with the traveller's own place in it, gives
 *                 `[[from, to], [from, to]]` in its times and its places
 *   area          { top, bottom, wide, start, least }: the room in points. `start(width, ride)` is where a diagram of that width begins, and `least` is the least that it shows across
 *   warp          the scale, as `scaled` in scales.js gives it, or null. It is about place 0 of the frame, home or the traveller, at the traveller's time. What is bounded fills the picture with its bounds
 *   zoom          { by, to, pan }: how many times as large it is drawn. The ship goes from its own place to `to` with it, and `pan` is how far somebody has moved it from there
 * In the rest frame each picture on the way is a frame too, that of somebody at a part of the rapidity. In the others the points go straight from the one place to the other, and that is only a drawing.
 */
export function screens({ pieces: list, now, chart, was = null, ride, outline, shows = null, area, warp = null, zoom = null }) {
  const steps = states(list);
  const charts = ride > 0 ? [...new Set([chart, ...(was ? [was.chart] : [])])] : [];
  const old = was && (was.warp?.id === warp?.id ? warp : was.warp ?? null);
  const warps = [...new Set([warp, old].filter(Boolean))];
  const turn = ride * now.phi;
  const middles = !warps.length ? [] : [ // what the scales are about, as events with a rapidity: home, the traveller, and who is at place 0 of a frame between the two
    ...(ride < 1 ? [{ t: now.t, x: 0, phi: 0 }] : []),
    ...(ride > 0 ? [now] : []),
    ...(ride > 0 && ride < 1 && charts.includes("rest") ? [{ t: now.t - (1 - ride) * now.x * sinh(turn), x: now.x - (1 - ride) * now.x * cosh(turn), phi: turn }] : []),
  ];
  const ends = { bends: { charts, steps, list, warps, middles } };
  const shown = outline.flatMap(([a, b]) => along(a, b, { bends: { ...ends.bends, warps: [] } }));
  const closer = shown.flatMap((e, i) => (i ? [[(e[0] + shown[i - 1][0]) / 2, (e[1] + shown[i - 1][1]) / 2], e] : [e])); // a tip lies between two of them
  const inside = steps.filter(({ tau }, i) => i > 0 && i < steps.length - 1 && Number.isFinite(tau));

  /** One frame by itself: where it puts an event, scaled so that the outline stays in the picture at every moment of the trip. */
  const some = inside.filter((_, i) => i % Math.ceil(inside.length / 14) === 0); // on a scale of its own the picture goes with the ship, and as few moments as these will do for its size
  const view = (place, moving, on, kind = null) => {
    const centre = (it) => [place([it.t, it.x], it)[0], 0]; // whoever's frame it is has place 0, and so keeps a straight line on every scale
    const where = on ? (e, it) => on.put(place(e, it), centre(it)) : place;
    const part = kind && shows && !on ? shows(kind, place([now.t, now.x], now)) : null;
    const share = kind === "rest" ? ride : kind ? 1 : 0;
    // In the rest frame the picture is somebody's all the way, and goes over from what there is to see at home.
    const mine = part ? part.map((to, i) => to.map((v, k) => home.mine[i][k] + share * (v - home.mine[i][k]))) : box((moving && !on ? shown : closer).map((e) => where(e, now)));
    const all = part ? [mine] : on ? [mine, ...some.map((it) => box(closer.map((e) => where(e, it))))] : moving ? [mine, ...inside.map((it) => box(shown.map((e) => where(e, it))))] : [mine];
    on?.ends.forEach((end, i) => {
      if (!Number.isFinite(end)) return;
      mine[i] = [centre(now)[i] - end, centre(now)[i] + end];
      for (const b of all) b[i] = mine[i];
    });
    const [high, across] = [0, 1].map((i) => max(...all.map((b) => b[i][1] - b[i][0])));
    const most = max(across, area.least ?? 0);
    const scale = min((area.bottom - area.top) / (high * 1.02), area.wide / most);
    const x0 = area.start(scale * most, share) + (scale * ((moving && !part) || on ? across - (mine[1][1] - mine[1][0]) : 0)) / 2;
    const y0 = area.bottom - (scale * (high - (mine[0][1] - mine[0][0]))) / 2;
    const put = ([t, x]) => [x0 + scale * (x - mine[1][0]), y0 - scale * (t - mine[0][0])];
    const back = (p) => (on ? on.back(p, centre(now)) : p);
    return { mine, scale, width: scale * across, middle: put(centre(now)), put: on ? (p) => put(on.put(p, centre(now))) : put, to: (e) => put(where(e, now)), from: (px, py) => back([(y0 - py) / scale + mine[0][0], (px - x0) / scale + mine[1][0]]) };
  };
  const home = view((e) => e, false, warp);
  const mix = (a, b, s) => (s <= 0 ? a : s >= 1 ? b : (e) => { const [p, q] = [a(e), b(e)]; return [p[0] + s * (q[0] - p[0]), p[1] + s * (q[1] - p[1])]; });
  let own = home;
  const one = (kind, on) => {
    const from = on === warp ? home : view((e) => e, false, on);
    if (ride <= 0) return from.to;
    if (kind === "rest") return (own = view((e, it) => place("rest", list, it, e, ride), true, on, kind)).to;
    return mix(from.to, (own = view((e, it) => place(kind, list, it, e), kind === "seen", on, kind)).to, ride);
  };
  const flat = was && (ride > 0 || old !== warp) ? mix(one(was.chart, old), one(chart, warp), was.share) : one(chart, warp);
  // `spot` is for an event that a frame has in several places: it takes the one of them that is meant, `[time, place]`. `home` is where home's frame has an event, whatever is drawn.
  const spot = (e, where) => mix(home.to, () => own.put(where), ride)(e);
  const by = zoom?.by ?? 1;
  const ship = flat([now.t, now.x]);
  const to = by > 1 ? [0, 1].map((i) => ship[i] + (zoom.to[i] - ship[i]) * (1 - 1 / by) + (zoom.pan?.[i] ?? 0)) : ship;
  const near = by > 1 ? ([x, y]) => [to[0] + by * (x - ship[0]), to[1] + by * (y - ship[1])] : (p) => p;
  const far = ([x, y]) => [ship[0] + (x - to[0]) / by, ship[1] + (y - to[1]) / by]; // and back to where it would be without the zoom
  return Object.assign((e) => near(flat(e)), {
    ...ends, middle: near(chart === "rest" && ride > 0 ? own.middle : mix(() => home.middle, () => own.middle, ride)()), scale: home.scale * by, width: home.width, unit: (ride >= 1 ? own : home).scale * by, spot: (e, where) => near(spot(e, where)), from: (x, y) => home.from(...far([x, y])), near, far, home: (e) => near(home.to(e)),
  });
}

/** The part of a drawn curve that lies at or below `y`, up to where it first goes above: what has happened by the now of a diagram that has that now at `y`. */
export function until(points, y) {
  const i = points.findIndex((p) => !(p[1] >= y - 1e-6));
  if (i < 0) return points;
  if (i === 0) return [];
  const [p, q] = [points[i - 1], points[i]];
  const s = (p[1] - y) / (p[1] - q[1]);
  return Number.isFinite(s) ? [...points.slice(0, i), [p[0] + s * (q[0] - p[0]), y]] : points.slice(0, i);
}

/**
 * A drawn curve in the parts that hang together, `{ points, gap }`. Where what the traveller sees leaps, two events next to each other are far apart in the picture, and the way between
 * them, a `gap`, is nobody's: no event is on it.
 */
export function parts(events, points) {
  const out = [];
  let run = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const torn = events[i] && hypot(events[i][0] - events[i - 1][0], events[i][1] - events[i - 1][1]) < 1e-4 && hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) > 3;
    if (torn) {
      out.push({ points: run }, { points: [points[i - 1], points[i]], gap: true });
      run = [];
    }
    run.push(points[i]);
  }
  return [...out, { points: run }].filter((it) => it.points.length > 1);
}

// --- changing the frame ----------------------------------------------------------------------------------------------------------

/** The setting for which frame the diagram is in: the traveller's goes by the name "ship". */
export const FRAME = (names) => choice("The diagram is in", [["home", names[0]], ["ship", names[1]]], "home", { look: true });
/** How far the diagram has gone from home's frame, 0, to the traveller's, 1: all the way to the one that is picked, unless a picture is on its way. */
export const rideOf = ({ ride, frame }) => ride ?? (frame === "ship" ? 1 : 0);
const ease = (s) => s * s * (3 - 2 * s);
/**
 * A picture that glides to the frame that its settings `frame` and `chart` pick, in `seconds`, whoever set them. Its `draw` finds in `params.ride` how far it has come, and in `was` the
 * frame that it comes from. For somebody who wants less motion it is there at once. `where(params)` is how far it is to go.
 */
export const gliding = (picture, seconds = 0.9, where = rideOf) => ({
  ...picture,
  live(element, redraw) {
    const it = picture.live(element, redraw);
    let at = null; // what shows: { ride, chart }, with where it goes and since when
    return {
      ...it,
      draw(state) {
        const { chart } = state.params;
        const warp = scaled(state.params);
        const ride = where(state.params);
        const time = performance.now() / 1000;
        at ??= { ride, chart, goal: ride, from: ride, since: -Infinity, was: chart, warp, old: warp, turned: -Infinity };
        if (ride !== at.goal) Object.assign(at, { goal: ride, from: at.ride, since: calm() ? -Infinity : time });
        if (chart !== at.chart || warp?.id !== at.warp?.id) {
          // another frame or another scale: each point goes over from its one place to the other. One that only goes on being dragged does not
          const dragged = warp && at.warp && warp.id.slice(0, warp.id.lastIndexOf(",")) === at.warp.id.slice(0, at.warp.id.lastIndexOf(",")) && chart === at.chart;
          Object.assign(at, { was: at.chart, old: at.warp, chart, warp, turned: dragged || calm() || (at.ride <= 0 && warp?.id === at.warp?.id) ? -Infinity : time });
        }
        const [go, turn] = [at.since, at.turned].map((since) => ease(min((time - since) / seconds, 1)));
        at.ride = at.from + (at.goal - at.from) * go;
        if (go === 1) at.ride = at.goal;
        const out = it.draw({ ...state, params: { ...state.params, ride: at.ride }, was: turn < 1 ? { chart: at.was, warp: at.old, share: turn } : null });
        if (go < 1 || turn < 1) redraw();
        return out;
      },
    };
  },
});
/** When on the clock of the one who travels, between 0 and `end`, the way in the picture, as `at` draws it, is nearest to a point, and how far that is: for a hand that drags them along it. */
export function nearest(list, end, at, { x, y }) {
  const off = (tau) => { const it = state(list, tau); const [a, b] = at([it.t, it.x]); return hypot(a - x, b - y); };
  const n = 120;
  const all = Array.from({ length: n + 1 }, (_, i) => off((end * i) / n));
  const best = all.indexOf(min(...all));
  let [lo, hi] = [max(best - 1, 0), min(best + 1, n)].map((i) => (end * i) / n);
  for (let i = 0; i < 30; i++) {
    const [a, b] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3];
    if (off(a) < off(b)) hi = b;
    else lo = a;
  }
  return { tau: (lo + hi) / 2, off: off((lo + hi) / 2) };
}
/** The two names to pick from, side by side round `x` with their middle at `y`, each `wide`. The bar under them goes along with `ride`. */
export function selector(c, { theme, hands, keep }, { x, y, wide, size }, ride, names) {
  const [x0, half] = [x - wide, size + 1];
  c.fillStyle = theme.veil(0.07);
  c.fillRect(x0, y - half, 2 * wide, 2 * half);
  c.fillStyle = theme.veil(0.1);
  c.fillRect(x0 + ride * wide, y - half, wide, 2 * half);
  polyline(c, [[x0 + ride * wide, y + half], [x0 + (ride + 1) * wide, y + half]], theme.strong, 2);
  c.font = `${size}px ${SANS}`;
  c.textBaseline = "middle";
  c.textAlign = "center";
  names.forEach((name, i) => {
    c.fillStyle = Math.round(ride) === i || (hands && keep.near === i) ? theme.ink : theme.soft;
    c.fillText(name, x0 + (i + 0.5) * wide, y);
  });
}
/** The hand for the selector that `where(state)` gives: a press on a name picks that frame, and the key F the other one. */
export function selecting(where) {
  const on = ({ x, y, touch }, state) => {
    const { x: middle, y: at, wide, size } = where(state);
    return Math.abs(y - at) > size + (touch ? 12 : 4) || Math.abs(x - middle) > wide ? null : x < middle ? 0 : 1;
  };
  return {
    cursor: "default",
    over(p, state) {
      const now = on(p, state);
      if (now === (state.keep.near ?? null)) return false;
      state.keep.near = now;
    },
    leave(p, state) { state.keep.near = null; },
    down(p, state, view) {
      const now = on(p, state);
      if (now === null) return false;
      view.set({ frame: ["home", "ship"][now] });
    },
    move() {},
    up() {},
    cancel() {},
    key(name, state, view) {
      if (name !== "f" && name !== "F") return false;
      view.set({ frame: state.params.frame === "ship" ? "home" : "ship" });
    },
  };
}
