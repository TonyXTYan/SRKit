//! Exact causal decisions on stored integer times.
//!
//! Geometry in this crate is floating point, which is right for drawing and wrong for deciding. "Has this
//! signal arrived by tick n?" and "is event B inside A's light cone?" are answered here in integer arithmetic:
//! times are whole milliseconds ([`crate::time::Timestamp`]) and positions are whole metres on a grid
//! ([`GridVec`]). The speed of light is exactly 299,792,458 m/s, so
//!
//! ```text
//! arrived  <=>  c * dt_ms >= 1000 * |dx_m|  <=>  (c * dt_ms)² >= 10⁶ * (dx² + dy² + dz²)
//! ```
//!
//! holds or fails with no rounding at all. This is the "exact predicates, inexact constructions" split of
//! computational geometry: compute where things are in floating point, round the endpoints to the grid, then
//! decide exactly.
//!
//! By default the grid is one metre and the tick one millisecond, in which light covers about 300 km: rounding
//! a position to the grid moves an arrival by at most one part in 300,000 of a tick. Neither is fixed. A
//! [`Resolution`] names any tick and any grid spacing, the `_at` functions take one, and a [`Clock`] holds a
//! resolution together with a width (384, 512, 768 or 1,024 bits), so that an application chooses all three once
//! and calls the same methods whatever it chose.

use bnum::BUint;

use crate::{
    time::{Duration, Timestamp},
    Error,
};

/// Speed of light in metres per second, exactly.
pub const C_METRES_PER_SECOND: u64 = 299_792_458;

/// The working width for squared quantities. At the finest resolution allowed (10¹² ticks to the second) the
/// largest is `10²⁴ * 3 * (2^127)²`, about 2^336: 512 bits hold it with room to spare.
type Wide = BUint<8>;

/// A displacement in whole metres. `i128` metres span 1.8 × 10²² light-years each way.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub struct GridVec {
    pub x: i128,
    pub y: i128,
    pub z: i128,
}

impl GridVec {
    pub const ZERO: Self = Self::new(0, 0, 0);
    pub const fn new(x: i128, y: i128, z: i128) -> Self {
        Self { x, y, z }
    }
    /// Round a floating-point displacement in metres to the grid (to nearest, ties away from zero).
    pub fn from_metres(x: f64, y: f64, z: f64) -> Result<Self, Error> {
        let conv = |v: f64| {
            if !v.is_finite() || v.abs() >= 1.7e38 {
                Err(Error::Overflow)
            } else {
                Ok(libm::round(v) as i128)
            }
        };
        Ok(Self::new(conv(x)?, conv(y)?, conv(z)?))
    }
    /// Round a floating-point displacement in metres to the grid of `res` (to nearest, ties away from zero).
    /// A float holds 53 bits: beyond 9e15 grid steps it no longer names a single step, so far positions should
    /// be kept as integers and built with [`GridVec::new`] or [`GridVec::from_decimal`].
    pub fn from_metres_at(res: Resolution, x: f64, y: f64, z: f64) -> Result<Self, Error> {
        let g = res.grid_per_metre as f64;
        Self::from_metres(x * g, y * g, z * g)
    }
    /// Parse three signed decimal integers of grid steps, separated by commas: `"40175000000000000,-3,77"`.
    pub fn from_decimal(text: &str) -> Result<Self, Error> {
        let mut parts = text.split(',');
        let mut next = || -> Result<i128, Error> {
            let part = parts.next().ok_or(Error::InvalidInput)?;
            let digits = part.strip_prefix('-').unwrap_or(part);
            if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
                return Err(Error::InvalidInput);
            }
            part.parse::<i128>().map_err(|_| Error::Overflow)
        };
        let v = Self::new(next()?, next()?, next()?);
        if parts.next().is_some() {
            return Err(Error::InvalidInput);
        }
        Ok(v)
    }
    /// The displacement from `self` to `other`.
    pub fn to(self, other: Self) -> Result<Self, Error> {
        Ok(Self::new(
            other.x.checked_sub(self.x).ok_or(Error::Overflow)?,
            other.y.checked_sub(self.y).ok_or(Error::Overflow)?,
            other.z.checked_sub(self.z).ok_or(Error::Overflow)?,
        ))
    }
    /// Squared length in square metres, exactly.
    fn norm_squared(self) -> Wide {
        let sq = |v: i128| {
            let w = wide_from_u128(v.unsigned_abs());
            w * w
        };
        sq(self.x) + sq(self.y) + sq(self.z)
    }
    /// The sum of the absolute components, which is never less than the length.
    fn l1(self) -> Wide {
        wide_from_u128(self.x.unsigned_abs())
            + wide_from_u128(self.y.unsigned_abs())
            + wide_from_u128(self.z.unsigned_abs())
    }
}

