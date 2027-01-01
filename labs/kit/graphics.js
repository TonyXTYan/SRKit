// What a page of a lab keeps about graphics in this browser: the level that somebody chose, which holds for every lab of every kit, and what automatic has found for each lab. The kits share it,
// because their sites have the same address. Where storage is blocked nothing is kept, and automatic finds its level anew each time.

import { CHOICES, LEVELS, START } from "./quality.js";

const KEY = "physics-kits-graphics";
const AS_IS = { choice: "auto", labs: {}, last: {} };
/** What was found in another version of the browser, or on another graphics card, no longer counts. What was chosen does. */
const here = () => globalThis.navigator?.userAgent ?? "";

function read() {
  try {
    const { choice, on, card, labs, last } = JSON.parse(localStorage.getItem(KEY)) ?? {};
    const whole = (it) => (on === here() && it && typeof it === "object" ? it : {});
    return { choice: CHOICES.includes(choice) ? choice : AS_IS.choice, ...(typeof card === "string" && { card }), labs: whole(labs), last: whole(last) };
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
/** The name that the browser gives the graphics card, or "" where it gives none. */
function cardName() {
  const gl = globalThis.OffscreenCanvas && new OffscreenCanvas(1, 1).getContext("webgl");
  if (!gl) return "";
  const its = gl.getExtension("WEBGL_debug_renderer_info");
  const name = gl.getParameter(its ? its.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  gl.getExtension("WEBGL_lose_context")?.loseContext(); // a page can only have a few of these at a time
  return String(name ?? "");
}
/** Forgets what was found on another graphics card, as after a laptop was plugged into a faster one. Asking takes a moment, so it is done once in a tab, and when nothing else is going on. */
function notice() {
  try {
    if (sessionStorage.getItem(KEY)) return;
    sessionStorage.setItem(KEY, "asked");
    const card = cardName();
    if (!card || card === read().card) return;
    const other = Boolean(read().card);
    write((it) => Object.assign(it, { card }, other && { labs: {}, last: {} }));
  } catch { /* no storage here, or no such thing as a canvas out of sight */ }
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
  // What the view began with was found on one card. Where a page, this one or another, has noticed a new card since, the view forgets it.
  let { card } = read();
  const noticed = () => {
    const now = read().card, other = card && now && now !== card;
    card = now ?? card;
    if (other && !view.gone) view.forget();
  };
  view.on("quality", () => {
    noticed(); // another page may have said so a moment ago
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
    noticed();
  };
  addEventListener("storage", ({ key }) => key === KEY && follow());
  addEventListener("pageshow", ({ persisted }) => persisted && follow()); // back on a page that the browser had put aside, which has heard nothing meanwhile
  (globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 3000)))(() => { notice(); follow(); }, { timeout: 10000 });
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
