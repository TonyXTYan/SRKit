# Batch speed-ups: benchmark, plan, build, repeat

> Status (18 Dec 2026): closed. This is the round-by-round log of 1 to 17, kept as it was measured; a later round
> corrects an earlier one where it says so. Every timing is indicative only (one machine, one day), and none is
> maintained. The rules it led to are in [`docs/performance.md`](../docs/performance.md); in all of them the exact
> integer clocks stay the only decision-maker, and the fast paths that feed decisions are byte-identical to the exact
> path (round 17).

Work done on many items at once (stars, vertices, bodies): where the time goes, what was changed, and what it gained.
Every change is checked against the one-at-a-time path and the oracle, and the native and WebAssembly builds still
agree to the bit (`tools/bits.js`). Numbers are nanoseconds per item on one shared 4-core Xeon at 2.3 GHz, the
median of nine batches (`src/batch.rs`; `cargo run --release --bin srkit-batch`, and `node bench_batch.js` on the
`wasm32-unknown-unknown` build). The machine is shared and drifts by up to 1.5× between runs, so the gains below are
ratios taken within one run. Raw files: `results/batch/r<round>-<target>.json`. Round 6 (below) measures every path
again on an Apple M5 Max, at sizes from 10 to 10⁶, with the GPU, both browsers and numpy beside them. Round 7
prototypes a GPU N-body pass, and round 8 moves its tree build onto the GPU.

| case | per | native before | native now | wasm before | wasm now |
|---|---|---:|---:|---:|---:|
| `optics::aberrate`, one at a time | star | 234 | 210 | 615 | 290 |
| `optics::Aberration`, prepared once (round 1) | star | – | 16 | – | 23 |
| `RigidBody::seen`, inertial | vertex | 212 | 181 | 450 | 243 |
| `InertialView`, prepared once (round 4) | vertex | – | 30 | – | 40 |
| `RigidBody::seen`, Born-rigid | vertex | 258 | 256 | 443 | 300 |
| Newtonian forces, 64 bodies | pair | 4.7 | 5.1 | 36 | 5.3 |
| Newtonian forces, 512 bodies | pair | 5.9 | 4.8 | 36 | 4.8 |
| 1PN forces, 16 bodies | body | 10,800 | 1,264 | 39,000 | 1,372 |
| 1PN forces, 64 bodies | body | 166,000 | 5,162 | 695,000 | 6,280 |
| `Worldline::send` | observer | 208 | 222 | 684 | 339 |

("wasm now" is the middle one of three runs, which differ by up to ±30%; `r4-wasm.json` holds the slowest.)

## Rounds

**1. Aberration prepared once for many stars** (`optics::Aberration`). A star field is one observer and thousands of
directions. `aberrate` recomputes `|w|`, `e^±φ` and the boost axis for each; `Aberration::new` does that once and
`apply` is then a normalisation, two dot products and a cross product:
`D = e^φ cos²(θ/2) + e^-φ sin²(θ/2)` with `cos²(θ/2) = |n + f|²/4`, `sin²(θ/2) = |n - f|²/4` (no cancellation at
any `φ`), and the seen direction `(f (e^φ c² - e^-φ s²) + f × (n × f)) / D`, from `tan(θ'/2) = e^-φ tan(θ/2)`. The
cross-product form keeps `|f|² ≠ 1` rounding out of directions near `±f`. **12× native, 13× wasm.** Agrees with
`aberrate` to 3.7 ε everywhere from `φ = 0` to 600 (beyond 600 it falls back to `aberrate`); at `φ = 300` it is the
more accurate of the two (checked against 50-digit mpmath: `aberrate` 2.6 × 10⁻¹⁴ relative, `Aberration` 10⁻¹⁶),
because `aberrate`'s `exp(φ + 2 ln cosh)` loses about `φ` ulps. JavaScript: `optics.aberrateMany(w, dirs, inverse)`.

**2. The hardware square root in WebAssembly.** On stable Rust, `libm` on `wasm32` computes square roots in
software; `f64::sqrt` from `std` compiles to the `f64.sqrt` instruction. Both are correctly rounded, so the bits are
the same (checked over 200,000 random bit patterns and the special values, and by `tools/bits.js`). `srkit-core`'s
new `std` feature (on in `srkit-wasm`) switches `math::sqrt` and `math::hypot` to it on `wasm32` only.
**1.5× to 5.5× on wasm** (Newtonian forces 5.5×, aberration 2.5×, worldline sight 1.9×); native unchanged.

**3a. The 1PN force in O(N²).** The Einstein–Infeld–Hoffmann acceleration has two three-body sums, `Σ_c G m_c/r_bc`
and `Σ_c G m_c n_bc / r_bc²` over `c ≠ b`, inside a sum over pairs `(a, b)`: O(N³). Each is a full sum over `c` minus
the `c = a` term, so the full sums are worked out once per body and the 1PN part becomes O(N²) with the same terms
(Poisson & Will eq. 9.127). **32× native and 97× wasm at 64 bodies; 8.6× and 26× at 16.** Agrees with the
three-loop form (kept in `crates/srkit-gravity/tests/eih_fast.rs`) to 0.5 ε of the largest term, over clusters of 3
to 33 bodies with mass ratios to 10⁶ and the Sun with five planets in SI; the oracle rows SR-166 to SR-168 pass.

**3b. SIMD for the Newtonian pair loop: no gain, dropped** (corrected in round 6). Building with `+simd128`
(auto-vectorisation) changed nothing measurable, and nor did rewriting the pair loop into explicit lanes of four
(bit-identical; not kept): native 4.4–5.9 ns per pair before and 4.6–6.2 after, wasm 5.5–6.1 and 5.6–6.2. The
explanation given then (the vector division and square root are no faster than the scalar ones) was wrong. Round 6
read the machine code and found that the compiler never vectorised the loop, with or without the lanes, because it
may not reorder a floating-point sum. With explicit SIMD intrinsics (`src/simd.rs`) the same loop is 2.1–2.4× faster
in `f64` and 4.8× in `f32` on one Apple core, and 3.5–3.9× in `f32` in WebAssembly with `simd128`.

**4. Retarded points of an inertial body prepared once** (`body::InertialView`). A ship's mesh is one motion and a
thousand vertices. `RigidBody::seen` works out `|w|` four times, `cosh` and `sinh` twice, `tanh` once and `e^±φ`
once per vertex; `InertialView::new` does all of that once, so a vertex costs one rotation and two square roots (the
light-cone meeting and the direction `k`). It also takes `1 - v²` as `1/γ²` instead of from `v`: the light-cone time
of a body coming at the observer is `∝ 1/(1 - v²)`, so `seen`'s rounding of `v²` costs it `γ² ε` relative. At `φ = 5`
(`γ² = 5.5 × 10³`), against 50-digit mpmath, `seen` is 4,000 ulps out and `InertialView` 0.5. **6× native, 4–6× wasm.**
Agrees with `seen` to 1.2 ε once that `γ²` is allowed for, and lands on the light cone to 64 ε at every rapidity up to
`φ = 300`, where `seen` divides by a rounded-away `1 - v²` past `φ ≈ 19`. `body_seen_batch` (JavaScript
`body.seenBatch`) now uses it for inertial bodies, so the first-person demos get it without a change of API.
(Since then `seen` takes `1/γ²` too, so the two agree to 1.4 ε at every rapidity with nothing to allow for.)

## What did not change, and why

- **Born-rigid bodies.** Each vertex has its own hyperbola, so `log` and `sinh` stay per vertex; preparing once would
  save about a third, not a factor (inferred).
- **`Worldline::send`.** Already closed form per segment; most of its time is choosing the segment and the exact
  arithmetic around it.
- **`Vec3::norm`** uses two `hypot`s (safe against overflow, slow). The prepared paths use `√(x² + y² + z²)` where the
  sizes are known to be safe and fall back to `norm` otherwise.

## The GPU: measured once, in Chrome on an Apple GPU

Round 5 ran a browser page (in the first-person demo repository, preview `dev-gpu-bench-2026-12-16`, `src/gpubench/`)
in Chrome 159 on an 18-core Mac with an Apple GPU (WebGPU adapter "apple / metal-3"), twice; the GPU numbers agreed to
3%. It runs the WebAssembly cases above, the JavaScript batch API, and two WebGPU kernels in `f32`, each checked
against the same formula in `f64`. Raw: `results/batch/r5-mac-chrome.json`.

| | GPU, `f32` | WebAssembly, `f64`, same Mac | |
|---|---:|---:|---|
| aberration and Doppler, per direction (1M directions) | 0.036 ns | 23 ns | 630× |
| Newtonian forces, 1,024 bodies, one force pass | 0.022 ms | 3.1 ms | 140× |
| the same with upload and read-back | 0.6 ms | | 5× |
| 4,096 bodies, one pass / with upload and read-back | 0.083 / 0.8 ms | 50 ms | 600× / 60× |
| 65,536 bodies, one pass / with upload and read-back | 8.0 / 9.4 ms | 13 s (scaled) | |

(The WebAssembly N-body figures are `nbody/newton_512`'s 6 ns per pair times the pairs; the 65,536 row is scaled,
not run. GPU kernel times are the difference of a long and a short submission; upload and read-back are wall time.)

**Precision, measured.** Aberration in `f32`, against `f64` from the same `f32` input directions: the seen direction
is out by at most 9 × 10⁻⁷ rad (0.2″) and typically 6–8 × 10⁻⁸ rad (0.015″) at every `φ` from 0.5 to 80; the Doppler
factor typically by 10⁻⁷ relative, and at most 9.5 × 10⁻⁶ for `φ ≥ 10`. That worst case does not grow with `φ`;
inferred, not traced: it is near the forward direction, where `|n - f|` is small and the `f32` rounding of the boost
axis `f` is a large part of it. Invisible on screen. The `f64` reference itself agrees with `optics.aberrate` to
2.2 × 10⁻¹⁵. N-body forces for 4,096 bodies about the origin: 3.9 × 10⁻⁶ relative at worst, 1.2 × 10⁻⁶ typical. The same
cluster 1,000 radii from the origin: 3.9 × 10⁻³ at worst, 4.9 × 10⁻⁴ typical. That is the coordinate problem in
`f32`: positions lose three digits to the offset, so a GPU force pass needs coordinates relative to a nearby centre.

What this settles and what it does not:

- **Per pixel and per star, for drawing:** settled. Round 1's form in `f32` is accurate to a fraction of an arc
  second and 630× faster than the prepared WebAssembly path. `e^±φ` and the axis go in as uniforms; it holds to
  `φ = 80` (`e^φ` leaves `f32` at about 88).
- **N-body on the GPU:** worth it from about 500 bodies even counting the read-back (break-even, inferred from the
  0.6 ms fixed cost against 6 ns a pair), and by 600× in the force pass alone at 4,096. But only for drawing and
  previews: in the solar system the 1PN correction (`v²/c²` ≈ 10⁻⁸ of the Newtonian force) is below `f32`'s
  rounding of the force it would be added to, so it must stay separate (as `eih_corrections` now is) and be added
  in `f64`, or the GPU pass must use double-single arithmetic (inferred 10–20× slower).
- **Determinism:** unchanged. A GPU's sums are not in a fixed order and its compiler may fuse multiply–adds
  (inferred, not tested across devices), so a GPU path is a separate, approximate one, with the `f64` CPU path the
  reference that agrees to the bit across native and wasm.
- **Ray-tracing cores:** as far as I know WebGPU exposes no ray queries, so they are still out of reach from the
  browser. Lensing in the demos is a closed-form deflection per pixel, which needs none.
- **The CPU side on this Mac:** WebAssembly in Chrome ran at about the same speed as Node on the 2.3 GHz Xeon
  (`aberrate/prepared` 17 ns, `newton_512` 6 ns a pair). Not explained: the page's timer is coarse when the page is not
  cross-origin isolated, and two runs differed by up to 40% on some cases. Native numbers on the Mac: round 6.

## Round 6: every path on an Apple M5 Max, from 10 to 10⁶ items

Run on 16 Dec 2026 on a MacBook Pro with an Apple M5 Max (18 CPU cores, 40-core GPU, Metal 4, 128 GB), macOS 27.2.1,
Rust 1.85.1, Chrome 159, Safari 27.2, Node 22.23, numpy 2.5.5 (Accelerate). Each workload ran at 10, 100, 1,000, ...
items. Before every step a system check (`tools/sysmon.sh`: memory available and pressure, swap, CPU load, GPU
utilisation, thermal state) could stop the ramp, and a step was skipped when the pass time estimated from the step
before was over a budget (30 s natively, 15 s in the browsers). No step was stopped for memory or heat. Memory was
never close: the largest run (10⁷ stars on the GPU) held 1.7 GB, and a million bodies hold 16 to 48 MB. Thermal state
reached "fair" after the CPU's million-body pass and went no further. Other load on the machine (a malware scanner at
about two cores, a few background apps) was there throughout; the multi-core figures are the ones it touches most.

New files: `src/scale.rs` (the sized cases and their accuracy checks), `src/simd.rs` (explicit NEON and `simd128`
kernels), `src/bin/scale.rs` (the native ramp), `gpu/metal_bench.swift` (native Metal), `web/` (one page for WebGPU
and both WebAssembly builds in Chrome and Safari, with its server), `numpy_bench.py`, `summarise_scale.py`, and
`tools/sysmon.sh`. Raw results: `results/scale/` (every row carries the system state before it),
`results/batch/m5-*.json` (the round 1–5 cases, three runs each) and `results/m5-clocks/` (`run_all.sh`'s
exact-clock cases). The full tables, every path at every size, are in `results/scale/summary.md`.

Paths: **scalar** is one SRKit call per item; **prepared** is SRKit's batch API (`Aberration::apply_many`,
`InertialView::seen_many`, `nbody::accelerations`); **soa64** and **soa32** are the same formulas over arrays of x, y
and z, written for auto-vectorisation; **simd64** and **simd32** are the N-body loop in explicit two-lane `f64` or
four-lane `f32` SIMD; **×18** is the same split over all cores with rayon. The GPU kernels (Metal and WGSL) are the
`soa32` formulas in `f32`. GPU "kernel" times are steady-state GPU time a pass; "with upload and read-back" includes
packing the inputs, the dispatch and reading every output on the CPU.

**One caution about the browser runs.** A page that is hidden (another tab, another desktop, minimised) is throttled,
and its threads may be moved to slower cores. Safari's first run was partly hidden, and every case in the hidden
stretch ran 2.0 to 2.6× slower, whatever the code. The page now logs every visibility change; the browser figures
below come only from runs whose rows were visible throughout, and the partly hidden run is kept beside them as
`web-safari-run1-maybe-hidden.json`.

### Headline figures: milliseconds a pass (the full tables, every path and size, are in `results/scale/summary.md`)

