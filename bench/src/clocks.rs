//! Round 17: SRKit's exact arrival decision in 32-bit limbs, for the GPU and for CPU SIMD lanes.
//!
//! SRKit decides "has light emitted at tick `e` reached a point `dx` grid steps away by tick `t`?" in exact
//! integers (`srkit_core::causal::arrived_at`): with `f` ticks a second, `g` grid steps a metre and light at `c`
//! metres a second, and `d = |t - e|`,
//!
//! ```text
//! order   = sign( (c g d)^2 - f^2 (dx^2 + dy^2 + dz^2) )      (Spacelike < 0, Null = 0, Timelike > 0)
//! arrived = t >= e  and  order >= 0
//! ```
//!
//! This module computes the same two answers with nothing wider than a 32-bit word, which is all WGSL has (it has
//! no 64-bit integers). Every carry, borrow and product is explicit; a 32 x 32 -> 64-bit product is built from
//! 16-bit halves exactly as the WGSL kernel builds it (`bench/web/clocks_gpu.mjs`). The steps:
//!
//! 1. `d = |t - e|` over all `L = 2N` limbs (12 to 32), with the sign of `t - e` from the final borrow.
//! 2. If any limb of `d` above the sixth is set, `d >= 2^192`, and `c g d > f |dx|_1` (which is below `2^169`), so the
//!    answer is Timelike without squaring anything, as in SRKit's `compare_wide`.
//! 3. Otherwise `lhs = c g d` (8 limbs) is compared with `bound = f |dx|_1` (7 limbs). Above the bound: Timelike.
//! 4. At or below the bound `lhs` fits 6 limbs, `lhs^2` fits 12 limbs (384 bits), and so does
//!    `f^2 (dx^2 + dy^2 + dz^2) < 2^336`. One 12-limb comparison gives the order.
//!
//! The answer is a mathematical fact about the inputs, so any exact method gives the same bits. That is the point of
//! the checks: SRKit's own `arrived_at` and `classify_at` (on `bnum` 64-bit limbs, by a different route) are the
//! reference, and `bench/tools/clocks_oracle.py` checks the reference against Python's unbounded integers.
//!
//! Two CPU forms live here:
//!
//! - [`port`]: one item at a time, the WGSL kernel written in Rust, line for line (16-bit-half products and all). It
//!   is the CPU's view of what the GPU runs.
//! - [`lanes`]: [`W`] items at a time, limb-major (`[limb][lane]`), with 32 x 32 -> 64-bit products, written so that
//!   the compiler turns each limb step into vector instructions. Every lane runs every step and the early answers of
//!   steps 2 and 3 are selected at the end, so no lane branches.
//!
//! The *scan* form takes stored events (emission tick, source on the grid) and one receiver (its tick and its grid
//! position this frame), so the receiver's floating-point worldline is evaluated once a frame on the CPU and every
//! event's decision is pure integers: `dx = receiver - source` (with SRKit's overflow check), then the above.
//! An overflow of `dx` (outside `i128`) gives [`OVERFLOW`], as `GridVec::to` gives an error.
#![allow(clippy::needless_range_loop)] // limb loops read clearer indexed, as in the WGSL
use bnum::BUint;
use srkit_core::{
    causal::{self, Causal, GridVec, Resolution},
    time::Timestamp,
};

/// Lanes processed together by [`lanes`].
pub const W: usize = 8;

/// The code for a decision: the order (0 Spacelike, 1 Null, 2 Timelike) plus 4 if the light has arrived.
pub const ARRIVED: u32 = 4;
/// The code when `receiver - source` does not fit an `i128` (SRKit returns `Error::Overflow`).
pub const OVERFLOW: u32 = 8;

