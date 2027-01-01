// The frames that a traveller can be given, labs/parts/frames.js: the maps against SRKit's own boost, radar and light, the textbook and the oracle, and the twin paradox drawn in them.
//
//     node --test labs/tests/frames.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { $, parse, run as pass, settle } from "./page.mjs";
import { mount, run } from "../index.js";
import { asLink } from "../kit/advanced.js";
import { controls } from "../kit/controls.js";
import { settle as settled } from "../kit/define.js";
import { read } from "../kit/given.js";
import { randomFrom } from "../kit/run.js";
import { themeOf } from "../kit/style.js";
import { Units } from "../kit/units.js";
import { component } from "../texcast.js";
import { CHARTS, along, byRadar, folds, nows, parts, pieces, pings, place, rideOf, screens, selecting, state, states, until } from "../parts/frames.js";
import { changes, direction, engine, pulling, tag } from "../parts/engine.js";
import { SCALES, scaled } from "../parts/scales.js";
import SR from "../srkit.js";
import twins, { homeMarks, layout, moment, onShip, radarOf, shades, ticks, trip } from "../twins.js";

const near = (a, b, by = 1e-9, what = "") => assert.ok(Math.abs(a - b) <= by * Math.max(1, Math.abs(b)), `${what} ${a}, not ${b}`);
const all = (a, b, by, what) => a.forEach((v, i) => near(v, b[i], by, what));
const TRIPS = [
  { way: "sharp", distance: 4, speed: 0.8 }, { way: "sharp", distance: 12, speed: 0.1 }, { way: "sharp", distance: 2, speed: 0.95 },
  { way: "burn", distance: 4.2, speed: 0.95, pull: 1 }, { way: "burn", distance: 3, speed: 0.6, pull: 6 }, { way: "burn", distance: 12, speed: 0.95, pull: 0.5 },
  { way: "always", distance: 4, pull: 1 }, { way: "always", distance: 12, pull: 6 },
];
/** Events all round a trip, home's side and beyond the star, and before and after it. */
const events = ({ T }, distance, n = 1500) => {
  const r = randomFrom(7);
  return Array.from({ length: n }, () => [T * (1.8 * r() - 0.4), distance * (3.4 * r() - 1.2)]);
};
const signed = ({ V, phi }) => (V[0] < 0 ? -Math.abs(phi) : Math.abs(phi));
const each = (f) => {
  for (const p of TRIPS) {
    const it = trip(p);
    try { f(it, p, JSON.stringify(p)); }
    finally { for (const line of [it.ship, it.home, it.whole]) line.free(); }
  }
};
const leaps = (list) => list.filter((p) => p.to !== undefined).map((p) => p.tau);

test("the traveller's own line, and both pings of any event, are SRKit's", () => each((it, p, what) => {
  for (let i = -5; i <= 105; i++) {
    const tau = (it.tau * i) / 100 + 1e-7;
    const [a, b] = [it.whole.atTau(tau), state(it.pieces, tau)];
    all([b.t, b.x, b.phi], [a.t, a.X[0], signed(a)], 1e-9, `${what} at ${tau}`);
  }
  for (const e of events(it, p.distance)) {
    const a = it.whole.radar(e[0], [e[1], 0, 0]);
    const b = pings(it.pieces, e);
    all([b.sent, b.back], [a.tauSend, a.tauRecv], 1e-9, `${what}, ${e}`);
    all(byRadar(it.pieces, ...place("radar", it.pieces, null, e)), e, 1e-9, `${what}: there and back by radar`);
  }
}));

test("an event is at one time with the traveller on each of its nows, by SRKit's boost, and on one or three of them", () => each((it, p, what) => {
  const jumps = leaps(it.pieces);
  let most = 0;
  for (const e of events(it, p.distance)) {
    const found = nows(it.pieces, e);
    most = Math.max(most, found.length);
    assert.equal(found.length % 2, 1, `${what}, ${e}: ${found.length}`);
    assert.equal(found.filter(({ back }) => back).length, (found.length - 1) / 2, "every second time through they go backwards");
    for (const { tau, x } of found) {
      if (jumps.some((j) => Math.abs(j - tau) < 1e-9)) { // in a leap: as far away as the interval says, at that one moment
        const s = state(it.pieces, tau);
        near(x * x, (e[1] - s.x) ** 2 - (e[0] - s.t) ** 2, 1e-9, what);
        continue;
      }
      const s = it.whole.atTau(tau);
      const seen = SR.optics.boost([signed(s), 0, 0], e[0] - s.t, [e[1] - s.X[0], 0, 0]);
      all([seen.t, seen.X[0]], [0, x], 1e-8, `${what}, ${e}`);
    }
  }
  assert.equal(most, 3, `${what}: past the star the nows cross`);
}));

test("home, the star, the ship and the light between them are on one now each, so what the lab draws has one place", () => each((it, p, what) => {
  for (let i = 1; i < 60; i++) {
    const t = (it.T * i) / 60;
    for (const x of [0, p.distance, it.ship.at(t).X[0] * 0.5]) {
      const [one, ...more] = nows(it.pieces, [t, x]);
      for (const other of more) all([other.tau, other.x], [one.tau, one.x], 1e-7, `${what}: ${t}, ${x}`); // where two pieces meet both have it, at one place
    }
  }
}));

test("nows: the years that go by at home in the turn are 2 v x in a turn at once, and the oracle's with an engine", () => {
  const it = trip({ way: "sharp", distance: 4, speed: 0.8 });
  near(it.swing.home[1] - it.swing.home[0], 6.4);
  const moment = { tau: 3 };
  for (const t of [1.81, 3, 5, 8.19]) near(place("nows", it.pieces, moment, [t, 0])[0], 3, 1e-9, "all of them at one time aboard");
  near(place("nows", it.pieces, moment, [1.8, 0])[1], -4 * 0.6, 1e-9, "home is L/γ away before the turn");
  near(place("nows", it.pieces, moment, [5, 0])[1], -4, 1e-9, "and L half way through it");
  near(it.swing.cross, 0);
  // SR-155 in units of 20 m, as in oracle.test.mjs
  const rows = new Map(readFileSync(new URL("../../oracle/oracle.csv", import.meta.url), "utf8").trim().split("\n").slice(1).map((line) => [line.split(",")[0], line.split(",")]));
  const oracle = (id, value) => assert.ok(Math.abs(value / rows.get(id).at(-3) - 1) <= rows.get(id).at(-1), `${id}: ${value}`);
  const track = trip({ way: "burn", distance: 6, speed: 0.8, pull: 20 / 15 / SR.units.G_PER_YEAR });
  oracle("SR-155", track.swing.home[1] - track.swing.home[0]);
  near(track.swing.cross, 15 / 20, 1e-9, "they cross c²/g behind the one who pulls");
  // SR-100: a hundred thousand light-years at 1 g, seen from the middle of the way. Home's event that is seen there is 5.26 light-years away by radar.
  const { pieces: way } = SR.plan.line({ t: 0, tau: 0, X: [0, 0, 0] }, [1e5, 0, 0], SR.units.G_PER_YEAR);
  const far = pieces(way.map(({ g }) => g), { before: 0, after: 0 });
  const flip = state(far, way[0].dtau);
  oracle("SR-100", -place("radar", far, flip, [flip.t - flip.x, 0])[1]);
});

