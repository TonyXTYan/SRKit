//! Native runner: times every case in `lib.rs` and prints nanoseconds per operation. `cargo run --release`.
//! Method: per case, the cost of a run of `n` rounds minus a run of none (set-up only), divided by `n`; the
//! median of nine such batches, with `n` sized so that a batch takes about 30 ms. Writes `results/native.json`.
use srkit_bench::{naive_send, observers, run, ship, CASES, NAIVE_STEP, NAIVE_TOL};
use std::time::Instant;

fn secs(case: usize, n: u32) -> f64 {
    let t = Instant::now();
    std::hint::black_box(run(case, n));
    t.elapsed().as_secs_f64()
}

fn median(mut v: Vec<f64>) -> f64 {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[v.len() / 2]
}

fn main() {
    // the naive solver agrees with SRKit's to its tolerance, or its timing means nothing
    let wl = ship();
    let worst = observers()
        .iter()
        .map(|&e| (naive_send(&wl, e, NAIVE_STEP, NAIVE_TOL) - wl.view().send(e)).abs())
        .fold(0.0, f64::max);
    assert!(worst < 1e-11, "naive solver disagrees by {worst}");
    eprintln!("naive vs SRKit emission time: worst difference {worst:.1e} yr");

    let mut out = Vec::new();
    for (case, name) in CASES.iter().enumerate() {
        let mut n = 1000u32;
        loop {
            let s = secs(case, n) - secs(case, 0);
            if s > 0.03 || n >= 1 << 28 {
                break;
            }
            n = n.saturating_mul(if s < 0.003 { 10 } else { 2 });
        }
        let ns = median(
            (0..9)
                .map(|_| {
                    let base = median((0..3).map(|_| secs(case, 0)).collect());
                    (secs(case, n) - base) * 1e9 / f64::from(n)
                })
                .collect(),
        );
        println!("{name:<24}{ns:>10.2} ns   {:>14.0} per second", 1e9 / ns);
        out.push(format!("    \"{name}\": {ns:.3}"));
    }
    let cpu = std::fs::read_to_string("/proc/cpuinfo")
        .ok()
        .and_then(|s| {
            s.lines()
                .find(|l| l.starts_with("model name"))
                .map(|l| l.split(':').nth(1).unwrap_or("").trim().to_string())
        })
        .unwrap_or_else(|| "unknown".into());
    std::fs::create_dir_all("results").unwrap();
    std::fs::write(
        "results/native.json",
        format!("{{\n  \"target\": \"native\",\n  \"cpu\": \"{cpu}\",\n  \"ns_per_op\": {{\n{}\n  }}\n}}\n", out.join(",\n")),
    )
    .unwrap();
}
