#!/usr/bin/env python3
"""Hold SRKit's code against the definitions that the Lean theorems are about.

    python3 lean/bridge/compare.py            builds the probe, compares, some seconds
    python3 lean/bridge/compare.py cone       only the groups whose name starts so

Lean proves statements about the formulas in `model.py`, in exact arithmetic. This is the other half: that the code computes
those formulas, to rounding, on random inputs. It samples; it does not prove. It needs cargo and mpmath, no Lean, and writes
nothing outside `probe/target`.
"""
import random
import subprocess
import sys
from pathlib import Path

import mpmath as mp

import model as M
from model import acosh1p, add, cosh, cross, direction, dot, exp, gam, log, mpf, mul, norm, pi, sinh, sqrt, sub, tanh

mp.mp.dps = 34
PROBE = Path(__file__).resolve().parent / "probe"
rng = random.Random(20261223)
ROWS, GROUPS = [], {}


def group(f):
    GROUPS[f.__name__] = f
    return f


def ask(name, args, want, tol=1e-11, scale=None):
    """One call. `want` is a flat list: floats are compared relative to `scale`, or else each to its own size, whole numbers
    and None (the code's NaN) exactly. A pair (value, scale) gives one number a scale of its own."""
    flat = []
    for a in args:
        flat += a if isinstance(a, list) else [a]
    ROWS.append((name, " ".join(str(a) if isinstance(a, int) else repr(float(a)) for a in flat), want, tol, scale))


u = lambda lo, hi: mpf(rng.uniform(lo, hi))
lg = lambda lo, hi: mpf(10 ** rng.uniform(lo, hi))


def unit():
    v = [mpf(rng.gauss(0, 1)) for _ in range(3)]
    n = norm(v)
    return [mpf(float(x / n)) for x in v]


vec = lambda size: [mpf(float(x)) for x in mul(u(0, size), unit())]
near = lambda v, s: [(x, s) for x in v]                                       # a vector, compared to the size s


