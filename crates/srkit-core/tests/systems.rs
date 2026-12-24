//! Unit systems, conventions, and measured inputs through the kit's own functions.

use srkit_core::conventions::{Signature, Signature::MostlyMinus, Signature::MostlyPlus};
use srkit_core::kinematics::{gamma_of_speed, rapidity_of_speed, Event, FourVector};
use srkit_core::systems::{Charge, Constants, Dim, UnitSystem};
use srkit_core::uncertain::{monte_carlo, through, Uncertain};
use srkit_core::units::*;
use srkit_core::{optics, plan, segment::Segment, worldline::WorldlineBuf, Vec3};

fn close(a: f64, b: f64, tol: f64) {
    assert!((a / b - 1.0).abs() <= tol, "{a:e} is not {b:e} to {tol:e}");
}

const GEV: f64 = 1e9 * EV;

fn systems() -> Vec<(&'static str, UnitSystem)> {
    let mut out = vec![
        ("SI", UnitSystem::SI),
        ("seconds", UnitSystem::light(Units::SECONDS)),
        ("years", UnitSystem::light(Units::YEARS)),
        ("metres", UnitSystem::light(Units::METRES)),
    ];
    for q in [Charge::Gaussian, Charge::HeavisideLorentz] {
        out.push(("G = c = 1, metres", UnitSystem::geometrised(1.0, q)));
        out.push(("the Sun", UnitSystem::of_mass(GM_SUN, q)));
        out.push(("a hole of 1e10 Suns", UnitSystem::of_mass(1e10 * GM_SUN, q)));
        out.push(("eV", UnitSystem::energy(EV, q)));
        out.push(("GeV", UnitSystem::energy(GEV, q)));
        out.push(("Planck", UnitSystem::planck(q)));
        out.push(("reduced Planck", UnitSystem::reduced_planck(q)));
    }
    out
}

const DIMS: [Dim; 20] = [
    Dim::NONE,
    Dim::MASS,
    Dim::LENGTH,
    Dim::TIME,
    Dim::TEMPERATURE,
    Dim::CHARGE,
    Dim::SPEED,
    Dim::ACCELERATION,
    Dim::RATE,
    Dim::MOMENTUM,
    Dim::ENERGY,
    Dim::ACTION,
    Dim::FORCE,
    Dim::POWER,
    Dim::ENERGY_DENSITY,
    Dim::MASS_DENSITY,
    Dim::AREA,
    Dim::CURVATURE,
    Dim::GRAVITATIONAL_PARAMETER,
    EPS_DIM,
];
/// ε₀: F/m = C² s² kg⁻¹ m⁻³.
const EPS_DIM: Dim = Dim::CHARGE.pow(2).times(Dim::new(-1, -3, 2));
/// G: m³ kg⁻¹ s⁻².
const G_DIM: Dim = Dim::new(-1, 3, -2);
/// k: J/K.
const K_DIM: Dim = Dim::ENERGY.over(Dim::TEMPERATURE);

/// The definition of each system: the constants it sets to 1 come out as 1.
#[test]
fn what_is_set_to_one_is_one() {
    use std::f64::consts::PI;
    let four_pi = |q| match q {
        Charge::Gaussian => 4.0 * PI,
        Charge::HeavisideLorentz => 1.0,
    };
    for q in [Charge::Gaussian, Charge::HeavisideLorentz] {
        let one = |s: UnitSystem, x: f64, d| close(s.from_si(x, d), 1.0, 2e-15);
        for s in [
            UnitSystem::geometrised(7.0, q),
            UnitSystem::of_mass(GM_SUN, q),
            UnitSystem::planck(q),
        ] {
            one(s, C, Dim::SPEED);
            one(s, G_NEWTON, G_DIM);
            one(s, BOLTZMANN, K_DIM);
            one(s, four_pi(q) * EPSILON_0, EPS_DIM);
        }
        for s in [
            UnitSystem::energy(GEV, q),
            UnitSystem::planck(q),
            UnitSystem::reduced_planck(q),
        ] {
            one(s, C, Dim::SPEED);
            one(s, HBAR, Dim::ACTION);
            one(s, BOLTZMANN, K_DIM);
            one(s, four_pi(q) * EPSILON_0, EPS_DIM);
        }
        one(UnitSystem::energy(GEV, q), GEV, Dim::ENERGY);
        one(UnitSystem::reduced_planck(q), 8.0 * PI * G_NEWTON, G_DIM);
        one(UnitSystem::of_mass(GM_SUN, q), M_SUN, Dim::MASS);
    }
    for u in [Units::SECONDS, Units::YEARS, Units::METRES] {
        close(UnitSystem::light(u).from_si(C, Dim::SPEED), 1.0, 2e-15);
    }
}

