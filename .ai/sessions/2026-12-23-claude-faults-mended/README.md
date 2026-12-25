# Five faults mended

23 December 2026. All in [pull request 2](https://github.com/TonyXTYan/SRKit/pull/2).

| Fault | Commit |
|---|---|
| an event between ticks could be delivered a tick early | 0fa8820 ([why](../../memory/results/2026-12-23-arrival-ticks.md)) |
| the clock of a fast rigid body lost digits to 1 − v² | 7faaedf |
| Kepler's equation failed or returned junk near e = 1 | e3032d5, then 4503a64 |
| a bouncing Newton search returned a wrong root in silence | 9b4e8b2 |
| JavaScript read detached memory after a resize | ef1ef89 |

- **How they came up.** The bouncing search was found while its proof was being written. The others came from reading and probing the code.
- **Checked:** each has a test that fails on the old code. The arrival tick was held to an integer formula and to an exact predicate.
- **Left:** receivers with γ in the hundreds, in [known limits](../../memory/project_known-limits.md).
