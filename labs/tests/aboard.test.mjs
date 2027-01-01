// "Out of light's reach" and "Bell's spaceships" as the ships have them, by labs/parts/frames.js: against SRKit's own radar and boost, closed forms written out here, and the oracle.
//
//     node --test labs/tests/aboard.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mount, run } from "../index.js";
import { asLink } from "../kit/advanced.js";
import { settle as settled } from "../kit/define.js";
import { read } from "../kit/given.js";
import { themeOf } from "../kit/style.js";
import { $, parse, run as pass, settle } from "./page.mjs";
import { CHARTS, place, state } from "../parts/frames.js";
import SR from "../srkit.js";
import bell, { aboard, between, build } from "../bell.js";
import horizon, { flight, layout, onShip } from "../horizon.js";

const { cosh, sinh, tanh, atanh, log, exp, hypot } = Math;
const near = (a, b, by = 1e-9, what = "") => assert.ok(Math.abs(a - b) <= by * Math.max(1, Math.abs(b)), `${what} ${a}, not ${b}`);
const all = (a, b, by, what) => a.forEach((v, i) => near(v, b[i], by, what));
const rows = new Map(readFileSync(new URL("../../oracle/oracle.csv", import.meta.url), "utf8").trim().split("\n").slice(1).map((line) => [line.split(",")[0], line.split(",")]));
const oracle = (id, value) => assert.ok(Math.abs(value / rows.get(id).at(-3) - 1) <= rows.get(id).at(-1), `${id}: ${value}`);
const at = (name, params, t) => {
  const it = run(name, params, { seed: 1 });
  it.seek(t);
  return it;
};
const G = SR.units.G_PER_YEAR;
const O = [0, 0, 0];
/** SRKit's own line for a ship that rests at home and then pulls: what the lab's frames are held to. */
const whole = ({ a, off }) => {
  const segs = [SR.seg.mk.rest(-1e4, 0, O), SR.seg.mk.hyp(0, off === Infinity ? 1e5 : sinh(a * off) / a, O, [1, 0, 0], a, 0)];
  if (off !== Infinity) segs.push(SR.seg.mk.lin(sinh(a * off) / a, 1e5, [(cosh(a * off) - 1) / a, 0, 0], [tanh(a * off), 0, 0]));
  return SR.Worldline.from(segs, 0, 0);
};

// --- horizon -----------------------------------------------------------------------------------------------------------------------

test("horizon: by the ship's nows home is (1 − sech aτ)/a behind, by its radar ln cosh(aτ)/a, and both have home's clock at tanh(aτ)/a", () => {
  for (const pull of [0.5, 1, 3]) {
    const a = pull * G;
    for (const share of [0.02, 0.3, 0.7, 1]) {
      const { frame: f } = at("horizon", { pull }, (share * 3.2) / a);
      near(f.by.nows.now, tanh(a * f.tau) / a, 1e-11);
      near(f.by.nows.away, (1 - 1 / cosh(a * f.tau)) / a, 1e-11);
      near(f.by.radar.now, tanh(a * f.tau) / a, 1e-10);
      near(f.by.radar.away, log(cosh(a * f.tau)) / a, 1e-9);
      // What the picture does with that event is the same.
      for (const chart of ["nows", "radar"]) all(place(chart, f.pieces, null, [f.by[chart].now, 0]), [f.tau, -f.by[chart].away], 1e-9, chart);
    }
  }
});

test("horizon: both are SRKit's own, by its radar and its boost, with the engine on for good or not", () => {
  for (const params of [{ engine: "on", pull: 1 }, { engine: "off", pull: 1, stop: 1.8 }, { engine: "off", pull: 3, stop: 0.5 }, { engine: "off", pull: 0.5, stop: 3 }]) {
    const it = flight({ stop: 1.8, ...params });
    const line = whole(it);
    for (let i = 1; i <= 40; i++) {
      const { frame: f } = at("horizon", params, (it.reach * i) / 40);
      const { tauSend, tauRecv } = line.radar(f.by.radar.now, O);
      all([(tauSend + tauRecv) / 2, (tauRecv - tauSend) / 2], [f.tau, f.by.radar.away], 1e-8, JSON.stringify(params));
      const s = line.atTau(f.tau);
      const { t, X } = SR.optics.boost([atanh(s.V[0]), 0, 0], f.by.nows.now - s.t, [-s.X[0], 0, 0]);
      all([t, X[0]], [0, -f.by.nows.away], 1e-7, JSON.stringify(params));
    }
    line.free();
    it.ship.free();
  }
});

