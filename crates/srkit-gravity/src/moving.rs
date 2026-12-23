//! A bound system that moves fast through the global frame: integrate it in its own centre-of-mass frame,
//! then place it in the global frame with a Lorentz boost.
//!
//! The forces in [`crate::nbody`] are Newtonian (or 1PN), which is right only in a frame where the bodies are
//! slow. A binary flying through the global frame at `0.8c` and integrated there would keep its rest period
//! in global time. The fix is the one special relativity gives for any clock: run the dynamics in the system's
//! rest frame, where they are slow and the forces hold, and map each body's worldline to the global frame by
//! the Lorentz transformation of the frame's velocity `V`:
//!
//! ```text
//! t = t₀ + γ (t' + V·x'/c²),     x = x₀ + x'⊥ + γ (x'∥ + V t').
//! ```
//!
//! Then everything about the system is dilated and contracted together: one rest period `P` takes `γ P` of
//! global time, the orbit is shortened by `γ` along `V`, and no body's global speed reaches `c` (velocities
//! compose relativistically).
//!
//! **Simultaneity.** Global time `t` meets each body's worldline at a different rest time: `t' = (t − t₀)/γ −
//! V·x'/c²`, so a body ahead of the centre of mass along `V` is shown at an earlier stage of its orbit. That
//! is why [`Placement`] keeps a short recorded history of the rest-frame system and solves this equation per
//! body, instead of transforming one rest-frame snapshot.
//!
//! This is still a gravity patch on special relativity, not general relativity: flat spacetime, with the
//! forces of [`crate::nbody`] (and, if chosen, the light-speed delay of [`crate::causal`]) in the system's
//! rest frame. The light-speed delay is consistent with the boost, because `c` is the same in every inertial
//! frame.
//!
//! **What it does not do.** Gravity between this system and bodies outside it is not modelled: the boost
//! places one isolated system. Two systems in relative motion near `c` would each need the other's field
//! transformed, which Newtonian gravity has no rule for.

use alloc::vec::Vec;
use libm::atanh;
use srkit_core::frames::RestFrame;
use srkit_core::kinematics::{compose_velocities, relative_velocity, Event};
use srkit_core::math::sqrt;
use srkit_core::Vec3;

use crate::nbody::{accelerations, Body, Params, Scheme, System};
use crate::view::History;

/// Where a system integrated in its own rest frame sits in the global frame: the frame's velocity and origin,
/// and the rest-frame history needed to read the bodies off at one global time.
///
/// The rest-frame [`System`] stays the caller's. Advance it through [`Placement::bodies_at`] (which steps it
/// by `dt` with `scheme` as far as needed and records each step), or, after stepping it yourself, call
/// [`Placement::record`] every step so that the history has no gaps.
#[derive(Clone, Debug)]
pub struct Placement {
    frame: RestFrame,
    velocity: Vec3,
    gamma: f64,
    c: f64,
    history: History,
    /// The rest-frame step used by [`Placement::bodies_at`].
    pub dt: f64,
    /// The scheme used by [`Placement::bodies_at`].
    pub scheme: Scheme,
}

impl Placement {
    /// Place `system` (in its rest frame, rest time `system.t` at the origin) so that its frame moves at
    /// `velocity` through the global frame and its rest-frame origin event `(t', x') = (0, 0)` is the global
    /// event `(t0, x0)`. `None` unless `|velocity| < c`, `dt > 0` and all inputs are finite.
    pub fn new(
        system: &System,
        velocity: Vec3,
        t0: f64,
        x0: Vec3,
        dt: f64,
        scheme: Scheme,
    ) -> Option<Self> {
        let c = system.params.c;
        let beta = velocity / c;
        let b = beta.norm();
        if !(b < 1.0) || !(dt > 0.0) || !(c > 0.0) || !t0.is_finite() || !x0.is_finite() {
            return None;
        }
        let rapidity = if b > 0.0 {
            beta * (atanh(b) / b)
        } else {
            Vec3::ZERO
        };
        let mut history = History::new(system.bodies.len());
        history.record(system);
        Some(Self {
            frame: RestFrame {
                origin: Event { t: c * t0, x: x0 },
                rapidity,
            },
            velocity,
            gamma: 1.0 / sqrt((1.0 - b) * (1.0 + b)),
            c,
            history,
            dt,
            scheme,
        })
    }

