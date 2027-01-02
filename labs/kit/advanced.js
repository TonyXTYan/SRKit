// The part of a panel for those who want more of a demo: the settings that it has set apart, its clock and its chances, the numbers as code
// reads them, and its settings as text, to take elsewhere. It is made from what every demo has, so none has to do anything for it.

import { controls, make, put, staying, typing } from "./controls.js";
import { asText, conventionsOf, fromText, valid } from "./conventions.js";
import { slideOf } from "./deck.js";
import { choice, holds, usual } from "./define.js";
import { placed } from "./slide.js";
import { DEFAULT, themes } from "./style.js";
import { NAME, SITE } from "./brand.js";
import { letters } from "./tex.js";

const DEGREE = Math.PI / 180;
const tidy = (v) => (typeof v === "number" ? +v.toPrecision(6) : v);

/** How fast something plays. */
export const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4, 10].map((v) => [v, `${{ 0.25: "¼", 0.5: "½" }[v] ?? v}×`]);
/** Something else with settings than a demo, for `controls`. */
export const form = (params, get, set, on) => ({ demo: { params }, get params() { return get(); }, set, on });

/** The settings of a view that are not as the demo starts with them. */
const changed = ({ demo, params }) => Object.entries(usual(demo, params)).flatMap(([name, value]) => (params[name] === (demo.params[name].brings ? demo.params[name].value : value) && !demo.named?.(params).includes(name) ? [] : [[name, params[name]]]));
/** The same for elsewhere: with a seed "auto" means JavaScript and the usual grid, so where this device has chosen something else, that is named. */
const kept = (view) => changed({ demo: view.demo, params: Object.fromEntries(Object.entries(view.resolved).map(([name, v]) => [name, view.params[name] === "auto" && v === { backend: "js", grid: "usual" }[name] ? "auto" : v])) });
const HOW = { js: "SRKit", rust: "Rust", webgpu: "the graphics card" };
/** What works a view out, in words. */
function how({ using, params, demo }) {
  if (!using) return "";
  const grid = demo.params.grid && using.grid !== "usual" ? `, on the ${using.grid} grid` : "";
  const why = using.why && params.backend !== "auto" ? ` (${params.backend === "rust" ? "Rust" : "a graphics card"} cannot be used here: ${using.why})` : "";
  return ` by ${HOW[using.backend]}${why}${grid}`;
}
/** Where a picture that can be turned is seen from, in degrees, if not from where it starts. */
function seen({ main: { table }, shown }) {
  if (!table || table.yaw === null || !shown) return [];
  const home = table.start ?? {};
  return [["yaw", table.yaw], ["pitch", table.pitch]].filter(([k, v]) => Math.abs(v - (home[k] ?? v)) > 1e-3).concat(table.goal ? [["above", 1]] : [], table.closer > 1 ? [["closer", +table.closer.toFixed(2)]] : []);
}
/** Which picture it shows, if not the main one. */
const pictured = ({ demo, main }) => Object.keys(demo.pictures).slice(1).filter((name) => demo.pictures[name] === main.picture).map((name) => ["picture", name]);
/** Its style, if that has a name and is not the usual one. */
const styled = ({ theme: { name } }) => (name !== DEFAULT && Object.hasOwn(themes, name) ? [["theme", name]] : []);
/** The units that it is shown in, and what a 1 stands for in them, where there is a choice. */
const measured = ({ demo, units: { own, system, scale } }) => (!system ? [] : [["units", system], ...(own || demo.units.scales.length < 2 ? [] : [["scale", scale.id]])]);
/** The conventions that its numbers are in, where books differ. */
const written = ({ demo, units: { as } }) => (conventionsOf(demo).length ? [["conventions", asText(as, demo)]] : []);
/** The same for a place that starts with the demo's own units, whatever its reader has chosen on the site. */
export const others = (view) => [...(view.units.own ? [] : measured(view)), ...(Object.keys(view.units.as).some((name) => conventionsOf(view.demo).includes(name)) ? written(view) : [])];
/** What `view` shows as names and values, as an address or a slide has them. */
export const pairs = (view) => [
  ...kept(view), ...(view.playing ? [] : [["time", tidy(view.t)]]), ["seed", view.seed], ...pictured(view),
  ...seen(view).map(([k, v]) => [k, ["yaw", "pitch"].includes(k) ? Math.round(v / DEGREE) : v]),
];
/**
 * What `view` shows as the part of an address after the ?, for the page of the lab itself: demos/page.js reads it. It names the units in any case, or whoever opens it would see their own choice.
 */
