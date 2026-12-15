//! Elastic collisions that conserve four-momentum, and the contact rule that decides when two bodies meet.
//!
//! Natural units (`c = 1`). A body's motion is given by its proper velocity `u = gamma v` (a spatial vector of
//! any size); its four-momentum is `m (gamma, u)` with `gamma = sqrt(1 + u.u)`.
//!
//! # The exchange
//!
//! In the zero-momentum (centre-of-mass) frame the two spatial momenta are equal and opposite, and an elastic
//! collision keeps each energy, so the only freedom left is a rotation of the common momentum. Reflecting it
//! in the plane whose normal is the contact direction `n*` is the hard-sphere rule:
//! `p1*' = p1* - 2 (p1*.n*) n*`, `p2*' = -p1*'`. The transfer `p1' - p1` is then purely spatial in that frame,
//! which is the covariant statement `(p1' - p1).(p1 + p2) = 0`. Boosting back gives the world answer. Total
//! four-momentum and both rest masses are conserved by construction, to rounding.
//!
//! # The contact rule (a definition, not a derivation)
//!
//! Rigid bodies do not exist in relativity, so "two spheres touch" needs a definition. This module uses one that
//! is symmetric and frame-independent: two bodies with rest radii `r1`, `r2` touch when, in the pair's
//! zero-momentum frame and at one time of that frame, their centres are `r1 + r2` apart and closing. The contact
//! normal `n*` is the direction from body 1's centre to body 2's at that moment. Each body changes velocity at
//! its own centre event; the two events are simultaneous in the zero-momentum frame and in general not in any
//! other.

use crate::math::sqrt;

use crate::{kinematics::Event, vec3::Vec3, Error};

/// `gamma` of a proper velocity.
pub fn gamma_of(u: Vec3) -> f64 {
    sqrt(1.0 + u.norm_squared())
}

/// The coordinates `(t', x')` of the event `(t, x)` in the frame moving with proper velocity `w`.
pub fn boost_event(w: Vec3, t: f64, x: Vec3) -> (f64, Vec3) {
    let g = gamma_of(w);
    let wx = w.dot(x);
    (g * t - wx, x + w * (wx / (g + 1.0) - t))
}

/// A proper velocity `u` measured in the world, as measured in the frame moving with proper velocity `w`.
pub fn to_frame(w: Vec3, u: Vec3) -> Vec3 {
    boost_event(w, gamma_of(u), u).1
}

/// A proper velocity `u` measured in the frame moving with proper velocity `w`, as measured in the world. This
/// is relativistic velocity composition: a projectile fired at `u` from a ship moving at `w`.
pub fn from_frame(w: Vec3, u: Vec3) -> Vec3 {
    boost_event(-w, gamma_of(u), u).1
}

/// `gamma_rel - 1` for two proper velocities, written so that it keeps its precision when they are close.
pub fn gamma_rel_minus_one(u1: Vec3, u2: Vec3) -> f64 {
    let (g1, g2) = (gamma_of(u1), gamma_of(u2));
    let dg = (u1.norm_squared() - u2.norm_squared()) / (g1 + g2);
    let d = u1 - u2;
    0.5 * (d.norm_squared() - dg * dg)
}

/// The total four-momentum `(E, P)` of masses `m1`, `m2` at proper velocities `u1`, `u2`, its invariant mass,
/// and the proper velocity of the zero-momentum frame `P / M`.
pub fn centre_of_momentum(
    m1: f64,
    u1: Vec3,
    m2: f64,
    u2: Vec3,
) -> Result<(f64, Vec3, f64, Vec3), Error> {
    if !(m1 > 0.0)
        || !(m2 > 0.0)
        || !m1.is_finite()
        || !m2.is_finite()
        || !u1.is_finite()
        || !u2.is_finite()
    {
        return Err(Error::InvalidInput);
    }
    let e = m1 * gamma_of(u1) + m2 * gamma_of(u2);
    let p = u1 * m1 + u2 * m2;
    let sum = m1 + m2;
    let mass = sqrt(sum * sum + 2.0 * m1 * m2 * gamma_rel_minus_one(u1, u2));
    Ok((e, p, mass, p / mass))
}

