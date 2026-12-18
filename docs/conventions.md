# Conventions

Every SRKit function, in Rust, JavaScript and Python, follows the conventions on this page. Where a binding
names a field differently, the table at the end maps it.

## Units

SRKit works in natural units with **c = 1**. A unit of time and the distance light covers in it are the same
unit, so a speed is a fraction of c and needs no unit.

The bindings pick **years and light-years**. Then:

| Quantity | Unit | Example |
| --- | --- | --- |
| time, proper time | year (Julian, 365.25 days) | `tau = 22.37` |
| distance | light-year | Proxima at `4.2465` |
| speed | fraction of c | `0.9999` |
| proper acceleration | ly/yr² = c per year | 1 g is `units.G_PER_YEAR` = 1.0323 |
| angle | radian | |

1 g in these units is g·(1 yr)/c = 9.80665 × 31,557,600 / 299,792,458 = **1.0323**. So a ship at 1 g gains one
unit of rapidity in a little under a year.

The Rust core takes any time unit through `units::Units` (`SECONDS`, `YEARS`, `METRES`, or `Units::new`). The exact clocks in
`causal` and `time` count whole ticks (a millisecond by default) and grid steps instead of floating-point years;
the [landing page](../index.html#exact-time) gives their reach and what the tests show, and
[example 6](examples/06-exact-clocks.html) walks through one.

## Rapidity, not speed

The state variable is the **rapidity** φ, with v = tanh φ, γ = cosh φ and γv = sinh φ. Rapidities along one
line add (φ₁₃ = φ₁₂ + φ₂₃), and under constant proper acceleration α it grows linearly, φ = ατ.

SRKit carries φ instead of v because near c the speed holds no digits: at φ = 25, v = 1 − 3.9 × 10⁻²² rounds to 1
in a double, while φ = 25 is exact. Every closed form is written in φ, e^φ and e^−φ so that it keeps full
precision at any speed.

## Spacetime

- **Metric signature (+ − − −).** The interval s² = Δt² − |ΔX|² is positive for timelike separations.
- **Events** are (t, X) with X a 3-vector. JavaScript vectors are plain arrays `[x, y, z]`.
- **Coordinate time** t is the rest frame of the stars (the "home" frame). **Proper time** τ is what a ship's
  clock reads.
- **Null coordinates** for rides along one line: u = t − x and v = t + x.

## Light and what a ship sees

A ship moving at rapidity φ sees a source whose rest-frame direction makes angle θ with its direction of motion
(θ = 0 dead ahead).

- **Doppler factor:** D = γ(1 + β cos θ) = e^φ cos²(θ/2) + e^−φ sin²(θ/2). D > 1 is a blueshift. D scales the
  frequency of the light and the rate at which the source's clock seems to run. SRKit uses the second form, which
  has no cancellation at any φ.
- **Aberration:** tan(θ′/2) = e^−φ tan(θ/2), where θ′ is the angle the ship sees. Sources crowd forward.
- **Head-on:** D = e^φ dead ahead, e^−φ dead astern.
- **Brightness of a point source** scales as D². Bolometric intensity goes as D⁴ (I/ν⁴ is invariant), and
  aberration shrinks the solid angle the source fills by D⁻², so the flux it delivers goes as D².

`optics.observe(phi, a, br, bu, aberration)` takes the direction **towards the source** in the ship's
forward, right and up axes.

## Accelerated motion

- **Hyperbolic segment** (constant proper acceleration α along n): t = sinh(ατ)/α, x = (cosh(ατ) − 1)/α, from rest.
- **Rindler horizon:** a ship that holds α for ever cannot be reached by light from beyond a plane 1/α behind it.
- **Circular orbit** of radius r at speed β: lap time 2πr/β, proper lap time 2πr/(βγ), proper acceleration
  γ²β²/r (the ship feels γ² times the coordinate centripetal β²/r).
- **Thomas precession per lap:** 2π(γ − 1) radians. JavaScript `Orbit.thomas` is radians per lap; the oracle's
  SR-95 states it in turns.

## Gravity: a patch on special relativity

`srkit-gravity` is a gravity patch on special relativity, not general relativity. Spacetime stays flat: there
is no metric, no horizon, no gravitational time dilation and no bending of light. Bodies attract with Newton's
law in one global frame, optionally with the first post-Newtonian (Einstein–Infeld–Hoffmann) terms, which give
Mercury's 43″ per century (SR-166). Closed-form Schwarzschild and Kerr results are a separate crate, `srkit-gr`.

- **Propagation:** `Instant` (default) acts at once. `Retarded` pulls toward where each source was a light-travel
  time ago; it unbinds orbits at 4π *v*/*c* of the binding energy per orbit (SR-167) and is there to show why.
  `Extrapolated` (Carlip 2000) points at the source's position extrapolated from its retarded state; orbits stay
  bound, with a residual of about 29 (*v*/*c*)⁵ per orbit, and a kick still reaches other bodies only after *r*/*c*.
- **Moving systems:** `moving::Placement` integrates a bound system in its own rest frame and reports each body
  where its worldline crosses a global time, so a binary moving at 0.6c takes γ times its rest period per orbit
  (SR-168). Separately placed systems do not attract each other.
- **Units:** any consistent set; the caller chooses G and c.

## Errors

Rust functions that can fail return `Result<_, srkit_core::Error>`: `InvalidInput` (a non-finite number, a speed
at or above c, a zero direction), `OutOfRange`, `Discontinuous` (segments that do not join), `NoIntersection`
(no light cone meets the worldline), `Overflow` and `PrecisionLoss`.
JavaScript returns `null` where a plan is impossible (too short a distance for the speeds asked) and throws
`RangeError` on invalid input. Python maps the Rust errors to `ValueError` (invalid input, out of range,
discontinuous), `OverflowError`, `srkit.NoIntersection` and `srkit.PrecisionLoss`, and raises `TypeError` for an
argument of the wrong type.

## Rust and JavaScript names

The JavaScript binding keeps short field names, because it was written to be fast in a render loop. They map to
the Rust names as follows.

| JavaScript | Rust | Meaning |
| --- | --- | --- |
| `al` | `alpha` | proper acceleration, signed along `n` |
| `al0` | `t_burn`, `sigma` | a burn's starting proper acceleration; Rust stores the burn-out time and the thrust sign instead |
| `ph0` | `phi0` | rapidity along `n` at the segment's start |
| `phCap`, `ph0`, `ph1` | `phi_cap`, `phi0`, `phi1` | `plan.line`: the rapidity cap and the rapidities at the two ends |
| `phPeak` | `phi_peak` | largest rapidity on a `Line` |
| `L`, `coastL` | `length`, `coast_length` | a `Line`'s length and the part coasted at the cap |
| `dphi` | `dphi` | rapidity the drive supplies, which the rocket equation charges for |
| `P`, `P0`, `P1` | `p`, `p0`, `p1` | positions |
| `C` | `centre` | a circle's centre |
| `V` | `v` | velocity, a fraction of c |
| `U0` | `u0` | proper velocity γv at a steered segment's start |
| `ig` | `ig` | 1/γ of a constant-speed segment |
| `w` (circle) | `omega` | angular speed |
| `w` (burn) | `w` | exhaust speed, a fraction of c |
| `lapTau` | `lap_tau` | proper time per lap |
| `thomas` | `thomas_precession_per_lap()` | radians per lap |
| `D` | `doppler` | Doppler factor |
| `th`, `thp` | `theta`, `theta_seen` | rest-frame and seen angles from the forward axis |
| `f`, `r`, `u` | `forward`, `right`, `up` | seen direction towards the source |
| `Dh`, `Dd` (trip) | | Doppler factor of light from home and from the destination |

## The oracle

`oracle/oracle.csv` holds one row per checked result, each a stated value with a unit and a relative tolerance (1% for most).
CI checks the rows against SRKit in Rust (each crate's `tests/oracle.rs`), recomputes every row
independently in Python with NumPy, SciPy and mpmath (`oracle/oracle_check.py`), and runs the worked examples
against their rows in JavaScript (`tools/check_examples.js`).
