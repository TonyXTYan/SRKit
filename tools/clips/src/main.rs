//! The numbers behind the special-relativity clips on the SRKit landing page.
//!
//! Every number a clip shows (rapidity, speed, gamma, Doppler factors, seen directions, emission times, clock
//! readings) is computed here by `srkit-core`; `render.py` only draws them. Three scenes:
//!
//! ```sh
//! cargo run --release -- sky stars.csv frames > sky.bin       # the sky seen from a ship holding one gravity
//! cargo run --release -- twins frames > twins.json            # the twin paradox to Proxima Centauri at one gravity
//! cargo run --release -- cube beta y0 frames > cube.json        # a cube flying past a camera (Terrell rotation)
//! cargo run --release -- check                                 # SRKit against the closed forms
//! ```
//!
//! `stars.csv` has the columns `l_deg,b_deg,d_ly,V,BV` (galactic longitude and latitude, distance, visual
//! magnitude, B-V colour). The clips used the 9,715-star table of the Relativistic Navigator, from SIMBAD.

use std::io::{self, BufRead, Write};

use srkit_core::{
    kinematics::{aberrate_angle, gamma_of_speed, speed_of_rapidity},
    optics::{observe, Aberration},
    plan::{self, Start},
    worldline::WorldlineBuf,
    Event, Segment, Vec3,
};

/// One gravity in light-years per year squared, as the landing page's calculator uses it.
const G: f64 = srkit_core::units::G0_PER_YEAR;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("sky") => sky(&args[1], args[2].parse().unwrap()),
        Some("twins") => twins(args[1].parse().unwrap()),
        Some("cube") => cube(
            args[1].parse().unwrap(),
            args[2].parse().unwrap(),
            args[3].parse().unwrap(),
        ),
        Some("check") => check(),
        _ => {
            eprintln!("usage: srkit-clips sky STARS.csv FRAMES | twins FRAMES | cube BETA Y0 FRAMES | check");
            std::process::exit(2);
        }
    }
}

/// Proper time aboard at frame `i` of `n`: held at rest for the first `hold0` frames, then linear up to `tau_end`,
/// then held for the last `hold1` frames.
fn ramp(i: usize, n: usize, hold0: usize, hold1: usize, tau_end: f64) -> f64 {
    let run = (n - hold0 - hold1) as f64;
    let k = (i as f64 - hold0 as f64).clamp(0.0, run);
    tau_end * k / run
}

/// The sky from a ship that leaves the Sun's rest frame at one gravity towards the Galactic centre.
///
/// Binary output, little-endian f32: a header of `[frames, stars]`, then each star's `[V, B-V]`, then per frame
/// `[tau, t, x, phi, beta, gamma, D_ahead, D_behind]`, the seen angles of the rest-frame rings at 30° to 150°, and per star `[forward, right, up, D]`: the seen direction in
/// the ship's axes (forward towards the Galactic centre, up towards the north Galactic pole) and the Doppler factor.
fn sky(path: &str, frames: usize) {
    let mut stars = Vec::new();
    for line in io::BufReader::new(std::fs::File::open(path).unwrap())
        .lines()
        .skip(1)
    {
        let line = line.unwrap();
        let f: Vec<f64> = line.split(',').map(|s| s.parse().unwrap()).collect();
        let (l, b) = (f[0].to_radians(), f[1].to_radians());
        // galactic axes: x towards the centre, y towards l = 90°, z towards the north pole
        let n = Vec3::new(b.cos() * l.cos(), b.cos() * l.sin(), b.sin());
        stars.push((n, f[3], f[4]));
    }
    // the ride: constant proper acceleration from rest along +x
    let ride = Segment::hyperbolic(0.0, f64::INFINITY, Vec3::ZERO, Vec3::X, G, 0.0);
    let tau_end = 3.0;
    let out = io::stdout();
    let mut w = io::BufWriter::new(out.lock());
    let mut put = |v: f32| w.write_all(&v.to_le_bytes()).unwrap();
    put(frames as f32);
    put(stars.len() as f32);
    for s in &stars {
        put(s.1 as f32);
        put(s.2 as f32);
    }
    for i in 0..frames {
        let tau = ramp(i, frames, 30, 60, tau_end);
        let st = ride.at_tau(tau);
        let beta = speed_of_rapidity(st.phi);
        let gamma = gamma_of_speed(beta).unwrap();
        let ab = Aberration::new(Vec3::X * st.phi).unwrap();
        let ahead = ab.apply(Vec3::X).unwrap().doppler;
        let behind = ab.apply(-Vec3::X).unwrap().doppler;
        for v in [tau, st.t, st.x.x, st.phi, beta, gamma, ahead, behind] {
            put(v as f32);
        }
        // where rings that sit 30°, 60°, 90°, 120° and 150° off the bow in the rest frame are seen
        for deg in [30.0f64, 60.0, 90.0, 120.0, 150.0] {
            put(aberrate_angle(deg.to_radians(), st.phi).to_degrees() as f32);
        }
        for s in &stars {
            let seen = ab.apply(s.0).unwrap();
            // ship axes: forward = +x, right = -y (looking towards the centre with north up), up = +z
            put(seen.dir.x as f32);
            put(-seen.dir.y as f32);
            put(seen.dir.z as f32);
            put(seen.doppler as f32);
        }
    }
}

