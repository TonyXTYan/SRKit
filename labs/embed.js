// The script of the page of a demo that is made for a frame on another page: embed/<name>/, which tools/pages.mjs writes. The picture
// fills the frame, and its address says how it is set up: docs/embed.md. Nothing is kept between visits, so an address always shows the
// same thing.

import { advanced } from "./kit/advanced.js";
import { NAME } from "./kit/brand.js";
import { controls } from "./kit/controls.js";
import { holds } from "./kit/define.js";
import { read } from "./kit/given.js";
import { mount, playButton } from "./kit/mount.js";
import { saving } from "./kit/saving.js";
import { DEFAULT } from "./kit/style.js";
import { open } from "./open.js";

/** Starts the demo in `page`, the body, as an address has it. */
export function start(demo, page, search) {
  const { options, parts, wrong } = read(demo, search);
  for (const why of wrong) console.warn(`${NAME}, ${demo.name}: ${why}`);
  const { buttons, caption = false, controls: form = false, advanced: more = false, stay = false, link = true } = parts;
  page.dataset.theme = options.theme ?? DEFAULT;
  const main = page.querySelector("main");
  const stage = Object.assign(document.createElement("div"), { className: "stage" });
  main.append(stage);
  const view = mount(stage, demo, { ...options, buttons: buttons ?? !demo.bare, caption });
  // A demo that wants none on its picture has its Play below it, as on its own page.
  if (demo.bare && buttons === undefined) {
    const row = Object.assign(document.createElement("div"), { className: "buttons inline" });
    main.append(row);
    playButton(view, row);
  }
  if (form) controls(view, main);
  if (more) {
    const under = Object.assign(document.createElement("div"), { className: "more" });
    main.append(under);
    advanced(view, under);
    saving(view, under);
  }
  if (stay && options.time !== undefined && holds(demo)) {
    const keep = () => view.probe(options.time);
    if (view.shown) keep();
    else { // a slow demo works in a worker, and has nothing to show yet
      const off = view.on("frame", () => (off(), keep()));
    }
  }
  page.querySelector("footer").hidden = !link;
  return view;
}

const { demo } = document.body.dataset;
if (demo) {
  try {
    start(await open(demo), document.body, location.search);
  } catch (e) {
    document.querySelector(".failed").hidden = false; // what the page says too when this script itself does not come
    throw e;
  }
}
