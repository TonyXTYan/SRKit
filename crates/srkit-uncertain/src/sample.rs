//! Pushing a spread through a function that knows nothing about uncertainty: by finite steps ([`through`]) and by
//! sampling ([`monte_carlo`]).

use crate::jet::{norm, Uncertain, LIMIT};

/// What [`through`] returns: each result as an [`Uncertain`] in the same sources as the inputs, so results can be
/// combined further, and the size of the third order.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Through<const N: usize, const M: usize> {
    /// The results.
    pub out: [Uncertain<N>; M],
    /// For each result, the relative change of σ that its third derivatives along the sources make. For one
    /// source, `gξ + tξ³/6` has variance `g² + gt + 5t²/12`, so σ changes by `t/2g` of itself.
    pub cubic: [f64; M],
}

impl<const N: usize, const M: usize> Through<N, M> {
    /// Whether the linear σ of result `m` can be used: second order ([`Uncertain::is_linear`]) and third order both
    /// within [`LIMIT`], and the function finite out to 2σ along every source.
    pub fn is_linear(&self, m: usize) -> bool {
        self.out[m].is_linear() && self.cubic[m] <= LIMIT
    }
}

/// Push `inputs` through any `f64` function, such as one of SRKit's own, by evaluating it at 0, ±1σ and ±2σ along
/// each source and at the corners (±1σ, ±1σ) of each pair: `1 + 4N + 2N(N − 1)` calls.
///
/// The derivatives are the five-point differences, exact for a quartic. The steps are the measurement's own σ, not
/// a small number, on purpose: that is the range over which the function has to be smooth, and a function that
/// leaves its domain within 2σ gives NaN here, not a confident answer.
///
/// Two limits. A σ below about 1e-10 of its input leaves few digits in the differences (the linear σ is then good to
/// about 1e-16/relative σ, and [`Uncertain::nonlinearity`] grows in proportion); write the formula in
/// [`Uncertain`] instead. And a feature narrower than 1σ can fall between the points; [`monte_carlo`] finds it.
pub fn through<const N: usize, const K: usize, const M: usize>(
    mut f: impl FnMut([f64; K]) -> [f64; M],
    inputs: &[Uncertain<N>; K],
) -> Through<N, M> {
    let mut at = |xi: &[f64; N]| f(core::array::from_fn(|i| inputs[i].at(xi)));
    let zero = [0.0; N];
    let f0 = at(&zero);
    let mut out = f0.map(Uncertain::exact);
    let mut third = [[0.0; N]; M];
    for k in 0..N {
        let mut step = |x: f64| {
            let mut xi = zero;
            xi[k] = x;
            at(&xi)
        };
        let (p1, m1, p2, m2) = (step(1.0), step(-1.0), step(2.0), step(-2.0));
        for m in 0..M {
            let (o1, o2) = (p1[m] - m1[m], p2[m] - m2[m]);
            // second differences about f0, each formed from small numbers
            let e1 = (p1[m] - f0[m]) + (m1[m] - f0[m]);
            let e2 = (p2[m] - f0[m]) + (m2[m] - f0[m]);
            out[m].d[k] = (8.0 * o1 - o2) / 12.0;
            out[m].h[k][k] = (16.0 * e1 - e2) / 12.0;
            third[m][k] = 0.5 * (0.5 * (o2 - 2.0 * o1));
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
                let c = 0.25 * ((pp[m] - pm[m]) - (mp[m] - mm[m]));
                out[m].h[j][k] = c;
                out[m].h[k][j] = c;
            }
        }
    }
    let cubic = core::array::from_fn(|m| {
        let (t, s) = (norm(&third[m]), out[m].sigma());
        if t == 0.0 && s == 0.0 {
            0.0
        } else {
            t / s
        }
    });
    Through { out, cubic }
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
