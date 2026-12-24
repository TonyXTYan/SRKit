//! Systems of units, and conversion between any two of them.
//!
//! ## What a natural system is
//!
//! "Setting `c = ħ = 1`" is a choice of units like any other: pick units of mass, length and time such that `c` and
//! `ħ` come out as the number 1. So one description covers SI, `c = 1`, geometrised, particle-physics and Planck
//! units: five base units, each a definite amount of SI. A quantity of dimension `mass^a length^b time^c
//! temperature^d charge^e` ([`Dim`]) is then converted by one factor, the same product of base units.
//!
//! | system | set to 1 | left to choose | base units |
//! |---|---|---|---|
//! | [`UnitSystem::SI`] | | | kg, m, s, K, C |
//! | [`UnitSystem::light`] | `c` | a time `T` | kg, `cT`, `T`, K, C |
//! | [`UnitSystem::geometrised`] | `G c k` | a length `L` | `Lc²/G`, `L`, `L/c`, `Lc⁴/Gk` |
//! | [`UnitSystem::energy`] | `ħ c k` | an energy `E` | `E/c²`, `ħc/E`, `ħ/E`, `E/k` |
//! | [`UnitSystem::planck`] | `G ħ c k` | nothing | `√(ħc/G)`, `√(ħG/c³)`, `√(ħG/c⁵)`, `√(ħc⁵/Gk²)` |
//! | [`UnitSystem::reduced_planck`] | `8πG ħ c k` | nothing | the same with `8πG` for `G` |
//!
//! ## Why the dimension must be given
//!
//! In a natural system different dimensions share a unit: with `ħ = c = 1` a mass, a momentum and an inverse length
//! are all energies ([`Dim::energy_power`]), and with `G = c = 1` a mass and a time are lengths
//! ([`Dim::length_power`]). The bare number no longer says which it is, so every conversion here asks.
//!
//! ## Electric charge
//!
//! Two conventions are in use, and they differ by `√4π` in the number for a charge. The systems that fix one ask
//! for it: see [`Charge`].
//!
//! ## Where uncertainty enters
//!
//! Since 2019 `c`, `ħ`, `k` and the electronvolt are exact, so conversions between SI and particle-physics units add
//! no error. `G` (22 parts in a million) and `ε₀` (0.15 in 10⁹) are measured, and their errors enter exactly as often
//! as they do in the factor. [`UnitSystem::power_of_g`] gives the power, and [`UnitSystem::to_si_uncertain`]
//! carries it.
//!
//! This settles by itself the trap that a mass sets. `GM` has the dimension `length³/time²`, no mass in it, so
//! turning a measured `GM` into geometrised units involves no `G` and picks up none of its error. A mass in
//! kilograms does involve it:
//!
//! ```
//! use srkit_core::systems::{Charge, Constants, Dim, UnitSystem};
//! use srkit_core::units::{G_NEWTON_MEASURED, GM_SUN_MEASURED};
//!
//! let metres = UnitSystem::geometrised(1.0, Charge::Gaussian); // G = c = 1, lengths in metres
//! let k = Constants::<2>::measured(0, None); // G is source 0; ε₀ taken as exact
//! let gm = GM_SUN_MEASURED.source::<2>(1); // known to 8 parts in 10¹³
//!
//! // GM as a length, straight from the measured GM: 1476.6250385 m, good to a nanometre
//! let good = metres.from_si_uncertain(gm, Dim::GRAVITATIONAL_PARAMETER, &k);
//! assert!((good.v - 1476.625_038).abs() < 1e-5 && good.sigma() < 1.2e-9);
//!
//! // the same through the mass in kg: G's error comes in with M = GM/G and goes out again with the conversion
//! let m = gm / k.g;
//! assert!(m.sigma() / m.v > 2.2e-5);
//! let same = metres.from_si_uncertain(m, Dim::MASS, &k);
//! assert!((same.sigma() / good.sigma() - 1.0).abs() < 1e-4);
//!
//! // a mass weighed independently of G does keep it: 3 cm
//! let weighed = metres.from_si_uncertain(m.v.into(), Dim::MASS, &k);
//! assert!((weighed.sigma() / weighed.v / G_NEWTON_MEASURED.relative() - 1.0).abs() < 1e-9);
//! ```

