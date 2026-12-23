"""The gravity patch: the first post-Newtonian equations from their Lagrangian, the integrators, the delayed view."""
import itertools

import mpmath as mp
import sympy as sp

from cas import check, kitf, logu

NB, VW, MV, CA = (f"srkit-gravity/{f}.rs:" for f in ("nbody", "view", "moving", "causal"))
R = sp.Rational


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def lagrangian(n):
    """The Einstein-Infeld-Hoffmann Lagrangian (Landau & Lifshitz §106), as (Newtonian part, coefficient of 1/c²)."""
    G = sp.symbols("G", positive=True)
    m = sp.symbols(f"m1:{n + 1}", positive=True)
    X = [sp.symbols(f"x{i}_1:4", real=True) for i in range(n)]
    V = [sp.symbols(f"v{i}_1:4", real=True) for i in range(n)]
    d = lambda a, b: [p - q for p, q in zip(X[a], X[b])]
    r = lambda a, b: sp.sqrt(dot(d(a, b), d(a, b)))
    L0 = sum(m[a] * dot(V[a], V[a]) for a in range(n)) / 2
    L1 = sum(m[a] * dot(V[a], V[a])**2 for a in range(n)) / 8
    for a, b in itertools.permutations(range(n), 2):
        k = G * m[a] * m[b] / r(a, b)
        na, nb = dot(d(a, b), V[a]), dot(d(a, b), V[b])
        L0 += k / 2
        L1 += k * (R(3, 2) * dot(V[a], V[a]) - R(7, 4) * dot(V[a], V[b]) - na * nb / (4 * r(a, b)**2))
        L1 -= sum(G**2 * m[a] * m[b] * m[c] / (r(a, b) * r(a, c)) for c in range(n) if c != a) / 2
    return G, m, X, V, L0, L1


