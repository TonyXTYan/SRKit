// The numbers that the labs show, against the oracle (oracle/oracle.csv, which mpmath reproduces and which shares no code with SRKit), and against
// textbook formulas written out here. A lab gets its numbers from SRKit, so this checks that it asks SRKit the right question.
//
//     python3 -I tools/build_js.py && node --test labs/tests/

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import SR from "../srkit.js";
import { run } from "../index.js";

const rows = new Map(readFileSync(new URL("../../oracle/oracle.csv", import.meta.url), "utf8").trim().split("\n").slice(1).map((line) => {
  const f = line.split(","); // only the quantity may hold commas
  return [f[0], { stated: Number(f.at(-3)), tolerance: Number(f.at(-1)) }];
}));
/** `value` is what row `id` of the oracle states, within its tolerance. */
export function oracle(id, value) {
  const { stated, tolerance } = rows.get(id);
  assert.ok(Math.abs(value / stated - 1) <= tolerance, `${id}: ${value}, and the oracle has ${stated}`);
}
const near = (a, b, by = 1e-9, what = "") => assert.ok(Math.abs(a - b) <= by * Math.max(1, Math.abs(b)), `${what} ${a}, not ${b}`);
const at = (name, params, t) => {
  const it = run(name, params, { seed: 1 });
  it.seek(t);
  return it;
};
const DEGREE = Math.PI / 180;

// --- twins -----------------------------------------------------------------------------------------------------------------------
const { moment: aboard, trip } = await import("../twins.js");

test("twins: a trip with the engine is the oracle's, on both clocks, and so are the years that its now sweeps over", () => {
  const YEAR = SR.units.G_PER_YEAR;
  const proxima = trip({ way: "burn", distance: 4.2465, speed: 0.95, pull: 1 });
  oracle("SR-76", proxima.tau / 2);
  oracle("SR-77", proxima.T / 2);
  // SR-153 to SR-155 have c = 20 m/s. In units of 20 m the pull is 20/15 and the star 6 away: 10 m to get to 0.8 c, 100 m of coasting, 10 m to stop.
  const track = trip({ way: "burn", distance: 6, speed: 0.8, pull: 20 / 15 / YEAR });
  oracle("SR-153", track.tau);
  oracle("SR-154", track.T);
  const coast = Math.atanh(0.8) / (20 / 15); // on the ship's clock, the burn to 0.8 c
  const turn = track.tau / 2;
  oracle("SR-155", aboard(track, turn + coast).now - aboard(track, turn - coast).now);
});
test("twins: with the engine on all the way it flips half way there and half way back, and both clocks are the closed form's", () => {
  const YEAR = SR.units.G_PER_YEAR;
  const proxima = trip({ way: "always", distance: 4.2465, pull: 1 });
  oracle("SR-76", proxima.tau / 2);
  oracle("SR-77", proxima.T / 2);
  const { frame } = at("twins", {}, 1); // what the lab opens on
  const phi = Math.acosh(1 + 2 * YEAR);
  near(frame.total.ship, (4 * phi) / YEAR, 1e-9);
  near(frame.total.home, (4 * Math.sinh(phi)) / YEAR, 1e-9);
  near(frame.total.peak, Math.tanh(phi), 1e-9);
  assert.deepEqual(frame.pieces.slice(1, -1).map(({ g, x }) => [Math.sign(g), Math.round(x * 1e6) / 1e6]), [[1, 0], [-1, 2], [-1, 4], [1, 2]], "away from home, for home from half way, and away from it again to stop");
});
test("twins: a turn at once is the textbook's: 10 years at home, 6 aboard, and light at a third and three times its pitch", () => {
  const it = at("twins", { way: "sharp", distance: 4, speed: 0.8 }, 2);
  const { total, t, now, seen, D, gamma } = it.frame;
  near(total.home, 10);
  near(total.ship, 6);
  near(t, 2 / 0.6);
  near(now, 2 * 0.6);
  near(D, 1 / 3);
  near(seen, 2 / 3);
  near(gamma, 1 / 0.6);
  const back = at("twins", { way: "sharp", distance: 4, speed: 0.8 }, 4).frame;
  near(back.D, 3);
  near(back.now, 10 - 2 * 0.6);
  near(back.seen, 10 - 2 * 3);
  assert.equal(back.fromHome.filter((f) => f.tau <= 3 + 1e-9).length, 1, "one birthday is seen on the way out");
  assert.equal(back.fromHome.filter((f) => f.tau > 3 + 1e-9).length, 9, "and nine on the way back");
  assert.equal(back.fromShip.filter((f) => f.at <= 9 + 1e-9).length, 3, "home sees the ship's first three by year nine");
});
test("twins: what is seen never leaps, and the leap of now at a turn at once is 2 v x", () => {
  for (const [distance, speed] of [[4, 0.8], [9, 0.35], [2, 0.95]]) {
    const it = trip({ way: "sharp", distance, speed });
    const [before, after] = [-1e-9, 1e-9].map((by) => aboard(it, it.tau / 2 + by));
    near(after.now - before.now, 2 * speed * distance, 1e-6);
    near(after.seen, before.seen, 1e-6);
  }
});

// --- flyby ----------------------------------------------------------------------------------------------------------------------
const { moment: view, outline } = await import("../flyby.js");
const { going, measured, seen, shape } = await import("../parts/solid.js");