/// The elastic exchange. `n` is the contact normal in the zero-momentum frame, from body 1 towards body 2 (it
/// is normalised here). Returns the new world proper velocities, or [`Error::OutOfRange`] when the bodies are
/// not closing along `n` in that frame (an elastic bounce would then pull them together).
pub fn elastic(m1: f64, u1: Vec3, m2: f64, u2: Vec3, n: Vec3) -> Result<(Vec3, Vec3), Error> {
    let n = n.normalized()?;
    let (_, _, _, w) = centre_of_momentum(m1, u1, m2, u2)?;
    let s1 = to_frame(w, u1);
    let s2 = to_frame(w, u2);
    if !(s1.dot(n) - s2.dot(n) > 0.0) {
        return Err(Error::OutOfRange);
    }
    let r1 = s1 - n * (2.0 * s1.dot(n));
    let r2 = s2 - n * (2.0 * s2.dot(n));
    Ok((from_frame(w, r1), from_frame(w, r2)))
}

/// A reflection off a wall at rest in the world with unit normal `n`: the normal component of the proper
/// velocity changes sign, `gamma` is unchanged.
pub fn reflect(u: Vec3, n: Vec3) -> Result<Vec3, Error> {
    let n = n.normalized()?;
    Ok(u - n * (2.0 * u.dot(n)))
}

/// One body for [`contact`]: an event on its current straight worldline, its proper velocity, rest mass and
/// rest radius.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ball {
    pub at: Event,
    pub u: Vec3,
    pub mass: f64,
    pub radius: f64,
}

/// What [`contact`] finds: each body's world event where it changes velocity, the new proper velocities, the
/// contact normal in the zero-momentum frame and the time of that frame at which the centres are `r1 + r2`
/// apart.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Contact {
    pub e1: Event,
    pub e2: Event,
    pub u1: Vec3,
    pub u2: Vec3,
    pub normal: Vec3,
    pub cm_time: f64,
    /// True when the bodies were already closer than `r1 + r2` in the zero-momentum frame at the start (the later
    /// of the two given events, in that frame's time) and closing: they collide at once, at that start, with the
    /// normal along their separation there. This happens when one of them has just changed velocity: the new
    /// zero-momentum frame sees a gap that was wide enough in the old one contracted below `r1 + r2`.
    pub immediate: bool,
}

