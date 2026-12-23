"""The methods that replaced iterations: light cones on burns in closed form, and close passes on a clock that slows."""
import mpmath as mp
import sympy as sp

from cas import check, kitf, logu
from checks.gravity import equations, pair, words
from checks.kinematics import SE, TR, add, dot, norm, ride

AD = "srkit-gravity/adaptive.rs:"
R = sp.Rational


@check("KIN-8", "A light cone on a burn is one quadratic", sympy=f"{SE}cone_closed_form {SE}cone_crossing {SE}from_proper_velocity {TR}cone_on_piece")
def quadratic(t):
    a, w, y = sp.symbols("alpha w y", positive=True)
    # X(w) = X₀ + (U₀ sinh w + N(cosh w − 1))/α. D is the event from X₀; only products of four-vectors enter
    dd, du, dn, uu, nn, un = sp.symbols("DD DU DN UU NN UN")
    S, C = sp.sinh(w), sp.cosh(w) - 1
    gap = dd - 2 * (du * S + dn * C) / a + (uu * S**2 + nn * C**2 + 2 * un * S * C) / a**2
    P, Q, M = 2 / a**2 + 2 * dn / a, 2 * du / a, dd
    t.zero("(D − path)² = 0 is the kit's equation", sp.expand((gap.subs({uu: -1, nn: 1, un: 0}) - (M - P * C - Q * S)).rewrite(sp.exp)))
    p, q, m = sp.symbols("P Q M", real=True)
    ew = (m - p * ((y + 1 / y) / 2 - 1) - q * (y - 1 / y) / 2) * (-2 * y)
    t.zero("and a quadratic in y = e^w", ew - ((p + q) * y**2 - 2 * (m + p) * y + (p - q)))
    # the kit's frame: U₀ = (γ, u), N = (u·n, n + u (u·n)/(γ + 1)) with n a unit vector in the ship's frame
    u = sp.Matrix(sp.symbols("u1:4", real=True))
    n1, n2 = sp.symbols("n1 n2", real=True)
    n = sp.Matrix([n1, n2, sp.sqrt(1 - n1**2 - n2**2)])
    g = sp.symbols("gamma", positive=True)
    N = n + u * (u.dot(n) / (g + 1))
    on = lambda e: sp.expand(sp.numer(sp.together(sp.expand(e)))).subs(u[2]**2, g**2 - 1 - u[0]**2 - u[1]**2)
    t.zero("U₀·U₀ = −1", sp.expand(u.dot(u) - g**2 + 1).subs(u[2]**2, g**2 - 1 - u[0]**2 - u[1]**2))
    t.zero("U₀·N = 0", sp.rem(sp.numer(sp.together(sp.expand(u.dot(N) - g * u.dot(n)))), u.dot(u) - g**2 + 1, u[2]))
    t.zero("N·N = 1", sp.rem(sp.numer(sp.together(sp.expand(N.dot(N) - u.dot(n)**2 - 1))), u.dot(u) - g**2 + 1, u[2]))
    nt = sp.symbols("nt", real=True)
    t.zero("time from e^w − 1", sp.expand((g * S + nt * C - ((g + nt) * (sp.exp(w) - 1) - (g - nt) * (sp.exp(-w) - 1)) / 2).rewrite(sp.exp)))
    # Two real roots always. From the centre of the hyperbola, in the frame where it is at rest, X(w) = (sinh w, cosh w)/α and
    # the event is (T, X) with Y across: (X − T) y² − αK y + (X + T) = 0, K = X² − T² + Y² + 1/α²
    T, X, Y = sp.symbols("T X Y", real=True)
    K = X**2 - T**2 + Y**2 + 1 / a**2
    null = (X - sp.cosh(w) / a)**2 + Y**2 - (T - sp.sinh(w) / a)**2
    t.zero("from the centre", sp.expand((null * a * sp.exp(w) + (X - T) * sp.exp(2 * w) - a * K * sp.exp(w) + X + T).rewrite(sp.exp)))
    t.zero("its discriminant is a sum of squares", a**2 * K**2 - 4 * (X**2 - T**2) - a**2 * ((X**2 - T**2 + Y**2 - 1 / a**2)**2 + 4 * Y**2 / a**2))
    # inside the wedge (X > |T|) both roots are e^w > 0: one cone each. Outside it their product is negative: one crossing.
    t.zero("product of the roots", sp.simplify(sp.Mul(*sp.solve((X - T) * y**2 - a * K * y + X + T, y)) - (X + T) / (X - T)))

    # a ride's piece in null coordinates along the flight: rapidity φ + αs
    f, s, x, eu, ev, c = sp.symbols("phi s x du dv Y", real=True)
    uu_, vv_ = sp.exp(-f) * (1 - sp.exp(-a * s)) / a, sp.exp(f) * (sp.exp(a * s) - 1) / a
    t.zero("du/ds = e^−(φ + αs)", sp.diff(uu_, s) - sp.exp(-f - a * s))
    t.zero("dv/ds = e^(φ + αs)", sp.diff(vv_, s) - sp.exp(f + a * s))
    z = sp.symbols("z", positive=True)
    A, B, C2 = a * eu * sp.exp(f), a * ev * sp.exp(-f), (a * c)**2
    zs = (eu - sp.exp(-f) * (z / (1 + z)) / a) * (ev - sp.exp(f) * z / a) - c**2
    quad = (A - 1) * z**2 + (A + C2 - (A - 1) * B) * z + C2 - A * B
    t.zero("(du − u)(dv − v) = y²", zs * a**2 * (1 + z) + quad)
    t.zero("which side of the event", (ev - sp.exp(f) * z / a) - sp.exp(f) * (B - z) / a)
    # real roots again: at z = B, where the ship is abreast of the event in v, the quadratic is C(1 + B) ...
    t.zero("sign at z = B", quad.subs(z, B) - C2 * (1 + B))
    t.zero("a coast", (eu - sp.exp(-f) * s) * (ev - sp.exp(f) * s) - c**2 - (s**2 - (eu * sp.exp(f) + ev * sp.exp(-f)) * s + eu * ev - c**2))
    h = sp.sqrt(((eu * sp.exp(f) - ev * sp.exp(-f)) / 2)**2 + c**2)
    half = (eu * sp.exp(f) + ev * sp.exp(-f)) / 2
    t.zero("and its roots", sp.expand((half - h) * (half + h) - eu * ev + c**2))


