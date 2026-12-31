// What a page can put beside a demo's picture: what it means, what to change and what comes out, made from the demo's own words and
// settings. Plain elements with class names and no styles; the gallery's style.css is one way to dress them.

import { STORY } from "./define.js";
import { advanced } from "./advanced.js";
import { controls, make, put } from "./controls.js";
import { playButton } from "./mount.js";
import { sharing } from "./share.js";
import { plain } from "./tex.js";

const follow = (view, show) => {
  view.on("frame", show);
  view.on("units", () => view.shown && show());
  if (view.shown) show();
};

/** The title and a few sentences, one of which follows what is going on. */
export function words(view, parent, { heading = "h2" } = {}) {
  const box = make("div", "words", parent);
  make(heading, "", box, view.demo.title);
  tell(view, box, view.demo.words);
  return box;
}
function tell(view, box, all) {
  for (const text of all) {
    const p = make("p", "", box, text === STORY ? "" : text);
    if (text === STORY) follow(view, () => put(p, view.story));
  }
}

/** The result in large, a chart where there is one, the time where it can be chosen, and a list of figures. */
export function numbers(view, parent) {
  const { demo } = view;
  const box = make("div", "numbers", parent);
  const figure = make("div", "figure", box);
  const [value, unit] = [make("b", "", figure), make("span", "", figure)];
  figure.insertBefore(document.createTextNode(" "), unit);
  let bar = null;
  if (demo.pictures.chart && demo.shape !== "desk") view.show(make("div", "chart", box), "chart");
  const key = make("p", "key", box);
  let time = null;
  if (demo.scrub) {
    const row = make("label", "slide", box);
    make("span", "", row, demo.scrub.label ?? "Time");
    const output = make("output", "", row);
    const input = make("input", "", row);
    Object.assign(input, { type: "range", min: 0, step: demo.scrub.step });
    input.setAttribute("aria-label", demo.scrub.label ?? "Time"); // the label around them names the value beside it
    input.dataset.param = "time";
    input.addEventListener("input", () => view.seek(+input.value));
    input.addEventListener("pointerdown", () => view.hold(true));
    for (const end of ["pointerup", "pointercancel", "change"]) input.addEventListener(end, () => view.hold(false));
    time = () => {
      const text = demo.scrub.text(view.t, view.params, view.units.say);
      put(output, text);
      input.max = view.end;
      input.value = view.t;
      input.setAttribute("aria-valuetext", plain(text));
    };
  }
  if (demo.bare) playButton(view, make("div", "buttons inline", box));
  const list = make("dl", "", box);
  const rows = new Map();
  follow(view, () => {
    const { frame, params } = view.shown;
    const told = demo.tell(frame, params, view.units.say);
    put(value, told.figure?.[0] ?? "");
    put(unit, told.figure?.[1] ?? "");
    if (told.bar) {
      if (!bar) {
        const e = make("div", "bar");
        e.setAttribute("aria-hidden", "true");
        figure.after(e);
        bar = [make("i", "", e), make("u", "", e)];
      }
      const share = (v) => `${(100 * Math.min(Math.max(v, 0), 1)).toFixed(1)}%`;
      bar[0].style.width = share(told.bar.value);
      bar[1].hidden = told.bar.mark === null;
      bar[1].style.left = share(told.bar.mark ?? 0);
    }
    key.hidden = !told.key;
    put(key, told.key ?? "");
    const now = told.rows ?? [];
    const named = new Set(now.map(([name]) => name));
    for (const [name, [row]] of rows) if (!named.has(name)) row.hidden = true; // a row whose name has changed, for one
    let above = null;
    for (const [name, text] of now) {
      if (!rows.has(name)) {
        const row = make("div", "", list);
        if (above) above.after(row);
        else list.prepend(row);
        make("dt", "", row, name);
        rows.set(name, [row, make("dd", "", row)]);
      }
      const [row, dd] = rows.get(name);
      row.hidden = text === null;
      put(dd, text ?? "");
      above = row;
    }
    time?.();
  });
  return box;
}

/**
 * All three side by side, and under them two parts: what leaves the lab and comes back, and, closed at first, more to set and to read. `heading`
 * is the element of the title, "h2" unless told otherwise, and `more: false` leaves the two out. With `column: true`, as a demo of the shape
 * "desk" has it by itself, they stand one above the other for a column beside the picture, the settings first: the title, for a
 * game how it is played, the settings and the figures. The words and the two parts go in a box of their own under that.
 */
export function panel(view, parent, { more = true, column = view.demo.shape === "desk", ...options } = {}) {
  const box = make("div", "panel", parent);
  if (column) return stacked(view, box, parent, more, options);
  words(view, box, options);
  controls(view, box);
  numbers(view, box);
  if (more) both(view, make("div", "more", box));
  return box;
}
function both(view, under) {
  sharing(view, under);
  advanced(view, under);
}

function stacked(view, box, parent, more, { heading = "h2" }) {
  const { demo } = view;
  box.className = `panel column${demo.groups ? " grouped" : ""}`;
  make(heading, "", make("div", "title", box), demo.title);
  const [first, ...rest] = demo.words;
  const how = demo.kind === "games" && first !== STORY; // how it is played has to be known before anything is set
  if (how) make("p", "how", box, first);
  controls(view, box);
  numbers(view, box);
  const under = make("div", "under", parent);
  tell(view, make("div", "words", under), how ? rest : demo.words);
  if (more) both(view, make("div", "more", under));
  return box;
}
