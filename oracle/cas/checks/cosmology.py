"""Flat matter + Λ: conformal time, reach, thrust against the expansion; and three weak-field and Hawking formulas."""
import mpmath as mp
import sympy as sp

from cas import check, kitf, logu

CF, DR, DS, WF, HK = "srkit-flrw/conformal.rs:", "srkit-flrw/drag.rs:", "srkit-flrw/desitter.rs:", "srkit-gr/weak_field.rs:", "srkit-gr/hawking.rs:"
Q = sp.Rational
YEAR, C, G, HBAR = 31557600, 299792458, mp.mpf("6.6743e-11"), mp.mpf("6.62607015e-34") / (2 * mp.pi)


@check("COS-1", "Conformal time and ∫a dt as hypergeometric functions",
       sympy=f"{CF}conformal_time {CF}conformal_time_at_scale_factor {CF}conformal_time_remaining {CF}conformal_time_limit "
             f"{DR}scale_factor_integral {CF}event_horizon_proper")
def forms(t):
    """With v = ln(a/a_eq), x = e^{3v} and H = H_Λ√(1 + 1/x), dt = dv/H: every form is differentiated in v."""
    n, b, c = sp.symbols("n b c", positive=True)
    # F = ₂F₁(1, b; c; z) = Σ tₙzⁿ with tₙ/tₙ₋₁ = (b + n − 1)/(c + n − 1) solves
    #     z(1 − z)F' = (c − 1)(1 − F) + b z F        (compare the coefficients of zⁿ)
    tn = sp.symbols("t_n")
    tm = tn * (c + n - 1) / (b + n - 1)                                  # tₙ₋₁
    t.zero("the first-order equation of ₂F₁(1, b; c; z)", n * tn - (n - 1) * tm - (-(c - 1) * tn + b * tm))
    v = sp.symbols("v", real=True)
    x = sp.exp(3 * v)
    rate = 1 / sp.sqrt(1 + 1 / x)                                        # H_Λ/H
    F = sp.symbols("F")
    def slope(front, z, cc):
        """d/dv of front(v)·F(z(v)) with F' from the equation above, b = ½."""
        dF = ((cc - 1) * (1 - F) + z * F / 2) / (z * (1 - z))
        return sp.diff(front, v) * F + front * dF * sp.diff(z, v)
    early, late = x / (1 + x), 1 / (1 + x)
    k = sp.symbols("K")
    for name, front, z, cc, want in (
            ("η, early", 2 * sp.exp(v / 2) / sp.sqrt(1 + x), early, Q(7, 6), sp.exp(-v) * rate),
            ("η∞ − η, late", sp.exp(-v) / sp.sqrt(1 + 1 / x), late, Q(4, 3), -sp.exp(-v) * rate),
            ("∫a dt, early", Q(2, 5) * sp.exp(v) * sp.sqrt(early), early, Q(11, 6), sp.exp(v) * rate),
            ("∫a dt, late", sp.exp(v) / sp.sqrt(1 + 1 / x), late, Q(2, 3), sp.exp(v) * rate)):
        y = sp.symbols("y", positive=True)                               # y = e^{v/2}
        e = (slope(front, z, cc) / want - 1).subs(v, 2 * sp.log(y))
        t.zero(name, sp.simplify(sp.powsimp(sp.simplify(e), force=True)))
    # the constants: ∫e^{-v}·rate dv = ⅓∫x^{1/6 − 1}(1 + x)^{−1/2}dx = ⅓B(1/6, 1/3), and for ∫a dt its continuation ⅓B(5/6, −1/3)
    X = sp.symbols("X", positive=True)
    t.zero("the measure", sp.simplify((sp.exp(-v) * rate).subs(v, sp.log(X) / 3) / (3 * X) - X**Q(-5, 6) / sp.sqrt(1 + X) / 3))
    g = sp.gamma
    t.zero("η∞", sp.simplify(g(Q(1, 6)) * g(Q(1, 3)) / g(Q(1, 2)) / 3 - g(Q(1, 6)) * g(Q(1, 3)) / (3 * sp.sqrt(sp.pi))))
    t.zero("K", sp.simplify(sp.gammasimp(-g(Q(5, 6)) * g(-Q(1, 3)) / g(Q(1, 2)) / 3 + Q(2, 5) * g(Q(11, 6)) * g(-Q(1, 3)) / sp.sqrt(sp.pi))))


