//! Light-cone roots where Newton's method bounces between two points on either side of the root.
//!
//! Each case once used up the solver's 100 steps and came back off the light cone by the amount noted. The check
//! needs no reference value: light from (or to) the event must take exactly the distance between the two.

use srkit_core::{
    roots::newton,
    segment::{Segment, Steered},
    trip::Trip,
    Event, Vec3,
};

/// Kepler's equation `E - e sin E = M`, whose slope lies in `[1 - e, 1 + e]`. From these starts Newton's steps
/// close on a pair of points either side of the root, too slowly for 100 of them to finish: `f` was left at -1.49,
/// 4.15 and 4.83 (radians).
#[test]
fn a_bouncing_newton_still_finds_the_root() {
    for (e, m, w, guess) in [
        (0.6977, 1.496, 4.0, -0.02),
        (0.7014, 1.4753, 7.0, -2.21),
        (0.8512, 0.6952, 4.0, -1.454),
    ] {
        let mut calls = 0;
        let kepler = |x: f64| {
            calls += 1;
            (x - e * x.sin() - m, 1.0 - e * x.cos())
        };
        let x = newton(kepler, m - w, m + w, guess);
        assert!((x - e * x.sin() - m).abs() < 2e-15, "e {e} m {m}: {x}");
        // 100 steps, then at most log2(2 w / 8e-16) halvings.
        assert!(calls <= 155, "{calls} evaluations");
    }
}

#[test]
fn trips_meet_the_light_cone_when_newton_bounces() {
    let free = f64::INFINITY;
    // (distance, acceleration, cap on gamma, stopovers, return), event (t, along, across), send.
    // The first came back 3.74 years off, the others up to 13.
    for ((d, a, cap, stops, back), (t, x, y), send) in [
        (
            (10.0, 1.03, free, 0, false),
            (-5.229, -0.0925, 9.4045),
            false,
        ),
        (
            (4.25, 2.680313543172892, free, 0, false),
            (-4.135654390114874, 0.12710474096423519, 5.47895904743744),
            false,
        ),
        (
            (4.25, 2.64837015730559, free, 0, false),
            (8.193953725170696, 4.943786936693076, 4.757074211718749),
            true,
        ),
        (
            (10.0, 2.0507563390052757, free, 2, false),
            (24.161512244732318, 9.028650288195134, 13.436943436073705),
            true,
        ),
        (
            (10.0, 1.6504879416810354, 5.6152405025746654, 1, true),
            (-10.805743444834107, -0.4891765194303044, 13.323268836454874),
            false,
        ),
        (
            (100.0, 0.3165257601774988, free, 2, true),
            (99.07234241866267, 50.16330990750893, 108.12227450740606),
            false,
        ),
    ] {
        let trip = Trip::new(d, a, cap, stops, back).unwrap();
        let tau = trip.light_cone_tau(t, x, y, send).unwrap();
        let ship = trip.state(tau);
        let r = (x - ship.x).hypot(y);
        let miss = if send { ship.t + r - t } else { ship.t - r - t };
        assert!(
            miss.abs() < 1e-14 * (d + t.abs() + r),
            "d {d} a {a}: off by {miss:e}"
        );
    }
}

/// A clock on a unit circle seen from far away: along the line of sight its `t ∓ r` has the slope
/// `1 ± beta cos(phase)`, a factor `(1 + beta)/(1 - beta)` between its ends (11 to 15 here).
#[test]
fn a_circling_clock_meets_the_light_cone_when_newton_bounces() {
    // beta, starting phase, event (t, x, y), send; off by 0.66, 0.84 and 0.99 before
    for (beta, phase, (t, x, y), send) in [
        (0.876, 0.872, (0.0, 223.793, 3.479), false),
        (0.8478, 3.757, (0.0, 92.903, 3.391), false),
        (0.8264, 6.062, (327.212, 322.212, 2.379), true),
    ] {
        let seg = Segment::circular(
            0.0,
            f64::INFINITY,
            Vec3::ZERO,
            1.0,
            beta,
            Vec3::X,
            Vec3::Y,
            phase,
        );
        let event = Event::new(t, Vec3::new(x, y, 0.0));
        let (at, sign) = if send {
            (seg.send(event, 0.0, 1e4).unwrap(), 1.0)
        } else {
            (seg.recv(event, 0.0, 1e4).unwrap(), -1.0)
        };
        let miss = at + sign * seg.at(at).x.dist(event.x) - t;
        assert!(miss.abs() < 1e-12, "beta {beta}: off by {miss:e}");
    }
}