test("horizon: what home does from 1/a on is on no now and has no echo while the engine is never off, and is there once it can be", () => {
  const ever = flight({ engine: "on", pull: 1, stop: 1.8 });
  const line = whole(ever);
  for (const t of [ever.edge * (1 + 1e-9), 1, 2, 50]) {
    assert.ok(place("nows", ever.pieces, null, [t, 0]).every(Number.isNaN), `home at ${t}`);
    assert.equal(place("radar", ever.pieces, null, [t, 0])[0], Infinity);
    assert.equal(line.radar(t, O).tauRecv, Infinity, "and SRKit says so");
  }
  const off = flight({ engine: "off", pull: 1, stop: 1.8 });
  for (const t of [1, 2, 50]) for (const chart of ["nows", "radar"]) assert.ok(place(chart, off.pieces, null, [t, 0]).every(Number.isFinite));
});

test("horizon: in the rest frame it is always 1/a behind, and home never looks further off than half of that, which is the oracle's", () => {
  const it = flight({ engine: "on", pull: 1, stop: 1.8 });
  for (const tau of [0.1, 1, 2, 3]) {
    const now = state(it.pieces, tau);
    for (const x of [0, 1, 7]) {
      const [time, far] = place("rest", it.pieces, now, [it.edge + x, x]);
      near(time - far, tau + it.edge, 1e-9, "a line of light through that place");
    }
    const [time, far] = place("seen", it.pieces, now, [(1 - exp(-it.a * tau)) / it.a, 0]);
    all([time - far, -far], [tau, (1 - exp(-it.a * tau)) ** 2 / (2 * it.a)], 1e-9);
  }
  oracle("SR-97", it.edge / 2);
});

// --- bell --------------------------------------------------------------------------------------------------------------------------

test("bell: aboard the rear ship the front one is as far as the string has to reach, by SRKit's boost, and by radar as SRKit's radar has it", () => {
  for (const params of [{ engines: "alike" }, { engines: "rigid" }, { engines: "alike", speed: 0.95, gap: 2, pull: 2 }]) {
    const it = build({ engines: "alike", speed: 0.9, gap: 1, pull: 1, give: 0.5, ...params });
    for (let i = 0; i <= 30; i++) {
      const { frame: f } = at("bell", { ...params, chart: "nows" }, (it.half * i) / 15);
      near(f.distance, f.string, 1e-9);
      near(f.lines.rear.x, f.events.rearOn.x, 1e-12, "the rear ship stands still");
      const s = it.lines.rear.atTau(f.lines.rear.tau);
      const { t, X } = SR.optics.boost([atanh(s.V[0]), 0, 0], f.lines.front.t - s.t, [f.lines.front.X - s.X[0], 0, 0]);
      all([t, X[0]], [0, f.distance], 1e-8);
      near(it.lines.front.tau(f.lines.front.t), f.lines.front.tau, 1e-9);
      const { frame: r } = at("bell", { ...params, chart: "radar" }, (it.half * i) / 15);
      const { tauSend, tauRecv } = it.lines.rear.radar(r.lines.front.t, [r.lines.front.X, 0, 0]);
      all([(tauSend + tauRecv) / 2, (tauRecv - tauSend) / 2], [r.lines.rear.tau, r.distance], 1e-8);
    }
  }
});

