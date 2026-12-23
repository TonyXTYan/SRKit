//! The physics oracle (`oracle/oracle.csv`): every row that is special relativity, optics or
//! exact timekeeping, recomputed through this crate's public API. The cosmology rows are checked by `srkit-flrw`
//! and the gravity rows by `srkit-gr`; rows that are game design (real-time pacing, engineering estimates) are not
//! this library's to claim and are left to `oracle_check.py`.
mod common;

use srkit_core::{
    causal::{self, GridVec},
    kinematics::{self, Event},
    optics,
    orbit::CircularOrbit,
    rocket,
    segment::Segment,
    time::{Time384, Time512},
    trip::{FlipBurn, Trip},
    units::{self, Units, AU, C, G0, G0_PER_YEAR, JULIAN_YEAR, LIGHT_YEAR},
    Vec3,
};

const J_PER_KT: f64 = 4.184e12;
const D_PROXIMA: f64 = 4.2465; // ly

#[test]
fn special_relativity_rows() {
    let yr = Units::YEARS;
    let g = G0_PER_YEAR;
    let mut rows: Vec<(&str, f64)> = Vec::new();

    // the scales of a 10 m/s² drive
    rows.push(("SR-01", 1.0 / yr.accel_from_si(10.0)));
    rows.push(("SR-02", yr.length_from_si(C * C / 10.0)));

    // 1 g flip-and-burn across the galaxy
    let trip = FlipBurn::new(1e5, g).unwrap();
    rows.push(("SR-03", trip.tau));
    rows.push(("SR-04", trip.t));
    rows.push(("SR-05", trip.gamma_peak));
    rows.push(("SR-06", trip.mass_ratio(1.0)));
    rows.push(("SR-07", 2.0 * trip.phi_peak));
    // the same ride as a plan of legs must agree with the closed form
    let plan = Trip::new(1e5, g, f64::INFINITY, 0, false).unwrap();
    assert!((plan.tau / trip.tau - 1.0).abs() < 1e-14 && (plan.lag / trip.lag - 1.0).abs() < 1e-12);

    // proper time to reach 0.9 c at 1 g: evaluate the burn where its speed is 0.9 c
    let burn = Segment::hyperbolic(0.0, f64::INFINITY, Vec3::ZERO, Vec3::X, g, 0.0);
    let t_09 = 0.9 / (1.0 - 0.81_f64).sqrt() / g; // gamma beta / a
    assert!((burn.at(t_09).v.x - 0.9).abs() < 1e-15);
    rows.push(("SR-08", burn.dtau(t_09)));

    // loops flown at 1 g
    for (id, r) in [
        ("SR-09", 1.0),
        ("SR-10", 100.0),
        ("SR-11", 1e4),
        ("SR-12", 5e4),
    ] {
        rows.push((id, CircularOrbit::from_radius_acceleration(r, g).gamma));
    }
    let ring = CircularOrbit::from_radius_acceleration(100.0, g);
    rows.push(("SR-13", ring.period));
    rows.push(("SR-14", ring.lap_tau));
    let (d_min, d_max) = ring.doppler_range();
    rows.push(("SR-15", d_min));
    rows.push(("SR-16", d_max));
    // lap average of the Doppler factor of a distant source in the plane, over gamma
    let n = 3600;
    let mean: f64 = (0..n)
        .map(|k| {
            let th = 2.0 * std::f64::consts::PI * (k as f64 + 0.5) / n as f64;
            optics::observe(ring.phi, th.cos(), th.sin(), 0.0, true)
                .unwrap()
                .doppler
        })
        .sum::<f64>()
        / n as f64;
    rows.push(("SR-17", mean / ring.gamma));
    rows.push(("SR-18", ring.sagnac()));
    rows.push(("SR-19", ring.sagnac() * ring.gamma));

    // 1 g held for 1e100 years of coordinate time, in flat space
    rows.push(("SR-22", burn.dtau(1e100)));
    rows.push(("DT-12", burn.dtau(1e100) * g));

    // warning time: light from a launch 20 light-minutes away against the projectile itself
    let minutes = Units::new(60.0);
    for (id, beta, unit_s) in [
        ("SR-23", 0.01, 3600.0),
        ("SR-24", 0.5, 60.0),
        ("SR-25", 0.9999, 1.0),
        ("SR-26", 0.99999, 1e-3),
    ] {
        let d = 20.0;
        let shot = Segment::inertial(
            0.0,
            f64::INFINITY,
            Vec3::new(d, 0.0, 0.0),
            Vec3::new(-beta, 0.0, 0.0),
        );
        let target = Segment::rest(f64::NEG_INFINITY, f64::INFINITY, Vec3::ZERO);
        let seen = target
            .recv(
                Event::new(0.0, Vec3::new(d, 0.0, 0.0)),
                f64::NEG_INFINITY,
                f64::INFINITY,
            )
            .unwrap();
        // when the shot reaches the target: its light, sent from the target's position, "arrives" at once
        let hit = shot
            .send(Event::new(d / beta, Vec3::ZERO), 0.0, f64::INFINITY)
            .unwrap();
        assert!((hit - d / beta).abs() <= 1e-9 * d / beta);
        // the shot covers the last (1 - beta) of the light's lead: d / beta - d = d (1 - beta) / beta
        let warning = d * kinematics::speed_shortfall(kinematics::rapidity_of_speed(beta)) / beta;
        assert!((warning - (hit - seen)).abs() <= 1e-9 * hit);
        rows.push((id, minutes.time_to_si(warning) / unit_s));
    }

    // kinetic energy, gamma and head-on blueshift near c
    for (beta, ke, gam, blue) in [
        (0.9999, "SR-27", "SR-28", "SR-29"),
        (0.99999, "SR-30", "SR-31", "SR-32"),
    ] {
        let phi = kinematics::rapidity_of_speed(beta);
        rows.push((
            ke,
            rocket::kinetic_per_rest_energy(phi) * C * C / (J_PER_KT * 1e6),
        ));
        rows.push((gam, kinematics::gamma_of_speed(beta).unwrap()));
        rows.push((blue, kinematics::doppler_of_rapidity(phi)));
    }
    for (id, beta) in [("SR-50", 0.01), ("SR-51", 0.1)] {
        rows.push((
            id,
            rocket::kinetic_per_rest_energy(kinematics::rapidity_of_speed(beta)) * C * C / J_PER_KT,
        ));
    }
    // a slow ship overtaken by a later, faster one: the gap between their arrivals at Proxima
    let (slow, fast) = (
        Segment::inertial(0.0, f64::INFINITY, Vec3::ZERO, Vec3::new(0.01, 0.0, 0.0)),
        Segment::inertial(0.0, f64::INFINITY, Vec3::ZERO, Vec3::new(0.1, 0.0, 0.0)),
    );
    let at = |seg: &Segment| D_PROXIMA / seg.at(0.0).v.x;
    assert!((slow.at(at(&slow)).x.x - D_PROXIMA).abs() < 1e-12);
    rows.push(("SR-52", at(&slow) - at(&fast)));
    rows.push((
        "SR-63",
        (CircularOrbit::from_radius_acceleration(5e4, g)
            .gamma
            .round()
            - 1.0)
            * 1e6
            * C
            * C,
    ));

    // beams and apertures
    rows.push((
        "SR-69",
        optics::rayleigh_resolution(1e6, 1e-6, 100.0 * LIGHT_YEAR) / 1.22 / 1e3,
    ));
    rows.push(("SR-70", 1e6 * 1e6 / 1e-6 / LIGHT_YEAR));
    rows.push(("SR-87", optics::rayleigh_resolution(AU, 1e-6, 1.0) / 1.22));

    // the galaxy's rotation
    let beta_rot = Units::SECONDS.speed_from_si(220e3);
    rows.push(("SR-72", beta_rot));
    rows.push((
        "SR-73",
        rocket::kinetic_per_rest_energy(kinematics::rapidity_of_speed(beta_rot)),
    ));

    // a 1,000 t ship to Proxima at 1 g: a beamed sail to the turnover, and a photon rocket for the whole ride
    let prox = FlipBurn::new(D_PROXIMA, g).unwrap();
    let rest_energy = 1e6 * C * C;
    // a sail held at 1 g receives its beam redshifted twice over (D², D = e^-phi): E = (m c²/2)(e^phi - 1)
    let sail_energy = 0.5 * rest_energy * libm_expm1(prox.phi_peak);
    assert!((rocket::sail_rapidity(sail_energy / rest_energy) - prox.phi_peak).abs() < 1e-12);
    rows.push(("SR-80", sail_energy));
    rows.push(("SR-81", 0.5 * 1e6 * G0 * C * (2.0 * prox.phi_peak).exp()));
    rows.push((
        "SR-82",
        rocket::propellant_per_dry_mass(2.0 * prox.phi_peak, 1.0) * rest_energy,
    ));

    // playback rate of the launch site's clock at rapidity 5 on the way out
    let far = Trip::new(1e6, g, f64::INFINITY, 0, false).unwrap();
    rows.push(("DT-11", far.state(5.0 / g).doppler_home));

    // exact clocks: ranges of the stored integer, in Julian years
    let ms_per_year = JULIAN_YEAR * 1e3;
    let as_f64 = |text: String| text.parse::<f64>().unwrap();
    rows.push(("DT-02", as_f64(Time384::MAX.to_string()) / ms_per_year));
    assert!(as_f64(Time512::MAX.to_string()) / ms_per_year > 1e140);
    // an orbit's phase at 1e20 years by integer modular reduction is exact: the same phase as at the remainder
    let period_ms = 31_557_600_000_u64;
    let late = Time384::from_decimal(&format!("3155760000000{}", "0".repeat(17))).unwrap();
    let phase = late
        .checked_add(srkit_core::time::Duration384::from_millis(123_456_789))
        .unwrap()
        .modulo_millis(period_ms)
        .unwrap();
    rows.push(("DT-13", (phase as f64 - 123_456_789.0) / period_ms as f64));

    // causal rounding: adversarial arrivals just above a tick, settled by the exact integer check
    rows.push(("DT-14", causal_failures() as f64));

    let total = common::check(&rows);
    println!(
        "srkit-core reproduces {} of the oracle's {total} rows",
        rows.len()
    );
    assert_eq!(rows.len(), 47);
    let _ = units::PARSEC;
}

