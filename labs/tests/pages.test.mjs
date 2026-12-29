// The pages as labs/tools/pages.mjs writes them, and the parts that every kit shares: labs/tools/pages/.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { demos } from "../all.js";
import { front, page } from "../tools/pages.mjs";
import { known } from "../tools/pages/parts.mjs";
import { changed } from "../tools/pages/take.mjs";

test("the shared parts are those of the commit that they were taken from", () => assert.deepEqual(changed(), []));

test("every lab has its area, level and tags, and nothing is listed that isn't there", () => {
  assert.deepEqual(known("SRKit").toSorted(), demos.map((d) => d.name).toSorted());
});

test("a lab's page has one way back, and its related labs at the bottom", () => {
  for (const demo of demos) {
    const html = page(demo);
    assert.match(html, /<a class="all" href="\.\.\/\.\.\/">/);
    assert.doesNotMatch(html, /class="tabs"/);
    assert.ok(html.indexOf('class="related"') > html.indexOf("</main>"), demo.name);
    assert.doesNotMatch(html, /undefined|\[object/, demo.name);
  }
});

test("the front page has every lab once, and nothing left to fill in", () => {
  const html = front(readFileSync(new URL("../../site/index.html", import.meta.url), "utf8"));
  for (const { name } of demos) assert.equal(html.split(`href="lab/${name}/"`).length, 2, name);
  assert.doesNotMatch(html, /<!-- labs:/);
  assert.match(html, /<section id="gravity"/, "an address that was there before");
});
