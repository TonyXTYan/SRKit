//! Native runner for the scaling cases (`src/scale.rs`), ramped: each case runs at 10, 100, 1,000, ... items, and
//! before every step `tools/sysmon.sh` logs memory, CPU, GPU and temperature and the ramp stops if it reports risk
//! (exit 3). A step also stops a case's ramp when its estimated pass time (from the step before, scaled by the
//! work) is over the budget. Per step: the median of nine batches of about 30 ms each, or of three single passes
//! when one pass is over 0.3 s.
//!
//!     cargo run --release --bin srkit-scale -- [case filter] [sizes, e.g. 10,100,1000] [budget seconds]
//!     cargo run --release --bin srkit-scale -- --accuracy
//!
//! Writes JSON lines to `results/scale/native.jsonl` (appending) and the accuracy table to
//! `results/scale/accuracy-native.json`.
use srkit_bench::scale::{accuracy, items, release, run, threaded, CASES};
use std::{io::Write, process::Command, time::Instant};

fn secs(case: usize, n: usize, rounds: u32) -> f64 {
    let t = Instant::now();
    std::hint::black_box(run(case, n, rounds));
    t.elapsed().as_secs_f64()
}
fn median(mut v: Vec<f64>) -> f64 {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[v.len() / 2]
}
fn rss_mb() -> f64 {
    let out = Command::new("ps")
        .args(["-o", "rss=", "-p", &std::process::id().to_string()])
        .output()
        .unwrap();
    String::from_utf8_lossy(&out.stdout)
        .trim()
        .parse::<f64>()
        .unwrap_or(0.0)
        / 1024.0
}
fn sysmon() -> (String, bool) {
    let out = Command::new("bash")
        .arg("tools/sysmon.sh")
        .output()
        .expect("tools/sysmon.sh");
    (
        String::from_utf8_lossy(&out.stdout).trim().to_string(),
        out.status.code() == Some(3),
    )
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    std::fs::create_dir_all("results/scale").unwrap();
    if args.first().map(String::as_str) == Some("--accuracy") {
        let a = accuracy();
        print!("{a}");
        std::fs::write("results/scale/accuracy-native.json", a).unwrap();
        return;
    }
    let filter = args.first().cloned().unwrap_or_default();
    let sizes: Vec<usize> = args
        .get(1)
        .map(|s| s.split(',').map(|x| x.parse().unwrap()).collect())
        .unwrap_or(vec![10, 100, 1_000, 10_000, 100_000, 1_000_000]);
    let budget: f64 = args.get(2).map(|s| s.parse().unwrap()).unwrap_or(30.0);
    let threads = rayon::current_num_threads();
    let mut log = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open("results/scale/native.jsonl")
        .unwrap();
    for (case, (name, item)) in CASES.iter().enumerate() {
        if !filter.split('|').any(|f| name.contains(f)) {
            continue;
        }
        let mut last: Option<(usize, f64)> = None;
        for &n in &sizes {
            // estimated pass time from the step before, scaled by the work
            if let Some((m, pass)) = last {
                let est = pass * items(case, n) / items(case, m);
                if est > budget {
                    println!("{name:<16}{n:>9}  skipped: estimated {est:.1} s a pass, over the {budget} s budget");
                    writeln!(log, "{{\"case\": \"{name}\", \"n\": {n}, \"skipped\": \"estimated pass {est:.1} s > budget {budget} s\"}}").unwrap();
                    break;
                }
            }
            let (state, risky) = sysmon();
            if risky {
                println!("{name:<16}{n:>9}  stopped: system state risky: {state}");
                writeln!(
                    log,
                    "{{\"case\": \"{name}\", \"n\": {n}, \"stopped\": {state}}}"
                )
                .unwrap();
                release();
                return;
            }
            let t = Instant::now();
            run(case, n, 0); // prepare inputs
            let prep = t.elapsed().as_secs_f64();
            let one = secs(case, n, 1);
            let pass = if one > 0.3 {
                median((0..3).map(|_| secs(case, n, 1)).collect())
            } else {
                let mut r = 1u32;
                loop {
                    let s = secs(case, n, r) - secs(case, n, 0);
                    if s > 0.03 || r >= 1 << 24 {
                        break;
                    }
                    r = r.saturating_mul(if s < 0.003 { 10 } else { 2 });
                }
                median(
                    (0..9)
                        .map(|_| {
                            let base = median((0..3).map(|_| secs(case, n, 0)).collect());
                            (secs(case, n, r) - base) / f64::from(r)
                        })
                        .collect(),
                )
            };
            let ns = pass * 1e9 / items(case, n);
            let rss = rss_mb();
            println!("{name:<16}{n:>9}{ns:>12.3} ns/{item:<7}{:>12.4} ms/pass   rss {rss:>7.0} MB   prep {prep:.2} s", pass * 1e3);
            writeln!(
                log,
                "{{\"case\": \"{name}\", \"n\": {n}, \"item\": \"{item}\", \"ns_per_item\": {ns:.4}, \"ms_per_pass\": {:.5}, \"threads\": {}, \"rss_mb\": {rss:.0}, \"system_before\": {state}}}",
                pass * 1e3,
                if threaded(case) { threads } else { 1 }
            )
            .unwrap();
            last = Some((n, pass));
        }
        release();
    }
}
