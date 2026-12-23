#!/usr/bin/env python3
"""Golden vectors for fast rigid bodies: which event of a body point an observer sees, at 80 significant digits.

Each row is `case;inputs;outputs`, read by `crates/srkit-core/tests/fast_body.rs`. Nothing here shares code or
algebra with the crate, which solves a quadratic in the world frame. Here the observer's event is boosted into the
body's rest frame, where the point stands still at a known place, so light needs just the distance:

    tau = T' - |X' - r'|

and that rest-frame event is boosted back. The last output is the condition number of the light-cone meeting: how
much a relative rounding error in the inputs is amplified in the light time, whoever computes it (it is large only
where the body is seen from within an angle 1/gamma of side-on, or from much nearer than the coordinates' size).

Run from the repository root:
    python tools/golden_fast_body.py > crates/srkit-core/tests/golden/fast_body.txt
The output is deterministic (fixed seed).
"""
import random
import sys

import mpmath as mp

mp.mp.dps = 80
rng = random.Random(20261223)
out = []


def dot(a, b):
    return mp.fsum(p * q for p, q in zip(a, b))


def add(a, b, k=1):
    return [mp.mpf(p) + k * mp.mpf(q) for p, q in zip(a, b)]


def norm(a):
    return mp.sqrt(dot(a, a))


def boost(phi, n, t, x):
    """The event (t, x) in a frame moving at rapidity phi along n."""
    par, ch, sh = dot(x, n), mp.cosh(phi), mp.sinh(phi)
    return ch * t - sh * par, add(x, n, (ch - 1) * par - sh * t)


def rotate(rv, x):
    """x turned about rv by |rv| (Rodrigues)."""
    rv = [mp.mpf(c) for c in rv]
    a = norm(rv)
    if a == 0:
        return [mp.mpf(c) for c in x]
    u = [c / a for c in rv]
    cross = [u[1] * x[2] - u[2] * x[1], u[2] * x[0] - u[0] * x[2], u[0] * x[1] - u[1] * x[0]]
    return [mp.cos(a) * mp.mpf(x[i]) + mp.sin(a) * cross[i] + (1 - mp.cos(a)) * dot(u, x) * u[i] for i in range(3)]


def direction():
    while True:
        v = [rng.uniform(-1, 1) for _ in range(3)]
        s = sum(c * c for c in v)
        if 0.05 < s < 1:
            return [c / s ** 0.5 for c in v]


def vec(size):
    return [rng.uniform(-size, size) for _ in range(3)]


def condition(phi, n, size, w0):
    """size |w0| / sqrt((w0.v)^2 + |w0|^2 / gamma^2), at least 1; w0 from the body to the observer, at one time."""
    v = mp.tanh(phi)
    s = mp.sqrt((v * dot(w0, n)) ** 2 + dot(w0, w0) / mp.cosh(phi) ** 2)
    return max(mp.mpf(1), size / s)


def emit(case, inputs, outputs):
    out.append(case + ';' + ','.join(repr(float(v)) for v in inputs) + ';' + ','.join(mp.nstr(mp.mpf(v), 25) for v in outputs))


def seen(phi, n, origin_t, origin_x, rest, clock, et, ex):
    """The emission event of a point at rest at `rest` in the frame (phi, n) about an origin event, and its clock."""
    t1, x1 = boost(phi, n, mp.mpf(et) - mp.mpf(origin_t), add(ex, origin_x, -1))
    tau = t1 - norm(add(x1, rest, -1))
    t, x = boost(-phi, n, tau, rest)
    t, x = t + origin_t, add(x, origin_x)
    v = mp.tanh(phi)
    w0 = add(ex, add(x, n, v * (et - t)), -1)
    return tau, clock + tau, t, x, w0


# --- inertial: t0, x0, w, rotation vector, xi, e.t, e.x -> t, x, tau, condition ---
for phi in [0.0, 1e-3, 0.5, 1.0, 2.0, 5.0, 8.0, 10.0, 12.0, 14.5, 17.0, 18.0, 19.0, 20.0, 22.0, 25.0, 30.0]:
    for _ in range(16):
        w = [phi * c for c in direction()]
        t0, x0, rv, xi = rng.uniform(-50, 50), vec(100), vec(2), vec(20)
        et, ex = t0 + rng.uniform(-1000, 1000), vec(3000)
        p = norm([mp.mpf(c) for c in w])
        n = [c / p for c in w] if p else [mp.mpf(1), mp.mpf(0), mp.mpf(0)]
        _, tau, t, x, w0 = seen(p, n, t0, x0, rotate(rv, xi), 0, et, ex)
        size = norm(add(ex, [0, 0, 0])) + norm(add(x0, [0, 0, 0])) + abs(mp.mpf(et) - t0) + norm(add(xi, [0, 0, 0]))
        emit('inertial', [t0, *x0, *w, *rv, *xi, et, *ex], [t, *x, tau, condition(p, n, size, w0)])

# --- a Born body on its coasts, before qa and after qb: n is the x axis ---
#     q (the coast's rapidity), after (1: qb, 0: qa), alpha, pivot.t, pivot.x, xi, e.t, e.x -> t, x, tau, condition
X = [mp.mpf(1), mp.mpf(0), mp.mpf(0)]
want = {(q, a): 8 for q in [1.0, 3.0, 6.0, 10.0, 14.0, 18.0, 20.0, 24.0] for a in (0, 1)}
while any(want.values()):
    (q, after), left = rng.choice(sorted(want.items()))
    if not left:
        continue
    # Coasting in at -q before the burn, or out at +q after it.
    phi = mp.mpf(q if after else -q)
    alpha, pt, px = rng.uniform(0.2, 2), rng.uniform(-5, 5), vec(5)
    xi = [rng.uniform(-0.4, 0.9) / alpha, rng.uniform(-3, 3), rng.uniform(-3, 3)]
    rho, far = 1 / mp.mpf(alpha) + mp.mpf(xi[0]), 10 * float(mp.cosh(phi)) / alpha
    et, ex = pt + rng.uniform(-far, far), [px[0] + rng.uniform(-far, far), px[1] + rng.uniform(-0.1, 0.1) * far, px[2] + rng.uniform(-9, 9)]
    since, tau, t, x, w0 = seen(phi, X, pt, px, [rho, xi[1], xi[2]], rho * phi, et, ex)
    if (since > 0) != bool(after):
        continue   # the light left on another piece of the path
    size = norm(add(ex, px, -1)) + abs(mp.mpf(et) - pt) + rho * mp.cosh(phi) + norm(add(px, [0, 0, 0])) + abs(pt)
    cond = condition(phi, X, size, w0)
    if cond > 1e4:
        continue
    want[q, after] -= 1
    emit('coast', [float(phi), after, alpha, pt, *px, *xi, et, *ex], [t, *x, tau, cond])

sys.stdout.write('\n'.join(out) + '\n')
