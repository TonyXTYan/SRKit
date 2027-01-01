// How much work a frame of each lab takes, for the tests of a kit. A rented computer has no graphics card and is not equally fast from run to run, so this counts no frames a second: it holds the time
// that a lab takes to work a frame out against a fixed piece of arithmetic, timed in the same run. So it finds a change that makes a lab much slower. What a real screen gets is for devices: speed.js.
//
//     pace(demos, Run, { more: { merger: 40 } })     `Run` is the kit's own, and `more` has the labs that may take longer than others, and how long

const mean = (all) => all.reduce((sum, it) => sum + it, 0) / all.length; // and not the middle one, which says nothing of a long frame now and then
const time = (f) => { const from = performance.now(); f(); return performance.now() - from; };
let sink = 0;
const N = 4096, here = new Float64Array(N).map((_, i) => Math.sin(i)), there = new Float64Array(N);
const row = (from, to) => {
  let sum = 0;
  for (let i = 1; i < N - 1; i++) { const d = from[i - 1] - 2 * from[i] + from[i + 1]; to[i] = from[i] + 0.2 * d; sum += Math.sqrt(1 + d * d); }
  return sum;
};
const wave = (at) => {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += Math.sin(at + i / 100) * Math.exp(-i / 100);
  return sum;
};
/**
 * The fixed piece: what labs do most, a row of numbers worked out from its neighbours, and waves. That is about 7.5 ms on a server of 2026. It is many short calls on purpose: one long loop took 5 or 17 ms,
 * as the engine happened to compile it.
 */
const piece = () => { for (let i = 0; i < 400; i++) sink += row(here, there) + row(there, here) + wave(i); };
const unit = () => Math.min(...Array.from({ length: 7 }, () => time(piece))); // other work only ever makes it slower

/** Six pieces for a frame keep the oldest computer, with Intel's fourth generation, near 15 frames a second. A lab that says it is `heavy` calculates beside the page, which stays smooth, and may take 25. */
export const limitOf = (demo, more = {}) => more[demo.name] ?? (demo.heavy ? 25 : 6);

/** `[{ name, work, limit }]`, the most work first, in pieces. Other work on the same computer only ever makes a lab look slower, so one that seems too slow is timed again, and the least counts. */
export function pace(demos, Run, { more = {}, frames = 40, ms = 400, goes = 4 } = {}) {
  for (let i = 0; i < 5; i++) piece(); // until it is compiled
  const once = (demo) => {
    const run = new Run(demo, {}, { seed: 1 }), took = [], from = performance.now();
    const step = (run.pace ?? 1) / 60;
    for (let i = 0; i < frames && (i < 7 || performance.now() - from < ms); i++) {
      took.push(time(() => { run.advance(step); sink += run.frame ? 1 : 0; }));
      if (run.t >= run.end) run.seek(0);
    }
    run.close?.();
    return mean(took.slice(2)) / unit();
  };
  return demos.map((demo) => {
    const limit = limitOf(demo, more);
    let work = Infinity;
    for (let i = 0; i < goes && work > limit; i++) work = Math.min(work, once(demo));
    return { name: demo.name, work, limit };
  }).sort((a, b) => b.work - a.work);
}
/** The labs that are over their limit, each in words. */
export const tooSlow = (all) => all.filter(({ work, limit }) => work > limit).map(({ name, work, limit }) => `${name} takes ${work.toFixed(1)} for a frame, and may take ${limit}`);
