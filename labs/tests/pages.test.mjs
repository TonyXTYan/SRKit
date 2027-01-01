// The pages as labs/tools/pages.mjs writes them, and the parts that every kit shares: labs/tools/pages/.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { demos } from "../all.js";
import { defaults } from "../kit/define.js";
import { html as written } from "../kit/tex.js";
import { embed, explanation, FILMS, front, page, reading } from "../tools/pages.mjs";
import { version } from "../tools/pages/dates.mjs";
import { bounded, settings } from "../tools/pages/explained.mjs";
import { about, known } from "../tools/pages/parts.mjs";
import { changed } from "../tools/pages/take.mjs";

test("the shared parts are those of the commit that they were taken from", () => assert.deepEqual(changed(), []));

test("every lab has its area, level and tags, and nothing is listed that isn't there", () => {
  assert.deepEqual(known("SRKit").toSorted(), demos.map((d) => d.name).toSorted());
  for (const { name, title } of demos) assert.equal(about("SRKit", name).title, title, "a lab has the same title in kit.json as in its own code");
});

test("a lab's page has one way back, and its related labs at the bottom", () => {
  for (const demo of demos) {
    const html = page(demo);
    assert.match(html, /<a class="all" href="\.\.\/\.\.\/"[ >]/);
    assert.doesNotMatch(html, /class="tabs"/);
    assert.ok(html.indexOf('class="related"') > html.indexOf("</main>"), demo.name);
    assert.doesNotMatch(html, /undefined|\[object/, demo.name);
  }
});

test("every lab leads to its part of the documentation, and to what Lean has proved about it where there is something", () => {
  const docs = readFileSync(new URL("../../docs/labs.md", import.meta.url), "utf8");
  for (const demo of demos) {
    const [bar, next] = [page(demo), explanation(demo)].map((it) => /<div class="head labbar">.*?<\/div>/s.exec(it)[0]);
    assert.ok(bar.includes('class="read" href="explained/"') && next.includes(`class="read" href="../../../docs/labs.html#${demo.name}"`) && docs.includes(`<a id="${demo.name}"></a>`), demo.name);
    const { lean } = reading(demo);
    assert.doesNotMatch(bar, /\bLean\b/, "it is told once, under the lab");
    for (const { to } of lean) assert.match(to, /^https:\/\/github\.com\/TonyXTYan\/SRKit\/blob\/main\/lean\/SRKitChecks\/\w+\.lean#L\d+$/);
  }
});

test("every lab has a page that explains it, with each of its notes once, what it leaves out and every setting", () => {
  for (const demo of demos) {
    assert.ok(bounded(demo), `${demo.name}: give it \`leavesOut\`, or a note on what is left out`);
    const [main] = /<main[^]*<\/main>/.exec(explanation(demo));
    const heads = [...main.matchAll(/<h3>(.*?)<\/h3>/g)].map(([, it]) => it).filter((it) => it !== "Under Advanced");
    assert.deepEqual([...heads].sort(), demo.notes.map(([title]) => written(title)).sort(), demo.name);
    assert.equal(main.split("<dt>").length - 1, settings(demo, defaults(demo)).length + [.../<section class="read-more"[^]*/.exec(main)[0].matchAll(/<dt>/g)].length, demo.name);
    assert.doesNotMatch(main.replace(/<[^>]+>/g, " "), /undefined|NaN|\[object|\$|Symbol\(/, demo.name);
  }
});

test("every lab's page says how to cite it, with the commit that it was built from", () => {
  const made = version(fileURLToPath(new URL("../..", import.meta.url)));
  assert.match(made.commit, /^[0-9a-f]{40}$/);
  for (const demo of demos) assert.ok(page(demo).includes(`SRKit, version ${made.commit.slice(0, 7)} of `) && page(demo).includes(`<a href="https://github.com/TonyXTYan/SRKit/tree/${made.commit}">`), demo.name);
});

test("the front page has every lab once, and nothing left to fill in", () => {
  const html = front(readFileSync(new URL("../../site/index.html", import.meta.url), "utf8"));
  for (const { name } of demos) assert.equal(html.split(`href="lab/${name}/"`).length, 2, name);
  assert.doesNotMatch(html, /<!-- labs:/);
  assert.match(html, /<section id="gravity"/, "an address that was there before");
});

test("the film at the top runs live, over a recording that has controls without scripts", () => {
  const html = front(readFileSync(new URL("../../site/index.html", import.meta.url), "utf8"));
  const [figure] = /<figure id="intro".*?<\/figure>/s.exec(html);
  const [, live] = /data-live="([^"]+)"/.exec(figure);
  assert.ok(FILMS.some(([from]) => from === live), live);
  assert.match(figure, /<video controls muted/);
  assert.match(figure, /<a href="media\/intro\.html" data-at>/);
  assert.match(html, /box\.dataset\.live\}\?bare/, "film.js is in the page");
});

test("the films of the front page come from one commit of assets-only, and none is in the source", () => {
  const html = readFileSync(new URL("../../site/index.html", import.meta.url), "utf8");
  const made = new Set(FILMS.map(([from, to = from]) => to));
  for (const [, file] of html.matchAll(/(?:src|poster|href)="((?:clips|media)\/[^"?]+)"/g)) assert.ok(made.has(file), file);
  assert.equal([...made].filter((file) => file.startsWith("clips/")).length, 6, "the three clips keep their addresses");
  assert.match(readFileSync(new URL("../../assets-only.lock", import.meta.url), "utf8"), /^[0-9a-f]{40}\n?$/);
  assert.equal(existsSync(new URL("../../site/clips", import.meta.url)), false);
});

test("a frame has the circle that opens its switches, out of sight until its script is there", () => {
  for (const demo of demos) assert.match(embed(demo), /<footer><a [^>]*>[^<]*<\/a><button hidden class="look"/, demo.name);
});
