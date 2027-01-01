// What a demo is: settings, a simulation and pictures of it, written down as plain data and functions. docs/demos.md is the guide.
// Nothing in here touches a page, so a demo can be loaded, run and checked anywhere JavaScript runs.

import { checkedConventions, conventionsOf } from "./conventions.js";
import { checked, plainly } from "./units.js";

/**
 * A setting on a slider: `[least, most, step]`, then its starting value.
 *   text(value, params)   how its value reads, "4.5" by default
 *   off(params)           true while it means nothing, so that there is no control for it
 *   fixed(params)         true while it counts but there is nothing to choose, so that its value stands without a slider
 *   when(params)          false while it does not apply, so that there is no control for it
 *   look: true            it changes only what is drawn, never the simulation
 *   limits(params)        [least, most] for now, where another setting leaves only a part of the range
 *   exact: true           its value can be typed too, any number in range; `unit` is what stands after it
 *   of: "length"          what kind of quantity it is, for a demo with `units`: its value then reads in the units that somebody picks. `is(value, params)` is how much of it that comes to, where the slider moves something else
 *   as: "width"           which convention its number is in, where books differ: conventions.js. It then reads in the one that somebody picks, and its label says which
 *   log: true             the slider goes by ratios. Its least value must be above 0
 *   advanced: true        it is for those who want more: a control for it is only in the advanced part of a panel. For everything else
 *                         it is a setting like any other. `note` is a sentence on what it does
 *   group: "loop"         which of the demo's `groups` it stands in, for a demo with too many settings for one list
 */
export const range = (label, [min, max, step], value, more = {}) => ({ kind: "range", label, min, max, step, value, text: String, ...more });

/**
 * A setting picked from a few: `[[value, words], …]`, then its starting value. Takes `off`, `when` and `look` as a slider does, and
 * `brings(value)`: other settings that start anew with each pick, by name. With `preview(c, w, h, value, theme)`, which draws on a small canvas, each stands in a panel as a small
 * picture with its words under it, however many there are.
 */
export const choice = (label, options, value, more = {}) => ({
  kind: "choice", label, options, value, ...more, text: (v) => options.find(([o]) => o === v)?.[1] ?? String(v),
});

/**
 * Any number of a few: `[[value, words], …]`, then what it starts with, the values with a + between them, or "none". Takes `off`, `when` and `look` too.
 * `chosen(text)` gives the list.
 */
export const several = (label, options, value, more = {}) => ({
  kind: "several", label, options, value, ...more, text: (v) => chosen(v).map((one) => options.find(([o]) => o === one)?.[1] ?? one).join(", ") || "none",
});
/**
 * One of a few for each of several things, whose number a run decides: a spin for every line of a diagram that somebody draws. `[[letter, words], …]`, then what it starts with:
 * a letter for each thing in turn, "LR0R", or "auto" while the lab picks. `places(params, frame)` says what there is now, as [[name, [[letter, words], …], letter now], …], and
 * `auto` how a button for that is called. A thing with one letter only has no control.
 */
export const letters = (label, options, value, more = {}) => ({
  kind: "letters", label, options, value, auto: "Let the lab pick", ...more, text: (v) => (v === "auto" ? "picked by the lab" : [...v].map((one) => options.find(([o]) => o === one)[1]).join(", ")),
});
export const chosen = (text) => (text === "none" ? [] : String(text).split("+"));

/** Two advanced settings of a wave on a grid: how fine the grid is, and how long the steps in time are. `work` is what twice as fine costs. */
export const onGrid = (work) => ({
  grid: choice("Grid", [["auto", "Automatic"], ["coarse", "Coarse"], ["usual", "Usual"], ["fine", "Fine"], ["finest", "Finest"]], "auto", {
    advanced: true, note: `Half as many points each way as usual, twice or four times. Each doubling takes ${work} times the work, and the finest needs a graphics card. Automatic is the usual one or, with a graphics card, as fine as it can do in time.`,
  }),
  steps: range("Time step, against the usual one", [0.25, 4, 0.25], 1, { advanced: true, text: (v) => `${v}×`, note: "Too long a step shows as false ripples in the wave." }),
});
export const FINENESS = { coarse: 0.5, usual: 1, auto: 1, fine: 2, finest: 4 };

