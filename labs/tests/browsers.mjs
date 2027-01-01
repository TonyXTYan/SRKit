// The built site in real browsers: Chromium as wide as a desktop, and WebKit, which is the engine of Safari, as wide as a phone. It fails on any error in the console, on
// anything that doesn't load, on a page wider than its screen, on a lab whose picture stays empty, and where a hand or a button doesn't do what it says.
//
//     node labs/tests/browsers.mjs SITE SHOTS [name …]     SITE is what tools/build_site.sh wrote, SHOTS a folder for pictures of every page, and the names pick a few labs
//
// Needs Playwright, which CI installs: `PLAYWRIGHT_AT` is the folder that has it. GitHub's computers have no graphics card, so how fast a lab runs says nothing here.

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";
import { demos } from "../all.js";
import { reach } from "../tools/pages/reach.mjs";

const AT = "/SRKit/", LAB = (name) => `lab/${name}/`;
/** One lab that a stroke over its middle changes, one that plays by itself, and one with numbers of its own units in its picture: for what the page does on every lab. */
const [HAND, PLAYS, KEEPS] = ["hail", "twins", "twins"];

const [site, shots, ...some] = process.argv.slice(2);
if (!shots) throw new Error("usage: node labs/tests/browsers.mjs SITE SHOTS [name …]");
mkdirSync(shots, { recursive: true });
const playwright = createRequire(join(resolve(process.env.PLAYWRIGHT_AT ?? "."), "x.js"))("playwright");
const names = demos.map(({ name }) => name).filter((name) => !some.length || some.includes(name));

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".mp4": "video/mp4", ".woff2": "font/woff2", ".txt": "text/plain", ".md": "text/markdown" };
const server = createServer((ask, answer) => {
  const path = decodeURIComponent(new URL(ask.url, "http://x").pathname);
  let file = path.startsWith(AT) && !path.includes("..") ? join(site, path.slice(AT.length)) : "";
  if (file && existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!file || !existsSync(file)) return answer.writeHead(path === "/favicon.ico" ? 204 : 404).end();
  const all = readFileSync(file);
  const head = { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "accept-ranges": "bytes" };
  const part = /^bytes=(\d+)-(\d*)$/.exec(ask.headers.range ?? ""); // WebKit asks for films in parts
  if (!part) return answer.writeHead(200, { ...head, "content-length": all.length }).end(all);
  const [from, to] = [+part[1], part[2] ? Math.min(+part[2], all.length - 1) : all.length - 1];
  answer.writeHead(206, { ...head, "content-range": `bytes ${from}-${to}/${all.length}`, "content-length": to - from + 1 }).end(all.subarray(from, to + 1));
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}${AT}`;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
/** Waits until something is so, and fails with these words if it never is. */
async function until(is, words, ms = 20000) {
  for (const from = Date.now(); Date.now() - from < ms; await wait(100)) if (await is()) return;
  assert.fail(typeof words === "function" ? await words() : words);
}
/** How many colours a picture has on the screen, told from a small copy, whatever drew it. */
const colours = async (page, shot) => page.evaluate(async (url) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  const it = document.createElement("canvas"), [w, h] = [it.width, it.height] = [160, 100], c = it.getContext("2d");
  c.drawImage(image, 0, 0, w, h);
  const { data } = c.getImageData(0, 0, w, h), all = new Set();
  for (let i = 0; i < data.length; i += 4) all.add((data[i] >> 3) << 10 | (data[i + 1] >> 3) << 5 | data[i + 2] >> 3);
  return all.size;
}, `data:image/png;base64,${shot.toString("base64")}`);

const trouble = [];
const SCREENS = [["chromium", "desktop", { viewport: { width: 1280, height: 860 } }], ["webkit", "phone", { ...playwright.devices["iPhone 13"], defaultBrowserType: undefined }]];
await Promise.all(SCREENS.map(async ([engine, screen, options]) => {
  const browser = await playwright[engine].launch(), lines = [];
  const say = (line) => { lines.push(line); console.log(`${engine}, ${screen}: ${line}`); };
  say(browser.version());
  // The computers that run this have no graphics card, and there Chromium takes up to ten times as long as WebKit for a cloud in 3D. So it has the labs on the lowest level of graphics, and WebKit as they open.
  const lowest = () => { try { localStorage.setItem("physics-kits-graphics", '{"choice":"lowest"}'); } catch { /* not a page of the site */ } };
  /** Opens a page in a browser that has been nowhere yet, and keeps what goes wrong. */
  const visit = async (path, title, act, { before = () => {} } = {}) => {
    const context = await browser.newContext({ ...options, colorScheme: "dark", serviceWorkers: "block" }), page = await context.newPage(), wrong = [], from = Date.now();
    page.on("console", (m) => m.type() === "error" && !/fonts\.g/.test(m.location().url) && wrong.push(`console: ${m.text()}`));
    page.on("pageerror", (e) => wrong.push(`error: ${e.message}`));
    page.on("response", (r) => r.status() >= 400 && !/fonts\.g/.test(r.url()) && wrong.push(`${r.status()} ${r.url()}`));
    page.on("requestfailed", (r) => !/fonts\.g/.test(r.url()) && !/abort|cancel/i.test(r.failure()?.errorText ?? "") && wrong.push(`${r.failure()?.errorText} ${r.url()}`)); // a film that is no longer wanted is broken off
    try {
      if (engine === "chromium") await page.addInitScript(lowest);
      await page.addInitScript(before);
      await page.goto(base + path, { waitUntil: "load" });
      await act(page);
      const { wide, seen } = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth, seen: document.documentElement.clientWidth }));
      assert.ok(wide <= seen + 1, `the page is ${wide} wide on a screen of ${seen}`);
    } catch (e) { wrong.push(e.message); }
    await page.evaluate(() => scrollTo(0, 0)).catch(() => {});
    // Chromium has no picture to give of a page that it has not drawn yet, and a page of words is through its checks before that.
    for (let i = 0, no; ; i++) {
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))).catch(() => {});
      no = await page.screenshot({ path: join(shots, `${title}-${screen}.png`) }).then(() => null, (e) => e);
      if (no && i < 4) { await wait(250); continue; }
      if (no) wrong.push(`no picture of the page: ${no.message}`);
      break;
    }
    say(`${wrong.length ? "✗" : "✓"} ${title}, ${((Date.now() - from) / 1000).toFixed(1)} s${wrong.map((w) => `\n      ${w}`).join("")}`);
    trouble.push(...wrong);
    await context.close();
  };
  const stage = (page) => page.locator(".demo .stage canvas").first();
  const drawn = async (page) => {
    await stage(page).waitFor();
    let n = 0;
    await until(async () => (n = await colours(page, await stage(page).screenshot())) > 12, () => `the picture has ${n} colours`, 45000);
    return n;
  };
  const button = (page, name) => page.getByRole("button", { name, exact: true }).first();
  /** The Tab key comes to all that a hand can press. WebKit leaves out links and buttons unless somebody asks for them in its settings, so this is for Chromium. */
  const reached = async (page) => {
    if (engine !== "chromium") return;
    if (await button(page, "Pause").isVisible()) await button(page, "Pause").click(); // a lab that plays leaves a computer without a graphics card little time for keys
    const left = await reach(page);
    assert.deepEqual(left, [], `the Tab key never comes to ${left.join(", ")}`);
  };

  await visit("", "front", async (page) => {
    await page.locator("#labs").waitFor();
    assert.ok(await page.locator("#labs .card").count() >= demos.length);
    await reached(page);
  });
  for (const name of names) {
    await visit(LAB(name), name, async (page) => {
      await drawn(page);
      await reached(page);
    });
    await visit(`${LAB(name)}explained/`, `${name}-explained`, async (page) => {
      assert.ok(await page.getByRole("heading", { name: "What it leaves out, and where it stops" }).isVisible());
      assert.ok(await page.locator(".labbar .look").isVisible(), "the bar is there");
    });
  }

  // What the page does for hands: a hint until one has done something, a way back to how the lab opens, and the way to what explains it.
  await visit(LAB(HAND), "hint", async (page) => {
    await drawn(page);
    const hint = page.locator(".qmkit-way"), back = button(page, "Start over");
    await hint.waitFor();
    const [over, under] = [await hint.boundingBox(), await page.locator(".qmkit-buttons").last().boundingBox()];
    assert.ok(over.y + over.height <= under.y + 1, `the hint stands over the buttons: ${JSON.stringify([over, under])}`);
    assert.equal(await back.isVisible(), false);
    await page.screenshot({ path: join(shots, `hint-before-${screen}.png`) });
    const box = await stage(page).boundingBox(), [x, y] = [box.x + 0.5 * box.width, box.y + 0.45 * box.height];
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(x + 12 * i, y);
    await page.mouse.up();
    await hint.waitFor({ state: "detached" });
    await until(() => back.isVisible(), "Start over comes once the picture is turned");
    await back.click();
    await until(async () => !(await back.isVisible()), "and goes once it is done");
    await page.reload({ waitUntil: "load" });
    await drawn(page);
    assert.equal(await hint.count(), 0, "a hand that knows the lab is not told again");
  });
  // No full screen, as on an iPhone: the picture fills the window, and the buttons over it go and come.
  await visit(LAB(PLAYS), "filled", async (page) => {
    await drawn(page);
    const fills = () => page.evaluate(() => {
      const { left, top, width, height } = document.querySelector(".demo .stage").getBoundingClientRect(), bar = document.querySelector(".labbar");
      return { stage: [left, top, width, height].map(Math.round), window: [0, 0, innerWidth, innerHeight], foot: document.querySelector("footer.kits").offsetHeight, bar: Math.round(bar.getBoundingClientRect().width), seen: getComputedStyle(bar).opacity };
    });
    await page.locator(".labbar .full").click();
    await wait(600);
    let now = await fills();
    assert.ok(now.stage.every((v, i) => Math.abs(v - now.window[i]) <= 1), `the picture fills the window: ${JSON.stringify(now)}`);
    assert.ok(now.foot === 0 && now.bar < 160 && now.seen === "1", JSON.stringify(now));
    await page.screenshot({ path: join(shots, `filled-now-${screen}.png`) });
    await until(async () => (await fills()).seen === "0", "the buttons go after three seconds", 8000);
    await page.mouse.move(40, 200);
    await page.mouse.move(60, 220);
    await until(async () => (await fills()).seen === "1", "and come back", 3000);
    await page.locator(".labbar .side").click();
    await wait(300);
    now = await fills();
    assert.ok(now.foot > 0 && await page.locator(".demo .beside").isVisible(), "the settings are back, and the page with them");
  }, { before: () => Object.defineProperty(Document.prototype, "fullscreenEnabled", { get: () => false }) });
  // The menu behind the circle: less motion, and the lab rests.
  await visit(LAB(PLAYS), "menu", async (page) => {
    await drawn(page);
    await until(() => button(page, "Pause").isVisible(), "it plays by itself");
    await page.locator(".labbar .look").click();
    await page.locator('.view [data-row="motion"] label', { hasText: "Less" }).click();
    await until(() => button(page, "Play").isVisible(), "less motion, and it rests");
    await page.locator('.view [data-row="colours"] label', { hasText: "Light" }).click();
    await until(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor === "rgb(255, 255, 255)"), "light colours");
  });
  // From home's frame to the traveller's and through all that it can be made of, in the lab on the twins.
  if (names.includes("twins")) {
    await visit(LAB("twins"), "frames", async (page) => {
      await drawn(page);
      if (await button(page, "Pause").isVisible()) await button(page, "Pause").click();
      const ride = page.locator('input[data-param="ride"]').first();
      assert.equal(await ride.inputValue(), "0");
      const before = await stage(page).screenshot();
      await stage(page).focus();
      await page.keyboard.press("f");
      await until(async () => (await ride.inputValue()) === "1", "the key F goes to the ship's frame");
      await wait(300);
      await page.screenshot({ path: join(shots, `frames-under-way-${screen}.png`) });
      await wait(1500);
      assert.ok(!before.equals(await stage(page).screenshot()), "and the picture with it");
    });
    for (const chart of ["nows", "rest", "radar", "seen"]) await visit(`${LAB("twins")}?ride=1&chart=${chart}&time=4`, `frames-${chart}`, drawn);
  }
  // Another system of units, where the picture keeps its own and says so.
  await visit(`embed/${KEEPS}/?units=si`, "units", async (page) => {
    await page.locator("canvas").first().waitFor();
    const tag = page.locator(".qmkit-units");
    await until(() => tag.isVisible(), "the picture says that it keeps its own units");
    assert.match(await tag.innerText(), /natural units/);
  });
  await browser.close();
}));
server.close();
if (trouble.length) {
  console.error(`${trouble.length} things are wrong`);
  process.exitCode = 1;
}
