//! Pushing a spread through a function that knows nothing about uncertainty: by finite steps ([`through`]) and by
//! sampling ([`monte_carlo`]).

use crate::jet::{norm, Uncertain, LIMIT};

/// What [`through`] returns: each result as an [`Uncertain`] in the same sources as the inputs, so results can be
/// combined further, and the size of what the second order leaves out.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Through<const N: usize, const M: usize> {
    /// The results.
    pub out: [Uncertain<N>; M],
    /// For each result, the spread that its third- and fourth-order terms make on their own, over the linear σ. By
    /// the triangle inequality for standard deviations they change the true spread by no more than this fraction of
    /// σ. For one source, `tξ³/6` has the spread `√(5/12) t` and `uξ⁴/24` has `u/√6`.
    pub higher: [f64; M],
}

impl<const N: usize, const M: usize> Through<N, M> {
    /// Whether the linear σ of result `m` can be used: the second order ([`Uncertain::is_linear`]) and the higher
    /// ones both within [`LIMIT`], and the function finite at every point tried.
    pub fn is_linear(&self, m: usize) -> bool {
        self.out[m].is_linear() && self.higher[m] <= LIMIT
    }
}

/// Push `inputs` through any `f64` function, such as one of SRKit's own, by evaluating it at 0, ±1σ and ±2σ along
/// each source, at the corners (±1σ, ±1σ) of each pair and at two opposite corners ±(1σ, 1σ, 1σ) of each three:
/// `1 + 4N + 2N(N − 1) + N(N − 1)(N − 2)/3` calls, which is 5, 13, 27 and 49 for one to four sources.
///
/// The slopes are the five-point differences, exact for a quartic. The steps are the measurement's own σ, not
/// a small number, on purpose: that is the range over which the function has to be smooth, and a function that
/// leaves its domain within 2σ gives NaN here, not a confident answer.
///
/// [`Through::higher`] is built from every third derivative, the mixed ones included, and from the fourth ones
/// `∂⁴/∂ξⱼ⁴` and `∂⁴/∂ξⱼ²∂ξₖ²`. A term like `ξⱼ³ξₖ` cannot be told from `ξⱼξₖ` at these points and counts as
/// curvature.
///
/// Three limits. A σ below about 1e-10 of its input leaves few digits in the differences (the linear σ is then good
/// to about 1e-16/relative σ, and [`Uncertain::nonlinearity`] grows in proportion); write the formula in
/// [`Uncertain`] instead. A fourth-order term in three or more sources at once, such as `ξ₁ξ₂ξ₃ξ₄`, is not looked
/// for. And a feature narrower than 1σ can fall between the points. [`monte_carlo`] finds the last two.
pub fn through<const N: usize, const K: usize, const M: usize>(
    mut f: impl FnMut([f64; K]) -> [f64; M],
    inputs: &[Uncertain<N>; K],
) -> Through<N, M> {
    let mut at = |xi: &[f64; N]| f(core::array::from_fn(|i| inputs[i].at(xi)));
    let zero = [0.0; N];
    let f0 = at(&zero);
    let mut out = f0.map(Uncertain::exact);
    // odd[m][k] = f(ξₖ = 1) − f(ξₖ = −1), and even[m][k] = f(1) + f(−1) − 2 f(0), formed from small numbers
    let (mut odd, mut even) = ([[0.0; N]; M], [[0.0; N]; M]);
    let mut high = [Higher::<N>::NONE; M];
    for k in 0..N {
        let mut step = |x: f64| {
            let mut xi = zero;
            xi[k] = x;
            at(&xi)
        };
        let (p1, m1, p2, m2) = (step(1.0), step(-1.0), step(2.0), step(-2.0));
        for m in 0..M {
            let (o1, o2) = (p1[m] - m1[m], p2[m] - m2[m]);
            let e1 = (p1[m] - f0[m]) + (m1[m] - f0[m]);
            let e2 = (p2[m] - f0[m]) + (m2[m] - f0[m]);
            out[m].d[k] = (8.0 * o1 - o2) / 12.0;
            out[m].h[k][k] = (16.0 * e1 - e2) / 12.0;
            high[m].third[k][k] = 0.5 * (o2 - 2.0 * o1);
            high[m].fourth[k][k] = e2 - 4.0 * e1;
            odd[m][k] = o1;
            even[m][k] = e1;
        }
    }
    for j in 0..N {
        for k in 0..j {
            let mut corner = |a: f64, b: f64| {
                let mut xi = zero;
                xi[j] = a;
                xi[k] = b;
                at(&xi)
            };
            let (pp, pm) = (corner(1.0, 1.0), corner(1.0, -1.0));
            let (mp, mm) = (corner(-1.0, 1.0), corner(-1.0, -1.0));
            for m in 0..M {
                let (pp, pm, mp, mm) = (pp[m], pm[m], mp[m], mm[m]);
                let c = 0.25 * ((pp - pm) - (mp - mm));
                out[m].h[j][k] = c;
                out[m].h[k][j] = c;
                high[m].third[j][k] = 0.5 * ((pp - mp) + (pm - mm)) - odd[m][j];
                high[m].third[k][j] = 0.5 * ((pp - pm) + (mp - mm)) - odd[m][k];
                let round = ((pp - f0[m]) + (mm - f0[m])) + ((pm - f0[m]) + (mp - f0[m]));
                let u = round - 2.0 * (even[m][j] + even[m][k]);
                high[m].fourth[j][k] = u;
                high[m].fourth[k][j] = u;
            }
        }
    }
    for i in 0..N {
        for j in 0..i {
            for k in 0..j {
                let mut both = |s: f64| {
                    let mut xi = zero;
                    (xi[i], xi[j], xi[k]) = (s, s, s);
                    at(&xi)
                };
                let (p, n) = (both(1.0), both(-1.0));
                for m in 0..M {
                    let (o, t) = (&odd[m], &high[m].third);
                    let pairs = (t[i][j] + t[j][i]) + (t[j][k] + t[k][j]) + (t[k][i] + t[i][k]);
                    let ijk = 0.5 * ((p[m] - n[m]) - (o[i] + o[j] + o[k]) - pairs);
                    high[m].triple = norm(&[high[m].triple, ijk]);
                }
            }
        }
    }
    let higher = core::array::from_fn(|m| {
        let (t, s) = (high[m].spread(), out[m].sigma());
        if t == 0.0 && s == 0.0 {
            0.0
        } else {
            t / s
        }
    });
    Through { out, higher }
}

