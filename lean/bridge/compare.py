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


# ---- `more.rs`: thinner functions, each between a formula above and its caller

SPEED = 299792458


@group
def doors(n):
    """The exact clock through its other names. Whole numbers, no tolerance."""
    for i in range(8 * n):
        rate, g = 10 ** rng.randint(0, 12), 10 ** rng.randint(0, 6)
        x = [rng.randint(-2 ** b, 2 ** b) for b in (rng.randint(1, 126) for _ in range(3))]
        first = lambda s, f: M.lightTicks(s, f, *x)
        fine, coarse = (SPEED * g, rate), (SPEED, 1000)
        e = rng.randint(0, 2 ** rng.randint(1, 200))
        now = max(0, e + rng.choice([first(*fine), first(*coarse)]) + rng.randint(-1, 1)) if i % 3 else rng.randint(0, 2 * e + 9)
        want = []
        for s, f in (fine, coarse):
            here = int(now >= e and M.arrived(s, f, now - e, *x))
            want += [here] * (2 if s is fine[0] else 1) + [e + first(s, f)] * (2 if s is fine[0] else 1)
            want += [first(s, f), M.compareClock(s, f, abs(now - e), *x)]
        ask("arrived", [rate, g, e, now, *x], want)
        d = rng.randint(0, 2 ** rng.randint(1, 200))
        late = M.lightTravelMillis(d)
        now = max(0, e + late + rng.randint(-1, 1)) if i % 3 else rng.randint(0, 2 * e + 9)
        ask("stationary", [e, now, d], [e + late, int(now >= e and now - e >= late), late])


@group
def signs(n):
    """Intervals, and both signatures (`raise_lower`, `signature_factor`)."""
    for i in range(2 * n):
        p, q = [u(-5, 5), *vec(5)], [u(-5, 5), *vec(5)]
        if i % 4 == 0:                                                        # on the light cone, without rounding
            p, q = [mpf(v) for v in (2, 1, 2, 1)], [mpf(v) for v in (2 + rng.choice((-5, 5)), 4, 6, 1)]
        d = [b - a for a, b in zip(p, q)]
        s, r = d[0] ** 2 - dot(d[1:], d[1:]), norm(d[1:])
        ask("interval", [*p, *q], [(s, 200), int(mp.sign(s)), int(d[0] >= r), (s, 200), (-s, 200)])
        want = []
        for eta in (1, -1):
            low = [eta * p[0], *mul(-eta, p[1:])]
            both = eta * (p[0] * q[0] - dot(p[1:], q[1:]))
            want += near([*low, *mul(-1, low), *p, both, both], 200) + [mpf(-1), mpf(1), mpf(1)]
        ask("signature", [*p, *q], want)


@group
def relative_high_gamma(n):
    # Exact stored binary64 inputs. Independent old four-vector formula
    # evaluated in high precision, not the cancellation-resistant code.
    with mp.workdps(80):
        for b in [0.9999999999995, 0.9999999999999998]:
            for direction in [[1.0, 0.0, 0.0], [0.6, 0.8, 0.0]]:
                v = [mpf(float(b * x)) for x in direction]
                dv = 1 - dot(v, v)
                h = float(sqrt(dv) / 2)
                for target in [v, [v[0], v[1], mpf(h)], [v[0], v[1], -mpf(h)]]:
                    gv, gu = 1 / sqrt(dv), 1 / sqrt(1 - dot(target, target))
                    t, x = M.boostVel(v, gv, (gu, mul(gu, target)))
                    reference = mul(1 / t, x)
                    stable = M.relativeVelocity(v, target)
                    assert norm(sub(stable, reference)) < mpf("1e-50")
                    ask("relative_only", [v, target], near(reference, 1), 2e-10)


