// What these labs have of their own to look at in a browser, for browsers.mjs, which is QMKit's and goes through every page.

import assert from "node:assert/strict";
import { join } from "node:path";

/** `tools` is what browsers.mjs has at hand, for one browser on one screen. */
export async function own({ visit, drawn, button, stage, until, wait, names, lab, shots, screen }) {
  // The ship's frame in the labs on the horizon and on Bell's ships.
  if (names.includes("horizon")) for (const chart of ["nows", "rest", "radar", "seen"]) await visit(`${lab("horizon")}?frame=ship&chart=${chart}&time=2.3`, `frames-horizon-${chart}`, drawn);
  if (names.includes("bell")) for (const chart of ["nows", "radar"]) await visit(`${lab("bell")}?chart=${chart}&time=4.2`, `frames-bell-${chart}`, drawn);
  // The second frame of the labs in which everybody keeps one velocity.
  for (const [name, frame, time] of [["muons", "muon", 1.9], ["billiards", "centre", 7], ["billiards", "first", 7], ["clock", "riders", 40], ["ring", "ring", 5], ["speeds", "ship", 62], ["flyby", "own", 9.6]]) if (names.includes(name)) await visit(`${lab(name)}?frame=${frame}&time=${time}`, `frames-${name}-${frame}`, drawn);
  // The street in three dimensions: a stroke takes the camera round it, a divider can be dragged, and every place of the camera and every thing draws.
  if (names.includes("flyby")) {
    for (const [title, search] of Object.entries({ pair: "seat=street&time=10", light: "seat=light&time=3.6", aboard: "seat=aboard&show=wipe&time=12", true: "seat=aboard&show=seen&paint=true&time=12", train: "seat=street&what=train&far=5&height=14&time=12", wheel: "seat=street&what=wheel&speed=0.8&time=14", clock: "seat=street&what=clock&speed=0.8&time=14", lattice: "seat=street&what=lattice&far=5&time=12", old: "speed=0.95&what=ball&time=9.4" })) await visit(`${lab("flyby")}?${search}`, `flyby-${title}`, drawn);
    await visit(`${lab("flyby")}?seat=street&show=wipe&time=10`, "flyby-hand", async (page) => {
      await drawn(page);
      const box = await stage(page).boundingBox(), set = (name) => page.locator(`input[data-param="${name}"]`).first().inputValue();
      const drag = async (x, y, dx, dy) => {
        await page.mouse.move(box.x + x, box.y + y);
        await page.mouse.down();
        for (let i = 1; i <= 6; i++) await page.mouse.move(box.x + x + (dx * i) / 6, box.y + y + (dy * i) / 6);
        await page.mouse.up();
      };
      await drag(0.5 * box.width, 0.55 * box.height, 0.2 * box.width, 0);
      await until(async () => Math.abs(Number(await set("split")) - 0.7) < 0.03, async () => `the divider goes along: ${await set("split")}`);
      await drag(0.25 * box.width, 0.55 * box.height, 90, 40);
      await until(async () => Number(await set("turn")) < -20 && Number(await set("height")) > 14, async () => `the camera goes round: ${await set("turn")}, ${await set("height")}`);
      await wait(900); // the sharp picture comes once it rests
    });
  }
  // From home's frame to the traveller's, and all that it can be made of, in the lab on the twins.
  if (!names.includes("twins")) return;
  await visit(lab("twins"), "frames", async (page) => {
    await drawn(page);
    await until(() => button(page, "Pause").isVisible(), "it plays by itself");
    await button(page, "Pause").click();
    const picked = (value) => page.locator(`input[data-param="frame"][value="${value}"]`).first().isChecked();
    assert.ok(await picked("home"));
    const before = await stage(page).screenshot();
    await stage(page).focus();
    await page.keyboard.press("f");
    await until(() => picked("ship"), "the key F goes to the ship's frame");
    await wait(300);
    await page.screenshot({ path: join(shots, `frames-under-way-${screen}.png`) });
    await wait(1500);
    assert.ok(!before.equals(await stage(page).screenshot()), "and the picture with it");
  });
  for (const chart of ["nows", "rest", "radar", "seen"]) await visit(`${lab("twins")}?way=always&frame=ship&chart=${chart}&time=4`, `frames-${chart}`, drawn);
}
