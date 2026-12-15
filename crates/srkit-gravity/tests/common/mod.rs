//! Helpers shared by the physics and oracle tests.
#![allow(dead_code)]

use core::f64::consts::PI;
use srkit_core::units::{C, GM_SUN, G_NEWTON, JULIAN_YEAR};
use srkit_core::Vec3;
use srkit_gravity::nbody::{Body, Order, Params, Scheme, System};

/// Track the angle of periapsis of the relative orbit: at each minimum of r, from the sign change of ṙ,
/// refined on a cubic Hermite interpolant. Returns the unwrapped angles.
pub fn periapsis_angles(sys: &mut System, dt: f64, steps: usize) -> Vec<f64> {
    let relative = |s: &System| (s.bodies[0].x - s.bodies[1].x, s.bodies[0].v - s.bodies[1].v);
    let mut angles: Vec<f64> = Vec::new();
    let (mut x0, mut v0) = relative(sys);
    for _ in 0..steps {
        sys.step(dt, Scheme::Yoshida4);
        let (x1, v1) = relative(sys);
        if x0.dot(v0) < 0.0 && x1.dot(v1) >= 0.0 {
            // Hermite on [0, dt]: find s where x(s)·v(s) = 0 by bisection.
            let herm = |s: f64| {
                let u = s / dt;
                let (u2, u3) = (u * u, u * u * u);
                let x = x0 * (2.0 * u3 - 3.0 * u2 + 1.0)
                    + v0 * ((u3 - 2.0 * u2 + u) * dt)
                    + x1 * (-2.0 * u3 + 3.0 * u2)
                    + v1 * ((u3 - u2) * dt);
                let v = x0 * ((6.0 * u2 - 6.0 * u) / dt)
                    + v0 * (3.0 * u2 - 4.0 * u + 1.0)
                    + x1 * ((-6.0 * u2 + 6.0 * u) / dt)
                    + v1 * (3.0 * u2 - 2.0 * u);
                (x, v)
            };
            let (mut lo, mut hi) = (0.0, dt);
            for _ in 0..60 {
                let mid = 0.5 * (lo + hi);
                let (x, v) = herm(mid);
                if x.dot(v) < 0.0 {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            let (x, _) = herm(0.5 * (lo + hi));
            let mut a = x.y.atan2(x.x);
            if let Some(&prev) = angles.last() {
                while a < prev - PI {
                    a += 2.0 * PI;
                }
                while a > prev + PI {
                    a -= 2.0 * PI;
                }
            }
            angles.push(a);
        }
        x0 = x1;
        v0 = v1;
    }
    angles
}

/// Least-squares slope of angles against passage number.
pub fn slope(angles: &[f64]) -> f64 {
    let n = angles.len() as f64;
    let mx = (n - 1.0) / 2.0;
    let my = angles.iter().sum::<f64>() / n;
    let (mut sxy, mut sxx) = (0.0, 0.0);
    for (k, &a) in angles.iter().enumerate() {
        let dx = k as f64 - mx;
        sxy += dx * (a - my);
        sxx += dx * dx;
    }
    sxy / sxx
}

/// Mercury's relativistic perihelion advance from the Sun-Mercury two-body EIH dynamics in SI units: about
/// 43 arcseconds per Julian century (42.98″ from the formula with these elements). Oracle row SR-166.
/// Measured 15 Dec 2026: 42.9815″ against 42.9807″ from the formula.
pub fn mercury_advance_arcsec_per_century() -> f64 {
    let gm_sun = GM_SUN;
    let m_sun = gm_sun / G_NEWTON;
    let m_mercury = 3.3011e23;
    let a = 5.7909050e10; // m
    let e = 0.205630;
    let params = Params {
        g: G_NEWTON,
        c: C,
        softening: 0.0,
        order: Order::OnePn,
        propagation: srkit_gravity::Propagation::Instant,
    };
    let mu = G_NEWTON * (m_sun + m_mercury);
    let rp = a * (1.0 - e);
    let vp = (mu * (1.0 + e) / rp).sqrt();
    let (w1, w2) = (m_sun / (m_sun + m_mercury), m_mercury / (m_sun + m_mercury));
    let mut sys = System::new(
        params,
        vec![
            Body::new(
                m_sun,
                Vec3::new(-rp * w2, 0.0, 0.0),
                Vec3::new(0.0, -vp * w2, 0.0),
            ),
            Body::new(
                m_mercury,
                Vec3::new(rp * w1, 0.0, 0.0),
                Vec3::new(0.0, vp * w1, 0.0),
            ),
        ],
    );
    let period = 2.0 * PI * (a * a * a / mu).sqrt();
    // Yoshida's own spurious periapsis drift scales as h⁴: 1.8e-9 rad/orbit at 2,000 steps per orbit (0.4% of
    // the effect), 7e-12 at 8,000 (0.001%).
    let per = 8000;
    let angles = periapsis_angles(&mut sys, period / per as f64, 30 * per + 50);
    // Mercury's periapsis is body 1 minus body 0, the opposite of the helper's sign: a constant offset of π.
    slope(&angles) * (100.0 * JULIAN_YEAR / period) * (180.0 / PI) * 3600.0
}