@group
def frames(n):
    for _ in range(n):
        b, p, w = u(0, 1), u(-8, 8), u(.01, 1)
        ask("speed", [b, p, w], [1 / sqrt((1 - b) * (1 + b)), mp.atanh(b), tanh(p), cosh(p) - 1, cosh(p) - 1, mp.expm1(p / w), 1 / abs(p)])
        v, q, k = vec(.99), vec(.99), unit()
        gv, gq = (1 / sqrt(1 - dot(a, a)) for a in (v, q))
        t2, x2 = M.boostVel(v, gv, (gq, mul(gq, q)))                          # `boost_velocity`
        ask("relative", [v, q, k], [*near(mul(1 / t2, x2), 1), gq, *near(mul(gq, q), gq), *near(sub(q, mul(2 * dot(q, k), k)), 1)])
        t, x = u(-9, 9), u(-9, 9)
        ask("null", [t, x], near([t - x, t + x, t, x], 9))
        w, r, d, t, x = vec(3), vec(3), vec(2), u(-3, 3), vec(3)
        s = 6 * exp(norm(w) + norm(d))
        B, R = M.boost(w), M.rotation(r)
        A = M.m2(B, R)
        # `thrust_eq`: a push in body axes multiplies from the right; a turn does the same
        out = [M.apply(m, (t, x)) for m in (A, M.m2(A, M.boost(d)), M.m2(A, M.rotation(d)), A)]
        cube = M.apply(M.m2(M.m2(A, A), A), (t, x))
        ask("attitude", [w, r, d, t, x], [z for a in out for z in near([a[0], *a[1]], s)]
            + [*near(w, 3), gam(mul(sinh(norm(w)) / norm(w), w)), *near(mul(sinh(norm(w)) / norm(w), w), s)]
            + near([cube[0], *cube[1]], 6 * exp(3 * norm(w))))
        q = [u(-2, 2) for _ in range(4)]
        ask("normalized", q, near([a / norm(q) for a in q], 1))
        c, v, t0, x0, t, x = lg(-1, 9), vec(.99), u(-3, 3), vec(9), u(-3, 3), vec(9)
        t0, t = t0 / c, t / c
        gb = 1 / sqrt(1 - dot(v, v))
        a = M.boostVel(v, gb, (c * (t - t0), sub(x, x0)))
        b = M.boostVel(mul(-1, v), gb, (c * t, x))
        size = 30 * gb
        ask("placement", [c, mul(c, v), t0, x0, t, x], [(a[0] / c, size / c), *near(a[1], size), (t0 + b[0] / c, size / c),
                                                        *near(add(x0, b[1]), size)], 1e-9)


@group
def sight(n):
    for _ in range(n):
        phi, k, s = u(-6, 6), unit(), lg(-3, 3)
        ahead = [mpf(1), mpf(0), mpf(0)]                                      # forward, right, up
        D = M.seenDoppler(phi, ahead, k)
        v = mul(1 / D, M.seenVec(phi, ahead, k))
        off, th = sqrt(k[1] ** 2 + k[2] ** 2), mp.atan2(sqrt(k[1] ** 2 + k[2] ** 2), k[0])
        ask("observe", [phi, *mul(s, k)], [D, (th, 1), (M.aberrateAngle(phi, th), exp(-abs(phi))) if off > .01 else "any",
                                           *near(v, 1), D, (th, 1), (k[0], 1)], 1e-10)
        r = vec(6)
        f = M.direction(r)
        E = M.seenDoppler(*f, k)
        ask("remap", [r, k], [*near(mul(1 / E, M.seenVec(*f, k)), 1), E, *near(k, exp(2 * f[0])), (E, E * exp(2 * f[0]))])
        # `null_boost_norm`, `projectile_speed`, `frontSpeed`
        w, a = vec(3), u(0, .99)
        g = 1 / sqrt(1 - a * a)
        ray = M.boostEvent(mul(-1, w), (mpf(1), k))
        x0, eye, s = vec(5), vec(5), u(0, 3)
        to = sub(sub(eye, x0), mul(s, k))
        ask("shots", [w, k, a, x0, s, eye], [*near(M.fromFrame(w, mul(g * a, k)), gam(w) * g), *near(mul(1 / ray[0], ray[1]), 1),
                                             1 / (1 - dot(k, to) / norm(to))], 1e-9)


