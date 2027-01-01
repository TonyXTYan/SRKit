// How much work a frame of each lab takes, with the settings that it opens with. A change that makes a lab much slower fails here, which no picture shows. tools/pages/pace.mjs says what is counted, and
// how the speed of this computer is kept out of it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { demos } from "../all.js";
import { Run } from "../kit/run.js";
import { pace, tooSlow } from "../tools/pages/pace.mjs";

test("no lab takes longer for a frame than a slow computer has", () => {
  const all = pace(demos, Run);
  console.log(all.slice(0, 4).map(({ name, work, limit }) => `${name} ${work.toFixed(2)} of ${limit}`).join(", "));
  assert.deepEqual(tooSlow(all), []);
});
