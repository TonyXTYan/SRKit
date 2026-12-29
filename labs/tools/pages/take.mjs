// Takes these files into a kit, at one commit of the branch labs-shared, and checks that nobody has changed them there.
//
//     node take.mjs CHECKOUT COMMIT      from a clone of TonyXTYan.github.io: writes the files beside this one, and pin.json with the commit
//     node take.mjs --check              fails if a file here is not the one in pin.json, or if the README of the kit opens with other words than its page. The kit's own checks run this, with no clone and no network
//
// So a change to one of them is made on labs-shared, and reaches a kit only when the kit takes it.

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const FILES = ["README.md", "assets.mjs", "base.css", "below.css", "front.js", "intro.js", "kits.json", "lab.js", "labs.json", "pages.css", "parts.mjs", "popup.js", "site.mjs", "take.mjs"];
const here = dirname(fileURLToPath(import.meta.url));
const sum = (text) => createHash("sha256").update(text).digest("hex");

/** The files here that are not as pin.json has them. */
export function changed() {
  const { files } = JSON.parse(readFileSync(join(here, "pin.json"), "utf8"));
  return FILES.filter((name) => files[name] !== sum(readFileSync(join(here, name))));
}

/** What a kit can do is in kits.json, and its README opens with the same words. The kit whose README does not, or nothing. */
export function astray() {
  let at = here;
  while (!existsSync(join(at, "LICENSE")) && dirname(at) !== at) at = dirname(at);
  const readme = existsSync(join(at, "README.md")) ? readFileSync(join(at, "README.md"), "utf8").replace(/\s+/g, " ") : "";
  return JSON.parse(readFileSync(join(here, "kits.json"), "utf8")).find(({ name, can }) => readme.startsWith(`# ${name} `) && !readme.startsWith(`# ${name} ${can}`))?.name;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [from, commit] = process.argv.slice(2);
  if (from === "--check") {
    const wrong = changed();
    if (wrong.length) {
      console.error(`changed here and not on labs-shared: ${wrong.join(", ")}`);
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