/// The twin paradox: Proxima Centauri (4.2465 ly) and back at one gravity, turning round at each half-way point.
///
/// JSON: the ship's worldline sampled in proper time, both twins' clock ticks, and per frame the ship's event,
/// speed, its line of simultaneity, the home clock it calls "now" and the home clock it sees.
fn twins(frames: usize) {
    let d = 4.2465;
    let launch = Start {
        t: 0.0,
        tau: 0.0,
        x: Vec3::ZERO,
    };
    let leg =
        |from: Start, to: Vec3| plan::line(from, to, G, f64::INFINITY, 0.0, 0.0, G, None).unwrap();
    let out = leg(launch, Vec3::new(d, 0.0, 0.0));
    let back = leg(out.end.start(), Vec3::ZERO);
    let segs: Vec<Segment> = out
        .pieces
        .iter()
        .chain(back.pieces.iter())
        .map(|p| p.seg)
        .collect();
    let ship = WorldlineBuf::new(segs, 0.0, 0.0).unwrap();
    let ship = ship.view();
    let home_buf =
        WorldlineBuf::new([Segment::rest(0.0, f64::INFINITY, Vec3::ZERO)], 0.0, 0.0).unwrap();
    let home = home_buf.view();
    let (t_end, tau_end, t_turn) = (back.end.t, back.end.tau, out.end.t);

    let mut s = String::new();
    s += &format!(
        "{{\"d\":{d},\"g\":{G},\"t_end\":{t_end},\"tau_end\":{tau_end},\"t_turn\":{t_turn},\"tau_turn\":{},",
        out.end.tau
    );
    // the path, finely sampled in proper time
    s += "\"path\":[";
    let m = 2000;
    for k in 0..=m {
        let tau = tau_end * k as f64 / m as f64;
        let e = ship.at_tau(tau);
        s += &format!("{}[{},{}]", if k > 0 { "," } else { "" }, e.t, e.x.x);
    }
    s += "],\"ship_ticks\":[";
    let mut k = 0;
    while (k as f64) * 0.5 <= tau_end + 1e-9 {
        let e = ship.at_tau(k as f64 * 0.5);
        s += &format!(
            "{}[{},{},{}]",
            if k > 0 { "," } else { "" },
            k as f64 * 0.5,
            e.t,
            e.x.x
        );
        k += 1;
    }
    s += "],\"frames\":[";
    for i in 0..frames {
        let tau = ramp(i, frames, 20, 50, tau_end);
        let e = ship.at_tau(tau);
        let v = e.v.x;
        let beta = v.abs();
        let gamma = gamma_of_speed(beta).unwrap();
        // the home event the ship calls "now": on its line of simultaneity, t' = t - v x' = const, at x = 0
        let home_now = e.t - v * e.x.x;
        // the home clock the ship sees: light that left home and reaches the ship now
        let home_seen = home.send(Event::new(e.t, e.x));
        // what home sees of the ship at the same coordinate time (light from the ship reaching x = 0)
        let ship_seen_t = ship.send(Event::new(e.t, Vec3::ZERO));
        let ship_seen_tau = if ship_seen_t.is_finite() {
            ship.tau(ship_seen_t)
        } else {
            0.0
        };
        s += &format!(
            "{}{{\"tau\":{tau},\"t\":{},\"x\":{},\"v\":{v},\"beta\":{beta},\"gamma\":{gamma},\"phi\":{},\
             \"home_now\":{home_now},\"home_seen\":{home_seen},\"ship_seen_tau\":{ship_seen_tau}}}",
            if i > 0 { "," } else { "" },
            e.t,
            e.x.x,
            e.phi
        );
    }
    s += "]}";
    println!("{s}");
}

