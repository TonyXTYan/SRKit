// The game of the lab "hail": ships that are seen where they were, pulses of light that have to go where they will be, and the levels. Nothing in here draws.
//
// Everything is settled on light cones, by SRKit. Light sent from the player at `t` meets a ship in one event, where the ship's worldline leaves the future cone of here and now. The answer comes back along the past cone of a later
// now, so it is here at `back = met + far`: the time in which the ship is also seen at that place. A little dust sends light back from everywhere on its way, so the player's own pulse is seen at the distance r at the time 2r after it
// was sent. Its picture goes out at c/2, and the picture of the ship gets to it at `back`, which is why a hit is where the two are seen to touch.

import { randomFrom } from "../kit/run.js";
import SR from "../srkit.js";
import { behind, faces, mirrored, path, shownAt, stopped } from "./mirrors.js";
import { LASTS, Missile } from "./missile.js";

export { behind, stopped };
export const O = [0, 0, 0];
export const REACH = 9; // light-seconds from the player at which a ship comes and goes
export const WIDE = 0.45; // light-seconds from the middle of the beam in which a ship still notices it
export const DEAD = 0.12; // and in which the hit is dead on
export const FLASH = 4.5; // light-seconds out to which light sent every way at once is strong enough
export const BEAT = 2; // seconds in which the picture of a pulse goes out by one light-second, and so the time between two dots behind a ship
export const CELLS = 5; // pulses that can be stored
const FILL = 0.2; // of a pulse comes back in a second
const LIVES = 3;
const MOST = 8; // that a chain multiplies by
const EVERY = 5; // ships in a row for a flash
const KEPT = 2; // flashes at most
const MUCH = 20000; // things that may happen in one step of the clock, which is more than an hour of the show
const COSTS = 3; // pulses that a missile takes
const NOTICE = 2; // light-seconds from a beam at which a wary ship still notices it
const SIGHT = 3.4; // and from the picture of a missile
const REACT = 0.4; // seconds from when it notices something to when it turns
const CALM = 2.5; // seconds after a turn in which it does not turn again
export const LATEST = 1e12; // seconds at which the clock stands still: much beyond it, a number no longer tells one second from the next
const BACK = 15; // ships in a row that bring one of the three back, in the game without end

export const angle = (a, b) => {
  const d = Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]);
  return Math.atan2(Math.sin(d), Math.cos(d));
};
const along = (P, V, s) => P.map((v, i) => v + V[i] * s);
/** How long after `P` a straight way at `V` is at the edge of the map, going out. */
function outOf(P, V) {
  const [b, v2, c] = [P[0] * V[0] + P[1] * V[1], V[0] ** 2 + V[1] ** 2, P[0] ** 2 + P[1] ** 2 - REACH ** 2];
  return (-b + Math.sqrt(Math.max(b * b - v2 * c, 0))) / v2;
}

/**
 * Ways across the map. Each comes onto it at `t0` going along `turn`, and passes the player at the distance `near`, on the left of its way if `side` is 1 and on the right if it is −1. Gives the pieces of its worldline and when it is
 * off the map again.
 */
