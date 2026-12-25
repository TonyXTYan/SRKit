---
date: 2026-12-23
status: settled
---
Every formula has more than one route to it, none of which the kit needs in order to build or run.

- **Lean.** Proofs about SRKit's own algorithms are in [`lean/`](../../../lean/README.md), and GRKit's import them. General physics goes to `physlib_Relativity`. Mathlib is the only dependency, and no other is to be added.
- **A proof covers a formula, not the program.** `lean/bridge/compare.py` holds the compiled code against the same formulas on random numbers. That is sampling, and texts must say so.
- **SymPy and mpmath.** [`oracle/cas/`](../../../oracle/cas/README.md) derives formulas again and compares the compiled code.
- **Wolfram is optional.** The kit builds, tests and runs without it. A Wolfram result needs a second route beside it (SymPy, numerics or Lean), or the label "Wolfram only". There are none of those now.
- **Why three.** They catch different things. Lean found the search that could swing for ever. SymPy found a comment with a wrong formula. The bridge found the rapidity that had lost its digits, in functions that already had a proof.
