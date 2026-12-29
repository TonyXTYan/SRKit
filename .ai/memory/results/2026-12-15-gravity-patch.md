---
date: 2026-12-15
status: settled
---
Gravity in SRKit is a patch on special relativity, in the crate `srkit-gravity`, and is never called general relativity.

- **Its place.** A crate of its own beside `srkit-gr`, which has closed-form scalars only. Anything that needs curved spacetime is GRKit's.
- **What it is.** A force between bodies in one global inertial frame: Newton's, with the first post-Newtonian (1PN) terms if asked. The derivations and limits are in the [crate's documentation](../../../crates/srkit-gravity/src/lib.rs) and in [`docs/conventions.md`](../../../docs/conventions.md).
- **Its speed.** Instant by default. `Retarded` stays in to show why a pull towards where a body *was* fails: it unbinds every orbit (SR-167). `Extrapolated` is the one to use when news must travel at c.
- **Fast systems.** Newton's dynamics are Galilean, so a binary carried at 0.9 c would keep its rest period. `Placement` integrates it in its own frame and boosts the result (SR-168). Systems placed apart do not pull on each other.
- **Fixed steps stay the default,** for a steady tick. `System::advance` steps to a tolerance and is there for close passes, very eccentric orbits and precise 1PN runs.

**Where 1PN stops.** For a body at rest the pull is Newton's times 1 − 4GM/(rc²): gone at GM/(rc²) = 1/4, and a push beyond (tried on the code, 26 December). The series has failed long before that. The 1PN steps are reversible in time but not exactly symplectic.