use core::f64::consts::PI;
use libm::{pow, sqrt};

use crate::uncertain::Uncertain;
use crate::units::{
    Units, BOLTZMANN, C, EPSILON_0, EPSILON_0_MEASURED, G_NEWTON, G_NEWTON_MEASURED, HBAR,
};

/// The dimension of a quantity, as powers of mass, length, time, temperature and electric charge.
///
/// ```
/// use srkit_core::systems::Dim;
/// assert_eq!(Dim::MASS.times(Dim::SPEED.pow(2)), Dim::ENERGY);
/// assert_eq!(Dim::LENGTH.pow(2).energy_power(), -2); // a cross-section is an energy⁻²
/// assert_eq!(Dim::ACTION.length_power(), 2); // an angular momentum is a length² when G = c = 1
/// ```
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
#[allow(missing_docs)]
pub struct Dim {
    pub mass: i8,
    pub length: i8,
    pub time: i8,
    pub temperature: i8,
    pub charge: i8,
}

impl Dim {
    /// `mass^a length^b time^c`.
    pub const fn new(mass: i8, length: i8, time: i8) -> Self {
        Self {
            mass,
            length,
            time,
            temperature: 0,
            charge: 0,
        }
    }

    /// A pure number: a rapidity, an angle, a redshift.
    pub const NONE: Self = Self::new(0, 0, 0);
    /// Mass.
    pub const MASS: Self = Self::new(1, 0, 0);
    /// Length.
    pub const LENGTH: Self = Self::new(0, 1, 0);
    /// Time.
    pub const TIME: Self = Self::new(0, 0, 1);
    /// Temperature.
    pub const TEMPERATURE: Self = Self {
        temperature: 1,
        ..Self::NONE
    };
    /// Electric charge.
    pub const CHARGE: Self = Self {
        charge: 1,
        ..Self::NONE
    };
    /// Speed.
    pub const SPEED: Self = Self::new(0, 1, -1);
    /// Acceleration.
    pub const ACCELERATION: Self = Self::new(0, 1, -2);
    /// Frequency, a rate, an angular velocity.
    pub const RATE: Self = Self::new(0, 0, -1);
    /// Momentum.
    pub const MOMENTUM: Self = Self::new(1, 1, -1);
    /// Energy.
    pub const ENERGY: Self = Self::new(1, 2, -2);
    /// Action and angular momentum.
    pub const ACTION: Self = Self::new(1, 2, -1);
    /// Force.
    pub const FORCE: Self = Self::new(1, 1, -2);
    /// Power, luminosity.
    pub const POWER: Self = Self::new(1, 2, -3);
    /// Energy density and pressure.
    pub const ENERGY_DENSITY: Self = Self::new(1, -1, -2);
    /// Mass density.
    pub const MASS_DENSITY: Self = Self::new(1, -3, 0);
    /// Area, cross-section.
    pub const AREA: Self = Self::new(0, 2, 0);
    /// Curvature, and the cosmological constant as a length⁻².
    pub const CURVATURE: Self = Self::new(0, -2, 0);
    /// `GM`. No mass in it: see the module documentation.
    pub const GRAVITATIONAL_PARAMETER: Self = Self::new(0, 3, -2);

