// Rocks on the map of the lab "hail", and the way of a beam among them. A round rock is dark and stops light. One with `sides` is cut and its faces are mirrors. They are flat, so a beam is as narrow after one as before it, and
// light from a mirror goes on as if it had come from the player's image behind the face. So a ship on such a stretch is met where its worldline leaves the future cone of that image, and SRKit settles it as it does any other.

const O = [0, 0, 0];
const BOUNCES = 3; // mirrors that a beam is followed through

const ways = new WeakMap();
/** The corners of a cut rock, anticlockwise, or null for a round one. */
export function corners(rock) {
  if (!rock.sides) return null;
  if (!ways.has(rock)) ways.set(rock, Array.from({ length: rock.sides }, (_, i) => {
    const a = (rock.turn ?? 0) + (2 * Math.PI * i) / rock.sides;
    return [rock.X[0] + rock.r * Math.cos(a), rock.X[1] + rock.r * Math.sin(a), 0];
  }));
  return ways.get(rock);
}
/** The faces of a cut rock, each as its two ends and the normal that points out of it. */
export const faces = (rock) => (corners(rock) ?? []).map((a, i, all) => {
  const b = all[(i + 1) % all.length];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { a, b, n: [(b[1] - a[1]) / long, (a[0] - b[0]) / long, 0] };
});
/** What light from `from` along `way` strikes first: how far off, and the normal of the face if that is a mirror. */
export function strike(rocks, from, way) {
  let it = { far: Infinity, n: null };
  for (const rock of rocks) {
    if (!rock.sides) {
      const [x, y] = [rock.X[0] - from[0], rock.X[1] - from[1]];
      const [s, off] = [x * way[0] + y * way[1], x * way[1] - y * way[0]];
      if (s > 0 && Math.abs(off) < rock.r) {
        const far = s - Math.sqrt(rock.r ** 2 - off ** 2);
        if (far < it.far) it = { far, n: null };
      }
      continue;
    }
    for (const { a, b, n } of faces(rock)) {
      const into = way[0] * n[0] + way[1] * n[1];
      if (into > -1e-9) continue; // along the face, or out of the rock
      const far = ((a[0] - from[0]) * n[0] + (a[1] - from[1]) * n[1]) / into;
      if (far < 1e-9 || far >= it.far) continue;
      const P = [from[0] + far * way[0], from[1] + far * way[1]];
      if ((P[0] - a[0]) * (P[0] - b[0]) + (P[1] - a[1]) * (P[1] - b[1]) <= 0) it = { far, n };
    }
  }
  return it;
}
/** How far along `way` light from the player gets before a rock, or Infinity. `way` has the length 1. */
export const stopped = (rocks, way, from = O) => strike(rocks, from, way).far;
/** Whether a rock stands between `from`, which is the player if it is not given, and `X`. */
export function behind(rocks, X, from = O) {
  if (!rocks.length) return false;
  const d = [X[0] - from[0], X[1] - from[1], 0];
  const far = Math.hypot(...d);
  return far > 0 && stopped(rocks, d.map((v) => v / far), from) < far;
}
/** `X` on the other side of the mirror through `B` with the normal `n`. */
export const mirrored = (X, B, n) => {
  const d = 2 * ((X[0] - B[0]) * n[0] + (X[1] - B[1]) * n[1]);
  return [X[0] - d * n[0], X[1] - d * n[1], 0];
};
/**
 * The stretches of a beam from the player along `way`, out to `reach` from the player: where each begins, its direction, the image that its light seems to come from, and the lengths of the whole way at which it begins and ends.
 */
export function path(rocks, way, reach) {
  const legs = [];
  let [from, u, image, s] = [O, way, O, 0];
  for (let i = 0; ; i++) {
    const { far, n } = strike(rocks, from, u);
    const b = from[0] * u[0] + from[1] * u[1];
    const edge = -b + Math.sqrt(Math.max(b * b + reach ** 2 - from[0] ** 2 - from[1] ** 2, 0));
    const long = Math.min(far, edge);
    legs.push({ from, way: u, image, s0: s, s1: s + long });
    if (far >= edge || !n || i === BOUNCES) return legs;
    const B = [from[0] + far * u[0], from[1] + far * u[1], 0];
    image = mirrored(image, B, n);
    const d = 2 * (u[0] * n[0] + u[1] * n[1]);
    [from, u, s] = [B, [u[0] - d * n[0], u[1] - d * n[1], 0], s + long];
  }
}
/** The point at the length `s` of such a way. */
export function spot(legs, s) {
  const leg = legs.find((it) => s <= it.s1) ?? legs.at(-1);
  const d = Math.min(s, leg.s1) - leg.s0;
  return [leg.from[0] + d * leg.way[0], leg.from[1] + d * leg.way[1], 0];
}
/** How long after it was sent the light at the length `s` of its way is seen, by what the dust there sends straight back. */
export const shownAt = (legs, s) => s + Math.hypot(...spot(legs, s));
/** How far along its way a beam is seen to have got, `age` after it was sent. */
export function shown(legs, age) {
  const end = legs.at(-1).s1;
  if (age / 2 <= legs[0].s1) return Math.max(age / 2, 0);
  if (age >= shownAt(legs, end)) return end;
  let [a, b] = [legs[0].s1, end]; // what is further along is never seen sooner, as the way is not shorter than the straight line
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (shownAt(legs, m) < age) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
