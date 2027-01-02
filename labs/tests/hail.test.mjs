// The game of the lab "hail": what it says of light is true, every level can be had in full, and what somebody did before still counts.
//
//     node --test labs/tests/hail.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { $, parse, run as pass, settle } from "./page.mjs";
import { mount } from "../index.js";
import lab from "../hail.js";
import { asLink } from "../kit/advanced.js";
import { read } from "../kit/given.js";
import { Run, randomFrom } from "../kit/run.js";
import SR from "../srkit.js";
import { locked, nearest } from "../parts/hailed.js";
import { FLASH, Game, KINDS, LEVELS, REACH, WIDE, behind, meet, seen, shipOf, stopped } from "../parts/hailing.js";
import { faces, mirrored, path, shown, shownAt, spot, strike } from "../parts/mirrors.js";
import { LASTS, Missile, SPEED } from "../parts/missile.js";

const near = (a, b, by = 1e-9, words = "") => assert.ok(Math.abs(a - b) <= by, `${words} ${a}, not ${b}`);
/** Somebody who knows where every ship will be, and acts every `think` of their own seconds. */
function played(params, { think = 0.4, seed = 1, off = 0, seconds = 300 } = {}) {
  const game = new Game({ level: 1, ...params }, randomFrom(seed));
  game.begin();
  for (let s = 0; s < seconds && !game.over; s += think) {
    const X = game.ready && game.best();
    if (X) game.hail(X[0] * Math.cos(off) - X[1] * Math.sin(off), X[0] * Math.sin(off) + X[1] * Math.cos(off));
    game.advance(think * game.pace);
  }
  return game;
}

/** The worldline of the first ship of level 1, which no game gives away. */
function shipOfFirst() {
  return shipOf(LEVELS[0].ships(randomFrom(LEVELS[0].seed))[0]).line;
}

test("every way of a ship is one unbroken worldline, slower than light, that comes onto the map and leaves it when it says", () => {
  const random = randomFrom(4);
  for (const kind of KINDS) for (let i = 0; i < 30; i++) {
    const way = { kind, at: 20, speed: 0.2 + 0.7 * random(), turn: 7 * random(), near: 1.6 + 3 * random(), side: random() < 0.5 ? 1 : -1, bend: 1.3 + 0.7 * random(), round: [Math.PI / 2, Math.PI, 2 * Math.PI][i % 3], turns: [0, 1, 2].map(() => ({ after: 2 + 2 * random(), by: 2.4 * random() - 1.2 })) };
    const { line, into, out } = shipOf(way);
    assert.ok(line.continuous(1e-7, 1e-7) && line.vmax() < 1, `${JSON.stringify(way)}`);
    near(Math.hypot(...line.at(into).X), REACH, 1e-7, kind);
    near(Math.hypot(...line.at(out).X), REACH, 1e-7, kind);
    for (let s = 0.02; s < 1; s += 0.02) assert.ok(Math.hypot(...line.at(into + s * (out - into)).X) < REACH + 1e-7, `${kind}: on the map between`);
    line.free();
  }
});

test("the picture of a pulse, at half the speed of light, and the picture of the ship touch in the moment in which the answer is here", () => {
  const random = randomFrom(9);
  for (const kind of KINDS) for (let i = 0; i < 20; i++) {
    const ship = shipOf({ kind, at: 9, speed: 0.3 + 0.6 * random(), turn: 7 * random(), near: 2 + 2 * random(), side: 1, turns: [{ after: 3, by: 1 }] });
    const t = ship.at + random() * (ship.gone - ship.at);
    const it = meet(ship.line, t, [1, 0, 0]);
    near(it.far, it.met - t, 1e-8, "light gets there");
    near((it.back - t) / 2, it.far, 1e-8, "and is seen there at twice that");
    const then = seen(ship.line, it.back);
    then.X.forEach((v, k) => near(v, it.X[k], 1e-6, "where the ship is seen"));
    assert.ok(meet(ship.line, t, it.X).hit);
    // A beam that is off by a little less than its width still meets it, and by a little more does not. The side is told too.
    const turned = (a) => [it.X[0] * Math.cos(a) - it.X[1] * Math.sin(a), it.X[0] * Math.sin(a) + it.X[1] * Math.cos(a), 0];
    const edge = Math.asin(WIDE / it.far);
    assert.ok(meet(ship.line, t, turned(0.98 * edge)).hit && !meet(ship.line, t, turned(1.02 * edge)).hit);
    assert.notEqual(meet(ship.line, t, turned(0.1)).ahead, meet(ship.line, t, turned(-0.1)).ahead);
    ship.line.free();
  }
});