const WAYS = {
  straight({ speed, turn, near, side }, t0) {
    const [f, n] = axes(turn);
    const half = Math.sqrt(REACH ** 2 - near ** 2);
    const V = f.map((v) => speed * v);
    const P = f.map((v, i) => -half * v + side * near * n[i]);
    return { segs: [SR.seg.mk.lin(t0 - 400, t0 + 800, along(P, V, -400), V)], out: t0 + (2 * half) / speed };
  },
  /** Straight to the place nearest to the player, there round a circle of radius `bend` by `round` radians, away from the player, and straight on. */
  loop({ speed, turn, near, side, bend = 1.6, round = 2 * Math.PI }, t0) {
    const [f, n] = axes(turn);
    const half = Math.sqrt(REACH ** 2 - near ** 2);
    const V = f.map((v) => speed * v);
    const P = f.map((v, i) => -half * v + side * near * n[i]);
    const middle = n.map((v) => side * (near + bend) * v);
    const from = Math.atan2(-side * n[1], -side * n[0]);
    const [t1, w] = [t0 + half / speed, (side * speed) / bend];
    const t2 = t1 + round / Math.abs(w);
    const a = from + side * round;
    const P2 = [middle[0] + bend * Math.cos(a), middle[1] + bend * Math.sin(a), 0];
    const V2 = axes(turn + side * round)[0].map((v) => speed * v);
    return {
      segs: [SR.seg.mk.lin(t0 - 400, t1, along(P, V, -400), V), SR.seg.mk.circ(t1, t2, middle, bend, w, [1, 0, 0], [0, 1, 0], from), SR.seg.mk.lin(t2, t2 + 800, P2, V2)],
      out: t2 + outOf(P2, V2),
    };
  },
  /** It brakes, stands for a moment and goes back the way it came, on a hyperbola of constant pull, and coasts once it has its speed again. */
  back({ speed, turn, near, side }, t0) {
    const [f, n] = axes(turn);
    const phi = Math.atanh(speed);
    const half = Math.sqrt(REACH ** 2 - near ** 2);
    const pull = (Math.cosh(phi) - 1) / (half * 1.2);
    const P = f.map((v, i) => -half * v + side * near * n[i]);
    const V = f.map((v) => speed * v);
    const t1 = t0 + (2 * Math.sinh(phi)) / pull;
    return {
      segs: [SR.seg.mk.lin(t0 - 400, t0, along(P, V, -400), V), SR.seg.mk.hyp(t0, t1, P, f, -pull, phi), SR.seg.mk.lin(t1, t1 + 800, P, V.map((v) => -v))],
      out: t1,
    };
  },
  /** Straight, but it turns now and then: by `by` radians at a place that is `after` light-seconds further on. Nobody can tell before. */
  zigzag({ speed, turn, near, side, turns = [] }, t0) {
    const [f, n] = axes(turn);
    const half = Math.sqrt(REACH ** 2 - near ** 2);
    let [t, a, P] = [t0, turn, f.map((v, i) => -half * v + side * near * n[i])];
    const segs = [SR.seg.mk.lin(t0 - 400, t0 + 800, along(P, f.map((v) => speed * v), -400), f.map((v) => speed * v))];
    for (const { after, by } of turns) {
      const V = axes(a)[0].map((v) => speed * v);
      const at = { t: t + after / speed, X: along(P, V, after / speed), V };
      const next = swerve(segs, at, by);
      if (Math.hypot(...at.X) > REACH - 1.5 || Math.hypot(...next.P) > REACH - 1) break; // it is about to go
      segs.splice(0, segs.length, ...next.segs);
      [t, a, P] = [next.t, a + by, next.P];
    }
    return { segs, out: t + outOf(P, axes(a)[0].map((v) => speed * v)) };
  },
};
/** The pieces of a worldline that turns off at `{ t, X, V }` by `by` radians on a small circle and goes straight on, and where and when it is round. What was before is left as it is. */
function swerve(segs, { t, X, V }, by, bend = 0.6) {
  const [speed, a, side] = [Math.hypot(...V), Math.atan2(V[1], V[0]), Math.sign(by)];
  const middle = axes(a)[1].map((v, i) => X[i] + side * bend * v);
  const from = a - (side * Math.PI) / 2;
  const w = (side * speed) / bend;
  const t1 = t + by / w;
  const P = [middle[0] + bend * Math.cos(from + by), middle[1] + bend * Math.sin(from + by), 0];
  const W = axes(a + by)[0].map((v) => speed * v);
  const was = segs.filter((g) => g.t0 < t).map((g) => (g.t1 > t ? { ...g, t1: t } : g));
  return { segs: [...was, SR.seg.mk.circ(t, t1, middle, bend, w, [1, 0, 0], [0, 1, 0], from), SR.seg.mk.lin(t1, t1 + 800, P, W)], t: t1, P, out: t1 + outOf(P, W) };
}
const axes = (turn) => [[Math.cos(turn), Math.sin(turn), 0], [-Math.sin(turn), Math.cos(turn), 0]];
export const KINDS = Object.keys(WAYS);

/**
 * A ship that is first seen on the map at `at`. `lamp`, if it has one, is `{ period, share, phase }` by its own clock: it listens only while that is lit. A `wary` one turns away from what it sees: a beam that went past it, or a missile.
 */
export function shipOf({ kind, at, lamp = null, wary = false, ...way }) {
  const into = at - REACH;
  const { segs, out } = WAYS[kind](way, into);
  const line = SR.Worldline.from(segs, into, 0);
  return { line, segs, kind, at, into, out, lamp, wary, gone: out + REACH, got: null, lost: false, scare: null, turned: -Infinity };
}
/** It turns off at `t`, to the side on which it stays longer on the map. */
function dodge(ship, t) {
  const at = { t, ...ship.line.at(t) };
  const [a, b] = [-1, 1].map((side) => swerve(ship.segs, at, side * 1.25));
  const { segs, out } = a.out > b.out ? a : b;
  ship.line.free();
  Object.assign(ship, { segs, out, gone: out + REACH, line: SR.Worldline.from(segs, ship.into, 0), turned: t, scare: null });
}
export const lit = (lamp, tau) => !lamp || (((tau / lamp.period + lamp.phase) % 1) + 1) % 1 < lamp.share;