@check("COS-2", "Reach, last light and thrust against the expansion",
       sympy=f"{CF}reachable_share_of_observable {CF}reach_mass {CF}reach_volume_ratio {DS}last_light_gain {DR}de_sitter_thrust_proper_time "
             f"{DR}de_sitter_thrust_proper_velocity {CF}light_arrival_time {CF}light_emission_time {CF}last_reply_time {CF}light_reception")
def reach(t):
    H0, Om, c, GN, F, a = sp.symbols("H0 Omega c G F a", positive=True)
    HL, aeq = H0 * sp.sqrt(1 - Om), sp.cbrt(Om / (1 - Om))
    rho = 3 * H0**2 * Om / (8 * sp.pi * GN) / a**3
    chi = c * F / (aeq * HL)
    t.zero("reach mass", sp.simplify(rho * a**3 * Q(4, 3) * sp.pi * chi**3 / (c**3 * F**3 / (2 * GN * HL)) - 1))
    # late photons: emitted at a rate N at a_e, they arrive spread by a_o/a_e, each redshifted, over a sphere 4π(a_oχ)²
    h, tm, f, N, ae, x_, A = sp.symbols("h t f N a_e chi A", positive=True)
    ao = sp.exp(h * tm)
    r = N * ae / ao * A / (4 * sp.pi * (ao * x_)**2)
    left = sp.integrate(r, (tm, tm, sp.oo))
    t.zero("photons still to come", sp.simplify(left - r / (3 * h)))
    t.zero("later by ln f/(3H)", sp.simplify((left * f).subs(tm, tm + sp.log(f) / (3 * h)) - left))
    # thrust in de Sitter space: du/dt = α − hu; the clock runs at 1/γ
    u0, al = sp.symbols("u0 alpha", real=True)
    U = al / h
    u = U + (u0 - U) * sp.exp(-h * tm)
    t.zero("u(t)", sp.simplify(sp.diff(u, tm) - (al - h * u)))
    p, q = sp.symbols("p q", real=True)                                  # U = sinh p, u = sinh q: q' = h(sinh p − sinh q)/cosh q
    e = (1 + sp.tanh((p + q) / 2) * (sp.sinh(p) - sp.sinh(q)) / sp.cosh(q)) - sp.cosh(p) / sp.cosh(q)
    P, S = sp.symbols("P S", positive=True)
    t.zero("dτ/dt = 1/γ", sp.simplify(e.rewrite(sp.exp).subs({p: 2 * sp.log(P), q: 2 * sp.log(S)})))
    # the two forms: exp(2 artanh ρ) = (1 + ρ)/(1 − ρ), ρ = γ_U s/(γ₁ + γ₀(1 − s)), against e^{ht}cosh²((p+q)/2)/cosh²((p+q₀)/2)
    d = sp.symbols("d", positive=True)                                   # d = e^{−ht}, u₁ = u₀d + U(1 − d)
    g0, g1, gU = sp.symbols("g0 g1 gU", positive=True)
    rho_ = gU * (1 - d) / (g1 + g0 * d)
    lhs = (1 + rho_) / (1 - rho_)
    # 2cosh²((p + q)/2) = 1 + cosh p cosh q + sinh p sinh q
    rhs = (1 + gU * g1 + U * (u0 * d + U * (1 - d))) / (d * (1 + gU * g0 + U * u0))
    num = sp.numer(sp.together(lhs - rhs))
    # modulo γ² = 1 + u²
    u1 = u0 * d + U * (1 - d)
    gb = [g0**2 - 1 - u0**2, g1**2 - 1 - sp.expand(u1**2), gU**2 - 1 - U**2]
    w = sp.symbols("w")
    num, gb = sp.expand(num.subs(al, w * h)), [sp.expand(e.subs(al, w * h)) for e in gb]
    num = sp.cancel(num / h**sp.degree(num, h)) if num.has(h) else num
    t.zero("the two forms agree", sp.reduced(num, gb, g1, g0, gU, u0, w, d, order="lex")[1])


