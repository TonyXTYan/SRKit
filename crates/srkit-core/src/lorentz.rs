//! Proper orthochronous Lorentz transformations: boosts, rotations and what composing them makes.
//!
//! Two boosts in different directions do not compose to a boost: `B(w1) B(w2) = B(w12) R`, with a rotation `R`
//! left over (Wigner rotation). Carried along a curved path, this is why a gyroscope aboard turns against the
//! stars (Thomas precession, [`crate::orbit`]), and why a ship's axes cannot just be "the world's axes, boosted".
//!
//! A [`Lorentz`] is held as a 2×2 complex matrix of determinant 1 (an element of SL(2,C), the spinor form).
//! A four-vector `(t, x, y, z)` is the Hermitian matrix `X = t + x σx + y σy + z σz`, and the transformation acts
//! as `X → A X A†`. Composition is a matrix product, the inverse is the adjugate, and renormalising to
//! determinant 1 removes rounding drift after many products, which a 4×4 real matrix cannot do so simply.
//!
//! ```text
//! boost along unit n by rapidity φ:   A = cosh(φ/2) + sinh(φ/2) n·σ      (Hermitian)
//! rotation about unit n by angle θ:   A = cos(θ/2) - i sin(θ/2) n·σ      (unitary)
//! ```
//!
//! The boost is active: it takes the four-velocity of a body at rest to one moving with rapidity vector `w`.
//! [`crate::kinematics::boost_rapidity`] is the passive form, the same vector seen from a moving frame:
//! `Lorentz::boost(w).apply(v) == v.boost_rapidity(-w)`. Every `Lorentz` splits uniquely as a boost after a
//! rotation, `A = B(w) R` ([`Lorentz::split`]), the polar decomposition.

use crate::{kinematics::FourVector, Vec3};

#[derive(Clone, Copy, Debug, PartialEq)]
struct C {
    re: f64,
    im: f64,
}

impl C {
    const ZERO: Self = Self { re: 0.0, im: 0.0 };
    const fn new(re: f64, im: f64) -> Self {
        Self { re, im }
    }
    fn add(self, o: Self) -> Self {
        Self::new(self.re + o.re, self.im + o.im)
    }
    fn sub(self, o: Self) -> Self {
        Self::new(self.re - o.re, self.im - o.im)
    }
    fn mul(self, o: Self) -> Self {
        Self::new(
            self.re * o.re - self.im * o.im,
            self.re * o.im + self.im * o.re,
        )
    }
    fn conj(self) -> Self {
        Self::new(self.re, -self.im)
    }
    fn neg(self) -> Self {
        Self::new(-self.re, -self.im)
    }
    /// Principal square root.
    fn sqrt(self) -> Self {
        let r = crate::math::hypot(self.re, self.im);
        if r == 0.0 {
            return Self::ZERO;
        }
        if self.re >= 0.0 {
            let a = crate::math::sqrt(0.5 * (r + self.re));
            Self::new(a, self.im / (2.0 * a))
        } else {
            let b = crate::math::sqrt(0.5 * (r - self.re));
            Self::new(self.im.abs() / (2.0 * b), libm::copysign(b, self.im))
        }
    }
    fn recip(self) -> Self {
        let d = self.re * self.re + self.im * self.im;
        Self::new(self.re / d, -self.im / d)
    }
}

/// A proper orthochronous Lorentz transformation, as an SL(2,C) matrix `[[a, b], [c, d]]`.
///
/// The matrix and its negative are the same transformation; [`Lorentz::split`] and the accessors do not depend
/// on which one is held.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lorentz {
    a: C,
    b: C,
    c: C,
    d: C,
}

impl Default for Lorentz {
    fn default() -> Self {
        Self::IDENTITY
    }
}

/// `cosh(x/2)` and `sinh(x/2)` of a length, and the unit vector along a vector (`X` if it is zero).
fn half(v: Vec3) -> (f64, Vec3) {
    let x = v.norm();
    if x == 0.0 || !x.is_finite() {
        (0.0, Vec3::X)
    } else {
        (x, v / x)
    }
}

impl Lorentz {
    pub const IDENTITY: Self = Self {
        a: C::new(1.0, 0.0),
        b: C::ZERO,
        c: C::ZERO,
        d: C::new(1.0, 0.0),
    };