test("radar: home's ten years in the textbook's trip are 1, 8 and 1, in 5/3, 8/3 and 5/3 years aboard, and it stands still for the 8", () => {
  const it = trip({ way: "sharp", distance: 4, speed: 0.8 });
  for (const [t, time, away] of [[1, 5 / 3, 4 / 3], [5, 3, 4 / 3], [9, 13 / 3, 4 / 3], [10, 6, 0]]) {
    all(place("radar", it.pieces, null, [t, 0]), [time, -away], 1e-9, `home's year ${t}`);
    const { now, away: far } = radarOf(it, time - 1e-12);
    all([now, far], [t, away], 1e-9, "SRKit's own radar");
  }
});

test("radar: nothing leaps or comes twice, and light goes at 45 degrees, on the way from home's frame as well", () => each((it, p, what) => {
  const area = { top: 0, bottom: 500, wide: 800, start: () => 0 };
  const outline = [[[0, 0], [it.T, 0]], [[0, 0], [it.turn, p.distance]]];
  for (const ride of [0, 0.3, 0.8, 1]) {
    const at = screens({ pieces: it.pieces, now: state(it.pieces, it.tau * 0.6), chart: "radar", ride, outline, area });
    for (const e of events(it, p.distance, 60)) {
      const [x, y] = at(e);
      for (const way of [1, -1]) {
        const by = it.T * 0.07;
        const [x1, y1] = at([e[0] + by, e[1] + way * by]);
        assert.ok(y1 < y && Math.abs((x1 - x) * way - (y - y1)) < 1e-6 * 500, `${what}, ${ride}: ${x1 - x}, ${y - y1}`);
      }
    }
  }
}));

test("rest: each picture on the way is SRKit's boost by a part of the rapidity", () => each((it, p, what) => {
  for (const share of [0, 0.4, 1]) {
    for (const tau of [0.2, 0.45, 0.7].map((s) => s * it.tau)) {
      const now = state(it.pieces, tau);
      for (const e of events(it, p.distance, 40)) {
        const { t, X } = SR.optics.boost([share * now.phi, 0, 0], e[0] - now.t, [e[1] - now.x, 0, 0]);
        all(place("rest", it.pieces, now, e, share), [t + share * now.tau + (1 - share) * now.t, X[0] + (1 - share) * now.x], 1e-9, what);
      }
    }
  }
}));

test("seen: an event is as far as its light took in the ship's frame when it came in, and home leaps by D² at a turn at once", () => {
  each((it, p, what) => {
    const now = state(it.pieces, it.tau * 0.8);
    for (const e of events(it, p.distance, 300)) {
      const r = it.whole.recv(e[0], [e[1], 0, 0]);
      if (r > now.t - 1e-6) continue;
      const s = it.whole.at(r);
      const phi = Math.atanh(s.V[0]);
      const old = SR.optics.boost([phi, 0, 0], e[0] - r, [e[1] - s.X[0], 0, 0]);
      const [time, x] = place("seen", it.pieces, now, e);
      if (Math.abs(phi - state(it.pieces, s.tau).phi) > 1e-6) continue; // at the leap itself
      all([time, x], [s.tau + old.t, old.X[0]], 1e-7, `${what}, ${e}`);
    }
  });
  const it = trip({ way: "sharp", distance: 4, speed: 0.8 });
  const now = state(it.pieces, 5);
  near(place("seen", it.pieces, now, [1 - 1e-9, 0])[1], -4 / 3, 1e-6);
  near(place("seen", it.pieces, now, [1 + 1e-9, 0])[1], -12, 1e-6);
  const at = Object.assign(([t, x]) => place("seen", it.pieces, now, [t, x]), { bends: { charts: ["seen"], steps: states(it.pieces) } });
  const line = along([0, 0], [10, 0], at);
  assert.deepEqual(parts(line, line.map(at).map(([t, x]) => [20 * x, 20 * t])).map(({ gap }) => Boolean(gap)), [false, true, false], "home's line is torn once");
});

test("a turn at once is what harder and harder pulls come to, in every frame", () => {
  const sharp = trip({ way: "sharp", distance: 4, speed: 0.8 });
  const off = (pull) => {
    const hard = trip({ way: "burn", distance: 4, speed: 0.8, pull });
    return Math.max(...["nows", "radar"].flatMap((chart) => [0.5, 3, 5, 7, 9.5].map((t) => {
      const [a, b] = [sharp, hard].map((it) => place(chart, it.pieces, null, [(t / 10) * it.T, 0]));
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    })));
  };
  const [a, b, c] = [30, 300, 3000].map(off);
  assert.ok(a < 0.3 && b < a / 5 && c < b / 5, `${a}, ${b}, ${c}`);
});

test("in home's frame every choice gives the same picture, and in all of them it stays in its place", () => each((it, p, what) => {
  const area = { top: 20, bottom: 500, wide: 700, start: () => 30 };
  const outline = [[[0, 0], [it.T, 0]], [[0, 0], [it.turn, p.distance]], [[it.turn, p.distance], [it.T, 0]]];
  for (const [chart] of CHARTS) {
    for (const ride of [0, 0.35, 1]) {
      for (const share of [0.02, 0.3, 0.5, 0.52, 0.97]) {
        const at = screens({ pieces: it.pieces, now: state(it.pieces, share * it.tau), chart, ride, outline, area });
        if (!ride) all(at([it.turn, p.distance]), [30 + at.scale * p.distance, 500 - at.scale * it.turn], 1e-9, what);
        for (const [a, b] of outline) for (const [x, y] of along(a, b, at).map(at)) {
          assert.ok(x > 29 && x < 731 && y > 19 && y < 501, `${what}, ${chart}, ${ride}, ${share}: ${x}, ${y}`);
        }
      }
    }
  }
}));

test("a drawn curve stays within a fifth of a point of the true one, in every frame and on the way to it", () => each((it, p, what) => {
  const area = { top: 20, bottom: 900, wide: 900, start: () => 30 };
  const outline = [[[0, 0], [it.T, 0]], [[0, 0], [it.turn, p.distance]], [[it.turn, p.distance], [it.T, 0]]];
  const light = [2, Math.ceil(it.fromHome.length / 2)].map((n) => it.fromHome[n - 1]).filter(Boolean).map((f) => [[f.n, 0], [f.t, f.X[0]]]);
  for (const [chart] of CHARTS) for (const ride of [0.5, 1]) for (const share of [0.3, 0.52, 0.9]) {
    const at = screens({ pieces: it.pieces, now: state(it.pieces, share * it.tau), chart, ride, outline, area });
    for (const [a, b] of [outline[0], ...light]) {
      const line = along(a, b, at);
      for (let i = 1; i < line.length; i++) {
        const [e, f] = [line[i - 1], line[i]];
        if (Math.hypot(f[0] - e[0], f[1] - e[1]) < 1e-5) continue; // the tear in what it sees
        const [q, r] = [e, f].map(at);
        const long = Math.hypot(r[0] - q[0], r[1] - q[1]);
        for (const s of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          const m = at([0, 1].map((k) => e[k] + s * (f[k] - e[k])));
          const off = long < 1e-9 ? 0 : Math.abs((r[0] - q[0]) * (m[1] - q[1]) - (r[1] - q[1]) * (m[0] - q[0])) / long;
          assert.ok(off < 0.2, `${what}, ${chart}, ${ride}, ${share}: ${off} at ${e}`);
        }
      }
    }
  }
}));

