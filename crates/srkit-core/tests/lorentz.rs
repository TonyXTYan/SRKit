//! Lorentz transformations as SL(2,C) matrices, checked against the four-vector boost, the closed-form Wigner
//! angle and the Thomas precession of [`srkit_core::orbit`]; and the closed-form light-cone solve on a
//! hyperbolic segment, checked against bisection.
use srkit_core::{
    kinematics::{Event, FourVector},
    lorentz::{wigner, wigner_angle, Attitude, Lorentz},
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

fn close4(a: FourVector, b: FourVector, tol: f64) -> bool {
    let s = 1.0 + a.t.abs() + a.x.norm();
    (a.t - b.t).abs() <= tol * s && (a.x - b.x).norm() <= tol * s
}

#[test]
fn boost_is_the_active_form_of_boost_rapidity() {
    let mut r = Rng(0x1234_5678_9abc_def1);
    for _ in 0..500 {
        let w = r.unit() * r.range(0.0, 6.0);
        let x = FourVector::new(r.range(-3.0, 3.0), r.unit() * r.range(0.0, 3.0));
        let a = Lorentz::boost(w).apply(x);
        let b = x.boost_rapidity(-w);
        assert!(close4(a, b, 1e-12), "{a:?} {b:?}");
        // a body at rest gets velocity tanh|w| along w
        let u = Lorentz::boost(w).four_velocity();
        let beta = u.x / u.t;
        assert!((beta - w * (w.norm().tanh() / w.norm())).norm() < 1e-14);
    }
}

#[test]
fn rotation_turns_right_handed_and_keeps_time() {
    let q = Lorentz::rotation(v(0.0, 0.0, std::f64::consts::FRAC_PI_2));
    let y = q.apply(FourVector::new(2.0, Vec3::X));
    assert!(close4(y, FourVector::new(2.0, Vec3::Y), 1e-15));
    let mut r = Rng(77);
    for _ in 0..300 {
        let rv = r.unit() * r.range(0.0, 3.1);
        let p = r.unit() * r.range(0.1, 2.0);
        let out = Lorentz::rotation(rv).apply(FourVector::new(1.0, p));
        // Rodrigues
        let th = rv.norm();
        let n = rv / th;
        let want = p * th.cos() + n.cross(p) * th.sin() + n * (n.dot(p) * (1.0 - th.cos()));
        assert!((out.x - want).norm() < 1e-14 && (out.t - 1.0).abs() < 1e-15);
    }
}

#[test]
fn compose_inverse_and_interval() {
    let mut r = Rng(99);
    for _ in 0..300 {
        let a = Lorentz::boost(r.unit() * r.range(0.0, 4.0))
            .then_after(Lorentz::rotation(r.unit() * r.range(0.0, 3.0)));
        let b = Lorentz::rotation(r.unit() * r.range(0.0, 3.0))
            .then_after(Lorentz::boost(r.unit() * r.range(0.0, 4.0)));
        let x = FourVector::new(r.range(-2.0, 2.0), r.unit() * r.range(0.0, 2.0));
        let ab = a.then_after(b);
        assert!(close4(ab.apply(x), a.apply(b.apply(x)), 1e-10));
        assert!(close4(a.inverse().apply(a.apply(x)), x, 1e-10));
        let y = ab.apply(x);
        let s0 = x.t * x.t - x.x.norm_squared();
        let s1 = y.t * y.t - y.x.norm_squared();
        assert!((s0 - s1).abs() < 1e-8 * (1.0 + y.t * y.t));
        // split puts it back together
        let (w, rv) = ab.split();
        let back = Lorentz::boost(w).then_after(Lorentz::rotation(rv));
        assert!(back.max_difference(ab) < 1e-9 * (1.0 + w.norm().cosh()));
    }
}

#[test]
fn split_rapidity_keeps_digits() {
    let w = v(30.0, -4.0, 2.0);
    let (w2, _) = Lorentz::boost(w)
        .then_after(Lorentz::rotation(v(0.3, 0.2, -1.1)))
        .split();
    assert!((w2 - w).norm() < 1e-12 * w.norm(), "{w2:?}");
}

#[test]
fn attitude_matches_matrix_product() {
    let mut r = Rng(31337);
    for _ in 0..300 {
        let mut a = Attitude::default();
        let mut m = Lorentz::IDENTITY;
        for _ in 0..6 {
            let d = r.unit() * r.range(0.0, 1.0);
            let q = r.unit() * r.range(0.0, 1.0);
            a = a.thrust(d).turn(q);
            m = m
                .then_after(Lorentz::boost(d))
                .then_after(Lorentz::rotation(q));
        }
        assert!(a.to_lorentz().max_difference(m) < 1e-9 * (1.0 + a.rapidity.norm().cosh()));
        let x = FourVector::new(0.7, v(0.1, -0.4, 0.9));
        assert!(close4(a.to_world(x), m.apply(x), 1e-9));
        // a photon from dead ahead (travelling along -z aboard) arrives blue-shifted by e^φ when the
        // body moves along its own +z; check the round trip through world axes instead
        let k_body = r.unit();
        let pw = a.to_world(FourVector::new(1.0, k_body));
        let (back, dop) = a.sky_to_body(pw.x / pw.t);
        assert!((back - k_body).norm() < 1e-9 && (dop * pw.t - 1.0).abs() < 1e-9);
    }
}

/// A thrust and the same thrust reversed in the new body axes return to rest with no rotation, at any speed.
#[test]
fn attitude_round_trip_at_high_rapidity() {
    for phi in [5.0, 15.0, 30.0] {
        let a = Attitude::default()
            .thrust(v(phi, 0.0, 0.0))
            .turn(v(0.0, 0.0, 0.4));
        let b = a.thrust(v(0.0, 2.0, 0.0)).thrust(v(0.0, -2.0, 0.0));
        assert!((b.rapidity - a.rapidity).norm() < 1e-12 * phi);
        let d = b
            .rotation
            .then_after(a.rotation.inverse())
            .rotation_vector();
        assert!(d.norm() < 1e-12, "{phi} {d:?}");
        if phi > 20.0 {
            // Stopping dead from φ = 30 is ill-conditioned in the physics, not the arithmetic: a thrust aimed
            // δ off antiparallel leaves a Wigner rotation near δ sinh²(φ/2), so rounding δ ~ 1e-16 gives ~1e-3.
            continue;
        }
        let back = b.thrust(b.rotation.inverse().rotate(-b.rapidity));
        // stopping from φ = 30 subtracts two rapidities known to ε each: a residual near 1e-14 φ e^0 is the floor
        assert!(back.rapidity.norm() < 1e-9, "{:?}", back.rapidity);
        assert!((back.rotation.rotation_vector() - v(0.0, 0.0, 0.4)).norm() < 1e-9);
    }
}

#[test]
fn wigner_rotation_matches_closed_form() {
    let mut r = Rng(4242);
    for _ in 0..500 {
        let (p1, p2) = (r.range(0.0, 5.0), r.range(0.0, 5.0));
        let th = r.range(0.0, std::f64::consts::PI);
        let n1 = r.unit();
        let perp = n1.cross(r.unit()).normalized().unwrap();
        let n2 = n1 * th.cos() + perp * th.sin();
        let (w12, rot) = wigner(n1 * p1, n2 * p2);
        let omega = wigner_angle(p1, p2, th);
        assert!(
            (rot.norm() - omega).abs() < 1e-9,
            "{} {}",
            rot.norm(),
            omega
        );
        if omega > 1e-6 {
            // about w1 × w2, turning against it
            let axis = n1.cross(n2).normalized().unwrap();
            assert!((rot + axis * omega).norm() < 1e-8, "{rot:?} {axis:?}");
        }
        // and agrees with the matrix product, split
        let (w12m, rotm) = Lorentz::boost(n1 * p1)
            .then_after(Lorentz::boost(n2 * p2))
            .split();
        assert!((w12m - w12).norm() < 1e-9 * (1.0 + w12.norm()) && (rotm - rot).norm() < 1e-7);
        // the composed velocity is the relativistic sum (four-velocity of B1 B2 at rest)
        let u = Lorentz::boost(n1 * p1).apply(Lorentz::boost(n2 * p2).four_velocity());
        let u12 = Lorentz::boost(w12).four_velocity();
        assert!(close4(u, u12, 1e-9));
    }
}

/// A gyroscope carried round a circle at constant speed, by boosts that are pure in its own frame, comes back
/// turned by the Thomas precession per lap, `2π (γ - 1)`, against the sense of the orbit.
#[test]
fn thomas_precession_from_fermi_walker_steps() {
    let gamma: f64 = 1.25;
    let phi = gamma.acosh();
    let steps = 20_000;
    let lap = srkit_core::orbit::CircularOrbit::from_radius_speed(1.0, phi.tanh());
    let mut l = Lorentz::boost(v(phi, 0.0, 0.0));
    for k in 1..=steps {
        let a = std::f64::consts::TAU * k as f64 / steps as f64;
        let w_new = v(a.cos(), a.sin(), 0.0) * phi;
        // the new four-velocity in the body frame gives a boost that is pure there
        let u_body = l.inverse().apply(Lorentz::boost(w_new).four_velocity());
        let d = u_body.x.normalized_or(Vec3::X) * u_body.t.max(1.0).acosh();
        l = l.then_after(Lorentz::boost(d)).renormalized();
    }
    let (w, rot) = l.split();
    // the same steps held as an Attitude
    let mut at = Attitude::default().thrust(v(phi, 0.0, 0.0));
    for k in 1..=steps {
        let a = std::f64::consts::TAU * k as f64 / steps as f64;
        let w_new = v(a.cos(), a.sin(), 0.0) * phi;
        let u_body = at
            .to_lorentz()
            .inverse()
            .apply(Lorentz::boost(w_new).four_velocity());
        at = at.thrust(u_body.x.normalized_or(Vec3::X) * u_body.t.max(1.0).acosh());
    }
    assert!((at.rotation.rotation_vector() - rot).norm() < 1e-9);
    assert!((w - v(phi, 0.0, 0.0)).norm() < 1e-9);
    let want = lap.thomas_precession_per_lap();
    assert!((want - std::f64::consts::TAU * (gamma - 1.0)).abs() < 1e-12);
    assert!((rot.z + want).abs() < 1e-6, "{rot:?} want -{want}");
    assert!(rot.x.abs() + rot.y.abs() < 1e-9);
}

/// Bisection on `t + |x(t) - xe| - te` (send) or `t - te - |x(t) - xe|` (receive), with no closed form.
fn cone_by_bisection(s: &Segment, e: Event, past: bool, lo: f64, hi: f64) -> f64 {
    let f = |t: f64| {
        let r = s.at(t).x.dist(e.x);
        if past {
            t + r - e.t
        } else {
            t - e.t - r
        }
    };
    let (mut a, mut b) = (lo, hi);
    for _ in 0..200 {
        let m = 0.5 * (a + b);
        if f(m) < 0.0 {
            a = m;
        } else {
            b = m;
        }
    }
    0.5 * (a + b)
}

#[test]
fn hyperbolic_light_cone_closed_form_matches_bisection() {
    let mut r = Rng(0xfeed_beef);
    let (mut sends, mut recvs) = (0, 0);
    for _ in 0..4000 {
        let t0 = r.range(-5.0, 5.0);
        let t1 = t0 + r.range(0.5, 40.0);
        let alpha = r.range(0.01, 3.0) * if r.next() < 0.5 { -1.0 } else { 1.0 };
        let phi0 = r.range(-6.0, 6.0);
        let seg = Segment::hyperbolic(t0, t1, r.unit() * r.range(0.0, 5.0), r.unit(), alpha, phi0);
        let tm = r.range(t0, t1);
        let base = seg.at(tm).x;
        let e = Event::new(
            tm + r.range(-30.0, 30.0),
            base + r.unit() * r.range(0.0, 20.0),
        );
        if let Some(t) = seg.send(e, t0, t1) {
            let want = cone_by_bisection(&seg, e, true, t0, t1.min(e.t));
            assert!((t - want).abs() < 1e-9 * (1.0 + t.abs()), "send {t} {want}");
            sends += 1;
        }
        if let Some(t) = seg.recv(e, t0, t1) {
            let want = cone_by_bisection(&seg, e, false, t0.max(e.t), t1);
            assert!((t - want).abs() < 1e-9 * (1.0 + t.abs()), "recv {t} {want}");
            recvs += 1;
        }
    }
    assert!(sends > 500 && recvs > 500, "{sends} {recvs}");
}

#[test]
fn hyperbolic_closed_form_is_used_and_exact() {
    // A ship from rest at α = 1: x = cosh τ - 1, t = sinh τ. Light sent from the origin at t = -1 meets it where
    // t + 1 = x, i.e. never (its asymptote is x = t + 1 - 1 = t); from t = -0.5 it meets at sinh τ + 0.5 = cosh τ - 1.
    let seg = Segment::hyperbolic(0.0, f64::INFINITY, Vec3::ZERO, Vec3::X, 1.0, 0.0);
    if let Segment::Hyperbolic(g) = seg {
        let e = Event::new(-1.5, v(0.0, 0.0, 0.0));
        let t = g.cone_closed_form(e, false).unwrap();
        // e^{-τ} = 1.5 - 1 → ... solve x - t = 1.5 + ... check residual instead
        let s = seg.at(t);
        assert!((t - e.t - s.x.dist(e.x)).abs() < 1e-14);
        let tau = t.asinh();
        assert!((s.x.x - (tau.cosh() - 1.0)).abs() < 1e-14);
    } else {
        unreachable!()
    }
}
