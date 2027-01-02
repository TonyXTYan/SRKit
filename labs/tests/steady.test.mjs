// The second frame of the labs on muons, billiards, the light clock, the spinning ring, adding speeds and the fast die: against SRKit's own boost of every event, its own hit worked out again in the other frame, and what the textbook has.
//
//     node --test labs/tests/steady.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mount, run } from "../index.js";
import { asLink } from "../kit/advanced.js";
import { themeOf } from "../kit/style.js";
import { $, parse, run as pass, settle } from "./page.mjs";
import { into } from "../parts/slice.js";
import SR from "../srkit.js";
import billiards, { course, hit, nearness, outline, pressed, seen as table, shareOf, tiles } from "../billiards.js";
import clock, { seen as clocks, tick } from "../clock.js";
import { heat } from "../parts/heat.js";
import { density, news, press } from "../parts/press.js";
import { sequence } from "../parts/sequence.js";
import flyby, { above, moment } from "../flyby.js";
import muons, { fall } from "../muons.js";
import ring, { rim } from "../ring.js";
import speeds, { from, thrown } from "../speeds.js";

const C = 0.299792458;
const DEGREE = Math.PI / 180;
const near = (a, b, by = 1e-9, what = "") => assert.ok(Math.abs(a - b) <= by * Math.max(1, Math.abs(b)), `${what} ${a}, not ${b}`);
const all = (a, b, by, what) => a.forEach((v, i) => near(v, b[i], by, what));
const rows = new Map(readFileSync(new URL("../../oracle/oracle.csv", import.meta.url), "utf8").trim().split("\n").slice(1).map((line) => [line.split(",")[0], line.split(",")]));
const oracle = (id, value) => assert.ok(Math.abs(value / rows.get(id).at(-3) - 1) <= rows.get(id).at(-1), `${id}: ${value}`);
const at = (name, params, t) => {
  const it = run(name, params, { seed: 1 });
  it.seek(t);
  return it;
};

// --- muons -------------------------------------------------------------------------------------------------------------------------

test("muons: the same ones get to the ground in both frames, each after the same life by its own clock", () => {
  for (const [speed, height] of [[0.998, 15], [0.9, 2], [0.9995, 20]]) for (const seed of [1, 7]) {
    const [ground, own] = ["ground", "muon"].map((frame) => { const it = run("muons", { speed, height, frame }, { seed }); it.seek(it.end); return it.frame; });
    assert.deepEqual(own.muons.map((m) => m.state), ground.muons.map((m) => m.state));
    own.muons.forEach((m, i) => near(m.tau, ground.muons[i].tau, 1e-9));
    assert.equal(own.made, 400);
    assert.equal(own.there, ground.there);
  }
});

test("muons: for them the air is h/γ thick and the ground is there after τ, by SRKit's boost of where the ground is", () => {
  for (const [speed, height] of [[0.998, 15], [0.95, 4]]) {
    const { time, tau, gamma } = fall(speed, height);
    const { frame } = at("muons", { speed, height, frame: "muon" }, tau);
    // Down is along x. A muon is made at the event 0, and the ground is at x = height.
    const [when, where] = into(speed, [time * C, height]);
    near(when / C, tau, 1e-9);
    near(where, 0, 1e-9);
    // The ground at the muon's time 0 is at the ground's time t with t = v x.
    const [same, far] = into(speed, [speed * height, height]);
    near(same, 0, 1e-12);
    near(far, frame.length, 1e-9);
    near(frame.length, height / gamma, 1e-9);
    near(frame.length / (speed * C), tau, 1e-9, "the air goes by at the muons' speed");
    near(frame.came, 1, 1e-12);
  }
});

test("muons: a world in which clocks did not run slow has no frame of theirs, and keeps the ground's", () => {
  const [a, b] = ["ground", "muon"].map((frame) => at("muons", { clocks: "same", frame }, 40).frame);
  assert.deepEqual(a, b);
  const { params } = muons;
  assert.equal(params.frame.when({ clocks: "same" }), false);
});

// --- billiards ---------------------------------------------------------------------------------------------------------------------

