//! Every rule against something it does not share code with: closed forms worked out by hand, five-point
//! differences, exact moments of a normal distribution, and sampling.

use srkit_uncertain::{monte_carlo, through, Measured, NotACovariance, Uncertain, LIMIT};

type U1 = Uncertain<1>;
type U2 = Uncertain<2>;
type U3 = Uncertain<3>;

fn close(a: f64, b: f64, tol: f64) {
    assert!(
        (a - b).abs() <= tol * b.abs().max(1e-300),
        "{a:e} is not {b:e} to {tol:e}"
    );
}

const COV: [[f64; 3]; 3] = [
    [0.04, 0.012, -0.006],
    [0.012, 0.09, 0.02],
    [-0.006, 0.02, 0.01],
];

/// The point of the whole design: what cancels cancels exactly, whatever the correlations.
#[test]
fn shared_inputs_cancel_to_the_last_bit() {
    let [x, y, z] = U3::correlated([1.3, -2.7, 0.4], COV).unwrap();
    for q in [x, y, z, x * y, (x / z).sin(), (y * z).exp()] {
        assert_eq!(q - q, U3::exact(0.0));
        assert_eq!(q / q, U3::exact(1.0));
    }
    assert_eq!(x * y - y * x, U3::exact(0.0));
    // against two independent numbers with the same mean and spread
    let [a, b] = U2::independent([5.0, 5.0], [0.3, 0.3]);
    close((a - b).sigma(), 0.3 * 2f64.sqrt(), 1e-15);
    assert_eq!((a - a).sigma(), 0.0);
}

/// Σ_out = J Σ Jᵀ, with J written out by hand.
#[test]
fn covariance_out_is_j_sigma_jt() {
    let m = [1.3, -2.7, 0.4];
    let [x, y, z] = U3::correlated(m, COV).unwrap();
    for (a, row) in [x, y, z].iter().zip(COV) {
        for (b, want) in [x, y, z].iter().zip(row) {
            assert!((a.covariance(b) - want).abs() < 1e-16);
        }
    }
    let f = x * y + z.exp();
    let g = x / z - y * y;
    let jf = [m[1], m[0], m[2].exp()];
    let jg = [1.0 / m[2], -2.0 * m[1], -m[0] / (m[2] * m[2])];
    let sandwich = |a: [f64; 3], b: [f64; 3]| -> f64 {
        (0..3)
            .flat_map(|i| (0..3).map(move |j| (i, j)))
            .map(|(i, j)| a[i] * COV[i][j] * b[j])
            .sum()
    };
    close(f.sigma().powi(2), sandwich(jf, jf), 1e-14);
    close(g.sigma().powi(2), sandwich(jg, jg), 1e-14);
    close(f.covariance(&g), sandwich(jf, jg), 1e-14);
    close(
        f.correlation(&g),
        sandwich(jf, jg) / (sandwich(jf, jf) * sandwich(jg, jg)).sqrt(),
        1e-14,
    );
}

