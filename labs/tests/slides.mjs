// The slides that labs come with, built by TeXCast and played in real browsers: every step there and back, a slider, a hand on the picture, and dark mode. It fails on any error in
// the console, on a word that LaTeX set and that isn't where the picture has it, and where a step, a slider or a hand doesn't do what it says.
//
//     node labs/tests/slides.mjs BUILT SHOTS [name …]     BUILT is the folder where TeXCast put bloch.html and the rest, SHOTS a folder for pictures of every step
//
// Needs Playwright, as tests/browsers.mjs does: `PLAYWRIGHT_AT` is the folder that has it.

import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { demos } from "../all.js";

/** Where a hand takes hold on a slide and where it lets go, as shares of the picture from its upper left corner, and the settings that this changes. Without an entry it turns the picture, and with null there is nothing to take hold of. */
const HANDS = {
  barn: null, // it has the deck's slider, and nothing to take hold of
  diagram: { from: [0.5, 0.5], to: [0.42, 0.6], sets: ["at", "ax"] },
};

const [built, shots, ...some] = process.argv.slice(2);
if (!shots) throw new Error("usage: node labs/tests/slides.mjs BUILT SHOTS [name …]");
mkdirSync(shots, { recursive: true });
const playwright = createRequire(join(resolve(process.env.PLAYWRIGHT_AT ?? "."), "x.js"))("playwright");
const labs = demos.filter(({ name, slide }) => slide && (!some.length || some.includes(name)));

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(is, words, ms = 20000) {
  for (const from = Date.now(); Date.now() - from < ms; await wait(60)) if (await is()) return;
  assert.fail(typeof words === "function" ? words() : words);
}
const trouble = [];
/** The colours of a few points of a screenshot, `[x, y]` from its upper left corner. */
const pixels = (page, shot, points) => page.evaluate(async ([url, points]) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  const it = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }), c = it.getContext("2d");
  c.drawImage(image, 0, 0);
  return points.map(([x, y]) => [...c.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3));
}, [`data:image/png;base64,${shot.toString("base64")}`, points]);
/** The words on the slide that LaTeX set and that show now, each with the box of its ink as shares of the slide. */
const inked = (page, name) => page.evaluate(async (id) => {
  const { deck } = TeXCast, list = deck.slides[deck.pos.slide]._tc.list.filter((t) => t.kind === "label" && t.component === id && +t._img?.style.opacity > 0.01);
  return Promise.all(list.map(async (t) => {
    await t._img.decode();
    const [w, h] = [960, 540], it = Object.assign(document.createElement("canvas"), { width: w, height: h }), c = it.getContext("2d");
    c.drawImage(t._img, 0, 0, w, h);
    const { data } = c.getImageData(0, 0, w, h);
    let [x0, y0, x1, y1] = [w, h, 0, 0];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[4 * (y * w + x) + 3] > 60) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    const [dx, dy] = /translate\(([-\d.]+)%, ?([-\d.]+)%\)/.exec(t._img.style.transform).slice(1).map((v) => +v / 100);
    return { name: t.point, box: [x0 / w + dx, y0 / h + dy, x1 / w + dx, y1 / h + dy] };
  }));
}, name);

