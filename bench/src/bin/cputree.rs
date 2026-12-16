//! Round 10: Barnes-Hut on the CPU in f64, over every core, and how macOS spreads it over the core types.
//!
//! The same bodies as gpu/nbody_gpu.swift (`bodies`). Build: 63-bit Morton keys (21 bits an axis), a parallel sort,
//! then an octree built top-down over the sorted range, its large subtrees in parallel (rayon::join through
//! par_iter); every node keeps mass, centre of mass and the traceless quadrupole about it, combined from its
//! children (parallel-axis rule). Nodes are stored in pre-order with a "next after this subtree" index, so the walk
//! is stackless (open: i + 1; use whole or leaf: next). Walk: per body, in Morton order, over rayon threads; the
//! opening test is round 7's (open if the body is inside the cell or 2h >= theta r). `bh` uses monopoles, `bq` adds
//! quadrupoles. Errors are against an f64 direct sum at 1000 sampled bodies.
//!
//! Core types: macOS gives no thread pinning; a thread's QoS class steers where it runs. Each configuration is a
//! rayon pool of T threads whose start handler sets the QoS (ui = user-interactive, in = user-initiated,
//! ut = utility, bg = background).
//!
//! Usage: [LEAF=16] srkit-cputree <methods> <sizes> <dist> <threads,...> <qos,...>
//!   e.g. srkit-cputree bh0.7,bq0.8 10000,100000,1000000 cube 1,6,12,18 ui,ut
//! Results: one JSON line per run on stdout and appended to $OUT/cpu.jsonl (default results/round10).
//! Round 11: `srkit-cputree mix ...` runs a paced foreground frame beside a background filler (see `fn mix`).

use rayon::prelude::*;
use std::io::Write;
use std::time::Instant;

extern "C" {
    fn pthread_set_qos_class_self_np(qos: u32, relative_priority: i32) -> i32;
}
fn qos_code(name: &str) -> u32 {
    match name {
        "ui" => 0x21, // QOS_CLASS_USER_INTERACTIVE
        "in" => 0x19, // QOS_CLASS_USER_INITIATED
        "df" => 0x15, // QOS_CLASS_DEFAULT
        "ut" => 0x11, // QOS_CLASS_UTILITY
        "bg" => 0x09, // QOS_CLASS_BACKGROUND
        _ => panic!("qos {name}: ui, in, df, ut or bg"),
    }
}

fn uniform(count: usize, seed: u64) -> Vec<f64> {
    let mut s = seed;
    (0..count)
        .map(|_| {
            s ^= s << 13;
            s ^= s >> 7;
            s ^= s << 17;
            (s >> 11) as f64 / (1u64 << 53) as f64
        })
        .collect()
}
/// As gpu/nbody_gpu.swift `bodies` (offset 0).
fn bodies(n: usize, dist: &str) -> (Vec<[f64; 3]>, Vec<f64>) {
    let rad = (n as f64).cbrt();
    let u = uniform(6 * n, 0x0123_4567_89AB_CDEF ^ n as u64);
    let mut x = vec![[0.0; 3]; n];
    let mut m = vec![0.0; n];
    for i in 0..n {
        m[i] = 1.0 + 0.5 * u[6 * i];
        if dist == "plummer" {
            let a = rad / 4.0;
            let f = u[6 * i + 1].clamp(1e-9, 0.999);
            let r = (a / (f.powf(-2.0 / 3.0) - 1.0).sqrt()).min(20.0 * a);
            let z = 2.0 * u[6 * i + 2] - 1.0;
            let ph = 2.0 * std::f64::consts::PI * u[6 * i + 3];
            let q = (1.0 - z * z).sqrt();
            x[i] = [q * ph.cos() * r, q * ph.sin() * r, z * r];
        } else {
            x[i] = [(2.0 * u[6 * i + 1] - 1.0) * rad, (2.0 * u[6 * i + 2] - 1.0) * rad, (2.0 * u[6 * i + 3] - 1.0) * rad];
        }
    }
    (x, m)
}