@group
def meetings(n):
    """First contact of two balls, and of a shot with a ball: the root is found again, by bisection in the frame of the theorem."""
    for _ in range(3 * n):
        # `first_contact` in the frame of zero momentum: the first time at which the distance is r₁ + r₂
        m1, m2, r1, r2 = lg(-1, 1), lg(-1, 1), u(.05, .6), u(.05, .6)
        p1, p2 = [u(-1, 1), *vec(3)], [u(-1, 1), *vec(3)]
        aim = lambda a, b: mul(u(.1, 2), direction(add(sub(b, a), vec(1)))[1])
        u1, u2 = ([mpf(float(z)) for z in aim(a, b)] for a, b in ((p1[1:], p2[1:]), (p2[1:], p1[1:])))
        w = M.cmVel(m1, u1, m2, u2)
        balls = []
        for p, q in ((p1, u1), (p2, u2)):
            t, x = M.boostEvent(w, (p[0], p[1:]))
            z = M.toFrame(w, q)
            balls.append((t, x, z, mul(1 / gam(z), z)))
        start = max(balls[0][0], balls[1][0])
        at = lambda i, t: add(balls[i][1], mul(t - balls[i][0], balls[i][3]))
        gap = lambda t: norm(sub(at(1, t), at(0, t))) - r1 - r2
        dv, d0 = sub(balls[1][3], balls[0][3]), sub(at(1, start), at(0, start))
        nearest = start - dot(d0, dv) / dot(dv, dv)
        args = [*p1, u1, m1, r1, *p2, u2, m2, r2]
        if nearest <= start or gap(nearest) > 0:
            ask("contact", args, ["none"])
            continue
        if abs(gap(nearest)) < 1e-6 or abs(gap(start)) < 1e-6:                # a graze: rounding decides
            continue
        now = gap(start) <= 0
        t = start if now else M.close(lambda t: -gap(t), mpf(10) ** -28, 1, start, nearest)
        k = direction(sub(at(1, t), at(0, t)))[1]
        ends = [M.boostEvent(mul(-1, w), (t, at(i, t))) for i in (0, 1)]
        new = [M.fromFrame(w, sub(b[2], mul(2 * dot(b[2], k), k))) for b in balls]
        size = 100 / min(1, norm(dv))
        ask("contact", args, [int(now), *(z for e in ends for z in near([e[0], *e[1]], size)), *near(new[0], size), *near(new[1], size),
                              *near(k, size), (t, size)], 1e-8)
    for _ in range(3 * n):
        r, c, w = u(.1, 2), [u(-1, 1), *vec(3)], vec(2)
        f = [u(-1, 1), *vec(4)]
        light = rng.random() < .3
        v = mul(1 if light else u(.2, .99), direction(add(sub(c[1:], f[1:]), vec(1.5)))[1])
        v = [mpf(float(z)) for z in v]
        there = lambda s: M.boostEvent(w, (f[0] + s - c[0], sub(add(f[1:], mul(s, v)), c[1:])))[1]
        a, b = there(mpf(0)), sub(there(mpf(1)), there(mpf(0)))               # a straight line in the target's frame, `boost_line`
        low = -dot(a, b) / dot(b, b)
        gap = lambda s: norm(add(a, mul(s, b))) - r
        args = [*f, v, *c, w, r]
        if gap(0) > 0 and (low <= 0 or gap(low) > 0):
            ask("sphere", args, ["none"])
        elif min(abs(gap(0)), abs(gap(low))) > 1e-6:
            s = mpf(0) if gap(0) <= 0 else M.close(lambda s: -gap(s), mpf(10) ** -28, 1, mpf(0), low)
            ask("sphere", args, near([f[0] + s, *add(f[1:], mul(s, v))], 100 * gam(w)), 1e-8)
    for _ in range(n):
        p, y = u(0, 3), u(-20, 20)
        root = M.close(lambda t: t ** 3 + p * t - y, mpf(10) ** -28, 1, mpf(-9), mpf(9))
        ask("bisect", [p, y, -9, 9], [(root, 1), (root, 1)])
        w, q = vec(9), mul(lg(-1, 6), unit())                                 # near c, where 1 − v² has to be given
        q = [mpf(float(z)) for z in q]
        g = gam(q)
        ask("meets_at", [w, q], [M.lightMeetsLine(dot(w, w), dot(w, q) / g, 1 - 1 / g ** 2)], 1e-9)


