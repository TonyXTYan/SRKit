//! Batch cases: the work a frame or a physics step does over many items at once, where SIMD, threads or a GPU
//! could gain. Each round processes a whole batch; [`ITEMS`] says how many items one round is, so that the
//! runners report nanoseconds per item (per star, per vertex, per body pair or per body).
//!
//! The cases name their path: `scalar` is today's one-call-per-item API, the others are the faster paths added
//! on this branch. Every fast path is checked against the scalar one in the crates' tests, not here.
use core::hint::black_box;
use srkit_core::{
    body::{InertialView, RigidBody},
    lorentz::Quat,
    optics::{self, Aberration, SeenDirection},
    Event, Vec3,
};
use srkit_gravity::nbody::{accelerations, Body, Params};
use std::sync::OnceLock;

/// The cases, in order, with what one item is.
pub const CASES: &[(&str, &str)] = &[
    ("aberrate/scalar", "star"),
    ("aberrate/prepared", "star"),
    ("aberrate/prepared_many", "star"),
    ("seen/inertial_scalar", "vertex"),
    ("seen/inertial_prepared", "vertex"),
    ("seen/born_scalar", "vertex"),
    ("nbody/newton_64", "pair"),
    ("nbody/newton_512", "pair"),
    ("nbody/1pn_16", "body"),
    ("nbody/1pn_64", "body"),
    ("worldline/send_scalar", "observer"),
];

pub const STARS: usize = 4096;
pub const VERTS: usize = 1024;

/// Items in one round of case `case`.
pub fn items(case: usize) -> usize {
    match CASES[case].0 {
        n if n.starts_with("aberrate") => STARS,
        n if n.starts_with("seen") => VERTS,
        n if n.starts_with("nbody/newton") => {
            let b = bodies_n(n);
            b * (b - 1) / 2
        }
        n if n.starts_with("nbody/1pn") => bodies_n(n),
        _ => VERTS,
    }
}
fn bodies_n(name: &str) -> usize {
    name.rsplit('_').next().unwrap().parse().unwrap()
}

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
pub fn stars() -> &'static [Vec3] {
    static D: OnceLock<Vec<Vec3>> = OnceLock::new();
    D.get_or_init(|| {
        let u = uniform(2 * STARS, 0x9E37_79B9_7F4A_7C15);
        (0..STARS)
            .map(|i| {
                let z = 2.0 * u[2 * i] - 1.0;
                let a = core::f64::consts::TAU * u[2 * i + 1];
                let r = (1.0 - z * z).sqrt();
                Vec3::new(r * a.cos(), r * a.sin(), z)
            })
            .collect()
    })
}
pub fn offsets() -> &'static [Vec3] {
    static D: OnceLock<Vec<Vec3>> = OnceLock::new();
    D.get_or_init(|| {
        let u = uniform(3 * VERTS, 0x2545_F491_4F6C_DD1D);
        (0..VERTS)
            .map(|i| {
                Vec3::new(
                    20.0 * (u[3 * i] - 0.5),
                    3.0 * (u[3 * i + 1] - 0.5),
                    3.0 * (u[3 * i + 2] - 0.5),
                )
            })
            .collect()
    })
}
/// A cluster of `n` bodies in units G = 1, c = 100: unit masses scattered in a unit ball, slow random velocities.
pub fn cluster(n: usize) -> Vec<Body> {
    let u = uniform(6 * n, 0x0123_4567_89AB_CDEF ^ n as u64);
    (0..n)
        .map(|i| {
            let r = |k: usize| 2.0 * u[6 * i + k] - 1.0;
            Body::new(
                1.0 + 0.5 * u[6 * i],
                Vec3::new(r(0), r(1), r(2)),
                Vec3::new(r(3), r(4), r(5)) * 0.3,
            )
        })
        .collect()
}
pub const W: Vec3 = Vec3::new(0.6, -0.4, 0.5);
pub fn params(onepn: bool) -> Params {
    let p = Params::newtonian(1.0, 100.0);
    if onepn {
        p.with_1pn()
    } else {
        p
    }
}

