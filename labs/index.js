// Everything a project needs to use the labs: docs/labs.md says how.

import { demos, find } from "./all.js";
import { film as filmOf } from "./kit/film.js";
import { mount as mountDemo } from "./kit/mount.js";
import { Run } from "./kit/run.js";
import { still as stillOf } from "./kit/still.js";

/** A lab by its name, or one of your own as `define` gives it. */
const pick = (it) => {
  const demo = typeof it === "string" ? find(it) : it;
  if (!demo) throw new RangeError(`no lab called "${it}": there are ${demos.map((d) => d.name).join(", ")}`);
  return demo;
};
export const mount = (element, demo, options) => mountDemo(element, pick(demo), options);
export const still = (demo, options) => stillOf(pick(demo), options);
export const film = (demo, options) => filmOf(pick(demo), options);
export const run = (demo, params, options) => new Run(pick(demo), params, options);

export { STORY, choice, define, range } from "./kit/define.js";
export { canvas } from "./kit/pictures.js";
export { controls } from "./kit/controls.js";
export { panel } from "./kit/panel.js";
export { default as SRKit } from "./srkit.js";
export { demos };
