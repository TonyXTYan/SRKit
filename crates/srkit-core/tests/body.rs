//! Rigid bodies: positions checked against the Lorentz boost and the hyperbolic segment, retarded events
//! against bisection on the worldline, Born rigidity against the boost to the body's frame.
use srkit_core::{
    body::{doppler_denominator, Motion, RigidBody},
    kinematics::{Event, FourVector},
    lorentz::Quat,
    segment::Segment,
    Vec3,
};

fn v(x: f64, y: f64, z: f64) -> Vec3 {
    Vec3::new(x, y, z)
}

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> f64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as f64 / (1u64 << 53) as f64
    }
    fn range(&mut self, a: f64, b: f64) -> f64 {
        a + (b - a) * self.next()
    }
    fn unit(&mut self) -> Vec3 {
        let z = 2.0 * self.next() - 1.0;
        let a = std::f64::consts::TAU * self.next();
        let r = (1.0 - z * z).sqrt();
        v(r * a.cos(), r * a.sin(), z)
    }
}

/// Bisection on g(t) = e.t - t - |e.x - x(t)| over the point's worldline.
fn retarded_by_bisection(b: &RigidBody, xi: Vec3, e: Event) -> f64 {
    let g = |t: f64| e.t - t - e.x.dist(b.point_at(xi, t).unwrap().x);
    let (mut lo, mut hi) = (e.t - 1.0, e.t);
    while g(lo) < 0.0 {
        lo = e.t - 2.0 * (e.t - lo);
    }
    for _ in 0..200 {
        let m = 0.5 * (lo + hi);
        if g(m) > 0.0 {
            lo = m;
        } else {
            hi = m;
        }
    }
    0.5 * (lo + hi)
}

#[test]
fn inertial_points_are_at_rest_in_the_body_frame() {
    let mut r = Rng(5);
    for _ in 0..200 {
        let w = r.unit() * r.range(0.0, 4.0);
        let rot = Quat::from_rotation_vector(r.unit() * r.range(0.0, 3.0));
        let (t0, x0) = (r.range(-5.0, 5.0), r.unit() * 3.0);
        let b = RigidBody::inertial(t0, x0, w, rot);
        let xi = r.unit() * r.range(0.0, 4.0);
        for t in [t0 - 7.0, t0, t0 + 3.5] {
            let p = b.point_at(xi, t).unwrap();
            let rest = FourVector::new(p.t - t0, p.x - x0).boost_rapidity(w);
            let s = 1.0 + w.norm().cosh() * 10.0;
            assert!((rest.x - rot.rotate(xi)).norm() < 1e-13 * s, "{rest:?}");
            assert!((rest.t - p.tau).abs() < 1e-13 * s);
        }
    }
}

#[test]
fn inertial_seen_is_on_the_past_cone() {
    let mut r = Rng(6);
    for _ in 0..500 {
        let w = r.unit() * r.range(0.0, 3.0);
        let b = RigidBody::inertial(0.0, Vec3::ZERO, w, Quat::from_rotation_vector(r.unit()));
        let xi = r.unit() * r.range(0.0, 2.0);
        let e = Event::new(r.range(-10.0, 10.0), r.unit() * r.range(0.0, 20.0));
        let s = b.seen(xi, e).unwrap();
        let want = retarded_by_bisection(&b, xi, e);
        assert!(
            (s.at.t - want).abs() < 1e-11 * (1.0 + want.abs()),
            "{} {want}",
            s.at.t
        );
        // Doppler from the photon four-momentum boosted into the point's frame
        let p = FourVector::new(1.0, s.k).boost_rapidity(s.at.w);
        assert!((s.doppler - 1.0 / p.t).abs() < 1e-12 * s.doppler);
    }
}