| | 10³ | 10⁴ | 10⁵ | 10⁶ |
|---|---:|---:|---:|---:|
| **Aberration and Doppler, stars** | | | | |
| native, scalar (`aberrate` per star) | 0.128 | 1.28 | 12.8 | 129 |
| native, prepared (`Aberration::apply_many`) | 0.0056 | 0.055 | 0.59 | 5.7 |
| native, `soa32` / ×18 cores | 0.0011 / 0.048 | 0.011 / 0.084 | 0.11 / 0.11 | 1.22 / 0.25 |
| wasm, prepared, plain / `simd128` (Chrome) | 0.0088 / 0.0066 | 0.087 / 0.067 | 0.88 / 0.70 | 8.7 / 6.7 |
| wasm, `soa32`, `simd128` (Chrome / Safari) | 0.0011 / 0.0011 | 0.010 / 0.011 | 0.10 / 0.10 | 1.12 / 1.04 |
| numpy `f64` | 0.059 | 0.41 | 3.9 | 40 |
| GPU kernel: Metal / WebGPU Chrome / Safari | 0.004 / 0.0015 / 0.0014 | 0.005 / 0.0016 / 0.0015 | 0.009 / 0.0025 / 0.0024 | 0.049 / 0.035 / 0.034 |
| GPU with upload and read-back: Metal / Chrome / Safari | 0.15 / 0.38 / 0.44 | 0.22 / 0.47 / 0.46 | 0.55 / 1.2 / 1.2 | 1.6 / 5.6 / 10.5 |
| **Ship vertices, light-cone meeting** | | | | |
| native, scalar (`RigidBody::seen`) | 0.083 | 0.89 | 8.4 | 85 |
| native, prepared (`InertialView::seen_many`) / ×18 | 0.012 / 0.036 | 0.11 / 0.094 | 1.08 / 0.20 | 11.1 / 1.2 |
| native, `soa32` / ×18 | 0.0025 / 0.045 | 0.027 / 0.088 | 0.26 / 0.10 | 2.7 / 0.42 |
| wasm, prepared (Chrome, either build) | 0.024 | 0.24 | 2.4 | 24 |
| wasm, `soa32`, `simd128` (Chrome / Safari) | 0.0023 / 0.0024 | 0.023 / 0.023 | 0.23 / 0.23 | 2.4 / 2.3 |
| GPU kernel: Metal / WebGPU Chrome / Safari | 0.005 / 0.0018 / 0.0015 | 0.006 / 0.0020 / 0.0016 | 0.012 / 0.0033 / 0.0029 | 0.063 / 0.061 / 0.059 |
| GPU with upload and read-back: Metal / Chrome / Safari | 0.63 / 0.43 / 0.34 | 0.73 / 0.53 / 0.54 | 0.54 / 1.3 / 1.7 | 1.7 / 7.3 / 16 |
| **Newtonian forces, bodies (one pass)** | | | | |
| native, SRKit `accelerations` (`f64`, pairs once) | 1.18 | 98 | 9,711 | (16 min, estimated) |
| native, `simd64` / `simd32`, one core | 0.65 / 0.29 | 68 / 27 | 6,015 / 2,843 | |
| native, `simd64` / `simd32`, ×18 | 0.22 / 0.15 | 4.9 / 2.8 | 539 / 257 | — / 46,940 |
| wasm, SRKit, plain / `simd128` (Chrome) | 1.5 / 1.1 | 152 / 100 | — / 10,361 | |
| wasm, `simd32`, `simd128` (Chrome / Safari) | 0.39 / 0.36 | 42 / 35 | 3,924 / 3,533 | |
| numpy `f64` | 19 | 1,696 | | |
| GPU kernel: Metal / WebGPU Chrome / Safari | 0.25 / 0.058 / 0.087 | 2.7 / 0.65 / 0.89 | 26 / 32 / 41 | 2,854 / 4,328 / 4,406 |
| GPU with upload and read-back: Metal / Chrome / Safari | 0.39 / 0.48 / 0.52 | 3.0 / 1.1 / 1.4 | 26 / 33 / 41 | 2,863 / 3,985 / 4,232 |
| **Newtonian + 1PN, bodies** | | | | |
| native, SRKit | 32 | 3,053 | (5 min, estimated) | |
| wasm, SRKit (Chrome / Safari, either build) | 36 / 31 | 3,450 / 3,300 | | |

Blank cells were not run: the ramp skips a step whose estimated pass is over the budget. "—" is a size that ran but
is not shown, to keep the table short. The Metal N-body pass at 10⁴ and 10⁶ varied between two runs (1.2 and 2.7 ms;
2.9 and 3.7 s, the slower one after the CPU's million-body pass had warmed the machine to "fair").

**Where a million bodies ran.** Direct-sum Newtonian forces for 10⁶ bodies, one pass: Metal in 2.9 to 3.7 s, WebGPU
in Chrome and Safari in 4.0 to 4.4 s, and the CPU on all 18 cores with `simd32` in 47 s. Nothing else was run at 10⁶:
SRKit's `f64` loop on one core would take an estimated 16 minutes, and `simd64` on 18 cores about 54 s. No path hit a
memory limit; time was the only limit.

### Where the GPU starts to win

- **When the results stay on the GPU** (drawing): from about 10⁴ items for stars and vertices against one CPU core
  with SIMD, and from about 10⁵ against all 18 cores. A million stars or vertices take 0.03 to 0.06 ms of GPU time,
  0.4 to 0.7 % of a 120 Hz frame.
- **When the CPU needs the results back**: never, for stars and vertices, at any size measured. Read-back costs about
  0.4 ms plus 5 ns (Chrome) to 10 ns (Safari) an item in the browser, and the CPU's own SIMD path is 1 to 2.4 ns an
  item on one core.
- **N-body**, with upload and read-back counted: in the browser, from about 1,000 bodies against WebAssembly with
  `simd128` (0.48 against 0.39 ms at 1,000; 1.1 against 42 ms at 10⁴). Natively, from about 10⁴ against all 18 cores
  (3.0 against 2.8 ms; at 10⁵, 26 against 257 ms; at 10⁶, 2.9 s against 47 s).

### Accuracy (against SRKit's `f64` paths; `results/scale/accuracy-native.json` and the GPU rows)

| path | aberration: direction, Doppler (max) | vertices: emission time, direction (max) | Newtonian force (max, median) |
|---|---|---|---|
| `soa64`, `simd64` | 5 × 10⁻¹⁵ rad, 6 × 10⁻¹⁵ | – | 8 × 10⁻¹⁵, 1.5 × 10⁻¹⁵ |
| `soa32`, `simd32` (CPU) | 3.6 × 10⁻⁶ rad, 4 × 10⁻⁶ | 1.7 × 10⁻⁴ (at t = 1,500), 1.7 × 10⁻⁷ rad | 1.3 × 10⁻⁵, 1.6 × 10⁻⁷ |
| GPU `f32` (Metal, Chrome, Safari alike) | 2.9 × 10⁻⁷ rad, 3 × 10⁻⁷ | 1.7 × 10⁻⁴, 1.5 × 10⁻⁷ rad | 10⁴ bodies 7 × 10⁻⁶; 10⁶ bodies 7 × 10⁻⁵, 1.4 × 10⁻⁵ |
| GPU `f32`, cluster 1,000 radii from the origin | | | raw 1.7 × 10⁻², re-centred first 10⁻⁵ |

- The `f64` fast paths agree with SRKit to a few ulps. The engine's own tests (290) and the oracle (234 rows matched,
  36 cited, 4 ambiguous, none wrong) pass on this branch; round 6 changed no engine code.
- `f32` loses absolute precision on large coordinates: the emission time is 1.7 × 10⁻⁴ out at t = 1,500, about one
  `f32` ulp of 1,500. A GPU path needs times and positions relative to the observer or a nearby centre. Measured on
  N-body: re-centring before the conversion to `f32` takes the worst error from 1.7 × 10⁻² to 10⁻⁵.
- The CPU `soa32` aberration's worst direction error (3.6 × 10⁻⁶ rad at φ = 5) is larger than the GPU's
  (2.9 × 10⁻⁷ at φ = 0.88). That is the forward direction at higher rapidity, round 5's known `f32` weak spot, not a
  difference between CPU and GPU (inferred from where it occurs).
- 1PN corrections stay in `f64` on the CPU, as round 5 said: in the solar system they are about 10⁻⁸ of the
  Newtonian force, below `f32` rounding.

### What limits a first-person renderer with very many bodies

- **Per-body relativity is cheap on the GPU.** A million light-cone meetings plus aberration and Doppler is under
  0.1 ms of GPU time. Even 10⁷ fit: 0.64 ms for stars and 0.99 ms for vertices in Metal.
- **The direct-sum force pass is the wall.** At 120 Hz (8.3 ms) the GPU fits a force pass every frame up to about
  2–3 × 10⁴ bodies (10⁴ take 0.65 ms steady in WebGPU and 1.2 to 2.7 ms in one Metal pass; 10⁵ take 26 to 41 ms). A million bodies at a high frame rate needs either
  an O(N log N) method (Barnes–Hut, particle–mesh) or forces at a lower rate than frames: each body's worldline is
  drawn in closed form every frame, and its force is updated every k-th frame. SRKit's piecewise-analytic worldlines
  suit the second (inferred; not built).
- **Small N underfills the GPU.** 1,000 bodies make 4 threadgroups on a 40-core GPU (0.25 ms where 10⁴ bodies take
  only 2.7 ms). Splitting each body's sources over a threadgroup would fill it (inferred).
- **Kernel headroom.** At 10⁶ the Metal pass ran about 3.5 × 10¹¹ body-body interactions a second, at roughly 20
  `f32` operations each, about 7 TFLOP/s. Apple's peak `f32` rate for this GPU was not measured here, so the headroom
  is unknown.
- **Read-back.** Browsers cost about 0.4 ms a read-back plus 5 to 10 ns an item, so results should stay on the GPU
  and be drawn from there. Native Metal on unified memory has no copy, and its "with upload and read-back" figures are
  mostly this benchmark's own single-threaded packing of `f64` into `f32`.
- **Frame-rate caps and visibility.** Safari caps `requestAnimationFrame` at 60 Hz on this display, and throttles a
  hidden page. The crowd test in `demo_SRKit_first_person` (`bench/CROWD-M5M-2026-12-16.md`, branch
  `claude/crowd-m5max-2026-12-16`) held 30,000 bodies at 120 fps in Chrome and 60 fps in Safari. It left 100,000 on
  GPU time (Chrome: 11.8 ms a frame, the remap pass 3.1 → 8.8 ms) and on late frames (Safari). That is the renderer,
  not the relativity: the same 10⁵ bodies' light-cone meetings take 0.003 ms here. *Corrected by round 16:* this
  said "fill and blending". It is neither fill nor the number of points, but drawing the points inside the view's
  own render pass; in their own pass, 10⁶ hold 120 fps in both browsers.

### CPU, WebAssembly and numpy

- **Explicit SIMD is the CPU's big gain** (round 3b corrected). On one core, `simd32` is 3.4–3.6× SRKit's `f64` pair loop
  and `simd64` 1.4–1.6×, even though they do every ordered pair (twice the work), and 4.8× and 2.1–2.4× the same
  loops left to the compiler. 18 cores add 10–14×; the fixed cost of
  waking the thread pool, about 40–80 µs, means threads only pay from about 10⁴ items.
- **The `simd128` build is worth shipping.** With the page visible, nothing got slower. SRKit's own N-body loop got
  1.5× faster from auto-vectorisation alone (3.0 → 2.0 ns a pair), prepared aberration 1.3×, and the hand-written
  `simd32` kernel ran at 0.7–0.8 ns a pair against 2.7–3.0 for the plain build. WebAssembly with `simd128` is within
  1.5× of native NEON on every SIMD kernel.
- **Chrome and Safari agree** to within about 15 % on most WebAssembly cases once both pages are visible (25 % on a few). Safari is
  a little faster on the exact clocks (384-bit arrival check: 38 ns against 53).
- **numpy** (`f64`, Accelerate) is 7× slower than SRKit's prepared aberration and 17× slower than its N-body loop.
  Every step is a separate pass over the arrays, with temporaries.
- **The round 1–5 batch cases on this Mac** (median of three, native / Node): `aberrate/prepared` 5.5 / 8.0 ns,
  `InertialView` 10.5 / 22 ns a vertex, Newtonian 2.7 / 2.9 ns a pair at 512 bodies, 1PN at 64 bodies 1.9 / 2.1 µs a
  body. That is 1.4–3× the Xeon's speed natively; the Node ratio is smaller.
- **Exact clocks** (`results/m5-clocks/summary.md`): SRKit's 384-bit arrival check takes 10 ns native, 57 ns in Node,
  and 38–53 ns in the browsers, against `num-bigint` at 99 ns and JavaScript `BigInt` at 76 ns (Node) and 130–140 ns
  (browsers). A worldline sighting takes 164 ns native and 175–185 ns in the browsers, 14–15× faster than the naive
  solver.

## Round 7: a GPU Newtonian force pass, prototyped

The three limits round 6 found, each fixed in a prototype and measured on the same M5 Max, in Metal (native) and
WebGPU (Chrome 159, Safari 27.2). All kernels are `f32` and are checked against the direct sum in `f64` on the CPU,
over up to 2,000 sampled bodies (300 at 10⁶ in the browsers). Code: `gpu/nbody_gpu.swift` (Metal) and
`web/nbody.html` + `web/nbody.js` (WebGPU, the same kernels in WGSL). Raw results: `results/round7/` (Metal, with the
system state before and after every step) and `results/round7/web-r7-*.json` (browsers, with the page's visibility
log). Each size was ramped from 10 with the system check of round 6 before it. Nothing came close to a limit: about
60 GB stayed available throughout, there was no swap, and the thermal state reached "fair" at most.

Two fixes to round 6's method came first. **The GPU is now warmed for 0.2 s before timing.** Round 6 timed short
passes at idle clocks: its tiled kernel took 0.25 ms at 1,000 bodies, and 0.052 ms warm. **Errors are now also given
against the typical force**: |Δa| over the median |a| of the sampled bodies. The relative error |Δa| / |a| is large
for bodies whose net force nearly cancels, such as those near the middle of a uniform cluster, and says little about
how far a body's path would go wrong.

### 1. Relative coordinates (all methods)

Positions are converted to `f32` relative to the cluster's centre of mass, worked out in `f64`. The 1PN terms stay
on the CPU in `f64`.

| cluster 1,000 radii from the origin | relative error, max / median | max error over typical force |
|---|---:|---:|
| 4,096 bodies, raw coordinates | 8.2 × 10⁻³ / 5.3 × 10⁻⁵ | 4.6 × 10⁻² |
| 4,096 bodies, re-centred | 9.0 × 10⁻⁶ / 8.1 × 10⁻⁷ | 9.5 × 10⁻⁵ |
| 10⁵ bodies, raw coordinates | 4.5 × 10⁻² / 7.9 × 10⁻⁵ | **0.62** |
| 10⁵ bodies, re-centred | 5.5 × 10⁻⁵ / 3.8 × 10⁻⁶ | 7.5 × 10⁻⁴ |

Without re-centring, the worst body at 10⁵ is off by 62 % of a typical force. With it, the result is as good as a
cluster at the origin.

### 2. Filling the GPU at small N: the split kernel

The tiled kernel runs one thread a target, so 1,000 bodies make 4 threadgroups for a 40-core GPU. The split kernel
runs a 2D grid of targets × S slices of the sources. Each slice writes a partial sum, and a second pass adds the
slices in a fixed order, so the result does not depend on scheduling. S is swept (1, 2, 4, ...) and the fastest is
kept.

