//! Cancellation regressions for the inverse velocity boost (dimensionless c = 1).
use srkit_core::{kinematics::relative_velocity, Vec3};

#[test]
fn identical_high_gamma_frames_have_exactly_zero_relative_velocity() {
    for b in [0.9999999999995, 0.9999999999999998] {
        for v in [Vec3::new(b, 0.0, 0.0), Vec3::new(0.6 * b, 0.8 * b, 0.0)] {
            assert_eq!(relative_velocity(v, v).unwrap(), Vec3::ZERO);
        }
    }
    assert!(relative_velocity(Vec3::X, Vec3::X).is_err());
    assert!(relative_velocity(Vec3::new(f64::NAN, 0.0, 0.0), Vec3::ZERO).is_err());
    assert!(relative_velocity(Vec3::new(0.8, 0.8, 0.0), Vec3::ZERO).is_err());
    assert!(relative_velocity(Vec3::ZERO, Vec3::new(0.8, 0.8, 0.0)).is_err());
}

#[test]
fn high_gamma_collinear_and_transverse_neighbours() {
    for b in [0.9999999999995_f64, 0.9999999999999998] {
        let v = Vec3::new(b, 0.0, 0.0);
        let dv = (1.0 - b) * (1.0 + b);
        for u in [
            f64::from_bits(b.to_bits() - 1),
            f64::from_bits(b.to_bits() + 1),
        ] {
            let d = u - b;
            let expected = d / (dv - b * d);
            let got = relative_velocity(v, Vec3::new(u, 0.0, 0.0)).unwrap();
            assert!((got.x - expected).abs() < 2e-14 && got.y == 0.0 && got.z == 0.0);
        }
        let transverse = relative_velocity(v, Vec3::new(b, dv.sqrt() / 2.0, 0.0)).unwrap();
        assert!(transverse.x.abs() < 1e-14 && (transverse.y - 0.5).abs() < 2e-14);
        // Rotate the near-co-moving configuration off the coordinate axis.
        // The stored components round independently, so the scale comparison
        // allows their O(eps / (1-b²)) uncertainty at the less extreme speed.
        if b < 0.9999999999999 {
            let r = Vec3::new(0.6 * b, 0.8 * b, 0.0);
            let w = r + Vec3::new(0.0, 0.0, dv.sqrt() / 2.0);
            let got = relative_velocity(r, w).unwrap();
            assert!(got.x.abs() < 1e-14 && got.y.abs() < 1e-14 && (got.z - 0.5).abs() < 2e-4);
        }
    }
}