/// The resolution as the kernel takes it: ticks a second and `c g`, each as two 32-bit limbs.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Res32 {
    pub f: [u32; 2],
    pub speed: [u32; 2],
}
impl Res32 {
    pub fn new(res: Resolution) -> Self {
        let f = res.ticks_per_second();
        let s = res.c_metres_per_second() * res.grid_per_metre(); // at most 3.0e14
        Res32 { f: [f as u32, (f >> 32) as u32], speed: [s as u32, (s >> 32) as u32] }
    }
}

/// SRKit's own answer, as a code: `classify_at` on `t - e` and `arrived_at(e, t)`.
pub fn reference<const N: usize>(res: Resolution, e: Timestamp<N>, t: Timestamp<N>, dx: GridVec) -> u32 {
    let order = match causal::classify_at(res, t.signed_duration_since(e), dx) {
        Causal::Spacelike => 0,
        Causal::Null => 1,
        Causal::Timelike => 2,
    };
    order | if causal::arrived_at(res, e, t, dx) { ARRIVED } else { 0 }
}

/// SRKit's own answer for a stored event and a receiver: `source.to(receiver)`, then [`reference`].
pub fn reference_scan<const N: usize>(
    res: Resolution,
    e: Timestamp<N>,
    source: GridVec,
    t: Timestamp<N>,
    receiver: GridVec,
) -> u32 {
    match source.to(receiver) {
        Ok(dx) => reference(res, e, t, dx),
        Err(_) => OVERFLOW,
    }
}

// ---------------------------------------------------------------------------------------------------------------
// conversions

/// A timestamp's ticks as 2N little-endian 32-bit limbs.
pub fn limbs<const N: usize>(t: Timestamp<N>) -> Vec<u32> {
    t.raw_ticks().digits().iter().flat_map(|&d| [d as u32, (d >> 32) as u32]).collect()
}
/// The timestamp with these 2N little-endian 32-bit limbs.
pub fn from_limbs<const N: usize>(l: &[u32]) -> Timestamp<N> {
    assert_eq!(l.len(), 2 * N);
    let mut d = [0u64; N];
    for (i, v) in d.iter_mut().enumerate() {
        *v = u64::from(l[2 * i]) | (u64::from(l[2 * i + 1]) << 32);
    }
    Timestamp::from_raw_ticks(BUint::from_digits(d))
}
/// An `i128` as four little-endian two's-complement limbs.
pub fn i128_limbs(v: i128) -> [u32; 4] {
    let u = v as u128;
    [u as u32, (u >> 32) as u32, (u >> 64) as u32, (u >> 96) as u32]
}
/// A grid vector as twelve limbs, x then y then z.
pub fn grid_limbs(v: GridVec) -> [u32; 12] {
    let mut out = [0; 12];
    for (k, c) in [v.x, v.y, v.z].into_iter().enumerate() {
        out[4 * k..4 * k + 4].copy_from_slice(&i128_limbs(c));
    }
    out
}

// ---------------------------------------------------------------------------------------------------------------
// one item at a time, as the WGSL kernel does it

pub mod port {
    use super::{Res32, ARRIVED, OVERFLOW};

