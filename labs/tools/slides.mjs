// Writes every lab, with SRKit in it, as one plain script: for a TeXCast deck, or any page that cannot load modules. tools/build_labs.sh puts it on the site as lab/srkit-labs.js.
//
//     node labs/tools/slides.mjs TO.js        needs dist/srkit.js from tools/build_js.py

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LATER, OPEN, THREAD, script } from "./script.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const text = (path) => readFileSync(resolve(root, path), "utf8");
export const made = () => script("labs/slides.js", "SRKitLabs", "SRKit's labs as one plain script: window.SRKitLabs, and TeXCast components on a TeXCast deck.", {
  root, by: "labs/tools/slides.mjs", licence: text("LICENSE"), also: ["labs/kit/worker.js"],
  swap: { "labs/kit/thread.js": THREAD, "labs/kit/later.js": LATER, "labs/open.js": OPEN, "labs/srkit.js": `${text("dist/srkit.js")}\nexport default globalThis.SRKit;\n` },
});

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error("usage: node labs/tools/slides.mjs TO.js");
  writeFileSync(resolve(process.argv[2]), made());
}
