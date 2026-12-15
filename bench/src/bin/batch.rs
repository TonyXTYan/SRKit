//! Native runner for the batch cases (`src/batch.rs`): nanoseconds per item. `cargo run --release --bin srkit-batch`.
//! Method as `srkit-bench`: per case, the time of `n` rounds minus a run of none, over `n` and the items in a round;
//! the median of nine batches, `n` sized so that a batch takes about 30 ms. Writes `results/batch-native.json`.
use srkit_bench::batch::{items, run, CASES};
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
    let only: Option<String> = std::env::args().nth(1);
    let mut out = Vec::new();
    for (case, (name, item)) in CASES.iter().enumerate() {
        if let Some(o) = &only {
            if !name.contains(o.as_str()) {
                continue;
            }
        }
        let mut n = 1u32;
        loop {
            let s = secs(case, n) - secs(case, 0);
            if s > 0.03 || n >= 1 << 24 {
                break;
            }
            n = n.saturating_mul(if s < 0.003 { 10 } else { 2 });
        }
        let per = (items(case) as f64) * f64::from(n);
        let ns = median(
            (0..9)
                .map(|_| {
                    let base = median((0..3).map(|_| secs(case, 0)).collect());
                    (secs(case, n) - base) * 1e9 / per
                })
                .collect(),
        );
        println!("{name:<28}{ns:>10.2} ns per {item}");
        out.push(format!("    \"{name}\": {ns:.3}"));
    }
    std::fs::create_dir_all("results").unwrap();
    std::fs::write(
        "results/batch-native.json",
        format!(
            "{{\n  \"target\": \"native\",\n  \"ns_per_item\": {{\n{}\n  }}\n}}\n",
            out.join(",\n")
        ),
    )
    .unwrap();
}