fn wide_from_u128(v: u128) -> Wide {
    let mut digits = [0u64; 8];
    digits[0] = v as u64;
    digits[1] = (v >> 64) as u64;
    Wide::from_digits(digits)
}

/// Copy a magnitude into the working width, or `None` if it does not fit in 512 bits.
fn widen<const N: usize>(v: BUint<N>) -> Option<Wide> {
    let src = v.digits();
    let mut digits = [0u64; 8];
    for (i, d) in src.iter().enumerate() {
        if i < 8 {
            digits[i] = *d;
        } else if *d != 0 {
            return None;
        }
    }
    Some(Wide::from_digits(digits))
}

fn narrow<const N: usize>(v: Wide) -> Option<BUint<N>> {
    let src = v.digits();
    let mut digits = [0u64; N];
    for (i, d) in src.iter().enumerate() {
        if i < N {
            digits[i] = *d;
        } else if *d != 0 {
            return None;
        }
    }
    Some(BUint::from_digits(digits))
}

/// The smallest integer whose square is at least `v`.
fn isqrt_ceil(v: Wide) -> Wide {
    if v == Wide::ZERO {
        return Wide::ZERO;
    }
    // Newton's iteration from above converges to floor(sqrt(v)).
    let bits = v.bits();
    let mut x = Wide::ONE << bits.div_ceil(2);
    loop {
        let y = (x + v / x) >> 1;
        if y >= x {
            break;
        }
        x = y;
    }
    if x * x == v {
        x
    } else {
        x + Wide::ONE
    }
}

/// How two events on the grid are related, exactly.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Causal {
    /// The later event is strictly inside the earlier one's light cone.
    Timelike,
    /// Light from the earlier event reaches the later one exactly.
    Null,
    /// Neither event can influence the other.
    Spacelike,
}

/// What one tick of the clock and one step of the grid are.
///
/// The game stores milliseconds on a metre grid ([`Resolution::MILLISECOND_METRE`]), and the functions without
/// `_at` in their name assume it. The `_at` functions take any resolution, for trying finer clocks (R71.4).
///
/// The grid must be much finer than the distance light covers in a tick, or rounding a position to the grid
/// moves an arrival by whole ticks: see [`Resolution::light_steps_per_tick`]. A nanosecond tick on a metre grid
/// fails that (light covers 0.3 m in a nanosecond); a nanosecond needs a millimetre grid.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Resolution {
    ticks_per_second: u64,
    grid_per_metre: u64,
    /// The speed of light the clock enforces, in whole metres per second: SI by default, slower for a game
    /// world with a slow `c` (see [`Resolution::with_c`]).
    c_metres_per_second: u64,
}

impl Resolution {
    /// Milliseconds and metres: light crosses 299,792 grid steps in a tick. `i128` metres span 1.8e22 ly.
    pub const MILLISECOND_METRE: Self = Self {
        ticks_per_second: 1_000,
        grid_per_metre: 1,
        c_metres_per_second: C_METRES_PER_SECOND,
    };
    /// Microseconds and metres: light crosses 300 grid steps in a tick.
    pub const MICROSECOND_METRE: Self = Self {
        ticks_per_second: 1_000_000,
        grid_per_metre: 1,
        c_metres_per_second: C_METRES_PER_SECOND,
    };
    /// Nanoseconds and millimetres: light crosses 300 grid steps in a tick. `i128` millimetres span 1.8e19 ly.
    pub const NANOSECOND_MILLIMETRE: Self = Self {
        ticks_per_second: 1_000_000_000,
        grid_per_metre: 1_000,
        c_metres_per_second: C_METRES_PER_SECOND,
    };

