//! `System::advance`: orbits that a fixed step cannot follow, against the exact two-body step and against references
//! integrated in double-double arithmetic by a different method.

use core::f64::consts::{PI, TAU};
use srkit_core::Vec3;
use srkit_gravity::kepler;
use srkit_gravity::nbody::{Body, Order, Params, Scheme, System};
use srkit_gravity::{Propagation, Unfinished};

const ALL: u64 = u64::MAX;

/// Total mass 1, `a = 1`, at periapsis, centre of mass at rest at the origin.
fn binary(params: Params, m1: f64, e: f64) -> System {
    let (m2, r) = (1.0 - m1, 1.0 - e);
    let x = Vec3::new(r, 0.0, 0.0);
    let v = Vec3::new(0.0, ((1.0 + e) / r).sqrt(), 0.0);
    System::new(
        params,
        vec![
            Body::new(m1, x * m2, v * m2),
            Body::new(m2, x * -m1, v * -m1),
        ],
    )
}
fn between(s: &System) -> (Vec3, Vec3) {
    let b = &s.bodies;
    (b[0].x - b[1].x, b[0].v - b[1].v)
}

/// Two bodies against the closed form, to `e = 0.99999`, for equal, unequal and massless partners.
#[test]
fn two_bodies_at_any_eccentricity() {
    // (e, orbits, bound, evaluations per orbit); measured errors are 3 to 10 times smaller
    let cases = [
        (0.2, 100.3, 1e-6, 220),
        (0.9, 30.3, 1e-8, 350),
        (0.999, 10.3, 1e-8, 450),
        (0.99999, 3.3, 1e-7, 800),
    ];
    for (e, orbits, bound, per_orbit) in cases {
        for m1 in [0.5, 0.97, 1.0] {
            for dir in [1.0, -1.0] {
                let mut s = binary(Params::newtonian(1.0, 1e3), m1, e);
                let (x, v) = between(&s);
                let dt = dir * TAU * orbits;
                let work = s.advance(dt, 1e-12, ALL).unwrap();
                let want = kepler::propagate(1.0, x, v, dt);
                let off = (between(&s).0 - want.x).norm();
                assert!(off < bound, "e {e}, m1 {m1}: {off:e}, {work:?}");
                assert!(
                    (work.evals as f64) < per_orbit as f64 * orbits,
                    "e {e}, m1 {m1}: {work:?}"
                );
                assert_eq!(s.t, dt);
            }
        }
    }
    // a fixed step with thirty times the work is out by more than the orbit at e = 0.9
    let mut s = binary(Params::newtonian(1.0, 1e3), 0.5, 0.9);
    let (x, v) = between(&s);
    let (dt, n) = (TAU * 30.3, 30 * 3000);
    s.run(dt / n as f64, n, Scheme::Yoshida4);
    let off = (between(&s).0 - kepler::propagate(1.0, x, v, dt).x).norm();
    println!("Yoshida 4, 9000 evaluations an orbit: {off:e}");
    assert!(off > 1e-7);
}

/// Burrau's three bodies of mass 3, 4 and 5, let go from the corners of a 3-4-5 triangle: dozens of close passes, down to
/// 0.01, until one is thrown out. References by midpoint extrapolation in double-double at a tolerance of 1e-24, which
/// agree with a run at 1e-22 to 1e-11 (GRKit's `bench/numerics`).
#[test]
fn three_bodies_let_go_from_a_triangle() {
    let mut s = System::new(
        Params::newtonian(1.0, 1e3),
        vec![
            Body::new(3.0, Vec3::new(1.0, 3.0, 0.0), Vec3::ZERO),
            Body::new(4.0, Vec3::new(-2.0, -1.0, 0.0), Vec3::ZERO),
            Body::new(5.0, Vec3::new(1.0, -1.0, 0.0), Vec3::ZERO),
        ],
    );
    let e0 = s.energy();
    let rows = [
        (
            20.0,
            1e-8,
            [
                [3.004292636696399, 0.5119252350246859],
                [-1.3886265375108955, -0.47047605025272216],
                [-0.6916743520091232, 0.06922569918736622],
            ],
        ),
        (
            60.0,
            2e-3,
            [
                [0.7438075001181361, 1.939947951095005],
                [0.26401033468627494, -0.731624394870026],
                [-0.6574927678199016, -0.5786692547609823],
            ],
        ),
    ];
    for (t, bound, want) in rows {
        let work = s.advance(t - s.t, 1e-13, ALL).unwrap();
        let off = s
            .bodies
            .iter()
            .zip(want)
            .map(|(b, w)| (b.x - Vec3::new(w[0], w[1], 0.0)).norm())
            .fold(0.0, f64::max);
        println!(
            "t = {t}: off {off:.1e}, energy {:.1e}, {work:?}",
            s.energy() / e0 - 1.0
        );
        assert!(off < bound, "t = {t}: {off:e}");
        assert!((s.energy() / e0 - 1.0).abs() < 1e-9);
        assert!(work.evals < 25_000);
    }
}

