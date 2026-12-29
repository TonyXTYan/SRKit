---
date: 2026-12-23
status: settled
---
Where an exact solution exists, SRKit uses it and not a search; a search that is left must end inside its bracket.

| Job | Before | Now |
|---|---|---|
| light delay on a burn, steered or not | bracketed Newton over the whole ride | one quadratic in e^w, w the change of rapidity, on the piece that holds the root |
| Kepler's equation | Newton | Markley's cubic start and one correction, for every 0 ≤ e ≤ 1 |
| close passes, 1PN pairs | a small fixed step | `System::advance`: a leapfrog in the logarithmic Hamiltonian's time, extrapolated |
| light from a circling or mass-losing source | bracketed Newton | the same, repaired: nothing better was found |

The comparison, the gains and what checked each are in GRKit's [`PICKS.md`](https://github.com/TonyXTYan/GRKit/blob/main/bench/numerics/PICKS.md).

**Lessons to keep**

- **A bracket does not make Newton safe.** Steps can bounce between two points while the bracket closes on those and not on the root. The old loop then ran out of steps and returned a wrong root in silence, 3.7 light-years off in one ride. `roots::newton` now bisects what is left.
- **Test a step for convergence before testing it against the bracket.** At the root, rounding puts the step on the bracket's edge, which looks like an escape.
- **Write a residual so that its small difference is never formed.** Kepler's is (1 − e)E + e(E − sin E) − M. The plain form was up to 28% off near periapsis.
- **Take 1 − v² from 1/cosh²φ,** and a rapidity from the segment that knows it. A speed near c has lost those digits.
