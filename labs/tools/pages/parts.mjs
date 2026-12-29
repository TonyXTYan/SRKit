// The parts that the pages of all kits share, as text for a page that a kit's own builder writes: the bar over a lab, the list of labs with its search,
// the related labs, and the row of kits at the bottom. README.md says how a kit takes them. Nothing here knows how a lab works.

import { readFileSync } from "node:fs";

const file = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
export const kits = JSON.parse(file("kits.json"));
const { areas, labs } = JSON.parse(file("labs.json"));
export const HUB = "https://tonyxtyan.github.io/PhysicsKits/";

const safe = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** Words as a part of an address: "First course" is first-course. */
export const slug = (words) => words.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const script = (name) => `<script>\n${file(name).trim()}\n</script>`;

export const LEVELS = ["intro", "first course", "second course", "advanced"];
/** Tags as an address has them, with the words that a visitor reads. */
export const TAGS = { educational: "Educational", game: "Games", sandbox: "Sandboxes", research: "Research", utility: "Utilities", webxr: "For a headset" };
const LEVEL_WORDS = { intro: "Introduction", "first course": "First course", "second course": "Second course", advanced: "Advanced" };

/** What is known of a lab. One that isn't in labs.json yet still has its page and its card, under "More labs". */
export const about = (kit, name) => labs[kit]?.[name] ?? { title: name, area: "More labs", level: "", tags: [], related: [] };
export const known = (kit) => Object.keys(labs[kit] ?? {});

/** The whole address of a lab of any kit. */
export const address = (kit, name) => {
  const { site, lab } = kits.find((it) => it.name === kit);
  return site + (name.startsWith("xr/") ? `${name}/` : lab.replace("*", name));
};

/** The style sheet, to go after the kit's own. It uses the kit's variables: --ink, --soft, --line, --edge, --well, --paper, --gutter, --corner, --sans and --serif. */
export const css = () => file("pages.css");
/** For a page of a site that hasn't QMKit's sheet, in front of css(). */
export const base = () => file("base.css");
/** Goes on <html>, so that the page has the accent of its kit. */
export const dress = (kit) => `data-kit="${kit}"`;

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const tool = (what, words, d, more = "") => `<button class="tool ${what}" type="button" aria-label="${words}" title="${words}"${more} hidden>${icon(d)}</button>`;

/** The bar over a lab: one way back, to all labs of the kit, and what a visitor can do with the page. `look` is the kit's button for dark and light. */
export const bar = ({ kit, home, look = "" }) => `<div class="head labbar">
<a class="all" href="${home}">${icon("M15 5l-7 7 7 7")}<span>All ${safe(kit)} labs</span></a>
<span class="told" role="status"></span>
${tool("link", "Copy a link to the lab as it stands", "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1")}
${tool("side", "Hide the settings (S)", "M4 5h16v14H4zM15 5v14", ' aria-pressed="false"')}
${tool("full", "Full screen (F)", "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5", ' aria-pressed="false"')}
${look}
</div>`;
/** Goes at the end of a lab's page. The page's own script says when its lab is there: page.js in each kit. */
export const barScript = () => script("lab.js");

/** The labs that go with this one, at the very bottom of its page. `card(name)` is the kit's own card for one of its labs, as in its list. */
export function related({ kit, name, card = () => "" }) {
  const own = [];
  const others = [];
  for (const it of about(kit, name).related) {
    const [there, lab] = /^(\w+Kit)\/(.+)$/.exec(it)?.slice(1) ?? [kit, it];
    if (there === kit) own.push(lab);
    else others.push(`<li><a href="${address(there, lab)}">${safe(about(there, lab).title)}</a> <span>${there}</span></li>`);
  }
  const cards = own.map(card).filter(Boolean); // a site may be built without some of them
  if (!cards.length && !others.length) return "";
  return `<section class="related" aria-labelledby="related-labs">
<h2 id="related-labs">Related labs</h2>
${cards.length ? `<ul class="grid">\n${cards.map((it) => `<li>${it}</li>`).join("\n")}\n</ul>` : ""}
${others.length ? `<ul class="elsewhere">\n${others.join("\n")}\n</ul>` : ""}
</section>`;
}

/** The row of kits at the bottom of every page. `links` are the kit's own: [address, words]. */
export const foot = ({ kit, links = [] }) => `<footer class="kits">
<nav aria-label="Physics Kits">
<a class="hub" href="${HUB}">Physics Kits</a>
<ul>
${kits.map((k) => `<li>${k.name === kit ? `<b aria-current="true">${k.name}</b>` : `<a href="${k.site}">${k.name}</a>`} <span>${safe(k.subject)}</span></li>`).join("\n")}
</ul>
</nav>
${links.length ? `<p>${links.map(([to, words]) => `<a href="${to}">${safe(words)}</a>`).join("\n")}</p>` : ""}
</footer>`;

/** The bottom of a lab's page that has a style sheet of its own: related labs and the row of kits. belowCss() is its sheet, and nothing else of css() is needed there. */
export const below = ({ kit, name, card, links }) => `<div class="below" ${dress(kit)}>\n${related({ kit, name, card })}\n${foot({ kit, links })}\n</div>`;
export const belowCss = () => `${file("pages.css").split("/* --- the bar")[0].split("*/")[1].replace(/^\.top.*$/m, "").trim()}\n${file("below.css")}`;

