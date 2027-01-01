// The entry of srkit-labs.js, which tools/slides.mjs makes: everything in index.js as window.SRKitLabs, and on a TeXCast deck every lab registered as a component.

import { component, register } from "./texcast.js";

export { component, register };
export * from "./index.js";
if (typeof globalThis.TeXCast?.component === "function") register();
