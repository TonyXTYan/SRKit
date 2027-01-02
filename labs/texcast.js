// The labs as TeXCast components, by the name of the kit and the lab. In a slide, as QMKit has it:
//
//   \Component[in=figure,align=center,script=qmkit-demos.js,width=100,height=56,
//     params={energy=4.5,height=6,time=0.2},at={2}{time=0.6,duration=5}]{qmkit-tunnelling}
//
// The params are the demo's own settings and a few that every demo has (OWN in kit/given.js). TeXCast moves them between steps, draws the demo
// live in the player, and asks for the same picture as SVG for the PDF, which needs no browser. How is in kit/slide.js.

import { demos } from "./all.js";
import { NAME } from "./kit/brand.js";
import { component } from "./kit/slide.js";

export { component };

/** Registers every demo with a TeXCast, the one on the page unless another is given. */
export function register(texcast = globalThis.TeXCast) {
  for (const demo of demos) texcast.component(`${NAME}-${demo.name}`, component(demo));
}

