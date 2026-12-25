# Known limits and small faults

Date: 26 Dec 2026. Status: open. The limits that users meet are in the README ("Limits", "Rough edges in the API"); these are the ones an agent may trip over or be asked to mend. Those marked "checked" were tried again on `claude/dev` 8df5e06 that day.

**Results that can mislead**

- **Settling a very fast receiver.** `settle_arrival` can depend on its starting estimate when 1 − β < √3/L, L being light's grid steps in a tick: γ above about 294 on the default clock, 9 on a nanosecond and millimetre one. The tick returned always passes the exact check. Derived in [`lean/README.md`](../../lean/README.md).
- **Error bars on tiny inputs.** In `srkit-uncertain`, `map` multiplies two slopes before the second derivative, which underflows for inputs near 1e-170 with spreads as large. The curvature is lost and `is_linear` says true (found in the review of [pull request 5](https://github.com/TonyXTYan/SRKit/pull/5)): √x at 1e-170 ± 100% gives a nonlinearity of 0, where 1e-160 gives 0.354 (checked). The product needs scaling, and the matrix must stay symmetric.
- **The scene's epoch.** `arrival_tick` refuses times more than 9 × 10¹⁵ ms, about 285,000 years, from the frame's epoch (`PrecisionLoss`). Move the epoch, not the limit.

**A description that is wrong, with a result that is right**

- `Vec3::perpendicular` is described as the normal nearest z. For |z| ≥ 0.9 it returns the one nearest x (checked; known since [pull request 2](https://github.com/TonyXTYan/SRKit/pull/2)).

**Not done**

- `missing_docs` is not enforced in `srkit-core`, `srkit-log` and `srkit-wasm` ([plan](../../docs/DOCS_PLAN.md)).
- The comparison of native and WebAssembly bits has not been run on aarch64, though CI runs the SIMD test there.
- No GPU has run in CI but Mesa's software one. The Metal code is not in CI at all.
