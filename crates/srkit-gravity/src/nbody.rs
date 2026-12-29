//! Point masses under gravity, stepped by symplectic integrators.
//!
//! ## Equations of motion
//!
//! Newtonian order: `aᵢ = Σⱼ G mⱼ (xⱼ − xᵢ)/(rᵢⱼ² + ε²)^{3/2}`, with an optional Plummer softening length `ε`
//! for games that let bodies pass through each other (zero by default, which is the physics).
//!
//! First post-Newtonian order ([`Order::OnePn`]): the Einstein-Infeld-Hoffmann equations in harmonic
//! coordinates, as written in E. Poisson and C. M. Will, *Gravity* (2014), eq. (9.127), with
//! `nₐᵦ = (xₐ − xᵦ)/rₐᵦ`:
//!
//! ```text
//! aₐ = −Σ_b G m_b nₐᵦ / rₐᵦ²
//!      + (1/c²) Σ_b (G m_b / rₐᵦ²) { [ −vₐ² − 2v_b² + 4 vₐ·v_b + (3/2)(nₐᵦ·v_b)²
//!                                     + 5 G mₐ/rₐᵦ + 4 G m_b/rₐᵦ
//!                                     + Σ_{c≠a,b} ( 4 G m_c/rₐ꜀ + G m_c/r_b꜀ − G m_c rₐᵦ (nₐᵦ·n_b꜀)/(2 r_b꜀²) ) ] nₐᵦ
//!                                   + [ nₐᵦ·(4vₐ − 3v_b) ] (vₐ − v_b) }
//!      − (7/2c²) Σ_b Σ_{c≠a,b} G² m_b m_c n_b꜀ / (rₐᵦ r_b꜀²)
//! ```
//!
//! The conserved energy of these equations to `O(1/c²)` is [`energy_1pn`]. Softening applies to the
//! Newtonian term only; a softened 1PN run is not physics.
//!
//! ## Integrators
//!
//! [`Scheme::Leapfrog`] is the Störmer-Verlet step (kick, drift, kick): second order, symplectic and time
//! reversible for Newtonian gravity, so the energy error stays bounded instead of growing, and angular
//! momentum is conserved to rounding (each kick is along the line between two bodies). [`Scheme::Yoshida4`] is
//! Yoshida's (1990) triple composition of the same step with weights `w₁ = 1/(2 − 2^{1/3})`,
//! `w₀ = −2^{1/3} w₁`: fourth order, still symplectic, three force evaluations per step.
//!
//! The 1PN acceleration depends on velocity, so the first half-kick is implicit,
//! `v_{½} = vₙ + (h/2) a(xₙ, v_{½})`, solved by fixed-point iteration (it contracts by a factor of order
//! `h G M/(r² c)`, so two or three passes reach rounding), and the second is explicit,
//! `vₙ₊₁ = v_{½} + (h/2) a(xₙ₊₁, v_{½})`. That is the generalised Störmer-Verlet method (Hairer, Lubich and
//! Wanner, *Geometric Numerical Integration*, §VI.3): second order and time reversible, though no longer
//! exactly symplectic in these variables. Its energy error is bounded in practice; the tests measure it.
//!
//! Reference: H. Yoshida, *Construction of higher order symplectic integrators*, Phys. Lett. A 150, 262 (1990).

use crate::causal::{delayed_newtonian, Propagation, Trail};
use alloc::vec::Vec;
use srkit_core::math::sqrt;
use srkit_core::units::{C, G_NEWTON};
use srkit_core::Vec3;

/// A point mass.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Body {
    /// Mass.
    pub m: f64,
    /// Position in the global frame.
    pub x: Vec3,
    /// Velocity in the global frame (coordinate velocity `dx/dt`).
    pub v: Vec3,
}

impl Body {
    /// A body of mass `m` at `x` moving at `v`.
    pub const fn new(m: f64, x: Vec3, v: Vec3) -> Self {
        Self { m, x, v }
    }
}

/// Which terms of the post-Newtonian expansion are included.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Order {
    /// Newtonian gravity (0PN).
    Newtonian,
    /// Newtonian plus the first post-Newtonian (EIH) terms.
    OnePn,
}

/// The integrator.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Scheme {
    /// Störmer-Verlet (kick-drift-kick), second order.
    Leapfrog,
    /// Yoshida's fourth-order composition of three leapfrog steps.
    Yoshida4,
}

