// What a finger does on the pictures of the labs: one that scrolls the page sets nothing, on most of a picture it can, and a tap or a stroke sideways still does what a press does.
//
//     node labs/tests/touch.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { $, parse, run as pass, settle } from "./page.mjs";
import { demos } from "../all.js";
import { mount } from "../kit/mount.js";

parse('<body><section id="a"></section></body>');
const spot = (clientX, clientY) => ({ pointerId: 1, pointerType: "touch", button: 0, clientX, clientY });
const show = async (demo) => {
  const view = mount($("a"), demo, { seed: 1, play: false });
  settle([$("a")]);
  await pass(2);
  const did = [];
  for (const name of ["act", "set", "seek"]) {
    const its = view[name];
    view[name] = (...a) => (did.push([name, ...a]), its.apply(view, a));
  }
  return { view, did, canvas: view.main.canvas };
};
const grid = function* (canvas, step = 21) {
  for (let y = 7; y < canvas.clientHeight; y += step) for (let x = 7; x < canvas.clientWidth; x += step) yield [x, y];
};
for (const demo of demos.filter((it) => it.pictures.stage.hand)) {
  test(`${demo.name}: a finger that scrolls the page over the picture sets nothing, and most of the picture lets it`, async () => {
    const { view, did, canvas } = await show(demo);
    let [all, held] = [0, 0];
    for (const [x, y] of grid(canvas)) {
      did.length = 0;
      all += 1;
      canvas.fire("pointerdown", spot(x, y));
      if (canvas.fire("touchstart", { cancelable: true }).stopped) {
        held += 1;
        canvas.fire("pointerup", spot(x, y));
        continue;
      }
      canvas.fire("pointermove", spot(x + 2, y - 6));
      canvas.fire("pointermove", spot(x + 4, y - 14));
      canvas.fire("pointercancel", spot(x + 4, y - 14));
      assert.deepEqual(did, [], `at ${x}, ${y}`);
    }
    assert.ok(held < 0.4 * all, `${held} of ${all} places hold the finger`);
    view.destroy();
  });
}
for (const name of ["speeds", "bend", "lens", "orbiter", "hail"]) {
  test(`${name}: a tap and a stroke sideways do what a press does`, async () => {
    const { view, did, canvas } = await show(demos.find((it) => it.name === name));
    let [taps, strokes] = [0, 0];
    for (const [x, y] of grid(canvas, 37)) {
      did.length = 0;
      canvas.fire("pointerdown", spot(x, y));
      const loose = !did.length && !canvas.fire("touchstart", { cancelable: true }).stopped;
      canvas.fire("pointerup", spot(x, y));
      if (!loose) continue;
      taps += did.length > 0;
      did.length = 0;
      canvas.fire("pointerdown", spot(x, y));
      canvas.fire("pointermove", spot(x + 24, y + 3));
      if (canvas.fire("touchmove", { cancelable: true }).stopped) strokes += 1;
      canvas.fire("pointerup", spot(x + 24, y + 3));
    }
    assert.ok(strokes > 5 && taps > 5, `${taps} taps and ${strokes} strokes`);
    view.destroy();
  });
}
