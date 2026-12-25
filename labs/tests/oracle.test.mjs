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
test("twins: a turn at once is the textbook's: 10 years at home, 6 aboard, and light at a third and three times its pitch", () => {
  const it = at("twins", { distance: 4, speed: 0.8 }, 2);
  const { total, t, now, seen, D, gamma } = it.frame;
  near(total.home, 10);
  near(total.ship, 6);
  near(t, 2 / 0.6);
  near(now, 2 * 0.6);
  near(D, 1 / 3);
  near(seen, 2 / 3);
  near(gamma, 1 / 0.6);
  const back = at("twins", { distance: 4, speed: 0.8 }, 4).frame;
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
  const { lit, shift } = await import("../parts/doppler.js");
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
