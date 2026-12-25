// How far SRKit's gravity can be trusted at the settings of a lab, said in the same words everywhere: `off` is its share of error against general
// relativity. Every lab on gravity says it in its panel, and on the picture too from one part in twenty on.

import { inside } from "./draw.js";

const GOOD = 0.01;
const BAD = 0.05;

/** A share as a percentage that is not all zeros, with its sign. */
export function percent(off) {
  const p = 100 * Math.abs(off);
  if (p < 1e-4) return "less than 0.0001%";
  return `${off < 0 ? "−" : "+"}${p >= 10 ? p.toFixed(0) : p >= 0.1 ? p.toFixed(1) : p.toPrecision(1)}%`;
}
export const verdict = (off) => (Math.abs(off) < GOOD ? "Yes, to better than 1%" : Math.abs(off) < BAD ? "Roughly, to a few per cent" : "No, gravity is too strong");
/** The word on the picture, in its upper left corner, where the correction is off by a twentieth or more. */
export function doubt(c, theme, w, off, where = "Here", y = 20) {
  if (!(Math.abs(off) >= BAD)) return;
  inside(c, theme, `${where} the correction is ${Math.round(100 * Math.abs(off))}% off`, 12, y, w, { size: w < 560 ? 11 : 13, weight: "600", colour: theme.strong });
}
/** A small angle, given in radians, in the unit that suits it: degrees, or minutes or seconds of arc. */
export function angle(a) {
  const d = (Math.abs(a) * 180) / Math.PI;
  if (d >= 1) return `${d.toFixed(d < 10 ? 2 : 1)}°`;
  return d * 60 >= 1 ? `${(d * 60).toFixed(2)}′` : `${(d * 3600).toFixed(2)}″`;
}