/// There and back, and between any two systems against the way through SI; every named dimension finite.
#[test]
fn every_pair_of_systems_round_trips() {
    for (na, a) in systems() {
        for d in DIMS {
            let u = a.unit(d);
            assert!(u.is_finite() && u > 0.0, "{na} {d:?}");
            let x = 1.234567;
            close(a.from_si(a.to_si(x, d), d), x, 5e-16);
            for (_, b) in systems() {
                let y = a.convert(x, d, &b);
                close(b.convert(y, d, &a), x, 1e-15);
                close(y, b.from_si(a.to_si(x, d), d), 1e-15);
            }
        }
        // the unit of a product is the product of the units
        for d in DIMS {
            for e in DIMS {
                close(a.unit(d.times(e)), a.unit(d) * a.unit(e), 8e-15);
            }
            close(a.unit(d.pow(2)), a.unit(d) * a.unit(d), 4e-15);
            close(a.unit(Dim::NONE.over(d)), 1.0 / a.unit(d), 4e-15);
        }
    }
}

/// Published numbers. PDG 2020 for the particle-physics ones, CODATA 2018 for the Planck units.
#[test]
fn published_values() {
    let (hl, ga) = (Charge::HeavisideLorentz, Charge::Gaussian);
    let gev = UnitSystem::energy(GEV, hl);
    let mev = UnitSystem::energy(1e6 * EV, hl);
    // ħc = 197.3269804… MeV fm, (ħc)² = 0.3893793721… GeV² mb, both exact and truncated
    close(mev.to_si(1.0, Dim::LENGTH), 197.326_980_4e-15, 4e-10);
    close(gev.to_si(1.0, Dim::AREA), 0.389_379_372_1e-31, 2e-10);
    // k = 8.617333262…e-5 eV/K
    let ev = UnitSystem::energy(EV, hl);
    close(
        1.0 / ev.to_si(1.0, Dim::TEMPERATURE),
        8.617_333_262e-5,
        1e-10,
    );
    // G = 6.70883(15)e-39 ħc (GeV/c²)⁻²
    let g = gev.from_si(G_NEWTON, G_DIM);
    close(g, 6.708_83e-39, 1e-6);
    // CODATA 2018: Planck mass 2.176434(24)e-8 kg, length 1.616255(18)e-35 m, time 5.391247(60)e-44 s,
    // temperature 1.416784(16)e32 K
    let p = UnitSystem::planck(ga);
    close(p.to_si(1.0, Dim::MASS), 2.176_434e-8, 5e-7);
    close(p.to_si(1.0, Dim::LENGTH), 1.616_255e-35, 5e-7);
    close(p.to_si(1.0, Dim::TIME), 5.391_247e-44, 5e-7);
    close(p.to_si(1.0, Dim::TEMPERATURE), 1.416_784e32, 5e-7);
    // the reduced Planck mass, 2.435e18 GeV
    let r = UnitSystem::reduced_planck(ga);
    close(r.convert(1.0, Dim::MASS, &gev), 2.435e18, 2e-4);
    // the elementary charge is √(4πα) in one convention and √α in the other; α = 1/137.035999084
    let (e, alpha) = (1.602_176_634e-19, 1.0 / 137.035_999_084);
    let four_pi = 4.0 * std::f64::consts::PI;
    close(
        gev.from_si(e, Dim::CHARGE),
        f64::sqrt(four_pi * alpha),
        3e-10,
    );
    close(p.from_si(e, Dim::CHARGE), f64::sqrt(alpha), 3e-10);
    // the Sun: GM/c² = 1476.625 m, GM/c³ = 4.925490947 µs
    let sun = UnitSystem::of_mass(GM_SUN, ga);
    close(sun.to_si(1.0, Dim::LENGTH), 1476.625, 1e-6);
    close(sun.to_si(1.0, Dim::TIME), 4.925_490_947e-6, 1e-9);
}

