//! # srkit-gravity
//!
//! Weak-field gravitational dynamics: stars and planets that orbit each other by the physics, and how a fast
//! observer sees them.
//!
//! **This is a gravity patch on special relativity, not general relativity.** Spacetime is flat (Minkowski)
//! throughout. Gravity is a force between bodies, Newtonian with optional first post-Newtonian (1PN)
//! corrections, that can be made to travel at the speed of light. Nothing here curves spacetime: there are no
//! horizons, no metric, no light bending by the bodies. Exact general-relativistic results for single compact
//! objects (Schwarzschild and Kerr orbits, horizons, Hawking radiation) are in the separate crate `srkit-gr`.
//!
//! * [`kepler`]: the exact two-body problem. Universal-variable propagation of any conic (ellipse, parabola,
//!   hyperbola) over any time step, and the orbital elements of a state.
//! * [`nbody`]: point masses under Newtonian gravity, stepped by a symplectic integrator (leapfrog, or
//!   Yoshida's fourth-order composition of it), with optional first post-Newtonian terms (the
//!   Einstein-Infeld-Hoffmann equations) for perihelion advance and the other `v²/c²` effects.
//! * [`adaptive`]: the same dynamics stepped to a tolerance ([`System::advance`]), for close passes, very eccentric
//!   orbits and precise 1PN runs: a clock that slows near a pass, and extrapolation.
//! * [`causal`]: gravity that travels at `c`. A change in one body's motion reaches another only after the
//!   light time between them; smooth orbits stay bound (the field points at the source's position extrapolated
//!   from its retarded state, the rule general relativity gives, rather than at its retarded position, which
//!   would unbind every orbit).
//! * [`moving`]: a bound system that moves fast through the global frame, integrated in its own rest frame and
//!   placed by a Lorentz boost, so that its orbits are time dilated and length contracted.
//! * [`view`]: a recorded history of the bodies and the light-cone query on it. Where an observer at an event
//!   sees each body (the retarded position), in which direction once aberration is applied, and with what
//!   Doppler factor.
//!
//! ## Frame and conventions
//!
//! All bodies evolve in **one global coordinate frame** with coordinate time `t`: the frame of the stars, the
//! same frame as `srkit-core`'s worldlines. Positions, velocities and times are in whatever consistent units the
//! caller picks, with two constants in [`nbody::Params`]: the gravitational constant `g` and the speed of light
//! `c`. For SI pass `G_NEWTON` and `C`; for a game world pass its own values. Nothing here assumes the size of
//! either.
//!
//! **By default gravity acts instantaneously in the global frame** ([`causal::Propagation::Instant`]); set
//! [`nbody::Params::propagation`] to make it travel at `c` instead ([`causal`]). At Newtonian order this is the zeroth
//! post-Newtonian (0PN) approximation of general relativity. It is not Lorentz covariant: a bound system's
//! dynamics are right in the global frame and in frames moving slowly through it, and wrong for a system
//! moving at a large fraction of `c` through it. A binary flying through the global frame at `0.9c` would
//! keep its rest period in global time instead of showing time dilation, because Newtonian gravity is
//! Galilean, not Lorentz, invariant. The first post-Newtonian terms ([`nbody::Order::OnePn`], harmonic
//! gauge) are correct to `O(v²/c², GM/(r c²))`, which includes the leading effects of the finite speed of
//! gravity in a slow system; they do not make the dynamics valid at speeds near `c`.
//!
//! **Light is not instantaneous.** What an observer sees is computed separately, through the past light cone
//! of the observer's event, exactly as for any other worldline: retarded time, then aberration and Doppler
//! for the observer's velocity and the body's velocity when the light left ([`view::seen`]).
//!
//! ### When `c` is small
//!
//! A slow-`c` world (the first-person demo uses `c = 20 m/s`) keeps everything in this crate well defined,
//! but the physics only holds while the two small numbers of the post-Newtonian expansion stay small:
//!
//! * `ε_v = v²/c²` for the bodies' speeds in the global frame, and
//! * `ε_Φ = G M/(r c²)` for the depth of each body's potential well.
//!
//! With `c = 20 m/s`, a moon on a 10 m/s orbit already has `ε_v = 0.25`. Then:
//!
//! * The Newtonian dynamics are a rule of the game, not a limit of relativity. Nothing stops a body from being
//!   flung past `c`: Newtonian gravity has no speed limit. [`view`] still finds the latest image, but a
//!   superluminal body can be seen in several places at once, and its Doppler factor is undefined.
//! * The 1PN terms are corrections of relative size `ε`. At `ε ≈ 0.25` the series has not converged, so
//!   switching them on does not make a slow-`c` world more correct; leave them off there.
//! * A bound system that moves fast through the global frame shows no time dilation of its orbit (see above).
//!   If that matters, integrate the system in its own centre-of-mass frame and place it in the global frame
//!   with [`moving::Placement`], so that clocks, rods and orbits are all dilated and contracted together.
//!
//! In the real universe `ε` is `1e-8` for the planets and about `1e-6` for most binary stars, and the
//! approximation is far better than anything a screen can show. It breaks only near compact objects, where
//! `srkit-gr`'s closed forms take over.
//!
//! ## Numerical contract
//!
//! `no_std` with `alloc`, no `unsafe`. Every transcendental goes through the pure-Rust `libm`, and sums run in a
//! fixed order, so a given build gives the same bits on every IEEE 754 platform. Integrators have a fixed number
//! of force evaluations per step (the 1PN kick's fixed-point loop stops on a tolerance that depends only on its
//! inputs), so a run is reproducible to the bit from its initial state and step sequence.
#![no_std]
#![forbid(unsafe_code)]
#![deny(missing_docs)]
// Comparisons are written `!(x > 0.0)` on purpose: unlike `x <= 0.0` they also reject a NaN.
#![allow(clippy::neg_cmp_op_on_partial_ord, clippy::nonminimal_bool)]

extern crate alloc;

pub mod adaptive;
pub mod causal;
pub mod kepler;
pub mod moving;
pub mod nbody;
pub mod view;

pub use adaptive::{Unfinished, Work};
pub use causal::Propagation;
pub use moving::Placement;
pub use nbody::{Body, Order, Params, Scheme, System};
