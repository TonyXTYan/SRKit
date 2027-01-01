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
