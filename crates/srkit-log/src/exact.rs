//! Arrivals on the integer clock.
//!
//! The worldline gives an arrival time in floating point. The engine stores time as whole milliseconds and must
//! never deliver a signal a tick early. [`arrival_tick`] takes the floating-point answer as an estimate and
//! settles it with the exact integer check `c dt >= |dx|` from [`srkit_core::causal`].
//!
//! The receiver's clock runs in whole ticks, but an event may happen between two of them, at `E + a` ticks with
//! `0 < a < 1`. Moving it to a whole tick gives a wrong answer about half the time: if light needs `D + b` ticks
//! (`0 < b < 1`), the first tick after its arrival is `E + D + ceil(a + b)`, while an emission moved down to `E`
//! gives `E + D + 1`, a tick early when `a + b > 1`, and one moved up to `E + 1` gives `E + D + 2`, a tick late when
//! `a + b <= 1`. So the fraction is kept, as a whole number of 2^-29ths of a tick, and enters
//! the same integer check.

use srkit_core::{
    causal::{self, GridVec, Resolution},
    kinematics::Event,
    time::{Duration, Time384, Timestamp},
    units::Units,
    worldline::Worldline,
    Error,
};

/// How a floating-point scene maps onto the integer clock and the metre grid.
#[derive(Clone, Copy, Debug)]
pub struct Frame<const N: usize> {
    /// The stored tick at which the scene's coordinate time is `t_epoch`.
    pub epoch: Timestamp<N>,
    /// The scene's coordinate time at the epoch tick.
    pub t_epoch: f64,
    /// The scene's units (its unit of time in seconds).
    pub units: Units,
}

impl<const N: usize> Frame<N> {
    /// The scene's coordinate time at a tick. The difference from the epoch is taken in integers first.
    pub fn time_at(&self, tick: Timestamp<N>) -> Result<f64, Error> {
        Ok(self.t_epoch
            + self
                .units
                .time_from_si(tick.local_seconds_since(self.epoch)?))
    }
    /// The tick at or after a scene time (rounded up to a whole millisecond).
    pub fn tick_at(&self, t: f64) -> Result<Timestamp<N>, Error> {
        let ms = libm_ceil(self.units.time_to_si(t - self.t_epoch) * 1e3);
        if !ms.is_finite() || ms.abs() > 9.0e15 {
            return Err(Error::PrecisionLoss);
        }
        self.epoch.checked_add(Duration::from_millis(ms as i64))
    }
    /// A scene position on the metre grid.
    pub fn grid(&self, x: srkit_core::Vec3) -> Result<GridVec, Error> {
        let m = self.units.length_m();
        GridVec::from_metres(x.x * m, x.y * m, x.z * m)
    }
}

fn libm_ceil(x: f64) -> f64 {
    x.ceil()
}

/// An event's time is held to `1 / SUBTICKS` of a tick, 1.9 picoseconds, in which light covers 0.6 mm: far finer than
/// the metre grid its place is rounded to. A power of two, so that splitting a float into ticks and subticks is
/// exact, and the largest one at which a tick still divides into no less than a picosecond, the finest that
/// [`Resolution`] takes.
const SUBTICKS: u64 = 1 << SUBTICK_BITS;
const SUBTICK_BITS: u32 = 29;

/// An event's time on the clock: a whole tick, and how many [`SUBTICKS`] after it (fewer than one tick's worth).
///
/// An event at the scene time of a tick ([`Frame::time_at`]) is on that tick, whatever the conversion rounds to.
/// Any other is rounded up to the next subtick, so that rounding the emission cannot make the signal early.
fn emission<const N: usize>(frame: &Frame<N>, t: f64) -> Result<(Timestamp<N>, u64), Error> {
    let ms = frame.units.time_to_si(t - frame.t_epoch) * 1e3;
    if !ms.is_finite() || ms.abs() > 9.0e15 {
        return Err(Error::PrecisionLoss);
    }
    let at = |ms: f64| frame.epoch.checked_add(Duration::from_millis(ms as i64));
    if let Ok(nearest) = at(ms.round()) {
        if frame.time_at(nearest)? == t {
            return Ok((nearest, 0));
        }
    }
    let whole = ms.floor();
    // `ms - whole` and the product are exact: a float less its floor, times a power of two
    let sub = libm_ceil((ms - whole) * SUBTICKS as f64) as u64;
    if sub == SUBTICKS {
        return Ok((at(whole + 1.0)?, 0));
    }
    Ok((at(whole)?, sub))
}

/// Whether light that left `sub` subticks after the tick `emission` has covered `dx` by the tick `now`. Exact: the
/// integer check of `causal::arrived_at` with the subtick as its tick.
fn arrived_after<const N: usize>(
    emission: Timestamp<N>,
    sub: u64,
    now: Timestamp<N>,
    dx: GridVec,
) -> Result<bool, Error> {
    if now < emission {
        return Ok(false);
    }
    let waited = now.signed_duration_since(emission).magnitude_millis();
    if waited.bits() > 64 {
        return Err(Error::PrecisionLoss);
    }
    let fine = Resolution::new(1_000 * SUBTICKS, 1)?;
    let waited = Time384::from_ticks(waited.digits()[0]).raw_ticks() << SUBTICK_BITS;
    Ok(causal::arrived_at(
        fine,
        Time384::from_ticks(sub),
        Time384::from_raw_ticks(waited),
        dx,
    ))
}

/// The first tick at which light from `event` has reached `receiver`, exactly.
///
/// The floating-point root is the estimate; the result is the first tick at which the receiver's position,
/// rounded to the metre grid, lies inside the event's future light cone by the integer check. The event need not
/// happen on a tick: its time is kept to 2^-29 of one (1.9 ps, 0.6 mm of light travel), rounded up, and its place is
/// rounded to the grid. So the signal is never early, and is late only where it arrives within that 1.9 ps of a tick.
/// `guard` bounds how many ticks the estimate may be off (a few are plenty: the estimate is good to rounding).
/// Returns [`Error::NoIntersection`] if the light never arrives.
pub fn arrival_tick<const N: usize>(
    frame: &Frame<N>,
    event: Event,
    receiver: &Worldline<'_>,
    guard: u32,
) -> Result<Timestamp<N>, Error> {
    let t = receiver.recv(event);
    if !t.is_finite() {
        return Err(Error::NoIntersection);
    }
    let (emission, sub) = emission(frame, event.t)?;
    let source = frame.grid(event.x)?;
    let displacement_at = |tick| source.to(frame.grid(receiver.at(frame.time_at(tick)?).x)?);
    let estimate = frame.tick_at(t)?;
    if sub == 0 {
        return causal::settle_arrival(emission, estimate, guard, displacement_at);
    }
    // as `causal::settle_arrival`, with the emission between two ticks: back while the light has arrived, or
    // forward until it has
    let arrived = |tick| arrived_after(emission, sub, tick, displacement_at(tick)?);
    let one = Duration::from_unsigned_millis(1);
    let mut tick = estimate.max(emission);
    if arrived(tick)? {
        for _ in 0..guard {
            // at the tick `emission` itself the light has not left, so this stops there at the latest
            let earlier = tick.checked_sub(one)?;
            if !arrived(earlier)? {
                return Ok(tick);
            }
            tick = earlier;
        }
    } else {
        for _ in 0..guard {
            tick = tick.checked_add(one)?;
            if arrived(tick)? {
                return Ok(tick);
            }
        }
    }
    Err(Error::PrecisionLoss)
}
