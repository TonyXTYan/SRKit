// What every lab promises, whichever it is: the same run for the same seed, a still of each picture on both styles, words and numbers that are
// some, controls that do something, and nothing left behind in a page. After QMKit's kit.test.mjs and sliders.test.mjs.
//
//     python3 -I tools/build_js.py && node --test labs/tests/

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { $, frames, observers, parse, run as pass, settle as watch } from "./page.mjs";
import SR from "../srkit.js";
import { demos, find } from "../all.js";
import { mount } from "../index.js";
import { panel } from "../kit/panel.js";
import { asLink } from "../kit/advanced.js";
import { conventionsOf } from "../kit/conventions.js";
import { Units } from "../kit/units.js";
import { asFile, fromFile } from "../kit/share.js";
import { defaults, settle } from "../kit/define.js";
import { draw } from "../kit/pictures.js";
import { randomFrom, Run } from "../kit/run.js";
import { stillTime } from "../kit/still.js";
import { themeOf } from "../kit/style.js";
import { inTurn, mix } from "../kit/effects.js";
import { html } from "../kit/tex.js";

const labs = fileURLToPath(new URL("..", import.meta.url));
const WRONG = /NaN|undefined|Infinity|\[object/;

/** The places in plain data that hold no number where one should be. */
function holes(it, path = "", out = new Set()) {
  if (typeof it === "number") Number.isFinite(it) || out.add(path);
  else if (ArrayBuffer.isView(it)) it.some?.((v) => !Number.isFinite(v)) && out.add(path);
  else if (Array.isArray(it)) for (const v of it) holes(v, path, out);
  else if (it && typeof it === "object") for (const k of Object.keys(it)) holes(it[k], `${path}.${k}`, out);
  return out;
}
const pictured = (demo, run, { width = 320, height = 200, theme = "dark" } = {}) => Object.keys(demo.pictures).map((picture) => draw(demo, run, { picture, width, height, theme: themeOf(theme) })).join("\n");
function sound(demo, run, about) {
  assert.deepEqual([...holes(run.frame)], [], `${about}: not a number`);
  const told = demo.tell(run.frame, run.params);
  for (const text of [told.story ?? "", told.key ?? "", ...(told.figure ?? []), ...(told.rows ?? []).flat().filter((t) => t !== null)]) {
    assert.equal(typeof text, "string", `${about}: it says ${text}`);
    assert.doesNotMatch(text, WRONG, about);
    assert.doesNotMatch(text, /\bdemo/i, `${about}: what people read are labs`);
  }
  for (const [k, v] of Object.entries(run.readings)) assert.ok(v === null || Number.isFinite(v), `${about}: ${k} is ${v}`);
  const svg = pictured(demo, run);
  assert.doesNotMatch(svg.replace(/base64,[^"]*/g, ""), WRONG, `${about}: a picture`);
  return svg;
}
const ends = (p, params) => (p.kind === "range" ? p.limits?.(params) ?? [p.min, p.max] : p.kind === "choice" ? p.options.map(([v]) => v) : ["none", ...p.options.map(([v]) => v)]);
/** What a hand has to do first for some settings to count. */
const PLAYED = {
  hail: (run) => {
    run.act("begin");
    run.advance(4);
  },
};
const applies = (p, params) => !p.off?.(params) && (!p.when || p.when(params));
const span = (run) => (Number.isFinite(run.end) ? run.end : 20);

for (const demo of demos) {
  test(`${demo.name}: the same seed and time give the same, however the time was cut`, () => {
    const to = 0.8 * span(new Run(demo, {}, { seed: 7 }));
    const [whole, cut] = [0, 1].map(() => new Run(demo, {}, { seed: 7 }));
    whole.seek(to);
    for (let i = 1; i <= 37; i++) cut.seek((to * i) / 37);
    const same = () => assert.deepEqual(JSON.parse(JSON.stringify(cut.readings, (k, v) => (typeof v === "number" ? +v.toPrecision(9) : v))), JSON.parse(JSON.stringify(whole.readings, (k, v) => (typeof v === "number" ? +v.toPrecision(9) : v))));
    same();
    cut.seek(to / 3);
    cut.seek(to);
    same();
  });

  test(`${demo.name}: a still on both styles, at several times`, () => {
    const run = new Run(demo, {}, { seed: 1 });
    for (const share of [0, 0.31, 0.5, 0.77, 1]) {
      run.seek(share * span(run));
      const dark = sound(demo, run, `${demo.name} at ${share}`);
      const light = pictured(demo, run, { theme: "light" });
      assert.notEqual(dark, light);
      assert.ok(dark.length > 1500, "there is something in it");
      pictured(demo, run, { width: 170, height: 110 }); // as small as a frame can be
    }
  });

  test(`${demo.name}: every control does something, and nothing breaks at its ends`, () => {
    const others = (name) => Object.entries(demo.params).filter(([k]) => k !== name).flatMap(([k, p]) => ends(p, defaults(demo)).map((v) => ({ [k]: v })));
    for (const [name, p] of Object.entries(demo.params)) {
      const places = [{}, ...Object.values(demo.presets), ...others(name)].filter((place) => applies(p, settle(demo, place)));
      assert.ok(places.length, `${demo.name}, ${name}: with no settings does it count`);
      const looks = places.some((place, i) => {
        const seen = new Set();
        for (const value of ends(p, settle(demo, place))) {
          const run = new Run(demo, { ...place, [name]: value }, { seed: 1 });
          run.seek(i % 2 ? 0.4 * span(run) : Math.min(stillTime(demo, run.params), span(run)));
          PLAYED[demo.name]?.(run);
          seen.add(sound(demo, run, `${demo.name}, ${name}=${value}`) + JSON.stringify([demo.tell(run.frame, run.params), run.pace]));
        }
        return seen.size > 1;
      });
      assert.ok(looks, `${demo.name}, ${name}: it makes no difference`);
    }
  });

  test(`${demo.name}: settings changed under way are taken without a break`, () => {
    const random = randomFrom(5);
    const run = new Run(demo, {}, { seed: 1 });
    for (let i = 0; i < 40; i++) {
      const list = Object.entries(demo.params);
      const [name, p] = list[Math.floor(random() * list.length)];
      run.set({ [name]: p.kind === "range" ? p.min + (p.max - p.min) * random() : p.options[Math.floor(random() * p.options.length)][0] });
      run.advance(run.pace * random());
      sound(demo, run, `${demo.name}, step ${i}: ${JSON.stringify(run.params)}`);
      assert.ok(run.t <= run.end + 1e-9);
    }
  });

  test(`${demo.name}: in a page it plays, has its panel, and leaves nothing behind`, async () => {
    parse('<body><div id="a"></div><div id="b"></div></body>');
    const view = mount($("a"), demo.name, { seed: 1, buttons: true, caption: true });
    panel(view, $("b"), { heading: "h1", column: true });
    watch([$("a"), $("b")]);
    await pass(12);
    assert.ok(view.t > 0 && view.playing);
    assert.doesNotMatch($("b").textContent, /\bdemo/i);
    const names = new Set($("b").querySelectorAll("[data-param]").map((e) => e.dataset.param));
    for (const [name, p] of Object.entries(demo.params)) if (!p.advanced && name !== demo.modes) assert.ok(names.has(name), `${name} has a control`);
    // A press, a drag and a key anywhere on it break nothing.
    const { canvas } = view.main;
    const at = (clientX, clientY) => ({ clientX, clientY, pointerId: 1, pointerType: "mouse", button: 0 });
    for (const [x, y] of [[40, 40], [150, 100], [230, 60], [290, 190]]) {
      canvas.fire("pointermove", at(x, y));
      canvas.fire("pointerdown", at(x, y));
      canvas.fire("pointermove", at(x + 8, y - 9));
      canvas.fire("pointerup", at(x + 8, y - 9));
      await pass(3);
    }
    for (const key of ["ArrowLeft", "ArrowRight", " ", "Enter"]) canvas.fire("keydown", { key });
    await pass(3);
    sound(demo, { frame: view.shown.frame, params: view.shown.params, t: view.t, readings: view.readings }, `${demo.name} after a hand`);
    view.destroy();
    assert.deepEqual([observers.length, frames.size, $("a").children.length], [0, 0, 0]);
  });

  if (demo.sound?.hear) {
    test(`${demo.name}: it can be heard, and never too loud`, () => {
      const run = new Run(demo, {}, { seed: 1 });
      const notes = [];
      let was = structuredClone({ frame: run.frame, params: run.params, t: run.t });
      for (let i = 0; i < 20 * 14 && run.t < run.end; i++) {
        run.advance(run.pace / 20);
        const now = structuredClone({ frame: run.frame, params: run.params, t: run.t });
        for (const note of demo.sound.hear(now, was)) notes.push({ ...note, after: i / 20 });
        was = now;
      }
      assert.ok(notes.length, "it is silent");
      for (const { pitch, loud } of notes) assert.ok(pitch >= 55 && pitch <= 5000 && loud > 0 && loud <= 0.5, `${pitch} ${loud}`);
      const peak = Math.max(...mix(notes, 15, 8000).map((wave) => wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
      assert.ok(peak < 0.95, `${peak}`);
      assert.notEqual(demo.sound.needed, true, "no lab here starts with its sound on");
    });
  }

  test(`${demo.name}: what goes with it is there`, () => {
    assert.ok(demo.line.length <= 100 && demo.notes.length >= 2, "a line for its card, and notes");
    const docs = readFileSync(`${labs}../docs/labs.md`, "utf8");
    assert.ok(docs.includes(`<a id="${demo.name}"></a>`), "docs/labs.md has a part on it");
    for (const name of Object.keys(demo.params)) assert.ok(docs.includes(`\`${name}\``), `docs/labs.md names its setting ${name}`);
    const code = readFileSync(`${labs}${demo.name}.js`, "utf8");
    assert.doesNotMatch(code, /Math\.random|#[0-9a-f]{6}\b|"#fff"|\bdocument\b|\bwindow\b/, "chance from `random`, colours from the theme, and no page");
  });
}

test("each lab's page has the setting for graphics, and a level that is chosen in one holds in the next", async () => {
  const kept = {};
  globalThis.localStorage = { getItem: (key) => kept[key] ?? null, setItem: (key, text) => (kept[key] = text) };
  const { place } = await import("../page.js");
  let view = null;
  const open = async (name) => {
    view?.destroy();
    parse('<body><section class="demo"></section></body>');
    view = place(find(name), document.querySelector(".demo"));
    watch([document.querySelector(".demo")]);
    await pass(2);
  };
  await open("twins");
  assert.deepEqual([labGraphics.levels, labGraphics.get()], [["auto", "lowest", "low", "medium", "high"], "auto"]);
  labGraphics.set("low");
  for (const demo of demos) {
    await open(demo.name);
    assert.deepEqual([labGraphics.get(), labGraphics.now(), view.level], ["low", "low", "low"], demo.name);
  }
  labGraphics.set("auto");
  view.destroy();
  delete globalThis.localStorage;
});

test("the files that are QMKit's are as labs/tools/from_qmkit.mjs made them", () => {
  execFileSync(process.execPath, [`${labs}tools/from_qmkit.mjs`, "--sums"]);
  const known = new Set([...Object.keys(JSON.parse(readFileSync(`${labs}qmkit.json`, "utf8")).files), "kit/brand.js", "kit/qm.js", "kit/backends.js"]);
  for (const file of readdirSync(`${labs}kit`)) assert.ok(known.has(`kit/${file}`), `kit/${file} is neither QMKit's nor known`);
  assert.equal(find("nothing"), undefined);
  assert.equal(inTurn([1]).length, 1);
});

test("no lab asks a worldline for anything once it has let go of it: SRKit then answers with whatever it worked out last", () => {
  const { from } = SR.Worldline;
  let freed = 0;
  SR.Worldline.from = (...given) => {
    const line = from(...given);
    const free = line.free.bind(line);
    let { h } = line;
    let gone = false;
    Object.defineProperty(line, "h", { get: () => (assert.ok(!gone, "a worldline that was let go of"), h), set: (v) => { h = v; } });
    line.free = () => { if (!gone) { free(); gone = true; freed++; } };
    return line;
  };
  try {
    for (const demo of demos) for (const params of [{}, ...Object.values(demo.presets ?? {})]) {
      const it = new Run(demo, params, { seed: 1 });
      sound(demo, it, demo.name);
      it.advance(1);
      sound(demo, it, demo.name);
    }
  } finally { SR.Worldline.from = from; }
  assert.ok(freed > 0);
});

test("every lab saves a setup and opens it again", () => {
  for (const demo of demos) {
    parse('<body><div id="a"></div><div id="b"></div></body>');
    const view = mount($("a"), demo, { seed: 3, time: 0, worker: false });
    panel(view, $("b"));
    assert.equal($("b").querySelectorAll(".share .ways button").length, 4, demo.name);
    const linked = () => asLink(view).replace(/&?seed=[^&]*/, ""); // it has none before its first frame
    for (const params of [{}, ...Object.values(demo.presets ?? {})]) {
      view.set({ ...view.params, ...params });
      const [text, link] = [asFile(view), linked()];
      assert.match(text, /"kit": "SRKit"/);
      view.set(defaults(demo));
      assert.deepEqual(fromFile(view, text), [], demo.name);
      assert.equal(linked(), link, demo.name);
    }
    view.destroy();
  }
});

/** What a lab says before it runs: its words and notes, its settings at both ends and at each preset, and what it says of a run. */
function* sayings(demo) {
  yield* [demo.words, demo.notes].flat(2);
  yield* Object.keys(demo.presets);
  const plays = [{}, ...Object.values(demo.presets)].map((it) => settle(demo, it));
  for (const params of plays) {
    for (const p of Object.values(demo.params)) {
      yield* [typeof p.label === "function" ? p.label(params) : p.label, p.note, ...(p.options ?? []).map(([, text]) => text)];
      if (p.kind === "range") for (const v of [p.min, p.value, p.max]) yield p.text(v, params);
    }
    const run = new Run(demo, params, { seed: 1 });
    run.seek(stillTime(demo, params));
    const { story, key, figure = [], rows = [] } = demo.tell(run.frame, run.params);
    yield* [story, key, figure, rows].flat(2);
  }
}

test("formulas in what the labs say are LaTeX, and it can be read", () => {
  for (const demo of demos) {
    for (const text of sayings(demo)) {
      if (typeof text !== "string") continue;
      const words = html(text).replace(/<math.*?<\/math>|<bdi.*?<\/bdi>/gs, ""); // an error in a formula throws
      assert.doesNotMatch(words, /[$\\²³√αβγδθλπρτφψωΔΩ∝≈=]|\d c\b|GM|(?:^|\s)(?!a\b|h\b)[a-z](?=[\s.,;:)]|$)/, `${demo.name}: typed, or left over, in "${text}"`);
    }
  }
});

/** A formula's text, with a stroke wherever a line may end. */
const lines = (text) => html(text).split("\u200b").map((part) => [...part.matchAll(/>([^<]+)/g)].map(([, it]) => it).join("")).join("|");
const LONG = "$f = (a + b) + (c + d) + (e - f) + (g - h)$";
test("a long formula can end a line after a sign that compares or adds, and a short one nowhere", () => {
  assert.equal(lines("$a = b + c$"), "a=b+c");
  assert.equal(lines("$d\\rho/dt = -(i/\\hbar)[H, \\rho] + \\kappa(a\\rho a^\\dagger - n\\rho)$"), "dρ/dt=|−(i/ℏ)[H,ρ]+|κ(aρa†−nρ)");
  assert.equal(lines(LONG), "f=|(a+b)+|(c+d)+|(e−f)+|(g−h)", "between brackets and not inside them");
  assert.doesNotMatch(html(`$${LONG}$`), /\u200b/, "on a line of its own it stays whole");
});

test("within brackets a line ends only where there is no other place", () => {
  assert.equal(lines("$x = (a, b, c, d, e, f, g, h, k, l, m, n, p, q, r, s, t)$"), "x=|(a,b,c,d,e,f,g,|h,k,l,m,n,p,q,|r,s,t)");
});

test("a minus in front of a letter stays with it, and one between two keeps its room at the end of a line", () => {
  const long = html("$E = -a - b - c - d - e - f - g - h - k = -m$");
  assert.ok(long.startsWith('<math><mi>E</mi><mo form="infix">=</mo></math>\u200b<math><mo form="prefix">−</mo><mi>a</mi><mo form="infix">−</mo></math>\u200b<math><mi>b</mi>'), long);
  assert.ok(long.endsWith('<mo>=</mo><mo form="prefix">−</mo><mi>m</mi></math>'), "nor does a line start with the last two signs");
  assert.equal(lines("$x = (a, b, c, d, e, f, -g, h, k, l)$"), "x=|(a,b,c,d,e,f,−g,|h,k,l)", "nor does one end between a sign and its letter");
});

test("a stop, a comma or a bracket after a formula is held to it", () => {
  assert.match(html("so $a = b$, and"), /^so <bdi class="held"><math>.*<\/math>,<\/bdi> and$/);
  assert.match(html(`It is ${LONG}. Next`), /\u200b<bdi class="held"><math>(?:(?!<math).)*<\/math>\.<\/bdi> Next$/, "to its last part alone");
  assert.match(html("(as $c$); then"), /<\/math>\);<\/bdi> then$/);
  assert.doesNotMatch(html("$c$ and"), /held/);
});

test("in SI a lab says the same with other words, and its settings stay", () => {
  const natural = /\\,c\$|\d light-|light time|\d years?\b|of a year/;
  for (const demo of demos) {
    if (!demo.units) continue;
    const { say, systems } = new Units(demo, { system: "si" });
    assert.deepEqual(systems, ["natural", "si"], demo.name);
    for (const p of Object.values(demo.params)) {
      if (!p.of) continue;
      for (const v of [p.min, p.value, p.max]) assert.doesNotMatch(new Units(demo, { system: "si" }).text(p, v, defaults(demo)), natural, `${demo.name}: a setting`);
    }
    for (const preset of [{}, ...Object.values(demo.presets ?? {})]) {
      const run = new Run(demo, settle(demo, preset), { random: randomFrom(1) });
      for (const share of [0, 0.3, 0.7, 1]) {
        run.seek(share * Math.min(run.end, 12));
        const { story, figure, rows } = demo.tell(run.frame, run.params, say);
        for (const text of [story, ...figure, ...rows.map(([, it]) => it)]) {
          if (typeof text !== "string") continue;
          assert.doesNotMatch(text, WRONG, demo.name);
          assert.doesNotMatch(text, natural, `${demo.name}, in SI`);
        }
      }
    }
  }
});

test("SI by the kit's own constants: a light-year, a year, a metre of light time and a pull of 1 g", () => {
  const { C, G_PER_YEAR } = SR.units;
  const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-12, `${a} and ${b}`);
  const of = (name) => find(name).units.scales[0].in.si;
  const { length, time, speed, pull } = of("twins");
  near(length.by, C * time.by);
  near(speed.by * 1000, C);
  near((pull.by * time.by) / C, G_PER_YEAR);
  near(of("barn").time.by * C, 1);
  near(of("diagram").interval.by, C ** 2);
  const rows = Object.fromEntries(find("barn").tell({ u: 0.5, s: 3, barn: 15, pole: 15, early: 20, events: { entry: {}, exit: {} }, held: true }, { speed: 0.8, pole: 25 }, new Units(find("barn"), { system: "si" }).say).rows);
  assert.equal(rows["You go at"], "149,896 km/s");
});

test("the interval has the sign that the reader's books give it, and its size stays", () => {
  const demo = find("diagram");
  assert.deepEqual(conventionsOf(demo), ["signature"]);
  const row = (as) => {
    parse('<body><div id="a"></div></body>');
    const view = mount($("a"), demo, { play: false, worker: false, as, params: { at: 0, ax: 0, bt: 3, bx: 1 } });
    const found = demo.tell(view.shown.frame, view.shown.params, view.units.say).rows.filter(([name]) => name.startsWith("The interval"));
    view.destroy();
    return found;
  };
  assert.deepEqual(row({}), [["The interval, $(c\\Delta t)^2 - (\\Delta x)^2$", "8.000 square light-seconds"]]);
  assert.deepEqual(row({ signature: "space" }), [["The interval, $-(c\\Delta t)^2 + (\\Delta x)^2$", "−8.000 square light-seconds"]]);
});