test("what is drawn has the corners that its frame has and no others: none by radar with an engine, and one at each flip by the nows", () => {
  const area = { top: 20, bottom: 900, wide: 900, start: () => 30 };
  const corners = (p, chart, [a, b]) => {
    const it = trip(p);
    const at = screens({ pieces: it.pieces, now: state(it.pieces, it.tau * 0.6), chart, ride: 1, outline: [[[0, 0], [it.T, 0]]], area });
    const line = along(a, b(it), at);
    const drawn = line.map(at);
    return line.flatMap((e, i) => {
      if (!i || i === line.length - 1) return [];
      const [[x, y], [x0, y0], [x1, y1]] = [drawn[i], drawn[i - 1], drawn[i + 1]];
      const [ax, ay, bx, by] = [x - x0, y - y0, x1 - x, y1 - y];
      if (Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)) < 0.3) return [];
      const turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * (180 / Math.PI);
      return turn > 5 ? [e[0]] : [];
    });
  };
  const home = [[0, 0], ({ T }) => [T, 0]];
  const star = [[0, 4], ({ T }) => [T, 4]];
  for (const p of [{ way: "always", distance: 4, pull: 1 }, { way: "always", distance: 4, pull: 3 }, { way: "burn", distance: 4, speed: 0.8, pull: 2 }]) {
    for (const line of [home, star]) assert.deepEqual(corners(p, "radar", line), [], JSON.stringify(p));
  }
  const p = { way: "always", distance: 4, pull: 1 };
  const at = corners(p, "nows", home);
  assert.equal(at.length, 2);
  all(at, trip(p).swing.home, 1e-9, "home's years by the ship's now at each flip");
});

test("the light between home and the ship is that of SRKit's exact clock, settled in whole picoseconds over the whole trip", () => {
  const clock = SR.time.clock({ bits: 768, ticksPerSecond: 1e12, gridPerMetre: 1e6 });
  const [YEAR, LIGHT] = [31557600n, 299792458n];
  const it = trip({ way: "always", distance: 4, pull: 1 });
  const START = 10n ** 30n;
  const whole = (v, by) => (BigInt(Math.round(v * 2 ** 50)) * by) >> 50n;
  const years = (ticks) => Number(((ticks - START) << 60n) / (YEAR * 10n ** 12n)) / 2 ** 60;
  for (let i = 1; i < 400; i++) {
    const tau = (it.tau * i) / 400;
    const { t, x } = state(it.pieces, tau);
    const [sent, far] = [START + whole(t, YEAR * 10n ** 12n), whole(x, LIGHT * YEAR * 10n ** 6n)];
    const there = clock.firstArrival(sent, [-far, 0n, 0n]);
    assert.ok(clock.arrived(sent, there, [-far, 0n, 0n]) && !clock.arrived(sent, there - 1n, [-far, 0n, 0n]), "the first tick");
    near(pings(it.pieces, [years(there), 0]).sent, tau, 1e-13, "the ship's ping as home gets it");
    near(pings(it.pieces, [years(2n * sent - there), 0]).back, tau, 1e-13, "home's flash as the ship gets it");
  }
});

test("nows: home's corner where the pull starts is the jump from v to v(1 + gX), and not rounding", () => {
  const it = trip({ way: "burn", distance: 6.2, speed: 0.8, pull: 2 });
  const [a, b] = it.swing.ends;
  const g = 1 / it.swing.cross;
  const far = (tau) => moment(it, tau).away; // home from the ship, from SRKit's worldline: x / γ
  const rate = (from, by) => (far(from + by) - far(from)) / by;
  near(rate(a.tau, -1e-6), 0.8, 1e-5);
  near(rate(a.tau, 1e-6), 0.8 * (1 + g * far(a.tau)), 1e-4);
  const middle = (a.tau + b.tau) / 2;
  for (let i = 0; i <= 200; i++) {
    const tau = a.tau + ((b.tau - a.tau) * i) / 200;
    const X = (6.2 + 1 / g) / Math.cosh(g * (tau - middle)) - 1 / g; // home from the ship, as the turn has it in closed form
    const s = state(it.pieces, tau);
    all(place("nows", it.pieces, null, [s.t - s.x * Math.tanh(s.phi), 0]), [tau, -X], 1e-12);
  }
});

/** How fast the time of an event by the traveller's nows goes with their own clock, which is 1 + gX: by SRKit's boosts of two moments close together, with nothing of the lab's. */
const pace = (it, tau, X, d = 1e-5) => {
  const [a, b, c] = [tau, tau - d, tau + d].map((s) => it.whole.atTau(s));
  const on = SR.optics.boost([-signed(a), 0, 0], 0, [X, 0, 0]);
  const e = [a.t + on.t, a.X[0] + on.X[0]];
  const late = (s) => SR.optics.boost([signed(s), 0, 0], e[0] - s.t, [e[1] - s.X[0], 0, 0]).t; // how long after that moment the event is, by its now
  return (late(b) - late(c)) / (2 * d);
};
test("folds: the nows run backwards in them and nowhere else, on home's side as well, by the sign of 1 + gX from SRKit's boosts", () => each((it, p, what) => {
  const list = folds(it.pieces);
  const sides = list.map(({ side }) => side);
  assert.deepEqual(sides, [-1, 1, -1], `${what}: home's side as it leaves, past the star in the turn, home's side as it stops`);
  if (p.way === "sharp") return assert.ok(list.every(({ cross }) => cross === 0), what);
  const G = p.pull * SR.units.G_PER_YEAR;
  const of = (tau) => list.find(({ states: s }) => tau > s[0].tau && tau < s.at(-1).tau);
  const count = { in: 0, out: 0 };
  const even = (from, to, n) => Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 0.5)) / n);
  for (const tau of [...even(0, it.tau, 47), ...list.flatMap(({ states: s }) => even(s[0].tau, s.at(-1).tau, 9))]) {
    if (it.pieces.some((q) => Math.abs(q.tau - tau) < 1e-3)) continue;
    const fold = of(tau);
    for (let X = -8.03; X < 8; X += 0.37) {
      const rate = pace(it, tau, X);
      if (Math.abs(rate) < 1e-3) continue;
      const back = !!fold && X * fold.side > fold.cross;
      count[back ? "in" : "out"]++;
      assert.equal(rate < 0, back, `${what}: ${rate} at ${X} light-years, ${tau} aboard`);
      near(rate, fold ? 1 - fold.side * G * X : 1, 1e-4, what);
    }
  }
  assert.ok(count.in > 200 && count.out > 200, JSON.stringify(count));
}));
test("folds: what the lab draws is never in one, home least of all", () => each((it, p, what) => {
  for (const { side, cross, states: s } of folds(it.pieces)) {
    for (const { t, x, phi } of s) {
      for (const place of [0, p.distance]) assert.ok(side * ((place - x) / Math.cosh(phi)) <= cross + 1e-9, `${what}: ${place} at ${t}`);
    }
  }
}));
test("twins: the picture shades every place where the nows go back, from where they cross to the edge of the picture", () => each((it, p, what) => {
  const params = { ...p, frame: "ship", chart: "nows" };
  const now = state(it.pieces, it.tau * 0.6);
  const { at, clocks } = layout({ frame: { total: { home: it.T, ship: it.tau, turn: it.turn }, pieces: it.pieces, ...now }, params, w: 900, h: 560, room: 0 });
  const edges = [0, clocks];
  const shown = shades(it.pieces, at, edges);
  const [x0] = at([now.t, now.x]);
  const year = at.spot([0, 0], [0, 1])[0] - at.spot([0, 0], [0, 0])[0]; // a light-year of the picture
  for (const { side, cross, states: s } of folds(it.pieces)) {
    const one = shown.find(({ near: [[, y]] }) => Math.abs(y - at.spot([0, 0], [s[0].tau, 0])[1]) < 1e-6);
    const edge = edges[side > 0 ? 1 : 0];
    if (side * (edge - x0) <= cross * year) { assert.equal(one, undefined, what); continue; }
    assert.equal(one.side, side);
    for (const [x] of one.near) near(x, x0 + side * cross * year, 1e-9, what);
    for (const [x] of one.far) near(x, edge, 1e-9, what);
    near(one.near.at(-1)[1], at.spot([0, 0], [s.at(-1).tau, 0])[1], 1e-9, what);
  }
}));

