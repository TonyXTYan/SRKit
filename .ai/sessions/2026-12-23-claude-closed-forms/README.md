# Closed forms in place of searches, and the merge of twelve branches

23 December 2026. [Pull request 2](https://github.com/TonyXTYan/SRKit/pull/2), to `main`.

- **Compared first, then built.** Candidate methods were measured against each other in GRKit's `bench/numerics`. The picks for SRKit: one quadratic for light delay on a burn (bc849ac), Kepler in one shot (4503a64), `System::advance` for close passes and 1PN (40ef9de). See [closed forms first](../../memory/results/2026-12-23-closed-forms-first.md).
- **Only the merged code showed:** `advance()` in JavaScript read a detached view, because it and the rule on refreshing views came from two branches; and a comment gave the wrong Padé form.
- **Found in review and mended (9dbeea8):** Kepler gave NaN from about M = 10¹⁸; `advance` counted three of the four force evaluations of a 1PN substep.
- **Left:** `Vec3::perpendicular`'s description.