@check("COS-3", "The kit's expansion functions against quadrature in time",
       code=" ".join(CF + f for f in "conformal_time conformal_time_at_scale_factor conformal_time_limit conformal_time_remaining time_at_conformal_time "
                     "time_at_conformal_time_remaining light_arrival_time light_emission_time last_reply_time light_reception event_horizon_proper "
                     "reachable_share_of_observable reach_mass".split())
       + f" {DR}scale_factor_integral {DR}de_sitter_thrust_proper_time {DR}de_sitter_thrust_proper_velocity {DS}last_light_gain")
def code(t):
    mp.mp.dps = 25
    Rg = t.rng
    rows = []
    for _ in range(24):
        h0, om = logu(Rg, -10.5, -9.5), Rg.uniform(0.05, 0.95)
        rows.append([h0, om, logu(Rg, -2, 0.6) / h0, logu(Rg, -2, -0.3) / h0, logu(Rg, -1, 3), Rg.uniform(-3, 3), Rg.choice([-1, 1]) * logu(Rg, -1, 3) * h0, logu(Rg, -3, 1) / h0])
    for r, o in zip(rows, kitf("flrw", rows)):
        h0, om, T, chi, area, u, al, dt = map(mp.mpf, r)
        hl = h0 * mp.sqrt(1 - om)
        aeq = mp.cbrt(om / (1 - om))
        a = lambda s: aeq * mp.sinh(1.5 * hl * s)**(mp.mpf(2) / 3)
        w = 1 / hl
        eta = lambda s: 3 * mp.quad(lambda y: y * y / a(y**3), [0, mp.cbrt(s) / 2, mp.cbrt(s)])        # t = y³
        rem = lambda s: mp.quad(lambda y: 1 / a(y), [s, s + w, s + 4 * w, s + 12 * w, mp.inf])
        e, l = eta(T), rem(T)
        for i, (name, want, tol) in enumerate((
                ("a", a(T), 2e-15), ("η", e, 2e-15), ("η∞ − η", l, 5e-15), ("η∞", e + l, 2e-15),
                ("∫a dt", 3 * mp.quad(lambda y: y * y * a(y**3), [0, mp.cbrt(T) / 2, mp.cbrt(T)]), 1e-14),
                ("t(η)", T, 4e-14 * float(1 + e / l)), ("t(η left)", T, 1e-14 * float(1 + 3 * (e + l) / e)))):
            t.near(f"{name}{r[:3]}", o[i], want, tol)
        # light: η is additive along a ray, whatever the epoch
        if l > chi:
            t.near(f"arrival{r[:4]}", eta(mp.mpf(o[7])), e + chi, 1e-13 * float(1 + e / l), e + chi)
            t.near(f"reception{r[:4]}", eta(mp.mpf(o[17])), e + chi, 1e-13 * float(1 + e / l), e + chi)
        else:
            t.true(f"no arrival{r[:4]}", o[7] != o[7] and o[17] != o[17])
        if e > chi:
            t.near(f"emission{r[:4]}", eta(mp.mpf(o[8])), e - chi, 1e-13, e)
        else:
            t.true(f"no emission{r[:4]}", o[8] != o[8])
        if 2 * chi < e + l:
            t.near(f"last reply{r[:4]}", rem(mp.mpf(o[9])), 2 * chi, 1e-13 * float(1 + (e + l) / chi), e + l)
        t.near(f"horizon{r[:3]}", o[10], a(T) * l, 6e-15 * float(1 + e / l))
        t.near(f"share{r[:3]}", o[11], (l / e)**3, 2e-14 * float(1 + e / l))
        rho = 3 * (h0 / YEAR)**2 * om / (8 * mp.pi * G)
        t.near(f"reach mass{r[:3]}", o[12], rho * 4 * mp.pi / 3 * (C * l * YEAR)**3, 2e-14 * float(1 + e / l))
        t.near(f"last light{r[:5]}", o[13], mp.log(area) / (3 * hl), 1e-15, w)
        U = al / hl
        ut = lambda s: U + (u - U) * mp.exp(-hl * s)
        br = sorted({mp.mpf(0), *(p for p in (abs(1 / al), 10 * abs(1 / al), w, 5 * w) if p < dt), dt})
        # the clock runs slow except where u passes through 0
        z = -mp.log(U / (U - u)) / hl if U != u and U / (U - u) > 0 else mp.mpf(-1)
        if 0 < z < dt:
            br = sorted({*br, z, *(p for k in (1, 8) for p in (z - k / abs(al), z + k / abs(al)) if 0 < p < dt)})
        t.near(f"time aboard{r[5:]}", o[14], mp.quad(lambda s: 1 / mp.sqrt(1 + ut(s)**2), br), 1e-14)
        t.near(f"u{r[5:]}", o[15], ut(dt), 3e-15, abs(u) + abs(ut(dt)))
        t.near(f"η(a){r[:3]}", o[16], e, 3e-15)
    # half the conformal time is spent at a = a_eq/2, in every such universe
    f = lambda x: mp.hyp2f1(1, mp.mpf(1) / 2, mp.mpf(7) / 6, x / (1 + x)) * 2 * mp.mpf(x)**(mp.mpf(1) / 6) / mp.sqrt(1 + x)
    t.near("η(a_eq/2) = η∞/2", f(mp.mpf(1) / 8), mp.gamma(mp.mpf(1) / 6) * mp.gamma(mp.mpf(1) / 3) / (6 * mp.sqrt(mp.pi)), 1e-23)


