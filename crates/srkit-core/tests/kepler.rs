//! Kepler's equation up to `e = 1 - 2^-53`, where a search runs away and a careless residual loses the digits.
use srkit_core::kepler::eccentric_anomaly;

const GOLDEN: &str = include_str!("golden/kepler.txt");

#[test]
fn golden_kepler() {
    let (mut worst, mut worst_rel) = (0.0_f64, 0.0_f64);
    let mut rows = 0;
    for line in GOLDEN.lines() {
        let v: Vec<f64> = line.split(';').map(|x| x.parse().unwrap()).collect();
        let (m, e, want) = (v[0], v[1], v[2]);
        let got = eccentric_anomaly(m, e);
        // within half a turn every digit is there, however long the ellipse
        if m.abs() <= std::f64::consts::PI && m != 0.0 {
            let rel = ((got - want) / want).abs();
            assert!(rel < 1e-15, "M {m}, e {e}: {got} for {want}, {rel:e}");
            worst_rel = worst_rel.max(rel);
        }
        // what one rounding of M + E moves the root by
        let slip = f64::EPSILON * (m.abs() + want.abs()) / (1.0 - e * want.cos());
        let off = (got - want).abs() / slip;
        assert!(off < 2.0, "M {m}, e {e}: {got} for {want}, {off} roundings");
        worst = worst.max(off);
        rows += 1;
    }
    println!("worst {worst:.2} roundings, {worst_rel:.1e} relative within half a turn");
    assert_eq!(rows, 286);
}

/// Over a sweep that reaches the last eccentricity below 1 and mean anomalies down to 1e-18: the root is within `e`
/// of `M`, solves the equation to rounding, is odd in `M`, and never falls as `M` rises.
#[test]
fn the_root_is_found_everywhere() {
    for i in 0..=160 {
        let e = (1.0 - 10f64.powf(-0.1 * i as f64)).min(1.0 - 0.5 * f64::EPSILON);
        let mut before = 0.0;
        for k in 0..=400 {
            let m = std::f64::consts::PI * 10f64.powf(-18.0 * (1.0 - k as f64 / 400.0));
            let big_e = eccentric_anomaly(m, e);
            assert!((big_e - m).abs() <= e, "M {m}, e {e}: {big_e}");
            let residual = big_e - e * big_e.sin() - m;
            assert!(
                residual.abs() <= 4.0 * f64::EPSILON * (m + big_e),
                "M {m}, e {e}: E {big_e} leaves {residual}"
            );
            assert_eq!(eccentric_anomaly(-m, e), -big_e);
            assert!(big_e >= before, "M {m}, e {e}: fell to {big_e}");
            before = big_e;
        }
    }
    assert!(eccentric_anomaly(f64::NAN, 0.5).is_nan());
    assert!(eccentric_anomaly(1.0, f64::NAN).is_nan());
    assert!(eccentric_anomaly(f64::INFINITY, 0.5).is_nan());
    assert!(eccentric_anomaly(1.0, 1.1).is_nan());
    assert!(eccentric_anomaly(1.0, -0.1).is_nan());
}

/// Whole turns of `M` are whole turns of `E`, and at a half or whole turn `E = M`.
#[test]
fn turns_carry_over() {
    use std::f64::consts::{PI, TAU};
    for e in [0.0, 0.3, 0.9, 0.9999] {
        assert_eq!(eccentric_anomaly(0.0, e), 0.0);
        assert!((eccentric_anomaly(PI, e) - PI).abs() < 1e-15);
        for k in [-40.0, -1.0, 1.0, 7.0, 1000.0] {
            for m in [-2.0, -0.4, 0.3, 1.0, 3.0] {
                let one = eccentric_anomaly(m, e);
                let many = eccentric_anomaly(m + k * TAU, e);
                let slip = 4.0 * f64::EPSILON * (k * TAU).abs() / (1.0 - e * one.cos());
                assert!(
                    (many - k * TAU - one).abs() < slip,
                    "M {m} + {k} turns, e {e}"
                );
            }
        }
    }
}

/// However many turns `M` holds, `E` is finite, within `e` of it, and at the right phase; on a circle `E = M`.
#[test]
fn any_number_of_turns() {
    for m in [9e8, 1.1e9, 1e12, 1e15, 1e17, 1e18, 1e22, 1e300, f64::MAX] {
        for m in [m, -m] {
            assert_eq!(eccentric_anomaly(m, 0.0), m);
            for e in [0.3, 0.9, 0.9999, 1.0] {
                let big_e = eccentric_anomaly(m, e);
                let ulp = f64::EPSILON * m.abs();
                assert!((big_e - m).abs() <= e + ulp, "M {m}, e {e}: {big_e}");
                if ulp < 1e-3 {
                    let left = (big_e - m) - e * big_e.sin();
                    assert!(left.abs() <= 2.0 * ulp, "M {m}, e {e}: leaves {left}");
                }
            }
        }
    }
}
