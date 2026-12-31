// Ties a built page to the styles and scripts it was built with, so that a browser never mixes them with those of an earlier version.
//
// GitHub Pages lets a browser keep a file for ten minutes, and each file by itself. After an update a page could so arrive with the
// styles or half of the scripts it had before. Here every address of a style or a script of the site gains `?v=` and a mark made from what
// all of them hold: when one changes, all have new addresses, and when none does, the browser goes on using what it has. worker.js goes by the same marks.

import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LOCAL = String.raw`(?!\w+:|//|#)[^"?#]+\.(?:css|m?js)`;
const IN_PAGES = new RegExp(String.raw`(<(?:link|script)\b[^>]*? (?:href|src)="${LOCAL})(?=")`, "g");
const IN_SCRIPTS = /(["']\.\.?\/[\w./-]+\.m?js)(?=["'])/g; // imports, and the address of a worker

/** Marks the scripts and pages in `folder` for which `only` holds, by their way from it, and `more` pages elsewhere that use its files. Runs once, on a folder just written. */
export function fresh(folder, more = [], only = () => true) {
  const files = readdirSync(folder, { recursive: true }).map((file) => String(file).replaceAll("\\", "/")).filter(only).sort();
  const hash = createHash("sha256");
  // A module or a table that a script fetches has no mark of its own, so the script gets a new one with it.
  for (const file of files.filter((f) => /\.(css|m?js|wasm|json|bin)$/.test(f))) hash.update(file).update("\0").update(readFileSync(join(folder, file))).update("\0");
  const mark = `?v=${hash.digest("hex").slice(0, 10)}`;
  const put = (file, change) => writeFileSync(file, change(readFileSync(file, "utf8")));
  const script = (text) => text.replace(IN_SCRIPTS, `$1${mark}`);
  const page = (text) => text.replace(IN_PAGES, `$1${mark}`).replace(/(<script\b[^>]*>)([\s\S]*?)(?=<\/script\b[^>]*>)/gi, (_, tag, its) => tag + script(its));
  for (const file of files) {
    if (/\.m?js$/.test(file)) put(join(folder, file), script);
    if (file.endsWith(".html")) put(join(folder, file), page);
  }
  for (const file of more) put(file, page);
  return mark;
}