@check("COS-4", "Light bent by a weak field, and a hole's loss of mass", sympy=f"{WF}deflection_angle {HK}mass_loss_rate", code=f"{WF}deflection_angle {HK}mass_loss_rate")
def weak(t):
    m, b, z, y = sp.symbols("m b z y", positive=True)                    # m = GM/c²; null rays see the index 1 + 2m/r
    bend = -sp.integrate(sp.diff(2 * m / sp.sqrt(y**2 + z**2), y), (z, -sp.oo, sp.oo)).subs(y, b)
    t.zero("4GM/(bc²)", sp.simplify(bend - 4 * m / b))
    G_, M, c, hb, k = sp.symbols("G M c hbar k", positive=True)
    T = hb * c**3 / (8 * sp.pi * G_ * M * k)
    A = 16 * sp.pi * G_**2 * M**2 / c**4
    s = sp.pi**2 * k**4 / (60 * hb**3 * c**2)
    t.zero("a black body's α = 1/(15360π)", sp.simplify(s * A * T**4 / c**2 - hb * c**4 / (G_**2 * M**2) / (15360 * sp.pi)))
    rows = [[logu(t.rng, 5, 35), logu(t.rng, 3, 15), logu(t.rng, -5, -2)] for _ in range(30)]
    for (M, b, al), o in zip(rows, kitf("gr", rows)):
        t.near("deflection", o[0], 4 * G * mp.mpf(M) / (mp.mpf(b) * C**2), 1e-15)
        t.near("mass loss", o[1], mp.mpf(al) * HBAR * mp.mpf(C)**4 / (G * mp.mpf(M))**2, 2e-15)
