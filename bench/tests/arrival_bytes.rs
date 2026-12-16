//! The exact clock decides; the fast paths only pick candidates (round 17, `BATCH.md`). For light arrivals at a seat
//! (round 15's scene), every way of finding "which events arrive in this window" must give the same answer to the
//! byte: the same event indices in the same order, and the same exact millisecond tick for each (compared as the
//! bits of the tick count).
//!
//! - **exact scan**: SRKit's `srkit_log::exact::arrival_tick` (384-bit clock) on every event; the reference.
//! - **CPU f64 filter**: the f64 arrival time picks candidates with 1e-9 yr to spare, the exact settle decides (as
//!   `Scene::due` and the benchmarks' `arr_scan`).
//! - **GPU f32 filter**: the WGSL kernel `ARRIVE` of `web/arrive.js`, emulated here in `f32` in both of its modes
//!   (`raw`: the event in f32; `rebased`: the CPU's f64 arrival time in f32), with the margin widened by a worst-case
//!   GPU rounding error, then the exact settle decides. `web/ci_gpu.mjs` runs the real WGSL on a software GPU against
//!   the same scenes (`web/arrive-ci.json`, written and checked here).
//!
//! The windows are the loop's frames and, for the edge cases, windows whose ends sit exactly on an event's tick
//! (lo = tick: in; lo = tick + 1: out; hi = tick: out; hi = tick + 1: in).
//!
//! `SRKIT_WRITE_FIXTURE=1 cargo test --release --test arrival_bytes` rewrites `web/arrive-ci.json`.
use srkit_bench::arrive::{Scene, YEAR_MS};
use srkit_core::{kinematics::Event, Vec3};

/// The scenes: (events, seed, radius ly, span yr, beta, Hz).
const SCENES: [(usize, u64, f64, f64, f64, f64); 3] = [
    (600, 11, 50.0, 0.05, 0.0, 120.0),
    (600, 12, 50.0, 0.05, 0.6, 120.0),
    (400, 13, 2000.0, 0.1, 0.3, 60.0),
];
/// The f32 filter's margin either side of a window, in frames: at least one (as `web/arrive.js`'s default), and more
/// when the worst-case GPU error over the scene's events (`gpu_err`) is larger; then twice that error, rounded up to
/// whole frames. This is the rule the docs state: the margin must cover the f32 error, which grows with the
/// magnitudes in f32 (the light-years of a raw event, the years since the last rebase).
fn margin_frames(c: &Case, rebased: bool) -> f64 {
    let worst = (0..c.ticks.len())
        .map(|i| gpu_err(c.sc.ev[i], c.recv[i], rebased))
        .fold(0.0, f64::max);
    (2.0 * worst / c.sc.dt).ceil().max(1.0)
}
/// Worst-case GPU error assumed for the f32 filter, in units of 2⁻²⁴ (ulps) of the magnitudes involved: WGSL allows
/// 2.5 ulps for `/` and for `sqrt`, and the compiler may fuse; 16 is well beyond the sum.
const GPU_ULPS: f64 = 16.0;

struct Case {
    sc: Scene,
    /// The exact tick of every event, ms since the epoch (NaN: never arrives).
    ticks: Vec<f64>,
    /// The f64 arrival time of every event, years.
    recv: Vec<f64>,
    /// Windows [lo, hi) in ms since the epoch.
    windows: Vec<(f64, f64)>,
}

fn case(k: usize) -> Case {
    let (n, seed, radius, span, beta, hz) = SCENES[k];
    let sc = Scene::new(n, seed, radius, span, beta, hz);
    let ticks: Vec<f64> = (0..n).map(|i| sc.settle(i)).collect();
    let seat = sc.seat.view();
    let recv: Vec<f64> = sc
        .ev
        .iter()
        .map(|e| seat.recv(Event::new(e[0], Vec3::new(e[1], e[2], e[3]))))
        .collect();
    // the loop's frames over the span (and one before, one after)
    let frames = (span / sc.dt).ceil() as i64;
    let mut windows: Vec<(f64, f64)> = (-1..=frames)
        .map(|f| (sc.bound(f as f64), sc.bound(f as f64 + 1.0)))
        .collect();
    // edge windows on twenty events' exact ticks
    for i in (0..n).step_by(n / 20) {
        let t = ticks[i];
        assert!(t.is_finite());
        let w = 1000.0;
        windows.extend([(t, t + w), (t + 1.0, t + w), (t - w, t), (t - w, t + 1.0)]);
    }
    Case {
        sc,
        ticks,
        recv,
        windows,
    }
}