    /// The dimension of a product.
    pub const fn times(self, o: Self) -> Self {
        Self {
            mass: self.mass + o.mass,
            length: self.length + o.length,
            time: self.time + o.time,
            temperature: self.temperature + o.temperature,
            charge: self.charge + o.charge,
        }
    }
    /// The dimension of a quotient.
    pub const fn over(self, o: Self) -> Self {
        self.times(o.pow(-1))
    }
    /// The dimension of a power.
    pub const fn pow(self, n: i8) -> Self {
        Self {
            mass: self.mass * n,
            length: self.length * n,
            time: self.time * n,
            temperature: self.temperature * n,
            charge: self.charge * n,
        }
    }
    /// The power of energy it becomes when `ħ = c = k = 1` (its "mass dimension"): lengths and times are inverse
    /// energies, charges are numbers.
    pub const fn energy_power(self) -> i8 {
        self.mass - self.length - self.time + self.temperature
    }
    /// The power of length it becomes when `G = c = k = 1`.
    pub const fn length_power(self) -> i8 {
        self.mass + self.length + self.time + self.temperature + self.charge
    }
}

/// Which constant of electrostatics is 1, in the systems that fix one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Charge {
    /// `ε₀ = 1`: the force is `q₁q₂/4πr²` and `α = e²/4π`, so `e = 0.303`. Usual in particle physics.
    HeavisideLorentz,
    /// `4πε₀ = 1`: the force is `q₁q₂/r²` and `α = e²`, so `e = 0.0854`. Usual in general relativity, where the
    /// Reissner–Nordström metric then reads `1 − 2M/r + Q²/r²`.
    Gaussian,
}

/// One base unit: its size in SI, and twice the powers of `G` and `ε₀` in it (twice, because square roots occur).
#[derive(Clone, Copy, Debug, PartialEq)]
struct Base {
    si: f64,
    g2: i8,
    eps2: i8,
}

impl Base {
    const fn exact(si: f64) -> Self {
        Self { si, g2: 0, eps2: 0 }
    }
    const fn with_g(si: f64, g2: i8) -> Self {
        Self { si, g2, eps2: 0 }
    }
}

/// A system of units: the size of its five base units. See the [module documentation](self).
///
/// ```
/// use srkit_core::systems::{Charge, Dim, UnitSystem};
/// use srkit_core::units::EV;
/// let gev = UnitSystem::energy(1e9 * EV, Charge::HeavisideLorentz);
/// // a cross-section of 1 GeV⁻² is 0.389379 millibarn (1 mb = 1e-31 m²)
/// assert!((gev.to_si(1.0, Dim::AREA) / 1e-31 - 0.389_379_372).abs() < 1e-9);
/// // a proton's mass, 0.938272 GeV, in kilograms
/// assert!((gev.to_si(0.938_272_088, Dim::MASS) / 1.672_621_92e-27 - 1.0).abs() < 1e-8);
/// // straight from one natural system to another: the proton in Planck masses
/// let planck = UnitSystem::planck(Charge::HeavisideLorentz);
/// assert!((gev.convert(0.938_272_088, Dim::MASS, &planck) / 7.685e-20 - 1.0).abs() < 1e-3);
/// ```
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct UnitSystem {
    mass: Base,
    length: Base,
    time: Base,
    temperature: Base,
    charge: Base,
}

impl UnitSystem {
    /// Kilogram, metre, second, kelvin, coulomb.
    pub const SI: Self = Self {
        mass: Base::exact(1.0),
        length: Base::exact(1.0),
        time: Base::exact(1.0),
        temperature: Base::exact(1.0),
        charge: Base::exact(1.0),
    };

    /// `c = 1` with the unit of time of `units`; the rest stays SI. Energies are then in kilograms. This is what
    /// SRKit computes in, and agrees with [`Units`]' own methods to rounding.
    pub fn light(units: Units) -> Self {
        Self {
            length: Base::exact(units.length_m()),
            time: Base::exact(units.time_s),
            ..Self::SI
        }
    }

    /// `G = c = k = 1` with lengths in units of `length_m` metres. This is what GRKit computes in.
    ///
    /// For results "in units of M" take `length_m = GM/c²` ([`UnitSystem::of_mass`]). If the mass has an error
    /// bar, don't make it a unit: use metres here and let the mass be a length with an uncertainty, or its error is
    /// lost from everything measured in it.
    pub fn geometrised(length_m: f64, charge: Charge) -> Self {
        let mass = length_m * C / G_NEWTON * C;
        Self {
            mass: Base::with_g(mass, -2),
            length: Base::exact(length_m),
            time: Base::exact(length_m / C),
            temperature: Base::with_g(mass * C / BOLTZMANN * C, -2),
            charge: Base::exact(1.0),
        }
        .with_charge(charge)
    }