async function play(browser, engine, lab, { width, height }) {
  const { name, slide } = lab;
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: "light" });
  const page = await context.newPage();
  const wrong = [];
  page.on("pageerror", (e) => wrong.push(e.message));
  page.on("console", (m) => m.type() === "error" && wrong.push(m.text()));
  const shot = (what) => page.screenshot({ path: join(shots, `${engine}-${name}-${what}.png`) });
  /** What the deck and the lab say of themselves now. */
  const now = () => page.evaluate((id) => {
    const { deck } = TeXCast, el = deck.slides[deck.pos.slide], it = el._tc.live[id], view = it?.inst?.view, table = view?.main.table;
    return view && {
      step: deck.pos.step, t: view.t, params: view.params, given: it.v, yaw: table?.yaw ?? null, light: view.theme.light, paper: view.theme.paper, drawn: Boolean(view.shown),
      user: deck.user(deck.pos.slide)[id] ?? {}, places: it.inst.anchors(),
      words: el._tc.list.filter((t) => t.kind === "label").map((t) => ({ name: t.point, clear: +(t._img?.style.opacity ?? 0) })),
      sliders: [...el.querySelectorAll(".tc-ctl input")].map((r) => +r.value),
    };
  }, name);
  /** Waits until the lab is where its step puts it, or `gives`, and has drawn that. */
  const there = async (step, what) => {
    await until(async () => (await now())?.step === step, `${what}: step ${step} never came`);
    await until(() => page.evaluate(async (id) => {
      const { deck } = TeXCast, { p, live: { [id]: { inst, v } } } = deck.slides[deck.pos.slide]._tc;
      if (Math.abs(p - deck.pos.step) > 1e-9) return false; // the step is still on its way
      const before = JSON.stringify(v);
      await inst.view.settled();
      await new Promise((done) => setTimeout(done, 150));
      return before === JSON.stringify(deck.slides[deck.pos.slide]._tc.live[id].v) && (v.time === undefined || Math.abs(inst.view.t - v.time) < 1e-6);
    }, name), `${what}: the lab never got to where step ${step} puts it`, 40000);
    await wait(120);
    return now();
  };
  try {
    await page.goto(pathToFileURL(resolve(built, `${name}.html`)).href);
    const steps = slide.steps?.length ?? 1;
    const on = [];
    for (let step = 1; step <= steps; step++) {
      if (step > 1) await page.keyboard.press("ArrowRight");
      await there(step, "forward");
      // The player puts the words in place with the next frame that the browser paints, which can be a while after the lab has settled.
      let it, off;
      await until(async () => {
        it = await now();
        off = it.words.find(({ name: word, clear }) => !(Math.abs(clear - it.places[word][2]) < 0.02));
        return !off;
      }, () => `step ${step}: the word ${off.name} is ${off.clear} clear, and the picture says ${it.places[off.name][2]}`);
      on.push(it);
      assert.ok(it.drawn, "nothing was drawn");
      await shot(`step-${step}`);
      const words = await inked(page, name);
      for (const [i, a] of words.entries()) {
        assert.ok(a.box[0] > 0 && a.box[1] > 0 && a.box[2] < 1 && a.box[3] < 1, `step ${step}: the word ${a.name} is off the slide, at ${a.box.map((v) => v.toFixed(3))}`);
        for (const b of words.slice(i + 1)) assert.ok(a.box[0] >= b.box[2] || b.box[0] >= a.box[2] || a.box[1] >= b.box[3] || b.box[1] >= a.box[3], `step ${step}: the words ${a.name} and ${b.name} cover each other`);
      }
    }
    for (const word of Object.keys(slide.words ?? {})) assert.ok(on.some((it) => it.places[word]?.[2] > 0), `the word ${word} never shows`);
    for (let step = steps - 1; step >= 1; step--) {
      await page.keyboard.press("ArrowLeft");
      const it = await there(step, "back");
      assert.deepEqual(it.params, on[step - 1].params, `on the way back step ${step} has other settings`);
      assert.deepEqual(Object.keys(it.places).map((k) => it.places[k].map((v) => v.toFixed(1))), Object.keys(it.places).map((k) => on[step - 1].places[k].map((v) => v.toFixed(1))), `on the way back step ${step} has its words elsewhere`);
    }

    // The deck's slider, moved by hand, sets the lab. The next step takes that back.
    const [control] = Object.keys(slide.controls ?? {});
    const slider = page.locator(".slide .tc-ctl input[type=range]").first();
    if (control && await slider.count()) {
      const box = await slider.boundingBox(), was = (await now()).params[control];
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 4 });
      await page.mouse.up();
      await until(async () => (await now()).params[control] !== was, `the slider for ${control} moved nothing`);
      await there(1, "slider");
      await shot("slider");
      if (steps > 1) {
        await page.keyboard.press("PageDown");
        assert.equal((await there(2, "after the slider")).params[control], on[1].params[control], "the next step keeps what the slider set");
        await page.keyboard.press("PageUp");
        await there(1, "back from the slider");
      }
    }

    // A hand on the picture.
    const picture = await page.locator(".slide .component").first().boundingBox();
    const { from, to, sets } = HANDS[name] ?? { from: [0.5, 0.45], to: [0.6, 0.45], sets: HANDS[name] === null ? [] : null };
    const at = ([x, y]) => [picture.x + x * picture.width, picture.y + y * picture.height];
    const before = await now();
    await page.mouse.move(...at(from));
    await page.mouse.down();
    await page.mouse.move(...at(to), { steps: 8 });
    await page.mouse.up();
    if (sets) {
      await until(async () => {
        const { user } = await now();
        return sets.every((k) => k in user);
      }, `a hand on the picture told the deck nothing of ${sets.join(" and ")}`);
      await wait(500);
      const after = await now();
      for (const k of sets) {
        assert.notEqual(k === "time" ? after.t : after.params[k], k === "time" ? before.t : before.params[k], `a hand on the picture left ${k} as it was`);
        assert.ok(Math.abs((k === "time" ? after.t : after.params[k]) - after.user[k]) < 1e-6, `the deck has another ${k} than the picture`);
      }
    } else await until(async () => (await now()).yaw !== before.yaw, "a hand on the picture didn't turn it");
    assert.equal((await now()).step, before.step, "a hand on the picture stepped the deck");
    await wait(300);
    await shot("hand");

    // Dark mode: the lab's own dark version, on the paper that the rest of the slide has.
    await page.reload();
    await there(1, "again");
    await page.evaluate(() => TeXCast.dark.set("on"));
    if (steps > 1) await page.keyboard.press("End");
    await there(steps, "dark");
    assert.equal((await now()).light, false, "in dark mode the lab is still light");
    await shot("dark");
    const around = await page.locator(".slide .component").first().boundingBox(), sheet = await page.locator(".slide").first().boundingBox();
    const [inside, outside] = await pixels(page, await page.screenshot(), [[around.x + 3, around.y + 3], [sheet.x + 3, sheet.y + 3]]);
    assert.ok(inside.every((v, k) => Math.abs(v - outside[k]) < 6) && Math.max(...inside) < 40, `in dark mode the lab's paper is ${inside} and the slide's ${outside}`);
    await page.evaluate(() => TeXCast.dark.set("off"));
    await until(async () => (await now()).light, "the lab stays dark after dark mode");
    assert.deepEqual(wrong, [], "errors in the console");
    console.log(`ok   ${engine} ${name}`);
  } catch (e) {
    await shot("trouble").catch(() => {});
    trouble.push(`${engine} ${name}: ${e.message}${wrong.length ? `\n  console: ${wrong.join("\n  ")}` : ""}`);
    console.error(`FAIL ${trouble.at(-1)}`);
  } finally {
    await context.close();
  }
}

await Promise.all([["chromium", { width: 1280, height: 720 }], ["webkit", { width: 1024, height: 576 }]].map(async ([engine, size]) => {
  const browser = await playwright[engine].launch();
  for (const lab of labs) await play(browser, engine, lab, size);
  await browser.close();
}));
if (!labs.length) trouble.push("no lab here has a slide");
process.exit(trouble.length ? 1 : 0);
