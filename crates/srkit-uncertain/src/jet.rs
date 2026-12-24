//! [`Uncertain`]: a value with its first and second derivatives along the independent sources of uncertainty.

use core::ops::{Add, Div, Mul, Neg, Sub};

/// The largest [`Uncertain::nonlinearity`] that still counts as linear. At 0.1 the second order changes σ by
/// `√1.01 − 1` = 0.5% and moves the mean by at most `√N·0.1/√2` σ (0.07σ for one source).
pub const LIMIT: f64 = 0.1;

/// The matrix given is not a covariance: not symmetric, not finite, or with a negative eigenvalue.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct NotACovariance;

impl core::fmt::Display for NotACovariance {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        f.write_str("the matrix is not a covariance (symmetric, finite, no negative eigenvalue)")
    }
}

/// A published value with its standard uncertainty, such as a CODATA constant. Give it a source with
/// [`Measured::source`] to compute with it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Measured {
    /// The best value.
    pub value: f64,
    /// Its standard uncertainty (one σ), in the same unit.
    pub sigma: f64,
}

impl Measured {
    /// `value ± sigma`.
    pub const fn new(value: f64, sigma: f64) -> Self {
        Self { value, sigma }
    }
    /// σ over the value.
    pub fn relative(self) -> f64 {
        self.sigma / libm::fabs(self.value)
    }
    /// The value as source number `k` of `N`. Use one `k` for one constant throughout a calculation: that is what
    /// lets its error cancel where the physics says it does.
    ///
    /// # Panics
    /// If `k >= N`.
    pub fn source<const N: usize>(self, k: usize) -> Uncertain<N> {
        Uncertain::source(self.value, self.sigma, k)
    }
}

/// A number known to a one-sigma spread: `f(ξ) = v + d·ξ + ½ ξᵀHξ` in `N` independent standard normal sources
/// `ξ`. See the crate documentation for what follows from that.
///
/// `N` counts every independent input of the calculation, constants included. Arithmetic with `f64` treats the
/// number as exact.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Uncertain<const N: usize> {
    /// The value at the inputs' means.
    pub v: f64,
    /// `∂f/∂ξ_k`: the change of the result for one σ of source `k`. Signed, so correlations survive.
    pub d: [f64; N],
    /// `∂²f/∂ξ_j∂ξ_k`, symmetric.
    pub h: [[f64; N]; N],
}

impl<const N: usize> Uncertain<N> {
    /// An exactly known number.
    pub const fn exact(v: f64) -> Self {
        Self {
            v,
            d: [0.0; N],
            h: [[0.0; N]; N],
        }
    }

    /// `v ± sigma`, moved by source `k` alone.
    ///
    /// # Panics
    /// If `k >= N`.
    pub fn source(v: f64, sigma: f64, k: usize) -> Self {
        let mut out = Self::exact(v);
        out.d[k] = sigma;
        out
    }

    /// `N` independent inputs.
    pub fn independent(v: [f64; N], sigma: [f64; N]) -> [Self; N] {
        core::array::from_fn(|k| Self::source(v[k], sigma[k], k))
    }

