//! `optics::Aberration`, the prepared form of `aberrate` for one observer and many sources, against `aberrate`
//! itself over the whole sky, along and against the motion, and from rest to rapidities past its fast limit.
use srkit_core::optics::{aberrate, deaberrate, Aberration, SeenDirection};
use srkit_core::Vec3;

fn uniform(count: usize, seed: u64) -> Vec<f64> {
    let mut state = seed;
    (0..count)
        .map(|_| {
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            (state >> 11) as f64 / (1u64 << 53) as f64
        })
        .collect()
}

/// Directions over the sky, with the hard ones added: exactly along and against the motion, a hair off each,
/// and unnormalised lengths from 1e-300 to 1e300.
fn sky(f: Vec3) -> Vec<Vec3> {
    let u = uniform(3 * 4000, 0x9E37_79B9_7F4A_7C15);
    let mut v: Vec<Vec3> = (0..4000)
        .map(|i| {
            let z = 2.0 * u[3 * i] - 1.0;
            let a = core::f64::consts::TAU * u[3 * i + 1];
            let r = (1.0 - z * z).sqrt();
            let len = 10f64.powf(600.0 * u[3 * i + 2] - 300.0);
            Vec3::new(r * a.cos(), r * a.sin(), z) * len
        })
        .collect();
    let side = f.perpendicular();
    for eps in [0.0, 1e-12, 1e-8, 1e-4, 1e-2] {
        v.push(f + side * eps);
        v.push(-f + side * eps);
    }
    v.push(side);
    v
}

/// How far apart two results are, in units of the rounding each is allowed: the Doppler factor relative to
/// itself, the direction absolutely, scaled by D (the sky behind the observer is magnified by 1/D, and the
/// input's own rounding with it) and by how near the source is to the line of motion.
///
/// `mag` is the Doppler factor of the map applied (`D` for `apply`, `1/D` for `unapply`): where it is below 1 the
/// map spreads the sky by `1/mag`, and spreads the rounding of its input with it.
///
/// `phi` widens the Doppler allowance: `aberrate` forms `exp(phi + 2 ln cos(theta/2))`, and the rounding of that
/// sum, `phi` ulps of 1, comes out as a relative error of about `phi eps` (at phi = 300 it is the one that is
/// off: 2.6e-14 against a 50-digit reference, where `Aberration` is within 1e-16).
fn misfit(a: SeenDirection, b: SeenDirection, n: Vec3, f: Vec3, mag: f64, phi: f64) -> f64 {
    let n = n / n.norm();
    // how near the line of motion: the rounding of n - f(n.f) is eps absolute, so eps/|n -+ f| relative
    let near = (n + f).norm().min((n - f).norm()).max(1e-300);
    let spread = (1.0 / mag).max(1.0);
    let dd =
        (a.doppler - b.doppler).abs() / b.doppler / (1.0 + 1.0 / near) / spread / (1.0 + phi / 4.0);
    let ddir = (a.dir - b.dir).norm() / spread;
    dd.max(ddir) / f64::EPSILON
}

#[test]
fn agrees_with_aberrate_everywhere() {
    let dirs = [
        Vec3::new(0.6, -0.4, 0.5),
        Vec3::X,
        Vec3::new(-1.0, 1e-9, 0.0),
    ];
    let mut worst = 0.0f64;
    for phi in [
        0.0, 1e-300, 1e-12, 1e-6, 0.1, 0.9, 1.0, 3.0, 8.0, 20.0, 50.0, 300.0, 600.0, 650.0, 2000.0,
    ] {
        for d in dirs {
            let f = d / d.norm();
            let w = f * phi;
            let ab = Aberration::new(w).unwrap();
            let fdir = if phi > 0.0 { f } else { Vec3::X };
            for n in sky(fdir) {
                let want = match aberrate(w, n) {
                    Ok(s) => s,
                    Err(e) => {
                        // past the fast limit the same call is made, so the same error comes back
                        assert_eq!(ab.apply(n), Err(e), "phi {phi} n {n:?}");
                        continue;
                    }
                };
                let got = ab.apply(n).unwrap();
                let m = misfit(got, want, n, fdir, want.doppler.min(got.doppler), phi);
                assert!(m < 64.0, "phi {phi} n {n:?}: {got:?} vs {want:?} ({m} eps)");
                worst = worst.max(m);
                // and the inverse
                let back = ab.unapply(want.dir).unwrap();
                let want_back = deaberrate(w, want.dir).unwrap();
                if want_back.doppler.is_finite() && back.doppler.is_finite() {
                    let m = misfit(
                        back,
                        want_back,
                        want.dir,
                        -fdir,
                        1.0 / want_back.doppler.max(back.doppler),
                        phi,
                    );
                    assert!(
                        m < 64.0,
                        "inverse phi {phi} n {n:?}: {back:?} vs {want_back:?}"
                    );
                }
            }
        }
    }
    eprintln!("worst misfit {worst:.1} eps");
}

#[test]
fn batch_matches_one_at_a_time_and_marks_bad_rows() {
    let ab = Aberration::new(Vec3::new(0.6, -0.4, 0.5)).unwrap();
    let mut dirs = sky(Vec3::X);
    dirs.push(Vec3::ZERO);
    dirs.push(Vec3::new(f64::NAN, 0.0, 1.0));
    let mut out = vec![
        SeenDirection {
            dir: Vec3::ZERO,
            doppler: 0.0
        };
        dirs.len()
    ];
    ab.apply_many(&dirs, &mut out);
    for (n, o) in dirs.iter().zip(&out) {
        match ab.apply(*n) {
            Ok(s) => assert_eq!(s, *o),
            Err(_) => assert!(o.doppler.is_nan() && o.dir.x.is_nan()),
        }
    }
    assert!(Aberration::new(Vec3::new(f64::INFINITY, 0.0, 0.0)).is_err());
}

#[test]
fn physical_checks() {
    // the seen direction is a unit vector, the inverse undoes the map, and a source ahead stays ahead
    let ab = Aberration::new(Vec3::new(0.0, 0.0, 2.5)).unwrap();
    for n in sky(Vec3::Z) {
        let s = ab.apply(n).unwrap();
        assert!((s.dir.norm() - 1.0).abs() < 4.0 * f64::EPSILON / s.doppler.min(1.0));
        // the seen ray traced back lands on the source, with the same Doppler factor
        let back = ab.unapply(s.dir).unwrap();
        let spread = 1.0 / s.doppler.min(1.0) / s.doppler.min(1.0);
        assert!((back.doppler / s.doppler - 1.0).abs() < 64.0 * f64::EPSILON * spread);
        assert!((back.dir - n / n.norm()).norm() < 64.0 * f64::EPSILON * spread);
    }
    let ahead = ab.apply(Vec3::Z).unwrap();
    assert_eq!(ahead.dir, Vec3::Z);
    assert!((ahead.doppler - 2.5f64.exp()).abs() <= 2.5f64.exp() * f64::EPSILON);
}
