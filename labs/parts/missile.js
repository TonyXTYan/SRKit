// A missile of the lab "hail": slower than light, and it finds its own way. It knows no more of its ship than anybody else: where that was when the light that gets to the missile now left it. It takes it that the ship goes straight
// on from there, and turns to where the two would meet, as fast as it can turn.

import { stopped } from "./mirrors.js";

export const SPEED = 0.8; // of light
const TURN = 0.8; // radians in a second that it can turn by
const FUEL = 8; // seconds of its own clock
export const STEP = 0.1; // seconds from one look at the ship to the next
const CATCH = 0.35; // light-seconds from a ship at which it has it
export const LASTS = FUEL / Math.sqrt(1 - SPEED ** 2); // the same by the clock of the map, which a moving clock runs behind

/** When something at `SPEED` from `P` can be where a ship is that is at `X` now and goes on at `V`, or null. */
function chase(P, X, V) {
  const d = [X[0] - P[0], X[1] - P[1]];
  const [a, b, c] = [V[0] ** 2 + V[1] ** 2 - SPEED ** 2, d[0] * V[0] + d[1] * V[1], d[0] ** 2 + d[1] ** 2];
  if (Math.abs(a) < 1e-9) return b < 0 ? -c / (2 * b) : null;
  const root = b * b - a * c;
  if (root < 0) return null;
  const all = [(-b - Math.sqrt(root)) / a, (-b + Math.sqrt(root)) / a].filter((t) => t > 0);
  return all.length ? Math.min(...all) : null;
}

export class Missile {
  constructor(t, way, ship) {
    Object.assign(this, { from: t, ship, a: Math.atan2(way[1], way[0]), track: [{ t, X: [0, 0, 0] }], end: null });
  }
  get last() { return this.track.at(-1); }
  get next() { return this.last.t + STEP; }
  /** One step on. Gives "caught", "rock" or "spent" once it is over. */
  step(rocks) {
    const { t, X } = this.last;
    const seen = this.ship.line.at(this.ship.line.send(t, X));
    const old = t - this.ship.line.send(t, X);
    const guess = seen.X.map((v, i) => v + seen.V[i] * old);
    const s = chase(X, guess, seen.V) ?? 0;
    const goal = [guess[0] + s * seen.V[0] - X[0], guess[1] + s * seen.V[1] - X[1]];
    const off = Math.atan2(goal[1], goal[0]) - this.a;
    this.a += Math.min(Math.max(Math.atan2(Math.sin(off), Math.cos(off)), -TURN * STEP), TURN * STEP);
    const u = [Math.cos(this.a), Math.sin(this.a), 0];
    const at = { t: t + STEP, X: X.map((v, i) => v + SPEED * STEP * u[i]) };
    this.track.push(at);
    const ship = this.ship.line.at(at.t).X;
    if (Math.hypot(ship[0] - at.X[0], ship[1] - at.X[1]) < CATCH) return this.#over("caught");
    if (stopped(rocks, u, X) <= SPEED * STEP) return this.#over("rock");
    return at.t - this.from >= LASTS ? this.#over("spent") : null;
  }
  #over(how) {
    this.end = { how, ...this.last };
    return how;
  }
  /** Where it is seen to be at the time `t` from `P`, or null before its light is there and after the last of it. */
  seen(t, P = [0, 0, 0]) {
    const late = (it) => it.t + Math.hypot(it.X[0] - P[0], it.X[1] - P[1]);
    const { track } = this;
    if (late(track[0]) > t || (this.end && late(track.at(-1)) < t)) return null;
    let [a, b] = [0, track.length - 1];
    if (late(track[b]) <= t) return track[b]; // its light from the last step is here, and the next step is still to come
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (late(track[m]) <= t) a = m;
      else b = m;
    }
    const s = (t - late(track[a])) / (late(track[b]) - late(track[a]));
    return { t: track[a].t + s * STEP, X: track[a].X.map((v, i) => v + s * (track[b].X[i] - v)), k: a };
  }
}