    /// The pure boost to rapidity vector `w` (along the velocity, length the rapidity): it takes a body at rest
    /// to one moving with velocity `tanh|w|` along `w`.
    pub fn boost(w: Vec3) -> Self {
        let (phi, n) = half(w);
        let (ch, sh) = (libm::cosh(0.5 * phi), libm::sinh(0.5 * phi));
        Self {
            a: C::new(ch + sh * n.z, 0.0),
            b: C::new(sh * n.x, -sh * n.y),
            c: C::new(sh * n.x, sh * n.y),
            d: C::new(ch - sh * n.z, 0.0),
        }
    }

    /// The rotation by the angle `|r|` about `r` (right-handed), given as a rotation vector.
    pub fn rotation(r: Vec3) -> Self {
        let (th, n) = half(r);
        let (co, si) = (libm::cos(0.5 * th), libm::sin(0.5 * th));
        Self {
            a: C::new(co, -si * n.z),
            b: C::new(-si * n.y, -si * n.x),
            c: C::new(si * n.y, -si * n.x),
            d: C::new(co, si * n.z),
        }
    }

    /// `self` after `other`: applying the result is applying `other`, then `self`.
    pub fn then_after(self, other: Self) -> Self {
        let (p, q) = (self, other);
        Self {
            a: p.a.mul(q.a).add(p.b.mul(q.c)),
            b: p.a.mul(q.b).add(p.b.mul(q.d)),
            c: p.c.mul(q.a).add(p.d.mul(q.c)),
            d: p.c.mul(q.b).add(p.d.mul(q.d)),
        }
    }

    /// The inverse transformation.
    pub fn inverse(self) -> Self {
        // det = 1, so the inverse is the adjugate
        Self {
            a: self.d,
            b: self.b.neg(),
            c: self.c.neg(),
            d: self.a,
        }
    }

    /// Rescale to determinant exactly 1 (to rounding): call now and then on a product of many small steps.
    pub fn renormalized(self) -> Self {
        let det = self.a.mul(self.d).sub(self.b.mul(self.c));
        let k = det.sqrt().recip();
        Self {
            a: self.a.mul(k),
            b: self.b.mul(k),
            c: self.c.mul(k),
            d: self.d.mul(k),
        }
    }

    /// Apply to a four-vector (or a displacement between two events).
    pub fn apply(self, v: FourVector) -> FourVector {
        // X = [[t + z, x - i y], [x + i y, t - z]];  X' = A X A†
        let x00 = C::new(v.t + v.x.z, 0.0);
        let x01 = C::new(v.x.x, -v.x.y);
        let x10 = C::new(v.x.x, v.x.y);
        let x11 = C::new(v.t - v.x.z, 0.0);
        // M = A X
        let m00 = self.a.mul(x00).add(self.b.mul(x10));
        let m01 = self.a.mul(x01).add(self.b.mul(x11));
        let m10 = self.c.mul(x00).add(self.d.mul(x10));
        let m11 = self.c.mul(x01).add(self.d.mul(x11));
        // X' = M A†, A† = [[a*, c*], [b*, d*]]
        let y00 = m00.mul(self.a.conj()).add(m01.mul(self.b.conj()));
        let y01 = m00.mul(self.c.conj()).add(m01.mul(self.d.conj()));
        let y11 = m10.mul(self.c.conj()).add(m11.mul(self.d.conj()));
        FourVector::new(
            0.5 * (y00.re + y11.re),
            Vec3::new(y01.re, -y01.im, 0.5 * (y00.re - y11.re)),
        )
    }

    /// Apply to a spatial direction as the rotation part only (for a pure rotation, the rotation itself).
    pub fn rotate(self, v: Vec3) -> Vec3 {
        let (_, r) = self.split();
        Self::rotation(r).apply(FourVector::new(0.0, v)).x
    }

