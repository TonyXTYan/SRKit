// Writes the pages of the labs from labs/all.js: OUT/lab/<name>/ for each lab, OUT/embed/<name>/ the same by itself for a frame on another
// page, and the grid of them into the front page, which is site/index.html. No lab is named here. After QMKit's tools/pages.mjs.
//
//     node labs/tools/pages.mjs OUT       tools/build_labs.sh runs it, after copying the scripts

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { demos } from "../all.js";
import { STORY } from "../kit/define.js";
import { still } from "../kit/still.js";
import { themes } from "../kit/style.js";
import { shift } from "../parts/doppler.js";
import { ahead } from "./ahead.mjs";
import { fresh } from "./fresh.mjs";
import { asked, button, dressed, fonts, sheet } from "./look.mjs";

const labs = fileURLToPath(new URL("..", import.meta.url));
const safe = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const lineOf = (demo) => demo.line || demo.words.find((w) => w !== STORY) || demo.title;

/** The parts of the grid: `about` of a lab or else its `kind`, then the heading and the sentence over it. */
export const KINDS = {
  educational: ["Labs", "Change a speed, drag a star, and watch what clocks, rulers and light do about it."],
  gravity: ["Gravity, added on", "A correction on top of special relativity, not general relativity: space stays flat, and gravity is a force with its first terms in 1/c². Each lab says how far that can be trusted, nearly all with the exact answer beside it."],
  games: ["Games", "Light is slow in here. Play against that."],
  research: ["Research", ""],
  utilities: ["Utilities", ""],
};
export const parts = (all = demos) => Object.entries(KINDS).map(([kind, [heading, words]]) => [kind, heading, words, all.filter((d) => (d.about ?? d.kind) === kind)]).filter(([, , , its]) => its.length);

const FAILED = `onerror="document.querySelector('.failed').hidden = false"`;
const failed = (title) => `<p class="use failed" role="alert" hidden>${safe(title)} did not load. It needs WebAssembly. Reload the page to try again.</p>`;

/** The page of one lab. Everything but its picture and panel is here already, so main.js only has to start it. */
export const page = (demo) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safe(demo.title)} · SRKit labs</title>
<meta name="description" content="${safe(lineOf(demo))}">
${dressed}
${fonts()}
<link rel="stylesheet" href="../style.css">
</head>
<body data-demo="${demo.name}">

<a class="skip" href="#demo">Skip to the lab</a>
<div class="head">
<nav class="tabs" aria-label="Labs">
<a class="all" href="../../showcase/#catalogue">All labs</a>
${parts().flatMap(([, , , its]) => its).map((d) => `<a href="../${d.name}/"${d === demo ? ' aria-current="page"' : ""}>${safe(d.tab ?? d.title)}</a>`).join("\n")}
</nav>
${button}
</div>

<main id="demo" tabindex="-1">
<section class="demo"></section>
${failed(demo.title)}
<p class="use">Read how it works in the documentation: <a href="../../docs/labs.html#${demo.name}">${safe(demo.title)}</a><br>
<a href="../../docs/labs.html#use-one">Put this lab in your own page or slides</a></p>
<section class="notes">
<h2>What is computed, and what is drawn</h2>
<div class="columns">
${demo.notes.map(([title, text]) => `<div><h3>${safe(title)}</h3><p>${safe(text)}</p></div>`).join("\n")}
</div>
</section>
</main>
<noscript><p class="top">${safe(demo.title)}: ${safe(lineOf(demo))} It is worked out in your browser, so it needs JavaScript.</p></noscript>

