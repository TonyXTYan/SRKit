// Names every script that a built page will need in its head, so that a browser fetches them all at once. Otherwise it learns of each only
// from the one that imports it, and waits for the network once for every step of the way: six times for a demo.

import { readFileSync } from "node:fs";
import { join } from "node:path/posix";

const STATIC = /^(?:import|export)\b[^"';(]*"(\.\.?\/[^"]+\.js)"/gm; // not `import("./it.js")`, which is for what may never be needed
const SCRIPT = /<script type="module" src="([^":]+\.js)"/g;

/**
 * The text of a page that is going to lie in the folder `at`, whose scripts are in their places already. `also` are scripts that it asks for by itself once
 * it runs, as addresses from the page.
 */
export function ahead(html, at, also = []) {
  const found = new Set();
  const follow = (path) => {
    if (found.has(path)) return;
    found.add(path);
    for (const [, next] of readFileSync(join(at, path), "utf8").matchAll(STATIC)) follow(join(path, "..", next));
  };
  for (const [, src] of html.matchAll(SCRIPT)) follow(src);
  also.forEach(follow);
  return html.replace("</head>", `${[...found].map((path) => `<link rel="modulepreload" href="${path}">\n`).join("")}</head>`);
}