def null_event(rng, P, sg, lam):
    """An event joined to P = (t, x) by light: sg = −1 before P (P receives it), +1 after."""
    v = [rng.gauss(0, 1) for _ in range(3)]
    k = lam / norm(v)
    return [float(P[0] + sg * lam), *(float(p + k * c) for p, c in zip(P[1], v))]


@check("KIN-9", "The kit's light cones on burns, steered burns, orbits and long rides",
       code=f"{SE}recv {SE}send {SE}cone_closed_form {SE}cone_crossing {SE}polish {TR}light_cone_tau {TR}cone_exact {TR}cone_on_piece srkit-core/roots.rs:newton")
def cones(t):
    mp.mp.dps = 60
    Rg = t.rng
    unit = lambda: (lambda v: [float(q / norm(v)) for q in v])([Rg.gauss(0, 1) for _ in range(3)])
    rows, refs = [], []
    for i in range(700):
        kind = (2, 4, 4, 3, 5)[i % 5]
        al, p0, t0 = logu(Rg, -6, 3), [Rg.uniform(-5, 5) for _ in range(3)], Rg.uniform(-5, 5)
        phi, n = (Rg.uniform(-9, 9) if i % 3 else Rg.uniform(-1, 1)), unit()
        span = Rg.uniform(0.1, 8)                                        # rapidity gained
        x0 = [mp.mpf(q) for q in p0]
        if kind in (2, 4):
            a = mp.mpf(al)
            k = norm(n)
            nn = [mp.mpf(q) / k for q in n]
            if kind == 2:
                u = [mp.sinh(mp.mpf(phi)) * q for q in nn]
                args = [*p0, *n, al, phi]
            else:
                w = unit()
                uf = [float(mp.sinh(mp.mpf(phi)) * q) for q in w]
                u = [mp.mpf(q) for q in uf]
                args = [*p0, *uf, *n, al]
            g = mp.sqrt(1 + dot(u, u))
            nt = dot(u, nn)
            ns = [nn[j] + u[j] * nt / (g + 1) for j in range(3)]
            def at(s, a=a, u=u, g=g, nt=nt, ns=ns, x0=x0, t0=mp.mpf(t0)):
                """(t, x, U) at rapidity gained s."""
                S, C = mp.sinh(s), mp.cosh(s)
                return (t0 + (g * S + nt * (C - 1)) / a, [x0[j] + (u[j] * S + ns[j] * (C - 1)) / a for j in range(3)],
                        [g * C + nt * S] + [u[j] * C + ns[j] * S for j in range(3)])
            # rounding turns the thrust or the start by 1e-16, which moves the ship by that much of each part of its path
            parts = lambda s, a=a, g=g, nt=nt: (g * abs(mp.sinh(s)) + (abs(nt) + 1) * (mp.cosh(s) - 1)) / a
        elif kind == 3:
            parts = lambda s: 0
            b, r_ = 1 - logu(Rg, -9, -0.3), logu(Rg, -2, 2)
            om = float(mp.mpf(b) / r_)
            a0 = Rg.uniform(-3, 3)
            args = [*p0, r_, om, a0]
            span = Rg.uniform(0.5, 12)
            def at(s, r=mp.mpf(r_), om=mp.mpf(om), a0=mp.mpf(a0), x0=x0, t0=mp.mpf(t0)):
                g = 1 / mp.sqrt(1 - (r * om)**2)
                c, d = mp.cos(a0 + s), mp.sin(a0 + s)
                return t0 + s / om, [x0[0] + r * c, x0[1] + r * d, x0[2]], [g, -g * r * om * d, g * r * om * c, mp.mpf(0)]
        else:
            continue
        t1 = float(at(mp.mpf(span))[0])
        s_ = mp.mpf(span) * mp.mpf(Rg.uniform(0.02, 0.98))
        P = at(s_)
        reach = float(abs(P[1][0] - x0[0]) + abs(P[0] - t0)) + 1e-3
        for j, sg in enumerate((-1, 1)):
            e = null_event(Rg, P, sg, mp.mpf(logu(Rg, -4, 4) * reach))
            rows.append([float(kind), t0, t1, *args, *e])
            refs.append((kind, at, s_, e, j, sg, span, parts))
    alone = 0
    for v, (kind, at, s, e, j, sg, span, parts), o in zip(rows, refs, kitf("cone", rows)):
        te, xe = mp.mpf(e[0]), [mp.mpf(q) for q in e[1:]]
        for _ in range(8):                                               # the event was rounded: follow the root
            T, x, U = at(s)
            d = add(x, xe, -1)
            F = T - te + sg * norm(d)
            ds = mp.mpf(10)**-25
            s -= F * ds / ((at(s + ds)[0] + sg * norm(add(at(s + ds)[1], xe, -1)) - te) - F)
        T, x, U = at(s)
        d = add(x, xe, -1)
        t.true("the reference is on the cone", abs(T - te + sg * norm(d)) < mp.mpf(10)**-30 * (1 + abs(T) + norm(d)))
        slope = 1 + sg * dot(U[1:], d) / (U[0] * norm(d))
        size = max([*map(abs, [te, T, *xe, *x]), parts(s)])
        if not 0 < s < span:
            continue
        # one rounding of the event moves the root by eps·size/slope; no method does better
        t.near(f"kind {kind} cone {j}{v}", o[j], T, 1.2e-15 / float(slope), size)
        if kind != 3:
            good = mp.isfinite(o[2 + j]) and abs(o[2 + j] - T) <= 1e-13 / slope * size
            alone += not good
    # the closed form alone, without the Newton step that follows it: rounding spoils it only for some fast starts
    t.true(f"closed form alone ({alone} off)", alone < 0.1 * sum(r[0] != 3 for r in refs))

    rows = []
    for i in range(700):
        far = i % 2
        d, a = (logu(Rg, 0, 5) if far else Rg.uniform(0.01, 30)), Rg.choice([1.03, logu(Rg, -2, 2)])
        v = [d, a, Rg.choice([0.0, 0.0, Rg.uniform(1.01, 9), logu(Rg, 1, 4)]), float(Rg.randint(0, 5)), float(Rg.randint(0, 1))]
        end = mp.mpf(kitf("trip", [[*v, 0.0, 0.0, 1.0]])[0][6])
        tau = end * mp.mpf(Rg.uniform(-0.1, 1.1))
        T, x, _ = ride(v, tau)
        lam, th = mp.mpf(logu(Rg, -4, 1) * d), mp.mpf(Rg.uniform(-3.1, 3.1))
        rows.append([*v, float(T + Rg.choice([-1, 1]) * lam), float(x + lam * mp.cos(th)), abs(float(lam * mp.sin(th)))])
    for v, o in zip(rows, kitf("trip", rows)):
        te, along, across = map(mp.mpf, v[5:])
        for i, sg in ((0, -1), (3, 1)):
            tau = mp.mpf(o[i])
            Tm, xm, vm = ride(v, tau)
            r = mp.sqrt((xm - along)**2 + across**2)
            f = Tm - te + sg * r
            g = 1 / mp.sqrt(1 - vm * vm)
            slope = g * (1 + sg * vm * (xm - along) / r)
            size = max(map(abs, (te, along, across, Tm)))
            t.near(f"ride's cone {i}{v}", f / slope, mp.mpf(0), 1.5e-15, size / slope + abs(tau) + 1)