test("a ship is seen to come faster than light and to go at less than half of it", () => {
  for (const v of [0.3, 0.6, 0.8]) {
    const { line } = shipOf({ kind: "straight", at: 0, speed: v, turn: 0, near: 1e-6, side: 1 });
    const pace = (t) => (Math.hypot(...seen(line, t + 0.01).X) - Math.hypot(...seen(line, t).X)) / 0.01;
    near(pace(0.5), -v / (1 - v), 1e-3);
    near(pace(40), v / (1 + v), 1e-3);
    line.free();
  }
});

test("a rock stops a beam where it touches it, and hides what is behind it", () => {
  const rocks = [{ X: [4, 0, 0], r: 1 }];
  near(stopped(rocks, [1, 0, 0]), 3);
  assert.equal(stopped(rocks, [-1, 0, 0]), Infinity);
  assert.equal(stopped(rocks, [0, 1, 0]), Infinity);
  assert.ok(behind(rocks, [6, 0, 0]) && !behind(rocks, [2, 0, 0]) && !behind(rocks, [6, 3, 0]));
});

test("somebody who knows where every ship will be finishes each level, and gets all there is to get", () => {
  LEVELS.forEach(({ name }, i) => {
    const game = played({ level: i + 1 });
    assert.deepEqual(game.over?.goals, { done: true, clean: true, chain: true }, `${i + 1} ${name}: ${game.hits} answers, ${game.lost} gone, chain ${game.longest}`);
    assert.equal(game.hits, game.count);
    assert.ok(game.t / game.pace < 75, `${name} takes ${game.t / game.pace} s`);
    game.destroy();
  });
});
test("whoever aims at what is seen loses, and so does whoever does nothing", () => {
  const at = new Game({ level: 3 }, randomFrom(1));
  at.begin();
  for (let s = 0; s < 200 && !at.over; s += 0.4) {
    const ship = at.frame().ships.find((it) => it.got === null);
    if (ship && at.ready) at.hail(ship.X[0], ship.X[1]);
    at.advance(0.4 * at.pace);
  }
  assert.ok(at.over && !at.over.won, `${at.hits} of ${at.count}`);
  for (const game of ["levels", "endless"]) {
    const it = new Game({ game, level: 1 }, randomFrom(2));
    it.begin();
    it.advance(400);
    assert.deepEqual([it.over.won, it.lost, it.points, it.lives], [false, 3, 0, 0]);
  }
});
test("a level is the same each time, and the game without end another one", () => {
  const ways = (params, seed) => JSON.stringify(played(params, { seed, seconds: 12 }).frame().ships.map((s) => s.X));
  assert.equal(ways({ level: 4 }, 1), ways({ level: 4 }, 2));
  assert.notEqual(ways({ game: "endless" }, 1), ways({ game: "endless" }, 2));
  assert.equal(ways({ game: "endless" }, 3), ways({ game: "endless" }, 3));
});
test("the game without end gets harder, and holds no more ships than it needs", () => {
  const good = played({ game: "endless" }, { think: 0.4, seconds: 60 });
  assert.ok(good.hits > 15 && !good.over);
  good.destroy();
  const long = played({ game: "endless" }, { think: 0.7, seconds: 900 });
  assert.ok(long.over, "even somebody who knows everything, and is no faster than a hand, ends some time");
  assert.ok(long.frame().ships.length < 25);
  long.destroy();
});
test("nothing that the player cannot know yet changes what is seen: a pulse that will hit looks like one that will not", () => {
  const look = (turn) => {
    const game = new Game({ level: 1 }, randomFrom(1));
    game.begin();
    game.advance(24);
    const X = game.best();
    game.hail(X[0] * Math.cos(turn) - X[1] * Math.sin(turn), X[0] * Math.sin(turn) + X[1] * Math.cos(turn));
    game.advance(1);
    const { ships, points, chain, hits, stored, pulses } = game.frame();
    return { same: JSON.stringify({ ships, points, chain, hits, stored, told: pulses.map((p) => p.told) }), game };
  };
  const [hit, miss] = [look(0), look(0.6)];
  assert.equal(hit.same, miss.same);
  for (const { game } of [hit, miss]) game.advance(20);
  assert.ok(hit.game.hits === 1 && miss.game.hits === 0);
});
test("a second pulse at a ship that the first one gets to costs no chain, and one past everybody does", () => {
  for (const [turn, chain] of [[0, 1], [1.2, 0]]) {
    const game = new Game({ level: 1 }, randomFrom(1));
    game.begin();
    game.advance(20);
    const X = game.best();
    game.hail(...X);
    game.advance(0.2);
    const Y = meet(shipOfFirst(), game.t, X).X;
    game.hail(Y[0] * Math.cos(turn) - Y[1] * Math.sin(turn), Y[0] * Math.sin(turn) + Y[1] * Math.cos(turn));
    game.advance(19);
    assert.deepEqual([game.hits, game.chain, game.sent], [1, chain, 2]);
    game.destroy();
  }
});
test("a flash is heard nearby only, and by all at once", () => {
  let [flashes, heard] = [0, 0];
  const game = new Game({ level: 8 }, randomFrom(1));
  game.begin();
  for (let s = 0; s < 80 && !game.over; s += 0.3) {
    game.flashes = 1;
    const was = game.sent;
    const open = game.frame().ships.filter((it) => it.got === null && it.comes && Math.hypot(...it.aim) < FLASH && !behind(game.rocks, it.aim));
    if (open.some((it) => !it.lamps)) game.flash();
    flashes += game.sent - was;
    game.advance(0.3 * game.pace);
  }
  for (const m of game.marks) if (m.kind === "answer") assert.ok(m.far <= FLASH + 1e-9);
  heard = game.hits;
  assert.ok(flashes > 5 && heard > 5, `${flashes} flashes, ${heard} answers`);
  game.destroy();
});