/// The third and fourth derivatives of one result along the sources.
#[derive(Clone, Copy)]
struct Higher<const N: usize> {
    /// `third[j][k] = ∂³f/∂ξⱼ∂ξₖ²`.
    third: [[f64; N]; N],
    /// `√Σ (∂³f/∂ξᵢ∂ξⱼ∂ξₖ)²` over the triples `i > j > k`.
    triple: f64,
    /// `fourth[j][k] = ∂⁴f/∂ξⱼ²∂ξₖ²`.
    fourth: [[f64; N]; N],
}

impl<const N: usize> Higher<N> {
    const NONE: Self = Self {
        third: [[0.0; N]; N],
        triple: 0.0,
        fourth: [[0.0; N]; N],
    };

    /// The standard deviation of `Tᵢⱼₖξᵢξⱼξₖ/6 + Uᵢⱼₖₗξᵢξⱼξₖξₗ/24`. With `tᵢ = Tᵢⱼⱼ` and `uᵢ = Uᵢᵢⱼⱼ` (summed over `j`)
    /// the variance is `T:T/6 + |t|²/4 + U::U/24 + |u|²/8`: an odd and an even function of `ξ` are uncorrelated.
    fn spread(&self) -> f64 {
        let (t, u) = (&self.third, &self.fourth);
        let part = |a: &[[f64; N]; N], on: f64, off: f64, sum: f64| {
            let rows: [f64; N] = core::array::from_fn(|j| {
                norm(&core::array::from_fn::<f64, N, _>(|k| {
                    a[j][k] * if j == k { on } else { off }
                }))
            });
            let sums: [f64; N] = core::array::from_fn(|j| sum * a[j].iter().sum::<f64>());
            norm(&[norm(&rows), norm(&sums)])
        };
        // how often each derivative stands in the full contraction: Tⱼⱼⱼ once, Tⱼₖₖ 3 times, Tᵢⱼₖ 6 times;
        // Uⱼⱼⱼⱼ once, Uⱼⱼₖₖ 6 times, which the two halves of the symmetric table share
        let third = part(t, libm::sqrt(1.0 / 6.0), libm::sqrt(0.5), 0.5);
        let fourth = part(
            u,
            libm::sqrt(1.0 / 24.0),
            libm::sqrt(0.125),
            libm::sqrt(0.125),
        );
        norm(&[third, self.triple, fourth])
    }
}

