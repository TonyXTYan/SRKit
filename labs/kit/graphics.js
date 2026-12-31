// What a page of a lab keeps about graphics in this browser: the level that somebody chose, which holds for every lab of every kit, and what automatic has found for each lab. The kits share it,
// because their sites have the same address. Where storage is blocked nothing is kept, and automatic finds its level anew each time.

import { CHOICES, LEVELS, START } from "./quality.js";

const KEY = "physics-kits-graphics";
const AS_IS = { choice: "auto", labs: {}, last: {} };
/** What was found in another version of the browser no longer counts. What was chosen does. */
const here = () => globalThis.navigator?.userAgent ?? "";

function read() {
  try {
    const { choice, on, labs, last } = JSON.parse(localStorage.getItem(KEY)) ?? {};
    const whole = (it) => (on === here() && it && typeof it === "object" ? it : {});
    return { choice: CHOICES.includes(choice) ? choice : AS_IS.choice, labs: whole(labs), last: whole(last) };
  } catch {
    return structuredClone(AS_IS);
  }
}
function write(change) {
  const now = read(); // as another page may have left it meanwhile
  change(now);
  try {
    localStorage.setItem(KEY, JSON.stringify({ on: here(), ...now }));
  } catch { /* no storage here */ }
}
/** Pictures of the same sort weigh about the same, so what one lab found is where the next begins: on low or medium, which leaves a step down to see whether that helps this one too. */
const sort = (demo) => (demo.pictures.stage.words ? "flat" : "deep");

/** The options of mount() for a lab: `quality`, and `known` if there is anything to go by. */
export function remembered(kit, demo) {
  const { choice, labs, last } = read();
  const found = labs[`${kit}/${demo.name}`];
  const guess = ["lowest", "low"].includes(last[sort(demo)]) ? "low" : START;
  return { quality: choice, known: LEVELS.includes(found?.level) ? found : { level: guess } };
}

const WHY = {
  one: "No graphics setting here: every level is the same for this lab on this screen.",
  sums: "No graphics setting here: the calculation is the slow part of this lab, and not the drawing.",
  tried: "No graphics setting here: a simpler picture didn't make this lab any faster.",
};
/** Keeps what `view` finds, follows a choice on another page of the browser, and gives the menu of the page what it needs: `window.labGraphics`, see view.js in tools/pages. */
export function keep(kit, view) {
  view.on("quality", () => {
    const { found, demo } = view;
    if (!found) return;
    write((it) => {
      it.labs[`${kit}/${demo.name}`] = found;
      if (!found.vain) it.last[sort(demo)] = found.level;
    });
  });
  const follow = () => {
    if (view.gone) return;
    const { choice } = read();
    if (choice !== view.quality) view.quality = choice;
  };
  addEventListener("storage", ({ key }) => key === KEY && follow());
  addEventListener("pageshow", ({ persisted }) => persisted && follow()); // back on a page that the browser had put aside, which has heard nothing meanwhile
  globalThis.labGraphics = {
    levels: CHOICES,
    get: () => view.quality,
    now: () => view.level,
    why: () => (WHY[view.settledBy] ?? "") + (view.settledBy === "sums" && view.demo.calculation ? " The lab's own setting Calculation has faster ones." : ""),
    set(choice) {
      view.quality = choice;
      write((it) => (it.choice = choice));
    },
    on: (f) => view.on("quality", f),
  };
}