    /// `a b` as (low, high) words, from 16-bit halves: WGSL has no 64-bit type.
    #[inline(always)]
    pub fn mul32(a: u32, b: u32) -> (u32, u32) {
        let (a0, a1, b0, b1) = (a & 0xffff, a >> 16, b & 0xffff, b >> 16);
        let (p00, p01, p10, p11) = (a0 * b0, a0 * b1, a1 * b0, a1 * b1); // each below 2^32
        let mid = (p00 >> 16) + (p01 & 0xffff) + (p10 & 0xffff); // below 3 * 2^16
        ((p00 & 0xffff) | (mid << 16), p11 + (p01 >> 16) + (p10 >> 16) + (mid >> 16))
    }
    /// `a b` in `A + B` limbs (`R` must be `A + B`), schoolbook with an explicit carry.
    #[inline(always)]
    pub fn mul<const A: usize, const B: usize, const R: usize>(a: &[u32; A], b: &[u32; B]) -> [u32; R] {
        debug_assert_eq!(R, A + B);
        let mut r = [0u32; R];
        for i in 0..A {
            let mut carry = 0u32;
            for j in 0..B {
                let (lo, hi) = mul32(a[i], b[j]);
                let t = r[i + j].wrapping_add(lo);
                let c1 = u32::from(t < lo);
                let t2 = t.wrapping_add(carry);
                let c2 = u32::from(t2 < t);
                r[i + j] = t2;
                carry = hi + c1 + c2; // a b + r + carry < 2^64, so this cannot wrap
            }
            r[i + B] = carry;
        }
        r
    }
    /// `a + b` into `a`, returning the carry out.
    #[inline(always)]
    fn add_into(a: &mut [u32], b: &[u32]) -> u32 {
        let mut carry = 0u32;
        for i in 0..a.len() {
            let bi = b.get(i).copied().unwrap_or(0);
            let t = a[i].wrapping_add(bi);
            let c1 = u32::from(t < bi);
            let t2 = t.wrapping_add(carry);
            let c2 = u32::from(t2 < t);
            a[i] = t2;
            carry = c1 + c2;
        }
        carry
    }
    /// -1, 0 or 1 as `a` is below, equal to or above `b` (equal lengths), from the top limb down.
    #[inline(always)]
    fn cmp(a: &[u32], b: &[u32]) -> i32 {
        for i in (0..a.len()).rev() {
            if a[i] != b[i] {
                return if a[i] > b[i] { 1 } else { -1 };
            }
        }
        0
    }

    /// The order code (0, 1, 2) for `d` (its low six limbs and whether any higher limb is set) and `|dx|`.
    pub fn decide(d: &[u32; 6], high: bool, m: &[[u32; 4]; 3], r: Res32) -> u32 {
        if high {
            return 2;
        }
        // bound = f |dx|_1 < 2^169
        let mut l1 = [0u32; 5];
        for a in m {
            add_into(&mut l1, a);
        }
        let bound: [u32; 7] = mul(&l1, &r.f);
        let lhs: [u32; 8] = mul(d, &r.speed);
        let mut b8 = [0u32; 8];
        b8[..7].copy_from_slice(&bound);
        if cmp(&lhs, &b8) > 0 {
            return 2;
        }
        // lhs <= bound < 2^169: six limbs
        let l6: [u32; 6] = lhs[..6].try_into().unwrap();
        let left: [u32; 12] = mul(&l6, &l6);
        let mut sum = [0u32; 8]; // three squares below 2^256
        for a in m {
            let sq: [u32; 8] = mul(a, a);
            add_into(&mut sum, &sq);
        }
        let f2: [u32; 4] = mul(&r.f, &r.f);
        let right: [u32; 12] = mul(&sum, &f2);
        (cmp(&left, &right) + 1) as u32
    }

    /// `|v|` of a two's-complement `i128` in four limbs (`|i128::MIN|` = 2^127 fits).
    pub fn magnitude(v: &[u32]) -> [u32; 4] {
        let mut m = [v[0], v[1], v[2], v[3]];
        if v[3] >> 31 == 1 {
            let mut carry = 1u32;
            for x in &mut m {
                let (s, c) = (!*x).overflowing_add(carry);
                *x = s;
                carry = u32::from(c);
            }
        }
        m
    }

    /// `|t - e|` as (low six limbs, any higher limb set, t >= e).
    pub fn distance(e: &[u32], t: &[u32]) -> ([u32; 6], bool, bool) {
        let l = e.len();
        let mut d = vec![0u32; l];
        let mut borrow = 0u32;
        for i in 0..l {
            let (s1, b1) = t[i].overflowing_sub(e[i]);
            let (s2, b2) = s1.overflowing_sub(borrow);
            d[i] = s2;
            borrow = u32::from(b1 || b2);
        }
        let later = borrow == 0;
        if !later {
            // two's-complement negation over all limbs gives e - t
            let mut carry = 1u32;
            for x in &mut d {
                let (s, c) = (!*x).overflowing_add(carry);
                *x = s;
                carry = u32::from(c);
            }
        }
        let high = d[6..].iter().any(|&x| x != 0);
        (d[..6].try_into().unwrap(), high, later)
    }

