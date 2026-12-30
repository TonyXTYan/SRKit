"""The Lean definitions and formulas of `lean/SRKitChecks`, written out in Python by hand, for `compare.py`.

Each function has the name of its Lean definition, or of the theorem whose formula it is, and the file that it is in stands
above it. Integers are exact; the rest runs in mpmath at the precision set there. Vectors are lists. If a definition changes in
one place, change it in the other.
"""
from mpmath import (acos, asin, asinh, atan, cos, cosh, exp, expm1, inf, log, mpc, mpf, nsum, pi, quad, sin, sinh, sqrt, tan,  # noqa: F401
                    tanh)

half = mpf(1) / 2


def dot(a, b): return sum(x * y for x, y in zip(a, b))
def add(a, b): return [x + y for x, y in zip(a, b)]
def sub(a, b): return [x - y for x, y in zip(a, b)]
def mul(k, a): return [k * x for x in a]
def norm(a): return sqrt(dot(a, a))
def cross(a, b): return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def direction(w):
    """Length and unit vector, as the kit takes a rapidity vector apart."""
    p = norm(w)
    return p, mul(1 / p, w)


# ---- ExactClock (whole numbers)

def normSq(x, y, z): return abs(x) * abs(x) + abs(y) * abs(y) + abs(z) * abs(z)
def l1(x, y, z): return abs(x) + abs(y) + abs(z)


def compareClock(speed, rate, dt, x, y, z):
    if dt * speed <= l1(x, y, z) * rate:
        a, b = dt * speed * (dt * speed), normSq(x, y, z) * rate * rate
        return (a > b) - (a < b)
    return 1


def arrived(speed, rate, dt, x, y, z): return compareClock(speed, rate, dt, x, y, z) != -1