const sets = [[0.8, 0.6, 1], [0.95, -0.5, 3], [0.3, 0.9, 0.25], [0.98, 0.1, 1]];
const proper = (v) => [v[0], v[1], 0].map((k) => k / Math.sqrt(1 - v[0] ** 2 - v[1] ** 2));
/** How far two closed outlines are from each other, by the corners of each against the edges of the other; below 0 where one reaches into the other. */
const between = (p, q) => {
  let least = Infinity;
  for (const [one, two] of [[p, q], [q, p]]) for (const [x, y] of one) {
    let inside = false;
    two.forEach(([ax, ay], i) => {
      const [bx, by] = two[(i + 1) % two.length];
      const s = Math.min(Math.max(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1), 0), 1);
      least = Math.min(least, Math.hypot(ax + s * (bx - ax) - x, ay + s * (by - ay) - y));
      if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside;
    });
    if (inside) return -1;
  }
  return least;
};
/** How far the corners of one outline are inside the other at most. */
const inTo = (p, q) => Math.max(...[[p, q], [q, p]].flatMap(([one, two]) => one.map((c) => (between([c], two) >= 0 ? 0 : Math.min(...two.map(([ax, ay], i) => {
  const [bx, by] = two[(i + 1) % two.length];
  const s = Math.min(Math.max(((c[0] - ax) * (bx - ax) + (c[1] - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1), 0), 1);
  return Math.hypot(ax + s * (bx - ax) - c[0], ay + s * (by - ay) - c[1]);
}))))));
test("billiards: the flat balls touch where their momenta cancel, every frame has that event, and SRKit sends them off along the normal there", () => {
  for (const [speed, off, heavy] of sets) for (const frame of ["table", "centre", "first"]) {
    const it = at("billiards", { speed, off, heavy, frame }, 0).frame;
    const flat = (X, v) => Array.from({ length: 720 }, (_, i) => [X[0] + 0.5 * Math.sqrt(1 - v * v) * Math.cos((i * Math.PI) / 360), X[1] + 0.5 * Math.sin((i * Math.PI) / 360)]);
    const u = Math.tanh(shareOf({ frame, speed, heavy }) * Math.atanh(speed));
    const V = [speed, 0].map((v) => (v - u) / (1 - v * u));
    const gap = (t) => between(flat([it.start[0] + V[0] * t, off], V[0]), flat([it.from[0] + V[1] * t, 0], V[1]));
    if (frame === "centre") { // by looking for it: two flat balls that go at their speeds, and when their outlines first meet
      let [lo, hi] = [it.touch.t - 0.5, it.touch.t + 0.01 / speed];
      assert.ok(gap(lo) > 0 && gap(hi) < 0, "nowhere near, and into each other if they went on");
      for (let i = 0; i < 20; i++) gap((lo + hi) / 2) > 0 ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
      near(lo, it.touch.t, 1e-4, `${speed} ${off} ${heavy}: the time of the touch`);
    }
    const c = at("billiards", { speed, off, heavy, frame: "centre" }, 0).frame;
    { // the same step from the other ball's turn, if it were all at once, to the touch, by SRKit's boost
      const centre = Math.tanh(shareOf({ frame: "centre", speed, heavy }) * Math.atanh(speed));
      const [t, x] = into(-(centre - u) / (1 - u * centre), [0, c.touch.X[0] - c.eb[0]]);
      near(it.touch.t - hit({ speed, off, heavy }).eb.t, t, 1e-9);
      near(it.touch.X[0] - it.eb[0], x, 1e-9);
    }
    for (const [X, v] of [[it.start, V[0]], [it.from, V[1]]]) near(((it.touch.X[0] - X[0] - v * it.touch.t) ** 2) / (1 - v * v) + (it.touch.X[1] - X[1]) ** 2, 0.25, 1e-9, "on both outlines");
    // The push has no part along the outlines, and none along the sum of the momenta.
    const [p, q] = [proper([V[0], 0]), proper(it.out[0])];
    const energy = (k) => Math.hypot(1, k[0], k[1]);
    near(it.energy, it.after, 1e-9);
    for (const k of [0, 1]) near(heavy * q[k] + proper(it.out[1])[k], heavy * p[k] + proper([V[1], 0])[k], 1e-9);
    if (frame === "centre") {
      const r = [it.touch.X[0] - it.ea[0], it.touch.X[1] - it.ea[1]];
      const n = [r[0] / (1 - V[0] ** 2), r[1]]; // square to the ellipse there
      near(n[0] * (q[1] - p[1]) - n[1] * (q[0] - p[0]), 0, 1e-9);
      near(energy(p), energy(q), 1e-9);
    }
  }
});

test("billiards: slow balls touch as SRKit's own rule has it, and straight on is the same at any speed", () => {
  const rule = ({ speed, off, heavy }) => SR.collide.contact({ t: 0, X: [-3.5, off, 0], u: proper([speed, 0]), m: heavy, r: 0.5 }, { t: 0, X: [0, 0, 0], u: [0, 0, 0], m: 1, r: 0.5 });
  for (const p of [{ speed: 1e-4, off: 0.6, heavy: 1 }, { speed: 1e-4, off: -0.9, heavy: 3 }, { speed: 0.98, off: 0, heavy: 3 }, { speed: 0.5, off: 0, heavy: 0.25 }]) {
    const [a, b] = [hit(p), rule(p)];
    for (const k of ["ua", "ub"]) a[k].forEach((v, i) => near(v / p.speed, b[k][i] / p.speed, 1e-7, k));
  }
});

const more = [...sets, [0.98, 0.75, 1], [0.98, 0, 4], [0.9, -0.95, 0.25]];
const ballsOf = (it, frame) => pressed(it.base, shareOf({ frame, speed: it.base.speed, heavy: it.base.heavy }), it.touch);
const flat = (X, v) => ([x, y]) => { // where a point of a ball at X that goes at v is on the ball at rest, as a share of its radius squared
  const [d, e] = [x - X[0], y - X[1]];
  return ((d * d + e * e) + (d * v[0] + e * v[1]) ** 2 / (1 - v[0] ** 2 - v[1] ** 2)) / 0.25;
};

test("billiards: no part of a ball turns before news of the hit gets to it, at the speed of sound, and none waits longer than that", () => {
  const random = (() => { let k = 7; return () => (k = (k * 48271) % 2147483647) / 2147483647; })();
  for (const [way, sound] of [[[0.42, 0.27], 1], [[0.42, 0.27], 0.6], [[0.8, -0.1], 0.9], [[0.05, 0], 0.07]]) {
    const ball = press(way, [1, 0], 1, sound);
    const parts = [...ball.rim, ...ball.rows.flat()];
    // The wall comes at beta for the ball, and is at the point of the face at angle a at (1 - cos a)/beta.
    const face = Array.from({ length: 40001 }, (_, i) => ((i / 20000 - 1) * Math.PI) / 2).map((a) => [Math.cos(a), Math.sin(a), (1 - Math.cos(a)) / ball.beta]);
    near(ball.beta, way[0] / Math.sqrt(1 - way[1] ** 2), 1e-12);
    for (let i = 0; i < 300; i++) {
      const [n, l, when] = parts[Math.floor(random() * parts.length)];
      const first = face.reduce((least, [fn, fl, at]) => Math.min(least, at + Math.hypot(n - fn, l - fl) / sound), Infinity);
      near(when, first, 6e-4, `${n}, ${l}`);
      assert.ok(when <= (1 - n) / ball.beta + 1e-12, "and the wall itself isn't there before");
    }
  }
});

test("billiards: a ball comes off as round as it was, for who goes with it, and as fast as SRKit has it", () => {
  for (const [speed, off, heavy] of more) for (const frame of ["table", "centre", "first"]) for (const push of [1, 0.97]) {
    const it = at("billiards", { speed, off, heavy, frame, push }, 0).frame;
    const what = `${frame} ${speed} ${off} ${heavy} ${push}`;
    for (const [i, ball] of ballsOf(it, frame).entries()) {
      all(ball.ways[2], it.out[i].slice(0, 2), 1e-9, what);
      const ends = ball.rim.map((part) => ball.events(part));
      for (const [t, k] of [[Math.min(...ends.map(([e]) => e.t)) - 0.1, 0], [Math.max(...ends.map(([, e]) => e.t)) + 0.1, 2]]) {
        const middle = ball.find(ball.middle, t);
        assert.equal(middle.phase, k);
        for (const p of outline(ball, t).rim) near(flat(middle.at, ball.ways[k])(p), 1, 1e-7, `${what}, ball ${i}`);
        assert.equal(outline(ball, t).held, null);
      }
    }
  }
});

test("billiards: the two are never inside each other, and what happens in another frame is SRKit's boost of it", () => {
  for (const [speed, off, heavy] of more) for (const push of [1, 0.5, 0]) {
    const { normal } = hit({ speed, off, heavy });
    const [c, ...others] = ["centre", "table", "first"].map((frame) => { const it = at("billiards", { speed, off, heavy, frame, push }, 0).frame; return { it, balls: ballsOf(it, frame), u: Math.tanh(shareOf({ frame, speed, heavy }) * Math.atanh(speed)) }; });
    c.balls.forEach((ball, i) => {
      for (const part of ball.rim) {
        const events = ball.events(part).filter(({ t }) => t < Infinity);
        // By the line between them, which stands still there: each part comes up to it at most, and goes back.
        for (const { X } of events) assert.ok((i ? -1 : 1) * ((X[0] - c.it.touch.X[0]) * normal[0] + (X[1] - c.it.touch.X[1]) * normal[1]) < 1e-9);
        for (const { it, balls, u } of others) balls[i].events(part).slice(0, events.length).forEach(({ t, X }, k) => {
          const [dt, dx] = into(-(c.u - u) / (1 - u * c.u), [events[k].t - c.it.touch.t, events[k].X[0] - c.it.touch.X[0]]);
          all([t, ...X], [it.touch.t + dt, it.touch.X[0] + dx, it.touch.X[1] + events[k].X[1] - c.it.touch.X[1]], 1e-9);
        });
      }
    });
    for (const { it, balls } of [c, ...others]) for (let t = it.touch.t - 2; t < it.touch.t + 3; t += 0.31) {
      const [p, q] = balls.map((ball) => outline(ball, t).rim);
      assert.ok(inTo(p, q) < 1e-3, `${speed} ${off} ${heavy} ${push}: into each other at ${t - it.touch.t} from the touch`);
    }
  }
});

test("billiards: straight on with sound at c, the push squeezes as the Doppler factor has it, and slower than the face that comes it doesn't get away", () => {
  for (const speed of [0.3, 0.8, 0.98]) {
    const it = at("billiards", { speed, off: 0, frame: "centre" }, 0).frame;
    const w = Math.tanh(Math.atanh(speed) / 2);
    near(it.needs, w, 1e-9);
    const [ball] = ballsOf(it, "centre");
    const [stop] = ball.events([-1, 0, Math.min(...ball.rim.map((p) => p).filter(([n]) => n < -1 + 1e-9).map(([, , when]) => when))]);
    const k = Math.sqrt((1 - w) / (1 + w));
    near(stop.t - it.touch.t, k, 1e-6, "the light is at the far side, a ball's width of 1 away"); // which has it pressed to k of its width
    near(it.touch.X[0] - stop.X[0], k, 1e-6);
    for (const [push, crushed] of [[w * 1.02, false], [w * 0.98, true], [0, true]]) {
      const now = at("billiards", { speed, off: 0, push, frame: "table" }, 30).frame;
      assert.equal(now.crushed, crushed, `${speed} ${push}`);
      assert.equal(now.angle, null);
    }
  }
  const steel = at("billiards", { push: 0, frame: "table" }, 30);
  assert.equal(steel.frame.angle, null);
  for (const ball of ballsOf(steel.frame, "table")) { // all of it is on one line in the end
    const { rim, held } = outline(ball, 30);
    assert.ok(held);
    const [p, q] = [rim[0], rim[24]];
    for (const [x, y] of rim) near((x - p[0]) * (q[1] - p[1]) - (y - p[1]) * (q[0] - p[0]), 0, 1e-9);
  }
});

test("billiards: a setting that changes under way leaves the picture where it was, and a hit without a bounce has no numbers for afterwards", () => {
  const it = at("billiards", { frame: "table" }, 0);
  it.seek(0.4 * it.end);
  for (const change of [{ push: 0.5 }, { push: 0 }, { speed: 0.3 }, { off: -0.2, push: 1 }, { heavy: 3 }]) {
    it.set({ ...it.params, ...change });
    near(it.t / it.end, 0.4, 1e-9, JSON.stringify(change));
  }
  const last = (params) => { const run = at("billiards", params, 0); run.seek(run.end); return run.readings; };
  const { angle, first, other, energy, after } = last({ push: 0, frame: "table" });
  assert.deepEqual([angle, first, other, after], [null, null, null, null]);
  near(energy, 8 / 3);
  const bounced = last({ frame: "table" });
  near(bounced.after, bounced.energy);
  for (const k of ["angle", "first", "other"]) assert.ok(bounced[k] > 0);
});

test("billiards: the picture doesn't end before every part of both balls has done all that it does, in any frame", () => {
  for (const speed of [0.1, 0.5, 0.98]) for (const off of [0, 0.6, -0.95]) for (const heavy of [0.25, 1, 4]) for (const push of [0, 0.1, 0.5, 1]) {
    const it = at("billiards", { speed, off, heavy, push }, 0);
    for (const share of [0, 0.25, 0.5, 0.75, 1]) {
      const { touch, crushed } = table(it.frame.base, share, 0);
      for (const ball of pressed(it.frame.base, share, touch)) for (const part of [...ball.rim, ...ball.rows.flat()]) assert.equal(ball.find(part, it.end).phase, crushed ? 1 : 2, `${speed} ${off} ${heavy} ${push} ${share}`);
    }
  }
});

test("billiards: near the hit it plays slowly and comes close, where that is wanted, and it gets to the end all the same", () => {
  const plays = (params) => { const it = run("billiards", params, { seed: 1 }); const end = it.end; let n = 0; while (it.t < end - 1e-9 && n++ < 3000) it.advance(it.pace / 60); return n / 60; };
  for (const speed of [0.1, 0.8, 0.98]) for (const frame of ["table", "centre", "first"]) {
    near(plays({ speed, frame }), 7, 0.02);
    const long = plays({ speed, frame, hit: "close" });
    assert.ok(long > 7 && long < 14, `${speed} ${frame}: ${long} s`);
    const it = at("billiards", { speed, frame }, 0).frame;
    assert.equal(nearness(it, speed, 0), 0, "it opens as it always did");
    for (const t of [it.touch.t, ...it.span]) assert.equal(nearness(it, speed, t), 1);
  }
});

test("billiards: back to back in the centre of momentum, at one time and as fast as before, and the same for either of two equal balls", () => {
  for (const [speed, off, heavy] of sets) {
    const c = at("billiards", { speed, off, heavy, frame: "centre" }, 0).frame;
    near(c.angle / DEGREE, 180, 1e-6);
    near(c.apart, 0, 1e-9);
    all(c.speeds, c.came, 1e-9);
    const g = c.came.map((v) => 1 / Math.sqrt(1 - v * v));
    near(heavy * g[0] * c.came[0], g[1] * c.came[1], 1e-9, "the momenta cancel");
  }
  const [a, b] = ["table", "first"].map((frame) => at("billiards", { frame }, 0).frame);
  near(a.angle, b.angle, 1e-9);
  all(b.speeds, [...a.speeds].reverse(), 1e-9);
  // Newton has them back to back as well, in the frame that he would take.
  const { old } = at("billiards", { frame: "centre", speed: 0.95, heavy: 3 }, 0).frame;
  near(3 * old[0][0], -old[1][0], 1e-9);
  near(3 * old[0][1], -old[1][1], 1e-9);
});

test("billiards: the table's picture is the one from before", () => {
  for (const [speed, off, heavy] of sets) {
    const was = hit({ speed, off, heavy });
    for (const t of [0, was.touch.t - 0.5]) {
      const { frame } = at("billiards", { speed, off, heavy, frame: "table" }, t);
      all(frame.a, [-3.5 + speed * t, off, 0], 1e-9);
      all(frame.b, [0, 0, 0], 1e-9);
      all(frame.start, [-3.5, off, 0], 1e-9);
    }
  }
});

test("billiards: a line follows a ball as a whole: its middle away from the hit, the mean of its parts in it, and no corner", () => {
  for (const [speed, off, heavy] of sets) for (const frame of ["table", "centre", "first"]) for (const push of [1, 0]) {
    const it = at("billiards", { speed, off, heavy, frame, push }, 0);
    const share = shareOf(it.params);
    const { balls, ways, lines, times, marks } = course(it.frame.base, share, it.end);
    marks.forEach((of, i) => assert.deepEqual(of.map(({ t, X }) => [t, X]), times.marks.map(({ t }) => [t, ways[i].at(t)]), "a mark for each tick"));
    if (frame === "centre") near(times.first, it.frame.touch.t, 1e-9);
    else assert.ok(times.first <= it.frame.touch.t && times.first > it.frame.touch.t - 1);
    const crushed = it.frame.crushed;
    ways.forEach((way, i) => {
      for (const t of [0, times.first - 1e-6, ...(crushed ? [] : [times.last + 1e-6, it.end])]) {
        all(way.at(t), balls[i].find(balls[i].middle, t).at, 1e-6, `${speed} ${off} ${heavy} ${frame} ${i} ${t}`);
        all(way.way(t), t < times.first ? it.frame.middles[i].v.slice(0, 2) : it.frame.out[i].slice(0, 2), 1e-9);
      }
      // Another way to add them up: a fine square grid over the disc, each place of it with its own first news.
      if (frame === "centre" && off === 0.6 && !crushed) for (const s of [0.2, 0.5, 0.8]) {
        const t = times.first + s * (times.last - times.first);
        const sum = [0, 0, 0];
        for (let n = -39; n < 40; n += 2) for (let l = -39; l < 40; l += 2) if (n * n + l * l < 1600) {
          const [p, q] = [n / 40, l / 40];
          const { at: X } = balls[i].find([p, q, news(balls[i].beta, push, p, q)], t);
          sum[0] += X[0]; sum[1] += X[1]; sum[2] += 1;
        }
        all(way.at(t), [sum[0] / sum[2], sum[1] / sum[2]], 2e-3, `at ${s} of the hit`);
      }
      // Of the whole change of velocity no short time has more than a small part.
      const change = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
      const v = lines[i].map(({ t }) => way.way(t));
      const most = v.slice(1).reduce((best, w, k) => Math.max(best, change(v[k], w)), 0);
      if (!crushed) assert.ok(most < 0.2 * v.slice(1).reduce((sum, w, k) => sum + change(v[k], w), 0), `${speed} ${off} ${heavy} ${frame}: a jump of ${most}`);
    });
  }
});

test("billiards: the words, the angle and the colours go by the last part of both balls, and not by their middles", () => {
  for (const frame of ["table", "centre", "first"]) for (const push of [1, 0]) {
    const it = at("billiards", { frame, push }, 0);
    const { first, turn, last, span, base } = it.frame;
    const shown = (t) => {
      it.seek(t);
      const words = [];
      const c = new Proxy({}, { get: (_, k) => (k === "measureText" ? (text) => ({ width: 6 * text.length }) : k === "createRadialGradient" ? () => ({ addColorStop() {} }) : k === "fillText" ? (text) => words.push(text) : () => {}), set: () => true });
      billiards.pictures.stage.still(c, { frame: it.frame, params: it.params, t, w: 900, h: 560, theme: themeOf("light"), keep: {}, hands: true, room: 0, head: 0, ratio: 1 });
      const { touch } = it.frame;
      const phases = pressed(base, shareOf(it.params), touch).flatMap((ball) => ball.rim.map((part) => ball.find(part, t).phase));
      const held = phases.filter((n) => n === 1).length;
      if (push) assert.equal(phases.includes(0), t < turn, `a part that still comes at ${t}`);
      const { story } = billiards.tell(it.frame, it.params, Object.assign((v, _, own) => own ?? String(v), { called: () => "", as: (_, v) => v }));
      return { held, story, coloured: pressed(base, shareOf(it.params), touch).some((ball) => tiles(ball, t).length > 0), angle: words.some((w) => /°$/.test(w)) };
    };
    const before = shown(first - 0.01);
    assert.ok(!before.held && !before.coloured && !before.angle && !/push/.test(before.story));
    if (push) {
      assert.ok(span[1] < last - 0.05, "the middles are off before the last parts");
      for (const t of [first + 0.05, turn - 0.01, turn + 0.01, (span[1] + last) / 2, last - 0.02]) {
        const now = shown(t);
        assert.ok(now.held && now.coloured && !now.angle && (t < turn ? /^The push goes/ : /^All of each ball/).test(now.story), `${frame} at ${t}: ${JSON.stringify(now)}`);
      }
      const after = shown(last + 1e-6);
      assert.ok(!after.held && !after.coloured && after.angle && /^They part/.test(after.story), JSON.stringify(after));
    } else for (const t of [first + 0.05, last + 0.1, it.end]) {
      const now = shown(t);
      assert.ok(now.held && now.coloured && !now.angle && /^They don't bounce/.test(now.story), JSON.stringify(now));
    }
  }
});

test("billiards: where only one of the two goes flat, the other has its own colours and words, and neither bounces", () => {
  const say = Object.assign((v, _, own) => own ?? String(v), { called: () => "", as: (_, v) => v });
  for (const [heavy, which] of [[0.25, 0], [4, 1]]) for (const frame of ["table", "centre", "first"]) for (const look of ["light", "dark"]) {
    const it = at("billiards", { heavy, push: 0.4, frame }, 0);
    it.seek(it.end);
    const { frame: now, params } = it;
    assert.deepEqual(now.flat, [which === 0, which === 1]);
    assert.ok(now.crushed && now.angle === null);
    near(now.most, 1.97, 5e-3);
    const { story, rows } = billiards.tell(now, params, say);
    assert.match(story, which ? /The other ball runs/ : /The first ball runs/);
    const told = Object.fromEntries(rows);
    assert.deepEqual([told["The first ball, afterwards"], told["The other, afterwards"]], which ? ["squeezed, no bounce", "pressed flat"] : ["pressed flat", "squeezed, no bounce"]);
    // Every colour that a held part is filled with: one for what is flat, and those of the scale for the other, which aren't all the same.
    const fills = new Set();
    const words = [];
    const theme = themeOf(look);
    const c = new Proxy({}, { get: (_, k) => (k === "measureText" ? (text) => ({ width: 6 * text.length }) : k === "createRadialGradient" ? () => ({ addColorStop() {} }) : k === "fillText" ? (text) => words.push(text) : () => {}), set: (_, k, v) => { if (k === "strokeStyle") fills.add(v); return true; } });
    billiards.pictures.stage.still(c, { frame: now, params, t: it.t, w: 900, h: 560, theme, keep: {}, hands: true, room: 0, head: 0, ratio: 1 });
    assert.ok(fills.has(theme.apart[0]) && [...fills].filter((v) => /^rgb\(\d+ /.test(v)).length > 5, "both");
    assert.ok(words.includes("1.97× as dense,") && words.includes("flat"));
  }
  const both = at("billiards", { push: 0 }, 5).frame;
  assert.deepEqual([both.flat, both.most], [[true, true], null]);
  assert.match(billiards.tell(both, at("billiards", { push: 0 }, 5).params, say).story, /each is pressed flat/);
});

test("billiards: how dense a part is says how much room it has, for who is held with it, and straight on with sound at c it is the Doppler factor", () => {
  for (const beta of [0.05, 0.4363, 0.9]) near(density(beta, 1, -0.3, 0), Math.sqrt((1 + beta) / (1 - beta)), 1e-9);
  assert.equal(density(0.5, 0.5, 0, 0), Infinity);
  for (const [speed, off, heavy, push] of [[0.8, 0.6, 1, 1], [0.95, -0.5, 3, 0.95], [0.3, 0.9, 0.25, 0.5]]) for (const frame of ["table", "centre", "first"]) {
    const it = at("billiards", { speed, off, heavy, frame, push }, 0).frame;
    for (const ball of pressed(it.base, shareOf({ frame, speed, heavy }), it.touch)) {
      const v = ball.ways[1]; // of what is held: the room that it has in this frame is flat along this by g
      const g = Math.sqrt(1 - v[0] ** 2 - v[1] ** 2);
      for (const [n, l] of [[0.5, 0], [0, 0], [-0.4, 0.5], [0.2, -0.6], [-0.9, 0.1]]) {
        const d = 1e-3;
        const places = [[n + d, l], [n - d, l], [n, l + d], [n, l - d]].map(([p, q]) => { const [stop] = ball.events([p, q, news(ball.beta, push, p, q)]); return stop.X.map((x, i) => x - v[i] * stop.t); }); // all at one time
        const [a, b] = [0, 2].map((i) => places[i].map((x, k) => (x - places[i + 1][k]) / (2 * d * 0.5))); // a ball of radius 1/2
        near(1 / (Math.abs(a[0] * b[1] - a[1] * b[0]) / g), density(ball.beta, push, n, l), 1e-2, `${speed} ${off} ${heavy} ${frame} at ${n}, ${l}`);
      }
    }
  }
});

test("billiards: the colours go one way from dark to light, and the dots of the way to come stay where they are while the ball goes along it", () => {
  for (const [name, way] of [["dark", 1], ["light", -1]]) {
    const light = (s) => { const [r, g, b] = heat(themeOf(name), s).match(/\d+/g).map((v) => (v / 255) ** 2.2); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    for (let i = 1; i <= 20; i++) assert.ok(way * (light(i / 20) - light((i - 1) / 20)) > 0, `${name} ${i}`);
  }
  const starts = (t, frame) => {
    const it = at("billiards", { frame }, t);
    const found = [];
    let [dash, first] = ["", null];
    const c = new Proxy({}, { get: (_, k) => (k === "measureText" ? (text) => ({ width: 6 * text.length }) : k === "createRadialGradient" ? () => ({ addColorStop() {} }) : k === "setLineDash" ? (v) => { dash = v.join(); } : k === "beginPath" ? () => { first = null; } : k === "moveTo" ? (x, y) => { first ??= [x, y]; } : k === "stroke" ? () => { if (dash === "2,5") found.push(first); } : () => {}), set: () => true });
    billiards.pictures.stage.still(c, { frame: it.frame, params: it.params, t, w: 900, h: 560, theme: themeOf("light"), keep: {}, hands: true, room: 0, head: 0, ratio: 1 });
    return found;
  };
  for (const frame of ["table", "centre", "first"]) {
    const was = starts(0.5, frame);
    assert.equal(was.length, 2);
    for (const t of [0.51, 2, 4.2, 6]) starts(t, frame).forEach((p, i) => all(p, was[i], 1e-9));
  }
});

test("billiards: the ticks under the picture are equal times apart from one end to the other, as many as are asked for", () => {
  for (const [end, n, step, lead] of [[9.76, 10, 1, 1], [9.76, 50, 0.2, 5], [9.76, 100, 0.1, 5], [33.5, 10, 5, 1], [33.5, 50, 1, 5], [33.5, 100, 0.5, 2]]) {
    const it = sequence(0.3 * end, 0.4 * end, end, n);
    near(it.step, step);
    it.marks.forEach(({ t, main }, k) => { near(t, k * step); assert.equal(main, k % lead === 0); });
    assert.ok(it.marks.at(-1).t <= end + 1e-9 && it.marks.at(-1).t > end - step);
  }
  for (const speed of [0.1, 0.5, 0.8, 0.98]) for (const push of [0, 1]) {
    const it = at("billiards", { speed, push }, 0);
    const [few, some, many] = ["few", "some", "many"].map((ticks) => course(it.frame.base, shareOf(it.params), it.end, ticks).times.marks.length);
    assert.ok(few < some && some < many && few > 3 && many < 105, `${few} ${some} ${many}`);
  }
});

test("billiards: a hand on the time goes through it, and one on the ball moves that, in every frame", async () => {
  for (const frame of ["centre", "table", "first"]) for (const hit of ["plain", "close"]) {
    parse('<body><div id="a"></div></body>');
    const view = mount($("a"), "billiards", { seed: 1, play: false, params: { frame, hit } });
    settle([$("a")]);
    await pass(2);
    const { canvas } = view.main;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const spot = (clientX, clientY) => ({ pointerId: 1, pointerType: "mouse", button: 0, clientX, clientY });
    const off = view.params.off;
    const y = h - view.main.room - 26;
    canvas.fire("pointerdown", spot(w / 2, y));
    await pass(2);
    near(view.t, view.end / 2, 1e-6);
    for (const [x, t] of [[22, 0], [-40, 0], [w - 22, view.end], [w + 40, view.end]]) {
      canvas.fire("pointermove", spot(x, y - 50));
      await pass(2);
      near(view.t, t, 1e-6);
    }
    canvas.fire("pointerup", spot(w - 22, y));
    near(view.params.off, off, 1e-12);
    view.destroy();
  }
});

// --- the light clock ---------------------------------------------------------------------------------------------------------------

test("clock: what is late is always the one that goes past, by the oracle's tick", () => {
  const still = at("clock", { speed: 0.6 }, 10).frame;
  const riders = at("clock", { speed: 0.6, frame: "riders" }, 10).frame;
  oracle("SR-158", still.one.up);
  oracle("SR-158", riders.one.rest);
  near(still.one.rest, 12);
  for (const k of ["up", "lying"]) near(riders.one[k], 12, 1e-9);
  near(riders.length, 6);
  const other = at("clock", { speed: 0.6, frame: "riders", shrink: "no" }, 10).frame;
  near(other.length, 7.5);
  near(other.one.lying, 15, 1e-9, "and the one that did not shrink is late for them too");
});

test("clock: every event of the light in the riders' frame, and in each on the way, is SRKit's boost of the one in the first", () => {
  for (const speed of [0.1, 0.6, 0.95]) for (const share of [0.25, 0.5, 1]) {
    const gamma = 1 / Math.sqrt(1 - speed * speed);
    const u = Math.tanh(share * Math.atanh(speed));
    const w = Math.tanh((1 - share) * Math.atanh(speed));
    const pairs = [[tick(0, false), tick(-u, false)], [tick(speed, false), tick(w, false)], [tick(speed, true, 6 / gamma), tick(w, true, 6 * Math.sqrt(1 - w * w))]];
    for (const [first, then] of pairs) first.forEach((e, i) => {
      const [t, x] = into(u, [e.t, e.X[0]]);
      all([then[i].t, then[i].X[0], then[i].X[1]], [t, x, e.X[1]], 1e-9, `${speed}, ${share}`);
    });
    const it = clocks({ speed, own: 6 }, share, 30);
    near(it.behind, -u * 30);
    near(it.x, w * 30);
  }
});

// --- the ring ----------------------------------------------------------------------------------------------------------------------

/** What a lab draws, as [name, …] for each call. */
const calls = (demo, it, w, h) => {
  const out = [];
  const c = new Proxy({}, { get: (_, k) => (k === "measureText" ? (text) => ({ width: 6 * text.length }) : (...rest) => void out.push([k, ...rest])), set: () => true });
  demo.pictures.stage.still(c, { frame: it.frame, params: it.params, t: it.t, w, h, theme: themeOf("light"), keep: {}, hands: false, room: 0, head: 0, ratio: 1 });
  return out;
};
test("ring: turned with it the lamp stays at the top, and each pulse is where its speed past the lamp puts it", () => {
  const [w, h] = [600, 600];
  for (const speed of [0.2, 0.5, 0.9]) for (const share of [0.2, 0.4, 0.95]) {
    const it = run("ring", { speed, frame: "ring" }, { seed: 1 });
    it.seek(share * it.end);
    const { t, there, back } = { ...rim(speed), t: it.t };
    const bottom = h - 12;
    const [r, x0, y0] = [w / 2 - 34, w / 2, (bottom + 8) / 2 + 4];
    const discs = calls(ring, it, w, h).filter(([name]) => name === "arc").map(([, x, y]) => [x - x0, y0 - y]);
    const has = (a, k) => assert.ok(discs.some(([x, y]) => Math.hypot(x - r * k * Math.sin(a), y - r * k * Math.cos(a)) < 1e-6), `${speed} at ${t}: ${a}`);
    has(0, 1);
    if (t < there) has((1 - speed) * t, 1.07);
    if (t < back) has(-(1 + speed) * t, 0.93);
    near((1 - speed) * there, 2 * Math.PI, 1e-9, "once round it is back");
    near((1 + speed) * back, 2 * Math.PI, 1e-9);
  }
});

// --- adding speeds -----------------------------------------------------------------------------------------------------------------

test("speeds: with the ship in the middle its throws are a circle and the world goes the other way, and every picture between keeps straight lines and c", () => {
  for (const [v, w] of [[0.8, 0.6], [0.98, 0.95], [0.3, 0.05]]) {
    for (let deg = 0; deg < 360; deg += 15) {
      const one = thrown(v, w, deg * DEGREE);
      const back = from(v, one.v);
      near(Math.hypot(...back), w, 1e-9);
      all(back, one.own, 1e-9);
      // The textbook's sum, written out, for somebody who goes at u.
      for (const u of [0.1, 0.5, v]) {
        const [x, y] = one.v;
        all(from(u, one.v), [(x - u) / (1 - u * x), (y * Math.sqrt(1 - u * u)) / (1 - u * x)], 1e-9);
      }
    }
    all(from(v, [0, 0]), [-v, 0]);
    all(from(v, [v, 0]), [0, 0]);
    // Three velocities on a line stay on one.
    const [p, q, m] = [[v, 0], thrown(v, w, 1).v, [0, 0]].map((it, i, list) => (i < 2 ? it : [0, 1].map((k) => 0.3 * list[0][k] + 0.7 * list[1][k]))).map((it) => from(0.5, it));
    near((q[0] - p[0]) * (m[1] - p[1]), (q[1] - p[1]) * (m[0] - p[0]), 1e-9);
  }
});

test("speeds: either dot can be dragged to another speed, whichever is not in the middle", () => {
  for (const [frame, way] of [["world", 1], ["ship", -1]]) {
    const it = run("speeds", { frame }, { seed: 1 });
    const state = { frame: it.frame, params: it.params, w: 600, h: 600, room: 0, keep: {}, hands: true };
    const r = (600 - 26) / 2;
    const { hand } = speeds.pictures.stage;
    const set = {};
    const view = { set: (v) => Object.assign(set, v), pause() {}, seek() {} };
    hand.down({ x: 300 + way * r * 0.8, y: 14 + r }, state, view);
    hand.move({ x: 300 + way * r * 0.5, y: 14 + r }, state, view);
    near(set.speed, 0.5, 5e-3, frame);
  }
});

// --- the die -----------------------------------------------------------------------------------------------------------------------

test("die: for itself its light leaves at the slant by which it is seen turned, and the map has it so", () => {
  for (const speed of [0.3, 0.9, 0.99]) for (const far of [2, 4, 12]) for (const x of [-1.5, 0, 1.7]) {
    const T = (x * far) / speed + Math.hypot(x * far, far);
    const it = moment({ speed, far, what: "die" }, T);
    const gamma = 1 / Math.sqrt(1 - speed * speed);
    const own = above(it, speed, 1);
    near(own.was, own.now, 1e-9, "it stands still for itself");
    near(own.thin, 1);
    // Straight across is y, so the slant is the way along the track against `far`.
    near(Math.atan2(own.now - own.eye, far), it.leaves, 1e-9);
    near(own.eye - own.now, -gamma * (x * far + speed * Math.hypot(x * far, far)), 1e-9, "by the textbook's boost");
    if (x === 0) { near(it.leaves, Math.asin(speed), 1e-9); near(it.turned, Math.asin(speed), 1e-9); }
    const camera = above(it, speed, 0);
    all([camera.was, camera.eye, camera.now, camera.thin], [it.X[0], 0, it.now[0], 1 / gamma], 1e-9, "the camera's map is the one from before");
    for (const share of [0.2, 0.7]) { // light goes at c in every one
      const u = Math.tanh(share * Math.atanh(speed));
      const some = above(it, speed, share);
      const [sent, got] = [into(u, [it.left, it.X[0]])[0], into(u, [T, 0])[0]];
      near(Math.hypot(some.was - some.eye, far), got - sent, 1e-9);
    }
  }
});

test("die: nothing of the small map is drawn outside it, on the way from one to the other as well", () => {
  for (const [w, h] of [[900, 560], [320, 400]]) for (const [speed, far] of [[0.99, 12], [0.9, 4], [0.02, 2]]) for (const over of [0.1, 0.25, 0.5, 0.9, 1]) {
    const it = run("flyby", { speed, far, frame: "own", show: "seen" }, { seed: 1 });
    it.seek(it.end);
    const out = [];
    const c = new Proxy({}, { get: (_, k) => (k === "measureText" ? (text) => ({ width: 6 * text.length }) : (...rest) => void out.push([k, ...rest])), set: () => true });
    flyby.pictures.stage.on(over).still(c, { frame: it.frame, params: it.params, t: it.t, w, h, theme: themeOf("light"), keep: {}, hands: false, room: 0, head: 0, ratio: 1 });
    const from = out.findIndex(([name]) => name === "clip");
    const to = out.findLastIndex(([name]) => name === "restore");
    const [, left, top, wide, tall] = out.slice(0, from).findLast(([name]) => name === "rect");
    assert.ok(left >= 0 && left + wide <= w);
    const reached = above(it.frame, speed, over);
    assert.ok(from > 0 && to > from);
    const outside = out.slice(to).filter(([name]) => name === "lineTo" || name === "arc").filter(([, x, y]) => x > left && y > top && y < top + tall && w > 400);
    assert.deepEqual(outside, [], `${speed}, ${far}, ${over}, ${reached.was}`);
  }
});
test("speeds: what is the world's says so when the ship is in the middle", () => {
  const it = at("speeds", { frame: "ship", order: "yes", speed: 0.76, thrown: 0.76 }, 90);
  const say = Object.assign((v, _, own) => own ?? String(v), { called: () => "", as: (_, v) => v });
  const { story, rows } = speeds.tell(it.frame, it.params, say);
  assert.match(story, /for the world/);
  assert.equal(rows.filter(([name]) => /for the world/.test(name)).length, 3);
  assert.ok(speeds.tell(it.frame, { ...it.params, frame: "world" }, say).rows.every(([name]) => !/for the world/.test(name)));
});

// --- all of them ---------------------------------------------------------------------------------------------------------------------

const drawn = (demo, it, w, h, more = {}) => {
  const bad = [];
  const note = (name) => (...rest) => {
    if (rest.some((v) => typeof v === "number" && !Number.isFinite(v)) || (name === "arc" && rest[2] < 0)) bad.push([name, ...rest]);
  };
  const c = new Proxy({}, { get: (_, k) => (k === "measureText" ? (text) => ({ width: 6 * text.length }) : k === "createRadialGradient" ? (...rest) => (note(k)(...rest), { addColorStop() {} }) : note(k)), set: () => true });
  const state = { frame: it.frame, params: it.params, t: it.t, w, h, theme: themeOf("light"), keep: {}, hands: true, room: 0, head: 0, ratio: 1 };
  if (more.over === undefined) demo.pictures.stage.still(c, state);
  else demo.pictures.stage.on(more.over).still(c, state);
  return bad;
};
const choices = [[muons, { frame: ["ground", "muon"] }, [{}, { speed: 0.9, height: 2 }, { clocks: "same" }]], [billiards, { frame: ["table", "centre", "first"] }, [{}, { off: 0 }, { heavy: 4, speed: 0.98 }, { heavy: 0.25, speed: 0.1 }, { push: 0 }, { push: 0.5, hit: "close" }]],
  [clock, { frame: ["still", "riders"] }, [{}, { speed: 0 }, { speed: 0.95, shrink: "no" }, { which: "up" }, { which: "lying" }]],
  [ring, { frame: ["middle", "ring"] }, [{}, { speed: 0 }, { look: "clocks", speed: 0.9 }, { look: "rulers" }]], [speeds, { frame: ["world", "ship"] }, [{}, { speed: 0 }, { speed: 0.98, thrown: 0.95, order: "yes" }, { plain: "no" }]],
  [flyby, { frame: ["camera", "own"] }, [{}, { speed: 0.02, what: "ball" }, { speed: 0.99, far: 12, what: "row" }]]];

test("every frame draws at every moment, in any size and on the way from another, with no number missing, and has words for it", () => {
  for (const [demo, { frame: frames }, more] of choices) for (const params of more) for (const frame of frames) {
    const it = run(demo.name, { ...params, frame }, { seed: 1 });
    for (let i = 0; i <= 10; i++) {
      it.seek((it.end * i) / 10);
      for (const [w, h] of [[320, 200], [900, 560]]) for (const over of [undefined, 0, 0.3, 0.5, 1]) assert.deepEqual(drawn(demo, it, w, h, { over }), [], `${demo.name} ${JSON.stringify(it.params)} ${over} at ${it.t}`);
      const say = Object.assign((v, _, own) => { assert.ok(Number.isFinite(v)); return own ?? String(v); }, { called: () => "", as: (_, v) => v });
      assert.doesNotMatch(JSON.stringify(demo.tell(it.frame, it.params, say)), /NaN|undefined|Infinity/, demo.name);
    }
  }
});

test("each lab opens in its own frame, and a link says any other", async () => {
  for (const [demo, { frame: [one, other] }] of choices) {
    const [first, second] = demo === billiards ? [other, one] : [one, other]; // the billiards open where the momenta cancel, since 2 January 2027
    parse('<body><div id="a"></div></body>');
    const view = mount($("a"), demo.name, { seed: 1, play: false });
    settle([$("a")]);
    await pass(2);
    assert.equal(view.params.frame, first);
    assert.doesNotMatch(asLink(view), /frame=/);
    view.set({ frame: second });
    await pass(3);
    assert.match(asLink(view), new RegExp(`frame=${second}`));
    view.destroy();
  }
});
