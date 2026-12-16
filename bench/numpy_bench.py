"""The batch workloads in numpy (f64 and f32, vectorised over arrays), for comparison with SRKit's paths (round 6).

    python numpy_bench.py [budget seconds]        (from bench/; needs numpy)

Aberration of n stars and Newtonian forces of n bodies, ramped from 10 upward with tools/sysmon.sh checked before
each step (stops on risk). N-body works on blocks of 256 target rows so its temporaries stay at 256 x n. Timing:
best of five passes (one pass when a pass is over 0.3 s; the minimum is numpy's usual convention). Accuracy is
against the SRKit-style formula in f64. Writes results/scale/numpy.jsonl.
"""
import json, subprocess, sys, time
import numpy as np

budget = float(sys.argv[1]) if len(sys.argv) > 1 else 30.0


def uniform(count, seed):
    s = seed & (2**64 - 1)
    out = np.empty(count)
    for i in range(count):
        s ^= (s << 13) & (2**64 - 1)
        s ^= s >> 7
        s ^= (s << 17) & (2**64 - 1)
        out[i] = (s >> 11) / 2**53
    return out


def sysmon():
    p = subprocess.run(["bash", "tools/sysmon.sh"], capture_output=True, text=True)
    return json.loads(p.stdout), p.returncode == 3


def aberrate(n, f, ep, em):
    inv = 1.0 / np.sqrt((n * n).sum(axis=1, keepdims=True))
    n = n * inv
    a = ep * ((n + f) ** 2).sum(axis=1) * 0.25
    b = em * ((n - f) ** 2).sum(axis=1) * 0.25
    d = a + b
    perp = np.cross(f, np.cross(n, f))
    return (f * (a - b)[:, None] + perp) / d[:, None], d


def newton(x, m):
    n = len(m)
    out = np.empty_like(x)
    for lo in range(0, n, 256):
        d = x[None, :, :] - x[lo:lo + 256, None, :]
        r2 = (d * d).sum(axis=2)
        with np.errstate(divide="ignore", invalid="ignore"):
            s = np.where(r2 > 0, m[None, :] / (r2 * np.sqrt(r2)), 0.0)
        out[lo:lo + 256] = (d * s[:, :, None]).sum(axis=1)
    return out


def timed(f):
    t = time.perf_counter()
    r = f()
    one = time.perf_counter() - t
    if one > 0.3:
        return one, r
    best = one
    for _ in range(4):
        t = time.perf_counter()
        r = f()
        best = min(best, time.perf_counter() - t)
    return best, r


rows = []
log = open("results/scale/numpy.jsonl", "a")


def emit(row):
    rows.append(row)
    log.write(json.dumps(row) + "\n")
    log.flush()
    print({k: v for k, v in row.items() if k != "system_before"}, flush=True)


emit({"numpy": np.__version__, "blas": str(np.show_config(mode="dicts").get("Build Dependencies", {}).get("blas", {}).get("name"))})
sizes = [10, 100, 1000, 10000, 100000, 1000000]
w = np.array([0.6, -0.4, 0.5])
phi = np.linalg.norm(w)
f = w / phi
for dtype in (np.float64, np.float32):
    last = None
    for n in sizes:
        if last and last[1] * n / last[0] > budget:
            break
        sys_, risky = sysmon()
        if risky:
            emit({"case": f"ab/numpy_{np.dtype(dtype).name}", "n": n, "stopped": sys_})
            break
        u = uniform(2 * n, 0x9E3779B97F4A7C15)
        z = 2 * u[0::2] - 1
        a = 2 * np.pi * u[1::2]
        r = np.sqrt(1 - z * z)
        dirs64 = np.stack([r * np.cos(a), r * np.sin(a), z], axis=1)
        dirs = dirs64.astype(dtype)
        fd, ep, em = f.astype(dtype), dtype(np.exp(phi)), dtype(np.exp(-phi))
        s, (o, d) = timed(lambda: aberrate(dirs, fd, ep, em))
        ro, rd = aberrate(dirs64, f, np.exp(phi), np.exp(-phi))
        ang = 2 * np.arcsin(np.linalg.norm(o.astype(np.float64) - ro, axis=1) / 2)
        emit({"case": f"ab/numpy_{np.dtype(dtype).name}", "n": n, "item": "star", "ns_per_item": s * 1e9 / n, "ms_per_pass": s * 1e3,
              "angle_rad_max": float(ang.max()), "doppler_rel_max": float((abs(d - rd) / rd).max()), "system_before": sys_})
        last = (n, s)
    last = None
    for n in sizes:
        pairs = n * (n - 1) / 2
        if last and last[1] * pairs / last[0] > budget:
            emit({"case": f"nb/numpy_{np.dtype(dtype).name}", "n": n, "skipped": f"estimated {last[1] * pairs / last[0]:.1f} s > budget"})
            break
        sys_, risky = sysmon()
        if risky:
            emit({"case": f"nb/numpy_{np.dtype(dtype).name}", "n": n, "stopped": sys_})
            break
        u = uniform(6 * n, 0x0123456789ABCDEF ^ n).reshape(n, 6)
        rad = np.cbrt(n)
        x64 = (2 * u[:, :3] - 1) * rad
        m64 = 1 + 0.5 * u[:, 0]
        x, m = x64.astype(dtype), m64.astype(dtype)
        s, acc = timed(lambda: newton(x, m))
        k = slice(0, n, max(1, n // 500))
        ref = newton(x64, m64)[k] if n <= 10000 else None
        rel = float((np.linalg.norm(acc[k] - ref, axis=1) / np.linalg.norm(ref, axis=1)).max()) if ref is not None else None
        emit({"case": f"nb/numpy_{np.dtype(dtype).name}", "n": n, "item": "pair", "ns_per_item": s * 1e9 / pairs, "ms_per_pass": s * 1e3, "rel_max": rel, "system_before": sys_})
        last = (pairs, s)
