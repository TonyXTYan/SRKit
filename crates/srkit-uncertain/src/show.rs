//! `Display`: the value to the digits its spread leaves.

use crate::Uncertain;
use core::fmt;

/// `4.300 ± 0.012`, or `(6.67430 ± 0.00015)e-11` for very large and very small numbers: σ to two digits, the value to
/// the same place. A result whose linear σ should not be used ([`Uncertain::is_linear`]) ends in
/// `(not linear, q = …)`.
impl<const N: usize> fmt::Display for Uncertain<N> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let s = self.sigma();
        let top = libm::fmax(libm::fabs(self.v), s);
        let e = if top > 0.0 && top.is_finite() {
            decade(top)
        } else {
            0
        };
        let e = if (-4..=6).contains(&e) { 0 } else { e };
        if s == 0.0 && e != 0 {
            write!(f, "{:e} ± 0", self.v)?;
        } else if !(s > 0.0) || !top.is_finite() {
            write!(f, "{} ± {}", self.v, s)?;
        } else {
            // two halves of the power, so that neither overflows
            let scale = |x: f64| x / libm::exp10((e / 2) as f64) / libm::exp10((e - e / 2) as f64);
            let (v, s) = (scale(self.v), scale(s));
            let mut digits = 1 - decade(s);
            // 0.0996 to two digits is 0.10, not 0.100
            if libm::round(s * libm::exp10(digits as f64)) >= 100.0 {
                digits -= 1;
            }
            let digits = digits.clamp(0, 17) as usize;
            if e == 0 {
                write!(f, "{v:.digits$} ± {s:.digits$}")?;
            } else {
                write!(f, "({v:.digits$} ± {s:.digits$})e{e}")?;
            }
        }
        if !self.is_linear() {
            write!(f, " (not linear, q = {:.2})", self.nonlinearity())?;
        }
        Ok(())
    }
}

/// `⌊log₁₀ x⌋` for finite `x > 0`.
fn decade(x: f64) -> i32 {
    let e = libm::floor(libm::log10(x)) as i32;
    // log10 can round across a power of ten
    if e < 300 && x >= libm::exp10((e + 1) as f64) {
        e + 1
    } else {
        e
    }
}