test("flyby: each point is drawn where its light left it, by the textbook", () => {
  const [speed, far] = [0.9, 4];
  const gamma = 1 / Math.sqrt(1 - speed ** 2);
  const { points } = shape("die");
  for (const T of [0.6, 4, 9]) {
    const it = view({ speed, far, what: "die" }, T);
    points.forEach(([x, y, z], i) => {
      const X = it.points.at[i];
      const left = T - Math.hypot(...X);
      near(it.points.t[i], left, 1e-9);
      near(X[0], x / gamma + speed * left, 1e-9);
      near(X[1], y + far, 1e-12);
      near(X[2], z, 1e-12);
      near(it.points.D[i], 1 / (gamma * (1 + (speed * X[0]) / Math.hypot(...X))), 1e-9);
    });
  }
  const flat = measured(going(speed, [0, far, 0]), points, 0);
  near(Math.max(...flat.map((p) => p[0])) - Math.min(...flat.map((p) => p[0])), 1 / gamma);
});
test("flyby: seen squarely beside it is turned by asin v, and as dim as the oracle has it", () => {
  for (const speed of [0.3, 0.7, 0.9, 0.99]) {
    const it = view({ speed, far: 4, what: "die" }, 4); // the light of x = 0 takes 4 s
    near(it.X[0], 0, 1e-9);
    near(it.turned, Math.asin(speed), 1e-9);
    near(it.seenSpeed, speed);
  }
  oracle("SR-127", view({ speed: 0.9, far: 4, what: "die" }, 4).bright);
});
test("flyby: a rod that comes or goes along the line of sight has the oracle's length", () => {
  for (const [id, T] of [["SR-136", -20], ["SR-137", 60]]) { // before it gets to the camera, and long after
    const [a, b] = seen(going(0.9, [0, 0, 0]), [0.5, 0, 0, -0.5, 0, 0], T, [0, 0, 0]).at;
    oracle(id, a[0] - b[0]);
  }
});
test("flyby: far away a die looks like one at rest that is turned, and a ball is round at any speed", () => {
  const far = 4000;
  const { points } = shape("die");
  const it = view({ speed: 0.8, far, what: "die" }, far + 700);
  const long = Math.hypot(...it.X);
  const way = it.X.map((v) => v / long);
  const across = (P) => [P[0] * way[1] - P[1] * way[0], P[2]]; // what is left of a place for an eye far away
  points.forEach(([x, y, z], i) => {
    const turned = [Math.cos(it.turned) * x - Math.sin(it.turned) * y, Math.sin(it.turned) * x + Math.cos(it.turned) * y, z];
    const [a, b] = [across(it.points.at[i].map((v, k) => v - it.X[k])), across(turned)];
    near(a[0], b[0], 1e-3);
    near(a[1], b[1], 1e-3);
  });
  // SR-128: a ball 10 degrees in radius, square to the way in its own frame, is a circle of 4.395 degrees for a camera that goes at 0.9 c.
  const r = Math.sin(10 * DEGREE); // for a ball at distance 1
  const ball = Array.from({ length: 4000 }, (_, i) => { // the rim that the eye sees, in the ball's own frame: a circle about the line to the eye
    const a = (2 * Math.PI * i) / 4000;
    return [r * Math.cos(10 * DEGREE) * Math.cos(a), -r * r, r * Math.cos(10 * DEGREE) * Math.sin(a)];
  });
  const speed = 0.9;
  // Light that leaves the ball squarely in its own frame comes to the camera at time 0, from where the ball is at −γ, as far away as γ.
  const T = 0;
  const rim = seen(going(speed, [0, 1, 0]), ball.flat(), T, [0, 0, 0]).at.map((P) => P.map((v) => v / Math.hypot(...P)));
  const [p, q, s] = [rim[0], rim[1333], rim[2667]];
  const [u, v] = [q.map((x, i) => x - p[i]), s.map((x, i) => x - p[i])];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  n = n.map((x) => x / Math.hypot(...n));
  const angles = rim.map((d) => Math.acos(Math.abs(d[0] * n[0] + d[1] * n[1] + d[2] * n[2])) / DEGREE);
  oracle("SR-128", angles[0]);
  near(Math.max(...angles), Math.min(...angles), 1e-6, "a circle");
  assert.equal(outline([[0, 0], [2, 0], [2, 2], [0, 2], [1, 1]]).length, 4);
});

// --- hail -----------------------------------------------------------------------------------------------------------------------
const { look, send } = await import("../hail.js");

