//! Isolate the cached 1PN correction from the Newtonian pass and the integrator.
//! From bench/ run `cargo run --release --locked --example eih`.
use srkit_core::Vec3;
use srkit_gravity::nbody::{eih_corrections, Body};
use std::hint::black_box;
use std::mem::size_of;
use std::time::Instant;

fn main() {
    println!("bodies,pair_calls,direct_triples,cache_payload_bytes,median_ns");
    for n in [8_usize, 16, 32, 64, 128, 256, 512] {
        let bodies: Vec<_> = (0..n)
            .map(|i| {
                let x = Vec3::new(i as f64, (i * i % 5) as f64, (i % 2) as f64);
                Body::new((i % 3 + 1) as f64, x, Vec3::ZERO)
            })
            .collect();
        let mut out = vec![Vec3::ZERO; n];
        let reps = (262_144 / (n * n)).max(1);
        let mut times = [0; 7];
        eih_corrections(1.0, &bodies, &mut out);
        for time in &mut times {
            let start = Instant::now();
            for _ in 0..reps {
                eih_corrections(1.0, black_box(&bodies), black_box(&mut out));
            }
            *time = start.elapsed().as_nanos() / reps as u128;
        }
        times.sort_unstable();
        // Work and payload are the model's counts. Only time is measured.
        let pairs = n * (n - 1);
        let bytes = n * (size_of::<f64>() + size_of::<Vec3>());
        println!("{n},{},{},{bytes},{}", 3 * pairs, pairs * (n - 2), times[3]);
    }
}
