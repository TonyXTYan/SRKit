// What leaves a lab and comes back to it, in one place of the panel: a link, the picture as it is, a file with the setup, and under them the films, sizes and numbers of saving.js. The large labs
// of the other kits have the same four buttons, in the same order.
//
// A setup is the lab with all of its settings, the seed of its chances, the time if it stands still, its units, and where it is seen from. That is what a link holds too, so a lab opened from a file goes on
// just as one opened from its link does. Only which of a lab's pictures shows is the page's, and stays as it is. A file can come from anyone: it goes through the same checks as an address, and nothing in it is run.
//
// What a hand has made in a lab, a drawing say, fits in no link. A lab that has such a thing gives `byHand`: `of(frame, params)`, which is it as plain data, or null, `fits(data)`, which says whether data from a
// file is such a thing, and `act`, what its simulation is told with it.

import { asLink, others, pairs } from "./advanced.js";
import { make } from "./controls.js";
import { conventionsOf } from "./conventions.js";
import { defaults } from "./define.js";
import { read } from "./given.js";
import { saving } from "./saving.js";
import { calm } from "./style.js";
import { letters } from "./tex.js";
import { lendUnits } from "./units.js";

const KIT = "SRKit";
const FORMAT = "physics-kits-setup";
const MOST = 1e5; // letters: a setup has a few hundred