    /// A resolution of `ticks_per_second` ticks to the second and `grid_per_metre` grid steps to the metre.
    /// Both must be at least 1; the tick no finer than a picosecond and the grid no finer than a micrometre,
    /// which keeps every intermediate product within 512 bits.
    pub const fn new(ticks_per_second: u64, grid_per_metre: u64) -> Result<Self, Error> {
        if ticks_per_second == 0
            || grid_per_metre == 0
            || ticks_per_second > 1_000_000_000_000
            || grid_per_metre > 1_000_000
        {
            return Err(Error::InvalidInput);
        }
        Ok(Self {
            ticks_per_second,
            grid_per_metre,
            c_metres_per_second: C_METRES_PER_SECOND,
        })
    }
    /// The same clock with light slowed to `c` metres per second (`1 <= c <= 299 792 458`): every causal test
    /// and arrival time then uses that speed, exactly. For a game world with a slow `c`; the physics is SR
    /// with that `c` in place of the real one.
    pub const fn with_c(self, c_metres_per_second: u64) -> Result<Self, Error> {
        if c_metres_per_second == 0 || c_metres_per_second > C_METRES_PER_SECOND {
            return Err(Error::InvalidInput);
        }
        Ok(Self {
            c_metres_per_second,
            ..self
        })
    }
    /// The speed of light this clock enforces, in metres per second.
    pub const fn c_metres_per_second(self) -> u64 {
        self.c_metres_per_second
    }
    pub const fn ticks_per_second(self) -> u64 {
        self.ticks_per_second
    }
    pub const fn grid_per_metre(self) -> u64 {
        self.grid_per_metre
    }
    /// The length of one tick in seconds.
    pub fn tick_seconds(self) -> f64 {
        1.0 / self.ticks_per_second as f64
    }
    /// The length of one grid step in metres.
    pub fn grid_metres(self) -> f64 {
        1.0 / self.grid_per_metre as f64
    }
    /// How many grid steps light covers in one tick. Rounding a position to the grid moves an arrival by up to
    /// one part in this many of a tick, so it should be large (hundreds or more).
    pub fn light_steps_per_tick(self) -> f64 {
        self.c_metres_per_second as f64 * self.grid_per_metre as f64 / self.ticks_per_second as f64
    }
}

/// Compare `c * |dt|` with `|dx|` exactly, in ticks and grid steps: the sign of
/// `(c g dt)² - (f |dx|)²`, where `f` is ticks per second and `g` grid steps per metre.
fn compare<const N: usize>(res: Resolution, dt: BUint<N>, dx: GridVec) -> core::cmp::Ordering {
    match compare_narrow(res, dt.digits(), dx) {
        Some(order) => order,
        None => compare_wide(res, dt, dx),
    }
}

/// The same decision in 128-bit words, for the usual case where the light-crossing bound `f * |dx|₁` fits in
/// 128 bits (any displacement under about 2^127 / f grid steps per axis, e.g. 1.8 x 10¹⁹ light-years at a
/// millisecond and a metre). Then `c g dt` is either above the bound (timelike, as in [`compare_wide`]) or
/// below 2^128, so both squares fit in 258 bits and are compared exactly with no 512-bit arithmetic.
/// `None` when the bound does not fit; the caller then takes the wide path.
fn compare_narrow(res: Resolution, dt: &[u64], dx: GridVec) -> Option<core::cmp::Ordering> {
    if dt.iter().skip(2).any(|&d| d != 0) {
        return Some(core::cmp::Ordering::Greater).filter(|_| narrow_bound(res, dx).is_some());
    }
    let dt = u128::from(dt[0]) | (u128::from(dt.get(1).copied().unwrap_or(0)) << 64);
    let rate = u128::from(res.ticks_per_second);
    let bound = narrow_bound(res, dx)?;
    let speed = u128::from(res.c_metres_per_second) * u128::from(res.grid_per_metre);
    let lhs = match dt.checked_mul(speed) {
        Some(lhs) if lhs <= bound => lhs,
        _ => return Some(core::cmp::Ordering::Greater),
    };
    // each |x_i| f is at most the bound, so fits
    let mut rhs = U258::ZERO;
    for v in [dx.x, dx.y, dx.z] {
        rhs = rhs.add(square_u128(v.unsigned_abs() * rate));
    }
    Some(U258::ZERO.add(square_u128(lhs)).cmp(&rhs))
}