    /// The code for emission `e`, now `t` (each 2N limbs) and `dx` (twelve two's-complement limbs).
    pub fn pair(e: &[u32], t: &[u32], dx: &[u32], r: Res32) -> u32 {
        let (d, high, later) = distance(e, t);
        let m = [magnitude(&dx[0..4]), magnitude(&dx[4..8]), magnitude(&dx[8..12])];
        let order = decide(&d, high, &m, r);
        order | if later && order > 0 { ARRIVED } else { 0 }
    }

    /// `receiver - source` on one axis (four two's-complement limbs each), or `None` outside `i128`.
    pub fn axis(rx: &[u32], src: &[u32]) -> Option<[u32; 4]> {
        let ext = |v: &[u32]| if v[3] >> 31 == 1 { u32::MAX } else { 0 };
        let a = [rx[0], rx[1], rx[2], rx[3], ext(rx)];
        let b = [src[0], src[1], src[2], src[3], ext(src)];
        let mut d = [0u32; 5];
        let mut borrow = 0u32;
        for i in 0..5 {
            let (s1, b1) = a[i].overflowing_sub(b[i]);
            let (s2, b2) = s1.overflowing_sub(borrow);
            d[i] = s2;
            borrow = u32::from(b1 || b2);
        }
        if d[4] != ext(&d[..4]) {
            return None;
        }
        Some([d[0], d[1], d[2], d[3]])
    }

    /// The code for a stored event (emission `e`, source on the grid) seen from a receiver at tick `t`.
    pub fn scan(e: &[u32], src: &[u32], t: &[u32], rx: &[u32], r: Res32) -> u32 {
        let mut dx = [0u32; 12];
        for k in 0..3 {
            match axis(&rx[4 * k..4 * k + 4], &src[4 * k..4 * k + 4]) {
                Some(a) => dx[4 * k..4 * k + 4].copy_from_slice(&a),
                None => return OVERFLOW,
            }
        }
        pair(e, t, &dx, r)
    }
}

// ---------------------------------------------------------------------------------------------------------------
// W items at a time, limb-major, for the CPU's vector units

pub mod lanes {
    use super::{Res32, ARRIVED, OVERFLOW, W};

    type V = [u32; W];