#[derive(Clone, Copy, Default)]
struct Node {
    com: [f64; 3],
    m: f64,
    q: [f64; 6], // Qxx Qyy Qzz Qxy Qxz Qyz
    centre: [f64; 3],
    half: f64,
    next: u32,
    first: u32,
    count: u32, // > 0: a leaf of `count` bodies from `first`
}

/// Leaf size: a cell of at most this many bodies (or at the deepest level) is a leaf, summed body by body. Env LEAF,
/// 1 to 255. The default stays 16, the size round 10 timed this program at; the GPU trees default to 4, a value not yet
/// timed here (an octree leaf here holds <= LEAF bodies, the GPU's binary-tree leaf < LEAF, so the two differ by one).
const DEFAULT_LEAF: usize = 16;
fn leaf() -> usize {
    static LEAF: std::sync::OnceLock<usize> = std::sync::OnceLock::new();
    *LEAF.get_or_init(|| {
        let s = std::env::var("LEAF").ok().filter(|v| !v.is_empty()).unwrap_or(DEFAULT_LEAF.to_string());
        match s.parse::<usize>() {
            Ok(v) if (1..=255).contains(&v) => v,
            _ => panic!("LEAF must be an integer from 1 to 255, got {s}"),
        }
    })
}
const BITS: u32 = 21;

fn spread(v: u64) -> u64 {
    let mut x = v & 0x1f_ffff;
    x = (x | x << 32) & 0x1f00000000ffff;
    x = (x | x << 16) & 0x1f0000ff0000ff;
    x = (x | x << 8) & 0x100f00f00f00f00f;
    x = (x | x << 4) & 0x10c30c30c30c30c3;
    (x | x << 2) & 0x1249249249249249
}

struct Sorted {
    key: Vec<u64>,
    x: Vec<[f64; 3]>,
    m: Vec<f64>,
}

fn add_child(q: &mut [f64; 6], m: f64, d: [f64; 3], cq: &[f64; 6]) {
    let r2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    for a in 0..3 {
        q[a] += cq[a] + m * (3.0 * d[a] * d[a] - r2);
    }
    q[3] += cq[3] + 3.0 * m * d[0] * d[1];
    q[4] += cq[4] + 3.0 * m * d[0] * d[2];
    q[5] += cq[5] + 3.0 * m * d[1] * d[2];
}

/// The subtree over sorted bodies [a, b) in the cell (centre, half) at `level`, in pre-order with indices relative to
/// its own start.
fn build(s: &Sorted, a: usize, b: usize, level: u32, centre: [f64; 3], half: f64) -> Vec<Node> {
    let mut root = Node { centre, half, ..Default::default() };
    if b - a <= leaf() || level == BITS {
        let (mut mt, mut c) = (0.0, [0.0; 3]);
        for i in a..b {
            mt += s.m[i];
            for k in 0..3 {
                c[k] += s.m[i] * s.x[i][k];
            }
        }
        let com = c.map(|v| v / mt);
        let mut q = [0.0; 6];
        for i in a..b {
            add_child(&mut q, s.m[i], [s.x[i][0] - com[0], s.x[i][1] - com[1], s.x[i][2] - com[2]], &[0.0; 6]);
        }
        root.com = com;
        root.m = mt;
        root.q = q;
        root.first = a as u32;
        root.count = (b - a) as u32;
        root.next = 1;
        return vec![root];
    }
    let shift = 3 * (BITS - 1 - level);
    // the 8 children: sorted keys, so each digit's bodies are one run
    let mut cuts = [a; 9];
    cuts[8] = b;
    for d in 1..8u64 {
        let lo = cuts[d as usize - 1];
        cuts[d as usize] = lo + s.key[lo..b].partition_point(|k| (k >> shift) & 7 < d);
    }
    let h2 = 0.5 * half;
    let kids: Vec<(usize, usize, [f64; 3])> = (0..8)
        .filter(|&d| cuts[d + 1] > cuts[d])
        .map(|d| {
            // Morton digit bits: x is the high bit of each triple (as spread(x) << 2 | spread(y) << 1 | spread(z))
            let o = [((d >> 2) & 1) as f64, ((d >> 1) & 1) as f64, (d & 1) as f64];
            (cuts[d], cuts[d + 1], [centre[0] + (2.0 * o[0] - 1.0) * h2, centre[1] + (2.0 * o[1] - 1.0) * h2, centre[2] + (2.0 * o[2] - 1.0) * h2])
        })
        .collect();
    let subs: Vec<Vec<Node>> = if b - a > 20_000 {
        kids.par_iter().map(|&(ka, kb, kc)| build(s, ka, kb, level + 1, kc, h2)).collect()
    } else {
        kids.iter().map(|&(ka, kb, kc)| build(s, ka, kb, level + 1, kc, h2)).collect()
    };
    let total: usize = 1 + subs.iter().map(|v| v.len()).sum::<usize>();
    let mut out = Vec::with_capacity(total);
    let (mut mt, mut c) = (0.0, [0.0; 3]);
    for v in &subs {
        mt += v[0].m;
        for k in 0..3 {
            c[k] += v[0].m * v[0].com[k];
        }
    }
    let com = c.map(|v| v / mt);
    let mut q = [0.0; 6];
    for v in &subs {
        add_child(&mut q, v[0].m, [v[0].com[0] - com[0], v[0].com[1] - com[1], v[0].com[2] - com[2]], &v[0].q);
    }
    root.com = com;
    root.m = mt;
    root.q = q;
    root.next = total as u32;
    out.push(root);
    for v in subs {
        let off = out.len() as u32;
        out.extend(v.into_iter().map(|mut nd| {
            nd.next += off;
            nd
        }));
    }
    out
}

