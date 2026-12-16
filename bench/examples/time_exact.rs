use srkit_bench::scale::{items, run, CASES};
use std::time::Instant;
fn main() {
    let names = ["nb/srkit", "nb/exact64", "nb/simd64", "nb/soa64"];
    for &n in &[100usize, 1000, 4000] {
        for name in names {
            let c = CASES.iter().position(|x| x.0 == name).unwrap();
            run(c, n, 1);
            let rounds = (3e8 / (n * n) as f64).max(3.0) as u32;
            let mut v = vec![];
            for _ in 0..9 {
                let t = Instant::now();
                std::hint::black_box(run(c, n, rounds));
                v.push(t.elapsed().as_secs_f64() / rounds as f64);
            }
            v.sort_by(|a, b| a.partial_cmp(b).unwrap());
            let s = v[4];
            println!(
                "{name:12} n {n:5}  {:9.3} ms/pass  {:6.2} ns/pair",
                s * 1e3,
                s * 1e9 / items(c, n)
            );
        }
    }
}