/// Run `rounds` rounds of case `case`; returns a checksum.
pub fn run(case: usize, rounds: u32) -> u64 {
    let mut sum = 0u64;
    match CASES[case].0 {
        "aberrate/scalar" => {
            let s = stars();
            for _ in 0..rounds {
                let w = black_box(W);
                for &n in s {
                    sum = sum.wrapping_add(optics::aberrate(w, n).unwrap().doppler.to_bits());
                }
            }
        }
        "aberrate/prepared" => {
            let s = stars();
            for _ in 0..rounds {
                let ab = Aberration::new(black_box(W)).unwrap();
                for &n in s {
                    sum = sum.wrapping_add(ab.apply(n).unwrap().doppler.to_bits());
                }
            }
        }
        "aberrate/prepared_many" => {
            let s = stars();
            let mut out = vec![
                SeenDirection {
                    dir: Vec3::ZERO,
                    doppler: 0.0
                };
                s.len()
            ];
            for _ in 0..rounds {
                let ab = Aberration::new(black_box(W)).unwrap();
                ab.apply_many(black_box(s), &mut out);
                sum = sum.wrapping_add(black_box(&out)[rounds as usize % STARS].doppler.to_bits());
            }
        }
        "seen/inertial_scalar" | "seen/inertial_prepared" | "seen/born_scalar" => {
            let body = if CASES[case].0 != "seen/born_scalar" {
                RigidBody::inertial(
                    0.0,
                    Vec3::new(400.0, 30.0, 0.0),
                    Vec3::new(-0.9, 0.2, 0.0),
                    Quat::IDENTITY,
                )
            } else {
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
            let xs = offsets();
            if CASES[case].0 == "seen/inertial_prepared" {
                let view = InertialView::new(&body).unwrap();
                let mut out = vec![view.seen(Vec3::ZERO, Event::new(0.0, Vec3::ZERO)); xs.len()];
                for _ in 0..rounds {
                    let e = black_box(Event::new(1500.0, Vec3::ZERO));
                    view.seen_many(xs, e, &mut out);
                    for s in &out {
                        sum = sum.wrapping_add(s.doppler.to_bits());
                    }
                }
                return sum;
            }
            for _ in 0..rounds {
                let e = black_box(Event::new(1500.0, Vec3::ZERO));
                for &xi in xs {
                    if let Some(s) = body.seen(xi, e) {
                        sum = sum.wrapping_add(s.doppler.to_bits());
                    }
                }
            }
        }
        name if name.starts_with("nbody/") => {
            let n = bodies_n(name);
            let b = cluster(n);
            let p = params(name.contains("1pn"));
            let mut out = vec![Vec3::ZERO; n];
            for _ in 0..rounds {
                accelerations(black_box(&p), black_box(&b), &mut out);
                sum = sum.wrapping_add(black_box(&out)[0].x.to_bits());
            }
        }
        "worldline/send_scalar" => {
            let wl = crate::ship();
            let obs = crate::observers();
            for _ in 0..rounds {
                for &e in &obs {
                    sum = sum.wrapping_add(wl.view().send(black_box(e)).to_bits());
                }
            }
        }
        other => panic!("unknown case {other}"),
    }
    sum
}

#[no_mangle]
pub extern "C" fn batch_run(case: u32, rounds: u32) -> f64 {
    (run(case as usize, rounds) & ((1u64 << 52) - 1)) as f64
}
#[no_mangle]
pub extern "C" fn batch_items(case: u32) -> u32 {
    items(case as usize) as u32
}
static NAMES: OnceLock<String> = OnceLock::new();
fn names() -> &'static str {
    NAMES.get_or_init(|| {
        CASES
            .iter()
            .map(|(n, i)| format!("{n}:{i}"))
            .collect::<Vec<_>>()
            .join("\n")
    })
}
#[no_mangle]
pub extern "C" fn batch_names_ptr() -> *const u8 {
    names().as_ptr()
}
#[no_mangle]
pub extern "C" fn batch_names_len() -> u32 {
    names().len() as u32
}