#[test]
fn born_points_are_hyperbolas_with_acceleration_one_over_rho() {
    let rot = Quat::from_rotation_vector(v(0.2, -0.5, 0.3));
    let b =
        RigidBody::born_from_rest(1.0, v(1.0, 2.0, 3.0), Vec3::X, 0.5, f64::INFINITY, rot).unwrap();
    let Motion::Born { pivot, n, .. } = b.motion else {
        unreachable!()
    };
    for xi in [Vec3::ZERO, v(0.7, 0.2, 0.0), v(-1.5, 0.0, 1.0)] {
        let r = rot.rotate(xi);
        let rho = 2.0 + r.dot(n);
        let start = pivot.x + n * rho + (r - n * r.dot(n));
        let seg = Segment::hyperbolic(1.0, f64::INFINITY, start, n, 1.0 / rho, 0.0);
        for t in [0.0, 1.0, 2.5, 9.0, 40.0] {
            let p = b.point_at(xi, t).unwrap();
            let want = if t <= 1.0 { start } else { seg.at(t).x };
            assert!((p.x - want).norm() < 1e-12 * (1.0 + t), "{xi:?} {t}");
        }
    }
}

/// Events of two points at the same shared rapidity q are simultaneous in the frame of rapidity q, and their
/// distance there is the rest-frame distance: Born rigidity.
#[test]
fn born_keeps_its_length_in_its_own_frame() {
    let b = RigidBody::born_from_rest(0.0, Vec3::ZERO, Vec3::X, 1.0, 3.0, Quat::IDENTITY).unwrap();
    let Motion::Born { pivot, .. } = b.motion else {
        unreachable!()
    };
    let (a, c) = (v(-0.4, 0.0, 0.0), v(0.9, 0.3, 0.0));
    for q in [0.5f64, 1.7, 2.9] {
        // the event at shared rapidity q on each point: t = P.t + ρ sinh q
        let ta = pivot.t + 0.6 * q.sinh();
        let tc = pivot.t + 1.9 * q.sinh();
        let (pa, pc) = (b.point_at(a, ta).unwrap(), b.point_at(c, tc).unwrap());
        let d = FourVector::new(pc.t - pa.t, pc.x - pa.x).boost_rapidity(v(q, 0.0, 0.0));
        assert!(d.t.abs() < 1e-13 * q.cosh());
        assert!((d.x - (c - a)).norm() < 1e-13 * q.cosh(), "{d:?}");
        // and the clocks: ρ q on each
        assert!((pa.tau - 0.6 * q).abs() < 1e-14 && (pc.tau - 1.9 * q).abs() < 1e-14);
    }
}

#[test]
fn born_seen_matches_bisection_on_all_three_pieces() {
    let mut r = Rng(7);
    let (mut pieces, mut n) = ([0usize; 3], 0);
    for _ in 0..3000 {
        let rot = Quat::from_rotation_vector(r.unit() * r.range(0.0, 3.0));
        let alpha = r.range(0.05, 2.0);
        let phi_end = r.range(0.2, 4.0);
        let b = RigidBody::born_from_rest(0.0, Vec3::ZERO, r.unit(), alpha, phi_end, rot).unwrap();
        let xi = r.unit() * r.range(0.0, 0.8 / alpha);
        let e = Event::new(r.range(-5.0, 40.0), r.unit() * r.range(0.0, 30.0));
        let Some(s) = b.seen(xi, e) else { continue };
        let want = retarded_by_bisection(&b, xi, e);
        assert!(
            (s.at.t - want).abs() < 1e-9 * (1.0 + want.abs()),
            "{} {want}",
            s.at.t
        );
        let q = s.at.w.norm();
        pieces[if q == 0.0 {
            0
        } else if (q - phi_end).abs() < 1e-15 {
            2
        } else {
            1
        }] += 1;
        n += 1;
    }
    assert!(pieces.iter().all(|&c| c > 200), "{pieces:?} of {n}");
}

#[test]
fn doppler_denominator_is_gamma_one_minus_beta_cos() {
    let mut r = Rng(8);
    for _ in 0..500 {
        let w = r.unit() * r.range(0.0, 5.0);
        let k = r.unit();
        let phi = w.norm();
        let naive = phi.cosh() - phi.sinh() * (w / phi).dot(k);
        assert!((doppler_denominator(w, k) - naive).abs() < 1e-12 * phi.cosh());
    }
    // dead ahead at φ = 30: e^-30, which the naive form rounds to 0
    assert!((doppler_denominator(v(30.0, 0.0, 0.0), Vec3::X) / (-30f64).exp() - 1.0).abs() < 1e-14);
}
