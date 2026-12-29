# Error bars, units and signatures

24 December 2026. [Pull request 3](https://github.com/TonyXTYan/SRKit/pull/3) into `claude/dev`, on `main` with [5](https://github.com/TonyXTYan/SRKit/pull/5).

- **Built:** the crate `srkit-uncertain`, `systems.rs`, `conventions.rs` and measured constants. The design is in the [project note](../../memory/project_uncertainty-units-conventions.md), the derivation in `docs/conventions.md`.
- **Checked:** round trips between 18 unit systems for 20 dimensions, PDG and CODATA numbers, SymPy (UNC-1, UNC-2, UNI-1), Lean, and Monte Carlo on a light-cone query with correlated inputs.
- **Found in review and mended (50687de, 104b4f8):** a NaN could hide in a norm; a matrix that is no covariance was accepted; the test of the linear approximation missed mixed third-order terms such as x(1 + y²).
- **Left:** JavaScript and Python bindings; inputs that are not normal.
