//! Units, conventions and measured inputs in one place: `cargo run --example uncertain`.
//!
//! Each block prints a result with its one-sigma spread and says what it depends on.

use srkit_core::conventions::Signature::{MostlyMinus, MostlyPlus};
use srkit_core::kinematics::{gamma_of_speed, FourVector};
use srkit_core::systems::{Charge, Constants, Dim, UnitSystem};
use srkit_core::uncertain::{monte_carlo, through, Uncertain};
use srkit_core::units::{EV, GM_SUN_MEASURED};
use srkit_core::Vec3;

fn main() {
    println!("1. Units: the same quantity in four systems");
    let gev = UnitSystem::energy(1e9 * EV, Charge::HeavisideLorentz);
    let planck = UnitSystem::planck(Charge::Gaussian);
    let metres = UnitSystem::geometrised(1.0, Charge::Gaussian);
    let proton = 0.938_272_088; // GeV
    println!("   a proton's mass: {proton} GeV");
    println!("     = {:.6e} kg", gev.to_si(proton, Dim::MASS));
    println!(
        "     = {:.4e} Planck masses",
        gev.convert(proton, Dim::MASS, &planck)
    );
    println!(
        "     = {:.4e} m (G = c = 1)",
        gev.convert(proton, Dim::MASS, &metres)
    );
    println!(
        "     its inverse is a length, {:.4e} m, or a time, {:.4e} s: say which",
        gev.to_si(1.0 / proton, Dim::LENGTH),
        gev.to_si(1.0 / proton, Dim::TIME),
    );

    println!("2. Correlations: the Sun's Schwarzschild radius");
    let k = Constants::<3>::measured(0, None); // source 0: Newton's G
    let gm = GM_SUN_MEASURED.source::<3>(1); // source 1: the Sun's GM
    let kg = gm / k.g;
    println!("   M in kg:                       {kg}");
    let r = |x, dim| 2.0 * metres.from_si_uncertain(x, dim, &k);
    println!(
        "   from GM:                       {} m",
        r(gm, Dim::GRAVITATIONAL_PARAMETER)
    );
    println!("   from that M, G's error shared: {} m", r(kg, Dim::MASS));
    let forgot = Uncertain::source(kg.v, kg.sigma(), 2);
    println!(
        "   from M, the link forgotten:    {} m",
        r(forgot, Dim::MASS)
    );

    println!("3. SRKit's own functions, untouched");
    let [beta, life] = Uncertain::independent([0.9994, 2.196_981_1], [1e-5, 2.2e-6]);
    let seen = through(|[b, t]| [gamma_of_speed(b).unwrap() * t], &[beta, life]);
    println!("   a muon at β = {beta} lives    {} µs", seen.out[0]);

    println!("4. Too close to c for a σ");
    let beta = Uncertain::<1>::source(0.999, 0.0007, 0);
    let gamma = 1.0 / (1.0 - beta * beta).sqrt();
    println!("   γ at β = {beta}: {gamma}");
    let mut buf = [0.0; 20_000];
    let mc = monte_carlo(
        |[b]| gamma_of_speed(b).unwrap_or(f64::NAN),
        &[beta],
        1,
        &mut buf,
    );
    println!(
        "   sampled: median {:.1}, 68% between {:.1} and {:.1}; {:.1}% of the draws have β > 1",
        mc.median,
        mc.low,
        mc.high,
        100.0 * mc.outside as f64 / mc.draws as f64
    );

    println!("5. Signature");
    let u = FourVector::velocity(Vec3::new(0.6, 0.0, 0.0)).unwrap();
    println!(
        "   u·u is {:+} in (+ − − −) and {:+} in (− + + +)",
        MostlyMinus.dot(u, u),
        MostlyPlus.dot(u, u)
    );
    println!(
        "   u_t is {:+} and {:+}; u^t is {} in both",
        MostlyMinus.lower(u).t,
        MostlyPlus.lower(u).t,
        u.t
    );
}