test("an old link still gives one ship at a time, and a new one says which game it is", async () => {
  assert.equal(read(lab, "?speed=0.8&way=round").options.params.game, "one");
  assert.equal(read(lab, "?help=yes").options.params.game, "one");
  // What the button for a link gave until then, with every setting as it starts: see `pairs` in labs/kit/advanced.js.
  for (const old of ["?seed=4", "?time=5.4&seed=4"]) assert.deepEqual(read(lab, old).options.params, { game: "one" });
  for (const now of ["", "?theme=paper", "?buttons=off"]) assert.deepEqual(read(lab, now).options.params, {});
  assert.deepEqual(read(lab, "?game=levels&time=5.4&seed=4").options.params, { game: "levels" });
  assert.deepEqual(read(lab, "?level=3&seed=4").options.params, { level: 3 });
  for (const params of [{}, { game: "endless" }, { help: "yes" }, { level: 5 }, { game: "one", speed: 0.3 }]) {
    const { view } = await open(params);
    const { params: back } = read(lab, `?${asLink(view)}`).options;
    assert.deepEqual({ ...new Run(lab, {}).params, ...back }, view.params);
    view.destroy();
  }
});

test("a link to a time that is absurdly far off costs no more than hours of the show, and it plays on from there", () => {
  for (const params of [{ game: "endless" }, { level: 1 }, { game: "one" }]) {
    const run = new Run(lab, params, { seed: 1 });
    const from = performance.now();
    run.seek(1e9);
    for (let i = 0; i < 60; i++) run.advance(1);
    assert.ok(performance.now() - from < 2000, `${JSON.stringify(params)}: ${performance.now() - from} ms`);
    assert.equal(run.t, 1e9 + 60);
    assert.ok(run.frame.ships.length > 0 && run.frame.sent > 0);
    for (const t of [1e13, 1e17, 1e300]) { // where adding a second to a number changes nothing
      const far = new Run(lab, params, { seed: 1 });
      far.seek(t);
      far.advance(1);
      assert.ok(far.frame.t <= 1e12);
    }
  }
});

