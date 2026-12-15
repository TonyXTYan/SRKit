//! Physics checks for srkit-gravity: each test compares against an independent result, not against itself.
//!
//! Numbers measured on 15 Dec 2026 are quoted in the comments; the asserted bounds are looser than those by a
//! stated margin, so that a regression shows and noise does not.

use core::f64::consts::PI;
use srkit_core::units::{C, DAY, GM_SUN, G_NEWTON, JULIAN_YEAR};
use srkit_core::{kepler as core_kepler, optics, Vec3};
use srkit_gravity::kepler::{self, State};
use srkit_gravity::nbody::{self, energy_1pn, Body, Params, Scheme, System};
use srkit_gravity::view::{self, History};

mod common;
use common::{mercury_advance_arcsec_per_century, periapsis_angles, slope};

fn rel(a: f64, b: f64) -> f64 {
    ((a - b) / b).abs()
}

/// A two-body system with total mass 1 (G = 1), relative orbit semi-major axis 1, eccentricity `e`, starting
/// at periapsis, centre of mass at rest at the origin.
fn binary(params: Params, m1: f64, e: f64) -> System {
    let m2 = 1.0 - m1;
    let mu = params.g;
    let rp = 1.0 - e;
    let vp = (mu * (1.0 + e) / rp).sqrt();
    let rel_x = Vec3::new(rp, 0.0, 0.0);
    let rel_v = Vec3::new(0.0, vp, 0.0);
    System::new(
        params,
        vec![
            Body::new(m1, rel_x * m2, rel_v * m2),
            Body::new(m2, rel_x * -m1, rel_v * -m1),
        ],
    )
}

// ------------------------------------------------------------------------------------------------ Kepler

/// The universal-variable propagator against the eccentric-anomaly construction from srkit-core's Kepler
/// solver: two different routes to the same ellipse, up to 2,000 periods ahead or behind. The error, as a
/// fraction of `a` and per radian of mean anomaly covered, is below 1e-14 (rounding of `dt` itself).
#[test]
fn kepler_propagate_matches_eccentric_anomaly() {
    let mu: f64 = 3.986004418e14; // the Earth's GM, m³/s²
    let a: f64 = 2.6e7;
    for &e in &[0.0, 0.1, 0.5, 0.9] {
        let n = (mu / (a * a * a)).sqrt();
        let start = kepler::state_from_anomaly(mu, a, e, 0.3);
        let m0 = 0.3 - e * 0.3f64.sin();
        let period = 2.0 * PI / n;
        let mut worst = 0.0f64;
        for k in 0..200 {
            let dt = period * (0.0137 * k as f64 + 5.0 * (k % 7) as f64)
                - 1000.0 * period * (k % 3) as f64;
            let got = kepler::propagate(mu, start.x, start.v, dt);
            let big_e = core_kepler::eccentric_anomaly(m0 + n * dt, e);
            let want = kepler::state_from_anomaly(mu, a, e, big_e);
            // The time step itself is only known to rounding, ε |dt|, which shifts the phase by ε n |dt|: scale
            // the error by the number of radians covered.
            let scale = 1.0 + (n * dt).abs();
            worst = worst.max((got.x - want.x).norm() / a / scale);
            worst = worst.max((got.v - want.v).norm() / (n * a) / scale);
        }
        // Near periapsis of an eccentric orbit a phase error moves the body further: allow for that conditioning.
        let bound = 1e-14 * (1.0 + e) / ((1.0 - e) * (1.0 - e));
        assert!(
            worst < bound,
            "e = {e}: worst {worst:e} per radian, bound {bound:e}"
        );
    }
}

