#!/usr/bin/env python3
"""Golden vectors for Kepler's equation on very eccentric orbits, at 50 significant digits.

Each row is `M;e;E` with E - e sin E = M, read by `crates/srkit-core/tests/kepler.rs`: M and e are binary64 values
written so that they read back exactly, E the exact root to 25 digits. The root is bracketed in [M - e, M + e] and
found by bisection alone (the left side only grows with E), so nothing here can be led astray as Newton's method can.

Run from the repository root:
    python tools/golden_kepler.py > crates/srkit-core/tests/golden/kepler.txt
The output is deterministic.
"""
import math

import mpmath as mp

mp.mp.dps = 50


def root(M, e):
    lo, hi = mp.mpf(M) - e, mp.mpf(M) + e
    for _ in range(170):
        mid = (lo + hi) / 2
        if mid - mp.mpf(e) * mp.sin(mid) > mp.mpf(M):
            hi = mid
        else:
            lo = mid
    return (lo + hi) / 2


# M = 0.0067668 at e = 0.999 is the case that was first seen to go wrong
ms = [0.0067668, 1e-12, 1e-9, 1e-6, 1e-4, 1e-3, 3e-3, 0.01, 0.03, 0.1, 0.3, 1.0, 2.0, 2.2, 3.0, math.pi, -0.0067668, -0.02, 6.28, 6.29, 100.54, -50.27]
es = [0.0, 0.5, 0.9, 0.99, 0.994, 0.995, 0.997, 0.999, 0.9999, 0.999999, 1 - 1e-9, 1 - 1e-12, 1 - 2.0 ** -53]
for e in es:
    for M in ms:
        print(f'{M!r};{e!r};{mp.nstr(root(M, e), 25)}')
