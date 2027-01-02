// The picture of the lab on what goes past, ray by ray: trace.js against SRKit's own answer for where the light of a point left it, and against closed forms.

import { test } from "node:test";
import assert from "node:assert/strict";
import SR from "../srkit.js";
import { lit } from "../kit/shift.js";
import { oklab } from "../parts/tint.js";
import { SUN, bands, colour, glow, shone } from "../parts/spectrum.js";
import { going, seen, shape } from "../parts/solid.js";
import { THINGS } from "../parts/things.js";
import { LAMP, axes, find, litAt, scene } from "../parts/trace.js";
import { given } from "../parts/trace.gl.js";
import { MOST, SHADER } from "../parts/trace.glsl.js";
import { afford } from "../parts/stage.js";
import flyby, { aboard, eyeOf, moment, photograph } from "../flyby.js";
import { settle } from "../kit/define.js";
import { read } from "../kit/given.js";

const near = (a, b, by = 1e-9, about = "") => assert.ok(Math.abs(a - b) <= by, `${about} ${a} against ${b}`);
const less = (a, b) => a.map((v, i) => v - b[i]);
const ZOOM = 1000;
/** Which pixel of a scene shows a place, for a camera at rest. */
const onto = (v, P) => {
  const d = less(P, v.eyeS.slice(1));
  const dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
  return [v.cx + (v.zoom * dot(v.right)) / dot(v.ahead), v.cy - (v.zoom * dot(v.up)) / dot(v.ahead)];
};
const look = (params, T, more = {}) => {
  const it = moment(params, T);
  return { it, v: scene({ ...params, eye: [T, ...it.eye], way: less(it.X, it.eye), lens: [ZOOM, [0, 0]], street: false, ...more }) };
};

test("trace: the ray to where SRKit sees a point of the surface ends at that point, at the time and with the Doppler factor that SRKit gives", () => {
  // Places on surfaces that face the camera: the middle of a die's side, a ball's points, a coach's wall, the clock's face.
  const spots = {
    die: [[-0.5, 0, 0], [-0.5, 0.2, -0.3], [0, -0.5, 0], [0.3, -0.5, 0.35], [-0.2, 0.1, 0.5]], ball: [[-0.3, -0.4, 0], [0, -0.3, 0.4], [0.3, -0.4, 0]],
    row: [[-3.15, 0, 0], [2.8, -0.35, 0.1]], train: [[-0.35, -0.4, -0.2], [-4.15, 0.1, 0], [1.5, -0.4, 0]], clock: [[0.3, -0.12, 0.2], [-0.5, -0.12, -0.1]], lattice: [[-2.1, -0.785, 0.7], [0, -0.785, 0.7]],
  };
  let hit = 0;
  for (const [what, points] of Object.entries(spots)) for (const speed of [0.02, 0.5, 0.9, 0.99]) for (const far of [3, 9]) for (const turn of [0, 35, -50]) for (const [height, late] of [[8, 0], [30, -0.8], [12, 1.4]]) {
    const params = { what, speed, far, turn, height };
    const T = (late * far) / speed + far * Math.hypot(1, late);
    const { it, v } = look(params, T);
    const body = going(speed, [0, far, 0]);
    for (const own of points) {
      const one = seen(body, own, T, it.eye);
      const d = less(one.at[0], it.eye);
      if (d[0] * v.ahead[0] + d[1] * v.ahead[1] + d[2] * v.ahead[2] < 0.1) continue;
      const found = find(v, ...onto(v, one.at[0]));
      if (found.on !== "thing") continue;
      // Another part of the thing can be in the way. Then it is nearer.
      const off = Math.hypot(...less(found.hit.p, own));
      if (off > 1e-6) {
        const there = seen(body, found.hit.p, T, it.eye);
        assert.ok(Math.hypot(...less(there.at[0], it.eye)) < Math.hypot(...d) + 1e-6, `${what} ${own} at ${speed}: ${found.hit.p}`);
        near(found.D, there.D[0], 1e-6 * there.D[0]);
        continue;
      }
      hit++;
      near(found.D, one.D[0], 1e-7 * one.D[0], `${what} at ${speed}`);
      near(found.t, SR.body.pointAt(body, own, one.t[0]).tau, 1e-6 * (1 + Math.abs(found.t)), "its own clock");
    }
  }
  assert.ok(hit > 300, `${hit} of them were tried`);
});