test("bell: aboard, the front ship ends γL away and stops γvL sooner, the kept distance stays, and its clock gains 1 + aL: the oracle's numbers", () => {
  const track = at("bell", { engines: "alike", speed: 0.8, gap: 1.2, chart: "nows" }, 1e9).frame;
  near(track.distance, 1.2 / 0.6, 1e-9);
  const unit = { engines: "alike", speed: tanh(1.5), gap: 40, pull: 1 / G, give: 0.5 };
  const it = build(unit);
  const mine = aboard(it, "nows");
  oracle("SR-156", mine.moment(1e2).lines.front.x - mine.moment(1e2).lines.rear.x);
  // By the now of the time τ the rear ship finds the front one's engine stop at (t, x), on the now through the pivot 1/a behind: tanh φ = T/X.
  const [T, X] = [sinh(1.5), 1 + 40 + cosh(1.5) - 1];
  near(mine.events.rearOff.s - mine.events.frontOff.s, 1.5 - atanh(T / X), 1e-9);
  const kept = { engines: "rigid", speed: 0.95, gap: 1, pull: 1 / G, give: 0.5 };
  const rigid = build(kept);
  const own = aboard(rigid, "nows");
  for (const s of [-1, -0.3, 0, 0.4, 2]) near(own.moment(s).lines.front.x - own.moment(s).lines.rear.x, 1, 1e-9);
  const start = own.events.rearOn.s;
  oracle("SR-138", own.moment(start + 1).lines.front.tau);
  // By radar a front ship kept at 1 by a rear one that has pulled for long is at ln(1 + aL)/a.
  const long = { ...kept, speed: 0.999999 };
  const far = aboard(build(long), "radar");
  const mid = far.moment(far.events.rearOn.s + 3).lines;
  near(mid.front.x - mid.rear.x, log(2), 1e-9);
});

test("bell: to go over to the rear ship changes nothing of what a steady rider has, and the way there ends in both", () => {
  for (const ride of [0, 0.4, 1]) {
    const steady = at("bell", { ride }, 3).frame;
    const { views } = at("bell", { ride, chart: "nows" }, 3).frame;
    assert.deepEqual(views.steady.events, steady.events);
    assert.equal(views.steady.distance, steady.distance);
    const [a, b] = [views.steady, views.nows];
    for (const [share, one] of [[0, a], [1, b]]) {
      const it = between(a, b, share);
      for (const k of ["rear", "front"]) {
        near(it.lines[k].x, one.lines[k].x, 1e-12);
        for (const p of one.paths[k]) near(it.paths[k].find(([s]) => s === p[0])[1], p[1], 1e-12);
      }
      for (const [k, e] of Object.entries(it.events)) all([e.s, e.x], [one.events[k].s, one.events[k].x], 1e-12);
    }
  }
});

test("bell: the way of each ship is drawn within a fifth of a point of the true one, in every frame", () => {
  for (const params of [{}, { speed: 0.95, gap: 2, pull: 2 }, { engines: "rigid", pull: 2 }, { ride: 1 }]) for (const chart of ["steady", "nows", "radar"]) {
    const it = at("bell", { ...params, chart }, 0);
    const { paths: { front, rear }, half } = it.frame;
    const scale = 400 / (2 * half); // points to a year, in a tall picture
    const width = it.end;
    for (const [k, way] of [["front", front], ["rear", rear]]) for (let i = 0; i < 400; i++) {
      it.seek((width * (i + 0.37)) / 400);
      const { s, lines } = it.frame;
      const n = Math.max(1, way.findIndex(([time]) => time >= s));
      const [[s0, x0], [s1, x1]] = [way[n - 1], way[n]];
      const off = Math.abs((x1 - x0) * (s - s0) - (lines[k].x - x0) * (s1 - s0)) / Math.max(hypot(x1 - x0, s1 - s0), 1e-12);
      assert.ok(off * scale < 0.2, `${JSON.stringify(params)}, ${chart}, ${k}: ${off * scale} at ${s}`);
    }
  }
});

