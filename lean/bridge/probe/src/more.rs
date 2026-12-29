//! More of the kit's functions, mostly thin ones: each stands between a proved formula and its caller, and calls nothing
//! that `main.rs` does not already hold against the same proof, so what is asked here is whether it passes the right thing on.

use crate::{Args, Out, NONE};
use srkit_core::causal::{self, Causal, Clock, Resolution};
use srkit_core::conventions::Signature;
use srkit_core::frames;
use srkit_core::kinematics::{self, FourVector, Separation};
use srkit_core::lorentz::{Attitude, Lorentz, Quat};
use srkit_core::segment::{Burn, Circular, Hyperbolic, Inertial, Null, Segment, Steered};
use srkit_core::systems::{Charge, Dim, UnitSystem};
use srkit_core::time::{Duration, Timestamp};
use srkit_core::worldline::{Anchored, Worldline};
use srkit_core::{collide, optics, plan, rindler, rocket, roots, shoot, trip, Vec3};
use srkit_flrw::{redshift_at_scale_factor, scale_factor_at_redshift, Cosmology};
use srkit_gr::kerr::{self, Orbit};
use srkit_gr::{newtonian, schwarzschild};
use srkit_gravity::moving::Placement;
use srkit_gravity::{kepler as gkepler, nbody, Params, Scheme, System};

const FOREVER: f64 = 1e9;

fn dim(a: &mut Args) -> Dim {
    let mut z = || a.i() as i8;
    Dim {
        mass: z(),
        length: z(),
        time: z(),
        temperature: z(),
        charge: z(),
    }
}

fn powers(o: &mut Out, d: Dim) {
    for n in [d.mass, d.length, d.time, d.temperature, d.charge] {
        o.w(n);
    }
}

