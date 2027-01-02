// Things that move along a line, as any frame that moves along the same line measures them: their worldlines, cut at the frame's own "now". The
// strip that a lab draws on top is that cut, and the diagram under it is what is cut. SRKit gives the worldlines and carries events from one
// frame to the other.

import { SANS, disc, polyline } from "../kit/draw.js";
import { names } from "./draw.js";
import { sizeOf, word } from "../kit/words.js";
import SR from "../srkit.js";

/** An event `[t, x]`, or a step from one to another, in the frame that goes at `u` along x. */
export function into(u, [t, x]) {
  const it = SR.optics.boost([Math.atanh(u), 0, 0], t, [x, 0, 0]);
  return [it.t, it.X[0]];
}
/** The velocity `V` along x as that frame has it. */
export function speedIn(u, V) {
  const [t, x] = into(u, [1, V]);
  return x / t;
}
/** By how much the pitch of light that goes `way`, 1 or −1 along x, is higher in the frame at `u` than in the one at `from`. */
export const pitchIn = (u, way, from = 0) => into(u, [1, way])[0] / into(from, [1, way])[0];

/** Where a worldline is at the time `s` of the frame at `u`: its event there, and its own clock. */
export function cut(line, u, s) {
  // The frame's time grows all along a worldline, as nothing on it outruns light: a Newton step, or half of what is left where that leaves it.
  let [lo, hi] = [-Infinity, Infinity];
  let t = s;
  for (let i = 0; i < 80; i++) {
    const { X, V } = line.at(t);
    const [now, x] = into(u, [t, X[0]]);
    const off = now - s;
    if (Math.abs(off) <= 1e-12 * Math.max(1, Math.abs(s)) || hi - lo < 1e-13) return { t, X: X[0], x, V: speedIn(u, V[0]), tau: line.tau(t) };
    if (off > 0) hi = t;
    else lo = t;
    const next = t - off / into(u, [1, V[0]])[0];
    t = next > lo && next < hi ? next : (lo + hi) / 2;
  }
  throw new Error("a worldline that no now cuts");
}
/** A worldline of one velocity `V` through the event `[t, x]`, whose clock reads `t` there or `tau`. */
export const straight = ([t, x], V, tau = t, far = 1e3) => SR.Worldline.from([SR.seg.mk.lin(t - far, t + far, [x - far * V, 0, 0], [V, 0, 0])], t, tau);

/**
 * What the labs with a strip and a diagram have in common. `build(params)` gives
 *   top       the speed at which the ride ends, whose share `params.ride` is
 *   lines     worldlines by name
 *   events    events by name, `[t, x]`
 *   middle    the event round which the picture is taken, for a frame at u
 *   half      how much time there is on either side of it, in every frame
 *   more(at)  what else the lab wants to know at a moment
 */
export class Slice {
  t = 0;
  #build;
  constructor(params, build) {
    this.#build = build;
    this.#open(params);
  }
  #open(params) {
    this.destroy();
    this.params = params;
    const it = (this.it = this.#build(params));
    this.u = Math.tanh(params.ride * Math.atanh(it.top));
    this.middle = into(this.u, it.middle?.(this.u) ?? [0, 0]);
    const at = (s) => Object.fromEntries(Object.entries(it.lines).map(([k, line]) => [k, cut(line, this.u, this.middle[0] + s)]));
    this.cuts = at;
    const n = it.bent ? 240 : 1;
    const all = Array.from({ length: n + 1 }, (_, i) => [it.half * 1.3 * ((2 * i) / n - 1), at(it.half * 1.3 * ((2 * i) / n - 1))]);
    this.paths = Object.fromEntries(Object.keys(it.lines).map((k) => [k, all.map(([s, one]) => [s, one[k].x - this.middle[1]])]));
    this.events = Object.fromEntries(Object.entries(it.events).map(([k, e]) => {
      const [s, x] = into(this.u, e);
      return [k, { s: s - this.middle[0], x: x - this.middle[1] }];
    }));
  }
  destroy() { for (const line of Object.values(this.it?.lines ?? {})) line.free(); }
  get end() { return 2 * this.it.half; }
  /** It stays at the same share of its time, so that the frame can be changed under way. */
  set(params) {
    const share = this.t / this.end;
    this.#open(params);
    this.t = share * this.end;
    return true;
  }
  seek(t) { this.t = Math.min(Math.max(t, 0), this.end); }
  advance(by) { this.seek(this.t + by); }
  frame() {
    const s = this.t - this.it.half;
    const lines = this.cuts(s);
    for (const one of Object.values(lines)) one.x -= this.middle[1];
    const events = Object.fromEntries(Object.entries(this.events).map(([k, e]) => [k, { ...e, done: s >= e.s - 1e-9 }]));
    const base = { u: this.u, s, half: this.it.half, lines, events, paths: this.paths };
    return { ...base, ...this.it.more?.(base) };
  }
}

/** For `middle` and `half`: whatever the frame, all the events in the picture, with the middle of them in its middle. */
export function round(events, top, pad = 1.12) {
  const all = Object.values(events);
  const span = (u) => {
    const at = all.map((e) => into(u, e));
    return [0, 1].map((i) => [Math.min(...at.map((e) => e[i])), Math.max(...at.map((e) => e[i]))]);
  };
  return {
    middle: (u) => into(-u, span(u).map(([a, b]) => (a + b) / 2)),
    half: pad * Math.max(...Array.from({ length: 21 }, (_, i) => span(Math.tanh((i / 20) * Math.atanh(top)))).map(([[a, b]]) => (b - a) / 2)),
  };
}

