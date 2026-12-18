# Benchmarks

How fast SRKit's exact clocks and its drawing path are, against the obvious alternatives, measured on one machine.
Everything here is on this folder's own Cargo workspace, so the shipped crates and their lockfile are untouched.

Status (18 Dec 2026): the benchmark rounds are closed. Every timing in this folder is indicative only (one machine,
one day, drifting speeds); the ratios are firmer than the digits, and no figure here is maintained. What stays checked
on every push is correctness: the exact integer clocks (384 to 1,024 bits) are the only decision-maker, and every fast
path that feeds a decision gives the same bytes as the exact path (below, and round 17 of [BATCH.md](BATCH.md)).

    bash run_all.sh        # native and WebAssembly three times each, Python once; writes results/summary.md

Batch work (many stars, vertices or bodies at once) and what was done to speed it up: [BATCH.md](BATCH.md).
What the rounds taught, for users: [docs/performance.md](../docs/performance.md). Moving the SIMD and GPU paths into
the crates, a proposal: [GPU-PLAN.md](GPU-PLAN.md). The exact arrival decision in 32-bit limbs on the GPU and in SIMD
lanes (round 17): [CLOCKS-GPU.md](CLOCKS-GPU.md).

Scaling (round 6 of BATCH.md): every compute path from 10 to 10⁶ items, ramped, with a system check before each step.

    cargo run --release --bin srkit-scale -- 'ab/|vx/|nb/|pn/' 10,100,1000,10000,100000,1000000 30
    cargo run --release --bin srkit-scale -- --accuracy
    swiftc -O -o gpu/metal_bench gpu/metal_bench.swift -framework Metal && gpu/metal_bench ab,vx,nb
    RUSTFLAGS='-C target-feature=+simd128' cargo build --release --lib --target wasm32-unknown-unknown --target-dir target-simd
    python3 -I web/server.py      # then open http://localhost:8765/?label=chrome (keep the page visible)
    python numpy_bench.py; python3 -I summarise_scale.py > results/scale/summary.md

The GPU N-body prototype (round 7): tiled and split direct sums and Barnes–Hut, in Metal and WebGPU.

    swiftc -O -o gpu/nbody_gpu gpu/nbody_gpu.swift -framework Metal
    gpu/nbody_gpu tiled,split,bh,bh0.7 10,100,1000,10000,100000,1000000 30 cube      # or plummer; a 5th argument: offset in radii

The tree built on the GPU (round 8): `gbh` walks the binary radix tree as built, `gbo` only as an octree.

    OUT=results/round8 gpu/nbody_gpu gbo,bh,gbo0.7,bh0.7 10,100,1000,10000,30000,100000,300000,1000000 30 cube
    tools/run_r9.sh   # round 9: the whole timed block (Metal, Chrome, Safari); run with the laptop idle, powermetrics optional
    cargo run --release --bin srkit-cputree -- bh0.7,bq0.8 100000,1000000 cube 1,6,12,18 ui,ut,bg   # round 10: the f64 CPU tree over core types (LEAF=, default 16)
    LEAF=8 gpu/nbody_gpu gqo0.8 1000000 30 cube   # leaf size: LEAF= in Metal, &leaf= in the pages; 1 to 255, default 4
    tools/run_r10.sh   # round 10: the whole timed block
    target/release/srkit-cputree mix 100000 1000000 18 none,ut18,bg18p 20 120   # round 11: a 120 Hz frame beside a background filler per QoS class
    PM=/path/to/powermetrics.txt tools/run_r15b.sh; python3 -I tools/summarise_r15.py results/round15b   # round 15b: 120 Hz, frames in flight
    PM=/path/to/powermetrics.txt tools/run_r15.sh; python3 -I tools/summarise_r15.py   # round 15: GPU estimates, exact CPU decisions, in Chrome and Safari
    PM=/path/to/powermetrics.txt tools/run_r14.sh; python3 -I tools/summarise_r14.py   # round 14: the GPU frame beside CPU slack work
    PM=/path/to/powermetrics.txt tools/run_r13.sh; python3 -I tools/summarise_r13.py   # round 13: slack work only in the frame's idle time
    PM=/path/to/powermetrics.txt tools/run_r12.sh; python3 -I tools/summarise_r12.py   # round 12: pool sizes x QoS pairs, any machine
    tools/run_r11.sh; tools/run_r11b.sh   # round 11: the timed block and its follow-up (CPU only); python3 -I tools/summarise_r11.py
    python3 -I web/server.py      # then http://localhost:8765/nbody.html?label=chrome (keep the page visible)