/// A unit cube flying past a pinhole camera at speed `beta` along +x, its centre `y0` in front of the camera at
/// closest approach. For every camera time, each sampled point of its edges is placed where the camera sees it:
/// at the event on its worldline whose light reaches the camera (a past light-cone query). The cube's
/// simultaneous position in the camera's frame (contracted, and not what the camera sees) comes with it.
fn cube(beta: f64, y0: f64, frames: usize) {
    let gamma = gamma_of_speed(beta).unwrap();
    // the cube's edges in its rest frame, sampled
    let corners = |i: usize| {
        Vec3::new(
            if i & 1 == 0 { -0.5 } else { 0.5 },
            if i & 2 == 0 { -0.5 } else { 0.5 },
            if i & 4 == 0 { -0.5 } else { 0.5 },
        )
    };
    let mut edges = Vec::new();
    for a in 0..8 {
        for bit in [1, 2, 4] {
            if a & bit == 0 {
                edges.push((corners(a), corners(a | bit)));
            }
        }
    }
    let per = 48;
    // each point: rest-frame offset; worldline x = beta t + offset.x / gamma, y = y0 + offset.y, z = offset.z
    let mut worlds = Vec::new();
    for (p, q) in &edges {
        for k in 0..=per {
            let o = *p + (*q - *p) * (k as f64 / per as f64);
            let p0 = Vec3::new(o.x / gamma, y0 + o.y, o.z);
            worlds.push(moving(p0, beta));
        }
    }
    // camera times: the seen centre sweeps from 60° left of straight ahead to 60° right
    let centre = moving(Vec3::new(0.0, y0, 0.0), beta);
    let seen_x_over_y = |t: f64| {
        centre
            .view()
            .seen_from(Event::new(t, Vec3::ZERO))
            .unwrap()
            .1
            .x
            .x
            / y0
    };
    let find = |target: f64| {
        // seen x/y increases with camera time: bisection
        let (mut lo, mut hi) = (-200.0, 200.0);
        for _ in 0..200 {
            let m = 0.5 * (lo + hi);
            if seen_x_over_y(m) < target {
                lo = m
            } else {
                hi = m
            }
        }
        0.5 * (lo + hi)
    };
    let span = 60f64.to_radians().tan();
    let (t0, t1) = (find(-span), find(span));
    let mut s = format!(
        "{{\"beta\":{beta},\"gamma\":{gamma},\"y0\":{y0},\"per\":{per},\"edges\":{},\"t0\":{t0},\"t1\":{t1},\"frames\":[",
        edges.len()
    );
    for i in 0..frames {
        let t = t0 + (t1 - t0) * i as f64 / (frames - 1) as f64;
        let camera = Event::new(t, Vec3::ZERO);
        let mut seen = String::new();
        let mut now = String::new();
        for (j, w) in worlds.iter().enumerate() {
            let w = w.view();
            let (te, st) = w.seen_from(camera).unwrap();
            let _ = te;
            let p = w.at(t).x;
            let c = if j > 0 { "," } else { "" };
            seen += &format!("{c}[{:.6},{:.6},{:.6}]", st.x.x, st.x.y, st.x.z);
            now += &format!("{c}[{:.6},{:.6},{:.6}]", p.x, p.y, p.z);
        }
        let (tc, sc) = centre.view().seen_from(camera).unwrap();
        // Doppler factor of the centre's light at the camera (source moving, camera at rest)
        let n = (Vec3::ZERO - sc.x) / sc.x.norm();
        let dopp = srkit_core::kinematics::doppler_factor(Vec3::X * beta, Vec3::ZERO, n).unwrap();
        s += &format!(
            "{}{{\"t\":{t},\"centre_seen\":[{},{},{}],\"centre_now\":{},\"emitted\":{tc},\"D\":{dopp},\"seen\":[{seen}],\"now\":[{now}]}}",
            if i > 0 { "," } else { "" },
            sc.x.x,
            sc.x.y,
            sc.x.z,
            beta * t
        );
    }
    s += "]}";
    println!("{s}");
}

