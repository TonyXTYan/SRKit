// The switches of a lab in a frame on another page: colours, contrast, animation and units, behind the circle under the picture.
// The address of the frame says how each of them starts, docs/embed.md, and what a reader picks lasts for the visit: many browsers let
// a frame keep nothing.

import { convention, make, measured } from "./controls.js";
import { conventionsOf } from "./conventions.js";

const DEVICE = { colours: "(prefers-color-scheme: light)", contrast: "(prefers-contrast: more)" };
const wants = (what) => matchMedia(DEVICE[what]).matches;
const COLOURS = [["device", "Device"], ["light", "Light"], ["dark", "Dark"]];
const CONTRAST = [["device", "Device"], ["usual", "Usual"], ["more", "More"]];

/** What a frame's address asks for, a style's name or "device", as the two choices that a reader has. */
export const picked = (theme) => (theme === "device" ? { colours: "device", contrast: "device" } : { colours: theme.startsWith("light") ? "light" : "dark", contrast: theme.endsWith("-contrast") ? "more" : "usual" });
/** The style that these two come to now, on this device. */
export function styled({ colours, contrast }) {
  const light = colours === "device" ? wants("colours") : colours === "light";
  const more = contrast === "device" ? wants("contrast") : contrast === "more";
  return `${light ? "light" : "dark"}${more ? "-contrast" : ""}`;
}

/** Puts the style on the page again whenever the device asks for another, for as long as `view` is there. With a style of its own that changes nothing. */
export function follow(view, look, dress) {
  const ends = new AbortController();
  for (const query of Object.values(DEVICE)) matchMedia(query).addEventListener?.("change", () => dress(styled(look)), { signal: ends.signal });
  view.on("gone", () => ends.abort());
}

/**
 * Makes `button` open the switches of `view`, over the end of `page`. `look` is what picked() gave, and `dress` puts a style on the page. `units` is
 * false where the page has the rows for units already.
 */
export function switches(view, page, button, look, dress, { units = true } = {}) {
  const { demo } = view;
  const menu = make("div", "switches", page);
  Object.assign(menu, { hidden: true, id: "switches" });
  menu.setAttribute("role", "group");
  menu.setAttribute("aria-label", "View");
  button.setAttribute("aria-controls", menu.id);
  button.hidden = false;

  const row = (words, all, now, pick) => {
    const set = make("fieldset", "choice", menu);
    make("legend", "", set, words);
    const inputs = all.map(([value, text]) => {
      const label = make("label", "", set);
      const input = Object.assign(make("input", "", label), { type: "radio", name: `switches-${words}`, value });
      make("span", "", label, text);
      input.addEventListener("input", () => (pick(value), show()));
      return input;
    });
    return () => { for (const input of inputs) input.checked = input.value === now(); };
  };
  const wear = () => dress(styled(look));
  const rows = [
    row("Colours", COLOURS, () => look.colours, (value) => (look.colours = value, wear())),
    row("Contrast", CONTRAST, () => look.contrast, (value) => (look.contrast = value, wear())),
    row("Animation", [["on", "On"], ["off", "Off"]], () => (view.playing ? "on" : "off"), (value) => (value === "on" ? view.play() : view.pause())),
  ];
  if (units && demo.units) rows.push(measured(view, menu, "switches-units"));
  if (units) rows.push(...conventionsOf(demo).map((name) => convention(view, menu, name)));
  const show = () => { for (const it of rows) it(); };
  for (const type of ["play", "units"]) view.on(type, show);

  const open = (on) => {
    menu.hidden = !on;
    button.setAttribute("aria-expanded", String(on));
    if (on) show();
  };
  const ends = new AbortController();
  const { signal } = ends;
  button.addEventListener("click", ({ detail }) => {
    open(menu.hidden);
    if (!menu.hidden && !detail) [...menu.querySelectorAll("input")].find((it) => it.checked).focus(); // opened from the keyboard
  }, { signal });
  const outside = ({ target }) => { if (!menu.hidden && !target.closest(".switches") && !target.closest(".look")) open(false); };
  for (const type of ["pointerdown", "focusin"]) page.addEventListener(type, outside, { signal });
  page.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || menu.hidden) return;
    e.preventDefault();
    open(false);
    button.focus();
  }, { signal });
  view.on("gone", () => (ends.abort(), menu.remove()));
  open(false);
}