test("trace: with no delay a ray finds the thing where pointAt has it at that instant, as short as it is measured", () => {
  for (const what of ["die", "ball", "row", "clock", "train"]) for (const speed of [0.3, 0.9, 0.99]) {
    const [far, t, zoom] = [4000, 0.7, 4e6]; // so far away that it is seen without perspective: a thousand pixels to an edge
    const body = going(speed, [0, far, 0]);
    const v = scene({ what, speed, far, eye: [t, 0, 0, 0], way: [0, 1, 0], lens: [zoom, [0, 0]], delay: 0, street: false });
    const middle = (1000 * SR.body.pointAt(body, [0, 0, 0], t).X[0]);
    const long = what === "train" ? [3.57 + 0.07, 4.15] : [THINGS[what].half[0], THINGS[what].half[0]]; // in front the train ends in its buffer beam
    for (const [s, half] of [[1, long[0]], [-1, long[1]]]) {
      let [lo, hi] = [0, 6000];
      const y = what === "train" && s > 0 ? 450 : 0;
      for (let x = 6000; x > 0; x -= 2) if (find(v, middle + s * x, y).on === "thing") { [lo, hi] = [x, x + 2]; break; }
      const ends = SR.body.pointAt(body, [s * half, 0, 0], t).X[0];
      near(middle + s * (lo + hi) / 2, 1000 * ends, 2.5, `${what} at ${speed}`);
    }
  }
});