| bodies | tiled: Metal / Chrome / Safari (ms) | split: Metal / Chrome / Safari (ms) | best S (Metal) | gain, Metal |
|---:|---:|---:|---:|---:|
| 1,000 | 0.052 / 0.059 / 0.089 | **0.011** / 0.014 / 0.020 | 8 | 4.9× |
| 3,000 | 0.154 / 0.171 / 0.256 | **0.029** / 0.069 / 0.049 | 16 | 5.4× |
| 10,000 | 0.571 / 0.662 / 0.893 | **0.222** / 0.721 / 0.768 | 32 | 2.6× |
| 30,000 | 2.92 / 4.16 / 4.54 | **2.14** / 7.64 / 6.65 | 16 | 1.4× |
| 100,000 | 25.7 / 38.0 / 40.1 | 24.7 / 71 / 69 | 32 | 1.0× |

The tiled direct sum at 10⁶ took 3.0 s in Metal, 6.2 s in Chrome and 5.3 s in Safari (Safari's
first try at that step was hidden for 3 s and was rerun visible).

In Metal the split kernel wins up to about 3 × 10⁴ bodies, and a direct sum then fits a 120 Hz frame (8.3 ms) up to
about 3–5 × 10⁴. In the browsers it wins by 3–4× at 1,000 to 3,000 bodies. From 10⁴ up, its browser timings moved
between the slice sweep and the final measurement (at 10⁴ in Chrome, 0.47 ms at S = 2 in the sweep and 0.72 ms
after), so above 3,000 the browser figures say "no reliable gain", not "slower". Its errors are those of the tiled
kernel.

### 3. Barnes–Hut: an octree on the CPU, walked on the GPU

- **The tree** is built on the CPU: Morton codes (21 bits an axis in Swift, 16 in JS), a sort, then an octree with
  leaves of at most 16 bodies and a monopole (mass and centre of mass, in `f64`, then `f32`) at every node.
- **The walk** runs on the GPU, one thread a body, in Morton order, without a stack. Each node stores the index of
  the node after its subtree, so "open" is the next node and "accept" jumps.
- **The acceptance rule:** a node counts as one mass when its side l < θ d and the body is outside its box, with d
  the distance to its centre of mass.

The JS tree builder was checked separately: every body sits in exactly one leaf, the walk ends, and a CPU walk of it
matches the direct sum to the same error as the Swift tree.

**Uniform cube**, GPU time a pass in ms (Metal / Chrome / Safari) and CPU tree build:

| bodies | θ = 0.5 | θ = 0.7 | tree build: Swift / JS (ms) | direct sum, Metal (ms) |
|---:|---:|---:|---:|---:|
| 10⁴ | 0.50 / 0.61 / 0.84 | 0.22 / 0.27 / 0.36 | 0.9 / 3–4 | 0.57 |
| 10⁵ | 1.57 / 2.03 / 2.46 | 0.62 / 0.88 / 1.01 | 12.5 / 31–38 | 25.7 |
| 3 × 10⁵ | 6.0 / 7.9 / 9.2 | 2.35 / 3.71 / 3.91 | 34 / 85–92 | 225 |
| **10⁶** | **15.0** / 24.7 / 25.4 | **5.8** / 9.0 / 10.0 | 154 / 311–435 | 3,041 |

**Plummer sphere** (centrally concentrated, like a star cluster), Metal only:

| bodies | θ = 0.5 | θ = 0.7 | tree build (ms) |
|---:|---:|---:|---:|
| 10⁵ | 6.9 | 2.6 | 11 |
| 3 × 10⁵ | 22.9 | 7.1 | 33 |
| 10⁶ | 70 | 17.7 | 139 |

**Accuracy** (Metal and both browsers agree to two figures):

| θ | relative error, median | max error over typical force |
|---:|---:|---:|
| 0.5 | 5 × 10⁻⁴ to 1.3 × 10⁻³ | 1.3 × 10⁻³ to 5.9 × 10⁻³ |
| 0.7 | 1.7 × 10⁻³ to 4 × 10⁻³ | 5 × 10⁻³ to 3 × 10⁻² |
| direct sum, `f32` | 10⁻⁷ to 10⁻⁵ | 10⁻⁶ to 10⁻³ |

These are usual figures for a monopole-only tree. A quadrupole term at every node would cut them by roughly 10× at
the same θ (inferred, not built).

### What this gives the renderer

- **A million bodies fit a 120 Hz frame on the GPU**: Barnes–Hut at θ = 0.7 walks 10⁶ bodies of a uniform cluster in
  5.8 ms in Metal and 9–10 ms in the browsers. At θ = 0.5 it fits 60 Hz (15 ms in Metal, 25 ms in the browsers).
- **Concentrated clusters cost 3–5× more** (Plummer, 10⁶: 18 ms at θ = 0.7), because the dense core puts many bodies
  in few leaves. Smaller leaves there, or a leaf size that depends on depth, are untried.
- **The tree build is now the wall** (round 8 moves it to the GPU: 0.9 ms). It takes 140–155 ms on one CPU core in Swift and 310–435 ms in JS for 10⁶
  bodies. It has to move to the GPU (a Morton sort and a radix-tree build, Karras 2012). Failing that, it can be
  rebuilt every k frames on a worker while the node masses and centres are refitted each frame, which a body's
  closed-form worldline makes cheap (inferred).
- **Below about 3 × 10⁴ bodies, use the split direct sum.** It is exact to `f32`, deterministic in its summation
  order, and 0.01–2 ms. Barnes–Hut only pays from about 10⁴ bodies (cube: 0.50 against 0.22 ms at 10⁴ for split
  against θ = 0.5; 1.6 against 25 ms at 10⁵).

### The one large error at 10⁶, traced

At 10⁶ the browsers' tiled pass had one sampled body of 300 off by 2.4 % of a typical force. That is 2.4 × 10⁻²,
against 3 × 10⁻⁴ for the worst of Metal's 2,000 samples, which are a different set of bodies. Chrome and Safari agree
on it exactly, and `tools/f32_outlier.py` reproduces it: the same bodies in numpy, the GPU's `f32` arithmetic summed
in the same order, give 2.426 × 10⁻² against the browsers' 2.425 × 10⁻².

The body (index 96,657) has a neighbour 0.021 away, whose pull alone is about 47× a typical force. Rounding the
positions to `f32` (about 6 × 10⁻⁶ at a size of 100) moves that separation, and `f32` rounding of its 1/r³ adds to
it, which sets the whole sum 2.4 % of a typical force off. Rounding the separations alone gives 4.9 × 10⁻³. The four
next-worst sampled bodies have no neighbour closer than 0.14 and are within 2 × 10⁻⁵.

So this is `f32` at a close pair, not a bug. Softening, or adding the few nearest neighbours' pull in `f64`, would
remove it. Any `f32` force pass has it, the tree walk included, since its leaves are direct sums.

## Round 8: the Barnes–Hut tree built on the GPU

Round 7 left the tree build on one CPU core, at 132–175 ms for 10⁶ bodies against 6–57 ms for the walk. Round 8
builds the tree on the GPU in Metal (`gpu/nbody_gpu.swift`, methods `gbh` and `gbo`), in one command buffer of
these passes:

1. **Keys**: a bounding box (SIMD-group min and max, then atomics), then a 30-bit Morton code a body (10 bits an
   axis).
2. **Sort**: a radix sort of the codes with the body indices, four passes of 8 bits. Each pass counts digits per block
   of 1,024 keys, prefix-sums the counts, then scatters stably (ranks within a SIMD group from ballots).