/// A 1PN pair against double-double references by an eighth-order Runge-Kutta method (agreeing with extrapolation to
/// 1e-12 or better), with `GM/(r c²)` near 0.01 at periapsis.
#[test]
fn one_pn_pairs() {
    // (e, orbits, c², position of body 0, position of body 1, bound); measured errors are a few times smaller
    let rows = [
        (
            0.2,
            300.0,
            100.0,
            [0.32583579321430567, 0.4519967727180007],
            [-0.7288721317062077, -0.06692391934343533],
            2e-6,
        ),
        (
            0.6,
            100.0,
            250.0,
            [0.42494893772122866, -0.46243378460966833],
            [-0.7461313610511516, 1.1683144780995602],
            1e-7,
        ),
        (
            0.9,
            30.0,
            1000.0,
            [-1.1173733314997896, -0.293257378272571],
            [2.7182480644712634, -0.42598701251998095],
            1e-7,
        ),
    ];
    for (e, orbits, c2, a, b, bound) in rows {
        let mut s = binary(Params::newtonian(1.0, f64::sqrt(c2)).with_1pn(), 0.7, e);
        let work = s.advance(TAU * (orbits + 0.3), 1e-12, ALL).unwrap();
        let off = (s.bodies[0].x - Vec3::new(a[0], a[1], 0.0))
            .norm()
            .max((s.bodies[1].x - Vec3::new(b[0], b[1], 0.0)).norm());
        println!("e = {e}: off {off:.1e}, {work:?}");
        assert!(off < bound, "e = {e}: {off:e}");
        assert!((work.evals as f64) < 1500.0 * orbits, "{work:?}");
    }
}

