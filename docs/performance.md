# Performance: what runs where

What the benchmarks of December 2026 found, as rules for code that calls SRKit on many items a frame: stars, mesh
vertices, bodies, light arrivals. Every figure below comes from
[`bench/BATCH.md`](https://github.com/TonyXTYan/SRKit/blob/main/bench/BATCH.md), which has the method, the raw files
and the caveats, round by round.

**Reference machine.** Unless a line says otherwise: a MacBook Pro with an Apple M5 Max (18 CPU cores: 6 Super and
12 Performance; 40-core GPU; 128 GB), macOS 27.2, Chrome 159 and Safari 27.2, the display at up to 120 Hz. One
machine on one day: other hardware will differ, and the ratios travel better than the milliseconds. Treat every
timing here as indicative only; the benchmark rounds are closed (December 2026) and the figures are not maintained.
What is maintained is correctness: every rule below keeps the exact integer clocks as the decision-maker. Each claim is
marked **measured** or **inferred** (argued from measurements, not timed itself).

## 1. Exact decisions stay on the CPU; the GPU estimates and draws

SRKit's causal decisions (has this light arrived, on which tick) are integer comparisons on the grid, and its
determinism promise (the same bits on every platform) covers its own Rust and WebAssembly builds. GPU kernels run
in `f32` and are not covered by it. So:

- A GPU pass may **estimate** (which events could arrive this frame) and **draw** (where a star appears, how bright).
- The CPU **decides** exactly, with `arrival_tick` and the integer clocks (`Clock384` to `Clock1024`), only for
  what the GPU flagged. The fast paths never replace the exact types; they only narrow down what to ask them.

**No precision is lost on any path** (Tony, 16 Dec 2026). Checked in CI, round 17:

- **The same bytes.** Which events arrive in a window, in which order, and on which exact tick, is identical whether
  every event is settled exactly, an `f64` CPU filter picks the candidates, or the GPU's `f32` filter does: 1,326
  windows in three scenes, including windows whose ends sit exactly on an event's tick
  ([`bench/tests/arrival_bytes.rs`](https://github.com/TonyXTYan/SRKit/blob/main/bench/tests/arrival_bytes.rs),
  and the real GPU kernel on a software GPU in
  [`bench/web/ci_gpu.mjs`](https://github.com/TonyXTYan/SRKit/blob/main/bench/web/ci_gpu.mjs)).
- **Never a miss.** The GPU filter's margin must cover its worst `f32` error (16 ulps assumed): one frame for
  rebased arrival times; for raw `f32` events, 4 frames at 50 ly and 69 at 2,000 ly. With no margin it missed 127
  arrivals at 2,000 ly. Rebase (section 2) and the margin stays one frame.
- **SIMD in `f64` gives the same bits** as SRKit's scalar loop by default (section 8).

Measured (in Chrome and Safari): with 10⁶ events within 100 light-years and about 400 arriving each frame, the GPU
flags about 3 candidates per arrival, and one web worker settles a frame's arrivals exactly in about 1 ms, under
1 µs each. Scanning every event on the CPU instead costs 3.5–8 ms on every one of 16 workers, 30–50 times more CPU.
No arrival was missed at 100 ly, nor at 10⁴ ly once the inputs were rebased (section 2).

## 2. Work in `f32` only after re-centring in `f64`

`f32` holds about seven digits. At large coordinates that is not enough, and it fails silently. Measured:

| Case | Raw `f32` | Re-centred in `f64` first |
| --- | --- | --- |
| Gravity, 10⁵ bodies in a cluster 1,000 radii from the origin, worst body against a typical force | 62 % | 0.075 % (relative to the centre of mass) |
| Light arrivals from events up to 10⁴ ly away, one-frame margin | 63 % of arrivals missed | none missed (arrival times worked out on the CPU in `f64`, the GPU comparing small differences) |
| A vertex's emission time at t = 1,500 | 1.7 × 10⁻⁴ out (about one `f32` step at 1,500) | |

- Subtract the observer's position and time, or the cluster's centre of mass, in `f64` on the CPU, then convert.
- For a seat on a fixed course the `f64` work is needed only after a course change (10⁶ events took 26 ms on one
  thread; spread it over frames, nearest first: inferred).
- Close pairs still lose precision in `f32`: one body with a neighbour 0.021 away was 2.4 % off (measured, traced to
  rounding). Softening, or the few nearest neighbours in `f64`, removes it (inferred).
- Keep corrections that are smaller than `f32` rounding on the CPU in `f64`: in the solar system the 1PN terms are
  about 10⁻⁸ of the Newtonian force.

Measured `f32` accuracy otherwise: aberrated directions typically within 6–8 × 10⁻⁸ rad (9 × 10⁻⁷ at worst), and a median
force error of 0.2–0.3 % from the Barnes–Hut tree at 10⁶ bodies (worst 1.3–1.7 %), set by the tree, not by `f32`.

## 3. Prepare once, then batch

Measured per item, one core of a 2.3 GHz Xeon (native / WebAssembly):

| Work | One call each | Batch API | Gain |
| --- | --: | --: | --: |
| Aberration and Doppler of a star | 210 / 290 ns (`aberrate`) | 16 / 23 ns (`Aberration::apply_many`, `aberrateMany`) | 12–13× |
| A vertex of an inertial body | 181 / 243 ns (`RigidBody::seen`) | 30 / 40 ns (`InertialView::seen_many`, `body.seenBatch`) | 6× |

![Time per pass against the number of stars, log-log: one call each grows from about 1 µs at 10 stars to 129 ms at a million; the batched f32 SIMD path in WebAssembly stays about 100 times below it, at 1.1 ms for a million; the GPU kernel stays near 1.5 µs up to 10⁵ stars and takes 35 µs for a million](img/perf/aberration-scaling.svg)

Both take $1-v^2$ as $1/\gamma^2$ rather than from `v`, and both read the point's clock as $(t-t_0)/\gamma-v\cdot\xi$, so they hold
to rounding at any speed (`tests/fast_body.rs` in `srkit-core`: 400 cases against 80-digit arithmetic, up to rapidity
30 for an inertial body).

## 4. Budgets for a 120 Hz frame (8.3 ms)

At 10⁶ items, one pass, measured:

| Work | CPU | GPU |
| --- | --- | --- |
| Aberration and Doppler of stars | 1.0–1.1 ms (WebAssembly `simd128`, one core) | 0.034–0.049 ms |
| Light-cone meeting of vertices | 2.3–2.4 ms (same) | 0.059–0.063 ms |
| Barnes–Hut tree build | 132–175 ms (one core) | 0.9 ms Metal, 1.1 ms Chrome, 2.2 ms Safari |
| Gravity: a whole step (tree, quadrupole forces at θ 0.8, move), uniform cluster | | 6.2 ms Metal, 7.4 ms Chrome, 12.2 ms Safari |
| Gravity: the same, dense (Plummer) cluster | | 9.8 ms Metal |
| Gravity: direct sum | 47 s (18 cores) | 2.9–3.7 s Metal |

- **Per-item relativity is not the limit.** A million light-cone meetings plus aberration take under 0.1 ms of GPU
  time (measured). A first-person view's cost is drawing and gravity.
- **Direct-sum gravity** fits a frame up to about 2–3 × 10⁴ bodies (inferred from 10⁴ at 0.65 ms in WebGPU and 10⁵
  at 26–41 ms, measured). The tree pays from about 10⁴ bodies; below that the direct sum is as fast and has no
  tree error (measured).
- **Dense regions cost more** than uniform ones at the same count: 1.6× for a whole step at 10⁶ (9.8 against 6.2 ms)
  and 3–5× for an earlier walk (measured). A collapsing system slowed from
  6.6 to 25 ms a frame over a minute as it concentrated (measured, Metal, 10⁶).
- **Softening is needed in long runs**: without it, a close pair flung a body out within 200 frames (measured).

![A whole gravity step for a million bodies: 6.24 ms in Metal, 7.4 ms in Chrome and 12.2 ms in Safari on a uniform cluster, and 9.8 ms in Metal on a dense cluster, against the 8.3 ms frame of 120 Hz](img/perf/gravity-frame.svg)

## 5. Keep GPU results on the GPU

Reading results back in a browser costs about 0.4 ms plus 5 (Chrome) to 10 ns (Safari) an item (measured). For stars
and vertices that is more than the CPU's own SIMD path at every size measured, so a GPU pass pays only when its
output is drawn from where it is. Read back only the few flagged items of section 1.

## 6. Draw many points in their own render pass

Measured in a first-person demo built on SRKit (Chrome and Safari): 10⁵ bodies drawn as points **inside the render
pass that also draws the view's full-screen image** took 12.1 ms of GPU time a frame in Chrome, and Safari failed
at 3 × 10⁵. The **same points in their own pass** (a separate half-float target, then added to the view) reached
10⁶ at 120 frames a second in both browsers, with 2.4–3.2 ms of GPU time a frame in Chrome and 0.1–0.2 ms for the
points' own pass. The target's size did not matter (0.25 to 0.999 of the screen), nor did capping point size.

![GPU time a frame against the number of points in Chrome: in their own pass the points stay at 2.4 to 2.9 ms from 10⁴ to 10⁶; in the view's pass with HDR they reach 12.1 ms at 10⁵ and miss 120 fps; with HDR off, 7.4 ms at 10⁵ and 49.8 ms at 3 × 10⁵](img/perf/points-pass.svg)

Why it happens is inferred, not proven: on Apple's tile-based GPUs, many small blended primitives in a pass that also
holds an expensive full-screen draw may force partial renders. Other GPUs were not tried.

## 7. Two frames in flight

With one frame in flight, a GPU frame (5–6.5 ms) followed by the CPU's exact decisions (2.5–3.3 ms of round trip and
settling) just misses 8.3 ms, so only every other display frame gets a new one. With two in flight the CPU settles
one frame while the GPU runs the next: 120 frames a second, decisions 7.2–7.5 ms after each frame starts (measured,
3 × 10⁵ bodies, both browsers). A third adds little. The cost is one frame of latency on decisions, which is safe
because they are exact whenever they run.

## 8. The CPU beside a GPU frame

- **Threads** pay from about 10⁴ items: waking a pool costs 40–80 µs (measured). 18 cores gave 10–14× one core.
- **Explicit SIMD** is the CPU's big gain: 3.4–3.6× SRKit's `f64` pair loop with four `f32` lanes on one core, and
  WebAssembly with `simd128` is within 1.5× of native (measured). The compiler does not vectorise a floating-point
  sum by itself.
- **SIMD in `f64` keeps every bit.** Two lanes as two different pairs, each body's sum added in SRKit's order, no
  fused multiply-add: `simd::newton_pairs_exact64` matches SRKit's `nbody::accelerations` bit for bit, checked in CI
  on `x86_64` (SSE2) and `aarch64` (NEON) over awkward scenes
  ([`bench/tests/bitwise.rs`](https://github.com/TonyXTYan/SRKit/blob/main/bench/tests/bitwise.rs)). It costs
  nothing: 3.07 against 4.76 ns a pair at 4,000 bodies, 1.55× faster than SRKit's loop (measured, 2.1 GHz Xeon,
  SSE2, one core; NEON and `simd128` not yet timed). The older reordered loop (lanes summing one body's terms) differs
  in the last bits, by up to 1.5 × 10⁻¹⁵ of the force (measured); it is opt-in only.

![Nanoseconds per pair at 4,000 bodies on one Xeon core: SRKit's scalar loop 4.76, the bit-identical SIMD kernel 3.07, the reordered SIMD kernel 4.1](img/perf/simd-exact.svg)
- **Leave the frame's thread a fast core.** With the frame on the GPU and headroom in it, other CPU work at
  user-initiated priority on the 12 Performance cores took 76 % of the CPU at 0.4 % frames late; on every core,
  31–33 % late (measured, macOS, 3 × 10⁵ bodies).
- **Near the GPU's budget, CPU work slows the GPU.** The chip shares one power budget: at 10⁶ bodies heavy CPU work
  took the GPU from 1,509 to 1,280 MHz (measured). Then background work must drop to utility priority (inferred from
  the same runs: utility left the GPU's clock alone).
- **Results must not depend on when background work finishes**, so only the scheduling changes, never the arithmetic.

## 9. Measuring

- **Keep the page visible.** A hidden page ran 2.0–2.6× slower (measured).
- **Warm the GPU** before timing (0.2 s), and time back to back: a paced loop's GPU time measures the clock the
  governor chose, not the work (measured: 0.6 ms back to back, 2.9–5.9 ms paced, same work).
- **Ramp the size** (10, 100, 1,000, …) and check memory, pressure and heat before each step. Never start at the
  largest size.
- **Chrome's GPU timestamps** can be wrong when the end timestamp sits on a pass with no data dependency (measured:
  −0.07 ms). Put it on a pass that reads the frame's last outputs.

## Charts

The charts are drawn by
[`bench/tools/plot_performance.py`](https://github.com/TonyXTYan/SRKit/blob/main/bench/tools/plot_performance.py)
from the recorded numbers (`bench/results/scale/summary.md` and `bench/results/charts/*.csv`), and plot only
measured figures. Each names its machine, browser, date and source file.

## Not yet in the crates

The SIMD kernels, the `simd128` build and every GPU kernel are prototypes in
[`bench/`](https://github.com/TonyXTYan/SRKit/tree/main/bench), not part of SRKit's crates or bindings. CI checks the
WebGPU kernels on a software GPU against SRKit's `f64` paths, and the light-arrival filter's decisions byte for byte; the Metal code is not in CI. How they could
move into the library is a proposal in
[`bench/GPU-PLAN.md`](https://github.com/TonyXTYan/SRKit/blob/main/bench/GPU-PLAN.md).

## The exact clocks on the GPU and in SIMD lanes

A prototype in [`bench/CLOCKS-GPU.md`](https://github.com/TonyXTYan/SRKit/blob/main/bench/CLOCKS-GPU.md) (round 17)
computes the exact arrival decision itself, at 384 to 1,024 bits, in 32-bit limbs:

- **On the GPU** (WGSL, which has no 64-bit integer) it gives SRKit's answer word for word on 74,139 test inputs
  chosen to break limb arithmetic, and on the round-15 scene (measured, in CI, on a software GPU, and once by hand on
  an Apple M5 Max through Dawn on Metal). Its speed on a real GPU is not measured; of order 1 ns an event is *inferred*, against 27 ns for SRKit's check on one core, and it would
  pay only for large scans whose results stay on the GPU.
- **In CPU SIMD lanes** it is also exact, but about half as fast as SRKit's scalar check with AVX2 (measured): the
  scalar check multiplies 64-bit words with a carry flag, which vector units lack. The scalar check stays.

Either way the decision is the same integer fact, so no precision is lost; what it costs is the only question.
