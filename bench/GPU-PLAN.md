# Moving the SIMD and GPU paths into the library: a proposal

Status: proposal, 16 Dec 2026; still open on 18 Dec 2026 (none of the steps below is in the crates). Nothing here
changes the crates. The measurements it rests
on are in [`BATCH.md`](BATCH.md) (rounds 1–16) and summarised for users in
[`docs/performance.md`](../docs/performance.md). Claims marked *inferred* have not been tested.

## What has to stay true

**The precision contract (Tony, 16 Dec 2026: "if we are actually going to deploy this on GPU and SIMD ... we don't
lose any precision. Perhaps the benchmark should also check that they produce byte identical results").** Round 17
(`BATCH.md`) built and checked it:

- **Decisions are the same bytes on every path.** Which events arrive in a window, in which order, and on which exact
  millisecond tick, is the same whether every event is settled exactly, the `f64` CPU filter picks the candidates, or
  the GPU's `f32` filter does. Checked to the byte over 1,326 windows in three scenes (rest, 0.6 c and 0.3 c; 50 and
  2,000 ly), including windows whose ends sit exactly on an event's tick: `bench/tests/arrival_bytes.rs` (CI, native)
  and `bench/web/ci_gpu.mjs` (CI, the real WGSL on a software GPU).
- **The GPU filter never misses.** Its margin must cover the worst `f32` error. With 16 `f32` ulps assumed (WGSL
  allows 2.5 for `/` and `sqrt`, and fusing), that is 1 frame for rebased arrival times, 4 frames at 50 ly and 69 at
  2,000 ly for raw `f32` events: so rebase (section 4 below). With no margin the filter missed 127 arrivals in the
  2,000 ly scene's windows: the margin is what makes it safe.
- **SIMD in `f64` is bit-identical by default.** `simd::newton_pairs_exact64` gives every bit of SRKit's
  `nbody::accelerations` (Newtonian), and was faster, not slower, than SRKit's own loop: 3.07 against 4.76 ns a pair
  at 4,000 bodies (1.55×, measured on a 2.1 GHz Xeon, SSE2, one core). The bits are checked in CI on `x86_64` (SSE2)
  and `aarch64` (NEON). NEON and `simd128` speeds are not measured yet.
- **The reordered SIMD loop is opt-in and named so.** `newton_simd64` differs from SRKit in the last bits (668 of
  768 components at 256 bodies, worst 1.5 × 10⁻¹⁵ of |a|, measured) and is never a default.

**Nothing here removes, replaces or bypasses SRKit's exact integer types.** The causal clocks (`causal::Clock384`
to `Clock1024`, their `Timestamp` and `Duration`, the integer grid `GridVec`) and the exact arrival check
(`srkit_log::exact::arrival_tick`, `causal::settle_arrival`) stay as they are, on the CPU, and stay the only things
that decide "has this light arrived, and on which tick". No step below ports them to SIMD or the GPU, and no fast
path becomes the default anywhere an exact type is used today. The SIMD and GPU paths only speed up the `f64`
geometry that feeds them estimates, and the drawing. (Round 17's bench-only port of the arrival check to the GPU, in
the addendum, does not change this: it gives the same bytes and is not proposed for the crates before a real-GPU
measurement.)

The rules the steps below keep:

1. **The determinism contract holds for everything in the crates today.** The README promises the same bits on any
   IEEE 754 platform and in every browser: `libm` for transcendentals, no threads, no hash-map iteration, no fused
   multiply-add. A GPU does not give that promise (its `f32` division, square root and fused operations differ by
   vendor and driver), so **GPU results can never be part of the contract**. They are estimates for drawing and for
   choosing what to check, nothing more. "Outside the contract" means only that a GPU estimate may differ in its last
   digits between two machines; the decision made from it on the CPU, in exact integers, does not.
2. **Exact decisions stay on the CPU.** Whether light has arrived, and on which tick, is decided by
   `arrival_tick` in exact integers. A GPU pass may only propose candidates (round 15: the filter plus exact settling
   kept every checked arrival on its tick, and was 30–50× cheaper for the CPU than a scan).
3. **`f64` is the reference.** Every fast path is tested against the `f64` path it replaces, with a stated error
   bound, as `bench/tests/accuracy.rs` and `bench/web/ci_gpu.mjs` do now.
4. **Re-centre in `f64` before `f32`.** Without it, the worst body of 10⁵ at 1,000 radii had a force error of 62 %;
   with it, 0.075 %. At 10⁴ ly from the origin, raw `f32` missed 63 % of light arrivals; rebased, none (measured).
   The library should make this the only way to get `f32` data out.
5. **Results stay on the GPU.** Browser read-back costs about 0.4 ms plus 5–10 ns an item (measured), more than
   the CPU's own SIMD path for aberration and vertices at every size measured. An API that returns GPU results to
   JavaScript arrays by default would be slower than not using the GPU.
6. **Trees are checked against bounds, not bits.** The GPU tree has its own leaves (default 4) and walk; CI holds its
   median force error within 4× of the CPU octree's and checks its structure after every build. That stays.

## Proposed steps, smallest first

### 1. `f64` → `f32` packing in Rust (CPU only, inside the contract)

