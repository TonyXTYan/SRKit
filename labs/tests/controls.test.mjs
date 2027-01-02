// What single labs promise about their own controls: a game that can be played from the keyboard, a day that can be gone to, and settings where they belong.
//
//     node --test labs/tests/controls.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { $, parse, run as pass, settle } from "./page.mjs";
import { build } from "../bell.js";
import { WAYS_TO_GO } from "../hail.js";
import { mount } from "../index.js";
import { panel } from "../kit/panel.js";

const open = async (name, params = {}, more = {}) => {
  parse('<body><div id="a"></div><div id="b"></div></body>');
  const view = mount($("a"), name, { seed: 1, play: false, params, ...more });
  panel(view, $("b"), { heading: "h1", column: true });
  settle([$("a"), $("b")]);
  await pass(2);
  const { canvas } = view.main;
  return { view, canvas, key: (name) => canvas.fire("keydown", { key: name }).stopped === true };
};
const DEGREE = Math.PI / 180;

test("hail: a game can be won from the keyboard, whichever way the ships go", async () => {
  for (const way of WAYS_TO_GO) {
    const { view, canvas, key } = await open("hail", { game: "one", way, speed: 0.6 }, { speed: 10 });
    assert.ok(key(" "), "the space bar starts it");
    await pass(1);
    assert.ok(view.shown.frame.playing && view.playing);
    assert.equal(view.shown.frame.sent, 0, "and sends nothing yet");
    for (let i = 0; i < 4000 && !view.shown.frame.over; i++) {
      const { frame } = view.shown;
      if (frame.ready) {
        // Somebody who knows where the ship will be: as many presses as it takes from where the ship is seen.
        const presses = Math.round(frame.lead / (2 * DEGREE));
        for (let n = 0; n < Math.abs(presses); n++) assert.ok(key(presses > 0 ? "ArrowLeft" : "ArrowRight"));
        assert.ok(key(" "));
      }
      await pass(1);
    }
    const { over, hits, sent } = view.shown.frame;
    assert.deepEqual([over, hits, sent], [true, 6, 6], `${way}: every ship answers the first pulse`);
    assert.ok(!key("ArrowLeft") && view.shown.frame.over, "an arrow leaves the result there");
    assert.ok(key("Enter"), "Enter starts another");
    await pass(1);
    assert.deepEqual([view.shown.frame.over, view.shown.frame.round], [false, 1]);
    assert.ok(!key("Tab") && !key("ArrowUp"), "other keys are the page's");
    canvas.fire("blur");
    view.destroy();
  }
});

test("hail: the keys aim at the ship as it is seen to begin with, and a pointer takes over from them", async () => {
  const { view, canvas, key } = await open("hail", { game: "one" });
  key(" ");
  await pass(2);
  key("ArrowLeft");
  const { X } = view.shown.frame;
  const { keep } = view.main;
  assert.ok(Math.abs(keep.turn.angle - Math.atan2(X[1], X[0]) - 2 * DEGREE) < 0.02);
  canvas.fire("pointermove", { pointerId: 1, pointerType: "mouse", button: 0, clientX: 30, clientY: 30 });
  assert.ok(keep.turn === null && keep.aim);
  key("ArrowRight");
  assert.ok(keep.turn && !keep.aim);
  canvas.fire("blur");
  assert.equal(keep.turn, null, "and the aim goes once the picture has lost the keys");
  // Another game begins with ship 1 too, and the aim is on that one and not where it was left.
  for (const anew of [() => view.set({ way: "back" }), () => view.act("begin")]) {
    await pass(20);
    for (let i = 0; i < 30; i++) key("ArrowLeft");
    const left = keep.turn.angle;
    assert.equal(view.shown.frame.round, 1);
    anew();
    await pass(2);
    key("ArrowLeft");
    const { X: seen } = view.shown.frame;
    assert.equal(view.shown.frame.round, 1);
    assert.ok(Math.abs(keep.turn.angle - Math.atan2(seen[1], seen[0]) - 2 * DEGREE) < 0.1 && Math.abs(keep.turn.angle - left) > 0.5, `${keep.turn.angle}, before ${left}`);
  }
  view.destroy();
});

test("radar: a day can be gone to by a slider and by the arrow keys", async () => {
  const { view, key } = await open("radar", { planet: "venus" }, { time: 60 });
  const slider = $("b").querySelectorAll("[data-param]").find((e) => e.dataset.param === "time");
  assert.match(slider.parent.textContent, /Day.*behind the Sun/);
  assert.ok(key("ArrowRight"));
  await pass(2);
  assert.ok(Math.abs(view.t - 61) < 1e-9);
  assert.match(slider.parent.textContent, /1\.0 days after/);
  slider.value = 30;
  slider.fire("input");
  await pass(2);
  assert.ok(Math.abs(view.t - 30) < 1e-9);
  assert.match(slider.parent.textContent, /30 days before/);
  for (let i = 0; i < 40; i++) key("ArrowLeft");
  assert.equal(view.t, 0, "and not further than there are days");
  view.destroy();
});

test("bell: how hard the engine pulls and what the string gives are under Advanced, and a link still sets them", async () => {
  const { view } = await open("bell", { pull: 2, give: 1 });
  assert.deepEqual([view.params.pull, view.params.give], [2, 1]);
  const names = (e) => e.querySelectorAll("[data-param]").map((it) => it.dataset.param);
  const part = $("b").querySelector("details.advanced");
  for (const name of ["pull", "give"]) assert.ok(!names($("b")).includes(name));
  assert.ok(part.open, "it is open where they are not at their usual values");
  part.fire("toggle"); // as a browser does
  for (const name of ["pull", "give"]) assert.ok(names(part).includes(name));
  view.destroy();
  // What their notes say: a harder pull breaks it sooner.
  const snaps = [0.6, 1, 1.5, 2].map((pull) => build({ engines: "alike", speed: 0.9, gap: 1, pull, give: 0.5 }).snap[0]);
  assert.deepEqual(snaps, snaps.toSorted((a, b) => b - a));
});