/// The powers a natural system leaves, against how the factor really scales with the free unit.
#[test]
fn natural_powers_are_the_scaling_with_the_free_unit() {
    let q = Charge::Gaussian;
    for d in DIMS {
        let e = UnitSystem::energy(2.0, q).unit(d) / UnitSystem::energy(1.0, q).unit(d);
        close(e, 2f64.powi(d.energy_power() as i32), 1e-14);
        let l = UnitSystem::geometrised(2.0, q).unit(d) / UnitSystem::geometrised(1.0, q).unit(d);
        close(l, 2f64.powi(d.length_power() as i32), 1e-14);
    }
}

/// SRKit's own `Units` and the `c = 1` system are the same thing.
#[test]
fn agrees_with_units() {
    for u in [Units::SECONDS, Units::YEARS, Units::METRES, Units::new(3.7)] {
        let s = UnitSystem::light(u);
        close(s.from_si(2.5, Dim::TIME), u.time_from_si(2.5), 5e-16);
        close(s.from_si(2.5, Dim::LENGTH), u.length_from_si(2.5), 5e-16);
        close(s.from_si(2.5, Dim::SPEED), u.speed_from_si(2.5), 1e-15);
        close(s.from_si(G0, Dim::ACCELERATION), u.accel_from_si(G0), 1e-15);
        close(s.to_si(2.5, Dim::ACCELERATION), u.accel_to_si(2.5), 1e-15);
    }
}

/// `power_of_g` and `power_of_epsilon0` against the factor recomputed by the uncertain conversion: G's relative
/// error times the power, and nothing at all where the power is 0.
#[test]
fn errors_of_constants_enter_as_often_as_the_constants_do() {
    let k = Constants::<2>::measured(0, Some(1));
    let (rg, re) = (G_NEWTON_MEASURED.relative(), EPSILON_0_MEASURED.relative());
    for (name, s) in systems() {
        for d in DIMS {
            let y = s.to_si_uncertain(Uncertain::exact(3.0), d, &k);
            close(y.v, s.to_si(3.0, d), 5e-16);
            assert!(
                (y.d[0] / y.v - s.power_of_g(d) * rg).abs() < 1e-19,
                "{name}"
            );
            assert!((y.d[1] / y.v - s.power_of_epsilon0(d) * re).abs() < 1e-24);
            // there and back, the constants' errors cancel
            let x = s.from_si_uncertain(y, d, &k);
            assert!(x.sigma() < 1e-19 && (x.v - 3.0).abs() < 2e-15);
        }
    }
    // by hand: m_P ∝ G^(−1/2), l_P ∝ G^(1/2), geometrised kg ∝ 1/G, GM free of it, eV units free of it
    let p = UnitSystem::planck(Charge::Gaussian);
    let g = UnitSystem::geometrised(1.0, Charge::Gaussian);
    let ev = UnitSystem::energy(EV, Charge::Gaussian);
    assert_eq!(p.power_of_g(Dim::MASS), -0.5);
    assert_eq!(p.power_of_g(Dim::LENGTH), 0.5);
    assert_eq!(p.power_of_g(Dim::CHARGE), 0.0);
    assert_eq!(g.power_of_g(Dim::MASS), -1.0);
    assert_eq!(g.power_of_g(Dim::CHARGE), -0.5);
    assert_eq!(g.power_of_g(Dim::GRAVITATIONAL_PARAMETER), 0.0);
    assert!(DIMS.iter().all(|&d| ev.power_of_g(d) == 0.0));
    // CODATA quotes the Planck mass to 1.1e-5, half of G's 2.2e-5
    let m = p.to_si_uncertain(Uncertain::exact(1.0), Dim::MASS, &k);
    close(m.sigma() / m.v, 1.1237e-5, 1e-4);
    // between two systems that both involve G only the difference counts
    let x = p.convert_uncertain(Uncertain::exact(1.0), Dim::MASS, &g, &k);
    close(x.sigma() / x.v, 0.5 * rg, 1e-12);
}

