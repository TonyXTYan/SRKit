// Writes every lab, with SRKit in it, as one plain script: for a TeXCast deck, or any page that cannot load modules. tools/build_labs.sh puts it on the site as lab/srkit-labs.js.
//
//     node labs/tools/slides.mjs TO.js               needs dist/srkit.js from tools/build_js.py
//     node labs/tools/slides.mjs --slide barn TO/    writes the slide that a lab comes with, TO/barn.tex, and the script with that lab alone, TO/srkit-barn.js. --slide all does every one

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LATER, OPEN, THREAD, script } from "./script.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const text = (path) => readFileSync(resolve(root, path), "utf8");
export const made = () => script("labs/slides.js", "SRKitLabs", "SRKit's labs as one plain script: window.SRKitLabs, and TeXCast components on a TeXCast deck.", {
  root, by: "labs/tools/slides.mjs", licence: text("LICENSE"), also: ["labs/kit/worker.js"],
  swap: { "labs/kit/thread.js": THREAD, "labs/kit/later.js": LATER, "labs/open.js": OPEN, "labs/srkit.js": `${text("dist/srkit.js")}\nexport default globalThis.SRKit;\n` },
});
/** One lab as a script by itself, which a deck of one lab loads sooner. */
export const alone = (name) => script("labs/alone.js", "SRKitSlide", `SRKit's lab "${name}" as one plain script, for a TeXCast deck: the component srkit-${name}.`, {
  root, by: "labs/tools/slides.mjs", licence: text("LICENSE"), also: ["labs/kit/worker.js"],
  swap: {
    "labs/alone.js": `import lab from "./${name}.js";\nimport { know } from "./kit/known.js";\nimport { component } from "./kit/slide.js";\nknow(lab);\nif (typeof globalThis.TeXCast?.component === "function") TeXCast.component("srkit-${name}", component(lab));\n`,
    "labs/open.js": `import lab from "./${name}.js";\nexport const open = async () => lab;`,
    "labs/kit/thread.js": THREAD, "labs/kit/later.js": LATER, "labs/srkit.js": `${text("dist/srkit.js")}\nexport default globalThis.SRKit;\n`,
  },
});
async function ready(name, to) {
  const [{ demos }, { placed }, { deckOf, slideOf }] = await Promise.all(["all", "kit/slide", "kit/deck"].map((file) => import(`../${file}.js`)));
  const some = demos.filter((lab) => lab.slide && (name === "all" || lab.name === name));
  if (!some.length || !to) throw new Error(`say which lab and where to: --slide barn TO/. Those with a slide are ${demos.filter((lab) => lab.slide).map((lab) => lab.name).join(", ")}`);
  mkdirSync(resolve(to), { recursive: true });
  for (const lab of some) {
    const file = `srkit-${lab.name}.js`;
    const it = alone(lab.name);
    writeFileSync(resolve(to, file), it);
    writeFileSync(resolve(to, `${lab.name}.tex`), deckOf(slideOf(lab, { kit: "srkit", script: file, placed: placed(lab) }), { kit: "SRKit", title: lab.title }));
    console.log(`${lab.name}.tex, ${file}: ${(it.length / 1024).toFixed(0)} KB`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [what, ...more] = process.argv.slice(2);
  if (!what) throw new Error("usage: node labs/tools/slides.mjs TO.js, or --slide NAME TO/");
  if (what === "--slide") await ready(...more);
  else writeFileSync(resolve(what), made());
}