test("bell: whoever tells it, the string breaks at one event, and all that happens is in the picture", () => {
  for (const params of [{}, { speed: 0.95, gap: 2, pull: 2 }, { speed: 0.5, give: 0.05 }, { engines: "rigid" }]) for (const chart of ["steady", "nows", "radar"]) {
    const it = at("bell", { ...params, chart }, 0);
    const { events, half } = it.frame;
    for (const [k, e] of Object.entries(events)) assert.ok(Math.abs(e.s) < half, `${JSON.stringify(params)}, ${chart}: ${k} at ${e.s} of ${half}`);
    if (!events.snap) continue;
    it.seek(events.snap.s + half - 1e-6);
    assert.equal(it.frame.broken, false);
    it.seek(events.snap.s + half + 1e-6);
    assert.equal(it.frame.broken, true);
    if (chart === "nows") near(it.frame.string, it.params.gap * (1 + it.params.give), 1e-4);
  }
});

// --- both --------------------------------------------------------------------------------------------------------------------------

const drawn = (demo, it, w, h, more = {}) => {
  const bad = [];
  const words = [];
  const note = (name) => (...rest) => {
    if (name === "fillText") words.push(rest[0]);
    if (rest.some((v) => typeof v === "number" && !Number.isFinite(v)) || (name === "arc" && rest[2] < 0)) bad.push([name, ...rest]); // a canvas stops at a radius below nothing
  };
  const c = new Proxy({}, { get: (_, k) => (k === "measureText" ? (text) => ({ width: 6 * text.length }) : note(k)), set: () => true });
  demo.pictures.stage.still(c, { frame: it.frame, params: it.params, t: it.t, w, h, theme: themeOf("light"), keep: {}, hands: false, room: 0, head: 0, ratio: 1, ...more });
  return { bad, words };
};

test("every frame draws at every moment, in any size and on the way from another, with no number missing", () => {
  for (const params of [{}, { pull: 3 }, { engine: "off", stop: 0.5 }, { engine: "off", stop: 3, pull: 3 }]) for (const [chart] of CHARTS) for (const ride of [0, 0.01, 0.5, 1]) {
    const it = run("horizon", { ...params, chart }, { seed: 1 });
    for (const share of [0, 1e-4, 0.5, 1]) for (const [w, h] of [[320, 200], [900, 560]]) for (const was of [null, { chart: "radar", share: 0.3 }, { chart: "rest", share: 0.3 }]) {
      it.seek(share * it.end);
      assert.deepEqual(drawn(horizon, it, w, h, { was, params: { ...it.params, ride } }).bad, [], `${JSON.stringify(params)}, ${chart}, ${ride}, ${share}, ${JSON.stringify(was)}`);
    }
  }
  for (const engines of ["alike", "rigid"]) for (const chart of ["steady", "nows", "radar"]) for (const ride of [0, 1]) {
    const it = run("bell", { engines, chart, ride }, { seed: 1 });
    for (const share of [0, 0.4, 0.6, 1]) for (const was of [null, { chart: "steady", share: 0.3 }, { chart: "radar", share: 0.6 }]) {
      it.seek(share * it.end);
      assert.deepEqual(drawn(bell, it, 340, 300, { was }).bad, [], `${engines}, ${chart}, ${share}`);
    }
  }
});

test("bell: on the way from one frame to another the string breaks when that picture's own now gets to its break", () => {
  const all = ["steady", "radar", "nows"];
  for (const params of [{}, { ride: 0.5 }, { speed: 0.95, gap: 2, pull: 2 }]) for (const from of all) for (const chart of all) {
    if (from === chart) continue;
    const it = at("bell", { ...params, chart }, 0);
    const { views, half } = it.frame;
    const [a, b] = [views[from].events.snap.s, views[chart].events.snap.s].sort((p, q) => p - q);
    for (const share of [0.02, 0.5, 0.98]) for (let i = -1; i <= 11; i++) {
      it.seek(half + a + ((b - a) * i) / 10);
      const shown = between(it.frame.views[from], it.frame, share);
      assert.equal(shown.broken, shown.s >= shown.events.snap.s - 1e-9);
      assert.deepEqual(drawn(bell, it, 900, 560, { was: { chart: from, share } }).bad, [], `${from} to ${chart}, ${share}, at ${it.t}`);
    }
  }
  // The one that the review found.
  const it = at("bell", {}, 2.315866051616199);
  assert.deepEqual(drawn(bell, it, 900, 560, { was: { chart: "radar", share: 0.02 } }).bad, []);
});

