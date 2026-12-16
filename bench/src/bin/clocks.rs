//! Round 17: the exact arrival decision in 32-bit limbs (bench/src/clocks.rs).
//!
//!     cargo run --release --bin srkit-clocks -- vectors clocks.bin   # write the test vectors, after checking the
//!                                                                     # limb port and the SIMD lanes against SRKit
//!     cargo run --release --bin srkit-clocks -- time [n]              # time SRKit, the port and the lanes
//!
//! `time` scans `n` stored events (default 200,000) from one receiver, as a frame would: SRKit's own path is
//! `source.to(receiver)` then `causal::arrived_at` per event; the port and the lanes give the same decision plus the
//! causal order. Every path's arrival bits are compared with SRKit's before any time is printed.
use srkit_bench::clocks::{self, lanes, Res32, ARRIVED, W};
use srkit_bench::clockvec::{self, Rng};
use srkit_core::{
    causal::{self, GridVec, Resolution},
    time::Timestamp,
};
use std::hint::black_box;
use std::time::Instant;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(String::as_str) {
        Some("vectors") => vectors(args.get(2).expect("a path for the vector file")),
        Some("time") => {
            let n = args.get(2).map_or(200_000, |s| s.parse().unwrap());
            println!("cpu: {}", cpu_name());
            println!("target: {}, avx2 at run time: {}", std::env::consts::ARCH, avx2());
            time::<6>(n);
            time::<16>(n);
        }
        _ => {
            eprintln!("usage: srkit-clocks vectors PATH | time [n]");
            std::process::exit(2);
        }
    }
}

fn vectors(path: &str) {
    let (sets, notes) = clockvec::all(1);
    let mut bad = 0;
    let mut items = 0;
    let mut hist = [0usize; 9];
    for s in &sets {
        items += s.expected.len();
        for &c in &s.expected {
            hist[c as usize] += 1;
        }
        for (name, got) in [("port", s.port()), ("lanes", s.lanes())] {
            if got != s.expected {
                bad += 1;
                let k = got.iter().zip(&s.expected).position(|(a, b)| a != b).unwrap();
                eprintln!("FAIL {name} {}: item {k} gave {} not {}", s.label, got[k], s.expected[k]);
            }
        }
    }
    for (label, d) in &notes {
        println!("{label}: {d} events where 'arrived by this tick' differs from arrival_tick <= tick");
    }
    println!(
        "{} sets, {items} items; codes: spacelike {} (arrived 0), null {}+{} arrived, timelike {}+{} arrived, overflow {}",
        sets.len(),
        hist[0],
        hist[1],
        hist[1 | 4],
        hist[2],
        hist[2 | 4],
        hist[8]
    );
    if bad > 0 {
        eprintln!("{bad} sets differ from SRKit");
        std::process::exit(1);
    }
    println!("port and lanes match SRKit on every item");
    let words = clockvec::encode(&sets);
    let bytes: Vec<u8> = words.iter().flat_map(|w| w.to_le_bytes()).collect();
    std::fs::write(path, bytes).unwrap();
    println!("wrote {path} ({} bytes)", words.len() * 4);
}

fn avx2() -> bool {
    #[cfg(target_arch = "x86_64")]
    {
        std::arch::is_x86_feature_detected!("avx2")
    }
    #[cfg(not(target_arch = "x86_64"))]
    {
        false
    }
}

fn cpu_name() -> String {
    std::fs::read_to_string("/proc/cpuinfo")
        .ok()
        .and_then(|s| s.lines().find(|l| l.starts_with("model name")).map(|l| l.split(':').nth(1).unwrap().trim().to_string()))
        .unwrap_or_else(|| "unknown".into())
}

/// Best of `reps` runs of `f`, in ns per event.
fn best(reps: usize, n: usize, mut f: impl FnMut()) -> f64 {
    let mut b = f64::INFINITY;
    for _ in 0..reps {
        let t = Instant::now();
        f();
        b = b.min(t.elapsed().as_secs_f64() * 1e9 / n as f64);
    }
    b
}

fn time<const N: usize>(n: usize) {
    match 2 * N {
        12 => time_l::<N, 12>(n),
        32 => time_l::<N, 32>(n),
        _ => unreachable!(),
    }
}