/** Where the strip, the diagram and the rail go, with one scale for time and distance, so that light goes at 45 degrees. A slide has a slider of its own in place of the rail. */
export function layout({ frame: { half }, w, h, room, slide, head = 0 }, wide) {
  const small = w < 560;
  const bottom = h - room - (slide ? 4 : small ? 34 : 38);
  const strip = Math.round((bottom - head) * (small ? 0.36 : 0.34));
  const top = head + strip + 8;
  const scale = Math.min((bottom - top) / (2 * half), (w - 16) / wide);
  const [x0, y0] = [w / 2, (top + bottom) / 2];
  return { small, scale, strip: [head, head + strip], top, bottom, x: (x) => x0 + scale * x, y: (s) => y0 - scale * s, rail: { x0: w * 0.2, x1: w * 0.8, y: bottom + (small ? 17 : 19) } };
}

/** The diagram: worldlines, light and events in the frame's own axes, and the line of its now. */
export function diagram(c, state, place, { lines = [], bands = [], light = [], events = [] }) {
  const { theme, w, frame: { s, paths, half } } = state;
  const { x, y, top, bottom, small } = place;
  const at = ([time, where]) => [x(where), y(time)];
  c.save();
  c.beginPath();
  c.rect(0, top, w, bottom - top);
  c.clip();
  for (const [a, b, fill] of bands) {
    c.beginPath();
    [...paths[a], ...[...paths[b]].reverse()].forEach((p, i) => c[i ? "lineTo" : "moveTo"](...at(p)));
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }
  for (const [name, style, width = 2] of lines) polyline(c, paths[name].map(at), style, width);
  // Light that is on its way: what has been gone by now is strong.
  for (const { from, to, style } of light) {
    polyline(c, [at(from), at(to)], theme.line, 1.4, [3, 4]);
    if (s <= from[0]) continue;
    const share = Math.min((s - from[0]) / (to[0] - from[0]), 1);
    polyline(c, [at(from), at(from.map((v, i) => v + share * (to[i] - v)))], style, 2.4);
  }
  polyline(c, [[0, y(s)], [w, y(s)]], theme.ink, 1.4, [7, 5]);
  c.restore();
  const beside = names(c, theme, w, bottom);
  for (const { e } of events) beside.keep([x(e.x), y(e.s), 6]);
  for (const { e, name, id = name } of events) {
    if (Math.abs(e.s) > half * 1.02) continue;
    disc(c, x(e.x), y(e.s), 5, e.done ? theme.strong : theme.paper, e.done ? theme.paper : theme.soft, 1.6);
    if (name) beside.put(name, [x(e.x), y(e.s)], { colour: e.done ? theme.strong : theme.soft, gap: 10, size: small ? 11 : 12, name: id });
  }
  c.font = `12px ${SANS}`;
  c.fillStyle = theme.soft;
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  word(c, "now", "now", 8, y(s) > top + 20 ? y(s) - 6 : y(s) + 3 + sizeOf("now", 12));
}

/** The rail along which the reader rides from one frame to the other: a line with a name at either end and a handle at `share`. It is the page's: on a slide the deck has a slider. */
export function rail(c, { theme, hands, keep, slide, w }, { x0, x1, y }, share, [left, right]) {
  if (slide) return;
  polyline(c, [[x0, y], [x1, y]], theme.rule, 2);
  for (const x of [x0, x1]) polyline(c, [[x, y - 5], [x, y + 5]], theme.rule, 2);
  const x = x0 + share * (x1 - x0);
  if (hands) disc(c, x, y, keep.held || keep.near ? 13 : 10, theme.sheer(0.6), keep.held || keep.near ? theme.strong : theme.soft, 1.5);
  disc(c, x, y, 5, theme.strong);
  c.font = `${w < 560 ? 11 : 12}px ${SANS}`;
  c.textBaseline = "middle";
  c.fillStyle = theme.ink;
  c.textAlign = "right";
  c.fillText(left, x0 - 18, y);
  c.textAlign = "left";
  c.fillText(right, x1 + 18, y);
}
/** A hand for the rail that `where(state)` gives. `set(share, state, view)` gives the settings that a place on it means, or sees to it by itself. */
export function railHand(where, set) {
  const near = ({ x, y, touch }, state) => {
    if (state.slide) return false;
    const { x0, x1, y: at } = where(state);
    return Math.abs(y - at) < (touch ? 24 : 16) && x > x0 - 24 && x < x1 + 24;
  };
  const go = (p, state, view) => {
    const { x0, x1 } = state.keep.held;
    const share = (p.x - x0) / (x1 - x0);
    const settings = set(share < 0.02 ? 0 : share > 0.98 ? 1 : share, state, view); // its ends are easy to get to
    if (settings) view.set(settings);
  };
  return {
    cursor: "default",
    over(p, state) {
      const now = near(p, state);
      if (now === Boolean(state.keep.near)) return false;
      state.keep.near = now;
    },
    leave(p, state) { state.keep.near = false; },
    down(p, state, view) {
      if (!near(p, state)) return false;
      state.keep.held = where(state);
      go(p, state, view);
    },
    move: go,
    up(p, state) { state.keep.held = null; },
    cancel(p, state) { state.keep.held = null; },
  };
}
/** The setting that the rail turns, with the words for its two ends. */
export const riding = (topOf, [left, right]) => ({
  of: "speed", is: (v, p) => (p ? Math.tanh(v * Math.atanh(topOf(p))) : v), // before there are settings it is at most c
  text: (v, p) => (v <= 0 ? left : v >= 1 ? right : `at ${Math.tanh(v * Math.atanh(topOf(p))).toFixed(2)} c`),
});
