//! What a moving observer sees: where a source appears, how its light is shifted and how fast its clock seems to
//! run; and the diffraction and link-budget formulas for telescopes and beams.

use core::f64::consts::PI;

use crate::{units, vec3::Vec3, Error};

/// How a source looks to an observer moving at rapidity `phi` along the forward axis.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Seen {
    /// Doppler factor of the source's light and clock rate: `gamma (1 + beta cos theta)`, where `theta` is the
    /// rest-frame angle of the source from the direction of motion. Above 1 is a blueshift.
    pub doppler: f64,
    /// Angle of the source from the forward axis in the rest frame of the stars.
    pub theta: f64,
    /// Angle from the forward axis as the moving observer sees it: `tan(theta'/2) = e^(-phi) tan(theta/2)`.
    pub theta_seen: f64,
    /// The seen unit direction towards the source in the observer's forward, right and up axes.
    pub forward: f64,
    pub right: f64,
    pub up: f64,
}

/// Aberration and Doppler shift in a ship-aligned basis.
///
/// `(a, br, bu)` is the direction **towards the source** in the rest frame of the stars, in the observer's
/// forward, right and up axes; it need not be a unit vector. With `aberration = false` the seen direction is left
/// as the rest-frame one (the Doppler factor is unchanged), for a display that turns aberration off.
///
/// The Doppler factor is formed as `e^phi cos²(theta/2) + e^(-phi) sin²(theta/2)`, which is exact in form and
/// has no cancellation at any rapidity.
pub fn observe(phi: f64, a: f64, br: f64, bu: f64, aberration: bool) -> Result<Seen, Error> {
    if !phi.is_finite() || !a.is_finite() || !br.is_finite() || !bu.is_finite() {
        return Err(Error::InvalidInput);
    }
    let scale = a.abs().max(br.abs()).max(bu.abs());
    if scale == 0.0 {
        return Err(Error::InvalidInput);
    }
    let (a, br, bu) = (a / scale, br / scale, bu / scale);
    let transverse = crate::math::hypot(br, bu);
    let length = crate::math::hypot(a, transverse);
    let (cosine, sine) = (a / length, transverse / length);
    let theta = libm::atan2(transverse, a);
    // cos(theta/2) and sin(theta/2); the small one comes from sin(theta) rather than from 1 -+ cos(theta)
    let (ch, sh) = if a >= 0.0 {
        let ch = crate::math::sqrt(0.5 * (1.0 + cosine));
        (ch, sine / (2.0 * ch))
    } else {
        let sh = crate::math::sqrt(0.5 * (1.0 - cosine));
        (sine / (2.0 * sh), sh)
    };
    let weighted_exp = |exponent: f64, weight: f64| {
        if weight == 0.0 {
            0.0
        } else {
            libm::exp(exponent + 2.0 * libm::log(weight))
        }
    };
    let doppler = weighted_exp(phi, ch) + weighted_exp(-phi, sh);
    if !doppler.is_finite() {
        return Err(Error::Overflow);
    }
    if doppler == 0.0 {
        return Err(Error::PrecisionLoss);
    }
    let theta_seen = if !aberration || transverse == 0.0 {
        theta
    } else if phi >= 0.0 {
        2.0 * libm::atan2(libm::exp(-phi) * sh, ch)
    } else {
        2.0 * libm::atan2(sh, libm::exp(phi) * ch)
    };
    let forward = if transverse == 0.0 {
        cosine
    } else {
        libm::cos(theta_seen)
    };
    let projected = libm::sin(theta_seen);
    let (right, up) = if transverse > 0.0 {
        (br / transverse * projected, bu / transverse * projected)
    } else {
        (0.0, 0.0)
    };
    Ok(Seen {
        doppler,
        theta,
        theta_seen,
        forward,
        right,
        up,
    })
}

/// Where a source appears to a moving observer, as a vector, and how its light is shifted.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SeenDirection {
    /// Unit direction towards the source in the observer's frame. Its axes are the rest frame's axes carried over
    /// by the pure boost: no rotation is added, so for an observer at rest it is the rest-frame direction.
    pub dir: Vec3,
    /// Doppler factor of the source's light as the observer receives it: `gamma (1 + beta·n)` for a source in
    /// rest-frame direction `n`. Above 1 is a blueshift.
    pub doppler: f64,
}

