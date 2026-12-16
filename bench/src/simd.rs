//! Explicit SIMD for the Newtonian pair loop: four `f32` or two `f64` lanes, through NEON on `aarch64` and
//! `simd128` on `wasm32` (when built with `-C target-feature=+simd128`), and plain arrays elsewhere. The compiler
//! does not vectorise the loop by itself because it may not reorder the floating-point sum over `j` (round 6).
//! Lane `l` sums the sources `j ≡ l (mod lanes)`; the lanes are added at the end, so the result differs from the
//! scalar order by rounding only.
use crate::scale::Soa;

macro_rules! vector {
    ($m:ident, $t:ty, $lanes:expr, $neon:ident, $neon_ld:ident, $neon_dup:ident, $add:ident, $sub:ident, $mul:ident, $div:ident, $sqrt:ident, $fma:ident, $cgt:ident, $bsl:ident, $addv:ident,
     $w_splat:ident, $w_add:ident, $w_sub:ident, $w_mul:ident, $w_div:ident, $w_sqrt:ident, $w_gt:ident) => {
        #[allow(clippy::missing_safety_doc)]
        pub mod $m {
            pub const LANES: usize = $lanes;
            #[cfg(target_arch = "aarch64")]
            mod imp {
                use core::arch::aarch64::*;
                pub type V = $neon;
                #[inline(always)]
                pub fn splat(x: $t) -> V {
                    unsafe { $neon_dup(x) }
                }
                #[inline(always)]
                pub fn load(s: &[$t]) -> V {
                    unsafe { $neon_ld(s.as_ptr()) }
                }
                #[inline(always)]
                pub fn add(a: V, b: V) -> V {
                    unsafe { $add(a, b) }
                }
                #[inline(always)]
                pub fn sub(a: V, b: V) -> V {
                    unsafe { $sub(a, b) }
                }
                #[inline(always)]
                pub fn mul(a: V, b: V) -> V {
                    unsafe { $mul(a, b) }
                }
                #[inline(always)]
                pub fn div(a: V, b: V) -> V {
                    unsafe { $div(a, b) }
                }
                #[inline(always)]
                pub fn sqrt(a: V) -> V {
                    unsafe { $sqrt(a) }
                }
                /// `a + b * c`
                #[inline(always)]
                pub fn fma(a: V, b: V, c: V) -> V {
                    unsafe { $fma(a, b, c) }
                }
                /// `x` where `r2 > 0`, else zero
                #[inline(always)]
                pub fn mask_pos(r2: V, x: V) -> V {
                    unsafe { $bsl($cgt(r2, splat(0.0)), x, splat(0.0)) }
                }
                #[inline(always)]
                pub fn hsum(a: V) -> $t {
                    unsafe { $addv(a) }
                }
            }
            #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
            mod imp {
                use core::arch::wasm32::*;
                pub type V = v128;
                #[inline(always)]
                pub fn splat(x: $t) -> V {
                    $w_splat(x)
                }
                #[inline(always)]
                pub fn load(s: &[$t]) -> V {
                    assert!(s.len() >= $lanes);
                    unsafe { v128_load(s.as_ptr() as *const v128) }
                }
                #[inline(always)]
                pub fn add(a: V, b: V) -> V {
                    $w_add(a, b)
                }
                #[inline(always)]
                pub fn sub(a: V, b: V) -> V {
                    $w_sub(a, b)
                }
                #[inline(always)]
                pub fn mul(a: V, b: V) -> V {
                    $w_mul(a, b)
                }
                #[inline(always)]
                pub fn div(a: V, b: V) -> V {
                    $w_div(a, b)
                }
                #[inline(always)]
                pub fn sqrt(a: V) -> V {
                    $w_sqrt(a)
                }
                #[inline(always)]
                pub fn fma(a: V, b: V, c: V) -> V {
                    $w_add(a, $w_mul(b, c))
                }
                #[inline(always)]
                pub fn mask_pos(r2: V, x: V) -> V {
                    v128_and($w_gt(r2, $w_splat(0.0)), x)
                }
                #[inline(always)]
                pub fn hsum(a: V) -> $t {
                    // v128 and [$t; LANES] are the same 16 bytes
                    let l: [$t; $lanes] = unsafe { core::mem::transmute::<V, [$t; $lanes]>(a) };
                    l.iter().sum()
                }
            }
            #[cfg(not(any(
                target_arch = "aarch64",
                all(target_arch = "wasm32", target_feature = "simd128")
            )))]
            mod imp {
                pub type V = [$t; $lanes];
                #[inline(always)]
                fn map2(a: V, b: V, f: impl Fn($t, $t) -> $t) -> V {
                    core::array::from_fn(|i| f(a[i], b[i]))
                }
                #[inline(always)]
                pub fn splat(x: $t) -> V {
                    [x; $lanes]
                }
                #[inline(always)]
                pub fn load(s: &[$t]) -> V {
                    s[..$lanes].try_into().unwrap()
                }
                #[inline(always)]
                pub fn add(a: V, b: V) -> V {
                    map2(a, b, |x, y| x + y)
                }
                #[inline(always)]
                pub fn sub(a: V, b: V) -> V {
                    map2(a, b, |x, y| x - y)
                }
                #[inline(always)]
                pub fn mul(a: V, b: V) -> V {
                    map2(a, b, |x, y| x * y)
                }
                #[inline(always)]
                pub fn div(a: V, b: V) -> V {
                    map2(a, b, |x, y| x / y)
                }
                #[inline(always)]
                pub fn sqrt(a: V) -> V {
                    a.map(|x| x.sqrt())
                }
                #[inline(always)]
                pub fn fma(a: V, b: V, c: V) -> V {
                    add(a, mul(b, c))
                }
                #[inline(always)]
                pub fn mask_pos(r2: V, x: V) -> V {
                    map2(r2, x, |r, v| if r > 0.0 { v } else { 0.0 })
                }
                #[inline(always)]
                pub fn hsum(a: V) -> $t {
                    a.iter().sum()
                }
            }
            pub use imp::*;
        }
    };
}
vector!(
    f32x4,
    f32,
    4,
    float32x4_t,
    vld1q_f32,
    vdupq_n_f32,
    vaddq_f32,
    vsubq_f32,
    vmulq_f32,
    vdivq_f32,
    vsqrtq_f32,
    vfmaq_f32,
    vcgtq_f32,
    vbslq_f32,
    vaddvq_f32,
    f32x4_splat,
    f32x4_add,
    f32x4_sub,
    f32x4_mul,
    f32x4_div,
    f32x4_sqrt,
    f32x4_gt
);
vector!(
    f64x2,
    f64,
    2,
    float64x2_t,
    vld1q_f64,
    vdupq_n_f64,
    vaddq_f64,
    vsubq_f64,
    vmulq_f64,
    vdivq_f64,
    vsqrtq_f64,
    vfmaq_f64,
    vcgtq_f64,
    vbslq_f64,
    vaddvq_f64,
    f64x2_splat,
    f64x2_add,
    f64x2_sub,
    f64x2_mul,
    f64x2_div,
    f64x2_sqrt,
    f64x2_gt
);

