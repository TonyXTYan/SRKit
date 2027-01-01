// What the page around every lab does for hands: a hint until one has done something, a finger along the time, the way back, two fingers on a picture with depth, and motion as the reader wants it.
//
//     node labs/tests/hands.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { $, parse, run as pass, settle } from "./page.mjs";
import { demos } from "../all.js";
import { controls } from "../kit/controls.js";
import { mount } from "../kit/mount.js";
import { Turntable } from "../kit/pictures.js";

const open = async (demo, more) => {
  parse('<body><section id="a"></section><div id="c"></div></body>');
  const view = mount($("a"), demo, { seed: 1, play: false, worker: false, buttons: true, ...more });
  settle([$("a")]);
  await pass(3);
  return { view, canvas: view.main.canvas, box: view.main.box };
};
const spot = (clientX, clientY, pointerId = 1) => ({ pointerId, pointerType: "touch", button: 0, clientX, clientY });
const held = demos.filter((it) => it.pictures.stage.hand);
const back = () => $("c").querySelectorAll("button").find((it) => it.textContent === "Start over");

test("a picture that a hand can use says what it does, in a sentence or two, until a hand has done it", async () => {
  assert.ok(held.length > 0);
  for (const demo of held) {
    const { view, box } = await open(demo, { hints: true });
    const hint = box.querySelector(".qmkit-way");
    if (demo.pictures.stage.hint === null) { // it has its words, or a handle of its own, in the picture
      assert.ok(hint.hidden, demo.name);
      view.destroy();
      continue;
    }
    assert.ok(hint && !hint.hidden, `${demo.name} has no hint`);
    assert.match(hint.textContent, /^[A-Z][^]{5,118}\.$/, demo.name);
    view.handled();
    await pass(1);
    assert.equal(hint.style.opacity, "0", demo.name);
    view.destroy();
  }
});

test("a row of choices that stands on the picture is not in the settings too, unless it has a note or the picture has no buttons", async () => {
  const [demo, name] = demos.map((it) => [it, Object.keys(it.params).find((key) => it.params[key].kind === "choice" && !it.params[key].advanced && !it.params[key].group)]).find(([, key]) => key);
  const inPanel = () => $("c").querySelectorAll("input").some((it) => it.dataset.param === name);
  for (const compact of [false, true]) {
    for (const [buttons, note, there] of [[true, "", false], [true, "A word on it.", true], [false, "", true], [false, "A word on it.", true]]) {
      const { view } = await open({ ...demo, modes: name, compact, params: { ...demo.params, [name]: { ...demo.params[name], note } } }, { buttons });
      controls(view, $("c"));
      assert.equal(inPanel(), there, `${compact ? "compact, " : ""}${buttons ? "with" : "without"} buttons${note && " and with a note"}`);
      view.destroy();
    }
  }
});

test("Start over is there once something is changed, and brings every setting and the usual speed back, in every lab", async () => {
  for (const demo of demos) {
    const { view } = await open(demo);
    controls(view, $("c"));
    await pass(1);
    assert.ok(back() && back().hidden && !view.moved, `${demo.name} offers it before anything is changed`);
    const first = { ...view.params };
    const [name, p] = Object.entries(demo.params).find(([key, it]) => key !== demo.sound?.setting && it.options?.length > 1 || it.max > it.min) ?? [];
    if (name) view.set({ [name]: p.options ? p.options.map((it) => it[0] ?? it.value ?? it).find((v) => v !== first[name]) : first[name] === p.max ? p.min : p.max });
    view.speed = 4;
    await view.settled();
    await pass(1);
    assert.ok(!back().hidden && view.moved, demo.name);
    back().click();
    await view.settled();
    await pass(2);
    assert.deepEqual([{ ...view.params }, view.speed, back().hidden], [first, 1, true], demo.name);
    view.destroy();
  }
});

test("where a picture is its run against time, a finger drags sideways along it, and up or down is the page's", async () => {
  for (const demo of demos.filter((it) => it.pictures.stage.touch && !it.pictures.stage.hand)) {
    const { view, canvas } = await open(demo);
    const went = [], { seek } = view;
    view.seek = (t) => (went.push(t), seek.call(view, t));
    canvas.fire("pointerdown", spot(150, 100));
    canvas.fire("pointermove", spot(152, 112));
    canvas.fire("pointermove", spot(210, 114));
    canvas.fire("pointercancel", spot(210, 114));
    assert.deepEqual(went, [], `${demo.name}: it set out down the page`);
    canvas.fire("pointerdown", spot(150, 100));
    canvas.fire("pointermove", spot(162, 102));
    canvas.fire("pointermove", spot(190, 130));
    canvas.fire("pointerup", spot(190, 130));
    assert.ok(went.length > 0 && went.every(Number.isFinite), `${demo.name}: ${went}`);
    view.destroy();
  }
});

test("two fingers bring a picture with depth closer, and its first look is the furthest", () => {
  const table = new Turntable({ yaw: 0.3, pitch: 0.2 });
  for (const [asked, given] of [[3, 3], [99, 6], [0.2, 1], [NaN, 1]]) {
    table.closer = asked;
    assert.equal(table.closer, given, `${asked}`);
  }
});

test("a lab rests where the page has less motion, and plays where it has the usual one, whatever the device says", async () => {
  const demo = demos.find((it) => it.clock && it.autoplay !== false);
  const was = Object.getOwnPropertyDescriptor(document, "documentElement");
  try {
    for (const [motion, plays] of [["less", false], ["usual", true]]) {
      Object.defineProperty(document, "documentElement", { configurable: true, value: { dataset: { motion } } });
      const { view } = await open(demo, { play: undefined });
      assert.equal(view.playing, plays, `${demo.name}, ${motion}`);
      view.destroy();
    }
  } finally {
    if (was) Object.defineProperty(document, "documentElement", was);
    else delete document.documentElement;
  }
});
