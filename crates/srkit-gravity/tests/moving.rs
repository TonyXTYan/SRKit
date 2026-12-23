//! A bound system placed in the global frame by a Lorentz boost ([`srkit_gravity::moving`]): its orbit is
//! dilated, contracted and kept below c together, as special relativity requires of any clock.
//!
//! The test system is the equal-mass circular pair of the causal tests: G = 1, masses 0.5, separation 1,
//! rest period P = 2π, here with c = 4 so that the boost and simultaneity effects are large.

use core::f64::consts::PI;
use srkit_core::Vec3;
use srkit_gravity::{Body, Params, Placement, Propagation, Scheme, System};

fn pair(c: f64) -> System {
    System::new(
        Params::newtonian(1.0, c),
        vec![
            Body::new(0.5, Vec3::new(0.5, 0.0, 0.0), Vec3::new(0.0, 0.5, 0.0)),
            Body::new(0.5, Vec3::new(-0.5, 0.0, 0.0), Vec3::new(0.0, -0.5, 0.0)),
        ],
    )
}

/// One rest period takes γ P of global time. Moving at 0.6 c along x (γ = 1.25), each body's worldline
/// satisfies x(t + γP) = x(t) + V γ P and returns to the same global velocity, while half a period later it
/// does not. The check is independent of the code's own solve: it follows from t = γ (t' + V·x'/c²) and the
/// rest orbit repeating after P. Measured: position mismatch 2.8e-10, velocity 2.2e-10 (the step, 2,000 per orbit).
#[test]
fn a_moving_pair_runs_slow_by_gamma() {
    let c = 4.0;
    let v = Vec3::new(0.6 * c, 0.0, 0.0);
    let gamma = 1.25;
    let p = 2.0 * PI;
    let mut sys = pair(c);
    let mut place = Placement::new(&sys, v, 0.0, Vec3::ZERO, p / 2000.0, Scheme::Yoshida4).unwrap();
    assert!((place.gamma() - gamma).abs() < 1e-15);
    let t = 3.0;
    let a = place.bodies_at(&mut sys, t).unwrap();
    let half = place.bodies_at(&mut sys, t + 0.5 * gamma * p).unwrap();
    let b = place.bodies_at(&mut sys, t + gamma * p).unwrap();
    for i in 0..2 {
        let dx = (b[i].x - a[i].x - v * (gamma * p)).norm();
        let dv = (b[i].v - a[i].v).norm();
        println!("body {i}: after γP position off by {dx:.1e}, velocity by {dv:.1e}");
        assert!(dx < 1e-9 && dv < 1e-9, "body {i}: {dx} {dv}");
        let not = (half[i].x - a[i].x - v * (0.5 * gamma * p)).norm();
        assert!(not > 0.5, "half a period should not repeat: {not}");
    }
    // Integrated naively in the global frame (Galilean), the pair would repeat after P, not γP.
}

/// Lengths along the motion contract by γ, measured between events simultaneous in the global frame. Those
/// events are at different rest times, t'₁ − t'₀ = V (x'₀ − x'₁)/c², so the two bodies are caught at slightly
/// different phases. With the pair's axis along the motion, its rest extent D at such a slice solves
/// D = cos(V D ω/(2c²)) (each body at angle ∓ V D/(2c²) from the axis, radius ½), and the global extent is D/γ.
/// Here V/c² = 0.15: D = 0.99720, D/γ = 0.79776. Across the motion the extent stays 1. Measured: 0.79776 and
/// 1.00000.
#[test]
fn a_moving_pair_is_contracted_along_its_motion() {
    let c = 4.0;
    let v = Vec3::new(0.6 * c, 0.0, 0.0);
    let mut sys = pair(c);
    let mut place = Placement::new(
        &sys,
        v,
        0.0,
        Vec3::ZERO,
        2.0 * PI / 4000.0,
        Scheme::Yoshida4,
    )
    .unwrap();
    let (mut max_x, mut max_y) = (0.0f64, 0.0f64);
    let n = 4000;
    for k in 0..n {
        let t = 1.0 + 1.25 * 2.0 * PI * k as f64 / n as f64;
        let b = place.bodies_at(&mut sys, t).unwrap();
        let d = b[0].x - b[1].x;
        max_x = max_x.max(d.x.abs());
        max_y = max_y.max(d.y.abs());
    }
    println!("largest extent along the motion {max_x:.5}, across it {max_y:.5}");
    let mut d = 1.0f64;
    for _ in 0..50 {
        d = (0.15 * d / 2.0).cos();
    }
    let want = d / 1.25;
    println!("want {want:.5} along the motion");
    assert!((max_x - want).abs() < 2e-5, "{max_x} vs {want}");
    assert!((max_y - 1.0).abs() < 1e-4, "{max_y}");
}

