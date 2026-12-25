//! `name arg arg ...` on each input line, the kit's result on each output line, to the bit. Nothing is computed here.

mod more;

use srkit_core::causal::{self, Causal, GridVec, Resolution};
use srkit_core::kinematics::{self, Event, FourVector};
use srkit_core::lorentz::{self, Lorentz, Quat};
use srkit_core::segment::{Burn, Hyperbolic, Segment, Steered};
use srkit_core::systems::{Charge, Dim, UnitSystem};
use srkit_core::time::{Duration, Timestamp};
use srkit_core::uncertain::{through, Uncertain};
use srkit_core::{
    body, collide, frames, kepler, optics, orbit, plan, reach, rindler, rocket, roots, shoot, trip,
    Vec3,
};
use srkit_flrw::Cosmology;
use srkit_gr::kerr::{self, Orbit};
use srkit_gr::{hawking, newtonian, schwarzschild, weak_field};
use srkit_gravity::kepler as gkepler;
use srkit_gravity::{nbody, Body, Params, Scheme, System};
use std::io::{BufRead, Write};

/// Takes arguments from the front.
struct Args<'a>(std::vec::IntoIter<&'a str>);
impl Args<'_> {
    fn w(&mut self) -> &str {
        self.0.next().expect("an argument")
    }
    fn n(&mut self) -> f64 {
        self.w().parse().expect("a number")
    }
    fn i(&mut self) -> i128 {
        self.w().parse().expect("an integer")
    }
    fn v(&mut self) -> Vec3 {
        Vec3::new(self.n(), self.n(), self.n())
    }
    fn e(&mut self) -> Event {
        Event::new(self.n(), self.v())
    }
    fn grid(&mut self) -> GridVec {
        GridVec::new(self.i(), self.i(), self.i())
    }
    fn bodies(&mut self) -> Vec<Body> {
        let n = self.i();
        (0..n)
            .map(|_| Body::new(self.n(), self.v(), self.v()))
            .collect()
    }
}

#[derive(Default)]
struct Out(Vec<String>);
impl Out {
    fn n(&mut self, x: f64) -> &mut Self {
        self.0.push(format!("{x:?}"));
        self
    }
    fn v(&mut self, v: Vec3) -> &mut Self {
        v.to_array().iter().for_each(|x| {
            self.n(*x);
        });
        self
    }
    fn all(&mut self, xs: &[f64]) -> &mut Self {
        xs.iter().for_each(|x| {
            self.n(*x);
        });
        self
    }
    fn w(&mut self, x: impl ToString) -> &mut Self {
        self.0.push(x.to_string());
        self
    }
}

const NONE: f64 = f64::NAN;

