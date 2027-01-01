# Checks in SymPy, and optional twins in Wolfram

A second, independent route beside the Lean proofs. Lean proves a formula about real numbers. These checks derive the formula again from the physics with SymPy, then compare the kit's *compiled code* with high-precision mpmath numbers that share no code with it. They start with what Lean has not proved.

```sh
python3 -m pip install sympy mpmath
python3 oracle/cas/run.py            # builds the probe, runs everything, about a minute on four cores
python3 oracle/cas/run.py GRA KIN-3  # only checks whose ID starts so
```

`probe/` is a small Rust program that calls the kit's public functions, one per line of input. It is its own workspace, so the kit's build, tests, lockfile and CI never see it. Nothing here runs in CI, and the kit never depends on it.

| File | Checks |
|---|---|
| `checks/gravity.py` | `GRA`: the first post-Newtonian equations and energy from their Lagrangian (three bodies, exact arithmetic), the integrators' order, the delayed view, a fast binary placed in the global frame. The gravity patch on special relativity, not general relativity |
| `checks/cosmology.py` | `COS`: conformal time and its companions as hypergeometric functions, reach, last light, thrust against the expansion; light bent by a weak field; a hole's loss of mass |
| `checks/kinematics.py` | `KIN`: Thomas precession, attitudes, worldlines of several pieces (clocks, light, radar, the event log), orbits and rides, stopping points, entry to an orbit, Kepler's equation in one shot, and the frames that the labs give a traveller (`KIN-10` and `KIN-11`, `labs/parts/frames.js`) |
| `checks/measured.py` | `UNC`: the moments behind `srkit-uncertain` by integration over a normal distribution; its derivative rules, and its finite steps, against SymPy's derivatives. `UNI`: every unit system solved for from the constants it sets to 1 |
| `checks/methods.py` | the methods that replaced iterations. `KIN-8`, `KIN-9`: a light cone on a burn as one quadratic, for thrust at any angle and for rides, near `c` included. `GRA-7` to `GRA-9`: close passes on a clock that slows, against the exact two-body orbit and against the Einstein–Infeld–Hoffmann equations |

`oracle.csv` and the crates' own golden files (`srkit-flrw/tools/crosscheck.py`, `srkit-gr/tools/crosscheck.py`) are not repeated here: they fix numbers, these derive formulas and try the functions that had neither a proof nor an independent number.

What is taken from the literature and not derived here: the three-body `G²` term of the Einstein–Infeld–Hoffmann Lagrangian (Landau & Lifshitz §106). Its two-body terms are checked against a boosted Schwarzschild field. The kit's `advance` is tried for the size of its error, not proved to keep its tolerance.

## Known faults these checks point at

They print a note and do not fail, so that the kit can be fixed on its own branch. The note goes when the fault does.

- **`Vec3::perpendicular`** returns the normal nearest `x`, not nearest `z` as described, for any vector with |z| ≥ 0.9. It is a unit normal all the same.

A limit, not a fault: `CircularOrbit::from_radius_speed` has γ good to about 1e-9 where 1 − β is near 1e-8.

## Wolfram

Optional. `wolfram/*.wl` repeat the checks that gain most from a third system. Whoever has a licence can run them all:

```sh
wolframscript -file oracle/cas/wolfram/run.wl
```

`wolfram/STATUS.tsv` says which have been run, when and how far. No result rests on Wolfram alone: every twin has a SymPy or mpmath check above it.

## The last run

On 29 December 2026 all 25 checks passed: 179 identities simplified to 0, and 22,856 numbers of the compiled code agreed. `KIN-10` and `KIN-11` came on 2 January 2027 and pass, with 24 identities.

## The count

`python3 oracle/cas/run.py --count lean/coverage.tsv` sets these checks beside the coverage map of the Lean proofs in [`lean/`](../../lean/README.md). On 25 Dec 2026, for SRKit's functions:

| Lean status | all | sympy | code | sympy or code | wolfram written | wolfram run |
|---|---|---|---|---|---|---|
| proved | 336 | 43 | 95 | 96 | 12 | 12 |
| part | 19 | 12 | 12 | 12 | 4 | 4 |
| open | 0 | 0 | 0 | 0 | 0 | 0 |
| unsuited | 10 | 0 | 2 | 2 | 0 | 0 |
| plumbing | 310 | 3 | 8 | 9 | 0 | 0 |

Private functions that the map names are counted. `polish` and `delayed_newtonian` are checked here and not in it.