@group
def rides(n):
    for _ in range(n):
        x, k, p, a = vec(3), unit(), u(.01, 4), lg(-1, 1)
        far = (cosh(p) - 1) / a                                               # `brake_distance`
        ask("brake", [x, k, p, a], [1 + sinh(p) / a, 2 + p / a, *near(add(x, mul(far, k)), 3 + far), *near([mpf(0)] * 3, 1), p])
        al, p0, e = lg(-1, 1) * rng.choice((-1, 1)), u(-2, 2), [u(-9, 9), *vec(9)]
        T, X = e[0] + sinh(p0) / al, e[1] + cosh(p0) / al                     # from the wedge's corner
        s = mp.sign(al)
        w, n1, a1 = vec(2), unit(), lg(-1, 1)
        g0, nu = gam(w), dot(w, n1)
        N = M.ns(g0, nu, w, n1)
        dt, dx = e[0] + nu / a1, add(e[1:], mul(1 / a1, N))
        size = 9 + 3 * exp(2) / abs(al)
        if abs(s * X - T) > 1e-6:
            corner = near([-sinh(p0) / al, -cosh(p0) / al, mpf(0), mpf(0)], size)
            last = [(e[0] - T + X, size), int(X - T > 0)] if al > 0 else ["any", "any"]
            ask("wedge", [al, p0, *e, w, n1, a1], [*corner, *last, *near([s * X - T, s * X + T], size),
                *near([dot(add(w, N), dx) - (g0 + nu) * dt, (g0 - nu) * dt - dot(sub(w, N), dx)], size * 20)], 1e-10)
        end, v, w1 = lg(-1, 1), vec(.99), u(.1, 1)
        b1 = mpf(float(w1)) / 10 / end                                        # the burn's first acceleration
        spent = lambda s: (M.burn(w1 / b1, w1, p0, s)[1] + M.burn(w1 / b1, w1, p0, s)[2]) / 2
        s_burn = M.close(lambda s: spent(s) - end, mpf(10) ** -25, 1, mpf(0), end)
        s_hyp = (mp.asinh(sinh(p0) + al * end) - p0) / al
        s_st = M.close(lambda s: M.timeAt(a1, g0, nu, a1 * s) - end, mpf(10) ** -25, 1, mpf(0), end)
        top = lambda *speeds: max(map(abs, speeds))
        ue = add(mul(cosh(a1 * s_st), w), mul(sinh(a1 * s_st), N))
        beta = lambda q: norm(q) / gam(q)
        ask("whole", [end, v, p0, al, w1, w, n1], [
            end * sqrt(1 - dot(v, v)), norm(v), s_hyp, top(tanh(p0), tanh(p0 + al * s_hyp)), s_burn,
            top(tanh(p0), tanh(M.burn(w1 / b1, w1, p0, s_burn)[0])), "any", "any", end * sqrt(1 - mpf(".81")), mpf(".9"), mpf(0), mpf(1)], 1e-9, 1)
        ask("whole", [end, v, p0, a1, w1, w, n1], ["any"] * 6 + [s_st, top(beta(w), beta(ue))] + ["any"] * 4, 1e-9, 1)
        d, a, cap, part = lg(-1, 2), lg(-1, .5), mpf(rng.choice([1.05, 3, 1e9])), mpf(rng.choice([-.5, 0, .3, .9, 1, 1.5]))
        pc = min(mp.acosh(cap), acosh1p(a * d / 2))
        ta = pc / a
        tc = (d - 2 * (cosh(pc) - 1) / a) / sinh(pc) if mp.acosh(cap) < acosh1p(a * d / 2) else mpf(0)
        s = min(max(part, mpf(0)), mpf(1)) * (2 * ta + tc)                    # held at launch before it, and at arrival after it
        U, V = (M.legState(a, pc, ta, tc, z, s) for z in (-1, 1))
        size = 2 * M.legState(a, pc, ta, tc, 1, 2 * ta + tc)
        ask("clamped", [d, a, cap, part], [z for q in (U, V, (U + V) / 2, (V - U) / 2) for z in ((q, size), (q, size))]
            + [(min(a * s, pc, a * (2 * ta + tc - s)), 1 + pc)] * 2 + [mpf(1)], 1e-10)


