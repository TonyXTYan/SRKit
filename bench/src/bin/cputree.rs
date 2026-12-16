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
//! Round 12: `srkit-cputree pools ...` runs any frame pool beside any filler pool (see `fn pools`);
//! `srkit-cputree machine` prints the core types it sees.
//! Round 13: `srkit-cputree gaps ...` runs slack work in small chunks, free or only in the frame's idle time.

use rayon::prelude::*;
use std::io::Write;
use std::time::Instant;

// QoS classes steer macOS's scheduler between core types. Elsewhere this is a no-op for now (recorded as
// "qos_supported": false); Linux and Windows would need nice values or thread priorities instead.
#[cfg(target_os = "macos")]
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
const QOS_SUPPORTED: bool = cfg!(target_os = "macos");
/// Set the calling thread's QoS class (a code from `qos_code`).
fn set_qos(code: u32) {
    #[cfg(target_os = "macos")]
    unsafe {
        pthread_set_qos_class_self_np(code, 0);
    }
    #[cfg(not(target_os = "macos"))]
    let _ = code;
}

/// The machine: its name and its core types, fastest first, as (name, logical cores). macOS reports them through
/// sysctl (hw.perflevelN); elsewhere one level of every core, for now.
fn machine() -> (String, Vec<(String, usize)>) {
    let total = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1);
    let sysctl = |k: &str| {
        std::process::Command::new("sysctl").arg("-n").arg(k).output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
    };
    let name = sysctl("machdep.cpu.brand_string").unwrap_or("unknown".into());
    let levels: usize = sysctl("hw.nperflevels").and_then(|v| v.parse().ok()).unwrap_or(0);
    let mut out = vec![];
    for l in 0..levels {
        let n = sysctl(&format!("hw.perflevel{l}.logicalcpu")).and_then(|v| v.parse().ok()).unwrap_or(0);
        out.push((sysctl(&format!("hw.perflevel{l}.name")).unwrap_or(format!("level{l}")), n));
    }
    if out.is_empty() {
        out.push(("all".into(), total));
    }
    (name, out)
}

