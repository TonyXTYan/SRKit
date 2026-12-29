// Takes these files into a kit, at one commit of the branch labs-shared, and checks that nobody has changed them there.
//
//     node take.mjs CHECKOUT COMMIT      from a clone of TonyXTYan.github.io: writes the files beside this one, and pin.json with the commit
//     node take.mjs --check              fails if a file here is not the one in pin.json, or if the README of the kit opens with other words than its page. The kit's own checks run this, with no clone and no network
//
// So a change to one of them is made on labs-shared, and reaches a kit only when the kit takes it.

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const FILES = ["README.md", "academic-lab.css", "academic.css", "assets.mjs", "base.css", "below.css", "dates.mjs", "docs.css", "docs.js", "docs.mjs", "front.js", "intro.js", "kits.json", "lab.js", "labs.json", "pages.css", "parts.mjs", "popup.js", "site.mjs", "take.mjs"];
const here = dirname(fileURLToPath(import.meta.url));
const sum = (text) => createHash("sha256").update(text).digest("hex");

/** The folder of the kit that these files were taken into. */
const root = () => {
  let at = here;
  while (!existsSync(join(at, "LICENSE")) && dirname(at) !== at) at = dirname(at);
  return at;
};
const text = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");

/** How many theorems a folder of Lean files states, private ones and comments aside. */
export function theorems(folder) {
  if (!existsSync(folder)) return 0;
  return readdirSync(folder, { withFileTypes: true }).reduce((n, it) => {
    if (it.isDirectory()) return n + (it.name.startsWith(".") || ["bridge", "scripts"].includes(it.name) ? 0 : theorems(join(folder, it.name)));
    if (!it.name.endsWith(".lean")) return n;
    const bare = text(join(folder, it.name)).replace(/\/-[\s\S]*?-\//g, "").replace(/--.*/g, "");
    return n + (bare.match(/^\s*(?:@\[[^\]]*\]\s*)*(?:(?:protected|nonrec|noncomputable) )*(?:theorem|lemma)\s/gm)?.length ?? 0);
  }, 0);
}

/** The files here that are not as pin.json has them. kits.json is among them too if it promises more theorems than the kit's own lean/ has. */
export function changed() {
  const { files } = JSON.parse(readFileSync(join(here, "pin.json"), "utf8"));
  const wrong = FILES.filter((name) => files[name] !== sum(readFileSync(join(here, name))));
  const kit = JSON.parse(readFileSync(join(here, "kits.json"), "utf8")).find(({ name }) => new RegExp(`^# ${name}\\b`).test(text(join(root(), "README.md"))));
  const said = kit?.checks?.find(({ what }) => what.endsWith("in Lean"))?.n ?? 0;
  const there = said && theorems(join(root(), "lean"));
  return said > there ? [...wrong, `kits.json: ${said} theorems, and lean/ has ${there}`] : wrong;
}

/** What a kit can do is in kits.json, and its README opens with the same words. The kit whose README does not, or nothing. */
export function astray() {
  const readme = text(join(root(), "README.md")).replace(/\s+/g, " ");
  return JSON.parse(readFileSync(join(here, "kits.json"), "utf8")).find(({ name, can }) => new RegExp(`^# ${name}\\b`).test(readme) && !readme.startsWith(`# ${name} ${can}`))?.name;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [from, commit] = process.argv.slice(2);
  if (from === "--check") {
    const wrong = changed();
    if (wrong.length) {
      console.error(`not as on labs-shared: ${wrong.join(", ")}`);
      process.exit(1);
    }
    const kit = astray();
    if (kit) {
      console.error(`README.md should open with what kits.json says that ${kit} can do`);
      process.exit(1);
    }
  } else if (from && /^[0-9a-f]{40}$/.test(commit ?? "")) {
    const texts = FILES.map((name) => [name, execFileSync("git", ["-C", from, "show", `${commit}:pages/${name}`])]);
    for (const [name, text] of texts) writeFileSync(join(here, name), text);
    writeFileSync(join(here, "pin.json"), `${JSON.stringify({ source: "https://github.com/TonyXTYan/TonyXTYan.github.io", commit, files: Object.fromEntries(texts.map(([name, text]) => [name, sum(text)])) }, null, 1)}\n`);
    console.log(`${texts.length} files from labs-shared ${commit.slice(0, 7)}`);
  } else throw new Error("usage: node take.mjs CHECKOUT COMMIT, with the whole commit, or --check");
}
