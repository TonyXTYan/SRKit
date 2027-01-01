// Puts a demo on its page: its picture with its buttons, and beside it the panel with whatever the demo brings of its own. The demo itself knows
// nothing of this page, and this file knows nothing about any one demo. The rest of the page is there already, from tools/pages.mjs.

import { movable, style } from "./apart.js";
import { NAME } from "./kit/brand.js";
import { asLink } from "./kit/advanced.js";
import { read } from "./kit/given.js";
import { keep, remembered } from "./kit/graphics.js";
import { mount } from "./kit/mount.js";
import { panel } from "./kit/panel.js";
import { calm } from "./kit/style.js";
import { chosenUnits, keepUnits } from "./kit/units.js";

/** Settings survive a reload, and a look at another demo, in this tab of the browser. */
const store = {
  read(name) {
    try {
      return JSON.parse(sessionStorage.getItem(`${NAME}-${name}`) ?? "{}");
    } catch {
      return {}; // no storage here, so the defaults stand
    }
  },
  write(name, params) {
    try {
      sessionStorage.setItem(`${NAME}-${name}`, JSON.stringify(params));
    } catch { /* as above */ }
  },
};
/** The labs on whose pictures a hand has done something in this browser, and which therefore need no hint for it any more. */
const handled = {
  has(name) {
    try {
      return (localStorage.getItem(`${NAME}-handled`) ?? "").split(" ").includes(name);
    } catch {
      return false;
    }
  },
  add(name) {
    try {
      if (!this.has(name)) localStorage.setItem(`${NAME}-handled`, `${localStorage.getItem(`${NAME}-handled`) ?? ""} ${name}`.trim());
    } catch { /* as above */ }
  },
};
/** Whether the reader has switched the sound of a demo off in this tab. From then on every demo starts silent, until they switch one on. */
const muted = {
  get now() {
    try {
      return sessionStorage.getItem("qmkit-muted") === "yes";
    } catch {
      return false;
    }
  },
  set now(on) {
    try {
      sessionStorage.setItem("qmkit-muted", on ? "yes" : "no");
    } catch { /* as above */ }
  },
};
const box = (parent, name) => {
  const e = Object.assign(document.createElement("div"), { className: name });
  parent.append(e);
  return e;
};

export function place(demo, section) {
  const { name } = demo;
  section.classList.add("split");
  const stage = box(section, ["stage", demo.shape].filter(Boolean).join(" "));
  // A demo that needs its sound starts with it and says so. All others are silent until the reader presses the loudspeaker.
  const loud = Boolean(demo.sound?.needed) && !muted.now;
  const options = { theme: style(), buttons: !demo.bare, watch: section, hint: loud, hints: !handled.has(name), ...remembered("SRKit", demo), ...(loud && { sound: true }) };
  let view;
  const { [demo.sound?.setting]: was, ...before } = store.read(name); // a sound of the demo's own goes by the tab too
  // A link to a lab as somebody set it up wins over what this tab has kept. The style stays the reader's own.
  const { theme, sound, params, ...linked } = read(demo, globalThis.location?.search ?? "").options;
  // An address that names units alone is no setup, and leaves the settings of this tab as they are.
  // Only of the view's own options: "system" is also a setting of the density matrix and of perturbation theory.
  const given = Object.keys(params).length > 0 || Object.keys(linked).some((it) => !["system", "scale", "as"].includes(it));
  try {
    // The units that a link names stand by themselves: what this browser keeps would give them another particle.
    view = mount(stage, demo, { ...options, ...(linked.system ? {} : chosenUnits(demo)), ...linked, params: given ? params : before });
  } catch {
    stage.replaceChildren(); // settings kept from another version of the page
    view = mount(stage, demo, { ...options, ...chosenUnits(demo) });
  }
  for (const its of ["qmkit-theme", "physics-kits-contrast"]) addEventListener(its, () => (view.theme = style())); // the menu in the row of demos: tools/look.mjs
  // The menu's choice of motion, or the device's. A lab that it stopped goes on with the usual motion again, and one that the reader or a link stopped stays as it is.
  let rests = !view.playing && calm() && linked.play === undefined && linked.time === undefined;
  view.on("play", () => (rests = false));
  addEventListener("physics-kits-motion", ({ detail }) => {
    if (detail !== "less") return rests && view.play();
    if (!view.playing) return;
    view.pause();
    rests = true;
  });
  addEventListener("physics-kits-hdr", () => (view.theme = style())); // the menu has a choice of that once kit/glow.js has found that this screen can show it
  keep("SRKit", view);
  keepUnits(view);
  view.on("sound", () => (muted.now = !view.sound));
  view.on("hand", () => handled.add(name));
  const side = box(section, "beside");
  const column = panel(view, side, { heading: "h1", column: true });
  if (demo.tools) {
    const own = box(column, "tools");
    column.querySelector(".controls").after(own);
    demo.tools(view, own);
  }
  movable(section, side, column.querySelector(".title"));
  // Whoever opened the advanced part once has it open in every demo, until they close it.
  const more = side.querySelector("details.advanced");
  if (store.read("/advanced").open) more.open = true;
  more.addEventListener("toggle", () => store.write("/advanced", { open: more.open }));
  // Whatever changed them: a control, a preset, or something of the demo's own.
  let kept = view.params;
  let link = given || Boolean(linked.system || linked.scale || linked.as);
  const unlink = () => {
    if (link) history.replaceState(history.state, "", location.pathname); // or a reload would bring back what the link had
    link = false;
  };
  addEventListener("lab-linked", () => (link = true)); // the bar has put a link in the address, where it could not copy it
  view.on("frame", () => {
    if (view.params === kept) return;
    store.write(name, (kept = view.params));
    unlink();
  });
  view.on("units", () => {
    if (link) store.write(name, (kept = view.params));
    unlink();
  });
  // For the bar over the lab, the one while it loads and the test of all labs: lab.js, loading.js and speed.js in tools/pages.
  dispatchEvent(new CustomEvent("lab-ready", { detail: { link: () => asLink(view), why: () => demo.unlinked?.(view.params) ?? "", drawn: () => view.main.draws, playing: () => view.playing && view.pace > 0 && view.t < view.end, how: () => view.using?.backend ?? null } }));
  return view;
}
