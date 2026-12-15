//! The exact two-body problem: Kepler orbits propagated in closed form.
//!
//! Two point masses under Newtonian gravity move on conics about their centre of mass. With the relative
//! position `r = x₁ − x₂`, the relative velocity `v = v₁ − v₂` and the gravitational parameter
//! `μ = G (m₁ + m₂)`, the relative motion is the one-body problem `r̈ = −μ r/|r|³`, solved here by Lagrange's
//! `f` and `g` coefficients in Battin's universal variable `χ`, which covers ellipses, parabolas and hyperbolas
//! with one formula.
//!
//! Reference: R. H. Battin, *An Introduction to the Mathematics and Methods of Astrodynamics* (1999), §4.5;
//! D. A. Vallado, *Fundamentals of Astrodynamics and Applications* (4th ed., 2013), algorithm 8.

use core::f64::consts::PI;
use libm::{cos, sin, sinh};
use srkit_core::math::sqrt;
use srkit_core::Vec3;

/// A position and a velocity.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct State {
    /// Position.
    pub x: Vec3,
    /// Velocity.
    pub v: Vec3,
}

/// The Stumpff functions `C(z) = (1 − cos √z)/z` and `S(z) = (√z − sin √z)/√z³`, continued to `z ≤ 0`.
///
/// `C(0) = 1/2`, `S(0) = 1/6`. A Maclaurin series is used for `|z| < 1/2` (eight terms, error below `1e-21`)
/// and the closed forms elsewhere, with `1 − cos s` written as `2 sin²(s/2)` so that neither branch cancels.
pub fn stumpff(z: f64) -> (f64, f64) {
    if z > 0.5 {
        let s = sqrt(z);
        let h = sin(0.5 * s);
        (2.0 * h * h / z, (s - sin(s)) / (z * s))
    } else if z < -0.5 {
        let s = sqrt(-z);
        let h = sinh(0.5 * s);
        (2.0 * h * h / -z, (sinh(s) - s) / (-z * s))
    } else {
        // C = Σ (−z)^k/(2k+2)!, S = Σ (−z)^k/(2k+3)!, summed from the smallest term.
        let mut c = 0.0;
        let mut s = 0.0;
        let mut k = 8;
        while k > 0 {
            k -= 1;
            c = c * -z + 1.0 / factorial(2 * k + 2);
            s = s * -z + 1.0 / factorial(2 * k + 3);
        }
        (c, s)
    }
}

fn factorial(n: u32) -> f64 {
    let mut f = 1.0;
    let mut i = 2;
    while i <= n {
        f *= i as f64;
        i += 1;
    }
    f
}