/// The constants of the world the bodies live in.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Params {
    /// The gravitational constant, in the caller's units (length³ / (mass time²)).
    pub g: f64,
    /// The speed of light, in the caller's units. Used by the 1PN terms and by [`crate::view`].
    pub c: f64,
    /// Plummer softening length, `≥ 0`. Zero is Newtonian gravity.
    pub softening: f64,
    /// Which terms to include.
    pub order: Order,
    /// How the Newtonian field travels between bodies ([`crate::causal`]). Instantaneous by default.
    pub propagation: Propagation,
}

impl Params {
    /// SI units (CODATA `G`, exact `c`), Newtonian, no softening.
    pub const SI: Self = Self {
        g: G_NEWTON,
        c: C,
        softening: 0.0,
        order: Order::Newtonian,
        propagation: Propagation::Instant,
    };
    /// Newtonian gravity with constant `g` and speed of light `c`.
    pub const fn newtonian(g: f64, c: f64) -> Self {
        Self {
            g,
            c,
            softening: 0.0,
            order: Order::Newtonian,
            propagation: Propagation::Instant,
        }
    }
    /// The same constants with the 1PN terms on.
    pub const fn with_1pn(self) -> Self {
        Self {
            order: Order::OnePn,
            ..self
        }
    }
    /// The same constants with the field travelling as `propagation` says.
    pub const fn with_propagation(self, propagation: Propagation) -> Self {
        Self {
            propagation,
            ..self
        }
    }
}

/// The accelerations of `bodies` under `params`, written to `out` (same length).
///
/// Sums run in index order, so the result is the same bits on every platform.
pub fn accelerations(params: &Params, bodies: &[Body], out: &mut [Vec3]) {
    newtonian(params, bodies, out);
    if params.order == Order::OnePn {
        add_eih(params, bodies, out);
    }
}

/// Adds the 1PN terms, `eih_corrections / c²`, to `out`.
fn add_eih(params: &Params, bodies: &[Body], out: &mut [Vec3]) {
    let inv_c2 = 1.0 / (params.c * params.c);
    let mut corr = alloc::vec![Vec3::ZERO; bodies.len()];
    eih_corrections(params.g, bodies, &mut corr);
    for (acc, c) in out.iter_mut().zip(&corr) {
        *acc += *c * inv_c2;
    }
}

/// Accelerations at time `t`, with the Newtonian part delayed if `params.propagation` says so.
fn forces(params: &Params, bodies: &[Body], t: f64, trail: &Trail, out: &mut [Vec3]) {
    if params.propagation == Propagation::Instant {
        accelerations(params, bodies, out);
        return;
    }
    delayed_newtonian(params, bodies, t, trail, out);
    if params.order == Order::OnePn {
        add_eih(params, bodies, out);
    }
}

fn newtonian(params: &Params, bodies: &[Body], out: &mut [Vec3]) {
    let eps2 = params.softening * params.softening;
    for a in out.iter_mut() {
        *a = Vec3::ZERO;
    }
    let n = bodies.len();
    for i in 0..n {
        for j in (i + 1)..n {
            let d = bodies[j].x - bodies[i].x;
            let r2 = d.norm_squared() + eps2;
            let inv_r3 = 1.0 / (r2 * sqrt(r2));
            out[i] += d * (params.g * bodies[j].m * inv_r3);
            out[j] -= d * (params.g * bodies[i].m * inv_r3);
        }
    }
}