const unit = (v) => v.map((x) => x / Math.hypot(...v));
/** Where and when light sent from the player at `t` along `way` is as far out as the ship, and by how much it misses. After a mirror the light comes from `from`, the player's image in it, and `far` is the length of its way. */
export function meet(line, t, way, from = O) {
  const met = line.recv(t, from);
  const { X, V, tau } = line.at(met);
  const Y = X.map((v, i) => v - from[i]);
  const far = Math.hypot(...Y);
  const off = angle(Y, way);
  const miss = Math.abs(off) < Math.PI / 2 ? far * Math.abs(Math.sin(off)) : far;
  const ahead = off * (Y[0] * V[1] - Y[1] * V[0]) > 0; // the same way round as the ship goes
  return { t, met, X, V, tau, far, off, miss, ahead, hit: miss <= WIDE, back: met + far };
}
/** A ship as the player sees it at `t`. */
export function seen(line, t) {
  const left = line.send(t, O);
  const { X, V, tau } = line.at(left);
  const far = Math.hypot(...X);
  return { left, X, V, tau, far, D: SR.optics.playback(O, X.map((v) => v / far), V) };
}

// --- levels -------------------------------------------------------------------------------------------------------------------------
const GOLD = Math.PI * (3 - Math.sqrt(5));
/** Ships one after another, each from another side: `n` of them, `gap` seconds apart, with `of(i, random)` for the rest of each. */
const stream = (n, gap, of) => (random) => {
  const from = 2 * Math.PI * random();
  return Array.from({ length: n }, (_, i) => one(i, 4 + i * gap, from, random, of)).flat();
};
function one(i, at, from, random, of) {
  const [turn, near, side] = [from + i * GOLD + 0.5 * (random() - 0.5), 1.8 + 3.4 * random(), random() < 0.5 ? -1 : 1];
  return [of(i, random)].flat().map((it) => ({ kind: "straight", turn, near, side, ...it, at: at + (it.later ?? 0) }));
}
const between = (random, a, b) => a + (b - a) * random();
const pick = (random, list) => list[Math.floor(random() * list.length)];
/** Two that go side by side, the outer one so far behind that the light which meets the inner one at its nearest meets the outer one too. */
function pair(speed, near, wide = 1.1) {
  const half = (b) => Math.sqrt(REACH ** 2 - b ** 2) / speed;
  return [{ speed, near, side: 1 }, { speed, near: near + wide, side: 1, later: half(near) - half(near + wide) + wide }];
}
/** A cut rock, whose faces are mirrors. */
const cut = (x, y, r, sides, turn) => ({ X: [x, y, 0], r, sides, turn });
const lamp = (random) => ({ period: 4, share: 0.5, phase: random() });

/**
 * The levels. `idea` is what is new in it, in a sentence for the picture, `pace` how many seconds of the map go by in one of the player's, `seed` which ships it gets, `guide` how many of the first ships show the dots ahead of them.
 */
