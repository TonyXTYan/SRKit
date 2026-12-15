//! Gravity at the speed of light ([`srkit_gravity::causal`]): checks against results derived independently in
//! the comments, not against the code's own output.
//!
//! The test binary is an equal-mass circular pair: G = 1, masses 0.5 each, separation r = 1, so each body moves
//! at v = 0.5 on a circle of radius 0.5, ω = 1, period 2π, binding energy E = −G m²/(2r) = −0.125.
//!
//! Numbers measured on 15 Dec 2026 are quoted in the comments; the asserted bounds are looser by a stated
//! margin.

use core::f64::consts::PI;
use srkit_core::Vec3;
use srkit_gravity::{Body, Params, Propagation, Scheme, System};

fn binary(c: f64, propagation: Propagation) -> System {
    let params = Params::newtonian(1.0, c).with_propagation(propagation);
    System::new(
        params,
        vec![
            Body::new(0.5, Vec3::new(0.5, 0.0, 0.0), Vec3::new(0.0, 0.5, 0.0)),
            Body::new(0.5, Vec3::new(-0.5, 0.0, 0.0), Vec3::new(0.0, -0.5, 0.0)),
        ],
    )
}

/// Mean energy over one orbit (2π), stepping `steps` times.
fn orbit_mean_energy(s: &mut System, steps: usize, scheme: Scheme) -> f64 {
    let dt = 2.0 * PI / steps as f64;
    let mut sum = 0.0;
    for _ in 0..steps {
        s.step(dt, scheme);
        sum += s.energy();
    }
    sum / steps as f64
}

/// Energy change per orbit as a fraction of |E|, averaged over orbits 3 to 11 (the first two settle the start,
/// where the field is still the instantaneous one until light has crossed the pair).
fn drift_per_orbit(c: f64, propagation: Propagation, steps: usize, scheme: Scheme) -> f64 {
    let mut s = binary(c, propagation);
    orbit_mean_energy(&mut s, steps, scheme);
    orbit_mean_energy(&mut s, steps, scheme);
    let e2 = orbit_mean_energy(&mut s, steps, scheme);
    let mut e = e2;
    for _ in 0..8 {
        e = orbit_mean_energy(&mut s, steps, scheme);
    }
    (e - e2) / 8.0 / 0.125
}

/// Laplace's argument: pulled toward the retarded position, each body's pull tilts forward by v/c, doing work
/// 2 F v²/c on the pair against |E| = F r/2 over a period π r/v, so ΔE/|E| = 4π v/c per orbit. At c = 1000,
/// v = 0.5 that is 6.283e-3. Measured over the first orbit: 6.22e-3 (the drift grows the orbit as it goes,
/// so the instantaneous rate falls slightly).
#[test]
fn retarded_pull_pumps_energy_at_laplace_rate() {
    let c = 1000.0;
    let want = 4.0 * PI * 0.5 / c;
    for &steps in &[400usize, 1600] {
        let mut s = binary(c, Propagation::Retarded);
        let e0 = s.energy();
        s.run(2.0 * PI / steps as f64, steps, Scheme::Yoshida4);
        let got = (s.energy() - e0) / e0.abs();
        println!("retarded, c = {c}, {steps} steps/orbit: ΔE/|E| = {got:.4e}, Laplace {want:.4e}");
        assert!((got / want - 1.0).abs() < 0.03, "{got} vs {want}");
    }
}