/// Bound, near-parabolic (escape speed is v_y ≈ 1.3608 here) and hyperbolic orbits: forward then back returns to the start, and the energy and angular
/// momentum of the propagated state equal the initial ones.
#[test]
fn kepler_unbound_orbits_conserve_and_reverse() {
    let mu = 1.0;
    for &speed in &[1.2, 1.36, 1.3608, 1.37, 2.0, 5.0] {
        let x0 = Vec3::new(1.0, 0.2, -0.1);
        let v0 = Vec3::new(0.1, speed, 0.3);
        let e0 = 0.5 * v0.norm_squared() - mu / x0.norm();
        let h0 = x0.cross(v0);
        for &dt in &[0.01, 1.0, 37.0, 1e3, 1e5] {
            let s = kepler::propagate(mu, x0, v0, dt);
            let e = 0.5 * s.v.norm_squared() - mu / s.x.norm();
            assert!(
                (e - e0).abs() < 1e-12 * (1.0 + e0.abs()),
                "energy {e} vs {e0}"
            );
            // A single long step loses about ε r² (in units of the start radius) in both the angular momentum
            // and the return trip, as `propagate` documents. Measured 15 Dec 2026: |Δh|/h 1.35e-10 and return
            // error 2.1e-8 from r = 1.6e4 (v = 1.37, hyperbolic); return 1.5e-6 from r = 1.5e5 (v = 2);
            // 3.4e-9 from r = 862 on the just-bound v = 1.36 ellipse after many periods; at most 4e-16 for
            // steps that stay within a few start radii.
            let dh = (s.x.cross(s.v) - h0).norm() / h0.norm();
            let r2 = (1.0 + s.x.norm()).powi(2);
            assert!(dh < 1e-15 * r2, "dt {dt} v {speed}: dh {dh:e}");
            let back = kepler::propagate(mu, s.x, s.v, -dt);
            let back_err = (back.x - x0).norm();
            let bound = 2e-14 * r2 + 4e-16 * dt * (1.0 + v0.norm());
            assert!(
                back_err < bound,
                "dt {dt} v {speed}: back {back_err:e} from r {:e}",
                s.x.norm()
            );
        }
    }
}

// ------------------------------------------------------------------------------------- N-body (Newtonian)

/// A two-body N-body run against the exact Kepler solution, and the integrators' convergence orders.
///
/// e = 0.5, mass ratio 3:1, 20 orbits. Measured position errors (fraction of a):
/// leapfrog 1,000 steps/orbit 2.65e-2, 2,000 6.63e-3 (ratio 4.000); Yoshida 1,000 steps/orbit 8.0e-6,
/// 2,000 5.0e-7 (ratio 15.998).
#[test]
fn two_body_matches_kepler_and_converges_at_the_right_order() {
    let params = Params::newtonian(1.0, 1.0);
    let orbits = 20.0;
    let period = 2.0 * PI;
    let error = |scheme: Scheme, per_orbit: usize| {
        let mut sys = binary(params, 0.75, 0.5);
        let start = sys.bodies.clone();
        let steps = (orbits as usize) * per_orbit;
        sys.run(period / per_orbit as f64, steps, scheme);
        let (b1, b2) = kepler::two_body(
            1.0,
            start[0].m,
            State {
                x: start[0].x,
                v: start[0].v,
            },
            start[1].m,
            State {
                x: start[1].x,
                v: start[1].v,
            },
            sys.t,
        );
        (sys.bodies[0].x - b1.x)
            .norm()
            .max((sys.bodies[1].x - b2.x).norm())
    };
    let l1 = error(Scheme::Leapfrog, 1000);
    let l2 = error(Scheme::Leapfrog, 2000);
    let y1 = error(Scheme::Yoshida4, 1000);
    let y2 = error(Scheme::Yoshida4, 2000);
    println!(
        "leapfrog {l1:e} {l2:e} ratio {}; yoshida {y1:e} {y2:e} ratio {}",
        l1 / l2,
        y1 / y2
    );
    assert!(y2 < 1e-6, "Yoshida error {y2:e}");
    assert!(
        (l1 / l2 - 4.0).abs() < 0.3,
        "leapfrog order: ratio {}",
        l1 / l2
    );
    assert!(
        (y1 / y2 - 16.0).abs() < 2.0,
        "Yoshida order: ratio {}",
        y1 / y2
    );
}