test("trace: a ball's edge is a circle at any speed", () => {
  for (const speed of [0.5, 0.95]) for (const late of [-1, 0, 1]) {
    const far = 4;
    const T = (late * far) / speed + far * Math.hypot(1, late);
    const { v } = look({ what: "ball", speed, far }, T);
    // The circle on the sky: the directions of its edge are all at one angle from one axis.
    const middle = [0, 0];
    const edge = Array.from({ length: 24 }, (_, i) => {
      const a = (i * Math.PI) / 12;
      let [lo, hi] = [0, 600];
      for (let k = 0; k < 40; k++) {
        const r = (lo + hi) / 2;
        if (find(v, middle[0] + r * Math.cos(a), middle[1] + r * Math.sin(a)).on === "thing") lo = r;
        else hi = r;
      }
      const d = [0, 1, 2].map((k) => v.ahead[k] + (lo * Math.cos(a) * v.right[k]) / ZOOM - (lo * Math.sin(a) * v.up[k]) / ZOOM);
      return d.map((x) => x / Math.hypot(...d));
    });
    // Three of them give the circle's axis, and all the others have to lie on it.
    const [p, q, r] = [edge[0], edge[8], edge[16]];
    const [a, b] = [less(q, p), less(r, p)];
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const long = Math.hypot(...n);
    const cos = edge.map((d) => (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / long);
    for (const c of cos) near(c, cos[0], 1e-8, `${speed} ${late}`);
  }
});

test("trace: aboard, what is straight beside is seen at acos v from ahead, by SRKit's aberration, and the thing is as it is at rest", () => {
  for (const speed of [0.4, 0.9, 0.99]) {
    const params = { what: "die", speed, far: 4, turn: 68, height: 18 };
    const it = aboard(params, 1.3);
    near(it.beside, Math.acos(speed), 1e-12);
    const v = scene({ what: "die", speed, far: 4, eye: it.event, ride: speed, way: less([0, 0, 0], it.own), lens: [ZOOM, [0, 0]] });
    for (let k = 0; k < 3; k++) near(v.eyeB[k + 1], it.own[k], 1e-9, "the camera in the die's frame");
    near(v.eyeB[0], 1.3, 1e-9);
    const found = find(v, 0, 0);
    assert.equal(found.on, "thing");
    near(found.D, 1, 1e-12, "no shift");
    // A direction of the street comes in where SRKit's aberration puts it.
    const way = find({ ...v, solids: [] }, 300, 120);
    const [x, y] = [0.3, -0.12];
    const n = [0, 1, 2].map((k) => v.ahead[k] + x * v.right[k] + y * v.up[k]);
    const back = SR.optics.deaberrate([Math.atanh(speed), 0, 0], n.map((c) => c / Math.hypot(...n)));
    for (let k = 0; k < 3; k++) near(way.back.ds[k], back.n[k], 1e-9);
    near(way.back.D, back.D, 1e-9 * back.D);
  }
});

test("trace: a shadow falls where the thing was when the light that is missing went past it", () => {
  const [speed, far] = [0.9, 4];
  const v = scene({ what: "die", speed, far, eye: [6, 0, 0, 2], way: [0, 1, -0.5], lens: [ZOOM, [0, 0]], street: false });
  const body = going(speed, [0, far, 0]);
  let dark = 0;
  for (let i = 0; i < 400; i++) {
    const found = find(v, -900 + 110 * (i % 20), -200 + 40 * Math.floor(i / 20));
    if (found.on !== "street" || found.hit.n[2] !== 1) continue;
    const lights = litAt(v, found) > 0;
    // By hand: along the ray to the lamp, is there a time at which the point of the ray is inside the die, as pointAt has it?
    let meets = false;
    for (let s = 0.005; s < 3 && !meets; s += 0.005) {
      const t = found.t - s;
      const P = found.hit.p.map((c, k) => c + s * LAMP[k]);
      const middle = SR.body.pointAt(body, [0, 0, 0], t).X;
      const own = [(P[0] - middle[0]) / Math.sqrt(1 - speed * speed), P[1] - middle[1], P[2] - middle[2]];
      if (own.every((c) => Math.abs(c) < 0.47)) meets = true;
    }
    if (meets) {
      dark++;
      assert.equal(lights, false);
    }
  }
  assert.ok(dark > 5, `${dark} in the dark`);
});

test("trace: a wheel's rim is at rest on the rail and its top goes at 2v/(1 + v²), by the Doppler factor of its light", () => {
  const speed = 0.8;
  const far = 400; // from far above and across the light leaves square to the way, for the street
  for (const [z, V] of [[-0.7, 0], [0.7, (2 * speed) / (1 + speed * speed)]]) {
    const v = scene({ what: "wheel", speed, far, eye: [far, 0, 0, 0], way: [0, 1, 0], lens: [1e6, [0, 0]], street: false });
    const [x, y] = onto(v, [0, far, z]);
    const found = find(v, x, y);
    assert.equal(found.on, "thing");
    near(found.D, Math.sqrt(1 - V * V), 0.03, `at ${z}`);
  }
});

test("true light: a black body stays one, as hot by the Doppler factor, and brighter by its fourth power", () => {
  for (const D of [0.5, 2]) {
    let [all, rest] = [0, 0];
    for (let nm = 60; nm < 60000; nm *= 1.01) {
      // Light per wavelength that left at nm·D, with the fifth power for the change of wavelength and of the sky that it fills.
      near((glow(nm * D, 1) * D ** 5) / glow(nm, D), 1, 1e-9);
      all += glow(nm, D) * nm;
      rest += glow(nm, 1) * nm;
    }
    near(all / rest, D ** 4, 2e-3 * D ** 4);
  }
  for (const nm of [100, 420, 500, 590, 5000]) near(bands(nm).reduce((a, b) => a + b), 1, 1e-12);
  assert.ok(SUN > 5700 && SUN < 5800);
});
test("true light: the table gives the same as the sum over wavelengths, and white paint at rest is white", () => {
  for (const v of shone([0, 0, 0], [1, 1, 1], 1, 1)) near(v, 1, 2e-3);
  for (const D of [0.3, 0.71, 1.3, 4]) for (const Din of [0.6, 1, 2.3]) {
    const now = colour(D, D * Din, 1).reduce((a, one) => a + one[1], 0);
    const [r, g, b] = shone([0, 0, 0], [1, 1, 1], D, D * Din);
    near(0.2126 * r + 0.7152 * g + 0.0722 * b, now, 0.02 * now, `${D} ${Din}`);
  }
});
test("the Doppler colours of the picture are those of every other lab", () => {
  for (const D of [0.2, 0.7, 1, 1.5, 6]) for (const L of [0.2, 0.5, 0.8]) {
    const bytes = oklab(D, L).map((v) => Math.round(255 * Math.min(Math.max(v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055, 0), 1)));
    assert.equal(lit(D, L), `rgb(${bytes.join(" ")})`);
  }
});

test("the graphics card is given numbers only, and every name that it is given is in the shader", () => {
  for (const [what, { solids }] of Object.entries(THINGS)) {
    assert.ok(solids.length <= MOST && solids.every((it) => it.length === 12), what);
    for (const [name, [kind, value]] of Object.entries(given(look({ what, speed: 0.9, far: 4 }, 4).v, 100))) {
      assert.match(SHADER, new RegExp(`uniform [^;]*\\b${name}\\b`));
      for (const v of [value].flat()) assert.ok(Number.isFinite(v), `${what} ${name}`);
      if (Number(kind)) assert.equal(value.length % Number(kind), 0, name);
    }
  }
});
test("a slow card gets fewer pixels while things move, and every one when they rest", () => {
  const all = 2e6;
  assert.deepEqual(afford(all, 0.5, true), { share: 1, samples: 2 });
  assert.deepEqual(afford(all, 3, true), { share: 1, samples: 1 });
  const slow = afford(all, 15, true);
  assert.ok(slow.share < 0.6 && slow.share > 0.3);
  assert.ok(afford(all, 15, false).share === 1);
  assert.ok(afford(all, 400, true).share ** 2 * all * 400e-6 < 31, "and never so many that it stops");
});

test("flyby: one photograph, and the far corners send its light first", () => {
  for (const speed of [0.3, 0.9]) {
    const it = photograph({ what: "die", speed, far: 4, shot: 0 });
    const { rays, points } = shape("die");
    const order = [...rays].sort((a, b) => it.points.t[a] - it.points.t[b]);
    assert.ok(points[order[0]][0] < 0 && points[order[0]][1] > 0, "the far one at the back");
    assert.ok(points[order.at(-1)][1] < 0, "and last a near one");
    for (const i of rays) near(it.points.t[i] + Math.hypot(...less(it.points.at[i], it.eye)), it.T, 1e-9, "all of it gets there together");
    assert.ok(it.from < it.first && it.until > it.T);
  }
});
test("flyby: the camera goes round the track at one distance and never under the ground", () => {
  for (const turn of [-180, -40, 0, 90]) for (const height of [0, 20, 85]) near(Math.hypot(...less(eyeOf({ far: 5, turn, height }), [0, 5, 0])), 5, 1e-9);
  assert.ok(eyeOf({ far: 12, turn: 0, height: -10 })[2] > -0.85);
  const [r, u, f] = axes([1, 2, 0.5]);
  near(r[0] * u[0] + r[1] * u[1] + r[2] * u[2], 0);
  near(r[2], 0);
  assert.ok(u[2] > 0 && f[1] > 0);
});
test("flyby: an old link shows what it showed, and a new one says so", () => {
  const was = read(flyby, "?speed=0.8&what=row").options.params;
  const all = settle(flyby, was);
  for (const [name, value] of Object.entries({ seat: "street", show: "seen", ghost: "flat", paint: "shift", turn: 0, height: 0, follow: "yes", far: 4, speed: 0.8, what: "row" })) assert.equal(all[name], value, name);
  assert.equal(settle(flyby, read(flyby, "?ghost=none&time=3").options.params).ghost, "none");
  assert.equal(settle(flyby, read(flyby, "?time=3").options.params).paint, "shift");
  assert.equal(settle(flyby, read(flyby, "").options.params).show, "pair");
  assert.equal(settle(flyby, read(flyby, "?seat=street&speed=0.8").options.params).show, "pair");
  assert.ok(flyby.named().includes("seat"));
});