test("the show before a game begins again on the same clock, and costs no more than the time that goes by", () => {
  const [whole, cut] = [0, 1].map(() => new Game({ level: 1 }, randomFrom(1)));
  let shows = 0;
  whole.advance(700);
  for (let i = 0; i < 700; i++) {
    const { hits } = cut;
    cut.advance(1);
    if (cut.hits < hits) shows++;
  }
  assert.ok(shows >= 2 && shows < 8, `${shows} shows in 700 s`);
  assert.equal(cut.t, 700);
  assert.deepEqual([whole.t, whole.hits, whole.points], [cut.t, cut.hits, cut.points]);
  near(whole.frame().ships.length, cut.frame().ships.length);
  for (const it of [whole, cut]) it.destroy();
});
test("nothing new comes once a game without end is over, however long its result stays there", () => {
  const live = SR.wl.live();
  const game = new Game({ game: "endless" }, randomFrom(2));
  game.begin();
  game.advance(400);
  assert.ok(game.over);
  const { count } = game;
  for (let i = 0; i < 100; i++) game.advance(50);
  assert.equal(game.count, count);
  game.destroy();
  assert.equal(SR.wl.live(), live, "and every worldline is let go of");
});
test("from one ship at a time there is a way back to the levels", () => {
  const run = new Run(lab, { game: "one" }, { seed: 1 });
  run.set({ game: "levels" });
  assert.equal(run.frame.many, true);
  run.set({ game: "endless" });
  assert.equal(run.frame.endless, true);
  run.set({ game: "one" });
  assert.ok(!run.frame.many);
});
test("a pulse is heard when it is sent, and each thing once", () => {
  for (const pause of [0, 0.1]) {
    const run = new Run(lab, {}, { seed: 1 });
    const shown = () => ({ frame: run.frame, t: run.t, params: run.params });
    run.act("begin");
    run.advance(20);
    const notes = [];
    let was = shown();
    for (let i = 0; i < 60; i++) {
      if (i === 3) run.act("hail", ...was.frame.ships[0].aim); // acts come first, and time goes on in the same message or in the next one
      if (i !== 3 || pause) run.advance(0.3);
      const now = shown();
      notes.push(...lab.sound.hear(now, was));
      was = now;
    }
    assert.deepEqual(notes.map(({ body }) => body), ["tick", "tone", "knock"]);
  }
});