test("hail: a ship seen squarely at 0.6 c wants the oracle's lead, and the light its time", () => {
  // It is seen now, at time 0, where it was at −1: a light-second away, going across.
  const ship = SR.Worldline.from([SR.seg.mk.lin(-100, 100, [0.6 * -99, 1, 0], [0.6, 0, 0])]);
  const it = look(ship, 0);
  near(it.far, 1);
  near(it.D, 0.8, 1e-9);
  oracle("SR-169", Math.abs(it.lead) / DEGREE);
  oracle("SR-170", it.met);
  assert.ok(send(ship, 0, it.aim).hit && send(ship, 0, it.aim).miss < 1e-9);
  assert.ok(!send(ship, 0, it.X).hit, "aiming at what is seen misses");
  assert.ok(!send(ship, 0, it.now).hit, "and so does aiming at where it is now");
  ship.free();
});
test("hail: a pulse and a ship are where the lab says they meet, whichever way it goes", () => {
  for (const way of ["straight", "round", "back"]) for (const speed of [0.2, 0.6, 0.95]) for (const t of [1, 6, 13]) {
    const { frame } = at("hail", { way, speed }, t);
    near(Math.hypot(...frame.aim), frame.met - t, 1e-9, `${way}: light gets there`);
    near(Math.hypot(...frame.X), t - frame.left, 1e-9, `${way}: and here`);
    near(Math.hypot(...frame.V), way === "back" ? Math.hypot(...frame.V) : speed, 1e-9);
    const slow = Math.sqrt(1 - Math.hypot(...frame.V) ** 2);
    near(frame.D, slow / (1 + (frame.X[0] * frame.V[0] + frame.X[1] * frame.V[1]) / frame.far), 1e-9);
  }
});
test("hail: a game goes to its end, counts what it should, and says so", () => {
  const it = run("hail", { speed: 0.6 }, { seed: 3 });
  it.act("begin");
  for (let i = 0; i < 4000 && !it.frame.over; i++) {
    it.advance(0.1);
    if (it.frame.ready) it.act("hail", ...it.frame.aim);
  }
  assert.deepEqual([it.frame.over, it.frame.points, it.frame.hits, it.frame.sent], [true, 18, 6, 6]);
  assert.match(it.demo.tell(it.frame, it.params).story, /18 of 18 points\. 6 of 6 ships answered/);
  const wide = run("hail", { speed: 0.6 }, { seed: 3 });
  wide.act("begin");
  for (let i = 0; i < 4000 && !wide.frame.over; i++) {
    wide.advance(0.1);
    if (wide.frame.ready) wide.act("hail", ...wide.frame.X);
  }
  assert.ok(wide.frame.over && wide.frame.hits <= 1, `aiming at what is seen gets ${wide.frame.hits} answers`);
});
test("a colour stands for a Doppler factor: redder below 1, bluer above, and grey at 1", async () => {
  const { lit, shift } = await import("../kit/shift.js");
  const { themes } = await import("../kit/style.js");
  const parts = (text) => text.match(/\d+/g).slice(0, 3).map(Number);
  for (const theme of Object.values(themes)) {
    const [r, g, b] = parts(shift(1, theme));
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 4);
    for (const D of [1.2, 2, 4]) {
      const [up, down] = [parts(shift(D, theme)), parts(shift(1 / D, theme))];
      assert.ok(up[2] > up[0] + 20 && down[0] > down[2] + 20, `${D}: ${up} and ${down}`);
    }
  }
  assert.ok(parts(lit(1, 0.9))[0] > parts(lit(1, 0.4))[0]);
});

test("hail: light always gets to the ship and back, however late it is sent, and every game ends", () => {
  for (const way of ["straight", "round", "back"]) for (const speed of [0.1, 0.6, 0.95]) for (const seed of [1, 2, 3]) {
    const it = run("hail", { way, speed }, { seed });
    it.act("begin");
    const wait = [0, 14, 25][seed - 1]; // a ship that pulled away for ever would leave the reach of light sent after a while: a Rindler horizon
    let since = 0;
    for (let i = 0; i < 6000 && !it.frame.over; i++) {
      since = it.frame.done ? 0 : since + 0.25;
      if (it.frame.ready && since > wait) {
        assert.ok(Number.isFinite(it.frame.met) && it.frame.aim.every(Number.isFinite), `${way} at ${speed} c, sent ${since} s in`);
        it.act("hail", ...it.frame.X);
      }
      it.advance(0.25);
    }
    assert.ok(it.frame.over, `${way} at ${speed} c, seed ${seed}: the game goes on for ever`);
  }
});

// --- the labs with a now to choose ------------------------------------------------------------------------------------------------
const { into, speedIn } = await import("../parts/slice.js");
const gammaOf = (v) => 1 / Math.sqrt(1 - v * v);

test("a change of frame is the textbook's, for events and for speeds", () => {
  for (const u of [0, 0.3, -0.6, 0.95]) for (const [t, x] of [[0, 1], [3, -2], [-1, 0.5]]) {
    const [s, y] = into(u, [t, x]);
    near(s, gammaOf(u) * (t - u * x), 1e-12);
    near(y, gammaOf(u) * (x - u * t), 1e-12);
  }
  near(speedIn(0.8, -0.6), (-0.6 - 0.8) / (1 + 0.48), 1e-12);
  near(speedIn(0.6, 1), 1, 1e-12);
});

test("barn: with the pole the far door shuts first by the oracle's time, and the pole is where the textbook has it", () => {
  const { frame } = at("barn", { speed: 0.8, pole: 25, ride: 1 }, 7);
  oracle("SR-152", frame.early);
  near(frame.barn, 9);
  near(frame.pole, 25);
  near(frame.u, 0.8);
  const still = at("barn", { speed: 0.8, pole: 25, ride: 0 }, 7).frame;
  near(still.early, 0);
  near(still.pole, 15);
  for (const speed of [0.3, 0.65, 0.95]) for (const ride of [0, 0.4, 1]) {
    const it = at("barn", { speed, pole: 30, ride }, 5).frame;
    const u = Math.tanh(ride * Math.atanh(speed));
    near(it.barn, 15 / gammaOf(u), 1e-9);
    near(it.pole, 30 / gammaOf((speed - u) / (1 - u * speed)), 1e-9);
    near(it.early, gammaOf(u) * u * 15, 1e-9);
  }
});
test("barn: a door that comes down on the pole does so for every rider", async () => {
  const { build } = await import("../barn.js");
  for (const [speed, pole] of [[0.6, 30], [0.8, 25], [0.8, 26], [0.9, 40]]) {
    const { lines, events } = build({ speed, pole });
    const touched = lines.tail.at(0).X[0] < events.entry[1] - 1e-9; // at the entry door's own event, whose place is no matter of frames
    assert.equal(touched, pole / gammaOf(speed) > 15 + 1e-9);
    assert.equal(/come down on it/.test(at("barn", { speed, pole, ride: 1 }, 3).demo.tell(at("barn", { speed, pole, ride: 1 }, 3).frame, { speed, pole, ride: 1 }).story), touched);
  }
});