    /// `N` inputs with means `v` and covariance matrix `cov`: `x = v + Lξ` with a square root `L Lᵀ = cov`.
    ///
    /// Any square root gives the same spreads and covariances. This one is lower triangular (Cholesky's): source `k` moves
    /// input `k` and later ones, never an earlier one, so an input correlated with no other has source `k` to itself.
    ///
    /// A singular covariance is allowed (inputs that are fully correlated, or exact). A matrix that is not a covariance
    /// by more than rounding, 1e-12 in the correlations, is refused. Inputs correlated to within that of ±1 move as one.
    pub fn correlated(v: [f64; N], cov: [[f64; N]; N]) -> Result<[Self; N], NotACovariance> {
        const TOL: f64 = 1e-12;
        let sigma: [f64; N] = core::array::from_fn(|i| libm::sqrt(cov[i][i]));
        // the correlations, from which the eliminated part is taken away step by step
        let mut rest = [[0.0; N]; N];
        for i in 0..N {
            // a NaN, from a negative variance too, fails this
            if !(sigma[i] >= 0.0 && sigma[i].is_finite()) {
                return Err(NotACovariance);
            }
            for j in 0..N {
                rest[i][j] = if i == j && sigma[i] > 0.0 {
                    1.0
                } else if cov[i][j] == 0.0 {
                    0.0
                } else {
                    // infinite if an exact input is said to be correlated: refused below
                    cov[i][j] / sigma[i] / sigma[j]
                };
                if !(libm::fabs(rest[i][j]) <= 1.0 + TOL) {
                    return Err(NotACovariance);
                }
            }
        }
        for i in 0..N {
            for j in 0..i {
                if libm::fabs(rest[i][j] - rest[j][i]) > TOL {
                    return Err(NotACovariance);
                }
            }
        }
        let mut l = [[0.0; N]; N];
        let mut done = [false; N];
        for k in 0..N {
            let mut p = N;
            for i in 0..N {
                if !done[i] && (p == N || rest[i][i] > rest[p][p]) {
                    p = i;
                }
            }
            if rest[p][p] <= TOL {
                // no spread is left, so no covariance may be: an entry off the diagonal would be a negative eigenvalue
                for i in 0..N {
                    for j in 0..N {
                        if !done[i] && !done[j] && libm::fabs(rest[i][j]) > TOL {
                            return Err(NotACovariance);
                        }
                    }
                }
                break;
            }
            let pivot = libm::sqrt(rest[p][p]);
            done[p] = true;
            l[p][k] = pivot;
            for i in 0..N {
                if !done[i] {
                    l[i][k] = rest[i][p] / pivot;
                }
            }
            for i in 0..N {
                for j in 0..N {
                    if !done[i] && !done[j] {
                        rest[i][j] -= l[i][k] * l[j][k];
                    }
                }
            }
        }
        // The order in which inputs were eliminated, most spread first, is what keeps a singular matrix accurate, and
        // left the sources in that order. Turning them among themselves changes no covariance: turn until row i ends at
        // source i.
        for i in 0..N {
            for j in i + 1..N {
                if l[i][j] != 0.0 {
                    let r = libm::hypot(l[i][i], l[i][j]);
                    let (c, s) = (l[i][i] / r, l[i][j] / r);
                    for row in l.iter_mut().skip(i) {
                        (row[i], row[j]) = (c * row[i] + s * row[j], c * row[j] - s * row[i]);
                    }
                    l[i][i] = r;
                    l[i][j] = 0.0;
                }
            }
            if l[i][i] < 0.0 {
                for row in l.iter_mut().skip(i) {
                    row[i] = -row[i];
                }
            }
        }
        Ok(core::array::from_fn(|i| Self {
            v: v[i],
            d: l[i].map(|c| sigma[i] * c),
            h: [[0.0; N]; N],
        }))
    }

    /// The linear one-sigma spread, `|d|`.
    pub fn sigma(&self) -> f64 {
        norm(&self.d)
    }

    /// The linear covariance with `other`, `d · d′`.
    pub fn covariance(&self, other: &Self) -> f64 {
        let mut s = 0.0;
        for k in 0..N {
            s += self.d[k] * other.d[k];
        }
        s
    }

    /// The linear correlation with `other`, between −1 and 1. NaN if either is exact.
    pub fn correlation(&self, other: &Self) -> f64 {
        let (a, b) = (self.sigma(), other.sigma());
        let mut s = 0.0;
        for k in 0..N {
            s += (self.d[k] / a) * (other.d[k] / b);
        }
        s.clamp(-1.0, 1.0)
    }

    /// How far the mean lies from the value at the means, to second order: `½ tr H`.
    pub fn bias(&self) -> f64 {
        let mut s = 0.0;
        for k in 0..N {
            s += self.h[k][k];
        }
        0.5 * s
    }