test("engine: the pull is how fast SRKit's ship gains rapidity by its own clock, and it changes where the lab says and not at the star", () => each((it, p, what) => {
  const list = engine(it.pieces);
  const turns = changes(list);
  const coasts = it.peak > (p.speed ?? 2) - 1e-9; // 4.2 light-years are too short to get to 0.95 c at 1 g
  assert.deepEqual(turns.map(({ does }) => does), p.way === "sharp" ? [] : coasts ? ["stops", "starts", "stops", "starts"] : ["flips", "flips"], what);
  const star = it.ship.tau(it.turn);
  assert.ok(turns.every(({ tau }) => Math.abs(tau - star) > 0.05), what);
  near(list[0].from, 0, 1e-12, what);
  near(list.at(-1).to, it.tau, 1e-9, what);
  for (let i = 0; i < 300; i++) {
    const [tau, d] = [(it.tau * (i + 0.5)) / 300, 1e-4];
    if ([star, ...turns.map((q) => q.tau)].some((q) => p.way === "sharp" && Math.abs(q - tau) < 2 * d) || turns.some((q) => Math.abs(q.tau - tau) < 2 * d)) continue;
    const [a, b] = [tau - d, tau + d].map((s) => signed(it.whole.atTau(s)));
    near(pulling(list, tau), (b - a) / (2 * d), 1e-6, `${what} at ${tau}`);
  }
  if (p.way !== "sharp") for (const s of [star - 0.01, star + 0.01]) near(pulling(list, s), -p.pull * SR.units.G_PER_YEAR, 1e-9, "the same pull towards home on both sides of the star");
  assert.equal(pulling(list, -1) + pulling(list, it.tau + 1), 0);
}));
test("until: what lies below the now of a diagram, up to where a line first goes above it", () => {
  assert.deepEqual(until([[0, 10], [10, 0]], 4), [[0, 10], [6, 4]]);
  assert.deepEqual(until([[0, 3], [10, 0]], 4), []);
  assert.deepEqual(until([[0, 10], [10, 8]], 4), [[0, 10], [10, 8]]);
});

// --- the lab ---------------------------------------------------------------------------------------------------------------------

const open = async (params = {}, more = {}) => {
  parse('<body><div id="a"></div></body>');
  const view = mount($("a"), "twins", { seed: 1, play: false, params, ...more });
  settle([$("a")]);
  await pass(2);
  const { canvas } = view.main;
  const press = (x, y) => {
    const at = { pointerId: 1, pointerType: "mouse", button: 0, clientX: x, clientY: y };
    canvas.fire("pointerdown", at);
    canvas.fire("pointerup", at);
  };
  return { view, canvas, press };
};
const withMotion = async (motion, f) => {
  const was = Object.getOwnPropertyDescriptor(document, "documentElement");
  Object.defineProperty(document, "documentElement", { configurable: true, value: { dataset: { motion } } });
  try { await f(); }
  finally {
    if (was) Object.defineProperty(document, "documentElement", was);
    else delete document.documentElement;
  }
};

test("twins: the key F goes over to the ship's frame and back, and the star is for hands in home's only", async () => {
  const { view, canvas } = await open();
  const star = () => {
    const words = [];
    const c = new Proxy({}, { get: (_, k) => ({ measureText: (text) => ({ width: 6 * text.length }), fillText: (text) => words.push(text) })[k] ?? (() => {}), set: () => true });
    twins.pictures.stage.still(c, { ...view.shown, params: view.params, w: 800, h: 500, theme: themeOf("dark"), keep: {}, hands: true, room: 0, head: 0, ratio: 1 });
    return words.includes("star: drag me");
  };
  assert.ok(star());
  canvas.fire("keydown", { key: "f" });
  await pass(1);
  assert.equal(view.params.frame, "ship");
  assert.ok(!star());
  canvas.fire("keydown", { key: "F" });
  assert.equal(view.params.frame, "home");
  view.destroy();
});