/// The exact answer for a window: (index, tick bits), in index order.
fn exact_list(c: &Case, (lo, hi): (f64, f64)) -> Vec<(u32, u64)> {
    (0..c.ticks.len())
        .filter(|&i| c.ticks[i] >= lo && c.ticks[i] < hi)
        .map(|i| (i as u32, c.ticks[i].to_bits()))
        .collect()
}

/// Candidates, then the exact settle (fresh, not the cached tick) on each.
fn settle_candidates(
    c: &Case,
    cand: impl Iterator<Item = usize>,
    (lo, hi): (f64, f64),
) -> Vec<(u32, u64)> {
    cand.filter_map(|i| {
        let t = c.sc.settle(i);
        (t >= lo && t < hi).then_some((i as u32, t.to_bits()))
    })
    .collect()
}

/// The WGSL `ARRIVE` in f32: the event's arrival time, as the GPU estimates it.
fn arrive_f32(e: [f64; 4], recv: f64, beta: f64, rebased: bool) -> f32 {
    if rebased {
        return recv as f32;
    }
    let [t, x, y, z] = e.map(|v| v as f32);
    let b = beta as f32;
    let d = [x - b * t, y, z];
    let dv = d[0] * b;
    let d2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    let s = if d2 == 0.0 {
        0.0
    } else {
        d2 / (dv + (dv * dv + (1.0 - b * b) * d2).sqrt())
    };
    t + s
}

/// A bound on the GPU's error in `arrive_f32`, for the worst case allowed (GPU_ULPS of the magnitudes involved).
fn gpu_err(e: [f64; 4], recv: f64, rebased: bool) -> f64 {
    let u = GPU_ULPS * 2f64.powi(-24);
    if rebased {
        u * recv.abs()
    } else {
        let r = (e[1] * e[1] + e[2] * e[2] + e[3] * e[3]).sqrt();
        u * (e[0].abs() + 4.0 * r)
    }
}

#[test]
fn every_path_gives_the_same_bytes() {
    let mut windows = 0;
    let mut edge_cases_in = 0;
    for (k, scene) in SCENES.iter().enumerate() {
        let c = case(k);
        let beta = scene.4;
        for &w in &c.windows {
            let want = exact_list(&c, w);
            edge_cases_in += want.len();
            // CPU f64 filter
            let (t0, t1) = (w.0 / YEAR_MS - 1e-9, w.1 / YEAR_MS + 1e-9);
            let cpu = settle_candidates(
                &c,
                (0..c.ticks.len()).filter(|&i| c.recv[i] >= t0 && c.recv[i] < t1),
                w,
            );
            assert_eq!(cpu, want, "scene {k}, window {w:?}: CPU f64 filter");
            // GPU f32 filter, both modes
            for rebased in [false, true] {
                let m = margin_frames(&c, rebased) * c.sc.dt;
                let (lo, hi) = ((w.0 / YEAR_MS - m) as f32, (w.1 / YEAR_MS + m) as f32);
                let flag = |i: usize| {
                    let ta = arrive_f32(c.sc.ev[i], c.recv[i], beta, rebased);
                    ta >= lo && ta < hi
                };
                // never misses, even with the GPU's estimate off by the worst case either way
                for &(i, _) in &want {
                    let i = i as usize;
                    let ta = arrive_f32(c.sc.ev[i], c.recv[i], beta, rebased) as f64;
                    let err = gpu_err(c.sc.ev[i], c.recv[i], rebased);
                    assert!(
                        ta - err >= lo as f64 && ta + err < hi as f64,
                        "scene {k}, window {w:?}, rebased {rebased}: event {i} at {ta} yr ± {err:e} is not safely inside [{lo}, {hi})"
                    );
                }
                let gpu = settle_candidates(&c, (0..c.ticks.len()).filter(|&i| flag(i)), w);
                assert_eq!(
                    gpu, want,
                    "scene {k}, window {w:?}, rebased {rebased}: GPU f32 filter"
                );
            }
            windows += 1;
        }
    }
    assert!(
        windows > 200 && edge_cases_in > 1000,
        "{windows} windows, {edge_cases_in} arrivals"
    );
}