/// Energy error stays bounded over thousands of orbits (no secular drift), and angular momentum is conserved
/// to rounding. e = 0.5, leapfrog at 200 steps per orbit, 5,000 orbits. Measured: max |ΔE/E| 2.689e-3 in the
/// first 100 orbits and the same, to 7 digits, in the last 100; |ΔL/L| 1.2e-13.
#[test]
fn energy_bounded_angular_momentum_conserved() {
    let params = Params::newtonian(1.0, 1.0);
    let mut sys = binary(params, 0.6, 0.5);
    let e0 = sys.energy();
    let l0 = sys.angular_momentum();
    let per = 200;
    let dt = 2.0 * PI / per as f64;
    let orbits = 5000;
    let (mut early, mut late, mut lworst) = (0.0f64, 0.0f64, 0.0f64);
    for k in 0..orbits {
        for _ in 0..per {
            sys.step(dt, Scheme::Leapfrog);
            let de = ((sys.energy() - e0) / e0).abs();
            if k < 100 {
                early = early.max(de);
            } else if k >= orbits - 100 {
                late = late.max(de);
            }
        }
        lworst = lworst.max((sys.angular_momentum() - l0).norm() / l0.norm());
    }
    println!("energy early {early:e} late {late:e}; angular momentum {lworst:e}");
    assert!(
        late < 1.5 * early,
        "energy drift: early {early:e}, late {late:e}"
    );
    assert!(early < 1e-2);
    assert!(lworst < 1e-12, "angular momentum {lworst:e}");
    // The momentum of a system started at rest stays zero to rounding.
    assert!(sys.momentum().norm() < 1e-13);
}

/// A three-body run (the Pythagorean problem's first time unit, before its close encounters): Yoshida
/// conserves energy to 1e-9 with a small step, and the centre of mass stays put.
#[test]
fn three_bodies_conserve_energy_and_momentum() {
    let params = Params::newtonian(1.0, 1.0);
    let mut sys = System::new(
        params,
        vec![
            Body::new(3.0, Vec3::new(1.0, 3.0, 0.0), Vec3::ZERO),
            Body::new(4.0, Vec3::new(-2.0, -1.0, 0.0), Vec3::ZERO),
            Body::new(5.0, Vec3::new(1.0, -1.0, 0.0), Vec3::ZERO),
        ],
    );
    let e0 = sys.energy();
    let (x0, _) = sys.centre_of_mass();
    sys.run(1e-4, 10_000, Scheme::Yoshida4); // t = 1
    let (x1, v1) = sys.centre_of_mass();
    assert!(
        rel(sys.energy(), e0) < 1e-9,
        "energy {}",
        rel(sys.energy(), e0)
    );
    assert!((x1 - x0).norm() < 1e-12 && v1.norm() < 1e-13);
}

// ------------------------------------------------------------------------------------------------- 1PN

/// The EIH accelerations of two bodies, differenced, equal the standard 1PN relative acceleration in
/// harmonic coordinates (L. Blanchet, Living Rev. Relativ. 17, 2 (2014), eq. 203 at 1PN; Poisson and Will
/// eq. 9.135), written with the symmetric mass ratio ν, for a generic state in the centre-of-mass frame:
///
/// `a = −(GM/r²) [ (1 + A/c²) n + (B/c²) v ]`,
/// `A = −(3/2) ν ṙ² + (1 + 3ν) v² − (4 + 2ν) GM/r`, `B = −(4 − 2ν) ṙ`.
///
/// Two independently written formulas. Measured relative difference in the 1PN part: 1e-14.
#[test]
fn eih_two_body_matches_relative_1pn_acceleration() {
    let g = 1.0;
    let c = 7.0;
    for &m1 in &[0.5, 0.8, 0.999] {
        let m2 = 1.0 - m1;
        let nu = m1 * m2;
        let x = Vec3::new(1.3, -0.4, 0.2);
        let v = Vec3::new(0.2, 0.9, -0.15);
        // Centre-of-mass frame at Newtonian order (the 1PN shift of the centre of mass does not change the
        // relative acceleration at this order).
        let bodies = [
            Body::new(m1, x * m2, v * m2),
            Body::new(m2, x * -m1, v * -m1),
        ];
        let mut acc = [Vec3::ZERO; 2];
        let p1 = Params::newtonian(g, c).with_1pn();
        nbody::accelerations(&p1, &bodies, &mut acc);
        let mut acc0 = [Vec3::ZERO; 2];
        nbody::accelerations(&Params::newtonian(g, c), &bodies, &mut acc0);
        let pn = (acc[0] - acc[1]) - (acc0[0] - acc0[1]);

        let r = x.norm();
        let n = x / r;
        let rdot = n.dot(v);
        let gm = g;
        let big_a = -1.5 * nu * rdot * rdot + (1.0 + 3.0 * nu) * v.norm_squared()
            - (4.0 + 2.0 * nu) * gm / r;
        let big_b = -(4.0 - 2.0 * nu) * rdot;
        let want = (n * big_a + v * big_b) * (-gm / (r * r * c * c));
        let err = (pn - want).norm() / want.norm();
        assert!(err < 1e-12, "m1 = {m1}: relative difference {err:e}");
    }
}

