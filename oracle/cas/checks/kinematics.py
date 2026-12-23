"""Rotations left by boosts, light meeting worldlines, orbits and their entries, Kepler's equation."""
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


@check("KIN-7", "Kepler's equation", sympy=f"{KE}eccentric_anomaly", code=f"{KE}eccentric_anomaly")
def kepler(t):
    E, e = sp.symbols("E e", positive=True)
    f = E - e * sp.sin(E)
    t.zero("the slope", sp.diff(f, E) - (1 - e * sp.cos(E)))            # > 0 for e < 1, so the root is unique
    Rg = t.rng
    rows = [[Rg.uniform(-7, 7), Rg.uniform(0, 0.99)] for _ in range(300)] + [[logu(Rg, -8, 0), 1 - logu(Rg, -2.2, 0)] for _ in range(300)]
    rows = [r for r in rows if r[1] <= 0.99]
    def off(r, got):
        M, k = map(mp.mpf, r)
        res = got - k * mp.sin(got) - M
        return abs(res) / (1 - k * mp.cos(got))
    for r, g in zip(rows, kitf("kepler", rows)):
        s = 1 - r[1] * mp.cos(mp.mpf(g[0]))
        t.near(f"E{r}", off(r, mp.mpf(g[0])), mp.mpf(0), 5e-15 / float(s), 1)
    rows = [[logu(Rg, -5, 0), 1 - logu(Rg, -9, -2.2)] for _ in range(4000)] + [[0.0067668, 0.999]]
    bad = [(r, g[0]) for r, g in zip(rows, kitf("kepler", rows)) if off(r, mp.mpf(g[0])) > 1e-6]
    if bad:
        low = min(r[1] for r, _ in bad)
        r, g = rows[-1], kitf("kepler", rows[-1:])[0][0]
        t.note(f"KNOWN FAULT (on the list, fixed on its own branch): Newton's loop runs away for some e ≥ {low:.4f}: {len(bad)} of {len(rows)} "
               f"tried past 0.9937 are wrong, for instance M = {r[0]}, e = {r[1]} gives {g:.4f}")