test("the ship goes where it is dragged along its line, in every frame, and plays on if it did before", async () => {
  for (const frame of ["home", "ship"]) for (const chart of ["radar", "nows"]) {
    const it = run("twins", { frame, chart }, { seed: 1 });
    it.seek(1.5);
    const shown = { frame: it.frame, params: it.params, t: it.t, w: 800, h: 500, room: 0, head: 0, keep: {}, hands: true };
    const { at } = layout(shown);
    const point = (tau) => { const s = state(it.frame.pieces, tau); const [x, y] = at([s.t, s.x]); return { x, y }; };
    const pull = onShip(point(1.5), shown);
    for (const tau of [0, 0.4, 2, 3.4, 5, 6.9]) near(pull(point(tau)), tau, 2e-3, `${frame}, ${chart}`);
    near(onShip(point(5), shown)(point(5)), 5, 2e-3, "a press on its way takes it there");
    assert.equal(onShip({ x: 790, y: 20 }, shown), null);
  }
  for (const chart of ["rest", "seen"]) {
    const it = run("twins", { frame: "ship", chart }, { seed: 1 });
    it.seek(3);
    const shown = { frame: it.frame, params: it.params, t: it.t, w: 800, h: 500, room: 0, head: 0, keep: {}, hands: true };
    const s = state(it.frame.pieces, 3);
    const [x, y] = layout(shown).at([s.t, s.x]);
    const pull = onShip({ x, y }, shown);
    near(pull({ x, y }), 3);
    assert.ok(pull({ x, y: y - 50 }) > 3.5 && pull({ x, y: y + 2000 }) === 0 && pull({ x, y: y - 2000 }) === it.frame.total.ship);
  }
  // And by the kit's own hand, on a lab that plays.
  const { view, canvas } = await open({}, { play: true });
  await pass(4);
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const { at } = layout({ ...view.shown, params: view.params, w, h, room: view.main.room, head: 0, keep: {} });
  const spot = (tau) => { const s = state(view.shown.frame.pieces, tau); const [clientX, clientY] = at([s.t, s.x]); return { pointerId: 1, pointerType: "mouse", button: 0, clientX, clientY }; };
  assert.ok(view.playing);
  canvas.fire("pointerdown", spot(view.shown.frame.tau));
  canvas.fire("pointermove", spot(3));
  await pass(6);
  near(view.t, 3, 0.02, "it stays with the hand");
  canvas.fire("pointerup", spot(3));
  await pass(10);
  assert.ok(view.playing && view.t > 3.01, `and plays on from there: ${view.t}`);
  view.pause();
  canvas.fire("pointerdown", spot(view.t));
  canvas.fire("pointermove", spot(1));
  canvas.fire("pointerup", spot(1));
  await pass(10);
  assert.ok(!view.playing, "and stands still if it did before");
  near(view.t, 1, 0.02);
  view.destroy();
});

test("the selector: a press on a name picks that frame, and one beside them picks none", () => {
  const hand = selecting(() => ({ x: 400, y: 480, wide: 130, size: 12 }));
  const picked = (x, y) => { let set = null; hand.down({ x, y }, { keep: {}, params: {} }, { set: (it) => { set = it.frame; } }); return set; };
  assert.deepEqual([[300, 480], [500, 485], [260, 480], [540, 480], [400, 440]].map((at) => picked(...at)), ["home", "ship", null, null, null]);
  assert.deepEqual([{}, { frame: "home" }, { frame: "ship" }, { frame: "ship", ride: 0.4 }].map(rideOf), [0, 0, 1, 0.4]);
});

test("twins: every frame draws at every moment, in any size, with no number missing", () => {
  const theme = themeOf("light");
  for (const way of ["always", "burn", "sharp"]) for (const [chart] of CHARTS) for (const ride of [0, 0.5, 1]) for (const show of ["both", "none"]) {
    const it = run("twins", { way, chart, show, flashes: show === "both" ? "both" : "ship" }, { seed: 1 });
    for (const share of [0, 0.3, 0.5, 0.8, 1]) for (const [w, h] of [[320, 200], [900, 560]]) {
      it.seek(share * it.end);
      const bad = [];
      const note = (name) => (...rest) => void (rest.some((v) => typeof v === "number" && !Number.isFinite(v)) && bad.push([name, ...rest]));
      const c = new Proxy({}, { get: (_, k) => (k === "measureText" ? (text) => ({ width: 6 * text.length }) : k === "createLinearGradient" ? (...rest) => (note(k)(...rest), { addColorStop() {} }) : note(k)), set: () => true });
      twins.pictures.stage.still(c, { frame: it.frame, params: { ...it.params, ride }, t: it.t, w, h, theme, keep: {}, hands: false, room: 0, head: 0, ratio: 1 });
      assert.deepEqual(bad, [], `${way}, ${chart}, ${ride}, ${share}`);
    }
  }
});

