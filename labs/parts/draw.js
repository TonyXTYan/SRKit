// What several labs draw: a clock, an arrow, and a place for a picture that has to keep its shape.

import { SANS, disc, polyline } from "../kit/draw.js";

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
/** Words with a little of the paper behind them, so that they can be read over lines. */
export function label(c, theme, text, x, y, { align = "left", colour = theme.ink, size = 13, weight = "" } = {}) {
  c.font = `${weight ? `${weight} ` : ""}${size}px ${SANS}`;
  c.textBaseline = "alphabetic";
  const w = c.measureText(text).width;
  const from = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  c.fillStyle = theme.sheer(0.72);
  c.fillRect(from - 3, y - size, w + 6, size + 5);
  c.textAlign = "left";
  c.fillStyle = colour;
  c.fillText(text, from, y);
}
/** The same words kept inside the picture, whose width is `w`. */
export function inside(c, theme, text, x, y, w, more = {}) {
  c.font = `${more.weight ? `${more.weight} ` : ""}${more.size ?? 13}px ${SANS}`;
  const long = c.measureText(text).width;
  const from = more.align === "center" ? x - long / 2 : more.align === "right" ? x - long : x;
  label(c, theme, text, Math.min(Math.max(from, 8), w - 8 - long), y, { ...more, align: "left" });
}
export const years = (v, digits = 2) => `${v.toFixed(digits)} ${Math.abs(v - 1) < 10 ** -digits / 2 ? "year" : "years"}`;
