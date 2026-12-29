# 7. Mercury's perihelion, and gravity that travels at c

How far does Mercury's perihelion turn per century from the first post-Newtonian terms alone, and what goes
wrong if gravity is made to travel at c by pulling each body toward where the other *was*?

`srkit-gravity` is a gravity patch on special relativity, not general relativity: flat spacetime, Newtonian
forces between bodies, optional 1PN (Einstein–Infeld–Hoffmann) corrections, and an optional light-speed delay.
There is no metric, no horizon and no light bending; closed-form Schwarzschild and Kerr results are in
`srkit-gr`.

## Mercury

For a two-body orbit with semi-major axis *a* and eccentricity *e*, the 1PN terms turn the periapsis by

```math
\Delta\varpi=\frac{6\pi GM}{c^2a(1-e^2)}
```

per orbit (Einstein 1915),

5.02 × 10⁻⁷ rad for Mercury, or 42.98″ over the 415.2 orbits in a Julian century. Here the turn is measured,
not evaluated: integrate the Sun–Mercury pair with the EIH forces for ten orbits and compare the osculating
periapsis direction at the same orbital phase.

```js
const D = SRKit.gravity;
const G = 6.67430e-11, c = 299792458, GMsun = 1.32712440018e20;
const Msun = GMsun / G, Mm = 3.3011e23, a = 5.7909050e10, e = 0.205630;
const mu = G * (Msun + Mm), rp = a * (1 - e), vp = Math.sqrt(mu * (1 + e) / rp);
const w1 = Msun / (Msun + Mm), w2 = Mm / (Msun + Mm);          // centre of mass at rest at the origin
const sim = new D.Nbody({ g: G, c, order: 1 });
sim.add(Msun, [-rp * w2, 0, 0], [0, -vp * w2, 0]);
sim.add(Mm, [rp * w1, 0, 0], [0, vp * w1, 0]);
const P = 2 * Math.PI * Math.sqrt(a ** 3 / mu), orbits = 10, per = 4000;
const periapsisAngle = () => {
  const s = sim.state();                                          // m, x, y, z, vx, vy, vz per body
  const X = [s[8] - s[1], s[9] - s[2], s[10] - s[3]], V = [s[11] - s[4], s[12] - s[5], s[13] - s[6]];
  const p = D.elements(mu, X, V).periapsis;
  return Math.atan2(p[1], p[0]);
};
const before = periapsisAngle();
sim.step(P / per, orbits * per, { scheme: 'yoshida4' });
const perOrbit = (periapsisAngle() - before) / orbits;
const arcsecPerCentury = perOrbit * (100 * 365.25 * 86400 / P) * (180 / Math.PI) * 3600;
expect('SR-166', arcsecPerCentury);
sim.free();
```

In Rust: `srkit_gravity::System` with `Order::OnePn`; `crates/srkit-gravity/tests/oracle.rs` runs 30 orbits.

| Row | Oracle | SRKit |
| --- | --- | --- |
| SR-166 | 42.98″ per century | 42.99″ |

## Gravity at the speed of light

Pull each body toward the other's *retarded* position, the point the other occupied a light-travel time ago.
In a circular binary that point lags by an angle $v/c$ behind the true position, so the pull gains a
component along the velocity of size $(v/c)$ × (the Newtonian pull). Over one orbit that tangential force does
work $2\pi r\times(v/c)F$ per body, which is $4\pi v/c$ of the binding energy: the orbit unbinds. Laplace used
this argument (Mécanique céleste, 1805) to conclude that gravity must travel millions of times faster than light.

```js
const D = SRKit.gravity;
const sim = new D.Nbody({ g: 1, c: 1000, propagation: 'retarded' });   // v/c = 5e-4
sim.add(0.5, [0.5, 0, 0], [0, 0.5, 0]);
sim.add(0.5, [-0.5, 0, 0], [0, -0.5, 0]);                           // circular, period 2π
const e0 = sim.invariants().energy;
sim.step(2 * Math.PI / 1600, 1600, { scheme: 'yoshida4' });
expect('SR-167', (sim.invariants().energy - e0) / Math.abs(e0));
sim.free();

const stable = new D.Nbody({ g: 1, c: 10, propagation: 'extrapolated' }); // v/c = 0.05
stable.add(0.5, [0.5, 0, 0], [0, 0.5, 0]);
stable.add(0.5, [-0.5, 0, 0], [0, -0.5, 0]);
const s0 = stable.invariants().energy;
stable.step(2 * Math.PI / 800, 800, { scheme: 'yoshida4' });
const drift = Math.abs((stable.invariants().energy - s0) / s0);
check(drift < 1e-4, `extrapolated pull at v/c = 0.05: one orbit changes the energy by ${drift.toExponential(1)}`);
stable.free();
```

The fix, `propagation: 'extrapolated'`, is Carlip's (2000): the field points at the source's position
extrapolated from its retarded position, velocity and acceleration. In general relativity this cancellation
comes from the field equations; here it is imposed, and the measured residual is about $29(v/c)^5$ of the
binding energy per orbit, 9 × 10⁻⁶ at $v/c=0.05$. A kick to one body still reaches the other only after
$r/c$ in both delayed modes.

| Row | Oracle | SRKit |
| --- | --- | --- |
| SR-167 | 6.28 × 10⁻³ | 6.22 × 10⁻³ |