/// The N-body 1PN energy for two bodies equals the reduced two-body formula (Blanchet eq. 205 at 1PN).
#[test]
fn energy_1pn_matches_two_body_formula() {
    let g = 1.0;
    let c = 5.0;
    let (m1, m2) = (0.7, 0.3);
    let nu = m1 * m2;
    let x = Vec3::new(0.9, 0.5, -0.3);
    let v = Vec3::new(-0.3, 0.8, 0.1);
    let bodies = [
        Body::new(m1, x * m2, v * m2),
        Body::new(m2, x * -m1, v * -m1),
    ];
    let got = energy_1pn(&Params::newtonian(g, c), &bodies);
    let r = x.norm();
    let rdot = x.dot(v) / r;
    let v2 = v.norm_squared();
    let gm = g;
    let want = nu
        * (0.5 * v2 - gm / r
            + (0.375 * (1.0 - 3.0 * nu) * v2 * v2
                + gm / (2.0 * r) * ((3.0 + nu) * v2 + nu * rdot * rdot + gm / r))
                / (c * c));
    assert!(rel(got, want) < 1e-14, "{got} vs {want}");
}

/// The 1PN energy is conserved by the EIH dynamics to O(1/c⁴), and that includes the three-body terms.
///
/// A hierarchical triple (inner binary e = 0.3, outer body at 5 a) is run with a small Yoshida step, for c and
/// for 2c. If the equations and the energy agreed only to O(1/c²), the energy error would fall by 4 when c
/// doubles; at O(1/c⁴) it falls by 16. Newtonian energy, for contrast, is not conserved at O(1/c²).
/// Measured: max |ΔE₁/E| 1.50e-5 at c = 40 and 9.2e-7 at c = 80 (ratio 16.2); Newtonian |ΔE₀/E| 5.3e-3.
#[test]
fn energy_1pn_conserved_to_order_c4_with_three_bodies() {
    let run = |c: f64| {
        let params = Params::newtonian(1.0, c).with_1pn();
        let mut sys = binary(params, 0.6, 0.3);
        // A third body on a wide orbit about the binary.
        let m3 = 0.2;
        let r3 = 5.0;
        let v3 = (1.2f64 / r3).sqrt();
        sys.bodies.push(Body::new(
            m3,
            Vec3::new(0.0, r3, 0.4),
            Vec3::new(-v3, 0.0, 0.05),
        ));
        sys.to_centre_of_mass_frame();
        let e0 = sys.energy();
        let e0n = nbody::energy_newtonian(&sys.params, &sys.bodies);
        let (mut worst, mut worst_n) = (0.0f64, 0.0f64);
        for _ in 0..20 {
            sys.run(2.0 * PI / 2000.0, 400, Scheme::Yoshida4);
            worst = worst.max(rel(sys.energy(), e0));
            worst_n = worst_n.max(rel(nbody::energy_newtonian(&sys.params, &sys.bodies), e0n));
        }
        (worst, worst_n)
    };
    let (a, an) = run(40.0);
    let (b, _) = run(80.0);
    println!(
        "1PN energy error c=40 {a:e}, c=80 {b:e}, ratio {}; Newtonian energy at c=40 {an:e}",
        a / b
    );
    assert!(
        a / b > 12.0,
        "1PN energy error falls only by {} when c doubles",
        a / b
    );
    assert!(
        an > 100.0 * a,
        "Newtonian energy should not be conserved at 1PN"
    );
}

