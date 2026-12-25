"""Uncertainty, unit systems: the moments of a normal distribution by integration, the series rules, the base units solved for."""
import itertools

import mpmath as mp
import sympy as sp

from cas import check, kitf, logu

JET, SMP, SYS = "srkit-uncertain/jet.rs:", "srkit-uncertain/sample.rs:", "srkit-core/systems.rs:"
Q = sp.Rational


def expect(e, xi):
    """The mean of a polynomial in independent standard normal numbers, each integrated against its density."""
    for x in xi:
        e = sp.integrate(sp.expand(e * sp.exp(-x**2 / 2) / sp.sqrt(2 * sp.pi)), (x, -sp.oo, sp.oo))
    return sp.simplify(e)


@check("UNC-1", "Moments of a second-order series in normal sources",
       sympy=f"{JET}bias {JET}mean {JET}covariance {JET}sigma {JET}sigma_second_order {JET}nonlinearity {SMP}through")
def moments(t):
    xi = sp.symbols("xi1 xi2", real=True)
    X = sp.Matrix(xi)
    def series(n):
        v, a, b, p, q, r = sp.symbols(f"v{n} a{n} b{n} p{n} q{n} r{n}", real=True)
        d, H = sp.Matrix([a, b]), sp.Matrix([[p, q], [q, r]])
        return v, d, H, sp.expand(v + (d.T * X)[0] + (X.T * H * X)[0] / 2)
    v, d, H, f = series("f")
    w, e, K, g = series("g")
    mf, mg = expect(f, xi), expect(g, xi)
    t.zero("mean = v + ½ tr H", mf - v - H.trace() / 2)
    t.zero("covariance = d·d′ + ½ tr HH′", expect(f * g, xi) - mf * mg - (d.T * e)[0] - (H * K).trace() / 2)
    # what `through` reports of the third and fourth order: their own spread, with every kind of coefficient it measures
    z = sp.symbols("xi1:4", real=True)
    T = {k: sp.Symbol("t%d%d%d" % k, real=True) for k in itertools.combinations_with_replacement(range(3), 3)}
    U = {k: sp.Symbol("u%d%d%d%d" % k, real=True) if k[0] == k[1] and k[2] == k[3] else sp.Integer(0)
         for k in itertools.combinations_with_replacement(range(3), 4)}
    full = lambda S, n: {k: S[tuple(sorted(k))] for k in itertools.product(range(3), repeat=n)}
    T3, U4 = full(T, 3), full(U, 4)
    third = sum(c * z[i] * z[j] * z[k] for (i, j, k), c in T3.items()) / 6
    fourth = sum(c * z[i] * z[j] * z[k] * z[l] for (i, j, k, l), c in U4.items()) / 24
    moment = lambda m: sp.prod(sp.factorial2(p - 1) if p % 2 == 0 else 0 for p in m)     # checked by integration here:
    for p in range(9):
        t.zero(f"moment {p} of a standard normal number", expect(xi[0]**p, xi[:1]) - moment((p,)))
    mean = lambda e: sum(c * moment(m) for m, c in sp.Poly(sp.expand(e), *z).terms())
    r3 = range(3)
    t.zero("the third order's variance, T:T/6 + |t|²/4", mean(third**2) - mean(third)**2 - sum(c**2 for c in T3.values()) / 6
           - sum(sum(T3[i, j, j] for j in r3)**2 for i in r3) / 4)
    t.zero("the fourth order's variance, U::U/24 + |u|²/8", mean(fourth**2) - mean(fourth)**2 - sum(c**2 for c in U4.values()) / 24
           - sum(sum(U4[i, i, j, j] for j in r3)**2 for i in r3) / 8)
    t.zero("they are uncorrelated", mean(third * fourth) - mean(third) * mean(fourth))
    # and the differences that measure the mixed ones, exact on every polynomial of fourth order with these terms
    g, w = sp.symbols("g1:4", real=True), sp.symbols("h11 h12 h13 h22 h23 h33", real=True)
    poly = sum(a * b for a, b in zip(g, z)) + third + fourth + sum(
        c * z[i] * z[j] / (2 if i == j else 1) for c, (i, j) in zip(w, itertools.combinations_with_replacement(r3, 2)))
    at = lambda *p: sp.expand(poly.subs(dict(zip(z, p)), simultaneous=True))
    odd = [at(*(int(i == k) for i in r3)) - at(*(-int(i == k) for i in r3)) for k in r3]
    even = [at(*(int(i == k) for i in r3)) + at(*(-int(i == k) for i in r3)) for k in r3]
    pp, pm, mp_, mm = at(1, 1, 0), at(1, -1, 0), at(-1, 1, 0), at(-1, -1, 0)
    t.zero("∂³/∂ξ₁∂ξ₂²", ((pp - mp_) + (pm - mm)) / 2 - odd[0] - T[0, 1, 1])
    t.zero("∂⁴/∂ξ₁²∂ξ₂²", pp + pm + mp_ + mm - 2 * (even[0] + even[1]) - U[0, 0, 1, 1])
    t.zero("∂⁴/∂ξ₁⁴", at(2, 0, 0) + at(-2, 0, 0) - 4 * even[0] - U[0, 0, 0, 0])
    pairs = sum(T3[i, j, j] for i in r3 for j in r3 if i != j)
    t.zero("∂³/∂ξ₁∂ξ₂∂ξ₃", (at(1, 1, 1) - at(-1, -1, -1) - sum(odd) - pairs) / 2 - T[0, 1, 2])
    # LIMIT = 0.1: what it lets through for one source
    q = sp.symbols("q", positive=True)                                   # q = h/(√2 d)
    t.zero("σ grows by √(1 + q²)", sp.sqrt(1 + (sp.sqrt(2) * q)**2 / 2) - sp.sqrt(1 + q**2))
    # a square root's flag: q = σ/(√8 x)
    x, s = sp.symbols("x s", positive=True)
    root = sp.sqrt(x)
    t.zero("the flag of √x", sp.simplify(-sp.diff(root, x, 2) * s**2 / sp.sqrt(2) / (sp.diff(root, x) * s) - s / (sp.sqrt(8) * x)))