/// `false` if there is no such name.
pub fn call(name: &str, a: &mut Args, o: &mut Out) -> bool {
    match name {
        // the exact clock's other doors: ticks to the second, grid steps to the metre, emission, now, displacement
        "arrived" => {
            let res = Resolution::new(a.i() as u64, a.i() as u64).expect("resolution");
            let mut tick = || Timestamp::<8>::from_decimal(a.w()).expect("a tick");
            let (e, now) = (tick(), tick());
            let (dx, clock) = (a.grid(), Clock::<8>::new(res));
            let wait = now.signed_duration_since(e);
            let sign = |c: Causal| match c {
                Causal::Spacelike => -1,
                Causal::Null => 0,
                Causal::Timelike => 1,
            };
            o.w(causal::arrived_at(res, e, now, dx) as u8)
                .w(clock.arrived(e, now, dx) as u8)
                .w(causal::first_arrival_at(res, e, dx).expect("in range"))
                .w(clock.first_arrival(e, dx).expect("in range"))
                .w(clock.light_ticks(dx).expect("in range"))
                .w(sign(clock.classify(wait, dx)));
            // and at a millisecond and a metre
            o.w(causal::arrived(e, now, dx) as u8)
                .w(causal::first_arrival(e, dx).expect("in range"))
                .w(causal::light_ticks::<8>(dx).expect("in range"))
                .w(sign(causal::classify(wait, dx)));
        }
        "stationary" => {
            let mut tick = || Timestamp::<8>::from_decimal(a.w()).expect("a tick");
            let (e, now, d) = (tick(), tick(), tick().raw_ticks());
            o.w(e.stationary_arrival_metres(d).expect("in range"))
                .w(now.stationary_signal_arrived(e, d).expect("in range") as u8)
                .w(Duration::<8>::light_travel_time_metres(d).expect("in range"));
        }
        // intervals and signatures
        "interval" => {
            let (p, q) = (a.e(), a.e());
            o.n(p.interval2(q))
                .w(match p.separation(q) {
                    Separation::Timelike => 1,
                    Separation::Null => 0,
                    Separation::Spacelike => -1,
                })
                .w(p.can_reach(q) as u8);
            for s in [Signature::MostlyMinus, Signature::MostlyPlus] {
                o.n(s.interval2(p, q));
            }
        }
        "signature" => {
            let (v, w) = (a.e(), a.e());
            let (v, w) = (FourVector::new(v.t, v.x), FourVector::new(w.t, w.x));
            let both = [Signature::MostlyMinus, Signature::MostlyPlus];
            for (s, other) in [(both[0], both[1]), (both[1], both[0])] {
                let p = s.lower(v);
                let q = p.in_signature(other);
                let up = q.raise();
                o.n(p.t).v(p.x).n(q.t).v(q.x).n(up.t).v(up.x);
                o.n(p.contract(w)).n(s.dot(v, w));
                o.all(&[s.factor(other, 1), s.factor(other, 2), s.factor(s, 1)]);
            }
        }
        // one speed, one rapidity
        "speed" => {
            let (b, p, w) = (a.n(), a.n(), a.n());
            o.all(&[
                kinematics::gamma_of_speed(b).expect("slower than light"),
                kinematics::rapidity_of_speed(b),
                kinematics::speed_of_rapidity(p),
                kinematics::kinetic_per_rest_energy(p),
                rocket::kinetic_per_rest_energy(p),
                rocket::propellant_per_dry_mass(p, w),
                rindler::horizon_distance(p),
            ]);
        }
        "relative" => {
            let (v, u, n) = (a.v(), a.v(), a.v());
            let four = FourVector::velocity(u).expect("slower than light");
            o.v(kinematics::relative_velocity(v, u).expect("slower than light"));
            o.n(four.t).v(four.x);
            o.v(collide::reflect(u, n).expect("a normal"));
        }
        "null" => {
            let (t, x) = (a.n(), a.n());
            let (u, v) = frames::null_coordinates(t, x);
            let (t2, x2) = frames::from_null_coordinates(u, v);
            o.all(&[u, v, t2, x2]);
        }
        "contact" => {
            let mut ball = || collide::Ball {
                at: a.e(),
                u: a.v(),
                mass: a.n(),
                radius: a.n(),
            };
            let (p, q) = (ball(), ball());
            if let Some(c) = collide::contact(p, q).expect("finite") {
                o.w(c.immediate as u8)
                    .n(c.e1.t)
                    .v(c.e1.x)
                    .n(c.e2.t)
                    .v(c.e2.x);
                o.v(c.u1).v(c.u2).v(c.normal).n(c.cm_time);
            } else {
                o.w("none");
            }
        }
        // attitude: boost, rotation, a change of either, a vector in body axes
        "attitude" => {
            let (w, r, d, p) = (a.v(), a.v(), a.v(), a.e());
            let at = Attitude {
                rapidity: w,
                rotation: Quat::from_rotation_vector(r),
            };
            let p = FourVector::new(p.t, p.x);
            for q in [
                at.to_world(p),
                at.thrust(d).to_world(p),
                at.turn(d).to_world(p),
            ] {
                o.n(q.t).v(q.x);
            }
            let m = at.to_lorentz();
            let q = m.apply(p);
            o.n(q.t)
                .v(q.x)
                .v(m.rapidity())
                .n(m.four_velocity().t)
                .v(m.four_velocity().x);
            // a product a little off determinant 1 comes back to it
            let k = Lorentz::boost(w).then_after(Lorentz::rotation(r));
            let q = k.then_after(k).then_after(k).renormalized().apply(p);
            o.n(q.t).v(q.x);
        }
        "normalized" => {
            let q = Quat { w: a.n(), v: a.v() }.normalized();
            o.n(q.w).v(q.v);
        }
        "observe" => {
            let (p, x, y, z) = (a.n(), a.n(), a.n(), a.n());
            let s = optics::observe(p, x, y, z, true).expect("finite");
            let still = optics::observe(p, x, y, z, false).expect("finite");
            o.all(&[s.doppler, s.theta, s.theta_seen, s.forward, s.right, s.up]);
            o.all(&[still.doppler, still.theta_seen, still.forward]);
        }
        "remap" => {
            let (r, n) = (a.v(), a.v());
            let eye = optics::Aberration::new(r).expect("finite");
            let s = eye.apply(n).expect("finite");
            let b = eye.unapply(s.dir).expect("finite");
            o.v(s.dir).n(s.doppler).v(b.dir).n(b.doppler);
        }
        // motion
        "brake" => {
            let (x, n, p, ac) = (a.v(), a.v(), a.n(), a.n());
            let from = plan::Start {
                t: 1.0,
                tau: 2.0,
                x,
            };
            let (_, e, spent) = plan::brake(from, n, p, ac);
            o.all(&[e.t, e.tau]).v(e.x).v(e.v).n(spent);
        }
        "wedge" => {
            // thrust along x: α, φ₀, event -> pivot, last signal, can it be heard, the two margins
            let g = Hyperbolic::new(0.0, FOREVER, Vec3::ZERO, Vec3::X, a.n(), a.n());
            let (h, e, s) = (
                rindler::RindlerHorizon::of(&g),
                a.e(),
                Segment::Hyperbolic(g),
            );
            o.n(g.pivot().t).v(g.pivot().x);
            o.n(h.last_signal_time(e.x)).w(h.can_signal(e) as u8);
            o.n(s.horizon_margin(e, false).unwrap_or(NONE))
                .n(s.horizon_margin(e, true).unwrap_or(NONE));
            // at any angle
            let (u0, n, al) = (a.v(), a.v(), a.n());
            let g = Steered::from_proper_velocity(0.0, FOREVER, Vec3::ZERO, u0, n, al)
                .expect("steered");
            let s = Segment::Steered(g);
            o.n(s.horizon_margin(e, false).unwrap_or(NONE))
                .n(s.horizon_margin(e, true).unwrap_or(NONE));
        }
        "whole" => {
            // each kind of segment of duration T: its proper time and its largest speed
            let (end, v, p0, al, w, u0, n) = (a.n(), a.v(), a.n(), a.n(), a.n(), a.v(), a.v());
            let (o3, x) = (Vec3::ZERO, Vec3::X);
            let mut say = |s: Segment| {
                o.n(s.proper_duration()).n(s.vmax());
            };
            say(Segment::Inertial(Inertial::new(0.0, end, o3, v)));
            say(Segment::Hyperbolic(Hyperbolic::new(
                0.0, end, o3, x, al, p0,
            )));
            say(Segment::Burn(
                Burn::new(0.0, end, o3, x, p0, 0.1 * w / end, w).expect("fuel to spare"),
            ));
            say(Segment::Steered(
                Steered::from_proper_velocity(0.0, end, o3, u0, n, al.abs()).expect("steered"),
            ));
            say(Segment::Circular(Circular::new(
                0.0,
                end,
                o3,
                w,
                0.9 / w,
                x,
                Vec3::Y,
                p0,
            )));
            say(Segment::Null(Null::new(0.0, end, o3, x)));
        }
        "lightcone" => {
            // a coast of duration `long` and then a burn, along x through the origin at t = 0: rapidity, burn's α, event
            let (p, al, long, e) = (a.n(), a.n(), a.n(), a.e());
            let v = Vec3::X * p.tanh();
            let coast = Inertial::new(-long, 0.0, v * -long, v);
            let burn = Hyperbolic::new(0.0, FOREVER, Vec3::ZERO, Vec3::X, al, p);
            let mut segs = [
                Anchored::new(Segment::Inertial(coast), 0.0),
                Anchored::new(Segment::Hyperbolic(burn), 0.0),
            ];
            srkit_core::worldline::anchor(&mut segs, 0.0, 0.0);
            let line = Worldline::new(&segs).expect("a worldline");
            let (tau, far) = frames::light_cone_coordinates(&line, e).unwrap_or((NONE, NONE));
            o.n(tau).n(far);
            if let Some((t, s)) = line.seen_from(e) {
                o.n(t).v(s.x).v(s.v);
            } else {
                o.all(&[NONE; 7]);
            }
        }
        "clamped" => {
            let t = trip::Trip::new(a.n(), a.n(), a.n(), 0, false).expect("a trip");
            let s = a.n() * t.tau;
            let (q, r) = (t.state_clamped(s), t.state(s.clamp(0.0, t.tau)));
            o.all(&[q.u, r.u, q.v, r.v, q.t, r.t, q.x, r.x, q.phi, r.phi, q.dir]);
        }
        "shots" => {
            let (u, n, w) = (a.v(), a.v(), a.n());
            let v = shoot::projectile(u, n, w).expect("slower than light");
            o.v(v).v(shoot::light_direction(u, n).expect("a direction"));
            let (from, s, eye) = (a.v(), a.n(), a.v());
            o.n(shoot::front_speed(from, n, s, eye).expect("a direction"));
        }
        "sphere" => {
            let (from, v, centre, u, r) = (a.e(), a.v(), a.e(), a.v(), a.n());
            match shoot::sphere_entry(from, v, centre, u, r).expect("in range") {
                Some(e) => o.n(e.t).v(e.x),
                None => o.w("none"),
            };
        }
        "bisect" => {
            // t³ + p t − y, which rises for p ≥ 0
            let (p, y, lo, hi) = (a.n(), a.n(), a.n(), a.n());
            let f = |t: f64| t * (t * t + p) - y;
            o.n(roots::bisect(f, lo, hi, true))
                .n(roots::bisect(f, lo, hi, false));
        }
        "meets_at" => {
            let (w, u) = (a.v(), a.v());
            // 1 − v² of a proper velocity u, which is 1/(1 + u²)
            let q = 1.0 / (1.0 + u.norm_squared());
            let v = u * q.sqrt();
            o.n(roots::light_meets_line_at(w.norm_squared(), w.dot(v), q));
        }
        // units
        "dims" => {
            let (p, q, n) = (dim(a), dim(a), a.i() as i8);
            powers(o, p.times(q));
            powers(o, p.over(q));
            powers(o, p.pow(n));
            o.w(p.energy_power()).w(p.length_power());
        }
        "convert" => {
            let (gm, e, x) = (a.n(), a.n(), a.n());
            let d = dim(a);
            let (g, p) = (
                UnitSystem::of_mass(gm, Charge::Gaussian),
                UnitSystem::energy(e, Charge::Gaussian),
            );
            o.all(&[g.to_si(x, d), g.from_si(x, d), g.convert(x, d, &p)]);
            for s in [
                g,
                p,
                UnitSystem::planck(Charge::Gaussian),
                UnitSystem::light(srkit_core::units::Units { time_s: 3.0 }),
                UnitSystem::SI,
            ] {
                o.n(s.power_of_g(d)).n(s.power_of_epsilon0(d));
            }
        }
        // the expanding universe
        "history" => {
            // H₀, Ω_m, two times, redshift, scale factor, comoving distance, rapidity, thrust, temperature
            let c = Cosmology::per_year(a.n(), a.n()).expect("flat");
            let (t, t2, z, s) = (a.n(), a.n(), a.n(), a.n());
            let (chi, phi, al, warm) = (a.n(), a.n(), a.n(), a.n());
            let none = |x: Option<f64>| x.unwrap_or(NONE);
            o.all(&[
                c.comoving_distance(t, t2),
                c.comoving_distance_at_redshift(z),
                c.particle_horizon(t),
                c.particle_horizon_proper(t),
                c.event_horizon(t),
                none(c.last_contact_time(chi)),
                none(c.last_light_time(chi)),
                c.reach_volume_ratio(t2, t),
                scale_factor_at_redshift(z),
                redshift_at_scale_factor(s),
                c.scale_factor_at_equality(),
                c.ln_scale_factor(t),
                c.time_at_ln_scale_factor(s.ln()),
                c.hubble_at_scale_factor(s),
                c.time_at_redshift(z),
                c.lookback_time(z),
                c.redshift_between(t, t2),
                c.cmb_crossover_scale_factor(warm) * c.de_sitter_temperature(),
                c.cmb_crossover_time(warm * c.de_sitter_temperature()),
                c.lambda_tidal_acceleration(t),
                c.recession_speed(t, t2),
                c.de_sitter_recession_speed(t2),
                c.coasting_proper_velocity(phi, t, t2),
                c.coasting_rapidity(phi, t, t2),
                c.drag_limited_proper_velocity(al),
                c.drag_limited_gamma(al),
            ]);
        }
        // gravity
        "holes" => {
            let (m, s, r1, r2) = (a.n(), a.n(), a.n(), a.n());
            o.all(&[
                kerr::accretion_efficiency(s, Orbit::Prograde),
                kerr::accretion_efficiency(s, Orbit::Retrograde),
                newtonian::hohmann_transfer_time(m, r1, r2),
                schwarzschild::schwarzschild_radius(m),
                schwarzschild::photon_sphere_radius(m),
                schwarzschild::gravitational_redshift(m, r1, r2),
            ]);
        }
        "two_body" => {
            let (g, m1, x1, v1) = (a.n(), a.n(), a.v(), a.v());
            let (m2, x2, v2, dt) = (a.n(), a.v(), a.v(), a.n());
            let s = |x, v| gkepler::State { x, v };
            let (p, q) = gkepler::two_body(g, m1, s(x1, v1), m2, s(x2, v2), dt);
            o.v(p.x).v(p.v).v(q.x).v(q.v);
        }
        "anomaly" => {
            let s = gkepler::state_from_anomaly(a.n(), a.n(), a.n(), a.n());
            o.v(s.x).v(s.v);
        }
        "placement" => {
            // c, velocity, t₀, x₀, event
            let (c, v, t0, x0, t, x) = (a.n(), a.v(), a.n(), a.v(), a.n(), a.v());
            let s = System::new(Params::newtonian(1.0, c), Vec::new());
            let p = Placement::new(&s, v, t0, x0, 1e-3, Scheme::Leapfrog).expect("slower than c");
            let (t1, x1) = p.to_rest(t, x);
            let (t2, x2) = p.to_global(t, x);
            o.n(t1).v(x1).n(t2).v(x2);
        }
        "eih_corrections" => {
            let (g, b) = (a.n(), a.bodies());
            let mut out = vec![Vec3::ZERO; b.len()];
            nbody::eih_corrections(g, &b, &mut out);
            for value in out {
                o.v(value);
            }
        }
        "totals" => {
            let (g, c, b) = (a.n(), a.n(), a.bodies());
            let p = Params::newtonian(g, c).with_1pn();
            o.n(nbody::energy_1pn(&p, &b));
            let mut acc = vec![Vec3::ZERO; b.len()];
            nbody::accelerations(&p, &b, &mut acc);
            acc.iter().for_each(|x| {
                o.v(*x);
            });
            let mut s = System::new(p, b);
            let (x, v) = s.centre_of_mass();
            o.n(s.mass())
                .v(x)
                .v(v)
                .v(s.momentum())
                .v(s.angular_momentum());
            s.to_centre_of_mass_frame();
            s.bodies.iter().for_each(|b| {
                o.v(b.x).v(b.v);
            });
        }
        _ => return false,
    }
    true
}