/// Periapsis advance of a 1PN binary, against `Δω = 6π G M/(c² a (1 − e²))` per orbit, for equal and very
/// unequal masses (at 1PN the advance does not depend on the mass ratio). Newtonian runs give zero advance to
/// the integrator's error. G M/(c² a) = 1e-5, e = 0.5, 40 orbits at 4,000 steps per orbit.
/// Measured: equal masses 2.51309e-4 rad/orbit vs 2.51327e-4 (7.2e-5 relative, the size of the O(1/c⁴)
/// terms the 1PN equations leave out); m₂/m₁ = 1e-3, 7.3e-5.
#[test]
fn periapsis_advance_matches_6_pi_gm_over_c2_a() {
    let c = (1.0f64 / 1e-5).sqrt();
    let e = 0.5;
    let want = 6.0 * PI / (c * c * (1.0 - e * e));
    for &m1 in &[0.5, 0.999] {
        let mut sys = binary(Params::newtonian(1.0, c).with_1pn(), m1, e);
        let angles = periapsis_angles(&mut sys, 2.0 * PI / 4000.0, 40 * 4000 + 100);
        let got = slope(&angles);
        println!(
            "m1 = {m1}: {} passages, advance {got:e} rad/orbit, want {want:e}, rel {:e}",
            angles.len(),
            rel(got, want)
        );
        assert!(angles.len() >= 40);
        assert!(rel(got, want) < 5e-4, "m1 = {m1}: {got:e} vs {want:e}");
    }
    let mut newton = binary(Params::newtonian(1.0, c), 0.5, e);
    let angles = periapsis_angles(&mut newton, 2.0 * PI / 4000.0, 40 * 4000 + 100);
    assert!(
        slope(&angles).abs() < 1e-9,
        "Newtonian advance {:e}",
        slope(&angles)
    );
}

#[test]
fn mercury_perihelion_advance() {
    let got = mercury_advance_arcsec_per_century();
    let a = 5.7909050e10;
    let e = 0.205630;
    let mu = GM_SUN * (1.0 + 3.3011e23 * G_NEWTON / GM_SUN);
    let period = 2.0 * PI * (a * a * a / mu).sqrt();
    let formula = 6.0 * PI * mu / (C * C * a * (1.0 - e * e))
        * (100.0 * JULIAN_YEAR / period)
        * (180.0 / PI)
        * 3600.0;
    println!("Mercury: {got:.4}″/century from the dynamics, {formula:.4}″ from the formula, period {:.3} d", period / DAY);
    assert!(rel(got, formula) < 1e-3, "{got} vs {formula}");
    assert!((got - 42.98).abs() < 0.05);
}

// ------------------------------------------------------------------------------------------------- view

