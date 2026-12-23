//! Kepler's equation, for bound two-body orbits drawn or used as landmarks.

/// Eccentric anomaly `E` solving `E - e sin E = M` for mean anomaly `M` (radians) and eccentricity `0 <= e < 1`.
///
/// Newton's method from `E = M + e sin M`, with every step held to `[M - e, M + e]`, where the root must lie since
/// `|sin E| <= 1`. It always converges. Take `M` in `[0, π]` (the rest follows by symmetry and period), and
/// `f(E) = E - e sin E - M`, which is convex up to `π`. From above the root Newton's steps fall monotonically onto
/// it; from below, the first step passes it, by as much as `1/(1 - e)` where the slope is small, and holding it to
/// `M + e` puts it back above the root on the convex stretch. If `M + e > π`, then the whole range has
/// `cos E < 0`, so the slope is at least 1 and the errors square from the start (they are below 1).
///
/// Stops when a step is below 1e-15, or, from the sixteenth on, when the equation holds to rounding. About five
/// steps are usual. Coming down from `M + e` to a root near 0, each step takes off a third; the most found is 34, for
/// `e` one rounding below 1 and a tiny `M`. The count is fixed by the inputs, so the result is deterministic.
///
/// Accuracy: `E` solves the equation to a few roundings of `M + E`, so its own error is that over `1 - e cos E`: a
/// few `1e-16` in general, and more close to periapsis on a very eccentric orbit.
pub fn eccentric_anomaly(mean_anomaly: f64, e: f64) -> f64 {
    let m = mean_anomaly;
    let (lo, hi) = (m - e.abs(), m + e.abs());
    let mut big_e = m + e * libm::sin(m);
    for step in 1..=64 {
        let f = big_e - e * libm::sin(big_e) - m;
        let d = f / (1.0 - e * libm::cos(big_e));
        let settled = d.abs() < 1e-15
            || (step >= 16 && f.abs() <= 4.0 * f64::EPSILON * (m.abs() + big_e.abs()));
        big_e -= d;
        // comparisons, not min and max, so that a NaN stays one
        if big_e > hi {
            big_e = hi;
        } else if big_e < lo {
            big_e = lo;
        }
        if settled {
            break;
        }
    }
    big_e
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