test("train: the lamp's light gets to the rear first by the oracle's time, and aboard to both ends at once", async () => {
  const { build } = await import("../train.js");
  const { events } = build({ what: "lamp", speed: 0.6, long: 39.4 });
  oracle("SR-157", events.front[0] - events.rear[0]);
  near(at("train", { what: "lamp", speed: 0.6, long: 40, ride: 1 }, 9).frame.gap, 0);
  near(at("train", { what: "lamp", speed: 0.6, long: 40, ride: 0 }, 9).frame.gap, 1.25 * 0.6 * 40);
});
test("train: lightning that strikes at once for the platform strikes the front first for the train, and its clocks say so", () => {
  for (const speed of [0.1, 0.6, 0.9]) for (const long of [20, 40]) {
    const still = at("train", { what: "strikes", speed, long, ride: 0 }, 5).frame;
    const aboard = at("train", { what: "strikes", speed, long, ride: 1 }, 5).frame;
    near(still.gap, 0);
    near(still.ahead, speed * long); // the rear clock is ahead by vL/c²
    near(aboard.gap, -speed * long); // so when both are struck, at one time for the platform, the front reads less
    near(aboard.ahead, 0);
    near(aboard.train, long);
    // Everybody has the platform's middle see both flashes at one event, and light go at c between the events.
    for (const frame of [still, aboard]) for (const { a, b, way } of frame.light) near(frame.events[b].x - frame.events[a].x, way * (frame.events[b].s - frame.events[a].s), 1e-9);
  }
});

test("clock: a tick on the move is the oracle's, and the lying clock agrees only if it is shorter", async () => {
  const { tick } = await import("../clock.js");
  oracle("SR-158", tick(0.6, false)[2].t);
  oracle("SR-158", tick(0.6, true, 6 / 1.25)[2].t);
  for (const v of [0, 0.1, 0.5, 0.95]) {
    near(tick(v, false)[2].t, 12 * gammaOf(v), 1e-12);
    near(tick(v, true, 6 / gammaOf(v))[2].t, 12 * gammaOf(v), 1e-9);
    near(tick(v, true, 6)[2].t, 12 * gammaOf(v) ** 2, 1e-9); // Michelson and Morley's arm, had it not shrunk
  }
  const { frame } = at("clock", { speed: 0.6 }, 61);
  assert.deepEqual([frame.rest.n, frame.up.n, frame.lying.n], [5, 4, 4]);
});

test("bell: ships that pull alike end as far apart as the oracle has it, and stay as they were for those left behind", async () => {
  const { build } = await import("../bell.js");
  const G = SR.units.G_PER_YEAR;
  oracle("SR-156", build({ engines: "alike", speed: Math.tanh(1.5), gap: 40, pull: 1 / G, give: 0.5 }).final);
  for (const t of [0.5, 2, 4]) near(at("bell", { engines: "alike", speed: 0.9, gap: 1, ride: 0 }, t).frame.distance, 1, 1e-9);
  const end = at("bell", { engines: "alike", speed: 0.8, gap: 1.2, ride: 1 }, 1e9).frame;
  near(end.distance, 1.2 / 0.6, 1e-9);
});
test("bell: with the front pulling less the string is never stretched, and the front clock runs ahead as the oracle has it", async () => {
  const { build } = await import("../bell.js");
  const it = build({ engines: "rigid", speed: 0.95, gap: 1, pull: 1 / SR.units.G_PER_YEAR, give: 0.5 });
  assert.equal(it.snap, null);
  for (const t of [0.2, 0.9, 2, 5, 40]) near(it.apart(t).length, 1, 1e-9);
  oracle("SR-138", it.lines.front.tau(it.apart(Math.sinh(1)).t)); // the rear clock reads 1 at t = sinh 1
});
test("bell: the string breaks when the rear ship finds it drawn out by what it gives, whoever tells it", async () => {
  const { build } = await import("../bell.js");
  for (const give of [0.1, 0.5]) {
    const it = build({ engines: "alike", speed: 0.9, gap: 1, pull: 1, give });
    near(it.apart(it.snap[0]).length, 1 + give, 1e-9);
    const [a, phi] = [SR.units.G_PER_YEAR, Math.asinh(SR.units.G_PER_YEAR * it.snap[0])];
    // By hand: the front ship's worldline x = 1 + (cosh φ′ − 1)/a, cut by the line of now through the rear one at rapidity φ.
    let f = phi;
    for (let i = 0; i < 60; i++) f = Math.asinh(Math.sinh(phi) + Math.tanh(phi) * (a + Math.cosh(f) - Math.cosh(phi)));
    if (Math.tanh(f) < 0.9) near(Math.hypot(1 + (Math.cosh(f) - Math.cosh(phi)) / a, 0) / Math.cosh(phi), 1 + give, 1e-8);
  }
  assert.equal(build({ engines: "alike", speed: 0.5, gap: 1, pull: 1, give: 0.5 }).snap, null, "at 0.5 c it is drawn out by 15% only");
});
test("bell: the words go by whether an engine has started by the rider's now, not by how fast a ship is for the rider", () => {
  for (const ride of [0, 0.5, 1]) {
    const it = run("bell", { ride, give: 1.5 });
    for (let i = 0; i <= 40; i++) {
      it.seek((it.end * i) / 40);
      const { rearOn, frontOn } = it.frame.events;
      assert.equal(/about to start/.test(it.demo.tell(it.frame, it.params).story), !(rearOn.done || frontOn.done), `riding ${ride}, step ${i}`);
    }
  }
});

