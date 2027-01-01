// The units that a lab's numbers are shown in. They change words alone: the settings, the run, the readings for code and whatever is saved stay in the lab's own units.
//
// A lab says in `units` which it can be shown in:
//   id        a name for its scales. What somebody picks among them holds for every lab with that name
//   own       { id, words, says }: the system that it computes in, under the name that it has in SYSTEMS, and a sentence on it
//   scales    what the lab's own 1 can stand for, the first of them unless somebody picks another: { id, words, in: { usual, si, atomic } }. Each system there has by its name every
//             quantity that the lab shows, as { by, unit }: how many of that unit go into 1 of the lab's. With `prefixes` the unit takes them, so that 6e-9 m reads "6 nm", and `after` is
//             what stands behind it
//   label     what stands before the list of scales, where there are several
//   also      quantities that only the figures in tell() have, if any: ["energy"]
// and for each setting, and each figure in tell(), `of` which quantity it is. A slider that moves something else, as one that sets half a distance and shows all of it, says in `is(value, params)`
// how much it comes to in the lab's own unit. `params` is not there yet when a prefix is picked for all of a kind.

import { KEY as CONVENTIONS_KEY, chosenConventions, conventionsOf, keepConventions, now, times, valid } from "./conventions.js";

/** The systems in the order of their buttons. "usual" is what the field itself uses. Its button is named by the scale, as in "nm, eV". */
export const SYSTEMS = { natural: "Natural", usual: "Usual", si: "SI", atomic: "Atomic" };
const KEY = "physics-kits-units";

