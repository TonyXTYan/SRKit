//! Rigid bodies with extent: where each point of a moving body is, and where and when an observer sees it.
//!
//! A first-person view draws a body from the light that reaches the eye now. Each point of the body is seen at
//! its own retarded event, on the observer's past light cone, so a fast body is drawn from points emitted at
//! different times: Lorentz contracted, then stretched or squashed by light delay, then (for the observer's
//! own motion) aberrated. This module gives the retarded event of any point in closed form, for two motions:
//!
//! - [`Motion::Inertial`]: the whole body at one velocity. Each point moves on a straight line; the light-cone
//!   meeting is a quadratic ([`crate::roots::light_meets_line_at`]).
//! - [`Motion::Born`]: a Born-rigid acceleration along a line, between two inertial coasts. Every point keeps
//!   its distance in the body's own frame, so points nearer the shared horizon accelerate harder
//!   (`1/ρ` for a point a distance `ρ` from it). Each point is a hyperbola about one shared pivot event, and
//!   the light-cone meeting is a quadratic in `e^q` (`q` the shared rapidity). Before `q = qa` and after
//!   `q = qb` every point coasts at that rapidity.
//!
//! A body point is named by its offset `ξ` in the body's own axes; [`RigidBody::rotation`] turns body axes into
//! the axes of the body's rest frame (aligned with the world's but for the boost). Natural units, `c = 1`.

use crate::{kinematics::Event, lorentz::Quat, roots::light_meets_line_at, vec3::Vec3, Error};

/// How the whole body moves.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Motion {
    /// The body's origin passes `x0` at `t0` with rapidity vector `w` (velocity `tanh|w|` along `w`).
    Inertial { t0: f64, x0: Vec3, w: Vec3 },
    /// Born-rigid acceleration along the unit vector `n`. The origin is a distance `1/alpha` from the pivot
    /// event `pivot` along `n`; a point with offset `ξ∥` along `n` (rest frame) is at `ρ = 1/alpha + ξ∥` and
    /// moves on `t = pivot.t + ρ sinh q`, `x = pivot.x + n ρ cosh q + ξ⊥`, for the shared rapidity `q` in
    /// `[qa, qb]`; outside it coasts. `alpha > 0` is the origin's proper acceleration; `qa` may be `-∞` and
    /// `qb` may be `+∞`.
    Born {
        pivot: Event,
        n: Vec3,
        alpha: f64,
        qa: f64,
        qb: f64,
    },
}

/// A rigid body: its motion and the orientation of its axes in its rest frame.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RigidBody {
    pub motion: Motion,
    pub rotation: Quat,
}

/// One point of a body at one event.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PointEvent {
    pub t: f64,
    pub x: Vec3,
    /// The point's rapidity vector there.
    pub w: Vec3,
    /// The point's own clock: proper time since the body's reference event (see [`RigidBody::point_at`]).
    pub tau: f64,
}

/// A point as an observer at rest in the world frame sees it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sight {
    /// The emission event and the point's state there.
    pub at: PointEvent,
    /// Unit direction the light travels, from the point to the observer.
    pub k: Vec3,
    /// Received over emitted frequency, for an observer at rest in the world frame: `1 / (γ (1 - β·k))`.
    pub doppler: f64,
}

/// `γ (1 - β·k)` for rapidity vector `w` and unit `k`, without cancellation at any rapidity:
/// `e^-φ cos²(α/2) + e^φ sin²(α/2)`, `α` the angle between `w` and `k`.
pub fn doppler_denominator(w: Vec3, k: Vec3) -> f64 {
    let phi = w.norm();
    if phi == 0.0 {
        return 1.0;
    }
    let n = w / phi;
    let c2 = (k + n).norm_squared() * 0.25;
    let s2 = (k - n).norm_squared() * 0.25;
    libm::exp(-phi) * c2 + libm::exp(phi) * s2
}

/// `1 - tanh²φ`, taken as `1/cosh²φ`: subtracting from 1 loses a relative `ε cosh²φ`, and everything past `φ ≈ 19`.
fn one_minus_vv(phi: f64) -> f64 {
    let g = libm::cosh(phi);
    1.0 / (g * g)
}

