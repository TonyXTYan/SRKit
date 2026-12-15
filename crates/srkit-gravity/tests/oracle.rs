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