// --- sky, speeds, turn, horizon ---------------------------------------------------------------------------------------------------
test("sky: where a star is seen, how bright and how hot, are the oracle's", async () => {
  const { seenAt } = await import("../sky.js");
  const fast = Math.atanh(0.9);
  oracle("SR-123", seenAt(fast, 120 * DEGREE).angle / DEGREE);
  oracle("SR-129", 5800 * seenAt(Math.atanh(0.5), 0).D);
  const it = run("sky", { top: 0.9 }, { seed: 4 });
  it.seek(it.end);
  near(it.frame.speed, 0.9, 1e-12);
  oracle("SR-125", it.frame.bright);
  near(Math.cos(it.frame.half), 0.9, 1e-9, "what is beside is seen at arccos v");
  // Each star by hand: cos θ′ = (cos θ + v)/(1 + v cos θ), D = γ(1 + v cos θ).
  const { seen, stars } = it.frame;
  for (let k = 0; k < stars.length / 3; k += 37) {
    near(seen[4 * k], (stars[3 * k] + 0.9) / (1 + 0.9 * stars[3 * k]), 1e-9);
    near(seen[4 * k + 3], gammaOf(0.9) * (1 + 0.9 * stars[3 * k]), 1e-9);
  }
  // Half of an even sky is ahead at rest, and (1 + v)/2 of it at speed.
  near(it.frame.ahead, 0.95, 0.03);
});

test("sky: speed, rapidity and instantaneous clock rate agree", async () => {
  const still = run("sky", { top: 0.9 }, { seed: 4 }).frame;
  near(still.phi, 0);
  near(still.clockRate, 1);
  near(still.home, 0);
  const it = run("sky", { top: 0.9 }, { seed: 4 });
  it.seek(it.end);
  near(it.frame.speed, 0.9, 1e-12);
  near(it.frame.phi, Math.atanh(0.9), 1e-12);
  near(it.frame.clockRate, Math.sqrt(1 - 0.9 ** 2), 1e-12);
  const linked = run("sky", { top: 0.9, count: "links" }, { seed: 4 });
  for (const speed of [0.5, 0.95, 0.99]) {
    const model = run("sky", { top: speed, count: "links" }, { seed: 4 });
    model.seek(model.end);
    near(model.frame.clockRate, Math.sqrt(1 - speed ** 2), 1e-12);
    near(model.frame.home / model.frame.t, speed / (Math.sqrt(1 - speed ** 2) * Math.atanh(speed)), 1e-12);
  }
  linked.seek(linked.end);
  assert.equal(linked.params.count, "links");
  const { default: sky } = await import("../sky.js");
  // A velocity of beta gives sinh(phi) = beta / sqrt(1-beta²).
  near(it.frame.home / it.frame.t, 0.9 / (Math.sqrt(1 - 0.9 ** 2) * Math.atanh(0.9)), 1e-12);
  assert.ok(it.frame.home > it.frame.t);
  const rail = sky.pictures.stage.hand;
  const view = { end: it.end, pause() {}, seek: (t) => it.seek(t) };
  assert.equal(rail.key("Home", { frame: it.frame }, view), true);
  near(it.frame.home, 0);
  rail.key("ArrowRight", { frame: it.frame }, view);
  near(it.frame.phi, 0.01 * Math.atanh(0.9));
  rail.key("End", { frame: it.frame }, view);
  const { Units } = await import("../kit/units.js");
  const natural = sky.tell(it.frame, it.params, new Units(sky, { system: "natural" }).say);
  const si = sky.tell(it.frame, it.params, new Units(sky, { system: "si" }).say);
  assert.match(natural.rows.find(([name]) => name === "Elapsed time aboard")[1], /years$/);
  assert.match(si.rows.find(([name]) => name === "Elapsed time aboard")[1], /s$/);
  assert.match(si.rows.find(([name]) => name === "Elapsed time in the home frame")[1], /s$/);
  assert.match(si.rows.find(([name]) => name === "Speed")[1], /km\/s$/);
  const rate = sky.tell(it.frame, it.params).rows.find(([name]) => name === "Ship-clock rate at this instant");
  assert.equal(rate[1], `${Math.sqrt(1 - 0.9 ** 2).toFixed(3)} of the home-clock rate`);
});

test("speeds: thrown forwards, sideways, and in either order, as the oracle has it", async () => {
  const { thrown } = await import("../speeds.js");
  oracle("SR-143", at("speeds", { speed: 0.8, thrown: 0.6 }, 0).frame.speed);
  oracle("SR-144", at("speeds", { speed: 0.8, thrown: 0.6 }, 90).frame.speed);
  oracle("SR-131", Math.abs(thrown(Math.tanh(1), Math.tanh(1), 90 * DEGREE).turn) / DEGREE);
  oracle("SR-132", Math.abs(thrown(0.9, 0.9, 90 * DEGREE).turn) / DEGREE);
  for (const angle of [0, 40, 130, 250]) for (const [v, w] of [[0.3, 0.9], [0.98, 0.95]]) {
    const it = thrown(v, w, angle * DEGREE);
    const [a, b] = [w * Math.cos(angle * DEGREE), w * Math.sin(angle * DEGREE)];
    near(it.v[0], (v + a) / (1 + v * a), 1e-12);
    near(it.v[1], (b * Math.sqrt(1 - v * v)) / (1 + v * a), 1e-12);
    near(Math.hypot(...it.v), Math.hypot(...it.other), 1e-12, "one speed in either order");
    assert.ok(Math.hypot(...it.v) < 1);
  }
});