3. **Sums**: the bodies are gathered into Morton order. Mass and mass × position are prefix-summed as exact 64-bit
   integers (mass in units of 2⁻¹⁶, position in 2⁻²⁰ of the root box's half side).
4. **Nodes**: a binary radix tree (Karras 2012), one thread an internal node, n − 1 nodes. Each node knows its range
   of bodies. Its box is the octree cell of its codes' common prefix. Its mass and centre of mass are two differences
   of the prefix sums. Its "next node after this subtree" (rope), used by the stackless walk, depends only on the last
   body of the range.
5. **Relink** (`gbo` only): see below.

Every size was checked on the CPU after the build:
- the keys are sorted and the order is a permutation;
- a walk that opens every node visits every body once, in order;
- the root's mass is the total.

All passed, at every size, for all three distributions. Times are the medians of 9–15 builds after a 0.2 s warm-up.
Raw: `results/round8/`.

### What a binary tree costs, and the fix

Walked as it is (`gbh`), the binary tree was slower and less accurate than round 7's octree. At 10⁶ bodies in a cube
and θ = 0.5, the walk took 25 ms against 15 ms. The median error was 1.3 × 10⁻³ against 4.6 × 10⁻⁴, and the gap grew
with n: it was equal at 10³ and 2.8× at 10⁶.

The cause is a binary node that holds only part of an octree cell. It carries the whole cell's box, but its centre of
mass sits towards its own side. It can therefore pass the opening test (l < θ d) while the full cell would be opened,
and be used as one mass with an extent of about 0.7 θ d instead of the octree children's 0.4 θ d.

`gbo` uses a node as one mass only when it is a full octree cell. A full cell is one whose parent's common prefix
ends above the cell's level, which the build can tell from two neighbouring keys. This accepts exactly the octree's
nodes, and the errors became the CPU octree's to two or three figures:

| 10⁵ bodies, cube | median error, θ 0.5 | max over typical, θ 0.5 | median error, θ 0.7 |
|---|---:|---:|---:|
| CPU octree (round 7's `bh`) | 8.79 × 10⁻⁴ | 2.38 × 10⁻³ | 2.71 × 10⁻³ |
| GPU tree, `gbo` | 8.77 × 10⁻⁴ | 2.38 × 10⁻³ | 2.71 × 10⁻³ |

To avoid paying for the partial cells in between, the relink pass points every link past them. A walk always opens a
partial cell, so each link can go straight to the first full cell, small leaf or single body down its left side.
Within one octree level that chain is at most two nodes long.

### Times (Metal, ms; CPU octree in the same runs)

**Uniform cube**:

| bodies | build: GPU | build: CPU | walk θ 0.5: CPU tree / GPU tree | walk θ 0.7: CPU tree / GPU tree | **GPU build + walk, θ 0.7** |
|---:|---:|---:|---:|---:|---:|
| 10⁴ | 0.07 | 0.8 | 0.50 / 0.41 | 0.22 / 0.20 | **0.27** |
| 10⁵ | 0.11 | 10–11 | 1.54 / 1.66 | 0.64 / 0.72 | **0.82** |
| 3 × 10⁵ | 0.24 | 35–41 | 5.9 / 6.4 | 2.4 / 2.7 | **2.9** |
| 10⁶ | 0.91 | 132–168 | 15.1 / 18.7 | 5.8 / 7.9 | **8.8** |

**Plummer sphere**:

| bodies | build: GPU | build: CPU | walk θ 0.5: CPU tree / GPU tree | walk θ 0.7: CPU tree / GPU tree | **GPU build + walk, θ 0.7** |
|---:|---:|---:|---:|---:|---:|
| 10⁵ | 0.11 | 11–12 | 6.7 / 6.2 | 2.5 / 2.6 | **2.7** |
| 3 × 10⁵ | 0.24 | 37–39 | 22.1 / 21.7 | 6.7 / 7.1 | **7.4** |
| 10⁶ | 0.91 | 157–175 | 54.9 / 57.2 | 15.3 / 17.0 | **17.9** |

The cluster placed 1,000 radii from the origin gave the cube's figures to within run-to-run noise, since the bodies
are re-centred first.

The build at 10⁶, pass by pass, each in its own command buffer:

| keys | sort | sums | nodes | relink |
|---:|---:|---:|---:|---:|
| 0.08 | 0.21 | 0.27 | 0.17 | 0.12 |

Below about 10⁵ bodies the build is a flat 0.04–0.1 ms, set by the 30 or so dispatches rather than the work.

### What it gives

- **A 145–190× faster build**: 0.91 ms against 132–175 ms at 10⁶. With the tree rebuilt every frame, the whole force
  pass at θ = 0.7 takes 8.8 ms for a uniform million (just over a 120 Hz frame, 8.3 ms) and 2.9 ms at 3 × 10⁵. A
  million-body Plummer cluster takes 17.9 ms (60 Hz).
- **The walk is now the cost.** On the GPU-built tree it is up to 8% faster to 12% slower than on round 7's octree
  at 10⁵ to 3 × 10⁵, within the run-to-run spread, and 4–36% slower at 10⁶ (cube at θ = 0.7: 7.9 against 5.8 ms). The likely reason is that the small leaves are cut
  differently: a binary node of 16 or fewer bodies need not be a whole cell (inferred, not profiled).
- **Node masses are deterministic.** The prefix sums are integer, so every node's mass and centre of mass are the
  same bits whatever order the GPU's threads ran in. The walk's `f32` sums are in a fixed order per body. So the force
  pass gives the same bits on the same GPU and driver every time (inferred from the design; not tested across
  devices).
- **Limits.**
  - The fixed-point sums overflow near 9 × 10⁷ bodies at masses up to 1.5. Masses over a wide range would need the
    scale chosen per frame (inferred).
  - Codes of 10 bits an axis stop splitting at 1/1,024 of the box. Bodies closer than that share a code and are split
    by index, which is correct but gives no spatial gain.
  - Timings start with the bodies already in GPU memory, `f32` and re-centred. On Apple's shared memory the upload is a
    copy, but 16 MB a frame at 10⁶.
  - WebGPU: ported (`web/gputree.js`, methods `gbo` and `gbo0.7` on `web/nbody.html`): builds in 2.0–2.2 ms at 10⁶ in Chrome and Safari; its walk sometimes runs 2–3× slow, cause open. See below.

### The WebGPU port, timed in Chrome and Safari

The same passes in WGSL, with two changes:
- **Sums:** WGSL has no 64-bit integers, so the fixed-point sums are pairs of `u32` with a carry.
- **Scatter:** SIMD-group ballots exist only behind the optional `subgroups` feature, so the stable scatter ranks the
  keys of a 256-key block by eight one-bit splits in workgroup memory. That works in every WebGPU browser.

The first check ran in the Claude app's built-in Chromium 156 (`results/round8/web-check-builtin-browser.json`). The
timed runs (16 Dec, 13:50–14:20) are Chrome 159 and Safari 27.2 with the page visible throughout (every row logs
`hidden: false`). In every run the tree passed the structure checks at every size, 10 to 10⁶. Its errors matched
the JS-built tree's (`bh`) to two or three figures, for example a median of 8.8 × 10⁻⁴ at 10⁵ (cube, θ = 0.5).

The machine was not idle. With none of this running, other apps held the CPU at 250–900 % (fileproviderd and one
menu-bar app at a full core each) and the GPU at 17–35 % busy, and the thermal state went from 0 to 1 during the
session. A native Metal run in the middle of the session gave the same times as round 8's quiet runs: walk θ 0.7 at 10⁶ 7.84 ms
for `gbo` against 7.9, 5.88 ms for `bh` against 5.8 (`metal-calib-chrome-day.jsonl`). That load is therefore not
what slows the browsers below.

**Build** (ms, median over runs and both θ; JS builder in the same runs):

| Bodies | Chrome GPU build | Safari GPU build | JS build (Chrome) | JS build (Safari) |
|---:|---:|---:|---:|---:|
| 10⁴ | 0.12 | 0.15 | 3–4 | 2.7–3.2 |
| 10⁵ | 0.25 | 0.31 | 29–34 | 28–29 |
| 3 × 10⁵ | 0.58 | 0.69 | 83–103 | 77–92 |
| 10⁶ | 2.0 | 2.2 | 321–392 | 286–327 |

At 10⁶ the stages take, in Chrome and then Safari (ms):

| Browser | keys | sort | sums | nodes | relink |
|---|---:|---:|---:|---:|---:|
| Chrome | 0.05 | 1.53 | 0.28 | 0.19 | 0.21 |
| Safari | 0.10 | 1.36 | 0.29 | 0.17 | 0.20 |

The sort is 60–75 % of the build and 6–7× Metal's 0.21 ms. Everything else is within 1.5× of Metal. So in a
browser the tree costs 2 ms a frame at 10⁶, against 130–200× that for the JS builder.

**Walk, uniform cube** (ms; Chrome is the range over three runs, Safari one run):

| Bodies | Chrome `bh` θ 0.5 | Chrome `gbo` θ 0.5 | Chrome `bh` θ 0.7 | Chrome `gbo` θ 0.7 | Safari `bh` / `gbo` θ 0.5 | Safari `bh` / `gbo` θ 0.7 |
|---:|---:|---:|---:|---:|---:|---:|
| 10⁴ | 0.59 | 0.44 | 0.26 | 0.21 | 0.84 / 0.63 | 0.36 / 0.30 |
| 10⁵ | 1.94–1.98 | 1.90–3.04 | 0.79–0.80 | 0.82–1.06 | 2.45 / 2.39 | 0.99 / 1.03 |
| 3 × 10⁵ | 7.1–7.4 | 7.2–16.2 | 2.92–2.98 | 3.2–6.6 | 9.8 / 9.1 | 3.6 / 3.8 |
| 10⁶ | 18.6–19.8 | 32–57 | 7.5–7.7 | 16–36 | 23.3 / 26.0 | 9.0 / 13.4 |

**Walk, Plummer** (ms):

| Bodies | Chrome `bh` / `gbo` θ 0.5 | Chrome `bh` / `gbo` θ 0.7 | Safari `bh` / `gbo` θ 0.5 | Safari `bh` / `gbo` θ 0.7 |
|---:|---:|---:|---:|---:|
| 10⁵ | 9.5–10.7 / 9.2–9.9 | 3.2 / 3.3–4.0 | 10.4 / 9.3 | 4.0 / 4.0 |
| 3 × 10⁵ | 30–33 / 26–30 | 8.4–9.3 / 8.4–8.7 | 34 / 32 | 10.3 / 10.4 |
| 10⁶ | 67–74 / 82–101 | 19.5–25.6 / 20.3–25.5 | 84 / 94 | 23.9 / 24.8 |

What this shows:
- **Up to 10⁵ the GPU-built tree is as good as the JS-built one in both browsers**, and the frame no longer pays the
  30 ms CPU build. At 10⁵, θ 0.7, build plus walk is about 1.1–1.4 ms in either browser.
- **Above 10⁵, Chrome's `gbo` walk on the uniform cube was slow and unsteady in these runs.** At 10⁶ it took
  32–57 ms (θ 0.5) and 16–36 ms (θ 0.7) over three runs, while the JS-built tree's walk varied by less than 7 %.
  This was the machine's state, not the tree. See "Chrome's slow walk, traced" below: on a quiet machine the same
  walk takes 8.7–11.3 ms (θ 0.7).
- **A timing fix on the page.** The first Chrome run used a 0.2 s warm-up, and the same 10⁶ walk read 10.4 ms once
  and 33.6 ms the next time (`web-r8-chrome-repeat.json`). The page now warms up for at least 0.5 s, until three
  runs in a row agree to 10 % (at most 3 s), and takes the median of 7 single runs. The later runs (`-b`, `-c`,
  Plummer, Safari) used it.
- **Safari.** It builds 10–25 % slower than Chrome. Its `gbo` walk follows `bh` within 10 % except at 10⁶ cube
  θ 0.7 (13.4 against 9.0 ms).

Raw: `results/round8/web-r8-*.json` (`-large2` and `-repeat` are the diagnostic reruns).

### Chrome's slow walk, traced

The laptop crashed and rebooted after the runs above, for a reason unrelated to the benchmark. The trace was run
afterwards with `web/walkdiag.html`. That page builds the tree once at 10⁶ and then walks it in turn on three versions
of the same tree:
- **A:** the GPU-written buffers, as `nbody.js` uses them.
- **B:** the same bytes read back and uploaded from the CPU, as the JS-built tree's buffers are.
- **C:** B with the nodes renumbered depth-first, the JS tree's order.

Each sample is timed by the wall clock and by WebGPU timestamp queries. All three give identical forces.

| Run (10⁶, θ 0.7, GPU ms per walk; median of 10–12) | A | B | C |
|---|---:|---:|---:|
| Quiet GPU, one submission | 8.9 | 9.0 | 8.8 |
| Under load after the reboot (GPU 99 % busy before the run) | 15.7 | 15.8 | 15.7 |
| Quiet, one submission per pass, each awaited (as `nbody.js`) | 12–13 (page hidden part of the time) | same | same |
| Quiet, one submission per pass, after 4 s of building (as `nbody.js`) | 8.8 | 8.9 | 8.8 |

Neither the buffers' origin nor the node order changes the walk's speed, steady or under load. `nbody.js` now also
records the GPU timestamp time of each force pass (`gpu_ms_timestamp`; `?ts=0` turns the feature off). On the quiet
machine it gave (ms, two runs each; with and without the timestamp feature):

| Bodies | `gbo` θ 0.5 | `bh` θ 0.5 | `gbo` θ 0.7 | `bh` θ 0.7 |
|---:|---:|---:|---:|---:|
| 10⁵ | 1.89–1.94 | 1.94–1.96 | 0.81–0.83 | 0.78–0.79 |
| 3 × 10⁵ | 7.15–7.35 | 7.09–7.27 | 3.00–3.07 | 2.91–2.97 |
| 10⁶ | 20.9–26.3 | 18.5–19.2 | 8.7–11.3 | 7.35–7.55 |

Wall clock and timestamps agree within 4 % in every row. At 10⁶ the GPU-built tree walks 10–55 % slower than the
JS-built one, close to Metal's 24–36 % (the binary tree's partial cells). It is equal up to 3 × 10⁵.

Outside GPU work does slow every walk (1.8× under load). Before the crash something held the GPU at 17–35 %. After
it, Spotlight was re-indexing, and Safari had restored two round 7 tabs, one of which re-ran the 10⁶-body direct sum
at 14:52 (those tabs are now closed). But outside work is not the whole story, as the quiet reruns showed.

### Quiet reruns: an intermittent slow state, open

Chrome Plummer and Safari were rerun at 15:05–15:36 with the GPU idle before each run (0 % in most rows), thermal
state 0, on AC power in High Power mode. Some `gbo` rows were still 2–3× slow. Examples:
- Chrome Plummer, second run, gbo θ 0.7 at 10⁶: 61.9 ms, against 21.0 ms in the first run;
- Safari cube, gbo θ 0.5 at 3 × 10⁵: 32.5 ms, against 8.9 ms for `bh`.

What is known about these slow rows:
- **The GPU itself runs slower.** The timestamp time agrees with the wall clock in the slow rows, and the same row's
  build stages are slow too: Chrome's sort at 10⁶ takes 1.7–4.1 ms instead of 1.13. Over all runs, slow walks
  and slow stage times come together. The full build, timed first, is always normal (1.9–2.1 ms in Chrome).
- **The tree is the same every time.** Fifteen rebuilds at 10⁶ gave the same hash of nodes and links, the same
  549,916 partial cells and walks of 8.7–8.9 ms (`web-diag-rebuild-chrome.json`).
- **Light GPU load does not trigger it.** Three seconds of tiny awaited submissions before the walk, as the
  stage-by-stage timing does, left it at 8.65 ms (`web-diag-lowload-chrome.json`).
- **It hits `gbo` rows far more often than `bh` rows,** in both browsers, and once a sweep goes slow it tends to stay
  slow for its larger sizes. A `gbo` row spends seconds in GPU-bound timing loops. A `bh` row's walk follows a
  300 ms CPU build. A power or clock policy reacting to sustained GPU load fits that, but is not shown.

`nbody.js` now times the walk straight after the full build, and the stage timings and the structure check after
it. With that order (`r8w-*`), both Chrome Plummer runs that completed were steady, and `gbo` walked within 3 % of
`bh` (θ 0.5) and 6 % (θ 0.7) at 10⁶. Safari's cube still went slow at 3 × 10⁵ and above. One Chrome Plummer run
(`r8w-chrome-plummer`) stalled after `gbo0.7` at 10⁴ and posted nothing more for 12 minutes. A dispatch that did not
finish and a stuck page are not told apart. The walk has no step limit, so a step cap is worth adding before the
renderer uses it.

Steady figures at 10⁶ in the browser, slow-state rows left out (ms; all runs, before and after the crash):

| Case | Chrome `gbo` / `bh` | Safari `gbo` / `bh` |
|---|---:|---:|
| Cube, θ 0.5 | 20.9–26.3 / 18.5–19.2 | 26.0 / 22.9–23.3 |
| Cube, θ 0.7 | 8.7–11.3 / 7.35–7.55 | 13.4–16.7 / 9.0–9.2 |
| Plummer, θ 0.5 | 65.7–71.3 / 66.5–68.6 | 92.7–94.2 / 83.2–86.4 |
| Plummer, θ 0.7 | 20.5–21.0 / 18.7–19.3 | 24.4–24.8 / 23.1–23.9 |

The lowest figure of each case is a lower bound for that browser. The slow state is not explained, so these are not
yet the times a game would see. Next: hold one sweep at a fixed size for a minute and log the GPU timestamp and the
GPU's power state each second (`powermetrics` needs an administrator password, so that run is the user's). Raw:
`results/round8/web-diag-*`, `web-r8-chrome-{ts,nots,quiet,postboot}.json`, `web-r8q-*` and `web-r8w-*`.

### A step cap on every tree walk

Every tree walk follows links until an end marker, and before this change nothing bounded the number of steps. A bad
tree, for example a link that points back up the tree, would have kept the GPU busy until the browser dropped the
device or macOS reset the GPU. That is a risk a renderer cannot carry. Each walk (`bh` and `gbo` in WGSL; `bh` and
`bh2` in MSL) now stops after 4n + 8 steps and sets `acc.w = 1`. A correct walk visits each node and body at most
once, under 2n steps. The pages and `gpu/nbody_gpu` report the count of flagged walks as `walk_capped`. The relink's
skip loop stops after 128 steps; stopping there only trims less, and the walk stays correct.

Leaf loops:
- **GPU-built tree:** its leaf test already limits a leaf to 16 bodies, and WGSL keeps every array read in bounds,
  so its WGSL leaf loop needs nothing more.
- **JS-built tree:** its WGSL walk flags a leaf of more than 16 bodies as bad.
- **MSL:** it does not bounds-check, so both MSL walks clamp the leaf range to 0…n−1.

A first WGSL version also clamped every leaf loop. That cost 25 % in Chrome on both trees, so it was taken out.

Tests (`CORRUPT_TREE=1 gpu/nbody_gpu gbo0.7 …`; `walkdiag.html?corrupt=1`): every node's rope is pointed back at the
root, so no walk can end. Results:
- Metal: every walk was flagged (100 of 100 bodies, 1,000 of 1,000 and 10,000 of 10,000), and the pass ended (22 ms
  at 10⁴).
- Chrome: 10,000 of 10,000 walks flagged, and the pass ended in 24 ms.

With correct trees, no walk was flagged and the errors did not change. Costs at 10⁶:

| Walk | Before | With the cap |
|---|---:|---:|
| Metal `gbo` θ 0.7 | 7.84–7.9 ms | 8.00 ms |
| Metal `bh` θ 0.7 | 5.8–5.88 ms | 5.93 ms |
| Chrome `gbo` θ 0.7 | 9.0 ms | 9.3 ms |
| Chrome `gbo` θ 0.5 | 22.5 ms | 22.2 ms |
| Chrome `bh` (JS-built), at 10⁵ and 10⁶ | — | 3–8 % slower, from its leaf check |

Raw: `results/round8/web-r8-chrome-cap*.json`, `web-diag-captest*-chrome.json`.

## Round 9: five ways to speed up the walk, and the slow state explained

Round 8 left the walk as most of a frame at 10⁶ bodies (8–22 ms, against a 1–2 ms build). Round 9 tried five ideas,
first in Metal and then in WebGPU where they paid. It also traced round 8's unexplained 2–3× slow state. Branch
`claude/gpu-round9-2026-12-16`.

All timings come from one quiet block (16:14–16:29, `tools/run_r9.sh`), with the laptop idle, the pages visible and
`powermetrics` sampling the GPU every 0.5 s (`results/round9/powermetrics-gpu.csv`; thermal pressure "Nominal" in
every sample). Errors are against the f64 direct sum, as in rounds 7 and 8. Every walk finished under the step cap
(`walk_capped` 0), and every tree passed its structure check.

### The slow state: the GPU's clock, not the tree

The cause is the GPU clock. While the GPU was 100 % busy, its clock fell from 1,620 MHz to 400–1,200 MHz for seconds at a time, at nominal
thermal pressure. The slow rows are the rows that ran at a low clock (median busy clock in each row's time window):

| Row at 10⁶ (cube) | Walk | Median busy clock (lowest) |
|---|---:|---:|
| Safari `gqo0.8` | 8.3 ms | 1,613 MHz (1,553) |
| Chrome `gqo0.8` | 15.4 ms | 1,164 MHz (407) |
| Chrome `gbo0.7` | 9.5 ms | 1,605 MHz (975) |
| Chrome `gbo` (θ 0.5) | 66.3 ms | 954 MHz (392) |
| Chrome Plummer `gbo` (θ 0.5) | 147.9 ms | 944 MHz (642) |

Across the block, 11–46 % of the browsers' busy samples (by step) were below 1,400 MHz. In Metal the lowest busy clock was 1,175
MHz, and a one-minute Metal soak at 10⁶ was steady (`gbo0.7` 7.95–8.14 ms, `bh0.7` 5.93–6.11 ms, 15 runs each).
Chrome's one-minute soak slowed after 30 s, both trees alike (`bh0.7` 8.2 → 15.2 ms), as its clock fell from 1,620 to
692 MHz within each busy stretch. The pattern fits a clock policy that reacts to sustained, bursty load: the browsers
submit many short command buffers and wait between them. Rows that keep the GPU busy for seconds (the `gbo` rows'
timing loops) were hit most, which is why round 8 saw it mostly in `gbo` rows. The user's own use of the laptop during
round 8's runs would have added to it. macOS offers apps no way to hold the GPU clock (inferred; Xcode can only
induce lower performance states for testing). For the renderer, this means:
- give the GPU one command buffer per frame;
- measure frame times in a real frame loop over minutes, not in short bursts;
- budget for a clock 25–40 % below peak.

### 1. Quadrupole moments (`gqo`; Metal and WebGPU): the gain