export const LEVELS = [
  { seed: 11, name: "First light", idea: "Aim ahead. Lead by as many dots as the ring it will be on.", pace: 5, guide: 4, ships: stream(10, 12, (i, r) => ({ speed: between(r, 0.22, 0.34) })) },
  { seed: 12, name: "Side by side", idea: "One pulse goes on through every ship on its way.", pace: 5, guide: 0, ships: stream(11, 14, (i, r) => (i % 2 ? pair(between(r, 0.34, 0.42), between(r, 1.8, 3.6)) : { speed: between(r, 0.35, 0.48) })) },
  { seed: 13, name: "Blue and red", idea: "Blue ones come and seem to rush. Red ones go and seem to crawl.", pace: 4.5, guide: 0, ships: stream(16, 10, (i, r) => ({ speed: between(r, 0.56, 0.74) })) },
  { seed: 14, name: "Loop the loop", idea: "You see the turn only after it has been made.", pace: 4.5, guide: 0, ships: stream(15, 12, (i, r) => (i % 3 === 0 ? { speed: 0.5 } : { kind: "loop", speed: between(r, 0.42, 0.55), near: between(r, 1.6, 3), bend: between(r, 1.3, 2), round: pick(r, [Math.PI, 2 * Math.PI, Math.PI / 2]) })) },
  { seed: 17, name: "Lamps", idea: "These listen only while their lamp is lit, by their own clock.", pace: 4, guide: 0, ships: stream(14, 12, (i, r) => ({ speed: between(r, 0.3, 0.6), lamp: lamp(r) })) },
  { seed: 12, name: "Dark rocks", idea: "A rock stops your light, and theirs.", pace: 5, guide: 0, rocks: [{ X: [3.2, 1.9, 0], r: 0.95 }, { X: [-2.6, 2.7, 0], r: 0.8 }, { X: [-1.2, -3.6, 0], r: 1.1 }], ships: stream(18, 11, (i, r) => ({ speed: between(r, 0.35, 0.55), near: between(r, 1.6, 6) })) },
  { seed: 9, name: "Turncoats", idea: "They brake, stand and go back. Is that one still coming?", pace: 4.5, guide: 0, ships: stream(16, 11, (i, r) => (i % 4 === 3 ? { speed: 0.7 } : { kind: "back", speed: between(r, 0.6, 0.8), near: between(r, 1.6, 3.6) })) },
  { seed: 48, name: "Nearly light", idea: "Close to the speed of light, and everything at once.", pace: 4, guide: 0, rocks: [{ X: [2.2, -3, 0], r: 0.9 }], ships: stream(22, 10, (i, r) => later(r, 0.9)) },
  { seed: 14, name: "Hall of mirrors", idea: "Cut rocks send your light on. Round a corner counts twice.", pace: 4.5, guide: 0, mirrors: true, rocks: [cut(3.4, 2.2, 1.5, 4, 0.5), cut(-3.1, 2.9, 1.4, 3, 0.9), cut(-0.6, -3.9, 1.5, 4, 0.1), { X: [-4.3, -1.4, 0], r: 0.8 }, { X: [4.6, -2.2, 0], r: 0.8 }], ships: stream(16, 11, (i, r) => ({ speed: between(r, 0.3, 0.5), near: between(r, 1.8, 6.2) })) },
  { seed: 11, name: "Homing", idea: "These swerve. A missile finds its own way, but it is slower than light.", pace: 4.5, guide: 0, missiles: true, ships: stream(16, 12, (i, r) => (i % 4 === 0 ? { speed: between(r, 0.4, 0.6) } : { kind: "zigzag", speed: between(r, 0.35, 0.5), near: between(r, 1.8, 4), turns: jinks(r) })) },
  { seed: 44, name: "Wary", idea: "These turn away from a miss, and from a missile they see. Light that hits gives no warning.", pace: 4.5, guide: 0, missiles: true, ships: stream(18, 11, (i, r) => ({ speed: between(r, 0.35, 0.6), wary: i % 3 !== 0 })) },
  { seed: 30, name: "The lot", idea: "Mirrors, swerves, lamps and wary ones, faster and faster.", pace: 4, guide: 0, missiles: true, mirrors: true, rocks: [cut(-3.3, 2.4, 1.4, 4, 0.3), { X: [3.2, -2.6, 0], r: 0.9 }], ships: stream(26, 9.5, (i, r) => latest(r, 0.45 + 0.018 * i, 1)) },
];
/** The same with those that swerve and those that are wary, `share` of the time. */
function latest(r, top, share) {
  const which = r();
  const speed = between(r, 0.55 * top, top);
  if (which < 0.28 * share) return { kind: "zigzag", speed: Math.min(speed, 0.55), near: between(r, 1.8, 4), turns: jinks(r), wary: r() < 0.3 };
  if (which < 0.5 * share) return { speed: Math.min(speed, 0.65), wary: true };
  return later(r, top);
}
/** Turns for a ship that goes this way and that. */
const jinks = (r, n = 3) => Array.from({ length: n }, (_, i) => ({ after: between(r, 2.2, 4.2) + (i ? 0 : 1), by: (r() < 0.5 ? -1 : 1) * between(r, 0.6, 1.3) }));
/** Any ship of any level, up to the speed `top`. */
function later(r, top) {
  const speed = between(r, 0.5 * top, top);
  const which = r();
  if (which < 0.18) return { kind: "loop", speed: Math.min(speed, 0.6), near: between(r, 1.6, 3), bend: between(r, 1.3, 2), round: pick(r, [Math.PI, 2 * Math.PI]) };
  if (which < 0.34) return { kind: "back", speed: Math.min(speed, 0.8), near: between(r, 1.6, 3.6) };
  if (which < 0.5) return { speed: Math.min(speed, 0.6), lamp: lamp(r) };
  if (which < 0.62) return pair(Math.min(speed, 0.5), between(r, 1.8, 3.4));
  return { speed };
}
/** Ships without end, which come faster and nearer to one another. */
const ENDLESS = { name: "Endless", idea: "Three may get away. Fifteen in a row bring one back.", pace: 4.5, guide: 0, endless: true, missiles: true };
const gapOf = (i) => Math.max(13 - 0.16 * i, 6.5);
const topOf = (i) => Math.min(0.34 + 0.012 * i, 0.9);

/** What is to be had in each level. */
export const GOALS = [["done", "Finish it"], ["clean", "Let none get away"], ["chain", "Answer a chain of 8"]];