fn libm_expm1(x: f64) -> f64 {
    x.exp_m1()
}

/// The oracle's DT-14 experiment: a receiver moving at up to 0.9 c, placed so that the signal arrives a hair
/// after a whole tick. `ceil` of the floating-point closed form is sometimes a tick early; settling it with
/// [`causal::settle_arrival`] must never be.
fn causal_failures() -> usize {
    let c_m_per_ms = 299_792.458_f64;
    let mut state = 0x2545_F491_4F6C_DD1D_u64; // xorshift, fixed seed
    let mut next = || {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        (state >> 11) as f64 / (1u64 << 53) as f64
    };
    let (mut failures, mut naive_early) = (0, 0);
    let emission = Time384::from_decimal("1000000000000000000000000000000000000000").unwrap();
    for _ in 0..100_000 {
        let k = (1e6 + next() * (1e13 - 1e6)).floor();
        let v = (next() * 1.8 - 0.9) * c_m_per_ms; // receiver velocity along the line, m per ms
        let target = k + next() * 4.0 * (k * f64::EPSILON);
        let x0 = target * (c_m_per_ms - v); // receiver's offset at emission, m
        let estimate_ms = (x0 / (c_m_per_ms - v)).ceil();
        let displacement = |tick: Time384| -> Result<GridVec, srkit_core::Error> {
            let dt = tick.signed_duration_since(emission).local_seconds()? * 1e3;
            GridVec::from_metres(x0 + v * dt, 0.0, 0.0)
        };
        let estimate = emission
            .checked_add(srkit_core::time::Duration384::from_unsigned_millis(
                estimate_ms as u64,
            ))
            .unwrap();
        if !causal::arrived(emission, estimate, displacement(estimate).unwrap()) {
            naive_early += 1;
        }
        let settled = causal::settle_arrival(emission, estimate, 8, displacement).unwrap();
        let ok = causal::arrived(emission, settled, displacement(settled).unwrap());
        let earlier = settled
            .checked_sub(srkit_core::time::Duration384::from_unsigned_millis(1))
            .unwrap();
        let minimal = !causal::arrived(emission, earlier, displacement(earlier).unwrap());
        if !(ok && minimal) {
            failures += 1;
        }
    }
    println!("causal rounding: plain ceil() of the float was a tick early {naive_early} times in 100,000; settled exactly: {failures} failures");
    failures
}