test("the words have a number for all that they say, in every frame", () => {
  const sets = { horizon: [{}, { engine: "off" }].flatMap((p) => CHARTS.flatMap(([chart]) => ["home", "ship"].map((frame) => ({ ...p, chart, frame })))),
    bell: ["alike", "rigid"].flatMap((engines) => ["steady", "nows", "radar"].map((chart) => ({ engines, chart }))) };
  for (const [name, list] of Object.entries(sets)) for (const params of list) {
    const it = run(name, params, { seed: 1 });
    for (let i = 0; i <= 12; i++) {
      it.seek((it.end * i) / 12);
      const say = Object.assign((v, _, own) => { assert.ok(Number.isFinite(v), `${name} ${JSON.stringify(params)}: ${own}`); return own ?? String(v); }, { called: () => "", as: (_, v) => v });
      const told = it.demo.tell(it.frame, it.params, say);
      assert.doesNotMatch(JSON.stringify(told), /NaN|undefined|Infinity|null light/, `${name} ${JSON.stringify(params)}`);
    }
  }
});

test("an old link shows what it showed, and a new one says its frame", () => {
  for (const [demo, old, now] of [[horizon, "?engine=off&stop=2&time=1", { frame: "home", chart: "radar" }], [bell, "?ride=1&speed=0.8", { ride: 1, chart: "steady" }]]) {
    const given = settled(demo, read(demo, old).options.params);
    for (const [k, v] of Object.entries(now)) assert.equal(given[k], v, `${demo.name}: ${k}`);
  }
});

test("bell: to take the handle keeps to one speed again, and horizon goes over by the key F", async () => {
  const open = async (name, params) => {
    parse('<body><div id="a"></div></body>');
    const view = mount($("a"), name, { seed: 1, play: false, params });
    settle([$("a")]);
    await pass(2);
    return view;
  };
  const b = await open("bell", { chart: "nows" });
  const { canvas } = b.main;
  const { width, height } = canvas.getBoundingClientRect();
  let took = false;
  for (let y = height; y > height / 2 && !took; y -= 4) {
    const e = { pointerId: 1, pointerType: "mouse", button: 0, clientX: width / 2, clientY: y };
    canvas.fire("pointerdown", e);
    canvas.fire("pointerup", e);
    took = b.params.chart === "steady";
  }
  assert.ok(took);
  near(b.params.ride, 0.5, 0.02);
  b.destroy();
  const h = await open("horizon", {});
  h.main.canvas.fire("keydown", { key: "f" });
  await pass(1);
  assert.equal(h.params.frame, "ship");
  assert.match(asLink(h), /frame=ship/);
  h.destroy();
});

test("horizon: the ship goes where it is dragged along its line, in every frame", () => {
  const shown = (params, t) => { const it = at("horizon", params, t); return { frame: it.frame, params: it.params, t: it.t, w: 800, h: 500, room: 0, head: 0, keep: {}, hands: true }; };
  for (const frame of ["home", "ship"]) for (const chart of ["radar", "nows"]) for (const engine of ["on", "off"]) {
    const it = shown({ frame, chart, engine }, 1.5);
    const where = layout(it).at;
    const point = (tau) => { const s = state(it.frame.pieces, tau); const [x, y] = where([s.t, s.x]); return { x, y }; };
    const pull = onShip(point(1.5), it);
    for (const tau of [0, 0.4, 1.2, 2, 3]) near(pull(point(tau)), tau, 2e-3, `${frame}, ${chart}`);
    near(onShip(point(2.5), it)(point(2.5)), 2.5, 2e-3, "a press on its way takes it there");
    assert.equal(onShip({ x: 790, y: 20 }, it), null);
  }
  for (const chart of ["rest", "seen"]) {
    const it = shown({ frame: "ship", chart }, 2);
    const [x, y] = layout(it).at([it.frame.t, it.frame.x]);
    const pull = onShip({ x, y }, it);
    near(pull({ x, y }), 2);
    assert.ok(pull({ x, y: y - 50 }) > 2.2 && pull({ x, y: y + 2000 }) === 0 && pull({ x, y: y - 2000 }) === it.frame.reach);
  }
});
