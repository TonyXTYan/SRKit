// The page that explains a lab, <lab>/explained/, made from what the lab declares about itself: what it shows, how it is worked out, what it leaves out, and what each setting does.
// For the kits whose labs are written with kit/define.js. A kit's builder gives the frame of the page, and this what is in it, so a note that a lab gets is on its page with the next build.

import { icon, readMore, reads } from "./parts.mjs";

/** The kinds of notes, by their titles. A title that fits neither is about the physics. */
const LIMITS = /left out|^limit|stops|liberty|ideali[sz]ed|invented|not in it|not as in|only the game|made up|only drawn|is the game's|disputed|assumes|leaves out|why this isn't|rules and limits|hidden limits|what is not|no gravity in it|not general relativity|put on special relativity|limit breaks|how good the push/i;
const METHOD = /computed|worked out|^method$|check|^the model$|exact|^the numbers$|convention|^units|what was counted|^credits$|run is|^the grid$/i;
export const part = (title) => (LIMITS.test(title) ? "limits" : METHOD.test(title) ? "method" : "physics");
/** Whether a lab says anywhere what it leaves out. Every lab has to: the kits' tests ask this. */
export const bounded = ({ notes }) => notes.some(([title]) => part(title) === "limits");

const safe = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const said = (it, params) => (typeof it === "function" ? it(params) : it);
/** What a setting can be, in the words of the lab: from where to where, or one of which. Where its range or its unit hangs on the others, it is that of the lab as it opens, like its label. */
function values(name, p, start) {
  const read = (v) => p.text(v, { ...start, [name]: v }), first = start[name];
  const more = p.when && !p.when(start) ? " It is there once another setting asks for it." : "";
  if (p.kind === "range") {
    const [low, high] = p.limits?.(start) ?? [p.min, p.max];
    return `${read(low)} to ${read(high)}${low !== p.min || high !== p.max ? ", with the other settings as they are at first" : ""}. At first: ${read(first)}.${more}`;
  }
  const all = p.options.map(([, words]) => words);
  const few = all.length > 9 ? `${all.slice(0, 7).join(", ")} and ${all.length - 7} more` : all.join(", ");
  return `${p.kind === "several" ? "Any of " : ""}${few}${p.kind === "letters" ? ", for each" : ""}. At first: ${p.text(first, start)}.${more}`;
}
/** The settings that a lab's panel has, `[label, values, note, whether it is under Advanced]`. What works it out is the same for every lab, and sound has a button. */
export const settings = (demo, start) => Object.entries(demo.params).filter(([name]) => name !== "backend" && name !== demo.sound?.setting)
  .map(([name, p]) => [said(p.label, start), values(name, p, start), said(p.note, start) ?? "", Boolean(p.advanced)]);

/** The bar over such a page: one way, back to the lab, which has all the others. `look` is the kit's button for dark and light. */
export const explainedBar = ({ title, read, look = "" }) => `<div class="head labbar">
<a class="all" href="../">${icon("M15 5l-7 7 7 7")}<span>${safe(title)}</span></a>
<span class="told"></span>
${reads(read)}
${look}
</div>`;

/** What is on the page. `start` are the settings that the lab opens with, `line` its one sentence, `html` writes words with formulas in them, `read` is what readMore() takes, and `docs` the way to the documentation for a note that leads there. */
export function explained({ demo, start, line, html, read, docs = "" }) {
  const note = ([title, text, more]) => `<h3>${html(title)}</h3>\n<p>${html(text)}${docs && more ? ` <a href="${docs}${more}">More in the documentation</a>` : ""}</p>`;
  const its = (which) => demo.notes.filter(([title]) => part(title) === which).map(note).join("\n");
  const section = (title, id, inside) => (inside ? `<section aria-labelledby="${id}">\n<h2 id="${id}">${title}</h2>\n${inside}\n</section>` : "");
  const all = settings(demo, start);
  const table = (rows) => `<dl>\n${rows.map(([label, what, more]) => `<div><dt>${html(label)}</dt><dd>${html(what)}${more ? `${what ? "<br>" : ""}${html(more)}` : ""}</dd></div>`).join("\n")}\n</dl>`;
  const [usual, advanced] = [all.filter(([, , , more]) => !more), all.filter(([, , , more]) => more)];
  const words = demo.words.filter((it) => typeof it === "string");
  return `<main class="explained" id="explained" tabindex="-1">
<h1>${safe(demo.title)}</h1>
<p class="line">${line}</p>
<p><a class="go" href="../">Open the lab</a></p>
${[
    section("What it shows", "shows", `${words.map((it) => `<p>${html(it)}</p>`).join("\n")}${demo.model ? `\n<p>${html(demo.model)}</p>` : ""}`),
    section("The physics", "physics", its("physics")),
    section("The method", "method", its("method")),
    section("What it leaves out, and where it stops", "limits", its("limits")),
    section("What you can set", "settings", `${usual.length ? table(usual) : ""}${advanced.length ? `\n<h3>Under Advanced</h3>\n${table(advanced)}` : ""}`),
  ].filter(Boolean).join("\n")}
${readMore(read)}
</main>`;
}
