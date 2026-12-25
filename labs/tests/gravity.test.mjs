// The numbers of the labs on gravity. SRKit's correction is held to closed forms, to rows of the oracle, and to general relativity as far as the
// labs say it goes, and what the labs show as general relativity's own is held to GRKit. Its numbers are in grkit.json, with the commit
// that they are from: SRKit does not need GRKit for anything.
//
//     python3 -I tools/build_js.py && node --test labs/tests/

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import SR from "../srkit.js";
import { run } from "../index.js";
import * as exact from "../parts/exact.js";
import { Ray, bend, closest, delay, graze, pace, sight } from "../parts/gravity.js";
import { angle, percent, verdict } from "../parts/trust.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const grkit = JSON.parse(read("grkit.json"));
const rows = new Map(read("../../oracle/oracle.csv").trim().split("\n").slice(1).map((line) => {
  const f = line.split(",");
  return [f[0], { stated: Number(f.at(-3)), tolerance: Number(f.at(-1)) }];
}));
const near = (a, b, by, what = "") => assert.ok(Math.abs(a - b) <= by * Math.abs(b), `${what} ${a}, not ${b} to ${by}`);
const oracle = (id, value) => near(value, rows.get(id).stated, rows.get(id).tolerance, id);
const DEGREE = Math.PI / 180;
const { units } = SR;
const SUN = units.GM_SUN / units.C ** 2;

// --- general relativity, as the labs have it, against GRKit ----------------------------------------------------------------------
test("exact: how far rays are bent and how close they get are GRKit's", () => {
  for (const [b, bent, close] of grkit.bends) {
    near(exact.bend(b), bent, b < 5.5 ? 2e-7 : 1e-11, `b = ${b}`);
    near(exact.closest(b), close, 1e-12, `b = ${b}`);
  }
});
test("exact: which place on the sky is seen at each angle from the star is GRKit's", () => {
  for (const [r, at, from] of grkit.sights) assert.ok(Math.abs(exact.from(at, r) - from) < 1e-10, `r = ${r}, ${at}: ${exact.from(at, r)}, not ${from}`);
});
test("exact: how late light is between two places is GRKit's", () => {
  for (const [r1, r2, round, late] of grkit.delays) near(exact.delay(r1, r2, round), late, r1 > 1e6 ? 1e-7 : 1e-10, `${r1}, ${r2}`); // of 10⁸ GM/c³ of way
});
test("exact: how far an orbit's closest place moves on is GRKit's, and so is its greatest speed", () => {
  for (const [close, far, on, fastest] of grkit.orbits) {
    near(exact.advance(close, far), on, 1e-9, `${close}, ${far}`);
    near(exact.fastest(close, far), fastest, 1e-9, `${close}, ${far}`);
    near(2 * exact.swing(close, far, far) - 2 * Math.PI, on, 1e-9, "both ways to add it up");
  }
});

// --- light by SRKit's correction --------------------------------------------------------------------------------------------------
test("light: it keeps the speed that the equations of motion say, and that is c far away", () => {
  near(pace(0), 1, 1e-15);
  near(pace(1e-4), 1 - 2e-4 + 2e-8, 1e-11, "1 − 2GM/(rc²) + 2(GM/(rc²))²");
  const ray = new Ray(9);
  for (const t of [9e5, 1e6 - 30, 1e6, 1e6 + 20, 1.1e6]) {
    const q = ray.to(t);
    near(Math.hypot(q.vx, q.vy), pace(1 / q.r), 1e-7, `at r = ${q.r}`);
  }
  ray.free();
});
test("light: it is bent by 4GM/(bc²) far out, twice as much as by Newton's pull alone, and by 1.75″ at the Sun's edge", () => {
  for (const b of [1e4, 1e6]) {
    near(bend(b), 4 / b + (4 * Math.PI) / b ** 2, Math.max(40 / b ** 2, 1e-8), `b = ${b}`);
    near(bend(b, 0), 2 / b, 3 / b, `Newton, b = ${b}`);
  }
  const b = units.R_SUN / SUN;
  near(bend(b), SR.gr.deflectionAngle(units.GM_SUN / units.G, units.R_SUN), 1e-5);
  near((bend(b) / DEGREE) * 3600, 1.7512, 1e-4);
});
test("light: it is as good as the labs say, 1% from 14 GM/c² on, 5% short at 10 and 25% short at 7", () => {
  for (let b = 14; b < 2000; b *= 1.13) assert.ok(Math.abs(bend(b) / exact.bend(b) - 1) < (b < 16 ? 0.01 : 0.004), `b = ${b}: ${bend(b) / exact.bend(b) - 1}`);
  for (const [b, off] of [[10, -0.047], [7, -0.25]]) assert.ok(Math.abs(bend(b) / exact.bend(b) - 1 - off) < 0.003, `b = ${b}`);
});
test("light: a ray that just touches does, and looking back along a ray is the same in both", () => {
  for (const R of [6, 20, 500]) near(closest(graze(R)), R, 1e-8);
  // The same ray seen from the same place: far from the star the two agree on where on the sky it came from.
  for (const out of [true, false]) {
    const one = sight(700, 1000, out);
    assert.ok(Math.abs(one.from - exact.from(one.angle, exact.areal(1000))) < 2e-5, `${one.from}`);
  }
});
test("light: how late it is agrees with general relativity to 0.2% down to 10 GM/c², and past the Sun to a thousand-millionth of a second", () => {
  for (const h of [10, 30, 100]) {
    const round = 2 * Math.acos(h / 1000);
    near(delay(1000, 1000, round), exact.delay(1000, 1000, round), 2e-3, `${h}`);
  }
  for (const planet of ["mercury", "venus", "mars", "saturn"]) for (const miss of [1.05, 1.6, 12]) {
    const it = run("radar", { planet, miss }, { seed: 1 });
    for (const share of [0, 0.4, 0.5, 0.55, 1]) {
      it.seek(share * it.end);
      const { late, true: t, formula } = it.frame;
      assert.ok(Math.abs(late - t) < 1e-3, `${planet}, ${miss}: ${late} and ${t} µs`);
      near(late, formula, 2e-4, "Shapiro's formula");
    }
  }
});