test("turn: four pushes and a circle leave the oracle's angles and speed, however finely they are cut", async () => {
  const { circle, square } = await import("../turn.js");
  const done = at("turn", { way: "square", push: 1 }, 4).frame;
  oracle("SR-133", Math.abs(done.angle) / DEGREE);
  oracle("SR-134", done.speed);
  const round = at("turn", { way: "circle", speed: 0.6 }, 4).frame;
  oracle("SR-135", Math.abs(round.angle) / DEGREE);
  assert.ok(round.angle < 0, "against the way it goes round");
  near(Math.abs(at("turn", { way: "circle", speed: 0.9 }, 4).frame.angle) / (2 * Math.PI), gammaOf(0.9) - 1, 1e-3);
  const [coarse, fine] = [120, 900].map((n) => square(1, n).at(-1));
  near(coarse.x, fine.x, 1e-4);
  near(coarse.y, fine.y, 1e-4);
  // After a whole round the ship has the velocity that it had, though not its axes.
  const steps = circle(0.6);
  near(Math.hypot(...steps.at(-1).att.w), Math.atanh(0.6), 1e-9);
  // One push: x = (cosh φ − 1)/a.
  near(square(1)[120].x, Math.cosh(1) - 1, 1e-4);
});

test("horizon: what gets to the ship, when, and how red, is what the hyperbola says, and past the horizon nothing does", async () => {
  const { flight, moment } = await import("../horizon.js");
  const unit = 1 / SR.units.G_PER_YEAR; // a pull of 1 light-year per year squared
  const it = flight({ engine: "on", pull: unit });
  near(it.edge, 1);
  oracle("SR-139", moment(it, Math.asinh(3)).watched);
  for (const f of it.flashes) {
    if (f.sent >= 1 - 1e-9) assert.equal(f.tau, null, `sent at ${f.sent}`);
    else {
      near(f.tau, -Math.log(1 - f.sent), 1e-9);
      near(f.D, 1 - f.sent, 1e-9);
    }
  }
  assert.ok(it.flashes.some((f) => f.tau === null) && it.flashes.some((f) => f.tau !== null));
  near(moment(it, 2).seen, 1 - Math.exp(-2), 1e-9);
  // With the engine off all of them come, each as red as the last.
  const off = flight({ engine: "off", stop: 1.5, pull: unit });
  assert.ok(off.flashes.every((f) => f.tau !== null));
  near(off.flashes.at(-1).D, Math.exp(-1.5), 1e-9);
  // It goes off when it is set to, also where that is later than the picture goes, and the lab says so.
  const late = { engine: "off", stop: 3, pull: 3 };
  const far = flight(late);
  const phi = 3 * 3 * SR.units.G_PER_YEAR;
  assert.ok(far.reach < 3);
  near(Math.atanh(far.ship.atTau(2.9).V[0]) / (phi * 2.9 / 3), 1, 1e-6, "it still pulls at 2.9 years aboard");
  near(far.ship.atTau(3.5).V[0], Math.tanh(phi), 1e-9, "and has stopped by 3.5");
  for (const f of far.flashes) assert.equal(f.tau > 3, f.sent > (1 - Math.exp(-phi)) * far.edge, `sent at ${f.sent}`);
  const told = (params, t) => { const it = at("horizon", params, t); return it.demo.tell(it.frame, it.params).story; };
  assert.match(told(late, 1), /goes off at 3\.0 years aboard, later than this picture goes/);
  assert.doesNotMatch(told({ engine: "off", stop: 3, pull: 1 }, 2.9), /will never/, "it will, once the engine is off");
  assert.match(told({ engine: "on", pull: 1 }, 2.9), /will never see it/);
});

// --- diagram, jets, muons, ring, billiards ------------------------------------------------------------------------------------------
test("diagram: the interval is the same at every speed, and only events that light cannot join change their order", async () => {
  const { between } = await import("../diagram.js");
  for (const [bt, bx, kind] of [[1, 2.5, "space"], [2.5, 1, "time"], [2, -2, "light"]]) {
    const orders = new Set();
    for (const speed of [-0.95, -0.4, 0, 0.3, 0.95]) {
      const { frame } = at("diagram", { swing: "no", speed, at: 0, ax: 0, bt, bx }, 0);
      const [a, b] = frame.mine;
      near((b[0] - a[0]) ** 2 - (b[1] - a[1]) ** 2, bt * bt - bx * bx, 1e-9);
      assert.equal(frame.kind, kind);
      orders.add(Math.sign(b[0] - a[0]));
    }
    assert.equal(orders.size > 1, kind === "space", kind);
    const { level } = between([0, 0], [bt, bx]);
    if (kind === "space") near(into(level, [bt, bx])[0], 0, 1e-12, "at one time");
    if (kind === "time") near(into(level, [bt, bx])[1], 0, 1e-12, "at one place");
  }
});

