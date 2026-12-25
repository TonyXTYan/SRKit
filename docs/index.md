# SRKit documentation

SRKit computes special relativity from closed forms: worldlines, travel plans, what a moving ship sees, and
clocks that decide causality exactly. One Rust core serves Rust, JavaScript (WebAssembly) and Python.

## Start here

- [Conventions](conventions.html): units (c = 1, years and light-years), rapidity, the metric signature,
  Doppler and aberration, errors, and how the JavaScript names map to Rust.

- [Performance](performance.html): what to run on the CPU and the GPU, in `f64` and `f32`, with the measured
  costs behind each rule.

- [The labs](labs.html): what each lab on the front page shows, derived, and how to put one in a page of
  your own.

## Worked examples

Each example derives a result by hand, computes it with SRKit, and checks it against a row of the oracle. CI
runs every example's code, so the numbers on these pages are the numbers the library returns.

1. [Across the Galaxy at 1 g](examples/01-galaxy-burn.html): 100,000 light-years in 22.4 years aboard.
2. [To Proxima Centauri at 1 g](examples/02-proxima.html): 4.25 light-years in 3.54 years aboard.
3. [The sky at 0.9999c](examples/03-sky-at-speed.html): Doppler factors ahead and astern.
4. [A 100 ly loop at 1 g](examples/04-loop.html): lap times, Doppler range and Thomas precession.
5. [Clocks at the innermost stable orbit of a black hole](examples/05-kerr-clocks.html): Kerr, three spins.
6. [Exact time: has the signal arrived?](examples/06-exact-clocks.html): causality decided to the tick.
7. [Mercury's perihelion, and gravity that travels at c](examples/07-mercury.html): 43″ per century, and why a retarded pull unbinds orbits.

## API reference

- [Rust](rust/srkit_core/index.html): `srkit-core` and the other crates, from rustdoc.
- [JavaScript](js/index.html): `srkit.js`, from its TypeScript declarations.
- [Python](python.html): the `srkit` package, from its type stubs.

## The oracle

[`oracle/oracle.csv`](https://github.com/TonyXTYan/SRKit/blob/main/oracle/oracle.csv) lists the stated
results SRKit is checked against, each with a tolerance.
