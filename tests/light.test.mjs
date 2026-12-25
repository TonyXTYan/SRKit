// node --test tests/*.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { CATCH, path, short, turn } from "../relativity/light.js";

const near = (got, want, share) => assert.ok(Math.abs(got / want - 1) < share, `${got}, not ${want}`);

test("the turn is GRKit's: rows of its oracle/oracle.csv (GR-01, mpmath to 40 digits) and docs/lensing-vs-patch/tables.md", () => {
  near(turn(5.20134857512933851246292136354, 1), 6.51064482660147072122523111983, 1e-12);
  near(turn(5.19615761885905458721421960686, 1), 13.4152855577941783820750996308, 1e-8);
  near(turn(5.3, 1), 3.55793804245965148610604143632, 1e-11);
  for (const [b, want] of [[6, 1.719388], [8, 0.85873], [10, 0.5903958], [20, 0.236136], [100, 0.04122254], [1000, 0.004011824], [100000, 4.000118e-5]]) near(turn(b, 1), want, 4e-7);
});
test("no mass, no turn; too close, no way out; and the scale does not matter", () => {
  assert.equal(turn(3, 0), 0);
  assert.equal(turn(CATCH * 0.999, 1), Infinity);
  near(turn(-24, 2), turn(12, 1), 1e-14);
});
test("the short formula is the first term, and the next is (15π/4)(m/b)²", () => {
  const b = 1e4;
  near((turn(b, 1) - short(b, 1)) * b * b, (15 * Math.PI) / 4, 2e-3);
});
test("a path that is drawn turns by as much", () => {
  for (const m of [0.05, 0.3, 0.6, 0.75]) {
    const it = path(4, m, 4000, 4000);
    const n = it.x.length - 1;
    const way = Math.atan2(it.y[n] - it.y[n - 1], it.x[n] - it.x[n - 1]);
    let gap = (-way - turn(4, m)) % (2 * Math.PI);
    if (gap < -Math.PI) gap += 2 * Math.PI;
    assert.ok(Math.abs(gap) < 1e-3, `m = ${m}: off by ${gap}`);
  }
  assert.ok(path(4, 0.78, 100, 100).caught, "4 is less than √27 times 0.78");
  assert.ok(!path(4, 0.76, 100, 100).caught);
});
test("without mass, light goes straight at 1", () => {
  const it = path(4, 0, 100, 100);
  it.y.forEach((y) => assert.ok(Math.abs(y - 4) < 1e-3));
  it.x.forEach((x, i) => assert.ok(Math.abs(x - it.t[i]) < 1e-3));
});
test("light that goes straight past the middle is late by Shapiro's delay", () => {
  // out to R and in from R past b: 2R + 4m ln(2R/b) + 2m to first order in m, in this radius (Weinberg 1972, 8.7.4)
  const [b, m, R] = [100, 0.001, 20000];
  const it = path(b, m, R, R);
  const n = it.t.length - 1;
  const late = it.t[n] - it.t[0] - Math.sqrt(it.r[0] ** 2 - b * b) - Math.sqrt(it.r[n] ** 2 - b * b);
  near(late / m, 4 * Math.log((2 * R) / b) + 2, 5e-3);
});
