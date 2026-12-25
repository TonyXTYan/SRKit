// Light passing a mass that does not spin: exact null geodesics of Schwarzschild's spacetime, c = G = 1. `m` is GM/c², `b` how far off
// centre the light was aimed from far away, and r the radius by which a circle has length 2πr. Nothing here is a weak-field formula,
// but for `short`, which is there to be compared.

/** Light aimed closer than this times m falls in: √27. */
export const CATCH = Math.sqrt(27);

// Gauss and Legendre's ten points on [-1, 1]: five of them, and their mirror images.
const AT = [0.14887433898163122, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717];
const WEIGHT = [0.29552422471475287, 0.26926671930999635, 0.21908636251598204, 0.1494513491505806, 0.06667134430868814];

/**
 * The whole angle by which light turns, from far away to far away. Infinite if it falls in.
 *
 * With u = 1/r the path obeys (du/dφ)² = f(u) = 1/b² − u² + 2m u³ = 2m (u − u₁)(u − u₂)(u − u₃), where u₃ < 0 < u₁ < u₂ and u₁ is the
 * closest point. The turn is 2 ∫₀^u₁ du/√f − π. Putting u = u₁(1 − s²) takes the root out of the denominator. The rest,
 * 2m(u₂ − u) = 1 − 2m(u₁ + u₃ + u), has no difference of large numbers for small m, because the three roots add up to 1/(2m).
 */
export function turn(b, m) {
  b = Math.abs(b);
  if (b <= CATCH * m) return Infinity;
  if (m === 0) return 0;
  const root = (u) => { // Newton's steps, from the side on which they cannot overshoot
    for (let i = 0; i < 60; i++) {
      const step = (1 / (b * b) - u * u + 2 * m * u ** 3) / (-2 * u + 6 * m * u * u);
      u -= step;
      if (Math.abs(step) < 1e-15 * Math.abs(u)) break;
    }
    return u;
  };
  const u1 = root(1 / b);
  const u3 = root(-1 / b);
  const g = (s) => {
    const u = u1 * (1 - s * s);
    return 4 * Math.sqrt(u1 / ((1 - 2 * m * (u1 + u3 + u)) * (u - u3)));
  };
  // Close to being caught the integrand is sharp at s = 0, so the pieces shrink towards it.
  let sum = 0;
  for (let hi = 1, k = 0; k < 40; k++, hi /= 2) {
    const lo = k === 39 ? 0 : hi / 2;
    const [mid, half] = [(hi + lo) / 2, (hi - lo) / 2];
    for (let i = 0; i < 5; i++) sum += WEIGHT[i] * half * (g(mid - half * AT[i]) + g(mid + half * AT[i]));
  }
  return sum - Math.PI;
}
/** What the short weak-field formula has for it, 4GM/(c²b). */
export const short = (b, m) => (4 * m) / Math.abs(b);
/** How much a clock that hovers at r finds the light raised in frequency. */
export const raised = (r, m) => 1 / Math.sqrt(1 - (2 * m) / r);

/**
 * The path of light that comes from x = −∞ along y = b, from x = −from until it has fallen in or is farther than `far` on its way out.
 * Lists of places, of r, and of the time t at which a clock far away has it there. All paths start on one flat front, at t = −from.
 * Steps of Runge and Kutta's fourth order in the affine parameter λ, of 1/24 of r: dt/dλ = 1/(1 − 2m/r), dφ/dλ = b/r², d²r/dλ² = b²(r − 3m)/r⁴.
 */
export function path(b, m, from, far) {
  let r = Math.hypot(from, b);
  let p = -Math.sqrt(1 - (1 - (2 * m) / r) * (b / r) ** 2);
  let phi = 0; // turned so far
  let t = -from;
  const start = Math.atan2(b, -from);
  const it = { b, t: [], x: [], y: [], r: [], caught: false };
  const pull = (r) => (b * b * (r - 3 * m)) / r ** 4;
  const spin = (r) => b / (r * r);
  const slow = (r) => 1 / (1 - (2 * m) / r);
  for (let i = 0; i < 4000; i++) {
    it.t.push(t);
    it.r.push(r);
    it.x.push(r * Math.cos(start - phi));
    it.y.push(r * Math.sin(start - phi));
    if (r > far && p > 0) break;
    if (m > 0 && r < 2.01 * m) {
      it.caught = true;
      break;
    }
    if (m === 0 && r < 1e-3) { // straight through the middle
      phi += Math.PI;
      p = 1;
    }
    let h = Math.max(r, 0.02) / 24;
    if (m > 0 && p < 0) h = Math.min(h, (r - 2 * m) / 3); // never a step across the horizon, where t has no end
    const [r1, p1] = [r, p];
    const a1 = pull(r1);
    const [r2, p2] = [r + (h / 2) * p1, p + (h / 2) * a1];
    const a2 = pull(r2);
    const [r3, p3] = [r + (h / 2) * p2, p + (h / 2) * a2];
    const a3 = pull(r3);
    const [r4, p4] = [r + h * p3, p + h * a3];
    r += (h / 6) * (p1 + 2 * p2 + 2 * p3 + p4);
    p += (h / 6) * (a1 + 2 * a2 + 2 * a3 + pull(r4));
    phi += (h / 6) * (spin(r1) + 2 * spin(r2) + 2 * spin(r3) + spin(r4));
    t += (h / 6) * (slow(r1) + 2 * slow(r2) + 2 * slow(r3) + slow(r4));
  }
  return it;
}
