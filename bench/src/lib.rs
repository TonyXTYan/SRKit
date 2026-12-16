//! The benchmark cases, shared by the native runner (`src/main.rs`) and the WebAssembly module (`bench.js`), so
//! both time the same code. Each case runs `n` rounds of one operation and returns a checksum so that the work
//! cannot be optimised away; inputs pass through `black_box` on every round.
//!
//! Exact clocks: SRKit's `Timestamp<N>` at 384, 512, 768 and 1,024 bits against an `f64` doing the same steps
//! and against `num-bigint` (arbitrary precision, exact like SRKit). All at an epoch of 10^100 years in
//! milliseconds (3.2e110 ticks), where the integers are exact and the `f64` is not: its `add` changes nothing
//! and its arrival check sees zero elapsed time. Its row is there for its speed only.
//!
//! Drawing path: the per-frame work of the first-person demos. Aberration and Doppler of one direction; the
//! past-light-cone meeting of one vertex of a rigid body (inertial, and Born-rigid under acceleration); and
//! the emission event of a whole piecewise worldline seen from an event, against a naive solver that marches
//! back in fixed steps and bisects (`naive_send`).
#![allow(clippy::unreadable_literal)]
use core::hint::black_box;
use num_bigint::BigUint;
use srkit_core::{
    body::RigidBody,
    causal::{self, GridVec, Resolution},
    lorentz::Quat,
    optics,
    time::{Duration, Timestamp},
    worldline::WorldlineBuf,
    Event, Segment, Vec3,
};
use std::sync::OnceLock;

pub mod arrive;
pub mod clocks;
pub mod clockvec;
pub mod batch;
pub mod scale;
pub mod simd;

/// The cases, in order: `group/name`. The index is the case number taken by [`run`].
pub const CASES: &[&str] = &[
    // exact clocks: one tick later
    "add/f64",
    "add/u384",
    "add/u512",
    "add/u768",
    "add/u1024",
    "add/bigint",
    // the difference of two times
    "sub/f64",
    "sub/u384",
    "sub/u512",
    "sub/u768",
    "sub/u1024",
    "sub/bigint",
    // which time is later
    "cmp/f64",
    "cmp/u384",
    "cmp/u512",
    "cmp/u768",
    "cmp/u1024",
    "cmp/bigint",
    // has light from an emission event reached a point this far away by now: c dt >= |dx|
    "arrived/f64",
    "arrived/u384",
    "arrived/u512",
    "arrived/u768",
    "arrived/u1024",
    "arrived/bigint",
    // drawing path
    "draw/aberrate",
    "draw/seen_inertial",
    "draw/seen_born",
    "draw/worldline_seen",
    "draw/worldline_naive",
];

const DIRS: usize = 1024;
const YEARS_DIGITS: usize = 103; // 10^100 years in milliseconds: 31557600 x 10^103
const C: u64 = causal::C_METRES_PER_SECOND;

fn epoch_text() -> String {
    format!("31557600{}", "0".repeat(YEARS_DIGITS))
}
/// Proxima's distance, a little off the axes, in metres (the one-metre grid).
fn dx() -> GridVec {
    GridVec::new(40_175_000_000_000_000, -3_000_000_000, 77)
}

/// Fixed pseudo-random numbers in [0, 1) (xorshift), the same on every run and target.
fn uniform(count: usize, seed: u64) -> Vec<f64> {
    let mut state = seed;
    (0..count)
        .map(|_| {
            state ^= state << 13;
            state ^= state >> 7;
            state ^= state << 17;
            (state >> 11) as f64 / (1u64 << 53) as f64
        })
        .collect()
}
fn directions() -> &'static [Vec3] {
    static D: OnceLock<Vec<Vec3>> = OnceLock::new();
    D.get_or_init(|| {
        let u = uniform(2 * DIRS, 0x9E37_79B9_7F4A_7C15);
        (0..DIRS)
            .map(|i| {
                let z = 2.0 * u[2 * i] - 1.0;
                let a = core::f64::consts::TAU * u[2 * i + 1];
                let r = (1.0 - z * z).sqrt();
                Vec3::new(r * a.cos(), r * a.sin(), z)
            })
            .collect()
    })
}
/// Vertex offsets of a 20 x 3 x 3 box (a ship), in the body's own axes; units as the body's.
fn offsets(scale: f64) -> &'static [Vec3] {
    static D: OnceLock<Vec<Vec3>> = OnceLock::new();
    let base = D.get_or_init(|| {
        let u = uniform(3 * DIRS, 0x2545_F491_4F6C_DD1D);
        (0..DIRS)
            .map(|i| {
                Vec3::new(
                    20.0 * (u[3 * i] - 0.5),
                    3.0 * (u[3 * i + 1] - 0.5),
                    3.0 * (u[3 * i + 2] - 0.5),
                )
            })
            .collect()
    });
    debug_assert!(scale > 0.0);
    base
}

