// Settings given as names and text: in the params of a TeXCast slide, or in the address of a page made for a frame. Both use the
// same names, the demo's own settings and those in OWN.

import { conventionsOf, fromText, valid } from "./conventions.js";
import { renamed, settle } from "./define.js";
import { themes } from "./style.js";
import { systemsOf } from "./units.js";

/** What only a slide gives: see texcast.js. */
const SLIDE = ["points", "look", "paper", "ink"];
/** What every demo can be given besides its own settings. */
export const OWN = ["time", "play", "seed", "theme", "picture", "yaw", "pitch", "above", "closer", "sound", "units", "scale", "conventions", "wheel", ...SLIDE];
/** What else a page made for a frame can be told: whether each of these shows, and whether the picture stays at its `time`. `device` is said by theme=device. */
export const PARTS = ["buttons", "caption", "controls", "advanced", "link", "switches", "stay"];
export const yes = (v) => !["off", "false", "no", "0"].includes(String(v));

const DEGREE = Math.PI / 180;
const TURNS = ["yaw", "pitch"];

/**
 * Sorts what is given into the demo's settings and the rest, with the angles in radians. Bowling has a setting called play, whose
 * values are game and split: such a name goes to the demo where the value is one of the setting's own. A setting that is the demo's own
 * switch for its sound is mount's to set, like the sound of any other demo.
 */
export function split(demo, values, names = OWN) {
  const params = { ...values };
  const own = {};
  for (const name of names) {
    if (name !== demo.sound?.setting && demo.params[name]?.options?.some(([v]) => String(v) === String(params[name]))) continue;
    if (TURNS.includes(name) && demo.params[name] && !demo.params[name].options) continue; // it turns its picture by settings of its own
    if (params[name] !== undefined && params[name] !== "") own[name] = params[name];
    delete params[name];
  }
  const number = (name, by = 1) => (own[name] === undefined ? undefined : +own[name] * by);
  return {
    params, own, number,
    angles: Object.fromEntries([["yaw", number("yaw", DEGREE)], ["pitch", number("pitch", DEGREE)], ["above", number("above")], ["closer", number("closer")]].filter(([, v]) => v !== undefined)),
  };
}

/**
 * Reads what stands after the ? of an address, such as ?height=8&time=0.4, as options for mount() and the parts to show. A frame
 * stays on somebody's page for years, so nothing in an address may ever stop it: what a demo does not know, or no longer knows, is
 * left out, and told in `wrong`. A ; does as well as an &, for places where an & has a meaning of its own, such as LaTeX.
 */
export function read(demo, search) {
  const given = Object.fromEntries(new URLSearchParams(String(search).replaceAll(";", "&")));
  const { params, own, number, angles } = split(demo, given, [...OWN.filter((name) => !SLIDE.includes(name)), ...PARTS]);
  const wrong = [];
  const allowed = (name, ok, what) => {
    if (own[name] === undefined) return undefined;
    if (ok(own[name])) return own[name];
    wrong.push(`${name} ${what}, not "${own[name]}"`);
    return undefined;
  };
  const isNumber = (v) => Number.isFinite(+v);
  const numeric = (name) => (allowed(name, isNumber, "is a number") === undefined ? undefined : number(name));
  const kept = {};
  for (const [name, value] of Object.entries(renamed(demo, demo.older?.(params, own) ?? params))) {
    try {
      kept[name] = settle(demo, { [name]: value }, {})[name];
    } catch (e) {
      wrong.push(e.message.replace(`lab ${demo.name}: `, ""));
    }
  }
  const options = {
    params: kept, time: numeric("time") && Math.max(number("time"), 0), seed: numeric("seed"),
    play: own.play === undefined || yes(own.play) ? undefined : false, // it plays by itself, but never for a reader who has asked for less motion
    sound: own.sound === undefined ? undefined : yes(own.sound),
    theme: own.theme === "device" ? undefined : allowed("theme", (v) => Object.hasOwn(themes, v), `can be ${Object.keys(themes).join(" or ")}, or device`),
    picture: allowed("picture", (v) => Object.hasOwn(demo.pictures, v), `can be ${Object.keys(demo.pictures).join(" or ")}`),
  };
  allowed("wheel", (v) => ["usual", "safe"].includes(v), "can be usual or safe"); // which the first script of the page has seen to: `asked` in tools/look.mjs
  const systems = systemsOf(demo);
  options.system = allowed("units", (v) => systems.includes(v), systems.length ? `can be ${systems.join(" or ")}` : "cannot be chosen in this lab");
  const scales = demo.units?.scales.map(({ id }) => id) ?? [];
  options.scale = allowed("scale", (v) => scales.includes(v), scales.length ? `can be ${scales.join(" or ")}` : "cannot be chosen in this lab");
  const ways = conventionsOf(demo);
  const picked = allowed("conventions", (v) => Object.keys(fromText(v)).every((name) => ways.includes(name)), ways.length ? `can be of ${ways.join(" and ")}` : "cannot be chosen in this lab");
  if (picked !== undefined) options.as = valid(fromText(picked));
  for (const name of ["yaw", "pitch", "above", "closer"]) if (numeric(name) !== undefined) options[name] = angles[name];
  return {
    options: Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)),
    parts: { ...Object.fromEntries(PARTS.filter((name) => own[name] !== undefined).map((name) => [name, yes(own[name])])), ...(own.theme === "device" && { device: true }) },
    wrong,
  };
}
