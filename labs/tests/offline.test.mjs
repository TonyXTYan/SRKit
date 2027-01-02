// The labs without a network: the site as tools/build_labs.sh writes it, with its worker, sw.js, which comes from the shared pages and has its own tests there.
// Needs dist/srkit.js, as the other tests do.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { demos } from "../all.js";
import { held, kept } from "../tools/pages/kept.mjs";
import { lasting } from "../tools/pages/lasting.mjs";

test("a lab that was opened has all that it needs without a network, and so have all of them once they are kept", async () => {
  const site = mkdtempSync(join(tmpdir(), "srkit-offline-"));
  try {
    execFileSync("bash", [fileURLToPath(new URL("../../tools/build_labs.sh", import.meta.url)), site], { stdio: "ignore" });
    lasting(site); // as tools/build_site.sh does at its end
    const one = kept(site), all = kept(site);
    await one.keep([`lab/${demos[0].name}/`]);
    for (const file of [`lab/${demos[0].name}.js`, "lab/main.js", "lab/srkit-engine.js", "lab/kit/worker.js"]) assert.ok(one.names().has(file), file);
    assert.ok(!one.names().has(`lab/${demos[1].name}.js`), "and none of the others");
    const pages = [...demos.map(({ name }) => `lab/${name}/`), ""];
    assert.deepEqual(await all.keep(pages), { kept: pages.length, of: pages.length, failed: 0 });
    for (const { name } of demos) assert.ok(all.names().has(`lab/${name}.js`), name);
    for (const its of [one, all]) assert.deepEqual(await its.lost(), []);
    assert.ok((await one.weight()) < 3 && (await all.weight()) < 15, `${await one.weight()} and ${await all.weight()} MB`);
    const { all: files, wrong } = await held(site);
    assert.ok(files.length, "a visitor fetches each picture and font once");
    assert.deepEqual(wrong, []);
  } finally { rmSync(site, { recursive: true, force: true }); }
});