/// The Sun's Schwarzschild radius from its GM, and from its mass.
#[test]
fn a_mass_given_as_gm_keeps_its_precision() {
    let metres = UnitSystem::geometrised(1.0, Charge::Gaussian);
    let k = Constants::<3>::measured(0, None);
    let gm = GM_SUN_MEASURED.source::<3>(1);
    let rs = 2.0 * metres.from_si_uncertain(gm, Dim::GRAVITATIONAL_PARAMETER, &k);
    close(rs.v, 2.0 * GM_SUN_MEASURED.value / C / C, 5e-16);
    close(rs.sigma() / rs.v, GM_SUN_MEASURED.relative(), 1e-12);
    // the mass in kg is worse by 3e7, all of it G's, and turning it back removes it again
    let m = gm / k.g;
    close(m.sigma() / m.v, G_NEWTON_MEASURED.relative(), 1e-9);
    let back = 2.0 * metres.from_si_uncertain(m, Dim::MASS, &k);
    assert!((back - rs).sigma() < 1e-19 * 1e6);
    // but if the correlation is dropped, 6.6 cm of error appear from nowhere
    let dropped = Uncertain::<3>::source(m.v, m.sigma(), 2);
    let wrong = 2.0 * metres.from_si_uncertain(dropped, Dim::MASS, &k);
    close(wrong.sigma(), 2f64.sqrt() * 2.2474e-5 * rs.v, 1e-4);
}

#[test]
fn signatures() {
    let v = |x, y, z| Vec3::new(x, y, z);
    let a = FourVector::new(2.0, v(0.5, -1.0, 0.25));
    let b = FourVector::new(-1.0, v(3.0, 0.5, 2.0));
    let (e, f) = (
        Event::new(1.0, v(1.0, 2.0, 3.0)),
        Event::new(9.0, v(0.0, 2.0, 5.0)),
    );
    assert_eq!(Signature::SRKIT.dot(a, b), a.dot(b));
    assert_eq!(Signature::SRKIT.interval2(e, f), e.interval2(f));
    for s in [MostlyMinus, MostlyPlus] {
        for t in [MostlyMinus, MostlyPlus] {
            // one metric flips, two do not
            assert_eq!(s.dot(a, b) * s.factor(t, 1), t.dot(a, b));
            assert_eq!(
                s.dot(a, b) * s.dot(a, a) * s.factor(t, 2),
                t.dot(a, b) * t.dot(a, a)
            );
            assert_eq!(s.interval2(e, f) * s.factor(t, 1), t.interval2(e, f));
            assert_eq!(s.lower(a).in_signature(t), t.lower(a));
            assert_eq!(s.factor(t, -1), s.factor(t, 1));
        }
        assert_eq!(s.lower(a).raise(), a);
        assert!((s.lower(a).contract(b) - s.dot(a, b)).abs() < 1e-15);
    }
    // the mass shell, the other way up: p·p = m² or −m²
    let p = FourVector::velocity(v(0.3, 0.4, 0.5)).unwrap() * 2.0;
    close(MostlyMinus.dot(p, p), 4.0, 1e-14);
    close(MostlyPlus.dot(p, p), -4.0, 1e-14);
}

/// The kit's scalar functions, untouched, with measured inputs: against slopes worked out by hand.
#[test]
fn srkits_functions_take_measured_inputs() {
    // γ(β): dγ/dβ = γ³β. A muon at β = 0.9994 ± 1e-5 lives γ·2.1969811(22) µs (PDG)
    let [beta, life] = Uncertain::independent([0.9994, 2.196_981_1], [1e-5, 2.2e-6]);
    let seen = through(|[b, t]| [gamma_of_speed(b).unwrap() * t], &[beta, life]);
    let g = gamma_of_speed(0.9994).unwrap();
    let want = f64::hypot(g.powi(3) * 0.9994 * 1e-5 * life.v, g * 2.2e-6);
    close(seen.out[0].sigma(), want, 1e-6);
    assert!(seen.is_linear(0));

    // rapidity: dφ = γ²dβ; and the same number through the exact derivatives
    let t = through(|[b]| [rapidity_of_speed(b)], &[beta]).out[0];
    close(t.d[0], beta.atanh().d[0], 1e-6);
    close(beta.atanh().d[0], g * g * 1e-5, 1e-12);

    // Doppler factor and angle seen, by one star: correlated results from one uncertain speed
    let phi = beta.atanh();
    let angle = Uncertain::<2>::exact(1.0);
    let t = through(
        |[phi, a]| {
            let s = optics::aberrate(Vec3::X * phi, Vec3::new(a.cos(), a.sin(), 0.0)).unwrap();
            [s.doppler, s.dir.y.atan2(s.dir.x)]
        },
        &[phi, angle],
    );
    // D = γ(1 + β cos θ) and sin θ′ = sin θ/D: the product D sin θ′ = sin θ does not depend on the speed at all
    let conserved = t.out[0] * t.out[1].sin();
    close(conserved.v, 1f64.sin(), 1e-13);
    assert!(conserved.sigma() < 1e-8 * t.out[0].sigma());
    assert!(t.out[0].correlation(&t.out[1]) < -0.999_999);
}

