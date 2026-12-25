// What general relativity says of the same rays and orbits outside a round star that does not spin: Schwarzschild's metric, by quadrature. The labs
// on gravity show it beside SRKit's correction and never in place of it. SRKit has none of this, so it is worked out here, and
// labs/tests/gravity.test.mjs holds it to GRKit's numbers.
//
// Lengths are in GM/c². The radius r here is Schwarzschild's, for which a sphere has the area 4πr². The correction's is the harmonic one, which is
// smaller by 1: `areal(r)` goes from there to here, so that both speak of the same star.

export const areal = (r) => r + 1;

/** Places and weights for a smooth integral over [0, 1]: Gauss and Legendre's, with `N` of them. */
const N = 40;
const [PLACES, WEIGHTS] = (() => {
  const [x, w] = [[], []];
  for (let i = 0; i < N; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (N + 0.5));
    let slope;
    for (let k = 0; k < 8; k++) {
      let [p, was] = [1, 0];
      for (let j = 1; j <= N; j++) [p, was] = [((2 * j - 1) * z * p - (j - 1) * was) / j, p];
      slope = (N * (z * p - was)) / (z * z - 1);
      z -= p / slope;
    }
    x.push((1 - z) / 2);
    w.push(1 / ((1 - z * z) * slope * slope));
  }
  return [x, w];
})();
const integral = (f, to) => PLACES.reduce((s, x, i) => s + WEIGHTS[i] * f(x * to), 0) * to;

/** The least `b` with which light gets away again: 3√3. */
export const CAUGHT = 3 * Math.sqrt(3);
/** 1/r where a ray turns, the middle root of 2u³ − u² + 1/b² = 0. */
function turning(b) {
  if (b > 1e3) { // the root by its own fixed point, where the cosine would lose digits
    let u = 1 / b;
    for (let i = 0; i < 12; i++) u = 1 / (b * Math.sqrt(1 - 2 * u));
    return u;
  }
  return 1 / (((2 * b) / Math.sqrt(3)) * Math.cos(Math.acos(-CAUGHT / b) / 3));
}
export const closest = (b) => 1 / turning(b);
/** The `b` of the ray that just touches a sphere of radius `r`, for one larger than 3. */
export const graze = (r) => r / Math.sqrt(1 - 2 / r);
/** The angle at which someone at rest at `r` sees the ray of `b`, from the way to the star: between 0 and 90°. */
export const angle = (b, r) => Math.asin(Math.min((b * Math.sqrt(1 - 2 / r)) / r, 1));
/** The `b` of the ray that comes in at that angle. */
export const aim = (at, r) => (r * Math.sin(at)) / Math.sqrt(1 - 2 / r);

/** With u = u₀ − w² the root at the turn is gone: dφ = 2 dw/√g. */
const smooth = (u0, u) => u0 + u - 2 * (u0 * u0 + u0 * u + u * u);
/** The angle round the star between the turn of a ray and the radius `r`. */
export function sweep(b, r = Infinity) {
  const u0 = turning(b);
  return integral((w) => 2 / Math.sqrt(smooth(u0, u0 - w * w)), Math.sqrt(Math.max(u0 - 1 / r, 0)));
}
/** By how much a ray is turned on its whole way past, with the half turn of a straight line taken out before adding up. */
export function bend(b) {
  const u0 = turning(b);
  return 2 * integral((w) => {
    const u = u0 - w * w;
    const less = 2 * (u0 * u0 + u0 * u + u * u);
    const [g, flat] = [u0 + u - less, u0 + u];
    return (2 * less) / (Math.sqrt(g * flat) * (Math.sqrt(g) + Math.sqrt(flat)));
  }, Math.sqrt(u0));
}
/** As `sight` in parts/gravity.js: light that comes in at `at` from the way to the star came from this angle on the sky, for someone at rest at `r`. */
export function from(at, r) {
  const beyond = at > Math.PI / 2;
  const b = aim(at, r);
  if (b < 1e-9) return at;
  if (!beyond) return Math.PI - sweep(b) - sweep(b, r);
  // On its way in, with no turn yet, straight down for the last few of them.
  if (b > CAUGHT * 1.02) return Math.PI - (sweep(b) - sweep(b, r));
  return Math.PI - integral((u) => 1 / Math.sqrt(1 / (b * b) - u * u + 2 * u ** 3), 1 / r);
}
/** How much later than over the distance √(r² − r₀²) light is that goes between its turn at r₀ and `r`, by clocks far away. */
function late(b, r) {
  const r0 = closest(b);
  const far = Math.asinh(Math.sqrt((r - r0) * (r + r0)) / r0);
  return integral((a) => {
    const s = r0 * Math.sinh(a);
    const q = Math.hypot(r0, s);
    const over = (2 * r0 * r0) / (q * r0 * (q + r0) - 2 * (q * q + q * r0 + r0 * r0)); // √ of 1 + this is what the bend adds
    return ((((over / (Math.sqrt(1 + over) + 1)) * q + 2) / (q - 2)) * r0) * Math.cosh(a);
  }, far);
}
/**
 * How much later light is than over the straight line, by clocks far away, from one place to another that is `round` further round the star, at the
 * harmonic distances `r1` and `r2` on either side of its turn. Two places say more than one b: it is the one whose ray joins them.
 */
