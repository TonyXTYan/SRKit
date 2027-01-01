// The time of a picture as a line with a handle, ticks at equal steps, and the stretch in which something happens marked on it.

import { SANS, disc, polyline } from "../kit/draw.js";

/** A step of 1, 2 or 5 times a power of ten that goes into `long` about `n` times. */
export function stepFor(long, n) {
  const raw = long / n;
  const ten = 10 ** Math.floor(Math.log10(raw));
  return ten * [1, 2, 5, 10].find((k) => k * ten >= raw * 0.999);
}
/** The times from 0 to `end` with a mark at about `n` of them, as `{ t, main }`: `step` apart, and `main` on each that is a whole number of a round larger step, or on all where there are only a few. Something goes on from `first` to `last`. */
export function sequence(first, last, end, n) {
  const step = stepFor(end, n);
  const lead = end / step < 12 ? 1 : Math.round(step / 10 ** Math.floor(Math.log10(step * 1.001))) === 5 ? 2 : 5; // 0.1 to 0.5, 0.2 to 1, 0.5 to 1
  return { first, last, end, step, marks: Array.from({ length: Math.floor(end / step + 1e-9) + 1 }, (_, k) => ({ t: k * step, main: k % lead === 0 })) };
}
/** Draws it on the line `{ x0, x1, y }`, with names for `first` and `last`. `on` is for a hand that is there, and `hot` the colour between the two. */
export function timeline(c, { theme, hands, w }, { x0, x1, y }, it, t, { on = false, hot, names: [one, other] }) {
  const x = (v) => x0 + (v / it.end) * (x1 - x0);
  const size = w < 560 ? 11 : 12;
  polyline(c, [[x0, y], [x1, y]], theme.rule, 2);
  polyline(c, [[x(it.first), y], [x(it.last), y]], hot, 3);
  for (const { t: v, main } of it.marks) polyline(c, [[x(v), y - (main ? 5 : 3)], [x(v), y + (main ? 5 : 3)]], main ? theme.soft : theme.rule, 1);
  for (const v of [it.first, it.last]) polyline(c, [[x(v), y - 7], [x(v), y + 7]], hot, 2);
  c.font = `${size}px ${SANS}`;
  c.textBaseline = "alphabetic";
  c.fillStyle = theme.soft;
  // The names of the two stand away from each other, however near they are.
  for (const [v, text, side] of [[0, "0 s", "left"], [it.first, one, "right"], [it.last, other, "left"], [it.end, `${it.end.toFixed(1)} s`, "right"]]) {
    c.textAlign = side;
    c.fillText(text, x(v) + (v === it.first ? 2 : v === it.last ? -2 : 0), y + 20);
  }
  if (hands) disc(c, x(t), y, on ? 13 : 10, theme.sheer(0.6), on ? theme.strong : theme.soft, 1.5);
  disc(c, x(t), y, 5, theme.strong);
  c.textAlign = "center";
  c.fillStyle = theme.ink;
  c.fillText(`${t.toFixed(2)} s`, Math.min(Math.max(x(t), x0 + 14), x1 - 14), y - 16);
}
