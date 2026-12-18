# Round 17: the exact clocks on the GPU and in SIMD lanes

Status: prototype, 16 Dec 2026, in `bench/` only. Nothing here changes SRKit's crates; the exact integer clocks in
`srkit_core::causal` stay the reference and the only decision-maker in the library. Claims marked *inferred* have
not been tested.

## The answer

- **GPU: yes, bit for bit.** A WGSL kernel (`web/clocks_gpu.mjs`) computes SRKit's exact arrival decision, and the
  causal order with it, for 384-, 512-, 768- and 1,024-bit clocks, in 32-bit limbs. On every test vector (74,139
  items in 94 sets, below) its output is SRKit's word for word (measured, in CI, on a software GPU, and by hand on an
  Apple M5 Max; see the end). Its speed on a real GPU has not been measured.
- **CPU SIMD: correct, but slower than SRKit's own check.** The same arithmetic in 8 lanes is bytewise equal to SRKit
  and runs at about half the speed of SRKit's scalar `arrived_at` with AVX2, a third without it (measured, table
  below). Keep the scalar path.

## What the decision needs

SRKit stores time as whole ticks and positions as whole grid steps. With `f` ticks a second, `g` grid steps a metre,
light at `c` metres a second, emission tick `e`, now `t` and displacement `dx`:

```text
arrived  <=>  t >= e  and  c g (t - e) >= f |dx|
         <=>  t >= e  and  (c g d)^2 >= f^2 (dx^2 + dy^2 + dz^2),      d = t - e >= 0
```

Squaring is allowed because both sides are non-negative, and turns the test into integer arithmetic with no
rounding. The sizes fix the work:

- `|dx|` per axis is at most `2^127` (an `i128`), so `dx^2 + dy^2 + dz^2 < 3 * 2^254 < 2^256`.
- `f <= 10^12 < 2^40`, so the right side is below `2^336`.
- The light-crossing bound `f |dx|_1 < 3 * 2^127 * 2^40 < 2^169`. If `c g d` exceeds it, the event is timelike with
  no squaring (as in SRKit's `compare_wide`). Otherwise `c g d < 2^169`, its square is below `2^338`, and one
  384-bit (12-limb) comparison settles the order.

So the clock's width (384 to 1,024 bits) enters only the subtraction `t - e` and the test "is any limb above bit 192
set?" (then `d >= 2^192` and the answer is timelike). That is why a 1,024-bit clock costs little more than a 384-bit
one below. No division and no square root are needed.

Operations, all on 32-bit words because WGSL has no 64-bit integer:

| Step | Operation |
|---|---|
| `d = abs(t - e)`, and `t >= e` | 12–32-limb subtraction with borrow; two's-complement negation when it borrows out |
| `abs(dx)` per axis | four-limb two's-complement negation (`abs(i128::MIN) = 2^127` fits) |
| `a b` for 32-bit `a`, `b` | four 16 × 16-bit products and their carries: the low and high words of the 64-bit product |
| products | schoolbook with explicit carries: 5×2, 6×2, 6×6, three 4×4, 2×2 and 8×4 limbs (about 140 word products) |
| sums | 8-limb addition with carry |
| order | 8- and 12-limb comparison from the top limb down |

The *scan* form asks one frame's question: which stored events (emission tick, source on the grid) has light reached
at the receiver's tick `t` and grid position `p`? The receiver's floating-point worldline is evaluated once a frame
on the CPU; every event's `dx = p - source` is then integer subtraction (five limbs, with SRKit's overflow check:
outside `i128` gives code 8, as `GridVec::to` gives `Error::Overflow`), followed by the decision above.

Output, one 32-bit code per item: 0 spacelike, 1 null, 2 timelike, plus 4 if the light has arrived; 8 for overflow.

## The three implementations and the checks

| File | What |
|---|---|
| `src/clocks.rs`, `port` | One item at a time: the WGSL kernel written in Rust, line for line, 16-bit-half products included |
| `src/clocks.rs`, `lanes` | 8 items at a time, limb-major, 32 × 32 → 64-bit products, no branches per lane; built for the default target and, chosen at run time, AVX2 |
| `web/clocks_gpu.mjs` | The WGSL kernels `pairs` and `scan`, generated for 12, 16, 24 or 32 limbs, and the runner |