impl RigidBody {
    pub fn inertial(t0: f64, x0: Vec3, w: Vec3, rotation: Quat) -> Self {
        Self {
            motion: Motion::Inertial { t0, x0, w },
            rotation,
        }
    }

    /// A body at rest with its origin at `x0` until `t0`, then Born-rigidly accelerated along `n` at proper
    /// acceleration `alpha` (of the origin) until the origin's rapidity reaches `phi_end` (`∞` for ever).
    pub fn born_from_rest(
        t0: f64,
        x0: Vec3,
        n: Vec3,
        alpha: f64,
        phi_end: f64,
        rotation: Quat,
    ) -> Result<Self, Error> {
        if !(alpha > 0.0) || !(phi_end >= 0.0) {
            return Err(Error::InvalidInput);
        }
        let n = n.normalized()?;
        Ok(Self {
            motion: Motion::Born {
                pivot: Event::new(t0, x0 - n / alpha),
                n,
                alpha,
                qa: 0.0,
                qb: phi_end,
            },
            rotation,
        })
    }

    /// Offset in the rest frame, split for a Born motion into `ρ` (distance from the horizon) and the part
    /// across `n`.
    fn born_split(&self, xi: Vec3, n: Vec3, alpha: f64) -> (f64, Vec3) {
        let r = self.rotation.rotate(xi);
        let par = r.dot(n);
        (1.0 / alpha + par, r - n * par)
    }

    /// Where the point with body offset `xi` is at world time `t`.
    ///
    /// Proper time `tau` counts from: the event where the origin passes `x0` (inertial, with every clock set by
    /// the body's own simultaneity), or the pivot's simultaneity line `q = 0` (Born; each point's clock reads
    /// `ρ q` on the hyperbola, so clocks nearer the horizon fall behind). `None` for a Born point at or beyond
    /// the horizon (`ρ <= 0`).
    pub fn point_at(&self, xi: Vec3, t: f64) -> Option<PointEvent> {
        match self.motion {
            Motion::Inertial { t0, x0, w } => {
                let r = self.rotation.rotate(xi);
                let phi = w.norm();
                let (g, gb) = (libm::cosh(phi), libm::sinh(phi));
                let n = if phi > 0.0 { w / phi } else { Vec3::X };
                let v = n * (gb / g);
                // on the world's slice through t0 the rest-frame offset is contracted along n
                let x = x0 + r - n * (r.dot(n) * (1.0 - 1.0 / g)) + v * (t - t0);
                // The point's clock is γ((t - t0) - v·(x - x0)), and x - x0 = r⊥ + r∥/γ + v (t - t0), so it is
                // γ(1 - v²)(t - t0) - v·r = (t - t0)/γ - v·r. The first form subtracts two numbers of size
                // γ (t - t0) that agree to 1/γ²; this one has nothing to cancel.
                let tau = (t - t0) / g - v.dot(r);
                Some(PointEvent { t, x, w, tau })
            }
            Motion::Born {
                pivot,
                n,
                alpha,
                qa,
                qb,
            } => {
                let (rho, perp) = self.born_split(xi, n, alpha);
                if !(rho > 0.0) {
                    return None;
                }
                let q = libm::asinh((t - pivot.t) / rho);
                let q = if q < qa {
                    qa
                } else if q > qb {
                    qb
                } else {
                    q
                };
                let (j, tau_j) = self.junction(pivot, n, rho, perp, q);
                let (sh, ch) = (libm::sinh(q), libm::cosh(q));
                let dt = t - j.t;
                Some(PointEvent {
                    t,
                    x: j.x + n * (dt * sh / ch),
                    w: n * q,
                    tau: tau_j + dt / ch,
                })
            }
        }
    }

    /// The event on the point's hyperbola at shared rapidity `q`, and its clock there.
    fn junction(&self, pivot: Event, n: Vec3, rho: f64, perp: Vec3, q: f64) -> (Event, f64) {
        (
            Event::new(
                pivot.t + rho * libm::sinh(q),
                pivot.x + n * (rho * libm::cosh(q)) + perp,
            ),
            rho * q,
        )
    }