    /// Bodies given in the global frame at one global time `t` (positions, velocities below `c`, rest masses):
    /// the system in its zero-momentum frame, and its placement.
    ///
    /// The frame moves at the velocity of the total relativistic momentum, `Σ γᵢ mᵢ vᵢ / Σ γᵢ mᵢ` (binding
    /// energy left out, a correction of order `GM/(r c²)`), and its origin is the energy-weighted centre at
    /// `t`. Events that are simultaneous in the global frame are not simultaneous in the rest frame: body `i`
    /// lands at rest time `t'ᵢ = −γ V·(xᵢ − X)/c²`. Each is moved to `t' = 0` along a parabola with its
    /// Newtonian acceleration, exact for free bodies and in error by `O(j t'³)` for bound ones.
    /// `None` if a body is at or above `c` or the inputs are not finite.
    pub fn from_global(
        params: Params,
        bodies: &[Body],
        t: f64,
        dt: f64,
        scheme: Scheme,
    ) -> Option<(System, Self)> {
        let c = params.c;
        let (mut e, mut p, mut ex) = (0.0, Vec3::ZERO, Vec3::ZERO);
        for b in bodies {
            let beta = b.v / c;
            let bb = beta.norm();
            if !(bb < 1.0) || !b.x.is_finite() || !b.m.is_finite() {
                return None;
            }
            let g = 1.0 / sqrt((1.0 - bb) * (1.0 + bb));
            e += g * b.m;
            p += b.v * (g * b.m);
            ex += b.x * (g * b.m);
        }
        if !(e > 0.0) {
            return None;
        }
        let velocity = p / e;
        let centre = ex / e;
        let probe = System::new(params, Vec::new());
        let placement = Self::new(&probe, velocity, t, centre, dt, scheme)?;
        let beta = velocity / c;
        let mut rest: Vec<(f64, Body)> = Vec::with_capacity(bodies.len());
        for b in bodies {
            let local = placement.frame.coordinates(Event { t: c * t, x: b.x });
            let v = relative_velocity(beta, b.v / c).ok()? * c;
            rest.push((local.t / c, Body::new(b.m, local.x, v)));
        }
        let snapshot: Vec<Body> = rest.iter().map(|(_, b)| *b).collect();
        let mut acc = alloc::vec![Vec3::ZERO; snapshot.len()];
        accelerations(&params, &snapshot, &mut acc);
        let moved = rest
            .iter()
            .zip(&acc)
            .map(|((tl, b), a)| {
                let s = -*tl;
                Body::new(b.m, b.x + b.v * s + *a * (0.5 * s * s), b.v + *a * s)
            })
            .collect();
        let system = System::new(params, moved);
        let placement = Self::new(&system, velocity, t, centre, dt, scheme)?;
        Some((system, placement))
    }

    /// The frame's velocity through the global frame.
    pub fn velocity(&self) -> Vec3 {
        self.velocity
    }

    /// The frame's Lorentz factor.
    pub fn gamma(&self) -> f64 {
        self.gamma
    }

    /// The global event of the rest-frame event `(t', x')`.
    pub fn to_global(&self, t_rest: f64, x_rest: Vec3) -> (f64, Vec3) {
        let e = self.frame.event(Event {
            t: self.c * t_rest,
            x: x_rest,
        });
        (e.t / self.c, e.x)
    }

    /// The rest-frame coordinates of the global event `(t, x)`.
    pub fn to_rest(&self, t: f64, x: Vec3) -> (f64, Vec3) {
        let e = self.frame.coordinates(Event { t: self.c * t, x });
        (e.t / self.c, e.x)
    }

    /// Record the rest-frame system's present state (after stepping it yourself). Returns `false`, and
    /// records nothing, if the number of bodies changed or its time did not advance.
    pub fn record(&mut self, system: &System) -> bool {
        self.history.record(system)
    }

    /// Drop recorded rest-frame states before rest time `t_rest` (keeping one at or before it).
    pub fn forget_before(&mut self, t_rest: f64) {
        self.history.forget_before(t_rest);
    }