Each node now also stores Q = Σ m(3 d dᵀ − |d|² I) about its centre of mass, and an accepted cell adds
−Q d / r⁵ + (5/2)(d·Q·d) d / r⁷. The build differs by backend:
- **Metal:** one thread per body climbs the tree. At each node the second child to arrive combines both children
  (parallel-axis rule), using an atomic counter and device-scope fences. It costs 0.31 ms at 10⁶.
- **WebGPU:** it has no device-scope fences, so the tree is built level by level instead. Each pass finishes the nodes
  whose children were finished in an earlier pass, with done flags kept in two buffers that swap. It costs 0.9–1.5 ms
  at 10⁶.

The root's Q matches a direct f64 sum to 3 × 10⁻⁶–4 × 10⁻⁵ (f32 rounding).

WebGPU needs as many passes as the tree is deep. 32 passes covered the uniform cube but not Plummer at 10⁵ and above:
its dense core shares Morton codes, which deepens the tree. The page's check (`quad_root_done`) caught it, and with
64 passes, the default, every root was finished (`web-r9-check-plummer64.json`).

Metal, 10⁶ bodies, walk ms (median / max error):

| Case | Monopole | Quadrupole | Speed-up |
|---|---|---|---:|
| Cube, accurate | θ 0.5: 18.7 (4.7e-4 / 1.4e-2) | θ 0.6: 13.8 (5.6e-4 / 1.0e-2) | 1.35× |
| Cube, loose | θ 0.7: 8.0 (1.8e-3 / 3.4e-2) | θ 0.8: 6.7 (3.0e-3 / 2.0e-2) | 1.19× |
| Plummer, accurate | θ 0.5: 57.5 (4.3e-4 / 5.0e-3) | θ 0.6: 32.3 (5.2e-4 / 5.0e-3) | 1.78× |
| Plummer, loose | θ 0.7: 17.6 (1.8e-3 / 2.6e-2) | θ 0.8: 14.8 (1.9e-3 / 1.1e-2) | 1.19× |

At equal error, quadrupoles walk 1.2–1.8× faster, or give 2–7× lower worst-case error at the same θ. In the loose
cube case the median error is higher and the max lower. In Safari, at full clock, `gqo0.8` at 10⁶ walked in 8.3 ms
against `gbo0.7`'s 11.2 ms. Barnes' offset test, r > side/θ + |centre of mass − box centre| (`gqd`), gave the same
errors on the cube at more cost, and no gain at equal error on Plummer, so it stays off.

### 2. A sort with subgroup ballots for Chrome: the build at 1.1 ms

The scatter now ranks keys with eight `subgroupBallot`s, as Metal's does, when the device has `subgroups` and a
subgroup size of exactly 32 (Apple). WGSL has no subgroup-index builtin, so the kernel assumes each subgroup is 32
consecutive invocations. The tree check (keys sorted, a permutation) passed at every size from 10 to 10⁶. At 10⁶ in
Chrome the sort took 0.41 ms with ballots against 1.19 ms without (same session), and the whole build 1.14 against 1.87 ms.
Safari does not offer `subgroups`; its sort stays at 1.4 ms.

### 3. A whole frame on the GPU (`fbo`, `fqo`; Metal and `web/frame.html`)

A frame is the tree build (with quadrupoles for `fqo`), the walk and a kick-drift pass (v += a dt, x += v dt), in one
command buffer with nothing read back. Each timed frame starts from the same state. Without softening, hundreds of
steps from rest fling a few close pairs far out, the root box grows and the tree degenerates: 1 s a frame at 10⁶.
`fcheck` integrates 50 steps on the GPU and compares them with an f64 direct-sum leapfrog. The median position
difference was 0.20–0.26 % of each body's displacement, the same as the force error (median 0.22–0.26 %), and 0.7–1.9
% of bodies differed by more than 1 % (close pairs).

| Bodies | Metal `fqo0.8` cube | Metal `fqo0.8` Plummer | Chrome `fqo0.8` cube | Safari `fqo0.8` cube |
|---:|---:|---:|---:|---:|
| 10⁴ | 0.26 ms | 0.58 ms | 0.33 ms | 0.48 ms |
| 10⁵ | 0.79 ms | 2.18 ms | 0.98 ms | 1.39 ms |
| 3 × 10⁵ | 2.66 ms | 4.94 ms | 3.87 ms | 4.60 ms |
| 10⁶ | 8.22 ms | 16.3 ms | 12.0 ms | 14.5 ms |

The browser figures are GPU time from timestamp queries, first pass to last. Chrome's frames ran at a median busy
clock of 1,505 MHz, below the 1,620 MHz peak. The monopole frame (`fbo0.7`) took 9.2 ms in Metal and 12.6 ms in Chrome
at 10⁶. So a uniform 10⁶-body frame fits 120 Hz in Metal with quadrupoles, and a concentrated (Plummer) one fits
60 Hz.

### 4. Group walk (`ggo`; Metal only): little gain

The 32 lanes of a SIMD group take 32 consecutive bodies and walk once, against the group's bounding box. Morton
order jumps across the domain at octant boundaries, so a few groups spanned far more than their share of space. Those
few groups made the first version 3–6× slower. A group whose box is over 4 times its expected side now walks per body.
At equal error it took 24 % less time than per-body on the cube at θ 0.6 against 0.5 (14.3 against 18.7 ms), even at
θ 0.8 against 0.7, and slower than quadrupoles on Plummer (37.9 against 32.3 ms). The per-body walk over Morton-ordered
bodies is already coherent on this GPU, so there is little divergence to win back. It was not ported.

### 5. Packed 32-byte nodes (`gpo`, `gpq`; Metal only): no gain

Each node packs the half side, with the leaf count in its lowest 8 mantissa bits, and drops the box centre: a cell
opens when the body is within 2 half sides of its centre of mass, which contains the cell. The walk took the same time
(7.9 against 8.0 ms; 17.5 against 17.6 ms on Plummer), plus a 0.14 ms pack pass, with slightly lower errors from the
wider opening test. The walk is not limited by memory traffic on this chip. Not ported.

Raw: `results/round9/` (`metal-*/metal.jsonl`, `web-r9-*.json`, `timeline.txt`, `powermetrics-gpu.csv`).

## Round 10: the CPU's core types, a faster walk, softening and frame loops

Timed in one quiet block (17:07–17:24, `tools/run_r10.sh`), with `powermetrics` sampling the CPU clusters, the GPU and
thermal pressure every 0.5 s (`results/round10/powermetrics.csv`). Thermal pressure was "Nominal" until 17:13, then
reached "Heavy" twice: 17:13–17:15 (Chrome's leaf-4 runs) and 17:21–17:22 (Safari's leaf-16 run, its frame run and
the start of its loop). It was back to "Nominal" by 17:25. Rows in those windows may be throttled, and the
comparisons below rest on the rows outside them.

### The CPU: an f64 tree over every core, and the core types

`srkit-cputree` (`src/bin/cputree.rs`) is the CPU's own Barnes–Hut in f64:
- **Build:** 63-bit Morton keys, a parallel sort, then an octree built top-down with large subtrees in parallel.
  Each node keeps mass, centre of mass and quadrupole.
- **Walk:** per body, over a rayon pool.
- **QoS:** each pool's threads set a QoS class.

The M5 Max has 6 Super cores and 12 Performance cores (two clusters of 6), and no efficiency cores. At the same θ
its errors match the GPU tree's (θ 0.5: median 8.9 × 10⁻⁴).

3 × 10⁵ bodies, cube, θ 0.7, walk ms (build 2.4–10 ms):

| Threads | User-interactive | Utility | Background |
|---:|---:|---:|---:|
| 1 | 381 | 383 | 1,114 |
| 2 | 193 | 194 | 575 |
| 4 | 99 | 104 | 368 |
| 6 | 72 | 73 | 291 |
| 8 | 58 | 60 | 295 |
| 12 | 43 | 45 | 290 |
| 18 | 33 | 37 | 311 |

- **Threads 1–6** scale 5.3×: they take the Super cores. `powermetrics` shows a lone interactive or utility thread
  on a Super core at about 4.5 GHz.
- **Each thread from 7 to 18** adds about 0.6–0.7 of a Super core: the Performance cores. All 18 give 11.7× one
  thread.
- **Utility QoS** is within 0–14 % of interactive; it does not move work off the fast cores here. *Corrected in
  round 11:* only for runs under about a second. Sustained utility work is confined to one Performance cluster,
  like background (5.6× slower at 10⁶ bodies).
- **Background QoS** runs about 3× slower per thread and stops near 4 threads' worth. `powermetrics` shows it mostly on
  one Performance cluster at about 2.7 GHz, so it is no use for frame work. Per-core attribution beyond this is noisy
  in short steps.
- **10⁶ bodies, 18 threads:** build 10–11 ms, walk 106 ms (θ 0.7) or 81 ms (quadrupoles, θ 0.8), 13–17× the GPU's walk.
  Plummer: 251 ms (`bq0.8`).
- **Split work:** the near field alone (`bn`, the leaf sums, in f64) takes 63 ms at 10⁶ on 18 threads, and 5.2 ms
  at 10⁵. The GPU's far field alone (`gfq0.8`) takes 3.6 ms at 10⁶. So exact f64 near-field forces fit a 120 Hz
  frame for about 10⁵ bodies, such as those near the player, while the GPU does the far field for all. This is a
  design option for Tony, not built.

### A faster GPU walk: "far enough" before "small", and smaller leaves

The walk tested "is this a node of under 16 bodies?" before "is it far enough to use whole?", so every small node
was summed body by body, however far it was. The walks of `gqo` in Metal and of `gbo`/`gqo` in WebGPU now test "far
enough" first. A small node that is not far enough is summed body by body, and a partial cell is never used whole.
The leaf size is a setting (`LEAF=` in Metal, `?leaf=` in the pages). Metal, 10⁶ bodies, quadrupoles, walk ms
(median / max error); thermal "Nominal":

| Leaf | Cube θ 0.8 | Cube θ 0.6 | Plummer θ 0.8 | Plummer θ 0.6 |
|---:|---:|---:|---:|---:|
| 16, small first (round 9) | 6.72 | 13.8 | 14.8 | 32.3 |
| 16 | 6.71 (3.0e-3 / 2.0e-2) | 14.0 | 11.0 (1.9e-3 / 1.3e-2) | 26.7 |
| 8 | 5.55 | 11.5 | 9.04 | 21.2 |
| 4 | 4.70 (3.1e-3 / 1.7e-2) | 9.63 | 8.35 (1.9e-3 / 1.3e-2) | 19.3 |
| 2 | 4.48 | 9.18 | 8.04 | 18.8 |
| 1 | 4.07 (3.1e-3 / 1.8e-2) | 8.29 (6.2e-4 / 8.2e-3) | 7.53 (1.9e-3 / 1.3e-2) | 17.7 (5.5e-4 / 6.9e-3) |

At 10⁵–10⁶ the errors barely move with the leaf size, and the walk is 1.5–1.7× faster at leaf 1 than at 16. At small
sizes, leaf 1 costs accuracy: in an earlier check at 1,000 bodies (`gbo0.7`, WebGPU), its median error was
1.3 × 10⁻² against 5.9 × 10⁻³. Without buckets, small nearby cells are used whole. Recommended, and chosen by Tony
on 16 Dec: leaf 4 as the default, within 9–16 % of leaf 1's speed, with a bucket of 4 kept exact.

**Leaf size, one setting (after round 10).** Every GPU tree takes the leaf size from one place, default 4, any integer
from 1 to 255, checked at start-up: `LEAF=` in Metal (`gpu/nbody_gpu.swift`, `defaultLeaf`), `?leaf=` in the pages
(`web/gputree.js`, `DEFAULT_LEAF` and `leafFrom`). It is compiled into the kernels, so a new value costs one shader
compile, not new buffers. The f64 CPU tree (`srkit-cputree`) reads `LEAF=` too but keeps 16, the size it was timed at.
Its octree leaf holds ≤ `LEAF` bodies where the GPU's holds < `LEAF`, so the two differ by one. `tools/run_r9.sh` now
pins leaf 16, round 9's setting then. Checks at 1,000 and 30,000 Plummer bodies passed at leaf 1, 4 (the default), 16
and 255: tree structure, no capped walks, and the 50-step `fcheck` (median deviation 0.27 % at 1,000, 0.04 % at
30,000). WebGPU in the built-in browser matched Metal at leaf 4 (median error 2.62 × 10⁻³ at 30,000 in both).
Not timed: the laptop was in use. One untimed hint: the CPU tree at leaf 4 walked 30,000 Plummer bodies on 6 threads
in 21 ms (`bh0.7`) and 16 ms (`bq0.8`) against 33 and 24 ms at leaf 16, at about the same error. Round 11 timed it:
leaf 4 helps the CPU tree only at 3 × 10⁵ bodies, so it keeps 16.

In the browsers at 10⁶ (`gqo0.8`), leaf 1 against leaf 16: Chrome 4.2 against 7.1 ms, Plummer 7.9 against 11.5 ms;
Safari 4.0 against 8.3 ms. Chrome's leaf-4 rows ran under "Heavy" thermal pressure (6.7 ms, cube).

Whole frames (Metal, leaf 4, `fqo0.8`): 0.26 / 0.59 / 1.74 / 6.24 ms at 10⁴ / 10⁵ / 3 × 10⁵ / 10⁶ on the cube (round 9:
8.2 ms at 10⁶), and 9.8 ms at 10⁶ on Plummer (round 9: 16.3). In Chrome a frame took 7.4 ms at 10⁶; in Safari 12.2 ms.
So a 10⁶-body frame now fits 120 Hz in Metal and Chrome on the uniform cube, and 60 Hz everywhere for Plummer.

### Quadrupole passes in WebGPU from the tree's depth

A `parents` pass records each node's parent. A `depth` pass climbs from every body to the root and keeps the
deepest climb. `qargs` then writes the indirect arguments of the 64 level passes, zero workgroups past depth + 2.
Nothing is read back. The trees measured 21 and 25 levels deep (cube, 10⁵ and 10⁶) and 34 and 36 (Plummer), so 24–38
passes ran. Every root was finished and matched the f64 sum. A first bound from the nodes' prefix lengths was too
loose: one pair of equal Morton codes pushed it to 64.

### Softening, and long runs

Body-body pairs now take Plummer softening, ε, in every tree walk: `EPS=` in Metal, and the walk's pad slot in
WebGPU. Over 2,000 frames from rest at 10⁵ bodies (Metal, `flong`):
- **Without softening:** by frame 200 a close pair had flung a body out. The root box grew from 92 to 62,510 units
  and frames slowed from 0.8 to 28–35 ms.
- **With ε = 0.1 or 0.3:** the cube collapsed and bounced and the box stayed under 140. Frames grew from 0.8 to 1.7 ms
  as the system concentrated.

### Frame loops: the governor and a collapsing system

Paced loops, 60 s, no reset, ε = 0.1, from a cold uniform cube:
- **Metal at 120 Hz, 10⁵ bodies:** the GPU sat at its lowest clock, 338 MHz, for most of the minute (peak 1,620
  MHz), busy 42–94 %. Each frame took 2.9–5.9 ms of GPU time against 0.6 ms back to back, and every frame met the
  8.3 ms budget. The governor turns headroom into a lower clock, so a paced loop's GPU time measures the clock it
  chose, not the work. The back-to-back time is the cost.