/// `f * |dx|₁` if it fits in 128 bits.
fn narrow_bound(res: Resolution, dx: GridVec) -> Option<u128> {
    dx.x.unsigned_abs()
        .checked_add(dx.y.unsigned_abs())?
        .checked_add(dx.z.unsigned_abs())?
        .checked_mul(u128::from(res.ticks_per_second))
}

/// A sum of up to three 256-bit squares: (top, high, low) words, compared in that order.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct U258 {
    top: u32,
    hi: u128,
    lo: u128,
}
impl U258 {
    const ZERO: Self = Self {
        top: 0,
        hi: 0,
        lo: 0,
    };
    fn add(self, (hi, lo): (u128, u128)) -> Self {
        let (lo, c0) = self.lo.overflowing_add(lo);
        let (hi, c1) = self.hi.overflowing_add(hi);
        let (hi, c2) = hi.overflowing_add(u128::from(c0));
        Self {
            top: self.top + u32::from(c1) + u32::from(c2),
            hi,
            lo,
        }
    }
}

/// `a²` as (high, low) 128-bit words.
fn square_u128(a: u128) -> (u128, u128) {
    const M: u128 = u64::MAX as u128;
    let (a1, a0) = (a >> 64, a & M);
    let p00 = a0 * a0;
    let p01 = a0 * a1;
    let p11 = a1 * a1;
    // the two cross terms are equal: 2 p01, split so that nothing overflows
    let mid = (p00 >> 64) + 2 * (p01 & M);
    let lo = (p00 & M) | (mid << 64);
    let hi = p11 + 2 * (p01 >> 64) + (mid >> 64);
    (hi, lo)
}

/// The decision at the full working width; correct for every input.
fn compare_wide<const N: usize>(res: Resolution, dt: BUint<N>, dx: GridVec) -> core::cmp::Ordering {
    let speed = Wide::from_digit(res.c_metres_per_second) * Wide::from_digit(res.grid_per_metre);
    let rate = Wide::from_digit(res.ticks_per_second);
    // A wait longer than light needs to cross the L1 distance is certainly long enough, and anything shorter
    // fits the working width with room for its square.
    let bound = dx.l1() * rate;
    let lhs = match widen(dt).and_then(|w| w.checked_mul(speed)) {
        Some(lhs) if lhs <= bound => lhs,
        _ => return core::cmp::Ordering::Greater,
    };
    let rhs = dx.norm_squared() * rate * rate;
    (lhs * lhs).cmp(&rhs)
}

/// Classify the separation between two events `dt` apart in time and `dx` apart in space, at a resolution.
pub fn classify_at<const N: usize>(res: Resolution, dt: Duration<N>, dx: GridVec) -> Causal {
    match compare(res, dt.magnitude_millis(), dx) {
        core::cmp::Ordering::Greater => Causal::Timelike,
        core::cmp::Ordering::Equal => Causal::Null,
        core::cmp::Ordering::Less => Causal::Spacelike,
    }
}

/// Classify the separation between two events `dt` milliseconds apart in time and `dx` metres apart in space.
pub fn classify<const N: usize>(dt: Duration<N>, dx: GridVec) -> Causal {
    classify_at(Resolution::MILLISECOND_METRE, dt, dx)
}

/// Whether a signal emitted at `emission` has reached a point `dx` away by the tick `now`, at a resolution.
/// Exact.
pub fn arrived_at<const N: usize>(
    res: Resolution,
    emission: Timestamp<N>,
    now: Timestamp<N>,
    dx: GridVec,
) -> bool {
    if now < emission {
        return false;
    }
    let dt = now.signed_duration_since(emission).magnitude_millis();
    compare(res, dt, dx) != core::cmp::Ordering::Less
}

/// Whether a signal emitted at `emission` has reached a point `dx` metres away by the millisecond `now`. Exact.
pub fn arrived<const N: usize>(emission: Timestamp<N>, now: Timestamp<N>, dx: GridVec) -> bool {
    arrived_at(Resolution::MILLISECOND_METRE, emission, now, dx)
}