# ---- close passes ----

def leap(x, v, B, h):
    """One step of the kit's leapfrog for a relative orbit with G M = 1: drift, kick, drift, on the clock dt = ds/U."""
    d1 = h / 2 / (dot(v, v) / 2 + B)
    x = add(x, v, d1)
    v = add(v, x, -h / dot(x, x))                                        # δ = h |x|, acceleration −x/|x|³
    d2 = h / 2 / (dot(v, v) / 2 + B)
    return add(x, v, d2), v, d1 + d2


@check("GRA-7", "Close passes: the slowed clock, the exact two-body orbit, and the extrapolation", sympy=f"{AD}leap {AD}field {AD}advance {AD}kinetic {AD}pace")
def slowed(t):
    # exact fractions of polynomials in the start's velocity (a, b) and the step h; units with G M = 1 and |x| = 1 there
    F, a, b, h = sp.field("a b h", sp.QQ)
    is_zero = lambda name, e: t.zero(name, 0 if e == 0 else e.as_expr())
    x, v = [F(1), F(0)], [a, b]
    B = 1 - dot(v, v) / 2                                                # binding energy: then T + B = U = 1/|x| at the start
    X, V, T = leap(x, v, B, h)
    U = dot(V, V) / 2 + B
    L = b
    is_zero("angular momentum", X[0] * V[1] - X[1] * V[0] - L)
    is_zero("energy: |x| (T + B) = 1 after the step", dot(X, X) * U**2 - 1)
    # the vector along periapsis, v × L − x/|x|, with 1/|x| = T + B: the same ellipse, turned by nothing
    is_zero("periapsis, x", V[1] * L - X[0] * U - (b * L - 1))
    is_zero("periapsis, y", -V[0] * L - X[1] * U - (-a * L))
    # so every point is on the exact orbit, at any step h and any eccentricity. Only the time is off, by O(h³):
    true = [x[k] + v[k] * T - x[k] * T**2 / 2 + (3 * x[k] * a - v[k]) * T**3 / 6 for k in range(2)]
    late = []
    for k in range(2):
        gap = X[k] - true[k]
        num, den = sp.Poly(gap.numer.as_expr(), sp.Symbol("h")), sp.Poly(gap.denom.as_expr(), sp.Symbol("h"))
        t.true("the step is not singular", den.coeff_monomial(1) != 0)
        for j in range(3):
            t.zero(f"place at that time, h^{j}", num.coeff_monomial(sp.Symbol("h")**j))
        late.append(num.coeff_monomial(sp.Symbol("h")**3) / den.coeff_monomial(1))
    t.zero("the h³ error is along the motion", sp.cancel(late[0] * sp.Symbol("b") - late[1] * sp.Symbol("a")))
    Y, W, T2 = leap(X, V, B, -h)
    for p, q in zip([*Y, *W, T2], [*x, *v, -T]):
        is_zero("reversible", p - q)

    # the numbers carried beside: dB/dt = −Σ m v·a₁ and dW/dt = Σ v·∇Ω, for three bodies, one massless
    G = sp.symbols("G", positive=True)
    ms = [*sp.symbols("m1 m2", positive=True), sp.Integer(0)]
    tt = sp.symbols("t")
    xs = [sp.Matrix([sp.Function(f"x{i}{k}")(tt) for k in range(3)]) for i in range(3)]
    gap = lambda i, j: sp.sqrt((xs[j] - xs[i]).dot(xs[j] - xs[i]))
    grav = [sum((G * ms[j] * (xs[j] - xs[i]) / gap(i, j)**3 for j in range(3) if j != i), sp.zeros(3, 1)) for i in range(3)]
    U_ = G * ms[0] * ms[1] / gap(0, 1)
    extra = [sp.Matrix(sp.symbols(f"p{i}_1:4")) for i in range(3)]
    vel = [q.diff(tt) for q in xs]
    dT = sum(ms[i] * vel[i].dot(grav[i] + extra[i]) for i in range(3))
    t.zero("dB/dt, B = U − T", sp.simplify(sp.expand(U_.diff(tt) - dT + sum(ms[i] * vel[i].dot(extra[i]) for i in range(3)))))
    Om = sum(G * (ms[i] + ms[2]) / gap(i, 2) for i in (0, 1))
    grad = [sum((G * (ms[i] + ms[j]) * (xs[j] - xs[i]) / gap(i, j)**3 for j in range(3) if {i, j} in ({0, 2}, {1, 2})), sp.zeros(3, 1)) for i in range(3)]
    t.zero("dW/dt", sp.simplify(sp.expand(Om.diff(tt) - sum(vel[i].dot(grad[i]) for i in range(3)))))

    # extrapolation: if n substeps give c₀ + c₁/n² + ... , row k of the table is free of the first k terms
    K = 5
    c = sp.symbols(f"c0:{K + 1}")
    n = lambda k: 2 * (k + 1)
    val = lambda k: sum(c[i] / sp.Integer(n(k))**(2 * i) for i in range(K + 1))
    table = []
    for k in range(K + 1):
        row = val(k)
        for j in range(len(table)):
            q = R(n(k), n(k - 1 - j))
            row, table[j] = row + (row - table[j]) / (q**2 - 1), row
        table.append(row)
        for i in range(k + 1):
            t.zero(f"row {k} holds c{i} right", sp.expand(row).coeff(c[i]) - (1 if i == 0 else 0))