A small module in `srkit-core` (or `srkit-gravity` for bodies) that takes positions, velocities and event times in
`f64`, subtracts a chosen origin (the observer's event, or the centre of mass), and writes interleaved `f32` buffers
ready for upload. Pure arithmetic, so it stays deterministic. Tests: the round 5 and round 15 re-centring cases as
unit tests, with the measured errors as bounds; bit checks through `tools/bits.js`.

Bound in JavaScript as `packRelative(…)` returning a `Float32Array` view into wasm memory, so the page uploads it
without a copy. Python gets the same as a numpy array.

*Why first:* it is where most of the measured accuracy came from, it needs no GPU, and every later step uses it.

### 2. Ship the `simd128` WebAssembly build

Round 6: no case got slower with the page visible; SRKit's own N-body loop got 1.5× faster from auto-vectorisation
alone, prepared aberration 1.3×. Every browser SRKit targets supports `simd128` (inferred from current support
tables; not re-checked here). Proposal: build `srkit-wasm` with `+simd128`, keep a non-SIMD build only if a target
needs it.

To check before merging: `tools/bits.js` on both builds. Auto-vectorisation should not reorder floating-point sums
(Rust does not allow it without fast-math), so the bits should match (inferred; the check settles it).

### 3. Explicit SIMD in the N-body pair loop

`bench/src/simd.rs` runs at 3.4–3.6× the current `f64` loop in `f32` lanes and 1.4–1.6× in `f64` lanes (one core,
measured, M5 Max). Only `f64` lanes can join the crates: `f32` forces would break the reference.

Settled by round 17: the `f64` version that joins the crates is the **bit-identical** one,
`newton_pairs_exact64`. Its two lanes are two different pairs `(i, j)` and `(i, j+1)`, never two terms of one body's
sum, so every body's sum is added in SRKit's order; `√` and `/` are correctly rounded in every SIMD set, and nothing
is fused. It needs no change to the determinism contract. The reordered loop (`newton_simd64`, lanes summing
different terms of one body, fused on `aarch64`) stays in `bench/` as an opt-in, named non-bitwise, if at all.
Floating-point addition is not associative, which is why the reordered loop differs; integer arithmetic has no such
effect, and the exact clocks are not in this loop anyway. Still to do: time it on NEON and in `simd128`, and check
native against wasm with `tools/bits.js` once it is in a crate.

### 4. The WebGPU kernels as a JavaScript module

Move `bench/web/kernels.js` and `gputree.js` into an optional module beside `srkit.js` (working name
`srkit-gpu.js`), documented as outside the determinism contract. Scope for a first version:

- aberration and Doppler of a star field, and per-vertex aberration;
- Newtonian forces: direct sum below about 10⁴ bodies (no tree error, as fast), the tree above;
- the light-arrival candidate filter, which writes candidates for the CPU to settle with `arrival_tick`.

The API takes GPU buffers in and leaves GPU buffers out, so a renderer can draw from them. A read-back helper exists
for tests and small counts, and its cost is stated in its docs.

CI: keep `web/ci_gpu.mjs` on the software GPU (standard runners, no GPU) and point it at the module instead of the
bench copies. It already checks the kernels against SRKit's `f64` binding (95 checks).

Known gap to close first: small counts underfill the GPU (1,000 bodies make 4 threadgroups on a 40-core GPU). Split
each body's sources over a threadgroup below about 10⁴ bodies (inferred to help; not measured).

### 5. Native GPU only if a native user needs it

`wgpu` could run the same WGSL natively (inferred). Not proposed until a native program asks for it. The Metal code in
`bench/gpu/` stays a benchmark: it is the fastest path measured but runs only on Apple hardware and is not in CI.

## What this does not cover

- **Drawing.** How a renderer draws many points (in their own pass, two frames in flight) is the application's
  business; `docs/performance.md` gives the measured guidance.
- **Threads.** WebAssembly threads need a cross-origin-isolated page, which GitHub Pages cannot set without a service
  worker (inferred). Native threads would break "no threads" in the contract unless the split and reduction order are
  fixed. Not proposed yet.
- **1PN terms.** They stay on the CPU in `f64`.

## Open questions for Tony

1. Is a GPU module outside the determinism contract acceptable inside SRKit, or should it be a separate package?
   (Partly settled by Tony's request of 16 Dec: GPU kernels may only estimate and draw; every decision taken from
   them is exact and byte-identical to the CPU's, and CI checks it. Where the module lives is still open.)
2. ~~For explicit SIMD in the `f64` pair loop: accept results that differ in the last bits, or keep the scalar loop as
   the default?~~ Settled by Tony's request of 16 Dec ("we don't lose any precision"): the default is bit-identical
   to the scalar loop, and round 17 showed it costs nothing (it is faster). Any reordered mode is opt-in.
3. Should `packRelative` live in `srkit-core` (general) or in `srkit-gravity` (bodies only)?

## Addendum, round 17: the exact decision itself on the GPU

[`CLOCKS-GPU.md`](CLOCKS-GPU.md) ports the arrival decision (not the clocks' other operations) to WGSL in 32-bit limbs
and to CPU SIMD lanes, and checks both bytewise against `causal::arrived_at` and `classify_at` (and the vectors against
Python's unbounded integers). This does not change the plan above: in the crates the scalar CPU check stays the
reference and the decision-maker. What it adds is an option, for a later step and only after a measurement on a real
GPU: a frame's scan of many stored events could be decided exactly on the GPU, with the same answer bit for bit,
leaving the CPU to settle the exact tick of the few that arrive (a moving receiver's position at each tick needs
`f64`, which WGSL lacks). The SIMD lanes measured slower than the scalar check and are not proposed.