/// No body reaches c in the global frame, even though the frame moves at 0.9 c and each body at 0.125 c in
/// it (velocities compose relativistically; the Galilean sum would be 1.025 c). The fastest body is at the
/// composition (0.9 + 0.125)/(1 + 0.1125) c = 0.92135 c. Measured: 0.92135 c.
#[test]
fn velocities_compose_below_c() {
    let c = 4.0;
    let mut sys = pair(c);
    let mut place = Placement::new(
        &sys,
        Vec3::new(0.0, 0.9 * c, 0.0),
        0.0,
        Vec3::ZERO,
        2.0 * PI / 2000.0,
        Scheme::Yoshida4,
    )
    .unwrap();
    let mut fastest = 0.0f64;
    for k in 0..500 {
        let b = place.bodies_at(&mut sys, 0.5 + 0.02 * k as f64).unwrap();
        for body in &b {
            fastest = fastest.max(body.v.norm() / c);
        }
    }
    let want = (0.9 + 0.125) / (1.0 + 0.9 * 0.125);
    println!("fastest global speed {fastest:.5} c, composition {want:.5} c");
    assert!(fastest < 1.0);
    assert!((fastest - want).abs() < 1e-4, "{fastest} vs {want}");
}

/// Round trip: read the moving pair off at one global time, rebuild a rest system from those global bodies
/// with `from_global`, and the rebuilt rest state matches the original's rest worldlines to the accuracy of
/// its simultaneity shift (a parabola over t' = γ V·Δx/c², error O(j t'³)). Here |t'| ≤ 0.1875 and the
/// relative orbit is recovered to 2e-3. Measured: 8.9e-5 in position and velocity.
#[test]
fn from_global_inverts_the_placement() {
    let c = 4.0;
    let v = Vec3::new(0.6 * c, 0.0, 0.0);
    let mut sys = pair(c);
    let mut place = Placement::new(
        &sys,
        v,
        0.0,
        Vec3::ZERO,
        2.0 * PI / 2000.0,
        Scheme::Yoshida4,
    )
    .unwrap();
    let t = 2.0;
    let global = place.bodies_at(&mut sys, t).unwrap();
    let (rebuilt, place2) =
        Placement::from_global(sys.params, &global, t, 2.0 * PI / 2000.0, Scheme::Yoshida4)
            .unwrap();
    // The bodies' momenta at one global time are taken at different stages of the orbit, so their sum points
    // the frame a little off V: by O(v' ω Δt') = 0.5 · 1 · 0.19 · (V/c) ≈ 4e-4 of c here.
    let off_frame = (place2.velocity() - v).norm() / c;
    println!("rebuilt frame velocity off by {off_frame:.1e} c");
    assert!(off_frame < 1e-3, "{:?}", place2.velocity());
    // The rebuilt frame's rest time 0 is the global event (t, centre), with centre the energy-weighted centre
    // (each mass weighted by its γ). In the original frame that event has rest time t_rest:
    // compare the relative orbit there (the two frames differ by a translation).
    let w: Vec<f64> = global
        .iter()
        .map(|b| b.m / (1.0 - b.v.norm_squared() / (c * c)).sqrt())
        .collect();
    let centre = (global[0].x * w[0] + global[1].x * w[1]) / (w[0] + w[1]);
    let (t_rest, _) = place.to_rest(t, centre);
    let dt = 2.0 * PI / 2000.0;
    let mut probe = pair(c);
    probe.run(dt, (t_rest / dt).floor() as usize, Scheme::Yoshida4);
    probe.step(t_rest - probe.t, Scheme::Yoshida4);
    let off = ((rebuilt.bodies[0].x - rebuilt.bodies[1].x)
        - (probe.bodies[0].x - probe.bodies[1].x))
        .norm();
    let off_v = ((rebuilt.bodies[0].v - rebuilt.bodies[1].v)
        - (probe.bodies[0].v - probe.bodies[1].v))
        .norm();
    println!("rebuilt relative velocity off by {off_v:.1e}");
    assert!(off_v < 5e-3, "{off_v}");
    println!("rebuilt relative orbit off by {off:.1e}");
    assert!(off < 2e-3, "{off}");
}

