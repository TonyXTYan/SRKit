# Batch speed-ups: benchmark, plan, build, repeat

Work done on many items at once (stars, vertices, bodies): where the time goes, what was changed, and what it gained.
Every change is checked against the one-at-a-time path and the oracle, and the native and WebAssembly builds still
agree to the bit (`tools/bits.js`). Numbers are nanoseconds per item on one shared 4-core Xeon at 2.3 GHz, the
median of nine batches (`src/batch.rs`; `cargo run --release --bin srkit-batch`, and `node bench_batch.js` on the
`wasm32-unknown-unknown` build). The machine is shared and drifts by up to 1.5× between runs, so the gains below are
ratios taken within one run. Raw files: `results/batch/r<round>-<target>.json`.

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

**3b. SIMD for the Newtonian pair loop: no gain, dropped.** Building with `+simd128` (auto-vectorisation) changed
nothing measurable, and nor did rewriting the pair loop into explicit lanes of four (bit-identical; not kept): native 4.4–5.9 ns per pair before and 4.6–6.2 after, wasm 5.5–6.1 and 5.6–6.2. Inferred, not profiled: each
pair costs one division and one square root in `f64`, the vector forms of those have about the same per-element
throughput as the scalar ones on this class of core, and `f64` lanes are only two wide in `simd128`. The pair loop is
bound by `1/(r² √r²)`, not by the arithmetic around it.

**4. Retarded points of an inertial body prepared once** (`body::InertialView`). A ship's mesh is one motion and a
thousand vertices. `RigidBody::seen` works out `|w|` four times, `cosh` and `sinh` twice, `tanh` once and `e^±φ`
once per vertex; `InertialView::new` does all of that once, so a vertex costs one rotation and two square roots (the
light-cone meeting and the direction `k`). It also takes `1 - v²` as `1/γ²` instead of from `v`: the light-cone time
of a body coming at the observer is `∝ 1/(1 - v²)`, so `seen`'s rounding of `v²` costs it `γ² ε` relative. At `φ = 5`
(`γ² = 5.5 × 10³`), against 50-digit mpmath, `seen` is 4,000 ulps out and `InertialView` 0.5. **6× native, 4–6× wasm.**
Agrees with `seen` to 1.2 ε once that `γ²` is allowed for, and lands on the light cone to 64 ε at every rapidity up to
`φ = 300`, where `seen` divides by a rounded-away `1 - v²` past `φ ≈ 19`. `body_seen_batch` (JavaScript
`body.seenBatch`) now uses it for inertial bodies, so the first-person demos get it without a change of API.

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
  cross-origin isolated, and two runs differed by up to 40% on some cases. Native numbers on the Mac are still to do.

## Next

- WebAssembly threads for the N-body pair loop (needs a cross-origin-isolated page; GitHub Pages cannot set those
  headers itself, so inferred to need a service worker).
- The demos' star field and ship drawing through the `f32` form of round 1 on the GPU (already GLSL per pixel; the
  star catalogue could move to a compute pass).
- A WebGPU Newtonian force pass in the demos for large swarms (debris, fleets), relative coordinates, `f64` 1PN
  correction kept on the CPU.
- Native timings on Apple silicon.