/// The light-travel time over `dx`, rounded up to whole ticks: the smallest `n` with `c g n >= f |dx|`. Exact,
/// by an integer square root.
pub fn light_ticks_at<const N: usize>(res: Resolution, dx: GridVec) -> Result<Duration<N>, Error> {
    // c g n >= sqrt(f² |dx|²) and c g n is an integer, so c g n >= ceil(sqrt(...)).
    let rate = Wide::from_digit(res.ticks_per_second);
    let s = isqrt_ceil(dx.norm_squared() * rate * rate);
    let speed = Wide::from_digit(res.c_metres_per_second) * Wide::from_digit(res.grid_per_metre);
    let n = s.div_ceil(speed);
    let magnitude = narrow::<N>(n).ok_or(Error::Overflow)?;
    Ok(Duration::from_parts(false, magnitude))
}

/// The light-travel time over `dx` metres, rounded up to whole milliseconds.
pub fn light_ticks<const N: usize>(dx: GridVec) -> Result<Duration<N>, Error> {
    light_ticks_at(Resolution::MILLISECOND_METRE, dx)
}

/// The first tick at which a signal emitted at `emission` has reached a fixed point `dx` away, at a resolution.
pub fn first_arrival_at<const N: usize>(
    res: Resolution,
    emission: Timestamp<N>,
    dx: GridVec,
) -> Result<Timestamp<N>, Error> {
    emission.checked_add(light_ticks_at::<N>(res, dx)?)
}

/// The first millisecond at which a signal emitted at `emission` has reached a fixed point `dx` metres away.
pub fn first_arrival<const N: usize>(
    emission: Timestamp<N>,
    dx: GridVec,
) -> Result<Timestamp<N>, Error> {
    first_arrival_at(Resolution::MILLISECOND_METRE, emission, dx)
}

/// The first tick at which a signal reaches a **moving** receiver, settled exactly from a floating-point
/// estimate.
///
/// `displacement_at(tick)` gives the receiver's position relative to the emission point at that tick, on the
/// grid (evaluate the receiver's worldline in floating point and round). Starting from `estimate`, the search
/// steps back while the signal has already arrived and forward until it has, so the result is the first tick
/// that passes the exact check `c dt >= |dx|`: it can never be a tick early. `guard` bounds the number of steps
/// each way and must be at least 1: confirming an estimate that is already right takes one step back, and an
/// estimate `k` ticks late takes `k + 1`. An estimate further off than that returns [`Error::PrecisionLoss`].
///
/// For a receiver slower than light the check, once true, stays true, so the answer is unique up to the
/// rounding of positions to the grid.
pub fn settle_arrival<const N: usize, F>(
    emission: Timestamp<N>,
    estimate: Timestamp<N>,
    guard: u32,
    displacement_at: F,
) -> Result<Timestamp<N>, Error>
where
    F: FnMut(Timestamp<N>) -> Result<GridVec, Error>,
{
    settle_arrival_at(
        Resolution::MILLISECOND_METRE,
        emission,
        estimate,
        guard,
        displacement_at,
    )
}

/// As [`settle_arrival`], at any resolution: ticks and grid steps are those of `res`.
pub fn settle_arrival_at<const N: usize, F>(
    res: Resolution,
    emission: Timestamp<N>,
    estimate: Timestamp<N>,
    guard: u32,
    mut displacement_at: F,
) -> Result<Timestamp<N>, Error>
where
    F: FnMut(Timestamp<N>) -> Result<GridVec, Error>,
{
    let one = Duration::<N>::from_unsigned_millis(1);
    let mut tick = if estimate < emission {
        emission
    } else {
        estimate
    };
    if arrived_at(res, emission, tick, displacement_at(tick)?) {
        for _ in 0..guard {
            if tick == emission {
                return Ok(tick);
            }
            let earlier = tick.checked_sub(one)?;
            if !arrived_at(res, emission, earlier, displacement_at(earlier)?) {
                return Ok(tick);
            }
            tick = earlier;
        }
    } else {
        for _ in 0..guard {
            tick = tick.checked_add(one)?;
            if arrived_at(res, emission, tick, displacement_at(tick)?) {
                return Ok(tick);
            }
        }
    }
    Err(Error::PrecisionLoss)
}