<script type="module" src="../main.js" ${FAILED}></script>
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
<footer><a href="${at}${demo.name}/" target="_blank" rel="noopener">${safe(demo.title)}, in SRKit</a></footer>
<noscript><p>${safe(demo.title)}: ${safe(lineOf(demo))} It is worked out in your browser, so it needs JavaScript.</p></noscript>
<script type="module" src="${at}embed.js" ${FAILED}></script>
</body>
</html>
`;

/** A card of the grid. Its picture is a still from the build, and front.js puts the lab itself over it, small and running, while it shows. */
const card = (d, at = "", featured = false) => `<li><a class="card" href="${at}lab/${d.name}/"${featured?` aria-label="${safe(d.title)}" aria-describedby="featured-${d.name}"`:""}><span class="picture" data-lab="${d.name}">${["dark", "light"].map((theme) => `<img class="when-${theme}" src="${at}lab/stills/${d.name}-${theme}.svg" width="480" height="300" alt="" loading="lazy" decoding="async">`).join("")}</span>
<h3>${safe(d.title)}</h3><p${featured?` class="compact-description" id="featured-${d.name}"`:""}>${safe(lineOf(d))}</p></a></li>`;
/** What goes in the front page, by the marks that it has for it: `<!-- labs: grid -->` and so on. */
export const FRONT = {
  head: (at = "") => `${dressed}\n${fonts()}\n<link rel="stylesheet" href="${at}lab/style.css">`,
  count: () => String(demos.length),
  gravity: () => String(demos.filter((d) => d.about === "gravity").length),
  button: () => button,
  colours: () => {
    const steps = Array.from({ length: 9 }, (_, i) => `${shift(2 ** (i / 2 - 2), themes.dark)}`);
    return `<span class="shift" role="img" aria-label="A strip of colour from red through grey to blue" style="background: linear-gradient(to right, ${steps.join(", ")})"></span>`;
  },
  kinds: () => parts().map(([kind, heading, , its]) => `<a href="#${kind === "educational" ? "labs" : kind}">${safe(heading.split(",")[0])} <span>${its.length}</span></a>`).join("\n"),
  featured: (at = "") => `<ul class="compact-grid">${["train","clock","twins"].map(name=>card(demos.find(d=>d.name===name),at,true)).join("\n")}</ul>`,
  grid: (at = "") => parts().map(([kind, heading, words, its]) => `<section id="${kind === "educational" ? "labs" : kind}">
<h2>${safe(heading)}</h2>
<p>${safe(words)}</p>
<ul class="grid">
${its.map(d=>card(d,at)).join("\n")}
</ul>
</section>`).join("\n"),
};
export function front(html, at = "") {
  const text = html.replace(/<!-- labs: (\w+) -->/g, (_, what) => {
    if (!FRONT[what]) throw new Error(`site/index.html asks for "${what}", which labs/tools/pages.mjs does not have`);
    return FRONT[what](at);
  });
  return text;
}

export function write(out) {
  const put = (file, text) => {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    writeFileSync(join(out, file), text);
  };
  put("lab/style.css", sheet(join(labs, "style.css")));
  put("index.html", front(readFileSync(join(labs, "../site/index.html"), "utf8")));
  put("showcase/index.html", front(readFileSync(join(labs, "../site/showcase.html"), "utf8"), "../"));
  put("library/index.html", front(readFileSync(join(labs, "../site/library.html"), "utf8"), "../"));
  put("lab/index.html", `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>SRKit labs</title><link rel="canonical" href="../showcase/"><script>const next=new URL("../showcase/",location.href);next.search=location.search;next.hash=location.hash||"catalogue";location.replace(next);</script><meta http-equiv="refresh" content="0;url=../showcase/#catalogue"></head>
<body><p>The labs are on <a href="../showcase/#catalogue">the showcase</a>.</p></body>
</html>
`);
  for (const demo of demos) {
    put(`lab/${demo.name}/index.html`, ahead(page(demo), join(out, "lab", demo.name), [`../${demo.name}.js`]));
    put(`embed/${demo.name}/index.html`, ahead(embed(demo), join(out, "embed", demo.name), [`../../lab/${demo.name}.js`]));
    for (const theme of Object.keys(themes)) put(`lab/stills/${demo.name}-${theme}.svg`, still(demo, { params: demo.thumb.params, theme, width: 480, height: 300 }));
  }
  fresh(join(out, "lab"), [join(out, "index.html"), join(out, "showcase/index.html"), join(out, "library/index.html"), ...demos.map(({ name }) => join(out, "embed", name, "index.html"))]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error("usage: node labs/tools/pages.mjs OUT");
  write(process.argv[2]);
}
