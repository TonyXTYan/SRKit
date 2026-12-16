//! Bit-for-bit checks of the fast paths that claim to be exact (round 17, `BATCH.md`):
//!
//! - `simd::newton_pairs_exact64` against SRKit's own `srkit_gravity::nbody::accelerations` (Newtonian, instant):
//!   every bit of every component, over awkward scenes (one, two and odd numbers of bodies, softening on and off,
//!   masses over twelve orders of magnitude, positions over thirty, shared coordinates, a body at the origin);
//! - the reordered `simd::newton_simd64` is **not** claimed bitwise: it is checked here only to a relative bound, and
//!   the test records that it does differ in the last bits, so nobody mistakes it for the exact kernel.
//!
//! Run in CI on `x86_64` (SSE2) and `aarch64` (NEON), where the SIMD lanes are real instructions.
use srkit_bench::scale::Soa;
use srkit_bench::simd::{newton_pairs_exact64, newton_simd64};
use srkit_core::Vec3;
use srkit_gravity::nbody::{accelerations, Body, Params};

fn xorshift(s: &mut u64) -> f64 {
    *s ^= *s << 13;
    *s ^= *s >> 7;
    *s ^= *s << 17;
    (*s >> 11) as f64 / (1u64 << 53) as f64
}

/// `n` bodies from `seed`: positions spread over `spread` decades of scale, masses over `mdec` decades.
fn scene(n: usize, seed: u64, spread: f64, mdec: f64) -> Vec<Body> {
    let mut s = seed | 1;
    (0..n)
        .map(|_| {
            let mut c = || {
                let sign = if xorshift(&mut s) < 0.5 { -1.0 } else { 1.0 };
                sign * 10f64.powf(spread * (xorshift(&mut s) - 0.5))
            };
            let x = Vec3::new(c(), c(), c());
            let m = 10f64.powf(mdec * xorshift(&mut s));
            Body::new(m, x, Vec3::ZERO)
        })
        .collect()
}

/// Our kernel's result for `bodies` under `params`, as `Vec3`s.
fn exact(params: &Params, bodies: &[Body]) -> Vec<Vec3> {
    let n = bodies.len();
    let p = Soa {
        x: bodies.iter().map(|b| b.x.x).collect(),
        y: bodies.iter().map(|b| b.x.y).collect(),
        z: bodies.iter().map(|b| b.x.z).collect(),
    };
    // SRKit forms G·m_j first, then times 1/r³; so does the kernel, from these
    let gm: Vec<f64> = bodies.iter().map(|b| params.g * b.m).collect();
    let (mut ax, mut ay, mut az) = (vec![9.0; n], vec![9.0; n], vec![9.0; n]); // overwritten
    let eps2 = params.softening * params.softening;
    newton_pairs_exact64(&p, &gm, eps2, &mut ax, &mut ay, &mut az);
    (0..n).map(|k| Vec3::new(ax[k], ay[k], az[k])).collect()
}

fn srkit(params: &Params, bodies: &[Body]) -> Vec<Vec3> {
    let mut out = vec![Vec3::ZERO; bodies.len()];
    accelerations(params, bodies, &mut out);
    out
}

/// Every component the same bits (a NaN must be a NaN in both, as SRKit's NaN for coincident bodies is).
fn same_bits(a: &[Vec3], b: &[Vec3], what: &str) {
    assert_eq!(a.len(), b.len(), "{what}");
    for (k, (u, v)) in a.iter().zip(b).enumerate() {
        for (c, (p, q)) in [(u.x, v.x), (u.y, v.y), (u.z, v.z)].into_iter().enumerate() {
            let ok = p.to_bits() == q.to_bits() || (p.is_nan() && q.is_nan());
            assert!(
                ok,
                "{what}: body {k} component {c}: {p:e} ({:#018x}) vs SRKit {q:e} ({:#018x})",
                p.to_bits(),
                q.to_bits()
            );
        }
    }
}

