// Which way an engine pulls, and how fast that makes the ship go, for any lab with somebody who travels along a line: on the line of the ship itself, and in two rows beside it. It takes the
// `pieces` of parts/frames.js. To the right is away from home, in home's frame and in the ship's own.

import { SANS, disc } from "../kit/draw.js";
import { arrow } from "./draw.js";
import { state } from "./frames.js";

const { abs, hypot, max, min, round } = Math;
const STEP = 26; // points of the picture from one thorn to the next, about

/** Green for the speed and orange for the engine, wherever either is drawn. Red and blue are kept for how light is shifted. */
export const colours = (theme) => ({ speed: theme.apart[2], engine: theme.apart[1] });

/** The stretches of the trip with one pull each, `{ from, to, g }` by the ship's clock: `g` is what is felt aboard, above 0 to the right and 0 while the ship coasts. Leaps of the velocity are in none. */
export function engine(list) {
  const out = [];
  for (const { tau, g, hi, to } of list.slice(1, -1)) {
    if (to !== undefined) continue;
    const last = out.at(-1);
    if (last && abs(last.g - g) < 1e-9) last.to = tau + hi;
    else out.push({ from: tau, to: tau + hi, g });
  }
  return out;
}
/** The pull at a time of the ship's own, and 0 before the trip and when it is over. Where the pull changes it is the one after. */
export const pulling = (stretches, tau) => stretches.find(({ from, to }) => tau >= from && tau < to)?.g ?? 0;
/** Where the engine changes what it does between the start and the end, `{ tau, does }`. */
export const changes = (stretches) => stretches.slice(1).map(({ from, g }, i) => ({ tau: from, does: !g ? "stops" : stretches[i].g ? "flips" : "starts" }));
/** "away from home", "towards home", or what there is for neither. */
export const direction = (along, none = "") => (abs(along) < 0.005 ? none : along > 0 ? "away from home" : "towards home");

/**
 * A thorn every so often along the ship's line for the way the engine pulls, unless `shown` is false, and a ring where it changes. No thorn is drawn close to the places in `clear`, each `[x, y, how close]`. Gives the
 * rings, `{ tau, does, at }`.
 */
export function thorns(c, theme, list, at, { clear = [], shown = true } = {}) {
  const stretches = engine(list);
  const colour = colours(theme).engine;
  const place = (tau) => { const { t, x } = state(list, tau); return at([t, x]); };
  for (const { from, to, g } of stretches) {
    if (!g || !shown) continue;
    const taus = Array.from({ length: 41 }, (_, i) => from + ((to - from) * i) / 40);
    const points = taus.map(place);
    const far = [0];
    for (let i = 1; i < points.length; i++) far.push(far[i - 1] + hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const n = max(1, round(far.at(-1) / STEP));
    for (let k = 0; k < n; k++) {
      const on = (far.at(-1) * (k + 0.5)) / n;
      const i = max(1, far.findIndex((d) => d >= on));
      const s = (on - far[i - 1]) / max(far[i] - far[i - 1], 1e-9);
      const [x, y] = place(taus[i - 1] + s * (taus[i] - taus[i - 1]));
      if (clear.some(([a, b, far = 13]) => hypot(a - x, b - y) < far)) continue;
      const way = g > 0 ? 1 : -1;
      c.beginPath();
      c.moveTo(x + way * 2, y - 4);
      c.lineTo(x + way * 10, y);
      c.lineTo(x + way * 2, y + 4);
      c.closePath();
      c.fillStyle = colour;
      c.fill();
    }
  }
  const rings = changes(stretches).map((it) => ({ ...it, at: place(it.tau) }));
  for (const { at: p } of rings) disc(c, ...p, 3.5, theme.paper, colour, 2);
  return rings;
}
/**
 * Rows beside the ship, each an arrow along the line with a value: `{ name, along, size, value, way, colour }`, where `along` has the sign of the direction and `size` is the share of the longest arrow.
 * They go to the right of `[x, y]` and below it or, with `up`, above it, between the heights `top` and `bottom`. Where there is no room up to `right` the words for the way are left out, and then
 * the names, and with no room even so they go to the left. Gives the box that they take.
 */
export function tag(c, theme, [x, y], rows, { right, top: highest = 0, bottom: lowest = Infinity, up = false }) {
  const [LONG, HIGH, PAD] = [30, 16, 5];
  c.font = `12px ${SANS}`;
  const wide = (text) => (text ? c.measureText(text).width : 0);
  const most = (f) => max(...rows.map((row) => wide(f(row))));
  const names = most((row) => row.name) + 6;
  const full = (row) => (row.way ? `${row.value} ${row.way}` : row.value);
  const fits = [[names, full], [names, (row) => row.value], [0, (row) => row.value]].map(([a, f]) => ({ a, f, all: a + LONG + 7 + most(f) }));
  const one = fits.find(({ all }) => x + 16 + all + PAD <= right) ?? fits.at(-1);
  const left = x + 16 + one.all + PAD <= right ? x + 16 : max(x - 16 - one.all, PAD);
  const top = max(min(up ? y - 12 - HIGH * rows.length : y + 12, lowest - HIGH * rows.length), highest);
  c.fillStyle = theme.sheer(0.86);
  c.fillRect(left - PAD, top - 1, one.all + 2 * PAD, HIGH * rows.length + 2);
  rows.forEach((row, i) => {
    const mid = top + HIGH * (i + 0.5);
    c.font = `12px ${SANS}`;
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillStyle = row.colour;
    if (one.a) c.fillText(row.name, left, mid);
    c.fillStyle = theme.strong;
    c.fillText(one.f(row), left + one.a + LONG + 7, mid);
    const from = left + one.a + LONG / 2;
    const half = (max(row.size * LONG, 9) / 2) * (row.along < 0 ? -1 : 1);
    if (abs(row.along) < 0.005) disc(c, from, mid, 2, row.colour);
    else arrow(c, [from - half, mid], [from + half, mid], row.colour, 2.4, 9);
  });
  c.textBaseline = "alphabetic";
  return { left: left - PAD, top, right: left + one.all + PAD, bottom: top + HIGH * rows.length };
}