def equations(n):
    """(Newtonian accelerations, 1PN corrections × c²) from Euler-Lagrange, order by order."""
    G, m, X, V, L0, L1 = lagrangian(n)
    xs, vs = [x for p in X for x in p], [v for p in V for v in p]
    ms = [m[i // 3] for i in range(3 * n)]
    a0 = [sp.diff(L0, x) / k for x, k in zip(xs, ms)]
    a1 = []
    for x, v, k in zip(xs, vs, ms):
        p = sp.diff(L1, v)
        a1.append((sp.diff(L1, x) - sum(sp.diff(p, y) * w for y, w in zip(xs, vs)) - sum(sp.diff(p, w) * acc for w, acc in zip(vs, a0))) / k)
    return G, m, xs, vs, a0, a1, L0, L1


@check("GRA-1", "The two-body terms of the 1PN Lagrangian from a boosted Schwarzschild field", sympy=f"{NB}eih_corrections {NB}energy_1pn")
def metric(t):
    e, G, M = sp.symbols("e G M", positive=True)                         # e = 1/c
    va2, vb2, vab, na, nb, r = sp.symbols("va2 vb2 vab na nb r")
    U = G * M / r
    # a test body in the field of a mass at rest, harmonic coordinates: g_tt = −(1 − 2Ue² + 2U²e⁴), g_ij = 1 + 2Ue²
    L = -sp.sqrt(1 - 2 * U * e**2 + 2 * U**2 * e**4 - (1 + 2 * U * e**2) * va2 * e**2) / e**2
    s = sp.series(L, e, 0, 3).removeO()
    t.zero("test body", s.coeff(e, 2) - (va2**2 / 8 + R(3, 2) * U * va2 - U**2 / 2))
    # the same mass moving at v_b: h = 2U'(2uu + η), U' = GM/r' with r'² = r²(1 + γ²(n·v_b)²e²)
    g2 = 1 / (1 - vb2 * e**2)
    Up = U / sp.sqrt(1 + g2 * nb**2 * e**2)
    h = 2 * Up * e**2 * (2 * g2 * (1 - vab * e**2)**2 - (1 - va2 * e**2))
    k = sp.symbols("k")                                                  # keeps the field to first order
    L = -sp.sqrt(1 - va2 * e**2 - k * h) / e**2
    lin = sp.series(sp.diff(L, k).subs(k, 0), e, 0, 3).removeO().coeff(e, 2)
    # up to d/dt of −½GM(n·v_b), which changes no equation of motion, this is the Lagrangian's pair term
    rate = (vab - vb2 - na * nb + nb**2) / r
    pair = U * (R(3, 2) * (va2 + vb2) - R(7, 2) * vab - na * nb / 2)
    t.zero("moving source", lin - pair + G * M / 2 * rate)


# Points with rational distances, so that the three-body identities can be checked exactly: Heron triangles, turned
TURN = sp.Matrix([[2, -1, 2], [2, 2, -1], [-1, 2, 2]]) / 3


def exact_points(rng, n):
    tri = rng.choice([[(0, 0, 0), (14, 0, 0), (5, 12, 0)], [(0, 0, 0), (21, 0, 0), (6, 8, 0)], [(0, 0, 0), (4, 0, 0), (0, 3, 0)]])
    pts = [list(TURN * sp.Matrix(p)) for p in tri[:n]]
    return [c for p in pts for c in p], [R(rng.randint(-9, 9), rng.randint(1, 7)) for _ in range(3 * n)]


@check("GRA-2", "The 1PN equations and energy from the Lagrangian, three bodies", sympy=f"{NB}eih_corrections {NB}accelerations {NB}energy_1pn {NB}energy")
def eih(t):
    n = 3
    G, m, xs, vs, a0, a1, L0, L1 = equations(n)
    E0 = sum(v * sp.diff(L0, v) for v in vs) - L0
    E1 = sum(v * sp.diff(L1, v) for v in vs) - L1
    rate = sum(sp.diff(E1, x) * v for x, v in zip(xs, vs)) + sum(sp.diff(E1, v) * a for v, a in zip(vs, a0)) + sum(
        sp.diff(E0, v) * a for v, a in zip(vs, a1))
    common, ends = sp.cse([*a1, E1, rate])

    def at(*values):
        """In exact arithmetic, common subexpressions first."""
        d = dict(zip([G, *m, *xs, *vs], values))
        for s, e in common:
            d[s] = e.xreplace(d)
        return [e.xreplace(d) for e in ends]
    for trial in range(3):
        px, pv = exact_points(t.rng, n)
        sub = dict(zip(xs, px)) | dict(zip(vs, pv)) | {G: R(t.rng.randint(1, 9), 4)} | {k: R(t.rng.randint(1, 30), 7) for k in m}
        X = [sp.Matrix(px[3 * i:3 * i + 3]) for i in range(n)]
        V = [sp.Matrix(pv[3 * i:3 * i + 3]) for i in range(n)]
        g, M = sub[G], [sub[k] for k in m]
        r = lambda a, b: sp.sqrt((X[a] - X[b]).dot(X[a] - X[b]))
        nn = lambda a, b: (X[a] - X[b]) / r(a, b)
        got = at(g, *M, *px, *pv)
        for a in range(n):
            # Poisson & Will (2014) eq. 9.127 as the kit's notes write it
            s = sp.zeros(3, 1)
            for b in range(n):
                if b == a:
                    continue
                N, rab = nn(a, b), r(a, b)
                br = -V[a].dot(V[a]) - 2 * V[b].dot(V[b]) + 4 * V[a].dot(V[b]) + R(3, 2) * N.dot(V[b])**2 + 5 * g * M[a] / rab + 4 * g * M[b] / rab
                for c in range(n):
                    if c not in (a, b):
                        br += 4 * g * M[c] / r(a, c) + g * M[c] / r(b, c) - g * M[c] * rab * N.dot(nn(b, c)) / (2 * r(b, c)**2)
                        s -= R(7, 2) * g**2 * M[b] * M[c] * nn(b, c) / (rab * r(b, c)**2)
                s += g * M[b] / rab**2 * (br * N + N.dot(4 * V[a] - 3 * V[b]) * (V[a] - V[b]))
            for k in range(3):
                t.zero(f"a{a}{k}", got[3 * a + k] - s[k])
        # the energy v·∂L/∂v − L, and that the equations keep it: dE/dt has no 1/c² term
        e = sum(R(3, 8) * M[a] * V[a].dot(V[a])**2 for a in range(n))
        for a, b in itertools.permutations(range(n), 2):
            N = nn(a, b)
            e += g * M[a] * M[b] / (2 * r(a, b)) * (3 * V[a].dot(V[a]) - R(7, 2) * V[a].dot(V[b]) - N.dot(V[a]) * N.dot(V[b]) / 2)
            e += sum(g**2 * M[a] * M[b] * M[c] / (2 * r(a, b) * r(a, c)) for c in range(n) if c != a)
        t.zero("energy", got[9] - e)
        t.zero("dE/dt", got[10])


def words(bodies):
    return [float(len(bodies)), *(c for m, x, v in bodies for c in (m, *x, *v))]


def random_bodies(rng, n, v=0.3):
    return [(rng.uniform(0.1, 3), [rng.uniform(-9, 9) for _ in range(3)], [rng.uniform(-v, v) for _ in range(3)]) for _ in range(n)]


@check("GRA-3", "The kit's 1PN accelerations and energy", code=f"{NB}eih_corrections {NB}accelerations {NB}energy_1pn")
def eih_code(t):
    n = 3
    G, m, xs, vs, a0, a1, L0, L1 = equations(n)
    E1 = sum(v * sp.diff(L1, v) for v in vs) - L1
    E0 = sum(v * sp.diff(L0, v) for v in vs) - L0
    f = sp.lambdify([G, *m, *xs, *vs], [*a1, *a0, E0, E1], "mpmath", cse=True)
    rows, args = [], []
    for _ in range(40):
        b = random_bodies(t.rng, n)
        c, g = t.rng.uniform(3, 40), t.rng.uniform(0.2, 2)
        rows.append([c, g, 1.0, 0.0, *words(b)])
        args.append([g, *(q[0] for q in b), *(x for q in b for x in q[1]), *(v for q in b for v in q[2])])
    for row, a, o in zip(rows, args, kitf("eih", rows)):
        w = f(*map(mp.mpf, a))
        c2 = mp.mpf(row[0])**2
        s1, s0 = max(map(abs, w[:9])), max(map(abs, w[9:18]))
        for k in range(9):
            t.near(f"eih {k}", o[k], w[k], 3e-14, s1)
            t.near(f"acceleration {k}", o[9 + k], w[9 + k] + w[k] / c2, 2e-14, s0 + s1 / c2)
        t.near("energy_1pn", o[18], w[18] + w[19] / c2, 2e-14, abs(w[18]) + abs(w[19]) / c2 + 10)


def kepler(m1, m2, a, e, G=1):
    """Relative position and velocity at time t for a bound orbit starting at periapsis along x."""
    mu = mp.mpf(G) * (m1 + m2)
    n = mp.sqrt(mu / a**3)
    def at(t):
        M = mp.fmod(n * t, 2 * mp.pi)
        E = mp.findroot(lambda y: y - e * mp.sin(y) - M, M + e * mp.sin(M)) if M else mp.mpf(0)
        k = 1 - e * mp.cos(E)
        q = mp.sqrt(1 - e * e)
        return [a * (mp.cos(E) - e), a * q * mp.sin(E), mp.mpf(0)], [-a * n * mp.sin(E) / k, a * n * q * mp.cos(E) / k, mp.mpf(0)]
    return at, 2 * mp.pi / n


def pair(m1, m2, a, e, G=1.0):
    at, P = kepler(mp.mpf(m1), mp.mpf(m2), mp.mpf(a), mp.mpf(e), G)
    x, v = at(mp.mpf(0))
    M = m1 + m2
    f = lambda k, u: [float(k * c) for c in u]
    return at, P, [(m1, f(-m2 / M, x), f(-m2 / M, v)), (m2, f(m1 / M, x), f(m1 / M, v))]


@check("GRA-4", "The integrators' order, and what the delayed forces do to an orbit", sympy=f"{NB}step",
       code=f"{NB}step {NB}run {NB}energy {CA}delayed_newtonian")
def integrators(t):
    # Yoshida's weights cancel the third-order error of a symmetric second-order step
    w1 = 1 / (2 - sp.cbrt(2))
    w0 = -sp.cbrt(2) * w1
    t.zero("consistency", sp.simplify(2 * w1 + w0 - 1))
    t.zero("third order", sp.simplify(2 * w1**3 + w0**3))
    at, P, b = pair(1.0, 0.5, 1.0, 0.3)
    T = 2.0
    x, _ = at(mp.mpf(T))
    err = {}
    for scheme, order in ((0.0, 2), (1.0, 4)):
        for n in (100, 200):
            o = kitf("nbody", [[1e9, 1.0, 0.0, 0.0, scheme, T / n, float(n), *words(b)]])[0]
            err[scheme, n] = max(abs(o[7 + k] - o[1 + k] - x[k]) for k in range(3))
        q = mp.log(err[scheme, 100] / err[scheme, 200], 2)
        t.near(f"order of scheme {scheme}", float(q), order, 0.03, 1)
        # with the 1PN terms: three step sizes against each other
        r = [kitf("nbody", [[10.0, 1.0, 1.0, 0.0, scheme, T / n, float(n), *words(b)]])[0][1:13] for n in (100, 200, 400)]
        d = [max(abs(p - q) for p, q in zip(r[i], r[i + 1])) for i in (0, 1)]
        t.near(f"order of scheme {scheme} at 1PN", float(mp.log(d[0] / d[1], 2)), order, 0.1, 1)
        # time reversal
        o = kitf("nbody", [[10.0, 1.0, 1.0, 0.0, scheme, 0.01, 300.0, *words(b)]])[0]
        back = [(q[0], o[1 + 6 * i:4 + 6 * i], o[4 + 6 * i:7 + 6 * i]) for i, q in enumerate(b)]
        o = kitf("nbody", [[10.0, 1.0, 1.0, 0.0, scheme, -0.01, 300.0, *words(back)]])[0]
        for i, q in enumerate(b):
            for k in range(3):
                t.near("time reversal", o[1 + 6 * i + k], mp.mpf(q[1][k]), 2e-12, 1)
    # energy drift per orbit of a circular equal pair, v = 1/2, r = 1: 4πv/c pulled to the retarded place
    v, c, F, r = sp.symbols("v c F r", positive=True)
    t.zero("4πv/c", (2 * F * v**2 / c) * (sp.pi * r / v) / (F * r / 2) - 4 * sp.pi * v / c)
    x_, nu = sp.symbols("x nu", positive=True)                           # x = (MΩ)^(2/3)/c² = (2v/c)², E = −νx/2, P = (32/5)ν²x⁵
    gr = (R(32, 5) * nu**2 * x_**5) * (2 * sp.pi / x_**R(3, 2)) / (nu * x_ / 2)
    ratio = float(gr.subs({nu: R(1, 4), x_: 4}))                     # in units of (v/c)⁵
    b = [(0.5, [-0.5, 0.0, 0.0], [0.0, -0.5, 0.0]), (0.5, [0.5, 0.0, 0.0], [0.0, 0.5, 0.0])]
    P, n = 2 * mp.pi, 400
    for c_ in (500.0, 1000.0):
        o = kitf("nbody", [[c_, 1.0, 0.0, 1.0, 1.0, float(P / n), float(n), *words(b)]])[0]
        got = (o[-1] + 0.125) / 0.125
        t.near(f"retarded pull at v/c = {0.5 / c_}", got, 4 * mp.pi * 0.5 / c_, 0.02)
    o = kitf("nbody", [[10.0, 1.0, 0.0, 2.0, 1.0, float(P / n), float(5 * n), *words(b)]])[0]
    got = -(o[-1] + 0.125) / 0.125 / 5 / 0.05**5
    t.near("extrapolated pull: the notes' 29 (v/c)⁵ per orbit", got, 29, 0.1)
    t.near("which is 22 times less than radiation reaction", ratio / 29, 22, 0.02)


@check("GRA-5", "What an observer sees: retarded time, aberration, Doppler", sympy=f"{VW}seen {VW}state", code=f"{VW}state {VW}retarded {VW}seen")
def view(t):
    # Hermite's cubic: fits position and velocity at both ends, and reproduces every cubic
    s, h, c0, c1, c2, c3, t0 = sp.symbols("s h c0 c1 c2 c3 t0")
    p = lambda x: c0 + c1 * x + c2 * x**2 + c3 * x**3
    dp = lambda x: c1 + 2 * c2 * x + 3 * c3 * x**2
    H = p(t0) * (2 * s**3 - 3 * s**2 + 1) + dp(t0) * h * (s**3 - 2 * s**2 + s) + p(t0 + h) * (3 * s**2 - 2 * s**3) + dp(t0 + h) * h * (s**3 - s**2)
    t.zero("Hermite", H - p(t0 + s * h))
    # Doppler: ν = −k·U with k = (1, −n)
    bo2, bs2, nbo, nbs = sp.symbols("bo2 bs2 nbo nbs")
    go, gs = 1 / sp.sqrt(1 - bo2), 1 / sp.sqrt(1 - bs2)
    t.zero("Doppler", (go * (1 + nbo) / (gs * (1 + nbs)))**2 - (1 - bs2) / (1 - bo2) * (1 + nbo)**2 / (1 + nbs)**2)
    Rg = t.rng
    rows, src = [], []
    for _ in range(40):                                                 # free bodies: every answer has a closed form
        c = Rg.uniform(1, 9)
        b = [(1.0, [Rg.uniform(-3, 3) for _ in range(3)], [Rg.uniform(-0.5, 0.5) * c for _ in range(3)]) for _ in range(2)]
        ob = [Rg.uniform(6, 9), *(Rg.uniform(-3, 3) for _ in range(3))]
        vo = [Rg.uniform(-0.55, 0.55) * c for _ in range(3)]
        rows.append([c, 0.0, 0.0, 0.0, 1.0, 0.25, 40.0, 1.0, *ob, *vo, *words(b)])
        src.append((c, b[1], ob, vo))
    for row, (c, b, ob, vo), o in zip(rows, src, kitf("view", rows)):
        c, T = mp.mpf(c), mp.mpf(ob[0])
        x0, v, xo, vo = ([mp.mpf(q) for q in u] for u in (b[1], b[2], ob[1:], vo))
        # c²(T − t)² = |x_o − x0 − v t|²
        d = [p - q for p, q in zip(xo, x0)]
        A, B, C = c * c - dot(v, v), -(c * c * T - dot(d, v)), c * c * T * T - dot(d, d)
        tr = (-B - mp.sqrt(B * B - A * C)) / A
        xs = [p + q * tr for p, q in zip(x0, v)]
        look(t, o, tr, xs, v, xo, vo, c, 4e-14)
        for k in range(3):
            t.near("state x", o[15 + k], xs[k], 1e-13, 10)
    # a bound pair, steps small enough that the cubic's error is below the tolerance
    at, P, b = pair(1.0, 0.5, 1.0, 0.3)
    rows = []
    for _ in range(12):
        ob = [Rg.uniform(3, 5), *(Rg.uniform(-4, 4) for _ in range(3))]
        rows.append([4.0, 1.0, 0.0, 0.0, 1.0, 0.002, 2500.0, 0.0, *ob, 1.0, -0.5, 0.3, *words(b)])
    for row, o in zip(rows, kitf("view", rows)):
        T, xo, vo = mp.mpf(row[8]), [mp.mpf(q) for q in row[9:12]], [mp.mpf(q) for q in row[12:15]]
        X = lambda s_: [-mp.mpf(1) / 3 * q for q in at(s_)[0]]
        tr = mp.findroot(lambda s_: 4 * (T - s_) - mp.sqrt(sum((p - q)**2 for p, q in zip(xo, X(s_)))), mp.mpf(o[0]))
        look(t, o, tr, X(tr), [-mp.mpf(1) / 3 * q for q in at(tr)[1]], xo, vo, mp.mpf(4), 3e-9)


def look(t, o, tr, xs, vs, xo, vo, c, tol):
    n = [p - q for p, q in zip(xs, xo)]
    r = mp.sqrt(dot(n, n))
    n = [q / r for q in n]
    t.near("retarded time", o[0], tr, tol, 10)
    for k in range(3):
        t.near("emitter", o[1 + k], xs[k], tol, 10)
        t.near("its velocity", o[4 + k], vs[k], 20 * tol, 1 + max(map(abs, vs)))
        t.near("direction", o[7 + k], n[k], 20 * tol, 1)
    # into the observer's frame: boost the photon's k = (1, −n) with the matrix, look back along it
    b = [q / c for q in vo]
    g = 1 / mp.sqrt(1 - dot(b, b))
    k0 = g * (1 + dot(b, n))
    ks = [-n[i] - g * b[i] + (g - 1) * -dot(b, n) * b[i] / dot(b, b) for i in range(3)]
    for k in range(3):
        t.near("aberrated", o[10 + k], -ks[k] / k0, 20 * tol, 1)
    t.near("distance", o[13], r, 2 * tol, 10)
    s = [q / c for q in vs]
    t.near("Doppler", o[14], k0 / ((1 + dot(s, n)) / mp.sqrt(1 - dot(s, s))), 40 * tol)


@check("GRA-6", "A fast binary placed in the global frame", sympy=f"{MV}rest_state {MV}bodies_at", code=f"{MV}rest_state {MV}bodies_at")
def placed(t):
    # along a worldline x'(t') the global time γ(t' + V·x') rises at γ(1 + V·v') > 0, so each crossing is unique
    g, V, xp, tp, vp = sp.symbols("gamma V xp tp vp")
    t.zero("rate", sp.diff(g * (tp + V * (xp + vp * tp)), tp) - g * (1 + V * vp))
    # and the global velocity of the crossing point is the composed one
    t.zero("velocity", sp.simplify((vp + V) / (1 + V * vp) - (g * (vp + V)) / (g * (1 + V * vp))))
    at, P, b = pair(1.0, 0.5, 1.0, 0.0)
    Rg = t.rng
    rows = []
    for _ in range(12):
        n = [Rg.gauss(0, 1) for _ in range(3)]
        s = Rg.uniform(0.1, 0.95) * 20 / mp.sqrt(dot(n, n))
        rows.append([20.0, 1.0, 0.0, 0.0, *(float(q * s) for q in n), Rg.uniform(-2, 2), *(Rg.uniform(-9, 9) for _ in range(3)), 0.004,
                     Rg.uniform(4, 9), *words(b)])
    for row, o in zip(rows, kitf("placed", rows)):
        c, V, t0, x0, T = mp.mpf(20), [mp.mpf(q) / 20 for q in row[4:7]], mp.mpf(row[7]), [mp.mpf(q) for q in row[8:11]], mp.mpf(row[12])
        g = 1 / mp.sqrt(1 - dot(V, V))
        for i, k in ((0, -mp.mpf(1) / 3), (1, mp.mpf(2) / 3)):
            X = lambda s_: [k * q for q in at(s_)[0]]
            s_ = mp.findroot(lambda y: t0 + g * (y + dot(V, X(y)) / c) - T, mp.mpf(o[7 * i]))
            x, v = X(s_), [k * q / c for q in at(s_)[1]]
            t.near("rest time", o[7 * i], s_, 1e-9, 1)
            for j in range(3):
                t.near("x", o[7 * i + 1 + j], x0[j] + x[j] + (g - 1) * dot(x, V) / dot(V, V) * V[j] + g * V[j] * c * s_, 1e-9, 10 + abs(x0[j] + g * V[j] * c * s_))
                t.near("v", o[7 * i + 4 + j], c * (v[j] / g + V[j] * (1 + g / (1 + g) * dot(v, V))) / (1 + dot(v, V)), 1e-9, 20)