/// The first-person optics rows (SR-123 to SR-130): what an observer moving through a world at rest sees, through
/// `optics::aberrate`, `Searchlight` and `emission_distance`. `oracle_check.py` computes them from the angle form
/// with mpmath; here they come from the vector form, and SR-128 from a plane fitted to the image of a whole limb.
#[test]
fn first_person_optics_rows() {
    use optics::{aberrate, emission_distance, Searchlight};
    let deg = |x: f64| x.to_degrees();
    let rapidity = |beta: f64| Vec3::new(libm_atanh(beta), 0.0, 0.0);
    let toward = |theta_deg: f64| {
        let t = theta_deg.to_radians();
        Vec3::new(t.cos(), t.sin(), 0.0)
    };
    let w9 = rapidity(0.9);
    let mut rows: Vec<(&str, f64)> = Vec::new();
    let s = aberrate(w9, toward(120.0)).unwrap();
    rows.push(("SR-123", deg(s.dir.x.acos())));
    let ahead = Searchlight::new(aberrate(w9, Vec3::X).unwrap().doppler);
    rows.push(("SR-124", ahead.surface_brightness));
    rows.push(("SR-125", ahead.point_flux));
    let abeam = Searchlight::new(aberrate(w9, toward(90.0)).unwrap().doppler);
    rows.push(("SR-126", abeam.surface_brightness));
    // seen 90 deg off the bow: find the rest-frame ray that lands there
    let seen_abeam = optics::deaberrate(w9, Vec3::Y).unwrap();
    assert!(seen_abeam.dir.x < 0.0); // it left from behind the beam: cos theta = -beta
    rows.push((
        "SR-127",
        Searchlight::new(seen_abeam.doppler).surface_brightness,
    ));
    // Penrose-Terrell: image of a 10 deg sphere at 90 deg; fit the plane of the image circle
    let c = toward(90.0);
    let (e1, e2) = (Vec3::X, Vec3::Z);
    let half = 10f64.to_radians();
    let pts: Vec<Vec3> = (0..72)
        .map(|k| {
            let a = (k as f64 + 0.25) * std::f64::consts::TAU / 72.0;
            aberrate(
                w9,
                c * half.cos() + (e1 * a.cos() + e2 * a.sin()) * half.sin(),
            )
            .unwrap()
            .dir
        })
        .collect();
    let nrm = (pts[24] - pts[0])
        .cross(pts[48] - pts[0])
        .normalized()
        .unwrap();
    let off = nrm.dot(pts[0]).abs();
    assert!(pts.iter().all(|p| (nrm.dot(*p).abs() - off).abs() < 1e-14));
    rows.push(("SR-128", deg(off.acos())));
    rows.push((
        "SR-129",
        5800.0 * aberrate(rapidity(0.5), Vec3::X).unwrap().doppler,
    ));
    rows.push((
        "SR-130",
        emission_distance(10.0, aberrate(rapidity(0.6), toward(90.0)).unwrap().doppler),
    ));
    common::check(&rows);
    assert_eq!(rows.len(), 8);
}

