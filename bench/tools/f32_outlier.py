"""The largest error of the f32 direct sum at 10^6 bodies (round 7): the browsers' 300 sampled bodies rebuilt in
numpy, the error of f32 separations alone, and the GPU's f32 arithmetic summed in the same order for the worst five.

    python -I tools/f32_outlier.py      (needs numpy; about a minute)
"""
import numpy as np
n = 1_000_000
s = (0x0123456789ABCDEF ^ n) & (2**64 - 1)
u = np.empty(6 * n)
M = 2**64 - 1
for i in range(6 * n):
    s ^= (s << 13) & M; s ^= s >> 7; s ^= (s << 17) & M
    u[i] = (s >> 11) / 2**53
u = u.reshape(n, 6)
rad = np.cbrt(n)
x = np.stack([2 * u[:, 1] - 1, 2 * u[:, 2] - 1, 2 * u[:, 3] - 1], axis=1) * rad
m = 1 + 0.5 * u[:, 0]
c = (x * m[:, None]).sum(0) / m.sum()
rel = x - c
r32 = rel.astype(np.float32); m32 = m.astype(np.float32)
step = n // 300
rows = []
for i in range(0, n, step):
    d64 = rel - rel[i]; r2 = (d64 ** 2).sum(1); r2[i] = np.inf
    a64 = (d64 * (m / (r2 * np.sqrt(r2)))[:, None]).sum(0)
    d32 = (r32 - r32[i]).astype(np.float64); q2 = (d32 ** 2).sum(1); q2[i] = np.inf   # f32 separations, summed in f64
    a32 = (d32 * (m32.astype(np.float64) / (q2 * np.sqrt(q2)))[:, None]).sum(0)
    j = np.argmin(r2)
    rows.append((i, np.linalg.norm(a32 - a64), np.linalg.norm(a64), np.sqrt(r2[j])))
rows = np.array(rows)
typ = np.median(rows[:, 2])
w = rows[np.argmax(rows[:, 1])]
print(f"typical |a| {typ:.4g}; worst sampled body {int(w[0])}: error from f32 separations alone {w[1]/typ:.3e} of typical, nearest neighbour {w[3]:.3e} away")
print("bodies with nearest neighbour < 0.01:", int((rows[:, 3] < 0.01).sum()), "of", len(rows))
# full f32 arithmetic, summed sequentially as the GPU thread does, for the worst bodies by the f64 test
def f32_seq(i):
    d = (r32 - r32[i]); q = (d * d).sum(1, dtype=np.float32); q[i] = np.float32(np.inf)
    inv = (np.float32(1) / np.sqrt(q)).astype(np.float32)
    w = (m32 * inv * inv * inv).astype(np.float32)
    return np.array([np.cumsum((d[:, k] * w).astype(np.float32), dtype=np.float32)[-1] for k in range(3)], dtype=np.float64)
order = np.argsort(-rows[:, 1])[:5]
for k in order:
    i = int(rows[k, 0]); d64 = rel - rel[i]; r2 = (d64 ** 2).sum(1); r2[i] = np.inf
    a64 = (d64 * (m / (r2 * np.sqrt(r2)))[:, None]).sum(0)
    print(f"body {i}: full f32 sequential error {np.linalg.norm(f32_seq(i) - a64)/typ:.3e} of typical (separations alone {rows[k,1]/typ:.3e}); nearest {rows[k,3]:.3e}")