/// The first contact of two bodies on straight worldlines, no earlier along either worldline than its given
/// event. `Ok(None)` when they never touch or are not closing. If they are already within `r1 + r2` (in the
/// zero-momentum frame) at the start and closing, the contact is at the start ([`Contact::immediate`]).
pub fn contact(a: Ball, b: Ball) -> Result<Option<Contact>, Error> {
    if !(a.radius >= 0.0) || !(b.radius >= 0.0) || !a.at.is_finite() || !b.at.is_finite() {
        return Err(Error::InvalidInput);
    }
    let (_, _, _, w) = centre_of_momentum(a.mass, a.u, b.mass, b.u)?;
    let (ta, xa) = boost_event(w, a.at.t, a.at.x);
    let (tb, xb) = boost_event(w, b.at.t, b.at.x);
    let ua = to_frame(w, a.u);
    let ub = to_frame(w, b.u);
    let (va, vb) = (ua / gamma_of(ua), ub / gamma_of(ub));
    // Separation 2 - 1 at frame time s: d0 + dv s.
    let start = if ta > tb { ta } else { tb };
    let d0 = (xb + vb * (start - tb)) - (xa + va * (start - ta));
    let dv = vb - va;
    let reach = a.radius + b.radius;
    let qa = dv.norm_squared();
    let qb = d0.dot(dv);
    let qc = d0.norm_squared() - reach * reach;
    if !(qa > 0.0) || !(qb < 0.0) {
        return Ok(None);
    }
    let immediate = !(qc > 0.0);
    let s = if immediate {
        0.0
    } else {
        let disc = qb * qb - qa * qc;
        if !(disc >= 0.0) {
            return Ok(None);
        }
        // The smaller root of qa s^2 + 2 qb s + qc = 0, written without cancellation (qb < 0).
        qc / (-qb + sqrt(disc))
    };
    let at = start + s;
    let ya = xa + va * (at - ta);
    let yb = xb + vb * (at - tb);
    let Ok(n) = (yb - ya).normalized() else {
        return Ok(None);
    };
    let r1 = ua - n * (2.0 * ua.dot(n));
    let r2 = ub - n * (2.0 * ub.dot(n));
    let (t1, x1) = boost_event(-w, at, ya);
    let (t2, x2) = boost_event(-w, at, yb);
    Ok(Some(Contact {
        e1: Event::new(t1, x1),
        e2: Event::new(t2, x2),
        u1: from_frame(w, r1),
        u2: from_frame(w, r2),
        normal: n,
        cm_time: at,
        immediate,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn v(x: f64, y: f64, z: f64) -> Vec3 {
        Vec3::new(x, y, z)
    }

    fn momentum(m: f64, u: Vec3) -> (f64, Vec3) {
        (m * gamma_of(u), u * m)
    }

    fn conserved(m1: f64, u1: Vec3, m2: f64, u2: Vec3, w1: Vec3, w2: Vec3) -> f64 {
        let (e1, p1) = momentum(m1, u1);
        let (e2, p2) = momentum(m2, u2);
        let (f1, q1) = momentum(m1, w1);
        let (f2, q2) = momentum(m2, w2);
        let scale = e1 + e2;
        let de = ((f1 + f2) - (e1 + e2)).abs();
        let dp = ((q1 + q2) - (p1 + p2)).norm();
        (if de > dp { de } else { dp }) / scale
    }

    #[test]
    fn boosts_round_trip_and_compose() {
        let w = v(0.3, -2.0, 0.7);
        let u = v(-1.1, 0.4, 5.0);
        assert!((from_frame(w, to_frame(w, u)) - u).norm() < 1e-13);
        // Collinear composition: rapidities add.
        let (a, b) = (0.9_f64, 1.7_f64);
        let c = from_frame(v(libm::sinh(a), 0.0, 0.0), v(libm::sinh(b), 0.0, 0.0));
        assert!((c.x - libm::sinh(a + b)).abs() < 1e-12 * libm::sinh(a + b));
        // A body at rest in the frame moves with the frame.
        assert!((from_frame(w, Vec3::ZERO) - w).norm() < 1e-14);
    }

    #[test]
    fn invariant_mass_is_stable_for_close_velocities() {
        let u = v(1e3, 0.0, 0.0);
        let (_, _, m, _) = centre_of_momentum(1.0, u, 1.0, u + v(0.0, 1e-9, 0.0)).unwrap();
        assert!((m - 2.0).abs() < 1e-15);
    }

    #[test]
    fn elastic_conserves_four_momentum_and_mass() {
        let cases = [
            (1.0, v(0.8, 0.0, 0.0), 2.0, Vec3::ZERO, v(1.0, 0.0, 0.0)),
            (
                1.0,
                v(3.0, 1.0, -0.5),
                0.3,
                v(-2.0, 0.5, 0.1),
                v(-1.0, 0.2, 0.3),
            ),
            (
                5.0,
                v(0.0, 40.0, 0.0),
                5.0,
                v(0.0, -0.1, 0.0),
                v(0.1, 0.9, 0.0),
            ),
            (1e-3, v(1e-6, 0.0, 0.0), 1.0, Vec3::ZERO, v(1.0, 0.0, 0.0)),
        ];
        for (m1, u1, m2, u2, n) in cases {
            let (w1, w2) = elastic(m1, u1, m2, u2, n)
                .or_else(|_| elastic(m1, u1, m2, u2, -n))
                .unwrap();
            assert!(
                conserved(m1, u1, m2, u2, w1, w2) < 1e-13,
                "{:?}",
                (m1, u1, m2, u2)
            );
            // The zero-momentum frame is unchanged by the exchange.
            let (_, _, _, w) = centre_of_momentum(m1, u1, m2, u2).unwrap();
            let (_, _, _, w_after) = centre_of_momentum(m1, w1, m2, w2).unwrap();
            assert!((w - w_after).norm() < 1e-12 * (1.0 + w.norm()));
        }
        assert_eq!(
            elastic(1.0, v(-0.5, 0.0, 0.0), 1.0, Vec3::ZERO, v(1.0, 0.0, 0.0)),
            Err(Error::OutOfRange)
        );
    }

    #[test]
    fn head_on_matches_closed_form() {
        // m1 = 1 at 0.8 c into m2 = 2 at rest: beta_cm = 4/11, target leaves at 2 b/(1 + b^2) = 88/137.
        let (_, w2) = elastic(
            1.0,
            v(0.8 / 0.6, 0.0, 0.0),
            2.0,
            Vec3::ZERO,
            v(1.0, 0.0, 0.0),
        )
        .unwrap();
        let beta = w2.x / gamma_of(w2);
        assert!((beta - 88.0 / 137.0).abs() < 1e-14);
    }

    #[test]
    fn symmetric_scattering_opening_angle() {
        // Equal masses, target at rest, beta = 0.8: CM scattering by 90 degrees gives cos(open) = (g-1)/(g+3).
        let u = v(4.0 / 3.0, 0.0, 0.0);
        let (w1, w2) = elastic(1.0, u, 1.0, Vec3::ZERO, v(1.0, -1.0, 0.0)).unwrap();
        let c = w1.normalized().unwrap().dot(w2.normalized().unwrap());
        assert!((c - 1.0 / 7.0).abs() < 1e-14);
        assert!((w1.y.abs() - w2.y.abs()).abs() < 1e-14);
    }

    #[test]
    fn contact_touches_at_the_sum_of_radii_in_the_cm_frame() {
        let a = Ball {
            at: Event::new(0.0, v(0.0, 0.0, 0.0)),
            u: v(2.0, 0.3, 0.0),
            mass: 1.0,
            radius: 0.5,
        };
        let b = Ball {
            at: Event::new(1.0, v(10.0, 1.0, 0.2)),
            u: v(-0.5, 0.0, 0.0),
            mass: 3.0,
            radius: 1.0,
        };
        let c = contact(a, b).unwrap().unwrap();
        assert!(!c.immediate);
        // The kink events lie on the incoming worldlines.
        for (ball, e) in [(a, c.e1), (b, c.e2)] {
            let vel = ball.u / gamma_of(ball.u);
            assert!((e.x - (ball.at.x + vel * (e.t - ball.at.t))).norm() < 1e-12);
        }
        // They are simultaneous in the CM frame, r1 + r2 apart there.
        let (_, _, _, w) = centre_of_momentum(1.0, a.u, 3.0, b.u).unwrap();
        let (t1, x1) = boost_event(w, c.e1.t, c.e1.x);
        let (t2, x2) = boost_event(w, c.e2.t, c.e2.x);
        assert!((t1 - t2).abs() < 1e-12 && (t1 - c.cm_time).abs() < 1e-12);
        assert!(((x2 - x1).norm() - 1.5).abs() < 1e-12);
        assert!(conserved(1.0, a.u, 3.0, b.u, c.u1, c.u2) < 1e-14);
        // Moving apart afterwards, and no second contact.
        let a2 = Ball {
            at: c.e1,
            u: c.u1,
            ..a
        };
        let b2 = Ball {
            at: c.e2,
            u: c.u2,
            ..b
        };
        assert_eq!(contact(a2, b2).unwrap(), None);
        // Swapping the roles finds the same events.
        let s = contact(b, a).unwrap().unwrap();
        assert!((s.e1.t - c.e2.t).abs() < 1e-12 && (s.e2.t - c.e1.t).abs() < 1e-12);
    }

    #[test]
    fn contact_already_within_reach_is_immediate() {
        // 0.165 apart in the rest frame of b, reach 0.15: within reach in the zero-momentum frame of a at 0.89 c.
        let a = Ball {
            at: Event::new(0.0, Vec3::ZERO),
            u: v(0.0, 0.0, -2.0),
            mass: 1.0,
            radius: 0.075,
        };
        let b = Ball {
            at: Event::new(0.0, v(-0.0825, 0.0, -0.143)),
            u: Vec3::ZERO,
            mass: 1.0,
            radius: 0.075,
        };
        let c = contact(a, b).unwrap().unwrap();
        assert!(c.immediate);
        assert!(conserved(1.0, a.u, 1.0, b.u, c.u1, c.u2) < 1e-14);
        // the start is a's event (the later one in the zero-momentum frame)
        assert!((c.e1.t - 0.0).abs() < 1e-15 && c.e1.x.norm() < 1e-15);
        // and moving apart already: no contact
        let away = Ball {
            u: v(0.0, 0.0, 2.0),
            ..a
        };
        assert_eq!(contact(away, b).unwrap(), None);
    }

    #[test]
    fn contact_misses() {
        let a = Ball {
            at: Event::new(0.0, Vec3::ZERO),
            u: v(1.0, 0.0, 0.0),
            mass: 1.0,
            radius: 0.5,
        };
        let b = Ball {
            at: Event::new(0.0, v(10.0, 3.0, 0.0)),
            u: Vec3::ZERO,
            mass: 1.0,
            radius: 0.5,
        };
        assert_eq!(contact(a, b).unwrap(), None);
        let behind = Ball {
            at: Event::new(0.0, v(-10.0, 0.0, 0.0)),
            ..b
        };
        assert_eq!(contact(a, behind).unwrap(), None);
        assert_eq!(
            reflect(v(1.0, -2.0, 0.0), v(0.0, 1.0, 0.0)).unwrap(),
            v(1.0, 2.0, 0.0)
        );
    }
}
