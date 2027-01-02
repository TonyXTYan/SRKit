// A camera's picture of a thing that goes past a street at any speed, ray by ray. Each pixel's ray is followed back along the light that comes in there: it is carried into the rest frame of the thing and into that
// of the street, where each is an ordinary solid that stands still, and the nearest hit counts. So the delay of light, the contraction, the aberration and the Doppler factor are in every pixel and none is put in by hand.
// Shadows are the same once more, from the surface back to the lamp.
//
// A ray is K = (time, x, y, z), one unit of way long in the camera's frame. Light that comes in now left earlier, so its time is −1. With time 0 the same ray finds what is there at one instant of the camera's frame: what
// is measured. Rapidity of the camera, of the street and of the thing are all along x. The carrying over is SRKit's boost.
//
// This is the picture in plain JavaScript, for stills, for tests and for a browser without WebGL 2. trace.glsl.js is the same for a graphics card, and trace.gl.js runs it.

import { oklab } from "./tint.js";
import { RGB, shone, table } from "./spectrum.js";
import { DIAL, LOW, NAMES, PAINTS, PATTERNS, STREET, THINGS } from "./things.js";
import SR from "../srkit.js";

export const PAINTINGS = ["plain", "shift", "beam", "true", "hue"];
const SUN = [-0.33, -0.56, 0.76].map((v, _, all) => v / Math.hypot(...all)); // where the lamp stands, for the street: far away, behind the camera and to its left
const CLEAR = 2.7; // how far from the track the camera may be before it is among the trees
const EPS = 2e-3;
const NONE = 1e9;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const boost = (K, [c, s]) => [c * K[0] + s * K[1], c * K[1] + s * K[0], K[2], K[3]];
const whole = (d) => d.map((v) => (Math.abs(v) < 1e-6 ? 1e-6 : v));
/** SRKit's boost along x by a rapidity, as the two numbers that it multiplies with. */
const pair = (phi) => {
  const { t, X } = SR.optics.boost([phi, 0, 0], 1, [0, 0, 0]);
  return [t, -X[0]];
};

/** The three axes of a camera that looks along `way`, with up as far up as it can be. */
export function axes(way) {
  const f = unit(way);
  const flat = Math.hypot(f[0], f[1]);
  const r = flat > 1e-9 ? [f[1] / flat, -f[0] / flat, 0] : [1, 0, 0];
  return [r, [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], f];
}
/**
 * All that a picture needs to know, as the shader takes it.
 *   what, speed, far   the thing, its speed along x, and how far its track is
 *   eye       the camera's event in the street's frame: [time, x, y, z]
 *   ride      the camera's own speed along x
 *   way       where it looks, in its own frame
 *   lens      pixels to a slope of 1, and [x, y] its middle counts from the top left
 *   delay     1 for what is seen, 0 for what is measured at one instant of the camera's frame
 *   paint     one of PAINTINGS
 *   dusk      how much of the daylight is left: 1 by day
 *   street    whether there are houses, trees and clocks on posts. Those on a side that the camera stands on or behind are left out, or it would look through them
 */
export function scene({ what, speed, far, eye, ride = 0, way, lens: [zoom, [cx, cy]], delay = 1, paint = "plain", dusk = 1, street = true }) {
  const [b, c] = [Math.atanh(speed), Math.atanh(ride)];
  const [ch, sh] = pair(b);
  const from = boost([eye[0], eye[1], eye[2] - far, eye[3]], [ch, -sh]);
  const { solids, half } = THINGS[what];
  const [right, up, ahead] = axes(way);
  const off = eye[2] - far;
  return {
    solids, half, eyeS: eye, eyeB: from, toS: c === 0 ? [1, 0] : pair(c), toB: pair(c - b), sb: [ch, sh], right, up, ahead, zoom, cx, cy, delay, far, speed, near: street && off > -CLEAR, away: street && off < CLEAR, paint: PAINTINGS.indexOf(paint),
    light: [0.85 * (0.35 + 0.65 * dusk), 0.3 * (0.45 + 0.55 * dusk), 1.05 * dusk * dusk + 0.012],
  };
}