fn libm_atanh(x: f64) -> f64 {
    x.atanh()
}

/// The rows on composing boosts, bodies seen and slow light (SR-131 to SR-140), through `lorentz`, `body`,
/// `Segment::send` and the exact clock. `oracle_check.py` multiplies 4x4 matrices in mpmath; here the rotations
/// come from SL(2,C), the attitude's closed-form Wigner rotation and 20,000 Fermi-Walker steps.
#[test]
fn first_person_motion_rows() {
    use srkit_core::{
        body::RigidBody,
        lorentz::{wigner, Attitude, Lorentz, Quat},
    };
    let deg = |x: f64| x.to_degrees();
    let mut rows: Vec<(&str, f64)> = Vec::new();
    rows.push(("SR-131", deg(wigner(Vec3::X, Vec3::Y).1.norm())));
    let p9 = 0.9f64.atanh();
    let (_, r) = Lorentz::boost(Vec3::X * p9)
        .then_after(Lorentz::boost(Vec3::Y * p9))
        .split();
    rows.push(("SR-132", deg(r.norm())));
    let mut a = Attitude::default();
    for d in [Vec3::X, Vec3::Y, -Vec3::X, -Vec3::Y] {
        a = a.thrust(d);
    }
    rows.push(("SR-133", deg(a.rotation.rotation_vector().norm())));
    rows.push(("SR-134", a.rapidity.norm().tanh()));
    // a lap at 0.6 c in 20,000 boosts, each pure in the gyroscope's own frame
    let phi = 0.6f64.atanh();
    let mut g = Attitude::default().thrust(Vec3::X * phi);
    let steps = 20_000;
    for k in 1..=steps {
        let ang = std::f64::consts::TAU * k as f64 / steps as f64;
        let want = Lorentz::boost(Vec3::new(ang.cos(), ang.sin(), 0.0) * phi).four_velocity();
        let u = g.to_lorentz().inverse().apply(want);
        g = g.thrust(u.x.normalized_or(Vec3::X) * u.t.max(1.0).acosh());
    }
    rows.push(("SR-135", deg(g.rotation.rotation_vector().norm())));
    // a rod along x at 0.9 c; the observer on the x axis ahead (coming) or behind (going)
    let rod = RigidBody::inertial(0.0, Vec3::ZERO, Vec3::X * p9, Quat::IDENTITY);
    let image = |x: f64| {
        let e = Event::new(100.0, Vec3::new(x, 0.0, 0.0));
        let (a, b) = (
            rod.seen(Vec3::ZERO, e).unwrap(),
            rod.seen(Vec3::X, e).unwrap(),
        );
        (b.at.x.x - a.at.x.x).abs()
    };
    rows.push(("SR-136", image(500.0)));
    rows.push(("SR-137", image(-500.0)));
    // Born rocket: tail at rho = 1 (offset 0, alpha 1), nose one length ahead
    let rocket =
        RigidBody::born_from_rest(0.0, Vec3::ZERO, Vec3::X, 1.0, f64::INFINITY, Quat::IDENTITY)
            .unwrap();
    // the tail reads 1 at q = 1: t = pivot.t + sinh 1; the nose's event at q = 1 is at t = 2 sinh 1
    let nose = rocket.point_at(Vec3::X, 2.0 * 1f64.sinh()).unwrap();
    rows.push(("SR-138", nose.tau));
    let ship = Segment::hyperbolic(0.0, f64::INFINITY, Vec3::ZERO, Vec3::X, 1.0, 0.0);
    let t = ship.send(Event::new(3.0, Vec3::ZERO), 0.0, 3.0).unwrap();
    rows.push(("SR-139", ship.dtau(t)));
    let slow = causal::Resolution::MILLISECOND_METRE.with_c(20).unwrap();
    let ticks: srkit_core::time::Duration384 =
        causal::light_ticks_at(slow, GridVec::new(3, 4, 12)).unwrap();
    rows.push(("SR-140", ticks.to_string().parse::<f64>().unwrap()));
    common::check(&rows);
    assert_eq!(rows.len(), 10);
}

