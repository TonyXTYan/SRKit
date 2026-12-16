| Where | Number type | add | sub | cmp | arrived |
|---|---|--:|--:|--:|--:|
| Rust, native | f64 (wrong at this epoch) | 3.05 | 0.40 | 0.38 | 0.81 |
| Rust, native | SRKit 384-bit | 3.41 | 2.52 | 2.05 | 10.1 |
| Rust, native | SRKit 512-bit | 6.49 | 4.40 | 2.67 | 11.8 |
| Rust, native | SRKit 768-bit | 6.43 | 7.88 | 4.51 | 15.1 |
| Rust, native | SRKit 1,024-bit | 7.72 | 7.46 | 5.18 | 17.3 |
| Rust, native | num-bigint | 1.03 | 19.9 | 2.74 | 98.9 |
| WebAssembly (Node) | f64 (wrong at this epoch) | 2.85 | 0.43 | 0.42 | 0.89 |
| WebAssembly (Node) | SRKit 384-bit | 4.25 | 5.75 | 2.14 | 56.8 |
| WebAssembly (Node) | SRKit 512-bit | 7.23 | 12.0 | 4.40 | 65.6 |
| WebAssembly (Node) | SRKit 768-bit | 11.8 | 19.1 | 9.99 | 81.9 |
| WebAssembly (Node) | SRKit 1,024-bit | 15.6 | 17.3 | 12.2 | 77.7 |
| WebAssembly (Node) | num-bigint | 1.38 | 28.0 | 6.54 | 168 |
| JavaScript (Node) | Number (wrong at this epoch) | 0.25 | 0.62 | 0.70 | 1.48 |
| JavaScript (Node) | BigInt | 9.80 | 16.5 | 3.64 | 75.5 |
| Python | int | 11.0 | 9.81 | 8.15 | 132 |
| Python | gmpy2 (GMP) | 12.9 | 14.7 | 10.7 | 148 |
| Python | Fraction | 192 | 194 | 164 | 2,180 |
| Python | mpmath, 120 digits | 306 | 337 | 417 | 3,313 |

| Per-frame step | native ns | WebAssembly ns | JS API ns | per 16.7 ms frame, native | per frame, WebAssembly |
|---|--:|--:|--:|--:|--:|
| Aberration and Doppler of one direction | 129 | 141 | 168 | 129,162 | 118,343 |
| One vertex of an inertial ship (light-cone meeting) | 88.2 | 122 | 26.6 | 189,267 | 136,378 |
| One vertex of a Born-rigid accelerating ship | 136 | 216 | 225 | 123,111 | 77,452 |
| A 17-segment worldline seen from an event (SRKit) | 164 | 192 |  | 101,890 | 87,168 |
| The same, naive: fixed steps back, then bisection | 2,257 | 2,916 |  | 7,401 | 5,727 |

Through SRKit's JavaScript API (times passed as decimal text): time.arrived 643 ns per call.

Ratios (median over runs, range in brackets):
- exact arrival check: num-bigint / SRKit 384-bit (native): 9.8x (9.0 to 10.2)
- exact arrival check: JS BigInt / SRKit 384-bit (WebAssembly): 1.3x (1.2 to 1.3)
- exact arrival check: num-bigint / SRKit 384-bit (WebAssembly): 2.9x (2.8 to 3.1)
- SRKit 384-bit / f64 arrival check (native; f64 wrong here): 12.4x (12.2 to 13.3)
- worldline sighting: naive / SRKit (native): 13.6x (13.3 to 13.8)
- worldline sighting: naive / SRKit (WebAssembly): 15.1x (15.0 to 15.8)
- exact arrival check: Python int / SRKit 384-bit native (one run): 13.1x

Machine: unknown; Node v22.23.1; Python 3.14.7, gmpy2 2.3.2, mpmath 1.4.1. Median of three runs (Python one), each the median of nine batches.