- **Metal at 120 Hz, 10⁶ bodies:** the first 10 s averaged 6.6 ms a frame (99.9 % in budget), with the GPU fully busy
  at 1,573 MHz, then 1,320–1,460 MHz. After that the system's own collapse, getting denser every second, pushed frames
  to 9.5, 13, 18 and 25 ms. A game's universe would not start as a cold cube, but dense regions will cost the same way.
- **Chrome, `requestAnimationFrame` at 120 Hz:** 40–90 frames a second, because each frame waits for its own
  timestamp read-back before the next starts. A renderer would keep two or three frames in flight and read
  timestamps late. GPU time 4.0–6.0 ms at 10⁵ (low clock) and 7.7–8.1 ms at 10⁶ in the first 20 s.
- **Safari ticks at 60 Hz** and held 60 frames a second at 10⁵ throughout, and at 10⁶ for the first 20 s (10.5 ms).
- **A Chrome failure with a workaround:** a separate submission that copied the starting state and cleared the
  velocities, just before the loop, lost the device with "Insufficient Memory"
  (`kIOGPUCommandBufferCallbackErrorOutOfMemory`) on the first frame. The same copy and clear inside a frame's own
  submission work. The cause is not found.

Raw: `results/round10/` (`cpu.jsonl`, `metal-*/metal.jsonl`, `web-r10-*.json`, `timeline.txt`, `powermetrics.csv`).

## Round 11: background work beside a frame, and what macOS gives each priority class

Tony's question (16 Dec): can work outside the seat's light cone run at a low priority, to get more out of the CPU
while the frame keeps its speed? Test: `srkit-cputree mix` (f64 CPU tree, quadrupoles, θ 0.8, leaf 4). A frame (tree
and walk) runs at user-interactive priority, paced at 120 Hz (8.3 ms) or back to back. Beside it, a filler does the
same work on 10⁶ other bodies, over and over, in another priority class. Each case runs 20 s after a 1 s warm-up.
Recorded per half: frame times, and filler jobs a second. Laptop idle, on mains power, High Power mode,
powermetrics at 0.5 s. Thermal pressure was Nominal until 19:08, then Moderate, with Heavy at 19:15:19–19:15:51 and
19:17:15–19:17:55, between and at the end of the last groups. The follow-up ran at Nominal. Raw: `results/round11/`
(`mix.jsonl`, `cpu.jsonl`, `followup/`, `timeline.txt`, `powermetrics.csv`); tables: `tools/summarise_r11.py`.

**Utility and background both end up on one cluster.** Sustained utility work gets about a second at near-full
speed. Then macOS confines it to one Performance cluster (6 cores) at about 2.3–2.7 GHz, with the Super cores
idle, as round 10 found for background work. Round 10's "utility within 14 % of interactive" measured runs that
ended within that first second (nine 40 ms jobs). With 10⁶ bodies, the same program now takes 647 ms to walk at
utility against 116 ms at interactive. The filler alone, as jobs per second:

| Filler alone, 18 threads | 10⁶-body jobs/s | 3 × 10⁵-body jobs/s |
|---|---:|---:|
| user-interactive | 8.2–8.5 | 29–31 |
| utility | 1.0–1.4 | 3.8–4.0 |
| background | 0.6–1.2 | — |

Calling the filler from a user-interactive thread (`FILLER_CALLER=ui`) did not lift it, so this is not a priority
override. So on this M5 Max, low-priority work gets about an eighth of the machine, not the idle remainder.

**A frame that fits its budget is left alone.** 3 × 10⁴ bodies on 6 threads at 120 Hz, 10 s, ms (median / 99th
percentile / worst, frames over 8.3 ms):

| Filler | Frame | Over budget | Filler jobs/s |
|---|---|---:|---:|
| none | 5.0–5.1 / 6.0–6.2 / 7.0–8.0 | 0 / 600 | — |
| user-interactive, 18 threads | 22–23 / 64–75 / 71–85 | 344 / 416 | 8.5–8.8 |
| utility, 18 threads | 5.3 / 7.2 / 15–17 | 4–5 / 600 a half | 1.0–1.2 |
| background, 18 threads | 5.0 / 6.2–6.3 / 7.1–12 | 0–1 / 600 a half | 0.6–0.8 |

An interactive filler makes the frame 4.5× slower and puts 83 % of frames over budget. A utility or background filler costs
the frame a few percent and almost no misses.

**A frame that wants every core gets a slower tail.** 10⁵ bodies on 18 threads at 120 Hz (Moderate thermal
pressure): with no filler, the median is 10.0–10.7 ms and the 99th percentile 16–22 ms. A utility or background
filler leaves the median at 10.5–12.4 ms (once 19.5) but raises the 99th percentile to 40–63 ms: the frame needs the cluster
the filler holds. On 6 threads (10⁵ bodies, 18 ms a frame) the 99th percentile moved from 21–22 to 21–28 ms.

**Promotion works, and costs the frame.** A filler raised to user-interactive halfway through (`ut18p`, `bg18p`)
went from 0.7–1.1 to 6.2–7.6 jobs a second. The frame then slowed 2× in its median (19 → 38 ms on 6 threads,
10 → 23 ms on 18), and its 99th percentile 4.3–4.5× on 6 threads, 1.7–2.1× on 18.

**What this means for the game (inferred).**
- Work outside the seat's light cone can run at utility or background priority without hurting the frame, if the
  frame stays within the 6 Super cores.
