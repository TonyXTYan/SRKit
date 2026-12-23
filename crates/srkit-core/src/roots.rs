//! Bracketed root finding for monotone functions.
//!
//! Light-cone intersections with a timelike worldline are roots of a strictly increasing function, so the bracket
//! always holds the root. Newton steps inside it are fast but can fall into a slow bounce from one side of the
//! root to the other; bisection takes over when that happens, so the answer comes in a bounded number of
//! evaluations and without a time step.

/// Relative width at which [`newton`] stops: a few units in the last place of the root.
pub const NEWTON_STEP_TOLERANCE: f64 = 4e-16;

/// The size a root is measured against when it is itself near zero: the bracket's own size, up to 1.
///
/// A root at `t = 2000` is good to `4e-16 * 2000`. A root near zero cannot be held to a fraction of itself, so
/// it is held to a fraction of the problem's scale: the larger end of the bracket, capped at 1 so that a wide
/// bracket around a small root does not loosen the answer.
fn scale_floor(lo: f64, hi: f64) -> f64 {
    let size = lo.abs().max(hi.abs());
    if size.is_finite() {
        size.min(1.0)
    } else {
        1.0
    }
}

/// Root of an increasing function on `[lo, hi]`, given `f(lo) <= 0 <= f(hi)`.
///
/// `f` returns the value and the slope. Each step is Newton's where it stays inside the bracket and a bisection
/// otherwise, so the bracket always shrinks. Stops when a step moves the root by less than
/// [`NEWTON_STEP_TOLERANCE`] of its size (or of the bracket's size, up to 1, if that is larger), when the bracket
/// is twice that. The same accuracy holds whether times are thousands of years or millionths of one.
///
/// A step inside the bracket need not shrink it by much. Where the slope swings by a large factor (near `c`, by up
/// to `(1 + beta) / (1 - beta)`), Newton can bounce between two points on either side of the root while the bracket
/// closes on those two points and not on the root. So after 100 evaluations the bracket that is left is bisected
/// to the same width.
pub fn newton<F>(mut f: F, lo: f64, hi: f64, guess: f64) -> f64
where
    F: FnMut(f64) -> (f64, f64),
{
    let (mut a, mut b) = (lo, hi);
    let floor = scale_floor(lo, hi);
    let mut t = guess.max(a).min(b);
    for _ in 0..100 {
        let (value, slope) = f(t);
        if value > 0.0 {
            b = t;
        } else {
            a = t;
        }
        if value == 0.0 {
            return t;
        }
        let mut next = t - value / slope;
        let scale = t.abs().max(floor);
        // Has it converged? This comes before the bracket test, because at the root rounding puts the step on `t`
        // itself, which is one end of the bracket: tested second, a finished search looks like an escape and starts
        // again from the midpoint. An infinite slope also gives a zero step, and says nothing about the root.
        if slope.is_finite() && (next - t).abs() <= NEWTON_STEP_TOLERANCE * scale {
            return next.max(a).min(b);
        }
        // NaN compares false, so a non-finite step also falls back to the midpoint.
        if !(next > a && next < b) {
            next = 0.5 * (a + b);
        }
        if (next - t).abs() <= NEWTON_STEP_TOLERANCE * scale
            || b - a <= 2.0 * NEWTON_STEP_TOLERANCE * scale
        {
            return next;
        }
        t = next;
    }
    // Still bouncing: f(a) <= 0 <= f(b) holds at every step, so halving what is left closes on the root.
    loop {
        let mid = 0.5 * (a + b);
        let scale = mid.abs().max(floor);
        // The first two only when a and b are neighbouring floats (or not finite), which has no midpoint.
        if !(mid > a && mid < b) || b - a <= 2.0 * NEWTON_STEP_TOLERANCE * scale {
            return mid;
        }
        if f(mid).0 > 0.0 {
            b = mid;
        } else {
            a = mid;
        }
    }
}

/// Bisection for an increasing function with `f(lo) < 0 <= f(hi)`, returning the smallest representable `t` it
/// reaches with `f(t) >= 0` (`upper = true`) or the largest with `f(t) <= 0` (`upper = false`, for which the
/// bracket is `f(lo) <= 0 < f(hi)`).
///
/// Used where the function can be flat (light running alongside a light-like segment), where Newton's method has
/// no slope to follow.
pub fn bisect<F>(mut f: F, lo: f64, hi: f64, upper: bool) -> f64
where
    F: FnMut(f64) -> f64,
{
    let (mut a, mut b) = (lo, hi);
    let floor = scale_floor(lo, hi);
    for _ in 0..200 {
        if b - a <= NEWTON_STEP_TOLERANCE * b.abs().max(floor) {
            break;
        }
        let m = 0.5 * (a + b);
        let v = f(m);
        let go_right = if upper { v < 0.0 } else { v <= 0.0 };
        if go_right {
            a = m;
        } else {
            b = m;
        }
    }
    if upper {
        b
    } else {
        a
    }
}

/// The non-negative `u` with `u² = |w0 + v u|²`: how long light from a point takes to meet a body moving at
/// constant velocity `v` (`|v| < 1`), where `w0` is the body's position relative to the point at the moment of
/// emission. Written to avoid cancellation on both branches. Arguments are the dot products `w0·w0`, `w0·v` and
/// `v·v`.
///
/// `1 - v·v` is worked out here, so for a fast body it has lost a relative `γ² ε`; where the rapidity is known,
/// [`light_meets_line_at`] takes it as `1/γ²`.
pub fn light_meets_line(ww: f64, wv: f64, vv: f64) -> f64 {
    light_meets_line_at(ww, wv, 1.0 - vv)
}

/// [`light_meets_line`] given `1 - v·v` itself, good to rounding at any speed when that is.
pub fn light_meets_line_at(ww: f64, wv: f64, one_minus_vv: f64) -> f64 {
    if ww == 0.0 {
        return 0.0;
    }
    let s = crate::math::sqrt(wv * wv + one_minus_vv * ww);
    if wv >= 0.0 {
        (wv + s) / one_minus_vv
    } else {
        ww / (s - wv)
    }
}