    /// The retarded event of the point with body offset `xi` as seen from event `e`: where its past light cone
    /// meets the point's worldline, with the Doppler factor for an observer at rest in the world frame.
    ///
    /// `None` when the point is out of sight: behind a Born body's horizon, or a Born point at or past it.
    pub fn seen(&self, xi: Vec3, e: Event) -> Option<Sight> {
        let at = match self.motion {
            Motion::Inertial { .. } => {
                let p = self.point_at(xi, e.t)?;
                let phi = p.w.norm();
                let v = if phi > 0.0 {
                    p.w * (libm::tanh(phi) / phi)
                } else {
                    Vec3::ZERO
                };
                let w0 = e.x - p.x;
                let u = light_meets_line_at(w0.norm_squared(), w0.dot(v), one_minus_vv(phi));
                self.point_at(xi, e.t - u)?
            }
            Motion::Born {
                pivot,
                n,
                alpha,
                qa,
                qb,
            } => {
                let (rho, perp) = self.born_split(xi, n, alpha);
                if !(rho > 0.0) {
                    return None;
                }
                // g(t) = e.t - t - |e.x - x(t)| falls along the worldline; the root's piece is where g changes sign
                let g = |j: Event| e.t - j.t - e.x.dist(j.x);
                let coast = |q: f64| {
                    let (j, _) = self.junction(pivot, n, rho, perp, q);
                    let v = n * libm::tanh(q);
                    let w0 = e.x - (j.x + v * (e.t - j.t));
                    let u = light_meets_line_at(w0.norm_squared(), w0.dot(v), one_minus_vv(q));
                    e.t - u
                };
                let t = if qa.is_finite() && g(self.junction(pivot, n, rho, perp, qa).0) < 0.0 {
                    coast(qa)
                } else if qb.is_finite() && g(self.junction(pivot, n, rho, perp, qb).0) > 0.0 {
                    coast(qb)
                } else {
                    let q = born_cone(e, pivot, n, rho, perp)?;
                    pivot.t + rho * libm::sinh(q)
                };
                self.point_at(xi, t)?
            }
        };
        let d = e.x - at.x;
        let r = d.norm();
        let k = if r > 0.0 { d / r } else { Vec3::X };
        Some(Sight {
            at,
            k,
            doppler: 1.0 / doppler_denominator(at.w, k),
        })
    }
}

/// [`RigidBody::seen`] for an inertial body, prepared once for many points (a mesh's vertices, say).
///
/// Everything that depends only on the body's motion is worked out once: `φ = |w|`, `n = w/φ`, `γ`, `v`,
/// `1 - v² = 1/γ²` and `e^±φ`. Per point that leaves one rotation, one square root for the light-cone meeting
/// and one for the direction `k`, with no `exp`, `cosh`, `sinh` or `tanh`. A point's offset at the body's
/// reference time is `p₀ = x0 + r - n (r·n)(1 - 1/γ)` (contracted along `n`); it moves as `p₀ + v (t - t0)`.
///
/// `1 - v²` is taken as `1/γ²` rather than computed from `v`, so it stays good to rounding where `v` rounds to 1.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct InertialView {
    body: RigidBody,
    t0: f64,
    x0: Vec3,
    w: Vec3,
    n: Vec3,
    g: f64,
    v: Vec3,
    one_minus_vv: f64,
    shrink: f64,
    ep: f64,
    em: f64,
}

impl InertialView {
    /// `None` for a body that is not [`Motion::Inertial`], or so fast (`φ` past about 354) that `1/γ²`
    /// underflows.
    pub fn new(body: &RigidBody) -> Option<Self> {
        let Motion::Inertial { t0, x0, w } = body.motion else {
            return None;
        };
        let phi = w.norm();
        let (g, gb) = (libm::cosh(phi), libm::sinh(phi));
        let one_minus_vv = one_minus_vv(phi);
        if !(one_minus_vv >= f64::MIN_POSITIVE) {
            return None;
        }
        let n = if phi > 0.0 { w / phi } else { Vec3::X };
        Some(Self {
            body: *body,
            t0,
            x0,
            w,
            n,
            g,
            v: n * (gb / g),
            one_minus_vv,
            shrink: 1.0 - 1.0 / g,
            ep: libm::exp(phi),
            em: libm::exp(-phi),
        })
    }