/// Rounding at the root puts Newton's step on the end of the bracket. Read as an escape, that sent a finished search
/// back to the middle of the bracket: up to 53 evaluations for these roots, where 12 are enough.
#[test]
fn newton_stops_once_it_has_converged() {
    let mut worst = 0;
    for k in 1..=200 {
        let m = 0.0157 * f64::from(k);
        let mut calls = 0;
        let x = newton(
            |x: f64| {
                calls += 1;
                (x - 0.5 * x.sin() - m, 1.0 - 0.5 * x.cos())
            },
            m - 0.5,
            m + 0.5,
            m,
        );
        assert!((x - 0.5 * x.sin() - m).abs() < 1e-15);
        worst = worst.max(calls);
    }
    assert!(worst <= 15, "{worst} evaluations");
    // an infinite slope gives a zero step, which says nothing about the root
    let x = newton(
        |x: f64| (x - 1.0, if x > 3.0 { f64::INFINITY } else { 1.0 }),
        0.0,
        10.0,
        8.0,
    );
    assert_eq!(x, 1.0);
}

/// Every piece of a ride: before launch, boost, coast, brake, stopovers, the way home and after arrival, for light
/// received and sent, near the line of flight and far from it.
#[test]
fn trips_meet_the_light_cone_on_every_piece() {
    let mut pieces = [0u32; 5];
    for (d, a, cap, stops, back) in [
        (10.0, 1.03, f64::INFINITY, 0, false),
        (10.0, 1.03, 1.5, 0, true),
        (25000.0, 1.03, f64::INFINITY, 0, true),
        (25000.0, 1.03, 40.0, 3, true),
        (1e-3, 0.2, 1.0 + 1e-7, 2, false),
    ] {
        let trip = Trip::new(d, a, cap, stops, back).unwrap();
        for i in 0..=40 {
            for j in 0..=6 {
                for across in [1e-6, 0.03, 0.4, 1.3] {
                    for send in [false, true] {
                        let t = trip.t_end * (f64::from(i) * 0.05 - 0.5);
                        let (x, y) = (d * (f64::from(j) * 0.3 - 0.4), d * across);
                        let tau = trip.light_cone_tau(t, x, y, send).unwrap();
                        let ship = trip.state(tau);
                        let r = (x - ship.x).hypot(y);
                        let sign = if send { 1.0 } else { -1.0 };
                        let miss = ship.t + sign * r - t;
                        // the residual's own rounding, and that of tau times the rate at which t passes
                        let scale = t.abs() + x.abs() + y + ship.t.abs() + ship.gamma * tau.abs();
                        assert!(
                            miss.abs() < 1e-15 * scale,
                            "d {d} cap {cap} t {t} x {x} y {y} send {send}: {miss:e}"
                        );
                        let s = tau.rem_euclid(trip.leg_tau);
                        let piece = if tau < 0.0 {
                            0
                        } else if tau > trip.tau {
                            4
                        } else if s <= trip.leg.ta {
                            1
                        } else if s <= trip.leg.ta + trip.leg.tc {
                            2
                        } else {
                            3
                        };
                        pieces[piece] += 1;
                    }
                }
            }
        }
    }
    assert!(pieces.iter().all(|&n| n > 200), "{pieces:?}");
}

/// Thrust at an angle to the motion: the closed form is on the light cone, on the side asked for.
#[test]
fn steered_thrust_meets_the_light_cone_in_closed_form() {
    let mut n = 0;
    for beta in [0.0, 0.6, 0.999] {
        for angle in [0.0, 0.7, 1.6, 2.9] {
            let g = Steered::new(
                1.0,
                f64::INFINITY,
                Vec3::new(0.3, -0.2, 0.1),
                Vec3::new(beta, 0.0, 0.0),
                Vec3::new(f64::cos(angle), f64::sin(angle), 0.0),
                0.8,
            )
            .unwrap();
            let seg = Segment::Steered(g);
            for k in 0..60 {
                let s = f64::from(k);
                let event = Event::new(
                    1.0 + 3.0 * (s * 0.7).sin(),
                    Vec3::new(4.0 * (s * 1.3).cos(), 3.0 * (s * 2.1).sin(), 0.05 * s),
                );
                for past in [false, true] {
                    let inside = seg.horizon_margin(event, past).unwrap();
                    if inside.abs() < 1e-6 {
                        continue;
                    }
                    let t = g.cone_closed_form(event, past);
                    assert_eq!(t.is_some(), inside > 0.0, "beta {beta} angle {angle} k {k}");
                    let Some(t) = t else { continue };
                    let r = seg.at(t).x.dist(event.x);
                    let sign = if past { 1.0 } else { -1.0 };
                    let miss = t + sign * r - event.t;
                    assert!(
                        miss.abs() < 1e-9 * (1.0 + t.abs() + r),
                        "beta {beta} angle {angle} k {k}: {miss:e}"
                    );
                    n += 1;
                }
            }
        }
    }
    assert!(n > 700, "{n}");
}
