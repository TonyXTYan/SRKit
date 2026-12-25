//! Sign conventions, made explicit.
//!
//! ## The signature
//!
//! The Minkowski metric can be `diag(+1, −1, −1, −1)` or `diag(−1, +1, +1, +1)`. SRKit uses the first, GRKit the
//! second, and textbooks divide between them. Nothing measurable depends on the choice, but formulas do, and a number
//! copied from one convention into the other is wrong by a sign that no unit check will catch.
//!
//! What changes follows from one rule: **an expression that contains the metric `n` times (its inverse included)
//! changes by `(−1)ⁿ`** when `η → −η` with the coordinates and the vectors held fixed. So:
//!
//! | expression | metrics in it | under `η → −η` |
//! |---|---|---|
//! | events, displacements, four-velocity `u^μ`, four-momentum `p^μ`, proper time, rapidity, `γ`, `β` | 0 | same |
//! | a dot product `a·b`, the interval `s²`, `p·p`, a lowered index `p_μ` | 1 | sign flips |
//! | `p^μ q_μ r_ν`: a product of two such | 2 | same |
//!
//! Every function here takes the [`Signature`] by name, and a [`Covector`], whose sign depends on it, carries it. The
//! kit's own [`Event::interval2`] and [`FourVector::dot`] stay in [`Signature::MostlyMinus`].
//!
//! ```
//! use srkit_core::conventions::{Covector, Signature::{MostlyMinus, MostlyPlus}};
//! use srkit_core::{kinematics::FourVector, Vec3};
//!
//! let u = FourVector::velocity(Vec3::new(0.6, 0.0, 0.0)).unwrap(); // γ = 1.25, γβ = 0.75
//! assert!((MostlyMinus.dot(u, u) - 1.0).abs() < 1e-15);
//! assert!((MostlyPlus.dot(u, u) + 1.0).abs() < 1e-15);
//!
//! // the energy is p^t in both, but −p_t in one and +p_t in the other
//! assert_eq!(MostlyPlus.lower(u).t, -u.t);
//! assert_eq!(MostlyMinus.lower(u).t, u.t);
//! // a covector knows its convention, so translating it is one call and raising it needs no thought
//! assert_eq!(MostlyPlus.lower(u).in_signature(MostlyMinus), MostlyMinus.lower(u));
//! assert_eq!(MostlyPlus.lower(u).raise(), u);
//! ```

use crate::kinematics::{Event, FourVector};
use crate::vec3::Vec3;

/// The sign of the metric.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Signature {
    /// `(+, −, −, −)`: `s² = Δt² − |Δx|²`, positive for a timelike interval; `p·p = m²`. SRKit's own, and usual in
    /// particle physics (Bjorken & Drell, Peskin & Schroeder, Landau & Lifshitz).
    MostlyMinus,
    /// `(−, +, +, +)`: `s² = |Δx|² − Δt²`, negative for a timelike interval; `p·p = −m²`. GRKit's own, and usual in
    /// general relativity (Misner, Thorne & Wheeler; Wald; Carroll; Weinberg).
    MostlyPlus,
}

impl Signature {
    /// What SRKit's functions use where they do not ask.
    pub const SRKIT: Self = Self::MostlyMinus;

    /// `η_tt`: `+1` or `−1`. The spatial components are its negative.
    pub const fn eta_tt(self) -> f64 {
        match self {
            Self::MostlyMinus => 1.0,
            Self::MostlyPlus => -1.0,
        }
    }

    /// The factor, `+1` or `−1`, that takes an expression containing the metric `metrics` times from this
    /// convention to `to`.
    pub const fn factor(self, to: Self, metrics: i32) -> f64 {
        if self as u8 == to as u8 || metrics % 2 == 0 {
            1.0
        } else {
            -1.0
        }
    }

    /// `η_μν a^μ b^ν`.
    pub fn dot(self, a: FourVector, b: FourVector) -> f64 {
        self.eta_tt() * a.dot(b)
    }

    /// The interval squared between two events.
    pub fn interval2(self, a: Event, b: Event) -> f64 {
        self.eta_tt() * a.interval2(b)
    }

    /// The covector `v_μ = η_μν v^ν`.
    pub fn lower(self, v: FourVector) -> Covector {
        let s = self.eta_tt();
        Covector {
            t: s * v.t,
            x: v.x * -s,
            signature: self,
        }
    }
}

/// A four-vector with its index down, `(p_t, p_x)`, and the signature it was lowered with.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Covector {
    /// The time component `p_t`.
    pub t: f64,
    /// The space components `p_i`.
    pub x: Vec3,
    /// The convention its sign belongs to.
    pub signature: Signature,
}

impl Covector {
    /// The vector it came from. The same whichever convention it is in.
    pub fn raise(self) -> FourVector {
        let s = self.signature.eta_tt();
        FourVector::new(s * self.t, self.x * -s)
    }
    /// The same physical vector, lowered in the other convention.
    pub fn in_signature(self, to: Signature) -> Self {
        let f = self.signature.factor(to, 1);
        Self {
            t: f * self.t,
            x: self.x * f,
            signature: to,
        }
    }
    /// `p_μ v^μ`: the dot product, in this covector's convention.
    pub fn contract(self, v: FourVector) -> f64 {
        self.t * v.t + self.x.dot(v.x)
    }
}