macro_rules! newton_simd {
    ($name:ident, $t:ty, $v:ident) => {
        /// As `scale::newton_soa*`, with the sum over `j` in explicit SIMD lanes, two vectors per step.
        #[inline(never)]
        pub fn $name(
            p: &Soa<$t>,
            m: &[$t],
            lo: usize,
            ax: &mut [$t],
            ay: &mut [$t],
            az: &mut [$t],
        ) {
            use $v::*;
            const S: usize = 2 * LANES;
            let n = m.len().min(p.x.len()).min(p.y.len()).min(p.z.len());
            let (px, py, pz, m) = (&p.x[..n], &p.y[..n], &p.z[..n], &m[..n]);
            let whole = n / S * S;
            let len = ax.len().min(ay.len()).min(az.len());
            for i in 0..len {
                let (xi, yi, zi) = (px[lo + i], py[lo + i], pz[lo + i]);
                let (vx, vy, vz) = (splat(xi), splat(yi), splat(zi));
                let (mut sx, mut sy, mut sz) = ([splat(0.0); 2], [splat(0.0); 2], [splat(0.0); 2]);
                let one = splat(1.0);
                let mut j = 0;
                while j < whole {
                    for h in 0..2 {
                        let k = j + h * LANES;
                        let dx = sub(load(&px[k..]), vx);
                        let dy = sub(load(&py[k..]), vy);
                        let dz = sub(load(&pz[k..]), vz);
                        let r2 = fma(fma(mul(dx, dx), dy, dy), dz, dz);
                        let inv = div(one, sqrt(r2));
                        let s = mask_pos(r2, mul(load(&m[k..]), mul(inv, mul(inv, inv))));
                        sx[h] = fma(sx[h], dx, s);
                        sy[h] = fma(sy[h], dy, s);
                        sz[h] = fma(sz[h], dz, s);
                    }
                    j += S;
                }
                let (mut tx, mut ty, mut tz) = (
                    hsum(add(sx[0], sx[1])),
                    hsum(add(sy[0], sy[1])),
                    hsum(add(sz[0], sz[1])),
                );
                for j in whole..n {
                    let (dx, dy, dz) = (px[j] - xi, py[j] - yi, pz[j] - zi);
                    let r2 = dx * dx + dy * dy + dz * dz;
                    let inv = 1.0 / r2.sqrt();
                    let s = if r2 > 0.0 {
                        m[j] * inv * inv * inv
                    } else {
                        0.0
                    };
                    tx += dx * s;
                    ty += dy * s;
                    tz += dz * s;
                }
                ax[i] = tx;
                ay[i] = ty;
                az[i] = tz;
            }
        }
    };
}
newton_simd!(newton_simd32, f32, f32x4);
newton_simd!(newton_simd64, f64, f64x2);
