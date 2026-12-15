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
