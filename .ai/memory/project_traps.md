# Traps for whoever changes SRKit

Date: 26 Dec 2026. Status: kept up to date as traps are found or removed. Each cost someone time.

**JavaScript binding**

- WebAssembly memory can grow in any call that allocates, and every cached typed array is then detached. Call `live()` before reading the output buffer after such a call. `advance()` broke this way when two branches met.
- Never use a `Worldline` after `free()`: read what you need first. A lab test holds the labs to this.
- `phi` in a `TauState` is signed along the segment's own direction, so it is positive for a ship that speeds up towards −x. Take the sign from `V`.
- `recv` gives `Infinity` when light never arrives, which happens to any ship that accelerates for ever. Handle it before you evaluate the ship there.

**Checks**

- `tools/check_all.sh` leaves out the oracle, the Lean bridge and the Python binding. Run them too ([`AGENTS.md`](../../AGENTS.md)).
- `bench/` and `tools/clips` are outside the workspace. A change of the public API can break them unseen.
- `tools/test_js.js` needs `node --expose-gc`.
- A fixture made with the platform's `sin` or `cbrt` differs on Arm. Use `libm` in tests and benchmarks as well.

**Branches that meet**

- Two branches can claim the same oracle ID. Look at the last one on every open branch before you add a row, and renumber before the merge, never after.
- `lean/README.md`, `lean/coverage.tsv` and `oracle/cas/README.md` hold counts. The second branch to merge has to count again.
- When GRKit pins a commit of a branch here, merge that branch with a merge commit. A squash would leave the pin on nothing.
- Review findings come as review threads and also as plain comments on the pull request. Read both just before a merge. Two real faults were found late because only the threads were read.