Three independent checks, all in CI (job `clocks`, standard runner):

1. `tests/clocks.rs`: the port and the lanes give SRKit's codes (`causal::classify_at` and `causal::arrived_at`, on
   `bnum`'s 64-bit limbs by a different route) on every vector.
2. `tools/clocks_oracle.py`: SRKit's codes in the vector file against Python's unbounded integers, from the
   definition above. 74,139 items, 0 differ.
3. `web/clocks_gpu.mjs`: the GPU's codes against the vector file, word for word, on Mesa's lavapipe (a software
   Vulkan GPU) through Dawn. 74,139 items, 0 differ.

The vectors (`src/clockvec.rs`), at each of the four widths and seven resolutions (millisecond/metre,
microsecond/metre, nanosecond/millimetre, the finest allowed (picosecond/micrometre), the coarsest (second/metre with
`c` = 1 m/s), picosecond/micrometre with `c` = 1 m/s, and an odd one: 7 ticks a second, 13 steps a metre, `c` one
metre a second slow):

- waits of exactly the light-travel time (SRKit's own `light_ticks_at`) and one tick either side, both ways round;
- exactly light-like displacements: multiples of (1,0,0), (3,4,0), (2,3,6), (1,4,8) and (12,16,15), with waits of
  1, 5, 7, 9 and 25 units, and a tick either side;
- borrows through every limb: emissions at `2^(32k) - 1` and nows at `2^(32k)`, for every `k` up to the full width;
- the extremes: 0, 1, the largest value, `2^191`, `2^192 - 1`, `2^192`, against `i128::MIN`, `i128::MAX`, ±1 and 0
  on each axis;
- receivers at `i128::MAX` and `i128::MIN` with sources whose difference leaves `i128`;
- the round-15 scene (below).

Every code occurs: spacelike 44,053, null 506 (501 arrived), timelike 29,001 (26,507 arrived), overflow 579.

The checks catch mistakes. Four deliberate bugs in the WGSL (a dropped carry in the product, the early timelike
answer disabled, the high-limb test starting one limb late, a missing cross term in the 16-bit-half product) made
6,073, 240, 168 and 12,604 of 38,139 items differ (measured on an earlier, smaller vector file).

### End to end: the round-15 scene

`src/arrive.rs`'s scene: 2,000 events around a seat, an epoch of 10^40 ms, emission ticks and sources rounded exactly
as `srkit_log::exact::arrival_tick` rounds them. Scanned at the first tick of frames 0, 1, 17, 200 and 359 and the tick
before each, with the seat at rest and at 0.6 c, at 384 bits (and frames 0 and 1 padded to 1,024 bits):

- the GPU's codes are SRKit's, word for word (measured);
- for every event, "arrived by this tick" from the scan agrees with SRKit's settled `arrival_tick <= tick`, at rest
  and moving: 0 disagreements in 18 scans of 2,000 events (measured; `tests/clocks.rs` asserts it).

What the scan does not do: give the exact *first* tick for a moving receiver. `settle_arrival` needs the receiver's
grid position at each candidate tick, from its `f64` worldline, and WGSL has no `f64`. So the GPU can say exactly
which events' light arrived by the end of a frame and not before its start, and the CPU settles the tick within the
frame for those few, as in round 15. `light_ticks_at` and `first_arrival` (integer square root and division) are not
ported either; the arrival decision does not need them.

## Speed

Scan of 200,000 stored events from one receiver, events up to 2^50 m away whose light arrives within a second of now
(so nearly every event needs the full squares; a real frame has many easy ones). Best of 7, ns per event, one core.
SRKit's path is `source.to(receiver)` then `causal::arrived_at`; the others also give the causal order.

Measured in a cloud container (Intel Xeon at 2.30 GHz, x86-64, AVX2 present; LTO off):

| Width | SRKit scalar | Limb port (GPU code on the CPU) | Lanes, default target (SSE2) | Lanes, AVX2 |
|---|---|---|---|---|
| 384 bits | 27.4 | 279.9 (0.10×) | 85.4 (0.32×) | 54.7 (0.50×) |
| 1,024 bits | 34.8 | 309.7 (0.11×) | 111.0 (0.31×) | 75.0 (0.46×) |

The CI runner prints the same table in the `clocks` job's last step.

Why the lanes lose: SRKit's check works in 64-bit words, where a CPU multiplies 64 × 64 → 128 bits in one
instruction and adds with a carry flag, and its usual case (everything below 2^128) needs three 64-bit squares. A
vector unit multiplies only 32 × 32 → 64 per lane (four lanes in an AVX2 register) and has no carry flag, so each
carry costs extra instructions, and every lane does the full 12-limb squares. The same holds for the other layout,
one clock's limbs across the lanes: its carries run from limb to limb, which is serial (*inferred*; not built). A
version that picks smaller limb counts for blocks whose values are all small might reach parity (*inferred*; not
built).

The GPU on lavapipe (4 CPU threads running the WGSL): 48 ns per event at 384 bits, 52 at 1,024, dispatch only, no
read-back (measured, 10^5 events). That is a software GPU on the container's CPU and says nothing about a real GPU.

A real GPU (*inferred*, not measured): the kernel is about 140 word products, each four 16-bit multiplies and about
20 other integer operations, so 3,000–4,000 32-bit operations an event. A GPU with 5,000 lanes at 1.5 GHz does
about 7 × 10^12 such operations a second, so of order 1 ns an event, against 27 ns on one CPU core; the inputs
(96 bytes an event at 384 bits) read at a few hundred GB/s add about 0.3 ns. Read-back measured in round 15 (0.4 ms
plus 5–10 ns an item) would undo most of that if every code came back: the kernel should write a bit mask or a
compacted list of the events that arrived, and keep the events' integers on the GPU between frames. It pays only for
large scans (of order 10^5 stored events a frame or more) and only once measured on a device.

To time it on a Mac (Dawn runs WebGPU on Metal; the WGSL is the same):

```sh
(cd bench && cargo run --release --bin srkit-clocks -- vectors /tmp/clocks.bin)
(cd bench/web && npm ci && node clocks_gpu.mjs /tmp/clocks.bin --time 100000)
```

## On a real GPU: Apple M5 Max (16 Dec 2026)

Run on Tony's Mac (adapter `apple / metal-3 / apple-m5-max`, Dawn through the `webgpu` package 0.6.2, macOS 27.2.1),
with the commands above. Correctness only: the machine was in use, so no timing from it is a result.

- **Every vector: bytewise equal.** All 94 sets, 74,139 items, at 384, 512, 768 and 1,024 bits, pairs and scans, all
  seven resolutions, and the round-15 scene (18 scans at 384 bits, 6 at 1,024): no code differs (measured).
- **Large scans: bytewise equal.** `--time N` now checks its codes too (item `k` repeats item `k mod n`, whose code
  SRKit gave). At N = 10, 100, 10^4, 10^5, 3 × 10^5 and 10^6, at 384 and 1,024 bits: no code differs (measured; peak
  memory about 0.56 GB at 10^6).
- **Nothing in WGSL or Metal broke.** The adapter grants 4 GiB storage bindings and buffers; every shader compiled;
  no validation error.
- **One crash, in the runner, now fixed.** `clocks_gpu.mjs` held the object from `create()` only in a `const`; the
  package keeps Dawn alive only while that object is referenced. At 1,024 bits with 3 × 10^5 events or more, V8
  collected it mid-run and Dawn crashed in `InstanceBase::ProcessEvents` (use after free, exit 139; lldb backtrace).
  The runner now keeps it on `globalThis`. Lavapipe in CI never hit it, probably because its runs collect at other
  moments (*inferred*).

## What is not done

- **Metal.** Not written: CI has no Apple GPU to test it on, and the WGSL already runs on Apple GPUs through WebGPU
  (Safari, Chrome, Dawn). A Metal port would be mechanical, since the kernel uses only 32-bit words (*inferred*).
- **Settling on the GPU**, `light_ticks_at` and `first_arrival` (above).
- **A compacted output** and a timing on a real GPU (above; the M5 Max run checked correctness only).
- **Nothing moves into the crates.** If it ever does, the scalar CPU check stays the reference and these vectors
  become the test.