/** What each backend is called where one is picked. */
const WORKERS = { js: "JavaScript", rust: "Rust", webgpu: "Graphics card" };
const workers = (names) => choice("Worked out by", [["auto", "Automatic"], ...names.map((id) => [id, WORKERS[id]])], "auto", {
  advanced: true, note: `Automatic is what turns out fastest on this device. Rust and JavaScript give the same numbers${names.includes("webgpu") ? ", and a graphics card the same to about four digits" : ""}.`,
});

/** What a demo can be for: its `kind`, then the heading and the sentence over its part of the grid, in the order of the parts. */
export const KINDS = {
  educational: ["Educational", "Watch an effect happen, change what causes it, and read how it is worked out."],
  games: ["Games and sandboxes", "Throw, trap, sculpt and catch a wavefunction."],
  research: ["Research", "Questions from the research literature that have no ready formula, worked out in real units. Each says which model it solves, what it was checked against and where it stops."],
  utilities: ["Utilities", "Calculators for experiments and problems, and a check of your graphics card."],
};

/** Whether a time means the same from one setting to the next, so that a run can stay at it. A game's does not, where a hand decides what happens. */
export const holds = (demo) => demo.clock.hold ?? !(demo.kind === "games" && demo.pictures.stage.hand);

/** Where `tell().story` goes among a demo's `words`. */
export const STORY = Symbol("story");

/** Checks a demo's parts when it is written rather than when it is first drawn, and fills in what may be left out. */
export function define(demo) {
  const { backends = ["js", "rust"] } = demo;
  for (const need of ["name", "title", "params", "clock", "simulate", "pictures"]) {
    if (!demo[need]) throw new TypeError(`lab ${demo.name ?? "with no name"}: it needs ${need}`);
  }
  if (demo.kind !== undefined && !Object.hasOwn(KINDS, demo.kind)) {
    throw new TypeError(`lab ${demo.name}: its kind can be ${Object.keys(KINDS).join(", ")}, not "${demo.kind}"`);
  }
  if ((demo.kind === "research") !== Boolean(demo.model)) throw new TypeError(`lab ${demo.name}: \`model\`, what it solves and what that leaves out, is for the kind "research", which needs it`);
  if (!demo.pictures.stage) throw new TypeError(`lab ${demo.name}: one of its pictures must be called stage`);
  for (const [name, p] of Object.entries(demo.params)) {
    if (settleOne(demo, name, p.value) !== p.value) throw new TypeError(`lab ${demo.name}: ${name} cannot start at ${p.value}`);
  }
  for (const [name, { group }] of Object.entries(demo.params)) {
    if (group && !demo.groups?.some(([id]) => id === group)) throw new TypeError(`lab ${demo.name}: ${name} is in a group called ${group}, which is not one of its groups`);
  }
  for (const [words, settings] of demo.calculation ?? []) {
    for (const [name, value] of Object.entries(settings)) if (settleOne(demo, name, value) !== value) throw new TypeError(`lab ${demo.name}: its calculation "${words}" cannot set ${name} to ${value}`);
  }
  const { sound, notes = [] } = demo;
  if (sound?.hear && (!sound.says || demo.params.sound)) {
    throw new TypeError(`lab ${demo.name}: ${sound.says ? "its sound is switched by a button, so no setting can be called sound" : "its sound needs `says`, what it stands for"}`);
  }
  checked(demo);
  checkedConventions(demo);
  if (demo.params.backend) throw new TypeError(`lab ${demo.name}: what works it out is a setting that every lab has, so none of its own can be called backend`);
  return Object.freeze({
    kind: "educational", line: "", thumb: {}, still: 0, readings: () => ({}), tell: () => ({}), presets: {}, buttons: [], words: [STORY], ...demo, backends,
    ...(demo.tell && (demo.units || conventionsOf(demo).length) && { tell: (frame, params, say = plainly) => demo.tell(frame, params, say) }),
    params: backends.length > 1 ? { ...demo.params, backend: workers(Object.keys(WORKERS).filter((id) => backends.includes(id))) } : demo.params,
    notes: [...notes, ...(demo.leavesOut ? [["What is left out", demo.leavesOut]] : []), ...(sound?.says ? [["What you hear", sound.says]] : [])],
  });
}

