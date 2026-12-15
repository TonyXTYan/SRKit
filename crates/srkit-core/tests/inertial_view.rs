//! `InertialView` (prepared, for many points) against `RigidBody::seen` (one point at a time).
use srkit_core::body::{InertialView, RigidBody, Sight};
use srkit_core::lorentz::Quat;
use srkit_core::{Event, Vec3};

const EPS: f64 = f64::EPSILON;

fn offsets() -> Vec<Vec3> {
    let mut v = vec![Vec3::ZERO];
    let mut s = 0x9e3779b97f4a7c15u64;
    let mut next = || {
        s ^= s << 13;
        s ^= s >> 7;
        s ^= s << 17;
        (s >> 11) as f64 / (1u64 << 53) as f64 * 2.0 - 1.0
    };
    for _ in 0..300 {
        v.push(Vec3::new(next() * 20.0, next() * 20.0, next() * 20.0));
    }
    v
}

fn bodies(phi: f64) -> Vec<RigidBody> {
    let dirs = [
        Vec3::new(-1.0, 0.2, 0.0),
        Vec3::new(0.3, -0.4, 0.86),
        Vec3::new(1.0, 0.0, 0.0),
    ];
    let rot = Quat::from_rotation_vector(Vec3::new(0.19, 0.37, 0.56));
    dirs.iter()
        .map(|d| {
            let w = d.normalized().unwrap() * phi;
            RigidBody::inertial(-3.0, Vec3::new(400.0, 30.0, -12.0), w, rot)
        })
        .collect()
}

fn events() -> Vec<Event> {
    vec![
        Event::new(1500.0, Vec3::ZERO),
        Event::new(0.0, Vec3::new(5.0, -3.0, 2.0)),
        Event::new(-200.0, Vec3::new(390.0, 25.0, -10.0)),
        Event::new(1e5, Vec3::new(-7e3, 2e2, 1e3)),
    ]
}

/// Largest misfit between two sights, each part relative to the size of what it is made from.
///
/// `RigidBody::seen` works `1 - v²` out from `v`, which carries a relative error of about `γ² ε`, and the
/// light-cone meeting of a body coming at the observer is `∝ 1/(1 - v²)`: its own error grows as `γ²`. (At
/// `φ = 5`, `γ² = 5.5e3`: checked against 50-digit mpmath, `seen` is 4000 ulps out and `InertialView` 0.5.)
/// So the allowance is `γ²` wide here, and `on_the_light_cone` checks `InertialView` on its own, tightly.
fn misfit(a: &Sight, b: &Sight, e: Event) -> f64 {
    let lag = (e.t - a.at.t).abs() + e.t.abs();
    let g = a.at.w.norm().cosh();
    let size = (lag + e.x.norm() + a.at.x.norm()) * g * g;
    let mut m: f64 = 0.0;
    m = m.max((a.at.t - b.at.t).abs() / size);
    m = m.max((a.at.x - b.at.x).norm() / size);
    m = m.max((a.at.tau - b.at.tau).abs() / (size * (1.0 + a.at.w.norm().cosh())));
    // k comes from a difference of positions: its error is the position error over the distance
    let dist = (e.x - a.at.x).norm();
    m = m.max((a.k - b.k).norm() * dist / size);
    m = m.max((a.doppler - b.doppler).abs() / a.doppler * dist / size / (1.0 + a.at.w.norm()));
    m / EPS
}

#[test]
fn agrees_with_seen() {
    let xs = offsets();
    let mut worst: f64 = 0.0;
    for phi in [0.0, 1e-9, 1e-3, 0.1, 0.9, 2.0, 5.0, 9.0] {
        for body in bodies(phi) {
            let view = InertialView::new(&body).unwrap();
            for e in events() {
                for &xi in &xs {
                    let a = body.seen(xi, e).unwrap();
                    let b = view.seen(xi, e);
                    let m = misfit(&a, &b, e);
                    assert!(
                        m < 64.0,
                        "phi {phi} xi {xi:?} e {e:?}: {m} eps\n{a:?}\n{b:?}"
                    );
                    worst = worst.max(m);
                }
            }
        }
    }
    println!("worst misfit {worst:.2} eps");
}

#[test]
fn on_the_light_cone() {
    // at every rapidity, including past phi ~ 19 where the unprepared path rounds 1 - v² to 0
    let xs = offsets();
    for phi in [0.0, 1e-9, 0.1, 2.0, 5.0, 9.0, 12.0, 19.0, 25.0, 300.0] {
        for body in bodies(phi) {
            let view = InertialView::new(&body).unwrap();
            for e in events() {
                for &xi in &xs {
                    let s = view.seen(xi, e);
                    let lag = e.t - s.at.t;
                    let dist = (e.x - s.at.x).norm();
                    assert!(lag >= 0.0, "future, phi {phi}");
                    let size = lag + e.t.abs() + e.x.norm() + s.at.x.norm();
                    assert!(
                        (lag - dist).abs() <= 64.0 * EPS * size,
                        "off cone, phi {phi}: {lag} {dist}"
                    );
                    assert!((s.k.norm() - 1.0).abs() < 4.0 * EPS);
                    // the Doppler factor from its other form, 1/(γ(1 - β·k)), where that has no cancellation
                    let w = s.at.w;
                    let beta = w * (w.norm().tanh() / w.norm());
                    let bk = beta.dot(s.k);
                    if bk < 0.5 {
                        let d = 1.0 / (w.norm().cosh() * (1.0 - bk));
                        assert!(
                            (d - s.doppler).abs() <= 1e-12 * d,
                            "doppler phi {phi}: {d} {}",
                            s.doppler
                        );
                    }
                }
            }
        }
    }
}

#[test]
fn many_matches_one_at_a_time() {
    let xs = offsets();
    let body = bodies(1.3)[1];
    let view = InertialView::new(&body).unwrap();
    let e = events()[0];
    let mut out = vec![view.seen(Vec3::ZERO, e); xs.len()];
    view.seen_many(&xs, e, &mut out);
    for (x, o) in xs.iter().zip(&out) {
        assert_eq!(*o, view.seen(*x, e));
    }
    let born =
        RigidBody::born_from_rest(0.0, Vec3::ZERO, Vec3::X, 1.0, 1.0, Quat::IDENTITY).unwrap();
    assert!(InertialView::new(&born).is_none());
    let too_fast = RigidBody::inertial(0.0, Vec3::ZERO, Vec3::new(360.0, 0.0, 0.0), Quat::IDENTITY);
    assert!(InertialView::new(&too_fast).is_none());
}