def newtonLoop(v, x):
    while (x + v // x) // 2 < x:
        x = (x + v // x) // 2
    return x


def isqrtCeil(v):
    if v == 0:
        return 0
    x = newtonLoop(v, 2 ** ((v.bit_length() + 1) // 2))
    return x if x * x == v else x + 1


def divCeil(a, b): return (a + b - 1) // b
def lightTicks(speed, rate, x, y, z): return divCeil(isqrtCeil(normSq(x, y, z) * rate * rate), speed)
def lightTravelMillis(d): return d // 299792458 * 1000 + divCeil(d % 299792458 * 1000, 299792458)


def settle(p, e, est, guard):
    t = max(est, e)
    if p(t):
        for _ in range(guard):
            if t == e or not p(t - 1):
                return t
            t -= 1
    else:
        for _ in range(guard):
            t += 1
            if p(t):
                return t
    return None


# ---- Boost; an event is (t, [x, y, z])

def gam(w): return sqrt(1 + dot(w, w))
def mink(p, q): return p[0] * q[0] - dot(p[1], q[1])


def boostEvent(w, p):
    s, g = dot(w, p[1]), gam(w)
    return g * p[0] - s, add(p[1], mul(s / (g + 1) - p[0], w))


def boostVel(b, g, p):
    s = dot(b, p[1])
    return g * (p[0] - s), add(p[1], mul(g / (1 + 1 / g) * s - g * p[0], b))


def boostRapidity(phi, n, p):
    par = dot(n, p[1])
    minus, plus = (p[0] / 2 - par / 2) * exp(phi), (p[0] / 2 + par / 2) * exp(-phi)
    return minus + plus, add(sub(p[1], mul(par, n)), mul(plus - minus, n))


def toFrame(w, u): return boostEvent(w, (gam(u), u))[1]
def fromFrame(w, u): return boostEvent(mul(-1, w), (gam(u), u))[1]


def relativeVelocity(v, u):
    # relative_deficit_sum, relative_numerator_difference; exact arithmetic
    dv, du = 1 - dot(v, v), 1 - dot(u, u)
    d, s = sub(u, v), sqrt(dv)
    den = (dv + du + dot(d, d)) / 2
    return mul(1 / den, add(mul(s, d), mul(dot(v, d) / (1 + s), v)))


def composeVelocities(v, u):
    g = 1 / sqrt(1 - dot(v, v))
    return mul(1 / (1 + dot(v, u)), add(mul(1 + g * dot(v, u) / (1 + g), v), mul(1 / g, u)))


def total(m1, u1, m2, u2): return m1 * gam(u1) + m2 * gam(u2), add(mul(m1, u1), mul(m2, u2))


def invMass(m1, u1, m2, u2):
    return sqrt((m1 + m2) ** 2 + 2 * m1 * m2 * (mink((gam(u1), u1), (gam(u2), u2)) - 1))


def cmVel(m1, u1, m2, u2): return mul(1 / invMass(m1, u1, m2, u2), total(m1, u1, m2, u2)[1])


def bounce(w, u, n):
    t = toFrame(w, u)
    return fromFrame(w, sub(t, mul(2 * dot(t, n), n)))


# ---- LightDirections

def dopplerFactor(ue, ur, n): return boostEvent(ur, (mpf(1), n))[0] / boostEvent(ue, (mpf(1), n))[0]


def playback(v, n, vs):
    return sqrt((1 - dot(vs, vs)) / (1 - dot(v, v))) * (1 + dot(n, v)) / (1 + dot(n, vs))


def seenDoppler(phi, f, n):
    a, b = add(n, f), sub(n, f)
    return exp(phi) * (dot(a, a) / 4) + exp(-phi) * (dot(b, b) / 4)


def seenVec(phi, f, n):
    a, b, s = add(n, f), sub(n, f), dot(f, n)
    return add(mul(exp(phi) * (dot(a, a) / 4) - exp(-phi) * (dot(b, b) / 4), f), sub(n, mul(s, f)))


def dopplerDenominator(phi, f, n): return boostRapidity(phi, f, (mpf(1), n))[0]
def aberrateAngle(phi, th): return 2 * atan(exp(-phi) * tan(th / 2))


def scatterFront(n, d, l):
    """`s + |d − s n| = l`"""
    return (l - norm(d)) * (l + norm(d)) / (2 * (l - dot(n, d)))


# ---- LightCone

def lightMeetsLine(ww, wv, vv):
    if ww == 0:
        return mpf(0)
    s = sqrt(wv * wv + (1 - vv) * ww)
    return (wv + s) / (1 - vv) if wv >= 0 else ww / (s - wv)


# ---- Motion

def hyperbolic(al, p0, s): return (sinh(p0 + al * s) - sinh(p0)) / al, (cosh(p0 + al * s) - cosh(p0)) / al
def acosh1p(x): return 2 * asinh(sqrt(half * x))


def burn(T, k, p0, s):
    """Rapidity, `t + x` and `t − x` a proper time `s` into a burn whose fuel would last `T` (`burn_deriv`)."""
    ln = log(1 - s / T)
    null = lambda e: exp(e * p0) * T * (-ln if e * k == 1 else (1 - exp((1 - e * k) * ln)) / (1 - e * k))
    return p0 - k * ln, null(1), null(-1)


def line_peak(L, a, b, p0, p1): return acosh1p((L + (cosh(p0) - 1) / a + (cosh(p1) - 1) / b) / (1 / a + 1 / b))


def legState(a, pc, ta, tc, e, s):
    """`legBoost`, `legCoast`, `legBrake`: `t + x` for `e = 1`, `t − x` for `e = −1`."""
    b = e * (exp(e * pc) - 1) / a
    if s <= ta:
        return e * (exp(e * (a * s)) - 1) / a
    if s <= ta + tc:
        return b + exp(e * pc) * (s - ta)
    return b + exp(e * pc) * tc + e * (exp(e * pc) - exp(e * (pc - a * (s - ta - tc)))) / a


# ---- Observers

def bodyPoint(phi, n, r, dt):
    s = dot(n, r)
    return add(sub(r, mul(s, n)), mul(s / cosh(phi) + dt * tanh(phi), n))


def bodyClock(phi, n, r, dt): return dt / cosh(phi) - tanh(phi) * dot(n, r)


def bornCone(rho, T, X, d2):
    """`e^q`: the positive root of the quadratic, light sent before `T`."""
    a, b, c = rho * (T - X), (X - T) * (X + T) + d2 + rho * rho, -rho * (T + X)
    r = sqrt(b * b - 4 * a * c)
    ys = [y for y in ((-b + r) / (2 * a), (-b - r) / (2 * a)) if y > 0 and rho * (y - 1 / y) / 2 <= T]
    return log(ys[0]) if ys else None


# ---- LightDelay

def ns(g0, nu, u0, n): return add(n, mul(nu / (g0 + 1), u0))
def timeAt(al, g0, nu, w): return (g0 * sinh(w) + nu * (cosh(w) - 1)) / al
def placeAt(al, u0, N, w): return mul(1 / al, add(mul(sinh(w), u0), mul(cosh(w) - 1, N)))


def steeredTimes(al, u0, n, dt, dx):
    """`steered_iff`: the coordinate times at which the ship is on the event's light cone, after it and before it."""
    g0, nu = gam(u0), dot(u0, n)
    N = ns(g0, nu, u0, n)
    P, Q, M = 2 / al ** 2 + 2 * (dot(dx, N) - dt * nu) / al, 2 * (dot(dx, u0) - dt * g0) / al, dot(dx, dx) - dt * dt
    a, b, c = P + Q, -2 * (M + P), P - Q
    r = sqrt(b * b - 4 * a * c)
    ts = [timeAt(al, g0, nu, log(y)) for y in ((-b + r) / (2 * a), (-b - r) / (2 * a)) if y > 0]
    return next((t for t in ts if t >= dt), None), next((t for t in ts if t <= dt), None)


# ---- SearchFix

def close(f, tol, fl, a, b):
    while b - a > 2 * tol * max(abs((a + b) / 2), fl):
        m = (a + b) / 2
        a, b = (a, m) if f(m) > 0 else (m, b)
    return (a + b) / 2


# ---- Spinors; a matrix is (a, b, c, d)

def m2(p, q):
    return (p[0] * q[0] + p[1] * q[2], p[0] * q[1] + p[1] * q[3], p[2] * q[0] + p[3] * q[2], p[2] * q[1] + p[3] * q[3])


def dag(p): return tuple(x.conjugate() for x in (p[0], p[2], p[1], p[3]))
def real4(p, v): return mpc(p + v[2]), mpc(v[0], -v[1]), mpc(v[0], v[1]), mpc(p - v[2])
def quat4(p, v): return mpc(p, -v[2]), mpc(-v[1], -v[0]), mpc(v[1], -v[0]), mpc(p, v[2])


def boost(w):
    p, n = direction(w)
    return real4(cosh(half * p), mul(sinh(half * p), n))


def rotation(r):
    p, n = direction(r)
    return quat4(cos(half * p), mul(sin(half * p), n))


def apply(A, p):
    Y = m2(m2(A, real4(p[0], p[1])), dag(A))
    return half * (Y[0].real + Y[3].real), [Y[1].real, -Y[1].imag, half * (Y[0].real - Y[3].real)]


def wigner(w1, w2):
    """`wigner_eq`: the boost and the rotation vector `−Ω (i, j, k)` that two boosts make."""
    (p1, m), (p2, n) = direction(w1), direction(w2)
    _, u = apply(m2(boost(w1), boost(w2)), (mpf(1), [mpf(0)] * 3))
    sg, k = direction(cross(m, n))
    phi, w = direction(u)
    return mul(asinh(phi), w), mul(-wignerAngle(p1, p2, dot(m, n), sg), k)


def wignerAngle(p1, p2, c, s):
    ss = sinh(half * p1) * sinh(half * p2)
    return 2 * atan(s * ss / (cosh(half * p1) * cosh(half * p2) + c * ss))


def quat(r):
    p, n = direction(r)
    return cos(half * p), mul(sin(half * p), n)


def quat_mul(q, k):
    return q[0] * k[0] - dot(q[1], k[1]), add(add(mul(q[0], k[1]), mul(k[0], q[1])), cross(q[1], k[1]))


def quat_rotate(q, p):
    c = cross(q[1], p)
    return add(p, add(mul(2 * q[0], c), mul(2, cross(q[1], c))))


# ---- Kepler, KeplerOneShot

pi64 = mpf(3.141592653589793)


def alpha(e, M): return (3 * pi64 * pi64 + mpf("1.6") * pi64 * (pi64 - M) / (1 + e)) / (pi64 * pi64 - 6)


def start(e, M, al):
    g = 1 - e
    d = 3 * g + al * e
    q, r = 2 * al * d * g - M * M, (3 * al * d * (d - g) + M * M) * M
    w = (r + sqrt(q ** 3 + r ** 2)) ** (mpf(2) / 3)
    return (2 * r * w / (w * w + w * q + q * q) + M) / d


def correct(e, M, x):
    f, f1, f2 = x - e * sin(x) - M, 1 - e * cos(x), e * sin(x)
    f3 = 1 - f1
    d3 = -f / (f1 - half * f * f2 / f1)
    d4 = -f / (f1 + half * d3 * f2 + d3 * d3 * f3 / 6)
    d5 = -f / (f1 + half * d4 * f2 + d4 * d4 * f3 / 6 - d4 * d4 * d4 * f2 / 24)
    return x + d5


def trueAnomaly(E, e): return 2 * atan(sqrt(1 + e) * sin(half * E) / (sqrt(1 - e) * cos(half * E)))


def universal(al, x):
    """`U₁, U₂, U₃` on the three branches (`universal_ellipse`, `universal_hyperbola`, `universal_parabola`)."""
    if al > 0:
        s = sqrt(al)
        return sin(s * x) / s, 2 * sin(half * (s * x)) ** 2 / s ** 2, (s * x - sin(s * x)) / s ** 3
    if al < 0:
        s = sqrt(-al)
        return sinh(s * x) / s, 2 * sinh(half * (s * x)) ** 2 / s ** 2, (sinh(s * x) - s * x) / s ** 3
    return x, x * x / 2, x ** 3 / 6


def propagate(mu, x0, v0, dt):
    """`posn` and `velo` at the one root of `kepF = √μ dt`, found by bisection."""
    k, r0 = sqrt(mu), norm(x0)
    s0, al = dot(x0, v0) / k, 2 / r0 - dot(v0, v0) / mu
    kepF = lambda x: s0 * universal(al, x)[1] + (1 - al * r0) * universal(al, x)[2] + r0 * x
    lo, hi = mpf(0), mpf(1)
    while kepF(hi) < k * dt:
        hi *= 2
    for _ in range(140):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if kepF(m) < k * dt else (lo, m)
    U1, U2, U3 = universal(al, lo)
    r = s0 * U1 + (1 - al * r0) * U2 + r0
    x = add(mul(1 - U2 / r0, x0), mul(kepF(lo) / k - U3 / k, v0))
    return x, add(mul(-(k / (r * r0) * U1), x0), mul(1 - U2 / r, v0))


def eccentricity(mu, x, v): return norm(mul(1 / mu, sub(mul(dot(v, v) - mu / norm(x), x), mul(dot(x, v), v))))


# ---- NBody, Integrators

def acc(G, eps, m, x):
    out = []
    for i in range(len(m)):
        a = [mpf(0)] * 3
        for j in range(len(m)):
            if j != i:
                d = sub(x[j], x[i])
                a = add(a, mul(G * m[j] / sqrt(dot(d, d) + eps ** 2) ** 3, d))
        out.append(a)
    return out


def energy(G, eps, m, x, v):
    n = range(len(m))
    pair = lambda i, j: G * m[i] * m[j] / sqrt(dot(sub(x[j], x[i]), sub(x[j], x[i])) + eps ** 2)
    return sum(half * m[i] * dot(v[i], v[i]) for i in n) - half * sum(pair(i, j) for i in n for j in n if i != j)


def eih(G, c, m, x, v):
    """The Newtonian pull and Poisson and Will's equation (9.127), with its sums over three bodies as they stand (`third_body`)."""
    N = range(len(m))
    r = lambda a, b: norm(sub(x[a], x[b]))
    n = lambda a, b: mul(1 / r(a, b), sub(x[a], x[b]))
    out = acc(G, mpf(0), m, x)
    for a in N:
        for b in N:
            if b == a:
                continue
            k, rest = G * m[b] / r(a, b) ** 2, [d for d in N if d not in (a, b)]
            level = (-dot(v[a], v[a]) - 2 * dot(v[b], v[b]) + 4 * dot(v[a], v[b]) + mpf(3) / 2 * dot(n(a, b), v[b]) ** 2
                     + 5 * G * m[a] / r(a, b) + 4 * G * m[b] / r(a, b)
                     + sum(G * m[d] * (4 / r(a, d) + 1 / r(b, d) - r(a, b) / (2 * r(b, d) ** 2) * dot(n(a, b), n(b, d))) for d in rest))
            slide = dot(n(a, b), sub(mul(4, v[a]), mul(3, v[b])))
            term = add(mul(k * level, n(a, b)), mul(k * slide, sub(v[a], v[b])))
            for d in rest:
                term = add(term, mul(-mpf(7) / 2 * G * m[b] / r(a, b) * G * m[d] / r(b, d) ** 2, n(b, d)))
            out[a] = add(out[a], mul(1 / c ** 2, term))
    return out


def energy1pn(G, c, m, x, v):
    """`energy1` of two bodies, and its many-body form."""
    N = range(len(m))
    r = lambda a, b: norm(sub(x[a], x[b]))
    e = energy(G, mpf(0), m, x, v) + sum(mpf(3) / 8 * m[a] * dot(v[a], v[a]) ** 2 for a in N) / c ** 2
    for a in N:
        for b in N:
            if a != b:
                n = mul(1 / r(a, b), sub(x[a], x[b]))
                e += G * m[a] * m[b] / (2 * r(a, b) * c ** 2) * (3 * dot(v[a], v[a]) - mpf(7) / 2 * dot(v[a], v[b])
                                                                - dot(n, v[a]) * dot(n, v[b]) / 2 + sum(G * m[d] / r(a, d) for d in N if d != a))
    return e


yoshidaOuter = 1 / (2 - mpf(2) ** (mpf(1) / 3))
yoshidaInner = -mpf(2) ** (mpf(1) / 3) * yoshidaOuter


def yoshida(G, eps, m, x, v, h):
    """Kick, drift, kick with the weights of `yoshida_order4`."""
    for w in (yoshidaOuter, yoshidaInner, yoshidaOuter):
        v = [add(p, mul(half * w * h, a)) for p, a in zip(v, acc(G, eps, m, x))]
        x = [add(q, mul(w * h, p)) for q, p in zip(x, v)]
        v = [add(p, mul(half * w * h, a)) for p, a in zip(v, acc(G, eps, m, x))]
    return x, v


# ---- Expanding, Conformal, Views

def scale(h, s, t): return s * sinh(mpf(3) / 2 * h * t) ** (mpf(2) / 3)
def vt(h, t): return mpf(2) / 3 * log(sinh(mpf(3) / 2 * h * t))


def F(c, y):
    """`Σ tₙ yⁿ`, `tₙ₊₁/tₙ = (n + ½)/(n + c)`"""
    out, term, n = mpf(0), mpf(1), 0
    while term > mpf(10) ** -32:
        out, term, n = out + term, term * y * (n + half) / (n + c), n + 1
    return out


def Y(k, v): return exp(k * v) / (1 + exp(k * v))
def early(v): return 2 * exp(half * v) / sqrt(1 + exp(3 * v)) * F(mpf(7) / 6, Y(3, v))
def late(v): return exp(-v) / sqrt(1 + exp(-3 * v)) * F(mpf(4) / 3, Y(-3, v))
def driftEarly(v): return mpf(2) / 5 * (exp(mpf(5) / 2 * v) / sqrt(1 + exp(3 * v)) * F(mpf(11) / 6, Y(3, v)))
def deSitterTau(h, psi, phi, t): return (h * t + 2 * log(cosh((psi + phi) / 2))) / (h * cosh(psi))


# ---- Kerr, `M = 1`

def Del(a, r): return r * r - 2 * r + a * a
def Sig(a, r, c): return r * r + a * a * c * c
def bigA(a, r, s): return (r * r + a * a) * (r * r + a * a) - a * a * Del(a, r) * s * s
def bpt(a, x): return x ** 3 - 3 * x + 2 * a


def isco(a, sign):
    """`isco_Z1`, `isco_sq`"""
    p, q = (1 + a) ** (mpf(1) / 3), (1 - a) ** (mpf(1) / 3)
    Z = 1 + p * q * (p + q)
    Y2 = sqrt(3 * a ** 2 + Z ** 2)
    return 3 + Y2 - sign * sqrt((3 - Z) * (3 + Z + 2 * Y2))


def keplerE(a, x): return (x ** 3 - 2 * x + a) / sqrt(x ** 3 * bpt(a, x))
def keplerL(a, x): return (x ** 4 - 2 * a * x + a * a) / sqrt(x ** 3 * bpt(a, x))
def keplerUt(a, x): return (x ** 3 + a) / sqrt(x ** 3 * bpt(a, x))


# ---- Uncertain: series `(v, d, H)` in two sources, `H` as `(h11, h12, h22)`

def _series(v, d, H): return [v, *d, *H]
def _sym(p, q): return (2 * p[0] * q[0], p[0] * q[1] + p[1] * q[0], 2 * p[1] * q[1])     # d dᵀ' + d' dᵀ


def mulSeries(a, A, P, b, B, Q):
    """`mul_series`"""
    return _series(a * b, [x * b + a * y for x, y in zip(A, B)], [p * b + a * q + s for p, q, s in zip(P, Q, _sym(A, B))])


def divSeries(a, A, P, b, B, Q):
    """`div_series`"""
    q = a / b
    D = [(x - q * y) / b for x, y in zip(A, B)]
    return _series(q, D, [(p - q * r - s) / b for p, r, s in zip(P, Q, _sym(D, B))])


def mapSeries(A, P, f, f1, f2):
    """`map_series`"""
    return _series(f, [f1 * x for x in A], [f1 * p + f2 * s / 2 for p, s in zip(P, _sym(A, A))])


def unitSize(u, d):
    """`Units.unit`"""
    out = mpf(1)
    for b, n in zip(u, d):
        out *= b ** n
    return out


def geometrisedUnits(c, G, k, ke, L):
    m = L * c ** 2 / G
    return m, L, L / c, m * c ** 2 / k, sqrt(ke * m * c ** 2 * L)


def energyUnits(c, h, k, ke, E):
    m, l = E / c ** 2, h * c / E
    return m, l, h / E, E / k, sqrt(ke * m * c ** 2 * l)


def planckUnits(c, h, G, k, ke):
    m = sqrt(h * c / G)
    l = h / (m * c)
    return m, l, l / c, m * c ** 2 / k, sqrt(ke * m * c ** 2 * l)
