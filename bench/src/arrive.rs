//! Round 15: light arrivals at a seat, settled exactly, in bulk (bench only; SRKit's own code is called unchanged).
//!
//! A scene of `n` events (emission time and place, in years and light-years) around a seat on an inertial
//! worldline through the origin at t = 0. The events are drawn so that, for a seat at rest, their light arrives
//! uniformly over `t_span` years: a place uniform in a ball of `radius` light-years, an arrival time uniform in
//! [0, t_span], and the emission that long before. A moving seat (`beta` along x) receives them a little earlier or
//! later.
//!
//! The engine's rule (R71.3): an arrival is the first millisecond tick at which `c dt >= |dx|` holds on the integer
//! grid, settled from the floating-point estimate. `settle` calls `srkit_log::exact::arrival_tick` for that and
//! returns the tick as milliseconds since the scene's epoch tick (game time 0). Frame `f` of a loop at `hz` with the
//! game clock at one year a minute covers ticks [B(f), B(f + 1)), B(f) = ceil(f / (60 hz) yr in ms).
//!
//! WebAssembly face (C ABI, one scene per instance, so one per worker): `arr_setup`, `arr_events_ptr`, `arr_buf`,
//! `arr_out_ptr`, `arr_settle`, `arr_scan`, `arr_due`, `arr_bound`, `arr_recv_all`.

use srkit_core::{kinematics::Event, segment::Segment, time::Time384, units::Units, worldline::WorldlineBuf, Vec3};
use srkit_log::exact;
use std::cell::RefCell;

/// A Julian year in milliseconds.
pub const YEAR_MS: f64 = 365.25 * 86_400.0 * 1e3;

pub struct Scene {
    /// (t, x, y, z) per event, years and light-years.
    pub ev: Vec<[f64; 4]>,
    pub seat: WorldlineBuf,
    pub frame: exact::Frame<6>,
    /// Game years a frame.
    pub dt: f64,
}

fn xorshift(s: &mut u64) -> f64 {
    *s ^= *s << 13;
    *s ^= *s >> 7;
    *s ^= *s << 17;
    (*s >> 11) as f64 / (1u64 << 53) as f64
}

impl Scene {
    pub fn new(n: usize, seed: u64, radius: f64, t_span: f64, beta: f64, hz: f64) -> Self {
        let mut s = seed | 1;
        let mut ev = Vec::with_capacity(n);
        for _ in 0..n {
            let ta = t_span * xorshift(&mut s);
            let z = 2.0 * xorshift(&mut s) - 1.0;
            let ph = 2.0 * std::f64::consts::PI * xorshift(&mut s);
            // libm, not the platform's maths: with the platform's, aarch64 made a different scene from x86_64 (CI, round 17)
            let r = radius * libm::cbrt(xorshift(&mut s)).max(1e-6);
            let q = libm::sqrt(1.0 - z * z);
            ev.push([ta - r, r * q * libm::cos(ph), r * q * libm::sin(ph), r * z]);
        }
        // the seat: through the origin at t = 0, from long before every emission
        let t0 = -4.0 * radius - 1.0;
        let seg = if beta == 0.0 {
            Segment::rest(t0, f64::INFINITY, Vec3::ZERO)
        } else {
            Segment::inertial(t0, f64::INFINITY, Vec3::new(beta * t0, 0.0, 0.0), Vec3::new(beta, 0.0, 0.0))
        };
        let seat = WorldlineBuf::new([seg], 0.0, 0.0).unwrap();
        // an epoch far beyond what a double holds, as the game's clock will be
        let epoch = Time384::from_decimal(&format!("1{}", "0".repeat(40))).unwrap();
        let frame = exact::Frame { epoch, t_epoch: 0.0, units: Units::YEARS };
        Scene { ev, seat, frame, dt: 1.0 / (60.0 * hz) }
    }