#[test]
fn collision_rows() {
    use srkit_core::collide::{elastic, from_frame, gamma_of};
    let speed = |u: Vec3| u.norm() / gamma_of(u);
    let mut rows: Vec<(&str, f64)> = Vec::new();
    let u8 = Vec3::X * (0.8 / 0.6);
    // CM scattering by 90 degrees: the CM normal bisects the incoming and outgoing CM directions
    let (a, b) = elastic(1.0, u8, 1.0, Vec3::ZERO, Vec3::new(1.0, -1.0, 0.0)).unwrap();
    let open = a.normalized().unwrap().dot(b.normalized().unwrap()).acos();
    rows.push(("SR-141", open.to_degrees()));
    let (_, t) = elastic(1.0, u8, 2.0, Vec3::ZERO, Vec3::X).unwrap();
    rows.push(("SR-142", speed(t)));
    let u6 = 0.6 / 0.8;
    rows.push(("SR-143", speed(from_frame(u8, Vec3::X * u6))));
    rows.push(("SR-144", speed(from_frame(u8, Vec3::Y * u6))));
    common::check(&rows);
    assert_eq!(rows.len(), 4);
}

#[test]
fn shot_rows() {
    use srkit_core::collide::gamma_of;
    use srkit_core::shoot::{
        front_speed, light_direction, light_intercept, projectile, scatter_front, sphere_entry,
    };
    use srkit_core::worldline::WorldlineBuf;
    let mut rows: Vec<(&str, f64)> = Vec::new();
    let u6 = Vec3::X * (0.6 / 0.8);
    rows.push((
        "SR-145",
        light_direction(u6, Vec3::Y).unwrap().x.acos().to_degrees(),
    ));
    let u8 = Vec3::X * (0.8 / 0.6);
    let p = projectile(u8, -Vec3::X, 0.5).unwrap();
    rows.push(("SR-146", p.x / gamma_of(p)));
    let hit = light_intercept(
        Event::new(0.0, Vec3::ZERO),
        Event::new(0.0, Vec3::Y),
        Vec3::X * 0.6,
    )
    .unwrap();
    rows.push(("SR-147", hit.t));
    // SR-169/170: the same speed, but the target is *seen* 1 light-second away at right angles to its motion. The image
    // is read off the target's worldline by the past light cone, then handed to the intercept with its own time.
    let target = Segment::inertial(-1e3, 1e3, Vec3::new(-599.4, 1.0, 0.0), Vec3::X * 0.6);
    let track = WorldlineBuf::new(vec![target], 0.0, 0.0).unwrap();
    let here = Event::new(0.0, Vec3::ZERO);
    let (t_image, image) = track.view().seen_from(here).unwrap();
    assert!((t_image + 1.0).abs() < 1e-12 && (image.x - Vec3::Y).norm() < 1e-12);
    let hit = light_intercept(here, Event::new(t_image, image.x), Vec3::X * 0.6).unwrap();
    rows.push(("SR-169", hit.x.x.atan2(hit.x.y).to_degrees()));
    rows.push(("SR-170", hit.t));
    let from = Event::new(0.0, Vec3::new(-1.0, 1.0, 0.0));
    let s = scatter_front(from, Vec3::X, Event::new(3.0, Vec3::ZERO))
        .unwrap()
        .unwrap();
    rows.push(("SR-148", s));
    rows.push((
        "SR-149",
        front_speed(from.x, Vec3::X, s, Vec3::ZERO).unwrap(),
    ));
    // SR-150/151: a sphere of rest radius 1 at gamma = 2, and the world-sphere rule it replaces
    let b = 0.75f64.sqrt();
    let (from, c0) = (Event::new(0.0, Vec3::X * 10.0), Event::new(0.0, Vec3::ZERO));
    let inv = sphere_entry(from, -Vec3::X, c0, Vec3::X * (2.0 * b), 1.0)
        .unwrap()
        .unwrap();
    rows.push(("SR-150", inv.t));
    // the world-sphere rule: |10 - t - b t| = 1 at the same world time, with no contraction
    let naive_t = (10.0 - 1.0) / (1.0 + b);
    rows.push(("SR-151", inv.t - naive_t));
    common::check(&rows);
    assert_eq!(rows.len(), 9);
}