/// Aberration and Doppler for an observer moving in any direction: [`observe`] with the axes built from the
/// velocity.
///
/// `rapidity` points along the observer's velocity with length its rapidity (as [`crate::kinematics::boost_rapidity`]
/// takes it), in the rest frame of the sources. `toward` is the direction towards the source in that frame; it need
/// not be a unit vector. The result is the direction the observer sees and the Doppler factor.
///
/// This is what a first-person view of a world at rest needs: every ray reaching the observer left a source at rest
/// in that frame, so the observer's image is the rest-frame camera's image at the same event, remapped pixel by
/// pixel. [`deaberrate`] is the remap.
pub fn aberrate(rapidity: Vec3, toward: Vec3) -> Result<SeenDirection, Error> {
    if !rapidity.is_finite() || !toward.is_finite() {
        return Err(Error::InvalidInput);
    }
    let scale = toward.x.abs().max(toward.y.abs()).max(toward.z.abs());
    if scale == 0.0 {
        return Err(Error::InvalidInput);
    }
    let n = toward / scale;
    let n = n / n.norm();
    let phi = rapidity.norm();
    if phi == 0.0 {
        return Ok(SeenDirection {
            dir: n,
            doppler: 1.0,
        });
    }
    let f = rapidity / phi;
    let along = n.dot(f);
    let perp = n - f * along;
    let across = perp.norm();
    let seen = observe(phi, along, across, 0.0, true)?;
    let dir = if across > 0.0 {
        f * seen.forward + perp * (seen.right / across)
    } else {
        f * seen.forward
    };
    Ok(SeenDirection {
        dir,
        doppler: seen.doppler,
    })
}

/// [`aberrate`] prepared for one observer and many sources: a star field, the vertices of a sky mesh.
///
/// The observer's rapidity is fixed, so `e^phi`, `e^-phi` and the direction of motion are worked out once, and each
/// source then costs a square root, a division and a few dozen multiplications, with no other function calls.
/// With `n` the unit direction towards the source, `f` the direction of motion, `c² = |n + f|²/4` and
/// `s² = |n - f|²/4` (`cos²` and `sin²` of half the angle between them, both without cancellation):
///
/// * Doppler factor `D = e^phi c² + e^-phi s²`, the form [`observe`] uses;
/// * seen direction `(f (e^phi c² - e^-phi s²) + f × (n × f)) / D`, from `tan(theta'/2) = e^-phi tan(theta/2)`:
///   `cos theta' = (e^phi c² - e^-phi s²) / D` and `sin theta' = sin theta / D`.
///
/// It agrees with [`aberrate`] to rounding (`tests` hold it to `1e-14` in `D` and `1e-14 / D` in each component of
/// the direction over the whole sky at rapidities up to 50; the `1 / D` is the magnification of the sky behind
/// the observer, which amplifies any rounding of the input in both). Above a rapidity of 600 `e^phi` is too near
/// overflow, and every call falls back to [`aberrate`] itself.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Aberration {
    rapidity: Vec3,
    // unit direction of motion (x at rest), e^phi, e^-phi
    f: Vec3,
    ep: f64,
    em: f64,
    // phi > FAST_LIMIT: every call goes through `aberrate`
    slow: bool,
}

/// Above this rapidity [`Aberration`] calls [`aberrate`] for each source.
const FAST_LIMIT: f64 = 600.0;

impl Aberration {
    /// For an observer with rapidity vector `rapidity` (as [`aberrate`] takes it).
    pub fn new(rapidity: Vec3) -> Result<Self, Error> {
        if !rapidity.is_finite() {
            return Err(Error::InvalidInput);
        }
        let phi = rapidity.norm();
        // at rest any unit f will do: e^0 = 1 makes the map the identity to rounding
        let f = if phi > 0.0 { rapidity / phi } else { Vec3::X };
        Ok(Self {
            rapidity,
            f,
            ep: libm::exp(phi),
            em: libm::exp(-phi),
            slow: phi > FAST_LIMIT,
        })
    }

