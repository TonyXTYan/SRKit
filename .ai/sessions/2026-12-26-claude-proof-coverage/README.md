# Coverage raised, and a fault near c

26 December 2026. [Pull request 4](https://github.com/TonyXTYan/SRKit/pull/4) into `claude/dev`, on `main` with [5](https://github.com/TonyXTYan/SRKit/pull/5).

- **Fault.** `light_cone_coordinates` and steered burns took the rapidity from a speed near c, which holds it only to about 10⁻¹⁶ e^(2φ). Each segment now gives the rapidity it knows. A coast is given by its velocity, so the limit stays there and is documented.
- **How it was found.** The functions had proofs, but had never been compared with the compiled code. Widening the bridge showed the difference at once: a proof over the reals says nothing about rounding.
- **Proofs:** 332 functions of 347 covered, 15 in part, none open. The table in [`lean/README.md`](../../../lean/README.md) is the live count.
- **Found in review:** a photon rocket's rapidity at the very end of its burn (mended, c5b89a0); underflow in the curvature for inputs near 10⁻¹⁷⁰ (not mended, in [known limits](../../memory/project_known-limits.md)).
