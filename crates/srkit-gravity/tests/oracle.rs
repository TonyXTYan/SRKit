//! The gravity-dynamics rows of the shared physics oracle (`oracle/oracle.csv`), computed by integrating the
//! equations of motion rather than from the closed-form result `oracle_check.py` uses.

mod common;

use common::mercury_advance_arcsec_per_century;

const ORACLE: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../oracle/oracle.csv"
));

/// The stated value and tolerance of a row. Splits on the last commas so quoted quantities may hold commas.
fn row(id: &str) -> (f64, f64) {
    let line = ORACLE
        .lines()
        .find(|l| l.starts_with(&format!("{id},")))
        .unwrap_or_else(|| panic!("{id} is not in the oracle"));
    let mut fields = line.rsplitn(4, ',');
    let tolerance: f64 = fields.next().unwrap().parse().unwrap();
    let _unit = fields.next().unwrap();
    let stated: f64 = fields.next().unwrap().replace(',', "").parse().unwrap();
    (stated, tolerance)
}

/// SR-166: Mercury's perihelion advance from the Sun-Mercury EIH dynamics, 30 orbits at 8,000 steps each.
#[test]
fn sr_111_mercury_perihelion_advance() {
    let (stated, tolerance) = row("SR-166");
    let got = mercury_advance_arcsec_per_century();
    assert!(
        ((got - stated) / stated).abs() <= tolerance,
        "SR-166: computed {got}, stated {stated}"
    );
}

/// The test pair: G = 1, masses 0.5, separation 1, circular (each body at v = 0.5, period 2π).
fn pair(params: srkit_gravity::Params) -> srkit_gravity::System {
    use srkit_core::Vec3;
    use srkit_gravity::{Body, System};
    System::new(
        params,
        vec![
            Body::new(0.5, Vec3::new(0.5, 0.0, 0.0), Vec3::new(0.0, 0.5, 0.0)),
            Body::new(0.5, Vec3::new(-0.5, 0.0, 0.0), Vec3::new(0.0, -0.5, 0.0)),
        ],
    )
}

/// SR-167: Laplace's bound, from one orbit of the pair with the field pulled toward retarded positions at
/// c = 1000 (v/c = 5e-4), 1,600 steps.
#[test]
fn sr_112_laplace_retarded_pull() {
    use srkit_gravity::{Params, Propagation, Scheme};
    let (stated, tolerance) = row("SR-167");
    let mut s = pair(Params::newtonian(1.0, 1000.0).with_propagation(Propagation::Retarded));
    let e0 = s.energy();
    s.run(2.0 * core::f64::consts::PI / 1600.0, 1600, Scheme::Yoshida4);
    let got = (s.energy() - e0) / e0.abs();
    println!("SR-167: computed {got:.5e}, stated {stated}");
    assert!(
        ((got - stated) / stated).abs() <= tolerance,
        "SR-167: computed {got}, stated {stated}"
    );
}

/// SR-168: the pair integrated in its rest frame and placed at 0.6c along x. The global period is read from
/// successive upward zero crossings of body 0's global y-velocity (its sign follows the rest-frame one), not
/// from the Lorentz factor.
#[test]
fn sr_113_boosted_binary_period() {
    use srkit_core::Vec3;
    use srkit_gravity::{Params, Placement, Scheme};
    let (stated, tolerance) = row("SR-168");
    let c = 4.0;
    let p = 2.0 * core::f64::consts::PI;
    let mut s = pair(Params::newtonian(1.0, c));
    let mut place = Placement::new(
        &s,
        Vec3::new(0.6 * c, 0.0, 0.0),
        0.0,
        Vec3::ZERO,
        p / 2000.0,
        Scheme::Yoshida4,
    )
    .unwrap();
    let dt = 1e-3;
    let mut crossings = Vec::new();
    let mut prev = place.bodies_at(&mut s, 0.5).unwrap()[0].v.y;
    let mut t = 0.5;
    while crossings.len() < 3 {
        t += dt;
        let vy = place.bodies_at(&mut s, t).unwrap()[0].v.y;
        if prev < 0.0 && vy >= 0.0 {
            crossings.push(t - dt * vy / (vy - prev));
        }
        prev = vy;
    }
    let got = (crossings[2] - crossings[0]) / 2.0 / p;
    println!("SR-168: computed {got:.7}, stated {stated}");
    assert!(
        ((got - stated) / stated).abs() <= tolerance,
        "SR-168: computed {got}, stated {stated}"
    );
}
