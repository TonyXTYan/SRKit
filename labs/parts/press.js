// A ball that is hit, when the push goes through it at a speed of sound and not at once. What the push hasn't reached goes on as if nothing had happened.
//
// The ball runs into a flat wall, which is what two alike balls are for each other. For the ball at rest the wall comes at β and hits point after point of its face. Each of them sends the news on at the speed of sound s, and a part
// of the ball is stopped against the wall by the first news that gets there. The far side is reached last. From then on all of it runs backwards, as it has to for a bounce in which nothing is lost: each part leaves the wall as long
// after that moment as it was stopped before it. So the ball ends as the one that it was, and goes off as fast as it came. With s below β no news outruns the wall. Then the wall gets everywhere first, and the ball is pressed flat.

const memo = new Map();
/**
 * How dense a part is while it is held, against the ball before the hit, for who goes with it each time. The news gets to it along a straight way from a point of the face, at the angle θ from the wall's own way, so τ falls towards the
 * wall by cos θ / s. Parts that are dn apart and stop dτ apart end g⁻¹(1 + β dτ/dn) dn apart.
 */
export function density(beta, sound, n, l) {
  if (sound <= beta) return Infinity;
  const [p, q] = [n * 0.999, l * 0.999]; // on the face itself it has no way to go
  const a = source(beta, sound, p, q);
  const cos = (Math.cos(a) - p) / Math.hypot(p - Math.cos(a), q - Math.sin(a));
  return Math.sqrt(1 - beta * beta) / (1 - (beta / sound) * cos);
}
/** When a part at `[n, l]` of a ball of radius 1 is stopped, by the ball's own clock from when the wall is at its face: `n` is towards the wall and `l` along it. */
export function news(beta, sound, n, l) {
  const wall = (1 - n) / beta;
  if (sound <= beta) return wall;
  return Math.min(wall, by(beta, sound, n, l)(source(beta, sound, n, l)));
}
const by = (beta, sound, n, l) => (a) => (1 - Math.cos(a)) / beta + Math.hypot(n - Math.cos(a), l - Math.sin(a)) / sound;
/** From which point of the face the first news comes, as its angle. */
function source(beta, sound, n, l) {
  const when = by(beta, sound, n, l);
  const N = 40;
  let best = 0;
  for (let i = -N; i <= N; i++) if (when((i * Math.PI) / (2 * N)) < when(best)) best = (i * Math.PI) / (2 * N);
  let [lo, hi] = [best - Math.PI / (2 * N), best + Math.PI / (2 * N)];
  for (let i = 0; i < 30; i++) { const [p, q] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3]; when(p) < when(q) ? (hi = q) : (lo = p); }
  return (lo + hi) / 2;
}
const ROUND = 96, ACROSS = 30, DEEP = 24;
/** The parts that a picture goes by, each as `[n, l, when it is stopped, how dense it is then]`, for a ball of radius 1: those of its rim, and rows of them through it, from the face to the far side. */
function grid(beta, sound) {
  const key = `${beta} ${sound}`;
  if (!memo.has(key)) {
    const part = (n, l) => [n, l, news(beta, sound, n, l), density(beta, sound, n, l)];
    const rim = Array.from({ length: ROUND }, (_, i) => part(Math.cos((2 * Math.PI * i) / ROUND), Math.sin((2 * Math.PI * i) / ROUND)));
    const rows = Array.from({ length: ACROSS + 1 }, (_, j) => {
      const a = (Math.PI * (j / ACROSS - 0.5)) * 0.98;
      return Array.from({ length: DEEP + 1 }, (_, k) => part(Math.cos(a) * (1 - (2 * k) / DEEP), Math.sin(a)));
    });
    if (memo.size > 7) memo.delete(memo.keys().next().value);
    memo.set(key, { rim, rows, middle: part(0, 0), last: news(beta, sound, -1, 0) });
  }
  return memo.get(key);
}

/**
 * A ball of radius `r` that comes at `way`, a velocity in the plane, to a wall at rest whose direction from the ball is the unit vector `to`. `sound` is the speed of sound in it, for the ball itself. Events are `{ T, X }`, counted from
 * the one in which it first touches the wall in the frame of `way`.
 */
export function press(way, to, r, sound) {
  const along = [-to[1], to[0]];
  const [wn, wl] = [to, along].map((d) => d[0] * way[0] + d[1] * way[1]);
  // For who goes along the wall with the ball it comes straight on.
  const k = 1 / Math.sqrt(1 - wl * wl);
  const beta = wn * k;
  const g = Math.sqrt(1 - beta * beta);
  const turn = Math.atan2(-wl * beta, g); // the point of its face that is first at the wall in the frame of `way`
  const [t0, l0] = [(g * r * (1 - Math.cos(turn))) / beta, r * Math.sin(turn)];
  const { rim, rows, middle, last } = grid(beta, sound);
  const crushed = sound <= beta;
  const there = ([n, l, when]) => ({ T: (r * (when + beta * (n - 1))) / g - t0, n: (r * (n - 1 + beta * when)) / g, l: r * l - l0 }); // by who goes along with it
  const back = ({ T, n, l }) => ({ T: k * (T + wl * l), X: to.map((d, i) => d * n + along[i] * k * (l + wl * T)) });
  const end = there([-1, 0, last]).T;
  return {
    beta, crushed, end, rim, rows, middle,
    ways: [way, along.map((d) => d * wl), along.map((d, i) => d * wl - to[i] * wn)], // as it comes, held, and as it goes
    /** Where and when a part is stopped and where and when it leaves, if the far side is reached at `until`. */
    events(part, until = end) {
      const at = there(part);
      return [back(at), crushed ? { T: Infinity, X: [0, 0] } : back({ ...at, T: 2 * until - at.T })];
    },
  };
}