@check("UNC-2", "Eight formulas with two correlated inputs: SymPy's derivatives against the kit's two routes",
       sympy=f"{JET}map {SMP}through",
       code=" ".join(JET + f for f in "correlated map sigma covariance correlation bias mean sigma_second_order nonlinearity recip sqrt cbrt "
                     "exp exp_m1 ln ln_1p sin cos tan asin acos atan atan2 sinh cosh tanh asinh acosh atanh powi powf".split()) + f" {SMP}through")
def rules(t):
    x, y = sp.symbols("x y", positive=True)
    forms = [x * y - x / y + 2 / (3 - x * y),
             (sp.tanh(x) + 1 / sp.sinh(y)) * sp.cosh(x / y),
             sp.sqrt(x**2 + y) * sp.log(x * y) - sp.cbrt(x + y),
             sp.exp(sp.sin(x) * sp.cos(y)) + sp.tan(x / 5),
             sp.asin(3 * x / 10) - sp.acos(3 * y / 10) * sp.atan(x * y),
             sp.asinh(x - y) + sp.acosh(1 + x * y) * sp.atanh((x + y) / 5),
             (sp.exp(x / 10) - 1) * sp.log(1 + y**2) + y**Q(5, 2) / x**3,
             sp.atan2(y, -x) + sp.atan2(x**2, -y / 10) * x**4]
    rows, want = [], []
    for i, f in enumerate(forms):
        fns = [sp.lambdify((x, y), g, "mpmath") for g in
               (f, sp.diff(f, x), sp.diff(f, y), sp.diff(f, x, 2), sp.diff(f, x, y), sp.diff(f, y, 2))]
        for _ in range(25):
            a, b = t.rng.uniform(0.4, 1.6), t.rng.uniform(0.4, 1.6)
            s1, s2, rho = 1e-3 * a, 2e-3 * b, t.rng.uniform(-0.95, 0.95)
            cov = (s1 * s1, rho * s1 * s2, s2 * s2)
            rows.append((float(i), a, b, *cov))
            v, fx, fy, fxx, fxy, fyy = (g(mp.mpf(a), mp.mpf(b)) for g in fns)
            J, H = mp.matrix([[fx, fy]]), mp.matrix([[fxx, fxy], [fxy, fyy]])
            S = mp.matrix([[cov[0], cov[1]], [cov[1], cov[2]]])
            L = mp.cholesky(S)
            want.append((v, J * L, L.T * H * L, J * S, S, (J * S * J.T)[0], H * S))
    size = lambda M: mp.sqrt(sum(m**2 for m in M))
    for row, (v, d, h, JS, S, var, HS), got in zip(rows, want, kitf("uncertain", rows)):
        name = f"formula {row[0]:.0f} at {row[1]:.3f}, {row[2]:.3f}"
        ref = [d[0], d[1], h[0, 0], h[0, 1], h[1, 1]]
        for route, tol_d, tol_h in ((got[:6], 1e-12, 1e-11), (got[6:12], 1e-7, 1e-4)):
            t.near(name, route[0], v, 1e-13, scale=max(abs(v), 1))
            for k in range(5):
                t.near(name, route[1 + k], ref[k], tol_d if k < 2 else tol_h, scale=size(d) if k < 2 else size(h))
        tr, tr2 = HS[0, 0] + HS[1, 1], (HS * HS)[0, 0] + (HS * HS)[1, 1]     # tr HΣ and tr (HΣ)², which need no L
        sig = mp.sqrt(var)
        for k, (g, w_, s) in enumerate(((got[12], sig, sig), (got[13], v + tr / 2, max(abs(v), 1)),
                                        (got[14], mp.sqrt(var + tr2 / 2), sig), (got[15], mp.sqrt(tr2 / 2) / sig, None),
                                        (got[16], JS[0], sig * mp.sqrt(S[0, 0])), (got[17], JS[1] / (sig * mp.sqrt(S[1, 1])), 1))):
            t.near(f"{name}, moment {k}", g, w_, 1e-11, scale=s)