export const asLink = (view) => [...pairs(view), ...measured(view), ...written(view)].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
/** A frame for a page elsewhere that shows what `view` shows: see docs/embed.md. */
export function asFrame(view) {
  const all = [...pairs(view), ...others(view), ...styled(view), ...(view.probing === null ? [] : [["stay", "on"], ["controls", "on"]])];
  const title = view.demo.title.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return `<iframe src="${SITE}${view.demo.name}/?${all.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}" title="${title}"\n  style="width: 100%; height: 480px; border: 0" loading="lazy"></iframe>`;
}
/** The call of mount() that shows what `view` shows: its settings, the time if it stands still, and its seed. */
export function asPage(view) {
  const params = kept(view).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  const more = [
    ...(params.length ? [`params: { ${params.join(", ")} }`] : []),
    ...(view.playing ? [] : [`time: ${tidy(view.t)}`]),
    `seed: ${view.seed}`,
    ...(view.speed === 1 ? [] : [`speed: ${view.speed}`]),
    ...pictured(view).map(([k, v]) => `${k}: "${v}"`),
    ...styled(view).map(([k, v]) => `${k}: "${v}"`),
    ...others(view).map(([k, v]) => (k === "conventions" ? `as: ${JSON.stringify(valid(fromText(v)))}` : `${{ units: "system" }[k] ?? k}: "${v}"`)),
    ...seen(view).map(([k, v]) => `${k}: ${+v.toFixed(3)}`),
  ];
  return `mount(element, "${view.demo.name}", { ${more.join(", ")} });`;
}
/** The same as a component of a TeXCast slide. */
export function asSlide(view) {
  return `\\Component[in=figure,align=center,script=${NAME}-labs.js,width=88,height=56,\n  params={${pairs(view).map((it) => it.join("=")).join(",")}}]{${NAME}-${view.demo.name}}`;
}
/** The whole slide that a lab comes with, where it has one: steps, labels and controls. */
export const asReady = ({ demo }) => slideOf(demo, { kit: NAME, script: `${NAME}-labs.js`, placed: placed(demo) });
/** Settings as one writes them on a slide, `energy=3, shape=double`, by name. */
export function parse(text) {
  const out = {};
  for (const part of text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)) {
    const [, name, value] = /^([\w-]+)\s*[=:]\s*(.+)$/.exec(part) ?? [];
    if (!name) throw new SyntaxError(`"${part}" is not a setting. They are written as name=value, with commas between them.`);
    out[name] = value.replace(/^−/, "-").replace(/^"(.*)"$/, "$1");
  }
  return out;
}

const button = (parent, text, press) => {
  const b = make("button", "", parent, text);
  b.type = "button";
  b.addEventListener("click", press);
  return b;
};
/** A part of a panel that opens and closes, and is only made, and kept up to date, once it is open. */
export function part(parent, name, title, fill) {
  const it = make("details", name, parent);
  make("summary", "", it, title);
  let show = null;
  it.addEventListener("toggle", () => {
    if (it.open && !show) show = fill(make("div", "inside", it)) ?? (() => {});
    if (it.open) show();
  });
  return Object.assign(it, { follow: () => it.open && show?.() });
}