const two = (n) => String(n).padStart(2, "0");
/** The name of a file: what it is, and the day and time by the reader's clock. */
const named = (name, ending, at = new Date()) => `${KIT.toLowerCase()}-${name}-${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}.${ending}`;
/** Gives the reader a file. A page inside another one may have a way of its own, `labSave`, which says whether the file was kept. */
async function give(name, blob) {
  if (globalThis.labSave) return globalThis.labSave(name, blob);
  const a = Object.assign(make("a"), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}

/** What `view` shows, as the text of a file. All settings are in it, also those that are as the lab starts, so that it opens the same once those have changed. */
export function asFile(view) {
  const { demo, params } = view;
  const all = Object.fromEntries([...pairs(view), ...others(view)]);
  const rest = Object.fromEntries(Object.entries(all).filter(([name, value]) => !Object.hasOwn(params, name) && value !== null)); // no seed before the first frame
  delete rest.picture;
  const settings = Object.fromEntries(Object.entries(params).map(([name, value]) => [name, all[name] ?? value]));
  const hand = view.shown && demo.byHand?.of(view.shown.frame, params);
  return `${JSON.stringify({ format: FORMAT, version: 1, kit: KIT, lab: demo.name, settings, ...rest }, null, 2).slice(0, -2)}${hand ? `,\n  "hand": ${JSON.stringify(hand)}` : ""}\n}\n`;
}
/** Shows what a file holds. It throws an Error in words for the reader, which begin with "This ", and has then changed nothing. */
export function fromFile(view, text) {
  const { demo } = view;
  let it;
  try {
    it = text.length > MOST ? null : JSON.parse(text);
  } catch { /* it is not one of ours */ }
  if (it?.format !== FORMAT || typeof it.settings !== "object" || !it.settings) throw new Error("This file is not a setup of a lab.");
  if (it.version !== 1) throw new Error("This setup is from a newer version of the labs.");
  if (it.kit !== KIT || it.lab !== demo.name) throw new Error(`This setup is for another lab, ${String(it.lab).slice(0, 40)} in ${String(it.kit).slice(0, 20)}.`);
  const { format, version, kit, lab, settings, hand, ...rest } = it;
  const { options, wrong } = read(demo, new URLSearchParams(Object.entries({ ...settings, ...rest }).map(([name, value]) => [name, String(value)])));
  const { params, time, seed, system, scale, as, yaw = null, pitch = null, above = 0, closer = 1 } = options;
  const { [demo.sound?.setting]: heard } = view.params; // a file that says nothing of its sound turns none on
  view.set({ ...defaults(demo), ...(heard !== undefined && { [demo.sound.setting]: heard }), ...params });
  if (demo.units || conventionsOf(demo).length) lendUnits(view, { system: system ?? demo.units?.own.id, scale, as });
  const plays = time === undefined && !calm(); // as it would from a link
  view.probe(null); // it no longer stays at a time of its own
  if (!plays) view.pause();
  view.reset({ seed: seed ?? null });
  view.look({ yaw, pitch, above, closer });
  if (demo.byHand?.fits(hand)) view.act(demo.byHand.act, hand);
  else if (hand !== undefined) wrong.push("hand");
  if (plays) view.play();
  else view.set({}, { time: time ?? (typeof demo.still === "function" ? demo.still(view.params) : demo.still) }); // and not seek(), which knows only how long the run was before
  return wrong;
}

/** The part of the panel, for `view`, in `parent`. Files can be dropped on its picture. */
export function sharing(view, parent, { more = true } = {}) {
  const { demo } = view;
  const box = make("section", "share", parent);
  make("h3", "", box, "Share and save");
  const row = make("div", "ways", box);
  const said = make("p", "news", box);
  said.setAttribute("role", "status");
  const undo = Object.assign(make("button", "", null, "Go back"), { type: "button" });
  let quiet = 0;
  const say = (words, back = null) => {
    clearTimeout(quiet);
    letters(said, words);
    if (back) {
      undo.onclick = () => (fromFile(view, back), say("Back to what was here."));
      said.append(undo);
    } else quiet = setTimeout(() => letters(said, ""), 5000);
  };
  const button = (words, title, press) => {
    const b = Object.assign(make("button", "", row, words), { type: "button", title });
    b.addEventListener("click", async () => {
      b.disabled = true;
      try {
        await press();
      } finally {
        b.disabled = false;
      }
    });
  };
  const keep = async (ending, made) => {
    try {
      say((await give(named(demo.name, ending), await made())) ? "Saved." : "Nothing was saved.");
    } catch {
      say("That could not be saved.");
    }
  };
  const open = async (file) => {
    if (!file) return;
    try {
      const was = asFile(view);
      const wrong = fromFile(view, file.size > MOST ? "" : await file.text());
      say(wrong.length ? "Opened. What this version of the lab does not have was left out." : "Opened.", was);
    } catch (e) {
      say(/^This /.test(e.message) ? e.message : "This file cannot be opened.");
    }
  };

  button("Copy the link", "An address that opens the lab as it stands", async () => {
    const why = demo.unlinked?.(view.params);
    if (why) return say(why);
    const look = document.documentElement?.dataset?.look === "academic" ? "&look=academic" : "";
    const url = `${globalThis.labPage ?? `${location.origin}${location.pathname}`}?${asLink(view)}${look}`;
    try {
      await navigator.clipboard.writeText(url);
      say("Link copied.");
    } catch {
      history.replaceState(history.state, "", url);
      dispatchEvent(new Event("lab-linked")); // so that the page takes it away again once a setting changes
      say("The link is in the address bar.");
    }
  });
  button("Save the picture", "The picture as it is now, as a PNG", () => keep("png", () => view.picture()));
  button("Save the setup", "A file with every setting, to open again later", () => keep("json", () => new Blob([asFile(view)], { type: "application/json" })));
  const file = Object.assign(make("input", "", box), { type: "file", accept: ".json,application/json", hidden: true });
  file.addEventListener("change", () => (open(file.files[0]), (file.value = "")));
  button("Open a setup", "You can also drop the file on the picture", () => file.click());

  const stage = view.element;
  const signal = new AbortController();
  view.on("gone", () => (clearTimeout(quiet), signal.abort()));
  const carries = (e) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  const on = (type, f) => stage?.addEventListener(type, f, { signal: signal.signal });
  on("dragover", (e) => carries(e) && (e.preventDefault(), stage.classList.add("over")));
  on("dragleave", (e) => stage.contains(e.relatedTarget) || stage.classList.remove("over"));
  on("drop", (e) => {
    stage.classList.remove("over");
    if (!carries(e)) return;
    e.preventDefault();
    open(e.dataTransfer.files[0]);
  });
  if (more) saving(view, box, "Films, sizes and numbers");
  return box;
}