    /// Event i's arrival tick, in ms since the epoch; NaN if the light never arrives.
    pub fn settle(&self, i: usize) -> f64 {
        let [t, x, y, z] = self.ev[i];
        match exact::arrival_tick(&self.frame, Event::new(t, Vec3::new(x, y, z)), &self.seat.view(), 8) {
            Ok(tick) => tick.signed_duration_since(self.frame.epoch).local_seconds().map(|s| (s * 1e3).round()).unwrap_or(f64::NAN),
            Err(_) => f64::NAN,
        }
    }

    /// Frame f's first tick, in ms since the epoch.
    pub fn bound(&self, f: f64) -> f64 {
        (f * self.dt * YEAR_MS).ceil()
    }

    /// Every event whose exact arrival tick falls in frame f, in index order: the f64 arrival time picks the
    /// candidates (with 1e-9 yr, about 30 ms, to spare), the exact settle decides.
    pub fn due(&self, f: f64, out: &mut Vec<u32>) {
        let (lo, hi) = (self.bound(f), self.bound(f + 1.0));
        let (t0, t1) = (f * self.dt - 1e-9, (f + 1.0) * self.dt + 1e-9);
        let seat = self.seat.view();
        for (i, e) in self.ev.iter().enumerate() {
            let t = seat.recv(Event::new(e[0], Vec3::new(e[1], e[2], e[3])));
            if t >= t0 && t < t1 {
                let k = self.settle(i);
                if k >= lo && k < hi {
                    out.push(i as u32);
                }
            }
        }
    }
}

/// Synthetic game logic after a decision: `work` rounds of integer mixing on the event's tick, deterministic.
pub fn logic(tick: f64, work: u32) -> u64 {
    let mut h = tick.to_bits() ^ 0x9E37_79B9_7F4A_7C15;
    for _ in 0..work {
        h ^= h >> 33;
        h = h.wrapping_mul(0xff51_afd7_ed55_8ccd);
        h ^= h >> 29;
    }
    h
}

