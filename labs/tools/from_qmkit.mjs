// The layout of these labs is QMKit's (github.com/TonyXTYan/QMKit, MIT, by the same author). This file says which version it was taken
// from and what was changed, and does it: with a checkout of that commit it writes every file that is QMKit's own once more.
//
//     node labs/tools/from_qmkit.mjs ../QMKit            writes them
//     node labs/tools/from_qmkit.mjs ../QMKit --check    fails if one differs from what this would write
//     node labs/tools/from_qmkit.mjs --sums              fails if one differs from labs/qmkit.json, with no checkout: CI runs this
//
// So a change to one of these files goes in CHANGES here, and never into the file alone. What is not listed is SRKit's.

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const COMMIT = "661d00449a188a16f9f07acab0bb455dffe37a10";
const labs = fileURLToPath(new URL("..", import.meta.url));

const kit = (names) => names.split(" ").map((name) => [`demos/kit/${name}.js`, `kit/${name}.js`]);
/** `[where it is in QMKit, where it is here]`. */
const FILES = [
  ...kit("advanced axes colour controls define draw effects film gathered given known later line mount mp4 panel pictures plain run saving soft sound still style surface thread volume worker zip"),
  ["demos/open.js", "open.js"], ["demos/page.js", "page.js"], ["demos/main.js", "main.js"], ["demos/embed.js", "embed.js"], ["demos/apart.js", "apart.js"], ["demos/style.css", "style.css"],
  ["tools/look.mjs", "tools/look.mjs"], ["tools/ahead.mjs", "tools/ahead.mjs"], ["tools/fresh.mjs", "tools/fresh.mjs"],
  ["tests/js/page.mjs", "tests/page.mjs"],
];
/**
 * What a page needs for the bar over a lab: a link to the lab as it stands, one way back in place of the row of tabs, and the word that the lab is there.
 * QMKit has the same on its branch claude/shared-pages-2026-12-29. Once COMMIT is one that has it, all of LINK goes.
 */
const LINK = {
  advanced: ["/** A frame for a page elsewhere", `/** What \`view\` shows as the part of an address after the ?, for the page of the lab itself: demos/page.js reads it. */
export const asLink = (view) => pairs(view).map(([k, v]) => \`\${k}=\${encodeURIComponent(v)}\`).join("&");
/** A frame for a page elsewhere`],
  page: [
    ['import { mount } from "./kit/mount.js";\n', 'import { asLink } from "./kit/advanced.js";\nimport { read } from "./kit/given.js";\nimport { mount } from "./kit/mount.js";\n'],
    [`  try {
    view = mount(stage, demo, { ...options, params: before });`, `  // A link to a lab as somebody set it up wins over what this tab has kept. The style stays the reader's own.
  const { theme, sound, params, ...linked } = read(demo, globalThis.location?.search ?? "").options;
  const given = Object.keys(params).length > 0 || Object.keys(linked).length > 0;
  try {
    view = mount(stage, demo, { ...options, ...linked, params: given ? params : before });`],
    [`  view.on("frame", () => {
    if (view.params !== kept) store.write(name, (kept = view.params));
  });

  // The row of demos scrolls sideways where it does not fit. Bring this one to its middle.
  const here = document.querySelector('.tabs [aria-current="page"]');
  if (here) {
    const row = here.parentElement;
    row.scrollLeft = here.offsetLeft - (row.clientWidth - here.offsetWidth) / 2;
  }
`, `  let link = given;
  addEventListener("lab-linked", () => (link = true)); // the bar has put a link in the address, where it could not copy it
  view.on("frame", () => {
    if (view.params === kept) return;
    store.write(name, (kept = view.params));
    if (link) history.replaceState(history.state, "", location.pathname); // or a reload would bring back what the link had
    link = false;
  });
  dispatchEvent(new CustomEvent("lab-ready", { detail: { link: () => asLink(view), why: () => demo.unlinked?.(view.params) ?? "" } })); // for the bar over the lab: tools/pages/lab.js
`],
  ],
  given: [
    ["const DEGREE = Math.PI / 180;\n", 'const DEGREE = Math.PI / 180;\nconst TURNS = ["yaw", "pitch"];\n'],
    ["String(v) === String(params[name]))) continue;\n", `String(v) === String(params[name]))) continue;
    if (TURNS.includes(name) && demo.params[name] && !demo.params[name].options) continue; // it turns its picture by settings of its own
`],
  ],
  stand: [
    ['const VOID = ["meta", "link", "input", "br"];', 'const VOID = ["meta", "link", "input", "br", "img"];'],
    ['set("addEventListener", (type, f) => (heard[type] ??= []).push(f));\n', `set("addEventListener", (type, f) => (heard[type] ??= []).push(f));
set("dispatchEvent", (e) => (heard[e.type] ?? []).forEach((f) => f(e)));
set("history", { state: null, replaceState(_, __, to) { [location.pathname, location.search = ""] = to.split(/(?=\\?)/); } });
`],
    ['set("location", { hash:', 'set("location", { pathname: "/", search: "", hash:'],
  ],
};
const name = (path) => `import { NAME } from "${path}";\n`;
/** `[[what QMKit has, what stands here instead], …]` for each file that is not taken as it is. Each has to be there exactly once, or `all`. */
const CHANGES = {
  // Names and addresses of the project, which kit/brand.js has.
  "kit/advanced.js": [
    ['import { DEFAULT, themes } from "./style.js";\n', 'import { DEFAULT, themes } from "./style.js";\nimport { SITE } from "./brand.js";\n'],
    ['const SITE = "https://tonyxtyan.github.io/QMKit/embed/";\n', ""],
    ['    button(copies, "Copy for a TeXCast slide", copy(asSlide));\n', ""], // there is no script for slides yet
    [" With a seed of your own, Automatic is the same on every device: JavaScript and the usual grid.", ""], // there is one backend, and no grid
    ["{ js: \"JavaScript\",", "{ js: \"SRKit\","], // what works a lab out
    LINK.advanced,
  ],
  "kit/film.js": [['import { settle } from "./define.js";\n', `import { settle } from "./define.js";\n${name("./brand.js")}`], ["`qmkit-${demo.name}", "`${NAME}-${demo.name}", "all"]],
  "kit/saving.js": [['import { SPEEDS, form, part } from "./advanced.js";\n', `import { SPEEDS, form, part } from "./advanced.js";\n${name("./brand.js")}`], ["`qmkit-${demo.name}", "`${NAME}-${demo.name}", "all"]],
  "page.js": [...LINK.page, ['import { movable } from "./apart.js";\n', `import { movable } from "./apart.js";\n${name("./kit/brand.js")}`], ["`qmkit-${name}`", "`${NAME}-${name}`", "all"]], // both sites share one store
  "embed.js": [['import { advanced } from "./kit/advanced.js";\n', `import { advanced } from "./kit/advanced.js";\n${name("./kit/brand.js")}`], ["`QMKit, ${demo.name}", "`${NAME}, ${demo.name}"]],
  "kit/given.js": LINK.given,
  "tests/page.mjs": LINK.stand,
  // Another folder.
  "tools/look.mjs": [['"../demos/kit/', '"../kit/', "all"]],
};