fn clock<const N: usize>(op: usize, n: u32) -> u64 {
    let res = Resolution::MILLISECOND_METRE;
    let epoch = Timestamp::<N>::from_decimal(&epoch_text()).unwrap();
    let tick = Duration::<N>::from_unsigned_ticks(1);
    let later = epoch
        .checked_add(Duration::from_unsigned_ticks(123_456_789))
        .unwrap();
    let d = dx();
    let arrival = causal::first_arrival_at(res, epoch, d).unwrap();
    let mut sum = 0u64;
    match op {
        0 => {
            let mut t = epoch;
            for _ in 0..n {
                t = black_box(t).checked_add(black_box(tick)).unwrap();
            }
            sum = t.raw_millis().digits()[0];
        }
        1 => {
            for _ in 0..n {
                let dt = black_box(later).signed_duration_since(black_box(epoch));
                sum = sum.wrapping_add(dt.magnitude_millis().digits()[0]);
            }
        }
        2 => {
            for _ in 0..n {
                sum += u64::from(black_box(later) > black_box(epoch));
            }
        }
        _ => {
            for _ in 0..n {
                sum += u64::from(causal::arrived_at(
                    res,
                    black_box(epoch),
                    black_box(arrival),
                    black_box(d),
                ));
            }
        }
    }
    sum
}

fn clock_f64(op: usize, n: u32) -> u64 {
    let epoch: f64 = epoch_text().parse().unwrap();
    let later = epoch + 123_456_789.0;
    let (x, y, z) = (40_175_000_000_000_000.0_f64, -3_000_000_000.0_f64, 77.0_f64);
    let arrival = epoch + 134_009_375_246.0; // the first-arrival tick in ms, about 4.25 years
    let c_per_ms = C as f64 / 1000.0;
    let mut sum = 0u64;
    match op {
        0 => {
            let mut t = epoch;
            for _ in 0..n {
                t = black_box(t) + black_box(1.0);
            }
            sum = t.to_bits();
        }
        1 => {
            for _ in 0..n {
                sum = sum.wrapping_add((black_box(later) - black_box(epoch)).to_bits());
            }
        }
        2 => {
            for _ in 0..n {
                sum += u64::from(black_box(later) > black_box(epoch));
            }
        }
        _ => {
            for _ in 0..n {
                let dt = black_box(arrival) - black_box(epoch);
                let (x, y, z) = (black_box(x), black_box(y), black_box(z));
                sum += u64::from(dt * c_per_ms >= (x * x + y * y + z * z).sqrt());
            }
        }
    }
    sum
}

/// The same steps in `num-bigint`: exact at any size, allocating as it goes.
fn clock_bigint(op: usize, n: u32) -> u64 {
    let epoch: BigUint = epoch_text().parse().unwrap();
    let tick = BigUint::from(1u32);
    let later = &epoch + BigUint::from(123_456_789u32);
    let (x, y, z) = (40_175_000_000_000_000i128, -3_000_000_000i128, 77i128);
    let speed = BigUint::from(C); // c times one grid step per metre
    let rate = BigUint::from(1000u32); // ticks per second
                                       // the first tick at which the light has arrived, as SRKit finds it
    let arrival: BigUint = {
        let t = causal::first_arrival_at(
            Resolution::MILLISECOND_METRE,
            Timestamp::<8>::from_decimal(&epoch_text()).unwrap(),
            dx(),
        )
        .unwrap();
        t.to_string().parse().unwrap()
    };
    let mut sum = 0u64;
    match op {
        0 => {
            let mut t = epoch.clone();
            for _ in 0..n {
                t += black_box(&tick);
            }
            sum = t.iter_u64_digits().next().unwrap_or(0);
        }
        1 => {
            for _ in 0..n {
                let dt = black_box(&later) - black_box(&epoch);
                sum = sum.wrapping_add(dt.iter_u64_digits().next().unwrap_or(0));
            }
        }
        2 => {
            for _ in 0..n {
                sum += u64::from(black_box(&later) > black_box(&epoch));
            }
        }
        _ => {
            for _ in 0..n {
                let now = black_box(&arrival);
                let em = black_box(&epoch);
                let arrived = if now < em {
                    false
                } else {
                    let lhs = (now - em) * &speed;
                    let (x, y, z) = (black_box(x), black_box(y), black_box(z));
                    let norm2 = BigUint::from((x * x) as u128)
                        + BigUint::from((y * y) as u128)
                        + BigUint::from((z * z) as u128);
                    &lhs * &lhs >= norm2 * &rate * &rate
                };
                sum += u64::from(arrived);
            }
        }
    }
    sum
}

/// A ship's worldline in years and light-years: four rounds of accelerate (1.03 ly/yr², one year), coast (one
/// year), decelerate (one year) and rest (one year) along x, then rest for ever. Sixteen segments.
pub fn ship() -> WorldlineBuf {
    let g = 1.03;
    let x = Vec3::new(1.0, 0.0, 0.0);
    let mut segs = Vec::new();
    let mut p = Vec3::ZERO;
    let mut t = 0.0;
    for _ in 0..4 {
        let a = Segment::hyperbolic(t, t + 1.0, p, x, g, 0.0);
        let s = a.at(t + 1.0);
        segs.push(a);
        let b = Segment::inertial(t + 1.0, t + 2.0, s.x, s.v);
        let s = b.at(t + 2.0);
        segs.push(b);
        let phi = s.v.norm().atanh();
        let c = Segment::hyperbolic(t + 2.0, t + 3.0, s.x, -x, g, -phi);
        let s = c.at(t + 3.0);
        segs.push(c);
        p = s.x;
        segs.push(Segment::rest(t + 3.0, t + 4.0, p));
        t += 4.0;
    }
    segs.push(Segment::rest(t, f64::INFINITY, p));
    WorldlineBuf::new(segs, 0.0, 0.0).unwrap()
}

