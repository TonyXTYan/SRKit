// Writes the pages of the labs from labs/all.js: OUT/lab/<name>/ for each lab, OUT/lab/<name>/explained/ for what explains it, OUT/embed/<name>/ the same by itself for a frame on another
// page, and the grid of them into the front page, which is site/index.html. No lab is named here. After QMKit's tools/pages.mjs.
//
//     node labs/tools/pages.mjs OUT       tools/build_labs.sh runs it, after copying the scripts

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { demos } from "../all.js";
import { STORY, defaults } from "../kit/define.js";
import { still } from "../kit/still.js";
import { themes } from "../kit/style.js";
import { html, plain } from "../kit/tex.js";
import { ahead } from "./ahead.mjs";
import { fresh } from "./fresh.mjs";
import { asked, circle, fonts, sheet } from "./look.mjs";
import { abstract, bar, barScript, checks, cited, css as shared, dress, dressed, finder, foot, intro, list, listScript, look, offline, proved, readMore, related, worker } from "./pages/parts.mjs";
import { take } from "./pages/assets.mjs";
import { explained, explainedBar } from "./pages/explained.mjs";
import { changes, version } from "./pages/dates.mjs";
import { proofs } from "./proofs.mjs";

const labs = fileURLToPath(new URL("..", import.meta.url));
const safe = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const lineOf = (demo) => plain(demo.line || demo.words.find((w) => w !== STORY) || demo.title);

const names = demos.map((d) => d.name);
const find = (name) => demos.find((d) => d.name === name);
const CODE = ["https://github.com/TonyXTYan/SRKit", "Code"];

const FAILED = `onerror="document.querySelector('.failed').hidden = false"`;
const failed = (title) => `<p class="use failed" role="alert" hidden>${safe(title)} did not load. It needs WebAssembly. Reload the page to try again.</p>`;

/** Where to read more about a lab: its part of the documentation, and what Lean has proved. */
export const reading = (demo, up = "../../") => ({
  docs: { to: `${up}docs/labs.html#${demo.name}`, words: demo.title, all: [`${up}docs/index.html`, "All of SRKit's documentation"] },
  proofs: ["https://github.com/TonyXTYan/SRKit/blob/main/lean/README.md", "What is proved for SRKit, and how it is used"],
  lean: proved(new URL("../../lean/SRKitChecks/", import.meta.url), "https://github.com/TonyXTYan/SRKit/blob/main/lean/SRKitChecks/", proofs[demo.name]),
  links: [[`${up}docs/labs.html#use-one`, "Put this lab in your own page or slides"]],
  cite: cited("SRKit", demo.title, version(join(labs, ".."))),
});

/** The page of one lab. Everything but its picture and panel is here already, so main.js only has to start it. */
export const page = (demo) => `<!DOCTYPE html>
<html lang="en" ${dress("SRKit")}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safe(demo.title)} · SRKit labs</title>
<meta name="description" content="${safe(lineOf(demo))}">
${dressed()}
${fonts()}
<link rel="stylesheet" href="../style.css">
</head>
<body data-demo="${demo.name}">

<a class="skip" href="#demo">Skip to the lab</a>
${bar({ kit: "SRKit", home: "../../", read: { ...reading(demo), explained: true }, look })}

<main id="demo" tabindex="-1">
<section class="demo"></section>
${failed(demo.title)}
${readMore({ ...reading(demo), explained: true })}
</main>
${related({ kit: "SRKit", name: demo.name, card: (name) => card(find(name), "../../") })}
${foot({ kit: "SRKit", links: [["../../docs/index.html", "Documentation"], CODE] })}
<noscript><p class="top">${safe(demo.title)}: ${safe(lineOf(demo))} It is worked out in your browser, so it needs JavaScript.</p></noscript>

${barScript()}
${offline("../../")}
<script type="module" src="../main.js" ${FAILED}></script>
</body>
</html>
`;

/** The page that explains a lab, lab/<name>/explained/: what the lab declares about itself, and no script of its own. */
export const explanation = (demo) => `<!DOCTYPE html>
<html lang="en" ${dress("SRKit")}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safe(demo.title)}, explained · SRKit labs</title>
<meta name="description" content="${safe(`What ${demo.title} shows, how it is worked out, and what it leaves out.`)}">
${dressed()}
${fonts()}
<link rel="stylesheet" href="../../style.css">
</head>
<body>

<a class="skip" href="#explained">Skip to the words</a>
${explainedBar({ title: demo.title, read: reading(demo, "../../../"), look })}

${explained({ demo, start: defaults(demo), line: safe(lineOf(demo)), html, read: reading(demo, "../../../") })}
${foot({ kit: "SRKit", links: [["../../../docs/index.html", "Documentation"], CODE] })}
${offline("../../../")}
</body>
</html>
`;