def reference(f, y, T, tol):
    """y after time T of y' = f(y): Gragg's midpoint rule extrapolated to order 24, in mpmath, on a plain clock."""
    ns = [2 * k for k in range(1, 13)]
    done, H = mp.mpf(0), T / 16
    F0 = f(y)
    while done < T:
        H = min(H, T - done)
        table, err = [], None
        for k, n in enumerate(ns):
            h = H / n
            p, q = y, [a + h * b for a, b in zip(y, F0)]
            for _ in range(n - 1):
                g = f(q)
                p, q = q, [a + 2 * h * b for a, b in zip(p, g)]
            g = f(q)
            row = [(a + b + h * c) / 2 for a, b, c in zip(p, q, g)]
            for j in range(len(table)):
                w = 1 / ((mp.mpf(n) / ns[k - 1 - j])**2 - 1)
                nxt = [a + (a - b) * w for a, b in zip(row, table[j])]
                table[j], row = row, nxt
            table.append(row)
            if k > 5:
                err = max(abs(a - b) for a, b in zip(table[k], table[k - 1]))
                if err < tol:
                    break
        if err < tol:
            y, done = row, done + H
            F0 = f(y)
            H *= 2 if k < 9 else (1.3 if k < 11 else 1)
        else:
            H /= 3
    return y