/// Pulled toward the extrapolated position, the pair stays bound, and the leftover drift is of order (v/c)⁵:
/// halving v/c divides it by 32. Measured with Yoshida4 at 12,800 steps per orbit (converged in the step):
/// c = 5: −2.83e-4, c = 10: −9.00e-6, c = 20: −2.83e-7 per orbit (ratios 31.4 and 31.8), the pair shrinking.
/// For scale, the quadrupole radiation reaction of general relativity would shrink this pair by 20.1/c⁵ per
/// orbit (2.0e-4 at c = 10): the leftover here is a property of the rule, not radiation, and 22 times smaller.
/// Both integrators converge to the same value (leapfrog as h², Yoshida faster).
#[test]
fn extrapolated_pull_keeps_orbits_with_fifth_order_residual() {
    let d10 = drift_per_orbit(10.0, Propagation::Extrapolated, 3200, Scheme::Yoshida4);
    let d20 = drift_per_orbit(20.0, Propagation::Extrapolated, 3200, Scheme::Yoshida4);
    let lf10 = drift_per_orbit(10.0, Propagation::Extrapolated, 12800, Scheme::Leapfrog);
    println!("extrapolated drift per orbit: c = 10 {d10:.3e}, c = 20 {d20:.3e}, leapfrog c = 10 {lf10:.3e}");
    assert!(d10 < 0.0 && d10 > -1.2e-5, "{d10}");
    let ratio = d10 / d20;
    assert!((25.0..40.0).contains(&ratio), "ratio {ratio}");
    assert!(
        (lf10 / d10 - 1.0).abs() < 0.2,
        "leapfrog {lf10} vs Yoshida {d10}"
    );
    // The naive rule at the same c loses the pair within a few orbits (4π v/c = 0.63 per orbit).
    let naive = drift_per_orbit(10.0, Propagation::Retarded, 3200, Scheme::Yoshida4);
    assert!(naive > 1e-2, "{naive}");
}

/// Stable at any step size: the source's jerk is read over a window as long as the delay, so noise is not
/// amplified as the step shrinks (a one-step difference made the pair fly apart at c = 5 below a step of
/// about Δ³/3). Measured at c = 5: −2.97e-4, −2.83e-4, −2.83e-4 per orbit at 200, 3,200 and 12,800 steps.
#[test]
fn extrapolated_pull_is_stable_at_small_steps() {
    for &steps in &[200usize, 12800] {
        let d = drift_per_orbit(5.0, Propagation::Extrapolated, steps, Scheme::Yoshida4);
        println!("c = 5, {steps} steps/orbit: {d:.3e}");
        assert!(d < 0.0 && d > -3.5e-4, "{steps}: {d}");
    }
}

/// A kick to one body reaches the other only after the light time. Two runs, identical but for a kick to
/// body 1 at t = 6; the bodies start 10 apart and c = 2. (At first each feels the other's field as it was set
/// up, instantaneously, until light from t = 0 has crossed: the kick comes after that.) Body 0's state must
/// match to the bit until light from the kick event reaches it, at the time t with c (t − 6) = |x₀(t) − x₁(6)|
/// (about 10.6), and differ once it has. With instantaneous gravity it differs at once.
#[test]
fn a_kick_reaches_the_other_body_after_r_over_c() {
    let (c, r, dt, kick) = (2.0, 10.0, 0.01, 600usize);
    let make = |p: Propagation| {
        let params = Params::newtonian(1.0, c).with_propagation(p);
        System::new(
            params,
            vec![
                Body::new(1.0, Vec3::new(0.0, 0.0, 0.0), Vec3::ZERO),
                Body::new(1.0, Vec3::new(r, 0.0, 0.0), Vec3::ZERO),
            ],
        )
    };
    for p in [
        Propagation::Instant,
        Propagation::Retarded,
        Propagation::Extrapolated,
    ] {
        let (mut a, mut b) = (make(p), make(p));
        let mut first_difference = None;
        let mut kicked_from = Vec3::ZERO;
        let mut arrival = None;
        for n in 0..1200 {
            if n == kick {
                // Kick body 1 sideways in run b only.
                kicked_from = b.bodies[1].x;
                b.bodies[1].v += Vec3::new(0.0, 0.3, 0.0);
            }
            a.step(dt, Scheme::Yoshida4);
            b.step(dt, Scheme::Yoshida4);
            let t_kick = kick as f64 * dt;
            if n >= kick
                && arrival.is_none()
                && c * (a.t - t_kick) >= (a.bodies[0].x - kicked_from).norm()
            {
                arrival = Some(a.t);
            }
            if first_difference.is_none() && a.bodies[0].v != b.bodies[0].v {
                first_difference = Some(a.t);
            }
        }
        let got = first_difference.expect("the kick never arrived");
        let light = arrival.expect("light never arrived");
        println!("{p:?}: body 0 first differs at t = {got:.3}; light from the kick arrives at {light:.3}");
        match p {
            Propagation::Instant => assert!(got < 6.0 + 2.0 * dt),
            _ => assert!(
                got >= light - 2.0 * dt && got <= light + 2.0 * dt,
                "{p:?}: differs at {got}, light at {light}"
            ),
        }
    }
}

