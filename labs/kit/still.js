// A still picture of a demo as SVG text, for a PDF, for print, or for a page before its scripts run. Works in Node.

import { themeOf } from "./style.js";
import { draw } from "./pictures.js";
import { Run } from "./run.js";

const value = (v, params) => (typeof v === "function" ? v(params) : v);
/** The time a still shows where nobody names one: `demo.print`, or else `demo.still`. */
export const stillTime = (demo, params) => value(demo.print ?? demo.still, params);

/** `still(demo, { params, time, seed, picture, width, height, theme, yaw, pitch, above, closer })`, all of them optional. */
export function still(demo, { params, time, seed = 1, theme = "light", ...rest } = {}) {
  const run = new Run(demo, params, { seed });
  run.seek(time ?? stillTime(demo, run.params));
  return draw(demo, run, { ...rest, theme: themeOf(theme) });
}
