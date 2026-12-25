// Holds the page against the two kits as they are live: every lab that a kit has is on the page under the kit's own name and line, the page
// has none besides, and every link goes somewhere, its #part included.
//
//     node tools/check.mjs                     against https://tonyxtyan.github.io/
//     node tools/check.mjs --at /tmp/www       against folders SRKit/, GRKit/ and so on built at home. Links elsewhere are left out then

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const LIVE = "https://tonyxtyan.github.io/";
const at = process.argv.indexOf("--at");
const home = at > 0 ? process.argv[at + 1] : null;
const kept = new Map();
/** What is at an address, or null. Undefined if it is not to be asked for. */
function get(url) {
  if (!kept.has(url)) kept.set(url, (async () => {
    if (home) return url.startsWith(LIVE) ? readFile(`${home}/${url.slice(LIVE.length)}${url.endsWith("/") ? "index.html" : ""}`, "utf8").catch(() => null) : undefined;
    const answer = await fetch(url).catch(() => null);
    return answer?.ok ? answer.text() : null;
  })());
  return kept.get(url);
}
const plain = (html) => html.replace(/<[^>]*>/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const wrong = [];

const page = await readFile(fileURLToPath(new URL("../relativity/index.html", import.meta.url)), "utf8");
const body = page.replace(/<!--[\s\S]*?-->/g, "");
for (const kit of ["SRKit", "GRKit"]) {
  const front = await get(`${LIVE}${kit}/`);
  if (!front) {
    wrong.push(`${kit}'s front page did not come`);
    continue;
  }
  const theirs = new Map([...front.matchAll(/<li><a (?:class="card" )?href="lab\/([\w-]+)\/">([\s\S]*?)<\/a><\/li>/g)].map(([, name, words]) => [name, plain(words)]));
  const ours = new Map([...body.matchAll(new RegExp(`<li><a href="${LIVE}${kit}/lab/([\\w-]+)/">([\\s\\S]*?)</a></li>`, "g"))].map(([, name, words]) => [name, plain(words)]));
  for (const [name, words] of theirs) {
    if (!ours.has(name)) wrong.push(`${kit} has a lab "${name}" that is not on the page: ${words}`);
    else if (ours.get(name) !== words) wrong.push(`${kit}'s "${name}" reads otherwise there: ${words}`);
  }
  for (const name of ours.keys()) if (!theirs.has(name)) wrong.push(`${kit} has no lab "${name}"`);
  console.log(`${kit}: ${theirs.size} labs there, ${ours.size} here`);
}
let asked = 0;
const links = new Set([...body.matchAll(/(?:href|data-picture|content)="(https:[^"]+)"/g)].map(([, url]) => url).filter((url) => !url.startsWith(`${LIVE}relativity/`)));
for (const url of links) {
  const [file, part] = url.split("#");
  const text = await get(file);
  if (text === undefined) continue;
  asked++;
  if (text === null) wrong.push(`nothing at ${file}`);
  else if (part && !file.startsWith("https://github.com/") && !text.includes(`id="${part}"`)) wrong.push(`no part "${part}" in ${file}`);
}
console.log(`${asked} of ${links.size} links tried`);
wrong.forEach((it) => console.error(`WRONG: ${it}`));
process.exitCode = wrong.length ? 1 : 0;