fn time_l<const N: usize, const L: usize>(n: usize) {
    let res = Resolution::MILLISECOND_METRE;
    let r = Res32::new(res);
    let mut rng = Rng::new(99);
    // a receiver somewhere far out, its tick far beyond what a double holds, and events up to 2^50 m away
    // (about 120 light-years) whose light arrives around now
    let now: Timestamp<N> = Timestamp::from_raw_ticks(rng.bits::<N>(64 * N as u32 - 3));
    let rx = GridVec::new(1 << 100, -(1 << 90), 12345);
    let mut ev = Vec::with_capacity(n);
    let mut src = Vec::with_capacity(n);
    for _ in 0..n {
        let off = |r: &mut Rng| (r.below(1 << 51) as i128) - (1 << 50);
        let s = GridVec::new(rx.x - off(&mut rng), rx.y - off(&mut rng), rx.z - off(&mut rng));
        let travel = causal::light_ticks_at::<N>(res, s.to(rx).unwrap()).unwrap();
        let jitter = srkit_core::time::Duration::from_millis(rng.below(2001) as i64 - 1000);
        let e = now.checked_sub(travel).unwrap().checked_add(jitter).unwrap();
        ev.push(e);
        src.push(s);
    }
    let want: Vec<u32> = ev.iter().zip(&src).map(|(&e, &s)| clocks::reference_scan(res, e, s, now, rx)).collect();
    let arrived: Vec<bool> = want.iter().map(|c| c & ARRIVED != 0).collect();

    // SRKit's own path
    let mut out_b = vec![false; n];
    let t_srkit = best(7, n, || {
        for i in 0..n {
            let dx = black_box(src[i]).to(rx).unwrap();
            out_b[i] = causal::arrived_at(res, black_box(ev[i]), now, dx);
        }
    });
    assert_eq!(out_b, arrived);

    // the limb port, one at a time
    let el: Vec<Vec<u32>> = ev.iter().map(|&e| clocks::limbs(e)).collect();
    let sl: Vec<[u32; 12]> = src.iter().map(|&s| clocks::grid_limbs(s)).collect();
    let tl = clocks::limbs(now);
    let rl = clocks::grid_limbs(rx);
    let mut out = vec![0u32; n];
    let t_port = best(7, n, || {
        for i in 0..n {
            out[i] = clocks::port::scan(black_box(&el[i]), &sl[i], &tl, &rl, r);
        }
    });
    assert_eq!(out, want, "port");

    // the lanes, limb-major blocks of W events
    let blocks = n.div_ceil(W);
    let mut eb = vec![[[0u32; W]; L]; blocks];
    let mut sb = vec![[[0u32; W]; 12]; blocks];
    for i in 0..n {
        for k in 0..L {
            eb[i / W][k][i % W] = el[i][k];
        }
        for k in 0..12 {
            sb[i / W][k][i % W] = sl[i][k];
        }
    }
    let ta: [u32; L] = tl.clone().try_into().unwrap();
    let mut ob = vec![[0u32; W]; blocks];
    let check = |ob: &[[u32; W]]| {
        let flat: Vec<u32> = ob.iter().flatten().copied().take(n).collect();
        assert_eq!(flat, want, "lanes");
    };
    let t_lanes = best(7, n, || lanes::scan_all(black_box(&eb), &sb, &ta, &rl, r, &mut ob));
    check(&ob);
    let mut line = format!(
        "{:>4} bits, {n} events: SRKit arrived_at {t_srkit:.1} ns/event; limb port {t_port:.1} ({:.2}x); lanes (baseline target) {t_lanes:.1} ({:.2}x)",
        64 * N,
        t_srkit / t_port,
        t_srkit / t_lanes
    );
    #[cfg(target_arch = "x86_64")]
    if avx2() {
        ob.iter_mut().for_each(|o| *o = [0; W]);
        // SAFETY: the CPU has AVX2 (checked at run time just above)
        let t_avx = best(7, n, || unsafe { lanes::scan_all_avx2(black_box(&eb), &sb, &ta, &rl, r, &mut ob) });
        check(&ob);
        line += &format!("; lanes (AVX2) {t_avx:.1} ({:.2}x)", t_srkit / t_avx);
    }
    let a = arrived.iter().filter(|&&x| x).count();
    println!("{line}; {a} of {n} arrived, every path bytewise equal to SRKit");
}
