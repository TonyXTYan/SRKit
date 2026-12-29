# 5. Clocks at the innermost stable orbit of a black hole

How much slower than a distant clock does a clock on the innermost stable circular orbit (ISCO) run, for a
black hole of spin $a^*=0,0.9$ and $0.998$?

## Derivation

For a prograde circular equatorial orbit of radius r in the Kerr metric ($G=c=M=1$),

```math
\frac{dt}{d\tau}=\frac{r^{3/2}+a}{r^{3/4}\sqrt{r^{3/2}-3r^{1/2}+2a}}
```

(Bardeen, Press and Teukolsky 1972), evaluated at the ISCO radius $r(a)$: 6, 2.321 and 1.237 for the three spins.
At $a=0$ the ISCO is at $r=6$ and $dt/d\tau=\sqrt2$. As $a\to1$ the prograde ISCO falls towards the horizon and
$dt/d\tau$ grows without bound; at $a=0.998$ (Thorne's limit) it is about 10.8.

```js
for (const [spin, id] of [[0, 'SR-53'], [0.9, 'SR-55'], [0.998, 'SR-57']]) {
  expect(id, SRKit.gr.kerrIscoDtDtau(spin));
}
```

In Rust: `srkit_gr::kerr::isco_dt_dtau(spin, Orbit::Prograde)`.

| Row | Spin | Oracle | SRKit |
| --- | --- | --- | --- |
| SR-53 | 0 | 1.41 | 1.4142 |
| SR-55 | 0.9 | 2.7 | 2.6964 |
| SR-57 | 0.998 | 10.8 | 10.791 |