/// The 1PN part of every body's acceleration, times `c²` (Poisson and Will eq. 9.127), into `out`.
///
/// The three-body sums `Σ_{c≠a,b}` are not done as a third loop: each is a whole-system sum less the terms of
/// `a` and `b`, so with, for every body,
///
/// * `U_b = Σ_{c≠b} G m_c / r_bc` (the Newtonian potential, positive), and
/// * `F_b = Σ_{c≠b} G m_c n_bc / r_bc²` (minus the Newtonian acceleration),
///
/// `Σ_{c≠a,b} 4 G m_c / r_ac = 4 (U_a − G m_b / r_ab)`, `Σ_{c≠a,b} G m_c / r_bc = U_b − G m_a / r_ab`, and the
/// two sums over `n_bc / r_bc²` are `G_b = F_b − (G m_a n_ba / r_ab²)` dotted or scaled. That makes the cost
/// `O(N²)` instead of `O(N³)`. The terms removed are formed exactly as they were added, so with two bodies the
/// remainders are exactly zero; with more, the subtraction leaves a rounding error of order `eps` times the
/// whole potential, the same order as the bracket's own `G mₐ / rₐᵦ` terms, so the result agrees with the
/// three-loop sum to rounding of the largest terms (the tests hold it to `1e-12` of them).
pub fn eih_corrections(g: f64, bodies: &[Body], out: &mut [Vec3]) {
    let n = bodies.len();
    // U and F for every body, summed in index order
    let mut u = alloc::vec![0.0; n];
    let mut f = alloc::vec![Vec3::ZERO; n];
    for b in 0..n {
        for c in 0..n {
            if c == b {
                continue;
            }
            let (pot, pull) = pair_terms(g, bodies[b].x, bodies[c]);
            u[b] += pot;
            f[b] += pull;
        }
    }
    for (a, ba) in bodies.iter().enumerate() {
        let mut sum = Vec3::ZERO;
        for (b, bb) in bodies.iter().enumerate() {
            if b == a {
                continue;
            }
            let dab = ba.x - bb.x;
            let rab = dab.norm();
            let nab = dab / rab;
            let nvb = nab.dot(bb.v);
            // the sums over c ≠ a, b: the whole sums less a's and b's own terms, formed as in `pair_terms`
            let (pot_b_at_a, _) = pair_terms(g, ba.x, *bb);
            let (pot_a_at_b, pull_a_at_b) = pair_terms(g, bb.x, *ba);
            let u_a = u[a] - pot_b_at_a;
            let u_b = u[b] - pot_a_at_b;
            let g_b = f[b] - pull_a_at_b;
            let bracket = -ba.v.norm_squared() - 2.0 * bb.v.norm_squared()
                + 4.0 * ba.v.dot(bb.v)
                + 1.5 * nvb * nvb
                + 5.0 * g * ba.m / rab
                + 4.0 * g * bb.m / rab
                + (4.0 * u_a + u_b - 0.5 * rab * nab.dot(g_b));
            let rel = ba.v - bb.v;
            let k = g * bb.m / (rab * rab);
            sum += (nab * bracket + rel * nab.dot(ba.v * 4.0 - bb.v * 3.0)) * k;
            sum -= g_b * (3.5 * g * bb.m / rab);
        }
        out[a] = sum;
    }
}

/// Body `c`'s terms in `U` and `F` at the point `xb`: `G m_c / r` and `G m_c n / r²`, `n` the unit vector from
/// `c` to `xb`.
#[inline(always)]
fn pair_terms(g: f64, xb: Vec3, c: Body) -> (f64, Vec3) {
    #[cfg(test)]
    work::CALLS.with(|n| n.set(n.get() + 1));
    let d = xb - c.x;
    let r = d.norm();
    let gm = g * c.m / r;
    (gm, d * (gm / (r * r)))
}

#[cfg(test)]
mod work {
    extern crate std;
    use super::*;
    use core::cell::Cell;

    std::thread_local! {
        pub(super) static CALLS: Cell<usize> = const { Cell::new(0) };
    }

    #[test]
    fn pair_calls() {
        for n in [0_usize, 1, 2, 3, 4, 8, 16, 32, 64, 128] {
            let bodies: Vec<_> = (0..n)
                .map(|i| Body::new(1.0, Vec3::new(i as f64, 0.0, 0.0), Vec3::ZERO))
                .collect();
            let mut out = alloc::vec![Vec3::ZERO; n];
            CALLS.with(|count| count.set(0));
            eih_corrections(1.0, &bodies, &mut out);
            let calls = CALLS.with(Cell::get);
            assert_eq!(calls, 3 * n * n.saturating_sub(1));
        }
    }

    #[test]
    fn excluded_pair_can_hide_a_small_term() {
        // Unit distance, so every pair term here is exact. At 2^54 the
        // spacing is four. The addition loses one, even though subtracting
        // the recomputed large term is exact (EIH.exclusion_error).
        let large = Body::new((1_u64 << 54) as f64, Vec3::new(1.0, 0.0, 0.0), Vec3::ZERO);
        let small = Body::new(1.0, Vec3::new(-1.0, 0.0, 0.0), Vec3::ZERO);
        let potential = |b| pair_terms(1.0, Vec3::ZERO, b).0;
        let cached = potential(large) + potential(small);
        assert_eq!(cached - potential(large), 0.0);
        assert_eq!(potential(small), 1.0);
    }
}

/// Bodies evolving together in the global frame.
#[derive(Clone, Debug)]
pub struct System {
    /// The bodies. They may be edited between steps.
    pub bodies: Vec<Body>,
    /// Coordinate time of the current state.
    pub t: f64,
    /// The world's constants and which terms are on.
    pub params: Params,
    acc: Vec<Vec3>,
    scratch: Vec<Body>,
    trail: Trail,
    need: Vec<usize>,
}