// --- the game -----------------------------------------------------------------------------------------------------------------------
export class Game {
  t = 0;
  #random;
  #seed;
  #ships = [];
  #pulses = [];
  #near = []; // misses on their way to be seen
  #missiles = [];
  made = 0; // things noted so far
  constructor(params, random) {
    this.#random = random;
    this.level = params.game === "endless" ? ENDLESS : LEVELS[params.level - 1];
    this.playing = false; // nobody has touched it yet, so it shows how it is done
    this.#fresh();
  }
  get pace() { return this.level.pace; }
  /** Another game, or the show once more, which goes on from the time that it is: the clock of a run never leaps back by itself. */
  #fresh(from = 0) {
    this.destroy();
    this.#ships = [];
    this.#pulses = [];
    this.#near = [];
    this.#missiles = [];
    this.t = from;
    Object.assign(this, { armed: false, turns: 0, caught: 0, corners: 0, points: 0, hits: 0, sent: 0, lost: 0, missed: 0, chain: 0, longest: 0, flashes: 0, doubles: 0, far: 0, lives: LIVES, over: null, marks: [], store: { full: CELLS, t: from }, next: from + 4, count: 0, started: 0, look: from + 4 });
    // A level is the same for everybody and every time, so that it can be learned. What has no end is another one each time.
    this.#seed = this.level.endless ? this.#random : randomFrom(this.level.seed);
    if (this.level.endless) this.from = 2 * Math.PI * this.#seed();
    else {
      this.#ships = this.level.ships(this.#seed).map((it) => shipOf({ ...it, at: it.at + from }));
      this.count = this.#ships.length;
    }
    this.#grow();
  }
  destroy() { for (const { line } of this.#ships) line.free(); }
  /** Without an end, every ship that light sent now could meet has to be there. */
  #grow() {
    if (!this.level.endless || this.over) return;
    while (this.next <= this.t + 2 * REACH + 4) {
      const more = one(this.started, this.next, this.from, this.#seed, (i, r) => latest(r, topOf(i), Math.min(Math.max(i - 8, 0) / 20, 1))).map(shipOf);
      this.#ships.push(...more);
      this.count += more.length;
      this.next += gapOf(this.started++);
    }
    const old = this.#ships.filter((s) => (s.got?.told || s.lost) && s.gone < this.t && !this.#missiles.some((m) => m.ship === s && !m.end)); // a missile still looks for its ship
    for (const s of old) s.line.free();
    if (old.length) this.#ships = this.#ships.filter((s) => !old.includes(s));
  }
  /** Notes what happened, with its number, by which a listener knows what is new. */
  #mark(it) { this.marks.push({ ...it, n: this.made++ }); }
  get rocks() { return this.level.rocks ?? []; }
  begin() {
    this.playing = true;
    this.#fresh();
  }
  /** How many pulses are stored at `t`, with the part of the next one. */
  stored(t = this.t) { return Math.min(CELLS, this.store.full + FILL * (t - this.store.t)); }
  get ready() { return !this.over && this.stored() >= 1; }
  #pay(n) { this.store = { full: Math.min(CELLS, this.stored() - n), t: this.t }; }

  /** A pulse towards a point of the map. */
  hail(x, y) {
    if (!this.playing) return this.begin(); // the first press only starts the game, because there is no ship to be seen yet
    if (this.armed && !this.over && Math.hypot(x, y) > 1e-3) this.launch(x, y);
    else if (this.ready && Math.hypot(x, y) > 1e-3) this.#send(unit([x, y, 0]));
    else if (!this.over) this.#mark({ kind: "empty", t: this.t });
  }
  /** Light every way at once. It thins out, so it is heard only nearby. */
  flash() {
    if (!this.playing || this.over || this.flashes < 1) return;
    this.flashes--;
    this.#send(null);
  }
  /** Makes the next press one for a missile, or not. */
  arm() {
    if (!this.playing) return this.begin();
    if (this.level.missiles && !this.over) this.armed = !this.armed;
  }
  /** A missile for the ship that is seen nearest to the way of the press. */
  launch(x, y) {
    if (!this.playing || this.over || !this.level.missiles) return;
    this.armed = false;
    const ship = this.#ships.filter((s) => !s.got && !s.lost && this.t >= s.at && this.t < s.gone && !this.#missiles.some((m) => m.ship === s && !m.end))
      .map((s) => ({ s, X: seen(s.line, this.t).X })).filter(({ X }) => !behind(this.rocks, X)).toSorted((a, b) => Math.abs(angle(a.X, [x, y])) - Math.abs(angle(b.X, [x, y])))[0]?.s;
    if (!ship || this.stored() < COSTS) return this.#mark({ kind: "empty", t: this.t, missile: true });
    this.#missile([x, y, 0], ship);
  }
  #missile(way, ship) {
    this.#missiles.push(new Missile(this.t, unit(way), ship));
    this.sent++;
    this.#pay(COSTS);
    this.#mark({ kind: "launch", t: this.t });
  }
  #send(way) {
    this.#grow();
    const { t, rocks } = this;
    const legs = way ? path(rocks, way, REACH) : null;
    const end = legs ? legs.at(-1).s1 : Math.min(FLASH, REACH);
    const pulse = { t, way, legs, end, dim: t + (legs ? shownAt(legs, end) : 2 * end), got: 0, told: false, spare: false };
    pulse.spent = t + 2 * end; // no answer can be later: the longest way back is the way that the light came
    let last = null;
    for (const ship of this.#ships) last = Math.max(last ?? -Infinity, this.#judge(pulse, ship) ?? -Infinity);
    if (last > 0 && !this.#ships.some((s) => s.wary)) pulse.spent = last; // a wary one may still turn into its way
    this.#pulses.push(pulse);
    this.sent++;
    if (way) this.#pay(1);
    this.#mark({ kind: way ? "sent" : "flash", t });
  }
  /** What becomes of a pulse and a ship, if they meet after `from`. Gives when that is seen, or null if they have nothing to do with each other. */
  #judge(pulse, ship, from = -Infinity) {
    if (ship.got?.told || ship.lost) return null;
    const { t, way, legs, end } = pulse;
    const { rocks } = this;
    let it = null;
    for (const [i, leg] of (legs ?? [{ image: O, s0: 0, s1: end }]).entries()) {
      const one = meet(ship.line, t, way ? leg.way : [1, 0, 0], leg.image);
      if (!way) Object.assign(one, { miss: 0, hit: true });
      if (one.met <= from || !(one.met >= ship.into && one.met <= ship.out) || one.far > leg.s1 || one.far < leg.s0) continue;
      if (one.miss > NOTICE || (i === 0 && behind(rocks, one.X))) continue;
      if (!it || (one.hit && !it.hit)) it = { ...one, bounces: i, back: one.met + (i && behind(rocks, one.X) ? one.far : Math.hypot(...one.X)) }; // from behind a rock its answer comes as the light went
    }
    if (!it) return null;
    const dark = it.hit && !lit(ship.lamp, it.tau);
    if (ship.got && !(it.hit && !dark && it.met < ship.got.met)) { // something else is there before this, which nobody can know yet, so it costs the pulse and not the chain
      pulse.spare ||= Boolean(way) && it.hit;
      return null;
    }
    if (it.hit && !dark) this.#claim(ship, { ...it, pulse, told: false, early: t < ship.at });
    else if (way) {
      this.#near.push({ t: it.back, kind: dark ? "dark" : it.ahead ? "ahead" : "behind", X: it.X, miss: it.miss, pulse, ship, met: it.met });
      this.#scare(ship, it.met + REACT);
    }
    return it.back;
  }
  /** What gets to a ship first has it. Light that would have been there later is then no miss. */
  #claim(ship, got) {
    if (ship.got?.pulse) ship.got.pulse.spare = true;
    ship.got = got;
  }
  #scare(ship, t) {
    if (ship.wary && t > ship.turned + CALM && t < ship.out - 1 && (!ship.scare || t < ship.scare)) ship.scare = t;
  }
  /** A wary ship turns. What light does from now on is settled anew, and what it did before is not. */
  #turn(ship) {
    const { t } = this;
    dodge(ship, t);
    this.turns++;
    const X = ship.line.at(t).X;
    if (!behind(this.rocks, X)) this.#near.push({ t: t + Math.hypot(...X), kind: "turned", X, pulse: null, ship, met: t });
    this.#near = this.#near.filter((m) => m.ship !== ship || m.met <= t);
    if (ship.got && ship.got.met > t) ship.got = null;
    for (const p of this.#pulses) if (p.t + p.end > t) this.#judge(p, ship, t);
  }
  #fly(missile) {
    const { ship } = missile;
    const how = missile.step(this.rocks);
    const { t, X } = missile.last;
    const late = ship.lost || t > ship.out || ship.got?.met <= t; // the ship has gone, or light was there first
    if (how === "caught" && !late) this.#claim(ship, { met: t, X, far: Math.hypot(...X), miss: 0, back: t + Math.hypot(...X), bounces: 0, pulse: null, missile, told: false, early: false });
    else if (how) this.#near.push({ t: t + Math.hypot(...X), kind: how === "rock" ? "crash" : how === "caught" ? "late" : "spent", X, pulse: null, ship, met: t, missile, late });
    else if (ship.wary) { // it sees the missile as anybody does, where that was
      const at = ship.line.at(t).X;
      const it = missile.seen(t, at);
      if (it && Math.hypot(it.X[0] - at[0], it.X[1] - at[1]) < SIGHT) this.#scare(ship, t + REACT);
    }
  }
  advance(by) {
    const to = Math.min(this.t + by, LATEST);
    // From one thing that happens to the next, so that it is the same however the time is cut.
    for (let i = 0; ; i++) {
      const next = this.#soon();
      if (!next || next.t > to) break;
      if (i === MUCH) { // only a link can ask for a time so far off, and nobody has seen what was before it
        this.#fresh(to);
        break;
      }
      this.t = Math.max(next.t, this.t);
      next.go();
    }
    this.t = to;
    this.#grow();
    const old = this.t - 8 * this.pace;
    if (this.marks.length > 60) this.marks = this.marks.filter((m) => m.t > old);
    if (this.#pulses.length > 40) this.#pulses = this.#pulses.filter((p) => !p.told || p.dim > this.t);
    this.#missiles = this.#missiles.filter((m) => !m.end || m.end.t + REACH > this.t);
  }
  /** What is next to happen, and when. */
  #soon() {
    // A game that is over waits for the player, and the show begins again.
    if (this.over) return this.playing ? null : { t: this.over.t + 4 * this.pace, go: () => this.#fresh(this.t) };
    let best = null;
    const may = (t, go) => { if (!best || t < best.t) best = { t, go }; };
    for (const s of this.#ships) {
      if (s.scare !== null && !s.got?.told && !(s.got?.met < s.scare)) may(s.scare, () => this.#turn(s));
      if (s.got && !s.got.told) may(s.got.back, () => this.#answer(s));
      else if (!s.got && !s.lost) may(s.gone, () => this.#leave(s));
    }
    if (this.level.endless) may(this.next - 2 * REACH - 4, () => this.#grow());
    for (const p of this.#near) may(p.t, () => {
      this.#near = this.#near.filter((it) => it !== p);
      const { pulse, ship, missile, late, ...told } = p;
      if (missile && !late) {
        this.missed++;
        this.#break();
      }
      if (!pulse?.got) this.#mark(told);
    });
    for (const m of this.#missiles) if (!m.end) may(m.next, () => this.#fly(m));
    for (const p of this.#pulses) if (!p.told) may(p.spent + 1e-9, () => this.#spend(p));
    if (!this.playing) may(this.look, () => this.#show());
    if (!this.level.endless && this.#ships.every((s) => s.lost || s.got?.told)) return { t: this.t, go: () => this.#end(true) };
    return best;
  }
  #answer(ship) {
    const { got } = ship;
    got.told = true;
    if (got.pulse) got.pulse.got++;
    this.hits++;
    if (!got.missile) this.chain++; // it took no aim, so it only keeps what there is
    this.longest = Math.max(this.longest, this.chain);
    this.far = Math.max(this.far, got.far);
    const through = got.pulse?.way ? got.pulse.got : 1;
    if (through === 2) this.doubles++;
    const dead = Boolean(got.pulse?.way) && got.miss <= DEAD;
    if (got.bounces) this.corners++;
    if (got.missile) this.caught++;
    const points = Math.round(10 * got.far) * Math.min(Math.max(this.chain, 1), MOST) * (dead ? 2 : 1) * (got.bounces ? 2 : 1) * through;
    this.points += points;
    this.#pay(got.pulse?.way ? (dead ? -2 : -1) : 0);
    const flash = !got.missile && this.chain % EVERY === 0 && this.flashes < KEPT;
    const life = !got.missile && Boolean(this.level.endless) && this.chain % BACK === 0 && this.lives < LIVES;
    if (flash) this.flashes++;
    if (life) this.lives++;
    this.#mark({ kind: "answer", flash, life, t: this.t, X: got.X, D: seen(ship.line, this.t).D, far: got.far, points, dead, through, chain: this.chain, early: got.early, corner: got.bounces > 0, missile: Boolean(got.missile) });
  }
  #leave(ship) {
    ship.lost = true;
    this.lost++;
    this.chain = 0;
    if (this.playing) this.lives--;
    this.#mark({ kind: "lost", t: this.t, X: seen(ship.line, this.t).X });
    if (this.lives <= 0) this.#end(false);
  }
  #spend(p) {
    p.told = true;
    if (p.got || !p.way || p.spare) return;
    this.missed++;
    this.#break();
  }
  #break() {
    if (this.chain > 1) this.#mark({ kind: "broken", t: this.t, chain: this.chain });
    this.chain = 0;
  }
  #end(won) {
    this.over = { t: this.t, won, goals: { done: won, clean: won && this.lost === 0, chain: this.longest >= 8 } };
    this.#mark({ kind: won ? "won" : "end", t: this.t });
  }
  /** What somebody would do who knows where every ship will be: for the show before a game, and for the tests. Gives the way, or null where waiting is better. */
  best() {
    let it = null;
    for (const ship of this.#ships) {
      if (ship.got || ship.lost || ship.at > this.t) continue;
      const { X, met, tau, far } = meet(ship.line, this.t, [1, 0, 0]);
      if (met > ship.out || behind(this.rocks, X) || !lit(ship.lamp, tau)) continue;
      const worth = ship.gone - this.t + far;
      if (!it || worth < it.worth) it = { X, worth };
    }
    return it?.X ?? null;
  }
  /** The same by way of one mirror, or null. */
  corner() {
    for (const ship of this.#ships) {
      if (ship.got || ship.lost || ship.at > this.t) continue;
      for (const { a, n } of this.rocks.flatMap(faces)) {
        if (a[0] * n[0] + a[1] * n[1] > -1e-9) continue; // the player is behind this face
        const image = mirrored(O, a, n);
        const { X, met, tau, far } = meet(ship.line, this.t, [1, 0, 0], image);
        if (met > ship.out || !lit(ship.lamp, tau)) continue;
        const d = X.map((v, i) => v - image[i]);
        const k = 2 * (d[0] * n[0] + d[1] * n[1]);
        const way = unit(d.map((v, i) => v - k * n[i]));
        const leg = path(this.rocks, way, REACH)[1];
        if (leg && leg.s0 < far && far < leg.s1 && Math.hypot(...leg.image.map((v, i) => v - image[i])) < 1e-6) return way;
      }
    }
    return null;
  }
  #show() {
    // What is new in a level is shown too: a way round a corner, and a missile for every third one.
    const X = this.ready && ((this.level.mirrors && this.corner()) || this.best());
    if (X && this.level.missiles && this.sent % 3 === 1 && this.stored() >= COSTS) {
      const it = this.#ships.filter((s) => !s.got && !s.lost && this.t >= s.at && this.t < s.gone)[0];
      if (it) this.#missile(seen(it.line, this.t).X, it);
    } else if (X) this.#send(unit(X));
    this.look = this.t + (X ? 5 : 0.5);
  }
  frame() {
    const { t, level, rocks, pace } = this;
    const ships = [];
    for (const [i, s] of this.#ships.entries()) {
      if (t < s.at || t > s.gone) continue;
      const it = seen(s.line, t);
      const aim = meet(s.line, t, it.X);
      const [first, last] = [Math.ceil(s.at / BEAT), Math.floor(t / BEAT)];
      const dots = [];
      for (let k = last; k >= Math.max(first, last - 5); k--) dots.push({ X: this.#spot(s, k * BEAT), age: t - k * BEAT });
      const guide = s.got?.told ? [] : !this.playing || i < level.guide ? Array.from({ length: 8 }, (_, k) => this.#spot(s, t + (k + 1) * BEAT)).filter((X) => Math.hypot(...X) <= REACH) : [];
      ships.push({
        ...it, dots, guide, got: s.got?.told ? t - s.got.back : null, hidden: behind(rocks, it.X), lamp: s.lamp && lit(s.lamp, it.tau), lamps: Boolean(s.lamp), wary: s.wary, chased: this.#missiles.some((m) => m.ship === s && m.seen(t)),
        now: s.line.at(t).X, met: aim.met, aim: aim.X, lead: angle(it.X, aim.X), comes: aim.met <= s.out, goes: s.gone - t,
      });
    }
    const pulses = this.#pulses.filter((p) => p.end && t < p.dim + 0.4 * pace).map(({ t: from, way, legs, end, dim, got, told }) => ({ t: from, way, legs, end, dim, got, told }));
    const missiles = this.#missiles.flatMap((m) => {
      const now = m.seen(t);
      if (!now) return [];
      const back = Array.from({ length: 12 }, (_, i) => m.seen(t - 0.25 * i)?.X).filter(Boolean);
      return [{ X: now.X, trail: back, left: 1 - (now.t - m.from) / LASTS, hidden: behind(rocks, now.X) }];
    });
    const open = ships.filter((s) => s.got === null);
    return {
      many: true, t, ships, pulses, missiles, armed: this.armed, arms: Boolean(level.missiles), loaded: !this.over && this.stored() >= COSTS, mirrors: Boolean(level.mirrors), rocks, pace, playing: this.playing, over: Boolean(this.over), since: this.over ? (t - this.over.t) / pace : 0, won: Boolean(this.over?.won), goals: this.over?.goals ?? null, name: level.name, idea: level.idea, endless: Boolean(level.endless),
      points: this.points, hits: this.hits, sent: this.sent, lost: this.lost, missed: this.missed, chain: this.chain, longest: this.longest, flashes: this.flashes, doubles: this.doubles, corners: this.corners, caught: this.caught, farthest: this.far,
      lives: this.lives, count: this.count, stored: this.stored(), ready: this.ready, made: this.made, marks: this.marks.filter((m) => t - m.t < 2.5 * pace), focus: open.toSorted((a, b) => a.goes - b.goes)[0] ?? null,
    };
  }
  #spot(ship, t) { return ship.line.at(ship.line.send(t, O)).X; }
}
