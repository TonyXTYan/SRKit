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
/** A key to them with its left end at `x` and the line of its words at `y`: what is counted, the bar between the numbers of `scale`, and `also`, a colour of its own with its name. Either can be null. */
export function heatKey(c, theme, x, y, { says, scale, also, size = 12, colour = theme.soft, long = 72 }) {
  c.font = `${size}px ${SANS}`;
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  const word = (text) => { c.fillStyle = colour; c.fillText(text, x, y); x += c.measureText(text).width + 6; };
  const box = (style, wide) => { c.fillStyle = style; c.fillRect(x, y - size + 3, wide + 0.5, size - 3); x += wide; };
  word(says);
  if (scale) {
    word(scale[0]);
    const N = 24;
    for (let i = 0; i < N; i++) box(heat(theme, (i + 0.5) / N), long / N);
    x += 6;
    word(`${scale[1]}${also ? "," : ""}`);
  }
  if (also) {
    box(also[0], size - 2);
    x += 5;
    word(also[1]);
  }
}