fn call(name: &str, a: &mut Args, o: &mut Out) {
    match name {
        // the exact clock, in 512 bits
        "clock" => {
            // ticks to the second, grid steps to the metre, wait, displacement -> decision, first tick
            let res = Resolution::new(a.i() as u64, a.i() as u64).expect("resolution");
            let (dt, dx) = (
                Duration::<8>::from_decimal(a.w()).expect("a wait"),
                a.grid(),
            );
            o.w(match causal::classify_at(res, dt, dx) {
                Causal::Spacelike => -1,
                Causal::Null => 0,
                Causal::Timelike => 1,
            });
            o.w(causal::light_ticks_at::<8>(res, dx).expect("in range"));
        }
        "settle" => {
            // a receiver at (offset + step n)/scale grid steps, to nearest, n ticks after emission; estimate, guard
            let (num, step, scale) = (a.i(), a.i(), a.i());
            let (est, guard) = (a.i() as u64, a.i() as u32);
            let zero = Timestamp::<8>::from_ticks(0);
            let r = causal::settle_arrival_at(
                Resolution::NANOSECOND_MILLIMETRE,
                zero,
                Timestamp::from_ticks(est),
                guard,
                |t| {
                    let n: i128 = t.to_string().parse().expect("small");
                    Ok(GridVec::new((num + step * n + scale / 2) / scale, 0, 0))
                },
            );
            o.w(r.expect("settled"));
        }
        "light_ms" => {
            let d = Timestamp::<8>::from_decimal(a.w()).expect("metres");
            o.w(Duration::<8>::light_travel_time_metres(d.raw_ticks()).expect("in range"));
        }
        // boosts and collisions
        "boost" => {
            let (w, t, x) = (a.v(), a.n(), a.v());
            let (t2, x2) = collide::boost_event(w, t, x);
            o.n(collide::gamma_of(w)).n(t2).v(x2);
        }
        "boost_rapidity" => {
            let (r, t, x) = (a.v(), a.n(), a.v());
            let p = FourVector::new(t, x).boost_rapidity(r);
            o.n(p.t).v(p.x);
        }
        "boost_velocity" => {
            let (b, t, x) = (a.v(), a.n(), a.v());
            let p = FourVector::new(t, x).boost(b).expect("slower than light");
            o.n(kinematics::gamma(b).expect("as above")).n(p.t).v(p.x);
        }
        "frames" => {
            let (w, u) = (a.v(), a.v());
            o.v(collide::to_frame(w, u))
                .v(collide::from_frame(w, u))
                .n(collide::gamma_rel_minus_one(w, u));
        }
        "compose" => {
            let (v, u, n) = (a.v(), a.v(), a.v());
            o.v(kinematics::compose_velocities(v, u).expect("slower than light"));
            o.n(kinematics::doppler_factor(v, u, n).expect("as above"));
        }
        "collision" => {
            let (m1, u1, m2, u2, n) = (a.n(), a.v(), a.n(), a.v(), a.v());
            let (_, _, _, w) = collide::centre_of_momentum(m1, u1, m2, u2).expect("masses");
            let (v1, v2) = collide::elastic(m1, u1, m2, u2, n).expect("a unit normal");
            o.v(w).v(v1).v(v2);
        }
        // light
        "seen_direction" => {
            let (r, n) = (a.v(), a.v());
            let s = optics::aberrate(r, n).expect("finite");
            let b = optics::deaberrate(r, s.dir).expect("finite");
            o.v(s.dir)
                .n(s.doppler)
                .v(b.dir)
                .n(optics::emission_distance(3.0, s.doppler));
        }
        "aberrate_angle" => {
            let (t, p) = (a.n(), a.n());
            o.n(kinematics::aberrate_angle(t, p))
                .n(kinematics::speed_shortfall(p))
                .n(kinematics::doppler_of_rapidity(p));
        }
        "playback" => {
            o.n(optics::playback(a.v(), a.v(), a.v()));
        }
        "doppler_denominator" => {
            o.n(body::doppler_denominator(a.v(), a.v()));
        }
        "point_at" => {
            // rapidity, offset, wait -> where, and what its clock reads
            let b = body::RigidBody::inertial(
                0.0,
                Vec3::ZERO,
                a.v(),
                Quat::from_rotation_vector(Vec3::ZERO),
            );
            let p = b.point_at(a.v(), a.n()).expect("always there");
            o.v(p.x).n(p.tau);
        }
        "born_cone" => {
            // event, ρ, distance off the line; pivot at the origin, n along x
            let (e, rho, y) = (a.e(), a.n(), a.n());
            o.n(body::born_cone(
                e,
                Event::new(0.0, Vec3::ZERO),
                Vec3::X,
                rho,
                Vec3::new(0.0, y, 0.0),
            )
            .unwrap_or(NONE));
        }
        "meets" => {
            let (w, v) = (a.v(), a.v());
            let (ww, wv, vv) = (w.norm_squared(), w.dot(v), v.norm_squared());
            o.n(roots::light_meets_line(ww, wv, vv));
            o.n(
                shoot::light_intercept(Event::new(0.0, Vec3::ZERO), Event::new(0.0, w), v)
                    .expect("slower than light")
                    .t,
            );
        }
        "scatter_front" => {
            let (n, e) = (a.v(), a.e());
            o.n(shoot::scatter_front(Event::new(0.0, Vec3::ZERO), n, e)
                .expect("finite")
                .unwrap_or(NONE));
        }
        "radar" => {
            // the light-cone coordinates of an event, for a body at rest in a frame of this rapidity through the origin
            let (r, e) = (a.v(), a.e());
            let f = frames::RestFrame {
                origin: Event::new(0.0, Vec3::ZERO),
                rapidity: r,
            };
            let q = f.coordinates(e);
            o.n(q.t).v(q.x);
        }
        // motion
        "steps" => {
            let (p, d) = (a.n(), a.n());
            o.n(srkit_core::segment::d_sinh(p, d))
                .n(srkit_core::segment::d_cosh(p, d))
                .n(plan::cosh_m1(p))
                .n(plan::acosh1p(d.abs()));
        }
        "hyperbolic" => {
            // α, φ₀, proper time, event -> time, place along x, and the light-cone times (reception, emission)
            let (al, p0, s, e) = (a.n(), a.n(), a.n(), a.e());
            let g = Hyperbolic::new(0.0, 1e9, Vec3::ZERO, Vec3::X, al, p0);
            let q = Segment::Hyperbolic(g).at_tau(s);
            o.n(q.t).n(q.x.x).n(q.phi);
            o.n(g.cone_closed_form(e, false).unwrap_or(NONE))
                .n(g.cone_closed_form(e, true).unwrap_or(NONE));
        }
        "steered" => {
            let (u0, n, al, s, e) = (a.v(), a.v(), a.n(), a.n(), a.e());
            let g =
                Steered::from_proper_velocity(0.0, 1e9, Vec3::ZERO, u0, n, al).expect("steered");
            let q = Segment::Steered(g).at_tau(s);
            o.n(q.t).v(q.x);
            o.n(g.cone_closed_form(e, false).unwrap_or(NONE))
                .n(g.cone_closed_form(e, true).unwrap_or(NONE));
        }
        "burn" => {
            // φ₀, first acceleration, exhaust speed, proper time -> mass left, acceleration, rapidity, time, place
            let (p0, al, w, s) = (a.n(), a.n(), a.n(), a.n());
            let g = Burn::new(0.0, 1e300, Vec3::ZERO, Vec3::X, p0, al, w).expect("burn");
            let q = Segment::Burn(g).at_tau(s);
            o.n(g.mass_fraction(s))
                .n(g.acceleration(s))
                .n(q.phi)
                .n(q.t)
                .n(q.x.x);
        }
        "circle" => {
            // r, ω, angle at t = -64, event -> light received and sent (times), by the search
            let (r, om, a0, e) = (a.n(), a.n(), a.n(), a.e());
            let g = Segment::circular(-64.0, 64.0, Vec3::ZERO, r, om, Vec3::X, Vec3::Y, a0);
            o.n(g.recv(e, -64.0, 64.0).unwrap_or(NONE))
                .n(g.send(e, -64.0, 64.0).unwrap_or(NONE));
        }
        "orbit" => {
            let (r, acc) = (a.n(), a.n());
            let c = orbit::CircularOrbit::from_radius_acceleration(r, acc);
            o.all(&[
                c.gamma,
                c.beta,
                c.sagnac(),
                c.thomas_precession_per_lap(),
                c.doppler_range().0,
                c.doppler_range().1,
            ]);
        }
        "flip" => {
            let (d, ac) = (a.n(), a.n());
            let t = reach::flip_burn_tau(d, ac);
            o.n(t)
                .n(reach::flip_burn_distance(t, ac))
                .n(trip::FlipBurn::new(d, ac).expect("a trip").t);
        }
        "line" => {
            // length, a, b, φ₀, φ₁ -> peak rapidity
            let (l, ac, b, p0, p1) = (a.n(), a.n(), a.n(), a.n(), a.n());
            let s = plan::Start {
                t: 0.0,
                tau: 0.0,
                x: Vec3::ZERO,
            };
            let r = plan::line(
                s,
                Vec3::new(l, 0.0, 0.0),
                ac,
                f64::INFINITY,
                p0,
                p1,
                b,
                None,
            );
            o.n(r.map_or(NONE, |r| r.phi_peak));
        }
        "rocket" => {
            let (p, w, e) = (a.n(), a.n(), a.n());
            let m = rocket::mass_ratio(p, w);
            o.n(m)
                .n(rocket::rapidity_of_mass_ratio(m, w))
                .n(rocket::sail_rapidity(e));
        }
        "horizon" => {
            // α, φ₀, event -> margins to be heard by the ship and to hear it
            let g = Hyperbolic::new(0.0, 1e9, Vec3::ZERO, Vec3::X, a.n(), a.n());
            let (h, e) = (rindler::RindlerHorizon::of(&g), a.e());
            o.n(h.margin(e)).n(h.margin_to_be_seen(e));
        }
        "trip" => {
            // distance, acceleration, cap on γ, proper time, event -> one leg's plan, state, light received and sent
            let t = trip::Trip::new(a.n(), a.n(), a.n(), 0, false).expect("a trip");
            let (s, e, x, y) = (a.n() * t.tau, a.n(), a.n(), a.n());
            let q = t.state(s);
            o.all(&[
                t.leg.phc,
                t.leg.ta,
                t.leg.tc,
                s,
                q.u,
                q.v,
                t.tau_of_u(q.u),
                t.tau_of_v(q.v),
            ]);
            o.n(t.light_cone_tau(e, x, y, false).unwrap_or(NONE))
                .n(t.light_cone_tau(e, x, y, true).unwrap_or(NONE));
        }
        // roots
        "newton" => {
            // which function, its parameter, target, lo, hi, guess
            let (k, p, y, lo, hi, g) = (a.i(), a.n(), a.n(), a.n(), a.n(), a.n());
            o.n(roots::newton(
                |t| match k {
                    0 => (t + p * t.sin() - y, 1.0 + p * t.cos()),
                    _ => (
                        t + p * (1.0 + t * t).sqrt() - y,
                        1.0 + p * t / (1.0 + t * t).sqrt(),
                    ),
                },
                lo,
                hi,
                g,
            ));
        }
        // SL(2, C)
        "lorentz" => {
            let (w1, w2, r, e) = (a.v(), a.v(), a.v(), a.e());
            let m = Lorentz::boost(w1)
                .then_after(Lorentz::rotation(r))
                .then_after(Lorentz::boost(w2));
            let p = m.apply(FourVector::new(e.t, e.x));
            let (b, t) = lorentz::wigner(w1, w2);
            let q = m.inverse().apply(p);
            o.n(p.t).v(p.x).v(b).v(t).n(q.t).v(q.x);
        }
        "wigner_angle" => {
            o.n(lorentz::wigner_angle(a.n(), a.n(), a.n()));
        }
        "quat" => {
            let (r, s, p) = (a.v(), a.v(), a.v());
            let (q, k) = (Quat::from_rotation_vector(r), Quat::from_rotation_vector(s));
            let z = q.then_after(k);
            o.n(z.w).v(z.v).v(z.rotate(p)).v(q.rotation_vector());
        }
        // Kepler
        "kepler" => {
            let (m, e) = (a.n(), a.n());
            let big = kepler::eccentric_anomaly(m, e);
            let (x, y) = kepler::position_in_plane(big, e);
            o.all(&[big, x, y, kepler::true_anomaly(big, e)]);
        }
        "propagate" => {
            let (mu, x, v, dt) = (a.n(), a.v(), a.v(), a.n());
            let s = gkepler::propagate(mu, x, v, dt);
            let e = gkepler::elements(mu, x, v);
            o.v(s.x).v(s.v).n(1.0 / e.a).n(e.e).n(e.p);
        }
        "stumpff" => {
            let (c, s) = gkepler::stumpff(a.n());
            o.n(c).n(s);
        }
        "nbody" => {
            // G, softening, dt, bodies -> accelerations, energy, and all bodies after a Yoshida step
            let (g, eps, dt, b) = (a.n(), a.n(), a.n(), a.bodies());
            let mut p = Params::newtonian(g, 1e3);
            p.softening = eps;
            let mut acc = vec![Vec3::ZERO; b.len()];
            nbody::accelerations(&p, &b, &mut acc);
            acc.iter().for_each(|x| {
                o.v(*x);
            });
            o.n(nbody::energy_newtonian(&p, &b));
            let mut s = System::new(p, b);
            s.step(dt, Scheme::Yoshida4);
            s.bodies.iter().for_each(|b| {
                o.v(b.x).v(b.v);
            });
        }
        // the expanding universe
        "flrw" => {
            // H₀, Ω_m, t₁, t₂, u, α, comoving distance
            let c = Cosmology::per_year(a.n(), a.n()).expect("flat");
            let (t, t2, u, al, chi) = (a.n(), a.n(), a.n(), a.n(), a.n());
            let none = |x: Option<f64>| x.unwrap_or(NONE);
            o.all(&[
                c.scale_factor(t),
                c.hubble(t),
                c.time_at_scale_factor(c.scale_factor(t)),
                c.age(),
                c.conformal_time(t),
                c.conformal_time_remaining(t),
                c.scale_factor_integral(t2) - c.scale_factor_integral(t),
                c.thrust_proper_velocity(u, al, t, t2),
                c.coasting_gamma((1.0 + u * u).sqrt(), t, t2),
                c.de_sitter_thrust_proper_velocity(u, al, t2 - t),
                c.de_sitter_thrust_proper_time(u, al, t2 - t),
                none(c.light_arrival_time(t, chi)),
                c.last_light_gain(al * 1e12),
            ]);
        }
        // general relativity, closed forms
        "kerr" => {
            // a gravitational radius's worth of mass, spin, r/M, polar angle
            let (m, s, r, th) = (a.n(), a.n(), a.n(), a.n());
            let gm = srkit_gr::gravitational_radius(m);
            let r = r * gm;
            o.all(&[
                gm,
                kerr::outer_horizon_radius(m, s),
                kerr::inner_horizon_radius(m, s),
                kerr::ergosphere_radius(m, s, th),
                kerr::horizon_angular_velocity(m, s),
                kerr::irreducible_mass(m, s) / m,
                kerr::extractable_energy_fraction(s),
                kerr::static_dtau_dt(m, s, r, th),
                kerr::zamo_angular_velocity(m, s, r, th),
                kerr::zamo_dtau_dt(m, s, r, th),
                kerr::marginally_bound_radius(m, s, Orbit::Prograde),
            ]);
            for w in [Orbit::Prograde, Orbit::Retrograde] {
                o.all(&[
                    kerr::photon_orbit_radius(m, s, w),
                    kerr::isco_radius(m, s, w),
                    kerr::isco_specific_energy(s, w),
                    kerr::isco_specific_angular_momentum(m, s, w),
                    kerr::isco_dt_dtau(s, w),
                    kerr::circular_orbit_dt_dtau(m, s, w, r),
                    kerr::circular_orbit_specific_energy(m, s, w, r),
                    kerr::circular_orbit_specific_angular_momentum(m, s, w, r),
                    kerr::circular_orbit_angular_velocity(m, s, w, r),
                ]);
            }
        }
        "weak" => {
            // mass, r₁, r₂, impact parameter, speed on the ground
            let (m, r1, r2, b, v) = (a.n(), a.n(), a.n(), a.n(), a.n());
            o.all(&[
                srkit_gr::gravitational_radius(m),
                srkit_gr::gravitational_parameter(m),
                weak_field::shapiro_delay_leg(m, r1, b),
                weak_field::shapiro_delay_between(
                    m,
                    r1,
                    r2,
                    ((r1 - b) * (r1 + b)).sqrt() + ((r2 - b) * (r2 + b)).sqrt(),
                ),
                weak_field::shapiro_delay(m, r1, r2, b),
                weak_field::deflection_angle(m, b),
                weak_field::einstein_angle(m, r1, r1 + r2, r2),
                weak_field::static_rate_offset(m, r1),
                weak_field::circular_orbit_rate_offset(m, r1),
                weak_field::orbit_vs_surface_rate_offset(m, r1, b, v),
                schwarzschild::circular_orbit_dt_dtau(m, r1),
                newtonian::circular_speed(m, r1),
                newtonian::escape_speed(m, r1),
                newtonian::circular_period(m, r1),
                newtonian::synodic_period(r1, r2),
                newtonian::hohmann_delta_v(m, r1, r2).departure,
                newtonian::binding_energy_uniform_sphere(m, r1),
            ]);
        }
        "hawking" => {
            let (m, e) = (a.n(), hawking::EmissionModel::Coefficient(a.n()));
            let t = hawking::lifetime(m, e);
            o.n(hawking::mass_loss_rate(m, e))
                .n(t)
                .n(hawking::mass_for_lifetime(t, e));
        }
        "series" => {
            // two series in two sources (v, d1, d2, h11, h12, h22) and f, f1, f2 -> product, quotient, map
            let mut u = || {
                let (v, d, h, m) = (a.n(), [a.n(), a.n()], a.n(), a.n());
                let h = [[h, m], [m, a.n()]];
                Uncertain::<2> { v, d, h }
            };
            let (x, y) = (u(), u());
            for r in [x * y, x / y, x.map(a.n(), a.n(), a.n())] {
                o.all(&[r.v, r.d[0], r.d[1], r.h[0][0], r.h[0][1], r.h[1][1]]);
            }
        }
        "differences" => {
            // a quartic's Taylor coefficients, and the mixed ones xy, xy², xyz, x²y² -> what `through` finds
            let c = [a.n(), a.n(), a.n(), a.n(), a.n()];
            let (m, s, w, u) = (a.n(), a.n(), a.n(), a.n());
            let xi = Uncertain::independent([0.0; 3], [1.0; 3]);
            let quartic =
                |x: f64| c[0] + x * (c[1] + x / 2.0 * (c[2] + x / 3.0 * (c[3] + x / 4.0 * c[4])));
            let mixed = |[x, y, z]: [f64; 3]| x * y * (m + s * y / 2.0 + w * z + u * x * y / 4.0);
            let t = through(|p| [quartic(p[0]) + mixed(p)], &xi);
            let r = t.out[0];
            o.all(&[r.d[0], r.h[0][0], r.h[0][1], t.higher[0]]);
        }
        "units" => {
            // charge (0 Gaussian), length, energy, dimension -> sizes in geometrised, particle and Planck units
            let q = match a.i() {
                0 => Charge::Gaussian,
                _ => Charge::HeavisideLorentz,
            };
            let (l, e) = (a.n(), a.n());
            let mut z = || a.i() as i8;
            let d = Dim {
                mass: z(),
                length: z(),
                time: z(),
                temperature: z(),
                charge: z(),
            };
            for s in [
                UnitSystem::geometrised(l, q),
                UnitSystem::energy(e, q),
                UnitSystem::planck(q),
            ] {
                o.n(s.unit(d));
            }
        }
        _ => {
            if !more::call(name, a, o) {
                o.w("unknown");
            }
        }
    }
}

fn main() {
    let out = std::io::stdout();
    let mut out = std::io::BufWriter::new(out.lock());
    for line in std::io::stdin().lock().lines() {
        let line = line.expect("input");
        let words: Vec<&str> = line.split_whitespace().collect();
        if let Some((name, rest)) = words.split_first() {
            let mut o = Out::default();
            call(name, &mut Args(rest.to_vec().into_iter()), &mut o);
            writeln!(out, "{}", o.0.join(" ")).expect("output");
        }
    }
}
