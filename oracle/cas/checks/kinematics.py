"""Rotations left by boosts, light meeting worldlines, orbits and their entries, Kepler's equation."""
from math import pi as math_pi

import mpmath as mp
import sympy as sp

from cas import check, kit, kitf, logu

LO, SE, WL, OR, PL, RE, KE, TR, RO, VE, FR, LG = (f"srkit-{f}.rs:" for f in (
    "core/lorentz", "core/segment", "core/worldline", "core/orbit", "core/plan", "core/reach", "core/kepler", "core/trip", "core/roots",
    "core/vec3", "core/frames", "log/lib"))
dot = lambda a, b: sum(x * y for x, y in zip(a, b))
norm = lambda a: mp.sqrt(dot(a, a))
add = lambda a, b, k=1: [x + k * y for x, y in zip(a, b)]
cross = lambda a, b: [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


@check("KIN-1", "Thomas precession: 2π(γ − 1) a lap", sympy=f"{OR}thomas_precession_per_lap")
def thomas(t):
    """A gyroscope's axes are carried by boosts without rotation in its own frame. With Λ = B(v)·R the frame at the next
    moment is Λ·(small boost), so R turns by the rotation in B(v + dv)⁻¹B(v), here for a velocity turning by dα."""
    g, al = sp.symbols("gamma alpha", positive=True)
    s = sp.sqrt(g**2 - 1)                                               # γβ
    def B(c, d):
        return sp.Matrix([[g, s * c, s * d], [s * c, 1 + (g - 1) * c * c, (g - 1) * c * d], [s * d, (g - 1) * c * d, 1 + (g - 1) * d * d]])
    b0 = B(sp.cos(al), sp.sin(al))
    inv = B(-sp.cos(al), -sp.sin(al))
    w = (inv * sp.diff(b0, al)).applyfunc(sp.simplify)
    t.zero("the generator is antisymmetric in space", sp.simplify(w[1, 2] + w[2, 1]))
    t.zero("inverse", sp.simplify((inv * b0 - sp.eye(3)).norm()))
    # a turn by +dα has −dα in this place, so B⁻¹dB turns by (γ − 1)dα and R must undo it: 2π(γ − 1) a lap, against the orbit
    t.zero("rate", sp.simplify(w[1, 2] + (g - 1)))
    be = sp.symbols("beta", positive=True)
    G = 1 / sp.sqrt(1 - be**2)
    t.zero("without cancellation", sp.simplify(be**2 * G**2 / (G + 1) - (G - 1)))


def matrix_boost(w):
    p = norm(w)
    n = [q / p for q in w] if p else [mp.mpf(1), mp.mpf(0), mp.mpf(0)]
    c, s = mp.cosh(p), mp.sinh(p)
    M = mp.matrix(4, 4)
    M[0, 0] = c
    for i in range(3):
        M[0, i + 1] = M[i + 1, 0] = s * n[i]
        for j in range(3):
            M[i + 1, j + 1] = (i == j) + (c - 1) * n[i] * n[j]
    return M


def turned(r, x):
    """x turned by the rotation vector r (Rodrigues)."""
    a = norm(r)
    if a == 0:
        return x
    n = [q / a for q in r]
    c, s = mp.cos(a), mp.sin(a)
    cr, d = cross(n, x), dot(n, x)
    return [c * x[i] + s * cr[i] + (1 - c) * d * n[i] for i in range(3)]


@check("KIN-2", "Attitudes: rotation vectors, the sky from aboard, boost and rotation apart",
       code=f"{LO}rotation_vector {LO}sky_to_body {LO}split {LO}to_lorentz {LO}from_rotation_vector {VE}perpendicular")
def attitude(t):
    Rg = t.rng
    rows = []
    unit = lambda: (lambda v: [float(q / norm(v)) for q in v])([Rg.gauss(0, 1) for _ in range(3)])
    for i in range(80):
        p, a = (Rg.uniform(0, 3) if i % 2 else Rg.uniform(0, 9)), (Rg.uniform(0, 3.14159) if i % 3 else logu(Rg, -12, 0))
        rows.append([*(p * q for q in unit()), *(a * q for q in unit()), *unit()])
    near_z = 0
    for v, o in zip(rows, kitf("attitude", rows)):
        w, r, k = ([mp.mpf(q) for q in v[i:i + 3]] for i in (0, 3, 6))
        p, a = norm(w), norm(r)
        for j in range(3):
            t.near("rotation vector", o[j], r[j], 6e-16, a)
            t.near("of −q", o[3 + j], r[j], 6e-16, a)
        q = mp.inverse(matrix_boost(w)) * mp.matrix([1, *k])
        back = turned([-c for c in r], [q[1] / q[0], q[2] / q[0], q[3] / q[0]])
        # looking along the flight the photon's energy is a difference of numbers e^{2φ} larger
        loss = 4e-16 * float(mp.exp(p) / q[0])
        for j in range(3):
            t.near(f"sky{v}", o[6 + j], back[j], 4e-15 + loss, 1)
        t.near(f"its Doppler{v}", o[9], q[0], 4e-15 + loss)
        for j in range(3):
            t.near("split: boost", o[10 + j], w[j], 3e-15, 1 + p)
            t.near("split: rotation", o[13 + j], r[j], 2e-15 * float(mp.exp(p)), 1)
        u = [mp.mpf(q) for q in o[16:19]]
        t.near("perpendicular", dot(u, k), mp.mpf(0), 4e-16, 1)
        t.near("unit", norm(u), mp.mpf(1), 4e-16)
        z = mp.sqrt(1 - k[2]**2)                                         # the unit normal nearest z has z-part √(1 − k_z²)
        near_z += abs(u[2] - z) > 1e-9 and abs(k[2]) < 1
    if near_z:
        t.note(f"perpendicular: past |z| = 0.9 it returns the normal nearest x, where its description says nearest z ({near_z} of {len(rows)} here)")


# ---- worldlines ----

class Path:
    """Segments as functions of their own proper time, from the four-velocity, in high precision."""

    def __init__(self, x):
        self.t, self.x, self.u, self.tau, self.parts, self.args = mp.mpf(0), [mp.mpf(q) for q in x], [mp.mpf(0)] * 3, mp.mpf(0), [], []

    def add(self, kind, ds, args, at):
        """at(s) gives (Δt, Δx, γ, u)."""
        ds = mp.mpf(ds)
        self.parts.append((self.tau, self.tau + ds, self.t, list(self.x), at))
        dt, dx, _, u = at(ds)
        t1 = self.t + dt
        self.args.append([float(kind), float(self.t), float(t1), *map(float, self.x if kind != 3 else args[0]), *(float(q) for q in (args if kind != 3 else args[1:]))])
        self.t, self.x, self.u, self.tau = t1, add(self.x, dx), u, self.tau + ds

    def at(self, tau):
        for i, (a, b, t0, x0, f) in enumerate(self.parts):
            if tau <= b or i == len(self.parts) - 1:
                dt, dx, g, u = f(tau - a)
                return t0 + dt, add(x0, dx), g, u

    def root(self, f, lo, hi):
        """The zero of an increasing f of proper time."""
        for _ in range(60):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if f(m) < 0 else (lo, m)
        return mp.findroot(f, (lo, hi), solver="anderson", tol=mp.mpf(10)**-40, verify=False)


def rest(p, ds):
    p.add(0, ds, [], lambda s: (s, [mp.mpf(0)] * 3, mp.mpf(1), [mp.mpf(0)] * 3))


def coast(p, ds):
    u = p.u
    g = mp.sqrt(1 + dot(u, u))
    p.add(1, ds, [q / g for q in u], lambda s: (g * s, [q * s for q in u], g, u))


def thrust(p, ds, n, al):
    """Constant proper acceleration along n, a direction in the starting rest frame: U = U₀cosh αs + N sinh αs."""
    u, al = p.u, mp.mpf(al)
    k = norm(n)
    n = [mp.mpf(q) / k for q in n]
    g = mp.sqrt(1 + dot(u, u))
    nt = dot(u, n)
    ns = [n[i] + u[i] * nt / (g + 1) for i in range(3)]
    def at(s):
        c, h = mp.cosh(al * s), mp.sinh(al * s)
        return ((g * h + nt * (c - 1)) / al, [(u[i] * h + ns[i] * (c - 1)) / al for i in range(3)], g * c + nt * h, [u[i] * c + ns[i] * h for i in range(3)])
    straight = norm(u) == 0
    p.add(2 if straight else 4, ds, [*n, al, 0] if straight else [*u, *n, al], at)


def burn(p, ds, n, a0, w):
    """Mass falling evenly: dφ/ds = a₀/(1 − s/T) with T = w/|a₀|, from rest along n."""
    a0, w = mp.mpf(a0), mp.mpf(w)
    k = norm(n)
    n = [mp.mpf(q) / k for q in n]
    T = w / a0
    phi = lambda s: -w * mp.log(1 - s / T)
    # ∫e^{±φ}ds = ∫(1 − s/T)^{∓w}ds
    J = lambda s, q: T * (1 - (1 - s / T)**(1 - q)) / (1 - q) if q != 1 else -T * mp.log(1 - s / T)
    def at(s):
        a, b = J(s, w), J(s, -w)
        return (a + b) / 2, [q * (a - b) / 2 for q in n], mp.cosh(phi(s)), [q * mp.sinh(phi(s)) for q in n]
    p.add(5, ds, [*n, 0, a0, w], at)


def circle(p, ds, r, beta):
    """Joined where the circle about its centre points along the present velocity; the first segment only."""
    r, beta = mp.mpf(r), mp.mpf(beta)
    g = 1 / mp.sqrt(1 - beta**2)
    a0 = mp.mpf("0.3")
    c = add(p.x, [r * mp.cos(a0), r * mp.sin(a0), mp.mpf(0)], -1)
    def at(s):
        a = a0 + beta / r * g * s
        return g * s, [r * (mp.cos(a) - mp.cos(a0)), r * (mp.sin(a) - mp.sin(a0)), mp.mpf(0)], g, [-g * beta * mp.sin(a), g * beta * mp.cos(a), mp.mpf(0)]
    p.add(3, ds, [c, r, beta / r, a0], at)


@check("KIN-3", "Worldlines of several pieces: clocks, light received and sent, radar, the event log",
       code=f"{WL}anchor {WL}tau {WL}t_of_tau {WL}at {WL}at_tau {WL}recv {WL}send {SE}recv {SE}send {SE}dtau {SE}t_of_tau {SE}at {SE}at_tau "
            f"{FR}radar {RO}newton {LG}arrival {LG}known_by {LG}light_age {LG}read {LG}history")
def worldlines(t):
    mp.mp.dps = 50
    Rg = t.rng
    vec = lambda s: [Rg.uniform(-s, s) for _ in range(3)]
    rows, paths = [], []
    for k in range(36):
        p = Path(vec(5))
        if k % 3 == 0:
            rest(p, Rg.uniform(0.5, 2))
            thrust(p, Rg.uniform(0.5, 2), vec(1), Rg.uniform(0.3, 1.5))
            coast(p, Rg.uniform(0.5, 3))
            thrust(p, Rg.uniform(0.5, 2), vec(1), Rg.uniform(0.3, 1.5))
            coast(p, Rg.uniform(0.5, 3))
        elif k % 3 == 1:
            rest(p, Rg.uniform(0.5, 2))
            burn(p, Rg.uniform(0.3, 0.7), vec(1), 1.0, Rg.choice([1.0, 0.8, 0.95]))
            coast(p, Rg.uniform(1, 3))
            thrust(p, Rg.uniform(0.5, 2), vec(1), Rg.uniform(0.3, 1.5))
        else:
            circle(p, Rg.uniform(3, 9), Rg.uniform(0.5, 3), Rg.uniform(0.2, 0.95))
            coast(p, Rg.uniform(1, 3))
        for _ in range(3):
            q = p.tau * Rg.uniform(0.05, 0.95)
            tq = p.at(q)[0]
            # an event inside the span of both light cones
            mid = p.at(p.tau * mp.mpf(Rg.uniform(0.3, 0.7)))
            far = 0.6 * float(min(mid[0], p.t - mid[0]) / 2)
            e = [float(mid[0]), *(float(x) + c for x, c in zip(mid[1], vec(far)))]
            anchor = p.tau * Rg.uniform(0, 1)
            shift = Rg.uniform(-5, 5)
            rows.append([float(len(p.args)), *(c for a in p.args for c in a), float(p.at(anchor)[0]), shift, float(tq), *e])
            paths.append((p, anchor, shift, mp.mpf(float(tq)), e))
    for row, (p, anchor, shift, tq, e), o in zip(rows, paths, kitf("worldline", rows)):
        off = mp.mpf(shift) - p.root(lambda s: p.at(s)[0] - mp.mpf(row[-7]), mp.mpf(0), p.tau)
        s = p.root(lambda s: p.at(s)[0] - tq, mp.mpf(0), p.tau)
        size = 10 + p.t
        t.near("τ(t)", o[0], s + off, 3e-15, size)
        t.near("t(τ(t))", o[1], tq, 3e-15, size)
        for k in range(3):
            t.near("x(t)", o[2 + k], p.at(s)[1][k], 3e-15, size)
            t.near("x(τ)", o[5 + k], p.at(s)[1][k], 3e-15, size)
        te, xe = mp.mpf(e[0]), [mp.mpf(q) for q in e[1:]]
        got = {}
        for name, sg, i in (("received", -1, 8), ("sent", 1, 9)):
            f = lambda s: p.at(s)[0] - te + sg * norm(add(p.at(s)[1], xe, -1))
            if f(mp.mpf(0)) > 0 or f(p.tau) < 0:
                continue
            r = p.root(f, mp.mpf(0), p.tau)
            T, x, g, u = p.at(r)
            d = add(x, xe, -1)
            slope = 1 + sg * dot(u, d) / (g * norm(d))                  # f per unit t: small where the ship nearly outruns the light
            t.near(name, o[i], T, 3e-15 / float(slope), size)
            got[name] = r + off
        if len(got) == 2:
            t.near("radar time", o[10], (got["received"] + got["sent"]) / 2, 1e-13, size)
            t.near("radar distance", o[11], (got["received"] - got["sent"]) / 2, 1e-13, size)
        if "received" in got:
            t.true("the log's arrival is the light's", o[12] == o[8])
            t.true("known by then: this event and the earlier one there, in order of arrival", o[13] == 2 and o[14] == 0)
            t.near("light's age", o[15], mp.mpf(o[8]) - te, 1e-15, size)
            t.near("clock at arrival", o[16], got["received"], 1e-13, size)


@check("KIN-4", "Orbits and rides: which moment meets a light cone", code=f"{OR}light_cone_tau {OR}thomas_precession_per_lap {TR}light_cone_tau {RO}newton")
def cones(t):
    mp.mp.dps = 50
    Rg = t.rng
    rows = [[Rg.uniform(0.2, 9), Rg.choice([Rg.uniform(0.05, 0.95), 1 - logu(Rg, -11, -2)]), Rg.uniform(-3, 3), Rg.uniform(-20, 20),
             *(Rg.uniform(-15, 15) for _ in range(3))] for _ in range(80)]
    for v, o in zip(rows, kitf("orbit", rows)):
        r, b, a0, te, *xe = map(mp.mpf, v)
        g = 1 / mp.sqrt(1 - b * b)
        X = lambda T: [r * mp.cos(a0 + b / r * T), r * mp.sin(a0 + b / r * T), mp.mpf(0)]
        for i, sg in ((0, -1), (1, 1)):
            T = mp.mpf(o[i]) * g
            d = add(X(T), xe, -1)
            f = T - te + sg * norm(d)
            vel = [-b * mp.sin(a0 + b / r * T), b * mp.cos(a0 + b / r * T), mp.mpf(0)]
            slope = 1 + sg * dot(vel, d) / norm(d)
            # γ is formed as 1/√(1 − β²) with β² rounded first, which costs figures where 1 − β is near 1e-8 (1e-9 at worst)
            t.near(f"orbit's cone {i}{v}", f / slope, mp.mpf(0), 1e-14 / float(slope) + 1.2e-16 * float(g * g), 60 + r / b + abs(T))
        t.near(f"Thomas{v[:2]}", o[2], 2 * mp.pi * (g - 1), 4e-16 * float(g * g + 4))
    rows = []
    for _ in range(80):
        d, a = Rg.uniform(1, 30), Rg.uniform(0.3, 3)
        rows.append([d, a, Rg.choice([0.0, Rg.uniform(1.2, 9)]), float(Rg.randint(0, 2)), float(Rg.randint(0, 1)), Rg.uniform(0, 1.5) * d, Rg.uniform(0, 1) * d,
                     Rg.choice([0.0, Rg.uniform(0, 1) * d])])
    for v, o in zip(rows, kitf("trip", rows)):
        te, along, across = map(mp.mpf, v[5:])
        for i, sg in ((0, -1), (3, 1)):
            tau, T, x = map(mp.mpf, o[i:i + 3])
            # the state at that proper time, from the ride's own pieces: boost, coast, brake, one leg after another
            Tm, xm, vm = ride(v, tau)
            f = Tm - te + sg * mp.sqrt((xm - along)**2 + across**2)
            r = mp.sqrt((xm - along)**2 + across**2)
            slope = 1 + sg * vm * (xm - along) / r if r else mp.mpf(1)
            t.near(f"ride's cone {i}{v}", f, mp.mpf(0), 4e-15, 10 + 4 * mp.mpf(v[0]))
            t.near(f"ride's time{v}", T, Tm, 1e-14, 10 + Tm)


def ride(v, tau):
    """(t, x, dx/dt) of a ride at proper time tau, leg by leg."""
    d, a, cap, stops, back = mp.mpf(v[0]), mp.mpf(v[1]), v[2], int(v[3]), v[4]
    n = stops + 1
    L = d / n
    ph = mp.acosh(1 + a * L / 2)
    tc = mp.mpf(0)
    if cap and mp.acosh(mp.mpf(cap)) < ph:
        ph = mp.acosh(mp.mpf(cap))
        tc = (L - 2 * (mp.cosh(ph) - 1) / a) / mp.sinh(ph)
    leg = 2 * ph / a + tc
    T1 = 2 * mp.sinh(ph) / a + mp.cosh(ph) * tc
    legs = n * (2 if back else 1)
    if tau <= 0:
        return tau, mp.mpf(0), mp.mpf(0)
    if tau >= legs * leg:
        return legs * T1 + tau - legs * leg, mp.mpf(0) if back else d, mp.mpf(0)
    k = min(int(tau / leg), legs - 1)
    s = tau - k * leg
    if s <= ph / a:
        T, x, p = mp.sinh(a * s) / a, (mp.cosh(a * s) - 1) / a, a * s
    elif s <= ph / a + tc:
        q = s - ph / a
        T, x, p = mp.sinh(ph) / a + mp.cosh(ph) * q, (mp.cosh(ph) - 1) / a + mp.sinh(ph) * q, ph
    else:
        q = leg - s
        T, x, p = T1 - mp.sinh(a * q) / a, L - (mp.cosh(a * q) - 1) / a, a * q
    out = k < n
    return k * T1 + T, k * L + x if out else (2 * n - k) * L - x, mp.tanh(p) if out else -mp.tanh(p)


@check("KIN-5", "Where a ship can still stop", sympy=f"{RE}reach", code=f"{RE}reach")
def stopping(t):
    a, s, p, q = sp.symbols("a s phi theta", positive=True)
    # burn: U = U₀cosh as + N sinh as with N = (γβ cos θ, γ cos θ, sin θ); the position is its integral
    ua = sp.cosh(p) * sp.sinh(a * s) * sp.cos(q) + sp.sinh(p) * sp.cosh(a * s)
    us = sp.sinh(a * s) * sp.sin(q)
    t.zero("along", sp.diff(sp.cosh(p) * sp.cos(q) * (sp.cosh(a * s) - 1) / a + sp.sinh(p) * sp.sinh(a * s) / a, s) - ua)
    t.zero("across", sp.diff((sp.cosh(a * s) - 1) / a * sp.sin(q), s) - us)
    gm = sp.cosh(p) * sp.cosh(a * s) + sp.sinh(p) * sp.sinh(a * s) * sp.cos(q)
    t.zero("γ² = 1 + u²", sp.simplify(sp.expand(gm**2 - 1 - ua**2 - us**2).rewrite(sp.exp)))
    # the rapidity can fall no faster than the thrust: dφ/ds ≥ −a, so s + φ(s)/a never decreases
    x = sp.symbols("x", real=True)
    t.zero("braking distance", sp.integrate(sp.sinh(x) / a, (x, 0, p)) - (sp.cosh(p) - 1) / a)
    Rg = t.rng
    rows = [[Rg.uniform(0, 3), Rg.uniform(0.2, 3), Rg.uniform(0, 8), Rg.uniform(-3.1, 3.1)] for _ in range(60)]
    for v, o in zip(rows, kit("reach", rows)):
        ph, a_, T, th = map(mp.mpf, v)
        def after(s_):
            c, h = mp.cosh(a_ * s_), mp.sinh(a_ * s_)
            u = [mp.cosh(ph) * h * mp.cos(th) + mp.sinh(ph) * c, h * mp.sin(th)]
            x = [(mp.cosh(ph) * mp.cos(th) * (c - 1) + mp.sinh(ph) * h) / a_, (c - 1) * mp.sin(th) / a_]
            return u, x
        F = lambda s_: s_ + mp.asinh(norm(after(s_)[0])) / a_ - T
        if F(mp.mpf(0)) > 0:
            t.true(f"no stop in time{v}", o[0] == "none")
            continue
        lo, hi = mp.mpf(0), T
        for _ in range(120):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if F(m) < 0 else (lo, m)
        u, x = after(lo)
        um = norm(u)
        db = (mp.sqrt(1 + um**2) - 1) / a_
        size = norm(x) + db
        # the kit stops its search at a time good to 1e-12 (1 + budget)
        slow = float(1 / max(mp.diff(F, lo), mp.mpf("1e-3")))
        for i in range(2):
            t.near(f"stopping point{v}", float(o[i]), x[i] + db * u[i] / um, 3e-12 * float(1 + T) * (1 + float(mp.sqrt(1 + um**2))) * slow, 1 + size)


@check("KIN-6", "Onto a circular orbit and off it", sympy=f"{PL}orbit_entry {PL}plane_through", code=f"{PL}orbit_entry {PL}orbit_exit {PL}plane_through")
def entry(t):
    # the plane through e1 tilted least from xy has the normal nearest z: z less its part along e1
    x, y, z = sp.symbols("x y z", real=True)
    e1 = sp.Matrix([x, y, z])
    n = sp.Matrix([0, 0, 1]) - e1 * z
    t.zero("normal ⟂ e1", sp.expand((n.T * e1)[0] - z * (1 - x**2 - y**2 - z**2)))
    th, r = sp.symbols("theta r", positive=True)
    # a tangent from (r/cos θ, 0) meets the circle at θ
    j = sp.Matrix([r * sp.cos(th), r * sp.sin(th)])
    t.zero("tangent", sp.simplify((j - sp.Matrix([r / sp.cos(th), 0])).dot(j)))
    Rg = t.rng
    rows = []
    for k in range(80):
        r_, a = Rg.uniform(0.5, 5), Rg.uniform(0.3, 3)
        c = [Rg.uniform(-9, 9) for _ in range(3)]
        far = Rg.uniform(2, 20) if k % 2 else Rg.uniform(0, 0.9)
        w = [Rg.gauss(0, 1) for _ in range(3)]
        w = [float(q / norm(w)) for q in w]
        rows.append([*(p + far * r_ * q for p, q in zip(c, w)), *c, r_, Rg.uniform(0.05, 0.95), a, Rg.uniform(0.5, 4), Rg.uniform(0, 6)])
    done = 0
    for v, o in zip(rows, kit("entry", rows)):
        if o[0] == "none":
            continue
        done += 1
        o = [float(q) for q in o]
        c, r_, b, a, cap = [mp.mpf(q) for q in v[3:6]], *(mp.mpf(q) for q in v[6:10])
        end_t, end_tau, ex, ev, e1, e2 = o[1], o[2], o[3:6], o[6:9], o[9:12], o[12:15]
        d = add(ex, c, -1)
        size = 30
        t.near(f"on the circle{v}", norm(d), r_, 1e-13, size)
        t.near(f"at its speed{v}", norm(ev), b, 3e-14, 1)
        t.near(f"along the tangent{v}", dot(ev, d), mp.mpf(0), 1e-12, size)
        nrm = cross(e1, e2)
        t.near(f"counter-clockwise{v}", dot(cross(d, ev), nrm), r_ * b, 1e-12, size)
        s = add(v[:3], c, -1)
        t.near(f"the plane holds the start{v}", dot(s, nrm), mp.mpf(0), 1e-13, size)
        sh = [q / norm(s) for q in s]
        t.near(f"least tilt{v}", nrm[2], mp.sqrt(1 - sh[2]**2), 1e-13, 1)
        # pieces join end to end, start at rest, and each one's change of rapidity takes its proper time
        head = 18 + 6 + 4
        k = int(o[head - 1])
        x0, v0, t0, tau0 = v[:3], [0.0] * 3, 0.0, 0.0
        for i in range(k):
            q = o[head + 16 * i:head + 16 * (i + 1)]
            t.near(f"joined in t{v}", q[0], mp.mpf(t0), 1e-13, size + abs(t0))
            t.near(f"joined in τ{v}", q[1], mp.mpf(tau0), 1e-13, size)
            for m in range(3):
                t.near(f"joined in x{v}", q[2 + m], mp.mpf(x0[m]), 1e-13, size)
                t.near(f"joined in v{v}", q[5 + m], mp.mpf(v0[m]), 1e-13, 1)
            t0, tau0, x0, v0 = q[8], q[9], q[10:13], q[13:16]
        t.near(f"clock{v}", end_tau, mp.mpf(tau0), 1e-13, size)
        # leaving: straight on, to rest after (cosh φ − 1)/a
        db = (1 / mp.sqrt(1 - b * b) - 1) / a
        X = o[18:21]
        for m in range(3):
            t.near(f"exit{v}", X[m], ex[m] + db * ev[m] / norm(ev), 1e-13, size + db)
            t.near(f"at rest{v}", o[21 + m], mp.mpf(0), 1e-15, 1)
        t.near(f"exit's time{v}", o[24] - end_t, mp.sinh(mp.atanh(b)) / a, 1e-12, size)
        t.near(f"exit's clock{v}", o[25] - end_tau, mp.atanh(b) / a, 1e-12, size)
    t.true("most entries can be flown", done > len(rows) // 2)


@check("KIN-7", "Kepler's equation in one shot: the cubic, its root and the last correction", sympy=f"{KE}eccentric_anomaly", code=f"{KE}eccentric_anomaly")
def kepler(t):
    E, e, M, al, x = sp.symbols("E e M alpha x", positive=True)
    f = E - e * sp.sin(E)
    t.zero("the slope", sp.diff(f, E) - (1 - e * sp.cos(E)))            # > 0 for 0 < E < 2π at every e ≤ 1, so the root is unique
    # sin E as a Padé form, right to third order at 0 whatever α is, and 0 at π for the α the code uses at M = π
    pade = E * (6 * al - (al - 3) * E**2) / (6 * al + 3 * E**2)
    t.zero("Padé at 0", sp.series(pade - sp.sin(E), E, 0, 5).removeO())
    t.zero("Padé at π", pade.subs(E, sp.pi).subs(al, 3 * sp.pi**2 / (sp.pi**2 - 6)))
    # with it, E − e sin E = M is a cubic; E = (x + M)/d takes out its square term
    g = 1 - e
    d = 3 * g + al * e
    q, r = 2 * al * d * g - M**2, (3 * al * d * (d - g) + M**2) * M
    cubic = (E - M) * (6 * al + 3 * E**2) - e * E * (6 * al - (al - 3) * E**2)
    t.zero("the cubic", cubic.subs(E, (x + M) / d) * d**2 - (x**3 + 3 * q * x - 2 * r))
    # Cardano: x = s − q/s with s³ = r + √(q³ + r²), written without the difference
    s, Q = sp.symbols("s Q", positive=True)
    R_ = (s**6 - Q**3) / (2 * s**3)                                      # r in terms of s and q
    t.zero("s solves", (s**3 - R_)**2 - Q**3 - R_**2)
    root = 2 * R_ * s**2 / (s**4 + s**2 * Q + Q**2)
    t.zero("the root", root - (s - Q / s))
    t.zero("of the cubic", root**3 + 3 * Q * root - 2 * R_)
    # q³ + r² > 0, so there is one real root and the square root is real: with A = 2αdg ≥ 0 and 𝐵 = 3αd(d − g) ≥ 3A,
    A, Y = 2 * al * d * g, 3 * al * d * (d - g)
    t.zero("Y − 3A = 3α²de ≥ 0", Y - 3 * A - 3 * al**2 * d * e)
    t.zero("q³ + r² as a sum", q**3 + r**2 - ((Y**2 - 3 * A**2) * M**2 + (2 * Y + 3 * A) * M**4 + A**3))
    # the correction: with y the error of the start, f(x) and its derivatives at x; what is left is of order y⁵
    y, s1, c1 = sp.symbols("y s1 c1")                                    # s1, c1: e sin x, e cos x
    f1, f2, f3 = 1 - c1, s1, c1
    left = -(f1 * y + f2 * y**2 / 2 + f3 * y**3 / 6 - f2 * y**4 / 24)    # f(x), since f(x + y) = 0 and f⁗ = −f″
    def over(den):
        """−f(x)/den as a series in y."""
        den, out = sp.Poly(sp.expand(den), y), []
        num = sp.Poly(-left, y)
        for k in range(6):
            out.append(sp.cancel((num.coeff_monomial(y**k) - sum(out[i] * den.coeff_monomial(y**(k - i)) for i in range(k))) / den.coeff_monomial(1)))
        return sum(q * y**k for k, q in enumerate(out))
    d3 = over(f1 - left * f2 / f1 / 2)
    d4 = over(f1 + d3 * f2 / 2 + d3**2 * f3 / 6)
    d5 = over(f1 + d4 * f2 / 2 + d4**2 * f3 / 6 - d4**3 * f2 / 24)
    for n, v in ((3, d3), (4, d4), (5, d5)):
        for k in range(n):
            t.zero(f"correction {n}, y^{k}", v.coeff(y, k) - (k == 1))
    t.zero("f′ without cancellation", sp.simplify(1 - e * sp.cos(x) - (g + 2 * e * sp.sin(x / 2)**2)))
    z, tail = E**2, sp.Integer(1)
    for k in (210, 156, 110, 72, 42, 20):
        tail = 1 - z / k * tail
    t.zero("x − sin x", sp.series(E - sp.sin(E), E, 0, 16).removeO() - sp.expand(E**3 / 6 * tail))

    Rg = t.rng
    def start(m, k):
        a_ = (3 * mp.pi**2 + mp.mpf("1.6") * mp.pi * (mp.pi - m) / (1 + k)) / (mp.pi**2 - 6)
        d_ = 3 * (1 - k) + a_ * k
        q_, r_ = 2 * a_ * d_ * (1 - k) - m * m, (3 * a_ * d_ * (d_ - 1 + k) + m * m) * m
        w = mp.cbrt(r_ + mp.sqrt(q_**3 + r_**2))**2
        return (2 * r_ * w / (w * w + w * q_ + q_ * q_) + m) / d_
    def exact(m, k):
        """E for 0 < m ≤ π: Newton from above the root, where the function is convex, never crosses it."""
        lo, hi = mp.mpf(m), mp.pi
        E_ = min(hi, start(m, k) * (1 + mp.mpf("1e-2")))
        for _ in range(60):
            step = (E_ - k * mp.sin(E_) - m) / (1 - k * mp.cos(E_))
            E_ -= step
            if abs(step) < E_ * mp.mpf(10)**-(mp.mp.dps // 2 + 5):
                return E_
        raise RuntimeError("no root")
    mp.mp.dps = 60
    rows = [[Rg.uniform(-3.14159, 3.14159), Rg.uniform(0, 1)] for _ in range(1500)]
    rows += [[Rg.choice([-1, 1]) * logu(Rg, -8, 0.497), 1 - logu(Rg, -15.9, 0)] for _ in range(3000)]
    rows += [[logu(Rg, -300, -8), 1 - logu(Rg, -15.9, 0)] for _ in range(300)] + [[logu(Rg, -150, 0.497), 1.0] for _ in range(300)]
    rows += [[0.0067668, 0.999], [math_pi, 0.5], [math_pi, 1.0], [1e-3, 0.0]]
    off = 0.0
    for (m, k), g_ in zip(rows, kitf("kepler", rows)):
        if m < 0:
            t.true("odd in M", kitf("kepler", [[-m, k]])[0][0] == -g_[0]) if Rg.random() < 0.01 else None
        mp.mp.dps = 60 + max(0, int(-2 * mp.log10(abs(m))))              # E − sin E cancels in the reference
        want = exact(abs(mp.mpf(m)), mp.mpf(k))
        t.near(f"E{[m, k]}", abs(g_[0]), want, 1e-15)
        off = max(off, float(abs(start(abs(mp.mpf(m)), mp.mpf(k)) - want)))
    mp.mp.dps = 60
    t.true(f"the cubic's root is within 5e-4 of E ({off:.1e} at worst)", off < 5e-4)
    rows = [[Rg.uniform(-60, 60), Rg.uniform(0, 1)] for _ in range(300)]
    for (m, k), g_ in zip(rows, kitf("kepler", rows)):
        G_ = mp.mpf(g_[0])
        s_ = 1 - k * mp.cos(G_)
        t.near(f"over turns{[m, k]}", (G_ - k * mp.sin(G_) - m) / s_, mp.mpf(0), 2.3e-16 * (1 + 1 / float(s_)), abs(m) + 1)
    t.true("refuses e < 0 and e > 1", all(mp.isnan(g_[0]) for g_ in kitf("kepler", [[1.0, -0.1], [1.0, 1.1]])))


@check("KIN-10", "The frames of a traveller who changes velocity: the nows one on another, and radar (the labs' frames.js)")
def frames(t):
    """Derived from the worldline alone, dt = cosh φ dτ and dx = sinh φ dτ. The labs' tests hold their code to SRKit's radar and boost, which KIN-3 checks."""
    tau, X, a, T, L = sp.symbols("tau X a T L", positive=True)
    phi, ts, xs = (sp.Function(n) for n in ("phi", "t_s", "x_s"))
    along = {ts(tau).diff(tau): sp.cosh(phi(tau)), xs(tau).diff(tau): sp.sinh(phi(tau))}
    # The event at distance X by the now of τ, for any course φ(τ), and the area that the map keeps.
    e = sp.Matrix([ts(tau) + X * sp.sinh(phi(tau)), xs(tau) + X * sp.cosh(phi(tau))])
    J = e.jacobian([tau, X]).subs(along).det()
    t.zero("the nows' Jacobian is 1 + X dφ/dτ", sp.simplify(J - (1 + X * phi(tau).diff(tau))))
    for name, null, way in [("t − x, which light to the right keeps", e[0] - e[1], -1), ("t + x, which light to the left keeps", e[0] + e[1], 1)]:
        stretch = sp.exp(way * phi(tau))
        t.zero(f"{name}, by τ", sp.expand((null.diff(tau).subs(along) - stretch * (1 + X * phi(tau).diff(tau))).rewrite(sp.exp)))
        t.zero(f"{name}, by X", sp.expand((null.diff(X) - way * stretch).rewrite(sp.exp)))
    # Radar on an even pull, t = sinh(aτ)/a, x = cosh(aτ)/a: an event is t = e^{aX} sinh(aT)/a, x = e^{aX} cosh(aT)/a.
    U, W = (lambda s: -sp.exp(-a * s) / a), (lambda s: sp.exp(a * s) / a)                   # t − x and t + x of the one who is pulled
    ev = sp.exp(a * X) * sp.Matrix([sp.sinh(a * T), sp.cosh(a * T)]) / a                    # on the side that they go to
    t.zero("the echo of it", sp.simplify((ev[0] + ev[1] - W(T + X)).rewrite(sp.exp)))
    t.zero("the ping to it", sp.simplify((ev[0] - ev[1] - U(T - X)).rewrite(sp.exp)))
    # The turn at once, at the distance L and the speed v. Home is at x = 0, so t − x and t + x are both home's time.
    D = sp.symbols("D", positive=True)                                                      # e^φ, and so v = tanh φ and γ = cosh φ
    v, g = (D**2 - 1) / (D**2 + 1), (D + 1 / D) / 2
    turn = L / v
    now = lambda s: turn - s * L                                                            # the now of slope s through the turn, at home
    t.zero("the nows pass over 2vL of home's years", sp.simplify(now(-v) - now(v) - 2 * v * L))
    u1, w1, aboard = turn - L, turn + L, turn / g
    out = lambda h: h / D                                                                   # the ping to home's year h leaves, on the way out
    back = lambda h: aboard + (h - u1) / D                                                  # and its echo is there, on the way back
    t.zero("pings that leave before the turn and are back after it start at home's year L/v − L", sp.simplify(back(u1) - aboard))
    t.zero("and end at L/v + L", sp.simplify(out(w1) - aboard))
    t.zero("home stands still for them", sp.diff(back(T) - out(T), T))
    t.zero("with its clock at e^φ of the ship's", sp.simplify(1 / sp.diff((back(T) + out(T)) / 2, T) - D))
    t.zero("2L of home's years in 2L/D aboard", sp.simplify((back(w1) + out(w1)) / 2 - (back(u1) + out(u1)) / 2 - 2 * L / D))
    t.zero("before that home's clock is at 1/γ", sp.simplify(1 / sp.diff((T * D + T / D) / 2, T) - 1 / g))
    nine = {L: 4, D: 3}
    t.true("for 4 light-years at 0.8 c: 1, 8 and 1 years at home in 5/3, 8/3 and 5/3 aboard",
           [u1.subs(nine), w1.subs(nine), ((back(u1) + out(u1)) / 2).subs(nine), ((back(w1) + out(w1)) / 2).subs(nine), (2 * aboard).subs(nine)]
           == [1, 9, sp.Rational(5, 3), sp.Rational(13, 3), 6])


@check("KIN-11", "Home behind a ship that pulls for good, and the ship ahead of one that pulls, in the frames of the one who pulls (the labs on the horizon and on Bell's ships)")
def behind(t):
    """From the hyperbola t = sinh(aτ)/a, x = (cosh(aτ) − 1)/a alone. Home is at x = 0."""
    a, s, L, tau = sp.symbols("a s L tau", positive=True)
    ts, xs = sp.sinh(a * tau) / a, (sp.cosh(a * tau) - 1) / a
    tidy = lambda e: sp.simplify(sp.expand(e.rewrite(sp.exp)))
    # The now of τ has slope tanh(aτ). Home's event on it, and how far away that is.
    now = ts - xs * sp.tanh(a * tau)
    t.zero("home by the ship's now is at tanh(aτ)/a", tidy(now - sp.tanh(a * tau) / a))
    t.zero("and (1 − sech aτ)/a away", tidy(xs / sp.cosh(a * tau) - (1 - sp.sech(a * tau)) / a))
    t.zero("which ends at 1/a", sp.limit((1 - sp.sech(a * tau)) / a, tau, sp.oo) - 1 / a)
    # Pings: light to home keeps t + x, light from home keeps t − x.
    sent, back = sp.log(1 + a * s) / a, -sp.log(1 - a * s) / a
    t.zero("the ping to home's event at s leaves at ln(1 + as)/a", tidy((ts + xs).subs(tau, sent) - s))
    t.zero("its echo is back at −ln(1 − as)/a", tidy((ts - xs).subs(tau, back) - s))
    half = lambda sign: ((back + sign * sent) / 2).subs(s, sp.tanh(a * tau) / a)
    grid = [(sp.Rational(p, 7), sp.Rational(q, 5)) for p, q in [(3, 2), (7, 9), (15, 4)]]
    for p, q in grid:
        at = {a: p, tau: q}
        t.near(f"radar time of the event on the now of {q}", mp.mpf(str(sp.N(half(1).subs(at), 40))), mp.mpf(q.p) / q.q, 1e-30)
        t.near(f"its radar distance is ln cosh(aτ)/a at {q}", mp.mpf(str(sp.N(half(-1).subs(at), 40))), mp.mpf(str(sp.N((sp.log(sp.cosh(a * tau)) / a).subs(at), 40))), 1e-30)
    t.zero("home goes away by radar at tanh(aτ), which ends at c", sp.limit(sp.diff(sp.log(sp.cosh(a * tau)) / a, tau), tau, sp.oo) - 1)
    t.zero("home looks x e^(−aτ) away, which ends at 1/2a", sp.limit((xs * sp.exp(-a * tau)).rewrite(sp.exp), tau, sp.oo) - 1 / (2 * a))
    # A front ship kept at L: on the hyperbola of radius 1/a + L about the same event. Its radar distance from the rear one.
    R = 1 / a + L
    eta = sp.symbols("eta", real=True)
    front = R * sp.sinh(eta), R * sp.cosh(eta)
    rear = lambda q: (sp.sinh(a * q) / a, sp.cosh(a * q) / a)
    far = sp.log(1 + a * L) / a
    for name, q, way in [("the ping", eta / a - far, -1), ("its echo", eta / a + far, 1)]:
        dt, dx = front[0] - rear(q)[0], front[1] - rear(q)[1]
        t.zero(f"a rigid pair: {name} is {far} from the now", tidy(dt + way * dx))
    t.zero("and the front clock gains 1 + aL", sp.diff(eta * R, eta) * a - (1 + a * L))