const hash = (k, row) => {
  let h = (Math.imul(k + 4096, 374761393) + Math.imul(row, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
};
const part = (h, i) => ((h >>> (8 * i)) & 255) / 255;
const cover = (edge, px) => Math.min(Math.max(0.5 - edge / px, 0), 1);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const blend = (a, b, s) => (s <= 0 ? a : s >= 1 ? b : a.map((v, k) => v + (b[k] - v) * s));
const times = (a, s) => a.map((v) => v * s);
const P = PAINTS;

// --- solids, each about its own middle: the way to the front of it, with its outward normal in N
let N = [0, 0, 1];
function onBox(ox, oy, oz, d, a, r) {
  const [mx, my, mz] = [1 / d[0], 1 / d[1], 1 / d[2]];
  const [qx, qy, qz] = [mx * ox, my * oy, mz * oz];
  const [kx, ky, kz] = [Math.abs(mx) * (a[0] + r), Math.abs(my) * (a[1] + r), Math.abs(mz) * (a[2] + r)];
  const tn = Math.max(-qx - kx, -qy - ky, -qz - kz);
  const tf = Math.min(-qx + kx, -qy + ky, -qz + kz);
  if (tn > tf || tn < 0) return NONE;
  if (!(r > 0)) {
    N = tn === -qx - kx ? [-Math.sign(d[0]), 0, 0] : tn === -qy - ky ? [0, -Math.sign(d[1]), 0] : [0, 0, -Math.sign(d[2])];
    return tn;
  }
  let t = tn;
  const p = [ox + t * d[0], oy + t * d[1], oz + t * d[2]];
  const s = p.map(Math.sign);
  const [x, y, z] = p.map((v, k) => v * s[k] - a[k]);
  if (Math.min(Math.max(x, y), Math.max(y, z), Math.max(z, x)) >= 0) {
    const rd = d.map((v, k) => v * s[k]);
    const ro = [ox * s[0], oy * s[1], oz * s[2]];
    const oc = ro.map((v, k) => v - a[k]);
    t = NONE;
    const all = oc[0] * rd[0] + oc[1] * rd[1] + oc[2] * rd[2];
    const h = all * all - (dot(oc, oc) - r * r);
    if (h > 0) t = -all - Math.sqrt(h);
    for (let k = 0; k < 3; k++) {
      const [i, j] = [(k + 1) % 3, (k + 2) % 3];
      const e = rd[i] * rd[i] + rd[j] * rd[j];
      const b = oc[i] * rd[i] + oc[j] * rd[j];
      let w = b * b - e * (oc[i] * oc[i] + oc[j] * oc[j] - r * r);
      if (w > 0) {
        w = (-b - Math.sqrt(w)) / e;
        if (w > 0 && w < t && Math.abs(ro[k] + rd[k] * w) < a[k]) t = w;
      }
    }
    if (t >= NONE) return NONE;
  }
  N = unit([ox + t * d[0], oy + t * d[1], oz + t * d[2]].map((v, k) => Math.sign(v) * Math.max(Math.abs(v) - a[k], 1e-6)));
  return t;
}
function onBall(ox, oy, oz, d, r) {
  const b = ox * d[0] + oy * d[1] + oz * d[2];
  const h = b * b - (ox * ox + oy * oy + oz * oz) + r * r;
  if (h < 0) return NONE;
  const t = -b - Math.sqrt(h);
  if (t <= 0) return NONE;
  N = [(ox + t * d[0]) / r, (oy + t * d[1]) / r, (oz + t * d[2]) / r];
  return t;
}
/** A closed cylinder along `axis`. */
function onTin(ox, oy, oz, d, r, half, axis) {
  const o = [ox, oy, oz];
  const [i, j] = [(axis + 1) % 3, (axis + 2) % 3];
  let t = NONE;
  const a = d[i] * d[i] + d[j] * d[j];
  const b = o[i] * d[i] + o[j] * d[j];
  const h = b * b - a * (o[i] * o[i] + o[j] * o[j] - r * r);
  if (h > 0) {
    const s = (-b - Math.sqrt(h)) / a;
    if (s > 0 && Math.abs(o[axis] + s * d[axis]) < half) {
      t = s;
      N = [0, 0, 0];
      N[i] = (o[i] + s * d[i]) / r;
      N[j] = (o[j] + s * d[j]) / r;
    }
  }
  const s = (-half * Math.sign(d[axis]) - o[axis]) / d[axis];
  const [u, v] = [o[i] + s * d[i], o[j] + s * d[j]];
  if (s > 0 && s < t && u * u + v * v < r * r) {
    t = s;
    N = [0, 0, 0];
    N[axis] = -Math.sign(d[axis]);
  }
  return t;
}

// --- what is painted on them
function dial(x, y, time, px) {
  const r = Math.hypot(x, y);
  let c = blend(P.ink, P.cream, cover(r - 0.92, px));
  const a = (Math.atan2(x, y) * 6) / Math.PI;
  const near = (Math.abs(a - Math.floor(a + 0.5)) * Math.PI * r) / 6;
  c = blend(c, P.ink, cover(Math.max(near - 0.03, Math.abs(r - 0.8) - 0.07), px));
  const w = (2 * Math.PI * time) / DIAL;
  const [s, k] = [Math.sin(w), Math.cos(w)];
  c = blend(c, P.red, cover(Math.max(Math.abs(x * k - y * s) - 0.045, Math.abs(x * s + y * k - 0.28) - 0.48), px));
  return blend(c, P.ink, cover(r - 0.09, px)).slice(0, 3);
}
/** Opposite sides add up to seven, and the one is in front. */
function pips(p, a, base, px) {
  const q = p.map((v, k) => v / a[k]);
  const m = q.map(Math.abs);
  const axis = m[0] > m[1] && m[0] > m[2] ? 0 : m[1] > m[2] ? 1 : 2;
  const s = Math.sign(q[axis]);
  const [x, y] = [q[(axis + 1) % 3] * s, q[(axis + 2) % 3]];
  const n = [[1, 6], [5, 2], [3, 4]][axis][s > 0 ? 0 : 1];
  const corner = Math.hypot(Math.abs(x) - 0.5, Math.abs(y) - 0.5);
  let e = n % 2 ? Math.hypot(x, y) : 9;
  if (n > 1 && Math.abs(x + y) > Math.abs(x - y)) e = Math.min(e, corner);
  if (n > 3) e = Math.min(e, corner);
  if (n === 6) e = Math.min(e, Math.hypot(x, Math.abs(y) - 0.5));
  return blend(base, n === 1 ? P.red : P.ink, cover(e - (n === 1 ? 0.24 : 0.16), px / a[0]));
}

/** What a ray has hit: how far along it, where, which way the surface faces, its paint and shine, its own velocity and whether it glows, all in the rest frame that the ray is in. */
const hitOf = (s, p, n, w, u = [0, 0, 0], glow = 0) => ({ s, p, n, w, u, glow });

/** The first solid of the thing along a ray in its own frame, nearer than `most`. Its time goes on by `kt` for each unit of the way. */
export function onThing(v, o, d, t0, kt, pix, any = false, most = NONE) {
  const m = d.map((x) => 1 / x);
  const k = m.map((x, i) => Math.abs(x) * (v.half[i] + 0.02));
  const tn = Math.max(...m.map((x, i) => -x * o[i] - k[i]));
  const tf = Math.min(...m.map((x, i) => -x * o[i] + k[i]));
  if (tn > tf || tf < 0) return null;
  let best = most;
  let [which, sub, normal] = [null, 0, null];
  for (const it of v.solids) {
    const kind = it[0];
    const [x, y, z] = [o[0] - it[4], o[1] - it[5], o[2] - it[6]];
    let [t, kindOf] = [NONE, 0];
    if (kind === 0) t = onBox(x, y, z, d, [it[8], it[9], it[10]], it[11]);
    else if (kind === 1) t = onBall(x, y, z, d, it[8]);
    else if (kind === 2) t = onTin(x, y, z, d, it[8], it[9], it[7]);
    else if (kind === 3) [t, kindOf] = onWheels(it, v.speed, x, y, z, d, t0, kt);
    else {
      const [cx, cy, cz] = [o[0], o[1], o[2]];
      [t, kindOf] = onLattice(it, [cx, cy, cz], d, m, Math.max(tn, 0));
    }
    if (t < best) {
      if (any) return true;
      [best, which, normal, sub] = [t, it, N, kindOf];
    }
  }
  if (!which) return null;
  const at = [o[0] + best * d[0], o[1] + best * d[1], o[2] + best * d[2]];
  const p = [at[0] - which[4], at[1] - which[5], at[2] - which[6]];
  const px = Math.max(best * pix, 1e-4);
  const [kind, name, pattern, more] = which;
  let w = P[NAMES[name]];
  let u = [0, 0, 0];
  if (kind === 3) {
    const spin = v.speed / which[8];
    u = [p[2] * spin, 0, -p[0] * spin];
    w = [w, P.steel, P.ink, w, P.red][sub];
  } else if (kind === 4) w = [P.ivory, P.red, P.green, P.blue][sub - 5];
  else if (pattern === PATTERNS.pips) w = pips(p, [which[8] + which[11], which[9] + which[11], which[10] + which[11]], w, px);
  else if (pattern === PATTERNS.checks) {
    const i = Math.floor((Math.atan2(p[1], p[0]) * 6) / Math.PI + 12);
    const j = Math.floor((Math.acos(clamp(p[2] / which[8], -1, 1)) * 6) / Math.PI);
    if ((i + j) % 2 === 1) w = P.ivory;
  } else if (pattern === PATTERNS.dial) {
    w = Math.abs(normal[1]) > 0.5 ? [...dial((-Math.sign(normal[1]) * p[0]) / which[8], p[2] / which[8], t0 + kt * best, px / which[8]), w[3]] : P.brass;
  } else if (pattern === PATTERNS.windows) {
    const a = [which[8] + which[11], which[9] + which[11], which[10] + which[11]];
    if (normal[2] > 0.6) w = P.slate;
    else if (Math.abs(normal[1]) > 0.6) {
      const n = more > 0 ? 1 : 5;
      const each = (1.8 * a[0]) / n;
      const off = p[0] / each + 0.5 * (n - 1);
      const aside = Math.abs(off - clamp(Math.floor(off + 0.5), 0, n - 1)) * each;
      w = blend(w, P.glass, cover(Math.max(aside - 0.34 * each, Math.abs(p[2] - 0.3 * a[2]) - 0.3 * a[2]), px));
      w = blend(w, P.cream, cover(Math.abs(p[2] + 0.2 * a[2]) - 0.02, px));
    } else if (more === 0) w = P.slate;
  } else if (pattern === PATTERNS.ends) {
    w = Math.abs(normal[0]) > 0.5
      ? blend(P.ink, P.brass, cover(Math.abs(Math.hypot(p[1], p[2]) - 0.72 * which[8]) - 0.015, px))
      : blend(w, P.brass, cover(Math.abs(p[0] - 0.34 * Math.floor(p[0] / 0.34 + 0.5)) - 0.018, px));
  }
  return hitOf(best, at, normal, w, u, NAMES[name] === "lamp" ? 1 : 0);
}
/** For its axle a wheel that rolls is a round one with straight spokes, whose rim goes at the speed of the whole. Where a spoke is depends on when the light was there. */
function onWheels(it, speed, x, y0, z, d, t0, kt) {
  const [, , spokes, hub] = it;
  const [apart, r, h, tyre] = [it[7], it[8], it[9], it[10]];
  const inner = r - tyre;
  let [t, kind, n] = [NONE, 0, N];
  const a = d[0] * d[0] + d[2] * d[2];
  const b = x * d[0] + z * d[2];
  const e = x * x + z * z;
  const flat = [0, -Math.sign(d[1]), 0];
  for (const side of apart === 0 ? [-1] : [-1, 1]) {
    const y = y0 - apart * side;
    let s = (-h * Math.sign(d[1]) - y) / d[1];
    let [gx, gz] = [x + s * d[0], z + s * d[2]];
    let l = Math.hypot(gx, gz);
    if (s > 0 && s < t && l < r && (l > inner || l < hub)) [t, kind, n] = [s, l > inner ? 1 : 2, flat];
    s = -y / d[1];
    [gx, gz] = [x + s * d[0], z + s * d[2]];
    l = Math.hypot(gx, gz);
    if (s > 0 && s < t && l < inner) {
      const turn = Math.atan2(gz, gx) + (speed / r) * (t0 + kt * s);
      const each = (2 * Math.PI) / spokes;
      const off = turn / each;
      const spoke = Math.floor(off + 0.5);
      if (Math.abs(off - spoke) * each * l < 0.022 + 0.03 * (r - l) * (1 - l / r)) [t, kind, n] = [s, spoke % spokes === 0 ? 4 : 3, flat];
    }
    let w = b * b - a * (e - r * r);
    if (w > 0) {
      s = (-b - Math.sqrt(w)) / a;
      if (s > 0 && s < t && Math.abs(y + s * d[1]) < h) [t, kind, n] = [s, 1, [(x + s * d[0]) / r, 0, (z + s * d[2]) / r]];
      w = b * b - a * (e - inner * inner);
      if (w > 0) {
        s = (-b + Math.sqrt(w)) / a;
        if (s > 0 && s < t && Math.abs(y + s * d[1]) < h) [t, kind, n] = [s, 1, [-(x + s * d[0]) / inner, 0, -(z + s * d[2]) / inner]];
      }
    }
  }
  N = n;
  return [t, kind];
}
function onLattice(it, o, d, m, from) {
  const [step, rod, node] = [it[3], it[8], it[9]];
  const count = [it[4], it[5], it[6]];
  const half = count.map((c) => (c - 1) / 2);
  const cell = o.map((v, k) => clamp(Math.floor((v + from * d[k]) / step + half[k] + 0.5), 0, count[k] - 1));
  let [t, kind, n] = [NONE, 0, N];
  for (let j = 0; j < 14; j++) {
    const c = o.map((v, k) => v - (cell[k] - half[k]) * step);
    let one = onBall(c[0], c[1], c[2], d, node);
    if (one < t) [t, kind, n] = [one, 5, N];
    for (let axis = 0; axis < 3; axis++) {
      const lo = cell[axis] > 0 ? -step / 2 : 0;
      const hi = cell[axis] < count[axis] - 1 ? step / 2 : 0;
      const wide = [rod, rod, rod];
      wide[axis] = (hi - lo) / 2;
      const q = [...c];
      q[axis] -= (hi + lo) / 2;
      one = onBox(q[0], q[1], q[2], d, wide, 0);
      if (one < t) [t, kind, n] = [one, 6 + axis, N];
    }
    const ends = cell.map((v, k) => ((v - half[k] + 0.5 * Math.sign(d[k])) * step - o[k]) * m[k]);
    const next = Math.min(...ends);
    if (t < next + node) break;
    for (let k = 0; k < 3; k++) if (ends[k] <= next) cell[k] += Math.sign(d[k]);
    if (cell.some((v, k) => v < 0 || v > count[k] - 1)) break;
  }
  N = n;
  return [t, kind];
}

const SLOPE = [0.591364, 0.806405]; // of a roof
/** The first thing of the street along a ray in its own frame: the ground, the rails, houses, trees and clocks on posts. */
export function onStreet(v, o, d, t0, kt, pix, any = false) {
  const m = d.map((x) => 1 / x);
  let [best, what, normal, at, mark] = [NONE, 0, null, null, 0];
  if (!any) {
    const s = (LOW - o[2]) * m[2];
    if (s > 0) [best, what, normal] = [s, 1, [0, 0, 1]];
  }
  const between = (x, y, z, deep, tall, low) => {
    const [x1, x2] = [(-STREET.reach - x) * m[0], (STREET.reach - x) * m[0]];
    const [y1, y2] = [(-deep - y) * m[1], (deep - y) * m[1]];
    const [z1, z2] = [(low - z) * m[2], (tall - z) * m[2]];
    return [Math.max(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2), 0), Math.min(Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2))];
  };
  for (const side of [-1, 1]) {
    const [y, z] = [o[1] - v.far - side * STREET.rail, o[2] - LOW - 0.05];
    const [s0, s1] = between(o[0], y, z, 0.035, 0.05, -0.05);
    if (s0 < s1 && s0 > EPS && s0 < best) {
      if (any) return true;
      [best, what] = [s0, 2];
      normal = Math.abs(z + s0 * d[2]) - 0.05 > Math.abs(y + s0 * d[1]) - 0.035 ? [0, 0, 1] : [0, -Math.sign(d[1]), 0];
    }
  }
  for (let row = 0; row < 6; row++) {
    const near = row % 2 === 1;
    if (!(near ? v.near : v.away)) continue;
    const sort = row >> 1;
    const aside = [STREET.house, STREET.tree, STREET.post][sort] * (near ? -1 : 1);
    const shift = sort === 2 ? STREET.step / 2 : 0;
    const [x, y, z] = [o[0] + shift, o[1] - v.far - aside, o[2] - LOW];
    const [s0, s1] = between(x, y, z, [STREET.deep, 0.62, 0.06][sort], [5.2, 2.1, 2.6][sort], 0);
    if (s0 >= s1 || s0 > best) continue;
    const go = Math.sign(d[0]);
    let cell = Math.floor((x + s0 * d[0]) / STREET.step + 1e-4 * go);
    for (let j = 0; j < 31; j++) {
      const c = x - (cell + 0.5) * STREET.step;
      const h = hash(cell, row);
      let [t, kind, n] = [NONE, 3, null];
      if (sort === 0) {
        const [a, wall] = [1.3 + 0.55 * part(h, 0), 1.9 + 1.7 * part(h, 1)];
        let from = (-go * a - c) * m[0];
        let to = (go * a - c) * m[0];
        let on = [-go, 0, 0];
        const gy = Math.sign(d[1]);
        const side = (-gy * STREET.deep - y) * m[1];
        if (side > from) [from, on] = [side, [0, -gy, 0]];
        to = Math.min(to, (gy * STREET.deep - y) * m[1]);
        for (const slope of [-1, 1]) {
          const rest = SLOPE[0] * slope * (STREET.deep * slope - y) + SLOPE[1] * (wall - z);
          const turn = SLOPE[0] * slope * d[1] + SLOPE[1] * d[2];
          if (turn < 0) {
            if (rest / turn > from) [from, on] = [rest / turn, [0, SLOPE[0] * slope, SLOPE[1]]];
          } else to = Math.min(to, rest / Math.max(turn, 1e-7));
        }
        if (from < to && from > EPS) [t, n] = [from, on];
      } else if (sort === 1) {
        t = onBall(c, y, z - 1.35, d, 0.44 + 0.16 * part(h, 0));
        n = N;
        const s = onTin(c, y, z - 0.5, d, 0.06, 0.5, 2);
        if (s < t) [t, kind, n] = [s, 4, N];
      } else {
        [t, kind] = [onTin(c, y, z - 1, d, 0.035, 1, 2), 5];
        n = N;
        const s = onTin(c, y, z - 2.25, d, 0.32, 0.05, 1);
        if (s < t) [t, kind, n] = [s, 6, N];
      }
      if (t < NONE && t > EPS) {
        if (t < best) {
          if (any) return true;
          [best, what, normal, mark] = [t, sort === 0 ? 7 : kind, n, h];
          at = [c + t * d[0], y + t * d[1], z + t * d[2]];
        }
        break;
      }
      const next = ((cell + 0.5 + 0.5 * go) * STREET.step - x) * m[0];
      if (next > s1 || next > best) break;
      cell += go;
    }
  }
  if (!what || any) return null;
  const p = [o[0] + best * d[0], o[1] + best * d[1], o[2] + best * d[2]];
  const px = Math.max(best * pix, 1e-4);
  const flat = px / Math.max(Math.abs(d[2]), 0.02);
  let w;
  if (what === 1) {
    const [x, y] = [p[0], p[1] - v.far];
    const off = Math.abs(x - Math.floor(x + 0.5));
    if (Math.abs(y) < 0.85) {
      const every = (((Math.floor(x + 0.5) % 5) + 5) % 5) < 0.5 ? 1.7 : 1;
      w = blend(P.gravel, times(P.wood, every), cover(Math.max(off - 0.13, Math.abs(y) - 0.62), flat));
    } else if (Math.abs(y) < STREET.paved) {
      const across = Math.abs(y - Math.floor(y + 0.5));
      const odd = (((Math.floor(x + 0.5) + Math.floor(y + 0.5)) % 2) + 2) % 2;
      w = times(P.stone, (0.94 + 0.1 * odd * Math.min(1, 0.4 / flat)) * (1 - 0.45 * Math.max(cover(0.5 - off - 0.02, flat), cover(0.5 - across - 0.02, flat))));
    } else w = times(P.grass, 0.9 + 0.2 * part(hash(Math.floor(x), Math.floor(y) + 64), 1) * Math.min(1, 0.5 / flat));
  } else if (what === 2) w = P.steel;
  else if (what === 3) w = times(P.leaf, 0.8 + 0.5 * part(mark, 2));
  else if (what === 4) w = P.wood;
  else if (what === 5) w = P.slate;
  else if (what === 6) w = Math.abs(normal[1]) > 0.5 ? [...dial((-Math.sign(normal[1]) * at[0]) / 0.32, (at[2] - 2.25) / 0.32, t0 + kt * best, px / 0.32), 0] : P.slate;
  else {
    w = times([P.brick, P.cream, P.stone, P.brick][(mark >>> 24) % 4], 0.85 + 0.25 * part(mark, 2));
    w[3] = 0;
    if (normal[2] > 0.1) w = times(P.slate, (0.8 + 0.7 * part(mark, 2)) * (0.92 + 0.08 * (at[2] * 4 - Math.floor(at[2] * 4) >= 0.5 ? 1 : 0)));
    else if (Math.abs(normal[1]) > 0.5) {
      const [col, up] = [at[0] / 0.85, at[2] / 1.1];
      const floor = Math.floor(up);
      const aside = Math.abs(col - clamp(Math.floor(col + 0.5), -1, 1)) * 0.85;
      const over = Math.abs(up - floor - 0.55) * 1.1;
      if (floor < 0.5 && Math.abs(col) < 0.5) w = blend(w, P.wood, cover(Math.max(Math.abs(at[0]) - 0.2, at[2] - 0.95), px));
      else if (floor * 1.1 + 0.95 < 1.9 + 1.7 * part(mark, 1)) {
        w = blend(w, P.ivory, cover(Math.max(aside - 0.22, over - 0.33), px));
        w = blend(w, P.glass, cover(Math.max(aside - 0.18, over - 0.29), px));
      }
    }
  }
  return hitOf(best, p, normal, w);
}