/// A body at rest: the retarded time is t − d/c, no Doppler shift for an observer at rest, and the aberrated
/// direction agrees with srkit-core's `optics::observe` (a separate implementation of the same transformation).
#[test]
fn view_static_source_and_aberration_agree_with_core() {
    let c = 20.0; // a slow-c world
    let mut sys = System::new(
        Params::newtonian(0.0, c),
        vec![Body::new(1.0, Vec3::new(100.0, 40.0, -30.0), Vec3::ZERO)],
    );
    let mut h = History::new(1);
    h.record(&sys);
    for _ in 0..100 {
        sys.step(0.1, Scheme::Leapfrog);
        h.record(&sys);
    }
    let obs = Vec3::new(1.0, 2.0, 3.0);
    let d = (Vec3::new(100.0, 40.0, -30.0) - obs).norm();
    let s = view::seen(&h, 0, 9.0, obs, Vec3::ZERO, c).unwrap();
    assert!((s.emitted.t - (9.0 - d / c)).abs() < 1e-12);
    assert!((s.doppler - 1.0).abs() < 1e-15);
    for &beta in &[0.3, 0.9, 0.999] {
        let v = Vec3::new(0.6, -0.8, 0.0) * (beta * c);
        let s = view::seen(&h, 0, 9.0, obs, v, c).unwrap();
        let (f, r, u) = optics::basis(Vec3::new(0.6, -0.8, 0.0));
        let n = s.direction_global;
        let core = optics::observe(beta.atanh(), n.dot(f), n.dot(r), n.dot(u), true).unwrap();
        let mine = s.direction;
        let theirs = f * core.forward + r * core.right + u * core.up;
        assert!(
            (mine - theirs).norm() < 1e-12,
            "beta {beta}: {mine:?} vs {theirs:?}"
        );
        assert!(rel(s.doppler, core.doppler) < 1e-12);
    }
}

/// The demo as a test: a binary star seen by an observer flying straight away from it at 0.6c. Each orbital
/// phase arrives later than the last by the Doppler factor, so the observer, timing by their own clock, sees
/// the orbit take T √((1 + β)/(1 − β)) = 2T, and the measured Doppler factor is 1/2 on average.
#[test]
fn binary_seen_from_receding_observer_runs_at_half_speed() {
    let c = 20.0;
    let params = Params::newtonian(1.0, c);
    // Total mass 1, a = 1, so T = 2π (v ≈ 1, v/c ≈ 0.05).
    let mut sys = binary(params, 0.5, 0.0);
    let mut h = History::new(2);
    h.record(&sys);
    let dt = 2.0 * PI / 400.0;
    let total = 400.0 * 2.0 * PI; // long enough for the light to catch the receding observer
    while sys.t < total {
        sys.step(dt, Scheme::Yoshida4);
        h.record(&sys);
    }
    let beta: f64 = 0.6;
    let gamma = 1.0 / (1.0 - beta * beta).sqrt();
    // Observer starts at distance 50 along +z (perpendicular to the orbit plane is not needed: along +x would
    // add an orbital Doppler wobble; use +z so the geometry is clean), moving along +z.
    let x0 = Vec3::new(0.0, 0.0, 50.0);
    let v = Vec3::new(0.0, 0.0, beta * c);
    // Sample the seen angle of body 0 (seen from far along z, its image goes round once per apparent period)
    // against the observer's proper time, and count turns.
    let mut last_angle: Option<f64> = None;
    let mut turned = 0.0;
    let mut first_tau = None;
    let mut tau_end = 0.0;
    let mut dopplers = Vec::new();
    let mut tau = 0.0;
    while tau < 40.0 * 2.0 * PI {
        let t = gamma * tau;
        let x = x0 + v * t;
        let Some(s) = view::seen(&h, 0, t, x, v, c) else {
            tau += 0.05;
            continue;
        };
        let rel_pos = s.emitted.x; // the binary's centre of mass is at the origin
        let angle = rel_pos.y.atan2(rel_pos.x);
        if let Some(prev) = last_angle {
            let mut d = angle - prev;
            if d > PI {
                d -= 2.0 * PI;
            }
            if d < -PI {
                d += 2.0 * PI;
            }
            turned += d;
        } else {
            first_tau = Some(tau);
        }
        last_angle = Some(angle);
        tau_end = tau;
        dopplers.push(s.doppler);
        tau += 0.05;
    }
    let span = tau_end - first_tau.unwrap();
    let apparent_period = span / (turned / (2.0 * PI));
    let mean_d = dopplers.iter().sum::<f64>() / dopplers.len() as f64;
    let want = 2.0 * PI * ((1.0 + beta) / (1.0 - beta)).sqrt();
    println!("apparent period {apparent_period:.6} (want {want:.6}); mean Doppler {mean_d:.6}");
    assert!(
        rel(apparent_period, want) < 1e-3,
        "{apparent_period} vs {want}"
    );
    assert!(rel(mean_d, 0.5) < 2e-3);
}