const PREFIXES = [["y", -24], ["z", -21], ["a", -18], ["f", -15], ["p", -12], ["n", -9], ["µ", -6], ["m", -3], ["", 0], ["k", 3], ["M", 6], ["G", 9], ["T", 12]];
const raised = (n) => [...String(n)].map((d) => ({ "-": "⁻" }[d] ?? "⁰¹²³⁴⁵⁶⁷⁸⁹"[d])).join("");
const write = (v, digits) => Math.abs(v).toLocaleString("en-AU", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const sign = (v, text) => (v < 0 && /[1-9]/.test(text) ? `−${text}` : text);

/** `{ by, unit }` with the prefix, or the power of ten, that suits a value as large as `typical`, so that the unit stays the same all along a slider. */
export function suited({ by, unit, prefixes = false, after = "" }, typical) {
  const size = Math.abs(typical * by);
  const power = size ? Math.floor(Math.log10(size * (1 + 1e-9))) : 0;
  const [prefix, n] = (prefixes && PREFIXES.findLast(([, least]) => least <= power && power < least + 3)) || ["", 0];
  if (n || (power >= -2 && power < 6)) return { by: by / 10 ** n, unit: `${prefix}${unit}${after}` };
  return { by: by / 10 ** power, unit: `× 10${raised(power)} ${unit}${after}` };
}
/** How many digits after the point tell one `step` from the next, and show it to about two parts in a hundred. */
function digitsFor(step) {
  for (let n = 0; n < 9; n++) if (Math.abs(+step.toFixed(n) - step) <= 0.02 * step) return n;
  return 9;
}
/** `value` with its unit: to its `step` where it has one, and to three digits otherwise. */
export function written(value, { by, unit }, step = null) {
  const v = step ? value * by : +(value * by).toPrecision(3);
  const digits = step ? digitsFor(step * by) : v ? Math.min(Math.max(2 - Math.floor(Math.log10(Math.abs(v))), 0), 9) : 0;
  return `${sign(v, write(v, digits))} ${unit}`;
}

/** The systems that a lab can be shown in, by their ids. */
export const systemsOf = ({ units }) => (units ? Object.keys(SYSTEMS).filter((id) => id === units.own.id || units.scales[0].in[id]) : []);
/** Every quantity that a lab has a setting or a clock for, with what it belongs to. */
const measures = ({ params, clock, units }) => [...Object.entries(params).map(([name, p]) => [name, p.of]), ["its clock", clock.real?.of], ...(units?.also ?? []).map((of) => ["a figure", of])].filter(([, of]) => of);
/** Whether the usual units of a field are SI's in this lab, as for one that shows lengths and times alone. Then a button for them would do nothing. */
const alike = (demo) => demo.units.scales.every(({ in: { usual, si } }) => usual && si && measures(demo).every(([, of]) => ["by", "unit", "after"].every((key) => usual[of]?.[key] === si[of]?.[key])));

/** What a lab is shown in: a view has one as `units`. A `system` or `scale` that the lab does not have, or none, is its own, and its first. */
export class Units {
  constructor(demo, { system, scale, as } = {}) {
    const { units } = demo;
    this.demo = demo;
    this.systems = systemsOf(demo);
    const asked = system;
    if (units && units.own.id !== "usual" && alike(demo)) {
      this.systems = this.systems.filter((id) => id !== "usual");
      if (system === "usual") system = "si";
    }
    // What was asked for, which another lab may have even if this one shows something else for it.
    this.as = valid(as); // and in which conventions: conventions.js
    this.asked = { system: asked, scale, ...(Object.keys(this.as).length && { as: this.as }) };
    this.system = this.systems.includes(system) ? system : units?.own.id;
    this.scale = units?.scales.find(({ id }) => id === scale) ?? units?.scales[0];
    this.own = this.system === units?.own.id;
    // One prefix for all of a kind, so that a wall and what comes at it can be compared: the one that suits the largest value that a slider has.
    this.largest = {};
    for (const p of Object.values(demo.params)) if (p.of && !p.log) this.largest[p.of] = Math.max(this.largest[p.of] ?? 0, ...[p.min, p.max].map((v) => Math.abs(p.is?.(v) ?? v)));
    // tell() gets it by itself, and nothing in a lab without units or conventions, which may have a use of its own for a third argument
    this.say = units || conventionsOf(demo).length ? Object.assign(this.say.bind(this), { as: (name, value) => value * now(name, this.as).by, called: (name) => now(name, this.as).short }) : undefined;
  }
  /** What the button of a system says. */
  name(system) {
    const { own } = this.demo.units;
    return system === own.id ? own.words : system === "usual" ? this.scale.words.usual : SYSTEMS[system];
  }
  /** `{ by, unit }` for a quantity, or null where it is shown in the lab's own unit. Where no slider says how large it gets, it is as large as `typical` in that. */
  of(quantity, typical = 1) {
    return this.own || !quantity ? null : suited(this.scale.in[this.system][quantity], this.largest[quantity] ?? typical);
  }
  /** What the lab's own numbers come to for the scale that is picked, or the first one, in a sentence for someone who has picked no other system. "" where there is nothing to pick. */
  get worth() {
    const { units } = this.demo;
    if (!units?.label) return "";
    const has = new Set(measures(this.demo).map(([, of]) => of)), its = this.scale.in.usual ?? this.scale.in.si;
    const all = Object.entries({ length: "a length", time: "a time", energy: "an energy" }).filter(([of]) => has.has(of) && its[of]).map(([of, words]) => [words, written(1, suited(its[of], 1))])
      .filter(([words]) => !units.label.toLowerCase().includes(words.split(" ")[1])); // which the scale itself says
    if (!all.length) return "";
    const told = all.map(([words, text]) => `${words} of 1 is ${text}`);
    return `If ${units.label[0].toLowerCase()}${units.label.slice(1)} ${this.scale.words.says}, ${told.slice(0, -1).join(", ")}${told.length > 1 ? " and " : ""}${told.at(-1)}.`;
  }
  /** What a setting reads at `v`. A word that stands for a value, such as "none", stays. */
  text(p, v, params) {
    const by = times(p, this.as);
    const its = p.text(p.as ? v * by : v, params);
    const is = (value) => (p.is?.(value, params) ?? value) * by;
    const unit = p.kind === "range" && /\d/.test(its) ? this.of(p.of, is(v)) : null;
    return unit ? written(is(v), unit, is(v + p.step) - is(v)) : its;
  }
  /** A figure of a run, for tell(), and the time of a scrubber. In the lab's own unit it is `its`: a text, or how many digits stand after the point. In any other it has three digits. */
  say(value, quantity, its = 1) {
    const unit = this.of(quantity, value);
    return unit ? written(value, unit) : plainly(value, quantity, its);
  }
}
/** What stands for `say` where nobody has a choice of units, as in a test. */
export const plainly = Object.assign((value, quantity, its = 1) => (typeof its === "string" ? its : value.toFixed(its)), { as: (name, value) => value, called: (name) => now(name).short });

/** Checks `units` of a lab, and that every quantity it names can be shown in each of them. */
export function checked(demo) {
  const { name, units } = demo;
  const wrong = (why) => new TypeError(`lab ${name}: ${why}`);
  const named = measures(demo);
  if (!units) {
    if (named.length) throw wrong(`${named[0][0]} is a ${named[0][1]}, so the lab needs \`units\``);
    return;
  }
  if (!Object.hasOwn(SYSTEMS, units.own?.id)) throw wrong(`its own units can be ${Object.keys(SYSTEMS).join(", ")}, not "${units.own?.id}"`);
  for (const { id, in: all } of units.scales) {
    for (const [system, has] of Object.entries(all)) {
      if (!Object.hasOwn(SYSTEMS, system) || system === units.own.id) throw wrong(`its scale "${id}" cannot have the units "${system}"`);
      for (const [key, of] of named) if (!(has[of]?.by > 0)) throw wrong(`${key} is a ${of}, which "${id}" does not have in the units "${system}"`);
    }
  }
}

function read() {
  try {
    const { system, scales } = JSON.parse(localStorage.getItem(KEY)) ?? {};
    return { system: typeof system === "string" ? system : undefined, scales: scales && typeof scales === "object" ? scales : {} };
  } catch {
    return { scales: {} }; // no storage here, or something else in it
  }
}
/** What somebody chose in any lab of any kit in this browser, as options for mount(): the system and the conventions for all labs, and the scale for those that have the same ones, which go by `units.id`. */
export function chosenUnits({ units }) {
  const { system, scales } = read();
  const as = chosenConventions();
  return { system, scale: units && scales[units.id], ...(Object.keys(as).length && { as }) };
}
const lent = new WeakSet();
/** Shows `view` in the units that a setup from a file names, as a link does: they are nobody's choice for the other labs, and are not kept. */
export function lendUnits(view, choice) {
  lent.add(view);
  view.units = choice;
  lent.delete(view);
}
/** Keeps what is chosen in `view` for every lab, and follows a choice on another page. */
export function keepUnits(view) {
  const { units } = view.demo;
  const has = conventionsOf(view.demo);
  if (!units && !has.length) return;
  let last = view.units.asked;
  let known = JSON.stringify(chosenUnits(view.demo)); // what is kept, as this page last saw it
  // Only what somebody changed here is kept, and not what a link brought or the lab fell back to.
  view.on("units", () => {
    const { asked } = view.units;
    const [now, was] = [read(), last];
    last = asked;
    if (lent.has(view)) return;
    if (asked.system !== was.system) now.system = asked.system;
    if (units && asked.scale !== was.scale) now.scales = { ...now.scales, [units.id]: asked.scale };
    if (has.some((name) => asked.as?.[name] !== was.as?.[name])) keepConventions(asked.as ?? {}, view.demo);
    try {
      localStorage.setItem(KEY, JSON.stringify(now));
    } catch { /* no storage here */ }
    known = JSON.stringify(chosenUnits(view.demo));
  });
  const follow = () => {
    const now = JSON.stringify(chosenUnits(view.demo));
    if (view.gone || now === known) return; // nobody has chosen anything since, so the units of a link stay
    known = now;
    const { system = view.units.asked.system, scale = view.units.asked.scale, as } = chosenUnits(view.demo);
    last = { system, scale, as }; // it is kept already
    view.units = last;
  };
  addEventListener("storage", ({ key }) => (key === KEY || key === CONVENTIONS_KEY) && follow());
  addEventListener("pageshow", ({ persisted }) => persisted && follow());
}