- It then runs on one Performance cluster at reduced clocks: 12–16 % of the machine, not the 12 idle cores. A
  backlog must be sized to that, and promoted as its deadline (`σ/2c`, or `σ e^(−η)/c` in the seat's time) nears.
- To use the 12 Performance cores fully, the slack work would need user-initiated or interactive priority. It would
  then compete with the frame, which needs deliberate splitting: fixed thread counts per pool, not the scheduler.
- On chips with efficiency cores, low-priority work would run there instead; not measured here.

**The f64 CPU tree at leaf 4.** Leaf 4 against 16, 6 and 18 threads (leaf 4 ran first, so on a cooler chip):

| | 3 × 10⁵ cube | 3 × 10⁵ Plummer | 10⁶ cube | 10⁶ Plummer |
|---|---:|---:|---:|---:|
| walk, leaf 16 ÷ leaf 4 | 1.16–1.46 | 1.13–1.43 | 0.95–1.14 | 0.94–1.10 |
| build, leaf 4 ÷ leaf 16 | 1.6–2.3 | 1.5–2.0 | 1.5–2.0 | 1.8–2.1 |

Median error rose by 1–26 % (3.4 against 3.3 × 10⁻³ for `bq0.8` on the 3 × 10⁵ cube). On the CPU, leaf 4 helps only
at 3 × 10⁵, and the longer build takes back part of that. The CPU tree keeps 16.

## Round 12: pool sizes and priority pairs for a frame beside slack work

The question: can a fixed split of the cores give slack work (work with time to spare, such as regions outside the
seat's light cone) a large share without slowing the frame? Test: `srkit-cputree pools` (f64 CPU tree, quadrupoles,
θ 0.8, leaf 4), 10 s a case after a 1 s warm-up. Thread counts are named by core type (`top` = the 6 Super cores
here, `rest` = the 12 Performance cores, `half`, `all`). Thermal pressure stayed Nominal throughout (924 samples),
laptop idle, mains power. Raw: `results/round12/` (`pools.jsonl`, `timeline.txt`, `powermetrics.csv`); full table:
`python3 -I tools/summarise_r12.py`. "Slack share" is slack jobs a second over the same work alone at
user-interactive priority on every core (8.7 jobs/s of 10⁶ bodies).

**Each pool alone.** At user-initiated priority, slack work on every core gets 92–94 % of the machine; on the 12
Performance cores, 71 % (at user-initiated or user-interactive). At utility, 14–16 %. Frame of 3 × 10⁴ bodies:
5.25 ms on the 6 Super cores, 3.8 ms on all 18.

**Frame of 3 × 10⁴ bodies at 120 Hz (8.3 ms), on the 6 Super cores at user-interactive, beside slack work:**

| Slack work | Frame median / 99th pct / worst (ms) | Frames over budget | Slack share |
|---|---|---:|---:|
| none | 5.25 / 6.8 / 8.4 | 0.1 % | — |
| background, 12 or 18 threads | 4.9–5.0 / 6.2–7.0 / 6.9–7.6 | 0 % | 11 % |
| utility, 12 or 18 threads | 5.5–6.2 / 7.7–8.8 / 13–15 | 1 % | 14–16 % |
| user-initiated, 6 threads | 7.0 / 11.4 / 15.7 | 6 % | 34–37 % |
| user-initiated, 12 threads | 10.1 / 32 / 47 | 86 % | 57–60 % |
| default or user-interactive, 12 threads | 9.3–10.6 / 28–39 / 45–85 | 77–84 % | 57–67 % |
| user-initiated or higher, 18 threads | 21–26 / 84–103 / 117–147 | 96–100 % | 53–69 % |

Other pairings: half and half (9 + 9, frame user-interactive, slack user-initiated) gave a 6.2 ms frame, 15 % of
frames over budget and a 44–46 % slack share. The frame at user-initiated or default priority changed little
against utility slack (5.0–6.7 ms).

**Why a split does not protect the frame: the clocks.** With the frame alone, the Super cluster runs at
3.7–4.1 GHz. With slack work busy on the other 12 cores at user-initiated priority, every core is busy. Within about
10 s the chip lowers every cluster's clock: Super 3.4 → 2.3 GHz, Performance 4.1 → 3.2 GHz, at about 27 W, with
thermal pressure still Nominal. The frame keeps its cores but runs at about 60 % of the clock, and its
median doubles. Utility and background slack stays on one Performance cluster at 2.1–2.6 GHz, and the Super cluster
stays at 3.4 GHz. No thread placement avoids this: whether the frame keeps its speed depends on how much else runs,
not where.

**Promotion halfway** (slack raised to user-interactive as its deadline nears): utility slack went from 11 to 41 %,
background from 9 to 60 %. Over the run, 25–27 % of frames missed their budget, and the 99th percentile rose to
31–34 ms.

**A frame that needs more than the Super cores** (10⁵ bodies at 60 Hz, 16.7 ms): 18.5 ms on the Super cores alone,
11.4 ms on all 18. Beside utility slack on 12 threads, the frame on all 18 kept a 10.8 ms median, but 40 % of frames
went over budget (99th percentile 51 ms), for a 14–17 % share. Beside user-initiated slack, every pairing missed
most frames.

**What this means (inferred, for this M5 Max as a reference).**
- There is a trade, not a free lunch. Each step from utility (≈ 15 % slack share, frame untouched) up to user-initiated
  on 6 threads (≈ 35 %, 6 % of frames late) or 12 threads (≈ 60 %, most frames late) costs frame time, through the
  clocks.
- A light-cone scheduler can still work: far regions (much time to spare) at utility or background; an amount of
  nearer work at user-initiated sized to the frame's headroom; promotion only when a deadline is close.
- Untried: run slack work only in the frame's idle time (start it when the frame ends, stop it before the next),
  and cap slack threads by measured frame headroom. Both act on how much runs, which this round shows is what
  matters.
- Other machines will differ (core types, clock policy, Windows and Linux have no QoS classes). The tools record the
  machine and core types, so the same cases can be rerun there.

## Round 13: slack work only in the frame's idle time

Round 12 showed that the frame slows with how much else runs, through the clocks. Round 13 lets slack work run only
between frames. `srkit-cputree gaps`: the slack work is the walk of a fixed 10⁶-body tree, in chunks of 256 bodies
(about 0.3 ms on one core). In `gap` cases a slack thread starts a chunk only if its own running estimate of a chunk's
time ends 0.5 ms before the next frame. The frame is round 12's. 10 s a case, laptop idle, mains power, thermal
pressure Nominal throughout (710 samples). Raw: `results/round13/` (`gaps.jsonl`, `timeline.txt`,
`powermetrics.csv`); full table: `python3 -I tools/summarise_r13.py`. Slack share is against the slack work alone,
free, at user-interactive priority on every core (the first such run, 20:09).

**Frame of 3 × 10⁴ bodies at 120 Hz (8.3 ms) on all 18 cores, user-interactive.** Alone: 3.80 ms median, 0.25 % late.

| Slack work, 18 threads | Frame median / 99th pct / worst (ms) | Late | Slack share |
|---|---|---:|---:|
| user-interactive, free | 23.1 / 115 / 143 | 83 % | 85–86 % |
| user-interactive, idle time only | 4.9 / 12.4 / 21.2 | 1.1 % | 24–25 % |
| user-initiated, idle time only | 4.85 / 6.5 / 14.8 | 0.3 % | 25–26 % |
| utility, idle time only | 4.0 / 5.3 / 13.9 | 0.25 % | 4–7 % |
| background, idle time only | 3.8 / 5.8 / 16.4 | 0.7 % | 1–3 % |

At user-initiated priority, gated slack work gets a quarter of the machine, with 0.3 % of frames late. Among round
12's free-running splits, the closest options were utility slack (14–16 %, about 1 % late) or 6 user-initiated
threads (35 %, 6 % late, a 7.0 ms frame). Gating is the better trade of the three. At utility or background
priority, gating leaves almost nothing (1–7 %), since macOS confines those classes to one cluster as well.
No chunk was mid-run when a frame started (0–0.02 on average).

**The frame still slows by a quarter** (3.8 → 4.85 ms). With idle-time slack work, the Super cluster holds
3.4–3.5 GHz and the Performance clusters 4.1–4.2 GHz (about 42 W). With the frame alone they reach 4.3 GHz;
with free-running slack work they fall to 3.0 GHz and lower. 3.45 ÷ 4.26 ≈ 0.81 matches the frame's 1.28× for the
most part. The rest may be the slack tree (about 10⁶ nodes) evicting the frame's data from the caches; not
separated.

**Other settings** (single runs, later in the block):

| Case | Frame median | Late | Slack share |
|---|---:|---:|---:|
| frame on the 6 Super cores, user-initiated slack on the 12 others, free | 7.8 ms | 44 % | 66–68 % |
| the same, idle time only | 6.1 ms | 0.2 % | 10–11 % |
| frame on all 18, user-initiated idle-time slack on 9 | 4.9 ms | 1.1 % | 14 % |
| frame on all 18, user-initiated idle-time slack on 6 | 4.1 ms | 0.4 % | 12–16 % |
| margin 0 ms (18 slack threads) | 5.5 ms | 1.4 % | 13–23 % |
| margin 2 ms | 5.2 ms | 1.0 % | 2–6 % |
| chunks of 64 bodies | 5.6 ms | 1.3 % | 12–17 % |
| chunks of 1,024 bodies | 5.3 ms | 0.4 % | 7–9 % |

A frame on all cores finishes sooner and leaves larger gaps than one on the Super cores. These runs also drifted:
the slack-alone reference measured 77–81 % at the end of the block against 100 % at its start. So the margin and
chunk rows show direction only, against the earlier 0.5 ms and 256-body base. A wide margin wastes the gap. Small
chunks cost overhead, and large ones fit the gap badly.

**Frame of 10⁵ bodies at 60 Hz (16.7 ms):** alone, 10.5 ms and 3.5 % late. Gated slack work got 4–12 %, and the
frame slowed to 11.3–14.9 ms with 2.5–19 % late (user-initiated: 13.3 ms, 7 % late, 6–12 %). Free slack work made
every frame late. With little headroom, gating gives little: the frame leaves about 6 ms, and the lower clocks eat
into it.

**What this means (inferred; this M5 Max as a reference).**
- For a frame with headroom, idle-time slack work at user-initiated priority is the best trade measured: about a
  quarter of the machine, with the frame a quarter slower and nearly never late. The share grows with the frame's
  headroom, so a light frame leaves the most for slack work.
- A scheduler for regions outside the light cone would combine:
  - deadline-ordered chunks of about 0.3 ms;
  - a per-thread time estimate, checked against the next frame's start, not a gate closed from the frame thread
    (its sleep overran, round 13's first version);
  - utility or background priority only for work that can wait a long time.
- Not tried: running the slack work's tree on a smaller working set (cache effects), and the frame on the GPU with the
  CPU free for slack work, which is the likely shape of the game's frame.

## Round 14: the frame on the GPU, slack work on the CPU

The game's frame will likely run on the GPU, leaving the CPU for slack work (work with time to spare). Test: the
Metal whole frame (`flong`, `fqo0.8`, leaf 4, softened, 120 Hz, every frame from the same state) beside
`srkit-cputree gaps -/...` (free-running CPU slack work, the walk of a fixed 10⁶-body tree) in another process. Each
pairing measures 20 s, after a wait for Nominal thermal pressure. Wall time is commit to completion, what the player
waits on. Slack share is against the slack work alone at user-interactive priority on every core
(10.55 M bodies/s; user-initiated alone: 92 %). Thermal pressure: Heavy at 20:28:26–20:28:55, during the 10⁶-body
run with user-initiated slack on every core; Moderate at times in the next run and in four others. Raw:
`results/round14/` (`metal.jsonl`, `gaps.jsonl`, `alone/`, `timeline.txt`, `powermetrics.csv`,
`powermetrics-gpu.txt`); table: `python3 -I tools/summarise_r14.py`.

| GPU frame | CPU slack work | Frame GPU / wall median (ms) | Wall p99 (ms) | Late (wall > 8.3 ms) | Slack share |
|---|---|---|---:|---:|---:|
| 10⁶ bodies | none (start / end) | 6.7 / 7.1, 6.5 / 7.0 | 7.9 | 0.1–0.2 % | — |
| | utility or background, 18 threads | 6.5 / 6.9–7.0 | 7.8 | 0 % | 11–12 % |
| | user-initiated or -interactive, 18 | 7.3–7.5 / 8.3–8.5 | 33–38 | 49–53 % | 59–61 % |
| | user-initiated, 12 (Super cores left free) | 7.1 / 8.7 | 26 | 57 % | 45 % |
| | user-initiated, 17 (one core left free) | 7.0 / 8.9 | 48 | 55 % | 57 % |
| | user-initiated, 18, frame thread at default | 7.7 / 8.5 | 22 | 56 % | 76 % |
| 3 × 10⁵ bodies | none (start / end) | 5.2 / 5.9 | 6.8–7.0 | 0 % | — |
| | utility or background, 18 | 5.0–5.2 / 5.4–6.0 | 6.6–7.0 | 0–0.04 % | 11 % |
| | user-initiated or -interactive, 18 | 5.2–5.5 / 6.5–6.7 | 17 | 31–33 % | 98–100 % |
| | **user-initiated, 12 (Super cores left free)** | **5.3 / 5.9** | **7.1** | **0.4 %** | **76 %** |
| | user-initiated, 17 | 5.3 / 6.3 | 15 | 14 % | 97 % |
| | user-initiated, 18, frame thread at default | 5.5 / 6.5 | 15 | 30 % | 97 % |

**Two ways CPU work hurts a GPU frame** (averages over each run's measured window, from powermetrics):

- **Power.** At 10⁶ bodies the GPU alone runs at 1,509 MHz, 98 % busy, at 42 W. With user-initiated slack on every
  core it falls to 1,280 MHz at 24 W, with the CPU at 20 W; with slack on the 12 Performance cores, 1,358 MHz at 26 W.
  The chip shares one power budget, and CPU work takes the GPU's share. Utility slack left it alone (1,543 MHz, 42 W;
  CPU 8 W). The run with slack on every core was partly at Heavy pressure, which adds to this.
- **The submitting thread.** At 3 × 10⁵ bodies the GPU has headroom and its governor holds it at about 520 MHz,
  4 W, whatever the CPU does. CPU load does not change the GPU's speed there. But with slack work on every core, wall
  time at the 99th percentile rose from 7 to 17 ms, and the GPU's busy share fell from 83 % to 67 %: the thread that
  hands frames to the GPU and waits for them was delayed. Leaving one core free did not fix it (14 % late). Leaving
  the 6 Super cores free did: 0.4 % late, with 76 % of the machine's CPU throughput going to slack work. The likely
  reason is that the user-interactive frame thread runs on a Super core and is woken without delay when one is idle
  (inferred).

**What this means (inferred; this M5 Max as a reference).**
- With the frame on the GPU and headroom in it, the CPU's Performance cores can take slack work at user-initiated
  priority almost for free: three quarters of the CPU, under half a percent of frames late. Keep the Super cores
  (the fastest core type, `top`) for the frame's own thread.
- When the GPU frame is near its budget (6.7 of 8.3 ms at 10⁶), any heavy CPU work slows it through the shared power
  budget. Then slack work must drop to utility (11–12 %, frame untouched), or the frame must shrink.
- A scheduler can tell the two cases apart from the frame's GPU time against its budget, measured each frame.
- Not tried: Chrome or Safari (WebGPU) frames beside CPU work in the page's workers, the case the browser build will
  have; and frames with two or three in flight, which hide submission delays.

## Round 15: CPU and GPU together on light arrivals, in the browser

The engine's rule: an arrival is the first millisecond tick at which `c dt >= |dx|` holds on the integer grid,
settled from a floating-point estimate (R71.3). A GPU in f32 cannot make that decision, but it can make the estimate.
`web/arrive.html` (21:00–21:08, laptop idle, windows visible, thermal Nominal throughout) has three parts:
- **Scene:** 10⁶ events within 100 light-years, about 400 arriving each frame.
- **GPU pass:** estimates when every event's light reaches the seat and flags those due this frame (± a margin).
- **CPU:** web workers settle the flagged events exactly with SRKit's `arrival_tick` (bench wrapper `src/arrive.rs`;
  engine unchanged).

The comparison is `cpu:K`, where K workers scan every event in f64 themselves. Each configuration runs 10 s. The
display ran at 60 Hz (animation frames 16.7 ms apart), so the "late" counts against 8.3 ms in the raw files overstate
it. Raw: `results/round15/`; tables: `python3 -I tools/summarise_r15.py`.

**Exact and complete.** Each page compared what it delivered with the exact list of arrivals, frame by frame:

| Events within | Seat | GPU estimate | Margin | Arrivals checked | Missed | Flagged per arrival |
|---|---|---|---:|---:|---:|---:|
| 100 ly | at rest (Chrome, Safari) | f32 | 1 frame | 12,109 each | 0 | 2.99 |
| 100 ly | 0.9 c | f32 | 1 frame | 18,584 | 0 | 3.01 |
| 10⁴ ly | at rest | f32 | 1 frame | 23,865 | 15,044 (63 %) | 3.01 |
| 10⁴ ly | at rest | f32 | 8 frames | 23,865 | 551 (2.3 %) | 17.2 |
| 10⁴ ly | at rest | rebased (f64 from the CPU) | 0.1 frame | 23,865 | 0 | 1.20 |

f32 cannot hold an emission time near −10⁴ years to within a frame (1.4 × 10⁻⁴ yr), whatever the margin. "Rebased":
the CPU computes every event's arrival time in f64 (26 ms for 10⁶ events on one thread). For a seat on a fixed course
this is needed only after a course change, and it can be split across workers or spread over frames, nearest first.
The GPU then compares small numbers each frame, and the filter is tighter too (1.2 flagged per arrival against 3).
This is the clearest case of precision deciding the CPU–GPU split.

**Frames.** Medians, ms. "Workers" is the slowest worker's time per frame:

| Page | Configuration | Chrome frame / workers | Safari frame / workers |
|---|---|---|---|
| no N-body | GPU filter, 1 worker | 2.44 / 1.06 | 2.42 / 1.20 |
| | GPU filter, 4 workers | 1.64 / 0.29 | 1.78 / 0.34 |
| | CPU scan, 4 workers | 7.98 / 7.92 | 8.04 / 7.96 |
| | CPU scan, 16 workers | 3.91 / 3.50 (p99 10.8) | 4.00 / 3.76 |
| N-body 3 × 10⁵ on the GPU | GPU filter, 1–16 workers | 9.5–9.9 / 0.10–1.07 | 8.4–9.4 / 0.12–1.22 |
| | CPU scan, 4–16 workers | 7.9–8.1 / 3.5–7.8 | 7.8–8.1 / 3.9–8.0 |
| N-body 10⁶ on the GPU | GPU filter, 2–8 workers | 10.8–10.9 / 0.15–0.52 | 11.2–11.4 / 0.18–0.60 |
| | CPU scan, 16 workers | 9.7 / 3.7 | 10.4 / 2.9 |

- **The GPU filter saves the CPU about 30–50×.** A frame's 400 arrivals (1,200 flagged) settle exactly in about 1 ms
  on one worker, under 1 µs a settle. Scanning without the filter costs 3.5–8 ms on every worker, 50–60 ms of core
  time a frame on 16 workers. Without an N-body frame, the GPU-filtered frame takes 1.6–2.4 ms; the CPU scan takes
  4–8 ms, with tails past 8.3 ms.
- **With an N-body frame, the GPU sets the pace.** The frame waits about 8–10.5 ms for the GPU. Safari's timestamps
  say the GPU works 6.3 ms of that at 3 × 10⁵ bodies and 9.1 ms at 10⁶, at the low clocks the governor picks for a
  60 Hz display (round 10). The CPU scan then looks no slower, because it runs alongside the GPU, but it keeps 16
  cores busy. Round 14 showed what that costs a GPU frame near its budget. Every frame fit 16.7 ms except a few:
  one in Chrome with 1 worker (17.9 ms), one in Chrome at 10⁶ with 2 workers (20.4 ms), and Safari's frames while
  its page was hidden.
- **Extra game logic** (2,000 rounds of mixing per arrival) added about 0.6 ms per worker.
- **The controller stayed at 1 worker** when the GPU set the pace or one worker sufficed, and rose to 2–3 workers
  with the logic load. That is the intended behaviour: more workers would not shorten the frame and would take power
  from the GPU.

**Caveats.**
- **Chrome's GPU timestamps are invalid** (−0.07 ms). The end timestamp sits on a small pass with no data
  dependencies, which Chrome lets run before the frame's real work. To fix: put it on a pass that depends on the
  frame's last results. Safari's look right; wall times are valid in both.
- **The Safari heavy page was hidden for a moment.** Three frames there, and one on the Safari no-N-body page, took
  about 1 s.
- **Safari reports 8 logical cores** (`hardwareConcurrency`), Chrome 18; both ran 16 workers.

**What this means (inferred; this M5 Max as a reference).**
- The split that fits the engine's rules: the GPU estimates everything, and the CPU decides the few exactly.
- The CPU also owns precision: f64 rebasing after course changes, so the GPU's f32 stays small and its margin tight.
- One or two workers are enough for hundreds of arrivals a frame. A controller should add workers only when decisions,
  not the GPU, set the pace.
- The decisions arrive one GPU round trip after the frame starts (1–1.2 ms readback without the N-body frame). Two or
  three frames in flight would hide that, at a frame's latency: safe, because the CPU settles exactly whenever it runs.
  Not tried yet.

## Round 15b: the same at 120 Hz, with frames in flight

Round 15 again with the display at up to 120 Hz (animation frames 8.3 ms apart, as measured), the end timestamp on
a marker pass that binds the frame's last outputs, and 1, 2 or 3 frames in flight (`?inflight=`). 10 s a
configuration, 21:16–21:26, laptop idle, windows visible, thermal Nominal throughout. Exactness held: every main page
(both browsers, 1–3 frames in flight) found all 4,049 checked arrivals, with none missed. Raw: `results/round15b/`;
table: `python3 -I tools/summarise_r15.py results/round15b`.

**3 × 10⁵-body frame plus the arrival pass, the GPU filter with 1 or 4 workers.** "Latency" is frame start to
decisions done (median); "interval" is the time between finished frames (median); "late" is the share of frames
whose latency is over 8.3 ms:

| Frames in flight | Chrome latency / interval / late | Safari latency / interval / late |
|---:|---|---|
| 1 | 8.5–9.1 ms / 15.8–16.5 ms / 56–75 % | 7.7–9.4 ms / 8.6–16.4 ms / 23–85 % |
| 2 | 7.3–7.5 ms / 8.34 ms / 5–6 % | 7.2–7.4 ms / 8.32–8.34 ms / 4.5 % |
| 3 | 7.2–7.5 ms / 8.35–8.37 ms / 6 % | 6.9–7.3 ms / 8.34–8.36 ms / 2–4 % |

With one frame in flight, the GPU's frame and the CPU's settling run one after the other: 5–6.5 ms on the GPU,
2.5–3.3 ms of round trip and settling. Together they just miss 8.3 ms, so only every other display frame gets a new
frame, about 60 a second. With two in flight, the CPU settles one frame while the GPU runs the next: 120 frames a
second, with decisions 7.2–7.5 ms after each frame starts. A third frame in flight adds little.

The CPU scan (16 workers, no GPU filter) already reached 120 Hz with one frame in flight. It runs alongside the GPU's
frame, and its 6.1–7.0 ms fits, at the cost of 16 busy cores.

**Without an N-body frame,** the GPU filter plus 4 workers takes 1.3–1.6 ms a frame (0 late in both browsers); a
4-worker CPU scan takes 8 ms (31–43 % late).

**10⁶-body frame:** too slow for 120 Hz in both browsers. Chrome's GPU needs about 8 ms, and frames finish every
8.5 ms with two in flight. Safari's GPU time rose from 9 ms in the first run to 15–20 ms in every later run (beside the CPU scan, at 1 worker, and with two
frames in flight; frames every 17–25 ms). Round 14's shared power budget may explain part of it; it was not
measured further.

**The controller.** With one frame in flight it stays at 1–2 workers, since the GPU sets the pace. With the extra
logic load in Safari it swung between 2 and 16 workers. Safari's timings are noisier, and a step every 10 frames is
too eager. It needs smoothing (an average over more frames, or a band of tolerance) before it can be trusted.

**Caveats.**
- **Chrome's GPU timer still fails in the CPU-scan configurations** (0 ms). There the marker binds only the N-body
  output, and that did not order it. Where the arrival pass runs, the readings (4.5–6.3 ms) agree with Safari's.
- **Safari had single frames of about 1 s** with 16 workers (three runs, one frame each).

