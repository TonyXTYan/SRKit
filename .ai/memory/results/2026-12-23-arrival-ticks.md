---
date: 2026-12-23
status: settled
---
An event between two ticks keeps its fraction of a tick, so its light is never delivered early.

- An event at E + a ticks whose light needs D + b ticks arrives on tick E + D + ⌈a + b⌉. Rounding the emission down gave E + D + 1, a tick early whenever a + b > 1. Rounding it up would be a tick late whenever a + b ≤ 1.
- So `srkit_log::exact::arrival_tick` keeps the time to 2⁻²⁹ of a tick (1.9 ps), rounded up, and asks the integer check at that resolution. That is the resolution of the emission, not of the arrival: an emission rounded up by δ reaches a receiver at rest δ later, and one that recedes at β later by δ/(1 − β). So the signal is late only if it would land within that much of a tick, for positions on the metre grid. Rounding the positions to the grid is a separate step, made first.
- An example worked by hand: default clock, light from x = 0 at 66.01386149614208 μs, a receiver at 0.9 c that is at 280,002 m on tick 1. They meet 6.7 ps before the tick. The rounding costs 1.8 ps at the emission and 18 ps at the meeting, so the answer is tick 2.
- Events on a tick give the same answers as before. Others can now arrive later than in versions before 23 December, by up to ⌈1/(1 − β)⌉ ticks for a receiver that recedes at β. The earlier answer was the wrong one.
- Checked by an integer formula on 20,000 events and an exact predicate on 2,000 moving receivers; both tests fail on the old code. Proved in `lean/` (`fix_never_early`, `tick_delay`).

What is still open for very fast receivers is in [known limits](../project_known-limits.md).