def flat(o, n):
    return [c for i in range(n) for c in o[1 + 6 * i:4 + 6 * i]], [c for i in range(n) for c in o[4 + 6 * i:7 + 6 * i]]


@check("GRA-8", "The kit's close passes against the exact two-body orbit", code=f"{AD}advance {AD}leap {AD}field {AD}scales {AD}size {AD}kinetic {AD}pace")
def passes(t):
    mp.mp.dps = 50
    Rg = t.rng
    worst = 0
    for i in range(60):
        m1, m2, a = logu(Rg, -1, 1), logu(Rg, -3, 1), logu(Rg, -1, 1)
        e = [Rg.uniform(0, 0.9), 1 - logu(Rg, -6, -1)][i % 2]
        at, P, b = pair(m1, m2, a, e)
        # the pair is built at periapsis in f64; take the orbit those floats are really on
        rel = lambda k, j: mp.mpf(b[1][k][j]) - mp.mpf(b[0][k][j])
        x, v = [rel(1, j) for j in range(3)], [rel(2, j) for j in range(3)]
        turns = Rg.uniform(0.05, 3.4)
        T = float(P * turns)
        want = two_body(mp.mpf(m1) + mp.mpf(m2), x, v, mp.mpf(T))
        # what the start's own last digit is worth by then: the orbit from a speed one part in 2^53 greater
        nudge = norm(add(two_body(mp.mpf(m1) + mp.mpf(m2), x, [c * (1 + mp.mpf(2)**-53) for c in v], mp.mpf(T))[0], want[0], -1))
        for back in (1, -1):
            o = kitf("advance", [[1e9, 1.0, 0.0, 0.0, back * T, 1e-13, *words(b if back == 1 else [(m, x_, [-c for c in v_]) for m, x_, v_ in b])]])[0]
            X, V = flat(o, 2)
            err = norm([X[3 + j] - X[j] - want[0][j] for j in range(3)])
            worst = max(worst, float(err / nudge)) if e > 0.99 else worst
            t.near(f"place, e = {e}, {turns:.2f} turns", err, mp.mpf(0), 1, 8 * nudge + mp.mpf("1e-12") * a)
            t.true("exactly dt", o[0] == back * T)
    t.note(f"e up to 1 − 1e-6, up to 3.4 turns: for e > 0.99 at most {worst:.1f} times what the last digit of the starting speed does")
    # an open orbit, and a head-on fall through the collision
    for i in range(20):
        m = Rg.uniform(0.5, 3)
        x, v = [Rg.uniform(5, 20), Rg.uniform(-0.1, 0.1), 0.0], [-Rg.uniform(1, 3), 0.0, 0.0]
        b = [(m, [0.0] * 3, [0.0] * 3), (0.25, x, v)]
        T = 2 * x[0] / -v[0]
        o = kitf("advance", [[1e9, 1.0, 0.0, 0.0, T, 1e-13, *words(b)]])[0]
        X, V = flat(o, 2)
        want = two_body(mp.mpf(m) + mp.mpf(0.25), [mp.mpf(c) for c in x], [mp.mpf(c) for c in v], mp.mpf(T))
        for j in range(3):
            t.near(f"flyby {b}", X[3 + j] - X[j], want[0][j], 1e-11, norm(want[0]) + norm(want[1]) * T)
    for i in range(10):
        m, x0 = Rg.uniform(0.5, 3), Rg.uniform(1, 4)
        mu, a = mp.mpf(m) + 1, mp.mpf(x0) / 2
        P = 2 * mp.pi * mp.sqrt(a**3 / mu)
        T = float(P * Rg.uniform(0.1, 1.9))
        o = kitf("advance", [[1e9, 1.0, 0.0, 0.0, T, 1e-13, *words([(m, [0.0] * 3, [0.0] * 3), (1.0, [x0, 0.0, 0.0], [0.0] * 3)])]])
        X, V = flat(o[0], 2)
        # from rest at x₀: x = a(1 + cos η), t = √(a³/μ)(η + sin η), and it comes back out the same way
        k = mp.mpf(T) / P
        k = min(k % 1, 1 - k % 1) * 2 * mp.pi
        lo, hi = mp.mpf(0), mp.pi
        for _ in range(170):
            c = (lo + hi) / 2
            lo, hi = (c, hi) if c + mp.sin(c) < k else (lo, c)
        t.near(f"head on, {T / float(P):.2f} falls", X[3] - X[0], a * (1 + mp.cos(lo)), 1e-11, a)