const open = async (params = {}) => {
  parse('<body><div id="a"></div></body>');
  const view = mount($("a"), "hail", { seed: 1, params, buttons: true });
  settle([$("a")]);
  await pass(2);
  const { canvas } = view.main;
  return { view, canvas, key: (name) => canvas.fire("keydown", { key: name }).stopped === true };
};
test("a level can be finished from the keyboard, with the arrows from ship to ship, and the best of it is kept", async () => {
  const kept = {};
  globalThis.localStorage = { getItem: (key) => kept[key] ?? null, setItem: (key, text) => (kept[key] = text) };
  const { view, key } = await open({ level: 2 });
  assert.ok(key(" "), "the space bar starts it");
  await pass(1);
  view.speed = 1;
  for (let i = 0; i < 9000 && !view.shown.frame.over; i++) {
    const { frame } = view.shown;
    const it = frame.ships.filter((s) => s.got === null && s.comes && !frame.pulses.some((p) => !p.told && p.for === s)).toSorted((a, b) => a.goes - b.goes)[0];
    if (i % 24 === 0 && it && frame.ready) {
      key("ArrowUp");
      const { keep } = view.main;
      const off = Math.atan2(it.aim[1], it.aim[0]) - keep.turn.angle;
      const presses = Math.round(Math.atan2(Math.sin(off), Math.cos(off)) / (Math.PI / 90));
      for (let n = 0; n < Math.abs(presses); n++) { key(presses > 0 ? "ArrowLeft" : "ArrowRight"); keep.held = null; }
      key(" ");
    }
    await pass(1);
  }
  const { frame } = view.shown;
  assert.ok(frame.over && frame.won, `${frame.hits} answers, ${frame.lost} gone`);
  await pass(3);
  const best = JSON.parse(kept["srkit-best-hail"])[LEVELS[1].name];
  assert.equal(best.points, frame.points);
  assert.ok(best.goals.done);
  assert.ok(!key("ArrowLeft"), "an arrow that is still held leaves the result there");
  assert.ok(key("Enter"));
  await pass(2);
  assert.deepEqual([view.params.level, view.shown.frame.over, view.shown.frame.playing], [3, false, true], "on to the next level");
  assert.ok(key("r"));
  await pass(2);
  assert.ok(view.shown.frame.t < 1);
  view.destroy();
  delete globalThis.localStorage;
});
test("a press sends at once with a mouse and when the finger lifts with a hand, and one on a number goes to that level", async () => {
  const { view, canvas } = await open();
  const at = (clientX, clientY, pointerType) => ({ clientX, clientY, pointerId: 1, pointerType, button: 0 });
  canvas.fire("pointerdown", at(200, 60, "mouse"));
  canvas.fire("pointerup", at(200, 60, "mouse"));
  await pass(2);
  assert.ok(view.shown.frame.playing && view.shown.frame.sent === 0);
  canvas.fire("pointerdown", at(200, 60, "mouse"));
  await pass(2);
  assert.equal(view.shown.frame.sent, 1);
  canvas.fire("pointerup", at(200, 60, "mouse"));
  canvas.fire("pointerdown", at(100, 60, "touch"));
  await pass(2);
  assert.equal(view.shown.frame.sent, 1);
  canvas.fire("pointerup", at(100, 60, "touch"));
  await pass(2);
  assert.equal(view.shown.frame.sent, 2);
  view.destroy();
});

// --- mirrors, missiles and wary ships ---------------------------------------------------------------------------------------------
const BOXES = LEVELS.filter((l) => l.mirrors).map((l) => l.rocks);
const unit = (a) => [Math.cos(a), Math.sin(a), 0];