// --- light
const LUM = [0.2126, 0.7152, 0.0722];
const [A, B, C] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
export const atRest = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((w) => shone([0, 0, 0], w, 1, 1)); // for plain paint, a column for each kind of paint
const WHITE = [1, 1, 1];
/** How bright white paint looks with these factors, against white paint at rest. */
const whiteAt = (D, hot) => Math.max(dot(shone(C, WHITE, D, hot), LUM), 1e-20);
/** Linear red, green and blue of a surface with the paint `w`: `own` is even light from all round, `lamp` the lamp's and `shine` its glint, `D` the Doppler factor on the way to the camera and `Din` the one on the way from the lamp. */
function paintOf(kind, w, own, lamp, shine, D, Din) {
  if (kind < 3) {
    const c = [0, 1, 2].map((k) => (atRest[0][k] * w[0] + atRest[1][k] * w[1] + atRest[2][k] * w[2]) * (own + lamp) + shine);
    if (kind === 0) return c;
    let L = 0.93 * Math.cbrt(Math.max(dot(c, LUM), 0));
    if (kind === 2) L *= clamp(0.6 + 0.16 * 1.7371779 * Math.log(D), 0.14, 0.92) / 0.7; // ten times as bright by D⁴ is a step of 0.16
    return oklab(D, L);
  }
  const hot = D * Din;
  shone(A, [w[0] * own, w[1] * own, w[2] * own], D, D);
  shone(B, [w[0] * lamp + shine, w[1] * lamp + shine, w[2] * lamp + shine], D, hot);
  const [a, b] = kind === 3 ? [1, 1 / (Din * Din)] : [1 / whiteAt(D, D), 1 / whiteAt(D, hot)];
  return [a * A[0] + b * B[0], a * A[1] + b * B[1], a * A[2] + b * B[2]];
}
function sky(v, dz, D) {
  const up = Math.sqrt(clamp(dz * 1.6 + 0.02, 0, 1));
  return paintOf(v.paint, [0, 1, 2].map((k) => P.sky[k] + (P.zenith[k] - P.sky[k]) * up), v.light[2], 0, 0, D, 1);
}
/** Brought within what a screen can show: bright light bends towards white and keeps its hue as long as it can. */
function shown(c) {
  const Y = Math.max(dot(c, LUM), 1e-9);
  const to = Y < 0.7 ? Y : 0.7 + 0.3 * (1 - Math.exp((0.7 - Y) / 0.3));
  c = c.map((x) => (x * to) / Y);
  const [low, high] = [Math.min(...c), Math.max(...c)];
  if (low < 0) c = c.map((x) => x + ((to - x) * low) / (low - to));
  if (high > 1) c = c.map((x) => x + ((to - x) * (high - 1)) / Math.max(high - to, 1e-6));
  return c.map((x) => clamp(x, 0, 1));
}

