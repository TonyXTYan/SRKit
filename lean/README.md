# Proofs about SRKit's algorithms

Lean 4 proofs of what SRKit's closed forms, searches, integrators and integer clock claim. Nothing else in SRKit needs Lean:
not the crates, not the bindings, not `tools/check_all.sh`. Lean and Mathlib are v4.36.0, and Mathlib is the only dependency.
[GRKit](https://github.com/TonyXTYan/GRKit)'s proofs import this folder for the parts both kits use (Kerr's closed forms,
bisection, the bracketed search).

**What a proof here means.** Lean checks mathematics about definitions copied from the code by hand. It does not check that the
Rust implements them: [`bridge/compare.py`](bridge/compare.py) holds the compiled code against the same definitions on random
inputs, which is sampling and not proof. Unless a line says otherwise the statements are over the real numbers and say nothing
about `f64` rounding. The integer clock has no rounding, so there only the copying stands between proof and program.
There is no `sorry`, and no axiom beyond Lean's three standard ones.

## Coverage

[`coverage.tsv`](coverage.tsv) lists every `pub fn` with its status, the theorems that cover it and what they leave out.
`python3 lean/scripts/coverage.py` counts it, checks that each theorem and function named exists, and lists the public
functions that have no row yet.

| proved | part | open | coverage | plumbing | unsuited |
|---|---|---|---|---|---|
| 332 | 15 | 0 | 96% | 305 | 8 |