    /// The observer's rapidity vector.
    pub fn rapidity(&self) -> Vec3 {
        self.rapidity
    }

    /// Where a source in rest-frame direction `toward` appears, and its Doppler factor: [`aberrate`] to rounding.
    pub fn apply(&self, toward: Vec3) -> Result<SeenDirection, Error> {
        if self.slow {
            return aberrate(self.rapidity, toward);
        }
        if !toward.is_finite() {
            return Err(Error::InvalidInput);
        }
        let scale = toward.x.abs().max(toward.y.abs()).max(toward.z.abs());
        if scale == 0.0 {
            return Err(Error::InvalidInput);
        }
        Ok(self.unit(toward / scale))
    }

    /// The fast path for `m`, a finite vector whose largest component is 1 in size (so `|m|²` is in `[1, 3]` and
    /// cannot overflow).
    #[inline(always)]
    fn unit(&self, m: Vec3) -> SeenDirection {
        let n = m / crate::math::sqrt(m.norm_squared());
        let f = self.f;
        let c2 = (n + f).norm_squared() * 0.25;
        let s2 = (n - f).norm_squared() * 0.25;
        let a = self.ep * c2;
        let b = self.em * s2;
        let doppler = a + b;
        // the part of n across the motion, as f × (n × f): exact zero along the line of motion, and accurate
        // relative to its own size near it (n - f (n·f) would leave the rounding of |f|² = 1 behind)
        let perp = f.cross(n.cross(f));
        SeenDirection {
            dir: (f * (a - b) + perp) / doppler,
            doppler,
        }
    }

    /// [`Aberration::apply`] for every direction in `toward`, into `out` (the shorter length of the two is used).
    /// A direction that is zero or not finite gives a row of NaN, where `apply` would give an error.
    pub fn apply_many(&self, toward: &[Vec3], out: &mut [SeenDirection]) {
        const BAD: SeenDirection = SeenDirection {
            dir: Vec3::new(f64::NAN, f64::NAN, f64::NAN),
            doppler: f64::NAN,
        };
        for (t, o) in toward.iter().zip(out.iter_mut()) {
            *o = self.apply(*t).unwrap_or(BAD);
        }
    }

    /// [`deaberrate`] to rounding, for the same observer: which rest-frame ray lands on the seen direction `seen`,
    /// and the Doppler factor it arrives with. A renderer's per-pixel remap.
    pub fn unapply(&self, seen: Vec3) -> Result<SeenDirection, Error> {
        // the inverse is the forward map with the opposite rapidity; f -> -f swaps e^phi and e^-phi's roles
        let back = Self {
            rapidity: -self.rapidity,
            f: -self.f,
            ..*self
        }
        .apply(seen)?;
        Ok(SeenDirection {
            dir: back.dir,
            doppler: 1.0 / back.doppler,
        })
    }
}

/// The inverse of [`aberrate`]: from the direction `seen` in which the observer sees a source, the direction
/// towards it in the rest frame and the Doppler factor the observer receives it with.
///
/// It is `aberrate` with the opposite rapidity, and the Doppler factor is the reciprocal of that call's:
/// `gamma (1 + beta·n) gamma (1 - beta·n') = 1` for the same ray seen as `n` at rest and `n'` aboard. A renderer
/// calls it once per pixel to find which rest-frame ray, and with what shift, lands there.
pub fn deaberrate(rapidity: Vec3, seen: Vec3) -> Result<SeenDirection, Error> {
    let back = aberrate(-rapidity, seen)?;
    Ok(SeenDirection {
        dir: back.dir,
        doppler: 1.0 / back.doppler,
    })
}

/// How a source's light changes for an observer who receives it with Doppler factor `D`: the searchlight laws.
///
/// `I_nu / nu^3` is the same in every frame (it is the photon phase-space density), so specific intensity at the
/// shifted frequency scales as `D^3` and, integrated over a band that also stretches by `D`, the bolometric surface
/// brightness of an extended source as `D^4`. A small patch's solid angle scales as `D^-2` (aberration is
/// conformal on the sky), so the flux of a point source, brightness times solid angle, scales as `D^2`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Searchlight {
    /// Frequency (and colour temperature of a black body): `D`.
    pub frequency: f64,
    /// Specific intensity at the shifted frequency: `D^3`.
    pub specific_intensity: f64,
    /// Bolometric surface brightness of an extended source: `D^4`.
    pub surface_brightness: f64,
    /// Flux of a point source: `D^2`.
    pub point_flux: f64,
    /// Solid angle of a small patch of sky: `D^-2`.
    pub solid_angle: f64,
}