    /// `a b` lane by lane in `R = A + B` limbs; products in 64 bits, which vector units do (32 x 32 -> 64).
    #[inline(always)]
    fn mul<const A: usize, const B: usize, const R: usize>(a: &[V; A], b: &[V; B]) -> [V; R] {
        let mut r = [[0u32; W]; R];
        for i in 0..A {
            let mut carry = [0u64; W];
            for j in 0..B {
                for w in 0..W {
                    let t = u64::from(a[i][w]) * u64::from(b[j][w]) + u64::from(r[i + j][w]) + carry[w];
                    r[i + j][w] = t as u32;
                    carry[w] = t >> 32;
                }
            }
            for w in 0..W {
                r[i + B][w] = carry[w] as u32;
            }
        }
        r
    }
    /// `a b` lane by lane where `b` is the same in every lane.
    #[inline(always)]
    fn mul_k<const A: usize, const B: usize, const R: usize>(a: &[V; A], b: &[u32; B]) -> [V; R] {
        let mut r = [[0u32; W]; R];
        for i in 0..A {
            let mut carry = [0u64; W];
            for j in 0..B {
                for w in 0..W {
                    let t = u64::from(a[i][w]) * u64::from(b[j]) + u64::from(r[i + j][w]) + carry[w];
                    r[i + j][w] = t as u32;
                    carry[w] = t >> 32;
                }
            }
            for w in 0..W {
                r[i + B][w] = carry[w] as u32;
            }
        }
        r
    }
    /// `a += b` lane by lane (b no longer than a), carries dropped off the top (the callers leave room).
    #[inline(always)]
    fn add_into<const A: usize, const B: usize>(a: &mut [V; A], b: &[V; B]) {
        let mut carry = [0u64; W];
        for i in 0..A {
            for w in 0..W {
                let bi = if i < B { u64::from(b[i][w]) } else { 0 };
                let t = u64::from(a[i][w]) + bi + carry[w];
                a[i][w] = t as u32;
                carry[w] = t >> 32;
            }
        }
    }
    /// -1, 0 or 1 per lane, from the top limb down, without branching on lanes.
    #[inline(always)]
    fn cmp<const K: usize>(a: &[V; K], b: &[V; K]) -> [i32; W] {
        let mut res = [0i32; W];
        for i in (0..K).rev() {
            for w in 0..W {
                let here = i32::from(a[i][w] > b[i][w]) - i32::from(a[i][w] < b[i][w]);
                res[w] = if res[w] != 0 { res[w] } else { here };
            }
        }
        res
    }
    /// Two's-complement negation of the lanes where `mask` is all ones.
    #[inline(always)]
    fn negate_where<const K: usize>(v: &mut [V; K], mask: &V) {
        let mut carry = [1u64; W];
        for limb in v.iter_mut() {
            for w in 0..W {
                let t = u64::from(limb[w] ^ mask[w]) + (carry[w] & u64::from(mask[w] & 1));
                limb[w] = t as u32;
                carry[w] = t >> 32;
            }
        }
    }

    /// Order codes for W items: low six limbs of `d`, a lane mask of "a higher limb is set", and `|dx|` per axis.
    #[inline(always)]
    fn decide(d: &[V; 6], high: &V, m: &[[V; 4]; 3], r: Res32) -> V {
        let mut l1 = [[0u32; W]; 5];
        for a in m {
            add_into(&mut l1, a);
        }
        let bound: [V; 7] = mul_k(&l1, &r.f);
        let lhs: [V; 8] = mul_k(d, &r.speed);
        let mut b8 = [[0u32; W]; 8];
        b8[..7].copy_from_slice(&bound);
        let above = cmp(&lhs, &b8);
        let l6: [V; 6] = lhs[..6].try_into().unwrap();
        let left: [V; 12] = mul(&l6, &l6);
        let mut sum = [[0u32; W]; 8];
        for a in m {
            let sq: [V; 8] = mul(a, a);
            add_into(&mut sum, &sq);
        }
        let f2: [u32; 4] = super::port::mul(&r.f, &r.f);
        let right: [V; 12] = mul_k(&sum, &f2);
        let order = cmp(&left, &right);
        let mut out = [0u32; W];
        for w in 0..W {
            out[w] = if high[w] != 0 || above[w] > 0 { 2 } else { (order[w] + 1) as u32 };
        }
        out
    }

    /// `|t - e|` for W lanes of `L` limbs: (low six limbs, mask of higher limbs set, mask of t >= e).
    #[inline(always)]
    fn distance<const L: usize>(e: &[V; L], t: &[V; L]) -> ([V; 6], V, V) {
        let mut d = [[0u32; W]; L];
        let mut borrow = [0u64; W];
        for i in 0..L {
            for w in 0..W {
                let x = u64::from(t[i][w]).wrapping_sub(u64::from(e[i][w])).wrapping_sub(borrow[w]);
                d[i][w] = x as u32;
                borrow[w] = x >> 63; // the difference of 32-bit words went negative
            }
        }
        let mut earlier = [0u32; W];
        for w in 0..W {
            earlier[w] = 0u32.wrapping_sub(borrow[w] as u32);
        }
        negate_where(&mut d, &earlier);
        let mut high = [0u32; W];
        for limb in d.iter().skip(6) {
            for w in 0..W {
                high[w] |= limb[w];
            }
        }
        let mut later = [0u32; W];
        for w in 0..W {
            later[w] = !earlier[w];
        }
        (d[..6].try_into().unwrap(), high, later)
    }

