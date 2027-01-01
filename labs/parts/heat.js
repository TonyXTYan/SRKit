// Colours for how much there is of something, from a little to the most, that stand out from the paper and from what is drawn in the theme's own greys. They get steadily lighter on dark paper and darker on light,
// so that they can be told apart without their hues.

import { SANS } from "../kit/draw.js";

const DARK = ["#5a2a8c", "#b5367a", "#f0703f", "#ffd56b"];
const LIGHT = ["#f7c265", "#ee7f3c", "#cf3354", "#8a1f6e"];
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The colour at `s`, from 0 to 1. */
export function heat(theme, s) {
  const stops = theme.light ? LIGHT : DARK;
  const x = Math.min(Math.max(s, 0), 1) * (stops.length - 1);
  const i = Math.min(Math.floor(x), stops.length - 2);
  const [p, q] = [parts(stops[i]), parts(stops[i + 1])];
  return `rgb(${p.map((v, k) => Math.round(v + (x - i) * (q[k] - v))).join(" ")})`;
}
/** A key to them with its left end at `x` and the line of its words at `y`: what is counted, then the bar with the numbers at its ends. */
export function heatKey(c, theme, x, y, { says, from, to, size = 12, colour = theme.soft, long = 72 }) {
  c.font = `${size}px ${SANS}`;
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  c.fillStyle = colour;
  const words = `${says} ${from}`;
  c.fillText(words, x, y);
  const left = x + c.measureText(words).width + 6;
  const N = 24;
  for (let i = 0; i < N; i++) {
    c.fillStyle = heat(theme, (i + 0.5) / N);
    c.fillRect(left + (long * i) / N, y - size + 3, long / N + 0.5, size - 3);
  }
  c.fillStyle = colour;
  c.fillText(to, left + long + 6, y);
}