/// Test particles have no weight in the energy but slow the clock all the same: three on ellipses of `e = 0.5` to 0.99
/// round one star, each against the closed form; and one star alone, or massless bodies alone, move straight.
#[test]
fn massless_bodies() {
    let mut bodies = vec![Body::new(1.0, Vec3::ZERO, Vec3::ZERO)];
    for (e, a, turn) in [(0.5, 1.0, 0.0), (0.9, 1.7, 1.0), (0.99, 0.6, 2.5)] {
        let k = kepler::state_from_anomaly(1.0, a, e, 2.0);
        let (s, c) = f64::sin_cos(turn);
        let rot = |p: Vec3| Vec3::new(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
        bodies.push(Body::new(0.0, rot(k.x), rot(k.v)));
    }
    let start = bodies.clone();
    let mut s = System::new(Params::newtonian(1.0, 1e3), bodies);
    s.advance(20.0, 1e-12, ALL).unwrap();
    for (b, b0) in s.bodies.iter().zip(&start).skip(1) {
        let want = kepler::propagate(1.0, b0.x, b0.v, 20.0);
        let off = (b.x - want.x).norm();
        assert!(off < 1e-8, "{off:e}");
    }
    let mut free = System::new(
        Params::newtonian(1.0, 1.0),
        vec![Body::new(
            2.0,
            Vec3::new(1.0, 0.0, 0.0),
            Vec3::new(0.0, 0.5, 0.0),
        )],
    );
    assert_eq!(free.advance(4.0, 1e-10, ALL).unwrap().evals, 0);
    assert_eq!(free.bodies[0].x, Vec3::new(1.0, 2.0, 0.0));
}

/// A frame moving at 30 times the orbital speed and far from the origin costs only the rounding of the coordinates, and
/// frames of 1/60 of a time unit end on the same orbit as one long call.
#[test]
fn drifting_frame_and_short_calls() {
    let shift = Vec3::new(1e4, -3e3, 50.0);
    let boost = Vec3::new(30.0, 5.0, -2.0);
    let params = Params::newtonian(1.0, 1e3);
    let mut s = binary(params, 0.6, 0.95);
    let (x, v) = between(&s);
    for b in &mut s.bodies {
        b.x += shift;
        b.v += boost;
    }
    s.advance(PI * 5.0, 1e-12, ALL).unwrap();
    let want = kepler::propagate(1.0, x, v, PI * 5.0);
    assert!((between(&s).0 - want.x).norm() < 1e-8);
    let (xc, _) = s.centre_of_mass();
    assert!((xc - shift - boost * (PI * 5.0)).norm() < 1e-10);

    let mut s = binary(params, 0.6, 0.95);
    let mut evals = 0;
    for k in 1..=600 {
        evals += s.advance(k as f64 / 60.0 - s.t, 1e-11, ALL).unwrap().evals;
    }
    let off = (between(&s).0 - kepler::propagate(1.0, x, v, 10.0).x).norm();
    println!("600 frames: off {off:.1e}, {evals} evaluations");
    assert!(off < 1e-8, "{off:e}");
    assert!(evals < 600 * 40, "{evals}");
}

/// What stops it, and in what state.
#[test]
fn unfinished_runs_are_left_whole() {
    let mut s = binary(Params::newtonian(1.0, 1e3), 0.5, 0.9);
    let (x, v) = between(&s);
    assert_eq!(
        s.advance(f64::NAN, 1e-10, ALL).unwrap_err(),
        Unfinished::BadInput
    );
    assert_eq!(
        s.advance(1.0, f64::NAN, ALL).unwrap_err(),
        Unfinished::BadInput
    );
    assert_eq!(s.advance(0.0, 1e-10, ALL).unwrap().evals, 0);
    // out of budget part of the way: on the orbit, at the time it says; and the rest can be asked for again
    assert_eq!(
        s.advance(100.0, 1e-12, 1000).unwrap_err(),
        Unfinished::Budget
    );
    assert!(s.t > 10.0 && s.t < 90.0, "{}", s.t);
    assert!((between(&s).0 - kepler::propagate(1.0, x, v, s.t).x).norm() < 1e-9);
    s.advance(100.0 - s.t, 1e-12, ALL).unwrap();
    assert!((between(&s).0 - kepler::propagate(1.0, x, v, 100.0).x).norm() < 1e-8);
    // two bodies at one point
    let mut s = System::new(Params::newtonian(1.0, 1.0), vec![Body::new(1.0, x, v); 2]);
    assert_eq!(s.advance(1.0, 1e-10, ALL).unwrap_err(), Unfinished::Stuck);
    // a delayed field needs its history
    let delayed = Params::newtonian(1.0, 30.0).with_propagation(Propagation::Extrapolated);
    let mut s = binary(delayed, 0.5, 0.1);
    assert_eq!(s.advance(1.0, 1e-10, ALL).unwrap_err(), Unfinished::Delayed);
}

/// The work counted, which the budget is spent in: a substep takes one Newtonian force, and at 1PN three corrections too.
#[test]
fn every_force_evaluation_is_counted() {
    let evals = |order| {
        let bodies = vec![
            Body::new(1.0, Vec3::new(1.0, 0.0, 0.0), Vec3::new(0.0, 0.5, 0.0)),
            Body::new(1.0, Vec3::new(-1.0, 0.0, 0.0), Vec3::new(0.0, -0.5, 0.0)),
        ];
        // c so large that the corrections change no step
        let params = Params {
            order,
            ..Params::newtonian(1.0, 1e9)
        };
        let mut s = System::new(params, bodies);
        let work = s.advance(1.0, 1e-8, ALL).unwrap();
        (work.evals, work.steps)
    };
    let (newton, one_pn) = (evals(Order::Newtonian), evals(Order::OnePn));
    assert_eq!(newton.1, one_pn.1);
    // one more at the start of the call, Newtonian, to set the clock
    assert_eq!(4 * (newton.0 - 1) + 1, one_pn.0);
}
