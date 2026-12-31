// The units that these labs can be shown in: SRKit's own, in which c is 1, and SI. kit/units.js explains `units`, and keeps what a reader picks for every lab of every kit.
// Only words change. The pictures and the settings in a link stay in the lab's own units.

import SR from "../srkit.js";

const { C, YEAR, LY, G0 } = SR.units; // in SI

/** `units` for labs that count times in `time` seconds and lengths in `length` metres. */
const units = (id, says, { time, length }) => ({
  id, own: { id: "natural", words: "Natural", says },
  scales: [{
    id, words: { says: "SI" },
    in: {
      si: {
        speed: { by: C / 1000, unit: "km/s" },
        pull: { by: G0, unit: "m/s²" },
        time: { by: time, unit: "s", prefixes: time < 1 },
        length: { by: length, unit: "m" },
        interval: { by: length ** 2, unit: "m²" },
      },
    },
  }],
});
/** Years and light-years. */
export const YEARS = units("years", "$c$ is 1, so a speed is a share of it, and a light-year is as far as light goes in a year.", { time: YEAR, length: LY });
/** Seconds and light-seconds. */
export const SECONDS = units("seconds", "$c$ is 1, so a speed is a share of it, and a light-second is as far as light goes in a second.", { time: 1, length: C });
/** Metres, and the time that light takes for one. */
export const METRES = units("metres", "$c$ is 1, so a speed is a share of it, and a metre of light time is as long as light needs for a metre: 3.34 ns.", { time: 1 / C, length: 1 });

/** A speed that is written as a share of c, to `n` digits. */
export const share = (v, n = 2) => `$${v.toFixed(n)}\\,c$`;
/** A speed in words, by the `say` of tell(). In km/s it keeps every digit before the point, because the ones that tell 0.99 c from 0.999 c are among the last. */
export const fast = (say, v, n = 2) => (say(1, "speed", "own") === "own" ? share(v, n) : `${Math.round((v * C) / 1000).toLocaleString("en-AU")} km/s`);