    /// Codes for W pairs: emission and now (`L` limbs each) and `dx` (twelve two's-complement limbs).
    #[inline(always)]
    pub fn pairs<const L: usize>(e: &[V; L], t: &[V; L], dx: &[V; 12], r: Res32) -> V {
        let (d, high, later) = distance(e, t);
        let mut m = [[[0u32; W]; 4]; 3];
        for k in 0..3 {
            m[k].copy_from_slice(&dx[4 * k..4 * k + 4]);
            let mut neg = [0u32; W];
            for w in 0..W {
                neg[w] = 0u32.wrapping_sub(m[k][3][w] >> 31);
            }
            negate_where(&mut m[k], &neg);
        }
        let order = decide(&d, &high, &m, r);
        let mut out = [0u32; W];
        for w in 0..W {
            out[w] = order[w] | if later[w] != 0 && order[w] > 0 { ARRIVED } else { 0 };
        }
        out
    }

    /// Codes for W stored events (emission `L` limbs, source twelve limbs) from one receiver (tick `t`, grid `rx`).
    #[inline(always)]
    pub fn scan<const L: usize>(e: &[V; L], src: &[V; 12], t: &[u32; L], rx: &[u32; 12], r: Res32) -> V {
        let mut tt = [[0u32; W]; L];
        for i in 0..L {
            tt[i] = [t[i]; W];
        }
        let mut dx = [[0u32; W]; 12];
        let mut bad = [0u32; W];
        for k in 0..3 {
            let mut borrow = [0u64; W];
            let mut top = [0u32; W];
            for i in 0..5 {
                for w in 0..W {
                    let a = if i < 4 { rx[4 * k + i] } else { 0u32.wrapping_sub(rx[4 * k + 3] >> 31) };
                    let b = if i < 4 { src[4 * k + i][w] } else { 0u32.wrapping_sub(src[4 * k + 3][w] >> 31) };
                    let x = u64::from(a).wrapping_sub(u64::from(b)).wrapping_sub(borrow[w]);
                    borrow[w] = x >> 63;
                    if i < 4 {
                        dx[4 * k + i][w] = x as u32;
                    } else {
                        top[w] = x as u32;
                    }
                }
            }
            for w in 0..W {
                let ext = 0u32.wrapping_sub(dx[4 * k + 3][w] >> 31);
                bad[w] |= top[w] ^ ext;
            }
        }
        let code = pairs(e, &tt, &dx, r);
        let mut out = [0u32; W];
        for w in 0..W {
            out[w] = if bad[w] != 0 { OVERFLOW } else { code[w] };
        }
        out
    }

    /// Scan `n` stored events in blocks of W: `e` is `[block][limb][lane]` of `L` limbs, `src` of twelve.
    pub fn scan_all<const L: usize>(e: &[[V; L]], src: &[[V; 12]], t: &[u32; L], rx: &[u32; 12], r: Res32, out: &mut [V]) {
        for ((eb, sb), o) in e.iter().zip(src).zip(out.iter_mut()) {
            *o = scan(eb, sb, t, rx, r);
        }
    }

    /// The same loop compiled for AVX2 (8 lanes of 32 bits in one register), chosen at run time where the CPU has it.
    ///
    /// # Safety
    ///
    /// The CPU must support AVX2 (`is_x86_feature_detected!("avx2")`).
    #[cfg(target_arch = "x86_64")]
    #[target_feature(enable = "avx2")]
    pub unsafe fn scan_all_avx2<const L: usize>(
        e: &[[V; L]],
        src: &[[V; 12]],
        t: &[u32; L],
        rx: &[u32; 12],
        r: Res32,
        out: &mut [V],
    ) {
        for ((eb, sb), o) in e.iter().zip(src).zip(out.iter_mut()) {
            *o = scan(eb, sb, t, rx, r);
        }
    }
}