    /// The mean to second order, `v + ½ tr H`.
    pub fn mean(&self) -> f64 {
        self.v + self.bias()
    }

    /// The spread with the second order, `√(|d|² + ½ tr H²)`. Exact for a quadratic function of normal inputs.
    pub fn sigma_second_order(&self) -> f64 {
        libm::hypot(self.sigma(), self.curvature())
    }

    /// `√(½ tr H²)`: the spread that the curvature alone makes.
    fn curvature(&self) -> f64 {
        let rows: [f64; N] = core::array::from_fn(|j| norm(&self.h[j]));
        norm(&rows) * core::f64::consts::FRAC_1_SQRT_2
    }

    /// `√(½ tr H²) / |d|`: 0 for a linear function, infinite at a turning point, NaN for a NaN. See [`LIMIT`].
    pub fn nonlinearity(&self) -> f64 {
        let (c, s) = (self.curvature(), self.sigma());
        if c == 0.0 && s == 0.0 {
            0.0
        } else {
            c / s
        }
    }

    /// Whether the linear σ can be used: [`Uncertain::nonlinearity`] at most [`LIMIT`], and everything finite.
    /// It knows only the second order at this point; [`through`](crate::through) also looks at the higher ones.
    pub fn is_linear(&self) -> bool {
        self.v.is_finite() && self.nonlinearity() <= LIMIT
    }

    /// The value at the source point `xi`, `v + d·ξ + ½ ξᵀHξ`.
    pub fn at(&self, xi: &[f64; N]) -> f64 {
        let mut s = 0.0;
        for j in 0..N {
            let mut row = 0.0;
            for k in 0..N {
                row += self.h[j][k] * xi[k];
            }
            s += xi[j] * (self.d[j] + 0.5 * row);
        }
        self.v + s
    }

    /// A smooth function of this number, from its value and first two derivatives at [`Uncertain::v`]. The chain
    /// rule: `d ↦ f′d`, `H ↦ f′H + f″ d dᵀ`.
    ///
    /// The functions below are written with it. Use it for one of your own.
    pub fn map(self, f: f64, f1: f64, f2: f64) -> Self {
        Self {
            v: f,
            d: core::array::from_fn(|k| f1 * self.d[k]),
            h: lanes(|j, k| f1 * self.h[j][k] + f2 * (self.d[j] * self.d[k])),
        }
    }

