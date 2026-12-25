//! One line in (`name arg arg ...`), one line out: the kit's own compiled functions, for `../cas.py` to compare.

use srkit_core::kinematics::Event;
use srkit_core::lorentz::{Attitude, Quat};
use srkit_core::segment::{Burn, Segment, Steered};
use srkit_core::systems::{Charge, Dim, UnitSystem};
use srkit_core::uncertain::{through, Uncertain};
use srkit_core::units::Units;
use srkit_core::worldline::WorldlineBuf;
use srkit_core::{frames, kepler, orbit, plan, reach, trip, Vec3};
use srkit_flrw::Cosmology;
use srkit_gr::{hawking, weak_field};
use srkit_gravity::view::{seen, History};
use srkit_gravity::{nbody, Body, Params, Placement, Propagation, Scheme, System};
use srkit_log::EventLog;
use std::io::{BufRead, Write};

type Out = Vec<String>;

fn f(v: &[f64]) -> Out {
    v.iter().map(|x| format!("{x:?}")).collect()
}

/// Takes arguments from the front.
struct Args<'a>(&'a [f64]);
impl Args<'_> {
    fn n(&mut self) -> f64 {
        let x = self.0[0];
        self.0 = &self.0[1..];
        x
    }
    fn v(&mut self) -> Vec3 {
        Vec3::new(self.n(), self.n(), self.n())
    }
    fn e(&mut self) -> Event {
        Event::new(self.n(), self.v())
    }
    fn bodies(&mut self) -> Vec<Body> {
        let n = self.n() as usize;
        (0..n)
            .map(|_| Body::new(self.n(), self.v(), self.v()))
            .collect()
    }
    fn params(&mut self) -> Params {
        // c, g, order (0 or 1), propagation (0 instant, 1 retarded, 2 extrapolated)
        let (c, g) = (self.n(), self.n());
        let mut p = Params::newtonian(g, c);
        if self.n() != 0.0 {
            p = p.with_1pn();
        }
        match self.n() as i32 {
            1 => p.with_propagation(Propagation::Retarded),
            2 => p.with_propagation(Propagation::Extrapolated),
            _ => p,
        }
    }
    fn scheme(&mut self) -> Scheme {
        if self.n() == 0.0 {
            Scheme::Leapfrog
        } else {
            Scheme::Yoshida4
        }
    }
    fn segment(&mut self) -> Segment {
        let (kind, t0, t1) = (self.n() as i32, self.n(), self.n());
        match kind {
            0 => Segment::rest(t0, t1, self.v()),
            1 => Segment::inertial(t0, t1, self.v(), self.v()),
            2 => Segment::hyperbolic(t0, t1, self.v(), self.v(), self.n(), self.n()),
            3 => Segment::circular(
                t0,
                t1,
                self.v(),
                self.n(),
                self.n(),
                Vec3::X,
                Vec3::Y,
                self.n(),
            ),
            4 => Segment::Steered(
                Steered::from_proper_velocity(t0, t1, self.v(), self.v(), self.v(), self.n())
                    .expect("steered"),
            ),
            _ => Segment::Burn(
                Burn::new(t0, t1, self.v(), self.v(), self.n(), self.n(), self.n()).expect("burn"),
            ),
        }
    }
}

fn push(out: &mut Vec<f64>, v: Vec3) {
    out.extend(v.to_array());
}