@check("UNI-1", "Unit systems from their definition: the base units solved for, not quoted",
       sympy=" ".join(SYS + f for f in "geometrised energy planck reduced_planck light unit power_of_g power_of_epsilon0".split()),
       code=" ".join(SYS + f for f in "geometrised energy planck reduced_planck light unit power_of_g power_of_epsilon0".split()))
def systems(t):
    # a constant X of dimension d is 1 when Σ dᵢ ln(base unit i) = ln X: five linear equations for five base units
    c, G, hb, k, eps = sp.symbols("lnc lnG lnh lnk lne")
    kap, free = sp.symbols("lnkappa lnfree")
    dims = {c: (0, 1, -1, 0, 0), G: (-1, 3, -2, 0, 0), hb: (1, 2, -1, 0, 0), k: (1, 2, -2, -1, 0)}
    charge = ((-1, -3, 2, 0, 2), kap + eps)
    kg, m, s, K, C = sp.symbols("M L T Th Q")
    base = (kg, m, s, K, C)
    lin = lambda d, value: sum(n * b for n, b in zip(d, base)) - value
    ones = lambda *cs: [lin(dims[x], x) for x in cs]
    defs = [ones(c) + [s - free, kg, K, C],                                                       # c = 1, a time; kg, K, C stay
            ones(c, G, k) + [m - free, lin(*charge)],
            ones(c, hb, k) + [lin((1, 2, -2, 0, 0), free), lin(*charge)],
            ones(c, G, hb, k) + [lin(*charge)]]
    sols = [sp.solve(d, base, dict=True)[0] for d in defs]
    sols.append({b: e.subs(G, G + sp.log(8 * sp.pi)) for b, e in sols[3].items()})
    # the forms the documentation quotes
    for i, quoted in ((1, (free + 2 * c - G, free, free - c, free + 4 * c - G - k)),
                      (2, (free - 2 * c, hb + c - free, hb - free, free - k)),
                      (3, ((hb + c - G) / 2, (hb + G - 3 * c) / 2, (hb + G - 5 * c) / 2, (hb + 5 * c - G) / 2 - k))):
        for b, e in zip(base, quoted):
            t.zero(f"system {i}, {b}", sols[i][b] - e)
    # the metric's charge length: Q² G/4πε₀c⁴ (Gaussian, κ = 4π)
    t.zero("a charge as a length", (sp.log(1) - sols[1][C]).subs(free, 0) - (G - kap - eps) / 2 + 2 * c)
    val = {c: mp.mpf(299792458), G: mp.mpf("6.6743e-11"), hb: mp.mpf("6.62607015e-34") / (2 * mp.pi),
           k: mp.mpf("1.380649e-23"), eps: mp.mpf("8.8541878128e-12")}
    named = [(1, 0, 0, 0, 0), (0, 1, 0, 0, 0), (0, 0, 1, 0, 0), (0, 0, 0, 1, 0), (0, 0, 0, 0, 1), (1, 2, -2, 0, 0), (0, 3, -2, 0, 0),
             (1, -1, -2, 0, 0), (0, 2, 0, 0, 0), (1, 2, -3, 0, 0), (-1, -3, 2, 0, 2)]
    rows, want = [], []
    for i, q, n in itertools.product(range(5), (0, 1), range(24)):
        d = named[n] if n < len(named) else tuple(t.rng.randint(-2, 2) for _ in range(5))
        size = logu(t.rng, -12, 12)
        e = sp.expand(sum(a * sols[i][b] for a, b in zip(d, base)))
        num = {**val, kap: (4 * mp.pi, mp.mpf(1))[q], free: mp.mpf(size)}
        rows.append((float(i), size, float(q), *map(float, d)))
        extra = sp.expand(e - sum(e.coeff(x) * x for x in num))           # the ln 8π of the reduced system
        want.append((mp.exp(sum(mp.mpf(sp.Rational(e.coeff(x)).p) / sp.Rational(e.coeff(x)).q * mp.log(v) for x, v in num.items())
                            + mp.mpf(sp.N(extra, 40))), e.coeff(G), e.coeff(eps)))
    for row, w_, got in zip(rows, want, kitf("unit", rows)):
        t.near(f"system {row[0]:.0f}, charge {row[2]:.0f}, {row[3:]}", got[0], w_[0], 1e-14)
        t.true(f"powers of G and ε₀ in {row}: {got[1:]}, not {w_[1:]}", got[1] == float(w_[1]) and got[2] == float(w_[2]))