impl Searchlight {
    pub fn new(doppler: f64) -> Self {
        let d2 = doppler * doppler;
        Self {
            frequency: doppler,
            specific_intensity: d2 * doppler,
            surface_brightness: d2 * d2,
            point_flux: d2,
            solid_angle: 1.0 / d2,
        }
    }
}

/// How long ago, and how far away, the observer's own frame puts the emission of light it receives now, given the
/// light's age `light_age` in the rest frame of the source and the Doppler factor `doppler` it is received with:
/// `light_age * D`. A renderer can sort depth by it.
///
/// The emission event lies at `(-R, R n)` from the observer in the rest frame; its time in the observer's frame is
/// `-gamma (R + beta·n R) = -R D`, and, the separation being null, its distance is `R D` too.
pub fn emission_distance(light_age: f64, doppler: f64) -> f64 {
    light_age * doppler
}

/// The rate at which an observer moving at velocity `v` sees a source's clock run, the source having had
/// velocity `v_source` when the light left, and `n` the unit vector from observer to source:
/// `sqrt((1 - v_source²) / (1 - v²)) (1 + n·v) / (1 + n·v_source)`.
pub fn playback(v: Vec3, n: Vec3, v_source: Vec3) -> f64 {
    crate::math::sqrt((1.0 - v_source.norm_squared()) / (1.0 - v.norm_squared())) * (1.0 + n.dot(v))
        / (1.0 + n.dot(v_source))
}

/// An observer's forward, up and right axes from its heading: forward along the motion (`+x` at rest), up as
/// near `+z` as it can be while perpendicular to forward, right completing the set.
///
/// `v` is used as the forward axis as given, without normalising: pass a unit heading for an orthonormal set
/// (the applications do). With a velocity of length `b`, forward and right have length `b`.
pub fn basis(v: Vec3) -> (Vec3, Vec3, Vec3) {
    let f = if v.norm() > 0.0 { v } else { Vec3::X };
    let mut u = Vec3::Z - f * f.z;
    if u.norm() < 1e-9 {
        u = Vec3::X;
    }
    let n = u.norm();
    let u = if n > 0.0 { u / n } else { u };
    (f, u, f.cross(u))
}

/// Smallest detail an aperture resolves at a distance (Rayleigh criterion): `1.22 lambda / D * distance`.
/// All lengths in the same unit.
pub fn rayleigh_resolution(aperture: f64, wavelength: f64, distance: f64) -> f64 {
    1.22 * wavelength / aperture * distance
}

/// Power received between two circular apertures of diameters `d_t` and `d_r` in the far field (Friis, with the
/// aperture gains): `P_t (pi d_t d_r / (4 lambda distance))²`. Lengths in the same unit; power in the unit given.
pub fn friis_received_power(power: f64, d_t: f64, d_r: f64, wavelength: f64, distance: f64) -> f64 {
    let x = PI * d_t * d_r / (4.0 * wavelength * distance);
    power * x * x
}

/// Bits per second carried by received power `power_w` (watts) at wavelength `wavelength_m` (metres) at
/// `bits_per_photon` bits for each photon: `P / (h c / lambda)` photons per second.
pub fn photon_bit_rate(power_w: f64, wavelength_m: f64, bits_per_photon: f64) -> f64 {
    power_w / (units::PLANCK * units::C / wavelength_m) * bits_per_photon
}

/// Luminosity in watts of a black-body sphere of radius `radius_m` (metres) at temperature `temperature_k`
/// (kelvin): `4 pi R² sigma T⁴`.
pub fn black_body_luminosity(radius_m: f64, temperature_k: f64) -> f64 {
    let t2 = temperature_k * temperature_k;
    4.0 * PI * radius_m * radius_m * units::STEFAN_BOLTZMANN * t2 * t2
}
