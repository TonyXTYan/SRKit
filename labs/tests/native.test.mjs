// A lab as part of a TeXCast slide: LaTeX has its words, the deck's slider stands in for the rail, and the slide that it comes with can be built.

import assert from "node:assert/strict";
import { test } from "node:test";
import { demos } from "../all.js";
import { slideOf } from "../kit/deck.js";
import { component, placed } from "../kit/slide.js";

const box = { width: 88, height: 50 };
const find = (name) => demos.find((demo) => demo.name === name);
const texts = (svg) => [...svg.matchAll(/<text [^>]*>([^<]*)</g)].map((it) => it[1]);

test("the labs with a slide of their own", () => assert.deepEqual(demos.filter((demo) => demo.slide).map((demo) => demo.name).sort(), ["barn", "diagram"]));
for (const demo of demos.filter((demo) => demo.slide)) {
  test(`${demo.name}: no word is left in the picture, each has a place, and its slide names them all`, () => {
    const tex = slideOf(demo, { kit: "srkit", script: "x.js", placed: placed(demo) });
    const it = component(demo);
    for (const step of demo.slide.steps) {
      const { say, seconds, ...values } = { look: "deck", ...demo.slide.at, ...step };
      assert.deepEqual(texts(it.svg(values, box)), []);
      for (const [name, [x, y]] of Object.entries(it.anchors(values, box))) assert.ok(tex.includes(`{${demo.name}}{${name}}`) && x >= 0 && x <= box.width && y >= 0 && y <= box.height, name);
    }
    assert.match(tex, /\\Control\[/);
  });
}
test("barn: no two words cover each other, wherever the reader rides and whatever the time", () => {
  const it = component(find("barn"));
  const wide = { pole: 7, barn: 7, near: 24, far: 22, now: 6 }; // millimetres in \footnotesize
  for (let ride = 0; ride <= 1; ride += 0.125) for (let time = 0; time <= 39; time += 3) {
    const all = Object.entries(it.anchors({ look: "deck", speed: 0.8, pole: 25, ride, time }, box)).filter(([name, [, , clear]]) => clear > 0 && name !== "now");
    for (const [i, [a, [x, y]]] of all.entries()) for (const [b, [u, v]] of all.slice(i + 1)) assert.ok(Math.abs(x - u) >= (wide[a] + wide[b]) / 2 - 0.5 || Math.abs(y - v) >= 3, `${a} and ${b} at ride ${ride}, time ${time}: ${[x, y, u, v].map((n) => n.toFixed(1))}`);
  }
});
test("without look=deck the rail is there as before", () => {
  const svg = component(find("barn")).svg({ ride: 0 }, box);
  assert.ok(texts(svg).includes("barn") && texts(svg).includes("pole"), "the names at its ends");
});