fn call(name: &str, a: &[f64]) -> Out {
    let mut a = Args(a);
    let mut o: Vec<f64> = vec![];
    match name {
        "eih" => {
            // params, bodies -> corrections (times c²), whole accelerations, energy
            let p = a.params();
            let b = a.bodies();
            let mut out = vec![Vec3::ZERO; b.len()];
            nbody::eih_corrections(p.g, &b, &mut out);
            out.iter().for_each(|v| push(&mut o, *v));
            nbody::accelerations(&p, &b, &mut out);
            out.iter().for_each(|v| push(&mut o, *v));
            o.push(nbody::energy_1pn(&p, &b));
        }
        "nbody" => {
            // params, scheme, dt, steps, bodies -> t, bodies, energy
            let (p, s, dt, n) = (a.params(), a.scheme(), a.n(), a.n() as usize);
            let mut sys = System::new(p, a.bodies());
            sys.run(dt, n, s);
            o.push(sys.t);
            for b in &sys.bodies {
                push(&mut o, b.x);
                push(&mut o, b.v);
            }
            o.push(sys.energy());
        }
        "view" => {
            // params, scheme, dt, steps, body i, observer (t, x), observer v, bodies
            let (p, s, dt, n, i) = (
                a.params(),
                a.scheme(),
                a.n(),
                a.n() as usize,
                a.n() as usize,
            );
            let (e, v) = (a.e(), a.v());
            let mut sys = System::new(p, a.bodies());
            let mut h = History::new(sys.bodies.len());
            h.record(&sys);
            for _ in 0..n {
                sys.step(dt, s);
                h.record(&sys);
            }
            match seen(&h, i, e.t, e.x, v, p.c) {
                None => return vec!["none".into()],
                Some(k) => {
                    o.push(k.emitted.t);
                    push(&mut o, k.emitted.x);
                    push(&mut o, k.emitted.v);
                    push(&mut o, k.direction_global);
                    push(&mut o, k.direction);
                    o.extend([k.distance, k.doppler]);
                    let (x, v) = h.state(i, k.emitted.t).expect("in the span");
                    push(&mut o, x);
                    push(&mut o, v);
                }
            }
        }
        "advance" => {
            // params, dt, tolerance, bodies -> t, bodies, force evaluations, steps
            let (p, dt, tol) = (a.params(), a.n(), a.n());
            let mut sys = System::new(p, a.bodies());
            let Ok(w) = sys.advance(dt, tol, 50_000_000) else {
                return vec!["err".into()];
            };
            o.push(sys.t);
            for b in &sys.bodies {
                push(&mut o, b.x);
                push(&mut o, b.v);
            }
            o.extend([w.evals as f64, w.steps as f64]);
        }
        "placed" => {
            // params, V, t0, x0, dt, t, bodies in the rest frame -> per body: rest time, global x, global v
            let (p, v, t0, x0, dt, t) = (a.params(), a.v(), a.n(), a.v(), a.n(), a.n());
            let mut sys = System::new(p, a.bodies());
            let mut pl = Placement::new(&sys, v, t0, x0, dt, Scheme::Yoshida4).expect("placement");
            let b = pl.bodies_at(&mut sys, t).expect("bodies");
            for (i, b) in b.iter().enumerate() {
                o.push(pl.rest_state(i, t).expect("state").0);
                push(&mut o, b.x);
                push(&mut o, b.v);
            }
        }
        "flrw" => {
            // H0, Ωm, t, chi, area, u, alpha, dt
            let c = Cosmology::per_year(a.n(), a.n()).expect("cosmology");
            let (t, chi, area, u, al, dt) = (a.n(), a.n(), a.n(), a.n(), a.n(), a.n());
            let none = |x: Option<f64>| x.unwrap_or(f64::NAN);
            o.extend([
                c.scale_factor(t),
                c.conformal_time(t),
                c.conformal_time_remaining(t),
                c.conformal_time_limit(),
                c.scale_factor_integral(t),
                none(c.time_at_conformal_time(c.conformal_time(t))),
                none(c.time_at_conformal_time_remaining(c.conformal_time_remaining(t))),
                none(c.light_arrival_time(t, chi)),
                none(c.light_emission_time(t, chi)),
                none(c.last_reply_time(chi)),
                c.event_horizon_proper(t),
                c.reachable_share_of_observable(t),
                c.reach_mass(t),
                c.last_light_gain(area),
                c.de_sitter_thrust_proper_time(u, al, dt),
                c.de_sitter_thrust_proper_velocity(u, al, dt),
                c.conformal_time_at_scale_factor(c.scale_factor(t)),
                none(c.light_reception(c.conformal_time(t), chi).map(|r| r.time)),
            ]);
        }
        "gr" => {
            // M, b, α
            let (m, b, al) = (a.n(), a.n(), a.n());
            o.extend([
                weak_field::deflection_angle(m, b),
                hawking::mass_loss_rate(m, hawking::EmissionModel::Coefficient(al)),
            ]);
        }
        "attitude" => {
            // rapidity, rotation vector, photon direction
            let (w, r, k) = (a.v(), a.v(), a.v());
            let q = Quat::from_rotation_vector(r);
            push(&mut o, q.rotation_vector());
            push(&mut o, Quat { w: -q.w, v: -q.v }.rotation_vector());
            let at = Attitude {
                rapidity: w,
                rotation: q,
            };
            let (n, d) = at.sky_to_body(k);
            push(&mut o, n);
            o.push(d);
            let (w2, r2) = at.to_lorentz().split();
            push(&mut o, w2);
            push(&mut o, r2);
            push(&mut o, k.perpendicular());
        }
        "worldline" => {
            // count, segments, anchor (t, τ), a time, an event
            let n = a.n() as usize;
            let segs: Vec<Segment> = (0..n).map(|_| a.segment()).collect();
            let (at, atau, t, e) = (a.n(), a.n(), a.n(), a.e());
            let buf = WorldlineBuf::new(segs, at, atau).expect("worldline");
            let w = buf.view();
            let tau = w.tau(t);
            o.extend([tau, w.t_of_tau(tau)]);
            push(&mut o, w.at(t).x);
            push(&mut o, w.at_tau(tau).x);
            let (r, s) = (w.recv(e), w.send(e));
            let radar = frames::radar(&w, e);
            o.extend([r, s, radar.time(), radar.distance()]);
            let mut log = EventLog::new();
            let id = log.append(e, 0u8);
            log.append(Event::new(e.t - 1.0, e.x), 1u8);
            log.append(Event::new(e.t + 1.0, e.x), 2u8);
            o.push(log.arrival(id, &w).expect("logged"));
            let known = log.known_by(&w, r);
            o.push(known.len() as f64);
            if let Some(k) = known.last() {
                o.extend([k.id.0 as f64, k.light_age(), k.tau_arrival]);
            }
        }
        "cone" => {
            // segment, event -> when it receives, when it sends (coordinate time; NaN if never on it),
            // then the closed form alone, received and sent
            let (g, e) = (a.segment(), a.e());
            let (t0, t1) = (g.t0(), g.t1());
            let none = |x: Option<f64>| x.unwrap_or(f64::NAN);
            o.extend([none(g.recv(e, t0, t1)), none(g.send(e, t0, t1))]);
            for past in [false, true] {
                o.push(none(match g {
                    Segment::Hyperbolic(g) => g.cone_closed_form(e, past),
                    Segment::Steered(g) => g.cone_closed_form(e, past),
                    _ => None,
                }));
            }
        }
        "reach" => match reach::reach(a.n(), a.n(), a.n(), a.n()) {
            Ok(Some(p)) => o.extend(p),
            Ok(None) => return vec!["none".into()],
            Err(_) => return vec!["err".into()],
        },
        "kepler" => o.push(kepler::eccentric_anomaly(a.n(), a.n())),
        "orbit" => {
            // r, β, a0, event
            let ob = orbit::CircularOrbit::from_radius_speed(a.n(), a.n());
            let (a0, e) = (a.n(), a.e());
            o.extend([
                ob.light_cone_tau(a0, e, false),
                ob.light_cone_tau(a0, e, true),
                ob.thomas_precession_per_lap(),
            ]);
        }
        "trip" => {
            // d, a, cap, stops, round, event t, along, across
            let cap = |x: f64| if x == 0.0 { f64::INFINITY } else { x };
            let (d, ac, c, st, rd) = (a.n(), a.n(), a.n(), a.n(), a.n());
            let tr = trip::Trip::new(d, ac, cap(c), st as u32, rd != 0.0).expect("trip");
            let (t, x, y) = (a.n(), a.n(), a.n());
            for send in [false, true] {
                let tau = tr.light_cone_tau(t, x, y, send).unwrap_or(f64::NAN);
                let s = tr.state(tau);
                o.extend([tau, s.t, s.x]);
            }
            o.push(tr.tau);
        }
        "entry" => {
            // start x, centre, r, β, a, cap rapidity, a0
            let (x, c, r, b, ac, cap, a0) = (a.v(), a.v(), a.n(), a.n(), a.n(), a.n(), a.n());
            let start = plan::Start {
                t: 0.0,
                tau: 0.0,
                x,
            };
            let opts = plan::EntryOptions {
                e1: None,
                a0: Some(a0),
                a_tangent: None,
            };
            let Some(e) = plan::orbit_entry(start, c, r, b, ac, cap, opts) else {
                return vec!["none".into()];
            };
            o.extend([f64::from(u8::from(e.from_inside)), e.end.t, e.end.tau]);
            push(&mut o, e.end.x);
            push(&mut o, e.end.v);
            push(&mut o, e.orb.e1);
            push(&mut o, e.orb.e2);
            o.extend([e.orb.a0, e.orb.omega, e.dphi]);
            let (_, end, dphi) = plan::orbit_exit(e.end.start(), e.end.v, ac);
            push(&mut o, end.x);
            push(&mut o, end.v);
            o.extend([end.t, end.tau, dphi, e.pieces.len() as f64]);
            for p in e.pieces.iter() {
                let (s, q) = (p.seg.at_tau(0.0), p.end());
                o.extend([s.t, p.tau0]);
                push(&mut o, s.x);
                push(&mut o, s.v);
                o.extend([q.t, q.tau]);
                push(&mut o, q.x);
                push(&mut o, q.v);
            }
        }
        "unit" => {
            // system, its free unit, charge (0 Gaussian, 1 Heaviside-Lorentz), dimension -> size, powers of G and eps0
            let (kind, x) = (a.n() as i32, a.n());
            let q = if a.n() == 0.0 {
                Charge::Gaussian
            } else {
                Charge::HeavisideLorentz
            };
            let u = match kind {
                0 => UnitSystem::light(Units::new(x)),
                1 => UnitSystem::geometrised(x, q),
                2 => UnitSystem::energy(x, q),
                3 => UnitSystem::planck(q),
                _ => UnitSystem::reduced_planck(q),
            };
            let d = Dim {
                mass: a.n() as i8,
                length: a.n() as i8,
                time: a.n() as i8,
                temperature: a.n() as i8,
                charge: a.n() as i8,
            };
            o.extend([u.unit(d), u.power_of_g(d), u.power_of_epsilon0(d)]);
        }
        "uncertain" => {
            // which function, means, covariance -> its series by the rules, its series by steps, the moments
            let (which, x, y) = (a.n() as i32, a.n(), a.n());
            let (xx, xy, yy) = (a.n(), a.n(), a.n());
            let xs = Uncertain::correlated([x, y], [[xx, xy], [xy, yy]]).expect("covariance");
            let j = formula(which, xs[0], xs[1]);
            let e = |[x, y]: [f64; 2]| {
                [formula(which, Uncertain::<0>::exact(x), Uncertain::exact(y)).v]
            };
            let t = through(e, &xs);
            for u in [j, t.out[0]] {
                o.extend([u.v, u.d[0], u.d[1], u.h[0][0], u.h[0][1], u.h[1][1]]);
            }
            o.extend([
                j.sigma(),
                j.mean(),
                j.sigma_second_order(),
                j.nonlinearity(),
            ]);
            o.extend([j.covariance(&xs[0]), j.correlation(&xs[1])]);
        }
        _ => return vec!["unknown".into()],
    }
    f(&o)
}