fn tree(x: &[[f64; 3]], m: &[f64]) -> (Sorted, Vec<u32>, Vec<Node>) {
    let n = x.len();
    let (lo, hi) = x.par_iter().fold(|| ([f64::MAX; 3], [f64::MIN; 3]), |(mut lo, mut hi), p| {
        for k in 0..3 {
            lo[k] = lo[k].min(p[k]);
            hi[k] = hi[k].max(p[k]);
        }
        (lo, hi)
    }).reduce(|| ([f64::MAX; 3], [f64::MIN; 3]), |(a, b), (c, d)| {
        ([a[0].min(c[0]), a[1].min(c[1]), a[2].min(c[2])], [b[0].max(d[0]), b[1].max(d[1]), b[2].max(d[2])])
    });
    let centre = [0.5 * (lo[0] + hi[0]), 0.5 * (lo[1] + hi[1]), 0.5 * (lo[2] + hi[2])];
    let half = 0.5 * (hi[0] - lo[0]).max(hi[1] - lo[1]).max(hi[2] - lo[2]) * 1.0001 + 1e-300;
    let scale = (1u64 << BITS) as f64 / (2.0 * half);
    let mut ki: Vec<(u64, u32)> = x
        .par_iter()
        .enumerate()
        .map(|(i, p)| {
            let g = |k: usize| (((p[k] - (centre[k] - half)) * scale) as u64).min((1 << BITS) - 1);
            (spread(g(0)) << 2 | spread(g(1)) << 1 | spread(g(2)), i as u32)
        })
        .collect();
    ki.par_sort_unstable();
    let order: Vec<u32> = ki.iter().map(|&(_, i)| i).collect();
    let s = Sorted {
        key: ki.iter().map(|&(k, _)| k).collect(),
        x: order.par_iter().map(|&i| x[i as usize]).collect(),
        m: order.par_iter().map(|&i| m[i as usize]).collect(),
    };
    let nodes = if n > 0 { build(&s, 0, n, 0, centre, half) } else { vec![] };
    (s, order, nodes)
}