Checked in CI on every push (no GPU needed, no timings checked; `.github/workflows/ci.yml`, jobs `javascript`,
`bench` and `clocks`):

    CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_PANIC=unwind cargo test --release --test accuracy --test bitwise --test arrival_bytes
    python3 -I ../tools/build_js.py && (cd web && npm ci && node ci_gpu.mjs)    # Linux: apt install mesa-vulkan-drivers
    cargo test --release --test clocks; cargo run --release --bin srkit-clocks -- vectors /tmp/clocks.bin
    python3 -I tools/clocks_oracle.py /tmp/clocks.bin; (cd web && node clocks_gpu.mjs /tmp/clocks.bin --time 100000)

`accuracy` bounds the CPU fast paths against SRKit's own `f64` paths; `bitwise` holds the `f64` SIMD pair loop to
SRKit's bit for bit (on `x86_64` and `aarch64`); `arrival_bytes` holds the light-arrival decisions to the exact scan
byte for byte. `ci_gpu.mjs` runs `web/page.js`, `web/nbody.js` and `web/arrive.js` unchanged in Node on a software GPU
(Dawn on Mesa's lavapipe), at small sizes, and checks every row: the same WGSL and the same GPU tree build the
benchmarks time, against `f64` references that it in turn checks against `dist/srkit.js`, and the GPU arrival filter's
decisions byte for byte. The `clocks` lines check the exact arrival decision in 32-bit limbs (CPU port, SIMD lanes and
WGSL) against SRKit and against Python's integers ([CLOCKS-GPU.md](CLOCKS-GPU.md)). The kernels and references the
pages share are in `web/kernels.js`.

Python needs `gmpy2` and `mpmath` (`PYTHON=/path/to/python bash run_all.sh` to pick an interpreter that has them).

## What is timed

**Exact clocks** (`src/lib.rs`, cases `add`, `sub`, `cmp`, `arrived`). One stored time one tick later; the difference
of two times; which is later; and the exact light-arrival check, `c·dt >= |dx|`, for a signal from an emission tick
to a point at Proxima's distance (4.0 × 10¹⁶ m, a little off the axes), at the first tick at which it has arrived. The
epoch is 10¹⁰⁰ years in milliseconds (3.2 × 10¹¹⁰ ticks). Each number type does the same steps:

- `f64`: as a game engine would. **Not exact here**: at this epoch adding a millisecond changes nothing and the
  arrival check sees zero elapsed time. Its rows are for speed only.
- SRKit `Timestamp<N>` at 384, 512, 768 and 1,024 bits, with `causal::arrived_at`.
- `num-bigint` 0.4.6 (Rust, arbitrary precision), JavaScript `BigInt`, and in Python the built-in `int`,
  `gmpy2.mpz` (GMP), `fractions.Fraction` and `mpmath.mpf` at 120 digits: all exact at this size.

**Drawing path** (cases `draw/*`), the per-frame work of the first-person demos: aberration and Doppler of one
direction (`optics::aberrate`); the past-light-cone meeting of one vertex of a 20 × 3 × 3 ship, inertial and
Born-rigid under acceleration (`RigidBody::seen`); and the emission event of a whole 17-segment worldline
(four rounds of accelerate, coast, decelerate, rest) seen from an event (`Worldline::send`). The last is set against a
naive solver that steps back from the observer in fixed steps of 0.025 yr until the light-time condition holds and
then bisects to 10⁻¹² yr, using only `at(t)`. The native runner checks first that the two agree (worst difference
3.6 × 10⁻¹³ yr); SRKit's answer is the closed form, the naive one is only as good as its tolerance.

Through the JavaScript API (`bench.js`): `optics.aberrate`, `body.seenBatch` for a 1,024-vertex ship (per vertex),
and `time.arrived`, which takes times as decimal text.

## Method

Per case: the time of `n` rounds minus a run of none (the set-up), over `n`; the median of nine batches, `n` sized so
that a batch takes about 30 ms. Inputs pass through `black_box` (Rust) or alternate between two values (JavaScript)
so that nothing is hoisted out of the loop. Python: `timeit`, best of nine, minus an empty statement. Native and
WebAssembly run three times; the tables give the median, and ratios are taken within each run.

The numbers come from a shared cloud machine (Intel Xeon, 2.3 GHz, 4 cores; one core used), whose speed drifted by up
to two times between runs. Read them as indicative and trust the ratios more than the digits. GPU time is not
measured: in the demos the per-vertex light-cone meeting runs in the vertex shader (the same arithmetic as
`RigidBody::seen`), so the CPU numbers here are for the CPU side and for hit tests.

## Results

| Where | Number type | add | sub | cmp | arrived |
|---|---|--:|--:|--:|--:|
| Rust, native | f64 (wrong at this epoch) | 2.87 | 0.78 | 0.77 | 2.47 |
| Rust, native | SRKit 384-bit | 7.09 | 7.80 | 2.69 | 37.9 |
| Rust, native | SRKit 512-bit | 15.7 | 15.9 | 3.60 | 31.4 |
| Rust, native | SRKit 768-bit | 10.3 | 16.4 | 11.7 | 42.4 |
| Rust, native | SRKit 1,024-bit | 14.7 | 14.1 | 14.8 | 46.2 |
| Rust, native | num-bigint | 2.47 | 21.5 | 7.55 | 184 |
| WebAssembly (Node) | f64 (wrong at this epoch) | 2.70 | 0.55 | 0.97 | 2.02 |
| WebAssembly (Node) | SRKit 384-bit | 8.50 | 10.8 | 6.29 | 132 |
| WebAssembly (Node) | SRKit 512-bit | 24.0 | 32.2 | 7.73 | 203 |
| WebAssembly (Node) | SRKit 768-bit | 43.0 | 68.6 | 22.6 | 185 |
| WebAssembly (Node) | SRKit 1,024-bit | 58.7 | 60.3 | 34.5 | 159 |
| WebAssembly (Node) | num-bigint | 4.38 | 86.8 | 19.9 | 315 |
| JavaScript (Node) | Number (wrong at this epoch) | 0.82 | 1.38 | 1.80 | 3.23 |
| JavaScript (Node) | BigInt | 27.4 | 63.8 | 10.5 | 224 |
| Python | int | 19.7 | 19.6 | 12.2 | 273 |
| Python | gmpy2 (GMP) | 31.4 | 36.7 | 23.0 | 371 |
| Python | Fraction | 396 | 432 | 313 | 5,031 |
| Python | mpmath, 120 digits | 615 | 690 | 914 | 6,744 |

| Per-frame step | native ns | WebAssembly ns | JS API ns | per 16.7 ms frame, native | per frame, WebAssembly |
|---|--:|--:|--:|--:|--:|
| Aberration and Doppler of one direction | 305 | 686 | 730 | 54,735 | 24,333 |
| One vertex of an inertial ship (light-cone meeting) | 296 | 521 | 600 | 56,473 | 32,058 |
| One vertex of a Born-rigid accelerating ship | 326 | 552 | 584 | 51,270 | 30,260 |
| A 17-segment worldline seen from an event (SRKit) | 227 | 802 |  | 73,539 | 20,820 |
| The same, naive: fixed steps back, then bisection | 3,980 | 13,447 |  | 4,196 | 1,242 |

Through SRKit's JavaScript API (times passed as decimal text): time.arrived 1,431 ns per call.

Ratios (median over runs, range in brackets):
- exact arrival check: num-bigint / SRKit 384-bit (native): 4.8x (2.6 to 9.0)
- exact arrival check: JS BigInt / SRKit 384-bit (WebAssembly): 1.7x (1.2 to 2.5)
- exact arrival check: num-bigint / SRKit 384-bit (WebAssembly): 2.6x (1.7 to 4.3)
- SRKit 384-bit / f64 arrival check (native; f64 wrong here): 14.0x (13.0 to 19.6)
- worldline sighting: naive / SRKit (native): 17.7x (15.5 to 20.9)
- worldline sighting: naive / SRKit (WebAssembly): 16.8x (16.8 to 16.9)
- exact arrival check: Python int / SRKit 384-bit native (one run): 7.2x

Machine: Intel(R) Xeon(R) Processor @ 2.30GHz; Node v22.23.5; Python 3.13.18, gmpy2 2.3.2, mpmath 1.3.0. Median of three runs (Python one), each the median of nine batches.

## What the first run found, and the fix

The first run had SRKit's arrival check at 315 ns native, 2.5 times slower than `num-bigint` (123 ns), and 2,268 ns in
WebAssembly: every check squared 512-bit numbers. It now takes a 128-bit path whenever the light-crossing bound
`f·|dx|₁` fits in 128 bits (any displacement under 1.8 × 10¹⁹ light-years at a millisecond and a metre), squaring in
two 128-bit words, and falls back to the 512-bit path otherwise (`compare_narrow` in `crates/srkit-core/src/causal.rs`).
It decides exactly as the wide path does: 20,000 random cases near and far from the light cone at five resolutions,
exact null cases and the edges of the 128-bit range (`causal::narrow_tests`), and a planted error in the squaring is
caught. Measured on the same machine: native 315 → about 30 to 40 ns, WebAssembly 2,268 → about 120 to 200 ns.

Where SRKit does not win: `num-bigint`'s in-place `+=` of one tick is faster than SRKit's fixed-width add (about 2.5
against 7 to 15 ns), since it touches one limb; SRKit's widths stay fixed and never allocate, and win where the
check multiplies. In WebAssembly the 128-bit products are library calls, so the margin over JavaScript `BigInt` is
smaller there (about 1.7 times, 1.2 to 2.5 across runs) than natively over `num-bigint` (about 5 times).