    /// `1/x`.
    pub fn recip(self) -> Self {
        Self::exact(1.0) / self
    }
    /// `√x`. NaN below zero; at zero the slope is infinite.
    pub fn sqrt(self) -> Self {
        let s = libm::sqrt(self.v);
        self.map(s, 0.5 / s, -0.25 / (s * self.v))
    }
    /// `∛x`.
    pub fn cbrt(self) -> Self {
        let s = libm::cbrt(self.v);
        let f1 = 1.0 / (3.0 * s * s);
        self.map(s, f1, -2.0 / 3.0 * f1 / self.v)
    }
    /// `eˣ`.
    pub fn exp(self) -> Self {
        let e = libm::exp(self.v);
        self.map(e, e, e)
    }
    /// `eˣ − 1`, without cancellation near zero.
    pub fn exp_m1(self) -> Self {
        let e = libm::exp(self.v);
        self.map(libm::expm1(self.v), e, e)
    }
    /// The natural logarithm.
    pub fn ln(self) -> Self {
        let r = 1.0 / self.v;
        self.map(libm::log(self.v), r, -r * r)
    }
    /// `ln(1 + x)`, without cancellation near zero.
    pub fn ln_1p(self) -> Self {
        let r = 1.0 / (1.0 + self.v);
        self.map(libm::log1p(self.v), r, -r * r)
    }
    /// `sin x`, radians.
    pub fn sin(self) -> Self {
        let (s, c) = (libm::sin(self.v), libm::cos(self.v));
        self.map(s, c, -s)
    }
    /// `cos x`, radians.
    pub fn cos(self) -> Self {
        let (s, c) = (libm::sin(self.v), libm::cos(self.v));
        self.map(c, -s, -c)
    }
    /// `tan x`, radians.
    pub fn tan(self) -> Self {
        let t = libm::tan(self.v);
        let f1 = 1.0 + t * t;
        self.map(t, f1, 2.0 * t * f1)
    }
    /// `arcsin x`.
    pub fn asin(self) -> Self {
        let w = 1.0 / ((1.0 - self.v) * (1.0 + self.v));
        let f1 = libm::sqrt(w);
        self.map(libm::asin(self.v), f1, self.v * w * f1)
    }
    /// `arccos x`.
    pub fn acos(self) -> Self {
        let w = 1.0 / ((1.0 - self.v) * (1.0 + self.v));
        let f1 = -libm::sqrt(w);
        self.map(libm::acos(self.v), f1, self.v * w * f1)
    }
    /// `arctan x`.
    pub fn atan(self) -> Self {
        let f1 = 1.0 / (1.0 + self.v * self.v);
        self.map(libm::atan(self.v), f1, -2.0 * self.v * f1 * f1)
    }
    /// The angle of the point `(x, self)`, in `(−π, π]`. Its derivatives are those of `arctan(y/x)`, which hold in
    /// every quadrant.
    pub fn atan2(self, x: Self) -> Self {
        // whichever quotient stays finite: d(y/x) or −d(x/y)
        let mut out = if libm::fabs(x.v) >= libm::fabs(self.v) {
            (self / x).atan()
        } else {
            -(x / self).atan()
        };
        out.v = libm::atan2(self.v, x.v);
        out
    }
    /// `sinh x`: `γβ` of a rapidity.
    pub fn sinh(self) -> Self {
        let (s, c) = (libm::sinh(self.v), libm::cosh(self.v));
        self.map(s, c, s)
    }
    /// `cosh x`: `γ` of a rapidity.
    pub fn cosh(self) -> Self {
        let (s, c) = (libm::sinh(self.v), libm::cosh(self.v));
        self.map(c, s, c)
    }
    /// `tanh x`: `β` of a rapidity. The slope is `1/cosh²x`, not `1 − tanh²x`, which holds no digits near `c`.
    pub fn tanh(self) -> Self {
        let (t, c) = (libm::tanh(self.v), libm::cosh(self.v));
        let f1 = 1.0 / (c * c);
        self.map(t, f1, -2.0 * t * f1)
    }
    /// `arsinh x`.
    pub fn asinh(self) -> Self {
        let f1 = 1.0 / libm::hypot(1.0, self.v);
        self.map(libm::asinh(self.v), f1, -self.v * f1 * f1 * f1)
    }
    /// `arcosh x`.
    pub fn acosh(self) -> Self {
        let f1 = 1.0 / libm::sqrt((self.v - 1.0) * (self.v + 1.0));
        self.map(libm::acosh(self.v), f1, -self.v * f1 * f1 * f1)
    }
    /// `artanh x`: the rapidity of a speed.
    pub fn atanh(self) -> Self {
        let f1 = 1.0 / ((1.0 - self.v) * (1.0 + self.v));
        self.map(libm::atanh(self.v), f1, 2.0 * self.v * f1 * f1)
    }
    /// `xⁿ` for an integer `n`.
    pub fn powi(self, n: i32) -> Self {
        let p = |k: i32| libm::pow(self.v, k as f64);
        let a = n as f64;
        // the coefficient first: x⁰ and x¹ have no curvature even at x = 0, where 0·0⁻¹ would be NaN
        let f1 = if n == 0 { 0.0 } else { a * p(n - 1) };
        let f2 = if n == 0 || n == 1 {
            0.0
        } else {
            a * (a - 1.0) * p(n - 2)
        };
        self.map(p(n), f1, f2)
    }
    /// `x^a` for an exact real power `a`, `x > 0`.
    pub fn powf(self, a: f64) -> Self {
        let f = libm::pow(self.v, a);
        let f1 = a * f / self.v;
        self.map(f, f1, (a - 1.0) * f1 / self.v)
    }
}