/** For the head of a page that hasn't tools/look.mjs: dark or light as it was chosen last, before anything is drawn, and the button for it. `keys` are the names it is kept under. */
export const dressed = (...keys) => `<meta name="theme-color" content="#000000">
<script>
{
  const [root, keys] = [document.documentElement, ${JSON.stringify(keys)}];
  const wear = (name) => {
    root.dataset.theme = name === "light" ? "light" : "dark";
    document.querySelector('meta[name="theme-color"]').content = name === "light" ? "#ffffff" : "#000000";
  };
  try { wear(localStorage.getItem(keys[0])); } catch { wear("dark"); }
  addEventListener("click", ({ target }) => {
    if (!target.closest?.(".look")) return;
    wear(root.dataset.theme === "light" ? "dark" : "light");
    try { for (const key of keys) localStorage.setItem(key, root.dataset.theme); } catch { /* it lasts for this page */ }
  });
}
</script>`;
export const look = `<button class="look" type="button" aria-label="Switch between dark and light" title="Switch between dark and light"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z"/></svg></button>`;

const options = (all, first) => `<option value="">${first}</option>${all.map(([value, words, n]) => `<option value="${value}">${safe(words)} (${n})</option>`).join("")}`;
const SIZES = [["list", "A list", "M4 6h16M4 12h16M4 18h16"], ["small", "Small pictures", "M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z"],
  ["medium", "Medium pictures", "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"], ["large", "Large pictures", "M4 5h16v14H4z"]];
/** Labs fewer than this stand together under one heading, and need no search. */
const FEW = 10;
const byArea = (kit, names) => {
  const order = [...Object.keys(areas[kit] ?? {}), "More labs"];
  return order.map((area) => [area, names.filter((name) => about(kit, name).area === area)]).filter(([, its]) => its.length);
};

/**
 * The row that stays at the top of a kit's front page: search, filters and how the labs are shown. A kit with few labs has only its links there.
 * `names` are its labs, `links` go at the right, and `look` is its button for dark and light.
 */
export function finder({ kit, names, links = [], look = "" }) {
  const count = (test) => names.filter((name) => test(about(kit, name))).length;
  const levels = LEVELS.map((level) => [slug(level), LEVEL_WORDS[level], count((it) => it.level === level)]).filter(([, , n]) => n);
  const tags = Object.entries(TAGS).map(([tag, words]) => [tag, words, count((it) => it.tags.includes(tag))]).filter(([, , n]) => n);
  const few = names.length < FEW;
  return `<div class="head">
${few ? "" : `<form class="find" role="search" hidden>
<input type="search" name="q" placeholder="Find a lab" aria-label="Find a lab" autocomplete="off" spellcheck="false">
<button class="open" type="button" aria-expanded="false">Filters</button>
<div class="filters">
<select name="area" aria-label="Area of physics">${options(byArea(kit, names).map(([area, its]) => [slug(area), area, its.length]), "All areas")}</select>
<select name="level" aria-label="Level">${options(levels, "Any level")}</select>
<select name="tag" aria-label="Kind of lab">${options(tags, "Every kind")}</select>
<select name="group" aria-label="How the list is arranged"><option value="area">By area</option><option value="level">By level</option><option value="kind">By kind</option><option value="name">A to Z</option></select>
<span class="sizes" role="group" aria-label="How the labs are shown">${SIZES.map(([size, words, d]) => `<button type="button" value="${size}" aria-pressed="${size === "medium"}" aria-label="${words}" title="${words}">${icon(d)}</button>`).join("")}</span>
</div>
</form>`}
<nav class="kinds" aria-label="${safe(kit)}">${links.map(([to, words]) => `<a class="link" href="${to}">${safe(words)}</a>`).join("\n")}</nav>
${look}
</div>`;
}

/** The labs of a kit in the areas of physics that they belong to. `card(name)` is the kit's own card for one of its labs, `words` a sentence over a list that is too short for areas,
 *  and `labels` what the kit alone knows of its labs, by name: a course that a link asks for, as in ?filter=course_QM1, and that no menu has. */
export const list = ({ kit, names, card, words = "", labels = {} }) => `<div class="labs" id="labs" data-show="medium">
<p class="found" role="status" hidden></p>
${(names.length < FEW ? [["Labs", names, words]] : byArea(kit, names).map(([area, its]) => [area, its, areas[kit]?.[area]])).map(([title, its, line]) => `<section id="${title === "Labs" ? "all-labs" : slug(title)}" data-group>
<h2>${safe(title)}</h2>
${line ? `<p>${safe(line)}</p>` : ""}
<ul class="grid">
${its.map((name) => {
    const it = about(kit, name);
    return `<li data-name="${name}" data-area="${slug(it.area)}" data-level="${slug(it.level)}" data-tags="${[...it.tags, ...(labels[name] ?? [])].join(" ").toLowerCase()}">${card(name)}</li>`;
  }).join("\n")}
</ul>
</section>`).join("\n")}
</div>`;
/** Goes at the end of a front page. */
export const listScript = () => `<script>window.labWords = ${JSON.stringify({ tags: TAGS, levels: Object.fromEntries(LEVELS.map((it) => [slug(it), LEVEL_WORDS[it]])) })};</script>\n${script("front.js")}`;