def two_body(mu, x, v, T):
    """The relative orbit after time T by the universal variable: any conic, from the state itself."""
    r0, vr = norm(x), dot(x, v)
    al = 2 / r0 - dot(v, v) / mu
    def cs(z):
        if abs(z) < mp.mpf("1e-3"):
            return mp.nsum(lambda k: (-z)**k / mp.factorial(2 * k + 2), [0, 25], method="d"), mp.nsum(lambda k: (-z)**k / mp.factorial(2 * k + 3), [0, 25], method="d")
        q = mp.sqrt(z) if z > 0 else mp.sqrt(-z)
        return ((1 - mp.cos(q)) / z, (q - mp.sin(q)) / q**3) if z > 0 else ((mp.cosh(q) - 1) / -z, (mp.sinh(q) - q) / q**3)
    k = mp.sqrt(mu)
    def F(c):
        C, S = cs(al * c * c)
        return vr / k * c * c * C + (1 - al * r0) * c**3 * S + r0 * c - k * T
    lo, hi = mp.mpf(0), k * T / r0 + 1
    while F(hi) < 0:
        hi *= 2
    for _ in range(190):
        c = (lo + hi) / 2
        lo, hi = (c, hi) if F(c) < 0 else (lo, c)
    c = lo
    C, S = cs(al * c * c)
    f, g = 1 - c * c / r0 * C, T - c**3 / k * S
    X = [f * p + g * q for p, q in zip(x, v)]
    r = norm(X)
    fd, gd = k / (r * r0) * c * (al * c * c * S - 1), 1 - c * c / r * C
    return X, [fd * p + gd * q for p, q in zip(x, v)]


