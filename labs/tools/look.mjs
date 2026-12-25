// What every page of the site shares so that all look alike: the variables in front of its style sheet, its fonts, and the button that
// changes the style. The colours themselves are in demos/kit/style.js, and a style added there is in all of this at once.

import { readFileSync } from "node:fs";
import { DEFAULT, PAGE_FONTS, PRINT, themes } from "../kit/style.js";

/** The variables of the style sheets, by the names that style.js has for them. */
const NAMES = {
  ink: "ink", text: "text", soft: "soft", line: "line", paper: "paper", strong: "strong", edge: "rule", mid: "mid", well: "well", panel: "panel",
  code: "code", trough: "trough",
};
const variables = (it) => Object.entries(NAMES).filter(([, name]) => it[name]).map(([to, name]) => `--${to}: ${it[name]};`).join(" ");

/** A style sheet of the site with the colours of every style before it. An element with data-theme="…" has that style, the page or a part of it. */
export function sheet(file) {
  const all = Object.values(themes).map((it) => `${it.name === DEFAULT ? ":root, " : ""}[data-theme="${it.name}"] { color-scheme: ${it.light ? "light" : "dark"}; ${variables(it)} --veil: ${it.sheer(it.cover)}; }`);
  return `/* From demos/kit/style.js, by tools/look.mjs */
:root { ${Object.entries(PAGE_FONTS).map(([name, font]) => `--${name}: ${font};`).join(" ")} --gutter: clamp(16px, 4vw, 48px); --corner: 6px; }
${all.join("\n")}
.look { display: grid; place-items: center; flex: none; width: 44px; min-height: 0; padding: 0; color: var(--soft); background: var(--paper); border: 0; border-radius: var(--corner); cursor: pointer; }
.look:hover { color: var(--ink); }
.look svg { width: 20px; height: 20px; fill: none; stroke: currentcolor; stroke-width: 1.6; }
.look path { fill: currentcolor; stroke: none; }
html:not([data-theme]) .look { display: none; } /* without scripts it could do nothing */

${readFileSync(file, "utf8")}`;
}

/** On paper there is one style, whatever the screen shows. */
export const printed = `
@media print { :root, [data-theme] { color-scheme: light; ${variables(PRINT)} } }
/* The figures are files with colours of their own, for GitHub, and here they take the page's. */
${["ink", "soft", "line", "panel"].flatMap((name) => ["fill", "stroke"].map((what) => `main svg [${what}="${themes[DEFAULT][name]}"] { ${what}: var(--${name}); }`)).join("\n")}
`;

/** Runs in the head of a page, before anything is drawn, so that no page flashes in another style first. It has to stand by itself. */
function dress(papers, usual, key) {
  const root = document.documentElement;
  const names = Object.keys(papers);
  const kept = () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null; // no storage here, so it lasts for this page
    }
  };
  const wear = (name) => {
    const [was, now] = [root.dataset.theme, names.includes(name) ? name : usual];
    if (was === now) return;
    root.dataset.theme = now;
    document.querySelector('meta[name="theme-color"]').content = papers[now];
    if (was) dispatchEvent(new CustomEvent("qmkit-theme", { detail: now })); // for the pictures: demos/page.js
  };
  wear(kept());
  document.addEventListener("click", ({ target }) => {
    if (!target.closest(".look")) return;
    wear(names[(names.indexOf(root.dataset.theme) + 1) % names.length]);
    try {
      localStorage.setItem(key, root.dataset.theme);
    } catch { /* as above */ }
  });
  // It may be changed on another page meanwhile: in another tab, or before the reader comes back to this one.
  addEventListener("storage", (e) => e.key === key && wear(e.newValue));
  addEventListener("pageshow", (e) => e.persisted && wear(kept() ?? root.dataset.theme));
}
const papers = Object.fromEntries(Object.values(themes).map((it) => [it.name, it.paper]));

/** What goes in the head of every page: the way to the fonts, with those for formulas if it has any, and the style that the reader picked. */
export const fonts = ({ maths = false } = {}) => `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${maths ? "family=STIX+Two+Math&amp;" : ""}family=STIX+Two+Text:ital,wght@0,400;0,500;1,400&amp;display=swap">`;
export const dressed = `<meta name="theme-color" content="${papers[DEFAULT]}">
<script>(${String(dress).replace(/\s*\/\/ .*$/gm, "").replace(/\n\s*/g, "\n")})(${JSON.stringify(papers)}, "${DEFAULT}", "qmkit-theme");</script>`;

const words = `Switch between ${Object.keys(themes).join(" and ")}`;
/** The button that goes to the next style. */
export const button = `<button class="look" type="button" aria-label="${words}" title="${words}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z"/></svg></button>`;

/** For a page in a frame, which goes by its address alone: ?theme=light. The first script on it, for the same reason as above. */
export const asked = `<script>/* before anything is drawn, so that a light page never flashes */ { const it = /[?&;]theme=(${Object.keys(themes).filter((name) => name !== DEFAULT).join("|")})(?![^&;])/.exec(location.search); if (it) document.documentElement.dataset.theme = it[1]; }</script>`;