thread_local! {
    static SCENE: RefCell<Option<Scene>> = const { RefCell::new(None) };
    static BUF: RefCell<(Vec<u32>, Vec<f64>)> = const { RefCell::new((Vec::new(), Vec::new())) };
    static RECV: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn arr_setup(n: u32, seed: u32, radius: f64, t_span: f64, beta: f64, hz: f64) {
    SCENE.with(|s| *s.borrow_mut() = Some(Scene::new(n as usize, seed as u64, radius, t_span, beta, hz)));
}
/// The events as (t, x, y, z) f64s, 4n of them.
#[no_mangle]
pub extern "C" fn arr_events_ptr() -> *const f64 {
    SCENE.with(|s| s.borrow().as_ref().unwrap().ev.as_ptr() as *const f64)
}
/// Room for `len` indices in and `len` ticks out; returns the index buffer (the tick buffer is `arr_out_ptr`).
#[no_mangle]
pub extern "C" fn arr_buf(len: u32) -> *mut u32 {
    BUF.with(|b| {
        let mut b = b.borrow_mut();
        b.0.resize(len as usize, 0);
        b.1.resize(len as usize, 0.0);
        b.0.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn arr_out_ptr() -> *mut f64 {
    BUF.with(|b| b.borrow_mut().1.as_mut_ptr())
}
/// Settle the first `count` indices in the buffer: their ticks to the tick buffer. With `work` > 0, then run that
/// much synthetic logic on each. Returns how many arrive in frame f (an index may be flagged early or late).
#[no_mangle]
pub extern "C" fn arr_settle(count: u32, f: f64, work: u32) -> u32 {
    SCENE.with(|s| {
        let s = s.borrow();
        let s = s.as_ref().unwrap();
        let (lo, hi) = (s.bound(f), s.bound(f + 1.0));
        BUF.with(|b| {
            let mut b = b.borrow_mut();
            let (idx, out) = &mut *b;
            let mut inside = 0;
            let mut sink = 0u64;
            for k in 0..count as usize {
                let t = s.settle(idx[k] as usize);
                out[k] = t;
                if t >= lo && t < hi {
                    inside += 1;
                    if work > 0 {
                        sink ^= logic(t, work);
                    }
                }
            }
            std::hint::black_box(sink);
            inside
        })
    })
}
/// The exact list for frame f into the index buffer (at most its length); returns the full count.
#[no_mangle]
pub extern "C" fn arr_due(f: f64) -> u32 {
    SCENE.with(|s| {
        let s = s.borrow();
        let mut v = Vec::new();
        s.as_ref().unwrap().due(f, &mut v);
        BUF.with(|b| {
            let mut b = b.borrow_mut();
            let m = v.len().min(b.0.len());
            b.0[..m].copy_from_slice(&v[..m]);
        });
        v.len() as u32
    })
}
/// The CPU alone, no GPU filter: scan events [a, b) for frame f (f64 arrival time, then the exact settle), with
/// `work` rounds of logic on each arrival. Returns how many arrive in frame f.
#[no_mangle]
pub extern "C" fn arr_scan(a: u32, b: u32, f: f64, work: u32) -> u32 {
    SCENE.with(|s| {
        let s = s.borrow();
        let s = s.as_ref().unwrap();
        let (lo, hi) = (s.bound(f), s.bound(f + 1.0));
        let (t0, t1) = (f * s.dt - 1e-9, (f + 1.0) * s.dt + 1e-9);
        let seat = s.seat.view();
        let (mut inside, mut sink) = (0, 0u64);
        for i in a as usize..(b as usize).min(s.ev.len()) {
            let e = s.ev[i];
            let t = seat.recv(Event::new(e[0], Vec3::new(e[1], e[2], e[3])));
            if t >= t0 && t < t1 {
                let k = s.settle(i);
                if k >= lo && k < hi {
                    inside += 1;
                    if work > 0 {
                        sink ^= logic(k, work);
                    }
                }
            }
        }
        std::hint::black_box(sink);
        inside
    })
}
/// Every event's f64 arrival time at the seat (years), as the CPU would recompute them after the seat changes course;
/// returns a pointer to n f64s.
#[no_mangle]
pub extern "C" fn arr_recv_all() -> *const f64 {
    SCENE.with(|s| {
        let s = s.borrow();
        let s = s.as_ref().unwrap();
        let seat = s.seat.view();
        let v: Vec<f64> = s.ev.iter().map(|e| seat.recv(Event::new(e[0], Vec3::new(e[1], e[2], e[3])))).collect();
        RECV.with(|r| {
            *r.borrow_mut() = v;
            r.borrow().as_ptr()
        })
    })
}
#[no_mangle]
pub extern "C" fn arr_bound(f: f64) -> f64 {
    SCENE.with(|s| s.borrow().as_ref().unwrap().bound(f))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `due` gives exactly the events whose settled tick lies in the frame, for a seat at rest and a moving one.
    #[test]
    fn due_matches_settled_ticks() {
        for beta in [0.0, 0.6] {
            let s = Scene::new(3000, 7, 50.0, 0.05, beta, 120.0);
            let ticks: Vec<f64> = (0..s.ev.len()).map(|i| s.settle(i)).collect();
            for f in [0.0, 1.0, 17.0, 200.0, 359.0] {
                let mut got = Vec::new();
                s.due(f, &mut got);
                let want: Vec<u32> = (0..s.ev.len() as u32).filter(|&i| ticks[i as usize] >= s.bound(f) && ticks[i as usize] < s.bound(f + 1.0)).collect();
                assert_eq!(got, want, "beta {beta} frame {f}");
            }
            // arrivals are spread over the span: about n / frames a frame at rest
            let frames = 0.05 / s.dt;
            let mut all = 0;
            for f in 0..frames as usize {
                let mut v = Vec::new();
                s.due(f as f64, &mut v);
                all += v.len();
            }
            if beta == 0.0 {
                assert!(all > 2900, "{all} of 3000 arrive within the span");
            }
        }
    }
}