/// near_only (`bn`): only the leaf sums (the near field), the part a GPU far-field walk would leave to the CPU in f64.
fn walk(s: &Sorted, nodes: &[Node], theta: f64, quad: bool, near_only: bool) -> Vec<[f64; 3]> {
    let t2 = theta * theta;
    s.x.par_iter()
        .with_min_len(256)
        .map(|p| {
            let mut a = [0.0f64; 3];
            let mut i = 0usize;
            while i < nodes.len() {
                let nd = &nodes[i];
                if nd.count > 0 {
                    for b in nd.first as usize..(nd.first + nd.count) as usize {
                        let d = [s.x[b][0] - p[0], s.x[b][1] - p[1], s.x[b][2] - p[2]];
                        let r2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
                        if r2 > 0.0 {
                            let inv = 1.0 / (r2 * r2.sqrt());
                            for k in 0..3 {
                                a[k] += d[k] * s.m[b] * inv;
                            }
                        }
                    }
                    i = nd.next as usize;
                    continue;
                }
                let d = [nd.com[0] - p[0], nd.com[1] - p[1], nd.com[2] - p[2]];
                let r2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
                let inside = (p[0] - nd.centre[0]).abs() <= nd.half && (p[1] - nd.centre[1]).abs() <= nd.half && (p[2] - nd.centre[2]).abs() <= nd.half;
                let side = 2.0 * nd.half;
                if !inside && side * side < t2 * r2 && near_only {
                    i = nd.next as usize;
                } else if !inside && side * side < t2 * r2 {
                    let inv2 = 1.0 / r2;
                    let inv3 = inv2 * inv2.sqrt();
                    for k in 0..3 {
                        a[k] += d[k] * nd.m * inv3;
                    }
                    if quad {
                        let q = &nd.q;
                        let qd = [q[0] * d[0] + q[3] * d[1] + q[4] * d[2], q[3] * d[0] + q[1] * d[1] + q[5] * d[2], q[4] * d[0] + q[5] * d[1] + q[2] * d[2]];
                        let dqd = d[0] * qd[0] + d[1] * qd[1] + d[2] * qd[2];
                        let inv5 = inv3 * inv2;
                        for k in 0..3 {
                            a[k] += -qd[k] * inv5 + d[k] * 2.5 * dqd * inv5 * inv2;
                        }
                    }
                    i = nd.next as usize;
                } else {
                    i += 1;
                }
            }
            a
        })
        .collect()
}

fn median(mut v: Vec<f64>) -> f64 {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[v.len() / 2]
}

/// A number for JSON: three decimals, or null when there is none.
fn jnum(v: f64) -> String {
    if v.is_finite() { format!("{v:.3}") } else { "null".into() }
}

/// One quantile of sorted values.
fn quantile(v: &[f64], q: f64) -> f64 {
    if v.is_empty() {
        return f64::NAN;
    }
    v[((v.len() - 1) as f64 * q).round() as usize]
}

