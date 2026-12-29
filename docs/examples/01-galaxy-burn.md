# 1. Across the Galaxy at 1 g

A ship accelerates at a constant proper acceleration *a* for half the way, turns round and brakes for the other
half, and arrives at rest. How long does the crew age, how long does home wait, and how fast does the ship go?

## Derivation

With rapidity φ as the state variable, constant proper acceleration means φ grows linearly in proper time:
$`\phi(\tau)=a\tau\;(c=1)`$. Then $dt/d\tau=\cosh\phi$ and $dx/d\tau=\sinh\phi$, so over the boost

- $x(\tau)=\frac{\cosh(a\tau)-1}{a}$,
- $t(\tau)=\frac{\sinh(a\tau)}{a}$.

The boost covers half the distance *d*, so $\cosh\phi_{\mathrm{peak}}=1+ad/2$. The whole trip is twice the boost:

- $\tau=\frac{2}{a}\operatorname{arccosh}(1+ad/2)$,
- $t=\frac2a\sinh\phi_{\mathrm{peak}}$,
- $\gamma_{\mathrm{peak}}=\cosh\phi_{\mathrm{peak}}=1+ad/2$.

For $`a=1\,g=1.0323\,\mathrm{ly}/\mathrm{yr}^2`$ and $`d=10^5\,\mathrm{ly}`$, $ad/2\approx5.16\times10^4$, so $\gamma_{\mathrm{peak}}\approx5.16\times10^4$ and
$\tau\approx(2/1.0323)\ln(2\times5.16\times10^4)\approx22.4$ years. Home waits only 1.9 years more than light would take, because
at the turn the ship is $1-v=1/(2\gamma^2)\approx1.9\times10^{-10}$ short of c.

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
| SR-05 | $\gamma_{\mathrm{peak}}$ | 5.162 × 10⁴ | 51,616 |
