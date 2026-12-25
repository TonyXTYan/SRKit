// The frame of a chart: axes with ticks, numbers and names, and a legend. The curves are the caller's.

import { polyline } from "./draw.js";

/** The next of 1, 2, 5, 10, 20 … that is not below `v`, for the end of an axis that is not to change with every value. */
export function round(v) {
  const p = 10 ** Math.floor(Math.log10(Math.max(v, 1e-12)));
  return [1, 2, 5, 10].map((m) => m * p).find((x) => x >= v * (1 - 1e-9));
}
const plain = (v) => String(+v.toPrecision(6)).replace("-", "−");
/** Even ticks from `a` to `b`, some four or five of them. */
export function even(a, b, most = 5) {
  const step = round((b - a) / most);
  const out = [];
  for (let i = Math.ceil(a / step - 1e-9); i * step <= b + 1e-9 * step; i++) out.push([i * step, plain(i * step)]);
  return out;
}
/** Even ticks from 0 to an end that `round` gave, with one at the end. */
export const upTo = (end) => {
  const parts = Number(end.toExponential(0)[0]) === 2 ? 4 : 5;
  return Array.from({ length: parts + 1 }, (_, i) => [(i * end) / parts, plain((i * end) / parts)]);
};
const UP = ["⁰", "¹", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸", "⁹"];
export const power = (n) => (n === 0 ? "1" : n === 1 ? "10" : `10${n < 0 ? "⁻" : ""}${[...String(Math.abs(n))].map((d) => UP[d]).join("")}`);
/** Powers of ten from 10^a to 10^b. */
export const decades = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => [10 ** (a + i), power(a + i)]);
/** 1, 2 and 5 times powers of ten that lie between `a` and `b`. */
export function ratios(a, b) {
  const out = [];
  for (let e = Math.floor(Math.log10(a)); e <= Math.log10(b); e++) for (const m of [1, 2, 5]) if (m * 10 ** e >= a * 0.999 && m * 10 ** e <= b * 1.001) out.push([m * 10 ** e, plain(m * 10 ** e)]);
  return out;
}

/**
 * Draws a frame at [x, y, w, h] and the axes around it: `{ bottom, top, left, right }`, each `{ at, ticks, name, colour }`, where `at(v)` is where a value stands and
 * `ticks` are `[value, words]`. Numbers that would run into each other are left out.
 */
export function axes(c, theme, [x, y, w, h], { bottom, top, left, right }) {
  c.strokeStyle = theme.rule;
  c.lineWidth = 1;
  c.strokeRect(x, y, w, h);
  for (const [it, base, way] of [[bottom, y + h, 1], [top, y, -1]]) {
    if (!it) continue;
    c.fillStyle = it.colour ?? theme.soft;
    let last = -Infinity;
    for (const [v, words] of it.ticks) {
      const at = it.at(v);
      if (at < x - 0.5 || at > x + w + 0.5) continue;
      polyline(c, [[at, base], [at, base - way * 4]], theme.rule, 1);
      const wide = c.measureText(words).width;
      const from = Math.min(Math.max(at - wide / 2, x - 6), x + w + 6 - wide);
      if (from < last + 7) continue;
      c.textAlign = "left";
      c.fillText(words, from, way > 0 ? base + 13 : base - 5);
      last = from + wide;
    }
    if (it.name) {
      c.textAlign = "center";
      c.fillText(it.name, x + w / 2, way > 0 ? base + 28 : base - 19);
    }
  }
  for (const [it, base, way] of [[left, x, -1], [right, x + w, 1]]) {
    if (!it) continue;
    c.fillStyle = it.colour ?? theme.soft;
    let last = Infinity;
    let wide = 0;
    for (const [v, words] of [...it.ticks].sort((a, b) => a[0] - b[0])) {
      const at = it.at(v);
      if (at < y - 0.5 || at > y + h + 0.5) continue;
      polyline(c, [[base, at], [base - way * 4, at]], theme.rule, 1);
      if (last - at < 13) continue;
      c.textAlign = way < 0 ? "right" : "left";
      c.fillText(words, base + way * 5, Math.max(at + 4, y + 8));
      wide = Math.max(wide, c.measureText(words).width);
      last = at;
    }
    if (it.name) {
      c.save();
      c.translate(base + way * (wide + 10) + (way > 0 ? 9 : 0), y + h / 2);
      c.rotate(-Math.PI / 2);
      c.textAlign = "center";
      c.fillText(it.name, 0, 0);
      c.restore();
    }
  }
}

/**
 * A row of names along `y`, each with a piece of its line before it: `[words, colour, width, dash, off]`. Says where each stands, as `[x0, x1]`, so that a press can find
 * it, and `null` for one that has no room.
 */
export function legend(c, theme, list, [x, y, w]) {
  c.textAlign = "left";
  let at = x;
  return list.map(([words, colour, wide = 2, dash = [], off = false]) => {
    const long = 18 + c.measureText(words).width;
    if (at + long > x + w) return null;
    const from = at;
    polyline(c, [[at, y - 4], [at + 14, y - 4]], off ? theme.line : colour, wide, dash);
    c.fillStyle = off ? theme.rule : theme.ink;
    c.fillText(words, at + 18, y);
    at += long + 12;
    return [from, from + long];
  });
}
