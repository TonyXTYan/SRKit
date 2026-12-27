# 6. Exact time: has the signal arrived?

A game that runs for $10^{100}$ years cannot store time as a 64-bit float: at $10^{100}$ years a double cannot tell one
year from the next. SRKit stores time as a whole number of ticks in 384 to 1,024 bits, and decides causality in
integers.

## The question

A signal leaves at tick *e* and must cross a displacement Δx. It has arrived by tick *n* exactly when
$c(n-e)\cdot\mathrm{tick}\ge\lvert\Delta x\rvert$, that is when $(n-e)^2(c\cdot\mathrm{tick})^2\ge\lvert\Delta x\rvert^2$ in integers. The first arrival is the
smallest such *n*. No rounding is involved: the comparison is between two exact squares.

```js
const T = SRKit.time;                                   // 384 bits of milliseconds, metre grid
const emission = '1000000000000000000000000000000000000000';
const dX = [40208000000000000, 0, 0];                   // about Proxima's distance, in metres
const first = T.firstArrival(emission, dX);
check(T.arrived(emission, first, dX), 'arrived at the first-arrival tick');
check(!T.arrived(emission, T.diff(first, '1'), dX), 'not one tick earlier');
check(T.classify(T.diff(first, emission), dX) === 'timelike', 'timelike at first arrival');
check(T.classify(T.diff(T.diff(first, emission), '1'), dX) === 'spacelike', 'spacelike one tick earlier');
check(T.reachLog10Years > 105 && T.u1024.reachLog10Years > 297, '384 bits reach 1e105 yr, 1024 bits 1e297 yr');
```

The oracle's DT-14 runs the harder case, a receiver moving at up to 0.9c with the arrival a hair after a tick
boundary, 10⁵ times; it is checked in Rust (`crates/srkit-core/tests/oracle.rs`, `causal_failures`) and must give
0 failures. This page checks the same property for a receiver at rest.