    /// The rest time at which body `i`'s worldline crosses global time `t`, and its rest-frame state then.
    /// `None` if that falls outside the recorded history.
    pub fn rest_state(&self, i: usize, t: f64) -> Option<(f64, Vec3, Vec3)> {
        let times = self.history.times();
        let (first, last) = (*times.first()?, *times.last()?);
        let beta = self.velocity / self.c;
        let target = t * self.c;
        // Global time of the body's event at rest time s, and its derivative γ (1 + V·v'/c²) > 0.
        let global = |s: f64| -> Option<(f64, f64)> {
            let (x, v) = self.history.state(i, s)?;
            let e = self.frame.event(Event { t: self.c * s, x });
            Some((e.t, self.c * self.gamma * (1.0 + beta.dot(v / self.c))))
        };
        let (mut lo, mut hi) = (first, last);
        let (glo, _) = global(lo)?;
        let (ghi, _) = global(hi)?;
        if target < glo || target > ghi {
            return None;
        }
        let mut s = first + (last - first) * (target - glo) / (ghi - glo);
        let mut settled = false;
        for _ in 0..100 {
            let (g, dg) = global(s)?;
            if g < target {
                lo = s;
            } else {
                hi = s;
            }
            let next = s - (g - target) / dg;
            let step = if next > lo && next < hi {
                next
            } else {
                0.5 * (lo + hi)
            };
            if step == s || hi - lo <= 4.0 * f64::EPSILON * (hi.abs() + 1.0) {
                settled = true;
                break;
            }
            s = step;
        }
        // The slope swings between 1 - |V v'|/c² and 1 + |V v'|/c², so near c the steps can bounce between two
        // points on either side of the crossing. The bracket still holds it: bisect what is left.
        while !settled {
            s = 0.5 * (lo + hi);
            if !(s > lo && s < hi) || hi - lo <= 4.0 * f64::EPSILON * (hi.abs() + 1.0) {
                settled = true;
            } else if global(s)?.0 < target {
                lo = s;
            } else {
                hi = s;
            }
        }
        let (x, v) = self.history.state(i, s)?;
        Some((s, x, v))
    }

    /// The bodies in the global frame at global time `t`: positions on each body's worldline where it crosses
    /// `t`, velocities composed relativistically with the frame's, rest masses. Steps `system` forward (by
    /// `dt` with `scheme`, recording each step) as far as needed, and forgets rest-frame states more than 16 steps
    /// before the earliest crossing. `None` if `t` is earlier than the recorded history reaches, or the system's bodies changed since it was placed.
    pub fn bodies_at(&mut self, system: &mut System, t: f64) -> Option<Vec<Body>> {
        if system.bodies.len() != self.history.bodies() || !t.is_finite() {
            return None;
        }
        // Step until every body's crossing is inside the history. From t − t₀ = γ (t' + V·x'/c²), the crossing
        // is at rest time t' = (t − t₀)/γ − V·x'/c², at most (t − t₀)/γ + |V| max|x'|/c².
        let t0 = self.frame.origin.t / self.c;
        let speed = self.velocity.norm();
        loop {
            let reach = system
                .bodies
                .iter()
                .map(|b| b.x.norm())
                .fold(0.0f64, f64::max);
            let need = (t - t0) / self.gamma + speed * reach / (self.c * self.c);
            if system.t > need + self.dt {
                break;
            }
            system.step(self.dt, self.scheme);
            if !self.history.record(system) {
                return None;
            }
        }
        let beta = self.velocity / self.c;
        let mut out = Vec::with_capacity(system.bodies.len());
        let mut earliest = f64::INFINITY;
        for (i, b) in system.bodies.iter().enumerate() {
            let (s, x, v) = self.rest_state(i, t)?;
            let (_, gx) = self.to_global(s, x);
            let gv = compose_velocities(beta, v / self.c).ok()? * self.c;
            out.push(Body::new(b.m, gx, gv));
            earliest = earliest.min(s);
        }
        // Keep a margin behind the earliest crossing, so that `t` can step back a little.
        self.history.forget_before(earliest - 16.0 * self.dt);
        Some(out)
    }
}