#[test]
fn pairs_exact64_is_bit_identical_to_srkit() {
    let mut cases = 0;
    for &n in &[0usize, 1, 2, 3, 4, 5, 7, 8, 16, 33, 64, 101, 256, 513] {
        for &(g, soft) in &[
            (1.0, 0.0),
            (1.0, 1e-3),
            (6.674_30e-11, 0.0),
            (39.478_417_604_357_43, 0.05),
        ] {
            for &(spread, mdec) in &[(0.0, 0.0), (2.0, 6.0), (12.0, 12.0), (30.0, 3.0)] {
                for seed in [1u64, 0x9E37_79B9_7F4A_7C15] {
                    let mut params = Params::newtonian(g, 1.0);
                    params.softening = soft;
                    let bodies = scene(n, seed ^ n as u64, spread, mdec);
                    same_bits(
                        &exact(&params, &bodies),
                        &srkit(&params, &bodies),
                        &format!("n {n}, G {g}, softening {soft}, spread {spread}, mass decades {mdec}, seed {seed:#x}"),
                    );
                    cases += 1;
                }
            }
        }
    }
    assert_eq!(cases, 14 * 4 * 4 * 2);
}

#[test]
fn pairs_exact64_awkward_layouts() {
    let params = Params::newtonian(1.0, 1.0);
    let mut soft = params;
    soft.softening = 0.5;
    // shared coordinates (dx or dy exactly zero), a body at the origin, a lattice, and an equal-mass ring
    let lattice: Vec<Body> = (0..27)
        .map(|k| {
            let (a, b, c) = ((k % 3) as f64, ((k / 3) % 3) as f64, (k / 9) as f64);
            Body::new(1.0 + k as f64, Vec3::new(a, b, c), Vec3::ZERO)
        })
        .collect();
    let ring: Vec<Body> = (0..11)
        .map(|k| {
            let t = k as f64 * core::f64::consts::TAU / 11.0;
            Body::new(1.0, Vec3::new(t.cos(), t.sin(), 0.0), Vec3::ZERO)
        })
        .collect();
    let line: Vec<Body> = (0..9)
        .map(|k| {
            Body::new(
                1e-6 * (k + 1) as f64,
                Vec3::new(0.0, 0.0, 2f64.powi(k) - 1.0),
                Vec3::ZERO,
            )
        })
        .collect();
    // two bodies in the same place: SRKit's NaN with no softening, finite with softening
    let coincident = vec![
        Body::new(1.0, Vec3::new(1.0, 2.0, 3.0), Vec3::ZERO),
        Body::new(2.0, Vec3::new(1.0, 2.0, 3.0), Vec3::ZERO),
        Body::new(3.0, Vec3::new(-1.0, 0.0, 3.0), Vec3::ZERO),
    ];
    for (name, b) in [
        ("lattice", &lattice),
        ("ring", &ring),
        ("line", &line),
        ("coincident", &coincident),
    ] {
        for (pn, p) in [("plain", &params), ("softened", &soft)] {
            same_bits(&exact(p, b), &srkit(p, b), &format!("{name}, {pn}"));
        }
    }
}

/// The reordered kernel is close but not the same bits; this keeps the two apart.
#[test]
fn reordered_simd64_is_close_but_not_bitwise() {
    let n = 256;
    let params = Params::newtonian(1.0, 1.0);
    let bodies = scene(n, 7, 2.0, 3.0);
    let want = srkit(&params, &bodies);
    let p = Soa {
        x: bodies.iter().map(|b| b.x.x).collect(),
        y: bodies.iter().map(|b| b.x.y).collect(),
        z: bodies.iter().map(|b| b.x.z).collect(),
    };
    let m: Vec<f64> = bodies.iter().map(|b| b.m).collect();
    let (mut ax, mut ay, mut az) = (vec![0.0; n], vec![0.0; n], vec![0.0; n]);
    newton_simd64(&p, &m, 0, &mut ax, &mut ay, &mut az);
    let (mut worst, mut differ) = (0.0f64, 0);
    for k in 0..n {
        for (a, w) in [(ax[k], want[k].x), (ay[k], want[k].y), (az[k], want[k].z)] {
            differ += (a.to_bits() != w.to_bits()) as usize;
            worst = worst.max((a - w).abs() / want[k].norm());
        }
    }
    assert!(worst < 1e-13, "reordered simd64 off by {worst:e} of |a|");
    assert!(
        differ > 0,
        "reordered simd64 matched every bit: the docs call it non-bitwise, so check them"
    );
    println!("reordered simd64: {differ} of {} components differ in the last bits, worst {worst:.2e} of |a|", 3 * n);
}