    /// [`UnitSystem::geometrised`] with a body's `GM` (m³/s²) as the unit: its mass is 1.
    pub fn of_mass(gm: f64, charge: Charge) -> Self {
        Self::geometrised(gm / C / C, charge)
    }

    /// `ħ = c = k = 1` with energies in units of `joules`: `1e9 * units::EV` for GeV.
    pub fn energy(joules: f64, charge: Charge) -> Self {
        Self {
            mass: Base::exact(joules / C / C),
            length: Base::exact(HBAR * C / joules),
            time: Base::exact(HBAR / joules),
            temperature: Base::exact(joules / BOLTZMANN),
            charge: Base::exact(1.0),
        }
        .with_charge(charge)
    }

    /// `G = ħ = c = k = 1`.
    pub fn planck(charge: Charge) -> Self {
        Self::planck_with(G_NEWTON, charge)
    }

    /// `8πG = ħ = c = k = 1`, usual in cosmology and supergravity: Einstein's equation is `G_μν = T_μν` and the
    /// unit of mass `√(ħc/8πG)` = 2.435 × 10¹⁸ GeV.
    pub fn reduced_planck(charge: Charge) -> Self {
        Self::planck_with(8.0 * PI * G_NEWTON, charge)
    }

    fn planck_with(g: f64, charge: Charge) -> Self {
        let mass = sqrt(HBAR * C / g);
        let length = HBAR / (mass * C);
        Self {
            mass: Base::with_g(mass, -1),
            length: Base::with_g(length, 1),
            time: Base::with_g(length / C, 1),
            temperature: Base::with_g(mass * C / BOLTZMANN * C, -1),
            charge: Base::exact(1.0),
        }
        .with_charge(charge)
    }

    /// With `κε₀ = 1` (`κ` = 1 or 4π) the force `q²/4πε₀r²` has no constant left but a number, so
    /// `q² = κε₀ · energy · length`.
    fn with_charge(mut self, charge: Charge) -> Self {
        let k = match charge {
            Charge::HeavisideLorentz => EPSILON_0,
            Charge::Gaussian => 4.0 * PI * EPSILON_0,
        };
        self.charge = Base {
            si: C * sqrt(k * self.mass.si * self.length.si),
            g2: (self.mass.g2 + self.length.g2) / 2,
            eps2: 1,
        };
        self
    }

    fn bases(&self, dim: Dim) -> [(Base, i8); 5] {
        [
            (self.mass, dim.mass),
            (self.length, dim.length),
            (self.time, dim.time),
            (self.temperature, dim.temperature),
            (self.charge, dim.charge),
        ]
    }

    /// The SI size of one unit of dimension `dim`.
    ///
    /// Good to a few ULP. Overflows to infinity or 0 only for high powers of extreme units, such as a Planck
    /// time⁻⁸; every dimension named in [`Dim`] is finite in every system here.
    pub fn unit(&self, dim: Dim) -> f64 {
        self.bases(dim)
            .iter()
            .fold(1.0, |f, &(b, n)| f * power(b.si, n))
    }

    /// The power of `G` in [`UnitSystem::unit`]: the factor's relative uncertainty is `|power| · 2.2 × 10⁻⁵`.
    /// Zero for everything in SI, `c = 1` and particle-physics units. Half-integers occur in Planck units.
    pub fn power_of_g(&self, dim: Dim) -> f64 {
        0.5 * self.twice(dim, |b| b.g2)
    }

    /// The power of `ε₀` in [`UnitSystem::unit`].
    pub fn power_of_epsilon0(&self, dim: Dim) -> f64 {
        0.5 * self.twice(dim, |b| b.eps2)
    }

    fn twice(&self, dim: Dim, of: impl Fn(Base) -> i8) -> f64 {
        self.bases(dim)
            .iter()
            .map(|&(b, n)| of(b) as f64 * n as f64)
            .sum()
    }