/// `mix`: a paced foreground frame (tree + walk, `bq0.8`) in a user-interactive pool, beside a background filler (the
/// same work on other bodies, over and over) in a pool of another QoS class. Measures what the filler costs the frame
/// and what the filler gets done. A spec is `none`, or a class and a thread count (`ut18`, `bg6`, `ui18`), with a
/// trailing `p` to promote the filler to user-interactive halfway through (the "deadline near" case).
/// Usage: srkit-cputree mix <fg_n> <bg_n> <fg_threads> <specs,...> <seconds> <hz> [dist]; fg_threads 0 = filler alone,
/// hz 0 = frames back to back. Results: one JSON line per spec on stdout and appended to $OUT/mix.jsonl.
fn mix(args: &[String]) {
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::Arc;
    use std::time::Duration;
    let fg_n: usize = args[0].parse().unwrap();
    let bg_n: usize = args[1].parse().unwrap();
    let fg_t: usize = args[2].parse().unwrap();
    let specs: Vec<String> = args[3].split(',').map(String::from).collect();
    let seconds: f64 = args[4].parse().unwrap();
    let hz: f64 = args[5].parse().unwrap();
    let dist = args.get(6).cloned().unwrap_or("cube".into());
    let out_dir = std::env::var("OUT").unwrap_or("results/round11".into());
    std::fs::create_dir_all(&out_dir).unwrap();
    let mut log = std::fs::OpenOptions::new().create(true).append(true).open(format!("{out_dir}/mix.jsonl")).unwrap();
    let (fx, fm) = bodies(fg_n.max(1), &dist);
    let (bx, bm) = bodies(bg_n.max(1), &dist);
    let (fx, fm, bx, bm) = (Arc::new(fx), Arc::new(fm), Arc::new(bx), Arc::new(bm));
    let warm = 1.0f64; // seconds dropped at the start, while both pools spin up
    let qos_self = |c: u32| unsafe {
        pthread_set_qos_class_self_np(c, 0);
    };
    qos_self(qos_code("ui"));
    for spec in &specs {
        let (bq, bt, promote) = if spec == "none" {
            (String::new(), 0usize, false)
        } else {
            let promote = spec.ends_with('p');
            let core = spec.trim_end_matches('p');
            (core[..2].to_string(), core[2..].parse().unwrap(), promote)
        };
        let stop = Arc::new(AtomicBool::new(false));
        let promote_now = Arc::new(AtomicBool::new(false));
        let jobs = [Arc::new(AtomicU64::new(0)), Arc::new(AtomicU64::new(0))]; // filler jobs done, before and after half time
        let half_flag = Arc::new(AtomicBool::new(false));
        let filler = if bt > 0 {
            let (stop, promote_now, half_flag) = (stop.clone(), promote_now.clone(), half_flag.clone());
            let jobs = [jobs[0].clone(), jobs[1].clone()];
            let (bx, bm) = (bx.clone(), bm.clone());
            let qc = qos_code(&bq);
            // FILLER_CALLER: the QoS of the thread that hands the filler's jobs to its pool and waits on them (default:
            // the filler's own class). A higher-QoS waiter may lift the pool's threads (a QoS override), as round 10's
            // main thread may have done.
            let caller = std::env::var("FILLER_CALLER").ok().filter(|v| !v.is_empty()).map(|v| qos_code(&v)).unwrap_or(qc);
            Some(std::thread::spawn(move || {
                unsafe { pthread_set_qos_class_self_np(caller, 0) };
                let pool = rayon::ThreadPoolBuilder::new()
                    .num_threads(bt)
                    .start_handler(move |_| unsafe {
                        pthread_set_qos_class_self_np(qc, 0);
                    })
                    .build()
                    .unwrap();
                let mut promoted = false;
                while !stop.load(Ordering::Relaxed) {
                    if !promoted && promote_now.load(Ordering::Relaxed) {
                        pool.broadcast(|_| unsafe {
                            pthread_set_qos_class_self_np(0x21, 0);
                        });
                        unsafe { pthread_set_qos_class_self_np(0x21, 0) };
                        promoted = true;
                    }
                    let acc = pool.install(|| {
                        let (s, _, nodes) = tree(&bx, &bm);
                        walk(&s, &nodes, 0.8, true, false)
                    });
                    std::hint::black_box(acc);
                    let k = if half_flag.load(Ordering::Relaxed) { 1 } else { 0 };
                    jobs[k].fetch_add(1, Ordering::Relaxed);
                }
            }))
        } else {
            None
        };
        // foreground: paced frames; times measured from each frame's start to its forces
        let mut frames: [Vec<f64>; 2] = [vec![], vec![]];
        let t_start = Instant::now();
        let (mut t_half_jobs_start, mut t_half) = (None, None);
        if fg_t > 0 {
            let pool = rayon::ThreadPoolBuilder::new()
                .num_threads(fg_t)
                .start_handler(|_| unsafe {
                    pthread_set_qos_class_self_np(0x21, 0);
                })
                .build()
                .unwrap();
            let period = if hz > 0.0 { 1.0 / hz } else { 0.0 };
            let mut next = Instant::now();
            loop {
                let now = Instant::now();
                let el = (now - t_start).as_secs_f64();
                if el >= warm + seconds {
                    break;
                }
                if el >= warm && t_half_jobs_start.is_none() {
                    t_half_jobs_start = Some(now);
                    jobs[0].store(0, Ordering::Relaxed);
                }
                if el >= warm + seconds / 2.0 && t_half.is_none() {
                    t_half = Some(now);
                    half_flag.store(true, Ordering::Relaxed);
                    if promote {
                        promote_now.store(true, Ordering::Relaxed);
                    }
                }
                let f0 = Instant::now();
                let acc = pool.install(|| {
                    let (s, _, nodes) = tree(&fx, &fm);
                    walk(&s, &nodes, 0.8, true, false)
                });
                std::hint::black_box(acc);
                let ft = (Instant::now() - f0).as_secs_f64();
                if el >= warm {
                    frames[if t_half.is_some() { 1 } else { 0 }].push(ft);
                }
                if period > 0.0 {
                    next += Duration::from_secs_f64(period);
                    let now = Instant::now();
                    if next > now {
                        std::thread::sleep(next - now);
                    } else {
                        next = now; // late: start the next frame now, don't bank the debt
                    }
                }
            }
        } else {
            std::thread::sleep(Duration::from_secs_f64(warm));
            jobs[0].store(0, Ordering::Relaxed);
            t_half_jobs_start = Some(Instant::now());
            std::thread::sleep(Duration::from_secs_f64(seconds / 2.0));
            t_half = Some(Instant::now());
            half_flag.store(true, Ordering::Relaxed);
            if promote {
                promote_now.store(true, Ordering::Relaxed);
            }
            std::thread::sleep(Duration::from_secs_f64(seconds / 2.0));
        }
        let t_end = Instant::now();
        stop.store(true, Ordering::Relaxed);
        if let Some(h) = filler {
            h.join().unwrap();
        }
        let span = |a: Option<Instant>, b: Option<Instant>| (b.unwrap() - a.unwrap()).as_secs_f64();
        let d0 = span(t_half_jobs_start, t_half);
        let d1 = span(t_half, Some(t_end));
        let budget_ms = if hz > 0.0 { 1e3 / hz } else { f64::NAN };
        let stats = |v: &mut Vec<f64>| {
            v.sort_by(|a, b| a.partial_cmp(b).unwrap());
            let ms: Vec<f64> = v.iter().map(|t| t * 1e3).collect();
            let miss = if hz > 0.0 { ms.iter().filter(|&&t| t > budget_ms).count() } else { 0 };
            format!(
                "{{\"frames\": {}, \"median_ms\": {}, \"p95_ms\": {}, \"p99_ms\": {}, \"max_ms\": {}, \"over_budget\": {}}}",
                ms.len(),
                jnum(quantile(&ms, 0.5)),
                jnum(quantile(&ms, 0.95)),
                jnum(quantile(&ms, 0.99)),
                jnum(ms.last().copied().unwrap_or(f64::NAN)),
                miss
            )
        };
        let (mut f0, mut f1) = (std::mem::take(&mut frames[0]), std::mem::take(&mut frames[1]));
        let j0 = jobs[0].load(Ordering::Relaxed) as f64;
        let j1 = jobs[1].load(Ordering::Relaxed) as f64;
        let line = format!(
            "{{\"mode\": \"mix\", \"spec\": \"{spec}\", \"fg_n\": {fg_n}, \"fg_threads\": {fg_t}, \"hz\": {hz}, \"bg_n\": {bg_n}, \"dist\": \"{dist}\", \"filler_caller\": \"{}\", \"leaf\": {}, \"seconds\": {seconds}, \"fg_first_half\": {}, \"fg_second_half\": {}, \"bg_jobs_per_s_first_half\": {:.3}, \"bg_jobs_per_s_second_half\": {:.3}}}",
            std::env::var("FILLER_CALLER").unwrap_or_default(),
            leaf(),
            stats(&mut f0),
            stats(&mut f1),
            j0 / d0,
            j1 / d1
        );
        println!("{line}");
        writeln!(log, "{line}").unwrap();
        std::thread::sleep(Duration::from_secs(2)); // let the clocks settle between specs
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(|a| a == "mix").unwrap_or(false) {
        return mix(&args[1..]);
    }
    let methods: Vec<String> = args.first().map(|s| s.split(',').map(String::from).collect()).unwrap_or(vec!["bh0.7".into()]);
    let sizes: Vec<usize> = args.get(1).map(|s| s.split(',').map(|v| v.parse().unwrap()).collect()).unwrap_or(vec![10_000, 100_000]);
    let dist = args.get(2).cloned().unwrap_or("cube".into());
    let threads: Vec<usize> = args.get(3).map(|s| s.split(',').map(|v| v.parse().unwrap()).collect()).unwrap_or(vec![1, 18]);
    let qoss: Vec<String> = args.get(4).map(|s| s.split(',').map(String::from).collect()).unwrap_or(vec!["ui".into()]);
    let out_dir = std::env::var("OUT").unwrap_or("results/round10".into());
    std::fs::create_dir_all(&out_dir).unwrap();
    let mut log = std::fs::OpenOptions::new().create(true).append(true).open(format!("{out_dir}/cpu.jsonl")).unwrap();
    for &n in &sizes {
        let (x0, m) = bodies(n, &dist);
        let mt: f64 = m.iter().sum();
        let mut c = [0.0; 3];
        for i in 0..n {
            for k in 0..3 {
                c[k] += m[i] * x0[i][k] / mt;
            }
        }
        let x: Vec<[f64; 3]> = x0.iter().map(|p| [p[0] - c[0], p[1] - c[1], p[2] - c[2]]).collect();
        // reference at 1000 sampled bodies: f64 direct sum
        let step = (n / 1000).max(1);
        let sample: Vec<usize> = (0..n).step_by(step).collect();
        let reference: Vec<[f64; 3]> = sample
            .par_iter()
            .map(|&i| {
                let mut a = [0.0; 3];
                for j in 0..n {
                    if j == i {
                        continue;
                    }
                    let d = [x[j][0] - x[i][0], x[j][1] - x[i][1], x[j][2] - x[i][2]];
                    let r2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
                    let inv = m[j] / (r2 * r2.sqrt());
                    for k in 0..3 {
                        a[k] += d[k] * inv;
                    }
                }
                a
            })
            .collect();
        for method in &methods {
            let quad = method.starts_with("bq");
            let near_only = method.starts_with("bn");
            let theta: f64 = method[2..].parse().unwrap_or(0.5);
            for &t in &threads {
                for qn in &qoss {
                    let qc = qos_code(qn);
                    let pool = rayon::ThreadPoolBuilder::new()
                        .num_threads(t)
                        .start_handler(move |_| unsafe {
                            pthread_set_qos_class_self_np(qc, 0);
                        })
                        .build()
                        .unwrap();
                    let reps = if n >= 1_000_000 { 5 } else { 9 };
                    let (mut tb, mut tw) = (vec![], vec![]);
                    let mut result = (None, vec![]);
                    pool.install(|| {
                        let _ = tree(&x, &m); // warm-up
                        for _ in 0..reps {
                            let t0 = Instant::now();
                            let (s, order, nodes) = tree(&x, &m);
                            let t1 = Instant::now();
                            let acc = walk(&s, &nodes, theta, quad, near_only);
                            let t2 = Instant::now();
                            tb.push((t1 - t0).as_secs_f64());
                            tw.push((t2 - t1).as_secs_f64());
                            let nn = nodes.len();
                            result = (Some((order, nn)), acc);
                        }
                    });
                    let (order, nnodes) = result.0.unwrap();
                    let acc = result.1;
                    let mut back = vec![0usize; n];
                    for (k, &i) in order.iter().enumerate() {
                        back[i as usize] = k;
                    }
                    let mut rel: Vec<f64> = sample
                        .iter()
                        .zip(&reference)
                        .map(|(&i, r)| {
                            let a = acc[back[i]];
                            let e = ((a[0] - r[0]).powi(2) + (a[1] - r[1]).powi(2) + (a[2] - r[2]).powi(2)).sqrt();
                            e / (r[0] * r[0] + r[1] * r[1] + r[2] * r[2]).sqrt()
                        })
                        .collect();
                    rel.sort_by(|a, b| a.partial_cmp(b).unwrap());
                    let line = format!(
                        "{{\"method\": \"{method}\", \"n\": {n}, \"dist\": \"{dist}\", \"threads\": {t}, \"qos\": \"{qn}\", \"leaf\": {}, \"nodes\": {nnodes}, \"build_ms\": {:.3}, \"walk_ms\": {:.3}, \"rel_median\": {:.3e}, \"rel_max\": {:.3e}}}",
                        leaf(),
                        median(tb) * 1e3,
                        median(tw) * 1e3,
                        rel[rel.len() / 2],
                        rel[rel.len() - 1]
                    );
                    println!("{line}");
                    writeln!(log, "{line}").unwrap();
                }
            }
        }
    }
}