/** A lab by itself, for a frame on another page. embed.js starts it as the address says, and it asks nothing of any other site. */
export const embed = (demo, at = "../../lab/") => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safe(demo.title)} · SRKit</title>
<meta name="description" content="${safe(lineOf(demo))}">
<meta name="robots" content="noindex">
<link rel="stylesheet" href="${at}style.css">
${asked}
</head>
<body class="embed" data-demo="${demo.name}">
${failed(demo.title)}
<main></main>
<footer><a href="${at}${demo.name}/" target="_blank" rel="noopener">${safe(demo.title)}, in SRKit</a>${circle}</footer>
<noscript><p>${safe(demo.title)}: ${safe(lineOf(demo))} It is worked out in your browser, so it needs JavaScript.</p></noscript>
<script type="module" src="${at}embed.js" ${FAILED}></script>
</body>
</html>
`;

/** A card of the grid. Its picture is a still from the build, and front.js puts the lab itself over it, small and running, while it shows. */
const card = (d, up = "") => `<a class="card" href="${up}lab/${d.name}/"><span class="picture" data-lab="${d.name}">${["dark", "light"].map((theme) => `<img class="when-${theme}" src="${up}lab/stills/${d.name}-${theme}.svg" width="480" height="300" alt="" loading="lazy" decoding="async">`).join("")}</span>
<h3>${safe(d.title)}</h3><p>${safe(lineOf(d))}</p></a>`;
/** When each lab was last changed, by the history of its own file. */
const dates = changes({ root: join(labs, ".."), files: Object.fromEntries(names.map((name) => [name, [`labs/${name}.js`]])) });
/** What goes in the front page, by the marks that it has for it: `<!-- labs: grid -->` and so on. */
export const FRONT = {
  head: () => `${dressed()}\n${fonts()}\n<link rel="stylesheet" href="lab/style.css">`,
  abstract: () => safe(abstract("SRKit", demos.length)),
  checks: () => checks("SRKit"),
  finder: () => finder({ kit: "SRKit", names, links: [["#library", "The library"], ["docs/index.html", "Documentation"]], look, dates }),
  // The scene itself runs over the film, small and live: film.js. Without scripts the recording has its own controls.
  intro: () => intro({
    film: "media/intro-960.mp4", still: "media/intro-960.webp", more: { to: "media/intro.html", words: "Play with it", at: true },
    label: "Two clocks to a neutron star, without sound. Two ships carry light clocks past each other. One then speeds up and slows down at one g on its way to SGR 1806−20, while the clocks of the Earth, the ship and the other ship are compared. It stops beside the neutron star, and in the live picture it goes on into an elliptical orbit.",
  }).replace('<figure id="intro">', '<figure id="intro" data-live="media/intro.html">').replace(/<video muted.*?<\/video>/s, (video) => `<div class="screen">${video.replace("muted", "controls muted")}</div>`),
  grid: () => list({ kit: "SRKit", names, card: (name) => card(find(name)), dates }),
  foot: () => `${listScript()}\n<script>\n${readFileSync(new URL("film.js", import.meta.url), "utf8").trim()}\n</script>\n${foot({ kit: "SRKit", links: [["#library", "The library"], ["docs/index.html", "Documentation"], CODE], keep: true })}\n${offline()}`,
};
/** What the front page takes from the branch assets-only: the film beside the name, with a small copy of it for the page, and what its transcript leads to.
 *  The Navigator's card has a picture of its map there. The three clips further down keep the addresses that they have always had, in clips/. */
export const FILMS = ["intro-960.mp4", "intro-960.webp", "intro.html", "intro.mp4", "intro.pdf", "intro.png", "transcript.html", "licences.txt", "navigator.webp"].map((name) => [`media/${name}`])
  .concat(["sr-sky-one-gravity", "sr-twins-simultaneity", "sr-cube-terrell"].flatMap((name) => ["mp4", "webp"].map((end) => [`media/${name}.${end}`, `clips/${name}.${end}`])));
export function front(html) {
  const text = html.replace(/<!-- labs: (\w+) -->/g, (_, what) => {
    if (!FRONT[what]) throw new Error(`site/index.html asks for "${what}", which labs/tools/pages.mjs does not have`);
    return FRONT[what]();
  });
  return text;
}

export function write(out) {
  const put = (file, text) => {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    writeFileSync(join(out, file), text);
  };
  put("lab/style.css", `${sheet(join(labs, "style.css"))}\n${shared()}`);
  put("sw.js", worker());
  put("index.html", front(readFileSync(join(labs, "../site/index.html"), "utf8")));
  take({ root: join(labs, ".."), files: FILMS, out });
  put("lab/index.html", `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>SRKit labs</title><link rel="canonical" href="../#labs"><meta http-equiv="refresh" content="0;url=../#labs"></head>
<body><p>The labs are on <a href="../#labs">the front page</a>.</p></body>
</html>
`);
  for (const demo of demos) {
    put(`lab/${demo.name}/index.html`, ahead(page(demo), join(out, "lab", demo.name), [`../${demo.name}.js`]));
    put(`lab/${demo.name}/explained/index.html`, explanation(demo));
    put(`embed/${demo.name}/index.html`, ahead(embed(demo), join(out, "embed", demo.name), [`../../lab/${demo.name}.js`]));
    for (const theme of Object.keys(themes)) put(`lab/stills/${demo.name}-${theme}.svg`, still(demo, { params: demo.thumb.params, theme, width: 480, height: 300 }));
  }
  fresh(join(out, "lab"), [join(out, "index.html"), ...demos.map(({ name }) => join(out, "embed", name, "index.html"))]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error("usage: node labs/tools/pages.mjs OUT");
  write(process.argv[2]);
}