/** The ray of a pixel, in the camera's frame and in the two others. */
export function rayAt(v, x, y) {
  const [a, b] = [(x - v.cx) / v.zoom, (v.cy - y) / v.zoom];
  const n = unit([0, 1, 2].map((k) => v.ahead[k] + a * v.right[k] + b * v.up[k]));
  const K = [-v.delay, ...n];
  return { K, street: boost(K, v.toS), thing: boost(K, v.toB) };
}
/**
 * What a pixel shows, or null for the sky: which of the two it is on, where, and the light's Doppler factors. `pix` is how wide a pixel is at the distance of 1. A beam of light is as wide for whoever looks at it, so in
 * a frame in which its way is longer it opens that much less.
 */
export function find(v, x, y, pix = 1 / v.zoom) {
  const { street: Ks, thing: Kb } = rayAt(v, x, y);
  const [ls, lb] = [Math.hypot(Ks[1], Ks[2], Ks[3]), Math.hypot(Kb[1], Kb[2], Kb[3])];
  const [ds, db] = [whole([Ks[1] / ls, Ks[2] / ls, Ks[3] / ls]), whole([Kb[1] / lb, Kb[2] / lb, Kb[3] / lb])];
  const street = onStreet(v, [v.eyeS[1], v.eyeS[2], v.eyeS[3]], ds, v.eyeS[0], Ks[0] / ls, pix / ls);
  const thing = onThing(v, [v.eyeB[1], v.eyeB[2], v.eyeB[3]], db, v.eyeB[0], Kb[0] / lb, pix / lb, false, street ? (street.s / ls) * lb : NONE);
  const back = { ds, D: v.delay ? 1 / Math.abs(Ks[0]) : 1 };
  const hit = thing ?? street;
  if (!hit) return { back, hit: null };
  const from = thing ? Kb : Ks;
  const lamp = [-1, ...SUN];
  const moving = boost(lamp, [v.sb[0], -v.sb[1]]);
  const own = thing ? moving : lamp;
  const { u, n } = hit;
  const g = 1 / Math.sqrt(Math.max(1 - dot(u, u), 1e-4));
  const Din = g * (-own[0] + own[1] * u[0] + own[2] * u[1] + own[3] * u[2]);
  const Dout = v.delay ? 1 / (g * (Math.abs(from[0]) + from[1] * u[0] + from[2] * u[1] + from[3] * u[2])) : 1;
  return { back, hit, on: thing ? "thing" : "street", own, moving, from, Din, D: Dout, t: thing ? v.eyeB[0] + (Kb[0] / lb) * hit.s : v.eyeS[0] + (Ks[0] / ls) * hit.s, facing: (n[0] * own[1] + n[1] * own[2] + n[2] * own[3]) / Din, pix };
}
/** Whether the lamp's light gets to what was found. */
export function litAt(v, { hit, on, own, moving, t, facing }) {
  if (facing <= 0) return 0;
  const p = hit.p.map((x, k) => x + hit.n[k] * EPS);
  if (on === "thing") return onThing(v, p, whole(unit(own.slice(1))), t, -1, 0, true) ? 0 : facing;
  const e = boost([t, p[0], p[1] - v.far, p[2]], [v.sb[0], -v.sb[1]]);
  return onThing(v, e.slice(1), whole(unit(moving.slice(1))), e[0], -1, 0, true) || onStreet(v, p, whole(SUN), 0, -1, 0, true) ? 0 : facing;
}
function look(v, x, y) {
  const it = find(v, x, y);
  const { back, hit } = it;
  if (!hit) return shown(sky(v, back.ds[2], back.D));
  const lit = litAt(v, it);
  const { w, n, glow } = hit;
  let shine = 0;
  if (lit > 0 && w[3] > 0) {
    const [a, b] = [unit(it.own.slice(1)), unit(it.from.slice(1))];
    shine = 0.5 * w[3] * v.light[0] * Math.max(dot(unit(a.map((c, k) => c - b[k])), n), 0) ** 70;
  }
  let c = paintOf(v.paint, w, v.light[1] * (0.72 + 0.28 * n[2]) + glow, v.light[0] * lit, shine, it.D, v.delay ? it.Din : 1);
  if (it.on === "street") {
    const off = Math.hypot(hit.p[0] - v.eyeS[1], hit.p[1] - v.eyeS[2]) / 42;
    const far = sky(v, 0, back.D);
    const s = Math.exp(-off * off);
    c = c.map((x_, k) => far[k] + (x_ - far[k]) * s);
  }
  return shown(c);
}
const encode = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
/** The picture into RGBA bytes. `of(i, j)` gives the scene that a pixel belongs to, or null for a pixel to leave, so that several can share a picture. */
export function trace(out, width, height, of) {
  table();
  for (let j = 0, at = 0; j < height; j++) for (let i = 0; i < width; i++, at += 4) {
    const v = of(i, j);
    if (!v) continue;
    const c = look(v, i + 0.5, j + 0.5);
    for (let k = 0; k < 3; k++) out[at + k] = encode(c[k]);
    out[at + 3] = 255;
  }
  return out;
}
export { RGB, SUN as LAMP };