@group
def seen(n):
    """What a ship that coasts and then burns along x sees, on the burn near c too: the light comes in at φ, and from the ship the
    event is as far as that light took, `lightAge_eq_distance`. (A coast is given by its velocity, which near c holds few digits.)"""
    for i in range(3 * n):
        p, al = u(-3, 3) if i % 2 else u(-16, 16), lg(-2, 1)
        s = u(-2, 2) if i % 2 else lg(-12, .3)
        k, far = unit() if i % 2 else [mpf(1 if p > 0 else -1), mpf(0), mpf(0)], lg(-2, 1)      # even ones: dead ahead
        # where the ship is at its own time s, and an event that it sees then, at this distance and direction in its frame
        if s < 0:
            x0, phi = (s * cosh(p), s * sinh(p)), p
        else:
            x0, phi = ((sinh(p + al * s) - sinh(p)) / al, (cosh(p + al * s) - cosh(p)) / al), p + al * s
        t, x = M.boostRapidity(-phi, [mpf(1), mpf(0), mpf(0)], (-far, mul(far, k)))
        e = [mpf(float(x0[0] + t)), *(mpf(float(z)) for z in add([x0[1], mpf(0), mpf(0)], x))]
        if (abs(x0[0]) + abs(x0[1]) + abs(t) + norm(x)) * exp(abs(phi)) / far > 10 ** 8:
            continue                                                          # what the event's own rounding loses
        start = 1 + 3 * abs(s) * cosh(p) if i % 2 else 2 * (abs(s) * cosh(p) + far * exp(-abs(phi)))
        ask("lightcone", [p, al, start, *e], [(s, max(abs(s), far)), far, *["any"] * 7], 1e-7)


@group
def dimensions(n):
    c, G, h, k, eps = SPEED, mpf("6.67430e-11"), mpf("6.62607015e-34") / (2 * pi), mpf("1.380649e-23"), mpf("8.8541878128e-12")
    for _ in range(2 * n):
        p, q, m = [rng.randint(-4, 4) for _ in range(5)], [rng.randint(-4, 4) for _ in range(5)], rng.randint(-4, 4)
        ask("dims", [*p, *q, m], [a + b for a, b in zip(p, q)] + [a - b for a, b in zip(p, q)] + [a * m for a in p]
            + [p[0] - p[1] - p[2] + p[3], sum(p)])
        d, gm, E, x = [rng.randint(-2, 2) for _ in range(5)], lg(3, 25), lg(-25, -8), lg(-3, 3)
        systems = [lambda G, e: M.geometrisedUnits(c, G, k, 4 * pi * e, gm / mpf(c) ** 2), lambda G, e: M.energyUnits(c, h, k, 4 * pi * e, E),
                   lambda G, e: M.planckUnits(c, h, G, k, 4 * pi * e)]
        size = [M.unitSize(f(G, eps), d) for f in systems]
        # the power of G in a unit is what is left when G is multiplied by e
        powers = [z for f, one in zip(systems, size) for z in (log(M.unitSize(f(G * mp.e, eps), d) / one), log(M.unitSize(f(G, eps * mp.e), d) / one))]
        if max(abs(mp.log10(v)) for v in (*size, size[0] / size[1], x * size[0], x * size[0] / size[1])) > 290:
            continue                                                             # out of an f64's range, as `unit` says
        ask("convert", [gm, E, x, *d], [x * size[0], x / size[0], x * size[0] / size[1], *near(powers, 1), *near([mpf(0)] * 4, 1)], 1e-13)