/// The relative state after time `dt`, from `x0`, `v0`, on the Kepler orbit with parameter `mu = G M`.
///
/// * `mu`: `> 0`, in length³/time².
/// * `dt`: any sign; a negative step runs the orbit backwards.
///
/// The universal Kepler equation `F(χ) = σ₀ χ² C + (1 − α r₀) χ³ S + r₀ χ − √μ dt = 0`, with
/// `α = 2/r₀ − v₀²/μ`, `σ₀ = x₀·v₀/√μ` and `z = α χ²`, is solved by Newton's method inside a bracket.
/// `F′(χ) = r(χ) > 0`, so `F` is increasing and the root is unique. For a bound orbit `dt` is first reduced
/// modulo the period, so the error does not grow with the number of revolutions. Returns NaN components when
/// `mu ≤ 0`, `x0 = 0` or an input is not finite.
///
/// Accuracy: the energy and angular momentum of the result match the start's to rounding, and the phase error
/// is the rounding of `dt` itself (a few `1e-16` per radian of mean anomaly; the tests check it against
/// `srkit_core::kepler`'s eccentric anomaly). One case is ill-conditioned: a single step that starts far from
/// the focus (`r₀`) and ends near it (`r`), on a hyperbola or a long ellipse, loses about `ε r₀²/r` in position
/// (measured 1.5e-6 for `r₀/r = 1.5e5`), because the universal Kepler equation then subtracts terms of size
/// `r₀ χ` to find a root where `F′ = r` is small. Step forward from the near end, or in several pieces.
pub fn propagate(mu: f64, x0: Vec3, v0: Vec3, dt: f64) -> State {
    let nan = State {
        x: Vec3::new(f64::NAN, f64::NAN, f64::NAN),
        v: Vec3::new(f64::NAN, f64::NAN, f64::NAN),
    };
    let r0 = x0.norm();
    if !(mu > 0.0) || !(r0 > 0.0) || !x0.is_finite() || !v0.is_finite() || !dt.is_finite() {
        return nan;
    }
    if dt == 0.0 {
        return State { x: x0, v: v0 };
    }
    let sq_mu = sqrt(mu);
    let alpha = 2.0 / r0 - v0.norm_squared() / mu;
    let sigma0 = x0.dot(v0) / sq_mu;
    let mut dt = dt;
    if alpha > 0.0 {
        let period = 2.0 * PI / (sq_mu * alpha * sqrt(alpha));
        dt -= period * libm::round(dt / period);
    }
    let one_minus = 1.0 - alpha * r0;
    let kepler = |chi: f64| {
        let z = alpha * chi * chi;
        let (c, s) = stumpff(z);
        let mut f =
            sigma0 * chi * chi * c + one_minus * chi * chi * chi * s + r0 * chi - sq_mu * dt;
        let df = sigma0 * chi * (1.0 - z * s) + one_minus * chi * chi * c + r0;
        // Far out on a hyperbola the Stumpff functions overflow and the sum can come out NaN (∞ − ∞). F is
        // increasing and unbounded, so its sign there is the sign of χ.
        if !f.is_finite() {
            f = if chi > 0.0 {
                f64::INFINITY
            } else {
                f64::NEG_INFINITY
            };
        }
        (f, df)
    };
    // Starting guess: the mean motion for an ellipse, the near-field speed otherwise.
    let mut chi = if alpha > 0.0 {
        sq_mu * alpha * dt
    } else {
        sq_mu * dt / r0
    };
    // Bracket the root. F is increasing, so walk outwards from the guess by doubling.
    let (f0, _) = kepler(chi);
    if f0 != 0.0 {
        let (mut lo, mut hi);
        let mut step = libm::fabs(chi)
            .max(1e-3 * libm::fabs(sq_mu * dt / r0))
            .max(f64::MIN_POSITIVE);
        if f0 < 0.0 {
            lo = chi;
            hi = chi + step;
            while kepler(hi).0 < 0.0 && hi.is_finite() {
                lo = hi;
                step *= 2.0;
                hi += step;
            }
        } else {
            hi = chi;
            lo = chi - step;
            while kepler(lo).0 > 0.0 && lo.is_finite() {
                hi = lo;
                step *= 2.0;
                lo -= step;
            }
        }
        if !(lo.is_finite() && hi.is_finite()) {
            return nan;
        }
        chi = 0.5 * (lo + hi);
        // Safeguarded Newton (Numerical Recipes' rtsafe): take the Newton step only if it stays inside the
        // bracket and at least halves the previous step; otherwise bisect. On the exponential tail of a
        // hyperbola plain Newton creeps, so the bisection keeps the cost at about 60 steps at worst.
        let mut last_step = hi - lo;
        for _ in 0..200 {
            let (f, df) = kepler(chi);
            if f == 0.0 {
                break;
            }
            if f < 0.0 {
                lo = chi;
            } else {
                hi = chi;
            }
            let newton = chi - f / df;
            let next = if newton > lo
                && newton < hi
                && libm::fabs(2.0 * f) <= libm::fabs(last_step * df)
            {
                newton
            } else {
                0.5 * (lo + hi)
            };
            last_step = next - chi;
            let done = libm::fabs(next - chi) <= 4.0 * f64::EPSILON * libm::fabs(next);
            chi = next;
            if done || hi - lo <= 2.0 * f64::EPSILON * libm::fabs(chi) {
                break;
            }
        }
    }
    let z = alpha * chi * chi;
    let (c, s) = stumpff(z);
    let chi2 = chi * chi;
    let f = 1.0 - chi2 * c / r0;
    let g = dt - chi2 * chi * s / sq_mu;
    let x = x0 * f + v0 * g;
    let r = x.norm();
    let fdot = sq_mu / (r * r0) * chi * (z * s - 1.0);
    let gdot = 1.0 - chi2 * c / r;
    State {
        x,
        v: x0 * fdot + v0 * gdot,
    }
}

