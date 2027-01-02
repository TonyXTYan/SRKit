// What makes a lab part of a slide rather than a page in a frame: its words go to LaTeX, its colours come from the deck, in dark mode too, and what a hand
// sets on it the deck's own controls show. And the slide that a lab comes with, as LaTeX. All of it goes by what TeXCast offers every component
// (docs/FIGURES.md and the head of tools/html/player.js there), so TeXCast knows nothing of labs, and no lab in here is known by name.

import { defaults } from "./define.js";
import { themes } from "./style.js";

const LETTERS = 3.2; // millimetres that \footnotesize is high, the size that `slideOf` sets words in

/** The places of a picture's words, for TeXCast's anchors(). `names` are those that the slide writes. */
export class Places {
  #next = {};
  constructor(names, points) {
    Object.assign(this, { names: new Set(names), size: LETTERS * points, now: {} });
  }
  has(name) {
    return this.names.has(name);
  }
  take(name, it) {
    this.#next[name] = it;
  }
  /** A picture is about to be drawn, `w` by `h` points. What it leaves out of its words this time has no place. */
  begin({ w, h }) {
    Object.assign(this, { w, h, now: (this.#next = {}) });
  }
  /** Each place in millimetres from the lower left corner of a box, and how clear the word is: not at all where the picture has no such word now. */
  within({ width, height }) {
    return Object.fromEntries([...this.names].map((name) => {
      const it = this.now[name];
      return [name, it ? [(it.x / this.w) * width, (1 - it.y / this.h) * height, it.clear] : [width / 2, height / 2, 0]];
    }));
  }
}

const bytes = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (rgb) => `#${rgb.map((v) => Math.round(Math.min(Math.max(v, 0), 255)).toString(16).padStart(2, "0")).join("")}`;
const colour = (v) => {
  const text = `#${String(v).replace(/^#/, "")}`;
  if (!/^#[0-9a-f]{6}$/i.test(text)) throw new RangeError(`paper and ink are six hex digits, as in paper=FFF8E7, not "${v}"`);
  return text.toLowerCase();
};
/** What TeXCast's dark mode makes of a colour: turned over, with its hue kept. The same filter as in its player.css, by the numbers in the standard. */
export function turned(rgb) {
  const [r, g, b] = rgb.map((v) => 255 - v);
  const twice = 2 * (0.213 * r + 0.715 * g + 0.072 * b);
  return [r, g, b].map((v) => Math.min(Math.max(twice - v, 0), 255));
}
const made = new Map();
/** The style of a lab on a deck with this paper and ink, or the white one's where nothing is said, and the same in dark mode. */
export function style({ paper, ink }, dark = false) {
  const base = dark ? themes.dark : themes.light;
  if (paper === undefined && ink === undefined) return base;
  const key = [paper, ink, dark].join();
  if (made.has(key)) return made.get(key);
  const as = (v, usual) => (v === undefined ? bytes(usual) : dark ? turned(bytes(colour(v))) : bytes(colour(v)));
  const [sheet, strong] = [as(paper, base.paper), as(ink, base.ink)];
  const mix = (s) => hex(strong.map((v, k) => v * (1 - s) + sheet[k] * s));
  const { look, light, ground, veil, sheer, tone, name, called, ...rest } = base; // what style.js works out anew
  const it = { ...rest, paper: hex(sheet), ink: mix(0), text: mix(0), strong: mix(0), soft: mix(0.3), bar: mix(0.45), mid: mix(0.5), rule: mix(0.55), line: mix(0.82), trough: mix(0.82), well: mix(0.95), panel: mix(0.95) };
  made.set(key, it);
  return it;
}

/** Whether TeXCast turns over the slide that `element` is on: in dark mode, unless the slide is to stay as it is. */
export const inverted = (element) => Boolean(globalThis.TeXCast?.dark?.on && !element.closest?.('[data-dark="keep"]'));
/** The filter that undoes TeXCast's own over it. Greys come back exactly, and strong colours a little duller. */
export const BACK = "invert(1) hue-rotate(180deg)";

/** Tells the deck what a hand has set on a component, so that its sliders, its next step and its presenter window go by it as if one of its own controls had. */
export function tellDeck(element, values) {
  const deck = globalThis.TeXCast?.deck;
  const slide = deck?.slides?.indexOf(element.closest?.(".slide")) ?? -1;
  const id = element.dataset?.component;
  if (slide < 0 || !id || !deck.setUser) return false;
  const user = deck.user(slide);
  deck.setUser(slide, { ...user, [id]: { ...user[id], ...values } });
  dispatchEvent(new CustomEvent("texcast:param", { detail: { slide } }));
  return true;
}

// --- the slide that a lab comes with --------------------------------------------------------------------------------------------
const tidy = (v) => (typeof v === "number" ? String(+v.toPrecision(6)) : String(v));
const list = (values) => Object.entries(values).map(([k, v]) => `${k}=${tidy(v)}`).join(",");
const safe = (text) => (/[,=\]]/.test(text) ? `{${text}}` : text);
const ANCHORS = { left: "west", start: "west", right: "east", end: "east", center: "" };
const LINES = { alphabetic: "base", top: "north", hanging: "north", bottom: "south" };
const anchorOf = ({ align, line }) => [LINES[line], ANCHORS[align]].filter(Boolean).join(" ") || "center";
const places = (step) => Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));

function control(demo, id, name, more, at) {
  const { caption, ...given } = more;
  const p = demo.params[name];
  const label = caption ?? (typeof p.label === "function" ? p.label(at) : p.label);
  const options = {
    ...(!given.panel && { in: "figure", align: "south", width: 56, label: `{${label}}`, "label above": true }),
    ...(p.kind === "range" ? { min: p.min, max: p.max, by: p.step, digits: places(p.step), ...(p.log && { scale: "log" }) }
      : { choices: `{${p.options.map(([v]) => v).join(",")}}`, labels: `{${p.options.map(([, words]) => safe(words)).join(",")}}` }),
    text: `{${label.replaceAll("\\%", "percent").replace(/[$\\{}]/g, "")}}`, ...given,
  };
  return `  \\Control[${Object.entries(options).filter(([, v]) => v !== undefined && v !== false).map(([k, v]) => (v === true ? k : `${k}=${v}`)).join(",")}]{${id}}{${name}}`;
}

/**
 * The slide of a lab as LaTeX, from `demo.slide`:
 *   title      if not the lab's own
 *   words      { name: "$x$" }: the picture's words that LaTeX sets, and how. \footnotesize, unless one says otherwise
 *   at         { mode: "rabi", yaw: 20 }: what the slide starts with besides the lab's own settings
 *   steps      [{ time: 2, mode: "ramsey", seconds: 3, say: "..." }, ...]: what each step moves, how long that takes, and its words in the column
 *   controls   { detuning: { width: 40 } }: settings with a slider or buttons on the slide, and what is different from the usual about those. `panel: true` has one only in TeXCast's own panel, behind E
 *   height     of the picture in millimetres, if not 56, or 50 over a control
 *   notes      what to say, for the presenter
 * `kit` is the name that the kit's components start with, `script` the file that has them, and `placed(values)` where the words are for some values of the component.
 */
export function slideOf(demo, { kit, script, placed }) {
  const { title = demo.title, words = {}, at = {}, steps = [{}], controls = {}, notes, ...more } = demo.slide;
  const id = demo.name;
  const own = Object.values(controls).some((it) => !it.panel);
  const box = { width: 88, height: more.height ?? (own ? 50 : 56) };
  const moves = ({ seconds, say, ...values }) => values;
  // A control needs its setting to be among those of the component, and one that only a later step named would count from the first.
  const named = Object.keys(Object.assign({}, controls, ...steps.map(moves))).filter((name) => demo.params[name]);
  const start = { look: "deck", ...Object.fromEntries(named.map((name) => [name, demo.params[name].value])), ...at, ...moves(steps[0]) };
  const all = [];
  for (const step of steps) all.push({ ...(all.at(-1) ?? start), ...moves(step) });
  const found = Object.assign({}, ...all.map((values) => placed(values, box)).reverse());
  const never = Object.keys(words).filter((name) => !found[name]);
  if (never.length) throw new Error(`lab ${id}: its slide sets ${never.join(", ")}, which the picture doesn't have on any step`);
  const switches = Object.keys(all.at(-1)).filter((name) => demo.params[name]?.kind === "choice" && new Set(all.map((v) => v[name])).size > 1);
  const component = [
    `in=figure,align=${own ? "north" : "center"},script=${script},width=${box.width},height=${box.height},id=${id}`,
    `params={${list(start)}}`,
    ...(switches.length ? [`types={${switches.map((name) => `${name}=switch`).join(",")}}`] : []),
    ...steps.slice(1).flatMap((step, i) => (Object.keys(moves(step)).length ? [`at={${i + 2}}{${list(moves(step))}${step.seconds ? `,duration=${step.seconds}` : ""}}`] : [])),
  ].join(",\n    ");
  const said = steps.flatMap(({ say }, i) => (say ? [`    \\From{${i + 1}}{${say}}`] : []));
  return [
    `\\begin{tcslide}[${steps.length > 1 ? `steps=${steps.length},` : ""}name=${id}]{${title}}`,
    `  \\Component[${component}]{${kit}-${id}}`,
    ...Object.entries(words).map(([name, tex]) => `  \\Label[anchor=${anchorOf(found[name])}]{${id}}{${name}}{\\footnotesize ${tex}}`),
    ...Object.entries(controls).map(([name, it]) => control(demo, id, name, it, { ...defaults(demo), ...start })),
    ...(said.length ? [`  \\Column{\n${said.join("\n\n")}}`] : []),
    ...(notes ? [`  \\Note{${notes}}`] : []),
    "\\end{tcslide}",
  ].join("\n");
}
/** The same as a file of its own, which TeXCast builds as it stands. */
export const deckOf = (slide, { kit, title, packages = [] }) => `% ${title}: a slide with a live lab in it, from ${kit}. Build it with TeXCast, github.com/TonyXTYan/TeXCast, or copy the slide into a deck of your own.
\\documentclass[aspectratio=169]{beamer}
\\usepackage[short]{texcast}
${packages.map((name) => `\\usepackage{${name}}\n`).join("")}\\begin{document}
${slide}
\\end{document}
`;
