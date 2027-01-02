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

export const COMMIT = "27e11bec8a49eeb3cd464e12cfff36fd3abed304";
const labs = fileURLToPath(new URL("..", import.meta.url));

const kit = (names) => names.split(" ").map((name) => [`demos/kit/${name}.js`, `kit/${name}.js`]);
/** `[where it is in QMKit, where it is here]`. */
const FILES = [
  ...kit("advanced axes colour controls conventions deck define draw effects film gathered gentle given glow graphics known later line mount mp4 panel pictures plain quality run saving share shift slide soft sound still style surface switches tex thread units volume words worker zip"),
  ["demos/open.js", "open.js"], ["demos/page.js", "page.js"], ["demos/main.js", "main.js"], ["demos/embed.js", "embed.js"], ["demos/apart.js", "apart.js"], ["demos/style.css", "style.css"],
  ["tools/look.mjs", "tools/look.mjs"], ["tools/ahead.mjs", "tools/ahead.mjs"], ["tools/fresh.mjs", "tools/fresh.mjs"], ["tools/script.mjs", "tools/script.mjs"], ["demos/texcast.js", "texcast.js"],
  ["tests/js/page.mjs", "tests/page.mjs"], ["tests/browsers.mjs", "tests/browsers.mjs"], ["tests/slides.mjs", "tests/slides.mjs"],
];
/** The typeface of the numbers and formulas, with its licence: bytes, taken as they are. */
const RAW = ["physics-kits-math.woff2", "GUST-FONT-LICENSE.txt", "README.md"].map((name) => [`demos/fonts/${name}`, `fonts/${name}`]);
/** What makes a lab part of a TeXCast slide is newer than COMMIT, so these files come from a commit of their own. Once COMMIT is one that has it, both lines go. */
export const SLIDES = "46e80df4a8501f0002306b4e34bc2fe0c91fec0f";
const NEWER = ["demos/kit/advanced.js", "demos/kit/deck.js", "demos/kit/given.js", "demos/kit/mount.js", "demos/kit/pictures.js", "demos/kit/slide.js", "demos/kit/words.js", "demos/texcast.js", "tests/slides.mjs"];
const name = (path) => `import { NAME } from "${path}";\n`;
/** What a hand does on the slides here, where it is something else than to turn the picture. */
const HANDS = `  barn: null, // it has the deck's slider, and nothing to take hold of
  diagram: { from: [0.5, 0.5], to: [0.42, 0.6], sets: ["at", "ax"] },
`;
/** `[[what QMKit has, what stands here instead], …]` for each file that is not taken as it is. Each has to be there exactly once, or `all`. */
const CHANGES = {
  // Names and addresses of the project, which kit/brand.js has.
  "kit/advanced.js": [
    ['import { DEFAULT, themes } from "./style.js";\n', 'import { DEFAULT, themes } from "./style.js";\nimport { NAME, SITE } from "./brand.js";\n'],
    ['const SITE = "https://tonyxtyan.github.io/QMKit/embed/";\n', ""],
    ["script=qmkit-demos.js", "script=${NAME}-labs.js"], ["]{qmkit-${", "]{${NAME}-${"], ['{ kit: "qmkit", script: "qmkit-demos.js",', "{ kit: NAME, script: `${NAME}-labs.js`,"],
    [" With a seed of your own, Automatic is the same on every device: JavaScript and the usual grid.", ""], // there is one backend, and no grid
    ["{ js: \"JavaScript\",", "{ js: \"SRKit\","], // what works a lab out
    // `demo.named(params)` has the settings that a link says even where they are as the lab starts with them
    ["(demo.params[name].brings ? demo.params[name].value : value) ?", "(demo.params[name].brings ? demo.params[name].value : value) && !demo.named?.(params).includes(name) ?"],
  ],
  // `waits(params)` of a choice is true while it is there to see and not to press: it stands grey
  // `hand.zoom({ x, y, by, dx, dy }, state, view)`: the wheel with Ctrl, which is also two fingers on a trackpad, and two fingers on a screen that go apart or along together
  "kit/mount.js": [[`    on("pointerleave", () => !this.busy && tell("leave", null));
`, `    on("pointerleave", () => !this.busy && tell("leave", null));
    if (hand.zoom) {
      on("wheel", (e) => {
        if (!e.ctrlKey) return; // without it the wheel is the page's
        e.preventDefault();
        if (tell("zoom", { ...spot(e), by: Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)) }) !== false) view.handled();
      });
      let grown = 1; // Safari on a Mac has events of its own for a trackpad. On a phone they come with the fingers, which count already
      on("gesturestart", (e) => (e.preventDefault(), (grown = 1)));
      on("gesturechange", (e) => {
        e.preventDefault();
        if (this.fingers.size) return;
        if (tell("zoom", { ...spot(e), by: e.scale / grown }) !== false) view.handled();
        grown = e.scale;
      });
      let was = null;
      on("pointermove", (e) => {
        if (!this.fingers.has(e.pointerId)) return;
        this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
        if (this.fingers.size !== 2) return void (was = null);
        const [a, b] = [...this.fingers.values()];
        const is = { ...spot({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 }), apart: Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), 20) };
        if (this.busy) this.letGo(e); // what the first finger had begun
        if (was && tell("zoom", { ...was, by: is.apart / was.apart, dx: is.x - was.x, dy: is.y - was.y }) !== false) view.handled();
        was = is;
      });
      for (const one of ["pointerup", "pointercancel"]) on(one, () => (was = null));
      this.#keeps((e) => e.touches?.length > 1);
    }
`]],
  "kit/controls.js": [
    ["        set.hidden = gone();\n        for (const [input, value] of inputs) input.checked = view.params[name] === value;", "        set.hidden = gone();\n        set.disabled = Boolean(p.waits?.(view.params));\n        for (const [input, value] of inputs) input.checked = view.params[name] === value;"],
  ],
  "style.css": [["button:disabled { opacity: 0.4; cursor: default; }\n", "button:disabled { opacity: 0.4; cursor: default; }\nfieldset:disabled { opacity: 0.4; }\nfieldset:disabled :is(label, input) { cursor: default; }\n"]],
  // `demo.older(params, own)` gives an address from before a lab got other settings to start with the ones that it was made with
  "kit/given.js": [["Object.entries(renamed(demo, params))", "Object.entries(renamed(demo, demo.older?.(params, own) ?? params))"]],
  "kit/film.js": [['import { settle } from "./define.js";\n', `import { settle } from "./define.js";\n${name("./brand.js")}`], ["`qmkit-${demo.name}", "`${NAME}-${demo.name}", "all"]],
  "kit/saving.js": [['import { SPEEDS, form, part } from "./advanced.js";\n', `import { SPEEDS, form, part } from "./advanced.js";\n${name("./brand.js")}`], ["`qmkit-${demo.name}", "`${NAME}-${demo.name}", "all"]],
  "page.js": [
    // no lab here colours by a phase, so the menu needs no choice of a wheel for it
    ['import { turnTo } from "./kit/colour.js";\n', ""],
    ["  globalThis.labWheel = true; // the menu then has a choice of two wheels of phases\n" +
      "  addEventListener(\"physics-kits-wheel\", ({ detail }) => {\n" +
      "    turnTo(detail);\n" +
      "    view.theme = style(); // which draws every picture once more\n" +
      "  });\n", ""],
    ['import { movable, style } from "./apart.js";\n', `import { movable, style } from "./apart.js";\n${name("./kit/brand.js")}`], ["`qmkit-${name}`", "`${NAME}-${name}`", "all"], ['"qmkit-handled"', "`${NAME}-handled`", "all"], ['remembered("QMKit"', 'remembered("SRKit"'], ['keep("QMKit"', 'keep("SRKit"']], // both sites share one store
  "kit/switches.js": [
    ['import { turnTo, wheel } from "./colour.js";\n', ""],
    ['    row("Phase", [["usual", "Usual"], ["safe", "Colour-blind safe"]], wheel, (value) => (turnTo(value), wear())),\n', ""],
  ],
  "texcast.js": [
    ["// QMKit's demos as TeXCast components, qmkit-tunnelling and so on. In a slide:", "// The labs as TeXCast components, by the name of the kit and the lab. In a slide, as QMKit has it:"],
    ['import { demos } from "./all.js";\n', `import { demos } from "./all.js";\n${name("./kit/brand.js")}`], ["component(`qmkit-${", "component(`${NAME}-${"],
  ],
  "kit/slide.js": [["const params = settle(demo, given);", "const params = settle(demo, demo.older?.(given, { time: 0 }) ?? given);"]], // as in kit/given.js, and the same at every step of a slide, whether it has a time or not
  "kit/share.js": [['const KIT = "QMKit";\n', 'const KIT = "SRKit";\n']],
  "embed.js": [['import { advanced } from "./kit/advanced.js";\n', `import { advanced } from "./kit/advanced.js";\n${name("./kit/brand.js")}`], ["`QMKit, ${demo.name}", "`${NAME}, ${demo.name}"]],
  // Another folder.
  "tests/browsers.mjs": [
    ['"/QMKit/", LAB = (name) => `demo/', '"/SRKit/", LAB = (name) => `lab/'], ['["bloch", "bloch", "hofstadter"]', '["hail", "twins", "twins"]'],
    ['"../demos/all.js"', '"../all.js"'], ["node tests/browsers.mjs", "node labs/tests/browsers.mjs", "all"],
    // and what these labs have of their own
    ['import { reach } from "../tools/pages/reach.mjs";\n', 'import { reach } from "../tools/pages/reach.mjs";\nimport { own } from "./own-browsers.mjs";\n'],
    ["  // Another system of units,", "  await own({ visit, drawn, button, stage, until, wait, names, lab: LAB, shots, screen });\n  // Another system of units,"],
  ],
  "tests/slides.mjs": [
    ['"../demos/all.js"', '"../all.js"'], ["node tests/slides.mjs", "node labs/tests/slides.mjs", "all"],
    ["  bell: { from: [0.131, 0.096], to: [0.21, 0.2], sets: [\"a\"] },\n", HANDS],
  ],
  "tools/look.mjs": [['"../demos/kit/', '"../kit/', "all"]],
};