/// Observers looking at the ship: 0.5 ly off its line, at times from 6 to 16 years.
pub fn observers() -> Vec<Event> {
    (0..DIRS)
        .map(|i| {
            let t = 6.0 + 10.0 * i as f64 / DIRS as f64;
            Event::new(t, Vec3::new(1.5, 0.5, 0.0))
        })
        .collect()
}

/// The naive solver: step back from the observer in fixed steps of `h` until the light-time condition
/// `t_E - t >= |x(t) - x_E|` holds, then bisect to `tol`. Uses only `at(t)`, as a game without a light-cone
/// solver would.
pub fn naive_send(wl: &WorldlineBuf, e: Event, h: f64, tol: f64) -> f64 {
    let w = wl.view();
    let g = |t: f64| e.t - t - w.at(t).x.dist(e.x);
    let mut hi = e.t;
    let mut lo = hi - h;
    while g(lo) < 0.0 {
        hi = lo;
        lo -= h;
    }
    while hi - lo > tol {
        let m = 0.5 * (lo + hi);
        if g(m) >= 0.0 {
            lo = m;
        } else {
            hi = m;
        }
    }
    0.5 * (lo + hi)
}
/// Naive solver settings: a step of a fortieth of a year, bisected to 1e-12 years (32 µs).
pub const NAIVE_STEP: f64 = 0.025;
pub const NAIVE_TOL: f64 = 1e-12;

fn draw(op: usize, n: u32) -> u64 {
    let dirs = directions();
    let mut sum = 0u64;
    match op {
        0 => {
            let w = Vec3::new(0.6, -0.4, 0.5);
            for i in 0..n as usize {
                let s = optics::aberrate(black_box(w), black_box(dirs[i & (DIRS - 1)])).unwrap();
                sum = sum.wrapping_add(s.doppler.to_bits());
            }
        }
        1 | 2 => {
            // demo units: metres, times as lengths (c t), c = 1
            let body = if op == 1 {
                RigidBody::inertial(
                    0.0,
                    Vec3::new(400.0, 30.0, 0.0),
                    Vec3::new(-0.9, 0.2, 0.0),
                    Quat::IDENTITY,
                )
            } else {
                // 1e-3 per metre: an origin acceleration of 9e13 m/s², so the hyperbola shows within a few km
                RigidBody::born_from_rest(
                    0.0,
                    Vec3::new(400.0, 30.0, 0.0),
                    Vec3::new(1.0, 0.0, 0.0),
                    1e-3,
                    f64::INFINITY,
                    Quat::IDENTITY,
                )
                .unwrap()
            };
            let xs = offsets(1.0);
            let e = Event::new(1500.0, Vec3::new(0.0, 0.0, 0.0));
            for i in 0..n as usize {
                if let Some(s) = body.seen(black_box(xs[i & (DIRS - 1)]), black_box(e)) {
                    sum = sum.wrapping_add(s.doppler.to_bits());
                }
            }
        }
        3 | 4 => {
            let wl = ship();
            let obs = observers();
            for i in 0..n as usize {
                let e = black_box(obs[i & (DIRS - 1)]);
                let t = if op == 3 {
                    wl.view().send(e)
                } else {
                    naive_send(&wl, e, NAIVE_STEP, NAIVE_TOL)
                };
                sum = sum.wrapping_add(t.to_bits());
            }
        }
        _ => unreachable!(),
    }
    sum
}

/// Run case `case` for `n` rounds and return its checksum.
pub fn run(case: usize, n: u32) -> u64 {
    if case < 24 {
        let (op, which) = (case / 6, case % 6);
        return match which {
            0 => clock_f64(op, n),
            1 => clock::<6>(op, n),
            2 => clock::<8>(op, n),
            3 => clock::<12>(op, n),
            4 => clock::<16>(op, n),
            _ => clock_bigint(op, n),
        };
    }
    draw(case - 24, n)
}

// ---- the WebAssembly face: plain C ABI, timed from JavaScript ----
/// Run a case; the checksum comes back as an f64 (its low 52 bits are enough to keep the work alive).
#[no_mangle]
pub extern "C" fn bench_run(case: u32, n: u32) -> f64 {
    (run(case as usize, n) & ((1u64 << 52) - 1)) as f64
}
static NAMES: OnceLock<String> = OnceLock::new();
fn names() -> &'static str {
    NAMES.get_or_init(|| CASES.join("\n"))
}
#[no_mangle]
pub extern "C" fn bench_names_ptr() -> *const u8 {
    names().as_ptr()
}
#[no_mangle]
pub extern "C" fn bench_names_len() -> u32 {
    names().len() as u32
}