/// A thread count: a number, `all`, `all-N` (all but N), `top` (the fastest core type's count), `rest` (all but those), `half`, or a core type's
/// name from `machine()` (e.g. `Super`, `Performance`). Lets one script run on any machine.
fn threads_of(tok: &str, levels: &[(String, usize)]) -> usize {
    let total: usize = levels.iter().map(|l| l.1).sum();
    match tok {
        "all" => total,
        "top" => levels[0].1,
        "rest" => (total - levels[0].1).max(1),
        "half" => (total / 2).max(1),
        _ if tok.starts_with("all-") => total.saturating_sub(tok[4..].parse::<usize>().unwrap()).max(1),
        _ => tok.parse().unwrap_or_else(|_| levels.iter().find(|l| l.0.eq_ignore_ascii_case(tok)).unwrap_or_else(|| panic!("threads {tok}")).1),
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

/// The acceleration at p from the tree (stackless walk; t2 = theta²). near_only (`bn`): only the leaf sums (the
/// near field), the part a GPU far-field walk would leave to the CPU in f64.
#[inline]
fn accel(s: &Sorted, nodes: &[Node], p: &[f64; 3], t2: f64, quad: bool, near_only: bool) -> [f64; 3] {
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
}

/// Every body's acceleration, over the current rayon pool.
fn walk(s: &Sorted, nodes: &[Node], theta: f64, quad: bool, near_only: bool) -> Vec<[f64; 3]> {
    let t2 = theta * theta;
    s.x.par_iter().with_min_len(256).map(|p| accel(s, nodes, p, t2, quad, near_only)).collect()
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

/// The last thermal pressure level in a powermetrics log (env PM), or "" without one.
fn thermal_now() -> String {
    let Ok(path) = std::env::var("PM") else { return String::new() };
    let Ok(text) = std::fs::read_to_string(path) else { return String::new() };
    text.lines().rev().find_map(|l| l.strip_prefix("Current pressure level: ")).unwrap_or("").trim().to_string()
}

/// With env PM (a powermetrics log) and COOL=1: wait, at most `COOL_MAX` s (default 180), until thermal pressure
/// is Nominal, so every case starts on a cool chip. Returns the seconds waited.
fn cool_down() -> f64 {
    if std::env::var("COOL").ok().as_deref() != Some("1") {
        return 0.0;
    }
    let max: f64 = std::env::var("COOL_MAX").ok().and_then(|v| v.parse().ok()).unwrap_or(180.0);
    let t0 = Instant::now();
    while (Instant::now() - t0).as_secs_f64() < max {
        let t = thermal_now();
        if t.is_empty() || t == "Nominal" {
            break;
        }
        std::thread::sleep(std::time::Duration::from_secs(2));
    }
    (Instant::now() - t0).as_secs_f64()
}

/// One case: a frame pool and a filler pool, each with its QoS class and thread count (0 = absent).
struct Case {
    label: String,
    fg_q: String,
    fg_t: usize,
    bg_q: String,
    bg_t: usize,
    promote: bool, // the filler goes to user-interactive halfway (its deadline near)
}

/// Run one case: frames of fg_n bodies (tree + walk, `bq0.8`), paced at hz (0 = back to back), beside a filler that
/// does the same on bg_n other bodies over and over. Returns its JSON line.
#[allow(clippy::too_many_arguments)]
fn run_case(c: &Case, fx: &std::sync::Arc<Vec<[f64; 3]>>, fm: &std::sync::Arc<Vec<f64>>, bx: &std::sync::Arc<Vec<[f64; 3]>>, bm: &std::sync::Arc<Vec<f64>>, seconds: f64, hz: f64, extra: &str) -> String {
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::Arc;
    use std::time::Duration;
    let waited = cool_down();
    let thermal_start = thermal_now();
    let warm = 1.0f64;
    let stop = Arc::new(AtomicBool::new(false));
    let promote_now = Arc::new(AtomicBool::new(false));
    let half_flag = Arc::new(AtomicBool::new(false));
    let jobs = [Arc::new(AtomicU64::new(0)), Arc::new(AtomicU64::new(0))];
    let filler = if c.bg_t > 0 {
        let (stop, promote_now, half_flag) = (stop.clone(), promote_now.clone(), half_flag.clone());
        let jobs = [jobs[0].clone(), jobs[1].clone()];
        let (bx, bm) = (bx.clone(), bm.clone());
        let qc = qos_code(&c.bg_q);
        // FILLER_CALLER: the QoS of the thread that hands the filler's jobs to its pool and waits on them (default:
        // the filler's own class). Round 11: a higher-QoS waiter did not lift the pool.
        let caller = std::env::var("FILLER_CALLER").ok().filter(|v| !v.is_empty()).map(|v| qos_code(&v)).unwrap_or(qc);
        let bt = c.bg_t;
        Some(std::thread::spawn(move || {
            set_qos(caller);
            let pool = rayon::ThreadPoolBuilder::new().num_threads(bt).start_handler(move |_| set_qos(qc)).build().unwrap();
            let mut promoted = false;
            while !stop.load(Ordering::Relaxed) {
                if !promoted && promote_now.load(Ordering::Relaxed) {
                    pool.broadcast(|_| set_qos(0x21));
                    set_qos(0x21);
                    promoted = true;
                }
                let acc = pool.install(|| {
                    let (s, _, nodes) = tree(&bx, &bm);
                    walk(&s, &nodes, 0.8, true, false)
                });
                std::hint::black_box(acc);
                let k = usize::from(half_flag.load(Ordering::Relaxed));
                jobs[k].fetch_add(1, Ordering::Relaxed);
            }
        }))
    } else {
        None
    };
    let mut frames: [Vec<f64>; 2] = [vec![], vec![]];
    let t_start = Instant::now();
    let (mut t_meas, mut t_half) = (None, None);
    let mark = |now: Instant, el: f64, t_meas: &mut Option<Instant>, t_half: &mut Option<Instant>| {
        if el >= warm && t_meas.is_none() {
            *t_meas = Some(now);
            jobs[0].store(0, Ordering::Relaxed);
        }
        if el >= warm + seconds / 2.0 && t_half.is_none() {
            *t_half = Some(now);
            half_flag.store(true, Ordering::Relaxed);
            if c.promote {
                promote_now.store(true, Ordering::Relaxed);
            }
        }
    };
    if c.fg_t > 0 {
        let fq = qos_code(&c.fg_q);
        set_qos(fq);
        let pool = rayon::ThreadPoolBuilder::new().num_threads(c.fg_t).start_handler(move |_| set_qos(fq)).build().unwrap();
        let period = if hz > 0.0 { 1.0 / hz } else { 0.0 };
        let mut next = Instant::now();
        loop {
            let now = Instant::now();
            let el = (now - t_start).as_secs_f64();
            if el >= warm + seconds {
                break;
            }
            mark(now, el, &mut t_meas, &mut t_half);
            let f0 = Instant::now();
            let acc = pool.install(|| {
                let (s, _, nodes) = tree(fx, fm);
                walk(&s, &nodes, 0.8, true, false)
            });
            std::hint::black_box(acc);
            let ft = (Instant::now() - f0).as_secs_f64();
            if el >= warm {
                frames[usize::from(t_half.is_some())].push(ft);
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
        loop {
            let now = Instant::now();
            let el = (now - t_start).as_secs_f64();
            if el >= warm + seconds {
                break;
            }
            mark(now, el, &mut t_meas, &mut t_half);
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    set_qos(0x21);
    let t_end = Instant::now();
    stop.store(true, Ordering::Relaxed);
    if let Some(h) = filler {
        h.join().unwrap();
    }
    let d0 = (t_half.unwrap() - t_meas.unwrap()).as_secs_f64();
    let d1 = (t_end - t_half.unwrap()).as_secs_f64();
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
    format!(
        "{{\"case\": \"{}\", \"fg_qos\": \"{}\", \"fg_threads\": {}, \"bg_qos\": \"{}\", \"bg_threads\": {}, \"promote\": {}, \"hz\": {hz}, \"seconds\": {seconds}, {extra}\"filler_caller\": \"{}\", \"leaf\": {}, \"qos_supported\": {QOS_SUPPORTED}, \"cooled_s\": {:.0}, \"thermal_start\": \"{thermal_start}\", \"thermal_end\": \"{}\", \"fg_first_half\": {}, \"fg_second_half\": {}, \"bg_jobs_per_s_first_half\": {:.3}, \"bg_jobs_per_s_second_half\": {:.3}}}",
        c.label,
        c.fg_q,
        c.fg_t,
        c.bg_q,
        c.bg_t,
        c.promote,
        std::env::var("FILLER_CALLER").unwrap_or_default(),
        leaf(),
        waited,
        thermal_now(),
        stats(&mut f0),
        stats(&mut f1),
        j0 / d0,
        j1 / d1
    )
}

fn load_bodies(n: usize, dist: &str) -> (std::sync::Arc<Vec<[f64; 3]>>, std::sync::Arc<Vec<f64>>) {
    let (x, m) = bodies(n.max(1), dist);
    (std::sync::Arc::new(x), std::sync::Arc::new(m))
}

fn open_log(name: &str, default_dir: &str) -> std::fs::File {
    let out_dir = std::env::var("OUT").unwrap_or(default_dir.into());
    std::fs::create_dir_all(&out_dir).unwrap();
    std::fs::OpenOptions::new().create(true).append(true).open(format!("{out_dir}/{name}")).unwrap()
}

/// `mix` (round 11): a user-interactive frame of fg_threads beside fillers given as `none`, or a class and a thread
/// count (`ut18`, `bg6`), with a trailing `p` to promote the filler halfway.
/// Usage: srkit-cputree mix <fg_n> <bg_n> <fg_threads> <specs,...> <seconds> <hz> [dist]; results to $OUT/mix.jsonl.
fn mix(args: &[String]) {
    let (fg_n, bg_n): (usize, usize) = (args[0].parse().unwrap(), args[1].parse().unwrap());
    let fg_t: usize = args[2].parse().unwrap();
    let (seconds, hz): (f64, f64) = (args[4].parse().unwrap(), args[5].parse().unwrap());
    let dist = args.get(6).cloned().unwrap_or("cube".into());
    let mut log = open_log("mix.jsonl", "results/round11");
    let (fx, fm) = load_bodies(fg_n, &dist);
    let (bx, bm) = load_bodies(bg_n, &dist);
    set_qos(0x21);
    for spec in args[3].split(',') {
        let (bq, bt, promote) = if spec == "none" {
            (String::new(), 0usize, false)
        } else {
            let core = spec.trim_end_matches('p');
            (core[..2].to_string(), core[2..].parse().unwrap(), spec.ends_with('p'))
        };
        let c = Case { label: spec.into(), fg_q: "ui".into(), fg_t, bg_q: bq, bg_t: bt, promote };
        let extra = format!("\"mode\": \"mix\", \"spec\": \"{spec}\", \"fg_n\": {fg_n}, \"bg_n\": {bg_n}, \"dist\": \"{dist}\", ");
        let line = run_case(&c, &fx, &fm, &bx, &bm, seconds, hz, &extra);
        println!("{line}");
        writeln!(log, "{line}").unwrap();
        std::thread::sleep(std::time::Duration::from_secs(2));
    }
}

/// `pools` (round 12): any frame pool beside any filler pool. A case is `FG/BG`, each side `-` (absent) or
/// `qos:threads`, threads as in `threads_of` (a number, all, top, rest, half or a core type's name); a trailing `p`
/// on the filler promotes it halfway. E.g. `ui:top/ut:rest`, `ui:all/-`, `-/ui:all` (the filler alone, the
/// machine's whole throughput), `in:top/in:rest`, `ui:top/bg:allp`.
/// Usage: srkit-cputree pools <fg_n> <bg_n> <cases,...> <seconds> <hz> [dist]; results to $OUT/pools.jsonl. Env as
/// for mix, plus PM (a powermetrics log: thermal pressure is recorded) and COOL=1 (wait for Nominal before each case).
fn pools(args: &[String]) {
    let (fg_n, bg_n): (usize, usize) = (args[0].parse().unwrap(), args[1].parse().unwrap());
    let (seconds, hz): (f64, f64) = (args[3].parse().unwrap(), args[4].parse().unwrap());
    let dist = args.get(5).cloned().unwrap_or("cube".into());
    let (name, levels) = machine();
    let lv: Vec<String> = levels.iter().map(|(n, c)| format!("\"{n}\": {c}")).collect();
    let mut log = open_log("pools.jsonl", "results/round12");
    let (fx, fm) = load_bodies(fg_n, &dist);
    let (bx, bm) = load_bodies(bg_n, &dist);
    set_qos(0x21);
    let side = |t: &str| -> (String, usize, bool) {
        if t == "-" {
            return (String::new(), 0, false);
        }
        let promote = t.ends_with('p') && !t.ends_with("top");
        let t = if promote { &t[..t.len() - 1] } else { t };
        let (q, n) = t.split_once(':').unwrap_or_else(|| panic!("side {t}: qos:threads or -"));
        qos_code(q);
        (q.into(), threads_of(n, &levels), promote)
    };
    for case in args[2].split(',') {
        let (f, b) = case.split_once('/').unwrap_or_else(|| panic!("case {case}: FG/BG"));
        let (fq, ft, _) = side(f);
        let (bq, bt, promote) = side(b);
        let c = Case { label: case.into(), fg_q: fq, fg_t: ft, bg_q: bq, bg_t: bt, promote };
        let extra = format!("\"mode\": \"pools\", \"machine\": \"{name}\", \"core_types\": {{{}}}, \"fg_n\": {fg_n}, \"bg_n\": {bg_n}, \"dist\": \"{dist}\", ", lv.join(", "));
        let line = run_case(&c, &fx, &fm, &bx, &bm, seconds, hz, &extra);
        println!("{line}");
        writeln!(log, "{line}").unwrap();
        std::thread::sleep(std::time::Duration::from_secs(2));
    }
}

/// Frame-time statistics as JSON (times in seconds; budget from hz, none when hz = 0).
fn frame_stats(v: &mut [f64], hz: f64) -> String {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let ms: Vec<f64> = v.iter().map(|t| t * 1e3).collect();
    let miss = if hz > 0.0 { ms.iter().filter(|&&t| t > 1e3 / hz).count() } else { 0 };
    format!(
        "{{\"frames\": {}, \"median_ms\": {}, \"p95_ms\": {}, \"p99_ms\": {}, \"max_ms\": {}, \"over_budget\": {}}}",
        ms.len(),
        jnum(quantile(&ms, 0.5)),
        jnum(quantile(&ms, 0.95)),
        jnum(quantile(&ms, 0.99)),
        jnum(ms.last().copied().unwrap_or(f64::NAN)),
        miss
    )
}

/// `gaps` (round 13): slack work in chunks it can stop between, run free or only in the frame's idle time. The slack
/// work is the walk of a fixed tree over bg_n bodies (built once), CHUNK bodies a chunk (default 256, about 0.5 ms on
/// one core of this M5 Max). A case is `FG/BG`: FG `-` or `qos:threads`; BG `-` or `qos:threads:gate`, gate `free`
/// (always running) or `gap` (a slack thread starts a chunk only if, by its own running estimate of a chunk's time,
/// the chunk ends MARGIN_MS before the next frame starts; default 0.5. No chunk starts while a frame runs). Threads as in `threads_of`. The frame is round 12's (tree + walk of fg_n bodies, paced at hz).
/// Usage: srkit-cputree gaps <fg_n> <bg_n> <cases,...> <seconds> <hz> [dist]; results to $OUT/gaps.jsonl. Env as
/// for pools (PM, COOL).
fn gaps(args: &[String]) {
    use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
    use std::sync::Arc;
    use std::time::Duration;
    let (fg_n, bg_n): (usize, usize) = (args[0].parse().unwrap(), args[1].parse().unwrap());
    let (seconds, hz): (f64, f64) = (args[3].parse().unwrap(), args[4].parse().unwrap());
    let dist = args.get(5).cloned().unwrap_or("cube".into());
    let chunk: usize = std::env::var("CHUNK").ok().and_then(|v| v.parse().ok()).unwrap_or(256);
    let margin: f64 = std::env::var("MARGIN_MS").ok().and_then(|v| v.parse().ok()).unwrap_or(0.5) * 1e-3;
    let (name, levels) = machine();
    let lv: Vec<String> = levels.iter().map(|(n, c)| format!("\"{n}\": {c}")).collect();
    let mut log = open_log("gaps.jsonl", "results/round13");
    let (fx, fm) = load_bodies(fg_n, &dist);
    let (bx, bm) = load_bodies(bg_n, &dist);
    set_qos(0x21);
    let (bs, _, bnodes) = rayon::ThreadPoolBuilder::new().build().unwrap().install(|| tree(&bx, &bm));
    let (bs, bnodes) = (Arc::new(bs), Arc::new(bnodes));
    let nchunks = bg_n.div_ceil(chunk);
    for case in args[2].split(',') {
        let (f, b) = case.split_once('/').unwrap_or_else(|| panic!("case {case}: FG/BG"));
        let (fq, ft) = if f == "-" { (String::new(), 0) } else {
            let (q, n) = f.split_once(':').unwrap();
            qos_code(q);
            (q.to_string(), threads_of(n, &levels))
        };
        let (bq, bt, gap) = if b == "-" { (String::new(), 0, false) } else {
            let parts: Vec<&str> = b.split(':').collect();
            qos_code(parts[0]);
            let gate = parts.get(2).copied().unwrap_or("free");
            assert!(gate == "free" || gate == "gap", "gate {gate}: free or gap");
            (parts[0].to_string(), threads_of(parts[1], &levels), gate == "gap")
        };
        let waited = cool_down();
        let thermal_start = thermal_now();
        let warm = 1.0f64;
        let stop = Arc::new(AtomicBool::new(false));
        // gap: slack may run until this time (ns since t0); 0 while a frame runs. free: never closes.
        let t0 = Instant::now();
        let open_until = Arc::new(AtomicU64::new(if gap { 0 } else { u64::MAX }));
        let half = Arc::new(AtomicBool::new(false));
        let done = Arc::new([AtomicU64::new(0), AtomicU64::new(0)]); // slack bodies, before and after half time
        let next_chunk = Arc::new(AtomicU64::new(0));
        let inflight = Arc::new(AtomicUsize::new(0));
        let mut handles = vec![];
        for _ in 0..bt {
            let (stop, open_until, half, done, next_chunk, inflight) = (stop.clone(), open_until.clone(), half.clone(), done.clone(), next_chunk.clone(), inflight.clone());
            let (bs, bnodes) = (bs.clone(), bnodes.clone());
            let qc = qos_code(&bq);
            handles.push(std::thread::spawn(move || {
                set_qos(qc);
                let t2 = 0.8 * 0.8;
                let mut est = 0.5e6f64; // this thread's running estimate of a chunk's time, ns
                while !stop.load(Ordering::Relaxed) {
                    let now = (Instant::now() - t0).as_nanos() as f64;
                    if now + est > open_until.load(Ordering::Acquire) as f64 {
                        std::thread::sleep(Duration::from_micros(50));
                        continue;
                    }
                    let c0 = Instant::now();
                    inflight.fetch_add(1, Ordering::AcqRel);
                    let c = (next_chunk.fetch_add(1, Ordering::Relaxed) as usize) % nchunks;
                    let (lo, hi) = (c * chunk, ((c + 1) * chunk).min(bg_n));
                    let mut sink = 0.0;
                    for p in &bs.x[lo..hi] {
                        sink += accel(&bs, &bnodes, p, t2, true, false)[0];
                    }
                    std::hint::black_box(sink);
                    inflight.fetch_sub(1, Ordering::AcqRel);
                    let took = (Instant::now() - c0).as_nanos() as f64;
                    est = if took > est { took } else { 0.9 * est + 0.1 * took }; // quick to rise, slow to fall
                    done[usize::from(half.load(Ordering::Relaxed))].fetch_add((hi - lo) as u64, Ordering::Relaxed);
                }
            }));
        }
        let mut frames: [Vec<f64>; 2] = [vec![], vec![]];
        let mut busy_at_start = 0usize; // slack chunks still running when a frame starts, summed over frames
        let t_start = Instant::now();
        let (mut t_meas, mut t_half) = (None::<Instant>, None::<Instant>);
        let mut mark = |now: Instant| {
            let el = (now - t_start).as_secs_f64();
            if el >= warm && t_meas.is_none() {
                t_meas = Some(now);
                done[0].store(0, Ordering::Relaxed);
            }
            if el >= warm + seconds / 2.0 && t_half.is_none() {
                t_half = Some(now);
                half.store(true, Ordering::Relaxed);
            }
            el
        };
        if ft > 0 {
            let fqc = qos_code(&fq);
            set_qos(fqc);
            let pool = rayon::ThreadPoolBuilder::new().num_threads(ft).start_handler(move |_| set_qos(fqc)).build().unwrap();
            let period = if hz > 0.0 { 1.0 / hz } else { 0.0 };
            let mut next = Instant::now();
            loop {
                let el = mark(Instant::now());
                if el >= warm + seconds {
                    break;
                }
                if gap {
                    open_until.store(0, Ordering::Release);
                }
                let f0 = Instant::now();
                let busy = inflight.load(Ordering::Acquire);
                if std::env::var("DEBUG_GATE").is_ok() && el >= warm {
                    let w0 = Instant::now();
                    while inflight.load(Ordering::Acquire) > 0 && (Instant::now() - w0).as_secs_f64() < 0.01 {}
                    eprintln!("slack chunks running at frame start {busy}, done after {:.3} ms", (Instant::now() - w0).as_secs_f64() * 1e3);
                }
                let acc = pool.install(|| {
                    let (s, _, nodes) = tree(&fx, &fm);
                    walk(&s, &nodes, 0.8, true, false)
                });
                std::hint::black_box(acc);
                let tf = (Instant::now() - f0).as_secs_f64();
                if el >= warm {
                    frames[usize::from(half.load(Ordering::Relaxed))].push(tf);
                    busy_at_start += busy;
                }
                if period > 0.0 {
                    next += Duration::from_secs_f64(period);
                    let now = Instant::now();
                    if next > now {
                        if gap {
                            let until = (next - t0).as_secs_f64() - margin;
                            open_until.store((until.max(0.0) * 1e9) as u64, Ordering::Release);
                        }
                        std::thread::sleep(next - now);
                    } else {
                        next = now;
                    }
                }
            }
        } else {
            open_until.store(u64::MAX, Ordering::Release);
            loop {
                if mark(Instant::now()) >= warm + seconds {
                    break;
                }
                std::thread::sleep(Duration::from_millis(20));
            }
        }
        set_qos(0x21);
        let t_end = Instant::now();
        stop.store(true, Ordering::Relaxed);
        for h in handles {
            h.join().unwrap();
        }
        let d0 = (t_half.unwrap() - t_meas.unwrap()).as_secs_f64();
        let d1 = (t_end - t_half.unwrap()).as_secs_f64();
        let nframes = frames[0].len() + frames[1].len();
        let (mut f0, mut f1) = (std::mem::take(&mut frames[0]), std::mem::take(&mut frames[1]));
        let line = format!(
            "{{\"mode\": \"gaps\", \"case\": \"{case}\", \"machine\": \"{name}\", \"core_types\": {{{}}}, \"fg_n\": {fg_n}, \"bg_n\": {bg_n}, \"dist\": \"{dist}\", \"fg_qos\": \"{fq}\", \"fg_threads\": {ft}, \"bg_qos\": \"{bq}\", \"bg_threads\": {bt}, \"gate\": \"{}\", \"chunk\": {chunk}, \"margin_ms\": {}, \"hz\": {hz}, \"seconds\": {seconds}, \"leaf\": {}, \"qos_supported\": {QOS_SUPPORTED}, \"cooled_s\": {waited:.0}, \"thermal_start\": \"{thermal_start}\", \"thermal_end\": \"{}\", \"fg_first_half\": {}, \"fg_second_half\": {}, \"slack_chunks_running_at_frame_start\": {}, \"bg_bodies_per_s_first_half\": {:.0}, \"bg_bodies_per_s_second_half\": {:.0}}}",
            lv.join(", "),
            if bt == 0 { "" } else if gap { "gap" } else { "free" },
            margin * 1e3,
            leaf(),
            thermal_now(),
            frame_stats(&mut f0, hz),
            frame_stats(&mut f1, hz),
            jnum(if nframes > 0 { busy_at_start as f64 / nframes as f64 } else { f64::NAN }),
            done[0].load(Ordering::Relaxed) as f64 / d0,
            done[1].load(Ordering::Relaxed) as f64 / d1
        );
        println!("{line}");
        writeln!(log, "{line}").unwrap();
        std::thread::sleep(Duration::from_secs(2));
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("mix") => return mix(&args[1..]),
        Some("pools") => return pools(&args[1..]),
        Some("gaps") => return gaps(&args[1..]),
        Some("machine") => {
            let (name, levels) = machine();
            println!("{name}: {levels:?}; QoS supported: {QOS_SUPPORTED}");
            return;
        }
        _ => {}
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
                        .start_handler(move |_| set_qos(qc))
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