// --- the labs ---------------------------------------------------------------------------------------------------------------------
const { sky } = await import("../lens.js");
test("lens: far away the ring is at √(4GM/(Dc²)), and from 12 radii on it is within 0.2% of general relativity's, 2% from anywhere", () => {
  near(sky({ weight: 0.004, far: 400 }).ring.patch, Math.sqrt((4 * 0.004) / 400), 0.02);
  for (const weight of [0.01, 0.03, 0.08, 0.13, 0.17, 0.2]) for (const far of [4, 6, 12, 40, 400]) {
    const { ring } = sky({ weight, far });
    if (ring.exact === null) continue;
    near(ring.patch, ring.exact, far < 12 ? 0.02 : 0.002, `${weight}, ${far}`);
  }
});
test("lens: at the star's edge light is right to 1% up to a weight of 0.085, and 11% short at 0.17", () => {
  const off = (weight) => {
    const { patch, exact: x } = sky({ weight, far: 40 });
    return (patch.angle[0] - patch.from[0]) / (x.angle[0] - x.from[0]) - 1;
  };
  for (const weight of [0.01, 0.04, 0.085]) assert.ok(Math.abs(off(weight)) <= 0.0103, `${weight}: ${off(weight)}`);
  assert.ok(Math.abs(off(0.17) + 0.113) < 0.003);
});
test("lens: with no weight, or by special relativity alone, nothing is bent, and flying at it draws the sky together as aberration does", () => {
  const { patch } = sky({ weight: 0, far: 10 });
  near(patch.angle[0], Math.asin(0.1), 1e-12);
  assert.deepEqual(patch.angle, patch.from);
  const it = run("lens", { speed: 0.6, weight: 0.03, far: 40 }, { seed: 1 }).frame;
  near(Math.tan(it.eye.ring / 2), Math.tan(it.rings.patch / 2) / 2, 1e-9, "a half at 0.6 c");
  near(it.D, 2, 1e-9);
});
test("bend: the eclipse of 1919, and a neutron star that the correction is not good enough for", () => {
  const sun = run("bend", { star: "sun", pass: 1 }, { seed: 1 }).frame;
  near((sun.patch / DEGREE) * 3600, 1.7512, 1e-4);
  near(sun.newton / sun.patch, 0.5, 1e-4);
  assert.ok(Math.abs(sun.off) < 1e-5);
  const it = run("bend", { star: "neutron", pass: 1 }, { seed: 1 });
  assert.ok(it.frame.off < -0.1 && /No/.test(it.demo.tell(it.frame, it.params).rows.at(-1)[1]));
});
test("bend: no ray that can be picked goes through the star, by the correction or in general relativity", async () => {
  const { STARS, clear } = await import("../bend.js");
  for (const x of [0.002, 0.02, 0.05, 0.1, 0.12, 0.15, 0.17, 0.2, ...Object.values(STARS)]) {
    const [R, b] = [1 / x, clear(1 / x)];
    const [ours, theirs] = [closest(b), exact.closest(b) - 1];
    assert.ok(Math.min(ours, theirs) >= R * (1 - 1e-8), `${x}: ${ours / R} and ${theirs / R}`);
    near(Math.min(ours, theirs), R, 1e-8, "and one of them touches it");
  }
  const { paths } = run("bend", { star: "own", weight: 0.2, pass: 1 }, { seed: 1 }).frame;
  for (const path of [paths.patch, paths.exact]) assert.ok(Math.min(...path.map(([x, y]) => Math.hypot(x, y))) > 1 - 1e-8);
});
const { rates } = await import("../orbiter.js");
test("orbiter: the clocks of satellite navigation gain 38.5 µs a day, 45.7 by height less 7.2 by speed, and the Space Station's lose 25", () => {
  const day = 86400e6;
  const nav = rates("earth", 26560 / 6371);
  near(nav.both * day, 38.5, 3e-3);
  near(nav.height * day, 45.7, 3e-3);
  near(nav.speed * day, -7.2, 5e-3);
  near(rates("earth", 1.066).both * day, -24.4, 0.01);
});
test("orbiter: they agree at one and a half radii, and the exact rate is √(1 − 3m/r)/√(1 − 2m/R)", () => {
  for (const world of ["earth", "dwarf", "neutron"]) {
    const it = rates(world, 1.5);
    assert.ok(Math.abs(it.true) < 1e-12 && Math.abs(it.both) < 0.1 * it.height, world);
  }
  // The correction's sum is 0 there only to first order.
  near(rates("neutron", 1.5).both * 86400, 526.64, 1e-4);
  assert.ok(Math.abs(rates("neutron", 1.4547).both) < 1e-5);
  const m = (1.4 * units.GM_SUN) / units.C ** 2;
  near(rates("neutron", 4).true, Math.sqrt(1 - (3 * m) / 48e3) / Math.sqrt(1 - (2 * m) / 12e3) - 1, 1e-9);
  near(rates("earth", 4).both, rates("earth", 4).true, 3e-9, "Earth");
  near(rates("dwarf", 4).both, rates("dwarf", 4).true, 3e-4, "white dwarf");
});
test("orbit: Mercury's 43″ a century is the oracle's, and the pulsar's 4.2266° a year is what is seen", () => {
  const of = (params) => run("orbit", params, { seed: 1 }).frame;
  const mercury = of({ which: "mercury" });
  oracle("SR-166", (mercury.each / DEGREE) * 3600);
  near(mercury.turn, mercury.true, 1e-6);
  near(of({ which: "pulsar" }).each / DEGREE, 4.2266, 2e-4);
  near((of({ which: "s2" }).turn / DEGREE) * 60, 12.1, 0.015);
});
test("orbit: it is 1% short at a width of 240 GM/c² and a tenth at 30, however long it is, and Newton's closes", () => {
  for (const ecc of [0.05, 0.4, 0.8]) for (const [size, off] of [[240, -0.01], [30, -0.108]]) {
    const it = run("orbit", { which: "own", size, ecc }, { seed: 1 }).frame;
    near(it.off, off, 0.03, `${size}, ${ecc}`);
    near(it.points.at(-1)[0], it.near, 1e-6, "it comes back to where it was closest");
  }
  assert.equal(run("orbit", { law: "newton" }, { seed: 1 }).frame.turn, 0);
});
const { pairing, waves } = await import("../laplace.js");
test("laplace: a pull to where the other was gives the oracle's energy, one to where it has got to hardly any, and one at once none", () => {
  const lap = (pull, speed) => pairing({ pull, speed }, 1).list.at(-1).gained;
  oracle("SR-167", lap("retarded", 5e-4));
  assert.ok(Math.abs(lap("extrapolated", 0.05)) < 1.2e-5);
  assert.ok(Math.abs(lap("instant", 0.05)) < 1e-12);
  // Peters and Mathews: 32/5 G⁴m₁²m₂²(m₁ + m₂)/(c⁵r⁵), over a lap and by Gm₁m₂/2r.
  near(waves(0.1), (((32 / 5) * 0.25 ** 2 * 2 * Math.PI) / 0.125) * 0.2 ** 5, 1e-12);
  near(waves(0.1), 643 * 0.1 ** 5, 1e-3);
});
test("trust: what the labs say about how far to trust them", () => {
  assert.deepEqual([0.002, -0.02, -0.11].map((v) => verdict(v).slice(0, 3)), ["Yes", "Rou", "No,"]);
  assert.deepEqual([percent(-0.113), percent(0.002), percent(1e-9)], ["−11%", "+0.2%", "less than 0.0001%"]);
  assert.deepEqual([0.5, 0.02, 0.00355, 8.49e-6].map((v) => angle(v)), ["28.6°", "1.15°", "12.20′", "1.75″"]);
});
test("every lab on gravity says on its page that it is a correction, and what is left out", async () => {
  const { demos, find } = await import("../all.js");
  const all = demos.filter((d) => d.about === "gravity");
  assert.equal(all.length, 6);
  for (const { name, notes, tell } of all) {
    const text = JSON.stringify(notes);
    assert.match(text, /correction|rule put on special relativity/i, name);
    assert.match(text, /general relativity/i, name);
    assert.ok(notes.some(([title]) => title === "What is left out"), name);
    const it = run(name, {}, { seed: 1 });
    assert.ok(tell(it.frame, it.params).rows.some(([what]) => what === "Can it be trusted here?"), name);
    for (const given of [{}, ...Object.values(find(name).presets)]) { // the panel goes by the words on the left
      const one = run(name, given, { seed: 1 });
      const left = tell(one.frame, one.params).rows.map(([what]) => what);
      assert.equal(new Set(left).size, left.length, `${name}: ${left}`);
    }
  }
});
