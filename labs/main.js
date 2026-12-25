// The script of every demo's own page, which names its demo on <body data-demo="…">. tools/pages.mjs writes those pages.

import { open } from "./open.js";
import { place } from "./page.js";

try {
  place(await open(document.body.dataset.demo), document.querySelector(".demo"));
} catch (e) {
  document.querySelector(".failed").hidden = false; // what the page says too when this script itself does not come
  throw e;
}
