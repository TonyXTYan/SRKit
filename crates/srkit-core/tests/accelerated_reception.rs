//! Analytic receive-time fixtures. Use c=1, as in the segment API.
use srkit_core::{
    kinematics::Event,
    segment::Segment,
    worldline::{anchor, Anchored, Worldline},
    Vec3,
};

fn close(actual: f64, expected: f64) {
    assert!(
        (actual - expected).abs() <= 2e-11,
        "expected {expected:.16e}, got {actual:.16e}"
    );
}

#[test]
fn head_on_thrust_beats_the_initial_speed_proper_time_budget() {
    let segs = [Anchored::new(
        Segment::hyperbolic(0.0, 5.0, Vec3::ZERO, Vec3::X, 1.0, 0.0),
        0.0,
    )];
    let ship = Worldline::new(&segs).unwrap();
    let flash = Event::new(0.0, Vec3::X);
    let received = ship.recv(flash);

    // t+x = exp(tau)-1 = 1, so t=3/4, x=1/4, tau=ln(2).
    close(received, 0.75);
    close(ship.at(received).x.x, 0.25);
    close(ship.tau(received), std::f64::consts::LN_2);
    assert!(received >= 0.5, "the coordinate-time bound remains safe");
    assert!(
        ship.tau(received) < 1.0,
        "initial rapidity is not a future cap"
    );
    assert!(0.74 - ship.at(0.74).x.dist(flash.x) < 0.0);
    assert!(0.76 - ship.at(0.76).x.dist(flash.x) > 0.0);
}

#[test]
fn analytic_receptions_hold_for_translated_and_rotated_seats() {
    let start = 37.0;
    let origin = Vec3::new(3.0, -2.0, 4.0);
    for (axis, acceleration, initial_rapidity, gap) in [
        (Vec3::Y, 0.4_f64, 0.8_f64, 3.0_f64),
        (-Vec3::X, 1.0, -0.5, 1.0),
        (Vec3::Z, 0.125, 0.0, 0.5),
    ] {
        let segs = [Anchored::new(
            Segment::hyperbolic(
                start,
                start + 30.0,
                origin,
                axis,
                acceleration,
                initial_rapidity,
            ),
            11.0,
        )];
        let ship = Worldline::new(&segs).unwrap();
        let flash = Event::new(start, origin + axis * gap);
        // Integral of exp(initial_rapidity + acceleration * tau) equals the gap.
        let elapsed_tau = (acceleration * gap * (-initial_rapidity).exp()).ln_1p() / acceleration;
        let elapsed_t = ((initial_rapidity + acceleration * elapsed_tau).sinh()
            - initial_rapidity.sinh())
            / acceleration;
        let received = ship.recv(flash);
        close(received, start + elapsed_t);
        close(ship.tau(received), 11.0 + elapsed_tau);
        assert!(received - start >= gap / 2.0);
    }
}

#[test]
fn continued_recession_has_a_finite_range_for_reception() {
    let segs = [Anchored::new(
        Segment::hyperbolic(0.0, 5.0, Vec3::ZERO, Vec3::X, 1.0, 0.0),
        0.0,
    )];
    let ship = Worldline::new(&segs).unwrap();
    let received = ship.recv(Event::new(0.0, -Vec3::X * 0.75));
    // t-x = 1-exp(-tau) = 3/4. A gap greater than 1 never closes.
    close(received, 1.875);
    close(ship.tau(received), 4.0_f64.ln());
    assert_eq!(ship.recv(Event::new(0.0, -Vec3::X * 1.25)), f64::INFINITY);
}

#[test]
fn signal_at_the_coast_to_thrust_join_is_not_lost() {
    let mut segs = [
        Anchored::new(Segment::rest(0.0, 1.0, Vec3::ZERO), 0.0),
        Anchored::new(
            Segment::hyperbolic(1.0, 8.0, Vec3::ZERO, Vec3::X, 1.0, 0.0),
            0.0,
        ),
    ];
    anchor(&mut segs, 0.0, 0.0);
    let ship = Worldline::new(&segs).unwrap();
    close(ship.recv(Event::new(0.0, Vec3::X * 0.9)), 0.9);
    let at_join = ship.recv(Event::new(0.0, Vec3::X));
    close(at_join, 1.0);
    close(ship.tau(at_join), 1.0);
    let after_join = ship.recv(Event::new(0.0, Vec3::X * 2.0));
    close(after_join, 1.75);
    close(ship.tau(after_join), 1.0 + std::f64::consts::LN_2);
}