@group
def history(n):
    for _ in range(n // 2):
        H0, Om = lg(-11, -9), u(.05, .9)
        h, s = H0 * sqrt(1 - Om), (Om / (1 - Om)) ** (mpf(1) / 3)
        t, t2 = (mpf(float(q / h)) for q in sorted((u(.01, 1.2), u(.01, 1.2))))
        z, b, phi, al, T = lg(-2, 1), lg(-1, .5), u(-3, 3), mpf(float(lg(-2, 1) * h)), lg(0, 1)
        far = 1 / (s * h)
        at = lambda a: log(a / s)                                             # v at a scale factor, and the time there
        when = lambda v: mp.asinh(exp(mpf(3) / 2 * v)) / (mpf(3) / 2 * h)
        v, v2, one = M.vt(h, t), M.vt(h, t2), at(mpf(1))
        gone = lambda v: M.early(v) * far
        left = lambda v: M.late(v) * far
        chi = mpf(float(left(v2)))
        grow, U, a = exp(v2 - v), al / h, s * exp(v)
        ask("history", [H0, Om, t, t2, z, b, chi, phi, al, T], [
            (gone(v2) - gone(v), gone(v2)), (gone(one) - gone(at(1 / (1 + z))), gone(one)), gone(v), a * gone(v), left(v), t2, t2,
            (left(v2) / left(v)) ** 3, 1 / (1 + z), (1 / b - 1, 1), s, (v + log(s), 1), when(at(b)), H0 * sqrt(Om / b ** 3 + 1 - Om),
            when(at(1 / (1 + z))), (when(one) - when(at(1 / (1 + z))), when(one)), grow - 1, T, when(at(T)), h * h * t,
            h / tanh(mpf(3) / 2 * h * t) * t2, h * t2, phi / grow, mp.asinh(sinh(phi) / grow), U, sqrt(1 + U * U)], 1e-9)


@group
def binaries(n):
    for _ in range(n):
        m, a = lg(20, 34), u(-.995, .995)
        rs = 2 * mpf("6.67430e-11") * m / mpf(SPEED) ** 2
        r1, r2 = (mpf(float(rs * lg(.1, 9))) for _ in range(2))
        lapse = lambda r: sqrt(1 - rs / r)
        z = (rs / r1 - rs / r2) / (lapse(r1) * (lapse(r1) + lapse(r2)))
        ask("holes", [m, a, r1, r2], [*(1 - M.keplerE(w * abs(a), sqrt(M.isco(abs(a), w))) for w in (1, -1)),
            pi * sqrt(((r1 + r2) / 2) ** 3 / (mpf("6.67430e-11") * m)), rs, mpf(3) / 2 * rs, z], 1e-9)
        # `twoBody`: the centre coasts, and the separation is one body about a fixed centre
        G, m1, m2, dt = lg(-1, 1), lg(-1, 1), lg(-1, 1), lg(-1, .5)
        x1, x2, v1 = vec(3), vec(3), vec(1)
        x, k = sub(x1, x2), sqrt(G * (m1 + m2) / norm(sub(x1, x2)))
        v2 = [mpf(float(q)) for q in sub(v1, mul(k * u(.3, 1.6), unit()))]
        v = sub(v1, v2)
        if norm(cross(x, v)) > .1 * norm(x) * norm(v):
            y, w = M.propagate(G * (m1 + m2), x, v, dt)
            f1, f2 = m1 / (m1 + m2), m2 / (m1 + m2)
            vc = add(mul(f1, v1), mul(f2, v2))
            xc = add(add(mul(f1, x1), mul(f2, x2)), mul(dt, vc))
            big, fast = norm(x) + norm(y) + norm(xc), norm(v) + norm(w) + norm(vc)
            ask("two_body", [G, m1, x1, v1, m2, x2, v2, dt], [*near(add(xc, mul(f2, y)), big), *near(add(vc, mul(f2, w)), fast),
                                                             *near(sub(xc, mul(f1, y)), big), *near(sub(vc, mul(f1, w)), fast)], 1e-9)
        mu, a, e, E = lg(-1, 1), lg(-1, 1), u(0, .95), u(-6, 6)               # `state_solves`
        r, q = a * (1 - e * mp.cos(E)), sqrt(1 - e * e)
        rate = sqrt(mu / a) / r
        ask("anomaly", [mu, a, e, E], near([a * (mp.cos(E) - e), a * q * mp.sin(E), mpf(0)], a)
            + near([-a * mp.sin(E) * rate, a * q * mp.cos(E) * rate, mpf(0)], a * rate))
        k = rng.randint(1, 4)
        ms, xs, vs, G, c = [lg(-1, 1) for _ in range(k)], [vec(5) for _ in range(k)], [vec(1) for _ in range(k)], lg(-1, 0), lg(.5, 2)
        total = sum(ms)
        mean = lambda w: mul(1 / total, [sum(m * q[i] for m, q in zip(ms, w)) for i in range(3)])
        X, V = mean(xs), mean(vs)
        spin = [sum(m * cross(x, v)[i] for m, x, v in zip(ms, xs, vs)) for i in range(3)]
        acc = M.eih(G, c, ms, xs, vs)
        big = 1 + max(map(norm, acc))
        ask("totals", [G, c, k, *(q for b in zip(ms, xs, vs) for q in b)], [(M.energy1pn(G, c, ms, xs, vs), total + abs(M.energy1pn(G, c, ms, xs, vs))),
            *near(sum(acc, []), big), total, *near(X, 5), *near(V, 1), *near(mul(total, V), total), *near(spin, 5 * total),
            *(q for x, v in zip(xs, vs) for q in near(sub(x, X), 5) + near(sub(v, V), 1))], 1e-10)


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
            if isinstance(w, (int, str)) or w is None:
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