**What this means (inferred).** At 120 Hz, two frames in flight are what make GPU estimates plus exact CPU decisions
fit: 120 frames a second, decisions 7.2–7.5 ms after each frame starts, about 1 ms of CPU on one or two workers. The
cost is one frame of latency on decisions, and that is safe: the decisions are exact whenever they run, and a
display frame is far shorter than any light-travel time in the game.

## Round 16: the crowd drawn in its own pass (first-person demo)

Run on 16 Dec 2026 on the same M5 Max (macOS 27.2; Chrome 159 with ANGLE on Metal, Safari 27.2; display at up to
120 Hz, where Safari now runs `requestAnimationFrame` at 120 Hz). It answers the question left by round 6: why the
first-person demo's crowd test stopped at 10⁵ bodies. Every variant climbed 10, 100, …, 10⁶, each step settling
1.5 s and measured 3 s, a step starting only if the one before held. Each figure is a single run. Full tables, system
logs and the GPU trace are in `demo_SRKit_first_person` (branch `claude/crowd-sweep-m5max-2026-12-16`,
`bench/CROWD-M5M-sweep-2026-12-16.md`).

| Drawing, HDR on | Chrome (GPU timer) | Safari (frame time only) |
|---|---|---|
| Points in the view's remap pass | 3 × 10⁴ held; 10⁵ fails at 12.1 ms a frame | 10⁵ held; 3 × 10⁵ fails (p95 54 ms) |
| Same, 2 px cap, no halo, or sorted | Fails at 10⁵ (11.6–13.1 ms) | Fails at 3 × 10⁵ |
| Points in their own half-float target, 0.25–0.999 of the screen | **10⁶ at 120 fps**, 2.4–3.2 ms a frame; the crowd's pass 0.1–0.2 ms | **10⁶ at 120 fps** (p95 9–10 ms) |

- **Not fill, not the solve, not the point count.** Capping points at 2 px barely helps. The same points in their own
  pass cost 0.1–0.2 ms, at any target size up to 0.999 of the screen (measured).
- **Sharing the pass is the cost.** With points in the view's pass, the frame grows faster than the count (HDR off,
  Chrome: 4.4, 7.4 and 49.8 ms at 3 × 10⁴, 10⁵ and 3 × 10⁵) and roughly doubles with HDR's float target (12.1 against
  7.4 ms at 10⁵). A Metal System Trace of Chrome's GPU process at 10⁵: 891 against 406 ms a second of fragment work,
  and 1,457 against 18 render encoders with vertex work but no fragment work (measured).
- **Why** (inferred, not proven): on Apple's tile-based GPU, thousands of small blended primitives in the same pass as
  an expensive full-screen draw force hidden-surface-removal flushes or partial renders that store and reload the
  target. Whether other GPUs behave the same is untested.
- **Memory, CPU and heat** limited nothing: at least 70 GB free, thermal state nominal, GPU peak 16.7 W in the
  failing Chrome steps; the own-pass runs held the GPU at 450–640 MHz and 1.3–3.1 W.
- **Safari's timer** has 1 ms resolution, so its "125 fps" is 120 Hz rounded.
- **Not covered:** the VR path (still drawn in the view's pass), native retina resolution (Chrome's buffer here was
  1308 × 800), other devices, and Safari's single failure at 10⁵ with HDR off.

The demo's default drawing is unchanged for now.

## Round 17: no precision lost on the fast paths

Run on 16 Dec 2026 in a cloud container (Intel Xeon at 2.1 GHz, SSE2, one core; Linux). The question: if SIMD and the
GPU are to carry real work, do they give exactly the answers the scalar path gives? Two kinds of answer are checked
here; the other half of round 17, the exact arrival decision itself in WGSL and in SIMD lanes, is
[`CLOCKS-GPU.md`](CLOCKS-GPU.md).

**Decisions** (which events arrive in a frame, in which order, on which exact millisecond tick) must be the same bytes
on every path. The fast paths only pick candidates; the exact integer clock (`srkit_log::exact::arrival_tick`) settles
each one. `tests/arrival_bytes.rs` builds three scenes (600, 600 and 400 events; at rest, 0.6 c and 0.3 c; 50 and
2,000 ly; 120 and 60 Hz) and 1,326 windows, including 240 (80 a scene) that start or end exactly on an event's
tick or one tick after it. For each window it compares the list of (event, tick) pairs from:

- every event settled exactly;
- the `f64` CPU filter, then settling;
- an `f32` emulation of the WGSL `ARRIVE` kernel (`web/arrive.js`), raw and rebased, then settling.

All are the same bytes (measured). The same windows, written to `web/arrive-ci.json`, also run through the real
WGSL kernel on a software GPU (Mesa's lavapipe, `web/ci_gpu.mjs` section 5, in CI): 2,652 window-and-mode runs,
3,226 arrivals due, none missed, every list the same as the exact scan (measured).

**Same bits on every machine.** The first CI run on an Arm runner (`aarch64`) made a slightly different test scene
from `x86_64`: the scene generator (`src/arrive.rs`) used the platform's `sin`, `cos` and `cbrt`. It now uses `libm`,
as SRKit does, and the fixture is the same on both (measured in CI). The decisions themselves had agreed on Arm too.

**Margins.** The GPU filter must never miss, so its window is widened by the worst `f32` error. WGSL allows 2.5 ulps
for `/` and `sqrt` and lets the compiler fuse; 16 ulps a result is assumed. The margin is
`max(1, ceil(2 × worst error / frame))` frames:

| Scene | Raw `f32` events | Rebased arrival times |
|---|---|---|
| 50 ly, at rest, 120 Hz | 4 frames | 1 frame |
| 50 ly, 0.6 c, 120 Hz | 4 frames | 1 frame |
| 2,000 ly, 0.3 c, 60 Hz | 69 frames | 1 frame |

With no margin the filter missed 127 arrivals in the 2,000 ly scene (`the_margin_is_needed`), so the margin is
needed, and raw `f32` events far from the origin are not usable: rebase them first.

**Geometry** (the `f64` N-body sum) should be bit-identical too. The earlier SIMD kernel (`simd64`) sums ordered pairs
in lanes, a different order from SRKit's loop: within 1.5 × 10⁻¹⁵ of |a|, but 668 of 768 components differ in the last
bits (measured). `src/simd.rs` now has `newton_pairs_exact64`, which keeps SRKit's order exactly: the same unordered
pairs i < j, two pairs (i, j) and (i, j + 1) per lane; lane results are added to body i one at a time, in order; body
j's update is a vector load, subtract and store, which is per lane and so exact; nothing is fused; the tail is scalar.
`tests/bitwise.rs` checks it against `srkit_gravity::nbody::newtonian` bit for bit: 448 cases (n from 0 to 513, four
pairs of G and softening, five spreads, mass decades, two seeds) and awkward layouts (lattice, ring, line, coincident
bodies). Summing the two lanes together first instead makes both tests fail by 1 ulp, so the test can tell.

It is also the fastest (`examples/time_exact.rs`, median of 9; `results/round17/xeon-time_exact.txt`):

| ns a pair, Xeon SSE2, one core | n = 100 | n = 1,000 | n = 4,000 |
|---|---|---|---|
| SRKit's loop (`nb/srkit`) | 4.81 | 4.51 | 4.76 |
| Bit-identical SIMD (`nb/exact64`) | 3.15 | 2.98 | 3.07 |
| Reordered SIMD (`nb/simd64`) | 4.28 | 4.21 | 4.10 |
| Ordered pairs, scalar (`nb/soa64`) | 7.77 | 8.00 | 8.47 |

So on this machine bit-identity costs nothing: 1.55× SRKit's loop at n = 4,000 and 1.34× the reordered kernel, since
unordered pairs do half the work (measured). Lanes are two wide in `f64` on SSE2, NEON and `simd128`. NEON is checked
for bit-identity in CI on an Arm runner but not timed; `simd128` compiles but is neither run nor timed (both
inferred to behave the same, since each lane is plain IEEE arithmetic).

**Charts.** `tools/plot_performance.py` draws the measured figures (aberration, the gravity frame, the crowd, this
round) as SVG into `docs/img/perf/`, from `results/scale/summary.md` and `results/charts/*.csv`. Each chart names its
machine, browser, date and source.

## Next

**In CI since 16 Dec 2026** (on every push, standard runners, no GPU): the CPU fast paths against SRKit's `f64` paths
(`tests/accuracy.rs`), and the WebGPU kernels of rounds 5 to 10, the GPU tree build included, run unchanged on a
software GPU at up to 10⁴ items and checked against `f64` (`web/ci_gpu.mjs`, 95 checks). The `f64` references are
checked against SRKit's binding to 10⁻¹⁵. The software GPU reproduces the M5 Max's re-centring result (4.6 × 10⁻²
raw against 10⁻⁴ at 1,000 radii). Since round 10 the GPU tree has its own leaves and walk, so it is held to its own
error bounds (about twice what the software GPU gives) and to within 4× of the CPU octree's median, not to equality;
its structure is checked after every build. Round 17 added, also in CI: the `f64` SIMD pair loop against SRKit bit for
bit on `x86_64` and `aarch64` (`tests/bitwise.rs`), the light-arrival decisions byte for byte natively
(`tests/arrival_bytes.rs`) and through `web/arrive.js`'s WGSL on the software GPU (`web/ci_gpu.mjs` section 5), and the
exact arrival check in 32-bit limbs (job `clocks`, [`CLOCKS-GPU.md`](CLOCKS-GPU.md)). The Metal code and the frame page
are not in CI.

- **The GPU N-body backend, after round 10.** Built: the tree on the GPU (0.9 ms Metal, 1.1 ms Chrome, 2.2 ms Safari at
  10⁶), quadrupoles with depth-bounded passes in WebGPU, a far-first walk with small leaves, softening, a step cap, and
  a whole frame on the GPU (6.2 ms at 10⁶ in Metal, 7.4 ms in Chrome). Leaf 4 is the default (Tony, 16 Dec). Open, for
  Tony: the softening length, and whether the CPU computes an exact f64 near field for the bodies near the player.
  Still to do:
  - a renderer frame loop with two or three frames in flight, and timestamps read late (done in the benchmark pages by
    round 15b; not in a renderer);
  - realistic initial conditions for the loops (a cold cube collapses, which is not the game's case);
  - Metal `gbo`/`gbh` still test "small" first; only `gqo` and the WebGPU walks were changed.
- **Work outside the seat's light cone at low priority** (Tony's idea, 16 Dec; measured in round 11). An event the
  seat cannot yet see has slack before its light arrives. If it lies a gap σ = d − c Δt outside the seat's past light
  cone (galactic frame), the seat sees it no sooner than σ/(2c) of galactic time, whatever the seat does: the gap
  closes at most at 2c. In the seat's proper time it can come sooner: σ e^(−η)/c at the earliest for a seat closing
  at rapidity η (exact head-on), so the bound needs the highest rapidity the seat can reach meanwhile. Both bounds
  held in 50,000 random cases of inertial seats (`tools/cone_slack_check.py`); not an oracle row. Round 11: at
  utility or background priority such work leaves a frame on the 6 Super cores almost untouched, but runs on one
  Performance cluster at reduced clocks, 12–16 % of the machine. The results must not depend on when the work
  finishes (engine rule 5). Open for Tony: whether the engine schedules work by light-cone deadline at all. If it
  does, either accept the small low-priority share, or split the cores between fixed pools by hand. Untried: fixed
  pools (6 frame + 12 slack at user-initiated priority). Built for round 12: `srkit-cputree pools`, any frame pool beside any
  slack pool, with threads named by core type (`top`, `rest`, `half`, `all`, or a type's name) so the same cases run
  on any machine. Each line records the machine and its core types, and thermal pressure at the start and end
  (`PM=`, a powermetrics log); `COOL=1` waits for Nominal before each case. Script: `tools/run_r12.sh`; tables:
  `tools/summarise_r12.py`. QoS is macOS-only: elsewhere the tool runs with no QoS (`"qos_supported": false`) until
  nice values or thread priorities are added.
- **CPU and GPU together on light arrivals** (round 15): the GPU filter plus exact CPU settling is exact, and about
  30–50× cheaper for the CPU than scanning. Far events need f64 rebasing on the CPU. Round 15b (120 Hz): two
  frames in flight reach 120 frames a second with decisions 7.2–7.5 ms after each frame starts. Still to do: a seat
  that changes course mid-run (rebasing spread over frames); a smoother controller; Chrome's GPU timer in CPU-scan
  frames.
- **The frame on the GPU, the CPU free for slack work** (round 14): with GPU headroom, user-initiated slack on the
  Performance cores takes 76 % of the CPU at 0.4 % frames late; near the GPU budget, CPU load takes the GPU's power.
  Next: the same in a browser (WebGPU frame, slack in web workers), and frames with two or three in flight.
- **Slack work in the frame's idle time** (after round 12; timed in round 13: a quarter of the machine at 0.3 % frames late): `srkit-cputree gaps`
  runs slack work in chunks of 256 bodies (about 0.3 ms on one core), free or only between frames. Each slack thread
  starts a chunk only if its own running estimate of a chunk's time ends `MARGIN_MS` (0.5) before the next frame.
  A first version closed a shared gate from the frame thread after a sleep. That sleep overran, so 12–16 of 18 slack
  threads were still mid-chunk when frames began; the deadline check fixed it (0 in 240 frames). Script
  `tools/run_r13.sh`; tables `tools/summarise_r13.py`. Round 12 shows the frame slows with how much else runs
  (through the clocks), not with where it runs.
- **Other devices.** The M5 Max figures are a reference. The tools are written to run elsewhere:
  - the CPU tree anywhere Rust runs;
  - the WebGPU pages in any WebGPU browser, including Chrome on Windows or Linux with an Nvidia GPU;
  - Metal only on Apple hardware.

  A native Nvidia path (CUDA or Vulkan) would be a new backend. Not planned; WebGPU in Chrome covers Nvidia GPUs for
  a first look. The results must not depend on when the work finishes
  (engine rule 5), so only scheduling changes, never the arithmetic.

  The `f64` CPU path stays the reference, and 1PN terms stay on the CPU in `f64`.
- **The first-person renderer at many bodies** (answered by round 16): per-body relativity is not its limit (10⁶
  light-cone meetings take 0.06 ms on the GPU), and neither is fill. Points drawn inside the view's own render pass
  are; in their own pass, 10⁶ hold 120 fps in Chrome and Safari. Still open: the VR path (it still draws in the
  view's pass), native retina resolution, other devices, and Safari failing at 10⁵ with HDR off (one run).
- **Ship the `simd128` build**, and the bit-identical SIMD kernel (`newton_pairs_exact64`, round 17) as SRKit's own
  N-body loop; both are bench-only for now. Because it adds lanes in scalar order, native and wasm stay bit-identical
  with no extra rule. Time it on NEON and in browsers first.
- **Threads**: WebAssembly threads for the pair loop need a cross-origin-isolated page. GitHub Pages cannot set those
  headers itself, so this is inferred to need a service worker. Natively, 18 threads gave 10–14× over one core.
- **Keep GPU outputs on the GPU.** Browser read-back costs 0.4 ms plus 5 to 10 ns an item. For aberration and
  vertices that is more than the CPU's own SIMD path at every size measured.
- **Benchmark with the page visible.** The page now logs visibility; a hidden page ran 2–2.6× slower in round 6.