/// All the elementary functions: value, slope and curvature against five-point differences of the value alone.
#[test]
fn derivatives_match_differences() {
    type F = (&'static str, fn(U1) -> U1, f64);
    let list: &[F] = &[
        ("sqrt", |x| x.sqrt(), 1.7),
        ("cbrt", |x| x.cbrt(), -1.7),
        ("exp", |x| x.exp(), 0.7),
        ("exp_m1", |x| x.exp_m1(), 0.2),
        ("ln", |x| x.ln(), 1.7),
        ("ln_1p", |x| x.ln_1p(), 0.3),
        ("sin", |x| x.sin(), 0.9),
        ("cos", |x| x.cos(), 0.9),
        ("tan", |x| x.tan(), 0.6),
        ("asin", |x| x.asin(), 0.4),
        ("acos", |x| x.acos(), 0.4),
        ("atan", |x| x.atan(), 0.8),
        ("sinh", |x| x.sinh(), 1.1),
        ("cosh", |x| x.cosh(), 1.1),
        ("tanh", |x| x.tanh(), 0.8),
        ("asinh", |x| x.asinh(), 0.7),
        ("acosh", |x| x.acosh(), 1.9),
        ("atanh", |x| x.atanh(), 0.5),
        ("recip", |x| x.recip(), 1.3),
        ("powi", |x| x.powi(-3), 1.3),
        ("powi5", |x| x.powi(5), -1.3),
        ("powf", |x| x.powf(-2.5), 1.3),
        ("atan2", |x| (x * x).atan2(-x), 1.3),
        ("atan2, steep", |x| (3.0 * x * x).atan2(-x), 1.3),
        ("a sum of products", |x| (x * x + 2.0) / (3.0 - x) - x, 1.3),
    ];
    let s = 2f64.powi(-8); // the σ is the step, a power of two
    for &(name, f, x0) in list {
        let got = f(U1::source(x0, s, 0));
        let at = |x: f64| [f(U1::exact(x)).v];
        let want = through(|[x]| at(x), &[U1::source(x0, s, 0)]).out[0];
        assert_eq!(got.v, want.v, "{name}");
        assert!((got.d[0] / want.d[0] - 1.0).abs() < 2e-8, "{name} slope");
        assert!(
            (got.h[0][0] / want.h[0][0] - 1.0).abs() < 2e-6,
            "{name} curvature {} {}",
            got.h[0][0],
            want.h[0][0]
        );
    }
    // mixed second derivatives, of f = x eʸ: f_xy = eʸ, f_yy = x eʸ, f_xx = 0
    let [x, y] = U2::independent([1.5, 0.3], [1.0, 1.0]);
    let f = x * y.exp();
    let e = 0.3f64.exp();
    close(f.h[0][1], e, 1e-15);
    assert_eq!(f.h[0][1], f.h[1][0]);
    close(f.h[1][1], 1.5 * e, 1e-15);
    assert_eq!(f.h[0][0], 0.0);
}

/// Powers at zero, where 0·0⁻¹ would be NaN.
#[test]
fn small_powers_of_zero() {
    let x = U1::source(0.0, 2.0, 0);
    assert_eq!(x.powi(0), U1::exact(1.0));
    assert_eq!(x.powi(1), x);
    assert_eq!(x.powi(2).h[0][0], 8.0);
    assert_eq!(x.powi(3), U1::exact(0.0));
}

/// The second-order moments are exact for a quadratic: xy and x² have known means and variances.
#[test]
fn second_order_moments_are_exact_for_quadratics() {
    // var(xy) = μx²σy² + μy²σx² + σx²σy², independent
    let [x, y] = U2::independent([3.0, 5.0], [0.4, 0.7]);
    let p = x * y;
    close(
        p.sigma_second_order().powi(2),
        (3.0f64 * 0.7).powi(2) + (5.0f64 * 0.4).powi(2) + (0.4f64 * 0.7).powi(2),
        1e-15,
    );
    assert_eq!(p.bias(), 0.0);
    // x²: mean μ² + σ², variance 4μ²σ² + 2σ⁴
    let q = x * x;
    close(q.mean(), 9.0 + 0.16, 1e-15);
    close(
        q.sigma_second_order().powi(2),
        4.0 * 9.0 * 0.16 + 2.0 * 0.16f64.powi(2),
        1e-15,
    );
    // correlated: ⟨xy⟩ = μxμy + cov
    let [x, y] = U2::correlated([3.0, 5.0], [[0.16, 0.1], [0.1, 0.49]]).unwrap();
    close((x * y).mean(), 15.1, 1e-15);
}

/// A turning point has no linear spread at all, and says so.
#[test]
fn a_turning_point_is_flagged() {
    let x = U1::source(0.0, 0.1, 0);
    let y = x * x;
    assert_eq!(y.sigma(), 0.0);
    assert_eq!(y.nonlinearity(), f64::INFINITY);
    assert!(!y.is_linear());
    // the truth, for y = x²: mean σ², spread √2σ²
    close(y.mean(), 0.01, 1e-15);
    close(y.sigma_second_order(), 2f64.sqrt() * 0.01, 1e-15);
    assert!(U1::exact(2.0).is_linear());
    assert!(!U1::exact(-1.0).sqrt().is_linear());
}

/// √x near its edge: q = σ/(√8 x), so the flag comes up where the edge is σ/x = 1/(√8·0.1)⁻¹, about 3.5σ away.
#[test]
fn the_edge_of_a_square_root_is_flagged_at_three_and_a_half_sigma() {
    for x in [2.0, 3.4, 3.6, 10.0] {
        let y = U1::source(x, 1.0, 0).sqrt();
        close(y.nonlinearity(), 1.0 / (8f64.sqrt() * x), 1e-14);
        assert_eq!(y.is_linear(), x > 1.0 / (8f64.sqrt() * LIMIT));
    }
}

/// `through` sees what the point derivatives cannot: a third order, an edge within 2σ, and a product at zero.
#[test]
fn finite_steps_find_what_derivatives_miss() {
    // sin at 0 has no curvature there, but σ = 1 is not small against its period
    let x = U1::source(0.0, 1.0, 0);
    assert!(x.sin().is_linear());
    let t = through(|[x]: [f64; 1]| [x.sin()], &[x]);
    assert!(!t.is_linear(0) && t.higher[0] > 0.3);
    // g ξ + t ξ³/6: the second term's own spread is √(5/12) t, and σ² = g² + gt + 5t²/12
    let (g, c) = (2.0, 0.03);
    let t = through(|[x]| [g * x + c * x * x * x / 6.0], &[x]);
    close(t.higher[0], (5f64 / 12.0).sqrt() * c / g, 1e-10);
    close(t.out[0].sigma(), g, 1e-14);
    let mut buf = vec![0.0; 400_000];
    let m = monte_carlo(|[x]| g * x + c * x * x * x / 6.0, &[x], 3, &mut buf);
    close(m.sigma, g * (1.0 + c / (2.0 * g)), 4e-3);
    // an edge 1.5σ away
    let near = U1::source(1.5, 1.0, 0);
    let t = through(|[x]: [f64; 1]| [x.sqrt()], &[near]);
    assert!(t.out[0].sigma().is_nan() && !t.is_linear(0));
    // and is not hidden by a source that has no part in it, whichever comes first
    for k in 0..3 {
        let near = U3::source(1.5, 1.0, k);
        let t = through(|[x]: [f64; 1]| [x.sqrt()], &[near]);
        assert!(t.out[0].sigma().is_nan() && t.higher[0].is_nan() && !t.is_linear(0));
        assert!(t.out[0].nonlinearity().is_nan() && t.out[0].sigma_second_order().is_nan());
    }
    // xy at the origin: only the corner points see it
    let [x, y] = U2::independent([0.0, 0.0], [2.0, 3.0]);
    let t = through(|[x, y]| [x * y], &[x, y]);
    assert_eq!(t.out[0], x * y);
    close(t.out[0].sigma_second_order(), 6.0, 1e-15);
    // a function that is flat is known exactly
    let t = through(|_| [4.0], &[x, y]);
    assert!(t.is_linear(0) && t.out[0] == U2::exact(4.0));
}

/// Terms that vanish on every axis, or have no slope and no curvature, still count: each of these has d = (1, 0, …) and
/// H = 0. `(function, its true σ)`, the moments of a normal distribution being 1, 3, 15, 105.
#[test]
fn terms_that_mix_sources_are_not_missed() {
    let u3 = U3::independent([0.0; 3], [1.0; 3]);
    type F = fn([f64; 3]) -> [f64; 1];
    let cases: [(F, f64); 6] = [
        (|[x, y, _]| [x * (1.0 + y * y)], 6.0), // 1 + 2 + 3
        (|[x, y, _]| [x * (4.0 - x * x + 3.0 * y * y)], 40.0), // 16 + 15 + 27 − 24 + 24 − 18; Tᵢⱼⱼ = −6 + 6
        (|[x, y, z]| [x + x * y * z], 2.0),
        (
            |[x, y, z]| [x + x * y * z + x * z * z + y * x * x],
            2.0 + 2.0 + 3.0 + 3.0,
        ),
        (|[x, _, _]| [x + x * x * x * x], 1.0 + 96.0),
        (|[x, y, _]| [x + x * x * y * y], 1.0 + 8.0),
    ];
    let mut buf = vec![0.0; 400_000];
    for (i, (f, var)) in cases.into_iter().enumerate() {
        let t = through(f, &u3);
        let slope = t.out[0].sigma();
        assert!(t.out[0].is_linear(), "{i}: slope and curvature see nothing");
        assert!(!t.is_linear(0), "{i}: {t:?}");
        let m = monte_carlo(|x| f(x)[0], &u3, 5, &mut buf);
        close(m.sigma, var.sqrt(), 0.03);
        assert!(
            (var.sqrt() - slope).abs() <= t.higher[0] * slope * (1.0 + 1e-12),
            "{i}: {t:?}"
        );
    }
    // the values themselves: σ of each term beyond the first
    for (i, spread) in [
        (0, 3f64.sqrt()),
        (2, 1.0),
        (4, 96f64.sqrt()),
        (5, 8f64.sqrt()),
    ] {
        close(through(cases[i].0, &u3).higher[0], spread, 1e-14);
    }
    // small mixed terms pass, and a NaN in the corners alone does not
    assert!(through(|[x, y, z]| [x + 0.03 * (x * y * y + x * y * z)], &u3).is_linear(0));
    let gap = |[x, y, z]: [f64; 3]| [x + if x * y * z == 0.0 { 0.0 } else { f64::NAN }];
    assert!(!through(gap, &u3).is_linear(0));
}

/// A chain of black boxes is the black box of the chain, correlations and second order included.
#[test]
fn black_boxes_compose() {
    let [x, y] = U2::correlated([1.2, 0.5], [[1e-4, 4e-5], [4e-5, 9e-5]]).unwrap();
    let f = |[a, b]: [f64; 2]| [a * b, (a / b).sin()];
    let g = |[p, q]: [f64; 2]| [p.exp() - q * p];
    let whole = through(|v| g(f(v)), &[x, y]).out[0];
    let steps = through(g, &through(f, &[x, y]).out).out[0];
    let (p, q) = (x * y, (x / y).sin());
    let jets = p.exp() - q * p;
    for k in 0..2 {
        close(whole.d[k], jets.d[k], 1e-5);
        close(steps.d[k], jets.d[k], 1e-5);
        for j in 0..2 {
            close(whole.h[j][k], jets.h[j][k], 1e-2);
            close(steps.h[j][k], jets.h[j][k], 1e-2);
        }
    }
    // and what one box gives twice still cancels
    let t = through(|[a, b]| [a * b, b * a], &[x, y]);
    assert_eq!(t.out[0] - t.out[1], U2::exact(0.0));
}

/// The sampler: moments and percentiles of the normal distribution itself, and of a lognormal, which is skewed.
#[test]
fn monte_carlo_reproduces_known_distributions() {
    let n = 400_000;
    let mut buf = vec![0.0; n];
    let x = U1::source(10.0, 2.0, 0);
    let s = monte_carlo(|[x]| x, &[x], 7, &mut buf);
    let se = 2.0 / (n as f64).sqrt();
    assert!((s.mean - 10.0).abs() < 4.0 * se, "{s:?}");
    assert!((s.sigma - 2.0).abs() < 4.0 * se);
    assert!((s.low - 8.0).abs() < 6.0 * se && (s.high - 12.0).abs() < 6.0 * se);
    assert!((s.median - 10.0).abs() < 6.0 * se);
    assert_eq!((s.draws, s.outside), (n, 0));
    assert!(buf.windows(2).all(|w| w[0] <= w[1]));
    // P(|ξ| < 3) = 0.9973: the tails are there
    let tail = buf.iter().filter(|x| (**x - 10.0).abs() > 6.0).count() as f64 / n as f64;
    assert!((tail - 0.0027).abs() < 4e-4, "{tail}");

    let w = U1::source(0.0, 0.5, 0);
    let s = monte_carlo(|[x]: [f64; 1]| x.exp(), &[w], 7, &mut buf);
    close(s.mean, 0.125f64.exp(), 4e-3);
    close(s.sigma, 0.125f64.exp() * (0.25f64.exp() - 1.0).sqrt(), 1e-2);
    close(s.low, (-0.5f64).exp(), 6e-3);
    close(s.high, 0.5f64.exp(), 6e-3);

    // correlated inputs keep their covariance: var(x − y) = 1 + 1 − 2·0.9
    let [a, b] = U2::correlated([0.0, 0.0], [[1.0, 0.9], [0.9, 1.0]]).unwrap();
    let s = monte_carlo(|[a, b]| a - b, &[a, b], 7, &mut buf);
    close(s.sigma, 0.2f64.sqrt(), 8e-3);

    // draws outside the domain are counted, not hidden: P(ξ < −1) = 0.1587
    let e = U1::source(1.0, 1.0, 0);
    let s = monte_carlo(|[x]: [f64; 1]| x.sqrt(), &[e], 7, &mut buf);
    assert!((s.outside as f64 / n as f64 - 0.1587).abs() < 3e-3);
    let s = monte_carlo(|_| f64::NAN, &[e], 7, &mut buf[..10]);
    assert!(s.mean.is_nan() && s.sigma.is_nan() && s.median.is_nan() && s.outside == 10);
}

/// The same seed gives the same bits, on any machine: pinned.
#[test]
fn monte_carlo_is_deterministic() {
    let x = U1::source(0.0, 1.0, 0);
    let run = |seed| monte_carlo(|[x]| x, &[x], seed, &mut [0.0; 1000]);
    assert_eq!(run(1), run(1));
    assert_ne!(run(1).mean, run(2).mean);
    assert_eq!(
        run(1).mean.to_bits(),
        PINNED_MEAN,
        "{:#x}",
        run(1).mean.to_bits()
    );
}
const PINNED_MEAN: u64 = 0x3fb0_3802_593a_adea;

#[test]
fn covariances_are_checked() {
    let bad = Err(NotACovariance);
    // |correlation| > 1
    assert_eq!(U2::correlated([0.0; 2], [[1.0, 1.1], [1.1, 1.0]]), bad);
    assert_eq!(U2::correlated([0.0; 2], [[1.0, 0.1], [0.2, 1.0]]), bad);
    assert_eq!(U2::correlated([0.0; 2], [[-1.0, 0.0], [0.0, 1.0]]), bad);
    assert_eq!(U2::correlated([0.0; 2], [[f64::NAN, 0.0], [0.0, 1.0]]), bad);
    assert_eq!(
        U2::correlated([0.0; 2], [[1.0, f64::NAN], [f64::NAN, 1.0]]),
        bad
    );
    // an exact input cannot be correlated with anything
    assert_eq!(U2::correlated([0.0; 2], [[0.0, 0.1], [0.1, 1.0]]), bad);
    // pairwise fine, together impossible: eigenvalue 1 − 2·0.9 < 0
    let c = -0.9;
    let m = [[1.0, c, c], [c, 1.0, c], [c, c, 1.0]];
    assert_eq!(U3::correlated([0.0; 3], m), Err(NotACovariance));
    // a pair fully correlated, whose third partner treats them differently by 1e-6: eigenvalue −1e-6
    let m = [[1.0, 1.0, 1.0], [1.0, 1.0, 1.000001], [1.0, 1.000001, 1.0]];
    assert_eq!(U3::correlated([0.0; 3], m), Err(NotACovariance));
    let m = [[1.0, 1.0, 1.0], [1.0, 1.0, 0.999999], [1.0, 0.999999, 1.0]];
    assert_eq!(U3::correlated([0.0; 3], m), Err(NotACovariance));
    // an input that has no part in the others' correlation keeps its source to itself
    let m = [[1.0, 0.6, 0.0], [0.6, 1.0, 0.0], [0.0, 0.0, 4.0]];
    let [x, y, z] = U3::correlated([0.0; 3], m).unwrap();
    assert_eq!((x.d, z.d), ([1.0, 0.0, 0.0], [0.0, 0.0, 2.0]));
    close(y.d[1], 0.8, 1e-15);
    // two nearly equal inputs keep the little that sets them apart: 1 − ρ = 1e-11
    let c = 1.0 - 1e-11;
    let [x, y, z] =
        U3::correlated([0.0; 3], [[1.0, c, 0.5], [c, 1.0, 0.5], [0.5, 0.5, 1.0]]).unwrap();
    close((x - y).sigma(), 2e-11f64.sqrt(), 1e-4);
    close(x.correlation(&z), 0.5, 1e-14);
    // all of rank one
    let v = [0.3, -1.7, 40.0];
    let m = core::array::from_fn(|i| core::array::from_fn(|j| v[i] * v[j]));
    let [x, y, z] = U3::correlated([0.0; 3], m).unwrap();
    assert!((x / 0.3 + y / 1.7).sigma() < 1e-15 && (x / 0.3 - z / 40.0).sigma() < 1e-15);
    // fully correlated is allowed: y = 2x
    let [x, y] = U2::correlated([1.0, 2.0], [[0.01, 0.02], [0.02, 0.04]]).unwrap();
    assert!((y - 2.0 * x).sigma() < 1e-16);
    close(x.correlation(&y), 1.0, 1e-15);
    // the same at the 1e-40 and 1e40 of SI values
    let k = 1e-40;
    let m = [[k * k, 0.5 * k / k], [0.5 * k / k, 1.0 / (k * k)]];
    let [x, y] = U2::correlated([k, 1.0 / k], m).unwrap();
    close(x.correlation(&y), 0.5, 1e-14);
}

/// Every covariance that is one is taken, whatever its rank, and given back; one pushed below zero is not.
#[test]
fn covariances_of_any_rank() {
    let xi = Uncertain::<1>::source(0.0, 1.0, 0);
    let mut buf = vec![0.0; 20_000];
    monte_carlo(|[x]| x, &[xi], 9, &mut buf);
    // the sampler's draws, sorted, taken at a stride that is prime to their number: a cheap shuffle
    let mut at = 0;
    let mut next = || {
        at = (at + 7919) % 20_000;
        buf[at]
    };
    for trial in 0..2000 {
        let rank = 1 + trial % 4;
        let size: [f64; 4] = core::array::from_fn(|_| (3.0 * next()).exp());
        let f: [[f64; 4]; 4] = core::array::from_fn(|i| {
            core::array::from_fn(|k| if k < rank { size[i] * next() } else { 0.0 })
        });
        let m: [[f64; 4]; 4] = core::array::from_fn(|i| {
            core::array::from_fn(|j| (0..4).map(|k| f[i][k] * f[j][k]).sum())
        });
        let x = Uncertain::<4>::correlated([0.0; 4], m).expect("a covariance");
        for i in 0..4 {
            for j in 0..4 {
                let scale = (m[i][i] * m[j][j]).sqrt();
                assert!(
                    (x[i].covariance(&x[j]) - m[i][j]).abs() <= 1e-12 * scale,
                    "{m:?}"
                );
            }
        }
        // take 1e-5 of the mean variance off the correlation matrix's diagonal: with a zero eigenvalue it goes negative
        if rank < 4 {
            let mut less = m;
            for (i, row) in less.iter_mut().enumerate() {
                row[i] *= 1.0 - 1e-5;
            }
            assert_eq!(
                Uncertain::correlated([0.0; 4], less),
                Err(NotACovariance),
                "{m:?}"
            );
        }
    }
}

#[test]
fn tiny_and_huge_spreads_do_not_vanish() {
    let [x, y] = U2::independent([1e-200, 2e-200], [3e-202, 4e-202]);
    close((x + y).sigma(), 5e-202, 1e-15);
    let [x, y] = U2::independent([1e200, 2e200], [3e198, 4e198]);
    close((x + y).sigma(), 5e198, 1e-15);
}

#[test]
fn shown_to_the_digits_the_spread_leaves() {
    let show = |v, s| U1::source(v, s, 0).to_string();
    assert_eq!(show(4.3, 0.012), "4.300 ± 0.012");
    assert_eq!(show(6.6743e-11, 1.5e-15), "(6.67430 ± 0.00015)e-11");
    assert_eq!(show(-1234.5, 21.0), "-1234 ± 21");
    assert_eq!(show(0.0, 0.0996), "0.00 ± 0.10");
    assert_eq!(show(1.0, 0.00996), "1.000 ± 0.010");
    assert_eq!(show(5.0, 0.0), "5 ± 0");
    assert_eq!(show(1.5e-30, 0.0), "1.5e-30 ± 0");
    assert_eq!(show(1000.0, 1.0), "1000.0 ± 1.0");
    let x = U1::source(1.0, 0.5, 0).sqrt();
    assert_eq!(x.to_string(), "1.00 ± 0.25 (not linear, q = 0.18)");
}

#[test]
fn measured_constants_take_a_source() {
    let g = Measured::new(6.6743e-11, 1.5e-15);
    close(g.relative(), 2.2474e-5, 1e-4);
    let x: U2 = g.source(1);
    assert_eq!(x.d, [0.0, 1.5e-15]);
}