impl System {
    /// A system at time `t = 0`.
    pub fn new(params: Params, bodies: Vec<Body>) -> Self {
        Self {
            bodies,
            t: 0.0,
            params,
            acc: Vec::new(),
            scratch: Vec::new(),
            trail: Trail::default(),
            need: Vec::new(),
        }
    }

    /// Advance by `dt` with `scheme`.
    pub fn step(&mut self, dt: f64, scheme: Scheme) {
        let delayed = self.params.propagation != Propagation::Instant;
        let t0 = self.t;
        if delayed {
            // Record new bodies and edits made since the last step, with their accelerations now.
            let mut need = core::mem::take(&mut self.need);
            self.trail.sync(&self.bodies, t0, &mut need);
            if !need.is_empty() {
                self.eval(t0);
                for &i in &need {
                    self.trail.push(i, t0, &self.bodies[i], self.acc[i]);
                }
            }
            self.need = need;
        }
        match scheme {
            Scheme::Leapfrog => self.verlet(t0, dt),
            Scheme::Yoshida4 => {
                let cbrt2 = libm::cbrt(2.0);
                let w1 = 1.0 / (2.0 - cbrt2);
                let w0 = -cbrt2 * w1;
                self.verlet(t0, w1 * dt);
                self.verlet(t0 + w1 * dt, w0 * dt);
                self.verlet(t0 + (w1 + w0) * dt, w1 * dt);
            }
        }
        // Set the clock from the whole step, so the substeps' rounding does not build up in `t`.
        // (`verlet` leaves `t` alone.)
        self.t += dt;
        if delayed {
            // The last force evaluation was at the new positions and time.
            for i in 0..self.bodies.len() {
                self.trail.push(i, self.t, &self.bodies[i], self.acc[i]);
            }
            self.trail
                .prune(&self.bodies, self.t, self.params.c, 4.0 * dt.abs());
        }
    }

    /// Advance `n` steps of `dt`.
    pub fn run(&mut self, dt: f64, n: usize, scheme: Scheme) {
        for _ in 0..n {
            self.step(dt, scheme);
        }
    }

    fn eval(&mut self, t: f64) {
        let n = self.bodies.len();
        self.acc.resize(n, Vec3::ZERO);
        forces(&self.params, &self.bodies, t, &self.trail, &mut self.acc);
    }

    fn eval_with_velocities(&mut self, t: f64, v: &[Vec3]) {
        let n = self.bodies.len();
        self.scratch.clear();
        self.scratch
            .extend(self.bodies.iter().zip(v).map(|(b, &v)| Body { v, ..*b }));
        self.acc.resize(n, Vec3::ZERO);
        forces(&self.params, &self.scratch, t, &self.trail, &mut self.acc);
    }

    /// One Störmer-Verlet step (positions and velocities only; the caller advances `t`).
    pub(crate) fn verlet(&mut self, t0: f64, h: f64) {
        let half = 0.5 * h;
        match self.params.order {
            Order::Newtonian => {
                self.eval(t0);
                for (b, a) in self.bodies.iter_mut().zip(&self.acc) {
                    b.v += *a * half;
                    b.x += b.v * h;
                }
                self.eval(t0 + h);
                for (b, a) in self.bodies.iter_mut().zip(&self.acc) {
                    b.v += *a * half;
                }
            }
            Order::OnePn => {
                // Implicit half-kick: v½ = vₙ + (h/2) a(xₙ, v½), by fixed-point iteration from vₙ.
                let v0: Vec<Vec3> = self.bodies.iter().map(|b| b.v).collect();
                let mut vh = v0.clone();
                for _ in 0..16 {
                    self.eval_with_velocities(t0, &vh);
                    let mut change = 0.0f64;
                    let mut scale = 0.0f64;
                    for ((w, v), a) in vh.iter_mut().zip(&v0).zip(&self.acc) {
                        let next = *v + *a * half;
                        change = change.max((next - *w).norm());
                        scale = scale.max(next.norm());
                        *w = next;
                    }
                    if change <= 4.0 * f64::EPSILON * scale {
                        break;
                    }
                }
                for (b, w) in self.bodies.iter_mut().zip(&vh) {
                    b.x += *w * h;
                    b.v = *w;
                }
                // Explicit half-kick at the new positions with v½.
                self.eval(t0 + h);
                for (b, a) in self.bodies.iter_mut().zip(&self.acc) {
                    b.v += *a * half;
                }
            }
        }
    }

    /// Total mass.
    pub fn mass(&self) -> f64 {
        self.bodies.iter().map(|b| b.m).sum()
    }

