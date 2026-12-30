# Conventions

Every SRKit function, in Rust, JavaScript and Python, follows the conventions on this page. Where a binding
names a field differently, the table at the end maps it.

## Units

SRKit works in natural units with **$c=1$**. A unit of time and the distance light covers in it are the same
unit, so a speed is a fraction of c and needs no unit.

The bindings pick **years and light-years**. Then:

| Quantity | Unit | Example |
| --- | --- | --- |
| time, proper time | year (Julian, 365.25 days) | `tau = 22.37` |
| distance | light-year | Proxima at `4.2465` |
| speed | fraction of c | `0.9999` |
| proper acceleration | ly/yr² = c per year | 1 g is `units.G_PER_YEAR` = 1.0323 |
| angle | radian | |

1 g in these units is $`g\cdot(1\,\mathrm{yr})/c=9.80665\times31{,}557{,}600/299{,}792{,}458`$ = **1.0323**. So a ship at 1 g gains one
unit of rapidity in a little under a year.

The Rust core takes any time unit through `units::Units` (`SECONDS`, `YEARS`, `METRES`, or `Units::new`). The exact clocks in
`causal` and `time` count whole ticks (a millisecond by default) and grid steps instead of floating-point years;
the [landing page](../index.html#exact-time) gives their reach and what the tests show, and
[example 6](examples/06-exact-clocks.html) walks through one.

### Other systems of units

A natural system is a choice of base units in which some constants come out as the number 1. In Rust,
`systems::UnitSystem` holds such a choice and converts any quantity between any two, given its dimension:

| System | Set to 1 | Free unit | `UnitSystem::` |
| --- | --- | --- | --- |
| SI | | | `SI` |
| SRKit's own | c | a time | `light(Units::YEARS)` |
| geometrised | G, c, k | a length, or a body's GM | `geometrised(metres, charge)`, `of_mass(gm, charge)` |
| particle physics | ħ, c, k | an energy | `energy(1e9 * EV, charge)` for GeV |
| Planck | G, ħ, c, k | none | `planck(charge)` |
| reduced Planck | 8πG, ħ, c, k | none | `reduced_planck(charge)` |

The dimension has to be given, because a natural system forgets it: 1 GeV⁻¹ is 0.1973 fm as a length and
6.58 × 10⁻²⁵ s as a time. `charge` says whether $\varepsilon_0=1$ (Heaviside–Lorentz, $e=0.303$) or $4\pi\varepsilon_0=1$ (Gaussian,
$e=0.0854$).

```rust
let gev = UnitSystem::energy(1e9 * EV, Charge::HeavisideLorentz);
let mb = gev.to_si(1.0, Dim::AREA) / 1e-31;                       // 1 GeV⁻² = 0.3894 mb
let planck = UnitSystem::planck(Charge::Gaussian);
let m = gev.convert(0.938272, Dim::MASS, &planck);                // a proton is 7.685e-20 Planck masses
```

These work on what goes into SRKit and what comes out. The functions themselves compute in $c=1$ as before.

## Measured values

`uncertain::Uncertain<N>` is a number with a one-sigma spread that remembers which of `N` independent sources
the spread came from. So correlations look after themselves, and $x-x$ is exactly $0\pm0$.

**Derivation.** Write the inputs as $x=m+L\xi$, with ξ independent standard normal numbers and $LL^{\mathsf T}=\Sigma$ their
covariance. A result with slopes $J=\partial f/\partial x$ then has slopes $d=JL$ along ξ, and the covariance of two results is
$d\cdot d'=JLL^{\mathsf T}(J')^{\mathsf T}=J\Sigma(J')^{\mathsf T}$. Carrying d instead of σ is all it takes.

**Where it stops.** The same number carries the second derivatives H along ξ. For normal inputs the mean moves by
$\tfrac12\operatorname{tr}H$ and the variance grows by $\tfrac12\operatorname{tr}H^2$. The ratio $q=\frac{\sqrt{\tfrac12\operatorname{tr}H^2}}{\lvert d\rvert}$ is then the test of the linear approximation: above
0.1 a result is flagged. That happens at a turning point ($d=0$), and about 3.5σ from the edge of a square root.
Slope and curvature at one point can miss a higher order: $x(1+y^2)$ at the origin has slope 1 and no curvature, but its variance is
6, not 1. `through` therefore also measures the spread of the third- and fourth-order terms, mixed ones included, and flags
it above the same 0.1.

| To push a spread through | use | it sees |
| --- | --- | --- |
| a formula of your own | `Uncertain` in place of `f64` | exact slopes and curvature at one point |
| any function of SRKit's | `through(f, &inputs)` | the function out to ±2σ along each source, and at 1σ in two and three at once |
| a function that is far from linear | `monte_carlo(f, &inputs, seed, &mut buffer)` | all of it; and it counts the draws that are not physics, such as $\beta>1$ |

A spread is not a bound. It says nothing of rounding error, and it is not the certified enclosure (`Ball`, `Iv`) of
[GRKit](https://github.com/TonyXTYan/GRKit).

**Constants.** c, ħ, k and the electronvolt are exact. G is known to 22 parts in a million and the Sun's GM to 8 in 10¹³
(`units::G_NEWTON_MEASURED`, `GM_SUN_MEASURED`). GM has no mass in its dimension (length³/time²), so
converting it to geometrised units never involves G. The Sun's Schwarzschild radius comes out as

| from | $2GM/c^2$ |
| --- | --- |
| GM | 2953.2500770304 ± 0.0000000022 m |
| $M=GM/G$ in kg, the same G used to convert back | 2953.2500770304 ± 0.0000000022 m |
| M in kg, its link with G forgotten | 2953.250 ± 0.094 m |

`cargo run --example uncertain` prints these and more.

## Rapidity, not speed

The state variable is the **rapidity** φ, with $v=\tanh\phi$, $\gamma=\cosh\phi$ and $\gamma v=\sinh\phi$. Rapidities along one
line add ($\phi_{13}=\phi_{12}+\phi_{23}$), and under constant proper acceleration α it grows linearly, $\phi=\alpha\tau$.

SRKit carries φ instead of v because near c the speed holds no digits: at $\phi=25$, $v=1-3.9\times10^{-22}$ rounds to 1
in a double, while $\phi=25$ is exact. Every closed form is written in φ, $e^\phi$ and $e^{-\phi}$ so that it keeps full
precision at any speed.

## Spacetime

- **Metric signature (+ − − −).** The interval $s^2=(\Delta t)^2-\lvert\Delta X\rvert^2$ is positive for timelike separations.
- **Events** are (t, X) with X a 3-vector. JavaScript vectors are plain arrays `[x, y, z]`.
- **Coordinate time** t is the rest frame of the stars (the "home" frame). **Proper time** τ is what a ship's
  clock reads.
- **Null coordinates** for rides along one line: $u=t-x$ and $v=t+x$.

### The other signature

GRKit and most general-relativity texts use (− + + +). An expression with the metric in it *n* times changes by
$(-1)^n$ when $\eta\to-\eta$:

| | (+ − − −), SRKit | (− + + +), GRKit |
| --- | --- | --- |
| events, u^μ, p^μ, τ, φ, γ, β | same | same |
| timelike s² | $+(\Delta\tau)^2$ | $-(\Delta\tau)^2$ |
| $p\cdot p$ | $+m^2$ | $-m^2$ |
| energy | $E=p^t=+p_t$ | $E=p^t=-p_t$ |
| momentum along x | $p^x=-p_x$ | $p^x=+p_x$ |

In Rust, `conventions::Signature` names the choice in the call (`Signature::MostlyPlus.dot(a, b)`), and a `Covector`
carries the signature it was lowered with. `Event::interval2` and `FourVector::dot` stay in (+ − − −).

### Boosts

`kinematics::boost_rapidity` and `FourVector::boost(β)` are passive: they give the components, in a frame that moves at β,
of the same vector. `lorentz::Lorentz::boost(w)` is active: it takes a body at rest to one moving with rapidity w. One
is the other with the sign of its argument changed.

`relative_velocity(v, u)` takes two lab-frame velocities and returns the velocity of u in the rest frame of v.
It evaluates the difference directly, with the denominator
$1-v\cdot u=[(1-|v|^2)+(1-|u|^2)+|u-v|^2]/2$, using compensated products for the speed deficits.
This avoids cancellation for identical or nearly co-moving high-gamma velocities; it does not create a certified
floating-point error bound. Non-finite input or a non-positive speed deficit is invalid.

## Light and what a ship sees

A ship moving at rapidity φ sees a source whose rest-frame direction makes angle θ with its direction of motion
($\theta=0$ dead ahead).

- **Doppler factor:** $D=\gamma(1+\beta\cos\theta)=e^\phi\cos^2(\theta/2)+e^{-\phi}\sin^2(\theta/2)$. $D>1$ is a blueshift. D scales the
  frequency of the light and the rate at which the source's clock seems to run. SRKit uses the second form, which
  has no cancellation at any φ.
- **Aberration:** $\tan(\theta'/2)=e^{-\phi}\tan(\theta/2)$, where θ′ is the angle the ship sees. Sources crowd forward.
- **Head-on:** $D=e^\phi$ dead ahead, $e^{-\phi}$ dead astern.
- **Brightness of a point source** scales as $D^2$. Bolometric intensity goes as $D^4$ ($I/\nu^4$ is invariant), and
  aberration shrinks the solid angle the source fills by $D^{-2}$, so the flux it delivers goes as $D^2$.

`optics.observe(phi, a, br, bu, aberration)` takes the direction **towards the source** in the ship's
forward, right and up axes.

## Accelerated motion

- **Hyperbolic segment** (constant proper acceleration α along n): $t=\frac{\sinh(\alpha\tau)}{\alpha}$, $x=\frac{\cosh(\alpha\tau)-1}{\alpha}$, from rest.
- **Rindler horizon:** a ship that holds α for ever cannot be reached by light from beyond a plane $1/\alpha$ behind it.
- **Circular orbit** of radius r at speed β: lap time $2\pi r/\beta$, proper lap time $2\pi r/(\beta\gamma)$, proper acceleration
  $\gamma^2\beta^2/r$ (the ship feels $\gamma^2$ times the coordinate centripetal $\beta^2/r$).
- **Thomas precession per lap:** $2\pi(\gamma-1)$ radians. JavaScript `Orbit.thomas` is radians per lap; the oracle's
  SR-95 states it in turns.

## Gravity: a patch on special relativity

`srkit-gravity` is a gravity patch on special relativity, not general relativity. Spacetime stays flat: there
is no metric, no horizon, no gravitational time dilation and no bending of light. Bodies attract with Newton's
law in one global frame, optionally with the first post-Newtonian (Einstein–Infeld–Hoffmann) terms, which give
Mercury's 43″ per century (SR-166). Closed-form Schwarzschild and Kerr results are a separate crate, `srkit-gr`.

- **Propagation:** `Instant` (default) acts at once. `Retarded` pulls toward where each source was a light-travel
  time ago; it unbinds orbits at $4\pi v/c$ of the binding energy per orbit (SR-167) and is there to show why.
  `Extrapolated` (Carlip 2000) points at the source's position extrapolated from its retarded state; orbits stay
  bound, with a residual of about $29(v/c)^5$ per orbit, and a kick still reaches other bodies only after $r/c$.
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
| `U0` | `u0` | proper velocity $\gamma v$ at a steered segment's start |
| `ig` | `ig` | $1/\gamma$ of a constant-speed segment |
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