/// The boost and the light-speed delay together: a pair with the extrapolated field, moving at 0.8 c, still
/// runs slow by exactly γ (the delay acts in the rest frame, where c is the same).
#[test]
fn boost_works_with_the_light_speed_field() {
    let c = 10.0;
    let params = Params::newtonian(1.0, c).with_propagation(Propagation::Extrapolated);
    let mut sys = System::new(params, pair(c).bodies);
    let v = Vec3::new(0.0, 0.0, 0.8 * c);
    let gamma = 1.0 / (1.0f64 - 0.64).sqrt();
    let mut place = Placement::new(
        &sys,
        v,
        0.0,
        Vec3::ZERO,
        2.0 * PI / 2000.0,
        Scheme::Yoshida4,
    )
    .unwrap();
    let a = place.bodies_at(&mut sys, 5.0).unwrap();
    let b = place.bodies_at(&mut sys, 5.0 + gamma * 2.0 * PI).unwrap();
    // Not exactly periodic (the pair shrinks by ~1e-5 per orbit at v/c = 0.05), so a looser bound.
    let dx = (b[0].x - a[0].x - v * (gamma * 2.0 * PI)).norm();
    println!("extrapolated pair at 0.8 c: after γP off by {dx:.1e}");
    assert!(dx < 1e-3, "{dx}");
}

/// A body circling at 0.881 c in a frame that moves at 0.9999 c: the global time of its worldline runs at a rate
/// between 1 - 0.881 and 1 + 0.881 (times γ), and Newton steps from the solver's start bounce between two points
/// for all their 100 steps. The crossing was off by 44 (global time, over an orbit's 504) before; its event must
/// lie at the global time asked for.
#[test]
fn a_fast_circling_body_is_found_when_newton_bounces() {
    let (w, phase) = (0.8813286985054375, 6.09915939451457);
    let at = |t: f64| {
        let (s, c) = (w * t + phase).sin_cos();
        Body::new(1.0, Vec3::new(c, s, 0.0), Vec3::new(-s * w, c * w, 0.0))
    };
    let mut sys = System::new(Params::newtonian(1.0, 1.0), vec![at(0.0)]);
    let v = Vec3::new(0.9999, 0.0, 0.0);
    let mut place = Placement::new(&sys, v, 0.0, Vec3::ZERO, 0.1, Scheme::Yoshida4).unwrap();
    let samples = 142;
    for k in 1..=samples {
        sys.t = 2.0 * PI / w * k as f64 / 64.0;
        sys.bodies[0] = at(sys.t);
        assert!(place.record(&sys));
    }
    let first = place.to_global(0.0, at(0.0).x).0;
    let last = place.to_global(sys.t, sys.bodies[0].x).0;
    let t = first + (last - first) * 0.576168673020744;
    let (s, x, _) = place.rest_state(0, t).unwrap();
    let miss = place.to_global(s, x).0 - t;
    assert!(miss.abs() < 1e-12 * last, "off by {miss:e} at {t}");
}