/// Inertial motion at `beta` along +x through `p0` at t = 0 (a segment's `p0` is its position at its own `t0`).
fn moving(p0: Vec3, beta: f64) -> WorldlineBuf {
    let (t0, t1) = (-1e3, 1e3);
    WorldlineBuf::new(
        [Segment::inertial(
            t0,
            t1,
            p0 + Vec3::X * (beta * t0),
            Vec3::X * beta,
        )],
        0.0,
        0.0,
    )
    .unwrap()
}

/// SRKit against the closed forms the clips quote, over a grid of speeds and angles.
fn check() {
    let mut worst = [0f64; 4];
    let mut count = 0;
    for &beta in &[0.1, 0.5, 0.9, 0.99, 0.999, 0.99999] {
        let phi: f64 = libm::atanh(beta);
        let gamma = 1.0 / (1.0 - beta * beta).sqrt();
        let ab = Aberration::new(Vec3::X * phi).unwrap();
        for k in 0..=180 {
            let th = (k as f64).to_radians();
            let n = Vec3::new(th.cos(), th.sin(), 0.0);
            let seen = ab.apply(n).unwrap();
            let one = observe(phi, th.cos(), th.sin(), 0.0, true).unwrap();
            // towards the source: cos θ' = (cos θ + β) / (1 + β cos θ)
            let c_seen = (th.cos() + beta) / (1.0 + beta * th.cos());
            // photon direction of travel (k = -n): cos θk' = (cos θk - β) / (1 - β cos θk)
            let ck = -th.cos();
            let ck_seen = (ck - beta) / (1.0 - beta * ck);
            // Doppler from the seen angle: D = 1 / (γ (1 - β cos θ'))
            let d_closed = 1.0 / (gamma * (1.0 - beta * seen.dir.x));
            // and from the rest-frame angle: D = γ (1 + β cos θ)
            let d_rest = gamma * (1.0 + beta * th.cos());
            let e = [
                (seen.dir.x - c_seen).abs(),
                (-seen.dir.x - ck_seen).abs(),
                ((seen.doppler - d_closed) / d_closed)
                    .abs()
                    .max(((seen.doppler - d_rest) / d_rest).abs()),
                ((one.doppler - seen.doppler) / seen.doppler).abs()
                    + (one.theta_seen.cos() - seen.dir.x).abs(),
            ];
            for j in 0..4 {
                worst[j] = worst[j].max(e[j]);
            }
            count += 1;
        }
    }
    println!("{count} cases, beta 0.1 to 0.99999, theta 0 to 180 deg");
    println!(
        "cos seen angle (towards source) vs (cos t + b)/(1 + b cos t): worst abs error {:.2e}",
        worst[0]
    );
    println!(
        "cos seen angle (photon travel) vs (cos t - b)/(1 - b cos t): worst abs error {:.2e}",
        worst[1]
    );
    println!(
        "Doppler vs 1/(g(1 - b cos t')) and g(1 + b cos t): worst rel error {:.2e}",
        worst[2]
    );
    println!(
        "optics::observe vs optics::Aberration: worst {:.2e}",
        worst[3]
    );
    // oracle row SR-123: a source 120° off the bow at 0.9 c is seen at 43.34°
    let seen = observe(
        libm::atanh(0.9),
        (120f64).to_radians().cos(),
        (120f64).to_radians().sin(),
        0.0,
        true,
    )
    .unwrap();
    println!(
        "oracle SR-123 (expects 43.34 deg): {:.4} deg",
        seen.theta_seen.to_degrees()
    );
    // the ride: rapidity after proper time tau at one gravity is g tau
    let ride = Segment::hyperbolic(0.0, f64::INFINITY, Vec3::ZERO, Vec3::X, G, 0.0);
    for tau in [0.5, 1.0, 2.0, 3.0] {
        let s = ride.at_tau(tau);
        let (t_closed, x_closed) = ((G * tau).sinh() / G, ((G * tau).cosh() - 1.0) / G);
        println!(
            "1 g ride, tau {tau}: phi {:.12} (g tau {:.12}), t {:.12} (closed {:.12}), x {:.12} (closed {:.12})",
            s.phi,
            G * tau,
            s.t,
            t_closed,
            s.x.x,
            x_closed
        );
    }
}
