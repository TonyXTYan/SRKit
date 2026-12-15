# 1. Across the Galaxy at 1 g

A ship accelerates at a constant proper acceleration *a* for half the way, turns round and brakes for the other
half, and arrives at rest. How long does the crew age, how long does home wait, and how fast does the ship go?

## Derivation

With rapidity φ as the state variable, constant proper acceleration means φ grows linearly in proper time:
φ(τ) = *a*τ (c = 1). Then dt/dτ = cosh φ and dx/dτ = sinh φ, so over the boost

- x(τ) = (cosh *a*τ − 1)/*a*,
- t(τ) = sinh(*a*τ)/*a*.

The boost covers half the distance *d*, so cosh φ_peak = 1 + *a d*/2. The whole trip is twice the boost:

- τ = (2/*a*) arccosh(1 + *a d*/2),
- t = (2/*a*) sinh φ_peak,
- γ_peak = cosh φ_peak = 1 + *a d*/2.

For *a* = 1 g = 1.0323 ly/yr² and *d* = 10⁵ ly, *a d*/2 ≈ 5.16 × 10⁴, so γ_peak ≈ 5.16 × 10⁴ and
τ ≈ (2/1.0323) ln(2 × 5.16 × 10⁴) ≈ 22.4 years. Home waits only 1.9 years more than light would take, because
at the turn the ship is 1 − v = 1/(2γ²) ≈ 1.9 × 10⁻¹⁰ short of c.

## In SRKit

`plan.line` builds the boost and the brake as two closed-form hyperbolic segments and returns the end state.

```js
const G = SRKit.units.G_PER_YEAR;               // 1 g in ly/yr²
const r = SRKit.plan.line({ t: 0, tau: 0, X: [0, 0, 0] }, [1e5, 0, 0], G);
expect('SR-03', r.end.tau);                     // years aboard
expect('SR-04', r.end.t);                       // years at home
expect('SR-05', Math.cosh(r.phPeak));           // peak gamma
```

In Rust the same run is `srkit_core::plan::line` (see `crates/srkit-core/examples/trip.rs`).

| Row | Quantity | Oracle | SRKit |
| --- | --- | --- | --- |
| SR-03 | τ | 22.37 yr | 22.367 yr |
| SR-04 | t | 100001.9 yr | 100001.94 yr |
| SR-05 | γ_peak | 5.162 × 10⁴ | 51,616 |
