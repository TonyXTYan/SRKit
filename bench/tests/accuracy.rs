//! The CPU fast paths of rounds 3 to 6 (`src/scale.rs`, `src/simd.rs`) against SRKit's own `f64` paths, with
//! bounds: the `f64` paths to a few ulps, the `f32` ones to the figures measured in `BATCH.md` with headroom. Run
//! in CI (`cargo test --release` in `bench/`, LTO off, as Cargo.toml's `cdylib` + LTO does not link test binaries).
use srkit_bench::scale::accuracy;

/// The numbers after `"key": ` in a line of `accuracy()`'s output.
fn num(line: &str, key: &str) -> f64 {
    let at = line
        .find(&format!("\"{key}\": "))
        .unwrap_or_else(|| panic!("{key} in {line}"))
        + key.len()
        + 4;
    let rest = &line[at..];
    let end = rest.find([',', '}']).unwrap();
    rest[..end].trim().parse().unwrap()
}
fn has(line: &str, s: &str) -> bool {
    line.contains(s)
}

#[test]
fn fast_paths_match_srkit() {
    let a = accuracy();
    let lines: Vec<&str> = a.lines().filter(|l| l.contains("\"workload\"")).collect();
    assert!(lines.len() >= 20, "{a}");
    let mut seen = 0;
    for l in &lines {
        let f64_path = [
            "\"aberrate (scalar)\"",
            "\"soa64\"",
            "\"simd64\"",
            "\"RigidBody::seen (scalar)\"",
        ]
        .iter()
        .any(|p| l.contains(p));
        if has(l, "\"aberration\"") {
            let (am, dm) = (num(l, "angle_rad_max"), num(l, "doppler_rel_max"));
            let (lim_a, lim_d) = if f64_path {
                (1e-13, 1e-13)
            } else {
                (2e-5, 2e-5)
            };
            assert!(am < lim_a && dm < lim_d, "{l}");
            seen += 1;
        } else if has(l, "\"vertex\"") {
            // f32 emission time at t = 1500: one ulp of 1500 is 1.2e-4
            let (tm, km, dm) = (
                num(l, "emit_t_abs_max"),
                num(l, "k_rad_max"),
                num(l, "doppler_rel_max"),
            );
            let (lt, lk) = if f64_path {
                (1e-11, 1e-13)
            } else {
                (1e-3, 2e-6)
            };
            assert!(
                tm < lt && km < lk && dm < lk.max(1e-13) * if f64_path { 1.0 } else { 2.0 },
                "{l}"
            );
            seen += 1;
        } else if has(l, "\"newton\"") {
            let (m, med) = (num(l, "rel_max"), num(l, "rel_median"));
            if f64_path {
                assert!(m < 1e-13, "{l}");
            } else if has(l, "\"origin\"") {
                assert!(m < 1e-4 && med < 2e-6, "{l}");
            } else {
                // f32 in raw coordinates 1,000 radii out: the error the GPU path avoids by re-centring first
                assert!(m > 1e-3 && m < 0.2, "{l}");
            }
            seen += 1;
        }
    }
    assert!(seen >= 22, "{seen} rows checked\n{a}");
}
