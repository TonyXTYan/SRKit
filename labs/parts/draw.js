// What several labs draw: a clock, an arrow, and a place for a picture that has to keep its shape.

import { SANS, disc, polyline } from "../kit/draw.js";
import { sizeOf, word } from "../kit/words.js";

/** An arrow from one point to another. */
export function arrow(c, [x0, y0], [x1, y1], style, width = 2, head = 9) {
  const a = Math.atan2(y1 - y0, x1 - x0);
  const long = Math.hypot(x1 - x0, y1 - y0);
  if (long < 1) return;
  const size = Math.min(head, long * 0.7);
  polyline(c, [[x0, y0], [x1 - Math.cos(a) * size * 0.8, y1 - Math.sin(a) * size * 0.8]], style, width);
  c.beginPath();
  c.moveTo(x1, y1);
  for (const side of [-1, 1]) c.lineTo(x1 - size * Math.cos(a + side * 0.42), y1 - size * Math.sin(a + side * 0.42));
  c.closePath();
  c.fillStyle = style;
  c.fill();
}
/** A clock of radius `r` whose hand goes round once in `round`, with its reading and a name under it. */
export function dial(c, theme, [x, y, r], { value, round = 1, text, name, colour = theme.strong, notes = 12 }) {
  disc(c, x, y, r, theme.well, theme.rule, 1.2);
  for (let i = 0; i < notes; i++) {
    const a = (2 * Math.PI * i) / notes;
    polyline(c, [[x + Math.sin(a) * r * 0.84, y - Math.cos(a) * r * 0.84], [x + Math.sin(a) * r * 0.93, y - Math.cos(a) * r * 0.93]], theme.rule, 1);
  }
  const a = 2 * Math.PI * (value / round);
  polyline(c, [[x - Math.sin(a) * r * 0.14, y + Math.cos(a) * r * 0.14], [x + Math.sin(a) * r * 0.74, y - Math.cos(a) * r * 0.74]], colour, Math.max(2, r / 14));
  disc(c, x, y, Math.max(2, r / 14), colour);
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  if (text) {
    c.font = `600 ${r < 26 ? 13 : 15}px ${SANS}`;
    c.fillStyle = colour;
    c.fillText(text, x, y + r + 17);
  }
  c.font = `12px ${SANS}`;
  c.fillStyle = theme.soft;
  (Array.isArray(name) ? name : [name]).filter(Boolean).forEach((line, i) => c.fillText(line, x, y + r + 32 + 14 * i));
}
/** Words with a little of the paper behind them, so that they can be read over lines. `name` is for kit/words.js: a slide can have LaTeX write them. */
export function label(c, theme, text, x, y, { align = "left", colour = theme.ink, size = 13, weight = "", name = text } = {}) {
  size = sizeOf(name, size);
  c.font = `${weight ? `${weight} ` : ""}${size}px ${SANS}`;
  c.textBaseline = "alphabetic";
  const w = c.measureText(text).width;
  const from = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  c.fillStyle = theme.sheer(0.72);
  c.fillRect(from - 3, y - size, w + 6, size + 5);
  c.textAlign = "left";
  c.fillStyle = colour;
  word(c, name, text, from, y, { middle: from + w / 2 });
}
/** The same words kept inside the picture, whose width is `w`. */
export function inside(c, theme, text, x, y, w, more = {}) {
  c.font = `${more.weight ? `${more.weight} ` : ""}${sizeOf(more.name ?? text, more.size ?? 13)}px ${SANS}`;
  const long = c.measureText(text).width;
  const from = more.align === "center" ? x - long / 2 : more.align === "right" ? x - long : x;
  label(c, theme, text, Math.min(Math.max(from, 8), w - 8 - long), y, { ...more, align: "left" });
}
/**
 * Names beside things that move, each put where it covers no other: `put(text, [x, y])` tries the places round the point, `keep([x, y, r])` marks a
 * place to stay clear of. The names that matter most go first.
 */
export function names(c, theme, w, h) {
  const taken = [];
  const free = (b) => taken.every((a) => b[2] <= a[0] || b[0] >= a[2] || b[3] <= a[1] || b[1] >= a[3]);
  return {
    keep: ([x, y, r]) => taken.push([x - r, y - r, x + r, y + r]),
    put(text, [x, y], { size = 12, gap = 12, colour = theme.ink, name = text } = {}) {
      size = sizeOf(name, size);
      c.font = `${size}px ${SANS}`;
      const long = c.measureText(text).width;
      const places = [gap, gap * 2.2].flatMap((d) => [[x + d, y - d * 0.7], [x + d, y + d * 0.7 + size], [x - d - long, y - d * 0.7], [x - d - long, y + d * 0.7 + size]]);
      const boxes = places.map(([a, b]) => [a - 3, b - size, a + long + 3, b + 5]);
      const fits = ([a, b, e, f]) => a > 4 && b > 4 && e < w - 4 && f < h - 4;
      const i = Math.max(0, boxes.findIndex((b) => fits(b) && free(b)));
      taken.push(boxes[i]);
      inside(c, theme, text, ...places[i], w, { size, colour, name });
    },
  };
}
export const years = (v, digits = 2) => `${v.toFixed(digits)} ${Math.abs(v - 1) < 10 ** -digits / 2 ? "year" : "years"}`;
