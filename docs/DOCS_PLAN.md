# Plan: an SRKit documentation section

Status (18 Dec 2026): delivered except one item. `/SRKit/docs/` is built by `tools/build_site.sh` and published
from `main`: the conventions page, a performance page, seven worked examples checked against the oracle in CI, and
the Rust, JavaScript and Python references. Still open: the missing Rust docs in `srkit-core`, `srkit-log` and
`srkit-wasm` (section 6, item 5). Sections 1 to 5 are the plan as written on 15 Dec; section 6 has the status of
each step.

## 1. What exists today (surveyed on main e5b54d5)

| Source | State |
| --- | --- |
| rustdoc (`cargo doc --workspace --no-deps`) | Builds, 1 warning: `[`line`]` in `plan.rs` is ambiguous (function and macro). `lib.rs` still says `Timestamp` is "384 or 512 bits"; it now goes to 1024. |
| Missing docs (`RUSTFLAGS=-W missing_docs`) | srkit-core 151 items, srkit-log 8, srkit-wasm 11; srkit-flrw, srkit-gr and srkit-edu 0. Only flrw, gr and edu set the lint. |
| JavaScript (`js/srkit.d.ts`) | 290 lines, 66 doc comments. Field names are terse (`al`, `ph0`, `P0`, `phPeak`) and mostly unexplained. |
| Python (`crates/srkit-py/python/srkit/*.pyi`) | Stubs for `__init__`, causal, kepler, kinematics, optics, plan, rocket, units. |
| READMEs | Top-level README; per-crate READMEs for edu, flrw, gr and py; `oracle/README.md`. |
| Oracle (`oracle/oracle.csv`) | 148 rows. Tested in crates: core (DT-02, 11 to 14; SR-01 to 32, 50 to 52, 63, 69, 70, 72, 73, 80 to 82, 87), flrw (DT-15 to 18, 23, 25 to 29; SR-20, 21, 68), gr (DT-19 to 22; SR-40 to 43, 47 to 49, 53 to 65). Navigation rows SR-74 to 79 and 88 to 110 are checked by `oracle_check.py` only, not by any crate test. |
| Runnable examples | `crates/srkit-core/examples/{trip,clock_widths}.rs`; `srkit-edu` examples `twin_paradox`, `rindler_chase` (used for the landing page's figures). |

## 2. Structure

```
/SRKit/                 landing page (exists)
/SRKit/docs/            index: what to read first, by language
  conventions.html      one page, the physics conventions (section 4)
  examples/             4 to 6 worked examples (section 5), each with its oracle rows
  rust/                 rustdoc for every crate (srkit_core, srkit_flrw, srkit_gr, srkit_edu, srkit_log)
  js/                   JavaScript reference, generated from js/srkit.d.ts
  python/               Python reference, generated from the .pyi stubs
```

The conventions page and the examples are hand-written Markdown in `docs/` (this folder), rendered to HTML by
the site build. The three API references are generated, so they cannot drift from the code.

## 3. Generators and how they plug in

- **Rust:** `cargo doc --workspace --no-deps --exclude srkit-py`, copied to `_site/docs/rust/`. Set
  `#![warn(missing_docs)]` in core, log and wasm, then fill the 170 gaps crate by crate; turn it into
  `#![deny(missing_docs)]` once each crate is at zero. Fix the `line` link (`[`line()`]`) and the
  Timestamp width.
- **JavaScript:** TypeDoc on `js/srkit.d.ts` (one dev dependency, run with `npx`, nothing shipped), output to
  `_site/docs/js/`. Before that, write a doc comment on every field of the result types (`End`, `Piece`,
  `Orbit`, `observe`'s result) saying its symbol, unit and frame, since those are what callers read.
- **Python:** pdoc on the stubs (or a 50-line script that renders the `.pyi` docstrings, if pdoc needs the built
  extension). Output to `_site/docs/python/`.
- **Markdown pages:** pandoc if it is on the runner, else a small Python renderer in `tools/`; decide when
  building (try pandoc first).
- **Build:** `tools/build_site.sh` gains a `docs` step that runs the three generators and the Markdown render
  into `_site/docs/`; its existing check that every local link resolves then covers the docs too.
- **CI:** `.github/workflows/pages.yml` already builds on every branch and deploys only from main, so docs
  branches get a build check for free. Add `RUSTDOCFLAGS="-D warnings"` to the rustdoc step and a job that runs
  the worked examples (section 5) so a wrong number fails CI.

## 4. Physics conventions (one page, each tied to code and an oracle row)

| Convention | Where in code | Checked by |
| --- | --- | --- |
| Units: c = 1. The game and site use years and light-years; `units::Units` converts to SI. 1 g = `G0_PER_YEAR` = 1.0323 ly/yr² (Julian year, IAU light-year). | `srkit-core/src/units.rs` | SR-03 to 05 use it |
| Metric signature (+, −, −, −): `interval2` = dt² − \|dx\|², positive for timelike separations. | `kinematics.rs` `Event::interval2`, `separation` | causal tests, DT-14 |
| Rapidity φ is the state variable: v = tanh φ, γ = cosh φ, γv = sinh φ. Boosts add rapidities along a line. | `plan.rs`, `segment.rs`, JS `phPeak`, `ph0` | SR-05 (γ peak = cosh φ peak), SR-28, 31 |
| Doppler factor D = γ(1 + β cos θ), θ the source's direction from the bow in the observer's rest frame; D > 1 is a blueshift. Computed as e^φ cos²(θ/2) + e^−φ sin²(θ/2) to keep precision at large φ. | `optics.rs` `observe` | SR-29, 32 (head-on), SR-15, 16 (loop min and max) |
| Aberration: tan(θ′/2) = e^−φ tan(θ/2), sources bunch towards the bow. | `optics.rs` | SR-94 |
| Playback (how fast a received clock appears to run): D for a source at rest, e^−φ straight astern; general form sqrt((1 − v_s²)/(1 − v²)) (1 + n·v)/(1 + n·v_s). | `optics.rs` playback, JS `optics.playback` | DT-11 |
| Ship axes: forward is the velocity (+x at rest), up is nearest +z, right completes a right-handed set. | `optics.rs` `basis` | `basis` tests in the game (5b01443) |
| Light cones: `send`/`recv` give the proper time at which a worldline sends to, or receives from, an event; "no answer" is reported four ways today (None, NaN, an Error, a null in JS). The page lists each, and the docs work should settle on one. | `worldline.rs`, `roots.rs`, `orbit.rs` `light_cone_tau` | SR-74 to 79 (navigation, not yet in a crate test) |
| Exact time: `Timestamp` is a tick count on a fixed grid (U384 up to U1024); comparisons are exact, the f64 view is for display. | `time.rs`, `causal.rs` | DT-02, DT-12 to 14 |
| Thomas precession per lap of a circular orbit, in radians (JS `Orbit.thomas`); the oracle states turns. | `orbit.rs` `thomas_precession_per_lap` | SR-95 (57.864 rad = 9.21 turns) |
| Cosmology: flat ΛCDM, Planck 2018; H in per year. | `srkit-flrw/src/cosmology.rs` | DT-15 to 18, SR-20, 21 |
| JavaScript names: a table mapping the terse field names to the symbols above. | `js/srkit.d.ts` | — |

## 5. Worked examples (numbers checked against the oracle)

Each example is a page with the derivation first, then the call in Rust, JS and Python, then the oracle
rows it must reproduce. The JS calls below were run on `dist/srkit.js` (srkit 0.3.0, module sha256 5726292b…)
on 15 Dec; all values are inside the oracle's 1% tolerance.

| # | Example | Call | Result | Oracle |
| --- | --- | --- | --- | --- |
| 1 | 1 g flip-and-burn across the Galaxy (1e5 ly) | `plan.line({t:0,tau:0,X:[0,0,0]}, [1e5,0,0], G)` | τ 22.367 yr, t 1.0000e5 yr, peak γ 51,616 | SR-03 22.37, SR-04 100001.9, SR-05 5.162e4 |
| 2 | 1 g to Proxima (4.2465 ly) | same, `[4.2465,0,0]` | τ 3.5421 yr, t 5.8726 yr | SR-76 3.54, SR-77 5.87 |
| 3 | The sky at 0.9999c and 0.99999c | `optics.observe(atanh(β), 1, 0, 0, true)` | γ 70.712, D 141.42; γ 223.61, D 447.21 | SR-28 70.7, SR-29 141, SR-31 223.6, SR-32 447 |
| 4 | A 100 ly loop at 1 g | `orbit.ofAcceleration(100, G)` | γ 10.209; lap 631.35 yr home, 61.841 yr aboard; D from 0.04909 to 20.369; Thomas 57.864 rad per lap | SR-10 10.2, SR-13 631, SR-14 62, SR-15 0.049, SR-16 20.3, SR-95 9.2 turns |
| 5 | Clocks near a spinning black hole | `gr.kerrIscoDtDtau(a)` for a = 0, 0.9, 0.998 | 1.4142, 2.6964, 10.791 | SR-53 1.41, SR-55 2.7, SR-57 10.8 |
| 6 | Exact causality (Rust only) | `Timestamp` and `causal` on 1e5 random event pairs near the light cone | 0 wrong orderings | DT-14 0 |

How they stay checked: each Rust version is a doctest or an `examples/` binary with assertions; the JS versions
run in a Node script in CI (`tools/check_examples.js`) that reads the stated values from `oracle.csv` rather than
copying them, so a changed oracle row fails the example, not just the crate test. Example 4's SR-95 and
example 2's SR-76/77 are not covered by any crate test today; the example would be their first test in CI.

## 6. Order of work, and where it stands (updated 18 Dec 2026)

1. Done: the rustdoc warning (`plan::line` link) and the stale Timestamp text are fixed; `cargo doc -D warnings`
   is in CI. The `missing_docs` lint is not added yet: CI runs clippy with `-D warnings`, so even `warn` would fail
   it until the 170 items are documented.
2. Done: `docs/conventions.md`, with the JS-to-Rust name table.
3. Done: the six examples and `tools/check_examples.js` (23 checks against the oracle), run in CI's JavaScript
   job and in `tools/check_all.sh`.
4. Done: `tools/build_site.sh` builds `_site/docs/`: the Markdown pages through marked (`tools/build_docs.py`),
   rustdoc, TypeDoc from `js/srkit.d.ts`, and a Python reference from the stubs (`tools/pyi_to_md.py`, stdlib
   `ast` only, in place of pdoc, which would need the compiled module). Every relative link on the landing page
   and the docs pages is checked to exist.
5. Open: fill the missing Rust docs, then deny the lint. `srkit-flrw`, `srkit-gr` and `srkit-gravity` deny
   `missing_docs` and `srkit-edu` warns on it; `srkit-core`, `srkit-log` and `srkit-wasm` do not set it. Counted
   with `RUSTFLAGS="-W missing_docs" cargo check` on main 880158e: 183 items in `srkit-core` (151 on 15 Dec; the new
   modules added more), and a few more in `srkit-log` and `srkit-wasm`.
6. Done, on `main` since `srkit-gravity` merged (c1339d1): `SRKit.gravity` in `js/srkit.d.ts`, example 07
   (Mercury's perihelion, SR-166, and the retarded pull, SR-167), a conventions section saying that gravity is a
   weak-field patch in flat spacetime, not general relativity, and a row in the landing page's crate table.
7. Done (16 Dec, not in the original plan): `docs/performance.md`, what runs where and why, from the benchmarks in
   `bench/`, with charts in `docs/img/perf/`.