/// The Track setting's textbook rows (SR-152..158), c = 1 in metres: events boosted with `boost_rapidity`, the twin
/// trip built from segments and read back through a worldline, Bell's ships as two hyperbolic segments.
#[test]
fn track_rows() {
    use srkit_core::kinematics::boost_rapidity;
    use srkit_core::worldline::WorldlineBuf;
    let mut rows: Vec<(&str, f64)> = Vec::new();
    let c = 20.0; // the demo's speed of light, m/s, for the rows stated in seconds
                  // SR-152: doors at x = 0 and 15 m shut at the same barn time; the pole frame moves +x at 0.8 c
    let w8 = Vec3::X * 0.8f64.atanh();
    let (dt, _) = boost_rapidity(w8, 0.0, Vec3::X * 15.0);
    rows.push(("SR-152", -dt));
    // SR-153..155: the twin trip
    let (b, la) = (0.8f64, 15.0);
    let (phi, al) = (b.atanh(), 1.0 / la);
    let (ta, tc) = (phi.sinh() / al, 100.0 / b);
    // each piece: (direction of the acceleration or the velocity, rapidity at its start, duration); none for a coast
    let pieces: [(Vec3, Option<f64>, f64); 5] = [
        (Vec3::X, Some(0.0), ta),
        (Vec3::X * b, None, tc),
        (-Vec3::X, Some(-phi), 2.0 * ta),
        (-Vec3::X * b, None, tc),
        (Vec3::X, Some(-phi), ta),
    ];
    let mut segs: Vec<Segment> = Vec::new();
    let (mut t, mut p, mut turn0, mut turn1) = (0.0, Vec3::ZERO, 0.0, 0.0);
    for (i, &(n, ph0, d)) in pieces.iter().enumerate() {
        let g = match ph0 {
            Some(ph0) => Segment::hyperbolic(t, t + d, p, n, al, ph0),
            None => Segment::inertial(t, t + d, p, n),
        };
        if i == 2 {
            turn0 = t;
            turn1 = t + d;
        }
        t += d;
        p = g.at(t).x;
        segs.push(g);
    }
    let end = t;
    assert!(p.norm() < 1e-9, "the trip ends at home: {p:?}");
    let wl = WorldlineBuf::new(segs, 0.0, 0.0).unwrap();
    let v = wl.view();
    rows.push(("SR-153", v.tau(end) / c));
    rows.push(("SR-154", end / c));
    let home = |t: f64| {
        let s = v.at(t);
        t - s.v.x * s.x.x
    };
    rows.push(("SR-155", (home(turn1) - home(turn0)) / c));
    // SR-156: two ships with the same proper acceleration from rest, 40 m apart, read after the burn
    let (a, q) = (1.0 / 30.0, 1.5f64);
    let ship = |x0: f64| Segment::hyperbolic(0.0, f64::INFINITY, Vec3::X * x0, Vec3::X, a, 0.0);
    let (sa, sb) = (ship(-20.0), ship(20.0));
    let burn = q.sinh() / a;
    let (ea, eb) = (sa.at(burn), sb.at(burn));
    assert!(
        ((eb.x - ea.x).x - 40.0).abs() < 1e-9,
        "world separation stays 40 m"
    );
    let (_, dx) = boost_rapidity(Vec3::X * q, 0.0, eb.x - ea.x);
    rows.push(("SR-156", dx.x));
    // SR-157, SR-158: from the train frame to the ground, which moves -x at 0.6 c relative to the train
    let w6 = -Vec3::X * 0.6f64.atanh();
    let (dt, _) = boost_rapidity(w6, 0.0, Vec3::X * 39.4);
    rows.push(("SR-157", dt));
    let (dt, _) = boost_rapidity(w6, 12.0, Vec3::ZERO);
    rows.push(("SR-158", dt));
    common::check(&rows);
    assert_eq!(rows.len(), 7);
}