/// The matrix `[j][k] ↦ f(j, k)`.
fn lanes<const N: usize>(f: impl Fn(usize, usize) -> f64) -> [[f64; N]; N] {
    core::array::from_fn(|j| core::array::from_fn(|k| f(j, k)))
}

/// `√Σx²`, scaled so that the squares neither overflow nor vanish (SI values of Planck-scale quantities do).
pub(crate) fn norm(x: &[f64]) -> f64 {
    let mut top = 0.0;
    for &a in x {
        let a = libm::fabs(a);
        if a.is_nan() {
            return a;
        }
        if a > top {
            top = a;
        }
    }
    if top == 0.0 || !top.is_finite() {
        return top;
    }
    let mut s = 0.0;
    for &a in x {
        s += (a / top) * (a / top);
    }
    top * libm::sqrt(s)
}

impl<const N: usize> From<f64> for Uncertain<N> {
    fn from(v: f64) -> Self {
        Self::exact(v)
    }
}

impl<const N: usize> Add for Uncertain<N> {
    type Output = Self;
    fn add(self, o: Self) -> Self {
        Self {
            v: self.v + o.v,
            d: core::array::from_fn(|k| self.d[k] + o.d[k]),
            h: lanes(|j, k| self.h[j][k] + o.h[j][k]),
        }
    }
}
impl<const N: usize> Sub for Uncertain<N> {
    type Output = Self;
    fn sub(self, o: Self) -> Self {
        Self {
            v: self.v - o.v,
            d: core::array::from_fn(|k| self.d[k] - o.d[k]),
            h: lanes(|j, k| self.h[j][k] - o.h[j][k]),
        }
    }
}
impl<const N: usize> Mul for Uncertain<N> {
    type Output = Self;
    /// `H(fg) = f H_g + g H_f + d_f d_gᵀ + d_g d_fᵀ`.
    fn mul(self, o: Self) -> Self {
        Self {
            v: self.v * o.v,
            d: core::array::from_fn(|k| self.d[k] * o.v + self.v * o.d[k]),
            h: lanes(|j, k| {
                (self.h[j][k] * o.v + self.v * o.h[j][k])
                    + (self.d[j] * o.d[k] + o.d[j] * self.d[k])
            }),
        }
    }
}
impl<const N: usize> Div for Uncertain<N> {
    type Output = Self;
    /// From `f = qg`: `d_q = (d_f − q d_g)/g` and `H_q = (H_f − q H_g − d_q d_gᵀ − d_g d_qᵀ)/g`. In this form `x/x`
    /// has no spread at all, to the last bit.
    fn div(self, o: Self) -> Self {
        let q = self.v / o.v;
        let d: [f64; N] = core::array::from_fn(|k| (self.d[k] - q * o.d[k]) / o.v);
        Self {
            v: q,
            d,
            h: lanes(|j, k| {
                ((self.h[j][k] - q * o.h[j][k]) - (d[j] * o.d[k] + o.d[j] * d[k])) / o.v
            }),
        }
    }
}
impl<const N: usize> Neg for Uncertain<N> {
    type Output = Self;
    fn neg(self) -> Self {
        Self {
            v: -self.v,
            d: self.d.map(|x| -x),
            h: self.h.map(|r| r.map(|x| -x)),
        }
    }
}

macro_rules! with_f64 {
    ($($op:ident $f:ident),*) => {$(
        impl<const N: usize> $op<f64> for Uncertain<N> {
            type Output = Self;
            fn $f(self, o: f64) -> Self {
                $op::$f(self, Self::exact(o))
            }
        }
        impl<const N: usize> $op<Uncertain<N>> for f64 {
            type Output = Uncertain<N>;
            fn $f(self, o: Uncertain<N>) -> Uncertain<N> {
                $op::$f(Uncertain::exact(self), o)
            }
        }
    )*};
}
with_f64!(Add add, Sub sub, Mul mul, Div div);