*Proved* means that the mathematics the function computes is a theorem, not that the Rust is verified or that `f64` is accurate;
the last column of the map says what is left out. *Part* means some of what it claims. *Unsuited* functions are fits and
previews, where a test is the right check. Coverage is proved / (proved + part + open). A few rows cite theorems of
[`physlib_Relativity`](https://github.com/TonyXTYan/physlib_Relativity) (`physlib:` in the map), which holds the general physics: velocity
addition, Schwarzschild orbits, redshift. They are named, not needed: nothing here imports that library.

## What is proved

**The exact clock** (`ExactClock.lean`, over `ℕ`; `causal.rs`, `time.rs`). `arrived_iff_light`: the integer test holds exactly when
`|Δx| ≤ (c g/f) n`. `compareWide_eq`, `compareNarrow_eq`: both code paths return it, overflow exits and carries included.
`lightTicks_isLeast`: `light_ticks` is the first tick at which light has arrived. `settle_sound`, `settle_eq_first`,
`settle_complete`: what `settle_arrival` returns and when (see the gap below). `ArrivalTicks.lean`: rounding an emission up to a
tick is never early (`fix_never_early`) and late by at most `⌈1/(1 − β)⌉` ticks (`tick_delay`); `bodyClock`: a fast body's clock in
the form that keeps its digits.

**Light cones** (`LightCone.lean`; `roots.rs`, `segment.rs`, `shoot.rs`). For `|v| < 1`, `|w + u v| = u` with `u ≥ 0` has exactly one
solution, and `light_meets_line` returns it on both branches (`lightMeetsLine_iff`; `recv_inertial`, `send_inertial`,
`lightIntercept_iff` for the callers). Under constant proper acceleration the closed form is the light cone, its discriminant is
never negative (`cone_disc_nonneg`), and at most one root lies on each side in time. `seen_lead`: a target seen at angle `θ` from
its motion is hit by leading the image by `2 arctan(β sin θ/(1 + β cos θ))`.

**Light delay on a burn** (`LightDelay.lean`). A path of constant thrust is null-separated from an event when a quadratic in `e^w`
vanishes, at any angle between thrust and motion (`steered_iff`) and on a burn or coast of a trip seen from off its line
(`piece_iff`, `coast_iff`). The two roots are one reception and one emission, and the code's sign test picks the right one.

**Bracketed searches** (`Searches.lean`, `SearchFix.lean`, `Roots.lean`). `fixed`: Newton's steps in a bracket, then bisection of what is
left if they run out, end within the stated tolerance for every rising function with slopes between positive bounds. This is
`roots::newton` as it is now. `never`: before that, a function with slopes between `3/4` and `3` on which any number of steps
ended more than 1 from the root. `reach_finishes`: the search behind
`reach` always ends, because `f f′` falls by 4 at every step.

**Boosts** (`Boost.lean`, `LightDirections.lean`, `Spinors.lean`; `kinematics.rs`, `collide.rs`, `optics.rs`, `lorentz.rs`). The vector boost keeps
the interval; its inverse; composition of velocities; centre-of-momentum frame, elastic collisions, first contact. Doppler,
aberration, radar and the lit front follow from that one boost. In `SL(2, ℂ)`, the polar split and the Wigner rotation:

    B(φ₁, m) B(φ₂, n) = B(w₁₂) R(−Ω),   tan(Ω/2) = sin θ s₁s₂/(c₁c₂ + cos θ s₁s₂),   s, c = sinh, cosh(φ/2).

**Motion** (`Motion.lean`, `Observers.lean`, `Sight.lean`, `Views.lean`). Hyperbolic motion, burns, the rocket equation, trips; Born-rigid
bodies, horizons for any event, steered acceleration, circular orbits, Sagnac; which event of a moving body's point is seen;
planes, rotation vectors, clocks along a chain, sampled motion, the inbox, last light. `thomas_turns` (`Gaps.lean`): a gyroscope
carried round a circle turns by `−2π(γ − 1)` a lap.

**The gravity patch** (`NBody.lean`, `Integrators.lean`, `ClosePass.lean`, `Kepler.lean`; `srkit-gravity`: Newtonian and first post-Newtonian forces on special
relativity, not general relativity). The softened Newtonian forces keep momentum, angular momentum and energy. Yoshida's weights
are the only real solution of their equations. The leapfrog in `dt = ds/U` keeps two bodies exactly on their orbit, whatever the
step if the orbit is bound (`on_orbit`, `same_conic`); for any number of bodies, 1PN terms included, a step of `−h` undoes one
of `h` (`leap_back`); the extrapolation removes the even powers of the substep (`extrapolate_exact`). The universal-variable
Kepler step solves `ẍ = −μx/r³` on every branch, with one root (`propagate_solves`). `PostNewtonian.energy_1pn`: for two bodies in any frame
the first post-Newtonian pull keeps the first post-Newtonian energy, up to `1/c⁴`. The two were typed in from different formulas, so a
wrong coefficient in either would show.

**Work and error in the 1PN sum** ([`EIH.lean`](SRKitChecks/EIH.lean)). For n bodies, `eih_corrections` calls
`pair_terms` once per ordered pair in the cache pass and twice per ordered pair in the correction pass.
This gives 3n(n−1) calls and 4n temporary scalar values. The direct formula visits n(n−1)(n−2) distinct-index triples.
For n ≥ 2, if a pair term has absolute error at most p, each cache addition at most d and the final subtraction at most e,
the absolute error after exclusion is at most (n−2)p + (n−1)d + e per component. Recomputing the same excluded term
cancels its pair error. The addition that included it can still lose a small term. `dot_error` and `channel_error`
propagate the bounds through one pair's cache-dependent contribution with fixed coefficients. `body_error` adds
these contributions for one body, with an explicit allowance for coefficient errors and the remaining arithmetic.
The accuracy of the physical approximation is a separate question. The Rust unit tests
count calls and exercise cancellation. The bridge compares the compiled corrections with a direct high-precision sum.
For timings of the correction alone run `cargo run --release --locked --example eih` from `bench/`. Only the last column
is measured time. The cache payload leaves out the allocator, inputs and output array.

**Kepler's equation in one shot** (`KeplerOneShot.lean`; `PolyCheck.lean` and `KeplerSigns.lean` are its tools). `one_shot`: for every
`0 ≤ e ≤ 1` and `0 < M ≤ PI`, Markley's cubic start and the one correction after it give a value within `10⁻¹⁶ E` of the only
root `E`. With `sin` between Taylor polynomials the start's error is the sign of polynomials in two variables on a rectangle,
which Lean's kernel checks in exact integers on boxes (`start_residual`); the correction loses it to the fifth order.

**The expanding universe** (`Expanding.lean`, `Conformal.lean`; `srkit-flrw`). The scale factor solves Friedmann's equation; drag; horizons;
`F = ₂F₁(1, ½; c; y)` obeys `y(1−y)F′ + (c − 1 − y/2)F = c − 1`, so each closed form is an antiderivative of `1/a` (`conformal_time`).

**General relativity's scalars** (`Kerr.lean`, `Statics.lean`; `srkit-gr`). Horizons, ergosurface, circular orbits, the photon orbit and
the ISCO closed form of Kerr; Shapiro delay, clocks in a weak field, Hawking's lifetime from the mass-loss rate.

**Measured values and units** (`Uncertain.lean`; `srkit-uncertain`, `systems.rs`, `conventions.rs`). `covariance_eq`: slopes along
independent sources give `J Σ Jᵀ`, whichever square root of `Σ` they came through. `mul_series`, `div_series`, `map_series`: the rules
for slopes and curvatures agree with the operations up to third order, with the remainder written out. `five_point`, `corners`,
`corners_higher`, `corners_triple`: the finite steps are exact for a quartic. `geometrised`, `energy`, `planck`: in each system the constants it sets to 1 are 1;
`unit_times`: so a formula right in one is right in all. `power_in_unit`, `powers_of_g`: the power of `G` or `ε₀` in every unit, so what
their errors do to a conversion; `gm_free_of_g`: `GM` converts without `G`. `JetFunctions.lean`: for each of the 21 functions of `jet.rs`, that the
slope and curvature the code writes are its first two derivatives. A slip there would leave every value right and only the error bar wrong.
`mean`, `variance`: the bias `½ tr H` and the spread `√(|d|² + ½ tr H²)`, from the first four moments of a normal distribution.

## Assumed, or not covered

- **Settling a fast receiver.** `settle_arrival`'s comment says the tick is unique for a receiver slower than light. Rounding of
  positions to the grid breaks that for very fast ones: light gains only `(1 − β)L` grid steps a tick on a receiver running
  away, `L` being light's steps per tick, while rounding moves a position by up to half a step on each axis. So the check can go
  yes, no, yes (`runaway_not_monotone`), and two good estimates can settle on ticks a few apart (`settle_depends_on_estimate`:
  66 and 69). The tick returned always passes the check and its predecessor always fails (`settle_sound`).
  `arrived_mono_of_speed` gives the safe range, `1 − β ≥ √3/L`:

  | clock | `L` | safe up to |
  |---|---|---|
  | millisecond, metre (default) | 299 792 | `γ ≈ 294` |
  | microsecond, metre, or nanosecond, millimetre | 299.8 | `γ ≈ 9.3` |

  Far from the origin `f64` positions are spaced `s` grid steps apart, and it is `1 − β ≥ √3 (1 + s)/L` (`arrived_mono_far`).
- `f64` rounding everywhere but in the integer clock, and the clock's error returns.
- Cited, not proved: Butcher's theorem behind order conditions, the composition theorem behind Yoshida's weights, and Gragg's,
  that a symmetric step errs in even powers only.
- Step-size control and convergence of the integrators; that the first post-Newtonian equations are the right ones, and three or more
  bodies under them (SymPy, `GRA-2`); the light-delayed gravity.
- That a normal distribution has the moments quoted (SymPy, `UNC-1`).
- That Kerr's metric solves Einstein's equations.
- The JavaScript and Python bindings, which wrap these functions.

## Checking

With [elan](https://github.com/leanprover/elan), which fetches the pinned Lean by itself, in this folder:

```sh
lake exe cache get                        # Mathlib, already built; without it the build takes most of an hour
lake build
lake env lean scripts/CheckAxioms.lean    # fails on `sorry` or any axiom beyond Lean's three standard ones
```

Without Lean, from the top of the repository:

```sh
python3 lean/bridge/compare.py            # the code against the formulas, some seconds; needs cargo and mpmath
python3 lean/scripts/coverage.py          # the map against the theorems and the source
```

[`lean.yml`](../.github/workflows/lean.yml) checks the proofs on GitHub when they change, and [`ci.yml`](../.github/workflows/ci.yml) runs the last two with the
tests. `bridge/model.py` is the Lean definitions written out in Python by hand. If a definition changes in one, change it in the other.

## Where they came from

These files were written on 23 December 2026 in `physlib_Relativity`, in
[`PhysLibRelativity/Kits`](https://github.com/TonyXTYan/physlib_Relativity/tree/cadcb9e/PhysLibRelativity/Kits), and moved here with every statement unchanged.
Their history is there, up to commit `cadcb9e`, with the notes on what the proofs turned up: a search that could swing for ever, a
Kepler solver that ran away at high eccentricity, a fast body's clock losing digits, and an arrival tick that could be early,
all mended since.

On 25 December 2026 the formulas of some ninety more functions that a theorem covers were compared with the compiled code for the first time. That turned up one fault, mended
since: `Worldline::light_cone_coordinates`, and the rapidity on a steered burn, came from a speed that had already been rounded. Near the
speed of light that keeps few digits: the distance was off by 4 parts in 10¹⁰ at rapidity 9 and by 3 in 10⁴ at 15.
