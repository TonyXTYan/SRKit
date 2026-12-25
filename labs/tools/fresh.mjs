// Ties a built page to the styles and scripts it was built with, so that a browser never mixes them with those of an earlier version.
//
// GitHub Pages lets a browser keep a file for ten minutes, and each file by itself. After an update a page could so arrive with the
// styles or half of the scripts it had before. Here every address of a .css or .js file of the site gains `?v=` and a mark made from what
// all of them hold: when one changes, all have new addresses, and when none does, the browser goes on using what it has.

import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LOCAL = String.raw`(?!\w+:|//|#)[^"?#]+\.(?:css|js)`;
const IN_PAGES = new RegExp(String.raw`(<(?:link|script)\b[^>]*? (?:href|src)="${LOCAL})(?=")`, "g");
const IN_SCRIPTS = /("\.\.?\/[\w./-]+\.js)(?=")/g; // imports, and the address of the worker

/** Marks the scripts and pages in `folder`, and `more` pages elsewhere that use its files. Runs once, on a folder just written. */
export function fresh(folder, more = []) {
  const files = readdirSync(folder, { recursive: true }).map(String).sort();
  const hash = createHash("sha256");
  for (const file of files.filter((f) => /\.(css|js)$/.test(f))) hash.update(file).update("\0").update(readFileSync(join(folder, file))).update("\0");
  const mark = `?v=${hash.digest("hex").slice(0, 10)}`;
  const put = (file, pattern) => writeFileSync(file, readFileSync(file, "utf8").replace(pattern, `$1${mark}`));
  for (const file of files) {
    if (file.endsWith(".js")) put(join(folder, file), IN_SCRIPTS);
    if (file.endsWith(".html")) put(join(folder, file), IN_PAGES);
  }
  for (const file of more) put(file, IN_PAGES);
  return mark;
}