    /// A number in this system to SI.
    pub fn to_si(&self, x: f64, dim: Dim) -> f64 {
        x * self.unit(dim)
    }
    /// SI to a number in this system.
    #[allow(clippy::wrong_self_convention)]
    pub fn from_si(&self, x: f64, dim: Dim) -> f64 {
        x / self.unit(dim)
    }
    /// A number in this system to one in `to`.
    pub fn convert(&self, x: f64, dim: Dim, to: &Self) -> f64 {
        x * (self.unit(dim) / to.unit(dim))
    }

    /// [`UnitSystem::to_si`] with the errors of `x` and of the constants in the factor.
    pub fn to_si_uncertain<const N: usize>(
        &self,
        x: Uncertain<N>,
        dim: Dim,
        k: &Constants<N>,
    ) -> Uncertain<N> {
        x * self.unit(dim) * k.factor(self.power_of_g(dim), self.power_of_epsilon0(dim))
    }
    /// [`UnitSystem::from_si`] with the errors of `x` and of the constants in the factor.
    #[allow(clippy::wrong_self_convention)]
    pub fn from_si_uncertain<const N: usize>(
        &self,
        x: Uncertain<N>,
        dim: Dim,
        k: &Constants<N>,
    ) -> Uncertain<N> {
        x / self.unit(dim) * k.factor(-self.power_of_g(dim), -self.power_of_epsilon0(dim))
    }
    /// [`UnitSystem::convert`] with the errors of `x` and of the constants in the factor. What both systems share
    /// cancels: Planck to geometrised units involves `√G`, not `G^{3/2}`.
    pub fn convert_uncertain<const N: usize>(
        &self,
        x: Uncertain<N>,
        dim: Dim,
        to: &Self,
        k: &Constants<N>,
    ) -> Uncertain<N> {
        x * (self.unit(dim) / to.unit(dim))
            * k.factor(
                self.power_of_g(dim) - to.power_of_g(dim),
                self.power_of_epsilon0(dim) - to.power_of_epsilon0(dim),
            )
    }
}

/// `xⁿ` by one call that rounds once, so that `unit(LENGTH²)` is within an ULP or so of `unit(LENGTH)²`.
fn power(x: f64, n: i8) -> f64 {
    match n {
        0 => 1.0,
        1 => x,
        -1 => 1.0 / x,
        _ => pow(x, n as f64),
    }
}

/// The two measured constants that a change of units can involve, as [`Uncertain`] numbers of the calculation at hand.
/// Use the one value throughout, so that an error that enters twice is known to be the same error.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Constants<const N: usize> {
    /// Newton's `G`, m³ kg⁻¹ s⁻².
    pub g: Uncertain<N>,
    /// The vacuum permittivity `ε₀`, F/m.
    pub epsilon0: Uncertain<N>,
}

impl<const N: usize> Constants<N> {
    /// Both taken as exact.
    pub fn exact() -> Self {
        Self {
            g: Uncertain::exact(G_NEWTON),
            epsilon0: Uncertain::exact(EPSILON_0),
        }
    }
    /// CODATA 2018 uncertainties: `G` as source `g`, and `ε₀` as source `epsilon0`, or exact if that is `None`.
    ///
    /// # Panics
    /// If an index is not below `N`.
    pub fn measured(g: usize, epsilon0: Option<usize>) -> Self {
        Self {
            g: G_NEWTON_MEASURED.source(g),
            epsilon0: match epsilon0 {
                Some(k) => EPSILON_0_MEASURED.source(k),
                None => Uncertain::exact(EPSILON_0),
            },
        }
    }
    /// `(G/G₀)^p (ε₀/ε₀₀)^q` about the nominal values: 1, with the errors.
    fn factor(&self, p: f64, q: f64) -> Uncertain<N> {
        (self.g / G_NEWTON).powf(p) * (self.epsilon0 / EPSILON_0).powf(q)
    }
}