const sum = (text) => createHash("sha256").update(text).digest("hex");
export function made(checkout) {
  const at = (path, encoding = "utf8") => execFileSync("git", ["-C", checkout, "show", `${NEWER.includes(path) ? SLIDES : COMMIT}:${path}`], { encoding, maxBuffer: 2 ** 26 });
  return [...RAW.map(([from, to]) => ({ from, to, text: at(from, "buffer"), changed: false })), ...FILES.map(([from, to]) => {
    let text = at(from);
    for (const [was, now, all] of CHANGES[to] ?? []) {
      const times = text.split(was).length - 1;
      if (!times || (times > 1 && !all)) throw new Error(`${from} has ${times} of ${JSON.stringify(was)}`);
      text = text.replaceAll(was, () => now);
    }
    return { from, to, text, changed: Object.hasOwn(CHANGES, to) };
  })];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [first, more] = process.argv.slice(2);
  const list = join(labs, "qmkit.json");
  const here = (to) => readFileSync(join(labs, to));
  let wrong = [];
  if (first === "--sums") {
    const { files } = JSON.parse(readFileSync(list, "utf8"));
    wrong = Object.entries(files).filter(([to, { sha256 }]) => sum(here(to)) !== sha256).map(([to]) => to);
  } else if (first) {
    const all = made(first);
    if (more === "--check") wrong = all.filter(({ to, text }) => !here(to).equals(Buffer.from(text))).map(({ to }) => to);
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