/// A speed measured to be within 2σ of c has no linear answer, and the kit says so.
#[test]
fn a_speed_near_light_is_not_linear() {
    let beta = Uncertain::<1>::source(0.999, 0.0007, 0);
    let t = through(|[b]| [gamma_of_speed(b).unwrap_or(f64::NAN)], &[beta]);
    assert!(!t.is_linear(0));
    // with exact derivatives the flag comes from the curvature: γ″/γ′ ≈ 3/(2(1 − β))
    let gamma = 1.0 / (1.0 - beta * beta).sqrt();
    close(
        gamma.nonlinearity(),
        1.5 * 0.0007 / 0.001 / 2f64.sqrt(),
        2e-3,
    );
    let mut buf = vec![0.0; 100_000];
    let mc = monte_carlo(
        |[b]| gamma_of_speed(b).unwrap_or(f64::NAN),
        &[beta],
        1,
        &mut buf,
    );
    // P(β > 1) = P(ξ > 1.43) = 7.7%: those draws are not physics, and they are counted
    assert!((mc.outside as f64 / 1e5 - 0.0766).abs() < 3e-3, "{mc:?}");
    // lopsided: the upper side is more than twice the lower
    assert!((mc.high - mc.median) / (mc.median - mc.low) > 2.0, "{mc:?}");
}

/// A whole worldline query as a black box: when did the light we see leave the ship, if its acceleration, its start
/// and our own clock are uncertain? The Monte Carlo is the judge.
#[test]
fn a_light_cone_query_takes_measured_inputs() {
    let yr = Units::YEARS;
    let seen = |[g, start, now]: [f64; 3]| {
        let ride = plan::line(
            plan::Start {
                t: start,
                tau: 0.0,
                x: Vec3::ZERO,
            },
            Vec3::new(4.2465, 0.0, 0.0),
            yr.accel_from_si(g),
            f64::INFINITY,
            0.0,
            0.0,
            yr.accel_from_si(g),
            None,
        )
        .unwrap();
        let mut segments = vec![Segment::rest(-1e3, start, Vec3::ZERO)];
        segments.extend(ride.pieces.iter().map(|p| p.seg));
        let ship = WorldlineBuf::new(segments, start, 0.0).unwrap();
        ship.view()
            .seen_from(Event::new(now, Vec3::ZERO))
            .unwrap()
            .0
    };
    // a and the start correlated, as they would be from one fit
    let [g, start, now] = Uncertain::<3>::correlated(
        [9.8, 0.0, 3.0],
        [[0.01, 0.0008, 0.0], [0.0008, 1e-4, 0.0], [0.0, 0.0, 1e-6]],
    )
    .unwrap();
    let t = through(|x| [seen(x)], &[g, start, now]);
    assert!(t.is_linear(0));
    let mut buf = vec![0.0; 40_000];
    let mc = monte_carlo(seen, &[g, start, now], 5, &mut buf);
    assert_eq!(mc.outside, 0);
    close(t.out[0].sigma(), mc.sigma, 0.015); // 0.35% is the sampling error
                                              // by hand: from rest, now = t_e + x(t_e): 1 = dt_e(1 + v), and the start shifts everything by one
    let te = t.out[0].v;
    let a = yr.accel_from_si(9.8);
    let v = a * te / f64::hypot(1.0, a * te);
    close(t.out[0].d[2], 1e-3 / (1.0 + v), 1e-6);
}
