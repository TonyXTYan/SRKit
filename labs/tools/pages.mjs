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
<a class="all" href="../../#catalogue">All labs</a>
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
// Evidence was independently checked against unchanged SRKit authored code at
// cf5f17b. Keep the immutable source link and canonical documentation routes.
const evidence=JSON.parse(readFileSync(join(labs,'shared-ui/card-evidence.json'),'utf8'));
const librarySource=()=>readFileSync(join(labs,'../site/library.html'),'utf8');
const card = (d, at = "") => {
 const e=evidence[d.name]; if(!e)throw Error("No reviewed card evidence for "+d.name);
 const darkSky=d.name==="sky";
 return `<li><a class="card" data-kit-destination="lab" href="${at}lab/${d.name}/" data-example="${safe(e.code)}" data-example-language="${safe(e.language)}" data-example-source="${safe(e.source)}" data-example-doc="${at}${safe(e.documentation)}"><span class="picture" data-lab="${d.name}"${darkSky?' data-preview-theme="dark"':''}>${(darkSky?['dark']:['dark','light']).map(theme=>`<img class="${darkSky?'observational-sky':'when-'+theme}" src="${at}lab/stills/${d.name}-${theme}.svg" width="480" height="300" alt="" loading="lazy" decoding="async">`).join("")}</span>
<h3>${safe(d.title)}</h3><p>${safe(e.description)}</p></a><div class="unified-code"><pre><code>${safe(e.code)}</code></pre><div class="unified-code-links" role="group" aria-label="Code references"><a href="${safe(e.source)}">Source</a><a data-kit-destination="docs" href="${at}${safe(e.documentation)}">Model / evidence</a></div></div></li>`;
};
function libraryBody(){
 const raw=librarySource();
 const main=raw.match(/<main id="main" tabindex="-1">([\s\S]*?)<\/main>/)?.[1];
 if(!main)throw Error("Native library source structure changed");
 // Compose current authored source, not a copied generated page. The content
 // remains verbatim apart from same-document links and root-relative assets.
 let content=main.replace(/<header class="library-intro">[\s\S]*?<\/header>/,"");
 content=content.replace(/((?:href|src|poster)=")\.\.\//g,'$1');
 content=content.replace(/<section id="clips">([\s\S]*?)<\/section>/,'<details id="library-films" class="unified-library-films"><summary>Research clips and diagrams</summary><section id="clips">$1</section></details>');
 return content;
}
function aliasPage(fragment){return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>SRKit · Simulations and library</title><link rel="canonical" href="../#${fragment}"><script>const next=new URL("../",location.href);next.search=location.search;next.hash=location.hash||"${fragment}";location.replace(next);</script></head><body><p>Continue to <a href="../#${fragment}">SRKit</a>.</p></body></html>\n`;}
// The source of each pair is the actual native lab and its SRKit binding calls;
// the pin identifies the last unchanged backend source, not a claim of formal proof.
export const FEATURED_PAIRS = [
  { name: "train", capability: "JavaScript sets up the flashes; SRKit boosts their events and samples analytic worldlines to compare simultaneity.",
    api: ["docs/js/interfaces/OpticsApi.html#boost", "Lorentz boosts"], source: ["labs/parts/slice.js#L9-L40", "Worldline calls"] },
  { name: "clock", capability: "SRKit solves moving-mirror light intersections and beam directions to compare the ticks of moving clocks.",
    api: ["docs/js/interfaces/ShootApi.html#lightintercept", "Light intersections"], source: ["labs/clock.js#L17-L27", "Ray setup"] },
  { name: "twins", capability: "The analytic trip planner and worldline queries compute proper time and when each twin receives the other's light.",
    api: ["docs/js/interfaces/PlanApi.html#line", "Trip planner"], source: ["labs/twins.js#L24-L66", "Worldline queries"] },
  { name: "sky", capability: "Batch aberration and Doppler factors transform 1,000 synthetic star directions; the display adapts their brightness for illustration.",
    api: ["docs/js/interfaces/OpticsApi.html#aberratemany", "Batch aberration"], source: ["labs/sky.js#L24-L52", "Sky calculation"] },
];
const PAIR_SOURCE = "https://github.com/TonyXTYan/SRKit/blob/d61fdfde8b04a72e0b4e622c7e81fa6505450a6b/";
function pairedCard(pair, at) {
  const d = demos.find(d => d.name === pair.name);
  if (!d) throw new Error("Unknown featured native lab: "+pair.name);
  // The observational sky shares the native sky lab's dark default; the three
  // schematics follow the page palette. Both still and live preview use it.
  const darkSky = d.name === "sky";
  return `<li class="paired-item"><div class="pair-media"><span class="picture" data-lab="${d.name}"${darkSky?' data-preview-theme="dark"':""}>${(darkSky?["dark"]:["dark","light"]).map(theme=>`<img class="${darkSky?"observational-sky":"when-"+theme}" src="${at}lab/stills/${d.name}-${theme}.svg" width="480" height="300" alt="" loading="lazy" decoding="async">`).join("")}</span></div>
<div class="pair-copy"><h3><a class="pair-lab-link" data-kit-destination="lab" href="${at}lab/${d.name}/">${safe(d.title)}</a></h3><p>${safe(pair.capability)}</p><div class="pair-links"><a data-kit-destination="docs" href="${at}${pair.api[0]}">${safe(pair.api[1])}</a><a href="${PAIR_SOURCE}${pair.source[0]}">${safe(pair.source[1])} ↗</a></div></div></li>`;
}
/** What goes in the front page, by the marks that it has for it: `<!-- labs: grid -->` and so on. */
export const FRONT = {
  libraryStyle:()=>librarySource().match(/<style>[\s\S]*?<\/style>/)?.[0]??'',
  library:()=>libraryBody(),
  head: (at = "") => `${dressed}\n${fonts()}\n<link rel="stylesheet" href="${at}lab/style.css">`,
  count: () => String(demos.length),
  gravity: () => String(demos.filter((d) => d.about === "gravity").length),
  button: () => button,
  colours: () => {
    const steps = Array.from({ length: 9 }, (_, i) => `${shift(2 ** (i / 2 - 2), themes.dark)}`);
    return `<span class="shift" role="img" aria-label="A strip of colour from red through grey to blue" style="background: linear-gradient(to right, ${steps.join(", ")})"></span>`;
  },
  kinds: () => parts().map(([kind, heading, , its]) => `<a href="#${kind === "educational" ? "labs" : kind}">${safe(heading.split(",")[0])} <span>${its.length}</span></a>`).join("\n"),
  featured: (at = "") => `<ul class="paired-grid">${FEATURED_PAIRS.map(pair=>pairedCard(pair,at)).join("\n")}</ul>`,
  grid: (at = "") => parts().map(([kind, heading, words, its]) => `<section id="${kind === "educational" ? "labs" : kind}">
<h2 class="native-static-topic-heading">${safe(heading)}</h2>
<p class="native-static-topic-description">${safe(words)}</p>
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
  const calculator=librarySource().match(/<script>\s*(\(function \(\) \{[\s\S]*?\}\)\(\);)\s*<\/script>/)?.[1];
  if(!calculator)throw Error("Native calculator source missing");
  put("unified-calculator.js",calculator+"\n");

  put("showcase/index.html", aliasPage("catalogue"));
  put("library/index.html", aliasPage("library"));
  put("lab/index.html", `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>SRKit labs</title><link rel="canonical" href="../"><script>const next=new URL("../",location.href);next.search=location.search;next.hash=location.hash||"catalogue";location.replace(next);</script><meta http-equiv="refresh" content="0;url=../#catalogue"></head>
<body><p>The labs are on <a href="../#catalogue">the showcase</a>.</p></body>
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