    pub fn body(&self) -> &RigidBody {
        &self.body
    }

    /// As [`RigidBody::seen`]; always `Some` for an inertial body, so this returns the sight itself.
    pub fn seen(&self, xi: Vec3, e: Event) -> Sight {
        let r = self.body.rotation.rotate(xi);
        let p0 = self.x0 + r - self.n * (r.dot(self.n) * self.shrink);
        // where the point is at e.t, then back along its line to the past light cone
        let w0 = e.x - (p0 + self.v * (e.t - self.t0));
        let ww = w0.norm_squared();
        let u = if ww == 0.0 {
            0.0
        } else {
            let wv = w0.dot(self.v);
            let s = crate::math::sqrt(wv * wv + self.one_minus_vv * ww);
            if wv >= 0.0 {
                (wv + s) / self.one_minus_vv
            } else {
                ww / (s - wv)
            }
        };
        let t = e.t - u;
        let x = p0 + self.v * (t - self.t0);
        // (t - t0)/γ - v·r, as `RigidBody::point_at`
        let tau = (t - self.t0) / self.g - self.v.dot(r);
        let d = e.x - x;
        let r2 = d.norm_squared();
        let dist = if r2 > f64::MIN_POSITIVE && r2 < f64::INFINITY {
            crate::math::sqrt(r2)
        } else {
            d.norm()
        };
        let k = if dist > 0.0 { d / dist } else { Vec3::X };
        let denominator = if self.w == Vec3::ZERO {
            1.0
        } else {
            let c2 = (k + self.n).norm_squared() * 0.25;
            let s2 = (k - self.n).norm_squared() * 0.25;
            self.em * c2 + self.ep * s2
        };
        Sight {
            at: PointEvent {
                t,
                x,
                w: self.w,
                tau,
            },
            k,
            doppler: 1.0 / denominator,
        }
    }

    /// [`InertialView::seen`] for every offset in `xi`, into `out` (the shorter length wins).
    pub fn seen_many(&self, xi: &[Vec3], e: Event, out: &mut [Sight]) {
        for (x, o) in xi.iter().zip(out.iter_mut()) {
            *o = self.seen(*x, e);
        }
    }
}

/// The shared rapidity `q` at which the past light cone of `e` meets the hyperbola `t = P.t + ρ sinh q`,
/// `x = P.x + n ρ cosh q + perp`.
///
/// With `T = e.t - P.t`, `X = (e.x - P.x)·n`, `d⊥` the distance across `n` and `z = e^q`, squaring
/// `T - ρ sinh q = |e.x - x(q)|` gives `ρ (T - X) z² + K z - ρ (T + X) = 0`, `K = X² - T² + d⊥² + ρ²`.
/// Of its roots, the past cone is the one with `T >= ρ sinh q`; there is at most one. `None` when no light
/// from the hyperbola reaches `e` (the event is not in the future of the horizon, `T + X <= 0` with `d⊥ = 0`).
pub fn born_cone(e: Event, pivot: Event, n: Vec3, rho: f64, perp: Vec3) -> Option<f64> {
    let dx = e.x - pivot.x;
    let tt = e.t - pivot.t;
    let xx = dx.dot(n);
    let across = dx - n * xx - perp;
    let k = (xx - tt) * (xx + tt) + across.norm_squared() + rho * rho;
    let a = rho * (tt - xx);
    let c = -rho * (tt + xx);
    let mut roots = [f64::NAN; 2];
    if a == 0.0 {
        if k != 0.0 {
            roots[0] = -c / k;
        }
    } else {
        let disc = k * k - 4.0 * a * c;
        if disc < 0.0 {
            return None;
        }
        let big = -0.5 * (k + libm::copysign(crate::math::sqrt(disc), k));
        if big != 0.0 {
            roots[0] = big / a;
            roots[1] = c / big;
        }
    }
    let mut best: Option<f64> = None;
    for z in roots {
        if z > 0.0 && z.is_finite() {
            let q = libm::log(z);
            let lag = tt - rho * libm::sinh(q);
            if lag >= 0.0 && best.is_none_or(|b| q > b) {
                best = Some(q);
            }
        }
    }
    best
}
