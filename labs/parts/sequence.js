// A rail for the time of something that is over in a moment, with room made for the moment: a handle goes along it, and the stretch round what matters gets half of its length.

import { SANS, disc, polyline } from "../kit/draw.js";

const WIDE = 0.5; // of the rail for that stretch
/** A step of 1, 2 or 5 times a power of ten that goes into `long` about `n` times. */
export function stepFor(long, n) {
  const raw = long / n;
  const ten = 10 ** Math.floor(Math.log10(raw));
  return ten * [1, 2, 5, 10].find((k) => k * ten >= raw * 0.999);
}
/**
 * The times from 0 to `end`, with a closer look from `first` to `last` and half as long again before and after. `share(t)` is where a time is on the rail, `time(share)` the way back, and `marks` are the times to mark: every `coarse`
 * outside that stretch and every `fine` in it.
 */
export function sequence(first, last, end) {
  const more = (last - first) / 2;
  const [from, to] = [Math.max(first - more, 0), Math.min(last + more, end)];
  const side = (1 - WIDE) / 2;
  const knots = [[0, 0], [from, from > 0 ? side : 0], [to, to < end ? 1 - side : 1], [end, 1]];
  const along = (v, a, b) => {
    const i = Math.max(1, knots.findIndex((k) => v <= k[a]));
    const [p, q] = [knots[i - 1], knots[i]];
    return q[a] === p[a] ? q[b] : p[b] + ((v - p[a]) / (q[a] - p[a])) * (q[b] - p[b]);
  };
  const clamp = (v, most) => Math.min(Math.max(v, 0), most);
  const coarse = stepFor(Math.max(from, end - to), 5);
  const fine = Math.min(stepFor(to - from, 30), coarse);
  const marks = [];
  for (const [step, a, b] of [[coarse, 0, from], [fine, from, to], [coarse, to, end]]) for (let k = Math.ceil(a / step - 1e-9); k * step <= b + 1e-9; k++) if (!marks.length || k * step > marks.at(-1) + 1e-9) marks.push(k * step);
  return { first, last, end, from, to, coarse, fine, marks, share: (t) => along(clamp(t, end), 0, 1), time: (share) => along(clamp(share, 1), 1, 0) };
}
/** Draws it on the line `{ x0, x1, y }`, with names for `first` and `last`. `on` is for a hand that is there, and `hot` the colour between the two. */
export function timeline(c, { theme, hands, w }, { x0, x1, y }, it, t, { on = false, hot, names: [one, other] }) {
  const x = (v) => x0 + it.share(v) * (x1 - x0);
  const size = w < 560 ? 11 : 12;
  polyline(c, [[x0, y], [x1, y]], theme.rule, 2);
  polyline(c, [[x(it.first), y], [x(it.last), y]], hot, 3);
  for (const v of it.marks) polyline(c, [[x(v), y - 3], [x(v), y + 3]], theme.rule, 1);
  for (const v of [0, it.first, it.last, it.end]) polyline(c, [[x(v), y - 6], [x(v), y + 6]], theme.soft, 1.5);
  c.font = `${size}px ${SANS}`;
  c.textBaseline = "alphabetic";
  c.fillStyle = theme.soft;
  for (const [v, text, side] of [[0, "0 s", "left"], [it.first, one, "center"], [it.last, other, "center"], [it.end, `${it.end.toFixed(1)} s`, "right"]]) {
    c.textAlign = side;
    c.fillText(text, x(v), y + 20);
  }
  if (hands) disc(c, x(t), y, on ? 13 : 10, theme.sheer(0.6), on ? theme.strong : theme.soft, 1.5);
  disc(c, x(t), y, 5, theme.strong);
  c.textAlign = "center";
  c.fillStyle = theme.ink;
  c.fillText(`${t.toFixed(2)} s`, Math.min(Math.max(x(t), x0 + 14), x1 - 14), y - 16);
}