/// What [`monte_carlo`] found.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spread {
    /// Mean of the finite draws. Its own standard error is `sigma/√(draws − outside)`.
    pub mean: f64,
    /// Standard deviation of the finite draws.
    pub sigma: f64,
    /// The 15.87% point: one σ below the median for a normal distribution.
    pub low: f64,
    /// The 50% point.
    pub median: f64,
    /// The 84.13% point.
    pub high: f64,
    /// How many draws there were.
    pub draws: usize,
    /// How many gave no finite answer, for example a radius inside a horizon or a speed above `c`. They are left
    /// out of everything above, so if this is not 0 the numbers describe only the inputs that make sense.
    pub outside: usize,
}

/// Sample a function of uncertain inputs: `buf.len()` draws of the sources, seeded by `seed`. `buf` is working
/// space; it holds the finite results in rising order afterwards, for other percentiles or a histogram.
///
/// It assumes nothing about the function, only that the inputs are normal. The statistical error of the mean is
/// `σ/√n`, of σ about `σ/√(2n)`: 0.7% at 10,000 draws.
///
/// The random numbers are SplitMix64 and Box–Muller through `libm`, so a seed gives the same bits everywhere.
pub fn monte_carlo<const N: usize, const K: usize>(
    mut f: impl FnMut([f64; K]) -> f64,
    inputs: &[Uncertain<N>; K],
    seed: u64,
    buf: &mut [f64],
) -> Spread {
    let mut rng = Normal {
        state: seed,
        spare: None,
    };
    let draws = buf.len();
    let mut n = 0;
    for _ in 0..draws {
        let xi: [f64; N] = core::array::from_fn(|_| rng.next());
        let y = f(core::array::from_fn(|i| inputs[i].at(&xi)));
        if y.is_finite() {
            buf[n] = y;
            n += 1;
        }
    }
    let good = &mut buf[..n];
    good.sort_unstable_by(f64::total_cmp);
    // Welford's update, which never subtracts two large sums
    let (mut mean, mut m2) = (0.0, 0.0);
    for (i, &y) in good.iter().enumerate() {
        let d = y - mean;
        mean += d / (i + 1) as f64;
        m2 += d * (y - mean);
    }
    let quantile = |p: f64| {
        if n == 0 {
            return f64::NAN;
        }
        let x = p * (n - 1) as f64;
        let i = x as usize;
        let j = if i + 1 < n { i + 1 } else { i };
        good[i] + (x - i as f64) * (good[j] - good[i])
    };
    const ONE_SIGMA: f64 = 0.158_655_253_931_457_05; // ½ erfc(1/√2)
    Spread {
        mean: if n == 0 { f64::NAN } else { mean },
        sigma: if n < 2 {
            f64::NAN
        } else {
            libm::sqrt(m2 / (n - 1) as f64)
        },
        low: quantile(ONE_SIGMA),
        median: quantile(0.5),
        high: quantile(1.0 - ONE_SIGMA),
        draws,
        outside: draws - n,
    }
}

/// Independent standard normal numbers: SplitMix64 (Steele, Lea & Flood 2014) through Box and Muller's transform.
struct Normal {
    state: u64,
    spare: Option<f64>,
}

impl Normal {
    fn uniform(&mut self) -> f64 {
        self.state = self.state.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^= z >> 31;
        // (0, 1]: the logarithm below must not see 0
        ((z >> 11) + 1) as f64 * (1.0 / (1u64 << 53) as f64)
    }
    fn next(&mut self) -> f64 {
        if let Some(x) = self.spare.take() {
            return x;
        }
        let r = libm::sqrt(-2.0 * libm::log(self.uniform()));
        let a = 2.0 * core::f64::consts::PI * self.uniform();
        self.spare = Some(r * libm::sin(a));
        r * libm::cos(a)
    }
}