test("jets: a cloud seems to cross the sky at v sin θ/(1 − v cos θ), which is most, γv, at arccos v", async () => {
  const { look } = await import("../jets.js");
  for (const [v, deg] of [[0.98, 12], [0.5, 60], [0.99, 90], [0.6, 120]]) {
    const it = look(v, deg * DEGREE);
    near(it.across, (v * Math.sin(deg * DEGREE)) / (1 - v * Math.cos(deg * DEGREE)), 2e-6, "from ten million light-years");
    near(it.D, 1 / (gammaOf(v) * (1 - v * Math.cos(deg * DEGREE))), 1e-9);
    const { frame } = at("jets", { speed: v, angle: deg }, 3);
    near(frame.last, 10 * (1 - v * Math.cos(deg * DEGREE)), 2e-5, "ten years of flight, as we see them");
  }
  near(look(0.98, Math.acos(0.98)).across, 0.98 * gammaOf(0.98), 1e-5);
});

test("muons: the fall by both clocks and the share that lives are the textbook's, and the 400 go by it", async () => {
  const { LIFE, fall } = await import("../muons.js");
  const it = fall(0.998, 15);
  near(it.time, 15 / (0.998 * 0.299792458), 1e-9);
  near(it.gamma, gammaOf(0.998), 1e-6);
  near(it.share, Math.exp(-it.time / gammaOf(0.998) / LIFE), 1e-6);
  near(LIFE * 0.299792458, 0.6586, 1e-3, "660 metres");
  let all = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const lab = run("muons", {}, { seed });
    lab.seek(lab.end);
    assert.equal(lab.frame.made, 400);
    assert.equal(lab.frame.there + lab.frame.gone, 400);
    all += lab.frame.there;
  }
  const [mean, spread] = [10000 * it.share, Math.sqrt(10000 * it.share * (1 - it.share))];
  assert.ok(Math.abs(all - mean) < 4 * spread, `${all} of 10,000, and ${mean.toFixed(0)} were to be expected`);
});

test("ring: the two pulses, the clocks and the rulers are the oracle's", async () => {
  const { rim } = await import("../ring.js");
  const it = rim(0.5, 1.5); // 30 m at c = 20 m/s
  oracle("SR-159", it.late);
  oracle("SR-160", it.late / it.gamma);
  oracle("SR-161", it.gap);
  oracle("SR-162", it.gap * it.gamma);
  oracle("SR-164", it.round * 20);
  // Set from neighbour to neighbour: by the boost of the rim's own frame, a clock dφ further on is at one time with this one a little later.
  const [n, v] = [4000, 0.5];
  const step = into(-v, [0, (2 * Math.PI * gammaOf(v)) / n]);
  near((step[0] / gammaOf(v)) * n, rim(v).gap, 1e-6);
  const { frame } = at("ring", { look: "clocks", speed: 0.5 }, 3);
  near(frame.clocks[0] - frame.clocks.at(-1), frame.gap);
});

test("billiards: the angles and speeds are the oracle's, and nothing is lost", async () => {
  const { hit, opening } = await import("../billiards.js");
  // Even scattering: the line between the middles at 45° in the frame where the momenta cancel.
  let [lo, hi] = [0, 0.95];
  const uneven = (off) => { const { ua, ub } = hit({ speed: 0.8, off, heavy: 1 }); return Math.hypot(...ua) - Math.hypot(...ub); };
  for (let i = 0; i < 60; i++) uneven((lo + hi) / 2) < 0 ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
  const even = hit({ speed: 0.8, off: lo, heavy: 1 });
  oracle("SR-141", opening(even, 1).angle / DEGREE);
  oracle("SR-142", hit({ speed: 0.8, off: 0, heavy: 0.5 }).v[1][0]); // 1 into 2 is a half into 1
  for (const speed of [0.1, 0.8, 0.98]) for (const off of [-0.7, 0.2, 0.9]) for (const heavy of [0.25, 1, 4]) {
    const it = hit({ speed, off, heavy });
    const { energy, after, angle } = opening(it, heavy);
    near(after, energy, 1e-9);
    for (const k of [0, 1]) near(heavy * it.ua[k] + it.ub[k], heavy * it.u[k], 1e-9);
    if (heavy === 1) assert.ok(angle < Math.PI / 2 && (speed > 0.5 || angle > 1.56));
  }
});

test("sky: linked directions remain marked when star brightness would hide them", async () => {
  const { default: sky } = await import("../sky.js");
  const { Recorder } = await import("../kit/draw.js");
  const { themeOf } = await import("../kit/style.js");
  for (const speed of [0.95, 0.99]) for (const width of [390, 560, 610, 740, 1024]) for (const name of ["dark", "light"]) {
    const model = run("sky", { top: speed, count: "links" }, { seed: 4 });
    model.seek(model.end);
    const c = new Recorder("sky-links-");
    const theme = themeOf(name);
    sky.pictures.stage.still(c, { frame: model.frame, params: model.params, t: model.t, w: width, h: 420, room: 50, theme, keep: {}, still: true, ratio: 1 });
    const svg = c.svg(width, 420, { title: "", paper: theme.paper });
    // 35 selections, plus one legend sample. Count the dedicated stroked endpoints,
    // not the brightness-scaled stars or the rings that happen to have the same radius.
    const filled = [...svg.matchAll(/<path d="[^"]*A1\.8 1\.8 [^"]*"[^>]*stroke-width="0\.6"[^>]*\/>/g)];
    const outlined = [...svg.matchAll(/<path d="[^"]*A3\.2 3\.2 [^"]*"[^>]*stroke-width="1\.2"[^>]*\/>/g)];
    assert.equal(filled.length, 36, `${speed}, ${width}, ${name}: linked directions aboard`);
    assert.equal(outlined.length, 36, `${speed}, ${width}, ${name}: linked directions at rest`);
  }
});