/// A body added later is felt by the others only once its light arrives; the others' fields, which already
/// filled space, reach it at once.
#[test]
fn a_new_body_is_felt_after_its_light_arrives() {
    let params = Params::newtonian(1.0, 4.0).with_propagation(Propagation::Extrapolated);
    let mut s = System::new(params, vec![Body::new(1.0, Vec3::ZERO, Vec3::ZERO)]);
    let dt = 0.01;
    s.run(dt, 50, Scheme::Leapfrog);
    // t = 0.5: a mass appears 8 away; its light reaches the origin at t = 2.5.
    s.bodies
        .push(Body::new(1.0, Vec3::new(8.0, 0.0, 0.0), Vec3::ZERO));
    let mut moved_at = None;
    let mut newcomer_pulled = false;
    for _ in 0..300 {
        s.step(dt, Scheme::Leapfrog);
        if !newcomer_pulled && s.bodies[1].v.x < 0.0 {
            newcomer_pulled = true;
            assert!(s.t < 0.5 + 2.0 * dt, "newcomer pulled only at {}", s.t);
        }
        if moved_at.is_none() && s.bodies[0].v != Vec3::ZERO {
            moved_at = Some(s.t);
        }
    }
    let got = moved_at.expect("never felt");
    println!("first body feels the newcomer at t = {got:.3} (light arrives at 2.5)");
    assert!(newcomer_pulled);
    assert!((2.5 - 0.1..=2.5 + 2.0 * dt).contains(&got), "{got}");
}

/// For c much larger than any speed the extrapolated rule is the instantaneous one: one orbit at c = 1e7 agrees
/// to 1e-12 in position. (The retarded rule does not: it is off by its O(v/c) aberration, by design.)
#[test]
fn large_c_reproduces_instantaneous_gravity() {
    let steps = 400;
    let dt = 2.0 * PI / steps as f64;
    let mut instant = binary(1e7, Propagation::Instant);
    instant.run(dt, steps, Scheme::Yoshida4);
    let mut s = binary(1e7, Propagation::Extrapolated);
    s.run(dt, steps, Scheme::Yoshida4);
    let d = (s.bodies[0].x - instant.bodies[0].x).norm();
    println!("extrapolated vs instant after one orbit at c = 1e7: {d:.2e}");
    assert!(d < 1e-12, "{d}");
}

/// With the 1PN terms on, the extrapolated rule keeps 1PN's periapsis advance: the delayed Newtonian part
/// differs from the instantaneous one only at O((v/c)⁴) in a smooth orbit. At G M/(c² a) = 1e-3, e = 0.5 the
/// 1PN advance is 6π/(c²(1−e²)) = 0.02513 rad per orbit, to which the 1PN equations add O(G M/(c² a))
/// relative terms of their own. Measured: instant 1PN 0.02494, extrapolated 1PN 0.02495 (4e-4 apart).
#[test]
fn extrapolated_keeps_the_1pn_periapsis_advance() {
    let c = (1.0f64 / 1e-3).sqrt();
    let e = 0.5;
    let want = 6.0 * PI / (c * c * (1.0 - e * e));
    let mut results = Vec::new();
    for p in [Propagation::Instant, Propagation::Extrapolated] {
        let params = Params::newtonian(1.0, c).with_1pn().with_propagation(p);
        let (rp, vp) = (1.0 - e, ((1.0 + e) / (1.0 - e)).sqrt());
        let mut s = System::new(
            params,
            vec![
                Body::new(
                    0.5,
                    Vec3::new(0.5 * rp, 0.0, 0.0),
                    Vec3::new(0.0, 0.5 * vp, 0.0),
                ),
                Body::new(
                    0.5,
                    Vec3::new(-0.5 * rp, 0.0, 0.0),
                    Vec3::new(0.0, -0.5 * vp, 0.0),
                ),
            ],
        );
        let angles = common::periapsis_angles(&mut s, 2.0 * PI / 2000.0, 12 * 2000 + 100);
        let got = common::slope(&angles[1..]);
        println!("{p:?}: {got:.5} rad/orbit (1PN formula {want:.5})");
        results.push(got);
    }
    assert!((results[0] / want - 1.0).abs() < 2e-2);
    assert!((results[1] / results[0] - 1.0).abs() < 2e-3, "{results:?}");
}

mod common;