test("a beam leaves a mirror as steeply as it came, and its light is as late everywhere as from the image of the player", () => {
  let [bent, twice] = [0, 0];
  for (const rocks of BOXES) for (let i = 0; i < 720; i++) {
    const legs = path(rocks, unit((i * Math.PI) / 360), REACH);
    legs.forEach((leg, k) => {
      near(Math.hypot(leg.way[0], leg.way[1]), 1);
      const end = leg.from.map((v, j) => v + (leg.s1 - leg.s0) * leg.way[j]);
      assert.ok(Math.hypot(...end) <= REACH + 1e-9);
      for (const P of [leg.from, end]) near(Math.hypot(P[0] - leg.image[0], P[1] - leg.image[1]), P === end ? leg.s1 : leg.s0, 1e-9, "from the image");
      if (!k) return;
      bent++;
      const { n } = strike(rocks, legs[k - 1].from, legs[k - 1].way);
      const dot = (u) => u[0] * n[0] + u[1] * n[1];
      const side = (u) => u[0] * n[1] - u[1] * n[0];
      near(dot(leg.way), -dot(legs[k - 1].way));
      near(side(leg.way), side(legs[k - 1].way));
    });
    if (legs.length > 2) twice++;
    // What is seen of it never runs back, and is at each place when light straight from there is here.
    const all = legs.at(-1).s1;
    for (let was = 0, age = 0.3; age < 2 * all; age += 0.7) {
      const s = shown(legs, age);
      assert.ok(s >= was - 1e-9);
      if (s < all - 1e-6) near(shownAt(legs, s), age, 1e-6);
      was = s;
    }
  }
  assert.ok(bent > 100 && twice > 0, `${bent} bounces, ${twice} ways with two`);
  for (const { a, n } of faces(BOXES[0][0])) near(Math.hypot(...mirrored(mirrored([1, 2, 0], a, n), a, n).map((v, i) => v - [1, 2, 0][i])), 0, 1e-12);
});
test("a ship met round a corner was there when the light had gone all the way, and counts twice", () => {
  const game = new Game({ level: 9 }, randomFrom(1));
  game.begin();
  let met = 0;
  for (let s = 0; s < 60 && !game.over; s += 0.2) {
    const way = game.ready && game.corner();
    if (way) {
      const before = game.corners;
      const t = game.t;
      const legs = path(game.rocks, way, REACH);
      const { X, far, met: when } = meet(shipAt(game, t, legs[1]).line, t, legs[1].way, legs[1].image);
      near(far, when - t, 1e-7);
      near(Math.hypot(...spot(legs, far).map((v, i) => v - X[i])), 0, 1e-6, "on the beam");
      game.hail(...way);
      game.advance(2 * REACH);
      if (game.corners > before) met++;
    }
    game.advance(0.2 * game.pace);
  }
  assert.ok(met > 2, `${met}`);
  game.destroy();
});
/** A ship of level 9 that light sent at `t` meets on this stretch. */
function shipAt(game, t, leg) {
  return LEVELS[8].ships(randomFrom(LEVELS[8].seed)).map(shipOf).find(({ line }) => {
    const it = meet(line, t, leg.way, leg.image);
    return it.miss < 1e-6 && it.far > leg.s0 && it.far < leg.s1;
  });
}
test("a missile is slower than light, steers only by light that has got to it, and is out of fuel when its own clock says so", () => {
  const random = randomFrom(3);
  let caught = 0;
  for (let i = 0; i < 40; i++) {
    const way = { kind: "straight", at: 9, speed: 0.3 + 0.3 * random(), turn: 7 * random(), near: 2 + 2 * random(), side: 1 };
    const [a, b] = [shipOf(way), shipOf(way)];
    const [one, two] = [a, b].map((ship) => new Missile(14, seen(ship.line, 14).X, ship));
    // The second ship turns off at 17. Until light from there is at the missile, both fly the same way.
    const game = b.line.at(17).X;
    const V = b.line.at(17).V;
    const late = SR.Worldline.from([SR.seg.mk.lin(-400, 17, b.line.at(-400).X, V), SR.seg.mk.lin(17, 800, game, [-V[1], V[0], 0])], b.into, 0);
    b.line.free();
    b.line = late;
    while (!one.end) one.step([]);
    while (!two.end) two.step([]);
    for (const [k, { t, X }] of one.track.entries()) {
      if (k) near(Math.hypot(...X.map((v, j) => v - one.track[k - 1].X[j])) / (t - one.track[k - 1].t), SPEED, 1e-9);
      if (k && two.track[k] && t - 0.1 - 17 < Math.hypot(...one.track[k - 1].X.map((v, j) => v - game[j])) - 1e-9) assert.deepEqual(two.track[k], one.track[k]);
    }
    assert.ok(one.end.t - 14 <= LASTS + 0.11);
    if (one.end.how === "caught") caught++;
    for (const it of [a, b]) it.line.free();
  }
  assert.ok(caught > 30, `${caught} of 40`);
  near(LASTS, 8 / 0.6, 1e-9);
});
test("a wary ship never dodges light that hits, turns after a miss once it can know, and is seen to turn only when its light is here", () => {
  let turned = 0;
  for (const off of [0, 1]) {
    const game = new Game({ level: 11 }, randomFrom(1));
    game.begin();
    for (let s = 0; s < 100 && !game.over; s += 0.5) {
      const X = game.ready && game.best();
      if (X) {
        const a = Math.atan2(X[1], X[0]) + (off * 1) / Math.hypot(...X); // a light-second beside it
        const before = game.turns;
        game.hail(Math.cos(a), Math.sin(a));
        game.advance(0.9 * Math.hypot(...X)); // the light is not there yet
        if (!off || before === 0) assert.equal(game.turns, before);
      }
      game.advance(0.5 * game.pace);
    }
    if (off) turned = game.turns;
    else assert.deepEqual([game.turns, game.over.goals.clean], [0, true]);
    for (const m of game.marks) if (m.kind === "turned") assert.ok(Math.hypot(...m.X) > 0);
    game.destroy();
  }
  assert.ok(turned > 3, `${turned} turned`);
});
test("what a ship did before it turned stays as it was seen, and its worldline is unbroken", () => {
  const game = new Game({ level: 11 }, randomFrom(1));
  game.begin();
  const past = [];
  for (let s = 0; s < 400 && !game.over; s++) {
    const X = s % 20 === 0 && game.ready && game.best();
    if (X) game.hail(X[0] - X[1] / Math.hypot(...X), X[1] + X[0] / Math.hypot(...X));
    game.advance(0.25);
    for (const it of game.frame().ships) {
      assert.ok(Math.hypot(...it.V) < 1);
      past.push({ t: game.t, X: it.X });
    }
  }
  // No picture of a ship leaps: between two looks it goes no further than a picture can at this speed.
  const by = new Map();
  for (const { t, X } of past) by.set(t, [...(by.get(t) ?? []), X]);
  const times = [...by.keys()];
  for (let i = 1; i < times.length; i++) for (const X of by.get(times[i])) {
    const nearest = Math.min(...by.get(times[i - 1]).map((Y) => Math.hypot(X[0] - Y[0], X[1] - Y[1])), REACH - Math.hypot(...X) + 0.3);
    assert.ok(nearest < 0.9, `${nearest} at ${times[i]}`);
  }
  assert.ok(game.turns > 2);
  game.destroy();
});
test("a missile takes three pulses, keeps the chain as it is, and missiles alone do not get through the level of the wary ones", () => {
  const game = new Game({ level: 11 }, randomFrom(1));
  game.begin();
  for (let s = 0; s < 200 && !game.over; s += 0.5) {
    const it = nearest(game.frame(), [1, 0]);
    if (it && game.stored() >= 3) {
      const was = game.stored();
      game.arm();
      game.hail(it.X[0], it.X[1]);
      near(game.stored(), was - 3, 1e-9);
      assert.ok(!game.armed);
    }
    game.advance(0.5 * game.pace);
  }
  assert.ok(game.caught > 2 && game.longest === 0 && !game.over.won, `${game.caught} caught`);
  game.destroy();
  const plain = new Game({ level: 1 }, randomFrom(1));
  plain.begin();
  plain.arm();
  assert.ok(!plain.armed, "a level without them has none");
  plain.destroy();
});
test("the aim assist gets every ship from a press anywhere near it, and a game with it is not kept", async () => {
  const game = new Game({ level: 3 }, randomFrom(1));
  game.begin();
  for (let s = 0; s < 100 && !game.over; s += 0.4) {
    const f = game.frame();
    const it = f.ships.find((q) => q.got === null && q.comes);
    if (it && game.ready && !f.pulses.some((p) => !p.told)) game.hail(...locked(f, it.X));
    game.advance(0.4 * game.pace);
  }
  assert.equal(game.hits, game.sent);
  assert.ok(game.over.won);
  game.destroy();
  // From the keyboard, with the assist only for a while: what it did counts for the whole game.
  const kept = {};
  globalThis.localStorage = { getItem: (key) => kept[key] ?? null, setItem: (key, text) => (kept[key] = text) };
  const { view, key } = await open({ level: 1, help: "lock" });
  key(" ");
  await pass(1);
  for (let i = 0; i < 6000 && !view.shown.frame.over; i++) {
    const { frame } = view.shown;
    if (frame.hits === 3) view.set({ help: "no" });
    if (view.params.help === "lock" && i % 24 === 0 && frame.ships.some((q) => q.got === null && q.comes) && !frame.pulses.some((p) => !p.told)) key(" ");
    await pass(1);
  }
  await pass(3);
  assert.ok(view.shown.frame.over && view.shown.frame.hits >= 3);
  assert.equal(kept["srkit-best-hail"], undefined);
  view.destroy();
  delete globalThis.localStorage;
});
test("a missile still has its way when its ship has long gone from a game without end", () => {
  let flown = 0;
  for (const seed of [1, 2, 3]) {
    const game = new Game({ game: "endless" }, randomFrom(seed));
    game.begin();
    game.lives = 99;
    for (let s = 0; s < 600; s++) {
      const f = game.frame();
      const late = f.ships.find((it) => it.got === null && !it.chased && it.goes < 1.2);
      if (late && game.stored() >= 3) {
        game.arm();
        game.hail(late.X[0], late.X[1]);
        flown++;
      }
      game.advance(0.5);
      for (const m of [...game.frame().missiles, ...game.marks.filter((it) => it.X)]) assert.ok(m.X.every(Number.isFinite), `${m.X} at ${game.t}`);
    }
    game.destroy();
  }
  assert.ok(flown > 3, `${flown} sent late`);
});
test("of a missile and light on their way to one ship the first to get there has it, and the other one is no miss", () => {
  let tried = 0;
  for (let at = 14; at < 120; at += 5) {
    const start = () => {
      const game = new Game({ level: 10 }, randomFrom(1));
      game.begin();
      game.advance(at);
      const it = nearest(game.frame(), [1, 0]);
      if (!it) return { game };
      game.arm();
      game.hail(it.X[0], it.X[1]);
      return { game };
    };
    const first = start().game;
    let had = null;
    for (let i = 0; i < 300 && !had; i++) {
      first.advance(0.1);
      had = first.marks.find((m) => m.kind === "answer" && m.missile);
    }
    first.destroy();
    if (!had) continue;
    const met = had.t - Math.hypot(...had.X); // when the missile had it
    for (const before of [0.3, 1, 2]) {
      const { game } = start();
      game.advance(met - before - at);
      const aim = game.frame().ships.filter((s) => s.got === null).toSorted((a, b) => Math.hypot(a.now[0] - had.X[0], a.now[1] - had.X[1]) - Math.hypot(b.now[0] - had.X[0], b.now[1] - had.X[1]))[0];
      if (!aim?.comes || Math.hypot(...had.X) < before + 0.5) { // the light would not meet it on the map, or be first
        game.destroy();
        continue;
      }
      tried++;
      game.hail(...aim.aim);
      game.advance(had.t - game.t + 25);
      assert.deepEqual([game.caught, game.missed], [1, 0], `${at}, ${before} s before`);
      game.destroy();
    }
  }
  assert.ok(tried > 4, `${tried}`);
});
test("no pulse counts as a miss before the last answer that it can have, by whatever way that comes", () => {
  let round = 0;
  for (let at = 6; at < 200; at += 4) for (let a = 0; a < 360; a += 1.5) {
    if (path(LEVELS[11].rocks, unit((a * Math.PI) / 180), REACH).length < 2) continue;
    const game = new Game({ level: 12 }, randomFrom(1));
    game.begin();
    game.lives = 99;
    game.advance(at);
    game.hail(Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180));
    game.advance(45);
    if (game.hits) assert.equal(game.missed, 0, `sent at ${at} s, ${a}°`);
    if (game.corners) round++;
    game.destroy();
  }
  assert.ok(round > 20, `${round} round a corner`);
});
