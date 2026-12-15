//! `sqrt` and `hypot` with the same results as `libm`'s, but with WebAssembly's own square-root instruction.
//!
//! On stable Rust, `libm` 0.2 computes `sqrt` in software when compiled for `wasm32` (its use of the
//! `f64.sqrt` instruction needs a nightly feature), about thirty times slower than the instruction. Both are
//! correctly rounded, as IEEE 754 requires of a square root, so they give the same bits: switching changes
//! speed only. The instruction is reached through the standard library's `f64::sqrt` (the direct intrinsic is
//! unstable on the pinned toolchain), so this needs the `std` feature; without it, and on every other target,
//! this calls `libm::sqrt`, which already uses the hardware instruction on x86-64 and aarch64.
//!
//! [`hypot`] is `libm::hypot` (musl's algorithm: exact squares by Dekker's split, then one square root) with
//! that square root, so it too returns `libm`'s bits.

/// The correctly rounded square root of `x`.
#[inline(always)]
pub fn sqrt(x: f64) -> f64 {
    #[cfg(all(target_arch = "wasm32", feature = "std"))]
    {
        std::primitive::f64::sqrt(x)
    }
    #[cfg(not(all(target_arch = "wasm32", feature = "std")))]
    {
        libm::sqrt(x)
    }
}

/// `sqrt(x² + y²)` without undue overflow or underflow: `libm::hypot`'s algorithm and bits.
#[inline]
pub fn hypot(x: f64, y: f64) -> f64 {
    #[cfg(not(all(target_arch = "wasm32", feature = "std")))]
    {
        libm::hypot(x, y)
    }
    #[cfg(all(target_arch = "wasm32", feature = "std"))]
    {
        hypot_musl(x, y)
    }
}

// musl's hypot (MIT licence), as ported in the `libm` crate 0.2.15 (MIT or Apache-2.0), with `sqrt` above.
#[cfg_attr(
    not(any(all(target_arch = "wasm32", feature = "std"), test)),
    allow(dead_code)
)]
fn hypot_musl(mut x: f64, mut y: f64) -> f64 {
    const SPLIT: f64 = 134_217_728. + 1.; // 2^27 + 1
    fn sq(x: f64) -> (f64, f64) {
        let xc = x * SPLIT;
        let xh = x - xc + xc;
        let xl = x - xh;
        let hi = x * x;
        let lo = xh * xh - hi + 2. * xh * xl + xl * xl;
        (hi, lo)
    }
    let x1p700 = f64::from_bits(0x6bb0_0000_0000_0000); // 2^700
    let x1p_700 = f64::from_bits(0x1430_0000_0000_0000); // 2^-700
    let mut uxi = x.to_bits() & (u64::MAX >> 1);
    let mut uyi = y.to_bits() & (u64::MAX >> 1);
    if uxi < uyi {
        core::mem::swap(&mut uxi, &mut uyi);
    }
    let ex = (uxi >> 52) as i64;
    let ey = (uyi >> 52) as i64;
    x = f64::from_bits(uxi);
    y = f64::from_bits(uyi);
    // hypot(inf, nan) == inf
    if ey == 0x7ff {
        return y;
    }
    if ex == 0x7ff || uyi == 0 {
        return x;
    }
    if ex - ey > 64 {
        return x + y;
    }
    let mut z = 1.;
    if ex > 0x3ff + 510 {
        z = x1p700;
        x *= x1p_700;
        y *= x1p_700;
    } else if ey < 0x3ff - 450 {
        z = x1p_700;
        x *= x1p700;
        y *= x1p700;
    }
    let (hx, lx) = sq(x);
    let (hy, ly) = sq(y);
    z * sqrt(ly + lx + hy + hx)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The port gives `libm`'s bits, across magnitudes, signs, ratios and the special values.
    #[test]
    fn same_bits_as_libm() {
        let mut state = 0x9E37_79B9_7F4A_7C15u64;
        let mut next = || {
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            state
        };
        let specials = [
            0.0,
            -0.0,
            f64::MIN_POSITIVE,
            5e-324,
            1.0,
            f64::MAX,
            f64::INFINITY,
            f64::NEG_INFINITY,
            f64::NAN,
        ];
        for &a in &specials {
            for &b in &specials {
                assert_eq!(
                    hypot_musl(a, b).to_bits(),
                    libm::hypot(a, b).to_bits(),
                    "{a} {b}"
                );
            }
        }
        for _ in 0..200_000 {
            // random bit patterns cover every exponent; finite ones only
            let (a, b) = (f64::from_bits(next()), f64::from_bits(next()));
            if a.is_finite() && b.is_finite() {
                assert_eq!(hypot_musl(a, b).to_bits(), libm::hypot(a, b).to_bits());
                let c = a.abs();
                assert_eq!(sqrt(c).to_bits(), libm::sqrt(c).to_bits());
            }
            // and nearby magnitudes, where the split matters most
            let a = 1.0 + (next() >> 12) as f64 / (1u64 << 52) as f64;
            let b = a * (next() >> 12) as f64 / (1u64 << 52) as f64;
            assert_eq!(hypot_musl(a, b).to_bits(), libm::hypot(a, b).to_bits());
        }
    }
}