@group
def clock(n):
    """The exact clock: whole numbers, no tolerance. On the light cone, a tick either side, and far beyond 128 bits."""
    for i in range(8 * n):
        rate, g = 10 ** rng.randint(0, 12), 10 ** rng.randint(0, 6)
        x = [rng.randint(-2 ** b, 2 ** b) for b in (rng.randint(1, 126) for _ in range(3))]
        if i % 4 == 0:                                                        # on a tick, and one step off it
            rate = g = 10 ** rng.randint(0, 6)
            x = [299792458 * rng.randint(1, 2 ** rng.randint(1, 90)), rng.randint(0, 1), 0]
        first = M.lightTicks(299792458 * g, rate, *x)
        for dt in {first, first + 1, max(first - 1, 0), rng.randint(0, 2 ** rng.randint(1, 180))}:
            ask("clock", [rate, g, dt, *x], [M.compareClock(299792458 * g, rate, dt, *x), first])
        d = rng.randint(0, 2 ** rng.randint(1, 200))
        ask("light_ms", [d], [M.lightTravelMillis(d)])
    for i in range(8 * n):                                                    # receivers that run away, near c
        scale = 10 ** 9
        num, step = rng.randint(1, 50) * scale, int(299792458000 * rng.uniform(.99, .9999))
        there = lambda k: M.arrived(299792458000, scale, k, (num + step * k + scale // 2) // scale, 0, 0)
        est = int(num / (299792458000 - step)) + rng.randint(-5, 5)
        if (t := M.settle(there, 0, max(est, 0), 64)) is not None:
            ask("settle", [num, step, scale, max(est, 0), 64], [t])
    for est, tick in ((63, 66), (72, 69)):                                     # settle_depends_on_estimate
        ask("settle", [10 * 10 ** 9, 299642561771, 10 ** 9, est, 64], [tick])


@group
def boosts(n):
    for _ in range(n):
        w, t, x = vec(3), u(-5, 5), vec(5)
        t2, x2 = M.boostEvent(w, (t, x))
        s = (abs(t) + norm(x)) * gam(w)
        ask("boost", [w, t, x], [gam(w), (t2, s), *near(x2, s)])
        t2, x2 = M.boostRapidity(*direction(w), (t, x))
        s = (abs(t) + norm(x)) * exp(norm(w))
        ask("boost_rapidity", [w, t, x], [(t2, s), *near(x2, s)])
        b, v, k = vec(.99), vec(.99), unit()
        g = 1 / sqrt(1 - dot(b, b))
        t2, x2 = M.boostVel(b, g, (t, x))
        s = (abs(t) + norm(x)) * g
        ask("boost_velocity", [b, t, x], [g, (t2, s), *near(x2, s)])
        a, z = vec(3), vec(3)
        s = gam(a) * gam(z)
        ask("frames", [a, z], [*near(M.toFrame(a, z), s), *near(M.fromFrame(a, z), s), M.mink((gam(a), a), (gam(z), z)) - 1])
        p = [mul(1 / sqrt(1 - dot(q, q)), q) for q in (b, v)]
        ask("compose", [b, v, k], [*near(M.composeVelocities(b, v), 1), M.dopplerFactor(*p, k)])
        m1, m2 = lg(-2, 2), lg(-2, 2)
        c = M.cmVel(m1, a, m2, z)
        if dot(sub(M.toFrame(c, a), M.toFrame(c, z)), k) < 0:                 # they must be closing
            k = mul(-1, k)
        ask("collision", [m1, a, m2, z, k], [*near(c, s), *near(M.bounce(c, a, k), s * s), *near(M.bounce(c, z, k), s * s)])


@group
def light(n):
    for _ in range(n):
        r, k = vec(6), unit()
        phi, f = direction(r)
        D = M.seenDoppler(phi, f, k)
        ask("seen_direction", [r, k], [*near(mul(1 / D, M.seenVec(phi, f, k)), 1), D, *near(k, exp(2 * phi)), 3 * D])
        ask("doppler_denominator", [r, k], [M.dopplerDenominator(phi, f, k)])
        th, p = u(0, 3.14), u(-8, 8)
        ask("aberrate_angle", [th, p], [M.aberrateAngle(p, th), 1 - tanh(p), exp(p)])
        a, b = vec(.99), vec(.99)
        ask("playback", [a, k, b], [M.playback(a, k, b)])
        x, dt = vec(3), u(-9, 9)
        ask("point_at", [r, x, dt], [*near(M.bodyPoint(phi, f, x, dt), 9), (M.bodyClock(phi, f, x, dt), 9)])
        rho, T, X, y = lg(-1, 1), u(-9, 9), u(-9, 9), u(0, 5)
        if X + T > .01:
            ask("born_cone", [T, X, 0, 0, rho, y], [M.bornCone(rho, T, X, y * y)], 1e-9, 1)
        l, d = u(0, 9), vec(9)
        if norm(d) < l:
            ask("scatter_front", [k, l, d], [M.scatterFront(k, d, l)], scale=l)
        t2, x2 = M.boostRapidity(phi, f, (dt, x))
        ask("radar", [r, dt, x], near([t2, *x2], 12 * exp(phi)))


@group
def cone(n):
    """Light received and sent: the closed forms, and the search against the root itself."""
    for _ in range(n):
        w, v = vec(10), vec(.99)
        t = M.lightMeetsLine(dot(w, w), dot(w, v), dot(v, v))
        ask("meets", [w, v], [t, t], 1e-10)
        al, p0, s, dt, dx = lg(-1, .5), u(-2, 2), u(0, 2), u(-9, 9), vec(9)
        x, one = [mpf(1), mpf(0), mpf(0)], M.hyperbolic(al, p0, s)
        ask("hyperbolic", [al, p0, s, dt, dx], [*near(one, exp(abs(p0) + al * s) / al), (p0 + al * s, 4),
            *(t and (t, 100 + abs(t)) for t in M.steeredTimes(al, mul(sinh(p0), x), x, dt, dx))], 1e-9)
        u0, k = vec(3), unit()
        g0, nu = gam(u0), dot(u0, k)
        N, size = M.ns(g0, nu, u0, k), g0 * exp(al * s) / al
        ask("steered", [u0, k, al, s, dt, dx], [(M.timeAt(al, g0, nu, al * s), size), *near(M.placeAt(al, u0, N, al * s), size),
            *(t and (t, 100 + abs(t)) for t in M.steeredTimes(al, u0, k, dt, dx))], 1e-9)
        r, om, a0 = lg(-1, 1), None, u(-3, 3)
        om = u(-.95, .95) / r
        at = lambda t: [r * mp.cos(a0 + om * (t + 64)), r * mp.sin(a0 + om * (t + 64)), mpf(0)]
        tol, S = mpf(10) ** -25, abs(dt) + 9 + 2 * r
        recv = M.close(lambda t: t - dt - norm(sub(at(t), dx)), tol, 1, dt, dt + S)
        send = M.close(lambda t: t + norm(sub(dx, at(t))) - dt, tol, 1, dt - S, dt)
        ask("circle", [r, om, a0, dt, dx], [(recv, S), (send, S)])
        for k in (0, 1):                                                      # the search that used to swing for ever
            p, y = u(-.98, .98), u(-20, 20)
            f = (lambda t: t + p * mp.sin(t) - y) if k == 0 else (lambda t: t + p * sqrt(1 + t * t) - y)
            root = M.close(f, tol, 1, mpf(-2000), mpf(2000))
            ask("newton", [k, p, y, -2000, 2000, u(-60, 60)], [(root, max(abs(root), 1))], 1e-10)


@group
def motion(n):
    for _ in range(n):
        p, d = u(-3, 3), u(-3, 3)
        ask("steps", [p, d], [(sinh(p + d) - sinh(p), exp(6)), (cosh(p + d) - cosh(p), exp(6)), cosh(p) - 1, acosh1p(abs(d))])
        p0, al, w, part = u(-1, 1), lg(-1, 1), u(.05, 1), u(.01, .95)
        s = mpf(float(part * w / al))
        phi, plus, minus = M.burn(w / al, w, p0, s)
        ask("burn", [p0, al, w, s], [1 - s * al / w, w / (w / al - s), (phi, 4), (plus + minus) / 2, ((plus - minus) / 2, plus + minus)], 1e-10)
        r, a = lg(-2, 2), lg(-2, 2)
        gb = sqrt(a) * sqrt(r)
        g = sqrt(1 + gb ** 2)
        q = mp.asinh(gb)
        ask("orbit", [r, a], [g, gb / g, 2 * pi * r * gb, 2 * pi * (g - 1), exp(-q), exp(q)])
        L, a, b, p1 = lg(-1, 2), lg(-1, 1), lg(-1, 1), u(0, 1)
        ask("flip", [L, a], [2 / a * acosh1p(a * L / 2), L, sqrt(L ** 2 + 4 * L / a)])
        p0 = u(0, 1)
        peak = M.line_peak(L, a, b, p0, p1)
        if peak > max(p0, p1) + .01:
            ask("line", [L, a, b, p0, p1], [peak])
        p, w, e = u(0, 5), u(.05, 1), lg(-3, 3)
        ask("rocket", [p, w, e], [exp(p / w), p, log(1 + 2 * e)])
        al, p0, t, x = lg(-1, 1), u(-1, 1), u(-9, 9), vec(9)
        T, X = t + sinh(p0) / al, x[0] + cosh(p0) / al                         # about the pivot, as in canSignal_iff
        ask("horizon", [al, p0, t, x], near([X - T, X + T], 9 + 3 / al))


@group
def trips(n):
    """A leg in null coordinates, and light met on it: the time of the event is taken from the ship's own state."""
    for _ in range(2 * n):
        d, a, cap, part = lg(-1, 2), lg(-1, .5), mpf(rng.choice([1.05, 1.5, 3, 1e9])), mpf(rng.choice([0, .3, .5, .9, 1]))
        pc = min(mp.acosh(cap), acosh1p(a * d / 2))
        ta = pc / a
        tc = (d - 2 * (cosh(pc) - 1) / a) / sinh(pc) if mp.acosh(cap) < acosh1p(a * d / 2) else mpf(0)
        s = part * (2 * ta + tc)
        U, V = (M.legState(a, pc, ta, tc, e, s) for e in (-1, 1))
        size, along, y = V + d, u(-1, 2) * d, mpf(float(lg(-3, .5) * d))
        r = sqrt((along - (V - U) / 2) ** 2 + y * y)
        state = [pc, ta, (tc, ta + tc), (s, 2 * ta + tc), (U, size), (V, size), (s, 2 * ta + tc), (s, 2 * ta + tc)]
        ta2 = 2 * ta + tc
        # an event whose light the ship receives at s, and one that the ship's light reaches from there
        t = (U + V) / 2
        ask("trip", [d, a, cap, part, float(t - r), along, y], [*state, (s, ta2 + size), "any"], 1e-9)
        ask("trip", [d, a, cap, part, float(t + r), along, y], [*state, "any", (s, ta2 + size)], 1e-9)


@group
def spinors(n):
    for _ in range(n):
        a, b, r, t, x = vec(3), vec(3), vec(3), u(-3, 3), vec(3)
        A = M.m2(M.m2(M.boost(a), M.rotation(r)), M.boost(b))
        t2, x2 = M.apply(A, (t, x))
        s = 6 * exp(norm(a) + norm(b))
        w, rot = M.wigner(a, b)
        ask("lorentz", [a, b, r, t, x], [(t2, s), *near(x2, s), *near(w, 6), *near(rot, 3), *near([t, *x], s * s)])
        p, q, th = u(0, 5), u(0, 5), u(0, 3.14)
        ask("wigner_angle", [p, q, th], [M.wignerAngle(p, q, mp.cos(th), mp.sin(th))], 1e-10)
        q = M.quat_mul(M.quat(r), M.quat(a))
        ask("quat", [r, a, x], [(q[0], 1), *near(q[1], 1), *near(M.quat_rotate(q, x), 3), *near(r, 3)])


@group
def orbits(n):
    for i in range(4 * n):
        e = mpf(float(rng.choice([u(0, 1), 1 - lg(-9, -1)])))
        m = mpf(float(rng.choice([u(.001, 3.14159), lg(-6, 0)])))
        E = M.correct(e, m, M.start(e, m, M.alpha(e, m)))
        ask("kepler", [m, e], [E, (mp.cos(E) - e, 1), (sqrt(1 - e * e) * mp.sin(E), 1), M.trueAnomaly(E, e)], 1e-9 if e > .99 else 1e-11)
    for _ in range(n):
        mu, x, v, dt = lg(-1, 1), vec(3), None, lg(-1, 1)
        v = [mpf(float(q)) for q in mul(sqrt(mu / norm(x)) * u(.2, 1.8), unit())]
        if norm(cross(x, v)) > .1 * norm(x) * norm(v):
            y, w = M.propagate(mu, x, v, dt)
            al = 2 / norm(x) - dot(v, v) / mu
            ask("propagate", [mu, x, v, dt], [*near(y, norm(x) + norm(y)), *near(w, norm(v) + norm(w)), (al, 2 / norm(x)),
                (M.eccentricity(mu, x, v), 1), dot(cross(x, v), cross(x, v)) / mu], 1e-9)
        z = u(-20, 20)
        U = M.universal(z, mpf(1))
        ask("stumpff", [z], [(U[1], 1), (U[2], 1)])
        k = rng.randint(2, 4)
        ms, xs, vs, G, eps, h = [lg(-1, 1) for _ in range(k)], [vec(5) for _ in range(k)], [vec(1) for _ in range(k)], lg(-1, 0), u(.1, 1), u(.01, .1)
        acc, (x2, v2) = M.acc(G, eps, ms, xs), M.yoshida(G, eps, ms, xs, vs, h)
        big = max(map(norm, acc))
        ask("nbody", [G, eps, h, k, *(q for b in zip(ms, xs, vs) for q in b)], [*near(sum(acc, []), big),
            (M.energy(G, eps, ms, xs, vs), sum(ms)), *(q for a, b in zip(x2, v2) for q in near(a + b, 10))])


@group
def universe(n):
    for _ in range(n // 2):
        H0, Om = lg(-11, -9), u(.05, .9)
        h, s = H0 * sqrt(1 - Om), (Om / (1 - Om)) ** (mpf(1) / 3)
        t, t2 = (mpf(float(q / h)) for q in sorted((u(.01, 1.2), u(.01, 1.2))))
        v, v2 = M.vt(h, t), M.vt(h, t2)
        a, a2, I = M.scale(h, s, t), M.scale(h, s, t2), s / h * (M.driftEarly(v2) - M.driftEarly(v))
        q, al, dt = u(0, 5), mpf(float(lg(-2, 1) * h)), t2 - t
        U, g = al / h, sqrt(1 + q * q)
        q2 = q * exp(-h * dt) - U * (exp(-h * dt) - 1)
        psi, tau = mp.asinh(U), lambda x, t: M.deSitterTau(h, mp.asinh(U), mp.asinh(x), t)
        ask("flrw", [H0, Om, t, t2, q, al, float((M.early(v2) - M.early(v)) / (s * h))], [
            a, h / tanh(mpf(3) / 2 * h * t), t, mp.asinh(sqrt(1 / s ** 3)) / (mpf(3) / 2 * h), M.early(v) / (s * h), M.late(v) / (s * h),
            (I, s / h * M.driftEarly(v2)), q * (a / a2) + al * I / a2, sqrt(1 + (g - 1) * (g + 1) * (a / a2) ** 2), q2,
            tau(q2, dt) - tau(q, mpf(0)), (t2, 1 / h), log(mpf(float(al)) * 10 ** 12) / (3 * h)], 1e-9)


@group
def holes(n):
    third = mpf(1) / 3
    for _ in range(n):
        m, a, r, th = lg(30, 36), u(.01, .995), None, u(.1, 3)
        gm = "any"
        s, c, R = mp.sin(th), mp.cos(th), sqrt(1 - a * a)
        r = u(6, 40)                                                          # in units of G M/c², outside every orbit below
        G = mpf("6.67430e-11") * m / mpf(299792458) ** 2
        S, A = M.Sig(a, r, c), M.bigA(a, r, s)
        out = [gm, (1 + R) * G, a * a / (1 + R) * G, (1 + sqrt(1 - a * a * c * c)) * G, a / ((1 + R) ** 2 + a * a) / G * 299792458,
               sqrt(((1 + R) ** 2 + a * a) / 4), 1 - sqrt((1 + R) / 2), sqrt(1 - 2 * r / S), a * 2 * r / A / G * 299792458,
               sqrt(S * M.Del(a, r) / A), (1 + sqrt(1 - a)) ** 2 * G]
        for z, sign in ((a, 1), (-a, -1)):
            ri = M.isco(a, sign)
            x, y = sqrt(ri), sqrt(r)
            out += [(2 * mp.cos(third * mp.acos(-z))) ** 2 * G, ri * G, M.keplerE(z, x), "any", M.keplerUt(z, x)]
            out += ([M.keplerUt(z, y), M.keplerE(z, y), "any", 1 / (y ** 3 + z) / G * 299792458] if M.bpt(z, y) > .1 else ["any"] * 4)
        ask("kerr", [m, a, r, th], out, 1e-9)
        m, b = lg(25, 31), None
        rs = mpf("6.67430e-11") * m / mpf(299792458) ** 2
        b, v = rs * lg(4, 8), u(0, 1e4)
        b = mpf(float(b))
        r1, r2 = (mpf(float(b * u(1.01, 50))) for _ in range(2))
        C, k = mpf(299792458), mpf("6.67430e-11") * m
        leg = lambda r: 2 * k / C ** 3 * mp.asinh(sqrt(r * r - b * b) / b)
        vc = sqrt(k / r1)
        ask("weak", [m, r1, r2, b, v], [rs, k, leg(r1), leg(r1) + leg(r2), leg(r1) + leg(r2), 4 * rs / b,
            sqrt(4 * rs * r2 / ((r1 + r2) * r1)), -rs / r1, -mpf(3) / 2 * rs / r1,
            (-mpf(3) / 2 * rs / r1 + rs / b + v * v / (2 * C ** 2), rs / b), 1 / sqrt(1 - 3 * rs / r1), vc, sqrt(2) * vc, 2 * pi * r1 / vc,
            1 / abs(1 / r1 - 1 / r2), (vc * sqrt(2 * r2 / (r1 + r2)) - vc, vc), mpf(3) / 5 * k * m / r1], 1e-9)
        m, al = lg(8, 14), lg(-4, -2)
        ask("hawking", [m, al], ["any", "any", m])


@group
def measured(n):
    """Second-order series, the differences behind `through`, and the unit systems."""
    c, G, h, k = mpf(299792458), mpf("6.67430e-11"), mpf("6.62607015e-34") / (2 * pi), mpf("1.380649e-23")
    for _ in range(n):
        x, y = ([u(.5, 2) * rng.choice((-1, 1)), [u(-1, 1), u(-1, 1)], [u(-1, 1) for _ in range(3)]] for _ in range(2))
        f = [u(-2, 2) for _ in range(3)]
        ask("series", [x[0], *x[1:], y[0], *y[1:], *f],
            M.mulSeries(*x, *y) + M.divSeries(*x, *y) + M.mapSeries(*x[1:], *f), 1e-12, 1)
        t = [u(-2, 2) for _ in range(5)]
        m = u(-2, 2)
        s, w, v4 = u(-2, 2), u(-2, 2), u(-2, 2)                          # ∂³/∂x∂y², ∂³/∂x∂y∂z, ∂⁴/∂x²∂y²
        # five_point and the corners; the last is the spread of the third and fourth order over the slope's size
        var = (t[3] ** 2 + 3 * s ** 2 + 6 * w ** 2) / 6 + (t[3] + s) ** 2 / 4 \
            + (t[4] ** 2 + 6 * v4 ** 2) / 24 + ((t[4] + v4) ** 2 + v4 ** 2) / 8
        ask("differences", [*t, m, s, w, v4], [t[1], t[2], m, mp.sqrt(var) / abs(t[1])], 1e-11, max(1, 1 / abs(t[1]) ** 2))
        q, L, E = rng.randint(0, 1), lg(-6, 12), lg(-25, -8)
        d = [rng.randint(-2, 2) for _ in range(5)]
        ke = mpf("8.8541878128e-12") * (1 if q else 4 * pi)
        ask("units", [q, L, E, *d], [M.unitSize(b, d) for b in (M.geometrisedUnits(c, G, k, ke, L), M.energyUnits(c, h, k, ke, E),
                                                                M.planckUnits(c, h, G, k, ke))], 1e-13)


def main():
    only = sys.argv[1:]
    for name, f in GROUPS.items():
        if not only or any(name.startswith(o) for o in only):
            f(60)
    subprocess.run(["cargo", "build", "--release", "--quiet", "--locked"], cwd=PROBE, check=True)
    text = "".join(f"{name} {args}\n" for name, args, *_ in ROWS)
    out = subprocess.run([str(PROBE / "target/release/srkit-lean-probe")], input=text, capture_output=True, text=True, check=True)
    got = [line.split() for line in out.stdout.splitlines()]
    assert len(got) == len(ROWS)
    worst, bad, numbers = {}, 0, 0
    for (name, args, want, tol, scale), words in zip(ROWS, got):
        if len(words) != len(want):
            sys.exit(f"{name}: {len(words)} numbers, not {len(want)}")
        for i, (w, g) in enumerate(zip(want, words)):
            if w == "any":
                continue
            numbers += 1
            if isinstance(w, int) or w is None:
                error = 0 if g == ("NaN" if w is None else str(w)) else mp.inf
            else:
                w, size = w if isinstance(w, tuple) else (w, scale or abs(w))
                g = mpf(g)
                error = abs(g - w) / size if mp.isfinite(g) else mp.inf
                worst[name] = max(worst.get(name, 0), error)
            if not error <= tol:
                bad += 1
                if bad <= 20:
                    print(f"DIFFERS {name} {args}: number {i} is {g}, not {w}")
    print(f"{len(ROWS)} calls, {numbers} numbers, {bad} differences. Largest relative error, by function: "
          + ", ".join(f"{k} {mp.nstr(v, 1)}" for k, v in worst.items()))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