export function advanced(view, parent) {
  const { demo } = view;
  const own = Object.entries(demo.params).filter(([, p]) => p.advanced && !p.group);
  const it = part(parent, "advanced", "Advanced", (box) => {
    if (own.length) {
      const mine = make("div", "", box);
      make("h3", "", mine, "This lab's own");
      controls(view, mine, { advanced: true });
      button(mine, "Back to the usual values", () => view.set(Object.fromEntries(own.map(([name, p]) => [name, p.value]))));
    }

    const time = make("div", "", box);
    make("h3", "", time, "Time and chance");
    const speeds = { speed: choice("Speed", SPEEDS, 1) };
    controls(form(speeds, () => ({ speed: view.speed }), ({ speed }) => (view.speed = speed), (type, f) => view.on(type, f)), time);
    if (demo.clock && holds(demo)) staying(view, time);
    const steps = make("div", "buttons inline", time);
    button(steps, "One step back", () => view.step(-1));
    button(steps, "One step on", () => view.step(1));
    const seeds = make("label", "field", time);
    make("span", "", seeds, "Seed of this run");
    const seed = Object.assign(make("input", "", seeds), { type: "number", min: 0, max: 2 ** 32 - 1, step: 1, inputMode: "numeric" });
    seed.addEventListener("change", () => {
      const v = Math.floor(Number(seed.value));
      if (seed.value !== "" && v >= 0 && v < 2 ** 32) view.reset({ seed: v });
      else if (view.seed !== null) seed.value = String(view.seed);
    });
    make("small", "", time, "The same seed and settings give the same run again, chance included.");
    button(make("div", "buttons inline", time), "Another sample", () => view.reset({ seed: null }));

    const read = make("div", "", box);
    make("h3", "", read, "Readings");
    const table = make("table", "readings", read);
    const cells = new Map();
    const work = make("small", "", read);

    const text = make("div", "wide", box);
    make("h3", "", text, "Settings as text");
    const field = Object.assign(make("textarea", "", text), { rows: 2, spellcheck: false });
    field.setAttribute("aria-label", "Every setting, as name=value with commas between them");
    const said = make("small", "", text, "Any value within its range, also between a slider's steps.");
    said.setAttribute("role", "status");
    const all = () => Object.entries(view.params).map(([k, v]) => `${k}=${tidy(v)}`).join(", ");
    let wrong = false; // a text with a mistake in it stays, to be put right
    field.addEventListener("change", () => {
      try {
        view.set(parse(field.value));
        wrong = false;
        put(said, "Set.");
        field.value = all();
      } catch (e) {
        wrong = true;
        letters(said, e.message);
      }
    });
    const copies = make("div", "buttons inline", text);
    const code = make("pre", "", text);
    code.hidden = true;
    const copy = (what) => async () => {
      const line = what(view);
      letters(code, line);
      code.hidden = false;
      try {
        await (code.ownerDocument?.defaultView ?? globalThis).navigator.clipboard.writeText(line); // of the window that it is in
        put(said, "Copied.");
      } catch {
        put(said, "Copy it from here.");
      }
    };
    button(copies, "Copy as a frame", copy(asFrame));
    button(copies, "Copy as JavaScript", copy(asPage));
    button(copies, "Copy for a TeXCast slide", copy(asSlide));
    if (demo.slide) button(copies, "Copy its ready TeXCast slide", copy(asReady));

    let [paces, before] = [[], null];
    return () => {
      if (!typing(seed)) seed.value = String(view.seed ?? "");
      if (!typing(field) && !wrong) field.value = all();
      for (const [name, value] of [["t", view.t], ...Object.entries(view.readings)]) {
        if (!cells.has(name)) {
          const row = make("tr", "", table);
          make("th", "", row, name);
          cells.set(name, make("td", "", row));
        }
        const list = Array.isArray(value) || ArrayBuffer.isView(value);
        put(cells.get(name), value === null || value === undefined ? "–" : list ? `[${Array.from(value).slice(0, 4).map((v) => JSON.stringify(tidy(v))).join(", ")}${value.length > 4 ? ", …" : ""}]` : String(tidy(value)));
      }
      const now = performance.now();
      if (before !== null && now - before < 1000) paces = [...paces.slice(-29), now - before];
      before = now;
      const mean = paces.reduce((s, v) => s + v, 0) / paces.length;
      put(work, `Worked out in ${view.took < 10 ? view.took.toFixed(1) : Math.round(view.took)} ms${how(view)}${view.playing && paces.length > 5 ? `, ${Math.round(1000 / mean)} frames a second` : ""}, drawn on the level ${view.level}. In code these are view.readings.`);
    };
  });
  view.on("frame", it.follow);
  // Settings from another visit that nobody would find otherwise.
  if (own.some(([name, p]) => view.params[name] !== p.value)) it.open = true;
  return it;
}
