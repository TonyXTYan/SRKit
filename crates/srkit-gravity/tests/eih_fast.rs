//! The O(N²) 1PN sum (`nbody::eih_corrections`) against the three-loop O(N³) sum it replaced, written out here
//! exactly as it stood (Poisson and Will eq. 9.127, term by term).
use srkit_core::Vec3;
use srkit_gravity::nbody::{eih_corrections, Body};

fn reference(g: f64, bodies: &[Body], a: usize) -> Vec3 {
    let ba = bodies[a];
    let mut sum = Vec3::ZERO;
    for (b, bb) in bodies.iter().enumerate() {
        if b == a {
            continue;
        }
        let dab = ba.x - bb.x;
        let rab = dab.norm();
        let nab = dab / rab;
        let nvb = nab.dot(bb.v);
        let mut bracket = -ba.v.norm_squared() - 2.0 * bb.v.norm_squared()
            + 4.0 * ba.v.dot(bb.v)
            + 1.5 * nvb * nvb
            + 5.0 * g * ba.m / rab
            + 4.0 * g * bb.m / rab;
        let mut three = Vec3::ZERO;
        for (c, bc) in bodies.iter().enumerate() {
            if c == a || c == b {
                continue;
            }
            let rac = (ba.x - bc.x).norm();
            let dbc = bb.x - bc.x;
            let rbc = dbc.norm();
            let nbc = dbc / rbc;
            bracket += 4.0 * g * bc.m / rac + g * bc.m / rbc
                - g * bc.m * rab * nab.dot(nbc) / (2.0 * rbc * rbc);
            three += nbc * (g * g * bb.m * bc.m / (rab * rbc * rbc));
        }
        let rel = ba.v - bb.v;
        let k = g * bb.m / (rab * rab);
        sum += (nab * bracket + rel * nab.dot(ba.v * 4.0 - bb.v * 3.0)) * k;
        sum -= three * 3.5;
    }
    sum
}

/// The size of the largest single term in body `a`'s sum, the scale rounding is measured against.
fn scale(g: f64, bodies: &[Body], a: usize) -> f64 {
    let ba = bodies[a];
    let mut s = 0.0f64;
    let total: f64 = bodies.iter().map(|b| g * b.m).sum();
    let vmax = bodies.iter().map(|b| b.v.norm()).fold(0.0, f64::max);
    for (b, bb) in bodies.iter().enumerate() {
        if b == a {
            continue;
        }
        let r = ba.x.dist(bb.x);
        let rmin = bodies
            .iter()
            .enumerate()
            .filter(|(c, _)| *c != b)
            .map(|(_, c)| c.x.dist(bb.x))
            .fold(f64::INFINITY, f64::min);
        let k = g * bb.m / (r * r);
        s = s.max(k * (10.0 * vmax * vmax + 10.0 * total / r.min(rmin) * (1.0 + r / rmin)));
    }
    s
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

fn check(g: f64, bodies: &[Body]) -> f64 {
    let mut out = vec![Vec3::ZERO; bodies.len()];
    eih_corrections(g, bodies, &mut out);
    let mut worst = 0.0f64;
    for (a, got) in out.iter().enumerate() {
        let want = reference(g, bodies, a);
        let m = (*got - want).norm() / scale(g, bodies, a) / f64::EPSILON;
        assert!(
            m < 64.0,
            "body {a} of {}: {got:?} vs {want:?} ({m} eps)",
            bodies.len()
        );
        worst = worst.max(m);
    }
    worst
}

#[test]
fn two_bodies_exact_remainders() {
    // with two bodies the c-sums are empty: the remainders are exactly zero and the two sums agree closely
    let b = [
        Body::new(1.0, Vec3::new(0.0, 0.0, 0.0), Vec3::new(0.0, -0.01, 0.0)),
        Body::new(1e-3, Vec3::new(1.0, 0.0, 0.0), Vec3::new(0.0, 1.0, 0.0)),
    ];
    let m = check(1.0, &b);
    assert!(m < 8.0, "{m}");
}

#[test]
fn clusters_and_solar_systems() {
    let mut worst = 0.0f64;
    for n in [3usize, 4, 7, 16, 33] {
        for seed in 0..6u64 {
            let u = uniform(7 * n, 0xABCD_EF01 ^ (seed * 7919 + n as u64));
            // a random cluster with mass ratios up to 1e6 and separations from 1e-3 to 1
            let cluster: Vec<Body> = (0..n)
                .map(|i| {
                    let r = |k: usize| 2.0 * u[7 * i + k] - 1.0;
                    let spread = 10f64.powf(-3.0 * u[7 * i + 6]);
                    Body::new(
                        10f64.powf(6.0 * u[7 * i] - 3.0),
                        Vec3::new(r(1), r(2), r(3)) * spread + Vec3::new(i as f64, 0.0, 0.0),
                        Vec3::new(r(4), r(5), r(1)) * 0.01,
                    )
                })
                .collect();
            worst = worst.max(check(1.0, &cluster));
        }
    }
    // the Sun and planets in SI units: the hierarchy where U is all Sun
    let au: f64 = 1.495_978_707e11;
    let gm: f64 = 6.674_30e-11;
    let mut sol = vec![Body::new(1.989e30, Vec3::ZERO, Vec3::ZERO)];
    for (k, (m, a)) in [
        (3.3e23, 0.387),
        (4.87e24, 0.723),
        (5.97e24, 1.0),
        (6.42e23, 1.52),
        (1.9e27, 5.2),
    ]
    .iter()
    .enumerate()
    {
        let ang = k as f64 * 1.3;
        let r: f64 = a * au;
        let v = (gm * 1.989e30 / r).sqrt();
        sol.push(Body::new(
            *m,
            Vec3::new(r * ang.cos(), r * ang.sin(), 0.0),
            Vec3::new(-v * ang.sin(), v * ang.cos(), 0.0),
        ));
    }
    worst = worst.max(check(gm, &sol));
    eprintln!("worst difference {worst:.1} eps of the largest term");
}
