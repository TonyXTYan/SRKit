# Seventeen rounds of benchmarks

15 and 16 December 2026. [Pull request 1](https://github.com/TonyXTYan/SRKit/pull/1), to `main`.

- **Measured:** batches of clocks, light arrivals and gravity in Rust, WebAssembly, SIMD, WebGPU and Metal, from 10 to 10⁶ items, trees included, and then GPU arrival estimates settled on the CPU's exact clocks. All of it is in `bench/`; [`BATCH.md`](../../../bench/BATCH.md) has every round.
- **Came out:** [`docs/performance.md`](../../../docs/performance.md) and [`bench/GPU-PLAN.md`](../../../bench/GPU-PLAN.md). The crates did not change. The decision: [fast paths stay exact](../../memory/results/2026-12-16-fast-paths-exact.md).
- **Checked:** arrival decisions equal byte for byte on a real GPU (Metal) and on CI's software one; SIMD equal bit for bit.
- **Trap met:** a GPU walk that was sometimes two or three times slower. It was the GPU's clock, which sinks when the work comes in short bursts, and not the code (round 9).
- **Left:** the kernels are not in a crate.