@check("GRA-9", "The kit's 1PN close passes against the Einstein-Infeld-Hoffmann equations", code=f"{AD}advance {AD}leap {AD}post_newtonian {AD}field")
def pn_passes(t):
    mp.mp.dps = 24
    Rg = t.rng
    worst = 0
    for n, runs in ((2, 8), (3, 3)):
        G, m, xs, vs, a0, a1, L0, L1 = equations(n)
        f = sp.lambdify([G, *m, *xs, *vs], [*a0, *a1], "mpmath", cse=True)
        for i in range(runs):
            c_ = Rg.choice([10.0, 20.0, 60.0])
            e = [0.3, 0.7, 0.9, 0.97][i % 4]
            at, P, b = pair(Rg.uniform(0.5, 2), Rg.uniform(0.1, 1), 1.0 if c_ > 10 else 2.0, e)
            T = float(P * Rg.uniform(0.6, 1.3))
            if n == 3:
                b = b + [(0.0 if i == 1 else 0.3, [Rg.uniform(1.5, 3), Rg.uniform(-3, -1.5), 1.0], [-0.5, 0.6, -0.2])]
            ms = [mp.mpf(q[0]) for q in b]
            # a massless body: its equation is the limit, which the Lagrangian divided by its mass cannot give at 0
            ms = [q if q else mp.mpf(10)**-28 for q in ms]
            k = 1 / mp.mpf(c_)**2
            def rhs(y):
                w = f(mp.mpf(1), *ms, *y)
                return [*y[3 * n:], *(p + q * k for p, q in zip(w[:3 * n], w[3 * n:]))]
            y = [mp.mpf(q) for p in b for q in p[1]] + [mp.mpf(q) for p in b for q in p[2]]
            want = reference(rhs, y, mp.mpf(T), mp.mpf(10)**-15)
            o = kitf("advance", [[c_, 1.0, 1.0, 0.0, T, 1e-13, *words(b)]])[0]
            X, V = flat(o, n)
            top = max(1, float(max(map(abs, want[3 * n:]))))
            for j in range(3 * n):
                worst = max(worst, float(abs(X[j] - want[j])))
                t.near(f"{n} bodies, e = {e}, c = {c_}, place", X[j], want[j], 2e-11, 1 + top * T)
                t.near(f"{n} bodies, e = {e}, c = {c_}, velocity", V[j], want[3 * n + j], 2e-10, top)
    t.note(f"1PN runs with e up to 0.97: place to {worst:.0e}")