/// A stored clock: a width and a resolution, chosen together.
///
/// `N` is the number of 64-bit limbs, so the width is `64 N` bits: [`Clock384`], [`Clock512`], [`Clock768`] and
/// [`Clock1024`] name the four that are tested and benchmarked. The resolution is any tick from a second to a
/// picosecond on any grid from a metre to a micrometre ([`Resolution::new`]). Every method is the exact check of
/// this module at that width and resolution, so an application picks one clock, keeps it in a constant and is
/// done:
///
/// ```
/// use srkit_core::causal::{Clock, Clock768, GridVec, Resolution};
/// use srkit_core::time::Time768;
///
/// const CLOCK: Clock768 = Clock::new(Resolution::NANOSECOND_MILLIMETRE);
/// let sent = Time768::from_decimal("3000000000000000000000000000000000000000").unwrap();
/// let away = GridVec::new(299_792_458_000, 0, 0); // one light-second, in millimetres
/// let heard = CLOCK.first_arrival(sent, away).unwrap();
/// assert_eq!(heard.duration_since(sent).unwrap().to_string(), "1000000000"); // a second of nanoseconds
/// assert!(CLOCK.arrived(sent, heard, away));
/// ```
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Clock<const N: usize> {
    resolution: Resolution,
}

/// A 384-bit clock.
pub type Clock384 = Clock<6>;
/// A 512-bit clock.
pub type Clock512 = Clock<8>;
/// A 768-bit clock.
pub type Clock768 = Clock<12>;
/// A 1,024-bit clock.
pub type Clock1024 = Clock<16>;

impl<const N: usize> Clock<N> {
    /// The width in bits.
    pub const BITS: u32 = 64 * N as u32;

    /// A clock of this width at `resolution`.
    pub const fn new(resolution: Resolution) -> Self {
        Self { resolution }
    }
    /// Milliseconds on a metre grid, the default.
    pub const fn millisecond_metre() -> Self {
        Self::new(Resolution::MILLISECOND_METRE)
    }
    pub const fn resolution(self) -> Resolution {
        self.resolution
    }
    /// The width in bits.
    pub const fn bits(self) -> u32 {
        Self::BITS
    }
    /// The base-10 logarithm of the longest time the clock can hold, in Julian years: 100 means 10¹⁰⁰ years.
    pub fn reach_log10_years(self) -> f64 {
        const LOG10_2: f64 = core::f64::consts::LOG10_2;
        Self::BITS as f64 * LOG10_2
            - libm::log10(self.resolution.ticks_per_second as f64)
            - libm::log10(31_557_600.0)
    }
    /// A displacement in metres rounded to this clock's grid (see [`GridVec::from_metres_at`]).
    pub fn grid(self, x: f64, y: f64, z: f64) -> Result<GridVec, Error> {
        GridVec::from_metres_at(self.resolution, x, y, z)
    }
    /// A whole number of seconds as a duration of this clock's ticks. For more than 2^64 seconds (5.8e11
    /// years), multiply a full-width count by [`Resolution::ticks_per_second`] and use
    /// [`Duration::from_raw_ticks`].
    pub fn seconds(self, seconds: u64) -> Result<Duration<N>, Error> {
        BUint::<N>::from_digit(seconds)
            .checked_mul(BUint::from_digit(self.resolution.ticks_per_second))
            .map(|ticks| Duration::from_parts(false, ticks))
            .ok_or(Error::Overflow)
    }
    /// A duration in seconds; `PrecisionLoss` beyond 2^53 ticks.
    pub fn local_seconds(self, duration: Duration<N>) -> Result<f64, Error> {
        duration.local_seconds_at(self.resolution)
    }
    /// `later - earlier` in seconds, subtracted exactly first; `PrecisionLoss` beyond 2^53 ticks.
    pub fn local_seconds_between(
        self,
        later: Timestamp<N>,
        earlier: Timestamp<N>,
    ) -> Result<f64, Error> {
        later.local_seconds_since_at(self.resolution, earlier)
    }
    /// The exact phase of `t` in a period of whole ticks, in seconds.
    pub fn phase_seconds(self, t: Timestamp<N>, period_ticks: u64) -> Result<f64, Error> {
        t.phase_seconds_at(self.resolution, period_ticks)
    }
    /// See [`classify_at`].
    pub fn classify(self, dt: Duration<N>, dx: GridVec) -> Causal {
        classify_at(self.resolution, dt, dx)
    }
    /// See [`arrived_at`].
    pub fn arrived(self, emission: Timestamp<N>, now: Timestamp<N>, dx: GridVec) -> bool {
        arrived_at(self.resolution, emission, now, dx)
    }
    /// See [`light_ticks_at`].
    pub fn light_ticks(self, dx: GridVec) -> Result<Duration<N>, Error> {
        light_ticks_at(self.resolution, dx)
    }
    /// See [`first_arrival_at`].
    pub fn first_arrival(self, emission: Timestamp<N>, dx: GridVec) -> Result<Timestamp<N>, Error> {
        first_arrival_at(self.resolution, emission, dx)
    }
    /// See [`settle_arrival_at`].
    pub fn settle_arrival<F>(
        self,
        emission: Timestamp<N>,
        estimate: Timestamp<N>,
        guard: u32,
        displacement_at: F,
    ) -> Result<Timestamp<N>, Error>
    where
        F: FnMut(Timestamp<N>) -> Result<GridVec, Error>,
    {
        settle_arrival_at(self.resolution, emission, estimate, guard, displacement_at)
    }
}