test("sky: the default comparison follows a chosen star rather than a new draw", async () => {
  const { default: sky } = await import("../sky.js");
  const model = run("sky", { top: 0.95, star: 17 }, { seed: 4 });
  assert.equal(model.params.count, "links");
  const index = 7 + 29 * 16;
  const angle = Math.atan2(Math.hypot(model.frame.stars[3 * index + 1], model.frame.stars[3 * index + 2]), model.frame.stars[3 * index]) / DEGREE;
  assert.deepEqual(sky.tell(model.frame, model.params).figure, [
    `${angle.toFixed(1)}° → ${angle.toFixed(1)}°`, "Star 17: direction at rest → aboard",
  ]);
  for (const [count, pattern] of [
    ["links", /compare the two directions/],
    ["light", /light change while the positions stay at rest/],
    ["place", /stars move while colour and brightness stay as at rest/],
    ["all", /stars move and their light change/],
  ]) assert.match(sky.tell(model.frame, { ...model.params, count }).story, pattern);
  const stars = Array.from(model.frame.stars);
  model.seek(model.end);
  assert.deepEqual(Array.from(model.frame.stars), stars);
  const re = Math.atan2(Math.hypot(model.frame.seen[4 * index + 1], model.frame.seen[4 * index + 2]), model.frame.seen[4 * index]) / DEGREE;
  const D = model.frame.seen[4 * index + 3];
  const tell = sky.tell(model.frame, model.params);
  assert.equal(tell.figure[0], `${angle.toFixed(1)}° → ${re.toFixed(1)}°`);
  assert.equal(tell.rows.find(([name]) => name === "Star 17 Doppler factor")[1].split(" ")[0], `${D.toFixed(3)}×`);
  assert.deepEqual(tell.rows.find(([name]) => name === "Star 17 point-source flux ratio"), ["Star 17 point-source flux ratio", `${(D ** 2).toFixed(3)}×`]);
  assert.match(sky.tell(model.frame, { ...model.params, count: "place" }).story, /colour and brightness are held/);
  assert.ok(!sky.tell(model.frame, { ...model.params, count: "place" }).rows.some(([name]) => name.includes("Pitch")));
  assert.match(sky.tell(model.frame, { ...model.params, count: "light" }).story, /positions are held at rest/);
  assert.match(sky.tell(model.frame, { ...model.params, count: "light" }).figure[1], /Doppler factor/);
});

test("sky: paired or overlaid maps fit the available height including a short filled window", async () => {
  const { default: sky, skyLayout } = await import("../sky.js");
  const { Recorder } = await import("../kit/draw.js");
  const { themeOf } = await import("../kit/style.js");
  const model = run("sky", {}, { seed: 4 });
  for (const width of [200, 240, 320, 390, 560, 680, 768, 1024]) {
    for (const height of [28, 29, 30, 31, 32, 34, 40, 60, 100, 150, 240, 420, 600]) {
      for (const room of [0, 40, 80]) for (const head of [0, 12, 34]) {
        const state = { w: width, h: height, room, head, params: model.params };
        const p = skyLayout(state);
        assert.ok(p.r >= 0);
        if (p.r >= 18) {
          for (const centre of [p.restX, p.shipX]) assert.ok(centre - p.r >= 5 && centre + p.r <= width - 5);
          assert.ok(p.y0 - p.r >= head + 5 && p.y0 + p.r <= p.bottom);
        }
        if (p.paired) assert.ok(p.restX + p.r < p.shipX - p.r);
        if (p.rail.y >= 0) assert.ok(p.rail.y - 14 >= head && p.rail.y + 14 <= p.available);
      }
    }
  }
  for (const width of [320, 680]) for (const height of [28, 29, 30]) {
    const p = skyLayout({w:width,h:height,params:model.params});
    assert.equal(p.rail.y,-100);
  }
  const short = new Recorder("sky-short-");
  sky.pictures.stage.still(short, { frame: model.frame, params: model.params, t: model.t, w: 320, h: 100, room: 40, theme: themeOf("light"), keep: {}, still: true, ratio: 1 });
  const svg = short.svg(320, 100, { title: "", paper: themeOf("light").paper });
  assert.match(svg, /More height for the sky map/);
  assert.doesNotMatch(svg, /NaN|Infinity/);
  assert.match(svg, /at rest/);
});


test("sky: the experiment guides the hand on the picture instead of covering its rail", async () => {
  const { default: sky } = await import("../sky.js");
  const { Recorder } = await import("../kit/draw.js");
  const { themeOf } = await import("../kit/style.js");
  // The shared floating hint is otherwise positioned 16px above the controls,
  // right through the rail. The guide now belongs to the sky map itself.
  assert.equal(sky.pictures.stage.hint, null);
  assert.match(sky.pictures.stage.label, /Drag the rail or press left and right/);
  assert.match(sky.pictures.stage.label, /Home and End/);
  for (const count of ["all", "links", "place", "light"]) for (const w of [240, 390, 1024]) {
    const model = run("sky", { count }, { seed: 4 });
    const c = new Recorder("sky-guide-");
    const theme = themeOf("light");
    sky.pictures.stage.still(c, { frame: model.frame, params: model.params, t: model.t, w, h: 460, room: 50, theme, keep: {}, still: true, ratio: 1 });
    const svg = c.svg(w, 460, { title: "", paper: theme.paper });
    assert.match(svg, /drag the rail/i, `${count}, ${w}: discoverable guide`);
    assert.match(svg, /at rest/, `${count}, ${w}: rail still drawn`);
  }
});