/// With no margin the f32 filter does miss events at the edges: the margin is what makes it safe.
#[test]
fn the_margin_is_needed() {
    let c = case(2);
    let mut missed = 0;
    for &w in &c.windows {
        let (lo, hi) = ((w.0 / YEAR_MS) as f32, (w.1 / YEAR_MS) as f32);
        for (i, _) in exact_list(&c, w) {
            let ta = arrive_f32(c.sc.ev[i as usize], c.recv[i as usize], SCENES[2].4, false);
            missed += !(ta >= lo && ta < hi) as usize;
        }
    }
    assert!(
        missed > 0,
        "the f32 filter with no margin missed nothing: the test scene is too easy"
    );
    println!("f32 filter with no margin: {missed} arrivals missed (radius 2000 ly)");
}

/// The fixture `web/ci_gpu.mjs` reads: the scenes, their windows and the exact answers. Checked against a fresh
/// computation here, so it cannot drift from SRKit.
#[test]
fn gpu_fixture_is_current() {
    let mut s = format!("{{\"year_ms\": {YEAR_MS:?}, \"gpu_ulps\": {GPU_ULPS:?}, \"scenes\": [\n");
    for (k, &(n, seed, radius, span, beta, hz)) in SCENES.iter().enumerate() {
        let c = case(k);
        let f = |v: &[f64]| {
            v.iter()
                .map(|x| format!("{x:?}"))
                .collect::<Vec<_>>()
                .join(",")
        };
        let ev: Vec<f64> = c.sc.ev.iter().flatten().copied().collect();
        let win: Vec<String> = c
            .windows
            .iter()
            .map(|&w| {
                let l = exact_list(&c, w)
                    .iter()
                    .map(|(i, _)| i.to_string())
                    .collect::<Vec<_>>()
                    .join(",");
                format!(
                    "{{\"lo_ms\": {:?}, \"hi_ms\": {:?}, \"due\": [{l}]}}",
                    w.0, w.1
                )
            })
            .collect();
        s += &format!(
            "{{\"n\": {n}, \"seed\": {seed}, \"radius\": {radius:?}, \"span\": {span:?}, \"beta\": {beta:?}, \"hz\": {hz:?}, \"dt_yr\": {:?}, \"margin_frames\": {{\"raw\": {:?}, \"rebased\": {:?}}},\n\"events\": [{}],\n\"recv\": [{}],\n\"ticks_ms\": [{}],\n\"windows\": [\n{}]}}{}\n",
            c.sc.dt,
            margin_frames(&c, false),
            margin_frames(&c, true),
            f(&ev),
            f(&c.recv),
            f(&c.ticks),
            win.join(",\n"),
            if k + 1 < SCENES.len() { "," } else { "" }
        );
    }
    s += "]}\n";
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/web/arrive-ci.json");
    if std::env::var("SRKIT_WRITE_FIXTURE").is_ok() {
        std::fs::write(path, &s).unwrap();
    }
    let have =
        std::fs::read_to_string(path).expect("web/arrive-ci.json: run with SRKIT_WRITE_FIXTURE=1");
    assert!(
        have == s,
        "web/arrive-ci.json is out of date: rerun with SRKIT_WRITE_FIXTURE=1"
    );
}