    /// The polar decomposition `self = boost(w) ∘ rotation(r)`: returns `(w, r)`, the rapidity vector of the
    /// boost and the rotation vector (angle in `[0, π]`).
    ///
    /// The rapidity keeps its digits at any size; the rotation loses about `e^φ ε` (it is `B(-w) A`, a product
    /// of entries near `e^(φ/2)`). Hold an [`Attitude`] instead where rapidities pass about 10.
    ///
    /// `A A† = B(w)² = cosh φ + sinh φ n·σ` gives the boost without taking a square root of a matrix, and
    /// `R = B(w)⁻¹ A`. The rapidity comes from `asinh` of the vector part, so it keeps its digits at any `φ`.
    pub fn split(self) -> (Vec3, Vec3) {
        let (a, b, c, d) = (self.a, self.b, self.c, self.d);
        // H² = A A†: m00 = |a|²+|b|², m11 = |c|²+|d|², m01 = a c* + b d*
        let m00 = a.re * a.re + a.im * a.im + b.re * b.re + b.im * b.im;
        let m11 = c.re * c.re + c.im * c.im + d.re * d.re + d.im * d.im;
        let m01 = a.mul(c.conj()).add(b.mul(d.conj()));
        let shn = Vec3::new(m01.re, -m01.im, 0.5 * (m00 - m11));
        let s = shn.norm();
        let phi = libm::asinh(s);
        let w = if s > 0.0 { shn * (phi / s) } else { Vec3::ZERO };
        let u = Self::boost(-w).then_after(self);
        // U = cos(θ/2) - i sin(θ/2) n·σ:  a = cos - i sin nz,  b = -sin ny - i sin nx
        let (mut co, mut sn) = (u.a.re, Vec3::new(-u.b.im, -u.b.re, -u.a.im));
        if co < 0.0 {
            co = -co;
            sn = -sn;
        }
        let si = sn.norm();
        let r = if si > 0.0 {
            sn * (2.0 * libm::atan2(si, co) / si)
        } else {
            Vec3::ZERO
        };
        (w, r)
    }

    /// The rapidity vector of the boost part: the velocity this transformation gives a body at rest.
    pub fn rapidity(self) -> Vec3 {
        self.split().0
    }

    /// The four-velocity this transformation gives a body at rest, `(γ, γ v)`.
    pub fn four_velocity(self) -> FourVector {
        self.apply(FourVector::new(1.0, Vec3::ZERO))
    }

    /// Distance from `other` as transformations: the largest change either makes to the components of the
    /// four unit vectors. For tests and checks.
    pub fn max_difference(self, other: Self) -> f64 {
        let basis = [
            FourVector::new(1.0, Vec3::ZERO),
            FourVector::new(0.0, Vec3::X),
            FourVector::new(0.0, Vec3::Y),
            FourVector::new(0.0, Vec3::Z),
        ];
        let mut m: f64 = 0.0;
        for e in basis {
            let (p, q) = (self.apply(e), other.apply(e));
            m = m.max((p.t - q.t).abs()).max((p.x - q.x).norm());
        }
        m
    }
}

/// Composing two boosts, `B(w1) B(w2) = B(w12) R`: returns `(w12, r)`, with `r` the rotation vector of the
/// Wigner rotation `R`, about `-(w1 × w2)` by [`wigner_angle`].
///
/// Closed form, so it keeps its digits at any rapidity (a product of matrices with entries `e^(φ/2)` loses
/// about `e^φ ε` in the rotation): the composed four-velocity is `B(w1)` applied to `(cosh φ2, sinh φ2 n2)`.
pub fn wigner(w1: Vec3, w2: Vec3) -> (Vec3, Vec3) {
    let (p1, n1) = half(w1);
    let (p2, n2) = half(w2);
    let (s1, c1) = (libm::sinh(p1), libm::cosh(p1));
    let (s2, c2) = (libm::sinh(p2), libm::cosh(p2));
    let u2 = n2 * s2;
    let par = u2.dot(n1);
    let perp = u2 - n1 * par;
    let x = n1 * (s1 * c2 + c1 * par) + perp;
    let s = x.norm();
    let w12 = if s > 0.0 {
        x * (libm::asinh(s) / s)
    } else {
        Vec3::ZERO
    };
    let axis = n1.cross(n2);
    let sin_th = axis.norm();
    let r = if p1 > 0.0 && p2 > 0.0 && sin_th > 0.0 {
        let cos_th = n1.dot(n2);
        let om = wigner_angle(p1, p2, libm::atan2(sin_th, cos_th));
        axis * (-om / sin_th)
    } else {
        Vec3::ZERO
    };
    (w12, r)
}

/// The Wigner rotation angle in closed form, for boosts of rapidity `phi1` and `phi2` at angle `theta` between
/// their directions:
///
/// ```text
/// tan(Ω/2) = sin θ sinh(φ1/2) sinh(φ2/2) / (cosh(φ1/2) cosh(φ2/2) + cos θ sinh(φ1/2) sinh(φ2/2))
/// ```
///
/// The rotation is about `w1 × w2`, by `-Ω` (right-handed) for `B(w1) B(w2)`.
pub fn wigner_angle(phi1: f64, phi2: f64, theta: f64) -> f64 {
    let (s1, c1) = (libm::sinh(0.5 * phi1), libm::cosh(0.5 * phi1));
    let (s2, c2) = (libm::sinh(0.5 * phi2), libm::cosh(0.5 * phi2));
    2.0 * libm::atan2(
        libm::sin(theta) * s1 * s2,
        c1 * c2 + libm::cos(theta) * s1 * s2,
    )
}