/// SR-159..165: the demo's ring station (radius 30 m, rim speed 0.5 c), c = 1 in metres, rows at c = 20 m/s.
/// Nothing here uses the closed forms: the light runs straight between N mirrors riding the rim (a ring laser),
/// each hop found by the light-cone solver on the next mirror's circular worldline, and the clocks are
/// synchronised by radar between neighbours.
#[test]
fn ring_rows() {
    use srkit_core::{
        kinematics::boost_rapidity,
        lorentz::{Attitude, Lorentz},
    };
    use std::f64::consts::TAU;
    let mut rows: Vec<(&str, f64)> = Vec::new();
    let (c, r, b, n) = (20.0, 30.0, 0.5f64, 720usize);
    let gamma = 1.0 / (1.0 - b * b).sqrt();
    let om = b / r;
    // a circular segment is at angle a0 at its t0, so every rim point here shares t0 = -1e4
    let mirror = |k: usize| {
        Segment::circular(
            -1e4,
            1e4,
            Vec3::ZERO,
            r,
            om,
            Vec3::X,
            Vec3::Y,
            TAU * (k % n) as f64 / n as f64,
        )
    };
    let ev = |k: usize, t: f64| Event {
        t,
        x: mirror(k).at(t).x,
    };
    // SR-159, SR-160: from mirror 0 at t = 0, hop by hop round each way
    let lap = |dir: isize| {
        let (mut k, mut t) = (0usize, 0.0);
        for _ in 0..n {
            let next = ((k as isize + dir).rem_euclid(n as isize)) as usize;
            t = mirror(next).recv(ev(k, t), t, 1e4).unwrap();
            k = next;
        }
        t
    };
    let (tp, tm) = (lap(1), lap(-1));
    rows.push(("SR-159", (tp - tm) / c));
    let m0 = mirror(0);
    rows.push(("SR-160", (m0.dtau(tp) - m0.dtau(tm)) / c));
    // SR-161, SR-162: radar from clock k to k + 1; clock k + 1 is set to read clock k's midpoint at the bounce
    let (mut off, mut t) = (0.0f64, 0.0f64); // offset of clock k, and the lab time of its event
    for k in 0..n {
        let (mk, mn) = (mirror(k), mirror(k + 1));
        let tb = mn.recv(ev(k, t), t, 1e4).unwrap();
        let tr = mk.recv(ev(k + 1, tb), tb, 1e4).unwrap();
        let mid = off + 0.5 * (mk.dtau(t) + mk.dtau(tr));
        off = mid - mn.dtau(tb);
        t = tb;
    }
    // back at clock 0: its own reading against the one the chain hands it; rim time and, times gamma, lab time
    rows.push(("SR-161", -off / c));
    rows.push(("SR-162", -off * gamma / c));
    // SR-163: dU/dtau of the rim's four-velocity, by central differences of its velocity
    let h = 1e-3;
    let u = |t: f64| {
        let v = m0.at(t).v;
        v / (1.0 - v.dot(v)).sqrt()
    };
    let du = (u(h) - u(-h)) / (2.0 * h) * gamma;
    rows.push(("SR-163", du.norm() * c * c));
    // SR-164: each chord at one lab time, boosted into the rest frame of the rim at its midpoint
    let mut len = 0.0;
    for k in 0..n {
        let a = TAU * (k as f64 + 0.5) / n as f64;
        let mid = Segment::circular(-1e4, 1e4, Vec3::ZERO, r, om, Vec3::X, Vec3::Y, a); // angle a at t0, as the mirrors
        let v = mid.at(0.0).v;
        let d = mirror(k + 1).at(0.0).x - mirror(k).at(0.0).x;
        let (_, dx) = boost_rapidity(v.normalized_or(Vec3::X) * v.norm().atanh(), 0.0, d);
        len += dx.norm();
    }
    rows.push(("SR-164", len));
    // SR-165: a gyroscope carried round by boosts that are pure in its own frame (as SR-135)
    let phi = b.atanh();
    let mut g = Attitude::default().thrust(Vec3::X * phi);
    let steps = 20_000;
    for k in 1..=steps {
        let ang = TAU * k as f64 / steps as f64;
        let want = Lorentz::boost(Vec3::new(ang.cos(), ang.sin(), 0.0) * phi).four_velocity();
        let w = g.to_lorentz().inverse().apply(want);
        g = g.thrust(w.x.normalized_or(Vec3::X) * w.t.max(1.0).acosh());
    }
    rows.push(("SR-165", g.rotation.rotation_vector().norm().to_degrees()));
    common::check(&rows);
    assert_eq!(rows.len(), 7);
}
