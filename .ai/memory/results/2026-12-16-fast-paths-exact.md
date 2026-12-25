---
date: 2026-12-16
status: settled
---
Speed never costs precision: a fast path may choose what to check, and the exact integer clocks decide.

- **GPU kernels are `f32`.** They estimate and draw. Any decision that starts from one is settled on the CPU, and CI holds the outcome to the exact path byte for byte.
- **SIMD in `f64` gives the scalar loop's bits.** That is the default, and it is also the fastest version tried. A reordered sum is opt-in only.
- **`f32` after re-centring only.** Subtract the observer or the centre of mass in `f64` first. Raw `f32` at 10⁴ light-years missed 63% of arrivals.
- **The kernels are prototypes in `bench/`,** not in the crates. [`bench/GPU-PLAN.md`](../../../bench/GPU-PLAN.md) proposes how they could move.
- **The benchmark rounds are closed.** Read timings as ratios from one machine on one day, and don't maintain them. The rules that came out are in [`docs/performance.md`](../../../docs/performance.md).

**Tried and dropped** (figures in [`bench/BATCH.md`](../../../bench/BATCH.md)):

- the compiler's own vectorising of the pair loop: it may not reorder a floating-point sum, so nothing happened;
- the exact clock check in SIMD lanes: half as fast as the scalar one, which has a carry flag;
- walking the tree in groups, and packed 32-byte nodes: little or no gain;
- WebAssembly threads: they need headers that GitHub Pages cannot send (inferred).