test("twins: speed and pull are told with their directions, and the flips with their times", () => {
  const told = (params, time) => {
    const it = run("twins", params, { seed: 1 });
    it.seek(time);
    return Object.fromEntries(twins.tell(it.frame, it.params, new Units(twins).say).rows);
  };
  const [SPEED, PULL] = ["How fast the ship goes, by home's clocks", "Pull of its engine, as felt aboard"];
  const at = (params, time) => { const all = told(params, time); return [all[SPEED].replace(/[$\\,]/g, ""), all[PULL].replaceAll(",", "")]; };
  assert.deepEqual(at({}, 1), ["0.77c away from home", "1.0 g away from home"]);
  assert.deepEqual(at({}, 3), ["0.44c away from home", "1.0 g towards home"], "after the first flip it still goes away");
  assert.deepEqual(at({}, 4), ["0.51c towards home", "1.0 g towards home"]);
  assert.deepEqual(at({}, 6), ["0.74c towards home", "1.0 g away from home"]);
  assert.equal(told({}, 1)["The engine flips, by the ship's clock"], "1.73 years, 5.19 years");
  assert.deepEqual(at({ way: "burn", speed: 0.8, pull: 2 }, 2), ["0.80c away from home", "none it coasts"]);
  assert.deepEqual(at({ way: "sharp", speed: 0.8 }, 4), ["0.80c towards home", "none but for the turn at once"]);
  assert.equal(direction(0, "neither"), "neither");
});
const SCALED = [{ scale: "log" }, { scale: "log45" }, { scale: "penrose" }, { scale: "tanh", core: 3 }, { scale: "mixed", across: "atan", upwards: "log" }, { scale: "mixed", across: "log", upwards: "lin", core: 0.2 }];
test("scales: there and back, as they are near the ship, and light at 45 degrees on those that say so", () => {
  assert.equal(scaled({ scale: "lin" }), null);
  assert.equal(scaled({ scale: "mixed", across: "lin", upwards: "lin" }), null);
  const r = randomFrom(3);
  for (const params of SCALED) {
    const warp = scaled(params);
    const what = JSON.stringify(params);
    for (let i = 0; i < 400; i++) {
      const centre = [6 * r() - 3, 6 * r() - 3];
      const e = centre.map((v) => v + (r() - 0.5) * 10 * warp.core);
      const p = warp.put(e, centre);
      all(warp.back(p, centre), e, 1e-7, what);
      p.forEach((v, k) => assert.ok(Math.abs(v - centre[k]) < warp.ends[k], what));
      const near0 = centre.map((v) => v + (r() - 0.5) * 1e-3 * warp.core);
      all(warp.put(near0, centre), near0, 1e-9, `${what}: near the ship`);
      const d = (r() - 0.5) * 20; // along a ray of light either way
      for (const way of [1, -1]) {
        const q = warp.put([e[0] + d, e[1] + way * d], centre);
        if (warp.light) near(q[0] - p[0], way * (q[1] - p[1]), 1e-9, what);
      }
    }
    assert.equal(warp.light, ["log45", "penrose", "tanh"].includes(params.scale));
  }
  assert.ok(!scaled({ scale: "penrose" }).back([2, 0], [0, 0]).every(Number.isFinite), "nothing is outside of the diamond");
});
test("scales: the whole trip stays in the picture at every moment, and every drawn line is within a fifth of a point of the true one", () => {
  for (const params of [{}, ...SCALED]) for (const [chart] of CHARTS) for (const frame of ["home", "ship"]) for (const way of ["always", "sharp"]) {
    const it = run("twins", { ...params, chart, frame, way }, { seed: 1 });
    for (const share of [0.05, 0.3, 0.55, 0.9]) {
      it.seek(share * it.end);
      const { at, low, clocks } = layout({ frame: it.frame, params: it.params, w: 900, h: 560, room: 0 });
      const what = `${JSON.stringify(params)}, ${chart}, ${frame}, ${way}, ${share}`;
      const { total, t, x } = it.frame;
      for (const line of [[[0, 0], [total.home, 0]], [[t, x], [it.frame.seen, 0]], [[0, 4], [total.home, 4]]]) {
        const points = along(...line, at).map(at);
        if (line[1][1] === 0) for (const [px, py] of points) assert.ok(px > -2 && px < clocks && py > -2 && py < low + 2, `${what}: ${px}, ${py}`);
        if (chart === "seen" && frame === "ship") continue; // it tears, which has a test of its own
        for (let i = 1; i < 60; i++) {
          const e = [0, 1].map((k) => line[0][k] + (i / 60) * (line[1][k] - line[0][k]));
          const [px, py] = at(e);
          const off = Math.min(...points.slice(1).map(([bx, by], j) => {
            const [ax, ay] = points[j];
            const [dx, dy] = [bx - ax, by - ay];
            const f = Math.min(Math.max(((px - ax) * dx + (py - ay) * dy) / Math.max(dx * dx + dy * dy, 1e-12), 0), 1);
            return Math.hypot(ax + f * dx - px, ay + f * dy - py);
          }));
          assert.ok(off < 0.25, `${what}: ${off} off at ${e}`);
        }
      }
    }
  }
});
test("scales: whoever's frame it is keeps a straight upright line on every scale, in the middle of the diamond, and light stays at 45 degrees where it should", () => {
  for (const params of SCALED) for (const way of ["always", "sharp"]) for (const [frame, chart] of [["home", "radar"], ["ship", "nows"], ["ship", "radar"], ["ship", "rest"]]) {
    const it = run("twins", { ...params, frame, chart, way }, { seed: 1 });
    for (const share of [0.07, 0.4, 0.55, 0.9]) {
      it.seek(share * it.end);
      const { total, pieces: list, tau, t, x } = it.frame;
      const { at } = layout({ frame: it.frame, params: it.params, w: 900, h: 560, room: 0 });
      const what = `${JSON.stringify(params)}, ${way}, ${frame}, ${chart}, ${share}`;
      const ship = (n) => { const s = state(list, n); return at([s.t, s.x]); };
      if (frame === "home") for (const n of [-50, 0, 1, 3, 7, total.home, 90]) near(at([n, 0])[0], at.middle[0], 1e-6, what);
      else if (chart !== "rest") for (const n of [0, 1, 2.2, 4, total.ship]) near(ship(n)[0], at.middle[0], 1e-6, what);
      else {
        const [a, b] = [ship(tau - 1e-4), ship(tau + 1e-4)]; // where the ship is now its line is upright, and that is all
        assert.ok(Math.abs(b[0] - a[0]) < 1e-3 * Math.abs(b[1] - a[1]), what);
      }
      all(at(frame === "home" ? [t, 0] : [t, x]), at.middle, 1e-6, `${what}: the middle`);
      if (!scaled(params).light || chart === "nows") continue;
      for (const way of [1, -1]) {
        const [p, q] = [at([2, 1]), at([2.6, 1 + way * 0.6])];
        if (chart === "rest" || frame === "home") near(q[0] - p[0], way * (p[1] - q[1]), 1e-6, `${what}: light`);
      }
    }
  }
});
test("zoom: what is under the hand stays there, the ship stays in its place while it plays, and back at 1 all is as before", () => {
  const { hand } = twins.pictures.stage;
  for (const params of [{ frame: "ship", chart: "seen" }, { frame: "home" }, { frame: "ship", chart: "nows", scale: "log45" }]) {
    const it = run("twins", params, { seed: 1 });
    it.seek(0.6 * it.end);
    const state = { frame: it.frame, params: { ...it.params }, w: 900, h: 560, room: 0, keep: {} };
    const view = { set: (it) => Object.assign(state.params, it) };
    const first = layout(state).at;
    const point = { x: 300, y: 260 };
    for (const by of [1.5, 1.7, 0.8, 3]) {
      const held = layout(state).at.far([point.x, point.y]);
      hand.zoom({ ...point, by }, state, view);
      all(layout(state).at.near(held), [point.x, point.y], 1e-9, JSON.stringify(params));
    }
    near(state.params.zoom, 1.5 * 1.7 * 0.8 * 3, 1e-12);
    const places = [0.3, 0.6, 0.8].map((share) => { it.seek(share * it.end); const now = { ...state, frame: it.frame, keep: {}, params: { ...state.params, zoom: 50 } }; return layout(now).at([it.frame.t, it.frame.x]); });
    for (const p of places) assert.ok(Math.hypot(p[0] - places[0][0], p[1] - places[0][1]) < 12, "close up it hardly moves from the middle");
    hand.key("0", state, view);
    assert.equal(state.params.zoom, 1);
    all(layout(state).at([1, 0]), first([1, 0]), 1e-9);
  }
});
test("zoom: the wheel with Ctrl and two fingers, and the wheel alone is the page's", async () => {
  const { view, canvas } = await open({ frame: "ship", chart: "seen" });
  const wheel = (more) => { let kept = false; canvas.fire("wheel", { deltaY: -100, deltaMode: 0, clientX: 100, clientY: 75, preventDefault: () => (kept = true), ...more }); return kept; };
  assert.ok(!wheel({ ctrlKey: false }));
  assert.equal(view.params.zoom, 1);
  assert.ok(wheel({ ctrlKey: true }));
  near(view.params.zoom, Math.E, 0.1);
  const was = view.params.zoom;
  const finger = (type, pointerId, clientX, clientY) => canvas.fire(type, { pointerId, pointerType: "touch", button: 0, clientX, clientY });
  finger("pointerdown", 1, 60, 60);
  finger("pointerdown", 2, 120, 60);
  finger("pointermove", 1, 60, 61);
  finger("pointermove", 2, 180, 61);
  finger("pointerup", 1, 60, 61);
  finger("pointerup", 2, 180, 61);
  near(view.params.zoom, 2 * was, 0.1, "twice as far apart");
  const now = view.params.zoom;
  for (const [type, scale] of [["gesturestart", 1], ["gesturechange", 1.2], ["gesturechange", 1.5]]) canvas.fire(type, { scale, clientX: 100, clientY: 75, preventDefault() {} });
  near(view.params.zoom, 1.5 * now, 0.1, "a trackpad in Safari");
});
test("scales: every frame draws on every scale and enlarged, with no number missing", () => {
  const theme = themeOf("light");
  for (const params of [{ zoom: 4 }, { zoom: 50 }, ...SCALED, { scale: "penrose", zoom: 6 }]) for (const way of ["always", "sharp"]) for (const [chart] of CHARTS) for (const ride of [0, 0.5, 1]) {
    const it = run("twins", { way, chart, flashes: "both", ...params }, { seed: 1 });
    for (const share of [0, 0.4, 1]) {
      it.seek(share * it.end);
      const [w, h] = share === 1 ? [320, 200] : [900, 560];
      const bad = [];
      const note = (name) => (...rest) => void (rest.some((v) => typeof v === "number" && !Number.isFinite(v)) && bad.push([name, ...rest]));
      const c = new Proxy({}, { get: (_, k) => (k === "measureText" ? (text) => ({ width: 6 * text.length }) : k === "createLinearGradient" ? (...rest) => (note(k)(...rest), { addColorStop() {} }) : note(k)), set: () => true });
      for (const was of [null, { chart: "radar", warp: scaled({ scale: "log" }), share: 0.5 }]) twins.pictures.stage.still(c, { frame: it.frame, params: { ...it.params, ride }, was, t: it.t, w, h, theme, keep: {}, hands: true, room: 0, head: 0, ratio: 1 });
      assert.deepEqual(bad, [], `${JSON.stringify(params)}, ${way}, ${chart}, ${ride}, ${share}`);
    }
  }
  assert.deepEqual(Object.keys(SCALES), ["scale", "across", "upwards", "core"]);
});
test("twins: the triangles for the engine can be hidden, and the rings where it flips stay", () => {
  const theme = themeOf("light");
  const drawn = (params) => {
    const it = run("twins", params, { seed: 1 });
    it.seek(1);
    const seen = { fills: 0, rings: 0 };
    const kept = {};
    const c = new Proxy(kept, { get: (_, k) => ({ measureText: (text) => ({ width: 6 * text.length }), createLinearGradient: () => ({ addColorStop() {} }), fill: () => void (kept.fillStyle === theme.apart[1] && seen.fills++), stroke: () => void (kept.strokeStyle === theme.apart[1] && kept.lineWidth === 2 && seen.rings++) })[k] ?? kept[k] ?? (() => {}) });
    twins.pictures.stage.still(c, { frame: it.frame, params: it.params, t: it.t, w: 900, h: 560, theme, keep: {}, hands: false, room: 0, head: 0, ratio: 1 });
    return seen;
  };
  const [on, off] = [drawn({}), drawn({ thorns: "off" })];
  assert.ok(on.fills > 12, JSON.stringify(on));
  assert.deepEqual(off, { fills: 1, rings: 2 }, "the arrow beside the ship and the two flips are left");
  assert.equal(on.rings, 2);
  assert.ok(!["#a80d0e", "#364dc0"].includes(theme.apart[1]) && theme.apart[1] !== theme.apart[2]);
});
test("twins: home's line names the ship's now and what it sees, in the picture, off each other and off the line", () => {
  const c = { measureText: (text) => ({ width: 6.3 * text.length }) };
  const theme = themeOf("light");
  const texts = new Set();
  for (const way of ["always", "burn", "sharp"]) for (const [chart] of CHARTS) for (const frame of ["home", "ship"]) for (const [w, h] of [[340, 420], [690, 560], [1100, 600]]) {
    const it = run("twins", { way, chart, frame }, { seed: 1 });
    for (let i = 1; i < 40; i++) {
      it.seek((it.end * i) / 40);
      const { at } = layout({ frame: it.frame, params: it.params, w, h, room: 0 });
      const marks = homeMarks(c, { frame: it.frame, params: it.params, theme }, at, "red");
      const what = `${way}, ${chart}, ${frame}, ${w}, ${i}: ${JSON.stringify(marks)}`;
      assert.equal(marks.length, 2, what);
      const [now, seen] = marks;
      for (const { text } of marks) texts.add(text);
      assert.ok(marks.every((m) => m.x - m.wide > 0 && m.x < w && m.y > 0 && m.y < h), what);
      assert.ok(seen.y - now.y > 13 || now.x < seen.x - seen.wide || seen.x < now.x - now.wide, what);
      for (const [m, when] of [[now, chart === "radar" ? it.frame.radar.now : it.frame.now], [seen, it.frame.seen]]) near(m.x + 13, at([when, 0])[0], 1e-9, what);
    }
    const none = homeMarks(c, { frame: it.frame, params: { ...it.params, show: "seen" }, theme }, layout({ frame: it.frame, params: it.params, w, h, room: 0 }).at, "red");
    assert.deepEqual(none.map(({ text }) => /see/.test(text)), [true]);
  }
  assert.deepEqual([...texts].sort(), ["its now", "its now, by radar", "now", "seen", "what it sees"]);
});
test("twins: home's line and the ship's have a mark for every year of their own, in both frames, and both send flashes as the lab opens", () => {
  const it = run("twins", {}, { seed: 1 });
  assert.equal(it.params.flashes, "both");
  const old = twins.older({ distance: 6 });
  assert.equal(old.flashes, "home", "an old link keeps home's flashes alone");
  assert.ok(twins.named({ way: "always" }).includes("flashes") && twins.named({ way: "sharp" }).includes("flashes"));
  for (const frame of ["home", "ship"]) {
    const { at } = layout({ frame: it.frame, params: { ...it.params, frame }, w: 900, h: 560, room: 0 });
    const ship = (n) => { const s = state(it.frame.pieces, n); return at([s.t, s.x]); };
    for (const [place, long, side] of [[(n) => at([n, 0]), it.frame.total.home, -1], [ship, it.frame.total.ship, 1]]) {
      const marks = ticks(place, long, 1, side);
      assert.deepEqual(marks.filter((m) => !m.minor).map((m) => m.n), Array.from({ length: Math.floor(long) + 1 }, (_, i) => i));
      assert.ok(marks.some((m) => m.minor));
      for (const { n, p, out } of marks) {
        all(p, place(n), 1e-9, "on the line");
        near(Math.hypot(...out), 1, 1e-9);
        assert.ok(side * out[0] >= 0, "away from the other line");
        const [a, b] = [place(Math.max(n - 0.01, 0)), place(Math.min(n + 0.01, long))];
        // To the one side or the other, since the line may bend at the mark.
        const off = [a, b].map((q) => Math.abs(out[0] * (q[0] - p[0]) + out[1] * (q[1] - p[1])) / (Math.hypot(q[0] - p[0], q[1] - p[1]) || Infinity));
        assert.ok(Math.min(...off.filter((_, i) => n > 0 && n < long || i === (n > 0 ? 0 : 1))) < 0.02, `square to the line at ${n}`);
      }
    }
  }
  // Where a sharp turn tears home's line in what the ship sees, a mark stays square to the piece that it is on.
  const sharp = run("twins", { way: "sharp", chart: "seen", speed: 0.8, distance: 4, frame: "ship" }, { seed: 1 });
  sharp.seek(4.5);
  const { at } = layout({ frame: sharp.frame, params: sharp.params, w: 900, h: 560, room: 0 });
  const place = (n) => at([n, 0]);
  const torn = ticks(place, sharp.frame.total.home, 1, -1).find((m) => m.n === 1);
  const step = [0.99, 1.01].map(place).map((q) => [q[0] - torn.p[0], q[1] - torn.p[1]]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  assert.ok(Math.hypot(...step[1]) > 10 * Math.hypot(...step[0]), "home's line is torn there");
  near(Math.hypot(...torn.out), 1, 1e-9);
  near((torn.out[0] * step[0][0] + torn.out[1] * step[0][1]) / Math.hypot(...step[0]), 0, 1e-9);
});
test("tag: the rows stay in the picture and off the ship, wherever it is", () => {
  const c = new Proxy({}, { get: (_, k) => (k === "measureText" ? (text) => ({ width: 6.3 * text.length }) : () => {}), set: () => true });
  for (const way of ["always", "burn", "sharp"]) for (const [chart] of CHARTS) for (const frame of ["home", "ship"]) for (const [w, h] of [[340, 420], [690, 560], [1100, 600]]) {
    const it = run("twins", { way, chart, frame }, { seed: 1 });
    for (let i = 0; i <= 40; i++) {
      it.seek((it.end * i) / 40);
      const { at, clocks, low } = layout({ frame: it.frame, params: it.params, w, h, room: 0 });
      const [x, y] = at([it.frame.t, it.frame.x]);
      const rows = [{ name: "speed", colour: "green", along: 1, size: 1, value: "0.95 c", way: "away from home" }, { name: "engine", colour: "orange", along: -1, size: 0.7, value: "1.0 g", way: "towards home" }];
      const box = tag(c, themeOf("light"), [x, y], rows, { right: clocks - (w < 560 ? 30 : 70), top: 2, bottom: at([0, 0])[1] + 2, up: i > 20 });
      const what = `${way}, ${chart}, ${frame}, ${w}, ${i}: ${JSON.stringify(box)} at ${x}, ${y}`;
      assert.ok(box.left >= 0 && box.top >= 0 && box.right <= w && box.bottom <= low, what);
      assert.ok(x < box.left - 6 || x > box.right + 6 || y < box.top - 6 || y > box.bottom + 6, what);
    }
  }
});
test("twins: a link from before the lab opened on the engine shows the trip that it was made for, and a new one says its own", async () => {
  const asked = (search) => { const { params } = read(twins, search).options; const all = settled(twins, params); return [all.way, all.pull, all.distance, all.speed, all.chart]; };
  assert.deepEqual(asked("?time=2&distance=6"), ["sharp", 1, 6, 0.8, "nows"]);
  assert.deepEqual(asked("?distance=6&caption=on"), ["sharp", 1, 6, 0.8, "nows"], "a frame on somebody's page");
  assert.deepEqual(asked("?speed=0.7&seed=5"), ["sharp", 1, 4, 0.7, "nows"]);
  assert.deepEqual(asked("?seed=5"), ["sharp", 1, 4, 0.8, "nows"], "every copied link has a seed");
  assert.deepEqual(asked("?way=burn&distance=6"), ["burn", 2, 6, 0.8, "nows"]);
  assert.deepEqual(asked("?way=burn&pull=1"), ["burn", 1, 4, 0.8, "nows"]);
  assert.deepEqual(asked("?way=sharp&chart=radar"), ["sharp", 1, 4, 0.8, "radar"]);
  for (const fresh of ["", "?theme=light", "?way=always", "?way=always&frame=ship&time=4"]) assert.deepEqual(asked(fresh), ["always", 1, 4, 0.8, "radar"], fresh);
  // The same on a slide, drawn and alive: the docs' old example, and a pull that an old slide left out.
  const slide = component(twins);
  const box = { width: 88, height: 56 };
  const way = (values) => { parse('<body><div id="a"></div></body>'); const it = slide.mount($("a"), { time: 0 }, box); it.update(values); const { params } = it.view; it.destroy(); return params.way; };
  for (const [old, now] of [[{ distance: 4, speed: 0.8, time: 2 }, { way: "sharp", distance: 4, speed: 0.8, time: 2, chart: "nows" }], [{ way: "burn", distance: 6, time: 2 }, { way: "burn", pull: 2, distance: 6, time: 2, chart: "nows" }]]) {
    assert.equal(slide.svg(old, box), slide.svg(now, box));
    assert.notEqual(slide.svg(old, box), slide.svg({ ...now, way: "always", pull: 1 }, box));
    parse('<body><div id="a"></div></body>');
    const it = slide.mount($("a"), old, box);
    await pass(2);
    assert.deepEqual([it.view.params.way, it.view.params.pull], [now.way, now.pull ?? 1]);
    it.destroy();
  }
  assert.deepEqual([{}, { time: 3 }, { frame: "ship" }, { way: "always" }].map(way), ["sharp", "sharp", "sharp", "always"], "one trip at every step of a slide");
  const { view } = await open();
  for (const params of [{}, { distance: 6 }, { way: "burn", pull: 1 }, { way: "burn", pull: 2 }, { way: "sharp" }]) {
    const all = settled(twins, params);
    view.set(all);
    assert.deepEqual(settled(twins, read(twins, asLink(view)).options.params), all, `there and back: ${asLink(view)}`);
  }
  view.destroy();
});

test("twins: home's clock is said to run at 1/γ by the ship's now only while the engine is off, and is so then", () => {
  const says = (params, t) => { const it = run("twins", params, { seed: 1 }); it.seek(t); return twins.tell(it.frame, it.params, new Units(twins).say).story; };
  assert.doesNotMatch(says({}, 1), /By its own now/);
  assert.doesNotMatch(says({ chart: "nows" }, 1), /By its own now/);
  const coasting = { way: "burn", distance: 6.2, speed: 0.8, pull: 2, chart: "nows" };
  assert.match(says(coasting, 2), /runs slow too, at 0\.60/);
  const it = trip(coasting);
  near((moment(it, 2.001).now - moment(it, 1.999).now) / 0.002, 0.6, 1e-9);
});

test("twins: what the ship's frame is made of stands grey while the diagram is in home's", async () => {
  parse('<body><div id="a"></div><div id="b"></div></body>');
  const view = mount($("a"), "twins", { seed: 1, play: false });
  controls(view, $("b"));
  const set = $("b").querySelectorAll("fieldset").find((it) => it.querySelectorAll("input").some((input) => input.dataset.param === "chart"));
  assert.ok(set.disabled && !set.hidden);
  view.set({ frame: "ship" });
  await pass(2);
  assert.ok(!set.disabled);
  view.set({ frame: "home" });
  await pass(2);
  assert.ok(set.disabled);
  view.destroy();
});

test("twins: a change of frame glides, and is there at once for somebody who wants less motion", async () => {
  for (const [motion, glides] of [["usual", true], ["less", false]]) {
    await withMotion(motion, async () => {
      const { view } = await open({}, { play: false });
      const before = view.main.draws;
      view.set({ frame: "ship" });
      await pass(12);
      const drawn = view.main.draws - before;
      assert.ok(glides ? drawn > 5 : drawn <= 2, `${motion}: ${drawn} drawings`);
      view.destroy();
    });
  }
});