/// The formulas of `UNC-2`, each written once more in SymPy there. Between them they use every function that
/// `Uncertain` has.
fn formula<const N: usize>(which: i32, x: Uncertain<N>, y: Uncertain<N>) -> Uncertain<N> {
    match which {
        0 => x * y - x / y + 2.0 / (3.0 - x * y),
        1 => (x.tanh() + y.sinh().recip()) * (x / y).cosh(),
        2 => (x * x + y).sqrt() * (x * y).ln() - (x + y).cbrt(),
        3 => (x.sin() * y.cos()).exp() + (0.2 * x).tan(),
        4 => (0.3 * x).asin() - (0.3 * y).acos() * (x * y).atan(),
        5 => (x - y).asinh() + (1.0 + x * y).acosh() * (0.2 * (x + y)).atanh(),
        6 => (0.1 * x).exp_m1() * (y * y).ln_1p() + x.powi(-3) * y.powf(2.5),
        _ => y.atan2(-x) + (x * x).atan2(-(0.1 * y)) * x.powi(4),
    }
}

fn main() {
    let out = std::io::stdout();
    let mut out = std::io::BufWriter::new(out.lock());
    for line in std::io::stdin().lock().lines() {
        let line = line.expect("input");
        let mut w = line.split_whitespace();
        if let Some(name) = w.next() {
            let a: Vec<f64> = w.map(|x| x.parse().expect("a number")).collect();
            writeln!(out, "{}", call(name, &a).join(" ")).expect("output");
        }
    }
}
