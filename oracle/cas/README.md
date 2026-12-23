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
| `checks/kinematics.py` | `KIN`: Thomas precession, attitudes, worldlines of several pieces (clocks, light, radar, the event log), orbits and rides, stopping points, entry to an orbit, Kepler's equation in one shot |
| `checks/methods.py` | the methods that replaced iterations. `KIN-8`, `KIN-9`: a light cone on a burn as one quadratic, for thrust at any angle and for rides, near `c` included. `GRA-7` to `GRA-9`: close passes on a clock that slows, against the exact two-body orbit and against the Einstein–Infeld–Hoffmann equations |

`oracle.csv` and the crates' own golden files (`srkit-flrw/tools/crosscheck.py`, `srkit-gr/tools/crosscheck.py`) are not repeated here: they fix numbers, these derive formulas and try the functions that had neither a proof nor an independent number.

What is taken from the literature and not derived here: the three-body `G²` term of the Einstein–Infeld–Hoffmann Lagrangian (Landau & Lifshitz §106). Its two-body terms are checked against a boosted Schwarzschild field. The kit's `advance` is tried for the size of its error, not proved to keep its tolerance.

## Known faults these checks point at

They print a note and do not fail, so that the kit can be fixed on its own branch. The note goes when the fault does.

- **`kepler::eccentric_anomaly`**, its description only, not its answers (which hold to 1e-15): the Padé form there is written with a third of the code's `α`, and the cubic's root is within 4.4e-4 of `E`, not 4e-4.
- **`Vec3::perpendicular`** returns the normal nearest `x`, not nearest `z` as described, for any vector with |z| ≥ 0.9. It is a unit normal all the same.

A limit, not a fault: `CircularOrbit::from_radius_speed` has γ good to about 1e-9 where 1 − β is near 1e-8.

## Wolfram

Optional. `wolfram/*.wl` repeat the checks that gain most from a third system. Whoever has a licence can run them all:

```sh
wolframscript -file oracle/cas/wolfram/run.wl
```

`wolfram/STATUS.tsv` says which have been run, when and how far. No result rests on Wolfram alone: every twin has a SymPy or mpmath check above it.

## The count

`python3 oracle/cas/run.py --count path/to/coverage.tsv` sets these checks beside the Lean proofs' coverage map (`PhysLibRelativity/Kits/coverage.tsv` in `physlib_Relativity`). On 23 Dec 2026, for SRKit's functions:

| Lean status | all | sympy | code | sympy or code | wolfram written | wolfram run |
|---|---|---|---|---|---|---|
| proved | 217 | 2 | 9 | 9 | 1 | 1 |
| part | 41 | 14 | 22 | 22 | 5 | 5 |
| open | 32 | 17 | 30 | 31 | 7 | 7 |
| unsuited | 7 | 0 | 0 | 0 | 0 | 0 |
| plumbing | 287 | 1 | 4 | 5 | 0 | 0 |

The map was drawn before the methods of `checks/methods.py` existed, so 13 functions checked here are not in it yet.