/// A unit quaternion `(w, x, y, z)` as a rotation.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Quat {
    pub w: f64,
    pub v: Vec3,
}

impl Quat {
    pub const IDENTITY: Self = Self {
        w: 1.0,
        v: Vec3::ZERO,
    };
    /// The rotation by `|r|` about `r`, right-handed.
    pub fn from_rotation_vector(r: Vec3) -> Self {
        let (th, n) = half(r);
        Self {
            w: libm::cos(0.5 * th),
            v: n * libm::sin(0.5 * th),
        }
    }
    /// `self` after `other`.
    pub fn then_after(self, o: Self) -> Self {
        Self {
            w: self.w * o.w - self.v.dot(o.v),
            v: o.v * self.w + self.v * o.w + self.v.cross(o.v),
        }
    }
    pub fn inverse(self) -> Self {
        Self {
            w: self.w,
            v: -self.v,
        }
    }
    pub fn rotate(self, p: Vec3) -> Vec3 {
        let t = self.v.cross(p) * 2.0;
        p + t * self.w + self.v.cross(t)
    }
    pub fn normalized(self) -> Self {
        let n = crate::math::sqrt(self.w * self.w + self.v.norm_squared());
        Self {
            w: self.w / n,
            v: self.v / n,
        }
    }
    /// The rotation vector (angle in `[0, π]`).
    pub fn rotation_vector(self) -> Vec3 {
        let (w, v) = if self.w < 0.0 {
            (-self.w, -self.v)
        } else {
            (self.w, self.v)
        };
        let s = v.norm();
        if s > 0.0 {
            v * (2.0 * libm::atan2(s, w) / s)
        } else {
            Vec3::ZERO
        }
    }
}

/// The orientation and velocity of a body (a ship, a player) relative to the world: the Lorentz transformation
/// `B(rapidity) R(rotation)` from its own axes to the world's, held as the two parts.
///
/// Holding the parts, not their product, keeps every digit at any rapidity: a thrust held in the body's axes
/// composes two boosts in closed form ([`wigner`]), and the rotation it leaves is a product of rotations.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Attitude {
    /// Rapidity vector in world axes: the body's velocity is `tanh|w|` along it.
    pub rapidity: Vec3,
    /// Body axes to world axes, after removing the boost.
    pub rotation: Quat,
}

impl Default for Attitude {
    fn default() -> Self {
        Self {
            rapidity: Vec3::ZERO,
            rotation: Quat::IDENTITY,
        }
    }
}

impl Attitude {
    /// Change velocity by the rapidity vector `d` given in the body's own axes: `L → L B(d)`. A thrust of
    /// proper acceleration `a` held in body direction `n` for proper time `τ` is `d = a τ n`, exactly.
    pub fn thrust(self, d: Vec3) -> Self {
        // B(w) R B(d) = B(w) B(R d) R = B(w12) W R
        let (w12, wr) = wigner(self.rapidity, self.rotation.rotate(d));
        Self {
            rapidity: w12,
            rotation: Quat::from_rotation_vector(wr)
                .then_after(self.rotation)
                .normalized(),
        }
    }
    /// Turn the body by the rotation vector `r` given in its own axes: `L → L R(r)`.
    pub fn turn(self, r: Vec3) -> Self {
        Self {
            rapidity: self.rapidity,
            rotation: self
                .rotation
                .then_after(Quat::from_rotation_vector(r))
                .normalized(),
        }
    }
    /// The transformation as an SL(2,C) matrix.
    pub fn to_lorentz(self) -> Lorentz {
        Lorentz::boost(self.rapidity).then_after(Lorentz::rotation(self.rotation.rotation_vector()))
    }
    /// A four-vector in body axes, in world axes.
    pub fn to_world(self, b: FourVector) -> FourVector {
        let x = self.rotation.rotate(b.x);
        Lorentz::boost(self.rapidity).apply(FourVector::new(b.t, x))
    }
    /// A photon travelling along the world unit direction `k`, seen aboard: its direction of travel in body
    /// axes and the Doppler factor (energy aboard over energy in the world frame).
    pub fn sky_to_body(self, k_world: Vec3) -> (Vec3, f64) {
        let p = FourVector::new(1.0, k_world);
        let q = Lorentz::boost(-self.rapidity).apply(p);
        let back = self.rotation.inverse().rotate(q.x / q.t);
        (back, q.t)
    }
}