const sum = (text) => createHash("sha256").update(text).digest("hex");
export function made(checkout) {
  const at = (path) => execFileSync("git", ["-C", checkout, "show", `${COMMIT}:${path}`], { encoding: "utf8", maxBuffer: 2 ** 26 });
  return FILES.map(([from, to]) => {
    let text = at(from);
    for (const [was, now, all] of CHANGES[to] ?? []) {
      const times = text.split(was).length - 1;
      if (!times || (times > 1 && !all)) throw new Error(`${from} has ${times} of ${JSON.stringify(was)}`);
      text = text.replaceAll(was, () => now);
    }
    return { from, to, text, changed: Object.hasOwn(CHANGES, to) };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [first, more] = process.argv.slice(2);
  const list = join(labs, "qmkit.json");
  const here = (to) => readFileSync(join(labs, to), "utf8");
  let wrong = [];
  if (first === "--sums") {
    const { files } = JSON.parse(readFileSync(list, "utf8"));
    wrong = Object.entries(files).filter(([to, { sha256 }]) => sum(here(to)) !== sha256).map(([to]) => to);
  } else if (first) {
    const all = made(first);
    if (more === "--check") wrong = all.filter(({ to, text }) => here(to) !== text).map(({ to }) => to);
    else {
      for (const { to, text } of all) {
        mkdirSync(dirname(join(labs, to)), { recursive: true });
        writeFileSync(join(labs, to), text);
      }
      writeFileSync(list, `${JSON.stringify({
        source: "https://github.com/TonyXTYan/QMKit", commit: COMMIT, licence: "MIT",
        files: Object.fromEntries(all.map(({ from, to, text, changed }) => [to, { from, changed, sha256: sum(text) }])),
      }, null, 1)}\n`);
      console.log(`${all.length} files from QMKit ${COMMIT.slice(0, 7)}, ${all.filter((f) => f.changed).length} of them changed`);
    }
  } else throw new Error("usage: node labs/tools/from_qmkit.mjs CHECKOUT [--check], or --sums");
  if (wrong.length) {
    console.error(`not what labs/tools/from_qmkit.mjs gives: ${wrong.join(", ")}`);
    process.exit(1);
  }
}
