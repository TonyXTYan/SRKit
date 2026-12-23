//! Kepler's equation, for bound two-body orbits drawn or used as landmarks.

/// 2π as the nearest binary64 and the rest of it, so that whole turns come off `M` without spoiling what is left.
const TURN: f64 = core::f64::consts::TAU;
const TURN_REST: f64 = 2.449_293_598_294_706_4e-16;
/// Beyond this many radians the turns are taken off by `sin` and `cos`, which reduce any argument exactly: with
/// `turns * TURN` the rounding of the product would grow past a turn.
const FAR: f64 = 1e9;

/// `x - sin x` for `x >= 0`, without the cancellation of a small `x`.
fn x_minus_sin(x: f64) -> f64 {
    if x > 0.6 {
        return x - libm::sin(x);
    }
    // x³/3! - x⁵/5! + ..., each factor the ratio of one term to the one before
    let z = x * x;
    let mut sum = 1.0;
    for k in [210.0, 156.0, 110.0, 72.0, 42.0, 20.0] {
        sum = 1.0 - z / k * sum;
    }
    x * z / 6.0 * sum
}

/// Eccentric anomaly `E` solving `E - e sin E = M` for mean anomaly `M` (radians) and eccentricity `0 <= e <= 1`.
///
/// No iteration (Markley 1995, *Celest. Mech. Dyn. Astron.* 63, 101). By symmetry and period take `M` in `[0, π]`.
/// The Padé form `sin E = E (6 α - (α - 3) E²)/(6 α + 3 E²)`, right to third order at `E = 0` for any `α` and at `E = π`
/// for the `α` used at `M = π`, turns the equation into a cubic whose real root is within 5e-4 of `E`; one fifth-order
/// correction, from the value and four derivatives of `f(E) = E - e sin E - M`, takes that to rounding.
///
/// Near periapsis on an eccentric orbit `E` and `e sin E` are almost equal, and their difference would carry the
/// rounding of `E` magnified by `1/(1 - e cos E)`. So `f` is formed as `(1 - e) E + e (E - sin E) - M`, where the first
/// two parts have one sign and `E - sin E` comes from its own series.
///
/// Accuracy: within 1e-15 of `E`, relative, for `|M| <= π` at every `e < 1` (and at `e = 1` for `M` above 1e-150).
/// Beyond that, the rounding of `M` itself over `1 - e cos E` is what limits it. NaN if `e` is outside `[0, 1]` or
/// `M` is not finite.
pub fn eccentric_anomaly(mean_anomaly: f64, e: f64) -> f64 {
    use core::f64::consts::PI;
    if !(0.0..=1.0).contains(&e) || !mean_anomaly.is_finite() {
        return f64::NAN;
    }
    if mean_anomaly.abs() > FAR {
        let m = libm::atan2(libm::sin(mean_anomaly), libm::cos(mean_anomaly));
        return mean_anomaly + (eccentric_anomaly(m, e) - m);
    }
    let turns = if mean_anomaly.abs() <= PI {
        0.0
    } else {
        libm::round(mean_anomaly / TURN)
    };
    let m_signed = (mean_anomaly - turns * TURN) - turns * TURN_REST;
    let m = m_signed.abs();
    if m == 0.0 {
        return mean_anomaly;
    }
    let g = 1.0 - e;

    // the cubic
    let alpha = (3.0 * PI * PI + 1.6 * PI * (PI - m) / (1.0 + e)) / (PI * PI - 6.0);
    let d = 3.0 * g + alpha * e;
    let q = 2.0 * alpha * d * g - m * m;
    let r = (3.0 * alpha * d * (d - g) + m * m) * m;
    let w = {
        let c = libm::cbrt(r + crate::math::sqrt(q * q * q + r * r));
        c * c
    };
    let x = (2.0 * r * w / (w * w + w * q + q * q) + m) / d;

    // the correction
    let half = libm::sin(0.5 * x);
    let f = (g * x + e * x_minus_sin(x)) - m;
    let f1 = g + 2.0 * e * half * half;
    let f2 = e * libm::sin(x);
    let f3 = 1.0 - f1;
    let d3 = -f / (f1 - 0.5 * f * f2 / f1);
    let d4 = -f / (f1 + 0.5 * d3 * f2 + d3 * d3 * f3 / 6.0);
    let d5 = -f / (f1 + 0.5 * d4 * f2 + d4 * d4 * f3 / 6.0 - d4 * d4 * d4 * f2 / 24.0);
    libm::copysign(x + d5, m_signed) + turns * TURN
}

/// Position in the orbital plane, in units of the semi-major axis, with the focus at the origin and periapsis
/// along `+x`: `(cos E - e, sqrt(1 - e²) sin E)`.
pub fn position_in_plane(eccentric_anomaly: f64, e: f64) -> (f64, f64) {
    (
        libm::cos(eccentric_anomaly) - e,
        crate::math::sqrt(1.0 - e * e) * libm::sin(eccentric_anomaly),
    )
}

/// True anomaly from eccentric anomaly.
pub fn true_anomaly(eccentric_anomaly: f64, e: f64) -> f64 {
    2.0 * libm::atan2(
        crate::math::sqrt(1.0 + e) * libm::sin(0.5 * eccentric_anomaly),
        crate::math::sqrt(1.0 - e) * libm::cos(0.5 * eccentric_anomaly),
    )
}
