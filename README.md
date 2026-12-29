# SRKit

SRKit works out journeys, clocks and signals near the speed of light, from exact formulas. It says how much a traveller ages, what each observer measures and sees, and whether a signal arrives in time, even in an expanding universe. Gravity can be added as a correction.

Inside, it is special relativity in 3+1 Minkowski spacetime from closed forms: piecewise-analytic worldlines, exact proper time, light-cone queries, an exact integer clock, flat ΛCDM seen from inside, and a small set of general-relativity scalars. Rust, with JavaScript (WebAssembly) and Python bindings.

It is the engine for *The Special Relativity Game* and stands alone: nothing here depends on the game. The game's repository carries this one as a submodule. The Relativistic Navigator, a single-page explorer of relativistic travel that runs on the engine, was in `navigator/` here until 15 December 2026; it now has its own repository, [`TonyXTYan/demo_SRKit_Navigator`](https://github.com/TonyXTYan/demo_SRKit_Navigator), with its history, and pins a commit of this one.

**Status: version 0.3.0, the first complete one with a free choice of clock.** MIT licence ([`LICENSE`](LICENSE)). Nothing is on crates.io, npm or PyPI yet: the published name is not settled, so every crate is `publish = false`. Code and text were written with [Claude Code](https://claude.com/claude-code); see Credits at the end.

Comments and READMEs cite the game's design record in places: question IDs such as R71.4, and paths under `docs/` such as `docs/engine/spacetime-package-plan.md` (the plan this package follows). That record lives in the game's repository, which is not public yet.

## Built with SRKit

| Project | What it is | Where |
|---|---|---|
| Slow-light first person | Fly a ship with six degrees of freedom where light is slow: aberration, Doppler colour, clocks, collisions, shots at light speed; browser and VR. The modules it relies on (Lorentz frames, bodies, collisions, shots) are in `srkit-core` on `main` | [Live](https://tonyxtyan.github.io/demo_SRKit_first_person/) |
| Relativistic Navigator | Plan a ride at constant acceleration to a real star, the Galactic centre or Andromeda, and see the clocks, sky, maps and spacetime charts as the traveller would | [Live](https://tonyxtyan.github.io/demo_SRKit_Navigator/) · [Code](https://github.com/TonyXTYan/demo_SRKit_Navigator) |
| A first course in special relativity | Lessons and a talk written in LaTeX with [TeXCast](https://github.com/TonyXTYan/TeXCast); `srkit-edu` draws the spacetime diagrams and SRKit the live scenes | [Live](https://tonyxtyan.github.io/demo_TeXCast_SRKit/) |
| *The Special Relativity Game* | An idle game from a space start-up in the 2000s to the heat death of the universe; SRKit is its engine | Not public yet |
| A 2D relativity puzzle sandbox | Levels won by events every frame agrees on | Planned; name not settled |

The project site, [tonyxtyan.github.io/SRKit](https://tonyxtyan.github.io/SRKit/), is built from [`site/`](site/index.html) and [`labs/`](labs) by `tools/build_site.sh` and published from `main` by `.github/workflows/pages.yml`: a grid of live labs that run this engine's WebAssembly build, a calculator, and the `srkit-edu` diagrams. Its films are on the branch [`assets-only`](https://github.com/TonyXTYan/SRKit/tree/assets-only), which shares no history with the source, and `assets-only.lock` names the commit of it that the build takes ([how to change one](site/README.md)). Until 15 December 2026 that address served the Navigator.

## Labs

Special relativity to play with, worked out live by SRKit in the browser: the twin paradox with a star to drag, a die that flies past at nearly the speed of light, a pole in a barn, Einstein's train, a light clock and Bell's spaceships to ride along with, all speeds on one disc, a ship that ends up turned without turning, a horizon with no gravity, the sky at 0.95 c, jets that seem faster than light, muons, a spinning ring, fast billiards, a spacetime diagram to drag about, ships to hail with pulses of light. Six more add SRKit's gravity, which is a correction to special relativity and not general relativity, and say how far it can be trusted next to the exact answer: a star that bends light into a ring, starlight past the Sun, a radar echo that is late, clocks in orbit, an orbit that never closes, and a pull that travels at c. [`docs/labs.md`](docs/labs.md) derives what each shows, says which oracle rows it is checked against, and how to put one in a page of your own. `tools/build_labs.sh --serve` runs them from a checkout. They are laid out as the labs of [QMKit](https://github.com/TonyXTYan/QMKit), whose kit they use: [`labs/tools/from_qmkit.mjs`](labs/tools/from_qmkit.mjs) has the version and the changes.

## The crates

| Crate | What it is | `no_std` |
|---|---|---|
| [`srkit-core`](crates/srkit-core) | Segments, worldlines, light cones, itineraries, rides, optics, rockets, horizons, charts, the exact clock and exact causal predicates | yes; `alloc` only for owned worldlines |
| [`srkit-flrw`](crates/srkit-flrw) | Flat ΛCDM in closed form: scale factor, conformal time, the event horizon, reach, last contact, Hubble drag, the de Sitter limit | yes |
| [`srkit-gr`](crates/srkit-gr) | Closed-form scalars: Schwarzschild and Kerr time dilation and ISCO, Shapiro delay, deflection, Hawking radiation | yes |
| [`srkit-gravity`](crates/srkit-gravity) | A gravity patch on special relativity, not general relativity: N-body forces in flat spacetime, Newtonian with symplectic integrators at a fixed step or an adaptive one that follows close passes to a tolerance, the exact Kepler step, optional first post-Newtonian (EIH) terms, a field that can travel at c (kicks arrive after r/c, orbits stay bound), fast bound systems placed by a Lorentz boost, and what a moving observer sees through slow light | yes; needs `alloc` |
| [`srkit-log`](crates/srkit-log) | An append-only event log read through light cones: each receiver gets events in the order their light arrives | no |
| [`srkit-edu`](crates/srkit-edu) | Minkowski diagrams as deterministic SVG | no |
| [`srkit-uncertain`](crates/srkit-uncertain) | Measured inputs: values with one-sigma spreads that keep their correlations, a test of the linear approximation, any `f64` function pushed through by finite steps, and a seeded Monte Carlo. `srkit-core` re-exports it as `uncertain` | yes |
| [`srkit-wasm`](crates/srkit-wasm) | The WebAssembly binding: a plain C ABI. [`js/srkit.src.js`](js/srkit.src.js) is its loader, [`js/srkit.d.ts`](js/srkit.d.ts) its types | no |
| [`srkit-py`](crates/srkit-py) | The Python binding (PyO3, abi3). Its own small workspace: it needs a Python toolchain | no |

## What the core does

**Units.** Geometry is in natural units with `c = 1`: choose a unit of time and measure lengths in the distance light covers in it (seconds and light-seconds; Julian years and light-years in the game). Velocities are fractions of `c`, rapidities are dimensionless, proper accelerations are rates of change of rapidity. `srkit_core::units` has the exact SI constants and `Units` converts both ways. Rapidity, not velocity, is a segment's state, so a ride at γ 10⁶ keeps every digit. [`systems.rs`](crates/srkit-core/src/systems.rs) converts any quantity between SI, `c = 1`, geometrised, particle-physics and Planck units, and [`conventions.rs`](crates/srkit-core/src/conventions.rs) translates between the two metric signatures. Both work on inputs and outputs only ([`docs/conventions.md`](docs/conventions.md)); Rust only so far.

**Measured inputs** ([`srkit-uncertain`](crates/srkit-uncertain)). A value with a spread keeps its slopes along the independent sources of error, so results that share an input stay correlated and `x − x` is exactly `0 ± 0`. It carries the second derivatives too, and flags a result whose linear σ should not be trusted. `through` takes any function of the kit's as it is; `cargo run --example uncertain` shows it.

**Segments** ([`segment.rs`](crates/srkit-core/src/segment.rs)). Each gives position, velocity and proper time as explicit functions of coordinate time, and the inverse. Nothing is stepped.

| Kind | Motion | Proper time |
|---|---|---|
| `Rest`, `Inertial` | Still, or at constant velocity | Linear |
| `Hyperbolic` | Constant proper acceleration along the motion | Closed form (`log1p`) |
| `Steered` | Constant proper acceleration at any angle, the direction fixed aboard | Closed form |
| `Burn` | Constant thrust while the mass falls, for any exhaust speed | Closed form by proper time; a bracketed root by coordinate time |
| `Circular` | A circle at constant speed | Linear |
| `Null` | A light-like jump | None passes |

**Worldlines and light cones** ([`worldline.rs`](crates/srkit-core/src/worldline.rs)). `send(event)` is the moment on a worldline whose light reaches an observer: what that observer sees. `recv(event)` is when light from an event reaches the worldline. Both are the unique root of an increasing function: a closed form on rest, inertial, null and constant-thrust segments (steered or not), a bracketed Newton iteration (about five evaluations) on circles and mass-losing burns. A planned ride (`Trip::light_cone_tau`) finds the burn or coast that holds the root and solves a quadratic there. A ship that accelerates for ever has a horizon, and the search asks the horizon's closed form first, so "never" is an answer and not a timeout.

**Itineraries** ([`plan.rs`](crates/srkit-core/src/plan.rs)). Runs that join with no jump in velocity: a straight line between two rapidities with a speed cap and separate boost and brake accelerations; a brake to rest; entering a circular orbit along a tangent; leaving one. [`trip.rs`](crates/srkit-core/src/trip.rs) is the Navigator's ride in null coordinates (legs, a γ cap, stopovers, a return), its inverse and its light-cone intersection with any event. [`reach.rs`](crates/srkit-core/src/reach.rs) is where a ship can come to rest on a proper-time budget.

**Seeing** ([`optics.rs`](crates/srkit-core/src/optics.rs), [`kinematics.rs`](crates/srkit-core/src/kinematics.rs), [`frames.rs`](crates/srkit-core/src/frames.rs)). Aberration and Doppler in a ship's axes, and as vectors for an observer moving any way (`aberrate`, and its inverse `deaberrate`, which a first-person renderer calls per pixel to remap a world at rest); the searchlight laws (`Searchlight`: frequency D, specific intensity D³, surface brightness D⁴, point-source flux D², solid angle D⁻²) and the observer-frame distance of an emission event (light age × D); the rate a distant clock appears to run, boosts by a rapidity vector, radar and light-cone coordinates of an event for any observer, diffraction and link budgets. [`lorentz.rs`](crates/srkit-core/src/lorentz.rs): Lorentz transformations as SL(2,C) matrices, the Wigner rotation two boosts leave in closed form, and `Attitude`, a ship's velocity and orientation held apart so that thrust in its own axes keeps every digit at any rapidity (Thomas precession falls out). [`body.rs`](crates/srkit-core/src/body.rs): rigid bodies, inertial or Born-rigidly accelerated, and where each point is seen from an event (its retarded position, clock and Doppler factor), in closed form. [`rindler.rs`](crates/srkit-core/src/rindler.rs): the horizon of an accelerating ship and the last moment a signal from a given place can still catch it.

**Collisions and shots** ([`collide.rs`](crates/srkit-core/src/collide.rs), [`shoot.rs`](crates/srkit-core/src/shoot.rs)). Elastic collisions that conserve four-momentum by construction (the hard-sphere reflection in the pair's zero-momentum frame, boosted back), with a contact rule that is symmetric and frame-independent: two spheres touch when their centres are `r1 + r2` apart at one time of that frame, closing. Shots: a projectile fired from a moving shooter (velocity composition), light sent from one (aberration of the emitted ray), where light meets a body moving uniformly, the lit front of a pulse seen by its scatter off air at rest (moving along the beam at `c / (1 - cos θ)`), and where a shot enters a sphere that is round in its own rest frame.

**Exact time** ([`time.rs`](crates/srkit-core/src/time.rs), [`causal.rs`](crates/srkit-core/src/causal.rs)). Stored time is an unsigned count of ticks with checked arithmetic and integer modular phase, and the application chooses three things: the width (384, 512, 768 or 1,024 bits), the tick (any whole number of ticks to the second, down to a picosecond) and the grid positions are rounded to (any whole number of steps to the metre, down to a micrometre). `causal::Clock` holds the three together: `Clock768::new(Resolution::NANOSECOND_MILLIMETRE)` is 768 bits of nanoseconds on a millimetre grid, good for 10²¹⁴ years. The default, and the game's tick for now, is a millisecond on a metre grid. Causal decisions are made in integers: with positions on the grid, "has this signal arrived by tick n?" is `(c·g·Δt)² ≥ f²·|Δx|²` for `f` ticks to the second and `g` steps to the metre, which holds or fails with no rounding. For a slow-c world, `Resolution::with_c` sets the speed the clock enforces (any whole number of metres per second up to the real one), and every decision uses it, exactly. A moving receiver's arrival is found in floating point and then settled to the first tick that passes the exact check. This is the "exact predicates, inexact constructions" rule of computational geometry (plan §3.1). The grid must stay much finer than the distance light covers in a tick, so a nanosecond tick needs a millimetre grid; `cargo run --release --example clock_widths` prints what each width costs and reaches.

## Build and test

Rust is pinned by `rust-toolchain.toml` (1.85.1, with rustfmt, Clippy and the wasm32 target) and dependencies by `Cargo.lock`. From the repository root:

```sh
cargo test --workspace --locked                 # all crates, debug
cargo test --workspace --release --locked
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo fmt --all -- --check
cargo run --example trip                        # a 1 g ride to Proxima, start to finish
cargo run --release --example clock_widths      # U384, U512, U768 and U1024 at ms, us and ns ticks
```

The JavaScript build (Python 3 and Node):

```sh
python3 -I tools/build_js.py              # dist/srkit.js, srkit.wasm, srkit.d.ts
node --expose-gc tools/test_js.js         # the binding's own tests
node tools/bits.js                        # native and wasm32 give the same bits
node tools/bench_clocks.js                # the same clocks in WebAssembly
```

One script runs all of the above:

```sh
tools/check_all.sh
```

`build_js.py` remaps source paths, so one commit gives the same module bytes on any machine; the module's SHA-256 is in `SRKit.info.sha256`, and an application that carries a built copy can show it.

The Python build is in [`crates/srkit-py/README.md`](crates/srkit-py/README.md).

## Using it

Rust:

```rust
use srkit_core::{kinematics::Event, plan::{self, Start}, segment::Segment, units::G0_PER_YEAR, worldline::WorldlineBuf, Vec3};

// years and light-years: a 1 g ride to Proxima
let proxima = Vec3::new(4.2465, 0.0, 0.0);
let ride = plan::line(Start { t: 2100.0, tau: 0.0, x: Vec3::ZERO }, proxima, G0_PER_YEAR, f64::INFINITY, 0.0, 0.0, G0_PER_YEAR, None).unwrap();
assert!((ride.end.tau - 3.542).abs() < 1e-3);          // years aboard

let mut segments = vec![Segment::rest(2000.0, 2100.0, Vec3::ZERO)];
segments.extend(ride.pieces.iter().map(|p| p.seg));
segments.push(Segment::rest(ride.end.t, f64::INFINITY, proxima));
let ship = WorldlineBuf::new(segments, 2100.0, 0.0).unwrap();

// what Earth sees of the ship in 2105: a query on Earth's past light cone
let (t_emitted, seen) = ship.view().seen_from(Event::new(2105.0, Vec3::ZERO)).unwrap();
```

JavaScript (one script, no build step in the page):

```js
const g = SRKit.units.G_PER_YEAR;                                   // 1 g per year
const ride = SRKit.plan.line({ t: 2100, tau: 0, X: [0, 0, 0] }, [4.2465, 0, 0], g);
const ship = SRKit.wl.make([SRKit.seg.mk.rest(2000, 2100, [0, 0, 0]), ...ride.pieces.map(p => p.g),
                            SRKit.seg.mk.rest(ride.end.t, Infinity, ride.end.X)], 2100, 0);
const tSeen = SRKit.wl.send(ship, 2105, [0, 0, 0]);                 // when the light Earth sees in 2105 left the ship
SRKit.time.arrived('3' + '0'.repeat(110), '3' + '0'.repeat(98) + '134009348401', [4.0175e16, 0, 0]);   // exact, at any epoch
const clock = SRKit.time.clock({ bits: 768, ticksPerSecond: 1e9, gridPerMetre: 1e3 });                // any width, tick and grid
clock.firstArrival(10n ** 150n, [299792458000n, 0n, 0n]) - 10n ** 150n;                              // 1000000000n: a second of nanoseconds
```

## How it is checked

349 Rust tests, doctests included (core 134, measured values 18, cosmology 42, closed-form GR scalars 50, N-body gravity 38, event log 10, diagrams 54, binding 3), 1,213 checks of the JavaScript binding and 258 of the Python binding (counts at 24 December 2026). What they are:

- **Golden vectors.** `tools/golden_core.py` computes 680 cases from their textbook formulas (or a quadrature, or a root found by mpmath) at 60 significant digits, sharing no code with the crate. `tests/golden.rs` holds each family to a stated relative tolerance. Measured worst errors: 1e-15 to 5e-15 for segments, rides, optics, boosts, burns and Kepler's equation; 1e-11 to 1e-10 where the input is a velocity near c; 6e-12 for reach (its iteration stops at 1e-12 by design).
- **Third parties.** The cosmology is cross-checked against astropy and the Kerr orbits against KerrGeoPy (agreement to 1e-9; `crates/srkit-gr/README.md`).
- **The physics oracle.** [`oracle/oracle.csv`](oracle/README.md) is the table of reference numbers, shared with the game and kept here. `srkit-core` recomputes 92 of its rows through the public API, `srkit-flrw`, `srkit-gr` and `srkit-gravity` the rows that are theirs. Rows that are game design are left to `oracle/oracle_check.py`, which reproduces every row with mpmath.
- **Properties** (proptest): proper time inverts; nothing outruns light; velocity is the derivative of position; light-cone roots lie on the cone; the interval is invariant under boosts; steered thrust holds its proper acceleration and agrees with the straight form when aligned; burns obey the rocket equation; itineraries join in position and velocity and end on their target; the event log gives one history however it is read.
- **Exact causality.** The decision takes a 128-bit path when the distance allows and the 512-bit path otherwise; `causal::narrow_tests` checks that they agree on 20,000 random cases, exact null cases and the edges of the 128-bit range. On the oracle's adversarial test (arrivals a hair after a tick, DT-14), `ceil()` of the floating-point answer is a tick early 2,678 times in 100,000; the settled tick is never early and never late.
- **Proofs.** [`lean/`](lean/README.md) proves in Lean 4 that the exact clock's integer test is the light cone, that the closed forms for light delay, boosts, orbits and Kepler's equation are right and unique, and that the bracketed searches end. The proofs are about formulas copied from the code; `lean/bridge/compare.py` holds the compiled code against the same formulas on random inputs, in CI.
- **The applications.** The Navigator ([`TonyXTYan/demo_SRKit_Navigator`](https://github.com/TonyXTYan/demo_SRKit_Navigator)) and the game's alpha 3.3e3 prototype run on it, and each has a parity test against the JavaScript physics it replaced. The Navigator's, in its own repository: 7,145 and 926 assertions against the original equations, and 61 browser checks.

## Speed

Every timing in this section is indicative only: one machine on one day, with the speed drifting between runs, so
trust the ratios more than the digits. The benchmark programme is closed (December 2026); [`bench/`](bench/README.md)
keeps the code, the method and the raw files. Speed never changes an answer: the exact integer clocks (384 to 1,024
bits) are the only thing that decides causality, and any fast path that feeds a decision must give the same bytes as
the exact path, which CI checks.

Exactness has a price, measured in [`bench/`](bench/README.md) (one core of a cloud Intel Xeon at 2.3 GHz; medians of
three runs, the machine's speed drifting by up to two times between runs). The exact light-arrival check at an epoch
10¹⁰⁰ years out, at Proxima's distance:

| Number type | Runs in | ns per check |
|---|---|--:|
| `f64` (wrong here: it sees no time pass) | Rust | 2.5 |
| SRKit 384-bit / 1,024-bit | Rust | 38 / 46 |
| `num-bigint` | Rust | 180 |
| `int` / `gmpy2` / `mpmath` (120 digits) | Python | 270 / 370 / 6,700 |
| SRKit 384-bit | WebAssembly (Node) | 130 |
| `BigInt` | JavaScript (Node) | 220 |

The emission event of a 17-segment worldline seen from an event takes 230 ns natively and 800 ns in WebAssembly
(73,000 and 21,000 per 60 Hz frame on one core), 17 times faster than stepping back and bisecting. One vertex of a
ship with its aberration and Doppler shift takes 300 ns natively; the demos do that part on the GPU, not measured here.

Many items at once, measured on the same core: the batch calls (`Aberration::apply_many`, `InertialView::seen_many`,
`aberrateMany` in JavaScript) cost 16 ns a star and 30 ns a vertex, 12 and 6 times less than one call each (13 and
4–6 in WebAssembly), and 1PN forces for 64 bodies are 32 times cheaper (97 in WebAssembly) since the three-body sums
became O(N²). Explicit SIMD (in `f32`, and in `f64` bit-identical to the crates' loop) and GPU kernels in `f32` are
prototyped in `bench/`, not in the crates. On an Apple M5 Max
(18 CPU cores, 40-core GPU; Chrome 159, Safari 27.2), per pass at 10⁶ items, all measured:

| Work, 10⁶ items | Fastest CPU path | GPU |
|---|---|---|
| Aberration and Doppler of stars | 1.0–1.1 ms (wasm SIMD, one core); 0.25 ms (native, 18 cores) | 0.034–0.049 ms |
| Gravity, direct sum | 47 s (18 cores, SIMD) | 2.9–3.7 s Metal; 4.0–4.4 s WebGPU |
| Barnes–Hut tree build | 132–175 ms (one core) | 0.9 ms Metal; 1.1 ms Chrome; 2.2 ms Safari |
| Whole gravity step (tree, quadrupole forces at θ 0.8, move) | | 6.2 ms Metal; 7.4 ms Chrome; 12.2 ms Safari |

Accuracy in `f32`: aberrated directions within 9 × 10⁻⁷ rad; gravity relative to the centre of mass (kept in `f64`)
took the worst body of 10⁵ placed 1,000 radii out from 62 % of a typical force to 0.075 %; the tree's median force
error is 0.2–0.3 % at 10⁶ (worst 1.3–1.7 %). The GPU-built tree has smaller leaves than the CPU's, so they no longer
match exactly: at 4,096 bodies its median error is 0.21–0.28 % against 0.12–0.13 %, and CI holds it within 4×. A GPU
pass that flags newly visible events, settled exactly on the CPU, keeps 120 frames a second beside a 3 × 10⁵-body
gravity step with every checked arrival on its exact tick. The `f32` figures above are for drawing and for choosing
what to check; they never decide. What does decide is held to the exact path byte for byte in CI: which events
arrive and on which tick, whether the candidates come from the exact scan, an `f64` filter or the GPU's `f32` filter;
the bit-identical `f64` SIMD pair loop against `srkit-gravity`'s own; and a prototype of the exact arrival check itself
in 32-bit limbs on the GPU (also run bytewise equal on an Apple M5 Max) against `srkit_core::causal`. CI runs the
WebGPU kernels on a software GPU; the Metal code is not in CI. In a renderer, many points are cheap only in their own render pass: drawn inside a
full-screen pass they stopped a demo at 10⁵ bodies, and in their own pass 10⁶ held 120 frames a second in both
browsers. What runs where, and why: [`docs/performance.md`](docs/performance.md); how the prototypes could move into
the crates: [`bench/GPU-PLAN.md`](bench/GPU-PLAN.md). Every round, figure and caveat: [`bench/BATCH.md`](bench/BATCH.md).

## Determinism

Every transcendental goes through the pure-Rust `libm`; there is no `unsafe` outside the binding crates' export attributes, no threads, no hash-map iteration and no fused multiply-add. One build therefore gives the same bits on any IEEE 754 platform, and the WebAssembly build gives the same bits in every browser, which JavaScript's own `Math` does not promise.

`tools/bits.js` checks this where it can (run it on an aarch64 machine to close the gap below; it needs only `cargo` and Node): it runs a fixed list of calls natively and through the WebAssembly build and compares bit patterns. On x86-64 the two agree on every result. `srkit-flrw` pins 40 of its results to the bit in a test.

Not yet done from the plan's contract (§3): the same comparison on aarch64, a pinned golden file of bit patterns in CI for every crate, and an error bound in units in the last place stated for each function. The golden tests here compare to a tolerance. Until those are in place the contract is not frozen and a release is 0.x.

## Limits

- Geometry is binary64. An intersection is a construction, good to about 1e-15 of the scale of the problem; only [`causal`] decides exactly, and only on the grid.
- By coordinate time, a segment that brakes from rapidity φ₀ resolves its last moments to rounding × sinh φ₀. Evaluate by proper time near the turnaround, as the itineraries do.
- `Burn` is collinear: thrust along or against the motion.
- Circular segments use a floating-point phase. The clock module reduces an integer-millisecond period exactly; joining the two for deep-time orbits is not done.
- `srkit-flrw` is matter and Λ only. Radiation is out of scope for the closed forms.
- Kerr orbits off the equator, geodesics and imaging are out of scope for `srkit-gr` by design.
- `srkit-gravity` is a gravity patch on special relativity, not general relativity: flat spacetime, no horizons or curved light paths (those are `srkit-gr`'s closed forms). By default its field acts instantaneously in one frame; the light-speed field and the boosted placement fix the two worst consequences, but the forces stay Newtonian (plus 1PN if asked), and with a small c bodies can still be flung past light. The crate docs say where that matters.
- The Python binding covers most of the core: not yet the Lorentz transformations and `Attitude`, rigid bodies, collisions, shots or the batch calls. `srkit-flrw`, `srkit-gr`, `srkit-gravity` and `srkit-log` are not bound in Python yet; the JavaScript binding has the core, cosmology, the GR scalars and N-body gravity (with the light-speed field and the boost), and not the log or the diagrams.

## Rough edges in the API

Found by writing three bindings against the core, and not yet smoothed:

- "No answer" comes back four ways: `Option` from a segment's light-cone root, `±inf` from a worldline's, NaN from an orbit's, `None` from `seen_from`.
- The plain segment constructors do not validate (evaluation is total, and applications build segments in hot loops). `Segment::validate` checks one from outside; `Steered` and `Burn` normalise their directions, the others trust them.
- A plan that starts with a boost, used as a worldline's first segment, continues backwards as a ship braking in from infinity. Put a `Rest` before it.
- `Trip` caps the Lorentz factor; `plan::line` caps the rapidity. `plan::brake` and `orbit_exit` return tuples where `line` and `orbit_entry` return structs.
- `Duration` has no ordering; `modulo_millis` takes a period of at most 64 bits; a `Timestamp` is built from decimal text or a `bnum` integer, so a binding needs `bnum` at the same version.

## Layout

```
Cargo.toml, Cargo.lock, rust-toolchain.toml
crates/            the eight crates (seven in the workspace, srkit-py in its own)
js/                srkit.src.js (the loader) and srkit.d.ts
bench/             benchmarks and prototypes (own workspace): exact clocks, batch, SIMD and GPU paths; BATCH.md, CLOCKS-GPU.md, GPU-PLAN.md
tools/             build_js.py, build_site.sh, build_docs.py, test_js.js, bits.js, check_examples.js, bench_clocks.js, golden_core.py, check_all.sh
labs/              the live labs, one file each, with the kit from QMKit and their tests
site/              the project site's landing page (built into _site/, not tracked)
docs/              the documentation pages (conventions, performance, worked examples), built into _site/docs/
oracle/            the physics oracle: oracle.csv, oracle_check.py and the reference scripts the tests cite
lean/              Lean 4 proofs of what the algorithms claim, and a script that holds the code against them
dist/              built output (not tracked)
```

An application that carries its own copy of the built script gets it with `--copy-to`, and compares it with a fresh build to know it is current:

```sh
python3 -I tools/build_js.py --copy-to /path/to/app/srkit.js
```

The Navigator embeds the script in its page; its README ([`TonyXTYan/demo_SRKit_Navigator`](https://github.com/TonyXTYan/demo_SRKit_Navigator)) has its build.

## Licence

The code, tests, tools and documents are under the MIT licence ([`LICENSE`](LICENSE)). Dependencies: `bnum` and `libm` (MIT or Apache-2.0), `proptest` for tests, PyO3 for the Python binding.

## Credits

SRKit was written with [Claude Code](https://claude.com/claude-code), Anthropic's coding agent, directed and reviewed by Tony Yan: the Rust, the tests, the JavaScript and Python bindings, the tools and the documents. The exact-clock module and several numerical forms come from a first core written with OpenAI's Codex, as does the first port of the Navigator, whose tests are kept as the acceptance check. All of it is AI-generated content.