export function delay(r1, r2, round) {
  const straight = Math.hypot(r1 - r2 * Math.cos(round), r2 * Math.sin(round));
  const height = (r1 * r2 * Math.sin(round)) / straight;
  const [a1, a2] = [areal(r1), areal(r2)];
  const miss = (b) => sweep(b, a1) + sweep(b, a2) - round;
  let [b0, b1] = [height + 2, height + 3];
  let f0 = miss(b0);
  for (let i = 0; i < 30; i++) {
    const f1 = miss(b1);
    if (Math.abs(f1) < 1e-15 || f1 === f0) break;
    [b0, b1, f0] = [b1, Math.max(b1 - (f1 * (b1 - b0)) / (f1 - f0), CAUGHT * 1.001), f1];
  }
  const r0 = closest(b1);
  return Math.sqrt((a1 - r0) * (a1 + r0)) + Math.sqrt((a2 - r0) * (a2 + r0)) - straight + late(b1, a1) + late(b1, a2);
}
/** An orbit of a small body between the radii `near` and `far`: the angle it goes on past a whole turn from one closest place to the next, or null if there is none. */
export function advance(near, far) {
  const [u1, u2] = [1 / far, 1 / near];
  const u3 = 0.5 - u1 - u2;
  if (u3 <= u2) return null;
  // u = u₁ + (u₂ − u₁) sin²a, and the whole turn of a closed orbit taken out before adding up.
  return integral((a) => {
    const q = 2 * (u3 - (u1 + (u2 - u1) * Math.sin(a) ** 2));
    return (4 * (1 - q)) / (Math.sqrt(q) * (1 + Math.sqrt(q)));
  }, Math.PI / 2);
}
/** How far round such an orbit goes between its closest place and the distance `r`. */
export function swing(near, far, r) {
  const [u1, u2] = [1 / far, 1 / near];
  const u3 = 0.5 - u1 - u2;
  const from = Math.asin(Math.sqrt(Math.min(Math.max((1 / r - u1) / (u2 - u1), 0), 1)));
  return integral((a) => 2 / Math.sqrt(2 * (u3 - (u1 + (u2 - u1) * Math.sin(from + a) ** 2))), Math.PI / 2 - from);
}
/** How fast such a body goes where it is closest, as harmonic distance over the time of clocks far away: where a search for the correction's own speed sets out. */
export function fastest(near, far) {
  const [u1, u2] = [1 / far, 1 / near];
  const [f1, f2] = [1 - 2 * u1, 1 - 2 * u2];
  const L2 = (f1 - f2) / (f2 * u2 * u2 - f1 * u1 * u1); // of E² = f(1 + L²u²) at both ends
  return ((near - 1) * Math.sqrt(L2) * u2 * u2 * f2) / Math.sqrt(f1 * (1 + L2 * u1 * u1));
}