#[cfg(test)]
mod narrow_tests {
    //! The 128-bit path must decide exactly as the wide path does wherever it answers.
    use super::*;
    use core::cmp::Ordering;
    use proptest::prelude::*;

    fn resolutions() -> [Resolution; 5] {
        [
            Resolution::MILLISECOND_METRE,
            Resolution::MICROSECOND_METRE,
            Resolution::NANOSECOND_MILLIMETRE,
            Resolution::new(1_000_000_000_000, 1).unwrap(),
            Resolution::MILLISECOND_METRE.with_c(30).unwrap(),
        ]
    }

    fn same(res: Resolution, dt: u128, dx: GridVec) {
        let wide = compare_wide(res, BUint::<6>::from(dt), dx);
        let digits = BUint::<6>::from(dt);
        match compare_narrow(res, digits.digits(), dx) {
            Some(o) => assert_eq!(o, wide, "{res:?} dt {dt} dx {dx:?}"),
            None => assert!(narrow_bound(res, dx).is_none()),
        }
    }

    #[test]
    fn null_and_neighbours_agree() {
        // light exactly at the point: c g dt = f |x| along an axis, and one tick either side
        for res in resolutions() {
            let (c, g, f) = (
                u128::from(res.c_metres_per_second()),
                u128::from(res.grid_per_metre()),
                u128::from(res.ticks_per_second()),
            );
            for k in [1u128, 7, 1_000_003, 1 << 40, 1 << 60] {
                let dt = f * k;
                let x = (c * g * k) as i128;
                for d in [dt - 1, dt, dt + 1] {
                    same(res, d, GridVec::new(x, 0, 0));
                    same(res, d, GridVec::new(0, -x, 0));
                }
                if narrow_bound(res, GridVec::new(x, 0, 0)).is_some() {
                    assert_eq!(
                        compare_narrow(res, BUint::<6>::from(dt).digits(), GridVec::new(x, 0, 0)),
                        Some(Ordering::Equal)
                    );
                }
            }
        }
    }

    #[test]
    fn edges_of_the_narrow_range() {
        for res in resolutions() {
            let f = u128::from(res.ticks_per_second());
            let top = (u128::MAX / f / 3) as i128;
            for dx in [
                GridVec::new(top, top, top),
                GridVec::new(top + 1, top, top),
                GridVec::new(i128::MAX, 0, 0),
                GridVec::new(i128::MIN, i128::MIN, 1),
            ] {
                for dt in [0u128, 1, u128::MAX / 2, u128::MAX] {
                    same(res, dt, dx);
                }
            }
        }
    }

    proptest! {
        #![proptest_config(ProptestConfig::with_cases(20_000))]
        #[test]
        fn narrow_matches_wide(r in 0usize..5, shift in 0u32..127, dt in any::<u128>(), x in any::<i128>(), y in any::<i128>(), z in any::<i128>(), near in any::<bool>()) {
            let res = resolutions()[r];
            // most cases near the light cone, where the decision is close
            let (x, y, z) = (x >> shift, y >> shift.min(126), z >> shift.min(126));
            let dt = if near {
                let len = ((x as f64).powi(2) + (y as f64).powi(2) + (z as f64).powi(2)).sqrt();
                let ticks = len * res.ticks_per_second() as f64 / (res.c_metres_per_second() as f64 * res.grid_per_metre() as f64);
                (ticks as u128).wrapping_add(dt % 5).wrapping_sub(2)
            } else {
                dt >> (shift / 2)
            };
            same(res, dt, GridVec::new(x, y, z));
        }
    }
}
