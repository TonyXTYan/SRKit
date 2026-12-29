# 4. A 100 ly loop at 1 g

A ship circles a point at radius $`r=100\,\mathrm{ly}`$, its engine giving exactly the centripetal proper acceleration
$`a=1\,g`$. What is its speed, how long is a lap on each clock, and how much does a gyroscope precess?

## Derivation

On a circle at speed β the proper acceleration is $a=\gamma^2\beta^2/r$ (the coordinate acceleration $\beta^2/r$, times $\gamma^2$
for the transverse boost). So $(\gamma\beta)^2=ar$, and $\gamma=\sqrt{1+ar}$. With $ar=103.2$, $\gamma\approx10.21$.

- A lap at home takes $t=2\pi r/\beta\approx631$ yr; aboard, $\tau=t/\gamma\approx61.8$ yr.
- A distant source in the orbital plane sweeps from dead astern to dead ahead once a lap, so its D sweeps from
  $\gamma(1-\beta)$ to $\gamma(1+\beta)$: about 0.049 to 20.4.
- Thomas precession: a gyroscope carried round turns by $2\pi(\gamma-1)$ per lap against the frame of the centre,
  ≈ 57.86 rad ≈ 9.21 turns.

```js
const G = SRKit.units.G_PER_YEAR;
const o = SRKit.orbit.ofAcceleration(100, G);
expect('SR-10', o.gamma);
expect('SR-13', o.period);                 // coordinate time per lap
expect('SR-14', o.lapTau);                 // proper time per lap
expect('SR-15', o.gamma * (1 - o.beta));
expect('SR-16', o.gamma * (1 + o.beta));
expect('SR-95', o.thomas / (2 * Math.PI)); // SRKit gives radians; the oracle states turns
```

| Row | Quantity | Oracle | SRKit |
| --- | --- | --- | --- |
| SR-10 | γ | 10.2 | 10.209 |
| SR-13 | lap, home | 631 yr | 631.35 yr |
| SR-14 | lap, aboard | 62 yr | 61.841 yr |
| SR-15 | D minimum | 0.049 | 0.049093 |
| SR-16 | D maximum | 20.3 | 20.369 |
| SR-95 | Thomas precession | 9.2 turns | 9.209 turns |