    /// Centre-of-mass position and velocity (Newtonian definition).
    pub fn centre_of_mass(&self) -> (Vec3, Vec3) {
        let m = self.mass();
        let mut x = Vec3::ZERO;
        let mut v = Vec3::ZERO;
        for b in &self.bodies {
            x += b.x * b.m;
            v += b.v * b.m;
        }
        (x / m, v / m)
    }

    /// Shift positions and velocities so the centre of mass is at rest at the origin.
    pub fn to_centre_of_mass_frame(&mut self) {
        let (x, v) = self.centre_of_mass();
        for b in &mut self.bodies {
            b.x -= x;
            b.v -= v;
        }
    }

    /// Total linear momentum `Σ m v` (Newtonian).
    pub fn momentum(&self) -> Vec3 {
        let mut p = Vec3::ZERO;
        for b in &self.bodies {
            p += b.v * b.m;
        }
        p
    }

    /// Total angular momentum about the origin, `Σ m x × v` (Newtonian).
    pub fn angular_momentum(&self) -> Vec3 {
        let mut l = Vec3::ZERO;
        for b in &self.bodies {
            l += b.x.cross(b.v) * b.m;
        }
        l
    }

    /// The conserved energy of the equations being integrated: [`energy_newtonian`] or [`energy_1pn`] per
    /// [`Params::order`].
    pub fn energy(&self) -> f64 {
        match self.params.order {
            Order::Newtonian => energy_newtonian(&self.params, &self.bodies),
            Order::OnePn => energy_1pn(&self.params, &self.bodies),
        }
    }
}

/// Kinetic plus potential energy, `Σ ½ m v² − Σ_{i<j} G mᵢ mⱼ /√(rᵢⱼ² + ε²)`.
pub fn energy_newtonian(params: &Params, bodies: &[Body]) -> f64 {
    let eps2 = params.softening * params.softening;
    let mut e = 0.0;
    for (i, a) in bodies.iter().enumerate() {
        e += 0.5 * a.m * a.v.norm_squared();
        for b in &bodies[i + 1..] {
            e -= params.g * a.m * b.m / sqrt((a.x - b.x).norm_squared() + eps2);
        }
    }
    e
}

/// The energy conserved by the EIH equations to `O(1/c²)`, without the rest-mass energy:
///
/// ```text
/// E = Σₐ ½ mₐ vₐ² − ½ Σₐ Σ_{b≠a} G mₐ m_b/rₐᵦ
///   + (1/c²) [ Σₐ (3/8) mₐ vₐ⁴
///            + ½ Σₐ Σ_{b≠a} (G mₐ m_b/rₐᵦ) ( 3vₐ² − (7/2) vₐ·v_b − ½ (nₐᵦ·vₐ)(nₐᵦ·v_b) )
///            + ½ Σₐ Σ_{b≠a} Σ_{c≠a} G² mₐ m_b m_c/(rₐᵦ rₐ꜀) ]
/// ```
///
/// It is `Σ v·∂L/∂v − L` for the EIH Lagrangian (Landau and Lifshitz, *The Classical Theory of Fields*, §106).
/// For two bodies in their centre-of-mass frame it reduces to the standard
/// `μ [v²/2 − GM/r + (1/c²)( (3/8)(1 − 3ν) v⁴ + (GM/2r)((3 + ν) v² + ν ṙ² + GM/r) )]`, which the tests check.
/// Softening is ignored.
pub fn energy_1pn(params: &Params, bodies: &[Body]) -> f64 {
    let g = params.g;
    let inv_c2 = 1.0 / (params.c * params.c);
    let mut e0 = 0.0;
    let mut e1 = 0.0;
    for (a, ba) in bodies.iter().enumerate() {
        let va2 = ba.v.norm_squared();
        e0 += 0.5 * ba.m * va2;
        e1 += 0.375 * ba.m * va2 * va2;
        for (b, bb) in bodies.iter().enumerate() {
            if b == a {
                continue;
            }
            let d = ba.x - bb.x;
            let rab = d.norm();
            let n = d / rab;
            let u = g * ba.m * bb.m / rab;
            e0 -= 0.5 * u;
            e1 += 0.5 * u * (3.0 * va2 - 3.5 * ba.v.dot(bb.v) - 0.5 * n.dot(ba.v) * n.dot(bb.v));
            for (c, bc) in bodies.iter().enumerate() {
                if c == a {
                    continue;
                }
                let rac = (ba.x - bc.x).norm();
                e1 += 0.5 * g * g * ba.m * bb.m * bc.m / (rab * rac);
            }
        }
    }
    e0 + e1 * inv_c2
}
