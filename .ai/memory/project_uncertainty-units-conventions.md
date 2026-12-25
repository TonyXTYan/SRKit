# Uncertainty, units and signatures

Date: 24 Dec 2026. Status: built, merged and on `main` (pull requests 3 and 5). The feature was asked for; the design choices below are Claude's and await Tony. GRKit has a note of the same name for its own part.

One line: SRKit computes in c = 1 and (+ − − −) as before, and spreads, units and signs are handled where values go in and come out.

- **A value carries slopes and curvatures along independent normal sources,** so correlations need no bookkeeping, x − x is exactly 0 ± 0, and the curvature tests the linear approximation. The derivation is in [`docs/conventions.md`](../../docs/conventions.md).
- **The flag stands at 0.1:** curvature, or the third and fourth order together, more than a tenth of σ. Slope and curvature alone miss x(1 + y²) at the origin, so `through` measures the higher orders too, mixed ones included. Fourth-order terms in three or more sources at once are not looked for.
- **A σ is not a bound.** It is never turned into a certified ball, or back.
- **The charge convention is always named** in the call, Heaviside–Lorentz or Gaussian. No default.
- **Each unit knows its power of G,** so GM converts without G's error.
- **Signatures stay as they are** in the two kits. `Signature` and `Covector` name them at the edge.
- **Existing functions are untouched:** the 420 pinned calls give the same bits.
