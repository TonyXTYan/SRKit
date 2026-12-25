---
date: 2026-12-23
status: settled
---
An event between two ticks keeps its fraction of a tick, so its light is never delivered early.

- An event at E + a ticks whose light needs D + b ticks arrives on tick E + D + ⌈a + b⌉. Rounding the emission down gave E + D + 1, a tick early whenever a + b > 1. Rounding it up would be a tick late whenever a + b ≤ 1.
- So `srkit_log::exact::arrival_tick` keeps the time to 2⁻²⁹ of a tick (1.9 ps), rounded up, and asks the integer check at that resolution. The signal is late only if it lands within 1.9 ps of a tick.
- Events on a tick give the same answers as before. Others can now arrive later than in versions before 23 December, by up to ⌈1/(1 − β)⌉ ticks for a receiver that recedes at β. The earlier answer was the wrong one.
- Checked by an integer formula on 20,000 events and an exact predicate on 2,000 moving receivers; both tests fail on the old code. Proved in `lean/` (`fix_never_early`, `tick_delay`).

What is still open for very fast receivers is in [known limits](../project_known-limits.md).