function settleOne(demo, name, given) {
  const p = demo.params[name];
  const wrong = (why) => new RangeError(`lab ${demo.name}: ${name} ${why}`);
  if (!p) throw wrong(`is not one of its settings, which are ${Object.keys(demo.params).join(", ")}`);
  if (p.kind === "range") {
    const v = Number(given);
    if (given === "" || !Number.isFinite(v)) throw wrong(`must be a number, not "${given}"`);
    return Math.min(Math.max(p.whole ? Math.round(v) : v, p.min), p.max);
  }
  if (p.kind === "several") { // in the order of the options, whatever order they were given in; a + in an address can arrive as a space
    const all = String(given).split(/[+\s]+/).filter((o) => o && o !== "none");
    const strange = all.find((o) => !p.options.some(([v]) => v === o));
    if (strange) throw wrong(`can be any of ${p.options.map(([o]) => o).join(", ")} with + between them, or none, not "${given}"`);
    return p.options.map(([o]) => o).filter((o) => all.includes(o)).join("+") || "none";
  }
  if (p.kind === "letters") {
    const all = String(given);
    if (all === "auto" || (all && all.length < 13 && [...all].every((one) => p.options.some(([o]) => o === one)))) return all;
    throw wrong(`can be auto, or a letter for each in turn out of ${p.options.map(([o]) => o).join(", ")}, not "${given}"`);
  }
  const found = p.options.find(([o]) => String(o) === String(given));
  if (found) return found[0];
  // Between numbers, as when a slide moves from one to the next, anything within their range will do, but for sizes of a grid and the like.
  const all = p.options.map(([o]) => o);
  const v = Number(given);
  if (p.whole && given !== "" && Number.isFinite(v)) return all.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  if (all.every((o) => typeof o === "number") && given !== "" && Number.isFinite(v)) return Math.min(Math.max(v, Math.min(...all)), Math.max(...all));
  throw wrong(`can be ${all.join(", ")}, not "${given}"`);
}

export const defaults = (demo) => Object.fromEntries(Object.entries(demo.params).map(([k, p]) => [k, p.value]));

/**
 * `given` with today's names: `demo.former` has the names that settings no longer go by, which links elsewhere still use, and what each comes to now: a
 * function for a number, or for a choice a table by its values. A value that was never one stays, to be refused like any wrong name.
 */
export function renamed(demo, given, from = {}) {
  const { former = {} } = demo;
  const old = Object.keys(given).filter((name) => Object.hasOwn(former, name) && given[name] !== undefined);
  if (!old.length) return given;
  const rest = Object.fromEntries(Object.entries(given).filter(([name]) => !old.includes(name)));
  return Object.assign({}, ...old.map((name) => {
    const now = former[name];
    if (typeof now === "function") return now(Number(given[name]), { ...defaults(demo), ...from, ...rest });
    return Object.hasOwn(now, given[name]) ? now[given[name]] : { [name]: given[name] };
  }), rest);
}

/** `given` on top of `from`: names checked, text turned into numbers, and numbers kept in range. */
export function settle(demo, given = {}, from = defaults(demo)) {
  given = renamed(demo, given, from);
  const all = Object.entries(given).filter(([, value]) => value !== undefined).map(([name, value]) => [name, settleOne(demo, name, value)]);
  // What a new pick brings goes first, so that a setting given with it stands.
  const brought = all.map(([name, value]) => (value === from[name] ? {} : demo.params[name].brings?.(value)));
  const out = Object.assign({ ...from }, ...brought, Object.fromEntries(all));
  if (Object.keys(demo.params).some((name) => !(name in out))) return out; // one by itself, whose limits nobody knows yet
  for (const [name, { limits }] of Object.entries(demo.params)) {
    if (!limits) continue;
    const [min, max] = limits(out);
    out[name] = Math.min(Math.max(out[name], min), max);
  }
  return out;
}
/** What a demo starts with once the settings that bring others are as in `params`. */
export const usual = (demo, params) => settle(demo, Object.fromEntries(Object.entries(demo.params).filter(([, p]) => p.brings).map(([name]) => [name, params[name]])));