/// The two bodies of a binary after time `dt`, exactly.
///
/// * `g`: the gravitational constant in the caller's units.
/// * `m1`, `m2`: masses, `m1 + m2 > 0`.
///
/// The centre of mass moves uniformly; the relative orbit is [`propagate`] with `μ = g (m1 + m2)`.
pub fn two_body(g: f64, m1: f64, b1: State, m2: f64, b2: State, dt: f64) -> (State, State) {
    let m = m1 + m2;
    let (w1, w2) = (m1 / m, m2 / m);
    let xc = b1.x * w1 + b2.x * w2;
    let vc = b1.v * w1 + b2.v * w2;
    let rel = propagate(g * m, b1.x - b2.x, b1.v - b2.v, dt);
    let xc = xc + vc * dt;
    (
        State {
            x: xc + rel.x * w2,
            v: vc + rel.v * w2,
        },
        State {
            x: xc - rel.x * w1,
            v: vc - rel.v * w1,
        },
    )
}

/// Osculating Keplerian elements of a relative state.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Elements {
    /// Semi-major axis `a = 1/α`: positive for an ellipse, negative for a hyperbola, infinite for a parabola.
    pub a: f64,
    /// Eccentricity.
    pub e: f64,
    /// Semi-latus rectum `p = h²/μ`.
    pub p: f64,
    /// Period `2π √(a³/μ)` of a bound orbit; `+∞` otherwise.
    pub period: f64,
    /// Unit vector from the focus to periapsis (along the Laplace-Runge-Lenz vector). Zero for a circle.
    pub periapsis: Vec3,
    /// Unit normal to the orbital plane, along `x × v`.
    pub normal: Vec3,
}

/// The osculating elements of `x`, `v` about a mass with parameter `mu`.
pub fn elements(mu: f64, x: Vec3, v: Vec3) -> Elements {
    let r = x.norm();
    let h = x.cross(v);
    let alpha = 2.0 / r - v.norm_squared() / mu;
    let ev = (x * (v.norm_squared() - mu / r) - v * x.dot(v)) / mu;
    let e = ev.norm();
    Elements {
        a: 1.0 / alpha,
        e,
        p: h.norm_squared() / mu,
        period: if alpha > 0.0 {
            2.0 * PI / (sqrt(mu) * alpha * sqrt(alpha))
        } else {
            f64::INFINITY
        },
        periapsis: if e > 0.0 { ev / e } else { Vec3::ZERO },
        normal: h.normalized_or(Vec3::Z),
    }
}

/// A state on a Kepler orbit from its elements in the plane `z = 0`, periapsis along `+x`, motion
/// counter-clockwise, at eccentric anomaly `big_e`: an independent construction used to check [`propagate`].
pub fn state_from_anomaly(mu: f64, a: f64, e: f64, big_e: f64) -> State {
    let (s, c) = (sin(big_e), cos(big_e));
    let b = a * sqrt(1.0 - e * e);
    let n = sqrt(mu / (a * a * a));
    let edot = n / (1.0 - e * c);
    State {
        x: Vec3::new(a * (c - e), b * s, 0.0),
        v: Vec3::new(-a * s * edot, b * c * edot, 0.0),
    }
}
