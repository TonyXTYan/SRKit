//! Kepler's equation up to `e = 1 - 2^-53`, where Newton's method without a bracket runs away.
use srkit_core::kepler::eccentric_anomaly;

const GOLDEN: &str = include_str!("golden/kepler.txt");

#[test]
fn golden_kepler() {
    let mut worst = 0.0_f64;
    let mut rows = 0;
    for line in GOLDEN.lines() {
        let v: Vec<f64> = line.split(';').map(|x| x.parse().unwrap()).collect();
        let (m, e, want) = (v[0], v[1], v[2]);
        let got = eccentric_anomaly(m, e);
        // what one rounding of M + E moves the root by
        let slip = f64::EPSILON * (m.abs() + want.abs()) / (1.0 - e * want.cos());
        let off = (got - want).abs() / slip;
        assert!(off < 2.0, "M {m}, e {e}: {got} for {want}, {off} roundings");
        worst = worst.max(off);
        rows += 1;
    }
    println!("worst {worst:.2} roundings");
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
}
